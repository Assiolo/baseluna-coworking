const express = require('express');
const cp = require('cookie-parser');
const bc = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const db = require('./db');
const printRoutes = require('./print-routes');
const opsRoutes = require('./ops-routes');
const rules = require('./lib/rules');
const consents = require('./lib/consents');
const healthCors = require('./lib/health-cors');

const D = path.join(__dirname, 'data');
const DB = path.join(D, 'db.json');
const FP = path.join(D, 'floorplan.json');
const CF = path.join(D, 'config.json');
const NF = path.join(D, 'notifications.json');
const fp = () => JSON.parse(fs.readFileSync(FP));
const cfg = () => { try { return JSON.parse(fs.readFileSync(CF)); } catch { return {}; } };
const notify = (n) => {
  let a = [];
  try { a = JSON.parse(fs.readFileSync(NF)); } catch { /* file assente */ }
  a.push({ ...n, created: new Date().toISOString(), sent: false });
  fs.writeFileSync(NF, JSON.stringify(a, null, 1));
};
const linkFor = (m, amt) => {
  const u = (cfg()[m + 'PaymentUrl'] || '').trim();
  if (!u) return null;
  return u.replace(/\{amount_cents\}/g, Math.round(amt * 100)).replace(/\{amount\}/g, amt);
};

const app = express();
app.set('trust proxy', 1);

// Opzionale, solo /api/health. Senza V2_STATIC_ORIGINS non aggiunge header.
// Vedi v2/README.md. Non cambia le altre rotte.
app.use((q, s, next) => {
  if (!healthCors.isHealthPath(q.path)) return next();
  healthCors.applyHealthCors(q, s);
  if (q.method === 'OPTIONS') return s.sendStatus(204);
  return next();
});

const DB_DOWN = { ok: false, error: 'Servizio temporaneamente non disponibile, riprova più tardi' };

app.use((q, s, next) => {
  const p = q.path || '';
  if (!p.startsWith('/api/') || p === '/api/site' || p === '/api/hots' || db.isReady()) return next();
  s.status(503).json(DB_DOWN);
});

printRoutes.mountWebhook(app);
app.use(express.json({ limit: '8mb' }), cp(), express.static(path.join(__dirname, 'public')));

const pub = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, bio: u.bio || '', avatar: u.avatar || '', title: u.title || '' });
const COOKIE_MS = 30 * 24 * 60 * 60 * 1000;
const cookieBase = (q) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production' || q.secure,
  path: '/',
});
const cookieOpts = (q) => ({ ...cookieBase(q), maxAge: COOKIE_MS });

const auth = async (q, s, n) => {
  q.u = await db.userBySession(q.cookies && q.cookies.sid);
  if (!q.u) return s.status(401).json({ error: 'Non autenticato' });
  return n();
};
const admin = (q, s, n) => {
  if (q.u.role !== 'admin') return s.status(403).json({ error: 'Solo admin' });
  try { require('./lib/safety').considerMail(); } catch (err) { console.error(err.message); }
  return n();
};
const flag = (v) => v === true || v === 'on' || v === '1' || v === 'true';

async function login(q, s, u) {
  const t = crypto.randomBytes(24).toString('hex');
  await db.createSession(t, u.id);
  s.cookie('sid', t, cookieOpts(q));
  s.json(pub(u));
}

app.get('/api/health', async (q, s) => {
  try {
    await db.ping();
    s.json({ ok: true });
  } catch (err) {
    console.error('health check failed:', err.message);
    s.status(503).json({ ok: false });
  }
});

app.post('/api/register', async (q, s) => {
  const body = q.body || {};
  const { name, email, password } = body;
  if (!name || !email || !password || password.length < 6) return s.status(400).json({ error: 'Compila tutti i campi (password min 6)' });
  if (!flag(body.rules)) return s.status(400).json({ error: 'Per creare l\'account serve l\'accettazione del Regolamento e dell\'Informativa privacy' });
  const doc = await rules.publicDocument();
  const user = await db.createUser({
    name,
    email: email.toLowerCase(),
    hash: bc.hashSync(password, 10),
    acceptance: {
      version: doc.version,
      ip: String(q.ip || '').slice(0, 80),
      userAgent: String(q.get('user-agent') || '').slice(0, 300),
    },
    consents: [
      { kind: 'promo', granted: flag(body.promo) },
      { kind: 'photo', granted: flag(body.photo) },
    ],
  });
  if (!user) return s.status(409).json({ error: 'Email già registrata' });
  rules.invalidateCache();
  await login(q, s, user);
});

