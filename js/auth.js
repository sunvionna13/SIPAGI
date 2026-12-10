/**
 * SIPAGI — auth.js
 * ---------------------------------------------------------------------------
 * SIMULASI autentikasi dan hak akses di sisi browser (frontend saja).
 *
 * - login(email, password)  → memeriksa akun demo dan menyimpan sesi
 * - logout()                → menghapus sesi
 * - getSession()            → sesi aktif yang sudah diperiksa ulang ke data pengguna
 * - getDemoAccounts()       → petunjuk akun demo untuk halaman login
 * - can(permission)         → pemeriksaan hak akses per peran
 *
 * PENTING: Password demo disimpan sebagai teks biasa di localStorage dan semua
 * pemeriksaan berjalan di browser. Ini BUKAN keamanan sungguhan dan hanya untuk
 * demonstrasi prototipe. Jangan gunakan password atau data pribadi asli.
 */

import {
  getData,
  getRecordById,
  getSessionData,
  saveSessionData,
  clearSessionData,
  logActivity
} from './storage.js';
import { DEMO_ACCOUNT_IDS } from './data.js';
import { ROLES, ROLE_LABELS } from './router.js';
import { isValidEmail, nowISO } from './utils.js';

/* ------------------------------------------------------------------------- */
/* Hak akses per peran                                                       */
/* ------------------------------------------------------------------------- */

const { ADMIN, NUTRITIONIST, PATIENT } = ROLES;

/**
 * Peta izin. Nilai = daftar peran yang memiliki izin tersebut.
 * Pembatasan "hanya data milik sendiri" untuk pasien diperiksa oleh canAccessUserData().
 */
export const PERMISSIONS = Object.freeze({
  // Data pengguna
  'users.view': [ADMIN, NUTRITIONIST],
  'users.create': [ADMIN, NUTRITIONIST],          // peran yang boleh dibuat: getCreatableRoles()
  'users.edit': [ADMIN, NUTRITIONIST],            // tenaga gizi hanya untuk pasien: canManageUser()
  'users.toggleStatus': [ADMIN],
  'profile.editOwn': [ADMIN, NUTRITIONIST, PATIENT],

  // Antropometri & status gizi
  'anthropometry.view': [ADMIN, NUTRITIONIST, PATIENT],
  'anthropometry.manage': [NUTRITIONIST],         // administrator: read-only
  'nutrition.view': [ADMIN, NUTRITIONIST, PATIENT],

  // Asupan makanan
  'food.view': [ADMIN, NUTRITIONIST, PATIENT],
  'food.manage': [NUTRITIONIST, PATIENT],         // pasien hanya miliknya; administrator: read-only

  // Edukasi
  'education.view': [ADMIN, NUTRITIONIST, PATIENT],
  'education.viewDraft': [ADMIN, NUTRITIONIST],   // pasien hanya melihat materi yang dipublikasikan
  'education.manage': [ADMIN, NUTRITIONIST],

  // Konseling
  'consultation.view': [ADMIN, NUTRITIONIST, PATIENT],
  'consultation.manage': [NUTRITIONIST],          // administrator: read-only

  // Riwayat, laporan, pengaturan
  'history.view': [ADMIN, NUTRITIONIST, PATIENT],
  'history.viewAll': [ADMIN, NUTRITIONIST],
  'reports.view': [ADMIN, NUTRITIONIST],
  'reports.export': [ADMIN, NUTRITIONIST],
  'settings.view': [ADMIN, NUTRITIONIST, PATIENT],
  'settings.resetData': [ADMIN]
});

/** Field profil yang boleh diubah pasien pada akunnya sendiri. */
export const PATIENT_EDITABLE_FIELDS = Object.freeze(['phone', 'address']);

/** Label peran, misalnya 'nutritionist' → "Tenaga Gizi". */
export function getRoleLabel(role) {
  return ROLE_LABELS[role] || '-';
}

/* ------------------------------------------------------------------------- */
/* Sesi                                                                      */
/* ------------------------------------------------------------------------- */

function buildSession(user, loginAt = nowISO()) {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    loginAt
  };
}

/**
 * Mengambil sesi aktif.
 * Sesi diperiksa ulang ke data pengguna setiap kali dipanggil:
 * jika akun dihapus dari data, dinonaktifkan, atau perannya tidak valid, sesi dibatalkan.
 * Perubahan nama/email/peran oleh administrator langsung tercermin di sesi.
 *
 * @returns {{ userId: string, name: string, email: string, role: string, loginAt: string } | null}
 */
export function getSession() {
  const stored = getSessionData();
  if (!stored) {
    return null;
  }

  const user = getRecordById('users', stored.userId);
  if (!user || user.status !== 'active' || !Object.values(ROLES).includes(user.role)) {
    clearSessionData();
    return null;
  }

  const fresh = buildSession(user, stored.loginAt || nowISO());
  const changed = fresh.name !== stored.name || fresh.email !== stored.email || fresh.role !== stored.role;
  if (changed) {
    saveSessionData(fresh);
  }
  return fresh;
}

/** Record pengguna yang sedang login, atau null. */
export function getCurrentUser() {
  const session = getSession();
  return session ? getRecordById('users', session.userId) : null;
}

/**
 * Login dengan akun demo.
 * @returns {{ success: boolean, message: string, session?: object }}
 */
