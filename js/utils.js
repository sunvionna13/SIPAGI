/**
 * SIPAGI — utils.js
 * ---------------------------------------------------------------------------
 * Fungsi bantu umum yang dipakai bersama oleh semua modul:
 * - teks & HTML aman (escapeHtml, getInitials)
 * - tanggal lokal (todayISO, formatDate, calculateAge) — TIDAK memakai toISOString()
 *   untuk tanggal, agar tanggal tidak mundur sehari di zona WITA/WIT
 * - angka (toNumber menerima koma desimal "65,5", formatNumber)
 * - Indeks Massa Tubuh (IMT) dewasa dan penilaian usia ≥ 18 tahun
 * - validasi sederhana, pengurutan, pagination
 * - ekspor CSV dan unduh file
 *
 * File ini tidak menyentuh localStorage dan tidak bergantung pada modul lain.
 */

/* ------------------------------------------------------------------------- */
/* Teks                                                                      */
/* ------------------------------------------------------------------------- */

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
};

/** Mengamankan teks sebelum disisipkan ke HTML (mencegah tag ikut dijalankan). */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

/** Inisial nama, misalnya "Andi Pratama" → "AP". */
export function getInitials(name) {
  const initials = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');
  return initials || '?';
}

/** Mengecek apakah nilai kosong (null, undefined, atau teks berisi spasi saja). */
export function isBlank(value) {
  return value === null || value === undefined || String(value).trim() === '';
}

/** Memotong teks panjang untuk ringkasan. */
export function truncateText(value, maxLength = 120) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text;
}

/* ------------------------------------------------------------------------- */
/* Tanggal (selalu waktu lokal perangkat)                                    */
/* ------------------------------------------------------------------------- */

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(number) {
  return String(number).padStart(2, '0');
}

/** Mengubah objek Date menjadi "YYYY-MM-DD" menurut waktu lokal. */
export function toLocalISODate(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    return '';
  }
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

/** Tanggal hari ini "YYYY-MM-DD" (waktu lokal). */
export function todayISO() {
  return toLocalISODate(new Date());
}

/** Cap waktu lengkap untuk createdAt/updatedAt (format ISO standar). */
export function nowISO() {
  return new Date().toISOString();
}

