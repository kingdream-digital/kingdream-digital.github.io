// SOLDES MONSTRES : un supermarché vu de haut (rendu dans Blender). Chacun pousse son chariot avec le
// joystick du téléphone et a une liste de courses de 4 produits. Les produits en promo apparaissent un peu
// partout dans les rayons : on passe dessus pour les attraper. Un produit de sa liste rapporte 3 points,
// un achat « coup de cœur » 1 point, le paquet doré 5 points ; liste complète : +5 et une nouvelle liste.
// FONCER donne un coup d'accélérateur : un chariot lancé qui en percute un autre lui fait tomber son
// dernier produit (et les points qui vont avec), que tout le monde peut ramasser. Quand le temps est
// écoulé, le magasin ferme : le plus gros total gagne.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe } from './perso.js?v=13';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const dirDe = (a) => [-Math.sin(a), Math.cos(a)];          // angle 0 : vers le fond
const angleDe = (dx, dy) => Math.atan2(-dx, dy);

const PERSO = { jeu: 'soldes' };
const PRODUITS = {
  baguette: 'Baguette', lait: 'Lait', fromage: 'Fromage', papier: 'Papier toilette',
  ananas: 'Ananas', cereales: 'Céréales', pizza: 'Pizza', jus: "Jus d'orange",
};
const IDS = Object.keys(PRODUITS);
const VMAX = 3.4, ACC = 5, R = .48, RAMASSE = .5;
const DASH = 7.5, T_DASH = .35, RECHARGE = 2.2, CHOC = 3.2, T_SONNE = 1.1;
const AVANT = .3, ARRIERE = .3;             // le chariot devant, le joueur derrière, autour du centre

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
  bip: () => { sonOsc(1760, 1760, .08, .09, 'square'); },                          // la caisse qui bipe
  liste: () => { [784, 988, 1175].forEach((f, i) => sonOsc(f, f, .12, .16, 'triangle', i * .07)); },
  complet: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => sonOsc(f, f, .14, .26, 'triangle', i * .08)); },
  dore: () => { [1047, 1319, 1568, 2093].forEach((f, i) => sonOsc(f, f, .1, .3, 'sine', i * .06)); },
  choc: (v = 1) => { sonBruit(2400, 3, .45 * v, .18); sonBruit(700, 2, .35 * v, .22); sonOsc(420, 180, .12 * v, .25, 'square'); },   // le grillage des chariots
  tombe: () => { sonBruit(1200, 1.5, .2, .12); sonOsc(500, 260, .08, .2, 'triangle'); },
  fonce: () => { sonBruit(500, .7, .2, .3); sonOsc(160, 320, .08, .25, 'sawtooth'); },
  annonce: () => { [659, 523, 587, 392].forEach((f, i) => sonOsc(f, f, .1, .4, 'sine', i * .32)); },      // le « ding-dong » du haut-parleur
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('soldes', SONS, { choc: (v = 1) => ({ vol: borne(v, .3, 1) }), bip: () => ({ vol: .45 }), tic: () => ({ vol: .6 }) });

