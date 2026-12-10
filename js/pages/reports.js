/**
 * SIPAGI — pages/reports.js
 * ---------------------------------------------------------------------------
 * Laporan rekapitulasi untuk Administrator dan Tenaga Gizi (pasien tidak dapat membuka halaman ini).
 *
 * Ringkasan: jumlah pengguna, jumlah pengukuran, distribusi kategori IMT dewasa,
 * rekap status gizi per pasien, rekap asupan makanan, dan rekap konseling.
 * Filter: rentang tanggal, pasien, kategori IMT.
 * Ekspor: CSV per bagian, JSON seluruh laporan, dan Cetak (simpan sebagai PDF lewat dialog cetak browser).
 *
 * Semua angka dihitung ulang dari storage.js melalui analytics.js, sumber yang sama
 * dengan Dashboard (TC-16). Tanpa filter, distribusi IMT di laporan sama dengan di Dashboard.
 */

import { getData, logActivity } from '../storage.js';
import { can } from '../auth.js';
import { ROLE_LABELS, refreshIcons } from '../router.js';
import {
  BMI_CATEGORIES,
  escapeHtml,
  formatDate,
  formatNumber,
  calculateAge,
  todayISO,
  nowISO,
  toCSV,
  downloadFile,
  fileTimestamp
} from '../utils.js';
import { GENDERS, MEAL_TYPES, getOptionLabel } from '../data.js';
import { getUserMap, getPatients, getPatientSummaries, getBMIDistribution, SUMMARY_STATUS } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatCard,
  renderStatusBadge,
  renderEmptyState,
  renderFilterControl
} from '../components/ui.js';
import { createDataTable } from '../components/table.js';
import { renderChart, destroyCharts } from '../components/chart.js';
import { notify } from '../components/notification.js';

/** Semua baris tabel laporan ditampilkan dalam satu halaman agar ikut tercetak. */
const REPORT_PAGE_SIZE = 100;

const ROLE_ORDER = ['admin', 'nutritionist', 'patient'];

const CATEGORY_FILTER_OPTIONS = [
  ...BMI_CATEGORIES.map((category) => ({ value: category.key, label: `${category.label} (IMT ${category.range})` })),
  { value: 'minor', label: SUMMARY_STATUS.minor.label },
  { value: 'unknown-age', label: SUMMARY_STATUS['unknown-age'].label },
  { value: 'no-data', label: 'Tanpa pengukuran (pada periode)' }
];

