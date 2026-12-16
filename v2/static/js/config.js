// Unica base del servizio dinamico (login, prenotazioni, admin, API).
// Le pagine in questa cartella sono statiche: i link con data-app puntano qui.
window.V2_CONFIG = {
  appBase: 'https://baseluna-coworking.onrender.com',
  healthPath: '/api/health',
  // JPEG servito dall'app (public/media). 3840×2160, 16:9.
  // Il preloader lo ricarica con un cache-buster per distinguere il file vero
  // dalla pagina HTML di Render mentre il servizio dorme.
  wakeAssetPath: '/media/studio-bg-poster.jpg',
  timeoutMs: 90000,
  minShowMs: 1200,
  desks: 6,
  // Semi di data/floorplan.json. In prenotazione il prezzo vivo è quello su Postgres.
  pricing: { mattina: 12, pomeriggio: 12, giornata: 20, mensile: 290 },
};
