/**
 * SIPAGI — router.js
 * ---------------------------------------------------------------------------
 * Tanggung jawab:
 * 1. Menyimpan peta route dan hak akses setiap peran (satu sumber untuk menu & router).
 * 2. Membaca hash URL (misalnya #/dashboard) dan merender halaman tanpa reload.
 * 3. Memuat file halaman dengan import() dinamis, sehingga halaman yang belum
 *    diunggah tidak membuat seluruh aplikasi berhenti.
 * 4. Memeriksa sesi dan peran sebelum halaman ditampilkan (simulasi frontend).
 * 5. Menampilkan halaman 404, akses ditolak, dan modul gagal dimuat.
 *
 * Kontrak modul halaman (js/pages/*.js):
 *   export async function render(container, context) { ... }
 *   - container : elemen <div class="page"> baru untuk setiap navigasi
 *   - context   : { route, params, session, navigate, refreshIcons }
 *   - boleh mengembalikan fungsi cleanup (misalnya untuk menghapus grafik).
 *
 * Catatan keamanan: pembatasan akses di sini hanya simulasi tampilan di browser,
 * bukan keamanan sungguhan.
 */

/* ------------------------------------------------------------------------- */
/* Peran dan peta route                                                      */
/* ------------------------------------------------------------------------- */

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  NUTRITIONIST: 'nutritionist',
  PATIENT: 'patient'
});

export const ROLE_LABELS = Object.freeze({
  admin: 'Administrator',
  nutritionist: 'Tenaga Gizi',
  patient: 'Pasien'
});

const ALL_ROLES = [ROLES.ADMIN, ROLES.NUTRITIONIST, ROLES.PATIENT];
const STAFF_ROLES = [ROLES.ADMIN, ROLES.NUTRITIONIST];

export const LOGIN_ROUTE = 'login';
export const DEFAULT_ROUTE = 'dashboard';

/**
 * Daftar route aplikasi.
 * - module : path file halaman, relatif terhadap folder js/
 * - roles  : peran yang boleh membuka halaman
 * - group  : kelompok menu di sidebar
 * - icon   : nama ikon Lucide
 * - stage  : tahap pengembangan file tersebut (untuk pesan "modul belum tersedia")
 */
export const ROUTES = Object.freeze([
  {
    name: 'login',
    title: 'Login',
    description: 'Masuk menggunakan akun demo',
    module: 'pages/login.js',
    layout: 'auth',
    public: true,
    showInMenu: false,
    stage: 'Tahap 1'
  },
  {
    name: 'dashboard',
    title: 'Dashboard',
    description: 'Ringkasan pemantauan status gizi',
    icon: 'layout-dashboard',
    group: 'Utama',
    module: 'pages/dashboard.js',
    roles: ALL_ROLES,
    stage: 'Tahap 4'
  },
  {
    name: 'users',
    title: 'Data Pengguna',
    description: 'Kelola akun dan profil pengguna',
    icon: 'users',
    group: 'Utama',
    module: 'pages/users.js',
    roles: STAFF_ROLES,
    stage: 'Tahap 4'
  },
  {
    name: 'anthropometry',
    title: 'Antropometri',
    description: 'Pencatatan berat dan tinggi badan',
    icon: 'ruler',
    group: 'Pemantauan',
    module: 'pages/anthropometry.js',
    roles: ALL_ROLES,
    stage: 'Tahap 4'
  },
  {
    name: 'nutrition',
    title: 'Status Gizi',
    description: 'Hasil IMT dan tren status gizi',
    icon: 'activity',
    group: 'Pemantauan',
    module: 'pages/nutrition.js',
    roles: ALL_ROLES,
    stage: 'Tahap 4'
  },
  {
    name: 'food-intake',
    title: 'Asupan Makanan',
    description: 'Catatan konsumsi makanan harian',
    icon: 'utensils',
    group: 'Pemantauan',
    module: 'pages/food-intake.js',
    roles: ALL_ROLES,
    stage: 'Tahap 5'
  },
  {
    name: 'education',
    title: 'Edukasi Gizi',
    description: 'Materi edukasi gizi',
    icon: 'book-open',
    group: 'Layanan',
    module: 'pages/education.js',
    roles: ALL_ROLES,
    stage: 'Tahap 5'
  },
  {
    name: 'consultation',
    title: 'Konseling',
    description: 'Jadwal dan catatan konseling gizi',
    icon: 'messages-square',
    group: 'Layanan',
    module: 'pages/consultation.js',
    roles: ALL_ROLES,
    stage: 'Tahap 5'
  },
  {
    name: 'history',
    title: 'Riwayat',
    description: 'Riwayat pengukuran, asupan, konseling, dan aktivitas',
    icon: 'history',
    group: 'Layanan',
    module: 'pages/history.js',
    roles: ALL_ROLES,
    stage: 'Tahap 5'
  },
  {
    name: 'reports',
    title: 'Laporan',
    description: 'Rekapitulasi data dan ekspor',
    icon: 'file-chart-column',
    group: 'Administrasi',
    module: 'pages/reports.js',
    roles: STAFF_ROLES,
    stage: 'Tahap 6'
  },
  {
    name: 'settings',
    title: 'Pengaturan',
    description: 'Profil akun, preferensi, dan data demo',
    icon: 'settings',
    group: 'Administrasi',
    module: 'pages/settings.js',
    roles: ALL_ROLES,
    stage: 'Tahap 6'
  }
]);

