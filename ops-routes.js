const db = require('./db');
const rules = require('./lib/rules');
const presence = require('./lib/presence');
const safety = require('./lib/safety');

function meta(q) {
  return {
    ip: String((q && q.ip) || '').slice(0, 80),
    ua: String((q && q.get && q.get('user-agent')) || '').slice(0, 300),
  };
}

function fail(s, err) {
  const status = err && err.status && err.status < 500 ? err.status : 500;
  if (status >= 500) console.error(err);
  s.status(status).json({ error: status >= 500 ? 'Errore del server' : err.message });
}

function hasEditorBody(body) {
  if (!body) return false;
  return !!(body.sections || body.fields || typeof body.cctv === 'boolean');
}

function mount(app, { auth, admin }) {
  app.get('/regolamento', async (q, s) => {
    s.set('Cache-Control', 'no-store');
    try {
      const doc = await rules.publicDocument();
      s.type('html').send(rules.renderPage(doc));
    } catch (err) {
      console.error(err);
      s.type('html').send(rules.renderPage(rules.fileDocument()));
    }
  });

  app.get('/api/rules', async (q, s) => {
    try {
      const doc = await rules.publicDocument();
      const u = await db.userBySession(q.cookies && q.cookies.sid);
      const accepted = u ? await rules.hasAccepted(u.id) : false;
      s.json({
        ok: true,
        version: doc.version,
        updated: doc.updated,
        cctv: !!doc.cctv,
        accepted: !!accepted,
        sections: rules.publicSections(doc),
      });
    } catch (err) { fail(s, err); }
  });

  app.post('/api/rules/accept', auth, async (q, s) => {
    try {
      const m = meta(q);
      s.json(await rules.acceptCurrent(q.u.id, m.ip, m.ua));
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/rules', auth, admin, async (q, s) => {
    try { s.json(await rules.editorState()); }
    catch (err) { fail(s, err); }
  });

  app.put('/api/admin/rules/draft', auth, admin, async (q, s) => {
    try { s.json(await rules.saveDraft(q.u.id, q.body || {})); }
    catch (err) { fail(s, err); }
  });

  app.post('/api/admin/rules/publish', auth, admin, async (q, s) => {
    try {
      if (!q.body || q.body.confirm !== true) {
        return s.status(400).json({ error: 'Conferma la pubblicazione' });
      }
      s.json(await rules.publish(q.u.id, hasEditorBody(q.body) ? q.body : null));
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/rules/versions/:version', auth, admin, async (q, s) => {
    try {
      const doc = await rules.versionDocument(q.params.version);
      if (!doc) return s.status(404).json({ error: 'Versione non trovata' });
      s.json(doc);
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/rules/acceptances.csv', auth, admin, async (q, s) => {
    try {
      const list = await rules.listAcceptances();
      s.set('Content-Type', 'text/csv; charset=utf-8');
      s.set('Content-Disposition', 'attachment; filename="accettazioni-regolamento.csv"');
      s.send(rules.acceptancesCsv(list));
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/rules/acceptances', auth, admin, async (q, s) => {
    try { s.json(await rules.listAcceptances()); }
    catch (err) { fail(s, err); }
  });

  app.get('/api/presence/me', auth, async (q, s) => {
    try { s.json(await presence.mine(q.u.id)); }
    catch (err) { fail(s, err); }
  });

  app.post('/api/presence/in', auth, async (q, s) => {
    try { s.json(await presence.checkIn(q.u.id)); }
    catch (err) { fail(s, err); }
  });

  app.post('/api/presence/out', auth, async (q, s) => {
    try { s.json(await presence.checkOut(q.u.id)); }
    catch (err) { fail(s, err); }
  });

  app.get('/api/admin/presence.csv', auth, admin, async (q, s) => {
    try {
      const list = await presence.history(q.query.from, q.query.to);
      s.set('Content-Type', 'text/csv; charset=utf-8');
      s.set('Content-Disposition', 'attachment; filename="presenze.csv"');
      s.send(presence.historyCsv(list));
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/presence/history', auth, admin, async (q, s) => {
    try { s.json(await presence.history(q.query.from, q.query.to)); }
    catch (err) { fail(s, err); }
  });

  app.get('/api/admin/presence', auth, admin, async (q, s) => {
    try { s.json(await presence.nowList()); }
    catch (err) { fail(s, err); }
  });

  app.put('/api/admin/presence/grants', auth, admin, async (q, s) => {
    try {
      const userId = Number(q.body && q.body.userId);
      if (!Number.isInteger(userId)) return s.status(400).json({ error: 'Utente non valido' });
      const user = await db.userById(userId);
      if (!user) return s.status(404).json({ error: 'Utente non trovato' });
      s.json(await presence.setGrant(userId, !!(q.body && q.body.allowed)));
    } catch (err) { fail(s, err); }
  });

  app.get('/api/admin/safety', auth, admin, async (q, s) => {
    try { s.json(await safety.overview()); }
    catch (err) { fail(s, err); }
  });

  app.post('/api/admin/safety/checks', auth, admin, async (q, s) => {
    try {
      const b = q.body || {};
      const row = await safety.addCheck({
        checkedOn: b.checkedOn,
        kind: b.kind,
        result: b.result,
        notes: b.notes,
        userId: q.u.id,
        userName: q.u.name,
      });
      s.status(201).json(row);
    } catch (err) { fail(s, err); }
  });

  app.put('/api/admin/safety/deadlines/:id', auth, admin, async (q, s) => {
    try { s.json(await safety.updateDeadline(q.params.id, q.body || {}, q.u.id)); }
    catch (err) { fail(s, err); }
  });

  app.put('/api/admin/safety/checklist/:id', auth, admin, async (q, s) => {
    try { s.json(await safety.updateChecklist(q.params.id, q.body || {}, q.u.id)); }
    catch (err) { fail(s, err); }
  });
}

module.exports = { mount };
