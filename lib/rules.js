const fs = require('fs');
const path = require('path');
const db = require('../db');
const rome = require('./rome');

const FILE = path.join(__dirname, '..', 'content', 'regolamento.json');
const TTL_MS = 60 * 1000;

const FIELDS = [
  { key: 'address', label: 'Indirizzo dello studio', token: '{{indirizzo}}' },
  { key: 'hours', label: 'Orari di accesso', token: '{{orari}}' },
  { key: 'referent', label: 'Contatto del referente', token: '{{referente}}' },
  { key: 'privacyContact', label: 'Contatto del titolare privacy', token: '{{contatto_privacy}}' },
  { key: 'pec', label: 'PEC o email', token: '{{pec}}' },
  { key: 'extinguisher', label: 'Posizione dell\'estintore', token: '{{estintore}}' },
  { key: 'firstAid', label: 'Cassetta di primo soccorso', token: '{{primo_soccorso}}' },
  { key: 'exits', label: 'Uscite', token: '{{uscite}}' },
  { key: 'assemblyPoint', label: 'Punto di raccolta', token: '{{raccolta}}' },
  { key: 'phones', label: 'Numeri utili', token: '{{numeri}}' },
  { key: 'cctvAreas', label: 'Aree riprese dalla videosorveglianza', token: '{{aree}}', whenCctv: true },
];

const SECTION_IDS = ['regolamento', 'emergenza', 'privacy', 'videosorveglianza'];

let docCache = null;
const acceptCache = new Map();

function invalidateCache() {
  docCache = null;
  acceptCache.clear();
}

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
  }[c]));
}

function readRawFile() {
  return JSON.parse(fs.readFileSync(FILE, 'utf8'));
}

function shape(src, fallback) {
  const from = src && typeof src === 'object' ? src : {};
  const fb = fallback && typeof fallback === 'object' ? fallback : null;
  const fbFields = (fb && fb.fields) || {};
  const fbSections = (fb && fb.sections) || [];
  const fields = {};
  for (const f of FIELDS) {
    const raw = from.fields && from.fields[f.key] != null ? from.fields[f.key] : fbFields[f.key];
    fields[f.key] = String(raw == null ? '' : raw).replace(/[\r\n\u0000]+/g, ' ').trim().slice(0, 500);
  }
  const sections = SECTION_IDS.map((id) => {
    const found = Array.isArray(from.sections) ? from.sections.find((s) => s && s.id === id) : null;
    const base = fbSections.find((s) => s.id === id) || {};
    const title = String((found && found.title) || base.title || id).replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
    const body = String(found && found.body != null ? found.body : (base.body || '')).slice(0, 30000);
    return { id, title, body };
  });
  let cctv = false;
  if (from && typeof from.cctv === 'boolean') cctv = from.cctv;
  else if (fb && typeof fb.cctv === 'boolean') cctv = fb.cctv;
  const version = String(from.version || (fb && fb.version) || '2026-12-1').trim().slice(0, 40);
  const updated = String(from.updated || (fb && fb.updated) || rome.romeToday()).trim().slice(0, 10);
  return { version, updated, cctv, fields, sections };
}

function fileDocument() {
  return shape(readRawFile(), null);
}

function nextVersion(version) {
  const m = String(version || '').match(/^(.*?)(\d+)$/);
  if (!m) return (version ? String(version) + '-' : '2026-12-') + '1';
  return m[1] + String(Number(m[2]) + 1);
}

function substitute(text, fields) {
  let out = String(text || '');
  const bag = fields || {};
  for (const f of FIELDS) {
    const value = String(bag[f.key] || '').trim();
    out = out.split(f.token).join(value || '[DA COMPILARE]');
  }
  return out;
}

function missingFields(doc) {
  return FIELDS.filter((f) => {
    if (f.whenCctv && !doc.cctv) return false;
    return !String((doc.fields && doc.fields[f.key]) || '').trim();
  }).map((f) => ({ key: f.key, label: f.label, token: f.token }));
}

