const db = require('../db');

const KINDS = ['promo', 'photo'];

function empty() {
  return {
    promo: { granted: false, at: null },
    photo: { granted: false, at: null },
  };
}

async function latest(userId) {
  const out = empty();
  const { rows } = await db.getPool().query(
    `SELECT DISTINCT ON (kind) kind, granted, at
     FROM user_consents
     WHERE user_id = $1
     ORDER BY kind, at DESC, id DESC`,
    [userId]
  );
  for (const r of rows) {
    if (!out[r.kind]) continue;
    out[r.kind] = { granted: !!r.granted, at: r.at ? new Date(r.at).toISOString() : null };
  }
  return out;
}

async function save(userId, patch) {
  const current = await latest(userId);
  for (const kind of KINDS) {
    if (!Object.prototype.hasOwnProperty.call(patch, kind)) continue;
    const granted = !!patch[kind];
    if (current[kind].at && current[kind].granted === granted) continue;
    await db.getPool().query(
      `INSERT INTO user_consents (user_id, kind, granted) VALUES ($1,$2,$3)`,
      [userId, kind, granted]
    );
  }
  return latest(userId);
}

async function photoVisible(userId) {
  const c = await latest(userId);
  return !!c.photo.granted;
}

module.exports = { latest, save, photoVisible, empty };
