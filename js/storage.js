/**
 * SIPAGI — storage.js
 * ---------------------------------------------------------------------------
 * SATU-SATUNYA modul yang membaca dan menulis localStorage.
 *
 * Tanggung jawab:
 * - Inisialisasi data demo pada kunjungan pertama (tanpa menimpa data yang sudah ada).
 * - Versi skema data (sipagi_schema_version) dan tempat migrasi.
 * - Membaca JSON dengan aman; data rusak dipulihkan tanpa membuat aplikasi berhenti.
 * - CRUD generik: getData, saveData, addRecord, updateRecord, deleteRecord.
 * - Validasi isi dan relasi data sebelum disimpan.
 * - Catatan aktivitas, sesi login, preferensi, reset, dan ekspor data.
 * - Cadangan penyimpanan di memori jika localStorage diblokir browser.
 *
 * PENTING: localStorage hanya tersimpan di browser perangkat ini. Data ini bukan
 * database terpusat, tidak tersinkron antarperangkat, dan tidak terlindungi secara aman.
 *
 * Bentuk hasil operasi tulis:
 *   { ok: true, data, message }  atau  { ok: false, message, errors }
 * Setelah data berubah, modul ini mengirim event window "sipagi:data-changed".
 */

import {
  createSeedData,
  STAFF_NAME_CHANGES,
  GENDERS,
  USER_STATUSES,
  MEAL_TYPES,
  PUBLISH_STATUSES,
  CONSULTATION_STATUSES,
  ACTIVITY_TYPES
} from './data.js';
import {
  ADULT_AGE,
  isBlank,
  isValidEmail,
  isValidISODate,
  isFutureDate,
  isValidPhone,
  isValidTime,
  isNumberInRange,
  toNumber,
  nowISO
} from './utils.js';

/* ------------------------------------------------------------------------- */
/* Konstanta                                                                 */
/* ------------------------------------------------------------------------- */

/** Naikkan angka ini jika struktur data berubah, lalu tambahkan migrasi di MIGRATIONS. */
export const SCHEMA_VERSION = 3;

export const STORAGE_KEYS = Object.freeze({
  users: 'sipagi_users',
  anthropometry: 'sipagi_anthropometry',
  foodIntake: 'sipagi_food_intake',
  education: 'sipagi_education',
  consultations: 'sipagi_consultations',
  activity: 'sipagi_activity',
  session: 'sipagi_session',
  schemaVersion: 'sipagi_schema_version',
  preferences: 'sipagi_preferences'
});

/** Koleksi data (masing-masing berupa array record). */
export const COLLECTIONS = Object.freeze([
  'users',
  'anthropometry',
  'foodIntake',
  'education',
  'consultations',
  'activity'
]);

export const COLLECTION_LABELS = Object.freeze({
  users: 'Pengguna',
  anthropometry: 'Antropometri',
  foodIntake: 'Asupan makanan',
  education: 'Edukasi gizi',
  consultations: 'Konseling',
  activity: 'Aktivitas'
});

const ID_PREFIXES = Object.freeze({
  users: 'usr',
  anthropometry: 'ant',
  foodIntake: 'food',
  education: 'edu',
  consultations: 'kon',
  activity: 'act'
});

/** Nama event yang dikirim setelah data berubah. */
export const DATA_CHANGED_EVENT = 'sipagi:data-changed';

/** Batas jumlah catatan aktivitas yang disimpan (yang terlama dibuang). */
const MAX_ACTIVITY_RECORDS = 300;

const DEFAULT_PREFERENCES = Object.freeze({
  itemsPerPage: 10
});

const ROLE_VALUES = ['admin', 'nutritionist', 'patient'];

/* ------------------------------------------------------------------------- */
/* Lapisan penyimpanan: localStorage, atau memori jika diblokir              */
/* ------------------------------------------------------------------------- */

const memoryStore = new Map();

function detectLocalStorage() {
  try {
    const testKey = '__sipagi_test__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return true;
  } catch (error) {
    return false;
  }
}

