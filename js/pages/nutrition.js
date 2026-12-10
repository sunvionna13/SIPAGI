/**
 * SIPAGI — pages/nutrition.js
 * ---------------------------------------------------------------------------
 * Status Gizi berbasis Indeks Massa Tubuh (IMT).
 *
 * IMT = berat badan (kg) / tinggi badan (m)², ditampilkan dua angka desimal.
 * Kategori IMT dewasa (klasifikasi WHO) HANYA diterapkan untuk usia ≥ 18 tahun
 * pada tanggal pengukuran. Untuk usia < 18 tahun ditampilkan keterangan bahwa
 * penilaian memerlukan IMT menurut umur (IMT/U). Pasien tanpa pengukuran tidak
 * diberi kategori. Hasil adalah skrining sederhana, bukan diagnosis klinis.
 *
 * - Administrator & Tenaga Gizi: ringkasan semua pasien + detail per pasien.
 * - Pasien: detail miliknya sendiri.
 * Parameter URL: ?userId=<id> memilih pasien.
 */

import { getRecordById } from '../storage.js';
import { can } from '../auth.js';
import { buildHref, refreshIcons } from '../router.js';
import {
  BMI_CATEGORIES,
  ADULT_AGE,
  escapeHtml,
  formatDate,
  formatNumber,
  calculateAge,
  getInitials,
  truncateText,
  debounce
} from '../utils.js';
import { GENDERS, getOptionLabel } from '../data.js';
import { getUserMap, getPatientSummaries, getNutritionHistory, SUMMARY_STATUS } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatCard,
  renderStatusBadge,
  renderEmptyState,
  renderAlert,
  renderSearchInput,
  renderFilterControl,
  renderOptions
} from '../components/ui.js';
import { createDataTable } from '../components/table.js';
import { renderChart, destroyCharts, CHART_COLORS } from '../components/chart.js';

const STATUS_FILTER_OPTIONS = [
  ...BMI_CATEGORIES.map((category) => ({ value: category.key, label: category.label })),
  { value: 'minor', label: 'Remaja (perlu IMT/U)' },
  { value: 'no-data', label: 'Belum diukur' },
  { value: 'unknown-age', label: 'Usia tidak diketahui' }
];

function badgeFor(assessment) {
  if (assessment.status === 'classified' && assessment.category) {
    return renderStatusBadge(assessment.category.label, assessment.category.variant);
  }
  const status = SUMMARY_STATUS[assessment.status] || SUMMARY_STATUS.invalid;
  return renderStatusBadge(status.label, status.variant);
}

function formatChange(change) {
  if (change === null || change === undefined) {
    return '-';
  }
  if (change === 0) {
    return '0,00';
  }
  return `${change > 0 ? '+' : '−'}${formatNumber(Math.abs(change), 2)}`;
}

