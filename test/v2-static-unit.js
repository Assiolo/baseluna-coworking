'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..', 'v2', 'static');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const config = read('js/config.js');
assert.match(config, /appBase:\s*'https:\/\/baseluna-coworking\.onrender\.com'/);
assert.strictEqual((config.match(/baseluna-coworking\.onrender\.com/g) || []).length, 1);

const html = read('index.html') + read('regolamento.html');
assert.strictEqual((html.match(/baseluna-coworking\.onrender\.com/g) || []).length, 0);
assert.match(read('js/preloader.js'), /Entrando nello studio\.\.\./);
assert.match(read('css/preloader.css'), /prefers-reduced-motion/);
assert.match(read('css/preloader.css'), /backdrop-filter/);

for (const rel of [
  'media/studio-bg-poster.jpg',
  'media/logo-header-desktop.png',
  'media/logo-footer.png',
  'content/regolamento.json',
]) {
  assert.ok(fs.statSync(path.join(root, rel)).size > 0, rel);
}

const rules = JSON.parse(read('content/regolamento.json'));
assert.ok(Array.isArray(rules.sections));
assert.ok(rules.sections.some((s) => s.id === 'regolamento'));
assert.ok(rules.sections.some((s) => s.id === 'privacy'));

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
assert.match(server, /health-cors/);
assert.match(server, /isHealthPath/);

console.log('v2-static ok');
