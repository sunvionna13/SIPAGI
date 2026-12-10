/**
 * SIPAGI — components/notification.js
 * ---------------------------------------------------------------------------
 * Notifikasi singkat (toast) di pojok kanan bawah (di HP: bawah layar).
 *
 * Pemakaian:
 *   import { notify } from '../components/notification.js';
 *   notify.success('Data pengukuran berhasil disimpan.');
 *   notify.error('Data gagal disimpan.');
 *
 * Toast hilang otomatis; jeda saat disorot mouse atau difokus keyboard.
 * Memakai wadah #toast-root dari index.html (aria-live="polite").
 */

import { refreshIcons } from '../router.js';

const MAX_VISIBLE_TOASTS = 4;
const DEFAULT_DURATION = 4500;

const TOAST_ICONS = {
  success: 'circle-check',
  danger: 'circle-alert',
  warning: 'triangle-alert',
  info: 'info'
};

const DEFAULT_TITLES = {
  success: 'Berhasil',
  danger: 'Gagal',
  warning: 'Perhatian',
  info: 'Informasi'
};

function getContainer() {
  let container = document.getElementById('toast-root');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-root';
    container.className = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.append(container);
  }
  return container;
}

function removeToast(toast) {
  if (!toast || toast.dataset.leaving === 'true') {
    return;
  }
  toast.dataset.leaving = 'true';
  window.clearTimeout(Number(toast.dataset.timer));
  toast.classList.add('is-leaving');
  window.setTimeout(() => toast.remove(), 220);
}

/**
 * Menampilkan toast.
 * @param {{ type?: 'success'|'danger'|'warning'|'info', title?: string, message?: string, duration?: number }} options
 *   duration 0 = tidak hilang otomatis.
 * @returns {HTMLElement} elemen toast
 */
export function showToast({ type = 'info', title = '', message = '', duration = DEFAULT_DURATION } = {}) {
  const variant = TOAST_ICONS[type] ? type : 'info';
  const container = getContainer();

  // Batasi jumlah toast agar layar tidak penuh.
  const existing = container.querySelectorAll('.toast:not(.is-leaving)');
  if (existing.length >= MAX_VISIBLE_TOASTS) {
    removeToast(existing[0]);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast--${variant}`;
  toast.setAttribute('role', variant === 'danger' ? 'alert' : 'status');

  const iconWrapper = document.createElement('span');
  iconWrapper.className = 'toast__icon';
  iconWrapper.setAttribute('aria-hidden', 'true');
  const iconElement = document.createElement('i');
  iconElement.setAttribute('data-lucide', TOAST_ICONS[variant]);
  iconWrapper.append(iconElement);

  const content = document.createElement('div');
  content.className = 'toast__content';
  const titleElement = document.createElement('strong');
  titleElement.className = 'toast__title';
  titleElement.textContent = title || DEFAULT_TITLES[variant];
  content.append(titleElement);
  if (message) {
    const messageElement = document.createElement('p');
    messageElement.className = 'toast__message';
    messageElement.textContent = message;
    content.append(messageElement);
  }

  const closeButton = document.createElement('button');
  closeButton.type = 'button';
  closeButton.className = 'toast__close';
  closeButton.setAttribute('aria-label', 'Tutup notifikasi');
  closeButton.textContent = '×';
  closeButton.addEventListener('click', () => removeToast(toast));

  toast.append(iconWrapper, content, closeButton);
  container.append(toast);
  refreshIcons(toast);

  if (duration > 0) {
    let remaining = duration;
    let startedAt = Date.now();

    const start = () => {
      startedAt = Date.now();
      toast.dataset.timer = String(window.setTimeout(() => removeToast(toast), remaining));
    };
    const pause = () => {
      window.clearTimeout(Number(toast.dataset.timer));
      remaining = Math.max(1000, remaining - (Date.now() - startedAt));
    };

    toast.addEventListener('mouseenter', pause);
    toast.addEventListener('mouseleave', start);
    toast.addEventListener('focusin', pause);
    toast.addEventListener('focusout', start);
    start();
  }

  return toast;
}

/** Pintasan per jenis notifikasi. */
export const notify = Object.freeze({
  success: (message, title = DEFAULT_TITLES.success) => showToast({ type: 'success', title, message }),
  error: (message, title = DEFAULT_TITLES.danger) => showToast({ type: 'danger', title, message, duration: 7000 }),
  warning: (message, title = DEFAULT_TITLES.warning) => showToast({ type: 'warning', title, message, duration: 6000 }),
  info: (message, title = DEFAULT_TITLES.info) => showToast({ type: 'info', title, message })
});

/**
 * Menampilkan hasil operasi storage.js secara otomatis.
 * @param {{ ok: boolean, message?: string }} result
 * @param {string} successMessage - pesan jika berhasil (default: result.message)
 */
export function notifyResult(result, successMessage = '') {
  if (result && result.ok) {
    notify.success(successMessage || result.message || 'Perubahan berhasil disimpan.');
  } else {
    notify.error((result && result.message) || 'Perubahan gagal disimpan.');
  }
}

/** Menghapus semua toast (misalnya saat logout). */
export function clearToasts() {
  getContainer().querySelectorAll('.toast').forEach(removeToast);
}