app.post('/api/login', async (q, s) => {
  const u = await db.userByEmail((q.body.email || '').toLowerCase());
  if (!u || !bc.compareSync(q.body.password || '', u.hash)) return s.status(401).json({ error: 'Credenziali non valide' });
  if (!u.active) return s.status(403).json({ error: 'Account disattivato' });
  await login(q, s, u);
});

app.post('/api/logout', async (q, s) => {
  await db.deleteSession(q.cookies && q.cookies.sid);
  s.clearCookie('sid', cookieBase(q)).json({ ok: 1 });
});

app.get('/api/me', auth, async (q, s) => {
  s.json({ ...pub(q.u), consents: await consents.latest(q.u.id) });
});

const AVATAR_SIDE = 256;
const AVATAR_MAX_OUT = 80 * 1024;

async function compressAvatar(input) {
  const fitted = () => sharp(input, { failOn: 'error', animated: false, limitInputPixels: 40_000_000 })
    .rotate()
    .resize(AVATAR_SIDE, AVATAR_SIDE, { fit: 'cover', position: 'centre', withoutEnlargement: true })
    .flatten({ background: '#ffffff' });
  let quality = 65;
  let bytes = await fitted().jpeg({ quality, mozjpeg: true }).toBuffer();
  while (bytes.length > AVATAR_MAX_OUT && quality > 30) {
    quality -= 10;
    bytes = await fitted().jpeg({ quality, mozjpeg: true }).toBuffer();
  }
  return { bytes, contentType: 'image/jpeg' };
}

app.patch('/api/me/profile', auth, async (q, s) => {
  const b = q.body || {};
  const patch = {};
  if (typeof b.bio === 'string') patch.bio = b.bio.slice(0, 400);
  if (typeof b.title === 'string') patch.title = b.title.slice(0, 60);
  if (typeof b.name === 'string' && b.name.trim()) patch.name = b.name.trim().slice(0, 60);
  const u = await db.updateUser(q.u.id, patch);
  const consentPatch = {};
  if ('promo' in b) consentPatch.promo = flag(b.promo);
  if ('photo' in b) consentPatch.photo = flag(b.photo);
  const saved = Object.keys(consentPatch).length
    ? await consents.save(q.u.id, consentPatch)
    : await consents.latest(q.u.id);
  s.json({ ...pub(u), consents: saved });
});

