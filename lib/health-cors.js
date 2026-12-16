'use strict';

// CORS opzionale, solo per GET/HEAD/OPTIONS /api/health.
// Senza V2_STATIC_ORIGINS non aggiunge header: il servizio resta com'è.
// Il sito statico in v2/ funziona anche senza questo header (vedi v2/README.md).

function normalizeOrigin(value) {
  return String(value || '').trim().replace(/\/$/, '');
}

function allowedOrigins() {
  return String(process.env.V2_STATIC_ORIGINS || '')
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean);
}

function requestOrigin(req) {
  if (!req) return '';
  if (typeof req.get === 'function') return normalizeOrigin(req.get('origin'));
  const headers = req.headers || {};
  return normalizeOrigin(headers.origin || headers.Origin);
}

function originAllowed(origin) {
  const value = normalizeOrigin(origin);
  if (!value) return false;
  return allowedOrigins().includes(value);
}

function isHealthPath(path) {
  return path === '/api/health' || path === '/api/health/';
}

function applyHealthCors(req, res) {
  const origin = requestOrigin(req);
  if (!originAllowed(origin)) return false;
  res.set('Access-Control-Allow-Origin', origin);
  res.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Accept');
  res.set('Access-Control-Max-Age', '600');
  res.set('Timing-Allow-Origin', origin);
  if (typeof res.vary === 'function') res.vary('Origin');
  else res.set('Vary', 'Origin');
  return true;
}

module.exports = {
  allowedOrigins,
  originAllowed,
  isHealthPath,
  applyHealthCors,
};
