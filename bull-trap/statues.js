// 1, 2, 3… BOOMIX ! : une fête foraine au coucher du soleil (rendue dans Blender). Quatre couloirs montent
// vers la scène où le lama BOOMIX, derrière son pupitre de DJ, compte dos tourné : « 1, 2, 3… BOOMIX ! ».
// Pendant qu'il compte, on court en tapant GAUCHE, DROITE, GAUCHE… sur le téléphone. Au mot « BOOMIX ! »
// il se retourne : il faut être figé. Celui qui bouge encore tombe et repart du départ.
// Le premier qui franchit la ligne d'arrivée gagne la manche.
// Les personnages viennent de la bibliothèque de gestes (même caméra orthographique que le décor).
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const FOULEE = .2;              // mètres par pas (un pas = une touche)
const VMAX = 1.7;               // vitesse de pointe
const LACHE = .26;              // sans nouvelle touche pendant ce temps, on freine
const SEUIL = .2;              // plus vite que ça quand le lama regarde : attrapé
const T_TOURNE = .5, GRACE = .12, T_CHUTE = 1.1;
const PERSO = { jeu: 'statues', ppu: 120 };
const NIVEAUX = [
  { nom: 'Facile', cadence: 5.2, react: .42, gourmand: .4 },
  { nom: 'Normal', cadence: 6.6, react: .24, gourmand: .25 },
  { nom: 'Fort', cadence: 8.2, react: .12, gourmand: .1 },
];
const MOTS = ['1', '2', '3…', 'BOOMIX !'];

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
  mot: (i) => { const f = [392, 440, 494, 0][i]; if (f) sonOsc(f, f, .22, .2, 'triangle'); else { sonOsc(523, 1046, .28, .25, 'square'); sonOsc(784, 784, .18, .4, 'triangle', .1); } },
  tourne: () => { sonBruit(1800, 1.2, .25, .35, 'bandpass'); sonOsc(300, 900, .12, .3, 'sawtooth'); },
  attrape: () => { sonOsc(880, 220, .3, .45, 'square'); sonOsc(660, 160, .2, .5, 'sawtooth', .05); },
  chute: () => { sonOsc(160, 60, .4, .3, 'sine'); sonBruit(500, .9, .35, .25, 'lowpass'); },
  pouf: () => { sonBruit(2400, .7, .3, .4, 'highpass'); sonOsc(500, 1200, .1, .25, 'triangle'); },
  pas: (c) => sonBruit(c ? 900 : 700, 3, .06, .04, 'bandpass'),
  arrivee: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => sonOsc(f, f, .2, i === 4 ? .7 : .14, 'triangle', i * .09)); },
};
habiller('statues', SONS, { mot: (i) => ({ v: i }), pas: () => ({ vol: .45, ecart: 60 }) });

