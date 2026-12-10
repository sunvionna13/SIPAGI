/**
 * SIPAGI — pages/food-intake.js
 * ---------------------------------------------------------------------------
 * Pencatatan asupan makanan.
 *
 * - Pasien      : mencatat, mengedit, dan menghapus asupan miliknya sendiri.
 * - Tenaga Gizi : mengelola catatan asupan semua pasien.
 * - Administrator: melihat seluruh catatan (read-only).
 *
 * Aplikasi TIDAK menghitung kalori atau kandungan gizi otomatis, karena prototipe
 * ini tidak memiliki basis data komposisi pangan yang tervalidasi.
 * Parameter URL: ?userId=<id> memilih pasien (staf).
 */

import { getRecordById, addRecord, updateRecord, deleteRecord, logActivity, getPreferences } from '../storage.js';
import { can, canAccessUserData } from '../auth.js';
import {
  escapeHtml,
  formatDate,
  todayISO,
  addDays,
  truncateText
} from '../utils.js';
import { MEAL_TYPES, getOptionLabel } from '../data.js';
import { getUserMap, getUserName, getPatients, getFoodIntake } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatCard,
  renderStatusBadge,
  renderFilterControl,
  renderFormField,
  renderAlert
} from '../components/ui.js';
import { createDataTable } from '../components/table.js';
import { openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

const MEAL_BADGES = { breakfast: 'warning', lunch: 'success', dinner: 'info', snack: 'neutral' };
const MEAL_ORDER = Object.fromEntries(MEAL_TYPES.map((meal, index) => [meal.value, index]));

export async function render(container, { session, params }) {
  const isPatient = session.role === 'patient';
  const canManage = can('food.manage', session);
  const filters = {
    userId: isPatient ? session.userId : (params.get('userId') || ''),
    mealType: '',
    from: '',
    to: ''
  };

  const patients = getPatients();
  const patientOptions = patients.map((user) => ({
    value: user.id,
    label: `${user.name}${user.status !== 'active' ? ' (nonaktif)' : ''}`
  }));

  let infoBox = '';
  if (session.role === 'admin') {
    infoBox = renderAlert('neutral', 'Mode baca saja', 'Administrator dapat melihat seluruh catatan asupan. Pencatatan dilakukan oleh pasien atau tenaga gizi.');
  }

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Asupan Makanan',
      description: isPatient
        ? 'Catat makanan dan minuman yang Anda konsumsi setiap hari.'
        : 'Catatan konsumsi makanan pasien.',
      actions: canManage ? [{ label: 'Tambah catatan', icon: 'plus', variant: 'primary', action: 'add-food' }] : []
    })}

    ${infoBox ? `<div class="section">${infoBox}</div>` : ''}

    <div class="grid grid-4 section" data-food-stats></div>

    <section class="card">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${isPatient ? '' : renderFilterControl({ id: 'food-patient', label: 'Filter pengguna', options: patientOptions, value: filters.userId, allLabel: 'Semua pasien' })}
          ${renderFilterControl({ id: 'food-meal', label: 'Filter jenis makan', options: MEAL_TYPES, allLabel: 'Semua jenis' })}
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="food-from">Dari tanggal</label>
            <input type="date" class="form-control" id="food-from" max="${todayISO()}">
          </div>
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="food-to">Sampai tanggal</label>
            <input type="date" class="form-control" id="food-to" max="${todayISO()}">
          </div>
          <div class="filter-bar__item">
            <span class="filter-bar__label" aria-hidden="true">&nbsp;</span>
            ${renderButton({ label: 'Reset filter', icon: 'rotate-ccw', variant: 'ghost', action: 'reset-filters' })}
          </div>
        </div>
        <p class="form-error mt-2" data-filter-error role="alert"></p>
      </div>
      <div class="card__body card__body--flush" data-food-table></div>
    </section>

    <p class="text-xs text-muted mt-4">
      SIPAGI tidak menghitung kalori atau kandungan gizi secara otomatis karena prototipe ini tidak memiliki basis data komposisi pangan yang tervalidasi.
      Catatan asupan dipakai sebagai bahan diskusi saat konseling.
    </p>`;

  /* ----------------------------- Data & tabel ---------------------------- */

  /** Hak ubah: tenaga gizi untuk semua pasien; pasien hanya catatan miliknya. */
  function canEdit(record) {
    return canManage && canAccessUserData(session, record.userId);
  }

  function getFilteredRecords() {
    const errorBox = container.querySelector('[data-filter-error]');
    if (filters.from && filters.to && filters.from > filters.to) {
      errorBox.textContent = 'Tanggal "Dari" tidak boleh lebih akhir dari tanggal "Sampai".';
      return null;
    }
    errorBox.textContent = '';
    return getFoodIntake({ userId: filters.userId || null, from: filters.from, to: filters.to })
      .filter((item) => !filters.mealType || item.mealType === filters.mealType);
  }

  function renderStats(records) {
    const target = container.querySelector('[data-food-stats]');
    const list = records || [];
    const today = todayISO();
    const weekStart = addDays(today, -6);
    const days = new Set(list.map((item) => item.date));
    const mostCommon = MEAL_TYPES
      .map((meal) => ({ ...meal, count: list.filter((item) => item.mealType === meal.value).length }))
      .sort((a, b) => b.count - a.count)[0];

    target.innerHTML = [
      renderStatCard({ label: 'Catatan sesuai filter', value: list.length, icon: 'utensils', meta: 'Rekap asupan makanan' }),
      renderStatCard({ label: 'Hari ini', value: list.filter((item) => item.date === today).length, icon: 'calendar-days', variant: 'success', meta: formatDate(today) }),
      renderStatCard({ label: '7 hari terakhir', value: list.filter((item) => item.date >= weekStart && item.date <= today).length, icon: 'calendar-range', variant: 'info', meta: `Sejak ${formatDate(weekStart)}` }),
      renderStatCard({
        label: 'Hari tercatat',
        value: days.size,
        icon: 'list-checks',
        variant: 'neutral',
        meta: mostCommon && mostCommon.count ? `Terbanyak: ${mostCommon.label} (${mostCommon.count})` : 'Belum ada catatan'
      })
    ].join('');
  }

  function getRows() {
    const records = getFilteredRecords();
    renderStats(records);
    if (!records) {
      return [];
    }
    const userMap = getUserMap();
    return records.map((item) => ({ ...item, patientName: getUserName(item.userId, userMap) }));
  }

  const columns = [
    {
      key: 'date',
      label: 'Tanggal',
      sortable: true,
      sortValue: (row) => `${row.date} ${MEAL_ORDER[row.mealType] ?? 9} ${row.createdAt}`,
      render: (row) => escapeHtml(formatDate(row.date))
    }
  ];
  if (!isPatient) {
    columns.push({ key: 'patientName', label: 'Pasien', sortable: true });
  }
  columns.push(
    {
      key: 'mealType',
      label: 'Jenis makan',
      sortable: true,
      sortValue: (row) => MEAL_ORDER[row.mealType],
      render: (row) => renderStatusBadge(getOptionLabel(MEAL_TYPES, row.mealType), MEAL_BADGES[row.mealType] || 'neutral', { plain: true })
    },
    { key: 'foodName', label: 'Makanan / minuman', sortable: true },
    { key: 'portion', label: 'Porsi' },
    { key: 'notes', label: 'Catatan', render: (row) => escapeHtml(truncateText(row.notes || '-', 50)) },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'actions',
      render: (row) => (canEdit(row) ? `
        <div class="table-actions">
          ${renderButton({ label: `Edit ${row.foodName}`, icon: 'pencil', iconOnly: true, size: 'sm', variant: 'ghost', action: 'edit-food', attrs: { 'data-id': row.id } })}
          ${renderButton({ label: `Hapus ${row.foodName}`, icon: 'trash-2', iconOnly: true, size: 'sm', variant: 'danger-soft', action: 'delete-food', attrs: { 'data-id': row.id } })}
        </div>` : '<span class="text-xs text-muted">Baca saja</span>')
    }
  );

  const table = createDataTable(container.querySelector('[data-food-table]'), {
    caption: 'Riwayat konsumsi makanan',
    columns,
    rows: getRows(),
    pageSize: getPreferences().itemsPerPage,
    initialSort: { key: 'date', direction: 'desc' },
    emptyState: {
      icon: 'utensils',
      title: 'Belum ada catatan asupan',
      text: canManage ? 'Klik "Tambah catatan" untuk mencatat makanan.' : 'Catatan asupan akan tampil di sini.'
    }
  });

  function refreshTable({ resetPage = false } = {}) {
    table.update(getRows(), { resetPage });
  }

  /* ------------------------------- Form ---------------------------------- */

  function openFoodForm(record = null) {
    const options = patients
      .filter((user) => user.status === 'active' || (record && user.id === record.userId))
      .map((user) => ({ value: user.id, label: user.name }));

    const fields = [
      isPatient ? '' : renderFormField({ name: 'userId', label: 'Pasien', type: 'select', required: true, options, value: record ? record.userId : filters.userId, full: true }),
      renderFormField({ name: 'date', label: 'Tanggal', type: 'date', required: true, value: record ? record.date : todayISO(), max: todayISO() }),
      renderFormField({ name: 'mealType', label: 'Jenis makan', type: 'select', required: true, options: MEAL_TYPES, value: record ? record.mealType : '' }),
      renderFormField({ name: 'foodName', label: 'Nama makanan / minuman', required: true, value: record ? record.foodName : '', placeholder: 'Contoh: Nasi, ikan bakar, sayur bening', full: true }),
      renderFormField({ name: 'portion', label: 'Porsi', required: true, value: record ? record.portion : '', placeholder: 'Contoh: 1 piring, 1 gelas', hint: 'Tulis porsi dengan ukuran rumah tangga.' }),
      '<div class="form-group" aria-hidden="true"></div>',
      renderFormField({ name: 'notes', label: 'Catatan', type: 'textarea', rows: 3, value: record ? record.notes : '', full: true, placeholder: 'Opsional, misalnya cara pengolahan atau tempat makan.' })
    ].join('');

    openFormModal({
      title: record ? 'Edit catatan asupan' : 'Tambah catatan asupan',
      subtitle: 'Kalori tidak dihitung otomatis.',
      submitLabel: record ? 'Simpan perubahan' : 'Simpan catatan',
      fields,
      onSubmit: (values) => {
        const userId = isPatient ? session.userId : values.userId;
        if (userId && !canAccessUserData(session, userId)) {
          return { ok: false, message: 'Anda tidak berwenang mencatat asupan untuk pengguna ini.' };
        }
        const data = { ...values, userId };
        const result = record
          ? updateRecord('foodIntake', record.id, data)
          : addRecord('foodIntake', { ...data, createdBy: session.userId });
        if (result.ok) {
          const mealLabel = getOptionLabel(MEAL_TYPES, data.mealType).toLowerCase();
          logActivity({
            actor: session,
            type: 'food',
            action: record ? 'update' : 'create',
            description: isPatient
              ? `${record ? 'Memperbarui' : 'Mencatat'} asupan ${mealLabel}`
              : `${record ? 'Memperbarui' : 'Mencatat'} asupan ${mealLabel} ${getUserName(userId)}`,
            targetUserId: userId
          });
          notify.success(record ? 'Catatan asupan berhasil diperbarui.' : 'Catatan asupan berhasil disimpan.');
          refreshTable();
        }
        return result;
      }
    });
  }

  async function removeFood(record) {
    const confirmed = await confirmDialog({
      title: 'Hapus catatan asupan?',
      message: `"${record.foodName}" (${getOptionLabel(MEAL_TYPES, record.mealType)}, ${formatDate(record.date)}) akan dihapus dan tidak dapat dikembalikan.`,
      confirmLabel: 'Ya, hapus'
    });
    if (!confirmed) {
      return;
    }
    const result = deleteRecord('foodIntake', record.id);
    if (result.ok) {
      logActivity({
        actor: session,
        type: 'food',
        action: 'delete',
        description: `Menghapus catatan asupan "${record.foodName}"`,
        targetUserId: record.userId
      });
      notify.success('Catatan asupan berhasil dihapus.');
    } else {
      notify.error(result.message);
    }
    refreshTable();
  }

  /* ------------------------------- Event --------------------------------- */

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'add-food' && canManage) {
      openFoodForm(null);
    } else if (action === 'reset-filters') {
      Object.assign(filters, { mealType: '', from: '', to: '' });
      container.querySelector('#food-meal').value = '';
      container.querySelector('#food-from').value = '';
      container.querySelector('#food-to').value = '';
      if (!isPatient) {
        filters.userId = '';
        container.querySelector('#food-patient').value = '';
      }
      refreshTable({ resetPage: true });
    } else if (action === 'edit-food' || action === 'delete-food') {
      const record = getRecordById('foodIntake', button.dataset.id);
      if (!record || !canEdit(record)) {
        notify.error('Catatan asupan tidak ditemukan atau tidak dapat diubah.');
        refreshTable();
        return;
      }
      if (action === 'edit-food') {
        openFoodForm(record);
      } else {
        removeFood(record);
      }
    }
  });

  container.addEventListener('change', (event) => {
    const map = { 'food-patient': 'userId', 'food-meal': 'mealType', 'food-from': 'from', 'food-to': 'to' };
    const key = map[event.target.id];
    if (key) {
      filters[key] = event.target.value;
      refreshTable({ resetPage: true });
    }
  });

  return () => table.destroy();
}