/* ------------------------------------------------------------------------- */
/* State internal router (tidak diekspor sebagai variabel global)            */
/* ------------------------------------------------------------------------- */

const moduleCache = new Map();   // path → Promise<{ module, error, url }>
let layoutRenderer = null;       // fungsi dari app.js untuk menyiapkan layout
let currentCleanup = null;       // cleanup halaman yang sedang tampil
let renderToken = 0;             // mencegah render lama menimpa render terbaru
let isInitialized = false;
let isFirstRender = true;
let currentState = null;

/* ------------------------------------------------------------------------- */
/* Fungsi bantu route & hak akses                                            */
/* ------------------------------------------------------------------------- */

/** Mengambil definisi route berdasarkan nama. */
export function getRoute(name) {
  return ROUTES.find((route) => route.name === name) || null;
}

/** Memeriksa apakah peran tertentu boleh membuka route. */
export function canAccessRoute(routeOrName, role) {
  const route = typeof routeOrName === 'string' ? getRoute(routeOrName) : routeOrName;
  if (!route) {
    return false;
  }
  if (route.public) {
    return true;
  }
  return Array.isArray(route.roles) && route.roles.includes(role);
}

/** Daftar route yang tampil di menu untuk peran tertentu. */
export function getRoutesForRole(role) {
  return ROUTES.filter((route) => !route.public && route.showInMenu !== false && canAccessRoute(route, role));
}

/** Membuat href hash, misalnya buildHref('users', { id: 'u1' }) → "#/users?id=u1". */
export function buildHref(name, params = {}) {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  const queryString = query.toString();
  return `#/${name}${queryString ? `?${queryString}` : ''}`;
}

/** Membaca hash URL menjadi nama route dan parameter. */
export function parseHash(hash = window.location.hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  const questionIndex = raw.indexOf('?');
  const pathPart = questionIndex >= 0 ? raw.slice(0, questionIndex) : raw;
  const queryPart = questionIndex >= 0 ? raw.slice(questionIndex + 1) : '';
  let name = pathPart.split('/')[0] || '';
  try {
    name = decodeURIComponent(name);
  } catch (error) {
    // Hash dengan karakter tidak valid diperlakukan sebagai route tidak dikenal.
  }
  return { name: name.trim(), params: new URLSearchParams(queryPart) };
}

/**
 * Pindah ke route lain.
 * @param {string} name - nama route, misalnya 'dashboard'
 * @param {object} params - parameter query opsional
 * @param {{replace?: boolean}} options - replace: true agar tidak menambah riwayat browser
 */
export function navigate(name, params = {}, { replace = false } = {}) {
  const href = buildHref(name, params);
  if (replace) {
    window.history.replaceState(null, '', href);
    handleRouteChange();
  } else if (window.location.hash === href) {
    handleRouteChange();
  } else {
    window.location.hash = href;
  }
}

/** Merender ulang halaman yang sedang dibuka (misalnya setelah data berubah). */
export function reloadCurrentRoute() {
  handleRouteChange();
}

/** Informasi route yang sedang tampil. */
export function getCurrentRoute() {
  return currentState;
}

/* ------------------------------------------------------------------------- */
/* Pemuatan modul                                                            */
/* ------------------------------------------------------------------------- */

/**
 * Memuat modul JavaScript aplikasi secara dinamis.
 * Path relatif terhadap folder js/, misalnya 'auth.js' atau 'pages/users.js'.
 * Selalu mengembalikan objek { module, error, url } dan tidak pernah melempar error.
 */
