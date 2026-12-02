const db = require('../db');
const rome = require('./rome');

function isInside(row, today) {
  if (!row || !row.day) return false;
  if (row.day !== today) return false;
  return !row.outAt && !row.out_at;
}

function checkoutView(row, today) {
  if (!row) return { outAtRome: '', auto: false, inside: false };
  const out = row.outAt || row.out_at || null;
  if (out) return { outAtRome: rome.romeStamp(out), auto: false, inside: false };
  if (row.day && today && row.day < today) {
    return { outAtRome: rome.dayLabel(row.day) + ' 23:59:00', auto: true, inside: false };
  }
  if (row.day === today) return { outAtRome: '', auto: false, inside: true };
  return { outAtRome: '', auto: false, inside: false };
}

async function bookingToday(userId, today) {
  const { rows } = await db.getPool().query(
    `SELECT desk_id FROM bookings
     WHERE user_id = $1 AND date = $2 AND status <> 'annullata'
     ORDER BY desk_id
     LIMIT 1`,
    [userId, today]
  );
  return rows[0] ? rows[0].desk_id : '';
}

async function grantOf(userId) {
  const { rows } = await db.getPool().query(
    'SELECT allowed FROM presence_grants WHERE user_id = $1',
    [userId]
  );
  return !!(rows[0] && rows[0].allowed);
}

async function access(userId, today) {
  const deskId = await bookingToday(userId, today || rome.romeToday());
  const granted = await grantOf(userId);
  return {
    today: today || rome.romeToday(),
    hasBooking: !!deskId,
    deskId: deskId || '',
    granted,
    allowed: !!deskId || granted,
  };
}

function mapRow(r, today) {
  const view = checkoutView({ day: r.day, out_at: r.out_at }, today);
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    name: r.name || '',
    email: r.email || '',
    day: r.day,
    deskId: r.desk_id || '',
    inAt: r.in_at,
    inAtRome: rome.romeStamp(r.in_at),
    outAt: r.out_at,
    outAtRome: view.outAtRome,
    auto: view.auto,
    inside: view.inside,
  };
}

async function mine(userId) {
  const today = rome.romeToday();
  const gate = await access(userId, today);
  const { rows } = await db.getPool().query(
    'SELECT * FROM presence_log WHERE user_id = $1 AND day = $2',
    [userId, today]
  );
  const row = rows[0] ? mapRow({ ...rows[0], desk_id: gate.deskId }, today) : null;
  return {
    ...gate,
    inside: !!(row && row.inside),
    inAtRome: row ? row.inAtRome : '',
    outAtRome: row ? row.outAtRome : '',
    auto: row ? row.auto : false,
  };
}

async function checkIn(userId) {
  const today = rome.romeToday();
  const gate = await access(userId, today);
  if (!gate.allowed) {
    const err = new Error('Il check-in è disponibile nei giorni con una prenotazione, oppure se un admin lo consente');
    err.status = 403;
    throw err;
  }
  const existing = await db.getPool().query(
    'SELECT * FROM presence_log WHERE user_id = $1 AND day = $2',
    [userId, today]
  );
  if (existing.rows[0] && !existing.rows[0].out_at) return mine(userId);
  if (existing.rows[0]) {
    await db.getPool().query(
      'UPDATE presence_log SET out_at = NULL WHERE id = $1',
      [existing.rows[0].id]
    );
    return mine(userId);
  }
  try {
    await db.getPool().query(
      'INSERT INTO presence_log (user_id, day) VALUES ($1,$2)',
      [userId, today]
    );
  } catch (err) {
    if (err.code !== '23505') throw err;
  }
  return mine(userId);
}

async function checkOut(userId) {
  const today = rome.romeToday();
  const res = await db.getPool().query(
    `UPDATE presence_log SET out_at = COALESCE(out_at, NOW())
     WHERE user_id = $1 AND day = $2
     RETURNING id`,
    [userId, today]
  );
  if (!res.rowCount) {
    const err = new Error('Nessun ingresso da chiudere per oggi');
    err.status = 400;
    throw err;
  }
  return mine(userId);
}

async function nowList() {
  const today = rome.romeToday();
  const { rows } = await db.getPool().query(
    `SELECT p.*, u.name, u.email,
        (SELECT b.desk_id FROM bookings b
         WHERE b.user_id = p.user_id AND b.date = p.day AND b.status <> 'annullata'
         ORDER BY b.desk_id LIMIT 1) AS desk_id
     FROM presence_log p
     JOIN users u ON u.id = p.user_id
     WHERE p.day = $1 AND p.out_at IS NULL
     ORDER BY p.in_at`,
    [today]
  );
  const people = await db.getPool().query(
    `SELECT u.id, u.name, u.email, COALESCE(g.allowed, FALSE) AS allowed
     FROM users u
     LEFT JOIN presence_grants g ON g.user_id = u.id
     WHERE u.active = TRUE
     ORDER BY u.name, u.email`
  );
  return {
    today,
    inside: rows.map((r) => mapRow(r, today)),
    grants: people.rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      email: r.email,
      allowed: !!r.allowed,
    })),
  };
}

async function setGrant(userId, allowed) {
  await db.getPool().query(
    `INSERT INTO presence_grants (user_id, allowed, updated_at)
     VALUES ($1,$2,NOW())
     ON CONFLICT (user_id) DO UPDATE SET allowed = EXCLUDED.allowed, updated_at = NOW()`,
    [userId, !!allowed]
  );
  return { ok: true, userId, allowed: !!allowed };
}

async function history(from, to) {
  const today = rome.romeToday();
  const end = /^\d{4}-\d{2}-\d{2}$/.test(to || '') ? to : today;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(from || '') ? from : rome.addDays(end, -30);
  const { rows } = await db.getPool().query(
    `SELECT p.*, u.name, u.email,
        (SELECT b.desk_id FROM bookings b
         WHERE b.user_id = p.user_id AND b.date = p.day AND b.status <> 'annullata'
         ORDER BY b.desk_id LIMIT 1) AS desk_id
     FROM presence_log p
     JOIN users u ON u.id = p.user_id
     WHERE p.day >= $1 AND p.day <= $2
     ORDER BY p.day DESC, p.in_at DESC`,
    [start, end]
  );
  return { from: start, to: end, today, rows: rows.map((r) => mapRow(r, today)) };
}

function csvCell(value) {
  const s = value == null ? '' : String(value);
  if (/[;"\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function historyCsv(list) {
  const header = ['giorno', 'nome', 'email', 'scrivania', 'entrata', 'uscita', 'uscita_automatica', 'fuso'];
  const lines = [header.join(';')];
  for (const row of list.rows) {
    lines.push([
      row.day,
      row.name,
      row.email,
      row.deskId,
      row.inAtRome,
      row.outAtRome,
      row.auto ? 'sì' : 'no',
      'Europe/Rome',
    ].map(csvCell).join(';'));
  }
  return '\uFEFF' + lines.join('\n');
}

module.exports = {
  isInside,
  checkoutView,
  mine,
  checkIn,
  checkOut,
  nowList,
  setGrant,
  history,
  historyCsv,
};
