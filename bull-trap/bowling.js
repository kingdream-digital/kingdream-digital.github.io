// BOWLING FOU : chacun son tour, on lance la boule depuis son téléphone (glisser du doigt, ou
// balancer le bras). Le score suit les vraies règles du bowling. À partir de la 2e manche,
// chaque manche peut être « folle » : boule géante, quilles qui dansent, piste savonneuse,
// canard sur la piste, mini boule, bumpers…
// La salle, les quilles, les boules et le râteau sont rendus dans Blender (scene_bowling.py) et vus
// par deux caméras : « elan » derrière le joueur (son personnage, de dos, fait le vrai geste du
// lancer), puis « quilles » quand la boule arrive. Le jeu ne fait que poser les images en perspective.
import { $, COULEURS, rnd, pick, SON, audio, majSon } from './commun.js?v=12';
import { medaillon } from './mascotte.js?v=13';
import { plancheDe, metaAnim } from './perso.js?v=14';

const TAU = Math.PI * 2, V = '?v=1';
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Dimensions en mètres (piste réglementaire), les mêmes que dans Blender
const LARG = .533, TETE = 18.29, FOND = 19.4, RB = .109, RP = .062, HQ = .381;
const MB = 7, MP = 1.55;
const Z0 = -.15;                 // la boule touche la piste juste avant la ligne de faute
const Y_LANCEUR = -.75;          // où se tient le joueur
const T_LANCER = .85;            // durée du geste de lancer (secondes)
let T_LACHER = .6;               // le moment où la boule quitte la main (précisé par les calques)
const PERSO = { jeu: 'bowling', ppu: 120, echelle: 1 };

export const MODS = [
  { id: 'normal', nom: 'Manche normale', txt: '' },
  { id: 'geante', nom: 'Boule géante', txt: 'La boule est énorme !', rb: .2 },
  { id: 'danse', nom: 'Les quilles dansent', txt: 'Les quilles bougent de gauche à droite', danse: true },
  { id: 'savon', nom: 'Piste savonneuse', txt: 'Ça glisse : l\'effet est trois fois plus fort', hook: 3 },
  { id: 'canard', nom: 'Canard sur la piste', txt: 'Un canard en plastique se promène sur la piste', canard: true },
  { id: 'mini', nom: 'Mini boule', txt: 'Une toute petite boule… visez bien', rb: .07 },
  { id: 'bumpers', nom: 'Bumpers', txt: 'Pas de rigole : la boule rebondit sur les bords', bumpers: true },
];

// ----- score officiel (N manches, la dernière avec ses lancers bonus) -----
export function totaux(fr, N) {
  const rolls = fr.flat(), res = [];
  let i = 0, tot = 0;
  for (let f = 0; f < N; f++) {
    const c = fr[f]; if (!c || !c.length) break;
    if (f < N - 1) {
      if (c[0] === 10) { if (rolls.length < i + 3) break; tot += 10 + rolls[i + 1] + rolls[i + 2]; i += 1; }
      else if (c.length < 2) break;
      else if (c[0] + c[1] === 10) { if (rolls.length < i + 3) break; tot += 10 + rolls[i + 2]; i += 2; }
      else { tot += c[0] + c[1]; i += 2; }
    } else {
      if (!(c.length === 3 || (c.length === 2 && c[0] < 10 && c[0] + c[1] < 10))) break;
      tot += c.reduce((a, b) => a + b, 0);
    }
    res.push(tot);
  }
  return res;
}
export function marques(c, der) {
  if (!der && c[0] === 10) return ['', 'X'];
  const m = [];
  for (let k = 0; k < c.length; k++) {
    const v = c[k], frais = k === 0 || (der && (m[k - 1] === 'X' || m[k - 1] === '/'));
    if (frais) m.push(v === 10 ? 'X' : v === 0 ? '-' : String(v));
    else m.push(c[k - 1] + v === 10 ? '/' : v === 0 ? '-' : String(v));
  }
  return m;
}
const cadreFini = (c, der) => der ? (c.length === 3 || (c.length === 2 && c[0] < 10 && c[0] + c[1] < 10)) : (c[0] === 10 || c.length === 2);

