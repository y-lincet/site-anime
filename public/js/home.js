'use strict';

/* hero / slider accueil */
function renderHero() {
  const hero = document.getElementById('hero');
  const slides = App.animes.filter((a) => a.featured && a.banner);
  if (!slides.length) { hero.remove(); document.body.classList.remove('has-hero'); return; }
  const DUR = 7000;
  hero.style.setProperty('--dur', DUR + 'ms');
  hero.innerHTML = slides.map((a, i) => `
    <div class="slide side-${a.side === 'right' ? 'right' : 'left'}${i === 0 ? ' active' : ''}" data-i="${i}" aria-hidden="${i !== 0}">
      <img class="slide-bg" src="${esc(a.banner)}" alt="" style="object-position:${esc(a.bannerPos || 'center')}" ${i === 0 ? 'fetchpriority="high"' : 'loading="lazy"'}>
      <div class="slide-shade"></div>
      <div class="slide-content">
        ${a.logo ? `<img class="slide-logo" src="${esc(a.logo)}" alt="${esc(a.title)}">` : `<h1 class="watch-title">${esc(a.title)}</h1>`}
        <div class="slide-meta">
          <span class="pill gold"><i class="fa-solid fa-star"></i>${a.rating.toFixed(1)}</span>
          <span>${a.year}</span><span class="pill">${esc(a.age)}</span><span>${esc(a.genres.slice(0, 3).join(' · '))}</span>
        </div>
        <p class="slide-desc">${esc(a.synopsis)}</p>
        <div class="slide-actions">
          <a class="btn btn-primary" href="view.html?id=${encodeURIComponent(a.id)}"><i class="fa-solid fa-play"></i> Regarder</a>
          <button class="btn btn-glass" data-fav="${esc(a.id)}" aria-pressed="${App.favorites.has(a.id)}"><i class="fa-${App.favorites.has(a.id) ? 'solid' : 'regular'} fa-heart"></i> Ma liste</button>
          <a class="btn btn-glass" href="view.html?id=${encodeURIComponent(a.id)}#avis"><i class="fa-regular fa-star"></i> Avis</a>
        </div>
      </div>
    </div>`).join('') + `
    <div class="hero-ui"><div class="wrap">
      <div class="hero-dots" role="tablist">${slides.map((a, i) => `<button class="hero-dot${i === 0 ? ' active' : ''}" role="tab" aria-label="${esc(a.title)}" data-go="${i}"></button>`).join('')}</div>
      <div class="hero-arrows"><button data-dir="-1" aria-label="Précédent"><i class="fa-solid fa-chevron-left"></i></button><button data-dir="1" aria-label="Suivant"><i class="fa-solid fa-chevron-right"></i></button></div>
    </div></div>`;

  let cur = 0, timer;
  const els = [...hero.querySelectorAll('.slide')];
  const dots = [...hero.querySelectorAll('.hero-dot')];
  const go = (n) => {
    cur = (n + els.length) % els.length;
    els.forEach((s, i) => { s.classList.toggle('active', i === cur); s.setAttribute('aria-hidden', i !== cur); });
    dots.forEach((d, i) => { d.classList.remove('active'); if (i === cur) { void d.offsetWidth; d.classList.add('active'); } });
    schedule();
  };
  const schedule = () => { clearTimeout(timer); if (!hero.classList.contains('paused')) timer = setTimeout(() => go(cur + 1), DUR); };
  hero.addEventListener('click', (e) => {
    const d = e.target.closest('[data-go]'); if (d) go(Number(d.dataset.go));
    const a = e.target.closest('[data-dir]'); if (a) go(cur + Number(a.dataset.dir));
  });
  hero.addEventListener('mouseenter', () => { hero.classList.add('paused'); clearTimeout(timer); });
  hero.addEventListener('mouseleave', () => { hero.classList.remove('paused'); go(cur); });
  let x0 = null;
  hero.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  hero.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) go(cur + (dx < 0 ? 1 : -1));
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else go(cur); });
  schedule();
}

/* ---------- Sections ---------- */
const bySort = {
  views: (a, b) => b.views - a.views,
  rating: (a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount,
  added: (a, b) => b.addedAt.localeCompare(a.addedAt),
};

function recommendations() {
  const seeds = [...App.favorites].map((id) => App.byId.get(id)).filter(Boolean);
  if (!seeds.length) return null;
  const score = new Map();
  seeds.flatMap((a) => a.genres).forEach((g) => score.set(g, (score.get(g) || 0) + 1));
  const list = App.animes
    .filter((a) => !App.favorites.has(a.id))
    .map((a) => ({ a, s: a.genres.reduce((t, g) => t + (score.get(g) || 0), 0) + a.rating / 5 }))
    .filter((x) => x.s > 1)
    .sort((x, y) => y.s - x.s)
    .slice(0, 12)
    .map((x) => x.a);
  const topGenre = [...score.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return list.length ? { list, topGenre } : null;
}

function genreTiles() {
  const counts = new Map();
  App.animes.forEach((a) => a.genres.forEach((g) => counts.set(g, (counts.get(g) || 0) + 1)));
  const tiles = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g, n]) => {
    const m = genreMeta(g);
    return `<a class="genre-tile" style="--h:${m.h}" href="catalogue.html?genre=${encodeURIComponent(g)}">
      <div><div class="gi"><i class="fa-solid ${m.icon}"></i></div><strong>${esc(g)}</strong></div><span>${n} animé${n > 1 ? 's' : ''}</span><i class="fa-solid ${m.icon} bg"></i></a>`;
  }).join('');
  return `<div class="genre-grid">${tiles}</div>`;
}

