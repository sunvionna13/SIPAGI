/**
 * SIPAGI — components/sidebar.js
 * ---------------------------------------------------------------------------
 * Sidebar navigasi utama. Dipanggil oleh app.js setiap kali halaman berganti.
 *
 * - Menu diambil dari peta route di router.js sesuai peran (satu sumber data menu).
 * - Menu dikelompokkan: Utama, Pemantauan, Layanan, Administrasi.
 * - Menu aktif ditandai aria-current="page".
 * - Di layar ≤ 1024px sidebar menjadi drawer; buka/tutup diatur app.js
 *   (tombol menu, latar gelap, tombol Escape, dan otomatis tertutup saat pindah halaman).
 */

import { escapeHtml, getInitials } from '../utils.js';
import { buildHref, DEFAULT_ROUTE } from '../router.js';

const GROUP_ORDER = ['Utama', 'Pemantauan', 'Layanan', 'Administrasi'];

/** Judul kelompok menu dapat berbeda untuk pasien (menu "Administrasi" pasien hanya berisi pengaturan akun). */
function getGroupTitle(group, role) {
  if (group === 'Administrasi' && role === 'patient') {
    return 'Akun';
  }
  return group;
}

function renderLink(route, activeRoute) {
  const isActive = route.name === activeRoute;
  return `
    <li>
      <a class="sidebar__link${isActive ? ' is-active' : ''}" href="${buildHref(route.name)}"${isActive ? ' aria-current="page"' : ''}>
        <i data-lucide="${escapeHtml(route.icon || 'circle')}"></i>
        <span>${escapeHtml(route.title)}</span>
      </a>
    </li>`;
}

/**
 * Merender sidebar.
 * @param {HTMLElement} container - elemen <aside id="app-sidebar">
 * @param {{ session: object, routes: object[], activeRoute: string|null, roleLabel: string }} options
 */
export function renderSidebar(container, { session, routes, activeRoute, roleLabel }) {
  const groups = GROUP_ORDER
    .map((group) => ({ group, items: routes.filter((route) => (route.group || 'Utama') === group) }))
    .filter(({ items }) => items.length);

  // Route tanpa kelompok yang dikenal tetap ditampilkan di kelompok terakhir.
  const knownNames = new Set(groups.flatMap(({ items }) => items.map((route) => route.name)));
  const others = routes.filter((route) => !knownNames.has(route.name));
  if (others.length) {
    groups.push({ group: 'Lainnya', items: others });
  }

  container.innerHTML = `
    <a class="sidebar__brand" href="${buildHref(DEFAULT_ROUTE)}" aria-label="SIPAGI — kembali ke Dashboard">
      <img src="./assets/logo.svg" alt="" width="34" height="34">
      <span>
        <span class="sidebar__brand-name">SIPAGI</span>
        <span class="sidebar__brand-tagline">Pemantauan &amp; Konseling Gizi</span>
      </span>
    </a>

    <nav class="sidebar__nav" aria-label="Menu utama">
      ${groups.map(({ group, items }, index) => `
        <div class="sidebar__group">
          <p class="sidebar__group-title" id="sidebar-group-${index}">${escapeHtml(getGroupTitle(group, session.role))}</p>
          <ul class="sidebar__list" aria-labelledby="sidebar-group-${index}">
            ${items.map((route) => renderLink(route, activeRoute)).join('')}
          </ul>
        </div>`).join('')}
    </nav>

    <div class="sidebar__footer">
      <div class="table-user">
        <span class="avatar" aria-hidden="true">${escapeHtml(getInitials(session.name))}</span>
        <span>
          <span class="table-user__name">${escapeHtml(session.name)}</span>
          <span class="table-user__meta">${escapeHtml(roleLabel)}</span>
        </span>
      </div>
      <p class="sidebar__notice mt-2">Prototipe akademik · data tersimpan di browser ini (localStorage).</p>
    </div>`;
}
