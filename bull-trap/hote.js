// Soirée jeux : la télé est l'hôte. Elle gère la connexion des téléphones, la liste
// des joueurs, le menu et le passage d'un jeu à l'autre (les téléphones restent connectés).
import { $, COULEURS, pick, audio, majSon } from './commun.js?v=10';
import { creerPull } from './pull.js?v=10';
import { creerBarillet } from './barillet.js?v=10';
import { creerPeche } from './peche.js?v=10';
import { creerBowling } from './bowling.js?v=10';
import { creerTennis } from './tennis.js?v=10';
import { creerLaser } from './laser.js?v=10';
import { creerRaft } from './raft.js?v=10';
import { chargerMascotte, urlBuste } from './mascotte.js?v=10';
import { vitrine, chargerMeta, infos } from './perso.js?v=10';
chargerMascotte();
chargerMeta().then((m) => { $('#vestiaire').style.setProperty('--pied', ((m.h - m.sol) / m.h).toFixed(4)); }).catch(() => {});
const PERSO = window.PERSO;

const joueurs = []; // {slot, nom, conn, actif, souris, perso, persoOk, toile, vit}
const hote = {
  joueurs,
  envoyer(j, msg) { if (j.conn && j.conn.open) try { j.conn.send(msg); } catch {} },
  diffuser(msg) { joueurs.forEach((j) => hote.envoyer(j, msg)); },
  afficherFin, cacherFin,
};
const JEUX = { pull: creerPull(hote), barillet: creerBarillet(hote), peche: creerPeche(hote), bowling: creerBowling(hote), tennis: creerTennis(hote), laser: creerLaser(hote), raft: creerRaft(hote) };
let jeu = null; // null = menu

// ---------- Menu et changement de jeu ----------
function montrer(id) {
  $('#menu').style.display = id ? 'none' : 'grid';
  $('#coin').style.display = id ? 'flex' : 'none';
  document.body.dataset.jeu = id || 'menu';
  majVestiaire();
}
function choisir(id) {
  if (!JEUX[id]) return;
  audio(); majSon();
  if (jeu) jeu.sortir();
  cacherFin();
  jeu = JEUX[id];
  montrer(id);
  jeu.entrer();
  joueurs.forEach((j) => hote.envoyer(j, jeu.ecran(j)));
}
function menu() {
  if (jeu) jeu.sortir();
  jeu = null;
  cacherFin();
  montrer(null);
  hote.diffuser({ t: 'ecran', jeu: 'menu' });
}
document.querySelectorAll('button[data-jeu]').forEach((b) => b.onclick = () => choisir(b.dataset.jeu));
document.querySelectorAll('.vers-menu').forEach((b) => b.onclick = () => { if (!jeu || jeu.peutQuitter()) menu(); });
$('#plein').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); };

// ---------- Écran de fin (commun aux jeux) ----------
let rejouer = null;
function afficherFin(titre, lignes, fnRejouer, sansBarre) {
  rejouer = fnRejouer;
  $('#fin h2').textContent = titre;
  const max = Math.max(1, ...lignes.map((l) => l.valeur));
  $('#podium').innerHTML = lignes.map((l, i) => {
    const rang = i && l.valeur === lignes[i - 1].valeur ? '=' : (i + 1) + (i ? 'e' : 'er');
    return `<div class="rang" style="--c:${COULEURS[l.j.slot]}"><span class="num">${rang}</span><img class="av" alt="" src="${l.j.portrait || urlBuste(l.j.slot, i === 0 ? 'joie' : 'normal')}"><div><span class="n"></span><small></small>${sansBarre ? '' : `<div class="bar" style="width:${(l.valeur / max) * 100}%"></div>`}</div><span class="num">${sansBarre ? '' : (l.affiche ?? l.valeur)}</span></div>`;
  }).join('');
  [...$('#podium').children].forEach((d, i) => { d.querySelector('.n').textContent = lignes[i].j.nom; d.querySelector('small').textContent = lignes[i].detail || ''; });
  $('#fin').style.display = 'flex';
}
function cacherFin() { $('#fin').style.display = 'none'; }
$('#rejouer').onclick = () => { cacherFin(); rejouer && rejouer(); };

