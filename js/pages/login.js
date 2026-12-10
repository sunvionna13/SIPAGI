/**
 * SIPAGI — pages/login.js
 * ---------------------------------------------------------------------------
 * Halaman login akun demo.
 * - Memvalidasi email dan password sebelum dikirim.
 * - Memakai modul js/auth.js untuk memeriksa akun dan menyimpan sesi.
 * - Menampilkan daftar akun demo yang bisa diisi otomatis.
 * - Tidak ada registrasi mandiri: akun pasien dibuat oleh Administrator / Tenaga Gizi.
 *
 * Jika js/auth.js belum diunggah (sebelum Tahap 2), halaman tetap berfungsi
 * untuk validasi input dan memberi tahu bahwa autentikasi belum aktif.
 */

import {
  navigate,
  loadOptionalModule,
  refreshIcons,
  getRoute,
  canAccessRoute,
  ROLE_LABELS,
  DEFAULT_ROUTE
} from '../router.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROLE_ICONS = {
  admin: 'shield-check',
  nutritionist: 'heart-pulse',
  patient: 'user-round'
};

/* ------------------------------------------------------------------------- */
/* Markup                                                                    */
/* ------------------------------------------------------------------------- */

function getTemplate() {
  return `
    <div class="auth-page">
      <section class="auth-brand" aria-labelledby="auth-brand-title">
        <div class="auth-brand__logo">
          <img src="./assets/logo.svg" alt="" width="44" height="44">
          <span>
            SIPAGI
            <small>Sistem Informasi Pemantauan Status Gizi dan Konseling Gizi</small>
          </span>
        </div>

        <div class="auth-brand__body">
          <span class="auth-brand__eyebrow">
            <i data-lucide="leaf"></i>
            Prototipe akademik · Data dummy
          </span>
          <h1 id="auth-brand-title">Selamat datang di SIPAGI</h1>
          <p class="auth-brand__lead">
            Pantau status gizi, catat asupan makanan, dan kelola konseling gizi
            dalam satu dashboard untuk administrator, tenaga gizi, dan pasien.
          </p>
        </div>

        <div class="auth-brand__showcase">
          <figure class="auth-brand__figure">
            <img
              src="./assets/images/welcome-photo.webp"
              alt="Pemandu SIPAGI berjas kuning mempersilakan pengguna melihat fitur aplikasi"
              width="552"
              height="734"
              decoding="async">
          </figure>

          <div class="auth-brand__aside">
            <ul class="auth-features">
              <li>
                <span class="auth-features__icon"><i data-lucide="activity"></i></span>
                <div>
                  <strong>Pemantauan IMT dewasa</strong>
                  <span class="auth-features__desc">Dihitung otomatis dari setiap pengukuran.</span>
                </div>
              </li>
              <li>
                <span class="auth-features__icon"><i data-lucide="utensils"></i></span>
                <div>
                  <strong>Catatan asupan dan edukasi</strong>
                  <span class="auth-features__desc">Catat makanan harian dan baca materi gizi.</span>
                </div>
              </li>
              <li>
                <span class="auth-features__icon"><i data-lucide="calendar-check"></i></span>
                <div>
                  <strong>Jadwal konseling</strong>
                  <span class="auth-features__desc">Atur jadwal, status, dan catatan sesi.</span>
                </div>
              </li>
            </ul>
            <p class="auth-brand__footer">
              Tugas UAS Sistem Informasi · Bukan rekam medis elektronik dan bukan alat diagnosis klinis.
            </p>
          </div>
        </div>
      </section>

      <section class="auth-panel">
        <div class="auth-card">
          <div class="auth-card__mobile-logo">
            <img src="./assets/logo.svg" alt="" width="40" height="40">
            <span>SIPAGI</span>
          </div>

          <div class="auth-welcome">
            <img
              class="auth-welcome__photo"
              src="./assets/images/welcome-photo.webp"
              alt=""
              width="113"
              height="150"
              decoding="async">
            <div class="auth-welcome__text">
              <strong>Selamat datang di SIPAGI</strong>
              <span>Prototipe pemantauan status gizi dan konseling gizi · Data dummy</span>
            </div>
          </div>

          <header class="auth-card__header">
            <h2 id="login-title">Masuk ke SIPAGI</h2>
            <p>Gunakan salah satu akun demo di bawah untuk mencoba setiap peran.</p>
          </header>

          <div class="alert mb-4" id="login-alert" hidden></div>

          <form id="login-form" class="auth-form" novalidate aria-labelledby="login-title">
            <div class="form-group">
              <label class="form-label" for="login-email">
                Email demo <span class="required" aria-hidden="true">*</span>
              </label>
              <div class="input-group">
                <span class="input-group__icon"><i data-lucide="mail"></i></span>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  class="form-control"
                  autocomplete="username"
                  inputmode="email"
                  placeholder="contoh: admin@sipagi.demo"
                  required
                  aria-describedby="login-email-error">
              </div>
              <p class="form-error" id="login-email-error"></p>
            </div>

            <div class="form-group">
              <label class="form-label" for="login-password">
                Password demo <span class="required" aria-hidden="true">*</span>
              </label>
              <div class="input-group input-group--action">
                <span class="input-group__icon"><i data-lucide="lock"></i></span>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  class="form-control"
                  autocomplete="current-password"
                  placeholder="Masukkan password demo"
                  required
                  aria-describedby="login-password-error">
                <button
                  type="button"
                  class="input-group__action"
                  data-action="toggle-password"
                  aria-controls="login-password"
                  aria-pressed="false"
                  aria-label="Tampilkan password">
                  <i data-lucide="eye"></i>
                  <span class="icon-label-fallback sr-only">Lihat</span>
                </button>
              </div>
              <p class="form-error" id="login-password-error"></p>
            </div>

            <button type="submit" class="btn btn--primary btn--lg btn--block" id="login-submit">
              <i data-lucide="log-in"></i>
              <span>Login</span>
            </button>
          </form>

          <section class="demo-accounts" aria-labelledby="demo-accounts-title">
            <h3 class="demo-accounts__title" id="demo-accounts-title">
              <i data-lucide="key-round"></i>
              Akun demo
            </h3>
            <div id="demo-accounts-content">
              <p class="demo-accounts__empty">Memuat akun demo…</p>
            </div>
          </section>

          <div class="auth-note">
            <p>
              <i data-lucide="user-round"></i>
              <span>Tidak ada registrasi mandiri. Akun pasien dibuat oleh Administrator atau Tenaga Gizi.</span>
            </p>
            <p>
              <i data-lucide="info"></i>
              <span>Pembatasan akses hanya simulasi di browser. Data disimpan di localStorage perangkat ini, bukan di server.</span>
            </p>
          </div>
        </div>
      </section>
    </div>`;
}

