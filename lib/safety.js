const db = require('../db');
const rome = require('./rome');
const mail = require('./print-mail');

const CHECK_KINDS = [
  ['estintori', 'Estintori'],
  ['luci', 'Luci di emergenza'],
  ['vie', 'Vie d\'esodo'],
  ['segnaletica', 'Segnaletica'],
  ['cassetta', 'Cassetta di primo soccorso'],
];

const RESULTS = [
  ['ok', 'Positivo'],
  ['non_conforme', 'Non conforme'],
];

const DEADLINES = [
  { id: 'estintori', title: 'Revisione semestrale estintori', law: 'DM 1/9/2021', warnDays: 30 },
  { id: 'elettrico', title: 'Dichiarazione di conformità dell\'impianto elettrico', law: 'DM 37/2008', warnDays: 60 },
  { id: 'terra', title: 'Verifica della messa a terra', law: 'DPR 462/2001', warnDays: 60 },
  { id: 'rc', title: 'Assicurazione RC', law: 'Responsabilità verso i terzi', warnDays: 30 },
  { id: 'cassetta', title: 'Contenuto della cassetta di primo soccorso', law: 'Contenuto integro e in corso di validità', warnDays: 30 },
  { id: 'form-incendio', title: 'Formazione addetti antincendio', law: 'Addetti antincendio, corso 1-FOR per il rischio basso', warnDays: 60 },
  { id: 'form-soccorso', title: 'Formazione addetti primo soccorso', law: 'Addetti al primo soccorso', warnDays: 60 },
];

const CHECKLIST = [
  { id: 'agibilita', area: 'generale', sort: 10, title: 'Destinazione d\'uso ufficio e agibilità', law: 'Titolo edilizio e agibilità', help: 'Lo spazio va usato in modo compatibile con un ufficio o uno studio. Dove il Comune lo chiede, serve l\'agibilità o il titolo che la sostituisce.' },
  { id: 'suap', area: 'generale', sort: 20, title: 'Comunicazione al SUAP', law: 'Sportello unico attività produttive', help: 'L\'avvio dell\'attività si comunica o si richiede allo Sportello unico del Comune.' },
  { id: 'elettrico', area: 'generale', sort: 30, title: 'Conformità elettrica', law: 'DM 37/2008', help: 'Tieni la dichiarazione di conformità dell\'impianto o, per gli impianti più vecchi, la documentazione di rispondenza quando è prevista.' },
  { id: 'antincendio', area: 'generale', sort: 40, title: 'Presidi antincendio', law: 'DM 1/9/2021, DM 2/9/2021, DM 3/9/2021', help: 'Estintori adatti, segnaletica e vie d\'esodo libere. Per un ufficio a basso rischio i controlli periodici si annotano nel registro.' },
  { id: 'cassetta', area: 'generale', sort: 50, title: 'Cassetta di primo soccorso', law: 'Presidio di primo soccorso', help: 'La cassetta è completa, i prodotti sono in corso di validità e il punto è noto a chi frequenta lo studio.' },
  { id: 'rc', area: 'generale', sort: 60, title: 'RC verso terzi', law: 'Polizza di responsabilità civile', help: 'Una copertura per i danni a chi entra nello spazio.' },
  { id: 'gdpr', area: 'generale', sort: 70, title: 'Informative GDPR', law: 'Regolamento UE 2016/679', help: 'Informativa privacy pubblicata, con titolare, finalità e diritti. Le accettazioni restano nel registro del regolamento.' },
  { id: 'accessibilita', area: 'generale', sort: 80, title: 'Accessibilità', law: 'Legge 13/1989', help: 'Percorso e servizi utilizzabili anche da chi ha una disabilità, nei limiti dell\'edificio e degli obblighi comunali.' },
  { id: 'dvr', area: 'lavoratori', sort: 110, title: 'DVR', law: 'D.Lgs. 81/2008', help: 'Documento di valutazione dei rischi, da predisporre se nello studio ci sono lavoratori.' },
  { id: 'rspp', area: 'lavoratori', sort: 120, title: 'RSPP', law: 'D.Lgs. 81/2008', help: 'Il datore di lavoro designa il responsabile del servizio di prevenzione e protezione, oppure svolge lui il ruolo nei casi previsti.' },
  { id: 'addetti', area: 'lavoratori', sort: 130, title: 'Addetti antincendio e primo soccorso', law: 'Corso antincendio 1-FOR e primo soccorso', help: 'Con lavoratori servono addetti formati. Per il rischio incendio basso il corso antincendio è di tipo 1-FOR.' },
  { id: 'formazione', area: 'lavoratori', sort: 140, title: 'Formazione dei lavoratori', law: 'Art. 37 D.Lgs. 81/2008', help: 'I lavoratori ricevono formazione e aggiornamento sui rischi del posto.' },
  { id: 'medico', area: 'lavoratori', sort: 150, title: 'Medico competente', law: 'Sorveglianza sanitaria, videoterminale oltre 20 ore a settimana', help: 'Il medico competente segue la sorveglianza sanitaria. Per il videoterminale scatta in genere oltre le 20 ore a settimana.' },
  { id: 'terra-lav', area: 'lavoratori', sort: 160, title: 'Verifica della messa a terra', law: 'DPR 462/2001', help: 'Se ci sono lavoratori, conserva il verbale di verifica dell\'impianto di terra.' },
];

