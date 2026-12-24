// LA PÊCHE : tout le monde pêche en même temps sur le même étang. Le téléphone sert de canne :
// on lance d'un geste (ou en glissant vers le haut), on ferre quand le bouchon plonge, puis on
// mouline en faisant tourner le doigt. Quand le poisson tire, on arrête de mouliner, sinon la
// ligne casse. Le plus lourd panier gagne.
// Dessiné en Canvas 2D : marche sur tous les navigateurs, même sans 3D.
import { $, COULEURS, rnd, pick, SON, audio, majSon, grand } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=12';
// les pêcheurs sont les personnages des joueurs, vus de dos (bibliothèque de gestes, anim/peche/)
const PERSO = { jeu: 'peche', ppu: 120 };

const TAU = Math.PI * 2;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const lerp = (a, b, t) => a + (b - a) * t;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
export const kg = (v) => v.toFixed(1).replace('.', ',') + ' kg';

// Les espèces : poids (kg), force au combat, et chance d'en prendre selon la distance du lancer (p de 0 à 1).
const ESPECES = [
  { id: 'gardon', nom: 'Gardon', min: .15, max: .5, force: .25, c: '#c9d3da', ventre: '#f1f4f6', nageoire: '#e8433a', chance: (p) => 1.3 - p },
  { id: 'perche', nom: 'Perche', min: .3, max: 1, force: .4, c: '#9cb94e', ventre: '#f4ecc0', nageoire: '#f07a2a', raies: true, chance: (p) => 1 - p * .4 },
  { id: 'truite', nom: 'Truite', min: .7, max: 2.2, force: .6, c: '#93acbd', ventre: '#f3e6e6', nageoire: '#8a9ca8', rose: true, chance: () => .55 },
  { id: 'carpe', nom: 'Carpe', min: 2, max: 6.5, force: .78, c: '#c99a3e', ventre: '#f2d68e', nageoire: '#9c6a22', chance: (p) => p * .85 },
  { id: 'brochet', nom: 'Brochet', min: 3, max: 9, force: 1, c: '#6f8f3a', ventre: '#e3e9b9', nageoire: '#b55a2a', long: true, taches: true, chance: (p) => p * p * .75 },
  { id: 'botte', nom: 'Vieille botte', min: 0, max: 0, force: .12, botte: true, chance: () => .1 },
  { id: 'or', nom: 'Poisson d\'or', min: 3, max: 4, force: .7, c: '#ffc83a', ventre: '#fff1a8', nageoire: '#ff8a1f', or: true, chance: () => .035 },
];
function tirerEspece(p) {
  const poids = ESPECES.map((e) => Math.max(0, e.chance(p)));
  let r = Math.random() * poids.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ESPECES.length; i++) { r -= poids[i]; if (r <= 0) return ESPECES[i]; }
  return ESPECES[0];
}

