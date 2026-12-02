'use strict';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { DatabaseSync } = require('node:sqlite');
const seedData = require('./seed-data');

// --- config ---
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const VIDEO_BASE = (process.env.VIDEO_BASE_URL || 'videos').replace(/\/+$/, '');

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, '.jwt_secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

const JWT_SECRET = loadSecret();

// --- base de données ---
const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS animes (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    year INTEGER NOT NULL,
    age TEXT NOT NULL,
    audio TEXT NOT NULL,
    genres TEXT NOT NULL,
    synopsis TEXT NOT NULL,
    seasons TEXT NOT NULL,
    rating REAL NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    featured INTEGER NOT NULL DEFAULT 0,
    banner TEXT,
    banner_pos TEXT,
    side TEXT,
    poster TEXT,
    logo TEXT
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    anime_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, anime_id)
  );

  CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    anime_id TEXT NOT NULL,
    season INTEGER NOT NULL,
    episode INTEGER NOT NULL,
    time REAL NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, anime_id)
  );

  CREATE TABLE IF NOT EXISTS stats (
    anime_id TEXT PRIMARY KEY,
    views INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    anime_id TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

// colonne ajoutée plus tard pour les notifs lues
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'notif_seen_at')) {
  db.exec('ALTER TABLE users ADD COLUMN notif_seen_at TEXT');
}

// migration de l'ancienne table reviews (sans id auto)
const reviewCols = db.prepare('PRAGMA table_info(reviews)').all();
const hasOldReviews = reviewCols.length > 0 && !reviewCols.some((c) => c.name === 'id' && c.pk === 1);

if (hasOldReviews) {
  db.exec(`
    CREATE TABLE reviews_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      anime_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO reviews_new (user_id, anime_id, rating, comment, created_at)
      SELECT user_id, anime_id, rating, comment, created_at FROM reviews;
    DROP TABLE reviews;
    ALTER TABLE reviews_new RENAME TO reviews;
    CREATE INDEX IF NOT EXISTS idx_reviews_anime ON reviews (anime_id, created_at DESC);
  `);
} else {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      anime_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_anime ON reviews (anime_id, created_at DESC);
  `);
}

// seed du catalogue si la table est vide
const animeCount = db.prepare('SELECT COUNT(*) AS n FROM animes').get().n;
if (animeCount === 0) {
  const insertAnime = db.prepare(`
    INSERT INTO animes (
      id, title, year, age, audio, genres, synopsis, seasons,
      rating, views, added_at, featured, banner, banner_pos, side, poster, logo
    ) VALUES (
      @id, @title, @year, @age, @audio, @genres, @synopsis, @seasons,
      @rating, @views, @addedAt, @featured, @banner, @bannerPos, @side, @poster, @logo
    )
  `);
  const insertStat = db.prepare('INSERT OR IGNORE INTO stats (anime_id, views) VALUES (?, ?)');
  const insertNotif = db.prepare(
    "INSERT OR IGNORE INTO notifications (key, user_id, type, anime_id, title, body, created_at) VALUES (?, NULL, 'new', ?, ?, ?, ?)"
  );

  for (const a of seedData) {
    insertAnime.run({
      id: a.id,
      title: a.title,
      year: a.year,
      age: a.age,
      audio: JSON.stringify(a.audio),
      genres: JSON.stringify(a.genres),
      synopsis: a.synopsis,
      seasons: JSON.stringify(a.seasons),
      rating: a.rating,
      views: a.views,
      addedAt: a.addedAt,
      featured: a.featured ? 1 : 0,
      banner: a.banner,
      bannerPos: a.bannerPos,
      side: a.side,
      poster: a.poster,
      logo: a.logo,
    });
    insertStat.run(a.id, a.views);
    insertNotif.run(
      `new:${a.id}`,
      a.id,
      `Nouveau : ${a.title}`,
      `${a.title} vient d'arriver au catalogue.`,
      `${a.addedAt} 00:00:00`
    );
  }
  console.log(`Catalogue initialisé : ${seedData.length} animés.`);
} else {
  // s'assurer que stats + notifs existent pour les animés déjà en base
  const insertStat = db.prepare('INSERT OR IGNORE INTO stats (anime_id, views) VALUES (?, ?)');
  const insertNotif = db.prepare(
    "INSERT OR IGNORE INTO notifications (key, user_id, type, anime_id, title, body, created_at) VALUES (?, NULL, 'new', ?, ?, ?, ?)"
  );
  for (const row of db.prepare('SELECT id, title, views, added_at FROM animes').all()) {
    insertStat.run(row.id, row.views);
    insertNotif.run(
      `new:${row.id}`,
      row.id,
      `Nouveau : ${row.title}`,
      `${row.title} vient d'arriver au catalogue.`,
      `${row.added_at} 00:00:00`
    );
  }
}

