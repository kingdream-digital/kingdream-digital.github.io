// TOTEM VIKING : chaque joueur est debout en haut de son totem, un gros marteau viking en main.
// La brique sous ses pieds a une flèche, à gauche ou à droite : on frappe de ce côté (bouton GAUCHE
// ou DROITE du téléphone) et la brique vole en éclats, le viking descend d'un cran. Mauvais côté :
// le marteau rebondit et on est étourdi. Le bouclier se frappe 2 fois, la glace 3 fois, et la rune
// magique lance un sort au joueur en tête (+3 briques, commandes inversées, brouillard).
// Le premier arrivé en bas gagne la course ; classement 1, 2, 3, 4, et des points sur plusieurs courses.
// Images pré-rendues dans Blender (décor, briques, personnages au marteau) : Canvas 2D, sans 3D.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const T_FRAPPE = .22, ATTENTE = .14;     // durée de l'animation de frappe ; délai mini entre deux coups
const T_ETOURDI = 1.0;                   // mauvais côté
const PTS = [3, 2, 1, 0];                // points par place
const MAX_BRIQUES = 22;
const SORTS = {
  pile: { nom: '+3 BRIQUES', c: '#ffc21a', dur: 0 },
  inverse: { nom: 'COMMANDES INVERSÉES', c: '#ff3fb4', dur: 4 },
  brouillard: { nom: 'BROUILLARD', c: '#bff4ff', dur: 3.5 },
};
const NIVEAUX = [
  { nom: 'Facile', pas: .5, erreur: .13 },
  { nom: 'Normal', pas: .36, erreur: .075 },
  { nom: 'Fort', pas: .25, erreur: .035 },
];
const PV = { bois: 1, bouclier: 2, glace: 3, rune: 1 };
const RANGS = ['1er', '2e', '3e', '4e'];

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
  bois: () => { sonBruit(700, 1.5, .5, .12, 'bandpass'); sonOsc(180, 90, .3, .1, 'triangle'); },
  glace: () => { for (let i = 0; i < 4; i++) sonBruit(3000 + Math.random() * 2500, 8, .25, .06, 'bandpass', i * .03); sonOsc(1800, 900, .08, .12, 'sine'); },
  metal: () => { sonOsc(880, 860, .25, .35, 'triangle'); sonOsc(1320, 1300, .12, .3, 'sine'); },
  bong: () => { sonOsc(140, 120, .5, .5, 'sine'); sonOsc(420, 300, .15, .25, 'square'); },
  magie: () => { for (let i = 0; i < 6; i++) sonOsc(500 + i * 160, 900 + i * 200, .07, .14, 'sine', i * .05); },
  pop: () => { sonOsc(260, 520, .2, .12, 'triangle'); },
};
habiller('totem', SONS, {});

