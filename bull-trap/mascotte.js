// La mascotte « Soirée jeux », la même dans tous les jeux : des portraits rendus dans Blender
// (4 couleurs × 4 expressions) et une vue de dos avec chapeau de pêcheur.
// Tant que les images ne sont pas chargées, chaque jeu garde son dessin de secours.
const EXPRS = ['normal', 'joie', 'peur', 'ko'];
const M = { bustes: {}, dos: {}, mainDos: {}, pret: false };
let lance = false;

export function chargerMascotte() {
  if (lance) return; lance = true;
  const img = (src, ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; };
  for (let s = 0; s < 4; s++) {
    for (const e of EXPRS) img(`persos/buste_${s}_${e}.webp?v=10`, (i) => { M.bustes[s + e] = i; });
    img(`persos/dos_${s}.webp?v=10`, (i) => { M.dos[s] = i; });
  }
  fetch('persos/persos.json?v=10').then((r) => r.json()).then((d) => { Object.assign(M.mainDos, d.main); }).catch(() => {});
}
export const urlBuste = (slot, e = 'normal') => `persos/buste_${slot}_${e}.webp?v=10`;

// portrait de face : (x, yBas) = milieu du bas de l'image, h = hauteur ; renvoie false si pas encore chargé
export function buste(g, slot, e, x, yBas, h) {
  const i = M.bustes[slot + e] || M.bustes[slot + 'normal'];
  if (!i) return false;
  const w = h * i.width / i.height;
  g.drawImage(i, x - w / 2, yBas - h, w, h);
  return true;
}
// portrait dans un rond (tableaux de score)
export function medaillon(g, slot, e, x, y, r, fond) {
  const i = M.bustes[slot + e] || M.bustes[slot + 'normal'];
  if (!i) return false;
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  if (fond) { g.fillStyle = fond; g.fill(); }
  g.clip();
  // le visage occupe le haut de l'image : on cadre sur la tête
  const h = r * 3.1, w = h * i.width / i.height;
  g.drawImage(i, x - w / 2, y - r * 1.25, w, h);
  g.restore();
  return true;
}
// de dos, avec le chapeau : on cale la main droite (qui tient la canne) sur le point (mx, my)
export function deDos(g, slot, mx, my, h) {
  const i = M.dos[slot], m = M.mainDos[slot];
  if (!i || !m) return false;
  const k = h / i.height;
  g.drawImage(i, mx - m[0] * k, my - m[1] * k, i.width * k, h);
  return true;
}