app.post('/api/me/avatar', auth, async (q, s) => {
  const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec((q.body || {}).image || '');
  if (!m) return s.status(400).json({ error: 'Immagine non valida (PNG, JPG o WEBP)' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 5e6) return s.status(400).json({ error: 'Max 5 MB' });
  let packed;
  try {
    packed = await compressAvatar(buf);
  } catch {
    return s.status(400).json({ error: 'Immagine non valida (PNG, JPG o WEBP)' });
  }
  const u = await db.saveAvatar(q.u.id, packed.bytes, packed.contentType);
  s.json(pub(u));
});

app.get('/api/users/:id/avatar', async (q, s) => {
  const id = Number(q.params.id);
  if (!Number.isInteger(id)) return s.sendStatus(404);
  const img = await db.getAvatar(id);
  if (!img) return s.sendStatus(404);
  const viewer = await db.userBySession(q.cookies && q.cookies.sid);
  const owner = viewer && viewer.id === id;
  const isAdmin = viewer && viewer.role === 'admin';
  if (!owner && !isAdmin && !(await consents.photoVisible(id))) return s.sendStatus(404);
  const mime = /^image\/(jpeg|png|webp)$/.test(img.contentType) ? img.contentType : 'application/octet-stream';
  s.set('Content-Type', mime);
  s.set('Cache-Control', 'private, max-age=3600');
  s.set('X-Content-Type-Options', 'nosniff');
  s.send(img.bytes);
});

app.get('/api/site', (q, s) => {
  const c = cfg();
  s.json({ heroImage: c.heroImage || '', heroVideo: c.heroVideo || '', paypalPaymentUrl: c.paypalPaymentUrl || '', satispayPaymentUrl: c.satispayPaymentUrl || '' });
});
app.get('/api/floorplan', async (q, s) => {
  const plan = fp();
  plan.pricing = await db.getPricing();
  s.json(plan);
});

app.get('/api/today', async (q, s) => {
  const iso = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
  const u = await db.userBySession(q.cookies && q.cookies.sid);
  const rows = (await db.todayBookings(iso)).map((b) => {
    const row = { deskId: b.deskId, slot: b.slot, status: b.status, mine: !!(u && b.userId === u.id) };
    if (u) { row.name = b.name || 'Ospite'; row.userId = b.userId; }
    return row;
  });
  s.json({ date: iso, bookings: rows });
});

app.get('/api/availability', auth, async (q, s) => {
  const { from, to } = q.query;
  if (!from || !to) return s.json([]);
  const rows = await db.availability(from, to);
  s.json(rows.map((b) => ({ deskId: b.deskId, date: b.date, slot: b.slot, mine: b.userId === q.u.id })));
});

const days = (m) => {
  const [y, mo] = m.split('-').map(Number);
  const r = [];
  for (let d = 1; d <= new Date(y, mo, 0).getDate(); d++) {
    const dt = new Date(y, mo - 1, d);
    if (dt.getDay() % 6) r.push(`${m}-${String(d).padStart(2, '0')}`);
  }
  return r;
};

app.post('/api/bookings', auth, async (q, s) => {
  const blocked = await rules.acceptanceBlock(q.u.id);
  if (blocked) return s.status(403).json(blocked);
  const { deskId, mode, date, month, slot, payment } = q.body || {};
  const P = fp();
  const pricing = await db.getPricing();
  if (!P.desks.find((d) => d.id === deskId)) return s.status(400).json({ error: 'Scrivania non valida' });
  if (!['bonifico', 'paypal', 'contanti', 'satispay'].includes(payment)) return s.status(400).json({ error: 'Scegli un metodo di pagamento' });
  let dates, sl, price;
  if (mode === 'mensile') {
    if (!/^\d{4}-\d{2}$/.test(month || '')) return s.status(400).json({ error: 'Mese non valido' });
    dates = days(month);
    sl = 'giornata';
    price = pricing.mensile;
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !pricing[slot]) return s.status(400).json({ error: 'Data o fascia non valida' });
    dates = [date];
    sl = slot;
    price = pricing[slot];
  }
  const bookMode = mode === 'mensile' ? 'mensile' : 'giornaliero';
  const online = ['satispay', 'paypal'].includes(payment);
  const st = online ? 'in attesa di pagamento' : 'da saldare';
  const result = await db.createBookingSet({
    userId: q.u.id, deskId, dates, slot: sl, mode: bookMode, payment, status: st, price,
  });
  if (result.conflict) {
    return s.status(409).json({ error: `${deskId} è già occupata il ${result.conflict.date} (${result.conflict.slot})` });
  }
  if (payment === 'contanti') {
    notify({
      type: 'contanti_da_riscuotere',
      to: 'owner (Base Luna Studio)',
      group: result.group,
      user: q.u.name,
      email: q.u.email,
      deskId,
      from: dates[0],
      to_date: dates[dates.length - 1],
      days: dates.length,
      slot: sl,
      amount: price,
      text: `Prenotazione in contanti: ${q.u.name} (${q.u.email}) — scrivania ${deskId}, ${dates[0]}${dates.length > 1 ? ' → ' + dates[dates.length - 1] + ' (' + dates.length + ' giorni)' : ' (' + sl + ')'}, €${price} da riscuotere.`,
    });
  }
  s.json({ ok: 1, group: result.group, amount: price, days: dates.length, status: st, payUrl: online ? `/pay/${payment}?g=${result.group}` : null });
});

app.get('/api/pay/:g', auth, async (q, s) => {
  const p = await db.paymentByGroup(q.params.g);
  if (!p || (p.userId !== q.u.id && q.u.role !== 'admin')) return s.status(404).json({ error: 'Pagamento non trovato' });
  s.json({ ...p, link: linkFor(p.method, p.amount) });
});