export function creerTotem(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#1c0b3d center/cover no-repeat';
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
  const IMG = { pret: false, erreur: '', d: null, atlas: null };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('totem/donnees.json?v=1').then((r) => r.json()).then((d) => {
      IMG.d = d; regler(d);
      fond.style.backgroundImage = 'url(totem/fond.jpg?v=1)';
      return Promise.all([img('totem/fond.jpg?v=1'), img('totem/briques.webp?v=1').then((i) => { IMG.atlas = i; })]);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du village viking introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }
  const HB = () => IMG.d.brique.h;

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, course: 0, nbCourses: 2, hauteur: 15, niveau: 1, ordis: -1,
    seq: [], places: 0, eclats: [], volantes: [], bulles: [], eclairs: [], texte: null, sous: '', secousse: 0, finDans: -1,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  // la neige qui tombe devant le décor (trois profondeurs : petits flocons lents au fond, gros devant)
  const flocons = Array.from({ length: 140 }, (_, i) => ({ x: Math.random(), y: Math.random(), p: i % 3, ph: Math.random() * TAU }));
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#tt-salle'), aideClavier = $('#tt-souris');

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, col: 0, pile: [], z: 0, vz: 0, anim: 'attente', tA: 0, cote: 'g', cd: 0,
      etourdi: 0, inverse: 0, brouillard: 0, monte: 0, rang: 0, pts: 0, joie: false,
      st: { coups: 0, rates: 0, sorts: 0, places: [] }, ia: { t: 0 } };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const enCourse = () => P_.filter((P) => !P.rang);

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
    document.querySelectorAll('#tt-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#tt-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#tt-format').textContent = !n ? 'En attente des joueurs…' : `${tot} viking${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    const etape = S.phase === 'jeu' ? (!P ? 'regarde' : P.rang && S.etape === 'course' ? 'arrive' : S.etape) : S.phase;
    return {
      t: 'ecran', jeu: 'totem', phase: S.phase, etape, nb: joueurs.length,
      course: S.course, courses: S.nbCourses, pts: P ? P.pts : 0, rang: P ? P.rang : 0,
      reste: P ? P.pile.length : 0, total: S.hauteur,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'tt', ev, ...x }); }

  // ----- la pile -----
  function sequence(n) {
    // la même suite pour tout le monde : c'est une vraie course
    const L = []; let dRune = 0;
    for (let i = 0; i < n; i++) {
      const r = Math.random(); dRune++;
      let s = 'bois';
      if (i >= 2 && i < n - 1) {
        if (r < .13 && dRune > 2) { s = 'rune'; dRune = 0; }
        else if (r < .27) s = 'bouclier';
        else if (r < .36) s = 'glace';
      }
      L.push({ s, c: Math.random() < .5 ? 'g' : 'd' });
    }
    return L;          // L[0] = la brique du haut
  }
  const brique = (b) => ({ s: b.s, c: b.c, pv: PV[b.s] });
  const sommet = (P) => P.pile[P.pile.length - 1];
  const zSommet = (P) => P.pile.length * HB();
  const sorte = (b) => {
    const k = b.s === 'bouclier' ? (b.pv < 2 ? 'bouclier2' : 'bouclier') : b.s === 'glace' ? (b.pv === 3 ? 'glace' : b.pv === 2 ? 'glace2' : 'glace3') : b.s;
    return `${k}_${b.c}`;
  };

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    P_.sort((a, b) => a.slot - b.slot);
    S.phase = 'jeu'; S.course = 0;
    nouvelleCourse();
  }
  function colonnes(n) { return n === 2 ? [1, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3]; }
  function nouvelleCourse() {
    S.course++; S.places = 0; S.eclats = []; S.volantes = []; S.bulles = []; S.eclairs = []; S.finDans = -1;
    S.seq = sequence(S.hauteur);
    const cols = colonnes(P_.length);
    P_.forEach((P, i) => {
      Object.assign(P, { col: cols[i], pile: [...S.seq].reverse().map(brique), anim: 'attente', tA: 0, cd: 0, etourdi: 0, inverse: 0, brouillard: 0, monte: 0, rang: 0, joie: false });
      P.z = zSommet(P); P.vz = 0; P.ia.t = rnd(.6, 1.2);
    });
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: 'PRÊTS ?', c: '#ffc21a', t: 0 };
    S.sous = 'Frappez du côté de la flèche · le premier en bas gagne';
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'course') { S.texte = { txt: 'FRAPPEZ !', c: '#ffc21a', t: 0 }; S.sous = 'Bouclier : 2 coups · glace : 3 coups · rune : un sort pour celui qui mène'; SON.boum(); S.secousse = .2; }
    majManettes();
  }
  function arrive(P) {
    S.places++; P.rang = S.places; P.joie = true; P.pts += PTS[P.rang - 1] || 0; P.st.places.push(P.rang);
    S.bulles.push({ P, txt: RANGS[P.rang - 1] + ' !', c: P.rang === 1 ? '#ffc21a' : '#fff', t: 0, gros: true });
    if (P.rang === 1) { SON.fanfare(); S.texte = { txt: `${P.nom.toUpperCase()} EN BAS !`, c: COULEURS[P.slot], t: 0, petit: true, dur: 2 }; }
    else SON.bip(660);
    signal(P, 'arrive', { rang: P.rang });
    // le dernier n'a plus personne contre qui courir : il prend la dernière place
    const reste = enCourse();
    if (reste.length === 1 && P_.length > 1) { const D = reste[0]; S.places++; D.rang = S.places; D.pts += PTS[D.rang - 1] || 0; D.st.places.push(D.rang); signal(D, 'arrive', { rang: D.rang }); }
    if (!enCourse().length) S.finDans = 1.6;
    majManettes();
  }
  function finCourse() {
    S.etape = 'manche'; S.tE = 0;
    const premier = P_.find((P) => P.rang === 1);
    S.texte = { txt: premier ? `${premier.nom.toUpperCase()} GAGNE LA COURSE !` : 'FIN DE LA COURSE', c: premier ? COULEURS[premier.slot] : '#fff', t: 0, petit: true, dur: 3.4 };
    S.sous = `Course ${S.course} sur ${S.nbCourses} · 1er : ${PTS[0]} points, 2e : ${PTS[1]}, 3e : ${PTS[2]}`;
    majManettes();
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const moy = (P) => P.st.places.length ? P.st.places.reduce((a, b) => a + b, 0) / P.st.places.length : 9;
    const classe = [...P_].sort((a, b) => b.pts - a.pts || moy(a) - moy(b) || a.st.rates - b.st.rates);
    const champion = classe[0]; S.champion = champion;
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#36e3ff', '#ff3fb4', '#ffc21a', '#8b3dff', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffc21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P, i) => {
        const pl = P.st.places.map((r) => RANGS[r - 1]).join(', ');
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.pts, affiche: `${P.pts} point${P.pts > 1 ? 's' : ''}`, detail: `Places : ${pl || '-'} · ${P.st.rates} raté${P.st.rates > 1 ? 's' : ''}` });
        if (!P.j || !joueurs.includes(P.j)) return;
        hote.envoyer(P.j, { t: 'resultat', rang: i + 1, texte: i === 0 ? `Roi des vikings avec ${P.pts} point${P.pts > 1 ? 's' : ''} !` : `${P.pts} point${P.pts > 1 ? 's' : ''} · places : ${pl}` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- frapper -----
  function frapper(P, cote) {
    if (S.phase !== 'jeu' || S.etape !== 'course' || P.rang || P.cd > 0 || P.etourdi > 0 || !P.pile.length) return;
    if (P.inverse > 0) cote = cote === 'g' ? 'd' : 'g';
    P.cd = ATTENTE; P.anim = 'frappe_' + cote; P.tA = 0; P.cote = cote; P.st.coups++;
    const b = sommet(P);
    const zc = zSommet(P) - HB() / 2, x = IMG.d.cols[P.col];
    const sx = cote === 'g' ? -1 : 1;
    if (cote !== b.c) {
      // mauvais côté : le marteau rebondit
      P.etourdi = T_ETOURDI; P.st.rates++;
      SONS.bong(); S.secousse = Math.max(S.secousse, .06);
      S.bulles.push({ P, txt: 'BONG !', c: '#ff3fb4', t: 0 });
      for (let i = 0; i < 6; i++) S.eclats.push({ x: x + sx * .35, z: zc + .1, vx: rnd(-1, 1), vz: rnd(1, 3), t: rnd(.3, .5), c: '#ffffff', r: .03 });
      signal(P, 'rate');
      return;
    }
    b.pv--;
    if (b.pv > 0) {
      // bouclier ou glace : ça résiste encore
      (b.s === 'glace' ? SONS.glace : SONS.metal)();
      for (let i = 0; i < 8; i++) S.eclats.push({ x: x + sx * .3, z: zc, vx: sx * rnd(.5, 2.5), vz: rnd(.5, 3), t: rnd(.3, .6), c: b.s === 'glace' ? pick(['#ffffff', '#bff4ff']) : pick(['#cfd4e0', '#36e3ff']), r: .035 });
      signal(P, 'bon', { reste: P.pile.length });
      return;
    }
    // la brique part en éclats, de l'autre côté
    P.pile.pop();
    (b.s === 'glace' ? SONS.glace : SONS.bois)();
    S.volantes.push({ k: sorte({ ...b, pv: 1 }).replace(/glace3|glace2/, 'glace'), col: P.col, x, z: zc - HB() / 2, vx: -sx * rnd(3.5, 5), vz: rnd(2.5, 4), rot: 0, vr: -sx * rnd(6, 10), t: 0 });
    const cs = b.s === 'glace' ? ['#ffffff', '#bff4ff', '#5fd6f7'] : b.s === 'rune' ? ['#ff3fb4', '#8b3dff', '#2b1d4a'] : ['#c98a4a', '#a0602e', '#ffc21a'];
    for (let i = 0; i < 14; i++) S.eclats.push({ x: x + rnd(-.3, .3), z: zc + rnd(-.1, .1), vx: -sx * rnd(.5, 3.5), vz: rnd(.5, 4), t: rnd(.4, .8), c: pick(cs), r: rnd(.025, .05) });
    P.vz = 0;
    if (b.s === 'rune') lancerSort(P);
    if (!P.pile.length) arrive(P);
    else signal(P, 'bon', { reste: P.pile.length });
  }
  function lancerSort(P) {
    // la cible : celui qui mène (le moins de briques), sauf soi-même
    const autres = enCourse().filter((Q) => Q !== P);
    if (!autres.length) return;
    const C = autres.sort((a, b) => a.pile.length - b.pile.length)[0];
    const type = pick(Object.keys(SORTS));
    P.st.sorts++;
    SONS.magie();
    const a = { x: IMG.d.cols[P.col], z: zSommet(P) + 1 }, b = { x: IMG.d.cols[C.col], z: zSommet(C) + 1 };
    S.eclairs.push({ a, b, t: 0, c: SORTS[type].c, C, type, de: P });
    signal(P, 'lance', { sort: SORTS[type].nom, nom: C.nom });
  }
  function subir(C, type, de) {
    if (C.rang) return;
    S.bulles.push({ P: C, txt: SORTS[type].nom, c: SORTS[type].c, t: 0, petit: true });
    if (type === 'pile') {
      const n = Math.min(3, MAX_BRIQUES - C.pile.length);
      for (let i = 0; i < n; i++) C.pile.unshift(brique({ s: 'bois', c: Math.random() < .5 ? 'g' : 'd' }));
      C.monte = n * HB(); C.z += n * HB();
      SONS.pop();
    } else if (type === 'inverse') { C.inverse = SORTS.inverse.dur; SONS.magie(); }
    else { C.brouillard = SORTS.brouillard.dur; SONS.magie(); }
    signal(C, 'subi', { sort: SORTS[type].nom, type, dur: SORTS[type].dur, de: de.nom });
    majManettes();
  }

  // ----- l'ordinateur -----
  function ordi(P, dt) {
    if (S.etape !== 'course' || P.rang || P.etourdi > 0 || !P.pile.length) return;
    P.ia.t -= dt;
    if (P.ia.t > 0) return;
    const nv = NIVEAUX[S.niveau];
    P.ia.t = nv.pas * rnd(.75, 1.3);
    const b = sommet(P);
    let err = nv.erreur + (P.inverse > 0 ? .12 : 0);
    let c = b.c;
    if (P.brouillard > 0) c = Math.random() < .5 ? 'g' : 'd';
    else if (Math.random() < err) c = c === 'g' ? 'd' : 'g';
    if (P.inverse > 0) c = c === 'g' ? 'd' : 'g';      // il sait que c'est inversé (le plus souvent)
    frapper(P, c);
  }

  // ----- mise à jour -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.tA += dt;
      if (P.etourdi > 0) { P.etourdi -= dt; if (P.etourdi <= 0) majManettes(); }
      if (P.inverse > 0) { P.inverse -= dt; if (P.inverse <= 0) majManettes(); }
      if (P.brouillard > 0) P.brouillard -= dt;
      if (!humain(P)) ordi(P, dt);
      tomber(P, dt);
    }
    if (S.etape === 'pret') {
      const r = Math.ceil(3 - S.tE);
      if (r !== S.tBip && r > 0) { S.tBip = r; SON.bip(440); }
      if (S.tE >= 3) etape('course');
    } else if (S.etape === 'course') {
      if (S.finDans >= 0) { S.finDans -= dt; if (S.finDans < 0) finCourse(); }
    } else if (S.etape === 'manche') {
      if (S.tE >= 3.8) {
        if (S.course >= S.nbCourses) terminer();
        else nouvelleCourse();
      }
    }
    animer(dt);
  }
  function tomber(P, dt) {
    const but = zSommet(P);
    if (P.monte > 0) P.monte = Math.max(0, P.monte - dt * 2.2);
    if (P.z > but + 1e-3) { P.vz -= 16 * dt; P.z = Math.max(but, P.z + P.vz * dt); if (P.z === but) P.vz = 0; }
    else { P.z = but; P.vz = 0; }
  }
  function animer(dt) {
    for (const e of S.eclats) { e.vz -= 12 * dt; e.x += e.vx * dt; e.z += e.vz * dt; e.t -= dt; }
    S.eclats = S.eclats.filter((e) => e.t > 0 && e.z > -1.4);
    for (const v of S.volantes) { v.t += dt; v.vz -= 12 * dt; v.x += v.vx * dt; v.z += v.vz * dt; v.rot += v.vr * dt; }
    S.volantes = S.volantes.filter((v) => v.t < 1.4);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.3);
    for (const e of S.eclairs) { e.t += dt; if (e.t >= .55 && !e.fait) { e.fait = true; subir(e.C, e.type, e.de); } }
    S.eclairs = S.eclairs.filter((e) => e.t < .8);
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  // chaque brique est rendue à plusieurs étages (la perspective change avec la hauteur) : on prend le plus proche
  function etage(z) {
    const B = IMG.d.bandes || [0]; let b = 0;
    for (let i = 1; i < B.length; i++) if (Math.abs(B[i] - z) < Math.abs(B[b] - z)) b = i;
    return b;
  }
  function dessinerBrique(k, col, z) {
    const c = IMG.d.briques[`${col}_${etage(z)}_${k}`]; if (!c || !IMG.atlas) return;
    const [sx, sy, sw, sh, ax, ay] = c;
    const p = proj(IMG.d.cols[col], 0, z);
    g.drawImage(IMG.atlas, sx, sy, sw, sh, p.x - ax * ech, p.y - ay * ech, sw * ech, sh * ech);
  }
  function dessinerTotem(P) {
    const x = IMG.d.cols[P.col], h = HB();
    const sol = proj(x, 0, 0);
    g.save();
    g.beginPath(); g.rect(0, 0, W, sol.y + 1); g.clip();         // les briques ajoutées sortent du socle
    const dz = -P.monte;
    for (let i = 0; i < P.pile.length; i++) dessinerBrique(sorte(P.pile[i]), P.col, i * h + dz);
    g.restore();
    // le brouillard cache les flèches du haut
    if (P.brouillard > 0 && P.pile.length) {
      const a = Math.min(1, P.brouillard / .4, (SORTS.brouillard.dur - P.brouillard) / .3 + .2);
      const top = proj(x, 0, zSommet(P) + dz), k = top.k;
      g.save(); g.globalAlpha = a;
      for (let i = 0; i < 7; i++) {
        const t = S.t * 1.3 + i * 1.7;
        const cx = top.x + Math.sin(t) * k * .25 + (i - 3) * k * .14, cy = top.y + k * (.12 + .1 * Math.cos(t * .8 + i));
        const r = k * (.28 + .06 * Math.sin(t * 1.3));
        const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, '#f4f2ffee'); gr.addColorStop(1, '#f4f2ff00');
        g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
      }
      g.restore();
    }
  }
  function cadre(P, d) {
    // les boucles : un tour en tant de secondes, quel que soit le nombre d'images rendues
    const boucle = (a, duree, dec = 0) => ((S.t / duree + dec) % 1) * d.nb[a];
    let anim = 'attente', fr = boucle('attente', 2, P.slot * .27);
    if (S.phase === 'fin' && d.nb.danse1) { const champ = S.champion === P; anim = champ ? 'danse1' : 'defaite'; fr = boucle(anim, champ ? 1.1 : 1.8, P.slot * .2); }
    else if (P.joie) { anim = 'joie'; fr = boucle('joie', .9, P.slot * .13); }
    else if (P.etourdi > 0) { anim = 'etourdi'; fr = boucle('etourdi', .75); }
    else if (P.anim.startsWith('frappe') && P.tA < T_FRAPPE) { anim = P.anim; fr = Math.min(d.nb[anim] - 1, P.tA / T_FRAPPE * d.nb[anim]); }
    return `${anim}_0_${String(Math.floor(fr) % d.nb[anim]).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const x = IMG.d.cols[P.col];
    const zp = P.z - P.monte;
    const p = proj(x, 0, zp);
    // l'ombre sur la brique
    g.save(); g.globalAlpha = .35; g.fillStyle = '#1c0b3d';
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .3, p.k * .06, 0, 0, TAU); g.fill(); g.restore();
    const pl = plancheDe('totem', P.slot); if (!pl) return;
    const d = pl.meta, c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = ech * d.prof / p.zc;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    // étourdi : des étoiles qui tournent ; inversé : deux flèches qui tournent
    const t = proj(x, 0, zp + 1.55);
    if (P.etourdi > 0) {
      for (let i = 0; i < 3; i++) { const a = S.t * 6 + i * TAU / 3; etoile(t.x + Math.cos(a) * t.k * .3, t.y + Math.sin(a) * t.k * .08, t.k * .07, '#ffc21a'); }
    }
    if (P.inverse > 0) {
      g.save(); g.translate(t.x, t.y - t.k * .05); g.rotate(S.t * 4);
      g.strokeStyle = '#ff3fb4'; g.lineWidth = Math.max(2, t.k * .035); g.lineCap = 'round';
      for (const s0 of [0, Math.PI]) { g.beginPath(); g.arc(0, 0, t.k * .2, s0, s0 + 2.2); g.stroke(); const a = s0 + 2.2; const ex = Math.cos(a) * t.k * .2, ey = Math.sin(a) * t.k * .2; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex - Math.cos(a - .8) * t.k * .08, ey - Math.sin(a - .8) * t.k * .08); g.stroke(); }
      g.restore();
    }
  }
  function dessinerVolantes() {
    for (const v of S.volantes) {
      const c = IMG.d.briques[`${v.col}_${etage(v.z)}_${v.k}`]; if (!c) continue;
      const [sx, sy, sw, sh, ax, ay] = c;
      const p = proj(v.x, 0, v.z);
      g.save(); g.globalAlpha = Math.min(1, (1.4 - v.t) * 2.5);
      g.translate(p.x, p.y - ay * ech * .5); g.rotate(v.rot); g.scale(.9, .9);
      g.drawImage(IMG.atlas, sx, sy, sw, sh, -ax * ech, -ay * ech * .5, sw * ech, sh * ech);
      g.restore();
    }
  }
  function dessinerEclats() {
    g.save();
    for (const e of S.eclats) {
      const p = proj(e.x, 0, e.z); g.globalAlpha = Math.min(1, e.t * 3); g.fillStyle = e.c;
      const r = Math.max(1.5, p.k * e.r); g.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    }
    g.restore();
    // les sorts : un éclair magique d'un totem à l'autre
    for (const e of S.eclairs) {
      const k = Math.min(1, e.t / .55);
      const a = proj(e.a.x, 0, e.a.z), b = proj(e.b.x, 0, e.b.z);
      const mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - H * .12;
      const q = (u) => ({ x: (1 - u) ** 2 * a.x + 2 * (1 - u) * u * mx + u * u * b.x, y: (1 - u) ** 2 * a.y + 2 * (1 - u) * u * my + u * u * b.y });
      g.save(); g.strokeStyle = e.c; g.lineWidth = H * .006; g.lineCap = 'round'; g.shadowColor = e.c; g.shadowBlur = H * .02;
      g.globalAlpha = e.t > .55 ? Math.max(0, 1 - (e.t - .55) / .25) : 1;
      g.beginPath(); for (let i = 0; i <= 20; i++) { const u = Math.max(0, k - .35) + (k - Math.max(0, k - .35)) * i / 20, pt = q(u); i ? g.lineTo(pt.x, pt.y) : g.moveTo(pt.x, pt.y); } g.stroke();
      const pt = q(k); g.fillStyle = '#fff'; g.beginPath(); g.arc(pt.x, pt.y, H * .012, 0, TAU); g.fill();
      g.restore();
    }
  }
  function etoile(cx, cy, R, c) {
    g.fillStyle = c; g.beginPath();
    for (let q = 0; q < 10; q++) { const r = q % 2 ? R * .44 : R, a = -Math.PI / 2 + q * Math.PI / 5; g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.closePath(); g.fill();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#1c0b3d'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement du village viking…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    for (const P of P_) dessinerTotem(P);
    for (const P of P_) dessinerP(P);
    dessinerVolantes();
    dessinerEclats();
    g.restore();
  }
  function cartes() {
    if (S.phase === 'salle' || !IMG.pret) return;
    const u = H / 100;
    for (const P of P_) {
      const x0 = proj(IMG.d.cols[P.col], 0, 0).x;
      const w = u * 25, h = u * 9.5, x = x0 - w / 2, y = H - h - u * 2.2;
      g.save();
      g.fillStyle = '#160838e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, w, u * .8, [u * 1.6, u * 1.6, 0, 0]); g.fill();
      const ex = P.etourdi > 0 ? 'ko' : P.joie ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 5.4, y + h / 2 + u * .3, u * 3.6, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 5.4, y + h / 2, u * 3.6, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.4}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 10 ? P.nom.slice(0, 9) + '…' : P.nom, x + u * 10, y + h * .38);
      g.font = `800 ${u * 1.75}px Nunito, sans-serif`;
      if (S.phase === 'jeu') {
        if (P.rang) { g.fillStyle = P.rang === 1 ? '#ffc21a' : '#e6dcff'; g.fillText(`${RANGS[P.rang - 1]} · +${PTS[P.rang - 1] || 0} pts`, x + u * 10, y + h * .72); }
        else {
          // la jauge : ce qu'il reste du totem
          const k = 1 - P.pile.length / Math.max(S.hauteur, P.pile.length), bx = x + u * 10, bw = w - u * 12.5, by = y + h * .66;
          g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.4, u * .7); g.fill();
          g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.4, bw * k), u * 1.4, u * .7); g.fill();
          g.fillStyle = '#fff'; g.textAlign = 'right'; g.fillText(P.pile.length, x + w - u * 1, y + h * .38);
        }
      }
      g.textAlign = 'right'; g.font = `800 ${u * 1.6}px Nunito, sans-serif`; g.fillStyle = '#ffc21a';
      if (S.nbCourses > 1) g.fillText(`${P.pts} pt${P.pts > 1 ? 's' : ''}`, x + w - u * 1, y + h * .72 + (P.rang ? -u * 3.3 : 0) + (P.rang ? 0 : 0));
      g.restore();
    }
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) {
      const P = b.P, p = proj(IMG.d.cols[P.col], 0, P.z - P.monte + 1.9 + b.t * .7), a = Math.min(1, (1.3 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * (b.gros ? 5.5 : b.petit ? 2.6 : 3.4)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#160838'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    if (S.phase === 'jeu') {
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      const txt = S.nbCourses > 1 ? `COURSE ${S.course} / ${S.nbCourses}` : 'LA COURSE';
      const tw = g.measureText(txt).width + u * 5;
      g.fillStyle = '#160838e6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 2, tw, u * 5.4, u * 2.4); g.fill();
      g.fillStyle = '#ffc21a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.8);
    }
    if (S.phase === 'jeu' && S.etape === 'pret') {
      const r = Math.max(1, Math.ceil(3 - S.tE)), f = (3 - S.tE) % 1;
      g.save(); g.globalAlpha = .9; g.translate(W / 2, H * .5); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 22}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#160838'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#ffc21a'; g.fillText(r, 0, 0); g.restore();
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, S.etape === 'pret' ? H * .24 : H * .3); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#160838'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.1}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#160838d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 8.4, tw, u * 4.4, u * 2.2); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sous, W / 2, u * 10.6);
    }
  }
  function neige(dt) {
    g.save();
    for (const f of flocons) {
      const v = [.025, .045, .08][f.p], r = [1.1, 1.8, 3][f.p] * H / 1080;
      f.y += v * dt; f.ph += dt * (1 + f.p * .4);
      if (f.y > 1.02) { f.y = -.02; f.x = Math.random(); }
      const x = (f.x + Math.sin(f.ph) * .006) * W, y = f.y * H;
      g.globalAlpha = [.45, .65, .8][f.p]; g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    g.restore();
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
        if (S.phase === 'salle') vitrineAnim(dt);
        for (const P of P_) { P.tA += dt; P.cd = Math.max(0, P.cd - dt); P.etourdi = Math.max(0, P.etourdi - dt); tomber(P, dt); }
        animer(dt);
      }
    }
    scene();
    if (IMG.pret) neige(dt);
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : les vikings s'échauffent en tapant sur des totems qui repoussent
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    const cols = colonnes(n);
    const seq = sequence(10);
    P_ = [0, 1, 2, 3].slice(0, n).map((s, i) => {
      const P = nouveauP(null, s, ''); P.col = cols[i]; P.pile = [...seq].reverse().map(brique); P.z = zSommet(P); P.ia.t = rnd(.5, 1.5); return P;
    });
  }
  function vitrineAnim(dt) {
    for (const P of P_) {
      P.ia.t -= dt;
      if (P.ia.t > 0 || !P.pile.length || !IMG.d) continue;
      P.ia.t = rnd(.7, 1.4);
      const b = sommet(P), cote = b.c;
      P.anim = 'frappe_' + cote; P.tA = 0;
      b.pv--;
      if (b.pv <= 0) {
        P.pile.pop();
        const x = IMG.d.cols[P.col], sx = cote === 'g' ? -1 : 1;
        S.volantes.push({ k: sorte({ ...b, pv: 1 }).replace(/glace3|glace2/, 'glace'), col: P.col, x, z: zSommet(P), vx: -sx * 4, vz: 3, rot: 0, vr: -sx * 8, t: 0 });
        if (P.pile.length < 4) { for (let i = 0; i < 6; i++) P.pile.unshift(brique(sequence(3)[1])); P.monte = 6 * HB(); P.z += 6 * HB(); }
      }
    }
  }

  // ----- boutons télé -----
  $('#tt-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#tt-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#tt-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('courses', (v) => { S.nbCourses = v; });
  seg('haut', (v) => { S.hauteur = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    const c = ['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code) ? 'g' : ['ArrowRight', 'KeyD'].includes(e.code) ? 'd' : null;
    if (!c) return;
    e.preventDefault();
    if (e.repeat) return;
    const P = P_.find((Q) => Q.j && Q.j.souris); if (P) frapper(P, c);
  });

  return {
    id: 'totem',
    debug: { S, IMG, proj, get P() { return P_; }, frapper, subir },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.eclats = []; S.volantes = []; S.bulles = []; S.eclairs = [];
      charger().then(() => { if (actif && S.phase === 'salle') vitrine(); });
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      majOrdisDefaut(); if (IMG.d) vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle';
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'frappe' && P && (d.c === 'g' || d.c === 'd')) frapper(P, d.c);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