export function login(email, password) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const passwordText = String(password || '');

  if (!normalizedEmail || !passwordText) {
    return { success: false, message: 'Email dan password demo wajib diisi.' };
  }
  if (!isValidEmail(normalizedEmail)) {
    return { success: false, message: 'Format email tidak valid.' };
  }

  const user = getData('users').find((item) => String(item.email).toLowerCase() === normalizedEmail);

  // Pesan sama untuk email tidak terdaftar maupun password salah.
  if (!user || user.passwordDemo !== passwordText) {
    return { success: false, message: 'Email atau password demo tidak sesuai.' };
  }
  if (user.status !== 'active') {
    return { success: false, message: 'Akun ini sedang dinonaktifkan. Hubungi administrator untuk mengaktifkannya kembali.' };
  }
  if (!Object.values(ROLES).includes(user.role)) {
    return { success: false, message: 'Peran akun tidak dikenali. Hubungi administrator.' };
  }

  const session = buildSession(user);
  const saved = saveSessionData(session);
  if (!saved.ok) {
    return { success: false, message: saved.message || 'Sesi login gagal disimpan.' };
  }

  logActivity({
    actor: session,
    type: 'auth',
    action: 'login',
    description: `Login sebagai ${getRoleLabel(user.role)}`,
    targetUserId: user.id
  });

  return { success: true, message: `Selamat datang, ${user.name}.`, session };
}

/** Logout: mencatat aktivitas lalu menghapus sesi. */
export function logout() {
  const session = getSessionData();
  if (session) {
    logActivity({
      actor: session,
      type: 'auth',
      action: 'logout',
      description: 'Logout dari aplikasi',
      targetUserId: session.userId
    });
  }
  clearSessionData();
  return { success: true, message: 'Anda telah keluar dari aplikasi.' };
}

/**
 * Petunjuk akun demo untuk halaman login (hanya akun yang masih aktif).
 * @returns {{ name: string, email: string, password: string, role: string }[]}
 */
export function getDemoAccounts() {
  const users = getData('users');
  return DEMO_ACCOUNT_IDS
    .map((id) => users.find((user) => user.id === id))
    .filter((user) => user && user.status === 'active')
    .map((user) => ({
      name: user.name,
      email: user.email,
      password: user.passwordDemo,
      role: user.role
    }));
}

/* ------------------------------------------------------------------------- */
/* Pemeriksaan peran & izin                                                  */
/* ------------------------------------------------------------------------- */

/** Memeriksa apakah sesi memiliki salah satu peran. Contoh: hasRole(session, 'admin', 'nutritionist'). */
export function hasRole(session, ...roles) {
  return Boolean(session) && roles.includes(session.role);
}

/**
 * Memeriksa izin berdasarkan PERMISSIONS.
 * @param {string} permission - misalnya 'anthropometry.manage'
 * @param {object} session - default: sesi aktif
 */
export function can(permission, session = getSession()) {
  const allowedRoles = PERMISSIONS[permission];
  if (!allowedRoles) {
    console.warn(`[SIPAGI] Izin "${permission}" tidak terdaftar.`);
    return false;
  }
  return Boolean(session) && allowedRoles.includes(session.role);
}

/**
 * Apakah sesi boleh melihat data milik userId tertentu?
 * Administrator & tenaga gizi: semua pengguna. Pasien: hanya dirinya sendiri.
 */
export function canAccessUserData(session, userId) {
  if (!session) {
    return false;
  }
  if (session.role === PATIENT) {
    return session.userId === userId;
  }
  return session.role === ADMIN || session.role === NUTRITIONIST;
}

/** Daftar ID pasien yang datanya boleh dilihat sesi ini. */
export function getAccessiblePatientIds(session = getSession()) {
  if (!session) {
    return [];
  }
  if (session.role === PATIENT) {
    return [session.userId];
  }
  return getData('users').filter((user) => user.role === PATIENT).map((user) => user.id);
}

/**
 * Peran akun yang boleh dibuat oleh sesi ini.
 * Administrator: semua peran. Tenaga gizi: pasien saja. Pasien: tidak ada (tanpa registrasi mandiri).
 */
export function getCreatableRoles(session = getSession()) {
  if (hasRole(session, ADMIN)) {
    return [ADMIN, NUTRITIONIST, PATIENT];
  }
  if (hasRole(session, NUTRITIONIST)) {
    return [PATIENT];
  }
  return [];
}

/**
 * Apakah sesi boleh mengedit data akun targetUser (selain profil sendiri)?
 * Administrator: semua akun. Tenaga gizi: akun pasien. Pasien: tidak.
 */
export function canManageUser(session, targetUser) {
  if (!session || !targetUser) {
    return false;
  }
  if (session.role === ADMIN) {
    return true;
  }
  if (session.role === NUTRITIONIST) {
    return targetUser.role === PATIENT;
  }
  return false;
}

/**
 * Field yang boleh diubah sesi ini pada akun targetUser.
 * - Administrator: semua field.
 * - Tenaga gizi: profil pasien (tanpa peran dan status akun).
 * - Pasien: hanya telepon dan alamat miliknya sendiri.
 */
export function getEditableUserFields(session, targetUser) {
  if (!session || !targetUser) {
    return [];
  }
  const profileFields = ['name', 'email', 'passwordDemo', 'birthDate', 'gender', 'address', 'phone'];
  if (session.role === ADMIN) {
    return [...profileFields, 'role', 'status'];
  }
  if (session.role === NUTRITIONIST) {
    if (targetUser.role === PATIENT) {
      return profileFields;
    }
    return session.userId === targetUser.id ? ['address', 'phone'] : [];
  }
  if (session.role === PATIENT && session.userId === targetUser.id) {
    return [...PATIENT_EDITABLE_FIELDS];
  }
  return [];
}