/** 'local' = localStorage; 'memory' = cadangan sementara (hilang saat halaman ditutup). */
const storageMode = detectLocalStorage() ? 'local' : 'memory';

function rawGet(key) {
  if (storageMode === 'local') {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return memoryStore.has(key) ? memoryStore.get(key) : null;
    }
  }
  return memoryStore.has(key) ? memoryStore.get(key) : null;
}

function rawSet(key, value) {
  if (storageMode === 'local') {
    try {
      window.localStorage.setItem(key, value);
      return { ok: true };
    } catch (error) {
      const quotaFull = error && (error.name === 'QuotaExceededError' || error.code === 22);
      console.error(`[SIPAGI] Gagal menyimpan ${key}:`, error);
      return {
        ok: false,
        message: quotaFull
          ? 'Penyimpanan browser penuh. Hapus sebagian data atau reset data demo di halaman Pengaturan.'
          : 'Data gagal disimpan ke penyimpanan browser.'
      };
    }
  }
  memoryStore.set(key, value);
  return { ok: true };
}

function rawRemove(key) {
  if (storageMode === 'local') {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      // Abaikan; data tetap konsisten karena akan ditimpa saat disimpan ulang.
    }
  }
  memoryStore.delete(key);
}

/** true jika data benar-benar tersimpan di localStorage (bertahan setelah refresh). */
export function isStorageAvailable() {
  return storageMode === 'local';
}

/** Informasi penyimpanan untuk halaman Pengaturan. */
export function getStorageInfo() {
  let bytes = 0;
  Object.values(STORAGE_KEYS).forEach((key) => {
    const value = rawGet(key);
    if (value) {
      bytes += (key.length + value.length) * 2; // perkiraan (UTF-16)
    }
  });
  return {
    mode: storageMode,
    persistent: storageMode === 'local',
    schemaVersion: Number(rawGet(STORAGE_KEYS.schemaVersion)) || null,
    approximateKilobytes: Math.round((bytes / 1024) * 10) / 10
  };
}

/** Membaca JSON dengan aman. corrupted = true jika teks ada tetapi tidak bisa dibaca. */
function readJSON(key, fallback) {
  const raw = rawGet(key);
  if (raw === null || raw === undefined) {
    return { value: fallback, missing: true, corrupted: false, raw: null };
  }
  try {
    return { value: JSON.parse(raw), missing: false, corrupted: false, raw };
  } catch (error) {
    console.warn(`[SIPAGI] Data ${key} rusak dan tidak dapat dibaca:`, error);
    return { value: fallback, missing: false, corrupted: true, raw };
  }
}

function writeJSON(key, value) {
  try {
    return rawSet(key, JSON.stringify(value));
  } catch (error) {
    console.error(`[SIPAGI] Data ${key} gagal diubah menjadi JSON:`, error);
    return { ok: false, message: 'Data gagal diproses untuk disimpan.' };
  }
}

/* ------------------------------------------------------------------------- */
/* Fungsi bantu umum                                                         */
/* ------------------------------------------------------------------------- */

function assertCollection(collection) {
  if (!COLLECTIONS.includes(collection)) {
    throw new Error(`Koleksi "${collection}" tidak dikenal.`);
  }
}

function isPlainRecord(item) {
  return Boolean(item) && typeof item === 'object' && !Array.isArray(item)
    && typeof item.id === 'string' && item.id.trim() !== '';
}

function deepCopy(value) {
  return JSON.parse(JSON.stringify(value));
}

/** Memberi tahu halaman lain bahwa data berubah (agar tampilan & statistik dihitung ulang). */
function notifyChange(collection, action, id = null) {
  try {
    window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: { collection, action, id } }));
  } catch (error) {
    // Event bersifat tambahan; kegagalan tidak boleh menghentikan penyimpanan.
  }
}

/**
 * Membuat ID unik, misalnya "ant-m4k2x9-7f3a".
 * @param {string} prefix
 */
