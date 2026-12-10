/**
 * SIPAGI — pages/history.js
 * ---------------------------------------------------------------------------
 * Riwayat gabungan dalam bentuk linimasa (terbaru lebih dulu):
 * - pengukuran antropometri,
 * - pencatatan asupan makanan,
 * - konseling,
 * - aktivitas penting (login/logout, perubahan data, reset, dll.).
 *
 * - Administrator & Tenaga Gizi: seluruh riwayat + filter pengguna.
 * - Pasien: hanya riwayat miliknya (data dengan userId miliknya, dan aktivitas
 *   yang ia lakukan atau yang menyangkut dirinya).
 * Filter: pengguna (staf), rentang tanggal, jenis aktivitas. Parameter URL: ?userId=<id>.
 */

import { getData } from '../storage.js';
import { can } from '../auth.js';
import { ROLE_LABELS, refreshIcons } from '../router.js';
import {
  escapeHtml,
  formatNumber,
  formatLongDate,
  toLocalISODate,
  todayISO
} from '../utils.js';
import { MEAL_TYPES, CONSULTATION_STATUSES, getOptionLabel } from '../data.js';
import { getUserMap, getUserName, assessMeasurement, SUMMARY_STATUS } from '../analytics.js';
import {
  icon,
  renderButton,
  renderPageHeader,
  renderStatusBadge,
  renderEmptyState,
  renderFilterControl
} from '../components/ui.js';

const PAGE_SIZE = 30;

const ENTRY_TYPES = Object.freeze([
  { value: 'anthropometry', label: 'Pengukuran antropometri', icon: 'ruler', variant: 'info' },
  { value: 'food', label: 'Pencatatan asupan', icon: 'utensils', variant: 'success' },
  { value: 'consultation', label: 'Konseling', icon: 'messages-square', variant: 'primary' },
  { value: 'activity', label: 'Aktivitas penting', icon: 'history', variant: 'neutral' }
]);
const TYPE_MAP = Object.fromEntries(ENTRY_TYPES.map((type) => [type.value, type]));

