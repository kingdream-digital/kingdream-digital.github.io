// Soirée jeux : le personnage de chaque joueur, assemblé et colorié par la télé.
// Blender a rendu chaque pièce une fois, en blanc (l'éclairage seul), avec un masque qui dit
// quelle couleur va où (R = peau, chapeau ou accessoire ; V = couleur 1 ; B = couleur 2) et, pour
// les tissus, un masque de motif (R = pois, V = rayures, B = carreaux). La télé multiplie l'ombre
// par les couleurs choisies, pixel par pixel, puis empile les pièces. Pas de 3D, que du canvas 2D.
const DOSSIER = 'perso/';
const V = '?v=10';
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

// les pièces à empiler, dans l'ordre, avec la couleur du canal R
export function pieces_de(cfg) {
  const L = [{ id: 'base_' + cfg.tenue, r: cfg.peau }];
  const dos = cfg.acc === 'sac' || cfg.acc === 'cape';
  if (dos) L.push({ id: 'acc_' + cfg.acc + '_' + cfg.tenue, r: cfg.ca });
  if (cfg.tete !== 'rien') L.push({ id: 'tete_' + cfg.tete, r: cfg.cc });
  if (cfg.vis && cfg.vis !== 'aucun') L.push({ id: 'acc_' + cfg.vis, r: cfg.cv });
  if (cfg.acc !== 'aucun' && !dos) L.push({ id: 'acc_' + cfg.acc, r: cfg.ca });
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
