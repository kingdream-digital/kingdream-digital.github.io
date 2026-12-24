// ZONE LASER : une arène hexagonale de nuit (rendue dans Blender), des pistolets laser.
// 1) Pendant 5 secondes, chacun se déplace en secret : seul son téléphone montre où il est.
// 2) Révélation : tout le monde apparaît sur la télé, pistolet en main. Les lasers rebondissent
//    une fois sur les murs. 3 vies, la zone se réduit, le dernier debout gagne la manche.
// Joystick + bouton FEU sur le téléphone ; l'ordinateur complète la partie.
// Images pré-rendues (arène, mascottes en 8 directions) : Canvas 2D, marche sans 3D.
import { $, COULEURS, rnd, pick, SON, audio, majSon } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=12';
import { plancheDe } from './perso.js?v=13';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

// Arène : hexagone à pointes gauche/droite, rayon RH (mètres). A = apothème (centre -> milieu d'un mur).
const RH = 5.9, A = RH * Math.cos(Math.PI / 6);
const A_MUR = A - .08, A_JOUEUR = A - .42, Z_MIN = 1.75;
const NORM = [30, 90, 150].map((d) => [Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)]);
const VITESSE = 3.4, R_JOUEUR = .42, PV = 4, RECHARGE = .65;
const CACHE = 5, REVELE = 1.4;
const NIVEAUX = [{ nom: 'Facile', err: .34, react: 1.05, tourne: 3 }, { nom: 'Normal', err: .22, react: .7, tourne: 4.5 }, { nom: 'Fort', err: .12, react: .42, tourne: 7 }];
const ANIMS = ['attente', 'course', 'tir', 'joie', 'ko'];

