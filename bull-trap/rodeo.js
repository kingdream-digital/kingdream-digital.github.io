// RODÉO MÉCANIQUE : une fête western de nuit devant le saloon BOOMIX (rendue dans Blender). Quatre taureaux
// mécaniques sur un grand tapis gonflable ; tout le monde monte en même temps. Le taureau tourne, secoue et
// rue de plus en plus vite : on garde l'équilibre en penchant son téléphone (ou en glissant le doigt), et
// quand le taureau se fige (« ! »), on TIENT bon avant la ruade. Le dernier en selle gagne la manche.
// Le taureau est rendu sous 11 angles × 5 ruades ; le cavalier vient de la bibliothèque de gestes.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe } from './perso.js?v=14';
import { nouveauTaureau, bougerTaureau, equilibre, nouveauCavalier, pilote, niveauVitesse, NIVEAUX, T_ALERTE } from './rodeo_taureau.js?v=1';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'rodeo', ppu: 120 };
const SIEGE = .44;              // le pied du personnage est à cette hauteur (m) sous le point de selle
const T_CHUTE = .75;
const ORDRE_TAUREAUX = [1, 2, 0, 3];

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
  depart: () => { [392, 523, 659].forEach((f, i) => sonOsc(f, f, .2, .16, 'square', i * .12)); sonOsc(784, 784, .22, .5, 'square', .36); },
  meuh: () => { sonOsc(180, 120, .25, .7, 'sawtooth'); sonOsc(184, 118, .12, .7, 'square'); },
  alerte: () => { sonOsc(1250, 1200, .22, .12, 'square'); sonOsc(1250, 1200, .22, .12, 'square', .16); },
  ruade: () => { sonBruit(220, .7, .35, .25, 'lowpass'); sonOsc(90, 50, .3, .25, 'square'); },
  tenu: () => sonOsc(660, 990, .14, .12, 'triangle'),
  boum: () => { sonBruit(160, .6, .6, .5, 'lowpass'); sonOsc(110, 45, .4, .4, 'sine'); sonBruit(900, 1, .15, .3, 'bandpass', .05); },
  vitesse: () => sonOsc(520, 780, .12, .18, 'triangle'),
  gagne: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => sonOsc(f, f, .2, i === 4 ? .7 : .14, 'triangle', i * .09)); },
};
habiller('rodeo', SONS, { tenu: () => ({ vol: .5, ecart: 150 }) });

