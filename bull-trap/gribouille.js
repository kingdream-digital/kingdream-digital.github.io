// GRIBOUILLE ! : un atelier d'artiste de nuit (rendu dans Blender), une toile géante sur un chevalet.
// À tour de rôle, un joueur choisit un mot sur son téléphone et le dessine du bout du doigt : le dessin
// apparaît en direct sur la toile de la télé. Les autres tapent leur réponse au clavier du téléphone.
// Plus on trouve vite, plus on marque ; le dessinateur marque pour chaque joueur qui trouve.
// Les accents, les majuscules, les articles et le pluriel ne comptent pas ; « Presque ! » quand on y est presque.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';
import { MOTS } from './gribouille_mots.js?v=1';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const TW = 1200, TH = 900;            // la toile en pixels (4:3) ; les téléphones envoient des points de 0 à 1000 × 0 à 750
const T_CHOIX = 12, T_REVELE = 5.5;
const NIVEAUX = [['facile', 1], ['moyen', 1.25], ['dur', 1.5]];
const PERSO = { jeu: 'gribouille' };
// les places : les devineurs à gauche et à droite du chevalet, le dessinateur sur l'estrade
const PLACES = [[-3.35, 1.5], [-2.3, .9], [3.95, .62]];

// ----- les mots -----
export function normaliser(s) {
  let t = String(s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  t = t.replace(/[^a-z0-9]+/g, ' ').trim();
  t = t.replace(/^(le|la|les|l|un|une|des|du|de|d) /, '');
  return t.split(' ').map((m) => (m.length > 3 ? m.replace(/[sx]$/, '') : m)).join('');
}
function ecart(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// 'oui', 'presque' ou 'non'
export function comparer(essai, mot) {
  const e = normaliser(essai); if (!e) return 'non';
  const formes = mot.split('|').map(normaliser);
  if (formes.includes(e)) return 'oui';
  for (const f of formes) {
    const tol = f.length >= 8 ? 2 : f.length >= 4 ? 1 : 0;
    if (tol && ecart(e, f) <= tol) return 'presque';
  }
  return 'non';
}
const affiche = (mot) => mot.split('|')[0];

function sonOsc(f, f2, vol, dur, type = 'sine', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SONS = {
  trouve: (k) => { [659, 784, 1046].forEach((f, i) => sonOsc(f * (1 + k * .06), f * (1 + k * .06), .18, .16, 'triangle', i * .07)); },
  faux: () => sonOsc(240, 200, .07, .12, 'square'),
  presque: () => { sonOsc(520, 620, .12, .12, 'triangle'); sonOsc(620, 540, .1, .14, 'triangle', .1); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
  revele: () => { sonOsc(392, 392, .16, .18, 'triangle'); sonOsc(523, 523, .16, .3, 'triangle', .15); },
  trait: () => sonOsc(rnd(900, 1300), rnd(700, 900), .015, .05, 'sine'),
};
habiller('gribouille', SONS, { trouve: (k = 0) => ({ vit: 1 + k * .06 }), trait: () => ({ vol: .35, ecart: 90 }), tic: () => ({ vol: .6 }) });

// ----- un petit dessin pour la salle d'attente : une maison, un arbre et un soleil -----
function demo() {
  const L = [];
  const seg = (c, e, pts) => L.push({ c, e, p: pts.flat() });
  const cercle = (cx, cy, r, n = 26) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos(i / n * TAU) * r, cy + Math.sin(i / n * TAU) * r]);
  seg('#3ddc84', 10, [[40, 640], [960, 640]]);
  seg('#e8433a', 9, [[300, 640], [300, 420], [560, 420], [560, 640], [300, 640]]);
  seg('#8b3dff', 9, [[270, 430], [430, 290], [590, 430]]);
  seg('#6a3e22', 9, [[400, 640], [400, 540], [460, 540], [460, 640]]);
  seg('#36e3ff', 7, [[330, 460], [380, 460], [380, 510], [330, 510], [330, 460]]);
  seg('#36e3ff', 7, [[480, 460], [530, 460], [530, 510], [480, 510], [480, 460]]);
  seg('#6a3e22', 12, [[770, 640], [770, 480]]);
  seg('#3ddc84', 10, cercle(770, 420, 80));
  seg('#ffc21a', 10, cercle(160, 150, 60));
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; seg('#ffc21a', 8, [[160 + Math.cos(a) * 85, 150 + Math.sin(a) * 85], [160 + Math.cos(a) * 120, 150 + Math.sin(a) * 120]]); }
  seg('#ff3fb4', 8, [[640, 150], [680, 120], [720, 150]]);
  seg('#ff3fb4', 8, [[720, 120], [750, 95], [780, 120]]);
  return L;
}
const DEMO = demo();

export function creerGribouille(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#2a1640 center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  // la toile : le dessin, gardé à sa propre taille
  const toile = document.createElement('canvas'); toile.width = TW; toile.height = TH;
  const gt = toile.getContext('2d');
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
  const rectToile = () => ({ x: ox + D.toile.x * ech, y: oy + D.toile.y * ech, w: D.toile.w * ech, h: D.toile.h * ech });

  const IMG = { pret: false, erreur: '' };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    chargement = fetch('gribouille/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(gribouille/fond.jpg?v=1)';
      return new Promise((ok, ko) => { const i = new Image(); i.onload = ok; i.onerror = () => ko(new Error('fond')); i.src = 'gribouille/fond.jpg?v=1'; });
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de l\'atelier introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, tours: 1, duree: 80, tour: 0, nbTours: 0, ordre: [],
    dessinateur: null, choix: [], mot: '', niv: 0, devoile: [], reste: 0, texte: null, fil: [], bulles: [],
    demo: 0, finDans: -1, tTic: 0,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  const traits = [];               // les traits du dessin en cours : { id, c, e, p: [x, y, …] } (coordonnées de 0 à 1000)
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#gb-salle'), clavier = $('#gb-clavier');

  function nouveauP(j) {
    return { j, slot: j.slot, nom: j.nom, pts: 0, gain: 0, trouve: false, rangTrouve: 0, place: 0, joie: 0, pouce: 0,
      st: { trouves: 0, devines: 0, essais: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  const devineurs = () => P_.filter((P) => P !== S.dessinateur);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') vitrine();
    else if (S.phase === 'jeu' && !pDe(j)) {             // on arrive en cours de partie : on devine dès ce tour
      const P = nouveauP(j); P_.push(P); placer(); S.ordre.push(P);
    }
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P && S.phase === 'jeu') {
      P_.splice(P_.indexOf(P), 1); S.ordre = S.ordre.filter((Q) => Q !== P);
      if (P_.length < 2) { terminer(); return; }
      placer();
      if (P === S.dessinateur && S.etape !== 'revele') finTour(true);
      else verifierFin();
    } else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    const n = joueurs.length;
    $('#gb-go').disabled = n < 2;
    $('#gb-format').textContent = !n ? 'En attente des joueurs…' : n < 2 ? 'Il faut au moins 2 joueurs : un qui dessine, un qui devine.' : `${n} joueurs · chacun dessine ${S.tours} fois`;
    const P = P_.find((Q) => Q.j && Q.j.souris);
    clavier.style.display = S.phase === 'jeu' && P && (P !== S.dessinateur ? S.etape === 'dessin' && !P.trouve : S.etape === 'choix') ? 'flex' : 'none';
    if (clavier.style.display === 'flex') {
      const ch = P === S.dessinateur;
      $('#gb-cl-txt').style.display = ch ? 'none' : '';
      $('#gb-cl-info').textContent = ch ? 'Choisissez le mot avec les touches 1, 2 ou 3, puis dessinez à la souris sur la toile.' : 'Tapez votre réponse puis Entrée :';
    }
  }
  function indice() {
    const m = affiche(S.mot);
    return [...m].map((c, i) => (/[a-zà-ÿœæ]/i.test(c) ? (S.devoile.includes(i) ? c.toUpperCase() : '_') : c === ' ' ? '  ' : c)).join(' ').replace(/ {3,}/g, '   ');
  }
  const nbLettres = () => [...affiche(S.mot)].filter((c) => /[a-zà-ÿœæ]/i.test(c)).length;
  function ecran(j) {
    const P = pDe(j);
    const role = S.phase !== 'jeu' ? '' : !P ? 'spectateur' : P === S.dessinateur ? 'dessin' : 'devine';
    const d = {
      t: 'ecran', jeu: 'gribouille', phase: S.phase, etape: S.etape, role, nb: joueurs.length,
      pts: P ? P.pts : 0, tour: S.tour, nbTours: S.nbTours, reste: Math.ceil(S.reste), duree: S.duree,
      dessinateur: S.dessinateur ? S.dessinateur.nom : '', trouve: !!(P && P.trouve), gain: P ? P.gain : 0,
    };
    if (role === 'dessin' && S.etape === 'choix') d.choix = S.choix.map((c, i) => ({ mot: affiche(c), niv: NIVEAUX[i][0] }));
    if (role === 'dessin' && S.etape === 'dessin') d.mot = affiche(S.mot);
    if (S.etape === 'dessin' && role !== 'dessin') { d.indice = indice(); d.lettres = nbLettres(); }
    if (S.etape === 'revele') d.mot = affiche(S.mot);
    return d;
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'gb', ev, ...x }); };

  // ----- la partie -----
  function placer() {
    // le dessinateur sur l'estrade, les autres à leurs places
    let k = 0;
    for (const P of P_) P.place = P === S.dessinateur ? -1 : k++;
  }
  function demarrer() {
    if (joueurs.length < 2) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.map((j) => nouveauP(j));
    S.ordre = [...P_]; for (let i = S.ordre.length - 1; i > 0; i--) { const k = Math.floor(Math.random() * (i + 1)); [S.ordre[i], S.ordre[k]] = [S.ordre[k], S.ordre[i]]; }
    S.phase = 'jeu'; S.tour = 0; S.nbTours = S.ordre.length * S.tours; S.fil = []; S.bulles = [];
    S.dejaPris = new Set();
    nouveauTour();
  }
  function tirerMots() {
    return NIVEAUX.map(([niv]) => {
      const liste = MOTS[niv].filter((m) => !S.dejaPris.has(m));
      const m = pick(liste.length ? liste : MOTS[niv]); S.dejaPris.add(m); return m;
    });
  }
  function nouveauTour() {
    S.tour++;
    S.dessinateur = S.ordre[(S.tour - 1) % S.ordre.length];
    P_.forEach((P) => { P.trouve = false; P.rangTrouve = 0; P.gain = 0; P.joie = 0; P.pouce = 0; });
    placer();
    S.choix = tirerMots(); S.mot = ''; S.devoile = []; S.trouves = 0;
    effacer();
    S.etape = 'choix'; S.tE = 0; S.reste = T_CHOIX;
    S.texte = { txt: `${S.dessinateur.nom} dessine !`, c: COULEURS[S.dessinateur.slot], t: 0, petit: true };
    S.fil.push({ txt: `Tour ${S.tour}/${S.nbTours} : ${S.dessinateur.nom} choisit un mot…`, c: '#ffd36a' });
    SON.bip(520);
    majManettes();
  }
  function choisir(i) {
    if (S.etape !== 'choix') return;
    S.niv = borne(i | 0, 0, 2); S.mot = S.choix[S.niv];
    S.etape = 'dessin'; S.tE = 0; S.reste = S.duree; S.tTic = 0;
    S.texte = { txt: 'DEVINEZ !', c: '#ffd36a', t: 0 };
    S.fil.push({ txt: `${S.dessinateur.nom} dessine un mot de ${nbLettres()} lettres`, c: '#fff' });
    SON.bip(780);
    majManettes();
  }
  function essai(P, txt) {
    if (S.phase !== 'jeu' || S.etape !== 'dessin' || P === S.dessinateur || P.trouve) return;
    txt = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 40); if (!txt) return;
    P.st.essais++;
    const r = comparer(txt, S.mot);
    if (r === 'oui') {
      S.trouves++; P.trouve = true; P.rangTrouve = S.trouves; P.joie = 2.2; P.st.trouves++;
      const mult = NIVEAUX[S.niv][1];
      const gain = Math.round((50 + 200 * S.reste / S.duree + (S.trouves === 1 ? 50 : S.trouves === 2 ? 25 : 0)) * mult);
      P.gain = gain; P.pts += gain;
      const d = S.dessinateur, gd = Math.round(60 * mult);
      d.gain += gd; d.pts += gd; d.st.devines++; d.pouce = 1.4;
      S.fil.push({ txt: `${P.nom} a trouvé ! +${gain}`, c: '#3ddc84', fort: true });
      S.bulles.push({ P, txt: 'TROUVÉ !', c: '#3ddc84', t: 0 });
      SONS.trouve(S.trouves - 1);
      for (let i = 0; i < 40; i++) { const p = posP(P); confettis.push({ x: p.x, y: p.y - p.k * 1.6, vx: rnd(-500, 500), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#3ddc84', '#ffd36a', '#fff', COULEURS[P.slot]]), t: rnd(1.2, 2), s: rnd(5, 10) }); }
      signal(P, 'trouve', { gain });
      if (S.trouves === 1 && S.reste > 25) S.reste = Math.max(25, S.reste * .6);   // le premier a trouvé : on accélère
      majManettes();
      verifierFin();
    } else if (r === 'presque') {
      S.bulles.push({ P, txt: 'Presque !', c: '#ffa53a', t: 0 });
      S.fil.push({ txt: `${P.nom} y est presque…`, c: '#ffa53a' });
      SONS.presque();
      signal(P, 'presque', { txt });
    } else {
      S.bulles.push({ P, txt, c: '#fff', t: 0 });
      S.fil.push({ txt: `${P.nom} : ${txt}`, c: COULEURS[P.slot], essai: true });
      SONS.faux();
      signal(P, 'faux', { txt });
    }
    if (S.fil.length > 30) S.fil.splice(0, S.fil.length - 30);
  }
  function verifierFin() {
    if (S.etape === 'dessin' && devineurs().length && devineurs().every((P) => P.trouve)) finTour();
  }
  function finTour(abandon) {
    if (S.etape === 'revele') return;
    if (!S.mot) S.mot = S.choix[0];
    S.etape = 'revele'; S.tE = 0;
    const personne = !devineurs().some((P) => P.trouve);
    if (personne && S.dessinateur) S.dessinateur.triste = 1;
    S.texte = { txt: affiche(S.mot).toUpperCase(), c: '#ffd36a', t: 0, mot: true };
    S.fil.push({ txt: abandon ? `Le dessinateur est parti. Le mot était : ${affiche(S.mot)}` : personne ? `Personne n'a trouvé ! C'était : ${affiche(S.mot)}` : `C'était : ${affiche(S.mot)}`, c: '#ffd36a', fort: true });
    SONS.revele();
    majManettes();
  }
  function suite() {
    if (S.dessinateur) S.dessinateur.triste = 0;
    if (S.tour >= S.nbTours) terminer(); else nouveauTour();
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.pts - a.pts);
    const champion = classe[0];
    P_.forEach((P) => { P.joie = P === champion ? 99 : 0; P.triste = P !== champion; P.place = classe.indexOf(P); });
    S.dessinateur = null;
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'BRAVO !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.st.trouves} mot${P.st.trouves > 1 ? 's' : ''} trouvé${P.st.trouves > 1 ? 's' : ''} · ${P.st.devines} fois deviné`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Meilleur artiste avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- le dessin -----
  function effacer() { traits.length = 0; gt.clearRect(0, 0, TW, TH); }
  function tracer(t, i0) {
    const k = TW / 1000;
    gt.strokeStyle = t.c; gt.fillStyle = t.c; gt.lineWidth = t.e * k; gt.lineCap = 'round'; gt.lineJoin = 'round';
    gt.globalCompositeOperation = t.c === 'gomme' ? 'destination-out' : 'source-over';
    if (t.c === 'gomme') { gt.strokeStyle = '#000'; gt.fillStyle = '#000'; }
    const p = t.p;
    if (p.length === 2 && i0 === 0) { gt.beginPath(); gt.arc(p[0] * k, p[1] * k, t.e * k / 2, 0, TAU); gt.fill(); }
    else {
      gt.beginPath(); const s = Math.max(0, i0 - 2);
      gt.moveTo(p[s] * k, p[s + 1] * k);
      for (let i = s + 2; i < p.length; i += 2) gt.lineTo(p[i] * k, p[i + 1] * k);
      gt.stroke();
    }
    gt.globalCompositeOperation = 'source-over';
  }
  function retracer() { gt.clearRect(0, 0, TW, TH); for (const t of traits) tracer(t, 0); }
  const COUL_OK = /^#[0-9a-f]{6}$/i;
  function recevoirTrait(d) {
    if (S.phase !== 'jeu' || S.etape !== 'dessin') return;
    if (!Array.isArray(d.p) || d.p.length < 2 || d.p.length > 400) return;
    const p = d.p.map((v) => borne(+v || 0, 0, 1000));
    if (p.length % 2) p.pop();
    let t = traits.find((x) => x.id === d.id);
    if (!t) {
      if (traits.length > 600) return;
      t = { id: d.id, c: d.c === 'gomme' || COUL_OK.test(d.c) ? d.c : '#1a1420', e: borne(+d.e || 8, 2, 60), p: [] }; traits.push(t);
    }
    const i0 = t.p.length; t.p.push(...p);
    if (t.p.length > 6000) t.p.length = 6000;
    tracer(t, i0);
    if (Math.random() < .25) SONS.trait();
  }

  // la souris : choisir au clavier (1, 2, 3) et dessiner sur la toile
  let tSouris = null;
  cv.addEventListener('pointerdown', (e) => {
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (!P || P !== S.dessinateur || S.etape !== 'dessin' || !D) return;
    const r = rectToile();
    const x = (e.clientX - r.x) / r.w * 1000, y = (e.clientY - r.y) / r.h * 750;
    if (x < 0 || y < 0 || x > 1000 || y > 750) return;
    tSouris = { id: 's' + Date.now(), c: pick(['#1a1420', '#e8433a', '#2f7de1', '#3ddc84']) };
    recevoirTrait({ id: tSouris.id, c: tSouris.c, e: 9, p: [x, y] });
  });
  cv.addEventListener('pointermove', (e) => {
    if (!tSouris || !D) return;
    const r = rectToile();
    recevoirTrait({ id: tSouris.id, p: [(e.clientX - r.x) / r.w * 1000, (e.clientY - r.y) / r.h * 750] });
  });
  addEventListener('pointerup', () => { tSouris = null; });

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'choix') {
      S.reste = Math.max(0, T_CHOIX - S.tE);
      if (S.reste <= 0) choisir(0);
    } else if (S.etape === 'dessin') {
      S.reste = Math.max(0, S.reste - dt);
      // des lettres se dévoilent : à la moitié du temps, puis aux trois quarts
      const n = nbLettres(), ratio = S.reste / S.duree;
      const voulu = n < 4 ? 0 : (ratio < .5 ? 1 : 0) + (ratio < .25 && n >= 6 ? 1 : 0);
      if (S.devoile.length < voulu) {
        const m = affiche(S.mot), libres = [...m].map((c, i) => i).filter((i) => /[a-zà-ÿœæ]/i.test(m[i]) && !S.devoile.includes(i));
        if (libres.length) { S.devoile.push(pick(libres)); S.fil.push({ txt: 'Une lettre est dévoilée !', c: '#36e3ff' }); majManettes(); }
      }
      if (S.reste <= 10) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (S.reste <= 0) finTour();
    } else if (S.etape === 'revele') {
      if (S.tE >= T_REVELE) suite();
    }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 5; majManettes(); }     // l'heure se recale sur les téléphones
    animer(dt);
  }
  function animer(dt) {
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 2.4);
    for (const P of P_) { if (P.joie && P.joie < 90) P.joie = Math.max(0, P.joie - dt); P.pouce = Math.max(0, P.pouce - dt); }
    if (S.texte) { S.texte.t += dt; if (S.texte.t > (S.texte.mot ? T_REVELE : 1.6)) S.texte = null; }
  }

  // ----- dessin de la scène -----
  function posP(P) {
    if (P.place < 0) return proj(D.estrade[0], D.estrade[1], .16);
    if (S.phase === 'fin') {
      // le podium : les joueurs en ligne devant le chevalet, le premier au milieu
      const xs = [0, -1.25, 1.25, -2.5];
      return proj(xs[P.place] || 0, 1.05 + P.place * .08, 0);
    }
    const [x, y] = PLACES[P.place % PLACES.length];
    return proj(x, y + Math.floor(P.place / PLACES.length) * -.5, 0);
  }
  function cadre(P, d, vitrine) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const nom = (a, dir, f) => `${a}_${dir}_${String(f % nb(a)).padStart(2, '0')}`;
    const face = P.place < 0 || S.phase === 'fin';
    if (S.phase === 'fin') {
      if (P.joie) return nom('joie', 1, boucle('joie', .9, P.slot / 4));
      return nom('defaite', 1, boucle('defaite', 2, P.slot / 4));
    }
    if (P.place < 0) {
      if (P.triste && S.etape === 'revele') return nom('defaite', 1, boucle('defaite', 2));
      if (P.pouce) return nom('pouce', 0, Math.floor((1 - P.pouce / 1.4) * nb('pouce')));
      if (S.etape === 'choix' || vitrine) return nom('saluer', 0, boucle('saluer', 1.6));
      return nom('attente', 1, boucle('attente', 2.4, P.slot / 4));
    }
    if (P.joie) return nom('joie', 1, boucle('joie', .9, P.slot / 4));
    if (S.etape === 'revele' && !P.trouve) return nom('applaudir', 0, boucle('applaudir', .8, P.slot / 4));
    return nom('attente', face ? 1 : 0, boucle('attente', 2.4, P.slot / 4));
  }
  function dessinerP(P, vitrine) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, p = posP(P);
    g.save(); g.globalAlpha = .85;
    g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, p.k * .03);
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .3, p.k * .3 * S35, 0, 0, TAU); g.stroke();
    g.restore();
    const c = pl.c[cadre(P, d, vitrine)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
  }
  function etiquette(P) {
    const p = posP(P), t = { x: p.x, y: p.y - p.k * 1.62 };
    const fs = Math.max(11, Math.min(22, p.k * .085));
    const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts}`;
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(txt).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, t.x, t.y - fs * .67);
    if (P.place < 0 && S.phase === 'jeu') {
      g.font = `${fs * 1.05}px 'Lilita One', sans-serif`; g.fillStyle = '#ffd36a';
      g.lineWidth = fs * .3; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round';
      g.strokeText('LE DESSINATEUR', t.x, t.y - fs * 2.2); g.fillText('LE DESSINATEUR', t.x, t.y - fs * 2.2);
    }
    if (P.trouve && S.phase === 'jeu') {
      g.fillStyle = '#3ddc84'; g.beginPath(); g.arc(t.x + tw / 2, t.y - fs * 1.4, fs * .7, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = fs * .22; g.lineCap = 'round'; g.beginPath();
      g.moveTo(t.x + tw / 2 - fs * .3, t.y - fs * 1.4); g.lineTo(t.x + tw / 2 - fs * .05, t.y - fs * 1.15); g.lineTo(t.x + tw / 2 + fs * .35, t.y - fs * 1.65); g.stroke();
    }
  }
  function dessinerToile() {
    const r = rectToile();
    if (S.phase === 'salle') {
      // la démonstration : le dessin se trace, reste un moment, puis s'efface
      const tot = DEMO.reduce((a, t) => a + t.p.length / 2, 0), cyc = 11, u = (S.t % cyc) / 7;
      gt.clearRect(0, 0, TW, TH);
      let n = Math.floor(Math.min(1, u) * tot);
      for (const t of DEMO) {
        if (n <= 0) break;
        const k = Math.min(t.p.length / 2, n); n -= k;
        tracer({ c: t.c, e: t.e, p: t.p.slice(0, k * 2) }, 0);
      }
      g.globalAlpha = S.t % cyc > 10.4 ? Math.max(0, (cyc - S.t % cyc) / .6) : 1;
    }
    g.drawImage(toile, r.x, r.y, r.w, r.h);
    g.globalAlpha = 1;
    if (S.phase === 'jeu' && S.etape === 'choix') {
      g.fillStyle = '#1a0f33aa'; g.fillRect(r.x, r.y, r.w, r.h);
      const u = H / 100;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const D_ = S.dessinateur;
      if (D_ && !medaillon(g, D_.slot, 'joie', r.x + r.w / 2, r.y + r.h * .36, u * 7, COULEURS[D_.slot])) { g.fillStyle = COULEURS[D_.slot]; g.beginPath(); g.arc(r.x + r.w / 2, r.y + r.h * .36, u * 7, 0, TAU); g.fill(); }
      g.font = `${u * 5.2}px 'Lilita One', sans-serif`; g.fillStyle = '#fff';
      g.fillText(`${D_ ? D_.nom : ''} choisit un mot…`, r.x + r.w / 2, r.y + r.h * .62);
      g.font = `800 ${u * 2.4}px Nunito, sans-serif`; g.fillStyle = '#ffd36a';
      g.fillText(`Sur son téléphone · ${Math.ceil(S.reste)} s`, r.x + r.w / 2, r.y + r.h * .74);
    }
  }
  function bandeau() {
    if (S.phase !== 'jeu') return;
    const u = H / 100, r = rectToile();
    const cx = r.x + r.w / 2, y = r.y + r.h + u * 4.6;
    // l'indice (les tirets) et l'horloge, sous la toile
    let txt = '', sous = '';
    if (S.etape === 'dessin') { txt = indice(); sous = `${nbLettres()} lettres`; }
    else if (S.etape === 'revele') { txt = affiche(S.mot).toUpperCase(); sous = 'C\'était…'; }
    else if (S.etape === 'choix') { txt = '?'; sous = `Tour ${S.tour} sur ${S.nbTours}`; }
    g.font = `${u * 5}px 'Lilita One', sans-serif`;
    const tw = Math.max(u * 30, g.measureText(txt).width + u * 16);
    g.fillStyle = '#1a0f33e6'; g.beginPath(); g.roundRect(cx - tw / 2, y - u * 4, tw, u * 8, u * 4); g.fill();
    g.strokeStyle = S.etape === 'revele' ? '#ffd36a' : '#ff4fb4'; g.lineWidth = u * .35; g.stroke();
    g.fillStyle = S.etape === 'revele' ? '#ffd36a' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(txt, cx + u * 3, y + u * .3);
    g.font = `800 ${u * 1.7}px Nunito, sans-serif`; g.fillStyle = '#c9b8ff'; g.textAlign = 'right';
    g.fillText(sous, cx + tw / 2 - u * 2.4, y - u * 2.4);
    // l'horloge
    const hx = cx - tw / 2 + u * 4.2, rr = u * 3;
    const frac = S.etape === 'dessin' ? S.reste / S.duree : S.etape === 'choix' ? S.reste / T_CHOIX : 0;
    const urgent = S.etape === 'dessin' && S.reste <= 10;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, y, rr, 0, TAU); g.fill();
    g.fillStyle = urgent ? '#e8433a' : '#8b3dff'; g.beginPath(); g.moveTo(hx, y); g.arc(hx, y, rr * .86, -Math.PI / 2, -Math.PI / 2 + TAU * frac); g.closePath(); g.fill();
    g.font = `${u * 2.3}px 'Lilita One', sans-serif`; g.textAlign = 'center';
    g.lineWidth = u * .5; g.strokeStyle = '#1a0f33'; g.strokeText(Math.ceil(S.reste) + '', hx, y + u * .2);
    g.fillStyle = '#fff'; g.fillText(Math.ceil(S.reste) + '', hx, y + u * .2);
    // le fil des réponses
    const lignes = S.fil.slice(-4), fy = y + u * 5.4, lh = u * 2.6;
    g.font = `800 ${u * 1.9}px Nunito, sans-serif`;
    const fw = Math.max(tw, u * 44);
    g.fillStyle = '#1a0f33bb'; g.beginPath(); g.roundRect(cx - fw / 2, fy, fw, lh * lignes.length + u * 1.2, u * 1.6); g.fill();
    lignes.forEach((l, i) => {
      g.fillStyle = l.c; g.textAlign = 'center';
      g.font = `${l.fort ? 900 : 800} ${u * 1.9}px Nunito, sans-serif`;
      let t = l.txt; while (g.measureText(t).width > fw - u * 3 && t.length > 4) t = t.slice(0, -2);
      g.fillText(t === l.txt ? t : t + '…', cx, fy + u * .6 + lh * (i + .5));
    });
  }
  function bulles() {
    const u = H / 100;
    for (const b of S.bulles) {
      if (!P_.includes(b.P)) continue;
      const p = posP(b.P), a = Math.min(1, (2.4 - b.t) * 3), y = p.y - p.k * 2.0 - b.t * u * 1.2;
      g.globalAlpha = a;
      g.font = `900 ${u * 2.5}px Nunito, sans-serif`;
      let t = b.txt.length > 18 ? b.txt.slice(0, 17) + '…' : b.txt;
      const tw = g.measureText(t).width + u * 3;
      g.fillStyle = b.c === '#fff' ? '#fff' : '#1a0f33'; g.beginPath(); g.roundRect(p.x - tw / 2, y - u * 2.3, tw, u * 4.2, u * 2); g.fill();
      g.beginPath(); g.moveTo(p.x - u, y + u * 1.8); g.lineTo(p.x, y + u * 3.2); g.lineTo(p.x + u, y + u * 1.8); g.fill();
      g.fillStyle = b.c === '#fff' ? '#1a0f33' : b.c; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, p.x, y - u * .15);
      g.globalAlpha = 1;
    }
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Préparation de l\'atelier…', W / 2, H / 2); return;
    }
    if (S.phase === 'jeu') {
      // le tour, en haut à droite
      const txt = `Tour ${S.tour}/${S.nbTours}`;
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      const tw = g.measureText(txt).width + u * 3;
      g.fillStyle = '#1a0f33d9'; g.beginPath(); g.roundRect(W - tw - u * 2, u * 2, tw, u * 5, u * 2.5); g.fill();
      g.fillStyle = '#ffd36a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W - tw / 2 - u * 2, u * 4.6);
    }
    if (S.texte && !S.texte.mot) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (1.6 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .42); g.scale(k, k);
      g.font = `${u * (t.petit ? 7 : 10)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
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
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    dessinerToile();
    const vit = S.phase === 'salle';
    [...P_].sort((a, b) => posP(a).y - posP(b).y).forEach((P) => dessinerP(P, vit));
    P_.forEach(etiquette);
    bulles();
    bandeau();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); }
    scene();
    titres();
    effets(dt);
  }
  // en salle d'attente : les joueurs arrivés attendent devant le chevalet, le premier sur l'estrade
  function vitrine() {
    P_ = joueurs.map((j) => nouveauP(j));
    S.dessinateur = P_[0] || null; placer(); S.dessinateur = null;
    effacer();
  }

  // ----- boutons télé -----
  $('#gb-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#gb-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#gb-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle();
  });
  seg('tours', (v) => { S.tours = v; });
  seg('duree', (v) => { S.duree = v; });
  $('#gb-cl-txt').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const P = P_.find((Q) => Q.j && Q.j.souris); if (P) essai(P, e.target.value);
    e.target.value = '';
    majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif || e.repeat || e.target.tagName === 'INPUT') return;
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && P === S.dessinateur && S.etape === 'choix' && ['1', '2', '3'].includes(e.key)) choisir(+e.key - 1);
  });

  return {
    id: 'gribouille',
    debug: { S, IMG, proj, get P() { return P_; }, essai, choisir, recevoirTrait, finTour, comparer, normaliser, traits },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = []; S.fil = []; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; clavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.dessinateur = null; effacer();
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (d.t !== 'gb' || !P || S.phase !== 'jeu') return;
      if (P === S.dessinateur) {
        if (d.a === 'choix') choisir(d.i);
        else if (d.a === 'trait') recevoirTrait(d);
        else if (d.a === 'annuler' && S.etape === 'dessin') { traits.pop(); retracer(); }
        else if (d.a === 'effacer' && S.etape === 'dessin') effacer();
        else if (d.a === 'passer' && S.etape === 'dessin') finTour();
      } else if (d.a === 'mot') essai(P, d.txt);
    },
  };
}
