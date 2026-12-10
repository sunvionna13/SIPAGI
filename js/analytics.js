/**
 * SIPAGI — analytics.js
 * ---------------------------------------------------------------------------
 * Perhitungan bersama yang dipakai Dashboard, Status Gizi, Riwayat, dan Laporan.
 * Semua angka dihitung ulang dari storage.js setiap kali dipanggil, sehingga
 * dashboard dan laporan selalu memakai sumber data yang sama (TC-16).
 *
 * Aturan status gizi:
 * - Kategori IMT dewasa hanya untuk usia ≥ 18 tahun pada tanggal pengukuran.
 * - Pasien tanpa data antropometri TIDAK diberi kategori.
 * - Perhitungan adalah skrining sederhana, bukan diagnosis klinis.
 */

import { getData } from './storage.js';
import {
  BMI_CATEGORIES,
  assessNutritionStatus,
  sortByDateDesc,
  toLocalISODate,
  todayISO
} from './utils.js';

/* ------------------------------------------------------------------------- */
/* Pengguna                                                                  */
/* ------------------------------------------------------------------------- */

/** Peta ID pengguna → record pengguna. */
export function getUserMap() {
  return new Map(getData('users').map((user) => [user.id, user]));
}

/** Nama pengguna berdasarkan ID; aman jika relasi tidak valid. */
export function getUserName(userId, userMap = getUserMap()) {
  const user = userMap.get(userId);
  return user ? user.name : 'Pengguna tidak ditemukan';
}

/** Daftar pasien, diurutkan berdasarkan nama. */
export function getPatients({ includeInactive = true } = {}) {
  return getData('users')
    .filter((user) => user.role === 'patient' && (includeInactive || user.status === 'active'))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

/* ------------------------------------------------------------------------- */
/* Antropometri & status gizi                                                */
/* ------------------------------------------------------------------------- */

/**
 * Pengukuran (opsional untuk satu pasien dan rentang tanggal "YYYY-MM-DD"), terbaru lebih dulu.
 * @param {{ userId?: string|null, from?: string, to?: string }} options
 */
export function getMeasurements({ userId = null, from = '', to = '' } = {}) {
  const records = getData('anthropometry').filter((record) => (!userId || record.userId === userId)
    && (!from || record.date >= from)
    && (!to || record.date <= to));
  return sortByDateDesc(records, 'date', 'createdAt');
}

/** Menilai satu pengukuran berdasarkan data pasiennya. */
export function assessMeasurement(measurement, user) {
  return assessNutritionStatus({
    birthDate: user ? user.birthDate : '',
    weight: measurement.weight,
    height: measurement.height,
    date: measurement.date
  });
}

/**
 * Riwayat status gizi satu pasien (terbaru lebih dulu), lengkap dengan
 * perubahan IMT dibanding pengukuran sebelumnya.
 * @returns {{ measurement: object, assessment: object, bmiChange: number|null }[]}
 */
export function getNutritionHistory(userId, userMap = getUserMap()) {
  const user = userMap.get(userId) || null;
  const measurements = getMeasurements({ userId });
  return measurements.map((measurement, index) => {
    const assessment = assessMeasurement(measurement, user);
    const previous = measurements[index + 1];
    const previousBmi = previous ? assessMeasurement(previous, user).bmi : null;
    const bmiChange = assessment.bmi !== null && previousBmi !== null
      ? Math.round((assessment.bmi - previousBmi) * 100) / 100
      : null;
    return { measurement, assessment, bmiChange };
  });
}

/** Label dan warna badge untuk status ringkasan pasien. */
export const SUMMARY_STATUS = Object.freeze({
  minor: { key: 'minor', label: 'Perlu IMT/U (usia < 18)', variant: 'info' },
  'unknown-age': { key: 'unknown-age', label: 'Usia tidak diketahui', variant: 'neutral' },
  'no-data': { key: 'no-data', label: 'Belum diukur', variant: 'neutral' },
  invalid: { key: 'invalid', label: 'Data tidak valid', variant: 'neutral' }
});

/**
 * Ringkasan status gizi terakhir setiap pasien.
 * Jika from/to diisi, "terakhir" berarti pengukuran terakhir di dalam rentang tersebut
 * (dipakai halaman Laporan); tanpa from/to hasilnya sama dengan Dashboard.
 * @param {{ includeInactive?: boolean, patientIds?: string[]|null, from?: string, to?: string }} options
 * @returns {{ user: object, latest: object|null, assessment: object|null,
 *             measurementCount: number, statusKey: string, badge: { label: string, variant: string } }[]}
 */
export function getPatientSummaries({ includeInactive = true, patientIds = null, from = '', to = '' } = {}) {
  const byUser = new Map();
  getMeasurements({ from, to }).forEach((measurement) => {
    if (!byUser.has(measurement.userId)) {
      byUser.set(measurement.userId, []);
    }
    byUser.get(measurement.userId).push(measurement);
  });

  return getPatients({ includeInactive })
    .filter((user) => !patientIds || patientIds.includes(user.id))
    .map((user) => {
      const measurements = byUser.get(user.id) || [];
      const latest = measurements[0] || null;
      if (!latest) {
        return {
          user,
          latest: null,
          assessment: null,
          measurementCount: 0,
          statusKey: 'no-data',
          badge: SUMMARY_STATUS['no-data']
        };
      }
      const assessment = assessMeasurement(latest, user);
      const statusKey = assessment.status === 'classified' && assessment.category
        ? assessment.category.key
        : assessment.status;
      const badge = assessment.status === 'classified' && assessment.category
        ? { label: assessment.category.label, variant: assessment.category.variant }
        : (SUMMARY_STATUS[assessment.status] || SUMMARY_STATUS.invalid);
      return { user, latest, assessment, measurementCount: measurements.length, statusKey, badge };
    });
}

/**
 * Distribusi kategori IMT dewasa dari ringkasan pasien.
 * Pasien remaja, tanpa tanggal lahir, atau tanpa pengukuran dihitung terpisah.
 */
export function getBMIDistribution(summaries = getPatientSummaries()) {
  const categories = BMI_CATEGORIES.map((category) => ({
    ...category,
    count: summaries.filter((summary) => summary.statusKey === category.key).length
  }));
  return {
    categories,
    classifiedTotal: categories.reduce((total, category) => total + category.count, 0),
    minor: summaries.filter((summary) => summary.statusKey === 'minor').length,
    unknownAge: summaries.filter((summary) => summary.statusKey === 'unknown-age').length,
    noData: summaries.filter((summary) => summary.statusKey === 'no-data').length,
    totalPatients: summaries.length
  };
}

/* ------------------------------------------------------------------------- */
/* Tren bulanan                                                              */
/* ------------------------------------------------------------------------- */

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/**
 * Jumlah record per bulan untuk N bulan terakhir (termasuk bulan ini).
 * @param {object[]} records
 * @param {{ field?: string, months?: number, referenceDate?: Date }} options
 * @returns {{ key: string, label: string, count: number }[]}
 */
export function getMonthlyCounts(records, { field = 'date', months = 6, referenceDate = new Date() } = {}) {
  const buckets = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
    const key = toLocalISODate(date).slice(0, 7);
    buckets.push({ key, label: `${MONTH_LABELS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`, count: 0 });
  }
  const index = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  (records || []).forEach((record) => {
    const value = String(record[field] || '');
    // Cap waktu ISO diubah ke tanggal lokal; tanggal "YYYY-MM-DD" dipakai apa adanya.
    const dateKey = value.length > 10 ? toLocalISODate(new Date(value)) : value;
    const bucket = index.get(dateKey.slice(0, 7));
    if (bucket) {
      bucket.count += 1;
    }
  });
  return buckets;
}

