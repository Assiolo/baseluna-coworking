'use strict';

const assert = require('assert');
const { assetLooksReal, isReady } = require('../v2/static/js/ready.js');

assert.strictEqual(assetLooksReal(3840, 2160), true);
assert.strictEqual(assetLooksReal(1920, 1080), true);
assert.strictEqual(assetLooksReal(0, 0), false);
assert.strictEqual(assetLooksReal(1, 1), false);
assert.strictEqual(assetLooksReal(800, 200), false);

assert.strictEqual(isReady({
  corsReadable: true, corsStatus: 200, corsOk: true, timingStatus: 0, assetOk: false, healthArrived: false,
}), true);
assert.strictEqual(isReady({
  corsReadable: true, corsStatus: 503, corsOk: false, timingStatus: 0, assetOk: true, healthArrived: true,
}), false);
assert.strictEqual(isReady({
  corsReadable: true, corsStatus: 200, corsOk: false, timingStatus: 0, assetOk: true, healthArrived: true,
}), false);

assert.strictEqual(isReady({
  corsReadable: false, corsStatus: 0, corsOk: false, timingStatus: 200, assetOk: false, healthArrived: false,
}), true);
assert.strictEqual(isReady({
  corsReadable: false, corsStatus: 0, corsOk: false, timingStatus: 503, assetOk: true, healthArrived: true,
}), false);

assert.strictEqual(isReady({
  corsReadable: false, corsStatus: 0, corsOk: false, timingStatus: 0, assetOk: true, healthArrived: true,
}), true);
assert.strictEqual(isReady({
  corsReadable: false, corsStatus: 0, corsOk: false, timingStatus: 0, assetOk: true, healthArrived: false,
}), false);
assert.strictEqual(isReady({
  corsReadable: false, corsStatus: 0, corsOk: false, timingStatus: 0, assetOk: false, healthArrived: true,
}), false);

console.log('v2-ready ok');
