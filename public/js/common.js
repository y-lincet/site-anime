'use strict';

/* Helpers partagés : API, header, cartes, etc. */

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, { method = 'GET', body } = {}) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + path, opts);
  } catch {
    throw new Error('Impossible de joindre le serveur.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Une erreur est survenue.');
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(message, type = 'ok') {
  let box = document.querySelector('.toast');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toast';
    box.setAttribute('role', 'status');
    document.body.appendChild(box);
  }
  box.className = 'toast' + (type === 'error' ? ' error' : '');
  box.innerHTML = `<i class="fa-solid ${type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check'}"></i><span>${esc(message)}</span>`;
  requestAnimationFrame(() => box.classList.add('show'));
  clearTimeout(toast._t);
  toast._t = setTimeout(() => box.classList.remove('show'), 2800);
}

function relTime(iso) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  if (diff < 86400 * 30) {
    const d = Math.floor(diff / 86400);
    return `il y a ${d} jour${d > 1 ? 's' : ''}`;
  }
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
const hueOf = (str) => { let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

/* icônes + couleurs par genre */
const GENRES = {
  Action: { icon: 'fa-fire', h: 8 }, Aventure: { icon: 'fa-compass', h: 32 }, Comédie: { icon: 'fa-face-laugh-beam', h: 48 },
  Drame: { icon: 'fa-masks-theater', h: 330 }, Fantastique: { icon: 'fa-wand-sparkles', h: 270 }, Horreur: { icon: 'fa-ghost', h: 350 },
  Psychologique: { icon: 'fa-brain', h: 300 }, Surnaturel: { icon: 'fa-moon', h: 245 }, Thriller: { icon: 'fa-user-secret', h: 215 },
  'Science-fiction': { icon: 'fa-rocket', h: 190 }, Sport: { icon: 'fa-basketball', h: 24 }, Romance: { icon: 'fa-heart', h: 340 },
  Musique: { icon: 'fa-music', h: 160 }, Mystère: { icon: 'fa-magnifying-glass', h: 225 }, 'Tranche de vie': { icon: 'fa-mug-hot', h: 95 },
};
const genreMeta = (g) => GENRES[g] || { icon: 'fa-clapperboard', h: hueOf(g) };

/* ---------- État global ---------- */
const App = { user: null, favorites: new Set(), animes: [], byId: new Map(), notifs: { items: [], unread: 0, guest: true } };

async function loadApp() {
  const [animes, me] = await Promise.all([api('/animes'), api('/me')]);
  App.animes = animes;
  App.byId = new Map(animes.map((a) => [a.id, a]));
  App.user = me.user;
  if (App.user) {
    try { App.favorites = new Set(await api('/favorites')); } catch { App.favorites = new Set(); }
  }
  try { App.notifs = await api('/notifications'); } catch { /* notifications facultatives */ }
  return App;
}

const currentPage = () => location.pathname.replace(/^\//, '') || 'index.html';
function goLogin() {
  location.href = 'connexion.html?next=' + encodeURIComponent(currentPage() + location.search);
}

async function toggleFavorite(id) {
  if (!App.user) { goLogin(); return null; }
  const isFav = App.favorites.has(id);
  try {
    await api('/favorites/' + encodeURIComponent(id), { method: isFav ? 'DELETE' : 'PUT' });
    if (isFav) App.favorites.delete(id); else App.favorites.add(id);
    toast(isFav ? 'Retiré de Ma liste' : 'Ajouté à Ma liste');
    return !isFav;
  } catch (e) {
    toast(e.message, 'error');
    return isFav;
  }
}

/* ---------- Composants visuels ---------- */
function starsHTML(value) {
  return `<span class="stars" style="--v:${Number(value) || 0}" role="img" aria-label="Note : ${(Number(value) || 0).toFixed(1)} sur 5"></span>`;
}

function artHTML(a) {
  if (a.poster) return `<img src="${esc(a.poster)}" alt="${esc(a.title)}" loading="lazy" decoding="async">`;
  const ini = a.title.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('');
  return `<div class="cover" style="--h:${(genreMeta(a.genres[0]).h + (hueOf(a.id) % 90) - 45 + 360) % 360}" data-ini="${esc(ini)}" role="img" aria-label="${esc(a.title)}">
    <span class="cover-tag">${esc(a.genres[0])}</span><span class="cover-title">${esc(a.title)}</span></div>`;
}

function animeCard(a, { wide = false } = {}) {
  const fav = App.favorites.has(a.id);
  return `<article class="card${wide ? ' wide' : ''}">
    <a href="view.html?id=${encodeURIComponent(a.id)}" aria-label="${esc(a.title)}">
      <div class="card-art">
        ${artHTML(a)}
        ${a.isNew ? '<span class="chip-new">Nouveau</span>' : ''}
        <span class="chip-rating"><i class="fa-solid fa-star"></i>${a.rating.toFixed(1)}</span>
        <div class="card-hover"><span class="play-circle"><i class="fa-solid fa-play"></i></span></div>
      </div>
      <div class="card-info"><h3>${esc(a.title)}</h3><p>${a.year} · ${esc(a.age)} · ${esc(a.genres[0])}</p></div>
    </a>
    <button class="card-fav${fav ? ' active' : ''}" data-fav="${esc(a.id)}" aria-label="${fav ? 'Retirer de' : 'Ajouter à'} Ma liste" aria-pressed="${fav}">
      <i class="fa-${fav ? 'solid' : 'regular'} fa-heart"></i></button>
  </article>`;
}

function topCard(a, rank) {
  return `<div class="top-card${rank > 9 ? ' double' : ''}"><span class="top-num" aria-hidden="true">${rank}</span>${animeCard(a)}</div>`;
}

function railHTML(id, cards) {
  return `<div class="rail" id="${id}"><button class="rail-btn prev" aria-label="Précédent"><i class="fa-solid fa-chevron-left"></i></button>
    <div class="rail-track">${cards}</div>
    <button class="rail-btn next" aria-label="Suivant"><i class="fa-solid fa-chevron-right"></i></button></div>`;
}

function sectionHTML({ id, title, subtitle, link, linkLabel = 'Voir tout', body }) {
  return `<section class="section" ${id ? `id="${id}"` : ''}><div class="wrap">
    <div class="section-head"><div><h2>${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ''}</div>
    ${link ? `<a class="see-all" href="${link}">${linkLabel} <i class="fa-solid fa-arrow-right"></i></a>` : ''}</div>${body}</div></section>`;
}

// Flèches des rails + cœur des cartes
document.addEventListener('click', async (e) => {
  const rb = e.target.closest('.rail-btn');
  if (rb) {
    const track = rb.parentElement.querySelector('.rail-track');
    track.scrollBy({ left: (rb.classList.contains('next') ? 1 : -1) * track.clientWidth * 0.85, behavior: 'smooth' });
    return;
  }
  const btn = e.target.closest('button[data-fav]');
  if (!btn) return;
  e.preventDefault();
  e.stopPropagation();
  const state = await toggleFavorite(btn.dataset.fav);
  if (state === null) return;
  document.querySelectorAll(`button[data-fav="${CSS.escape(btn.dataset.fav)}"]`).forEach((b) => {
    b.classList.toggle('active', state);
    b.setAttribute('aria-pressed', state);
    const i = b.querySelector('i');
    if (i) i.className = `fa-${state ? 'solid' : 'regular'} fa-heart`;
  });
  if (typeof window.onFavoritesChanged === 'function') window.onFavoritesChanged(btn.dataset.fav, state);
});

/* ---------- Navbar ---------- */
function navLinks() {
  const p = new URLSearchParams(location.search);
  const page = currentPage();
  const hash = location.hash;
  const items = [
    { href: 'index.html', label: 'Accueil', icon: 'fa-house', active: page === 'index.html' && !['#top', '#jeux'].includes(hash) },
    { href: 'catalogue.html', label: 'Catalogue', icon: 'fa-compass', active: page === 'catalogue.html' && p.get('sort') !== 'new' },
    { href: 'catalogue.html?sort=new', label: 'Nouveautés', icon: 'fa-wand-magic-sparkles', active: page === 'catalogue.html' && p.get('sort') === 'new' },
    { href: 'index.html#top', label: 'Top 10', icon: 'fa-ranking-star', active: page === 'index.html' && hash === '#top' },
    { href: 'index.html#jeux', label: 'Jeux', icon: 'fa-gamepad', active: page === 'index.html' && hash === '#jeux' },
  ];
  return items;
}

function thumbFor(a, round) {
  if (!a) return `<div class="notif-thumb round"><i class="fa-solid fa-bell"></i></div>`;
  return `<div class="notif-thumb">${artHTML(a)}</div>`;
}

function renderNotifs() {
  const list = document.getElementById('notif-list');
  const badge = document.getElementById('notif-badge');
  if (!list) return;
  const { items, unread, guest } = App.notifs;
  badge.hidden = !unread;
  badge.textContent = unread > 9 ? '9+' : unread;
  document.getElementById('notif-readall').hidden = guest || !unread;
  document.getElementById('notif-note').hidden = !guest;
  if (!items.length) {
    list.innerHTML = '<div class="pop-empty"><i class="fa-regular fa-bell"></i>Vous êtes à jour.</div>';
    return;
  }
  list.innerHTML = items.map((n) => {
    const a = n.animeId ? App.byId.get(n.animeId) : null;
    const href = a ? `view.html?id=${encodeURIComponent(a.id)}` : 'catalogue.html';
    const icon = n.type === 'welcome' ? `<div class="notif-thumb round"><i class="fa-solid fa-hand-sparkles"></i></div>` : thumbFor(a);
    return `<a class="notif${n.unread ? ' unread' : ''}" href="${href}">${icon}
      <div class="notif-body"><strong>${esc(n.title)}</strong><span>${esc(n.body)}</span><time datetime="${esc(n.createdAt)}">${relTime(n.createdAt)}</time></div></a>`;
  }).join('');
}

async function refreshNotifs() {
  try { App.notifs = await api('/notifications'); renderNotifs(); } catch { /* ignore */ }
}

function renderHeader() {
  const host = document.getElementById('site-header');
  if (!host) return;
  const links = navLinks();
  const desk = links.map((l) => `<a href="${l.href}" class="nav-link${l.active ? ' active' : ''}">${l.label}</a>`).join('');
  const drawer = links.map((l) => `<a href="${l.href}" class="d-link${l.active ? ' active' : ''}"><i class="fa-solid ${l.icon}"></i>${l.label}</a>`).join('');
  const authBtns = `<a class="btn btn-ghost btn-sm" href="connexion.html">Connexion</a><a class="btn btn-primary btn-sm" href="inscription.html">S'inscrire</a>`;
  const u = App.user;

  host.innerHTML = `
  <header class="nav" id="nav">
    <div class="wrap nav-inner">
      <div class="nav-left">
        <button class="icon-btn nav-burger" id="burger" aria-label="Ouvrir le menu"><i class="fa-solid fa-bars"></i></button>
        <a href="index.html" class="brand" aria-label="InfiniVerse, accueil"><i class="fa-solid fa-infinity"></i><span>Infini<b>Verse</b></span></a>
      </div>
      <nav class="nav-links" aria-label="Navigation principale">${desk}</nav>
      <div class="nav-right">
        <button class="search-trigger" id="search-open" aria-label="Rechercher"><i class="fa-solid fa-magnifying-glass"></i><span>Rechercher…</span><kbd>/</kbd></button>
        <div class="pop" id="pop-notif">
          <button class="icon-btn" aria-label="Notifications" aria-haspopup="true"><i class="fa-regular fa-bell"></i><span class="badge-dot" id="notif-badge" hidden></span></button>
          <div class="pop-panel">
            <div class="pop-head"><h3>Notifications</h3><button class="link-btn" id="notif-readall" hidden>Tout marquer comme lu</button></div>
            <div class="pop-note" id="notif-note" hidden><a href="connexion.html">Connectez-vous</a> pour recevoir vos notifications personnelles.</div>
            <div class="notif-list" id="notif-list"></div>
          </div>
        </div>
        ${u ? `<div class="pop" id="pop-user">
          <button class="avatar-btn" aria-label="Mon compte" aria-haspopup="true"><span class="avatar">${esc(u.username[0])}</span></button>
          <div class="pop-panel menu">
            <div class="menu-user"><span class="avatar">${esc(u.username[0])}</span><div><strong>${esc(u.username)}</strong><small>${esc(u.email)}</small></div></div>
            <a href="ma-liste.html"><i class="fa-solid fa-heart"></i>Ma liste</a>
            <a href="ma-liste.html#avis"><i class="fa-solid fa-star"></i>Mes avis</a>
            <hr><button class="menu-item" id="logout-btn"><i class="fa-solid fa-right-from-bracket"></i>Déconnexion</button>
          </div></div>` : `<div class="nav-auth desk">${authBtns}</div>`}
      </div>
    </div>
  </header>
  <div class="drawer-back" id="drawer-back"></div>
  <aside class="drawer" aria-label="Menu">
    <div class="drawer-top"><a href="index.html" class="brand"><i class="fa-solid fa-infinity"></i><span>Infini<b>Verse</b></span></a>
      <button class="icon-btn" id="drawer-close" aria-label="Fermer"><i class="fa-solid fa-xmark"></i></button></div>
    ${drawer}
    ${u ? `<div class="nav-auth"><button class="btn btn-ghost" id="logout-btn-m"><i class="fa-solid fa-right-from-bracket"></i> Déconnexion</button></div>` : `<div class="nav-auth">${authBtns}</div>`}
  </aside>
  <div class="search-modal" id="search-modal" role="dialog" aria-modal="true" aria-label="Recherche">
    <div class="search-box">
      <div class="search-field"><i class="fa-solid fa-magnifying-glass"></i>
        <input type="search" id="search-input" placeholder="Rechercher un animé, un genre…" autocomplete="off" aria-label="Rechercher"><kbd>Échap</kbd></div>
      <div class="search-results" id="search-results"></div>
    </div>
  </div>`;

  // Navbar translucide
  const nav = document.getElementById('nav');
  const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 40);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Popovers
  const pops = [...host.querySelectorAll('.pop')];
  pops.forEach((pop) => {
    pop.querySelector('button').addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !pop.classList.contains('open');
      pops.forEach((p) => p.classList.remove('open'));
      pop.classList.toggle('open', willOpen);
      if (willOpen && pop.id === 'pop-notif') openNotifs();
    });
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.pop')) pops.forEach((p) => p.classList.remove('open')); });

  // Notifications
  renderNotifs();
  document.getElementById('notif-readall').addEventListener('click', markAllRead);
  if (!renderHeader._poll) renderHeader._poll = setInterval(() => { if (!document.hidden) refreshNotifs(); }, 60000);

  // Drawer
  const setDrawer = (open) => document.body.classList.toggle('drawer-open', open);
  document.getElementById('burger').addEventListener('click', () => setDrawer(true));
  document.getElementById('drawer-close').addEventListener('click', () => setDrawer(false));
  document.getElementById('drawer-back').addEventListener('click', () => setDrawer(false));
  document.querySelectorAll('.drawer a').forEach((a) => a.addEventListener('click', () => setDrawer(false)));
  window.addEventListener('hashchange', () => {
    setDrawer(false);
    const links = navLinks();
    document.querySelectorAll('.nav-link').forEach((el, i) => el.classList.toggle('active', !!links[i]?.active));
    document.querySelectorAll('.d-link').forEach((el, i) => el.classList.toggle('active', !!links[i]?.active));
  });

  // Déconnexion
  for (const id of ['logout-btn', 'logout-btn-m']) {
    const b = document.getElementById(id);
    if (b) b.addEventListener('click', async () => {
      try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
      location.href = 'index.html';
    });
  }
  initSearch();
}

async function openNotifs() {
  await refreshNotifs();
  if (App.user && App.notifs.unread) {
    const snapshot = App.notifs;
    try {
      await api('/notifications/read', { method: 'POST' });
      // Le badge disparaît, mais les éléments restent surlignés tant que le panneau est ouvert
      document.getElementById('notif-badge').hidden = true;
      document.getElementById('notif-readall').hidden = true;
      App.notifs = { ...snapshot, items: snapshot.items.map((n) => ({ ...n })), unread: 0 };
      App.notifs.items.forEach((n) => { n.unread = false; });
      setTimeout(renderNotifs, 4000);
    } catch { /* ignore */ }
  }
}
async function markAllRead() {
  try {
    await api('/notifications/read', { method: 'POST' });
    App.notifs.items.forEach((n) => { n.unread = false; });
    App.notifs.unread = 0;
    renderNotifs();
  } catch (e) { toast(e.message, 'error'); }
}

/* ---------- Recherche (palette de commandes) ---------- */
function initSearch() {
  const modal = document.getElementById('search-modal');
  const input = document.getElementById('search-input');
  const out = document.getElementById('search-results');
  let sel = 0;

  const item = (a) => `<a class="search-item" href="view.html?id=${encodeURIComponent(a.id)}">
    <div class="search-thumb">${artHTML(a)}</div>
    <div><strong>${esc(a.title)}</strong><small>${a.year} · ${esc(a.genres.join(', '))}</small></div>${starsHTML(a.rating)}</a>`;

  const render = () => {
    const term = norm(input.value.trim());
    if (!term) {
      const trending = [...App.animes].sort((a, b) => b.views - a.views).slice(0, 5);
      out.innerHTML = `<div class="search-label">Tendances</div>${trending.map(item).join('')}
        <div class="search-label">Parcourir par genre</div><div class="search-genres">
        ${Object.keys(GENRES).slice(0, 10).map((g) => `<a class="chip" href="catalogue.html?genre=${encodeURIComponent(g)}"><i class="fa-solid ${genreMeta(g).icon}"></i>${esc(g)}</a>`).join('')}</div>`;
    } else {
      const found = App.animes.filter((a) => norm([a.title, ...a.genres, a.year].join(' ')).includes(term)).slice(0, 8);
      out.innerHTML = found.length
        ? `<div class="search-label">${found.length} résultat${found.length > 1 ? 's' : ''}</div>${found.map(item).join('')}
           <a class="search-item" href="catalogue.html?q=${encodeURIComponent(input.value.trim())}"><div class="notif-thumb round"><i class="fa-solid fa-arrow-right"></i></div><div><strong>Voir tous les résultats dans le catalogue</strong></div></a>`
        : `<div class="pop-empty"><i class="fa-regular fa-face-frown"></i>Aucun résultat pour « ${esc(input.value.trim())} ».</div>`;
    }
    sel = 0;
    highlight();
  };
  const rows = () => [...out.querySelectorAll('.search-item')];
  const highlight = () => rows().forEach((r, i) => r.classList.toggle('sel', i === sel));
  const open = () => { modal.classList.add('open'); input.value = ''; render(); setTimeout(() => input.focus(), 30); };
  const close = () => modal.classList.remove('open');

  document.getElementById('search-open').addEventListener('click', open);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    const r = rows();
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(sel + 1, r.length - 1); highlight(); r[sel]?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(sel - 1, 0); highlight(); r[sel]?.scrollIntoView({ block: 'nearest' }); }
    if (e.key === 'Enter' && r[sel]) { e.preventDefault(); location.href = r[sel].href; }
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName);
    if (e.key === 'Escape') close();
    if (!typing && (e.key === '/' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) { e.preventDefault(); open(); }
  });
}

