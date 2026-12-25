// BOOMIX : la télé est l'hôte. Elle gère la connexion des téléphones, la liste
// des joueurs, le menu et le passage d'un jeu à l'autre (les téléphones restent connectés).
import { $, COULEURS, pick, audio, majSon, SON, musique, prechargerSons, basculerMusique } from './commun.js?v=12';
import { creerPull } from './pull.js?v=13';
import { creerBarillet } from './barillet.js?v=14';
import { creerPeche } from './peche.js?v=14';
import { creerBowling } from './bowling.js?v=14';
import { creerTennis } from './tennis.js?v=14';
import { creerLaser } from './laser.js?v=13';
import { creerRaft } from './raft.js?v=13';
import { creerSumo } from './sumo.js?v=5';
import { creerTotem } from './totem.js?v=5';
import { creerLave } from './lave.js?v=4';
import { creerChamboule } from './chamboule.js?v=3';
import { creerStatues } from './statues.js?v=4';
import { creerNage } from './nage.js?v=4';
import { creerPenalty } from './penalty.js?v=4';
import { creerGribouille } from './gribouille.js?v=3';
import { creerRodeo } from './rodeo.js?v=4';
import { creerMenteur } from './menteur.js?v=2';
import { creerFantomes } from './fantomes.js?v=2';
import { creerPetanque } from './petanque.js?v=2';
import { creerEncheres } from './encheres.js?v=3';
import { creerSoldes } from './soldes.js?v=3';
import { creerPeinture } from './peinture.js?v=1';
import { creerCrepes } from './crepes.js?v=1';
import { creerPizza } from './pizza.js?v=1';
import { creerCaisses } from './caisses.js?v=1';
import { creerCafe } from './cafe.js?v=2';
import { chargerMascotte, urlBuste } from './mascotte.js?v=13';
import { vitrine, chargerMeta, infos, definirPerso, prechargerJeu, oublierJeu } from './perso.js?v=15';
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
const JEUX = { pull: creerPull(hote), barillet: creerBarillet(hote), peche: creerPeche(hote), bowling: creerBowling(hote), tennis: creerTennis(hote), laser: creerLaser(hote), raft: creerRaft(hote), sumo: creerSumo(hote), totem: creerTotem(hote), lave: creerLave(hote), chamboule: creerChamboule(hote), statues: creerStatues(hote), penalty: creerPenalty(hote), nage: creerNage(hote), gribouille: creerGribouille(hote), rodeo: creerRodeo(hote), menteur: creerMenteur(hote), fantomes: creerFantomes(hote), petanque: creerPetanque(hote), encheres: creerEncheres(hote), soldes: creerSoldes(hote), peinture: creerPeinture(hote), crepes: creerCrepes(hote), pizza: creerPizza(hote), caisses: creerCaisses(hote), cafe: creerCafe(hote) };
let jeu = null; // null = menu
let soiree = null, tSoiree = 0, nbSoiree = 3;   // le mode soirée (plus bas)
const ANIMES = ['pull', 'tennis', 'laser', 'raft', 'sumo', 'totem', 'lave', 'chamboule', 'bowling', 'barillet', 'peche', 'statues', 'penalty', 'nage', 'gribouille', 'rodeo', 'menteur', 'fantomes', 'petanque', 'encheres', 'soldes', 'peinture', 'crepes', 'pizza', 'caisses', 'cafe'];   // les jeux où le personnage bouge (anim/<jeu>/)
// SOL EN LAVE emprunte les personnages du SUMO en attendant son pack tiré de la bibliothèque de gestes
const ANIM_DE = {};
const animDe = (id) => ANIM_DE[id] || id;