const DISCLAIMER = 'Questo registro è uno strumento di supporto. La compilazione aiuta a tenere ordine su scadenze e adempimenti e resta affiancata al giudizio di un RSPP o di un tecnico abilitato.';

const KIND_SET = new Set(CHECK_KINDS.map((k) => k[0]));
const RESULT_SET = new Set(RESULTS.map((k) => k[0]));

let mailDay = '';
let mailPending = false;

function deadlineStatus(dueOn, warnDays, today) {
  const due = String(dueOn || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return 'missing';
  const warn = Number.isInteger(Number(warnDays)) && Number(warnDays) >= 0 ? Number(warnDays) : 30;
  if (due < today) return 'overdue';
  const start = rome.addDays(due, -warn);
  if (today >= start) return 'soon';
  return 'ok';
}

function withStatus(row, today) {
  const dueOn = row.due_on || row.dueOn || '';
  const warnDays = row.warn_days != null ? Number(row.warn_days) : Number(row.warnDays);
  const status = deadlineStatus(dueOn, warnDays, today);
  return {
    id: row.id,
    title: row.title,
    law: row.law || '',
    dueOn: dueOn || '',
    warnDays: Number.isFinite(warnDays) ? warnDays : 30,
    notes: row.notes || '',
    status,
    notifiedStatus: row.notified_status || row.notifiedStatus || '',
  };
}

function mailPlan(items, today) {
  const rows = items.map((item) => withStatus(item, today));
  return {
    clear: rows.filter((i) => (i.status === 'ok' || i.status === 'missing') && i.notifiedStatus).map((i) => i.id),
    send: rows.filter((i) => (i.status === 'soon' || i.status === 'overdue') && i.notifiedStatus !== i.status),
  };
}

function statusLabel(status) {
  if (status === 'ok') return 'ok';
  if (status === 'soon') return 'in scadenza';
  if (status === 'overdue') return 'scaduta';
  return 'data mancante';
}

async function seedIfEmpty() {
  const deadlines = await db.getPool().query('SELECT COUNT(*)::int AS n FROM safety_deadlines');
  const checklist = await db.getPool().query('SELECT COUNT(*)::int AS n FROM safety_checklist');
  let d = 0;
  let c = 0;
  if (!deadlines.rows[0].n) {
    for (const item of DEADLINES) {
      await db.getPool().query(
        `INSERT INTO safety_deadlines (id, title, law, warn_days) VALUES ($1,$2,$3,$4) ON CONFLICT (id) DO NOTHING`,
        [item.id, item.title, item.law, item.warnDays]
      );
      d += 1;
    }
  }
  if (!checklist.rows[0].n) {
    for (const item of CHECKLIST) {
      await db.getPool().query(
        `INSERT INTO safety_checklist (id, area, title, law, help, sort) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING`,
        [item.id, item.area, item.title, item.law, item.help, item.sort]
      );
      c += 1;
    }
  }
  return { deadlines: d, checklist: c };
}

async function listDeadlines(today) {
  const day = today || rome.romeToday();
  const { rows } = await db.getPool().query(
    'SELECT * FROM safety_deadlines ORDER BY title'
  );
  return rows.map((r) => withStatus(r, day));
}

async function listChecklist() {
  const { rows } = await db.getPool().query(
    'SELECT * FROM safety_checklist ORDER BY sort, title'
  );
  return rows.map((r) => ({
    id: r.id,
    area: r.area,
    title: r.title,
    law: r.law || '',
    help: r.help || '',
    status: r.status === 'done' ? 'done' : 'todo',
    notes: r.notes || '',
    updatedAtRome: rome.romeStamp(r.updated_at),
  }));
}

async function listChecks() {
  const { rows } = await db.getPool().query(
    'SELECT * FROM safety_checks ORDER BY checked_on DESC, id DESC LIMIT 200'
  );
  return rows.map((r) => ({
    id: Number(r.id),
    checkedOn: r.checked_on,
    kind: r.kind,
    kindLabel: (CHECK_KINDS.find((k) => k[0] === r.kind) || [])[1] || r.kind,
    result: r.result,
    resultLabel: (RESULTS.find((k) => k[0] === r.result) || [])[1] || r.result,
    notes: r.notes || '',
    doneByName: r.done_by_name || '',
    createdAtRome: rome.romeStamp(r.created_at),
  }));
}

async function overview() {
  const today = rome.romeToday();
  const deadlines = await listDeadlines(today);
  const banner = deadlines.filter((d) => d.status === 'soon' || d.status === 'overdue' || d.status === 'missing');
  return {
    disclaimer: DISCLAIMER,
    today,
    kinds: CHECK_KINDS.map(([id, label]) => ({ id, label })),
    results: RESULTS.map(([id, label]) => ({ id, label })),
    deadlines,
    banner,
    checklist: await listChecklist(),
    checks: await listChecks(),
  };
}

async function addCheck({ checkedOn, kind, result, notes, userId, userName }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkedOn || '')) {
    const err = new Error('Data del controllo non valida');
    err.status = 400;
    throw err;
  }
  if (!KIND_SET.has(kind)) {
    const err = new Error('Tipo di controllo non valido');
    err.status = 400;
    throw err;
  }
  if (!RESULT_SET.has(result)) {
    const err = new Error('Esito non valido');
    err.status = 400;
    throw err;
  }
  const text = String(notes || '').slice(0, 2000);
  const ins = await db.getPool().query(
    `INSERT INTO safety_checks (checked_on, kind, result, notes, done_by, done_by_name)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING id`,
    [checkedOn, kind, result, text, userId, String(userName || '').slice(0, 120)]
  );
  const checks = await listChecks();
  return checks.find((c) => c.id === Number(ins.rows[0].id)) || { id: Number(ins.rows[0].id) };
}