// Caméra du rendu Blender (mêmes valeurs que la scène)
const CAM = { oeil: [0, -11.5, 13.85], cible: [0, .43, 0], lens: 29, sensor: 36, W: 2560, H: 1440 };
const BASE = (() => {
  const [ex, ey, ez] = CAM.oeil, [tx, ty, tz] = CAM.cible;
  let f = [tx - ex, ty - ey, tz - ez]; const n = Math.hypot(...f); f = f.map((v) => v / n);
  let r = [f[1], -f[0], 0]; const m = Math.hypot(...r); r = r.map((v) => v / m);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u, fx: CAM.lens / CAM.sensor * CAM.W };
})();
function versImage(x, y, z) {
  const d = [x - CAM.oeil[0], y - CAM.oeil[1], z - CAM.oeil[2]];
  const { f, r, u, fx } = BASE;
  const zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  return { x: CAM.W / 2 + fx * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / zc, y: CAM.H / 2 - fx * (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / zc, zc };
}
// distance « hexagonale » : la plus grande projection sur les normales des murs
const hexDist = (x, y) => Math.max(...NORM.map(([a, b]) => Math.abs(a * x + b * y)));
function dansHex(P, a, cx = 0, cy = 0) {
  for (let k = 0; k < 2; k++) for (const [nx, ny] of NORM) {
    const v = nx * (P.x - cx) + ny * (P.y - cy);
    if (Math.abs(v) > a) { const e = (Math.abs(v) - a) * Math.sign(v); P.x -= nx * e; P.y -= ny * e; }
  }
}
function coinsHex(a, cx = 0, cy = 0) {
  const r = a / Math.cos(Math.PI / 6);
  return Array.from({ length: 6 }, (_, i) => [cx + r * Math.cos(i * Math.PI / 3), cy + r * Math.sin(i * Math.PI / 3)]);
}
// rayon contre les murs : distance et normale du mur touché
function rayonMur(px, py, dx, dy, a) {
  let t = Infinity, n = null;
  for (const [nx, ny] of NORM) for (const s of [1, -1]) {
    const dn = (dx * nx + dy * ny) * s;
    if (dn > 1e-6) { const ti = (a - (px * nx + py * ny) * s) / dn; if (ti >= 0 && ti < t) { t = ti; n = [nx * s, ny * s]; } }
  }
  return { t, n };
}
function rayonRond(px, py, dx, dy, cx, cy, r) {
  const ox = px - cx, oy = py - cy, b = ox * dx + oy * dy, c = ox * ox + oy * oy - r * r, d = b * b - c;
  if (d < 0) return null;
  if (c <= 0) return 0;                       // départ déjà dans le cercle (adversaire collé au canon)
  const t = -b - Math.sqrt(d);
  return t >= 0 ? t : null;
}
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond de l'arène
const angleDe = (dx, dy) => Math.atan2(-dx, dy);
const ecartAngle = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

export function creerLaser(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#05070d center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  let W = 0, H = 0, ech = 1, ox = 0, oy = 0;
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
    ech = Math.max(W / CAM.W, H / CAM.H); ox = (W - CAM.W * ech) / 2; oy = (H - CAM.H * ech) / 2;
  }
  addEventListener('resize', taille); taille();
  const proj = (x, y, z) => { const p = versImage(x, y, z); return { x: ox + p.x * ech, y: oy + p.y * ech, k: ech * BASE.fx / p.zc, zc: p.zc }; };

  // ----- images -----
  const IMG = { pret: false, erreur: '', d: null, avant: null, sp: {} };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    const imgSp = (nom) => img(`laser/${nom}.webp?v=11`).catch(() => img(`laser/${nom}.png?v=11`));
    chargement = fetch('laser/donnees.json?v=11').then((r) => r.json()).then((d) => {
      IMG.d = d;
      fond.style.backgroundImage = 'url(laser/fond.jpg?v=11)';
      const t = [img('laser/fond.jpg?v=11'), img('laser/avant.png?v=11').then((i) => { IMG.avant = i; })];
      return Promise.all(t);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de l\'arène introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, manche: 0, but: 2, niveau: 1, ordis: -1,
    zone: { cx: 0, cy: 0, Z: A_JOUEUR + .4, c0: [0, 0], c1: [0, 0] }, tirs: [], eclats: [], bulles: [],
    texte: null, sous: '', gagnant: null, secousse: 0, finDans: -1, journal: [], tPos: 0, tBip: 0,
  };
  const joueurs = [];     // humains présents
  let P_ = [];            // tous les combattants (humains et ordinateurs)
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#lz-salle'), aideClavier = $('#lz-souris');
  const touches = new Set();

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, x: 0, y: 0, a: Math.PI, vx: 0, vy: 0, jx: 0, jy: 0, pv: PV, vivant: true, inv: 0, cd: 0, hors: 0,
      tirT: 0, tKo: 0, fr: 0, joie: false, manches: 0, st: { tirs: 0, touches: 0, elim: 0 }, ia: { t: 0, sens: 1, cible: null, react: 0, but: [0, 0] } };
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
    document.querySelectorAll('#lz-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#lz-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#lz-format').textContent = !n ? 'En attente des joueurs…' : `${tot} combattant${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    let etape = S.phase === 'jeu' ? (!P ? 'regarde' : !P.vivant ? 'mort' : S.etape) : S.phase;
    return {
      t: 'ecran', jeu: 'laser', phase: S.phase, etape, nb: joueurs.length,
      pv: P ? P.pv : PV, pvMax: PV, manches: P ? P.manches : 0, but: S.but, manche: S.manche,
      reste: S.etape === 'cache' ? Math.max(0, Math.ceil(CACHE - S.tE)) : 0,
      gagnant: S.gagnant ? S.gagnant.nom : '',
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'la', ev }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    S.phase = 'jeu'; S.manche = 0; S.journal = [];
    nouvelleManche();
  }
  function nouvelleManche() {
    S.manche++; S.gagnant = null; S.tirs = []; S.eclats = []; S.bulles = []; S.finDans = -1; S.subite = false;
    const places = [];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; places.push([Math.cos(a) * 3.3, Math.sin(a) * 3.3]); }
    places.sort(() => Math.random() - .5);
    P_.forEach((P, i) => {
      Object.assign(P, { pv: PV, vivant: true, inv: 0, cd: 0, hors: 0, tirT: 0, tKo: 0, joie: false, vx: 0, vy: 0, jx: 0, jy: 0 });
      P.x = places[i][0] + rnd(-.6, .6); P.y = places[i][1] + rnd(-.6, .6);
      P.a = angleDe(-P.x, -P.y);
      P.ia.but = [rnd(-3, 3), rnd(-3, 3)]; P.ia.t = rnd(.5, 1.5);
    });
    const ca = rnd(0, TAU), cr = rnd(0, 1.3);
    S.zone = { cx: 0, cy: 0, Z: A_JOUEUR + .4, c0: [0, 0], c1: [Math.cos(ca) * cr, Math.sin(ca) * cr] };
    S.etape = 'cache'; S.tE = 0; S.tBip = 0;
    S.texte = { txt: 'CACHEZ-VOUS !', c: '#36e3ff', t: 0 };
    S.sous = 'Déplacez-vous en secret avec votre téléphone : la télé ne vous voit pas !';
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'revele') {
      S.texte = { txt: 'LES VOILÀ !', c: '#ffd34d', t: 0 }; S.sous = '';
      SON.boum(); S.secousse = .3;
      for (const P of P_) { P.jx = P.jy = 0; P.vx = P.vy = 0; for (let i = 0; i < 14; i++) eclat(P.x, P.y, rnd(.2, 1.6), COULEURS[P.slot], 3); }
    }
    if (e === 'combat') { S.texte = { txt: 'FEU !', c: '#ff3d9a', t: 0 }; S.sous = 'Le dernier debout gagne la manche · la zone se réduit !'; SON.bip(880); }
    majManettes();
  }
  function finManche() {
    const v = vivants();
    S.gagnant = v.length === 1 ? v[0] : null;
    if (S.gagnant) { S.gagnant.manches++; S.gagnant.joie = true; signal(S.gagnant, 'gagne'); }
    S.texte = { txt: S.gagnant ? `${S.gagnant.nom.toUpperCase()} GAGNE LA MANCHE !` : 'ÉGALITÉ !', c: S.gagnant ? COULEURS[S.gagnant.slot] : '#fff', t: 0, petit: true, dur: 3.2 };
    S.sous = `Manche ${S.manche} · premier à ${S.but} manche${S.but > 1 ? 's' : ''}`;
    SON.fanfare();
    etape('manche');
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.manches - a.manches || b.st.elim - a.st.elim || b.st.touches - a.st.touches);
    const champion = classe[0];
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#36e3ff', '#ff3d9a', '#ffd34d', '#58c25e', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffd34d', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.manches, affiche: `${P.manches} manche${P.manches > 1 ? 's' : ''}`, detail: `${P.st.elim} élimination${P.st.elim > 1 ? 's' : ''} · ${P.st.touches} tir${P.st.touches > 1 ? 's' : ''} au but` });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Champion de l'arène avec ${P.manches} manche${P.manches > 1 ? 's' : ''} !` : `${P.manches} manche${P.manches > 1 ? 's' : ''} · ${P.st.elim} élimination${P.st.elim > 1 ? 's' : ''}` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- tirs -----
  function tirer(P) {
    if (!P.vivant || P.cd > 0 || S.etape !== 'combat' || S.phase !== 'jeu') return false;
    P.cd = RECHARGE; P.tirT = .25; P.st.tirs++;
    let a = P.a;
    // un peu d'aide à la visée pour les humains : on se cale sur l'adversaire le plus proche de la ligne
    if (P.j) {
      let mieux = null, dm = .25;
      for (const Q of P_) {
        if (Q === P || !Q.vivant) continue;
        const d = Math.abs(ecartAngle(a, angleDe(Q.x - P.x, Q.y - P.y)));
        if (d < dm && Math.hypot(Q.x - P.x, Q.y - P.y) < 11) { dm = d; mieux = Q; }
      }
      if (mieux) a = angleDe(mieux.x - P.x, mieux.y - P.y);
      P.a = a;
    }
    const b = bouche();
    const [fx, fy] = dirDe(a), rx = fy, ry = -fx;   // devant, à droite
    let x = P.x + fx * b[1] * .85 + rx * b[0], y = P.y + fy * b[1] * .85 + ry * b[0];
    if (hexDist(x, y) > A_MUR - .05) { x = P.x; y = P.y; }
    const z = b[2];
    let dx = fx, dy = fy;
    const pts = [[x, y, z]];
    for (let seg = 0; seg < 2; seg++) {
      const m = rayonMur(x, y, dx, dy, A_MUR);
      let tHit = m.t, cible = null;
      for (const Q of P_) {
        if (!Q.vivant || Q.inv > 0 || (seg === 0 && Q === P)) continue;
        const t = rayonRond(x, y, dx, dy, Q.x, Q.y, R_JOUEUR);
        if (t !== null && t < tHit) { tHit = t; cible = Q; }
      }
      x += dx * tHit; y += dy * tHit; pts.push([x, y, z]);
      if (cible) { touche(cible, P, dx, dy); break; }
      for (let i = 0; i < 8; i++) eclat(x, y, z, COULEURS[P.slot], 2.5);
      const dn = dx * m.n[0] + dy * m.n[1];
      dx -= 2 * dn * m.n[0]; dy -= 2 * dn * m.n[1];
      x -= m.n[0] * .01; y -= m.n[1] * .01;
    }
    S.tirs.push({ pts, c: COULEURS[P.slot], t: 0 });
    SON.laser();
    return true;
  }
  function touche(Q, P, dx, dy) {
    Q.pv--; Q.inv = .8; Q.hors = 0;
    Q.x += dx * .5; Q.y += dy * .5; dansHex(Q, A_JOUEUR);
    P.st.touches++;
    for (let i = 0; i < 18; i++) eclat(Q.x, Q.y, rnd(.6, 1.4), i % 2 ? COULEURS[P.slot] : '#ffffff', 4);
    SON.zap();
    S.bulles.push({ P: Q, txt: Q.pv > 0 ? '-1' : 'ÉLIMINÉ !', c: Q.pv > 0 ? '#ff5e5e' : '#ffd34d', t: 0 });
    signal(Q, 'touche');
    if (Q.pv <= 0) elimine(Q, P); else majManettes();
  }
  function elimine(Q, P) {
    Q.vivant = false; Q.tKo = 0; Q.pv = 0;
    if (P && P !== Q) P.st.elim++;
    S.secousse = .35; SON.boum();
    S.journal.push(`${Q.nom} éliminé par ${P ? P.nom : 'la zone'}`);
    signal(Q, 'ko');
    majManettes();
  }
  function eclat(x, y, z, c, v) {
    S.eclats.push({ x, y, z, vx: rnd(-v, v), vy: rnd(-v, v), vz: rnd(0, v * 1.2), t: rnd(.3, .7), c });
  }

  // ----- l'ordinateur -----
  function ordi(P, dt) {
    const nv = NIVEAUX[S.niveau], ia = P.ia;
    ia.t -= dt;
    if (S.etape === 'cache') {
      if (ia.t <= 0 || Math.hypot(ia.but[0] - P.x, ia.but[1] - P.y) < .4) { ia.but = [rnd(-4, 4), rnd(-3.5, 3.5)]; ia.t = rnd(1, 2.5); }
      const dx = ia.but[0] - P.x, dy = ia.but[1] - P.y, d = Math.hypot(dx, dy) || 1;
      P.jx = dx / d * .8; P.jy = dy / d * .8; P.a = angleDe(dx, dy); return;
    }
    if (S.etape !== 'combat') { P.jx = P.jy = 0; return; }
    // cible : l'adversaire vivant le plus proche
    let C = null, dC = Infinity;
    for (const Q of P_) { if (Q === P || !Q.vivant) continue; const d = Math.hypot(Q.x - P.x, Q.y - P.y); if (d < dC) { dC = d; C = Q; } }
    if (!C) { P.jx = P.jy = 0; return; }
    if (ia.cible !== C) { ia.cible = C; ia.react = nv.react * rnd(.7, 1.3); }
    if (ia.t <= 0) { ia.sens = Math.random() < .5 ? -1 : 1; ia.t = rnd(1, 2.6); }
    const dx = C.x - P.x, dy = C.y - P.y, d = dC || 1;
    let mx = -dy / d * ia.sens * .75, my = dx / d * ia.sens * .75;           // pas chassés
    const dist = d < 3 ? -.6 : d > 5.5 ? .6 : 0;                               // distance de combat
    mx += dx / d * dist; my += dy / d * dist;
    // rester dans la zone (avec une marge)
    const z = S.zone, hz = hexDist(P.x - z.cx, P.y - z.cy);
    if (hz > z.Z - .7) { const kx = z.cx - P.x, ky = z.cy - P.y, k = Math.hypot(kx, ky) || 1; mx += kx / k * 1.4; my += ky / k * 1.4; }
    const m = Math.hypot(mx, my); if (m > 1) { mx /= m; my /= m; }
    P.jx = mx; P.jy = my;
    // viser : on tourne vers la cible avec un peu d'erreur, et on tire quand c'est aligné
    const vise = angleDe(dx, dy) + (ia.err || 0);
    const e = ecartAngle(P.a, vise);
    P.a += borne(e, -nv.tourne * dt, nv.tourne * dt);
    ia.react -= dt;
    if (ia.react <= 0 && P.cd <= 0 && Math.abs(e) < .1 && d < 11) {
      tirer(P);
      ia.err = rnd(-nv.err, nv.err) * (1 + d / 8);
      ia.react = nv.react * rnd(.6, 1.4);
    }
  }

  // ----- mise à jour -----
  function bouger(P, dt) {
    if (!P.vivant) { P.vx *= .9; P.vy *= .9; return; }
    const fige = S.etape === 'revele' || S.etape === 'manche';
    let jx = P.jx, jy = P.jy;
    if (P.j && P.j.souris) {
      jx = (touches.has('ArrowRight') || touches.has('KeyD') ? 1 : 0) - (touches.has('ArrowLeft') || touches.has('KeyA') || touches.has('KeyQ') ? 1 : 0);
      jy = (touches.has('ArrowUp') || touches.has('KeyW') || touches.has('KeyZ') ? 1 : 0) - (touches.has('ArrowDown') || touches.has('KeyS') ? 1 : 0);
      const m = Math.hypot(jx, jy); if (m > 1) { jx /= m; jy /= m; }
    }
    if (fige) jx = jy = 0;
    const m = Math.hypot(jx, jy);
    const tx = jx * VITESSE, ty = jy * VITESSE;
    const k = Math.min(1, dt * 12);
    P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
    P.x += P.vx * dt; P.y += P.vy * dt;
    if (P.j && m > .3 && P.tirT <= 0) P.a = angleDe(jx, jy);
    dansHex(P, A_JOUEUR);
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.inv = Math.max(0, P.inv - dt); P.tirT = Math.max(0, P.tirT - dt);
      if (!P.vivant) P.tKo += dt;
      if (!humain(P) && P.vivant) ordi(P, dt);
      bouger(P, dt);
      const v = Math.hypot(P.vx, P.vy);
      P.fr = v > .4 ? (P.fr + dt * 15 * Math.min(1.2, v / VITESSE) / 8) % 1 : 0;
    }
    // les combattants ne se traversent pas
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const a = P_[i], b = P_[k]; if (!a.vivant || !b.vivant) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d < .8 && d > 1e-4) { const e = (.8 - d) / 2; a.x -= dx / d * e; a.y -= dy / d * e; b.x += dx / d * e; b.y += dy / d * e; }
    }
    if (S.etape === 'cache') {
      // la position secrète de chacun, envoyée à son seul téléphone
      S.tPos += dt;
      if (S.tPos > .1) { S.tPos = 0; for (const P of P_) if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'lz', x: +(P.x / RH).toFixed(3), y: +(P.y / RH).toFixed(3), a: +P.a.toFixed(2) }); }
      const r = Math.ceil(CACHE - S.tE);
      if (r !== S.tBip && r > 0) { S.tBip = r; if (r <= 3) SON.bip(440); joueurs.forEach((j) => hote.envoyer(j, ecran(j))); }
      if (S.tE >= CACHE) etape('revele');
    } else if (S.etape === 'revele') {
      if (S.tE >= REVELE) etape('combat');
    } else if (S.etape === 'combat') {
      // la zone se réduit, en glissant vers un point au hasard
      const z = S.zone, u = borne((S.tE - 2) / 22, 0, 1);
      z.Z = lerp(A_JOUEUR + .4, Z_MIN, u); z.cx = lerp(z.c0[0], z.c1[0], u); z.cy = lerp(z.c0[1], z.c1[1], u);
      // mort subite : si personne ne tombe, la zone finit par se refermer complètement
      const u2 = borne((S.tE - 30) / 12, 0, 1);
      if (u2 > 0) {
        z.Z = lerp(Z_MIN, .25, u2);
        if (!S.subite) { S.subite = true; S.texte = { txt: 'MORT SUBITE !', c: '#ff3d5a', t: 0, petit: true, dur: 2.2 }; S.sous = 'La zone se referme : restez au centre !'; SON.alarme(); }
      }
      let alarme = false;
      for (const P of P_) {
        if (!P.vivant) continue;
        if (hexDist(P.x - z.cx, P.y - z.cy) > z.Z) {
          if (P.hors === 0) signal(P, 'hors');
          P.hors += dt; alarme = true;
          if (P.hors > 1.2) {
            P.hors = .001; P.pv--; P.inv = .3;
            S.bulles.push({ P, txt: P.pv > 0 ? 'ZONE -1' : 'ÉLIMINÉ !', c: '#ff5e5e', t: 0 });
            for (let i = 0; i < 10; i++) eclat(P.x, P.y, rnd(.2, 1), '#ff3d5a', 2);
            SON.zap(); signal(P, 'touche');
            if (P.pv <= 0) elimine(P, null); else majManettes();
          }
        } else P.hors = 0;
      }
      S.tBip += dt;
      if (alarme && S.tBip > .45) { S.tBip = 0; SON.alarme(); }
      if (vivants().length <= 1 && S.finDans < 0) S.finDans = .8;
      if (S.finDans >= 0) { S.finDans -= dt; if (S.finDans < 0) finManche(); }
    } else if (S.etape === 'manche') {
      if (S.tE >= 3.6) {
        if (S.gagnant && S.gagnant.manches >= S.but) terminer();
        else nouvelleManche();
      }
    }
    for (const t of S.tirs) t.t += dt;
    S.tirs = S.tirs.filter((t) => t.t < .3);
    for (const e of S.eclats) { e.vz -= 12 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z = Math.max(0, e.z + e.vz * dt); e.t -= dt; }
    S.eclats = S.eclats.filter((e) => e.t > 0);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.2);
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  // l'image du personnage : d = la méta de sa planche (anim/laser/calques.json)
  function cadre(P, d) {
    // les gestes en durée (s) ou en phase (0..1), quel que soit le nombre d'images rendues
    const boucle = (a, duree, dec = 0) => ((S.t / duree + dec) % 1) * d.nb[a];
    let anim = 'attente', fr = boucle('attente', 1, P.slot / 4);
    if (!P.vivant) { anim = 'ko'; fr = Math.min(d.nb.ko - 1, P.tKo / .5 * d.nb.ko); }
    else if (P.joie) { anim = 'joie'; fr = boucle('joie', .9); }
    else if (P.tirT > 0) { anim = 'tir'; fr = (1 - P.tirT / .25) * (d.nb.tir - 1); }
    else if (Math.hypot(P.vx, P.vy) > .4) { anim = 'course'; fr = P.fr * d.nb.course; }
    const n = d.nb[anim], dirs = d.dirs[anim];
    const k = dirs > 1 ? ((Math.round(P.a / (Math.PI / 4)) % 8) + 8) % 8 : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % n).padStart(2, '0')}`;
  }
  // la bouche du pistolet (mètres, dans le repère du joueur) : celle du nouveau personnage dès qu'il est là
  const bouche = () => { for (let s = 0; s < 4; s++) { const pl = plancheDe('laser', s); if (pl) return pl.meta.bouche; } return IMG.d ? IMG.d.bouche : [.1, .75, .95]; };
  function dessinerP(P, pop) {
    const pl = plancheDe('laser', P.slot); if (!pl) return;
    const d = pl.meta;
    const p = proj(P.x, P.y, 0);
    // anneau de couleur au sol
    g.save();
    g.globalAlpha = P.vivant ? .85 : .35;
    g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, p.k * .05);
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .5, p.k * .5 * .74, 0, 0, TAU); g.stroke();
    if (P.hors > 0 && P.vivant) { g.strokeStyle = '#ff3d5a'; g.globalAlpha = .5 + .5 * Math.sin(S.t * 20); g.beginPath(); g.ellipse(p.x, p.y, p.k * .62, p.k * .62 * .74, 0, 0, TAU); g.stroke(); }
    g.restore();
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = ech * d.prof / p.zc * (pop || 1);
    g.save();
    if (P.inv > 0 && P.vivant && Math.floor(S.t * 18) % 2) g.globalAlpha = .45;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom) return;
    const t = proj(P.x, P.y, 2.1);
    const fs = Math.max(11, Math.min(20, t.k * .2));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.globalAlpha = P.vivant ? .95 : .5;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
    if (P.vivant) for (let i = 0; i < PV; i++) coeur(t.x + (i - (PV - 1) / 2) * fs * .95, t.y + fs * .25, fs * .38, i < P.pv ? '#ff3d5a' : '#ffffff44');
    g.globalAlpha = 1;
  }
  function coeur(x, y, r, c) {
    g.fillStyle = c; g.beginPath();
    g.moveTo(x, y + r * .9);
    g.bezierCurveTo(x - r * 1.6, y - r * .2, x - r * .7, y - r * 1.3, x, y - r * .4);
    g.bezierCurveTo(x + r * .7, y - r * 1.3, x + r * 1.6, y - r * .2, x, y + r * .9);
    g.fill();
  }
  function cheminHex(coins) {
    coins.forEach(([x, y], i) => { const p = proj(x, y, .01); i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y); });
    g.closePath();
  }
  function dessinerZone() {
    if (S.phase !== 'jeu' || S.etape !== 'combat' && S.etape !== 'manche') return;
    const z = S.zone;
    if (z.Z > A_JOUEUR + .35) return;
    g.save();
    g.beginPath(); cheminHex(coinsHex(A + .02)); cheminHex(coinsHex(z.Z + R_JOUEUR * .3, z.cx, z.cy));
    g.fillStyle = `rgba(255,40,90,${.2 + .06 * Math.sin(S.t * 5)})`; g.fill('evenodd');
    g.beginPath(); cheminHex(coinsHex(z.Z + R_JOUEUR * .3, z.cx, z.cy));
    g.strokeStyle = 'rgba(255,61,154,.35)'; g.lineWidth = H * .012; g.lineJoin = 'round'; g.stroke();
    g.strokeStyle = '#ffd1e8'; g.lineWidth = Math.max(2, H * .003); g.setLineDash([H * .02, H * .012]); g.lineDashOffset = -S.t * H * .05; g.stroke();
    g.restore();
  }
  function dessinerTirs() {
    g.save(); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const t of S.tirs) {
      const a = 1 - t.t / .3;
      const pts = t.pts.map(([x, y, z]) => proj(x, y, z));
      const trace = (lw, col, al) => { g.globalAlpha = al * a; g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke(); };
      trace(H * .022, t.c, .28); trace(H * .009, t.c, .9); trace(H * .003, '#ffffff', 1);
      g.globalAlpha = a; g.fillStyle = t.c;
      g.beginPath(); g.arc(pts[0].x, pts[0].y, H * .012 * a + 2, 0, TAU); g.fill();
    }
    for (const e of S.eclats) {
      const p = proj(e.x, e.y, e.z); g.globalAlpha = Math.min(1, e.t * 3); g.fillStyle = e.c;
      g.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    g.restore();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#05070d'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement de l\'arène…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    dessinerZone();
    const caches = S.phase === 'jeu' && S.etape === 'cache';
    if (!caches) {
      const pop = S.etape === 'revele' ? Math.min(1, S.tE / .35) : 1;
      const e = pop < 1 ? 1 + 2.7 * Math.pow(pop - 1, 3) + 1.7 * Math.pow(pop - 1, 2) : 1;
      // colonne de lumière à l'apparition
      if (S.etape === 'revele' && S.tE < .9) for (const P of P_) {
        const b = proj(P.x, P.y, 0), h = proj(P.x, P.y, 3.2), a = 1 - S.tE / .9;
        const gr = g.createLinearGradient(0, b.y, 0, h.y); gr.addColorStop(0, COULEURS[P.slot]); gr.addColorStop(1, 'transparent');
        g.globalAlpha = a * .8; g.fillStyle = gr; g.fillRect(b.x - b.k * .45, h.y, b.k * .9, b.y - h.y); g.globalAlpha = 1;
      }
      const ordre = [...P_].sort((a, b) => b.y - a.y);
      ordre.filter((P) => !P.vivant).forEach((P) => dessinerP(P, 1));
      ordre.filter((P) => P.vivant).forEach((P) => dessinerP(P, Math.max(.05, e)));
    }
    dessinerTirs();
    if (IMG.avant) { const a = IMG.d.avant; g.drawImage(IMG.avant, ox + a.x * ech, oy + a.y * ech, IMG.avant.width * ech, IMG.avant.height * ech); }
    if (!caches) P_.forEach(etiquette);
    g.restore();
  }
  function cartes() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const places = [[0, 0], [1, 0], [0, 1], [1, 1]];
    P_.forEach((P, i) => {
      const [c, l] = places[i];
      const w = u * 30, h = u * 11.5;
      const x = c ? W - w - W * .02 : W * .02, y = u * 24 + l * (h + u * 3);
      g.save();
      g.globalAlpha = P.vivant ? 1 : .55;
      g.fillStyle = '#080c18e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = !P.vivant ? 'ko' : P.joie ? 'joie' : P.hors > 0 || P.inv > 0 ? 'peur' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.6, y + h / 2, u * 4.2, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.6, y + h / 2, u * 4.2, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.7}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 12, y + h * .3);
      if (P.vivant && S.phase === 'jeu') for (let k = 0; k < PV; k++) coeur(x + u * 13.4 + k * u * 3.2, y + h * .62, u * 1.15, k < P.pv ? '#ff3d5a' : '#ffffff30');
      else if (S.phase === 'jeu') { g.fillStyle = '#ff8a8a'; g.font = `800 ${u * 1.9}px Nunito, sans-serif`; g.fillText('ÉLIMINÉ', x + u * 12, y + h * .62); }
      // manches gagnées
      for (let k = 0; k < S.but; k++) {
        const cx = x + w - u * 2.6 - k * u * 3, cy = y + h * .3;
        g.fillStyle = k < P.manches ? '#ffd34d' : '#ffffff22';
        g.beginPath(); for (let q = 0; q < 10; q++) { const r = q % 2 ? u * .55 : u * 1.25, a = -Math.PI / 2 + q * Math.PI / 5; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } g.closePath(); g.fill();
      }
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) {
      const p = proj(b.P.x, b.P.y, 2.6 + b.t * .9), a = Math.min(1, (1.2 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * 3.6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#0a0d18'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    // bandeau du haut
    if (S.phase === 'jeu') {
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      const txt = `MANCHE ${S.manche}`;
      const tw = g.measureText(txt).width + u * 4;
      g.fillStyle = '#080c18e6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 2, tw, u * 5.4, u * 2.7); g.fill();
      g.fillStyle = '#36e3ff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.8);
    }
    if (S.phase === 'jeu' && S.etape === 'cache') {
      // compte à rebours géant pendant la phase secrète
      const r = Math.max(0, Math.ceil(CACHE - S.tE));
      const f = (CACHE - S.tE) % 1;
      g.save(); g.globalAlpha = .85; g.translate(W / 2, H * .5); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 22}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#0a0d18'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#36e3ff'; g.fillText(r, 0, 0); g.restore();
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, S.etape === 'cache' ? H * .22 : H * .36); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#0a0d18'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#080c18d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
      for (const P of P_) { if (!P.vivant) P.tKo += dt; P.tirT = Math.max(0, P.tirT - dt); }
      if (S.phase === 'salle' && IMG.pret) vitrineAnim(dt);
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : les mascottes s'entraînent au tir
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    const slots = [0, 1, 2, 3].slice(0, n);
    P_ = slots.map((s, i) => { const P = nouveauP(null, s, ''); const a = Math.PI / 6 + i * Math.PI / 2; P.x = Math.cos(a) * 2.6; P.y = Math.sin(a) * 2.2; P.a = angleDe(-P.x, -P.y); return P; });
  }
  function vitrineAnim(dt) {
    for (const P of P_) {
      P.ia.t -= dt;
      if (P.ia.t <= 0) {
        P.ia.t = rnd(1.4, 3);
        const C = pick(P_.filter((Q) => Q !== P));
        P.a = angleDe(C.x - P.x, C.y - P.y) + rnd(-.25, .25);
        P.tirT = .25;
        const [fx, fy] = dirDe(P.a), b = bouche();
        const x = P.x + fx * b[1] * .85 + fy * b[0], y = P.y + fy * b[1] * .85 - fx * b[0];
        const m = rayonMur(x, y, fx, fy, A_MUR);
        S.tirs.push({ pts: [[x, y, b[2]], [x + fx * m.t, y + fy * m.t, b[2]]], c: COULEURS[P.slot], t: 0 });
      }
    }
    for (const t of S.tirs) t.t += dt;
    S.tirs = S.tirs.filter((t) => t.t < .3);
  }

  // ----- boutons télé -----
  $('#lz-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#lz-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#lz-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('but', (v) => { S.but = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    if (e.code === 'Space') { const P = P_.find((Q) => Q.j && Q.j.souris); if (P) tirer(P); }
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'laser',
    debug: { S, IMG, proj, get P() { return P_; }, tirer, hexDist },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.tirs = []; S.eclats = [];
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
      else if (d.t === 'feu' && P) tirer(P);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
