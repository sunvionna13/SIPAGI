/**
 * SIPAGI — data.js
 * ---------------------------------------------------------------------------
 * Struktur data (daftar pilihan & label) dan DATA DEMO AWAL aplikasi.
 *
 * - Semua nama, email, telepon, dan alamat adalah FIKTIF.
 * - Tanggal dibuat relatif terhadap tanggal data pertama kali disiapkan
 *   (atau saat reset), sehingga jadwal konseling "Terjadwal" selalu berada
 *   di masa depan dan usia pasien remaja selalu < 18 tahun.
 * - File ini hanya menyediakan data. Penyimpanan dilakukan oleh storage.js.
 *
 * Peran: 'admin' (Administrator), 'nutritionist' (Tenaga Gizi), 'patient' (Pasien).
 */

import { addDays, toLocalISODate } from './utils.js';

/* ------------------------------------------------------------------------- */
/* Pilihan & label                                                           */
/* ------------------------------------------------------------------------- */

export const GENDERS = Object.freeze([
  { value: 'male', label: 'Laki-laki' },
  { value: 'female', label: 'Perempuan' }
]);

export const USER_STATUSES = Object.freeze([
  { value: 'active', label: 'Aktif', variant: 'success' },
  { value: 'inactive', label: 'Nonaktif', variant: 'neutral' }
]);

export const MEAL_TYPES = Object.freeze([
  { value: 'breakfast', label: 'Sarapan' },
  { value: 'lunch', label: 'Makan siang' },
  { value: 'dinner', label: 'Makan malam' },
  { value: 'snack', label: 'Selingan' }
]);

export const EDUCATION_CATEGORIES = Object.freeze([
  'Status Gizi',
  'Pola Makan',
  'Gaya Hidup',
  'Keamanan Pangan',
  'Gizi Remaja'
]);

export const PUBLISH_STATUSES = Object.freeze([
  { value: 'published', label: 'Dipublikasikan', variant: 'success' },
  { value: 'draft', label: 'Disembunyikan', variant: 'neutral' }
]);

export const CONSULTATION_STATUSES = Object.freeze([
  { value: 'scheduled', label: 'Terjadwal', variant: 'info' },
  { value: 'completed', label: 'Selesai', variant: 'success' },
  { value: 'cancelled', label: 'Dibatalkan', variant: 'neutral' }
]);

export const ACTIVITY_TYPES = Object.freeze([
  { value: 'auth', label: 'Login/Logout', icon: 'log-in' },
  { value: 'user', label: 'Data pengguna', icon: 'users' },
  { value: 'anthropometry', label: 'Antropometri', icon: 'ruler' },
  { value: 'food', label: 'Asupan makanan', icon: 'utensils' },
  { value: 'education', label: 'Edukasi gizi', icon: 'book-open' },
  { value: 'consultation', label: 'Konseling', icon: 'messages-square' },
  { value: 'system', label: 'Sistem', icon: 'settings' }
]);

/** Mengambil label dari daftar pilihan, misalnya getOptionLabel(MEAL_TYPES, 'lunch') → "Makan siang". */
export function getOptionLabel(options, value, fallback = '-') {
  const found = options.find((option) => option.value === value);
  return found ? found.label : fallback;
}

/* ------------------------------------------------------------------------- */
/* ID tetap untuk data demo (memudahkan relasi dan reset)                    */
/* ------------------------------------------------------------------------- */

/**
 * Riwayat perubahan nama bawaan akun staf, per versi skema data.
 * Dipakai storage.js untuk memperbarui data yang sudah tersimpan di browser
 * ke nama terbaru tanpa mereset data lain. Kunci = versi asal migrasi.
 * changes (opsional) = field lain yang ikut diperbarui bersama nama.
 */
export const STAFF_NAME_CHANGES = Object.freeze({
  1: {
    'usr-admin-01': { from: 'Rina Kartika', to: 'Donna Vincentya' },
    'usr-gizi-01': { from: 'Dewi Lestari, S.Gz.', to: 'Donna Vincentya, S.Gz.' }
  },
  2: {
    'usr-admin-01': { from: 'Donna Vincentya', to: 'Abd. Haris Ak. Mangge, S.Kom., M.A.P.', changes: { gender: 'male' } }
  }
});