// ---------- Menu et changement de jeu ----------
function montrer(id) {
  $('#menu').style.display = id ? 'none' : 'grid';
  if (!id && !$('#intro')) { const m = $('#menu'); m.classList.remove('entree'); void m.offsetWidth; m.classList.add('entree'); }
  $('#coin').style.display = id ? 'flex' : 'none';
  document.body.dataset.jeu = id || 'menu';
  majVestiaire();
  if (id) prechargerSons(id);
  musique(id || 'menu');
}
// le rideau BOOMIX : il couvre l'écran, on change de jeu dessous, puis il s'ouvre
let enRideau = false;
function rideau(fait) {
  const r = $('#rideau');
  if (!r || enRideau || matchMedia('(prefers-reduced-motion: reduce)').matches) { fait(); return; }
  enRideau = true;
  r.classList.remove('sort'); r.classList.add('entre');
  SON.vague();
  setTimeout(() => {
    try { fait(); } finally {
      r.classList.remove('entre'); r.classList.add('sort');
      setTimeout(() => { r.classList.remove('sort'); enRideau = false; }, 700);
    }
  }, 560);
}
function choisir(id) { if (id === 'soiree') { lancerSoiree(); return; } if (JEUX[id]) rideau(() => choisirMaintenant(id)); }
function choisirMaintenant(id) {
  if (!JEUX[id]) return;
  finVote();
  audio(); majSon();
  if (jeu) jeu.sortir();
  cacherFin();
  // les planches animées du personnage : on libère celles du jeu quitté, on prépare celles du nouveau
  for (const a of ANIMES) if (animDe(a) !== animDe(id)) oublierJeu(animDe(a));
  if (ANIMES.includes(id)) prechargerJeu(animDe(id));
  jeu = JEUX[id];
  montrer(id);
  jeu.entrer();
  joueurs.forEach((j) => hote.envoyer(j, jeu.ecran(j)));
}
function menu() { rideau(menuMaintenant); }
function menuMaintenant() {
  soiree = null; $('#soiree').classList.remove('on', 'fin'); clearTimeout(tSoiree);
  if (jeu) jeu.sortir();
  jeu = null;
  cacherFin();
  montrer(null);
  hote.diffuser({ t: 'ecran', jeu: 'menu' });
  finVote(); majVotes();
}
document.querySelectorAll('button[data-jeu]').forEach((b) => b.onclick = () => choisir(b.dataset.jeu));
$('#vedette').onclick = () => choisir(vedette.id);
document.querySelectorAll('.soiree .nbj b').forEach((b) => b.onclick = (e) => { e.stopPropagation(); nbSoiree = +b.dataset.n; document.querySelectorAll('.soiree .nbj b').forEach((x) => x.classList.toggle('on', x === b)); });
document.querySelectorAll('.vers-menu').forEach((b) => b.onclick = () => { if (!jeu || jeu.peutQuitter()) menu(); });
const majBoutonMusique = () => { const b = $('#b-musique'); if (b) { let non = false; try { non = localStorage.getItem('boomix-musique') === 'non'; } catch {} b.textContent = '♪ Musique : ' + (non ? 'non' : 'oui'); } };
majBoutonMusique();
if ($('#b-musique')) $('#b-musique').onclick = () => { basculerMusique(); majBoutonMusique(); };
addEventListener('keydown', (e) => { if (e.key === 'm' || e.key === 'M') setTimeout(majBoutonMusique, 0); });
$('#plein').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); };

