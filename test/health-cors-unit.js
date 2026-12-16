'use strict';

const assert = require('assert');
const { originAllowed, isHealthPath, applyHealthCors } = require('../lib/health-cors');

function mockReq(origin) {
  return { get(name) { return String(name).toLowerCase() === 'origin' ? origin : undefined; } };
}

function mockRes() {
  const headers = {};
  return {
    headers,
    set(name, value) { headers[String(name).toLowerCase()] = value; },
    vary(name) {
      const key = 'vary';
      headers[key] = headers[key] ? headers[key] + ', ' + name : name;
    },
  };
}

const previous = process.env.V2_STATIC_ORIGINS;
try {
  delete process.env.V2_STATIC_ORIGINS;
  assert.strictEqual(originAllowed('https://static.example'), false);
  assert.strictEqual(originAllowed('http://127.0.0.1:4173'), false);
  assert.strictEqual(originAllowed(''), false);

  const closed = mockRes();
  assert.strictEqual(applyHealthCors(mockReq('https://static.example'), closed), false);
  assert.strictEqual(closed.headers['access-control-allow-origin'], undefined);

  process.env.V2_STATIC_ORIGINS = 'https://baseluna-v2.onrender.com, https://preview.example/';
  assert.strictEqual(originAllowed('https://baseluna-v2.onrender.com'), true);
  assert.strictEqual(originAllowed('https://preview.example'), true);
  assert.strictEqual(originAllowed('https://preview.example/'), true);
  assert.strictEqual(originAllowed('https://altro.example'), false);

  const open = mockRes();
  assert.strictEqual(applyHealthCors(mockReq('https://baseluna-v2.onrender.com'), open), true);
  assert.strictEqual(open.headers['access-control-allow-origin'], 'https://baseluna-v2.onrender.com');
  assert.strictEqual(open.headers['timing-allow-origin'], 'https://baseluna-v2.onrender.com');
  assert.strictEqual(open.headers['access-control-allow-methods'], 'GET, HEAD, OPTIONS');
  assert.strictEqual(open.headers.vary, 'Origin');
  assert.strictEqual('access-control-allow-credentials' in open.headers, false);

  assert.strictEqual(isHealthPath('/api/health'), true);
  assert.strictEqual(isHealthPath('/api/health/'), true);
  assert.strictEqual(isHealthPath('/api/healthz'), false);
  assert.strictEqual(isHealthPath('/api/rules'), false);
} finally {
  if (previous == null) delete process.env.V2_STATIC_ORIGINS;
  else process.env.V2_STATIC_ORIGINS = previous;
}

console.log('health-cors ok');
