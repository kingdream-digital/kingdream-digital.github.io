// ENCHÈRES FOLLES : une salle des ventes (rendue dans Blender), le lama BOOMIX en commissaire-priseur.
// Chaque lot est un coffre fermé : un trésor (diamant, couronne, lingots, perles) ou une bricole sans valeur
// (une chaussette, une botte, un canard en plastique, une arête). Avant la vente, un joueur, « l'expert »,
// jette un œil dans le coffre : lui seul voit ce qu'il y a dedans, sur son téléphone. Il peut faire monter
// les prix d'un coffre vide… ou se taire sur un trésor. Tout le monde enchérit au téléphone (+5, +10, +20) ;
// à chaque enchère le lama relance : « Une fois… deux fois… ADJUGÉ ! ». À la fin, on compte les pièces qui
// restent et la valeur des trésors : le plus riche gagne.
// Les joueurs reprennent les gestes de face du menteur (attente, lever la main, joie, déception…).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'encheres' };
const BUDGET = 100;
const MISES = [5, 10, 20];
const T_DEBUT = 9, T_RELANCE = 4.5;       // le temps des enchères, et ce qu'il reste au moins après une enchère
const TRESORS = [
  { id: 'diamant', nom: 'Un diamant', v: 70 }, { id: 'couronne', nom: 'Une couronne', v: 60 },
  { id: 'lingots', nom: "Des lingots d'or", v: 50 }, { id: 'perles', nom: 'Un collier de perles', v: 35 },
];
const BRICOLES = [
  { id: 'chaussette', nom: 'Une vieille chaussette', v: 0 }, { id: 'botte', nom: 'Une vieille botte', v: 0 },
  { id: 'canard', nom: 'Un canard en plastique', v: 5 }, { id: 'arete', nom: 'Une arête de poisson', v: 0 },
];
const ECH_OBJ = { coffre_ferme: 1, coffre_ouvert: 1, marteau: 1, pancarte: 1 };   // taille des objets (unités du jeu par unité du modèle)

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
  // le marteau sur son billot : un coup de bois sec et grave
  marteau: () => { sonOsc(180, 90, .5, .12, 'sine'); sonBruit(900, 1.2, .5, .08); sonBruit(300, .8, .4, .1, 'lowpass'); },
  mise: () => { sonOsc(1568, 1568, .1, .12, 'triangle'); sonOsc(2093, 2093, .08, .18, 'triangle', .06); },
  fois: () => { sonOsc(660, 660, .1, .12, 'triangle'); },
  coffre: () => { sonBruit(500, 4, .25, .5); sonOsc(220, 330, .05, .4, 'sawtooth'); },
  tresor: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => sonOsc(f, f, .14, .3, 'triangle', i * .08)); },
  bricole: () => { [392, 370, 349, 294].forEach((f, i) => sonOsc(f, f * .97, .12, i === 3 ? .6 : .26, 'sawtooth', i * .26)); },
  secret: () => { sonOsc(880, 1320, .06, .2, 'sine'); },
  tic: () => sonOsc(1400, 1400, .05, .04, 'square'),
};
habiller('encheres', SONS, {});