// ---------- Le menu : qui joue à quoi ----------
// combien de joueurs il faut au minimum, et à combien le jeu est le plus drôle
const INFO = {
  statues: { min: 1, top: [3, 4] }, nage: { min: 1, top: [2, 4] }, totem: { min: 1, top: [2] }, raft: { min: 1, top: [3, 4] }, lave: { min: 1, top: [4] },
  penalty: { min: 1, top: [2, 3] }, chamboule: { min: 1, top: [1, 3] }, bowling: { min: 1, top: [1, 2] }, pull: { min: 1, top: [1] }, tennis: { min: 1, top: [2, 4] },
  sumo: { min: 1, top: [3] }, laser: { min: 1, top: [4] }, barillet: { min: 2, top: [3, 4] }, peche: { min: 1, top: [1] },
  gribouille: { min: 2, top: [3, 4] }, rodeo: { min: 1, top: [3, 4] }, menteur: { min: 3, top: [4] }, fantomes: { min: 1, top: [2, 3, 4] },
  petanque: { min: 1, top: [2, 3, 4] }, encheres: { min: 2, top: [3, 4] }, soldes: { min: 1, top: [3, 4] }, peinture: { min: 1, top: [2, 3, 4] }, crepes: { min: 1, top: [2, 3, 4] }, pizza: { min: 1, top: [2, 3, 4] }, caisses: { min: 1, top: [2, 3, 4] }, cafe: { min: 1, top: [2, 3, 4] },
};
const carte = (id) => document.querySelector(`.cartes button[data-jeu="${id}"]`);
function majFiltre() {
  const n = joueurs.length;
  document.querySelectorAll('.cartes').forEach((c) => {
    const bs = [...c.children];
    bs.forEach((b) => {
      const I = INFO[b.dataset.jeu]; if (!I) return;
      let e = b.querySelector('.ideal'); if (!e) { e = document.createElement('span'); e.className = 'ideal'; b.appendChild(e); }
      const top = n > 0 && I.top.includes(n), peu = n > 0 && n < I.min;
      b.classList.toggle('top', top); b.classList.toggle('trop-peu', peu);
      e.textContent = peu ? `${I.min} joueurs min.` : '★';
      e.title = n === 1 ? 'Idéal en solo' : `Idéal à ${n}`;
    });
    // les jeux parfaits pour le nombre de joueurs passent en tête de leur rangée
    const rang = (b) => (b.classList.contains('top') ? 0 : b.classList.contains('trop-peu') ? 200 : 100) + +b.dataset.ordre;
    bs.sort((a, b) => rang(a) - rang(b)).forEach((b) => c.appendChild(b));
  });
  const nt = document.querySelectorAll('.cartes .jeu.top').length;
  $('#filtre-info').innerHTML = !n ? 'La télé pour regarder, les téléphones pour jouer'
    : `${n === 1 ? 'Seul' : n + ' joueurs'} : les <b>★ ${nt} jeux idéaux</b> passent en tête`;
}
// l'affiche à la une : les nouveautés défilent ; pendant le vote, c'est le jeu en tête qui s'affiche
const UNE = ['cafe', 'caisses', 'pizza', 'crepes', 'peinture'];
const vedette = { id: UNE[0], k: 0, vote: null };
function montrerVedette(id, tag) {
  const v = $('#vedette'), b = carte(id); if (!b) return;
  const changer = () => {
    vedette.id = id;
    const src = b.querySelector('img').getAttribute('src');
    v.querySelectorAll('img').forEach((i) => { i.src = src; });
    v.querySelector('.tag').textContent = tag;
    v.querySelector('.meta').textContent = b.querySelector('.meta').textContent;
    v.querySelector('.desc').textContent = b.querySelector('.desc').textContent;
    v.setAttribute('aria-label', 'À la une : ' + NOMS_JEUX[id]);
    v.classList.remove('change');
  };
  if (vedette.id === id && v.querySelector('.tag').textContent === tag) return;
  if (vedette.id === id) { changer(); return; }
  v.classList.add('change'); setTimeout(changer, 420);
}
function vedetteVote(t) {
  vedette.vote = t;
  $('#vedette').classList.toggle('vote-une', !!t);
  if (t) montrerVedette(t.id, `EN TÊTE DU VOTE · ${t.n} VOIX`);
  else montrerVedette(UNE[vedette.k % UNE.length], 'NOUVEAU');
  majPoints();
}
function majPoints() {
  $('#vedette .points').innerHTML = vedette.vote ? '' : UNE.map((_, i) => `<i class="${i === vedette.k % UNE.length ? 'on' : ''}"></i>`).join('');
}
setInterval(() => {
  if (jeu || vedette.vote || $('#vedette').matches(':hover')) return;
  vedette.k++; montrerVedette(UNE[vedette.k % UNE.length], 'NOUVEAU'); majPoints();
}, 7000);

