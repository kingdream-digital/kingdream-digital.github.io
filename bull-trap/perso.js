// BOOMIX : le personnage de chaque joueur, assemblé et colorié par la télé.
// Blender a rendu chaque pièce une fois, en blanc (l'éclairage seul), avec un masque qui dit
// quelle couleur va où (R = peau, chapeau ou accessoire ; V = couleur 1 ; B = couleur 2) et, pour
// les tissus, un masque de motif (R = pois, V = rayures, B = carreaux). La télé multiplie l'ombre
// par les couleurs choisies, pixel par pixel, puis empile les pièces. Pas de 3D, que du canvas 2D.
const DOSSIER = 'perso/';
const V = '?v=12';
let meta = null, metaP = null;
const pieces = new Map();   // id -> Promise<{x,y,w,h,ombre:ImageData,masque:Uint8ClampedArray,mw}>
const teintes = new Map();  // id|couleurs -> canvas colorié (petit cache)

export function chargerMeta() {
  if (!metaP) metaP = fetch(DOSSIER + 'calques.json' + V).then((r) => r.json()).then((m) => (meta = m));
  return metaP;
}
export const infos = () => meta;

function image(src) {
  return new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error('image ' + src)); im.src = src; });
}
function donnees(im) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
  return x.getImageData(0, 0, im.width, im.height);
}
function piece(id) {
  if (!pieces.has(id)) {
    pieces.set(id, chargerMeta().then(async (m) => {
      const k = m.calques[id]; if (!k) throw new Error('calque inconnu ' + id);
      const [o, ma] = await Promise.all([image(DOSSIER + id + '.webp' + V), image(DOSSIER + id + '_m.webp' + V)]);
      const md = donnees(ma);
      return { ...k, ombre: donnees(o), masque: md.data, mw: md.width };
    }).catch((e) => { pieces.delete(id); throw e; }));
  }
  return pieces.get(id);
}

const rgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const MOTIF = { pois: 0, rayures: 1, carreaux: 2 };

// les pièces à empiler, dans l'ordre, avec la couleur du canal R. Un sac, des ailes ou une cape passent
// derrière le corps : ils ont été rendus sur la silhouette du haut (large, étroit ou robe), corps masqué.
const SILHOUETTE = { manteau: 'large', doudoune: 'large', sweat: 'etroit', tshirt: 'etroit', salopette: 'etroit', robe: 'robe' };
const silhouette = (dos, haut) => { const s = SILHOUETTE[haut] || 'etroit'; return dos === 'cape' || s !== 'robe' ? s : 'etroit'; };
export function pieces_de(cfg) {
  const L = [{ id: 'base_' + cfg.haut, r: cfg.peau }];
  if (cfg.dos && cfg.dos !== 'aucun') L.push({ id: `dos_${cfg.dos}_${silhouette(cfg.dos, cfg.haut)}`, r: cfg.cd || cfg.ca });
  if (cfg.tete !== 'rien') L.push({ id: 'tete_' + cfg.tete, r: cfg.cc });
  if (cfg.acc && cfg.acc !== 'aucun') L.push({ id: 'acc_' + cfg.acc, r: cfg.ca });
  if (cfg.vis && cfg.vis !== 'aucun') L.push({ id: 'acc_' + cfg.vis, r: cfg.cv });
  return L;
}

function colorier(p, R, c1, c2, motif) {
  const cle = [p.id, R, c1, c2, p.motif ? motif : ''].join('|');
  if (teintes.has(cle)) { const c = teintes.get(cle); teintes.delete(cle); teintes.set(cle, c); return c; }
  const { w, h, ombre, masque, mw } = p;
  const out = new ImageData(w, h); const s = ombre.data, d = out.data;
  const cr = rgb(R), a1 = rgb(c1), a2 = rgb(c2);
  const km = p.motif && motif in MOTIF ? MOTIF[motif] : -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, a = s[i + 3];
      if (!a) continue;
      const j = (y * mw + x) * 4;
      const r = masque[j] / 255, g = masque[j + 1] / 255, b = masque[j + 2] / 255;
      const M = km >= 0 ? Math.min(g, masque[(y * mw + x + w) * 4 + km] / 255) : 0;
      const blanc = Math.max(0, 1 - r - g - b);
      for (let k = 0; k < 3; k++) {
        const t = r * cr[k] + (g - M) * a1[k] + (b + M) * a2[k] + blanc;
        d[i + k] = s[i + k] * t;
      }
      d[i + 3] = a;
    }
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  teintes.set(cle, c);
  if (teintes.size > 80) teintes.delete(teintes.keys().next().value);
  return c;
}

