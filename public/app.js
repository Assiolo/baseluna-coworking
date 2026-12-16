// v20261110a: admin a blocchi + menu hamburger
// v20261105a: guida primo accesso (tour.js)
// v20261103m: bg + colori desk + no reload pick
// v20261103l: fix bg sotto .bg opaco
// v20261103k: dashboard-bg.jpg utente
// v20261103j: dashboard sfondo foto
// v20261103i: admin Pacchetti prezzi
// v20261103h: admin mese/giorno + elimina account
// v20261103d: bonifico+contanti mailto+hover
// v20261102u-home: mie prenotazioni + scrivania + riepilogo mese in home
// v20261102s-home: «Oggi in ufficio» senza «ci sono»
const $=s=>document.querySelector(s),A=document.getElementById('app');
const api=async(u,o={})=>{const r=await fetch(u,{headers:{'Content-Type':'application/json'},...o,body:o.body&&JSON.stringify(o.body)});const j=await r.json().catch(()=>({}));if(!r.ok){const e=new Error(j.error||'Errore');e.code=j.code||'';e.status=r.status;throw e}return j};
const PAY={bonifico:'Bonifico',paypal:'PayPal',contanti:'Contanti',satispay:'Satispay'},SLOT={mattina:'Mattina 9–13',pomeriggio:'Pomeriggio 14–19',giornata:'Giornata intera'};
const today=()=>new Date().toISOString().slice(0,10);
let ME=null,PLAN=null,view='home',serviceMsg='',rulesState=null;
const S={mode:'giornaliero',date:today(),month:today().slice(0,7),slot:'giornata',desk:null,pay:null,show:'piantina',occ:[]};
let SITE={},TODAY={date:today(),bookings:[]};
const DB_DOWN_MSG='Servizio temporaneamente non disponibile, riprova più tardi';
function planOffline(){return {desks:[{id:'A1',label:'A1'},{id:'A2',label:'A2'},{id:'A3',label:'A3'},{id:'B1',label:'B1'},{id:'B2',label:'B2'},{id:'B3',label:'B3'}],zones:[{id:'latoA',label:'Lato A'},{id:'latoB',label:'Lato B'}],pricing:{mattina:'—',pomeriggio:'—',giornata:'—',mensile:'—'}};}
async function loadShell(){
  try{PLAN=await api('/api/floorplan');serviceMsg='';}
  catch(e){serviceMsg=e.message||DB_DOWN_MSG;if(!PLAN||!PLAN.image)PLAN=planOffline();}
  try{TODAY=await api('/api/today')}catch{TODAY={date:today(),bookings:[]}}
  try{SITE=await api('/api/site');if(SITE.heroImage)document.documentElement.style.setProperty('--hero',`url('${SITE.heroImage}')`)}catch{SITE={}}
  try{ME=await api('/api/me')}catch{ME=null}
}
async function boot(){
  await loadShell();
  if(ME&&/[?&]stampa=/.test(location.search)){
    view='stampa';
    try{
      if(/[?&]stampa=ok(?:&|$)/.test(location.search))sessionStorage.setItem('print-flash','Pagamento ricevuto. Il credito compare appena Stripe conferma.');
      else if(/[?&]stampa=annullata(?:&|$)/.test(location.search))sessionStorage.setItem('print-flash','Ricarica annullata. Nessun addebito.');
    }catch(e){}
    history.replaceState(null,'',location.pathname);
  }
  // V2: ?vista=login|reg|prenota|admin. Senza parametro non cambia nulla.
  const vista=new URLSearchParams(location.search).get('vista');
  if(vista==='login'||vista==='reg'||vista==='prenota'||vista==='admin'){
    if(!ME){LANDED=true;pendingAuth=vista==='reg'?'reg':'login';if(vista==='prenota'||vista==='admin')vistaAfterLogin=vista}
    else if(vista==='prenota')view='prenota';
    else if(vista==='admin'&&ME.role==='admin')view='admin';
    history.replaceState(null,'',location.pathname);
  }
  render();
  if(serviceMsg!==DB_DOWN_MSG)return;
  for(const ms of [1000,2000,4000,8000]){
    await new Promise(r=>setTimeout(r,ms));
    if(serviceMsg!==DB_DOWN_MSG)return;
    await loadShell();
    if(!serviceMsg){render();return}
  }
}

