// CHASSE AUX FANTÔMES : le grand hall d'un manoir, plongé dans le noir (rendu deux fois dans Blender :
// fond_sombre.jpg et fond_eclaire.jpg). Chaque téléphone devient une lampe torche : on le bouge pour viser
// (ou on glisse le doigt). Là où passe la lumière, la télé montre le hall éclairé… et les fantômes.
// Garder un fantôme dans sa lumière l'attrape : blanc 1 point, doré 3 points (il fuit la lumière).
// Le grand fantôme violet aux yeux rouges, lui, ne se laisse pas faire : « BOUH ! », lampe éteinte, −2 points.
// La lampe se vide : on secoue le téléphone pour la recharger (dynamo). À la souris : la molette recharge.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'fantomes' };
const XS = [-2.4, -.8, .8, 2.4];                  // les joueurs, au premier plan
const ZONE = { x0: 230, x1: 2330, y0: 170, y1: 880 }; // où flottent les fantômes (pixels de l'image 2560 × 1440)
const R0 = 225;                                    // le rayon de la lampe (pixels de l'image), batterie pleine
const SORTES = {
  blanc: { pts: 1, temps: .9, vit: 150, vie: [14, 20], taille: 1 },
  or: { pts: 3, temps: 1.25, vit: 250, vie: [7, 9], taille: .85 },
  grand: { pts: -2, temps: .7, vit: 105, vie: [10, 12], taille: 1.45 },
};
const TAILLE = 235;                                // un fantôme blanc de près fait 235 px de large (image 2560)
const VIDE_EN = 42;                                // une batterie pleine dure 42 s