/** Jam lokal "HH.MM" dari cap waktu ISO. */
function localTime(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Menyusun seluruh entri riwayat yang boleh dilihat sesi ini.
 * Setiap entri: { id, type, date, time, userId, actorId, title, description, people }
 */
function buildEntries(session) {
  const isPatient = session.role === 'patient';
  const userMap = getUserMap();
  const ownsData = (userId) => !isPatient || userId === session.userId;
  const entries = [];

  getData('anthropometry').filter((item) => ownsData(item.userId)).forEach((item) => {
    const assessment = assessMeasurement(item, userMap.get(item.userId));
    const status = assessment.status === 'classified' && assessment.category
      ? assessment.category.label
      : (SUMMARY_STATUS[assessment.status] || SUMMARY_STATUS.invalid).label;
    entries.push({
      id: `ant-${item.id}`,
      type: 'anthropometry',
      date: item.date,
      time: localTime(item.createdAt),
      userId: item.userId,
      actorId: item.createdBy || null,
      title: `Pengukuran: ${formatNumber(item.weight, 1)} kg · ${formatNumber(item.height, 1)} cm`,
      description: assessment.bmi !== null ? `IMT ${formatNumber(assessment.bmi, 2)} — ${status}` : status,
      people: `Pasien: ${getUserName(item.userId, userMap)}`
    });
  });

  getData('foodIntake').filter((item) => ownsData(item.userId)).forEach((item) => {
    entries.push({
      id: `food-${item.id}`,
      type: 'food',
      date: item.date,
      time: localTime(item.createdAt),
      userId: item.userId,
      actorId: item.createdBy || item.userId,
      title: `${getOptionLabel(MEAL_TYPES, item.mealType)}: ${item.foodName}`,
      description: `Porsi ${item.portion}${item.notes ? ` · ${item.notes}` : ''}`,
      people: `Pasien: ${getUserName(item.userId, userMap)}`
    });
  });

  getData('consultations').filter((item) => ownsData(item.userId)).forEach((item) => {
    entries.push({
      id: `kon-${item.id}`,
      type: 'consultation',
      date: item.date,
      time: item.time ? item.time.replace(':', '.') : '',
      userId: item.userId,
      actorId: item.nutritionistId,
      title: `Konseling: ${item.topic}`,
      description: `Status ${getOptionLabel(CONSULTATION_STATUSES, item.status)}${item.notes ? ` · ${item.notes}` : ''}`,
      people: `Pasien: ${getUserName(item.userId, userMap)} · Tenaga gizi: ${getUserName(item.nutritionistId, userMap)}`
    });
  });

  getData('activity')
    .filter((item) => !isPatient || item.actorId === session.userId || item.targetUserId === session.userId)
    .forEach((item) => {
      entries.push({
        id: `act-${item.id}`,
        type: 'activity',
        date: toLocalISODate(new Date(item.createdAt)),
        time: localTime(item.createdAt),
        userId: item.targetUserId || item.actorId,
        actorId: item.actorId,
        title: item.description,
        description: '',
        people: `Oleh ${item.actorName || 'Sistem'}${item.actorRole ? ` (${ROLE_LABELS[item.actorRole] || item.actorRole})` : ''}`
      });
    });

  return entries.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
}

export async function render(container, { session, params }) {
  const isPatient = session.role === 'patient';
  const canViewAll = can('history.viewAll', session);
  const filters = {
    userId: canViewAll ? (params.get('userId') || '') : '',
    type: '',
    from: '',
    to: ''
  };
  let visibleCount = PAGE_SIZE;

  const userOptions = canViewAll
    ? getData('users')
      .sort((a, b) => a.name.localeCompare(b.name, 'id'))
      .map((user) => ({ value: user.id, label: `${user.name} (${ROLE_LABELS[user.role] || user.role})` }))
    : [];

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Riwayat',
      description: isPatient
        ? 'Riwayat pengukuran, asupan, konseling, dan aktivitas akun Anda.'
        : 'Riwayat pengukuran, asupan, konseling, dan aktivitas penting seluruh pengguna.'
    })}

    <section class="card section">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${canViewAll ? renderFilterControl({ id: 'history-user', label: 'Filter pengguna', options: userOptions, value: filters.userId, allLabel: 'Semua pengguna' }) : ''}
          ${renderFilterControl({ id: 'history-type', label: 'Filter jenis aktivitas', options: ENTRY_TYPES, allLabel: 'Semua jenis' })}
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="history-from">Dari tanggal</label>
            <input type="date" class="form-control" id="history-from">
          </div>
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="history-to">Sampai tanggal</label>
            <input type="date" class="form-control" id="history-to">
          </div>
          <div class="filter-bar__item">
            <span class="filter-bar__label" aria-hidden="true">&nbsp;</span>
            ${renderButton({ label: 'Reset filter', icon: 'rotate-ccw', variant: 'ghost', action: 'reset-filters' })}
          </div>
        </div>
        <p class="form-error mt-2" data-filter-error role="alert"></p>
        <div class="flex flex-wrap gap-2 mt-2" data-history-counts aria-live="polite"></div>
      </div>
    </section>

    <section class="card">
      <div class="card__body" data-history-list></div>
    </section>`;

  function getFilteredEntries() {
    const errorBox = container.querySelector('[data-filter-error]');
    if (filters.from && filters.to && filters.from > filters.to) {
      errorBox.textContent = 'Tanggal "Dari" tidak boleh lebih akhir dari tanggal "Sampai".';
      return null;
    }
    errorBox.textContent = '';
    return buildEntries(session).filter((entry) => (!filters.userId || entry.userId === filters.userId || entry.actorId === filters.userId)
      && (!filters.type || entry.type === filters.type)
      && (!filters.from || entry.date >= filters.from)
      && (!filters.to || entry.date <= filters.to));
  }

  function renderEntry(entry) {
    const type = TYPE_MAP[entry.type];
    return `
      <li class="timeline__item">
        <span class="timeline__dot" aria-hidden="true"></span>
        <div class="flex items-center gap-2 flex-wrap">
          <span class="timeline__date">${escapeHtml(entry.time || '—')}</span>
          ${renderStatusBadge(type.label, type.variant, { plain: true })}
        </div>
        <p class="activity-item__title mt-2">${icon(type.icon)} ${escapeHtml(entry.title)}</p>
        ${entry.description ? `<p class="activity-item__meta">${escapeHtml(entry.description)}</p>` : ''}
        <p class="activity-item__meta">${escapeHtml(entry.people)}</p>
      </li>`;
  }

  function renderList() {
    const list = container.querySelector('[data-history-list]');
    const countsBox = container.querySelector('[data-history-counts]');
    const entries = getFilteredEntries();

    if (entries === null) {
      countsBox.innerHTML = '';
      list.innerHTML = renderEmptyState({ icon: 'calendar-x', title: 'Rentang tanggal tidak valid', text: 'Perbaiki filter tanggal untuk melihat riwayat.' });
      refreshIcons(list);
      return;
    }

    countsBox.innerHTML = ENTRY_TYPES.map((type) => renderStatusBadge(
      `${type.label}: ${entries.filter((entry) => entry.type === type.value).length}`,
      type.variant,
      { plain: true }
    )).join('');

    if (!entries.length) {
      list.innerHTML = renderEmptyState({ icon: 'history', title: 'Belum ada riwayat', text: 'Tidak ada riwayat yang cocok dengan filter.' });
      refreshIcons(list);
      return;
    }

    // Kelompokkan per tanggal.
    const shown = entries.slice(0, visibleCount);
    const groups = [];
    shown.forEach((entry) => {
      const last = groups[groups.length - 1];
      if (last && last.date === entry.date) {
        last.items.push(entry);
      } else {
        groups.push({ date: entry.date, items: [entry] });
      }
    });

    const today = todayISO();
    list.innerHTML = `
      ${groups.map((group) => `
        <section class="section">
          <h3 class="card__title mb-4">${escapeHtml(formatLongDate(group.date))}${group.date === today ? ' · Hari ini' : ''}${group.date > today ? ' · Akan datang' : ''}</h3>
          <ul class="timeline">${group.items.map(renderEntry).join('')}</ul>
        </section>`).join('')}
      <div class="flex justify-between items-center flex-wrap gap-2">
        <span class="text-xs text-muted">Menampilkan ${shown.length} dari ${entries.length} riwayat (terbaru lebih dulu)</span>
        ${entries.length > visibleCount ? renderButton({ label: 'Tampilkan lebih banyak', icon: 'chevron-down', variant: 'secondary', action: 'show-more' }) : ''}
      </div>`;
    refreshIcons(list);
  }

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    if (button.dataset.action === 'show-more') {
      visibleCount += PAGE_SIZE;
      renderList();
    } else if (button.dataset.action === 'reset-filters') {
      Object.assign(filters, { type: '', from: '', to: '' });
      ['#history-type', '#history-from', '#history-to'].forEach((selector) => {
        container.querySelector(selector).value = '';
      });
      if (canViewAll) {
        filters.userId = '';
        container.querySelector('#history-user').value = '';
      }
      visibleCount = PAGE_SIZE;
      renderList();
    }
  });

  container.addEventListener('change', (event) => {
    const map = { 'history-user': 'userId', 'history-type': 'type', 'history-from': 'from', 'history-to': 'to' };
    const key = map[event.target.id];
    if (key) {
      filters[key] = event.target.value;
      visibleCount = PAGE_SIZE;
      renderList();
    }
  });

  renderList();
}
