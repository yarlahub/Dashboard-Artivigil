/**
 * ARTIVIGIL Motion Engine (assets/artivigil-motion.js)
 * -----------------------------------------------------------------------------
 * Modul animasi JavaScript tersendiri (60fps compositor-only: transform & opacity)
 * menggunakan Web Animations API (WAAPI) & requestAnimationFrame, dengan dukungan
 * bertingkat (tiered) untuk prefers-reduced-motion (WCAG 2.3.3).
 *
 * Kompatibel dengan Browser (window.ArtivigilMotion) & Node.js (CommonJS).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ArtivigilMotion = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const counterRafMap = new WeakMap();
  const EASE_OUT_EXPO = 'cubic-bezier(0.16, 1, 0.3, 1)';

  function prefersReduced() {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function canAnimate(el) {
    return Boolean(el && typeof el.animate === 'function');
  }

  /**
   * Animasi masuk halus (fade + subtle translateY).
   * Pada mode reduced-motion, otomatis melunak menjadi fade singkat <= 150ms.
   */
  function animateFadeSlide(el, offsetY = 12, duration = 300, delay = 0) {
    if (!canAnimate(el)) return;
    const reduced = prefersReduced();
    const keyframes = reduced
      ? [{ opacity: 0 }, { opacity: 1 }]
      : [
          { opacity: 0, transform: `translateY(${offsetY}px)` },
          { opacity: 1, transform: 'translateY(0)' },
        ];
    el.animate(keyframes, {
      duration: reduced ? Math.min(150, duration) : duration,
      delay: reduced ? 0 : delay,
      easing: EASE_OUT_EXPO,
      fill: 'backwards',
    });
  }

  /**
   * Staggered entrance kartu setiap kali user berpindah tab.
   */
  function animateViewEntrance(viewEl) {
    if (!viewEl) return;
    const targets = [];
    const directCards = viewEl.querySelectorAll(
      ':scope > div, :scope > .grid > div, :scope > #compliance-view-root > div'
    );
    directCards.forEach((el) => {
      if (targets.length < 10 && !el.classList.contains('hidden')) {
        targets.push(el);
      }
    });
    const list = targets.length ? targets : [viewEl];
    list.forEach((el, idx) => {
      animateFadeSlide(el, 14, 360, idx * 42);
    });
  }

  /**
   * Smooth KPI numeric count-up (requestAnimationFrame + cubic ease-out).
   * Membatalkan frame sebelumnya jika user mengganti entitas/slider dengan cepat.
   */
  function animateCounter(el, targetVal, formatter, duration = 520) {
    if (!el) return;
    const nextNum = Number(targetVal);
    if (!Number.isFinite(nextNum)) {
      el.textContent = formatter(targetVal);
      return;
    }

    const prevRaw = el.dataset.animVal;
    const prevNum = prevRaw !== undefined ? Number(prevRaw) : null;
    el.dataset.animVal = String(nextNum);

    if (counterRafMap.has(el)) {
      cancelAnimationFrame(counterRafMap.get(el));
      counterRafMap.delete(el);
    }

    if (prefersReduced() || (prevNum !== null && Math.abs(prevNum - nextNum) < 1e-6)) {
      el.textContent = formatter(nextNum);
      return;
    }

    const startVal = prevNum !== null && Number.isFinite(prevNum) ? prevNum : 0;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startVal + (nextNum - startVal) * eased;
      el.textContent = formatter(current);
      if (progress < 1) {
        counterRafMap.set(el, requestAnimationFrame(step));
      } else {
        el.textContent = formatter(nextNum);
        counterRafMap.delete(el);
      }
    };

    counterRafMap.set(el, requestAnimationFrame(step));
  }

  /**
   * Animasi batang XAI SHAP-style pada Drawer Detail (compositor-only scaleX).
   */
  function animateXaiBars(container) {
    if (!container) return;
    const bars = container.querySelectorAll('.xai-bar-fill');
    const reduced = prefersReduced();
    bars.forEach((bar, idx) => {
      if (!canAnimate(bar)) return;
      if (reduced) {
        bar.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 150,
          easing: 'ease-out',
          fill: 'backwards',
        });
        return;
      }
      bar.animate(
        [
          { transformOrigin: 'left center', transform: 'scaleX(0)' },
          { transformOrigin: 'left center', transform: 'scaleX(1)' },
        ],
        {
          duration: 420,
          delay: idx * 55,
          easing: EASE_OUT_EXPO,
          fill: 'backwards',
        }
      );
    });
  }

  /**
   * Animasi pembukaan modal <dialog> (Panduan BUMN, dll.).
   */
  function animateDialogOpen(dlg) {
    if (!canAnimate(dlg)) return;
    const reduced = prefersReduced();
    dlg.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: 'translateY(10px) scale(0.985)' },
            { opacity: 1, transform: 'none' },
          ],
      { duration: reduced ? 140 : 240, easing: EASE_OUT_EXPO }
    );
  }

  /**
   * Animasi masuk & keluar notifikasi toast.
   */
  function animateToastIn(el) {
    if (!canAnimate(el)) return;
    const reduced = prefersReduced();
    el.animate(
      reduced
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: 'translateY(12px) scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ],
      { duration: reduced ? 140 : 230, easing: EASE_OUT_EXPO }
    );
  }

  function animateToastOut(el, onDone) {
    if (!canAnimate(el)) {
      if (onDone) onDone();
      return;
    }
    const reduced = prefersReduced();
    const anim = el.animate(
      reduced
        ? [{ opacity: 1 }, { opacity: 0 }]
        : [
            { opacity: 1, transform: 'none' },
            { opacity: 0, transform: 'translateY(8px) scale(0.98)' },
          ],
      { duration: 180, easing: 'ease-in', fill: 'forwards' }
    );
    anim.onfinish = () => {
      if (onDone) onDone();
    };
  }

  /**
   * Animasi stroke draw-on & denyut titik anomali pada pratinjau kanan layar Login.
   */
  function animateAuthShowcase() {
    if (prefersReduced() || typeof document === 'undefined') return;
    const line = document.getElementById('auth-showcase-line');
    if (line && typeof line.getTotalLength === 'function' && canAnimate(line)) {
      const len = line.getTotalLength();
      line.style.strokeDasharray = `${len}`;
      line.animate(
        [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
        { duration: 1100, easing: EASE_OUT_EXPO, fill: 'forwards' }
      );
    }
    document.querySelectorAll('.auth-pulse-dot').forEach((dot, idx) => {
      if (!canAnimate(dot)) return;
      dot.animate(
        [
          { opacity: 1, transformBox: 'fill-box', transformOrigin: 'center', transform: 'scale(1)' },
          { opacity: 0.45, transformBox: 'fill-box', transformOrigin: 'center', transform: 'scale(1.45)' },
          { opacity: 1, transformBox: 'fill-box', transformOrigin: 'center', transform: 'scale(1)' },
        ],
        {
          duration: 1800,
          delay: idx * 350,
          iterations: Infinity,
          easing: 'ease-in-out',
        }
      );
    });
  }

  /**
   * Micro-interactions global: umpan balik tekan tombol & hover lift kartu utama.
   */
  function initMicroInteractions() {
    if (typeof document === 'undefined') return;
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (prefersReduced()) return;
        const btn =
          e.target && typeof e.target.closest === 'function'
            ? e.target.closest('button:not(:disabled):not([data-no-press-scale])')
            : null;
        if (!btn || !canAnimate(btn)) return;
        btn.animate(
          [{ transform: 'scale(1)' }, { transform: 'scale(0.97)' }, { transform: 'scale(1)' }],
          { duration: 170, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
        );
      },
      { passive: true }
    );

    document
      .querySelectorAll('#view-overview .shadow-card, #view-plans .shadow-card')
      .forEach((card) => {
        card.classList.add('motion-card-hover');
      });
  }

  /**
   * Update grafik garis Chart.js secara in-place (tanpa destroy/recreate)
   * agar pergerakan titik & lonjakan anomali saat Live Stream mengalir halus 60fps.
   */
  function smoothUpdateLineChart(chart, labels, datasets, isDark) {
    if (!chart) return false;
    const reduced = prefersReduced();
    chart.data.labels = labels;

    if (chart.data.datasets.length === datasets.length) {
      datasets.forEach((nextDs, idx) => {
        const curDs = chart.data.datasets[idx];
        Object.assign(curDs, nextDs);
      });
    } else {
      chart.data.datasets = datasets;
    }

    if (chart.options && chart.options.scales && chart.options.scales.y && chart.options.scales.y.grid) {
      chart.options.scales.y.grid.color = isDark ? '#222842' : '#F1F2F9';
    }
    if (chart.options && chart.options.plugins && chart.options.plugins.tooltip) {
      chart.options.plugins.tooltip.backgroundColor = isDark ? '#0B0E18' : '#1E1B4B';
    }
    chart.options.animation = reduced
      ? false
      : { duration: 480, easing: 'easeOutQuart' };

    chart.update();
    return true;
  }

  /**
   * Update grafik donat Severity secara in-place (tidak berputar ulang dari 0 derajat tiap tick).
   */
  function smoothUpdateDonutChart(chart, values, borderColor) {
    if (!chart || !chart.data || !chart.data.datasets || !chart.data.datasets[0]) return false;
    const reduced = prefersReduced();
    chart.data.datasets[0].data = values;
    chart.data.datasets[0].borderColor = borderColor;
    chart.options.animation = reduced
      ? false
      : { duration: 420, easing: 'easeOutQuart', animateRotate: false, animateScale: false };
    chart.update();
    return true;
  }

  /**
   * Umpan balik visual halus pada kartu grafik saat anomali Kritis masuk saat Live Stream.
   */
  function pulseAnomalyCard(el) {
    if (!canAnimate(el) || prefersReduced()) return;
    el.animate(
      [
        { transform: 'scale(1)', opacity: 1 },
        { transform: 'scale(1.004)', opacity: 0.96 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 360, easing: EASE_OUT_EXPO }
    );
  }

  return {
    version: '1.1.0',
    prefersReduced,
    animateFadeSlide,
    animateViewEntrance,
    animateCounter,
    animateXaiBars,
    animateDialogOpen,
    animateToastIn,
    animateToastOut,
    animateAuthShowcase,
    initMicroInteractions,
    smoothUpdateLineChart,
    smoothUpdateDonutChart,
    pulseAnomalyCard,
  };
});
