# V2 di prova — sito statico + preloader

Questa cartella è una versione di prova. **Non va unita a `main` e non va deployata al posto del servizio web** `https://baseluna-coworking.onrender.com`.

Il servizio web e il database Neon restano dov’è. Qui ci sono solo le pagine informative, servibili da un sito statico che non si spegne. Accesso, prenotazioni e admin restano sul servizio web: il clic mostra un preloader e, dietro, sveglia quel servizio.

Nessun bundler. I file in `v2/static/` si pubblicano così come sono.

## Albero

```
v2/
  README.md
  render-static.example.yaml    esempio, non è il Blueprint del servizio web
  netlify.example.toml          esempio, non va spostato alla radice
  static/
    index.html
    regolamento.html
    _redirects                  solo Netlify: /regolamento → regolamento.html
    content/regolamento.json
    css/site.css
    css/preloader.css
    js/config.js                unica base URL del servizio dinamico
    js/ready.js                 decisione «pronto / non pronto»
    js/preloader.js
    js/site.js
    js/regolamento.js
    media/                      logo, poster, foto spazi
```

## Prova in locale

Dalla radice del repository:

```bash
python3 -m http.server 4173 --directory v2/static --bind 127.0.0.1
```

Apri `http://127.0.0.1:4173/`. «Accedi», «Registrati», «Prenota» e «Admin» chiamano `https://baseluna-coworking.onrender.com` (vedi `js/config.js`). Il regolamento è `regolamento.html`, letto da `content/regolamento.json` nel browser.

`?preloader=attesa` mostra subito la schermata con «Riprova» e «Continua comunque», senza chiamare il servizio.

## Impostazioni Render Static Site

Creare un **nuovo** Static Site. Non modificare il web service già online.

| Campo | Valore |
| --- | --- |
| Branch | `v2` |
| Root directory | vuota (radice del repository) |
| Build command | `true` (nessun bundler; se la dashboard accetta il campo vuoto, lascialo vuoto) |
| Publish directory | `v2/static` |

Redirect facoltativo, in Settings → Redirects/Rewrites:

| Source | Destination | Action |
| --- | --- | --- |
| `/regolamento` | `/regolamento.html` | Rewrite |

`v2/render-static.example.yaml` ripete gli stessi campi. Non sostituire un eventuale Blueprint del servizio web e non copiare questo file in `render.yaml` alla radice.

## Impostazioni Netlify

Nuovo sito, branch `v2`. Non collegare questi valori al servizio Render.

| Campo | Valore |
| --- | --- |
| Branch | `v2` |
| Base directory | vuota (radice del repository) |
| Build command | vuoto. Se il campo non accetta il vuoto: `true` |
| Publish directory | `v2/static` |

In alternativa, equivalente:

| Campo | Valore |
| --- | --- |
| Base directory | `v2/static` |
| Build command | vuoto (oppure `true`) |
| Publish directory | `.` |

`v2/static/_redirects` fa da rewrite di `/regolamento` verso `regolamento.html`. Netlify lo legge da solo. Render lo ignora.

`v2/netlify.example.toml` è solo un promemoria. Non va spostato alla radice del repository.

## Preloader

I link con `data-app` sono riscritti da `js/site.js` a partire da `V2_CONFIG.appBase`. Un clic normale (senza tasto per una nuova scheda) apre il preloader a schermo intero: fondo scuro, pannello traslucido con `backdrop-filter`, logo BASELUNA, testo «Entrando nello studio...», anello e barra in solo CSS. Con `prefers-reduced-motion: reduce` le animazioni e la dissolvenza sono spente.

Dietro, un ciclo chiama `GET /api/health`. Allo scadere di circa 90 secondi compaiono «Riprova» e «Continua comunque». Se il controllo dice che il servizio è pronto, il pannello si dissolve e il browser va all’URL previsto (`/?vista=login`, `reg`, `prenota` o `admin`).

Sul servizio **già online** il parametro `vista` è ignorato, perché quel codice non è in produzione: si apre la home del servizio, già sveglia. La lettura di `vista` è solo su questo branch, in `public/app.js`, e non cambia nulla se il parametro manca.

## Controllo di prontezza

Produzione oggi risponde `{"ok":true}` **senza** `Access-Control-Allow-Origin`. Un `fetch` in modalità `cors` non può leggere né lo status né il body, sia quando il servizio è pronto sia quando Render manda la pagina HTML di risveglio.

Render, a servizio spento, distingue l’`Accept`: una richiesta `application/json` resta aperta finché il processo non risponde; una richiesta da browser per un documento riceve subito l’HTML «Application loading». Quel HTML non è un JPEG.

Ordine in `js/preloader.js`:

1. `GET /api/health` con `Accept: application/json` e `mode: 'cors'`. Se la risposta è leggibile (header CORS presente): pronto solo con HTTP 200 e `{ok:true}`. Un 503 resta in attesa. Vale anche lo `responseStatus` di Resource Timing, se c’è `Timing-Allow-Origin`.
2. Se il browser nasconde la risposta, si carica `/media/studio-bg-poster.jpg` con un parametro che evita la cache. Il file vero è 16:9 e largo almeno 640 px (`naturalWidth` / `naturalHeight`, senza `crossOrigin`, così non serve il CORS sull’immagine). L’HTML di Render non si decodifica: `onerror`. In più una `GET` `no-cors` su `/api/health` deve ricevere una risposta di rete. Servono entrambi: l’immagine da sola non basta, e una risposta opaca da sola potrebbe essere l’interstitial.

Limite, finché il CORS non c’è: il processo può già servire il poster mentre Postgres non è pronto e `/api/health` risponde ancora 503. In quella finestra il preloader lascia entrare. L’app mostra il suo avviso di servizio. Il CORS opzionale qui sotto toglie quel limite, ma **non è deployato**.

## CORS opzionale (solo questo branch, spento)

`lib/health-cors.js` e il middleware in `server.js` aggiungono `Access-Control-Allow-Origin` e `Timing-Allow-Origin` **solo** su `/api/health`, e solo se l’`Origin` è in `V2_STATIC_ORIGINS` (origini separate da virgola, senza barra finale).

Senza quella variabile non parte nessun header: le altre rotte non cambiano. Anche un merge accidentale non apre il CORS finché la variabile non è impostata sul servizio web. Non impostarla e non fare il deploy di questo branch se la produzione deve restare com’è.

Esempio, solo se un giorno si pubblica questo branch e il sito statico ha un’origine nota:

```bash
V2_STATIC_ORIGINS=https://il-sito-statico.example
```

Il preloader, se vede il CORS, si fida dello status e del JSON e non usa più il poster.