const pad2=n=>String(n).padStart(2,'0');
function romeClock(){
  const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit',hour12:false}).formatToParts(new Date());
  const g=t=>(p.find(x=>x.type===t)||{}).value||'00';
  return {hh:g('hour'),mm:g('minute')};
}
function liveStatus(){
  const h=new Date().getHours(); // ora locale del browser
  return (h>=9 && h<18) ? {on:true,cls:'on',label:'live'} : {on:false,cls:'off',label:'live'};
}
function liveBadgeHtml(){
  const L=liveStatus();
  return `<span class="live live-out ${L.cls}" data-live-badge><i></i>${L.label}</span>`;
}
function dateChipHtml(dateIso){
  const D=new Date((dateIso||today())+'T12:00:00');
  const wd=D.toLocaleDateString('it-IT',{weekday:'long'});
  const day=D.getDate();
  const mo=D.toLocaleDateString('it-IT',{month:'long'});
  const {hh,mm}=romeClock();
  return `<div class="hc-date-inner"><div class="hc-cal-left"><span class="hc-wday" style="color:rgba(255,255,255,.7);-webkit-text-fill-color:rgba(255,255,255,.7)">${wd}</span><b class="hc-num hc-dayn">${day}</b><span class="hc-mon">${mo}</span></div><div class="hc-cal-right" aria-live="polite"><span class="hc-hh" data-clock="hh">${hh}</span><span class="hc-colon">:</span><span class="hc-mm" data-clock="mm">${mm}</span></div></div>`;
}
let _clockTimer=null;
function startLiveClock(root=document){
  if(_clockTimer){clearInterval(_clockTimer);_clockTimer=null}
  const tick=()=>{
    const {hh,mm}=romeClock();
    root.querySelectorAll('[data-clock="hh"]').forEach(el=>{el.textContent=hh});
    root.querySelectorAll('[data-clock="mm"]').forEach(el=>{el.textContent=mm});
    const L=liveStatus();
    root.querySelectorAll('[data-live-badge]').forEach(el=>{
      el.classList.toggle('on',L.on); el.classList.toggle('off',!L.on);
    });
  };
  tick();
  _clockTimer=setInterval(tick,1000);
}
let LANDED=false,paintGen=0,pendingAuth='login',vistaAfterLogin='';
const NAV_MQ='(max-width:1040px)';
function navIsMobile(){return matchMedia(NAV_MQ).matches}
function navBurger(){return `<button type="button" class="nav-burger" id="navBurger" aria-label="Apri il menu" aria-expanded="false" aria-controls="navMenu" aria-haspopup="dialog"><span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span></button>`}
function navPanel(links){return `<div class="nav-panel" id="navMenu"><div class="nav-panel-bar"><span>Menu</span><button type="button" class="nav-close" id="navClose" aria-label="Chiudi il menu">Chiudi</button></div><div class="nav-links">${links}</div></div>`}
function setNavOpen(open,opts){
  const burger=document.getElementById('navBurger');
  const menu=document.getElementById('navMenu');
  const nav=document.querySelector('nav');
  if(!burger||!menu) return;
  if(!navIsMobile()) open=false;
  document.body.classList.toggle('nav-open',!!open);
  burger.setAttribute('aria-expanded',open?'true':'false');
  burger.setAttribute('aria-label',open?'Chiudi il menu':'Apri il menu');
  if(open){
    if(menu.parentElement!==document.body) document.body.appendChild(menu);
    menu.setAttribute('role','dialog');
    menu.setAttribute('aria-modal','true');
    menu.setAttribute('aria-label','Menu di navigazione');
    menu.setAttribute('aria-hidden','false');
    if(!(opts&&opts.silent)){const c=document.getElementById('navClose');if(c)c.focus()}
  }else{
    if(nav&&menu.parentElement!==nav) nav.appendChild(menu);
    menu.removeAttribute('role');
    menu.removeAttribute('aria-modal');
    menu.removeAttribute('aria-label');
    if(navIsMobile()) menu.setAttribute('aria-hidden','true');
    else menu.removeAttribute('aria-hidden');
  }
}
function bindNav(){
  const burger=document.getElementById('navBurger');
  const menu=document.getElementById('navMenu');
  const closeBtn=document.getElementById('navClose');
  if(!burger||!menu) return;
  setNavOpen(false);
  burger.onclick=()=>setNavOpen(!document.body.classList.contains('nav-open'));
  if(closeBtn) closeBtn.onclick=()=>{setNavOpen(false);burger.focus()};
  menu.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>setNavOpen(false)));
}
window.BaseNav={setOpen:setNavOpen,syncFor(el){const menu=document.getElementById('navMenu');setNavOpen(!!(el&&menu&&menu.contains(el)),{silent:true})}};
document.addEventListener('keydown',e=>{
  if(!document.body.classList.contains('nav-open')) return;
  if(e.key==='Escape'){
    if(window.BaseTour&&BaseTour.active) return;
    e.preventDefault();
    const burger=document.getElementById('navBurger');
    setNavOpen(false);
    if(burger) burger.focus();
    return;
  }
  if(e.key!=='Tab') return;
  const menu=document.getElementById('navMenu');
  if(!menu) return;
  const items=[...menu.querySelectorAll('a,button')];
  if(!items.length) return;
  const first=items[0],last=items[items.length-1];
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
});
matchMedia(NAV_MQ).addEventListener('change',e=>{if(!e.matches) setNavOpen(false)});
function render(){const gen=++paintGen;document.body.classList.remove('nav-open');document.body.classList.toggle('app-bg',!!ME);if(!ME){rulesState=null;if(window.OpsUI)OpsUI.closeGate();if(window.BaseTour)BaseTour.onLoggedOut();return LANDED?authView(pendingAuth):landing()}
 const items=[['home','Home',''],['prenota','Prenota','nav-prenota'],['mie','Le mie prenotazioni',''],['stampa','Stampa',''],['profilo','Il mio profilo','profile'],...(ME.role==='admin'?[['admin','Admin','']]:[])];
 const links=items.map(([k,l,t])=>`<a class="${view===k?'on':''}" data-v="${k}"${t?` data-tour="${t}"`:''}>${l}</a>`).join('')+'<a href="/regolamento">Regolamento</a><a id="openGuidaMenu" class="nav-menu-only">Guida</a><a id="out">Esci</a>';
 A.innerHTML=`<div class="appbg-photo" aria-hidden="true"><img src="/media/dashboard-bg.jpg" alt=""></div><div class="appshade"></div><nav class="glass"><div class="nav-brand"><b id="goHome">Base <span>Luna</span> <span class="nav-fullword">Coworking</span></b><a id="openGuida" class="nav-guida">Guida</a></div>${avatar()}${navBurger()}${navPanel(links)}</nav>${svcNote()}<main id="m"></main>`;
 A.querySelectorAll('[data-v]').forEach(a=>a.onclick=()=>{view=a.dataset.v;render()});$('#out').onclick=async()=>{try{await api('/api/logout',{method:'POST'})}catch{}ME=null;LANDED=false;view='home';document.body.classList.remove('app-bg','nav-open');render()};
 $('#goHome').onclick=()=>{view='home';render()};
 const openGuide=()=>{if(rulesState&&rulesState.accepted===false)return;if(window.BaseTour)BaseTour.open()};
 const guida=$('#openGuida');if(guida)guida.onclick=e=>{e.preventDefault();openGuide()};
 const guidaM=$('#openGuidaMenu');if(guidaM)guidaM.onclick=e=>{e.preventDefault();setNavOpen(false);openGuide()};
 bindNav();
 const job=({home:homeView,prenota:bookView,mie:mineView,admin:adminView,profilo:profileView,stampa:()=>window.PrintUI.member(),gestione:()=>window.PrintUI.admin(),regole:()=>window.OpsUI.rules(),presenze:()=>window.OpsUI.presence(),sicurezza:()=>window.OpsUI.safety()})[view]();
 Promise.resolve(job).then(()=>finishPaint(gen),()=>finishPaint(gen))}