export function creerRodeo(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#2a1030 center/cover no-repeat';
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
  const IMG = { pret: false, erreur: '', t: {} };
  let chargement = null;
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch('rodeo/donnees.json?v=1').then((r) => r.json()).then((d) => {
      D = d; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(rodeo/fond.jpg?v=1)';
      const L = [img('rodeo/fond.jpg?v=1')];
      d.taureau.lacets.forEach((_, i) => d.taureau.tangages.forEach((_, j) => L.push(img(`rodeo/taureau_${i}_${j}.webp?v=1`).then((im) => { IMG.t[`${i}_${j}`] = im; }))));
      return Promise.all(L);
    }).then(() => { IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du rodéo introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', etape: '', tE: 0, t: 0, manches: 2, manche: 0, niveau: 1, ordis: -1, chrono: 0, vit: 0, texte: null, sous: '', mots: [], etoiles: [], poussiere: [] };
  const joueurs = [];
  let P_ = [];
  const taureaux = [0, 1, 2, 3].map(() => nouveauTaureau());
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#ro-salle'), aideClavier = $('#ro-souris');

  function nouveauP(j, slot, nom) {
    return { j, slot, nom: j ? j.nom : nom, b: 0, etat: 'selle', t: 0, C: nouveauCavalier(), cote: 1, temps: 0, total: 0, gagnees: 0, rang: 0,
      st: { tenus: 0, coups: 0 }, tombeX: 0, aEnv: 9 };
  }
  const humain = (P) => P.j && (P.j.actif || P.j.souris);
  const pDe = (j) => P_.find((P) => P.j === j);
  const enSelle = () => P_.filter((P) => P.etat === 'selle');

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
    document.querySelectorAll('#ro-salle [data-ordis]').forEach((b) => {
      b.classList.toggle('on', +b.dataset.ordis === S.ordis); b.disabled = +b.dataset.ordis > 4 - n;
    });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#ro-go').disabled = !joueurs.length;
    const n = joueurs.length, o = Math.min(S.ordis, 4 - n), tot = n + o;
    $('#ro-format').textContent = !n ? 'En attente des joueurs…' : `${tot} cavalier${tot > 1 ? 's' : ''} : ${n} joueur${n > 1 ? 's' : ''}${o ? ` + ${o} ordinateur${o > 1 ? 's' : ''}` : ''}`;
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
  }
  function ecran(j) {
    const P = pDe(j);
    let etape = S.phase === 'jeu' ? (!P ? 'regarde_partie' : S.etape) : S.phase;
    if (P && S.phase === 'jeu' && S.etape === 'go' && P.etat !== 'selle') etape = 'tombe';
    if (P && S.phase === 'jeu' && S.etape === 'gagne') etape = P.rang === 1 ? 'gagne' : 'perdu';
    return {
      t: 'ecran', jeu: 'rodeo', phase: S.phase, etape, nb: joueurs.length, manche: S.manche, manches: S.manches,
      gagnees: P ? P.gagnees : 0, temps: P ? +P.temps.toFixed(1) : 0, rang: P ? P.rang : 0,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  function signal(P, ev, x) { if (P.j && P.j.actif) hote.envoyer(P.j, { t: 'ro', ev, ...x }); }

  // ----- déroulement -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
    let n = Math.min(S.ordis < 0 ? 0 : S.ordis, libres.length);
    if (joueurs.length + n < 2) n = Math.min(1, libres.length);
    P_ = joueurs.map((j) => nouveauP(j, j.slot));
    for (let i = 0; i < n; i++) P_.push(nouveauP(null, libres[i], n > 1 ? `Ordi ${i + 1}` : 'Ordi'));
    P_.sort((a, b) => a.slot - b.slot);
    placerTaureaux();
    S.phase = 'jeu'; S.manche = 0;
    manche();
  }
  function placerTaureaux() {
    const ordre = P_.length === 2 ? [1, 2] : P_.length === 3 ? [0, 1, 2] : ORDRE_TAUREAUX.slice().sort((a, b) => a - b);
    P_.forEach((P, i) => { P.b = ordre[i]; });
  }
  function manche() {
    S.manche++; S.chrono = 0; S.vit = 0; S.mots = []; S.etoiles = []; S.poussiere = [];
    reposer();
    P_.forEach((P) => Object.assign(P, { etat: 'selle', t: 0, C: nouveauCavalier(), temps: 0, rang: 0, aEnv: 9 }));
    S.etape = 'pret'; S.tE = 0;
    S.texte = { txt: S.manches > 1 ? `MANCHE ${S.manche}` : 'EN SELLE !', c: '#ffd36a', t: 0, petit: true, dur: 2.2 };
    S.sous = 'Penchez le téléphone pour rester droit · au « ! », TENEZ avant la ruade';
    SONS.meuh();
    majManettes();
  }
  function etape(e) {
    S.etape = e; S.tE = 0;
    if (e === 'go') { S.texte = { txt: 'YEE-HAW !', c: '#ff4fb4', t: 0 }; SONS.depart(); P_.forEach((P) => signal(P, 'go')); }
    majManettes();
  }
  function finManche(gagnant) {
    S.etape = 'gagne'; S.tE = 0;
    if (gagnant) {
      gagnant.gagnees++; gagnant.rang = 1;
      S.texte = { txt: `${gagnant.nom.toUpperCase()} TIENT BON !`, c: COULEURS[gagnant.slot], t: 0, petit: true, dur: 3 };
      SONS.gagne(); SON.bravo();
      const p = assise(gagnant);
      for (let i = 0; i < 80; i++) confettis.push({ x: p.x, y: p.y, vx: rnd(-500, 500), vy: rnd(-900, -300), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', COULEURS[gagnant.slot], '#fff']), t: rnd(1.5, 2.6), s: rnd(6, 12) });
      signal(gagnant, 'gagne');
    }
    majManettes();
  }
  function terminer() {
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.gagnees - a.gagnees || b.total - a.total);
    const champion = classe[0];
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 180; i++) confettis.push({ x: W / 2, y: H * .45, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ff4fb4', '#ffd36a', '#39d0ff', '#8b4fd8', COULEURS[champion.slot], '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'ROI DU RODÉO !', c: '#ffd36a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = [];
      classe.forEach((P, i) => {
        const tps = `${P.total.toFixed(1).replace('.', ',')} s en selle`;
        const det = `${P.gagnees} manche${P.gagnees > 1 ? 's' : ''} gagnée${P.gagnees > 1 ? 's' : ''} · ${P.st.tenus} ruade${P.st.tenus > 1 ? 's' : ''} tenue${P.st.tenus > 1 ? 's' : ''}`;
        lignes.push({ j: P.j || { slot: P.slot, nom: P.nom }, valeur: P.gagnees * 1000 + P.total, affiche: tps, detail: det });
        if (!P.j || !joueurs.includes(P.j)) return;
        hote.envoyer(P.j, { t: 'resultat', rang: i + 1, texte: i === 0 ? `Roi du rodéo : ${tps} !` : `${i + 1}e · ${tps}` });
      });
      if (lignes.length) hote.afficherFin(champion.j ? `${champion.nom} gagne !` : 'L\'ordinateur gagne !', lignes, demarrer);
    }, 2600);
  }

  // ----- chuter -----
  function chute(P) {
    P.etat = 'chute'; P.t = 0; P.cote = P.C.a >= 0 ? 1 : -1;
    P.rang = enSelle().length + 1;
    const x0 = D.xs[P.b];
    P.tombeX = x0 + P.cote * rnd(.45, .6);
    S.mots.push({ x: x0, z: 2.1, txt: pick(['AÏE !', 'PATATRAS !', 'BOING !', 'OUPS !']), c: '#fff', t: 0 });
    signal(P, 'chute');
    majManettes();
  }
  function atterrir(P) {
    P.etat = 'sol'; P.t = 0;
    SONS.boum();
    for (let i = 0; i < 14; i++) S.poussiere.push({ x: P.tombeX + rnd(-.3, .3), y: D.yt - 1.05 + rnd(-.1, .1), z: .2, vx: rnd(-1, 1), vz: rnd(.3, 1.2), t: 0 });
    for (let i = 0; i < 5; i++) S.etoiles.push({ P, a: i / 5 * TAU, t: 0 });
  }

  // ----- mise à jour -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'pret' && S.tE > 2.4) etape('go');
    if (S.etape === 'go') {
      S.chrono += dt;
      const v = niveauVitesse(S.chrono);
      if (v !== S.vit) { if (S.vit) { SONS.vitesse(); S.mots.push({ x: 0, z: .9, txt: `VITESSE ${v} !`, c: '#ffd36a', t: 0 }); } S.vit = v; }
    }
    const N = NIVEAUX[S.niveau];
    for (const P of P_) {
      const T = taureaux[P.b];
      const vit = S.etape === 'go' && P.etat === 'selle' ? S.vit : 0;
      const alerteAvant = T.tAlerte;
      bougerTaureau(T, vit, dt);
      if (alerteAvant < 0 && T.tAlerte >= 0) { if (humain(P)) SONS.alerte(); signal(P, 'alerte'); }
      if (T.tRuade >= 0 && T.tRuade < dt * 1.5 && humain(P)) SONS.ruade();
      P.t += dt;
      if (P.etat === 'selle') {
        if (S.etape !== 'go') { P.C.a *= Math.exp(-3 * dt); P.C.v = 0; continue; }
        if (!humain(P)) pilote(P.C, T, N, dt);
        P.temps += dt; P.total += dt;
        const ev = equilibre(P.C, T, vit, dt);
        if (ev === 'tenu') { P.st.tenus++; if (humain(P)) SONS.tenu(); S.mots.push({ x: D.xs[P.b], z: 2.2, txt: 'TENU !', c: '#3ddc84', t: 0, petit: true }); signal(P, 'tenu'); }
        if (ev === 'coup') { P.st.coups++; signal(P, 'coup'); }
        if (ev === 'chute') chute(P);
      } else if (P.etat === 'chute' && P.t >= T_CHUTE) atterrir(P);
    }
    // à part les taureaux sans cavalier, immobiles
    for (let b = 0; b < 4; b++) if (!P_.some((P) => P.b === b)) bougerTaureau(taureaux[b], 0, dt);
    if (S.etape === 'go') {
      const reste = enSelle();
      if (reste.length <= 1) finManche(reste[0] || [...P_].sort((a, b) => b.temps - a.temps)[0]);
    }
    if (S.etape === 'gagne' && S.tE > 3.4) { if (S.manche >= S.manches) terminer(); else manche(); }
    // l'équilibre de chacun sur son téléphone
    S.tEnv = (S.tEnv || 0) - dt;
    if (S.tEnv <= 0) {
      S.tEnv = .1;
      for (const P of P_) {
        if (!P.j || !P.j.actif || P.etat !== 'selle' || S.etape !== 'go') continue;
        const a = +P.C.a.toFixed(2), p = +P.C.poigne.toFixed(2);
        if (a !== P.aEnv || p !== P.pEnv) { P.aEnv = a; P.pEnv = p; hote.envoyer(P.j, { t: 'ro', ev: 'etat', a, p, v: S.vit }); }
      }
    }
    animer(dt);
  }
  function animer(dt) {
    for (const m of S.mots) m.t += dt;
    S.mots = S.mots.filter((m) => m.t < (m.dur || 1.3));
    for (const e of S.etoiles) e.t += dt;
    S.etoiles = S.etoiles.filter((e) => e.t < 2.4);
    for (const d of S.poussiere) { d.t += dt; d.vz -= 2 * dt; d.x += d.vx * dt; d.z = Math.max(0, d.z + d.vz * dt); }
    S.poussiere = S.poussiere.filter((d) => d.t < 1.2);
  }

  // ----- dessin -----
  function image(T) {
    const t = D.taureau, i = borne(Math.round((T.lacet - t.lacets[0]) / (t.lacets[1] - t.lacets[0])), 0, t.lacets.length - 1);
    let j = 0, m = 1e9; t.tangages.forEach((v, k) => { if (Math.abs(v - T.tangage) < m) { m = Math.abs(v - T.tangage); j = k; } });
    return { i, j, lacet: t.lacets[i], tangage: t.tangages[j] };
  }
  function pivot(b) { return proj(D.xs[b], D.yt, D.zp); }
  function secousse(T) { return T.tAlerte >= 0 ? Math.sin(S.t * 70) * .006 : 0; }
  function dessinerTaureau(b) {
    const T = taureaux[b], c = image(T), im = IMG.t[`${c.i}_${c.j}`]; if (!im) return;
    const p = pivot(b), t = D.taureau, dx = secousse(T) * p.k;
    g.drawImage(im, p.x - t.ax * ech + dx, p.y - t.ay * ech, t.w * ech, t.h * ech);
  }
  // le point de selle (à l'écran) du taureau b
  function selle(b) {
    const T = taureaux[b], c = image(T), o = D.taureau.selle[`${c.i}_${c.j}`] || [0, 0], p = pivot(b);
    return { x: p.x + o[0] * ech + secousse(T) * p.k, y: p.y + o[1] * ech, k: p.k, c };
  }
  function assise(P) { const s = selle(P.b); return { x: s.x, y: s.y - s.k * .9 }; }
  function dessinCavalier(P, nom, x, y, miroir, rot) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, c = pl.c[nom]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / (d.px_par_unite || PERSO.ppu);
    g.save(); g.translate(x, y);
    if (rot) g.rotate(rot);
    if (miroir) g.scale(-1, 1);
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, (dx - d.ax) * s, (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.restore();
  }
  const nbDe = (P, a) => { const pl = plancheDe(PERSO.jeu, P.slot); return (pl && pl.meta.nb[a]) || 1; };
  const nomF = (P, a, dir, f) => { const n = nbDe(P, a); return `${a}_${dir}_${String(((f % n) + n) % n).padStart(2, '0')}`; };
  function dessinerP(P) {
    if (P.etat === 'selle') {
      const s = selle(P.b), L = s.c.lacet, al = Math.abs(L);
      const dir = al <= 23 ? 0 : al <= 56 ? 1 : 2;
      // la boucle du bras qui tourne, plus vive quand le taureau accélère
      const f = Math.floor(S.t * (5 + S.vit * .8) + P.slot * 2);
      const rot = P.C.a * .62 - Math.sin(L * Math.PI / 180) * s.c.tangage * Math.PI / 180 * .85;
      // le pied du personnage, sous le point de selle, tourné autour de la selle
      const h = SIEGE * C35 * s.k;
      g.save(); g.translate(s.x, s.y); g.rotate(rot);
      dessinCavalier(P, nomF(P, 'rodeo', dir, f), 0, h, L < 0 && dir > 0, 0);
      g.restore();
      return;
    }
    const x0 = D.xs[P.b], sol = proj(P.tombeX, D.yt - 1.05, .12);
    if (P.etat === 'chute') {
      const u = Math.min(1, P.t / T_CHUTE), s = selle(P.b);
      const x = s.x + (sol.x - s.x) * u, y = s.y + SIEGE * C35 * s.k + (sol.y - s.y - SIEGE * C35 * s.k) * u - Math.sin(u * Math.PI) * s.k * .9;
      const n = nbDe(P, 'chute_avant');
      dessinCavalier(P, nomF(P, 'chute_avant', 0, Math.min(n - 1, Math.floor(u * n * .8))), x, y, P.cote < 0, P.cote * u * .5);
      return;
    }
    // par terre, étourdi (ou joyeux à la fin pour le gagnant)
    const nom = S.phase === 'fin' && P.rang === 1 ? nomF(P, 'joie', 0, Math.floor(S.t * 18)) : nomF(P, 'etourdi', 0, Math.floor(S.t * 14 + P.slot * 3));
    dessinCavalier(P, nom, sol.x, sol.y, false, 0);
    void x0;
  }
  function jauge(P) {
    if (P.etat !== 'selle' || S.phase !== 'jeu') return;
    const p = pivot(P.b), x = p.x, r = p.k * .24, y = p.y + p.k * 1.02 + r;
    g.save();
    g.lineCap = 'round';
    g.lineWidth = r * .22; g.strokeStyle = '#0c0620cc';
    g.beginPath(); g.arc(x, y, r, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
    g.lineWidth = r * .14;
    g.strokeStyle = '#3ddc84'; g.beginPath(); g.arc(x, y, r, Math.PI * 1.38, Math.PI * 1.62); g.stroke();
    g.strokeStyle = '#ffc21a'; g.beginPath(); g.arc(x, y, r, Math.PI * 1.24, Math.PI * 1.38); g.arc(x, y, r, Math.PI * 1.62, Math.PI * 1.76); g.stroke();
    g.strokeStyle = '#ff4f6a'; g.beginPath(); g.arc(x, y, r, Math.PI * 1.15, Math.PI * 1.24); g.stroke();
    g.beginPath(); g.arc(x, y, r, Math.PI * 1.76, Math.PI * 1.85); g.stroke();
    const an = Math.PI * 1.5 + borne(P.C.a, -1, 1) * Math.PI * .35;
    g.strokeStyle = '#fff'; g.lineWidth = r * .1;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(an) * r * 1.08, y + Math.sin(an) * r * 1.08); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r * .1, 0, TAU); g.fill();
    // l'alerte avant la ruade
    const T = taureaux[P.b];
    if (T.tAlerte >= 0) {
      const u = T.tAlerte / T_ALERTE, z = 1 + Math.sin(S.t * 30) * .08;
      const h = selle(P.b); g.translate(h.x, h.y - h.k * 1.45); g.scale(z * 1.5, z * 1.5);
      g.fillStyle = '#ff4f6a'; g.beginPath(); g.arc(0, 0, r * .6, 0, TAU); g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = r * .1; g.beginPath(); g.arc(0, 0, r * .6, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - u)); g.stroke();
      g.fillStyle = '#fff'; g.font = `${r * .9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', 0, r * .04);
    } else if (P.C.tenir) {
      g.fillStyle = '#3ddc84'; g.font = `${r * .55}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = r * .14; g.strokeStyle = '#0c0620'; g.lineJoin = 'round'; g.strokeText('TIENT', x, y - r * 1.4); g.fillText('TIENT', x, y - r * 1.4);
    }
    g.restore();
  }
  function etiquette(P) {
    if (!P.nom) return;
    let t;
    if (P.etat === 'selle') { const p = pivot(P.b); t = { x: p.x, y: p.y + p.k * 1.08 + p.k * .26, k: p.k }; } else { const p = proj(P.tombeX, D.yt - 1.05, 0); t = { x: p.x, y: p.y + p.k * .3, k: p.k }; }
    const fs = Math.max(11, Math.min(20, t.k * .075));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(P.nom).width + fs * 1.1;
    g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(P.nom, t.x, t.y + fs * .68);
  }
  function dessinerEffets() {
    for (const d of S.poussiere) {
      const p = proj(d.x, d.y, d.z), u = d.t / 1.2;
      g.globalAlpha = (1 - u) * .6; g.fillStyle = '#ffe6c8';
      g.beginPath(); g.arc(p.x, p.y, p.k * (.06 + u * .12), 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
    for (const e of S.etoiles) {
      const P = e.P, p = proj(P.tombeX, D.yt - 1.05, .95), a = e.a + e.t * 4, r = p.k * .28;
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r * .35;
      g.globalAlpha = Math.min(1, (2.4 - e.t) * 2); g.fillStyle = '#ffd36a';
      etoile(x, y, p.k * .05);
    }
    g.globalAlpha = 1;
  }
  function etoile(x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, rr = i % 2 ? r * .45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    g.closePath(); g.fill();
  }
  function scene() {
    g.clearRect(0, 0, W, H);
    if (!IMG.pret) {
      g.fillStyle = '#2a1030'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${H * .035}px Nunito, sans-serif`;
      g.fillText(IMG.erreur || 'Chargement du rodéo…', W / 2, H / 2);
      return;
    }
    for (let b = 0; b < 4; b++) {
      dessinerTaureau(b);
      for (const P of P_) if (P.b === b && (P.etat === 'selle' || P.etat === 'chute')) dessinerP(P);
    }
    for (const P of P_) if (P.etat === 'sol') dessinerP(P);
    dessinerEffets();
    P_.forEach(jauge);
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
      g.fillStyle = '#1a0c24e6'; g.beginPath(); g.roundRect(x, y, w, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * .9, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      const ex = P.etat !== 'selle' ? 'ko' : P.rang === 1 ? 'joie' : 'normal';
      if (!medaillon(g, P.slot, ex, x + u * 6.2, y + h / 2, u * 3.9, COULEURS[P.slot])) { g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.arc(x + u * 6.2, y + h / 2, u * 3.9, 0, TAU); g.fill(); }
      g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = `${u * 2.6}px 'Lilita One', sans-serif`;
      g.fillText(P.nom.length > 11 ? P.nom.slice(0, 10) + '…' : P.nom, x + u * 11.4, y + h * .32);
      g.textAlign = 'right'; g.fillStyle = P.etat === 'selle' ? '#fff' : '#ffffff88';
      g.fillText(P.temps.toFixed(1).replace('.', ',') + ' s', x + w - u * 1.6, y + h * .32);
      // les manches gagnées (des fers à cheval) et la poigne
      for (let k = 0; k < S.manches; k++) {
        g.fillStyle = k < P.gagnees ? '#ffd36a' : '#ffffff30';
        etoile(x + u * 12.6 + k * u * 2.6, y + h * .7, u * 1.05);
      }
      const bx = x + u * 12 + S.manches * u * 2.6, bw = w - (bx - x) - u * 1.6, by = y + h * .64;
      g.fillStyle = '#ffffff22'; g.beginPath(); g.roundRect(bx, by, bw, u * 1.3, u * .65); g.fill();
      g.fillStyle = P.C.poigne < .25 ? '#ff4f6a' : '#3ddc84'; g.beginPath(); g.roundRect(bx, by, Math.max(u * 1.3, bw * P.C.poigne), u * 1.3, u * .65); g.fill();
      g.restore();
    });
  }
  function titres(dt) {
    const u = H / 100;
    for (const m of S.mots) {
      const p = proj(m.x, D.yt, m.z + m.t * .5), dur = m.dur || 1.3, a = Math.min(1, (dur - m.t) * 3);
      g.globalAlpha = a; g.font = `${u * (m.petit ? 2.8 : 3.6)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .7; g.strokeStyle = '#1a0c24'; g.lineJoin = 'round'; g.strokeText(m.txt, p.x, p.y);
      g.fillStyle = m.c; g.fillText(m.txt, p.x, p.y); g.globalAlpha = 1;
    }
    // le compteur de vitesse du taureau, en bas au milieu
    if (S.phase === 'jeu' && (S.etape === 'go' || S.etape === 'gagne')) {
      const cx = W / 2, cy = H - u * 4, r = u * 7;
      g.save();
      g.fillStyle = '#1a0c24e6'; g.beginPath(); g.arc(cx, cy, r * 1.25, Math.PI, 0); g.closePath(); g.fill();
      for (let k = 0; k < 10; k++) {
        const a0 = Math.PI + k / 10 * Math.PI + .03, a1 = Math.PI + (k + 1) / 10 * Math.PI - .03;
        g.strokeStyle = k < S.vit ? (k < 4 ? '#3ddc84' : k < 7 ? '#ffc21a' : '#ff4f6a') : '#ffffff22';
        g.lineWidth = u * 1.3; g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
      }
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `${u * 4.2}px 'Lilita One', sans-serif`; g.fillText(String(S.vit), cx, cy - u * .6);
      g.font = `800 ${u * 1.4}px Nunito, sans-serif`; g.fillText('VITESSE', cx, cy + u * 1.4 - u * .2);
      g.restore();
    }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, dur = S.texte.dur || 1.6;
      if (t > dur) S.texte = null;
      else {
        const e = t < .25 ? 1 - Math.pow(1 - t / .25, 3) : 1, a = t > dur - .3 ? (dur - t) / .3 : 1;
        g.save(); g.globalAlpha = a;
        g.translate(W / 2, H * .45); g.scale(.6 + .4 * e, .6 + .4 * e);
        g.font = `${u * (S.texte.petit ? 7 : 11)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineWidth = u * 1.4; g.strokeStyle = '#1a0c24'; g.lineJoin = 'round'; g.strokeText(S.texte.txt, 0, 0);
        g.fillStyle = S.texte.c; g.fillText(S.texte.txt, 0, 0);
        g.restore();
      }
    }
    if (S.phase === 'jeu' && S.sous && S.etape === 'pret') {
      g.font = `800 ${u * 2.3}px Nunito, sans-serif`;
      const tw = g.measureText(S.sous).width + u * 4;
      g.fillStyle = '#1a0c24d9'; g.beginPath(); g.roundRect(W / 2 - tw / 2, H - u * 8.5, tw, u * 5, u * 2.5); g.fill();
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
    if (S.fige) { /* image figée (pour les essais) */ }
    else if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else {
      S.t += dt;
      if (IMG.pret) {
        if (S.phase === 'salle') vitrineAnim(dt);
        else for (let b = 0; b < 4; b++) bougerTaureau(taureaux[b], 0, dt);
        animer(dt);
      }
    }
    scene();
    cartes();
    titres(dt);
    effets(dt);
  }
  // en salle d'attente : les cavaliers montent tranquillement, à petite vitesse, sans tomber
  function vitrine() {
    const n = Math.max(2, Math.min(4, joueurs.length + (S.ordis < 0 ? 0 : S.ordis)));
    P_ = [0, 1, 2, 3].slice(0, n).map((s) => nouveauP(null, s, ''));
    placerTaureaux();
    reposer();
  }
  // au repos, les taureaux regardent de côté (de profil, le cavalier se voit mieux)
  function reposer() {
    taureaux.forEach((T, b) => { Object.assign(T, nouveauTaureau()); T.repos = T.lacet = b < 2 ? -78 : 78; T.sens = b < 2 ? -1 : 1; });
  }
  function vitrineAnim(dt) {
    S.vit = 0;
    for (const P of P_) {
      const T = taureaux[P.b];
      // un petit balancement doux, sans ruade
      T.cibleL = T.repos + Math.sin(S.t * .7 + P.b * 1.7) * 28; T.cibleT = Math.sin(S.t * 2.1 + P.b) * 8;
      const w = 3.2, al = w * w * (T.cibleL - T.lacet) - 1.6 * w * T.vl;
      T.vl += al * dt; T.lacet += T.vl * dt; T.al = al;
      T.vt += (100 * (T.cibleT - T.tangage) - 14 * T.vt) * dt; T.tangage += T.vt * dt;
      P.C.a = borne(-T.al * .0016, -.5, .5);
    }
    for (let b = 0; b < 4; b++) if (!P_.some((P) => P.b === b)) bougerTaureau(taureaux[b], 0, dt);
  }

  // ----- boutons télé -----
  $('#ro-go').onclick = demarrer;
  const seg = (attr, f) => document.querySelectorAll(`#ro-salle [data-${attr}]`).forEach((b) => b.onclick = () => {
    document.querySelectorAll(`#ro-salle [data-${attr}]`).forEach((x) => x.classList.toggle('on', x === b));
    f(+b.dataset[attr]); majSalle(); if (attr === 'ordis') vitrine();
  });
  seg('manches', (v) => { S.manches = v; });
  seg('niv', (v) => { S.niveau = v; });
  seg('ordis', (v) => { S.ordis = v; });
  const touches = new Set();
  function clavier() {
    const P = P_.find((Q) => Q.j && Q.j.souris); if (!P) return;
    P.C.u = (touches.has('d') ? 1 : 0) - (touches.has('g') ? 1 : 0);
    P.C.tenir = touches.has('t') && P.C.poigne > .02;
  }
  addEventListener('keydown', (e) => {
    if (!actif) return;
    const k = ['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code) ? 'g' : ['ArrowRight', 'KeyD'].includes(e.code) ? 'd' : ['ArrowUp', 'Space', 'KeyW', 'KeyZ'].includes(e.code) ? 't' : '';
    if (!k) return; e.preventDefault(); touches.add(k); clavier();
  });
  addEventListener('keyup', (e) => {
    const k = ['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code) ? 'g' : ['ArrowRight', 'KeyD'].includes(e.code) ? 'd' : ['ArrowUp', 'Space', 'KeyW', 'KeyZ'].includes(e.code) ? 't' : '';
    if (k) { touches.delete(k); clavier(); }
  });

  return {
    id: 'rodeo',
    debug: { S, IMG, proj, taureaux, get P() { return P_; }, chute, selle },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.sous = ''; S.mots = []; S.etoiles = []; S.poussiere = []; S.tE = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      majOrdisDefaut(); vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; touches.clear();
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'ro' && P) {
        if (typeof d.u === 'number' && Number.isFinite(d.u)) P.C.u = borne(d.u, -1, 1);
        if (typeof d.tenir === 'boolean') P.C.tenir = d.tenir && P.C.poigne > .02;
      } else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