async function renderSections() {
  const all = App.animes;
  const host = document.getElementById('home-sections');
  const top = [...all].sort(bySort.views).slice(0, 10);
  const fresh = [...all].filter((a) => a.isNew).sort(bySort.added);
  const newList = (fresh.length ? fresh : [...all].sort(bySort.added)).slice(0, 12);
  const best = [...all].sort(bySort.rating).slice(0, 12);
  const reco = recommendations();
  const action = all.filter((a) => a.genres.includes('Action')).sort(bySort.rating).slice(0, 12);
  const scifi = all.filter((a) => a.genres.includes('Science-fiction')).sort(bySort.rating).slice(0, 12);
  const rail = (id, list) => railHTML(id, list.map((a) => animeCard(a)).join(''));

  host.innerHTML =
      sectionHTML({ id: 'top', title: 'Top 10 du moment', subtitle: 'Les plus regardés sur InfiniVerse', body: railHTML('rail-top', top.map((a, i) => topCard(a, i + 1)).join('')) })
    + sectionHTML({ id: 'nouveautes', title: 'Nouveautés', subtitle: 'Fraîchement arrivés au catalogue', link: 'catalogue.html?sort=new', body: rail('rail-new', newList) })
    + (reco ? sectionHTML({ id: 'pour-vous', title: 'Recommandés pour vous', subtitle: `Parce que vous aimez ${reco.topGenre}`, body: rail('rail-reco', reco.list) }) : '')
    + sectionHTML({ id: 'genres', title: 'Explorer par genre', subtitle: 'Trouvez votre prochaine obsession', link: 'catalogue.html', linkLabel: 'Tout le catalogue', body: genreTiles() })
    + sectionHTML({ id: 'mieux-notes', title: 'Les mieux notés', subtitle: 'Plébiscités par la communauté', link: 'catalogue.html?sort=rating', body: rail('rail-best', best) })
    + (action.length ? sectionHTML({ title: 'Action & adrénaline', link: 'catalogue.html?genre=Action', body: rail('rail-action', action) }) : '')
    + (scifi.length ? sectionHTML({ title: 'Science-fiction', link: 'catalogue.html?genre=Science-fiction', body: rail('rail-scifi', scifi) }) : '')
    + `<section class="section" id="jeux"><div class="wrap"><div class="section-head"><div><h2>Jeux</h2><p>Testez votre culture animé</p></div></div>
        <div class="games"><div class="game-promo"><span class="pill gold" style="align-self:flex-start"><i class="fa-solid fa-trophy"></i> Quiz</span>
          <h3>Êtes-vous un vrai otaku ?</h3><p>Cinq questions tirées au hasard sur vos séries préférées. Battez votre meilleur score !</p>
          <div class="game-stats"><div><b id="quiz-best">0/5</b><small>Meilleur score</small></div><div><b id="quiz-played">0</b><small>Parties jouées</small></div></div></div>
          <div class="quiz" id="quiz"></div></div></div></section>`;
  initQuiz();
}

window.onFavoritesChanged = () => {
  const reco = recommendations();
  const sec = document.getElementById('pour-vous');
  if (sec && reco) sec.querySelector('.rail-track').innerHTML = reco.list.map((a) => animeCard(a)).join('');
};