// ---------- Joueurs ----------
function nouveauJoueur(nom, conn, souris, perso) {
  const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
  if (!libres.length) return null;
  const j = { slot: libres[0], nom, conn, souris, actif: true, perso: PERSO.nettoyer(perso), persoOk: !!souris };
  j.toile = document.createElement('canvas'); j.toile.className = 'toile';
  j.vit = vitrine(j.toile, () => miniature(j));
  j.vit.montrer(j.perso);
  joueurs.push(j);
  if (jeu) jeu.ajout(j);
  majJoueurs();
  return j;
}
function retirer(j) {
  if (jeu) jeu.retrait(j);
  joueurs.splice(joueurs.indexOf(j), 1);
  majJoueurs();
}
// la miniature du joueur (tête et épaules) dans sa case du menu
function miniature(j) {
  const c = $('#joueurs').children[j.slot]?.querySelector('canvas'); const m = infos();
  if (!c || !m || !j.toile.width) return;
  const x = c.getContext('2d'), cx = m.w / 2, haut = Math.max(0, m.tete - 150), cote = 470;
  x.clearRect(0, 0, c.width, c.height);
  x.drawImage(j.toile, cx - cote / 2, haut, cote, cote, 0, 0, c.width, c.height);
  // le même portrait pour le téléphone du joueur et pour les podiums de fin
  clearTimeout(j.tPortrait);
  j.tPortrait = setTimeout(() => {
    const p = document.createElement('canvas'); p.width = p.height = 128;
    p.getContext('2d').drawImage(j.toile, cx - cote / 2, haut, cote, cote, 0, 0, 128, 128);
    const url = p.toDataURL('image/webp', .85);
    if (url !== j.portrait) { j.portrait = url; hote.envoyer(j, { t: 'portrait', url }); }
  }, 250);
}
// ---------- Le vestiaire : chacun s'habille sur son téléphone, la télé le montre en direct ----------
let finVestiaire = 0;
function majVestiaire() {
  const v = $('#vestiaire'); if (!v) return;
  const actifs = [...joueurs].sort((a, b) => a.slot - b.slot);
  const habille = !jeu && actifs.some((j) => !j.persoOk && !j.souris);
  const cab = $('#cabines');
  [...cab.children].forEach((d) => { if (!actifs.some((j) => 'c' + j.slot === d.dataset.id)) d.remove(); });
  actifs.forEach((j, i) => {
    let d = cab.querySelector(`[data-id="c${j.slot}"]`);
    if (!d) {
      d = document.createElement('div'); d.className = 'cabine'; d.dataset.id = 'c' + j.slot;
      d.innerHTML = '<div class="spot"></div><div class="podium"></div><div class="etiquette"><b></b><span></span></div>';
      d.insertBefore(j.toile, d.querySelector('.podium'));
    } else if (j.toile.parentNode !== d) d.insertBefore(j.toile, d.querySelector('.podium'));
    if (cab.children[i] !== d) cab.insertBefore(d, cab.children[i] || null);
    d.style.setProperty('--c', COULEURS[j.slot]);
    d.querySelector('b').textContent = j.nom;
    d.querySelector('span').textContent = !j.actif ? 'Reconnexion…' : j.persoOk ? 'Prêt !' : 'S\'habille…';
    d.classList.toggle('pret', !!j.persoOk);
  });
  clearTimeout(finVestiaire);
  if (habille) v.classList.add('on');
  else if (v.classList.contains('on')) {
    // tout le monde est prêt : on laisse admirer une seconde avant de rendre la main au menu
    $('#vestiaire p').textContent = actifs.length > 1 ? 'Tout le monde est prêt !' : 'Prêt !';
    finVestiaire = setTimeout(() => { v.classList.remove('on'); $('#vestiaire p').textContent = 'Habillez votre personnage sur votre téléphone : il change ici en direct.'; }, jeu ? 0 : 1800);
  }
  if (habille) $('#vestiaire p').textContent = 'Habillez votre personnage sur votre téléphone : il change ici en direct.';
}
function majJoueurs() {
  $('#joueurs').innerHTML = [0, 1, 2, 3].map((s) => `<div class="slot" style="--c:${COULEURS[s]}"><span class="num">J${s + 1}</span><span class="n"></span></div>`).join('');
  [...$('#joueurs').children].forEach((d, s) => {
    const j = joueurs.find((x) => x.slot === s);
    d.classList.toggle('on', !!j);
    d.querySelector('.n').textContent = j ? j.nom + (j.actif ? '' : ' (reconnexion…)') : 'Libre';
    if (j) { const c = document.createElement('canvas'); c.className = 'av'; c.width = c.height = 160; d.prepend(c); miniature(j); }
  });
  majVestiaire();
  $('#souris').classList.toggle('on', joueurs.some((j) => j.souris));
  $('#coin .n').textContent = joueurs.length ? `${joueurs.length} joueur${joueurs.length > 1 ? 's' : ''}` : '';
  if (jeu && jeu.majScores) jeu.majScores();
}
$('#souris').onclick = () => {
  const s = joueurs.find((j) => j.souris);
  if (s) retirer(s); else nouveauJoueur('Souris', null, true);
};

