// CAISSES À SAVON : la descente d'une petite route de campagne dans des caisses en bois à roues de landau.
// On penche le téléphone comme un volant (ou on tourne le volant au doigt) et on freine dans les virages :
// plus on va vite, moins la caisse tourne. Murets de paille à l'extérieur des virages, grosses bottes rondes
// sur la route, flaques, et des poules qui traversent sans regarder. Premier en bas : gagné.
// La route est rendue dans Blender en tuiles (caméra orthographique, plongée de 35°) que l'on fait défiler.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe, metaAnim } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'caisses' };
const PENTE = 2.6, TRAINEE = .035;          // la pente pousse, l'air freine : vitesse de croisière ~8,6 m/s
const FREIN = 7.5, HERBE = 2.2, V_HERBE = 3.2;
const BRAQUE = .78;                         // angle maximal par rapport à la pente (rad)
const R_CAISSE = .55, R_BOTTE = .62, R_POULE = .3;
const Z_ASSIS = .2;                        // où l'on dessine le personnage assis dans la caisse
const RECUL = .1;                           // le siège est un peu en arrière du centre
const T_LIMITE = 120, APRES_PREMIER = 14;
const POULES_MAX = 4;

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
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = a.createBufferSource(); s.buffer = b; const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  const g = a.createGain(); g.gain.value = vol; s.connect(fl).connect(g).connect(a.destination); s.start(t);
}
const SONS = {
  bip: () => sonOsc(880, 880, .12, .18, 'square'),
  partez: () => sonOsc(1320, 1320, .14, .5, 'square'),
  paille: () => { sonBruit(500, .5, .4, .35, 'lowpass'); sonBruit(2500, .8, .15, .3); },               // dans le muret de paille
  botte: () => { sonBruit(260, .6, .5, .4, 'lowpass'); sonOsc(120, 60, .15, .3, 'sine'); },
  poule: () => { sonOsc(900, 1300, .08, .08, 'sawtooth'); sonOsc(1100, 700, .08, .14, 'sawtooth', .1); sonOsc(1000, 1400, .06, .1, 'sawtooth', .28); },
  frein: () => sonBruit(3800, 4, .06, .35, 'bandpass'),
  plouf: () => sonBruit(900, .7, .2, .3),
  choc: () => { sonBruit(700, .8, .3, .15); sonOsc(200, 120, .08, .12, 'square'); },
  arrivee: () => { [784, 988, 1175, 1568].forEach((f, i) => sonOsc(f, f, .1, .25, 'triangle', i * .08)); },
};
habiller('caisses', SONS, { frein: () => ({ vol: .6 }) });