/* ------------------------------------------------------------------------- */
/* Validasi                                                                  */
/* ------------------------------------------------------------------------- */

function validateLogin({ email, password }) {
  const errors = {};
  if (!email) {
    errors.email = 'Email wajib diisi.';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Format email tidak valid. Contoh: admin@sipagi.demo';
  }
  if (!password) {
    errors.password = 'Password wajib diisi.';
  }
  return errors;
}

function setFieldError(input, errorElement, message) {
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    errorElement.textContent = message;
  } else {
    input.removeAttribute('aria-invalid');
    errorElement.textContent = '';
  }
}

/* ------------------------------------------------------------------------- */
/* Pesan (alert) di atas form                                                */
/* ------------------------------------------------------------------------- */

const ALERT_ICONS = {
  danger: 'circle-alert',
  warning: 'triangle-alert',
  success: 'circle-check',
  info: 'info'
};

function showAlert(alertElement, variant, title, message) {
  alertElement.className = `alert alert--${variant} mb-4`;
  alertElement.setAttribute('role', variant === 'danger' ? 'alert' : 'status');
  alertElement.replaceChildren();

  const iconWrapper = document.createElement('span');
  iconWrapper.className = 'alert__icon';
  const icon = document.createElement('i');
  icon.setAttribute('data-lucide', ALERT_ICONS[variant] || 'info');
  iconWrapper.append(icon);

  const content = document.createElement('div');
  content.className = 'alert__content';
  const strong = document.createElement('strong');
  strong.textContent = title;
  const paragraph = document.createElement('p');
  paragraph.textContent = message;
  content.append(strong, paragraph);

  alertElement.append(iconWrapper, content);
  alertElement.hidden = false;
  refreshIcons(alertElement);
}

