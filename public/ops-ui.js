(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function api(url, opts) {
    const res = await fetch(url, {
      method: (opts && opts.method) || 'GET',
      headers: { 'content-type': 'application/json' },
      body: opts && opts.body != null ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { error: text }; }
    if (!res.ok) {
      const err = new Error(json.error || 'Errore');
      err.code = json.code || '';
      err.status = res.status;
      throw err;
    }
    return json;
  }

  function back() {
    return '<p class="no-print"><button type="button" class="btn ghost sm" id="ops-back">← Admin</button></p>';
  }
  function bindBack() {
    const b = $('#ops-back');
    if (b) b.onclick = () => { if (window.BaseApp) window.BaseApp.go('admin'); };
  }

  function renderInline(src) {
    let t = esc(src);
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>');
    return t;
  }
  function renderMd(src) {
    const lines = String(src || '').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      if (!lines[i].trim()) { i += 1; continue; }
      if (lines[i].startsWith('## ')) { blocks.push('<h3>' + renderInline(lines[i].slice(3)) + '</h3>'); i += 1; continue; }
      if (/^[-*] /.test(lines[i])) {
        const items = [];
        while (i < lines.length && /^[-*] /.test(lines[i])) { items.push('<li>' + renderInline(lines[i].slice(2)) + '</li>'); i += 1; }
        blocks.push('<ul>' + items.join('') + '</ul>');
        continue;
      }
      const para = [];
      while (i < lines.length && lines[i].trim() && !lines[i].startsWith('## ') && !/^[-*] /.test(lines[i])) { para.push(lines[i]); i += 1; }
      blocks.push('<p>' + renderInline(para.join(' ')) + '</p>');
    }
    return blocks.join('');
  }
  function fill(text, fields) {
    let out = String(text || '');
    (fields || []).forEach((f) => {
      const input = document.querySelector('[data-field="' + f.key + '"]');
      const value = input ? input.value.trim() : '';
      out = out.split(f.token).join(value || '[DA COMPILARE]');
    });
    return out;
  }

  async function openGate(state) {
    if (document.getElementById('rules-gate')) return;
    let info = state || {};
    if (!info.version) {
      try { info = await api('/api/rules'); } catch (e) { info = state || {}; }
    }
    if (document.getElementById('rules-gate')) return;
    const cctv = info && info.cctv;
    const extra = cctv ? ' e l\'informativa sulla videosorveglianza' : '';
    const root = document.createElement('div');
    root.id = 'rules-gate';
    root.className = 'rules-gate';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'rules-gate-title');
    root.innerHTML = `<div class="glass rules-gate-card">
      <p class="kick">Regole del coworking</p>
      <h2 id="rules-gate-title">Prima di continuare</h2>
      <p>Per prenotare una postazione o inviare una stampa serve l'accettazione della versione vigente${info && info.version ? ' (' + esc(info.version) + ')' : ''}.</p>
      <p><a href="/regolamento" target="_blank" rel="noopener">Apri Regolamento, procedura di emergenza e informativa privacy</a></p>
      <label class="checkline"><input type="checkbox" id="rules-ok"> <span>Ho letto e accetto Regolamento, Procedura di emergenza e Informativa privacy${esc(extra)}</span></label>
      <button type="button" class="btn" id="rules-accept" disabled>Accetto</button>
      <p class="err" id="rules-err"></p>
    </div>`;
    document.body.appendChild(root);
    document.body.classList.add('rules-gate-on');
    const box = $('#rules-ok');
    const btn = $('#rules-accept');
    box.onchange = () => { btn.disabled = !box.checked; };
    btn.onclick = async () => {
      if (!box.checked) return;
      btn.disabled = true;
      $('#rules-err').textContent = '';
      try {
        await api('/api/rules/accept', { method: 'POST', body: {} });
        closeGate();
        if (window.BaseApp && window.BaseApp.rulesAccepted) window.BaseApp.rulesAccepted();
      } catch (err) {
        $('#rules-err').textContent = err.message;
        btn.disabled = !box.checked;
      }
    };
  }

  function closeGate() {
    const n = document.getElementById('rules-gate');
    if (n) n.remove();
    document.body.classList.remove('rules-gate-on');
  }

  window.addEventListener('afterprint', () => document.body.classList.remove('printing-presence'));

  document.addEventListener('keydown', (e) => {
    if (!document.getElementById('rules-gate')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); }
  }, true);

  async function rulesAdmin() {
    const genHost = $('#m');
    let data;
    try { data = await api('/api/admin/rules'); }
    catch (err) { genHost.innerHTML = back() + `<p class="err">${esc(err.message)}</p>`; bindBack(); return; }
    const draft = data.draft || {};
    const fields = data.fields || [];
    const sections = draft.sections || [];
    const missing = data.missing || [];
    const fieldHtml = fields.map((f) => `<label class="rules-field">${esc(f.label)}${f.whenCctv ? ' <small>solo se la videosorveglianza è attiva</small>' : ''}<input data-field="${esc(f.key)}" value="${esc(draft.fields && draft.fields[f.key] || '')}" maxlength="500"><small>Nel testo: ${esc(f.token)} · vuoto = [DA COMPILARE]</small></label>`).join('');
    const secHtml = sections.map((s) => `<div class="rules-edit"><div><label>${esc(s.title)}</label><textarea data-section="${esc(s.id)}" rows="14">${esc(s.body || '')}</textarea></div><div class="rules-preview glass" data-preview="${esc(s.id)}"></div></div>`).join('');
    const people = (data.history || []).map((h) => `<li><b>${esc(h.version)}</b> <span>${esc(h.updatedAtRome)}</span> ${h.updatedBy ? '<span>' + esc(h.updatedBy) + '</span>' : ''} <button type="button" class="btn ghost sm" data-ver="${esc(h.version)}">Vedi testo</button></li>`).join('') || '<li>Nessuna versione pubblicata</li>';
    genHost.innerHTML = `${back()}
      <h1>Regolamento</h1>
      <p class="sub">Versione pubblicata ${esc(data.publishedVersion)} · aggiornata il ${esc(data.publishedUpdated)}. La bozza resta sullo studio finché non pubblichi.</p>
      <section class="glass card rules-warn"><p>La base giuridica della videosorveglianza è il legittimo interesse, non il consenso. Servono cartelli all'ingresso. Se nello spazio lavorano dipendenti o collaboratori serve l'accordo sindacale o l'autorizzazione dell'Ispettorato del Lavoro (art. 4 della legge 300/1970).</p></section>
      <section class="glass card"><h2>Dati dello studio</h2>
        <p class="sub" id="rules-missing">${missing.length ? 'Ancora da compilare: ' + missing.map((m) => esc(m.label)).join(', ') : 'Tutti i campi strutturati sono compilati.'}</p>
        <div class="rules-fields">${fieldHtml}</div>
        <label class="checkline"><input type="checkbox" id="rules-cctv" ${draft.cctv ? 'checked' : ''}> <span>Videosorveglianza attiva. Se è spenta, la sezione non compare in pagina e nel testo accettato.</span></label>
      </section>
      <section class="glass card"><h2>Testi</h2>
        <p class="sub">Markdown semplice: paragrafi, **grassetto**, elenchi con - e titoli con ##. L'anteprima sostituisce i segnaposto.</p>
        ${secHtml}
        <div class="rules-actions no-print">
          <button type="button" class="btn" id="rules-draft">Salva bozza</button>
          <button type="button" class="btn ghost" id="rules-publish">Pubblica nuova versione</button>
          <button type="button" class="btn ghost" id="rules-sign">Cartello videosorveglianza</button>
          <span id="rules-msg" class="sub"></span>
        </div>
      </section>
      <section class="glass card"><h2>Versioni pubblicate</h2><ul class="rules-history" id="rules-history">${people}</ul><pre id="rules-old" class="rules-old" hidden></pre></section>
      <section class="glass card" id="rules-people"><p class="sub">Carico le accettazioni…</p></section>`;
    bindBack();
    const paintPreview = () => {
      sections.forEach((s) => {
        const box = document.querySelector('[data-preview="' + s.id + '"]');
        const area = document.querySelector('[data-section="' + s.id + '"]');
        if (box && area) box.innerHTML = renderMd(fill(area.value, fields));
      });
      const miss = fields.filter((f) => {
        if (f.whenCctv && !$('#rules-cctv').checked) return false;
        const input = document.querySelector('[data-field="' + f.key + '"]');
        return !(input && input.value.trim());
      });
      const note = $('#rules-missing');
      if (note) note.textContent = miss.length ? 'Ancora da compilare: ' + miss.map((m) => m.label).join(', ') : 'Tutti i campi strutturati sono compilati.';
    };
    genHost.querySelectorAll('[data-field], [data-section], #rules-cctv').forEach((el) => {
      el.addEventListener('input', paintPreview);
      el.addEventListener('change', paintPreview);
    });
    paintPreview();
    const collect = () => ({
      cctv: $('#rules-cctv').checked,
      fields: Object.fromEntries(fields.map((f) => {
        const input = document.querySelector('[data-field="' + f.key + '"]');
        return [f.key, input ? input.value : ''];
      })),
      sections: sections.map((s) => {
        const area = document.querySelector('[data-section="' + s.id + '"]');
        return { id: s.id, title: s.title, body: area ? area.value : s.body };
      }),
    });
    $('#rules-draft').onclick = async () => {
      const msg = $('#rules-msg');
      msg.textContent = 'Salvo la bozza…';
      try {
        const out = await api('/api/admin/rules/draft', { method: 'PUT', body: collect() });
        msg.textContent = 'Bozza salvata, versione ancora ' + out.version;
      } catch (err) { msg.textContent = err.message; }
    };
    $('#rules-publish').onclick = async () => {
      if (!window.confirm('Pubblicare una nuova versione? Ogni persona dovrà accettare di nuovo il regolamento.')) return;
      const msg = $('#rules-msg');
      msg.textContent = 'Pubblico…';
      try {
        const out = await api('/api/admin/rules/publish', { method: 'POST', body: Object.assign({ confirm: true }, collect()) });
        msg.textContent = 'Pubblicata la versione ' + out.version;
        rulesAdmin();
      } catch (err) { msg.textContent = err.message; }
    };
    $('#rules-sign').onclick = () => printSign(collect());
    genHost.querySelectorAll('[data-ver]').forEach((b) => {
      b.onclick = async () => {
        const pre = $('#rules-old');
        try {
          const doc = await api('/api/admin/rules/versions/' + encodeURIComponent(b.dataset.ver));
          pre.hidden = false;
          pre.textContent = doc.sections.map((s) => '# ' + s.title + '\n\n' + s.body).join('\n\n');
        } catch (err) { pre.hidden = false; pre.textContent = err.message; }
      };
    });
    try {
      const list = await api('/api/admin/rules/acceptances');
      const host = $('#rules-people');
      if (!host) return;
      const rows = (list.rows || []).map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.email)}</td><td>${esc(r.version || '—')}</td><td>${esc(r.acceptedAtRome || '—')}</td><td>${r.aligned ? 'sì' : 'no'}</td></tr>`).join('') || '<tr><td colspan="5">Nessun account</td></tr>';
      host.innerHTML = `<h2>Accettazioni</h2><p class="sub">Versione corrente ${esc(list.currentVersion)}. Orari in fuso Europe/Rome. <a class="btn ghost sm" href="/api/admin/rules/acceptances.csv">Esporta CSV</a></p><div class="table-scroll"><table><tr><th>Nome</th><th>Email</th><th>Versione</th><th>Accettato il</th><th>Allineato</th></tr>${rows}</table></div>`;
    } catch (err) {
      const host = $('#rules-people');
      if (host) host.innerHTML = `<p class="err">${esc(err.message)}</p>`;
    }
  }

  function printSign(doc) {
    const f = (key) => {
      const v = doc.fields && doc.fields[key] ? String(doc.fields[key]).trim() : '';
      return v || '[DA COMPILARE]';
    };
    const url = location.origin + '/regolamento#videosorveglianza';
    const w = window.open('', '_blank', 'noopener,width=720,height=900');
    if (!w) return;
    const line = (label, value) => '<p><b>' + esc(label) + '</b><br>' + esc(value) + '</p>';
    w.document.write('<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Cartello videosorveglianza</title><style>body{font-family:Georgia,serif;margin:48px;color:#111;max-width:640px}h1{font-size:32px;letter-spacing:-.03em}p{font-size:18px;line-height:1.4}button{margin-top:24px;font:inherit;padding:10px 16px}@media print{button{display:none}}</style></head><body>');
    w.document.write('<h1>Area videosorvegliata</h1>');
    w.document.write('<p>Le immagini sono registrate da Base Luna Studio S.r.l. per la sicurezza delle persone e la tutela del patrimonio.</p>');
    w.document.write('<p>Base giuridica: legittimo interesse. Il cartello informa chi entra.</p>');
    w.document.write(line('Titolare', 'Base Luna Studio S.r.l.'));
    w.document.write(line('Sede', f('address')));
    w.document.write(line('Contatto', f('privacyContact')));
    w.document.write(line('PEC o email', f('pec')));
    w.document.write(line('Aree riprese', f('cctvAreas')));
    w.document.write('<p><b>Conservazione</b><br>Massimo 72 ore, salvo esigenze specifiche di tutela.</p>');
    w.document.write('<p><b>Informativa</b><br>' + esc(url) + '</p>');
    w.document.write('<button type="button" onclick="print()">Stampa</button></body></html>');
    w.document.close();
  }

  async function presenceAdmin() {
    const host = $('#m');
    let now;
    try { now = await api('/api/admin/presence'); }
    catch (err) { host.innerHTML = back() + `<p class="err">${esc(err.message)}</p>`; bindBack(); return; }
    const inside = (now.inside || []).map((p) => `<li><b>${esc(p.name)}</b><span>${esc(p.email)}</span><span>${p.deskId ? 'Scrivania ' + esc(p.deskId) : 'Senza scrivania in prenotazione'}</span><span>Entrata ${esc(p.inAtRome)}</span></li>`).join('') || '<li class="presence-empty">In questo momento lo studio risulta vuoto.</li>';
    const grants = (now.grants || []).map((g) => `<li><span><b>${esc(g.name)}</b><small>${esc(g.email)}</small></span><label class="checkline"><input type="checkbox" data-grant="${g.id}" ${g.allowed ? 'checked' : ''}> <span>Ingresso anche senza prenotazione</span></label></li>`).join('');
    host.innerHTML = `${back()}
      <h1>Presenze</h1>
      <p class="sub">Elenco per l'evacuazione. L'uscita a fine giornata si calcola sul giorno di Europe/Rome, senza un processo in background. Aggiorna a mano.</p>
      <section class="presence-sheet" id="presence-now">
        <div class="presence-sheet-h"><div><p class="kick">Evacuazione</p><h2>Chi è dentro ora</h2><p>${esc(now.today)} · ${now.inside.length} ${now.inside.length === 1 ? 'persona' : 'persone'}</p></div>
        <div class="no-print"><button type="button" class="btn" id="presence-refresh">Aggiorna</button> <button type="button" class="btn ghost" id="presence-print">Stampa</button></div></div>
        <ol class="presence-now">${inside}</ol>
      </section>
      <section class="glass card no-print"><h2>Consensi di ingresso</h2><p class="sub">Il check-in è aperto nei giorni con una prenotazione. Qui puoi consentirlo anche senza.</p><ul class="presence-grants">${grants}</ul></section>
      <section class="glass card no-print"><h2>Storico</h2>
        <div class="row"><div><label>Dal</label><input type="date" id="pres-from"></div><div><label>Al</label><input type="date" id="pres-to"></div></div>
        <p><button type="button" class="btn" id="pres-load">Mostra</button> <a class="btn ghost sm" id="pres-csv" href="/api/admin/presence.csv">Esporta CSV</a></p>
        <div id="pres-hist"></div>
      </section>`;
    bindBack();
    $('#presence-refresh').onclick = () => presenceAdmin();
    $('#presence-print').onclick = () => { document.body.classList.add('printing-presence'); window.print(); };
    host.querySelectorAll('[data-grant]').forEach((box) => {
      box.onchange = async () => {
        try {
          await api('/api/admin/presence/grants', { method: 'PUT', body: { userId: Number(box.dataset.grant), allowed: box.checked } });
        } catch (err) {
          box.checked = !box.checked;
          alert(err.message);
        }
      };
    });
    const loadHist = async () => {
      const from = $('#pres-from').value;
      const to = $('#pres-to').value;
      const q = new URLSearchParams();
      if (from) q.set('from', from);
      if (to) q.set('to', to);
      $('#pres-csv').href = '/api/admin/presence.csv' + (q.toString() ? '?' + q.toString() : '');
      const data = await api('/api/admin/presence/history' + (q.toString() ? '?' + q.toString() : ''));
      const rows = (data.rows || []).map((r) => `<tr><td>${esc(r.day)}</td><td>${esc(r.name)}</td><td>${esc(r.deskId)}</td><td>${esc(r.inAtRome)}</td><td>${r.inside ? 'dentro' : esc(r.outAtRome)}${r.auto ? ' · fine giornata' : ''}</td></tr>`).join('') || '<tr><td colspan="5">Nessuna presenza nel periodo</td></tr>';
      $('#pres-hist').innerHTML = `<div class="table-scroll"><table><tr><th>Giorno</th><th>Nome</th><th>Scrivania</th><th>Entrata</th><th>Uscita</th></tr>${rows}</table></div>`;
    };
    $('#pres-load').onclick = () => loadHist().catch((err) => { $('#pres-hist').innerHTML = `<p class="err">${esc(err.message)}</p>`; });
    loadHist().catch(() => {});
  }

  function statusPill(status) {
    const map = {
      ok: ['', 'In regola'],
      soon: ['warn', 'In scadenza'],
      overdue: ['bad', 'Scaduta'],
      missing: ['bad', 'Data mancante'],
    };
    const pair = map[status] || ['off', status];
    return `<span class="pill ${pair[0]}">${esc(pair[1])}</span>`;
  }

  async function safetyAdmin() {
    const host = $('#m');
    let data;
    try { data = await api('/api/admin/safety'); }
    catch (err) { host.innerHTML = back() + `<p class="err">${esc(err.message)}</p>`; bindBack(); return; }
    paintSafety(host, data);
  }

  function paintSafety(host, data) {
    const kinds = (data.kinds || []).map((k) => `<option value="${esc(k.id)}">${esc(k.label)}</option>`).join('');
    const results = (data.results || []).map((k) => `<option value="${esc(k.id)}">${esc(k.label)}</option>`).join('');
    const checks = (data.checks || []).map((c) => `<tr><td>${esc(c.checkedOn)}</td><td>${esc(c.kindLabel)}</td><td>${esc(c.resultLabel)}</td><td>${esc(c.notes)}</td><td>${esc(c.doneByName)}</td></tr>`).join('') || '<tr><td colspan="5">Nessun controllo annotato</td></tr>';
    const deadlines = (data.deadlines || []).map((d) => `<li class="safe-row" data-dead="${esc(d.id)}"><div><b>${esc(d.title)}</b><small>${esc(d.law)}</small>${statusPill(d.status)}</div><label>Scadenza<input type="date" data-due value="${esc(d.dueOn || '')}"></label><label>Preavviso (giorni)<input type="number" min="0" max="3650" data-warn value="${Number(d.warnDays) || 0}"></label><label>Note<input data-notes value="${esc(d.notes || '')}"></label><button type="button" class="btn sm" data-save-dead>Salva</button></li>`).join('');
    const group = (area, title) => {
      const rows = (data.checklist || []).filter((c) => c.area === area).map((c) => `<li class="safe-check" data-check="${esc(c.id)}"><div><b>${esc(c.title)}</b><small>${esc(c.law)}</small><p>${esc(c.help)}</p></div><label class="checkline"><input type="checkbox" data-done ${c.status === 'done' ? 'checked' : ''}> <span>Fatto</span></label><label>Note<textarea data-cnotes rows="2">${esc(c.notes || '')}</textarea></label><button type="button" class="btn sm" data-save-check>Salva</button></li>`).join('');
      return `<h3>${esc(title)}</h3><ul class="safe-list">${rows}</ul>`;
    };
    host.innerHTML = `${back()}
      <h1>Sicurezza</h1>
      <section class="glass card rules-warn"><p>${esc(data.disclaimer || '')}</p></section>
      ${bannerHtml(data.banner)}
      <section class="glass card"><h2>Controlli periodici</h2><p class="sub">Registro DM 1/9/2021: estintori, luci di emergenza, vie d'esodo, segnaletica, cassetta.</p>
        <div class="row"><div><label>Data</label><input type="date" id="chk-date"></div><div><label>Controllo</label><select id="chk-kind">${kinds}</select></div><div><label>Esito</label><select id="chk-result">${results}</select></div></div>
        <label>Note</label><textarea id="chk-notes" rows="2"></textarea>
        <p><button type="button" class="btn" id="chk-add">Annota controllo</button> <span id="chk-msg" class="sub"></span></p>
        <div class="table-scroll"><table><tr><th>Data</th><th>Controllo</th><th>Esito</th><th>Note</th><th>Chi</th></tr>${checks}</table></div>
      </section>
      <section class="glass card"><h2>Scadenzario</h2><ul class="safe-list">${deadlines}</ul></section>
      <section class="glass card"><h2>Checklist di conformità</h2>
        ${group('generale', 'Per lo studio')}
        ${group('lavoratori', 'Solo se ci sono lavoratori')}
      </section>`;
    bindBack();
    const today = data.today || '';
    const date = $('#chk-date');
    if (date && !date.value) date.value = today;
    $('#chk-add').onclick = async () => {
      const msg = $('#chk-msg');
      msg.textContent = 'Salvo…';
      try {
        await api('/api/admin/safety/checks', {
          method: 'POST',
          body: { checkedOn: $('#chk-date').value, kind: $('#chk-kind').value, result: $('#chk-result').value, notes: $('#chk-notes').value },
        });
        safetyAdmin();
      } catch (err) { msg.textContent = err.message; }
    };
    host.querySelectorAll('[data-save-dead]').forEach((btn) => {
      btn.onclick = async () => {
        const li = btn.closest('[data-dead]');
        try {
          await api('/api/admin/safety/deadlines/' + encodeURIComponent(li.dataset.dead), {
            method: 'PUT',
            body: { dueOn: li.querySelector('[data-due]').value, warnDays: Number(li.querySelector('[data-warn]').value), notes: li.querySelector('[data-notes]').value },
          });
          safetyAdmin();
        } catch (err) { alert(err.message); }
      };
    });
    host.querySelectorAll('[data-save-check]').forEach((btn) => {
      btn.onclick = async () => {
        const li = btn.closest('[data-check]');
        try {
          await api('/api/admin/safety/checklist/' + encodeURIComponent(li.dataset.check), {
            method: 'PUT',
            body: { status: li.querySelector('[data-done]').checked ? 'done' : 'todo', notes: li.querySelector('[data-cnotes]').value },
          });
          safetyAdmin();
        } catch (err) { alert(err.message); }
      };
    });
  }

  function bannerHtml(banner) {
    const items = banner || [];
    if (!items.length) return '';
    const rows = items.map((d) => `<li><b>${esc(d.title)}</b> ${statusPill(d.status)} ${d.dueOn ? '<span>scadenza ' + esc(d.dueOn) + '</span>' : ''}</li>`).join('');
    return `<section class="glass card safe-banner"><h2>Scadenze da guardare</h2><ul class="safe-banner-list">${rows}</ul><p class="no-print"><button type="button" class="btn sm js-go-safety">Apri Sicurezza</button></p></section>`;
  }

  async function fillPresence(still) {
    const host = document.getElementById('presence-home');
    if (!host) return;
    let data;
    try { data = await api('/api/presence/me'); }
    catch (err) {
      if (still()) host.innerHTML = `<p class="err">${esc(err.message)}</p>`;
      return;
    }
    if (!still()) return;
    let action = '';
    if (data.inside) action = '<button type="button" class="btn" id="presence-out">Segna l\'uscita</button>';
    else if (data.allowed) action = '<button type="button" class="btn" id="presence-in">Segna l\'ingresso</button>';
    else action = '<p class="sub">Il check-in è disponibile nei giorni in cui hai una prenotazione, oppure se un admin lo consente.</p>';
    const state = data.inside
      ? 'Sei dentro dalle ' + esc(data.inAtRome) + '.'
      : (data.outAtRome ? 'Uscita registrata alle ' + esc(data.outAtRome) + '.' : 'Oggi risulta ancora da segnare l\'ingresso.');
    host.innerHTML = `<p class="kick">Registro presenze</p><h2>In studio</h2><p>${state}</p>${action}`;
    const inn = $('#presence-in');
    const out = $('#presence-out');
    if (inn) inn.onclick = async () => { try { await api('/api/presence/in', { method: 'POST', body: {} }); fillPresence(still); } catch (err) { host.insertAdjacentHTML('beforeend', `<p class="err">${esc(err.message)}</p>`); } };
    if (out) out.onclick = async () => { try { await api('/api/presence/out', { method: 'POST', body: {} }); fillPresence(still); } catch (err) { host.insertAdjacentHTML('beforeend', `<p class="err">${esc(err.message)}</p>`); } };
  }

  window.OpsUI = {
    openGate,
    closeGate,
    rules: rulesAdmin,
    presence: presenceAdmin,
    safety: safetyAdmin,
    fillPresence,
    bannerHtml,
    statusPill,
  };
})();
