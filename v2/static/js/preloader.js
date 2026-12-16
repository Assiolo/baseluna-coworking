// Preloader verso il servizio dinamico.
// Tecnica (produzione oggi non manda Access-Control-Allow-Origin):
// 1. GET /api/health con Accept: application/json. Se il CORS c'è, si legge
//    lo status: 200 e {ok:true} è pronto, 503 si riprova.
// 2. Se il browser nasconde la risposta, non è l'interstitial HTML di Render
//    solo quando il poster JPEG dell'app si decodifica (16:9, largo) e una
//    seconda GET no-cors su /api/health riceve una risposta di rete.
// Render, a servizio spento, risponde subito con HTML ai documenti e tiene
// aperta la richiesta JSON finché il processo non risponde. Il poster HTML
// non ha dimensioni da immagine, quindi non passa il controllo.
(function () {
  const cfg = window.V2_CONFIG;
  const readyApi = window.V2Ready;
  if (!cfg || !readyApi || !cfg.appBase) return;

  const appBase = String(cfg.appBase).replace(/\/$/, '');
  const TIMEOUT = Number(cfg.timeoutMs) || 90000;
  const MIN_SHOW = Number(cfg.minShowMs) || 0;
  const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (reduce) document.documentElement.classList.add('v2-reduce');

  const ui = { root: null, status: null, actions: null, orbit: null };
  let target = '';
  let shownAt = 0;
  let generation = 0;

  function logoSrc() {
    return new URL('media/logo-header-desktop.png', document.baseURI).href;
  }

  function ensure() {
    if (ui.root) return ui.root;
    const root = document.createElement('div');
    root.id = 'v2-pre';
    root.hidden = true;
    root.innerHTML = ''
      + '<div class="v2-pre-panel" role="dialog" aria-modal="true" aria-labelledby="v2-pre-title" tabindex="-1">'
      + '<img class="v2-pre-logo" alt="Base Luna Studio" width="181" height="48" src="' + logoSrc() + '">'
      + '<p class="v2-pre-kicker">Coworking · Torino</p>'
      + '<p class="v2-pre-title" id="v2-pre-title">Entrando nello studio...</p>'
      + '<div class="v2-orbit" data-orbit aria-hidden="true"></div>'
      + '<div class="v2-bar" aria-hidden="true"><i></i></div>'
      + '<p class="v2-pre-status" data-status aria-live="polite">Sveglio lo studio…</p>'
      + '<div class="v2-pre-actions" data-actions hidden>'
      + '<p>Lo studio non ha risposto in tempo. Puoi riprovare, oppure continuare: la pagina potrebbe impiegare ancora un attimo.</p>'
      + '<div class="v2-pre-buttons">'
      + '<button type="button" class="btn" data-retry>Riprova</button>'
      + '<button type="button" class="btn ghost" data-go>Continua comunque</button>'
      + '</div></div></div>';
    document.body.appendChild(root);
    ui.root = root;
    ui.status = root.querySelector('[data-status]');
    ui.actions = root.querySelector('[data-actions]');
    ui.orbit = root.querySelector('[data-orbit]');
    root.querySelector('[data-retry]').addEventListener('click', retry);
    root.querySelector('[data-go]').addEventListener('click', function () { leave(true); });
    return root;
  }

  function setStatus(text) {
    if (ui.status) ui.status.textContent = text;
  }

  function show() {
    const root = ensure();
    root.hidden = false;
    root.classList.remove('is-out', 'is-timeout');
    ui.actions.hidden = true;
    if (ui.orbit) ui.orbit.hidden = false;
    document.documentElement.classList.add('v2-pre-on');
    shownAt = performance.now();
    const panel = root.querySelector('.v2-pre-panel');
    if (panel) panel.focus({ preventScroll: true });
  }

  function showTimeout() {
    if (!ui.root) return;
    ui.root.classList.add('is-timeout');
    ui.actions.hidden = false;
    if (ui.orbit) ui.orbit.hidden = true;
    setStatus('Ancora in avvio.');
    const retryBtn = ui.root.querySelector('[data-retry]');
    if (retryBtn) retryBtn.focus();
  }

  function healthUrl(ts, extra) {
    return appBase + (cfg.healthPath || '/api/health') + '?ts=' + ts + (extra || '');
  }

  function assetUrl(ts) {
    return appBase + (cfg.wakeAssetPath || '/media/studio-bg-poster.jpg') + '?ts=' + ts;
  }

  function timingStatus(url) {
    try {
      const list = performance.getEntriesByType('resource');
      for (let i = list.length - 1; i >= 0; i -= 1) {
        if (list[i].name === url) return list[i].responseStatus || 0;
      }
    } catch (err) { /* Resource Timing assente */ }
    return 0;
  }

  function probePoster(ts, signal) {
    return new Promise(function (resolve) {
      const img = new Image();
      let done = false;
      const finish = function (ok) {
        if (done) return;
        done = true;
        resolve(ok);
      };
      const timer = setTimeout(function () { img.src = ''; finish(false); }, 12000);
      function stop() {
        clearTimeout(timer);
        img.onload = null;
        img.onerror = null;
      }
      if (signal) {
        if (signal.aborted) { stop(); finish(false); return; }
        signal.addEventListener('abort', function () { stop(); img.src = ''; finish(false); }, { once: true });
      }
      img.onload = function () {
        stop();
        finish(readyApi.assetLooksReal(img.naturalWidth, img.naturalHeight));
      };
      img.onerror = function () { stop(); finish(false); };
      img.referrerPolicy = 'no-referrer';
      img.src = assetUrl(ts);
    });
  }

  async function probeOnce(signal) {
    const ts = Date.now();
    const url = healthUrl(ts);
    let corsReadable = false;
    let corsStatus = 0;
    let corsOk = false;
    try {
      const res = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: signal,
        headers: { Accept: 'application/json' },
      });
      corsReadable = true;
      corsStatus = res.status;
      try {
        const body = await res.json();
        corsOk = !!(body && body.ok === true);
      } catch (err) {
        corsOk = false;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      corsReadable = false;
    }

    const statusFromTiming = timingStatus(url);
    if (corsReadable || statusFromTiming > 0) {
      return {
        ready: readyApi.isReady({
          corsReadable: corsReadable,
          corsStatus: corsStatus,
          corsOk: corsOk,
          timingStatus: statusFromTiming,
          assetOk: false,
          healthArrived: false,
        }),
        via: corsReadable ? 'cors' : 'timing',
      };
    }

    const assetOk = await probePoster(ts, signal);
    if (signal && signal.aborted) {
      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    let healthArrived = false;
    try {
      await fetch(healthUrl(ts, '&nc=1'), {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        signal: signal,
        headers: { Accept: 'application/json' },
      });
      healthArrived = true;
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      healthArrived = false;
    }

    return {
      ready: readyApi.isReady({
        corsReadable: false,
        corsStatus: 0,
        corsOk: false,
        timingStatus: 0,
        assetOk: assetOk,
        healthArrived: healthArrived,
      }),
      via: 'asset',
      assetOk: assetOk,
      healthArrived: healthArrived,
    };
  }

  function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  async function waitMin() {
    const need = reduce ? 0 : MIN_SHOW;
    const left = need - (performance.now() - shownAt);
    if (left > 0) await wait(left);
  }

  function leave(force) {
    if (!target) return;
    const go = function () { location.assign(target); };
    const root = ui.root;
    if (!root || reduce || force && reduce) { go(); return; }
    if (reduce) { go(); return; }
    root.classList.add('is-out');
    let gone = false;
    const done = function () {
      if (gone) return;
      gone = true;
      go();
    };
    root.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 700);
  }

  async function loop(gen) {
    const started = performance.now();
    const local = new AbortController();
    const kill = setTimeout(function () { local.abort(); }, TIMEOUT);
    const ticker = setInterval(function () {
      if (gen !== generation) return;
      if (performance.now() - started > 20000) setStatus('Ci sta mettendo un momento, resto in attesa…');
    }, 1000);
    const mine = function () { return gen === generation; };
    try {
      while (mine() && !local.signal.aborted) {
        if (performance.now() - started >= TIMEOUT) {
          if (mine()) showTimeout();
          return;
        }
        let result;
        try {
          result = await probeOnce(local.signal);
        } catch (err) {
          if (!mine()) return;
          if (err && err.name === 'AbortError') {
            showTimeout();
            return;
          }
          result = { ready: false, via: 'error' };
        }
        if (!mine()) return;
        window.V2Preloader.last = result;
        if (result.ready) {
          clearTimeout(kill);
          setStatus('Apro lo studio…');
          await waitMin();
          if (!mine()) return;
          leave(false);
          return;
        }
        setStatus('Sveglio lo studio…');
        await wait(1100);
      }
      if (mine()) showTimeout();
    } finally {
      clearTimeout(kill);
      clearInterval(ticker);
    }
  }

  function open(url) {
    target = url;
    const gen = ++generation;
    show();
    setStatus('Sveglio lo studio…');
    loop(gen);
  }

  function retry() {
    if (!target) return;
    open(target);
  }

  document.addEventListener('click', function (event) {
    const link = event.target && event.target.closest ? event.target.closest('a[data-app]') : null;
    if (!link) return;
    if (event.defaultPrevented) return;
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (link.target === '_blank') return;
    const href = link.href;
    if (!href || href === location.href) return;
    event.preventDefault();
    open(href);
  });

  window.V2Preloader = { open: open, last: null };

  const params = new URLSearchParams(location.search);
  if (params.get('preloader') === 'attesa') {
    target = appBase + '/?vista=login';
    show();
    showTimeout();
  }
})();
