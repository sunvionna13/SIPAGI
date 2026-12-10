/**
 * SIPAGI — pages/education.js
 * ---------------------------------------------------------------------------
 * Materi edukasi gizi.
 *
 * - Administrator & Tenaga Gizi: tambah, edit, hapus, publikasikan/sembunyikan materi,
 *   serta melihat materi berstatus disembunyikan.
 * - Pasien: hanya membaca materi berstatus "Dipublikasikan".
 *
 * Fitur: daftar materi (kartu), detail, pencarian, filter kategori, filter status (staf).
 * Parameter URL: ?id=<id materi> membuka detail materi tersebut.
 */

import { getData, getRecordById, addRecord, updateRecord, deleteRecord, logActivity } from '../storage.js';
import { can } from '../auth.js';
import { buildHref, refreshIcons } from '../router.js';
import { escapeHtml, formatDate, truncateText, debounce } from '../utils.js';
import { EDUCATION_CATEGORIES, PUBLISH_STATUSES, getOptionLabel } from '../data.js';
import {
  renderButton,
  renderPageHeader,
  renderStatusBadge,
  renderEmptyState,
  renderSearchInput,
  renderFilterControl,
  renderFormField
} from '../components/ui.js';
import { openModal, openFormModal, confirmDialog } from '../components/modal.js';
import { notify } from '../components/notification.js';

const PAGE_SIZE = 9;
const CATEGORY_OPTIONS = EDUCATION_CATEGORIES.map((category) => ({ value: category, label: category }));