function sonOsc(f, f2, vol, dur, type = 'sine', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SONS = {
  attrape: (or) => { (or ? [784, 988, 1175, 1568] : [659, 880, 1175]).forEach((f, i) => sonOsc(f, f * 1.01, .14, .16, 'triangle', i * .06)); },
  aspire: () => sonOsc(300, 1400, .1, .5, 'sine'),
  bouh: () => { sonOsc(160, 60, .3, .8, 'sawtooth'); sonOsc(220, 90, .18, .7, 'square', .05); },
  apparition: () => sonOsc(900, 500, .03, .5, 'sine'),
  grogne: () => sonOsc(90, 70, .08, .35, 'sawtooth'),
  vide: () => { sonOsc(600, 200, .08, .3, 'square'); },
  recharge: () => sonOsc(rnd(300, 500), rnd(700, 900), .025, .07, 'sawtooth'),
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('fantomes', SONS, { attrape: (or) => ({ v: or ? 1 : 0 }), apparition: () => ({ vol: .45 }), recharge: () => ({ vol: .5, ecart: 60 }), tic: () => ({ vol: .6 }) });

export function creerFantomes(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#05060e center/cover no-repeat';
  const cv = document.createElement('canvas');
  cv.className = 'scene'; cv.style.display = 'none';
  document.body.prepend(cv); document.body.prepend(fond);
  const g = cv.getContext('2d');
  const lum = document.createElement('canvas'), lg = lum.getContext('2d');    // la lumière des lampes
  let W = 0, H = 0, ech = 1, ox = 0, oy = 0, dpr = 1;
  let D = null, S35 = Math.sin(35 * Math.PI / 180), C35 = Math.cos(35 * Math.PI / 180);
  function taille() {
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    lum.width = W; lum.height = H;
    if (D) { ech = Math.max(W / D.W, H / D.H); ox = (W - D.W * ech) / 2; oy = (H - D.H * ech) / 2; }
  }
  addEventListener('resize', taille); taille();
  const proj = (x, y, z) => ({ x: ox + (D.W / 2 + x * D.ppu) * ech, y: oy + (D.H / 2 - (y * S35 + z * C35 - D.v0) * D.ppu) * ech, k: D.ppu * ech });
  const ecr = (X, Y) => ({ x: ox + X * ech, y: oy + Y * ech });

  const IMG = { pret: false, erreur: '', eclaire: null, sprites: {}, meta: null };
  let chargement = null;
  const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('fantomes/donnees.json?v=1').then((r) => r.json()), fetch('fantomes/fantomes.json?v=1').then((r) => r.json())]).then(([d, m]) => {
      D = d; IMG.meta = m; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
      fond.style.backgroundImage = 'url(fantomes/fond_sombre.jpg?v=1)';
      return Promise.all([img('fantomes/fond_sombre.jpg?v=1'), img('fantomes/fond_eclaire.jpg?v=1'),
        ...Object.keys(SORTES).map((s) => img(`fantomes/fantome_${s}.webp?v=1`).then((i) => { IMG.sprites[s] = i; }))]);
    }).then(([, ecl]) => { IMG.eclaire = ecl; IMG.pret = true; }).catch((e) => { IMG.erreur = 'Images du manoir introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', t: 0, tE: 0, duree: 90, reste: 0, texte: null, tTic: 0, tBoss: 14, tApp: 0, secousse: 0, fin: 0 };
  const joueurs = [];
  let P_ = [];
  const fant = [], etincelles = [], popups = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#fa-salle');

  function nouveauP(j) {
    const k = joueurs.indexOf(j);
    return { j, slot: j.slot, nom: j.nom, pts: 0, bat: 1, eteinte: 0, lx: 1280, ly: 560, cx: 1280, cy: 560, anim: '', tA: 0, tRech: 0, vide: false,
      st: { blancs: 0, dores: 0, bouh: 0 }, col: k };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase !== 'jeu') vitrine();
    else if (!pDe(j) && P_.length < 4) { P_.push(nouveauP(j)); placer(); }
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P) { P_.splice(P_.indexOf(P), 1); placer(); }
    if (S.phase === 'jeu' && !P_.length) terminer();
    majSalle(); majManettes();
  }
  function placer() {
    const n = P_.length, xs = n === 1 ? [0] : n === 2 ? [-1.2, 1.2] : n === 3 ? [-2, 0, 2] : XS;
    P_.forEach((P, i) => { P.x = xs[i]; });
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    const n = joueurs.length;
    $('#fa-go').disabled = !n;
    $('#fa-format').textContent = !n ? 'En attente des joueurs…' : `${n} chasseur${n > 1 ? 's' : ''} · ${S.duree >= 120 ? '2 min' : S.duree >= 90 ? '1 min 30' : '1 min'}`;
  }
  function ecran(j) {
    const P = pDe(j);
    return { t: 'ecran', jeu: 'fantomes', phase: S.phase, pts: P ? P.pts : 0, bat: P ? Math.round(P.bat * 100) : 100, eteinte: P ? P.eteinte > 0 : false,
      reste: Math.ceil(S.reste), duree: S.duree, nb: joueurs.length, souris: !!j.souris };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'fa', ev, ...x }); };

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin();
    P_ = joueurs.slice(0, 4).map((j) => nouveauP(j)); placer();
    fant.length = 0; etincelles.length = 0; popups.length = 0;
    S.phase = 'jeu'; S.tE = 0; S.reste = S.duree; S.tBoss = 14; S.tApp = 0; S.fin = 0;
    S.texte = { txt: 'À VOS LAMPES !', c: '#fff4c8', t: 0 };
    SON.bip(660);
    for (let i = 0; i < 2; i++) apparition('blanc');
    majManettes();
  }
  function apparition(sorte) {
    const s = SORTES[sorte];
    // les fantômes sortent des murs, des tableaux, de la cheminée, de l'horloge…
    const sources = [[620, 600], [1280, 420], [680, 300], [1940, 260], [210, 520], [2050, 560], [960, 700], [1600, 720]];
    const [X, Y] = pick(sources);
    fant.push({ sorte, X: X + rnd(-60, 60), Y: Y + rnd(-40, 40), vx: 0, vy: 0, tx: rnd(ZONE.x0, ZONE.x1), ty: rnd(ZONE.y0, ZONE.y1),
      t: 0, vie: rnd(...s.vie), ph: rnd(0, TAU), prog: new Map(), capt: null, bouh: 0, sortie: 0, vis: 0, tGr: 0 });
    if (sorte !== 'grand') SONS.apparition();
  }
  function lumiere(P) { return P.eteinte <= 0 && P.bat > .01; }
  const rayon = (P) => R0 * (.55 + .45 * P.bat);
  function eclairage(f, P) {      // 0 (dans le noir) à 1 (au cœur du faisceau)
    if (!lumiere(P)) return 0;
    const d = Math.hypot(f.X - P.lx, f.Y - P.ly) / rayon(P);
    return d < .5 ? 1 : d < 1 ? (1 - d) / .5 : 0;
  }
  function attraper(f, P) {
    const s = SORTES[f.sorte];
    f.capt = { P, t: 0, X0: f.X, Y0: f.Y };
    P.pts += s.pts; P.anim = 'joie'; P.tA = 0;
    if (f.sorte === 'or') P.st.dores++; else P.st.blancs++;
    popups.push({ X: f.X, Y: f.Y - 80, txt: `+${s.pts}`, c: f.sorte === 'or' ? '#ffc21a' : COULEURS[P.slot], t: 0 });
    SONS.attrape(f.sorte === 'or'); SONS.aspire();
    for (let i = 0; i < (f.sorte === 'or' ? 40 : 22); i++) etincelles.push({ X: f.X, Y: f.Y, vx: rnd(-500, 500), vy: rnd(-500, 300), t: rnd(.5, 1.1), c: f.sorte === 'or' ? pick(['#ffd36a', '#fff4c8', '#ffb020']) : pick(['#e8f4ff', '#bfe0ff', COULEURS[P.slot]]), s: rnd(3, 7) });
    signal(P, 'attrape', { pts: s.pts, or: f.sorte === 'or' });
    majManettes();
  }
  function bouh(f, P) {
    f.bouh = 1.2;
    P.eteinte = 3.5; P.pts = Math.max(0, P.pts - 2); P.anim = 'panique'; P.tA = 0; P.st.bouh++;
    popups.push({ X: f.X, Y: f.Y - 140, txt: 'BOUH !', c: '#ff3a5a', t: 0, gros: true });
    popups.push({ X: P.lx, Y: P.ly + 60, txt: '−2', c: '#ff3a5a', t: 0 });
    S.secousse = .6;
    SONS.bouh();
    signal(P, 'bouh', {});
    majManettes();
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.fin = 0;
    fant.forEach((f) => { if (!f.capt) f.sortie = Math.max(f.sortie, .01); });
    const classe = [...P_].sort((a, b) => b.pts - a.pts);
    const champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : 'fin'; P.tA = 0; P.eteinte = 0; });
    SON.fanfare(); SON.bravo();
    S.texte = { txt: 'LUMIÈRE !', c: '#fff4c8', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.st.blancs} blanc${P.st.blancs > 1 ? 's' : ''} · ${P.st.dores} doré${P.st.dores > 1 ? 's' : ''} · ${P.st.bouh} « bouh »`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Meilleur chasseur avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det };
      });
      if (lignes.length && champion) hote.afficherFin(classe.length > 1 ? `${champion.nom} gagne !` : `${champion.pts} fantômes au compteur !`, lignes, demarrer);
    }, 2800);
  }

  // ----- entrées -----
  function viser(P, x, y) {             // x, y de -1,1 à 1,1 (le téléphone) : la lampe dans la pièce
    P.cx = 1280 + borne(+x || 0, -1.15, 1.15) * 1180;
    P.cy = 560 - borne(+y || 0, -1.15, 1.15) * 470;
  }
  function recharger(P, k) {
    if (S.phase !== 'jeu') return;
    const avant = P.bat;
    P.bat = Math.min(1, P.bat + borne(+k || 0, 0, 1) * .07);
    if (P.bat > avant + .005 && (P.tRech -= 1) <= 0) { P.tRech = 3; SONS.recharge(); }
    if (P.vide && P.bat > .15) P.vide = false;
  }
  // la souris : on vise avec la souris, la molette recharge
  const Ps = () => P_.find((P) => P.j && P.j.souris);
  cv.addEventListener('pointermove', (e) => {
    const P = Ps(); if (!P || !D) return;
    P.cx = borne((e.clientX - ox) / ech, 0, D.W); P.cy = borne((e.clientY - oy) / ech, 0, D.H);
  });
  cv.addEventListener('wheel', (e) => { const P = Ps(); if (!P) return; e.preventDefault(); recharger(P, .35); }, { passive: false });

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    S.reste = Math.max(0, S.duree - S.tE);
    if (S.reste <= 10) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
    if (S.reste <= 0) { terminer(); return; }
    // les apparitions : 2 fantômes + 1 par joueur à l'écran, un doré de temps en temps, un grand de temps en temps
    const voulu = 2 + P_.length + (S.reste < 15 ? 1 : 0);
    const presents = fant.filter((f) => !f.capt && !f.sortie && f.sorte !== 'grand').length;
    S.tApp -= dt;
    if (presents < voulu && S.tApp <= 0) {
      S.tApp = rnd(.6, 1.6);
      apparition(Math.random() < (S.reste < 15 ? .3 : .14) ? 'or' : 'blanc');
    }
    S.tBoss -= dt;
    if (S.tBoss <= 0 && !fant.some((f) => f.sorte === 'grand' && !f.sortie)) { apparition('grand'); S.tBoss = rnd(15, 21); SONS.grogne(); }
    // les lampes
    for (const P of P_) {
      const k = 1 - Math.exp(-dt * 14);
      P.lx += (P.cx - P.lx) * k; P.ly += (P.cy - P.ly) * k;
      if (P.eteinte > 0) P.eteinte -= dt;
      else if (P.bat > 0) {
        P.bat = Math.max(0, P.bat - dt / VIDE_EN * (P.j && P.j.souris ? .7 : 1));
        if (P.bat <= .01 && !P.vide) { P.vide = true; SONS.vide(); signal(P, 'vide', {}); }
      }
      P.tA += dt;
      if ((P.anim === 'joie' && P.tA > 1) || (P.anim === 'panique' && P.tA > 2.2)) P.anim = '';
    }
    // les fantômes
    for (const f of fant) {
      const s = SORTES[f.sorte];
      f.t += dt;
      if (f.capt) { f.capt.t += dt; continue; }
      if (f.bouh > 0) { f.bouh -= dt; if (f.bouh <= 0) f.sortie = .01; continue; }
      if (f.sortie) { f.sortie += dt; continue; }
      if (f.t > f.vie) { f.sortie = .01; continue; }
      // le faisceau : qui éclaire, combien
      let vis = 0, fuite = null;
      for (const P of P_) {
        const e = eclairage(f, P); vis = Math.max(vis, e);
        const d = Math.hypot(f.X - P.lx, f.Y - P.ly) / rayon(P);
        if (lumiere(P) && d < .62) {
          f.prog.set(P, (f.prog.get(P) || 0) + dt);
          if (!fuite || d < fuite.d) fuite = { P, d };
        } else if (f.prog.has(P)) f.prog.set(P, Math.max(0, f.prog.get(P) - dt * .6));
      }
      f.vis += (vis - f.vis) * (1 - Math.exp(-dt * 10));
      // qui l'a eu en premier ?
      let gagnant = null;
      for (const [P, t] of f.prog) if (t >= s.temps && P_.includes(P) && (!gagnant || t > f.prog.get(gagnant))) gagnant = P;
      if (gagnant) { if (f.sorte === 'grand') bouh(f, gagnant); else attraper(f, gagnant); continue; }
      if (f.sorte === 'grand' && fuite) { f.tGr -= dt; if (f.tGr <= 0) { f.tGr = .5; SONS.grogne(); } }
      // le déplacement : il flâne vers un point, change d'avis, et se fige (ou fuit, s'il est doré) dans la lumière
      if (Math.hypot(f.tx - f.X, f.ty - f.Y) < 60 || Math.random() < dt * .25) { f.tx = rnd(ZONE.x0, ZONE.x1); f.ty = rnd(ZONE.y0, ZONE.y1); }
      let ax = (f.tx - f.X), ay = (f.ty - f.Y); const n = Math.hypot(ax, ay) || 1; ax /= n; ay /= n;
      let v = s.vit;
      if (fuite && f.sorte === 'or') { const P = fuite.P; const fx = f.X - P.lx, fy = f.Y - P.ly, fn = Math.hypot(fx, fy) || 1; ax = fx / fn; ay = fy / fn; v *= 1.15; }
      else if (fuite && f.sorte === 'blanc') v *= .3;
      else if (fuite && f.sorte === 'grand') { const P = fuite.P; const fx = P.lx - f.X, fy = P.ly - f.Y, fn = Math.hypot(fx, fy) || 1; ax = fx / fn; ay = fy / fn; v *= .6; }
      f.vx += (ax * v - f.vx) * (1 - Math.exp(-dt * 2.2)); f.vy += (ay * v - f.vy) * (1 - Math.exp(-dt * 2.2));
      f.X = borne(f.X + f.vx * dt, ZONE.x0 - 80, ZONE.x1 + 80); f.Y = borne(f.Y + f.vy * dt, ZONE.y0 - 40, ZONE.y1 + 40);
    }
    for (let i = fant.length - 1; i >= 0; i--) { const f = fant[i]; if ((f.capt && f.capt.t > .75) || f.sortie > 1) fant.splice(i, 1); }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 1; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 1.8) S.texte = null; }
    for (const p of popups) p.t += dt;
    for (let i = popups.length - 1; i >= 0; i--) if (popups[i].t > 1.3) popups.splice(i, 1);
    for (const e of etincelles) { e.X += e.vx * dt; e.Y += e.vy * dt; e.vy += 600 * dt; e.vx *= .97; e.t -= dt; }
    for (let i = etincelles.length - 1; i >= 0; i--) if (etincelles[i].t <= 0) etincelles.splice(i, 1);
    S.secousse = Math.max(0, S.secousse - dt);
    if (S.phase === 'fin') { S.fin += dt; for (const f of fant) if (f.sortie) f.sortie += dt; for (const P of P_) P.tA += dt; }
  }

  // ----- dessin -----
  function posP(P) { return proj(P.x || 0, D.rang, 0); }
  function main(P) { const p = posP(P); return { x: p.x + p.k * .13, y: p.y - p.k * 1.02 }; }
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1;
    const boucle = (n, duree, dec = 0) => Math.floor(((S.t / duree + dec) % 1) * nb(n));
    const nom = (a, dir, f) => `${a}_${dir}_${String(f % nb(a)).padStart(2, '0')}`;
    const dec = P.slot / 4;
    if (S.phase === 'fin') {
      if (S.fin < .8) return nom('joie', 1, boucle('joie', .9, dec));
      return P.anim === 'joie' ? nom('joie', 0, boucle('joie', .9, dec)) : nom(P.slot % 2 ? 'danse1' : 'defaite', 0, boucle(P.slot % 2 ? 'danse1' : 'defaite', 2, dec));
    }
    if (S.phase === 'salle') return nom('attente', 0, boucle('attente', 2.4, dec));
    if (P.anim === 'panique') return nom('panique', 1, boucle('panique', 1, dec));
    if (P.anim === 'joie') return nom('joie', 1, boucle('joie', .9, dec));
    return nom('viser', 0, boucle('viser', 2.2, dec));
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, p = posP(P);
    const c = pl.c[cadre(P, d)]; if (!c) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    // dans la pénombre : les personnages sont un peu assombris (sauf quand la lumière revient)
    const sombre = S.phase === 'fin' ? Math.max(0, 1 - S.fin) : 1;
    if (sombre && 'filter' in g) g.filter = `brightness(${(1 - .42 * sombre).toFixed(2)}) saturate(${(1 - .15 * sombre).toFixed(2)})`;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    if ('filter' in g) g.filter = 'none';
  }
  function couleurLampe(P, a) {
    const c = COULEURS[P.slot]; const r = parseInt(c.slice(1, 3), 16), gg = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    return `rgba(${r},${gg},${b},${a})`;
  }
  // la lumière : le hall éclairé, découpé par les faisceaux
  function lumieres() {
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, W, H);
    const tous = S.phase === 'fin' ? Math.min(1, S.fin / 1.2) : S.phase === 'salle' ? .0 : 0;
    lg.globalCompositeOperation = 'lighter';
    if (tous > 0) { lg.fillStyle = `rgba(255,255,255,${tous})`; lg.fillRect(0, 0, W, H); }
    const lampes = S.phase === 'salle' ? demoLampes() : P_.filter(lumiere).map((P) => ({ X: P.lx, Y: P.ly, R: rayon(P), f: P.bat < .15 ? (.6 + .4 * Math.sin(S.t * 40) * Math.random()) : 1 }));
    for (const L of lampes) {
      const p = ecr(L.X, L.Y), r = L.R * ech;
      const gr = lg.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gr.addColorStop(0, `rgba(255,255,255,${L.f})`); gr.addColorStop(.45, `rgba(255,255,255,${.92 * L.f})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      lg.fillStyle = gr; lg.beginPath(); lg.arc(p.x, p.y, r, 0, TAU); lg.fill();
    }
    lg.globalCompositeOperation = 'source-in';
    lg.drawImage(IMG.eclaire, ox, oy, D.W * ech, D.H * ech);
    lg.globalCompositeOperation = 'source-over';
    g.drawImage(lum, 0, 0, W, H);
    // un halo chaud au cœur de chaque faisceau, comme une vraie lampe
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const L of lampes) {
      const p = ecr(L.X, L.Y), r = L.R * ech * .8;
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gr.addColorStop(0, `rgba(255,236,190,${.22 * L.f})`); gr.addColorStop(1, 'rgba(255,236,190,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    }
    g.restore();
  }
  // en salle d'attente : deux faisceaux balaient lentement le hall
  function demoLampes() {
    return [0, 1].map((i) => ({ X: 1280 + Math.sin(S.t * (.31 + i * .17) + i * 2) * 900, Y: 520 + Math.sin(S.t * (.43 + i * .11) + i) * 260, R: R0 * 1.05, f: .95 }));
  }
  function faisceaux() {
    if (S.phase !== 'jeu') return;
    for (const P of P_) {
      if (!lumiere(P)) continue;
      const m = main(P), p = ecr(P.lx, P.ly), r = rayon(P) * ech * .75;
      const an = Math.atan2(p.y - m.y, p.x - m.x), nx = -Math.sin(an), ny = Math.cos(an);
      const gr = g.createLinearGradient(m.x, m.y, p.x, p.y);
      gr.addColorStop(0, 'rgba(255,244,210,.16)'); gr.addColorStop(1, 'rgba(255,244,210,.03)');
      g.fillStyle = gr; g.beginPath();
      g.moveTo(m.x + nx * 6, m.y + ny * 6); g.lineTo(p.x + nx * r, p.y + ny * r); g.lineTo(p.x - nx * r, p.y - ny * r); g.lineTo(m.x - nx * 6, m.y - ny * 6); g.closePath(); g.fill();
      // le bord du faisceau, à la couleur du joueur
      g.strokeStyle = couleurLampe(P, .55); g.lineWidth = Math.max(2, 3 * ech);
      g.beginPath(); g.arc(p.x, p.y, rayon(P) * ech * .97, 0, TAU); g.stroke();
    }
  }
  function lampesTenues() {
    for (const P of P_) {
      const m = main(P), on = S.phase === 'jeu' ? lumiere(P) : S.phase === 'salle';
      const k = posP(P).k;
      g.fillStyle = '#2a2a34'; g.beginPath(); g.roundRect(m.x - k * .035, m.y - k * .02, k * .07, k * .14, k * .02); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.fillRect(m.x - k * .035, m.y + k * .05, k * .07, k * .03);
      if (on) {
        const gr = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, k * .16);
        gr.addColorStop(0, 'rgba(255,250,220,.95)'); gr.addColorStop(1, 'rgba(255,250,220,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(m.x, m.y, k * .16, 0, TAU); g.fill();
      }
    }
  }
  function dessinerF(f) {
    const im = IMG.sprites[f.sorte]; if (!im) return;
    const s = SORTES[f.sorte], T = IMG.meta.taille, nf = IMG.meta.images;
    const prof = .78 + .4 * (f.Y - ZONE.y0) / (ZONE.y1 - ZONE.y0);
    let tl = TAILLE * s.taille * prof * ech, X = f.X, Y = f.Y + Math.sin(f.t * 2.2 + f.ph) * 14;
    let a = Math.min(1, f.t / .8);
    if (f.sortie) a *= Math.max(0, 1 - f.sortie);
    if (f.capt) {          // aspiré par la lampe : il tourbillonne en rétrécissant
      const u = Math.min(1, f.capt.t / .75), m = main(f.capt.P), cible = { X: (m.x - ox) / ech, Y: (m.y - oy) / ech };
      const sp = (1 - u) * 90;
      X = f.capt.X0 + (cible.X - f.capt.X0) * u * u + Math.cos(u * 14) * sp; Y = f.capt.Y0 + (cible.Y - f.capt.Y0) * u * u + Math.sin(u * 14) * sp;
      tl *= 1 - u * .9; a *= 1;
    }
    let vis = S.phase === 'fin' ? 1 : f.capt ? 1 : f.vis;
    if (f.bouh > 0) { vis = 1; tl *= 1 + .35 * Math.sin(Math.min(1, (1.2 - f.bouh) * 4) * Math.PI / 2); }
    const p = ecr(X, Y), fr = Math.floor((f.t * 8 + f.ph) % nf);
    // dans la lumière : le fantôme ; dans le noir : à peine une lueur et les yeux
    if (vis > .01) {
      g.globalAlpha = a * Math.min(1, vis * 1.15);
      g.drawImage(im, fr * T, 0, T, T, p.x - tl / 2, p.y - tl / 2, tl, tl);
    }
    const noir = a * (1 - vis);
    if (noir > .02 && !f.capt) {
      g.globalAlpha = noir * .06;
      g.drawImage(im, fr * T, 0, T, T, p.x - tl / 2, p.y - tl / 2, tl, tl);
      const yeux = f.sorte === 'grand' ? '#ff2a3a' : f.sorte === 'or' ? '#ffd36a' : '#bfe8ff';
      const cl = .75 + .25 * Math.sin(f.t * 3 + f.ph);
      g.globalAlpha = noir * cl * (f.sorte === 'grand' ? 1 : .7);
      for (const sx of [-.065, .065]) {
        const ex = p.x + sx * tl, ey = p.y + (.475 - .5) * tl, r = tl * .045;
        const gr = g.createRadialGradient(ex, ey, 0, ex, ey, r * 3);
        gr.addColorStop(0, yeux); gr.addColorStop(.35, yeux); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(ex, ey, r * 3, 0, TAU); g.fill();
      }
    }
    g.globalAlpha = 1;
    // la jauge de capture : un anneau qui se remplit à la couleur de celui qui éclaire
    if (!f.capt && !f.sortie && f.sorte !== 'grand') {
      let best = null; for (const [P, t] of f.prog) if (t > .05 && P_.includes(P) && (!best || t > f.prog.get(best))) best = P;
      if (best) {
        const u = Math.min(1, f.prog.get(best) / s.temps);
        g.strokeStyle = COULEURS[best.slot]; g.lineWidth = Math.max(3, tl * .04); g.lineCap = 'round';
        g.beginPath(); g.arc(p.x, p.y, tl * .52, -Math.PI / 2, -Math.PI / 2 + TAU * u); g.stroke();
      }
    }
  }
  function hud() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(IMG.erreur || 'Préparation du manoir…', W / 2, H / 2); return;
    }
    if (S.phase === 'jeu') {
      // le temps
      const t = Math.ceil(S.reste), txt = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      g.font = `${u * 4.4}px 'Lilita One', sans-serif`;
      const tw = g.measureText(txt).width + u * 4;
      g.fillStyle = '#0a0c1cd0'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.6, tw, u * 6.4, u * 3.2); g.fill();
      g.fillStyle = S.reste <= 10 ? '#ff5a5a' : '#fff4c8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.9);
    }
    // les scores et les batteries, en bas de l'écran sous chaque joueur
    if (S.phase !== 'salle') for (const P of P_) {
      const p = posP(P), y = Math.min(H - u * 3.6, p.y + u * 1.4);
      const txt = `${P.nom} · ${P.pts}`;
      g.font = `800 ${u * 2.1}px Nunito, sans-serif`;
      const tw = Math.max(g.measureText(txt).width + u * 2.4, u * 14);
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, y - u * 1.6, tw, u * 3.2, u * 1.2); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, y);
      if (S.phase === 'jeu') {
        const bw = tw * .8, by = y - u * 2.6;
        g.fillStyle = '#0a0c1cc0'; g.beginPath(); g.roundRect(p.x - bw / 2, by - u * .45, bw, u * .9, u * .45); g.fill();
        g.fillStyle = P.eteinte > 0 ? '#ff3a5a' : P.bat < .2 ? '#ff8a1a' : '#7dffb0';
        g.beginPath(); g.roundRect(p.x - bw / 2, by - u * .45, bw * (P.eteinte > 0 ? 1 : P.bat), u * .9, u * .45); g.fill();
        if (P.bat < .2 && P.eteinte <= 0 && Math.floor(S.t * 3) % 2) {
          g.font = `${u * 1.9}px 'Lilita One', sans-serif`; g.fillStyle = '#ffb24a';
          g.fillText(P.j && P.j.souris ? 'MOLETTE !' : 'SECOUEZ !', p.x, by - u * 2);
        }
        if (P.eteinte > 0) { g.font = `${u * 1.9}px 'Lilita One', sans-serif`; g.fillStyle = '#ff5a6a'; g.fillText('LAMPE ÉTEINTE', p.x, by - u * 2); }
      }
    }
    for (const p of popups) {
      const e = ecr(p.X, p.Y - p.t * 70), k = Math.min(1, p.t * 6);
      g.save(); g.globalAlpha = Math.min(1, (1.3 - p.t) * 3); g.translate(e.x, e.y); g.scale(k, k);
      g.font = `${u * (p.gros ? 7 : 4.2)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .8; g.strokeStyle = '#0a0612'; g.lineJoin = 'round'; g.strokeText(p.txt, 0, 0);
      g.fillStyle = p.c; g.fillText(p.txt, 0, 0); g.restore();
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (1.8 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .42); g.scale(k, k);
      g.font = `${u * 9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#0a0612'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0); g.restore();
    }
  }
  function scene() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    if (S.secousse > 0) g.translate(rnd(-1, 1) * S.secousse * 14, rnd(-1, 1) * S.secousse * 14);
    lumieres();
    if (S.phase === 'salle') demoFantomes();
    fant.forEach(dessinerF);
    faisceaux();
    for (const e of etincelles) { const p = ecr(e.X, e.Y); g.globalAlpha = Math.min(1, e.t * 2); g.fillStyle = e.c; g.beginPath(); g.arc(p.x, p.y, e.s * ech * 1.6, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    [...P_].forEach(dessinerP);
    lampesTenues();
  }
  // en salle d'attente : quelques fantômes flottent, visibles seulement dans les faisceaux
  const DEMO = [{ sorte: 'blanc', X: 700, Y: 520 }, { sorte: 'or', X: 1500, Y: 380 }, { sorte: 'blanc', X: 1900, Y: 640 }, { sorte: 'grand', X: 1100, Y: 700 }]
    .map((f, i) => ({ ...f, X0: f.X, Y0: f.Y, t: 1 + i, ph: i * 1.7, prog: new Map(), vis: 0, sortie: 0, capt: null, bouh: 0 }));
  function demoFantomes() {
    if (fant.length) return;
    const L = demoLampes();
    for (const f of DEMO) {
      f.t = S.t + f.ph; f.X = f.X0 + Math.sin(S.t * .4 + f.ph) * 160; f.Y = f.Y0 + Math.cos(S.t * .3 + f.ph) * 60;
      const v = Math.max(...L.map((l) => { const d = Math.hypot(f.X - l.X, f.Y - l.Y) / l.R; return d < .5 ? 1 : d < 1 ? (1 - d) / .5 : 0; }));
      f.vis = v; dessinerF(f);
    }
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); }
    scene();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    hud();
  }
  function vitrine() { P_ = joueurs.slice(0, 4).map((j) => nouveauP(j)); placer(); }

  // ----- boutons télé -----
  $('#fa-go').onclick = demarrer;
  document.querySelectorAll('#fa-salle [data-duree]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#fa-salle [data-duree]').forEach((x) => x.classList.toggle('on', x === b));
    S.duree = +b.dataset.duree; majSalle();
  });

  return {
    id: 'fantomes',
    debug: { S, IMG, get P() { return P_; }, fant, viser, recharger, apparition, terminer },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.texte = null; fant.length = 0;
      charger();
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      vitrine();
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none';
      joueurs.length = 0; P_ = []; fant.length = 0; S.phase = 'salle';
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (d.t !== 'fa' || !P) return;
      if (d.x != null) viser(P, d.x, d.y);
      if (d.dyn) recharger(P, d.dyn);
    },
  };
}
