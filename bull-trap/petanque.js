// PÉTANQUE DE CHAMPIONS : un terrain de gravier sur la place d'un village (rendu dans Blender), des
// platanes, la terrasse du café au fond. Chacun pour soi : on lance le cochonnet, puis chacun lance ses
// boules depuis le cercle. Celui dont la meilleure boule est la plus loin du cochonnet rejoue (c'est la
// vraie règle : « celui qui n'a pas le point joue »). À la fin de la mène, le joueur le plus près marque
// un point par boule mieux placée que la meilleure des autres.
// Sur le téléphone : on choisit POINTER (la boule roule jusqu'au cochonnet) ou TIRER (elle tombe droit
// sur une boule pour la chasser), on pose le doigt, on le tire vers le bas pour prendre de l'élan
// (plus bas = plus loin), on vise à gauche ou à droite, et on relâche.
// Le lanceur vient du paquet de gestes du bowling (lancer par en dessous, vu de dos).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe, metaAnim } from './perso.js?v=13';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / .75;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'petanque' };
const G = 9.8;
const D_MIN = 1.2, D_MAX = 9.4;          // la distance visée selon l'élan (0 -> 1)
const ANGLE = .24;                        // la visée : ± 14° environ
const FREIN = { boule: 2.0, but: 2.6 };   // le gravier freine (unités par seconde²)
const MASSE = { boule: 1, but: .32 };
const T_LANCER = .9;                      // durée du geste
let T_LACHER = .62;                       // le moment où la boule quitte la main (précisé par les calques)
let MAIN = .19;                           // la main est à droite du personnage
const PATIENCE = 30;
const PLACES = [[-3.25, .85], [3.25, .85], [-3.95, 2.3], [3.95, 2.3]];   // où attendent les autres joueurs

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
let dernierChoc = 0;
const SONS = {
  // deux boules d'acier qui se cognent : un « clac » sec et aigu qui sonne un peu
  choc: (v = 1) => {
    const now = performance.now(); if (now - dernierChoc < 40) return; dernierChoc = now;
    const k = borne(v, .2, 1);
    sonOsc(3200, 2900, .22 * k, .09, 'sine'); sonOsc(5400, 5000, .1 * k, .06, 'sine'); sonBruit(6000, 2, .3 * k, .03);
  },
  tac: () => { sonOsc(900, 700, .12, .05, 'triangle'); sonBruit(2500, 3, .1, .03); },   // le cochonnet (bois)
  terre: (v = 1) => { sonBruit(500, .8, .35 * borne(v, .2, 1), .14, 'lowpass'); sonBruit(1800, 1, .12 * borne(v, .2, 1), .08); },
  roule: () => { sonBruit(1200, .6, .05, .35); },
  lancer: () => { sonBruit(900, .7, .1, .2); },
  point: () => { [523, 659, 784].forEach((f, i) => sonOsc(f, f, .14, .2, 'triangle', i * .09)); },
  carreau: () => { [784, 988, 1175, 1568].forEach((f, i) => sonOsc(f, f, .16, .22, 'triangle', i * .08)); },
  mort: () => { sonOsc(330, 220, .12, .3, 'sawtooth'); },
  mesure: () => { sonOsc(1400, 1400, .05, .05, 'square'); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('petanque', SONS, { choc: (v = 1) => ({ vol: borne(v, .25, 1) }), terre: (v = 1) => ({ vol: borne(v, .25, 1) * .8 }), tic: () => ({ vol: .6 }) });

export function creerPetanque(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#cdb48a center/cover no-repeat';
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

  const IMG = { pret: false, erreur: '', boule: null, but: null, info: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('petanque/donnees.json?v=1').then((r) => r.json()), fetch('petanque/boules.json?v=1').then((r) => r.json())])
      .then(([d, b]) => {
        D = d; IMG.info = b; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        fond.style.backgroundImage = 'url(petanque/fond.jpg?v=1)';
        return Promise.all([image('petanque/fond.jpg?v=1'), image('petanque/boule.webp?v=1'), image('petanque/but.webp?v=1')]);
      }).then(([, b, c]) => { IMG.boule = b; IMG.but = c; IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images du terrain introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }
  metaAnim(PERSO.jeu).then((m) => {
    const n = `lancer_boule_0_${String(m.lacher || 14).padStart(2, '0')}`;
    if (m.main && m.main[n]) MAIN = (m.main[n][0] - m.ax) / (m.px_par_unite / m.f);
    if (m.lacher && m.nb.lancer_boule) T_LACHER = m.lacher / m.nb.lancer_boule * T_LANCER;
  }).catch(() => {});

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, menes: 5, mene: 0, ordi: true,
    boules: [], but: null, courant: null, debut: null, mode: 'pointer', vise: { x: 0, p: 0 }, arme: false,
    lance: -1, lache: false, tAttente: 0, texte: null, gains: [], resultat: null, bulles: [], tTic: 0, jauge: -1,
    secousse: 0, compte: 0,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [], poussieres = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#pq-salle'), aideClavier = $('#pq-souris');
  const touches = new Set();

  const humain = (P) => P && P.j && (P.j.actif || P.j.souris);
  function nouveauP(j, slot, nom) {
    return { j, slot, nom, pts: 0, gain: 0, reste: 0, anim: '', tA: 0, place: 0, ordi: !j,
      st: { boules: 0, points: 0, carreaux: 0, menes: 0 } };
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
    if (P && S.phase === 'jeu') {
      // il quitte la partie : ses boules restent sur le terrain, mais il ne joue plus
      P.reste = 0; P.parti = true;
      if (P_.filter((Q) => !Q.parti && !Q.ordi).length === 0) { terminer(); return; }
      if (P === S.courant && ['vise', 'annonce'].includes(S.etape)) suivant();
    } else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#pq-go').disabled = !n;
    $('#pq-format').textContent = !n ? 'En attente des joueurs…' : n === 1 ? `1 joueur contre l'ordinateur · ${S.menes} mènes · 3 boules` : `${n} joueurs · ${S.menes} mènes · ${n === 2 ? 3 : 2} boules chacun`;
  }

  function classement() { return [...P_].sort((a, b) => b.pts - a.pts).map((P) => ({ slot: P.slot, nom: P.nom, pts: P.pts })); }
  function ecran(j) {
    const P = pDe(j);
    const monTour = !!(P && P === S.courant && S.phase === 'jeu');
    return {
      t: 'ecran', jeu: 'petanque', phase: S.phase, etape: S.etape, monTour, souris: !!j.souris,
      pts: P ? P.pts : 0, reste: P ? P.reste : 0, total: S.nbBoules || 0, mene: S.mene, menes: S.menes, mode: S.mode,
      actuel: S.courant ? S.courant.nom : '', actuelSlot: S.courant ? S.courant.slot : -1,
      classement: classement(), nb: joueurs.length,
      resultat: S.etape === 'mesure' && S.resultat ? { nom: S.resultat.P ? S.resultat.P.nom : '', n: S.resultat.n, moi: !!(P && S.resultat.P === P) } : null,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'pq', ev, ...x }); };

  // ----- la partie -----
  function placer() {
    // le joueur en cours au cercle ; les autres sur les côtés, dans l'ordre
    let k = 0;
    P_.forEach((P) => { if (P !== S.courant) P.place = k++; });
  }
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.slice(0, 4).map((j) => nouveauP(j, j.slot, j.nom));
    if (P_.length === 1) {                                         // seul : l'ordinateur joue contre vous
      const libre = [0, 1, 2, 3].find((s) => !P_.some((P) => P.slot === s));
      P_.push(nouveauP(null, libre, 'Ordinateur'));
    }
    S.nbBoules = P_.length === 2 ? 3 : 2;
    S.phase = 'jeu'; S.mene = 0; S.debut = P_[(Math.random() * P_.length) | 0];
    nouvelleMene();
  }
  function nouvelleMene() {
    if (S.mene >= S.menes) { terminer(); return; }
    S.mene++;
    S.boules = []; S.but = null; S.resultat = null; S.gains = [];
    P_.forEach((P) => { P.reste = P.parti ? 0 : S.nbBoules; P.gain = 0; P.anim = ''; });
    if (S.debut && S.debut.parti) S.debut = P_.find((P) => !P.parti);
    S.courant = S.debut; S.mode = 'pointer'; placer();
    S.texte = { txt: `MÈNE ${S.mene}`, c: '#fff4d6', t: 0 };
    etape('but');
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0; S.tAttente = 0;
    if (e === 'vise') { S.vise = { x: 0, p: 0 }; S.arme = false; S.jauge = -1; if (S.courant) S.courant.anim = ''; }
    majManettes();
  }
  // celui dont la meilleure boule est la plus loin du cochonnet joue (ceux qui n'ont rien sur le terrain d'abord)
  function meilleure(P) {
    let m = Infinity;
    for (const b of S.boules) if (b.P === P && !b.mort && b.pose) m = Math.min(m, dist(b, S.but));
    return m;
  }
  function suivant() {
    const restent = P_.filter((P) => P.reste > 0 && !P.parti);
    if (!restent.length || !S.but || S.but.mort) { mesurer(); return; }
    // l'ordre de départ départage les égalités
    const i0 = P_.indexOf(S.debut);
    const rang = (P) => (P_.indexOf(P) - i0 + P_.length) % P_.length;
    restent.sort((a, b) => (meilleure(b) - meilleure(a)) || (rang(a) - rang(b)));
    S.courant = restent[0]; placer();
    // le mode par défaut : pointer ; l'ordinateur choisit lui-même
    S.mode = 'pointer';
    etape('vise');
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // ----- le lancer -----
  function lancer(P, x, p) {
    if (S.phase !== 'jeu' || P !== S.courant || !['vise', 'but'].includes(S.etape) || S.lance >= 0) return;
    if (S.etape === 'vise' && P.reste <= 0) return;
    S.lancerDe = { x: borne(+x || 0, -1, 1), p: borne(+p || 0, 0, 1), mode: S.etape === 'but' ? 'but' : S.mode };
    S.vise = { x: S.lancerDe.x, p: S.lancerDe.p }; S.arme = false;
    S.lance = 0; S.lache = false; P.anim = 'lancer'; P.tA = 0;
    S.etape = S.etape === 'but' ? 'lancebut' : 'lance'; S.tE = 0;
    majManettes();
  }
  function lacher() {
    const P = S.courant, L = S.lancerDe;
    const ang = L.x * ANGLE + gauss() * .01;
    let Dt = D_MIN + L.p * (D_MAX - D_MIN);
    Dt *= 1 + gauss() * .02;
    const sorte = L.mode === 'but' ? 'but' : 'boule';
    const tir = L.mode === 'tirer';
    const x0 = D.cercle[0], y0 = D.cercle[1] + .15, z0 = .34;
    const portee = sorte === 'but' ? Dt * .7 : tir ? Dt : Dt * .42;           // où elle touche le sol
    const haut = sorte === 'but' ? .8 : tir ? 1.55 : 1.0;
    const vz = Math.sqrt(2 * G * Math.max(.05, haut - z0));
    const tVol = (vz + Math.sqrt(vz * vz + 2 * G * z0)) / G;
    const dx = Math.sin(ang), dy = Math.cos(ang);
    const vh = portee / tVol;
    const r = sorte === 'but' ? D.rc : D.rb;
    const b = {
      sorte, P: sorte === 'but' ? null : P, x: x0, y: y0, z: z0, vx: dx * vh, vy: dy * vh, vz, r, m: MASSE[sorte],
      vol: true, pose: false, mort: false, tir, reste: sorte === 'but' ? 0 : Dt - portee, rot: 0, rebond: 0, tMort: 0, id: S.compte++,
    };
    if (sorte === 'but') S.but = b; else { S.boules.push(b); P.reste--; P.st.boules++; }
    S.vol = b; SONS.lancer();
  }
  // le sol : la boule pointée repart en roulant juste ce qu'il faut ; la boule tirée s'écrase (sauf si elle tape)
  function atterrir(b) {
    b.vol = false; b.z = 0;
    const vh = Math.hypot(b.vx, b.vy) || 1, ux = b.vx / vh, uy = b.vy / vh;
    poussiere(b.x, b.y, b.tir ? 14 : 8);
    // tir : tombe-t-elle sur une boule (ou le cochonnet) ? alors tout l'élan passe dans le choc
    if (b.tir) {
      const cible = [...S.boules, S.but].filter((c) => c && c !== b && !c.mort && !c.vol)
        .find((c) => Math.hypot(c.x - b.x, c.y - b.y) < (b.r + c.r) * 1.25);
      if (cible) {
        const n = Math.hypot(cible.x - b.x, cible.y - b.y) || 1;
        // recule la boule au contact, puis choc avec toute sa vitesse horizontale
        b.x = cible.x - (cible.x - b.x) / n * (b.r + cible.r) * 1.01; b.y = cible.y - (cible.y - b.y) / n * (b.r + cible.r) * 1.01;
        choc(b, cible, .85);
        b.vx *= .35; b.vy *= .35;                                   // un peu de rebond, mais elle reste là
        if (cible.sorte === 'boule' && Math.hypot(b.vx, b.vy) < .7) b.carreau = cible;
        SONS.choc(1); S.secousse = .25;
        return;
      }
      const v = .55; b.vx = ux * v; b.vy = uy * v; SONS.terre(1);
      return;
    }
    const a = FREIN[b.sorte], v = Math.sqrt(2 * a * Math.max(0, b.reste));
    b.vx = ux * v; b.vy = uy * v; b.rebond = b.sorte === 'but' ? .02 : .05;
    if (b.sorte === 'but') SONS.tac(); else SONS.terre(.7);
  }
  function choc(a, b, e = .78) {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, nx = dx / d, ny = dy / d;
    const va = a.vx * nx + a.vy * ny, vb = b.vx * nx + b.vy * ny;
    if (va - vb <= 0) return 0;
    const j = (1 + e) * (va - vb) / (1 / a.m + 1 / b.m);
    a.vx -= j / a.m * nx; a.vy -= j / a.m * ny; b.vx += j / b.m * nx; b.vy += j / b.m * ny;
    b.bouge = true; a.bouge = true;
    return va - vb;
  }
  function physique(dt) {
    const tout = [...S.boules, S.but].filter((b) => b && !b.mort);
    const pas = 4, h = dt / pas, T = D.terrain;
    for (let s = 0; s < pas; s++) {
      for (const b of tout) {
        if (b.vol) {
          b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; b.vz -= G * h;
          if (b.z <= 0) atterrir(b);
          continue;
        }
        if (b.rebond > 0) { b.z = Math.max(0, b.z + b.rebond * Math.sin(S.t * 30)); b.rebond = Math.max(0, b.rebond - h * .12); if (!b.rebond) b.z = 0; }
        const v = Math.hypot(b.vx, b.vy);
        if (v > 0) {
          const nv = Math.max(0, v - FREIN[b.sorte] * h);
          // le gravier dévie un tout petit peu les boules qui roulent
          const dev = nv > .3 ? gauss() * .02 * h * 10 : 0;
          const c = Math.cos(dev), sn = Math.sin(dev);
          const vx = (b.vx * c - b.vy * sn) * nv / v, vy = (b.vx * sn + b.vy * c) * nv / v;
          b.vx = vx; b.vy = vy;
          b.x += b.vx * h; b.y += b.vy * h; b.rot += nv * h / b.r;
        }
        // hors du terrain : la boule (ou le cochonnet) est morte
        if (b.x < T.x0 + b.r * .3 || b.x > T.x1 - b.r * .3 || b.y > T.y1 + .35 || b.y < T.y0 - .3) {
          if (!b.mort) { b.mort = true; b.tMort = 0; b.vx *= .2; b.vy *= .2; SONS.mort(); if (b.P) signal(b.P, 'mort', {}); }
        }
      }
      // les chocs entre boules au sol
      for (let i = 0; i < tout.length; i++) for (let k = i + 1; k < tout.length; k++) {
        const a = tout[i], b = tout[k];
        if (a.vol || b.vol || a.mort || b.mort) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), m = a.r + b.r;
        if (d >= m || d === 0) continue;
        const pousse = (m - d) / 2, nx = dx / d, ny = dy / d;
        a.x -= nx * pousse; a.y -= ny * pousse; b.x += nx * pousse; b.y += ny * pousse;
        const f = choc(a, b);
        if (f > .15) { if (a.sorte === 'but' || b.sorte === 'but') SONS.tac(); else SONS.choc(f / 4); }
      }
    }
    for (const b of tout) b.pose = b.pose || (!b.vol && Math.hypot(b.vx, b.vy) < .01);
  }
  const calme = () => [...S.boules, S.but].every((b) => !b || b.mort || (!b.vol && Math.hypot(b.vx, b.vy) < .01));

  // ----- la fin d'une mène : qui a le point, et combien -----
  function mesurer() {
    S.etape = 'mesure'; S.tE = 0;
    const vivantes = S.boules.filter((b) => !b.mort);
    if (!S.but || S.but.mort || !vivantes.length) {
      S.resultat = { P: null, n: 0, nulle: true, lignes: [] };
      S.texte = { txt: 'MÈNE NULLE', c: '#fff4d6', t: 0, petit: true };
      SONS.mort(); majManettes(); return;
    }
    const tri = vivantes.map((b) => ({ b, d: dist(b, S.but) })).sort((a, b) => a.d - b.d);
    const gagnant = tri[0].b.P;
    const autre = tri.find((x) => x.b.P !== gagnant);
    const seuil = autre ? autre.d : Infinity;
    const comptent = tri.filter((x) => x.b.P === gagnant && x.d < seuil);
    S.resultat = { P: gagnant, n: comptent.length, lignes: tri.slice(0, comptent.length + (autre ? 1 : 0)), comptent };
    gagnant.gain = comptent.length;
    majManettes();
  }
  function finMesure() {
    const R = S.resultat;
    if (R && R.P) {
      R.P.pts += R.n; R.P.st.points += R.n; R.P.st.menes++;
      R.P.anim = 'joie'; R.P.tA = 0;
      P_.forEach((P) => { if (P !== R.P) { P.anim = 'defaite'; P.tA = 0; } signal(P, 'mene', { gain: P === R.P ? R.n : 0 }); });
      SONS.point();
      const p = proj(S.but.x, S.but.y, 0);
      for (let i = 0; i < 40; i++) confettis.push({ x: p.x, y: p.y, vx: rnd(-420, 420), vy: rnd(-820, -260), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd36a', '#fff', COULEURS[R.P.slot]]), t: rnd(1.2, 2), s: rnd(5, 10) });
      S.debut = R.P;                                                   // le gagnant de la mène relance le cochonnet
    }
    const m = S.mene; setTimeout(() => { if (actif && S.phase === 'jeu' && S.etape === 'score' && S.mene === m) nouvelleMene(); }, 2600);
    S.etape = 'score'; S.tE = 0; majManettes();
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.pts - a.pts);
    const champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : 'defaite'; P.tA = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .4, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd36a', '#fff', '#39d0ff', '#ff4fb4', COULEURS[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'BRAVO !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.st.menes} mène${P.st.menes > 1 ? 's' : ''} gagnée${P.st.menes > 1 ? 's' : ''} · ${P.st.carreaux} carreau${P.st.carreaux > 1 ? 'x' : ''}`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Champion de pétanque avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- l'ordinateur : il pointe le plus souvent, et tire quand un adversaire a une belle boule -----
  function ordi(P, dt) {
    S.tAttente += dt;
    if (S.tAttente < 1.6) return;
    if (S.etape === 'but') { lancer(P, rnd(-.3, .3), rnd(.48, .7)); return; }
    const p0 = { x: D.cercle[0], y: D.cercle[1] + .15 };
    const cap = (c) => Math.atan2(c.x - p0.x, c.y - p0.y) / ANGLE;
    const pDe_ = (d) => (d - D_MIN) / (D_MAX - D_MIN);
    let cible = S.but, mode = 'pointer';
    const sienne = meilleure(P);
    const adv = S.boules.filter((b) => !b.mort && b.P !== P).map((b) => ({ b, d: dist(b, S.but) })).sort((a, b) => a.d - b.d)[0];
    if (adv && adv.d < .35 && adv.d < sienne && Math.random() < .55) { cible = adv.b; mode = 'tirer'; }
    S.mode = mode;
    const d = dist(p0, cible) + (mode === 'pointer' ? -.05 : 0);
    lancer(P, cap(cible) + gauss() * .05, pDe_(d) + gauss() * .035);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const A = S.courant;
    if (S.etape === 'but' || S.etape === 'vise') {
      if (A && !humain(A)) ordi(A, dt);
      else if (A) {
        if (A.j && A.j.souris) {
          const vx = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0);
          S.vise.x = borne(S.vise.x + vx * dt * .8, -1, 1);
          if (S.jauge >= 0) { S.jauge += dt; S.vise.p = borne(S.jauge / 1.6, 0, 1); S.arme = true; }
        }
        S.tAttente += dt;
        if (S.reste !== undefined && S.tAttente > PATIENCE - 5) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
        if (S.tAttente > PATIENCE) lancer(A, S.vise.x, S.etape === 'but' ? .6 : Math.max(.45, S.vise.p));
      }
    } else if (S.etape === 'lance' || S.etape === 'lancebut') {
      S.lance += dt;
      if (!S.lache && S.lance >= T_LACHER) { S.lache = true; lacher(); }
      if (S.lance >= T_LANCER) { S.lance = -1; if (A) A.anim = ''; }
      if (S.lache && S.lance < 0) { S.etape = 'roule'; S.tE = 0; S.butLance = S.etape === 'lancebut'; }
    }
    if (S.etape === 'roule') {
      if (calme() && S.tE > .5) {
        const b = S.vol;
        if (b && b.sorte === 'boule' && b.carreau && !b.mort && dist(b, b.carreau) < .4) {
          b.P.st.carreaux++; S.texte = { txt: 'CARREAU !', c: '#ffd36a', t: 0 }; SONS.carreau(); signal(b.P, 'carreau', {});
        } else if (b && b.sorte === 'boule' && !b.mort && S.but && !S.but.mort) {
          // a-t-elle pris le point ?
          const best = S.boules.filter((x) => !x.mort).sort((x, y) => dist(x, S.but) - dist(y, S.but))[0];
          if (best === b) { S.bulles.push({ x: b.x, y: b.y, txt: dist(b, S.but) < .25 ? 'BIEN POINTÉ !' : 'LE POINT !', c: COULEURS[b.P.slot], t: 0 }); signal(b.P, 'point', {}); }
        }
        if (b && b.sorte === 'but' && b.mort) {                      // cochonnet hors du terrain : on le relance
          S.but = null; S.texte = { txt: 'COCHONNET DEHORS !', c: '#fff4d6', t: 0, petit: true }; etape('but');
        } else if (S.etape === 'roule') {
          if (b && b.sorte === 'but') { S.etape = 'x'; suivant(); }
          else suivant();
        }
      }
      if (S.tE > 9) suivant();
    } else if (S.etape === 'mesure') {
      const n = S.resultat && S.resultat.lignes ? S.resultat.lignes.length : 0;
      if (Math.floor(S.tE / .5) < n && Math.floor((S.tE - dt) / .5) !== Math.floor(S.tE / .5)) SONS.mesure();
      if (S.tE > Math.max(1.5, n * .5 + 1.4)) finMesure();
    }
    physique(dt);
    for (const b of S.boules) if (b.mort) b.tMort += dt;
    if (S.but && S.but.mort) S.but.tMort += dt;
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 4; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const P of P_) P.tA += dt;
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 2.2);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 1.8) S.texte = null; }
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  function posP(P) {
    if (P === S.courant && S.phase === 'jeu') return { x: D.cercle[0] - MAIN, y: D.cercle[1] - .05 };
    const pl = PLACES[P.place % PLACES.length];
    return { x: pl[0], y: pl[1] };
  }
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const nom = (a, f) => `${a}_0_${String(Math.floor(f) % nb(a)).padStart(2, '0')}`;
    const dec = P.slot / 4;
    if (P.anim === 'lancer' && P === S.courant && S.lance >= 0) return nom('lancer_boule', Math.min(nb('lancer_boule') - 1, S.lance / T_LANCER * nb('lancer_boule')));
    if (P.anim === 'joie') return nom('joie', (S.t / .9 + dec) % 1 * nb('joie'));
    if (P.anim === 'defaite') return nom('defaite', Math.min(nb('defaite') - 1, P.tA / 1.4 * nb('defaite')));
    return nom('attente_boule', (S.t / 1.8 + dec) % 1 * nb('attente_boule'));
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, q = posP(P), p = proj(q.x, q.y, 0);
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    // l'ombre au sol
    g.fillStyle = 'rgba(60,40,20,.28)'; g.beginPath(); g.ellipse(p.x, p.y, p.k * .28, p.k * .1, 0, 0, TAU); g.fill();
    g.globalAlpha = P.parti ? .4 : 1;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.globalAlpha = 1;
  }
  function sprite(b) {
    const im = b.sorte === 'but' ? IMG.but : IMG.boule; if (!im || !IMG.info) return;
    const n = IMG.info.images, T = IMG.info.taille;
    const f = ((Math.floor(b.rot / (TAU / n) * (b.sorte === 'but' ? 1 : 2)) % n) + n) % n;
    const p = proj(b.x, b.y, b.z + b.r), cote = IMG.info[b.sorte] * p.k;
    // l'ombre, posée sur le gravier
    const o = proj(b.x, b.y, 0);
    const a = b.mort ? Math.max(0, 1 - b.tMort * .6) : 1;
    g.globalAlpha = a * .45 * Math.max(.3, 1 - b.z * .5);
    g.fillStyle = '#4a3418'; g.beginPath(); g.ellipse(o.x + b.r * p.k * .25, o.y + b.r * p.k * .12, b.r * p.k * 1.05, b.r * p.k * .5, 0, 0, TAU); g.fill();
    // la marque du joueur : un petit anneau de sa couleur au pied de la boule
    if (b.P && !b.vol) {
      g.globalAlpha = a * .95; g.strokeStyle = COULEURS[b.P.slot]; g.lineWidth = Math.max(2, b.r * p.k * .22);
      g.beginPath(); g.ellipse(o.x, o.y, b.r * p.k * 1.35, b.r * p.k * .7, 0, 0, TAU); g.stroke();
    }
    g.globalAlpha = a;
    g.drawImage(im, f * T, 0, T, T, p.x - cote / 2, p.y - cote / 2, cote, cote);
    g.globalAlpha = 1;
  }
  function visee() {
    if (!['vise', 'but'].includes(S.etape) || !S.courant) return;
    const p0 = { x: D.cercle[0], y: D.cercle[1] + .15 };
    const ang = S.vise.x * ANGLE, arme = S.vise.p > .02;
    // pendant l'élan, la ligne va jusqu'à l'endroit visé (à peu près : le gravier fera le reste)
    const L = arme ? D_MIN + S.vise.p * (D_MAX - D_MIN) : 3.2;
    const c = COULEURS[S.courant.slot];
    g.save(); g.setLineDash([10, 12]); g.lineDashOffset = -S.t * 40;
    g.strokeStyle = c; g.lineWidth = Math.max(3, H * .005); g.lineCap = 'round'; g.globalAlpha = .9;
    const a = proj(p0.x, p0.y, 0), b = proj(p0.x + Math.sin(ang) * L, p0.y + Math.cos(ang) * L, 0);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    if (arme) {
      g.setLineDash([]); g.lineWidth = Math.max(3, H * .004);
      const r = b.k * (S.mode === 'tirer' && S.etape === 'vise' ? .14 : .22);
      g.beginPath(); g.ellipse(b.x, b.y, r, r * S35, 0, 0, TAU); g.stroke();
      if (S.mode === 'tirer' && S.etape === 'vise') { g.beginPath(); g.moveTo(b.x - r * 1.5, b.y); g.lineTo(b.x + r * 1.5, b.y); g.moveTo(b.x, b.y - r * 1.5 * S35); g.lineTo(b.x, b.y + r * 1.5 * S35); g.stroke(); }
    }
    g.restore();
    // la jauge d'élan, à droite du lanceur
    if (S.arme || S.vise.p > 0) {
      const q = proj(D.cercle[0] + .75, D.cercle[1], 0), hh = q.k * 1.3, w = q.k * .12;
      g.fillStyle = 'rgba(20,12,4,.55)'; g.beginPath(); g.roundRect(q.x, q.y - hh, w, hh, w / 2); g.fill();
      const gr = g.createLinearGradient(0, q.y, 0, q.y - hh); gr.addColorStop(0, '#5fd36a'); gr.addColorStop(.6, '#ffd23a'); gr.addColorStop(1, '#e8433a');
      g.fillStyle = gr; g.beginPath(); g.roundRect(q.x, q.y - hh * S.vise.p, w, hh * S.vise.p, w / 2); g.fill();
    }
  }
  function mesure() {
    if (!['mesure', 'score'].includes(S.etape) || !S.resultat || !S.resultat.lignes || !S.but) return;
    const R = S.resultat, n = S.etape === 'score' ? R.lignes.length : Math.min(R.lignes.length, Math.floor(S.tE / .5));
    const pb = proj(S.but.x, S.but.y, 0);
    R.lignes.slice(0, n).forEach((L, i) => {
      const pa = proj(L.b.x, L.b.y, 0), bon = R.comptent.includes(L);
      g.strokeStyle = bon ? COULEURS[L.b.P.slot] : 'rgba(255,255,255,.75)'; g.lineWidth = Math.max(2, H * .004);
      g.setLineDash(bon ? [] : [6, 6]);
      g.beginPath(); g.moveTo(pb.x, pb.y); g.lineTo(pa.x, pa.y); g.stroke(); g.setLineDash([]);
      if (bon) {
        const u = pa.k * .09;
        g.fillStyle = COULEURS[L.b.P.slot]; g.beginPath(); g.arc(pa.x, pa.y - pa.k * .32, u, 0, TAU); g.fill();
        g.fillStyle = '#fff'; g.font = `${u * 1.4}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(i + 1, pa.x, pa.y - pa.k * .31);
      }
    });
  }
  function etiquettes() {
    for (const P of P_) {
      const q = posP(P), p = proj(q.x + (P === S.courant && S.phase === 'jeu' ? MAIN : 0), q.y, 1.42);
      const fs = Math.max(12, Math.min(24, p.k * .1));
      const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts}`;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot];
      g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y - fs * .67);
      // les boules qui lui restent
      if (S.phase === 'jeu') for (let i = 0; i < S.nbBoules; i++) {
        const x = p.x - (S.nbBoules - 1) * fs * .45 + i * fs * .9, y = p.y + fs * .45;
        g.fillStyle = i < P.reste ? '#d9dde3' : 'rgba(255,255,255,.22)'; g.strokeStyle = '#1a0f33'; g.lineWidth = 2;
        g.beginPath(); g.arc(x, y, fs * .32, 0, TAU); g.fill(); g.stroke();
      }
      if (S.etape === 'score' && P.gain && S.resultat && S.resultat.P === P) {
        g.font = `${fs * 1.8}px 'Lilita One', sans-serif`; g.fillStyle = '#ffd36a';
        g.lineWidth = fs * .35; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round';
        const y = p.y - fs * 2.6 - Math.min(1, S.tE) * fs;
        g.strokeText(`+${P.gain}`, p.x, y); g.fillText(`+${P.gain}`, p.x, y);
      }
      g.globalAlpha = 1;
    }
  }
  function bandeau() {
    if (S.phase !== 'jeu') return;
    const u = H / 100;
    const txt = `MÈNE ${S.mene} / ${S.menes}`;
    g.font = `${u * 3.2}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 4;
    g.fillStyle = 'rgba(40,24,8,.72)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.6, tw, u * 5.4, u * 2.7); g.fill();
    g.fillStyle = '#fff4d6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.4);
    // ce qu'il se passe, en dessous
    let sous = '';
    if (S.etape === 'but' && S.courant) sous = `${S.courant.nom} lance le cochonnet`;
    else if (S.etape === 'vise' && S.courant) sous = `À ${S.courant.nom} de jouer · ${S.mode === 'tirer' ? 'TIRER' : 'POINTER'}`;
    else if (S.etape === 'mesure' || S.etape === 'score') sous = S.resultat && S.resultat.P ? `${S.resultat.P.nom} marque ${S.resultat.n} point${S.resultat.n > 1 ? 's' : ''}` : 'Personne ne marque';
    if (sous) {
      g.font = `800 ${u * 2.2}px Nunito, sans-serif`;
      const sw = g.measureText(sous).width + u * 3;
      g.fillStyle = 'rgba(40,24,8,.6)'; g.beginPath(); g.roundRect(W / 2 - sw / 2, u * 7.6, sw, u * 3.6, u * 1.8); g.fill();
      g.fillStyle = S.courant && ['vise', 'but'].includes(S.etape) ? '#fff' : '#ffd36a'; g.fillText(sous, W / 2, u * 9.45);
    }
    const reste = PATIENCE - S.tAttente;
    if (['vise', 'but'].includes(S.etape) && humain(S.courant) && reste < 6 && reste > 0) {
      g.font = `${u * 4}px 'Lilita One', sans-serif`; g.fillStyle = '#ff6a4a'; g.fillText(Math.ceil(reste), W / 2, u * 15);
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      const p = proj(b.x, b.y, .5), u = p.k * .05, a = Math.min(1, (2.2 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a;
      g.font = `${u * 3}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .9; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = '#fff'; g.fillText(b.txt, p.x, y);
      g.globalAlpha = 1;
    }
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Préparation du terrain…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (1.8 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .42); g.scale(k, k);
      g.font = `${u * (t.petit ? 7 : 10)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#3a2208'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0);
      g.restore();
    }
  }
  function poussiere(x, y, n) {
    for (let i = 0; i < n; i++) poussieres.push({ x, y, z: 0, vx: rnd(-.8, .8), vy: rnd(-.8, .8), vz: rnd(.3, 1.2), t: rnd(.4, .8), r: rnd(.03, .07) });
  }
  function effets(dt) {
    for (const q of poussieres) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.vz -= 3 * dt; q.t -= dt; }
    for (let i = poussieres.length - 1; i >= 0; i--) if (poussieres[i].t <= 0 || poussieres[i].z < 0) poussieres.splice(i, 1);
    for (const q of poussieres) { const p = proj(q.x, q.y, Math.max(0, q.z)); g.globalAlpha = Math.min(1, q.t * 2) * .5; g.fillStyle = '#e8d6b0'; g.beginPath(); g.arc(p.x, p.y, q.r * p.k, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    g.setTransform(Math.min(devicePixelRatio || 1, 2), 0, 0, Math.min(devicePixelRatio || 1, 2), 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    if (S.secousse > 0) g.translate(rnd(-1, 1) * S.secousse * 16, rnd(-1, 1) * S.secousse * 10);
    visee();
    // tout ce qui est posé, trié du fond vers l'avant (les boules, le cochonnet, les joueurs)
    const objets = [];
    for (const b of S.boules) if (!b.mort || b.tMort < 1.7) objets.push({ y: b.y, f: () => sprite(b) });
    if (S.but && (!S.but.mort || S.but.tMort < 1.7)) objets.push({ y: S.but.y, f: () => sprite(S.but) });
    for (const P of P_) { const q = posP(P); objets.push({ y: q.y, f: () => dessinerP(P) }); }
    objets.sort((a, b) => b.y - a.y).forEach((o) => o.f());
    mesure();
    etiquettes();
    bulles();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); if (IMG.pret && D) physique(dt); }
    scene();
    bandeau();
    titres();
    effets(dt);
  }
  // la salle d'attente : les joueurs au bord du terrain, quelques boules déjà jouées autour du cochonnet
  function vitrine() {
    P_ = joueurs.slice(0, 4).map((j) => nouveauP(j, j.slot, j.nom));
    S.courant = null; P_.forEach((P, i) => { P.place = i; });
    if (!D) return;
    S.but = { sorte: 'but', x: .15, y: 6.1, z: 0, vx: 0, vy: 0, r: D.rc, m: MASSE.but, rot: 0, pose: true };
    S.boules = [[-.2, 5.95, 0], [.4, 6.3, 1], [.05, 5.7, 2], [-.5, 6.6, 1], [.3, 5.85, 0]].map(([x, y, k], i) => (
      { sorte: 'boule', P: { slot: k }, x, y, z: 0, vx: 0, vy: 0, r: D.rb, m: 1, rot: i * 1.3, pose: true }));
  }

  // ----- boutons télé, clavier -----
  $('#pq-go').onclick = demarrer;
  document.querySelectorAll('#pq-salle [data-menes]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#pq-salle [data-menes]').forEach((x) => x.classList.toggle('on', x === b));
    S.menes = +b.dataset.menes; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (!P || P !== S.courant) return;
    if (e.code === 'Space' && !e.repeat && ['vise', 'but'].includes(S.etape) && S.jauge < 0) S.jauge = 0;
    if (e.code === 'KeyT' && S.etape === 'vise') { S.mode = S.mode === 'tirer' ? 'pointer' : 'tirer'; majManettes(); }
  });
  addEventListener('keyup', (e) => {
    touches.delete(e.code);
    if (!actif) return;
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space' && S.jauge >= 0) { S.jauge = -1; lancer(P, S.vise.x, S.vise.p); }
  });

  return {
    id: 'petanque',
    debug: { S, IMG, proj, get P() { return P_; }, lancer, mesurer, calme },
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
      joueurs.length = 0; confettis.length = 0; poussieres.length = 0; P_ = []; S.phase = 'salle'; S.courant = null; S.boules = []; S.but = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (d.t !== 'pq' || !P || S.phase !== 'jeu' || P !== S.courant) return;
      if (d.a === 'mode' && S.etape === 'vise' && ['pointer', 'tirer'].includes(d.m)) { S.mode = d.m; majManettes(); }
      else if (d.a === 'arme' && ['vise', 'but'].includes(S.etape)) { S.vise = { x: borne(+d.x || 0, -1, 1), p: borne(+d.p || 0, 0, 1) }; S.arme = S.vise.p > 0; S.tAttente = Math.min(S.tAttente, PATIENCE - 8); }
      else if (d.a === 'lance') lancer(P, +d.x || 0, +d.p || 0);
    },
  };
}