export async function render(container, { session, params }) {
  const canManage = can('education.manage', session);
  const canSeeDrafts = can('education.viewDraft', session);
  const filters = { search: '', category: '', status: '' };
  let visibleCount = PAGE_SIZE;

  container.innerHTML = `
    ${renderPageHeader({
      title: 'Edukasi Gizi',
      description: canManage
        ? 'Kelola materi edukasi. Hanya materi berstatus Dipublikasikan yang dapat dibaca pasien.'
        : 'Materi edukasi gizi dari tenaga gizi SIPAGI.',
      actions: canManage ? [{ label: 'Tambah materi', icon: 'plus', variant: 'primary', action: 'add-article' }] : []
    })}

    <section class="card section">
      <div class="card__body">
        <div class="filter-bar mb-0">
          ${renderSearchInput({ id: 'edu-search', placeholder: 'Cari judul atau isi materi…' })}
          ${renderFilterControl({ id: 'edu-category', label: 'Filter kategori', options: CATEGORY_OPTIONS, allLabel: 'Semua kategori' })}
          ${canSeeDrafts ? renderFilterControl({ id: 'edu-status', label: 'Filter status', options: PUBLISH_STATUSES, allLabel: 'Semua status' }) : ''}
        </div>
        <p class="text-xs text-muted mt-2" data-edu-summary></p>
      </div>
    </section>

    <div data-edu-list></div>

    <p class="text-xs text-muted mt-4">Materi bersifat edukasi umum dan tidak menggantikan konsultasi langsung dengan tenaga gizi atau tenaga kesehatan.</p>`;

  /* ------------------------------ Data ----------------------------------- */

  /** Materi yang boleh dilihat sesi ini (pasien: hanya yang dipublikasikan). */
  function getAccessibleArticles() {
    return getData('education').filter((article) => canSeeDrafts || article.publishStatus === 'published');
  }

  function getFilteredArticles() {
    const keyword = filters.search.toLowerCase();
    return getAccessibleArticles()
      .filter((article) => (!filters.category || article.category === filters.category)
        && (!filters.status || article.publishStatus === filters.status)
        && (!keyword || `${article.title} ${article.content}`.toLowerCase().includes(keyword)))
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  function renderArticleCard(article) {
    const published = article.publishStatus === 'published';
    const managerButtons = canManage ? `
      ${renderButton({ label: `Edit ${article.title}`, icon: 'pencil', iconOnly: true, size: 'sm', variant: 'ghost', action: 'edit-article', attrs: { 'data-id': article.id } })}
      ${renderButton({
        label: `${published ? 'Sembunyikan' : 'Publikasikan'} ${article.title}`,
        icon: published ? 'eye-off' : 'send',
        iconOnly: true,
        size: 'sm',
        variant: 'ghost',
        action: 'toggle-publish',
        attrs: { 'data-id': article.id }
      })}
      ${renderButton({ label: `Hapus ${article.title}`, icon: 'trash-2', iconOnly: true, size: 'sm', variant: 'danger-soft', action: 'delete-article', attrs: { 'data-id': article.id } })}` : '';

    return `
      <article class="article-card">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          ${renderStatusBadge(article.category, 'primary', { plain: true })}
          ${canSeeDrafts ? renderStatusBadge(getOptionLabel(PUBLISH_STATUSES, article.publishStatus), published ? 'success' : 'neutral') : ''}
        </div>
        <h3 class="article-card__title">${escapeHtml(article.title)}</h3>
        <p class="article-card__excerpt">${escapeHtml(truncateText(article.content, 170))}</p>
        <div class="article-card__footer">
          <span class="text-xs text-muted">Diperbarui ${escapeHtml(formatDate(article.updatedAt))}</span>
          <div class="table-actions">
            ${renderButton({ label: 'Baca', icon: 'book-open', size: 'sm', variant: 'soft', action: 'read-article', attrs: { 'data-id': article.id, 'aria-label': `Baca materi ${article.title}` } })}
            ${managerButtons}
          </div>
        </div>
      </article>`;
  }

  function renderList() {
    const articles = getFilteredArticles();
    const accessible = getAccessibleArticles();
    const list = container.querySelector('[data-edu-list]');
    const summary = container.querySelector('[data-edu-summary]');

    const publishedCount = accessible.filter((article) => article.publishStatus === 'published').length;
    summary.textContent = canSeeDrafts
      ? `Menampilkan ${Math.min(visibleCount, articles.length)} dari ${articles.length} materi · ${publishedCount} dipublikasikan · ${accessible.length - publishedCount} disembunyikan`
      : `Menampilkan ${Math.min(visibleCount, articles.length)} dari ${articles.length} materi`;

    if (!articles.length) {
      list.innerHTML = renderEmptyState({
        icon: 'book-open',
        card: true,
        title: accessible.length ? 'Tidak ada materi yang cocok' : 'Belum ada materi edukasi',
        text: accessible.length ? 'Ubah kata kunci atau filter.' : (canManage ? 'Klik "Tambah materi" untuk membuat materi pertama.' : 'Materi yang dipublikasikan tenaga gizi akan tampil di sini.')
      });
    } else {
      list.innerHTML = `
        <div class="grid grid-3">
          ${articles.slice(0, visibleCount).map(renderArticleCard).join('')}
        </div>
        ${articles.length > visibleCount ? `
          <div class="flex justify-between items-center mt-4">
            <span class="text-xs text-muted">${articles.length - visibleCount} materi lainnya</span>
            ${renderButton({ label: 'Tampilkan lebih banyak', icon: 'chevron-down', variant: 'secondary', action: 'show-more' })}
          </div>` : ''}`;
    }
    refreshIcons(list);
  }

  /* ----------------------------- Detail & form --------------------------- */

  function showArticle(article) {
    const modal = openModal({
      title: article.title,
      subtitle: `${article.category} · diperbarui ${formatDate(article.updatedAt)}`,
      size: 'lg',
      content: `
        ${canSeeDrafts && article.publishStatus !== 'published'
          ? `<p class="mb-4">${renderStatusBadge('Disembunyikan — tidak tampil untuk pasien', 'neutral')}</p>` : ''}
        <div class="article-content">${escapeHtml(article.content)}</div>`,
      footer: `
        <button type="button" class="btn btn--secondary" data-modal-close>Tutup</button>
        ${canManage ? renderButton({ label: 'Edit materi', icon: 'pencil', variant: 'primary', action: 'detail-edit' }) : ''}`,
      // Saat modal ditutup, kembalikan alamat ke daftar materi.
      onClose: () => {
        if (window.location.hash.startsWith('#/education')) {
          window.history.replaceState(null, '', buildHref('education'));
        }
      }
    });
    window.history.replaceState(null, '', buildHref('education', { id: article.id }));
    modal.dialog.addEventListener('click', (event) => {
      if (event.target.closest('[data-action="detail-edit"]')) {
        modal.close(false);
        openArticleForm(getRecordById('education', article.id));
      }
    });
  }

  function openArticleForm(article = null) {
    const fields = [
      renderFormField({ name: 'title', label: 'Judul materi', required: true, value: article ? article.title : '', full: true }),
      renderFormField({ name: 'category', label: 'Kategori', type: 'select', required: true, options: CATEGORY_OPTIONS, value: article ? article.category : '' }),
      renderFormField({
        name: 'publishStatus',
        label: 'Status publikasi',
        type: 'select',
        required: true,
        options: PUBLISH_STATUSES,
        value: article ? article.publishStatus : 'draft',
        hint: 'Materi "Disembunyikan" tidak tampil untuk pasien.'
      }),
      renderFormField({
        name: 'content',
        label: 'Isi materi',
        type: 'textarea',
        rows: 12,
        required: true,
        value: article ? article.content : '',
        full: true,
        hint: 'Minimal 20 karakter. Gunakan baris baru untuk paragraf dan tanda • untuk poin. Hindari klaim medis berlebihan.'
      })
    ].join('');

    openFormModal({
      title: article ? 'Edit materi edukasi' : 'Tambah materi edukasi',
      size: 'lg',
      submitLabel: article ? 'Simpan perubahan' : 'Simpan materi',
      fields,
      onSubmit: (values) => {
        const result = article
          ? updateRecord('education', article.id, values)
          : addRecord('education', { ...values, createdBy: session.userId });
        if (result.ok) {
          logActivity({
            actor: session,
            type: 'education',
            action: article ? 'update' : 'create',
            description: `${article ? 'Memperbarui' : 'Menambahkan'} materi "${result.data.title}"`
          });
          notify.success(article ? 'Materi berhasil diperbarui.' : 'Materi berhasil ditambahkan.');
          renderList();
        }
        return result;
      }
    });
  }

  function togglePublish(article) {
    const publish = article.publishStatus !== 'published';
    const result = updateRecord('education', article.id, { publishStatus: publish ? 'published' : 'draft' });
    if (result.ok) {
      logActivity({
        actor: session,
        type: 'education',
        action: publish ? 'publish' : 'hide',
        description: `${publish ? 'Mempublikasikan' : 'Menyembunyikan'} materi "${article.title}"`
      });
      notify.success(publish ? 'Materi dipublikasikan dan kini dapat dibaca pasien.' : 'Materi disembunyikan dari pasien.');
    } else {
      notify.error(result.message);
    }
    renderList();
  }

  async function removeArticle(article) {
    const confirmed = await confirmDialog({
      title: 'Hapus materi?',
      message: `Materi "${article.title}" akan dihapus dan tidak dapat dikembalikan.`,
      confirmLabel: 'Ya, hapus'
    });
    if (!confirmed) {
      return;
    }
    const result = deleteRecord('education', article.id);
    if (result.ok) {
      logActivity({ actor: session, type: 'education', action: 'delete', description: `Menghapus materi "${article.title}"` });
      notify.success('Materi berhasil dihapus.');
    } else {
      notify.error(result.message);
    }
    renderList();
  }

  /* ------------------------------- Event --------------------------------- */

  container.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || !container.contains(button)) {
      return;
    }
    const action = button.dataset.action;
    if (action === 'add-article' && canManage) {
      openArticleForm(null);
      return;
    }
    if (action === 'show-more') {
      visibleCount += PAGE_SIZE;
      renderList();
      return;
    }
    const article = button.dataset.id ? getRecordById('education', button.dataset.id) : null;
    const accessible = article && (canSeeDrafts || article.publishStatus === 'published');
    if (!accessible) {
      if (button.dataset.id) {
        notify.error('Materi tidak ditemukan atau tidak tersedia.');
        renderList();
      }
      return;
    }
    if (action === 'read-article') {
      showArticle(article);
    } else if (canManage && action === 'edit-article') {
      openArticleForm(article);
    } else if (canManage && action === 'toggle-publish') {
      togglePublish(article);
    } else if (canManage && action === 'delete-article') {
      removeArticle(article);
    }
  });

  const applySearch = debounce(() => {
    filters.search = container.querySelector('#edu-search').value.trim();
    visibleCount = PAGE_SIZE;
    renderList();
  }, 200);
  container.addEventListener('input', (event) => {
    if (event.target.id === 'edu-search') {
      applySearch();
    }
  });
  container.addEventListener('change', (event) => {
    if (event.target.id === 'edu-category') {
      filters.category = event.target.value;
    } else if (event.target.id === 'edu-status') {
      filters.status = event.target.value;
    } else {
      return;
    }
    visibleCount = PAGE_SIZE;
    renderList();
  });

  renderList();

  // ?id=<materi> membuka detail langsung (hanya jika materi boleh dilihat).
  const requestedId = params.get('id');
  if (requestedId) {
    const article = getRecordById('education', requestedId);
    if (article && (canSeeDrafts || article.publishStatus === 'published')) {
      showArticle(article);
    } else {
      window.history.replaceState(null, '', buildHref('education'));
      notify.warning('Materi yang diminta tidak ditemukan atau belum dipublikasikan.');
    }
  }
}
