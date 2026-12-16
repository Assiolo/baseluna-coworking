// Decisione pura: il browser e i test Node usano la stessa funzione.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.V2Ready = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Il poster vero è 16:9 e largo. L'HTML di "service waking up" non si decodifica come immagine.
  function assetLooksReal(width, height) {
    if (!width || !height) return false;
    if (width < 640 || height < 360) return false;
    return Math.abs(width / height - 16 / 9) < 0.03;
  }

  // corsReadable: il browser ha letto status e body (header CORS presente).
  // timingStatus: responseStatus da Resource Timing, 0 se Timing-Allow-Origin manca.
  // Senza nessuno dei due, si accetta solo poster vero + risposta arrivata su /api/health.
  function isReady(state) {
    const s = state || {};
    if (s.corsReadable) return s.corsStatus === 200 && s.corsOk === true;
    if (s.timingStatus === 200) return true;
    if (s.timingStatus >= 400 && s.timingStatus < 600) return false;
    return !!(s.assetOk && s.healthArrived);
  }

  return { assetLooksReal: assetLooksReal, isReady: isReady };
});
