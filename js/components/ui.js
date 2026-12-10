/**
 * SIPAGI — components/ui.js
 * ---------------------------------------------------------------------------
 * Komponen tampilan kecil yang dipakai ulang di semua halaman.
 * Fungsi render*() mengembalikan teks HTML; semua teks dinamis di-escape.
 *
 * Komponen:
 *   icon, renderButton, renderPageHeader, renderStatCard, renderStatusBadge,
 *   renderEmptyState, renderLoadingState, renderErrorState, renderAlert,
 *   renderSearchInput, renderFilterControl, renderFormField, renderChartFallback
 * Bantuan form:
 *   getFormValues, setFormErrors, clearFormErrors
 */

import { escapeHtml } from '../utils.js';

/* ------------------------------------------------------------------------- */
/* Dasar                                                                     */
/* ------------------------------------------------------------------------- */

/** Elemen ikon Lucide. Diubah menjadi SVG oleh refreshIcons(). */
export function icon(name) {
  return `<i data-lucide="${escapeHtml(name)}"></i>`;
}

/** Atribut tambahan dari objek, misalnya { 'data-id': 'u1' } → ' data-id="u1"'. */
function attributes(attrs = {}) {
  return Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== null && value !== false)
    .map(([key, value]) => (value === true ? ` ${escapeHtml(key)}` : ` ${escapeHtml(key)}="${escapeHtml(value)}"`))
    .join('');
}

/**
 * Tombol atau tautan bergaya tombol.
 * @param {{ label: string, icon?: string, variant?: string, size?: 'sm'|'lg',
 *           action?: string, href?: string, type?: string, iconOnly?: boolean,
 *           disabled?: boolean, attrs?: object }} options
 *   action → atribut data-action (ditangani halaman dengan event delegation).
 */
export function renderButton({
  label,
  icon: iconName = '',
  variant = 'secondary',
  size = '',
  action = '',
  href = '',
  type = 'button',
  iconOnly = false,
  disabled = false,
  attrs = {}
}) {
  const classes = ['btn', `btn--${variant}`];
  if (size) {
    classes.push(`btn--${size}`);
  }
  if (iconOnly) {
    classes.push('btn--icon');
  }
  const content = `${iconName ? icon(iconName) : ''}${iconOnly
    ? `<span class="sr-only">${escapeHtml(label)}</span>`
    : `<span>${escapeHtml(label)}</span>`}`;
  const common = {
    class: classes.join(' '),
    'data-action': action || undefined,
    title: iconOnly ? label : undefined,
    'aria-label': iconOnly ? label : undefined,
    ...attrs
  };

  if (href) {
    return `<a${attributes({ ...common, href, 'aria-disabled': disabled ? 'true' : undefined })}>${content}</a>`;
  }
  return `<button${attributes({ ...common, type, disabled })}>${content}</button>`;
}

/**
 * Header halaman: judul, deskripsi, dan tombol aksi.
 * @param {{ title: string, description?: string, actions?: object[] }} options
 */
export function renderPageHeader({ title, description = '', actions = [] }) {
  return `
    <div class="page-header">
      <div class="page-header__text">
        <h2>${escapeHtml(title)}</h2>
        ${description ? `<p>${escapeHtml(description)}</p>` : ''}
      </div>
      ${actions.length ? `<div class="page-header__actions">${actions.map(renderButton).join('')}</div>` : ''}
    </div>`;
}

/* ------------------------------------------------------------------------- */
/* StatCard & StatusBadge                                                    */
/* ------------------------------------------------------------------------- */

/**
 * Kartu statistik.
 * @param {{ label: string, value: string|number, icon?: string,
 *           variant?: 'primary'|'success'|'warning'|'danger'|'neutral'|'info', meta?: string }} options
 */
export function renderStatCard({ label, value, icon: iconName = 'activity', variant = 'primary', meta = '' }) {
  const iconClass = variant === 'primary' ? 'stat-card__icon' : `stat-card__icon stat-card__icon--${escapeHtml(variant)}`;
  return `
    <article class="stat-card">
      <span class="${iconClass}" aria-hidden="true">${icon(iconName)}</span>
      <div class="stat-card__body">
        <p class="stat-card__label">${escapeHtml(label)}</p>
        <p class="stat-card__value">${escapeHtml(value)}</p>
        ${meta ? `<p class="stat-card__meta">${escapeHtml(meta)}</p>` : ''}
      </div>
    </article>`;
}

/**
 * Badge status berwarna.
 * variant: 'success' (hijau, normal/berhasil), 'warning' (kuning/oranye, perhatian),
 *          'danger' (merah, berisiko), 'neutral' (abu-abu), 'info' (biru), 'primary' (teal).
 */
