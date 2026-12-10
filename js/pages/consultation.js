/**
 * SIPAGI — pages/consultation.js
 * ---------------------------------------------------------------------------
 * Jadwal dan catatan konseling gizi.
 *
 * - Tenaga Gizi : tambah jadwal, edit, ubah status (Terjadwal/Selesai/Dibatalkan),
 *                 tambah catatan sesi, hapus (dengan konfirmasi).
 * - Administrator: melihat seluruh jadwal dan catatan (read-only).
 * - Pasien      : melihat jadwal dan riwayat konseling miliknya sendiri.
 *
 * Filter: tanggal, status, pasien (staf). Parameter URL: ?userId=<id>.
 */

import { getData, getRecordById, addRecord, updateRecord, deleteRecord, logActivity, getPreferences } from '../storage.js';
import { can } from '../auth.js';
import {
  escapeHtml,
  formatDate,
  formatLongDate,
  todayISO,
  truncateText
} from '../utils.js';
import { CONSULTATION_STATUSES, getOptionLabel } from '../data.js';
import { getUserMap, getUserName, getPatients } from '../analytics.js';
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
import { openModal, openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

const STATUS_VARIANTS = Object.fromEntries(CONSULTATION_STATUSES.map((status) => [status.value, status.variant]));

function statusBadge(status) {
  return renderStatusBadge(getOptionLabel(CONSULTATION_STATUSES, status), STATUS_VARIANTS[status] || 'neutral');
}

function formatSchedule(record) {
  return `${formatDate(record.date)}${record.time ? `, ${record.time.replace(':', '.')}` : ''}`;
}

/** Aturan tambahan: sesi tidak dapat ditandai Selesai jika tanggalnya belum tiba. */
function validateStatusDate(values) {
  if (values.status === 'completed' && values.date && values.date > todayISO()) {
    return { ok: false, errors: { status: 'Sesi yang tanggalnya belum tiba tidak dapat ditandai Selesai.' } };
  }
  return null;
}

export async function render(container, { session, params }) {
  const isPatient = session.role === 'patient';
  const canManage = can('consultation.manage', session);
  const filters = {
    userId: isPatient ? session.userId : (params.get('userId') || ''),
    status: params.get('status') || '',
    from: '',
    to: ''
  };

  const patients = getPatients();
  const patientOptions = patients.map((user) => ({ value: user.id, label: `${user.name}${user.status !== 'active' ? ' (nonaktif)' : ''}` }));

  let infoBox = '';
  if (session.role === 'admin') {
    infoBox = renderAlert('neutral', 'Mode baca saja', 'Administrator dapat melihat seluruh jadwal dan catatan konseling. Pengelolaan dilakukan oleh tenaga gizi.');
  } else if (isPatient) {
    infoBox = renderAlert('neutral', 'Jadwal konseling Anda', 'Jadwal dan catatan sesi diatur oleh tenaga gizi. Hubungi tenaga gizi jika perlu mengubah jadwal.');
  }

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Konseling',
      description: isPatient ? 'Jadwal dan riwayat konseling gizi Anda.' : 'Jadwal, status, dan catatan sesi konseling gizi.',
      actions: canManage ? [{ label: 'Tambah jadwal', icon: 'calendar-plus', variant: 'primary', action: 'add-consultation' }] : []
    })}

    ${infoBox ? `<div class="section">${infoBox}</div>` : ''}

    <div class="grid grid-4 section" data-consultation-stats></div>

    <section class="card">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${isPatient ? '' : renderFilterControl({ id: 'kon-patient', label: 'Filter pasien', options: patientOptions, value: filters.userId, allLabel: 'Semua pasien' })}
          ${renderFilterControl({ id: 'kon-status', label: 'Filter status', options: CONSULTATION_STATUSES, value: filters.status, allLabel: 'Semua status' })}
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="kon-from">Dari tanggal</label>
            <input type="date" class="form-control" id="kon-from">
          </div>
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="kon-to">Sampai tanggal</label>
            <input type="date" class="form-control" id="kon-to">
          </div>
          <div class="filter-bar__item">
            <span class="filter-bar__label" aria-hidden="true">&nbsp;</span>
            ${renderButton({ label: 'Reset filter', icon: 'rotate-ccw', variant: 'ghost', action: 'reset-filters' })}
          </div>
        </div>
        <p class="form-error mt-2" data-filter-error role="alert"></p>
      </div>
      <div class="card__body card__body--flush" data-consultation-table></div>
    </section>`;

  /* ----------------------------- Data & tabel ---------------------------- */

  function getScopedRecords() {
    return getData('consultations').filter((item) => !isPatient || item.userId === session.userId);
  }

  function renderStats() {
    const records = getScopedRecords();
    const today = todayISO();
    const upcoming = records.filter((item) => item.status === 'scheduled' && item.date >= today)
      .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const count = (status) => records.filter((item) => item.status === status).length;
    container.querySelector('[data-consultation-stats]').innerHTML = [
      renderStatCard({ label: 'Total sesi', value: records.length, icon: 'messages-square', meta: isPatient ? 'Seluruh konseling Anda' : 'Seluruh jadwal konseling' }),
      renderStatCard({ label: 'Terjadwal', value: count('scheduled'), icon: 'calendar-clock', variant: 'info', meta: upcoming.length ? `Terdekat: ${formatDate(upcoming[0].date)}` : 'Tidak ada jadwal terdekat' }),
      renderStatCard({ label: 'Selesai', value: count('completed'), icon: 'circle-check', variant: 'success' }),
      renderStatCard({ label: 'Dibatalkan', value: count('cancelled'), icon: 'circle-x', variant: 'neutral' })
    ].join('');
  }

  function getRows() {
    renderStats();
    const errorBox = container.querySelector('[data-filter-error]');
    if (filters.from && filters.to && filters.from > filters.to) {
      errorBox.textContent = 'Tanggal "Dari" tidak boleh lebih akhir dari tanggal "Sampai".';
      return [];
    }
    errorBox.textContent = '';
    const userMap = getUserMap();
    return getScopedRecords()
      .filter((item) => (!filters.userId || item.userId === filters.userId)
        && (!filters.status || item.status === filters.status)
        && (!filters.from || item.date >= filters.from)
        && (!filters.to || item.date <= filters.to))
      .map((item) => ({
        ...item,
        patientName: getUserName(item.userId, userMap),
        nutritionistName: getUserName(item.nutritionistId, userMap)
      }));
  }

  const columns = [
    { key: 'date', label: 'Jadwal', sortable: true, sortValue: (row) => `${row.date} ${row.time || ''}`, render: (row) => escapeHtml(formatSchedule(row)) }
  ];
  if (!isPatient) {
    columns.push({ key: 'patientName', label: 'Pasien', sortable: true });
  }
  columns.push(
    { key: 'nutritionistName', label: 'Tenaga gizi', sortable: true },
    { key: 'topic', label: 'Topik', sortable: true },
    { key: 'status', label: 'Status', sortable: true, sortValue: (row) => getOptionLabel(CONSULTATION_STATUSES, row.status), render: (row) => statusBadge(row.status) },
    { key: 'notes', label: 'Catatan', render: (row) => escapeHtml(truncateText(row.notes || '-', 50)) },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'actions',
      render: (row) => {
        const buttons = [renderButton({ label: `Detail konseling ${formatSchedule(row)}`, icon: 'eye', iconOnly: true, size: 'sm', variant: 'ghost', action: 'view-consultation', attrs: { 'data-id': row.id } })];
        if (canManage) {
          buttons.push(
            renderButton({ label: `Ubah status dan catatan ${formatSchedule(row)}`, icon: 'notebook-pen', iconOnly: true, size: 'sm', variant: 'soft', action: 'status-consultation', attrs: { 'data-id': row.id } }),
            renderButton({ label: `Edit jadwal ${formatSchedule(row)}`, icon: 'pencil', iconOnly: true, size: 'sm', variant: 'ghost', action: 'edit-consultation', attrs: { 'data-id': row.id } }),
            renderButton({ label: `Hapus jadwal ${formatSchedule(row)}`, icon: 'trash-2', iconOnly: true, size: 'sm', variant: 'danger-soft', action: 'delete-consultation', attrs: { 'data-id': row.id } })
          );
        }
        return `<div class="table-actions">${buttons.join('')}</div>`;
      }
    }
  );

  const table = createDataTable(container.querySelector('[data-consultation-table]'), {
    caption: 'Jadwal dan riwayat konseling',
    columns,
    rows: getRows(),
    pageSize: getPreferences().itemsPerPage,
    initialSort: { key: 'date', direction: 'desc' },
    emptyState: {
      icon: 'messages-square',
      title: 'Belum ada jadwal konseling',
      text: canManage ? 'Klik "Tambah jadwal" untuk menjadwalkan konseling.' : 'Jadwal konseling akan tampil di sini.'
    }
  });

  function refreshTable({ resetPage = false } = {}) {
    table.update(getRows(), { resetPage });
  }

  /* ------------------------------- Form ---------------------------------- */

  function getNutritionistOptions() {
    return getData('users')
      .filter((user) => user.role === 'nutritionist' && user.status === 'active')
      .map((user) => ({ value: user.id, label: user.name }));
  }

  function openScheduleForm(record = null) {
    const options = patients
      .filter((user) => user.status === 'active' || (record && user.id === record.userId))
      .map((user) => ({ value: user.id, label: user.name }));
    const nutritionistOptions = getNutritionistOptions();
    if (record && !nutritionistOptions.some((option) => option.value === record.nutritionistId)) {
      nutritionistOptions.push({ value: record.nutritionistId, label: getUserName(record.nutritionistId) });
    }

    const fields = [
      renderFormField({ name: 'userId', label: 'Pasien', type: 'select', required: true, options, value: record ? record.userId : filters.userId }),
      renderFormField({ name: 'nutritionistId', label: 'Tenaga gizi', type: 'select', required: true, options: nutritionistOptions, value: record ? record.nutritionistId : session.userId }),
      renderFormField({ name: 'date', label: 'Tanggal', type: 'date', required: true, value: record ? record.date : todayISO() }),
      renderFormField({ name: 'time', label: 'Jam', type: 'time', value: record ? record.time : '09:00', hint: 'Format 24 jam, misalnya 13:30.' }),
      renderFormField({ name: 'topic', label: 'Topik konseling', required: true, value: record ? record.topic : '', placeholder: 'Contoh: Evaluasi pola makan', full: true }),
      renderFormField({ name: 'status', label: 'Status', type: 'select', required: true, options: CONSULTATION_STATUSES, value: record ? record.status : 'scheduled' }),
      '<div class="form-group" aria-hidden="true"></div>',
      renderFormField({ name: 'notes', label: 'Catatan konseling', type: 'textarea', rows: 4, value: record ? record.notes : '', full: true, placeholder: 'Ringkasan sesi, kesepakatan, atau rencana tindak lanjut.' })
    ].join('');

    openFormModal({
      title: record ? 'Edit jadwal konseling' : 'Tambah jadwal konseling',
      submitLabel: record ? 'Simpan perubahan' : 'Simpan jadwal',
      fields,
      onSubmit: (values) => {
        const dateError = validateStatusDate(values);
        if (dateError) {
          return dateError;
        }
        const result = record ? updateRecord('consultations', record.id, values) : addRecord('consultations', values);
        if (result.ok) {
          logActivity({
            actor: session,
            type: 'consultation',
            action: record ? 'update' : 'create',
            description: `${record ? 'Memperbarui jadwal' : 'Menjadwalkan'} konseling untuk ${getUserName(values.userId)}`,
            targetUserId: values.userId
          });
          notify.success(record ? 'Jadwal konseling berhasil diperbarui.' : 'Jadwal konseling berhasil ditambahkan.');
          refreshTable();
        }
        return result;
      }
    });
  }

  /** Form singkat: ubah status dan tambah/ubah catatan sesi. */
  function openStatusForm(record) {
    openFormModal({
      title: 'Ubah status & catatan',
      subtitle: `${getUserName(record.userId)} · ${formatSchedule(record)} · ${record.topic}`,
      submitLabel: 'Simpan',
      fields: [
        renderFormField({ name: 'status', label: 'Status', type: 'select', required: true, options: CONSULTATION_STATUSES, value: record.status, full: true }),
        renderFormField({ name: 'notes', label: 'Catatan konseling', type: 'textarea', rows: 6, value: record.notes, full: true, placeholder: 'Ringkasan sesi, kesepakatan, atau rencana tindak lanjut.' })
      ].join(''),
      onSubmit: (values) => {
        const dateError = validateStatusDate({ ...values, date: record.date });
        if (dateError) {
          return dateError;
        }
        const result = updateRecord('consultations', record.id, values);
        if (result.ok) {
          const statusChanged = values.status !== record.status;
          logActivity({
            actor: session,
            type: 'consultation',
            action: statusChanged ? 'status' : 'notes',
            description: statusChanged
              ? `Mengubah status konseling ${getUserName(record.userId)} menjadi ${getOptionLabel(CONSULTATION_STATUSES, values.status)}`
              : `Memperbarui catatan konseling ${getUserName(record.userId)}`,
            targetUserId: record.userId
          });
          notify.success(statusChanged ? `Status diubah menjadi ${getOptionLabel(CONSULTATION_STATUSES, values.status)}.` : 'Catatan konseling disimpan.');
          refreshTable();
        }
        return result;
      }
    });
  }

  function showDetail(record) {
    const modal = openModal({
      title: record.topic,
      subtitle: formatLongDate(record.date) + (record.time ? `, pukul ${record.time.replace(':', '.')}` : ''),
      content: `
        <dl class="detail-list">
          <dt>Pasien</dt><dd>${escapeHtml(getUserName(record.userId))}</dd>
          <dt>Tenaga gizi</dt><dd>${escapeHtml(getUserName(record.nutritionistId))}</dd>
          <dt>Status</dt><dd>${statusBadge(record.status)}</dd>
          <dt>Catatan</dt><dd class="article-content">${escapeHtml(record.notes || 'Belum ada catatan.')}</dd>
        </dl>`,
      footer: `
        <button type="button" class="btn btn--secondary" data-modal-close>Tutup</button>
        ${canManage ? renderButton({ label: 'Ubah status & catatan', icon: 'notebook-pen', variant: 'primary', action: 'detail-status' }) : ''}`
    });
    modal.dialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="detail-status"]')) {
        modal.close(false);
        openStatusForm(getRecordById('consultations', record.id));
      }
    });
  }

  async function removeConsultation(record) {
    const confirmed = await confirmDialog({
      title: 'Hapus jadwal konseling?',
      message: `Jadwal "${record.topic}" untuk ${getUserName(record.userId)} (${formatSchedule(record)}) beserta catatannya akan dihapus dan tidak dapat dikembalikan.`,
      confirmLabel: 'Ya, hapus'
    });
    if (!confirmed) {
      return;
    }
    const result = deleteRecord('consultations', record.id);
    if (result.ok) {
      logActivity({
        actor: session,
        type: 'consultation',
        action: 'delete',
        description: `Menghapus jadwal konseling ${getUserName(record.userId)} (${formatSchedule(record)})`,
        targetUserId: record.userId
      });
      notify.success('Jadwal konseling berhasil dihapus.');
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
    if (action === 'add-consultation' && canManage) {
      openScheduleForm(null);
      return;
    }
    if (action === 'reset-filters') {
      Object.assign(filters, { status: '', from: '', to: '' });
      ['#kon-status', '#kon-from', '#kon-to'].forEach((selector) => {
        container.querySelector(selector).value = '';
      });
      if (!isPatient) {
        filters.userId = '';
        container.querySelector('#kon-patient').value = '';
      }
      refreshTable({ resetPage: true });
      return;
    }
    const record = button.dataset.id ? getRecordById('consultations', button.dataset.id) : null;
    if (!record || (isPatient && record.userId !== session.userId)) {
      if (button.dataset.id) {
        notify.error('Data konseling tidak ditemukan. Mungkin sudah dihapus.');
        refreshTable();
      }
      return;
    }
    if (action === 'view-consultation') {
      showDetail(record);
    } else if (canManage && action === 'status-consultation') {
      openStatusForm(record);
    } else if (canManage && action === 'edit-consultation') {
      openScheduleForm(record);
    } else if (canManage && action === 'delete-consultation') {
      removeConsultation(record);
    }
  });

  container.addEventListener('change', (event) => {
    const map = { 'kon-patient': 'userId', 'kon-status': 'status', 'kon-from': 'from', 'kon-to': 'to' };
    const key = map[event.target.id];
    if (key) {
      filters[key] = event.target.value;
      refreshTable({ resetPage: true });
    }
  });

  return () => table.destroy();
}