app.post('/api/pay/:g/reported', auth, async (q, s) => {
  const ok = await db.markPaymentReported(q.params.g, q.u.id);
  if (!ok) return s.sendStatus(404);
  s.json({ ok: 1 });
});

app.post('/api/admin/pay/:g/paid', auth, admin, async (q, s) => {
  const ok = await db.markPaymentPaid(q.params.g);
  if (!ok) return s.sendStatus(404);
  s.json({ ok: 1 });
});

app.get('/api/admin/payments', auth, admin, async (q, s) => {
  s.json(await db.listOpenPayments());
});

app.get('/api/admin/pricing', auth, admin, async (q, s) => {
  s.json(await db.getPricing());
});

app.patch('/api/admin/pricing', auth, admin, async (q, s) => {
  const b = q.body || {};
  const keys = ['mattina', 'pomeriggio', 'giornata', 'mensile'];
  const patch = {};
  for (const k of keys) {
    if (k in b) {
      const n = Number(b[k]);
      if (!Number.isFinite(n) || n < 0) return s.status(400).json({ error: 'Prezzo non valido: ' + k });
      patch[k] = Math.round(n * 100) / 100;
    }
  }
  s.json(await db.updatePricing(patch));
});

app.get('/pay/:m', (q, s) => s.sendFile(path.join(__dirname, 'public/pay.html')));

app.get('/api/bookings/mine', auth, async (q, s) => {
  s.json(await db.listBookingsForUser(q.u.id));
});

app.delete('/api/bookings/:id', auth, async (q, s) => {
  const b = await db.getBooking(q.params.id);
  if (!b || (b.userId !== q.u.id && q.u.role !== 'admin')) return s.status(404).json({ error: 'Non trovata' });
  await db.cancelBooking(q.params.id);
  s.json({ ok: 1 });
});

app.get('/api/admin/users', auth, admin, async (q, s) => {
  const rows = await db.listUsers();
  s.json(rows.map(({ user, bookings }) => ({ ...pub(user), bookings })));
});

app.patch('/api/admin/users/:id', auth, admin, async (q, s) => {
  const u = await db.userById(+q.params.id);
  if (!u) return s.sendStatus(404);
  if (u.id === q.u.id) return s.status(400).json({ error: 'Non puoi modificare te stesso' });
  const patch = {};
  if ('active' in q.body) patch.active = !!q.body.active;
  if (q.body.role) patch.role = q.body.role === 'admin' ? 'admin' : 'user';
  const updated = await db.updateUser(u.id, patch);
  s.json(pub(updated));
});

app.get('/api/admin/bookings', auth, admin, async (q, s) => {
  s.json(await db.listBookingsAdmin());
});

app.delete('/api/admin/users/:id', auth, admin, async (q, s) => {
  const id = +q.params.id;
  const u = await db.userById(id);
  if (!u) return s.sendStatus(404);
  if (u.id === q.u.id) return s.status(400).json({ error: 'Non puoi eliminare te stesso' });
  await db.deleteUser(id);
  s.json({ ok: 1 });
});

app.post('/api/admin/bookings/cancel-day', auth, admin, async (q, s) => {
  const day = (q.body || {}).date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return s.status(400).json({ error: 'Data non valida' });
  const n = await db.cancelDay(day);
  s.json({ ok: 1, cancelled: n });
});

app.post('/api/admin/bookings/cancel-month', auth, admin, async (q, s) => {
  const month = (q.body || {}).month;
  if (!/^\d{4}-\d{2}$/.test(month || '')) return s.status(400).json({ error: 'Mese non valido' });
  const n = await db.cancelMonth(month);
  s.json({ ok: 1, cancelled: n });
});

app.get('/api/hots', (q, s) => {
  const fpJs = path.join(__dirname, 'public', 'floorplan.js');
  const txt = fs.readFileSync(fpJs, 'utf8');
  const hots = {};
  for (const id of ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']) {
    const mm = txt.match(new RegExp(id + ':(\\[[^\\n]+\\])'));
    if (!mm) return s.status(500).json({ error: 'HOTS mancante: ' + id });
    hots[id] = JSON.parse(mm[1]);
  }
  s.json({ hots, version: (txt.match(/v(\d{8}\w)/) || [])[1] || null });
});