export function generateId(prefix = 'rec') {
  let randomPart = '';
  try {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      randomPart = window.crypto.randomUUID().split('-')[0];
    }
  } catch (error) {
    randomPart = '';
  }
  if (!randomPart) {
    randomPart = Math.random().toString(36).slice(2, 10);
  }
  return `${prefix}-${Date.now().toString(36)}-${randomPart}`;
}

/* ------------------------------------------------------------------------- */
/* Normalisasi & validasi data                                               */
/* ------------------------------------------------------------------------- */

const optionValues = (options) => options.map((option) => option.value);

function trimText(value) {
  return typeof value === 'string' ? value.trim() : value;
}

/** Merapikan input sebelum validasi: memangkas spasi dan mengubah angka. */
function normalizeRecord(collection, data) {
  const record = { ...data };
  Object.keys(record).forEach((key) => {
    record[key] = trimText(record[key]);
  });

  if (collection === 'users' && typeof record.email === 'string') {
    record.email = record.email.toLowerCase();
  }
  if (collection === 'anthropometry') {
    if (record.weight !== undefined) {
      const weight = toNumber(record.weight);
      record.weight = Number.isFinite(weight) ? weight : record.weight;
    }
    if (record.height !== undefined) {
      const height = toNumber(record.height);
      record.height = Number.isFinite(height) ? height : record.height;
    }
  }
  return record;
}

function requireText(errors, record, field, label, maxLength) {
  if (isBlank(record[field])) {
    errors[field] = `${label} wajib diisi.`;
  } else if (maxLength && String(record[field]).length > maxLength) {
    errors[field] = `${label} maksimal ${maxLength} karakter.`;
  }
}

function limitText(errors, record, field, label, maxLength) {
  if (!isBlank(record[field]) && String(record[field]).length > maxLength) {
    errors[field] = `${label} maksimal ${maxLength} karakter.`;
  }
}

function requirePastOrTodayDate(errors, record, field, label) {
  if (isBlank(record[field])) {
    errors[field] = `${label} wajib diisi.`;
  } else if (!isValidISODate(record[field])) {
    errors[field] = `${label} tidak valid.`;
  } else if (isFutureDate(record[field])) {
    errors[field] = `${label} tidak boleh melewati hari ini.`;
  }
}

function findUser(users, id) {
  return users.find((user) => user.id === id) || null;
}

function requirePatient(errors, users, record, field = 'userId') {
  const user = findUser(users, record[field]);
  if (isBlank(record[field])) {
    errors[field] = 'Pasien wajib dipilih.';
  } else if (!user) {
    errors[field] = 'Pasien tidak ditemukan.';
  } else if (user.role !== 'patient') {
    errors[field] = 'Data ini hanya dapat dihubungkan dengan akun pasien.';
  }
}