async function finishPaint(gen){
 if(gen!==paintGen)return;
 if(!ME){if(window.BaseTour)BaseTour.afterPaint();return}
 if(!rulesState||rulesState.userId!==ME.id){
  try{const r=await api('/api/rules');if(gen!==paintGen)return;rulesState={userId:ME.id,version:r.version,accepted:!!r.accepted,cctv:!!r.cctv}}
  catch(e){if(gen!==paintGen)return;rulesState=e.status===503?{userId:ME.id,accepted:true,skipped:true}:{userId:ME.id,accepted:false,cctv:false}}
 }
 if(gen!==paintGen)return;
 if(rulesState.accepted===false){if(window.OpsUI)OpsUI.openGate(rulesState);if(window.BaseTour&&BaseTour.active)BaseTour.hide();return}
 if(window.OpsUI)OpsUI.closeGate();
 if(window.BaseTour&&!BaseTour.active&&!BaseTour.seen())BaseTour.arm=true;
 if(window.BaseTour)BaseTour.afterPaint();
}
function landing(){document.body.classList.remove('app-bg');const P=PLAN.pricing;const vid=SITE.heroVideo?`<video class="bgvid" autoplay muted loop playsinline poster="${SITE.heroImage||''}"><source src="${SITE.heroVideo}" type="video/mp4"></video><div class="bgvid-shade"></div>`:'';A.innerHTML=`<div class="land has-bgvid">
${vid}<div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div><div class="ring"></div><div class="pill3d"></div>
<nav class="glass rise"><b class="brand"><i class="dot"></i>Base <span>Luna</span></b>${navBurger()}${navPanel('<a href="#spazi">Spazi</a><a href="#prezzi">Prezzi</a><a href="/regolamento">Regolamento</a><a data-a="login">Accedi</a><a class="btn sm" data-a="reg">Registrati</a>')}</nav>
${svcNote()}<header class="hero2"><div class="htxt"><p class="kick rise" style="--d:.1s"><i></i>Damanhur Crea · Creative studio & coworking</p>
<h1 class="mega rise" style="--d:.2s">Crea<br><em>sulla</em> <span class="grad">Luna.</span></h1>
<p class="lead rise" style="--d:.35s">Scrivanie in uno studio creativo dove design, AI e idee condividono lo stesso tavolo. Scegli la postazione, prenota un giorno o un mese intero.</p>
<div class="cta rise" style="--d:.5s"><button class="btn lg" data-a="reg">Prenota la tua scrivania →</button><button class="btn ghost lg" data-a="login">Accedi</button></div>
<div class="stats rise" style="--d:.65s"><div><b>${PLAN.desks.length}</b><small>postazioni</small></div><div><b>€${P.giornata}</b><small>al giorno</small></div><div><b>€${P.mensile}</b><small>al mese</small></div></div></div>
<div class="hcard-wrap rise" style="--d:.4s"><div class="glass hcard hcard-photo" id="tilt"><img class="hcard-bg" src="/media/hcard-bg.jpg?v=4" alt="">${(()=>{const D=new Date((TODAY.date||today())+'T12:00:00');
const list=(TODAY.bookings||[]);
const desks=[...new Set(list.map(b=>b.deskId).filter(Boolean))];
const names=desks.length?desks.map(id=>`<li class="desk-only"><b>${id}</b></li>`).join(''):'<li class="empty">Nessuna prenotazione oggi</li>';
return `<div class="hc-live"><div class="hc-top"><small>Oggi in studio</small></div>
<ul class="hc-guests">${names}</ul>
<b class="hc-big">Scrivania A3</b><p>Vista finestra · Giornata intera</p>
<div class="hc-bar"><span style="width:${Math.min(100,Math.round(desks.length/6*100))}%"></span></div>
<div class="hc-row"><span>Occupazione</span><span>${desks.length}/6</span></div></div>`;})()}</div><div class="glass chip hc-date">${dateChipHtml(TODAY.date||today())}</div>${liveBadgeHtml()}<div class="glass chip c1">⚡ Wi-Fi 1 Gbit</div><div class="glass chip c-mid coffee">☕ Coffee break</div><div class="glass chip c3">🍳 Cucinino condiviso</div><div class="glass chip c4">🚻 Bagno condiviso</div></div></header>
<div class="marq"><div>Base Luna, Creative Design Studio · Damanhur Crea · Vidracco · Focus Community · Design · Coworking · Base Luna, Creative Design Studio · Damanhur Crea · Vidracco · Focus Community · Design · Coworking · </div></div>
<section id="prezzi" class="sec"><p class="kick reveal">Formule</p><h2 class="h2x reveal">Un giorno, o tutto il mese.</h2>
<div class="tiles"><div class="glass tile reveal"><small>Giornaliero</small><b>€${P.giornata}</b><span>Giornata intera · mezza giornata da €${P.mattina}</span><button class="btn ghost sm" data-a="reg">Prenota un giorno</button></div>
<div class="glass tile hot reveal"><span class="rec">Consigliato</span><small>Pacchetto mensile</small><b>€${P.mensile}</b><span>Tutti i giorni feriali, giornata intera, sempre la stessa scrivania</span><button class="btn sm" data-a="reg">Scegli il mensile</button></div>
<div class="glass tile bubble reveal"><span class="q">“Un posto dove le idee prendono quota.”</span><small>— Base Luna Studio</small></div></div></section>
<section id="spazi" class="sec"><p class="kick reveal">Spazi</p><h2 class="h2x reveal">Lo studio, in anteprima.</h2>
<div class="space-stage reveal"><div class="space-isl">${FloorPlan.islandHTML([{id:'A1',label:'A1'},{id:'A2',label:'A2'},{id:'A3',label:'A3'}],[{id:'B1',label:'B1'},{id:'B2',label:'B2'},{id:'B3',label:'B3'}],()=>'free',null)}</div>
  <div class="space-cap glass"><small>Anteprima glass</small><b>Isola 6 · 3 contro 3</b><span>Un unico banco doppio: tre baie, spine centrale, pannelli laterali — come nelle tue foto.</span></div>
</div><p class="kick reveal" style="margin-top:64px">Come funziona</p><h2 class="h2x reveal">Tre passi, zero attrito.</h2><div class="steps">
<div class="glass step reveal"><i>01</i><b>Scegli quando</b><span>Giorno, mattina, pomeriggio o pacchetto mensile.</span></div>
<div class="glass step reveal"><i>02</i><b>Scegli dove</b><span>Sulla piantina interattiva o nella disposizione giornaliera.</span></div>
<div class="glass step reveal"><i>03</i><b>Paga come vuoi</b><span>Bonifico, PayPal, contanti o Satispay.</span></div></div></section>
<section id="ispirazione" class="sec"><p class="kick reveal">Ispirazione</p><h2 class="h2x reveal">Uno spazio creativo per ispirarsi.</h2>
<div class="glass tile reveal inspire"><p class="inspire-lead">Tra Design, Coworking e Damanhur Crea a Vidracco, Base Luna è pensato come un luogo dove le idee respirano: luce, silenzio quando serve, e una community Focus che lavora fianco a fianco.</p>
<div class="inspire-grid"><div class="glass chip-inline">Coffee break</div><div class="glass chip-inline">Cucinino condiviso</div><div class="glass chip-inline">Bagno condiviso</div><div class="glass chip-inline">Wi-Fi 1 Gbit</div></div>
<button class="btn sm" data-a="reg" style="align-self:flex-start;margin-top:18px">Vieni in studio →</button></div></section>
<footer class="foot"><b>Base <span>Luna</span> Studio</b><small>Torino · <a href="/regolamento">Regolamento</a> · baselunastudio.it</small></footer></div>`;
 A.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{LANDED=true;authView(b.dataset.a)});
 bindNav();
 const L=A.querySelector('.land'),T=A.querySelector('#tilt'),RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15});L.querySelectorAll('.reveal').forEach((r,i)=>{r.style.setProperty('--d',(i%3)*.12+'s');io.observe(r)});
 if(!RM)L.onmousemove=e=>{const x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;L.querySelectorAll('.orb,.ring,.pill3d').forEach((s,i)=>s.style.translate=`${x*(i+1)*-22}px ${y*(i+1)*-22}px`);if(T)T.style.transform=`perspective(1000px) rotateY(${x*14}deg) rotateX(${-y*14}deg)`;L.style.setProperty('--mx',e.clientX+'px');L.style.setProperty('--my',e.clientY+'px')};startLiveClock(A)}
function authView(t){pendingAuth=t==='reg'?'reg':'login';document.body.classList.add('app-bg');A.innerHTML=`${SITE.heroVideo?`<video class="appvid" autoplay muted loop playsinline><source src="${SITE.heroVideo}" type="video/mp4"></video>`:''}<div class="appshade"></div><div class="glass auth rise"><a id="back" class="sub" style="cursor:pointer">← Home</a><div class="logo">Base <span>Luna</span></div><p class="sub">Coworking · Torino</p>${svcNote()}<div class="seg"><button class="${t==='login'?'on':''}" id="tl">Accedi</button><button class="${t==='reg'?'on':''}" id="tr">Registrati</button></div>
 <form id="f">${t==='reg'?'<label>Nome e cognome</label><input name="name" required>':''}<label>Email</label><input name="email" type="email" required><label>Password</label><input name="password" type="password" required minlength="6">${t==='reg'?`<label class="checkline"><input type="checkbox" name="rules" required> <span>Ho letto l'<a href="/regolamento#privacy" target="_blank" rel="noopener">Informativa privacy</a> e il <a href="/regolamento#regolamento" target="_blank" rel="noopener">Regolamento</a></span></label><label class="checkline"><input type="checkbox" name="promo"> <span>Comunicazioni promozionali</span></label><label class="checkline"><input type="checkbox" name="photo"> <span>Uso della foto profilo visibile agli altri membri</span></label>`:''}<div class="err" id="e"></div><button class="btn" style="width:100%">${t==='login'?'Accedi':'Crea account'}</button></form></div>`;
 $('#back').onclick=()=>{LANDED=false;render()};$('#tl').onclick=()=>authView('login');$('#tr').onclick=()=>authView('reg');
 $('#f').onsubmit=async e=>{e.preventDefault();try{ME=await api(t==='login'?'/api/login':'/api/register',{method:'POST',body:Object.fromEntries(new FormData(e.target))});view=vistaAfterLogin==='prenota'?'prenota':(vistaAfterLogin==='admin'&&ME.role==='admin'?'admin':'home');vistaAfterLogin='';render()}catch(x){$('#e').textContent=x.message}}}
