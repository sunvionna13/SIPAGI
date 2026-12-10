/**
 * SIPAGI — components/modal.js
 * ---------------------------------------------------------------------------
 * Dialog yang dipakai ulang:
 * - openModal()       : modal umum (detail data, informasi)
 * - openFormModal()   : modal berisi form tambah/edit dengan validasi
 * - confirmDialog()   : ConfirmationDialog sebelum hapus/reset/tindakan berisiko
 *
 * Aksesibilitas: role="dialog", aria-modal, fokus terkunci di dalam modal (Tab),
 * Escape untuk menutup, fokus kembali ke tombol pemicu setelah ditutup,
 * dan tombol tutup yang jelas.
 *
 * Mendukung modal bertumpuk (misalnya konfirmasi hapus dari modal detail).
 */

import { refreshIcons } from '../router.js';
import { escapeHtml } from '../utils.js';
import { getFormValues, setFormErrors, clearFormErrors, renderAlert } from './ui.js';

const modalStack = [];
let modalCounter = 0;
let keyListenerInstalled = false;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function getFocusable(container) {
  return [...container.querySelectorAll(FOCUSABLE_SELECTOR)]
    .filter((element) => element.offsetParent !== null || element === document.activeElement);
}

/** Satu listener keyboard untuk semua modal (dipasang sekali saja). */
function installKeyListener() {
  if (keyListenerInstalled) {
    return;
  }
  keyListenerInstalled = true;

  document.addEventListener('keydown', (event) => {
    const top = modalStack[modalStack.length - 1];
    if (!top) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (top.options.closeOnEscape && !top.busy) {
        top.close(false);
      }
      return;
    }

    if (event.key === 'Tab') {
      // Menjaga fokus tetap di dalam modal paling atas.
      const focusable = getFocusable(top.dialog);
      if (!focusable.length) {
        event.preventDefault();
        top.dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!top.dialog.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }, true);
}

function setContent(target, content) {
  if (content instanceof Node) {
    target.replaceChildren(content);
  } else {
    target.innerHTML = content || '';
  }
}

/**
 * Membuka modal.
 * @param {{
 *   title: string, subtitle?: string,
 *   content?: string|Node, footer?: string|Node,
 *   size?: 'sm'|'md'|'lg',
 *   closeOnBackdrop?: boolean, closeOnEscape?: boolean,
 *   initialFocus?: string, onClose?: Function
 * }} options
 * @returns {{ dialog: HTMLElement, body: HTMLElement, footer: HTMLElement,
 *             close: Function, setBusy: Function }}
 */
export function openModal({
  title,
  subtitle = '',
  content = '',
  footer = '',
  size = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
  initialFocus = '',
  onClose = null
}) {
  installKeyListener();
  modalCounter += 1;
  const id = `modal-${modalCounter}`;
  const previousFocus = document.activeElement;
  const root = document.getElementById('modal-root') || document.body;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  // Modal bertumpuk tampil di atas modal sebelumnya.
  backdrop.style.zIndex = String(100 + modalStack.length * 10);
  backdrop.innerHTML = `
    <div class="modal${size === 'md' ? '' : ` modal--${escapeHtml(size)}`}" role="dialog" aria-modal="true"
      aria-labelledby="${id}-title"${subtitle ? ` aria-describedby="${id}-subtitle"` : ''} tabindex="-1">
      <header class="modal__header">
        <div>
          <h2 class="modal__title" id="${id}-title"></h2>
          ${subtitle ? `<p class="modal__subtitle" id="${id}-subtitle"></p>` : ''}
        </div>
        <button type="button" class="btn btn--ghost btn--icon btn--sm" data-modal-close aria-label="Tutup dialog">
          <i data-lucide="x"></i><span class="sr-only">Tutup</span>
        </button>
      </header>
      <div class="modal__body"></div>
      <footer class="modal__footer"></footer>
    </div>`;

  const dialog = backdrop.querySelector('.modal');
  const body = backdrop.querySelector('.modal__body');
  const footerElement = backdrop.querySelector('.modal__footer');
  backdrop.querySelector('.modal__title').textContent = title;
  if (subtitle) {
    backdrop.querySelector('.modal__subtitle').textContent = subtitle;
  }
  setContent(body, content);
  if (footer) {
    setContent(footerElement, footer);
  } else {
    footerElement.hidden = true;
  }

  const controller = {
    id,
    dialog,
    body,
    footer: footerElement,
    options: { closeOnBackdrop, closeOnEscape },
    busy: false,
    closed: false,
    close(result) {
      if (controller.closed) {
        return;
      }
      controller.closed = true;
      backdrop.remove();
      const index = modalStack.indexOf(controller);
      if (index >= 0) {
        modalStack.splice(index, 1);
      }
      if (!modalStack.length) {
        document.body.classList.remove('modal-open');
      }
      if (previousFocus && typeof previousFocus.focus === 'function' && document.contains(previousFocus)) {
        previousFocus.focus();
      }
      if (typeof onClose === 'function') {
        onClose(result);
      }
    },
    /** Saat busy (misalnya menyimpan), modal tidak bisa ditutup dan tombol dinonaktifkan. */
    setBusy(isBusy) {
      controller.busy = Boolean(isBusy);
      dialog.setAttribute('aria-busy', String(controller.busy));
      dialog.querySelectorAll('[data-modal-close]').forEach((button) => {
        button.disabled = controller.busy;
      });
    }
  };

  backdrop.addEventListener('mousedown', (event) => {
    // Hanya klik yang dimulai di latar (bukan seret dari dalam form) yang menutup modal.
    backdrop.dataset.pressStartedOnBackdrop = String(event.target === backdrop);
  });
  backdrop.addEventListener('click', (event) => {
    if (event.target.closest('[data-modal-close]')) {
      if (!controller.busy) {
        controller.close(false);
      }
      return;
    }
    if (event.target === backdrop && backdrop.dataset.pressStartedOnBackdrop !== 'false'
      && controller.options.closeOnBackdrop && !controller.busy) {
      controller.close(false);
    }
  });

  root.append(backdrop);
  modalStack.push(controller);
  document.body.classList.add('modal-open');
  refreshIcons(backdrop);

  const focusTarget = (initialFocus && dialog.querySelector(initialFocus))
    || getFocusable(body)[0]
    || getFocusable(footerElement)[0]
    || dialog;
  focusTarget.focus();

  return controller;
}

/** Menutup semua modal (misalnya saat pindah halaman). */
export function closeAllModals() {
  [...modalStack].reverse().forEach((modal) => modal.close(false));
}

/** Jumlah modal yang sedang terbuka. */
export function getOpenModalCount() {
  return modalStack.length;
}

/**
 * ConfirmationDialog. Mengembalikan Promise<boolean>: true jika pengguna menyetujui.
 * @param {{ title?: string, message: string, confirmLabel?: string, cancelLabel?: string,
 *           variant?: 'danger'|'warning'|'info' }} options
 *
 * Contoh:
 *   if (await confirmDialog({ title: 'Hapus pengukuran?', message: 'Data yang dihapus tidak dapat dikembalikan.' })) { ... }
 */
export function confirmDialog({
  title = 'Konfirmasi',
  message,
  confirmLabel = 'Ya, lanjutkan',
  cancelLabel = 'Batal',
  variant = 'danger'
}) {
  const iconNames = { danger: 'trash-2', warning: 'triangle-alert', info: 'circle-help' };
  const iconClass = variant === 'danger' ? 'confirm-dialog__icon' : `confirm-dialog__icon confirm-dialog__icon--${escapeHtml(variant)}`;

  return new Promise((resolve) => {
    let answered = false;
    const modal = openModal({
      title,
      size: 'sm',
      content: `
        <span class="${iconClass}" aria-hidden="true"><i data-lucide="${iconNames[variant] || 'circle-help'}"></i></span>
        <p class="confirm-dialog__message"></p>`,
      footer: `
        <button type="button" class="btn btn--secondary" data-confirm="no"></button>
        <button type="button" class="btn ${variant === 'danger' ? 'btn--danger' : 'btn--primary'}" data-confirm="yes"></button>`,
      initialFocus: '[data-confirm="no"]',
      onClose: () => {
        if (!answered) {
          answered = true;
          resolve(false);
        }
      }
    });

    modal.body.querySelector('.confirm-dialog__message').textContent = message;
    modal.footer.querySelector('[data-confirm="no"]').textContent = cancelLabel;
    modal.footer.querySelector('[data-confirm="yes"]').textContent = confirmLabel;
    modal.dialog.setAttribute('role', 'alertdialog');

    modal.footer.addEventListener('click', (event) => {
      const button = event.target.closest('[data-confirm]');
      if (!button) {
        return;
      }
      answered = true;
      resolve(button.dataset.confirm === 'yes');
      modal.close(button.dataset.confirm === 'yes');
    });
  });
}

/**
 * Modal berisi form (tambah/edit data).
 * @param {{
 *   title: string, subtitle?: string, size?: 'sm'|'md'|'lg',
 *   fields: string,                 // HTML field, biasanya dari renderFormField()
 *   submitLabel?: string, cancelLabel?: string,
 *   onSubmit: (values: object, context: { form, modal }) => (object|Promise<object>),
 *   onOpen?: (context: { form, modal }) => void
 * }} options
 *
 * onSubmit mengembalikan hasil storage.js:
 *   { ok: true }                       → modal ditutup
 *   { ok: false, errors: {field: msg} } → pesan tampil di bawah field
 *   { ok: false, message }             → pesan tampil di atas form
 */
export function openFormModal({
  title,
  subtitle = '',
  size = 'md',
  fields,
  submitLabel = 'Simpan',
  cancelLabel = 'Batal',
  onSubmit,
  onOpen = null
}) {
  modalCounter += 1;
  const formId = `modal-form-${modalCounter}`;

  const modal = openModal({
    title,
    subtitle,
    size,
    closeOnBackdrop: false,
    content: `
      <div class="mb-4" data-form-alert hidden></div>
      <form id="${formId}" class="form-grid" novalidate>${fields}</form>`,
    footer: `
      <button type="button" class="btn btn--secondary" data-modal-close>${escapeHtml(cancelLabel)}</button>
      <button type="submit" class="btn btn--primary" form="${formId}" data-form-submit>${escapeHtml(submitLabel)}</button>`
  });

  const form = modal.body.querySelector('form');
  const alertBox = modal.body.querySelector('[data-form-alert]');
  const submitButton = modal.footer.querySelector('[data-form-submit]');

  function showFormMessage(message) {
    alertBox.innerHTML = renderAlert('danger', 'Data belum disimpan', message);
    alertBox.hidden = false;
    refreshIcons(alertBox);
  }

  // Pesan error per field hilang saat field diperbaiki.
  form.addEventListener('input', (event) => {
    const name = event.target.name;
    if (name && event.target.getAttribute('aria-invalid') === 'true') {
      event.target.removeAttribute('aria-invalid');
      const errorElement = form.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
      if (errorElement) {
        errorElement.textContent = '';
      }
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (modal.busy) {
      return;
    }
    clearFormErrors(form);
    alertBox.hidden = true;

    modal.setBusy(true);
    submitButton.disabled = true;
    submitButton.classList.add('is-loading');
    try {
      const result = await onSubmit(getFormValues(form), { form, modal });
      if (result && result.ok === false) {
        const unmatched = result.errors ? setFormErrors(form, result.errors) : [];
        const extra = unmatched.map((name) => result.errors[name]).join(' ');
        if (!result.errors || unmatched.length) {
          showFormMessage([result.message, extra].filter(Boolean).join(' '));
        }
        return;
      }
      modal.setBusy(false);
      modal.close(true);
    } catch (error) {
      console.error('[SIPAGI] Form gagal diproses:', error);
      showFormMessage('Terjadi kesalahan saat menyimpan. Muat ulang halaman lalu coba lagi.');
    } finally {
      if (!modal.closed) {
        modal.setBusy(false);
        submitButton.disabled = false;
        submitButton.classList.remove('is-loading');
      }
    }
  });

  if (typeof onOpen === 'function') {
    onOpen({ form, modal });
  }
  return { form, modal };
}
