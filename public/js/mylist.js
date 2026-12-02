'use strict';

const TABS = ['liste', 'en-cours', 'avis'];
let progress = [], myReviews = [], tab = 'liste';

const fmtTime = (s) => { s = Math.floor(s || 0); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
const totalEpisodes = (a) => a.seasons.reduce((t, n) => t + n, 0);
const watchedCount = (a, p) => a.seasons.slice(0, p.season - 1).reduce((t, n) => t + n, 0) + p.episode;

function draw() {
  const root = document.getElementById('mylist');
  const favs = [...App.favorites].map((id) => App.byId.get(id)).filter(Boolean);
  const u = App.user;
  root.innerHTML = `
    <div class="profile">
      <span class="avatar avatar-lg">${esc(u.username[0])}</span>
      <div><h1>${esc(u.username)}</h1><p>${esc(u.email)}</p></div>
      <div class="profile-stats">
        <div class="stat"><b>${favs.length}</b><small>Dans ma liste</small></div>
        <div class="stat"><b>${progress.length}</b><small>En cours</small></div>
        <div class="stat"><b>${myReviews.length}</b><small>Avis publiés</small></div>
      </div>
    </div>
    <div class="tabs" role="tablist">
      <button class="tab${tab === 'liste' ? ' active' : ''}" data-tab="liste" role="tab"><i class="fa-solid fa-heart"></i>Ma liste <span class="count">${favs.length}</span></button>
      <button class="tab${tab === 'en-cours' ? ' active' : ''}" data-tab="en-cours" role="tab"><i class="fa-solid fa-clock-rotate-left"></i>Reprendre la lecture <span class="count">${progress.length}</span></button>
      <button class="tab${tab === 'avis' ? ' active' : ''}" data-tab="avis" role="tab"><i class="fa-solid fa-star"></i>Mes avis <span class="count">${myReviews.length}</span></button>
    </div>
    <div id="tab-body"></div>`;

  const body = document.getElementById('tab-body');
  if (tab === 'liste') {
    body.innerHTML = favs.length
      ? `<div class="grid">${favs.map((a) => animeCard(a, { wide: true })).join('')}</div>`
      : empty('fa-regular fa-heart', 'Votre liste est vide', "Ajoutez des animés avec le cœur pour les retrouver ici.", 'catalogue.html', 'Explorer le catalogue');
  } else if (tab === 'en-cours') {
    const rows = progress.map((p) => {
      const a = App.byId.get(p.animeId); if (!a) return '';
      const pct = clamp(Math.round((watchedCount(a, p) / totalEpisodes(a)) * 100), 1, 100);
      return `<div class="progress-row"><a class="thumb" href="view.html?id=${encodeURIComponent(a.id)}&s=${p.season}&e=${p.episode}"><div class="card-art">${artHTML(a)}</div></a>
        <div style="min-width:0;flex:1"><h3>${esc(a.title)}</h3><p>Saison ${p.season} · Épisode ${p.episode}${p.time > 5 ? ` · à ${fmtTime(p.time)}` : ''}</p>
        <div class="bar" title="${pct}% de la série"><div style="width:${pct}%"></div></div></div>
        <div class="actions"><a class="btn btn-primary btn-sm" href="view.html?id=${encodeURIComponent(a.id)}&s=${p.season}&e=${p.episode}"><i class="fa-solid fa-play"></i> Reprendre</a></div></div>`;
    }).join('');
    body.innerHTML = rows ? `<div class="list-col">${rows}</div>`
      : empty('fa-solid fa-clock-rotate-left', 'Rien en cours', 'Lancez un épisode : votre progression sera enregistrée automatiquement.', 'catalogue.html', 'Choisir un animé');
  } else {
    const rows = myReviews.map((r) => {
      const a = App.byId.get(r.animeId); if (!a) return '';
      return `<div class="review-row"><a class="thumb" href="view.html?id=${encodeURIComponent(a.id)}"><div class="card-art">${artHTML(a)}</div></a>
        <div style="min-width:0;flex:1"><h3><a href="view.html?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3>
        <div class="meta">${starsHTML(r.rating)}<span>${relTime(r.createdAt)}</span></div>
        ${r.comment ? `<p class="txt">${esc(r.comment)}</p>` : '<p class="muted"><em>Note sans commentaire</em></p>'}</div>
        <div class="actions">
          <a class="btn btn-ghost btn-sm" href="view.html?id=${encodeURIComponent(a.id)}#avis"><i class="fa-solid fa-eye"></i> Voir</a>
          <button class="btn btn-danger btn-sm" data-del="${r.id}" data-anime="${esc(a.id)}"><i class="fa-solid fa-trash"></i></button>
        </div></div>`;
    }).join('');
    body.innerHTML = rows ? `<div class="list-col">${rows}</div>`
      : empty('fa-regular fa-star', 'Aucun avis pour le moment', 'Notez les animés que vous avez regardés et partagez votre ressenti.', 'catalogue.html', 'Trouver un animé à noter');
  }
}
const empty = (icon, title, text, href, label) =>
  `<div class="empty-state"><i class="${icon}"></i><h3>${title}</h3><p>${text}</p><a class="btn btn-primary" href="${href}">${label}</a></div>`;

function setTab(t) {
  tab = TABS.includes(t) ? t : 'liste';
  history.replaceState(null, '', tab === 'liste' ? location.pathname : '#' + tab);
  draw();
}

window.onFavoritesChanged = (id, state) => {
  if (tab === 'liste' && !state) draw();
};

(async function init() {
  const root = document.getElementById('mylist');
  try { await loadApp(); } catch (e) { renderHeader(); showFatal(e); return; }
  renderHeader();
  renderFooter();
  document.title = 'Ma liste – InfiniVerse';
  if (!App.user) {
    root.innerHTML = `<div class="empty-state login-gate"><i class="fa-solid fa-lock"></i><h3>Connectez-vous pour voir votre liste</h3>
      <p>Votre liste, votre progression et vos avis sont liés à votre compte.</p>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap"><a class="btn btn-primary" href="connexion.html?next=ma-liste.html">Se connecter</a><a class="btn btn-ghost" href="inscription.html?next=ma-liste.html">Créer un compte</a></div></div>`;
    return;
  }
  try {
    [progress, myReviews] = await Promise.all([api('/progress'), api('/me/reviews')]);
    progress = progress.filter((p) => App.byId.has(p.animeId));
  } catch (e) { toast(e.message, 'error'); }
  tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'liste';
  draw();
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) return setTab(t.dataset.tab);
    const del = e.target.closest('[data-del]');
    if (del && confirm('Supprimer cet avis ?')) {
      try {
        await api(`/animes/${encodeURIComponent(del.dataset.anime)}/reviews/${del.dataset.del}`, { method: 'DELETE' });
        myReviews = myReviews.filter((r) => String(r.id) !== String(del.dataset.del));
        toast('Avis supprimé');
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
    }
  });
  window.addEventListener('hashchange', () => { tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'liste'; draw(); });
})();