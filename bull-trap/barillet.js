// BARILLET : le règlement
//   1. Le barillet a 6 trous et UNE balle. Il avance d'un cran à chaque tir : plus on tire, plus le
//      risque monte (1 sur 6, puis 1 sur 5, 1 sur 4…). La télé montre les trous déjà essayés.
//   2. Chacun son tour, on appuie sur la détente (maintenir le bouton). « Clic » : sauvé.
//      « PAN ! » : confettis, peinture, éliminé.
//   3. Le joker (une fois par partie) : faire tourner le barillet avant de tirer. Le risque repart
//      à 1 sur 6.
//   4. Après un PAN, on recharge une balle et on fait tourner. Le dernier en lice gagne.
// Les joueurs sont leurs personnages (bibliothèque de gestes) debout derrière la table.
import { $, COULEURS, rnd, pick, SON, audio, majSon } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=12';
const PERSO = { jeu: 'barillet', ppu: 120 };

const TAU = Math.PI * 2, CRAN = TAU / 6;
// vieux navigateurs (certaines TV) : pas de roundRect
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const ease = (p) => 1 - Math.pow(1 - p, 3);

export function creerBarillet(hote) {
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv);
  const g = cv.getContext('2d');
  let W = 0, H = 0;
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
  }
  addEventListener('resize', taille); taille();

  const S = {
    phase: 'attente', ordre: [], tour: -1, courant: null, etape: '', balle: 0, pos: 0, tires: 0, vides: new Set(),
    angle: 0, depart: 0, cible: 0, debut: 0, duree: 0, elimines: [], t: 0, recharge: false,
    resultat: '', message: '', sous: '', secousse: 0, flash: 0, texte: null, gagnant: null,
  };
  const joueurs = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, minuteur = 0;
  const salle = $('#bar-salle'), boutonsSouris = $('#bar-souris');

  // ----- joueurs -----
  function ajout(j) {
    if (joueurs.includes(j)) return;
    j.bar = { elimine: false, survies: 0, taches: [], joker: true, tChute: 0 };
    joueurs.push(j);
    if (S.phase === 'jeu') S.ordre.push(j);
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const k = S.ordre.indexOf(j);
    if (k >= 0) { S.ordre.splice(k, 1); if (k <= S.tour) S.tour--; }
    if (S.phase === 'jeu') {
      if (S.courant === j) { S.courant = null; planifier(prochainTour, 600); }
      else if (vivants().length <= 1) planifier(terminer, 600);
    }
    majSalle(); majManettes();
  }
  const vivants = () => S.ordre.filter((j) => !j.bar.elimine);
  function planifier(f, ms) { clearTimeout(minuteur); minuteur = setTimeout(() => actif && f(), ms); }

  function majSalle() {
    salle.style.display = S.phase === 'attente' ? 'flex' : 'none';
    $('#bar-go').disabled = joueurs.length < 2;
    $('#bar-go').textContent = joueurs.length < 2 ? 'Il faut au moins 2 joueurs' : 'Lancer la partie';
  }
  function majSouris() {
    const s = S.courant && S.courant.souris && S.phase === 'jeu';
    boutonsSouris.style.display = s && (S.etape === 'tourner' || S.etape === 'tirer') ? 'flex' : 'none';
    $('#bar-tourner').style.display = S.etape === 'tourner' || (S.etape === 'tirer' && S.courant && S.courant.bar.joker) ? '' : 'none';
    $('#bar-tourner').textContent = S.etape === 'tourner' ? 'Faire tourner' : 'Joker : faire tourner';
    $('#bar-tirer').style.display = S.etape === 'tirer' ? '' : 'none';
  }
  function ecran(j) {
    let etape = S.phase;
    if (S.phase === 'jeu') etape = j.bar && j.bar.elimine ? 'elimine' : j === S.courant ? S.etape : 'regarde';
    return {
      t: 'ecran', jeu: 'barillet', phase: S.phase, etape, duree: S.duree, resultat: S.resultat,
      courant: S.courant ? S.courant.nom : '', couleurCourant: S.courant ? COULEURS[S.courant.slot] : '',
      risque: 6 - S.tires, joker: !!(j.bar && j.bar.joker), vivants: vivants().length, nb: joueurs.length,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSouris(); }

  // ----- déroulé -----
  function demarrer() {
    if (joueurs.length < 2) return;
    audio(); majSon(); hote.cacherFin();
    joueurs.forEach((j) => { j.bar = { elimine: false, survies: 0, taches: [], joker: true, tChute: 0 }; });
    S.ordre = joueurs.slice().sort((a, b) => a.slot - b.slot);
    S.tour = Math.floor(Math.random() * S.ordre.length) - 1;
    S.elimines = []; S.gagnant = null;
    S.phase = 'jeu';
    majSalle();
    recharger('Une balle dans le barillet, et on fait tourner…');
  }
  // une balle au hasard, puis le barillet tourne tout seul : le risque repart à 1 sur 6
  function recharger(msg) {
    S.balle = Math.floor(Math.random() * 6);
    S.recharge = true; S.courant = null; S.resultat = '';
    S.message = msg; S.sous = '';
    SON.bip(520);
    lancerRotation(.8);
    majManettes();
  }
  function lancerRotation(force) {
    const fin = Math.floor(Math.random() * 6);
    const tours = 2 + Math.round(force * 4);
    S.depart = S.angle;
    let cible = -fin * CRAN;
    while (cible > S.angle - tours * TAU) cible -= TAU;
    S.cible = cible; S.debut = S.t; S.duree = 1.6 + force * 1.8;
    S.etape = 'rotation'; S.tires = 0; S.vides = new Set();
  }
  const risque = () => `Risque : 1 sur ${6 - S.tires}`;
  function prochainTour() {
    const v = vivants();
    if (v.length <= 1) return terminer();
    let i = S.tour;
    for (let k = 0; k < S.ordre.length; k++) { i = (i + 1) % S.ordre.length; if (!S.ordre[i].bar.elimine) break; }
    S.tour = i; S.courant = S.ordre[i];
    S.etape = 'tirer'; S.resultat = '';
    S.message = `Au tour de ${S.courant.nom}`;
    S.sous = risque() + (S.courant.bar.joker ? ' · joker disponible : faire tourner avant de tirer' : '');
    SON.bip(660);
    majManettes();
    if (!S.courant.actif && !S.courant.souris) {   // joueur déconnecté : on joue pour lui
      const c = S.courant;
      planifier(() => { if (c.bar.joker && S.tires >= 3) { joker(c); planifier(() => tourner(c, rnd(.4, 1)), 900); } else detente(c); }, 2500);
    }
  }
  function joker(j) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'tirer' || !j.bar.joker) return;
    j.bar.joker = false;
    S.etape = 'tourner';
    S.message = `${j.nom} joue son joker !`;
    S.sous = j.souris ? 'Cliquez sur « Faire tourner »' : 'Faites tourner le barillet sur votre téléphone';
    S.texte = { txt: 'JOKER', c: '#36e3ff', t: 0 };
    SON.bip(880);
    majManettes();
    planifier(() => tourner(j, rnd(.4, 1)), 12000);   // s'il ne fait rien, le barillet tourne tout seul
  }
  function tourner(j, force) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'tourner') return;
    force = Math.max(.15, Math.min(1, +force || .5));
    lancerRotation(force);
    S.message = `${j.nom} fait tourner le barillet…`; S.sous = '';
    majManettes();
  }
  function detente(j) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'tirer') return;
    S.etape = 'suspense'; S.debut = S.t;
    S.message = '…'; S.sous = '';
    SON.roulement(1.2);
    majManettes();
  }
  function resoudre() {
    const j = S.courant;
    if (S.pos === S.balle) {
      S.resultat = 'pan'; S.etape = 'resultat';
      SON.pan(); S.secousse = 1; S.flash = 1;
      S.texte = { txt: 'PAN !', c: '#e8433a', t: 0, bulle: true };
      j.bar.elimine = true; j.bar.tChute = S.t;
      j.bar.taches = Array.from({ length: 7 }, () => ({ a: rnd(0, TAU), d: rnd(0, .7), r: rnd(.18, .38), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#8b4fd8']) }));
      S.elimines.push(j);
      for (let i = 0; i < 140; i++) confettis.push({ x: W / 2, y: H * .55, vx: rnd(-900, 900), vy: rnd(-1100, -200), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#ffffff']), t: rnd(2, 3.5), s: rnd(6, 13) });
      S.message = `PAN ! ${j.nom} est éliminé`;
      S.sous = vivants().length > 1 ? 'On recharge une balle et on fait tourner' : '';
      majManettes();
      planifier(() => (vivants().length > 1 ? recharger('On recharge…') : terminer()), 3200);
    } else {
      S.resultat = 'clic'; S.etape = 'resultat';
      SON.clic(); setTimeout(() => SON.ouf(), 250);
      S.texte = { txt: 'CLIC', c: '#ffffff', t: 0 };
      j.bar.survies++;
      S.vides.add(S.pos); S.tires++;
      // le barillet avance d'un cran : le trou suivant passe sous le chien
      S.depart = S.angle; S.cible = S.angle - CRAN; S.debut = S.t; S.duree = .35; S.avance = true;
      S.message = `Clic… ${j.nom} s'en sort !`; S.sous = `Prochain tir : ${risque().toLowerCase()}`;
      majManettes();
      planifier(prochainTour, 2200);
    }
  }
  function terminer() {
    S.phase = 'fin'; S.courant = null;
    const g_ = vivants()[0] || null;
    S.gagnant = g_;
    S.message = g_ ? `${g_.nom} gagne !` : 'Fin de la partie';
    S.sous = '';
    SON.fanfare();
    const classement = (g_ ? [g_] : []).concat(S.elimines.slice().reverse());
    joueurs.forEach((j) => { if (!classement.includes(j)) classement.push(j); });
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      hote.afficherFin(g_ ? `${g_.nom} gagne !` : 'Résultats', classement.map((j, i) => ({
        j, valeur: classement.length - i, detail: i === 0 && g_ ? 'Dernier en lice' : `Éliminé en ${classement.length - i}e position`.replace('1e position', 'premier'),
      })), demarrer, true);
      classement.forEach((j, i) => hote.envoyer(j, { t: 'resultat', rang: i + 1, texte: i === 0 && g_ ? 'Dernier en lice : bravo !' : `${j.bar.survies} clic${j.bar.survies > 1 ? 's' : ''} avant le PAN` }));
    }, 2600);
  }

  // ----- boutons télé -----
  $('#bar-go').onclick = demarrer;
  $('#bar-tourner').onclick = () => {
    if (!S.courant) return;
    if (S.etape === 'tirer') { joker(S.courant); setTimeout(() => S.courant && tourner(S.courant, rnd(.4, 1)), 700); }
    else tourner(S.courant, rnd(.4, 1));
  };
  $('#bar-tirer').onclick = () => S.courant && detente(S.courant);

  // ----- dessin -----
  const TABLE = () => ({ cx: W / 2, cy: H * .67, rx: Math.min(W * .44, H * .95), ry: H * .23 });
  function places() {
    const { cx, cy, rx, ry } = TABLE(), n = joueurs.length;
    return joueurs.slice().sort((a, b) => a.slot - b.slot).map((j, i) => {
      const f = n === 1 ? .5 : i / (n - 1);
      const ecart = Math.min(.82, .3 + n * .14);
      const x = cx + (f - .5) * 2 * rx * ecart;
      // les pieds sous le bord du fond de la table : on voit le personnage à partir de la taille
      return { j, x, y: cy - ry * 1.08 + PPM() * .55 - Math.sin(f * Math.PI) * ry * .08 };
    });
  }
  function fond() {
    const r = g.createRadialGradient(W / 2, H * .45, H * .1, W / 2, H * .5, Math.max(W, H) * .8);
    r.addColorStop(0, '#5a3522'); r.addColorStop(.6, '#2e1a10'); r.addColorStop(1, '#120906');
    g.fillStyle = r; g.fillRect(0, 0, W, H);
    g.globalAlpha = .08; g.fillStyle = '#000';
    for (let x = 0; x < W; x += H * .09) g.fillRect(x, 0, 2, H * .5);
    g.globalAlpha = 1;
    // lampe suspendue et son cône de lumière
    const lx = W / 2, ly = H * .13;
    g.strokeStyle = '#000'; g.lineWidth = 3; g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, ly - H * .04); g.stroke();
    const cone = g.createLinearGradient(0, ly, 0, H * .9);
    cone.addColorStop(0, 'rgba(255,214,140,.32)'); cone.addColorStop(1, 'rgba(255,214,140,0)');
    g.fillStyle = cone; g.beginPath(); g.moveTo(lx - H * .07, ly); g.lineTo(lx + H * .07, ly); g.lineTo(lx + W * .5, H); g.lineTo(lx - W * .5, H); g.fill();
    g.fillStyle = '#1f5c3a'; g.beginPath(); g.moveTo(lx - H * .03, ly - H * .045); g.lineTo(lx + H * .03, ly - H * .045); g.lineTo(lx + H * .085, ly); g.lineTo(lx - H * .085, ly); g.fill();
    const ampoule = g.createRadialGradient(lx, ly, 0, lx, ly, H * .05);
    ampoule.addColorStop(0, '#fff6d8'); ampoule.addColorStop(1, 'rgba(255,220,150,0)');
    g.fillStyle = ampoule; g.beginPath(); g.arc(lx, ly, H * .05, 0, TAU); g.fill();
  }
  function table() {
    const { cx, cy, rx, ry } = TABLE();
    g.fillStyle = 'rgba(0,0,0,.45)'; g.beginPath(); g.ellipse(cx, cy + ry * .32, rx * 1.03, ry * 1.02, 0, 0, TAU); g.fill();
    g.fillStyle = '#3d2213'; g.beginPath(); g.ellipse(cx, cy + H * .035, rx * 1.06, ry * 1.08, 0, 0, TAU); g.fill();
    const bois = g.createLinearGradient(0, cy - ry, 0, cy + ry);
    bois.addColorStop(0, '#8a5430'); bois.addColorStop(1, '#5e3519');
    g.fillStyle = bois; g.beginPath(); g.ellipse(cx, cy, rx * 1.06, ry * 1.08, 0, 0, TAU); g.fill();
    const tapis = g.createRadialGradient(cx, cy - ry * .2, 0, cx, cy, rx);
    tapis.addColorStop(0, '#2fa364'); tapis.addColorStop(1, '#125a35');
    g.fillStyle = tapis; g.beginPath(); g.ellipse(cx, cy, rx * .96, ry * .9, 0, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,215,120,.45)'; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, cy, rx * .86, ry * .78, 0, 0, TAU); g.stroke();
  }
  function jetons(x, y, s, c) {
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#00000055'; g.beginPath(); g.ellipse(x, y - i * s * .22 + s * .1, s, s * .45, 0, 0, TAU); g.fill();
      g.fillStyle = c; g.beginPath(); g.ellipse(x, y - i * s * .22, s, s * .45, 0, 0, TAU); g.fill();
      g.strokeStyle = '#ffffffaa'; g.setLineDash([s * .3, s * .3]); g.lineWidth = s * .12; g.stroke(); g.setLineDash([]);
    }
  }
  // ----- les personnages, debout derrière la table -----
  const PPM = () => H * .27;          // pixels par mètre pour les personnages
  function cadreP(j, d) {
    const b = j.bar || {}, courant = j === S.courant && S.phase === 'jeu';
    const nb = (n) => d.nb[n] || 1, boucle = (n, duree, dec = 0) => ((S.t / duree + dec) % 1) * nb(n);
    let anim = 'attente', fr = boucle('attente', 1.8, j.slot * .27);
    if (b.elimine) { anim = 'chute_arriere'; fr = Math.min(nb(anim) - 1, (S.t - b.tChute) / .9 * nb(anim)); }
    else if (j === S.gagnant) { anim = 'danse1'; fr = boucle('danse1', 1.1); }
    else if (courant && S.etape === 'suspense') { anim = 'panique'; fr = boucle('panique', .55); }
    else if (courant && S.etape === 'resultat' && S.resultat === 'clic') { anim = 'pouce'; fr = Math.min(nb(anim) - 1, (S.t - S.debut - 1.25) / .6 * nb(anim)); }
    if (!d.nb[anim]) anim = 'attente';
    return `${anim}_0_${String(Math.max(0, Math.floor(fr)) % nb(anim)).padStart(2, '0')}`;
  }
  function avatar(p) {
    const { j, x } = p, i = j.slot, b = j.bar || {};
    // l'éliminé tombe à la renverse, puis disparaît à moitié derrière la table
    const y = p.y + (b.elimine ? Math.max(0, Math.min(1, (S.t - b.tChute - .9) / .5)) * PPM() * .35 : 0);
    const courant = j === S.courant && S.phase === 'jeu', k = PPM();
    if (courant) {
      const halo = g.createRadialGradient(x, y - k * .8, 0, x, y - k * .8, k * 1.1);
      halo.addColorStop(0, COULEURS[i] + 'aa'); halo.addColorStop(1, COULEURS[i] + '00');
      g.fillStyle = halo; g.beginPath(); g.arc(x, y - k * .8, k * 1.1, 0, TAU); g.fill();
    }
    const pl = plancheDe(PERSO.jeu, i);
    if (pl) {
      const d = pl.meta, c = pl.c[cadreP(j, d)];
      if (c) {
        const [sx, sy, sw, sh, dx, dy, pg] = c, sc = k / (d.px_par_unite / d.f);
        g.save();
        if (b.elimine) { g.filter = 'grayscale(.8) brightness(.8)'; g.globalAlpha = .9; }
        g.drawImage(pl.pages[pg], sx, sy, sw, sh, x + (dx - d.ax) * sc, y + (dy - d.ay) * sc, sw / pl.f * sc, sh / pl.f * sc);
        g.restore();
      }
    }
    const tete = y - k * 1.05;
    // éclaboussures de peinture sur l'éliminé (il est tombé derrière la table)
    if (b.elimine) for (const t of b.taches || []) {
      const r = k * .3, ty = y - k * .45;
      g.fillStyle = t.c; g.beginPath(); g.arc(x + Math.cos(t.a) * t.d * r * 2, ty + Math.sin(t.a) * t.d * r, t.r * r, 0, TAU); g.fill();
    }
    if (j === S.gagnant) { // couronne
      const r = k * .25, cy = tete - k * .3 - Math.abs(Math.sin(S.t * 6)) * k * .05;
      g.fillStyle = '#ffcc33'; g.strokeStyle = '#b8860b'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - r * .6, cy);
      [[-.6, -.6], [-.3, -.2], [0, -.7], [.3, -.2], [.6, -.6], [.6, 0]].forEach(([a, c]) => g.lineTo(x + a * r, cy + c * r));
      g.closePath(); g.fill(); g.stroke();
    }
    if (courant && (S.etape === 'tourner' || S.etape === 'tirer')) { // flèche « à vous »
      const r = k * .2, fy = tete - k * .25 - Math.abs(Math.sin(S.t * 5)) * r * .5;
      g.fillStyle = COULEURS[i]; g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x - r * .5, fy - r * .6); g.lineTo(x + r * .5, fy - r * .6); g.lineTo(x, fy); g.closePath(); g.stroke(); g.fill();
    }
  }
  function etiquette(p) {
    const { j, x } = p, y = TABLE().cy - TABLE().ry * .62;
    g.font = `${Math.round(H * .032)}px 'Lilita One', Impact, sans-serif`;
    const w = g.measureText(j.nom).width + H * .04;
    g.fillStyle = j.bar && j.bar.elimine ? '#6b6258' : COULEURS[j.slot];
    g.beginPath(); g.roundRect(x - w / 2, y - H * .025, w, H * .05, H * .025); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(j.nom, x, y + 1);
    if (S.phase === 'jeu' && j.bar && !j.bar.elimine) {   // le joker encore disponible
      g.font = `800 ${Math.round(H * .019)}px Nunito, sans-serif`;
      g.fillStyle = j.bar.joker ? '#36e3ff' : '#ffffff55';
      g.fillText(j.bar.joker ? '★ JOKER' : 'joker utilisé', x, y + H * .043);
    }
  }
  function barillet() {
    const { cx, cy, ry } = TABLE(), R = H * .135, x = cx, y = cy + ry * .22;
    // ombre et canon fixe au-dessus
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.ellipse(x, y + R * 1.05, R * 1.05, R * .25, 0, 0, TAU); g.fill();
    g.fillStyle = '#2b2f36'; g.beginPath(); g.roundRect(x - R * .2, y - R * 1.42, R * .4, R * .5, R * .08); g.fill();
    g.fillStyle = '#e8433a'; g.beginPath(); g.moveTo(x - R * .16, y - R * 1.16); g.lineTo(x + R * .16, y - R * 1.16); g.lineTo(x, y - R * .95); g.fill();
    const vitesse = S.etape === 'rotation' ? Math.min(1, (1 - (S.t - S.debut) / S.duree) * 1.5) : 0;
    const fantomes = vitesse > .2 ? 4 : 1;
    for (let f = fantomes - 1; f >= 0; f--) {
      g.save(); g.translate(x, y); g.rotate(S.angle + f * .12 * vitesse); g.globalAlpha = f ? .18 : 1;
      const acier = g.createRadialGradient(-R * .3, -R * .4, R * .1, 0, 0, R * 1.1);
      acier.addColorStop(0, '#eef2f6'); acier.addColorStop(.5, '#9aa4ae'); acier.addColorStop(1, '#4a525b');
      g.fillStyle = acier; g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
      g.strokeStyle = '#2f353c'; g.lineWidth = R * .04; g.stroke();
      for (let k = 0; k < 6; k++) {
        const a = k * CRAN - Math.PI / 2;
        // cannelures entre les chambres
        const af = a + CRAN / 2;
        g.fillStyle = '#5f6872'; g.beginPath(); g.ellipse(Math.cos(af) * R * .86, Math.sin(af) * R * .86, R * .2, R * .09, af, 0, TAU); g.fill();
        const hx = Math.cos(a) * R * .55, hy = Math.sin(a) * R * .55;
        const trou = g.createRadialGradient(hx, hy, 0, hx, hy, R * .2);
        trou.addColorStop(0, '#000'); trou.addColorStop(.75, '#1b1e22'); trou.addColorStop(1, '#3a4048');
        g.fillStyle = trou; g.beginPath(); g.arc(hx, hy, R * .2, 0, TAU); g.fill();
        // les trous déjà essayés depuis le dernier tour de barillet : vides, marqués d'une croix
        if (S.vides.has(k) && S.phase === 'jeu') {
          g.strokeStyle = '#7fe0a0'; g.lineWidth = R * .045; g.lineCap = 'round';
          g.beginPath(); g.moveTo(hx - R * .08, hy - R * .08); g.lineTo(hx + R * .08, hy + R * .08); g.moveTo(hx + R * .08, hy - R * .08); g.lineTo(hx - R * .08, hy + R * .08); g.stroke();
        }
        // après un PAN, on voit la chambre où était la balle
        if (S.resultat === 'pan' && S.etape === 'resultat' && k === S.pos) { g.fillStyle = '#f0c357'; g.beginPath(); g.arc(hx, hy, R * .14, 0, TAU); g.fill(); g.fillStyle = '#b47a1a'; g.beginPath(); g.arc(hx, hy, R * .06, 0, TAU); g.fill(); }
      }
      g.fillStyle = '#c9d1d9'; g.beginPath(); g.arc(0, 0, R * .16, 0, TAU); g.fill();
      g.fillStyle = '#4a525b'; g.beginPath(); g.arc(0, 0, R * .07, 0, TAU); g.fill();
      g.restore();
    }
    // le risque du prochain tir : 1 sur 6, 1 sur 5… (du vert au rouge)
    if (S.phase === 'jeu') {
      const n = 6 - S.tires, c = ['#e8433a', '#ff6a3a', '#ff9a2a', '#f2c200', '#9fd24a', '#58c25e'][n - 1] || '#58c25e';
      const bw = R * 2.3, bh = H * .05, bx = x - bw / 2, by = y + R * 1.22;
      g.fillStyle = '#1a0d06dd'; g.beginPath(); g.roundRect(bx, by, bw, bh, bh / 2); g.fill();
      g.fillStyle = c; g.beginPath(); g.roundRect(bx + 3, by + 3, (bw - 6) / n, bh - 6, (bh - 6) / 2); g.fill();
      g.font = `${Math.round(H * .03)}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(n === 1 ? 'RISQUE : 100 % !' : `RISQUE : 1 SUR ${n}`, x, by + bh / 2 + 1);
    }
  }
  function titres() {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `${Math.round(H * .06)}px 'Lilita One', Impact, sans-serif`;
    g.lineWidth = H * .012; g.strokeStyle = '#2b1408'; g.fillStyle = '#ffd34d';
    g.strokeText('BARILLET', W * .12 + H * .02, H * .07); g.fillText('BARILLET', W * .12 + H * .02, H * .07);
    if (S.message) {
      g.font = `${Math.round(H * .05)}px 'Lilita One', Impact, sans-serif`;
      g.strokeStyle = '#000000aa'; g.lineWidth = H * .01; g.fillStyle = '#fff';
      g.strokeText(S.message, W / 2, H * .055); g.fillText(S.message, W / 2, H * .055);
    }
    if (S.sous) { g.font = `800 ${Math.round(H * .027)}px Nunito, sans-serif`; g.fillStyle = '#f5e6c8'; g.fillText(S.sous, W / 2, H * .105); }
  }
  function effets(dt) {
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, s = Math.min(1, t * 6) * (1 + Math.max(0, .3 - t)), a = Math.max(0, Math.min(1, 2.6 - t));
      if (a > 0) {
        g.save(); g.globalAlpha = a; g.translate(W / 2, H * .5); g.scale(s, s); g.rotate(-.08);
        if (S.texte.bulle) {
          g.fillStyle = '#ffd34d'; g.strokeStyle = '#e8433a'; g.lineWidth = H * .012; g.beginPath();
          for (let k = 0; k < 28; k++) { const a_ = k / 28 * TAU, rr = (k % 2 ? .19 : .28) * H; g.lineTo(Math.cos(a_) * rr * 1.5, Math.sin(a_) * rr); }
          g.closePath(); g.fill(); g.stroke();
        }
        g.font = `${Math.round(H * .17)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = H * .02; g.strokeStyle = S.texte.bulle ? '#fff' : '#1b1e22'; g.fillStyle = S.texte.c;
        g.strokeText(S.texte.txt, 0, 0); g.fillText(S.texte.txt, 0, 0);
        g.restore();
      } else S.texte = null;
    }
    for (let i = confettis.length - 1; i >= 0; i--) {
      const c = confettis[i];
      c.t -= dt; c.vy += 1400 * dt; c.vx *= .99; c.x += c.vx * dt; c.y += c.vy * dt * .6; c.r += c.vr * dt;
      if (c.t <= 0 || c.y > H + 20) { confettis.splice(i, 1); continue; }
      g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore();
    }
    if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash * .7})`; g.fillRect(0, 0, W, H); S.flash = Math.max(0, S.flash - dt * 3); }
  }

  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    S.t += dt;
    // le barillet
    if (S.etape === 'rotation') {
      const p = Math.min(1, (S.t - S.debut) / S.duree);
      S.angle = S.depart + (S.cible - S.depart) * ease(p);
      if (p >= 1) {
        if (S.recharge) { S.recharge = false; S.etape = ''; prochainTour(); }
        else {
          S.etape = 'tirer';
          S.message = `${S.courant.nom}, appuyez sur la détente`;
          S.sous = 'Risque : 1 sur 6 · ' + (S.courant.souris ? 'cliquez sur « Appuyer sur la détente »' : 'maintenez le bouton sur votre téléphone');
          majManettes();
        }
      }
    } else if (S.avance) {
      const p = Math.min(1, (S.t - S.debut) / S.duree);
      S.angle = S.depart + (S.cible - S.depart) * ease(p);
      if (p >= 1) S.avance = false;
    } else if (S.phase !== 'jeu') S.angle -= dt * .25;
    else S.angle += (Math.round(S.angle / CRAN) * CRAN - S.angle) * Math.min(1, dt * 8);
    const pos = ((Math.round(-S.angle / CRAN) % 6) + 6) % 6;
    if (pos !== S.pos) { S.pos = pos; if (S.etape === 'rotation' || S.avance) SON.cliquet(); }
    if (S.etape === 'suspense' && S.t - S.debut > 1.25) resoudre();

    g.save();
    if (S.secousse > 0) { g.translate(rnd(-1, 1) * S.secousse * 18, rnd(-1, 1) * S.secousse * 18); S.secousse = Math.max(0, S.secousse - dt * 2.2); }
    fond();
    const pl = places();
    pl.forEach(avatar);
    table();
    const { cx, cy, rx, ry } = TABLE();
    jetons(cx - rx * .62, cy + ry * .15, H * .03, '#e8433a'); jetons(cx + rx * .6, cy + ry * .2, H * .03, '#2f7de1');
    jetons(cx - rx * .4, cy + ry * .5, H * .026, '#f2a900'); jetons(cx + rx * .38, cy + ry * .52, H * .026, '#ffffff');
    barillet();
    pl.forEach(etiquette);
    titres();
    effets(dt);
    g.restore();
  }

  return {
    id: 'barillet',
    debug: { S },
    entrer() {
      actif = true; cv.style.display = 'block'; taille();
      S.phase = 'attente'; S.courant = null; S.etape = ''; S.message = ''; S.sous = ''; S.gagnant = null; S.resultat = '';
      hote.joueurs.forEach(ajout);
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf); clearTimeout(minuteur);
      cv.style.display = 'none'; salle.style.display = 'none'; boutonsSouris.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; S.ordre = []; S.phase = 'attente';
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      if (d.t === 'tourne') tourner(j, d.force);
      else if (d.t === 'joker') joker(j);
      else if (d.t === 'detente') detente(j);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