export function loadAppModule(relativePath) {
  if (!moduleCache.has(relativePath)) {
    const url = new URL(`./${relativePath}`, import.meta.url).href;
    const promise = import(url)
      .then((module) => ({ module, error: null, url }))
      .catch((error) => {
        console.warn(`[SIPAGI] Modul js/${relativePath} gagal dimuat:`, error);
        return { module: null, error, url };
      });
    moduleCache.set(relativePath, promise);
  }
  return moduleCache.get(relativePath);
}

/** Versi ringkas: mengembalikan modul atau null jika belum tersedia. */
export async function loadOptionalModule(relativePath) {
  const result = await loadAppModule(relativePath);
  return result.module;
}

/** Memeriksa apakah modul gagal karena file belum ada (404) atau karena isinya bermasalah. */
async function diagnoseModuleError(url) {
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return response.status === 404 ? 'missing' : 'broken';
  } catch (error) {
    return 'unknown';
  }
}

/* ------------------------------------------------------------------------- */
/* Ikon                                                                      */
/* ------------------------------------------------------------------------- */

/**
 * Mengubah elemen <i data-lucide="nama"> menjadi ikon SVG.
 * Dipanggil setiap selesai render. Aman jika Lucide gagal dimuat.
 */
export function refreshIcons(root = document) {
  const lucide = window.lucide;
  if (!lucide || typeof lucide.createIcons !== 'function') {
    return false;
  }
  try {
    lucide.createIcons({ root });
    return true;
  } catch (error) {
    console.warn('[SIPAGI] Ikon gagal dirender:', error);
    return false;
  }
}

/* ------------------------------------------------------------------------- */
/* Sesi                                                                      */
/* ------------------------------------------------------------------------- */

async function resolveSession() {
  const auth = await loadOptionalModule('auth.js');
  if (!auth || typeof auth.getSession !== 'function') {
    return { authAvailable: false, session: null };
  }
  try {
    return { authAvailable: true, session: auth.getSession() || null };
  } catch (error) {
    console.error('[SIPAGI] Sesi tidak dapat dibaca:', error);
    return { authAvailable: true, session: null };
  }
}

/* ------------------------------------------------------------------------- */
/* Alur utama router                                                         */
/* ------------------------------------------------------------------------- */

async function handleRouteChange() {
  const token = ++renderToken;
  const { name, params } = parseHash();
  const { session } = await resolveSession();

  if (token !== renderToken) {
    return; // Sudah ada navigasi yang lebih baru.
  }

  // Hash kosong: arahkan ke dashboard (jika sudah login) atau login.
  if (!name) {
    navigate(session ? DEFAULT_ROUTE : LOGIN_ROUTE, {}, { replace: true });
    return;
  }

  const route = getRoute(name);

  if (!route) {
    await renderStatusPage(token, {
      layout: session ? 'app' : 'auth',
      session,
      route: null,
      params,
      documentTitle: 'Halaman tidak ditemukan',
      view: {
        variant: 'neutral',
        icon: 'file-question-mark',
        title: 'Halaman tidak ditemukan',
        text: `Alamat "#/${name}" tidak tersedia di SIPAGI. Periksa kembali alamat atau gunakan menu navigasi.`,
        actions: [session
          ? { label: 'Kembali ke Dashboard', href: buildHref(DEFAULT_ROUTE), icon: 'arrow-left' }
          : { label: 'Kembali ke Login', href: buildHref(LOGIN_ROUTE), icon: 'arrow-left' }]
      }
    });
    return;
  }

  if (route.public) {
    // Pengguna yang sudah login tidak perlu melihat halaman login lagi.
    if (session && route.name === LOGIN_ROUTE) {
      navigate(DEFAULT_ROUTE, {}, { replace: true });
      return;
    }
  } else {
    if (!session) {
      navigate(LOGIN_ROUTE, { redirect: route.name }, { replace: true });
      return;
    }
    if (!canAccessRoute(route, session.role)) {
      const roleLabel = ROLE_LABELS[session.role] || session.role;
      await renderStatusPage(token, {
        layout: 'app',
        session,
        route,
        params,
        documentTitle: 'Akses ditolak',
        view: {
          variant: 'danger',
          icon: 'shield-x',
          title: 'Akses ditolak',
          text: `Halaman ${route.title} tidak tersedia untuk peran ${roleLabel}.`,
          note: 'Pembatasan akses pada prototipe ini hanya simulasi di browser, bukan keamanan sungguhan.',
          actions: [{ label: 'Kembali ke Dashboard', href: buildHref(DEFAULT_ROUTE), icon: 'arrow-left' }]
        }
      });
      return;
    }
  }

  await renderRoute(token, route, params, session);
}