export function creerEncheres(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#2a1410 center/cover no-repeat';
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

  const IMG = { pret: false, erreur: '', avant: null, lama: null, obj: {}, info: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  const NOMS_OBJ = ['coffre_ferme', 'coffre_ouvert', 'marteau', 'pancarte', ...TRESORS.map((t) => t.id), ...BRICOLES.map((t) => t.id)];
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('encheres/donnees.json?v=1').then((r) => r.json()), fetch('encheres/objets.json?v=1').then((r) => r.json())])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        fond.style.backgroundImage = 'url(encheres/fond.jpg?v=1)';
        return Promise.all([image('encheres/fond.jpg?v=1'), image('encheres/avant.webp?v=1'), image('statues/lama_8.webp?v=1'),
          ...NOMS_OBJ.map((n) => image(`encheres/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; }))]);
      }).then(([, a, l]) => { IMG.avant = a; IMG.lama = l; IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images de la salle introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, nbLots: 6, lot: 0, lots: [], objet: null, expert: null,
    prix: 0, chef: null, tFin: 0, fois: 0, bulle: '', tBulle: 0, texte: null, invendu: false, pancartes: [],
    marteau: -1, secousse: 0, montee: 0, mises: 0,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [], etincelles = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#en-salle'), aideClavier = $('#en-souris');

  function nouveauP(j) { return { j, slot: j.slot, nom: j.nom, pieces: BUDGET, valeur: 0, gains: [], anim: '', tA: 0, place: 0, mise: 0, tMise: 0, st: { achats: 0, depense: 0 } }; }
  const pDe = (j) => P_.find((P) => P.j === j);
  const total = (P) => P.pieces + P.valeur;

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
      P.parti = true;
      if (S.chef === P) { S.chef = null; S.prix = 0; }
      if (P_.filter((Q) => !Q.parti).length < 2) { terminer(); return; }
    } else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#en-go').disabled = n < 2;
    $('#en-format').textContent = n < 2 ? 'Il faut au moins 2 joueurs.' : `${n} joueurs · ${S.nbLots} coffres · ${BUDGET} pièces chacun`;
  }
  function ecran(j) {
    const P = pDe(j);
    const expert = !!(P && S.expert === P && S.objet && ['regard', 'encheres'].includes(S.etape));
    const ouvert = ['ouvre', 'fini'].includes(S.etape) && S.objet;
    return {
      t: 'ecran', jeu: 'encheres', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      pieces: P ? P.pieces : BUDGET, valeur: P ? P.valeur : 0, gains: P ? P.gains.map((o) => o.id) : [],
      lot: S.lot, lots: S.nbLots, prix: S.prix, chef: S.chef ? S.chef.nom : '', chefSlot: S.chef ? S.chef.slot : -1, moiChef: !!(P && S.chef === P),
      expert, expertNom: S.expert ? S.expert.nom : '', secret: expert ? { id: S.objet.id, nom: S.objet.nom, v: S.objet.v } : null,
      ouvert: ouvert ? { id: S.objet.id, nom: S.objet.nom, v: S.objet.v, acheteur: S.chef ? S.chef.nom : '', moi: !!(P && S.chef === P), prix: S.prix } : null,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'en', ev, ...x }); };

  // ----- la partie -----
  function placer() {
    // 2 joueurs : les deux pupitres du milieu ; 3 : gauche, milieu gauche, milieu droit… ; 4 : tous
    const ordre = { 1: [1], 2: [1, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] }[Math.min(4, P_.length)] || [0, 1, 2, 3];
    P_.forEach((P, i) => { P.place = ordre[i] ?? i; });
  }
  function tirerLots(n) {
    // au moins deux trésors et deux bricoles, le reste au hasard ; jamais deux fois le même objet de suite
    const L = [];
    const nt = Math.max(2, Math.round(n * rnd(.42, .58))), nb = n - nt;
    for (let i = 0; i < nt; i++) L.push({ ...TRESORS[i % TRESORS.length] });
    for (let i = 0; i < nb; i++) L.push({ ...BRICOLES[i % BRICOLES.length] });
    for (let i = L.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [L[i], L[k]] = [L[k], L[i]]; }
    return L;
  }
  function demarrer() {
    if (joueurs.length < 2) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.slice(0, 4).map(nouveauP); placer();
    S.lots = tirerLots(S.nbLots); S.lot = 0; S.phase = 'jeu';
    S.decalage = (Math.random() * P_.length) | 0;
    nouveauLot();
  }
  function nouveauLot() {
    if (S.lot >= S.nbLots) { terminer(); return; }
    S.objet = S.lots[S.lot]; S.lot++;
    const vivants = P_.filter((P) => !P.parti);
    S.expert = vivants[(S.lot - 1 + S.decalage) % vivants.length];
    S.prix = 0; S.chef = null; S.invendu = false; S.marteau = -1; S.montee = 0; S.fois = 0; S.mises = 0;
    P_.forEach((P) => { P.anim = ''; P.mise = 0; });
    etape('presente');
    parler(`LOT N°${S.lot} !`, 2.4);
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function parler(txt, dur = 1.8) { S.bulle = txt; S.tBulle = dur; }

  function miser(P, k) {
    if (S.phase !== 'jeu' || S.etape !== 'encheres' || !P || P.parti) return false;
    if (S.chef === P) return false;
    const nouveau = S.prix + k;
    if (!MISES.includes(k) || nouveau > P.pieces) return false;
    S.prix = nouveau; S.chef = P; S.mises++;
    S.tFin = Math.max(S.tFin, T_RELANCE); S.fois = 0;
    P.anim = 'saluer'; P.tA = 0; P.mise = nouveau; P.tMise = 0;
    SONS.mise(); S.secousse = .12;
    parler(pick(['Qui dit mieux ?', `${nouveau} pièces !`, `${nouveau}, à ${P.nom} !`, 'Je prends !', 'Ça monte !']), 1.4);
    majManettes();
    return true;
  }
  function adjuger() {
    S.marteau = 0; SONS.marteau(); S.secousse = .3;
    if (S.chef) {
      const P = S.chef;
      P.pieces -= S.prix; P.st.achats++; P.st.depense += S.prix;
      parler(`ADJUGÉ À ${P.nom.toUpperCase()} !`, 2.2);
    } else { S.invendu = true; parler('Personne ? Tant pis…', 2.2); }
    etape('adjuge');
  }
  function ouvrir() {
    const O = S.objet, P = S.chef, tresor = O.v >= 20;
    SONS.coffre();
    setTimeout(() => { if (actif && S.phase === 'jeu') (tresor ? SONS.tresor : SONS.bricole)(); }, 450);
    if (P) {
      P.valeur += O.v; P.gains.push(O);
      P.anim = tresor ? 'joie' : 'defaite'; P.tA = 0;
      signal(P, 'ouvert', { tresor, v: O.v });
    }
    P_.forEach((Q) => { if (Q !== P) { Q.anim = P && !tresor ? 'applaudir' : (P ? 'pouce' : ''); Q.tA = 0; } });
    if (S.expert && S.expert !== P) { S.expert.anim = tresor && P ? 'pouce' : 'applaudir'; S.expert.tA = 0; }
    const p = posObjet(.4);
    if (tresor) for (let i = 0; i < 70; i++) confettis.push({ x: p.x, y: p.y, vx: rnd(-520, 520), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd36a', '#fff4c8', '#ffb02a', P ? COULEURS[P.slot] : '#fff']), t: rnd(1.4, 2.4), s: rnd(6, 11) });
    S.texte = tresor
      ? { txt: P ? `+${O.v} !` : 'UN TRÉSOR !', sous: O.nom.toUpperCase(), c: '#ffd36a', t: 0 }
      : { txt: O.nom.toUpperCase(), sous: P ? `${S.prix} pièces pour ça…` : 'Ouf, personne ne l\'a acheté', c: '#ffffff', t: 0, petit: true };
    etape('ouvre');
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => total(b) - total(a));
    const champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'danse' : 'applaudir'; P.tA = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd36a', '#fff', '#ff4fb4', '#39d0ff', COULEURS[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'FIN DE LA VENTE !', c: '#ffd36a', t: 0 };
    parler('Merci à tous !', 3);
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const tres = P.gains.filter((o) => o.v >= 20).length, bric = P.gains.length - tres;
        const det = `${P.pieces} pièces + ${P.valeur} en objets · ${tres} trésor${tres > 1 ? 's' : ''}, ${bric} bricole${bric > 1 ? 's' : ''}`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Le plus riche de la salle : ${total(P)} !` : `${total(P)} au total · ${det}` });
        }
        return { j: P.j, valeur: total(P), affiche: `${total(P)}`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2800);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'presente' && S.tE > 2.4) {
      etape('regard'); SONS.secret();
      if (S.expert) signal(S.expert, 'secret', {});
      parler(`${S.expert ? S.expert.nom : ''}, jetez un œil…`, 3);
    } else if (S.etape === 'regard' && S.tE > 4) {
      S.tFin = T_DEBUT; S.fois = 0; etape('encheres'); parler('Mise à prix : 5 pièces !', 2);
    } else if (S.etape === 'encheres') {
      S.tFin -= dt;
      // le lama relance quand ça ne bouge plus : une fois… deux fois…
      if (S.tFin < 3 && S.fois === 0 && S.chef) { S.fois = 1; parler('Une fois…', 1.4); SONS.fois(); }
      else if (S.tFin < 1.5 && S.fois === 1 && S.chef) { S.fois = 2; parler('Deux fois…', 1.4); SONS.fois(); }
      if (S.tFin < 3 && !S.chef && Math.floor(S.tFin) !== Math.floor(S.tFin + dt)) SONS.tic();
      if (S.tFin <= 0) adjuger();
    } else if (S.etape === 'adjuge' && S.tE > 1.5) ouvrir();
    else if (S.etape === 'ouvre') {
      S.montee = Math.min(1, S.montee + dt * 1.6);
      if (S.tE > 3.8) { etape('fini'); }
    } else if (S.etape === 'fini' && S.tE > .6) nouveauLot();
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 3; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const P of P_) { P.tA += dt; P.tMise += dt; if (P.anim === 'saluer' && P.tA > 1.3) P.anim = ''; }
    if (S.tBulle > 0) S.tBulle -= dt;
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 3.2) S.texte = null; }
    if (S.marteau >= 0) { S.marteau += dt; if (S.marteau > 1.4) S.marteau = -1; }
    S.secousse = Math.max(0, S.secousse - dt);
  }

  // ----- dessin -----
  function posP(P) { const [x, y] = D.places[P.place % 4]; return proj(x, y, 0); }
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const une = (n, duree) => Math.min(nb(n) - 1, Math.floor(P.tA / duree * nb(n)));
    const nom = (a, f) => `${a}_0_${String(f % nb(a)).padStart(2, '0')}`;
    const dec = P.slot / 4;
    switch (P.anim) {
      case 'saluer': return nom('saluer', une('saluer', 1.1));
      case 'pouce': return nom('pouce', une('pouce', 1.4));
      case 'joie': return nom('joie', boucle('joie', .9, dec));
      case 'applaudir': return nom('applaudir', boucle('applaudir', .8, dec));
      case 'defaite': return nom('defaite', une('defaite', 1.8));
      case 'danse': return nom('danse1', boucle('danse1', 1.6, dec));
      case 'panique': return nom('panique', boucle('panique', 1, dec));
    }
    if (S.etape === 'encheres' && S.chef && S.chef !== P && S.tFin < 3) return nom('panique', boucle('panique', 1, dec));
    return nom('attente', boucle('attente', 2.4, dec));
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, p = posP(P);
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    g.globalAlpha = P.parti ? .35 : 1;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.globalAlpha = 1;
  }
  // un objet rendu dans Blender (coffre, trésor, marteau…), posé au point (x, y, z) du jeu
  function objet(nom, x, y, z, k = 1, rot = 0, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k * (ECH_OBJ[nom] || 1);
    g.save(); g.globalAlpha = alpha; g.translate(p.x, p.y); if (rot) g.rotate(rot);
    g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s);
    g.restore();
  }
  const posObjet = (dz = 0) => proj(D.socle[0], D.socle[1], D.socle[2] + .1 + dz);
  // le lama de « 1, 2, 3… BOOMIX ! », vu de face (lama3d.py) : 152 px par unité du modèle, l'origine du
  // modèle à (254, 412) dans l'image ; ici un mètre du modèle vaut un demi-mètre de la salle
  const LAMA = { ax: 254, ay: 412.5, k: .43 / 152.17, z: 1.16 };
  function dessinerLama() {
    const im = IMG.lama; if (!im) return;
    const [x, y] = D.lama_xyz, p = proj(x, y, LAMA.z);
    let dy = -Math.abs(Math.sin(S.t * 2.2)) * p.k * .02, sc = 1;
    if (S.marteau >= 0 && S.marteau < .5) sc = 1 + Math.sin(S.marteau / .5 * Math.PI) * .05;
    if (S.phase === 'fin') dy = -Math.abs(Math.sin(S.t * 6)) * p.k * .08;
    const s = p.k * LAMA.k * sc;
    // il ne dépasse jamais sous son pupitre
    const bas = proj(0, D.lutrin[1] - .3, .1).y;
    g.save(); g.beginPath(); g.rect(0, 0, W, bas); g.clip();
    g.drawImage(im, p.x - LAMA.ax * s, p.y + dy - LAMA.ay * s, im.width * s, im.height * s);
    g.restore();
  }
  function bulle() {
    if (!S.bulle || S.tBulle <= 0) return;
    const p = proj(D.lama_xyz[0] + 1.05, D.lama_xyz[1], 2.15), u = p.k * .06;
    const a = Math.min(1, S.tBulle * 4), k = Math.min(1, (S.tBulle > 0 ? 1 : 0));
    g.save(); g.globalAlpha = a * k;
    g.font = `${u * 1.9}px 'Lilita One', sans-serif`;
    const tw = g.measureText(S.bulle).width + u * 2.4, th = u * 3;
    const bx = p.x, by = p.y - th;
    g.fillStyle = '#fffaf0'; g.strokeStyle = '#3a1a0a'; g.lineWidth = u * .25;
    g.beginPath(); g.roundRect(bx, by, tw, th, th / 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(bx + u * 1.2, by + th - u * .2); g.lineTo(bx - u * .6, by + th + u * .9); g.lineTo(bx + u * 2.6, by + th - u * .2); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fffaf0'; g.fillRect(bx + u * 1.1, by + th - u * .5, u * 1.6, u * .45);
    g.fillStyle = '#5a1a2a'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(S.bulle, bx + u * 1.2, by + th / 2 + u * .1);
    g.restore();
  }
  function avant() {
    if (!IMG.avant || !D.avant) return;
    const [x0, y0, x1, y1] = D.avant;
    g.drawImage(IMG.avant, ox + x0 * ech, oy + y0 * ech, (x1 - x0) * ech, (y1 - y0) * ech);
  }
  function ecransPodiums() {
    for (const P of P_) {
      const e = D.ecrans[P.place % 4]; if (!e) continue;
      const x = ox + e[0] * ech, y = oy + e[1] * ech, w = e[2] * ech, h = e[3] * ech;
      g.globalAlpha = P.parti ? .4 : 1;
      g.fillStyle = COULEURS[P.slot]; g.fillRect(x, y, w, h * .16);
      // une pièce dorée et le nombre de pièces, en grand
      const r = h * .2, cx = x + w * .2, cy = y + h * .58;
      const gr = g.createRadialGradient(cx - r * .3, cy - r * .3, r * .1, cx, cy, r);
      gr.addColorStop(0, '#fff2b8'); gr.addColorStop(.6, '#f2b72a'); gr.addColorStop(1, '#a8701a');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
      g.fillStyle = '#ffe9a8'; g.font = `${h * .48}px 'Lilita One', sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(P.pieces, x + w * .36, cy + h * .02);
      g.globalAlpha = 1;
    }
  }
  function etiquettes() {
    for (const P of P_) {
      const [x, y] = D.places[P.place % 4], p = proj(x, y, 1.42);
      const fs = Math.max(12, Math.min(26, p.k * .075));
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(P.nom).width + fs * 1.2;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(P.nom, p.x, p.y - fs * .67);
      // l'expert a une petite loupe
      if (S.expert === P && S.phase === 'jeu' && ['regard', 'encheres', 'adjuge'].includes(S.etape)) {
        const lx = p.x + tw / 2 + fs * .9, ly = p.y - fs * .7;
        g.strokeStyle = '#ffd36a'; g.lineWidth = fs * .22; g.beginPath(); g.arc(lx, ly, fs * .5, 0, TAU); g.stroke();
        g.beginPath(); g.moveTo(lx + fs * .35, ly + fs * .35); g.lineTo(lx + fs * .9, ly + fs * .9); g.stroke();
        if (S.etape === 'regard') { g.font = `800 ${fs * .8}px Nunito, sans-serif`; g.fillStyle = '#ffd36a'; g.fillText("L'EXPERT", p.x, p.y - fs * 2.1); }
      }
      g.globalAlpha = 1;
    }
  }
  // la palette d'enchère, levée par le joueur qui mène (avec le prix écrit dessus)
  function pancartes() {
    if (!['encheres', 'adjuge'].includes(S.etape)) return;
    for (const P of P_) {
      if (!P.mise || P.mise !== S.prix || S.chef !== P) continue;
      const [x, y] = D.places[P.place % 4];
      const lev = Math.min(1, P.tMise * 5), z = 1.05 + lev * .55, dx = P.place < 2 ? .42 : -.42;
      const rot = Math.sin(S.t * 3 + P.slot) * .05 + (P.place < 2 ? .12 : -.12);
      objet('pancarte', x + dx, y - .05, z, 1.25, rot);
      const c = proj(x + dx, y - .05, z + .42 * 1.25 * C35 + .02), r = c.k * .2;
      g.save(); g.translate(c.x, c.y); g.rotate(rot);
      g.fillStyle = COULEURS[P.slot]; g.font = `${r * 1.05}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(S.prix, 0, r * .05);
      g.restore();
    }
  }
  function coffre() {
    if (!S.objet || S.phase !== 'jeu') return;
    const [x, y, h] = D.socle;
    const ouvert = ['ouvre', 'fini'].includes(S.etape);
    // le coffre tremble un peu quand on enchérit
    const tremble = S.secousse > 0 && !ouvert ? Math.sin(S.t * 60) * S.secousse * .15 : 0;
    const arrive = S.etape === 'presente' ? Math.min(1, S.tE * 2.2) : 1;
    const z = h + .1 + (1 - arrive) * 1.2;
    if (ouvert) {
      // la lueur du coffre ouvert, puis l'objet qui monte
      const tresor = S.objet.v >= 20, p = posObjet(.25);
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.k * 1.1);
      gr.addColorStop(0, tresor ? 'rgba(255,220,120,.75)' : 'rgba(200,210,190,.35)'); gr.addColorStop(1, 'rgba(255,220,120,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, p.k * 1.1, 0, TAU); g.fill();
      objet('coffre_ouvert', x, y, z);
      const m = 1 - Math.pow(1 - S.montee, 3);
      objet(S.objet.id, x, y - .1, z + .25 + m * .75, .9 + m * .5, Math.sin(S.t * 2) * .06, Math.min(1, S.montee * 3));
      if (tresor && Math.random() < .5) etincelles.push({ x: x + rnd(-.4, .4), y: y - .1, z: z + .6 + m * .75 + rnd(-.3, .3), t: rnd(.4, .9) });
    } else objet('coffre_ferme', x + tremble, y, z, 1, tremble * .3, arrive);
  }
  function prixAffiche() {
    if (S.phase !== 'jeu' || !['encheres', 'adjuge'].includes(S.etape)) return;
    const p = proj(0, D.lutrin[1] - .3, D.lutrin[2] * .55), u = p.k * .06;
    const w = u * 9, h = u * 4.6;
    g.save();
    g.fillStyle = 'rgba(30,10,8,.82)'; g.strokeStyle = '#e8b64a'; g.lineWidth = u * .3;
    g.beginPath(); g.roundRect(p.x - w / 2, p.y - h / 2, w, h, u * 1.2); g.fill(); g.stroke();
    // le temps qui reste : une barre dorée qui se vide
    if (S.etape === 'encheres') {
      const f = borne(S.tFin / T_DEBUT, 0, 1);
      g.fillStyle = S.tFin < 3 ? '#ff6a4a' : '#e8b64a'; g.fillRect(p.x - w / 2 + u * .8, p.y + h / 2 - u * .9, (w - u * 1.6) * f, u * .35);
    }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffe9a8'; g.font = `${u * 2.4}px 'Lilita One', sans-serif`;
    g.fillText(S.prix ? `${S.prix}` : '5', p.x - u * .6, p.y - u * .45);
    const tw = g.measureText(S.prix ? `${S.prix}` : '5').width;
    const r = u * .75, cx = p.x - u * .6 + tw / 2 + r * 1.5, cy = p.y - u * .5;
    const gr = g.createRadialGradient(cx - r * .3, cy - r * .3, r * .1, cx, cy, r);
    gr.addColorStop(0, '#fff2b8'); gr.addColorStop(.6, '#f2b72a'); gr.addColorStop(1, '#a8701a');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill();
    g.font = `800 ${u * 1.05}px Nunito, sans-serif`;
    g.fillStyle = S.chef ? COULEURS[S.chef.slot] : '#e8d8c0';
    g.fillText(S.chef ? S.chef.nom : 'Mise à prix', p.x, p.y + u * 1.25);
    g.restore();
  }
  function coupMarteau() {
    if (S.marteau < 0) return;
    const t = S.marteau, p = proj(.95, D.socle[1] + .3, 1.5);
    // il s'abat d'un coup, rebondit, puis s'efface
    // il pivote autour du bout du manche (la main invisible du commissaire-priseur) : levé, puis il s'abat
    const a = t < .18 ? -1.1 + t / .18 * 1.6 : .5 - Math.sin(Math.min(1, (t - .18) / .3) * Math.PI) * .22;
    const al = t > 1 ? Math.max(0, 1 - (t - 1) / .4) : 1;
    const im = IMG.obj.marteau, inf = IMG.info && IMG.info.marteau;
    if (im && inf) {
      const s = D.ppu * ech / inf.ppu * 1.7;
      g.save(); g.globalAlpha = al; g.translate(p.x, p.y); g.rotate(a);
      g.drawImage(im, -inf.ax * s, -12 * s, im.width * s, im.height * s);
      g.restore();
    }
    if (t > .18 && t < .5) {
      g.save(); g.globalAlpha = (.5 - t) / .32; g.strokeStyle = '#fff4c8'; g.lineWidth = p.k * .02;
      for (let i = 0; i < 7; i++) { const an = -Math.PI * (.1 + i * .13); g.beginPath(); g.moveTo(p.x - p.k * .42 + Math.cos(an) * p.k * .25, p.y + p.k * .78 + Math.sin(an) * p.k * .25); g.lineTo(p.x - p.k * .42 + Math.cos(an) * p.k * .5, p.y + p.k * .78 + Math.sin(an) * p.k * .5); g.stroke(); }
      g.restore();
    }
  }
  function bandeau() {
    if (S.phase !== 'jeu') return;
    const u = H / 100, txt = `COFFRE ${S.lot} / ${S.nbLots}`;
    g.font = `${u * 3.2}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 4;
    g.fillStyle = 'rgba(30,10,8,.75)'; g.beginPath(); g.roundRect(u * 2, u * 2, tw, u * 5.4, u * 2.7); g.fill();
    g.fillStyle = '#ffe9a8'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(txt, u * 4, u * 4.8);
    let sous = '';
    if (S.etape === 'regard' && S.expert) sous = `${S.expert.nom} regarde dans le coffre… chut !`;
    else if (S.etape === 'encheres') sous = S.chef ? `${S.chef.nom} mène à ${S.prix}` : 'À vos téléphones : +5, +10 ou +20 !';
    if (sous) {
      g.font = `800 ${u * 2.1}px Nunito, sans-serif`;
      const sw = g.measureText(sous).width + u * 3;
      g.fillStyle = 'rgba(30,10,8,.6)'; g.beginPath(); g.roundRect(u * 2, u * 8.2, sw, u * 3.6, u * 1.8); g.fill();
      g.fillStyle = '#fff'; g.fillText(sous, u * 3.5, u * 10.05);
    }
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Ouverture de la salle des ventes…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (3.2 - t.t) * 3);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .3); g.scale(k, k);
      g.font = `${u * (t.petit ? 6 : 9)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.3; g.strokeStyle = '#2a0a08'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0);
      if (t.sous) {
        g.font = `800 ${u * 3}px Nunito, sans-serif`; g.lineWidth = u * .8; g.strokeText(t.sous, 0, u * 7); g.fillStyle = '#fff'; g.fillText(t.sous, 0, u * 7);
      }
      g.restore();
    }
  }
  function effets(dt) {
    for (const e of etincelles) { e.z += dt * .6; e.t -= dt; }
    for (let i = etincelles.length - 1; i >= 0; i--) if (etincelles[i].t <= 0) etincelles.splice(i, 1);
    for (const e of etincelles) {
      const p = proj(e.x, e.y, e.z), r = p.k * .025 * Math.min(1, e.t * 3);
      g.fillStyle = '#fff8d0'; g.beginPath();
      g.moveTo(p.x, p.y - r * 2); g.lineTo(p.x + r * .5, p.y - r * .5); g.lineTo(p.x + r * 2, p.y); g.lineTo(p.x + r * .5, p.y + r * .5);
      g.lineTo(p.x, p.y + r * 2); g.lineTo(p.x - r * .5, p.y + r * .5); g.lineTo(p.x - r * 2, p.y); g.lineTo(p.x - r * .5, p.y - r * .5); g.fill();
    }
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    if (S.secousse > .2) g.translate(rnd(-1, 1) * S.secousse * 10, rnd(-1, 1) * S.secousse * 6);
    dessinerLama();
    for (const P of P_) dessinerP(P);
    avant();
    ecransPodiums();
    coffre();
    prixAffiche();
    pancartes();
    etiquettes();
    coupMarteau();
    bulle();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); }
    scene();
    bandeau();
    titres();
    effets(dt);
  }
  function vitrine() {
    P_ = joueurs.slice(0, 4).map(nouveauP); placer();
    P_.forEach((P, i) => { P.anim = i % 2 ? 'applaudir' : ''; });
    S.objet = null; S.chef = null; S.expert = null;
  }

  // ----- boutons télé, clavier -----
  $('#en-go').onclick = demarrer;
  document.querySelectorAll('#en-salle [data-lots]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#en-salle [data-lots]').forEach((x) => x.classList.toggle('on', x === b));
    S.nbLots = +b.dataset.lots; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif || e.repeat) return;
    const P = P_.find((Q) => Q.j && Q.j.souris); if (!P) return;
    const k = { Digit1: 5, Digit2: 10, Digit3: 20, Numpad1: 5, Numpad2: 10, Numpad3: 20 }[e.code];
    if (k) miser(P, k);
  });

  return {
    id: 'encheres',
    debug: { S, IMG, proj, get P() { return P_; }, miser },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulle = ''; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; etincelles.length = 0; P_ = []; S.phase = 'salle'; S.objet = null; S.chef = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (d.t === 'en' && P && d.a === 'mise') miser(P, +d.k);
    },
  };
}