const range=()=>S.mode==='mensile'?[S.month+'-01',S.month+'-31']:[S.date,S.date];
const clash=(a,b)=>a==='giornata'||b==='giornata'||a===b;
function state(id){const o=S.occ.filter(b=>b.deskId===id&&(S.mode==='mensile'||clash(b.slot,S.slot)));if(S.desk===id)return'sel';if(o.some(b=>b.mine))return'mine busy';return o.length?'busy':'free'}
async function loadOcc(){const[f,t]=range();S.occ=await api(`/api/availability?from=${f}&to=${t}`)}

async function homeView(){
  const gen=paintGen;
  try{TODAY=await api('/api/today')}catch{TODAY={date:today(),bookings:[]}}
  let mineAll=[]; try{mineAll=await api('/api/bookings/mine')}catch{mineAll=[]}
  const list=TODAY.bookings||[];
  const mine=list.filter(b=>b.mine);
  const others=list.filter(b=>!b.mine);
  const first=ME.name.split(' ')[0];
  const myDesk=mine[0]?mine[0].deskId:null;
  const otherNames=[...new Set(others.map(b=>b.name).filter(Boolean))];
  const deskLine=myDesk
    ? `<b class="hc-big">La tua scrivania è la <span class="hc-num">${esc(myDesk)}</span></b><p>${esc(first)} · ${SLOT[mine[0].slot]||mine[0].slot} · in studio oggi</p>`
    : `<b class="hc-big">Nessuna scrivania per oggi</b><p>${esc(first)}, prenota una postazione e torna qui.</p>`;
  const who=otherNames.length
    ? `<div class="hc-who"><small>Oggi in ufficio</small><ul class="hc-guests">${otherNames.map(n=>`<li><b>${esc(n)}</b></li>`).join('')}</ul></div>`
    : (myDesk
      ? `<div class="hc-who"><small>Oggi in ufficio</small><ul class="hc-guests"><li class="empty">Per ora sei solo tu in studio</li></ul></div>`
      : `<div class="hc-who"><small>Oggi in ufficio</small><ul class="hc-guests"><li class="empty">Nessuna prenotazione oggi</li></ul></div>`);
  const occ=new Set(list.map(b=>b.deskId)).size;
  const ym=(TODAY.date||today()).slice(0,7);
  const monthRows=mineAll.filter(b=>b.date&&b.date.startsWith(ym)&&b.status!=='annullata');
  const made=monthRows.length;
  const conf=monthRows.filter(b=>b.status==='confermata').length;
  const pending=monthRows.filter(b=>b.status!=='confermata').length;
  const paid=monthRows.filter(b=>b.status==='confermata').length;
  const unpaid=pending;
  const upcoming=mineAll.filter(b=>b.status!=='annullata'&&b.date>=(TODAY.date||today())).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8);
  const mineList=upcoming.length
    ? `<ul class="home-book-list">${upcoming.map(b=>`<li><b>${esc(b.date)}</b> · scrivania <b>${esc(b.deskId)}</b> · ${esc(SLOT[b.slot]||b.slot)} · <span class="pill ${b.status!=='confermata'?'off':''}">${esc(b.status)}</span></li>`).join('')}</ul>`
    : `<p class="empty">Nessuna prenotazione in arrivo. <button class="btn sm" id="phBook2">Prenota</button></p>`;
  const deskBox=myDesk
    ? `<div class="home-desk-big"><span>Qual è la tua scrivania</span><strong>${esc(myDesk)}</strong><p>Oggi · ${esc(SLOT[mine[0].slot]||mine[0].slot)}</p></div>`
    : `<div class="home-desk-big"><span>Qual è la tua scrivania</span><strong>—</strong><p>Nessuna postazione per oggi</p></div>`;
  if(gen!==paintGen||view!=='home')return;
  $('#m').innerHTML=`<div class="phome">
<header class="hero2 phome-hero">
  <div class="htxt" data-tour="hero">
    <p class="kick rise" style="--d:.1s"><i></i>Il tuo spazio · Base Luna</p>
    <h1 class="mega rise" style="--d:.2s">Crea<br><em>sulla</em> <span class="grad">Luna.</span></h1>
    <p class="lead rise" style="--d:.35s">Ciao ${esc(first)}. Ecco chi c’è in studio oggi e la tua postazione.</p>
    <div class="cta rise" style="--d:.5s">
      <button class="btn lg" id="phBook">${myDesk?'Gestisci prenotazioni':'Prenota la tua scrivania →'}</button>
      <button class="btn ghost lg" id="phProf">Il mio profilo</button>
    </div>
  </div>
  <div class="hcard-wrap rise" style="--d:.4s" data-tour="today">
    <div class="glass hcard hcard-photo" id="tilt">
      <img class="hcard-bg" src="/media/hcard-bg.jpg?v=4" alt="">
      <div class="hc-live">
        <div class="hc-top"><small>Oggi in studio</small></div>
        ${who}
        ${deskLine}
        <div class="hc-bar"><span style="width:${Math.min(100,Math.round(occ/6*100))}%"></span></div>
        <div class="hc-row"><span>Occupazione</span><span>${occ}/6</span></div>
      </div>
    </div>
    <div class="glass chip hc-date">${dateChipHtml(TODAY.date||today())}</div>
    ${liveBadgeHtml()}
    <div class="glass chip c1 ph-amen">⚡ Wi-Fi 1 Gbit</div>
    <div class="glass chip c-mid coffee ph-amen">☕ Coffee break</div>
  </div>
</header>
<section class="glass card presence-home" id="presence-home"><p class="sub">Presenza…</p></section>
<section class="home-panels rise" style="--d:.55s">
  <div class="glass card home-panel" data-tour="bookings">
    <h2>Le mie prenotazioni</h2>
    <p class="sub">Prossime date prenotate</p>
    ${mineList}
    <button class="btn ghost sm" id="phAllMine">Vedi tutte</button>
  </div>
  <div class="glass card home-panel" data-tour="desk">
    <h2>Qual è la tua scrivania</h2>
    ${deskBox}
  </div>
  <div class="glass card home-panel" data-tour="month">
    <h2>Riepilogo ${esc(ym)}</h2>
    <div class="home-stats">
      <div><b>${made}</b><span>prenotazioni del mese</span></div>
      <div><b>${conf}</b><span>confermate / pagate</span></div>
      <div><b>${unpaid}</b><span>da saldare</span></div>
    </div>
    <p class="sub">Dati dalle tue prenotazioni di questo mese.</p>
  </div>
</section>
</div>`;
  $('#phBook').onclick=()=>{view=myDesk?'mie':'prenota';render()};
  $('#phProf').onclick=()=>{view='profilo';render()};
  const all=$('#phAllMine'); if(all) all.onclick=()=>{view='mie';render()};
  const b2=$('#phBook2'); if(b2) b2.onclick=()=>{view='prenota';render()};
  const T=$('#tilt'), wrap=$('.phome');
  if(T&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    wrap.onmousemove=e=>{const x=e.clientX/innerWidth-.5,y=e.clientY/innerHeight-.5;T.style.transform=`perspective(1000px) rotateY(${x*14}deg) rotateX(${-y*14}deg)`};
  }
  startLiveClock(A);
  if(window.OpsUI)OpsUI.fillPresence(()=>gen===paintGen&&view==='home');
}
async function bookView(){const gen=paintGen;let bookErr='';try{await loadOcc()}catch(e){bookErr=e.message||'Errore'}try{const site=await api('/api/site');window.__payLinks={paypal:site.paypalPaymentUrl||'https://www.paypal.biz/baselunastudio',satispay:site.satispayPaymentUrl||''}}catch{window.__payLinks={paypal:'https://www.paypal.biz/baselunastudio',satispay:''}};if(gen!==paintGen||view!=='prenota')return;const P=PLAN.pricing,price=S.mode==='mensile'?P.mensile:P[S.slot];
 $('#m').innerHTML=`${welcome()}<h1>Prenota la tua postazione</h1><p class="sub">Scegli quando, dove e come pagare.</p>
 <div class="glass card" data-tour="when"><h2>1 · Quando</h2><div class="prod" id="mode"><button data-k="giornaliero" class="${S.mode==='giornaliero'?'on':''}"><small>Giorno / giornata</small><b>Ingresso giornaliero</b><span>Mattina, pomeriggio o giornata intera</span><em>da €${P.mattina}</em></button><button data-k="mensile" class="${S.mode==='mensile'?'on':''}"><small>Consigliato</small><b>Pacchetto mensile</b><span>Tutti i giorni feriali del mese, giornata intera, stessa scrivania</span><em>€${P.mensile}/mese</em></button></div>
 <div class="row">${S.mode==='mensile'?`<div><label>Mese (tutti i giorni feriali, giornata intera)</label><input type="month" id="mo" value="${S.month}" min="${today().slice(0,7)}"></div>`:`<div><label>Data</label><input type="date" id="dt" value="${S.date}" min="${today()}"></div><div><label>Fascia oraria</label><select id="sl">${Object.entries(SLOT).map(([k,l])=>`<option value="${k}" ${S.slot===k?'selected':''}>${l} · €${P[k]}</option>`).join('')}</select></div>`}</div>${S.mode==='mensile'?calendar():''}</div>
 <div class="glass card" data-tour="island"><h2>2 · Scrivanie</h2><div class="seg" id="show"><button data-k="piantina" class="${S.show==='piantina'?'on':''}">Piantina</button><button data-k="elenco" class="${S.show==='elenco'?'on':''}">Disposizione giornaliera</button></div>
 <div class="legend"><span><i style="background:#22c55e"></i>Libera</span><span><i style="background:#9ca3af"></i>Occupata</span><span><i style="background:#FF5B00"></i>Selezionata</span></div><div id="dk"></div></div>
 <div class="glass card" data-tour="pay"><h2>3 · Metodo di pagamento</h2><div class="pay">${Object.entries(PAY).map(([k,l])=>`<button data-k="${k}" class="${S.pay===k?'on':''}">${l}</button>`).join('')}</div></div>
 <div class="glass card sum"><div><div class="sub" style="margin:0">${S.desk?'Scrivania '+S.desk:'Nessuna scrivania'} · ${S.mode==='mensile'?'Mese '+S.month:S.date+' · '+SLOT[S.slot]}${S.pay?' · '+PAY[S.pay]:''}</div><div class="price">€${price}</div><div class="err" id="e">${esc(bookErr)}</div></div><button class="btn" id="go" ${S.desk&&S.pay?'':'disabled'}>${S.pay==='satispay'||S.pay==='paypal'?'Prenota e paga':'Prenota'}</button></div>`;
 const dk=$('#dk');
 const syncSum=()=>{const P=PLAN.pricing,price=S.mode==='mensile'?P.mensile:P[S.slot];const sub=$('.sum .sub'),pr=$('.sum .price'),go=$('#go');if(sub)sub.textContent=(S.desk?'Scrivania '+S.desk:'Nessuna scrivania')+' · '+(S.mode==='mensile'?'Mese '+S.month:S.date+' · '+SLOT[S.slot])+(S.pay?' · '+PAY[S.pay]:'');if(pr)pr.textContent='€'+price;if(go){go.disabled=!(S.desk&&S.pay);go.textContent=(S.pay==='satispay'||S.pay==='paypal')?'Prenota e paga':'Prenota'}};
 const paintDesks=()=>{if(!dk)return;if(S.show==='piantina'){FloorPlan.render(dk,PLAN,state,pick)}else{dk.innerHTML=`<div class="desks">${PLAN.desks.map(d=>{const s=state(d.id);return`<button type="button" class="desk ${s}" data-id="${d.id}"><b>${d.label}</b><small>${(PLAN.zones.find(z=>z.id===d.zone)||{}).label||''} · ${s==='sel'?'Selezionata':s.includes('busy')?'Occupata':'Libera'}</small></button>`}).join('')}</div>`;dk.querySelectorAll('.desk').forEach(b=>b.onclick=()=>pick(b.dataset.id))}};
 const pick=id=>{if(!id||state(id).includes('busy'))return;S.desk=S.desk===id?null:id;paintDesks();syncSum()};
 paintDesks()
 const ch=()=>{S.desk=null;bookView()};
 $('#mode').onclick=e=>{const b=e.target.closest('[data-k]');if(b){S.mode=b.dataset.k;ch()}};$('#show').onclick=e=>{if(e.target.dataset.k){S.show=e.target.dataset.k;bookView()}};
 $('.pay').onclick=e=>{const k=e.target.dataset.k;if(!k)return;S.pay=k;const desk=S.desk||'—',when=S.mode==='mensile'?('mese '+S.month):(S.date+' · '+(SLOT[S.slot]||S.slot));const openMail=(sub,body)=>{window.open('mailto:baselunastudio@proton.me?subject='+encodeURIComponent(sub)+'&body='+encodeURIComponent(body),'_blank')};if(k==='contanti'){openMail('Prenotazione coworking — pagamento in contanti','Ciao Base Luna,\n\nvorrei prenotare pagando in contanti.\n\nScrivania: '+desk+'\nData/periodo: '+when+'\n\nGrazie')}else if(k==='bonifico'){openMail('Prenotazione coworking — bonifico','Ciao Base Luna,\n\nvorrei i dati IBAN per pagare con bonifico.\n\nScrivania: '+desk+'\nData/periodo: '+when+'\n\nGrazie')}else if(k==='paypal'){window.open((window.__payLinks&&window.__payLinks.paypal)||'https://www.paypal.biz/baselunastudio','_blank','noopener,noreferrer')}else if(k==='satispay'){const u=(window.__payLinks&&window.__payLinks.satispay)||'';if(u)window.open(u,'_blank','noopener,noreferrer');else openMail('Prenotazione coworking — Satispay','Ciao Base Luna,\n\nvorrei pagare con Satispay.\n\nScrivania: '+desk+'\nData/periodo: '+when+'\n\nGrazie')}bookView()};
 if($('#dt'))$('#dt').onchange=e=>{S.date=e.target.value;ch()};if($('#sl'))$('#sl').onchange=e=>{S.slot=e.target.value;ch()};if($('#mo'))$('#mo').onchange=e=>{S.month=e.target.value;ch()};
 $('#go').onclick=async()=>{try{const r=await api('/api/bookings',{method:'POST',body:{deskId:S.desk,mode:S.mode,date:S.date,month:S.month,slot:S.slot,payment:S.pay}});if(r.payUrl){window.open(r.payUrl,'_blank','noopener,noreferrer')}$('#m').innerHTML=`<div class="glass card" style="text-align:center;padding:60px"><h1>Prenotazione registrata</h1><p class="sub">Scrivania ${S.desk} · ${r.days} giorn${r.days>1?'i':'o'} · €${r.amount} · ${PAY[S.pay]}</p><p>Stato: <span class="pill off">da saldare</span> — ${S.pay==='contanti'?'lo studio è stato avvisato: paghi in contanti all\'arrivo.':S.pay==='bonifico'?'ti invieremo l\'IBAN per il bonifico.':'pagamento da completare.'} Diventa <b>confermata</b> appena il pagamento è registrato.</p><button class="btn" id="mm">Le mie prenotazioni</button></div>`;S.desk=null;$('#mm').onclick=()=>{view='mie';render()}}catch(x){if(x.code==='RULES_NOT_ACCEPTED'){rulesState=null;if(window.OpsUI)OpsUI.openGate({});return}$('#e').textContent=x.message}}}
