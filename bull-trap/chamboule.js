// CHAMBOULE-TOUT : le stand de fête foraine (rendu dans Blender), une pyramide de boîtes de conserve
// sur la table, et chacun son tour au comptoir : 3 balles pour tout faire tomber. Sur le téléphone,
// on glisse le doigt pour viser, puis on le lance vers le haut d'un coup sec : plus le geste est vif,
// plus la balle part haut. Les pyramides changent à chaque tour (boîte dorée, boîtes en fonte qu'il
// faut toucher deux fois…). Les boîtes ont une vraie petite physique : elles volent, tournent, se
// renversent les unes les autres et tombent derrière la table.
// Le lanceur vient de la bibliothèque de gestes (même caméra orthographique que le décor), vu de dos.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / .75;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const GRAV = 9.8;
const BALLES = 3;                   // balles par tour
const PTS = { rouge: 1, bleu: 1, vert: 1, or: 3, fonte: 2 };
const PLEIN = 5;                    // bonus « carton plein » : toutes les boîtes en un tour
const D_UN_COUP = 3;                // et encore un bonus si c'est en une seule balle
const RC = .21;                     // rayon « de choc » d'une boîte qui vole (entre son rayon et sa demi-hauteur)
const MUR = 4.4;                    // le devant des étagères du fond : les boîtes y rebondissent
const T_LANCER = .62, LACHER = .46; // durée du geste, moment où la balle quitte la main
const PATIENCE = 20;                // un joueur qui ne lance pas : la balle part toute seule
const NIVEAUX = [
  { nom: 'Facile', err: .2, force: .16, pense: 1.5 },
  { nom: 'Normal', err: .11, force: .1, pense: 1.1 },
  { nom: 'Fort', err: .05, force: .05, pense: .8 },
];
// les personnages : le pack « chamboule » (gestes de la bibliothèque, vus de dos) quand il existe ;
// en attendant, ceux du SUMO (la poussée fait le lancer)
const PERSO = { jeu: 'chamboule', noms: {}, ppu: 120, echelle: 1.5 };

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
let dernierSon = 0;
const SONS = {
  // une boîte de conserve : un « tong » métallique, des harmoniques qui ne tombent pas juste
  tole: (f = 1, vol = 1) => {
    const now = performance.now(); if (now - dernierSon < 25) return; dernierSon = now;
    const b = rnd(520, 760) * f;
    sonOsc(b, b * .8, .16 * vol, .28, 'triangle'); sonOsc(b * 2.76, b * 2.2, .07 * vol, .18, 'sine'); sonOsc(b * 5.4, b * 4.6, .04 * vol, .1, 'sine');
    sonBruit(3600, 4, .22 * vol, .07);
  },
  pose: () => { sonBruit(1400, 2, .14, .06); sonOsc(260, 180, .07, .06, 'triangle'); },
  fonte: () => { sonOsc(170, 130, .45, .6, 'triangle'); sonOsc(470, 400, .12, .4, 'sine'); sonBruit(900, 3, .2, .1); },
  lancer: () => { sonBruit(1700, .7, .22, .28); sonOsc(260, 520, .05, .2, 'triangle'); },
  toile: () => { sonBruit(260, 1, .25, .18, 'lowpass'); },
  balle: () => { sonOsc(190, 120, .14, .08, 'sine'); sonBruit(500, 1.5, .12, .06, 'lowpass'); },
  rate: () => { sonOsc(330, 220, .12, .25, 'triangle'); sonOsc(250, 160, .12, .35, 'triangle', .22); },
};
habiller('chamboule', SONS, { tole: (f = 1, vol = 1) => ({ vit: f, vol, ecart: 25 }), pose: () => ({ vol: .6 }), balle: () => ({ vol: .7 }), rate: () => ({ vol: .7 }) });

