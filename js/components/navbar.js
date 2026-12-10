/**
 * SIPAGI — components/navbar.js
 * ---------------------------------------------------------------------------
 * Header (top navigation) di atas konten. Dipanggil oleh app.js setiap kali halaman berganti.
 *
 * Isi:
 * - Tombol menu (tampil di layar ≤ 1024px) untuk membuka sidebar/drawer.
 * - Judul dan deskripsi halaman aktif.
 * - Tanggal hari ini (disembunyikan di layar kecil bersama teks nama).
 * - Nama, peran, inisial pengguna, dan tombol Logout.
 *
 * Tombol menu (data-action="toggle-sidebar") dan Logout (data-action="logout")
 * ditangani oleh event global di app.js, sehingga listener tidak terpasang ulang.
 */

import { escapeHtml, getInitials, formatDate } from '../utils.js';

/**
 * Merender navbar.
 * @param {HTMLElement} container - elemen <header id="app-header">
 * @param {{ session: object, route: object|null, roleLabel: string }} options
 */
export function renderNavbar(container, { session, route, roleLabel }) {
  const title = route ? route.title : 'SIPAGI';
  const description = route ? (route.description || '') : '';

  container.innerHTML = `
    <button type="button" class="btn btn--ghost btn--icon app-header__menu-toggle"
      data-action="toggle-sidebar" aria-controls="app-sidebar" aria-expanded="false">
      <i data-lucide="menu"></i>
      <span class="sr-only">Buka menu navigasi</span>
    </button>

    <div class="app-header__title">
      <h1>${escapeHtml(title)}</h1>
      ${description ? `<p>${escapeHtml(description)}</p>` : ''}
    </div>

    <div class="app-header__actions">
      <div class="user-chip" title="${escapeHtml(session.email || '')}">
        <div class="user-chip__text">
          <span class="user-chip__name">${escapeHtml(session.name)}</span>
          <span class="user-chip__role">${escapeHtml(roleLabel)} · ${escapeHtml(formatDate(new Date()))}</span>
        </div>
        <span class="avatar" aria-hidden="true">${escapeHtml(getInitials(session.name))}</span>
      </div>
      <button type="button" class="btn btn--secondary btn--sm" data-action="logout">
        <i data-lucide="log-out"></i>
        <span>Logout</span>
      </button>
    </div>`;
}