function hideAlert(alertElement) {
  alertElement.hidden = true;
  alertElement.replaceChildren();
}

/* ------------------------------------------------------------------------- */
/* Daftar akun demo                                                          */
/* ------------------------------------------------------------------------- */

function renderDemoAccounts(target, auth) {
  target.replaceChildren();

  if (!auth || typeof auth.getDemoAccounts !== 'function') {
    const info = document.createElement('p');
    info.className = 'demo-accounts__empty';
    info.textContent = 'Daftar akun demo akan tampil setelah file data dan autentikasi (Tahap 2) diunggah.';
    target.append(info);
    return;
  }

  let accounts = [];
  try {
    accounts = auth.getDemoAccounts() || [];
  } catch (error) {
    console.error('[SIPAGI] Akun demo gagal dibaca:', error);
  }

  if (!accounts.length) {
    const info = document.createElement('p');
    info.className = 'demo-accounts__empty';
    info.textContent = 'Tidak ada akun demo aktif yang ditemukan. Hubungi administrator demo atau hapus data situs di browser untuk memulihkan data awal.';
    target.append(info);
    return;
  }

  const list = document.createElement('ul');
  list.className = 'demo-accounts__list';

  accounts.forEach((account) => {
    const item = document.createElement('li');
    item.className = 'demo-account';

    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    const avatarIcon = document.createElement('i');
    avatarIcon.setAttribute('data-lucide', ROLE_ICONS[account.role] || 'user-round');
    avatar.append(avatarIcon);

    const body = document.createElement('div');
    body.className = 'demo-account__body';

    const name = document.createElement('span');
    name.className = 'demo-account__name';
    name.textContent = `${ROLE_LABELS[account.role] || account.role} — ${account.name}`;

    const email = document.createElement('span');
    email.className = 'demo-account__credential';
    email.textContent = `Email: ${account.email}`;

    const password = document.createElement('span');
    password.className = 'demo-account__credential';
    password.textContent = `Password: ${account.password}`;

    body.append(name, email, password);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn--soft btn--sm';
    button.dataset.action = 'use-demo-account';
    button.dataset.email = account.email;
    button.dataset.password = account.password;
    button.setAttribute('aria-label', `Gunakan akun demo ${ROLE_LABELS[account.role] || account.role} ${account.name}`);
    button.textContent = 'Gunakan';

    item.append(avatar, body, button);
    list.append(item);
  });

  target.append(list);
}

/* ------------------------------------------------------------------------- */
/* Render halaman                                                            */
/* ------------------------------------------------------------------------- */

