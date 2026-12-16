(function () {
  const host = document.getElementById('rules');
  if (!host) return;

  const FIELDS = [
    { key: 'address', token: '{{indirizzo}}' },
    { key: 'hours', token: '{{orari}}' },
    { key: 'referent', token: '{{referente}}' },
    { key: 'privacyContact', token: '{{contatto_privacy}}' },
    { key: 'pec', token: '{{pec}}' },
    { key: 'extinguisher', token: '{{estintore}}' },
    { key: 'firstAid', token: '{{primo_soccorso}}' },
    { key: 'exits', token: '{{uscite}}' },
    { key: 'assemblyPoint', token: '{{raccolta}}' },
    { key: 'phones', token: '{{numeri}}' },
    { key: 'cctvAreas', token: '{{aree}}' },
  ];

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function substitute(text, fields) {
    let out = String(text || '');
    const bag = fields || {};
    FIELDS.forEach(function (field) {
      const value = String(bag[field.key] || '').trim();
      out = out.split(field.token).join(value || '[DA COMPILARE]');
    });
    return out;
  }

  function renderInline(src) {
    let text = escapeHtml(src);
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (all, label, url) {
      const href = url.replace(/&amp;/g, '&');
      if (!/^https?:\/\//i.test(href) && href.charAt(0) !== '/') return label;
      return '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener">' + label + '</a>';
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/(^|[\s(])\*([^*]+)\*/g, '$1<em>$2</em>');
    return text;
  }

  function renderMarkdown(src) {
    const lines = String(src || '').replace(/\r\n/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i += 1; continue; }
      if (line.indexOf('## ') === 0) {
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
      while (i < lines.length && lines[i].trim() && lines[i].indexOf('## ') !== 0 && !/^[-*] /.test(lines[i])) {
        para.push(lines[i]);
        i += 1;
      }
      blocks.push('<p>' + renderInline(para.join(' ')) + '</p>');
    }
    return blocks.join('\n');
  }

  function visible(doc) {
    return (doc.sections || []).filter(function (section) {
      return section.id !== 'videosorveglianza' || doc.cctv;
    });
  }

  function paint(doc) {
    const sections = visible(doc).map(function (section) {
      return {
        id: section.id,
        title: section.title,
        body: substitute(section.body, doc.fields),
      };
    });
    const toc = sections.map(function (section) {
      return '<a href="#' + escapeHtml(section.id) + '">' + escapeHtml(section.title) + '</a>';
    }).join('');
    const missing = sections.some(function (section) { return section.body.indexOf('[DA COMPILARE]') !== -1; });
    const note = missing
      ? '<div class="glass note"><p><b>Bozza.</b> Alcuni dati dello studio sono ancora da compilare. Il testo è quello di content/regolamento.json.</p></div>'
      : '';
    const body = sections.map(function (section) {
      return '<section class="glass rules-sec" id="' + escapeHtml(section.id) + '"><h2>'
        + escapeHtml(section.title) + '</h2>' + renderMarkdown(section.body) + '</section>';
    }).join('');
    host.innerHTML = note
      + '<header class="rules-head"><p class="kick">Base Luna Studio · Torino</p>'
      + '<h1>Regole del coworking</h1>'
      + '<p class="sub">Versione ' + escapeHtml(doc.version) + ' · aggiornato il ' + escapeHtml(doc.updated)
      + '. Studio di 6 postazioni gestito da Base Luna Studio S.r.l.</p>'
      + '<nav class="rules-toc">' + toc + '</nav></header>'
      + body;
  }

  fetch(new URL('content/regolamento.json', document.baseURI).href, { cache: 'no-store' })
    .then(function (res) {
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    })
    .then(paint)
    .catch(function () {
      host.innerHTML = '<div class="glass note"><p>Non riesco a leggere il regolamento in questo momento.</p></div>';
    });
})();
