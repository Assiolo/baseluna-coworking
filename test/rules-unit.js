const assert = require('assert');
const rules = require('../lib/rules');
const safety = require('../lib/safety');
const presence = require('../lib/presence');

function testRules() {
  assert.strictEqual(rules.nextVersion('2026-12-1'), '2026-12-2');
  assert.strictEqual(rules.nextVersion('2026-12-9'), '2026-12-10');

  const doc = rules.fileDocument();
  assert.strictEqual(doc.version, '2026-12-1');
  assert.strictEqual(doc.cctv, false);
  assert.strictEqual(doc.sections.length, 4);
  const filled = rules.substitute('Sede {{indirizzo}}, orari {{orari}}.', { address: 'Via Esempio 1', hours: '' });
  assert.strictEqual(filled, 'Sede Via Esempio 1, orari [DA COMPILARE].');

  const missingOff = rules.missingFields(doc).map((f) => f.key);
  assert.ok(missingOff.includes('address'));
  assert.ok(!missingOff.includes('cctvAreas'));
  const missingOn = rules.missingFields({ ...doc, cctv: true }).map((f) => f.key);
  assert.ok(missingOn.includes('cctvAreas'));

  const html = rules.renderPage(doc);
  assert.match(html, /id="regolamento"/);
  assert.match(html, /id="emergenza"/);
  assert.match(html, /id="privacy"/);
  assert.doesNotMatch(html, /id="videosorveglianza"/);
  assert.match(html, /id="rules-review"[^>]*hidden/);
  assert.match(html, /RSPP/);
  assert.match(html, /\[DA COMPILARE\]/);
  assert.match(html, /112/);

  const shown = rules.renderPage({ ...doc, cctv: true });
  assert.match(shown, /id="videosorveglianza"/);
  assert.match(shown, /72 ore/);

  const md = rules.renderMarkdown('Ciao <script>alert(1)</script>\n\n**grassetto**\n\n- uno');
  assert.doesNotMatch(md, /<script>/);
  assert.match(md, /&lt;script&gt;/);
  assert.match(md, /<strong>grassetto<\/strong>/);
  assert.match(md, /<li>uno<\/li>/);

  const sign = rules.signText(doc);
  assert.match(sign, /72 ore/);
  assert.match(sign, /legittimo interesse/);
  assert.match(sign, /\[DA COMPILARE\]/);
  console.log('rules unit ok');
}

function testSafety() {
  const today = '2026-12-02';
  assert.strictEqual(safety.deadlineStatus('', 30, today), 'missing');
  assert.strictEqual(safety.deadlineStatus('2026-12-20', 30, today), 'soon');
  assert.strictEqual(safety.deadlineStatus('2027-06-01', 30, today), 'ok');
  assert.strictEqual(safety.deadlineStatus('2020-01-01', 30, today), 'overdue');
  const plan = safety.mailPlan([
    { id: 'a', title: 'A', due_on: '2026-12-20', warn_days: 30, notified_status: '' },
    { id: 'b', title: 'B', due_on: '2027-06-01', warn_days: 30, notified_status: 'soon' },
    { id: 'c', title: 'C', due_on: '2020-01-01', warn_days: 30, notified_status: 'overdue' },
  ], today);
  assert.deepStrictEqual(plan.clear, ['b']);
  assert.deepStrictEqual(plan.send.map((i) => i.id), ['a']);
  assert.ok(safety.CHECKLIST.some((c) => c.area === 'lavoratori' && /81\/2008/.test(c.law + c.help)));
  assert.match(safety.DISCLAIMER, /RSPP/);
  console.log('safety unit ok');
}

function testPresence() {
  const today = '2026-12-02';
  assert.strictEqual(presence.isInside({ day: today }, today), true);
  assert.strictEqual(presence.isInside({ day: today, out_at: '2026-12-02T10:00:00Z' }, today), false);
  assert.strictEqual(presence.isInside({ day: '2026-12-01' }, today), false);
  const auto = presence.checkoutView({ day: '2026-12-01' }, today);
  assert.strictEqual(auto.auto, true);
  assert.strictEqual(auto.inside, false);
  assert.match(auto.outAtRome, /01\/12\/2026 23:59:00/);
  const open = presence.checkoutView({ day: today }, today);
  assert.strictEqual(open.inside, true);
  assert.strictEqual(open.auto, false);
  console.log('presence unit ok');
}

testRules();
testSafety();
testPresence();
