/**
 * SIPAGI — components/table.js
 * ---------------------------------------------------------------------------
 * DataTable yang dipakai ulang: urutkan kolom, pagination, dan empty state.
 * Pencarian/filter dilakukan halaman, lalu hasilnya dikirim lewat table.update(rows).
 *
 * Contoh:
 *   const table = createDataTable(element, {
 *     caption: 'Daftar pengguna',
 *     columns: [
 *       { key: 'name', label: 'Nama', sortable: true },
 *       { key: 'weight', label: 'Berat (kg)', align: 'numeric', sortable: true },
 *       { key: 'actions', label: 'Aksi', align: 'actions', render: (row) => '...tombol...' }
 *     ],
 *     rows: data,
 *     pageSize: 10,
 *     initialSort: { key: 'name', direction: 'asc' },
 *     emptyState: { icon: 'users', title: 'Belum ada data' }
 *   });
 *   table.update(filteredRows);
 *
 * Tombol aksi di dalam baris memakai data-action dan ditangani halaman
 * dengan event delegation pada elemen halaman.
 */

import { escapeHtml, paginate } from '../utils.js';
import { refreshIcons } from '../router.js';
import { renderEmptyState } from './ui.js';

function isEmptyValue(value) {
  return value === null || value === undefined || value === '';
}

/** Membandingkan dua nilai: angka secara numerik, teks secara alfabetis (bahasa Indonesia). */
function compareValues(a, b) {
  const aEmpty = isEmptyValue(a);
  const bEmpty = isEmptyValue(b);
  if (aEmpty && bEmpty) {
    return 0;
  }
  if (aEmpty) {
    return 1;
  }
  if (bEmpty) {
    return -1;
  }
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  return String(a).localeCompare(String(b), 'id', { numeric: true, sensitivity: 'base' });
}