/** Membaca "YYYY-MM-DD" sebagai tanggal lokal (pukul 00.00). Mengembalikan null jika tidak valid. */
export function parseISODate(value) {
  const match = ISO_DATE_PATTERN.exec(String(value || '').trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  // Menolak tanggal seperti 2026-02-31 yang otomatis bergeser.
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date;
}

/** Mengecek format "YYYY-MM-DD" dan keberadaan tanggalnya. */
export function isValidISODate(value) {
  return parseISODate(value) !== null;
}

/** Mengecek apakah tanggal "YYYY-MM-DD" berada setelah hari ini. */
export function isFutureDate(value) {
  const date = parseISODate(value);
  return Boolean(date) && toLocalISODate(date) > todayISO();
}

/** Menambah/mengurangi hari dari sebuah tanggal, hasilnya "YYYY-MM-DD". */
export function addDays(value, days) {
  const base = value instanceof Date ? new Date(value.getTime()) : parseISODate(value) || new Date();
  base.setDate(base.getDate() + Number(days || 0));
  return toLocalISODate(base);
}

/** Mengubah nilai tanggal (teks "YYYY-MM-DD", cap waktu ISO, atau Date) menjadi Date. */
function toDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (isBlank(value)) {
    return null;
  }
  const localDate = parseISODate(value);
  if (localDate) {
    return localDate;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Format tanggal Indonesia, misalnya "10 Des 2026". */
export function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const date = toDate(value);
  if (!date) {
    return '-';
  }
  try {
    return new Intl.DateTimeFormat('id-ID', options).format(date);
  } catch (error) {
    return toLocalISODate(date);
  }
}

/** Format tanggal panjang, misalnya "Kamis, 10 Desember 2026". */
export function formatLongDate(value) {
  return formatDate(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/** Format tanggal dan jam, misalnya "10 Des 2026, 14.30". */
export function formatDateTime(value) {
  const date = toDate(value);
  if (!date) {
    return '-';
  }
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  } catch (error) {
    return `${toLocalISODate(date)} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
}

/** Waktu relatif sederhana, misalnya "5 menit lalu", "2 hari lalu". */
export function formatRelativeTime(value) {
  const date = toDate(value);
  if (!date) {
    return '-';
  }
  const diffSeconds = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 0) {
    return formatDateTime(date);
  }
  if (diffSeconds < 60) {
    return 'baru saja';
  }
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} menit lalu`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} jam lalu`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays} hari lalu`;
  }
  return formatDate(date);
}

/** Mengecek format jam "HH:MM" (24 jam). */
export function isValidTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

/**
 * Menghitung usia dalam tahun penuh pada tanggal acuan.
 * @param {string} birthDate - "YYYY-MM-DD"
 * @param {string|Date} referenceDate - tanggal acuan, default hari ini
 * @returns {number|null}
 */
export function calculateAge(birthDate, referenceDate = new Date()) {
  const birth = parseISODate(birthDate);
  const reference = toDate(referenceDate);
  if (!birth || !reference || birth > reference) {
    return null;
  }
  let age = reference.getFullYear() - birth.getFullYear();
  const beforeBirthday = reference.getMonth() < birth.getMonth()
    || (reference.getMonth() === birth.getMonth() && reference.getDate() < birth.getDate());
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
}

/* ------------------------------------------------------------------------- */
/* Angka                                                                     */
/* ------------------------------------------------------------------------- */

/**
 * Mengubah input menjadi angka. Menerima koma desimal ("65,5" → 65.5).
 * Mengembalikan NaN jika bukan angka.
 */
export function toNumber(value) {
  if (typeof value === 'number') {
    return value;
  }
  const text = String(value ?? '').trim().replace(/\s/g, '');
  if (text === '') {
    return Number.NaN;
  }
  // Format "1.234,5" (ribuan titik, desimal koma) atau "65,5".
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : Number.NaN;
}

/** Format angka gaya Indonesia, misalnya 22.32 → "22,32". */
export function formatNumber(value, decimals = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    return '-';
  }
  return number.toLocaleString('id-ID', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

/** Membulatkan ke sejumlah angka desimal. */
export function roundTo(value, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

/* ------------------------------------------------------------------------- */
/* Indeks Massa Tubuh (IMT) — skrining sederhana, bukan diagnosis klinis     */
/* ------------------------------------------------------------------------- */

/** Usia minimal penerapan klasifikasi IMT dewasa (keputusan proyek). */
export const ADULT_AGE = 18;

/**
 * Kategori IMT dewasa sesuai spesifikasi proyek (klasifikasi WHO).
 * color dipakai grafik: oranye, hijau, kuning, merah (mudah dibedakan satu sama lain).
 */
export const BMI_CATEGORIES = Object.freeze([
  { key: 'underweight', label: 'Berat badan kurang', range: '< 18,5', min: -Infinity, max: 18.5, variant: 'warning', color: '#F97316' },
  { key: 'normal', label: 'Normal', range: '18,5 – < 25', min: 18.5, max: 25, variant: 'success', color: '#17784F' },
  { key: 'overweight', label: 'Berat badan berlebih', range: '25 – < 30', min: 25, max: 30, variant: 'warning', color: '#EAB308' },
  { key: 'obese', label: 'Obesitas', range: '≥ 30', min: 30, max: Infinity, variant: 'danger', color: '#B42318' }
]);

/**
 * IMT = berat (kg) / (tinggi (m))². Hasil dibulatkan 2 angka desimal.
 * @returns {number|null}
 */
export function calculateBMI(weightKg, heightCm) {
  const weight = toNumber(weightKg);
  const height = toNumber(heightCm);
  if (!Number.isFinite(weight) || !Number.isFinite(height) || weight <= 0 || height <= 0) {
    return null;
  }
  const heightMeters = height / 100;
  return roundTo(weight / (heightMeters * heightMeters), 2);
}

/** Klasifikasi IMT dewasa. Batas bawah inklusif: 18,5 → Normal; 25 → Berlebih; 30 → Obesitas. */
export function classifyAdultBMI(bmi) {
  const value = Number(bmi);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  return BMI_CATEGORIES.find((category) => value >= category.min && value < category.max) || null;
}

/** Mengambil definisi kategori berdasarkan key, misalnya 'normal'. */
export function getBMICategory(key) {
  return BMI_CATEGORIES.find((category) => category.key === key) || null;
}

/**
 * Menilai status gizi satu pengukuran.
 * Kategori IMT dewasa HANYA diberikan jika usia pada tanggal pengukuran ≥ 18 tahun.
 *
 * @param {{ birthDate: string, weight: number, height: number, date: string }} input
 * @returns {{
 *   bmi: number|null, age: number|null, isAdult: boolean,
 *   category: object|null,
 *   status: 'classified'|'minor'|'unknown-age'|'invalid',
 *   message: string
 * }}
 */
export function assessNutritionStatus({ birthDate, weight, height, date }) {
  const bmi = calculateBMI(weight, height);
  const age = calculateAge(birthDate, date || new Date());

  if (bmi === null) {
    return {
      bmi: null,
      age,
      isAdult: false,
      category: null,
      status: 'invalid',
      message: 'Data berat atau tinggi badan tidak valid.'
    };
  }

  if (age === null) {
    return {
      bmi,
      age: null,
      isAdult: false,
      category: null,
      status: 'unknown-age',
      message: 'Tanggal lahir belum tercatat, sehingga kategori IMT dewasa tidak dapat ditentukan.'
    };
  }

  if (age < ADULT_AGE) {
    return {
      bmi,
      age,
      isAdult: false,
      category: null,
      status: 'minor',
      message: `Usia ${age} tahun. Penilaian status gizi anak dan remaja memerlukan IMT menurut umur (IMT/U), bukan kategori IMT dewasa.`
    };
  }

  const category = classifyAdultBMI(bmi);
  return {
    bmi,
    age,
    isAdult: true,
    category,
    status: 'classified',
    message: category ? `IMT ${formatNumber(bmi, 2)} — ${category.label}` : 'Kategori tidak dapat ditentukan.'
  };
}

/* ------------------------------------------------------------------------- */
/* Validasi                                                                  */
/* ------------------------------------------------------------------------- */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value) {
  return EMAIL_PATTERN.test(String(value || '').trim());
}

/** Nomor telepon: angka, spasi, tanda hubung, tanda kurung, dan + di depan; 8–20 karakter. */
export function isValidPhone(value) {
  const text = String(value || '').trim();
  return /^\+?[\d\s\-()]{8,20}$/.test(text) && /\d{6,}/.test(text.replace(/\D/g, ''));
}

/** Mengecek angka dalam rentang (inklusif). */
export function isNumberInRange(value, min, max) {
  const number = toNumber(value);
  return Number.isFinite(number) && number >= min && number <= max;
}

/* ------------------------------------------------------------------------- */
/* Koleksi data                                                              */
/* ------------------------------------------------------------------------- */

/** Mengurutkan record dari tanggal terbaru. Field cadangan dipakai jika tanggal sama. */
export function sortByDateDesc(records, field = 'date', fallbackField = 'createdAt') {
  return [...(records || [])].sort((a, b) => {
    const primary = String(b?.[field] ?? '').localeCompare(String(a?.[field] ?? ''));
    if (primary !== 0) {
      return primary;
    }
    return String(b?.[fallbackField] ?? '').localeCompare(String(a?.[fallbackField] ?? ''));
  });
}

/** Membagi daftar menjadi halaman. */
export function paginate(items, page = 1, perPage = 10) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Number(perPage) || 10);
  const totalPages = Math.max(1, Math.ceil(list.length / size));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (currentPage - 1) * size;
  return {
    items: list.slice(start, start + size),
    page: currentPage,
    perPage: size,
    total: list.length,
    totalPages,
    from: list.length ? start + 1 : 0,
    to: Math.min(start + size, list.length)
  };
}