/* footer */
function renderFooter() {
  const host = document.getElementById('site-footer');
  if (!host) return;
  const top = [...new Set(App.animes.flatMap((a) => a.genres))].slice(0, 5);
  host.innerHTML = `<footer class="footer"><div class="wrap">
    <div class="footer-grid">
      <div><a href="index.html" class="brand"><i class="fa-solid fa-infinity"></i><span>Infini<b>Verse</b></span></a>
        <p class="tag">Le streaming d'animés qui vous ressemble : classiques, nouveautés, avis de la communauté.</p></div>
      <div><h4>Explorer</h4><ul><li><a href="index.html">Accueil</a></li><li><a href="catalogue.html">Catalogue</a></li><li><a href="catalogue.html?sort=new">Nouveautés</a></li><li><a href="index.html#top">Top 10</a></li><li><a href="index.html#jeux">Jeux</a></li></ul></div>
      <div><h4>Genres</h4><ul>${top.map((g) => `<li><a href="catalogue.html?genre=${encodeURIComponent(g)}">${esc(g)}</a></li>`).join('')}</ul></div>
      <div><h4>Compte</h4><ul>${App.user
        ? '<li><a href="ma-liste.html">Ma liste</a></li><li><a href="ma-liste.html#avis">Mes avis</a></li>'
        : '<li><a href="connexion.html">Connexion</a></li><li><a href="inscription.html">Créer un compte</a></li>'}</ul></div>
    </div>
    <div class="footer-bottom"><span>© ${new Date().getFullYear()} InfiniVerse. Tous droits réservés.</span><span>Fait avec passion pour les fans d'animés.</span></div>
  </div></footer>`;
}

function showFatal(e) {
  document.body.classList.remove('has-hero');
  const main = document.querySelector('main');
  if (main) main.innerHTML = `<div class="wrap notfound"><h2>Service momentanément indisponible</h2><p class="muted">${esc(e.message)}</p></div>`;
}