// charge le catalogue en mémoire (petit volume, plus simple pour le reste du code)
function rowToAnime(row) {
  return {
    id: row.id,
    title: row.title,
    year: row.year,
    age: row.age,
    audio: JSON.parse(row.audio),
    genres: JSON.parse(row.genres),
    synopsis: row.synopsis,
    seasons: JSON.parse(row.seasons),
    rating: row.rating,
    views: row.views,
    addedAt: row.added_at,
    featured: !!row.featured,
    banner: row.banner,
    bannerPos: row.banner_pos,
    side: row.side,
    poster: row.poster,
    logo: row.logo,
  };
}

let catalog = db.prepare('SELECT * FROM animes ORDER BY title').all().map(rowToAnime);
let animeById = new Map(catalog.map((a) => [a.id, a]));

function reloadCatalog() {
  catalog = db.prepare('SELECT * FROM animes ORDER BY title').all().map(rowToAnime);
  animeById = new Map(catalog.map((a) => [a.id, a]));
}

const NEW_DAYS = 45;

const q = {
  userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
  userById: db.prepare('SELECT id, username, email FROM users WHERE id = ?'),
  userExists: db.prepare('SELECT username, email FROM users WHERE email = ? OR username = ?'),
  insertUser: db.prepare(
    "INSERT INTO users (username, email, password_hash, notif_seen_at) VALUES (?, ?, ?, datetime('now', '-2 seconds'))"
  ),
  userFull: db.prepare('SELECT id, created_at, notif_seen_at FROM users WHERE id = ?'),
  favList: db.prepare('SELECT anime_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC'),
  favAdd: db.prepare('INSERT OR IGNORE INTO favorites (user_id, anime_id) VALUES (?, ?)'),
  favDel: db.prepare('DELETE FROM favorites WHERE user_id = ? AND anime_id = ?'),
  progList: db.prepare(
    'SELECT anime_id, season, episode, time FROM progress WHERE user_id = ? ORDER BY updated_at DESC'
  ),
  progSet: db.prepare(`
    INSERT INTO progress (user_id, anime_id, season, episode, time, updated_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (user_id, anime_id) DO UPDATE SET
      season = excluded.season, episode = excluded.episode,
      time = excluded.time, updated_at = CURRENT_TIMESTAMP`),
  viewInc: db.prepare('UPDATE stats SET views = views + 1 WHERE anime_id = ?'),
  viewsAll: db.prepare('SELECT anime_id, views FROM stats'),
  ratingsAll: db.prepare('SELECT anime_id, COUNT(*) AS n, SUM(rating) AS total FROM reviews GROUP BY anime_id'),
  reviewsFor: db.prepare(`
    SELECT r.id, r.user_id, u.username, r.rating, r.comment, r.created_at
    FROM reviews r JOIN users u ON u.id = r.user_id
    WHERE r.anime_id = ? ORDER BY r.created_at DESC LIMIT 100`),
  reviewInsert: db.prepare(
    'INSERT INTO reviews (user_id, anime_id, rating, comment) VALUES (?, ?, ?, ?)'
  ),
  reviewDel: db.prepare('DELETE FROM reviews WHERE id = ? AND user_id = ?'),
  reviewsOfUser: db.prepare(
    'SELECT id, anime_id, rating, comment, created_at FROM reviews WHERE user_id = ? ORDER BY created_at DESC'
  ),
  notifsFor: db.prepare(`
    SELECT id, type, anime_id, title, body, created_at FROM notifications
    WHERE user_id IS NULL OR user_id = ? ORDER BY created_at DESC, id DESC LIMIT 30`),
  notifsPublic: db.prepare(
    'SELECT id, type, anime_id, title, body, created_at FROM notifications WHERE user_id IS NULL ORDER BY created_at DESC, id DESC LIMIT 15'
  ),
  notifAdd: db.prepare(
    'INSERT OR IGNORE INTO notifications (key, user_id, type, anime_id, title, body) VALUES (?, ?, ?, ?, ?, ?)'
  ),
  notifSeen: db.prepare("UPDATE users SET notif_seen_at = datetime('now') WHERE id = ?"),
};

// --- app express ---
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'https:'],
        mediaSrc: ["'self'", 'blob:', 'https:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: IS_PROD ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(express.json({ limit: '10kb' }));
app.use(cookieParser());

const COOKIE = 'token';

function setSession(req, res, userId) {
  const token = jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: '30d' });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.secure,
    maxAge: 30 * 24 * 3600 * 1000,
    path: '/',
  });
}

