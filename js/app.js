/**
 * SIPAGI — app.js
 * ---------------------------------------------------------------------------
 * Entry point aplikasi. Tanggung jawab:
 * 1. Memeriksa library CDN (Chart.js dan Lucide) dan memberi pesan jika gagal dimuat.
 * 2. Menyiapkan data demo melalui js/storage.js (aktif mulai Tahap 2).
 * 3. Menyediakan layout: layout login dan app shell (sidebar + header + konten).
 * 4. Memasang event global SATU KALI (toggle sidebar, logout, banner, skip link).
 * 5. Menjalankan router.
 *
 * Nama data-action yang dipakai di level global (jangan dipakai halaman untuk hal lain):
 *   toggle-sidebar, close-sidebar, logout, dismiss-banner, skip-to-content
 */

import {
  initRouter,
  navigate,
  refreshIcons,
  loadOptionalModule,
  getRoutesForRole,
  buildHref,
  ROLE_LABELS,
  LOGIN_ROUTE,
  DEFAULT_ROUTE
} from './router.js';

const appRoot = document.getElementById('app');
const bannerElement = document.getElementById('system-banner');
const bannerText = document.getElementById('system-banner-text');

let currentLayout = null;   // 'auth' atau 'app'
const bannerMessages = [];

/* ------------------------------------------------------------------------- */
/* Template layout                                                           */
/* ------------------------------------------------------------------------- */

const AUTH_LAYOUT_TEMPLATE = `
  <main id="main-content" class="auth-layout" tabindex="-1"></main>`;

const APP_SHELL_TEMPLATE = `
  <div class="app-shell">
    <aside class="sidebar" id="app-sidebar" aria-label="Navigasi utama"></aside>
    <div class="sidebar-backdrop" data-action="close-sidebar" hidden></div>
    <div class="app-main">
      <header class="app-header" id="app-header"></header>
      <main id="main-content" class="app-content" tabindex="-1"></main>
    </div>
  </div>`;

/* ------------------------------------------------------------------------- */
/* Banner sistem                                                             */
/* ------------------------------------------------------------------------- */

function showSystemBanner(message, variant = 'warning') {
  if (!bannerElement || !bannerText) {
    return;
  }
  if (!bannerMessages.includes(message)) {
    bannerMessages.push(message);
  }
  bannerText.textContent = bannerMessages.join(' ');
  bannerElement.classList.toggle('system-banner--danger', variant === 'danger' || bannerElement.classList.contains('system-banner--danger'));
  bannerElement.hidden = false;
}

function hideSystemBanner() {
  if (bannerElement) {
    bannerElement.hidden = true;
  }
}

/* ------------------------------------------------------------------------- */
/* Pemeriksaan library eksternal                                             */
/* ------------------------------------------------------------------------- */

function checkExternalLibraries() {
  const problems = [];
  const root = document.documentElement;

  if (!window.lucide || typeof window.lucide.createIcons !== 'function') {
    root.classList.add('no-icons');
    problems.push('Ikon (Lucide) gagal dimuat; label teks tetap ditampilkan.');
  }
  if (typeof window.Chart !== 'function') {
    root.classList.add('no-charts');
    problems.push('Library grafik (Chart.js) gagal dimuat; grafik diganti ringkasan teks.');
  }
  if (problems.length) {
    showSystemBanner(`${problems.join(' ')} Periksa koneksi internet lalu muat ulang halaman.`);
  }
}

/* ------------------------------------------------------------------------- */
/* Data demo (storage.js tersedia mulai Tahap 2)                             */
/* ------------------------------------------------------------------------- */

async function initializeStorage() {
  const storage = await loadOptionalModule('storage.js');
  if (!storage || typeof storage.initializeDemoData !== 'function') {
    return;
  }
  try {
    const result = storage.initializeDemoData();
    if (result && result.ok === false && result.message) {
      showSystemBanner(result.message, 'danger');
    }
  } catch (error) {
    console.error('[SIPAGI] Data demo gagal disiapkan:', error);
    showSystemBanner('Data demo gagal disiapkan. Muat ulang halaman; jika masalah berlanjut, reset data dari halaman Pengaturan.', 'danger');
  }
}

/* ------------------------------------------------------------------------- */
/* Sidebar (drawer di layar kecil)                                           */
/* ------------------------------------------------------------------------- */