export const SEED_IDS = Object.freeze({
  admin: 'usr-admin-01',
  nutritionist: 'usr-gizi-01',
  andi: 'usr-pasien-01',
  siti: 'usr-pasien-02',
  budi: 'usr-pasien-03',
  nur: 'usr-pasien-04',
  fajar: 'usr-pasien-05',
  maya: 'usr-pasien-06',
  rudi: 'usr-pasien-07'
});

/**
 * Akun yang ditampilkan sebagai petunjuk di halaman login:
 * satu per peran, ditambah satu pasien remaja untuk menguji aturan IMT dewasa.
 * Email & password diambil dari data tersimpan (jika diubah admin, petunjuk ikut berubah).
 */
export const DEMO_ACCOUNT_IDS = Object.freeze([
  SEED_IDS.admin,
  SEED_IDS.nutritionist,
  SEED_IDS.andi,
  SEED_IDS.fajar
]);

/* ------------------------------------------------------------------------- */
/* Materi edukasi                                                            */
/* ------------------------------------------------------------------------- */

const EDUCATION_SEED = [
  {
    id: 'edu-01',
    title: 'Mengenal Indeks Massa Tubuh (IMT)',
    category: 'Status Gizi',
    publishStatus: 'published',
    createdOffset: -60,
    content: `Indeks Massa Tubuh (IMT) adalah cara sederhana untuk membandingkan berat badan dengan tinggi badan.

Rumusnya: IMT = berat badan (kg) ÷ (tinggi badan dalam meter)².
Contoh: berat 60 kg dan tinggi 160 cm (1,60 m) menghasilkan IMT 60 ÷ (1,60 × 1,60) = 23,44.

Kategori IMT dewasa yang dipakai di SIPAGI:
• Kurang dari 18,5: berat badan kurang
• 18,5 sampai kurang dari 25: normal
• 25 sampai kurang dari 30: berat badan berlebih
• 30 atau lebih: obesitas

Hal yang perlu diingat:
• IMT adalah alat skrining sederhana, bukan diagnosis. IMT tidak membedakan massa otot dan lemak.
• Kategori di atas hanya berlaku untuk orang dewasa. Status gizi anak dan remaja dinilai dengan IMT menurut umur (IMT/U).
• Untuk penilaian yang lebih lengkap, konsultasikan hasil pengukuran dengan tenaga gizi atau tenaga kesehatan.`
  },
  {
    id: 'edu-02',
    title: 'Mengatur Isi Piring Setiap Kali Makan',
    category: 'Pola Makan',
    publishStatus: 'published',
    createdOffset: -45,
    content: `Pedoman "Isi Piringku" membantu kita menyusun porsi makan yang seimbang.

Cara sederhana menerapkannya:
• Setengah piring diisi sayur dan buah, dengan porsi sayur lebih banyak daripada buah.
• Setengah piring lainnya diisi makanan pokok (nasi, jagung, ubi, atau sagu) dan lauk pauk, dengan porsi makanan pokok sedikit lebih banyak daripada lauk.
• Pilih lauk yang bervariasi: ikan, telur, ayam, tahu, tempe, atau kacang-kacangan.
• Batasi gula, garam, dan lemak dalam pengolahan makanan.

Tips praktis:
• Gunakan piring yang sama setiap hari agar lebih mudah memperkirakan porsi.
• Mulailah makan dengan sayur.
• Minum air putih sebagai pilihan utama.

Materi ini bersifat edukasi umum dan tidak menggantikan saran dari tenaga gizi.`
  },
  {
    id: 'edu-03',
    title: 'Pentingnya Sarapan Bergizi',
    category: 'Pola Makan',
    publishStatus: 'published',
    createdOffset: -30,
    content: `Sarapan memberi energi untuk memulai aktivitas pagi, baik bekerja maupun belajar.

Ciri sarapan yang baik:
• Mengandung makanan pokok sebagai sumber energi, misalnya nasi, roti gandum, atau ubi.
• Ada sumber protein, misalnya telur, tempe, tahu, atau ikan.
• Dilengkapi sayur atau buah.

Jika waktu pagi terbatas, siapkan pilihan sederhana sejak malam, misalnya telur rebus, roti gandum, dan pisang.

Kebutuhan setiap orang berbeda. Diskusikan pola makan Anda dengan tenaga gizi bila memiliki kondisi kesehatan tertentu.`
  },
  {
    id: 'edu-04',
    title: 'Membaca Label Informasi Nilai Gizi',
    category: 'Keamanan Pangan',
    publishStatus: 'published',
    createdOffset: -20,
    content: `Label Informasi Nilai Gizi pada kemasan membantu kita membandingkan produk pangan.

Langkah membaca label:
• Lihat takaran saji dan jumlah sajian per kemasan. Nilai gizi pada label biasanya dihitung per takaran saji, bukan per kemasan.
• Perhatikan energi total, lemak, gula, dan garam (natrium).
• Bandingkan dua produk sejenis dan pilih yang kandungan gula, garam, dan lemaknya lebih rendah.
• Periksa tanggal kedaluwarsa dan kondisi kemasan.

Membaca label tidak menggantikan pola makan seimbang, tetapi membantu kita memilih produk dengan lebih sadar.`
  },
  {
    id: 'edu-05',
    title: 'Aktivitas Fisik dalam Keseharian',
    category: 'Gaya Hidup',
    publishStatus: 'published',
    createdOffset: -12,
    content: `Aktivitas fisik yang rutin mendukung kesehatan dan membantu menjaga berat badan.

Cara menambah aktivitas fisik sehari-hari:
• Berjalan kaki untuk jarak dekat.
• Memilih tangga daripada lift bila memungkinkan.
• Melakukan peregangan setelah duduk lama.
• Meluangkan waktu untuk olahraga ringan yang disukai, seperti bersepeda atau senam.

Mulailah secara bertahap sesuai kemampuan. Bagi yang memiliki kondisi kesehatan tertentu, sebaiknya berkonsultasi dengan tenaga kesehatan sebelum memulai program olahraga baru.`
  },
  {
    id: 'edu-06',
    title: 'Gizi Seimbang untuk Remaja',
    category: 'Gizi Remaja',
    publishStatus: 'published',
    createdOffset: -8,
    content: `Masa remaja adalah masa pertumbuhan yang pesat, sehingga kebutuhan gizinya perlu diperhatikan.

Hal yang dianjurkan:
• Makan teratur dengan menu bervariasi, termasuk sumber protein dan zat besi seperti ikan, telur, daging, dan sayuran hijau.
• Membiasakan sarapan sebelum sekolah.
• Membatasi minuman manis dan makanan tinggi garam.

Penilaian status gizi remaja tidak memakai kategori IMT dewasa, melainkan IMT menurut umur (IMT/U). Konsultasikan hasil pengukuran remaja dengan tenaga gizi.`
  },
  {
    id: 'edu-07',
    title: 'Ide Camilan Sehat untuk Kerja dan Belajar',
    category: 'Pola Makan',
    publishStatus: 'draft',
    createdOffset: -3,
    content: `Camilan dapat membantu menjaga energi di antara waktu makan, asalkan dipilih dengan bijak.

Contoh camilan sederhana:
• Buah potong, misalnya pepaya, pisang, atau jeruk.
• Kacang rebus atau kacang panggang tanpa garam berlebih.
• Ubi atau jagung rebus.
• Yoghurt tanpa tambahan gula.

Materi ini masih berstatus disembunyikan dan sedang ditinjau oleh tenaga gizi sebelum dipublikasikan.`
  }
];

