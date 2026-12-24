// TENNIS : un vrai match sur un court de stade rendu en 3D (Blender, Cycles), joué depuis les
// téléphones. On vise sur le téléphone (glisser le doigt à gauche ou à droite, ou pencher le
// téléphone en le balançant), la vitesse du geste donne la force, le bon moment donne la précision.
// Les joueurs se placent seuls. Simple, double, et l'ordinateur complète les équipes.
// Les images (stade, filet, joueurs animés) sont pré-rendues : le jeu tourne en Canvas 2D partout.
import { $, COULEURS, rnd, pick, SON, audio, majSon } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=12';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

// Court réglementaire (mètres) : x en travers, y le long du court (filet en y = 0), z vers le haut.
const XS = 4.115, XD = 5.485, YB = 11.885, YS = 6.40, HF = .914, HP = 1.07, XP = 6.4, R = .033;
const G = 9.81, TS = .8; // TS : le temps de jeu tourne un peu au ralenti, pour laisser le temps de frapper
const AV = .35, AR = .14; // fenêtre de frappe (secondes réelles) : en avance / en retard
const NIVEAUX = [{ nom: 'Facile', rate: .2, prec: .26, p: [.3, .6] }, { nom: 'Normal', rate: .1, prec: .18, p: [.4, .8] }, { nom: 'Fort', rate: .04, prec: .1, p: [.55, .95] }];
const PTS = ['0', '15', '30', '40'];