export function renderStatusBadge(label, variant = 'neutral', { plain = false } = {}) {
  return `<span class="badge badge--${escapeHtml(variant)}${plain ? ' badge--plain' : ''}">${escapeHtml(label)}</span>`;
}

/* ------------------------------------------------------------------------- */
/* EmptyState, LoadingState, ErrorState, Alert                               */
/* ------------------------------------------------------------------------- */

/**
 * Tampilan saat data kosong.
 * @param {{ icon?: string, title: string, text?: string, variant?: string,
 *           action?: object, card?: boolean }} options  action = opsi renderButton
 */
export function renderEmptyState({ icon: iconName = 'inbox', title, text = '', variant = '', action = null, card = false }) {
  const classes = ['empty-state'];
  if (variant) {
    classes.push(`empty-state--${escapeHtml(variant)}`);
  }
  if (card) {
    classes.push('card');
  }
  return `
    <div class="${classes.join(' ')}" role="status">
      <span class="empty-state__icon" aria-hidden="true">${icon(iconName)}</span>
      <h3 class="empty-state__title">${escapeHtml(title)}</h3>
      ${text ? `<p class="empty-state__text">${escapeHtml(text)}</p>` : ''}
      ${action ? `<div class="empty-state__actions">${renderButton({ variant: 'primary', ...action })}</div>` : ''}
    </div>`;
}

/** Tampilan saat memuat. */
export function renderLoadingState(text = 'Memuat data…') {
  return `
    <div class="loading-state" role="status">
      <div class="spinner" aria-hidden="true"></div>
      <span>${escapeHtml(text)}</span>
    </div>`;
}

/** Tampilan saat terjadi kesalahan. */
export function renderErrorState({ title = 'Terjadi kesalahan', text = 'Data tidak dapat ditampilkan. Muat ulang halaman lalu coba lagi.', action = null } = {}) {
  return renderEmptyState({ icon: 'triangle-alert', title, text, variant: 'danger', action });
}

const ALERT_ICONS = {
  success: 'circle-check',
  warning: 'triangle-alert',
  danger: 'circle-alert',
  info: 'info',
  neutral: 'info'
};

/** Pesan di dalam halaman/form. */
export function renderAlert(variant, title, message = '') {
  return `
    <div class="alert alert--${escapeHtml(variant)}" role="${variant === 'danger' ? 'alert' : 'status'}">
      <span class="alert__icon" aria-hidden="true">${icon(ALERT_ICONS[variant] || 'info')}</span>
      <div class="alert__content">
        ${title ? `<strong>${escapeHtml(title)}</strong>` : ''}
        ${message ? `<p>${escapeHtml(message)}</p>` : ''}
      </div>
    </div>`;
}

/** Pengganti grafik jika Chart.js gagal dimuat atau data belum ada. */
export function renderChartFallback(message = 'Grafik tidak dapat ditampilkan.') {
  return `
    <div class="chart-fallback" role="status">
      ${icon('chart-no-axes-column')}
      <span>${escapeHtml(message)}</span>
    </div>`;
}

/* ------------------------------------------------------------------------- */
/* SearchInput & FilterControl                                               */
/* ------------------------------------------------------------------------- */

/**
 * Kotak pencarian berlabel.
 * @param {{ id: string, label?: string, placeholder?: string, value?: string, grow?: boolean }} options
 */
export function renderSearchInput({ id, label = 'Search', placeholder = 'Cari…', value = '', grow = true }) {
  return `
    <div class="filter-bar__item${grow ? ' filter-bar__item--grow' : ''}">
      <label class="filter-bar__label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>
      <div class="search-input">
        <span class="search-input__icon" aria-hidden="true">${icon('search')}</span>
        <input type="search" class="form-control" id="${escapeHtml(id)}" name="${escapeHtml(id)}"
          placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(value)}" autocomplete="off">
      </div>
    </div>`;
}

