/**
 * SIPAGI — pages/users.js
 * ---------------------------------------------------------------------------
 * Data Pengguna (Administrator & Tenaga Gizi).
 *
 * - Administrator: melihat semua akun, membuat akun Administrator/Tenaga Gizi/Pasien,
 *   mengedit, serta mengaktifkan/menonaktifkan akun.
 * - Tenaga Gizi: melihat dan membuat akun PASIEN, serta mengedit profil pasien.
 * - Pasien tidak dapat membuka halaman ini (diatur router) dan tidak ada registrasi mandiri.
 *
 * Akun dan profil pasien adalah satu record di sipagi_users; ID-nya menjadi userId
 * pada data antropometri, asupan, dan konseling. Akun tidak dihapus permanen
 * (hanya dinonaktifkan) agar data terkait tetap utuh.
 */

import { getData, getRecordById, addRecord, updateRecord, logActivity, getPreferences } from '../storage.js';
import {
  can,
  canManageUser,
  getCreatableRoles,
  getEditableUserFields,
  getRoleLabel
} from '../auth.js';
import { reloadCurrentRoute, ROLE_LABELS } from '../router.js';
import {
  escapeHtml,
  formatDate,
  formatNumber,
  calculateAge,
  getInitials,
  todayISO,
  debounce
} from '../utils.js';
import { GENDERS, USER_STATUSES, getOptionLabel } from '../data.js';
import { getPatientSummaries, getConsultationCounts, getFoodIntake, getMeasurements } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatusBadge,
  renderSearchInput,
  renderFilterControl,
  renderFormField,
  renderAlert
} from '../components/ui.js';
import { createDataTable } from '../components/table.js';
import { openModal, openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

const ROLE_BADGES = { admin: 'primary', nutritionist: 'info', patient: 'neutral' };
const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

/* ------------------------------------------------------------------------- */
/* Form akun                                                                 */
/* ------------------------------------------------------------------------- */

/**
 * Field form akun.
 * @param {object|null} user - null untuk akun baru
 * @param {{ session: object, editableFields: string[], creatableRoles: string[] }} context
 */
function buildUserFields(user, { session, editableFields, creatableRoles }) {
  const isNew = !user;
  const value = (field, fallback = '') => (user ? user[field] ?? fallback : fallback);
  const disabled = (field) => !isNew && !editableFields.includes(field);
  const roleOptions = ROLE_OPTIONS.filter((option) => (isNew ? creatableRoles.includes(option.value) : true));
  const defaultRole = isNew && creatableRoles.length === 1 ? creatableRoles[0] : value('role');
  const isSelf = user && user.id === session.userId;

  return [
    renderFormField({ name: 'name', label: 'Nama lengkap', required: true, value: value('name'), disabled: disabled('name'), autocomplete: 'off', full: true }),
    renderFormField({ name: 'email', label: 'Email demo', type: 'email', required: true, value: value('email'), disabled: disabled('email'), placeholder: 'nama@sipagi.demo', autocomplete: 'off' }),
    renderFormField({
      name: 'passwordDemo',
      label: 'Password demo',
      required: true,
      value: value('passwordDemo'),
      disabled: disabled('passwordDemo'),
      hint: 'Minimal 6 karakter. Gunakan password khusus demo, bukan password asli.',
      autocomplete: 'off'
    }),
    renderFormField({
      name: 'role',
      label: 'Peran',
      type: 'select',
      required: true,
      options: roleOptions,
      value: defaultRole,
      disabled: !isNew || creatableRoles.length === 1,
      hint: isNew
        ? (creatableRoles.length === 1 ? 'Tenaga gizi hanya dapat membuat akun pasien.' : '')
        : 'Peran tidak dapat diubah setelah akun dibuat agar relasi data tetap konsisten.'
    }),
    renderFormField({
      name: 'status',
      label: 'Status akun',
      type: 'select',
      required: true,
      options: USER_STATUSES,
      value: value('status', 'active'),
      disabled: !isNew && (disabled('status') || isSelf),
      hint: isSelf ? 'Anda tidak dapat menonaktifkan akun sendiri.' : ''
    }),
    renderFormField({
      name: 'birthDate',
      label: 'Tanggal lahir',
      type: 'date',
      value: value('birthDate'),
      max: todayISO(),
      disabled: disabled('birthDate'),
      hint: 'Wajib untuk pasien. Menentukan apakah kategori IMT dewasa (≥ 18 tahun) dapat diterapkan.'
    }),
    renderFormField({ name: 'gender', label: 'Jenis kelamin', type: 'select', options: GENDERS, value: value('gender'), disabled: disabled('gender'), hint: 'Wajib untuk pasien.' }),
    renderFormField({ name: 'phone', label: 'Telepon', type: 'tel', value: value('phone'), disabled: disabled('phone'), placeholder: '0812-0000-0000', inputmode: 'tel' }),
    renderFormField({ name: 'address', label: 'Alamat', type: 'textarea', rows: 2, value: value('address'), disabled: disabled('address'), full: true })
  ].join('');
}

/* ------------------------------------------------------------------------- */
/* Render halaman                                                            */
/* ------------------------------------------------------------------------- */

export async function render(container, { session, params, navigate }) {
  const isAdmin = session.role === 'admin';
  const creatableRoles = getCreatableRoles(session);
  const filters = {
    search: '',
    role: isAdmin ? (params.get('role') || '') : 'patient',
    status: params.get('status') || ''
  };

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Data Pengguna',
      description: isAdmin
        ? 'Kelola akun Administrator, Tenaga Gizi, dan Pasien. Akun hanya dapat dibuat dari halaman ini.'
        : 'Daftar pasien. Tenaga gizi dapat membuat akun pasien dan memperbarui profilnya.',
      actions: can('users.create', session) ? [{
        label: isAdmin ? 'Tambah akun' : 'Tambah pasien',
        icon: 'user-plus',
        variant: 'primary',
        action: 'add-user'
      }] : []
    })}

    <section class="card">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${renderSearchInput({ id: 'user-search', label: 'Search', placeholder: 'Cari nama, email, atau telepon…' })}
          ${isAdmin ? renderFilterControl({ id: 'user-role', label: 'Filter peran', options: ROLE_OPTIONS, value: filters.role, allLabel: 'Semua peran' }) : ''}
          ${renderFilterControl({ id: 'user-status', label: 'Filter status', options: USER_STATUSES, value: filters.status, allLabel: 'Semua status' })}
        </div>
      </div>
      <div class="card__body card__body--flush" data-users-table></div>
    </section>

    <p class="text-xs text-muted mt-4">
      Akun tidak dihapus permanen agar riwayat pengukuran, asupan, dan konseling tetap utuh. Gunakan status Nonaktif untuk menghentikan akses login.
      Pembatasan akses hanya simulasi di browser.
    </p>`;

  /* ----------------------------- Data & filter --------------------------- */

  function getVisibleUsers() {
    const keyword = filters.search.toLowerCase();
    return getData('users').filter((user) => {
      if (!isAdmin && user.role !== 'patient') {
        return false;
      }
      if (filters.role && user.role !== filters.role) {
        return false;
      }
      if (filters.status && user.status !== filters.status) {
        return false;
      }
      if (keyword) {
        const haystack = `${user.name} ${user.email} ${user.phone || ''}`.toLowerCase();
        return haystack.includes(keyword);
      }
      return true;
    });
  }

  const table = createDataTable(container.querySelector('[data-users-table]'), {
    caption: 'Daftar pengguna',
    pageSize: getPreferences().itemsPerPage,
    initialSort: { key: 'name', direction: 'asc' },
    rows: getVisibleUsers(),
    emptyState: { icon: 'users', title: 'Tidak ada pengguna yang cocok', text: 'Ubah kata kunci atau filter untuk melihat data lain.' },
    columns: [
      {
        key: 'name',
        label: 'Nama',
        sortable: true,
        render: (user) => `
          <div class="table-user">
            <span class="avatar" aria-hidden="true">${escapeHtml(getInitials(user.name))}</span>
            <span>
              <span class="table-user__name">${escapeHtml(user.name)}${user.id === session.userId ? ' <span class="text-xs text-muted">(Anda)</span>' : ''}</span>
              <span class="table-user__meta">${escapeHtml(user.email)}</span>
            </span>
          </div>`
      },
      { key: 'role', label: 'Peran', sortable: true, sortValue: (user) => getRoleLabel(user.role), render: (user) => renderStatusBadge(getRoleLabel(user.role), ROLE_BADGES[user.role] || 'neutral', { plain: true }) },
      { key: 'phone', label: 'Telepon', render: (user) => escapeHtml(user.phone || '-') },
      { key: 'registrationDate', label: 'Terdaftar', sortable: true, render: (user) => escapeHtml(formatDate(user.registrationDate)) },
      {
        key: 'status',
        label: 'Status',
        sortable: true,
        render: (user) => renderStatusBadge(getOptionLabel(USER_STATUSES, user.status), user.status === 'active' ? 'success' : 'neutral')
      },
      {
        key: 'actions',
        label: 'Aksi',
        align: 'actions',
        render: (user) => {
          const buttons = [renderButton({ label: `Detail ${user.name}`, icon: 'eye', iconOnly: true, size: 'sm', variant: 'ghost', action: 'view-user', attrs: { 'data-id': user.id } })];
          if (canManageUser(session, user)) {
            buttons.push(renderButton({ label: `Edit ${user.name}`, icon: 'pencil', iconOnly: true, size: 'sm', variant: 'ghost', action: 'edit-user', attrs: { 'data-id': user.id } }));
          }
          if (can('users.toggleStatus', session) && user.id !== session.userId) {
            const activate = user.status !== 'active';
            buttons.push(renderButton({
              label: `${activate ? 'Aktifkan' : 'Nonaktifkan'} ${user.name}`,
              icon: activate ? 'user-check' : 'user-x',
              iconOnly: true,
              size: 'sm',
              variant: activate ? 'soft' : 'danger-soft',
              action: 'toggle-status',
              attrs: { 'data-id': user.id }
            }));
          }
          return `<div class="table-actions">${buttons.join('')}</div>`;
        }
      }
    ]
  });

  function refreshTable({ resetPage = false } = {}) {
    table.update(getVisibleUsers(), { resetPage });
  }

  /* ------------------------------- Aksi ---------------------------------- */

  function openUserForm(user = null) {
    const editableFields = user ? getEditableUserFields(session, user) : [];
    openFormModal({
      title: user ? `Edit akun: ${user.name}` : (isAdmin ? 'Tambah akun demo' : 'Tambah akun pasien'),
      subtitle: user
        ? `${getRoleLabel(user.role)} · terdaftar ${formatDate(user.registrationDate)}`
        : 'Akun baru langsung dapat dipakai untuk login demo.',
      size: 'lg',
      submitLabel: user ? 'Simpan perubahan' : 'Buat akun',
      fields: buildUserFields(user, { session, editableFields, creatableRoles }),
      onSubmit: (values) => {
        if (!user) {
          const role = creatableRoles.length === 1 ? creatableRoles[0] : values.role;
          // Peran kosong ditangani validasi storage bersama field lain; peran di luar wewenang ditolak di sini.
          if (role && !creatableRoles.includes(role)) {
            return { ok: false, errors: { role: 'Anda tidak berwenang membuat akun dengan peran ini.' } };
          }
          const result = addRecord('users', { ...values, role, registrationDate: todayISO() });
          if (result.ok) {
            logActivity({
              actor: session,
              type: 'user',
              action: 'create',
              description: `Membuat akun ${getRoleLabel(role).toLowerCase()} ${result.data.name}`,
              targetUserId: result.data.id
            });
            notify.success(`Akun ${result.data.name} berhasil dibuat dan dapat langsung dipakai untuk login demo.`);
            refreshTable();
          }
          return result;
        }

        // Edit: hanya field yang boleh diubah yang dikirim.
        const changes = {};
        editableFields.forEach((field) => {
          if (field in values) {
            changes[field] = values[field];
          }
        });
        if (user.id === session.userId) {
          delete changes.status;
        }
        delete changes.role;
        const result = updateRecord('users', user.id, changes);
        if (result.ok) {
          logActivity({
            actor: session,
            type: 'user',
            action: 'update',
            description: `Memperbarui data akun ${result.data.name}`,
            targetUserId: user.id
          });
          notify.success(`Data akun ${result.data.name} berhasil diperbarui.`);
          if (user.id === session.userId) {
            // Nama/email sendiri berubah: muat ulang halaman agar sidebar & navbar ikut diperbarui.
            window.setTimeout(reloadCurrentRoute, 0);
          } else {
            refreshTable();
          }
        }
        return result;
      }
    });
  }

  async function toggleStatus(user) {
    const activate = user.status !== 'active';
    const confirmed = await confirmDialog({
      title: activate ? 'Aktifkan akun?' : 'Nonaktifkan akun?',
      message: activate
        ? `${user.name} akan dapat login kembali.`
        : `${user.name} tidak akan dapat login. Data antropometri, asupan, dan konseling miliknya tetap tersimpan.`,
      confirmLabel: activate ? 'Ya, aktifkan' : 'Ya, nonaktifkan',
      variant: activate ? 'info' : 'warning'
    });
    if (!confirmed) {
      return;
    }
    const result = updateRecord('users', user.id, { status: activate ? 'active' : 'inactive' });
    if (result.ok) {
      logActivity({
        actor: session,
        type: 'user',
        action: activate ? 'activate' : 'deactivate',
        description: `${activate ? 'Mengaktifkan' : 'Menonaktifkan'} akun ${user.name}`,
        targetUserId: user.id
      });
      notify.success(`Akun ${user.name} ${activate ? 'diaktifkan' : 'dinonaktifkan'}.`);
      refreshTable();
    } else {
      notify.error(result.message || 'Status akun gagal diubah.');
    }
  }

  function showUserDetail(user) {
    const age = calculateAge(user.birthDate);
    let related = '';
    if (user.role === 'patient') {
      const summary = getPatientSummaries({ patientIds: [user.id] })[0];
      const consultations = getConsultationCounts({ userId: user.id });
      const foodCount = getFoodIntake({ userId: user.id }).length;
      const measurementCount = getMeasurements({ userId: user.id }).length;
      related = `
        <hr>
        <h3 class="card__title mb-4">Data terkait</h3>
        <dl class="detail-list">
          <dt>Status gizi terakhir</dt>
          <dd>${renderStatusBadge(summary.badge.label, summary.badge.variant)}
            ${summary.assessment && summary.assessment.bmi !== null ? ` IMT ${escapeHtml(formatNumber(summary.assessment.bmi, 2))} (${escapeHtml(formatDate(summary.latest.date))})` : ''}</dd>
          <dt>Pengukuran</dt><dd>${measurementCount} catatan</dd>
          <dt>Asupan makanan</dt><dd>${foodCount} catatan</dd>
          <dt>Konseling</dt><dd>${consultations.total} sesi (${consultations.scheduled} terjadwal, ${consultations.completed} selesai)</dd>
        </dl>
        <div class="btn-group mt-4">
          ${renderButton({ label: 'Status gizi', icon: 'activity', size: 'sm', variant: 'soft', action: 'goto', attrs: { 'data-route': 'nutrition', 'data-id': user.id } })}
          ${renderButton({ label: 'Antropometri', icon: 'ruler', size: 'sm', variant: 'soft', action: 'goto', attrs: { 'data-route': 'anthropometry', 'data-id': user.id } })}
        </div>`;
    }

    const modal = openModal({
      title: user.name,
      subtitle: `${getRoleLabel(user.role)} · ${getOptionLabel(USER_STATUSES, user.status)}`,
      size: 'lg',
      content: `
        ${user.status !== 'active' ? renderAlert('neutral', 'Akun nonaktif', 'Akun ini tidak dapat login. Datanya tetap tersimpan.') : ''}
        <dl class="detail-list mt-4">
          <dt>ID pengguna</dt><dd><code>${escapeHtml(user.id)}</code></dd>
          <dt>Email demo</dt><dd>${escapeHtml(user.email)}</dd>
          <dt>Password demo</dt><dd><code>${escapeHtml(user.passwordDemo)}</code></dd>
          <dt>Tanggal lahir</dt><dd>${user.birthDate ? `${escapeHtml(formatDate(user.birthDate))}${age !== null ? ` (${age} tahun)` : ''}` : '-'}</dd>
          <dt>Jenis kelamin</dt><dd>${escapeHtml(getOptionLabel(GENDERS, user.gender))}</dd>
          <dt>Telepon</dt><dd>${escapeHtml(user.phone || '-')}</dd>
          <dt>Alamat</dt><dd>${escapeHtml(user.address || '-')}</dd>
          <dt>Tanggal registrasi</dt><dd>${escapeHtml(formatDate(user.registrationDate))}</dd>
        </dl>
        ${related}`,
      footer: `
        <button type="button" class="btn btn--secondary" data-modal-close>Tutup</button>
        ${canManageUser(session, user) ? renderButton({ label: 'Edit akun', icon: 'pencil', variant: 'primary', action: 'detail-edit' }) : ''}`
    });

    modal.dialog.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) {
        return;
      }
      if (button.dataset.action === 'detail-edit') {
        modal.close(false);
        openUserForm(getRecordById('users', user.id));
      } else if (button.dataset.action === 'goto') {
        modal.close(false);
        navigate(button.dataset.route, { userId: button.dataset.id });
      }
    });
  }

  /* ----------------------------- Event ----------------------------------- */

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'add-user') {
      openUserForm(null);
      return;
    }
    const user = button.dataset.id ? getRecordById('users', button.dataset.id) : null;
    if (!user && ['view-user', 'edit-user', 'toggle-status'].includes(action)) {
      notify.error('Data pengguna tidak ditemukan. Mungkin data sudah direset.');
      refreshTable();
      return;
    }
    if (action === 'view-user') {
      showUserDetail(user);
    } else if (action === 'edit-user' && canManageUser(session, user)) {
      openUserForm(user);
    } else if (action === 'toggle-status' && can('users.toggleStatus', session)) {
      toggleStatus(user);
    }
  });

  const applySearch = debounce(() => {
    filters.search = container.querySelector('#user-search').value.trim();
    refreshTable({ resetPage: true });
  }, 200);

  container.addEventListener('input', (event) => {
    if (event.target.id === 'user-search') {
      applySearch();
    }
  });

  container.addEventListener('change', (event) => {
    if (event.target.id === 'user-role') {
      filters.role = event.target.value;
      refreshTable({ resetPage: true });
    } else if (event.target.id === 'user-status') {
      filters.status = event.target.value;
      refreshTable({ resetPage: true });
    }
  });

  return () => table.destroy();
}