export function creerSoldes(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#e8e6e0 center/cover no-repeat';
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

  const IMG = { pret: false, erreur: '', obj: {}, obs: [], info: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('soldes/donnees.json?v=1').then((r) => r.json()), fetch('soldes/objets.json?v=1').then((r) => r.json())])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        fond.style.backgroundImage = 'url(soldes/fond.jpg?v=1)';
        const noms = [...IDS, 'cadeau', ...Array.from({ length: 8 }, (_, k) => `chariot_${k}`)];
        return Promise.all([image('soldes/fond.jpg?v=1'),
          ...noms.map((n) => image(`soldes/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; })),
          ...d.obstacles.map((_, i) => image(`soldes/obstacle_${i}.webp?v=1`).then((im) => { IMG.obs[i] = im; }))]);
      }).then(() => { IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images du magasin introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', etape: '', tE: 0, t: 0, duree: 90, reste: 90, produits: [], tPop: 0, texte: null, bulles: [], annonce10: false, tTic: 0 };
  const joueurs = [];
  let P_ = [];
  const confettis = [], eclats = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#so-salle'), aideClavier = $('#so-souris');
  const touches = new Set();
  const DEPARTS = [[-1.2, 1.2], [1.2, 1.2], [-3.4, 1.4], [3.4, 1.4]];

  function nouvelleListe(P) {
    const ids = [...IDS].sort(() => Math.random() - .5).slice(0, 4);
    P.liste = ids.map((id) => ({ id, ok: false }));
  }
  function nouveauP(j, i) {
    const [x, y] = DEPARTS[i % 4];
    const P = { j, slot: j.slot, nom: j.nom, x, y, vx: 0, vy: 0, a: 0, jx: 0, jy: 0, pts: 0, panier: [], liste: [], fr: 0,
      dash: 0, cd: 0, sonne: 0, anim: '', tA: 0, st: { liste: 0, coups: 0, completes: 0, dores: 0 } };
    nouvelleListe(P);
    return P;
  }
  const pDe = (j) => P_.find((P) => P.j === j);

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') vitrine();
    else if (S.phase === 'jeu' && !pDe(j) && P_.length < 4) { const P = nouveauP(j, P_.length); P_.push(P); }
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P && S.phase === 'jeu') { P.parti = true; P.jx = P.jy = 0; if (!P_.some((Q) => !Q.parti)) { terminer(); return; } }
    else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#so-go').disabled = !n;
    $('#so-format').textContent = !n ? 'En attente des joueurs…' : `${n} joueur${n > 1 ? 's' : ''} · ${S.duree === 60 ? '1 min' : S.duree === 90 ? '1 min 30' : '2 min'}`;
  }
  function ecran(j) {
    const P = pDe(j);
    return {
      t: 'ecran', jeu: 'soldes', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      pts: P ? P.pts : 0, reste: Math.ceil(S.reste), liste: P ? P.liste : [], panier: P ? P.panier.length : 0,
      classement: [...P_].sort((a, b) => b.pts - a.pts).map((Q) => ({ nom: Q.nom, slot: Q.slot, pts: Q.pts })),
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'so', ev, ...x }); };

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.slice(0, 4).map(nouveauP);
    S.phase = 'jeu'; S.produits = []; S.bulles = []; S.reste = S.duree; S.annonce10 = false; S.tPop = 0;
    for (let i = 0; i < 4 + P_.length; i++) poser();
    etape('pret');
    S.texte = { txt: 'À VOS CHARIOTS !', c: '#e3262e', t: 0 };
    SONS.annonce();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  // un produit en promo apparaît dans un endroit libre ; de préférence un produit que quelqu'un cherche
  function libre(x, y, r) {
    const s = D.sol;
    if (x < s.x0 + r || x > s.x1 - r || y < s.y0 + .8 || y > s.y1 - r) return false;
    for (const o of D.obstacles) {
      if (o.rect) { const [x0, x1, y0, y1] = o.rect; if (x > x0 - r && x < x1 + r && y > y0 - r && y < y1 + r) return false; }
      else { const [cx, cy, rr] = o.rond; if (Math.hypot(x - cx, y - cy) < rr + r) return false; }
    }
    return true;
  }
  function poser(id, x, y, chute) {
    if (!id) {
      if (Math.random() < .07) id = 'cadeau';
      else {
        const voulus = P_.flatMap((P) => P.liste.filter((l) => !l.ok).map((l) => l.id));
        id = voulus.length && Math.random() < .75 ? pick(voulus) : pick(IDS);
      }
    }
    if (x === undefined) {
      for (let k = 0; k < 60; k++) {
        const px = rnd(D.sol.x0 + .6, D.sol.x1 - .6), py = rnd(D.sol.y0 + 1, D.sol.y1 - .6);
        if (!libre(px, py, .45)) continue;
        if (P_.some((P) => Math.hypot(P.x - px, P.y - py) < 1.6)) continue;
        if (S.produits.some((q) => Math.hypot(q.x - px, q.y - py) < 1.2)) continue;
        x = px; y = py; break;
      }
      if (x === undefined) return;
    }
    S.produits.push({ id, x, y, z: chute ? .9 : 0, vz: chute ? 2 : 0, t: 0, bloque: chute ? .6 : 0 });
  }
  function ramasser(P, q) {
    S.produits.splice(S.produits.indexOf(q), 1);
    const l = P.liste.find((e) => e.id === q.id && !e.ok);
    let gain = 1, txt = '+1', c = '#ffffff';
    if (q.id === 'cadeau') { gain = 5; txt = 'SUPER PROMO +5'; c = '#ffd21a'; P.st.dores++; SONS.dore(); }
    else if (l) { l.ok = true; gain = 3; txt = `${PRODUITS[q.id].toUpperCase()} +3`; c = COULEURS[P.slot]; P.st.liste++; SONS.liste(); }
    else { txt = 'COUP DE CŒUR +1'; SONS.bip(); }
    P.pts += gain; P.panier.push({ id: q.id, gain, liste: !!l });
    S.bulles.push({ x: P.x, y: P.y, txt, c, t: 0 });
    signal(P, 'prend', { liste: !!l, dore: q.id === 'cadeau' });
    if (P.liste.every((e) => e.ok)) {
      P.pts += 5; P.st.completes++;
      S.bulles.push({ x: P.x, y: P.y + .4, txt: 'LISTE COMPLÈTE +5 !', c: '#ffd21a', t: -.4 });
      const p = proj(P.x, P.y, 1);
      for (let i = 0; i < 50; i++) confettis.push({ x: p.x, y: p.y, vx: rnd(-480, 480), vy: rnd(-860, -260), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#e3262e', COULEURS[P.slot]]), t: rnd(1.2, 2), s: rnd(5, 10) });
      setTimeout(() => SONS.complet(), 200);
      nouvelleListe(P); signal(P, 'complet', {});
    }
    majManettes();
  }
  // percuté par un chariot lancé : le dernier produit tombe par terre (avec ses points)
  function perdre(P, par) {
    P.sonne = T_SONNE; P.anim = 'etourdi'; P.tA = 0; P.st.coups++;
    signal(P, 'choc', {});
    const it = P.panier.pop();
    if (!it) { S.bulles.push({ x: P.x, y: P.y, txt: 'BOING !', c: '#fff', t: 0 }); return; }
    P.pts = Math.max(0, P.pts - it.gain);
    if (it.liste) { const l = P.liste.find((e) => e.id === it.id && e.ok); if (l) l.ok = false; }
    const [dx, dy] = par ? [P.x - par.x, P.y - par.y] : [0, -1], m = Math.hypot(dx, dy) || 1;
    let x = P.x + dx / m * 1.1, y = P.y + dy / m * 1.1;
    if (!libre(x, y, .3)) { x = P.x; y = P.y; }
    poser(it.id, x, y, true);
    S.bulles.push({ x: P.x, y: P.y, txt: `-${it.gain}`, c: '#ff6a5a', t: 0 });
    SONS.tombe();
    majManettes();
  }
  function foncer(P) {
    if (S.phase !== 'jeu' || S.etape !== 'jeu' || P.cd > 0 || P.sonne > 0) return;
    let [dx, dy] = dirDe(P.a);
    const m = Math.hypot(P.jx, P.jy);
    if (m > .25) { dx = P.jx / m; dy = P.jy / m; P.a = angleDe(dx, dy); }
    P.vx = dx * DASH; P.vy = dy * DASH; P.dash = T_DASH; P.cd = RECHARGE;
    SONS.fonce(); signal(P, 'fonce', { cd: RECHARGE });
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.pts - a.pts), champion = classe[0];
    P_.forEach((P) => { P.anim = P === champion ? 'joie' : ''; P.tA = 0; P.vx = P.vy = 0; });
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#e3262e', '#39d0ff', COULEURS[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'LE MAGASIN FERME !', c: '#ffd21a', t: 0 };
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.panier.length} produit${P.panier.length > 1 ? 's' : ''} · ${P.st.completes} liste${P.st.completes > 1 ? 's' : ''} complète${P.st.completes > 1 ? 's' : ''}`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Roi des soldes avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- la physique des chariots -----
  function collisions(P) {
    const s = D.sol;
    if (P.x < s.x0 + R) { P.x = s.x0 + R; P.vx = Math.abs(P.vx) * .3; }
    if (P.x > s.x1 - R) { P.x = s.x1 - R; P.vx = -Math.abs(P.vx) * .3; }
    if (P.y < s.y0 + R) { P.y = s.y0 + R; P.vy = Math.abs(P.vy) * .3; }
    if (P.y > s.y1 - R) { P.y = s.y1 - R; P.vy = -Math.abs(P.vy) * .3; }
    for (const o of D.obstacles) {
      if (o.rect) {
        const [x0, x1, y0, y1] = o.rect;
        const cx = borne(P.x, x0, x1), cy = borne(P.y, y0, y1), dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy);
        if (d < R) {
          const nx = d ? dx / d : 0, ny = d ? dy / d : (P.y < (y0 + y1) / 2 ? -1 : 1);
          P.x = cx + nx * R; P.y = cy + ny * R;
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; if (vn < -3) SONS.choc(.4); }
        }
      } else {
        const [cx, cy, rr] = o.rond, dx = P.x - cx, dy = P.y - cy, d = Math.hypot(dx, dy) || 1;
        if (d < rr + R) {
          const nx = dx / d, ny = dy / d; P.x = cx + nx * (rr + R); P.y = cy + ny * (rr + R);
          const vn = P.vx * nx + P.vy * ny; if (vn < 0) { P.vx -= 1.3 * vn * nx; P.vy -= 1.3 * vn * ny; }
        }
      }
    }
  }
  function physique(dt) {
    for (const P of P_) {
      P.cd = Math.max(0, P.cd - dt); P.dash = Math.max(0, P.dash - dt); P.sonne = Math.max(0, P.sonne - dt);
      if (P.anim === 'etourdi' && P.sonne <= 0) P.anim = '';
      const libre_ = S.etape === 'jeu' && P.sonne <= 0 && !P.parti;
      const m = Math.hypot(P.jx, P.jy), jx = m > 1 ? P.jx / m : P.jx, jy = m > 1 ? P.jy / m : P.jy;
      if (P.dash <= 0) {
        const tx = libre_ ? jx * VMAX : 0, ty = libre_ ? jy * VMAX : 0;
        const k = 1 - Math.exp(-(libre_ && m > .1 ? ACC : 3.2) * dt);
        P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
      }
      P.x += P.vx * dt; P.y += P.vy * dt;
      const v = Math.hypot(P.vx, P.vy);
      if (v > .25 && P.sonne <= 0) {
        // le chariot tourne doucement vers où l'on va
        const cible = angleDe(P.vx, P.vy);
        let da = ((cible - P.a + Math.PI) % TAU + TAU) % TAU - Math.PI;
        P.a += da * (1 - Math.exp(-9 * dt));
      }
      P.fr += dt * v * 3.2;
      collisions(P);
    }
    // les chariots entre eux
    for (let i = 0; i < P_.length; i++) for (let k = i + 1; k < P_.length; k++) {
      const A = P_[i], B = P_[k];
      const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
      if (d >= 2 * R || !d) continue;
      const nx = dx / d, ny = dy / d, pousse = (2 * R - d) / 2;
      A.x -= nx * pousse; A.y -= ny * pousse; B.x += nx * pousse; B.y += ny * pousse;
      const va = A.vx * nx + A.vy * ny, vb = B.vx * nx + B.vy * ny, rel = va - vb;
      if (rel <= 0) continue;
      A.vx -= rel * nx; A.vy -= rel * ny; B.vx += rel * nx; B.vy += rel * ny;
      A.vx -= nx * .8; A.vy -= ny * .8; B.vx += nx * .8; B.vy += ny * .8;
      SONS.choc(Math.min(1, rel / 6));
      if (rel > CHOC && S.etape === 'jeu') {
        // celui qui fonçait le plus fait tomber un produit à l'autre
        const ca = va > -vb ? A : B, vi = ca === A ? B : A;
        if (vi.sonne <= 0) { perdre(vi, ca); ca.st.coups++; }
        etincelles((A.x + B.x) / 2, (A.y + B.y) / 2);
      }
    }
  }
  function etincelles(x, y) {
    for (let i = 0; i < 14; i++) { const a = rnd(0, TAU), v = rnd(1, 3); eclats.push({ x, y, z: .6, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rnd(1, 3), t: rnd(.3, .6) }); }
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    const souris = P_.find((P) => P.j && P.j.souris);
    if (souris) {
      souris.jx = (touches.has('ArrowRight') ? 1 : 0) - (touches.has('ArrowLeft') ? 1 : 0);
      souris.jy = (touches.has('ArrowUp') ? 1 : 0) - (touches.has('ArrowDown') ? 1 : 0);
    }
    if (S.etape === 'pret' && S.tE > 2.2) { etape('jeu'); S.texte = { txt: 'GO !', c: '#ffd21a', t: 0 }; SON.boum && SON.boum(); }
    if (S.etape === 'jeu') {
      S.reste -= dt;
      if (S.reste < 10 && !S.annonce10) { S.annonce10 = true; SONS.annonce(); S.texte = { txt: 'FERMETURE DANS 10 s !', c: '#ff6a4a', t: 0, petit: true }; }
      if (S.reste < 5) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (S.reste <= 0) { S.reste = 0; terminer(); return; }
      S.tPop -= dt;
      const cible = 4 + P_.length;
      if (S.tPop <= 0 && S.produits.length < cible) { S.tPop = rnd(.5, 1.2); poser(); }
    }
    physique(dt);
    // on attrape les produits en passant dessus avec le chariot
    for (const q of [...S.produits]) {
      q.t += dt;
      if (q.vz || q.z > 0) { q.z += q.vz * dt; q.vz -= 9 * dt; if (q.z <= 0) { q.z = 0; q.vz = 0; } }
      if (q.bloque > 0) { q.bloque -= dt; continue; }
      if (S.etape !== 'jeu') continue;
      for (const P of P_) {
        if (P.sonne > 0 || P.parti) continue;
        const [dx, dy] = dirDe(P.a), cx = P.x + dx * AVANT, cy = P.y + dy * AVANT;
        if (Math.hypot(q.x - cx, q.y - cy) < RAMASSE) { ramasser(P, q); break; }
      }
    }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 1; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const P of P_) P.tA += dt;
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 1.8);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 2) S.texte = null; }
  }

  // ----- dessin -----
  function objet(nom, x, y, z, k = 1, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha;
    g.drawImage(im, p.x - inf.ax * s, p.y - inf.ay * s, im.width * s, im.height * s);
    g.globalAlpha = 1;
  }
  const dirK = (a) => ((Math.round((a - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1, a = (n) => (d.nb[n] ? n : null);
    const v = Math.hypot(P.vx, P.vy);
    let anim = 'attente', fr = (S.t / 2 + P.slot / 4) % 1 * nb('attente');
    if (P.anim === 'etourdi' && a('etourdi')) { anim = 'etourdi'; fr = (P.tA / .8) % 1 * nb('etourdi'); }
    else if (P.anim === 'joie' && a('joie')) { anim = 'joie'; fr = (S.t / .9) % 1 * nb('joie'); }
    else if (v > .3 && a('porter')) { anim = 'porter'; fr = P.fr % nb('porter'); }
    const dirs = d.dirs[anim] || 1, k = dirs >= 8 ? dirK(P.a) : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const [dx, dy] = dirDe(P.a);
    // l'ombre et l'anneau de couleur sous le joueur et son chariot
    const o = proj(P.x, P.y, 0);
    g.save(); g.globalAlpha = P.parti ? .3 : .85; g.strokeStyle = COULEURS[P.slot]; g.lineWidth = Math.max(2, o.k * .03);
    g.beginPath(); g.ellipse(o.x, o.y, o.k * R * 1.15, o.k * R * 1.15 * S35, 0, 0, TAU); g.stroke(); g.restore();
    const chariot = () => {
      objet(`chariot_${dirK(P.a)}`, P.x + dx * AVANT, P.y + dy * AVANT, 0, 1, P.parti ? .4 : 1);
      // ce qu'il y a dans le chariot : les derniers produits, empilés
      const n = Math.min(6, P.panier.length);
      for (let i = 0; i < n; i++) {
        const it = P.panier[P.panier.length - n + i];
        objet(it.id, P.x + dx * AVANT + (i % 3 - 1) * .1, P.y + dy * AVANT + ((i / 3) | 0) * .06, .5 + ((i / 3) | 0) * .1, .62);
      }
    };
    const perso = () => {
      const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
      const d = pl.meta, p = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 0);
      const c = pl.c[cadre(P, d)]; if (!c) return;
      const [sx, sy, sw, sh, ddx, ddy, pg] = c;
      const s = D.ppu * ech * d.f / d.px_par_unite;
      g.globalAlpha = P.parti ? .35 : 1;
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (ddx - d.ax) * s, p.y + (ddy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
      g.globalAlpha = 1;
    };
    // celui des deux qui est le plus au fond est dessiné d'abord
    if (dy > 0) { chariot(); perso(); } else { perso(); chariot(); }
    if (P.sonne > 0) {
      const t = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 1.35);
      for (let i = 0; i < 3; i++) {
        const a = S.t * 6 + i * TAU / 3;
        g.fillStyle = '#ffd21a'; g.beginPath(); g.arc(t.x + Math.cos(a) * t.k * .2, t.y + Math.sin(a) * t.k * .06, t.k * .03, 0, TAU); g.fill();
      }
    }
  }
  function dessinerProduit(q) {
    const p = proj(q.x, q.y, 0), bob = q.z > 0 ? q.z : .06 + Math.sin(S.t * 3 + q.x) * .04;
    // un rond de promo au sol, qui pulse
    const pul = 1 + Math.sin(S.t * 5 + q.y) * .08, dore = q.id === 'cadeau';
    g.save();
    g.fillStyle = dore ? 'rgba(255,210,26,.35)' : 'rgba(227,38,46,.22)';
    g.strokeStyle = dore ? '#ffd21a' : '#e3262e'; g.lineWidth = Math.max(2, p.k * .02);
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .42 * pul, p.k * .42 * pul * S35, 0, 0, TAU); g.fill(); g.stroke();
    g.restore();
    if (dore) {
      const gr = g.createRadialGradient(p.x, p.y - p.k * .2, 0, p.x, p.y - p.k * .2, p.k * .6);
      gr.addColorStop(0, 'rgba(255,240,160,.6)'); gr.addColorStop(1, 'rgba(255,240,160,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y - p.k * .2, p.k * .6, 0, TAU); g.fill();
    }
    objet(q.id, q.x, q.y, bob, 1.75, q.t < .25 ? q.t * 4 : 1);
    // une flèche de couleur au-dessus quand il est sur la liste de quelqu'un
    const qui = P_.filter((P) => P.liste.some((l) => l.id === q.id && !l.ok));
    qui.forEach((P, i) => {
      const t = proj(q.x + (i - (qui.length - 1) / 2) * .2, q.y, .85 + Math.sin(S.t * 4) * .04), r = t.k * .075;
      g.fillStyle = COULEURS[P.slot]; g.strokeStyle = '#fff'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(t.x - r, t.y - r); g.lineTo(t.x + r, t.y - r); g.lineTo(t.x, t.y + r * .6); g.closePath(); g.fill(); g.stroke();
    });
  }
  function dessinerObstacle(i) {
    const o = D.obstacles[i], im = IMG.obs[i]; if (!im) return;
    const [x0, y0, x1, y1] = o.img;
    g.drawImage(im, ox + x0 * ech, oy + y0 * ech, (x1 - x0) * ech, (y1 - y0) * ech);
  }
  function etiquettes() {
    for (const P of P_) {
      const [dx, dy] = dirDe(P.a), p = proj(P.x - dx * ARRIERE, P.y - dy * ARRIERE, 1.45);
      const fs = Math.max(12, Math.min(24, p.k * .17));
      const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts}`;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * 1.4, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y - fs * .67);
      g.globalAlpha = 1;
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      if (b.t < 0) continue;
      const p = proj(b.x, b.y, 1.7), u = p.k * .15, a = Math.min(1, (1.8 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 1.9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .55; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  // en haut : le temps qui reste et la liste de chacun
  function bandeau() {
    if (S.phase !== 'jeu') return;
    const u = H / 100;
    const m = Math.floor(Math.ceil(S.reste) / 60), s = Math.ceil(S.reste) % 60, txt = `${m}:${String(s).padStart(2, '0')}`;
    g.font = `${u * 4.4}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 5;
    g.fillStyle = S.reste < 10 ? 'rgba(200,30,30,.88)' : 'rgba(30,20,40,.78)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.5, tw, u * 6.6, u * 3.3); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.9);
    const n = P_.length, larg = u * 31, esp = u * 1.4;
    P_.forEach((P, i) => {
      const gauche = i < Math.ceil(n / 2), rang = gauche ? i : i - Math.ceil(n / 2);
      const x = gauche ? W / 2 - tw / 2 - esp - (rang + 1) * (larg + esp) + esp : W / 2 + tw / 2 + esp + rang * (larg + esp), y = u * 1.5, h = u * 6.6;
      g.globalAlpha = P.parti ? .45 : 1;
      g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.roundRect(x, y, larg, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * 9.5, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${u * 1.7}px Nunito, sans-serif`; g.textAlign = 'center'; g.fillText(P.nom.slice(0, 9), x + u * 4.75, y + u * 2.1);
      g.font = `${u * 2.8}px 'Lilita One', sans-serif`; g.fillText(P.pts, x + u * 4.75, y + u * 4.7);
      P.liste.forEach((l, k) => {
        const im = IMG.obj[l.id], inf = IMG.info && IMG.info[l.id]; if (!im) return;
        const cx = x + u * 13 + k * u * 5.1, cy = y + h / 2, sz = u * 4.6, sc = sz / Math.max(im.width, im.height);
        g.globalAlpha = (P.parti ? .45 : 1) * (l.ok ? .3 : 1);
        g.drawImage(im, cx - im.width * sc / 2, cy - im.height * sc / 2, im.width * sc, im.height * sc);
        g.globalAlpha = P.parti ? .45 : 1;
        if (l.ok) { g.strokeStyle = '#2fb84a'; g.lineWidth = u * .6; g.lineCap = 'round'; g.beginPath(); g.moveTo(cx - u * 1.3, cy); g.lineTo(cx - u * .3, cy + u * 1.1); g.lineTo(cx + u * 1.5, cy - u * 1.2); g.stroke(); }
      });
      g.globalAlpha = 1;
    });
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#333'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'Ouverture du magasin…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (2 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .45); g.scale(k, k);
      g.font = `${u * (t.petit ? 7 : 10)}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0); g.restore();
    }
  }
  function effets(dt) {
    for (const e of eclats) { e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.vz -= 9 * dt; e.t -= dt; }
    for (let i = eclats.length - 1; i >= 0; i--) if (eclats[i].t <= 0 || eclats[i].z < 0) eclats.splice(i, 1);
    for (const e of eclats) { const p = proj(e.x, e.y, e.z); g.fillStyle = '#fff4b0'; g.beginPath(); g.arc(p.x, p.y, p.k * .02, 0, TAU); g.fill(); }
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    // tout est trié du fond vers l'avant : les rayons cachent ce qui passe derrière eux
    const L = [];
    D.obstacles.forEach((o, i) => L.push({ y: o.rect ? o.rect[2] : o.rond[1] - o.rond[2], f: () => dessinerObstacle(i) }));
    for (const q of S.produits) L.push({ y: q.y, f: () => dessinerProduit(q) });
    for (const P of P_) L.push({ y: P.y, f: () => dessinerP(P) });
    L.sort((a, b) => b.y - a.y).forEach((o) => o.f());
    etiquettes();
    bulles();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; animer(dt); if (IMG.pret) physique(dt); }
    scene();
    bandeau();
    titres();
    effets(dt);
  }
  function vitrine() {
    P_ = joueurs.slice(0, 4).map(nouveauP);
    P_.forEach((P, i) => { P.a = Math.PI + (i - 1.5) * .3; });
    S.produits = [];
    if (D) { const pos = [[-1, 5.6, 'pizza'], [1.4, 5.8, 'ananas'], [-3.6, 6.2, 'lait'], [3.8, 6.4, 'cadeau'], [0, 10.4, 'baguette']]; pos.forEach(([x, y, id]) => S.produits.push({ id, x, y, z: 0, vz: 0, t: 1, bloque: 0 })); }
  }

  // ----- boutons télé, clavier -----
  $('#so-go').onclick = demarrer;
  document.querySelectorAll('#so-salle [data-duree]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#so-salle [data-duree]').forEach((x) => x.classList.toggle('on', x === b));
    S.duree = +b.dataset.duree; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    touches.add(e.code);
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (P && e.code === 'Space' && !e.repeat) foncer(P);
  });
  addEventListener('keyup', (e) => touches.delete(e.code));

  return {
    id: 'soldes',
    debug: { S, IMG, proj, get P() { return P_; }, foncer, poser },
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
      joueurs.length = 0; confettis.length = 0; eclats.length = 0; P_ = []; S.phase = 'salle'; S.produits = [];
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (!P) return;
      if (d.t === 'joy') { P.jx = borne(+d.x || 0, -1, 1); P.jy = borne(+d.y || 0, -1, 1); }
      else if (d.t === 'fonce') foncer(P);
    },
  };
}
