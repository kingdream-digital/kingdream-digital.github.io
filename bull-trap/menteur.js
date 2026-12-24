// QUI EST LE MENTEUR ? : un plateau de jeu télévisé (rendu dans Blender), un mur d'écrans au fond et
// quatre podiums lumineux. Chaque manche, tout le monde reçoit le même mot secret sur son téléphone…
// sauf un joueur, le menteur, qui ne connaît que le thème. Chacun son tour, on tape un indice d'un mot
// (deux tours), on débat à voix haute, puis tout le monde vote. Le menteur démasqué a une dernière
// chance : retrouver le mot parmi six. Il faut être au moins 3.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=12';
import { plancheDe } from './perso.js?v=13';
import { THEMES } from './menteur_mots.js?v=1';
import { comparer, normaliser } from './gribouille.js?v=2';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'menteur' };
const T = { lecture: 9, indice: 30, debat: 35, vote: 25, chance: 20, score: 7 };
const TOURS_INDICES = 2;
const MAX = 4;

function sonOsc(f, f2, vol, dur, type = 'sine', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SONS = {
  indice: () => { sonOsc(880, 1320, .12, .1, 'triangle'); sonOsc(1320, 1320, .08, .12, 'triangle', .07); },
  refus: () => { sonOsc(220, 180, .12, .2, 'square'); },
  vote: () => sonOsc(300, 120, .16, .14, 'triangle'),
  roulement: () => { for (let i = 0; i < 18; i++) sonOsc(140 + i * 4, 120, .05 + i * .004, .05, 'triangle', i * .07); },
  attrape: () => { [523, 659, 784, 1046].forEach((f, i) => sonOsc(f, f, .16, .22, 'triangle', i * .09)); },
  rate: () => { [392, 370, 349, 294].forEach((f, i) => sonOsc(f, f * .97, .14, .34, 'sawtooth', i * .3)); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
  devoile: () => { sonOsc(330, 660, .14, .3, 'triangle'); },
  carte: () => sonOsc(1800, 900, .05, .06, 'sine'),
};
habiller('menteur', SONS, { tic: () => ({ vol: .6 }) });

export function creerMenteur(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#140826 center/cover no-repeat';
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
  const rectEcran = () => ({ x: ox + D.ecran.x * ech, y: oy + D.ecran.y * ech, w: D.ecran.w * ech, h: D.ecran.h * ech });

  const IMG = { pret: false, erreur: '' };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    chargement = fetch('menteur/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(menteur/fond.jpg?v=1)';
      return new Promise((ok, ko) => { const i = new Image(); i.onload = ok; i.onerror = () => ko(new Error('fond')); i.src = 'menteur/fond.jpg?v=1'; });
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du plateau introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = {
    phase: 'salle', etape: '', tE: 0, t: 0, manches: 5, manche: 0, theme: '', mot: '', menteur: null,
    ordre: [], tourIndice: 0, parleur: null, reste: 0, votes: new Map(), devoile: 0, accuse: null, attrape: false,
    trouve: null, choixChance: [], reponseChance: '', texte: null, bulles: [], tTic: 0, dejaPris: new Set(), finDans: -1,
  };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#mt-salle');

  const joueurOk = (j) => !j.souris;                    // la souris ne peut pas cacher un mot secret : elle regarde
  function nouveauP(j) {
    return { j, slot: j.slot, nom: j.nom, pts: 0, gain: 0, place: 0, indices: [], vu: false, pret: false, vote: null,
      fois: 0, anim: '', tA: 0, st: { menteur: 0, demasque: 0, flaire: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  const enJeu = () => joueurs.filter(joueurOk);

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
      P_.splice(P_.indexOf(P), 1); S.ordre = S.ordre.filter((Q) => Q !== P);
      S.votes.delete(P); for (const [k, v] of S.votes) if (v === P) S.votes.delete(k);
      if (P_.length < 3) { terminer(); return; }
      if (P === S.menteur) { S.texte = { txt: 'Le menteur est parti !', c: '#ffd36a', t: 0, petit: true }; nouvelleManche(); return; }
      if (P === S.parleur) indiceSuivant();
      placer();
    } else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    const n = enJeu().length;
    $('#mt-go').disabled = n < 3;
    const souris = joueurs.some((j) => j.souris);
    $('#mt-format').textContent = !n ? 'En attente des joueurs…' : n < 3 ? `Il faut au moins 3 joueurs avec un téléphone (${n} pour l'instant).` : `${n} joueurs · ${S.manches} manches` + (souris ? ' · la souris regarde' : '');
  }

  // ce que voit chaque téléphone : jamais le mot pour le menteur, jamais le menteur pour les autres
  function ecran(j) {
    const P = pDe(j);
    const role = S.phase !== 'jeu' ? '' : !P ? 'spectateur' : P === S.menteur ? 'menteur' : 'joueur';
    const fini = ['score'].includes(S.etape);
    const d = {
      t: 'ecran', jeu: 'menteur', phase: S.phase, etape: S.etape, role, nb: enJeu().length,
      pts: P ? P.pts : 0, gain: P ? P.gain : 0, manche: S.manche, manches: S.manches, reste: Math.ceil(S.reste),
      theme: S.theme, parleur: S.parleur ? S.parleur.nom : '', aMoi: !!(P && P === S.parleur && S.etape === 'indices'),
      vu: !!(P && P.vu), pret: !!(P && P.pret), aVote: !!(P && S.votes.has(P)), souris: !!j.souris,
      indices: P_.map((Q) => ({ nom: Q.nom, slot: Q.slot, txt: Q.indices })),
    };
    if (role === 'joueur' || fini) d.mot = S.mot;
    if (S.etape === 'vote' && P) d.cibles = P_.filter((Q) => Q !== P).map((Q) => ({ slot: Q.slot, nom: Q.nom, moi: S.votes.get(P) === Q }));
    if (S.etape === 'chance' && role === 'menteur') d.choix = S.choixChance;
    if (fini || S.etape === 'chance') { d.menteur = S.menteur ? S.menteur.nom : ''; d.attrape = S.attrape; }
    if (fini) { d.trouve = S.trouve; d.reponse = S.reponseChance; }
    return d;
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'mt', ev, ...x }); };

  // ----- la partie -----
  function placer() { P_.forEach((P, i) => { P.place = i; }); }
  function demarrer() {
    if (enJeu().length < 3) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = enJeu().slice(0, MAX).map((j) => nouveauP(j)); placer();
    S.phase = 'jeu'; S.manche = 0; S.dejaPris = new Set(); S.themesPris = [];
    nouvelleManche();
  }
  function nouvelleManche() {
    if (S.manche >= S.manches) { terminer(); return; }
    S.manche++;
    // le thème : un qu'on n'a pas encore eu ; le mot : pas encore sorti
    const themes = Object.keys(THEMES).filter((t) => !S.themesPris.includes(t));
    S.theme = pick(themes.length ? themes : Object.keys(THEMES)); S.themesPris.push(S.theme);
    const mots = THEMES[S.theme].filter((m) => !S.dejaPris.has(m));
    S.mot = pick(mots.length ? mots : THEMES[S.theme]); S.dejaPris.add(S.mot);
    // le menteur : parmi ceux qui l'ont été le moins souvent
    const min = Math.min(...P_.map((P) => P.fois));
    S.menteur = pick(P_.filter((P) => P.fois === min)); S.menteur.fois++; S.menteur.st.menteur++;
    P_.forEach((P) => { P.indices = []; P.vu = false; P.pret = false; P.gain = 0; P.anim = ''; });
    S.votes = new Map(); S.accuse = null; S.attrape = false; S.trouve = null; S.reponseChance = ''; S.bulles = [];
    // l'ordre des indices : on part d'un joueur au hasard (le menteur ne commence jamais)
    let k = (Math.random() * P_.length) | 0;
    if (P_[k] === S.menteur) k = (k + 1) % P_.length;
    S.ordre = P_.map((_, i) => P_[(k + i) % P_.length]);
    S.etape = 'lecture'; S.tE = 0; S.reste = T.lecture; S.parleur = null;
    S.texte = { txt: `MANCHE ${S.manche}`, c: '#ffd36a', t: 0 };
    SONS.carte();
    majManettes();
  }
  function debutIndices() {
    S.etape = 'indices'; S.tourIndice = 0; S.iParleur = -1;
    indiceSuivant();
  }
  function indiceSuivant() {
    S.iParleur++;
    if (S.iParleur >= S.ordre.length) { S.iParleur = 0; S.tourIndice++; }
    if (S.tourIndice >= TOURS_INDICES) { debutDebat(); return; }
    S.parleur = S.ordre[S.iParleur]; S.tE = 0; S.reste = T.indice; S.tTic = 0;
    SON.bip(620);
    majManettes();
  }
  function recevoirIndice(P, txt) {
    if (S.etape !== 'indices' || P !== S.parleur) return;
    txt = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    if (!txt) return;
    // un seul mot (on tolère les mots composés), jamais le mot secret, jamais un indice déjà donné
    if (txt.split(' ').length > 2) { signal(P, 'refus', { pourquoi: 'Un seul mot, s\'il vous plaît.' }); SONS.refus(); return; }
    if (comparer(txt, S.mot) !== 'non' || normaliser(S.mot).includes(normaliser(txt)) && normaliser(txt).length > 3) {
      signal(P, 'refus', { pourquoi: 'Trop proche du mot secret ! Trouvez autre chose.' }); SONS.refus(); return;
    }
    const n = normaliser(txt);
    if (P_.some((Q) => Q.indices.some((i) => normaliser(i) === n))) { signal(P, 'refus', { pourquoi: 'Cet indice a déjà été donné.' }); SONS.refus(); return; }
    P.indices.push(txt);
    S.bulles.push({ P, txt, c: COULEURS[P.slot], t: 0 });
    P.anim = 'pouce'; P.tA = 0;
    SONS.indice();
    indiceSuivant();
  }
  function debutDebat() {
    S.etape = 'debat'; S.tE = 0; S.reste = T.debat; S.parleur = null;
    P_.forEach((P) => { P.pret = false; });
    S.texte = { txt: 'QUI MENT ?', c: '#ff4fb4', t: 0 };
    SON.bip(780);
    majManettes();
  }
  function debutVote() {
    S.etape = 'vote'; S.tE = 0; S.reste = T.vote; S.tTic = 0;
    S.texte = { txt: 'VOTEZ !', c: '#36e3ff', t: 0 };
    SON.bip(880);
    majManettes();
  }
  function recevoirVote(P, slot) {
    if (S.etape !== 'vote') return;
    const Q = P_.find((X) => X.slot === slot && X !== P); if (!Q) return;
    S.votes.set(P, Q); SONS.vote();
    majManettes();
    if (P_.every((X) => S.votes.has(X))) { S.reste = Math.min(S.reste, 1.2); }
  }
  function compter() {
    const n = new Map(); for (const Q of S.votes.values()) n.set(Q, (n.get(Q) || 0) + 1);
    return n;
  }
  function debutDevoile() {
    S.etape = 'devoile'; S.tE = 0; S.reste = 0; S.devoile = 0;
    S.liste = [...S.votes.entries()];
    const n = compter(), max = Math.max(0, ...n.values());
    const tete = [...n.keys()].filter((Q) => n.get(Q) === max);
    S.accuse = tete.length === 1 ? tete[0] : null;            // à égalité, personne n'est accusé : le menteur s'en sort
    S.attrape = S.accuse === S.menteur && max > 0;
    S.texte = null;
    SONS.roulement();
    majManettes();
  }
  function debutChance() {
    S.etape = 'chance'; S.tE = 0; S.reste = T.chance;
    const autres = THEMES[S.theme].filter((m) => m !== S.mot);
    for (let i = autres.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [autres[i], autres[k]] = [autres[k], autres[i]]; }
    S.choixChance = [S.mot, ...autres.slice(0, 5)];
    for (let i = S.choixChance.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [S.choixChance[i], S.choixChance[k]] = [S.choixChance[k], S.choixChance[i]]; }
    S.texte = { txt: 'DERNIÈRE CHANCE !', c: '#ffd36a', t: 0, petit: true };
    majManettes();
  }
  function recevoirChance(P, mot) {
    if (S.etape !== 'chance' || P !== S.menteur || !S.choixChance.includes(mot)) return;
    S.reponseChance = mot; S.trouve = mot === S.mot;
    finManche();
  }
  function finManche() {
    S.etape = 'score'; S.tE = 0; S.reste = T.score;
    const M = S.menteur;
    if (!S.attrape) { M.gain += 3; M.anim = 'danse'; }
    else {
      for (const [P, Q] of S.votes) if (Q === M) { P.gain += 2; P.st.flaire++; }
      M.st.demasque++;
      if (S.trouve) M.gain += 2;
      M.anim = S.trouve ? 'joie' : 'defaite';
    }
    P_.forEach((P) => {
      P.pts += P.gain;
      if (P !== M) P.anim = S.attrape ? (S.votes.get(P) === M ? 'joie' : 'applaudir') : 'etourdi';
      P.tA = 0;
    });
    if (S.attrape && !S.trouve) SONS.attrape(); else SONS.rate();
    const cible = S.attrape && !S.trouve ? P_.filter((P) => P !== M) : [M];
    for (const P of cible) { const p = posP(P); for (let i = 0; i < 26; i++) confettis.push({ x: p.x, y: p.y - p.k * 1.2, vx: rnd(-450, 450), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd36a', '#fff', '#ff4fb4', COULEURS[P.slot]]), t: rnd(1.2, 2), s: rnd(5, 10) }); }
    P_.forEach((P) => signal(P, 'manche', { gain: P.gain }));
    majManettes();
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = ''; S.parleur = null;
    const classe = [...P_].sort((a, b) => b.pts - a.pts);
    const champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : 'applaudir'; P.tA = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .4, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'BRAVO !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `menteur ${P.st.menteur} fois (${P.st.menteur - P.st.demasque} réussi${P.st.menteur - P.st.demasque > 1 ? 's' : ''}) · a flairé le menteur ${P.st.flaire} fois`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Meilleur détective avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const urgent = (n) => { if (S.reste <= n) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } } };
    if (S.etape === 'lecture') {
      S.reste = Math.max(0, T.lecture - S.tE);
      if (S.reste <= 0 || (S.tE > 3 && P_.every((P) => P.vu))) debutIndices();
    } else if (S.etape === 'indices') {
      S.reste = Math.max(0, T.indice - S.tE); urgent(5);
      if (S.reste <= 0) {                                   // trop tard : on passe son tour
        S.bulles.push({ P: S.parleur, txt: '…', c: '#aaa', t: 0 });
        S.parleur.indices.push('…');
        indiceSuivant();
      }
    } else if (S.etape === 'debat') {
      S.reste = Math.max(0, T.debat - S.tE); urgent(5);
      if (S.reste <= 0 || (S.tE > 4 && P_.every((P) => P.pret))) debutVote();
    } else if (S.etape === 'vote') {
      S.reste = Math.max(0, S.reste - dt); urgent(5);
      if (S.reste <= 0) debutDevoile();
    } else if (S.etape === 'devoile') {
      // les votes apparaissent un par un, puis le projecteur sur l'accusé, puis la vérité
      const n = Math.min(S.liste.length, Math.floor((S.tE - .6) / .9) + 1);
      if (n > S.devoile) { S.devoile = n; SONS.vote(); }
      const t1 = .6 + S.liste.length * .9 + 1.2, t2 = t1 + 2.4;
      if (S.tE >= t1 && !S.vuAccuse) { S.vuAccuse = true; if (S.accuse) { S.accuse.anim = 'panique'; S.accuse.tA = 0; } SONS.devoile(); }
      if (S.tE >= t2) { S.vuAccuse = false; if (S.attrape) debutChance(); else finManche(); }
    } else if (S.etape === 'chance') {
      S.reste = Math.max(0, T.chance - S.tE); urgent(5);
      if (S.reste <= 0) { S.trouve = false; finManche(); }
    } else if (S.etape === 'score') {
      S.reste = Math.max(0, T.score - S.tE);
      if (S.reste <= 0) nouvelleManche();
    }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 4; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 3);
    for (const P of P_) { P.tA += dt; if (P.anim === 'pouce' && P.tA > 1.4) P.anim = ''; }
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 1.8) S.texte = null; }
  }

  // ----- dessin -----
  function posP(P) {
    const pl = D.places[P.place % D.places.length];
    return proj(pl[0], pl[1], .14);
  }
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const une = (n, duree) => Math.min(nb(n) - 1, Math.floor(P.tA / duree * nb(n)));
    const nom = (a, f) => `${a}_0_${String(f % nb(a)).padStart(2, '0')}`;
    const dec = P.slot / 4;
    if (S.phase === 'salle') return P.place % 2 ? nom('saluer', boucle('saluer', 1.6, dec)) : nom('attente', boucle('attente', 2.4, dec));
    switch (P.anim) {
      case 'pouce': return nom('pouce', une('pouce', 1.4));
      case 'joie': return nom('joie', boucle('joie', .9, dec));
      case 'applaudir': return nom('applaudir', boucle('applaudir', .8, dec));
      case 'defaite': return nom('defaite', boucle('defaite', 2, dec));
      case 'danse': return nom('danse1', boucle('danse1', 1.6, dec));
      case 'etourdi': return nom('etourdi', boucle('etourdi', 1.6, dec));
      case 'panique': return nom('panique', boucle('panique', 1, dec));
    }
    if (S.etape === 'indices' && P === S.parleur) return nom('saluer', boucle('saluer', 1.6));
    if (S.etape === 'debat' && P.pret) return nom('pouce', nb('pouce') - 1);
    return nom('attente', boucle('attente', 2.4, dec));
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, p = posP(P);
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
  }
  // le projecteur : tout s'assombrit sauf un rond de lumière sur un joueur
  function projecteur(P, force) {
    const p = posP(P);
    const r = p.k * 1.15;
    const gr = g.createRadialGradient(p.x, p.y - p.k * .8, r * .55, p.x, p.y - p.k * .8, r * 1.4);
    gr.addColorStop(0, 'rgba(10,4,24,0)'); gr.addColorStop(1, `rgba(10,4,24,${.72 * force})`);
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = .18 * force; g.fillStyle = '#fff7d6';
    g.beginPath(); g.moveTo(p.x - p.k * .15, 0); g.lineTo(p.x + p.k * .15, 0); g.lineTo(p.x + p.k * .7, p.y); g.lineTo(p.x - p.k * .7, p.y); g.closePath(); g.fill();
    g.restore();
  }
  function etiquette(P) {
    const p = posP(P), t = { x: p.x, y: p.y - p.k * 1.4 };
    const fs = Math.max(12, Math.min(24, p.k * .07));
    const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts}`;
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(txt).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, t.x, t.y - fs * .67);
    // pendant le vote : une coche pour ceux qui ont voté ; pendant le débat : « prêt »
    const coche = (S.etape === 'vote' && S.votes.has(P)) || (S.etape === 'debat' && P.pret) || (S.etape === 'lecture' && P.vu);
    if (coche) {
      g.fillStyle = '#3ddc84'; g.beginPath(); g.arc(t.x + tw / 2, t.y - fs * 1.4, fs * .7, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = fs * .22; g.lineCap = 'round'; g.beginPath();
      g.moveTo(t.x + tw / 2 - fs * .3, t.y - fs * 1.4); g.lineTo(t.x + tw / 2 - fs * .05, t.y - fs * 1.15); g.lineTo(t.x + tw / 2 + fs * .35, t.y - fs * 1.65); g.stroke();
    }
    if (S.phase === 'jeu' && S.etape === 'score' && P.gain) {
      g.font = `${fs * 1.6}px 'Lilita One', sans-serif`; g.fillStyle = '#ffd36a';
      g.lineWidth = fs * .35; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round';
      const y = t.y - fs * 2.8 - Math.min(1, S.tE) * fs;
      g.strokeText(`+${P.gain}`, t.x, y); g.fillText(`+${P.gain}`, t.x, y);
    }
    if (S.etape === 'score' && P === S.menteur) {
      g.font = `${fs * 1.2}px 'Lilita One', sans-serif`; g.fillStyle = '#ff4fb4';
      g.lineWidth = fs * .3; g.strokeStyle = '#1a0f33';
      g.strokeText('LE MENTEUR', t.x, t.y + fs * .9); g.fillText('LE MENTEUR', t.x, t.y + fs * .9);
    }
  }
  // les votes : une flèche colorée part du votant vers l'accusé
  function fleches() {
    if (S.etape !== 'devoile' || !S.liste) return;
    const n = compter();
    S.liste.slice(0, S.devoile).forEach(([A, B], i) => {
      const a = posP(A), b = posP(B);
      const ya = a.y - a.k * 1.62, yb = b.y - b.k * 1.62;
      const mx = (a.x + b.x) / 2, my = Math.min(ya, yb) - a.k * (.35 + i * .08);
      g.strokeStyle = COULEURS[A.slot]; g.lineWidth = a.k * .03; g.lineCap = 'round';
      g.beginPath(); g.moveTo(a.x, ya); g.quadraticCurveTo(mx, my, b.x, yb); g.stroke();
      const an = Math.atan2(yb - my, b.x - mx), L = a.k * .12;
      g.fillStyle = COULEURS[A.slot]; g.beginPath(); g.moveTo(b.x, yb);
      g.lineTo(b.x - Math.cos(an - .45) * L, yb - Math.sin(an - .45) * L); g.lineTo(b.x - Math.cos(an + .45) * L, yb - Math.sin(an + .45) * L); g.fill();
    });
    // le nombre de voix au-dessus de chacun
    const vus = new Map(); S.liste.slice(0, S.devoile).forEach(([, B]) => vus.set(B, (vus.get(B) || 0) + 1));
    for (const [B, k] of vus) {
      const p = posP(B), u = p.k * .1;
      g.fillStyle = '#ff4fb4'; g.beginPath(); g.arc(p.x + p.k * .42, p.y - p.k * 1.6, u * 1.4, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.font = `${u * 1.8}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(k, p.x + p.k * .42, p.y - p.k * 1.58);
    }
    void n;
  }
  // le mur d'écrans : ce qu'on y affiche dépend du moment
  function texteC(t, x, y, taille, c, police = "'Lilita One', sans-serif", poids = '') {
    g.font = `${poids} ${taille}px ${police}`; g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y);
  }
  function horloge(x, y, r, frac, n, urgent) {
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = urgent ? '#e8433a' : '#8b3dff'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * .86, -Math.PI / 2, -Math.PI / 2 + TAU * borne(frac, 0, 1)); g.closePath(); g.fill();
    g.font = `${r * .8}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = r * .16; g.strokeStyle = '#1a0f33'; g.strokeText(n, x, y + r * .05); g.fillStyle = '#fff'; g.fillText(n, x, y + r * .05);
  }
  function murEcrans() {
    const r = rectEcran(), u = r.h / 10;
    g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip();
    // un fond qui ondule doucement, comme un vrai écran de plateau
    const gr = g.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    gr.addColorStop(0, '#2a0f5a'); gr.addColorStop(.5, '#170838'); gr.addColorStop(1, '#3a0f4a');
    g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, r.h);
    g.globalAlpha = .12;
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#ff4fb4' : '#36e3ff';
      const x = r.x + ((S.t * 40 + i * r.w / 6) % (r.w + u * 8)) - u * 4;
      g.beginPath(); g.ellipse(x, r.y + r.h * (.3 + .4 * Math.sin(S.t * .5 + i)), u * 5, u * 3, 0, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    // les lignes de balayage
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = r.y; y < r.y + r.h; y += Math.max(2, u * .12)) g.fillRect(r.x, y, r.w, Math.max(1, u * .04));
    const cx = r.x + r.w / 2;
    if (S.phase === 'salle' || !IMG.pret) {
      texteC('QUI EST LE MENTEUR ?', cx, r.y + r.h * .38, u * 2.6, '#ffd36a');
      texteC('Tout le monde a le même mot… sauf un. Démasquez-le !', cx, r.y + r.h * .66, u * 1.05, '#fff', 'Nunito, sans-serif', 800);
    } else if (S.phase === 'fin') {
      texteC('FIN DE LA PARTIE', cx, r.y + r.h * .5, u * 2.6, '#ffd36a');
    } else {
      // en haut : la manche et le thème
      texteC(`MANCHE ${S.manche}/${S.manches}`, r.x + u * 4.5, r.y + u * 1.2, u * .9, '#c9b8ff', 'Nunito, sans-serif', 900);
      texteC(`Thème : ${S.theme}`, cx, r.y + u * 1.3, u * 1.25, '#ffd36a');
      const n = Math.ceil(S.reste);
      const total = { lecture: T.lecture, indices: T.indice, debat: T.debat, vote: T.vote, chance: T.chance }[S.etape];
      if (total) horloge(r.x + r.w - u * 1.6, r.y + u * 1.6, u * 1.1, S.reste / total, n, S.reste <= 5);
      if (S.etape === 'lecture') {
        texteC('Regardez votre mot en cachette !', cx, r.y + r.h * .45, u * 1.9, '#fff');
        texteC('Un seul d\'entre vous ne l\'a pas : c\'est le menteur.', cx, r.y + r.h * .7, u * 1.05, '#c9b8ff', 'Nunito, sans-serif', 800);
      } else if (S.etape === 'chance') {
        texteC(`${S.menteur.nom} était le menteur !`, cx, r.y + r.h * .42, u * 1.9, '#ff4fb4');
        texteC('Dernière chance : retrouvera-t-il le mot secret ?', cx, r.y + r.h * .68, u * 1.1, '#fff', 'Nunito, sans-serif', 800);
      } else if (S.etape === 'score') {
        texteC(S.attrape ? (S.trouve ? `Démasqué… mais ${S.menteur.nom} a trouvé le mot !` : `${S.menteur.nom} est démasqué !`) : `${S.menteur.nom} vous a tous bernés !`, cx, r.y + r.h * .38, u * 1.6, S.attrape && !S.trouve ? '#3ddc84' : '#ff4fb4');
        texteC(`Le mot secret : ${S.mot.toUpperCase()}`, cx, r.y + r.h * .66, u * 1.7, '#ffd36a');
        if (S.reponseChance && !S.trouve) texteC(`(il a répondu « ${S.reponseChance} »)`, cx, r.y + r.h * .86, u * .9, '#c9b8ff', 'Nunito, sans-serif', 800);
      } else {
        // les colonnes d'indices, une par joueur
        const nb = P_.length, cw = (r.w - u * 2) / nb;
        P_.forEach((P, i) => {
          const x = r.x + u + cw * i + cw / 2, y0 = r.y + u * 3;
          const actifP = S.etape === 'indices' && P === S.parleur;
          g.fillStyle = actifP ? COULEURS[P.slot] : 'rgba(255,255,255,.08)';
          g.beginPath(); g.roundRect(x - cw / 2 + u * .25, y0, cw - u * .5, r.h - u * 3.4, u * .5); g.fill();
          g.fillStyle = COULEURS[P.slot]; g.fillRect(x - cw / 2 + u * .25, y0, cw - u * .5, u * .25);
          texteC(P.nom, x, y0 + u * 1, u * .95, actifP ? '#fff' : COULEURS[P.slot], 'Nunito, sans-serif', 900);
          for (let k = 0; k < TOURS_INDICES; k++) {
            const t = P.indices[k];
            const yy = y0 + u * (2.6 + k * 1.9);
            if (t) texteC(t.length > 16 ? t.slice(0, 15) + '…' : t, x, yy, u * 1.25, t === '…' ? '#9a8ac0' : '#fff');
            else if (actifP && k === S.tourIndice) texteC('écrit son indice' + '.'.repeat(1 + Math.floor(S.t * 2) % 3), x, yy, u * .8, '#fff', 'Nunito, sans-serif', 800);
            else { g.fillStyle = 'rgba(255,255,255,.15)'; g.fillRect(x - cw * .25, yy, cw * .5, u * .12); }
          }
        });
        if (S.etape === 'debat') texteC('Débattez à voix haute… puis touchez « On vote ! »', cx, r.y + r.h - u * .7, u * .85, '#ffd36a', 'Nunito, sans-serif', 900);
        if (S.etape === 'vote') texteC(`Votez sur votre téléphone · ${S.votes.size}/${P_.length}`, cx, r.y + r.h - u * .7, u * .85, '#36e3ff', 'Nunito, sans-serif', 900);
        if (S.etape === 'devoile') texteC(S.tE > .6 + S.liste.length * .9 + 1.2 ? (S.accuse ? `Accusé : ${S.accuse.nom}…` : 'Égalité : personne n\'est accusé !') : 'Les votes…', cx, r.y + r.h - u * .7, u * .95, '#ff4fb4', 'Nunito, sans-serif', 900);
      }
    }
    g.restore();
  }
  function bulles() {
    for (const b of S.bulles) {
      if (!P_.includes(b.P)) continue;
      const p = posP(b.P), u = p.k * .06, a = Math.min(1, (3 - b.t) * 3), y = p.y - p.k * 1.85 - b.t * u * 1.5;
      g.globalAlpha = a;
      g.font = `900 ${u * 2.6}px Nunito, sans-serif`;
      const tw = g.measureText(b.txt).width + u * 3;
      g.fillStyle = '#fff'; g.beginPath(); g.roundRect(p.x - tw / 2, y - u * 2.2, tw, u * 4.2, u * 2); g.fill();
      g.beginPath(); g.moveTo(p.x - u, y + u * 1.9); g.lineTo(p.x, y + u * 3.2); g.lineTo(p.x + u, y + u * 1.9); g.fill();
      g.fillStyle = '#1a0f33'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.txt, p.x, y - u * .1);
      g.globalAlpha = 1;
    }
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Préparation du plateau…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (1.8 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .5); g.scale(k, k);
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
    murEcrans();
    P_.forEach(dessinerP);
    // projecteur : sur celui qui parle, sur l'accusé au dévoilement, sur le menteur à la dernière chance
    let cible = null, f = 1;
    if (S.etape === 'indices') { cible = S.parleur; f = .55; }
    if (S.etape === 'devoile' && S.vuAccuse && S.accuse) cible = S.accuse;
    if (S.etape === 'chance' || (S.etape === 'score' && S.tE < 3)) cible = S.menteur;
    if (cible && P_.includes(cible)) { projecteur(cible, f); dessinerP(cible); murEcrans(); }   // l'écran s'éclaire lui-même
    P_.forEach(etiquette);
    fleches();
    bulles();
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
  function vitrine() { P_ = enJeu().slice(0, MAX).map((j) => nouveauP(j)); placer(); }

  // ----- boutons télé -----
  $('#mt-go').onclick = demarrer;
  document.querySelectorAll('#mt-salle [data-manches]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#mt-salle [data-manches]').forEach((x) => x.classList.toggle('on', x === b));
    S.manches = +b.dataset.manches; majSalle();
  });

  return {
    id: 'menteur',
    debug: { S, IMG, proj, get P() { return P_; }, recevoirIndice, recevoirVote, recevoirChance, debutVote, finManche },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = []; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.menteur = null; S.parleur = null;
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (d.t !== 'mt' || !P || S.phase !== 'jeu') return;
      if (d.a === 'vu' && !P.vu) { P.vu = true; majManettes(); }
      else if (d.a === 'indice') recevoirIndice(P, d.txt);
      else if (d.a === 'pret' && S.etape === 'debat') { P.pret = true; majManettes(); }
      else if (d.a === 'vote') recevoirVote(P, d.slot | 0);
      else if (d.a === 'chance') recevoirChance(P, String(d.mot || ''));
    },
  };
}
