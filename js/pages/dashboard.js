/**
 * SIPAGI — pages/dashboard.js
 * ---------------------------------------------------------------------------
 * Dashboard yang menyesuaikan peran:
 * - Administrator : statistik seluruh sistem, tren pengukuran, distribusi IMT,
 *                   konseling, dan aktivitas terbaru.
 * - Tenaga Gizi   : pasien, pengukuran, ringkasan status gizi, jadwal konseling,
 *                   dan aktivitas pemantauan.
 * - Pasien        : profil, pengukuran & IMT terakhir, riwayat, konseling, asupan.
 *
 * Semua angka dihitung dari storage melalui analytics.js (tidak ada angka hardcoded).
 */

import { getData } from '../storage.js';
import { buildHref, ROLE_LABELS } from '../router.js';
import {
  escapeHtml,
  formatDate,
  formatLongDate,
  formatNumber,
  formatRelativeTime,
  calculateAge,
  getInitials,
  todayISO,
  addDays
} from '../utils.js';
import { GENDERS, MEAL_TYPES, ACTIVITY_TYPES, getOptionLabel } from '../data.js';
import {
  getUserMap,
  getUserName,
  getPatientSummaries,
  getBMIDistribution,
  getMonthlyCounts,
  getUpcomingConsultations,
  getConsultationCounts,
  getRecentActivity,
  getNutritionHistory,
  getFoodIntake
} from '../analytics.js';
import {
  icon,
  renderButton,
  renderPageHeader,
  renderStatCard,
  renderStatusBadge,
  renderEmptyState,
  renderAlert
} from '../components/ui.js';
import { renderChart, destroyCharts, CHART_COLORS } from '../components/chart.js';

/* ------------------------------------------------------------------------- */
/* Potongan tampilan bersama                                                 */
/* ------------------------------------------------------------------------- */

