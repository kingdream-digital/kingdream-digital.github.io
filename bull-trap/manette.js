// PULL ! : la manette (téléphone). Vise au gyroscope ou au doigt, tire, recharge.
{
  const P = window.PULL;
  const $ = (s) => document.querySelector(s);
  const ecran = (id) => document.querySelectorAll('.ecran').forEach((e) => e.classList.toggle('on', e.id === id));
  const vibre = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  let peer = null, conn = null, nom = '', code = '', connecte = false, voulu = false;
  let mode = 'gyro', ori = null, centre = null, gyroVu = false;
  const vise = { x: 0, y: 0 }, envoye = { x: 9, y: 9 };
  const chambre = [true, true];
  let phaseJeu = 'salle';
  P.debug = { vise, envoye, etat: () => ({ mode, ori, centre, ouvert: !!(conn && conn.open) }) };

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
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission();
      }
    } catch {}
    // si aucun mouvement n'arrive, la manette passe d'elle-même en visée au doigt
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
    const delai = setTimeout(() => { if (!connecte) { msg('La télé ne répond pas. Vérifiez le code.'); } }, 12000);
    peer.on('open', () => {
      conn = peer.connect(P.prefixe + code, { serialization: 'json', reliable: true });
      conn.on('open', () => { clearTimeout(delai); connecte = true; conn.send({ t: 'bonjour', nom }); });
      conn.on('data', reception);
      conn.on('close', perdu);
      conn.on('error', perdu);
    });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') { clearTimeout(delai); msg('Code introuvable : vérifiez celui affiché sur la télé.'); if (connecte) perdu(); return; }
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
      $('#num').textContent = d.slot + 1;
      $('#nom').textContent = d.nom;
      $('#score').textContent = d.score;
      ecran('jeu');
      choisirMode(mode);
      majArme();
      envoyer({ t: 'munitions', n: charge() });
      setPhase(d.phase);
      return;
    }
    if (d.t === 'phase') setPhase(d.phase);
    if (d.t === 'touche') {
      $('#score').textContent = d.score;
      vibre([40, 40, 80]);
      info(d.pts === 2 ? 'DOUBLÉ ! +2' : d.pts ? 'Touché ! +1' : 'Touché !');
    }
    if (d.t === 'resultat') {
      $('#score').textContent = d.score;
      voile(d.rang === 1 ? '1er' : d.rang + 'e', `${d.score} plateau${d.score > 1 ? 'x' : ''} cassé${d.score > 1 ? 's' : ''} · ${d.nb} joueur${d.nb > 1 ? 's' : ''}`, 'Rejouer');
    }
  }
  function setPhase(p) {
    phaseJeu = p;
    if (p === 'salle') { voile(''); info('Entraînement : la partie démarre quand quelqu\'un appuie sur « Lancer ».'); $('#lancer').style.display = ''; }
    else $('#lancer').style.display = 'none';
    if (p === 'compte') { voile(''); info('Prêt… visez !'); }
    if (p === 'jeu') { voile(''); info('Cassez un maximum de plateaux !'); }
  }

  // ----- Voile (résultats) -----
  function voile(grand, texte, bouton) {
    $('#voile').classList.toggle('on', !!grand);
    $('#vGrand').textContent = grand || '';
    $('#vTexte').textContent = texte || '';
    $('#vBouton').textContent = bouton || '';
    $('#vBouton').style.display = bouton ? '' : 'none';
  }
  $('#vBouton').onclick = () => { envoyer({ t: 'lancer' }); voile(''); };
  $('#lancer').onclick = () => envoyer({ t: 'lancer' });

  let infoT = 0;
  function info(t) { $('#info').textContent = t; clearTimeout(infoT); }

  // ----- Visée -----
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

  // ----- Arme : tirer et recharger -----
  const charge = () => chambre.filter(Boolean).length;
  function majArme() {
    document.querySelectorAll('.trou').forEach((t, i) => t.classList.toggle('plein', chambre[i]));
    const vides = 2 - charge();
    document.querySelectorAll('.cart').forEach((c, i) => c.classList.toggle('vide', i >= vides));
    $('#feu').classList.toggle('vide', !charge());
    $('#indice').textContent = vides ? 'Glissez les cartouches dans les canons' : 'Chargé !';
  }
  let clic = null;
  function sonClic() {
    try {
      clic = clic || new (window.AudioContext || window.webkitAudioContext)();
      const o = clic.createOscillator(), g = clic.createGain();
      o.type = 'square'; o.frequency.value = 1800;
      g.gain.setValueAtTime(.15, clic.currentTime); g.gain.exponentialRampToValueAtTime(.001, clic.currentTime + .05);
      o.connect(g).connect(clic.destination); o.start(); o.stop(clic.currentTime + .05);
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
  document.querySelectorAll('.cart').forEach((c) => {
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

  // ----- Écran toujours allumé -----
  let verrou = null;
  async function reveil() { try { verrou = await navigator.wakeLock?.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && voulu) reveil(); });
}