async function updateDeadline(id, body, userId) {
  const known = DEADLINES.some((d) => d.id === id) || (await db.getPool().query('SELECT 1 FROM safety_deadlines WHERE id = $1', [id])).rowCount;
  if (!known) {
    const err = new Error('Voce di scadenzario sconosciuta');
    err.status = 404;
    throw err;
  }
  const due = body.dueOn == null || body.dueOn === '' ? null : String(body.dueOn);
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
    const err = new Error('Data di scadenza non valida');
    err.status = 400;
    throw err;
  }
  let warn = body.warnDays == null ? 30 : Number(body.warnDays);
  if (!Number.isInteger(warn) || warn < 0 || warn > 3650) {
    const err = new Error('Giorni di preavviso non validi');
    err.status = 400;
    throw err;
  }
  const notes = String(body.notes || '').slice(0, 2000);
  await db.getPool().query(
    `UPDATE safety_deadlines
     SET due_on = $2, warn_days = $3, notes = $4, updated_at = NOW(), updated_by = $5
     WHERE id = $1`,
    [id, due, warn, notes, userId]
  );
  const rows = await listDeadlines();
  return rows.find((r) => r.id === id);
}

async function updateChecklist(id, body, userId) {
  const status = body.status === 'done' ? 'done' : body.status === 'todo' ? 'todo' : '';
  if (!status) {
    const err = new Error('Stato non valido');
    err.status = 400;
    throw err;
  }
  const notes = String(body.notes || '').slice(0, 2000);
  const res = await db.getPool().query(
    `UPDATE safety_checklist
     SET status = $2, notes = $3, updated_at = NOW(), updated_by = $4
     WHERE id = $1`,
    [id, status, notes, userId]
  );
  if (!res.rowCount) {
    const err = new Error('Voce di checklist sconosciuta');
    err.status = 404;
    throw err;
  }
  const rows = await listChecklist();
  return rows.find((r) => r.id === id);
}

