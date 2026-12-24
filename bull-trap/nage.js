// COURSE À LA NAGE : une piscine de plage sous les tropiques (rendue dans Blender), vue de côté et d'en haut.
// Sur les plots : « À vos marques… » puis le coup de sifflet. On plonge au signal (trop tôt : faux départ !),
// puis on nage en tapant BRAS GAUCHE, BRAS DROIT, l'un après l'autre, en rythme : trop vite on s'épuise,
// le même bras deux fois on patauge. Et il faut penser à RESPIRER, sinon on boit la tasse.
// Une, deux ou quatre longueurs, avec virage au mur. Le premier qui touche le mur d'arrivée gagne.
// Les nageurs viennent de la bibliothèque de gestes (même caméra orthographique que le décor).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'nage', ppu: 120 };
const BRASSE = .38;              // élan donné par un bon mouvement de bras
const FREIN = .9;                // l'eau freine (par seconde)
const VMAX = 2.3;
const T_PRESSE = .2;             // plus rapproché que ça : on s'agite pour rien
const SOUFFLE_BRAS = .055;       // ce que coûte un mouvement de bras en souffle
const T_RESPIRE = .5;
const T_PLONGEON = .75;
const OFF_NAGE = 100;             // le corps couché est à ce nombre de pixels (planche) au-dessus de l'ancre : on le pose sur l'eau
const NIVEAUX = [
  { nom: 'Facile', cadence: 2.4, flou: .25, react: [.45, .8], oubli: .35 },
  { nom: 'Normal', cadence: 2.75, flou: .15, react: [.3, .55], oubli: .18 },
  { nom: 'Fort', cadence: 3.0, flou: .08, react: [.2, .35], oubli: .06 },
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
  sifflet: () => { sonOsc(2600, 2500, .25, .5, 'square'); sonOsc(2620, 2580, .15, .5, 'sine'); },
  marques: () => sonOsc(440, 440, .18, .25, 'triangle'),
  plouf: (fort = 1) => { sonBruit(700, .8, .45 * fort, .45, 'lowpass'); sonBruit(2400, 1, .18 * fort, .3, 'bandpass', .03); },
  bras: (c) => sonBruit(c ? 1300 : 1100, 2, .07, .12, 'bandpass'),
  glouglou: () => { for (let i = 0; i < 4; i++) sonOsc(300 + i * 80, 600 + i * 90, .08, .08, 'sine', i * .07); },
  respire: () => { sonBruit(3000, .6, .12, .25, 'highpass'); },
  faux: () => { sonOsc(330, 160, .3, .5, 'sawtooth'); },
  mur: () => { sonOsc(660, 990, .18, .15, 'triangle'); },
  arrivee: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => sonOsc(f, f, .2, i === 4 ? .7 : .14, 'triangle', i * .09)); },
};
habiller('nage', SONS, { plouf: (fort = 1) => ({ vol: Math.min(1, .8 * fort) }), bras: () => ({ vol: .55 }), respire: () => ({ vol: .6 }) });