app.post('/api/hots', (q, s) => {
  const h = q.body && q.body.hots;
  if (!h) return s.status(400).json({ error: 'hots richiesti' });
  for (const id of ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']) {
    if (!Array.isArray(h[id]) || h[id].length !== 4) return s.status(400).json({ error: 'Formato ' + id });
  }
  const fpJs = path.join(__dirname, 'public', 'floorplan.js');
  let txt = fs.readFileSync(fpJs, 'utf8');
  const block = [' _HOTS:{'];
  for (const id of ['A1', 'A2', 'A3', 'B1', 'B2', 'B3']) {
    const pts = h[id].map((p) => '[' + (+p[0]).toFixed(1) + ',' + (+p[1]).toFixed(1) + ']').join(',');
    block.push('   ' + id + ':[' + pts + '],');
  }
  block.push(' },');
  const next = txt.replace(/ _HOTS:\{[\s\S]*?\n \},/, block.join('\n'));
  if (next === txt) return s.status(500).json({ error: 'Sostituzione fallita' });
  const ver = '20261102u';
  const stamped = next.replace(/v20261102\w/g, 'v' + ver).replace(/\?v=20261102\w/g, '?v=' + ver);
  fs.writeFileSync(fpJs, stamped);
  const idx = path.join(__dirname, 'public', 'index.html');
  if (fs.existsSync(idx)) {
    let i = fs.readFileSync(idx, 'utf8');
    i = i.replace(/\?v=20261102\w/g, '?v=' + ver);
    fs.writeFileSync(idx, i);
  }
  s.json({ ok: 1, version: 'v' + ver, hots: h });
});

printRoutes.mount(app);
opsRoutes.mount(app, { auth, admin });

app.get(/^\/(?!api).*/, (q, s) => s.sendFile(path.join(__dirname, 'public/index.html')));

app.use((err, q, s, next) => {
  console.error(err);
  if (s.headersSent) return next(err);
  if (err.type === 'entity.too.large' || err.status === 413) {
    return s.status(413).json({ error: 'File troppo grande (max 25 MB)' });
  }
  if (err.expose && err.status && err.status < 500) {
    return s.status(err.status).json({ error: err.message });
  }
  if (err.expose && err.status === 502) {
    return s.status(502).json({ error: err.message });
  }
  s.status(500).json({ error: 'Errore del server' });
});

let server;
let retryTimer = null;
let dbUrl = '';

// Neon free sospende il compute dopo circa 5 minuti senza query.
// I tentativi non devono essere più frequenti: al ritorno della quota
// un retry più fitto terrebbe il database sveglio. Al primo successo
// il timer non viene più armato e non c'è alcun ping periodico.
const DB_RETRY_MS = 5 * 60 * 1000;

function shutdown() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  const done = () => db.close().catch(() => {}).finally(() => process.exit(0));
  if (server) server.close(done);
  else done();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

function scheduleDbRetry() {
  if (db.isReady() || retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    runDbInit();
  }, DB_RETRY_MS);
  retryTimer.unref();
}

async function runDbInit() {
  if (db.isReady()) return;
  try {
    await db.init({
      connectionString: dbUrl,
      importPath: DB,
      floorplanPath: FP,
      publicRoot: path.join(__dirname, 'public'),
      compressAvatar,
    });
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    printRoutes.logConfig();
  } catch (err) {
    const message = String(err && err.message || err).replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgres://***');
    console.error('Postgres non raggiungibile, nuovo tentativo tra 5 minuti:', message);
    scheduleDbRetry();
  }
}

function boot() {
  const url = process.env.DATABASE_URL;
  if (!url || !String(url).trim()) {
    console.error('FATAL: DATABASE_URL non impostata. Il server non parte: utenti, sessioni, prenotazioni, pagamenti, prezzi dei pacchetti e avatar stanno su Postgres. Nessun ripiego su file locali, perché il disco viene azzerato a ogni deploy su Render.');
    process.exit(1);
  }
  dbUrl = String(url).trim();
  const PORT = process.env.PORT || 5173;
  server = app.listen(PORT, '0.0.0.0', () => console.log('Base Luna Coworking su http://localhost:' + PORT));
  runDbInit();
}

boot();

module.exports = { app };