export function creerStatues(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#3a2a6a center/cover no-repeat';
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
  const IMG = { pret: false, erreur: '', lama: [], pupitre: null, mot: null };
  { const i = new Image(); i.onload = () => { IMG.mot = i; }; i.src = 'boomix/mot.webp?v=1'; }
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('statues/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(statues/fond.jpg?v=1)';
      return Promise.all([img('statues/fond.jpg?v=1'), img('statues/pupitre.webp?v=1').then((i) => { IMG.pupitre = i; }),
        ...Array.from({ length: d.lama.n }, (_, k) => img(`statues/lama_${k}.webp?v=1`).then((i) => { IMG.lama[k] = i; }))]);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images de la fête introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  // le lama : 'compte' (dos tourné), 'tourne' (il se retourne), 'regarde', 'retour' (il se remet dos)
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, manche: 0, but: 2, niveau: 1, ordis: -1,
    lama: 'compte', tL: 0, dureeL: 2, mot: -1, plan: [], vue: 0, balai: 0,
    texte: null, sous: '', gagnant: null, tBip: 0, poufs: [], bulles: [], finDans: -1,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#st-salle'), aideClavier = $('#st-souris');

  const yDepart = () => D.depart - .55;
  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, couloir: 0, y: 0, v: 0, cad: 0, tPas: -9, cote: '', fr: 0, fige: null,
      chute: -1, pouf: -1, fini: false, manches: 0, joie: false, triste: false,
      st: { attrape: 0, pas: 0 }, ia: { t: 0, delai: 0, arret: false, vu: false, gourmand: 0 } };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const xDe = (P) => D.couloirs[P.couloir];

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
    document.querySelectorAll('#st-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#st-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#st-format').textContent = !n ? 'En attente des joueurs…' : `${tot} coureur${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  const regarde = () => S.lama === 'tourne' || S.lama === 'regarde';
  function ecran(j) {
    const P = pDe(j);
    const etape = S.phase === 'jeu' ? (!P ? 'regarde_partie' : P.chute >= 0 || P.pouf >= 0 ? 'attrape' : S.etape) : S.phase;
    return {
      t: 'ecran', jeu: 'statues', phase: S.phase, etape, nb: joueurs.length,
      manches: P ? P.manches : 0, but: S.but, manche: S.manche, lama: regarde() ? 'regarde' : 'compte',
      avance: P && D ? +borne((P.y - yDepart()) / (D.arrivee - yDepart()), 0, 1).toFixed(2) : 0,
      gagnant: S.gagnant ? S.gagnant.nom : '',
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'st', ev, ...x }); }
  function signalTous(ev, x) { P_.forEach((P) => signal(P, ev, x)); }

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
    S.phase = 'jeu'; S.manche = 0;
    nouvelleManche();
  }
  function placer() {
    P_.forEach((P) => Object.assign(P, { y: yDepart(), v: 0, cad: 0, tPas: -9, cote: '', fr: 0, fige: null, chute: -1, pouf: -1, fini: false, joie: false, triste: false, ia: { t: rnd(0, .3), delai: 0, arret: false, vu: false, gourmand: 0 } }));
  }
  function nouvelleManche() {
    S.manche++; S.gagnant = null; S.poufs = []; S.bulles = []; S.finDans = -1;
    placer(); lamaDos();
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: 'PRÊTS ?', c: '#ffd36a', t: 0 };
    S.sous = 'Tapez GAUCHE, DROITE… pour courir · au mot BOOMIX, ne bougez plus !';
    SON.bip(520);
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'jeu') { S.texte = { txt: 'PARTEZ !', c: '#ff4fb4', t: 0 }; S.sous = 'Le lama compte… courez ! Au mot BOOMIX, statue !'; SON.boum(); compter(); }
    majManettes();
  }
  // le lama se remet dos tourné et prépare son compte : parfois vite, parfois avec un faux suspense
  function lamaDos() { S.lama = 'compte'; S.tL = 0; S.mot = -1; S.vue = 0; S.plan = []; }
  function compter() {
    lamaDos();
    const style = Math.random();
    let t = rnd(.3, .7);
    for (let i = 0; i < 4; i++) {
      S.plan.push(t);
      const pas = style < .25 ? rnd(.22, .32) : style < .7 ? rnd(.45, .7) : rnd(.35, 1.1);
      t += i === 2 && Math.random() < .45 ? pas + rnd(.6, 1.8) : pas;   // le « 3… » qui traîne
    }
    S.dureeL = S.plan[3];
  }
  function finManche(P) {
    S.gagnant = P; P.manches++; P.joie = true; P.fini = true;
    for (const Q of P_) if (Q !== P) Q.triste = true;
    signal(P, 'gagne');
    S.texte = { txt: `${P.nom.toUpperCase()} GAGNE LA MANCHE !`, c: COULEURS[P.slot], t: 0, petit: true, dur: 3.2 };
    S.sous = `Manche ${S.manche} · premier à ${S.but} manche${S.but > 1 ? 's' : ''}`;
    SONS.arrivee(); SON.bravo();
    for (let i = 0; i < 90; i++) { const p = proj(xDe(P), D.arrivee, .3); confettis.push({ x: p.x, y: p.y, vx: rnd(-500, 500), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', COULEURS[P.slot], '#fff']), t: rnd(1.5, 2.6), s: rnd(6, 12) }); }
    S.lama = 'fete'; S.tL = 0;
    etape('manche');
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.manches - a.manches || a.st.attrape - b.st.attrape || b.y - a.y);
    const champion = classe[0];
    P_.forEach((P) => { P.joie = P === champion; P.triste = P !== champion; });
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'VICTOIRE !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P) => {
        const det = `${P.st.attrape} fois attrapé${P.st.attrape > 1 ? 's' : ''} · ${P.st.pas} pas`;
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.manches, affiche: `${P.manches} manche${P.manches > 1 ? 's' : ''}`, detail: det });
        if (!P.j || !joueurs.includes(P.j)) return;
        const rang = classe.indexOf(P) + 1;
        hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Champion des statues avec ${P.manches} manche${P.manches > 1 ? 's' : ''} !` : `${P.manches} manche${P.manches > 1 ? 's' : ''} · ${det}` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- courir -----
  function pas(P, cote) {
    if ((S.phase !== 'jeu' && S.phase !== 'salle') || S.etape !== 'jeu' || P.chute >= 0 || P.pouf >= 0 || P.fini) return;
    const dt = S.t - P.tPas;
    if (cote && cote === P.cote) { P.tPas = S.t; P.cad *= .5; return; }   // deux fois le même pied : on trébuche
    P.cote = cote; P.tPas = S.t; P.st.pas++;
    const c = dt > .9 ? 3 : 1 / Math.max(.07, dt);
    P.cad = P.cad ? P.cad * .55 + c * .45 : c;
    if (humain(P)) SONS.pas(cote === 'd');
  }
  function bouger(P, dt) {
    if (P.chute >= 0) {
      P.chute += dt; P.y += P.v * Math.max(0, .3 - P.chute) * dt * 2; P.v *= Math.exp(-6 * dt);
      if (P.chute >= T_CHUTE) { P.chute = -1; P.pouf = 0; S.poufs.push({ x: xDe(P), y: P.y, t: 0 }); SONS.pouf(); }
      return;
    }
    if (P.pouf >= 0) {
      P.pouf += dt;
      if (P.pouf > .35 && P.y > yDepart()) { P.y = yDepart(); P.v = 0; P.cad = 0; S.poufs.push({ x: xDe(P), y: P.y, t: 0 }); }
      if (P.pouf > .8) { P.pouf = -1; majManettes(); }
      return;
    }
    const enCourse = S.t - P.tPas < LACHE && !P.fini;
    const cible = enCourse ? Math.min(VMAX, P.cad * FOULEE) : 0;
    const k = cible > P.v ? 5 : 9;      // on démarre en douceur, on freine sec
    P.v += (cible - P.v) * (1 - Math.exp(-k * dt));
    if (P.v < .02) P.v = 0;
    P.y += P.v * dt;
    P.fr = (P.fr + dt * P.v * .62) % 1;
    if (P.v > SEUIL) P.fige = null;
  }
  function attraper(P) {
    P.chute = 0; P.fige = null; P.st.attrape++;
    S.bulles.push({ P, txt: pick(['BOUGÉ !', 'VU !', 'ATTRAPÉ !', 'RETOUR !']), c: '#ff4fb4', t: 0 });
    SONS.attrape(); setTimeout(SONS.chute, 280);
    signal(P, 'attrape');
    majManettes();
  }
  function ordi(P, dt) {
    if (P.chute >= 0 || P.pouf >= 0 || P.fini || S.etape !== 'jeu') return;
    const N = NIVEAUX[S.niveau];
    // il entend « BOOMIX ! » : il lui faut son temps de réaction pour s'arrêter (et parfois il en veut trop)
    const I = P.ia;
    if (regarde() && !I.vu) { I.vu = true; if (!I.arret) I.delai = N.react * rnd(.7, 1.4); I.gourmand = Math.random() < N.gourmand ? rnd(.25, .6) : 0; }
    if (S.lama === 'compte' && S.mot < 2) { I.vu = false; I.arret = false; I.delai = 0; I.gourmand = 0; }
    // les malins s'arrêtent déjà sur un « 3… » qui traîne
    if (S.lama === 'compte' && S.mot === 2 && !I.arret && S.tL - S.plan[2] > .5 && S.niveau > 0 && Math.random() < dt * 2) I.arret = true;
    if (I.delai > 0) { I.delai -= dt; tape(); if (I.delai <= 0) I.arret = true; return; }
    if (I.gourmand > 0 && regarde()) { I.gourmand -= dt; tape(); return; }
    if (I.arret || regarde()) return;
    tape();
    function tape() {
      I.t -= dt;
      if (I.t <= 0) { pas(P, P.cote === 'g' ? 'd' : 'g'); I.t = 1 / (N.cadence * rnd(.85, 1.15)); }
    }
  }
  function majLama(dt) {
    S.tL += dt;
    if (S.lama === 'compte') {
      while (S.mot < 3 && S.tL >= S.plan[S.mot + 1]) {
        S.mot++; SONS.mot(S.mot);
        S.bulleMot = { txt: MOTS[S.mot], t: 0, gros: S.mot === 3 };
        if (S.mot === 3) { S.lama = 'tourne'; S.tL = 0; SONS.tourne(); signalTous('regarde'); majManettes(); }
      }
    } else if (S.lama === 'tourne') {
      S.vue = Math.min(1, S.tL / T_TOURNE);
      if (S.tL >= T_TOURNE) { S.lama = 'regarde'; S.tL = 0; S.dureeL = rnd(1.5, 2.8); S.balai = 0; }
    } else if (S.lama === 'regarde') {
      S.vue = 1;
      if (S.tL > GRACE) for (const P of P_) if (P.chute < 0 && P.pouf < 0 && !P.fini && P.v > SEUIL) attraper(P);
      S.balai = (S.balai + dt / S.dureeL);
      if (S.tL >= S.dureeL) { S.lama = 'retour'; S.tL = 0; SONS.tourne(); }
    } else if (S.lama === 'retour') {
      S.vue = Math.max(0, 1 - S.tL / (T_TOURNE * .8));
      if (S.vue <= 0) { compter(); signalTous('compte'); majManettes(); }
    } else if (S.lama === 'fete') {
      S.vue = Math.min(1, S.vue + dt / T_TOURNE);
    }
  }
  function maj(dt) {
    S.t += dt; S.tE += dt;
    for (const P of P_) {
      if (!humain(P)) ordi(P, dt);
      bouger(P, dt);
      if (S.etape === 'jeu' && !P.fini && P.chute < 0 && P.pouf < 0 && P.y >= D.arrivee && !S.gagnant) finManche(P);
    }
    if (S.etape === 'pret') {
      const r = Math.ceil(3 - S.tE);
      if (r !== S.tBip && r > 0) { S.tBip = r; SON.bip(440); }
      if (S.tE >= 3) etape('jeu');
    } else if (S.etape === 'jeu') {
      majLama(dt);
    } else if (S.etape === 'manche') {
      majLama(dt);
      if (S.tE >= 3.8) {
        if (S.gagnant && S.gagnant.manches >= S.but) terminer();
        else nouvelleManche();
      }
    }
    // l'avancée de chacun sur son téléphone
    S.tAv = (S.tAv || 0) - dt;
    if (S.tAv <= 0) {
      S.tAv = .25;
      for (const P of P_) {
        if (!P.j || !P.j.actif) continue;
        const a = +borne((P.y - yDepart()) / (D.arrivee - yDepart()), 0, 1).toFixed(2);
        if (a !== P.avEnvoye) { P.avEnvoye = a; hote.envoyer(P.j, { t: 'st', ev: 'avance', a }); }
      }
    }
    animer(dt);
  }
  function animer(dt) {
    for (const p of S.poufs) p.t += dt;
    S.poufs = S.poufs.filter((p) => p.t < .7);
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.2);
    if (S.bulleMot) { S.bulleMot.t += dt; if (S.bulleMot.t > (S.bulleMot.gros ? 1.3 : .7)) S.bulleMot = null; }
  }

  // ----- dessin -----
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const une = (n, u) => Math.floor(Math.min(nb(n) - 1, Math.max(0, u) * nb(n)));
    const nom = (a, dir, f) => `${a}_${dir}_${String(f % nb(a)).padStart(2, '0')}`;
    if (P.chute >= 0) return nom('chute_avant', 0, une('chute_avant', P.chute / (T_CHUTE * .8)));
    if (P.joie) return nom(S.phase === 'fin' ? 'danse1' : 'joie', 0, boucle(S.phase === 'fin' ? 'danse1' : 'joie', S.phase === 'fin' ? 1.4 : .9, P.slot / 4));
    if (P.triste) return nom('defaite', 0, boucle('defaite', 1.8, P.slot / 4));
    if (P.v > SEUIL * .7) {
      const a = P.v > 1.2 ? 'sprint' : 'course';
      const f = Math.floor(P.fr * nb(a)) % nb(a);
      P.fige = nom(a, 0, f);
      return P.fige;
    }
    // immobile pendant que le lama regarde : on reste figé dans la pose où l'on s'est arrêté
    if (P.fige && S.phase === 'jeu' && S.etape === 'jeu' && S.lama !== 'compte') return P.fige;
    P.fige = null;
    return nom('attente', 0, boucle('attente', 1.6, P.slot / 4));
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta;
    if (P.pouf >= 0 && P.pouf < .35) return;     // il disparaît dans le nuage, réapparaît au départ
    const p = proj(xDe(P), P.y, 0);
    // anneau de couleur sous les pieds
    g.save(); g.globalAlpha = .85;
    g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, p.k * .04);
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .34, p.k * .34 * S35, 0, 0, TAU); g.stroke();
    g.restore();
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu);
    g.save();
    // une statue qui vacille un peu pour garder l'équilibre
    if (P.fige && S.lama !== 'compte' && P.v < SEUIL && S.etape === 'jeu') {
      g.translate(p.x, p.y); g.rotate(Math.sin(S.t * 7 + P.slot * 2) * .035); g.translate(-p.x, -p.y);
    }
    if (P.chute >= 0 && P.chute < .5) g.filter = 'brightness(1.2) sepia(.4) saturate(2) hue-rotate(-40deg)';
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom || (P.pouf >= 0 && P.pouf < .35)) return;
    const t = proj(xDe(P), P.y, 1.85);
    const fs = Math.max(11, Math.min(20, t.k * .15));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.5, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y - fs * .82);
  }
  function dessinerLama() {
    const L = D.lama;
    const n = L.n - 1, k = Math.round(S.vue * n);
    const im = IMG.lama[k]; if (!im) return;
    const p = proj(D.lama_xyz[0], D.lama_xyz[1], D.lama_xyz[2]);
    // il se dandine en comptant, sursaute en se retournant, danse à la fin
    let dy = 0, sc = 1;
    if (S.lama === 'compte') dy = -Math.abs(Math.sin(S.t * 5)) * p.k * .04;
    if (S.lama === 'tourne') sc = 1 + Math.sin(S.vue * Math.PI) * .06;
    if (S.lama === 'fete' || S.phase === 'fin') dy = -Math.abs(Math.sin(S.t * 7)) * p.k * .1;
    const s = L.k * ech * sc;
    g.drawImage(im, p.x - L.ax * s, p.y + dy - L.ay * s, im.width * s, im.height * s);
    // son pupitre de DJ, par-dessus (il cache le bas de son sweat)
    const [bx, by, bw, bh] = D.pupitre;
    g.drawImage(IMG.pupitre, ox + bx * ech, oy + by * ech, bw * ech, bh * ech);
  }
  // quand le lama regarde : un projecteur rose balaie la piste
  function dessinerRegard() {
    if (!(S.lama === 'regarde' || S.lama === 'tourne')) return;
    const a = S.lama === 'tourne' ? S.vue : 1;
    const o = proj(D.lama_xyz[0], D.lama_xyz[1], D.lama_xyz[2] + 1.6);
    const u = .5 + .5 * Math.sin(S.balai * TAU * 1.3 - Math.PI / 2);
    const xc = -3.8 + u * 7.6;
    const b1 = proj(xc - 1.1, yDepart() - .4, 0), b2 = proj(xc + 1.1, yDepart() - .4, 0);
    g.save(); g.globalCompositeOperation = 'lighter';
    const gr = g.createLinearGradient(o.x, o.y, (b1.x + b2.x) / 2, b1.y);
    gr.addColorStop(0, `rgba(255,79,180,${.38 * a})`); gr.addColorStop(1, 'rgba(255,79,180,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(o.x - o.k * .1, o.y); g.lineTo(o.x + o.k * .1, o.y); g.lineTo(b2.x, b2.y); g.lineTo(b1.x, b1.y); g.closePath(); g.fill();
    // un voile rose léger sur toute la piste : on sent qu'il regarde
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = .1 * a; g.fillStyle = '#ff2a8a'; g.fillRect(0, 0, W, H);
    g.restore();
  }
  function dessinerPoufs() {
    for (const pf of S.poufs) {
      const p = proj(pf.x, pf.y, .4), u = pf.t / .7;
      g.save(); g.globalAlpha = 1 - u;
      for (let q = 0; q < 7; q++) {
        const a = q * TAU / 7 + pf.t, r = p.k * (.15 + u * .45);
        g.fillStyle = q % 2 ? '#ffffff' : '#ffd6f0';
        g.beginPath(); g.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * .6, p.k * (.16 - u * .08), 0, TAU); g.fill();
      }
      g.restore();
    }
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#3a2a6a'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement de la fête…', W / 2, H / 2);
      return;
    }
    dessinerLama();
    dessinerRegard();
    [...P_].sort((a, b) => b.y - a.y).forEach(dessinerP);
    dessinerPoufs();
    P_.forEach(etiquette);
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
      const x = c ? W - w - W * .015 : W * .015, y = H * .36 + l * (h + u * 2);
      g.save();
      g.fillStyle = '#1a0f33e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = P.chute >= 0 ? 'ko' : P.joie ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      // la barre d'avancée vers l'arrivée
      const k = borne((P.y - yDepart()) / (D.arrivee - yDepart()), 0, 1), bx = x + u * 11.4, bw = u * 11, by = y + h * .62;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * k), u * 1.3, u * .65); g.fill();
      for (let q = 0; q < S.but; q++) etoile(x + w - u * 2.4 - q * u * 2.8, y + h * .32, u * 1.15, q < P.manches ? '#ffd36a' : '#ffffff22');
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const b of S.bulles) {
      const P = b.P, p = proj(xDe(P), P.y, 2.2 + b.t * .8), a = Math.min(1, (1.2 - b.t) * 3);
      g.globalAlpha = a; g.font = `${u * 3.6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, p.y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, p.y); g.globalAlpha = 1;
    }
    // le compte du lama, dans une bulle au-dessus de sa tête
    if (S.bulleMot && IMG.pret) {
      const b = S.bulleMot, p = proj(D.lama_xyz[0] + 2.4, D.lama_xyz[1], D.lama_xyz[2] + 1.9);
      const e = b.t < .15 ? 1 - Math.pow(1 - b.t / .15, 3) : 1, a = b.t > (b.gros ? 1.0 : .5) ? Math.max(0, 1 - (b.t - (b.gros ? 1.0 : .5)) / .3) : 1;
      g.save(); g.globalAlpha = a; g.translate(b.gros ? W / 2 : p.x, b.gros ? H * .4 : p.y); g.scale(.5 + .5 * e, .5 + .5 * e);
      g.font = `${u * (b.gros ? 13 : 7)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (!b.gros) {
        const tw = g.measureText(b.txt).width + u * 4;
        g.fillStyle = '#fffdf5'; g.beginPath(); g.roundRect(-tw / 2, -u * 4.6, tw, u * 9.2, u * 3); g.fill();
        g.beginPath(); g.moveTo(-tw / 2 + u * 1.5, u * 3); g.lineTo(-tw / 2 - u * 2, u * 5.5); g.lineTo(-tw / 2 + u * 4, u * 4.4); g.fill();
        g.fillStyle = '#8b3dff'; g.fillText(b.txt, 0, u * .3);
      } else if (IMG.mot) {
        // jamais le mot tapé : le vrai logo BOOMIX, qui claque, suivi d'un « ! »
        const h = u * 17, w = h * IMG.mot.width / IMG.mot.height;
        g.rotate(-.05); g.drawImage(IMG.mot, -w / 2 - u * 3, -h / 2, w, h);
        g.lineWidth = u * 1.6; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText('!', w / 2 + u * 1, u * .5);
        g.fillStyle = '#ff4fb4'; g.fillText('!', w / 2 + u * 1, u * .5);
      }
      g.restore();
    }
    if (S.phase === 'jeu' && S.etape === 'pret') {
      const r = Math.max(1, Math.ceil(3 - S.tE)), f = (3 - S.tE) % 1;
      g.save(); g.globalAlpha = .9; g.translate(W / 2, H * .5); g.scale(1 + f * .25, 1 + f * .25);
      g.font = `${u * 22}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.6; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(r, 0, 0);
      g.fillStyle = '#ffd36a'; g.fillText(r, 0, 0); g.restore();
    }
    if (S.phase === 'jeu' && S.etape === 'jeu' && S.lama === 'regarde') {
      g.save(); g.globalAlpha = .9 + .1 * Math.sin(S.t * 10);
      g.font = `${u * 6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.2; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText('STATUE !', W / 2, H * .9);
      g.fillStyle = '#ff4fb4'; g.fillText('STATUE !', W / 2, H * .9); g.restore();
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .3); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous && S.etape !== 'jeu') {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#1a0f33d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
        if (S.phase === 'fin') { S.vue = Math.min(1, S.vue + dt * 2); for (const P of P_) bouger(P, dt); }
        animer(dt);
      }
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : le lama compte et se retourne, des coureurs s'entraînent
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    P_ = [0, 1, 2, 3].slice(0, n).map((s, i) => { const P = nouveauP(null, s, ''); P.couloir = n <= 2 ? i + 1 : i; return P; });
    if (D) placer();
    S.etape = 'jeu'; compter(); S.etape = '';
  }
  function vitrineAnim(dt) {
    if (!P_.length || P_[0].y === 0) placer();
    const e = S.etape; S.etape = 'jeu';
    for (const P of P_) { ordi(P, dt); bouger(P, dt); if (P.y >= D.arrivee - .3) { P.y = yDepart(); P.v = 0; } }
    S.tE += dt; majLama(dt);
    S.etape = e;
    animer(dt);
  }

  // ----- boutons télé -----
  $('#st-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#st-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#st-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('but', (v) => { S.but = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  addEventListener('keydown', (e) => {
    if (!actif || e.repeat) return;
    const P = P_.find((Q) => Q.j && Q.j.souris); if (!P) return;
    if (['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code)) { e.preventDefault(); pas(P, 'g'); }
    if (['ArrowRight', 'KeyD'].includes(e.code)) { e.preventDefault(); pas(P, 'd'); }
  });

  return {
    id: 'statues',
    debug: { S, IMG, proj, get P() { return P_; }, pas },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.poufs = []; S.bulles = []; S.tE = 0;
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
      if (d.t === 'pas' && P) pas(P, d.c === 'd' ? 'd' : 'g');
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