/** Elemen <option> dari daftar { value, label }. */
export function renderOptions(options, selectedValue = '') {
  return options.map((option) => {
    const value = typeof option === 'string' ? option : option.value;
    const label = typeof option === 'string' ? option : option.label;
    return `<option value="${escapeHtml(value)}"${String(value) === String(selectedValue) ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
}

/**
 * Filter berupa dropdown.
 * @param {{ id: string, label: string, options: object[], value?: string, allLabel?: string }} options
 *   allLabel → opsi pertama bernilai '' (misalnya "Semua peran"). Kosongkan untuk tanpa opsi "semua".
 */
export function renderFilterControl({ id, label, options, value = '', allLabel = 'Semua' }) {
  return `
    <div class="filter-bar__item">
      <label class="filter-bar__label" for="${escapeHtml(id)}">${escapeHtml(label)}</label>
      <select class="form-control" id="${escapeHtml(id)}" name="${escapeHtml(id)}">
        ${allLabel ? `<option value="">${escapeHtml(allLabel)}</option>` : ''}
        ${renderOptions(options, value)}
      </select>
    </div>`;
}

/* ------------------------------------------------------------------------- */
/* Field form                                                                */
/* ------------------------------------------------------------------------- */

/**
 * Satu field form lengkap: label, input, petunjuk, dan tempat pesan error.
 * @param {{
 *   name: string, label: string, type?: 'text'|'email'|'password'|'date'|'time'|'number'|'tel'|'select'|'textarea',
 *   value?: any, required?: boolean, options?: object[], placeholder?: string, hint?: string,
 *   min?: any, max?: any, step?: any, rows?: number, full?: boolean,
 *   disabled?: boolean, readonly?: boolean, inputmode?: string, autocomplete?: string, idPrefix?: string
 * }} field
 */
export function renderFormField({
  name,
  label,
  type = 'text',
  value = '',
  required = false,
  options = [],
  placeholder = '',
  hint = '',
  min,
  max,
  step,
  rows = 4,
  full = false,
  disabled = false,
  readonly = false,
  inputmode,
  autocomplete,
  idPrefix = 'field'
}) {
  const id = `${idPrefix}-${name}`;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [hint ? hintId : '', errorId].filter(Boolean).join(' ');
  const common = {
    id,
    name,
    class: 'form-control',
    'aria-describedby': describedBy,
    'aria-required': required ? 'true' : undefined,
    disabled,
    readonly
  };

  let control = '';
  if (type === 'select') {
    control = `<select${attributes(common)}>
        <option value="">${escapeHtml(placeholder || `Pilih ${label.toLowerCase()}`)}</option>
        ${renderOptions(options, value)}
      </select>`;
  } else if (type === 'textarea') {
    control = `<textarea${attributes({ ...common, rows, placeholder: placeholder || undefined })}>${escapeHtml(value)}</textarea>`;
  } else {
    control = `<input${attributes({
      ...common,
      type,
      value: value ?? '',
      placeholder: placeholder || undefined,
      min,
      max,
      step,
      inputmode,
      autocomplete
    })}>`;
  }

  return `
    <div class="form-group${full ? ' form-group--full' : ''}">
      <label class="form-label" for="${escapeHtml(id)}">
        ${escapeHtml(label)}${required ? ' <span class="required" aria-hidden="true">*</span>' : ''}
      </label>
      ${control}
      ${hint ? `<p class="form-hint" id="${escapeHtml(hintId)}">${escapeHtml(hint)}</p>` : ''}
      <p class="form-error" id="${escapeHtml(errorId)}" data-error-for="${escapeHtml(name)}"></p>
    </div>`;
}

/* ------------------------------------------------------------------------- */
/* Bantuan form                                                              */
/* ------------------------------------------------------------------------- */

/** Mengambil nilai form sebagai objek. Teks dipangkas spasinya. */
export function getFormValues(form) {
  const values = {};
  new FormData(form).forEach((value, key) => {
    values[key] = typeof value === 'string' ? value.trim() : value;
  });
  return values;
}

/** Menghapus semua pesan error pada form. */
export function clearFormErrors(form) {
  form.querySelectorAll('[aria-invalid="true"]').forEach((element) => element.removeAttribute('aria-invalid'));
  form.querySelectorAll('[data-error-for]').forEach((element) => {
    element.textContent = '';
  });
}

/**
 * Menampilkan pesan error per field, lalu memfokuskan field pertama yang salah.
 * @param {HTMLFormElement} form
 * @param {Object<string,string>} errors - misalnya { email: 'Format email tidak valid.' }
 * @returns {string[]} nama field yang error tetapi tidak ada di form
 */
export function setFormErrors(form, errors = {}) {
  clearFormErrors(form);
  const unmatched = [];
  let firstInvalid = null;

  Object.entries(errors).forEach(([name, message]) => {
    const field = form.elements.namedItem(name);
    const errorElement = form.querySelector(`[data-error-for="${CSS.escape(name)}"]`);
    if (field && errorElement) {
      const input = field instanceof RadioNodeList ? field[0] : field;
      input.setAttribute('aria-invalid', 'true');
      errorElement.textContent = message;
      firstInvalid = firstInvalid || input;
    } else {
      unmatched.push(name);
    }
  });

  if (firstInvalid && typeof firstInvalid.focus === 'function') {
    firstInvalid.focus();
  }
  return unmatched;
}