// ---------- Réseau ----------
const P = window.PULL;
let code = '', peer = null;
try { code = sessionStorage.getItem('pull-code') || ''; } catch {}
const genCode = () => Array.from({ length: 4 }, () => pick(P.alphabet)).join('');
const etat = (t) => { $('#etat').textContent = t; };
function ouvrir() {
  if (!code) code = genCode();
  try { sessionStorage.setItem('pull-code', code); } catch {}
  if (!P.Peer) { etat('Bibliothèque réseau introuvable.'); return; }
  peer = new P.Peer(P.prefixe + code, P.options());
  peer.on('open', () => { etat('Prêt : les téléphones peuvent rejoindre.' + (JEUX.pull.sans3D ? ' (PULL ! en affichage simplifié : la 3D n\'est pas disponible sur ce navigateur)' : '')); afficherCode(); });
  peer.on('connection', (conn) => {
    conn.on('data', (d) => reception(conn, d));
    conn.on('close', () => perte(conn));
    conn.on('error', () => perte(conn));
  });
  peer.on('disconnected', () => { etat('Serveur perdu, reconnexion…'); setTimeout(() => peer && !peer.destroyed && peer.reconnect(), 1500); });
  peer.on('error', (e) => {
    if (e.type === 'unavailable-id') { peer.destroy(); code = genCode(); ouvrir(); return; }
    if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) {
      etat('Serveur injoignable, nouvel essai…'); peer.destroy(); setTimeout(ouvrir, 3000); return;
    }
    if (e.type !== 'peer-unavailable') etat('Erreur réseau : ' + e.type);
  });
}
function afficherCode() {
  $('#code').textContent = code;
  $('#coin .c').textContent = code;
  const url = new URL('manette.html' + location.search + '#' + code, location.href).href;
  $('#lien').textContent = url.replace(/#.*$/, '');
  try {
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    $('#coin .qr').innerHTML = qr.createSvgTag({ cellSize: 2, margin: 0, scalable: true });
  } catch { $('#qr').textContent = url; }
}
function reception(conn, d) {
  if (!d || typeof d !== 'object') return;
  let j = joueurs.find((x) => x.conn === conn);
  if (d.t === 'bonjour') {
    const nom = String(d.nom || 'Joueur').slice(0, 14).trim() || 'Joueur';
    j = joueurs.find((x) => !x.souris && !x.actif && x.nom === nom);
    if (j) { j.conn = conn; j.actif = true; majJoueurs(); }
    else j = nouveauJoueur(nom, conn, false, d.perso);
    if (!j) { conn.send({ t: 'complet' }); setTimeout(() => conn.close(), 500); return; }
    conn.send({ t: 'bienvenue', slot: j.slot, couleur: COULEURS[j.slot], nom: j.nom, perso: j.perso, persoOk: j.persoOk });
    if (j.portrait) conn.send({ t: 'portrait', url: j.portrait });
    conn.send(jeu ? jeu.ecran(j) : { t: 'ecran', jeu: 'menu' });
    return;
  }
  if (!j) return;
  if (d.t === 'perso') {
    j.perso = PERSO.nettoyer(d.cfg); j.persoOk = !!d.ok;
    j.vit.montrer(j.perso); majVestiaire();
    return;
  }
  if (d.t === 'choisir' && !jeu) choisir(d.jeu);
  else if (d.t === 'menu') { if (jeu && jeu.peutQuitter()) menu(); }
  else if (jeu) jeu.reception(j, d);
}
function perte(conn) {
  const j = joueurs.find((x) => x.conn === conn);
  if (!j || !j.actif) return;
  j.actif = false; j.conn = null;
  majJoueurs();
  // on garde la place 60 s pour une reconnexion
  setTimeout(() => { if (!j.actif && joueurs.includes(j)) retirer(j); }, 60000);
}

window.PULL.debug = { hote, JEUX, choisir, menu, get jeu() { return jeu; } };
montrer(null);
majJoueurs();
ouvrir();
majSon();