const VALIDATORS = {
  users(record, { users, currentId }) {
    const errors = {};
    requireText(errors, record, 'name', 'Nama lengkap', 100);

    if (isBlank(record.email)) {
      errors.email = 'Email wajib diisi.';
    } else if (!isValidEmail(record.email)) {
      errors.email = 'Format email tidak valid.';
    } else if (users.some((user) => user.id !== currentId && String(user.email).toLowerCase() === record.email)) {
      errors.email = 'Email sudah dipakai akun lain.';
    }

    if (isBlank(record.passwordDemo)) {
      errors.passwordDemo = 'Password demo wajib diisi.';
    } else if (String(record.passwordDemo).length < 6) {
      errors.passwordDemo = 'Password demo minimal 6 karakter.';
    } else if (String(record.passwordDemo).length > 50) {
      errors.passwordDemo = 'Password demo maksimal 50 karakter.';
    }

    if (!ROLE_VALUES.includes(record.role)) {
      errors.role = 'Peran wajib dipilih.';
    }
    if (!optionValues(USER_STATUSES).includes(record.status)) {
      errors.status = 'Status akun wajib dipilih.';
    }

    // Tanggal lahir & jenis kelamin wajib untuk pasien (dipakai menentukan aturan IMT dewasa).
    const isPatient = record.role === 'patient';
    if (isBlank(record.birthDate)) {
      if (isPatient) {
        errors.birthDate = 'Tanggal lahir wajib diisi untuk pasien.';
      }
    } else if (!isValidISODate(record.birthDate)) {
      errors.birthDate = 'Tanggal lahir tidak valid.';
    } else if (isFutureDate(record.birthDate)) {
      errors.birthDate = 'Tanggal lahir tidak boleh melewati hari ini.';
    }

    if (isBlank(record.gender)) {
      if (isPatient) {
        errors.gender = 'Jenis kelamin wajib dipilih untuk pasien.';
      }
    } else if (!optionValues(GENDERS).includes(record.gender)) {
      errors.gender = 'Jenis kelamin tidak valid.';
    }

    if (!isBlank(record.phone) && !isValidPhone(record.phone)) {
      errors.phone = 'Nomor telepon tidak valid (8–20 karakter angka).';
    }
    limitText(errors, record, 'address', 'Alamat', 200);

    if (!isBlank(record.registrationDate) && !isValidISODate(record.registrationDate)) {
      errors.registrationDate = 'Tanggal registrasi tidak valid.';
    }
    return errors;
  },

  anthropometry(record, { users }) {
    const errors = {};
    requirePatient(errors, users, record);
    requirePastOrTodayDate(errors, record, 'date', 'Tanggal pengukuran');

    if (isBlank(record.weight)) {
      errors.weight = 'Berat badan wajib diisi.';
    } else if (!isNumberInRange(record.weight, 2, 300)) {
      errors.weight = 'Berat badan harus berupa angka 2–300 kg.';
    }
    if (isBlank(record.height)) {
      errors.height = 'Tinggi badan wajib diisi.';
    } else if (!isNumberInRange(record.height, 40, 250)) {
      errors.height = 'Tinggi badan harus berupa angka 40–250 cm.';
    }
    limitText(errors, record, 'notes', 'Catatan', 500);
    return errors;
  },

  foodIntake(record, { users }) {
    const errors = {};
    requirePatient(errors, users, record);
    requirePastOrTodayDate(errors, record, 'date', 'Tanggal');
    if (!optionValues(MEAL_TYPES).includes(record.mealType)) {
      errors.mealType = 'Jenis makan wajib dipilih.';
    }
    requireText(errors, record, 'foodName', 'Nama makanan', 120);
    requireText(errors, record, 'portion', 'Porsi', 60);
    limitText(errors, record, 'notes', 'Catatan', 300);
    return errors;
  },

  education(record) {
    const errors = {};
    requireText(errors, record, 'title', 'Judul', 150);
    requireText(errors, record, 'category', 'Kategori', 60);
    if (isBlank(record.content)) {
      errors.content = 'Isi materi wajib diisi.';
    } else if (String(record.content).length < 20) {
      errors.content = 'Isi materi minimal 20 karakter.';
    } else if (String(record.content).length > 10000) {
      errors.content = 'Isi materi maksimal 10.000 karakter.';
    }
    if (!optionValues(PUBLISH_STATUSES).includes(record.publishStatus)) {
      errors.publishStatus = 'Status publikasi wajib dipilih.';
    }
    return errors;
  },

  consultations(record, { users }) {
    const errors = {};
    requirePatient(errors, users, record);

    const nutritionist = findUser(users, record.nutritionistId);
    if (isBlank(record.nutritionistId)) {
      errors.nutritionistId = 'Tenaga gizi wajib dipilih.';
    } else if (!nutritionist || nutritionist.role !== 'nutritionist') {
      errors.nutritionistId = 'Tenaga gizi tidak ditemukan.';
    }

    if (isBlank(record.date)) {
      errors.date = 'Tanggal konseling wajib diisi.';
    } else if (!isValidISODate(record.date)) {
      errors.date = 'Tanggal konseling tidak valid.';
    }
    if (!isBlank(record.time) && !isValidTime(record.time)) {
      errors.time = 'Jam tidak valid (format JJ:MM).';
    }
    requireText(errors, record, 'topic', 'Topik', 150);
    limitText(errors, record, 'notes', 'Catatan', 2000);
    if (!optionValues(CONSULTATION_STATUSES).includes(record.status)) {
      errors.status = 'Status konseling wajib dipilih.';
    }
    return errors;
  },

  activity(record) {
    const errors = {};
    if (!optionValues(ACTIVITY_TYPES).includes(record.type)) {
      errors.type = 'Jenis aktivitas tidak dikenal.';
    }
    requireText(errors, record, 'description', 'Deskripsi', 300);
    return errors;
  }
};

