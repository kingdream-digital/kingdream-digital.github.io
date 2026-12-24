// CRÊPES EN L'AIR : une crêperie vue de face (rendue dans Blender). Chaque joueur tient une poêle avec
// une crêpe dedans. À chaque manche, une ZONE DORÉE s'affiche à une certaine hauteur : d'un coup de
// poignet (le téléphone mesure le geste) ou d'un glissé du doigt vers le haut, on fait sauter la crêpe.
// Plus le geste est fort, plus elle monte et plus elle tourne ; trop fort, elle reste collée au plafond
// (et finit sur la tête). Quand elle redescend, on appuie sur RATTRAPER au bon moment.
//   zone dorée atteinte : +3 (près de la zone : +1) ; rattrapage parfait : +2, correct : +1 ;
//   crêpe ratée (par terre) : rien. Chaque crêpe rattrapée s'ajoute à la pile sur l'assiette.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe, metaAnim } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'crepes' };
const GRAV = 9.8;
const T_SAUTE = .62, T_RECOIT = .45;        // durée des gestes
let I_LACHE = 5;                             // l'image du geste où la crêpe quitte la poêle
const TOURS_S = 1.15;                        // vitesse de rotation (tours par seconde de vol)
const T_LANCER = 12;                         // temps pour lancer, après quoi on passe son tour
const PARFAIT = .16, CORRECT = .38;          // fenêtres de rattrapage (secondes)
const ZONES = [[1.2, 1.9], [2.0, 2.8], [2.9, 3.8], [1.5, 2.3], [2.4, 3.3], [3.2, 4.2], [1.8, 2.6]];
const NOMS_ZONE = (z) => z[1] < 2.2 ? 'PETIT SAUT' : z[1] < 3.4 ? 'SAUT MOYEN' : 'GRAND SAUT';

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
  saute: (v = 1) => { sonBruit(700, .8, .25 * v, .25); sonOsc(300, 600, .05 * v, .2, 'sine'); },          // le « fffft » de la poêle
  pose: () => { sonBruit(1800, 1, .25, .12); sonBruit(400, 1, .2, .15, 'lowpass'); },                      // la crêpe retombe dans la poêle
  parfait: () => { [784, 988, 1319].forEach((f, i) => sonOsc(f, f, .12, .2, 'triangle', i * .07)); },
  rate: () => { sonBruit(260, .9, .35, .3, 'lowpass'); sonOsc(300, 120, .08, .35, 'triangle'); },          // la crêpe s'écrase par terre
  colle: () => { sonBruit(500, .6, .4, .3, 'lowpass'); sonOsc(200, 90, .1, .4, 'square'); },
  zone: () => { [1047, 1319, 1568].forEach((f, i) => sonOsc(f, f, .1, .25, 'sine', i * .05)); },
  gresille: () => { sonBruit(5000, .5, .05, 1.2, 'highpass'); },
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('crepes', SONS, { saute: (v = 1) => ({ vol: borne(v, .4, 1) }), tic: () => ({ vol: .6 }) });

