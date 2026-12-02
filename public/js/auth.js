'use strict';

const $ = (id) => document.getElementById(id);
const alertBox = $('form-alert');
const submitBtn = $('submit-btn');
const params = new URLSearchParams(location.search);

// Redirection après connexion : uniquement vers une page locale
function safeNext() {
  const next = params.get('next') || '';
  return /^[a-z0-9_-]+\.html(\?[\w=&%.-]*)?(#[\w-]*)?$/i.test(next) ? next : 'index.html';
}
const next = params.get('next');
if (next) for (const id of ['to-signup', 'to-login']) { const l = $(id); if (l) l.href += '?next=' + encodeURIComponent(next); }

const showError = (msg) => { alertBox.textContent = msg; alertBox.classList.add('show'); };
const setInvalid = (input, bad) => { input.closest('.field').classList.toggle('invalid', bad); return bad; };

// Afficher / masquer le mot de passe
document.querySelectorAll('.pw-toggle').forEach((btn) => btn.addEventListener('click', () => {
  const input = $(btn.dataset.pw);
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  btn.firstElementChild.className = `fa-regular ${show ? 'fa-eye-slash' : 'fa-eye'}`;
}));

async function submit(path, body) {
  alertBox.classList.remove('show');
  submitBtn.disabled = true;
  const label = submitBtn.textContent;
  submitBtn.textContent = 'Veuillez patienter…';
  try {
    const res = await fetch('/api' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Une erreur est survenue.');
    location.href = safeNext();
  } catch (e) {
    showError(e.message === 'Failed to fetch' ? 'Impossible de joindre le serveur.' : e.message);
    submitBtn.disabled = false;
    submitBtn.textContent = label;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USER_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;

const login = $('loginForm');
if (login) login.addEventListener('submit', (e) => {
  e.preventDefault();
  const email = $('loginEmail'), pw = $('loginPassword');
  const bad = [setInvalid(email, !EMAIL_RE.test(email.value.trim())), setInvalid(pw, !pw.value)].some(Boolean);
  if (!bad) submit('/auth/login', { email: email.value.trim(), password: pw.value });
});

const signup = $('signupForm');
if (signup) {
  const pw = $('signupPassword');
  pw.addEventListener('input', () => {
    const v = pw.value;
    const score = v.length < 8 ? (v.length ? 1 : 0) : 1 + /[A-Z]/.test(v) + /\d/.test(v) + /[^\w\s]/.test(v);
    $('strength').dataset.s = Math.min(score, 4);
  });
  signup.addEventListener('submit', (e) => {
    e.preventDefault();
    const u = $('signupUsername'), em = $('signupEmail'), cf = $('confirmPassword');
    const bad = [
      setInvalid(u, !USER_RE.test(u.value.trim())),
      setInvalid(em, !EMAIL_RE.test(em.value.trim())),
      setInvalid(pw, pw.value.length < 8),
      setInvalid(cf, cf.value !== pw.value),
    ].some(Boolean);
    if (bad) return;
    if (!$('terms').checked) return showError("Vous devez accepter les conditions d'utilisation.");
    submit('/auth/register', { username: u.value.trim(), email: em.value.trim(), password: pw.value });
  });
}

// Déjà connecté ? Aller directement à la destination.
fetch('/api/me', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => { if (d.user) location.replace(safeNext()); }).catch(() => {});