/**
 * Memvalidasi satu record tanpa menyimpannya (dapat dipakai form sebelum simpan).
 * @param {string} collection
 * @param {object} data - data lengkap record
 * @param {{ currentId?: string }} options - ID record yang sedang diedit (untuk cek email unik)
 * @returns {{ valid: boolean, errors: object, record: object }}
 */
export function validateRecord(collection, data, { currentId = null } = {}) {
  assertCollection(collection);
  const record = normalizeRecord(collection, data || {});
  // Data pengguna dibutuhkan untuk cek email unik dan relasi userId.
  const users = collection === 'education' || collection === 'activity' ? [] : getData('users');
  const errors = VALIDATORS[collection](record, { users, currentId: currentId || record.id || null });
  return { valid: Object.keys(errors).length === 0, errors, record };
}

function validationFailure(errors) {
  return {
    ok: false,
    errors,
    message: 'Data belum disimpan. Periksa kembali isian yang ditandai.'
  };
}

/* ------------------------------------------------------------------------- */
/* CRUD                                                                      */
/* ------------------------------------------------------------------------- */

/** Mengambil seluruh record sebuah koleksi (salinan). Tidak pernah melempar error. */
export function getData(collection) {
  assertCollection(collection);
  const { value } = readJSON(STORAGE_KEYS[collection], []);
  return Array.isArray(value) ? value.filter(isPlainRecord) : [];
}

/** Mengganti seluruh isi koleksi. Dipakai untuk operasi massal (misalnya reset). */
export function saveData(collection, records) {
  assertCollection(collection);
  if (!Array.isArray(records)) {
    return { ok: false, message: 'Data yang disimpan harus berupa daftar.' };
  }
  const result = writeJSON(STORAGE_KEYS[collection], records);
  if (!result.ok) {
    return result;
  }
  notifyChange(collection, 'replace');
  return { ok: true, data: records };
}

/** Mengambil satu record berdasarkan ID, atau null. */
export function getRecordById(collection, id) {
  return getData(collection).find((record) => record.id === id) || null;
}

/** Mengambil record yang memenuhi syarat, misalnya findRecords('anthropometry', r => r.userId === id). */
export function findRecords(collection, predicate) {
  const records = getData(collection);
  return typeof predicate === 'function' ? records.filter(predicate) : records;
}

/**
 * Menambah record baru setelah divalidasi.
 * id, createdAt, dan updatedAt dibuat otomatis.
 */
export function addRecord(collection, data) {
  assertCollection(collection);
  const timestamp = nowISO();
  const candidate = {
    ...data,
    id: generateId(ID_PREFIXES[collection]),
    createdAt: timestamp,
    updatedAt: timestamp
  };
  const { valid, errors, record } = validateRecord(collection, candidate, { currentId: candidate.id });
  if (!valid) {
    return validationFailure(errors);
  }

  const records = getData(collection);
  records.push(record);
  const result = writeJSON(STORAGE_KEYS[collection], records);
  if (!result.ok) {
    return result;
  }
  notifyChange(collection, 'create', record.id);
  return { ok: true, data: record, message: 'Data berhasil ditambahkan.' };
}

/**
 * Memperbarui record. id dan createdAt tidak dapat diubah.
 * @param {string} collection
 * @param {string} id
 * @param {object} changes - field yang diubah saja
 */