export async function render(container, { session, params }) {
  const isPatient = session.role === 'patient';
  const canManageMeasurements = can('anthropometry.manage', session);
  const charts = [];
  let historyTable = null;

  // Pasien default: dari URL, atau pasien pertama yang sudah memiliki pengukuran.
  const initialSummaries = isPatient ? [] : getPatientSummaries();
  let selectedId = isPatient
    ? session.userId
    : (params.get('userId')
      || (initialSummaries.find((summary) => summary.latest) || initialSummaries[0] || { user: {} }).user.id
      || '');

  const filters = { search: '', status: '' };

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Status Gizi',
      description: isPatient
        ? 'Hasil perhitungan IMT dari pengukuran Anda.'
        : 'Hasil IMT otomatis dari data antropometri setiap pasien.'
    })}

    <div class="section">
      ${renderAlert('info', 'Tentang perhitungan ini', `IMT = berat (kg) ÷ tinggi (m)². Kategori IMT dewasa (klasifikasi WHO) hanya diterapkan untuk usia ≥ ${ADULT_AGE} tahun pada tanggal pengukuran; anak dan remaja dinilai dengan IMT menurut umur (IMT/U). Hasil ini skrining sederhana, bukan diagnosis klinis.`)}
    </div>

    ${isPatient ? '' : `
      <section class="card section">
        <header class="card__header">
          <div>
            <h3 class="card__title">Ringkasan status gizi pasien</h3>
            <p class="card__subtitle">Berdasarkan pengukuran terakhir setiap pasien</p>
          </div>
        </header>
        <div class="card__body">
          <div class="filter-bar mb-0">
            ${renderSearchInput({ id: 'nutrition-search', placeholder: 'Cari nama pasien…' })}
            ${renderFilterControl({ id: 'nutrition-status', label: 'Filter kategori IMT', options: STATUS_FILTER_OPTIONS, allLabel: 'Semua status' })}
          </div>
        </div>
        <div class="card__body card__body--flush" data-summary-table></div>
      </section>`}

    <section class="card" data-detail-card tabindex="-1">
      <header class="card__header">
        <div>
          <h3 class="card__title">${isPatient ? 'Status gizi saya' : 'Detail pasien'}</h3>
          <p class="card__subtitle">Tren IMT dan riwayat perubahan</p>
        </div>
        ${isPatient ? '' : `
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="nutrition-patient">Pilih pasien</label>
            <select class="form-control" id="nutrition-patient">
              ${renderOptions(initialSummaries.map((summary) => ({
                value: summary.user.id,
                label: `${summary.user.name}${summary.user.status !== 'active' ? ' (nonaktif)' : ''}`
              })), selectedId)}
            </select>
          </div>`}
      </header>
      <div class="card__body" data-detail></div>
    </section>`;

  /* ------------------------- Ringkasan semua pasien ---------------------- */

  let summaryTable = null;
  function getSummaryRows() {
    const keyword = filters.search.toLowerCase();
    return getPatientSummaries().filter((summary) => (!keyword || summary.user.name.toLowerCase().includes(keyword))
      && (!filters.status || summary.statusKey === filters.status));
  }

  if (!isPatient) {
    summaryTable = createDataTable(container.querySelector('[data-summary-table]'), {
      caption: 'Ringkasan status gizi pasien',
      rowKey: 'id',
      pageSize: 10,
      initialSort: { key: 'name', direction: 'asc' },
      rows: getSummaryRows().map((summary) => ({ ...summary, id: summary.user.id })),
      emptyState: { icon: 'activity', title: 'Tidak ada pasien yang cocok', text: 'Ubah kata kunci atau filter kategori.' },
      columns: [
        {
          key: 'name',
          label: 'Pasien',
          sortable: true,
          sortValue: (row) => row.user.name,
          render: (row) => `
            <span class="table-user__name">${escapeHtml(row.user.name)}</span>
            <span class="table-user__meta">${row.user.status !== 'active' ? 'Akun nonaktif' : escapeHtml(getOptionLabel(GENDERS, row.user.gender))}</span>`
        },
        {
          key: 'age',
          label: 'Usia',
          sortable: true,
          align: 'numeric',
          sortValue: (row) => calculateAge(row.user.birthDate),
          render: (row) => {
            const age = calculateAge(row.user.birthDate);
            return age === null ? '-' : `${age} th`;
          }
        },
        { key: 'latest', label: 'Pengukuran terakhir', sortable: true, sortValue: (row) => (row.latest ? row.latest.date : ''), render: (row) => (row.latest ? escapeHtml(formatDate(row.latest.date)) : '-') },
        { key: 'count', label: 'Jumlah', align: 'numeric', sortable: true, sortValue: (row) => row.measurementCount, render: (row) => String(row.measurementCount) },
        { key: 'bmi', label: 'IMT', align: 'numeric', sortable: true, sortValue: (row) => (row.assessment ? row.assessment.bmi : null), render: (row) => (row.assessment && row.assessment.bmi !== null ? escapeHtml(formatNumber(row.assessment.bmi, 2)) : '-') },
        { key: 'status', label: 'Status', sortable: true, sortValue: (row) => row.badge.label, render: (row) => renderStatusBadge(row.badge.label, row.badge.variant) },
        {
          key: 'actions',
          label: 'Aksi',
          align: 'actions',
          render: (row) => renderButton({ label: 'Lihat', icon: 'eye', size: 'sm', variant: 'soft', action: 'select-patient', attrs: { 'data-id': row.user.id, 'aria-label': `Lihat detail status gizi ${row.user.name}` } })
        }
      ]
    });
  }

  function refreshSummary() {
    if (summaryTable) {
      summaryTable.update(getSummaryRows().map((summary) => ({ ...summary, id: summary.user.id })), { resetPage: true });
    }
  }

  /* ------------------------------ Detail pasien -------------------------- */

  function renderDetail() {
    destroyCharts(charts);
    if (historyTable) {
      historyTable.destroy();
      historyTable = null;
    }

    const target = container.querySelector('[data-detail]');
    const userMap = getUserMap();
    const user = userMap.get(selectedId);

    if (!user || user.role !== 'patient') {
      target.innerHTML = renderEmptyState({
        icon: 'user-x',
        title: selectedId ? 'Pasien tidak ditemukan' : 'Belum ada pasien',
        text: selectedId ? 'Data pasien mungkin sudah direset. Pilih pasien lain.' : 'Tambahkan akun pasien di menu Data Pengguna.'
      });
      refreshIcons(target);
      return;
    }

    const age = calculateAge(user.birthDate);
    const history = getNutritionHistory(user.id, userMap);
    const header = `
      <div class="table-user mb-4">
        <span class="avatar avatar--lg" aria-hidden="true">${escapeHtml(getInitials(user.name))}</span>
        <span>
          <span class="table-user__name">${escapeHtml(user.name)}</span>
          <span class="table-user__meta">
            ${age !== null ? `${age} tahun` : 'Tanggal lahir belum tercatat'} · ${escapeHtml(getOptionLabel(GENDERS, user.gender))}
            ${user.status !== 'active' ? ' · Akun nonaktif' : ''}
          </span>
        </span>
      </div>`;

    if (!history.length) {
      target.innerHTML = `
        ${header}
        ${renderEmptyState({
          icon: 'ruler',
          title: 'Belum ada data antropometri',
          text: 'IMT dan kategori status gizi belum dapat ditampilkan karena pasien ini belum memiliki pengukuran.',
          action: canManageMeasurements ? { label: 'Catat pengukuran', icon: 'plus', href: buildHref('anthropometry', { userId: user.id, add: '1' }) } : null
        })}`;
      refreshIcons(target);
      return;
    }

    const latest = history[0];
    const { assessment, measurement } = latest;
    const classified = assessment.status === 'classified' && assessment.category;

    let statusAlert = '';
    if (assessment.status === 'minor') {
      statusAlert = renderAlert('info', 'Kategori IMT dewasa tidak diterapkan', assessment.message);
    } else if (assessment.status === 'unknown-age') {
      statusAlert = renderAlert('warning', 'Tanggal lahir belum tercatat', 'Lengkapi tanggal lahir di Data Pengguna agar kategori IMT dewasa dapat ditentukan.');
    }

    target.innerHTML = `
      ${header}

      <div class="grid grid-4 section">
        ${renderStatCard({
          label: 'IMT terakhir',
          value: assessment.bmi !== null ? formatNumber(assessment.bmi, 2) : '-',
          icon: 'activity',
          variant: classified ? assessment.category.variant : 'info',
          meta: classified ? assessment.category.label : (SUMMARY_STATUS[assessment.status] || SUMMARY_STATUS.invalid).label
        })}
        ${renderStatCard({ label: 'Berat badan', value: `${formatNumber(measurement.weight, 1)} kg`, icon: 'scale', variant: 'neutral', meta: `Diukur ${formatDate(measurement.date)}` })}
        ${renderStatCard({ label: 'Tinggi badan', value: `${formatNumber(measurement.height, 1)} cm`, icon: 'ruler', variant: 'neutral', meta: `${history.length} pengukuran tercatat` })}
        ${renderStatCard({
          label: 'Perubahan IMT',
          value: formatChange(latest.bmiChange),
          icon: 'trending-up',
          variant: 'info',
          meta: latest.bmiChange === null ? 'Pengukuran pertama' : `Dibanding ${formatDate(history[1].measurement.date)}`
        })}
      </div>

      ${statusAlert ? `<div class="section">${statusAlert}</div>` : ''}

      <div class="grid grid-main-aside section">
        <section class="card">
          <header class="card__header">
            <div>
              <h4 class="card__title">Grafik tren IMT</h4>
              <p class="card__subtitle">${classified ? 'Garis putus-putus menandai batas kategori IMT dewasa' : 'Nilai IMT dari setiap pengukuran'}</p>
            </div>
          </header>
          <div class="card__body"><div class="chart-container" data-chart="bmi-trend"></div></div>
        </section>
        ${assessment.status === 'minor' ? `
        <section class="card">
          <header class="card__header"><h4 class="card__title">Penilaian anak dan remaja</h4></header>
          <div class="card__body">
            <p class="text-sm">Pasien berusia di bawah ${ADULT_AGE} tahun. Kategori IMT dewasa tidak digunakan.</p>
            <p class="text-sm text-muted">Status gizi anak dan remaja dinilai dengan IMT menurut umur (IMT/U) berdasarkan standar antropometri anak. Nilai IMT di halaman ini hanya ditampilkan sebagai catatan pengukuran dan perlu ditafsirkan oleh tenaga gizi.</p>
          </div>
        </section>` : `
        <section class="card">
          <header class="card__header"><h4 class="card__title">Kategori IMT dewasa</h4></header>
          <div class="card__body">
            <ul class="legend-list">
              ${BMI_CATEGORIES.map((category) => `
                <li>
                  <span><span class="legend-dot" style="background:${category.color}"></span>${escapeHtml(category.label)}</span>
                  <span>${escapeHtml(category.range)}${classified && assessment.category.key === category.key ? ` ${renderStatusBadge('Saat ini', category.variant, { plain: true })}` : ''}</span>
                </li>`).join('')}
            </ul>
            <p class="text-xs text-muted mt-4">Berlaku untuk usia ≥ ${ADULT_AGE} tahun. IMT tidak membedakan massa otot dan lemak.</p>
          </div>
        </section>`}
      </div>

      <section class="card">
        <header class="card__header">
          <div>
            <h4 class="card__title">Riwayat perubahan IMT</h4>
            <p class="card__subtitle">Perubahan dihitung terhadap pengukuran sebelumnya</p>
          </div>
          ${renderButton({ label: 'Data antropometri', icon: 'arrow-right', size: 'sm', variant: 'ghost', href: buildHref('anthropometry', { userId: user.id }) })}
        </header>
        <div class="card__body card__body--flush" data-history-table></div>
      </section>`;

    // Tabel riwayat
    historyTable = createDataTable(target.querySelector('[data-history-table]'), {
      caption: `Riwayat IMT ${user.name}`,
      rowKey: 'id',
      pageSize: 10,
      initialSort: { key: 'date', direction: 'desc' },
      rows: history.map((entry) => ({ ...entry, id: entry.measurement.id })),
      columns: [
        { key: 'date', label: 'Tanggal', sortable: true, sortValue: (row) => `${row.measurement.date} ${row.measurement.createdAt}`, render: (row) => escapeHtml(formatDate(row.measurement.date)) },
        { key: 'age', label: 'Usia saat diukur', align: 'numeric', render: (row) => (row.assessment.age === null ? '-' : `${row.assessment.age} th`) },
        { key: 'weight', label: 'Berat (kg)', align: 'numeric', render: (row) => escapeHtml(formatNumber(row.measurement.weight, 1)) },
        { key: 'height', label: 'Tinggi (cm)', align: 'numeric', render: (row) => escapeHtml(formatNumber(row.measurement.height, 1)) },
        { key: 'bmi', label: 'IMT', align: 'numeric', sortable: true, sortValue: (row) => row.assessment.bmi, render: (row) => (row.assessment.bmi !== null ? escapeHtml(formatNumber(row.assessment.bmi, 2)) : '-') },
        { key: 'change', label: 'Perubahan', align: 'numeric', render: (row) => escapeHtml(formatChange(row.bmiChange)) },
        { key: 'status', label: 'Status', render: (row) => badgeFor(row.assessment) },
        { key: 'notes', label: 'Catatan', render: (row) => escapeHtml(truncateText(row.measurement.notes || '-', 50)) }
      ]
    });

    // Grafik tren (dari yang terlama)
    const points = [...history].reverse().filter((entry) => entry.assessment.bmi !== null);
    const labels = points.map((entry) => formatDate(entry.measurement.date));
    const datasets = [{
      label: 'IMT',
      data: points.map((entry) => entry.assessment.bmi),
      borderColor: CHART_COLORS.primary,
      backgroundColor: CHART_COLORS.primarySoft,
      pointBackgroundColor: points.map((entry) => (entry.assessment.category ? entry.assessment.category.color : CHART_COLORS.info)),
      pointRadius: 5,
      fill: true,
      tension: 0.3
    }];
    if (classified) {
      [
        { value: 18.5, label: 'Batas 18,5', color: CHART_COLORS.warning },
        { value: 25, label: 'Batas 25', color: CHART_COLORS.warning },
        { value: 30, label: 'Batas 30', color: CHART_COLORS.danger }
      ].forEach((line) => datasets.push({
        label: line.label,
        data: points.map(() => line.value),
        borderColor: line.color,
        borderDash: [6, 6],
        borderWidth: 1.5,
        pointRadius: 0,
        pointHoverRadius: 0,
        fill: false
      }));
    }
    charts.push(renderChart(target.querySelector('[data-chart="bmi-trend"]'), {
      type: 'line',
      data: { labels, datasets },
      options: {
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'bottom', display: classified } },
        scales: { y: { suggestedMin: classified ? 16 : undefined, suggestedMax: classified ? 32 : undefined } }
      }
    }, { label: `Tren IMT ${user.name}: ${points.map((entry) => `${formatDate(entry.measurement.date)} ${formatNumber(entry.assessment.bmi, 2)}`).join(', ')}` }));

    refreshIcons(target);
  }

  function selectPatient(userId, { scroll = false } = {}) {
    selectedId = userId;
    const select = container.querySelector('#nutrition-patient');
    if (select) {
      select.value = userId;
    }
    // Simpan pilihan di alamat tanpa memuat ulang halaman.
    window.history.replaceState(null, '', buildHref('nutrition', { userId }));
    renderDetail();
    if (scroll) {
      const detailCard = container.querySelector('[data-detail-card]');
      detailCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      detailCard.focus({ preventScroll: true });
    }
  }

  /* ------------------------------- Event --------------------------------- */

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="select-patient"]');
    if (button && container.contains(button) && getRecordById('users', button.dataset.id)) {
      selectPatient(button.dataset.id, { scroll: true });
    }
  });

  container.addEventListener('change', (event) => {
    if (event.target.id === 'nutrition-patient') {
      selectPatient(event.target.value);
    } else if (event.target.id === 'nutrition-status') {
      filters.status = event.target.value;
      refreshSummary();
    }
  });

  const applySearch = debounce(() => {
    const input = container.querySelector('#nutrition-search');
    filters.search = input ? input.value.trim() : '';
    refreshSummary();
  }, 200);
  container.addEventListener('input', (event) => {
    if (event.target.id === 'nutrition-search') {
      applySearch();
    }
  });

  renderDetail();

  return () => {
    destroyCharts(charts);
    if (historyTable) {
      historyTable.destroy();
    }
    if (summaryTable) {
      summaryTable.destroy();
    }
  };
}