export function creerCaisses(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#6a9a3a';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  let W = 0, H = 0, ech = 1, ox = 0, oy = 0;
  let D = null, S35 = Math.sin(35 * Math.PI / 180), C35 = Math.cos(35 * Math.PI / 180);
  let cam = 0;                       // le « v » du centre de l'écran (v = y·sin35 + z·cos35)
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
    if (D) { ech = Math.max(W / D.W, H / D.H); ox = (W - D.W * ech) / 2; oy = (H - D.H * ech) / 2; }
  }
  addEventListener('resize', taille); taille();
  const proj = (x, y, z) => ({ x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - cam) * D.ppu) * ech, k: D.ppu * ech });
  const xc = (y) => {
    const f = (y - D.y0) / D.pas, i = Math.floor(f), t = f - i, a = D.xc;
    if (i < 0) return a[0]; if (i >= a.length - 1) return a[a.length - 1];
    return a[i] + (a[i + 1] - a[i]) * t;
  };

  const IMG = { pret: false, erreur: '', obj: {}, info: null, tuiles: [] };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('caisses/donnees.json?v=1').then((r) => r.json()), fetch('caisses/objets.json?v=1').then((r) => r.json()), metaAnim('caisses')])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        D.murSet = new Map(d.murs.map(([y, c]) => [Math.round(y / 1.05), c]));
        cam = camDepart();
        const tuile = (k) => image(`caisses/t${String(k).padStart(2, '0')}.jpg?v=1`).then((i) => { IMG.tuiles[k] = i; });
        const noms = Object.keys(o);
        const premiers = [tuile(0), tuile(1), ...noms.map((n) => image(`caisses/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; }))];
        return Promise.all(premiers).then(async () => { IMG.pret = true; for (let k = 2; k < d.n; k++) await tuile(k).catch(() => {}); });
      })
      .catch((e) => { IMG.erreur = 'Images de la descente introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }
  const camDepart = () => (D ? D.v0 + D.ht / 2 : 0);

  // ----- état -----
  const S = { phase: 'salle', etape: '', t: 0, tE: 0, tCourse: 0, premier: null, poules: [], bottes: [], debris: [], bulles: [], texte: null, tPoule: 3, compte: 3 };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, tMaj = 0;
  const salle = $('#cs-salle'), aideClavier = $('#cs-souris');
  const touches = new Set();

  function nouveauP(j, i, n) {
    const x = (D ? xc(-1.5) : 0) + (i - (n - 1) / 2) * 1.35;
    return { j, slot: j.slot, nom: j.nom, x, y: -1.5, v: 0, h: 0, hv: 0, s: 0, frein: false, sonne: 0, spin: 0, inv: 0,
      fini: false, temps: 0, rang: 0, anim: 'assis', tA: 0, st: { poules: 0, bottes: 0, paille: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P && S.phase === 'jeu') { P.parti = true; if (!P_.some((Q) => !Q.parti && !Q.fini)) terminer(); }
    else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#cs-go').disabled = !n;
    $('#cs-format').textContent = !n ? 'En attente des pilotes…' : `${n} pilote${n > 1 ? 's' : ''} · ${D ? D.L : 260} m de descente`;
  }
  const classement = () => [...P_].sort((a, b) => (a.fini && b.fini ? a.temps - b.temps : a.fini ? -1 : b.fini ? 1 : b.y - a.y));
  function ecran(j) {
    const P = pDe(j), cl = classement();
    return {
      t: 'ecran', jeu: 'caisses', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      rang: P ? cl.indexOf(P) + 1 : 0, fini: P ? P.fini : false, temps: P ? +P.temps.toFixed(1) : 0,
      reste: P && D ? Math.max(0, Math.round(D.L - P.y)) : 0, compte: S.compte, couleur: P ? COULEURS[P.slot] : '#e8433a',
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'cs', ev, ...x }); };

  // ----- la course -----
  function demarrer() {
    if (!joueurs.length || !D) return;
    hote.cacherFin(); confettis.length = 0;
    const js = joueurs.slice(0, 4);
    P_ = js.map((j, i) => nouveauP(j, i, js.length));
    Object.assign(S, { phase: 'jeu', etape: 'pret', tE: 0, tCourse: 0, premier: null, poules: [], debris: [], bulles: [], tPoule: 2, compte: 3 });
    S.bottes = D.bottes.map(([x, y, k]) => ({ x, y, k }));
    cam = camDepart();
    SONS.bip(); S.texte = { txt: '3', c: '#fff', t: 0, gros: true };
    majManettes();
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const cl = classement(), champion = cl[0];
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .3, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#e8433a', COULEURS[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'COURSE TERMINÉE !', c: '#ffd21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const n = cl.length;
      const lignes = cl.map((P, i) => {
        const det = [P.st.poules && `${P.st.poules} poule${P.st.poules > 1 ? 's' : ''} effrayée${P.st.poules > 1 ? 's' : ''}`, P.st.bottes && `${P.st.bottes} botte${P.st.bottes > 1 ? 's' : ''} percutée${P.st.bottes > 1 ? 's' : ''}`].filter(Boolean).join(' · ') || 'Sans faute !';
        if (P.j && joueurs.includes(P.j)) hote.envoyer(P.j, { t: 'resultat', rang: i + 1, texte: P.fini ? (i === 0 ? `Vainqueur en ${P.temps.toFixed(1).replace('.', ',')} s !` : `${i + 1}e en ${P.temps.toFixed(1).replace('.', ',')} s`) : "Pas arrivé à temps…" });
        return { j: P.j, valeur: P.fini ? n - i : 0, affiche: P.fini ? `${P.temps.toFixed(1).replace('.', ',')} s` : '—', detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne la descente !`, lignes, demarrer);
    }, 2600);
  }
  function murA(y, cote) {
    const c = D.murSet.get(Math.round(y / 1.05));
    return c === cote ? 1 : 0;
  }
  function sonner(P, duree, spin) { P.sonne = duree; P.spin = spin; }
  function bougerP(P, dt) {
    if (P.parti) return;
    P.tA += dt; P.inv = Math.max(0, P.inv - dt);
    if (S.etape === 'pret') { P.hv = 0; return; }
    if (P.fini) { P.v = Math.max(0, P.v - 4 * dt); P.y += P.v * dt; return; }
    const c = xc(P.y), dx = P.x - c;
    // la vitesse : la pente pousse, l'air et le frein retiennent ; dans l'herbe on s'enlise
    let a = PENTE - TRAINEE * P.v * P.v;
    if (P.frein) a -= FREIN;
    const herbe = Math.abs(dx) > D.hw + .15;
    if (herbe) { a -= HERBE * P.v; if (P.v > V_HERBE) a -= 6; }
    for (const [fx, fy, fr] of D.flaques) if (Math.hypot((P.x - fx) / fr, (P.y - fy) / (fr * .7)) < 1) { a -= 2.5 * P.v; if (!P.dansFlaque) { P.dansFlaque = true; SONS.plouf(); for (let i = 0; i < 8; i++) S.debris.push({ x: P.x, y: P.y, z: .2, vx: rnd(-2, 2), vy: rnd(-1, 2), vz: rnd(1, 3), t: 0, c: '#7a6a52', s: rnd(.03, .06) }); } }
    if (!D.flaques.some(([fx, fy, fr]) => Math.hypot((P.x - fx) / fr, (P.y - fy) / (fr * .7)) < 1)) P.dansFlaque = false;
    if (P.sonne > 0) { P.sonne -= dt; P.hv += P.spin * dt; a = -3 * P.v; if (P.sonne <= 0) { P.hv = P.h = 0; P.spin = 0; } }
    P.v = Math.max(0, P.v + a * dt);
    if (P.frein && P.v > 3 && Math.random() < dt * 4) SONS.frein();
    // le volant : plus on va vite, plus la caisse tourne lentement
    if (P.sonne <= 0) {
      const cible = P.s * BRAQUE, w = 2.8 / (1 + P.v / 3.2);
      P.h += borne(cible - P.h, -w * dt, w * dt);
      P.hv = P.h;
    }
    const hEff = P.sonne > 0 ? P.h : P.h;
    P.x += P.v * Math.sin(hEff) * dt; P.y += P.v * Math.cos(hEff) * dt;
    // les murets de paille (à l'extérieur des virages) et la clôture
    const c2 = xc(P.y), d2 = P.x - c2, cote = Math.sign(d2) || 1, lim = D.hw + .2;
    if (Math.abs(d2) > lim && murA(P.y, cote)) {
      P.x = c2 + cote * lim; P.v *= .55; P.h = -cote * .25; sonner(P, .35, cote * 4);
      SONS.paille(); P.st.paille++; signal(P, 'paille', {});
      for (let i = 0; i < 14; i++) S.debris.push({ x: P.x + cote * .3, y: P.y, z: .3, vx: cote * rnd(0, 2.5), vy: rnd(-1, 3), vz: rnd(1.5, 4), t: 0, c: pick(['#dcb85a', '#ecd07a', '#b8902a']), s: rnd(.04, .09), brin: true });
    }
    if (Math.abs(d2) > D.hw + 2.0) { P.x = c2 + cote * (D.hw + 2.0); P.v *= .5; P.h = -cote * .3; SONS.choc(); }
    // les grosses bottes rondes
    for (const b of S.bottes) {
      const ex = P.x - b.x, ey = P.y - b.y, d = Math.hypot(ex, ey);
      if (d < R_CAISSE + R_BOTTE && P.inv <= 0) {
        const nx = ex / (d || 1), ny = ey / (d || 1);
        P.x = b.x + nx * (R_CAISSE + R_BOTTE + .02); P.y = b.y + ny * (R_CAISSE + R_BOTTE + .02);
        P.v *= .25; sonner(P, .8, (Math.random() < .5 ? -1 : 1) * 9); P.inv = .9;
        SONS.botte(); P.st.bottes++; signal(P, 'botte', {});
        S.bulles.push({ x: P.x, y: P.y, z: 1.6, txt: 'BOUM !', c: '#ffd21a', t: 0 });
        for (let i = 0; i < 18; i++) S.debris.push({ x: b.x, y: b.y - .5, z: .6, vx: rnd(-2.5, 2.5), vy: rnd(-2, 1), vz: rnd(1, 4), t: 0, c: pick(['#dcb85a', '#ecd07a', '#b8902a']), s: rnd(.04, .09), brin: true });
      }
    }
    // les poules
    for (const q of S.poules) {
      if (q.vole) continue;
      if (Math.hypot(P.x - q.x, P.y - q.y) < R_CAISSE + R_POULE) {
        q.vole = true; q.t = 0; q.vx = Math.sign(q.x - P.x || 1) * rnd(2.5, 4); q.vy = rnd(2, 4) + P.v * .4; q.vz = rnd(3, 5); q.z = .1;
        P.v *= .7; P.st.poules++; SONS.poule(); signal(P, 'poule', {});
        S.bulles.push({ x: q.x, y: q.y, z: 1.2, txt: 'COT COT !', c: '#fff', t: 0 });
        for (let i = 0; i < 14; i++) S.debris.push({ x: q.x, y: q.y, z: .35, vx: rnd(-1.5, 1.5), vy: rnd(-1, 2), vz: rnd(.5, 2.5), t: 0, c: '#f6f2ea', s: rnd(.04, .07), plume: true });
      }
    }
    // l'arrivée
    if (P.y >= D.L) {
      P.fini = true; P.temps = S.tCourse; P.rang = P_.filter((Q) => Q.fini).length; P.anim = 'joie'; P.tA = 0;
      if (!S.premier) { S.premier = S.tCourse; S.texte = { txt: `${P.nom.toUpperCase()} GAGNE !`, c: COULEURS[P.slot], t: 0 }; }
      SONS.arrivee(); signal(P, 'arrivee', { rang: P.rang, temps: +P.temps.toFixed(1) });
      majManettes();
    }
  }
  function collisionsCaisses() {
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const A = P_[i], B = P_[k]; if (A.parti || B.parti || A.fini || B.fini) continue;
      const ex = B.x - A.x, ey = B.y - A.y, d = Math.hypot(ex, ey);
      if (d < 2 * R_CAISSE && d > 0) {
        const nx = ex / d, ny = ey / d, pen = 2 * R_CAISSE - d;
        A.x -= nx * pen / 2; A.y -= ny * pen / 2; B.x += nx * pen / 2; B.y += ny * pen / 2;
        if (ny > .5) { const m = (A.v + B.v) / 2; A.v = A.v * .4 + m * .5; B.v = B.v * .4 + m * .7; }
        if (!A.tChoc || S.t - A.tChoc > .4) { A.tChoc = S.t; SONS.choc(); }
      }
    }
  }
  function poules(dt) {
    // une poule sort du pré un peu devant le premier, et traverse sans se presser
    const tete = Math.max(...P_.filter((P) => !P.parti).map((P) => P.y), 0);
    S.tPoule -= dt;
    if (S.etape === 'course' && S.tPoule <= 0 && S.poules.filter((q) => !q.vole).length < POULES_MAX && tete < D.L - 25) {
      S.tPoule = rnd(2.2, 4.2);
      const y = tete + rnd(10, 17), cote = Math.random() < .5 ? -1 : 1;
      S.poules.push({ x: xc(y) + cote * (D.hw + 1.6), y, dir: -cote, v: rnd(.8, 1.3), t: 0, vole: false, pause: rnd(0, 1.5) });
    }
    for (const q of S.poules) {
      q.t += dt;
      if (q.vole) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 6 * dt; if (q.z < 0) { q.z = 0; q.vz = 0; q.vx *= .5; q.vy *= .5; } continue; }
      if (q.pause > 0 && Math.abs(q.x - xc(q.y)) < .6) { q.pause -= dt; continue; }   // au milieu de la route, elle hésite…
      q.x += q.dir * q.v * dt;
    }
    const bas = cam - D.H / D.ppu / 2;
    S.poules = S.poules.filter((q) => q.y * S35 > bas - 2 && Math.abs(q.x - xc(q.y)) < D.hw + 6 && q.t < 30);
  }
  // le premier mène la caméra ; ceux qui restent trop en arrière sont ramenés en bas de l'écran
  function camera(dt) {
    const enCourse = P_.filter((P) => !P.parti);
    if (!enCourse.length) return;
    const tete = Math.max(...enCourse.map((P) => P.y));
    const cible = borne(tete * S35 + 1.6, camDepart(), D.v0 + D.n * D.ht - D.ht / 2);
    cam += (cible - cam) * Math.min(1, dt * 3);
    const bas = cam - D.H / D.ppu / 2 + .9;
    for (const P of enCourse) {
      if (!P.fini && P.y * S35 < bas && S.etape === 'course') {
        P.y = bas / S35 + .8; P.x = xc(P.y); P.h = 0; P.v = Math.max(P.v, 5); P.inv = 1.2; P.sonne = 0;
        S.bulles.push({ x: P.x, y: P.y, z: 1.5, txt: 'RATTRAPÉ !', c: '#fff', t: 0 });
      }
    }
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'pret') {
      const c = 3 - Math.floor(S.tE);
      if (c !== S.compte && c > 0) { S.compte = c; SONS.bip(); S.texte = { txt: String(c), c: '#fff', t: 0, gros: true }; majManettes(); }
      if (S.tE >= 3) { S.etape = 'course'; S.compte = 0; SONS.partez(); S.texte = { txt: 'PARTEZ !', c: '#ffd21a', t: 0, gros: true }; P_.forEach((P) => { P.v = 2.2; }); majManettes(); }
    } else if (S.etape === 'course') S.tCourse += dt;
    // le clavier : flèches pour tourner, bas pour freiner
    const Pk = P_.find((P) => P.j && P.j.souris);
    if (Pk) { Pk.s = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0); Pk.frein = touches.has('ArrowDown') || touches.has('Space'); }
    for (const P of P_) bougerP(P, dt);
    collisionsCaisses();
    poules(dt);
    camera(dt);
    if (S.etape === 'course') {
      const enCourse = P_.filter((P) => !P.parti);
      if (enCourse.every((P) => P.fini) || (S.premier && S.tCourse - S.premier > APRES_PREMIER) || S.tCourse > T_LIMITE) { terminer(); return; }
    }
    tMaj -= dt; if (tMaj <= 0) { tMaj = .5; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const d of S.debris) { d.t += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.vz -= 9 * dt; if (d.z < 0) { d.z = 0; d.vx *= .3; d.vy *= .3; d.vz = 0; } }
    S.debris = S.debris.filter((d) => d.t < 1.6);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.6);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > (S.texte.gros ? .95 : 2.2)) S.texte = null; }
  }

  // ----- dessin -----
  function objet(nom, x, y, z, k = 1, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha; g.drawImage(im, p.x - inf.ax * s, p.y - inf.ay * s, im.width * s, im.height * s); g.globalAlpha = 1;
  }
  function tuiles() {
    const hEcr = D.H * ech;
    for (let k = 0; k < D.n; k++) {
      const haut = oy + (D.H / 2 - (D.v0 + (k + 1) * D.ht - cam) * D.ppu) * ech;
      if (haut > H || haut + hEcr < 0) continue;
      const t = IMG.tuiles[k];
      if (t) g.drawImage(t, ox, haut, D.W * ech, hEcr + 1);
      else { g.fillStyle = '#6a9a3a'; g.fillRect(ox, haut, D.W * ech, hEcr + 1); }
    }
  }
  const dirK8 = (h) => ((Math.round((-h - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  const dirK16 = (h) => ((Math.round((Math.PI - h) / (Math.PI / 8)) % 16) + 16) % 16;
  function dessinerP(P) {
    const k = dirK16(P.hv);
    const ombre = proj(P.x, P.y, 0);
    g.fillStyle = 'rgba(30,40,10,.28)'; g.beginPath(); g.ellipse(ombre.x, ombre.y, ombre.k * .55, ombre.k * .55 * S35 * 1.3, 0, 0, TAU); g.fill();
    const cligne = P.inv > 0 && Math.floor(P.inv * 10) % 2 === 0 && P.sonne <= 0;
    const alpha = P.parti ? .35 : cligne ? .5 : 1;
    objet(`caisse_${P.slot}_${String(k).padStart(2, '0')}`, P.x, P.y, 0, 1, alpha);
    // le pilote, assis un peu en arrière du milieu de la caisse
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, nb = (n) => d.nb[n] || 1;
    let anim = 'assis', fr = (S.t / 1.6 + P.slot / 4) % 1 * nb('assis');
    if (P.anim === 'joie' && d.nb.joie) { anim = 'joie'; fr = (P.tA / .9) % 1 * nb('joie'); }
    const kk = (d.dirs[anim] || 1) >= 8 ? dirK8(P.hv) : 0;
    const c = pl.c[`${anim}_${kk}_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`]; if (!c) return;
    const p = proj(P.x - Math.sin(P.hv) * RECUL, P.y - Math.cos(P.hv) * RECUL, anim === 'joie' ? .2 : Z_ASSIS);
    const [sx, sy, sw, sh, ddx, ddy, pg] = c, s = D.ppu * ech * d.f / d.px_par_unite;
    g.globalAlpha = alpha;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (ddx - d.ax) * s, p.y + (ddy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.globalAlpha = 1;
  }
  function dessinerPoule(q) {
    if (q.vole) { objet(`poule_vol_${Math.floor(q.t * 12) % 2}`, q.x, q.y, q.z); return; }
    const k = q.dir > 0 ? 2 : 6, f = q.pause > 0 && Math.abs(q.x - xc(q.y)) < .6 ? 0 : Math.floor(q.t * 7) % 3;
    objet(`poule_${k}_${f}`, q.x, q.y, 0);
  }
  function dessinerDebris(d) {
    const p = proj(d.x, d.y, d.z), r = Math.max(1.5, p.k * d.s), a = Math.max(0, 1 - d.t / 1.6);
    g.globalAlpha = a; g.fillStyle = d.c;
    if (d.brin) { g.save(); g.translate(p.x, p.y); g.rotate(d.t * 6 + d.s * 50); g.fillRect(-r * 1.6, -r * .25, r * 3.2, r * .5); g.restore(); }
    else { g.beginPath(); g.ellipse(p.x, p.y, r, r * (d.plume ? .5 : 1), d.t * 3, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    tuiles();
    // tout ce qui a de la hauteur, du plus loin au plus près
    const L = [];
    for (const b of S.bottes) L.push({ y: b.y, f: () => objet(`botte_${b.k}`, b.x, b.y, 0) });
    for (const q of S.poules) L.push({ y: q.y, f: () => dessinerPoule(q) });
    for (const P of P_) L.push({ y: P.y, f: () => dessinerP(P) });
    for (const d of S.debris) L.push({ y: d.y - .3, f: () => dessinerDebris(d) });
    L.push({ y: 0, f: () => objet('arche_depart', xc(0), 0, 0) });
    L.push({ y: D.L, f: () => objet('arche_arrivee', xc(D.L), D.L, 0) });
    const vmin = cam - D.H / D.ppu / 2 - 4, vmax = cam + D.H / D.ppu / 2 + 4;
    L.filter((e) => e.y * S35 > vmin && e.y * S35 < vmax).sort((a, b) => b.y - a.y).forEach((e) => e.f());
    etiquettes();
    bulles();
  }
  function etiquettes() {
    for (const P of P_) {
      const p = proj(P.x, P.y, 1.55), fs = Math.max(12, Math.min(22, p.k * .2));
      const txt = P.fini ? `${P.nom} · ${P.rang}${P.rang === 1 ? 'er' : 'e'}` : P.nom;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y - fs * .67);
      g.globalAlpha = 1;
      if (P.frein && !P.fini && S.etape === 'course') { g.fillStyle = '#ff5a3a'; g.font = `900 ${fs * .95}px Nunito, sans-serif`; g.lineWidth = fs * .25; g.strokeStyle = '#fff'; g.strokeText('FREIN', p.x, p.y - fs * 2.1); g.fillText('FREIN', p.x, p.y - fs * 2.1); }
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      const p = proj(b.x, b.y, b.z), u = H / 100, a = Math.min(1, (1.6 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 3.2}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .8; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  // en haut : la descente vue de profil (départ à gauche, arrivée à droite), avec chaque pilote, et le chrono
  function bandeau() {
    if (S.phase === 'salle' || !D) return;
    const u = H / 100, x0 = W * .2, x1 = W * .8, y = u * 5;
    g.fillStyle = 'rgba(20,30,10,.75)'; g.beginPath(); g.roundRect(x0 - u * 3, y - u * 3, x1 - x0 + u * 6, u * 6, u * 3); g.fill();
    g.strokeStyle = '#c8a87a'; g.lineWidth = u * .8; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke();
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#111' : '#fff'; g.fillRect(x1 + u * .6, y - u * 1.6 + i * u * .4, u * .8, u * .4); }
    for (const P of [...P_].sort((a, b) => a.y - b.y)) {
      const x = x0 + (x1 - x0) * borne(P.y / D.L, 0, 1);
      g.fillStyle = COULEURS[P.slot]; g.strokeStyle = '#fff'; g.lineWidth = u * .35;
      g.beginPath(); g.arc(x, y, u * 1.5, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#fff'; g.font = `${u * 1.6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(P.slot + 1, x, y + u * .1);
    }
    const t = S.tCourse;
    g.fillStyle = 'rgba(20,30,10,.75)'; g.beginPath(); g.roundRect(W - u * 18, u * 2, u * 15, u * 6, u * 3); g.fill();
    g.fillStyle = '#ffd21a'; g.font = `${u * 4}px 'Lilita One', sans-serif`; g.textAlign = 'center';
    g.fillText(`${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`, W - u * 10.5, u * 5.2);
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'On monte les caisses en haut de la côte…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, d = t.gros ? .95 : 2.2, k = Math.min(1, t.t * 5) * (t.gros ? 1.4 - t.t * .4 : 1), a = Math.min(1, (d - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .4); g.scale(k, k);
      g.font = `${u * (t.gros ? 16 : 8)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0);
      g.restore();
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
    else { S.t += dt; for (const P of P_) { P.tA += dt; if (S.phase === 'fin') bougerP(P, dt); } if (D) { poules(dt); animer(dt); } }
    scene();
    bandeau();
    titres();
    effets(dt);
  }
  function vitrine() {
    if (!D) { P_ = []; return; }
    const js = joueurs.slice(0, 4);
    P_ = js.map((j, i) => nouveauP(j, i, js.length));
    S.bottes = D.bottes.map(([x, y, k]) => ({ x, y, k }));
    cam = camDepart();
  }

  // ----- clavier, boutons télé -----
  $('#cs-go').onclick = demarrer;
  addEventListener('keydown', (e) => { if (!actif) return; if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space'].includes(e.code)) { e.preventDefault(); touches.add(e.code); } });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'caisses',
    debug: { S, IMG, proj, get P() { return P_; }, get cam() { return cam; }, xc: (y) => xc(y) },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = []; S.poules = []; S.debris = [];
      charger().then(() => { if (actif && S.phase === 'salle') vitrine(); });
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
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
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      const P = pDe(j);
      if (!P || S.phase !== 'jeu') return;
      if (d.t === 'vol') P.s = borne(+d.s || 0, -1, 1);
      else if (d.t === 'frein') P.frein = !!d.on;
    },
  };
}
