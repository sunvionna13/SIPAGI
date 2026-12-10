/**
 * SIPAGI — pages/settings.js
 * ---------------------------------------------------------------------------
 * Pengaturan untuk semua peran:
 * - Profil akun demo (lihat; ubah field yang diizinkan untuk peran masing-masing).
 * - Preferensi sederhana: jumlah baris per halaman tabel.
 * - Penyimpanan lokal: status localStorage, versi data, ukuran, jumlah data, dan batasannya.
 * - Ekspor JSON: staf mengekspor seluruh data; pasien mengunduh data miliknya sendiri.
 * - Reset data demo: hanya Administrator, dengan konfirmasi.
 *
 * Batasan yang dijelaskan di halaman ini: data hanya tersimpan di browser ini (localStorage),
 * bukan database terpusat, tidak tersinkron antarperangkat, tidak aman, dan pembatasan peran
 * hanyalah simulasi frontend.
 */

import {
  getData,
  updateRecord,
  logActivity,
  getPreferences,
  savePreferences,
  getStorageInfo,
  exportData,
  resetDemoData,
  COLLECTIONS,
  COLLECTION_LABELS
} from '../storage.js';
import { can, getCurrentUser, getEditableUserFields } from '../auth.js';
import { ROLE_LABELS, reloadCurrentRoute } from '../router.js';
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  formatNumber,
  calculateAge,
  nowISO,
  downloadFile,
  fileTimestamp
} from '../utils.js';
import { GENDERS, USER_STATUSES, MEAL_TYPES, CONSULTATION_STATUSES, getOptionLabel } from '../data.js';
import { getUserMap, getUserName, getNutritionHistory } from '../analytics.js';
import {
  renderButton,
  renderPageHeader,
  renderStatusBadge,
  renderAlert,
  renderFormField,
  renderErrorState
} from '../components/ui.js';
import { openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

const PAGE_SIZE_OPTIONS = [5, 10, 20, 50].map((value) => ({ value: String(value), label: `${value} baris` }));

/** Definisi field profil. Yang tampil di form hanya field yang diizinkan auth.js. */
const PROFILE_FIELDS = {
  name: (user) => ({ name: 'name', label: 'Nama lengkap', required: true, value: user.name, full: true, autocomplete: 'name' }),
  email: (user) => ({ name: 'email', label: 'Email demo', type: 'email', required: true, value: user.email, hint: 'Dipakai untuk login.', autocomplete: 'email' }),
  passwordDemo: (user) => ({ name: 'passwordDemo', label: 'Password demo', required: true, value: user.passwordDemo, hint: 'Minimal 6 karakter. Ini password demo, bukan password sungguhan.', autocomplete: 'off' }),
  birthDate: (user) => ({ name: 'birthDate', label: 'Tanggal lahir', type: 'date', value: user.birthDate || '' }),
  gender: (user) => ({ name: 'gender', label: 'Jenis kelamin', type: 'select', options: GENDERS, value: user.gender || '' }),
  phone: (user) => ({ name: 'phone', label: 'Telepon', type: 'tel', value: user.phone || '', placeholder: 'Contoh: 0812-0000-0000', autocomplete: 'tel' }),
  address: (user) => ({ name: 'address', label: 'Alamat', type: 'textarea', rows: 3, value: user.address || '', full: true, autocomplete: 'street-address' })
};

const LIMITATIONS = [
  'Data hanya tersimpan di browser dan perangkat ini (localStorage). Browser atau perangkat lain tidak melihat data yang sama.',
  'localStorage bukan database terpusat dan tidak tersinkronisasi antarperangkat atau antarpengguna.',
  'Data tidak terenkripsi dan tidak terlindungi secara aman. Siapa pun yang memakai browser ini dapat membacanya melalui DevTools.',
  'Pembatasan akses per peran hanyalah simulasi di sisi frontend, bukan sistem keamanan sungguhan.',
  'Menghapus data situs/cache browser atau memakai mode privat dapat menghilangkan seluruh data.',
  'Gunakan hanya data dummy. Jangan memasukkan data kesehatan atau identitas nyata.'
];

function card({ title, subtitle = '', body, footer = '', className = 'card' }) {
  return `
    <section class="${className}">
      <header class="card__header">
        <div>
          <h3 class="card__title">${escapeHtml(title)}</h3>
          ${subtitle ? `<p class="card__subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
      </header>
      <div class="card__body">${body}</div>
      ${footer ? `<div class="card__footer">${footer}</div>` : ''}
    </section>`;
}

export async function render(container, { session }) {
  const isAdmin = session.role === 'admin';
  const isPatient = session.role === 'patient';
  const canReset = can('settings.resetData', session);
  const user = getCurrentUser();

  if (!user) {
    container.innerHTML = renderErrorState({ title: 'Akun tidak ditemukan', text: 'Data akun Anda tidak ditemukan. Silakan logout lalu login kembali.' });
    return undefined;
  }

  const editableFields = getEditableUserFields(session, user).filter((field) => field in PROFILE_FIELDS);

  /* ------------------------------- Profil -------------------------------- */

  function renderProfileCard() {
    const age = calculateAge(user.birthDate);
    const status = USER_STATUSES.find((item) => item.value === user.status);
    const editNote = isPatient
      ? 'Pasien dapat mengubah telepon dan alamat. Perubahan lain dilakukan oleh tenaga gizi atau administrator.'
      : (isAdmin ? 'Peran dan status akun sendiri tidak diubah dari halaman ini.' : 'Tenaga gizi dapat mengubah telepon dan alamat. Perubahan lain dilakukan administrator.');

    return card({
      title: 'Profil akun demo',
      subtitle: 'Informasi akun yang sedang login',
      body: `
        <dl class="detail-list">
          <dt>Nama</dt><dd>${escapeHtml(user.name)}</dd>
          <dt>Email demo</dt><dd>${escapeHtml(user.email)}</dd>
          <dt>Peran</dt><dd>${escapeHtml(ROLE_LABELS[user.role] || user.role)}</dd>
          <dt>Status akun</dt><dd>${renderStatusBadge(status ? status.label : user.status, status ? status.variant : 'neutral')}</dd>
          <dt>Tanggal lahir</dt><dd>${user.birthDate ? `${escapeHtml(formatDate(user.birthDate))}${age !== null ? ` (${age} tahun)` : ''}` : '-'}</dd>
          <dt>Jenis kelamin</dt><dd>${escapeHtml(getOptionLabel(GENDERS, user.gender))}</dd>
          <dt>Telepon</dt><dd>${escapeHtml(user.phone || '-')}</dd>
          <dt>Alamat</dt><dd>${escapeHtml(user.address || '-')}</dd>
          <dt>Terdaftar sejak</dt><dd>${escapeHtml(formatDate(user.registrationDate || user.createdAt))}</dd>
        </dl>
        <p class="text-xs text-muted mt-4">${escapeHtml(editNote)}</p>`,
      footer: editableFields.length
        ? renderButton({ label: 'Edit profil', icon: 'user-pen', variant: 'primary', action: 'edit-profile' })
        : ''
    });
  }

  function openProfileForm() {
    const current = getCurrentUser();
    if (!current) {
      notify.error('Data akun tidak ditemukan. Silakan login kembali.');
      return;
    }
    const fields = editableFields.map((field) => renderFormField({ ...PROFILE_FIELDS[field](current), idPrefix: 'profile' })).join('');

    openFormModal({
      title: 'Edit profil',
      subtitle: `${ROLE_LABELS[current.role] || current.role} · ${current.email}`,
      submitLabel: 'Simpan profil',
      fields,
      onSubmit: (values) => {
        const changes = {};
        editableFields.forEach((field) => {
          if (field in values) {
            changes[field] = values[field];
          }
        });
        const result = updateRecord('users', current.id, changes);
        if (result.ok) {
          logActivity({
            actor: session,
            type: 'user',
            action: 'update',
            description: 'Memperbarui profil sendiri',
            targetUserId: current.id
          });
          notify.success('Profil berhasil diperbarui.');
          // Muat ulang agar nama di sidebar, navbar, dan kartu profil ikut diperbarui.
          window.setTimeout(reloadCurrentRoute, 0);
        }
        return result;
      }
    });
  }

  /* ----------------------------- Preferensi ------------------------------ */

  function renderPreferencesCard() {
    const preferences = getPreferences();
    return card({
      title: 'Preferensi',
      subtitle: 'Berlaku untuk browser ini',
      body: `
        <form class="form-grid" data-preferences-form novalidate>
          ${renderFormField({
            name: 'itemsPerPage',
            label: 'Baris per halaman tabel',
            type: 'select',
            required: true,
            options: PAGE_SIZE_OPTIONS,
            value: String(preferences.itemsPerPage),
            hint: 'Dipakai pada tabel Data Pengguna, Antropometri, Asupan Makanan, dan Konseling.',
            full: true,
            idPrefix: 'pref'
          })}
        </form>`,
      footer: renderButton({ label: 'Simpan preferensi', icon: 'save', variant: 'primary', action: 'save-preferences' })
    });
  }

  function handleSavePreferences() {
    const select = container.querySelector('#pref-itemsPerPage');
    const errorBox = container.querySelector('[data-error-for="itemsPerPage"]');
    const value = Number(select.value);
    if (!PAGE_SIZE_OPTIONS.some((option) => Number(option.value) === value)) {
      errorBox.textContent = 'Pilih jumlah baris per halaman.';
      return;
    }
    errorBox.textContent = '';
    const result = savePreferences({ itemsPerPage: value });
    if (result.ok) {
      notify.success(`Preferensi disimpan: ${value} baris per halaman.`);
    } else {
      notify.error(result.message || 'Preferensi gagal disimpan.');
    }
  }

  /* -------------------------- Penyimpanan lokal -------------------------- */

  function renderStorageCard() {
    const info = getStorageInfo();
    const counts = isPatient
      ? [
        ['Pengukuran antropometri', getData('anthropometry').filter((item) => item.userId === user.id).length],
        ['Catatan asupan', getData('foodIntake').filter((item) => item.userId === user.id).length],
        ['Jadwal konseling', getData('consultations').filter((item) => item.userId === user.id).length]
      ]
      : COLLECTIONS.map((collection) => [COLLECTION_LABELS[collection], getData(collection).length]);

    return card({
      title: 'Penyimpanan data lokal',
      subtitle: 'Data SIPAGI disimpan di browser ini, bukan di server',
      body: `
        ${info.persistent
          ? renderAlert('info', 'Data tersimpan di localStorage browser ini', 'Data tetap ada setelah halaman di-refresh atau browser ditutup, selama data situs tidak dihapus.')
          : renderAlert('warning', 'localStorage tidak tersedia', 'Browser memblokir localStorage (misalnya mode privat). Data hanya bertahan selama halaman ini terbuka.')}
        <div class="mt-4"></div>
        <dl class="detail-list">
          <dt>Mode penyimpanan</dt><dd>${info.persistent ? 'localStorage (bertahan setelah refresh)' : 'Memori sementara (hilang saat halaman ditutup)'}</dd>
          <dt>Versi struktur data</dt><dd>${info.schemaVersion ?? '-'}</dd>
          <dt>Perkiraan ukuran</dt><dd>${escapeHtml(formatNumber(info.approximateKilobytes, 1))} KB</dd>
          ${counts.map(([label, count]) => `<dt>${escapeHtml(label)}</dt><dd>${count} data</dd>`).join('')}
        </dl>
        <h4 class="text-sm mt-4 mb-0">Batasan yang perlu diketahui</h4>
        <ul class="text-sm text-muted mt-2" style="padding-left:1.25rem;list-style:disc">
          ${LIMITATIONS.map((item) => `<li class="mt-2">${escapeHtml(item)}</li>`).join('')}
        </ul>`
    });
  }

  /* -------------------------------- Ekspor ------------------------------- */

  function renderExportCard() {
    if (isPatient) {
      return card({
        title: 'Unduh data saya',
        subtitle: 'Salinan data akun Anda dalam format JSON',
        body: `<p class="text-sm">Berisi profil (tanpa password), pengukuran beserta IMT, catatan asupan, jadwal konseling, dan aktivitas akun Anda.</p>`,
        footer: renderButton({ label: 'Unduh JSON', icon: 'download', variant: 'primary', action: 'export-own' })
      });
    }
    return card({
      title: 'Ekspor seluruh data',
      subtitle: 'Cadangan seluruh data demo dalam format JSON',
      body: `
        <p class="text-sm">Berisi pengguna, antropometri, asupan makanan, edukasi, konseling, dan aktivitas. Rekap per bagian dalam CSV tersedia di halaman Laporan.</p>
        ${isAdmin ? `
          <form class="form-grid mt-4" data-export-form novalidate>
            ${renderFormField({
              name: 'includePasswords',
              label: 'Password demo',
              type: 'select',
              required: true,
              options: [
                { value: 'no', label: 'Jangan sertakan password demo' },
                { value: 'yes', label: 'Sertakan password demo' }
              ],
              value: 'no',
              hint: 'Sertakan hanya jika file disimpan untuk keperluan demo pribadi.',
              full: true,
              idPrefix: 'export'
            })}
          </form>` : '<p class="text-xs text-muted mt-2">Password demo tidak disertakan dalam file.</p>'}`,
      footer: renderButton({ label: 'Ekspor JSON', icon: 'file-json', variant: 'primary', action: 'export-all' })
    });
  }

  function exportAll() {
    const passwordSelect = container.querySelector('#export-includePasswords');
    const includePasswords = isAdmin && passwordSelect && passwordSelect.value === 'yes';
    const payload = exportData({ includePasswords });
    payload.exportedBy = { name: session.name, role: ROLE_LABELS[session.role] || session.role };
    downloadFile(`sipagi-data-lengkap-${fileTimestamp()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    logActivity({
      actor: session,
      type: 'system',
      action: 'export',
      description: `Mengekspor seluruh data (JSON${includePasswords ? ', dengan password demo' : ''})`
    });
    notify.success('File JSON seluruh data berhasil dibuat.');
  }

  function exportOwn() {
    const userMap = getUserMap();
    const { passwordDemo, ...profile } = getCurrentUser() || user;
    const payload = {
      application: 'SIPAGI — Sistem Informasi Pemantauan Status Gizi dan Konseling Gizi',
      note: 'Data dummy prototipe akademik, bukan rekam medis. Kategori IMT dewasa hanya untuk usia ≥ 18 tahun dan bersifat skrining.',
      exportedAt: nowISO(),
      profile,
      anthropometry: getNutritionHistory(user.id, userMap).map(({ measurement, assessment }) => ({
        date: measurement.date,
        weight: measurement.weight,
        height: measurement.height,
        bmi: assessment.bmi,
        ageAtMeasurement: assessment.age,
        status: assessment.category ? assessment.category.label : assessment.message,
        notes: measurement.notes || ''
      })),
      foodIntake: getData('foodIntake')
        .filter((item) => item.userId === user.id)
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
        .map((item) => ({
          date: item.date,
          mealType: getOptionLabel(MEAL_TYPES, item.mealType),
          foodName: item.foodName,
          portion: item.portion,
          notes: item.notes || ''
        })),
      consultations: getData('consultations')
        .filter((item) => item.userId === user.id)
        .sort((a, b) => `${b.date} ${b.time || ''}`.localeCompare(`${a.date} ${a.time || ''}`))
        .map((item) => ({
          date: item.date,
          time: item.time || '',
          topic: item.topic,
          nutritionist: getUserName(item.nutritionistId, userMap),
          status: getOptionLabel(CONSULTATION_STATUSES, item.status),
          notes: item.notes || ''
        })),
      activity: getData('activity')
        .filter((item) => item.actorId === user.id || item.targetUserId === user.id)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .map((item) => ({ time: formatDateTime(item.createdAt), description: item.description, by: item.actorName }))
    };
    downloadFile(`sipagi-data-saya-${fileTimestamp()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    logActivity({ actor: session, type: 'system', action: 'export', description: 'Mengunduh data pribadi (JSON)', targetUserId: user.id });
    notify.success('File JSON data Anda berhasil dibuat.');
  }

  /* ---------------------------- Reset data demo -------------------------- */

  function renderResetCard() {
    if (!canReset) {
      return isPatient ? '' : card({
        title: 'Reset data demo',
        body: '<p class="text-sm text-muted">Reset data demo hanya dapat dilakukan oleh Administrator.</p>'
      });
    }
    return card({
      title: 'Reset data demo',
      subtitle: 'Mengembalikan seluruh data ke kondisi awal',
      body: `
        ${renderAlert('warning', 'Tindakan ini tidak dapat dibatalkan', 'Semua perubahan (akun, pengukuran, asupan, edukasi, konseling, dan aktivitas) di browser ini akan diganti data demo awal. Ekspor data terlebih dahulu jika ingin menyimpan salinan.')}
        <p class="text-xs text-muted mt-4">Preferensi tampilan tetap dipertahankan. Anda tetap login jika akun Anda ada di data demo awal; jika tidak, Anda akan diarahkan ke halaman Login.</p>`,
      footer: renderButton({ label: 'Reset data demo', icon: 'rotate-ccw', variant: 'danger', action: 'reset-data' })
    });
  }

  async function handleReset() {
    const confirmed = await confirmDialog({
      title: 'Reset seluruh data demo?',
      message: 'Seluruh data di browser ini akan dikembalikan ke data demo awal. Perubahan yang sudah dibuat akan hilang dan tidak dapat dikembalikan.',
      confirmLabel: 'Ya, reset data',
      variant: 'danger'
    });
    if (!confirmed) {
      return;
    }
    const result = resetDemoData({ actor: session });
    if (result.ok) {
      notify.success(result.message);
      window.setTimeout(reloadCurrentRoute, 0);
    } else {
      notify.error(result.message || 'Reset data gagal.');
    }
  }

  /* -------------------------------- Render ------------------------------- */

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Pengaturan',
      description: 'Profil akun demo, preferensi, penyimpanan lokal, ekspor, dan data demo.'
    })}

    <div class="grid grid-2 section" style="align-items:start">
      ${renderProfileCard()}
      <div class="stack">
        ${renderPreferencesCard()}
        ${renderExportCard()}
      </div>
    </div>

    <div class="grid grid-2 section" style="align-items:start">
      ${renderStorageCard()}
      ${renderResetCard() || ''}
    </div>

    <p class="text-xs text-muted mt-4">
      SIPAGI adalah prototipe akademik (UAS Sistem Informasi). Seluruh akun dan data adalah data dummy.
    </p>`;

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'edit-profile' && editableFields.length) {
      openProfileForm();
    } else if (action === 'save-preferences') {
      handleSavePreferences();
    } else if (action === 'export-all' && !isPatient) {
      exportAll();
    } else if (action === 'export-own' && isPatient) {
      exportOwn();
    } else if (action === 'reset-data' && canReset) {
      handleReset();
    }
  });

  // Enter pada form preferensi/ekspor tidak memuat ulang halaman.
  container.addEventListener('submit', (event) => {
    event.preventDefault();
    if (event.target.matches('[data-preferences-form]')) {
      handleSavePreferences();
    }
  });

  return undefined;
}
