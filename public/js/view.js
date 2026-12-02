'use strict';

(async function init() {
  const root = document.getElementById('watch');
  const params = new URLSearchParams(location.search);
  const id = params.get('id');

  let config = { videoBase: 'videos' };
  try { await loadApp(); config = await api('/config'); } catch (e) { renderHeader(); showFatal(e); return; }
  renderHeader();
  renderFooter();

  const anime = App.byId.get(id);
  if (!anime) {
    document.title = 'Animé introuvable – InfiniVerse';
    root.innerHTML = `<div class="notfound"><h1>404</h1><h2>Animé introuvable</h2><p class="muted" style="margin-bottom:22px">Ce contenu n'existe pas ou a été retiré.</p><a class="btn btn-primary" href="catalogue.html">Parcourir le catalogue</a></div>`;
    return;
  }

  let season = clamp(parseInt(params.get('s'), 10) || 1, 1, anime.seasons.length);
  let episode = 1;
  let resumeAt = 0;
  const hasUrlEpisode = params.has('s') && params.has('e');
  if (hasUrlEpisode) episode = clamp(parseInt(params.get('e'), 10) || 1, 1, anime.seasons[season - 1]);
  if (App.user) {
    try {
      const saved = (await api('/progress')).find((p) => p.animeId === anime.id);
      if (saved) {
        if (!hasUrlEpisode) { season = saved.season; episode = saved.episode; }
        if (saved.season === season && saved.episode === episode) resumeAt = saved.time;
      }
    } catch { /* pas de progression */ }
  }
  const base = /^https?:\/\//.test(config.videoBase) ? config.videoBase : '/' + config.videoBase.replace(/^\/+/, '');
  const videoUrl = (s, e) => `${base}/${encodeURIComponent(anime.id)}/s${s}/e${e}.mp4`;
  const totalEps = anime.seasons.reduce((t, n) => t + n, 0);

  const similar = App.animes.filter((a) => a.id !== anime.id)
    .map((a) => ({ a, s: a.genres.filter((g) => anime.genres.includes(g)).length + a.rating / 10 }))
    .sort((x, y) => y.s - x.s).slice(0, 12).map((x) => x.a);

  document.title = `${anime.title} – InfiniVerse`;
  root.innerHTML = `
    <div class="video-wrap" id="video-wrap">
      <video id="video-player" controls playsinline preload="metadata" ${anime.banner ? `poster="${esc(anime.banner)}"` : ''}></video>
      <div class="video-missing"><i class="fa-solid fa-film"></i><strong>Cet épisode n'est pas encore disponible.</strong>
        <span class="muted">Revenez bientôt ou choisissez un autre épisode.</span></div>
    </div>

    <div class="watch-grid">
      <div>
        <h1 class="watch-title">${esc(anime.title)}</h1>
        <p class="watch-sub">Saison <span id="season-number"></span> · Épisode <span id="episode-number"></span></p>
        <div class="meta-chips">
          <span class="pill gold"><i class="fa-solid fa-star"></i><span id="chip-rating">${anime.rating.toFixed(1)}</span></span>
          <span class="pill">${anime.year}</span><span class="pill">${esc(anime.age)}</span>
          ${anime.genres.map((g) => `<a class="pill" href="catalogue.html?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join('')}
        </div>
        <p class="synopsis">${esc(anime.synopsis)}</p>
        <div class="actions">
          <button class="btn btn-ghost" id="fav-btn"><i class="fa-regular fa-heart"></i><span>Ma liste</span></button>
          <a class="btn btn-ghost" id="download-btn" hidden download><i class="fa-solid fa-download"></i> Télécharger</a>
          <button class="btn btn-ghost" id="share-btn"><i class="fa-solid fa-share-nodes"></i> Partager</button>
        </div>

        <div class="tabs" role="tablist" style="margin-top:26px">
          <button class="tab active" data-tab="episodes" role="tab"><i class="fa-solid fa-list"></i>Épisodes <span class="count">${totalEps}</span></button>
          <button class="tab" data-tab="avis" role="tab" id="tab-avis"><i class="fa-solid fa-star"></i>Avis <span class="count" id="review-count">${anime.ratingCount}</span></button>
        </div>

        <div id="pane-episodes">
          <div class="season-bar">
            <select id="season-select" class="select" aria-label="Saison">${anime.seasons.map((_, i) => `<option value="${i + 1}">Saison ${i + 1}</option>`).join('')}</select>
            <span class="muted" id="episode-count"></span>
          </div>
          <div id="episode-list" class="episode-list" role="group" aria-label="Épisodes"></div>
        </div>

        <div id="pane-avis" hidden>
          <div id="review-form-host"></div>
          <div class="reviews" id="reviews"></div>
        </div>
      </div>

      <aside>
        <div class="side-card"><h3>Note de la communauté</h3><div id="rating-summary"></div></div>
        <div class="side-card"><h3>Informations</h3>
          <dl class="info-list">
            <div><dt>Année</dt><dd>${anime.year}</dd></div><div><dt>Classification</dt><dd>${esc(anime.age)}</dd></div>
            <div><dt>Audio</dt><dd>${esc(anime.audio.join(' · '))}</dd></div>
            <div><dt>Saisons</dt><dd>${anime.seasons.length}</dd></div><div><dt>Épisodes</dt><dd>${totalEps}</dd></div>
            <div><dt>Vues</dt><dd id="views-count">${anime.views.toLocaleString('fr-FR')}</dd></div>
          </dl></div>
      </aside>
    </div>

    <section class="section" style="padding-top:44px"><div class="section-head"><div><h2>Plus comme ça</h2></div><a class="see-all" href="catalogue.html?genre=${encodeURIComponent(anime.genres[0])}">Voir tout <i class="fa-solid fa-arrow-right"></i></a></div>
      ${railHTML('rail-similar', similar.map((a) => animeCard(a)).join('')).replace('class="rail"', 'class="rail" style="margin:0"')}</section>`;

  const video = document.getElementById('video-player');
  const wrap = document.getElementById('video-wrap');
  const seasonSelect = document.getElementById('season-select');
  const episodeList = document.getElementById('episode-list');
  const downloadBtn = document.getElementById('download-btn');
  const favBtn = document.getElementById('fav-btn');

  const showTab = (name) => {
    document.querySelectorAll('.tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    document.getElementById('pane-episodes').hidden = name !== 'episodes';
    document.getElementById('pane-avis').hidden = name !== 'avis';
  };
  document.querySelector('.tabs').addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (!t) return;
    showTab(t.dataset.tab);
    history.replaceState(null, '', location.search + (t.dataset.tab === 'avis' ? '#avis' : ''));
  });
  if (location.hash === '#avis') { showTab('avis'); document.getElementById('pane-avis').scrollIntoView(); }

  const paintFav = () => {
    const on = App.favorites.has(anime.id);
    favBtn.classList.toggle('active', on);
    favBtn.querySelector('i').className = `fa-${on ? 'solid' : 'regular'} fa-heart`;
    favBtn.querySelector('span').textContent = on ? 'Dans ma liste' : 'Ma liste';
  };
  paintFav();
  favBtn.addEventListener('click', async () => { await toggleFavorite(anime.id); paintFav(); });
  document.getElementById('share-btn').addEventListener('click', async () => {
    const url = `${location.origin}/view.html?id=${encodeURIComponent(anime.id)}`;
    if (navigator.share) { try { await navigator.share({ title: anime.title + ' – InfiniVerse', url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Lien copié dans le presse-papiers'); } catch { window.prompt('Copiez ce lien :', url); }
  });

  function drawEpisodes() {
    const count = anime.seasons[season - 1];
    seasonSelect.value = String(season);
    document.getElementById('episode-count').textContent = `${count} épisode${count > 1 ? 's' : ''}`;
    episodeList.innerHTML = Array.from({ length: count }, (_, i) => `<button class="episode-btn" data-ep="${i + 1}" aria-label="Épisode ${i + 1}">${i + 1}</button>`).join('');
  }
  function markActive() {
    episodeList.querySelectorAll('.episode-btn').forEach((b) => {
      const on = Number(b.dataset.ep) === episode;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    document.getElementById('season-number').textContent = season;
    document.getElementById('episode-number').textContent = episode;
    document.title = `${anime.title} – S${season} E${episode} – InfiniVerse`;
    history.replaceState(null, '', `?id=${encodeURIComponent(anime.id)}&s=${season}&e=${episode}${location.hash}`);
  }
  function loadEpisode({ autoplay = false, startAt = 0 } = {}) {
    markActive();
    wrap.classList.remove('missing');
    downloadBtn.hidden = true;
    const url = videoUrl(season, episode);
    resumeAt = startAt;
    video.src = url;
    video.load();
    downloadBtn.href = url;
    downloadBtn.setAttribute('download', `${anime.id}-s${season}e${episode}.mp4`);
    if (autoplay) video.play().catch(() => {});
  }
  video.addEventListener('loadedmetadata', () => {
    wrap.classList.remove('missing');
    downloadBtn.hidden = false;
    if (resumeAt > 5 && resumeAt < video.duration - 10) video.currentTime = resumeAt;
    resumeAt = 0;
  });
  video.addEventListener('error', () => {
    if (!video.getAttribute('src')) return;
    wrap.classList.add('missing');
    downloadBtn.hidden = true;
  });
  seasonSelect.addEventListener('change', () => { season = Number(seasonSelect.value); episode = 1; drawEpisodes(); loadEpisode(); });
  episodeList.addEventListener('click', (e) => {
    const btn = e.target.closest('.episode-btn'); if (!btn) return;
    episode = Number(btn.dataset.ep);
    loadEpisode({ autoplay: true });
  });
  video.addEventListener('ended', () => {
    saveProgress(true, 0);
    if (episode < anime.seasons[season - 1]) episode++;
    else if (season < anime.seasons.length) { season++; episode = 1; drawEpisodes(); }
    else return;
    loadEpisode({ autoplay: true });
  });

  let lastSave = 0;
  function saveProgress(force = false, time = video.currentTime) {
    if (!App.user) return;
    const now = Date.now();
    if (!force && now - lastSave < 10000) return;
    lastSave = now;
    fetch(`/api/progress/${encodeURIComponent(anime.id)}`, {
      method: 'PUT', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ season, episode, time: Math.floor(time) }),
    }).catch(() => {});
  }
  video.addEventListener('timeupdate', () => saveProgress());
  video.addEventListener('pause', () => { if (!video.ended && video.currentTime > 0) saveProgress(true); });
  window.addEventListener('pagehide', () => { if (video.currentTime > 0 && !wrap.classList.contains('missing')) saveProgress(true); });

  /* ----- Avis & notes ----- */
  const LABELS = ['', 'Décevant', 'Moyen', 'Bien', 'Très bien', 'Chef-d’œuvre'];
  let reviewData = null;
  let draftRating = 0;

  function drawSummary() {
    const { average, countLabel } = reviewData.summary;
    document.getElementById('rating-summary').innerHTML = `
      <div class="rating-big">
        <div class="num">${average.toFixed(1)}<small> / 5</small></div>
        <div>
          ${starsHTML(average)}
          <div class="muted" style="font-size:.85rem;margin-top:4px">${countLabel} avis</div>
        </div>
      </div>`;
    document.getElementById('chip-rating').textContent = average.toFixed(1);
    document.getElementById('review-count').textContent = countLabel;
  }

  function drawForm() {
    const host = document.getElementById('review-form-host');
    if (!App.user) {
      host.innerHTML = `<div class="review-form" style="text-align:center">
        <h3>Donnez votre avis</h3>
        <p class="muted" style="margin-bottom:16px">Connectez-vous pour noter cet animé et laisser un commentaire.</p>
        <a class="btn btn-primary" href="connexion.html?next=${encodeURIComponent(currentPage() + location.search + '#avis')}">Se connecter</a>
      </div>`;
      return;
    }

    draftRating = 0;
    host.innerHTML = `<form class="review-form" id="review-form" novalidate>
      <h3>Donnez votre avis</h3>
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
        <div class="star-input" id="star-input" role="radiogroup" aria-label="Votre note">
          ${[1, 2, 3, 4, 5].map((n) => `<button type="button" data-n="${n}" role="radio" aria-label="${n} étoile${n > 1 ? 's' : ''}">★</button>`).join('')}
        </div>
        <span class="star-label" id="star-label"></span>
      </div>
      <textarea id="review-text" maxlength="1000" placeholder="Qu'avez-vous pensé de cet animé ? (facultatif)"></textarea>
      <div class="form-foot">
        <small id="char-count">0 / 1000</small>
        <button type="submit" class="btn btn-primary btn-sm" id="review-submit">Publier mon avis</button>
      </div>
      <div class="form-error" id="review-error" role="alert"></div>
    </form>`;

    const stars = [...host.querySelectorAll('#star-input button')];
    const label = document.getElementById('star-label');
    const paint = (n) => {
      stars.forEach((b, i) => b.classList.toggle('on', i < n));
      label.textContent = LABELS[n] || 'Touchez une étoile pour noter';
    };
    paint(0);

    stars.forEach((b) => {
      b.addEventListener('mouseenter', () => paint(Number(b.dataset.n)));
      b.addEventListener('mouseleave', () => paint(draftRating));
      b.addEventListener('click', () => { draftRating = Number(b.dataset.n); paint(draftRating); });
    });

    const ta = document.getElementById('review-text');
    const count = () => { document.getElementById('char-count').textContent = `${ta.value.length} / 1000`; };
    ta.addEventListener('input', count);

    document.getElementById('review-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = document.getElementById('review-error');
      err.textContent = '';
      if (!draftRating) { err.textContent = 'Choisissez une note de 1 à 5 étoiles.'; return; }

      const btn = document.getElementById('review-submit');
      btn.disabled = true;
      try {
        await api(`/animes/${encodeURIComponent(anime.id)}/reviews`, {
          method: 'PUT',
          body: { rating: draftRating, comment: ta.value },
        });
        toast('Merci ! Votre avis est publié');
        draftRating = 0;
        ta.value = '';
        count();
        paint(0);
        await loadReviews();
      } catch (ex) {
        err.textContent = ex.message;
      } finally {
        btn.disabled = false;
      }
    });
  }

  function drawReviews() {
    const list = document.getElementById('reviews');
    list.innerHTML = reviewData.reviews.length
      ? reviewData.reviews.map((r) => `
          <article class="review${r.mine ? ' mine' : ''}">
            <span class="avatar avatar-sm">${esc(r.username[0])}</span>
            <div style="min-width:0;flex:1">
              <div class="review-head">
                <strong>${esc(r.username)}</strong>
                ${r.mine ? '<span class="tag-you">Vous</span>' : ''}
                ${starsHTML(r.rating)}
                <time datetime="${esc(r.createdAt)}">${relTime(r.createdAt)}</time>
              </div>
              ${r.comment ? `<p>${esc(r.comment)}</p>` : '<p class="nocomment">Note sans commentaire</p>'}
              ${r.mine ? `<button type="button" class="btn btn-danger btn-sm" data-del-review="${r.id}" style="margin-top:8px">
                <i class="fa-solid fa-trash"></i> Supprimer
              </button>` : ''}
            </div>
          </article>`).join('')
      : `<div class="empty-state">
          <i class="fa-regular fa-comments"></i>
          <h3>Aucun avis pour l'instant</h3>
          <p>Soyez le premier à donner votre avis sur ${esc(anime.title)}.</p>
        </div>`;

    list.querySelectorAll('[data-del-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Supprimer cet avis ?')) return;
        try {
          await api(`/animes/${encodeURIComponent(anime.id)}/reviews/${btn.dataset.delReview}`, { method: 'DELETE' });
          toast('Avis supprimé');
          await loadReviews();
        } catch (ex) {
          toast(ex.message, 'error');
        }
      });
    });
  }

  async function loadReviews() {
    try {
      reviewData = await api(`/animes/${encodeURIComponent(anime.id)}/reviews`);
      drawSummary();
      drawForm();
      drawReviews();
    } catch (e) {
      document.getElementById('reviews').innerHTML = `<p class="muted">${esc(e.message)}</p>`;
    }
  }

  fetch(`/api/animes/${encodeURIComponent(anime.id)}/view`, { method: 'POST', credentials: 'same-origin' }).catch(() => {});
  drawEpisodes();
  loadEpisode({ startAt: resumeAt });
  loadReviews();
})();