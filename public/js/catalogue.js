'use strict';

const PAGE_SIZE = 24;
const state = { q: '', genre: '', sort: 'pop', decade: '', shown: PAGE_SIZE };

const sorters = {
  pop: (a, b) => b.views - a.views,
  rating: (a, b) => b.rating - a.rating || b.ratingCount - a.ratingCount,
  new: (a, b) => b.addedAt.localeCompare(a.addedAt),
  year: (a, b) => b.year - a.year,
  az: (a, b) => a.title.localeCompare(b.title, 'fr'),
};
const inDecade = (a, d) => {
  if (!d) return true;
  const y = a.year;
  return d === '2020' ? y >= 2020 : d === '1990' ? y < 2000 : y >= Number(d) && y < Number(d) + 10;
};

function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = p.get('q') || '';
  state.genre = App.animes.some((a) => a.genres.includes(p.get('genre'))) ? p.get('genre') : '';
  state.sort = sorters[p.get('sort')] ? p.get('sort') : 'pop';
  state.decade = ['2020', '2010', '2000', '1990'].includes(p.get('decade')) ? p.get('decade') : '';
}
function writeUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set('q', state.q);
  if (state.genre) p.set('genre', state.genre);
  if (state.sort !== 'pop') p.set('sort', state.sort);
  if (state.decade) p.set('decade', state.decade);
  const qs = p.toString();
  history.replaceState(null, '', qs ? '?' + qs : location.pathname);
}

function filtered() {
  const term = norm(state.q.trim());
  return App.animes
    .filter((a) => (!state.genre || a.genres.includes(state.genre)) && inDecade(a, state.decade)
      && (!term || norm([a.title, ...a.genres, a.year, a.synopsis].join(' ')).includes(term)))
    .sort(sorters[state.sort]);
}

function drawGenres() {
  const counts = new Map();
  App.animes.forEach((a) => a.genres.forEach((g) => counts.set(g, (counts.get(g) || 0) + 1)));
  const genres = [...counts.keys()].sort((a, b) => a.localeCompare(b, 'fr'));
  document.getElementById('f-genres').innerHTML =
    `<button class="chip${!state.genre ? ' active' : ''}" data-genre="">Tous <small>${App.animes.length}</small></button>` +
    genres.map((g) => `<button class="chip${state.genre === g ? ' active' : ''}" data-genre="${esc(g)}"><i class="fa-solid ${genreMeta(g).icon}"></i>${esc(g)} <small>${counts.get(g)}</small></button>`).join('');
}

function draw() {
  const list = filtered();
  const grid = document.getElementById('results');
  const hasFilter = state.q || state.genre || state.decade;
  document.getElementById('catalogue-count').textContent = `${App.animes.length} animés à découvrir`;
  document.getElementById('result-text').textContent = `${list.length} résultat${list.length > 1 ? 's' : ''}${state.genre ? ` · ${state.genre}` : ''}`;
  document.getElementById('f-reset').hidden = !hasFilter;
  document.getElementById('more').hidden = list.length <= state.shown;
  document.title = `${state.genre ? state.genre + ' – ' : ''}Catalogue – InfiniVerse`;
  grid.innerHTML = list.length
    ? list.slice(0, state.shown).map((a) => animeCard(a, { wide: true })).join('')
    : `<div class="empty-state" style="grid-column:1/-1"><i class="fa-regular fa-face-frown"></i><h3>Aucun animé ne correspond</h3>
       <p>Essayez d'autres mots-clés ou retirez certains filtres.</p><button class="btn btn-primary" id="empty-reset">Réinitialiser les filtres</button></div>`;
  drawGenres();
  writeUrl();
}

function reset() { Object.assign(state, { q: '', genre: '', decade: '', sort: 'pop', shown: PAGE_SIZE }); sync(); draw(); }
function sync() {
  document.getElementById('f-q').value = state.q;
  document.getElementById('f-sort').value = state.sort;
  document.getElementById('f-decade').value = state.decade;
}

(async function init() {
  try { await loadApp(); } catch (e) { renderHeader(); showFatal(e); return; }
  renderHeader();
  readUrl();
  sync();
  draw();
  renderFooter();

  let t;
  document.getElementById('f-q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value; state.shown = PAGE_SIZE; draw(); }, 160); });
  document.getElementById('f-sort').addEventListener('change', (e) => { state.sort = e.target.value; draw(); });
  document.getElementById('f-decade').addEventListener('change', (e) => { state.decade = e.target.value; state.shown = PAGE_SIZE; draw(); });
  document.getElementById('f-genres').addEventListener('click', (e) => {
    const c = e.target.closest('.chip'); if (!c) return;
    state.genre = c.dataset.genre; state.shown = PAGE_SIZE; draw();
  });
  document.getElementById('more').addEventListener('click', () => { state.shown += PAGE_SIZE; draw(); });
  document.getElementById('f-reset').addEventListener('click', reset);
  document.getElementById('results').addEventListener('click', (e) => { if (e.target.closest('#empty-reset')) reset(); });
  window.addEventListener('popstate', () => { readUrl(); sync(); draw(); });
})();