export function creerChamboule(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#140a1e center/cover no-repeat';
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
  // la caméra orthographique du rendu (scene_chamboule.py)
  function proj(x, y, z) {
    return { x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - D.v0) * D.ppu) * ech, k: D.ppu * ech };
  }

  // ----- images -----
  const IMG = { pret: false, erreur: '', b: {} };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('chamboule/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(chamboule/fond.jpg?v=1)';
      const noms = ['table', 'balle'];
      for (const s of d.sortes) { noms.push(s + '_debout'); for (let k = 0; k < d.sprites.boite.couche; k++) noms.push(`${s}_couche${k}`); }
      return Promise.all([img('chamboule/fond.jpg?v=1'), ...noms.map((n) => img(`chamboule/${n}.webp?v=1`).then((i) => { IMG.b[n] = i; }))]);
    }).then(() => { IMG.pret = true; if (S.phase === 'salle') vitrine(); }).catch((e) => { IMG.erreur = 'Images du stand introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, tours: 3, niveau: 1, ordis: -1,
    tour: 0, qui: 0, balles: BALLES, vise: { x: 0, z: -.35 }, cible: { x: 0, z: -.35 }, jauge: -1,
    boites: [], balle: null, bulles: [], eclats: [], texte: null, sous: '', secousse: 0, tVol: 0, demo: false, tAttente: 0,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#ct-salle'), aideClavier = $('#ct-souris');
  const touches = new Set();

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, x: 0, lance: -1, lache: false, humeur: '', tHumeur: 0, alpha: 1,
      score: 0, pts: 0, tirs: 0, st: { boites: 0, pleins: 0, ors: 0, rates: 0 }, ia: { t: 0, x: 0, z: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  const actuel = () => P_[S.qui];
  const humain = (P) => P && P.j && (P.j.actif || P.j.souris);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') majOrdisDefaut();
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    for (const P of P_) if (P.j === j) { P.j = null; P.nom = 'Ordi'; }
    if (S.phase === 'jeu' && !P_.some((P) => P.j)) terminer();
    if (S.phase === 'salle') majOrdisDefaut();
    majSalle(); majManettes();
  }
  function majOrdisDefaut() {
    const n = joueurs.length;
    S.ordis = n <= 1 ? 1 : 0;
    document.querySelectorAll('#ct-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#ct-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#ct-format').textContent = !n ? 'En attente des joueurs…' : `${tot} lanceur${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''} · ${S.tours} tours de ${BALLES} balles`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j), A = S.phase === 'jeu' ? actuel() : null;
    const monTour = !!(A && P && A === P);
    const etape = S.phase !== 'jeu' ? S.phase : !P ? 'regarde' : monTour ? (S.etape === 'vise' ? 'vise' : S.etape === 'annonce' ? 'annonce' : 'vol') : 'attend';
    return {
      t: 'ecran', jeu: 'chamboule', phase: S.phase, etape, nb: joueurs.length,
      score: P ? P.score : 0, pts: P ? P.pts : 0, balles: monTour ? S.balles : BALLES, tour: S.tour, tours: S.tours,
      actuel: A ? A.nom : '', actuelSlot: A ? A.slot : -1,
      classement: [...P_].sort((a, b) => b.score - a.score).map((Q) => ({ nom: Q.nom, slot: Q.slot, score: Q.score })),
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P && P.j && P.j.actif && !S.demo) hote.envoyer(P.j, { t: 'ct', ev, ...x }); }

  // ----- les pyramides -----
  function pyramide(tour) {
    const L = [], pas = 2 * D.br + .025;
    const coul = (r, i) => ['rouge', 'bleu', 'vert'][(r + i) % 3];
    const tas = (cx, rangs, sorte) => {
      let avant = [];
      rangs.forEach((n, r) => {
        const ici = [];
        for (let i = 0; i < n; i++) {
          const x = cx + (i - (n - 1) / 2) * pas + rnd(-.006, .006);
          ici.push(L.length);
          L.push({ x, r, sorte: sorte(r, i, n), sup: avant.filter((k) => Math.abs(L[k].x - x) < pas * .8) });
        }
        avant = ici;
      });
    };
    const k = (tour - 1) % 4;
    if (k === 0) tas(0, [3, 2, 1], coul);
    else if (k === 1) tas(0, [4, 3, 2, 1], (r, i) => (r === 3 ? 'or' : coul(r, i)));
    else if (k === 2) {
      const s = (r, i) => (r === 2 ? 'or' : r === 0 && i === 1 ? 'fonte' : coul(r, i));
      tas(-1.15, [3, 2, 1], s); tas(1.15, [3, 2, 1], s);
    } else tas(0, [5, 4, 3, 2, 1], (r, i, n) => (r === 4 ? 'or' : r === 0 && (i === 0 || i === n - 1) ? 'fonte' : r === 2 && i === 1 ? 'or' : coul(r, i)));
    return L.map((b, i) => ({
      i, sorte: b.sorte, sup: b.sup, etat: 'debout', x: b.x, y: D.yb, z: D.table.z + b.r * D.bh + D.bh / 2,
      vx: 0, vy: 0, vz: 0, ang: 0, w: 0, hp: b.sorte === 'fonte' ? 2 : 1, wob: 0, chute: -1, couche: 0, sol: D.table.z,
      nait: .12 * b.r + rnd(0, .05), compte: false,
    }));
  }
  const debout = () => S.boites.filter((b) => b.etat === 'debout');

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length || !IMG.pret) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    const n = Math.min(Math.max(0, S.ordis), libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    S.phase = 'jeu'; S.demo = false; S.tour = 1; S.qui = 0;
    placer();
    nouveauTour();
  }
  // les joueurs qui attendent leur tour se tiennent de part et d'autre du comptoir
  function placer() {
    const A = actuel(), cotes = [-3.35, 3.35, -2.55, 2.55];
    let k = 0;
    for (const P of P_) P.x = P === A ? 0 : cotes[k++ % 4];
  }
  function nouveauTour() {
    const A = actuel();
    S.boites = pyramide(S.tour); S.balle = null; S.balles = BALLES; S.eclats = [];
    A.pts = 0; A.tirs = 0; A.lance = -1; A.humeur = ''; A.alpha = 0;
    S.vise = { x: 0, z: -.35 }; S.cible = { x: 0, z: -.35 }; S.jauge = -1; S.tAttente = 0;
    A.ia = { t: NIVEAUX[S.niveau].pense + rnd(0, .5), ...visee() };
    placer();
    S.etape = 'annonce'; S.tE = 0;
    if (!S.demo) {
      S.texte = { txt: `À ${A.nom.toUpperCase()} !`, c: COULEURS[A.slot], t: 0, dur: 1.5 };
      // l'aide une seule fois par joueur (elle passe sur le logo : pas tout le temps)
      S.sous = humain(A) && S.tour === 1 ? 'Glissez le doigt pour viser · lancez vers le haut d\'un coup sec' : '';
      SON.bip(620);
      signal(A, 'atoi');
    }
    majManettes();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function finDuTour() {
    const A = actuel();
    const toutes = debout().length === 0;
    let bonus = 0;
    if (toutes) { bonus = PLEIN + (A.tirs === 1 ? D_UN_COUP : 0); A.st.pleins++; }
    A.pts += bonus; A.score += A.pts;
    A.humeur = A.pts >= 4 || toutes ? 'joie' : A.pts === 0 ? 'defaite' : ''; A.tHumeur = 0;
    if (!S.demo) {
      if (toutes) {
        S.texte = { txt: A.tirs === 1 ? 'TOUT D\'UN COUP !' : 'CARTON PLEIN !', c: '#ffc21a', t: 0, dur: 2.2 };
        SON.fanfare(); SON.bravo(); S.secousse = .25;
        for (let i = 0; i < 90; i++) confettis.push({ x: W / 2 + rnd(-W * .2, W * .2), y: H * .35, vx: rnd(-700, 700), vy: rnd(-1000, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff3fb4', '#ffc21a', '#5fd6f7', '#8b3dff', COULEURS[A.slot], '#fff']), t: rnd(1.6, 2.6), s: rnd(6, 12) });
        signal(A, 'plein', { bonus });
      } else {
        S.texte = { txt: A.pts ? `+${A.pts} POINT${A.pts > 1 ? 'S' : ''}` : 'AUCUNE BOÎTE…', c: A.pts ? COULEURS[A.slot] : '#fff', t: 0, petit: true, dur: 2 };
        if (!A.pts) SONS.rate(); else SON.coin();
      }
      S.sous = '';
    }
    etape('bilan');
  }
  function suivant() {
    if (S.demo) { nouveauTour(); return; }
    S.qui++;
    if (S.qui >= P_.length) { S.qui = 0; S.tour++; }
    if (S.tour > S.tours) { terminer(); return; }
    nouveauTour();
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.score - a.score || b.st.pleins - a.st.pleins || b.st.boites - a.st.boites);
    const champion = classe[0];
    if (!champion) { majManettes(); return; }
    champion.humeur = 'joie';
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff3fb4', '#ffc21a', '#5fd6f7', '#8b3dff', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffc21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.score, affiche: `${P.score} pt${P.score > 1 ? 's' : ''}`, detail: `${P.st.boites} boîte${P.st.boites > 1 ? 's' : ''} · ${P.st.pleins} carton${P.st.pleins > 1 ? 's' : ''} plein${P.st.pleins > 1 ? 's' : ''}` });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Roi du chamboule-tout avec ${P.score} points !` : `${P.score} points · ${P.st.boites} boîte${P.st.boites > 1 ? 's' : ''} renversée${P.st.boites > 1 ? 's' : ''}` });
      });
      hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- viser et lancer -----
  // la visée va de -1 à 1 (gauche-droite, bas-haut) ; elle couvre la table et la pyramide
  const viseX = (x) => x * 1.7;
  const viseZ = (z) => D.table.z + .12 + (z + 1) / 2 * 1.9;
  function visee() {
    // l'ordinateur vise le bas de la pyramide (là où ça s'écroule le mieux), un peu au hasard
    const L = debout(); if (!L.length) return { x: 0, z: -.5 };
    const zmin = Math.min(...L.map((b) => b.z)), bas = L.filter((b) => b.z < zmin + .05);
    const fonte = bas.filter((b) => b.sorte !== 'fonte');
    const c = pick(fonte.length ? fonte : bas);
    const voisin = bas.filter((b) => Math.abs(b.x - c.x) < .35);
    const cx = voisin.reduce((s, b) => s + b.x, 0) / voisin.length;
    return { x: borne(cx / 1.7, -1, 1), z: borne(((zmin + rnd(-.05, .1)) - D.table.z - .12) / 1.9 * 2 - 1, -1, 1) };
  }
  function peutViser(P) { return S.phase !== 'fin' && S.etape === 'vise' && actuel() === P && P.lance < 0; }
  function lancer(P, x, z, p) {
    if (!peutViser(P) || S.balles <= 0) return false;
    S.cible = { x: borne(x, -1, 1), z: borne(z, -1, 1) }; S.vise = { ...S.cible };
    P.lance = 0; P.lache = false; P.force = borne(p, 0, 1); S.jauge = -1;
    etape('lancer');
    signal(P, 'force', { p: Math.round(P.force * 100) });
    return true;
  }
  function lacher(P) {
    const p = P.force;
    // la force : trop mou, la balle tombe court ; trop fort, elle part haut
    const tx = viseX(S.cible.x) + gauss() * .03 * (1 + Math.abs(p - .62) * 4);
    const tz = viseZ(S.cible.z) + (p - .62) * 1.7 + gauss() * .03;
    const h = { x: P.x + .28, y: .6, z: 1.35 };
    const tau = borne(.6 - (p - .62) * .3, .42, .78);
    S.balle = { x: h.x, y: h.y, z: h.z, vx: (tx - h.x) / tau, vy: (D.yb - h.y) / tau, vz: (tz - h.z) / tau + .5 * GRAV * tau,
      t: 0, touche: false, repos: 0, a: 1 };
    S.balles--; P.tirs++; S.tVol = 0;
    SONS.lancer();
    majManettes();
  }

  // ----- la physique -----
  function compter(b) {
    if (b.compte || S.demo) { b.compte = true; return; }
    b.compte = true;
    const A = actuel(), v = PTS[b.sorte];
    A.pts += v; A.st.boites++; if (b.sorte === 'or') A.st.ors++;
    S.bulles.push({ x: b.x, y: b.y, z: b.z + .25, txt: `+${v}`, c: b.sorte === 'or' ? '#ffc21a' : b.sorte === 'fonte' ? '#ff8a1a' : '#fff', t: 0, gros: v > 1 });
    signal(A, 'touche', { pts: A.pts });
  }
  function liberer(b, vx, vy, vz, w) {
    if (b.etat === 'debout') compter(b);
    b.etat = 'vol'; b.vx = vx; b.vy = vy; b.vz = vz; b.w = w ?? rnd(-1, 1) * 9;
  }
  function choc(b, vx, vy, vz, f, parBalle) {
    // f : la force du coup (m/s). Une boîte en fonte encaisse un premier coup sans tomber.
    if (b.etat === 'debout' && b.sorte === 'fonte' && b.hp > 1) {
      if (parBalle || f > 4.5) { b.hp--; b.wob = 1; SONS.fonte(); S.bulles.push({ x: b.x, y: b.y, z: b.z + .3, txt: 'TOC !', c: '#ff8a1a', t: 0 }); }
      else b.wob = Math.max(b.wob, .5);
      return false;
    }
    liberer(b, vx, vy, vz, (vx >= 0 ? -1 : 1) * rnd(5, 13));
    SONS.tole(b.sorte === 'or' ? 1.25 : 1, borne(f / 6, .4, 1));
    return true;
  }
  function majBoites(dt) {
    const T = D.table;
    for (const b of S.boites) {
      if (b.nait > 0) { b.nait -= dt; continue; }
      b.wob = Math.max(0, b.wob - dt * 1.6);
      if (b.etat === 'debout') {
        // plus de boîte dessous : elle bascule du côté vide
        if (b.chute < 0 && b.sup.some((k) => S.boites[k].etat !== 'debout')) b.chute = .05 + rnd(0, .05);
        if (b.chute >= 0) {
          b.chute -= dt;
          if (b.chute < 0) {
            const vide = b.sup.filter((k) => S.boites[k].etat !== 'debout').map((k) => S.boites[k]);
            const dx = vide.length ? Math.sign(vide[0].x - b.x) || pick([-1, 1]) : pick([-1, 1]);
            const tous = vide.length === b.sup.length;
            liberer(b, dx * rnd(.3, .9) * (tous ? .5 : 1), rnd(.1, .7), tous ? 0 : rnd(.2, .6), -dx * rnd(4, 9));
          }
        }
        continue;
      }
      if (b.etat !== 'vol') continue;
      b.vz -= GRAV * dt;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.ang += b.w * dt;
      const surTable = b.x > T.x0 - .04 && b.x < T.x1 + .04 && b.y > T.y0 - .03 && b.y < T.y1 + .03;
      const sol = surTable && b.z > T.z - .1 ? T.z : 0;
      b.sol = sol;
      if (b.z - RC < sol) {
        const fort = b.vz < -1.4;
        b.z = sol + RC; b.vz = -b.vz * .3; b.vx *= .72; b.vy *= .72; b.w = b.w * .55 + b.vx * 3;
        if (fort) SONS.pose();
        if (Math.hypot(b.vx, b.vy) < .45 && Math.abs(b.vz) < .7) {
          b.etat = 'couche'; b.z = sol + D.br; b.vx = b.vy = b.vz = 0;
          b.couche = (4 + Math.round(rnd(-2.4, 2.4)) + 8) % 8;
        }
      }
      if (b.y > MUR) { b.y = MUR; b.vy = -Math.abs(b.vy) * .3; SONS.toile(); }
      if (b.y < 1.05) { b.y = 1.05; b.vy = Math.abs(b.vy) * .3; }
      if (Math.abs(b.x) > 4.1) { b.x = Math.sign(b.x) * 4.1; b.vx = -b.vx * .4; }
      // une boîte qui vole en renverse une autre
      // (seulement si elle file à l'horizontale : une boîte qui tombe juste ne renverse pas ses voisines)
      const v = Math.hypot(b.vx, b.vy, b.vz), vh = Math.hypot(b.vx, b.vy);
      if (vh > 1.1) for (const o of S.boites) {
        if (o === b || o.nait > 0 || (o.etat !== 'debout' && o.etat !== 'couche')) continue;
        // le contact : plus près que deux rayons (les voisines de la pyramide ne se touchent pas tout à fait),
        // et seulement si elle fonce vers l'autre
        const dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z, d = Math.hypot(dx, dy, dz * .8);
        if (d < 2 * D.br - .02 && (b.vx * dx + b.vy * dy + b.vz * dz) / (d || 1) > 1.0) {
          const nx = dx / (d || 1);
          if (o.etat === 'couche') { o.etat = 'vol'; o.vx = b.vx * .5 + nx; o.vy = b.vy * .5; o.vz = 1.2; o.w = rnd(-8, 8); }
          else choc(o, b.vx * .45 + nx * .5 + rnd(-.3, .3), b.vy * .45 + rnd(0, .4), b.vz * .3 + rnd(.3, 1.0), v, false);
          b.vx *= .4; b.vy *= .4;
        }
      }
    }
  }
  function majBalle(dt) {
    const B = S.balle; if (!B) return;
    const T = D.table, r = D.balle;
    B.t += dt;
    if (B.repos > 0) { B.repos += dt; B.a = Math.max(0, 1 - (B.repos - .6) / .4); if (B.repos > 1) S.balle = null; return; }
    B.vz -= GRAV * dt;
    const n = Math.ceil(Math.hypot(B.vx, B.vy, B.vz) * dt / .05);     // plusieurs petits pas : la balle ne traverse rien
    for (let s = 0; s < n; s++) {
      const h = dt / n;
      B.x += B.vx * h; B.y += B.vy * h; B.z += B.vz * h;
      for (const b of S.boites) {
        if (b.nait > 0) continue;
        let touche = false, f = Math.hypot(B.vx, B.vy, B.vz);
        if (b.etat === 'debout') {
          touche = Math.hypot(B.x - b.x, B.y - b.y) < D.br + r && Math.abs(B.z - b.z) < D.bh / 2 + r * .6;
        } else touche = Math.hypot(B.x - b.x, B.y - b.y, B.z - b.z) < RC + r;
        if (!touche) continue;
        if (b.etat === 'debout') {
          const tombe = choc(b, B.vx * .42 + (b.x - B.x) * 3 + rnd(-.3, .3), B.vy * .5, B.vz * .25 + rnd(.6, 1.6), f, true);
          if (tombe) { B.vx *= .55; B.vy *= .32; B.vz *= .5; } else { B.vy = -Math.abs(B.vy) * .3; B.vx *= .5; }
          B.y = Math.min(B.y, b.y - D.br - r - .005);
          S.secousse = Math.max(S.secousse, .06);
          if (!B.touche) { B.touche = true; }
        } else {
          if (b.etat === 'couche') { b.etat = 'vol'; b.vz = 1; }
          b.vx += B.vx * .4; b.vy += B.vy * .4; b.vz += .8; b.w += rnd(-6, 6);
          B.vx *= .6; B.vy *= .5; SONS.tole(1, .5);
          B.x -= B.vx * h * 2; B.y -= B.vy * h * 2;
        }
      }
      // la table, le sol, la toile du fond, les flancs
      const surTable = B.x > T.x0 && B.x < T.x1 && B.y > T.y0 && B.y < T.y1;
      const sol = surTable && B.z > T.z - .1 ? T.z : 0;
      if (B.z - r < sol) {
        if (B.vz < -1.5) SONS.balle();
        B.z = sol + r; B.vz = -B.vz * .45; B.vx *= .8; B.vy *= .8;
        if (Math.abs(B.vz) < .5 && Math.hypot(B.vx, B.vy) < .4) { B.repos = .001; return; }
      }
      // le devant de la table : la balle trop basse rebondit dessus
      if (B.y > T.y0 && B.y < T.y0 + .15 && B.z < T.z && B.vy > 0 && B.x > T.x0 && B.x < T.x1) { B.y = T.y0 - .01; B.vy = -B.vy * .35; SONS.toile(); }
      if (B.y > MUR) { B.y = MUR; B.vy = -Math.abs(B.vy) * .25; B.vx *= .6; SONS.toile(); }
      if (Math.abs(B.x) > 4.15) { B.x = Math.sign(B.x) * 4.15; B.vx = -B.vx * .4; }
    }
    if (B.t > 3) S.balle = null;
  }
  function calme() {
    if (S.balle && S.balle.repos === 0 && S.balle.t < 2.2) return false;
    return S.boites.every((b) => b.etat !== 'vol' || (Math.hypot(b.vx, b.vy) < .2 && b.z < 0.3));
  }

  // ----- la boucle -----
  function ordi(P, dt) {
    const N = NIVEAUX[S.niveau];
    P.ia.t -= dt;
    // le viseur glisse vers la cible choisie
    const k = 1 - Math.exp(-4 * dt);
    S.vise.x += (P.ia.x - S.vise.x) * k; S.vise.z += (P.ia.z - S.vise.z) * k;
    if (P.ia.t <= 0) lancer(P, P.ia.x + gauss() * N.err, P.ia.z + gauss() * N.err * .8, .62 + gauss() * N.force);
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const A = actuel();
    if (!A) return;
    for (const P of P_) {
      P.alpha = P === A ? Math.min(1, P.alpha + dt * 3) : 1;
      if (P.humeur) { P.tHumeur += dt; if (P.tHumeur > 2.4 && S.phase === 'jeu') P.humeur = ''; }
    }
    if (S.etape === 'annonce' && S.tE > (S.demo ? .6 : 1.5)) etape('vise');
    else if (S.etape === 'vise') {
      if (!humain(A)) ordi(A, dt);
      else {
        // la visée suit le téléphone (ou le clavier) en douceur
        const k = 1 - Math.exp(-14 * dt);
        if (A.j.souris) {
          const vx = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0), vz = (touches.has('ArrowUp') ? 1 : 0) - (touches.has('ArrowDown') ? 1 : 0);
          S.cible.x = borne(S.cible.x + vx * dt * 1.1, -1, 1); S.cible.z = borne(S.cible.z + vz * dt * 1.1, -1, 1);
          if (S.jauge >= 0) S.jauge += dt;
        }
        S.vise.x += (S.cible.x - S.vise.x) * k; S.vise.z += (S.cible.z - S.vise.z) * k;
        S.tAttente += dt;
        if (S.tAttente > PATIENCE) lancer(A, S.vise.x, S.vise.z, .45);
      }
    } else if (S.etape === 'lancer') {
      A.lance += dt;
      if (!A.lache && A.lance >= T_LANCER * LACHER) { A.lache = true; lacher(A); }
      if (A.lance >= T_LANCER) A.lance = -1;
      if (A.lache && A.lance < 0) etape('vol');
    } else if (S.etape === 'vol') {
      S.tVol += dt;
      if ((calme() && S.tVol > .9) || S.tVol > 4) {
        if (S.balle && S.balle.repos === 0) S.balle.repos = .5;
        if (!S.balle) {
          const A_ = actuel();
          if (!S.balle && !debout().length) finDuTour();
          else if (S.balles <= 0) finDuTour();
          else {
            S.tAttente = 0; A_.ia = { t: NIVEAUX[S.niveau].pense * .7 + rnd(0, .4), ...visee() };
            etape('vise');
          }
        }
      }
    } else if (S.etape === 'bilan' && S.tE > (S.demo ? 1.6 : 2.6)) {
      etape('range');
    } else if (S.etape === 'range' && S.tE > .45) suivant();
    majBalle(dt);
    majBoites(dt);
    animer(dt);
  }
  function animer(dt) {
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.3);
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  function sprite(im, x, y, z, ang = 0, alpha = 1, pivotBas = 0) {
    if (!im) return;
    const sp = D.sprites.boite, p = proj(x, y, z), s = ech;
    g.save(); g.globalAlpha = alpha; g.translate(p.x, p.y + pivotBas * s);
    if (ang) g.rotate(ang);
    g.drawImage(im, -sp.ax * s, -sp.ay * s - pivotBas * s, sp.w * s, sp.h * s);
    g.restore();
  }
  function ombre(x, y, sol, haut, r) {
    const p = proj(x, y, sol), a = borne(1 - (haut - sol) / 1.6, 0, 1) * .35;
    if (a <= .01) return;
    g.fillStyle = `rgba(20,8,20,${a})`;
    g.beginPath(); g.ellipse(p.x, p.y, r * p.k, r * p.k * S35, 0, 0, TAU); g.fill();
  }
  function dessinerBoite(b) {
    if (b.nait > .1) return;
    const apparition = b.nait > 0 ? 1 - b.nait / .1 : 1;
    const fin = S.etape === 'range' ? Math.max(0, 1 - S.tE / .4) : 1;
    const al = apparition * fin;
    if (b.etat === 'debout') {
      const wob = b.wob > 0 ? Math.sin(b.wob * 30) * b.wob * .12 : 0;
      // le pied de la boîte reste posé : on la fait osciller autour de son pied
      sprite(IMG.b[b.sorte + '_debout'], b.x, b.y, b.z, wob, al, wob ? D.bh / 2 * C35 * D.ppu : 0);
      if (b.sorte === 'or' && Math.sin(S.t * 3 + b.x * 5) > .6) {
        const p = proj(b.x + .07, b.y, b.z + .12);
        etoile(p.x, p.y, p.k * .045 * (1 + Math.sin(S.t * 9)), '#fff8d0');
      }
    } else if (b.etat === 'couche') sprite(IMG.b[`${b.sorte}_couche${b.couche}`], b.x, b.y, b.z, 0, al);
    else {
      ombre(b.x, b.y, b.sol, b.z, .16);
      sprite(IMG.b[b.sorte + '_debout'], b.x, b.y, b.z, b.ang, al);
    }
  }
  function dessinerBalle() {
    const B = S.balle; if (!B) return;
    const T = D.table, surTable = B.x > T.x0 && B.x < T.x1 && B.y > T.y0 && B.y < T.y1;
    ombre(B.x, B.y, surTable && B.z > T.z ? T.z : 0, B.z, .08);
    const im = IMG.b.balle, sp = D.sprites.balle, p = proj(B.x, B.y, B.z), s = ech;
    g.globalAlpha = B.a; g.drawImage(im, p.x - sp.ax * s, p.y - sp.ay * s, sp.w * s, sp.h * s); g.globalAlpha = 1;
  }
  function cadreP(P, d) {
    const a = (n) => d.nb[n] ? n : PERSO.noms[n] && d.nb[PERSO.noms[n]] ? PERSO.noms[n] : null;
    const nb = (n) => d.nb[a(n)];
    const boucle = (n, duree, dec = 0) => ((S.t / duree + dec) % 1) * nb(n);
    let anim = a('attente') || Object.keys(d.nb)[0], fr = boucle('attente', 1.6, P.slot / 4);
    if (P.lance >= 0 && a('lancer')) { anim = a('lancer'); fr = Math.min(nb('lancer') - 1, P.lance / T_LANCER * nb('lancer')); }
    else if (P.humeur === 'joie' && a('joie')) { anim = a('joie'); fr = boucle('joie', .9); }
    else if (P.humeur === 'defaite' && a('defaite')) { anim = a('defaite'); fr = Math.min(nb('defaite') - 1, P.tHumeur / 1.2 * nb('defaite')); }
    const n = d.nb[anim], dirs = d.dirs[anim] || 1;
    const k = 0;                           // de dos, face à la pyramide (la direction 0 des deux packs)
    return `${anim}_${k}_${String(Math.floor(fr) % n).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, A = actuel();
    const y = P === A ? .38 : .2;
    const p = proj(P.x, y, 0);
    const c = pl.c[cadreP(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu) * PERSO.echelle * (P === A ? 1 : .92);
    g.save(); g.globalAlpha = P.alpha * (P === A || S.phase !== 'jeu' ? 1 : .9);
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom || S.phase === 'salle') return;
    const A = actuel(), t = proj(P.x, P === A ? .38 : .2, P === A ? 2.2 : 2.05);
    const fs = Math.max(12, Math.min(24, t.k * .085));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
  }
  function dessinerViseur() {
    if (S.etape !== 'vise' || !actuel()) return;
    const A = actuel(), c = COULEURS[A.slot];
    const p = proj(viseX(S.vise.x), D.yb - .2, viseZ(S.vise.z));
    const r = p.k * .1, puls = 1 + Math.sin(S.t * 6) * .08;
    g.save(); g.translate(p.x, p.y); g.scale(puls, puls);
    g.lineWidth = Math.max(3, r * .16); g.strokeStyle = '#1a0a20aa';
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    g.lineWidth = Math.max(2, r * .1); g.strokeStyle = c;
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke();
    for (let q = 0; q < 4; q++) {
      const a = q * Math.PI / 2;
      g.beginPath(); g.moveTo(Math.cos(a) * r * .55, Math.sin(a) * r * .55); g.lineTo(Math.cos(a) * r * 1.35, Math.sin(a) * r * 1.35); g.stroke();
    }
    g.fillStyle = c; g.beginPath(); g.arc(0, 0, r * .14, 0, TAU); g.fill();
    g.restore();
    // la jauge de force du clavier
    if (S.jauge >= 0) {
      const u = H / 100, v = jauge(), bx = W / 2 - u * 15, by = H - u * 26;
      g.fillStyle = '#1a0a20dd'; g.beginPath(); g.roundRect(bx - u, by - u, u * 32, u * 4, u * 2); g.fill();
      g.fillStyle = '#5fd6f744'; g.fillRect(bx + u * 30 * .5, by, u * 30 * .3, u * 2);
      g.fillStyle = v > .5 && v < .8 ? '#a6e35a' : '#ff8a1a'; g.beginPath(); g.roundRect(bx, by, u * 30 * v, u * 2, u); g.fill();
    }
  }
  const jauge = () => { const u = (S.jauge / 1.3) % 2; return u < 1 ? u : 2 - u; };
  function ballesSurComptoir() {
    // les balles qui restent, posées sur le comptoir à côté du lanceur
    if (S.phase === 'fin' || (S.phase === 'salle' && !S.demo)) return;
    const im = IMG.b.balle, sp = D.sprites.balle, s = ech * .9;
    const n = S.balles - (S.etape === 'lancer' && !actuel()?.lache ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const p = proj(.82 + i * .2, .62, D.comptoir.z + D.balle * .9);
      g.drawImage(im, p.x - sp.ax * s, p.y - sp.ay * s, sp.w * s, sp.h * s);
    }
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#140a1e'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Montage du stand…', W / 2, H / 2);
      return;
    }
    const sx = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .012 : 0, sy = S.secousse > 0 ? rnd(-1, 1) * S.secousse * H * .012 : 0;
    fond.style.transform = sx || sy ? `translate(${sx}px,${sy}px)` : '';
    g.save(); g.translate(sx, sy);
    const T = D.table;
    // derrière la table (tombées par terre, ou en train de tomber derrière) : avant la table
    const cache = (o) => o.y > T.y0 && o.z < T.z - .02 && o.x > T.x0 - .2 && o.x < T.x1 + .2;
    const objets = [...S.boites.map((b) => ({ y: b.y, z: b.z, x: b.x, f: () => dessinerBoite(b) }))];
    if (S.balle) objets.push({ y: S.balle.y, z: S.balle.z, x: S.balle.x, f: dessinerBalle });
    objets.sort((a, b) => b.y - a.y || a.z - b.z);
    objets.filter(cache).forEach((o) => o.f());
    const t = D.sprites.table;    // la table : ses coordonnées sont celles de l'image 2560 × 1440
    g.drawImage(IMG.b.table, ox + t.x0 * ech, oy + t.y0 * ech, t.w * ech, t.h * ech);
    objets.filter((o) => !cache(o)).forEach((o) => o.f());
    dessinerViseur();
    ballesSurComptoir();
    // les joueurs : ceux qui attendent sur les côtés, le lanceur au milieu (devant tout)
    const A = actuel();
    P_.filter((P) => P !== A).forEach(dessinerP);
    if (A) dessinerP(A);
    // la balle qui part de la main passe devant le lanceur
    if (S.balle && S.balle.y < .9) dessinerBalle();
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
    const u = H / 100, A = actuel();
    const places = [[0, 0], [1, 0], [0, 1], [1, 1]];
    P_.forEach((P, i) => {
      const [c, l] = places[i];
      const w = u * 28, h = u * 10.5;
      const x = c ? W - w - W * .02 : W * .02, y = u * 3 + l * (h + u * 2);
      const moi = P === A && S.phase === 'jeu';
      g.save();
      if (moi) { g.shadowColor = COULEURS[P.slot]; g.shadowBlur = u * 2.5; }
      g.fillStyle = '#1a0a20e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.shadowBlur = 0;
      if (moi) { g.strokeStyle = COULEURS[P.slot]; g.lineWidth = u * .4; g.stroke(); }
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = P.humeur === 'joie' ? 'joie' : P.humeur === 'defaite' ? 'ko' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      g.fillStyle = '#ffc21a';
      const sc = P.score + (moi && S.etape !== 'bilan' && S.etape !== 'range' ? P.pts : 0);
      g.fillText(`${sc} pt${sc > 1 ? 's' : ''}`, x + u * 11.4, y + h * .7);
      // les balles qui restent au lanceur
      if (moi) for (let q = 0; q < BALLES; q++) {
        g.fillStyle = q < S.balles ? '#ff3fb4' : '#ffffff22';
        g.beginPath(); g.arc(x + w - u * 2.6 - q * u * 2.8, y + h * .32, u * 1.05, 0, TAU); g.fill();
      }
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) {
      const p = proj(b.x, b.y, b.z + b.t * .7), a = Math.min(1, (1.3 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * (b.gros ? 5 : 3.8)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#1a0a20'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    if (S.phase === 'jeu') {
      g.font = `${u * 3}px 'Lilita One', sans-serif`;
      const txt = `TOUR ${Math.min(S.tour, S.tours)} / ${S.tours}`;
      const tw = Math.max(g.measureText(txt).width + u * 4, u * 20);
      const y0 = u * 2.4;
      g.fillStyle = '#1a0a20e6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, y0, tw, u * 5, u * 2.4); g.fill();
      g.fillStyle = '#ffc21a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, y0 + u * 2.6);
      const A = actuel();
      if (A && S.etape === 'vise' && humain(A) && S.tAttente > PATIENCE - 5) {
        g.font = `${u * 6}px 'Lilita One', sans-serif`; g.fillStyle = '#ff8a1a';
        g.fillText(Math.ceil(PATIENCE - S.tAttente), W / 2, H * .42);
      }
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .3); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 10)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#1a0a20'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous) {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#1a0a20d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 8.4, tw, u * 4.4, u * 2.2); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(S.sous, W / 2, u * 10.6);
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
    if (IMG.pret && (S.phase === 'jeu' || (S.phase === 'salle' && S.demo))) maj(dt);
    else {
      S.t += dt;
      if (IMG.pret) { majBalle(dt); majBoites(dt); animer(dt); for (const P of P_) if (P.humeur) P.tHumeur += dt; }
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : un ordinateur lance, pour montrer le jeu
  function vitrine() {
    if (!IMG.pret) return;
    S.demo = true; S.tour = 1; S.qui = 0; S.texte = null; S.sous = '';
    P_ = [nouveauP(null, 0, '')];
    nouveauTour();
  }

  // ----- boutons télé -----
  $('#ct-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#ct-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#ct-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle();
  });
  seg('tours', (v) => { S.tours = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space' && !e.repeat && peutViser(P) && S.jauge < 0) S.jauge = 0;
  });
  addEventListener('keyup', (e) => {
    touches.delete(e.code);
    if (!actif) return;
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space' && S.jauge >= 0) lancer(P, S.cible.x, S.cible.z, jauge());
  });

  return {
    id: 'chamboule',
    debug: { S, IMG, proj, get P() { return P_; }, lancer, visee },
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
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.boites = []; S.balle = null; touches.clear();
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'vise' && P && peutViser(P)) { S.cible.x = borne(+d.x || 0, -1, 1); S.cible.z = borne(+d.y || 0, -1, 1); S.tAttente = Math.min(S.tAttente, PATIENCE - 6); }
      else if (d.t === 'lance' && P) lancer(P, +d.x || 0, +d.y || 0, +d.p || 0);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