// Dessine le personnage dans le canvas donné (à la taille du cadre commun, meta.w × meta.h).
export async function composer(cfg, canvas) {
  const m = await chargerMeta();
  const L = pieces_de(cfg);
  const P = await Promise.all(L.map((l) => piece(l.id).then((p) => ({ ...p, id: l.id, r: l.r })).catch(() => null)));
  if (canvas.width !== m.w) canvas.width = m.w;
  if (canvas.height !== m.h) canvas.height = m.h;
  const x = canvas.getContext('2d');
  x.clearRect(0, 0, m.w, m.h);
  for (const p of P) if (p) x.drawImage(colorier(p, p.r, cfg.c1, cfg.c2, cfg.motif), p.x, p.y);
  return canvas;
}

// Un affichage qui suit les changements sans s'emmêler : on ne dessine que le dernier demandé.
export function vitrine(canvas, apres) {
  let voulu = null, enCours = false;
  async function suite() {
    if (enCours || !voulu) return;
    enCours = true; const cfg = voulu; voulu = null;
    try { await composer(cfg, canvas); if (apres) apres(); } catch (e) { console.warn(e); }
    enCours = false; suite();
  }
  return { montrer(cfg) { voulu = cfg; suite(); } };
}

// ======================================================================================
// Le personnage dans les jeux. Pour chaque jeu, Blender a rendu toutes les images de chaque pièce
// (anim/<jeu>/<pièce>.webp, _m.webp, _p.webp, rangées en atlas, et calques.json). La télé
// colorie les pièces du joueur une seule fois, les empile et les range dans sa propre planche.
// Un jeu demande plancheDe(jeu, slot) à chaque image : null tant que la planche n'est pas prête.
// ======================================================================================
// Un jeu dont les calques datent du premier personnage (pas encore rendu avec le nouveau) : on y
// montre l'ancien personnage, habillé au plus proche.
const ANCIEN = {
  haut: { manteau: 'imper', sweat: 'sweat', tshirt: 'tshirt', doudoune: 'doudoune', robe: 'robe', salopette: 'salopette' },
  tete: { capuche_panda: 'capuche_ours', capuche_diable: 'capuche' },
  dos: { sweat: 'sweat', doudoune: 'doudoune', robe: 'robe' },
};
export function pieces_anim(cfg, m) {
  if (!m || m.pieces.base_manteau) return pieces_de(cfg);
  const t = ANCIEN.haut[cfg.haut] || 'sweat';
  const L = [{ id: 'base_' + t, r: cfg.peau }];
  const d = cfg.dos || 'aucun';
  if (d.startsWith('sac_') || d === 'cape') L.push({ id: `acc_${d === 'cape' ? 'cape' : 'sac'}_${ANCIEN.dos[t] || 'sweat'}`, r: d === 'cape' ? cfg.cd : cfg.c2 });
  if (cfg.tete !== 'rien') L.push({ id: 'tete_' + (ANCIEN.tete[cfg.tete] || cfg.tete), r: cfg.cc });
  if (cfg.vis && cfg.vis !== 'aucun' && cfg.vis !== 'aureole') L.push({ id: 'acc_' + cfg.vis, r: cfg.cv });
  if (cfg.acc && cfg.acc !== 'aucun') L.push({ id: 'acc_' + cfg.acc, r: cfg.ca });
  return L;
}
const metasAnim = new Map();
// les jeux qui reprennent les gestes d'un autre (la pétanque lance comme au bowling, par en dessous)
const REPRIS = { petanque: 'bowling', encheres: 'menteur', peinture: 'soldes', pizza: 'soldes' };
export function metaAnim(jeu) {
  if (!metasAnim.has(jeu)) metasAnim.set(jeu, fetch(`anim/${REPRIS[jeu] || jeu}/calques.json${V}`).then((r) => r.json()).catch((e) => { metasAnim.delete(jeu); throw e; }));
  return metasAnim.get(jeu);
}
// les atlas bruts d'une pièce (les plus récents gardés : le corps sert à plusieurs joueurs)
const bruts = new Map();
async function brut(jeu, id, motif) {
  const cle = (REPRIS[jeu] || jeu) + '/' + id;
  if (bruts.has(cle)) { const b = bruts.get(cle); bruts.delete(cle); bruts.set(cle, b); return b; }
  const dos = `anim/${REPRIS[jeu] || jeu}/${id}`;
  const L = [image(dos + '.webp' + V), image(dos + '_m.webp' + V)];
  if (motif) L.push(image(dos + '_p.webp' + V));
  const [o, m, p] = await Promise.all(L);
  const b = { o: donnees(o), m: donnees(m).data, p: p ? donnees(p).data : null };
  b.poids = b.o.data.length * (p ? 3 : 2);
  bruts.set(cle, b);
  // on garde les plus récents tant qu'ils tiennent dans ~180 Mo (les atlas des corps sont gros)
  let total = 0; for (const x of bruts.values()) total += x.poids;
  while (bruts.size > 1 && total > 180e6) { const k = bruts.keys().next().value; total -= bruts.get(k).poids; bruts.delete(k); }
  return b;
}
function teinterAtlas(b, R, c1, c2, motif) {
  const { width: w, height: h, data: s } = b.o, ma = b.m, pm = b.p;
  const out = new ImageData(w, h), d = out.data;
  const cr = rgb(R), a1 = rgb(c1), a2 = rgb(c2);
  const km = pm && motif in MOTIF ? MOTIF[motif] : -1;
  for (let i = 0, n = w * h * 4; i < n; i += 4) {
    const a = s[i + 3]; if (!a) continue;
    const r = ma[i] / 255, g = ma[i + 1] / 255, bl = ma[i + 2] / 255;
    const M = km >= 0 ? Math.min(g, pm[i + km] / 255) : 0;
    const blanc = Math.max(0, 1 - r - g - bl);
    d[i] = s[i] * (r * cr[0] + (g - M) * a1[0] + (bl + M) * a2[0] + blanc);
    d[i + 1] = s[i + 1] * (r * cr[1] + (g - M) * a1[1] + (bl + M) * a2[1] + blanc);
    d[i + 2] = s[i + 2] * (r * cr[2] + (g - M) * a1[2] + (bl + M) * a2[2] + blanc);
    d[i + 3] = a;
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').putImageData(out, 0, 0);
  return c;
}
const LARG = 2048, HMAX = 4096;
// -> { pages: [canvas…], c: { image: [sx, sy, w, h, dx, dy, page] }, meta } ; dx, dy en pixels du rendu
// en pleine résolution (comme ax, ay de la méta), w, h en pixels de la planche (= rendu × meta.f)
const BOULES = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];   // la boule de bowling, à la couleur du joueur
export async function composerPlanche(jeu, cfg, slot = 0) {
  const m = await metaAnim(jeu);
  const L = pieces_anim(cfg, m).filter((l) => m.pieces[l.id]);
  if (m.pieces.obj_boule) L.push({ id: 'obj_boule', r: jeu === 'petanque' ? '#b4bac4' : BOULES[slot % 4] });   // pétanque : de l'acier
  const OBJ = { totem: 'obj_marteau', crepes: 'obj_poele' }[jeu];   // l'objet tenu en main dans ce jeu
  if (OBJ && m.pieces[OBJ]) L.push({ id: OBJ, r: '#8a5a2b' });
  const f = m.f || 1;
  const U = {};
  for (const nom of m.images) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const l of L) {
      const c = m.pieces[l.id].cadres[nom]; if (!c || !c[2]) continue;
      x0 = Math.min(x0, c[4]); y0 = Math.min(y0, c[5]); x1 = Math.max(x1, c[4] + c[2]); y1 = Math.max(y1, c[5] + c[3]);
    }
    if (x1 > x0) U[nom] = [x0, y0, x1 - x0, y1 - y0];
  }
  // rangement en étagères, sur une ou plusieurs pages
  const noms = Object.keys(U).sort((a, b) => U[b][3] - U[a][3]);
  const pos = {}, hauts = []; let x = 0, y = 0, hl = 0, pg = 0;
  for (const n of noms) {
    const [, , w, h] = U[n];
    if (x + w > LARG) { x = 0; y += hl + 1; hl = 0; }
    if (y + h > HMAX) { hauts[pg] = y; pg++; x = y = hl = 0; }
    pos[n] = [x, y, pg]; x += w + 1; hl = Math.max(hl, h);
  }
  hauts[pg] = y + hl;
  const pages = hauts.map((h) => { const c = document.createElement('canvas'); c.width = LARG; c.height = Math.max(1, h); return c; });
  const ctx = pages.map((c) => c.getContext('2d'));
  for (const l of L) {
    const P = m.pieces[l.id];
    const b = await brut(jeu, l.id, P.motif);
    const t = teinterAtlas(b, l.r, cfg.c1, cfg.c2, cfg.motif);
    for (const n of noms) {
      const c = P.cadres[n]; if (!c || !c[2]) continue;
      const [px, py, p] = pos[n], u = U[n];
      ctx[p].drawImage(t, c[0], c[1], c[2], c[3], px + c[4] - u[0], py + c[5] - u[1], c[2], c[3]);
    }
    await new Promise((ok) => setTimeout(ok, 0));   // on laisse respirer l'affichage entre deux pièces
  }
  const c = {};
  for (const n of noms) { const [px, py, p] = pos[n], u = U[n]; c[n] = [px, py, u[2], u[3], u[0] / f, u[1] / f, p]; }
  return { pages, c, meta: m, f };
}

