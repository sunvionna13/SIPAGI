/**
 * SIPAGI — pages/anthropometry.js
 * ---------------------------------------------------------------------------
 * Pencatatan antropometri (berat badan kg, tinggi badan cm).
 *
 * - Tenaga Gizi : tambah, edit, hapus (dengan konfirmasi).
 * - Administrator: melihat seluruh data (read-only).
 * - Pasien      : melihat data miliknya sendiri (read-only).
 *
 * Setiap pengukuran baru selalu menjadi RECORD BARU; riwayat lama tidak ditimpa.
 * Edit hanya untuk mengoreksi kesalahan input pada record yang dipilih.
 * Parameter URL: ?userId=<id> memilih pasien; ?add=1 langsung membuka form tambah.
 */

import { getRecordById, addRecord, updateRecord, deleteRecord, logActivity, getPreferences } from '../storage.js';
import { can } from '../auth.js';
import { buildHref, refreshIcons } from '../router.js';
import {
  escapeHtml,
  formatDate,
  formatNumber,
  todayISO,
  truncateText,
  assessNutritionStatus,
  calculateAge
} from '../utils.js';
import { getUserMap, getUserName, getPatients, getMeasurements, assessMeasurement, SUMMARY_STATUS } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatusBadge,
  renderFilterControl,
  renderFormField,
  renderAlert,
  icon
} from '../components/ui.js';
import { createDataTable } from '../components/table.js';
import { openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

/** Badge status untuk satu hasil penilaian. */
function assessmentBadge(assessment) {
  if (assessment.status === 'classified' && assessment.category) {
    return renderStatusBadge(assessment.category.label, assessment.category.variant);
  }
  const status = SUMMARY_STATUS[assessment.status] || SUMMARY_STATUS.invalid;
  return renderStatusBadge(status.label, status.variant);
}

/** Pratinjau IMT di dalam form (dihitung ulang setiap kali isian berubah). */
function renderBmiPreview(form, userMap) {
  const target = form.querySelector('[data-bmi-preview]');
  if (!target) {
    return;
  }
  const user = userMap.get(form.elements.userId ? form.elements.userId.value : '');
  const weight = form.elements.weight.value;
  const height = form.elements.height.value;
  const date = form.elements.date.value || todayISO();
  const assessment = assessNutritionStatus({ birthDate: user ? user.birthDate : '', weight, height, date });

  if (assessment.bmi === null) {
    target.innerHTML = `<p class="form-hint">${icon('calculator')} IMT akan dihitung otomatis setelah berat dan tinggi badan diisi.</p>`;
  } else if (!user) {
    target.innerHTML = renderAlert('neutral', `IMT ${formatNumber(assessment.bmi, 2)}`, 'Pilih pasien untuk menentukan apakah kategori IMT dewasa dapat diterapkan.');
  } else if (assessment.status === 'classified') {
    target.innerHTML = renderAlert('info', `IMT ${formatNumber(assessment.bmi, 2)} — ${assessment.category.label}`, 'Klasifikasi IMT dewasa (usia ≥ 18 tahun). Skrining sederhana, bukan diagnosis klinis.');
  } else {
    target.innerHTML = renderAlert('info', `IMT ${formatNumber(assessment.bmi, 2)}`, assessment.message);
  }
  refreshIcons(target);
}

export async function render(container, { session, params }) {
  const canManage = can('anthropometry.manage', session);
  const isPatient = session.role === 'patient';
  const filters = {
    userId: isPatient ? session.userId : (params.get('userId') || ''),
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
    infoBox = renderAlert('neutral', 'Mode baca saja', 'Administrator dapat melihat seluruh data antropometri. Pencatatan dilakukan oleh tenaga gizi.');
  } else if (isPatient) {
    infoBox = renderAlert('neutral', 'Data pengukuran Anda', 'Pengukuran berat dan tinggi badan dicatat oleh tenaga gizi. Hubungi tenaga gizi jika ada data yang perlu dikoreksi.');
  }

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Antropometri',
      description: 'Riwayat pengukuran berat badan (kg) dan tinggi badan (cm). Setiap pengukuran disimpan sebagai catatan baru.',
      actions: canManage ? [{ label: 'Tambah pengukuran', icon: 'plus', variant: 'primary', action: 'add-measurement' }] : []
    })}

    ${infoBox ? `<div class="section">${infoBox}</div>` : ''}

    <section class="card">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${isPatient ? '' : renderFilterControl({ id: 'filter-patient', label: 'Filter pengguna', options: patientOptions, value: filters.userId, allLabel: 'Semua pasien' })}
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="filter-from">Dari tanggal</label>
            <input type="date" class="form-control" id="filter-from" max="${todayISO()}">
          </div>
          <div class="filter-bar__item">
            <label class="filter-bar__label" for="filter-to">Sampai tanggal</label>
            <input type="date" class="form-control" id="filter-to" max="${todayISO()}">
          </div>
          <div class="filter-bar__item">
            <span class="filter-bar__label" aria-hidden="true">&nbsp;</span>
            ${renderButton({ label: 'Reset filter', icon: 'rotate-ccw', variant: 'ghost', action: 'reset-filters' })}
          </div>
        </div>
        <p class="form-error mt-2" data-filter-error role="alert"></p>
      </div>
      <div class="card__body card__body--flush" data-measurement-table></div>
    </section>`;

  /* ----------------------------- Data & tabel ---------------------------- */

  function getRows() {
    const errorBox = container.querySelector('[data-filter-error]');
    if (filters.from && filters.to && filters.from > filters.to) {
      errorBox.textContent = 'Tanggal "Dari" tidak boleh lebih akhir dari tanggal "Sampai".';
      return [];
    }
    errorBox.textContent = '';
    const userMap = getUserMap();
    return getMeasurements({ userId: filters.userId || null })
      .filter((item) => (!filters.from || item.date >= filters.from) && (!filters.to || item.date <= filters.to))
      .map((item) => ({
        ...item,
        patientName: getUserName(item.userId, userMap),
        assessment: assessMeasurement(item, userMap.get(item.userId))
      }));
  }

  const columns = [
    { key: 'date', label: 'Tanggal', sortable: true, sortValue: (row) => `${row.date} ${row.createdAt}`, render: (row) => escapeHtml(formatDate(row.date)) }
  ];
  if (!isPatient) {
    columns.push({ key: 'patientName', label: 'Pasien', sortable: true });
  }
  columns.push(
    { key: 'weight', label: 'Berat (kg)', sortable: true, align: 'numeric', render: (row) => escapeHtml(formatNumber(row.weight, 1)) },
    { key: 'height', label: 'Tinggi (cm)', sortable: true, align: 'numeric', render: (row) => escapeHtml(formatNumber(row.height, 1)) },
    { key: 'bmi', label: 'IMT', sortable: true, align: 'numeric', sortValue: (row) => row.assessment.bmi, render: (row) => (row.assessment.bmi !== null ? escapeHtml(formatNumber(row.assessment.bmi, 2)) : '-') },
    { key: 'status', label: 'Status', render: (row) => assessmentBadge(row.assessment) },
    { key: 'notes', label: 'Catatan', render: (row) => escapeHtml(truncateText(row.notes || '-', 60)) },
    {
      key: 'actions',
      label: 'Aksi',
      align: 'actions',
      render: (row) => {
        const buttons = [renderButton({ label: 'Lihat status gizi', icon: 'activity', iconOnly: true, size: 'sm', variant: 'ghost', href: buildHref('nutrition', { userId: row.userId }) })];
        if (canManage) {
          buttons.push(
            renderButton({ label: `Edit pengukuran ${formatDate(row.date)}`, icon: 'pencil', iconOnly: true, size: 'sm', variant: 'ghost', action: 'edit-measurement', attrs: { 'data-id': row.id } }),
            renderButton({ label: `Hapus pengukuran ${formatDate(row.date)}`, icon: 'trash-2', iconOnly: true, size: 'sm', variant: 'danger-soft', action: 'delete-measurement', attrs: { 'data-id': row.id } })
          );
        }
        return `<div class="table-actions">${buttons.join('')}</div>`;
      }
    }
  );

  const table = createDataTable(container.querySelector('[data-measurement-table]'), {
    caption: 'Riwayat pengukuran antropometri',
    columns,
    rows: getRows(),
    pageSize: getPreferences().itemsPerPage,
    initialSort: { key: 'date', direction: 'desc' },
    emptyState: {
      icon: 'ruler',
      title: 'Belum ada data pengukuran',
      text: filters.userId || filters.from || filters.to
        ? 'Tidak ada pengukuran yang cocok dengan filter.'
        : 'Pengukuran yang dicatat tenaga gizi akan tampil di sini.'
    }
  });

  function refreshTable({ resetPage = false } = {}) {
    table.update(getRows(), { resetPage });
  }

  /* ------------------------------- Form ---------------------------------- */

  function openMeasurementForm(measurement = null, presetUserId = '') {
    const userMap = getUserMap();
    // Pengukuran baru hanya untuk pasien aktif; saat edit, pasien semula tetap tersedia.
    const options = patients
      .filter((user) => user.status === 'active' || (measurement && user.id === measurement.userId))
      .map((user) => ({ value: user.id, label: `${user.name}${user.status !== 'active' ? ' (nonaktif)' : ''}` }));

    const fields = [
      renderFormField({ name: 'userId', label: 'Pasien', type: 'select', required: true, options, value: measurement ? measurement.userId : presetUserId, full: true }),
      renderFormField({ name: 'date', label: 'Tanggal pengukuran', type: 'date', required: true, value: measurement ? measurement.date : todayISO(), max: todayISO() }),
      '<div class="form-group" aria-hidden="true"></div>',
      renderFormField({ name: 'weight', label: 'Berat badan (kg)', required: true, value: measurement ? String(measurement.weight).replace('.', ',') : '', inputmode: 'decimal', placeholder: 'Contoh: 65,5', hint: 'Rentang 2–300 kg. Koma atau titik desimal diterima.' }),
      renderFormField({ name: 'height', label: 'Tinggi badan (cm)', required: true, value: measurement ? String(measurement.height).replace('.', ',') : '', inputmode: 'decimal', placeholder: 'Contoh: 160', hint: 'Rentang 40–250 cm.' }),
      '<div class="form-group form-group--full" data-bmi-preview aria-live="polite"></div>',
      renderFormField({ name: 'notes', label: 'Catatan', type: 'textarea', rows: 3, value: measurement ? measurement.notes : '', full: true, placeholder: 'Opsional, misalnya kondisi saat pengukuran.' })
    ].join('');

    openFormModal({
      title: measurement ? 'Edit pengukuran' : 'Tambah pengukuran',
      subtitle: measurement
        ? 'Koreksi data pengukuran yang dipilih. Pengukuran baru sebaiknya dicatat sebagai data baru.'
        : 'Data disimpan sebagai catatan baru tanpa menimpa riwayat sebelumnya.',
      submitLabel: measurement ? 'Simpan perubahan' : 'Simpan pengukuran',
      fields,
      onOpen: ({ form }) => {
        renderBmiPreview(form, userMap);
        form.addEventListener('input', () => renderBmiPreview(form, userMap));
        form.addEventListener('change', () => renderBmiPreview(form, userMap));
      },
      onSubmit: (values) => {
        const patientName = getUserName(values.userId, userMap);
        const result = measurement
          ? updateRecord('anthropometry', measurement.id, values)
          : addRecord('anthropometry', { ...values, createdBy: session.userId });
        if (result.ok) {
          logActivity({
            actor: session,
            type: 'anthropometry',
            action: measurement ? 'update' : 'create',
            description: `${measurement ? 'Memperbarui' : 'Mencatat'} pengukuran antropometri ${patientName}`,
            targetUserId: values.userId
          });
          notify.success(measurement ? 'Pengukuran berhasil diperbarui.' : `Pengukuran ${patientName} berhasil disimpan.`);
          refreshTable();
        }
        return result;
      }
    });
  }

  async function removeMeasurement(measurement) {
    const patientName = getUserName(measurement.userId);
    const confirmed = await confirmDialog({
      title: 'Hapus pengukuran?',
      message: `Pengukuran ${patientName} tanggal ${formatDate(measurement.date)} (${formatNumber(measurement.weight, 1)} kg, ${formatNumber(measurement.height, 1)} cm) akan dihapus dan tidak dapat dikembalikan.`,
      confirmLabel: 'Ya, hapus'
    });
    if (!confirmed) {
      return;
    }
    const result = deleteRecord('anthropometry', measurement.id);
    if (result.ok) {
      logActivity({
        actor: session,
        type: 'anthropometry',
        action: 'delete',
        description: `Menghapus pengukuran ${patientName} tanggal ${formatDate(measurement.date)}`,
        targetUserId: measurement.userId
      });
      notify.success('Pengukuran berhasil dihapus.');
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
    if (action === 'add-measurement' && canManage) {
      openMeasurementForm(null, filters.userId);
    } else if (action === 'reset-filters') {
      filters.from = '';
      filters.to = '';
      container.querySelector('#filter-from').value = '';
      container.querySelector('#filter-to').value = '';
      if (!isPatient) {
        filters.userId = '';
        container.querySelector('#filter-patient').value = '';
      }
      refreshTable({ resetPage: true });
    } else if (action === 'edit-measurement' || action === 'delete-measurement') {
      const measurement = getRecordById('anthropometry', button.dataset.id);
      if (!measurement || !canManage) {
        notify.error('Data pengukuran tidak ditemukan. Mungkin sudah dihapus.');
        refreshTable();
        return;
      }
      if (action === 'edit-measurement') {
        openMeasurementForm(measurement);
      } else {
        removeMeasurement(measurement);
      }
    }
  });

  container.addEventListener('change', (event) => {
    if (event.target.id === 'filter-patient') {
      filters.userId = event.target.value;
    } else if (event.target.id === 'filter-from') {
      filters.from = event.target.value;
    } else if (event.target.id === 'filter-to') {
      filters.to = event.target.value;
    } else {
      return;
    }
    refreshTable({ resetPage: true });
  });

  // ?add=1 (misalnya dari tombol "Catat pengukuran" di dashboard)
  if (params.get('add') === '1' && canManage) {
    // Hapus ?add=1 dari alamat agar form tidak terbuka lagi saat halaman dimuat ulang.
    window.history.replaceState(null, '', buildHref('anthropometry', { userId: filters.userId }));
    openMeasurementForm(null, filters.userId);
  }

  // Pasien remaja: tampilkan pengingat jika filter memilih pasien < 18 tahun.
  const selected = filters.userId ? getRecordById('users', filters.userId) : null;
  const selectedAge = selected ? calculateAge(selected.birthDate) : null;
  if (selected && selectedAge !== null && selectedAge < 18) {
    notify.info(`${selected.name} berusia ${selectedAge} tahun. Status gizinya dinilai dengan IMT/U, bukan kategori IMT dewasa.`);
  }

  return () => table.destroy();
}