export async function render(container, { params }) {
  container.innerHTML = getTemplate();

  const form = container.querySelector('#login-form');
  const emailInput = container.querySelector('#login-email');
  const passwordInput = container.querySelector('#login-password');
  const emailError = container.querySelector('#login-email-error');
  const passwordError = container.querySelector('#login-password-error');
  const submitButton = container.querySelector('#login-submit');
  const alertElement = container.querySelector('#login-alert');
  const demoTarget = container.querySelector('#demo-accounts-content');

  // Muat modul autentikasi (jika sudah tersedia) untuk daftar akun demo.
  const auth = await loadOptionalModule('auth.js');
  renderDemoAccounts(demoTarget, auth);
  refreshIcons(container);

  function setLoading(isLoading) {
    submitButton.disabled = isLoading;
    submitButton.classList.toggle('is-loading', isLoading);
    submitButton.setAttribute('aria-busy', String(isLoading));
  }

  function togglePasswordVisibility(button) {
    const willShow = passwordInput.type === 'password';
    passwordInput.type = willShow ? 'text' : 'password';
    button.setAttribute('aria-pressed', String(willShow));
    button.setAttribute('aria-label', willShow ? 'Sembunyikan password' : 'Tampilkan password');
    button.innerHTML = `
      <i data-lucide="${willShow ? 'eye-off' : 'eye'}"></i>
      <span class="icon-label-fallback sr-only">${willShow ? 'Tutup' : 'Lihat'}</span>`;
    refreshIcons(button);
  }

  function fillDemoAccount(button) {
    emailInput.value = button.dataset.email || '';
    passwordInput.value = button.dataset.password || '';
    setFieldError(emailInput, emailError, '');
    setFieldError(passwordInput, passwordError, '');
    hideAlert(alertElement);
    submitButton.focus();
  }

  /** Menentukan halaman tujuan setelah login: halaman yang tadi diminta, jika boleh diakses. */
  function resolveRedirect(session) {
    const requested = params ? params.get('redirect') : '';
    const requestedRoute = requested ? getRoute(requested) : null;
    if (requestedRoute && !requestedRoute.public && session && canAccessRoute(requestedRoute, session.role)) {
      return requestedRoute.name;
    }
    return DEFAULT_ROUTE;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    hideAlert(alertElement);

    const values = {
      email: emailInput.value.trim(),
      password: passwordInput.value
    };
    const errors = validateLogin(values);
    setFieldError(emailInput, emailError, errors.email);
    setFieldError(passwordInput, passwordError, errors.password);

    if (errors.email) {
      emailInput.focus();
      return;
    }
    if (errors.password) {
      passwordInput.focus();
      return;
    }

    setLoading(true);
    try {
      const authModule = await loadOptionalModule('auth.js');
      if (!authModule || typeof authModule.login !== 'function') {
        showAlert(
          alertElement,
          'warning',
          'Autentikasi belum aktif',
          'Isian sudah valid, tetapi file js/auth.js belum tersedia. Login akan berfungsi setelah file Tahap 2 diunggah.'
        );
        return;
      }

      const result = await authModule.login(values.email, values.password);
      if (!result || !result.success) {
        showAlert(
          alertElement,
          'danger',
          'Login gagal',
          (result && result.message) || 'Email atau password demo tidak sesuai.'
        );
        passwordInput.focus();
        passwordInput.select();
        return;
      }

      navigate(resolveRedirect(result.session), {}, { replace: true });
    } catch (error) {
      console.error('[SIPAGI] Login gagal diproses:', error);
      showAlert(alertElement, 'danger', 'Terjadi kesalahan', 'Login tidak dapat diproses. Muat ulang halaman lalu coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  // Semua event dipasang pada elemen halaman ini saja. Elemen dibuat baru setiap
  // kali halaman login dibuka, sehingga listener tidak pernah terpasang ganda.
  form.addEventListener('submit', handleSubmit);

  form.addEventListener('input', (event) => {
    if (event.target === emailInput) {
      setFieldError(emailInput, emailError, '');
    } else if (event.target === passwordInput) {
      setFieldError(passwordInput, passwordError, '');
    }
  });

  container.addEventListener('click', (event) => {
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement || !container.contains(actionElement)) {
      return;
    }
    if (actionElement.dataset.action === 'toggle-password') {
      togglePasswordVisibility(actionElement);
    } else if (actionElement.dataset.action === 'use-demo-account') {
      fillDemoAccount(actionElement);
    }
  });
}