// Caméra du rendu Blender (mêmes valeurs que la scène)
const CAM = { oeil: [0, -29, 9], cible: [0, 1, 0], lens: 38, sensor: 36, W: 2560, H: 1440 };
const BASE = (() => {
  const [ex, ey, ez] = CAM.oeil, [tx, ty, tz] = CAM.cible;
  let f = [tx - ex, ty - ey, tz - ez]; const n = Math.hypot(...f); f = f.map((v) => v / n);
  let r = [f[1], -f[0], 0]; const m = Math.hypot(...r); r = r.map((v) => v / m);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { f, r, u, fx: CAM.lens / CAM.sensor * CAM.W };
})();
// point 3D -> pixel de l'image 2560x1440, et profondeur
function versImage(x, y, z) {
  const d = [x - CAM.oeil[0], y - CAM.oeil[1], z - CAM.oeil[2]];
  const { f, r, u, fx } = BASE;
  const zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  return { x: CAM.W / 2 + fx * (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / zc, y: CAM.H / 2 - fx * (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) / zc, zc };
}
const hauteurFilet = (x) => HF + (HP - HF) * Math.min(1, Math.abs(x) / XP);

export function creerTennis(hote) {
  const fond = document.createElement('div');
  fond.className = 'te-fond'; fond.style.cssText = 'position:fixed;inset:0;display:none;background:#0b1a2a center/cover no-repeat';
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
  const IMG = { pret: false, erreur: '', donnees: null, filet: null, sp: {} };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    // WebP d'abord ; si le navigateur ne le lit pas, on prend les PNG
    const imgSp = (nom) => img(`tennis/${nom}.webp?v=11`).catch(() => img(`tennis/${nom}.png?v=11`));
    chargement = fetch('tennis/donnees.json?v=11').then((r) => r.json()).then((d) => {
      IMG.donnees = d;
      fond.style.backgroundImage = 'url(tennis/fond.jpg?v=11)';
      const t = [img('tennis/fond.jpg?v=11'), img('tennis/filet.png?v=11').then((i) => { IMG.filet = i; })];
      return Promise.all(t);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du court introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', but: 3, niveau: 1, eq: [[], []], pts: [0, 0], jeux: [0, 0], servEq: 0, servK: [0, 0], faute: 0,
    etape: '', tEtape: 0, t: 0, tp: 0, balle: null, texte: null, sous: '', vitesse: null, marques: [], serveur: null,
    double: false, gagnant: -1, attenteServ: 0, journal: [], bulles: [], cible: null, secousse: 0,
  };
  const joueurs = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, minuteur = 0;
  const cam = { s: 1, x: 0, y: 0, fx: 0, fy: 0 }; // caméra qui suit doucement la balle
  const salle = $('#te-salle'), boutonsSouris = $('#te-souris');

  // Un « P » est un joueur sur le court : humain (j) ou ordinateur (j = null)
  function nouveauP(j, slot, eqi) {
    return { j, nom: j ? j.nom : 'Ordi', slot, eq: eqi, f: eqi === 0 ? 1 : -1, x: 0, y: 0, vx: 0, vy: 0, cx: 0, cy: 0,
      anim: 'attente', fr: 0, seq: [], cd: 0, coup: null, plan: null, cote: 'coupdroit', prep: 0, joie: 0,
      st: { coups: 0, gagnants: 0, aces: 0 } };
  }
  const tous = () => S.eq[0].concat(S.eq[1]);
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const largeur = () => (S.double ? XD : XS);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    // en match, le joueur parti est remplacé par l'ordinateur
    for (const P of tous()) if (P.j === j) { P.j = null; P.nom = 'Ordi'; }
    if (S.phase === 'jeu' && !tous().some((P) => P.j)) terminer();
    majSalle(); majManettes();
  }
  function planifier(f, ms) { clearTimeout(minuteur); minuteur = setTimeout(() => actif && f(), ms); }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#te-go').disabled = !joueurs.length;
    const n = joueurs.length;
    $('#te-format').textContent = n <= 1 ? 'Simple contre l\'ordinateur' : n === 2 ? 'Simple : J1 contre J2' : n === 3 ? 'Double : J1 et J3 contre J2 et l\'ordinateur' : 'Double : J1 et J3 contre J2 et J4';
    majSouris();
  }
  function majSouris() {
    const s = S.phase === 'jeu' && tous().some((P) => P.j && P.j.souris);
    boutonsSouris.style.display = s ? 'flex' : 'none';
  }
  const pDe = (j) => tous().find((P) => P.j === j);
  const scoreTexte = () => {
    const [a, b] = S.pts;
    return a === 3 && b === 3 ? '40 - 40' : `${PTS[Math.min(a, 3)]} - ${PTS[Math.min(b, 3)]}`;
  };
  function ecran(j) {
    const P = pDe(j);
    let etape = S.phase;
    if (S.phase === 'jeu') etape = !P ? 'regarde' : S.etape === 'service' && S.serveur === P ? 'servir' : 'jouer';
    const eq = P ? P.eq : 0;
    return {
      t: 'ecran', jeu: 'tennis', phase: S.phase, etape, nb: joueurs.length,
      equipe: P ? (P.eq === 0 ? 'devant, de dos' : 'au fond du court') : '',
      partenaire: P ? S.eq[P.eq].filter((x) => x !== P).map((x) => x.nom).join('') : '',
      jeux: P ? `${S.jeux[eq]} - ${S.jeux[1 - eq]}` : `${S.jeux[0]} - ${S.jeux[1]}`,
      points: P && eq === 1 ? scoreTexte().split(' - ').reverse().join(' - ') : scoreTexte(),
      message: S.sous || '', but: S.but,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSouris(); }
  function signal(P, ev) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'te', ev }); }

  // ----- déroulé du match -----
  function demarrer() {
    if (!joueurs.length) return;
    audio(); majSon(); hote.cacherFin(); charger();
    const h = joueurs.slice().sort((a, b) => a.slot - b.slot);
    const pris = h.map((j) => j.slot), libres = [0, 1, 2, 3].filter((s) => !pris.includes(s));
    const A = h.filter((_, i) => i % 2 === 0), B = h.filter((_, i) => i % 2 === 1);
    while (B.length < A.length) B.push(null);
    S.double = A.length > 1;
    S.eq = [A.map((j) => nouveauP(j, j.slot, 0)), B.map((j) => j ? nouveauP(j, j.slot, 1) : nouveauP(null, libres.shift(), 1))];
    S.pts = [0, 0]; S.jeux = [0, 0]; S.servEq = 0; S.servK = [0, 0]; S.faute = 0; S.gagnant = -1;
    S.phase = 'jeu'; S.marques = []; confettis.length = 0;
    majSalle();
    S.texte = { txt: 'JEU, SET ET MATCH ?', c: '#ffd34d', t: 0, petit: true };
    S.texte.txt = S.double ? 'DOUBLE' : 'SIMPLE';
    nouveauPoint(true);
  }
  function homes(P) {
    const eq = S.eq[P.eq], i = eq.indexOf(P);
    const x = eq.length > 1 ? (i === 0 ? -2.6 : 2.6) * P.f : 0;
    return { x, y: -P.f * 11.4 };
  }
  function nouveauPoint(premier) {
    S.etape = 'service'; S.tEtape = 0; S.balle = null; S.vitesse = null; S.attenteServ = 0;
    const eqS = S.eq[S.servEq];
    const P = eqS[S.servK[S.servEq] % eqS.length];
    S.serveur = P;
    const cote = (S.pts[0] + S.pts[1]) % 2 === 0 ? 1 : -1; // pair : à droite du serveur
    for (const Q of tous()) {
      const h = homes(Q); Q.x = h.x; Q.y = h.y; Q.cx = h.x; Q.cy = h.y; Q.vx = Q.vy = 0; Q.seq = []; Q.coup = null; Q.plan = null; Q.cd = 0; Q.joie = 0;
    }
    P.x = P.cx = cote * P.f * (S.double ? 1.6 : .8); P.y = P.cy = -P.f * 12.2;
    // le receveur se met en diagonale
    const rec = S.eq[1 - S.servEq];
    const rx = -cote * P.f * 2.6;
    if (rec.length > 1) {
      const k = Math.sign(rec[0].x) === Math.sign(rx) ? 0 : 1;
      rec[k].x = rec[k].cx = rx; rec[1 - k].x = rec[1 - k].cx = -rx;
    } else rec[0].x = rec[0].cx = rx * .85;
    if (S.double) { const part = eqS.find((Q) => Q !== P); if (part) { part.x = part.cx = -cote * P.f * 2.8; } }
    S.sous = `Service : ${P.nom}` + (S.faute ? ' · 2e balle' : '');
    majManettes();
    if (!humain(P)) planifier(() => servir(P, rnd(...NIVEAUX[S.niveau].p)), premier ? 2200 : 1300);
  }
  function servir(P, p, dir = null) {
    if (S.phase !== 'jeu' || S.etape !== 'service' || P !== S.serveur) return;
    clearTimeout(minuteur);
    S.etape = 'lancer'; S.tEtape = 0;
    P.seq = [{ nom: 'service', de: 0, a: 7.8, dur: .75 }, { nom: 'service', de: 7.8, a: 13, dur: .5 }];
    S.balle = { x: P.x + P.f * .15 + .25 * P.f, y: P.y + P.f * .35, z: 1.25, vx: 0, vy: 0, vz: 5.8, g: 0, rebonds: 0, frappeur: P, service: true, trace: [], lance: true, mort: false };
    S.pServ = borne(p, 0, 1); S.dServ = dir;
    SON.lance();
    majManettes();
  }
  function frappeService(P) {
    const b = S.balle, p = S.pServ;
    const cote = (S.pts[0] + S.pts[1]) % 2 === 0 ? 1 : -1;
    const sgn = -cote * P.f; // la diagonale
    // le joueur vise : du côté de la diagonale = service extérieur, de l'autre côté = au centre (le T)
    const large = S.dServ === null || S.dServ === undefined || Math.abs(S.dServ) < .25 ? Math.random() < .5 : Math.sign(S.dServ) === Math.sign(sgn);
    let tx = sgn * (large ? rnd(2.6, 3.7) : rnd(.35, 1.4));
    let ty = P.f * (4.5 + 1.5 * p);
    const err = .12 + .8 * p * p + (S.faute ? 0 : .1);
    tx += rnd(-err, err); ty += P.f * rnd(-err, err * 1.2);
    b.lance = false; b.z = 2.85;
    tirer(b, tx, ty, 23 + 22 * p, 6, false);
    S.vitesse = { txt: `SERVICE ${Math.round(Math.hypot(b.vx, b.vy, b.vz) * 3.6)} KM/H`, t: 0 };
    b.frappeur = P; b.service = true; b.rebonds = 0;
    prevoirRebond();
    S.etape = 'echange'; S.tEtape = 0; S.sous = '';
    P.st.coups++;
    SON.frappe(.6 + p * .4);
    plan();
    majManettes();
  }
  // lance la balle vers (tx, ty) au sol, à la vitesse horizontale vh ; spin = gravité en plus (lift).
  // La balle freine dans l'air : on cherche l'élévation par dichotomie, en simulant le vol.
  function vol(b, vx, vy, vz, spin) {
    const c = { x: b.x, y: b.y, z: b.z, vx, vy, vz, g: spin, rebonds: 0, filet: true };
    let zn = Infinity, xn = 0;
    const dt = 1 / 120;
    for (let t = 0; t < 5; t += dt) {
      const y0 = c.y;
      pas(c, dt);
      if (y0 * c.y <= 0 && zn === Infinity) { zn = c.z; xn = c.x; }
      if (c.z <= R + 1e-6) break;
    }
    return { d: Math.hypot(c.x - b.x, c.y - b.y), zn, xn };
  }
  function tirer(b, tx, ty, vh, spin, corriger) {
    b.g = spin;
    const d = Math.hypot(tx - b.x, ty - b.y), ux = (tx - b.x) / d, uy = (ty - b.y) / d;
    for (let k = 0; k < 12; k++) {
      let lo = -25, hi = Math.min(25, vh), r = null, vz = 0;
      for (let i = 0; i < 20; i++) {
        vz = (lo + hi) / 2; r = vol(b, ux * vh, uy * vh, vz, spin);
        if (r.d < d) lo = vz; else hi = vz;
      }
      if (!corriger || r.zn > hauteurFilet(r.xn) + .2 || k === 11) { b.vx = ux * vh; b.vy = uy * vh; b.vz = vz; return; }
      vh *= .9;
    }
  }
  // dir (-1 = gauche de l'écran, 1 = droite) : la direction choisie sur le téléphone ; sinon le moment de la frappe décide
  function frappe(P, p, tau, dir = null) {
    const b = S.balle; if (!b || b.mort) return;
    const nv = NIVEAUX[S.niveau];
    const coup = P.cote;
    p = borne(p, 0, 1);
    const pull = borne(-tau / .3, -1.25, 1.25) * (coup === 'revers' ? -1 : 1);
    const L = largeur() / XS;
    let tx = dir === null ? -P.f * pull * 3.3 * L - b.x * .2 : dir * .8 * largeur() - b.x * .06;   // à fond sur le côté : près de la ligne, un peu risqué
    let ty = P.f * (7.6 + 3.2 * p);
    const err = (dir === null ? .25 : .18) + (dir === null ? 3.5 : 2.4) * Math.max(0, Math.abs(tau) - .16) + (P.j ? 0 : nv.prec * 2);
    tx += rnd(-err, err); ty += P.f * rnd(-err, err);
    b.n = (b.n || 0) + 1;                                                 // l'échange s'accélère
    let vh = (14 + 20 * p) * (1 + Math.min(.3, b.n * .02)), spin = 3 + 7 * p;
    const amorti = p < .22, smash = b.z > 2.1 && p > .5;
    if (amorti) { vh = 10.5; spin = 0; ty = P.f * rnd(9, 10.8); }       // amorti : lob
    if (smash) { vh = 27 + 10 * p; spin = 2; ty = P.f * rnd(6, 9); } // smash
    const corriger = Math.abs(tau) < .22 || Math.random() < .6;
    tirer(b, tx, ty, vh, spin, corriger);
    if (P.j) S.journal.push(`frappe ${P.nom} dir ${dir} tx ${tx.toFixed(1)}`);
    b.frappeur = P; b.service = false; b.rebonds = 0; b.tente = false;
    b.smash = smash; b.amorti = amorti;
    prevoirRebond();
    P.st.coups++;
    S.vitesse = { txt: `${Math.round(Math.hypot(b.vx, b.vy, b.vz) * 3.6)} KM/H`, t: 0, petit: true };
    SON.frappe(.4 + p * .6);
    signal(P, Math.abs(tau) < .12 ? 'parfait' : 'ok');
    if (smash) { bulle({ P, txt: 'SMASH !', c: '#ff9f1c', gros: true, t: 0 }); S.secousse = .3; SON.boum(); }
    else if (P.j && Math.abs(tau) < .1) bulle({ P, txt: 'PARFAIT !', t: 0 });
    else if (P.j && tau < -.17) bulle({ P, txt: 'UN PEU TÔT', c: '#ffb04d', t: 0 });
    else if (P.j && tau > .1) bulle({ P, txt: 'UN PEU TARD', c: '#ffb04d', t: 0 });
    else if (amorti) bulle({ P, txt: 'AMORTI !', t: 0 });
    else if (p > .85) bulle({ P, txt: 'PUISSANT !', t: 0 });
    plan();
  }

  // ----- trajectoire -----
  function pas(b, dt) {
    const v = Math.hypot(b.vx, b.vy, b.vz), k = .012 * v * dt; // freinage de l'air
    b.vx -= b.vx * k; b.vy -= b.vy * k; b.vz -= b.vz * k;
    b.vz -= (G + (b.rebonds ? b.g * .3 : b.g)) * dt;
    const y0 = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    let ev = null;
    if (!b.filet && y0 * b.y <= 0 && y0 !== b.y && Math.abs(b.x) < XP + .1 && b.z < hauteurFilet(b.x) + R) {
      ev = 'filet'; b.filet = true;
      b.y = Math.sign(y0 || -1) * .06; b.vy *= -.12; b.vx *= .3; b.vz = Math.min(b.vz, 0) * .3;
    }
    if (b.z < R && b.vz < 0) {
      b.z = R; b.vz = -b.vz * .72; b.vx *= .7; b.vy *= .7; b.rb = (b.rb || 0) + 1;
      if (Math.abs(b.vz) < .6) { b.vz = 0; b.vx *= .97; b.vy *= .97; }
      ev = ev || 'rebond';
    }
    return ev;
  }
  // simulation sans effet de bord : où et quand la balle passe-t-elle
  function simuler(b, tmax, f) {
    const c = { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, g: b.g, rebonds: b.rebonds, filet: b.filet };
    const dt = 1 / 120;
    for (let t = 0; t < tmax; t += dt) {
      const ev = pas(c, dt);
      if (ev === 'rebond') c.rebonds++;
      if (ev === 'filet') return null;
      const r = f(c, t + dt, ev); if (r) return r;
    }
    return null;
  }
  // après chaque frappe : l'équipe qui reçoit choisit son point de frappe et s'y rend
  function plan() {
    const b = S.balle; if (!b) return;
    const recoit = 1 - b.frappeur.eq;
    for (const P of tous()) { P.plan = null; P.coup = null; const h = homes(P); P.cx = h.x; P.cy = h.y; }
    const eq = S.eq[recoit];
    let C = null, bas = null;
    const r0 = b.rebonds;
    simuler(b, 4, (c, t) => {
      if (c.rebonds > r0 + 1) return true;
      if (c.rebonds === r0 + 1 && Math.sign(c.y) === (recoit === 0 ? -1 : 1)) {
        if (!bas || c.z < bas.z) bas = { x: c.x, y: c.y, z: c.z, t };
        if (c.z > .3 && c.z < 2.1 && (Math.abs(c.y) >= 10 || c.z < 1.1)) {
          const dmin = Math.min(...eq.map((q) => Math.hypot(q.x - c.x, q.y - c.y) - .8));
          if (dmin / 6 <= t + .05) { C = { x: c.x, y: c.y, z: c.z, t }; return true; }
        }
      }
      return false;
    });
    C = C || bas; if (!C) return;
    let P = eq[0];
    if (eq.length > 1) P = eq.reduce((a, q) => (Math.abs(q.x - C.x) < Math.abs(a.x - C.x) ? q : a));
    const droite = (C.x - P.x) * P.f > -.25; // la balle passe à sa droite : coup droit
    P.cote = droite ? 'coupdroit' : 'revers';
    P.plan = C;
    if (S.double && humain(P)) signal(P, 'avous');
    P.cx = C.x - (droite ? 1 : -1) * P.f * .8; P.cy = C.y;
    // le partenaire couvre l'autre moitié
    for (const Q of eq) if (Q !== P) { Q.cx = -Math.sign(P.cx || 1) * 2.4; Q.cy = -Q.f * 10.8; }
  }
  // une seule bulle à la fois au-dessus d'un joueur
  function bulle(o) { S.bulles = S.bulles.filter((u) => u.P !== o.P); S.bulles.push(o); }
  // où la balle va-t-elle toucher le sol : on l'affiche par un rond sur le court
  function prevoirRebond() {
    const b = S.balle; S.cible = null; if (!b) return;
    const r = simuler(b, 4, (c, t, ev) => (ev === 'rebond' ? { x: c.x, y: c.y, t } : null));
    if (r) S.cible = { x: r.x, y: r.y, t: 0, c: COULEURS[b.frappeur.slot] };
  }
  // dans combien de temps (temps de jeu) la balle traverse-t-elle le plan de frappe du joueur
  function arrivee(P) {
    const b = S.balle; if (!b) return null;
    return simuler(b, 2, (c, t) => (P.f * (c.y - P.y) <= 0 ? { t, x: c.x, z: c.z } : null));
  }
  const frappable = (P) => { const b = S.balle; return b && !b.mort && !b.lance && S.etape === 'echange' && b.frappeur.eq !== P.eq && b.rebonds < 2 && Math.sign(b.y) === -P.f && !b.filet; };

  // un humain balance son téléphone
  function tenter(P, p, dir = null) {
    if (S.phase !== 'jeu') return;
    if (S.etape === 'service' && P === S.serveur) return servir(P, p, dir);
    if (S.etape !== 'echange' || P.cd > 0 || P.seq.length && P.seq[0].nom === 'service') return;
    P.cd = .5;
    const b = S.balle;
    const droite = b ? (b.x - P.x) * P.f > -.25 : true;
    P.cote = droite ? 'coupdroit' : 'revers';
    if (!frappable(P)) { S.journal.push('pas frappable ' + P.nom); coupDansLeVide(P); return; }
    const A = arrivee(P);
    const passe = P.f * (b.y - P.y) <= 0;
    let dtR = A ? A.t / TS : (passe ? 0 : 9); // temps réel avant le passage
    if (passe) {
      // balle déjà passée : un peu de retard est permis
      const retard = Math.abs(b.y - P.y) / Math.max(1, Math.abs(b.vy)) / TS;
      if (retard > AR || Math.abs(b.x - P.x) > 1.8) { S.journal.push(`tard ${P.nom} ${retard.toFixed(2)}`); coupDansLeVide(P, Math.abs(b.x - P.x) > 1.8 ? 'loin' : 'tard'); return; }
      lancerCoup(P, p, retard, 0, dir);
      return;
    }
    if (dtR > AV || Math.abs(A.x - P.x) > 1.8 || A.z > 3) { S.journal.push(`vide ${P.nom} dtR ${dtR.toFixed(2)} dx ${(A.x - P.x).toFixed(2)} z ${A.z.toFixed(2)} P ${P.x.toFixed(1)},${P.y.toFixed(1)} cible ${P.cx.toFixed(1)},${P.cy.toFixed(1)}`); coupDansLeVide(P, dtR > AV ? 'tot' : A.z > 3 ? 'haut' : 'loin'); return; }
    lancerCoup(P, p, -dtR, dtR, dir);
  }
  function lancerCoup(P, p, tau, dans, dir = null) {
    const de = P.seq.length && P.seq[0].nom === P.cote ? P.fr : 2.5;
    P.seq = [{ nom: P.cote, de, a: 5, dur: Math.max(.06, dans) }, { nom: P.cote, de: 5, a: 10, dur: .4 }];
    P.coup = { p, tau, t: S.t + dans, dir };
  }
  function coupDansLeVide(P, pourquoi) {
    P.seq = [{ nom: P.cote, de: 1, a: 10, dur: .55 }];
    const b = S.balle; if (b && pourquoi) b.tente = true;
    const txt = { tot: 'TROP TÔT !', tard: 'TROP TARD !', loin: 'TROP LOIN !', haut: 'TROP HAUT !' }[pourquoi];
    if (txt) bulle({ P, txt, c: '#ff6b5e', t: 0 });
    signal(P, pourquoi === 'tot' || pourquoi === 'tard' ? pourquoi : 'vide');
  }

  // ----- fin d'un point -----
  function point(eqG, txt, couleur) {
    if (S.etape === 'point' || S.phase !== 'jeu') return;
    const b = S.balle; if (b) b.mort = true;
    S.journal.push(`${txt} → ${eqG} | frappeur ${b && b.frappeur.nom} serv ${b && b.service} reb ${b && b.rebonds} y ${b && b.y.toFixed(1)} x ${b && b.x.toFixed(1)}`);
    S.etape = 'point'; S.tEtape = 0; S.cible = null;
    for (const P of tous()) { P.coup = null; P.plan = null; }
    const fautif = b && b.frappeur;
    if (b && b.frappeur && b.frappeur.eq === eqG && !b.service) b.frappeur.st.gagnants++;
    S.pts[eqG]++;
    let jeu = S.pts[eqG] >= 4;
    const titre = txt;
    if (jeu) {
      S.jeux[eqG]++;
      S.pts = [0, 0]; S.faute = 0;
      S.servK[S.servEq]++; S.servEq = 1 - S.servEq;
    }
    const noms = S.eq[eqG].map((P) => P.nom).filter((n, i, a) => a.indexOf(n) === i).join(' et ');
    S.texte = { txt: titre, c: couleur || '#fff', t: 0 };
    const fin = S.jeux[eqG] >= S.but;
    S.sous = fin ? `Jeu, set et match : ${noms} !` : jeu ? `Jeu pour ${noms} · ${S.jeux[0]} - ${S.jeux[1]}` : scoreTexte() + (S.pts[0] === 3 && S.pts[1] === 3 ? ' · point décisif' : '');
    for (const P of S.eq[eqG]) { P.joie = 1; if (!P.coup) P.seq = [{ nom: 'joie', de: 0, a: 8, dur: .8 }, { nom: 'joie', de: 0, a: 8, dur: .8 }]; }
    if (jeu || txt === 'ACE !') SON.bravo();
    if (jeu) SON.ouf();
    if (fautif && txt !== 'ACE !') { /* le score suffit */ }
    majManettes();
    if (fin) { S.gagnant = eqG; planifier(terminer, 2600); return; }
    planifier(() => { S.texte = jeu ? { txt: `${S.jeux[0]} - ${S.jeux[1]}`, c: '#ffd34d', t: 0, petit: true } : null; nouveauPoint(false); }, jeu ? 2600 : 2000);
  }
  function faute(txt) {
    if (S.etape === 'point') return;
    const b = S.balle; if (b) b.mort = true;
    S.journal.push(`${txt} serv x ${b && b.x.toFixed(1)} y ${b && b.y.toFixed(1)}`);
    S.cible = null;
    if (!S.faute) {
      S.faute = 1; S.etape = 'point'; S.tEtape = 0;
      S.texte = { txt, c: '#ff6b5e', t: 0 }; S.sous = '2e balle';
      SON.bip(300);
      majManettes();
      planifier(() => nouveauPoint(false), 1600);
    } else {
      S.faute = 0;
      SON.rigole();
      point(1 - S.servEq, 'DOUBLE FAUTE', '#ff6b5e');
    }
  }
  function rebond() {
    const b = S.balle;
    if (!b || b.mort || S.etape !== 'echange') return;
    b.rebonds++;
    const cote = b.y < 0 ? 0 : 1;
    const P = b.frappeur, L = largeur();
    if (b.rebonds === 1) {
      let dedans;
      if (b.service) {
        const sx = -((S.pts[0] + S.pts[1]) % 2 === 0 ? 1 : -1) * P.f;
        dedans = cote !== P.eq && Math.abs(b.y) <= YS + R && b.x * sx >= -R && Math.abs(b.x) <= XS + R;
      } else dedans = cote !== P.eq && Math.abs(b.y) <= YB + R && Math.abs(b.x) <= L + R;
      S.marques.push({ x: b.x, y: b.y, t: 0, out: !dedans });
      SON.rebond();
      if (!dedans) {
        if (b.service) return faute(Math.abs(b.y) > YS ? 'FAUTE' : 'FAUTE');
        return point(1 - P.eq, 'OUT !', '#ff6b5e');
      }
      if (b.service) S.faute = S.faute; // bon service
    } else if (b.rebonds === 2) {
      SON.rebond();
      if (b.service) { P.st.aces++; S.faute = 0; return point(P.eq, 'ACE !', '#ffd34d'); }
      S.faute = 0;
      const g = P.eq;
      return point(g, ...texteGagnant(b));
    }
  }

  // le titre du point : un smash, une balle que l'adversaire n'a même pas touchée, ou une qu'il a ratée
  function texteGagnant(b) {
    if (b.smash) return ['SMASH GAGNANT !', '#ff9f1c'];
    if (b.amorti) return ['AMORTI GAGNANT !', '#ffd34d'];
    if (b.tente) return ['IMPARABLE !', '#ffd34d'];
    return ['GAGNANT !', '#d9f03a'];
  }

  function terminer() {
    S.phase = 'fin'; S.etape = ''; clearTimeout(minuteur);
    SON.fanfare(); SON.bravo();
    const eqG = S.gagnant >= 0 ? S.gagnant : (S.jeux[0] >= S.jeux[1] ? 0 : 1);
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    const noms = S.eq[eqG].map((P) => P.nom).join(' et ');
    S.texte = { txt: 'VICTOIRE !', c: '#ffd34d', t: 0 };
    majManettes(); majSalle();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      for (const e of [eqG, 1 - eqG]) for (const P of S.eq[e]) if (P.j && joueurs.includes(P.j)) {
        lignes.push({ j: P.j, valeur: S.jeux[e], affiche: `${S.jeux[e]} jeu${S.jeux[e] > 1 ? 'x' : ''}`, detail: `${P.st.gagnants} point${P.st.gagnants > 1 ? 's' : ''} gagnant${P.st.gagnants > 1 ? 's' : ''} · ${P.st.aces} ace${P.st.aces > 1 ? 's' : ''}` });
        hote.envoyer(P.j, { t: 'resultat', rang: e === eqG ? 1 : 2, texte: e === eqG ? `Victoire ${S.jeux[e]} jeux à ${S.jeux[1 - e]} !` : `Défaite ${S.jeux[e]} jeux à ${S.jeux[1 - e]}` });
      }
      if (lignes.length) hote.afficherFin(`${noms} gagne${S.eq[eqG].length > 1 ? 'nt' : ''} !`, lignes, demarrer);
    }, 2600);
  }

  // ----- boutons télé -----
  $('#te-go').onclick = demarrer;
  document.querySelectorAll('#te-salle [data-but]').forEach((b) => b.onclick = () => {
    S.but = +b.dataset.but;
    document.querySelectorAll('#te-salle [data-but]').forEach((x) => x.classList.toggle('on', x === b));
  });
  document.querySelectorAll('#te-salle [data-niv]').forEach((b) => b.onclick = () => {
    S.niveau = +b.dataset.niv;
    document.querySelectorAll('#te-salle [data-niv]').forEach((x) => x.classList.toggle('on', x === b));
  });
  const frappeSouris = (dir = 0) => { const P = tous().find((Q) => Q.j && Q.j.souris); if (P) tenter(P, .7, dir); };
  $('#te-s-frapper').onclick = () => frappeSouris(0);
  addEventListener('keydown', (e) => {
    if (!actif) return;
    const dir = { Space: 0, ArrowUp: 0, ArrowLeft: -.85, ArrowRight: .85 }[e.code];
    if (dir !== undefined) { e.preventDefault(); frappeSouris(dir); }
  });

  // ----- mise à jour -----
  function ordi(P, dt) {
    // l'ordinateur (ou un joueur déconnecté) frappe tout seul
    if (P.coup || P.cd > 0 || !frappable(P) || !P.plan) return;
    const A = arrivee(P); if (!A) return;
    const dtR = A.t / TS;
    if (dtR > .3) return;
    const nv = NIVEAUX[S.niveau];
    P.cd = 1;
    const loin = Math.abs(A.x - P.x) > 1.6;
    let rate = nv.rate + (loin ? .5 : 0) + (Math.hypot(S.balle.vx, S.balle.vy) > 30 ? .08 : 0) + Math.min(.35, (S.balle.n || 0) * .02);
    if (P.j) rate = .02;
    if (Math.random() < rate) { P.seq = [{ nom: P.cote, de: 1, a: 10, dur: .5 }]; S.balle.tente = true; return; }
    const tau = rnd(-nv.prec, nv.prec);
    lancerCoup(P, rnd(...nv.p), tau, dtR);
  }
  function bouger(P, dt) {
    const v = 6;
    const dx = P.cx - P.x, dy = P.cy - P.y, d = Math.hypot(dx, dy);
    const enCoup = P.seq.length && P.seq[0].nom !== 'joie';
    const vm = enCoup ? v * .35 : v;
    if (d > .03) {
      const s = Math.min(d, vm * dt);
      P.vx = lerp(P.vx, dx / d * s / dt, Math.min(1, dt * 10)); P.vy = lerp(P.vy, dy / d * s / dt, Math.min(1, dt * 10));
    } else { P.vx *= .7; P.vy *= .7; }
    P.x += P.vx * dt; P.y += P.vy * dt;
  }
  function animer(P, dt) {
    if (P.seq.length) {
      const s = P.seq[0];
      s.t = (s.t || 0) + dt;
      P.anim = s.nom; P.fr = lerp(s.de, s.a, Math.min(1, s.t / s.dur));
      if (s.t >= s.dur) P.seq.shift();
      return;
    }
    const vit = Math.hypot(P.vx, P.vy);
    // en attendant la balle : la raquette part en arrière
    const b = S.balle;
    if (P.plan && b && frappable(P) && vit < 2.5) {
      const A = arrivee(P);
      if (A && A.t / TS < .6) { P.anim = P.cote; P.fr = Math.min(2.5, (P.anim === P.cote ? P.fr : 0) + dt * 8); return; }
    }
    if (vit > .6) { P.anim = P.vx * 1 < 0 ? 'courseG' : 'courseD'; P.fr = (P.fr + dt * 13 * Math.min(1.3, vit / 4)) % 8; if (Math.abs(P.vx) < Math.abs(P.vy) * .5) P.anim = (P.x > 0) === (P.f > 0) ? 'courseD' : 'courseG'; }
    else { P.anim = 'attente'; P.fr = (S.t * 5 + P.slot * 1.3) % 6; }
  }
  function maj(dt) {
    S.t += dt; S.tEtape += dt;
    const dtp = dt * TS;
    S.tp += dtp;
    for (const P of tous()) {
      P.cd = Math.max(0, P.cd - dt);
      if (P.coup && S.t >= P.coup.t) {
        const c = P.coup; P.coup = null;
        const b = S.balle;
        if (frappable(P) && b && Math.abs(b.x - P.x) < 2 && Math.abs(b.y - P.y) < 2.2 && b.z < 3.2) frappe(P, c.p, c.tau, c.dir);
        else S.journal.push(`contact raté ${P.nom} ${b && (b.x - P.x).toFixed(2)} ${b && (b.y - P.y).toFixed(2)} z ${b && b.z.toFixed(2)} fr ${frappable(P)}`);
      }
      if (!humain(P)) ordi(P, dt);
      bouger(P, dtp);
      animer(P, dt);
    }
    const b = S.balle;
    if (S.etape === 'service' && S.serveur && humain(S.serveur)) {
      S.attenteServ += dt;
      if (S.attenteServ > 9) servir(S.serveur, .45);
    }
    if (b) {
      if (b.lance) {
        // lancer de balle au service, en temps réel
        b.vz -= G * dt; b.z += b.vz * dt;
        if (S.tEtape >= .75) frappeService(S.serveur);
      } else {
        const n = 6;
        for (let i = 0; i < n; i++) {
          const ev = pas(b, dtp / n);
          if (ev === 'filet' && S.etape === 'echange') {
            SON.filet();
            if (b.service) faute('FILET'); else point(1 - b.frappeur.eq, 'FILET !', '#ff6b5e');
          } else if (ev === 'rebond') { S.cible = null; rebond(); }
        }
        b.trace.push({ x: b.x, y: b.y, z: b.z }); if (b.trace.length > 9) b.trace.shift();
        if (S.etape === 'echange' && b.rebonds >= 1 && Math.abs(b.y) > 22) point(b.frappeur.eq, ...texteGagnant(b));
      }
    }
    for (const m of S.marques) m.t += dt;
    if (S.cible) S.cible.t += dt;
    for (const u of S.bulles) u.t += dt;
    S.bulles = S.bulles.filter((u) => u.t < 1.1);
    S.marques = S.marques.filter((m) => m.t < 1.6);
  }

  // ----- dessin -----
  // l'ancien découpage des gestes, en images : la logique du jeu compte dedans ; le dessin le convertit
  const NB0 = { attente: 6, course: 8, coupdroit: 11, revers: 11, service: 14, joie: 8 };
  const BOUCLE_T = new Set(['attente', 'course', 'joie']);
  const ANIM_NB = { attente: 'attente', courseG: 'course', courseD: 'course', coupdroit: 'coupdroit', revers: 'revers', service: 'service', joie: 'joie' };
  function dessinerJoueur(P) {
    // le personnage du joueur (sa tenue, ses couleurs), colorié par perso.js
    const pl = plancheDe('tennis', P.slot); if (!pl) return;
    const vue = P.eq === 0 ? 'pres' : 'loin', V = pl.meta.vues[vue];
    const anim = P.anim in ANIM_NB ? P.anim : 'attente';
    const a = ANIM_NB[anim], n = pl.meta.anims[a], n0 = NB0[a];
    const i = BOUCLE_T.has(a) ? Math.floor(Math.max(0, P.fr) * n / n0) % n : Math.min(n - 1, Math.max(0, Math.round(P.fr * (n - 1) / (n0 - 1))));
    const c = pl.c[`${vue}_${anim}_${String(i).padStart(2, '0')}`]; if (!c) return;
    const p = proj(P.x, P.y, 0);
    const s = ech * V.prof / p.zc, k = s / pl.f;
    g.drawImage(pl.pages[c[6]], c[0], c[1], c[2], c[3], p.x + (c[4] - V.ax) * s, p.y + (c[5] - V.ay) * s, c[2] * k, c[3] * k);
    // étiquette : le nom au-dessus de la tête
    if (P.j || true) {
      const t = proj(P.x, P.y, 2.15);
      const fs = Math.max(11, Math.min(22, t.k * .2));
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(P.nom).width + fs * 1.1;
      g.globalAlpha = .92;
      g.fillStyle = COULEURS[P.slot];
      g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
      g.beginPath(); g.moveTo(t.x - fs * .3, t.y - fs * .17); g.lineTo(t.x + fs * .3, t.y - fs * .17); g.lineTo(t.x, t.y + fs * .25); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(P.nom, t.x, t.y - fs * .82);
      g.globalAlpha = 1;
    }
  }
  function dessinerBalle(b) {
    const p = proj(b.x, b.y, b.z);
    const r = Math.max(3.2, p.k * R * 2.3);
    // traînée
    if (b.trace.length > 1 && !b.lance) {
      for (let i = 1; i < b.trace.length; i++) {
        const a = proj(b.trace[i - 1].x, b.trace[i - 1].y, b.trace[i - 1].z), c = proj(b.trace[i].x, b.trace[i].y, b.trace[i].z);
        g.strokeStyle = `rgba(230,255,120,${i / b.trace.length * .45})`; g.lineWidth = r * 1.4 * i / b.trace.length; g.lineCap = 'round';
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.stroke();
      }
    }
    const gr = g.createRadialGradient(p.x - r * .35, p.y - r * .35, r * .1, p.x, p.y, r);
    gr.addColorStop(0, '#fbffd0'); gr.addColorStop(.45, '#d9f03a'); gr.addColorStop(1, '#8aa312');
    g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
  }
  function ombreBalle(b) {
    const p = proj(b.x, b.y, 0);
    const r = Math.max(2.5, p.k * R * 2.6);
    const a = borne(.55 - b.z * .12, .12, .55);
    g.fillStyle = `rgba(0,10,30,${a})`;
    g.beginPath(); g.ellipse(p.x, p.y, r * 1.3, r * .55, 0, 0, TAU); g.fill();
  }
  function dessinerMarques() {
    for (const m of S.marques) {
      const p = proj(m.x, m.y, 0), a = 1 - m.t / 1.6;
      g.strokeStyle = m.out ? `rgba(255,80,70,${a})` : `rgba(255,255,255,${a * .8})`;
      g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(p.x, p.y, p.k * .14 * (1 + m.t * .4), p.k * .06 * (1 + m.t * .4), 0, 0, TAU); g.stroke();
    }
  }
  function dessinerCible() {
    const c = S.cible; if (!c || !S.balle || S.balle.mort) return;
    const r = .55, o = proj(c.x, c.y, 0);
    const rx = Math.abs(proj(c.x + r, c.y, 0).x - proj(c.x - r, c.y, 0).x) / 2;
    const ry = Math.abs(proj(c.x, c.y - r, 0).y - proj(c.x, c.y + r, 0).y) / 2;
    const a = Math.min(1, c.t / .15), pulse = 1 + .12 * Math.sin(c.t * 14);
    g.save(); g.globalAlpha = a;
    g.fillStyle = c.c + '33'; g.beginPath(); g.ellipse(o.x, o.y, rx, ry, 0, 0, TAU); g.fill();
    g.lineWidth = Math.max(2, rx * .09); g.strokeStyle = c.c;
    g.beginPath(); g.ellipse(o.x, o.y, rx * pulse, ry * pulse, 0, 0, TAU); g.stroke();
    g.lineWidth = Math.max(1.5, rx * .06); g.strokeStyle = '#ffffffcc';
    g.beginPath(); g.ellipse(o.x, o.y, rx * .45, ry * .45, 0, 0, TAU); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(o.x, o.y, rx * .1, ry * .1, 0, 0, TAU); g.fill();
    g.restore();
  }
  function dessinerFilet() {
    const d = IMG.donnees; if (!IMG.filet || !d) return;
    const f = d.filet;
    g.drawImage(IMG.filet, ox + f.x * ech, oy + f.y * ech, IMG.filet.width * ech, IMG.filet.height * ech);
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#0b1a2a'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement du court…', W / 2, H / 2);
      return;
    }
    dessinerMarques();
    dessinerCible();
    const b = S.balle;
    if (b && !b.lance) ombreBalle(b);
    const objets = tous().map((P) => ({ y: P.y, f: () => dessinerJoueur(P) }));
    objets.push({ y: 0, f: dessinerFilet });
    if (b) objets.push({ y: b.y - (b.lance ? -.01 * S.serveur.f : 0) + (b.lance ? -S.serveur.f * .3 : 0), f: () => dessinerBalle(b) });
    objets.sort((a, c) => c.y - a.y).forEach((o) => o.f());
  }
  // le tableau de score, façon retransmission télé
  function tableau() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const x0 = W * .025, y0 = H * .045, hL = u * 5.2, wN = u * 30, wC = u * 6.2;
    const dec = S.pts[0] === 3 && S.pts[1] === 3;
    g.save();
    g.shadowColor = '#0008'; g.shadowBlur = u * 2;
    g.fillStyle = '#0a1830ee'; g.beginPath(); g.roundRect(x0, y0, wN + wC * 2, hL * 2, u * 1.2); g.fill();
    g.shadowBlur = 0;
    for (let e = 0; e < 2; e++) {
      const y = y0 + e * hL;
      const eq = S.eq[1 - e]; // en haut : l'équipe du fond
      const ei = 1 - e;
      // pastilles de couleur
      eq.forEach((P, i) => { g.fillStyle = COULEURS[P.slot]; g.fillRect(x0 + u * .6 + i * u * .9, y + hL * .2, u * .6, hL * .6); });
      g.fillStyle = '#fff'; g.font = `800 ${u * 2.4}px Nunito, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      const nom = eq.map((P) => P.nom).join(' / ');
      g.fillText(nom.length > 22 ? nom.slice(0, 21) + '…' : nom, x0 + u * 2.6 + (eq.length - 1) * u * .9, y + hL / 2);
      if (S.serveur && S.serveur.eq === ei && S.phase === 'jeu') {
        g.fillStyle = '#d9f03a'; g.beginPath(); g.arc(x0 + wN - u * 1.4, y + hL / 2, u * .75, 0, TAU); g.fill();
      }
      g.fillStyle = '#ffffff22'; g.fillRect(x0 + wN, y + u * .5, wC, hL - u);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `${u * 3}px 'Lilita One', sans-serif`;
      g.fillText(S.jeux[ei], x0 + wN + wC / 2, y + hL / 2 + u * .2);
      g.fillStyle = dec ? '#ffd34d' : '#2f7de1'; g.beginPath(); g.roundRect(x0 + wN + wC + u * .4, y + u * .5, wC - u * .8, hL - u, u * .6); g.fill();
      g.fillStyle = '#fff'; g.fillText(PTS[Math.min(3, S.pts[ei])], x0 + wN + wC * 1.5, y + hL / 2 + u * .2);
    }
    g.strokeStyle = '#ffffff22'; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + u, y0 + hL); g.lineTo(x0 + wN + wC * 2 - u, y0 + hL); g.stroke();
    // bandeau sous le tableau
    g.font = `800 ${u * 1.8}px Nunito, sans-serif`;
    const bandeau = `TENNIS · premier à ${S.but} jeux${dec ? ' · POINT DÉCISIF' : ''}`;
    g.fillStyle = '#d9f03a'; g.beginPath(); g.roundRect(x0, y0 + hL * 2 + u * .6, g.measureText(bandeau).width + u * 2, u * 3.2, u * .8); g.fill();
    g.fillStyle = '#0a1830'; g.textAlign = 'left'; g.font = `800 ${u * 1.8}px Nunito, sans-serif`;
    g.fillText(bandeau, x0 + u, y0 + hL * 2 + u * 2.25);
    // vitesse de la dernière frappe
    if (S.vitesse && S.vitesse.t < 2.6) {
      const a = Math.min(1, (2.6 - S.vitesse.t) * 2);
      g.globalAlpha = a;
      g.font = `${u * 3.2}px 'Lilita One', sans-serif`;
      const tw = g.measureText(S.vitesse.txt).width + u * 3;
      g.fillStyle = '#0a1830ee'; g.beginPath(); g.roundRect(W - tw - W * .025, y0, tw, u * 5.2, u * 1.2); g.fill();
      g.fillStyle = '#d9f03a'; g.textAlign = 'center';
      g.fillText(S.vitesse.txt, W - W * .025 - tw / 2, y0 + u * 2.8);
      g.globalAlpha = 1;
    }
    g.restore();
  }
  function bulles() {
    const u = H / 100;
    for (const b of S.bulles) {
      const p = proj(b.P.x, b.P.y, 2.75 + b.t * .8), a = Math.min(1, (1.1 - b.t) * 3);
      const e = b.gros ? 1 + .35 * Math.max(0, 1 - b.t / .2) : 1;
      g.globalAlpha = a; g.font = `${u * (b.gros ? 5.2 : 3.4) * e}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * (b.gros ? 1 : .7); g.strokeStyle = '#0a1830'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c || '#d9f03a'; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
  }
  function titres(dt) {
    const u = H / 100;
    if (S.vitesse) S.vitesse.t += dt;
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = 1.9;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .36); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 8 : 12)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#0a1830'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase !== 'salle' && S.sous) {
      g.font = `800 ${u * 2.6}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#0a1830d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 4.5, tw, u * 5, u * 2.5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sous, W / 2, u * 7);
    }
  }
  function effets(dt) {
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  // la caméra se rapproche un peu pendant le jeu et suit la balle, sans jamais montrer le bord de l'image
  function camera(dt) {
    let z = 1, fx = W / 2, fy = H / 2;
    const b = S.balle;
    if (S.phase === 'jeu' && IMG.pret) {
      z = 1.1;
      if (b) { const p = proj(b.x, b.y, Math.min(b.z, 2.5)); fx = p.x; fy = p.y; }
    }
    const k = Math.min(1, dt * 2.2);
    cam.s = lerp(cam.s, z, Math.min(1, dt * 1.5));
    cam.fx = lerp(cam.fx || W / 2, fx, k); cam.fy = lerp(cam.fy || H / 2, fy, k);
    const mx = (cam.s - 1) * W / 2, my = (cam.s - 1) * H / 2;
    let x = -(cam.fx - W / 2) * (cam.s - 1) * .9, y = -(cam.fy - H / 2) * (cam.s - 1) * .9;
    if (S.secousse > 0) { S.secousse = Math.max(0, S.secousse - dt); const f = S.secousse * H * .025; x += rnd(-f, f); y += rnd(-f, f); }
    cam.x = borne(x, -mx, mx); cam.y = borne(y, -my, my);
    fond.style.transform = cam.s > 1.0005 ? `translate(${cam.x}px,${cam.y}px) scale(${cam.s})` : '';
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else if (IMG.pret) { S.t += dt; for (const P of tous()) animer(P, dt); }
    camera(dt);
    g.save();
    g.translate(W / 2 + cam.x, H / 2 + cam.y); g.scale(cam.s, cam.s); g.translate(-W / 2, -H / 2);
    scene();
    bulles();
    g.restore();
    tableau();
    titres(dt);
    effets(dt);
  }
  function vitrine() {
    // en salle d'attente : deux joueurs posés sur le court
    S.eq = [[nouveauP(null, 0, 0)], [nouveauP(null, 1, 1)]];
    for (const P of tous()) { const h = homes(P); P.x = P.cx = h.x; P.y = P.cy = h.y; }
    S.eq[0][0].x = 1.2; S.eq[1][0].x = -1;
    S.serveur = null; S.balle = null;
  }

  return {
    id: 'tennis',
    debug: {
      S, IMG, proj, tous,
      // pour les tests : qui doit frapper maintenant (balle à moins de « marge » secondes)
      aFrapper: (marge = .12) => tous().filter((P) => P.j).map((P) => {
        if (S.etape === 'service' && S.serveur === P) return P.j.nom;
        if (!frappable(P) || P.cd > 0 || !P.plan) return null;
        const A = arrivee(P); return A && A.t / TS < marge ? P.j.nom : null;
      }).filter(Boolean),
    },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      Object.assign(cam, { s: 1, x: 0, y: 0, fx: 0, fy: 0 }); fond.style.transform = ''; S.cible = null;
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.pts = [0, 0]; S.jeux = [0, 0]; S.marques = [];
      vitrine();
      charger();
      hote.joueurs.forEach(ajout);
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf); clearTimeout(minuteur);
      cv.style.display = 'none'; fond.style.display = 'none'; fond.style.transform = ''; salle.style.display = 'none'; boutonsSouris.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; S.phase = 'salle'; S.balle = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      if (d.t === 'frappe') { const P = pDe(j); if (P) tenter(P, +d.p || .6, Number.isFinite(+d.dir) && d.dir !== null && d.dir !== undefined ? borne(+d.dir, -1, 1) : null); }
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