function currentUser(req) {
  const token = req.cookies[COOKIE];
  if (!token) return null;
  try {
    const { sub } = jwt.verify(token, JWT_SECRET);
    return q.userById.get(sub) || null;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Connexion requise.' });
  req.user = user;
  next();
}

const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email });
const PRIOR_WEIGHT = 8;
const toIso = (d) => d.replace(' ', 'T') + 'Z';

// note = moyenne bayésienne (note de base + avis utilisateurs)
function withStats() {
  const views = new Map(q.viewsAll.all().map((r) => [r.anime_id, r.views]));
  const ratings = new Map(q.ratingsAll.all().map((r) => [r.anime_id, r]));
  const now = Date.now();

  return catalog.map((a) => {
    const r = ratings.get(a.id);
    const n = r ? r.n : 0;
    const total = r ? r.total : 0;
    const rating = (a.rating * PRIOR_WEIGHT + total) / (PRIOR_WEIGHT + n);
    const isNew = now - Date.parse(`${a.addedAt}T00:00:00Z`) < NEW_DAYS * 86400000;
    return {
      ...a,
      views: views.get(a.id) ?? a.views,
      rating: Math.round(rating * 100) / 100,
      ratingCount: n,
      isNew,
    };
  });
}

function formatReviewCount(n) {
  if (n <= 0) return '0';
  if (n < 50) return String(n);
  if (n < 100) return '50+';
  if (n < 500) return '100+';
  if (n < 1000) return '500+';
  return '1000+';
}

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez dans quelques minutes.' },
});

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api', apiLimiter);

// --- routes ---

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/config', (req, res) => res.json({ videoBase: VIDEO_BASE }));

app.get('/api/animes', (req, res) => res.json(withStats()));

app.get('/api/animes/:id', (req, res) => {
  const anime = withStats().find((a) => a.id === req.params.id);
  if (!anime) return res.status(404).json({ error: 'Animé introuvable.' });
  res.json(anime);
});

app.post('/api/animes/:id/view', (req, res) => {
  if (!animeById.has(req.params.id)) return res.status(404).json({ error: 'Animé introuvable.' });
  q.viewInc.run(req.params.id);
  res.json({ ok: true });
});

// auth
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USER_RE = /^[\p{L}\p{N}_.-]{3,20}$/u;

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!USER_RE.test(username)) {
    return res.status(400).json({
      error: "Nom d'utilisateur invalide (3 à 20 caractères : lettres, chiffres, . _ -).",
    });
  }
  if (!EMAIL_RE.test(email) || email.length > 120) {
    return res.status(400).json({ error: 'Adresse email invalide.' });
  }
  if (password.length < 8 || password.length > 72) {
    return res.status(400).json({ error: 'Le mot de passe doit contenir entre 8 et 72 caractères.' });
  }

  const existing = q.userExists.get(email, username);
  if (existing) {
    const field = existing.email?.toLowerCase() === email ? 'Cet email' : "Ce nom d'utilisateur";
    return res.status(409).json({ error: `${field} est déjà utilisé.` });
  }

  const hash = await bcrypt.hash(password, 10);
  try {
    const { lastInsertRowid } = q.insertUser.run(username, email, hash);
    q.notifAdd.run(
      `welcome:${lastInsertRowid}`,
      Number(lastInsertRowid),
      'welcome',
      null,
      `Bienvenue sur InfiniVerse, ${username} !`,
      'Ajoutez des animés à votre liste, notez-les et laissez vos avis.'
    );
    setSession(req, res, Number(lastInsertRowid));
    res.status(201).json({ user: { id: Number(lastInsertRowid), username, email } });
  } catch {
    res.status(409).json({ error: 'Ce compte existe déjà.' });
  }
});