/** Menjalankan cleanup halaman sebelumnya (grafik, timer, listener di document). */
function runCleanup() {
  if (typeof currentCleanup === 'function') {
    try {
      currentCleanup();
    } catch (error) {
      console.warn('[SIPAGI] Cleanup halaman gagal:', error);
    }
  }
  currentCleanup = null;
}

/** Menyiapkan layout (login atau app shell) dan mengembalikan elemen tempat halaman dirender. */
async function prepareOutlet(layout, session, route) {
  runCleanup();
  if (typeof layoutRenderer === 'function') {
    const outlet = await layoutRenderer(layout, { session, route });
    if (outlet) {
      return outlet;
    }
  }
  return document.getElementById('app');
}

function createPageElement(routeName) {
  const pageElement = document.createElement('div');
  pageElement.className = 'page';
  pageElement.dataset.page = routeName || 'status';
  return pageElement;
}

async function renderRoute(token, route, params, session) {
  const outlet = await prepareOutlet(route.layout || 'app', session, route);
  if (token !== renderToken) {
    return;
  }

  const pageElement = createPageElement(route.name);
  pageElement.innerHTML = `
    <div class="loading-state" role="status">
      <div class="spinner" aria-hidden="true"></div>
      <span>Memuat halaman ${route.title}…</span>
    </div>`;
  outlet.replaceChildren(pageElement);

  const { module, error, url } = await loadAppModule(route.module);
  if (token !== renderToken) {
    return;
  }

  if (!module || typeof module.render !== 'function') {
    const reason = module ? 'no-render' : await diagnoseModuleError(url);
    if (token !== renderToken) {
      return;
    }
    renderStatusView(pageElement, buildModuleErrorView(route, reason, error));
    finalizeRender({ route, params, session, outlet, documentTitle: route.title });
    return;
  }

  pageElement.innerHTML = '';
  try {
    const cleanup = await module.render(pageElement, {
      route,
      params,
      session,
      navigate,
      refreshIcons
    });
    if (token !== renderToken) {
      if (typeof cleanup === 'function') {
        cleanup();
      }
      return;
    }
    currentCleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (renderError) {
    console.error(`[SIPAGI] Halaman ${route.name} gagal dirender:`, renderError);
    renderStatusView(pageElement, {
      variant: 'danger',
      icon: 'triangle-alert',
      title: 'Terjadi kesalahan saat menampilkan halaman',
      text: `Halaman ${route.title} tidak dapat ditampilkan. Muat ulang halaman; jika masalah berlanjut, periksa isi file js/${route.module}.`,
      details: renderError && renderError.message ? renderError.message : String(renderError),
      actions: [{ label: 'Muat ulang', action: 'reload', icon: 'refresh-cw' }]
    });
  }

  finalizeRender({ route, params, session, outlet, documentTitle: route.title });
}

async function renderStatusPage(token, { layout, session, route, params, documentTitle, view }) {
  const outlet = await prepareOutlet(layout, session, route);
  if (token !== renderToken) {
    return;
  }
  const pageElement = createPageElement(route ? route.name : 'status');
  outlet.replaceChildren(pageElement);
  renderStatusView(pageElement, view);
  finalizeRender({ route, params, session, outlet, documentTitle });
}

function buildModuleErrorView(route, reason, error) {
  const filePath = `js/${route.module}`;
  const actions = [{ label: 'Muat ulang', action: 'reload', icon: 'refresh-cw' }];
  if (route.name !== DEFAULT_ROUTE && !route.public) {
    actions.push({ label: 'Kembali ke Dashboard', href: buildHref(DEFAULT_ROUTE), icon: 'arrow-left', variant: 'secondary' });
  }

  if (reason === 'missing') {
    return {
      variant: 'warning',
      icon: 'construction',
      title: 'Modul belum tersedia',
      text: `File ${filePath} belum ditemukan di repository. Modul ${route.title} dijadwalkan pada ${route.stage}.`,
      note: 'Pesan ini hanya muncul selama pengembangan, sebelum semua file diunggah.',
      actions
    };
  }

  if (reason === 'no-render') {
    return {
      variant: 'danger',
      icon: 'triangle-alert',
      title: 'Modul tidak lengkap',
      text: `File ${filePath} ditemukan, tetapi tidak memiliki fungsi render(). Pastikan isi file disalin lengkap.`,
      actions
    };
  }

  return {
    variant: 'danger',
    icon: 'triangle-alert',
    title: 'Modul gagal dimuat',
    text: `File ${filePath} tidak dapat dijalankan. Pastikan file tersebut dan semua file yang diimpornya sudah diunggah dengan nama yang tepat, lalu muat ulang dengan Ctrl+Shift+R.`,
    details: error && error.message ? error.message : '',
    actions
  };
}

function finalizeRender({ route, params, session, outlet, documentTitle }) {
  document.title = `${documentTitle || 'SIPAGI'} · SIPAGI`;
  currentState = { route, params, session };
  refreshIcons();

  if (isFirstRender) {
    isFirstRender = false;
    return;
  }
  // Setelah navigasi: kembali ke atas dan pindahkan fokus ke konten (membantu pembaca layar).
  window.scrollTo(0, 0);
  if (outlet && typeof outlet.focus === 'function') {
    outlet.focus({ preventScroll: true });
  }
}

/**
 * Menampilkan tampilan status (kosong, peringatan, error) memakai DOM,
 * sehingga teks dinamis tidak pernah disisipkan sebagai HTML.
 */
function renderStatusView(container, { variant = 'neutral', icon = 'info', title, text, note, details, actions = [] }) {
  container.replaceChildren();

  const wrapper = document.createElement('section');
  wrapper.className = `card empty-state empty-state--${variant}`;
  wrapper.setAttribute('role', variant === 'danger' ? 'alert' : 'status');

  const iconWrapper = document.createElement('span');
  iconWrapper.className = 'empty-state__icon';
  const iconElement = document.createElement('i');
  iconElement.setAttribute('data-lucide', icon);
  iconWrapper.append(iconElement);

  const heading = document.createElement('h2');
  heading.className = 'empty-state__title';
  heading.textContent = title;

  const paragraph = document.createElement('p');
  paragraph.className = 'empty-state__text';
  paragraph.textContent = text;

  wrapper.append(iconWrapper, heading, paragraph);

  if (note) {
    const noteElement = document.createElement('p');
    noteElement.className = 'empty-state__text text-xs';
    noteElement.textContent = note;
    wrapper.append(noteElement);
  }

  if (actions.length) {
    const actionBar = document.createElement('div');
    actionBar.className = 'empty-state__actions';
    actions.forEach((action) => {
      const element = document.createElement(action.href ? 'a' : 'button');
      element.className = `btn btn--${action.variant || 'primary'}`;
      if (action.href) {
        element.href = action.href;
      } else {
        element.type = 'button';
        element.dataset.statusAction = action.action;
      }
      if (action.icon) {
        const actionIcon = document.createElement('i');
        actionIcon.setAttribute('data-lucide', action.icon);
        element.append(actionIcon);
      }
      const label = document.createElement('span');
      label.textContent = action.label;
      element.append(label);
      actionBar.append(element);
    });
    wrapper.append(actionBar);
  }

  if (details) {
    const detailsElement = document.createElement('details');
    detailsElement.className = 'empty-state__details';
    const summary = document.createElement('summary');
    summary.textContent = 'Detail teknis';
    const pre = document.createElement('pre');
    pre.textContent = details;
    detailsElement.append(summary, pre);
    wrapper.append(detailsElement);
  }

  // Tombol aksi pada tampilan status (saat ini: muat ulang).
  wrapper.addEventListener('click', (event) => {
    const button = event.target.closest('[data-status-action]');
    if (button && button.dataset.statusAction === 'reload') {
      window.location.reload();
    }
  });

  container.append(wrapper);
}

/* ------------------------------------------------------------------------- */
/* Inisialisasi                                                              */
/* ------------------------------------------------------------------------- */

/**
 * Menjalankan router. Dipanggil satu kali oleh app.js.
 * @param {{ renderLayout: Function }} options
 *   renderLayout(layout, { session, route }) harus mengembalikan elemen outlet.
 */
export function initRouter({ renderLayout } = {}) {
  if (isInitialized) {
    return;
  }
  isInitialized = true;
  layoutRenderer = renderLayout || null;
  window.addEventListener('hashchange', handleRouteChange);
  handleRouteChange();
}