export function creerNage(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#9ad8ff center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  const tmp = document.createElement('canvas'), gt = tmp.getContext('2d');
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
  const IMG = { pret: false, erreur: '', bouee: [] };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('nage/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(nage/fond.jpg?v=1)';
      return img('nage/fond.jpg?v=1');
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de la piscine introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, longueurs: 2, niveau: 1, ordis: -1,
    tGo: 0, chrono: 0, arrives: 0, texte: null, sous: '', gouttes: [], vagues: [], bulles: [], mots: [],
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#ng-salle'), aideClavier = $('#ng-souris');

  const yCouloir = (P) => D.y0 + (P.couloir + .5) * D.lc;
  const xMur = (dir) => (dir > 0 ? D.x1 : D.x0) - dir * .55;     // là où la main touche le mur
  const xPlot = () => D.x0 - .32, zPlot = () => D.bord + .69;
  const longueurPiscine = () => xMur(1) - xMur(-1);
  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, couloir: slot, etat: 'plot', t: 0, x: 0, dir: 1, v: 0, fr: 0, frCible: 0,
      cote: '', tBras: -9, souffle: 1, resp: -1, faux: false, longueur: 0, temps: 0, rang: 0, tasse: 0,
      st: { bras: 0, tasse: 0, reac: 0 }, ia: { t: 0, reac: 0, resp: .3 } };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const parcouru = (P) => P.etat === 'plot' || P.etat === 'saut' ? 0 : P.longueur * longueurPiscine() + (P.dir > 0 ? P.x - xMur(-1) : xMur(1) - P.x);
  const avance = (P) => borne(parcouru(P) / (S.longueurs * longueurPiscine()), 0, 1);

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
    document.querySelectorAll('#ng-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#ng-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#ng-format').textContent = !n ? 'En attente des joueurs…' : `${tot} nageur${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    let etape = S.phase === 'jeu' ? (!P ? 'regarde_partie' : S.etape) : S.phase;
    if (P && S.phase === 'jeu') {
      if (P.etat === 'arrive') etape = 'arrive';
      else if (P.faux && S.etape !== 'pret' && (P.etat === 'saut' || P.attente > 0)) etape = 'faux';
    }
    return {
      t: 'ecran', jeu: 'nage', phase: S.phase, etape, nb: joueurs.length, longueurs: S.longueurs,
      longueur: P ? Math.min(S.longueurs, P.longueur + 1) : 0, souffle: P ? +P.souffle.toFixed(2) : 1,
      avance: P && D ? +avance(P).toFixed(2) : 0, rang: P ? P.rang : 0, temps: P ? +P.temps.toFixed(2) : 0,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'ng', ev, ...x }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    P_.sort((a, b) => a.slot - b.slot).forEach((P, i) => { P.couloir = P_.length <= 2 ? i + 1 : i; });
    S.phase = 'jeu';
    course();
  }
  function placer() {
    P_.forEach((P) => Object.assign(P, { etat: 'plot', t: rnd(0, 1), x: xPlot(), dir: 1, v: 0, fr: 0, frCible: 0, cote: '', tBras: -9, souffle: 1, resp: -1,
      faux: false, longueur: 0, temps: 0, rang: 0, tasse: 0, st: { bras: 0, tasse: 0, reac: 0 }, ia: { t: 0, reac: 0, resp: rnd(.22, .4) } }));
  }
  function course() {
    S.arrives = 0; S.chrono = 0; S.limite = 0; S.gouttes = []; S.vagues = []; S.bulles = []; S.mots = [];
    placer();
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: 'SUR LES PLOTS !', c: '#ffd36a', t: 0, petit: true };
    S.sous = `${S.longueurs} longueur${S.longueurs > 1 ? 's' : ''} · au coup de sifflet, tapez un bras pour plonger`;
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'marques') { S.texte = { txt: 'À VOS MARQUES…', c: '#fff', t: 0, petit: true, dur: 5 }; SONS.marques(); S.tGo = rnd(1.1, 2.6); }
    if (e === 'go') {
      S.texte = { txt: 'GO !', c: '#ff4fb4', t: 0 }; SONS.sifflet(); S.chrono = 0;
      S.sous = 'BRAS GAUCHE, BRAS DROIT en rythme · RESPIREZ quand la bulle se vide';
      for (const P of P_) { if (!P.faux) signal(P, 'go'); if (!humain(P)) P.ia.reac = rnd(...NIVEAUX[S.niveau].react); }
    }
    majManettes();
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => (a.rang || 9) - (b.rang || 9) || avance(b) - avance(a));
    const champion = classe[0];
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P, i) => {
        const tps = P.rang ? `${P.temps.toFixed(2).replace('.', ',')} s` : 'pas arrivé';
        const det = `${P.st.bras} mouvements de bras · ${P.st.tasse} tasse${P.st.tasse > 1 ? 's' : ''} bue${P.st.tasse > 1 ? 's' : ''}${P.faux ? ' · faux départ' : ''}`;
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.rang ? -P.temps : -1000 + avance(P) * 100, affiche: tps, detail: det });
        if (!P.j || !joueurs.includes(P.j)) return;
        hote.envoyer(P.j, { t: 'resultat', rang: i + 1, texte: i === 0 ? `Champion de la piscine en ${tps} !` : P.rang ? `${i + 1}e en ${tps}` : `${i + 1}e : encore ${Math.round((1 - avance(P)) * S.longueurs * longueurPiscine())} m à nager` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- nager -----
  function plonger(P) {
    if (P.etat !== 'plot') return;
    if (S.etape === 'marques' || S.etape === 'pret') {
      if (S.etape === 'pret' || P.faux) return;
      // faux départ : il tombe à l'eau et doit attendre
      P.faux = true; P.etat = 'saut'; P.t = 0; P.reac = 0;
      S.mots.push({ P, txt: 'FAUX DÉPART !', c: '#ff4f6a', t: 0 }); SONS.faux(); signal(P, 'faux'); majManettes();
      return;
    }
    if (S.etape !== 'go') return;
    P.etat = 'saut'; P.t = 0; P.st.reac = S.chrono;
    if (S.chrono < .3) S.mots.push({ P, txt: 'QUEL DÉPART !', c: '#ffd36a', t: 0 });
  }
  function bras(P, c) {
    if (S.phase !== 'jeu' && S.phase !== 'salle') return;
    if (P.etat === 'plot') { plonger(P); return; }
    if (P.etat !== 'nage' || P.resp >= 0) return;
    const dt = S.t - P.tBras;
    P.st.bras++;
    let f = 1;
    if (c && c === P.cote) { f = .25; S.mots.push({ P, txt: 'PLOUF !', c: '#fff', t: 0, petit: true }); }   // le même bras deux fois : on patauge
    else if (dt < T_PRESSE) f = .45;                                                                        // on s'agite pour rien
    if (P.souffle <= 0) f *= .3;
    P.v = Math.min(VMAX, P.v + BRASSE * f);
    P.cote = c; P.tBras = S.t; P.frCible += .5;
    P.souffle = Math.max(0, P.souffle - SOUFFLE_BRAS * (dt < T_PRESSE ? 1.6 : 1));
    if (P.souffle <= 0 && P.tasse <= 0) { P.tasse = 1.2; P.st.tasse++; S.mots.push({ P, txt: 'GLOUGLOU !', c: '#39d0ff', t: 0 }); SONS.glouglou(); signal(P, 'tasse'); }
    eclabousser(P, f > .5 ? 5 : 2);
    if (humain(P)) SONS.bras(c === 'd');
  }
  function respirer(P) {
    if (P.etat !== 'nage' || P.resp >= 0) return;
    P.resp = 0; P.souffle = Math.max(P.souffle, .3);
    if (humain(P)) SONS.respire();
  }
  function eclabousser(P, n, fort = 1) {
    const ax = P.x + P.dir * .3, y = yCouloir(P);
    for (let i = 0; i < n; i++) S.gouttes.push({ x: ax + rnd(-.25, .25), y: y + rnd(-.15, .15), z: .05, vx: rnd(-.8, .8) - P.dir * .3, vy: rnd(-.3, .3), vz: rnd(1, 2.4) * fort, t: 0 });
  }
  function bouger(P, dt) {
    P.t += dt;
    if (P.etat === 'plot') return;
    if (P.etat === 'saut') {
      // le plongeon : un bel arc tête la première, puis l'entrée dans l'eau
      const u = P.t / T_PLONGEON, bonus = P.faux ? 0 : borne(.6 - P.st.reac, 0, .5);
      P.x = xPlot() + (1.6 + bonus * 1.6) * Math.min(1, u);
      if (u >= 1) {
        P.etat = 'nage'; P.t = 0; P.v = P.faux ? 0 : 1.2 + bonus; P.frCible = P.fr = 0;
        if (P.faux) P.attente = 1.4;
        S.vagues.push({ x: P.x, y: yCouloir(P), t: 0, r: .9 }); eclabousser(P, 14, 1.4); SONS.plouf(P.faux ? 1.2 : 1);
        if (P.faux) S.mots.push({ P, txt: '+1,4 s', c: '#ff4f6a', t: 0, petit: true });
      }
      return;
    }
    if (P.etat === 'arrive') { P.v *= Math.exp(-3 * dt); P.x += P.dir * P.v * dt * .3; return; }
    if (P.attente > 0) { P.attente -= dt; P.v = 0; if (P.attente <= 0) majManettes(); return; }
    if (P.resp >= 0) {
      P.resp += dt; P.souffle = Math.min(1, P.souffle + dt * 2.2);
      if (P.resp >= T_RESPIRE) { P.resp = -1; P.souffle = 1; }
    }
    if (P.tasse > 0) { P.tasse -= dt; P.v *= Math.exp(-2.5 * dt); if (P.tasse <= 0) P.souffle = .45; }
    P.v *= Math.exp(-FREIN * dt);
    if (P.v < .02) P.v = 0;
    P.x += P.dir * P.v * dt;
    P.fr += (P.frCible - P.fr) * (1 - Math.exp(-14 * dt));
    if (S.phase === 'jeu' && S.etape === 'go' && Math.random() < dt * 2 * P.v) S.vagues.push({ x: P.x - P.dir * .5, y: yCouloir(P), t: 0, r: .35 });
    // le mur
    if (P.dir > 0 ? P.x >= xMur(1) : P.x <= xMur(-1)) {
      P.x = xMur(P.dir);
      if (S.phase !== 'jeu') { P.dir = -P.dir; P.longueur++; return; }
      if (P.longueur + 1 >= S.longueurs) arrivee(P);
      else {
        // virage culbute : on repart dans l'autre sens avec une bonne poussée
        P.dir = -P.dir; P.longueur++; P.v = P.v * .6 + .9; P.cote = '';
        eclabousser(P, 10, 1.2); S.vagues.push({ x: P.x, y: yCouloir(P), t: 0, r: .7 }); SONS.mur();
        S.mots.push({ P, txt: 'VIRAGE !', c: '#39d0ff', t: 0, petit: true });
        majManettes();
      }
    }
  }
  function arrivee(P) {
    P.etat = 'arrive'; P.temps = S.chrono; P.rang = ++S.arrives;
    eclabousser(P, 16, 1.5); SONS.mur();
    if (P.rang === 1) {
      SONS.arrivee(); SON.bravo();
      S.texte = { txt: `${P.nom.toUpperCase()} GAGNE !`, c: COULEURS[P.slot], t: 0, petit: true, dur: 2.6 };
      const p = proj(P.x, yCouloir(P), .3);
      for (let i = 0; i < 90; i++) confettis.push({ x: p.x, y: p.y, vx: rnd(-500, 500), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', COULEURS[P.slot], '#fff']), t: rnd(1.5, 2.6), s: rnd(6, 12) });
    }
    S.mots.push({ P, txt: ['1er', '2e', '3e', '4e'][P.rang - 1] + ' · ' + P.temps.toFixed(2).replace('.', ',') + ' s', c: P.rang === 1 ? '#ffd36a' : '#fff', t: 0, dur: 3 });
    signal(P, 'arrive', { rang: P.rang });
    majManettes();
    if (S.arrives >= P_.length) setTimeout(() => { if (S.phase === 'jeu') terminer(); }, 1800);
    // les derniers ont quelques secondes pour finir
    else if (S.arrives === 1) S.limite = S.chrono + 20;
  }
  function ordi(P, dt) {
    if (S.phase === 'jeu' && S.etape !== 'go' && S.etape !== 'marques') return;
    const N = NIVEAUX[S.niveau];
    if (P.etat === 'plot') {
      if (S.etape === 'marques' && !P.faux && Math.random() < dt * .02) plonger(P);     // il est un peu nerveux…
      if (S.etape === 'go' && S.chrono >= P.ia.reac) plonger(P);
      return;
    }
    if (P.etat !== 'nage' || P.resp >= 0 || P.attente > 0 || P.tasse > 0) return;
    if (P.souffle < P.ia.resp) { respirer(P); P.ia.resp = Math.random() < N.oubli ? rnd(-.1, .05) : rnd(.15, .35); return; }
    P.ia.t -= dt;
    if (P.ia.t <= 0) {
      bras(P, P.cote === 'g' ? 'd' : 'g');
      P.ia.t = 1 / (N.cadence * (1 + rnd(-N.flou, N.flou)));
    }
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'pret' && S.tE > 2.2) etape('marques');
    else if (S.etape === 'marques' && S.tE > S.tGo) etape('go');
    if (S.etape === 'go') {
      S.chrono += dt;
      if (S.limite && S.chrono > S.limite && S.arrives < P_.length) { S.limite = 0; terminer(); }
    }
    for (const P of P_) { if (!humain(P)) ordi(P, dt); bouger(P, dt); }
    // le souffle de chacun sur son téléphone
    S.tEnv = (S.tEnv || 0) - dt;
    if (S.tEnv <= 0) {
      S.tEnv = .2;
      for (const P of P_) {
        if (!P.j || !P.j.actif) continue;
        const s = +P.souffle.toFixed(2), a = +avance(P).toFixed(2);
        if (s !== P.sEnv || a !== P.aEnv) { P.sEnv = s; P.aEnv = a; hote.envoyer(P.j, { t: 'ng', ev: 'etat', s, a, r: P.resp >= 0 ? 1 : 0 }); }
      }
    }
    animer(dt);
  }
  function animer(dt) {
    for (const d of S.gouttes) { d.t += dt; d.vz -= 9 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; }
    S.gouttes = S.gouttes.filter((d) => d.z > -.05 && d.t < 2);
    for (const v of S.vagues) v.t += dt;
    S.vagues = S.vagues.filter((v) => v.t < 1.2);
    for (const m of S.mots) m.t += dt;
    S.mots = S.mots.filter((m) => m.t < (m.dur || 1.3));
    for (const P of P_) {
      // les bulles de celui qui boit la tasse, ou qui n'a plus d'air
      if ((P.tasse > 0 || (P.etat === 'nage' && P.souffle < .2)) && Math.random() < dt * 14) S.bulles.push({ x: P.x + P.dir * .4 + rnd(-.2, .2), y: yCouloir(P) + rnd(-.2, .2), t: 0, r: rnd(.03, .07) });
    }
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < .8);
  }

  // ----- dessin -----
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const nom = (a, dir, f) => `${a}_${dir}_${String(((f % nb(a)) + nb(a)) % nb(a)).padStart(2, '0')}`;
    if (P.etat === 'plot') {
      // sur le plot : il attend, puis se penche « à vos marques » (début du saut)
      if (S.phase === 'jeu' && S.etape === 'marques') return nom('saut', 0, 2);
      return nom('attente', 0, boucle('attente', 1.6, P.slot / 4));
    }
    if (P.etat === 'saut') return nom('saut', 0, Math.min(nb('saut') - 1, 3 + Math.floor(P.t / T_PLONGEON * 3)));
    if (P.etat === 'arrive' && S.phase !== 'salle') {
      if (P.rang === 1 || S.phase === 'fin' && P.rang === 1) return nom('joie', 0, boucle('joie', .9, P.slot / 4));
      if (P.rang && P.rang <= 2) return nom('joie', 0, boucle('joie', 1.2, P.slot / 4));
      return nom('defaite', 0, boucle('defaite', 1.8, P.slot / 4));
    }
    // la nage : chaque mouvement de bras fait avancer d'une demi-boucle, en douceur
    const f = Math.floor((P.fr % 1) * nb('nage'));
    return nom('nage', P.dir > 0 ? 0 : 1, f);
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta;
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu);
    const y = yCouloir(P);
    if (P.etat === 'plot') {
      const p = proj(P.x, y, zPlot());
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
      return;
    }
    if (P.etat === 'saut') {
      // un arc au-dessus de l'eau, le corps qui bascule tête la première
      const u = Math.min(1, P.t / T_PLONGEON);
      const z = zPlot() * (1 - u) + Math.sin(u * Math.PI) * .7 - u * .2;
      const p = proj(P.x, y, z);
      g.save(); g.translate(p.x, p.y - p.k * .4); g.rotate(u * 1.35); g.translate(-p.x, -(p.y - p.k * .4));
      if (P.faux) { g.translate(p.x, p.y); g.rotate(Math.sin(P.t * 20) * .15); g.translate(-p.x, -p.y); }
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
      g.restore();
      return;
    }
    // dans l'eau : on pose le corps sur l'eau, et ce qui est sous la surface prend la couleur de l'eau
    const p = proj(P.x, y, 0);
    const debout = P.etat === 'arrive' && S.phase !== 'salle';
    const off = debout ? 60 : OFF_NAGE;
    const ondule = Math.sin(S.t * 3 + P.slot) * p.k * .012;
    const w = sw / pl.f * s, h = sh / pl.f * s, x0 = p.x + (dx - d.ax) * s, y0 = p.y + (dy - d.ay + off) * s + ondule;
    const surface = p.y + p.k * (debout ? .0 : .02);      // la ligne d'eau, à l'écran
    tmp.width = Math.ceil(w) + 2; tmp.height = Math.ceil(h) + 2;
    gt.clearRect(0, 0, tmp.width, tmp.height);
    gt.drawImage(pl.pages[pg], sx, sy, sw, sh, 0, 0, w, h);
    gt.globalCompositeOperation = 'source-atop';
    const ly = surface - y0;
    const gr = gt.createLinearGradient(0, ly - p.k * .02, 0, ly + p.k * .25);
    gr.addColorStop(0, 'rgba(70,190,225,0)'); gr.addColorStop(.15, 'rgba(70,190,225,.45)'); gr.addColorStop(1, 'rgba(40,150,200,.7)');
    gt.fillStyle = gr; gt.fillRect(0, Math.max(0, ly - p.k * .02), tmp.width, tmp.height);
    gt.globalCompositeOperation = 'source-over';
    // la tête qui sort pour respirer
    if (P.resp >= 0) { g.save(); g.translate(0, -Math.sin(P.resp / T_RESPIRE * Math.PI) * p.k * .08); }
    g.drawImage(tmp, x0, y0);
    if (P.resp >= 0) g.restore();
    // le sillage et l'écume autour du nageur
    g.save(); g.globalAlpha = .55 + Math.min(.35, P.v * .2);
    g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, p.k * .018);
    const a = proj(P.x - P.dir * .6, y, 0), b = proj(P.x + P.dir * .55, y, 0);
    g.beginPath(); g.ellipse((a.x + b.x) / 2, surface + p.k * .01, Math.abs(b.x - a.x) / 2, p.k * .12 * S35, 0, 0, TAU); g.stroke();
    if (P.v > .4) {
      g.globalAlpha = Math.min(.7, P.v * .3); g.fillStyle = '#ffffff';
      for (let q = 0; q < 4; q++) { const e = proj(P.x - P.dir * (.7 + q * .22), y + Math.sin(S.t * 9 + q) * .06, 0); g.beginPath(); g.arc(e.x, e.y, p.k * (.05 - q * .009), 0, TAU); g.fill(); }
    }
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom) return;
    const y = yCouloir(P);
    const t = P.etat === 'plot' ? proj(P.x, y, zPlot() + 1.4) : proj(P.x, y, P.etat === 'arrive' && S.phase !== 'salle' ? 1.1 : .42);
    const fs = Math.max(11, Math.min(20, t.k * .15));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
    // la jauge de souffle : une bulle qui se vide
    if (P.etat === 'nage' && S.phase === 'jeu') {
      const r = fs * .55, bx = t.x + tw / 2 + r * 1.4, by = t.y - fs * .82;
      g.fillStyle = '#ffffff55'; g.beginPath(); g.arc(bx, by, r, 0, TAU); g.fill();
      g.fillStyle = P.souffle < .25 ? '#ff4f6a' : '#39d0ff';
      g.beginPath(); g.moveTo(bx, by); g.arc(bx, by, r, -Math.PI / 2, -Math.PI / 2 + TAU * P.souffle); g.closePath(); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, r, 0, TAU); g.stroke();
    }
  }
  function dessinerEau() {
    for (const v of S.vagues) {
      const p = proj(v.x, v.y, 0), u = v.t / 1.2, r = p.k * v.r * (.3 + u);
      g.save(); g.globalAlpha = (1 - u) * .7; g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(1.5, p.k * .02 * (1 - u));
      g.beginPath(); g.ellipse(p.x, p.y, r, r * S35 * .8, 0, 0, TAU); g.stroke(); g.restore();
    }
    for (const b of S.bulles) {
      const p = proj(b.x, b.y, b.t * .25), u = b.t / .8;
      g.save(); g.globalAlpha = 1 - u; g.strokeStyle = '#ffffff'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(p.x, p.y, p.k * b.r, 0, TAU); g.stroke(); g.restore();
    }
  }
  function dessinerGouttes() {
    g.fillStyle = '#ffffff';
    for (const d of S.gouttes) {
      const p = proj(d.x, d.y, Math.max(0, d.z));
      g.globalAlpha = Math.min(1, 1.5 - d.t); g.beginPath(); g.arc(p.x, p.y, Math.max(1.5, p.k * .022), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#2a8ab0'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement de la piscine…', W / 2, H / 2);
      return;
    }
    dessinerEau();
    [...P_].sort((a, b) => b.couloir - a.couloir).forEach(dessinerP);
    dessinerGouttes();
    P_.forEach(etiquette);
  }
  function cartes() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const places = [[0, 0], [1, 0], [0, 1], [1, 1]];
    P_.forEach((P, i) => {
      const [c, l] = places[i];
      const w = u * 28, h = u * 10.5;
      const x = c ? W - w - W * .015 : W * .015, y = u * 2 + l * (h + u * 2);
      g.save();
      g.fillStyle = '#0a2a3ae6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = P.tasse > 0 ? 'ko' : P.rang === 1 ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      g.textAlign = 'right'; g.fillStyle = P.rang ? '#ffd36a' : '#ffffffaa';
      g.fillText(P.rang ? ['1er', '2e', '3e', '4e'][P.rang - 1] : `${Math.min(S.longueurs, P.longueur + 1)}/${S.longueurs}`, x + w - u * 1.6, y + h * .32);
      const k = avance(P), bx = x + u * 11.4, bw = w - u * 13, by = y + h * .62;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * k), u * 1.3, u * .65); g.fill();
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const m of S.mots) {
      const P = m.P, p = proj(P.x, yCouloir(P), 1.3 + m.t * .5), dur = m.dur || 1.3, a = Math.min(1, (dur - m.t) * 3);
      g.globalAlpha = a; g.font = `${u * (m.petit ? 2.8 : 3.6)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#0a2a3a'; g.lineJoin = 'round'; g.strokeText(m.txt, p.x, p.y);
      g.fillStyle = m.c; g.fillText(m.txt, p.x, p.y); g.globalAlpha = 1;
    }
    // le chrono, en haut au milieu
    if (S.phase === 'jeu' && S.etape === 'go') {
      const txt = S.chrono.toFixed(2).replace('.', ',');
      g.font = `${u * 5}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      const tw = u * 16;
      g.fillStyle = '#0a2a3ae6'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 10, tw, u * 7.5, u * 2); g.fill();
      g.fillStyle = '#fff'; g.fillText(txt, W / 2, H - u * 6);
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur || (S.etape === 'go' && S.texte.txt.startsWith('À VOS'))) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .3); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#0a2a3a'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous && S.etape !== 'go') {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#0a2a3ad9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
        if (S.phase === 'salle') vitrineAnim(dt);
        if (S.phase === 'fin') for (const P of P_) bouger(P, dt);
        animer(dt);
      }
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : des nageurs font des longueurs
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    P_ = [0, 1, 2, 3].slice(0, n).map((s, i) => { const P = nouveauP(null, s, ''); P.couloir = n <= 2 ? i + 1 : i; return P; });
    if (D) vitrinePlacer();
  }
  function vitrinePlacer() {
    placer();
    P_.forEach((P, i) => { P.etat = 'nage'; P.x = xMur(-1) + 1 + i * 2.2; P.v = 1; });
  }
  function vitrineAnim(dt) {
    if (P_.length && P_[0].etat === 'plot') vitrinePlacer();
    for (const P of P_) {
      if (P.ia.t <= 0 && P.resp < 0) { bras(P, P.cote === 'g' ? 'd' : 'g'); P.ia.t = 1 / rnd(2.2, 2.8); }
      P.ia.t -= dt; if (P.souffle < .3) respirer(P);
      bouger(P, dt);
    }
    animer(dt);
  }

  // ----- boutons télé -----
  $('#ng-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#ng-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#ng-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('long', (v) => { S.longueurs = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif || e.repeat) return;
    const P = P_.find((Q) => Q.j && Q.j.souris); if (!P) return;
    if (['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code)) { e.preventDefault(); bras(P, 'g'); }
    if (['ArrowRight', 'KeyD'].includes(e.code)) { e.preventDefault(); bras(P, 'd'); }
    if (['ArrowUp', 'Space', 'KeyW', 'KeyZ'].includes(e.code)) { e.preventDefault(); respirer(P); }
  });

  return {
    id: 'nage',
    debug: { S, IMG, proj, get P() { return P_; }, bras, respirer },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.gouttes = []; S.vagues = []; S.bulles = []; S.mots = []; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      majOrdisDefaut(); vitrine();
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
      if (d.t === 'bras' && P) bras(P, d.c === 'd' ? 'd' : 'g');
      else if (d.t === 'respire' && P) respirer(P);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
