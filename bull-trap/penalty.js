// PENALTYS FOUS : un petit stade de nuit (rendu dans Blender), vu de derrière le tireur. Chacun son tour,
// un joueur tire et le suivant garde le but. Le tireur glisse le doigt sur son téléphone (direction,
// hauteur, force, effet) ; le gardien choisit en secret où plonger (6 zones du but). Plus on tire fort,
// moins c'est précis. Le meilleur buteur gagne (les arrêts départagent).
// Les personnages viennent de la bibliothèque de gestes (même caméra orthographique que le décor).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=12';
import { plancheDe } from './perso.js?v=13';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lisse = (u) => u * u * (3 - 2 * u);
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'penalty', ppu: 120 };
const T_ELAN = .75, CONTACT = .5;      // la course d'élan ; le pied touche le ballon à 50 % du geste
const T_FRAPPE = .5;                   // durée du geste « coup de pied »
const T_VISER = 12;                    // temps pour tirer
const Y_TIREUR = -.95, Y_GARDIEN = -.3;   // (le gardien : par rapport à la ligne de but)
const NIVEAUX = [
  { nom: 'Facile', erreur: .55, devine: .15, force: [.35, .7] },
  { nom: 'Normal', erreur: .35, devine: .3, force: [.45, .85] },
  { nom: 'Fort', erreur: .2, devine: .45, force: [.55, .95] },
];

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
  sifflet: () => { for (let i = 0; i < 2; i++) { sonOsc(2600, 2500, .16, .22, 'square', i * .3); sonOsc(2650, 2550, .1, .22, 'sine', i * .3); } },
  frappe: (p) => { sonBruit(700 + p * 600, 1.4, .6, .12, 'bandpass'); sonOsc(160, 70, .5, .12, 'sine'); },
  filet: () => { sonBruit(500, .9, .45, .5, 'lowpass'); sonBruit(2400, 3, .15, .3, 'bandpass'); },
  poteau: () => { sonOsc(1480, 1400, .3, .6, 'triangle'); sonOsc(2220, 2100, .15, .5, 'sine'); sonBruit(4000, 4, .2, .08, 'bandpass'); },
  arret: () => { sonBruit(400, 1, .55, .18, 'lowpass'); sonOsc(130, 60, .35, .2, 'sine'); },
  foule: (f = 1) => { sonBruit(900, .35, .3 * f, 2.2, 'bandpass'); sonBruit(1800, .5, .18 * f, 1.8, 'bandpass', .1); },
  oh: () => { sonBruit(500, .6, .25, 1.4, 'bandpass'); sonOsc(220, 160, .08, 1.2, 'sine'); },
};
habiller('penalty', SONS, { frappe: (p = .7) => ({ vol: .6 + .4 * p }), foule: (f = 1) => ({ vol: Math.min(1, .75 * f) }) });

