// PROUT-RAFTING : toute l'équipe assise sur le bord d'une grosse bouée qui descend une rivière,
// les fesses dans le vide, les mains sur le boudin. La bouée est partagée en autant de parts que de
// joueurs : chacun glisse dans sa part (le bouton PROUT se déplace de gauche à droite sur le téléphone)
// et pète pour pousser la bouée de l'autre côté. Le courant est lent : à vous d'éviter les ronces
// (la bouée crève, on repart de la dernière bouée), les rochers et les berges.
// Décor, bouée, mascottes et fumée pré-rendus dans Blender (caméra orthographique basse, 32°) :
// Canvas 2D, sans 3D.
import { $, COULEURS, rnd, pick, SON, jouer } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ecartAngle = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

let R_SIEGE = 1.15;           // rayon où l'on est assis (sur le sommet du boudin)
const R_TUBE = 1.1;           // rayon du sommet du boudin (pour colorier les parts)
// la bouée mesure 1,42 m de rayon ; ses chocs sont un peu indulgents (le boudin s'écrase)
const R_BORD = 1.25;          // contre les berges (la rive est en pente douce)
const R_ROCHER = 1.3;         // contre les rochers
const R_RONCE = 1.22;         // contre les ronces : on pardonne les frôlements
const VIT_GLISSE = 1.7;       // vitesse quand on glisse sur le bord (rad/s) : on bouge délicatement
const MARGE = .24;            // de chaque côté de sa part, pour ne pas se marcher dessus (rad)
const COURANT = 1.0;          // le courant (m/s), volontairement lent
const POUSSEE = 1.75;         // un prout (m/s)
const VMAX = 4.6;
const GAZ_COUT = .25, GAZ_REGEN = .34;
const DEPART = 3, T_PLOUF = 2.3, INV = 2.4, FOCUS = .6;
const MOTS = ['PROUT !', 'POUÊT !', 'FRRRT !', 'PFFFT !', 'BRRRT !', 'PROUT !'];
// les parts de la bouée : la première est côté caméra (amont), les autres suivent dans le sens trigo
function parts(n) {
  n = Math.max(1, n);
  return [...Array(n).keys()].map((i) => {
    const c = -Math.PI / 2 + i * TAU / n, sc = Math.sin(c);
    // bouton vers la droite = vers la droite de l'écran (ou vers le haut pour les parts de côté)
    const sens = Math.abs(sc) > .3 ? (sc < 0 ? 1 : -1) : (Math.cos(c) > 0 ? 1 : -1);
    return { c, demi: n === 1 ? Math.PI : Math.PI / n - MARGE, sens };
  });
}
const fmtTemps = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}.${Math.floor((t % 1) * 10)}`;

export function creerRaft(hote) {
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv);
  const g = cv.getContext('2d');
  let W = 0, H = 0, ech = 1;
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
    ech = W / 1920;
  }
  addEventListener('resize', taille); taille();

  // ----- images et parcours -----
  const IMG = { pret: false, erreur: '', d: null, C: null, tuiles: [], sp: {}, bouee: {}, fumee: null, calques: null };
  let chargement = null, SE = Math.sin(.96), CE = Math.cos(.96), PPM = 120;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    const imgW = (nom) => img(`raft/${nom}.webp?v=11`).catch(() => img(`raft/${nom}.png?v=11`));
    chargement = fetch('raft/donnees.json?v=11').then((r) => r.json()).then((d) => {
      IMG.d = d; IMG.C = d.parcours; SE = Math.sin(IMG.C.elev); CE = Math.cos(IMG.C.elev); PPM = IMG.C.ppm;
      const n = IMG.C.ntuiles;
      const tuile = (k) => img(`raft/t${String(k).padStart(2, '0')}.jpg?v=11`).then((i) => { IMG.tuiles[k] = i; });
      const t = [tuile(0), tuile(1), tuile(2)];
      R_SIEGE = d.sp.r_siege || R_SIEGE;
      for (const nom of ['bouee', 'creve']) t.push(imgW(`bouee_${nom}`).then((i) => { IMG.bouee[nom] = i; }));
      t.push(imgW('fumee').then((i) => { IMG.fumee = i; }));
      t.push(imgW('calques').then((i) => { IMG.calques = i; }));
      // le reste de la rivière se charge ensuite, dans l'ordre de la descente
      Promise.all(t).then(async () => { for (let k = 3; k < n; k++) await tuile(k).catch(() => {}); });
      return Promise.all(t);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de la rivière introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }
  // berges à la hauteur y (interpolées)
  function berges(y) {
    const C = IMG.C, i = (y - C.y0) / C.pas, i0 = borne(Math.floor(i), 0, C.xl.length - 2), f = borne(i - i0, 0, 1);
    return [lerp(C.xl[i0], C.xl[i0 + 1], f), lerp(C.xr[i0], C.xr[i0 + 1], f)];
  }
  const centre = (y) => { const [a, b] = berges(y); return (a + b) / 2; };
  function courant(y) {
    const dx = centre(y + 1) - centre(y - 1), n = Math.hypot(dx, 2);
    return [dx / n * COURANT, 2 / n * COURANT];
  }
  const vDe = (y, z) => y * SE + z * CE;
  // monde -> écran
  const proj = (x, y, z = 0) => ({ x: W / 2 + x * PPM * ech, y: H * FOCUS - (vDe(y, z) - S.camV) * PPM * ech });

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, chrono: 0, camV: 0, check: 2, bouee: 0, crevaisons: 0,
    R: { x: 0, y: 2, vx: 0, vy: 0, inv: 0, creve: false, sec: 0, onde: 0 },
    fumees: [], ecume: [], stries: [], bulles: [], eclats: [], texte: null, sous: '', journal: [], tEnvoi: 0, record: 0,
  };
  try { S.record = +localStorage.getItem('raft-record') || 0; } catch {}
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#rf-salle'), aideClavier = $('#rf-souris');
  const touches = new Set();

  function nouveauP(j, slot) {
    return { j, slot, nom: j ? j.nom : '', th: -Math.PI / 2, s: 0, part: 0, bouge: 0, gaz: 1, prouts: 0, proutT: 0, fr: 0, anim: 'assis', plouf: null };
  }
  // chacun reçoit sa part de la bouée ; on reste au même endroit de sa part (s, de -1 à 1)
  let PARTS = parts(1);
  function repartirParts(placer) {
    PARTS = parts(P_.length);
    P_.forEach((P, i) => { P.part = i; if (placer) P.th = cibleDe(P); });
  }
  const cibleDe = (P) => { const q = PARTS[P.part] || PARTS[0]; return q.c + q.sens * P.s * q.demi; };
  const pDe = (j) => P_.find((P) => P.j === j);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'jeu') {
      // on monte à bord en cours de route, à la place libre la plus large
      const P = nouveauP(j, j.slot); P_.push(P); repartirParts(false); P.th = cibleDe(P);
    } else vitrine();
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    P_ = P_.filter((P) => P.j !== j);
    if (S.phase === 'jeu') repartirParts(false);
    if (S.phase === 'jeu' && !P_.length) { S.phase = 'salle'; S.etape = ''; vitrine(); }
    else if (S.phase !== 'jeu') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#rf-go').disabled = !joueurs.length;
    const n = joueurs.length;
    $('#rf-format').textContent = !n ? 'En attente des joueurs…' : `${n} joueur${n > 1 ? 's' : ''} sur la bouée${n > 1 ? ` · ${n} parts` : ''}${S.record ? ` · record : ${fmtTemps(S.record)}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    return {
      t: 'ecran', jeu: 'raft', phase: S.phase, etape: S.etape, nb: joueurs.length,
      places: P_.map((Q) => [Q.slot, +Q.th.toFixed(2)]), parts: partsTel(), s: P ? +P.s.toFixed(2) : 0, gaz: P ? +P.gaz.toFixed(2) : 1, prouts: P ? P.prouts : 0,
      reste: S.etape === 'depart' ? Math.max(0, Math.ceil(DEPART - S.tE)) : 0,
      chrono: S.chrono, crevaisons: S.crevaisons, bouee: S.bouee,
    };
  }
  const partsTel = () => P_.map((Q) => { const q = PARTS[Q.part] || PARTS[0]; return [Q.slot, +q.c.toFixed(3), +q.demi.toFixed(3), q.sens]; });
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'rfe', ev }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length || !IMG.pret) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.map((j) => nouveauP(j, j.slot)); repartirParts(true);
    Object.assign(S, { phase: 'jeu', etape: 'depart', tE: 0, chrono: 0, yMax: 0, tBloque: 0, coince: false, check: 2, bouee: 0, crevaisons: 0, journal: [], fumees: [], bulles: [], eclats: [], ecume: [] });
    const R = S.R; Object.assign(R, { x: centre(2), y: 2, vx: 0, vy: 0, inv: 0, creve: false, sec: 0 });
    S.texte = null; S.sous = P_.length > 1 ? 'Chacun sa part de la bouée : glissez-vous où il faut, votre prout pousse de l\'autre côté !' : 'Glissez-vous sur le bord : votre prout pousse la bouée de l\'autre côté !';
    SON.bip(440);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'course') { S.texte = { txt: 'PROUTEZ !', c: '#b8e04a', t: 0 }; S.sous = 'Évitez les ronces : un seul contact et la bouée crève !'; SON.bip(880); }
    majManettes();
  }
  function crever() {
    const R = S.R;
    R.creve = true; S.crevaisons++;
    S.journal.push(`crevé à y ${R.y.toFixed(1)} x ${R.x.toFixed(1)}`);
    etape('plouf');
    S.texte = { txt: 'CREVÉ !', c: '#ff5e5e', t: 0 };
    S.sous = S.bouee ? `Retour au drapeau ${S.bouee}…` : 'Retour au départ…';
    SON.pschit(); setTimeout(() => actif && SON.plouf(), 350);
    for (let i = 0; i < 40; i++) { const a = rnd(0, TAU); S.eclats.push({ x: R.x + Math.cos(a) * 1.2, y: R.y + Math.sin(a) * 1.2, z: .3, vx: Math.cos(a) * rnd(1, 4), vy: Math.sin(a) * rnd(1, 4), vz: rnd(1, 4), t: rnd(.5, 1), c: i % 3 ? '#ffffff' : '#ffc83a' }); }
    for (const P of P_) {
      const a = P.th + rnd(-.25, .25), d = rnd(1.85, 2.2);
      P.plouf = { x: R.x + Math.cos(a) * d, y: R.y + Math.sin(a) * d, t: rnd(0, 1) };
      signal(P, 'creve');
    }
  }
  // on repart de la dernière bouée, à l'endroit le plus dégagé
  function repartir() {
    const R = S.R, C = IMG.C;
    let mieux = null;
    for (let dy = -1; dy <= 3; dy += .5) {
      const y = S.check + dy, [xl, xr] = berges(y);
      for (let k = 1; k < 12; k++) {
        const x = lerp(xl + R_BORD, xr - R_BORD, k / 12);
        let d = 9;
        for (const r of C.ronces) d = Math.min(d, distRonce(r, x, y));
        for (const r of C.rochers) d = Math.min(d, Math.hypot(r.x - x, r.y - y) - r.r);
        const score = d - Math.abs(dy - 1) * .15;
        if (!mieux || score > mieux.s) mieux = { s: score, x, y };
      }
    }
    Object.assign(R, { x: mieux.x, y: mieux.y, vx: 0, vy: 0, creve: false, inv: INV });
    S.yMax = R.y; S.tBloque = 0; S.coince = false;
    for (const P of P_) { P.plouf = null; P.gaz = 1; }
    etape('course');
    S.texte = { txt: 'C\'EST REPARTI !', c: '#ffd34d', t: 0, petit: true };
    SON.ouf();
  }
  function arriver() {
    etape('arrivee');
    const nouveau = !S.record || S.chrono < S.record;
    if (nouveau) { S.record = S.chrono; try { localStorage.setItem('raft-record', String(S.chrono)); } catch {} }
    S.texte = { txt: 'ARRIVÉE !', c: '#ffd34d', t: 0, dur: 2.4 };
    S.sous = `${fmtTemps(S.chrono)} · ${S.crevaisons} crevaison${S.crevaisons > 1 ? 's' : ''}${nouveau ? ' · NOUVEAU RECORD !' : ''}`;
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .4, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#e8433a', '#2f7de1', '#ffc83a', '#58c25e', '#b8e04a', '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    for (const P of P_) signal(P, 'arrivee');
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    majManettes();
    const cl = [...P_].sort((a, b) => b.prouts - a.prouts);
    const lignes = cl.filter((P) => P.j && joueurs.includes(P.j)).map((P, i) => ({
      j: P.j, valeur: P.prouts, affiche: `${P.prouts} prout${P.prouts > 1 ? 's' : ''}`,
      detail: i === 0 && P.prouts > 0 ? 'Pétomane en chef !' : P.prouts ? 'Bon carburant' : 'Pas un seul…',
    }));
    cl.forEach((P, i) => { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'resultat', rang: i + 1, texte: `Arrivée en ${fmtTemps(S.chrono)} · ${P.prouts} prout${P.prouts > 1 ? 's' : ''}` }); });
    hote.afficherFin(`Arrivée en ${fmtTemps(S.chrono)} !`, lignes, demarrer);
  }

  // ----- les prouts -----
  function prout(P) {
    if (S.phase === 'salle' && P.j) return;
    if (P.plouf || (S.phase === 'jeu' && !['depart', 'course', 'arrivee'].includes(S.etape))) return;
    if (P.gaz < GAZ_COUT) { bulle(P, 'À SEC…', '#9fb3c8'); signal(P, 'sec'); return; }
    P.gaz -= GAZ_COUT; P.prouts++; P.proutT = .6;
    const R = S.R, ox = Math.cos(P.th), oy = Math.sin(P.th);
    if (S.phase === 'jeu' && S.etape === 'course') {
      R.vx -= ox * POUSSEE; R.vy -= oy * POUSSEE;
      const v = Math.hypot(R.vx, R.vy); if (v > VMAX) { R.vx *= VMAX / v; R.vy *= VMAX / v; }
    }
    R.sec = .18;
    // la fumée sort des fesses, vers l'extérieur de la bouée, et s'étale en traînant derrière
    const bx = R.x + ox * (R_SIEGE + .22), by = R.y + oy * (R_SIEGE + .22);
    const nf = IMG.d ? IMG.d.fumee.n : 8;
    // un jet serré d'abord, puis un gros nuage qui gonfle et traîne
    for (let i = 0; i < 18; i++) {
      const jet = i < 5, a = P.th + rnd(-1, 1) * (jet ? .22 : .5), v = jet ? rnd(2.2, 3.4) : rnd(.5, 2);
      S.fumees.push({
        x: bx + rnd(-.08, .08), y: by + rnd(-.08, .08), z: rnd(.3, .5), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(.05, .4),
        s: rnd(.3, .45), sm: jet ? rnd(.9, 1.3) : rnd(1.3, 2.1), rot: rnd(0, TAU), vr: rnd(-.9, .9), t: -i * .022, vie: rnd(1.5, 2.4), i: Math.floor(rnd(0, nf)), a: rnd(.5, .7),
      });
    }
    bulle(P, pick(MOTS), '#c6f05a');
    SON.prout(rnd(.85, 1.2));
    signal(P, 'prout');
  }
  function bulle(P, txt, c) { S.bulles = S.bulles.filter((b) => b.P !== P); S.bulles.push({ P, txt, c, t: 0 }); }

  // ----- physique -----
  function distSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1;
    const t = borne(((px - ax) * dx + (py - ay) * dy) / l, 0, 1);
    return [Math.hypot(px - ax - dx * t, py - ay - dy * t), t];
  }
  function distRonce(r, x, y) {
    let d = 99; const n = r.pts.length - 1;
    for (let i = 0; i < n; i++) {
      const [a, b] = [r.pts[i], r.pts[i + 1]];
      if (Math.abs(a[1] - y) > 6 && Math.abs(b[1] - y) > 6) continue;
      const [dd, t] = distSeg(x, y, a[0], a[1], b[0], b[1]);
      const rr = r.r * (1 - .55 * (i + t) / n) + .06;    // la ronce s'affine, les épines dépassent
      d = Math.min(d, dd - rr);
    }
    return d;
  }
  function physique(dt) {
    const R = S.R, C = IMG.C;
    const [cx, cy] = courant(R.y);
    const k = 1 - Math.exp(-.5 * dt);
    R.vx += (cx - R.vx) * k; R.vy += (cy - R.vy) * k;
    R.x += R.vx * dt; R.y += R.vy * dt;
    // berges : le radeau rebondit mollement
    let choc = 0;
    for (const dy of [-1, 0, 1]) {
      const [xl, xr] = berges(R.y + dy * R_BORD * .7);
      const m = R_BORD - Math.abs(dy) * .35;
      if (R.x - m < xl) { R.x = xl + m; if (R.vx < 0) { choc = Math.max(choc, -R.vx); R.vx = -R.vx * .45 + .2; } }
      if (R.x + m > xr) { R.x = xr - m; if (R.vx > 0) { choc = Math.max(choc, R.vx); R.vx = -R.vx * .45 - .2; } }
    }
    for (const r of C.rochers) {
      const dx = R.x - r.x, dy = R.y - r.y, d = Math.hypot(dx, dy), m = R_ROCHER + r.r;
      if (d < m && d > 1e-3) {
        const nx = dx / d, ny = dy / d; R.x = r.x + nx * m; R.y = r.y + ny * m;
        const vn = R.vx * nx + R.vy * ny;
        if (vn < 0) { choc = Math.max(choc, -vn); R.vx -= 1.5 * vn * nx; R.vy -= 1.5 * vn * ny; }
      }
    }
    if (choc > .6) { if (!jouer('raft.choc', { vol: .9 })) SON.rebond(); R.sec = .15; }
    if (R.inv <= 0 && !S.immortel) for (const r of C.ronces) if (distRonce(r, R.x, R.y) < R_RONCE) { crever(); return; }
    // bouées : points de reprise
    while (S.bouee < C.bouees.length && R.y > C.bouees[S.bouee]) {
      S.check = C.bouees[S.bouee]; S.bouee++;
      S.texte = { txt: `DRAPEAU ${S.bouee} !`, c: '#ff9f1c', t: 0, petit: true };
      SON.ouf(); majManettes();
    }
    if (R.y >= C.arrivee) arriver();
  }
  // on glisse doucement vers l'endroit choisi de sa part (le bouton PROUT du téléphone, ou les flèches)
  function marcher(P, dt) {
    if (P.j && P.j.souris) {
      const v = (touches.has('ArrowRight') || touches.has('KeyD') ? 1 : 0) - (touches.has('ArrowLeft') || touches.has('KeyA') || touches.has('KeyQ') ? 1 : 0);
      if (v) P.s = borne(P.s + v * 1.1 * dt, -1, 1);
    }
    const q = PARTS[P.part] || PARTS[0];
    // l'écart à la cible, mesuré dans la part (pas de raccourci par l'autre côté de la bouée)
    const d = cibleDe(P) - (q.c + ecartAngle(q.c, P.th));
    P.bouge = Math.abs(d) > .02 ? 1 : 0;
    if (!P.bouge) return;
    P.th += Math.sign(d) * Math.min(Math.abs(d), VIT_GLISSE * dt);
    P.th = ((P.th + Math.PI) % TAU + TAU) % TAU - Math.PI;
  }
  function animer(P, dt) {
    P.gaz = Math.min(1, P.gaz + GAZ_REGEN * dt);
    // P.fr : la phase du geste (0..1), quel que soit le nombre d'images rendues
    if (P.proutT > 0) { P.proutT -= dt; P.anim = 'prout'; P.fr = Math.min(.999, 1 - P.proutT / .6); return; }
    if (S.etape === 'arrivee' || S.phase === 'fin') { P.anim = 'joie'; P.fr = (P.fr + dt * 7 / 4) % 1; return; }
    if (P.bouge) { P.anim = 'glisse'; P.fr = (P.fr + dt * 9 / 4) % 1; return; }
    P.anim = 'assis'; P.fr = ((S.t * 2.2 + P.slot * 1.3) / 4) % 1;
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const R = S.R;
    R.inv = Math.max(0, R.inv - dt); R.sec = Math.max(0, R.sec - dt);
    for (const P of P_) { if (S.etape !== 'plouf') marcher(P, dt); animer(P, dt); if (P.plouf) P.plouf.t += dt; }
    if (S.etape === 'depart') {
      const r = Math.ceil(DEPART - S.tE); if (r !== S.tBip) { S.tBip = r; if (r > 0) SON.bip(440); majManettes(); }
      if (S.tE >= DEPART) etape('course');
    } else if (S.etape === 'course') {
      S.chrono += dt;
      physique(dt);
      // coincés contre un rocher ou une berge : un conseil au bout de 4 secondes
      if (R.y > (S.yMax || 0) + .4) { S.yMax = R.y; S.tBloque = 0; if (S.coince) { S.coince = false; S.sous = 'Évitez les ronces : un seul contact et la bouée crève !'; } }
      else if ((S.tBloque = (S.tBloque || 0) + dt) > 4 && !S.coince) {
        S.coince = true; S.sous = 'Coincés ? Reculez un peu, puis poussez sur le côté pour vous dégager !';
        for (const P of P_) signal(P, 'coince');
      }
    } else if (S.etape === 'plouf') {
      // les naufragés dérivent un peu
      const [cx, cy] = courant(R.y);
      for (const P of P_) if (P.plouf) { P.plouf.x += cx * .3 * dt; P.plouf.y += cy * .3 * dt; }
      if (S.tE >= T_PLOUF) repartir();
    } else if (S.etape === 'arrivee') {
      const [cx, cy] = courant(R.y); R.vx = lerp(R.vx, cx * .5, dt); R.vy = lerp(R.vy, cy * .5, dt); R.x += R.vx * dt; R.y += R.vy * dt;
      const [xl, xr] = berges(R.y); R.x = borne(R.x, xl + R_BORD, xr - R_BORD);
      if (S.tE >= 3.2) terminer();
    }
    // les téléphones suivent les places et le gaz
    S.tEnvoi += dt;
    if (S.tEnvoi > .12) {
      S.tEnvoi = 0;
      const pl = P_.map((Q) => [Q.slot, +Q.th.toFixed(2)]), pa = partsTel();
      for (const P of P_) if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'rf', pl, pa, gaz: +P.gaz.toFixed(2), prouts: P.prouts, chrono: +S.chrono.toFixed(1) });
    }
  }
  function effetsEau(dt) {
    const R = S.R;
    // la fumée : freinée par l'air, elle monte un peu, gonfle, tourne et s'efface
    for (const n of S.fumees) {
      n.t += dt; if (n.t < 0) continue;
      n.x += n.vx * dt; n.y += n.vy * dt; n.z += n.vz * dt;
      const fr = Math.exp(-2.2 * dt); n.vx *= fr; n.vy *= fr; n.vz = n.vz * Math.exp(-1 * dt) + .12 * dt;
      n.s = lerp(n.s, n.sm, 1 - Math.exp(-1.6 * dt)); n.rot += n.vr * dt;
    }
    S.fumees = S.fumees.filter((n) => n.t < n.vie);
    for (const e of S.eclats) { e.t -= dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z = Math.max(0, e.z + e.vz * dt); e.vz -= 9 * dt; }
    S.eclats = S.eclats.filter((e) => e.t > 0);
    // sillage derrière le radeau
    const v = Math.hypot(R.vx, R.vy);
    if (IMG.pret && !R.creve && S.phase !== 'salle' && v > .2 && Math.random() < dt * 14) {
      const a = Math.atan2(-R.vy, -R.vx) + rnd(-.8, .8);
      S.ecume.push({ x: R.x + Math.cos(a) * 1.45, y: R.y + Math.sin(a) * 1.45, t: 0, vie: rnd(.7, 1.2), r: rnd(.05, .1) });
    }
    for (const e of S.ecume) { e.t += dt; e.r += dt * .22; }
    S.ecume = S.ecume.filter((e) => e.t < e.vie);
    R.onde = (R.onde + dt) % 1.1;
    // stries du courant
    if (IMG.pret) {
      const yBas = R.y - 6, yHaut = R.y + 12;
      while (S.stries.length < 34) S.stries.push({ u: rnd(.1, .9), y: rnd(yBas, yHaut), l: rnd(.25, .6), a: rnd(.08, .18) });
      for (const s of S.stries) {
        s.y += COURANT * dt * (.7 + s.u * (1 - s.u) * 1.2);
        if (s.y > yHaut || s.y < yBas) { s.y = s.y > yHaut ? rnd(yBas, yBas + 2) : rnd(yHaut - 2, yHaut); s.u = rnd(.06, .94); }
      }
    }
  }

  // ----- dessin -----
  const k0 = () => ech * PPM / IMG.d.sp.ppm;      // pixels du rendu (180 px/m) -> écran
  function dessinerTuiles() {
    const C = IMG.C, hm = C.htuile / PPM, hEcr = C.htuile * ech;
    for (let k = 0; k < C.ntuiles; k++) {
      const yTop = H * FOCUS - (C.v0 + (k + 1) * hm - S.camV) * PPM * ech;
      if (yTop > H || yTop + hEcr < 0) continue;
      const t = IMG.tuiles[k];
      if (t) g.drawImage(t, 0, Math.floor(yTop), W, Math.ceil(hEcr) + 1);
      else { g.fillStyle = '#2f7f9c'; g.fillRect(0, yTop, W, hEcr + 1); }
    }
  }
  function dessinerEau() {
    g.save(); g.lineCap = 'round';
    for (const s of S.stries) {
      const [xl, xr] = berges(s.y), x = lerp(xl, xr, s.u), [cx, cy] = courant(s.y);
      const a = proj(x, s.y), b = proj(x + cx * s.l, s.y + cy * s.l);
      g.strokeStyle = `rgba(255,255,255,${s.a * .55})`; g.lineWidth = 3.5 * ech;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    for (const e of S.ecume) {
      const p = proj(e.x, e.y), a = (1 - e.t / e.vie) * .4;
      g.fillStyle = `rgba(255,255,255,${a})`; g.beginPath(); g.ellipse(p.x, p.y, e.r * PPM * ech, e.r * PPM * ech * SE, 0, 0, TAU); g.fill();
    }
    const R = S.R;
    if (!R.creve) {
      // l'onde autour de la bouée
      const p = proj(R.x, R.y), u = R.onde / 1.1, rr = (1.5 + u * .8) * PPM * ech;
      g.strokeStyle = `rgba(255,255,255,${.3 * (1 - u)})`; g.lineWidth = 3 * ech;
      g.beginPath(); g.ellipse(p.x, p.y, rr, rr * SE, 0, 0, TAU); g.stroke();
    }
    g.restore();
  }
  // position (au sol de la bouée) de la mascotte
  const placeP = (P) => P.plouf ? [P.plouf.x, P.plouf.y] : [S.R.x + Math.cos(P.th) * R_SIEGE, S.R.y + Math.sin(P.th) * R_SIEGE];
  function dessinerSprite(P, x, y, z, alpha = 1) {
    // le personnage du joueur (sa tenue, ses couleurs), colorié par perso.js
    const pl = plancheDe('raft', P.slot); if (!pl) return;
    const d = pl.meta;
    const anim = P.plouf ? 'plouf' : P.anim, nd = d.dirs[anim], n = d.nb[anim];
    const dir = nd > 1 ? ((Math.round(P.th / (TAU / nd)) % nd) + nd) % nd : 0;
    const i = Math.min(n - 1, Math.max(0, Math.floor((P.plouf ? (P.plouf.t * 7 / 6) % 1 : P.fr) * n) % n));
    const c = pl.c[`${anim}_${dir}_${String(i).padStart(2, '0')}`]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c, k = ech * PPM / d.ppm, p = proj(x, y, z);
    g.globalAlpha = alpha;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * k, p.y + (dy - d.ay) * k, sw / pl.f * k, sh / pl.f * k);
    g.globalAlpha = 1;
  }
  // les parts de la bouée, peintes sur le sommet du boudin aux couleurs des joueurs
  function dessinerParts(p, clign) {
    if (P_.length < 2) return;
    const rx = R_TUBE * PPM * ech, ry = rx * SE, n = P_.length;
    g.save(); g.lineCap = 'butt';
    for (const P of P_) {
      const q = PARTS[P.part]; if (!q) continue;
      const a1 = q.c - Math.PI / n + .05, a2 = q.c + Math.PI / n - .05;
      g.globalAlpha = .5 * clign; g.strokeStyle = COULEURS[P.slot]; g.lineWidth = .17 * PPM * ech;
      g.beginPath(); g.ellipse(p.x, p.y, rx, ry, 0, -a1, -a2, true); g.stroke();
    }
    // les séparations
    g.globalAlpha = .85 * clign; g.strokeStyle = '#1d2b3a'; g.lineWidth = 4 * ech;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i + .5) * TAU / n, c = Math.cos(a), s2 = Math.sin(a);
      g.beginPath(); g.moveTo(p.x + c * rx * .9, p.y - s2 * ry * .9); g.lineTo(p.x + c * rx * 1.1, p.y - s2 * ry * 1.1); g.stroke();
    }
    g.restore();
  }
  function dessinerRadeau() {
    const R = S.R, d = IMG.d, k = k0(), b = d.bouee;
    const bob = Math.sin(S.t * 2.3) * .025 + (R.sec > 0 ? Math.sin(R.sec * 60) * R.sec * .25 : 0);
    const p = proj(R.x, R.y, bob);
    const clign = R.inv > 0 && Math.floor(R.inv * 8) % 2 ? .45 : 1;
    const img = (nom) => { const i = IMG.bouee[nom]; if (i) { g.globalAlpha = clign; g.drawImage(i, p.x - b.ax * k, p.y - b.ay * k, b.w * k, b.h * k); g.globalAlpha = 1; } };
    if (R.creve) {
      img('creve');
      for (const P of [...P_].sort((a, b2) => b2.plouf.y - a.plouf.y)) dessinerSprite(P, P.plouf.x, P.plouf.y, Math.sin(P.plouf.t * 3) * .04);
      return;
    }
    img('bouee');
    dessinerParts(proj(R.x, R.y, .45 + bob), clign);
    // du plus loin au plus près de la caméra
    for (const P of [...P_].sort((a, b2) => Math.sin(b2.th) - Math.sin(a.th))) {
      const [x, y] = placeP(P); dessinerSprite(P, x, y, bob, clign);
    }
  }
  // les rochers et les ronces devant la bouée repassent par-dessus
  function dessinerDevant() {
    const R = S.R, C = IMG.C, cq = IMG.d.calques, im = IMG.calques; if (!cq || !im) return;
    const devant = [];
    C.rochers.forEach((r, i) => { if (r.y < R.y && R.y - r.y < 3.5 && Math.abs(r.x - R.x) < 3.5) devant.push('rocher' + i); });
    C.ronces.forEach((r, i) => {
      let m = null;
      for (const q of r.pts) { const dd = Math.hypot(q[0] - R.x, q[1] - R.y); if (!m || dd < m.d) m = { d: dd, y: q[1] }; }
      if (m && m.d < 4 && m.y < R.y) devant.push('ronce' + i);
    });
    for (const nom of devant) {
      const c = cq[nom]; if (!c) continue;
      const x0 = W / 2 - 960 * ech, y0 = H * FOCUS - (c.vc - S.camV) * PPM * ech - 540 * ech;
      g.drawImage(im, c.sx, c.sy, c.w, c.h, x0 + c.x * ech, y0 + c.y * ech, c.w / c.f * ech, c.h / c.f * ech);
    }
  }
  function dessinerNuages() {
    const im = IMG.fumee, fz = IMG.d.fumee;
    for (const n of S.fumees) {
      if (n.t < 0) continue;
      const p = proj(n.x, n.y, n.z), sz = n.s * PPM * ech, u = n.t / n.vie;
      const a = n.a * Math.min(1, n.t * 12) * Math.min(1, 1.6 * (1 - u));
      if (a <= 0) continue;
      g.save(); g.globalAlpha = a; g.translate(p.x, p.y); g.rotate(n.rot);
      if (im) g.drawImage(im, n.i * fz.t, 0, fz.t, fz.t, -sz / 2, -sz / 2, sz, sz);
      g.restore();
    }
    for (const e of S.eclats) {
      const p = proj(e.x, e.y, e.z);
      g.globalAlpha = Math.min(1, e.t * 3); g.fillStyle = e.c; g.beginPath(); g.arc(p.x, p.y, 5 * ech, 0, TAU); g.fill(); g.globalAlpha = 1;
    }
  }
  function etiquettes() {
    const R = S.R, u = H / 100;
    for (const P of P_) {
      const [x, y] = placeP(P);
      const t = proj(x, y, P.plouf ? .75 : 1.5);
      const fs = Math.max(11, u * 1.9);
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(P.nom).width + fs * 1.1;
      g.globalAlpha = .92; g.fillStyle = COULEURS[P.slot];
      g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
      g.beginPath(); g.moveTo(t.x - fs * .3, t.y - fs * .17); g.lineTo(t.x + fs * .3, t.y - fs * .17); g.lineTo(t.x, t.y + fs * .25); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(P.nom, t.x, t.y - fs * .82);
      g.globalAlpha = 1;
    }
    for (const b of S.bulles) {
      const P = b.P, [x, y] = placeP(P);
      const p = proj(x, y, 1.95 + b.t * .9), a = Math.min(1, (1.1 - b.t) * 3), e = 1 + .3 * Math.max(0, 1 - b.t / .15);
      g.globalAlpha = Math.max(0, a); g.font = `${u * 4 * e}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .8; g.strokeStyle = '#2b3a12'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#1f6f9c'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement de la rivière…', W / 2, H / 2);
      return;
    }
    // la caméra suit le radeau en douceur (on voit plus loin devant que derrière)
    const C = IMG.C, hm = C.htuile / PPM;
    // en salle d'attente, le radeau remonte au-dessus du panneau des règles
    const cible = vDe(S.R.y, 0) + (S.phase === 'salle' ? -2.3 : .2);
    const haut = H * FOCUS / (PPM * ech), bas = H * (1 - FOCUS) / (PPM * ech);
    const vmin = C.v0 + bas, vmax = C.v0 + C.ntuiles * hm - haut;
    S.camV = borne(S.camV ? lerp(S.camV, cible, .08) : cible, vmin, vmax);
    dessinerTuiles();
    dessinerEau();
    dessinerRadeau();
    dessinerDevant();
    dessinerNuages();
    etiquettes();
  }
  function hud() {
    if (!IMG.pret || S.phase === 'salle') return;
    const u = H / 100, C = IMG.C;
    // chrono
    g.font = `${u * 4.4}px 'Lilita One', sans-serif`;
    const txt = fmtTemps(S.chrono), tw = g.measureText('0:00.0').width + u * 8;
    g.fillStyle = '#0d2a3ae6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 2, tw, u * 6.4, u * 3.2); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2 + u * 1.9, u * 5.4);
    g.strokeStyle = '#fff'; g.lineWidth = u * .45; g.beginPath(); g.arc(W / 2 - tw / 2 + u * 3.2, u * 5.2, u * 1.4, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(W / 2 - tw / 2 + u * 3.2, u * 5.2); g.lineTo(W / 2 - tw / 2 + u * 3.2, u * 4.3); g.moveTo(W / 2 - tw / 2 + u * 3.2, u * 5.2); g.lineTo(W / 2 - tw / 2 + u * 3.9, u * 5.6); g.stroke();
    // progression : une barre verticale à droite, avec les bouées
    const bx = W - u * 4.5, by0 = u * 14, by1 = H - u * 14, hb = by1 - by0;
    g.fillStyle = '#0d2a3acc'; g.beginPath(); g.roundRect(bx - u * .9, by0 - u, u * 1.8, hb + u * 2, u * .9); g.fill();
    const yb = (y) => by1 - borne(y / C.arrivee, 0, 1) * hb;
    g.fillStyle = '#5fd0ff'; g.beginPath(); g.roundRect(bx - u * .45, yb(S.R.y), u * .9, by1 - yb(S.R.y), u * .45); g.fill();
    C.bouees.forEach((y, i) => { g.fillStyle = i < S.bouee ? '#ff9f1c' : '#ffffff55'; g.beginPath(); g.arc(bx, yb(y), u * 1, 0, TAU); g.fill(); });
    g.fillStyle = '#fff'; g.font = `${u * 2.2}px 'Lilita One', sans-serif`; g.fillText('🏁', bx, by0 - u * 2.8);
    g.fillStyle = '#ffc83a'; g.strokeStyle = '#e8433a'; g.lineWidth = u * .5; g.beginPath(); g.arc(bx, yb(S.R.y), u * 1.4, 0, TAU); g.fill(); g.stroke();
    // cartes des joueurs : réserve de gaz et prouts
    P_.forEach((P, i) => {
      const w = u * 27, h = u * 9.5, x = W * .02, y = u * 14 + i * (h + u * 2);
      g.fillStyle = '#0d2a3ae6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      if (!medaillon(g, P.slot, P.plouf ? 'peur' : P.proutT > 0 || S.etape === 'arrivee' ? 'joie' : 'normal', x + u * 5.8, y + h / 2, u * 3.6, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 5.8, y + h / 2, u * 3.6, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `${u * 2.5}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 10 ? P.nom.slice(0, 9) + '…' : P.nom, x + u * 10.8, y + h * .32);
      g.textAlign = 'right'; g.fillStyle = '#c6f05a'; g.fillText(`${P.prouts}`, x + w - u * 1.4, y + h * .32);
      const gw = w - u * 13.2;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(x + u * 10.8, y + h * .62, gw, u * 1.5, u * .75); g.fill();
      g.fillStyle = P.gaz >= GAZ_COUT ? '#b8e04a' : '#7d8f5a'; g.beginPath(); g.roundRect(x + u * 10.8, y + h * .62, Math.max(u * 1.5, gw * P.gaz), u * 1.5, u * .75); g.fill();
    });
    if (S.etape === 'depart') {
      const r = Math.max(0, Math.ceil(DEPART - S.tE)), f = (DEPART - S.tE) % 1;
      g.save(); g.globalAlpha = .9; g.translate(W / 2, H * .36); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 20}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#0d2a3a'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#ffc83a'; g.fillText(r, 0, 0); g.restore();
    }
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.1);
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a; g.translate(W / 2, H * .3); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7.5 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#0d2a3a'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0); g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#0d2a3ad9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
    if (IMG.pret) {
      if (S.phase === 'jeu') maj(dt);
      else { S.t += dt; for (const P of P_) { marcher(P, dt); animer(P, dt); } if (S.phase === 'salle') vitrineAnim(dt); }
      effetsEau(dt);
    }
    scene();
    hud();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : le radeau attend au départ, l'équipe s'échauffe
  function vitrine() {
    const n = Math.max(2, joueurs.length);
    P_ = [...Array(n).keys()].map((i) => { const j = joueurs[i]; const P = nouveauP(j || null, j ? j.slot : i); P.nom = j ? j.nom : ''; return P; });
    repartirParts(true);
    if (IMG.pret) Object.assign(S.R, { x: centre(2), y: 2, vx: 0, vy: 0, creve: false, inv: 0 });
    S.tVit = 1;
  }
  function vitrineAnim(dt) {
    S.tVit = (S.tVit || 0) - dt;
    if (S.tVit <= 0) { S.tVit = rnd(1.2, 2.6); const P = pick(P_); if (P) prout(P); }
  }

  // ----- boutons télé -----
  $('#rf-go').onclick = demarrer;
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    if (e.code === 'Space') { const P = P_.find((Q) => Q.j && Q.j.souris); if (P) prout(P); }
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'raft',
    debug: { S, IMG, proj, get P() { return P_; }, get PARTS() { return PARTS; }, prout, distRonce, berges, cibleDe },
    entrer() {
      actif = true; cv.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.fumees = []; S.bulles = []; S.camV = 0;
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      charger().then(() => { if (actif && S.phase === 'salle') vitrine(); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; touches.clear();
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'pos' && P && Number.isFinite(+d.s)) P.s = borne(+d.s, -1, 1);
      else if (d.t === 'prout' && P) prout(P);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