export function creerCrepes(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#c8684a center/cover no-repeat';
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

  const IMG = { pret: false, erreur: '', obj: {}, info: null, meta: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('crepes/donnees.json?v=1').then((r) => r.json()), fetch('crepes/objets.json?v=1').then((r) => r.json()), metaAnim('crepes')])
      .then(([d, o, m]) => {
        D = d; IMG.info = o; IMG.meta = m; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        if (m && m.nb && m.nb.poele_saute) I_LACHE = Math.round(m.nb.poele_saute * .36);
        fond.style.backgroundImage = 'url(crepes/fond.jpg?v=1)';
        const noms = ['crepe_drapee', 'crepe_plate', 'gueridon', ...Array.from({ length: 16 }, (_, k) => 'crepe_' + String(k).padStart(2, '0'))];
        return Promise.all([image('crepes/fond.jpg?v=1'), ...noms.map((n) => image(`crepes/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; }))]);
      }).then(() => { IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images de la crêperie introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', etape: '', tE: 0, t: 0, manches: 5, manche: 0, zone: ZONES[0], texte: null, bulles: [], tTic: 0, fumee: [] };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0;
  const salle = $('#cr-salle'), aideClavier = $('#cr-souris');
  const touches = new Set();
  let chargeClavier = 0, tChargeClavier = 0;

  function nouveauP(j) {
    return { j, slot: j.slot, nom: j.nom, x: 0, pts: 0, pile: 0, geste: 'attente', tG: 0, cr: null, sur_tete: false, res: null,
      st: { parfaits: 0, zones: 0, ratees: 0, plafond: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  function placer() {
    const n = P_.length, esp = n <= 2 ? 3.0 : 2.5;
    P_.forEach((P, i) => { P.x = (i - (n - 1) / 2) * esp - .35; });
  }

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
    if (P && S.phase === 'jeu') { P.parti = true; if (!P_.some((Q) => !Q.parti)) { terminer(); return; } verifierFin(); }
    else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes();
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#cr-go').disabled = !n;
    $('#cr-format').textContent = !n ? 'En attente des joueurs…' : `${n} joueur${n > 1 ? 's' : ''} · ${S.manches} manches`;
  }
  function etatCrepe(P) {
    if (!P.cr) return P.res ? 'fini' : 'poele';
    return P.cr.etat;
  }
  function ecran(j) {
    const P = pDe(j);
    return {
      t: 'ecran', jeu: 'crepes', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      pts: P ? P.pts : 0, manche: S.manche, manches: S.manches, zone: S.zone, nomZone: NOMS_ZONE(S.zone),
      crepe: P ? etatCrepe(P) : 'poele', res: P ? P.res : null, pile: P ? P.pile : 0,
      reste: S.etape === 'lancer' ? Math.max(0, Math.ceil(T_LANCER - S.tE)) : 0,
      classement: [...P_].sort((a, b) => b.pts - a.pts).map((Q) => ({ nom: Q.nom, slot: Q.slot, pts: Q.pts })),
    };
  }
  function majManettes() { joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle(); }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'cr', ev, ...x }); };

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length || !D) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.slice(0, 4).map(nouveauP); placer();
    S.phase = 'jeu'; S.manche = 0; S.bulles = [];
    nouvelleManche();
  }
  function etape(e) { S.etape = e; S.tE = 0; majManettes(); }
  function nouvelleManche() {
    S.manche++;
    // une zone différente à chaque manche ; la dernière est toujours la plus haute
    S.zone = S.manche === S.manches ? [3.6, 4.6] : ZONES[(S.manche - 1 + Math.floor(Math.random() * 3)) % ZONES.length];
    for (const P of P_) { P.cr = null; P.res = null; P.geste = 'attente'; P.tG = 0; }
    S.texte = { txt: S.manche === S.manches ? 'DERNIÈRE MANCHE !' : `MANCHE ${S.manche}`, sous: `${NOMS_ZONE(S.zone)} : visez la zone dorée`, c: '#ffd21a', t: 0 };
    etape('annonce');
  }
  // le geste du joueur : force de 0 à 1
  function lancer(P, force) {
    if (S.etape !== 'lancer' || P.cr || P.res || P.parti) return;
    force = borne(force, 0, 1);
    P.geste = 'saute'; P.tG = 0;
    // la vitesse de départ : de quelques dizaines de centimètres au plafond
    const v = 2.4 + force * 8.4;
    P.cr = { etat: 'part', v0: v, h: 0, t: 0, z0: 0, tVol: 2 * v / GRAV, pic: v * v / (2 * GRAV), tAtt: null, dx: rnd(-.15, .15), colle: false, tombe: 0 };
    const c = P.cr;
    const z_plafond = D.plafond - zPoele(P);
    if (c.pic > z_plafond) { c.colle = true; c.pic = z_plafond; c.tVol = Math.sqrt(2 * z_plafond / GRAV) * 1.0 + .05; }
    // des demi-tours entiers : elle retombe toujours à plat si on la rattrape bien
    c.demi = Math.max(1, Math.round(c.tVol * TOURS_S * 2));
    signal(P, 'part', {});
    majManettes();
  }
  // le moment où le joueur appuie sur RATTRAPER, jugé ici à la réception (moins le temps du réseau pour un téléphone)
  const LATENCE = .08;
  function rattraper(P, clavier) {
    const c = P.cr; if (!c || c.tAtt !== null || c.colle || !['vol', 'part'].includes(c.etat)) return;
    const ecart = (c.etat === 'part' ? -c.tVol : c.t - c.tVol) - (clavier ? 0 : LATENCE);
    c.tAtt = ecart;
    if (ecart < -CORRECT) c.trop = true;                         // bien trop tôt : la poêle descend avant qu'elle arrive
    else if (c.etat === 'vol' && c.t >= c.tVol) atterrit(P);     // un peu en retard : elle tombait déjà, on la rattrape
  }
  function zPoele(P) { return .62; }
  function atterrit(P) {
    const c = P.cr; if (!c) return;
    const e = c.tAtt;
    if (c.colle) return;
    let pts = 0; const lignes = [];
    const [z0, z1] = S.zone, h = c.pic;
    if (e === null || c.trop || Math.abs(e) > CORRECT) {
      c.etat = 'tombe'; c.t2 = 0; c.hT = Math.min(0, c.h); P.st.ratees++;
      P.res = { pts: 0, txt: e === null ? 'PAS RATTRAPÉE !' : e < 0 ? 'TROP TÔT !' : 'TROP TARD !' };
      S.bulles.push({ x: P.x, z: 2.2, txt: P.res.txt, c: '#ff6a5a', t: 0 });
      SONS.rate(); signal(P, 'rate', {});
    } else {
      const parfait = Math.abs(e) <= PARFAIT;
      const dansZone = h >= z0 && h <= z1, pres = !dansZone && h >= z0 - .45 && h <= z1 + .45;
      pts = (dansZone ? 3 : pres ? 1 : 0) + (parfait ? 2 : 1);
      if (dansZone) P.st.zones++;
      if (parfait) P.st.parfaits++;
      P.pts += pts; P.pile++; c.etat = 'pose'; c.h = 0; P.geste = 'recoit'; P.tG = 0;
      const txt = dansZone && parfait ? 'PARFAIT !' : dansZone ? 'DANS LA ZONE !' : parfait ? 'BIEN RATTRAPÉE !' : 'RATTRAPÉE';
      P.res = { pts, txt };
      S.bulles.push({ x: P.x, z: 2.2, txt: `${txt} +${pts}`, c: dansZone && parfait ? '#ffd21a' : '#fff', t: 0 });
      SONS.pose(); if (dansZone && parfait) SONS.parfait();
      signal(P, 'pose', { pts, parfait, zone: dansZone });
    }
    majManettes();
    verifierFin();
  }
  function verifierFin() {
    if (S.etape !== 'lancer' && S.etape !== 'vol') return;
    if (P_.every((P) => P.parti || (P.res && (!P.cr || ['pose', 'sol', 'tete'].includes(P.cr.etat))))) { etape('bilan'); }
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    const classe = [...P_].sort((a, b) => b.pts - a.pts || b.pile - a.pile), champion = classe[0];
    SON.fanfare(); SON.bravo();
    if (champion) for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#f2cc84', '#e8433a', COULEURS[champion.slot]]), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'LA CRÊPERIE FERME !', c: '#ffd21a', t: 0 };
    P_.forEach((P) => { P.geste = P === champion ? 'joie' : 'attente'; P.tG = 0; });
    majManettes();
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const lignes = classe.map((P) => {
        const det = `${P.pile} crêpe${P.pile > 1 ? 's' : ''} rattrapée${P.pile > 1 ? 's' : ''} · ${P.st.zones} dans la zone`;
        if (P.j && joueurs.includes(P.j)) {
          const rang = classe.indexOf(P) + 1;
          hote.envoyer(P.j, { t: 'resultat', rang, texte: rang === 1 ? `Maître crêpier avec ${P.pts} points !` : `${P.pts} points · ${det}` });
        }
        return { j: P.j, valeur: P.pts, affiche: `${P.pts} pts`, detail: det, nom: P.nom, slot: P.slot };
      });
      if (lignes.length && champion) hote.afficherFin(`${champion.nom} gagne !`, lignes, demarrer);
    }, 2600);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    // le clavier : espace maintenu pour doser, lâché pour lancer ; espace pour rattraper
    if (S.etape === 'annonce' && S.tE > 2.6) { etape('lancer'); S.texte = { txt: 'FAITES SAUTER !', c: '#ffd21a', t: 0 }; }
    if (S.etape === 'lancer') {
      const reste = T_LANCER - S.tE;
      if (reste < 4 && P_.some((P) => !P.cr && !P.res && !P.parti)) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (reste <= 0) {
        for (const P of P_) if (!P.cr && !P.res && !P.parti) { P.res = { pts: 0, txt: 'TROP TARD' }; S.bulles.push({ x: P.x, z: 2.2, txt: 'TROP TARD !', c: '#ff6a5a', t: 0 }); }
        majManettes(); verifierFin();
      }
    }
    for (const P of P_) {
      P.tG += dt;
      const c = P.cr; if (!c) continue;
      if (c.etat === 'part') {
        // le geste de la poêle : la crêpe décolle à l'image I_LACHE
        if (P.tG >= T_SAUTE * I_LACHE / Math.max(1, nbImages('poele_saute'))) {
          c.etat = 'vol'; c.t = 0; SONS.saute(Math.min(1, c.v0 / 8));
          signal(P, 'vol', { t: +c.tVol.toFixed(2), colle: c.colle }); majManettes();
        }
      } else if (c.etat === 'vol') {
        c.t += dt;
        if (c.colle) {
          if (c.t >= c.tVol / 2 + .02) { c.etat = 'plafond'; c.t2 = 0; P.st.plafond++; SONS.colle(); S.bulles.push({ x: P.x, z: 2.2, txt: 'COLLÉE AU PLAFOND !', c: '#ff6a5a', t: 0 }); P.res = { pts: 0, txt: 'Collée au plafond…' }; signal(P, 'colle', {}); majManettes(); }
        } else {
          c.h = c.v0 * c.t - GRAV * c.t * c.t / 2;
          // rattrapée à l'avance : elle se pose à l'arrivée ; sinon on attend la fin de la fenêtre de retard
          if (c.t >= c.tVol && c.tAtt !== null) atterrit(P);
          else if (c.t >= c.tVol + CORRECT) atterrit(P);
        }
      } else if (c.etat === 'plafond') {
        c.t2 += dt;
        if (c.t2 > 1.6) { c.etat = 'chute_tete'; c.t2 = 0; }
      } else if (c.etat === 'chute_tete') {
        c.t2 += dt;
        const zt = D.plafond - zPoele(P), hT = 1.35 - zPoele(P);
        c.h = zt - GRAV * c.t2 * c.t2 / 2;
        if (c.h <= hT) { c.h = hT; c.etat = 'tete'; P.sur_tete = true; SONS.rate(); S.bulles.push({ x: P.x, z: 2.2, txt: 'SUR LA TÊTE !', c: '#ffd21a', t: 0 }); majManettes(); verifierFin(); }
      } else if (c.etat === 'tombe') {
        c.t2 += dt;
        c.h = (c.hT || 0) - GRAV * c.t2 * c.t2 / 2 - c.t2 * 1.5;
        if (c.h <= -zPoele(P)) { c.h = -zPoele(P); c.etat = 'sol'; verifierFin(); }
      }
    }
    if (S.etape === 'bilan' && S.tE > 2.6) {
      P_.forEach((P) => { P.sur_tete = false; });
      if (S.manche >= S.manches) { terminer(); return; }
      nouvelleManche();
    }
    S.tMaj = (S.tMaj || 0) - dt;
    if (S.tMaj <= 0) { S.tMaj = 1; majManettes(); }
    animer(dt);
  }
  function animer(dt) {
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 2);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 2.4) S.texte = null; }
    // la vapeur des billigs, au fond
    if (Math.random() < dt * 6) S.fumee.push({ x: pick([-3.2, -1.1, 1.1, 3.2]) + rnd(-.15, .15), z: 1.05, t: 0, r: rnd(.06, .12) });
    for (const f of S.fumee) { f.t += dt; f.z += dt * .35; f.x += Math.sin(f.t * 2 + f.r * 40) * dt * .08; }
    S.fumee = S.fumee.filter((f) => f.t < 2.4);
  }
  const nbImages = (geste) => (IMG.meta && IMG.meta.nb[geste]) || 1;

  // ----- dessin -----
  function objet(nom, x, y, z, k = 1, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const p = proj(x, y, z), s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha;
    g.drawImage(im, p.x - inf.ax * s, p.y - inf.ay * s, im.width * s, im.height * s);
    g.globalAlpha = 1;
  }
  function objetEcran(nom, x, y, k, alpha = 1) {
    const im = IMG.obj[nom], inf = IMG.info && IMG.info[nom]; if (!im || !inf) return;
    const s = D.ppu * ech / inf.ppu * k;
    g.globalAlpha = alpha;
    g.drawImage(im, x - inf.ax * s, y - inf.ay * s, im.width * s, im.height * s);
    g.globalAlpha = 1;
  }
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1, a = (n) => (d.nb[n] ? n : null);
    let anim = 'poele_attente', fr = (S.t / 1.6 + P.slot / 4) % 1 * nb('poele_attente');
    if (P.geste === 'saute' && a('poele_saute') && P.tG < T_SAUTE) { anim = 'poele_saute'; fr = Math.min(nb('poele_saute') - 1, P.tG / T_SAUTE * nb('poele_saute')); }
    else if (P.geste === 'recoit' && a('poele_recoit') && P.tG < T_RECOIT) { anim = 'poele_recoit'; fr = Math.min(nb('poele_recoit') - 1, P.tG / T_RECOIT * nb('poele_recoit')); }
    else if (P.geste === 'joie' && a('joie')) { anim = 'joie'; fr = (S.t / .9) % 1 * nb('joie'); }
    return `${anim}_0_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  // la poêle à l'écran pour l'image du personnage (mesurée au rendu), sinon une position par défaut
  function poele(P, d, nomImg) {
    const p = proj(P.x, D.y, 0), u = D.ppu * ech * d.f, m = d.main && d.main[nomImg];
    if (m) {
      const k = D.ppu * ech * d.f / d.px_par_unite;   // comme le personnage : des pixels de la bibliothèque à l'écran
      return { x: p.x + (m[0] - d.ax) * k, y: p.y + (m[1] - d.ay) * k, s: 1 };
    }
    return { x: p.x - .45 * D.ppu * ech, y: p.y - 1.0 * D.ppu * ech, s: 1 };
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, nomImg = cadre(P, d), c = pl.c[nomImg];
    const p = proj(P.x, D.y, 0);
    // un tapis de la couleur du joueur sous ses pieds
    g.save(); g.globalAlpha = P.parti ? .3 : .9; g.fillStyle = COULEURS[P.slot];
    g.beginPath(); g.ellipse(p.x, p.y, p.k * .55, p.k * .55 * S35, 0, 0, TAU); g.fill();
    g.globalAlpha = .5; g.strokeStyle = '#fff'; g.lineWidth = Math.max(2, p.k * .012); g.stroke(); g.restore();
    if (c) {
      const [sx, sy, sw, sh, ddx, ddy, pg] = c;
      const s = D.ppu * ech * d.f / d.px_par_unite;
      g.globalAlpha = P.parti ? .35 : 1;
      g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (ddx - d.ax) * s, p.y + (ddy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
      g.globalAlpha = 1;
    }
    // la crêpe : dans la poêle, en vol, au plafond, sur la tête ou par terre
    const po = poele(P, d, nomImg), cr = P.cr, k = po.s * 1.02;
    const dansPoele = !cr || cr.etat === 'part' || cr.etat === 'pose';
    if (dansPoele) objetEcran('crepe_plate', po.x, po.y - p.k * .004, k);
    return { po, k };
  }
  function dessinerVol(P, po, k) {
    const cr = P.cr; if (!cr) return;
    const p = proj(P.x, D.y, 0), z = p.k * C35;
    if (cr.etat === 'vol') {
      const a = cr.t / cr.tVol * cr.demi * Math.PI;
      const i = ((Math.round(a / TAU * 16) % 16) + 16) % 16;
      objetEcran('crepe_' + String(i).padStart(2, '0'), po.x + cr.dx * p.k * cr.t / cr.tVol * 0, po.y - cr.h * z, k);
    } else if (cr.etat === 'plafond') {
      const y = po.y - (D.plafond - zPoele(P)) * z;
      // une petite tache de beurre autour, et la crêpe qui gondole
      g.fillStyle = 'rgba(240,200,120,.35)'; g.beginPath(); g.ellipse(po.x, y, p.k * .28, p.k * .08, 0, 0, TAU); g.fill();
      objetEcran('crepe_08', po.x, y + Math.sin(cr.t2 * 9) * 2, k * 1.05);
    } else if (cr.etat === 'chute_tete') {
      objetEcran('crepe_drapee', po.x, po.y - cr.h * z, k);
    } else if (cr.etat === 'tombe' || cr.etat === 'sol') {
      const dx = cr.etat === 'sol' ? .4 : Math.min(.4, cr.t2 * 1.2);
      objetEcran(cr.etat === 'sol' ? 'crepe_drapee' : 'crepe_04', po.x + dx * p.k * .5, po.y - cr.h * z, k);
    }
  }
  function dessinerTete(P) {
    if (!P.sur_tete && !(P.cr && P.cr.etat === 'tete')) return;
    const t = proj(P.x, D.y, 1.32);
    objetEcran('crepe_drapee', t.x, t.y, (IMG.meta ? IMG.meta.f : .8) * 1.1);
  }
  function dessinerPile(P) {
    const x = P.x + 1.0, y = D.y + .15;
    objet('gueridon', x, y, 0, 1);
    for (let i = 0; i < P.pile; i++) objet('crepe_plate', x + Math.sin(i * 2.3) * .012, y, .67 + i * .018, .95);
    if (P.pile) {
      const t = proj(x, y, .9 + P.pile * .018), fs = Math.max(12, t.k * .1);
      g.font = `${fs}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = fs * .3; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText('×' + P.pile, t.x, t.y);
      g.fillStyle = '#fff'; g.fillText('×' + P.pile, t.x, t.y);
    }
  }
  // la zone dorée : une bande lumineuse à la bonne hauteur au-dessus des poêles
  function dessinerZone() {
    if (S.phase !== 'jeu') return;
    const [z0, z1] = S.zone, zp = zPoele();
    const a = proj(0, D.y, zp + z1), b = proj(0, D.y, zp + z0);
    const pul = .25 + .08 * Math.sin(S.t * 4);
    const gr = g.createLinearGradient(0, a.y, 0, b.y);
    gr.addColorStop(0, `rgba(255,210,26,${pul * .6})`); gr.addColorStop(.5, `rgba(255,226,120,${pul})`); gr.addColorStop(1, `rgba(255,210,26,${pul * .6})`);
    g.fillStyle = gr; g.fillRect(0, a.y, W, b.y - a.y);
    g.strokeStyle = 'rgba(255,210,26,.9)'; g.lineWidth = Math.max(2, H * .003); g.setLineDash([H * .02, H * .012]);
    g.beginPath(); g.moveTo(0, a.y); g.lineTo(W, a.y); g.moveTo(0, b.y); g.lineTo(W, b.y); g.stroke(); g.setLineDash([]);
    const u = H / 100;
    g.font = `${u * 2.6}px 'Lilita One', sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.lineWidth = u * .6; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round';
    g.strokeText('ZONE DORÉE', u * 2, (a.y + b.y) / 2); g.fillStyle = '#ffd21a'; g.fillText('ZONE DORÉE', u * 2, (a.y + b.y) / 2);
  }
  function fumee() {
    for (const f of S.fumee) {
      const p = proj(f.x, 3.6, f.z), r = p.k * (f.r + f.t * .12), a = Math.max(0, .22 * (1 - f.t / 2.4));
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    }
  }
  function etiquettes() {
    for (const P of P_) {
      const p = proj(P.x, D.y, -.12), fs = Math.max(13, Math.min(26, p.k * .085));
      const txt = S.phase === 'salle' ? P.nom : `${P.nom} · ${P.pts}`;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.1;
      g.globalAlpha = P.parti ? .5 : 1;
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(p.x - tw / 2, p.y + fs * .3, tw, fs * 1.45, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y + fs * 1.03);
      g.globalAlpha = 1;
      // le signe « à vous ! » au-dessus de ceux qui n'ont pas encore lancé
      if (S.etape === 'lancer' && !P.cr && !P.res && !P.parti) {
        const t = proj(P.x, D.y, 1.75 + Math.sin(S.t * 5) * .05), r = t.k * .05;
        g.fillStyle = '#ffd21a'; g.strokeStyle = '#1a0f33'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(t.x - r, t.y - r); g.lineTo(t.x + r, t.y - r); g.lineTo(t.x, t.y + r * .7); g.closePath(); g.fill(); g.stroke();
      }
    }
  }
  function bulles() {
    for (const b of S.bulles) {
      if (b.t < 0) continue;
      const p = proj(b.x, D.y, b.z), u = H / 100, a = Math.min(1, (2 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 3.6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .9; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  function bandeau() {
    if (S.phase === 'salle') return;
    const u = H / 100;
    const txt = S.phase === 'fin' ? 'FIN' : `MANCHE ${S.manche} / ${S.manches}`;
    g.font = `${u * 3.6}px 'Lilita One', sans-serif`;
    const tw = g.measureText(txt).width + u * 5;
    g.fillStyle = 'rgba(30,20,40,.8)'; g.beginPath(); g.roundRect(W / 2 - tw / 2, u * 1.5, tw, u * 6, u * 3); g.fill();
    g.fillStyle = '#ffd21a'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, W / 2, u * 4.5);
    if (S.etape === 'lancer') {
      const r = Math.max(0, Math.ceil(T_LANCER - S.tE));
      g.font = `800 ${u * 2}px Nunito, sans-serif`; g.fillStyle = '#fff'; g.fillText(`${r} s pour lancer`, W / 2, u * 9.6);
    }
    const n = P_.length, larg = u * 19, esp = u * 1.4;
    P_.forEach((P, i) => {
      const gauche = i < Math.ceil(n / 2), rang = gauche ? i : i - Math.ceil(n / 2);
      const x = gauche ? W / 2 - tw / 2 - esp - (rang + 1) * (larg + esp) + esp : W / 2 + tw / 2 + esp + rang * (larg + esp), y = u * 1.5, h = u * 6;
      g.globalAlpha = P.parti ? .45 : 1;
      g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.roundRect(x, y, larg, h, u * 1.6); g.fill();
      g.fillStyle = COULEURS[P.slot]; g.beginPath(); g.roundRect(x, y, u * 10, h, [u * 1.6, 0, 0, u * 1.6]); g.fill();
      g.fillStyle = '#fff'; g.font = `800 ${u * 1.8}px Nunito, sans-serif`; g.textAlign = 'center'; g.fillText(P.nom.slice(0, 9), x + u * 5, y + h / 2);
      g.fillStyle = '#2a1a10'; g.font = `${u * 3}px 'Lilita One', sans-serif`; g.fillText(P.pts, x + u * 14.5, y + h / 2 + u * .2);
      g.globalAlpha = 1;
    });
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'La crêperie ouvre…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (2.4 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .38); g.scale(k, k);
      g.font = `${u * 9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0);
      if (t.sous) {
        g.font = `${u * 3.6}px 'Lilita One', sans-serif`; g.lineWidth = u * .8; g.strokeText(t.sous, 0, u * 8);
        g.fillStyle = '#fff'; g.fillText(t.sous, 0, u * 8);
      }
      g.restore();
    }
  }
  function effets(dt) {
    for (const c of confettis) { c.vy += 1400 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.vx *= .99; c.r += c.vr * dt; c.t -= dt; }
    for (let i = confettis.length - 1; i >= 0; i--) if (confettis[i].t <= 0) confettis.splice(i, 1);
    for (const c of confettis) { g.save(); g.translate(c.x, c.y); g.rotate(c.r); g.fillStyle = c.c; g.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); g.restore(); }
  }
  function scene() {
    const r = Math.min(devicePixelRatio || 1, 2);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.clearRect(0, 0, W, H);
    if (!IMG.pret || !D) return;
    fumee();
    dessinerZone();
    const vols = [];
    for (const P of P_) dessinerPile(P);
    for (const P of P_) { const v = dessinerP(P); if (v) vols.push([P, v]); }
    for (const P of P_) dessinerTete(P);
    for (const [P, v] of vols) dessinerVol(P, v.po, v.k);
    etiquettes();
    bulles();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; for (const P of P_) P.tG += dt; animer(dt); }
    if (chargeClavier) tChargeClavier += dt;
    scene();
    bandeau();
    titres();
    jaugeClavier();
    effets(dt);
  }
  // au clavier : la jauge de force monte et descend tant qu'on tient espace
  const forceClavier = () => .5 - .5 * Math.cos(tChargeClavier * Math.PI / .9);
  function jaugeClavier() {
    const P = P_.find((Q) => Q.j && Q.j.souris);
    if (!P || !chargeClavier) return;
    const p = proj(P.x - .7, D.y, 1.0), h = p.k * .9, w = p.k * .08, f = forceClavier();
    g.fillStyle = 'rgba(20,10,30,.8)'; g.fillRect(p.x - w / 2, p.y - h, w, h);
    g.fillStyle = '#ffd21a'; g.fillRect(p.x - w / 2, p.y - h * f, w, h * f);
  }
  function vitrine() {
    P_ = joueurs.slice(0, 4).map(nouveauP); placer();
  }

  // ----- boutons télé, clavier -----
  $('#cr-go').onclick = demarrer;
  document.querySelectorAll('#cr-salle [data-manches]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#cr-salle [data-manches]').forEach((x) => x.classList.toggle('on', x === b));
    S.manches = +b.dataset.manches; majSalle();
  });
  addEventListener('keydown', (e) => {
    if (!actif || e.code !== 'Space') return;
    e.preventDefault();
    const P = P_.find((Q) => Q.j && Q.j.souris); if (!P || e.repeat) return;
    if (S.etape === 'lancer' && !P.cr && !P.res) { chargeClavier = 1; tChargeClavier = 0; }
    else if (P.cr && P.cr.etat === 'vol') rattraper(P, true);
  });
  addEventListener('keyup', (e) => {
    if (!actif || e.code !== 'Space' || !chargeClavier) return;
    const P = P_.find((Q) => Q.j && Q.j.souris);
    chargeClavier = 0; if (P) lancer(P, forceClavier());
  });

  return {
    id: 'crepes',
    debug: { S, IMG, proj, get P() { return P_; }, lancer, rattraper, CORRECT },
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
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle';
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      const P = pDe(j);
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      if (!P || S.phase !== 'jeu') return;
      if (d.t === 'saute') lancer(P, +d.f || 0);
      else if (d.t === 'attrape') rattraper(P, false);
    },
  };
}