// Les joueurs (slot -> personnage) et leurs planches, préparées une à la fois.
const PERSOS = {};
// les adversaires joués par l'ordinateur (places libres) : un personnage fixe par couleur
const ORDI = [
  { peau: '#d8006e', haut: 'manteau', c1: '#f6f1ea', c2: '#ffc23a', tete: 'capuche', cc: '#ff8fc8', vis: 'aureole', cv: '#ffc23a', acc: 'aucun', ca: '#ffc23a', dos: 'ailes_ange', cd: '#f6f1ea' },
  { peau: '#ff8a3a', haut: 'sweat', c1: '#36e3ff', c2: '#1d1730', tete: 'casquette', cc: '#1d1730', vis: 'lunettes_soleil', cv: '#1d1730', acc: 'aucun', ca: '#ffc23a', dos: 'sac_robot', cd: '#1d1730' },
  { peau: '#8b3dff', haut: 'salopette', c1: '#5fd34a', c2: '#ffc23a', tete: 'capuche_dino', cc: '#ffc23a', vis: 'aucun', cv: '#1d1730', acc: 'echarpe', ca: '#e8433a', dos: 'aucun', cd: '#1d1730' },
  { peau: '#f6f1ea', haut: 'doudoune', c1: '#ff3fb4', c2: '#f6f1ea', tete: 'capuche_chat', cc: '#ff8fc8', vis: 'aucun', cv: '#1d1730', acc: 'aucun', ca: '#ffc23a', dos: 'ailes_neon', cd: '#1d1730' },
];
const planches = new Map();   // jeu|slot -> { cle, pl, enCours }
let file = Promise.resolve();
export function definirPerso(slot, cfg) { if (cfg) PERSOS[slot] = cfg; else delete PERSOS[slot]; }
export const persoDe = (slot) => PERSOS[slot] || ORDI[slot] || null;
export function plancheDe(jeu, slot) {
  const cfg = persoDe(slot); if (!cfg) return null;
  const k = jeu + '|' + slot, cle = JSON.stringify(cfg);
  let e = planches.get(k);
  if (!e) planches.set(k, (e = { cle: null, pl: null, enCours: null }));
  if (e.cle !== cle && e.enCours !== cle) {
    e.enCours = cle;
    file = file.then(() => (e.enCours === cle ? composerPlanche(jeu, cfg, slot) : null))
      .then((pl) => { if (pl && e.enCours === cle) { e.pl = pl; e.cle = cle; e.enCours = null; } })
      .catch((err) => { console.warn('planche', jeu, err); if (e.enCours === cle) e.enCours = null; e.cle = cle; });
  }
  return e.pl;
}
// prépare d'avance les planches d'un jeu pour tous les joueurs connus
export function prechargerJeu(jeu) { for (let s = 0; s < 4; s++) plancheDe(jeu, s); }
// oublie les planches d'un jeu (en quittant le jeu, pour la mémoire de la télé)
export function oublierJeu(jeu) { for (const k of [...planches.keys()]) if (k.startsWith(jeu + '|')) planches.delete(k); }
// dessine l'image « nom » de la planche : le point (ax, ay) du rendu tombe en (x, y), échelle s
export function dessinerImage(g, pl, nom, x, y, s, ax, ay) {
  const c = pl && pl.c[nom]; if (!c) return false;
  const k = s / pl.f;
  g.drawImage(pl.pages[c[6]], c[0], c[1], c[2], c[3], x + (c[4] - ax) * s, y + (c[5] - ay) * s, c[2] * k, c[3] * k);
  return true;
}
