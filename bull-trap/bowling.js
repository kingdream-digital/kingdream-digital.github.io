// BOWLING FOU : chacun son tour, on lance la boule depuis son téléphone (glisser du doigt, ou
// balancer le bras). Le score suit les vraies règles du bowling. À partir de la 2e manche,
// chaque manche peut être « folle » : boule géante, quilles qui dansent, piste savonneuse,
// canard sur la piste, mini boule, bumpers…
// Dessiné en Canvas 2D avec une vraie perspective : marche partout, même sans 3D.
import { $, COULEURS, CHEVEUX, PEAUX, STYLES, rnd, pick, SON, audio, majSon, grand } from './commun.js?v=10';
import { medaillon } from './mascotte.js?v=10';

const TAU = Math.PI * 2;
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// Dimensions en mètres (piste réglementaire)
const LARG = .53, GOUT = .65, TETE = 18.29, FOND = 19.55, RB = .109, RP = .062;
const MB = 7, MP = 1.55;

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
  }
  addEventListener('resize', taille); taille();

  const S = {
    phase: 'salle', N: 5, folles: true, mods: [], ordre: [], iJ: 0, f: 0, courant: null, etape: '',
    boule: null, quilles: [], cam: { x: 0, z: -3.6 }, t: 0, tRoule: 0, tEtape: 0, message: '', sous: '',
    texte: null, canard: null, avant: 10, dernierResultat: '', balai: 0,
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
      q.push({ x0: x, x, z, vx: 0, vz: 0, debout: true, tombe: 0, dir: 0, out: false, peur: 0, aie: 0 });
    }
    return q;
  }
  S.quilles = rack();
  const debout = () => S.quilles.filter((q) => q.debout && !q.out).length;
  const mod = () => (S.phase === 'jeu' && S.mods[S.f]) || MODS[0];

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
    if (S.phase === 'jeu') etape = j === S.courant ? (S.etape === 'placer' ? 'placer' : 'roule') : 'regarde';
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
    S.quilles = rack(); S.canard = mod().canard ? { x: -.4, z: 10.5, t: 0 } : null;
    const m = mod();
    if (S.iJ === 0 && m.id !== 'normal') { S.texte = { txt: m.nom.toUpperCase(), c: '#ff5fa2', t: 0, petit: true }; SON.bip(330); setTimeout(() => SON.bip(440), 150); }
    nouveauLancer();
  }
  function nouveauLancer() {
    S.etape = 'placer'; S.tEtape = 0; S.boule = null; S.dernierResultat = '';
    const c = cadreCourant(S.courant), m = mod();
    S.message = `Au tour de ${S.courant.nom}`;
    S.sous = `Manche ${S.f + 1}/${S.N}` + (c.length ? ` · lancer ${c.length + 1}` : '') + (m.id !== 'normal' ? ` · ${m.nom}` : '');
    S.avant = debout();
    SON.bip(660);
    majManettes();
    if (!S.courant.actif && !S.courant.souris) planifier(() => lancer(S.courant, { x: rnd(-.2, .2), a: rnd(-.006, .006), v: rnd(.4, .9), s: rnd(-.4, .4) }), 3000);
  }
  function lancer(j, d) {
    if (S.phase !== 'jeu' || j !== S.courant || S.etape !== 'placer') return;
    clearTimeout(minuteur);
    const m = mod(), r = m.rb || RB;
    const vz = 5.6 + 4 * borne(+d.v || 0, 0, 1);
    S.boule = {
      r, x: borne(+d.x || 0, -1, 1) * (LARG - r - .02), z: -.4, vz, vx: vz * Math.tan(borne(+d.a || 0, -.07, .07)),
      s: borne(+d.s || 0, -1, 1), gout: false, fin: false, rot: 0, c: COULEURS[j.slot],
    };
    S.etape = 'roule'; S.tRoule = 0;
    S.message = ''; S.sous = '';
    SON.roule(2.6);
    majManettes();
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
    majManettes();
    const fini = cadreFini(c, der);
    planifier(() => {
      if (fini) { S.etape = 'balai'; S.tEtape = 0; planifier(suivant, 900); }
      else {
        // on enlève les quilles tombées (et on remet tout si la dernière manche le demande)
        if (reste === 0) { S.etape = 'balai'; S.tEtape = 0; planifier(() => { S.quilles = rack(); nouveauLancer(); }, 900); }
        else { S.quilles = S.quilles.filter((q) => q.debout && !q.out); S.quilles.forEach((q) => { q.vx = q.vz = 0; q.x0 = q.x; }); nouveauLancer(); }
      }
    }, res === 'strike' ? 2600 : 1800);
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
        else if (Math.abs(b.x) > LARG - b.r * .2) { b.gout = true; b.x = Math.sign(b.x) * (LARG + .065); b.vx = 0; }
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
    const calme = S.quilles.every((q) => q.out || Math.hypot(q.vx, q.vz) < .04);
    if ((b.fin && calme && S.tRoule > 1) || S.tRoule > 9) {
      const n = S.avant - debout();
      if (n > 0 && !S.sonFait) SON.quilles(n);
      resoudre();
    } else if (!S.sonFait && b.z > TETE - .3 && !b.gout) { S.sonFait = true; SON.quilles(S.avant - debout() + 2); }
  }

  // ----- dessin -----
  const HOR = () => H * .33, F = () => H * 1.5;
  function P(x, y, z) {
    const d = z - S.cam.z; if (d < .25) return null;
    const s = F() / d;
    return { x: W / 2 + (x - S.cam.x) * s, y: HOR() + (1.05 - y) * s, s };
  }
  function poly(pts, fill) {
    const p = pts.map(([x, y, z]) => P(x, y, z));
    if (p.some((v) => !v)) return;
    g.fillStyle = fill; g.beginPath(); p.forEach((v, i) => i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y)); g.closePath(); g.fill();
  }
  function fond() {
    const hor = HOR();
    const mur = g.createLinearGradient(0, 0, 0, hor + H * .1);
    mur.addColorStop(0, '#120a2a'); mur.addColorStop(1, '#2a1350');
    g.fillStyle = mur; g.fillRect(0, 0, W, H);
    // étoiles et néons au mur
    g.fillStyle = '#ffffff22';
    for (let i = 0; i < 40; i++) { const x = (i * 197.3) % W, y = (i * 71.7) % (hor * .9); g.fillRect(x, y, 2, 2); }
    g.save();
    g.font = `${Math.round(H * .065)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const clign = .75 + .25 * Math.sin(S.t * 3);
    g.shadowColor = '#ff4fd8'; g.shadowBlur = H * .03; g.fillStyle = `rgba(255,120,230,${clign})`;
    g.fillText('BOWLING FOU', W / 2 + (0 - S.cam.x) * 20, hor * .8 - (S.cam.z + 3.6) * H * .003);
    g.shadowColor = '#4fd8ff'; g.shadowBlur = H * .02; g.strokeStyle = '#7fe6ff'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(W * .06, hor * .2, W * .12, hor * .55, 12); g.stroke();
    g.beginPath(); g.roundRect(W * .82, hor * .2, W * .12, hor * .55, 12); g.stroke();
    g.restore();
    // quille et boule au néon dans les cadres
    g.save(); g.strokeStyle = '#ffd34d'; g.shadowColor = '#ffd34d'; g.shadowBlur = 12; g.lineWidth = 3;
    const qx = W * .12, qy = hor * .47; g.beginPath(); g.ellipse(qx, qy - hor * .1, hor * .03, hor * .03, 0, 0, TAU); g.moveTo(qx - hor * .02, qy - hor * .06); g.quadraticCurveTo(qx - hor * .07, qy + hor * .1, qx - hor * .03, qy + hor * .18); g.lineTo(qx + hor * .03, qy + hor * .18); g.quadraticCurveTo(qx + hor * .07, qy + hor * .1, qx + hor * .02, qy - hor * .06); g.stroke();
    g.strokeStyle = '#58c25e'; g.shadowColor = '#58c25e'; g.beginPath(); g.arc(W * .88, hor * .47, hor * .13, 0, TAU); g.stroke();
    g.restore();
  }
  function piste(ox, principale) {
    const z0 = Math.max(S.cam.z + .3, -4.5);
    // rigoles et séparations
    poly([[ox - 1.0, 0, z0], [ox - GOUT, 0, z0], [ox - GOUT, 0, FOND], [ox - 1.0, 0, FOND]], '#1b1430');
    poly([[ox + GOUT, 0, z0], [ox + 1.0, 0, z0], [ox + 1.0, 0, FOND], [ox + GOUT, 0, FOND]], '#1b1430');
    poly([[ox - GOUT, -.04, z0], [ox - LARG, -.04, z0], [ox - LARG, -.04, FOND], [ox - GOUT, -.04, FOND]], '#3a3a48');
    poly([[ox + LARG, -.04, z0], [ox + GOUT, -.04, z0], [ox + GOUT, -.04, FOND], [ox + LARG, -.04, FOND]], '#3a3a48');
    // élan (avant la ligne de faute) et piste en bois
    if (z0 < 0) poly([[ox - LARG - .1, 0, z0], [ox + LARG + .1, 0, z0], [ox + LARG + .1, 0, 0], [ox - LARG - .1, 0, 0]], principale ? '#e9c690' : '#c9a674');
    const a = P(ox, 0, Math.max(z0, 0)), bb = P(ox, 0, FOND);
    if (a && bb) {
      const bois = g.createLinearGradient(0, a.y, 0, bb.y);
      bois.addColorStop(0, principale ? '#e2b273' : '#b98f5c'); bois.addColorStop(1, principale ? '#f3d49d' : '#cfae7d');
      poly([[ox - LARG, 0, Math.max(z0, 0)], [ox + LARG, 0, Math.max(z0, 0)], [ox + LARG, 0, FOND], [ox - LARG, 0, FOND]], bois);
    }
    // aire des quilles, plus claire
    poly([[ox - LARG, 0, TETE - .5], [ox + LARG, 0, TETE - .5], [ox + LARG, 0, FOND], [ox - LARG, 0, FOND]], principale ? '#f7e2b8' : '#d8bd90');
    if (!principale) return;
    // lattes
    g.strokeStyle = '#00000014'; g.lineWidth = 1;
    for (let i = -19; i <= 19; i += 2) {
      const x = ox + i * LARG / 19.5, p1 = P(x, 0, Math.max(z0, 0)), p2 = P(x, 0, FOND);
      if (p1 && p2) { g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke(); }
    }
    // ligne de faute, points et flèches
    poly([[ox - LARG, .001, 0], [ox + LARG, .001, 0], [ox + LARG, .001, .04], [ox - LARG, .001, .04]], '#c0392b');
    for (let k = -3; k <= 3; k++) {
      const x = ox + k * .127;
      poly([[x, .001, 4.6], [x - .03, .001, 4.6 - .22 + Math.abs(k) * .12], [x + .03, .001, 4.6 - .22 + Math.abs(k) * .12]], '#7a4a1f');
      const p = P(x, .001, 2.1); if (p) { g.fillStyle = '#7a4a1f'; g.beginPath(); g.ellipse(p.x, p.y, .012 * p.s, .006 * p.s, 0, 0, TAU); g.fill(); }
    }
    // fond de piste : le cache noir lumineux
    const h1 = P(ox, 1.1, FOND), h0 = P(ox, 0, FOND), gL = P(ox - 1.0, 0, FOND), gR = P(ox + 1.0, 0, FOND);
    if (h1 && h0 && gL && gR) {
      g.fillStyle = '#07050f'; g.fillRect(gL.x, h1.y, gR.x - gL.x, h0.y - h1.y);
      const lum = g.createLinearGradient(0, h1.y, 0, h0.y);
      lum.addColorStop(0, '#ff4fd8aa'); lum.addColorStop(.12, '#ff4fd800');
      g.fillStyle = lum; g.fillRect(gL.x, h1.y, gR.x - gL.x, h0.y - h1.y);
      g.font = `${Math.round(.16 * h0.s)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ffd34d'; g.fillText(String(joueurs.length ? (S.courant ? S.courant.nom : '') : ''), h0.x, lerp(h1.y, h0.y, .35));
    }
  }
  function quille(q, ox, alpha = 1) {
    const p = P(ox + q.x, 0, q.z); if (!p) return;
    const h = .38 * p.s, w = .121 * p.s;
    g.save(); g.globalAlpha = alpha; g.translate(p.x, p.y);
    // ombre
    g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(0, 0, w * .6, w * .18, 0, 0, TAU); g.fill();
    const t = q.tombe;
    if (t > 0) { const s = Math.sin(q.dir); g.rotate((s >= 0 ? 1 : -1) * t * Math.PI / 2 * Math.min(1, Math.abs(s) * 1.6 + .3)); g.scale(1, 1 - t * .45 * Math.abs(Math.cos(q.dir))); }
    // silhouette
    const corps = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    corps.addColorStop(0, '#ffffff'); corps.addColorStop(.6, '#f1f1f1'); corps.addColorStop(1, '#c9c9d2');
    g.fillStyle = corps;
    g.beginPath();
    g.moveTo(-w * .22, 0);
    g.bezierCurveTo(-w * .55, -h * .15, -w * .55, -h * .45, -w * .2, -h * .62);
    g.bezierCurveTo(-w * .1, -h * .7, -w * .32, -h * .9, 0, -h);
    g.bezierCurveTo(w * .32, -h * .9, w * .1, -h * .7, w * .2, -h * .62);
    g.bezierCurveTo(w * .55, -h * .45, w * .55, -h * .15, w * .22, 0);
    g.closePath(); g.fill();
    g.fillStyle = '#e8433a'; g.fillRect(-w * .2, -h * .7, w * .4, h * .035); g.fillRect(-w * .21, -h * .66, w * .42, h * .035);
    // visage : la quille a peur quand la boule arrive
    if (h > 14 && q.tombe < .5) {
      const peur = q.peur, ey = -h * .87;
      g.fillStyle = '#fff'; g.strokeStyle = '#14202b'; g.lineWidth = Math.max(1, h * .012);
      for (const s of [-1, 1]) {
        g.beginPath(); g.ellipse(s * w * .1, ey, w * (.055 + peur * .03), h * (.03 + peur * .015), 0, 0, TAU); g.fill(); g.stroke();
        g.fillStyle = '#14202b'; g.beginPath(); g.arc(s * w * .1, ey + h * .005, w * .03, 0, TAU); g.fill(); g.fillStyle = '#fff';
        if (peur > .3) { g.beginPath(); g.moveTo(s * w * .03, ey - h * .05); g.lineTo(s * w * .17, ey - h * .045 - s * 0 - h * .015); g.stroke(); }
      }
      if (peur > .3) { g.fillStyle = '#5a1f1f'; g.beginPath(); g.ellipse(0, ey + h * .06, w * .04, h * .02 * (1 + peur), 0, 0, TAU); g.fill(); }
      else { g.beginPath(); g.arc(0, ey + h * .04, w * .05, .2, Math.PI - .2); g.stroke(); }
    }
    g.restore();
    if (q.aie > 0 && h > 14) {
      g.save(); g.globalAlpha = q.aie; g.font = `${Math.round(h * .3)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'center';
      g.lineWidth = 3; g.strokeStyle = '#14202b'; g.fillStyle = '#fff';
      const y = p.y - h * 1.1 - (1 - q.aie) * h * .5; g.strokeText('Aïe !', p.x, y); g.fillText('Aïe !', p.x, y); g.restore();
    }
  }
  function boule(b) {
    const y = b.gout ? b.r - .07 : b.r, p = P(b.x, y, b.z); if (!p) return;
    const r = b.r * p.s;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.ellipse(p.x, p.y + r * .95, r * .9, r * .22, 0, 0, TAU); g.fill();
    const gr = g.createRadialGradient(p.x - r * .35, p.y - r * .4, r * .1, p.x, p.y, r);
    gr.addColorStop(0, '#ffffffcc'); gr.addColorStop(.25, b.c); gr.addColorStop(1, '#14202b');
    g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    g.fillStyle = '#0b0f14';
    for (const [dx, k] of [[-.18, 0], [.18, 0], [0, .5]]) {
      const a = b.rot + k, vis = Math.cos(a);
      if (vis > 0) { g.beginPath(); g.ellipse(p.x + dx * r, p.y + Math.sin(a) * r * .55, r * .1, r * .1 * vis, 0, 0, TAU); g.fill(); }
    }
  }
  function canard(c) {
    const p = P(c.x, 0, c.z); if (!p) return;
    const s = .2 * p.s, sq = c.touche ? 1 + Math.sin(c.touche * 30) * .15 : 1;
    g.save(); g.translate(p.x, p.y); g.scale(sq, 1 / sq);
    g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(0, 0, s * .9, s * .2, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffd21f'; g.beginPath(); g.ellipse(0, -s * .35, s * .8, s * .4, 0, 0, TAU); g.fill();
    g.beginPath(); g.arc(s * .35, -s * .95, s * .38, 0, TAU); g.fill();
    g.fillStyle = '#ff8a1f'; g.beginPath(); g.ellipse(s * .78, -s * .9, s * .22, s * .09, 0, 0, TAU); g.fill();
    g.fillStyle = '#14202b'; g.beginPath(); g.arc(s * .45, -s * 1.05, s * .07, 0, TAU); g.fill();
    g.fillStyle = '#f2b400'; g.beginPath(); g.ellipse(-s * .15, -s * .4, s * .35, s * .18, -.3, 0, TAU); g.fill();
    g.restore();
  }
  function scene() {
    fond();
    piste(-2.05, false); piste(2.05, false); piste(0, true);
    // objets triés du plus loin au plus près
    const obj = [];
    for (const ox of [-2.05, 2.05]) for (const q of rackDeco) obj.push({ z: q.z, f: () => quille(q, ox, .85) });
    const b = S.boule;
    for (const q of S.quilles) {
      if (q.out && (q.z > FOND || Math.abs(q.x) > LARG + .2)) continue;
      q.peur = b && !b.fin && q.debout ? borne(1 - (q.z - b.z) / 6, 0, 1) : Math.max(0, q.peur - .02);
      if (S.etape === 'balai') continue;
      obj.push({ z: q.z, f: () => quille(q, 0) });
    }
    if (b && !b.fin) obj.push({ z: b.z, f: () => boule(b) });
    if (S.etape === 'placer' && S.courant) obj.push({ z: -.4, f: () => boule({ x: 0, z: -.4, r: mod().rb || RB, rot: S.t, c: COULEURS[S.courant.slot], gout: false }) });
    if (S.canard) obj.push({ z: S.canard.z, f: () => canard(S.canard) });
    obj.sort((a, c) => c.z - a.z).forEach((o) => o.f());
    // balai qui ramasse les quilles
    if (S.etape === 'balai') {
      const k = Math.min(1, S.tEtape / .8), z = lerp(FOND, TETE - .3, Math.sin(k * Math.PI));
      const a = P(-LARG - .05, .25, z), c = P(LARG + .05, .25, z), a0 = P(-LARG - .05, 0, z);
      if (a && c && a0) { g.fillStyle = '#2b2f36'; g.fillRect(a.x, a.y, c.x - a.x, (a0.y - a.y)); g.fillStyle = '#ffd34d'; g.fillRect(a.x, a.y, c.x - a.x, (a0.y - a.y) * .15); }
    }
  }
  const rackDeco = rack();
  function tableau() {
    const ordre = (S.ordre.length ? S.ordre : joueurs.slice().sort((a, b) => a.slot - b.slot));
    if (!ordre.length) return;
    const N = S.N, rh = H * .052, nomW = H * .22, totW = H * .1, cw = Math.min(H * .12, (W * .78 - nomW - totW) / N);
    const w = nomW + cw * N + totW, x0 = W / 2 - w / 2, y0 = H * .015;
    g.fillStyle = '#0b0820dd'; g.beginPath(); g.roundRect(x0 - 8, y0 - 6, w + 16, rh * ordre.length + 12, 12); g.fill();
    ordre.forEach((j, i) => {
      const y = y0 + i * rh, cour = j === S.courant;
      if (cour) { g.fillStyle = COULEURS[j.slot] + '55'; g.fillRect(x0, y, w, rh); }
      tete(x0 + rh * .5, y + rh * .5, rh * .38, j);
      g.font = `${Math.round(rh * .45)}px 'Lilita One', Impact, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillStyle = COULEURS[j.slot]; g.fillText(j.nom, x0 + rh * 1.05, y + rh * .52);
      const fr = (j.bo && j.bo.fr) || [], tot = totaux(fr, N);
      for (let f = 0; f < N; f++) {
        const cx = x0 + nomW + f * cw;
        g.strokeStyle = '#ffffff33'; g.lineWidth = 1; g.strokeRect(cx, y + 2, cw, rh - 4);
        if (S.phase === 'jeu' && f === S.f && cour) { g.strokeStyle = '#ffd34d'; g.lineWidth = 2; g.strokeRect(cx + 1, y + 3, cw - 2, rh - 6); }
        const m = fr[f] ? marques(fr[f], f === N - 1) : [];
        g.font = `800 ${Math.round(rh * .34)}px Nunito, sans-serif`; g.textAlign = 'center';
        m.forEach((v, k) => { g.fillStyle = v === 'X' ? '#ffd34d' : v === '/' ? '#58c25e' : '#fff'; g.fillText(v, cx + cw - (m.length - k - .5) * cw * .28, y + rh * .3); });
        if (tot[f] != null) { g.font = `${Math.round(rh * .38)}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#fff'; g.fillText(String(tot[f]), cx + cw * .4, y + rh * .72); }
        if (S.phase === 'jeu' && i === 0 && S.mods[f] && S.mods[f].id !== 'normal') { g.fillStyle = '#ff5fa2'; g.beginPath(); g.arc(cx + cw - 5, y + 5, 3, 0, TAU); g.fill(); }
      }
      g.font = `${Math.round(rh * .55)}px 'Lilita One', Impact, sans-serif`; g.fillStyle = '#ffd34d'; g.textAlign = 'center';
      g.fillText(String(tot.length ? tot[tot.length - 1] : 0), x0 + nomW + N * cw + totW / 2, y + rh * .54);
    });
  }
  function tete(x, y, r, j) {
    const i = j.slot;
    const joie_ = (S.dernierResultat === 'strike' || S.dernierResultat === 'spare') && j === S.courant;
    const triste = (S.dernierResultat === 'rigole' || S.dernierResultat === 'zero') && j === S.courant;
    if (medaillon(g, i, joie_ ? 'joie' : triste ? 'ko' : 'normal', x, y, r * 1.2, COULEURS[i])) return;
    g.fillStyle = PEAUX[i]; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = CHEVEUX[i]; g.beginPath(); g.ellipse(x, y - r * .3, r * 1.02, r * .75, 0, Math.PI * 1.02, Math.PI * 1.98); g.closePath(); g.fill();
    if (STYLES[i] === 'chignon') { g.beginPath(); g.arc(x, y - r * 1.05, r * .35, 0, TAU); g.fill(); }
    if (STYLES[i] === 'boucles') for (let k = 0; k < 7; k++) { const a = Math.PI * (1 + k / 6); g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r * .9, r * .28, 0, TAU); g.fill(); }
    g.fillStyle = '#14202b';
    const joie = S.dernierResultat === 'strike' && j === S.courant;
    for (const s of [-1, 1]) { if (joie) { g.strokeStyle = '#14202b'; g.lineWidth = r * .12; g.beginPath(); g.arc(x + s * r * .35, y + r * .08, r * .13, Math.PI, TAU); g.stroke(); } else { g.beginPath(); g.arc(x + s * r * .35, y + r * .05, r * .11, 0, TAU); g.fill(); } }
    g.strokeStyle = '#14202b'; g.lineWidth = r * .1; g.beginPath(); g.arc(x, y + r * .3, r * .28, .2, Math.PI - .2); g.stroke();
  }
  function titres() {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (S.message) {
      g.font = `${Math.round(H * .05)}px 'Lilita One', Impact, sans-serif`;
      g.lineWidth = H * .012; g.strokeStyle = '#0b0820'; g.fillStyle = S.courant ? COULEURS[S.courant.slot] : '#fff';
      g.strokeText(S.message, W / 2, H * .86); g.fillStyle = '#fff'; g.fillText(S.message, W / 2, H * .86);
    }
    if (S.sous) { g.font = `800 ${Math.round(H * .028)}px Nunito, sans-serif`; g.lineWidth = H * .008; g.strokeStyle = '#0b0820'; g.fillStyle = '#ffd34d'; g.strokeText(S.sous, W / 2, H * .92); g.fillText(S.sous, W / 2, H * .92); }
  }
  function effets(dt) {
    if (S.texte) {
      S.texte.t += dt;
      const t = S.texte.t, s = Math.min(1, t * 6) * (1 + Math.max(0, .3 - t)), a = Math.max(0, Math.min(1, 2.4 - t));
      if (a > 0) {
        g.save(); g.globalAlpha = a; g.translate(W / 2, H * (S.texte.petit ? .55 : .5)); g.scale(s, s); g.rotate(-.06);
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
    S.t += dt; S.tEtape += dt;
    for (let k = 0; k < 8; k++) physique(dt / 8);
    if (S.etape === 'roule') { if (S.tRoule === 0) S.sonFait = false; apresRoulement(dt); }
    // caméra qui suit la boule
    const b = S.boule;
    let cz = -3.6, cx = 0;
    if (b && (S.etape === 'roule' || S.etape === 'bilan')) { cz = borne(b.z - 4.2, -3.6, 12.3); if (b.fin || S.etape === 'bilan') cz = 12.3; cx = b.fin ? 0 : b.x * .3; }
    if (S.etape === 'balai') cz = 12.3;
    S.cam.z += (cz - S.cam.z) * Math.min(1, dt * (S.etape === 'roule' ? 6 : 2.2));
    S.cam.x += (cx - S.cam.x) * Math.min(1, dt * 3);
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
      S.phase = 'salle'; S.courant = null; S.etape = ''; S.message = ''; S.sous = ''; S.boule = null; S.canard = null; S.quilles = rack(); S.ordre = [];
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
      else if (d.t === 'lancer' && S.phase !== 'jeu') demarrer();
    },
  };
}