/* ---------- Quiz ---------- */
const QUESTIONS = [
  { q: 'Comment s’appelle le dieu de la mort qui accompagne Light dans Death Note ?', a: 'Ryuk', w: ['Rem', 'Near', 'Mello'] },
  { q: 'Quel est le rêve de Luffy dans One Piece ?', a: 'Devenir le Roi des pirates', w: ['Devenir Hokage', 'Retrouver son père', 'Devenir amiral'] },
  { q: 'Quel démon est scellé dans le corps de Naruto ?', a: 'Kyûbi, le renard à neuf queues', w: ['Shukaku', 'Gyûki', 'Matatabi'] },
  { q: 'Dans Kakegurui, que pratiquent les élèves de l’académie Hyakkaou ?', a: 'Les jeux d’argent', w: ['Les arts martiaux', 'La cuisine', 'Le théâtre'] },
  { q: 'Comment s’appelle le héros de Tokyo Ghoul ?', a: 'Ken Kaneki', w: ['Light Yagami', 'Izuku Midoriya', 'Haise Sasaki'] },
  { q: 'Quel est le nom du chasseur de rang E de Solo Leveling ?', a: 'Sung Jinwoo', w: ['Ken Kaneki', 'Sasuke Uchiwa', 'Gon Freecss'] },
  { q: 'Qui est le héros n°1 et mentor de Deku dans My Hero Academia ?', a: 'All Might', w: ['Hawks', 'Endeavor', 'Aizawa'] },
  { q: 'Comment s’appelle le détective rival de Light dans Death Note ?', a: 'L', w: ['Misa', 'Mello', 'Watari'] },
  { q: 'Dans L’Attaque des Titans, comment s’appelle le héros qui jure d’exterminer les Titans ?', a: 'Eren Jäger', w: ['Levi Ackerman', 'Armin Arlert', 'Jean Kirstein'] },
  { q: 'Dans Demon Slayer, quelle est la particularité de Nezuko ?', a: 'Elle est devenue un démon', w: ['Elle est aveugle', 'Elle est immortelle', 'Elle est un Hashira'] },
  { q: 'Dans Hunter x Hunter, que cherche Gon en devenant Hunter ?', a: 'Retrouver son père', w: ['Venger sa famille', 'Gagner de l’argent', 'Sauver Killua'] },
  { q: 'Dans Fullmetal Alchemist, que cherchent les frères Elric ?', a: 'La pierre philosophale', w: ['Le One Piece', 'Les Dragon Balls', 'Le Death Note'] },
  { q: 'Dans One Punch Man, comment Saitama bat-il ses adversaires ?', a: 'D’un seul coup de poing', w: ['Avec une épée', 'Grâce à la magie', 'En les hypnotisant'] },
  { q: 'Dans Frieren, de quelle race est l’héroïne ?', a: 'Elfe', w: ['Humaine', 'Démone', 'Naine'] },
];
const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LS = {
  get: (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } },
};
const ROUND = 5;

function initQuiz() {
  const box = document.getElementById('quiz');
  let order, idx, score;
  const stats = () => {
    document.getElementById('quiz-best').textContent = `${LS.get('iv-best')}/${ROUND}`;
    document.getElementById('quiz-played').textContent = LS.get('iv-played');
  };
  const start = () => { order = shuffle(QUESTIONS).slice(0, ROUND); idx = 0; score = 0; show(); };
  const show = () => {
    if (idx >= order.length) {
      LS.set('iv-played', LS.get('iv-played') + 1);
      const record = score > LS.get('iv-best');
      if (record) LS.set('iv-best', score);
      stats();
      const msg = score === ROUND ? 'Parfait, vous êtes un véritable otaku !' : score >= 3 ? 'Beau score, vous connaissez vos classiques.' : 'Il est temps de rattraper quelques épisodes…';
      box.innerHTML = `<div class="quiz-end"><span class="pill gold">${record && score > 0 ? '<i class="fa-solid fa-trophy"></i> Nouveau record !' : 'Terminé'}</span>
        <div class="quiz-score">${score}/${ROUND}</div><p class="muted" style="margin-bottom:20px">${msg}</p>
        <button class="btn btn-primary" id="quiz-replay"><i class="fa-solid fa-rotate-right"></i> Rejouer</button></div>`;
      document.getElementById('quiz-replay').onclick = start;
      return;
    }
    const cur = order[idx];
    box.innerHTML = `<div class="quiz-top"><span>Question ${idx + 1} sur ${ROUND}</span><span><i class="fa-solid fa-star" style="color:var(--gold)"></i> ${score}</span></div>
      <div class="quiz-bar"><div style="width:${(idx / ROUND) * 100}%"></div></div>
      <p class="quiz-q">${esc(cur.q)}</p>
      <div class="quiz-answers">${shuffle([cur.a, ...cur.w]).map((o) => `<button class="quiz-answer" data-o="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
    box.querySelectorAll('.quiz-answer').forEach((btn) => btn.addEventListener('click', () => {
      const ok = btn.dataset.o === cur.a;
      if (ok) score++;
      box.querySelectorAll('.quiz-answer').forEach((b) => { b.disabled = true; if (b.dataset.o === cur.a) b.classList.add('correct'); });
      if (!ok) btn.classList.add('wrong');
      setTimeout(() => { idx++; show(); }, 1100);
    }));
  };
  stats();
  start();
}

/* ---------- Démarrage ---------- */
(async function init() {
  try { await loadApp(); } catch (e) { renderHeader(); showFatal(e); return; }
  renderHeader();
  renderHero();
  await renderSections();
  renderFooter();
  if (location.hash) {
    try { document.querySelector(location.hash)?.scrollIntoView(); } catch { /* ancre invalide */ }
  }
})();