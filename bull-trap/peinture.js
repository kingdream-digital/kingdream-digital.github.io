// PEINTURE EN FOLIE : un grand atelier vu de haut (rendu dans Blender), le sol couvert d'une bâche
// blanche. Chacun pousse un grand rouleau gorgé de sa couleur avec le joystick du téléphone : là où il
// passe, la bâche prend sa couleur, même par-dessus la peinture des autres. Sur sa propre couleur on
// roule un peu plus vite, sur celle des autres un peu moins. Des pots bonus apparaissent : or (rouleau
// géant), arc-en-ciel (éclaboussure autour de soi), bleu (turbo). FONCER donne un coup d'accélérateur :
// un rouleau lancé qui percute un joueur l'étourdit et l'éclabousse de sa couleur. Quand le temps est
// écoulé, celui qui a couvert la plus grande part de la bâche gagne.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond
const angleDe = (dx, dy) => Math.atan2(-dx, dy);

const PERSO = { jeu: 'peinture' };
const VMAX = 3.3, ACC = 5, R = .46;
const DASH = 7.5, T_DASH = .35, RECHARGE = 2.2, CHOC = 3.2, T_SONNE = 1.1;
const AVANT = .3, ARRIERE = .3, PINCEAU = .64;   // le rouleau devant, le joueur derrière ; la peinture sous le manchon
const LARGE = .34;                                // demi-largeur de la trace
const PXM = 40, GRILLE = 10;                      // pixels de la toile et cases de comptage par mètre
const BONUS = { large: { nom: 'ROULEAU GÉANT', t: 6 }, bombe: { nom: 'SPLASH !', t: 0 }, turbo: { nom: 'TURBO', t: 5 } };
// les teintes de peinture : celles des joueurs, un peu plus vives sur la bâche
const PEINTURES = ['#f03a30', '#2a7cf0', '#ffb300', '#9a52f0'];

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
  splash: (v = 1) => { sonBruit(900, .8, .4 * v, .35); sonBruit(300, 1, .3 * v, .3, 'lowpass'); },
  bonus: () => { [659, 880, 1175].forEach((f, i) => sonOsc(f, f, .12, .18, 'triangle', i * .06)); },
  choc: (v = 1) => { sonBruit(500, 1.5, .4 * v, .2); sonOsc(260, 110, .14 * v, .25, 'square'); },
  fonce: () => { sonBruit(600, .7, .2, .3); sonOsc(180, 360, .08, .25, 'sawtooth'); },
  depasse: () => { [784, 1047].forEach((f, i) => sonOsc(f, f, .08, .14, 'sine', i * .07)); },
  annonce: () => { [523, 659, 784].forEach((f, i) => sonOsc(f, f, .1, .3, 'triangle', i * .12)); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('peinture', SONS, { splash: (v = 1) => ({ vol: borne(v, .3, 1) }), choc: (v = 1) => ({ vol: borne(v, .3, 1) }), tic: () => ({ vol: .6 }) });

export function creerPeinture(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#b8b2a8 center/cover no-repeat';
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
    chargement = Promise.all([fetch('peinture/donnees.json?v=1').then((r) => r.json()), fetch('peinture/objets.json?v=1').then((r) => r.json())])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        preparerToile();
        fond.style.backgroundImage = 'url(peinture/fond.jpg?v=1)';
        const noms = ['pot_large', 'pot_bombe', 'pot_turbo'];
        for (let c = 0; c < 4; c++) for (let k = 0; k < 8; k++) noms.push(`rouleau_${c}_${k}`);
        return Promise.all([image('peinture/fond.jpg?v=1'),
          ...noms.map((n) => image(`peinture/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; })),
          ...d.obstacles.map((_, i) => image(`peinture/obstacle_${i}.webp?v=1`).then((im) => { IMG.obs[i] = im; }))]);
      }).then(() => { IMG.pret = true; })
      .catch((e) => { IMG.erreur = "Images de l'atelier introuvables (" + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- la toile : ce qui est peint (image) et à qui appartient chaque case (comptage) -----
  const toile = document.createElement('canvas'), tg = toile.getContext('2d');
  let GW = 0, GH = 0, cases = null, total = 1;
  const compte = [0, 0, 0, 0];
  function preparerToile() {
    const s = D.sol;
    toile.width = Math.round((s.x1 - s.x0) * PXM); toile.height = Math.round((s.y1 - s.y0) * PXM);
    GW = Math.round((s.x1 - s.x0) * GRILLE); GH = Math.round((s.y1 - s.y0) * GRILLE);
    cases = new Int8Array(GW * GH);
    effacer();
  }
  function effacer() {
    if (!cases) return;
    tg.clearRect(0, 0, toile.width, toile.height);
    total = 0; compte.fill(0);
    const s = D.sol;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const x = s.x0 + (i + .5) / GRILLE, y = s.y0 + (j + .5) / GRILLE;
      const bloque = !libre(x, y, 0);
      cases[j * GW + i] = bloque ? -2 : -1;
      if (!bloque) total++;
    }
  }
  // peint un disque de rayon r (mètres) de la couleur du joueur c, et compte les cases gagnées
  function tache(c, x, y, r) {
    const s = D.sol;
    tg.fillStyle = PEINTURES[c];
    tg.beginPath(); tg.arc((x - s.x0) * PXM, (s.y1 - y) * PXM, r * PXM, 0, TAU); tg.fill();
    const i0 = Math.max(0, Math.floor((x - r - s.x0) * GRILLE)), i1 = Math.min(GW - 1, Math.floor((x + r - s.x0) * GRILLE));
    const j0 = Math.max(0, Math.floor((y - r - s.y0) * GRILLE)), j1 = Math.min(GH - 1, Math.floor((y + r - s.y0) * GRILLE));
    let gain = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const cx = s.x0 + (i + .5) / GRILLE, cy = s.y0 + (j + .5) / GRILLE;
      if ((cx - x) ** 2 + (cy - y) ** 2 > r * r) continue;
      const k = j * GW + i, v = cases[k];
      if (v === -2 || v === c) continue;
      if (v >= 0) compte[v]--;
      cases[k] = c; compte[c]++; gain++;
    }
    return gain;
  }
  // un trait de rouleau entre deux positions (pas de trous quand on va vite)
  function trait(c, x0, y0, x1, y1, r) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(d / (r * .35)));
    for (let i = 1; i <= n; i++) tache(c, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, r);
  }
  // une éclaboussure : une grosse flaque et des gouttes autour
  function eclabousser(c, x, y, r) {
    tache(c, x, y, r * .8);
    for (let i = 0; i < 9; i++) { const a = rnd(0, TAU), d = rnd(.55, 1.05) * r; tache(c, x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(.12, .28) * r); }
    for (let i = 0; i < 14; i++) { const a = rnd(0, TAU), d = rnd(1, 1.5) * r; tache(c, x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(.03, .07)); }
  }
  function sousLui(x, y) {
    const s = D.sol, i = Math.floor((x - s.x0) * GRILLE), j = Math.floor((y - s.y0) * GRILLE);
    if (i < 0 || j < 0 || i >= GW || j >= GH) return -1;
    return cases[j * GW + i];
  }
  const part = (c) => total ? compte[c] / total * 100 : 0;

  // ----- état -----
  const S = { phase: 'salle', etape: '', tE: 0, t: 0, duree: 90, reste: 90, pots: [], tPot: 0, texte: null, bulles: [], annonce10: false, tTic: 0, chef: -1 };
  const joueurs = [];
  let P_ = [];
  const confettis = [], gouttes = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#pt-salle'), aideClavier = $('#pt-souris');
  const touches = new Set();
  const DEPARTS = [[-5.3, 1.1, -.6], [5.3, 1.1, .6], [-5.3, 10.3, -2.5], [5.3, 10.3, 2.5]];

  function nouveauP(j, i) {
    const [x, y, a] = DEPARTS[i % 4];
    return { j, slot: j.slot, nom: j.nom, x, y, vx: 0, vy: 0, a, jx: 0, jy: 0, fr: 0, px: null, py: null,
      dash: 0, cd: 0, sonne: 0, large: 0, turbo: 0, anim: '', tA: 0, st: { bonus: 0, coups: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  const pinceau = (P) => { const [dx, dy] = dirDe(P.a); return [P.x + dx * PINCEAU, P.y + dy * PINCEAU]; };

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
    $('#pt-go').disabled = !n;
    $('#pt-format').textContent = !n ? 'En attente des joueurs…' : `${n} joueur${n > 1 ? 's' : ''} · ${S.duree === 60 ? '1 min' : S.duree === 90 ? '1 min 30' : '2 min'}`;
  }
  function classement() { return [...P_].sort((a, b) => compte[b.slot] - compte[a.slot]); }
  function ecran(j) {
    const P = pDe(j), cl = classement();
    return {
      t: 'ecran', jeu: 'peinture', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      part: P ? Math.round(part(P.slot)) : 0, rang: P ? cl.indexOf(P) + 1 : 0, reste: Math.ceil(S.reste),
      couleur: P ? PEINTURES[P.slot] : PEINTURES[j.slot % 4],
      classement: cl.map((Q) => ({ nom: Q.nom, slot: Q.slot, part: Math.round(part(Q.slot)) })),
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'pt', ev, ...x }); };

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length || !D) return;
    hote.cacherFin(); confettis.length = 0; gouttes.length = 0;
    const pris = new Set();
    P_ = joueurs.filter((j) => !pris.has(j.slot) && pris.add(j.slot)).slice(0, 4).map(nouveauP);
    effacer();
    S.phase = 'jeu'; S.pots = []; S.bulles = []; S.reste = S.duree; S.annonce10 = false; S.tPot = 4; S.chef = -1;
    etape('pret');
    S.texte = { txt: 'À VOS ROULEAUX !', c: '#ffd21a', t: 0 };
    SONS.annonce();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function libre(x, y, r) {
    const s = D.sol;
    if (x < s.x0 + r || x > s.x1 - r || y < s.y0 + r || y > s.y1 - r) return false;
    for (const o of D.obstacles) {
      if (o.rect) { const [x0, x1, y0, y1] = o.rect; if (x > x0 - r && x < x1 + r && y > y0 - r && y < y1 + r) return false; }
      else { const [cx, cy, rr] = o.rond; if (Math.hypot(x - cx, y - cy) < rr + r) return false; }
    }
    return true;
  }
  function poserPot() {
    for (let k = 0; k < 60; k++) {
      const x = rnd(D.sol.x0 + 1, D.sol.x1 - 1), y = rnd(D.sol.y0 + 1, D.sol.y1 - 1);
      if (!libre(x, y, .5) || P_.some((P) => Math.hypot(P.x - x, P.y - y) < 2) || S.pots.some((q) => Math.hypot(q.x - x, q.y - y) < 3)) continue;
      S.pots.push({ sorte: pick(['large', 'bombe', 'turbo', 'bombe']), x, y, t: 0 });
      return;
    }
  }
  function prendre(P, q) {
    S.pots.splice(S.pots.indexOf(q), 1);
    P.st.bonus++; SONS.bonus();
    const b = BONUS[q.sorte];
    if (q.sorte === 'large') P.large = b.t;
    else if (q.sorte === 'turbo') P.turbo = b.t;
    else { const [x, y] = pinceau(P); eclabousser(P.slot, (x + P.x) / 2, (y + P.y) / 2, 1.7); jets(P.slot, P.x, P.y, 40); SONS.splash(1); }
    S.bulles.push({ x: P.x, y: P.y, txt: b.nom, c: q.sorte === 'large' ? '#ffd21a' : q.sorte === 'turbo' ? '#39d0ff' : '#fff', t: 0 });
    signal(P, 'bonus', { sorte: q.sorte });
  }
  // des gouttes de peinture qui volent (décor seulement)
  function jets(c, x, y, n) {
    for (let i = 0; i < n; i++) { const a = rnd(0, TAU), v = rnd(1.5, 4.5); gouttes.push({ c, x, y, z: .4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(1.5, 4), r: rnd(.03, .07) }); }
  }
  function foncer(P) {
    if (S.phase !== 'jeu' || S.etape !== 'jeu' || P.cd > 0 || P.sonne > 0) return;
    let [dx, dy] = dirDe(P.a);
    const m = Math.hypot(P.jx, P.jy);
    if (m > .25) { dx = P.jx / m; dy = P.jy / m; P.a = angleDe(dx, dy); }
    P.vx = dx * DASH; P.vy = dy * DASH; P.dash = T_DASH; P.cd = RECHARGE;
    SONS.fonce(); signal(P, 'fonce', { cd: RECHARGE });
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = classement(), champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : ''; P.tA = 0; P.vx = P.vy = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', ...PEINTURES, PEINTURES[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'PINCEAUX EN BAS !', c: '#ffd21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const p = Math.round(part(P.slot)), det = `${P.st.bonus} pot${P.st.bonus > 1 ? 's' : ''} bonus · ${P.st.coups} coup${P.st.coups > 1 ? 's' : ''} de rouleau`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Le plus grand peintre : ${p} % de la bâche !` : `${p} % de la bâche · ${det}` });
        }
        return { j: P.j, valeur: compte[P.slot], affiche: `${p} %`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- la physique des rouleaux -----
  function collisions(P) {
    const s = D.sol, m = .1;
    if (P.x < s.x0 + R - m) { P.x = s.x0 + R - m; P.vx = Math.abs(P.vx) * .3; }
    if (P.x > s.x1 - R + m) { P.x = s.x1 - R + m; P.vx = -Math.abs(P.vx) * .3; }
    if (P.y < s.y0 + R - m) { P.y = s.y0 + R - m; P.vy = Math.abs(P.vy) * .3; }
    if (P.y > s.y1 - R - .3) { P.y = s.y1 - R - .3; P.vy = -Math.abs(P.vy) * .3; }
    for (const o of D.obstacles) {
      if (o.rect) {
        const [x0, x1, y0, y1] = o.rect;
        const cx = borne(P.x, x0, x1), cy = borne(P.y, y0, y1), dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy);
        if (d < R) {
          const nx = d ? dx / d : 0, ny = d ? dy / d : (P.y < (y0 + y1) / 2 ? -1 : 1);
          P.x = cx + nx * R; P.y = cy + ny * R;
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; if (vn < -3) SONS.choc(.4); }
        }
      } else {
        const [cx, cy, rr] = o.rond, dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy) || 1;
        if (d < rr + R) {
          const nx = dx / d, ny = dy / d; P.x = cx + nx * (rr + R); P.y = cy + ny * (rr + R);
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; }
        }
      }
    }
  }
  function physique(dt) {
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.dash = Math.max(0, P.dash - dt); P.sonne = Math.max(0, P.sonne - dt);
      P.large = Math.max(0, P.large - dt); P.turbo = Math.max(0, P.turbo - dt);
      if (P.anim === 'etourdi' && P.sonne <= 0) P.anim = '';
      const libre_ = S.etape === 'jeu' && P.sonne <= 0 && !P.parti;
      const m = Math.hypot(P.jx, P.jy), jx = m > 1 ? P.jx / m : P.jx, jy = m > 1 ? P.jy / m : P.jy;
      // sur sa couleur on file, sur celle des autres on colle un peu
      const sous = S.phase === 'jeu' ? sousLui(P.x, P.y) : -1;
      const vmax = VMAX * (P.turbo > 0 ? 1.45 : 1) * (sous === P.slot ? 1.12 : sous >= 0 ? .88 : 1);
      if (P.dash <= 0) {
        const tx = libre_ ? jx * vmax : 0, ty = libre_ ? jy * vmax : 0;
        const k = 1 - Math.exp(-(libre_ && m > .1 ? ACC : 3.2) * dt);
        P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
      }
      P.x += P.vx * dt; P.y += P.vy * dt;
      const v = Math.hypot(P.vx, P.vy);
      if (v > .25 && P.sonne <= 0) {
        const cible = angleDe(P.vx, P.vy);
        let da = ((cible - P.a + Math.PI) % TAU + TAU) % TAU - Math.PI;
        P.a += da * (1 - Math.exp(-9 * dt));
      }
      P.fr += dt * v * 3.2;
      collisions(P);
    }
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const A = P_[i], B = P_[k];
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d >= 2 * R || !d) continue;
      const nx = dx / d, ny = dy / d, pousse = (2 * R - d) / 2;
      A.x -= nx * pousse; A.y -= ny * pousse; B.x += nx * pousse; B.y += ny * pousse;
      const va = A.vx * nx + A.vy * ny, vb = B.vx * nx + B.vy * ny, rel = va - vb;
      if (rel <= 0) continue;
      A.vx -= rel * nx; A.vy -= rel * ny; B.vx += rel * nx; B.vy += rel * ny;
      A.vx -= nx * .8; A.vy -= ny * .8; B.vx += nx * .8; B.vy += ny * .8;
      SONS.choc(Math.min(1, rel / 6));
      if (rel > CHOC && S.etape === 'jeu') {
        // celui qui fonçait étourdit l'autre et l'éclabousse de sa couleur
        const ca = va > -vb ? A : B, vi = ca === A ? B : A;
        if (vi.sonne <= 0) {
          vi.sonne = T_SONNE; vi.anim = 'etourdi'; vi.tA = 0; ca.st.coups++;
          eclabousser(ca.slot, vi.x, vi.y, 1.0); jets(ca.slot, vi.x, vi.y, 24); SONS.splash(.8);
          S.bulles.push({ x: vi.x, y: vi.y, txt: 'SPLATCH !', c: PEINTURES[ca.slot], t: 0 });
          signal(vi, 'choc', {}); signal(ca, 'touche', {});
        }
      }
    }
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const souris = P_.find((P) => P.j && P.j.souris);
    if (souris) {
      souris.jx = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0);
      souris.jy = (touches.has('ArrowUp') ? 1 : 0) - (touches.has('ArrowDown') ? 1 : 0);
    }
    if (S.etape === 'pret' && S.tE > 2.2) { etape('jeu'); S.texte = { txt: 'PEIGNEZ !', c: '#ffd21a', t: 0 }; SON.boum && SON.boum(); }
    if (S.etape === 'jeu') {
      S.reste -= dt;
      if (S.reste < 10 && !S.annonce10) { S.annonce10 = true; SONS.annonce(); S.texte = { txt: 'PLUS QUE 10 s !', c: '#ff6a4a', t: 0, petit: true }; }
      if (S.reste < 5) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (S.reste <= 0) { S.reste = 0; terminer(); return; }
      S.tPot -= dt;
      if (S.tPot <= 0 && S.pots.length < 2) { S.tPot = rnd(5, 8); poserPot(); }
    }
    physique(dt);
    if (S.etape === 'jeu') {
      for (const P of P_) {
        if (P.parti) continue;
        // le rouleau peint là où il passe (pas quand on est étourdi : il est soulevé)
        const [x, y] = pinceau(P), r = LARGE * (P.large > 0 ? 1.8 : 1);
        if (P.px !== null && P.sonne <= 0) trait(P.slot, P.px, P.py, x, y, r);
        P.px = x; P.py = y;
        for (const q of [...S.pots]) if (Math.hypot(q.x - x, q.y - y) < .55 || Math.hypot(q.x - P.x, q.y - P.y) < .55) prendre(P, q);
      }
      // qui mène ? un petit son quand le premier change
      const cl = classement(), chef = cl.length > 1 && compte[cl[0].slot] > compte[cl[1].slot] ? cl[0].slot : S.chef;
      if (chef !== S.chef && S.reste < S.duree - 5) { S.chef = chef; SONS.depasse(); }
      else S.chef = chef;
    }
    for (const q of S.pots) q.t += dt;
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = .7; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const P of P_) P.tA += dt;
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.8);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 2) S.texte = null; }
    for (const e of gouttes) { e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.vz -= 12 * dt; }
    for (let i = gouttes.length - 1; i >= 0; i--) {
      const e = gouttes[i];
      if (e.z <= 0) { if (S.phase === 'jeu' && cases) tache(e.c, e.x, e.y, e.r); gouttes.splice(i, 1); }
    }
  }

  // ----- dessin -----
  function objet(nom, x, y, z, k = 1, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha;
    g.drawImage(im, p.x - inf.ax * s, p.y - inf.ay * s, im.width * s, im.height * s);
    g.globalAlpha = 1;
  }
  const dirK = (a) => ((Math.round((a - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1, a = (n) => (d.nb[n] ? n : null);
    const v = Math.hypot(P.vx, P.vy);
    let anim = 'attente', fr = (S.t / 2 + P.slot / 4) % 1 * nb('attente');
    if (P.anim === 'etourdi' && a('etourdi')) { anim = 'etourdi'; fr = (P.tA / .8) % 1 * nb('etourdi'); }
    else if (P.anim === 'joie' && a('joie')) { anim = 'joie'; fr = (S.t / .9) % 1 * nb('joie'); }
    else if (v > .3 && a('porter')) { anim = 'porter'; fr = P.fr % nb('porter'); }
    const dirs = d.dirs[anim] || 1, k = dirs >= 8 ? dirK(P.a) : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const [dx, dy] = dirDe(P.a);
    const o = proj(P.x, P.y, 0);
    g.save(); g.globalAlpha = P.parti ? .3 : .85; g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, o.k * .04);
    g.beginPath(); g.ellipse(o.x, o.y, o.k * R * 1.1, o.k * R * 1.1 * S35, 0, 0, TAU); g.stroke();
    g.strokeStyle = PEINTURES[P.slot]; g.lineWidth = Math.max(2, o.k * .025); g.stroke(); g.restore();
    const rouleau = () => {
      const k = P.large > 0 ? 1.35 : 1;
      objet(`rouleau_${P.slot % 4}_${dirK(P.a)}`, P.x + dx * AVANT * k, P.y + dy * AVANT * k, 0, k, P.parti ? .4 : 1);
    };
    const perso = () => {
      const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
      const d = pl.meta, p = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 0);
      const c = pl.c[cadre(P, d)]; if (!c) return;
      const [sx, sy, sw, sh, ddx, ddy, pg] = c;
      const s = D.ppu * ech * d.f / d.px_par_unite;
      g.globalAlpha = P.parti ? .35 : 1;
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (ddx - d.ax) * s, p.y + (ddy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
      g.globalAlpha = 1;
    };
    if (dy > 0) { rouleau(); perso(); } else { perso(); rouleau(); }
    // turbo : des traits de vitesse derrière ; étourdi : des étoiles
    if (P.turbo > 0 && Math.hypot(P.vx, P.vy) > 1) {
      g.save(); g.strokeStyle = 'rgba(57,208,255,.7)'; g.lineWidth = Math.max(2, o.k * .02); g.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        const a = proj(P.x - dx * .6 + dy * i * .2, P.y - dy * .6 - dx * i * .2, .3 + (i + 1) * .25), b = proj(P.x - dx * 1.3 + dy * i * .2, P.y - dy * 1.3 - dx * i * .2, .3 + (i + 1) * .25);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
      g.restore();
    }
    if (P.sonne > 0) {
      const t = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 1.35);
      for (let i = 0; i < 3; i++) {
        const a = S.t * 6 + i * TAU / 3;
        g.fillStyle = '#ffd21a'; g.beginPath(); g.arc(t.x + Math.cos(a) * t.k * .2, t.y + Math.sin(a) * t.k * .06, t.k * .03, 0, TAU); g.fill();
      }
    }
  }
  function dessinerPot(q) {
    const p = proj(q.x, q.y, 0), pul = 1 + Math.sin(S.t * 5 + q.y) * .08;
    const c = q.sorte === 'large' ? '#ffd21a' : q.sorte === 'turbo' ? '#39d0ff' : '#ffffff';
    const gr = g.createRadialGradient(p.x, p.y - p.k * .15, 0, p.x, p.y - p.k * .15, p.k * .6);
    gr.addColorStop(0, c + 'aa'); gr.addColorStop(1, c + '00');
    g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y - p.k * .15, p.k * .6, 0, TAU); g.fill();
    g.save(); g.strokeStyle = c; g.lineWidth = Math.max(2, p.k * .025);
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .4 * pul, p.k * .4 * pul * S35, 0, 0, TAU); g.stroke(); g.restore();
    objet('pot_' + q.sorte, q.x, q.y, .05 + Math.abs(Math.sin(S.t * 3 + q.x)) * .12, 1.9, Math.min(1, q.t * 4));
    // l'étiquette du bonus au-dessus
    const t = proj(q.x, q.y, 1.0), fs = Math.max(11, Math.min(20, t.k * .13));
    g.font = `${fs}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = q.sorte === 'large' ? 'XXL' : q.sorte === 'turbo' ? 'TURBO' : 'SPLASH';
    g.lineWidth = fs * .35; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(txt, t.x, t.y);
    g.fillStyle = c; g.fillText(txt, t.x, t.y);
  }
  function dessinerObstacle(i) {
    const o = D.obstacles[i], im = IMG.obs[i]; if (!im) return;
    const [x0, y0, x1, y1] = o.img;
    g.drawImage(im, ox + x0 * ech, oy + y0 * ech, (x1 - x0) * ech, (y1 - y0) * ech);
  }
  // la peinture posée sur la bâche : multipliée par la toile, pour garder sa trame et ses ombres
  function dessinerToile() {
    const s = D.sol, a = proj(s.x0, s.y1, 0), k = D.ppu * ech / PXM;
    g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = .96;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(toile, a.x, a.y, toile.width * k, toile.height * k * S35);
    g.restore();
    // un léger reflet de peinture fraîche
    g.save(); g.globalCompositeOperation = 'soft-light'; g.globalAlpha = .35;
    g.drawImage(toile, a.x, a.y - k * .6, toile.width * k, toile.height * k * S35);
    g.restore();
  }
  function etiquettes() {
    for (const P of P_) {
      const [dx, dy] = dirDe(P.a), p = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 1.45);
      const fs = Math.max(12, Math.min(24, p.k * .17));
      const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${Math.round(part(P.slot))} %`;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = PEINTURES[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y - fs * .67);
      g.globalAlpha = 1;
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      if (b.t < 0) continue;
      const p = proj(b.x, b.y, 1.7), u = p.k * .15, a = Math.min(1, (1.8 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 1.9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .55; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  // en haut : le temps, la part de chacun, et une barre de toute la bâche
  function bandeau() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const m = Math.floor(Math.ceil(S.reste) / 60), s = Math.ceil(S.reste) % 60, txt = `${m}:${String(s).padStart(2, '0')}`;
    g.font = `${u * 4.4}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 5;
    g.fillStyle = S.reste < 10 && S.phase === 'jeu' ? 'rgba(200,30,30,.88)' : 'rgba(30,20,40,.78)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.5, tw, u * 6.6, u * 3.3); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.9);
    // la barre : chaque couleur à sa part, le blanc pour ce qui reste à peindre
    const bw = u * 60, bx = W / 2 - bw / 2, by = u * 9.4, bh = u * 1.9;
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.roundRect(bx - u * .4, by - u * .4, bw + u * .8, bh + u * .8, u * 1.3); g.fill();
    g.save(); g.beginPath(); g.roundRect(bx, by, bw, bh, u); g.clip();
    g.fillStyle = '#e4e0d6'; g.fillRect(bx, by, bw, bh);
    let x = bx;
    for (const P of classement()) { const l = bw * part(P.slot) / 100; g.fillStyle = PEINTURES[P.slot]; g.fillRect(x, by, l, bh); x += l; }
    g.restore();
    const n = P_.length, larg = u * 19, esp = u * 1.4;
    P_.forEach((P, i) => {
      const gauche = i < Math.ceil(n / 2), rang = gauche ? i : i - Math.ceil(n / 2);
      const x = gauche ? W / 2 - tw / 2 - esp - (rang + 1) * (larg + esp) + esp : W / 2 + tw / 2 + esp + rang * (larg + esp), y = u * 1.5, h = u * 6.6;
      g.globalAlpha = P.parti ? .45 : 1;
      g.fillStyle = PEINTURES[P.slot]; g.beginPath(); g.roundRect(x, y, larg, h, u * 1.6); g.fill();
      g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.roundRect(x + larg * .55, y + u * .7, larg * .4, h - u * 1.4, u * 1.1); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${u * 1.9}px Nunito, sans-serif`; g.textAlign = 'left'; g.fillText(P.nom.slice(0, 9), x + u * 1.2, y + h / 2);
      g.font = `${u * 3}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.fillText(`${Math.round(part(P.slot))}%`, x + larg * .75, y + h / 2 + u * .2);
      g.globalAlpha = 1;
    });
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#333'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || "Ouverture de l'atelier…", W / 2, H / 2); return;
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
    for (const e of gouttes) { const p = proj(e.x, e.y, e.z); g.fillStyle = PEINTURES[e.c]; g.beginPath(); g.arc(p.x, p.y, Math.max(2, p.k * e.r * .7), 0, TAU); g.fill(); }
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    dessinerToile();
    const L = [];
    D.obstacles.forEach((o, i) => L.push({ y: o.rect ? o.rect[2] : o.rond[1] - o.rond[2], f: () => dessinerObstacle(i) }));
    for (const q of S.pots) L.push({ y: q.y, f: () => dessinerPot(q) });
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
  // avant la partie : les joueurs posés sur la bâche, quelques coups de rouleau pour donner envie
  function vitrine() {
    const pris = new Set();
    P_ = joueurs.filter((j) => !pris.has(j.slot) && pris.add(j.slot)).slice(0, 4).map(nouveauP);
    P_.forEach((P, i) => { P.x = (i - (P_.length - 1) / 2) * 1.6; P.y = 3.0; P.a = Math.PI; });
    S.pots = [];
    if (D && cases) {
      effacer();
      const demo = [[0, -4.6, 1.5, -1.2, 6.5], [1, 4.6, 1.5, 1.2, 6.5], [2, -2.2, 10.2, 2.2, 9.8], [3, 4.8, 10.6, 5.6, 6.2]];
      for (const [c, x0, y0, x1, y1] of demo) trait(c, x0, y0, x1, y1, LARGE);
      eclabousser(2, -1.2, 9.0, .9); eclabousser(0, 5.2, 4.8, .7);
      S.pots.push({ sorte: 'large', x: -1.8, y: 4.4, t: 1 }, { sorte: 'bombe', x: 1.9, y: 7.6, t: 1 }, { sorte: 'turbo', x: -5.2, y: 8.0, t: 1 });
    }
  }

  // ----- boutons télé, clavier -----
  $('#pt-go').onclick = demarrer;
  document.querySelectorAll('#pt-salle [data-duree]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#pt-salle [data-duree]').forEach((x) => x.classList.toggle('on', x === b));
    S.duree = +b.dataset.duree; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space' && !e.repeat) foncer(P);
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'peinture',
    debug: { S, IMG, proj, get P() { return P_; }, foncer, compte, part, poserPot },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = []; S.tE = 0;
      charger().then(() => { if (S.phase === 'salle') vitrine(); });
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; gouttes.length = 0; P_ = []; S.phase = 'salle'; S.pots = [];
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (!P) return;
      if (d.t === 'joy') { P.jx = borne(+d.x || 0, -1, 1); P.jy = borne(+d.y || 0, -1, 1); }
      else if (d.t === 'fonce') foncer(P);
    },
  };
}