export function creerBowling(hote) {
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
    g.imageSmoothingQuality = 'high';
  }
  addEventListener('resize', taille); taille();

  // ----- les images de Blender (bowling/) -----
  let D = null, chargement = null;
  const IMG = { q: {}, b: {} };
  function charger() {
    if (chargement) return chargement;
    const img = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
    chargement = fetch(`bowling/donnees.json${V}`).then((r) => r.json()).then((d) => {
      const L = [img(`bowling/fond_elan.jpg${V}`).then((i) => { IMG.elan = i; }), img(`bowling/fond_quilles.jpg${V}`).then((i) => { IMG.quilles = i; }),
        img(`bowling/quille_debout.webp${V}`).then((i) => { IMG.qd = i; }), img(`bowling/rateau.webp${V}`).then((i) => { IMG.rateau = i; })];
      for (let k = 0; k < 8; k++) for (let t = 1; t <= 3; t++) L.push(img(`bowling/quille_${k}_${t}.webp${V}`).then((i) => { IMG.q[k + '_' + t] = i; }));
      for (let c = 0; c < 4; c++) for (let i = 0; i < 8; i++) L.push(img(`bowling/boule_${c}_${i}.webp${V}`).then((im) => { IMG.b[c + '_' + i] = im; }));
      return Promise.all(L).then(() => { D = d; });
    }).catch((e) => { console.warn('bowling', e); chargement = null; });
    return chargement;
  }
  // le lanceur (calques de la bibliothèque de gestes, vu de dos)
  let MAIN = .19;
  metaAnim(PERSO.jeu).then((m) => {
    const n = `lancer_boule_0_${String(m.lacher || 14).padStart(2, '0')}`;
    if (m.main && m.main[n]) MAIN = (m.main[n][0] - m.ax) / (m.px_par_unite / m.f);
    if (m.lacher && m.nb.lancer_boule) T_LACHER = m.lacher / m.nb.lancer_boule * T_LANCER;
  }).catch(() => {});

  const S = {
    phase: 'salle', N: 5, folles: true, mods: [], ordre: [], iJ: 0, f: 0, courant: null, etape: '',
    boule: null, quilles: [], t: 0, tRoule: 0, tEtape: 0, message: '', sous: '',
    texte: null, canard: null, avant: 10, dernierResultat: '', vue: 'elan', flash: 0,
    place: 0, lanceur: { x: -MAIN, anim: 'attente', t: 0 }, suite: null,
  };
  const joueurs = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, minuteur = 0;
  const salle = $('#bo-salle'), boutonsSouris = $('#bo-souris');

  // ----- quilles -----
  function rack() {
    const q = [];
    for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) {
      const x = (k - r / 2) * .305, z = TETE + r * .264;
      q.push({ x0: x, x, z, vx: 0, vz: 0, debout: true, tombe: 0, dir: 0, out: false, aie: 0, app: 1 });
    }
    return q;
  }
  S.quilles = rack();
  const debout = () => S.quilles.filter((q) => q.debout && !q.out).length;
  const mod = () => (S.phase === 'jeu' && S.mods[S.f]) || MODS[0];
  const placeX = () => S.place * (LARG - ((mod().rb || RB) + .02));

  // ----- joueurs -----
  function ajout(j) {
    if (joueurs.includes(j)) return;
    j.bo = { fr: [], strikes: 0, spares: 0 };
    joueurs.push(j);
    if (S.phase === 'jeu') { S.ordre.push(j); }
    majSalle(); majManettes();
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const k = S.ordre.indexOf(j);
    if (k >= 0) {
      S.ordre.splice(k, 1);
      if (S.phase === 'jeu') {
        if (!S.ordre.length) return terminer();
        if (k < S.iJ) S.iJ--;
        else if (k === S.iJ && S.courant === j) { S.iJ--; S.courant = null; planifier(suivant, 600); }
      }
    }
    majSalle(); majManettes();
  }
  function planifier(f, ms) { clearTimeout(minuteur); minuteur = setTimeout(() => actif && f(), ms); }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    $('#bo-go').disabled = !joueurs.length;
    majSouris();
  }
  function majSouris() {
    const s = S.courant && S.courant.souris && S.phase === 'jeu' && S.etape === 'placer';
    boutonsSouris.style.display = s ? 'flex' : 'none';
  }
  function cadreCourant(j) { const fr = j.bo.fr; return fr[S.f] || []; }
  function ecran(j) {
    let etape = S.phase;
    if (S.phase === 'jeu') etape = j === S.courant ? (S.etape === 'placer' ? 'placer' : S.etape === 'elan' || S.etape === 'roule' ? 'roule' : 'regarde') : 'regarde';
    const tot = j.bo ? totaux(j.bo.fr, S.N) : [];
    const m = mod();
    return {
      t: 'ecran', jeu: 'bowling', phase: S.phase, etape, courant: S.courant ? S.courant.nom : '', couleurCourant: S.courant ? COULEURS[S.courant.slot] : '',
      manche: S.f + 1, N: S.N, lancer: S.courant ? cadreCourant(S.courant).length + 1 : 1,
      score: tot.length ? tot[tot.length - 1] : 0, debout: S.quilles.map((q) => q.debout && !q.out ? 1 : 0),
      mod: m.id !== 'normal' ? m.nom : '', modTxt: m.txt, resultat: S.dernierResultat, nb: joueurs.length,
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSouris(); }
  function changerVue(v) { if (S.vue !== v) { S.vue = v; S.flash = 1; } }

  // ----- déroulé -----
  function demarrer() {
    if (!joueurs.length) return;
    audio(); majSon(); hote.cacherFin();
    joueurs.forEach((j) => { j.bo = { fr: [], strikes: 0, spares: 0 }; });
    S.ordre = joueurs.slice().sort((a, b) => a.slot - b.slot);
    S.mods = [MODS[0]];
    for (let f = 1; f < S.N; f++) {
      if (!S.folles) { S.mods.push(MODS[0]); continue; }
      let m; do m = pick(MODS.slice(1)); while (m === S.mods[f - 1]);
      S.mods.push(Math.random() < .2 ? MODS[0] : m);
    }
    S.phase = 'jeu'; S.f = 0; S.iJ = -1;
    majSalle();
    suivant();
  }
  function suivant() {
    S.iJ++;
    if (S.iJ >= S.ordre.length) {
      S.iJ = 0; S.f++;
      if (S.f >= S.N) return terminer();
    }
    S.courant = S.ordre[S.iJ];
    S.quilles = rack(); S.quilles.forEach((q) => { q.app = 0; });
    S.canard = mod().canard ? { x: -.4, z: 10.5, t: 0 } : null;
    S.place = 0;
    const m = mod();
    if (S.iJ === 0 && m.id !== 'normal') { S.texte = { txt: m.nom.toUpperCase(), c: '#ff5fa2', t: 0, petit: true }; SON.bip(330); setTimeout(() => SON.bip(440), 150); }
    nouveauLancer();
  }
  function nouveauLancer() {
    S.etape = 'placer'; S.tEtape = 0; S.boule = null; S.dernierResultat = '';
    changerVue('elan');
    S.lanceur.anim = 'attente'; S.lanceur.t = 0;
    const c = cadreCourant(S.courant), m = mod();
    S.message = `Au tour de ${S.courant.nom}`;
    S.sous = `Manche ${S.f + 1}/${S.N}` + (c.length ? ` · lancer ${c.length + 1}` : '') + (m.id !== 'normal' ? ` · ${m.nom}` : '');
    S.avant = debout();
    SON.bip(660);
    majManettes();
    if (!S.courant.actif && !S.courant.souris) {
      const cible = rnd(-.35, .35);
      planifier(() => { S.place = cible; planifier(() => lancer(S.courant, { x: cible, a: rnd(-.006, .006), v: rnd(.4, .9), s: rnd(-.4, .4) }), 1300); }, 1200);
    }
  }
  function lancer(j, d) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'placer') return;
    clearTimeout(minuteur);
    S.place = borne(+d.x || 0, -1, 1);
    S.lance = d;
    S.etape = 'elan'; S.tEtape = 0;
    S.lanceur.anim = 'lancer'; S.lanceur.t = 0;
    S.message = ''; S.sous = '';
    majManettes();
  }
  function lacherBoule() {
    const d = S.lance, m = mod(), r = m.rb || RB;
    const vz = 5.6 + 4 * borne(+d.v || 0, 0, 1);
    S.boule = {
      r, x: placeX(), z: Z0, vz, vx: vz * Math.tan(borne(+d.a || 0, -.07, .07)),
      s: borne(+d.s || 0, -1, 1), gout: false, fin: false, rot: 0, c: S.courant.slot % 4,
    };
    S.etape = 'roule'; S.tRoule = 0; S.sonFait = false;
    SON.roule(2.6);
  }
  function resoudre() {
    const j = S.courant, c = cadreCourant(j);
    if (!j.bo.fr[S.f]) j.bo.fr[S.f] = c;
    const reste = debout(), tombees = S.avant - reste;
    const der = S.f === S.N - 1;
    const frais = c.length === 0 || (der && (marques(c, true).slice(-1)[0] === 'X' || marques(c, true).slice(-1)[0] === '/'));
    c.push(tombees);
    let res = '';
    if (reste === 0 && frais) { res = 'strike'; j.bo.strikes++; }
    else if (reste === 0) { res = 'spare'; j.bo.spares++; }
    else if (tombees === 0) res = S.boule && S.boule.gout ? 'rigole' : 'zero';
    S.dernierResultat = res;
    if (res === 'strike') {
      S.texte = { txt: 'STRIKE !', c: '#ffd34d', t: 0 }; SON.fanfare(); SON.bravo();
      for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .5, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#e8433a', '#2f7de1', '#f2a900', '#58c25e', '#ff5fa2', '#fff']), t: rnd(2, 3.4), s: rnd(6, 13) });
    } else if (res === 'spare') { S.texte = { txt: 'SPARE !', c: '#58c25e', t: 0 }; SON.ouf(); SON.bravo(); }
    else if (res === 'rigole') { S.texte = { txt: 'RIGOLE…', c: '#9aa4ae', t: 0 }; SON.rigole(); }
    else if (res === 'zero') { S.texte = { txt: 'ZÉRO…', c: '#9aa4ae', t: 0 }; SON.rigole(); }
    S.message = res === 'strike' ? `STRIKE pour ${j.nom} !` : res === 'spare' ? `Spare pour ${j.nom} !` : `${tombees} quille${tombees > 1 ? 's' : ''} pour ${j.nom}`;
    S.sous = '';
    S.etape = 'bilan'; S.tEtape = 0;
    changerVue('quilles');
    majManettes();
    const fini = cadreFini(c, der);
    // après le bilan : le râteau balaie (tout, ou seulement les quilles tombées), puis on revient au joueur
    S.suite = { remettre: fini || reste === 0, fini, humeur: res === 'strike' || res === 'spare' || tombees >= 8 ? 'joie' : tombees <= 2 ? 'defaite' : 'attente' };
    planifier(() => { S.etape = 'balai'; S.tEtape = 0; S.balaye = false; }, res === 'strike' ? 1900 : 1400);
  }
  function apresBalai() {
    const s = S.suite;
    S.etape = 'reaction'; S.tEtape = 0;
    changerVue('elan');
    S.lanceur.anim = s.humeur; S.lanceur.t = 0;
    planifier(() => (s.fini ? suivant() : nouveauLancer()), s.humeur === 'attente' ? 900 : 1700);
  }
  function terminer() {
    S.phase = 'fin'; S.courant = null; S.etape = '';
    clearTimeout(minuteur);
    SON.fanfare();
    const total = (j) => { const t = totaux(j.bo.fr, S.N); return t.length ? t[t.length - 1] : 0; };
    const cl = joueurs.slice().sort((a, b) => total(b) - total(a));
    S.message = cl.length ? `${cl[0].nom} gagne !` : 'Fin de la partie'; S.sous = '';
    majManettes(); majSalle();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      hote.afficherFin(cl.length ? `${cl[0].nom} gagne !` : 'Résultats', cl.map((j) => ({
        j, valeur: total(j), detail: `${j.bo.strikes} strike${j.bo.strikes > 1 ? 's' : ''} · ${j.bo.spares} spare${j.bo.spares > 1 ? 's' : ''}`,
      })), demarrer);
      cl.forEach((j, i) => hote.envoyer(j, { t: 'resultat', rang: i + 1, texte: `${total(j)} points · ${j.bo.strikes} strike${j.bo.strikes > 1 ? 's' : ''}, ${j.bo.spares} spare${j.bo.spares > 1 ? 's' : ''}` }));
    }, 2200);
  }

  // ----- boutons télé -----
  $('#bo-go').onclick = demarrer;
  document.querySelectorAll('#bo-salle [data-m]').forEach((b) => b.onclick = () => {
    S.N = +b.dataset.m;
    document.querySelectorAll('#bo-salle [data-m]').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#bo-folles').onclick = () => { S.folles = !S.folles; $('#bo-folles').classList.toggle('on', S.folles); $('#bo-folles').textContent = S.folles ? 'Manches folles : oui' : 'Manches folles : non'; };
  $('#bo-s-lancer').onclick = () => S.courant && lancer(S.courant, { x: rnd(-.25, .25), a: rnd(-.008, .008), v: rnd(.5, 1), s: rnd(-.5, .5) });

  // ----- physique (vue de dessus : x en travers, z le long de la piste) -----
  function physique(dt) {
    const b = S.boule, m = mod();
    if (S.canard) { S.canard.t += dt; S.canard.x = Math.sin(S.canard.t * 1.1) * .38; }
    for (const q of S.quilles) {
      if (m.danse && q.debout && Math.abs(q.vx) + Math.abs(q.vz) < .01) q.x = q.x0 + Math.sin(S.t * 2.2 + q.z * 3) * .09;
    }
    if (b && !b.fin) {
      if (!b.gout) b.vx += b.s * .38 * (m.hook || 1) * (b.z > 6 ? 1 : .2) * dt;
      b.x += b.vx * dt; b.z += b.vz * dt; b.vz *= 1 - .015 * dt;
      b.rot += b.vz * dt / b.r;
      if (!b.gout) {
        if (m.bumpers) { if (Math.abs(b.x) > LARG - b.r) { b.x = Math.sign(b.x) * (LARG - b.r); b.vx = -b.vx * .6; SON.bip(240); } }
        else if (Math.abs(b.x) > LARG - b.r * .2) { b.gout = true; b.x = Math.sign(b.x) * (LARG + .12); b.vx = 0; }
      }
      if (S.canard && !b.gout) {
        const c = S.canard, dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz);
        if (d < b.r + .13 && !c.touche) {
          c.touche = .8; SON.coin();
          const n = dx / (d || 1);
          b.vx += (n || pick([-1, 1])) * 1.1; b.vz *= .8;
        }
      }
      if (b.z > FOND + .3) b.fin = true;
    }
    if (S.canard && S.canard.touche) S.canard.touche = Math.max(0, S.canard.touche - dt);
    // boule contre quilles
    if (b && !b.fin && !b.gout) for (const q of S.quilles) {
      if (q.out) continue;
      const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz);
      if (d < b.r + RP && d > 0) {
        const nx = dx / d, nz = dz / d;
        const vr = (b.vx - q.vx) * nx + (b.vz - q.vz) * nz;
        if (vr > 0) {
          const J = 2 * vr / (1 / MB + 1 / MP);
          b.vx -= J / MB * nx; b.vz -= J / MB * nz;
          q.vx += J / MP * nx + rnd(-.25, .25); q.vz += J / MP * nz;
          if (J / MP > .25) { if (q.debout) q.aie = 1; q.debout = false; }
        }
        const sep = b.r + RP - d; q.x += nx * sep; q.z += nz * sep;
      }
    }
    // quilles entre elles
    const Q = S.quilles;
    for (let i = 0; i < Q.length; i++) for (let k = i + 1; k < Q.length; k++) {
      const a = Q[i], c = Q[k]; if (a.out || c.out) continue;
      const dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
      if (d < RP * 2 && d > 0) {
        const nx = dx / d, nz = dz / d, vr = (a.vx - c.vx) * nx + (a.vz - c.vz) * nz;
        if (vr > 0) {
          a.vx -= vr * nx * .92; a.vz -= vr * nz * .92; c.vx += vr * nx * .92; c.vz += vr * nz * .92;
          c.vx += rnd(-.1, .1);
          if (vr > .22) { if (a.debout || c.debout) SON.quilles(0); a.debout = false; c.debout = false; }
        }
        const sep = (RP * 2 - d) / 2; a.x -= nx * sep; a.z -= nz * sep; c.x += nx * sep; c.z += nz * sep;
      }
    }
    for (const q of Q) {
      if (q.out) continue;
      q.x += q.vx * dt; q.z += q.vz * dt;
      const fr = 1 - (q.debout ? 8 : 2.4) * dt; q.vx *= fr; q.vz *= fr;
      if (!q.debout) { q.tombe = Math.min(1, q.tombe + dt * 4); if (Math.hypot(q.vx, q.vz) > .05) q.dir = Math.atan2(q.vx, q.vz); }
      if (Math.abs(q.x) > LARG + .05 || q.z > FOND + .2) { q.out = true; q.debout = false; }
      q.aie = Math.max(0, q.aie - dt);
    }
  }
  function apresRoulement(dt) {
    S.tRoule += dt;
    const b = S.boule;
    if (b.z > 14.6 && S.vue === 'elan') changerVue('quilles');
    const calme = S.quilles.every((q) => q.out || Math.hypot(q.vx, q.vz) < .04);
    if ((b.fin && calme && S.tRoule > 1) || S.tRoule > 9) {
      const n = S.avant - debout();
      if (n > 0 && !S.sonFait) SON.quilles(n);
      resoudre();
    } else if (!S.sonFait && b.z > TETE - .3 && !b.gout) { S.sonFait = true; SON.quilles(S.avant - debout() + 2); }
  }
  function balai(dt) {
    // le râteau descend vers les quilles, ramasse celles qui sont tombées, et repart
    const k = S.tEtape / 1.1;
    if (k >= .5 && !S.balaye) {
      S.balaye = true;
      if (S.suite.remettre) S.quilles = [];
      else { S.quilles = S.quilles.filter((q) => q.debout && !q.out); S.quilles.forEach((q) => { q.vx = q.vz = 0; q.x0 = q.x; }); }
    }
    if (k >= 1) {
      if (S.suite.remettre) { S.quilles = rack(); S.quilles.forEach((q) => { q.app = 0; }); }
      apresBalai();
    }
  }

  // ----- dessin : deux caméras de Blender, en perspective -----
  let K = 1, OX = 0, OY = 0;
  function cadrage() { K = Math.max(W / D.W, H / D.H); OX = (W - D.W * K) / 2; OY = (H - D.H * K) / 2; }
  // x en travers, y le long de la piste, z la hauteur (les mètres de Blender)
  function P(x, y, z) {
    const c = D.cams[S.vue], t = c.tangage * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t);
    const dx = x - c.loc[0], dy = y - c.loc[1], dz = z - c.loc[2];
    const prof = dy * ct - dz * st; if (prof < .2) return null;
    const s = c.f / prof;
    return { x: OX + K * (D.W / 2 + dx * s), y: OY + K * (D.H / 2 - (dy * st + dz * ct) * s), k: K * s, prof };
  }
  const echSprite = (p, sp) => p.k / (D.cams.quilles.f / sp.z);
  function quille(q) {
    const p = P(q.x, q.z, 0); if (!p) return;
    const sp = D.sprites.quille, s = echSprite(p, sp);
    let im = IMG.qd;
    if (q.tombe > .17) {
      const t = Math.max(1, Math.min(3, Math.round(q.tombe * 3)));
      const k = ((Math.round(-q.dir / (Math.PI / 4)) % 8) + 8) % 8;
      im = IMG.q[k + '_' + t];
    }
    g.globalAlpha = q.app;
    g.drawImage(im, p.x - sp.ax * s, p.y - sp.ay * s, sp.w * s, sp.h * s);
    g.globalAlpha = 1;
    if (q.aie > 0 && S.vue === 'quilles') {
      const h = HQ * p.k;
      g.save(); g.globalAlpha = q.aie; g.font = `${Math.round(h * .32)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center';
      g.lineWidth = Math.max(3, h * .05); g.strokeStyle = '#14202b'; g.fillStyle = '#fff';
      const y = p.y - h * 1.15 - (1 - q.aie) * h * .5; g.strokeText('Aïe !', p.x, y); g.fillText('Aïe !', p.x, y); g.restore();
    }
  }
  function boule(b) {
    const p = P(b.x, b.z, b.gout ? b.r - .07 : b.r); if (!p) return;
    const sp = D.sprites.boule, s = echSprite(p, sp) * (b.r / RB);
    const i = Math.floor((((b.rot % TAU) + TAU) % TAU) / (TAU / 8)) % 8;
    g.drawImage(IMG.b[b.c + '_' + i], p.x - sp.ax * s, p.y - sp.ay * s, sp.w * s, sp.h * s);
  }
  function rateau() {
    const k = Math.min(1, S.tEtape / 1.1), y = lerp(FOND + .2, TETE - .45, Math.sin(k * Math.PI));
    const p = P(0, y, 0); if (!p) return;
    const sp = D.sprites.rateau, s = echSprite(p, sp);
    g.drawImage(IMG.rateau, p.x - sp.ax * s, p.y - sp.ay * s, sp.w * s, sp.h * s);
  }
  function canard(c) {
    const p = P(c.x, c.z, 0); if (!p) return;
    const s = .2 * p.k, sq = c.touche ? 1 + Math.sin(c.touche * 30) * .15 : 1;
    g.save(); g.translate(p.x, p.y); g.scale(sq, 1 / sq);
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(0, 0, s * .9, s * .2, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffd21f'; g.beginPath(); g.ellipse(0, -s * .35, s * .8, s * .4, 0, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * .35, -s * .95, s * .38, 0, TAU); g.fill();
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.ellipse(s * .78, -s * .9, s * .22, s * .09, 0, 0, TAU); g.fill();
    g.fillStyle = '#14202b'; g.beginPath(); g.arc(s * .45, -s * 1.05, s * .07, 0, TAU); g.fill();
    g.fillStyle = '#f2b400'; g.beginPath(); g.ellipse(-s * .15, -s * .4, s * .35, s * .18, -.3, 0, TAU); g.fill();
    g.restore();
  }
  function bumpers() {
    // deux boudins gonflés le long des rigoles (manche « bumpers »)
    for (const s of [-1, 1]) {
      const pts = [];
      for (let y = 0; y <= FOND; y += .5) { const a = P(s * (LARG + .06), y, .13), b = P(s * (LARG + .06), y, 0); if (a && b) pts.push([a, b]); }
      for (let i = 0; i < pts.length - 1; i++) {
        const [a, b] = pts[i], [c, d] = pts[i + 1];
        g.fillStyle = i % 2 ? '#ffd23a' : '#ff3fb4';
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.lineTo(b.x, b.y); g.closePath(); g.fill();
      }
    }
  }
  function visee() {
    // où la boule partira : trois chevrons lumineux sur la piste
    if (S.etape !== 'placer' || !S.courant) return;
    const x = placeX(), c = COULEURS[S.courant.slot];
    g.save(); g.globalAlpha = .55 + .25 * Math.sin(S.t * 5);
    for (let i = 0; i < 3; i++) {
      const y = 1 + i * 1.2, a = P(x - .05, y, .002), b = P(x, y + .25, .002), d = P(x + .05, y, .002);
      if (!a || !b || !d) continue;
      g.strokeStyle = c; g.lineWidth = Math.max(2, b.k * .02); g.lineCap = 'round';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(d.x, d.y); g.stroke();
    }
    g.restore();
  }
  function cadreLanceur(d) {
    const L = S.lanceur, nb = (n) => d.nb[n] || 1;
    let anim = 'attente_boule', fr = (L.t / 1.6 % 1) * nb('attente_boule');
    if (L.anim === 'lancer') { anim = 'lancer_boule'; fr = Math.min(nb(anim) - 1, L.t / T_LANCER * nb(anim)); }
    else if (L.anim === 'joie' && d.nb.joie) { anim = 'joie'; fr = (L.t / .9 % 1) * nb('joie'); }
    else if (L.anim === 'defaite' && d.nb.defaite) { anim = 'defaite'; fr = Math.min(nb('defaite') - 1, L.t / 1.2 * nb('defaite')); }
    if (!d.nb[anim]) anim = Object.keys(d.nb)[0];
    return `${anim}_0_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  function lanceur() {
    if (S.vue !== 'elan' || !S.courant || S.phase !== 'jeu') return;
    const pl = plancheDe(PERSO.jeu, S.courant.slot); if (!pl) return;
    const d = pl.meta, c = pl.c[cadreLanceur(d)]; if (!c) return;
    const p = P(S.lanceur.x, Y_LANCEUR, 0); if (!p) return;
    const [sx, sy, sw, sh, dx, dy, pg] = c;
    const s = p.k / (d.px_par_unite / d.f) * PERSO.echelle;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (dx - d.ax) * s, p.y + (dy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    // son nom, au-dessus de la tête (seulement pendant qu'il se place : ensuite, il cacherait la boule)
    if (S.etape !== 'placer') return;
    const t = P(S.lanceur.x, Y_LANCEUR, 1.55 * PERSO.echelle); if (!t) return;
    const fs = Math.max(14, Math.min(30, H * .026));
    g.font = `800 ${fs}px Nunito, sans-serif`;
    const tw = g.measureText(S.courant.nom).width + fs * 1.1;
    g.fillStyle = COULEURS[S.courant.slot];
    g.beginPath(); g.roundRect(t.x - tw / 2, t.y - fs * 1.4, tw, fs * 1.35, fs * .5); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(S.courant.nom, t.x, t.y - fs * .72);
  }
  function scene() {
    cadrage();
    g.drawImage(IMG[S.vue], OX, OY, D.W * K, D.H * K);
    if (mod().bumpers && S.phase === 'jeu') bumpers();
    visee();
    const obj = [];
    for (const q of S.quilles) {
      if (q.out && q.z > FOND) continue;
      obj.push({ z: q.z, f: () => quille(q) });
    }
    const b = S.boule;
    if (b && !b.fin) obj.push({ z: b.z, f: () => boule(b) });
    if (S.canard) obj.push({ z: S.canard.z, f: () => canard(S.canard) });
    if (S.etape === 'balai') obj.push({ z: lerp(FOND + .2, TETE - .45, Math.sin(Math.min(1, S.tEtape / 1.1) * Math.PI)) - .01, f: rateau });
    obj.sort((a, c) => c.z - a.z).forEach((o) => o.f());
    lanceur();
  }
  function tableau() {
    const ordre = (S.ordre.length ? S.ordre : joueurs.slice().sort((a, b) => a.slot - b.slot));
    if (!ordre.length) return;
    // en haut à gauche, pour laisser le logo BOOMIX du mur bien visible au milieu
    const N = S.N, rh = H * .046, nomW = H * .2, totW = H * .09;
    const cw = Math.min(H * .1, (W * .4 - nomW - totW) / N);
    const w = nomW + cw * N + totW, x0 = W * .015, y0 = H * .02;
    g.save();
    g.fillStyle = '#0b0820d9'; g.strokeStyle = '#ff3fb488'; g.lineWidth = 2;
    g.beginPath(); g.roundRect(x0 - 8, y0 - 6, w + 16, rh * ordre.length + 12, 12); g.fill(); g.stroke();
    ordre.forEach((j, i) => {
      const y = y0 + i * rh, cour = j === S.courant;
      if (cour) { g.fillStyle = COULEURS[j.slot] + '55'; g.fillRect(x0, y, w, rh); }
      tete(x0 + rh * .5, y + rh * .5, rh * .38, j);
      g.font = `${Math.round(rh * .45)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = COULEURS[j.slot]; g.fillText(j.nom, x0 + rh * 1.05, y + rh * .52, nomW - rh * 1.15);
      const fr = (j.bo && j.bo.fr) || [], tot = totaux(fr, N);
      for (let f = 0; f < N; f++) {
        const cx = x0 + nomW + f * cw;
        g.strokeStyle = '#ffffff33'; g.lineWidth = 1; g.strokeRect(cx, y + 2, cw, rh - 4);
        if (S.phase === 'jeu' && f === S.f && cour) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.strokeRect(cx + 1, y + 3, cw - 2, rh - 6); }
        const m = fr[f] ? marques(fr[f], f === N - 1) : [];
        g.font = `800 ${Math.round(Math.min(rh * .34, cw * .3))}px Nunito, sans-serif`; g.textAlign = 'center';
        m.forEach((v, k) => { g.fillStyle = v === 'X' ? '#ffd34d' : v === '/' ? '#58c25e' : '#fff'; g.fillText(v, cx + cw - (m.length - k - .5) * cw * .28, y + rh * .3); });
        if (tot[f] != null) { g.font = `${Math.round(Math.min(rh * .38, cw * .34))}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#fff'; g.fillText(String(tot[f]), cx + cw * .4, y + rh * .72); }
        if (S.phase === 'jeu' && i === 0 && S.mods[f] && S.mods[f].id !== 'normal') { g.fillStyle = '#ff5fa2'; g.beginPath(); g.arc(cx + cw - 5, y + 5, 3, 0, TAU); g.fill(); }
      }
      g.font = `${Math.round(rh * .55)}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#ffd34d'; g.textAlign = 'center';
      g.fillText(String(tot.length ? tot[tot.length - 1] : 0), x0 + nomW + N * cw + totW / 2, y + rh * .54);
    });
    g.restore();
  }
  function tete(x, y, r, j) {
    const i = j.slot;
    const joie_ = (S.dernierResultat === 'strike' || S.dernierResultat === 'spare') && j === S.courant;
    const triste = (S.dernierResultat === 'rigole' || S.dernierResultat === 'zero') && j === S.courant;
    if (medaillon(g, i, joie_ ? 'joie' : triste ? 'ko' : 'normal', x, y, r * 1.2, COULEURS[i])) return;
    g.fillStyle = COULEURS[i]; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  }
  function titres() {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const yM = S.vue === 'quilles' ? H * .88 : H * .9;
    if (S.message) {
      g.font = `${Math.round(H * .05)}px 'Lilita One', Impact, sans-serif`;
      g.lineWidth = H * .012; g.strokeStyle = '#0b0820';
      g.strokeText(S.message, W / 2, yM); g.fillStyle = '#fff'; g.fillText(S.message, W / 2, yM);
    }
    if (S.sous) { g.font = `800 ${Math.round(H * .028)}px Nunito, sans-serif`; g.lineWidth = H * .008; g.strokeStyle = '#0b0820'; g.fillStyle = '#ffd34d'; g.strokeText(S.sous, W / 2, yM + H * .055); g.fillText(S.sous, W / 2, yM + H * .055); }
  }
  function effets(dt) {
    if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash * .55})`; g.fillRect(0, 0, W, H); S.flash = Math.max(0, S.flash - dt * 5); }
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, s = Math.min(1, t * 6) * (1 + Math.max(0, .3 - t)), a = Math.max(0, Math.min(1, 2.4 - t));
      if (a > 0) {
        g.save(); g.globalAlpha = a; g.translate(W / 2, H * (S.texte.petit ? .55 : .45)); g.scale(s, s); g.rotate(-.06);
        g.font = `${Math.round(H * (S.texte.petit ? .09 : .17))}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (S.texte.petit) { g.font = `800 ${Math.round(H * .035)}px Nunito, sans-serif`; g.fillStyle = '#fff'; g.fillText('MANCHE FOLLE', 0, -H * .075); g.font = `${Math.round(H * .09)}px 'Lilita One', Impact, sans-serif`; }
        g.lineWidth = H * .02; g.strokeStyle = '#0b0820'; g.fillStyle = S.texte.c;
        g.strokeText(S.texte.txt, 0, 0); g.fillText(S.texte.txt, 0, 0);
        g.restore();
      } else S.texte = null;
    }
    for (let i = confettis.length - 1; i >= 0; i--) {
      const c = confettis[i];
      c.t -= dt; c.vy += 1400 * dt; c.vx *= .99; c.x += c.vx * dt; c.y += c.vy * dt * .6; c.r += c.vr * dt;
      if (c.t <= 0 || c.y > H + 20) { confettis.splice(i, 1); continue; }
      g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore();
    }
  }

  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    S.t += dt; S.tEtape += dt; S.lanceur.t += dt;
    for (const q of S.quilles) q.app = Math.min(1, q.app + dt * 2.5);
    for (let k = 0; k < 8; k++) physique(dt / 8);
    if (S.etape === 'elan' && S.tEtape >= T_LACHER) lacherBoule();
    if (S.etape === 'roule') apresRoulement(dt);
    if (S.etape === 'balai') balai(dt);
    // le joueur suit l'endroit où il place sa boule
    const cible = placeX() - MAIN;
    if (S.etape === 'placer' || S.etape === 'reaction') S.lanceur.x += (cible - S.lanceur.x) * Math.min(1, dt * 8);
    if (!D) { g.fillStyle = '#120a2a'; g.fillRect(0, 0, W, H); return; }
    scene();
    tableau();
    titres();
    effets(dt);
  }

  return {
    id: 'bowling',
    debug: { S, lancer: (d) => S.courant && lancer(S.courant, d) },
    entrer() {
      actif = true; cv.style.display = 'block'; taille();
      charger();
      S.phase = 'salle'; S.courant = null; S.etape = ''; S.message = ''; S.sous = ''; S.boule = null; S.canard = null; S.quilles = rack(); S.ordre = [];
      S.vue = 'elan'; S.flash = 0;
      hote.joueurs.forEach(ajout);
      majSalle(); majManettes();
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf); clearTimeout(minuteur);
      cv.style.display = 'none'; salle.style.display = 'none'; boutonsSouris.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; S.ordre = []; S.phase = 'salle';
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      if (d.t === 'boule') lancer(j, d);
      else if (d.t === 'place' && j === S.courant && S.etape === 'placer') S.place = borne(+d.x || 0, -1, 1);
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
