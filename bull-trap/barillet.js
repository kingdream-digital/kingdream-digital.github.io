// BARILLET : chacun son tour, on fait tourner le barillet sur son téléphone et on
// appuie sur la détente. « Clic » : sauvé. « PAN ! » : confettis, peinture, éliminé.
// Après chaque tour de table complet, une balle de plus. Le dernier en lice gagne.
// Dessiné en Canvas 2D : marche sur tous les navigateurs, même sans 3D.
import { $, COULEURS, CHEVEUX, PEAUX, STYLES, rnd, pick, SON, audio, majSon, grand } from './commun.js?v=10';
import { buste } from './mascotte.js?v=10';

const TAU = Math.PI * 2, CRAN = TAU / 6;
const TETE_Y = .43; // hauteur du centre de la tête dans le portrait (fraction)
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
    phase: 'attente', ordre: [], tour: -1, courant: null, etape: '', balles: new Set(), pos: 0,
    angle: 0, depart: 0, cible: 0, debut: 0, duree: 0, joues: 0, elimines: [], t: 0,
    resultat: '', message: '', sous: '', secousse: 0, flash: 0, texte: null, gagnant: null,
  };
  const joueurs = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, minuteur = 0;
  const salle = $('#bar-salle'), boutonsSouris = $('#bar-souris');

  // ----- joueurs -----
  function ajout(j) {
    if (joueurs.includes(j)) return;
    j.bar = { elimine: false, survies: 0, taches: [], cligne: rnd(1, 4) };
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
    $('#bar-tourner').style.display = S.etape === 'tourner' ? '' : 'none';
    $('#bar-tirer').style.display = S.etape === 'tirer' ? '' : 'none';
  }
  function ecran(j) {
    let etape = S.phase;
    if (S.phase === 'jeu') etape = j.bar && j.bar.elimine ? 'elimine' : j === S.courant ? S.etape : 'regarde';
    return {
      t: 'ecran', jeu: 'barillet', phase: S.phase, etape, duree: S.duree, resultat: S.resultat,
      courant: S.courant ? S.courant.nom : '', couleurCourant: S.courant ? COULEURS[S.courant.slot] : '',
      balles: S.balles.size, vivants: vivants().length, nb: joueurs.length,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSouris(); }

  // ----- déroulé -----
  function demarrer() {
    if (joueurs.length < 2) return;
    audio(); majSon(); hote.cacherFin();
    joueurs.forEach((j) => { j.bar = { elimine: false, survies: 0, taches: [], cligne: rnd(1, 4) }; });
    S.ordre = joueurs.slice().sort((a, b) => a.slot - b.slot);
    S.tour = Math.floor(Math.random() * S.ordre.length) - 1;
    S.elimines = []; S.gagnant = null; S.joues = 0;
    S.balles = new Set([Math.floor(Math.random() * 6)]);
    S.phase = 'jeu';
    majSalle();
    S.message = 'Une balle dans le barillet…'; S.sous = '';
    SON.bip(520);
    planifier(prochainTour, 1200);
  }
  function prochainTour() {
    const v = vivants();
    if (v.length <= 1) return terminer();
    if (S.joues > 0 && S.joues % v.length === 0 && S.balles.size < 3) {
      // tour de table complet : une balle de plus
      const libres = [0, 1, 2, 3, 4, 5].filter((c) => !S.balles.has(c));
      S.balles.add(pick(libres));
      S.joues = 0;
      S.message = 'Une balle de plus !'; S.sous = `${S.balles.size} balles dans le barillet`;
      S.texte = { txt: '+1 BALLE', c: '#f2a900', t: 0 };
      SON.bip(330);
      majManettes();
      return planifier(() => { S.joues = -1; prochainTour(); }, 1800);
    }
    if (S.joues < 0) S.joues = 0;
    let i = S.tour;
    for (let k = 0; k < S.ordre.length; k++) { i = (i + 1) % S.ordre.length; if (!S.ordre[i].bar.elimine) break; }
    S.tour = i; S.courant = S.ordre[i];
    S.etape = 'tourner'; S.resultat = '';
    S.message = `Au tour de ${S.courant.nom}`;
    S.sous = S.courant.souris ? 'Cliquez sur « Faire tourner »' : 'Faites tourner le barillet sur votre téléphone';
    SON.bip(660);
    majManettes();
    if (!S.courant.actif && !S.courant.souris) planifier(() => tourner(S.courant, rnd(.3, 1)), 2500); // joueur déconnecté : on joue pour lui
  }
  function tourner(j, force) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'tourner') return;
    force = Math.max(.15, Math.min(1, +force || .5));
    const fin = Math.floor(Math.random() * 6);
    const tours = 2 + Math.round(force * 4);
    S.depart = S.angle;
    let cible = -fin * CRAN;
    while (cible > S.angle - tours * TAU) cible -= TAU;
    S.cible = cible; S.debut = S.t; S.duree = 1.6 + force * 1.8;
    S.etape = 'rotation';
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
    if (S.balles.has(S.pos)) {
      S.resultat = 'pan'; S.etape = 'resultat';
      SON.pan(); S.secousse = 1; S.flash = 1;
      S.texte = { txt: 'PAN !', c: '#e8433a', t: 0, bulle: true };
      j.bar.elimine = true;
      j.bar.taches = Array.from({ length: 7 }, () => ({ a: rnd(0, TAU), d: rnd(0, .7), r: rnd(.18, .38), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#8b4fd8']) }));
      S.elimines.push(j);
      for (let i = 0; i < 140; i++) confettis.push({ x: W / 2, y: H * .55, vx: rnd(-900, 900), vy: rnd(-1100, -200), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#ffffff']), t: rnd(2, 3.5), s: rnd(6, 13) });
      S.message = `PAN ! ${j.nom} est éliminé`;
      S.sous = vivants().length > 1 ? 'On recharge : une seule balle pour la manche suivante' : '';
      S.balles = new Set([Math.floor(Math.random() * 6)]);
      S.joues = 0;
      majManettes();
      planifier(prochainTour, 3200);
    } else {
      S.resultat = 'clic'; S.etape = 'resultat';
      SON.clic(); setTimeout(() => SON.ouf(), 250);
      S.texte = { txt: 'CLIC', c: '#ffffff', t: 0 };
      j.bar.survies++; S.joues++;
      S.message = `Clic… ${j.nom} s'en sort !`; S.sous = '';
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
  $('#bar-tourner').onclick = () => S.courant && tourner(S.courant, rnd(.4, 1));
  $('#bar-tirer').onclick = () => S.courant && detente(S.courant);

  // ----- dessin -----
  const TABLE = () => ({ cx: W / 2, cy: H * .67, rx: Math.min(W * .44, H * .95), ry: H * .23 });
  function places() {
    const { cx, cy, rx, ry } = TABLE(), n = joueurs.length;
    return joueurs.slice().sort((a, b) => a.slot - b.slot).map((j, i) => {
      const f = n === 1 ? .5 : i / (n - 1);
      const ecart = Math.min(.82, .3 + n * .14);
      const x = cx + (f - .5) * 2 * rx * ecart;
      return { j, x, y: cy - ry * 1.18 - Math.sin(f * Math.PI) * ry * .14 - H * .07 };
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
  function avatar(p) {
    const { j, x } = p, r = H * .085, i = j.slot;
    let y = p.y;
    const courant = j === S.courant && S.phase === 'jeu', b = j.bar || {};
    if (courant) {
      const halo = g.createRadialGradient(x, y + r, 0, x, y + r, r * 3.2);
      halo.addColorStop(0, COULEURS[i] + 'aa'); halo.addColorStop(1, COULEURS[i] + '00');
      g.fillStyle = halo; g.beginPath(); g.arc(x, y + r, r * 3.2, 0, TAU); g.fill();
    }
    if (j === S.gagnant) y -= Math.abs(Math.sin(S.t * 6)) * r * .3;
    g.save();
    if (b.elimine) g.filter = 'grayscale(.75) brightness(.75)';
    // la mascotte (portrait rendu dans Blender), avec son expression du moment
    const peur = courant && (S.etape === 'suspense' || S.etape === 'tirer');
    const ex = b.elimine ? 'ko' : peur ? 'peur' : (j === S.gagnant || (courant && S.resultat === 'clic')) ? 'joie' : 'normal';
    const hB = r * 4;
    if (!buste(g, i, ex, x, y + hB * (1 - TETE_Y), hB)) {
      // corps
      const corps = g.createLinearGradient(x - r * 1.3, 0, x + r * 1.3, 0);
      corps.addColorStop(0, COULEURS[i]); corps.addColorStop(.5, COULEURS[i]); corps.addColorStop(1, '#00000066');
      g.fillStyle = COULEURS[i]; g.beginPath(); g.ellipse(x, y + r * 2.05, r * 1.3, r * 1.05, 0, 0, TAU); g.fill();
      g.fillStyle = corps; g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y + r * 1.1, r * .45, r * .16, 0, 0, TAU); g.fill();
      g.fillStyle = PEAUX[i]; g.fillRect(x - r * .22, y + r * .7, r * .44, r * .45);
      // oreilles et tête
      for (const s of [-1, 1]) { g.fillStyle = PEAUX[i]; g.beginPath(); g.ellipse(x + s * r * .95, y + r * .1, r * .2, r * .26, 0, 0, TAU); g.fill(); }
      g.fillStyle = PEAUX[i]; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      // cheveux
      const ch = CHEVEUX[i], st = STYLES[i];
      g.fillStyle = ch;
      g.beginPath(); g.ellipse(x, y - r * .25, r * 1.04, r * .82, 0, Math.PI * 1.02, Math.PI * 1.98); g.closePath(); g.fill();
      if (st === 'pics') for (let k = 0; k < 7; k++) {
        const a = Math.PI * (1.12 + k * .127), bx = x + Math.cos(a) * r * .9, by = y - r * .2 + Math.sin(a) * r * .9;
        g.beginPath(); g.moveTo(bx + Math.cos(a + 1.3) * r * .25, by + Math.sin(a + 1.3) * r * .25); g.lineTo(bx + Math.cos(a) * r * .45, by + Math.sin(a) * r * .45); g.lineTo(bx + Math.cos(a - 1.3) * r * .25, by + Math.sin(a - 1.3) * r * .25); g.fill();
      }
      if (st === 'meche') { g.beginPath(); g.ellipse(x - r * .25, y - r * .55, r * .75, r * .32, -.35, 0, TAU); g.fill(); }
      if (st === 'boucles') for (let k = 0; k < 12; k++) { const a = Math.PI * (.95 + k * .1); g.beginPath(); g.arc(x + Math.cos(a) * r, y - r * .1 + Math.sin(a) * r * .95, r * .27, 0, TAU); g.fill(); }
      if (st === 'chignon') { g.beginPath(); g.arc(x, y - r * 1.05, r * .38, 0, TAU); g.fill(); }
      // visage
      const vers = { x: W / 2 - x, y: H * .62 - y }, n_ = Math.hypot(vers.x, vers.y) || 1;
      const ox = vers.x / n_ * r * .08, oy = vers.y / n_ * r * .07;
      const cligne = (S.t + b.cligne) % 4 < .12;
      if (b.elimine) {
        g.strokeStyle = '#2b2018'; g.lineWidth = r * .09; g.lineCap = 'round';
        for (const s of [-1, 1]) { const ex = x + s * r * .36, ey = y + r * .05; g.beginPath(); g.moveTo(ex - r * .12, ey - r * .12); g.lineTo(ex + r * .12, ey + r * .12); g.moveTo(ex + r * .12, ey - r * .12); g.lineTo(ex - r * .12, ey + r * .12); g.stroke(); }
        g.beginPath(); for (let k = 0; k <= 6; k++) g.lineTo(x - r * .3 + k * r * .1, y + r * .5 + (k % 2 ? r * .06 : -r * .02)); g.stroke();
      } else {
        for (const s of [-1, 1]) {
          const ex = x + s * r * .36, ey = y + r * .05;
          g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, r * .19, cligne ? r * .03 : r * .25, 0, 0, TAU); g.fill();
          if (!cligne) { g.fillStyle = '#2b2018'; g.beginPath(); g.arc(ex + ox, ey + oy, r * .1, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + ox + r * .03, ey + oy - r * .04, r * .035, 0, TAU); g.fill(); }
          g.strokeStyle = '#2b2018'; g.lineWidth = r * .06; g.lineCap = 'round';
          const inquiet = courant && (S.etape === 'tirer' || S.etape === 'suspense');
          g.beginPath(); g.moveTo(ex - r * .15, ey - r * .33 + (inquiet ? s * r * .06 : 0)); g.lineTo(ex + r * .15, ey - r * .33 - (inquiet ? s * r * .06 : 0)); g.stroke();
        }
        g.fillStyle = '#ff8a8a66';
        for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * r * .58, y + r * .38, r * .15, r * .09, 0, 0, TAU); g.fill(); }
        g.strokeStyle = '#2b2018'; g.lineWidth = r * .07;
        if (courant && (S.etape === 'suspense' || S.etape === 'tirer')) { g.fillStyle = '#5a1f1f'; g.beginPath(); g.ellipse(x, y + r * .52, r * .11, r * .14, 0, 0, TAU); g.fill(); }
        else if (courant && S.resultat === 'clic') { g.fillStyle = '#5a1f1f'; g.beginPath(); g.arc(x, y + r * .4, r * .25, 0, Math.PI); g.fill(); }
        else { g.beginPath(); g.arc(x, y + r * .35, r * .2, .2 * Math.PI, .8 * Math.PI); g.stroke(); }
        if (courant && (S.etape === 'suspense' || S.etape === 'tirer')) { // goutte de sueur
          const gy = y - r * .2 + ((S.t * .8) % 1) * r * .4;
          g.fillStyle = '#9fd8ff'; g.beginPath(); g.moveTo(x + r * .95, gy - r * .2); g.quadraticCurveTo(x + r * 1.1, gy, x + r * .95, gy + r * .08); g.quadraticCurveTo(x + r * .8, gy, x + r * .95, gy - r * .2); g.fill();
        }
      }
}
    g.restore();
    // éclaboussures de peinture sur l'éliminé
    for (const t of b.taches || []) {
      g.fillStyle = t.c; g.beginPath(); g.arc(x + Math.cos(t.a) * t.d * r, y + Math.sin(t.a) * t.d * r, t.r * r, 0, TAU); g.fill();
      g.beginPath(); g.arc(x + Math.cos(t.a) * (t.d + .3) * r, y + Math.sin(t.a) * (t.d + .3) * r, t.r * r * .35, 0, TAU); g.fill();
    }
    if (j === S.gagnant) { // couronne
      g.fillStyle = '#ffcc33'; g.strokeStyle = '#b8860b'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x - r * .6, y - r * .95);
      [[-.6, -1.55], [-.3, -1.15], [0, -1.65], [.3, -1.15], [.6, -1.55], [.6, -.95]].forEach(([a, c]) => g.lineTo(x + a * r, y + c * r));
      g.closePath(); g.fill(); g.stroke();
    }
    if (courant && (S.etape === 'tourner' || S.etape === 'tirer')) { // flèche « à vous »
      const fy = y - r * 1.75 - Math.abs(Math.sin(S.t * 5)) * r * .3;
      g.fillStyle = COULEURS[i]; g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath(); g.moveTo(x - r * .35, fy - r * .4); g.lineTo(x + r * .35, fy - r * .4); g.lineTo(x, fy); g.closePath(); g.stroke(); g.fill();
    }
  }
  function etiquette(p) {
    const { j, x } = p, r = H * .085, y = p.y + r * 1.62;
    g.font = `${Math.round(H * .032)}px 'Lilita One', Impact, sans-serif`;
    const w = g.measureText(j.nom).width + H * .04;
    g.fillStyle = j.bar && j.bar.elimine ? '#6b6258' : COULEURS[j.slot];
    g.beginPath(); g.roundRect(x - w / 2, y - H * .025, w, H * .05, H * .025); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(j.nom, x, y + 1);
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
        // après un PAN, on voit la chambre où était la balle
        if (S.resultat === 'pan' && S.etape === 'resultat' && k === S.pos) { g.fillStyle = '#f0c357'; g.beginPath(); g.arc(hx, hy, R * .14, 0, TAU); g.fill(); g.fillStyle = '#b47a1a'; g.beginPath(); g.arc(hx, hy, R * .06, 0, TAU); g.fill(); }
      }
      g.fillStyle = '#c9d1d9'; g.beginPath(); g.arc(0, 0, R * .16, 0, TAU); g.fill();
      g.fillStyle = '#4a525b'; g.beginPath(); g.arc(0, 0, R * .07, 0, TAU); g.fill();
      g.restore();
    }
    // balles restantes
    g.font = `${Math.round(H * .026)}px Nunito, sans-serif`; g.fillStyle = '#f5e6c8'; g.textAlign = 'center';
    if (S.phase === 'jeu') g.fillText(`${S.balles.size} balle${S.balles.size > 1 ? 's' : ''} sur 6`, x, y + R * 1.45);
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
        S.etape = 'tirer';
        S.message = `${S.courant.nom}, appuyez sur la détente`;
        S.sous = S.courant.souris ? 'Cliquez sur « Appuyer sur la détente »' : 'Maintenez le bouton sur votre téléphone';
        majManettes();
      }
    } else if (S.phase !== 'jeu') S.angle -= dt * .25;
    else S.angle += (Math.round(S.angle / CRAN) * CRAN - S.angle) * Math.min(1, dt * 8);
    const pos = ((Math.round(-S.angle / CRAN) % 6) + 6) % 6;
    if (pos !== S.pos) { S.pos = pos; if (S.etape === 'rotation') SON.cliquet(); }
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
      else if (d.t === 'detente') detente(j);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