/** Bagian kartu dengan judul, subjudul, dan tombol di kanan atas. */
function card({ title, subtitle = '', body, action = '', bodyClass = 'card__body', className = 'card section' }) {
  return `
    <section class="${className}">
      <header class="card__header">
        <div>
          <h3 class="card__title">${escapeHtml(title)}</h3>
          ${subtitle ? `<p class="card__subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        ${action}
      </header>
      <div class="${bodyClass}">${body}</div>
    </section>`;
}

function csvButton(dataset, label) {
  return renderButton({
    label: 'CSV',
    icon: 'download',
    size: 'sm',
    variant: 'ghost',
    action: 'export-csv',
    attrs: { 'data-dataset': dataset, 'aria-label': `Ekspor CSV ${label}` }
  });
}

/** Angka untuk CSV/tabel: kosong menjadi "-". */
function numberOrDash(value, decimals = 0) {
  return value === null || value === undefined || value === '' ? '-' : formatNumber(value, decimals);
}

function percent(part, total) {
  return total ? Math.round((part / total) * 1000) / 10 : 0;
}

export async function render(container, { session }) {
  const canExport = can('reports.export', session);
  const filters = { from: '', to: '', userId: '', category: '' };
  const charts = [];
  const tables = [];
  let currentReport = null;

  const patientOptions = getPatients().map((user) => ({
    value: user.id,
    label: `${user.name}${user.status !== 'active' ? ' (nonaktif)' : ''}`
  }));

  const headerActions = canExport
    ? [
      { label: 'Ekspor JSON', icon: 'file-json', variant: 'secondary', action: 'export-json' },
      { label: 'Cetak / PDF', icon: 'printer', variant: 'primary', action: 'print-report' }
    ]
    : [];

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Laporan',
      description: 'Rekapitulasi pengguna, pengukuran, status gizi, asupan makanan, dan konseling.',
      actions: headerActions
    })}

    <section class="card section">
      <div class="card__body">
        <div class="filter-bar mb-0">
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="report-from">Dari tanggal</label>
            <input type="date" class="form-control" id="report-from">
          </div>
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="report-to">Sampai tanggal</label>
            <input type="date" class="form-control" id="report-to">
          </div>
          ${renderFilterControl({ id: 'report-patient', label: 'Filter pasien', options: patientOptions, allLabel: 'Semua pasien' })}
          ${renderFilterControl({ id: 'report-category', label: 'Filter kategori IMT', options: CATEGORY_FILTER_OPTIONS, allLabel: 'Semua kategori' })}
          <div class="filter-bar__item">
            <span class="filter-bar__label" aria-hidden="true">&nbsp;</span>
            ${renderButton({ label: 'Reset filter', icon: 'rotate-ccw', variant: 'ghost', action: 'reset-filters' })}
          </div>
        </div>
        <p class="form-error mt-2" data-filter-error role="alert"></p>
        <p class="text-sm mt-2" data-report-scope aria-live="polite"></p>
        <p class="text-xs text-muted mt-2">
          Kategori IMT ditentukan dari pengukuran terakhir tiap pasien di dalam periode.
          Filter pasien dan kategori menentukan pasien yang masuk laporan; rekap asupan dan konseling mengikuti pasien tersebut.
        </p>
      </div>
    </section>

    <div data-report-body></div>

    <p class="text-xs text-muted mt-4">
      Laporan memakai data dummy prototipe akademik yang tersimpan di browser ini (localStorage), bukan rekam medis.
      Kategori IMT dewasa hanya untuk usia ≥ 18 tahun dan bersifat skrining sederhana, bukan diagnosis.
    </p>`;

  /* ------------------------------ Perhitungan ---------------------------- */

  function isFiltered() {
    return Boolean(filters.from || filters.to);
  }

  function statusLabel(summary) {
    if (summary.statusKey === 'no-data' && isFiltered()) {
      return 'Tidak ada pengukuran pada periode';
    }
    return summary.badge.label;
  }

  function describeScope() {
    let period = 'Semua tanggal';
    if (filters.from && filters.to) {
      period = `${formatDate(filters.from)} – ${formatDate(filters.to)}`;
    } else if (filters.from) {
      period = `Sejak ${formatDate(filters.from)}`;
    } else if (filters.to) {
      period = `Sampai ${formatDate(filters.to)}`;
    }
    const patient = filters.userId
      ? (patientOptions.find((option) => option.value === filters.userId) || {}).label || '-'
      : 'Semua pasien';
    const category = filters.category
      ? (CATEGORY_FILTER_OPTIONS.find((option) => option.value === filters.category) || {}).label || '-'
      : 'Semua kategori';
    return { period, patient, category };
  }

  /** Menyusun seluruh isi laporan dari data terbaru. null jika rentang tanggal tidak valid. */
  function buildReport() {
    if (filters.from && filters.to && filters.from > filters.to) {
      return null;
    }
    const { from, to } = filters;
    const inRange = (date) => (!from || date >= from) && (!to || date <= to);
    const userMap = getUserMap();
    const users = getData('users');

    const summaries = getPatientSummaries({ from, to })
      .filter((summary) => (!filters.userId || summary.user.id === filters.userId)
        && (!filters.category || summary.statusKey === filters.category));
    const patientIds = new Set(summaries.map((summary) => summary.user.id));

    const measurements = getData('anthropometry').filter((item) => patientIds.has(item.userId) && inRange(item.date));
    const foodRecords = getData('foodIntake').filter((item) => patientIds.has(item.userId) && inRange(item.date));
    const consultations = getData('consultations').filter((item) => patientIds.has(item.userId) && inRange(item.date));
    const distribution = getBMIDistribution(summaries);
    const today = todayISO();

    const userRows = ROLE_ORDER.map((role) => {
      const list = users.filter((user) => user.role === role);
      const active = list.filter((user) => user.status === 'active').length;
      return { id: role, role: ROLE_LABELS[role] || role, active, inactive: list.length - active, total: list.length };
    });

    const distributionRows = [
      ...distribution.categories.map((category) => ({
        id: category.key,
        category: category.label,
        range: category.range,
        count: category.count,
        percent: percent(category.count, distribution.classifiedTotal),
        color: category.color
      })),
      { id: 'minor', category: SUMMARY_STATUS.minor.label, range: 'Dinilai dengan IMT/U', count: distribution.minor, percent: null },
      { id: 'unknown-age', category: SUMMARY_STATUS['unknown-age'].label, range: '-', count: distribution.unknownAge, percent: null },
      { id: 'no-data', category: isFiltered() ? 'Tanpa pengukuran pada periode' : SUMMARY_STATUS['no-data'].label, range: '-', count: distribution.noData, percent: null }
    ];

    const nutritionRows = summaries.map((summary) => {
      const user = summary.user;
      const assessment = summary.assessment;
      return {
        id: user.id,
        patientName: user.name,
        accountStatus: user.status === 'active' ? 'Aktif' : 'Nonaktif',
        gender: getOptionLabel(GENDERS, user.gender),
        age: assessment && assessment.age !== null ? assessment.age : calculateAge(user.birthDate),
        lastDate: summary.latest ? summary.latest.date : '',
        weight: summary.latest ? summary.latest.weight : null,
        height: summary.latest ? summary.latest.height : null,
        bmi: assessment ? assessment.bmi : null,
        statusKey: summary.statusKey,
        status: statusLabel(summary),
        statusVariant: summary.badge.variant,
        measurementCount: measurements.filter((item) => item.userId === user.id).length
      };
    });

    const foodRows = summaries.map((summary) => {
      const own = foodRecords.filter((item) => item.userId === summary.user.id);
      const row = { id: summary.user.id, patientName: summary.user.name };
      MEAL_TYPES.forEach((meal) => {
        row[meal.value] = own.filter((item) => item.mealType === meal.value).length;
      });
      row.total = own.length;
      row.days = new Set(own.map((item) => item.date)).size;
      row.lastDate = own.reduce((latest, item) => (item.date > latest ? item.date : latest), '');
      return row;
    });

    const consultationRows = summaries.map((summary) => {
      const own = consultations.filter((item) => item.userId === summary.user.id);
      const upcoming = own.filter((item) => item.status === 'scheduled' && item.date >= today)
        .sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`))[0];
      const lastCompleted = own.filter((item) => item.status === 'completed')
        .reduce((latest, item) => (item.date > latest ? item.date : latest), '');
      return {
        id: summary.user.id,
        patientName: summary.user.name,
        scheduled: own.filter((item) => item.status === 'scheduled').length,
        completed: own.filter((item) => item.status === 'completed').length,
        cancelled: own.filter((item) => item.status === 'cancelled').length,
        total: own.length,
        nextDate: upcoming ? upcoming.date : '',
        lastCompleted
      };
    });

    return {
      userMap,
      users,
      summaries,
      measurements,
      foodRecords,
      consultations,
      distribution,
      rows: {
        users: userRows,
        distribution: distributionRows,
        nutrition: nutritionRows,
        food: foodRows,
        consultations: consultationRows
      }
    };
  }

  /* ----------------------------- Definisi data --------------------------- */

  /**
   * Kolom setiap bagian laporan. Satu definisi dipakai untuk tabel, CSV, dan JSON.
   * csv(row) → teks untuk CSV/tabel; json(row) → nilai mentah untuk JSON.
   */
  const DATASETS = {
    users: {
      title: 'Rekap pengguna',
      file: 'pengguna',
      columns: [
        { key: 'role', label: 'Peran' },
        { key: 'active', label: 'Aktif', numeric: true },
        { key: 'inactive', label: 'Nonaktif', numeric: true },
        { key: 'total', label: 'Total', numeric: true }
      ]
    },
    distribution: {
      title: 'Distribusi kategori IMT dewasa',
      file: 'distribusi-imt',
      columns: [
        { key: 'category', label: 'Kategori' },
        { key: 'range', label: 'Rentang IMT' },
        { key: 'count', label: 'Jumlah pasien', numeric: true },
        { key: 'percent', label: 'Persentase dari pasien dewasa (%)', numeric: true, csv: (row) => (row.percent === null ? '-' : formatNumber(row.percent, 1)) }
      ]
    },
    nutrition: {
      title: 'Rekap status gizi per pasien',
      file: 'status-gizi',
      columns: [
        { key: 'patientName', label: 'Pasien' },
        { key: 'accountStatus', label: 'Status akun' },
        { key: 'gender', label: 'Jenis kelamin' },
        { key: 'age', label: 'Usia (tahun)', numeric: true, csv: (row) => numberOrDash(row.age) },
        { key: 'lastDate', label: 'Pengukuran terakhir', csv: (row) => (row.lastDate ? formatDate(row.lastDate) : '-'), json: (row) => row.lastDate || null },
        { key: 'weight', label: 'Berat (kg)', numeric: true, csv: (row) => numberOrDash(row.weight, 1) },
        { key: 'height', label: 'Tinggi (cm)', numeric: true, csv: (row) => numberOrDash(row.height, 1) },
        { key: 'bmi', label: 'IMT', numeric: true, csv: (row) => numberOrDash(row.bmi, 2) },
        { key: 'status', label: 'Status gizi' },
        { key: 'measurementCount', label: 'Jumlah pengukuran pada periode', numeric: true }
      ]
    },
    food: {
      title: 'Rekap asupan makanan',
      file: 'asupan-makanan',
      columns: [
        { key: 'patientName', label: 'Pasien' },
        ...MEAL_TYPES.map((meal) => ({ key: meal.value, label: meal.label, numeric: true })),
        { key: 'total', label: 'Total catatan', numeric: true },
        { key: 'days', label: 'Hari tercatat', numeric: true },
        { key: 'lastDate', label: 'Terakhir dicatat', csv: (row) => (row.lastDate ? formatDate(row.lastDate) : '-'), json: (row) => row.lastDate || null }
      ]
    },
    consultations: {
      title: 'Rekap konseling',
      file: 'konseling',
      columns: [
        { key: 'patientName', label: 'Pasien' },
        { key: 'scheduled', label: 'Terjadwal', numeric: true },
        { key: 'completed', label: 'Selesai', numeric: true },
        { key: 'cancelled', label: 'Dibatalkan', numeric: true },
        { key: 'total', label: 'Total sesi', numeric: true },
        { key: 'nextDate', label: 'Jadwal berikutnya', csv: (row) => (row.nextDate ? formatDate(row.nextDate) : '-'), json: (row) => row.nextDate || null },
        { key: 'lastCompleted', label: 'Sesi selesai terakhir', csv: (row) => (row.lastCompleted ? formatDate(row.lastCompleted) : '-'), json: (row) => row.lastCompleted || null }
      ]
    }
  };

  function csvColumns(dataset) {
    return dataset.columns.map((column) => ({
      key: column.key,
      label: column.label,
      format: column.csv || undefined
    }));
  }

  function jsonRows(dataset, rows) {
    return rows.map((row) => Object.fromEntries(dataset.columns.map((column) => [
      column.key,
      column.json ? column.json(row) : (row[column.key] ?? null)
    ])));
  }

  /** Kolom tabel di layar, memakai format yang sama dengan CSV. */
  function tableColumns(dataset, overrides = {}) {
    return dataset.columns.map((column) => ({
      key: column.key,
      label: column.label,
      sortable: true,
      align: column.numeric ? 'numeric' : undefined,
      sortValue: (row) => (row[column.key] ?? ''),
      render: overrides[column.key] || (column.csv ? (row) => escapeHtml(column.csv(row)) : undefined)
    }));
  }

  /* -------------------------------- Tampilan ----------------------------- */

  function renderSummaryCards(report) {
    const activeUsers = report.users.filter((user) => user.status === 'active').length;
    const measuredPatients = new Set(report.measurements.map((item) => item.userId)).size;
    const foodPatients = new Set(report.foodRecords.map((item) => item.userId)).size;
    const completed = report.consultations.filter((item) => item.status === 'completed').length;
    const scheduled = report.consultations.filter((item) => item.status === 'scheduled').length;
    return `
      <div class="grid grid-4 section">
        ${renderStatCard({ label: 'Jumlah pengguna', value: report.users.length, icon: 'users', meta: `${activeUsers} aktif · ${report.summaries.length} pasien dalam laporan` })}
        ${renderStatCard({ label: 'Jumlah pengukuran', value: report.measurements.length, icon: 'ruler', variant: 'info', meta: `${measuredPatients} pasien diukur pada periode` })}
        ${renderStatCard({ label: 'Catatan asupan', value: report.foodRecords.length, icon: 'utensils', variant: 'success', meta: `${foodPatients} pasien mencatat asupan` })}
        ${renderStatCard({ label: 'Sesi konseling', value: report.consultations.length, icon: 'messages-square', variant: 'neutral', meta: `${completed} selesai · ${scheduled} terjadwal` })}
      </div>`;
  }

  function renderDistributionSection(report) {
    const { distribution } = report;
    const tableRows = report.rows.distribution.map((row) => `
      <tr>
        <td>${row.color ? `<span class="legend-dot" style="background:${row.color}" aria-hidden="true"></span>` : ''}${escapeHtml(row.category)}</td>
        <td>${escapeHtml(row.range)}</td>
        <td class="cell-numeric">${row.count}</td>
        <td class="cell-numeric">${row.percent === null ? '-' : `${formatNumber(row.percent, 1)}%`}</td>
      </tr>`).join('');

    return `
      <div class="grid grid-2 section">
        ${card({
          title: 'Distribusi kategori IMT dewasa',
          subtitle: `${distribution.classifiedTotal} pasien dewasa dengan kategori IMT`,
          body: '<div class="chart-container chart-container--sm" data-chart="report-distribution"></div>',
          className: 'card'
        })}
        ${card({
          title: 'Rincian distribusi',
          subtitle: 'Persentase dihitung dari pasien dewasa yang memiliki kategori IMT',
          action: canExport ? csvButton('distribution', 'distribusi kategori IMT') : '',
          bodyClass: 'card__body card__body--flush',
          body: `
            <div class="table-wrapper" style="position:relative">
              <table class="table">
                <caption class="sr-only">Rincian distribusi kategori IMT dewasa</caption>
                <thead>
                  <tr><th scope="col">Kategori</th><th scope="col">Rentang IMT</th><th scope="col" class="cell-numeric">Jumlah</th><th scope="col" class="cell-numeric">Persentase</th></tr>
                </thead>
                <tbody>${tableRows}</tbody>
              </table>
            </div>`,
          className: 'card'
        })}
      </div>`;
  }

  function drawDistributionChart(report) {
    const target = container.querySelector('[data-chart="report-distribution"]');
    if (!target) {
      return;
    }
    const { distribution } = report;
    if (!distribution.classifiedTotal) {
      target.innerHTML = renderEmptyState({ icon: 'chart-pie', title: 'Tidak ada data IMT dewasa', text: 'Tidak ada pasien dewasa dengan pengukuran pada filter ini.' });
      refreshIcons(target);
      return;
    }
    charts.push(renderChart(target, {
      type: 'doughnut',
      data: {
        labels: distribution.categories.map((category) => category.label),
        datasets: [{
          data: distribution.categories.map((category) => category.count),
          backgroundColor: distribution.categories.map((category) => category.color),
          borderWidth: 2,
          borderColor: '#FFFFFF'
        }]
      },
      options: { cutout: '60%', plugins: { legend: { position: 'bottom' } } }
    }, { label: `Distribusi kategori IMT dewasa: ${distribution.categories.map((c) => `${c.label} ${c.count}`).join(', ')}` }));
  }

  function tableSection(key, { subtitle, overrides = {}, sortKey = 'patientName', emptyText }) {
    const dataset = DATASETS[key];
    return {
      html: card({
        title: dataset.title,
        subtitle,
        action: canExport ? csvButton(key, dataset.title.toLowerCase()) : '',
        bodyClass: 'card__body card__body--flush',
        body: `<div data-report-table="${key}"></div>`
      }),
      mount(report) {
        tables.push(createDataTable(container.querySelector(`[data-report-table="${key}"]`), {
          caption: dataset.title,
          columns: tableColumns(dataset, overrides),
          rows: report.rows[key],
          pageSize: REPORT_PAGE_SIZE,
          initialSort: { key: sortKey, direction: 'asc' },
          emptyState: { icon: 'file-search', title: 'Tidak ada data', text: emptyText }
        }));
      }
    };
  }

  const SECTIONS = [
    tableSection('nutrition', {
      subtitle: 'Status berdasarkan pengukuran terakhir pada periode',
      emptyText: 'Tidak ada pasien yang cocok dengan filter.',
      overrides: {
        status: (row) => renderStatusBadge(row.status, row.statusVariant)
      }
    }),
    tableSection('food', {
      subtitle: 'Jumlah catatan per jenis makan pada periode (kalori tidak dihitung)',
      emptyText: 'Tidak ada pasien yang cocok dengan filter.'
    }),
    tableSection('consultations', {
      subtitle: 'Jumlah sesi per status pada periode',
      emptyText: 'Tidak ada pasien yang cocok dengan filter.'
    }),
    tableSection('users', {
      subtitle: 'Data akun saat ini (tidak dipengaruhi filter)',
      sortKey: 'role',
      emptyText: 'Belum ada akun.'
    })
  ];

  function clearRendered() {
    destroyCharts(charts);
    tables.splice(0).forEach((table) => table.destroy());
  }

  function renderReport() {
    clearRendered();
    const body = container.querySelector('[data-report-body]');
    const errorBox = container.querySelector('[data-filter-error]');
    const scopeBox = container.querySelector('[data-report-scope]');
    const report = buildReport();
    currentReport = report;

    if (!report) {
      errorBox.textContent = 'Tanggal "Dari" tidak boleh lebih akhir dari tanggal "Sampai".';
      scopeBox.textContent = '';
      body.innerHTML = renderEmptyState({ icon: 'calendar-x', card: true, title: 'Rentang tanggal tidak valid', text: 'Perbaiki filter tanggal untuk menampilkan laporan.' });
      refreshIcons(body);
      return;
    }

    errorBox.textContent = '';
    const scope = describeScope();
    scopeBox.innerHTML = `<strong>Periode:</strong> ${escapeHtml(scope.period)} · <strong>Pasien:</strong> ${escapeHtml(scope.patient)} · <strong>Kategori IMT:</strong> ${escapeHtml(scope.category)}`;

    body.innerHTML = `
      ${renderSummaryCards(report)}
      ${renderDistributionSection(report)}
      ${SECTIONS.map((section) => section.html).join('')}`;
    SECTIONS.forEach((section) => section.mount(report));
    drawDistributionChart(report);
    refreshIcons(body);
  }

  /* --------------------------------- Ekspor ------------------------------ */

  function exportCSV(key) {
    const dataset = DATASETS[key];
    if (!dataset || !currentReport) {
      notify.error('Laporan belum siap diekspor. Periksa filter tanggal.');
      return;
    }
    const content = toCSV(currentReport.rows[key], csvColumns(dataset));
    downloadFile(`sipagi-laporan-${dataset.file}-${fileTimestamp()}.csv`, content, 'text/csv;charset=utf-8');
    logActivity({ actor: session, type: 'system', action: 'export', description: `Mengekspor laporan ${dataset.title.toLowerCase()} (CSV)` });
    notify.success(`File CSV ${dataset.title.toLowerCase()} berhasil dibuat.`);
  }

  function exportJSON() {
    if (!currentReport) {
      notify.error('Laporan belum siap diekspor. Periksa filter tanggal.');
      return;
    }
    const report = currentReport;
    const scope = describeScope();
    const statusCount = (status) => report.consultations.filter((item) => item.status === status).length;
    const payload = {
      application: 'SIPAGI — Sistem Informasi Pemantauan Status Gizi dan Konseling Gizi',
      report: 'Laporan pemantauan status gizi',
      note: 'Data dummy prototipe akademik, bukan rekam medis. Kategori IMT dewasa hanya untuk usia ≥ 18 tahun dan bersifat skrining.',
      generatedAt: nowISO(),
      generatedBy: { name: session.name, role: ROLE_LABELS[session.role] || session.role },
      filters: {
        from: filters.from || null,
        to: filters.to || null,
        patientId: filters.userId || null,
        bmiCategory: filters.category || null,
        description: scope
      },
      summary: {
        users: report.users.length,
        activeUsers: report.users.filter((user) => user.status === 'active').length,
        patientsInReport: report.summaries.length,
        measurements: report.measurements.length,
        foodRecords: report.foodRecords.length,
        consultations: {
          total: report.consultations.length,
          scheduled: statusCount('scheduled'),
          completed: statusCount('completed'),
          cancelled: statusCount('cancelled')
        }
      },
      bmiDistribution: {
        classifiedTotal: report.distribution.classifiedTotal,
        categories: report.distribution.categories.map(({ key, label, range, count }) => ({ key, label, range, count })),
        minor: report.distribution.minor,
        unknownAge: report.distribution.unknownAge,
        noData: report.distribution.noData
      },
      users: jsonRows(DATASETS.users, report.rows.users),
      nutritionStatus: jsonRows(DATASETS.nutrition, report.rows.nutrition),
      foodIntake: jsonRows(DATASETS.food, report.rows.food),
      consultations: jsonRows(DATASETS.consultations, report.rows.consultations)
    };
    downloadFile(`sipagi-laporan-${fileTimestamp()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    logActivity({ actor: session, type: 'system', action: 'export', description: 'Mengekspor laporan lengkap (JSON)' });
    notify.success('File JSON laporan berhasil dibuat.');
  }

  /* --------------------------------- Event ------------------------------- */

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'reset-filters') {
      Object.assign(filters, { from: '', to: '', userId: '', category: '' });
      ['#report-from', '#report-to', '#report-patient', '#report-category'].forEach((selector) => {
        container.querySelector(selector).value = '';
      });
      renderReport();
    } else if (action === 'export-csv' && canExport) {
      exportCSV(button.dataset.dataset);
    } else if (action === 'export-json' && canExport) {
      exportJSON();
    } else if (action === 'print-report' && canExport) {
      if (!currentReport) {
        notify.error('Perbaiki filter tanggal sebelum mencetak laporan.');
        return;
      }
      window.print();
    }
  });

  container.addEventListener('change', (event) => {
    const map = { 'report-from': 'from', 'report-to': 'to', 'report-patient': 'userId', 'report-category': 'category' };
    const key = map[event.target.id];
    if (key) {
      filters[key] = event.target.value;
      renderReport();
    }
  });

  renderReport();

  return () => clearRendered();
}
