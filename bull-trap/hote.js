// Soirée jeux : la télé est l'hôte. Elle gère la connexion des téléphones, la liste
// des joueurs, le menu et le passage d'un jeu à l'autre (les téléphones restent connectés).
import { $, COULEURS, pick, audio, majSon } from './commun.js?v=8';
import { creerPull } from './pull.js?v=8';
import { creerBarillet } from './barillet.js?v=8';
import { creerPeche } from './peche.js?v=8';
import { creerBowling } from './bowling.js?v=8';
import { creerTennis } from './tennis.js?v=8';
import { creerLaser } from './laser.js?v=8';
import { creerRaft } from './raft.js?v=8';
import { chargerMascotte, urlBuste } from './mascotte.js?v=8';
chargerMascotte();

const joueurs = []; // {slot, nom, conn, actif, souris}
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
    return `<div class="rang" style="--c:${COULEURS[l.j.slot]}"><span class="num">${rang}</span><img class="av" alt="" src="${urlBuste(l.j.slot, i === 0 ? 'joie' : 'normal')}"><div><span class="n"></span><small></small>${sansBarre ? '' : `<div class="bar" style="width:${(l.valeur / max) * 100}%"></div>`}</div><span class="num">${sansBarre ? '' : (l.affiche ?? l.valeur)}</span></div>`;
  }).join('');
  [...$('#podium').children].forEach((d, i) => { d.querySelector('.n').textContent = lignes[i].j.nom; d.querySelector('small').textContent = lignes[i].detail || ''; });
  $('#fin').style.display = 'flex';
}
function cacherFin() { $('#fin').style.display = 'none'; }
$('#rejouer').onclick = () => { cacherFin(); rejouer && rejouer(); };

// ---------- Joueurs ----------
function nouveauJoueur(nom, conn, souris) {
  const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
  if (!libres.length) return null;
  const j = { slot: libres[0], nom, conn, souris, actif: true };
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
function majJoueurs() {
  $('#joueurs').innerHTML = [0, 1, 2, 3].map((s) => `<div class="slot" style="--c:${COULEURS[s]}"><span class="num">J${s + 1}</span><span class="n"></span></div>`).join('');
  [...$('#joueurs').children].forEach((d, s) => {
    const j = joueurs.find((x) => x.slot === s);
    d.classList.toggle('on', !!j);
    d.querySelector('.n').textContent = j ? j.nom + (j.actif ? '' : ' (reconnexion…)') : 'Libre';
    if (j) { const im = document.createElement('img'); im.className = 'av'; im.alt = ''; im.src = urlBuste(s, 'joie'); d.prepend(im); }
  });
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
    else j = nouveauJoueur(nom, conn, false);
    if (!j) { conn.send({ t: 'complet' }); setTimeout(() => conn.close(), 500); return; }
    conn.send({ t: 'bienvenue', slot: j.slot, couleur: COULEURS[j.slot], nom: j.nom });
    conn.send(jeu ? jeu.ecran(j) : { t: 'ecran', jeu: 'menu' });
    return;
  }
  if (!j) return;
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
