// Le personnage de chaque joueur en portrait : rendu dans Blender (4 expressions et une vue de dos),
// avec SA tenue, SES couleurs et SES accessoires (voir perso.js, planche « portraits »).
// Tant que la planche du joueur n'est pas prête, chaque jeu garde son dessin de secours.
import { plancheDe, prechargerJeu, dessinerImage, persoDe } from './perso.js?v=14';

const J = 'portraits';
export function chargerMascotte() { prechargerJeu(J); }

// portrait de face : (x, yBas) = milieu du bas de l'image, h = hauteur ; renvoie false si pas encore prêt
export function buste(g, slot, e, x, yBas, h) {
  const pl = plancheDe(J, slot); if (!pl) return false;
  const R = pl.meta.res;
  return dessinerImage(g, pl, 'buste_' + e, x, yBas, h / R, R / 2, R) || dessinerImage(g, pl, 'buste_normal', x, yBas, h / R, R / 2, R);
}
// portrait dans un rond (tableaux de score), cadré sur la tête
export function medaillon(g, slot, e, x, y, r, fond) {
  const pl = plancheDe(J, slot); if (!pl) return false;
  const R = pl.meta.res, s = r * 2.7 / R;
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  if (fond) { g.fillStyle = fond; g.fill(); }
  g.clip();
  // la tête est dans le haut de l'image : son centre vers 45 % de la hauteur
  if (!dessinerImage(g, pl, 'buste_' + e, x, y, s, R / 2, R * .45)) dessinerImage(g, pl, 'buste_normal', x, y, s, R / 2, R * .45);
  g.restore();
  return true;
}
// de dos : on cale la main droite (qui tient la canne) sur le point (mx, my), h = hauteur de l'image
export function deDos(g, slot, mx, my, h) {
  const pl = plancheDe(J, slot); if (!pl || !pl.meta.main_dos) return false;
  const R = pl.meta.res, [ax, ay] = pl.meta.main_dos;
  return dessinerImage(g, pl, 'dos', mx, my, h / R, ax, ay);
}
// le portrait en image (pour les listes HTML : podium, votes) ; '' tant qu'il n'est pas prêt
const urls = new Map();
export function urlBuste(slot, e = 'normal') {
  const pl = plancheDe(J, slot); if (!pl) return '';
  const cle = slot + e + JSON.stringify(persoDe(slot));
  if (!urls.has(cle)) {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const g = c.getContext('2d'), R = pl.meta.res;
    // tête et épaules
    dessinerImage(g, pl, 'buste_' + e, 80, 80, 160 * 1.45 / R, R / 2, R * .42);
    urls.set(cle, c.toDataURL('image/webp', .85));
    if (urls.size > 40) urls.delete(urls.keys().next().value);
  }
  return urls.get(cle);
}