/** Menunda eksekusi fungsi (misalnya pencarian saat mengetik). */
export function debounce(callback, wait = 250) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => callback(...args), wait);
  };
}

/* ------------------------------------------------------------------------- */
/* Ekspor file                                                               */
/* ------------------------------------------------------------------------- */

/**
 * Membuat teks CSV.
 * Default pemisah titik koma (;) agar langsung rapi saat dibuka di Excel
 * dengan pengaturan wilayah Indonesia. Diawali BOM UTF-8 agar huruf terbaca benar.
 *
 * @param {object[]} rows
 * @param {{ key: string, label: string, format?: Function }[]} columns
 */
export function toCSV(rows, columns, { delimiter = ';', includeBOM = true } = {}) {
  const escapeCell = (value) => {
    const text = String(value ?? '');
    return /["\n\r;,]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const header = columns.map((column) => escapeCell(column.label)).join(delimiter);
  const lines = (rows || []).map((row) => columns
    .map((column) => escapeCell(typeof column.format === 'function' ? column.format(row) : row[column.key]))
    .join(delimiter));
  return `${includeBOM ? '﻿' : ''}${[header, ...lines].join('\r\n')}`;
}

/** Mengunduh teks sebagai file di browser. */
export function downloadFile(filename, content, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Cap waktu untuk nama file, misalnya "20261210-1430". */
export function fileTimestamp(date = new Date()) {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}-${pad2(date.getHours())}${pad2(date.getMinutes())}`;
}
