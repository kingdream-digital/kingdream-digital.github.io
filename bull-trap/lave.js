// SOL EN LAVE : une arène de 8 × 8 dalles de pierre posées sur des piliers, au milieu d'un lac de lave
// (rendue dans Blender). Les dalles tombent par vagues, annoncées une seconde avant (elles tremblent
// et se fendent) : une rangée, une croix, les bords, toutes les dalles sombres d'un coup… On court
// (joystick), on SAUTE par-dessus les trous et on POUSSE les autres. Le dernier debout gagne la manche.
// Les personnages viennent de la bibliothèque de gestes (même caméra orthographique que le décor).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=12';
import { plancheDe } from './perso.js?v=12';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const R_J = .3;                     // rayon d'un joueur (mètres)
const VMAX = 3.3, REACT = 16;       // vitesse de course, nervosité du joystick
const SAUT = .78, ENVOL = [.3, .8]; // durée du saut, part du geste passée en l'air (comme le geste « saut »)
const V_SAUT = 3.4;                 // vitesse au sol pendant un saut
const DASH = 7.2, T_DASH = .24, RECHARGE = 1.6, T_POUSSE = .42, ETOURDI = .7;
const RETOUR = 5.5;                 // une dalle tombée remonte au bout de 5,5 s… pendant les 30 premières secondes
const SANS_RETOUR = 30;
const NIVEAUX = [
  { nom: 'Facile', react: .6, vue: .7, agress: .25, erreur: .35 },
  { nom: 'Normal', react: .34, vue: 1.0, agress: .5, erreur: .15 },
  { nom: 'Fort', react: .18, vue: 1.3, agress: .8, erreur: .04 },
];
// les personnages : le pack « lave » (gestes de la bibliothèque) quand il existe ; en attendant, ceux du SUMO
const PERSO = { jeu: 'lave', noms: {}, ppu: 120 };
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond
const angleDe = (dx, dy) => Math.atan2(-dx, dy);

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
  craque: () => { for (let i = 0; i < 5; i++) sonBruit(900 + Math.random() * 1600, 5, .22, .06, 'bandpass', i * .06 + Math.random() * .03); sonOsc(110, 70, .18, .35, 'triangle'); },
  chute: () => { sonOsc(90, 38, .4, .7, 'sine'); sonBruit(380, .8, .35, .6, 'lowpass'); },
  plongeon: () => { sonBruit(2600, .6, .25, .9, 'highpass'); sonOsc(420, 120, .18, .5, 'sawtooth'); },  // ça grésille
  saut: () => { sonOsc(260, 620, .14, .18, 'triangle'); },
  dash: () => { sonBruit(1200, .9, .22, .22, 'bandpass'); sonOsc(240, 480, .07, .16, 'triangle'); },
  choc: (f = 1) => { sonOsc(150 * f, 70, .45, .18, 'sine'); sonBruit(900, 1.2, .35, .12, 'lowpass'); },
  remonte: () => { sonOsc(70, 140, .16, .6, 'sine'); },
  bulle: () => { sonOsc(rnd(120, 220), rnd(50, 80), .05, .16, 'sine'); },
};
habiller('lave', SONS, { choc: (f = 1) => ({ vit: f }), bulle: () => ({ vol: .5 }) });

