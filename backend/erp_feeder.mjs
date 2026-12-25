/**
 * ARTIVIGIL External BUMN ERP / SCADA Database Feeder Simulator
 * -------------------------------------------------------------
 * Mensimulasikan sistem eksternal perusahaan (SAP/ERP, SIEM IT Log, Sensor SCADA)
 * yang mendorong data baru ke ARTIVIGIL melalui HTTP POST /api/ingest.
 *
 * Cara pakai:
 *   node backend/erp_feeder.mjs                       (default: PLN_SIMULASI tiap 3 detik)
 *   node backend/erp_feeder.mjs PERTAMINA_SIMULASI 4  (Pertamina tiap 4 detik)
 */

const ENTITY = process.argv[2] || 'PLN_SIMULASI';
const INTERVAL_SEC = Math.max(1, Number(process.argv[3] || 3));
const API_URL = process.env.ARTIVIGIL_API || 'http://127.0.0.1:8080/api/ingest';
const API_KEY = process.env.ARTIVIGIL_API_KEY || 'AV-BUMN-DEMO-2026';

let tick = 0;

function buildSamplePayload(entityKey, forceAnomaly = false) {
  const isAnom = forceAnomaly || Math.random() < 0.12;
  const now = new Date();
  const ts = now.toISOString().slice(0, 16).replace('T', ' ');

  if (entityKey === 'PERTAMINA_SIMULASI') {
    return {
      entity_key: entityKey,
      unit: 'Pertamina Region JBB',
      timestamp: ts,
      source: 'SAP_ERP_CDC_FEED',
      erp_cost_idr: Math.round(isAnom ? 122_000_000 + Math.random() * 14_000_000 : 100_000_000 + (Math.random() - 0.5) * 6_000_000),
      it_log_events: Math.round(isAnom ? 14 + Math.random() * 10 : 2 + Math.random() * 3),
      sensor_metric: Number((isAnom ? 97.6 - Math.random() * 0.8 : 99.4 + (Math.random() - 0.5) * 0.35).toFixed(2)),
    };
  }

  return {
    entity_key: 'PLN_SIMULASI',
    unit: 'PLTU Paiton Unit 1-2',
    timestamp: ts,
    source: 'SAP_ERP_SCADA_CDC',
    erp_cost_idr: Math.round(isAnom ? 236_000_000 + Math.random() * 24_000_000 : 196_000_000 + (Math.random() - 0.5) * 10_000_000),
    it_log_events: Math.round(isAnom ? 14 + Math.random() * 12 : 2 + Math.random() * 3),
    sensor_metric: Number((isAnom ? 82.0 - Math.random() * 2.5 : 86.7 + (Math.random() - 0.5) * 1.0).toFixed(2)),
  };
}

async function sendTick() {
  tick++;
  const payload = buildSamplePayload(ENTITY, tick === 3);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    const rec = data.records && data.records[0];
    if (rec) {
      console.log(`[Tick #${tick}] ${rec.timestamp} | ${rec.unit} | Skor ${rec.fused_risk_score} (${rec.severity}) | ${rec.rootCause}`);
    } else {
      console.log(`[Tick #${tick}] Response:`, data);
    }
  } catch (err) {
    console.error(`[Tick #${tick}] Gagal mengirim ke ${API_URL}:`, err.message);
  }
}

console.log(`Memulai ERP/SCADA Feeder -> ${API_URL} (${ENTITY}, tiap ${INTERVAL_SEC} detik)...`);
sendTick();
setInterval(sendTick, INTERVAL_SEC * 1000);
