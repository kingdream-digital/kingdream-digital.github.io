// PIZZERIA PANIQUE : un jeu en équipe. Les commandes arrivent sur la télé (le rail des tickets) ; chaque
// joueur tient un ou plusieurs postes sur son téléphone : PÂTE (étaler au rouleau), SAUCE ET FROMAGE
// (étaler la sauce du doigt, râper le fromage), GARNITURE (poser les ingrédients de la commande), FOUR
// (enfourner, puis sortir la pizza quand elle est dorée). Une pizza bien faite rapporte un pourboire ;
// un client qui attend trop s'en va, une pizza oubliée au four brûle.
//   1 joueur : les 4 postes ; 2 : pâte + sauce / garniture + four ; 3 : pâte / sauce + garniture / four ; 4 : un poste chacun.
import { $, COULEURS, rnd, pick, SON, audio, habiller } from './commun.js?v=12';
import { plancheDe, metaAnim } from './perso.js?v=14';

const TAU = Math.PI * 2;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); };

const PERSO = { jeu: 'pizza' };
const POSTES = ['PÂTE', 'SAUCE', 'GARNITURE', 'FOUR'];
const REPARTITION = { 1: [[0, 1, 2, 3]], 2: [[0, 1], [2, 3]], 3: [[0], [1, 2], [3]], 4: [[0], [1], [2], [3]] };
const GARNITURES = ['basilic', 'jambon', 'champignon', 'poivron', 'olive', 'chorizo', 'oignon', 'ananas'];
const NOMS_G = { basilic: 'Basilic', jambon: 'Jambon', champignon: 'Champignons', poivron: 'Poivrons', olive: 'Olives', chorizo: 'Chorizo', oignon: 'Oignons', ananas: 'Ananas' };
const RECETTES = [
  { nom: 'MARGHERITA', sauce: 'tomate', g: ['basilic'] },
  { nom: 'REINE', sauce: 'tomate', g: ['jambon', 'champignon'] },
  { nom: 'CHORIZO', sauce: 'tomate', g: ['chorizo', 'oignon'] },
  { nom: 'HAWAÏENNE', sauce: 'tomate', g: ['jambon', 'ananas'] },
  { nom: 'BIANCA', sauce: 'creme', g: ['champignon', 'oignon'] },
  { nom: 'VÉGÉTARIENNE', sauce: 'tomate', g: ['poivron', 'champignon', 'olive'] },
  { nom: 'FORESTIÈRE', sauce: 'creme', g: ['champignon', 'jambon', 'olive'] },
  { nom: 'PIQUANTE', sauce: 'tomate', g: ['chorizo', 'poivron', 'olive'] },
];
const PIECES = 3;                       // morceaux de chaque garniture demandée
const R_PIZZA = .3;                     // rayon d'une pizza (mètres)
const T_CUISSON = 9;                    // secondes pour être dorée (cuisson 1)
const BRULE = 1.35, CARBONISE = 1.7;
const INTERVALLE = [0, 25, 20, 16, 14]; // un nouveau client toutes les … secondes, selon le nombre de joueurs
const MAX_TICKETS = 6;
const VITESSE = 3.2;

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
  ticket: () => { sonOsc(1568, 1568, .1, .12, 'sine'); sonOsc(2093, 2093, .08, .25, 'sine', .1); },      // la sonnette du comptoir
  passe: () => sonBruit(900, .7, .2, .12),
  four: () => { sonBruit(300, .5, .3, .5, 'lowpass'); },
  sert: () => { [1047, 1319, 1568, 2093].forEach((f, i) => sonOsc(f, f, .08, .2, 'triangle', i * .06)); },
  brule: () => { for (let i = 0; i < 4; i++) sonOsc(2400, 2400, .07, .12, 'square', i * .25); },        // le détecteur de fumée
  parti: () => { sonOsc(400, 200, .1, .4, 'triangle'); },
  poser: () => sonBruit(2200, 1.2, .12, .06),
  tic: () => sonOsc(1400, 1400, .06, .04, 'square'),
};
habiller('pizza', SONS, { poser: () => ({ vol: .7 }), tic: () => ({ vol: .6 }) });

