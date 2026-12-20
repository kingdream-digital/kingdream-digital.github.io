// Soirée jeux : la manette (téléphone). Rejoindre, choisir un jeu, puis
// PULL ! (viser, tirer, recharger) ou BARILLET (faire tourner, appuyer sur la détente).
{
  const P = window.PULL;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const ecran = (id) => $$('.ecran').forEach((e) => e.classList.toggle('on', e.id === id));
  const vibre = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  let peer = null, conn = null, nom = '', code = '', connecte = false, voulu = false;
  let jeu = 'menu';
  let mode = 'gyro', ori = null, centre = null, gyroVu = false;
  const vise = { x: 0, y: 0 }, envoye = { x: 9, y: 9 };
  const chambre = [true, true];
  P.debug = { vise, envoye, etat: () => ({ mode, ori, centre, jeu, ouvert: !!(conn && conn.open) }) };

  // ----- Accueil -----
  $('#code').value = (location.hash.slice(1) || '').toUpperCase().slice(0, 4);
  try { $('#prenom').value = localStorage.getItem('pull-prenom') || ''; } catch {}
  if ($('#code').value) $('#prenom').focus();
  const msg = (t) => { $('#msg').textContent = t; };

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    code = $('#code').value.trim().toUpperCase();
    nom = $('#prenom').value.trim().slice(0, 14);
    if (code.length !== 4) return msg('Le code fait 4 caractères.');
    if (!nom) return msg('Indiquez votre prénom.');
    try { localStorage.setItem('pull-prenom', nom); } catch {}
    // iPhone : l'accès au gyroscope se demande au moment du clic
    // (orientation pour viser, mouvement pour lancer et ferrer : on demande les deux d'un coup)
    const demandes = [];
    try { if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') demandes.push(DeviceOrientationEvent.requestPermission().catch(() => {})); } catch {}
    try { if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') demandes.push(DeviceMotionEvent.requestPermission().catch(() => {})); } catch {}
    await Promise.all(demandes);
    reveil();
    voulu = true;
    msg('Connexion…');
    connecter();
  });

  // ----- Réseau -----
  function connecter() {
    if (!P.Peer) return msg('Bibliothèque réseau introuvable.');
    if (peer) try { peer.destroy(); } catch {}
    peer = new P.Peer(P.options());
    const delai = setTimeout(() => { if (!connecte) msg('La télé ne répond pas. Vérifiez le code.'); }, 12000);
    peer.on('open', () => {
      conn = peer.connect(P.prefixe + code, { serialization: 'json', reliable: true });
      conn.on('open', () => { clearTimeout(delai); connecte = true; conn.send({ t: 'bonjour', nom }); });
      conn.on('data', reception);
      conn.on('close', perdu);
      conn.on('error', perdu);
    });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') {
        clearTimeout(delai);
        if ($('#accueil').classList.contains('on')) msg('Code introuvable : vérifiez celui affiché sur la télé.');
        else setTimeout(() => voulu && !connecte && connecter(), 3000); // la télé se recharge : on réessaie
        return;
      }
      if (!connecte) msg('Problème réseau (' + e.type + '), nouvel essai…');
      setTimeout(() => voulu && !connecte && connecter(), 2500);
    });
  }
  function perdu() {
    if (!connecte) return;
    connecte = false;
    info('Connexion perdue, reconnexion…');
    setTimeout(() => voulu && !connecte && connecter(), 1500);
  }
  const envoyer = (m) => { if (conn && conn.open) try { conn.send(m); } catch {} };

  function reception(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'complet') { voulu = false; msg('La partie est complète (4 joueurs).'); return; }
    if (d.t === 'bienvenue') {
      document.documentElement.style.setProperty('--c', d.couleur);
      $$('.num').forEach((e) => { e.textContent = d.slot + 1; });
      $$('.nom').forEach((e) => { e.textContent = d.nom; });
      return;
    }
    if (d.t === 'ecran') {
      if (d.jeu !== jeu || d.phase !== 'fin') voile('');
      jeu = d.jeu;
      if (jeu === 'menu') ecran('menu-m');
      if (jeu === 'pull') {
        ecran('pull');
        if (typeof d.score === 'number') $('#score').textContent = d.score;
        choisirMode(mode); majArme(); envoyer({ t: 'munitions', n: charge() });
        setPhase(d.phase);
      }
      if (jeu === 'barillet') { ecran('bar-m'); majBarillet(d); }
      if (jeu === 'peche') { ecran('pe-m'); majPeche(d); }
      return;
    }
    if (d.t === 'pn') { grignote(); return; }
    if (d.t === 'pc') { majCombat(d); return; }
    if (d.t === 'touche') {
      $('#score').textContent = d.score;
      vibre([40, 40, 80]);
      info(d.pts === 2 ? 'DOUBLÉ ! +2' : d.pts ? 'Touché ! +1' : 'Touché !');
    }
    if (d.t === 'resultat') voile(d.rang === 1 ? '1er' : d.rang + 'e', d.texte || '', true);
  }

  // ----- Menu -----
  $$('[data-choix]').forEach((b) => b.onclick = () => { vibre(20); envoyer({ t: 'choisir', jeu: b.dataset.choix }); });
  function voile(grand, texte, boutons) {
    $('#voile').classList.toggle('on', !!grand);
    $('#vGrand').textContent = grand || '';
    $('#vTexte').textContent = texte || '';
    $('#vRejouer').style.display = boutons ? '' : 'none';
    $('#vMenu').style.display = boutons ? '' : 'none';
  }
  $('#vRejouer').onclick = () => { envoyer({ t: 'lancer' }); voile(''); };
  $('#vMenu').onclick = () => { envoyer({ t: 'menu' }); voile(''); };

  // ================= PULL ! =================
  function setPhase(p) {
    const repos = p === 'salle' || p === 'fin';
    $('#lancer').style.display = repos ? '' : 'none';
    $('#p-menu').style.display = repos ? '' : 'none';
    if (p === 'salle') info('Entraînement : la partie démarre quand quelqu\'un appuie sur « Lancer ».');
    if (p === 'compte') info('Prêt… visez !');
    if (p === 'jeu') info('Cassez un maximum de plateaux !');
  }
  $('#lancer').onclick = () => envoyer({ t: 'lancer' });
  $('#p-menu').onclick = () => envoyer({ t: 'menu' });
  function info(t) { $('#info').textContent = t; }

  // visée
  addEventListener('deviceorientation', (e) => {
    if (e.alpha == null || e.beta == null) return;
    gyroVu = true;
    ori = { a: e.alpha, b: e.beta };
    if (!centre) centre = { ...ori };
  });
  function choisirMode(m) {
    if (m === 'gyro' && !gyroVu) {
      setTimeout(() => { if (mode === 'gyro' && !gyroVu) { choisirMode('doigt'); info('Capteur de mouvement indisponible : visée au doigt.'); } }, 1500);
    }
    mode = m;
    $('#mGyro').classList.toggle('on', m === 'gyro');
    $('#mDoigt').classList.toggle('on', m === 'doigt');
    $('#pave').style.display = m === 'doigt' ? 'grid' : 'none';
    if (m === 'gyro') centre = ori ? { ...ori } : null;
  }
  $('#mGyro').onclick = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    choisirMode('gyro');
  };
  $('#mDoigt').onclick = () => choisirMode('doigt');
  $('#centrer').onclick = () => {
    if (mode === 'gyro' && ori) centre = { ...ori };
    vise.x = 0; vise.y = 0;
    vibre(20); info('Viseur recentré : pointez le centre de l\'écran.');
  };
  const borne = (v) => Math.max(-1.1, Math.min(1.1, v));
  {
    const pave = $('#pave'); let der = null;
    pave.addEventListener('pointerdown', (e) => { der = { x: e.clientX, y: e.clientY }; pave.setPointerCapture(e.pointerId); });
    pave.addEventListener('pointermove', (e) => {
      if (!der) return;
      const r = pave.getBoundingClientRect(), s = 2.6 / Math.max(r.width, 200);
      vise.x = borne(vise.x + (e.clientX - der.x) * s);
      vise.y = borne(vise.y - (e.clientY - der.y) * s);
      der = { x: e.clientX, y: e.clientY };
    });
    const fin = () => { der = null; };
    pave.addEventListener('pointerup', fin); pave.addEventListener('pointercancel', fin);
  }
  setInterval(() => {
    if (jeu !== 'pull') return;
    if (mode === 'gyro' && ori && centre) {
      const da = ((ori.a - centre.a + 540) % 360) - 180; // tourner à gauche = alpha augmente
      const db = ori.b - centre.b; // lever le haut du téléphone = beta augmente
      vise.x = borne(vise.x + (-da / 22 - vise.x) * .6);
      vise.y = borne(vise.y + (db / 16 - vise.y) * .6);
    }
    if (Math.abs(vise.x - envoye.x) + Math.abs(vise.y - envoye.y) > .003) {
      envoye.x = vise.x; envoye.y = vise.y;
      envoyer({ t: 'vise', x: +vise.x.toFixed(4), y: +vise.y.toFixed(4) });
    }
  }, 33);

  // tirer et recharger
  const charge = () => chambre.filter(Boolean).length;
  function majArme() {
    $$('.trou').forEach((t, i) => t.classList.toggle('plein', chambre[i]));
    const vides = 2 - charge();
    $$('.cart').forEach((c, i) => c.classList.toggle('vide', i >= vides));
    $('#feu').classList.toggle('vide', !charge());
    $('#indice').textContent = vides ? 'Glissez les cartouches dans les canons' : 'Chargé !';
  }
  let ac = null;
  function sonClic() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 1800;
      g.gain.setValueAtTime(.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .05);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .05);
    } catch {}
  }
  $('#feu').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const i = chambre.indexOf(true);
    if (i < 0) { vibre([15, 40, 15]); sonClic(); $('#indice').textContent = 'Rechargez !'; return; }
    chambre[i] = false;
    vibre(60);
    envoyer({ t: 'feu', x: +vise.x.toFixed(4), y: +vise.y.toFixed(4) });
    envoyer({ t: 'munitions', n: charge() });
    majArme();
  });
  $$('.cart').forEach((c) => {
    let dep = null;
    c.addEventListener('pointerdown', (e) => { dep = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); c.classList.remove('tire'); });
    c.addEventListener('pointermove', (e) => { if (dep) c.style.transform = `translate(${e.clientX - dep.x}px,${e.clientY - dep.y}px)`; });
    const lacher = (e) => {
      if (!dep) return;
      const r = $('#chambre').getBoundingClientRect(), cr = c.getBoundingClientRect();
      const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
      const dedans = cx > r.left - 30 && cx < r.right + 30 && cy > r.top - 30 && cy < r.bottom + 40;
      const versLeHaut = e.clientY - dep.y < -50;
      dep = null;
      c.classList.add('tire'); c.style.transform = '';
      if ((dedans || versLeHaut) && e.type === 'pointerup') {
        const i = chambre.indexOf(false);
        if (i >= 0) { chambre[i] = true; vibre(25); envoyer({ t: 'munitions', n: charge() }); majArme(); }
      }
    };
    c.addEventListener('pointerup', lacher); c.addEventListener('pointercancel', lacher);
  });

  // ================= BARILLET =================
  let bEtat = '', angle = 0, cle = '';
  const cyl = $('#b-cyl'), rot = $('#b-rot');
  const tourneCyl = (a, dur = 0) => {
    rot.style.transition = dur ? `transform ${dur}s cubic-bezier(.15,.85,.25,1)` : 'none';
    rot.style.transform = `rotate(${a}deg)`;
  };
  function majBarillet(d) {
    bEtat = d.etape;
    const t = $('#b-titre'), x = $('#b-texte');
    const k = d.etape + '|' + d.resultat + '|' + d.courant;
    const nouveau = k !== cle; cle = k;
    $('#b-tourner').style.display = d.etape === 'tourner' ? '' : 'none';
    $('#b-detente').style.display = d.etape === 'tirer' ? '' : 'none';
    $('#b-lancer').style.display = d.phase === 'attente' ? '' : 'none';
    $('#b-lancer').disabled = d.nb < 2;
    $('#b-menu').style.display = d.phase !== 'jeu' ? '' : 'none';
    cyl.classList.toggle('actif', d.etape === 'tourner');
    if (d.phase === 'attente') { t.textContent = 'BARILLET'; x.textContent = d.nb < 2 ? 'Il faut au moins 2 joueurs.' : 'Prêts ? Lancez la partie.'; }
    else if (d.phase === 'fin') { t.textContent = 'Fin de la partie'; x.textContent = 'Les résultats arrivent sur la télé.'; }
    else if (d.etape === 'tourner') { t.textContent = 'À vous !'; x.textContent = 'Balayez le barillet pour le faire tourner'; if (nouveau) vibre([30, 60, 30]); }
    else if (d.etape === 'rotation') { t.textContent = 'Ça tourne…'; x.textContent = ''; if (nouveau) { angle += 360 * (3 + Math.random() * 3) + Math.random() * 360; tourneCyl(angle, d.duree || 2.5); } }
    else if (d.etape === 'tirer') { t.textContent = 'Appuyez sur la détente'; x.textContent = 'Maintenez le bouton jusqu\'au bout…'; if (nouveau) vibre(40); }
    else if (d.etape === 'suspense') { t.textContent = '…'; x.textContent = ''; }
    else if (d.etape === 'resultat') {
      t.textContent = d.resultat === 'clic' ? 'Clic… ouf !' : 'PAN !'; x.textContent = d.resultat === 'clic' ? 'Vous êtes sauvé pour ce tour.' : '';
      if (nouveau) { flash(d.resultat); vibre(d.resultat === 'clic' ? 50 : [300, 100, 500]); }
    } else if (d.etape === 'elimine') {
      t.textContent = d.resultat === 'pan' && nouveau ? 'PAN ! Éliminé' : 'Éliminé !'; x.textContent = 'Regardez la suite à la télé.';
      if (nouveau && d.resultat === 'pan') { flash('pan'); vibre([300, 100, 500]); }
    } else { // regarde
      t.textContent = d.courant ? `Au tour de ${d.courant}` : 'BARILLET';
      x.textContent = d.resultat === 'clic' ? `Clic… ${d.courant} s'en sort.` : d.resultat === 'pan' ? `PAN ! ${d.courant} est éliminé.` : `${d.balles} balle${d.balles > 1 ? 's' : ''} sur 6 · croisez les doigts…`;
      if (nouveau && d.resultat === 'pan') vibre(80);
    }
  }
  function flash(c) { const e = $('#bar-m'); e.classList.remove('pan', 'clic'); void e.offsetWidth; e.classList.add(c); }
  // balayer le barillet
  {
    let dep = null, derniers = [];
    cyl.addEventListener('pointerdown', (e) => {
      if (bEtat !== 'tourner') return;
      cyl.setPointerCapture(e.pointerId);
      const r = cyl.getBoundingClientRect();
      dep = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, a0: angle };
      dep.prec = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      derniers = [{ a: angle, t: performance.now() }];
    });
    cyl.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const a = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      let da = (a - dep.prec) * 180 / Math.PI; if (da > 180) da -= 360; if (da < -180) da += 360;
      dep.prec = a; angle += da; tourneCyl(angle);
      derniers.push({ a: angle, t: performance.now() }); if (derniers.length > 6) derniers.shift();
    });
    const lacher = () => {
      if (!dep) return; dep = null;
      const a = derniers[0], b = derniers[derniers.length - 1];
      const vitesse = Math.abs(b.a - a.a) / Math.max(16, b.t - a.t); // degrés par ms
      if (vitesse > .25) lancerRotation(Math.min(1, vitesse / 2.5));
    };
    cyl.addEventListener('pointerup', lacher); cyl.addEventListener('pointercancel', lacher);
  }
  function lancerRotation(force) { if (bEtat !== 'tourner') return; bEtat = 'envoye'; vibre(30); envoyer({ t: 'tourne', force }); }
  $('#b-tourner').onclick = () => lancerRotation(.5 + Math.random() * .5);
  // maintenir la détente
  {
    const b = $('#b-detente'); let debut = 0, raf = 0;
    const DUREE = 900;
    const stop = () => { cancelAnimationFrame(raf); debut = 0; b.style.setProperty('--p', 0); };
    b.addEventListener('pointerdown', (e) => {
      if (bEtat !== 'tirer') return;
      b.setPointerCapture(e.pointerId); debut = performance.now();
      const pas = () => {
        const p = Math.min(1, (performance.now() - debut) / DUREE);
        b.style.setProperty('--p', p);
        if (p >= 1) { stop(); bEtat = 'envoye'; vibre(80); envoyer({ t: 'detente' }); return; }
        if (p > .3) vibre(8);
        raf = requestAnimationFrame(pas);
      };
      raf = requestAnimationFrame(pas);
    });
    b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop);
  }
  $('#b-lancer').onclick = () => envoyer({ t: 'lancer' });
  $('#b-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= LA PÊCHE =================
  let peEtape = '', peCle = '', tLance = 0, tFerre = 0, aTire = false;
  const kg = (v) => (+v || 0).toFixed(1).replace('.', ',') + ' kg';
  function zonePeche(id) { $$('#pe-zone .pz').forEach((z) => z.classList.toggle('on', z.id === id)); }
  function majPeche(d) {
    peEtape = d.etape;
    const t = $('#pe-titre'), x = $('#pe-texte'), e = d.etape, k = e + '|' + d.poisson + '|' + d.info;
    const nouveau = k !== peCle; peCle = k;
    $('#pe-score').textContent = kg(d.score);
    $('#pe-m').classList.toggle('mord', e === 'mord');
    $('#pe-bouchon').classList.toggle('mord', e === 'mord');
    $('#pe-ferrer').style.display = e === 'flotte' || e === 'mord' ? '' : 'none';
    $('#pe-relancer').style.display = e === 'flotte' ? '' : 'none';
    $('#pe-go').style.display = d.phase === 'salle' || d.phase === 'fin' ? '' : 'none';
    $('#pe-menu').style.display = d.phase === 'salle' || d.phase === 'fin' ? '' : 'none';
    const chrono = d.phase === 'jeu' && d.reste > 0 ? ` · ${Math.floor(d.reste / 60)}:${String(d.reste % 60).padStart(2, '0')}` : '';
    if (e === 'lancer') {
      zonePeche('pe-lancer-z');
      t.textContent = d.phase === 'salle' ? 'Entraînement' : 'Lancez !' ;
      x.textContent = 'Un grand geste de canne vers l\'avant, ou glissez vers le haut' + chrono;
    } else if (e === 'vol' || e === 'flotte') {
      zonePeche('pe-bouchon');
      t.textContent = 'Patience…';
      x.textContent = (d.info || 'Ferrez quand le bouchon plonge') + chrono;
    } else if (e === 'mord') {
      zonePeche('pe-bouchon');
      t.textContent = 'ÇA MORD !'; x.textContent = 'Ferrez : un coup sec vers le haut, ou le bouton';
      if (nouveau) vibre([200, 60, 200]);
    } else if (e === 'combat') {
      zonePeche('pe-combat');
      t.textContent = 'Ferré !'; x.textContent = 'Tournez le doigt sur le moulinet. Il tire ? Arrêtez !';
      if (nouveau) { vibre(120); aTire = false; majCombat({ tension: .2, tire: false }); }
    } else if (e === 'prise') {
      zonePeche('pe-prise');
      t.textContent = 'Attrapé !';
      $('#pe-pgrand').textContent = d.poisson;
      $('#pe-ppetit').textContent = d.poids ? kg(d.poids) : '0 kg… mais quel style !';
      x.textContent = '';
      if (nouveau) vibre([60, 40, 60, 40, 160]);
    } else if (e === 'rate') {
      zonePeche('pe-prise');
      t.textContent = 'Raté !';
      $('#pe-pgrand').textContent = /cass/i.test(d.info) ? 'CASSÉ !' : 'Échappé…';
      $('#pe-ppetit').textContent = d.info;
      x.textContent = '';
      if (nouveau) vibre([300]);
    } else {
      zonePeche('pe-prise');
      $('#pe-pgrand').textContent = '';
      if (e === 'attente') { t.textContent = 'Prêts ?'; $('#pe-ppetit').textContent = 'Regardez la télé…'; }
      else { t.textContent = d.phase === 'fin' ? 'Fin de la partie' : 'Temps écoulé !'; $('#pe-ppetit').textContent = d.phase === 'fin' ? 'Les résultats arrivent sur la télé.' : 'On attend les derniers combats…'; }
      x.textContent = '';
    }
  }
  function grignote() { const b = $('#pe-bouchon'); b.classList.remove('grignote'); void b.offsetWidth; b.classList.add('grignote'); vibre(25); }
  function majCombat(d) {
    const p = Math.max(0, Math.min(1, d.tension));
    const barre = $('#pe-tens i');
    barre.style.width = (p * 100) + '%';
    barre.style.background = p > .75 ? '#ff4d4d' : p > .5 ? '#ffb020' : '#58c25e';
    $('#pe-combat').classList.toggle('tire', !!d.tire);
    $('#pe-alerte').textContent = d.tire ? 'IL TIRE ! Stop !' : p > .75 ? 'Doucement…' : 'Moulinez !';
    if (d.tire && !aTire) vibre([150, 50, 150, 50, 150]);
    aTire = !!d.tire;
  }
  function lancerLigne(x, p) {
    if (peEtape !== 'lancer') return;
    peEtape = 'envoye'; tLance = performance.now();
    vibre(40);
    envoyer({ t: 'lance', x: +x.toFixed(2), p: +p.toFixed(2) });
  }
  function ferrerLigne() {
    if (peEtape !== 'flotte' && peEtape !== 'mord') return;
    if (performance.now() - tFerre < 700) return;
    tFerre = performance.now();
    vibre(50); envoyer({ t: 'ferre' });
  }
  // glisser vers le haut pour lancer
  {
    const z = $('#pe-lancer-z'); let dep = null;
    z.addEventListener('pointerdown', (e) => { dep = { x: e.clientX, y: e.clientY, t: performance.now() }; z.setPointerCapture(e.pointerId); });
    const fin = (e) => {
      if (!dep) return;
      const dy = dep.y - e.clientY, dx = e.clientX - dep.x, dt = Math.max(40, performance.now() - dep.t), r = z.getBoundingClientRect();
      dep = null;
      if (dy < 40 || e.type !== 'pointerup') return;
      const p = Math.max(.15, Math.min(1, dy / r.height * .55 + (dy / dt) / 2.4 * .6));
      lancerLigne(Math.max(-1, Math.min(1, dx / (r.width * .5))), p);
    };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  // geste de canne (capteur de mouvement) : lancer, puis ferrer
  {
    let pic = 0, mesure = 0;
    addEventListener('devicemotion', (e) => {
      if (jeu !== 'peche') return;
      const r = e.rotationRate; if (!r) return;
      const m = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
      if (peEtape === 'lancer') {
        if (!mesure && m > 300) { mesure = performance.now(); pic = m; }
        if (mesure) {
          pic = Math.max(pic, m);
          if (performance.now() - mesure > 220) { const p = Math.max(.2, Math.min(1, (pic - 220) / 650)); mesure = 0; lancerLigne((Math.random() - .5) * .8, p); }
        }
      } else mesure = 0;
      if ((peEtape === 'flotte' || peEtape === 'mord') && m > 280 && performance.now() - tLance > 1600) ferrerLigne();
    });
  }
  $('#pe-ferrer').addEventListener('pointerdown', (e) => { e.preventDefault(); ferrerLigne(); });
  $('#pe-relancer').onclick = () => { if (peEtape === 'flotte') envoyer({ t: 'relance' }); };
  $('#pe-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pe-menu').onclick = () => envoyer({ t: 'menu' });
  // moulinet : tourner le doigt en rond
  {
    const mo = $('#pe-moul'), man = $('#pe-manivelle'); let dep = null, cumul = 0, angleM = 0;
    mo.addEventListener('pointerdown', (e) => {
      mo.setPointerCapture(e.pointerId);
      const r = mo.getBoundingClientRect();
      dep = { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      dep.prec = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
    });
    mo.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const a = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      let da = a - dep.prec; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      dep.prec = a;
      cumul += Math.abs(da) / (2 * Math.PI);
      angleM += da * 180 / Math.PI; man.setAttribute('transform', `rotate(${angleM.toFixed(1)})`);
    });
    const fin = () => { dep = null; };
    mo.addEventListener('pointerup', fin); mo.addEventListener('pointercancel', fin);
    setInterval(() => {
      if (cumul > .005 && peEtape === 'combat') { envoyer({ t: 'mouline', d: +Math.min(1.5, cumul).toFixed(3) }); if (cumul > .05) vibre(6); }
      cumul = 0;
    }, 100);
  }

  // ----- Écran toujours allumé -----
  async function reveil() { try { await navigator.wakeLock?.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && voulu) reveil(); });
}