// ---------- Le mode soirée : plusieurs jeux d'affilée, des points, un champion ----------
const POINTS = [10, 6, 4, 2];
const melange = (t) => { for (let i = t.length - 1; i > 0; i--) { const k = (Math.random() * (i + 1)) | 0; [t[i], t[k]] = [t[k], t[i]]; } return t; };
function programme(nb) {
  const n = Math.max(1, joueurs.length);
  const ok = Object.keys(INFO).filter((id) => n >= INFO[id].min);
  const top = melange(ok.filter((id) => INFO[id].top.includes(n))), autres = melange(ok.filter((id) => !INFO[id].top.includes(n)));
  // les jeux idéaux d'abord, en variant les familles
  const fam = (id) => carte(id).closest('.rangee').classList[1];
  const pris = [];
  for (const liste of [top, autres]) for (const id of liste) {
    if (pris.length >= nb) break;
    if (pris.filter((p) => fam(p) === fam(id)).length < Math.ceil(nb / 3)) pris.push(id);
  }
  for (const id of [...top, ...autres]) if (pris.length < nb && !pris.includes(id)) pris.push(id);
  return melange(pris);
}
function lancerSoiree(nb = nbSoiree) {
  finVote(); majVotes();
  if (jeu) jeu.sortir();
  jeu = null; cacherFin(); montrer(null);
  soiree = { prog: programme(nb), k: 0, pts: new Map(), gain: new Map(), compte: -1, etape: 'debut' };
  joueurs.forEach((j) => soiree.pts.set(j, 0));
  ecranSoiree();
  hote.diffuser({ t: 'soiree', etape: 'debut', prog: soiree.prog, k: 0, texte: 'Au programme : ' + soiree.prog.map((id) => NOMS_JEUX[id]).join(', ') });
  SON.fanfare();
  compteSoiree(4 + soiree.prog.length * .4, () => rideau(() => { $('#soiree').classList.remove('on'); choisirMaintenant(soiree.prog[0]); soiree.etape = 'jeu'; }));
}
function compteSoiree(s, fait) {
  clearTimeout(tSoiree);
  let n = Math.ceil(s);
  const tic = () => {
    const p = $('#soiree .pied .n'); if (p) p.textContent = n;
    if (n <= 0) { fait(); return; }
    n--; tSoiree = setTimeout(tic, 1000);
  };
  soiree.apres = fait;
  tic();
}
function classementSoiree() {
  const l = joueurs.map((j) => ({ j, pts: soiree.pts.get(j) || 0, gain: soiree.gain.get(j) || 0 })).sort((a, b) => b.pts - a.pts);
  l.forEach((x, i) => { x.rang = i && x.pts === l[i - 1].pts ? l[i - 1].rang : i + 1; });
  return l;
}
function compterSoiree(lignes) {
  if (soiree.compte === soiree.k) return;   // une seule fois par jeu
  soiree.compte = soiree.k; soiree.gain = new Map();
  let r = 0;
  lignes.forEach((l, i) => {
    if (!(i && l.valeur === lignes[i - 1].valeur)) r = i;
    const j = joueurs.find((x) => x === l.j); if (!j) return;
    const g = POINTS[r] || 1;
    soiree.gain.set(j, g); soiree.pts.set(j, (soiree.pts.get(j) || 0) + g);
  });
  const cl = classementSoiree(), dernier = soiree.k + 1 >= soiree.prog.length;
  $('#fin .s-bande').textContent = `Soirée · jeu ${soiree.k + 1}/${soiree.prog.length} · ` + cl.map((x) => `${x.j.nom} +${x.gain}`).join(' · ');
  setTimeout(() => cl.forEach((x) => hote.envoyer(x.j, { t: 'soiree', etape: 'jeu', prog: soiree.prog, rang: x.rang, gain: x.gain, pts: x.pts, k: soiree.k + 1, n: soiree.prog.length, dernier })), 120);
}
function boutonSoiree() {
  if (!soiree) return;
  if (soiree.etape === 'fin') { lancerSoiree(soiree.prog.length); return; }
  if (soiree.etape === 'entre' || soiree.etape === 'debut') { clearTimeout(tSoiree); soiree.apres && soiree.apres(); return; }   // on passe le décompte
  suiteSoiree();
}
function suiteSoiree() {
  if (!soiree || soiree.etape !== 'jeu') return;
  cacherFin();
  soiree.k++;
  if (soiree.k >= soiree.prog.length) { finSoiree(); return; }
  soiree.etape = 'entre';
  ecranSoiree();
  compteSoiree(8, () => rideau(() => { $('#soiree').classList.remove('on'); choisirMaintenant(soiree.prog[soiree.k]); soiree.etape = 'jeu'; }));
}
function finSoiree() {
  soiree.etape = 'fin';
  ecranSoiree();
  SON.fanfare();
  const cl = classementSoiree();
  cl.forEach((x) => hote.envoyer(x.j, { t: 'soiree', etape: 'fin', prog: soiree.prog, k: soiree.prog.length, rang: x.rang, pts: x.pts, texte: x.rang === 1 ? `Champion de la soirée avec ${x.pts} points !` : `${x.rang}e de la soirée avec ${x.pts} points` }));
}
function ecranSoiree() {
  const S = soiree, el = $('#soiree'), fin = S.etape === 'fin', cl = classementSoiree();
  el.classList.add('on'); el.classList.toggle('fin', fin);
  const max = Math.max(1, ...cl.map((x) => x.pts));
  if (fin) {
    const champs = cl.filter((x) => x.rang === 1);
    el.querySelector('.petit').textContent = 'Fin de la soirée';
    el.querySelector('h2').textContent = !champs.length ? 'Merci d\'avoir joué !' : champs.length > 1 ? `Égalité ! ${champs.map((x) => x.j.nom).join(' et ')}` : `${champs[0].j.nom}, champion de la soirée !`;
    el.querySelector('.champion img').src = champs.length ? (urlBuste(champs[0].j.slot, 'joie') || champs[0].j.portrait || '') : '';
  } else {
    el.querySelector('.petit').textContent = S.etape === 'debut' ? 'La soirée BOOMIX' : `Après le jeu ${S.k} sur ${S.prog.length}`;
    el.querySelector('h2').textContent = S.etape === 'debut' ? 'Au programme ce soir' : 'Classement de la soirée';
  }
  el.querySelector('.prog').innerHTML = fin ? '' : S.prog.map((id, i) => `<div style="--i:${S.etape === 'debut' ? i : 0}" class="${i < S.k ? 'fait' : i === S.k ? 'ici' : ''}"><img alt="" src="${carte(id).querySelector('img').getAttribute('src')}"><b>${i + 1}</b></div>`).join('');
  el.querySelector('.classe').innerHTML = cl.map((x) => `<div class="ligne${x.rang === 1 && x.pts ? ' premier' : ''}" style="--c:${COULEURS[x.j.slot]};--l:0%"><span class="r">${S.etape === 'debut' ? '' : x.rang === 1 ? '1er' : x.rang + 'e'}</span><img alt="" src="${urlBuste(x.j.slot, x.rang === 1 && x.pts ? 'joie' : 'normal') || x.j.portrait || ''}"><span class="n"><span></span>${S.etape === 'entre' && x.gain ? `<i>+${x.gain}</i>` : ''}</span><div class="barre"></div><span class="pts">${x.pts}<small> pts</small></span></div>`).join('');
  [...el.querySelectorAll('.ligne')].forEach((d, i) => { d.querySelector('.n span').textContent = cl[i].j.nom; requestAnimationFrame(() => requestAnimationFrame(() => d.style.setProperty('--l', (cl[i].pts / max * 100) + '%'))); });
  const suivant = S.prog[S.k];
  el.querySelector('.pied').innerHTML = fin ? `${S.prog.length} jeux joués · 10 points au 1er, 6 au 2e, 4 au 3e, 2 au 4e`
    : `${S.etape === 'debut' ? 'Premier jeu' : 'Prochain jeu'} : <b></b> dans <span class="n"></span> s<br><small>10 points au 1er, 6 au 2e, 4 au 3e, 2 au 4e</small>`;
  if (!fin) el.querySelector('.pied b').textContent = NOMS_JEUX[suivant];
  el.querySelector('.boutons').style.display = fin ? '' : 'none';
  const cf = el.querySelector('.confettis');
  cf.innerHTML = fin ? Array.from({ length: 60 }, (_, i) => `<i style="--x:${(Math.random() * 100).toFixed(1)}%;--c:${['#ff3fb4', '#36e3ff', '#ffc21a', '#8b3dff', '#7dff5a', '#fff'][i % 6]};--d:${(2.6 + Math.random() * 2.4).toFixed(2)}s;--t:${(-Math.random() * 5).toFixed(2)}s;--r:${Math.round(Math.random() * 900)}deg"></i>`).join('') : '';
}
$('#s-encore').onclick = () => soiree && lancerSoiree(soiree.prog.length);
$('#s-menu').onclick = () => menu();