async function claimDay(today) {
  const res = await db.getPool().query(
    `INSERT INTO safety_mail_day (day) VALUES ($1) ON CONFLICT (day) DO NOTHING RETURNING day`,
    [today]
  );
  return res.rowCount > 0;
}

async function evaluateMail(today) {
  const claimed = await claimDay(today);
  if (!claimed) return { skipped: true };
  try {
    const raw = await db.getPool().query('SELECT * FROM safety_deadlines');
    const plan = mailPlan(raw.rows, today);
    for (const id of plan.clear) {
      await db.getPool().query(`UPDATE safety_deadlines SET notified_status = '' WHERE id = $1`, [id]);
    }
    const cfg = mail.describe();
    if (!cfg.configured || !plan.send.length) {
      const detail = !cfg.configured ? 'mittente non configurato' : 'nessuna nuova scadenza';
      await db.getPool().query(`UPDATE safety_mail_day SET detail = $2 WHERE day = $1`, [today, detail]);
      return { evaluated: true, sent: false, reason: detail };
    }
    const admins = await db.getPool().query(`SELECT email FROM users WHERE role = 'admin' AND active = TRUE AND email <> ''`);
    const lines = plan.send.map((item) => `- ${item.title}: ${statusLabel(item.status)}` + (item.dueOn ? ` (scadenza ${item.dueOn})` : ''));
    const text = [
      'Promemoria del registro sicurezza di Base Luna.',
      '',
      'Queste voci sono entrate in un nuovo stato:',
      ...lines,
      '',
      'Apri Admin → Sicurezza per aggiornare le date. Il messaggio parte una volta al giorno, alla prima richiesta admin.',
    ].join('\n');
    let sent = 0;
    for (const row of admins.rows) {
      try {
        await mail.sendText({ to: row.email, subject: 'Scadenze sicurezza · Base Luna', text });
        sent += 1;
      } catch (err) {
        console.error('Promemoria sicurezza non inviato a', row.email, err.message);
      }
    }
    if (sent) {
      for (const item of plan.send) {
        await db.getPool().query(
          `UPDATE safety_deadlines SET notified_status = $2 WHERE id = $1`,
          [item.id, item.status]
        );
      }
    }
    const detail = sent ? ('inviate ' + sent) : 'invio non riuscito';
    await db.getPool().query(`UPDATE safety_mail_day SET detail = $2 WHERE day = $1`, [today, detail]);
    return { evaluated: true, sent: sent > 0, count: sent };
  } catch (err) {
    console.error('Promemoria sicurezza:', err.message);
    return { evaluated: false };
  }
}

function considerMail() {
  const today = rome.romeToday();
  if (mailDay === today || mailPending) return;
  if (!db.isReady()) return;
  mailPending = true;
  evaluateMail(today).then(() => {
    mailDay = today;
  }).catch((err) => {
    console.error('Promemoria sicurezza:', err && err.message ? err.message : err);
  }).finally(() => {
    mailPending = false;
  });
}

module.exports = {
  CHECK_KINDS,
  DEADLINES,
  CHECKLIST,
  DISCLAIMER,
  deadlineStatus,
  mailPlan,
  statusLabel,
  seedIfEmpty,
  overview,
  addCheck,
  updateDeadline,
  updateChecklist,
  considerMail,
  evaluateMail,
};