function visibleSections(doc) {
  return (doc.sections || []).filter((s) => s.id !== 'videosorveglianza' || doc.cctv);
}

function substance(doc) {
  return JSON.stringify({
    cctv: !!doc.cctv,
    fields: doc.fields,
    sections: (doc.sections || []).map((s) => [s.id, s.title, s.body]),
  });
}

function renderInline(src) {
  let t = escapeHtml(src);
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, label, url) => {
    const href = url.replace(/&amp;/g, '&');
    if (!/^https?:\/\//i.test(href) && !href.startsWith('/')) return label;
    return '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener">' + label + '</a>';
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>');
  return t;
}

function renderMarkdown(src) {
  const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (line.startsWith('## ')) {
      blocks.push('<h3>' + renderInline(line.slice(3)) + '</h3>');
      i += 1;
      continue;
    }
    if (/^[-*] /.test(line)) {
      const items = [];
      while (i < lines.length && /^[-*] /.test(lines[i])) {
        items.push('<li>' + renderInline(lines[i].slice(2)) + '</li>');
        i += 1;
      }
      blocks.push('<ul>' + items.join('') + '</ul>');
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !lines[i].startsWith('## ') && !/^[-*] /.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push('<p>' + renderInline(para.join(' ')) + '</p>');
  }
  return blocks.join('\n');
}

function publicSections(doc) {
  return visibleSections(doc).map((s) => ({
    id: s.id,
    title: s.title,
    body: substitute(s.body, doc.fields),
  }));
}

function renderPage(doc) {
  const sections = publicSections(doc);
  const toc = sections.map((s) => `<a href="#${escapeHtml(s.id)}">${escapeHtml(s.title)}</a>`).join('');
  const body = sections.map((s) => (
    `<section class="glass rules-sec" id="${escapeHtml(s.id)}">`
    + `<h2>${escapeHtml(s.title)}</h2>`
    + renderMarkdown(s.body)
    + '</section>'
  )).join('\n');
  return `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<title>Regolamento · Base Luna</title><link rel="stylesheet" href="/style.css?v=20261202a"></head>`
    + `<body class="rules-body"><div class="bg"><i></i><i></i><i></i></div>`
    + `<nav class="glass"><b class="brand"><i class="dot"></i>Base <span>Luna</span></b>`
    + `<div class="nav-links"><a href="/">Home</a><a href="/regolamento" class="on">Regolamento</a></div></nav>`
    + `<main class="rules-doc">`
    + `<div id="rules-review" class="glass rules-review" hidden>`
    + `<p><b>Bozza da verificare.</b> Prima di considerarla definitiva, falla leggere a un RSPP o a un tecnico antincendio.</p>`
    + `</div>`
    + `<header class="rules-head"><p class="kick">Base Luna Studio · Torino</p>`
    + `<h1>Regole del coworking</h1>`
    + `<p class="sub">Versione ${escapeHtml(doc.version)} · aggiornato il ${escapeHtml(doc.updated)}. `
    + `Studio di 6 postazioni gestito da Base Luna Studio S.r.l.</p>`
    + `<nav class="rules-toc">${toc}</nav></header>`
    + body
    + `<footer class="foot"><b>Base <span>Luna</span> Studio</b><small><a href="/">Torna al sito</a></small></footer>`
    + `</main><script>(function(){fetch('/api/me',{headers:{'accept':'application/json'}}).then(function(r){return r.ok?r.json():null}).then(function(u){if(u&&u.role==='admin'){var n=document.getElementById('rules-review');if(n)n.hidden=false}}).catch(function(){})})();</script>`
    + `</body></html>`;
}

function signText(doc) {
  const show = (key) => String((doc.fields && doc.fields[key]) || '').trim() || '[DA COMPILARE]';
  return [
    'AREA VIDEOSORVEGLIATA',
    '',
    'Le immagini sono registrate da Base Luna Studio S.r.l. per la sicurezza delle persone e la tutela del patrimonio.',
    'Base giuridica: legittimo interesse. Il cartello informa chi entra; il consenso resta un istituto diverso.',
    'Titolare: Base Luna Studio S.r.l.',
    'Sede: ' + show('address'),
    'Contatto: ' + show('privacyContact'),
    'PEC o email: ' + show('pec'),
    'Aree riprese: ' + show('cctvAreas'),
    'Conservazione: massimo 72 ore, salvo esigenze specifiche di tutela.',
    'Informativa completa: pagina Regolamento del sito, sezione Videosorveglianza.',
  ].join('\n');
}

async function publishedRow() {
  const { rows } = await db.getPool().query(
    `SELECT version, content, updated_at, updated_by
     FROM rules_content
     WHERE status = 'published'
     ORDER BY updated_at DESC, version DESC
     LIMIT 1`
  );
  return rows[0] || null;
}

async function publicDocument() {
  if (!db.isReady()) return fileDocument();
  if (docCache && Date.now() - docCache.at < TTL_MS) return docCache.doc;
  let doc = fileDocument();
  try {
    const row = await publishedRow();
    if (row && row.content) doc = shape(row.content, null);
  } catch (err) {
    console.error('Regolamento letto dal file di default:', err.message);
    doc = fileDocument();
  }
  docCache = { at: Date.now(), doc };
  return doc;
}

async function hasAccepted(userId) {
  const doc = await publicDocument();
  const key = String(userId) + '\n' + doc.version;
  const hit = acceptCache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ok;
  let ok = false;
  if (db.isReady()) {
    const { rows } = await db.getPool().query(
      'SELECT 1 FROM rules_acceptances WHERE user_id = $1 AND version = $2 LIMIT 1',
      [userId, doc.version]
    );
    ok = rows.length > 0;
  }
  acceptCache.set(key, { ok, at: Date.now() });
  return ok;
}

async function acceptanceBlock(userId) {
  if (await hasAccepted(userId)) return null;
  return { ok: false, error: 'Devi accettare il regolamento', code: 'RULES_NOT_ACCEPTED' };
}

async function acceptCurrent(userId, ip, userAgent) {
  const doc = await publicDocument();
  const ins = await db.getPool().query(
    `INSERT INTO rules_acceptances (user_id, version, ip, user_agent)
     VALUES ($1,$2,$3,$4)
     ON CONFLICT (user_id, version) DO NOTHING
     RETURNING id`,
    [userId, doc.version, ip || null, (userAgent || '').slice(0, 300) || null]
  );
  acceptCache.set(String(userId) + '\n' + doc.version, { ok: true, at: Date.now() });
  return { ok: true, version: doc.version, already: ins.rowCount === 0 };
}

async function seedIfEmpty() {
  const { rows } = await db.getPool().query(`SELECT 1 FROM rules_content WHERE status = 'published' LIMIT 1`);
  if (rows.length) return false;
  const doc = fileDocument();
  await db.getPool().query(
    `INSERT INTO rules_content (version, status, content) VALUES ($1, 'published', $2::jsonb)`,
    [doc.version, JSON.stringify(doc)]
  );
  invalidateCache();
  return true;
}

async function editorState() {
  const published = await publicDocument();
  const draftQ = await db.getPool().query(
    `SELECT content, updated_at FROM rules_content WHERE status = 'draft' ORDER BY updated_at DESC LIMIT 1`
  );
  const draft = draftQ.rows[0] && draftQ.rows[0].content ? shape(draftQ.rows[0].content, published) : published;
  draft.version = published.version;
  const historyQ = await db.getPool().query(
    `SELECT c.version, c.updated_at, u.name AS updated_by_name
     FROM rules_content c
     LEFT JOIN users u ON u.id = c.updated_by
     WHERE c.status = 'published'
     ORDER BY c.updated_at DESC, c.version DESC`
  );
  return {
    publishedVersion: published.version,
    publishedUpdated: published.updated,
    draft,
    missing: missingFields(draft),
    dirty: substance(draft) !== substance(published),
    fields: FIELDS.map((f) => ({ key: f.key, label: f.label, token: f.token, whenCctv: !!f.whenCctv })),
    history: historyQ.rows.map((r) => ({
      version: r.version,
      updatedAt: r.updated_at,
      updatedAtRome: rome.romeStamp(r.updated_at),
      updatedBy: r.updated_by_name || '',
    })),
    sign: signText(draft),
  };
}

async function saveDraft(userId, payload) {
  const published = await publicDocument();
  const doc = shape(payload, published);
  doc.version = published.version;
  doc.updated = rome.romeToday();
  await db.getPool().query(`DELETE FROM rules_content WHERE status = 'draft'`);
  await db.getPool().query(
    `INSERT INTO rules_content (version, status, content, updated_by) VALUES ($1, 'draft', $2::jsonb, $3)`,
    [published.version, JSON.stringify(doc), userId]
  );
  invalidateCache();
  return { ok: true, version: published.version, missing: missingFields(doc), draft: doc, sign: signText(doc) };
}

async function publish(userId, payload) {
  const current = await publicDocument();
  const doc = payload ? shape(payload, current) : shape(current, null);
  const version = nextVersion(current.version);
  doc.version = version;
  doc.updated = rome.romeToday();
  await db.getPool().query(
    `INSERT INTO rules_content (version, status, content, updated_by) VALUES ($1, 'published', $2::jsonb, $3)`,
    [version, JSON.stringify(doc), userId]
  );
  await db.getPool().query(`DELETE FROM rules_content WHERE status = 'draft'`);
  invalidateCache();
  return { ok: true, version, updated: doc.updated, missing: missingFields(doc), previous: current.version };
}

async function versionDocument(version) {
  const { rows } = await db.getPool().query(
    `SELECT content, updated_at, updated_by FROM rules_content WHERE status = 'published' AND version = $1`,
    [String(version || '')]
  );
  if (!rows[0]) return null;
  const doc = shape(rows[0].content, null);
  return {
    version: doc.version,
    updated: doc.updated,
    cctv: doc.cctv,
    fields: doc.fields,
    sections: doc.sections,
    updatedAtRome: rome.romeStamp(rows[0].updated_at),
  };
}

async function listAcceptances() {
  const doc = await publicDocument();
  const { rows } = await db.getPool().query(
    `SELECT u.id, u.name, u.email, a.version, a.accepted_at
     FROM users u
     LEFT JOIN LATERAL (
       SELECT version, accepted_at FROM rules_acceptances
       WHERE user_id = u.id
       ORDER BY (version = $1) DESC, accepted_at DESC
       LIMIT 1
     ) a ON TRUE
     ORDER BY u.name, u.email`,
    [doc.version]
  );
  return {
    currentVersion: doc.version,
    rows: rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      email: r.email,
      version: r.version || '',
      acceptedAt: r.accepted_at ? new Date(r.accepted_at).toISOString() : '',
      acceptedAtRome: r.accepted_at ? rome.romeStamp(r.accepted_at) : '',
      aligned: r.version === doc.version,
    })),
  };
}

function csvCell(value) {
  const s = value == null ? '' : String(value);
  if (/[;"\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function acceptancesCsv(list) {
  const header = ['nome', 'email', 'versione', 'accettato_il', 'fuso', 'versione_corrente', 'allineato'];
  const lines = [header.join(';')];
  for (const row of list.rows) {
    lines.push([
      row.name,
      row.email,
      row.version,
      row.acceptedAtRome,
      row.acceptedAtRome ? 'Europe/Rome' : '',
      list.currentVersion,
      row.aligned ? 'sì' : 'no',
    ].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\n');
}

module.exports = {
  FIELDS,
  FILE,
  TTL_MS,
  invalidateCache,
  fileDocument,
  shape,
  nextVersion,
  substitute,
  missingFields,
  visibleSections,
  renderMarkdown,
  renderPage,
  publicSections,
  signText,
  publicDocument,
  hasAccepted,
  acceptanceBlock,
  acceptCurrent,
  seedIfEmpty,
  editorState,
  saveDraft,
  publish,
  versionDocument,
  listAcceptances,
  acceptancesCsv,
  escapeHtml,
};
