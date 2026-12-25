// COURSE DE GARÇONS DE CAFÉ : la terrasse d'un café de village vue de haut (rendue dans Blender). Chacun
// est un serveur, plateau levé. On prend une commande au comptoir (on s'y arrête un instant), puis on
// la porte à la bonne table sans rien renverser : les verres glissent sur le plateau quand on démarre,
// qu'on freine, qu'on tourne sec ou qu'on se cogne (tables, autres serveurs, le chien qui traverse,
// les pigeons qui s'envolent sous le nez). Un verre qui passe le bord tombe et se casse.
// Chaque verre servi rapporte un pourboire, la commande complète un bonus, la livraison rapide aussi.
// Le téléphone montre le plateau vu de dessus et sert de joystick (ou on penche le téléphone).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond
const angleDe = (dx, dy) => Math.atan2(-dx, dy);

const PERSO = { jeu: 'cafe' };
const VMAX = 2.9, ACC = 4.2, R = .42;
// les verres sur le plateau : inertie, frottement (au repos, puis en glissant), bord du plateau
const K_INERTIE = .3, MU_S = 1.5, MU_K = 1.6, R_PLATEAU = .3, R_CHUTE = .262, R_VERRE = .05;
const PRIX = 2, BONUS_COMPLET = 3, BONUS_VITE = 2, T_VITE = 14;     // les pourboires, en euros
const BOISSONS = ['cafe', 'chocolat', 'menthe', 'grenadine', 'orange', 'citron'];
const NOM_BOISSON = { cafe: 'café', chocolat: 'chocolat chaud', menthe: "menthe à l'eau", grenadine: 'grenadine', orange: "jus d'orange", citron: 'citronnade' };
const TEINTE = { cafe: '#6a3a1e', chocolat: '#5a2e16', menthe: '#2fcf6a', grenadine: '#e8243a', orange: '#ff9a1a', citron: '#f2e68a' };
// où l'on pose les verres sur le plateau (mètres, x vers la droite, y vers le fond)
const POSES = { 1: [[0, 0]], 2: [[-.085, 0], [.085, 0]], 3: [[-.09, -.05], [.09, -.05], [0, .09]], 4: [[-.085, -.085], [.085, -.085], [-.085, .085], [.085, .085]] };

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
  casse: () => { sonBruit(4200, 1.2, .35, .25); sonBruit(2600, 2, .25, .4, 'bandpass', .04); [3100, 4400, 3700].forEach((f, i) => sonOsc(f, f * .9, .05, .12, 'sine', .03 + i * .05)); },
  tinte: (v = 1) => sonOsc(2400 + Math.random() * 600, 2300, .05 * v, .12, 'sine'),
  charge: () => { sonOsc(2200, 2200, .08, .5, 'sine'); sonOsc(3300, 3300, .03, .4, 'sine'); },
  servi: () => { [784, 988, 1175].forEach((f, i) => sonOsc(f, f, .1, .16, 'triangle', i * .07)); },
  caisse: () => { sonOsc(1568, 1568, .08, .12, 'square'); sonOsc(2093, 2093, .08, .3, 'square', .1); },
  rate: () => { sonOsc(330, 160, .12, .5, 'triangle'); },
  ouaf: () => { sonOsc(320, 180, .2, .12, 'sawtooth'); sonOsc(300, 170, .18, .12, 'sawtooth', .2); },
  pigeons: () => { for (let i = 0; i < 6; i++) sonBruit(900, .7, .12, .06, 'bandpass', i * .045); },
  choc: (v = 1) => { sonBruit(400, 1.2, .3 * v, .18); },
  annonce: () => { [523, 659, 784].forEach((f, i) => sonOsc(f, f, .1, .3, 'triangle', i * .12)); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('cafe', SONS, { tinte: (v = 1) => ({ vol: borne(v, .3, 1) }), choc: (v = 1) => ({ vol: borne(v, .3, 1) }), tic: () => ({ vol: .6 }) });

export function creerCafe(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#9a7a58 center/cover no-repeat';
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
  const proj = (x, y, z) => ({ x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - D.v0) * D.ppu) * ech, k: D.ppu * ech });

  const IMG = { pret: false, erreur: '', obj: {}, obs: [], info: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('cafe/donnees.json?v=1').then((r) => r.json()), fetch('cafe/objets.json?v=1').then((r) => r.json())])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        fond.style.backgroundImage = 'url(cafe/fond.jpg?v=1)';
        return Promise.all([image('cafe/fond.jpg?v=1'),
          ...Object.keys(o).map((n) => image(`cafe/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; })),
          ...d.obstacles.map((_, i) => image(`cafe/obstacle_${i}.webp?v=1`).then((im) => { IMG.obs[i] = im; }))]);
      }).then(() => { IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images de la terrasse introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', etape: '', tE: 0, t: 0, duree: 120, reste: 120, texte: null, bulles: [], annonce10: false, tTic: 0,
    pigeons: [], chien: null, tChien: 12, chutes: [], eclats: [], flaques: [] };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#gc-salle'), aideClavier = $('#gc-souris');
  const touches = new Set();
  const DEPARTS = [[-1.2, 8.8], [1.2, 8.8], [-3.2, 8.6], [3.2, 8.6]];

  function nouveauP(j, i) {
    const [x, y] = DEPARTS[i % 4];
    return { j, slot: j.slot, nom: j.nom, x, y, vx: 0, vy: 0, a: Math.PI, jx: 0, jy: 0, fr: 0, anim: '', tA: 0, hx: 0, hy: 0, dvx: 0, dvy: 0,
      verres: [], table: 0, tCharge: 0, tCmd: 0, nCmd: 0, pts: 0, tEnv: 0, secousse: 0,
      st: { servis: 0, casses: 0, completes: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') vitrine();
    else if (S.phase === 'jeu' && !pDe(j) && P_.length < 4 && !P_.some((P) => P.slot === j.slot)) P_.push(nouveauP(j, P_.length));
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P && S.phase === 'jeu') { P.parti = true; P.jx = P.jy = 0; if (!P_.some((Q) => !Q.parti)) { terminer(); return; } }
    else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#gc-go').disabled = !n;
    $('#gc-format').textContent = !n ? 'En attente des joueurs…' : `${n} joueur${n > 1 ? 's' : ''} · ${S.duree === 90 ? '1 min 30' : S.duree === 120 ? '2 min' : '3 min'}`;
  }
  const classement = () => [...P_].sort((a, b) => b.pts - a.pts || b.st.servis - a.st.servis);
  function ecran(j) {
    const P = pDe(j), cl = classement();
    return {
      t: 'ecran', jeu: 'cafe', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      pts: P ? P.pts : 0, rang: P ? cl.indexOf(P) + 1 : 0, reste: Math.ceil(S.reste),
      couleur: COULEURS[(P ? P.slot : j.slot) % 4], table: P ? P.table : 0,
      commande: P ? P.verres.map((v) => v.s) : [],
      classement: cl.map((Q) => ({ nom: Q.nom, slot: Q.slot, pts: Q.pts })),
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'gce', ev, ...x }); };
  // le plateau en direct (10 fois par seconde) : où sont les verres
  function envoyerPlateau(P) {
    if (!P.j || !P.j.actif || P.j.souris) return;
    hote.envoyer(P.j, { t: 'gc', v: P.verres.map((v) => [+v.u.toFixed(3), +v.v.toFixed(3), BOISSONS.indexOf(v.s)]), table: P.table });
  }

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length || !D) return;
    hote.cacherFin(); confettis.length = 0;
    const pris = new Set();
    P_ = joueurs.filter((j) => !pris.has(j.slot) && pris.add(j.slot)).slice(0, 4).map(nouveauP);
    S.phase = 'jeu'; S.bulles = []; S.reste = S.duree; S.annonce10 = false; S.chutes = []; S.eclats = []; S.flaques = [];
    S.chien = null; S.tChien = rnd(10, 16); poserPigeons();
    etape('pret');
    S.texte = { txt: 'EN SERVICE !', c: '#ffd21a', t: 0 };
    SONS.annonce();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function libre(x, y, r) {
    const s = D.sol;
    if (x < s.x0 + r || x > s.x1 - r || y < s.y0 + r || y > s.y1 - r - .3) return false;
    for (const o of [...D.obstacles, ...(D.murs || [])]) {
      if (o.rect) { const [x0, x1, y0, y1] = o.rect; if (x > x0 - r && x < x1 + r && y > y0 - r && y < y1 + r) return false; }
      else { const [cx, cy, rr] = o.rond; if (Math.hypot(x - cx, y - cy) < rr + r) return false; }
    }
    return true;
  }
  const auComptoir = (P) => Math.abs(P.x - D.prise[0]) < 2.3 && P.y > D.prise[1] - .75;
  const tableDe = (n) => D.tables.find((t) => t.num === n);
  const presDeLaTable = (P, t) => Math.hypot(P.x - t.x, P.y - (t.y + .1)) < .72 + R + .38;

  function charger_(P) {
    const n = Math.min(4, 2 + Math.floor(P.nCmd / 2));
    const prises = new Set(P_.filter((Q) => Q !== P && Q.table).map((Q) => Q.table));
    const choix = D.tables.filter((t) => !prises.has(t.num) && t.num !== P.derniere);
    const t = pick(choix.length ? choix : D.tables);
    P.table = t.num; P.tCmd = 0; P.nCmd++;
    P.verres = POSES[n].map(([u, v]) => ({ s: pick(BOISSONS), u: u + rnd(-.008, .008), v: v + rnd(-.008, .008), wu: 0, wv: 0 }));
    SONS.charge();
    S.bulles.push({ x: P.x, y: P.y, txt: `TABLE ${t.num} !`, c: COULEURS[P.slot], t: 0 });
    signal(P, 'charge', { table: t.num, commande: P.verres.map((v) => v.s) });
    envoyerPlateau(P); majManettes();
  }
  function servir(P) {
    const n = P.verres.length, complet = n === P.nOrig, vite = P.tCmd < T_VITE;
    const gain = n * PRIX + (complet ? BONUS_COMPLET : 0) + (vite ? BONUS_VITE : 0);
    P.pts += gain; P.st.servis += n; if (complet) P.st.completes++;
    P.derniere = P.table; P.table = 0; P.verres = [];
    SONS.servi(); SONS.caisse();
    S.bulles.push({ x: P.x, y: P.y, txt: `+${gain} €${complet ? ' · PARFAIT !' : ''}`, c: '#ffd21a', t: 0 });
    signal(P, 'servi', { gain, complet, vite });
    envoyerPlateau(P); majManettes();
  }
  function rater(P) {
    S.bulles.push({ x: P.x, y: P.y, txt: 'PLATEAU VIDE…', c: '#ff8a7a', t: .2 });
    SONS.rate(); signal(P, 'rate', {});
    P.derniere = P.table; P.table = 0; envoyerPlateau(P); majManettes();
  }
  // un verre passe le bord : il tombe, se casse, laisse une flaque
  function tomber(P, v) {
    P.verres.splice(P.verres.indexOf(v), 1); P.st.casses++;
    const m = Math.hypot(v.u, v.v) || 1;
    S.chutes.push({ s: v.s, x: P.x + P.hx + v.u, y: P.y + P.hy + v.v, z: 1.05, vx: v.u / m * .9 + P.vx * .6, vy: v.v / m * .9 + P.vy * .6, vz: .6, rot: 0, vr: (v.u >= 0 ? 1 : -1) * rnd(6, 10), P });
    signal(P, 'tombe', {});
    if (!P.verres.length) rater(P); else envoyerPlateau(P);
  }
  function fracas(c) {
    SONS.casse();
    S.flaques.push({ x: c.x, y: c.y, r: rnd(.16, .24), c: TEINTE[c.s], t: 0 });
    for (let i = 0; i < 14; i++) { const a = rnd(0, TAU), v = rnd(.6, 2.2); S.eclats.push({ x: c.x, y: c.y, z: .02, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(.6, 2), t: 0, r: rnd(0, TAU), s: rnd(.012, .028) }); }
    S.bulles.push({ x: c.x, y: c.y, txt: 'CRAC !', c: '#fff', t: 0 });
  }
  // une secousse : les verres prennent un coup (choc, chien, pigeons)
  function secouer(P, ix, iy, force) {
    for (const v of P.verres) { const a = rnd(0, TAU), k = rnd(.5, 1) * force; v.wu += ix * force + Math.cos(a) * k; v.wv += iy * force + Math.sin(a) * k; }
    if (P.verres.length) SONS.tinte(Math.min(1, force * 2));
    P.secousse = .35;
  }

  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = classement(), champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : ''; P.tA = 0; P.vx = P.vy = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#e8433a', ...COULEURS]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'FIN DU SERVICE !', c: '#ffd21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.st.servis} boisson${P.st.servis > 1 ? 's' : ''} servie${P.st.servis > 1 ? 's' : ''} · ${P.st.casses} verre${P.st.casses > 1 ? 's' : ''} cassé${P.st.casses > 1 ? 's' : ''}`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Meilleur serveur : ${P.pts} € de pourboires !` : `${P.pts} € de pourboires · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} €`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- les pigeons et le chien -----
  function placeLibre(loin = []) {
    for (let k = 0; k < 80; k++) {
      const x = rnd(D.sol.x0 + .6, D.sol.x1 - .6), y = rnd(D.sol.y0 + .5, D.sol.y1 - 1.2);
      if (libre(x, y, .35) && loin.every(([a, b]) => Math.hypot(a - x, b - y) > 2.2)) return [x, y];
    }
    return [0, 4];
  }
  function poserPigeons() {
    S.pigeons = [];
    for (let i = 0; i < 4; i++) { const [x, y] = placeLibre(P_.map((P) => [P.x, P.y])); S.pigeons.push({ x, y, a: rnd(0, TAU), t: rnd(0, 3), pause: rnd(0, 2), vol: null }); }
  }
  function pigeons(dt) {
    for (const q of S.pigeons) {
      q.t += dt;
      if (q.vol) {
        const v = q.vol; v.t += dt; const u = Math.min(1, v.t / v.T);
        q.x = v.x0 + (v.x1 - v.x0) * u; q.y = v.y0 + (v.y1 - v.y0) * u; q.z = Math.sin(u * Math.PI) * v.h;
        if (u >= 1) { q.vol = null; q.z = 0; q.pause = rnd(.5, 1.5); }
        continue;
      }
      // un serveur approche : tout le monde s'envole ; s'il arrive en courant, ça lui fait peur
      const P = P_.find((Q) => Math.hypot(Q.x - q.x, Q.y - q.y) < .85);
      if (P) {
        const [x1, y1] = placeLibre(P_.map((Q) => [Q.x, Q.y]));
        q.vol = { t: 0, T: rnd(1.4, 2.1), x0: q.x, y0: q.y, x1, y1, h: rnd(1.4, 2.2) };
        const v = Math.hypot(P.vx, P.vy);
        if (!S.tPig || S.t - S.tPig > .6) { SONS.pigeons(); S.tPig = S.t; }
        if (v > 1.6 && S.etape === 'jeu' && Math.hypot(P.x - q.x, P.y - q.y) < .7) {
          secouer(P, 0, 0, .25 + (v - 1.6) * .2);
          S.bulles.push({ x: P.x, y: P.y, txt: 'FRRRT !', c: '#cfd8e6', t: 0 });
          signal(P, 'pigeon', {});
        }
        continue;
      }
      if (q.pause > 0) { q.pause -= dt; continue; }
      const [dx, dy] = dirDe(q.a), nx = q.x + dx * .45 * dt, ny = q.y + dy * .45 * dt;
      if (libre(nx, ny, .3)) { q.x = nx; q.y = ny; } else q.a += Math.PI * rnd(.5, 1.5);
      q.a += rnd(-1.5, 1.5) * dt;
      if (Math.random() < dt * .4) q.pause = rnd(.6, 1.8);
    }
  }
  const VOIES = [3.45, 6.95];
  function chien(dt) {
    if (!S.chien) {
      S.tChien -= dt;
      if (S.tChien <= 0 && S.phase === 'jeu') {
        const sens = Math.random() < .5 ? 1 : -1;
        S.chien = { x: -sens * (D.sol.x1 + 1.6), y: pick(VOIES) + rnd(-.25, .25), sens, t: 0, abois: false };
        S.tChien = rnd(15, 22);
      }
      return;
    }
    const c = S.chien; c.t += dt; c.x += c.sens * 2.5 * dt;
    if (!c.abois && Math.abs(c.x) < D.sol.x1 + .5) { c.abois = true; SONS.ouaf(); }
    for (const P of P_) {
      if (P.chienT && S.t - P.chienT < 1) continue;
      if (Math.hypot(P.x - c.x, P.y - c.y) < .62) {
        P.chienT = S.t;
        P.vx += c.sens * 2.2; P.vy += (P.y > c.y ? 1 : -1) * 1.2;
        S.bulles.push({ x: P.x, y: P.y, txt: 'OUAF !', c: '#ffcf8a', t: 0 });
        SONS.ouaf(); signal(P, 'chien', {});
      }
    }
    if (Math.abs(c.x) > D.sol.x1 + 2) S.chien = null;
  }

  // ----- la physique des serveurs et des verres -----
  function collisions(P) {
    const s = D.sol, m = .1, v0x = P.vx, v0y = P.vy;
    if (P.x < s.x0 + R - m) { P.x = s.x0 + R - m; P.vx = Math.abs(P.vx) * .3; }
    if (P.x > s.x1 - R + m) { P.x = s.x1 - R + m; P.vx = -Math.abs(P.vx) * .3; }
    if (P.y < s.y0 + R - m) { P.y = s.y0 + R - m; P.vy = Math.abs(P.vy) * .3; }
    if (P.y > s.y1 - R - .3) { P.y = s.y1 - R - .3; P.vy = -Math.abs(P.vy) * .3; }
    for (const o of [...D.obstacles, ...(D.murs || [])]) {
      if (o.rect) {
        const [x0, x1, y0, y1] = o.rect;
        const cx = borne(P.x, x0, x1), cy = borne(P.y, y0, y1), dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy);
        if (d < R) {
          const nx = d ? dx / d : 0, ny = d ? dy / d : (P.y < (y0 + y1) / 2 ? -1 : 1);
          P.x = cx + nx * R; P.y = cy + ny * R;
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; }
        }
      } else {
        const [cx, cy, rr] = o.rond, dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy) || 1;
        if (d < rr + R) {
          const nx = dx / d, ny = dy / d; P.x = cx + nx * (rr + R); P.y = cy + ny * (rr + R);
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; }
        }
      }
    }
    const choc = Math.hypot(P.vx - v0x, P.vy - v0y);
    if (choc > .9) { SONS.choc(Math.min(1, choc / 4)); if (choc > 1.4 && S.etape === 'jeu') secouer(P, 0, 0, .14 * choc); }
  }
  function verres(P, ax, ay, dt) {
    const v = Math.hypot(P.vx, P.vy);
    // l'inertie (on démarre : les verres partent en arrière), et un petit tremblement quand on court
    const tr = .9 * Math.pow(v / VMAX, 3);
    const fx = -ax * K_INERTIE + rnd(-tr, tr), fy = -ay * K_INERTIE + rnd(-tr, tr);
    const f = Math.hypot(fx, fy);
    for (const q of P.verres) {
      const w = Math.hypot(q.wu, q.wv);
      if (w < .015) {
        if (f > MU_S) { q.wu += (fx - fx / f * MU_K) * dt; q.wv += (fy - fy / f * MU_K) * dt; } else { q.wu = q.wv = 0; }
      } else {
        const nu = q.wu + (fx - q.wu / w * MU_K) * dt, nv = q.wv + (fy - q.wv / w * MU_K) * dt;
        if (nu * q.wu + nv * q.wv < 0 && f < MU_S) { q.wu = q.wv = 0; } else { q.wu = nu; q.wv = nv; }
      }
      q.u += q.wu * dt; q.v += q.wv * dt;
    }
    // deux verres qui se touchent se poussent (et tintent)
    for (let i = 0; i < P.verres.length; i++) for (let k = i + 1; k < P.verres.length; k++) {
      const A = P.verres[i], B = P.verres[k], dx = B.u - A.u, dy = B.v - A.v, d = Math.hypot(dx, dy);
      if (d >= 2 * R_VERRE || !d) continue;
      const nx = dx / d, ny = dy / d, p = (2 * R_VERRE - d) / 2;
      A.u -= nx * p; A.v -= ny * p; B.u += nx * p; B.v += ny * p;
      const rel = (A.wu - B.wu) * nx + (A.wv - B.wv) * ny;
      if (rel > 0) { A.wu -= rel * nx; A.wv -= rel * ny; B.wu += rel * nx; B.wv += rel * ny; if (rel > .25) SONS.tinte(rel); }
    }
    for (const q of [...P.verres]) if (Math.hypot(q.u, q.v) > R_CHUTE) tomber(P, q);
  }
  function physique(dt) {
    for (const P of P_) {
      P.secousse = Math.max(0, P.secousse - dt);
      const libre_ = S.etape === 'jeu' && !P.parti && S.phase === 'jeu';
      const m = Math.hypot(P.jx, P.jy), jx = m > 1 ? P.jx / m : P.jx, jy = m > 1 ? P.jy / m : P.jy;
      const vx0 = P.vx, vy0 = P.vy;
      const tx = libre_ ? jx * VMAX : 0, ty = libre_ ? jy * VMAX : 0;
      const k = 1 - Math.exp(-(libre_ && m > .1 ? ACC : 4) * dt);
      P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
      P.x += P.vx * dt; P.y += P.vy * dt;
      collisions(P);
      P.dvx = P.vx - vx0; P.dvy = P.vy - vy0;
      const v = Math.hypot(P.vx, P.vy);
      if (v > .25) {
        const cible = angleDe(P.vx, P.vy);
        const da = ((cible - P.a + Math.PI) % TAU + TAU) % TAU - Math.PI;
        P.a += da * (1 - Math.exp(-8 * dt));
      }
      P.fr += dt * v * 3.4;
    }
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const A = P_[i], B = P_[k];
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d >= 2 * R || !d) continue;
      const nx = dx / d, ny = dy / d, pousse = (2 * R - d) / 2;
      A.x -= nx * pousse; A.y -= ny * pousse; B.x += nx * pousse; B.y += ny * pousse;
      const va = A.vx * nx + A.vy * ny, vb = B.vx * nx + B.vy * ny, rel = va - vb;
      if (rel <= 0) continue;
      const ia = -rel * .9 - .5, ib = rel * .9 + .5;
      A.vx += ia * nx; A.vy += ia * ny; B.vx += ib * nx; B.vy += ib * ny;
      A.dvx = (A.dvx || 0) + ia * nx; A.dvy = (A.dvy || 0) + ia * ny; B.dvx = (B.dvx || 0) + ib * nx; B.dvy = (B.dvy || 0) + ib * ny;
      SONS.choc(Math.min(1, rel / 4));
      if (rel > 1.5 && S.etape === 'jeu') { S.bulles.push({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, txt: 'OUPS !', c: '#fff', t: 0 }); secouer(A, 0, 0, .12 * rel); secouer(B, 0, 0, .12 * rel); }
    }
    if (S.phase === 'jeu') for (const P of P_) if (P.verres.length && dt > 0) verres(P, P.dvx / dt, P.dvy / dt, dt);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const souris = P_.find((P) => P.j && P.j.souris);
    if (souris) {
      souris.jx = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0);
      souris.jy = (touches.has('ArrowUp') ? 1 : 0) - (touches.has('ArrowDown') ? 1 : 0);
      if (touches.has('ShiftLeft') || touches.has('ShiftRight')) { souris.jx *= .5; souris.jy *= .5; }
    }
    if (S.etape === 'pret' && S.tE > 2.2) { etape('jeu'); S.texte = { txt: 'AU COMPTOIR !', c: '#ffd21a', t: 0 }; SON.boum && SON.boum(); }
    if (S.etape === 'jeu') {
      S.reste -= dt;
      if (S.reste < 10 && !S.annonce10) { S.annonce10 = true; SONS.annonce(); S.texte = { txt: 'PLUS QUE 10 s !', c: '#ff6a4a', t: 0, petit: true }; }
      if (S.reste < 5) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (S.reste <= 0) { S.reste = 0; terminer(); return; }
    }
    physique(dt);
    if (S.etape === 'jeu') {
      for (const P of P_) {
        if (P.parti) continue;
        P.tCmd += dt;
        const v = Math.hypot(P.vx, P.vy);
        if (!P.table && auComptoir(P)) {
          P.tCharge = v < 1.3 ? P.tCharge + dt : Math.max(0, P.tCharge - dt);
          if (P.tCharge > .55) { P.tCharge = 0; charger_(P); P.nOrig = P.verres.length; }
        } else P.tCharge = 0;
        if (P.table && P.verres.length && presDeLaTable(P, tableDe(P.table))) servir(P);
        P.tEnv -= dt; if (P.tEnv <= 0) { P.tEnv = .1; if (P.verres.length || P.envoyeVide !== true) { envoyerPlateau(P); P.envoyeVide = !P.verres.length; } }
      }
    }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = .8; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const P of P_) { P.tA += dt; const [dx, dy] = dirDe(P.a); P.hx = dy * .42 + dx * .12; P.hy = -dx * .42 + dy * .12; }
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.8);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 2) S.texte = null; }
    if (D) { pigeons(dt); chien(dt); }
    for (const c of S.chutes) { c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.vz -= 9.8 * dt; c.rot += c.vr * dt; }
    for (let i = S.chutes.length - 1; i >= 0; i--) if (S.chutes[i].z <= 0) { fracas(S.chutes[i]); S.chutes.splice(i, 1); }
    for (const e of S.eclats) { e.t += dt; if (e.z > 0) { e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.vz -= 9.8 * dt; e.r += dt * 9; } else e.z = 0; }
    S.eclats = S.eclats.filter((e) => e.t < 5);
    for (const f of S.flaques) f.t += dt;
    S.flaques = S.flaques.filter((f) => f.t < 14);
  }

  // ----- dessin -----
  function objet(nom, x, y, z, k = 1, alpha = 1, miroir = false) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha;
    if (miroir) { g.save(); g.translate(p.x, p.y); g.scale(-1, 1); g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s); g.restore(); }
    else g.drawImage(im, p.x - inf.ax * s, p.y - inf.ay * s, im.width * s, im.height * s);
    g.globalAlpha = 1;
  }
  // un sprite posé à un point de l'écran (et non du sol) : le plateau dans la main, les verres dessus
  function sprite(nom, x, y, k = 1, rot = 0) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const s = D.ppu * ech / inf.ppu * k;
    if (rot) { g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s); g.restore(); }
    else g.drawImage(im, x - inf.ax * s, y - inf.ay * s, im.width * s, im.height * s);
  }
  const dirK = (a) => ((Math.round((a - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1, a = (n) => (d.nb[n] ? n : null);
    const v = Math.hypot(P.vx, P.vy);
    let anim = a('plateau_attente') ? 'plateau_attente' : 'attente', fr = (S.t / 2.2 + P.slot / 4) % 1 * nb(anim);
    if (P.anim === 'joie' && a('joie')) { anim = 'joie'; fr = (S.t / .9) % 1 * nb('joie'); }
    else if (v > .3 && a('plateau_marche')) { anim = 'plateau_marche'; fr = P.fr % nb('plateau_marche'); }
    const dirs = d.dirs[anim] || 1, k = dirs >= 8 ? dirK(P.a) : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot);
    const o = proj(P.x, P.y, 0);
    // un rond de la couleur du joueur au sol
    g.save(); g.globalAlpha = P.parti ? .3 : .85; g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, o.k * .035);
    g.beginPath(); g.ellipse(o.x, o.y, o.k * R, o.k * R * S35, 0, 0, TAU); g.stroke();
    g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, o.k * .022); g.stroke(); g.restore();
    // le chargement au comptoir : un anneau qui se remplit
    if (P.tCharge > 0) {
      g.save(); g.strokeStyle = '#ffd21a'; g.lineWidth = Math.max(3, o.k * .05); g.lineCap = 'round';
      g.beginPath(); g.ellipse(o.x, o.y, o.k * R * 1.25, o.k * R * 1.25 * S35, 0, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, P.tCharge / .55)); g.stroke(); g.restore();
    }
    if (!pl) return;
    const d = pl.meta, nomImg = cadre(P, d), c = pl.c[nomImg];
    const k = D.ppu * ech * d.f / d.px_par_unite;
    // la main qui porte le plateau (mesurée sur le rendu) ; sinon au-dessus de l'épaule droite
    const m = d.main && d.main[nomImg];
    const main = m ? { x: o.x + (m[0] - d.ax) * k, y: o.y + (m[1] - d.ay) * k } : (() => { const q = proj(P.x + P.hx, P.y + P.hy, 1.05); return { x: q.x, y: q.y }; })();
    const tremble = P.secousse > 0 ? Math.sin(S.t * 70) * P.secousse * o.k * .03 : 0;
    // le plateau tenu à hauteur d'épaule, poussé vers l'extérieur du côté de la main : il ne cache pas le visage
    const cote = Math.abs(main.x - o.x) > o.k * .04 ? Math.sign(main.x - o.x) : (P.hx >= 0 ? 1 : -1);
    main.x += tremble + cote * o.k * .17; main.y -= o.k * .12;
    const plateau = () => {
      if (P.anim === 'joie') return;
      sprite('plateau', main.x, main.y - o.k * .03);
      const L = [...P.verres].sort((a, b) => b.v - a.v);
      for (const q of L) sprite('boisson_' + q.s, main.x + q.u * o.k, main.y - o.k * .03 - q.v * S35 * o.k);
    };
    const devant = P.hy < -.05;
    if (!devant) plateau();
    if (c) {
      const [sx, sy, sw, sh, ddx, ddy, pg] = c;
      g.globalAlpha = P.parti ? .35 : 1;
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, o.x + (ddx - d.ax) * k, o.y + (ddy - d.ay) * k, sw / pl.f * k, sh / pl.f * k);
      g.globalAlpha = 1;
    }
    if (devant) plateau();
  }
  function dessinerObstacle(i) {
    const o = D.obstacles[i], im = IMG.obs[i]; if (!im) return;
    const [x0, y0, x1, y1] = o.img;
    g.drawImage(im, ox + x0 * ech, oy + y0 * ech, (x1 - x0) * ech, (y1 - y0) * ech);
  }
  function dessinerPigeon(q) {
    if (q.vol) {
      const f = Math.floor(q.t * 14) % 2, droite = q.vol.x1 > q.vol.x0;
      const om = proj(q.x, q.y, 0); g.fillStyle = 'rgba(40,30,20,.18)'; g.beginPath(); g.ellipse(om.x, om.y, om.k * .12, om.k * .05, 0, 0, TAU); g.fill();
      objet(`pigeon_vol_${f}`, q.x, q.y, q.z, 1, 1, droite);
      return;
    }
    const k = dirK(q.a), f = q.pause > 0 ? (Math.floor(q.t * 3) % 2) : Math.floor(q.t * 6) % 2;
    objet(`pigeon_${k}_${f}`, q.x, q.y, 0);
  }
  function dessinerChien() {
    const c = S.chien; if (!c) return;
    objet(`chien_${c.sens > 0 ? 2 : 6}_${Math.floor(c.t * 9) % 4}`, c.x, c.y, 0);
  }
  function dessinerChute(c) {
    const om = proj(c.x, c.y, 0); g.fillStyle = 'rgba(40,30,20,.2)'; g.beginPath(); g.ellipse(om.x, om.y, om.k * .06, om.k * .025, 0, 0, TAU); g.fill();
    const p = proj(c.x, c.y, c.z); sprite('boisson_' + c.s, p.x, p.y, 1, c.rot);
  }
  function sol() {
    // les flaques des verres cassés, puis les éclats
    for (const f of S.flaques) {
      const p = proj(f.x, f.y, 0), r = f.r * Math.min(1, .3 + f.t * 3), a = Math.min(.7, (14 - f.t) / 4) * .75;
      g.globalAlpha = a; g.fillStyle = f.c; g.beginPath(); g.ellipse(p.x, p.y, p.k * r, p.k * r * S35 * .8, 0, 0, TAU); g.fill();
      g.globalAlpha = a * .5; g.fillStyle = '#fff'; g.beginPath(); g.ellipse(p.x - p.k * r * .3, p.y - p.k * r * .15 * S35, p.k * r * .3, p.k * r * .1, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    for (const e of S.eclats) {
      const p = proj(e.x, e.y, e.z), s = p.k * e.s, a = Math.min(1, (5 - e.t) * 1.5);
      g.save(); g.globalAlpha = a; g.translate(p.x, p.y); g.rotate(e.r);
      g.fillStyle = '#eef8ff'; g.strokeStyle = 'rgba(80,110,140,.7)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-s, s * .5); g.lineTo(s * .2, -s); g.lineTo(s, s * .7); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
    // la table à servir : un anneau de la couleur du serveur
    for (const P of P_) {
      if (!P.table || S.phase !== 'jeu') continue;
      const t = tableDe(P.table), p = proj(t.x, t.y + .1, 0), r = .95 + Math.sin(S.t * 5) * .05;
      g.save(); g.globalAlpha = .9; g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(4, p.k * .06); g.setLineDash([p.k * .18, p.k * .1]);
      g.lineDashOffset = -S.t * p.k * .4;
      g.beginPath(); g.ellipse(p.x, p.y, p.k * r, p.k * r * S35, 0, 0, TAU); g.stroke(); g.restore();
    }
    // le comptoir : une zone qui brille quand quelqu'un a le plateau vide
    if (S.phase === 'jeu' && P_.some((P) => !P.table && !P.parti)) {
      const a = proj(-2.3, D.prise[1] + .55, 0), b = proj(2.3, D.prise[1] - .75, 0), pul = .25 + Math.sin(S.t * 4) * .1;
      g.save(); g.globalAlpha = pul; g.fillStyle = '#ffd21a'; g.beginPath(); g.roundRect(a.x, a.y, b.x - a.x, b.y - a.y, a.k * .2); g.fill(); g.restore();
    }
  }
  function etiquettes() {
    for (const P of P_) {
      const p = proj(P.x, P.y, 1.62);
      const fs = Math.max(12, Math.min(24, p.k * .17));
      const txt = S.phase === 'jeu' && P.table ? `${P.nom} → ${P.table}` : S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts} €`;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y - fs * .67);
      g.globalAlpha = 1;
    }
    // au-dessus de la table à servir : un fanion de la couleur du serveur
    for (const P of P_) {
      if (!P.table || S.phase !== 'jeu') continue;
      const t = tableDe(P.table), p = proj(t.x, t.y, 2.05 + Math.sin(S.t * 4 + P.slot) * .06), fs = Math.max(12, Math.min(22, p.k * .15));
      g.font = `${fs * 1.2}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const txt = P.nom.slice(0, 8), tw = g.measureText(txt).width + fs;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs, tw, fs * 1.8, fs * .5); g.fill();
      g.beginPath(); g.moveTo(p.x - fs * .4, p.y + fs * .78); g.lineTo(p.x + fs * .4, p.y + fs * .78); g.lineTo(p.x, p.y + fs * 1.4); g.closePath(); g.fill();
      g.fillStyle = '#fff'; g.fillText(txt, p.x, p.y - fs * .05);
    }
    if (S.phase === 'jeu' && P_.some((P) => !P.table && !P.parti)) {
      const p = proj(0, D.prise[1] - .2, 1.55), fs = Math.max(12, Math.min(22, p.k * .14));
      g.font = `${fs * 1.15}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = fs * .35; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText('COMMANDES ICI', p.x, p.y);
      g.fillStyle = '#ffd21a'; g.fillText('COMMANDES ICI', p.x, p.y);
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      if (b.t < 0) continue;
      const p = proj(b.x, b.y, 1.95), u = p.k * .14, a = Math.min(1, (1.8 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 1.8}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .55; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  // en haut : le temps et les pourboires de chacun
  function bandeau() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const m = Math.floor(Math.ceil(S.reste) / 60), s = Math.ceil(S.reste) % 60, txt = `${m}:${String(s).padStart(2, '0')}`;
    g.font = `${u * 4.4}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 5;
    g.fillStyle = S.reste < 10 && S.phase === 'jeu' ? 'rgba(200,30,30,.88)' : 'rgba(30,20,40,.78)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.5, tw, u * 6.6, u * 3.3); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.9);
    const n = P_.length, larg = u * 19, esp = u * 1.4;
    P_.forEach((P, i) => {
      const gauche = i < Math.ceil(n / 2), rang = gauche ? i : i - Math.ceil(n / 2);
      const x = gauche ? W / 2 - tw / 2 - esp - (rang + 1) * (larg + esp) + esp : W / 2 + tw / 2 + esp + rang * (larg + esp), y = u * 1.5, h = u * 6.6;
      g.globalAlpha = P.parti ? .45 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, larg, h, u * 1.6); g.fill();
      g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.roundRect(x + larg * .55, y + u * .7, larg * .4, h - u * 1.4, u * 1.1); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${u * 1.9}px Nunito, sans-serif`; g.textAlign = 'left'; g.fillText(P.nom.slice(0, 9), x + u * 1.2, y + h / 2);
      g.font = `${u * 3}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.fillText(`${P.pts} €`, x + larg * .75, y + h / 2 + u * .2);
      g.globalAlpha = 1;
    });
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#333'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Ouverture de la terrasse…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (2 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .45); g.scale(k, k);
      g.font = `${u * (t.petit ? 7 : 10)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0); g.restore();
    }
  }
  function effets(dt) {
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    sol();
    const L = [];
    D.obstacles.forEach((o, i) => L.push({ y: o.rect ? o.rect[2] : o.rond[1] - .2, f: () => dessinerObstacle(i) }));
    for (const q of S.pigeons) L.push({ y: q.vol ? q.y - 3 : q.y, f: () => dessinerPigeon(q) });
    if (S.chien) L.push({ y: S.chien.y, f: dessinerChien });
    for (const c of S.chutes) L.push({ y: c.y - .5, f: () => dessinerChute(c) });
    for (const P of P_) L.push({ y: P.y, f: () => dessinerP(P) });
    L.sort((a, b) => b.y - a.y).forEach((o) => o.f());
    etiquettes();
    bulles();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); if (IMG.pret) physique(dt); }
    scene();
    bandeau();
    titres();
    effets(dt);
  }
  // avant la partie : les serveurs devant le comptoir, plateau chargé pour donner envie
  function vitrine() {
    const pris = new Set();
    P_ = joueurs.filter((j) => !pris.has(j.slot) && pris.add(j.slot)).slice(0, 4).map(nouveauP);
    P_.forEach((P, i) => {
      P.x = (i - (P_.length - 1) / 2) * 1.7; P.y = 3.4; P.a = Math.PI;
      P.verres = POSES[2 + (i % 3)].map(([u, v], k) => ({ s: BOISSONS[(i * 2 + k) % BOISSONS.length], u, v, wu: 0, wv: 0 }));
    });
    if (D) { S.chutes = []; S.eclats = []; S.flaques = []; S.chien = null; poserPigeons(); }
  }

  // ----- boutons télé, clavier -----
  $('#gc-go').onclick = demarrer;
  document.querySelectorAll('#gc-salle [data-duree]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#gc-salle [data-duree]').forEach((x) => x.classList.toggle('on', x === b));
    S.duree = +b.dataset.duree; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'cafe',
    debug: { S, IMG, proj, get P() { return P_; }, charger_, servir, secouer, tableDe },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = [];
      charger().then(() => { if (S.phase === 'salle') vitrine(); });
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.chutes = []; S.eclats = []; S.flaques = []; S.chien = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (!P) return;
      if (d.t === 'joy') { P.jx = borne(+d.x || 0, -1, 1); P.jy = borne(+d.y || 0, -1, 1); }
    },
  };
}