export function creerPeche(hote) {
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv);
  const g = cv.getContext('2d');
  let W = 0, H = 0;
  function taille() {
    const r = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * r; cv.height = H * r; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(r, 0, 0, r, 0, 0);
  }
  addEventListener('resize', taille); taille();

  const DUREE = 120;
  const S = { phase: 'salle', t: 0, reste: DUREE, compte: 0 };
  const joueurs = [];
  const ombres = Array.from({ length: 9 }, () => ({ x: Math.random(), y: rnd(.1, .9), dir: pick([-1, 1]), v: rnd(.015, .04), l: rnd(.6, 1.4), ph: rnd(0, TAU) }));
  const nuages = Array.from({ length: 6 }, (_, i) => ({ x: i / 6 + rnd(0, .1), y: rnd(.04, .16), s: rnd(.7, 1.3) }));
  const nenuphars = [[.08, .5, 1], [.14, .62, .8], [.9, .45, .9], [.84, .68, 1.1], [.5, .35, .6]].map(([x, y, s]) => ({ x, y, s, a: rnd(0, TAU), fleur: Math.random() < .5 }));
  const ronds = []; // ronds dans l'eau {x,y,t,s}
  const gouttes = []; // éclaboussures
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, minuteur = 0, envoiCombat = 0;
  const salle = $('#pe-salle'), boutonsSouris = $('#pe-souris');

  // ----- géométrie de l'étang -----
  const LAC = () => ({ haut: H * .3, bas: H * .8 });
  const profondeur = (y) => { const { haut, bas } = LAC(); return borne((y - haut) / (bas - haut), 0, 1); }; // 0 = loin, 1 = près
  const echelle = (y) => .45 + .55 * profondeur(y);
  function ranges() {
    const l = joueurs.slice().sort((a, b) => a.slot - b.slot), n = l.length;
    return l.map((j, i) => ({ j, x: W * (i + 1) / (n + 1), large: W / (n + 1) }));
  }
  const place = (j) => ranges().find((r) => r.j === j) || { x: W / 2, large: W / 2 };

  // ----- joueurs -----
  function neuf(j) { j.pe = { etape: 'lancer', score: 0, prises: [], gros: null, fx: 0, fy: 0, p: 0, bulle: null, acc: 0, rate: 0, tension: 0, tire: false, dist: 0, poisson: null, attente: 0, grignote: 0, prochain: 0, tMord: 0, tTire: 0, finTire: 0, vol: null, prise: null, sans: 0 }; }
  function ajout(j) {
    if (joueurs.includes(j)) return;
    neuf(j); joueurs.push(j);
    if (S.phase === 'fin') j.pe.etape = 'stop';
    majSalle(); maj(j);
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    if (S.phase === 'jeu' && !joueurs.length) terminer();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#pe-go').disabled = !joueurs.length;
    majSouris();
  }
  function majSouris() {
    const s = joueurs.find((j) => j.souris);
    boutonsSouris.style.display = s && S.phase !== 'fin' && S.phase !== 'compte' ? 'flex' : 'none';
    if (!s) return;
    const e = s.pe.etape;
    $('#pe-s-lancer').style.display = e === 'lancer' ? '' : 'none';
    $('#pe-s-ferrer').style.display = e === 'flotte' || e === 'mord' ? '' : 'none';
    $('#pe-s-mouliner').style.display = e === 'combat' ? '' : 'none';
  }
  function ecran(j) {
    const p = j.pe || {};
    return {
      t: 'ecran', jeu: 'peche', phase: S.phase, etape: p.etape || 'lancer', score: p.score || 0,
      poisson: p.prise ? p.prise.nom : '', poids: p.prise ? p.prise.poids : 0, info: p.info || '', reste: Math.ceil(S.reste),
    };
  }
  function maj(j) { hote.envoyer(j, ecran(j)); if (j.souris) majSouris(); }
  function etape(j, e, info) { j.pe.etape = e; j.pe.info = info || ''; maj(j); }
  function bulle(j, txt, c = '#fff') { j.pe.bulle = { txt, c, t: 0 }; }

  // ----- lancer -----
  function lancer(j, x, p) {
    if (!j.pe || j.pe.etape !== 'lancer' || S.phase === 'fin' || S.phase === 'compte') return;
    const { haut, bas } = LAC(), r = place(j);
    p = borne(+p || .5, .12, 1); x = borne(+x || 0, -1, 1);
    const fy = lerp(bas - H * .07, haut + H * .06, p);
    const fx = borne(r.x + x * r.large * .38 + rnd(-.03, .03) * W, W * .04, W * .96);
    const pe = j.pe;
    pe.p = p; pe.vol = { x0: r.x + H * .1, y0: H * .45, x1: fx, y1: fy, t: 0 };
    pe.fx = fx; pe.fy = fy;
    SON.lance();
    etape(j, 'vol');
  }
  function amerrir(j) {
    const pe = j.pe;
    pe.vol = null;
    ronds.push({ x: pe.fx, y: pe.fy, t: 0, s: echelle(pe.fy) * 1.4 });
    for (let i = 0; i < 10; i++) gouttes.push({ x: pe.fx, y: pe.fy, vx: rnd(-80, 80), vy: rnd(-220, -80), t: rnd(.4, .7), c: '#e9f7ff' });
    if (S.phase === 'jeu' && S.reste <= 0) { etape(j, 'stop', 'Temps écoulé !'); return verifierFin(); }
    nouvelleTouche(j);
    etape(j, 'flotte', 'Attendez que ça morde…');
  }
  function nouvelleTouche(j) {
    const pe = j.pe;
    pe.poisson = tirerEspece(pe.p);
    pe.attente = rnd(2, 6.5); pe.grignote = Math.floor(rnd(0, 3.6)); pe.prochain = 0;
    // une ombre vient vers le bouchon
    const o = ombres.find((o) => !o.cible) || ombres[0];
    o.cible = j; pe.ombre = o;
  }
  function libererOmbre(j) { if (j.pe.ombre) { j.pe.ombre.cible = null; j.pe.ombre = null; } }
  function ferrer(j) {
    const pe = j.pe; if (!pe) return;
    if (pe.etape === 'mord') {
      pe.etape = 'combat'; pe.dist = pe.p; pe.tension = .2; pe.tire = false; pe.rate = 0; pe.acc = 0;
      pe.tTire = rnd(.5, 1.3); pe.finTire = 0; pe.sans = 0;
      pe.poids = pe.poisson.botte ? 0 : +rnd(pe.poisson.min, pe.poisson.max).toFixed(1);
      libererOmbre(j);
      SON.casse();
      bulle(j, 'FERRÉ !', COULEURS[j.slot]);
      for (let i = 0; i < 14; i++) gouttes.push({ x: pe.fx, y: pe.fy, vx: rnd(-140, 140), vy: rnd(-300, -100), t: rnd(.4, .8), c: '#e9f7ff' });
      etape(j, 'combat', 'Moulinez ! Arrêtez quand il tire.');
    } else if (pe.etape === 'flotte' && S.t - (pe.rateA || -9) < .9) {
      bulle(j, 'Trop tard…', '#ffd34d'); // juste après la touche manquée : pas de pénalité
    } else if (pe.etape === 'flotte') {
      // ferré trop tôt : le poisson a eu peur
      libererOmbre(j);
      bulle(j, 'Trop tôt !', '#ffd34d');
      nouvelleTouche(j);
      pe.attente += 1.5;
      etape(j, 'flotte', 'Trop tôt ! Le poisson a eu peur. Attendez que le bouchon plonge.');
    }
  }
  function relancer(j) {
    const pe = j.pe; if (!pe || (pe.etape !== 'flotte' && pe.etape !== 'mord')) return;
    libererOmbre(j); etape(j, 'lancer');
  }
  function rater(j, txt, info) {
    const pe = j.pe;
    libererOmbre(j);
    bulle(j, txt, '#ffd34d');
    pe.etape = 'rate'; pe.info = info; maj(j);
    clearTimeout(pe.minu);
    pe.minu = setTimeout(() => { if (actif && pe.etape === 'rate') etape(j, S.phase === 'fin' || (S.phase === 'jeu' && S.reste <= 0) ? 'stop' : 'lancer'); verifierFin(); }, 1800);
  }
  function attraper(j) {
    const pe = j.pe, e = pe.poisson;
    pe.prise = { nom: e.nom, poids: pe.poids, e, t: 0, x: pe.fx, y: pe.fy };
    if (S.phase === 'jeu' || S.phase === 'salle') {
      pe.score = +(pe.score + pe.poids).toFixed(1);
      pe.prises.push(pe.prise);
      if (!pe.gros || pe.poids > pe.gros.poids) pe.gros = pe.prise;
    }
    if (e.botte) { SON.bip(180); bulle(j, 'Une botte…', '#ffd34d'); }
    else {
      SON.bravo(); SON.ouf();
      if (pe.poids >= 3) { SON.fanfare(); for (let i = 0; i < 60; i++) confettis.push({ x: place(j).x, y: H * .4, vx: rnd(-500, 500), vy: rnd(-700, -150), r: rnd(0, TAU), vr: rnd(-10, 10), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#fff']), t: rnd(1.5, 2.6), s: rnd(6, 11) }); }
    }
    for (let i = 0; i < 18; i++) gouttes.push({ x: lerp(pe.fx, place(j).x, .85), y: LAC().bas - H * .02, vx: rnd(-200, 200), vy: rnd(-380, -120), t: rnd(.5, .9), c: '#e9f7ff' });
    pe.etape = 'prise'; pe.info = ''; maj(j);
    clearTimeout(pe.minu);
    pe.minu = setTimeout(() => { if (!actif) return; pe.prise = null; etape(j, S.phase === 'fin' || (S.phase === 'jeu' && S.reste <= 0) ? 'stop' : 'lancer'); verifierFin(); }, 2600);
  }

  // ----- déroulé de la partie -----
  function demarrer() {
    if (!joueurs.length) return;
    audio(); majSon(); hote.cacherFin();
    S.phase = 'compte'; S.compte = 3; S.reste = DUREE; S.apres = 0;
    joueurs.forEach((j) => { clearTimeout(j.pe && j.pe.minu); libererOmbre(j); neuf(j); j.pe.etape = 'attente'; maj(j); });
    majSalle();
    const tic = () => {
      if (!actif || S.phase !== 'compte') return;
      if (S.compte > 0) { grand(String(S.compte), '#1673b8'); SON.bip(440); S.compte--; minuteur = setTimeout(tic, 900); }
      else {
        grand('PÊCHEZ !', '#1673b8'); SON.bip(880);
        setTimeout(() => grand(''), 900);
        S.phase = 'jeu';
        joueurs.forEach((j) => etape(j, 'lancer'));
        majSalle();
      }
    };
    tic();
  }
  function verifierFin() {
    if (S.phase !== 'jeu' || S.reste > 0) return;
    if (joueurs.some((j) => ['combat', 'prise', 'rate', 'vol'].includes(j.pe.etape))) return;
    terminer();
  }
  function terminer() {
    if (S.phase === 'fin') return;
    S.phase = 'fin';
    joueurs.forEach((j) => { libererOmbre(j); if (j.pe.etape !== 'prise') etape(j, 'stop'); });
    majSouris();
    SON.fanfare();
    const cl = joueurs.slice().sort((a, b) => b.pe.score - a.pe.score);
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const g_ = cl[0];
      hote.afficherFin(g_ && g_.pe.score > 0 ? `${g_.nom} gagne !` : 'Résultats', cl.map((j) => ({
        j, valeur: j.pe.score, affiche: kg(j.pe.score),
        detail: j.pe.prises.length ? `${j.pe.prises.length} prise${j.pe.prises.length > 1 ? 's' : ''} · ${kg(j.pe.score)} · plus belle : ${j.pe.gros.nom} ${kg(j.pe.gros.poids)}` : 'Bredouille',
      })), demarrer);
      cl.forEach((j, i) => hote.envoyer(j, { t: 'resultat', rang: i + 1, texte: j.pe.prises.length ? `${kg(j.pe.score)} au total · plus belle prise : ${j.pe.gros.nom} (${kg(j.pe.gros.poids)})` : 'Bredouille… la prochaine sera la bonne !' }));
    }, 1600);
  }

  // ----- boutons télé (joueur souris) -----
  $('#pe-go').onclick = demarrer;
  const souris = () => joueurs.find((j) => j.souris);
  $('#pe-s-lancer').onclick = () => { const s = souris(); s && lancer(s, rnd(-.6, .6), rnd(.3, 1)); };
  $('#pe-s-ferrer').onclick = () => { const s = souris(); s && ferrer(s); };
  {
    const b = $('#pe-s-mouliner'); let it = 0;
    const go = (e) => { e.preventDefault(); clearInterval(it); it = setInterval(() => { const s = souris(); if (s && s.pe.etape === 'combat') s.pe.acc += .22; else clearInterval(it); }, 100); };
    const stop = () => clearInterval(it);
    b.addEventListener('pointerdown', go); b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
  }

  // ----- simulation -----
  function simuler(dt) {
    if (S.phase === 'jeu') {
      const avant = Math.ceil(S.reste);
      S.reste = Math.max(0, S.reste - dt);
      if (Math.ceil(S.reste) !== avant && S.reste <= 5 && S.reste > 0) SON.bip(600);
      if (S.reste <= 0 && (S.apres = (S.apres || 0) + dt) > 20) return terminer(); // combats trop longs après la fin
      if (avant > 0 && S.reste <= 0) {
        grand('TEMPS !', '#1673b8'); setTimeout(() => grand(''), 1200);
        joueurs.forEach((j) => { if (['lancer', 'flotte', 'mord'].includes(j.pe.etape)) { libererOmbre(j); etape(j, 'stop', 'Temps écoulé !'); } });
        verifierFin();
      }
      if (avant !== Math.ceil(S.reste) && Math.ceil(S.reste) % 10 === 0) joueurs.forEach(maj);
    }
    for (const j of joueurs) {
      const pe = j.pe;
      if (pe.bulle) { pe.bulle.t += dt; if (pe.bulle.t > 1.6) pe.bulle = null; }
      if (pe.prise) pe.prise.t += dt;
      if (pe.etape === 'vol' && pe.vol) { pe.vol.t += dt / .75; if (pe.vol.t >= 1) amerrir(j); }
      else if (pe.etape === 'flotte') {
        pe.attente -= dt;
        if (pe.attente <= 0) {
          if (pe.grignote > 0) {
            pe.grignote--; pe.attente = rnd(.7, 1.4); pe.bob = 1;
            ronds.push({ x: pe.fx, y: pe.fy, t: 0, s: echelle(pe.fy) * .7 });
            hote.envoyer(j, { t: 'pn' });
          } else {
            pe.tMord = 1.15; pe.bob = 0;
            ronds.push({ x: pe.fx, y: pe.fy, t: 0, s: echelle(pe.fy) * 1.2 });
            SON.bip(980);
            etape(j, 'mord', 'FERREZ !');
            if (j.souris) majSouris();
          }
        }
      } else if (pe.etape === 'mord') {
        pe.tMord -= dt;
        if (pe.tMord <= 0) { pe.rateA = S.t; libererOmbre(j); nouvelleTouche(j); pe.attente += 1; bulle(j, 'Raté…', '#ffd34d'); etape(j, 'flotte', 'Trop tard, il a filé. Un autre va venir…'); }
      } else if (pe.etape === 'combat') combat(j, dt);
      if (pe.bob) pe.bob = Math.max(0, pe.bob - dt * 2.5);
    }
    // ombres de poissons
    for (const o of ombres) {
      if (o.cible && o.cible.pe && (o.cible.pe.etape === 'flotte' || o.cible.pe.etape === 'mord')) {
        const pe = o.cible.pe, { haut, bas } = LAC();
        const tx = pe.fx / W - o.dir * .025, ty = (pe.fy - haut) / (bas - haut) + .02;
        o.x += (tx - o.x) * Math.min(1, dt * .9); o.y += (ty - o.y) * Math.min(1, dt * .9);
        if (Math.abs(tx - o.x) > .01) o.dir = tx > o.x ? 1 : -1;
      } else {
        if (o.cible) o.cible = null;
        o.x += o.dir * o.v * dt; o.ph += dt;
        o.y += Math.sin(o.ph * .7) * .01 * dt;
        if (o.x > 1.1) o.dir = -1; if (o.x < -.1) o.dir = 1;
      }
    }
    for (let i = ronds.length - 1; i >= 0; i--) { ronds[i].t += dt; if (ronds[i].t > 1.4) ronds.splice(i, 1); }
    for (let i = gouttes.length - 1; i >= 0; i--) { const d = gouttes[i]; d.t -= dt; d.vy += 900 * dt; d.x += d.vx * dt; d.y += d.vy * dt; if (d.t <= 0) gouttes.splice(i, 1); }
  }
  function combat(j, dt) {
    const pe = j.pe, e = pe.poisson, f = e.force;
    const tours = pe.acc; pe.acc = 0;
    const inst = tours / Math.max(dt, .001);
    pe.rate += (inst - pe.rate) * Math.min(1, dt * 4);
    pe.sans = tours > 0 ? 0 : pe.sans + dt;
    if (pe.sans > 6) return rater(j, 'Échappé…', 'Le poisson s\'est échappé : il faut mouliner !');
    const k = 1 / (4 + pe.poids * 1.1 + f * 2);
    pe.dist -= tours * k;
    // le poisson tire par à-coups
    pe.tTire -= dt;
    if (pe.tire) {
      pe.dist += (.03 + .07 * f) * dt;
      if (pe.tTire <= 0) { pe.tire = false; pe.tTire = rnd(1.1, 2.6); }
    } else if (pe.tTire <= 0) {
      pe.tire = true; pe.tTire = .6 + f * 1 + rnd(0, .4);
      gouttesCombat(j, 12);
    }
    const cible = pe.tire ? .28 + .25 * f + pe.rate * .3 : .08 + pe.rate * .15;
    pe.tension += (cible - pe.tension) * Math.min(1, dt * (pe.tire ? 1.2 : 2.6));
    if (pe.tire && Math.random() < dt * 6) gouttesCombat(j, 2);
    if (pe.tension >= 1) { pe.tension = 0; SON.cliquet(); SON.bip(160); return rater(j, 'CASSÉ !', 'La ligne a cassé ! Ne moulinez pas quand le poisson tire.'); }
    if (pe.dist >= Math.min(1.12, pe.p + .45)) return rater(j, 'Échappé…', 'Le poisson s\'est échappé : moulinez dès qu\'il se calme.');
    if (pe.dist <= 0) return attraper(j);
    // position du poisson : du point de touche vers le ponton
    const r = place(j), { bas } = LAC(), q = borne(pe.dist / pe.p, 0, 1.6);
    pe.px = lerp(r.x + H * .05, pe.fx, q) + Math.sin(S.t * (pe.tire ? 9 : 3)) * H * .02 * (pe.tire ? 1.6 : .6);
    pe.py = lerp(bas - H * .03, pe.fy, q);
  }
  function gouttesCombat(j, n) {
    const pe = j.pe; if (pe.px == null) return;
    for (let i = 0; i < n; i++) gouttes.push({ x: pe.px, y: pe.py, vx: rnd(-160, 160), vy: rnd(-320, -80), t: rnd(.3, .7), c: '#e9f7ff' });
  }
  // état du combat envoyé aux téléphones, 10 fois par seconde
  function envoyerCombat() {
    joueurs.forEach((j) => { if (j.pe.etape === 'combat') hote.envoyer(j, { t: 'pc', tension: +j.pe.tension.toFixed(2), tire: j.pe.tire, dist: +borne(j.pe.dist / Math.max(.01, j.pe.p), 0, 1.5).toFixed(2) }); });
  }

  // ----- dessin -----
  function decor() {
    const { haut, bas } = LAC();
    const ciel = g.createLinearGradient(0, 0, 0, haut);
    ciel.addColorStop(0, '#5fb4f5'); ciel.addColorStop(1, '#d8f0ff');
    g.fillStyle = ciel; g.fillRect(0, 0, W, haut + 2);
    // soleil
    const sx = W * .82, sy = H * .09;
    const sol = g.createRadialGradient(sx, sy, 0, sx, sy, H * .12);
    sol.addColorStop(0, '#fff7c4'); sol.addColorStop(.35, '#ffe27a'); sol.addColorStop(1, 'rgba(255,226,122,0)');
    g.fillStyle = sol; g.beginPath(); g.arc(sx, sy, H * .12, 0, TAU); g.fill();
    // nuages
    g.fillStyle = '#fff';
    for (const n of nuages) {
      n.x += .004 * (1 / 60); if (n.x > 1.15) n.x = -.15;
      const x = n.x * W, y = n.y * H, s = n.s * H * .035;
      g.beginPath(); g.ellipse(x, y, s * 2.2, s * .8, 0, 0, TAU); g.ellipse(x + s * .9, y - s * .5, s * 1.2, s * .9, 0, 0, TAU); g.ellipse(x - s * .9, y - s * .2, s, s * .7, 0, 0, TAU); g.fill();
    }
    // collines
    g.fillStyle = '#8fcf6a';
    g.beginPath(); g.moveTo(0, haut);
    for (let x = 0; x <= W; x += W / 8) g.quadraticCurveTo(x + W / 16, haut - H * (.1 + .04 * Math.sin(x)), x + W / 8, haut - H * .03);
    g.lineTo(W, haut); g.fill();
    g.fillStyle = '#6dbb4f';
    g.beginPath(); g.moveTo(0, haut);
    for (let x = -W / 10; x <= W; x += W / 5) g.quadraticCurveTo(x + W / 10, haut - H * .09, x + W / 5, haut - H * .01);
    g.lineTo(W, haut); g.fill();
    // arbres sur la rive d'en face
    for (let i = 0; i < 16; i++) {
      const x = (i + .5) / 16 * W + Math.sin(i * 7) * W * .015, h = H * (.05 + .025 * ((i * 37) % 3));
      g.fillStyle = '#6b4a2b'; g.fillRect(x - H * .004, haut - h * .45, H * .008, h * .45);
      g.fillStyle = i % 3 ? '#3f9e45' : '#2f8a3e';
      g.beginPath(); g.arc(x, haut - h * .6, h * .42, 0, TAU); g.arc(x - h * .25, haut - h * .4, h * .3, 0, TAU); g.arc(x + h * .25, haut - h * .42, h * .3, 0, TAU); g.fill();
    }
    // petite cabane de pêcheur
    const cx = W * .2, cy = haut - H * .005;
    g.fillStyle = '#b5713c'; g.fillRect(cx - H * .04, cy - H * .05, H * .08, H * .05);
    g.fillStyle = '#e8433a'; g.beginPath(); g.moveTo(cx - H * .05, cy - H * .05); g.lineTo(cx, cy - H * .085); g.lineTo(cx + H * .05, cy - H * .05); g.fill();
    g.fillStyle = '#3b2412'; g.fillRect(cx - H * .01, cy - H * .03, H * .02, H * .03);
    // l'eau
    const eau = g.createLinearGradient(0, haut, 0, bas);
    eau.addColorStop(0, '#7fd0ea'); eau.addColorStop(.5, '#3ba3cf'); eau.addColorStop(1, '#1d6f9f');
    g.fillStyle = eau; g.fillRect(0, haut, W, bas - haut + H * .02);
    g.fillStyle = '#e9f7ff55'; g.fillRect(0, haut, W, H * .006);
    // reflets
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineCap = 'round';
    for (let i = 0; i < 26; i++) {
      const y = lerp(haut + H * .02, bas - H * .02, ((i * .618) % 1)), s = echelle(y);
      const x = ((i * 173.3 + S.t * 14 * s) % (W + 200)) - 100;
      g.lineWidth = 2 * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + H * .05 * s, y); g.stroke();
    }
  }
  function roseaux(x0, sens) {
    const { haut, bas } = LAC();
    for (let i = 0; i < 9; i++) {
      const x = x0 + sens * i * H * .018, base = bas - i * H * .035 + H * .02, h = H * (.12 + (i % 3) * .03);
      const pli = Math.sin(S.t * 1.3 + i) * H * .008;
      g.strokeStyle = '#4b8a33'; g.lineWidth = H * .006;
      g.beginPath(); g.moveTo(x, base); g.quadraticCurveTo(x + pli, base - h * .5, x + pli * 2, base - h); g.stroke();
      if (i % 2 === 0) { g.fillStyle = '#7a4a24'; g.beginPath(); g.ellipse(x + pli * 1.8, base - h * .9, H * .008, H * .025, 0, 0, TAU); g.fill(); }
    }
  }
  function decorEau() {
    const { haut, bas } = LAC();
    for (const n of nenuphars) {
      const x = n.x * W, y = lerp(haut, bas, n.y), s = echelle(y) * H * .035 * n.s;
      g.fillStyle = '#3f9e45'; g.beginPath(); g.ellipse(x, y, s * 1.3, s * .5, 0, n.a, n.a + TAU * .9); g.lineTo(x, y); g.fill();
      if (n.fleur) { g.fillStyle = '#ff8fb8'; g.beginPath(); g.arc(x - s * .2, y - s * .2, s * .32, 0, TAU); g.fill(); g.fillStyle = '#ffd34d'; g.beginPath(); g.arc(x - s * .2, y - s * .22, s * .12, 0, TAU); g.fill(); }
    }
    // ombres des poissons sous l'eau
    for (const o of ombres) {
      const y = lerp(haut + H * .03, bas - H * .03, borne(o.y, 0, 1)), s = echelle(y), x = o.x * W;
      const l = H * .045 * o.l * s, q = Math.sin(S.t * 6 + o.ph) * l * .15;
      g.fillStyle = 'rgba(10,40,60,.28)';
      g.beginPath(); g.ellipse(x, y, l, l * .38, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(x - o.dir * l * .85, y); g.lineTo(x - o.dir * l * 1.45, y - l * .35 + q); g.lineTo(x - o.dir * l * 1.45, y + l * .35 + q); g.fill();
    }
    for (const r of ronds) {
      const a = 1 - r.t / 1.4;
      g.strokeStyle = `rgba(255,255,255,${a * .8})`; g.lineWidth = 2;
      g.beginPath(); g.ellipse(r.x, r.y, (10 + r.t * 45) * r.s * H / 700, (4 + r.t * 16) * r.s * H / 700, 0, 0, TAU); g.stroke();
    }
  }
  function ponton() {
    const { bas } = LAC();
    const y = bas + H * .005;
    g.fillStyle = '#6b3f1f'; g.fillRect(0, y, W, H - y);
    for (let i = 0; i < 5; i++) {
      const yy = y + i * (H - y) / 5;
      g.fillStyle = i % 2 ? '#b97a43' : '#c48549'; g.fillRect(0, yy + 2, W, (H - y) / 5 - 3);
      g.fillStyle = '#00000022';
      for (let x = ((i * 97) % 180); x < W; x += 260) g.fillRect(x, yy + 2, 3, (H - y) / 5 - 3);
    }
    g.fillStyle = '#d99a5c'; g.fillRect(0, y, W, H * .008);
    for (let x = W * .06; x < W; x += W * .22) { g.fillStyle = '#4e2d14'; g.fillRect(x, y - H * .025, H * .022, H * .035); g.fillStyle = '#6b3f1f'; g.beginPath(); g.ellipse(x + H * .011, y - H * .025, H * .011, H * .004, 0, 0, TAU); g.fill(); }
  }
  function canne(j, r) {
    const pe = j.pe, { bas } = LAC();
    // la poignée est tenue devant le ventre, cachée par le dos du pêcheur
    const x = r.x, main = { x: x + PPM() * .1, y: PIEDS() - PPM() * .62 };
    let tip;
    if (pe.etape === 'lancer' || pe.etape === 'attente' || pe.etape === 'stop') tip = { x: x + H * .05, y: H * .48 };
    else if (pe.etape === 'combat') tip = { x: lerp(x + H * .08, pe.px, .15), y: H * .52 + (pe.tire ? H * .04 : 0) };
    else tip = { x: x + H * .12, y: H * .47 };
    if (pe.etape === 'vol' && pe.vol && pe.vol.t < .35) {   // la canne fouette pendant le lancer
      const a = -(1 - pe.vol.t / .35) * .9, dx = tip.x - main.x, dy = tip.y - main.y;
      tip = { x: main.x + dx * Math.cos(a) - dy * Math.sin(a), y: main.y + dx * Math.sin(a) + dy * Math.cos(a) };
    }
    // ligne
    let bout = null;
    if (pe.etape === 'vol' && pe.vol) { const v = pe.vol, t = v.t; bout = { x: lerp(tip.x, v.x1, t), y: lerp(tip.y, v.y1, t) - Math.sin(t * Math.PI) * H * .25 }; }
    else if (pe.etape === 'flotte' || pe.etape === 'mord') bout = { x: pe.fx, y: pe.fy - H * .02 * echelle(pe.fy) };
    else if (pe.etape === 'combat') bout = { x: pe.px, y: pe.py };
    else if (pe.etape === 'prise' && pe.prise) bout = null;
    if (bout) {
      const tendue = pe.etape === 'combat';
      g.strokeStyle = tendue ? (pe.tension > .75 ? '#ff4d4d' : '#ffffffdd') : '#ffffffaa';
      g.lineWidth = tendue ? 1.8 : 1.2;
      g.beginPath(); g.moveTo(tip.x, tip.y);
      if (tendue) g.lineTo(bout.x, bout.y);
      else g.quadraticCurveTo((tip.x + bout.x) / 2, Math.max(tip.y, bout.y) + H * .04, bout.x, bout.y);
      g.stroke();
    }
    // canne pliée vers la ligne
    const ctrl = { x: lerp(main.x, tip.x, .5) + (pe.etape === 'combat' ? (tip.x - main.x) * .25 : 0), y: lerp(main.y, tip.y, .45) - (pe.etape === 'combat' ? -H * .03 : H * .01) };
    g.strokeStyle = '#3b2412'; g.lineCap = 'round';
    g.lineWidth = H * .011; g.beginPath(); g.moveTo(main.x, main.y + H * .04); g.lineTo(main.x, main.y); g.stroke();
    g.lineWidth = H * .006; g.beginPath(); g.moveTo(main.x, main.y); g.quadraticCurveTo(ctrl.x, ctrl.y, tip.x, tip.y); g.stroke();
    g.fillStyle = '#c9a36b'; g.fillRect(main.x - H * .007, main.y + H * .005, H * .014, H * .03);
    g.fillStyle = '#9aa4ae'; g.beginPath(); g.arc(main.x + H * .012, main.y + H * .02, H * .012, 0, TAU); g.fill();
    return bout;
  }
  function bouchon(j) {
    const pe = j.pe;
    if (!(pe.etape === 'flotte' || pe.etape === 'mord')) return;
    const s = echelle(pe.fy) * H / 700, x = pe.fx;
    let y = pe.fy + Math.sin(S.t * 2.2 + j.slot) * 1.5 * s;
    if (pe.bob) y += Math.sin(pe.bob * Math.PI * 3) * 5 * s;
    const sous = pe.etape === 'mord';
    if (sous) y += 9 * s;
    g.save();
    g.beginPath(); g.rect(x - 30 * s, y - 60 * s, 60 * s, 60 * s + (sous ? -6 * s : 4 * s)); g.clip();
    g.fillStyle = COULEURS[j.slot]; g.fillRect(x - 1.6 * s, y - 30 * s, 3.2 * s, 16 * s);
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y - 9 * s, 8 * s, 9 * s, 0, Math.PI, TAU); g.fill();
    g.fillStyle = '#e8433a'; g.beginPath(); g.ellipse(x, y - 9 * s, 8 * s, 11 * s, 0, 0, Math.PI); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.5;
    g.beginPath(); g.ellipse(x, pe.fy + 2 * s, 12 * s, 3.5 * s, 0, 0, TAU); g.stroke();
    if (sous) { g.font = `${Math.round(H * .04)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.lineWidth = H * .008; g.strokeStyle = '#14202b'; g.fillStyle = '#ffd34d'; const ty = pe.fy - H * .07 - Math.abs(Math.sin(S.t * 12)) * H * .01; g.strokeText('ÇA MORD !', x, ty); g.fillText('ÇA MORD !', x, ty); }
  }
  function poissonCombat(j) {
    const pe = j.pe; if (pe.etape !== 'combat' || pe.px == null) return;
    const s = echelle(pe.py), l = H * .05 * s * (pe.poisson.botte ? .8 : .7 + Math.min(1, pe.poids / 6) * .8);
    g.fillStyle = 'rgba(10,40,60,.45)';
    const d = Math.sin(S.t * (pe.tire ? 14 : 6)) * .5;
    g.save(); g.translate(pe.px, pe.py); g.rotate(-Math.PI / 2 + d * .5);
    g.beginPath(); g.ellipse(0, 0, l, l * .38, 0, 0, TAU); g.fill();
    g.beginPath(); g.moveTo(-l * .85, 0); g.lineTo(-l * 1.4, -l * .35); g.lineTo(-l * 1.4, l * .35); g.fill();
    g.restore();
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2;
    g.beginPath(); g.ellipse(pe.px, pe.py, l * 1.1, l * .35, 0, 0, TAU); g.stroke();
  }
  const PPM = () => H * .26, PIEDS = () => H * .995;   // pixels par mètre et ligne des pieds sur le ponton
  function cadreP(j, d) {
    const pe = j.pe, nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => ((S.t / duree + dec) % 1) * nb(n);
    let anim = 'attente', fr = boucle('attente', 2, j.slot * .31);
    if (pe.etape === 'vol' && pe.vol) { anim = 'lancer'; fr = Math.min(1, pe.vol.t * 1.6) * (nb('lancer') - 1); }
    else if (pe.etape === 'combat') { anim = 'tirer_corde'; fr = boucle('tirer_corde', pe.tire ? .5 : .9, j.slot * .2); }
    else if (pe.etape === 'prise') { anim = 'joie'; fr = boucle('joie', .9); }
    else if (pe.etape === 'rate') { anim = 'defaite'; fr = boucle('defaite', 1.6); }
    if (!d.nb[anim]) anim = 'attente';
    return `${anim}_0_${String(Math.max(0, Math.floor(fr)) % nb(anim)).padStart(2, '0')}`;
  }
  // l'ombre de studio (noire, semi-transparente) tomberait sur l'eau derrière le pêcheur : on l'ôte
  // une fois pour toutes de la planche du joueur
  const propres = new WeakMap();
  function sansOmbre(pl) {
    if (!propres.has(pl)) propres.set(pl, pl.pages.map((p) => {
      const c = document.createElement('canvas'); c.width = p.width; c.height = p.height;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(p, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height), a = d.data;
      for (let i = 0; i < a.length; i += 4) if (a[i + 3] < 200 && a[i] < 40 && a[i + 1] < 40 && a[i + 2] < 40) a[i + 3] = 0;
      x.putImageData(d, 0, 0); return c;
    }));
    return propres.get(pl);
  }
  function avatar(j, r) {
    const i = j.slot, x = r.x, k = PPM(), pied = PIEDS();
    g.fillStyle = 'rgba(40,20,5,.35)'; g.beginPath(); g.ellipse(x, pied - k * .02, k * .3, k * .06, 0, 0, TAU); g.fill();
    const pl = plancheDe(PERSO.jeu, i);
    if (pl) {
      const d = pl.meta, c = pl.c[cadreP(j, d)];
      if (c) {
        const [sx, sy, sw, sh, dx, dy, pg] = c, sc = k / (d.px_par_unite / d.f);
        g.drawImage(sansOmbre(pl)[pg], sx, sy, sw, sh, x + (dx - d.ax) * sc, pied + (dy - d.ay) * sc, sw / pl.f * sc, sh / pl.f * sc);
      }
    }
    // prénom et poids
    g.font = `${Math.round(H * .028)}px 'Lilita One', Impact, sans-serif`;
    const t = `${j.nom} · ${kg(j.pe.score)}`, w = g.measureText(t).width + H * .03;
    g.fillStyle = COULEURS[i]; g.beginPath(); g.roundRect(x - w / 2, H - H * .055, w, H * .045, H * .022); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, H - H * .032);
    if (!j.actif && !j.souris) { g.font = `800 ${Math.round(H * .02)}px Nunito, sans-serif`; g.fillStyle = '#fff'; g.fillText('(reconnexion…)', x, PIEDS() - PPM() * 1.25); }
  }
  function jauge(j, r) {
    const pe = j.pe; if (pe.etape !== 'combat') return;
    const w = Math.min(r.large * .6, H * .28), x = r.x - w / 2, y = H * .63, h = H * .022;
    g.fillStyle = '#14202bcc'; g.beginPath(); g.roundRect(x - 6, y - 6, w + 12, h + 12, h); g.fill();
    const c = pe.tension > .75 ? '#ff4d4d' : pe.tension > .5 ? '#ffb020' : '#58c25e';
    g.fillStyle = c; g.beginPath(); g.roundRect(x, y, Math.max(h, w * borne(pe.tension, 0, 1)), h, h / 2); g.fill();
    g.font = `${Math.round(H * .024)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'bottom';
    g.fillStyle = pe.tire ? '#ffd34d' : '#fff'; g.fillText(pe.tire ? 'IL TIRE ! Stop !' : 'Moulinez !', r.x, y - 8);
  }
  function dessinPoisson(x, y, L, e, ang = 0) {
    g.save(); g.translate(x, y); g.rotate(ang);
    if (e.botte) {
      g.fillStyle = '#6b4a2b'; g.strokeStyle = '#3b2412'; g.lineWidth = L * .04;
      g.beginPath(); g.moveTo(-L * .3, -L * .6); g.lineTo(L * .15, -L * .6); g.lineTo(L * .15, L * .05); g.lineTo(L * .6, L * .12); g.quadraticCurveTo(L * .7, L * .35, L * .5, L * .35); g.lineTo(-L * .3, L * .35); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#4a3019'; g.fillRect(-L * .32, L * .28, L * .9, L * .08);
      g.fillStyle = '#58c25e'; g.beginPath(); g.ellipse(-L * .2, -L * .62, L * .2, L * .05, -.4, 0, TAU); g.fill();
      g.restore(); return;
    }
    const lo = e.long ? 1.35 : 1, hh = L * (e.long ? .26 : .36);
    g.fillStyle = e.nageoire;
    g.beginPath(); g.moveTo(-L * .75 * lo, 0); g.lineTo(-L * 1.12 * lo, -hh * 1.05); g.quadraticCurveTo(-L * .98 * lo, 0, -L * 1.12 * lo, hh * 1.05); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(-L * .2, -hh * .9); g.quadraticCurveTo(L * .05, -hh * 1.7, L * .25, -hh * .85); g.fill();
    const corps = g.createLinearGradient(0, -hh, 0, hh);
    corps.addColorStop(0, e.c); corps.addColorStop(.55, e.c); corps.addColorStop(1, e.ventre);
    g.fillStyle = corps; g.beginPath(); g.ellipse(0, 0, L * .82 * lo, hh, 0, 0, TAU); g.fill();
    g.strokeStyle = '#00000033'; g.lineWidth = L * .03; g.stroke();
    if (e.raies) { g.fillStyle = '#2f4a1a66'; for (let k = -2; k <= 2; k++) { g.beginPath(); g.ellipse(k * L * .22, -hh * .25, L * .05, hh * .6, 0, 0, TAU); g.fill(); } }
    if (e.rose) { g.fillStyle = '#ff8fb888'; g.beginPath(); g.ellipse(0, hh * .05, L * .7, hh * .2, 0, 0, TAU); g.fill(); }
    if (e.taches) { g.fillStyle = '#e3e9b988'; for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(-L * .7 + k * L * .17, (k % 2 ? -.3 : .15) * hh, L * .06, hh * .14, 0, 0, TAU); g.fill(); } }
    if (e.or) { g.fillStyle = '#ffffffaa'; g.beginPath(); g.ellipse(-L * .2, -hh * .4, L * .35, hh * .18, -.2, 0, TAU); g.fill(); }
    g.fillStyle = e.nageoire; g.beginPath(); g.ellipse(L * .05, hh * .35, L * .14, hh * .22, .5, 0, TAU); g.fill();
    // tête : œil, bouche
    const tx = L * .58 * lo;
    g.fillStyle = '#fff'; g.beginPath(); g.arc(tx - L * .05, -hh * .2, hh * .26, 0, TAU); g.fill();
    g.fillStyle = '#14202b'; g.beginPath(); g.arc(tx - L * .02, -hh * .2, hh * .13, 0, TAU); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(tx + L * .0, -hh * .26, hh * .05, 0, TAU); g.fill();
    g.strokeStyle = '#14202b'; g.lineWidth = L * .025; g.beginPath(); g.arc(tx + L * .17 * lo, hh * .18, hh * .14, -.3, 1.4); g.stroke();
    g.restore();
  }
  function prise(j, r) {
    const pe = j.pe, p = pe.prise; if (!p) return;
    const t = p.t;
    // le poisson sort de l'eau et vole vers le joueur, puis une carte s'affiche au-dessus de lui
    const vol = Math.min(1, t / .55);
    const fx = lerp(lerp(pe.fx, r.x, .7), r.x, vol), fy = lerp(LAC().bas - H * .03, H * .42, vol) - Math.sin(vol * Math.PI) * H * .12;
    const e = p.e, L = H * .07 * (e.botte ? 1 : .8 + Math.min(1, p.poids / 6) * .9);
    const sc = Math.min(1, t * 4) * (1 + Math.max(0, .25 - Math.abs(t - .7)) * .8);
    if (t > .5) {
      const cw = Math.min(r.large * .92, H * .5), ch = H * .3, cx = r.x - cw / 2, cy = H * .31;
      g.save(); g.globalAlpha = Math.min(1, (t - .5) * 5) * Math.min(1, (2.6 - t) * 3);
      g.fillStyle = '#fffdf6'; g.strokeStyle = COULEURS[j.slot]; g.lineWidth = H * .008;
      g.beginPath(); g.roundRect(cx, cy, cw, ch, H * .03); g.fill(); g.stroke();
      if (e.or || p.poids >= 3) { g.fillStyle = '#ffd34d55'; g.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * TAU + S.t; g.moveTo(r.x, cy + ch * .42); g.arc(r.x, cy + ch * .42, cw * .45, a, a + .12); } g.fill(); }
      dessinPoisson(r.x, cy + ch * .42, Math.min(L * 1.3, cw * .3), e, Math.sin(S.t * 4) * .08);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `${Math.round(H * .035)}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#14202b';
      g.fillText(e.nom, r.x, cy + ch * .78);
      g.font = `800 ${Math.round(H * .026)}px Nunito, sans-serif`; g.fillStyle = COULEURS[j.slot];
      g.fillText(e.botte ? '0 kg… mais quel style !' : kg(p.poids), r.x, cy + ch * .91);
      g.restore();
    } else {
      g.save(); g.translate(fx, fy); g.scale(sc, sc); dessinPoisson(0, 0, L, e, -.6 + vol * .6); g.restore();
    }
  }
  function bulles(j, r) {
    const b = j.pe.bulle; if (!b) return;
    const a = Math.min(1, (1.6 - b.t) * 3), y = PIEDS() - PPM() * 1.42 - b.t * H * .06;
    g.save(); g.globalAlpha = a;
    g.font = `${Math.round(H * .055)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = H * .012; g.strokeStyle = '#14202b'; g.fillStyle = b.c;
    g.strokeText(b.txt, r.x, y); g.fillText(b.txt, r.x, y);
    g.restore();
  }
  function hud() {
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = `${Math.round(H * .06)}px 'Lilita One', Impact, sans-serif`;
    g.lineWidth = H * .012; g.strokeStyle = '#0d3f63'; g.fillStyle = '#fff';
    g.strokeText('LA PÊCHE', H * .04, H * .065); g.fillText('LA PÊCHE', H * .04, H * .065);
    g.textAlign = 'center';
    let txt = '';
    if (S.phase === 'salle') txt = 'Entraînement';
    else if (S.phase === 'jeu') { const s = Math.ceil(S.reste); txt = s > 0 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : 'Dernières prises…'; }
    if (txt) {
      g.font = `${Math.round(H * .045)}px 'Lilita One', Impact, sans-serif`;
      const w = g.measureText(txt).width + H * .05;
      g.fillStyle = S.phase === 'jeu' && S.reste <= 10 && S.reste > 0 ? '#e8433acc' : '#14202bcc';
      g.beginPath(); g.roundRect(W / 2 - w / 2, H * .025, w, H * .07, H * .035); g.fill();
      g.fillStyle = '#fff'; g.fillText(txt, W / 2, H * .062);
    }
  }
  function effets(dt) {
    for (const d of gouttes) { g.fillStyle = d.c; g.beginPath(); g.arc(d.x, d.y, H * .005, 0, TAU); g.fill(); }
    for (let i = confettis.length - 1; i >= 0; i--) {
      const c = confettis[i];
      c.t -= dt; c.vy += 1200 * dt; c.x += c.vx * dt; c.y += c.vy * dt * .6; c.r += c.vr * dt;
      if (c.t <= 0 || c.y > H + 20) { confettis.splice(i, 1); continue; }
      g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore();
    }
  }

  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    S.t += dt;
    simuler(dt);
    envoiCombat += dt; if (envoiCombat > .1) { envoiCombat = 0; envoyerCombat(); }
    decor();
    roseaux(W * .02, 1); roseaux(W * .98, -1);
    decorEau();
    const rs = ranges();
    rs.forEach(({ j }) => poissonCombat(j));
    rs.forEach(({ j }) => bouchon(j));
    ponton();
    rs.forEach(({ j }, i) => canne(j, rs[i]));
    rs.forEach(({ j }, i) => avatar(j, rs[i]));
    rs.forEach(({ j }, i) => jauge(j, rs[i]));
    rs.forEach(({ j }, i) => bulles(j, rs[i]));
    rs.forEach(({ j }, i) => prise(j, rs[i]));
    effets(dt);
    hud();
    if (!rs.length) {
      g.font = `800 ${Math.round(H * .03)}px Nunito, sans-serif`; g.fillStyle = '#fff'; g.textAlign = 'center';
      g.fillText('Scannez le QR code pour venir pêcher', W / 2, H * .9);
    }
  }

  return {
    id: 'peche',
    debug: { S, joueurs, ferrer, lancer },
    entrer() {
      actif = true; cv.style.display = 'block'; taille();
      S.phase = 'salle'; S.reste = DUREE;
      hote.joueurs.forEach(ajout);
      majSalle();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf); clearTimeout(minuteur);
      joueurs.forEach((j) => { clearTimeout(j.pe && j.pe.minu); libererOmbre(j); });
      cv.style.display = 'none'; salle.style.display = 'none'; boutonsSouris.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; gouttes.length = 0; ronds.length = 0; grand('');
    },
    peutQuitter: () => S.phase !== 'jeu' && S.phase !== 'compte',
    ajout, retrait, ecran,
    reception(j, d) {
      if (!j.pe) return;
      if (d.t === 'lance') lancer(j, d.x, d.p);
      else if (d.t === 'ferre') ferrer(j);
      else if (d.t === 'mouline') { if (j.pe.etape === 'combat') j.pe.acc += borne(+d.d || 0, 0, 1.5); }
      else if (d.t === 'relance') relancer(j);
      else if (d.t === 'lancer' && (S.phase === 'salle' || S.phase === 'fin')) demarrer();
    },
  };
}
