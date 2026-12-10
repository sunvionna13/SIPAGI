/**
 * SIPAGI — components/chart.js
 * ---------------------------------------------------------------------------
 * Pembungkus Chart.js (dimuat dari CDN di index.html).
 * - Menyamakan gaya grafik (font, warna, legenda).
 * - Jika Chart.js gagal dimuat atau terjadi error, grafik diganti pesan
 *   yang informatif sehingga halaman tetap berjalan.
 * - Setiap halaman wajib menghancurkan grafik saat ditinggalkan
 *   (destroyCharts) agar tidak terjadi error "Canvas is already in use".
 */

import { escapeHtml } from '../utils.js';
import { refreshIcons } from '../router.js';
import { renderChartFallback } from './ui.js';

/** Warna grafik yang konsisten dengan tema SIPAGI. */
export const CHART_COLORS = Object.freeze({
  primary: '#087F6A',
  primarySoft: 'rgba(8, 127, 106, 0.14)',
  mint: '#DDF4EC',
  info: '#1D5E9E',
  warning: '#D98A00',
  danger: '#B42318',
  neutral: '#7C8F89',
  grid: '#E5EBE8'
});

let defaultsApplied = false;

/** Apakah Chart.js tersedia? */
export function isChartAvailable() {
  return typeof window.Chart === 'function';
}

function applyDefaults() {
  if (defaultsApplied || !isChartAvailable()) {
    return;
  }
  defaultsApplied = true;
  const { Chart } = window;
  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = '#5A6F69';
  Chart.defaults.borderColor = CHART_COLORS.grid;
  Chart.defaults.maintainAspectRatio = false;
  Chart.defaults.responsive = true;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.boxWidth = 8;
  Chart.defaults.plugins.tooltip.padding = 10;
  Chart.defaults.plugins.tooltip.cornerRadius = 8;
}

/**
 * Menggambar grafik di dalam container (biasanya <div class="chart-container">).
 * @param {HTMLElement} container
 * @param {object} config - konfigurasi Chart.js ({ type, data, options })
 * @param {{ label: string, fallbackMessage?: string }} options
 *   label → deskripsi grafik untuk pembaca layar.
 * @returns {object|null} instance Chart, atau null jika grafik tidak dapat dibuat
 */
export function renderChart(container, config, {
  label,
  fallbackMessage = 'Grafik tidak dapat ditampilkan karena library Chart.js gagal dimuat. Periksa koneksi internet lalu muat ulang halaman.'
}) {
  if (!container) {
    return null;
  }
  if (!isChartAvailable()) {
    container.innerHTML = renderChartFallback(fallbackMessage);
    refreshIcons(container);
    return null;
  }

  applyDefaults();
  container.innerHTML = `<canvas role="img" aria-label="${escapeHtml(label)}"></canvas>`;
  try {
    return new window.Chart(container.querySelector('canvas'), config);
  } catch (error) {
    console.error('[SIPAGI] Grafik gagal dibuat:', error);
    container.innerHTML = renderChartFallback('Grafik gagal ditampilkan. Data tetap tersedia dalam tabel atau ringkasan.');
    refreshIcons(container);
    return null;
  }
}

/** Menghancurkan daftar grafik (dipanggil saat halaman ditinggalkan atau dirender ulang). */
export function destroyCharts(charts) {
  (charts || []).forEach((chart) => {
    if (chart && typeof chart.destroy === 'function') {
      try {
        chart.destroy();
      } catch (error) {
        // Grafik yang sudah dihapus dari halaman boleh diabaikan.
      }
    }
  });
  if (Array.isArray(charts)) {
    charts.length = 0;
  }
}