export function creerPenalty(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#0c0a24 center/cover no-repeat';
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
  function proj(x, y, z) {
    return { x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - D.v0) * D.ppu) * ech, k: D.ppu * ech };
  }

  // ----- images -----
  const IMG = { pret: false, erreur: '', ballon: [], cadre: null };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('penalty/donnees.json?v=2').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(penalty/fond.jpg?v=2)';
      return Promise.all([img('penalty/fond.jpg?v=2'), img('penalty/cadre.webp?v=2').then((i) => { IMG.cadre = i; }),
        ...Array.from({ length: d.ballon.n }, (_, k) => img(`penalty/ballon_${k}.webp?v=2`).then((i) => { IMG.ballon[k] = i; }))]);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du stade introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, tirs: 3, niveau: 1, ordis: -1,
    tour: 0, nTours: 0, tireur: null, gardien: null, tir: null, zone: null, plongeon: null,
    b: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rot: 0 }, issue: '', filet: -1, flash: 0, secousse: 0,
    texte: null, sous: '', bulles: [],
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#pn-salle'), aideClavier = $('#pn-souris');

  function nouveauP(j, slot, nom) { return { j, slot, nom: j ? j.nom : nom, buts: 0, tirs: 0, arrets: 0, serie: [], joie: false, triste: false }; }
  const humain = (P) => P && P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);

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
    S.ordis = n <= 1 ? 1 : n === 2 ? 0 : 0;
    document.querySelectorAll('#pn-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#pn-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#pn-format').textContent = !n ? 'En attente des joueurs…' : `${tot} joueur${tot > 1 ? 's' : ''}${o ? ` dont ${o} ordinateur${o > 1 ? 's' : ''}` : ''} · ${S.tirs} tirs chacun`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function role(P) { return !P ? '' : P === S.tireur ? 'tireur' : P === S.gardien ? 'gardien' : 'spectateur'; }
  function ecran(j) {
    const P = pDe(j);
    return {
      t: 'ecran', jeu: 'penalty', phase: S.phase, etape: S.phase === 'jeu' ? S.etape : S.phase, nb: joueurs.length,
      role: role(P), buts: P ? P.buts : 0, tirs: P ? P.tirs : 0, total: S.tirs,
      tireur: S.tireur ? S.tireur.nom : '', gardien: S.gardien ? S.gardien.nom : '', issue: S.issue,
      zone: P && P === S.gardien && S.zone ? S.zone : null,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P && P.j && P.j.actif) hote.envoyer(P.j, { t: 'pn', ev, ...x }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    S.phase = 'jeu'; S.tour = -1; S.nTours = P_.length * S.tirs;
    prochainTour();
  }
  function prochainTour() {
    S.tour++;
    P_.forEach((P) => { P.joie = false; P.triste = false; });
    if (S.tour >= S.nTours) { terminer(); return; }
    const n = P_.length;
    S.tireur = P_[S.tour % n];
    S.gardien = P_[(S.tour + 1) % n];
    S.tir = null; S.zone = null; S.plongeon = null; S.issue = ''; S.filet = -1;
    Object.assign(S.b, { x: 0, y: 0, z: D ? D.ballon.r : .16, vx: 0, vy: 0, vz: 0, rot: 0 });
    S.etape = 'placer'; S.tE = 0;
    S.texte = { txt: `${S.tireur.nom.toUpperCase()} TIRE`, c: COULEURS[S.tireur.slot], t: 0, petit: true, dur: 1.8 };
    S.sous = `${S.gardien.nom} garde le but · tir ${S.tireur.tirs + 1} sur ${S.tirs}`;
    S.ia = { t: rnd(1.4, 3.2), zoneT: rnd(.6, 2.5) };
    majManettes();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.buts - a.buts || b.arrets - a.arrets);
    const champion = classe[0];
    P_.forEach((P) => { P.joie = P === champion; P.triste = P !== champion; });
    S.tireur = champion; S.gardien = null;
    SON.fanfare(); SON.bravo(); SONS.foule(1.3);
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#39d0ff', '#ffd36a', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        const det = `${P.buts} but${P.buts > 1 ? 's' : ''} sur ${P.tirs} · ${P.arrets} arrêt${P.arrets > 1 ? 's' : ''}`;
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.buts, affiche: `${P.buts} but${P.buts > 1 ? 's' : ''}`, detail: det });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Meilleur buteur : ${det} !` : det });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- le tir -----
  // x : de -1 (gauche) à 1 (droite) du but ; z : de 0 (ras du sol) à 1 (sous la barre) ; au-delà : à côté, au-dessus.
  // p : la force (0 à 1) ; c : l'effet (-1 à 1).
  function tirer(P, x, z, p, c) {
    if (S.phase !== 'jeu' || S.etape !== 'viser' || P !== S.tireur) return;
    p = borne(+p || 0, 0, 1); c = borne(+c || 0, -1, 1);
    // plus c'est fort, moins c'est précis
    const err = .06 + p * p * .28;
    const bx = borne(+x || 0, -1.6, 1.6) * D.lb / 2 + rnd(-1, 1) * err * 1.2;
    const bz = borne(+z || 0, 0, 1.7) * D.hb + rnd(-1, 1) * err * .9;
    S.tir = { x: bx, z: Math.max(D.ballon.r, bz), p, c, duree: .95 - .5 * p };
    P.tirs++;
    if (!S.zone) S.zone = zoneOrdi(S.gardien);
    etape('elan');
    signal(S.gardien, 'tir');
  }
  function zoneOrdi() {
    const N = NIVEAUX[S.niveau];
    // un gardien ordinateur devine parfois le bon côté (il « lit » le tireur)
    if (S.tir && Math.random() < N.devine) return { col: Math.abs(S.tir.x) < .8 ? 0 : Math.sign(S.tir.x), row: S.tir.z > 1.0 ? 1 : 0 };
    return { col: pick([-1, -1, 0, 1, 1]), row: Math.random() < .35 ? 1 : 0 };
  }
  function tirOrdi() {
    const N = NIVEAUX[S.niveau];
    const x = pick([-1, 1]) * rnd(.25, .9), z = Math.random() < .5 ? rnd(.05, .35) : rnd(.5, .9);
    tirer(S.tireur, x + rnd(-1, 1) * N.erreur * .3, z, rnd(N.force[0], N.force[1]), rnd(-.6, .6));
  }
  // le gardien plonge : où il arrive (x, z) et jusqu'où il atteint
  function cibleGardien(zn) {
    const xs = [-1.45, 0, 1.45][zn.col + 1];
    return { x: xs, z: zn.row ? 1.25 : .35 };
  }
  function arrete(bx, bz, zn) {
    const c = cibleGardien(zn);
    const portee = zn.col === 0 ? (zn.row ? .75 : .85) : 1.0;
    const dx = bx - c.x, dz = bz - c.z;
    return Math.hypot(dx, dz * 1.15) < portee;
  }
  function resoudre() {
    const t = S.tir, b = S.b, L = D.lb / 2, Hb = D.hb, r = D.ballon.r;
    const poteau = Math.abs(Math.abs(t.x) - (L + D.rp)) < r + D.rp && t.z < Hb + r ? 'poteau'
      : Math.abs(t.z - (Hb + D.rp)) < r + D.rp && Math.abs(t.x) < L + D.rp ? 'barre' : '';
    const dedans = Math.abs(t.x) < L - r * .3 && t.z < Hb - r * .3;
    let issue;
    if (poteau) issue = 'poteau';
    else if (!dedans) issue = t.z >= Hb ? 'dessus' : 'cote';
    else if (S.zone && arrete(t.x, t.z, S.zone)) issue = 'arret';
    else issue = 'but';
    S.issue = issue;
    const T = S.tireur, G = S.gardien;
    T.serie.push(issue === 'but');
    if (issue === 'but') {
      T.buts++; T.joie = true; G.triste = true;
      b.vy = 3.5; b.vx = (t.x - 0) * .2; b.vz = 0;
      S.texte = { txt: 'BUUUT !', c: '#ffd36a', t: 0, dur: 2.2 };
      SONS.filet(); SONS.foule(1.2); SON.bravo(); S.flash = .5; S.secousse = .35;
      for (let i = 0; i < 70; i++) { const p = proj(t.x, D.ligne, t.z); confettis.push({ x: p.x, y: p.y, vx: rnd(-600, 600), vy: rnd(-900, -200), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#39d0ff', '#ffd36a', COULEURS[T.slot], '#fff']), t: rnd(1.4, 2.4), s: rnd(6, 12) }); }
      signal(T, 'but'); signal(G, 'encaisse');
    } else if (issue === 'arret') {
      G.arrets++; G.joie = true; T.triste = true;
      b.vy = -3.2; b.vx = rnd(-1, 1) * 2.5 + Math.sign(t.x || 1) * 1.2; b.vz = 2.6;
      S.texte = { txt: pick(['ARRÊT !', 'QUELLE PARADE !', 'SORTI !']), c: COULEURS[G.slot], t: 0, petit: true, dur: 2 };
      SONS.arret(); SONS.foule(.8); signal(G, 'arret'); signal(T, 'rate');
    } else if (issue === 'poteau') {
      T.triste = true;
      b.vy = -2.6; b.vx = -Math.sign(t.x) * 1.4; b.vz = 1.6;
      S.texte = { txt: poteau === 'barre' ? 'LA BARRE !' : 'POTEAU !', c: '#ffffff', t: 0, petit: true, dur: 2 };
      SONS.poteau(); SONS.oh(); signal(T, 'rate');
    } else {
      T.triste = true; G.joie = true;
      b.vy = 4; b.vx = (t.x) * .6; b.vz = issue === 'dessus' ? 1.2 : 0;
      S.texte = { txt: issue === 'dessus' ? 'AU-DESSUS !' : 'À CÔTÉ !', c: '#ffffff', t: 0, petit: true, dur: 2 };
      SONS.oh(); signal(T, 'rate');
    }
    S.bulles.push({ txt: issue === 'but' ? `${T.buts} but${T.buts > 1 ? 's' : ''}` : '', t: 0 });
    etape('issue');
  }

  // ----- mise à jour -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    S.flash = Math.max(0, S.flash - dt); S.secousse = Math.max(0, S.secousse - dt);
    if (S.etape === 'placer') {
      if (S.tE >= 1.8) { etape('viser'); SONS.sifflet(); }
    } else if (S.etape === 'viser') {
      if (!humain(S.tireur)) { S.ia.t -= dt; if (S.ia.t <= 0) tirOrdi(); }
      if (!humain(S.gardien) && !S.zone) { S.ia.zoneT -= dt; if (S.ia.zoneT <= 0) S.zone = zoneOrdi(); }
      if (S.tE >= T_VISER && S.etape === 'viser') tirer(S.tireur, rnd(-.6, .6), rnd(.1, .6), .4, 0);   // trop long : il tire n'importe où
    } else if (S.etape === 'elan') {
      if (S.tE >= T_ELAN + T_FRAPPE * CONTACT) {
        SONS.frappe(S.tir.p);
        S.plongeon = { zone: S.zone || { col: 0, row: 0 }, t: 0 };
        etape('vol');
      }
    } else if (S.etape === 'vol') {
      const t = S.tir, u = Math.min(1, S.tE / t.duree), b = S.b;
      const e = u;    // vitesse presque constante (un tir sec)
      b.x = t.x * e + Math.sin(Math.PI * e) * t.c * .9;
      b.y = D.point[1] + (D.ligne - D.point[1]) * e;
      b.z = D.ballon.r + (t.z - D.ballon.r) * e + Math.sin(Math.PI * e) * (.15 + (1 - t.p) * .7) * (t.z > .3 ? 1 : .4);
      b.rot += dt * (10 + 18 * t.p);
      if (S.plongeon) S.plongeon.t += dt;
      if (u >= 1) resoudre();
    } else if (S.etape === 'issue') {
      const b = S.b;
      if (S.plongeon) S.plongeon.t += dt;
      b.vz -= 9.8 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z < D.ballon.r) { b.z = D.ballon.r; b.vz = Math.abs(b.vz) * .45; b.vx *= .8; b.vy *= .8; }
      // dans le filet : il s'enfonce, le filet se gonfle, il retombe
      if (S.issue === 'but' && b.y > D.ligne + D.prof - D.ballon.r) { if (S.filet < 0) S.filet = 0; b.y = D.ligne + D.prof - D.ballon.r; b.vy = -.3; b.vx *= .3; }
      if (S.filet >= 0) S.filet += dt;
      b.rot += dt * Math.hypot(b.vx, b.vy) * 3;
      if (S.tE >= 2.8) prochainTour();
    }
    for (const bl of S.bulles) bl.t += dt;
    S.bulles = S.bulles.filter((bl) => bl.t < 1.5);
  }

  // ----- dessin -----
  const nb = (d, n) => d.nb[n] || 1;
  const nom = (d, a, dir, f) => `${a}_${dir}_${String(Math.max(0, f) % nb(d, a)).padStart(2, '0')}`;
  const cyc = (d, n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(d, n));
  const une = (d, n, u) => Math.floor(Math.min(nb(d, n) - 1, Math.max(0, u) * nb(d, n)));
  // le tireur : de dos (direction 0 du paquet), il prend son élan puis frappe
  function posTireur() {
    let x = -.35, y = D.point[1] + Y_TIREUR;
    if (S.etape === 'elan') { const u = lisse(Math.min(1, S.tE / T_ELAN)); x = -.35 + u * .2; y += u * .62; }
    else if (S.etape === 'vol' || S.etape === 'issue') { x = -.15; y += .62; }
    return { x, y };
  }
  function cadreTireur(P, d) {
    if (S.phase === 'fin') return nom(d, P.joie ? 'joie' : 'defaite', 1, cyc(d, P.joie ? 'joie' : 'defaite', 1.2));
    if (S.etape === 'elan') {
      if (S.tE < T_ELAN) return nom(d, 'course', 0, Math.floor(S.tE / T_ELAN * 1.5 * nb(d, 'course')));
      return nom(d, 'coup_pied', 0, une(d, 'coup_pied', (S.tE - T_ELAN) / T_FRAPPE));
    }
    if (S.etape === 'vol') return nom(d, 'coup_pied', 0, une(d, 'coup_pied', (S.tE + T_FRAPPE * CONTACT) / T_FRAPPE));
    if (S.etape === 'issue' && S.tE > .5) {
      if (P.joie) return nom(d, 'joie', 0, cyc(d, 'joie', .9));
      if (P.triste) return nom(d, 'defaite', 0, cyc(d, 'defaite', 1.8));
    }
    if (S.etape === 'issue') return nom(d, 'coup_pied', 0, nb(d, 'coup_pied') - 1);
    return nom(d, 'attente', 0, cyc(d, 'attente', 1.6));
  }
  // le gardien : de face, il se dandine sur sa ligne, puis plonge vers la zone choisie
  function etatGardien() {
    let x = Math.sin(S.t * 2.2) * .18, z = 0, rot = 0, anim = 'attente', fr = null;
    if (S.plongeon && S.phase === 'jeu') {
      const zn = S.plongeon.zone, c = cibleGardien(zn), u = lisse(Math.min(1, S.plongeon.t / .38));
      if (zn.col === 0) {
        anim = 'attraper'; fr = Math.min(1, S.plongeon.t / .5);
        z = zn.row ? Math.sin(Math.PI * Math.min(1, S.plongeon.t / .7)) * .55 : 0;
        x = 0;
      } else {
        anim = 'esquive'; fr = Math.min(1, S.plongeon.t / .4);
        x = c.x * .78 * u;
        // en l'air puis allongé au sol
        const vol = Math.min(1, S.plongeon.t / .55);
        z = Math.sin(Math.PI * Math.min(1, vol)) * (zn.row ? .75 : .3);
        rot = zn.col * (zn.row ? 1.15 : 1.35) * u;
      }
    }
    return { x, z, rot, anim, fr };
  }
  function cadreGardien(P, d, e) {
    if (S.phase === 'fin') return nom(d, P.joie ? 'danse1' : 'defaite', 0, cyc(d, P.joie ? 'danse1' : 'defaite', 1.4));
    if (S.etape === 'issue' && S.tE > 1.1) {
      if (P.joie) return nom(d, 'joie', 1, cyc(d, 'joie', .9));
      if (P.triste) return nom(d, 'defaite', 1, cyc(d, 'defaite', 1.8));
    }
    if (e.anim === 'attraper') return nom(d, 'attraper', 0, une(d, 'attraper', e.fr));
    if (e.anim === 'esquive') return nom(d, 'esquive', 0, une(d, 'esquive', e.fr * .6));
    return nom(d, 'attente', 1, cyc(d, 'attente', 1.4));
  }
  function dessinerPerso(P, x, y, z, nomCadre, rot = 0, miroir = false) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta;
    const c = pl.c[nomCadre(d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const p = proj(x, y, z), sol = proj(x, y, 0);
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu);
    // l'ombre au sol (écrasée quand il saute)
    g.save(); g.globalAlpha = .35 / (1 + z * 1.5); g.fillStyle = '#000';
    g.beginPath(); g.ellipse(sol.x, sol.y, p.k * .3 * (1 + Math.abs(rot) * .8), p.k * .3 * S35, 0, 0, TAU); g.fill(); g.restore();
    g.save();
    g.translate(p.x, p.y);
    if (rot) { g.translate(0, -p.k * .3); g.rotate(rot); g.translate(0, p.k * .3); }
    if (miroir) g.scale(-1, 1);
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, (dx - d.ax) * s, (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  function dessinerBallon() {
    const b = S.b, B = D.ballon, p = proj(b.x, b.y, b.z), sol = proj(b.x, b.y, 0);
    g.save(); g.globalAlpha = .4 / (1 + b.z); g.fillStyle = '#000';
    g.beginPath(); g.ellipse(sol.x, sol.y, p.k * B.r * 1.2, p.k * B.r * 1.2 * S35, 0, 0, TAU); g.fill(); g.restore();
    const im = IMG.ballon[((Math.floor(b.rot / TAU * B.n) % B.n) + B.n) % B.n];
    const s = ech;
    // un tir fort laisse une petite traînée
    if (S.etape === 'vol' && S.tir.p > .55) {
      g.save(); g.globalAlpha = .25;
      for (let q = 1; q <= 3; q++) {
        const u = Math.max(0, Math.min(1, (S.tE - q * .03) / S.tir.duree)), t = S.tir;
        const xx = t.x * u + Math.sin(Math.PI * u) * t.c * .9, yy = D.point[1] + (D.ligne - D.point[1]) * u;
        const zz = B.r + (t.z - B.r) * u + Math.sin(Math.PI * u) * (.15 + (1 - t.p) * .7) * (t.z > .3 ? 1 : .4);
        const pp = proj(xx, yy, zz); g.globalAlpha = .22 / q;
        g.drawImage(im, pp.x - B.ax * s, pp.y - B.ay * s, B.w * s, B.h * s);
      }
      g.restore();
    }
    g.drawImage(im, p.x - B.ax * s, p.y - B.ay * s, B.w * s, B.h * s);
  }
  // le filet qui se gonfle derrière le ballon
  function dessinerFilet() {
    if (S.filet < 0 || S.filet > .9) return;
    const b = S.b, u = S.filet / .9, k = Math.sin(Math.PI * Math.min(1, u * 1.6)) * (1 - u * .5);
    const c = proj(b.x, D.ligne + D.prof, b.z), R = c.k * .9;
    g.save(); g.strokeStyle = '#ffffff'; g.globalAlpha = .55 * (1 - u); g.lineWidth = Math.max(1, c.k * .012);
    for (let i = -5; i <= 5; i++) {
      g.beginPath();
      for (let j = -5; j <= 5; j++) {
        const ax = i / 5, ay = j / 5, rr = Math.hypot(ax, ay), bomb = Math.max(0, 1 - rr) * k * R * .25;
        g.lineTo(c.x + ax * R - ax * bomb, c.y + ay * R * .8 - bomb * .5);
      }
      g.stroke();
      g.beginPath();
      for (let j = -5; j <= 5; j++) {
        const ax = j / 5, ay = i / 5, rr = Math.hypot(ax, ay), bomb = Math.max(0, 1 - rr) * k * R * .25;
        g.lineTo(c.x + ax * R - ax * bomb, c.y + ay * R * .8 - bomb * .5);
      }
      g.stroke();
    }
    g.restore();
  }
  // la cible que vise le tireur (un humain) : un réticule qui suit son doigt
  function dessinerVisee() {
    if (S.etape !== 'viser' || !S.vise) return;
    const v = S.vise, p = proj(v.x * D.lb / 2, D.ligne, v.z * D.hb);
    g.save(); g.strokeStyle = COULEURS[S.tireur.slot]; g.lineWidth = p.k * .03; g.globalAlpha = .9;
    g.beginPath(); g.arc(p.x, p.y, p.k * .2, 0, TAU); g.stroke();
    g.beginPath(); g.moveTo(p.x - p.k * .3, p.y); g.lineTo(p.x + p.k * .3, p.y); g.moveTo(p.x, p.y - p.k * .3); g.lineTo(p.x, p.y + p.k * .3); g.stroke();
    g.restore();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#0c0a24'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement du stade…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .015 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .015 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    const derriere = S.b.y > D.ligne;
    if (derriere) { dessinerFilet(); dessinerBallon(); }
    const [bx, by, bw, bh] = D.cadre;
    g.drawImage(IMG.cadre, ox + bx * ech, oy + by * ech, bw * ech, bh * ech);
    dessinerVisee();
    const G = S.gardien, T = S.tireur;
    const yG = D.ligne + Y_GARDIEN;
    // le ballon passe derrière le gardien quand il est plus loin que lui
    const ballonDevantG = !derriere && S.b.y < yG;
    if (!derriere && !ballonDevantG) dessinerBallon();
    if (G) { const e = etatGardien(); dessinerPerso(G, e.x, yG, e.z, (d) => cadreGardien(G, d, e), e.rot); }
    if (!derriere && ballonDevantG && S.b.y > (T ? posTireur().y : -9)) dessinerBallon();
    if (T) { const p = posTireur(); dessinerPerso(T, p.x, p.y, 0, (d) => cadreTireur(T, d)); }
    if (!derriere && ballonDevantG && S.b.y <= (T ? posTireur().y : -9)) dessinerBallon();
    if (G && S.phase === 'jeu') etiquette(G, D.ligne + Y_GARDIEN, etatGardien().x, 'GARDIEN');
    if (T && S.phase === 'jeu' && (S.etape === 'placer' || S.etape === 'viser')) etiquette(T, posTireur().y, posTireur().x, 'TIREUR');
    g.restore();
    if (S.flash > 0) { g.save(); g.globalAlpha = S.flash * .5; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.restore(); }
  }
  function etiquette(P, y, x, quoi) {
    const t = proj(x, y, 1.75);
    const fs = Math.max(11, Math.min(20, t.k * .14));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const txt = `${quoi} · ${P.nom}`;
    const tw = g.measureText(txt).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, t.x, t.y - fs * .82);
  }
  // le tableau d'affichage : chaque joueur, ses tirs (● marqué, ✕ raté, ○ à venir)
  function tableau() {
    if (S.phase === 'salle' || !P_.length) return;
    const u = H / 100, lh = u * 5.2, w = u * 34, h = u * 2.4 + P_.length * lh;
    const x = W - w - W * .015, y = H - h - u * 3;
    g.save();
    g.fillStyle = '#0c0a24e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
    g.strokeStyle = '#39d0ff88'; g.lineWidth = u * .25; g.stroke();
    P_.forEach((P, i) => {
      const yy = y + u * 1.2 + i * lh + lh / 2;
      const ex = P === S.tireur && S.phase === 'jeu' ? 'normal' : P.joie ? 'joie' : P.triste ? 'ko' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 3.4, yy, u * 2.1, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 3.4, yy, u * 2.1, 0, TAU); g.fill(); }
      g.fillStyle = P === S.tireur && S.phase === 'jeu' ? '#ffd36a' : '#fff';
      g.font = `${u * 2.3}px 'Lilita One', sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(P.nom.length > 9 ? P.nom.slice(0, 8) + '…' : P.nom, x + u * 6.4, yy);
      for (let k = 0; k < S.tirs; k++) {
        const cx = x + u * 19 + k * u * 2.6, r = u * .95;
        const v = P.serie[k];
        g.lineWidth = u * .35;
        if (v === true) { g.fillStyle = '#3ddc84'; g.beginPath(); g.arc(cx, yy, r, 0, TAU); g.fill(); }
        else if (v === false) { g.strokeStyle = '#ff4f6a'; g.beginPath(); g.moveTo(cx - r, yy - r); g.lineTo(cx + r, yy + r); g.moveTo(cx + r, yy - r); g.lineTo(cx - r, yy + r); g.stroke(); }
        else { g.strokeStyle = '#ffffff44'; g.beginPath(); g.arc(cx, yy, r, 0, TAU); g.stroke(); }
      }
      g.fillStyle = '#ffd36a'; g.textAlign = 'right'; g.font = `${u * 2.8}px 'Lilita One', sans-serif`;
      g.fillText(P.buts, x + w - u * 1.6, yy);
    });
    g.restore();
  }
  function titres(dt) {
    const u = H / 100;
    if (S.phase === 'jeu' && S.etape === 'viser') {
      const reste = Math.max(0, Math.ceil(T_VISER - S.tE));
      const txt = humain(S.tireur) ? `${S.tireur.nom} : glissez le doigt pour tirer` : `${S.tireur.nom} se prépare…`;
      const txt2 = humain(S.gardien) ? `${S.gardien.nom} : choisissez où plonger` : '';
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = Math.max(g.measureText(txt).width, g.measureText(txt2).width) + u * 8;
      g.fillStyle = '#0c0a24d9'; g.beginPath(); g.roundRect(W * .02, H - u * (txt2 ? 13 : 9.5), tw, u * (txt2 ? 10 : 6.5), u * 2.5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(txt, W * .02 + u * 2, H - u * (txt2 ? 9.8 : 6.2));
      if (txt2) { g.fillStyle = '#39d0ff'; g.fillText(txt2, W * .02 + u * 2, H - u * 5.6); }
      if (reste <= 5) { g.fillStyle = '#ff4fb4'; g.font = `${u * 3}px 'Lilita One', sans-serif`; g.textAlign = 'right'; g.fillText(reste, W * .02 + tw - u * 1.5, H - u * (txt2 ? 9.8 : 6.2)); }
    }
    if (S.phase === 'jeu' && S.etape === 'placer' && S.sous) {
      g.font = `800 ${u * 2.4}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#0c0a24d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H * .44, tw, u * 5, u * 2.5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sous, W / 2, H * .44 + u * 2.5);
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .34); g.scale(.6 + .4 * e, .6 + .4 * e); g.rotate(-.04);
        g.font = `${u * (S.texte.petit ? 8 : 13)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.5; g.strokeStyle = '#0c0a24'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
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
    else { S.t += dt; if (S.phase === 'salle' && IMG.pret) vitrineAnim(dt); }
    scene();
    tableau();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : deux ordinateurs s'entraînent aux tirs au but
  function vitrine() {
    P_ = [nouveauP(null, 0, 'Tireur'), nouveauP(null, 1, 'Gardien')];
    S.tireur = P_[0]; S.gardien = P_[1];
    S.etape = 'viser'; S.tE = 0; S.tir = null; S.zone = null; S.plongeon = null; S.filet = -1; S.ia = { t: 1.5, zoneT: 1 };
    if (D) Object.assign(S.b, { x: 0, y: 0, z: D.ballon.r, vx: 0, vy: 0, vz: 0, rot: 0 });
  }
  function vitrineAnim(dt) {
    S.tE += dt;
    if (S.etape === 'viser') {
      if (!S.b.z) Object.assign(S.b, { x: 0, y: 0, z: D.ballon.r });
      S.ia.t -= dt;
      if (S.ia.t <= 0) {
        const x = pick([-1, 1]) * rnd(.3, .9), z = rnd(.1, .8), p = rnd(.4, .8);
        const err = .06 + p * p * .28;
        S.tir = { x: x * D.lb / 2 + rnd(-1, 1) * err, z: Math.max(D.ballon.r, z * D.hb), p, c: rnd(-.5, .5), duree: .95 - .5 * p };
        S.zone = { col: pick([-1, 0, 1]), row: Math.random() < .4 ? 1 : 0 };
        S.etape = 'elan'; S.tE = 0;
      }
    } else if (S.etape === 'elan' || S.etape === 'vol' || S.etape === 'issue') {
      const avant = S.etape;    // la même chose qu'en partie, sans son ni score
      if (avant === 'elan' && S.tE + dt >= T_ELAN + T_FRAPPE * CONTACT) { S.plongeon = { zone: S.zone, t: 0 }; S.etape = 'vol'; S.tE = 0; }
      else if (avant === 'vol') {
        const t = S.tir, u = Math.min(1, S.tE / t.duree), b = S.b;
        b.x = t.x * u + Math.sin(Math.PI * u) * t.c * .9; b.y = (D.ligne) * u;
        b.z = D.ballon.r + (t.z - D.ballon.r) * u + Math.sin(Math.PI * u) * (.15 + (1 - t.p) * .7) * (t.z > .3 ? 1 : .4);
        b.rot += dt * 14; S.plongeon.t += dt;
        if (u >= 1) {
          const ok = Math.abs(t.x) < D.lb / 2 - .05 && t.z < D.hb - .05 && !arrete(t.x, t.z, S.zone);
          S.issue = ok ? 'but' : 'arret';
          if (ok) { b.vy = 3.5; b.vx = 0; b.vz = 0; } else { b.vy = -3; b.vx = rnd(-2, 2); b.vz = 2.4; }
          S.etape = 'issue'; S.tE = 0;
        }
      } else if (avant === 'issue') {
        const b = S.b; S.plongeon.t += dt;
        b.vz -= 9.8 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.z < D.ballon.r) { b.z = D.ballon.r; b.vz = Math.abs(b.vz) * .45; b.vx *= .8; b.vy *= .8; }
        if (S.issue === 'but' && b.y > D.ligne + D.prof - D.ballon.r) { if (S.filet < 0) S.filet = 0; b.y = D.ligne + D.prof - D.ballon.r; b.vy = -.3; }
        if (S.filet >= 0) S.filet += dt;
        b.rot += dt * Math.hypot(b.vx, b.vy) * 3;
        if (S.tE > 2.4) vitrine();
      }
    }
  }

  // ----- boutons télé -----
  $('#pn-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#pn-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#pn-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle();
  });
  seg('tirs', (v) => { S.tirs = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  // à la souris (sans téléphone) : on vise avec la souris, on clique pour tirer ; si l'on garde, flèches + espace
  cv.addEventListener('pointermove', (e) => {
    if (!actif || !D || S.phase !== 'jeu' || !S.tireur || !S.tireur.j || !S.tireur.j.souris) return;
    const p0 = proj(-D.lb / 2, D.ligne, 0), p1 = proj(D.lb / 2, D.ligne, D.hb);
    S.vise = { x: borne(((e.clientX - p0.x) / (p1.x - p0.x)) * 2 - 1, -1.5, 1.5), z: borne((p0.y - e.clientY) / (p0.y - p1.y), 0, 1.5) };
  });
  cv.addEventListener('pointerdown', (e) => {
    if (!actif || S.phase !== 'jeu' || !S.tireur || !S.tireur.j || !S.tireur.j.souris || !S.vise) return;
    tirer(S.tireur, S.vise.x, S.vise.z, .6, 0); S.vise = null;
  });
  addEventListener('keydown', (e) => {
    if (!actif || S.phase !== 'jeu' || !S.gardien || !S.gardien.j || !S.gardien.j.souris) return;
    const z = S.zone || { col: 0, row: 0 };
    if (e.code === 'ArrowLeft') S.zone = { col: -1, row: z.row };
    if (e.code === 'ArrowRight') S.zone = { col: 1, row: z.row };
    if (e.code === 'ArrowUp') S.zone = { col: z.col, row: 1 };
    if (e.code === 'ArrowDown') S.zone = { col: z.col, row: 0 };
  });

  return {
    id: 'penalty',
    debug: { S, IMG, proj, get P() { return P_; }, tirer },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      majOrdisDefaut(); vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.tireur = S.gardien = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'tir' && P) tirer(P, d.x, d.z, d.p, d.c);
      else if (d.t === 'vise' && P && P === S.tireur) S.vise = { x: borne(+d.x || 0, -1.6, 1.6), z: borne(+d.z || 0, 0, 1.7) };
      else if (d.t === 'garde' && P && P === S.gardien && (S.etape === 'viser' || S.etape === 'placer' || S.etape === 'elan')) {
        S.zone = { col: borne(Math.round(+d.col || 0), -1, 1), row: d.row ? 1 : 0 }; hote.envoyer(j, ecran(j));
      }
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