// ---------- Écran de fin (commun aux jeux) ----------
let rejouer = null;
function afficherFin(titre, lignes, fnRejouer, sansBarre) {
  rejouer = fnRejouer;
  const enSoiree = soiree && jeu === JEUX[soiree.prog[soiree.k]];
  $('#fin').classList.toggle('soiree', !!enSoiree);
  $('#rejouer').textContent = enSoiree ? (soiree.k + 1 < soiree.prog.length ? 'Jeu suivant' : 'Le champion !') : 'Rejouer';
  $('#fin-menu').textContent = enSoiree ? 'Arrêter la soirée' : 'Menu';
  if (enSoiree) { rejouer = suiteSoiree; compterSoiree(lignes); }
  $('#fin h2').textContent = titre;
  const max = Math.max(1, ...lignes.map((l) => l.valeur));
  $('#podium').innerHTML = lignes.map((l, i) => {
    const rang = i && l.valeur === lignes[i - 1].valeur ? '=' : (i + 1) + (i ? 'e' : 'er');
    return `<div class="rang" style="--c:${COULEURS[l.j.slot]}"><span class="num">${rang}</span><img class="av" alt="" src="${urlBuste(l.j.slot, i === 0 ? 'joie' : 'normal') || l.j.portrait || ''}"><div><span class="n"></span><small></small>${sansBarre ? '' : `<div class="bar" style="width:${(l.valeur / max) * 100}%"></div>`}</div><span class="num">${sansBarre ? '' : (l.affiche ?? l.valeur)}</span></div>`;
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
  j.vit.montrer(j.perso); definirPerso(j.slot, j.perso); chargerMascotte();
  joueurs.push(j);
  if (jeu) jeu.ajout(j);
  majJoueurs();
  $('#joueurs').children[j.slot]?.classList.add('arrive');
  if (!jeu && window.BoomixLama) BoomixLama.joie(window.lamaMenu);
  SON.arrivee();
  return j;
}
function retirer(j) {
  if (jeu) jeu.retrait(j);
  votes.delete(j);
  joueurs.splice(joueurs.indexOf(j), 1);
  definirPerso(j.slot, null);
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
  majVotes();
}

// ---------- Le vote : chacun choisit sur son téléphone, le jeu le plus voté se lance ----------
const DUREE_VOTE = 20;
const votes = new Map();   // joueur -> id du jeu
let finChrono = 0, tChrono = 0, tirage = null;
const NOMS_JEUX = {};
document.querySelectorAll('button[data-jeu]').forEach((b) => {
  NOMS_JEUX[b.dataset.jeu] = b.querySelector('h2').firstChild.textContent.trim();
  b.dataset.ordre = [...b.parentNode.children].indexOf(b);
  const v = document.createElement('div'); v.className = 'votes'; b.appendChild(v);
});
const votants = () => joueurs.filter((j) => j.actif && !j.souris);
function finVote() { votes.clear(); finChrono = 0; clearInterval(tChrono); tChrono = 0; }
function majVotes() {
  const compte = {};
  votes.forEach((id) => { compte[id] = (compte[id] || 0) + 1; });
  document.querySelectorAll('button[data-jeu]').forEach((b) => {
    const id = b.dataset.jeu, qui = [...votes].filter(([, v]) => v === id).map(([j]) => j);
    b.classList.toggle('vote', qui.length > 0);
    b.querySelector('.votes').innerHTML = qui.map((j) => `<img alt="" style="--c:${COULEURS[j.slot]}" src="${urlBuste(j.slot, 'joie') || j.portrait || ''}">`).join('')
      + (qui.length ? `<b>${qui.length}</b>` : '');
  });
  const V = votants(), habille = V.some((j) => !j.persoOk);
  const ban = $('#bandeau-vote');
  const reste = finChrono ? Math.max(0, Math.ceil((finChrono - performance.now()) / 1000)) : 0;
  if (!V.length || jeu) ban.classList.remove('on');
  else if (tirage) ban.classList.add('on');
  else {
    ban.classList.add('on');
    ban.innerHTML = `<b>VOTEZ</b> sur votre téléphone · ${votes.size}/${V.length} vote${V.length > 1 ? 's' : ''}` + (finChrono ? ` · <span class="chrono">${reste} s</span>` : habille ? ' · on attend ceux qui s\'habillent' : '');
  }
  const nj = joueurs.length, ideal = Object.keys(INFO).filter((id) => nj && INFO[id].top.includes(nj)), peu = Object.keys(INFO).filter((id) => nj && nj < INFO[id].min);
  joueurs.forEach((j) => hote.envoyer(j, { t: 'votes', mien: votes.get(j) || null, compte, reste, n: votes.size, total: V.length, ideal, peu }));
  const tete = Object.keys(compte).filter((id) => JEUX[id]).sort((a, b) => compte[b] - compte[a])[0];
  vedetteVote(tete ? { id: tete, n: compte[tete] } : null);
}
function voter(j, id) {
  if (jeu || tirage || soiree || (!JEUX[id] && id !== 'soiree')) return;
  votes.set(j, id);
  verifierVote();
}
function verifierVote() {
  if (jeu || tirage) return;
  const V = votants();
  [...votes.keys()].forEach((j) => { if (!V.includes(j)) votes.delete(j); });
  const habille = V.some((j) => !j.persoOk);
  if (V.length && V.every((j) => votes.has(j))) { majVotes(); lancerTirage(); return; }
  // le chrono part au premier vote, une fois que tout le monde est habillé
  if (votes.size && !habille && !finChrono) {
    finChrono = performance.now() + DUREE_VOTE * 1000;
    tChrono = setInterval(() => {
      if (performance.now() >= finChrono) { clearInterval(tChrono); tChrono = 0; if (votes.size) lancerTirage(); else { finChrono = 0; majVotes(); } }
      else majVotes();
    }, 1000);
  }
  if (!votes.size && finChrono) { clearInterval(tChrono); tChrono = 0; finChrono = 0; }
  majVotes();
}
// le dépouillement : le plus voté gagne ; en cas d'égalité, une roulette entre les ex æquo
function lancerTirage() {
  if (tirage || jeu) return;
  clearInterval(tChrono); tChrono = 0;
  const compte = {};
  votes.forEach((id) => { compte[id] = (compte[id] || 0) + 1; });
  const max = Math.max(...Object.values(compte));
  const ex = Object.keys(compte).filter((id) => compte[id] === max);
  const gagnant = ex[(Math.random() * ex.length) | 0];
  const fans = [...votes].filter(([, v]) => v === gagnant).map(([j]) => j);
  tirage = { gagnant };
  $('#bandeau-vote').innerHTML = ex.length > 1 ? '<b>ÉGALITÉ !</b> la roulette tourne…' : '<b>LE VOTE EST CLOS</b>';
  hote.diffuser({ t: 'tirage', jeu: gagnant, nom: NOMS_JEUX[gagnant], egalite: ex.length > 1 });
  const cartes = ex.map((id) => document.querySelector(`button[data-jeu="${id}"]`));
  const annonce = () => {
    cartes.forEach((c) => c.classList.remove('roulette'));
    const carte = document.querySelector(`button[data-jeu="${gagnant}"]`);
    const a = $('#annonce');
    const vis = a.querySelector('.vis'); vis.innerHTML = ''; vis.className = 'vis ' + gagnant;
    const img = carte.querySelector('.eventail') || carte.querySelector('img,svg'); if (img) vis.appendChild(img.cloneNode(true));
    a.querySelector('h2').textContent = NOMS_JEUX[gagnant];
    a.querySelector('h2').className = gagnant;
    a.querySelector('.fans').innerHTML = fans.map((j) => `<span style="--c:${COULEURS[j.slot]}"><img alt="" src="${urlBuste(j.slot, 'joie') || j.portrait || ''}"><b></b></span>`).join('');
    [...a.querySelectorAll('.fans b')].forEach((b, i) => { b.textContent = fans[i].nom; });
    a.querySelector('.score').textContent = ex.length > 1 ? `Égalité à ${max} voix : la roulette a choisi !` : `${max} voix sur ${votes.size}`;
    const cpt = a.querySelector('.compte');
    a.classList.add('on'); sonAnnonce();
    let n = 3; cpt.textContent = n;
    const t = setInterval(() => {
      n--;
      if (n > 0) { cpt.textContent = n; cpt.style.animation = 'none'; void cpt.offsetWidth; cpt.style.animation = ''; return; }
      clearInterval(t);
      a.classList.remove('on'); tirage = null;
      choisir(gagnant);
    }, 900);
  };
  if (ex.length < 2) { setTimeout(annonce, 500); return; }
  // roulette : la lumière passe d'une carte à l'autre en ralentissant
  let k = 0, pas = 0; const tours = ex.length * 4 + ex.indexOf(gagnant);
  const tic = () => {
    cartes.forEach((c, i) => c.classList.toggle('roulette', i === k % ex.length));
    sonTic();
    if (pas >= tours) { setTimeout(annonce, 700); return; }
    pas++; k++;
    setTimeout(tic, 90 + pas * pas * 9);
  };
  tic();
}
function sonTic() { const a = audio(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.08, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + .08); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .09); }
function sonAnnonce() {
  const a = audio(); if (!a) return;
  [523, 659, 784, 1047].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + i * .11; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.15, t + .02); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g).connect(a.destination); o.start(t); o.stop(t + .4); });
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
  majFiltre();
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
    j.vit.montrer(j.perso); definirPerso(j.slot, j.perso); chargerMascotte(); majVestiaire(); verifierVote();
    return;
  }
  if (d.t === 'vote' && !jeu) { voter(j, d.jeu); return; }
  if (d.t === 'choisir' && !jeu) { voter(j, d.jeu); return; }
  if (soiree && d.t === 'lancer' && (soiree.etape === 'entre' || soiree.etape === 'fin' || $('#fin').style.display === 'flex')) { boutonSoiree(); return; }
  if (soiree && d.t === 'menu' && (soiree.etape === 'fin' || $('#fin').style.display === 'flex')) { menu(); return; }
  else if (d.t === 'menu') { if (jeu && jeu.peutQuitter()) menu(); }
  else if (jeu) jeu.reception(j, d);
}
function perte(conn) {
  const j = joueurs.find((x) => x.conn === conn);
  if (!j || !j.actif) return;
  j.actif = false; j.conn = null;
  majJoueurs(); verifierVote();
  // on garde la place 60 s pour une reconnexion
  setTimeout(() => { if (!j.actif && joueurs.includes(j)) retirer(j); }, 60000);
}

window.PULL.debug = { hote, JEUX, choisir, menu, lancerSoiree, get jeu() { return jeu; }, get soiree() { return soiree; } };
montrer(null);
majJoueurs();
vedetteVote(null);
ouvrir();
majSon();