function card({ title, subtitle = '', body, action = '', bodyClass = 'card__body' }) {
  return `
    <section class="card">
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

function linkButton(label, routeName, params = {}) {
  return renderButton({ label, href: buildHref(routeName, params), variant: 'ghost', size: 'sm', icon: 'arrow-right' });
}

const ACTIVITY_ICONS = Object.fromEntries(ACTIVITY_TYPES.map((type) => [type.value, type.icon]));

function renderActivityList(items) {
  if (!items.length) {
    return renderEmptyState({ icon: 'history', title: 'Belum ada aktivitas', text: 'Aktivitas penting akan tercatat di sini.' });
  }
  return `
    <ul class="activity-list">
      ${items.map((item) => `
        <li class="activity-item">
          <span class="activity-item__icon" aria-hidden="true">${icon(ACTIVITY_ICONS[item.type] || 'circle')}</span>
          <div class="activity-item__body">
            <p class="activity-item__title">${escapeHtml(item.description)}</p>
            <p class="activity-item__meta">
              ${escapeHtml(item.actorName || 'Sistem')}${item.actorRole ? ` · ${escapeHtml(ROLE_LABELS[item.actorRole] || item.actorRole)}` : ''}
              · <time datetime="${escapeHtml(item.createdAt)}">${escapeHtml(formatRelativeTime(item.createdAt))}</time>
            </p>
          </div>
        </li>`).join('')}
    </ul>`;
}

function renderConsultationList(items, userMap, { showPatient = true } = {}) {
  if (!items.length) {
    return renderEmptyState({ icon: 'calendar-check', title: 'Belum ada jadwal terdekat', text: 'Jadwal konseling berstatus Terjadwal akan tampil di sini.' });
  }
  return `
    <ul class="activity-list">
      ${items.map((item) => `
        <li class="activity-item">
          <span class="activity-item__icon" aria-hidden="true">${icon('calendar-clock')}</span>
          <div class="activity-item__body">
            <p class="activity-item__title">${escapeHtml(item.topic)}</p>
            <p class="activity-item__meta">
              ${escapeHtml(formatLongDate(item.date))}${item.time ? `, pukul ${escapeHtml(item.time.replace(':', '.'))}` : ''}
              ${showPatient ? ` · ${escapeHtml(getUserName(item.userId, userMap))}` : ` · ${escapeHtml(getUserName(item.nutritionistId, userMap))}`}
            </p>
          </div>
          ${renderStatusBadge('Terjadwal', 'info')}
        </li>`).join('')}
    </ul>`;
}

/** Kartu distribusi IMT dewasa: grafik donat + legenda berisi jumlah. */
function renderDistributionCard(distribution) {
  const notes = [
    distribution.minor ? `${distribution.minor} pasien remaja (perlu IMT/U)` : '',
    distribution.noData ? `${distribution.noData} pasien belum diukur` : '',
    distribution.unknownAge ? `${distribution.unknownAge} pasien tanpa tanggal lahir` : ''
  ].filter(Boolean);

  return card({
    title: 'Distribusi kategori IMT dewasa',
    subtitle: 'Berdasarkan pengukuran terakhir pasien usia ≥ 18 tahun',
    body: `
      <div class="chart-container chart-container--sm" data-chart="distribution"></div>
      <ul class="legend-list mt-4">
        ${distribution.categories.map((category) => `
          <li>
            <span><span class="legend-dot" style="background:${category.color}"></span>${escapeHtml(category.label)}</span>
            <strong>${category.count}</strong>
          </li>`).join('')}
      </ul>
      ${notes.length ? `<p class="text-xs text-muted mt-4">Tidak termasuk: ${escapeHtml(notes.join('; '))}.</p>` : ''}`
  });
}

function drawDistributionChart(root, distribution, charts) {
  const target = root.querySelector('[data-chart="distribution"]');
  if (!target) {
    return;
  }
  if (!distribution.classifiedTotal) {
    target.innerHTML = renderEmptyState({ icon: 'chart-pie', title: 'Belum ada data IMT dewasa', text: 'Distribusi tampil setelah pasien dewasa memiliki data antropometri.' });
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
    options: { cutout: '62%', plugins: { legend: { display: false } } }
  }, { label: `Distribusi kategori IMT dewasa: ${distribution.categories.map((c) => `${c.label} ${c.count}`).join(', ')}` }));
}

function drawMonthlyChart(root, buckets, charts) {
  const target = root.querySelector('[data-chart="monthly"]');
  if (!target) {
    return;
  }
  charts.push(renderChart(target, {
    type: 'bar',
    data: {
      labels: buckets.map((bucket) => bucket.label),
      datasets: [{
        label: 'Jumlah pengukuran',
        data: buckets.map((bucket) => bucket.count),
        backgroundColor: CHART_COLORS.primary,
        borderRadius: 6,
        maxBarThickness: 42
      }]
    },
    options: {
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } }, x: { grid: { display: false } } }
    }
  }, { label: `Jumlah pengukuran per bulan: ${buckets.map((b) => `${b.label} ${b.count}`).join(', ')}` }));
}

/* ------------------------------------------------------------------------- */
/* Dashboard Administrator                                                   */
/* ------------------------------------------------------------------------- */

function renderAdminDashboard(root, session, charts) {
  const users = getData('users');
  const measurements = getData('anthropometry');
  const userMap = getUserMap();
  const patients = users.filter((user) => user.role === 'patient');
  const nutritionists = users.filter((user) => user.role === 'nutritionist');
  const activeUsers = users.filter((user) => user.status === 'active').length;
  const consultationCounts = getConsultationCounts();
  const publishedEducation = getData('education').filter((item) => item.publishStatus === 'published').length;
  const monthly = getMonthlyCounts(measurements);
  const thisMonth = monthly[monthly.length - 1].count;
  const distribution = getBMIDistribution(getPatientSummaries());

  root.innerHTML = `
    ${renderPageHeader({
      title: `Selamat datang, ${session.name}`,
      description: `Ringkasan seluruh data SIPAGI per ${formatLongDate(todayISO())}.`,
      actions: [{ label: 'Kelola pengguna', icon: 'users', href: buildHref('users'), variant: 'primary' }]
    })}

    <div class="grid grid-3 section">
      ${renderStatCard({ label: 'Total akun pengguna', value: users.length, icon: 'users', meta: `${activeUsers} aktif · ${users.length - activeUsers} nonaktif` })}
      ${renderStatCard({ label: 'Total pasien', value: patients.length, icon: 'user-round', variant: 'info', meta: `${patients.filter((u) => u.status === 'active').length} pasien aktif` })}
      ${renderStatCard({ label: 'Total tenaga gizi', value: nutritionists.length, icon: 'heart-pulse', variant: 'success' })}
      ${renderStatCard({ label: 'Total pengukuran', value: measurements.length, icon: 'ruler', variant: 'warning', meta: `${thisMonth} pengukuran bulan ini` })}
      ${renderStatCard({ label: 'Jumlah konseling', value: consultationCounts.total, icon: 'messages-square', variant: 'neutral', meta: `${consultationCounts.scheduled} terjadwal · ${consultationCounts.completed} selesai` })}
      ${renderStatCard({ label: 'Materi edukasi terbit', value: publishedEducation, icon: 'book-open', meta: 'Dapat dibaca pasien' })}
    </div>

    <div class="grid grid-main-aside section">
      ${card({
        title: 'Tren pengukuran',
        subtitle: 'Jumlah pengukuran antropometri 6 bulan terakhir',
        body: '<div class="chart-container chart-container--lg" data-chart="monthly"></div>',
        action: linkButton('Antropometri', 'anthropometry')
      })}
      ${renderDistributionCard(distribution)}
    </div>

    <div class="grid grid-2 section">
      ${card({
        title: 'Aktivitas terbaru',
        subtitle: 'Kegiatan penting di aplikasi',
        body: renderActivityList(getRecentActivity({ limit: 6 })),
        action: linkButton('Riwayat', 'history')
      })}
      ${card({
        title: 'Jadwal konseling terdekat',
        subtitle: 'Status Terjadwal mulai hari ini',
        body: renderConsultationList(getUpcomingConsultations({ limit: 5 }), userMap),
        action: linkButton('Konseling', 'consultation')
      })}
    </div>`;

  drawMonthlyChart(root, monthly, charts);
  drawDistributionChart(root, distribution, charts);
}

/* ------------------------------------------------------------------------- */
/* Dashboard Tenaga Gizi                                                     */
/* ------------------------------------------------------------------------- */

function renderNutritionistDashboard(root, session, charts) {
  const userMap = getUserMap();
  const summaries = getPatientSummaries();
  const activeSummaries = summaries.filter((summary) => summary.user.status === 'active');
  const measurements = getData('anthropometry');
  const monthly = getMonthlyCounts(measurements);
  const consultationCounts = getConsultationCounts();
  const distribution = getBMIDistribution(summaries);
  const needsAttention = activeSummaries.filter((summary) => summary.assessment
    && summary.assessment.status === 'classified' && summary.statusKey !== 'normal');

  // Pasien yang paling baru diukur tampil lebih dulu; yang belum diukur di bawah.
  const overview = [...activeSummaries]
    .sort((a, b) => String(b.latest ? b.latest.date : '').localeCompare(String(a.latest ? a.latest.date : '')))
    .slice(0, 6);

  root.innerHTML = `
    ${renderPageHeader({
      title: `Selamat datang, ${session.name}`,
      description: `Pemantauan status gizi pasien per ${formatLongDate(todayISO())}.`,
      actions: [
        { label: 'Catat pengukuran', icon: 'plus', href: buildHref('anthropometry', { add: '1' }), variant: 'primary' },
        { label: 'Jadwal konseling', icon: 'calendar-plus', href: buildHref('consultation'), variant: 'secondary' }
      ]
    })}

    <div class="grid grid-4 section">
      ${renderStatCard({ label: 'Pasien aktif', value: activeSummaries.length, icon: 'user-round', meta: `${summaries.length} pasien terdaftar` })}
      ${renderStatCard({ label: 'Jumlah pengukuran', value: measurements.length, icon: 'ruler', variant: 'info', meta: `${monthly[monthly.length - 1].count} bulan ini` })}
      ${renderStatCard({ label: 'Konseling terjadwal', value: consultationCounts.scheduled, icon: 'calendar-clock', variant: 'success', meta: `${consultationCounts.completed} sesi selesai` })}
      ${renderStatCard({ label: 'Perlu perhatian', value: needsAttention.length, icon: 'triangle-alert', variant: 'warning', meta: 'IMT dewasa di luar kategori Normal' })}
    </div>

    <div class="grid grid-main-aside section">
      ${card({
        title: 'Ringkasan status gizi',
        subtitle: 'Pengukuran terakhir pasien aktif',
        bodyClass: 'card__body card__body--flush',
        action: linkButton('Semua pasien', 'nutrition'),
        body: overview.length ? `
          <div class="table-wrapper">
            <table class="table">
              <caption class="sr-only">Ringkasan status gizi pasien</caption>
              <thead><tr><th scope="col">Pasien</th><th scope="col">Pengukuran terakhir</th><th scope="col" class="cell-numeric">IMT</th><th scope="col">Status</th></tr></thead>
              <tbody>
                ${overview.map((summary) => `
                  <tr>
                    <td><a href="${buildHref('nutrition', { userId: summary.user.id })}">${escapeHtml(summary.user.name)}</a></td>
                    <td>${summary.latest ? escapeHtml(formatDate(summary.latest.date)) : '-'}</td>
                    <td class="cell-numeric">${summary.assessment && summary.assessment.bmi !== null ? escapeHtml(formatNumber(summary.assessment.bmi, 2)) : '-'}</td>
                    <td>${renderStatusBadge(summary.badge.label, summary.badge.variant)}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : renderEmptyState({ icon: 'users', title: 'Belum ada pasien aktif' })
      })}
      ${renderDistributionCard(distribution)}
    </div>

    <div class="grid grid-2 section">
      ${card({
        title: 'Jadwal konseling',
        subtitle: 'Sesi terdekat berstatus Terjadwal',
        body: renderConsultationList(getUpcomingConsultations({ limit: 5 }), userMap),
        action: linkButton('Kelola', 'consultation')
      })}
      ${card({
        title: 'Aktivitas pemantauan',
        subtitle: 'Antropometri, asupan, konseling, dan edukasi',
        body: renderActivityList(getRecentActivity({ limit: 6, types: ['anthropometry', 'food', 'consultation', 'education'] })),
        action: linkButton('Riwayat', 'history')
      })}
    </div>`;

  drawDistributionChart(root, distribution, charts);
}

/* ------------------------------------------------------------------------- */
/* Dashboard Pasien                                                          */
/* ------------------------------------------------------------------------- */

function renderPatientDashboard(root, session, charts) {
  const userMap = getUserMap();
  const user = userMap.get(session.userId);
  if (!user) {
    root.innerHTML = renderEmptyState({ icon: 'user-x', title: 'Profil tidak ditemukan', text: 'Data akun Anda tidak ditemukan. Silakan logout lalu login kembali.', variant: 'danger', card: true });
    return;
  }

  const history = getNutritionHistory(user.id, userMap);
  const latest = history[0] || null;
  const age = calculateAge(user.birthDate);
  const upcoming = getUpcomingConsultations({ userId: user.id, limit: 3 });
  const consultationCounts = getConsultationCounts({ userId: user.id });
  const weekStart = addDays(todayISO(), -6);
  const weeklyFood = getFoodIntake({ userId: user.id, from: weekStart, to: todayISO() });
  const todayFood = weeklyFood.filter((item) => item.date === todayISO());

  let bmiValue = '-';
  let bmiMeta = 'Belum ada pengukuran';
  let bmiVariant = 'neutral';
  if (latest) {
    bmiValue = latest.assessment.bmi !== null ? formatNumber(latest.assessment.bmi, 2) : '-';
    if (latest.assessment.status === 'classified' && latest.assessment.category) {
      bmiMeta = latest.assessment.category.label;
      bmiVariant = latest.assessment.category.variant;
    } else if (latest.assessment.status === 'minor') {
      bmiMeta = 'Usia < 18 tahun: perlu IMT/U';
      bmiVariant = 'info';
    } else {
      bmiMeta = 'Kategori tidak dapat ditentukan';
    }
  }

  const mealSummary = MEAL_TYPES.map((meal) => ({
    label: meal.label,
    count: weeklyFood.filter((item) => item.mealType === meal.value).length
  }));

  root.innerHTML = `
    ${renderPageHeader({
      title: `Halo, ${user.name}`,
      description: `Ringkasan pemantauan gizi Anda per ${formatLongDate(todayISO())}.`,
      actions: [{ label: 'Catat asupan', icon: 'plus', href: buildHref('food-intake'), variant: 'primary' }]
    })}

    <div class="grid grid-4 section">
      ${renderStatCard({ label: 'IMT terakhir', value: bmiValue, icon: 'activity', variant: bmiVariant === 'neutral' ? 'neutral' : bmiVariant, meta: bmiMeta })}
      ${renderStatCard({
        label: 'Pengukuran terbaru',
        value: latest ? `${formatNumber(latest.measurement.weight, 1)} kg` : '-',
        icon: 'ruler',
        variant: 'info',
        meta: latest ? `Tinggi ${formatNumber(latest.measurement.height, 1)} cm · ${formatDate(latest.measurement.date)}` : 'Belum ada data antropometri'
      })}
      ${renderStatCard({ label: 'Jumlah pengukuran', value: history.length, icon: 'history', meta: history.length ? `Sejak ${formatDate(history[history.length - 1].measurement.date)}` : '' })}
      ${renderStatCard({
        label: 'Konseling terjadwal',
        value: consultationCounts.scheduled,
        icon: 'calendar-clock',
        variant: 'success',
        meta: upcoming.length ? `Terdekat: ${formatDate(upcoming[0].date)}` : 'Tidak ada jadwal terdekat'
      })}
    </div>

    ${latest && latest.assessment.status === 'minor'
      ? `<div class="section">${renderAlert('info', 'Penilaian status gizi remaja', latest.assessment.message)}</div>`
      : ''}

    <div class="grid grid-main-aside section">
      ${card({
        title: 'Riwayat pengukuran',
        subtitle: 'Perubahan IMT dari waktu ke waktu',
        action: linkButton('Status gizi', 'nutrition'),
        body: history.length
          ? `<div class="chart-container chart-container--sm" data-chart="patient-bmi"></div>
             <div class="table-wrapper mt-4">
               <table class="table">
                 <caption class="sr-only">Lima pengukuran terakhir</caption>
                 <thead><tr><th scope="col">Tanggal</th><th scope="col" class="cell-numeric">Berat (kg)</th><th scope="col" class="cell-numeric">Tinggi (cm)</th><th scope="col" class="cell-numeric">IMT</th></tr></thead>
                 <tbody>
                   ${history.slice(0, 5).map((entry) => `
                     <tr>
                       <td>${escapeHtml(formatDate(entry.measurement.date))}</td>
                       <td class="cell-numeric">${escapeHtml(formatNumber(entry.measurement.weight, 1))}</td>
                       <td class="cell-numeric">${escapeHtml(formatNumber(entry.measurement.height, 1))}</td>
                       <td class="cell-numeric">${entry.assessment.bmi !== null ? escapeHtml(formatNumber(entry.assessment.bmi, 2)) : '-'}</td>
                     </tr>`).join('')}
                 </tbody>
               </table>
             </div>`
          : renderEmptyState({ icon: 'ruler', title: 'Belum ada data antropometri', text: 'Pengukuran berat dan tinggi badan Anda akan dicatat oleh tenaga gizi.' })
      })}
      ${card({
        title: 'Ringkasan profil',
        action: linkButton('Pengaturan', 'settings'),
        body: `
          <div class="table-user mb-4">
            <span class="avatar avatar--lg" aria-hidden="true">${escapeHtml(getInitials(user.name))}</span>
            <span>
              <span class="table-user__name">${escapeHtml(user.name)}</span>
              <span class="table-user__meta">${escapeHtml(user.email)}</span>
            </span>
          </div>
          <dl class="detail-list">
            <dt>Usia</dt><dd>${age !== null ? `${age} tahun` : '-'}</dd>
            <dt>Jenis kelamin</dt><dd>${escapeHtml(getOptionLabel(GENDERS, user.gender))}</dd>
            <dt>Telepon</dt><dd>${escapeHtml(user.phone || '-')}</dd>
            <dt>Terdaftar</dt><dd>${escapeHtml(formatDate(user.registrationDate))}</dd>
          </dl>`
      })}
    </div>

    <div class="grid grid-2 section">
      ${card({
        title: 'Jadwal konseling saya',
        subtitle: `${consultationCounts.completed} sesi selesai · ${consultationCounts.scheduled} terjadwal`,
        body: renderConsultationList(upcoming, userMap, { showPatient: false }),
        action: linkButton('Konseling', 'consultation')
      })}
      ${card({
        title: 'Ringkasan asupan makanan',
        subtitle: `7 hari terakhir: ${weeklyFood.length} catatan · hari ini: ${todayFood.length} catatan`,
        action: linkButton('Asupan', 'food-intake'),
        body: weeklyFood.length ? `
          <ul class="legend-list mb-4">
            ${mealSummary.map((meal) => `<li><span>${escapeHtml(meal.label)}</span><strong>${meal.count}</strong></li>`).join('')}
          </ul>
          <ul class="activity-list">
            ${weeklyFood.slice(0, 3).map((item) => `
              <li class="activity-item">
                <span class="activity-item__icon" aria-hidden="true">${icon('utensils')}</span>
                <div class="activity-item__body">
                  <p class="activity-item__title">${escapeHtml(item.foodName)}</p>
                  <p class="activity-item__meta">${escapeHtml(getOptionLabel(MEAL_TYPES, item.mealType))} · ${escapeHtml(item.portion)} · ${escapeHtml(formatDate(item.date))}</p>
                </div>
              </li>`).join('')}
          </ul>` : renderEmptyState({ icon: 'utensils', title: 'Belum ada catatan minggu ini', text: 'Catat makanan yang Anda konsumsi agar mudah dibahas saat konseling.' })
      })}
    </div>

    <p class="text-xs text-muted">IMT adalah skrining sederhana, bukan diagnosis klinis. Konsultasikan hasilnya dengan tenaga gizi.</p>`;

  // Grafik IMT pasien (urut dari yang terlama).
  const target = root.querySelector('[data-chart="patient-bmi"]');
  if (target) {
    const points = [...history].reverse().filter((entry) => entry.assessment.bmi !== null);
    charts.push(renderChart(target, {
      type: 'line',
      data: {
        labels: points.map((entry) => formatDate(entry.measurement.date)),
        datasets: [{
          label: 'IMT',
          data: points.map((entry) => entry.assessment.bmi),
          borderColor: CHART_COLORS.primary,
          backgroundColor: CHART_COLORS.primarySoft,
          fill: true,
          tension: 0.3,
          pointRadius: 4
        }]
      },
      options: { plugins: { legend: { display: false } } }
    }, { label: `Tren IMT: ${points.map((entry) => `${formatDate(entry.measurement.date)} ${formatNumber(entry.assessment.bmi, 2)}`).join(', ')}` }));
  }
}

/* ------------------------------------------------------------------------- */
/* Render halaman                                                            */
/* ------------------------------------------------------------------------- */

export async function render(container, { session }) {
  const charts = [];

  if (session.role === 'admin') {
    renderAdminDashboard(container, session, charts);
  } else if (session.role === 'nutritionist') {
    renderNutritionistDashboard(container, session, charts);
  } else {
    renderPatientDashboard(container, session, charts);
  }

  // Cleanup: hancurkan grafik saat pindah halaman.
  return () => destroyCharts(charts);
}