export function updateRecord(collection, id, changes) {
  assertCollection(collection);
  const records = getData(collection);
  const index = records.findIndex((record) => record.id === id);
  if (index === -1) {
    return { ok: false, message: 'Data tidak ditemukan. Mungkin sudah dihapus atau direset.' };
  }

  const { id: ignoredId, createdAt: ignoredCreatedAt, ...allowedChanges } = changes || {};
  const candidate = {
    ...records[index],
    ...allowedChanges,
    id: records[index].id,
    createdAt: records[index].createdAt,
    updatedAt: nowISO()
  };
  const { valid, errors, record } = validateRecord(collection, candidate, { currentId: id });
  if (!valid) {
    return validationFailure(errors);
  }

  records[index] = record;
  const result = writeJSON(STORAGE_KEYS[collection], records);
  if (!result.ok) {
    return result;
  }
  notifyChange(collection, 'update', id);
  return { ok: true, data: record, message: 'Data berhasil diperbarui.' };
}

/**
 * Menghapus record. Akun pengguna TIDAK dapat dihapus agar data terkait
 * (antropometri, asupan, konseling) tetap utuh; gunakan status "Nonaktif".
 */
export function deleteRecord(collection, id) {
  assertCollection(collection);
  if (collection === 'users') {
    return {
      ok: false,
      message: 'Akun pengguna tidak dihapus agar riwayat datanya tetap utuh. Gunakan fitur nonaktifkan akun.'
    };
  }
  const records = getData(collection);
  const target = records.find((record) => record.id === id);
  if (!target) {
    return { ok: false, message: 'Data tidak ditemukan. Mungkin sudah dihapus sebelumnya.' };
  }
  const result = writeJSON(STORAGE_KEYS[collection], records.filter((record) => record.id !== id));
  if (!result.ok) {
    return result;
  }
  notifyChange(collection, 'delete', id);
  return { ok: true, data: target, message: 'Data berhasil dihapus.' };
}

/* ------------------------------------------------------------------------- */
/* Aktivitas                                                                 */
/* ------------------------------------------------------------------------- */

/**
 * Mencatat aktivitas penting (login, tambah data, reset, dll.).
 * @param {{ actor?: object, type: string, action: string, description: string, targetUserId?: string }} entry
 *   actor dapat berupa sesi ({ userId, name, role }) atau record pengguna ({ id, name, role }).
 */
export function logActivity({ actor = null, type, action = '', description, targetUserId = null }) {
  const record = {
    id: generateId(ID_PREFIXES.activity),
    actorId: actor ? (actor.userId || actor.id || null) : null,
    actorName: actor ? (actor.name || '-') : 'Sistem',
    actorRole: actor ? (actor.role || '') : '',
    type,
    action,
    description,
    targetUserId,
    createdAt: nowISO()
  };
  const { valid, errors } = validateRecord('activity', record);
  if (!valid) {
    console.warn('[SIPAGI] Aktivitas tidak dicatat:', errors);
    return { ok: false, errors, message: 'Aktivitas tidak valid.' };
  }
  // Simpan yang terbaru saja agar penyimpanan tidak penuh.
  const records = [...getData('activity'), record].slice(-MAX_ACTIVITY_RECORDS);
  const result = writeJSON(STORAGE_KEYS.activity, records);
  if (!result.ok) {
    return result;
  }
  notifyChange('activity', 'create', record.id);
  return { ok: true, data: record };
}

/* ------------------------------------------------------------------------- */
/* Sesi login & preferensi (dipakai auth.js dan halaman Pengaturan)          */
/* ------------------------------------------------------------------------- */

export function getSessionData() {
  const { value, corrupted } = readJSON(STORAGE_KEYS.session, null);
  if (corrupted || !value || typeof value !== 'object' || typeof value.userId !== 'string') {
    if (corrupted) {
      rawRemove(STORAGE_KEYS.session);
    }
    return null;
  }
  return value;
}

export function saveSessionData(session) {
  return writeJSON(STORAGE_KEYS.session, session);
}

export function clearSessionData() {
  rawRemove(STORAGE_KEYS.session);
}

export function getPreferences() {
  const { value } = readJSON(STORAGE_KEYS.preferences, {});
  const stored = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return { ...DEFAULT_PREFERENCES, ...stored };
}