function getShell() {
  return appRoot.querySelector('.app-shell');
}

function isSidebarOpen() {
  const shell = getShell();
  return Boolean(shell && shell.classList.contains('sidebar-open'));
}

function setSidebarOpen(open) {
  const shell = getShell();
  if (!shell) {
    return;
  }
  shell.classList.toggle('sidebar-open', open);
  const backdrop = shell.querySelector('.sidebar-backdrop');
  if (backdrop) {
    backdrop.hidden = !open;
  }
  shell.querySelectorAll('[data-action="toggle-sidebar"]').forEach((button) => {
    button.setAttribute('aria-expanded', String(open));
  });
  if (open) {
    const firstLink = shell.querySelector('.sidebar a, .sidebar button');
    if (firstLink) {
      firstLink.focus();
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Sidebar & header cadangan                                                 */
/* Dipakai hanya jika components/sidebar.js atau components/navbar.js belum  */
/* tersedia (sebelum Tahap 3), agar menu dan logout tetap berfungsi.         */
/* ------------------------------------------------------------------------- */

function getInitials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';
}

function renderFallbackSidebar(container, { routes, activeRoute }) {
  container.innerHTML = `
    <a class="sidebar__brand" href="${buildHref(DEFAULT_ROUTE)}">
      <img src="./assets/logo.svg" alt="" width="34" height="34">
      <span>
        <span class="sidebar__brand-name">SIPAGI</span>
        <span class="sidebar__brand-tagline">Pemantauan &amp; Konseling Gizi</span>
      </span>
    </a>
    <nav class="sidebar__nav" aria-label="Menu utama">
      <ul class="sidebar__list"></ul>
    </nav>
    <div class="sidebar__footer">
      <p class="sidebar__notice">Menu sederhana. Sidebar lengkap tampil setelah file komponen (Tahap 3) diunggah.</p>
    </div>`;

  const list = container.querySelector('.sidebar__list');
  routes.forEach((route) => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.className = 'sidebar__link';
    link.href = buildHref(route.name);
    if (route.name === activeRoute) {
      link.classList.add('is-active');
      link.setAttribute('aria-current', 'page');
    }
    const icon = document.createElement('i');
    icon.setAttribute('data-lucide', route.icon || 'circle');
    const label = document.createElement('span');
    label.textContent = route.title;
    link.append(icon, label);
    item.append(link);
    list.append(item);
  });
}

function renderFallbackNavbar(container, { session, route }) {
  container.innerHTML = `
    <button type="button" class="btn btn--ghost btn--icon app-header__menu-toggle"
      data-action="toggle-sidebar" aria-controls="app-sidebar" aria-expanded="false">
      <i data-lucide="menu"></i>
      <span class="sr-only">Buka menu</span>
    </button>
    <div class="app-header__title">
      <h1 data-slot="title"></h1>
      <p data-slot="subtitle"></p>
    </div>
    <div class="app-header__actions">
      <div class="user-chip">
        <div class="user-chip__text">
          <span class="user-chip__name" data-slot="name"></span>
          <span class="user-chip__role" data-slot="role"></span>
        </div>
        <span class="avatar" data-slot="initials" aria-hidden="true"></span>
      </div>
      <button type="button" class="btn btn--secondary btn--sm" data-action="logout">
        <i data-lucide="log-out"></i>
        <span>Logout</span>
      </button>
    </div>`;

  container.querySelector('[data-slot="title"]').textContent = route ? route.title : 'SIPAGI';
  container.querySelector('[data-slot="subtitle"]').textContent = route ? (route.description || '') : '';
  container.querySelector('[data-slot="name"]').textContent = session.name || session.email || 'Pengguna';
  container.querySelector('[data-slot="role"]').textContent = ROLE_LABELS[session.role] || session.role || '';
  container.querySelector('[data-slot="initials"]').textContent = getInitials(session.name);
}

/** Mengisi sidebar dan header memakai komponen resmi jika ada, atau cadangan jika belum. */
async function renderShellChrome(session, route) {
  const sidebarElement = appRoot.querySelector('#app-sidebar');
  const headerElement = appRoot.querySelector('#app-header');
  const routes = getRoutesForRole(session.role);
  const activeRoute = route ? route.name : null;
  const roleLabel = ROLE_LABELS[session.role] || session.role;

  const [sidebarModule, navbarModule] = await Promise.all([
    loadOptionalModule('components/sidebar.js'),
    loadOptionalModule('components/navbar.js')
  ]);

  try {
    if (sidebarModule && typeof sidebarModule.renderSidebar === 'function') {
      sidebarModule.renderSidebar(sidebarElement, { session, routes, activeRoute, roleLabel });
    } else {
      renderFallbackSidebar(sidebarElement, { routes, activeRoute });
    }
  } catch (error) {
    console.error('[SIPAGI] Sidebar gagal dirender:', error);
    renderFallbackSidebar(sidebarElement, { routes, activeRoute });
  }

  try {
    if (navbarModule && typeof navbarModule.renderNavbar === 'function') {
      navbarModule.renderNavbar(headerElement, { session, route, roleLabel });
    } else {
      renderFallbackNavbar(headerElement, { session, route });
    }
  } catch (error) {
    console.error('[SIPAGI] Navbar gagal dirender:', error);
    renderFallbackNavbar(headerElement, { session, route });
  }

  refreshIcons(sidebarElement);
  refreshIcons(headerElement);
}

/* ------------------------------------------------------------------------- */
/* Layout renderer (dipanggil router setiap navigasi)                         */
/* ------------------------------------------------------------------------- */

async function renderLayout(layout, { session, route }) {
  if (layout === 'auth' || !session) {
    if (currentLayout !== 'auth') {
      appRoot.innerHTML = AUTH_LAYOUT_TEMPLATE;
      currentLayout = 'auth';
    }
    return appRoot.querySelector('#main-content');
  }

  if (currentLayout !== 'app') {
    appRoot.innerHTML = APP_SHELL_TEMPLATE;
    currentLayout = 'app';
  }
  setSidebarOpen(false);
  await renderShellChrome(session, route);
  return appRoot.querySelector('#main-content');
}

/* ------------------------------------------------------------------------- */
/* Logout                                                                    */
/* ------------------------------------------------------------------------- */

async function handleLogout() {
  const auth = await loadOptionalModule('auth.js');
  if (auth && typeof auth.logout === 'function') {
    try {
      auth.logout();
    } catch (error) {
      console.error('[SIPAGI] Logout gagal:', error);
    }
  }
  navigate(LOGIN_ROUTE, {}, { replace: true });
}

/* ------------------------------------------------------------------------- */
/* Event global (dipasang satu kali)                                         */
/* ------------------------------------------------------------------------- */

function bindGlobalEvents() {
  document.addEventListener('click', (event) => {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) {
      return;
    }
    switch (actionElement.dataset.action) {
      case 'toggle-sidebar':
        event.preventDefault();
        setSidebarOpen(!isSidebarOpen());
        break;
      case 'close-sidebar':
        setSidebarOpen(false);
        break;
      case 'logout':
        event.preventDefault();
        handleLogout();
        break;
      case 'dismiss-banner':
        hideSystemBanner();
        break;
      case 'skip-to-content': {
        // Skip link tidak boleh mengubah hash, karena hash dipakai router.
        event.preventDefault();
        const main = document.getElementById('main-content');
        if (main) {
          main.focus();
        }
        break;
      }
      default:
        break; // data-action lain ditangani oleh halaman masing-masing.
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && isSidebarOpen() && !document.body.classList.contains('modal-open')) {
      setSidebarOpen(false);
      const toggle = appRoot.querySelector('[data-action="toggle-sidebar"]');
      if (toggle) {
        toggle.focus();
      }
    }
  });
}

/* ------------------------------------------------------------------------- */
/* Boot                                                                      */
/* ------------------------------------------------------------------------- */

async function boot() {
  try {
    checkExternalLibraries();
    bindGlobalEvents();
    await initializeStorage();
    initRouter({ renderLayout });
    document.documentElement.setAttribute('data-app-ready', 'true');
  } catch (error) {
    console.error('[SIPAGI] Aplikasi gagal dijalankan:', error);
    const errorBox = document.getElementById('boot-error');
    if (errorBox) {
      errorBox.textContent = `Aplikasi gagal dijalankan: ${error.message}. Muat ulang halaman dengan Ctrl+Shift+R.`;
      errorBox.hidden = false;
    }
  }
}

boot();
