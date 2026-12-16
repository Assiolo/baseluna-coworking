(function () {
  const cfg = window.V2_CONFIG || {};
  const base = String(cfg.appBase || '').replace(/\/$/, '');
  const routes = {
    login: '/?vista=login',
    reg: '/?vista=reg',
    prenota: '/?vista=prenota',
    admin: '/?vista=admin',
  };

  document.querySelectorAll('a[data-app]').forEach(function (link) {
    const path = routes[link.getAttribute('data-app')];
    if (path && base) link.href = base + path;
  });

  const pricing = cfg.pricing || {};
  document.querySelectorAll('[data-price]').forEach(function (node) {
    const key = node.getAttribute('data-price');
    if (pricing[key] != null) node.textContent = String(pricing[key]);
  });
  const desks = document.querySelector('[data-desks]');
  if (desks && cfg.desks != null) desks.textContent = String(cfg.desks);

  const burger = document.querySelector('.burger');
  const menu = document.getElementById('menu');
  if (!burger || !menu) return;

  function setOpen(open) {
    document.body.classList.toggle('nav-open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Chiudi il menu' : 'Apri il menu');
  }

  burger.addEventListener('click', function () {
    setOpen(!document.body.classList.contains('nav-open'));
  });
  menu.addEventListener('click', function (event) {
    if (event.target.closest('a')) setOpen(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') setOpen(false);
  });

  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  const nodes = document.querySelectorAll('.reveal');
  if (!nodes.length || !('IntersectionObserver' in window)) {
    nodes.forEach(function (node) { node.classList.add('in'); });
    return;
  }
  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('in');
      io.unobserve(entry.target);
    });
  }, { threshold: 0.14 });
  nodes.forEach(function (node) { io.observe(node); });
})();