export function savePreferences(changes) {
  const preferences = { ...getPreferences(), ...(changes || {}) };
  const result = writeJSON(STORAGE_KEYS.preferences, preferences);
  if (result.ok) {
    notifyChange('preferences', 'update');
  }
  return result.ok ? { ok: true, data: preferences, message: 'Preferensi disimpan.' } : result;
}

/* ------------------------------------------------------------------------- */
/* Inisialisasi, migrasi, reset                                              */
/* ------------------------------------------------------------------------- */

/**
 * Mengganti nama bawaan akun staf yang tersimpan (beserta nama pelaku di catatan aktivitas).
 * Hanya mengganti jika nama masih nama bawaan lama, sehingga nama yang sudah
 * diubah sendiri oleh administrator tidak disentuh.
 * @param {Object<string, { from: string, to: string, changes?: object }>} renameMap - ID pengguna → perubahan nama
 */
function applyStaffNameChanges(renameMap) {
  const users = readJSON(STORAGE_KEYS.users, null).value;
  if (Array.isArray(users)) {
    const updatedUsers = users.map((user) => {
      const rename = user && renameMap[user.id];
      return rename && user.name === rename.from
        ? { ...user, ...(rename.changes || {}), name: rename.to, updatedAt: nowISO() }
        : user;
    });
    writeJSON(STORAGE_KEYS.users, updatedUsers);
  }

  const activity = readJSON(STORAGE_KEYS.activity, null).value;
  if (Array.isArray(activity)) {
    const updatedActivity = activity.map((item) => {
      const rename = item && renameMap[item.actorId];
      return rename && item.actorName === rename.from ? { ...item, actorName: rename.to } : item;
    });
    writeJSON(STORAGE_KEYS.activity, updatedActivity);
  }
}

/**
 * Migrasi skema. Kunci = versi asal; setiap fungsi menaikkan data satu versi.
 * - 0 → 1: data lama tanpa catatan versi; strukturnya sama dengan versi 1.
 * - 1 → 2: nama bawaan Administrator dan Tenaga Gizi diperbarui.
 * - 2 → 3: nama bawaan Administrator diperbarui.
 * Migrasi berjalan berurutan, sehingga data versi 1 langsung mendapat nama terbaru.
 */
const MIGRATIONS = {
  0: () => {},
  1: () => applyStaffNameChanges(STAFF_NAME_CHANGES[1]),
  2: () => applyStaffNameChanges(STAFF_NAME_CHANGES[2])
};

function runMigrations(fromVersion) {
  for (let version = fromVersion; version < SCHEMA_VERSION; version += 1) {
    const migrate = MIGRATIONS[version];
    if (typeof migrate === 'function') {
      migrate();
    }
  }
}

function writeSeed(collections, seed) {
  const failures = [];
  collections.forEach((collection) => {
    const result = writeJSON(STORAGE_KEYS[collection], deepCopy(seed[collection]));
    if (!result.ok) {
      failures.push(result.message);
    }
  });
  return failures;
}

/**
 * Menyiapkan data saat aplikasi dibuka.
 * - Kunjungan pertama: mengisi seluruh data demo.
 * - Kunjungan berikutnya: TIDAK menimpa data; hanya migrasi dan perbaikan data rusak.
 *
 * @returns {{ ok: boolean, message: string, firstLaunch: boolean, repaired: string[] }}
 *   ok = false berarti ada hal yang perlu diketahui pengguna (ditampilkan app.js sebagai banner).
 */
