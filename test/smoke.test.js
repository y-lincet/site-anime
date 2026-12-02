'use strict';
const os = require('os');
const path = require('path');
const fs = require('fs');
const assert = require('assert');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'iv-'));
const app = require('../server/index.js');

(async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  };
  const ok = (name) => console.log('  ✓', name);

  let r = await call('GET', '/api/animes');
  assert.equal(r.status, 200); assert.ok(r.data.length >= 30); ok('catalogue');

  r = await call('GET', '/api/animes/nope'); assert.equal(r.status, 404); ok('animé inconnu → 404');

  r = await call('GET', '/api/favorites'); assert.equal(r.status, 401); ok('favoris sans connexion → 401');

  r = await call('POST', '/api/auth/register', { username: 'ab', email: 'x', password: '1' });
  assert.equal(r.status, 400); ok('inscription invalide → 400');

  r = await call('POST', '/api/auth/register', { username: 'Sasuke', email: 'sasuke@test.fr', password: 'motdepasse123' });
  assert.equal(r.status, 201); assert.ok(cookie.startsWith('token=')); ok('inscription');

  r = await call('GET', '/api/me'); assert.equal(r.data.user.username, 'Sasuke'); ok('session /me');

  const saved = cookie; cookie = '';
  r = await call('POST', '/api/auth/register', { username: 'sasuke', email: 'autre@test.fr', password: 'motdepasse123' });
  assert.equal(r.status, 409); ok('doublon pseudo (insensible à la casse) → 409');
  r = await call('POST', '/api/auth/login', { email: 'sasuke@test.fr', password: 'mauvais' });
  assert.equal(r.status, 401); ok('mauvais mot de passe → 401');
  r = await call('POST', '/api/auth/login', { email: 'SASUKE@test.fr', password: 'motdepasse123' });
  assert.equal(r.status, 200); ok('connexion');
  assert.ok(saved);

  r = await call('PUT', '/api/favorites/naruto'); assert.equal(r.status, 200);
  r = await call('PUT', '/api/favorites/inconnu'); assert.equal(r.status, 404);
  r = await call('GET', '/api/favorites'); assert.deepEqual(r.data, ['naruto']); ok('favoris ajout/liste');
  r = await call('DELETE', '/api/favorites/naruto'); r = await call('GET', '/api/favorites'); assert.deepEqual(r.data, []); ok('favoris suppression');

  r = await call('PUT', '/api/progress/naruto', { season: 1, episode: 5, time: 123.4 }); assert.equal(r.status, 200);
  r = await call('PUT', '/api/progress/naruto', { season: 9, episode: 1, time: 0 }); assert.equal(r.status, 400);
  r = await call('GET', '/api/progress'); assert.equal(r.data[0].episode, 5); ok('progression');

  const before = (await call('GET', '/api/animes/naruto')).data.views;
  await call('POST', '/api/animes/naruto/view');
  const after = (await call('GET', '/api/animes/naruto')).data.views;
  assert.equal(after, before + 1); ok('compteur de vues');

  // Avis
  r = await call('PUT', '/api/animes/naruto/reviews', { rating: 9, comment: 'x' }); assert.equal(r.status, 400);
  r = await call('PUT', '/api/animes/naruto/reviews', { rating: 5, comment: 'x'.repeat(1001) }); assert.equal(r.status, 400);

  const baseRating = (await call('GET', '/api/animes/naruto')).data.rating;

  r = await call('PUT', '/api/animes/naruto/reviews', { rating: 5, comment: 'Un classique <b>absolu</b>' });
  assert.equal(r.status, 201); ok('avis : création');

  r = await call('PUT', '/api/animes/naruto/reviews', { rating: 4, comment: 'Un second avis' });
  assert.equal(r.status, 201); ok('avis : plusieurs autorisés');

  r = await call('GET', '/api/animes/naruto/reviews');
  assert.equal(r.data.summary.count, 2);
  assert.ok(r.data.summary.countLabel);
  assert.ok(Array.isArray(r.data.reviews));
  assert.equal(r.data.reviews.length, 2);
  assert.ok(!('distribution' in r.data.summary));
  assert.notEqual((await call('GET', '/api/animes/naruto')).data.rating, baseRating); ok('avis : moyenne + compteur');

  r = await call('GET', '/api/me/reviews');
  assert.equal(r.data.length, 2); ok('mes avis');

  const reviewId = r.data[0].id;
  r = await call('DELETE', `/api/animes/naruto/reviews/${reviewId}`);
  assert.equal(r.status, 200);
  r = await call('GET', '/api/animes/naruto/reviews');
  assert.equal(r.data.summary.count, 1); ok('avis supprimé par id');

  r = await call('GET', '/api/notifications');
  assert.equal(r.data.guest, false); assert.ok(r.data.items.some((n) => n.type === 'welcome')); assert.ok(r.data.unread >= 1);
  await call('POST', '/api/notifications/read');
  r = await call('GET', '/api/notifications'); assert.equal(r.data.unread, 0); ok('notifications : non lues → lues');

  r = await call('GET', '/api/me/reviews');
  if (r.data.length) {
    await call('DELETE', `/api/animes/naruto/reviews/${r.data[0].id}`);
  }
  r = await call('GET', '/api/animes/naruto/reviews');
  assert.equal(r.data.summary.count, 0); ok('plus aucun avis réel');

  r = await call('POST', '/api/auth/logout'); cookie = '';
  r = await call('GET', '/api/notifications'); assert.equal(r.data.guest, true); assert.equal(r.data.unread, 0); ok('notifications visiteur');
  r = await call('PUT', '/api/animes/naruto/reviews', { rating: 5 }); assert.equal(r.status, 401); ok('avis sans connexion → 401');
  r = await call('GET', '/api/me'); assert.equal(r.data.user, null); ok('déconnexion');

  for (const p of ['/', '/index.html', '/connexion', '/inscription', '/catalogue', '/ma-liste', '/view.html', '/css/style.css', '/js/home.js', '/images/logo-naruto.png', '/css/style.css']) {
    const res = await fetch(base + p); assert.equal(res.status, 200, p);
  }
  ok('pages et fichiers statiques');
  const res404 = await fetch(base + '/nimporte-quoi'); assert.equal(res404.status, 404); ok('404 personnalisée');

  server.close();
  console.log('Tous les tests passent.');
  process.exit(0);
})().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); });