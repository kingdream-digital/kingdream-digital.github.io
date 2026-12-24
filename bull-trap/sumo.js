// SUMO BANQUISE : tout le monde sur une banquise ronde, de nuit, au milieu de la mer polaire
// (rendue dans Blender). La glace glisse : on se déplace avec le joystick (ou en penchant le
// téléphone) et le bouton BOUM fait une charge qui envoie valser les autres. Toutes les 9 secondes,
// la banquise fond et rétrécit. Celui qui tombe à l'eau est éliminé ; le dernier dessus gagne la manche.
// Images pré-rendues (mer, 6 étapes de banquise, personnages en 8 directions) : Canvas 2D, sans 3D.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const R_J = .42;                 // rayon d'un joueur (mètres)
const ACC = 7.2, VMAX = 3.5;     // poussée du joystick, vitesse de croisière
const FROT = .6;                 // la glace : on glisse longtemps
const CHARGE = 7.4, T_CHARGE = .38, RECHARGE = 1.5, MASSE_CHARGE = 3.2;
const T_ETAPE = 9, ALERTE = 2.4; // la banquise fond toutes les 9 s, prévenue 2,4 s avant
const NIVEAUX = [
  { nom: 'Facile', react: .55, prudence: .55, portee: 2.0, vise: .7 },
  { nom: 'Normal', react: .32, prudence: .9, portee: 2.3, vise: .5 },
  { nom: 'Fort', react: .16, prudence: 1.2, portee: 2.6, vise: .32 },
];
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond
const angleDe = (dx, dy) => Math.atan2(-dx, dy);