export function initializeDemoData() {
  const messages = [];
  const repaired = [];
  let firstLaunch = false;

  if (storageMode === 'memory') {
    messages.push('Browser tidak mengizinkan localStorage (misalnya mode privat atau penyimpanan diblokir). Aplikasi tetap bisa dicoba, tetapi data hanya bertahan selama halaman ini terbuka.');
  }

  const versionRaw = rawGet(STORAGE_KEYS.schemaVersion);
  const hasExistingData = COLLECTIONS.some((collection) => rawGet(STORAGE_KEYS[collection]) !== null);

  if (versionRaw === null && !hasExistingData) {
    // Kunjungan pertama.
    firstLaunch = true;
    const failures = writeSeed(COLLECTIONS, createSeedData(new Date()));
    rawSet(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
    if (failures.length) {
      messages.push(failures[0]);
    }
    return { ok: messages.length === 0, message: messages.join(' '), firstLaunch, repaired };
  }

  // Migrasi jika versi data lebih lama dari versi aplikasi.
  const storedVersion = Number.parseInt(versionRaw, 10);
  const version = Number.isFinite(storedVersion) ? storedVersion : 0;
  if (version < SCHEMA_VERSION) {
    try {
      runMigrations(version);
    } catch (error) {
      console.error('[SIPAGI] Migrasi data gagal:', error);
      messages.push('Pembaruan struktur data gagal. Jika aplikasi tidak berjalan normal, lakukan reset data demo di halaman Pengaturan.');
    }
    rawSet(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
  }

  // Pemeriksaan integritas tiap koleksi.
  let seed = null;
  COLLECTIONS.forEach((collection) => {
    const key = STORAGE_KEYS[collection];
    const { value, missing, corrupted, raw } = readJSON(key, null);

    if (missing || corrupted || !Array.isArray(value)) {
      if (corrupted || (!missing && !Array.isArray(value))) {
        // Simpan salinan data rusak untuk diperiksa bila diperlukan.
        rawSet(`${key}_backup`, raw === null ? '' : String(raw));
      }
      seed = seed || createSeedData(new Date());
      writeSeed([collection], seed);
      repaired.push(COLLECTION_LABELS[collection]);
      return;
    }

    const cleaned = value.filter(isPlainRecord);
    if (cleaned.length !== value.length) {
      writeJSON(key, cleaned);
      repaired.push(COLLECTION_LABELS[collection]);
    }
  });

  // Sesi yang rusak dibersihkan oleh getSessionData().
  getSessionData();

  if (repaired.length) {
    messages.push(`Sebagian data lokal (${repaired.join(', ')}) hilang atau rusak, lalu dipulihkan dari data demo awal.`);
  }
  return { ok: messages.length === 0, message: messages.join(' '), firstLaunch, repaired };
}

/**
 * Mengembalikan seluruh data ke data demo awal.
 * Sesi login tidak dihapus; auth.js akan memeriksa ulang apakah akunnya masih ada.
 * Preferensi tampilan tetap dipertahankan.
 */
export function resetDemoData({ actor = null } = {}) {
  const seed = createSeedData(new Date());
  const failures = writeSeed(COLLECTIONS, seed);
  rawSet(STORAGE_KEYS.schemaVersion, String(SCHEMA_VERSION));
  COLLECTIONS.forEach((collection) => rawRemove(`${STORAGE_KEYS[collection]}_backup`));

  if (failures.length) {
    return { ok: false, message: failures[0] };
  }

  logActivity({
    actor,
    type: 'system',
    action: 'reset',
    description: 'Mereset seluruh data ke data demo awal'
  });
  notifyChange('all', 'reset');
  return { ok: true, message: 'Data demo berhasil dikembalikan ke kondisi awal.' };
}

/**
 * Menyiapkan data untuk diekspor (JSON).
 * Password demo TIDAK disertakan kecuali includePasswords = true.
 * @param {{ collections?: string[], includePasswords?: boolean }} options
 */
export function exportData({ collections = COLLECTIONS, includePasswords = false } = {}) {
  const data = {};
  collections.filter((collection) => COLLECTIONS.includes(collection)).forEach((collection) => {
    let records = getData(collection);
    if (collection === 'users' && !includePasswords) {
      records = records.map(({ passwordDemo, ...user }) => user);
    }
    data[collection] = records;
  });
  return {
    application: 'SIPAGI — Sistem Informasi Pemantauan Status Gizi dan Konseling Gizi',
    note: 'Data dummy prototipe akademik. Bukan rekam medis.',
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowISO(),
    adultAgeThreshold: ADULT_AGE,
    data
  };
}