export function creerPizza(hote) {
  const fond = document.createElement('div');
  fond.style.cssText = 'position:fixed;inset:0;display:none;background:#5a2a1a center/cover no-repeat';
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

  const IMG = { pret: false, erreur: '', obj: {}, info: null };
  let chargement = null;
  const image = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error(src)); i.src = src; });
  function charger() {
    if (chargement) return chargement;
    chargement = Promise.all([fetch('pizza/donnees.json?v=1').then((r) => r.json()), fetch('pizza/objets.json?v=1').then((r) => r.json()), metaAnim('pizza')])
      .then(([d, o]) => {
        D = d; IMG.info = o; S35 = Math.sin(d.elev * Math.PI / 180); C35 = Math.cos(d.elev * Math.PI / 180); taille();
        fond.style.backgroundImage = 'url(pizza/fond.jpg?v=1)';
        const noms = ['pate_boule', 'pate', 'croute', 'croute_brulee', 'sauce_tomate', 'sauce_creme', 'fromage', 'fromage_fondu', 'devant', ...GARNITURES.map((n) => 'g_' + n)];
        return Promise.all([image('pizza/fond.jpg?v=1'), ...noms.map((n) => image(`pizza/${n}.webp?v=1`).then((i) => { IMG.obj[n] = i; }))]);
      }).then(() => { IMG.pret = true; })
      .catch((e) => { IMG.erreur = 'Images de la pizzeria introuvables (' + e.message + ')'; chargement = null; });
    return chargement;
  }

  // ----- état -----
  const S = { phase: 'salle', etape: '', t: 0, tE: 0, duree: 180, reste: 180, tickets: [], pizzas: [], four: [null, null, null],
    caisse: 0, servies: 0, parfaites: 0, brulees: 0, partis: 0, nId: 1, prochain: 0, bulles: [], texte: null, fumee: [], tTic: 0 };
  const joueurs = [];
  let P_ = [];
  const confettis = [];
  let actif = false, raf = 0, dernier = 0, sale = false, tEnvoi = 0;
  const salle = $('#pz-salle'), aideClavier = $('#pz-souris');

  const xPoste = (i) => (!D ? 0 : i < 3 ? D.postes_x[i] : D.x_fournier);
  function nouveauP(j) {
    return { j, slot: j.slot, nom: j.nom, postes: [], x: 0, vx: 0, a: Math.PI, fr: 0, anim: 'attente', tA: 0, cible: 0,
      st: { pates: 0, sauces: 0, garnies: 0, cuites: 0 } };
  }
  const pDe = (j) => P_.find((P) => P.j === j);
  function repartir() {
    const actifs = P_.filter((P) => !P.parti), n = Math.min(4, actifs.length) || 1, rep = REPARTITION[n];
    actifs.forEach((P, i) => { P.postes = rep[i] || []; });
    P_.filter((P) => P.parti).forEach((P) => { P.postes = []; });
    for (const P of actifs) { P.cible = xPoste(P.postes[0] ?? 0); if (S.phase !== 'jeu') P.x = P.cible; }
  }
  const responsable = (poste) => P_.find((P) => !P.parti && P.postes.includes(poste));

  function ajout(j) {
    if (joueurs.includes(j)) return;
    joueurs.push(j);
    if (S.phase === 'salle') vitrine();
    else if (S.phase === 'jeu' && !pDe(j) && P_.length < 4) { const P = nouveauP(j); P_.push(P); repartir(); }
    majSalle(); majManettes(true);
  }
  function retrait(j) {
    const i = joueurs.indexOf(j); if (i < 0) return;
    joueurs.splice(i, 1);
    const P = pDe(j);
    if (P && S.phase === 'jeu') { P.parti = true; if (!P_.some((Q) => !Q.parti)) { terminer(); return; } repartir(); }
    else if (S.phase === 'salle') vitrine();
    majSalle(); majManettes(true);
  }
  function majSalle() {
    salle.style.display = S.phase === 'salle' ? 'flex' : 'none';
    aideClavier.style.display = S.phase === 'jeu' && joueurs.some((j) => j.souris) ? 'flex' : 'none';
    const n = joueurs.length;
    $('#pz-go').disabled = !n;
    $('#pz-format').textContent = !n ? 'En attente des cuisiniers…' : `${n} cuisinier${n > 1 ? 's' : ''} · service de ${S.duree / 60} min`;
  }

  // ----- ce que voit chaque téléphone -----
  const ticketDe = (pz) => S.tickets.find((t) => t.id === pz.ticket);
  const enAttente = (poste) => S.pizzas.filter((pz) => pz.poste === poste && !pz.four).sort((a, b) => a.id - b.id);
  function vuePizza(pz) {
    if (!pz) return null;
    const t = ticketDe(pz);
    return { id: pz.id, pate: +pz.pate.toFixed(2), sauce: pz.sauce, couv: +pz.couv.toFixed(2), fromage: +pz.fromage.toFixed(2),
      g: pz.g.map((p) => [p[0], +p[1].toFixed(3), +p[2].toFixed(3), +p[3].toFixed(2)]),
      r: t ? { nom: t.r.nom, sauce: t.r.sauce, g: t.r.g } : null };
  }
  function ecran(j) {
    const P = pDe(j);
    const postes = P ? P.postes : [];
    return {
      t: 'ecran', jeu: 'pizza', phase: S.phase, etape: S.etape, souris: !!j.souris, nb: joueurs.length,
      postes, caisse: S.caisse, servies: S.servies, reste: Math.max(0, Math.ceil(S.reste)),
      // la première pizza de chacun de mes postes, et le nombre en attente derrière
      pz: Object.fromEntries(postes.map((p) => [p, vuePizza(enAttente(p)[0])])),
      file: Object.fromEntries(postes.map((p) => [p, enAttente(p).length])),
      four: postes.includes(3) ? S.four.map((pz) => pz && { id: pz.id, c: +pz.cuisson.toFixed(2), nom: (ticketDe(pz) || { r: { nom: '?' } }).r.nom }) : null,
      tickets: S.tickets.filter((t) => t.etat === 'attente').map((t) => ({ nom: t.r.nom, reste: Math.ceil(t.reste), pris: !!t.pizza })),
    };
  }
  function majManettes(tout) {
    if (!tout) { sale = true; return; }
    sale = false; tEnvoi = S.t;
    joueurs.forEach((j) => hote.envoyer(j, ecran(j))); majSalle();
  }
  const signal = (P, ev, x) => { if (P && P.j && P.j.actif && !P.j.souris) hote.envoyer(P.j, { t: 'pz', ev, ...x }); };

  // ----- la partie -----
  function demarrer() {
    if (!joueurs.length || !D) return;
    hote.cacherFin(); confettis.length = 0;
    P_ = joueurs.slice(0, 4).map(nouveauP); repartir();
    P_.forEach((P) => { P.x = P.cible; });
    Object.assign(S, { phase: 'jeu', etape: 'annonce', tE: 0, reste: S.duree, tickets: [], pizzas: [], four: [null, null, null],
      caisse: 0, servies: 0, parfaites: 0, brulees: 0, partis: 0, prochain: 0, bulles: [], fumee: [] });
    S.texte = { txt: 'OUVERTURE !', sous: 'Les commandes arrivent sur le rail', c: '#ffd21a', t: 0 };
    majManettes(true);
  }
  function nouveauTicket() {
    const deja = S.tickets.filter((t) => t.etat === 'attente').map((t) => t.r.nom);
    // les premières commandes sont simples ; les recettes à 3 garnitures arrivent ensuite
    const choix = RECETTES.filter((r, i) => (S.servies + S.partis < 2 ? i < 4 : true) && !deja.includes(r.nom));
    const r = pick(choix.length ? choix : RECETTES);
    const patience = 75 + r.g.length * 8 + (4 - Math.min(4, P_.length)) * 6;
    S.tickets.push({ id: S.nId++, r, patience, reste: patience, pizza: null, etat: 'attente', t: 0 });
    SONS.ticket(); majManettes(true);
  }
  // la pâte arrive toute seule au poste PÂTE pour la plus ancienne commande sans pizza
  function nouvellePate() {
    if (enAttente(0).length) return;
    if (S.pizzas.length >= 6) return;
    const t = S.tickets.filter((x) => x.etat === 'attente' && !x.pizza).sort((a, b) => a.id - b.id)[0];
    if (!t) return;
    const pz = { id: S.nId++, ticket: t.id, poste: 0, pate: 0, sauce: null, couv: 0, fromage: 0, g: [], four: false, cuisson: 0, slot: -1 };
    t.pizza = pz.id; S.pizzas.push(pz); majManettes(true);
  }
  function peutPasser(pz) {
    if (pz.poste === 0) return pz.pate >= 1;
    if (pz.poste === 1) return !!pz.sauce && pz.couv >= .75 && pz.fromage >= 1;
    if (pz.poste === 2) return pz.g.length > 0;
    return false;
  }
  function vers(P, poste) { if (P) { P.cible = xPoste(poste); P.tA = 0; } }
  function action(P, d) {
    if (S.phase !== 'jeu' || S.etape !== 'service') return;
    const poste = d.p ?? { rouler: 0, sauce: 1, fromage: 1, garni: 2, enfourner: 3, sortir: 3 }[d.t];
    if (poste === undefined || !P.postes.includes(poste)) return;
    vers(P, poste);
    const pz = enAttente(poste)[0];
    if (d.t === 'rouler' && pz) {
      const avant = pz.pate; pz.pate = borne(pz.pate + borne(+d.d || 0, 0, .3), 0, 1);
      if (avant < 1 && pz.pate >= 1) { P.st.pates++; signal(P, 'pret', { p: 0 }); }
      majManettes();
    } else if (d.t === 'sauce' && pz) {
      const s = d.s === 'creme' ? 'creme' : 'tomate';
      if (pz.sauce && pz.sauce !== s) pz.couv = 0;
      pz.sauce = s; pz.couv = Math.max(pz.couv, borne(+d.c || 0, 0, 1)); majManettes();
    } else if (d.t === 'fromage' && pz && pz.sauce) {
      pz.fromage = borne(pz.fromage + .2, 0, 1); SONS.poser(); majManettes();
      if (pz.fromage >= 1 && pz.couv >= .75) signal(P, 'pret', { p: 1 });
    } else if (d.t === 'garni' && pz && GARNITURES.includes(d.g) && pz.g.length < 40) {
      // une pièce posée au hasard sur la pizza, sans trop chevaucher les autres
      let best = null;
      for (let k = 0; k < 8; k++) {
        const a = rnd(0, TAU), r = (R_PIZZA - .085) * Math.sqrt(Math.random()), x = Math.cos(a) * r, y = Math.sin(a) * r;
        const dmin = Math.min(1, ...pz.g.map((q) => Math.hypot(q[1] - x, q[2] - y)));
        if (!best || dmin > best.d) best = { x, y, d: dmin };
      }
      pz.g.push([d.g, best.x, best.y, rnd(0, TAU)]); SONS.poser(); majManettes();
    } else if (d.t === 'passer' && pz && poste < 3 && peutPasser(pz)) {
      pz.poste++; SONS.passe();
      if (poste === 1) P.st.sauces++;
      if (poste === 2) P.st.garnies++;
      const R = responsable(pz.poste); if (R && R !== P) signal(R, 'arrive', { p: pz.poste });
      majManettes(true);
    } else if (d.t === 'jeter' && pz) {
      const t = ticketDe(pz); if (t && t.pizza === pz.id) t.pizza = null;
      S.pizzas.splice(S.pizzas.indexOf(pz), 1); SON.bouh && SON.bouh(); majManettes(true);
    } else if (d.t === 'enfourner' && pz) {
      const k = S.four.indexOf(null); if (k < 0) return;
      pz.four = true; pz.slot = k; S.four[k] = pz; SONS.four(); majManettes(true);
    } else if (d.t === 'sortir') {
      const k = +d.k, pz2 = S.four[k]; if (!pz2 || pz2.cuisson < .45) return;
      S.four[k] = null; P.st.cuites++; servir(pz2, P);
    }
  }
  function evaluer(pz, t) {
    let m = 1; const notes = [];
    if (pz.sauce !== t.r.sauce) { m *= .6; notes.push('mauvaise sauce'); }
    const nb = (n) => pz.g.filter((p) => p[0] === n).length;
    for (const n of t.r.g) if (nb(n) < PIECES) { m *= nb(n) ? .8 : .55; notes.push(`pas assez de ${NOMS_G[n].toLowerCase()}`); }
    const intrus = new Set(pz.g.map((p) => p[0]).filter((n) => !t.r.g.includes(n)));
    for (const n of intrus) { m *= .8; notes.push(`${NOMS_G[n].toLowerCase()} en trop`); }
    const c = pz.cuisson;
    if (c < .8) { m *= .5; notes.push('pas assez cuite'); }
    else if (c > 1.15) { m *= .7; notes.push('bien cuite'); }
    return { m, notes };
  }
  function servir(pz, P) {
    S.pizzas.splice(S.pizzas.indexOf(pz), 1);
    const pos = { x: D.four.x, z: 2.3 };
    if (pz.cuisson >= BRULE) {
      S.brulees++; const t = ticketDe(pz); if (t && t.pizza === pz.id) t.pizza = null;
      S.bulles.push({ ...pos, txt: 'BRÛLÉE !', c: '#ff6a5a', t: 0 }); SONS.brule(); signal(P, 'brule', {});
      majManettes(true); return;
    }
    // la commande de cette pizza ; si le client est parti, celle qui lui ressemble le plus
    let t = ticketDe(pz);
    if (!t || t.etat !== 'attente') {
      const cands = S.tickets.filter((x) => x.etat === 'attente').map((x) => [x, evaluer(pz, x).m]).sort((a, b) => b[1] - a[1]);
      t = cands.length && cands[0][1] >= .5 ? cands[0][0] : null;
      if (t && t.pizza) { const autre = S.pizzas.find((q) => q.id === t.pizza); if (autre) autre.ticket = null; }
    }
    if (!t) { S.bulles.push({ ...pos, txt: "Personne n'a commandé ça…", c: '#ffb08a', t: 0 }); SONS.parti(); majManettes(true); return; }
    const { m, notes } = evaluer(pz, t);
    const pourboire = Math.max(1, Math.round((6 + 8 * t.reste / t.patience) * m));
    t.etat = 'servi'; t.t = 0; S.caisse += pourboire; S.servies++;
    const parfaite = m >= .99;
    if (parfaite) S.parfaites++;
    S.bulles.push({ ...pos, txt: `${parfaite ? 'PARFAITE ! ' : ''}+${pourboire} €`, c: parfaite ? '#ffd21a' : '#fff', t: 0 });
    if (notes.length) S.bulles.push({ x: pos.x, z: 1.9, txt: notes[0], c: '#ffb08a', t: -.3 });
    SONS.sert(); if (parfaite) SON.bravo && SON.bravo();
    for (const Q of P_) if (!Q.parti) { Q.anim = 'joie'; Q.tA = 0; }
    joueurs.forEach((j) => { const Q = pDe(j); if (Q) signal(Q, 'servi', { pourboire, parfaite }); });
    majManettes(true);
  }
  function terminer() {
    if (S.phase !== 'jeu') return;
    S.phase = 'fin'; S.etape = '';
    SON.fanfare(); SON.bravo();
    for (let i = 0; i < 160; i++) confettis.push({ x: W / 2, y: H * .35, vx: rnd(-900, 900), vy: rnd(-1100, -250), r: rnd(0, TAU), vr: rnd(-12, 12), c: pick(['#ffd21a', '#fff', '#c8282e', '#2a9a2a']), t: rnd(2, 3.4), s: rnd(6, 13) });
    S.texte = { txt: 'LE SERVICE EST FINI !', c: '#ffd21a', t: 0 };
    P_.forEach((P) => { P.anim = 'joie'; P.tA = 0; });
    majManettes(true);
    setTimeout(() => {
      if (!actif || S.phase !== 'fin') return;
      const titre = `${S.servies} pizza${S.servies > 1 ? 's' : ''} servie${S.servies > 1 ? 's' : ''} · ${S.caisse} € de pourboires`;
      const lignes = P_.map((P) => {
        const v = P.st.pates + P.st.sauces + P.st.garnies + P.st.cuites;
        const det = P.postes.map((p) => POSTES[p].toLowerCase()).join(', ') || 'parti';
        if (P.j && joueurs.includes(P.j)) hote.envoyer(P.j, { t: 'resultat', rang: 1, texte: `L'équipe a servi ${S.servies} pizza${S.servies > 1 ? 's' : ''} et gagné ${S.caisse} € !` });
        return { j: P.j, valeur: v, affiche: `${v} étape${v > 1 ? 's' : ''}`, detail: det, nom: P.nom, slot: P.slot };
      }).sort((a, b) => b.valeur - a.valeur);
      if (lignes.length) hote.afficherFin(titre, lignes, demarrer);
    }, 2600);
  }

  // ----- boucle -----
  function maj(dt) {
    S.t += dt; S.tE += dt;
    if (S.etape === 'annonce') {
      if (S.tE > 2.4) { S.etape = 'service'; S.tE = 0; S.prochain = 0; nouveauTicket(); S.prochain = 7; majManettes(true); }
    } else if (S.etape === 'service') {
      S.reste -= dt;
      S.prochain -= dt;
      const ouverts = S.tickets.filter((t) => t.etat === 'attente').length;
      if (S.prochain <= 0 && S.reste > 20) { if (ouverts < MAX_TICKETS) nouveauTicket(); S.prochain = INTERVALLE[Math.min(4, P_.filter((P) => !P.parti).length) || 1]; }
      if (!ouverts && S.reste > 20 && S.prochain > 3) S.prochain = 3;           // personne n'attend : un client arrive vite
      for (const t of S.tickets) {
        if (t.etat === 'attente') {
          t.reste -= dt;
          if (t.reste <= 0) {
            t.etat = 'parti'; t.t = 0; S.partis++;
            const pz = S.pizzas.find((q) => q.id === t.pizza); if (pz) pz.ticket = null;
            S.bulles.push({ x: -1, z: 3.6, txt: `Un client est parti (${t.r.nom})`, c: '#ff6a5a', t: 0 }); SONS.parti(); majManettes(true);
          }
        } else t.t += dt;
      }
      S.tickets = S.tickets.filter((t) => t.etat === 'attente' || t.t < 1.2);
      nouvellePate();
      // le four : la cuisson monte ; trop longtemps, la pizza brûle puis se carbonise
      for (let k = 0; k < 3; k++) {
        const pz = S.four[k]; if (!pz) continue;
        const avant = pz.cuisson; pz.cuisson += dt / T_CUISSON;
        const R = responsable(3);
        if (avant < .9 && pz.cuisson >= .9) signal(R, 'dore', { k });
        if (avant < 1.15 && pz.cuisson >= 1.15) signal(R, 'attention', { k });
        if (pz.cuisson >= BRULE && Math.random() < dt * 8) S.fumee.push({ x: D.four.x + rnd(-.3, .3), z: D.four.bouche_z + .3, t: 0, r: rnd(.1, .2), noire: true });
        if (pz.cuisson >= CARBONISE) { S.four[k] = null; S.pizzas.splice(S.pizzas.indexOf(pz), 1); S.brulees++; const t = ticketDe(pz); if (t && t.pizza === pz.id) t.pizza = null;
          S.bulles.push({ x: D.four.x, z: 2.3, txt: 'CARBONISÉE !', c: '#ff6a5a', t: 0 }); SONS.brule(); signal(R, 'brule', {}); majManettes(true); }
      }
      if (sale && S.t - tEnvoi > .12) majManettes(true);
      if (S.t - tEnvoi > .9) majManettes(true);
      if (S.reste < 10 && S.reste > 0) { S.tTic -= dt; if (S.tTic <= 0) { S.tTic = 1; SONS.tic(); } }
      if (S.reste <= 0) { terminer(); return; }
    }
    bouger(dt);
    animer(dt);
  }
  function bouger(dt) {
    for (const P of P_) {
      const dx = P.cible - P.x;
      const v = Math.abs(dx) > .05 ? Math.sign(dx) * Math.min(VITESSE, Math.abs(dx) * 6) : 0;
      P.vx = v; P.x += v * dt; P.fr += dt * Math.abs(v) * 3.2; P.tA += dt;
      if (Math.abs(v) > .3) P.a = v > 0 ? -Math.PI / 2 : Math.PI / 2;
      else P.a = Math.PI;
      if (P.anim === 'joie' && P.tA > 1.2 && S.phase === 'jeu') P.anim = 'attente';
    }
  }
  function animer(dt) {
    for (const b of S.bulles) b.t += dt;
    S.bulles = S.bulles.filter((b) => b.t < 2.2);
    if (S.texte) { S.texte.t += dt; if (S.texte.t > 2.4) S.texte = null; }
    if (D && Math.random() < dt * 3) S.fumee.push({ x: D.four.x + rnd(-.1, .1), z: D.four.bouche_z + .45, t: 0, r: rnd(.06, .1) });
    for (const f of S.fumee) { f.t += dt; f.z += dt * .4; f.x += Math.sin(f.t * 2 + f.r * 40) * dt * .1; }
    S.fumee = S.fumee.filter((f) => f.t < 2.4);
  }

  // ----- dessin -----
  // une pizza vue de dessus, posée à plat (écrasée en hauteur par la plongée)
  function dessinerPizza(pz, cx, cy, rpx, plat = S35) {
    const O = IMG.obj, I = IMG.info;
    const img = (nom, k = 1, alpha = 1) => {
      const im = O[nom], inf = I[nom]; if (!im || !inf) return;
      const s = rpx / R_PIZZA / inf.ppu * k;
      g.globalAlpha = alpha; g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s); g.globalAlpha = 1;
    };
    g.save(); g.translate(cx, cy); g.scale(1, plat);
    const c = pz.cuisson || 0;
    if (pz.pate < 1) {
      img('pate_boule', 1.25 * (1 - pz.pate), 1 - pz.pate * .7);
      if (pz.pate > .05) img('pate', .35 + .65 * pz.pate, Math.min(1, pz.pate * 2));
    } else {
      img('pate', 1, c < .5 ? 1 : Math.max(0, 1 - (c - .5) / .4));
      if (c > .5) img('croute', 1, Math.min(1, (c - .5) / .4));
      if (c > 1.1) img('croute_brulee', 1, Math.min(1, (c - 1.1) / .4));
    }
    if (pz.sauce) img('sauce_' + pz.sauce, .4 + .6 * Math.sqrt(pz.couv), Math.min(1, .3 + pz.couv));
    if (pz.fromage > 0) {
      img('fromage', .5 + .5 * pz.fromage, c > .55 ? Math.max(0, 1 - (c - .55) / .3) : Math.min(1, pz.fromage * 1.2));
      if (c > .55) img('fromage_fondu', 1, Math.min(1, (c - .55) / .3) * pz.fromage);
    }
    for (const p of pz.g) {
      const im = O['g_' + p[0]], inf = I['g_' + p[0]]; if (!im || !inf) continue;
      const s = rpx / R_PIZZA / inf.ppu;
      g.save(); g.translate(p[1] * rpx / R_PIZZA, p[2] * rpx / R_PIZZA); g.rotate(p[3]);
      g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s); g.restore();
    }
    if (c > 1.1) { g.fillStyle = `rgba(30,12,4,${Math.min(.65, (c - 1.1) * 1.3)})`; g.beginPath(); g.arc(0, 0, rpx * .96, 0, TAU); g.fill(); }
    g.restore();
  }
  const dirK = (a) => ((Math.round((a - Math.PI) / (Math.PI / 4)) % 8) + 8) % 8;
  function cadre(P, d) {
    const nb = (n) => d.nb[n] || 1, a = (n) => (d.nb[n] ? n : null);
    let anim = 'attente', fr = (S.t / 2 + P.slot / 4) % 1 * nb('attente');
    if (P.anim === 'joie' && a('joie')) { anim = 'joie'; fr = (P.tA / .9) % 1 * nb('joie'); }
    else if (Math.abs(P.vx) > .3 && a('porter')) { anim = 'porter'; fr = P.fr % nb('porter'); }
    const dirs = d.dirs[anim] || 1, k = dirs >= 8 ? dirK(P.a) : 0;
    return `${anim}_${k}_${String(Math.floor(fr) % nb(anim)).padStart(2, '0')}`;
  }
  function dessinerP(P) {
    const pl = plancheDe(PERSO.jeu, P.slot); if (!pl) return;
    const d = pl.meta, c = pl.c[cadre(P, d)]; if (!c) return;
    const p = proj(P.x, D.y, 0);
    const [sx, sy, sw, sh, ddx, ddy, pg] = c;
    const s = D.ppu * ech * d.f / d.px_par_unite;
    g.globalAlpha = P.parti ? .35 : 1;
    g.drawImage(pl.pages[pg], sx, sy, sw, sh, p.x + (ddx - d.ax) * s, p.y + (ddy - d.ay) * s, sw / pl.f * s, sh / pl.f * s);
    g.globalAlpha = 1;
  }
  function devant() {
    const im = IMG.obj.devant, inf = IMG.info.devant; if (!im || !inf) return;
    g.drawImage(im, ox + inf.x * ech, oy + inf.y * ech, im.width * ech, im.height * ech);
  }
  function pizzasComptoir() {
    const c = D.comptoir, ym = (c.y0 + c.y1) / 2;
    for (let i = 0; i < 3; i++) {
      const file = enAttente(i);
      const p = proj(D.postes_x[i], ym, c.z + .05), r = p.k * R_PIZZA * 1.12;
      if (file[0]) dessinerPizza(file[0], p.x, p.y, r);
      // les suivantes, en petit, empilées à côté
      file.slice(1, 4).forEach((pz, k) => { const q = proj(D.postes_x[i] + .62, ym + .12, c.z + .05 + k * .05); dessinerPizza(pz, q.x, q.y, r * .45); });
    }
    // celles qui attendent le four, au bout du comptoir
    enAttente(3).slice(0, 3).forEach((pz, k) => { const q = proj(c.x1 - .45, ym - .05 + k * .1, c.z + .05 + k * .04); dessinerPizza(pz, q.x, q.y, q.k * R_PIZZA * .9); });
  }
  function etiquettesPostes() {
    const c = D.comptoir, u = H / 100;
    for (let i = 0; i < 4; i++) {
      const R = responsable(i);
      const p = i < 3 ? proj(D.postes_x[i], c.y0, .8) : proj(D.four.x, D.four.y - .9, .62);
      const txt = POSTES[i] + (R ? ' · ' + R.nom : ''), fs = u * 1.9;
      g.font = `800 ${fs}px Nunito, sans-serif`;
      const tw = g.measureText(txt).width + fs * 1.2;
      g.fillStyle = R ? COULEURS[R.slot] : 'rgba(40,30,30,.7)'; g.beginPath(); g.roundRect(p.x - tw / 2, p.y - fs * .75, tw, fs * 1.5, fs * .5); g.fill();
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, p.x, p.y);
      const n = enAttente(i).length;
      if (i < 3 && n > 1) { g.fillStyle = '#ffd21a'; g.fillText(`+${n - 1}`, p.x + tw / 2 + fs, p.y); }
    }
  }
  // le four : trois cadrans au-dessus de la bouche, la pizza dedans, l'aiguille de cuisson
  function cadransFour() {
    const f = D.four;
    for (let k = 0; k < 3; k++) {
      const p = proj(f.x + (k - 1) * .62, f.y - .9, f.bouche_z + .95), r = p.k * .24;
      const pz = S.four[k];
      g.fillStyle = 'rgba(30,18,12,.85)'; g.beginPath(); g.arc(p.x, p.y, r * 1.12, 0, TAU); g.fill();
      if (pz) {
        dessinerPizza(pz, p.x, p.y, r * .82, 1);
        const c = pz.cuisson, col = c < .9 ? '#ffd21a' : c < 1.15 ? '#3ad06a' : c < BRULE ? '#ff9a2a' : '#ff3a2a';
        g.strokeStyle = col; g.lineWidth = r * .16; g.lineCap = 'round';
        g.beginPath(); g.arc(p.x, p.y, r * 1.02, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, c / BRULE)); g.stroke();
        if (c >= .9 && c < 1.15) { g.globalAlpha = .5 + .5 * Math.sin(S.t * 10); g.fillStyle = '#3ad06a'; g.font = `${r * .5}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.fillText('PRÊTE', p.x, p.y + r * 1.55); g.globalAlpha = 1; }
        else if (c >= 1.15) { g.globalAlpha = .5 + .5 * Math.sin(S.t * 14); g.fillStyle = '#ff3a2a'; g.font = `${r * .5}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.fillText('VITE !', p.x, p.y + r * 1.55); g.globalAlpha = 1; }
      } else { g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = r * .08; g.beginPath(); g.arc(p.x, p.y, r * .8, 0, TAU); g.stroke(); }
    }
    const lueur = proj(f.x, f.y - .8, f.bouche_z), a = .18 + .06 * Math.sin(S.t * 7) + .04 * Math.sin(S.t * 13);
    const gr = g.createRadialGradient(lueur.x, lueur.y, 0, lueur.x, lueur.y, lueur.k * 1.4);
    gr.addColorStop(0, `rgba(255,140,40,${a})`); gr.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(lueur.x, lueur.y, lueur.k * 1.4, 0, TAU); g.fill();
  }
  function fumee() {
    for (const f of S.fumee) {
      const p = proj(f.x, D.four.y - .6, f.z), r = p.k * (f.r + f.t * .15), a = Math.max(0, (f.noire ? .5 : .16) * (1 - f.t / 2.4));
      const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      gr.addColorStop(0, f.noire ? `rgba(40,36,34,${a})` : `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); g.fill();
    }
  }
  // le rail des tickets, en haut de l'écran
  function rail() {
    if (S.phase === 'salle') return;
    const u = H / 100, lw = Math.min(W * .135, u * 30), hw = u * 17, gap = u * 1, y0 = u * 1.2;
    const tickets = S.tickets.slice(0, MAX_TICKETS + 2);
    const x0 = u * 2;
    g.fillStyle = '#b8bcc2'; g.fillRect(0, y0 + u * .2, W, u * .8);
    tickets.forEach((t, i) => {
      const x = x0 + i * (lw + gap), fin = t.etat !== 'attente', dy = fin ? -t.t * u * 30 : 0, alpha = fin ? Math.max(0, 1 - t.t / 1.2) : 1;
      g.save(); g.globalAlpha = alpha; g.translate(x, y0 + dy);
      g.fillStyle = '#fffdf6'; g.beginPath(); g.roundRect(0, u * .6, lw, hw, u * .6); g.fill();
      g.fillStyle = '#c8282e'; g.fillRect(0, u * .6, lw, u * .9);
      g.fillStyle = '#2a1a10'; g.font = `${u * 2.2}px 'Lilita One', sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(t.r.nom, u * 1, u * 3.4, lw - u * 2);
      g.font = `800 ${u * 1.5}px Nunito, sans-serif`; g.fillStyle = t.r.sauce === 'tomate' ? '#c8282e' : '#a08a5a';
      g.fillText(t.r.sauce === 'tomate' ? '● Sauce tomate' : '● Crème', u * 1, u * 5.8);
      t.r.g.forEach((n, k) => {
        const im = IMG.obj['g_' + n]; const s = u * 3.2;
        if (im) g.drawImage(im, u * 1 + k * (s + u * .8), u * 7.2, s, s * im.height / im.width);
      });
      g.fillStyle = '#5a4a3a'; g.font = `800 ${u * 1.3}px Nunito, sans-serif`;
      g.fillText(t.r.g.map((n) => NOMS_G[n]).join(' · '), u * 1, u * 12.2, lw - u * 2);
      if (!fin) {
        const f = borne(t.reste / t.patience, 0, 1);
        g.fillStyle = '#e8e2d4'; g.fillRect(u * 1, u * 14.4, lw - u * 2, u * 1.2);
        g.fillStyle = f > .5 ? '#3ab05a' : f > .25 ? '#f2a91a' : '#e8433a'; g.fillRect(u * 1, u * 14.4, (lw - u * 2) * f, u * 1.2);
        if (f < .25) { g.globalAlpha = alpha * (.4 + .4 * Math.sin(S.t * 10)); g.strokeStyle = '#e8433a'; g.lineWidth = u * .4; g.strokeRect(0, u * .6, lw, hw); g.globalAlpha = alpha; }
        if (t.pizza) {
          const pz = S.pizzas.find((q) => q.id === t.pizza);
          if (pz) { g.fillStyle = '#2f5f9a'; g.font = `800 ${u * 1.3}px Nunito, sans-serif`; g.textAlign = 'right'; g.fillText(pz.four ? 'AU FOUR' : POSTES[pz.poste], lw - u * 1, u * 5.8); }
        }
      } else {
        g.fillStyle = t.etat === 'servi' ? '#3ab05a' : '#e8433a'; g.font = `${u * 3}px 'Lilita One', sans-serif`; g.textAlign = 'center';
        g.save(); g.translate(lw / 2, u * 9); g.rotate(-.2); g.fillText(t.etat === 'servi' ? 'SERVIE' : 'PARTI', 0, 0); g.restore();
      }
      g.restore();
    });
    // la caisse et l'horloge, à droite
    const bx = W - u * 22, by = u * 1.8;
    g.fillStyle = 'rgba(30,20,16,.85)'; g.beginPath(); g.roundRect(bx, by, u * 20, u * 15, u * 2); g.fill();
    g.fillStyle = '#ffd21a'; g.font = `${u * 4.6}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(`${S.caisse} €`, bx + u * 10, by + u * 4);
    const r = Math.max(0, Math.ceil(S.reste));
    g.fillStyle = r <= 10 ? '#ff6a5a' : '#fff'; g.font = `${u * 3.4}px 'Lilita One', sans-serif`;
    g.fillText(`${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`, bx + u * 10, by + u * 8.6);
    g.fillStyle = '#e8dccc'; g.font = `800 ${u * 1.5}px Nunito, sans-serif`;
    g.fillText(`${S.servies} servie${S.servies > 1 ? 's' : ''} · ${S.brulees} brûlée${S.brulees > 1 ? 's' : ''}`, bx + u * 10, by + u * 12.4);
  }
  function bulles() {
    for (const b of S.bulles) {
      if (b.t < 0) continue;
      const p = proj(b.x, D.y, b.z), u = H / 100, a = Math.min(1, (2.2 - b.t) * 3), y = p.y - b.t * u * 4;
      g.globalAlpha = a; g.font = `${u * 3.4}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * .9; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(b.txt, p.x, y);
      g.fillStyle = b.c; g.fillText(b.txt, p.x, y); g.globalAlpha = 1;
    }
  }
  function titres() {
    const u = H / 100;
    if (!IMG.pret) {
      g.fillStyle = '#fff'; g.font = `800 ${u * 3}px Nunito, sans-serif`; g.textAlign = 'center';
      g.fillText(IMG.erreur || 'La pizzeria ouvre…', W / 2, H / 2); return;
    }
    if (S.texte) {
      const t = S.texte, k = Math.min(1, t.t * 5), a = Math.min(1, (2.4 - t.t) * 4);
      g.save(); g.globalAlpha = a; g.translate(W / 2, H * .42); g.scale(k, k);
      g.font = `${u * 9}px 'Lilita One', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = u * 1.4; g.strokeStyle = '#1a0f33'; g.lineJoin = 'round'; g.strokeText(t.txt, 0, 0);
      g.fillStyle = t.c; g.fillText(t.txt, 0, 0);
      if (t.sous) { g.font = `${u * 3.6}px 'Lilita One', sans-serif`; g.lineWidth = u * .8; g.strokeText(t.sous, 0, u * 8); g.fillStyle = '#fff'; g.fillText(t.sous, 0, u * 8); }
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
    cadransFour();
    [...P_].sort((a, b) => a.x - b.x).forEach(dessinerP);
    devant();
    pizzasComptoir();
    if (S.phase !== 'salle') etiquettesPostes();
    bulles();
  }
  function boucle(ts) {
    if (!actif) return;
    raf = requestAnimationFrame(boucle);
    const dt = Math.min(.05, (ts - (dernier || ts)) / 1000); dernier = ts;
    if (S.phase === 'jeu' && IMG.pret) maj(dt);
    else { S.t += dt; if (D) { bouger(dt); animer(dt); } }
    scene();
    rail();
    titres();
    effets(dt);
  }
  // le menu : quelques pizzas déjà en route pour montrer la cuisine en action
  function vitrine() {
    P_ = joueurs.slice(0, 4).map(nouveauP); repartir();
    S.pizzas = [
      { id: 901, ticket: 0, poste: 0, pate: .6, sauce: null, couv: 0, fromage: 0, g: [], four: false, cuisson: 0 },
      { id: 902, ticket: 0, poste: 1, pate: 1, sauce: 'tomate', couv: .8, fromage: .6, g: [], four: false, cuisson: 0 },
      { id: 903, ticket: 0, poste: 2, pate: 1, sauce: 'tomate', couv: 1, fromage: 1, g: [['jambon', .1, .05, 1], ['champignon', -.1, .08, 2], ['jambon', -.05, -.12, 3], ['champignon', .12, -.1, .5], ['olive', 0, .15, 0]], four: false, cuisson: 0 },
    ];
    const cuite = { id: 904, ticket: 0, poste: 3, pate: 1, sauce: 'tomate', couv: 1, fromage: 1, g: [['basilic', .08, .05, 1], ['basilic', -.1, .02, 2], ['basilic', .02, -.12, 3]], four: true, cuisson: .95 };
    S.four = [cuite, null, null];
  }

  // ----- boutons télé, clavier -----
  $('#pz-go').onclick = demarrer;
  document.querySelectorAll('#pz-salle [data-duree]').forEach((b) => b.onclick = () => {
    document.querySelectorAll('#pz-salle [data-duree]').forEach((x) => x.classList.toggle('on', x === b));
    S.duree = +b.dataset.duree; S.reste = S.duree; majSalle();
  });

  return {
    id: 'pizza',
    debug: { S, IMG, proj, get P() { return P_; }, action, servir },
    entrer() {
      actif = true; cv.style.display = 'block'; fond.style.display = 'block'; taille();
      S.phase = 'salle'; S.etape = ''; S.texte = null; S.bulles = []; S.tE = 0; S.tickets = []; S.four = [null, null, null];
      charger().then(() => { if (actif && S.phase === 'salle') vitrine(); });
      hote.joueurs.forEach((j) => { if (!joueurs.includes(j)) joueurs.push(j); });
      if (D) vitrine();
      majSalle(); majManettes(true);
      dernier = 0; raf = requestAnimationFrame(boucle);
    },
    sortir() {
      actif = false; cancelAnimationFrame(raf);
      cv.style.display = 'none'; fond.style.display = 'none'; salle.style.display = 'none'; aideClavier.style.display = 'none';
      joueurs.length = 0; confettis.length = 0; P_ = []; S.phase = 'salle'; S.pizzas = []; S.four = [null, null, null]; S.tickets = [];
    },
    peutQuitter: () => S.phase !== 'jeu',
    ajout, retrait, ecran,
    reception(j, d) {
      if (d.t === 'lancer' && S.phase !== 'jeu') { demarrer(); return; }
      const P = pDe(j);
      if (!P || S.phase !== 'jeu') return;
      action(P, d);
    },
  };
}