// hash bidon pour éviter les timing attacks quand l'email n'existe pas
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 10);

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = q.userByEmail.get(email);
  const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
  if (!user || !ok) return res.status(401).json({ error: 'Email ou mot de passe incorrect.' });
  setSession(req, res, user.id);
  res.json({ user: publicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => {
  const user = currentUser(req);
  res.json({ user: user ? publicUser(user) : null });
});

// favoris
app.get('/api/favorites', requireAuth, (req, res) => {
  res.json(q.favList.all(req.user.id).map((r) => r.anime_id));
});

app.put('/api/favorites/:id', requireAuth, (req, res) => {
  if (!animeById.has(req.params.id)) return res.status(404).json({ error: 'Animé introuvable.' });
  q.favAdd.run(req.user.id, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/favorites/:id', requireAuth, (req, res) => {
  q.favDel.run(req.user.id, req.params.id);
  res.json({ ok: true });
});

// progression
app.get('/api/progress', requireAuth, (req, res) => {
  res.json(
    q.progList.all(req.user.id).map((r) => ({
      animeId: r.anime_id,
      season: r.season,
      episode: r.episode,
      time: r.time,
    }))
  );
});

app.put('/api/progress/:id', requireAuth, (req, res) => {
  const anime = animeById.get(req.params.id);
  if (!anime) return res.status(404).json({ error: 'Animé introuvable.' });

  const season = Number.parseInt(req.body?.season, 10);
  const episode = Number.parseInt(req.body?.episode, 10);
  const time = Math.max(0, Number(req.body?.time) || 0);

  if (!(season >= 1 && season <= anime.seasons.length) || !(episode >= 1 && episode <= anime.seasons[season - 1])) {
    return res.status(400).json({ error: 'Saison ou épisode invalide.' });
  }

  q.progSet.run(req.user.id, anime.id, season, episode, time);
  res.json({ ok: true });
});

// avis
app.get('/api/animes/:id/reviews', (req, res) => {
  const anime = animeById.get(req.params.id);
  if (!anime) return res.status(404).json({ error: 'Animé introuvable.' });

  const me = currentUser(req);
  const reviews = q.reviewsFor.all(anime.id).map((r) => ({
    id: r.id,
    username: r.username,
    rating: r.rating,
    comment: r.comment,
    createdAt: toIso(r.created_at),
    mine: !!me && me.id === r.user_id,
  }));

  const stats = withStats().find((a) => a.id === anime.id);

  res.json({
    summary: {
      average: stats.rating,
      count: stats.ratingCount,
      countLabel: formatReviewCount(stats.ratingCount),
    },
    reviews,
  });
});

app.put('/api/animes/:id/reviews', requireAuth, (req, res) => {
  const anime = animeById.get(req.params.id);
  if (!anime) return res.status(404).json({ error: 'Animé introuvable.' });

  const rating = Number.parseInt(req.body?.rating, 10);
  const comment = String(req.body?.comment ?? '').replace(/\r\n/g, '\n').trim();

  if (!(rating >= 1 && rating <= 5)) {
    return res.status(400).json({ error: 'Choisissez une note de 1 à 5 étoiles.' });
  }
  if (comment.length > 1000) {
    return res.status(400).json({ error: 'Votre avis ne peut pas dépasser 1000 caractères.' });
  }

  q.reviewInsert.run(req.user.id, anime.id, rating, comment);
  res.status(201).json({ ok: true });
});

app.delete('/api/animes/:id/reviews/:reviewId', requireAuth, (req, res) => {
  const reviewId = Number.parseInt(req.params.reviewId, 10);
  if (!reviewId) return res.status(400).json({ error: 'Avis invalide.' });

  const result = q.reviewDel.run(reviewId, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Avis introuvable ou non autorisé.' });
  }
  res.json({ ok: true });
});

app.get('/api/me/reviews', requireAuth, (req, res) => {
  res.json(
    q.reviewsOfUser.all(req.user.id).map((r) => ({
      id: r.id,
      animeId: r.anime_id,
      rating: r.rating,
      comment: r.comment,
      createdAt: toIso(r.created_at),
    }))
  );
});

// notifications
app.get('/api/notifications', (req, res) => {
  const me = currentUser(req);
  const fmt = (n, seen) => ({
    id: n.id,
    type: n.type,
    animeId: n.anime_id,
    title: n.title,
    body: n.body,
    createdAt: toIso(n.created_at),
    unread: seen !== null && n.created_at > seen,
  });

  if (!me) {
    return res.json({
      guest: true,
      unread: 0,
      items: q.notifsPublic.all().map((n) => fmt(n, null)),
    });
  }

  const { created_at, notif_seen_at } = q.userFull.get(me.id);
  const seen = notif_seen_at || created_at;
  const items = q.notifsFor.all(me.id).map((n) => fmt(n, seen));
  res.json({ guest: false, unread: items.filter((i) => i.unread).length, items });
});

app.post('/api/notifications/read', requireAuth, (req, res) => {
  q.notifSeen.run(req.user.id);
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Route introuvable.' }));

// fichiers statiques
app.use(
  express.static(PUBLIC_DIR, {
    extensions: ['html'],
    maxAge: IS_PROD ? '1h' : 0,
    setHeaders(res, file) {
      if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  })
);

app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, '404.html')));

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Requête invalide.' });
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`InfiniVerse démarré sur http://localhost:${PORT}`);
  });
}

module.exports = app;