export function creerLave(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#1a0606 center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  let W = 0, H = 0, ech = 1, ox = 0, oy = 0;
  let D = null, S35 = Math.sin(35 * Math.PI / 180), C35 = Math.cos(35 * Math.PI / 180);
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
    if (D) { ech = Math.max(W / D.W, H / D.H); ox = (W - D.W * ech) / 2; oy = (H - D.H * ech) / 2; }
  }
  addEventListener('resize', taille); taille();
  // la caméra orthographique du rendu (scene_lave.py) : un mètre fait toujours le même nombre de pixels
  function proj(x, y, z) {
    return { x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - D.v0) * D.ppu) * ech, k: D.ppu * ech };
  }

  // ----- images -----
  const IMG = { pret: false, erreur: '', dalles: {} };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('lave/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(lave/fond.jpg?v=1)';
      return Promise.all([img('lave/fond.jpg?v=1'), ...d.sortes.map((s) => img(`lave/${s}.webp?v=1`).then((i) => { IMG.dalles[s] = i; }))]);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du volcan introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- l'arène -----
  const N = 8;
  const dalles = [];    // { i, j, x, y, clair, etat: 'ok'|'alerte'|'tombe'|'trou'|'remonte', t, z, dur }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) dalles.push({ i, j, x: i - (N - 1) / 2, y: j - (N - 1) / 2, clair: (i + j) % 2 === 0, etat: 'ok', t: 0, z: 0, dur: 0 });
  const dalle = (i, j) => (i >= 0 && j >= 0 && i < N && j < N ? dalles[j * N + i] : null);
  const caseDe = (x, y) => dalle(Math.floor(x + N / 2), Math.floor(y + N / 2));
  // une dalle porte encore un joueur tant qu'elle n'a presque pas bougé
  const solide = (d) => d && (d.etat === 'ok' || d.etat === 'alerte' || (d.etat === 'tombe' && d.z > -.12) || (d.etat === 'remonte' && d.z > -.05));
  const presentes = () => dalles.filter((d) => d.etat === 'ok' || d.etat === 'remonte');

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, manche: 0, but: 2, niveau: 1, ordis: -1,
    vague: 0, tVague: 0, nVagues: 0, derniere: '', eclats: [], bulles: [], ploufs: [], braises: [], lueurs: [],
    texte: null, sous: '', gagnant: null, secousse: 0, finDans: -1, tBip: 0,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#lv-salle'), aideClavier = $('#lv-souris');
  const touches = new Set();

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, x: 0, y: 0, a: Math.PI, vx: 0, vy: 0, jx: 0, jy: 0, vivant: true, z: 0, tombe: -1, dansLave: false,
      saut: -1, dash: 0, pousse: -1, cd: 0, etourdi: 0, fr: 0, joie: false, manches: 0, dernierChoc: null, tChoc: 0,
      st: { chutes: 0, elim: 0, sauts: 0 }, ia: { t: 0, react: 0, but: null } };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const vivants = () => P_.filter((P) => P.vivant);
  const enAir = (P) => P.saut >= 0 && P.saut / SAUT > ENVOL[0] && P.saut / SAUT < ENVOL[1];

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
    document.querySelectorAll('#lv-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#lv-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#lv-format').textContent = !n ? 'En attente des joueurs…' : `${tot} coureur${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    const etape = S.phase === 'jeu' ? (!P ? 'regarde' : !P.vivant ? 'lave' : S.etape) : S.phase;
    return {
      t: 'ecran', jeu: 'lave', phase: S.phase, etape, nb: joueurs.length,
      manches: P ? P.manches : 0, but: S.but, manche: S.manche, reste: presentes().length,
      gagnant: S.gagnant ? S.gagnant.nom : '',
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'lv', ev, ...x }); }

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
  function remettre() {
    for (const d of dalles) Object.assign(d, { etat: 'ok', t: 0, z: 0, dur: 0 });
  }
  function placer() {
    const coins = [[-2, -2], [2, 2], [2, -2], [-2, 2]].sort(() => Math.random() - .5);
    P_.forEach((P, i) => {
      Object.assign(P, { vivant: true, z: 0, tombe: -1, dansLave: false, saut: -1, dash: 0, pousse: -1, cd: 0, etourdi: 0, joie: false, vx: 0, vy: 0, jx: 0, jy: 0, dernierChoc: null });
      [P.x, P.y] = coins[i % 4];
      P.a = angleDe(-P.x, -P.y);
      P.ia = { t: rnd(.2, .8), react: rnd(.2, .6), but: null };
    });
  }
  function nouvelleManche() {
    S.manche++; S.gagnant = null; S.eclats = []; S.ploufs = []; S.bulles = []; S.finDans = -1;
    S.vague = 0; S.tVague = 0; S.nVagues = 0; S.derniere = '';
    remettre(); placer();
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: 'PRÊTS ?', c: '#ffc21a', t: 0 };
    S.sous = 'Les dalles qui tremblent vont tomber · joystick pour courir, SAUT, POUSSE';
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'jeu') { S.texte = { txt: 'COUREZ !', c: '#ff8a1a', t: 0 }; S.sous = 'Le dernier debout gagne la manche'; SON.boum(); S.secousse = .2; S.tVague = 1.6; }
    majManettes();
  }
  function finManche() {
    const v = vivants();
    S.gagnant = v.length === 1 ? v[0] : null;
    if (S.gagnant) { S.gagnant.manches++; S.gagnant.joie = true; signal(S.gagnant, 'gagne'); }
    S.texte = { txt: S.gagnant ? `${S.gagnant.nom.toUpperCase()} GAGNE LA MANCHE !` : 'TOUT LE MONDE DANS LA LAVE !', c: S.gagnant ? COULEURS[S.gagnant.slot] : '#fff', t: 0, petit: true, dur: 3.2 };
    S.sous = `Manche ${S.manche} · premier à ${S.but} manche${S.but > 1 ? 's' : ''}`;
    SON.fanfare();
    etape('manche');
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.manches - a.manches || b.st.elim - a.st.elim || a.st.chutes - b.st.chutes);
    const champion = classe[0];
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff8a1a', '#ff3fb4', '#ffc21a', '#8b3dff', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffc21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.manches, affiche: `${P.manches} manche${P.manches > 1 ? 's' : ''}`, detail: `${P.st.elim} poussé${P.st.elim > 1 ? 's' : ''} dans la lave · ${P.st.sauts} saut${P.st.sauts > 1 ? 's' : ''}` });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Roi du volcan avec ${P.manches} manche${P.manches > 1 ? 's' : ''} !` : `${P.manches} manche${P.manches > 1 ? 's' : ''} · ${P.st.elim} poussé${P.st.elim > 1 ? 's' : ''} dans la lave` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- les vagues : quelles dalles vont tomber -----
  function vague() {
    S.nVagues++;
    const tard = S.tE > SANS_RETOUR;
    const ici = presentes().filter((d) => d.etat === 'ok');
    if (!ici.length) return;
    const minimum = S.tE > 70 ? 0 : tard ? 3 : 7;
    const choix = [];
    const ajouter = (L, nom, txt) => choix.push({ L: L.filter((d) => d.etat === 'ok'), nom, txt });
    // une ou deux rangées, une colonne
    const r = rnd(0, N) | 0;
    ajouter(dalles.filter((d) => (Math.random() < .5 ? d.j : d.i) === r), 'ligne', '');
    const r2 = (r + 3 + (rnd(0, 3) | 0)) % N;
    ajouter(dalles.filter((d) => d.i === r || d.j === r2), 'croix', 'LA CROIX !');
    // tout un damier d'un coup : les claires ou les sombres
    if (S.nVagues > 2 && S.derniere !== 'damier') {
      const clair = Math.random() < .5;
      ajouter(dalles.filter((d) => d.clair === clair), 'damier', clair ? 'DALLES CLAIRES !' : 'DALLES SOMBRES !');
    }
    // le tour de l'arène
    const bordMin = Math.min(...ici.map((d) => Math.min(d.i, d.j, N - 1 - d.i, N - 1 - d.j)));
    ajouter(ici.filter((d) => Math.min(d.i, d.j, N - 1 - d.i, N - 1 - d.j) === bordMin), 'bord', 'LES BORDS !');
    // un carré autour d'un joueur pris pour cible
    const v = vivants();
    if (v.length) {
      const C = pick(v), ci = Math.floor(C.x + N / 2), cj = Math.floor(C.y + N / 2);
      choix.push({ L: dalles.filter((d) => Math.abs(d.i - ci) <= 1 && Math.abs(d.j - cj) <= 1 && d.etat === 'ok'), nom: 'cible', txt: `${C.nom.toUpperCase()} EST VISÉ !`, C });
    }
    // la pluie : quelques dalles au hasard
    const n = Math.max(2, Math.min(12, Math.round(ici.length * .22)));
    ajouter([...ici].sort(() => Math.random() - .5).slice(0, n), 'pluie', '');
    const poids = { ligne: 3, croix: 2, damier: 2.2, bord: 1.4, cible: 1.6, pluie: 3 };
    const ok = choix.filter((c) => c.L.length && (c.nom !== S.derniere || c.nom === 'pluie'));
    let tot = ok.reduce((s, c) => s + poids[c.nom], 0), u = Math.random() * tot, pris = ok[0];
    for (const c of ok) { u -= poids[c.nom]; if (u <= 0) { pris = c; break; } }
    if (!pris) return;
    // on laisse toujours un peu de place (sauf à la toute fin)
    let L = pris.L;
    const reste = ici.length - L.length;
    if (reste < minimum) L = [...L].sort(() => Math.random() - .5).slice(0, Math.max(0, ici.length - minimum));
    if (!L.length && ici.length) L = [pick(ici)];
    const alerte = tard ? 1.05 : 1.35;
    for (const d of L) { d.etat = 'alerte'; d.t = 0; d.dur = alerte + rnd(0, .12); }
    S.derniere = pris.nom;
    if (pris.txt) S.texte = { txt: pris.txt, c: pris.nom === 'cible' ? COULEURS[pris.C.slot] : '#ff8a1a', t: 0, petit: true, dur: 1.3 };
    SONS.craque();
    // prévenir ceux qui sont dessus
    for (const P of vivants()) { const d = caseDe(P.x, P.y); if (d && d.etat === 'alerte') signal(P, 'alerte'); }
  }
  function prochainIntervalle() {
    const t = S.tE;
    return Math.max(1.55, 3.0 - t * .03) + rnd(0, .5);
  }
  function majDalles(dt) {
    for (const d of dalles) {
      d.t += dt;
      if (d.etat === 'alerte' && d.t >= d.dur) {
        d.etat = 'tombe'; d.t = 0; d.z = 0; d.v = 0;
        if (Math.random() < .35) SONS.chute();
        S.secousse = Math.max(S.secousse, .08);
        for (let q = 0; q < 6; q++) S.eclats.push({ x: d.x + rnd(-.45, .45), y: d.y - .5, z: -.1, vx: rnd(-.6, .6), vy: rnd(-.4, 0), vz: rnd(.5, 2), t: rnd(.4, .8), c: pick(['#8a6c66', '#5e4a50', '#c4a28e']), sol: D.lave });
      } else if (d.etat === 'tombe') {
        d.v += 9.5 * dt; d.z -= d.v * dt;
        if (d.z < D.lave + .1 && !d.plouf) { d.plouf = true; ploufLave(d.x, d.y, .9); }
        if (d.z < D.lave - 1) { d.etat = 'trou'; d.t = 0; d.plouf = false; }
      } else if (d.etat === 'trou' && S.tE < SANS_RETOUR && d.t > RETOUR && S.etape === 'jeu') {
        // elle remonte, encore brûlante, sauf si quelqu'un est juste au-dessus en train de tomber
        d.etat = 'remonte'; d.t = 0; d.z = D.lave - 1; SONS.remonte();
      } else if (d.etat === 'remonte') {
        const u = Math.min(1, d.t / 1.1); d.z = (D.lave - 1) * (1 - (1 - Math.pow(1 - u, 3)));
        if (u >= 1) { d.etat = 'ok'; d.z = 0; d.t = 0; d.chaud = 1.5; }
      }
      if (d.chaud > 0) d.chaud -= dt;
    }
  }

  // ----- les gestes du joueur -----
  function sauter(P) {
    if (!P.vivant || P.saut >= 0 || P.etourdi > 0 || S.phase !== 'jeu' || S.etape !== 'jeu') return false;
    P.saut = 0; P.st.sauts++;
    const m = Math.hypot(P.jx, P.jy);
    if (m > .25) P.a = angleDe(P.jx, P.jy);
    SONS.saut();
    return true;
  }
  function pousser(P) {
    if (!P.vivant || P.cd > 0 || P.etourdi > 0 || P.saut >= 0 || S.phase !== 'jeu' || S.etape !== 'jeu') return false;
    let [dx, dy] = dirDe(P.a);
    const m = Math.hypot(P.jx, P.jy);
    if (m > .25) { dx = P.jx / m; dy = P.jy / m; P.a = angleDe(dx, dy); }
    P.vx = dx * DASH; P.vy = dy * DASH; P.dash = T_DASH; P.pousse = 0; P.cd = RECHARGE;
    SONS.dash();
    signal(P, 'pousse', { cd: RECHARGE });
    return true;
  }
  function tombe(P) {
    if (!P.vivant) return;
    P.vivant = false; P.tombe = 0; P.st.chutes++;
    P.saut = -1; P.dash = 0; P.pousse = -1;
    const pousseur = P.dernierChoc && S.t - P.tChoc < 2.5 ? P.dernierChoc : null;
    if (pousseur && pousseur !== P) { pousseur.st.elim++; signal(pousseur, 'elimine', { nom: P.nom }); }
    S.bulles.push({ P, txt: pick(['AAAAH !', 'AU SECOURS !', 'NOOON !']), c: '#ffc21a', t: 0 });
    signal(P, 'chute');
    majManettes();
  }
  function ploufLave(x, y, f = 1) {
    S.ploufs.push({ x, y, t: 0, f });
    for (let i = 0; i < 18 * f; i++) {
      const a = rnd(0, TAU), v = rnd(.4, 2.2) * f;
      S.eclats.push({ x, y, z: D.lave, sol: D.lave, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(2, 5) * f, t: rnd(.5, 1), c: pick(['#ffd04a', '#ff8a1a', '#ff4a0a', '#fff0a0']), lave: true });
    }
  }

  // ----- l'ordinateur -----
  function sur(d) { return d && d.etat === 'ok'; }
  function ordi(P, dt) {
    const nv = NIVEAUX[S.niveau], ia = P.ia;
    if (S.etape !== 'jeu' || P.etourdi > 0) { P.jx = P.jy = 0; return; }
    ia.t -= dt; ia.react -= dt;
    const ici = caseDe(P.x, P.y);
    const enDanger = !sur(ici);
    // choisir une case sûre : proche, pas au bord du vide, plutôt vers le centre
    if (ia.react <= 0 && (enDanger || !ia.but || !sur(ia.but) || ia.t <= 0)) {
      ia.react = nv.react * rnd(.7, 1.3); ia.t = rnd(1.2, 3);
      let best = null, bs = -1e9;
      for (const d of dalles) {
        if (!sur(d)) continue;
        if (Math.random() < nv.erreur * .3) continue;
        let voisins = 0;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (sur(dalle(d.i + a, d.j + b))) voisins++;
        const dist = Math.hypot(d.x - P.x, d.y - P.y), centre = Math.hypot(d.x, d.y);
        const s = -dist * (1.2 / nv.vue) - centre * .25 + voisins * .45 + rnd(0, .6);
        if (s > bs) { bs = s; best = d; }
      }
      ia.but = best;
    }
    // parfois, aller pousser quelqu'un qui est au bord d'un trou
    let C = null, dC = 1e9;
    for (const Q of P_) { if (Q === P || !Q.vivant) continue; const d = Math.hypot(Q.x - P.x, Q.y - P.y); if (d < dC) { dC = d; C = Q; } }
    if (C && dC < 1.15 && P.cd <= 0 && P.saut < 0 && Math.random() < nv.agress * dt * 4) {
      const qx = C.x + (C.x - P.x) / dC * .8, qy = C.y + (C.y - P.y) / dC * .8;
      if (!sur(caseDe(qx, qy))) { P.jx = (C.x - P.x) / dC; P.jy = (C.y - P.y) / dC; pousser(P); return; }
    }
    if (!ia.but) { P.jx = P.jy = 0; return; }
    const dx = ia.but.x - P.x, dy = ia.but.y - P.y, d = Math.hypot(dx, dy);
    if (d < .18) { P.jx = P.jy = 0; return; }
    const ux = dx / d, uy = dy / d;
    P.jx = ux * Math.min(1, d * 2.5); P.jy = uy * Math.min(1, d * 2.5);
    // un trou juste devant : on saute (si la case d'après est solide), sinon on s'arrête
    if (P.saut < 0) {
      const devant = caseDe(P.x + ux * .42, P.y + uy * .42);
      if (!solide(devant) || (devant && devant.etat === 'alerte' && devant.dur - devant.t < .5)) {
        const apres = caseDe(P.x + ux * 1.6, P.y + uy * 1.6);
        if (sur(apres) || (d < 2.2 && sur(ia.but))) { if (Math.random() > nv.erreur) sauter(P); }
        else { P.jx = P.jy = 0; ia.react = 0; ia.but = null; }
      }
    }
  }

  // ----- mise à jour -----
  function bouger(P, dt) {
    if (!P.vivant) {
      P.tombe += dt;
      P.vx *= Math.exp(-1.5 * dt); P.vy *= Math.exp(-1.5 * dt);
      P.x += P.vx * dt; P.y += P.vy * dt;
      const avant = P.z;
      P.z = -4.6 * P.tombe * P.tombe;
      if (avant > D.lave && P.z <= D.lave) { P.dansLave = true; ploufLave(P.x, P.y, 1.2); SONS.plongeon(); S.secousse = Math.max(S.secousse, .15); S.bulles.push({ P, txt: 'OUILLE !', c: '#ff4a0a', t: 0, bas: true }); }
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
    if (fige || P.etourdi > 0) jx = jy = 0;
    const m = Math.hypot(jx, jy);
    if (P.dash > 0) {
      // la poussée : on fonce tout droit
    } else if (P.saut >= 0) {
      // en l'air, on garde son élan (un peu de contrôle quand même)
      const u = P.saut / SAUT;
      if (u < ENVOL[0]) { P.vx *= Math.exp(-10 * dt); P.vy *= Math.exp(-10 * dt); }
      else if (u < ENVOL[1]) {
        if (P.saut - dt < SAUT * ENVOL[0] + 1e-6 && P.saut >= SAUT * ENVOL[0]) {
          const [dx, dy] = m > .25 ? [jx / m, jy / m] : [0, 0];
          P.vx = dx * V_SAUT; P.vy = dy * V_SAUT;
        }
        P.vx += jx * 2 * dt; P.vy += jy * 2 * dt;
      } else { P.vx *= Math.exp(-14 * dt); P.vy *= Math.exp(-14 * dt); }
    } else {
      const k = 1 - Math.exp(-REACT * dt);
      P.vx += (jx * VMAX - P.vx) * k; P.vy += (jy * VMAX - P.vy) * k;
    }
    if (fige) { P.vx *= .8; P.vy *= .8; }
    P.x += P.vx * dt; P.y += P.vy * dt;
    if (P.dash <= 0 && P.saut < 0 && P.etourdi <= 0) {
      if (m > .3) P.a = angleDe(jx, jy);
    } else if (P.saut >= 0 && Math.hypot(P.vx, P.vy) > .8) P.a = angleDe(P.vx, P.vy);
    // le sol sous les pieds
    if (S.phase === 'jeu' && !enAir(P) && !solide(caseDe(P.x, P.y))) tombe(P);
  }
  function chocs() {
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const a = P_[i], b = P_[k]; if (!a.vivant || !b.vivant) continue;
      if (enAir(a) !== enAir(b)) continue;   // l'un saute par-dessus l'autre
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      if (d >= 2 * R_J || d < 1e-4) continue;
      const nx = dx / d, ny = dy / d;
      const e = (2 * R_J - d) / 2; a.x -= nx * e; a.y -= ny * e; b.x += nx * e; b.y += ny * e;
      const pa = a.dash > 0 && b.dash <= 0, pb = b.dash > 0 && a.dash <= 0;
      if (pa || pb) {
        const [Pp, Q, s] = pa ? [a, b, 1] : [b, a, -1];
        Q.vx = nx * s * 5.2 + Pp.vx * .3; Q.vy = ny * s * 5.2 + Pp.vy * .3;
        Q.etourdi = ETOURDI; Q.saut = -1; Q.dernierChoc = Pp; Q.tChoc = S.t;
        Pp.vx *= .25; Pp.vy *= .25; Pp.dash = 0;
        const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
        for (let q = 0; q < 14; q++) S.eclats.push({ x: cx, y: cy, z: .9, vx: rnd(-3, 3), vy: rnd(-3, 3), vz: rnd(0, 3), t: rnd(.25, .5), c: pick(['#ffffff', '#ffc21a', COULEURS[a.slot], COULEURS[b.slot]]) });
        S.bulles.push({ P: Q, txt: 'BAM !', c: '#ffc21a', t: 0, choc: true });
        S.secousse = Math.max(S.secousse, .18);
        SONS.choc(.8);
        signal(a, 'choc'); signal(b, 'choc');
      } else {
        const vr = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vr < 0) { const j = -vr * .8; a.vx -= j * nx; a.vy -= j * ny; b.vx += j * nx; b.vy += j * ny; }
      }
    }
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.etourdi = Math.max(0, P.etourdi - dt);
      if (P.dash > 0) P.dash = Math.max(0, P.dash - dt);
      if (P.pousse >= 0) { P.pousse += dt; if (P.pousse > T_POUSSE) P.pousse = -1; }
      if (P.saut >= 0) { P.saut += dt; if (P.saut >= SAUT) P.saut = -1; }
      if (!humain(P) && P.vivant) ordi(P, dt);
      bouger(P, dt);
      const v = Math.hypot(P.vx, P.vy);
      P.fr = (P.fr + dt * v * .55) % 1;     // une foulée complète tous les ~1,8 m
    }
    chocs();
    if (S.etape === 'pret') {
      const r = Math.ceil(3 - S.tE);
      if (r !== S.tBip && r > 0) { S.tBip = r; SON.bip(440); }
      if (S.tE >= 3) etape('jeu');
    } else if (S.etape === 'jeu') {
      majDalles(dt);
      S.tVague -= dt;
      if (S.tVague <= 0) { vague(); S.tVague = prochainIntervalle(); }
      if (Math.abs(S.tE - SANS_RETOUR) < dt) { S.texte = { txt: 'PLUS DE RETOUR !', c: '#ff4a0a', t: 0, petit: true, dur: 1.6 }; S.sous = 'Les dalles ne remontent plus : tenez bon !'; }
      const enJeu = P_.length > 1 ? vivants().length <= 1 : vivants().length === 0;
      if (enJeu && S.finDans < 0) S.finDans = 1.2;
      if (S.finDans >= 0) { S.finDans -= dt; if (S.finDans < 0) finManche(); }
    } else if (S.etape === 'manche') {
      majDalles(dt);
      if (S.tE >= 3.6) {
        if (S.gagnant && S.gagnant.manches >= S.but) terminer();
        else nouvelleManche();
      }
    }
    // le plan de l'arène sur les téléphones
    S.tGrille = (S.tGrille || 0) - dt;
    if (S.tGrille <= 0) {
      S.tGrille = .3;
      const gr = dalles.map((d) => (d.etat === 'ok' ? '1' : d.etat === 'alerte' ? '2' : '0')).join('');
      joueurs.forEach((j) => {
        if (!j.actif) return;
        const P = pDe(j), d = P && P.vivant ? caseDe(P.x, P.y) : null, moi = d ? d.j * N + d.i : -1;
        const cle = gr + moi;
        if (cle !== j.lvCle) { j.lvCle = cle; hote.envoyer(j, { t: 'lv', ev: 'grille', g: gr, moi }); }
      });
    }
    animer(dt);
  }
  function animer(dt) {
    for (const e of S.eclats) { e.vz -= 11 * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z = Math.max(e.sol ?? -1e9, e.z + e.vz * dt); e.t -= dt; }
    S.eclats = S.eclats.filter((e) => e.t > 0);
    for (const p of S.ploufs) p.t += dt;
    S.ploufs = S.ploufs.filter((p) => p.t < 1.4);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.2);
    S.secousse = Math.max(0, S.secousse - dt);
    // la lave vit : des bulles qui crèvent, des braises qui montent
    if (D && Math.random() < dt * 6) S.lueurs.push({ x: rnd(-8, 8), y: rnd(-6, 8), t: 0, r: rnd(.08, .22) });
    for (const l of S.lueurs) l.t += dt;
    S.lueurs = S.lueurs.filter((l) => l.t < .9);
    if (D && Math.random() < dt * 9) S.braises.push({ x: rnd(-8, 8), y: rnd(-5, 7), z: D.lave, vz: rnd(.6, 1.6), vx: rnd(-.3, .3), t: rnd(2, 4), s: rnd(1, 2.4) });
    for (const b of S.braises) { b.z += b.vz * dt; b.x += (b.vx + Math.sin(S.t * 2 + b.y) * .2) * dt; b.t -= dt; }
    S.braises = S.braises.filter((b) => b.t > 0);
  }

  // ----- dessin -----
  function cadre(P, d) {
    const a = (n) => d.nb[n] ? n : PERSO.noms[n] && d.nb[PERSO.noms[n]] ? PERSO.noms[n] : null;
    const nb = (n) => d.nb[a(n)];
    const boucle = (n, duree, dec = 0) => ((S.t / duree + dec) % 1) * nb(n);
    const une = (n, u) => Math.min(nb(n) - 1, Math.max(0, u) * nb(n));
    let anim = a('attente') || Object.keys(d.nb)[0], fr = anim === 'attente' ? boucle('attente', 1.6, P.slot / 4) : 0;
    const v = Math.hypot(P.vx, P.vy);
    if (!P.vivant) { if (a('panique')) { anim = 'panique'; fr = boucle('panique', .6); } }
    else if (P.joie && a('joie')) { anim = 'joie'; fr = boucle('joie', .9); }
    else if (P.saut >= 0 && a('saut')) { anim = 'saut'; fr = une('saut', P.saut / SAUT); }
    else if (P.pousse >= 0 && a('pousse')) { anim = 'pousse'; fr = une('pousse', P.pousse / T_POUSSE); }
    else if (P.etourdi > 0 && a('etourdi')) { anim = 'etourdi'; fr = boucle('etourdi', .8); }
    else if (v > .6 && a('course')) { anim = 'course'; fr = P.fr * nb('course'); }
    else {
      // debout sur une dalle qui tremble : on panique sur place
      const sous = caseDe(P.x, P.y);
      if (sous && sous.etat === 'alerte' && a('panique') && S.etape === 'jeu') { anim = 'panique'; fr = boucle('panique', .55); }
    }
    anim = a(anim) || anim;
    const n = d.nb[anim], dirs = d.dirs[anim] || 1;
    const k = dirs >= 8 ? ((Math.round((P.a - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % n).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta;
    // sans le geste « saut » (pack du SUMO), on soulève l'image nous-mêmes sur la même courbe que le geste
    let hop = 0;
    if (P.vivant && P.saut >= 0 && !d.nb.saut) { const u = (P.saut / SAUT - ENVOL[0]) / (ENVOL[1] - ENVOL[0]); if (u > 0 && u < 1) hop = .55 * Math.sin(Math.PI * u); }
    const p = proj(P.x, P.y, P.vivant ? hop : P.z);
    // anneau de couleur sous les pieds
    if (P.vivant) {
      const s = proj(P.x, P.y, 0);
      g.save(); g.globalAlpha = enAir(P) ? .45 : .9;
      g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, s.k * .045);
      g.beginPath(); g.ellipse(s.x, s.y, s.k * .36, s.k * .36 * S35, 0, 0, TAU); g.stroke();
      g.restore();
    }
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu);    // pixels d'écran par pixel du rendu « pleine résolution »
    g.save();
    if (!P.vivant) {
      // dans la lave : on ne voit que ce qui dépasse
      const l = proj(P.x, P.y - .25, D.lave);
      g.beginPath(); g.rect(0, 0, W, l.y); g.clip();
    }
    if (P.etourdi > 0 || (!P.vivant && P.dansLave)) g.filter = 'brightness(1.15) sepia(.35) saturate(1.6) hue-rotate(-12deg)';
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
    if (P.etourdi > 0 && P.vivant) {   // des étoiles qui tournent
      const t = proj(P.x, P.y, 1.75);
      for (let q = 0; q < 3; q++) { const a = S.t * 6 + q * TAU / 3; etoile(t.x + Math.cos(a) * t.k * .28, t.y + Math.sin(a) * t.k * .1, t.k * .07, '#ffc21a'); }
    }
  }
  function etiquette(P) {
    if (!P.nom || (!P.vivant && P.tombe > .6)) return;
    const t = proj(P.x, P.y, (P.vivant ? 1.95 : 1.95 + P.z));
    const fs = Math.max(11, Math.min(20, t.k * .16));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.globalAlpha = P.vivant ? .95 : .5;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
    g.globalAlpha = 1;
  }
  function dessinerDalle(d) {
    if (d.etat === 'trou') return;
    const sorte = (d.clair ? 'clair' : 'fonce');
    const im = IMG.dalles[sorte], imf = IMG.dalles[sorte + '_fissure'];
    const A = D.dalle, k = ech;
    let x = d.x, z = d.z, tremble = 0, fis = 0;
    if (d.etat === 'alerte') { const u = d.t / d.dur; tremble = .02 + .05 * u; fis = Math.min(1, u * 1.6); }
    if (d.etat === 'tombe') fis = 1;
    const p = proj(x, d.y, z);
    const jx = tremble ? Math.sin(S.t * 70 + d.i * 3) * tremble * p.k : 0, jy = tremble ? Math.cos(S.t * 55 + d.j * 2) * tremble * .5 * p.k : 0;
    g.save();
    if (d.etat === 'tombe' || d.etat === 'remonte') {
      // le pilier s'enfonce dans la lave : on coupe au niveau de la lave, devant la dalle
      const l = proj(d.x, d.y - .45, D.lave);
      g.beginPath(); g.rect(0, 0, W, l.y); g.clip();
    }
    const X = p.x - A.ax * k + jx, Y = p.y - A.ay * k + jy;
    g.drawImage(im, X, Y, A.w * k, A.h * k);
    if (fis > 0) { g.globalAlpha = fis; g.drawImage(imf, X, Y, A.w * k, A.h * k); g.globalAlpha = 1; }
    // la lueur d'alerte qui pulse sur le dessus, et la chaleur d'une dalle qui remonte
    const chaud = d.etat === 'alerte' ? .25 + .3 * (.5 + .5 * Math.sin(S.t * 16)) * Math.min(1, d.t / d.dur * 2) : d.etat === 'remonte' ? .55 : d.chaud > 0 ? .55 * d.chaud / 1.5 : 0;
    if (chaud > 0) {
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = chaud;
      g.fillStyle = '#ff5a0a';
      g.beginPath();
      for (const [a, b] of [[-.45, -.45], [.45, -.45], [.45, .45], [-.45, .45]]) { const q = proj(d.x + a, d.y + b, z); g.lineTo(q.x + jx, q.y + jy); }
      g.closePath(); g.fill();
    }
    g.restore();
  }
  function dessinerLave() {
    // bulles qui crèvent et éclaboussures au fond (dessinées avant les dalles : les dalles les cachent)
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const l of S.lueurs) {
      const p = proj(l.x, l.y, D.lave), u = l.t / .9, r = l.r * p.k * (0.4 + u);
      g.globalAlpha = (1 - u) * .7; g.fillStyle = '#ffb21e';
      g.beginPath(); g.ellipse(p.x, p.y, r, r * S35, 0, 0, TAU); g.fill();
    }
    for (const pf of S.ploufs) {
      const p = proj(pf.x, pf.y, D.lave), u = pf.t / 1.4;
      g.globalAlpha = (1 - u) * .9; g.strokeStyle = '#ffd04a'; g.lineWidth = Math.max(2, p.k * .06 * (1 - u));
      for (const r0 of [.3, .6]) { const r = (r0 + u * 1.2) * p.k * pf.f; g.beginPath(); g.ellipse(p.x, p.y, r, r * S35, 0, 0, TAU); g.stroke(); }
      g.globalAlpha = (1 - u) * .5; g.fillStyle = '#ff6a12'; const r = (.5 + u * .4) * p.k * pf.f;
      g.beginPath(); g.ellipse(p.x, p.y, r, r * S35, 0, 0, TAU); g.fill();
    }
    g.restore();
  }
  function dessinerEclats() {
    g.save();
    for (const e of S.eclats) {
      const p = proj(e.x, e.y, e.z); g.globalAlpha = Math.min(1, e.t * 3); g.fillStyle = e.c;
      if (e.lave) g.globalCompositeOperation = 'lighter';
      const r = Math.max(1.5, p.k * (e.lave ? .045 : .03)); g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
      g.globalCompositeOperation = 'source-over';
    }
    g.globalCompositeOperation = 'lighter';
    for (const b of S.braises) {
      const p = proj(b.x, b.y, b.z); g.globalAlpha = Math.min(1, b.t) * .8; g.fillStyle = b.t > 1.5 ? '#ffd04a' : '#ff6a12';
      g.beginPath(); g.arc(p.x, p.y, b.s * ech, 0, TAU); g.fill();
    }
    g.restore();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#1a0606'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement du volcan…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .02 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    dessinerLave();
    // du fond vers l'avant, rangée par rangée : les dalles, puis ceux qui se tiennent dessus
    const rangs = new Map();
    for (const P of P_) {
      const j = borne(Math.floor(P.y + N / 2 + (P.vivant ? 0 : .3)), -1, N);
      if (!rangs.has(j)) rangs.set(j, []); rangs.get(j).push(P);
    }
    const persos = (j) => (rangs.get(j) || []).sort((a, b) => b.y - a.y).forEach(dessinerP);
    persos(N);
    for (let j = N - 1; j >= 0; j--) {
      for (let i = 0; i < N; i++) dessinerDalle(dalles[j * N + i]);
      persos(j);
    }
    persos(-1);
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
      g.fillStyle = '#1a0610e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = !P.vivant ? 'ko' : P.joie ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      g.font = `800 ${u * 1.8}px Nunito, sans-serif`;
      if (S.phase === 'jeu') {
        if (!P.vivant) { g.fillStyle = '#ff8a1a'; g.fillText('DANS LA LAVE !', x + u * 11.4, y + h * .68); }
        else {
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
      const P = b.P, p = proj(P.x, P.y, (b.bas ? D.lave + .9 : P.vivant ? 2.3 : 1.6 + P.z) + b.t * .9), a = Math.min(1, (1.2 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * (b.choc ? 3.2 : 3.8)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#1a0610'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    if (S.phase === 'jeu') {
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      const txt = `MANCHE ${S.manche}`;
      const tw = Math.max(g.measureText(txt).width + u * 4, u * 22);
      const y0 = H - u * 18;
      g.fillStyle = '#1a0610e6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, y0, tw, u * 7.4, u * 2.4); g.fill();
      g.fillStyle = '#ff8a1a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, y0 + u * 2.6);
      // les dalles qui restent
      const n = presentes().length, bw = tw - u * 4, bx = W / 2 - bw / 2, by = y0 + u * 4.6;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
      g.fillStyle = S.tE > SANS_RETOUR && S.etape === 'jeu' ? (Math.floor(S.t * 4) % 2 ? '#ff4a0a' : '#ffc21a') : '#ffc21a';
      g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * n / (N * N)), u * 1.3, u * .65); g.fill();
    }
    if (S.phase === 'jeu' && S.etape === 'pret') {
      const r = Math.max(1, Math.ceil(3 - S.tE)), f = (3 - S.tE) % 1;
      g.save(); g.globalAlpha = .9; g.translate(W / 2, H * .5); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 22}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#1a0610'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#ff8a1a'; g.fillText(r, 0, 0); g.restore();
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
        g.lineWidth = u * 1.4; g.strokeStyle = '#1a0610'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#1a0610d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
  // en salle d'attente : les coureurs s'échauffent sur l'arène, quelques dalles tombent et remontent
  function vitrine() {
    remettre();
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    P_ = [0, 1, 2, 3].slice(0, n).map((s, i) => { const P = nouveauP(null, s, ''); P.x = [-1.5, 1.5, 1.5, -1.5][i]; P.y = [-1.2, 1.2, -1.2, 1.2][i]; P.a = angleDe(-P.x, -P.y); P.ia.t = rnd(0, 2); return P; });
    S.tVague = 2;
  }
  function vitrineAnim(dt) {
    S.tE += dt;
    for (const P of P_) {
      P.ia.t -= dt;
      if (P.ia.t <= 0) { P.ia.t = rnd(1.5, 3); P.ia.but = [rnd(-2.6, 2.6), rnd(-2.6, 2.6)]; if (Math.random() < .3) { P.saut = 0; } }
      if (P.ia.but) {
        const dx = P.ia.but[0] - P.x, dy = P.ia.but[1] - P.y, d = Math.hypot(dx, dy);
        P.jx = d > .3 ? dx / d * .6 : 0; P.jy = d > .3 ? dy / d * .6 : 0;
      }
      if (P.saut >= 0) { P.saut += dt; if (P.saut >= SAUT) P.saut = -1; }
      const k = 1 - Math.exp(-REACT * dt);
      P.vx += (P.jx * VMAX - P.vx) * k; P.vy += (P.jy * VMAX - P.vy) * k;
      P.x += P.vx * dt; P.y += P.vy * dt;
      if (Math.hypot(P.jx, P.jy) > .3) P.a = angleDe(P.jx, P.jy);
      P.fr = (P.fr + dt * Math.hypot(P.vx, P.vy) * .55) % 1;
    }
    // quelques dalles du bord tombent et remontent, pour donner l'idée
    S.tVague -= dt;
    if (S.tVague <= 0) {
      S.tVague = rnd(1.5, 2.6);
      const bords = dalles.filter((d) => d.etat === 'ok' && (d.i === 0 || d.j === 0 || d.i === N - 1 || d.j === N - 1));
      for (let q = 0; q < 3 && bords.length; q++) { const d = bords.splice(rnd(0, bords.length) | 0, 1)[0]; d.etat = 'alerte'; d.t = 0; d.dur = 1.3; }
    }
    for (const d of dalles) if (d.etat === 'trou' && d.t > 3) { d.etat = 'remonte'; d.t = 0; d.z = D.lave - 1; }
    const tE = S.tE; S.tE = 0; S.etape = 'jeu'; majDalles(dt); S.etape = ''; S.tE = tE;
  }

  // ----- boutons télé -----
  $('#lv-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#lv-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#lv-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('but', (v) => { S.but = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space') sauter(P);
    if (P && (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyX')) pousser(P);
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'lave',
    debug: { S, IMG, proj, dalles, get P() { return P_; }, sauter, pousser, vague },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.eclats = []; S.ploufs = []; S.tE = 0;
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
      else if (d.t === 'saut' && P) sauter(P);
      else if (d.t === 'pousse' && P) pousser(P);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