/* ------------------------------------------------------------------------- */
/* Konseling, asupan, aktivitas                                              */
/* ------------------------------------------------------------------------- */

/** Jadwal konseling berstatus Terjadwal mulai hari ini, terdekat lebih dulu. */
export function getUpcomingConsultations({ userId = null, limit = 5 } = {}) {
  const today = todayISO();
  return getData('consultations')
    .filter((item) => item.status === 'scheduled' && item.date >= today && (!userId || item.userId === userId))
    .sort((a, b) => `${a.date} ${a.time || ''}`.localeCompare(`${b.date} ${b.time || ''}`))
    .slice(0, limit);
}

/** Jumlah konseling per status. */
export function getConsultationCounts({ userId = null } = {}) {
  const records = getData('consultations').filter((item) => !userId || item.userId === userId);
  return {
    total: records.length,
    scheduled: records.filter((item) => item.status === 'scheduled').length,
    completed: records.filter((item) => item.status === 'completed').length,
    cancelled: records.filter((item) => item.status === 'cancelled').length
  };
}

/** Catatan asupan (opsional untuk satu pasien dan rentang tanggal), terbaru lebih dulu. */
export function getFoodIntake({ userId = null, from = '', to = '' } = {}) {
  const records = getData('foodIntake').filter((item) => (!userId || item.userId === userId)
    && (!from || item.date >= from)
    && (!to || item.date <= to));
  return sortByDateDesc(records, 'date', 'createdAt');
}

/**
 * Aktivitas terbaru.
 * @param {{ limit?: number, types?: string[]|null, userId?: string|null }} options
 *   userId → aktivitas yang dilakukan ATAU menyangkut pengguna tersebut.
 */
export function getRecentActivity({ limit = 8, types = null, userId = null } = {}) {
  return getData('activity')
    .filter((item) => (!types || types.includes(item.type))
      && (!userId || item.actorId === userId || item.targetUserId === userId))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, limit);
}