// sons de la banquise (synthétisés)
function sonOsc(f, f2, vol, dur, type = 'sine', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
function sonBruit(f, q, vol, dur, type = 'bandpass', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard, n = Math.ceil(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = a.createBufferSource(); s.buffer = b; const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = a.createGain(); g.gain.value = vol; s.connect(fl).connect(g).connect(a.destination); s.start(t);
}
const SONS = {
  craque: () => { for (let i = 0; i < 7; i++) sonBruit(1800 + Math.random() * 2600, 6, .35, .07, 'bandpass', i * .045 + Math.random() * .02); sonOsc(160, 60, .3, .4, 'triangle', .05); },
  grince: () => { sonOsc(2200, 1500, .05, .25, 'sawtooth'); sonBruit(3000, 8, .12, .2); },
  choc: (f = 1) => { sonOsc(150 * f, 70, .45, .18, 'sine'); sonBruit(900, 1.2, .35, .12, 'lowpass'); },
  charge: () => { sonBruit(1400, .8, .2, .25, 'bandpass'); sonOsc(300, 520, .08, .18, 'triangle'); },
};
habiller('sumo', SONS, { choc: (f = 1) => ({ vit: f }), grince: () => ({ vol: .6 }) });

export function creerSumo(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#0d0622 center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  let W = 0, H = 0, ech = 1, ox = 0, oy = 0;
  let CAM = null, BASE = null;
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
    if (CAM) { ech = Math.max(W / CAM.W, H / CAM.H); ox = (W - CAM.W * ech) / 2; oy = (H - CAM.H * ech) / 2; }
  }
  addEventListener('resize', taille); taille();
  // la caméra du rendu Blender (mêmes valeurs que scene_banquise.py)
  function regler(d) {
    CAM = { ...d.cam, W: d.W, H: d.H };
    const [ex, ey, ez] = CAM.oeil, [tx, ty, tz] = CAM.cible;
    let f = [tx - ex, ty - ey, tz - ez]; const n = Math.hypot(...f); f = f.map((v) => v / n);
    let r = [f[1], -f[0], 0]; const m = Math.hypot(...r); r = r.map((v) => v / m);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    BASE = { f, r, u, fx: CAM.lens / CAM.sensor * CAM.W };
    taille();
  }
  function proj(x, y, z) {
    const d = [x - CAM.oeil[0], y - CAM.oeil[1], z - CAM.oeil[2]];
    const { f, r, u, fx } = BASE;
    const zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
    const px = CAM.W / 2 + fx * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / zc, py = CAM.H / 2 - fx * (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / zc;
    return { x: ox + px * ech, y: oy + py * ech, k: ech * fx / zc, zc };
  }

  // ----- images -----
  const IMG = { pret: false, erreur: '', d: null, glace: [] };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('sumo/donnees.json?v=2').then((r) => r.json()).then((d) => {
      IMG.d = d; regler(d);
      fond.style.backgroundImage = 'url(sumo/fond.jpg?v=2)';
      return Promise.all([img('sumo/fond.jpg?v=2'), ...d.rayons.map((_, k) => img(`sumo/glace_${k}.webp?v=2`).then((i) => { IMG.glace[k] = i; }))]);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de la banquise introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }
  // le bord de la banquise à l'étape k, dans la direction (x, y)
  function bord(k, x, y) {
    const B = IMG.d.bords[k], n = B.length;
    let a = Math.atan2(y, x); if (a < 0) a += TAU;
    const u = a / TAU * n, i = Math.floor(u) % n, f = u - Math.floor(u);
    return B[i] * (1 - f) + B[(i + 1) % n] * f;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, manche: 0, but: 2, niveau: 1, ordis: -1,
    glace: 0, tGlace: 0, fondu: 1, eclats: [], gerbes: [], bulles: [], morceaux: [],
    texte: null, sous: '', gagnant: null, secousse: 0, finDans: -1,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#sb-salle'), aideClavier = $('#sb-souris');
  const touches = new Set();

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, x: 0, y: 0, a: Math.PI, vx: 0, vy: 0, jx: 0, jy: 0, vivant: true, cd: 0, charge: 0, tombe: -1, z: 0,
      fr: 0, joie: false, manches: 0, dernierChoc: null, tChoc: 0, st: { chutes: 0, elim: 0, charges: 0 },
      ia: { t: 0, react: 0, sens: 1 } };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const vivants = () => P_.filter((P) => P.vivant);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') { majOrdisDefaut(); vitrine(); }
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    for (const P of P_) if (P.j === j) { P.j = null; P.nom = 'Ordi'; }
    if (S.phase === 'jeu' && !P_.some((P) => P.j)) terminer();
    if (S.phase === 'salle') { majOrdisDefaut(); vitrine(); }
    majSalle(); majManettes();
  }
  function majOrdisDefaut() {
    const n = joueurs.length;
    S.ordis = n <= 1 ? 3 : n === 2 ? 2 : n === 3 ? 1 : 0;
    document.querySelectorAll('#sb-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#sb-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#sb-format').textContent = !n ? 'En attente des joueurs…' : `${tot} lutteur${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    const etape = S.phase === 'jeu' ? (!P ? 'regarde' : !P.vivant ? 'eau' : S.etape) : S.phase;
    return {
      t: 'ecran', jeu: 'sumo', phase: S.phase, etape, nb: joueurs.length,
      manches: P ? P.manches : 0, but: S.but, manche: S.manche, glace: S.glace,
      gagnant: S.gagnant ? S.gagnant.nom : '',
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'sb', ev, ...x }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    S.phase = 'jeu'; S.manche = 0;
    nouvelleManche();
  }
  function placer() {
    const n = P_.length, a0 = rnd(0, TAU);
    P_.forEach((P, i) => {
      const a = a0 + i * TAU / n, r = 2.6;
      Object.assign(P, { vivant: true, cd: 0, charge: 0, tombe: -1, z: 0, joie: false, vx: 0, vy: 0, jx: 0, jy: 0, dernierChoc: null });
      P.x = Math.cos(a) * r; P.y = Math.sin(a) * r * .9;
      P.a = angleDe(-P.x, -P.y);
      P.ia.t = rnd(.3, 1); P.ia.react = rnd(.2, .8);
    });
  }
  function nouvelleManche() {
    S.manche++; S.gagnant = null; S.eclats = []; S.gerbes = []; S.bulles = []; S.morceaux = []; S.finDans = -1;
    S.glace = 0; S.tGlace = 0; S.fondu = 1; S.grince = false;
    placer();
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: 'PRÊTS ?', c: '#36e3ff', t: 0 };
    S.sous = 'Poussez les autres à l\'eau · joystick pour glisser, BOUM pour charger';
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'combat') { S.texte = { txt: 'POUSSEZ !', c: '#ffc21a', t: 0 }; S.sous = 'Le dernier sur la banquise gagne la manche · elle fond !'; SON.boum(); S.secousse = .25; }
    majManettes();
  }
  function finManche() {
    const v = vivants();
    S.gagnant = v.length === 1 ? v[0] : null;
    if (S.gagnant) { S.gagnant.manches++; S.gagnant.joie = true; signal(S.gagnant, 'gagne'); }
    S.texte = { txt: S.gagnant ? `${S.gagnant.nom.toUpperCase()} GAGNE LA MANCHE !` : 'TOUT LE MONDE À L\'EAU !', c: S.gagnant ? COULEURS[S.gagnant.slot] : '#fff', t: 0, petit: true, dur: 3.2 };
    S.sous = `Manche ${S.manche} · premier à ${S.but} manche${S.but > 1 ? 's' : ''}`;
    SON.fanfare();
    etape('manche');
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.manches - a.manches || b.st.elim - a.st.elim || a.st.chutes - b.st.chutes);
    const champion = classe[0];
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#36e3ff', '#ff3fb4', '#ffc21a', '#8b3dff', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffc21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.manches, affiche: `${P.manches} manche${P.manches > 1 ? 's' : ''}`, detail: `${P.st.elim} poussé${P.st.elim > 1 ? 's' : ''} à l'eau · ${P.st.chutes} plouf${P.st.chutes > 1 ? 's' : ''}` });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Roi de la banquise avec ${P.manches} manche${P.manches > 1 ? 's' : ''} !` : `${P.manches} manche${P.manches > 1 ? 's' : ''} · ${P.st.elim} poussé${P.st.elim > 1 ? 's' : ''} à l'eau` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- la charge -----
  function charger_(P) {
    if (!P.vivant || P.cd > 0 || S.etape !== 'combat' || S.phase !== 'jeu') return false;
    let [dx, dy] = dirDe(P.a);
    const m = Math.hypot(P.jx, P.jy);
    if (m > .25) { dx = P.jx / m; dy = P.jy / m; P.a = angleDe(dx, dy); }
    P.vx = dx * CHARGE + P.vx * .2; P.vy = dy * CHARGE + P.vy * .2;
    P.cd = RECHARGE; P.charge = T_CHARGE; P.st.charges++;
    for (let i = 0; i < 8; i++) poudre(P.x - dx * .3, P.y - dy * .3, '#ffffff');
    SONS.charge();
    signal(P, 'charge', { cd: RECHARGE });
    return true;
  }
  function poudre(x, y, c, v = 1.6) { S.eclats.push({ x, y, z: .05, vx: rnd(-v, v), vy: rnd(-v, v), vz: rnd(.5, 2.2), t: rnd(.3, .7), c }); }

  // ----- tomber à l'eau -----
  function tombe(P) {
    P.vivant = false; P.tombe = 0; P.z = 0; P.st.chutes++;
    const pousseur = P.dernierChoc && S.t - P.tChoc < 3 ? P.dernierChoc : null;
    if (pousseur && pousseur !== P) pousseur.st.elim++;
    S.bulles.push({ P, txt: 'PLOUF !', c: '#36e3ff', t: 0 });
    signal(P, 'plouf');
    if (pousseur) signal(pousseur, 'elimine', { nom: P.nom });
    majManettes();
  }

  // ----- l'ordinateur -----
  function ordi(P, dt) {
    const nv = NIVEAUX[S.niveau], ia = P.ia;
    if (S.etape !== 'combat') { P.jx = P.jy = 0; return; }
    ia.t -= dt; ia.react -= dt;
    const r = Math.hypot(P.x, P.y) || 1e-3, marge = bord(S.glace, P.x, P.y) - r;
    // trop près du bord : on revient vers le centre (et on charge pour se sauver si ça glisse dehors)
    const sort = (P.vx * P.x + P.vy * P.y) / r;
    if (marge < nv.prudence) {
      P.jx = -P.x / r; P.jy = -P.y / r;
      if (marge < .45 && sort > 1.2 && P.cd <= 0 && ia.react <= 0) { P.a = angleDe(P.jx, P.jy); charger_(P); ia.react = nv.react * 2; }
      return;
    }
    // la cible : l'adversaire le plus proche ; on se place entre lui et le centre, puis on charge vers l'extérieur
    let C = null, dC = Infinity;
    for (const Q of P_) { if (Q === P || !Q.vivant) continue; const d = Math.hypot(Q.x - P.x, Q.y - P.y); if (d < dC) { dC = d; C = Q; } }
    if (!C) { P.jx = P.jy = 0; return; }
    const rc = Math.hypot(C.x, C.y) || 1e-3, ux = C.x / rc, uy = C.y / rc;
    const bx = C.x - ux * 1.1, by = C.y - uy * 1.1;
    let mx = bx - P.x, my = by - P.y; const dm = Math.hypot(mx, my) || 1;
    mx /= dm; my /= dm;
    if (ia.t <= 0) { ia.sens = Math.random() < .5 ? -1 : 1; ia.t = rnd(.6, 1.6); }
    mx += -my * .25 * ia.sens; my += mx * .25 * ia.sens;
    const k = Math.hypot(mx, my) || 1; P.jx = mx / k * .9; P.jy = my / k * .9;
    // aligné (la cible est entre moi et le bord) et assez près : BOUM
    const vx = C.x - P.x, vy = C.y - P.y, d = Math.hypot(vx, vy) || 1;
    const alignement = (vx * ux + vy * uy) / d;
    if (d < nv.portee && alignement > nv.vise && P.cd <= 0 && ia.react <= 0) {
      P.jx = vx / d; P.jy = vy / d; charger_(P); ia.react = nv.react * rnd(1, 2.4);
    }
  }

  // ----- mise à jour -----
  function bouger(P, dt) {
    if (!P.vivant) {
      P.tombe += dt;
      P.vx *= Math.exp(-2.5 * dt); P.vy *= Math.exp(-2.5 * dt);
      P.x += P.vx * dt; P.y += P.vy * dt;
      const eau = IMG.d.eau, t = P.tombe - .12;
      const avant = P.z;
      P.z = t <= 0 ? 0 : Math.max(eau - 2.6, t < .3 ? -5 * t * t : eau - (t - .3) * 1.7 - .05);
      if (avant > eau && P.z <= eau) plouf(P);
      return;
    }
    const fige = S.etape === 'pret' || S.etape === 'manche';
    let jx = P.jx, jy = P.jy;
    if (P.j && P.j.souris) {
      jx = (touches.has('ArrowRight') || touches.has('KeyD') ? 1 : 0) - (touches.has('ArrowLeft') || touches.has('KeyA') || touches.has('KeyQ') ? 1 : 0);
      jy = (touches.has('ArrowUp') || touches.has('KeyW') || touches.has('KeyZ') ? 1 : 0) - (touches.has('ArrowDown') || touches.has('KeyS') ? 1 : 0);
      const m = Math.hypot(jx, jy); if (m > 1) { jx /= m; jy /= m; }
      P.jx = jx; P.jy = jy;
    }
    if (fige) jx = jy = 0;
    const m = Math.hypot(jx, jy);
    // la glace : on accélère doucement, on freine à peine
    const v = Math.hypot(P.vx, P.vy);
    if (m > .05) {
      const ax = jx * ACC, ay = jy * ACC;
      P.vx += ax * dt; P.vy += ay * dt;
      const v2 = Math.hypot(P.vx, P.vy), lim = P.charge > 0 ? CHARGE : Math.max(VMAX, v);
      if (v2 > lim) { P.vx *= lim / v2; P.vy *= lim / v2; }
    }
    const fr = Math.exp(-(P.charge > 0 ? .3 : v > VMAX ? 2.2 : FROT) * dt);
    P.vx *= fr; P.vy *= fr;
    if (fige) { P.vx *= .8; P.vy *= .8; }
    P.x += P.vx * dt; P.y += P.vy * dt;
    if (P.charge <= 0) {
      if (m > .3) P.a = angleDe(jx, jy);
      else if (v > .6) P.a = angleDe(P.vx, P.vy);
    }
    // le bord
    const r = Math.hypot(P.x, P.y);
    if (S.phase === 'jeu' && r > bord(S.glace, P.x, P.y) + .06) tombe(P);
  }
  function chocs() {
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const a = P_[i], b = P_[k]; if (!a.vivant || !b.vivant) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= 2 * R_J || d < 1e-4) continue;
      const nx = dx / d, ny = dy / d;
      const e = (2 * R_J - d) / 2; a.x -= nx * e; a.y -= ny * e; b.x += nx * e; b.y += ny * e;
      const vr = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vr >= 0) continue;
      const ma = a.charge > 0 ? MASSE_CHARGE : 1, mb = b.charge > 0 ? MASSE_CHARGE : 1;
      const j = -(1 + .9) * vr / (1 / ma + 1 / mb);
      a.vx -= j / ma * nx; a.vy -= j / ma * ny; b.vx += j / mb * nx; b.vy += j / mb * ny;
      // la charge envoie valser un peu plus fort
      if (a.charge > 0 && b.charge <= 0) { b.vx += nx * 2.2; b.vy += ny * 2.2; }
      if (b.charge > 0 && a.charge <= 0) { a.vx -= nx * 2.2; a.vy -= ny * 2.2; }
      a.dernierChoc = b; b.dernierChoc = a; a.tChoc = b.tChoc = S.t;
      const fort = -vr;
      if (fort > 1.2 && S.phase === 'jeu') {
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        for (let q = 0; q < Math.min(16, 4 + fort * 2); q++) S.eclats.push({ x: cx, y: cy, z: .9, vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(0, 3), t: rnd(.25, .5), c: pick(['#ffffff', '#ffc21a', COULEURS[a.slot], COULEURS[b.slot]]) });
        if (fort > 3) { S.bulles.push({ P: a.charge > 0 ? b : a, txt: 'BOUM !', c: '#ffc21a', t: 0, choc: true }); S.secousse = Math.min(.3, fort * .04); }
        SONS.choc(fort > 4 ? .8 : 1.1);
        if (fort > 2.5) { signal(a, 'choc'); signal(b, 'choc'); }
      }
    }
  }
  function plouf(P) {
    SON.plouf(); S.secousse = Math.max(S.secousse, .12);
    S.gerbes.push({ x: P.x, y: P.y, t: 0 });
    for (let i = 0; i < 26; i++) {
      const a = rnd(0, TAU), v = rnd(.6, 2.6);
      S.eclats.push({ x: P.x, y: P.y, z: IMG.d.eau, sol: IMG.d.eau, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(2.5, 5.5), t: rnd(.5, .9), c: pick(['#bff4ff', '#ffffff', '#7fd8ff']) });
    }
  }
  function fondre() {
    if (S.glace >= IMG.d.rayons.length - 1) return;
    const k = S.glace;
    S.glace++; S.fondu = 0; S.tGlace = 0;
    SONS.craque(); S.secousse = .3;
    S.texte = { txt: 'CRAAAC !', c: '#bff4ff', t: 0, petit: true, dur: 1.2 };
    // des morceaux de glace se détachent tout autour et coulent
    const n = 40;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + rnd(-.04, .04), r0 = bord(S.glace, Math.cos(a), Math.sin(a)), r1 = bord(k, Math.cos(a), Math.sin(a));
      const r = rnd(r0, r1);
      S.morceaux.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z: 0, vz: rnd(-.2, .4), vx: Math.cos(a) * rnd(.2, .9), vy: Math.sin(a) * rnd(.2, .9), s: rnd(.07, .15) * (r1 - r0 + .5), rot: rnd(0, TAU), t: 0 });
    }
    for (const P of P_) if (P.vivant && Math.hypot(P.x, P.y) > bord(S.glace, P.x, P.y) - .1) signal(P, 'bord');
    majManettes();
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.charge = Math.max(0, P.charge - dt);
      if (!humain(P) && P.vivant) ordi(P, dt);
      bouger(P, dt);
      const v = Math.hypot(P.vx, P.vy);
      P.fr = (P.fr + dt * (3 + 6 * Math.min(1.2, v / VMAX)) / 4) % 1;
    }
    chocs();
    if (S.etape === 'pret') {
      const r = Math.ceil(3 - S.tE);
      if (r !== S.tBip && r > 0) { S.tBip = r; SON.bip(440); }
      if (S.tE >= 3) etape('combat');
    } else if (S.etape === 'combat') {
      S.tGlace += dt;
      if (S.glace < IMG.d.rayons.length - 1) {
        if (S.tGlace > T_ETAPE - ALERTE && !S.grince) { S.grince = true; SONS.grince(); }
        if (S.tGlace >= T_ETAPE) { S.grince = false; fondre(); }
      }
      if (vivants().length <= 1 && S.finDans < 0) S.finDans = 1.1;
      if (S.finDans >= 0) { S.finDans -= dt; if (S.finDans < 0) finManche(); }
    } else if (S.etape === 'manche') {
      if (S.tE >= 3.6) {
        if (S.gagnant && S.gagnant.manches >= S.but) terminer();
        else nouvelleManche();
      }
    }
    S.fondu = Math.min(1, S.fondu + dt / .35);
    animer(dt);
  }
  function animer(dt) {
    const eau = IMG.d ? IMG.d.eau : -.4;
    for (const e of S.eclats) { e.vz -= 11 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z = Math.max(e.sol ?? 0, e.z + e.vz * dt); e.t -= dt; }
    S.eclats = S.eclats.filter((e) => e.t > 0);
    for (const m of S.morceaux) { m.t += dt; m.vz -= 4 * dt; m.z = Math.max(eau - .8, m.z + m.vz * dt); m.x += m.vx * dt; m.y += m.vy * dt; m.rot += dt * .8; }
    S.morceaux = S.morceaux.filter((m) => m.t < 2.4);
    for (const gb of S.gerbes) gb.t += dt;
    S.gerbes = S.gerbes.filter((gb) => gb.t < 1.6);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.2);
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  function cadre(P, d) {
    // les gestes en durée (s) ou en phase (0..1), quel que soit le nombre d'images rendues
    const boucle = (a, duree, dec = 0) => ((S.t / duree + dec) % 1) * d.nb[a];
    const une = (a, u) => Math.min(d.nb[a] - 1, Math.max(0, u) * d.nb[a]);
    let anim = 'attente', fr = boucle('attente', 1.33, P.slot / 4);
    if (!P.vivant) { anim = 'chute'; fr = une('chute', P.tombe / .54); }
    else if (P.joie) { anim = 'joie'; fr = boucle('joie', .9); }
    else if (P.charge > 0) { anim = 'pousse'; fr = une('pousse', (1 - P.charge / T_CHARGE) * 1.33); }
    else if (Math.hypot(P.vx, P.vy) > .5 || Math.hypot(P.jx, P.jy) > .3) { anim = 'glisse'; fr = P.fr * d.nb.glisse; }
    const n = d.nb[anim], dirs = d.dirs[anim];
    const k = dirs > 1 ? ((Math.round(P.a / (Math.PI / 4)) % 8) + 8) % 8 : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % n).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const pl = plancheDe('sumo', P.slot); if (!pl) return;
    const d = pl.meta;
    const p = proj(P.x, P.y, P.z);
    const eau = IMG.d.eau;
    // anneau de couleur sur la glace
    if (P.vivant) {
      const s = proj(P.x, P.y, 0);
      g.save(); g.globalAlpha = .9;
      g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, s.k * .055);
      g.beginPath(); g.ellipse(s.x, s.y, s.k * .5, s.k * .5 * .62, 0, 0, TAU); g.stroke();
      if (P.cd <= 0 && S.etape === 'combat') { g.globalAlpha = .35 + .25 * Math.sin(S.t * 6); g.lineWidth = Math.max(1.5, s.k * .025); g.beginPath(); g.ellipse(s.x, s.y, s.k * .62, s.k * .62 * .62, 0, 0, TAU); g.stroke(); }
      g.restore();
    }
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = ech * d.prof / p.zc;
    g.save();
    if (!P.vivant && P.z < 0) {
      // dans l'eau : on ne voit que ce qui dépasse
      const w = proj(P.x, P.y, eau);
      g.beginPath(); g.rect(0, 0, W, w.y); g.clip();
    }
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom || (!P.vivant && P.tombe > 1)) return;
    const t = proj(P.x, P.y, 2.25 + P.z);
    const fs = Math.max(11, Math.min(20, t.k * .2));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.globalAlpha = P.vivant ? .95 : .5;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
    g.globalAlpha = 1;
  }
  function chemin(k, z, dec = 0) {
    const B = IMG.d.bords[k], n = B.length;
    g.beginPath();
    for (let i = 0; i <= n; i++) { const a = i / n * TAU, r = B[i % n] + dec, p = proj(Math.cos(a) * r, Math.sin(a) * r, z); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); }
    g.closePath();
  }
  function dessinerGlace() {
    const k = S.glace, img = IMG.glace[k];
    const al = S.etape === 'combat' && k < IMG.d.rayons.length - 1 ? borne((S.tGlace - (T_ETAPE - ALERTE)) / ALERTE, 0, 1) : 0;
    const tr = al > 0 ? Math.sin(S.t * 60) * al * H * .0025 : 0;
    if (S.fondu < 1 && IMG.glace[k - 1]) { g.globalAlpha = 1 - S.fondu; g.drawImage(IMG.glace[k - 1], ox, oy, CAM.W * ech, CAM.H * ech); g.globalAlpha = 1; }
    if (img) { g.globalAlpha = S.fondu; g.drawImage(img, ox + tr, oy, CAM.W * ech, CAM.H * ech); g.globalAlpha = 1; }
    // l'alerte : la partie qui va fondre clignote, des fissures apparaissent
    if (al > 0) {
      g.save();
      chemin(k, .004); chemin(k + 1, .004, -.02); g.fillStyle = `rgba(30,90,200,${(.18 + .18 * Math.sin(S.t * 14)) * al})`; g.fill('evenodd');
      chemin(k + 1, .006, -.02);
      g.strokeStyle = `rgba(255,255,255,${.5 + .5 * al})`; g.lineWidth = Math.max(1.5, H * .003); g.setLineDash([H * .012, H * .008]); g.lineDashOffset = -S.t * H * .03; g.stroke();
      g.restore();
    }
  }
  function dessinerMorceaux(devant) {
    const eau = IMG.d.eau;
    for (const m of S.morceaux) {
      if ((m.y < 0) !== devant) continue;
      const p = proj(m.x, m.y, m.z), w = proj(m.x, m.y, eau);
      const a = Math.min(1, (2.4 - m.t) * 1.5);
      g.save(); g.globalAlpha = a;
      if (m.z < eau + .1) { g.beginPath(); g.rect(0, 0, W, w.y); g.clip(); }
      g.translate(p.x, p.y); g.rotate(m.rot);
      const r = m.s * p.k;
      g.fillStyle = '#f4f9ff'; g.strokeStyle = '#5fd6f7'; g.lineWidth = Math.max(1, r * .18);
      g.beginPath(); g.moveTo(-r, -r * .3); g.lineTo(-r * .2, -r * .55); g.lineTo(r, -r * .2); g.lineTo(r * .7, r * .35); g.lineTo(-r * .6, r * .4); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
  }
  function dessinerEau() {
    const eau = IMG.d.eau;
    for (const gb of S.gerbes) {
      const p = proj(gb.x, gb.y, eau), a = 1 - gb.t / 1.6;
      g.save(); g.strokeStyle = `rgba(200,245,255,${a})`;
      for (let i = 0; i < 3; i++) {
        const r = p.k * (.3 + gb.t * (1.1 + i * .5));
        g.lineWidth = Math.max(1, p.k * .05 * a); g.beginPath(); g.ellipse(p.x, p.y, r, r * .55, 0, 0, TAU); g.stroke();
      }
      g.restore();
    }
  }
  function dessinerEclats() {
    g.save();
    for (const e of S.eclats) {
      const p = proj(e.x, e.y, e.z); g.globalAlpha = Math.min(1, e.t * 3); g.fillStyle = e.c;
      const r = Math.max(1.5, p.k * .035); g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    }
    g.restore();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#0d0622'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement de la banquise…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    dessinerEau();
    // ceux qui tombent derrière la banquise passent sous son bord
    const ordre = [...P_].sort((a, b) => b.y - a.y);
    ordre.filter((P) => !P.vivant && P.y > 0).forEach(dessinerP);
    dessinerMorceaux(false);
    dessinerGlace();
    ordre.filter((P) => P.vivant || P.y <= 0).forEach(dessinerP);
    dessinerMorceaux(true);
    dessinerEclats();
    P_.forEach(etiquette);
    g.restore();
  }
  function etoile(cx, cy, R, c) {
    g.fillStyle = c; g.beginPath();
    for (let q = 0; q < 10; q++) { const r = q % 2 ? R * .44 : R, a = -Math.PI / 2 + q * Math.PI / 5; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath(); g.fill();
  }
  function cartes() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const places = [[0, 0], [1, 0], [0, 1], [1, 1]];
    P_.forEach((P, i) => {
      const [c, l] = places[i];
      const w = u * 28, h = u * 10.5;
      const x = c ? W - w - W * .02 : W * .02, y = u * 3 + l * (h + u * 2);
      g.save();
      g.globalAlpha = P.vivant ? 1 : .55;
      g.fillStyle = '#0d0622e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = !P.vivant ? 'ko' : P.joie ? 'joie' : P.charge > 0 ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      g.font = `800 ${u * 1.8}px Nunito, sans-serif`;
      if (S.phase === 'jeu') {
        if (!P.vivant) { g.fillStyle = '#7fd8ff'; g.fillText('À L\'EAU !', x + u * 11.4, y + h * .68); }
        else {
          // la charge : prête ou en recharge
          const k = 1 - P.cd / RECHARGE, bx = x + u * 11.4, bw = u * 11, by = y + h * .62;
          g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
          g.fillStyle = k >= 1 ? '#ffc21a' : '#8b3dff'; g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * k), u * 1.3, u * .65); g.fill();
        }
      }
      for (let q = 0; q < S.but; q++) etoile(x + w - u * 2.4 - q * u * 2.8, y + h * .32, u * 1.15, q < P.manches ? '#ffc21a' : '#ffffff22');
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) {
      const P = b.P, p = proj(P.x, P.y, (P.vivant ? 2.7 : 1.2) + b.t * .9), a = Math.min(1, (1.2 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * (b.choc ? 3.2 : 4.2)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#0d0622'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    if (S.phase === 'jeu') {
      // bandeau du haut : la manche et la fonte
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      const txt = `MANCHE ${S.manche}`;
      const tw = Math.max(g.measureText(txt).width + u * 4, u * 22);
      const y0 = H - u * 18;
      g.fillStyle = '#0d0622e6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, y0, tw, u * 7.4, u * 2.4); g.fill();
      g.fillStyle = '#36e3ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, y0 + u * 2.6);
      const der = S.glace >= IMG.d.rayons.length - 1;
      const k = der ? 1 : S.etape === 'combat' ? S.tGlace / T_ETAPE : 0;
      const bw = tw - u * 4, bx = W / 2 - bw / 2, by = y0 + u * 4.6;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
      g.fillStyle = k > 1 - ALERTE / T_ETAPE && !der ? (Math.floor(S.t * 8) % 2 ? '#ff3fb4' : '#bff4ff') : '#5fd6f7';
      g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * (der ? 1 : 1 - k)), u * 1.3, u * .65); g.fill();
    }
    if (S.phase === 'jeu' && S.etape === 'pret') {
      const r = Math.max(1, Math.ceil(3 - S.tE)), f = (3 - S.tE) % 1;
      g.save(); g.globalAlpha = .9; g.translate(W / 2, H * .5); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 22}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#0d0622'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#36e3ff'; g.fillText(r, 0, 0); g.restore();
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, S.etape === 'pret' ? H * .24 : H * .34); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#0d0622'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#0d0622d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sous, W / 2, H - u * 6);
    }
  }
  function effets(dt) {
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else {
      S.t += dt;
      if (IMG.pret) {
        for (const P of P_) if (!P.vivant) bouger(P, dt);
        if (S.phase === 'salle') vitrineAnim(dt);
        animer(dt);
      }
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : les lutteurs s'échauffent en glissant sur la banquise
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    P_ = [0, 1, 2, 3].slice(0, n).map((s, i) => { const P = nouveauP(null, s, ''); const a = Math.PI / 4 + i * Math.PI / 2; P.x = Math.cos(a) * 2.2; P.y = Math.sin(a) * 2; P.a = angleDe(-P.x, -P.y); P.ia.t = rnd(0, 2); return P; });
  }
  function vitrineAnim(dt) {
    for (const P of P_) {
      P.ia.t -= dt;
      if (P.ia.t <= 0) { P.ia.t = rnd(1.5, 3); const a = rnd(0, TAU), r = rnd(.8, 2.6); P.ia.but = [Math.cos(a) * r, Math.sin(a) * r * .9]; }
      if (P.ia.but) {
        const dx = P.ia.but[0] - P.x, dy = P.ia.but[1] - P.y, d = Math.hypot(dx, dy);
        P.jx = d > .3 ? dx / d * .55 : 0; P.jy = d > .3 ? dy / d * .55 : 0;
      }
      bouger(P, dt);
      const v = Math.hypot(P.vx, P.vy);
      P.fr = (P.fr + dt * (3 + 6 * Math.min(1.2, v / VMAX)) / 4) % 1;
    }
    chocs();
  }

  // ----- boutons télé -----
  $('#sb-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#sb-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#sb-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('but', (v) => { S.but = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    if (e.code === 'Space') { const P = P_.find((Q) => Q.j && Q.j.souris); if (P) charger_(P); }
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'sumo',
    debug: { S, IMG, proj, bord, get P() { return P_; }, charger: charger_, fondre },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.eclats = []; S.morceaux = []; S.gerbes = []; S.glace = 0; S.fondu = 1;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      majOrdisDefaut(); vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; touches.clear();
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'joy' && P) { P.jx = borne(+d.x || 0, -1, 1); P.jy = borne(+d.y || 0, -1, 1); }
      else if (d.t === 'boum' && P) charger_(P);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