function calendar(){const[y,m]=S.month.split('-').map(Number),n=new Date(y,m,0).getDate(),off=(new Date(y,m-1,1).getDay()+6)%7;let h='LMMGVSD'.split('').map(c=>`<div class="h">${c}</div>`).join('')+'<div style="background:none"></div>'.repeat(off);
 for(let d=1;d<=n;d++){const ds=`${S.month}-${String(d).padStart(2,'0')}`,we=[0,6].includes(new Date(y,m-1,d).getDay()),c=S.occ.filter(b=>b.date===ds).length;h+=`<div class="${we?'we':c>=PLAN.desks.length?'full':''}">${d}<br><small style="color:var(--g)">${we?'–':(PLAN.desks.length-new Set(S.occ.filter(b=>b.date===ds).map(b=>b.deskId)).size)+' lib.'}</small></div>`}
 return`<label>Disponibilità del mese</label><div class="cal">${h}</div>`}
async function mineView(){let b;try{b=await api('/api/bookings/mine')}catch(e){$('#m').innerHTML=`<h1>Le mie prenotazioni</h1><p class="err">${esc(e.message||'Errore')}</p>`;return}$('#m').innerHTML=`<h1>Le mie prenotazioni</h1><p class="sub">${b.filter(x=>x.status==='confermata').length} attive</p><div class="glass card"><div class="table-scroll"><table><tr><th>Data</th><th>Scrivania</th><th>Fascia</th><th>Tipo</th><th>Pagamento</th><th>Stato</th><th></th></tr>${b.map(x=>`<tr><td>${x.date}</td><td>${x.deskId}</td><td>${SLOT[x.slot]}</td><td>${x.mode}</td><td>${PAY[x.payment]||x.payment}</td><td><span class="pill ${x.status!=='confermata'?'off':''}">${x.status}</span></td><td>${x.status!=='annullata'?`${x.status==='in attesa di pagamento'?`<a class="btn sm" href="/pay/${x.payment}?g=${x.group}" target="_blank" rel="noopener">Paga</a> `:''}<button class="btn sm ghost" data-id="${x.id}">Annulla</button>`:''}</td></tr>`).join('')||'<tr><td colspan=7>Nessuna prenotazione</td></tr>'}</table></div></div>`;
 $('#m').querySelectorAll('[data-id]').forEach(e=>e.onclick=async()=>{await api('/api/bookings/'+e.dataset.id,{method:'DELETE'});mineView()})}