/** Nomor halaman yang ditampilkan, misalnya [1, '…', 4, 5, 6, '…', 10]. */
function getPageNumbers(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1);
  }
  const pages = new Set([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const result = [];
  sorted.forEach((page, index) => {
    if (index > 0 && page - sorted[index - 1] > 1) {
      result.push('…');
    }
    result.push(page);
  });
  return result;
}

/*
  Tombol urut di judul kolom mewarisi gaya judul tabel (huruf kapital, ukuran, warna)
  dan digeser agar teksnya sejajar dengan isi kolom. Ditulis di sini agar file CSS
  yang sudah ada tidak perlu diganti.
*/
const SORT_BUTTON_STYLE = 'text-transform:inherit;letter-spacing:inherit;font-size:inherit;color:inherit;margin-inline:calc(-1 * var(--space-3));';

const ALIGN_CLASSES = {
  numeric: 'cell-numeric',
  actions: 'cell-actions'
};

/**
 * Membuat DataTable di dalam container.
 * @param {HTMLElement} container
 * @param {{
 *   columns: { key: string, label: string, sortable?: boolean, align?: 'numeric'|'actions',
 *              render?: (row) => string, sortValue?: (row) => any, className?: string }[],
 *   rows?: object[], pageSize?: number, caption?: string, rowKey?: string,
 *   initialSort?: { key: string, direction: 'asc'|'desc' },
 *   emptyState?: { icon?: string, title: string, text?: string, action?: object }
 * }} options
 * @returns {{ update: Function, setPage: Function, getState: Function, destroy: Function }}
 */
export function createDataTable(container, {
  columns,
  rows = [],
  pageSize = 10,
  caption = '',
  rowKey = 'id',
  initialSort = null,
  emptyState = { icon: 'inbox', title: 'Belum ada data', text: 'Data yang ditambahkan akan tampil di sini.' }
}) {
  const state = {
    rows: Array.isArray(rows) ? [...rows] : [],
    page: 1,
    pageSize,
    sortKey: initialSort ? initialSort.key : null,
    sortDirection: initialSort ? initialSort.direction : 'asc'
  };

  // position:relative menjaga label tersembunyi (.sr-only) pada tombol ikon tetap di
  // dalam area gulir tabel, sehingga halaman tidak melebar di layar HP.
  container.innerHTML = `
    <div class="table-wrapper" style="position:relative">
      <table class="table">
        ${caption ? `<caption class="sr-only">${escapeHtml(caption)}</caption>` : ''}
        <thead></thead>
        <tbody></tbody>
      </table>
    </div>
    <div class="table-footer"></div>`;

  const thead = container.querySelector('thead');
  const tbody = container.querySelector('tbody');
  const footer = container.querySelector('.table-footer');

  function getSortedRows() {
    if (!state.sortKey) {
      return state.rows;
    }
    const column = columns.find((item) => item.key === state.sortKey);
    if (!column) {
      return state.rows;
    }
    const getValue = typeof column.sortValue === 'function' ? column.sortValue : (row) => row[column.key];
    const direction = state.sortDirection === 'desc' ? -1 : 1;
    return [...state.rows].sort((a, b) => {
      const aValue = getValue(a);
      const bValue = getValue(b);
      const result = compareValues(aValue, bValue);
      // Nilai kosong selalu di bawah, apa pun arah urutannya.
      return isEmptyValue(aValue) || isEmptyValue(bValue) ? result : result * direction;
    });
  }

  function renderHead() {
    thead.innerHTML = `<tr>${columns.map((column) => {
      const alignClass = ALIGN_CLASSES[column.align] || '';
      if (!column.sortable) {
        return `<th scope="col" class="${alignClass}">${escapeHtml(column.label)}</th>`;
      }
      const isSorted = state.sortKey === column.key;
      const ariaSort = isSorted ? (state.sortDirection === 'asc' ? 'ascending' : 'descending') : 'none';
      const iconName = isSorted ? (state.sortDirection === 'asc' ? 'arrow-up' : 'arrow-down') : 'arrow-up-down';
      const nextLabel = isSorted && state.sortDirection === 'asc' ? 'menurun' : 'menaik';
      return `
        <th scope="col" class="${alignClass}" aria-sort="${ariaSort}">
          <button type="button" class="btn btn--ghost btn--sm" style="${SORT_BUTTON_STYLE}" data-table-sort="${escapeHtml(column.key)}"
            aria-label="Urutkan ${escapeHtml(column.label)} ${nextLabel}">
            <span>${escapeHtml(column.label)}</span><i data-lucide="${iconName}"></i>
          </button>
        </th>`;
    }).join('')}</tr>`;
  }

  function renderBody(pageRows) {
    if (!state.rows.length) {
      tbody.innerHTML = `<tr><td colspan="${columns.length}">${renderEmptyState(emptyState)}</td></tr>`;
      return;
    }
    tbody.innerHTML = pageRows.map((row) => `
      <tr data-row-id="${escapeHtml(row[rowKey])}">
        ${columns.map((column) => {
          const classes = [ALIGN_CLASSES[column.align] || '', column.className || ''].filter(Boolean).join(' ');
          const content = typeof column.render === 'function'
            ? column.render(row)
            : escapeHtml(row[column.key] ?? '-');
          return `<td${classes ? ` class="${classes}"` : ''}>${content}</td>`;
        }).join('')}
      </tr>`).join('');
  }

  function renderFooter(pageInfo) {
    if (!state.rows.length) {
      footer.hidden = true;
      footer.innerHTML = '';
      return;
    }
    footer.hidden = false;
    const summary = `Menampilkan ${pageInfo.from}–${pageInfo.to} dari ${pageInfo.total} data`;
    if (pageInfo.totalPages <= 1) {
      footer.innerHTML = `<span>${summary}</span>`;
      return;
    }
    const pageButtons = getPageNumbers(pageInfo.page, pageInfo.totalPages).map((page) => (page === '…'
      ? '<li><span class="pagination__btn" aria-hidden="true">…</span></li>'
      : `<li><button type="button" class="pagination__btn${page === pageInfo.page ? ' is-active' : ''}"
            data-table-page="${page}" aria-label="Halaman ${page}"${page === pageInfo.page ? ' aria-current="page"' : ''}>${page}</button></li>`)).join('');

    footer.innerHTML = `
      <span>${summary}</span>
      <nav aria-label="Pagination">
        <ul class="pagination">
          <li><button type="button" class="pagination__btn" data-table-page="${pageInfo.page - 1}"
            aria-label="Halaman sebelumnya"${pageInfo.page === 1 ? ' disabled' : ''}><i data-lucide="chevron-left"></i></button></li>
          ${pageButtons}
          <li><button type="button" class="pagination__btn" data-table-page="${pageInfo.page + 1}"
            aria-label="Halaman berikutnya"${pageInfo.page === pageInfo.totalPages ? ' disabled' : ''}><i data-lucide="chevron-right"></i></button></li>
        </ul>
      </nav>`;
  }

  function render() {
    const pageInfo = paginate(getSortedRows(), state.page, state.pageSize);
    state.page = pageInfo.page;
    renderHead();
    renderBody(pageInfo.items);
    renderFooter(pageInfo);
    refreshIcons(container);
  }

  // Satu listener untuk urut kolom dan pagination (dipasang sekali per tabel).
  function handleClick(event) {
    const sortButton = event.target.closest('[data-table-sort]');
    if (sortButton && container.contains(sortButton)) {
      const key = sortButton.dataset.tableSort;
      if (state.sortKey === key) {
        state.sortDirection = state.sortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        state.sortKey = key;
        state.sortDirection = 'asc';
      }
      state.page = 1;
      render();
      const sameButton = container.querySelector(`[data-table-sort="${CSS.escape(key)}"]`);
      if (sameButton) {
        sameButton.focus();
      }
      return;
    }

    const pageButton = event.target.closest('[data-table-page]');
    if (pageButton && container.contains(pageButton) && !pageButton.disabled) {
      state.page = Number(pageButton.dataset.tablePage) || 1;
      render();
      const wrapper = container.querySelector('.table-wrapper');
      if (wrapper && wrapper.getBoundingClientRect().top < 0) {
        wrapper.scrollIntoView({ block: 'start' });
      }
    }
  }
  container.addEventListener('click', handleClick);

  render();

  return {
    /**
     * Mengganti data tabel (misalnya setelah filter atau CRUD).
     * @param {object[]} newRows
     * @param {{ resetPage?: boolean }} options - resetPage true untuk kembali ke halaman 1
     */
    update(newRows, { resetPage = false } = {}) {
      state.rows = Array.isArray(newRows) ? [...newRows] : [];
      if (resetPage) {
        state.page = 1;
      }
      render();
    },
    setPage(page) {
      state.page = Number(page) || 1;
      render();
    },
    getState() {
      return { ...state, rows: undefined, total: state.rows.length };
    },
    destroy() {
      container.removeEventListener('click', handleClick);
      container.innerHTML = '';
    }
  };
}
