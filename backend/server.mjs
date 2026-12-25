/**
 * ARTIVIGIL Full-Stack Backend Server (Zero-Dependency Node.js + Native SQLite + SSE)
 * ------------------------------------------------------------------------------------
 * Menghubungkan database perusahaan / ERP / SIEM / SCADA secara real-time ke dasbor ARTIVIGIL:
 *   - GET  /                     -> Melayani dasbor web ARTIVIGIL (index.html + assets)
 *   - GET  /api/health           -> Status server & jumlah baris di SQLite
 *   - GET  /api/telemetry        -> Ambil riwayat telemetri tersimpan dari SQLite
 *   - POST /api/ingest           -> Terima 1 atau banyak record JSON dari ERP/DB, hitung skor AI, simpan ke SQLite, & push via SSE
 *   - GET  /api/stream           -> Server-Sent Events (SSE) push real-time ke browser
 *   - GET  /api/audit            -> Ambil Log Audit SPI permanen (append-only) dari SQLite
 *   - POST /api/audit            -> Catat entri Log Audit baru ke SQLite
 *
 * Jalankan: node backend/server.mjs
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DB_PATH = path.join(__dirname, 'artivigil.db');
const PORT = Number(process.env.PORT || 8080);
const API_KEY = process.env.ARTIVIGIL_API_KEY || 'AV-BUMN-DEMO-2026';
const STARTED_AT = Date.now();

// ============================================================================
// 1. INITIALIZE SQLITE DATABASE & SCHEMA
// ============================================================================
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS telemetry_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    record_uid TEXT UNIQUE NOT NULL,
    entity_key TEXT NOT NULL,
    timestamp TEXT NOT NULL,
    unit TEXT NOT NULL,
    erp_cost_idr REAL NOT NULL,
    it_log_events REAL NOT NULL,
    sensor_metric REAL NOT NULL,
    score_autoencoder REAL NOT NULL,
    score_lstm REAL NOT NULL,
    score_transformer REAL NOT NULL,
    fused_risk_score REAL NOT NULL,
    severity TEXT NOT NULL,
    root_cause TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'API_INGEST',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_telemetry_entity ON telemetry_records(entity_key, id DESC);

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    role TEXT NOT NULL,
    category TEXT NOT NULL,
    detail TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Baseline reference statistics per BUMN entity (derived from normal operations)
const ENTITY_BASELINES = {
  PLN_SIMULASI: {
    unit: 'PLTU Paiton Unit 1-2',
    erp: { mean: 196_000_000, std: 6_200_000, label: 'Biaya Operasional ERP' },
    it: { mean: 3.1, std: 1.4, label: 'Kejadian Log Sistem IT' },
    sensor: { mean: 86.7, std: 0.72, label: 'Efisiensi Sensor Turbin' },
  },
  PERTAMINA_SIMULASI: {
    unit: 'Pertamina Region JBB',
    erp: { mean: 100_000_000, std: 3_500_000, label: 'Biaya Distribusi ERP' },
    it: { mean: 3.4, std: 1.3, label: 'Kejadian Log Sistem IT' },
    sensor: { mean: 99.4, std: 0.25, label: 'Sensor Tekanan Pipa' },
  },
  AI4I_2020_PUBLIC: {
    unit: 'Industrial CNC Line (UCI)',
    erp: { mean: 300.0, std: 1.8, label: 'Air Temperature [K]' },
    it: { mean: 40.0, std: 8.5, label: 'Torque [Nm]' },
    sensor: { mean: 105.0, std: 45.0, label: 'Tool Wear [min]' },
  },
};

function getBaseline(entityKey) {
  return ENTITY_BASELINES[entityKey] || ENTITY_BASELINES.PLN_SIMULASI;
}

// Seed initial baseline audit log if DB is brand new
const auditCount = db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get().c;
if (auditCount === 0) {
  db.prepare('INSERT INTO audit_logs (timestamp, role, category, detail) VALUES (?, ?, ?, ?)').run(
    new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' }),
    'Sistem Backend',
    'Database SQLite',
    'Inisialisasi database SQLite ARTIVIGIL & endpoint ingest real-time (POST /api/ingest)'
  );
}

// ============================================================================
// 2. REAL-TIME AI ANOMALY SCORING ENGINE (Multivariate Z-Score + Temporal Delta)
// ============================================================================
const stmtLastByEntity = db.prepare(
  'SELECT erp_cost_idr, it_log_events, sensor_metric FROM telemetry_records WHERE entity_key = ? ORDER BY id DESC LIMIT 1'
);

const stmtInsertTelemetry = db.prepare(`
  INSERT INTO telemetry_records (
    record_uid, entity_key, timestamp, unit,
    erp_cost_idr, it_log_events, sensor_metric,
    score_autoencoder, score_lstm, score_transformer, fused_risk_score,
    severity, root_cause, source
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const stmtInsertAudit = db.prepare(
  'INSERT INTO audit_logs (timestamp, role, category, detail) VALUES (?, ?, ?, ?)'
);

function scoreAndPersistRecord(payload) {
  const entityKey = String(payload.entity_key || 'PLN_SIMULASI');
  const base = getBaseline(entityKey);
  const erp = Number(payload.erp_cost_idr);
  const it = Number(payload.it_log_events);
  const sensor = Number(payload.sensor_metric);

  if (!Number.isFinite(erp) || !Number.isFinite(it) || !Number.isFinite(sensor)) {
    throw new Error('Field numerik wajib diisi: erp_cost_idr, it_log_events, sensor_metric');
  }

  const prev = stmtLastByEntity.get(entityKey);
  const zErp = (erp - base.erp.mean) / base.erp.std;
  const zIt = (it - base.it.mean) / base.it.std;
  const zSens = (sensor - base.sensor.mean) / base.sensor.std;

  const absZ = [Math.abs(zErp), Math.abs(zIt), Math.abs(zSens)];
  const deltas = prev
    ? [
        Math.abs(erp - prev.erp_cost_idr) / base.erp.std,
        Math.abs(it - prev.it_log_events) / base.it.std,
        Math.abs(sensor - prev.sensor_metric) / base.sensor.std,
      ]
    : [0, 0, 0];

  const l2 = Math.sqrt(absZ.reduce((a, z) => a + z * z, 0) / 3);
  const meanZ = absZ.reduce((a, z) => a + z, 0) / 3;
  const meanDelta = deltas.reduce((a, d) => a + d, 0) / 3;
  const maxZ = Math.max(...absZ);
  const multiSpike = absZ.filter((z) => z >= 2.2).length >= 2 ? 12 : 0;

  const ae = Number(Math.min(100, Math.max(0, l2 * 15.5)).toFixed(2));
  const lstm = Number(Math.min(100, Math.max(0, meanZ * 10.5 + meanDelta * 10.0)).toFixed(2));
  const tf = Number(Math.min(100, Math.max(0, maxZ * 13.5 + multiSpike)).toFixed(2));
  const fused = Number(Math.min(100, Math.max(0, 0.35 * ae + 0.30 * lstm + 0.35 * tf)).toFixed(2));
  const severity = fused >= 70 ? 'Critical' : fused >= 45 ? 'Medium' : 'Low';

  const drivers = [
    { label: base.erp.label, z: Math.abs(zErp) },
    { label: base.it.label, z: Math.abs(zIt) },
    { label: base.sensor.label, z: Math.abs(zSens) },
  ].sort((a, b) => b.z - a.z);

  const rootCause = severity === 'Low'
    ? 'Operasi Normal (DB Stream)'
    : `[DB LIVE] Deviasi ${drivers[0].label} (${drivers[0].z.toFixed(1).replace('.', ',')}σ dari baseline)`;

  const ts = payload.timestamp
    ? String(payload.timestamp)
    : new Date().toISOString().slice(0, 16).replace('T', ' ');
  const unit = String(payload.unit || base.unit);
  const source = String(payload.source || 'ERP_API_INGEST');
  const recordUid = `DB-${entityKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  stmtInsertTelemetry.run(
    recordUid, entityKey, ts, unit,
    erp, it, sensor,
    ae, lstm, tf, fused,
    severity, rootCause, source
  );

  if (severity === 'Critical') {
    stmtInsertAudit.run(
      new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' }),
      'ARTIVIGIL Engine',
      'DB Real-Time Alert',
      `Anomali Kritis (${unit}, Skor ${fused}) dari ${source}: ${rootCause}`
    );
  }

  return {
    id: recordUid,
    entity_key: entityKey,
    timestamp: ts,
    unit,
    erp_cost_idr: erp,
    it_log_events: it,
    sensor_metric: sensor,
    normFeatures: {
      erp_cost_idr: Number(zErp.toFixed(3)),
      it_log_events: Number(zIt.toFixed(3)),
      sensor_metric: Number(zSens.toFixed(3)),
    },
    actual_anomaly: severity === 'Critical' ? 1 : 0,
    rule_flag: 0,
    score_autoencoder: ae,
    score_lstm: lstm,
    score_transformer: tf,
    fused_risk_score: fused,
    severity,
    rootCause,
    source,
    isLive: true,
  };
}

// ============================================================================
// 3. SERVER-SENT EVENTS (SSE) REAL-TIME BROADCAST HUB
// ============================================================================
const sseClients = new Set();

function broadcastRecord(record) {
  const payload = `event: telemetry\ndata: ${JSON.stringify(record)}\n\n`;
  for (const client of sseClients) {
    if (!client.entity || client.entity === 'ALL' || client.entity === record.entity_key) {
      try { client.res.write(payload); } catch { sseClients.delete(client); }
    }
  }
}

// Heartbeat keep-alive every 20s
setInterval(() => {
  for (const client of sseClients) {
    try { client.res.write(': keepalive\n\n'); } catch { sseClients.delete(client); }
  }
}, 20000);

// ============================================================================
// 4. HTTP SERVER (REST API + SSE + STATIC DASHBOARD)
// ============================================================================
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2_000_000) reject(new Error('Payload terlalu besar'));
    });
    req.on('end', () => {
      try { resolve(raw ? JSON.parse(raw) : {}); }
      catch { reject(new Error('Format JSON tidak valid')); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  // CORS Preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end();
    return;
  }

  // --- API: Health ---
  if (pathname === '/api/health' && req.method === 'GET') {
    const totalRows = db.prepare('SELECT COUNT(*) AS c FROM telemetry_records').get().c;
    const totalAudit = db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get().c;
    sendJson(res, 200, {
      status: 'ok',
      service: 'ARTIVIGIL Full-Stack Engine',
      database: 'SQLite (WAL Mode)',
      db_file: 'backend/artivigil.db',
      stored_telemetry_rows: totalRows,
      stored_audit_rows: totalAudit,
      sse_clients: sseClients.size,
      uptime_sec: Math.round((Date.now() - STARTED_AT) / 1000),
    });
    return;
  }

  // --- API: SSE Real-Time Stream ---
  if (pathname === '/api/stream' && req.method === 'GET') {
    const entity = urlObj.searchParams.get('entity') || 'ALL';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ entity, ts: new Date().toISOString() })}\n\n`);
    const client = { res, entity };
    sseClients.add(client);
    req.on('close', () => sseClients.delete(client));
    return;
  }

  // --- API: Fetch Stored Telemetry ---
  if (pathname === '/api/telemetry' && req.method === 'GET') {
    const entity = urlObj.searchParams.get('entity') || 'PLN_SIMULASI';
    const limit = Math.min(500, Math.max(1, Number(urlObj.searchParams.get('limit') || 60)));
    const rows = db.prepare(
      'SELECT * FROM telemetry_records WHERE entity_key = ? ORDER BY id DESC LIMIT ?'
    ).all(entity, limit).reverse().map((r) => ({
      id: r.record_uid,
      entity_key: r.entity_key,
      timestamp: r.timestamp,
      unit: r.unit,
      erp_cost_idr: r.erp_cost_idr,
      it_log_events: r.it_log_events,
      sensor_metric: r.sensor_metric,
      actual_anomaly: r.severity === 'Critical' ? 1 : 0,
      rule_flag: 0,
      score_autoencoder: r.score_autoencoder,
      score_lstm: r.score_lstm,
      score_transformer: r.score_transformer,
      fused_risk_score: r.fused_risk_score,
      severity: r.severity,
      rootCause: r.root_cause,
      source: r.source,
      isLive: true,
    }));
    sendJson(res, 200, { entity, count: rows.length, rows });
    return;
  }

  // --- API: Ingest Real Telemetry from Company ERP / DB / SCADA ---
  if (pathname === '/api/ingest' && req.method === 'POST') {
    try {
      const providedKey = req.headers['x-api-key'];
      if (!providedKey || providedKey !== API_KEY) {
        sendJson(res, 401, { error: 'Header X-API-Key wajib diisi dan valid' });
        return;
      }
      const body = await readJsonBody(req);
      const items = Array.isArray(body) ? body : [body];
      const saved = items.map((item) => {
        const rec = scoreAndPersistRecord(item);
        broadcastRecord(rec);
        return rec;
      });
      sendJson(res, 201, { status: 'ingested', count: saved.length, records: saved });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  // --- API: Persistent SPI Audit Logs ---
  if (pathname === '/api/audit' && req.method === 'GET') {
    const logs = db.prepare('SELECT timestamp, role, category, detail FROM audit_logs ORDER BY id DESC LIMIT 100').all();
    sendJson(res, 200, { count: logs.length, logs });
    return;
  }

  if (pathname === '/api/audit' && req.method === 'POST') {
    try {
      const providedKey = req.headers['x-api-key'];
      if (!providedKey || providedKey !== API_KEY) {
        sendJson(res, 401, { error: 'Header X-API-Key wajib diisi dan valid' });
        return;
      }
      const body = await readJsonBody(req);
      const ts = body.timestamp || new Date().toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'medium' });
      stmtInsertAudit.run(ts, String(body.role || 'User'), String(body.category || 'Umum'), String(body.detail || ''));
      sendJson(res, 201, { status: 'logged' });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  // --- Static Dashboard File Serving (strict root confinement) ---
  const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(ROOT_DIR, relPath);
  const rootPrefix = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : ROOT_DIR + path.sep;
  if ((fullPath !== ROOT_DIR && !fullPath.startsWith(rootPrefix)) || fullPath.endsWith('.db') || fullPath.includes(`${path.sep}backend${path.sep}`)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(fullPath).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not Found');
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('==============================================================');
  console.log(' ARTIVIGIL Full-Stack Backend (SQLite + REST Ingest + SSE)');
  console.log(` Dashboard URL : http://127.0.0.1:${PORT}`);
  console.log(` Ingest API    : POST http://127.0.0.1:${PORT}/api/ingest`);
  console.log(` SSE Stream    : GET  http://127.0.0.1:${PORT}/api/stream`);
  console.log(` SQLite DB     : ${DB_PATH}`);
  console.log(` API Key       : ${API_KEY}`);
  console.log('==============================================================');
});