function seenLabel(iso){
  if(!iso) return 'agente mai visto';
  const t=new Date(iso).getTime();
  if(!Number.isFinite(t)) return 'agente mai visto';
  const sec=Math.round((Date.now()-t)/1000);
  if(sec<90&&sec>-30) return 'visto ora';
  if(sec<3600) return 'visto '+Math.max(1,Math.round(sec/60))+' min fa';
  if(sec<86400) return 'visto '+Math.round(sec/3600)+' h fa';
  try{return 'visto il '+new Date(iso).toLocaleString('it-IT',{timeZone:'Europe/Rome',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}
  catch{return 'visto'}
}
function renderPrintBlock(printRes){
  const go='<button type="button" class="btn" id="go-print-admin">Apri Gestione stampe</button>';
  if(!printRes.ok){
    return `<section class="glass card adm-block adm-print adm-span"><div class="adm-block-h"><div><p class="adm-kicker">Stampanti di rete</p><h2>Gestione stampe</h2><p class="sub">Il riepilogo non è disponibile in questo momento.</p><p class="err">${esc(printRes.error)}</p></div>${go}</div></section>`;
  }
  const data=printRes.data||{};
  const stats=data.stats||{};
  const printers=data.printers||[];
  const agents=printers.filter(p=>p.connectionType!=='cloud');
  const online=agents.filter(p=>p.online).length;
  const cloudN=printers.length-agents.length;
  const actOf=id=>(stats.byPrinter||[]).find(p=>p.printerId===id)||{pending:0,jobsToday:0,pagesToday:0,jobsMonth:0,pagesMonth:0};
  const cards=printers.length?printers.map(p=>{
    const a=actOf(p.id);
    const cloud=p.connectionType==='cloud';
    const state=cloud?'<span class="pill warn">via email</span>':`<span class="pill ${p.online?'':'bad'}">${p.online?'in linea':'offline'}</span>`;
    const who=cloud?`${esc(p.cloudLabel||'cloud')} · ${esc(p.cloudEmail||'email da definire')}`:`${p.agentId?esc(p.agentId):'nessun agente'} · ${esc(seenLabel(p.lastHeartbeat))}`;
    return `<li class="adm-printer"><div class="adm-printer-id"><b>${esc(p.name)}</b><span>${p.location?esc(p.location):'senza posizione'}</span></div><div class="adm-pills"><span class="pill ${p.enabled?'':'off'}">${p.enabled?'abilitata':'disabilitata'}</span>${state}<span class="adm-seen">${who}</span></div><div class="adm-printer-stats"><div><small>Oggi</small><b>${a.jobsToday} lavori · ${a.pagesToday} pagine</b></div><div><small>Questo mese</small><b>${a.jobsMonth} lavori · ${a.pagesMonth} pagine</b></div><div><small>In coda</small><b>${a.pending}</b></div></div></li>`;
  }).join(''):'<li class="adm-printer adm-printer-empty"><div><b>Nessuna stampante configurata</b><span>Aggiungila da Gestione stampe: nome, posto e agente.</span></div></li>';
  const todayJobs=(stats.today&&stats.today.jobs)||0;
  const todayPages=(stats.today&&stats.today.pages)||0;
  const monthJobs=(stats.month&&stats.month.jobs)||0;
  const monthPages=(stats.month&&stats.month.pages)||0;
  const pending=stats.pending||0;
  const lineBits=[printers.length+' stampant'+(printers.length===1?'e':'i'), online+' in linea'];
  if(cloudN) lineBits.push(cloudN+' via email');
  lineBits.push(pending+' lavor'+(pending===1?'o':'i')+' in coda');
  return `<section class="glass card adm-block adm-print adm-span"><div class="adm-block-h"><div><p class="adm-kicker">Stampanti di rete</p><h2>Gestione stampe</h2><p class="sub">${lineBits.join(' · ')}</p></div>${go}</div><div class="adm-kpis"><div><small>Oggi</small><b>${todayJobs} lavori</b><span>${todayPages} pagine</span></div><div><small>Questo mese</small><b>${monthJobs} lavori</b><span>${monthPages} pagine</span></div><div><small>In coda</small><b>${pending}</b><span>da chiudere</span></div><div><small>In linea</small><b>${online}/${agents.length}</b><span>${cloudN?cloudN+' via email':'agenti collegati'}</span></div></div><ul class="adm-printers">${cards}</ul></section>`;
}
async function adminView(){
 const gen=paintGen;
 const printP=api('/api/admin/print/overview').then(data=>({ok:true,data})).catch(err=>({ok:false,error:(err&&err.message)||'Errore'}));
 const safetyP=api('/api/admin/safety').then(data=>({ok:true,data})).catch(err=>({ok:false,error:(err&&err.message)||'Errore'}));
 const[u,b,pp,pr,printRes,safetyRes]=await Promise.all([api('/api/admin/users'),api('/api/admin/bookings'),api('/api/admin/payments'),api('/api/admin/pricing'),printP,safetyP]);
 if(gen!==paintGen||view!=='admin')return;
 const active=b.filter(x=>x.status!=='annullata');
 const byMonth={};
 active.forEach(x=>{const mo=(x.date||'').slice(0,7)||'????-??';(byMonth[mo]=byMonth[mo]||[]).push(x)});
 const months=Object.keys(byMonth).sort((a,c)=>c.localeCompare(a));
 const monthHtml=months.map(mo=>{
  const rows=byMonth[mo].slice().sort((a,c)=>c.date.localeCompare(a.date)||a.deskId.localeCompare(c.deskId));
  const byDay={};rows.forEach(x=>{(byDay[x.date]=byDay[x.date]||[]).push(x)});
  const days=Object.keys(byDay).sort((a,c)=>c.localeCompare(a));
  const dayBlocks=days.map(day=>{
   const list=byDay[day];
   return `<div class="adm-day"><div class="adm-day-h"><b>${esc(day)}</b><span class="sub">${list.length} prenotaz.</span><button class="btn sm ghost danger" data-cancel-day="${esc(day)}">Annulla tutta la giornata</button></div>
   <div class="table-scroll"><table><tr><th>Utente</th><th>Scrivania</th><th>Fascia</th><th>Tipo</th><th>Pagamento</th><th>Stato</th><th></th></tr>
   ${list.map(x=>`<tr><td>${esc(x.user)}</td><td>${esc(x.deskId)}</td><td>${esc(SLOT[x.slot]||x.slot)}</td><td>${esc(x.mode)}</td><td>${esc(PAY[x.payment]||x.payment)}</td><td><span class="pill ${x.status!=='confermata'?'off':''}">${esc(x.status)}</span></td><td><button class="btn sm ghost" data-b="${x.id}">Annulla</button></td></tr>`).join('')}
   </table></div></div>`;
  }).join('');
  return `<div class="adm-month glass card"><div class="adm-month-h"><h3>${esc(mo)}</h3><span class="sub">${rows.length} prenotaz.</span><button class="btn sm ghost danger" data-cancel-month="${esc(mo)}">Annulla tutto il mese</button></div>${dayBlocks||'<p class="sub">Nessuna</p>'}</div>`;
 }).join('')||'<div class="glass card"><p class="sub">Nessuna prenotazione attiva</p></div>';
 const todayIso=today();
 const todayRows=active.filter(x=>x.date===todayIso).slice().sort((a,c)=>String(a.deskId).localeCompare(String(c.deskId))||String(a.user||'').localeCompare(String(c.user||'')));
 const confirmed=active.filter(x=>x.status==='confermata').length;
 const activeUsers=u.filter(x=>x.active).length;
 const todayList=todayRows.map(x=>`<li><b>${esc(x.deskId)}</b><span>${esc(x.user||'')} · ${esc(SLOT[x.slot]||x.slot)}</span><span class="pill ${x.status!=='confermata'?'off':''}">${esc(x.status)}</span></li>`).join('')||'<li class="adm-empty">Nessuna prenotazione oggi.</li>';
 const payRows=pp.map(p=>`<tr><td>${esc(p.user)}</td><td>${esc(p.deskId)}</td><td>${esc(p.dates[0])}${p.days>1?' → '+esc(p.dates[1]):''}</td><td>${p.method==='contanti'?'<b>Contanti da riscuotere</b>':esc(PAY[p.method]||p.method)}</td><td>€${p.amount}</td><td>${esc(p.status)}</td><td><button class="btn sm" data-p="${esc(p.group)}">Pagato ✓</button></td></tr>`).join('')||'<tr><td colspan="7">Nessuno</td></tr>';
 const banner=safetyRes.ok&&window.OpsUI?OpsUI.bannerHtml(safetyRes.data.banner):'';
 $('#m').innerHTML=`<h1>Admin</h1><p class="sub">${u.length} account · ${confirmed} confermate · ${active.length} attive</p>
 ${banner}
 <div class="adm-grid">
 <section class="glass card adm-block"><p class="adm-kicker">Testi e accettazioni</p><h2>Regolamento</h2><p class="sub">Bozza, pubblicazione, videosorveglianza e registro delle accettazioni.</p><button type="button" class="btn" id="go-rules">Apri Regolamento</button></section>
 <section class="glass card adm-block"><p class="adm-kicker">Evacuazione</p><h2>Presenze</h2><p class="sub">Chi è dentro ora, storico e ingresso senza prenotazione.</p><button type="button" class="btn" id="go-presence">Apri Presenze</button></section>
 <section class="glass card adm-block"><p class="adm-kicker">Adempimenti</p><h2>Sicurezza</h2><p class="sub">Controlli, scadenzario e checklist. Il promemoria email, se il mittente è configurato, parte alla prima richiesta admin del giorno.</p><button type="button" class="btn js-go-safety">Apri Sicurezza</button></section>
 ${renderPrintBlock(printRes)}
 <section class="glass card adm-block"><h2>Pacchetti</h2><p class="sub">Prezzi usati in home e in Prenota.</p>
  <div class="adm-packs">
   <label class="adm-pack"><span>Mattina <small>9–13</small></span><span class="adm-euro">€<input type="number" min="0" step="0.01" id="pr-mattina" value="${pr.mattina??''}"></span></label>
   <label class="adm-pack"><span>Pomeriggio <small>14–19</small></span><span class="adm-euro">€<input type="number" min="0" step="0.01" id="pr-pomeriggio" value="${pr.pomeriggio??''}"></span></label>
   <label class="adm-pack"><span>Giorno intero</span><span class="adm-euro">€<input type="number" min="0" step="0.01" id="pr-giornata" value="${pr.giornata??''}"></span></label>
   <label class="adm-pack"><span>Mensile</span><span class="adm-euro">€<input type="number" min="0" step="0.01" id="pr-mensile" value="${pr.mensile??''}"></span></label>
  </div>
  <button class="btn" id="pr-save">Salva prezzi</button> <span id="pr-msg" class="sub"></span>
 </section>
 <section class="glass card adm-block adm-pay"><h2>Pagamenti da registrare</h2><p class="sub">Contanti da riscuotere, bonifici, Satispay e PayPal in attesa. La prenotazione è confermata solo dopo «Pagato».</p><div class="table-scroll"><table><tr><th>Utente</th><th>Scrivania</th><th>Periodo</th><th>Metodo</th><th>Importo</th><th>Stato</th><th></th></tr>${payRows}</table></div></section>
 <section class="glass card adm-block"><h2>Oggi in studio</h2><p class="sub">${esc(todayIso)} · ${todayRows.length} prenotazion${todayRows.length===1?'e':'i'}</p><ul class="adm-today">${todayList}</ul></section>
 <section class="glass card adm-block"><h2>Situazione</h2><ul class="adm-facts"><li><b>${u.length}</b><span>account, ${activeUsers} attivi</span></li><li><b>${confirmed}</b><span>prenotazioni confermate</span></li><li><b>${active.length}</b><span>prenotazioni attive</span></li><li><b>${pp.length}</b><span>pagamenti da registrare</span></li></ul></section>
 <section class="glass card adm-block adm-span"><h2>Account</h2><div class="table-scroll"><table><tr><th>Nome</th><th>Email</th><th>Ruolo</th><th>Prenot.</th><th>Stato</th><th></th></tr>${u.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.email)}</td><td>${esc(x.role)}</td><td>${x.bookings}</td><td><span class="pill ${x.active?'':'off'}">${x.active?'attivo':'disattivato'}</span></td><td>${x.id!==ME.id?`<button class="btn sm ghost" data-u="${x.id}" data-a="${x.active?0:1}">${x.active?'Disattiva':'Riattiva'}</button> <button class="btn sm ghost" data-r="${x.id}" data-role="${x.role==='admin'?'user':'admin'}">${x.role==='admin'?'Rendi utente':'Rendi admin'}</button> <button class="btn sm ghost danger" data-del="${x.id}">Elimina account</button>`:'(tu)'}</td></tr>`).join('')}</table></div></section>
 <section class="adm-span adm-bookings"><h2 class="adm-sec">Prenotazioni</h2><p class="sub">Per mese e per giorno. Da qui annulli una prenotazione, una giornata o un mese intero.</p>${monthHtml}</section>
 </div>`;
 const m=$('#m');
 const goPrint=$('#go-print-admin');if(goPrint)goPrint.onclick=()=>{view='gestione';render()};
 const goRules=$('#go-rules');if(goRules)goRules.onclick=()=>{view='regole';render()};
 const goPresence=$('#go-presence');if(goPresence)goPresence.onclick=()=>{view='presenze';render()};
 document.querySelectorAll('.js-go-safety').forEach(el=>el.onclick=()=>{view='sicurezza';render()});
 m.querySelectorAll('[data-p]').forEach(e=>e.onclick=async()=>{await api('/api/admin/pay/'+e.dataset.p+'/paid',{method:'POST'});adminView()});
 m.querySelectorAll('[data-u]').forEach(e=>e.onclick=async()=>{await api('/api/admin/users/'+e.dataset.u,{method:'PATCH',body:{active:e.dataset.a==='1'}});adminView()});
 m.querySelectorAll('[data-r]').forEach(e=>e.onclick=async()=>{await api('/api/admin/users/'+e.dataset.r,{method:'PATCH',body:{role:e.dataset.role}});adminView()});
 m.querySelectorAll('[data-b]').forEach(e=>e.onclick=async()=>{await api('/api/bookings/'+e.dataset.b,{method:'DELETE'});adminView()});
 m.querySelectorAll('[data-del]').forEach(e=>e.onclick=async()=>{if(!confirm('Eliminare definitivamente questo account?'))return;await api('/api/admin/users/'+e.dataset.del,{method:'DELETE'});adminView()});
 m.querySelectorAll('[data-cancel-day]').forEach(e=>e.onclick=async()=>{if(!confirm('Annullare TUTTE le prenotazioni del '+e.dataset.cancelDay+'?'))return;await api('/api/admin/bookings/cancel-day',{method:'POST',body:{date:e.dataset.cancelDay}});adminView()});
 m.querySelectorAll('[data-cancel-month]').forEach(e=>e.onclick=async()=>{if(!confirm('Annullare TUTTE le prenotazioni di '+e.dataset.cancelMonth+'?'))return;await api('/api/admin/bookings/cancel-month',{method:'POST',body:{month:e.dataset.cancelMonth}});adminView()});
 const save=$('#pr-save'),msg=$('#pr-msg');
 if(save)save.onclick=async()=>{msg.textContent='Salvo…';try{const body={mattina:+$('#pr-mattina').value,pomeriggio:+$('#pr-pomeriggio').value,giornata:+$('#pr-giornata').value,mensile:+$('#pr-mensile').value};const out=await api('/api/admin/pricing',{method:'PATCH',body});PLAN=await api('/api/floorplan');PLAN.pricing=out;msg.textContent='Prezzi aggiornati';}catch(err){msg.textContent=err.message||'Errore'}};
}
const esc=t=>String(t||'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function svcNote(){if(!serviceMsg)return '';return `<div class="glass svc-down" role="status"><p class="err">${esc(serviceMsg)}</p><p class="sub">Il sito resta aperto. Accesso e prenotazioni riprendono da soli appena il database risponde.</p></div>`}
const avatar=(cls='')=>ME.avatar?`<img class="av ${cls}" src="${ME.avatar}" alt="">`:`<span class="av ${cls} ini">${esc(ME.name.split(' ').map(w=>w[0]).join('').slice(0,2))}</span>`;
function welcome(){const h=new Date().getHours(),g=h<12?'Buongiorno':h<18?'Buon pomeriggio':'Buonasera';return`<section class="glass welcome rise"><div class="w-orb"></div><div class="w-av">${avatar('lg')}<i class="ring2"></i></div><div class="w-txt"><small>${g} · Base Luna Studio</small><h2 class="w-name">${esc(ME.name.split(' ')[0])}, <span class="grad">crea sulla Luna.</span></h2><p>${ME.bio?esc(ME.bio):'Racconta chi sei: aggiungi una foto e due righe su di te.'}</p>${ME.title?`<span class="chip-s">${esc(ME.title)}</span>`:''}</div><button class="btn ghost sm" id="goprof">${ME.bio||ME.avatar?'Modifica profilo':'Completa il profilo →'}</button></section>`}
document.addEventListener('click',e=>{if(e.target.id==='goprof'){view='profilo';render()}});
async function profileView(){if(!ME.consents){try{const me=await api('/api/me');if(me&&me.consents)ME.consents=me.consents}catch(e){}}
 const c=ME.consents||{promo:{granted:false,at:null},photo:{granted:false,at:null}};
 const when=iso=>iso?new Date(iso).toLocaleString('it-IT',{timeZone:'Europe/Rome',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
 $('#m').innerHTML=`<h1>Il mio profilo</h1><p class="sub">Così ti riconoscono in studio.</p><div class="row"><div class="glass card prof-l"><div class="w-av big">${avatar('xl')}<i class="ring2"></i></div><label class="btn ghost sm up">Carica foto<input type="file" id="ph" accept="image/png,image/jpeg,image/webp" hidden></label><p class="sub" style="margin:10px 0 0;font-size:12px">PNG, JPG o WEBP · ridimensionata a 512px</p></div><div class="glass card"><label>Nome visualizzato</label><input id="pn" value="${esc(ME.name)}"><label>Ruolo / cosa fai</label><input id="pt" maxlength="60" placeholder="es. Designer, illustratrice, sviluppatore" value="${esc(ME.title)}"><label>Qualcosa su di te</label><textarea id="pb" maxlength="400" rows="5" placeholder="Su cosa lavori, cosa ti ispira…">${esc(ME.bio)}</textarea><h2>Consensi facoltativi</h2><label class="checkline"><input type="checkbox" id="c-promo" ${c.promo&&c.promo.granted?'checked':''}> <span>Comunicazioni promozionali${c.promo&&c.promo.at?' · aggiornato il '+esc(when(c.promo.at)):''}</span></label><label class="checkline"><input type="checkbox" id="c-photo" ${c.photo&&c.photo.granted?'checked':''}> <span>Foto profilo visibile agli altri membri${c.photo&&c.photo.at?' · aggiornato il '+esc(when(c.photo.at)):''}</span></label><button class="btn" id="ps">Salva profilo</button> <span id="pmsg" class="sub"></span></div></div>`;
 $('#ph').onchange=async e=>{const f=e.target.files[0];if(!f)return;const img=new Image();img.src=URL.createObjectURL(f);await img.decode();const c=document.createElement('canvas'),k=Math.min(1,512/Math.max(img.width,img.height));c.width=img.width*k;c.height=img.height*k;c.getContext('2d').drawImage(img,0,0,c.width,c.height);try{ME=await api('/api/me/avatar',{method:'POST',body:{image:c.toDataURL('image/jpeg',.88)}});profileView()}catch(x){$('#pmsg').textContent=x.message}};
 $('#ps').onclick=async()=>{try{ME=await api('/api/me/profile',{method:'PATCH',body:{name:$('#pn').value,title:$('#pt').value,bio:$('#pb').value,promo:!!($('#c-promo')&&$('#c-promo').checked),photo:!!($('#c-photo')&&$('#c-photo').checked)}});$('#pmsg').textContent='Salvato ✓';render()}catch(x){$('#pmsg').textContent=x.message}}}
if(window.BaseTour)BaseTour.bind({getView:()=>view,setView:v=>{view=v;render()},userId:()=>ME&&ME.id});
window.BaseApp={go(v){view=v;render()},rulesAccepted(){if(ME)rulesState={userId:ME.id,accepted:true,version:rulesState&&rulesState.version};render()}};
boot();