/* ------------------------------------------------------------------------- */
/* Pembuat data demo                                                         */
/* ------------------------------------------------------------------------- */

/**
 * Membuat seluruh data demo awal relatif terhadap tanggal acuan.
 * @param {Date} referenceDate - biasanya tanggal hari ini
 * @returns {{ users: object[], anthropometry: object[], foodIntake: object[],
 *             education: object[], consultations: object[], activity: object[] }}
 */
export function createSeedData(referenceDate = new Date()) {
  const reference = new Date(referenceDate.getTime());
  reference.setHours(9, 0, 0, 0);

  /** Tanggal "YYYY-MM-DD" sekian hari dari acuan (negatif = lampau). */
  const day = (offset) => addDays(reference, offset);

  /** Cap waktu ISO pada hari dan jam tertentu (waktu lokal). */
  const stamp = (offset, hour = 9, minute = 0) => {
    const date = new Date(reference.getTime());
    date.setDate(date.getDate() + offset);
    date.setHours(hour, minute, 0, 0);
    return date.toISOString();
  };

  /** Tanggal lahir: sekian tahun dan hari sebelum acuan. */
  const bornYearsAgo = (years, extraDays = 0) => {
    const date = new Date(reference.getTime());
    date.setFullYear(date.getFullYear() - years);
    date.setDate(date.getDate() - extraDays);
    return toLocalISODate(date);
  };

  const ids = SEED_IDS;

  /* ----------------------------- Pengguna ------------------------------ */
  const user = (data) => ({
    address: '',
    phone: '',
    status: 'active',
    createdAt: stamp(data.registrationOffset, 8, 0),
    updatedAt: stamp(data.registrationOffset, 8, 0),
    ...data,
    registrationDate: day(data.registrationOffset)
  });

  const users = [
    user({
      id: ids.admin,
      name: 'Abd. Haris Ak. Mangge, S.Kom., M.A.P.',
      email: 'admin@sipagi.demo',
      passwordDemo: 'admin123',
      role: 'admin',
      birthDate: bornYearsAgo(39, 40),
      gender: 'male',
      address: 'Jl. Anggrek Sehat No. 8, Kota Palu',
      phone: '0812-0000-1001',
      registrationOffset: -240
    }),
    user({
      id: ids.nutritionist,
      name: 'Donna Vincentya, S.Gz.',
      email: 'gizi@sipagi.demo',
      passwordDemo: 'gizi123',
      role: 'nutritionist',
      birthDate: bornYearsAgo(33, 100),
      gender: 'female',
      address: 'Jl. Kenari Hijau No. 21, Kota Palu',
      phone: '0812-0000-1002',
      registrationOffset: -235
    }),
    user({
      id: ids.andi,
      name: 'Andi Pratama',
      email: 'andi@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      birthDate: bornYearsAgo(34, 75),
      gender: 'male',
      address: 'Jl. Teratai Indah No. 5, Kota Palu',
      phone: '0812-0000-2001',
      registrationOffset: -180
    }),
    user({
      id: ids.siti,
      name: 'Siti Rahmawati',
      email: 'siti@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      birthDate: bornYearsAgo(38, 20),
      gender: 'female',
      address: 'Jl. Flamboyan Baru No. 17, Kota Palu',
      phone: '0812-0000-2002',
      registrationOffset: -150
    }),
    user({
      id: ids.budi,
      name: 'Budi Santoso',
      email: 'budi@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      birthDate: bornYearsAgo(47, 200),
      gender: 'male',
      address: 'Jl. Cempaka Ceria No. 3, Kota Palu',
      phone: '0812-0000-2003',
      registrationOffset: -145
    }),
    user({
      id: ids.nur,
      name: 'Nur Aisyah',
      email: 'nur@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      birthDate: bornYearsAgo(25, 150),
      gender: 'female',
      address: 'Jl. Kamboja Asri No. 11, Kabupaten Sigi',
      phone: '0812-0000-2004',
      registrationOffset: -110
    }),
    user({
      id: ids.fajar,
      name: 'Fajar Nugroho',
      email: 'fajar@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      // Remaja: selalu 16 tahun pada saat data dibuat → kategori IMT dewasa tidak diterapkan.
      birthDate: bornYearsAgo(16, 90),
      gender: 'male',
      address: 'Jl. Mawar Cerah No. 9, Kabupaten Donggala',
      phone: '0812-0000-2005',
      registrationOffset: -70
    }),
    user({
      id: ids.maya,
      name: 'Maya Sari',
      email: 'maya@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      // Belum memiliki data antropometri → tidak diberi kategori IMT.
      birthDate: bornYearsAgo(29, 30),
      gender: 'female',
      address: 'Jl. Dahlia Permai No. 14, Kota Palu',
      phone: '0812-0000-2006',
      registrationOffset: -6
    }),
    user({
      id: ids.rudi,
      name: 'Rudi Hartono',
      email: 'rudi@sipagi.demo',
      passwordDemo: 'pasien123',
      role: 'patient',
      // Akun nonaktif: tidak bisa login, tetapi datanya tetap tersimpan.
      birthDate: bornYearsAgo(52, 10),
      gender: 'male',
      address: 'Jl. Bougenville No. 2, Kota Palu',
      phone: '0812-0000-2007',
      status: 'inactive',
      registrationOffset: -220
    })
  ].map(({ registrationOffset, ...record }) => record);

  /* --------------------------- Antropometri ---------------------------- */
  // Variasi kategori IMT dewasa: Andi normal, Siti berlebih, Budi obesitas, Nur kurang.
  const measurement = (id, userId, offset, weight, height, notes = '') => ({
    id,
    userId,
    date: day(offset),
    weight,
    height,
    notes,
    createdBy: ids.nutritionist,
    createdAt: stamp(offset, 10, 0),
    updatedAt: stamp(offset, 10, 0)
  });

  const anthropometry = [
    measurement('ant-01', ids.andi, -150, 68.0, 170, 'Pengukuran awal.'),
    measurement('ant-02', ids.andi, -90, 66.5, 170, 'Pengukuran rutin.'),
    measurement('ant-03', ids.andi, -30, 65.0, 170, 'Pengukuran rutin.'),
    measurement('ant-04', ids.andi, -5, 64.5, 170, 'Berat badan stabil.'),
    measurement('ant-05', ids.siti, -120, 65.0, 158, 'Pengukuran awal.'),
    measurement('ant-06', ids.siti, -60, 66.2, 158, 'Pengukuran rutin.'),
    measurement('ant-07', ids.siti, -10, 67.0, 158, 'Dibahas saat konseling berikutnya.'),
    measurement('ant-08', ids.budi, -140, 86.0, 165, 'Pengukuran awal.'),
    measurement('ant-09', ids.budi, -80, 84.5, 165, 'Pengukuran rutin.'),
    measurement('ant-10', ids.budi, -20, 83.0, 165, 'Berat badan turun bertahap.'),
    measurement('ant-11', ids.nur, -100, 45.0, 160, 'Pengukuran awal.'),
    measurement('ant-12', ids.nur, -40, 45.8, 160, 'Pengukuran rutin.'),
    measurement('ant-13', ids.nur, -7, 46.4, 160, 'Berat badan naik sedikit.'),
    measurement('ant-14', ids.fajar, -60, 50.0, 162, 'Pasien remaja; penilaian memakai IMT/U.'),
    measurement('ant-15', ids.fajar, -3, 51.2, 163, 'Pasien remaja; penilaian memakai IMT/U.'),
    measurement('ant-16', ids.rudi, -200, 70.0, 168, 'Pengukuran sebelum akun dinonaktifkan.')
  ];

  /* -------------------------- Asupan makanan --------------------------- */
  const food = (id, userId, offset, mealType, foodName, portion, notes = '', hour = 8) => ({
    id,
    userId,
    date: day(offset),
    mealType,
    foodName,
    portion,
    notes,
    createdBy: userId,
    createdAt: stamp(offset, hour, 15),
    updatedAt: stamp(offset, hour, 15)
  });

  const foodIntake = [
    food('food-01', ids.andi, 0, 'breakfast', 'Nasi uduk dan telur rebus', '1 porsi', '', 7),
    food('food-02', ids.andi, -1, 'lunch', 'Nasi, ikan bakar, sayur bening', '1 piring', '', 12),
    food('food-03', ids.andi, -1, 'snack', 'Pisang', '1 buah', '', 16),
    food('food-04', ids.andi, -1, 'dinner', 'Sup ayam dan sayuran', '1 mangkuk', '', 19),
    food('food-05', ids.siti, -1, 'breakfast', 'Roti gandum dan susu rendah lemak', '2 lembar dan 1 gelas', '', 7),
    food('food-06', ids.siti, -1, 'lunch', 'Nasi, uta dada (ayam santan), tumis kangkung', '1 piring', '', 12),
    food('food-07', ids.siti, -1, 'snack', 'Pisang goreng', '2 potong', 'Dicatat untuk dibahas saat konseling.', 16),
    food('food-08', ids.budi, -2, 'dinner', 'Kaledo (sup kaki sapi) dan nasi', '1 mangkuk', '', 19),
    food('food-09', ids.budi, -1, 'breakfast', 'Bubur ayam', '1 mangkuk', '', 7),
    food('food-10', ids.nur, 0, 'breakfast', 'Oatmeal dengan potongan buah', '1 mangkuk', '', 7),
    food('food-11', ids.nur, -1, 'lunch', 'Nasi, tempe goreng, sayur asem', '1 piring', 'Menambah porsi lauk sesuai saran.', 12),
    food('food-12', ids.fajar, -1, 'lunch', 'Nasi, telur dadar, sayur sop', '1 piring', '', 12)
  ];

  /* --------------------------- Edukasi gizi ---------------------------- */
  const education = EDUCATION_SEED.map(({ createdOffset, ...article }) => ({
    ...article,
    createdBy: ids.nutritionist,
    createdAt: stamp(createdOffset, 10, 0),
    updatedAt: stamp(createdOffset, 10, 0)
  }));

  /* ----------------------------- Konseling ----------------------------- */
  const consultation = (id, userId, offset, time, topic, status, notes = '') => ({
    id,
    userId,
    nutritionistId: ids.nutritionist,
    date: day(offset),
    time,
    topic,
    notes,
    status,
    createdAt: stamp(Math.min(offset, 0) - 7, 9, 30),
    updatedAt: stamp(Math.min(offset, 0), 11, 0)
  });

  const consultations = [
    consultation('kon-01', ids.budi, -35, '09:00', 'Konsultasi awal pengaturan berat badan', 'completed',
      'Pasien ingin menurunkan berat badan secara bertahap. Disepakati mengurangi minuman manis, menambah porsi sayur, dan berjalan kaki 30 menit pada hari kerja.'),
    consultation('kon-02', ids.siti, -25, '10:00', 'Evaluasi pola makan dan camilan', 'completed',
      'Pasien sering mengonsumsi gorengan sebagai camilan sore. Disepakati mengganti sebagian camilan dengan buah dan mencatat asupan harian di SIPAGI.'),
    consultation('kon-03', ids.andi, -12, '13:00', 'Pemeliharaan berat badan', 'cancelled',
      'Dibatalkan atas permintaan pasien karena berhalangan.'),
    consultation('kon-04', ids.nur, 2, '10:00', 'Peningkatan asupan energi dan protein', 'scheduled', ''),
    consultation('kon-05', ids.budi, 5, '09:00', 'Evaluasi bulanan', 'scheduled', ''),
    consultation('kon-06', ids.fajar, 8, '13:00', 'Konsultasi gizi remaja (penilaian IMT/U)', 'scheduled',
      'Status gizi remaja dinilai dengan IMT menurut umur (IMT/U), bukan kategori IMT dewasa.')
  ];

  /* ------------------------------ Aktivitas ---------------------------- */
  const nameOf = (userId) => (users.find((item) => item.id === userId) || {}).name || '-';
  const roleOf = (userId) => (users.find((item) => item.id === userId) || {}).role || '';
  const activityRecord = (id, actorId, type, action, description, targetUserId, offset, hour, minute) => ({
    id,
    actorId,
    actorName: nameOf(actorId),
    actorRole: roleOf(actorId),
    type,
    action,
    description,
    targetUserId: targetUserId || null,
    createdAt: stamp(offset, hour, minute)
  });

  const activity = [
    activityRecord('act-01', ids.admin, 'user', 'deactivate', 'Menonaktifkan akun pasien Rudi Hartono', ids.rudi, -15, 10, 5),
    activityRecord('act-02', ids.nutritionist, 'education', 'publish', 'Mempublikasikan materi "Gizi Seimbang untuk Remaja"', null, -8, 10, 0),
    activityRecord('act-03', ids.admin, 'user', 'create', 'Membuat akun pasien Maya Sari', ids.maya, -6, 8, 0),
    activityRecord('act-04', ids.nutritionist, 'anthropometry', 'create', 'Mencatat pengukuran antropometri Andi Pratama', ids.andi, -5, 10, 0),
    activityRecord('act-05', ids.nutritionist, 'consultation', 'create', 'Menjadwalkan konseling untuk Fajar Nugroho', ids.fajar, -3, 11, 0),
    activityRecord('act-06', ids.andi, 'food', 'create', 'Mencatat asupan makan malam', ids.andi, -1, 19, 20),
    activityRecord('act-07', ids.nur, 'food', 'create', 'Mencatat asupan sarapan', ids.nur, 0, 7, 20)
  ];

  return { users, anthropometry, foodIntake, education, consultations, activity };
}
