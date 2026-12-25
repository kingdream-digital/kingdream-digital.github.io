// BOOMIX : la manette (téléphone). Rejoindre, choisir un jeu, puis
// PULL ! (viser, tirer, recharger) ou BARILLET (faire tourner, appuyer sur la détente).
{
  const P = window.PULL;
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);
  const ecran = (id) => $$('.ecran').forEach((e) => e.classList.toggle('on', e.id === id));
  const vibre = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch {} };

  let peer = null, conn = null, nom = '', code = '', connecte = false, voulu = false;
  let jeu = 'menu';
  let mode = 'gyro', ori = null, centre = null, gyroVu = false;
  const vise = { x: 0, y: 0 }, envoye = { x: 9, y: 9 };
  const chambre = [true, true];
  P.debug = { vise, envoye, etat: () => ({ mode, ori, centre, jeu, ouvert: !!(conn && conn.open) }) };

  // ----- Accueil -----
  $('#code').value = (location.hash.slice(1) || '').toUpperCase().slice(0, 4);
  try { $('#prenom').value = localStorage.getItem('pull-prenom') || ''; } catch {}
  const majCode = () => {
    const c = $('#code').value;
    document.body.classList.toggle('avec-code', c.length === 4);
    $('#code-ok b').textContent = c;
  };
  majCode();
  $('#code-changer').onclick = () => { document.body.classList.remove('avec-code'); $('#code').select(); $('#code').focus(); };
  if ($('#code').value && !document.getElementById('intro-m')) $('#prenom').focus();
  const msg = (t) => { $('#msg').textContent = t; };

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault();
    code = $('#code').value.trim().toUpperCase();
    nom = $('#prenom').value.trim().slice(0, 14);
    if (code.length !== 4) return msg('Le code fait 4 caractères.');
    if (!nom) return msg('Indiquez votre prénom.');
    try { localStorage.setItem('pull-prenom', nom); } catch {}
    // iPhone : l'accès au gyroscope se demande au moment du clic
    // (orientation pour viser, mouvement pour lancer et ferrer : on demande les deux d'un coup)
    const demandes = [];
    try { if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') demandes.push(DeviceOrientationEvent.requestPermission().catch(() => {})); } catch {}
    try { if (window.DeviceMotionEvent && typeof DeviceMotionEvent.requestPermission === 'function') demandes.push(DeviceMotionEvent.requestPermission().catch(() => {})); } catch {}
    await Promise.all(demandes);
    reveil();
    voulu = true;
    msg('Connexion…');
    connecter();
  });

  // ----- Réseau -----
  function connecter() {
    if (!P.Peer) return msg('Bibliothèque réseau introuvable.');
    if (peer) try { peer.destroy(); } catch {}
    peer = new P.Peer(P.options());
    const delai = setTimeout(() => { if (!connecte) msg('La télé ne répond pas. Vérifiez le code.'); }, 12000);
    peer.on('open', () => {
      conn = peer.connect(P.prefixe + code, { serialization: 'json', reliable: true });
      conn.on('open', () => { clearTimeout(delai); connecte = true; conn.send({ t: 'bonjour', nom, perso: persoMemo() }); });
      conn.on('data', reception);
      conn.on('close', perdu);
      conn.on('error', perdu);
    });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') {
        clearTimeout(delai);
        if ($('#accueil').classList.contains('on')) msg('Code introuvable : vérifiez celui affiché sur la télé.');
        else setTimeout(() => voulu && !connecte && connecter(), 3000); // la télé se recharge : on réessaie
        return;
      }
      if (!connecte) msg('Problème réseau (' + e.type + '), nouvel essai…');
      setTimeout(() => voulu && !connecte && connecter(), 2500);
    });
  }
  function perdu() {
    if (!connecte) return;
    connecte = false;
    info('Connexion perdue, reconnexion…');
    setTimeout(() => voulu && !connecte && connecter(), 1500);
  }
  let monSlot = -1, monPortrait = '';
  const envoyer = (m) => { if (conn && conn.open) try { conn.send(m); } catch {} };

  function reception(d) {
    if (!d || typeof d !== 'object') return;
    if (d.t === 'complet') { voulu = false; msg('La partie est complète (4 joueurs).'); return; }
    if (d.t === 'bienvenue') {
      document.documentElement.style.setProperty('--c', d.couleur);
      $$('.num').forEach((e) => { e.textContent = d.slot + 1; });
      $$('.nom').forEach((e) => { e.textContent = d.nom; });
      monSlot = d.slot;
      if (d.perso) { cfg = PERSO.nettoyer(d.perso); memoriser(); }
      if (!d.persoOk) ouvrirPerso();
      // le portrait de son personnage remplace le numéro dès que la télé l'envoie (message « portrait »)
      return;
    }
    if (d.t === 'ecran') {
      if (habillage) { attente = d; return; }
      appliquerEcran(d);
      return;
    }
    if (d.t === 'pn') { grignote(); return; }
    if (d.t === 'votes') { majVotesTel(d); return; }
    if (d.t === 'tirage') {
      if (!habillage) { voile(d.nom, d.egalite ? 'Égalité : la roulette a choisi. Regardez la télé !' : 'C\'est le plus voté. Regardez la télé !'); vibre([30, 60, 30, 60, 120]); }
      return;
    }
    if (d.t === 'portrait' && typeof d.url === 'string' && d.url.startsWith('data:image/')) {
      monPortrait = d.url;
      $$('.pastille').forEach((e) => { e.style.backgroundImage = `url("${d.url}")`; e.classList.add('portrait', 'perso'); });
      return;
    }
    if (d.t === 'te') { retourTennis(d.ev); return; }
    if (d.t === 'la') { retourLaser(d.ev); return; }
    if (d.t === 'rf') { rfMaj(d); return; }
    if (d.t === 'rfe') { retourRaft(d.ev); return; }
    if (d.t === 'lz') { lzPos = d; carteLaser(); return; }
    if (d.t === 'sb') { retourSumo(d); return; }
    if (d.t === 'lv') { retourLave(d); return; }
    if (d.t === 'st') { retourStatues(d); return; }
    if (d.t === 'ng') { retourNage(d); return; }
    if (d.t === 'gb') { retourGribouille(d); return; }
    if (d.t === 'mt') { retourMenteur(d); return; }
    if (d.t === 'fa') { retourFantomes(d); return; }
    if (d.t === 'pq') { retourPetanque(d); return; }
    if (d.t === 'en') { retourEncheres(d); return; }
    if (d.t === 'so') { retourSoldes(d); return; }
    if (d.t === 'pt') { retourPeinture(d); return; }
    if (d.t === 'cs') { retourCaisses(d); return; }
    if (d.t === 'gc') { gcPlateau(d); return; }
    if (d.t === 'gce') { retourCafe(d); return; }
    if (d.t === 'cr') { retourCrepes(d); return; }
    if (d.t === 'pz') { retourPizza(d); return; }
    if (d.t === 'ro') { retourRodeo(d); return; }
    if (d.t === 'pn') { retourPenalty(d); return; }
    if (d.t === 'ct') { retourChamboule(d); return; }
    if (d.t === 'tt') { retourTotem(d); return; }
    if (d.t === 'pc') { majCombat(d); return; }
    if (d.t === 'touche') {
      $('#score').textContent = d.score;
      vibre([40, 40, 80]);
      info(d.pts === 2 ? 'DOUBLÉ ! +2' : d.pts ? 'Touché ! +1' : 'Touché !');
    }
    if (d.t === 'soiree') {
      const prog = (pr, k) => { $('#vProg').innerHTML = (pr || []).map((id, i) => `<span class="${i < k ? 'fait' : i === k ? 'ici' : ''}"><img alt="" src="vignettes/petites/${id}.webp"></span>`).join(''); };
      if (d.etape === 'debut') {
        voile('SOIRÉE !', 'Au programme ce soir. Regardez la télé !'); $('#voile').classList.add('soiree'); prog(d.prog, 0);
        vibre([30, 60, 30, 60, 120]); return;
      }
      if (d.etape === 'jeu') {
        voile(d.rang === 1 ? '1er' : d.rang + 'e', `Jeu ${d.k} sur ${d.n} de la soirée`, true);
        $('#voile').classList.add('soiree'); $('#vPts').innerHTML = `<i>+${d.gain}</i>${d.pts} pts`; prog(d.prog, d.k);
        $('#vRejouer').textContent = d.dernier ? 'Le champion !' : 'Jeu suivant'; $('#vMenu').textContent = 'Arrêter la soirée';
      }
      if (d.etape === 'fin') {
        voile(d.rang === 1 ? 'CHAMPION !' : d.rang + 'e', d.rang === 1 ? 'Vous gagnez la soirée !' : 'de la soirée', true);
        $('#voile').classList.add('soiree'); $('#vPts').textContent = `${d.pts} pts`; prog(d.prog, d.k);
        $('#vRejouer').textContent = 'Nouvelle soirée'; $('#vMenu').textContent = 'Menu';
        if (d.rang === 1) vibre([60, 60, 60, 60, 200]);
      }
      const av = $('#vAv'); if (av && monPortrait) { av.src = monPortrait; av.style.display = ''; }
      return;
    }
    if (d.t === 'resultat') {
      voile(d.rang === 1 ? '1er' : d.rang + 'e', d.texte || '', true);
      const av = $('#vAv'); if (av && monPortrait) { av.src = monPortrait; av.style.display = ''; }
    }
  }

  function appliquerEcran(d) {
    if (d.jeu !== jeu || d.phase !== 'fin') voile('');
    jeu = d.jeu;
    if (jeu === 'menu') ecran('menu-m');
    if (jeu === 'pull') {
      ecran('pull');
      if (typeof d.score === 'number') $('#score').textContent = d.score;
      choisirMode(mode); majArme(); envoyer({ t: 'munitions', n: charge() });
      setPhase(d.phase);
    }
    if (jeu === 'barillet') { ecran('bar-m'); majBarillet(d); }
    if (jeu === 'peche') { ecran('pe-m'); majPeche(d); }
    if (jeu === 'bowling') { ecran('bo-m'); majBowling(d); }
    if (jeu === 'tennis') { ecran('te-m'); majTennis(d); }
    if (jeu === 'laser') { ecran('lz-m'); majLaser(d); }
    if (jeu === 'raft') { ecran('rf-m'); majRaft(d); }
    if (jeu === 'sumo') { ecran('sb-m'); majSumo(d); }
    if (jeu === 'lave') { ecran('lv-m'); majLave(d); }
    if (jeu === 'chamboule') { ecran('ct-m'); majChamboule(d); }
    if (jeu === 'statues') { ecran('st-m'); majStatues(d); }
    if (jeu === 'nage') { ecran('ng-m'); majNage(d); }
    if (jeu === 'penalty') { ecran('pn-m'); majPenalty(d); }
    if (jeu === 'totem') { ecran('tt-m'); majTotem(d); }
    if (jeu === 'gribouille') { ecran('gb-m'); majGribouille(d); }
    if (jeu === 'rodeo') { ecran('ro-m'); majRodeo(d); }
    if (jeu === 'menteur') { ecran('mt-m'); majMenteur(d); }
    if (jeu === 'fantomes') { ecran('fa-m'); majFantomes(d); }
    if (jeu === 'petanque') { ecran('pq-m'); majPetanque(d); }
    if (jeu === 'encheres') { ecran('en-m'); majEncheres(d); }
    if (jeu === 'soldes') { ecran('so-m'); majSoldes(d); }
    if (jeu === 'crepes') { ecran('cr-m'); majCrepes(d); }
    if (jeu === 'pizza') { ecran('pz-m'); majPizza(d); }
    if (jeu === 'peinture') { ecran('pt-m'); majPeinture(d); }
    if (jeu === 'caisses') { ecran('cs-m'); majCaisses(d); }
    if (jeu === 'cafe') { ecran('gc-m'); majCafe(d); }
  }

  // ----- Menu -----
  // le vote : on touche le jeu qu'on veut (on peut changer d'avis) ; le plus voté se lance sur la télé
  $$('[data-choix]').forEach((b) => {
    const n = document.createElement('i'); n.className = 'nbv'; b.appendChild(n);
    b.onclick = () => {
      vibre(20); envoyer({ t: 'vote', jeu: b.dataset.choix });
      $$('[data-choix]').forEach((x) => x.classList.toggle('mien', x === b));
    };
  });
  function majVotesTel(d) {
    $$('[data-choix]').forEach((b) => {
      const n = (d.compte && d.compte[b.dataset.choix]) || 0;
      b.classList.toggle('mien', d.mien === b.dataset.choix);
      const i = b.querySelector('.nbv'); i.textContent = n ? n + (n > 1 ? ' voix' : ' voix') : ''; i.style.display = n ? '' : 'none';
      b.classList.toggle('top', !!(d.ideal && d.ideal.includes(b.dataset.choix)));
      b.classList.toggle('peu', !!(d.peu && d.peu.includes(b.dataset.choix)));
    });
    $('#vote-info').textContent = d.total ? `${d.n}/${d.total} vote${d.total > 1 ? 's' : ''}` + (d.reste ? ` · ${d.reste} s` : '') : '';
  }
  function voile(grand, texte, boutons) {
    $('#vAv').style.display = 'none';
    $('#voile').classList.toggle('on', !!grand);
    $('#vGrand').textContent = grand || '';
    $('#vTexte').textContent = texte || '';
    $('#vRejouer').style.display = boutons ? '' : 'none';
    $('#vRejouer').textContent = 'Rejouer'; $('#vMenu').textContent = 'Menu';
    $('#voile').classList.remove('soiree');
    $('#vMenu').style.display = boutons ? '' : 'none';
  }
  $('#vRejouer').onclick = () => { envoyer({ t: 'lancer' }); voile(''); };
  $('#vMenu').onclick = () => { envoyer({ t: 'menu' }); voile(''); };


  // ================= LE PERSONNAGE =================
  // Après le prénom, on habille son personnage ; la télé le montre en direct dans son vestiaire.
  const PERSO = window.PERSO;
  let cfg = null, habillage = false, attente = null, onglet = 'peau', icones = null, envoiT = 0, envoiPlanifie = null;
  function persoMemo() { try { return JSON.parse(localStorage.getItem('perso-cfg') || 'null'); } catch { return null; } }
  function memoriser() { try { localStorage.setItem('perso-cfg', JSON.stringify(cfg)); } catch {} }
  cfg = PERSO.nettoyer(persoMemo() || PERSO.auHasard());
  fetch('perso/calques.json?v=11').then((r) => r.json()).then((m) => { icones = m.icones; if (habillage) dessinerOnglet(); }).catch(() => {});

  function envoyerPerso(ok) {
    clearTimeout(envoiPlanifie);
    const go = () => { envoiT = performance.now(); envoyer({ t: 'perso', cfg, ok: !!ok }); };
    const reste = 70 - (performance.now() - envoiT);
    if (ok || reste <= 0) go(); else envoiPlanifie = setTimeout(go, reste);
  }
  function ouvrirPerso() {
    habillage = true; attente = null;
    voile('');
    ecran('perso-m');
    dessinerOnglet();
    envoyerPerso(false);
  }
  function choisirPerso(cle, val) {
    cfg[cle] = val; memoriser(); vibre(12);
    dessinerOnglet(); envoyerPerso(false);
  }
  const echap = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function ronds(cle, liste) {
    return '<div class="pm-grille ronds">' + liste.map(([v, nom]) =>
      `<button class="pm-rond${cfg[cle] === v ? ' on' : ''}" style="--v:${v}" data-cle="${cle}" data-val="${v}" aria-label="${echap(nom)}"></button>`).join('') + '</div>';
  }
  function tuiles(cle, liste, prefixe) {
    return '<div class="pm-grille">' + liste.map(([v, nom]) => {
      const k = icones && icones.ordre[prefixe + v];
      let ic = '<i class="vide"></i>';
      if (k !== undefined) {
        const n = Object.keys(icones.ordre).length;
        ic = `<i class="ic" style="background-size:${n * 100}% 100%;background-position:${(k / (n - 1)) * 100}% 0"></i>`;
      }
      return `<button class="pm-opt${cfg[cle] === v ? ' on' : ''}" data-cle="${cle}" data-val="${v}">${ic}<span>${echap(nom)}</span></button>`;
    }).join('') + '</div>';
  }
  function dessinerOnglet() {
    $$('#pm-onglets button').forEach((b) => b.classList.toggle('on', b.dataset.onglet === onglet));
    let h = '';
    if (onglet === 'peau') h = '<h3>Couleur du visage</h3>' + ronds('peau', PERSO.PEAUX);
    if (onglet === 'tenue') {
      h = '<h3>Le haut</h3>' + tuiles('haut', PERSO.HAUTS, 'base_');
      h += '<h3>Couleur principale</h3>' + ronds('c1', PERSO.COULEURS);
      h += '<h3>Finitions</h3>' + ronds('c2', PERSO.COULEURS);
    }
    if (onglet === 'tete') {
      h = '<h3>Capuche, chapeau ou rien</h3>' + tuiles('tete', PERSO.TETES, 'tete_');
      if (cfg.tete.startsWith('capuche')) h += (cfg.tete === 'capuche' ? '' : '<h3>Oreilles, cornes et piques</h3>' + ronds('cc', PERSO.COULEURS)) + '<p class="note">La capuche prend la couleur principale de la tenue.</p>';
      else if (!PERSO.TETE_FIXE.includes(cfg.tete)) h += '<h3>Couleur du chapeau</h3>' + ronds('cc', PERSO.COULEURS);
    }
    if (onglet === 'acc') {
      h = '<h3>Sur la tête</h3>' + tuiles('vis', PERSO.VISAGES, 'acc_');
      if (!PERSO.VIS_FIXE.includes(cfg.vis)) h += '<h3>Sa couleur</h3>' + ronds('cv', PERSO.COULEURS);
      h += '<h3>Autour du cou</h3>' + tuiles('acc', PERSO.ACCS, 'acc_');
      if (cfg.acc !== 'aucun') h += '<h3>Sa couleur</h3>' + ronds('ca', PERSO.COULEURS);
    }
    if (onglet === 'dos') {
      h = '<h3>Ailes, sac à dos ou cape</h3>' + tuiles('dos', PERSO.DOS, 'dos_');
      if (PERSO.DOS_COULEUR.includes(cfg.dos)) h += '<h3>Sa couleur</h3>' + ronds('cd', PERSO.COULEURS);
    }
    const zone = $('#pm-choix'), haut = zone.scrollTop;
    zone.innerHTML = h;
    zone.scrollTop = haut;
  }
  $('#pm-choix').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cle]'); if (!b) return;
    choisirPerso(b.dataset.cle, b.dataset.val);
  });
  $$('#pm-onglets button').forEach((b) => b.onclick = () => { onglet = b.dataset.onglet; vibre(8); $('#pm-choix').scrollTop = 0; dessinerOnglet(); });
  $('#pm-hasard').onclick = () => { cfg = PERSO.nettoyer(PERSO.auHasard()); memoriser(); vibre([10, 30, 10]); dessinerOnglet(); envoyerPerso(false); };
  $('#pm-valider').onclick = () => {
    habillage = false; vibre([20, 40, 60]);
    envoyerPerso(true);
    const d = attente; attente = null;
    if (d) appliquerEcran(d); else { jeu = 'menu'; ecran('menu-m'); }
  };
  $('#m-perso').onclick = () => { vibre(15); ouvrirPerso(); };

  // ================= PULL ! =================
  function setPhase(p) {
    const repos = p === 'salle' || p === 'fin';
    $('#lancer').style.display = repos ? '' : 'none';
    $('#p-menu').style.display = repos ? '' : 'none';
    if (p === 'salle') info('Entraînement : la partie démarre quand quelqu\'un appuie sur « Lancer ».');
    if (p === 'compte') info('Prêt… visez !');
    if (p === 'jeu') info('Cassez un maximum de plateaux !');
  }
  $('#lancer').onclick = () => envoyer({ t: 'lancer' });
  $('#p-menu').onclick = () => envoyer({ t: 'menu' });
  function info(t) { $('#info').textContent = t; }

  // visée
  addEventListener('deviceorientation', (e) => {
    if (e.alpha == null || e.beta == null) return;
    gyroVu = true;
    ori = { a: e.alpha, b: e.beta };
    if (!centre) centre = { ...ori };
  });
  function choisirMode(m) {
    if (m === 'gyro' && !gyroVu) {
      setTimeout(() => { if (mode === 'gyro' && !gyroVu) { choisirMode('doigt'); info('Capteur de mouvement indisponible : visée au doigt.'); } }, 1500);
    }
    mode = m;
    $('#mGyro').classList.toggle('on', m === 'gyro');
    $('#mDoigt').classList.toggle('on', m === 'doigt');
    $('#pave').style.display = m === 'doigt' ? 'grid' : 'none';
    if (m === 'gyro') centre = ori ? { ...ori } : null;
  }
  $('#mGyro').onclick = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    choisirMode('gyro');
  };
  $('#mDoigt').onclick = () => choisirMode('doigt');
  $('#centrer').onclick = () => {
    if (mode === 'gyro' && ori) centre = { ...ori };
    vise.x = 0; vise.y = 0;
    vibre(20); info('Viseur recentré : pointez le centre de l\'écran.');
  };
  const borne = (v) => Math.max(-1.1, Math.min(1.1, v));
  {
    const pave = $('#pave'); let der = null;
    pave.addEventListener('pointerdown', (e) => { der = { x: e.clientX, y: e.clientY }; pave.setPointerCapture(e.pointerId); });
    pave.addEventListener('pointermove', (e) => {
      if (!der) return;
      const r = pave.getBoundingClientRect(), s = 2.6 / Math.max(r.width, 200);
      vise.x = borne(vise.x + (e.clientX - der.x) * s);
      vise.y = borne(vise.y - (e.clientY - der.y) * s);
      der = { x: e.clientX, y: e.clientY };
    });
    const fin = () => { der = null; };
    pave.addEventListener('pointerup', fin); pave.addEventListener('pointercancel', fin);
  }
  setInterval(() => {
    if (jeu !== 'pull') return;
    if (mode === 'gyro' && ori && centre) {
      const da = ((ori.a - centre.a + 540) % 360) - 180; // tourner à gauche = alpha augmente
      const db = ori.b - centre.b; // lever le haut du téléphone = beta augmente
      vise.x = borne(vise.x + (-da / 22 - vise.x) * .6);
      vise.y = borne(vise.y + (db / 16 - vise.y) * .6);
    }
    if (Math.abs(vise.x - envoye.x) + Math.abs(vise.y - envoye.y) > .003) {
      envoye.x = vise.x; envoye.y = vise.y;
      envoyer({ t: 'vise', x: +vise.x.toFixed(4), y: +vise.y.toFixed(4) });
    }
  }, 33);

  // tirer et recharger
  const charge = () => chambre.filter(Boolean).length;
  function majArme() {
    $$('.trou').forEach((t, i) => t.classList.toggle('plein', chambre[i]));
    const vides = 2 - charge();
    $$('.cart').forEach((c, i) => c.classList.toggle('vide', i >= vides));
    $('#feu').classList.toggle('vide', !charge());
    $('#indice').textContent = vides ? 'Glissez les cartouches dans les canons' : 'Chargé !';
  }
  let ac = null;
  function sonClic() {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.value = 1800;
      g.gain.setValueAtTime(.15, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .05);
      o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + .05);
    } catch {}
  }
  $('#feu').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const i = chambre.indexOf(true);
    if (i < 0) { vibre([15, 40, 15]); sonClic(); $('#indice').textContent = 'Rechargez !'; return; }
    chambre[i] = false;
    vibre(60);
    envoyer({ t: 'feu', x: +vise.x.toFixed(4), y: +vise.y.toFixed(4) });
    envoyer({ t: 'munitions', n: charge() });
    majArme();
  });
  $$('.cart').forEach((c) => {
    let dep = null;
    c.addEventListener('pointerdown', (e) => { dep = { x: e.clientX, y: e.clientY }; c.setPointerCapture(e.pointerId); c.classList.remove('tire'); });
    c.addEventListener('pointermove', (e) => { if (dep) c.style.transform = `translate(${e.clientX - dep.x}px,${e.clientY - dep.y}px)`; });
    const lacher = (e) => {
      if (!dep) return;
      const r = $('#chambre').getBoundingClientRect(), cr = c.getBoundingClientRect();
      const cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
      const dedans = cx > r.left - 30 && cx < r.right + 30 && cy > r.top - 30 && cy < r.bottom + 40;
      const versLeHaut = e.clientY - dep.y < -50;
      dep = null;
      c.classList.add('tire'); c.style.transform = '';
      if ((dedans || versLeHaut) && e.type === 'pointerup') {
        const i = chambre.indexOf(false);
        if (i >= 0) { chambre[i] = true; vibre(25); envoyer({ t: 'munitions', n: charge() }); majArme(); }
      }
    };
    c.addEventListener('pointerup', lacher); c.addEventListener('pointercancel', lacher);
  });

  // ================= BARILLET =================
  let bEtat = '', angle = 0, cle = '';
  const cyl = $('#b-cyl'), rot = $('#b-rot');
  const tourneCyl = (a, dur = 0) => {
    rot.style.transition = dur ? `transform ${dur}s cubic-bezier(.15,.85,.25,1)` : 'none';
    rot.style.transform = `rotate(${a}deg)`;
  };
  function majBarillet(d) {
    bEtat = d.etape;
    const t = $('#b-titre'), x = $('#b-texte');
    const k = d.etape + '|' + d.resultat + '|' + d.courant;
    const nouveau = k !== cle; cle = k;
    $('#b-tourner').style.display = d.etape === 'tourner' ? '' : 'none';
    $('#b-joker').style.display = d.etape === 'tirer' && d.joker ? '' : 'none';
    $('#b-detente').style.display = d.etape === 'tirer' ? '' : 'none';
    $('#b-lancer').style.display = d.phase === 'attente' ? '' : 'none';
    $('#b-lancer').disabled = d.nb < 2;
    $('#b-menu').style.display = d.phase !== 'jeu' ? '' : 'none';
    cyl.classList.toggle('actif', d.etape === 'tourner');
    if (d.phase === 'attente') { t.textContent = 'BARILLET'; x.textContent = d.nb < 2 ? 'Il faut au moins 2 joueurs.' : 'Prêts ? Lancez la partie.'; }
    else if (d.phase === 'fin') { t.textContent = 'Fin de la partie'; x.textContent = 'Les résultats arrivent sur la télé.'; }
    else if (d.etape === 'tourner') { t.textContent = 'Joker !'; x.textContent = 'Balayez le barillet pour le faire tourner : le risque repart à 1 sur 6'; if (nouveau) vibre([30, 60, 30]); }
    else if (d.etape === 'rotation') { t.textContent = 'Ça tourne…'; x.textContent = ''; if (nouveau) { angle += 360 * (3 + Math.random() * 3) + Math.random() * 360; tourneCyl(angle, d.duree || 2.5); } }
    else if (d.etape === 'tirer') {
      t.textContent = 'À vous !';
      x.textContent = `Risque : ${d.risque === 1 ? '100 %' : '1 sur ' + d.risque}. Maintenez la détente jusqu'au bout` + (d.joker ? ', ou jouez votre joker (une fois par partie).' : '.');
      if (nouveau) vibre([30, 60, 30]);
    }
    else if (d.etape === 'suspense') { t.textContent = '…'; x.textContent = ''; }
    else if (d.etape === 'resultat') {
      t.textContent = d.resultat === 'clic' ? 'Clic… ouf !' : 'PAN !'; x.textContent = d.resultat === 'clic' ? 'Vous êtes sauvé pour ce tour.' : '';
      if (nouveau) { flash(d.resultat); vibre(d.resultat === 'clic' ? 50 : [300, 100, 500]); }
    } else if (d.etape === 'elimine') {
      t.textContent = d.resultat === 'pan' && nouveau ? 'PAN ! Éliminé' : 'Éliminé !'; x.textContent = 'Regardez la suite à la télé.';
      if (nouveau && d.resultat === 'pan') { flash('pan'); vibre([300, 100, 500]); }
    } else { // regarde
      t.textContent = d.courant ? `Au tour de ${d.courant}` : 'BARILLET';
      x.textContent = d.resultat === 'clic' ? `Clic… ${d.courant} s'en sort.` : d.resultat === 'pan' ? `PAN ! ${d.courant} est éliminé.` : `Risque : ${d.risque === 1 ? '100 %' : '1 sur ' + d.risque} · croisez les doigts…`;
      if (nouveau && d.resultat === 'pan') vibre(80);
    }
  }
  function flash(c) { const e = $('#bar-m'); e.classList.remove('pan', 'clic'); void e.offsetWidth; e.classList.add(c); }
  // balayer le barillet
  {
    let dep = null, derniers = [];
    cyl.addEventListener('pointerdown', (e) => {
      if (bEtat !== 'tourner') return;
      cyl.setPointerCapture(e.pointerId);
      const r = cyl.getBoundingClientRect();
      dep = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, a0: angle };
      dep.prec = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      derniers = [{ a: angle, t: performance.now() }];
    });
    cyl.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const a = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      let da = (a - dep.prec) * 180 / Math.PI; if (da > 180) da -= 360; if (da < -180) da += 360;
      dep.prec = a; angle += da; tourneCyl(angle);
      derniers.push({ a: angle, t: performance.now() }); if (derniers.length > 6) derniers.shift();
    });
    const lacher = () => {
      if (!dep) return; dep = null;
      const a = derniers[0], b = derniers[derniers.length - 1];
      const vitesse = Math.abs(b.a - a.a) / Math.max(16, b.t - a.t); // degrés par ms
      if (vitesse > .25) lancerRotation(Math.min(1, vitesse / 2.5));
    };
    cyl.addEventListener('pointerup', lacher); cyl.addEventListener('pointercancel', lacher);
  }
  function lancerRotation(force) { if (bEtat !== 'tourner') return; bEtat = 'envoye'; vibre(30); envoyer({ t: 'tourne', force }); }
  $('#b-tourner').onclick = () => lancerRotation(.5 + Math.random() * .5);
  $('#b-joker').onclick = () => { if (bEtat !== 'tirer') return; bEtat = 'tourner'; vibre(40); envoyer({ t: 'joker' }); };
  // maintenir la détente
  {
    const b = $('#b-detente'); let debut = 0, raf = 0;
    const DUREE = 900;
    const stop = () => { cancelAnimationFrame(raf); debut = 0; b.style.setProperty('--p', 0); };
    b.addEventListener('pointerdown', (e) => {
      if (bEtat !== 'tirer') return;
      b.setPointerCapture(e.pointerId); debut = performance.now();
      const pas = () => {
        const p = Math.min(1, (performance.now() - debut) / DUREE);
        b.style.setProperty('--p', p);
        if (p >= 1) { stop(); bEtat = 'envoye'; vibre(80); envoyer({ t: 'detente' }); return; }
        if (p > .3) vibre(8);
        raf = requestAnimationFrame(pas);
      };
      raf = requestAnimationFrame(pas);
    });
    b.addEventListener('pointerup', stop); b.addEventListener('pointercancel', stop);
  }
  $('#b-lancer').onclick = () => envoyer({ t: 'lancer' });
  $('#b-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= LA PÊCHE =================
  let peEtape = '', peCle = '', tLance = 0, tFerre = 0, aTire = false;
  const kg = (v) => (+v || 0).toFixed(1).replace('.', ',') + ' kg';
  function zonePeche(id) { $$('#pe-zone .pz').forEach((z) => z.classList.toggle('on', z.id === id)); }
  function majPeche(d) {
    peEtape = d.etape;
    const t = $('#pe-titre'), x = $('#pe-texte'), e = d.etape, k = e + '|' + d.poisson + '|' + d.info;
    const nouveau = k !== peCle; peCle = k;
    $('#pe-score').textContent = kg(d.score);
    $('#pe-m').classList.toggle('mord', e === 'mord');
    $('#pe-bouchon').classList.toggle('mord', e === 'mord');
    $('#pe-ferrer').style.display = e === 'flotte' || e === 'mord' ? '' : 'none';
    $('#pe-relancer').style.display = e === 'flotte' ? '' : 'none';
    $('#pe-go').style.display = d.phase === 'salle' || d.phase === 'fin' ? '' : 'none';
    $('#pe-menu').style.display = d.phase === 'salle' || d.phase === 'fin' ? '' : 'none';
    const chrono = d.phase === 'jeu' && d.reste > 0 ? ` · ${Math.floor(d.reste / 60)}:${String(d.reste % 60).padStart(2, '0')}` : '';
    if (e === 'lancer') {
      zonePeche('pe-lancer-z');
      t.textContent = d.phase === 'salle' ? 'Entraînement' : 'Lancez !' ;
      x.textContent = 'Un grand geste de canne vers l\'avant, ou glissez vers le haut' + chrono;
    } else if (e === 'vol' || e === 'flotte') {
      zonePeche('pe-bouchon');
      t.textContent = 'Patience…';
      x.textContent = (d.info || 'Ferrez quand le bouchon plonge') + chrono;
    } else if (e === 'mord') {
      zonePeche('pe-bouchon');
      t.textContent = 'ÇA MORD !'; x.textContent = 'Ferrez : un coup sec vers le haut, ou le bouton';
      if (nouveau) vibre([200, 60, 200]);
    } else if (e === 'combat') {
      zonePeche('pe-combat');
      t.textContent = 'Ferré !'; x.textContent = 'Tournez le doigt sur le moulinet. Il tire ? Arrêtez !';
      if (nouveau) { vibre(120); aTire = false; majCombat({ tension: .2, tire: false }); }
    } else if (e === 'prise') {
      zonePeche('pe-prise');
      t.textContent = 'Attrapé !';
      $('#pe-pgrand').textContent = d.poisson;
      $('#pe-ppetit').textContent = d.poids ? kg(d.poids) : '0 kg… mais quel style !';
      x.textContent = '';
      if (nouveau) vibre([60, 40, 60, 40, 160]);
    } else if (e === 'rate') {
      zonePeche('pe-prise');
      t.textContent = 'Raté !';
      $('#pe-pgrand').textContent = /cass/i.test(d.info) ? 'CASSÉ !' : 'Échappé…';
      $('#pe-ppetit').textContent = d.info;
      x.textContent = '';
      if (nouveau) vibre([300]);
    } else {
      zonePeche('pe-prise');
      $('#pe-pgrand').textContent = '';
      if (e === 'attente') { t.textContent = 'Prêts ?'; $('#pe-ppetit').textContent = 'Regardez la télé…'; }
      else { t.textContent = d.phase === 'fin' ? 'Fin de la partie' : 'Temps écoulé !'; $('#pe-ppetit').textContent = d.phase === 'fin' ? 'Les résultats arrivent sur la télé.' : 'On attend les derniers combats…'; }
      x.textContent = '';
    }
  }
  function grignote() { const b = $('#pe-bouchon'); b.classList.remove('grignote'); void b.offsetWidth; b.classList.add('grignote'); vibre(25); }
  function majCombat(d) {
    const p = Math.max(0, Math.min(1, d.tension));
    const barre = $('#pe-tens i');
    barre.style.width = (p * 100) + '%';
    barre.style.background = p > .75 ? '#ff4d4d' : p > .5 ? '#ffb020' : '#58c25e';
    $('#pe-combat').classList.toggle('tire', !!d.tire);
    $('#pe-alerte').textContent = d.tire ? 'IL TIRE ! Stop !' : p > .75 ? 'Doucement…' : 'Moulinez !';
    if (d.tire && !aTire) vibre([150, 50, 150, 50, 150]);
    aTire = !!d.tire;
  }
  function lancerLigne(x, p) {
    if (peEtape !== 'lancer') return;
    peEtape = 'envoye'; tLance = performance.now();
    vibre(40);
    envoyer({ t: 'lance', x: +x.toFixed(2), p: +p.toFixed(2) });
  }
  function ferrerLigne() {
    if (peEtape !== 'flotte' && peEtape !== 'mord') return;
    if (performance.now() - tFerre < 700) return;
    tFerre = performance.now();
    vibre(50); envoyer({ t: 'ferre' });
  }
  // glisser vers le haut pour lancer
  {
    const z = $('#pe-lancer-z'); let dep = null;
    z.addEventListener('pointerdown', (e) => { dep = { x: e.clientX, y: e.clientY, t: performance.now() }; z.setPointerCapture(e.pointerId); });
    const fin = (e) => {
      if (!dep) return;
      const dy = dep.y - e.clientY, dx = e.clientX - dep.x, dt = Math.max(40, performance.now() - dep.t), r = z.getBoundingClientRect();
      dep = null;
      if (dy < 40 || e.type !== 'pointerup') return;
      const p = Math.max(.15, Math.min(1, dy / r.height * .55 + (dy / dt) / 2.4 * .6));
      lancerLigne(Math.max(-1, Math.min(1, dx / (r.width * .5))), p);
    };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  // geste de canne (capteur de mouvement) : lancer, puis ferrer
  {
    let pic = 0, mesure = 0;
    addEventListener('devicemotion', (e) => {
      if (jeu !== 'peche') return;
      const r = e.rotationRate; if (!r) return;
      const m = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
      if (peEtape === 'lancer') {
        if (!mesure && m > 300) { mesure = performance.now(); pic = m; }
        if (mesure) {
          pic = Math.max(pic, m);
          if (performance.now() - mesure > 220) { const p = Math.max(.2, Math.min(1, (pic - 220) / 650)); mesure = 0; lancerLigne((Math.random() - .5) * .8, p); }
        }
      } else mesure = 0;
      if ((peEtape === 'flotte' || peEtape === 'mord') && m > 280 && performance.now() - tLance > 1600) ferrerLigne();
    });
  }
  $('#pe-ferrer').addEventListener('pointerdown', (e) => { e.preventDefault(); ferrerLigne(); });
  $('#pe-relancer').onclick = () => { if (peEtape === 'flotte') envoyer({ t: 'relance' }); };
  $('#pe-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pe-menu').onclick = () => envoyer({ t: 'menu' });
  // moulinet : tourner le doigt en rond
  {
    const mo = $('#pe-moul'), man = $('#pe-manivelle'); let dep = null, cumul = 0, angleM = 0;
    mo.addEventListener('pointerdown', (e) => {
      mo.setPointerCapture(e.pointerId);
      const r = mo.getBoundingClientRect();
      dep = { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      dep.prec = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
    });
    mo.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const a = Math.atan2(e.clientY - dep.cy, e.clientX - dep.cx);
      let da = a - dep.prec; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI;
      dep.prec = a;
      cumul += Math.abs(da) / (2 * Math.PI);
      angleM += da * 180 / Math.PI; man.setAttribute('transform', `rotate(${angleM.toFixed(1)})`);
    });
    const fin = () => { dep = null; };
    mo.addEventListener('pointerup', fin); mo.addEventListener('pointercancel', fin);
    setInterval(() => {
      if (cumul > .005 && peEtape === 'combat') { envoyer({ t: 'mouline', d: +Math.min(1.5, cumul).toFixed(3) }); if (cumul > .05) vibre(6); }
      cumul = 0;
    }, 100);
  }

  // ================= BOWLING FOU =================
  let boD = null, boMode = 'doigt', bx = 0, geste = null, trace = [], lanceEnCours = false, boCle = '';
  const piste = $('#bo-piste'), pg = piste.getContext('2d');
  function geoPiste() {
    const r = piste.getBoundingClientRect(), w = r.width, h = r.height;
    const L = Math.min(w * .62, h * .45), x0 = (w - L) / 2;
    return { r, w, h, L, x0, cx: w / 2, br: L * .13, by: h * .87, top: h * .05 };
  }
  function dessinePiste() {
    if (jeu !== 'bowling') return;
    const G = geoPiste(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (piste.width !== Math.round(G.w * dpr)) { piste.width = Math.round(G.w * dpr); piste.height = Math.round(G.h * dpr); }
    pg.setTransform(dpr, 0, 0, dpr, 0, 0); pg.clearRect(0, 0, G.w, G.h);
    const gw = G.L * .13;
    pg.fillStyle = '#3a3a48'; pg.beginPath(); pg.roundRect(G.x0 - gw, 0, G.L + gw * 2, G.h, 14); pg.fill();
    const bois = pg.createLinearGradient(0, 0, 0, G.h); bois.addColorStop(0, '#f7e2b8'); bois.addColorStop(1, '#d9a462');
    pg.fillStyle = bois; pg.fillRect(G.x0, 0, G.L, G.h);
    pg.strokeStyle = '#00000012'; for (let i = 1; i < 12; i++) { pg.beginPath(); pg.moveTo(G.x0 + i * G.L / 12, 0); pg.lineTo(G.x0 + i * G.L / 12, G.h); pg.stroke(); }
    pg.fillStyle = '#7a4a1f'; for (let k = -2; k <= 2; k++) { const x = G.cx + k * G.L * .16, y = G.h * .55 + Math.abs(k) * 10; pg.beginPath(); pg.moveTo(x, y - 12); pg.lineTo(x - 5, y); pg.lineTo(x + 5, y); pg.fill(); }
    pg.fillStyle = '#c0392b'; pg.fillRect(G.x0, G.h * .76, G.L, 3);
    // quilles vues de dessus
    const dq = (boD && boD.debout) || [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], esp = G.L * .19;
    let i = 0;
    for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++, i++) {
      const x = G.cx + (k - r / 2) * esp, y = G.top + (3 - r) * esp * .8 + 12;
      if (!dq[i]) { pg.fillStyle = '#00000022'; pg.beginPath(); pg.arc(x, y, esp * .16, 0, Math.PI * 2); pg.fill(); continue; }
      pg.fillStyle = '#fff'; pg.beginPath(); pg.arc(x, y, esp * .22, 0, Math.PI * 2); pg.fill();
      pg.strokeStyle = '#e8433a'; pg.lineWidth = 2.5; pg.beginPath(); pg.arc(x, y, esp * .13, 0, Math.PI * 2); pg.stroke();
    }
    // trace du doigt
    if (trace.length > 1) {
      pg.strokeStyle = '#ffffffcc'; pg.lineWidth = 4; pg.setLineDash([8, 8]); pg.beginPath();
      trace.forEach((p, k) => k ? pg.lineTo(p.x, p.y) : pg.moveTo(p.x, p.y)); pg.stroke(); pg.setLineDash([]);
    }
    // la boule
    const monTour = boD && boD.etape === 'placer';
    if (monTour) {
      const pos = lanceEnCours && trace.length ? trace[trace.length - 1] : { x: G.cx + bx * (G.L / 2 - G.br), y: G.by };
      const c = getComputedStyle(document.documentElement).getPropertyValue('--c') || '#8b4fd8';
      const gr = pg.createRadialGradient(pos.x - G.br * .35, pos.y - G.br * .4, 2, pos.x, pos.y, G.br);
      gr.addColorStop(0, '#ffffffcc'); gr.addColorStop(.3, c.trim()); gr.addColorStop(1, '#14202b');
      pg.fillStyle = gr; pg.beginPath(); pg.arc(pos.x, pos.y, G.br, 0, Math.PI * 2); pg.fill();
      pg.fillStyle = '#0b0f14'; [[-.25, -.2], [.25, -.2], [0, .2]].forEach(([a, b]) => { pg.beginPath(); pg.arc(pos.x + a * G.br, pos.y + b * G.br, G.br * .13, 0, Math.PI * 2); pg.fill(); });
      if (!lanceEnCours && boMode === 'doigt') {
        pg.fillStyle = '#ffffffdd'; pg.font = "800 14px Nunito, sans-serif"; pg.textAlign = 'center';
        pg.fillText('◀ placer ▶', pos.x, pos.y + G.br + 18);
      }
    }
  }
  function majBowling(d) {
    boD = d;
    const t = $('#bo-titre'), x = $('#bo-texte'), k = d.etape + '|' + d.courant + '|' + d.manche + '|' + d.lancer;
    const nouveau = k !== boCle; boCle = k;
    $('#bo-score').textContent = d.score;
    const monTour = d.etape === 'placer';
    $('#bo-modes').style.display = monTour ? '' : 'none';
    $('#bo-geste').style.display = monTour && boMode === 'geste' ? '' : 'none';
    $('#bo-go').style.display = d.phase !== 'jeu' ? '' : 'none';
    $('#bo-menu').style.display = d.phase !== 'jeu' ? '' : 'none';
    const fou = d.mod ? ` · ${d.mod}` : '';
    if (d.phase === 'salle') { t.textContent = 'BOWLING FOU'; x.textContent = 'Prêts ? Lancez la partie.'; }
    else if (d.phase === 'fin') { t.textContent = 'Fin de la partie'; x.textContent = 'Les résultats arrivent sur la télé.'; }
    else if (monTour) {
      t.textContent = 'À vous !';
      x.textContent = (boMode === 'doigt' ? 'Placez la boule, puis glissez vers le haut' : 'Maintenez le bouton, balancez le bras, lâchez') + ` · manche ${d.manche}/${d.N}, lancer ${d.lancer}` + fou;
      if (nouveau) { vibre([30, 60, 30]); lanceEnCours = false; trace = []; }
    } else if (d.etape === 'roule') { t.textContent = 'Ça roule…'; x.textContent = 'Regardez la télé !'; }
    else {
      t.textContent = d.resultat === 'strike' ? 'STRIKE !' : d.resultat === 'spare' ? 'SPARE !' : d.courant ? `Au tour de ${d.courant}` : 'BOWLING FOU';
      x.textContent = `Manche ${d.manche}/${d.N}` + fou;
    }
    if (d.resultat === 'strike' && nouveau && d.etape === 'regarde') vibre(60);
    trace = monTour ? trace : [];
    dessinePiste();
  }
  function choisirBoMode(m) {
    boMode = m;
    $('#bo-mDoigt').classList.toggle('on', m === 'doigt'); $('#bo-mGeste').classList.toggle('on', m === 'geste');
    if (boD) majBowling(boD);
  }
  $('#bo-mDoigt').onclick = () => choisirBoMode('doigt');
  $('#bo-mGeste').onclick = async () => {
    try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
    choisirBoMode('geste');
  };
  $('#bo-go').onclick = () => envoyer({ t: 'lancer' });
  $('#bo-menu').onclick = () => envoyer({ t: 'menu' });
  function envoyerBoule(a, v, s) {
    if (!boD || boD.etape !== 'placer') return;
    boD.etape = 'envoye'; vibre(70);
    envoyer({ t: 'boule', x: +bx.toFixed(3), a: +a.toFixed(4), v: +v.toFixed(3), s: +s.toFixed(3) });
    setTimeout(() => { trace = []; lanceEnCours = false; dessinePiste(); }, 500);
  }
  // au doigt : glisser horizontalement pour placer, puis vers le haut pour lancer
  {
    let dep = null;
    piste.addEventListener('pointerdown', (e) => {
      if (!boD || boD.etape !== 'placer') return;
      piste.setPointerCapture(e.pointerId);
      const r = piste.getBoundingClientRect();
      dep = { y: e.clientY - r.top, i: 0 }; trace = []; lanceEnCours = false;
    });
    piste.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const G = geoPiste(), x = e.clientX - G.r.left, y = e.clientY - G.r.top, t = performance.now();
      if (!lanceEnCours) {
        if (boMode === 'doigt' && dep.y - y > 22) { lanceEnCours = true; trace = [{ x: G.cx + bx * (G.L / 2 - G.br), y: G.by, t }]; }
        else {
          bx = Math.max(-1, Math.min(1, (x - G.cx) / (G.L / 2 - G.br)));
          if (t - (dep.envoi || 0) > 90) { dep.envoi = t; envoyer({ t: 'place', x: +bx.toFixed(3) }); }   // la télé déplace le joueur
        }
      }
      if (lanceEnCours) trace.push({ x, y, t });
      dessinePiste();
    });
    const fin = (e) => {
      if (!dep) return; dep = null;
      if (!lanceEnCours || e.type !== 'pointerup' || trace.length < 3) { lanceEnCours = false; trace = []; dessinePiste(); return; }
      const G = geoPiste(), a0 = trace[0], a1 = trace[trace.length - 1];
      const dx = a1.x - a0.x, dy = a0.y - a1.y;
      if (dy < 60) { lanceEnCours = false; trace = []; dessinePiste(); return; }
      // vitesse sur les 120 dernières ms
      let k = trace.length - 1; while (k > 0 && a1.t - trace[k].t < 120) k--;
      const vit = Math.hypot(a1.x - trace[k].x, a1.y - trace[k].y) / Math.max(16, a1.t - trace[k].t);
      const v = Math.max(0, Math.min(1, (vit - .35) / 2.2));
      const angle = Math.atan2(dx / G.L * 1.06, dy / (G.h * .8) * 18.3);
      // effet : de quel côté le tracé s'écarte de la ligne droite
      const n = Math.hypot(dx, dy); let dev = 0;
      for (const p of trace) { const c = (dx * (p.y - a0.y) - (-dy) * (p.x - a0.x)) / n; if (Math.abs(c) > Math.abs(dev)) dev = c; }
      const s = Math.max(-1, Math.min(1, -dev / n * 6));
      envoyerBoule(angle, v, s);
    };
    piste.addEventListener('pointerup', fin); piste.addEventListener('pointercancel', fin);
  }
  // au geste : maintenir le bouton pendant qu'on balance le bras, lâcher pour lancer
  {
    const b = $('#bo-geste'); let echant = null;
    addEventListener('devicemotion', (e) => {
      if (!echant) return;
      const r = e.rotationRate; if (!r) return;
      echant.push({ m: Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0), g: r.gamma || 0, t: performance.now() });
    });
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (boD && boD.etape === 'placer') { echant = []; vibre(20); } });
    const lacher = () => {
      if (!echant) return;
      const ech = echant; echant = null;
      if (!ech.length) { choisirBoMode('doigt'); $('#bo-texte').textContent = 'Capteur de mouvement indisponible : lancez au doigt.'; return; }
      const pic = Math.max(...ech.map((x) => x.m));
      if (pic < 90) { $('#bo-texte').textContent = 'Balancez le bras en tenant le bouton, puis lâchez !'; return; }
      const fin = ech.filter((x) => performance.now() - x.t < 250);
      const tw = fin.reduce((a, x) => a + x.g, 0) / Math.max(1, fin.length);
      envoyerBoule((Math.random() - .5) * .006, Math.max(0, Math.min(1, (pic - 120) / 600)), Math.max(-1, Math.min(1, tw / 250)));
    };
    b.addEventListener('pointerup', lacher); b.addEventListener('pointercancel', lacher);
  }
  addEventListener('resize', dessinePiste);

  // ================= ZONE LASER =================
  // Joystick (bouger + viser) et bouton FEU. Pendant la phase secrète, une mini-carte montre
  // sa propre position : la télé, elle, ne montre personne.
  let lzD = null, lzPos = null, lzJoy = { x: 0, y: 0 }, lzEnvoi = 0, lzDernier = '', lzT = 0, lzFlash = 0, lzMsgT = 0;
  function majLaser(d) {
    lzD = d;
    const m = $('#lz-m');
    m.dataset.etape = d.etape || '';
    $('#lz-manches').textContent = d.phase === 'salle' ? '' : `${d.manches || 0}/${d.but} ★`;
    const enJeu = d.phase === 'jeu';
    $('#lz-go').style.display = enJeu ? 'none' : '';
    $('#lz-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape === 'mort' || d.etape === 'regarde' || d.etape === 'manche');
    $('#lz-titre').textContent = d.etape === 'cache' ? `CACHEZ-VOUS ! ${d.reste || ''}` : d.etape === 'combat' ? 'FEU À VOLONTÉ !' : d.etape === 'mort' ? 'ÉLIMINÉ !' : 'ZONE LASER';
    if (performance.now() > lzMsgT) {
      const x = $('#lz-texte');
      if (d.phase === 'salle') x.textContent = 'Le joystick pour bouger et viser, FEU pour tirer. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'cache') x.textContent = 'Placez-vous en secret : la télé ne vous voit pas. Seul votre téléphone sait où vous êtes.';
      else if (d.etape === 'revele') x.textContent = 'Les voilà ! Préparez-vous…';
      else if (d.etape === 'combat') x.textContent = 'Visez avec le joystick (regardez la télé) et appuyez sur FEU. Évitez la zone rouge !';
      else if (d.etape === 'mort') x.textContent = 'Vous êtes éliminé pour cette manche. Regardez la télé !';
      else if (d.etape === 'manche') x.textContent = d.gagnant ? `${d.gagnant} gagne la manche !` : 'Égalité !';
      else if (d.etape === 'regarde') x.textContent = 'Vous regardez cette partie.';
    }
    $('#lz-vies').innerHTML = d.phase === 'jeu' && d.etape !== 'regarde' ? [...Array(d.pvMax || 3).keys()].map((i) => `<span class="${i < d.pv ? '' : 'vide'}">♥</span>`).join('') : '';
    if (d.etape !== 'cache') lzPos = null;
    carteLaser();
  }
  function carteLaser() {
    const c = $('#lz-carte'); if (!lzD || lzD.etape !== 'cache') return;
    const r = c.getBoundingClientRect(); if (!r.width) return;
    const k = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); }
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0);
    const w = r.width, h = r.height, R = Math.min(w / 2.1, h / 1.85), cx = w / 2, cy = h / 2;
    g.clearRect(0, 0, w, h);
    const hex = (rr) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.lineTo(cx + Math.cos(a) * rr, cy - Math.sin(a) * rr); } g.closePath(); };
    hex(R); g.fillStyle = '#1c2436'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#36e3ff'; g.stroke();
    hex(R * .62); g.lineWidth = 1.5; g.strokeStyle = '#ffffff22'; g.stroke();
    hex(R * .3); g.stroke();
    if (lzPos) {
      const x = cx + lzPos.x * R, y = cy - lzPos.y * R;
      const col = getComputedStyle(document.documentElement).getPropertyValue('--c') || '#fff';
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 18;
      g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0;
      const ax = -Math.sin(lzPos.a), ay = Math.cos(lzPos.a);
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + ax * 30, y - ay * 30); g.stroke();
      g.fillStyle = '#fff'; g.font = '800 13px Nunito,sans-serif'; g.textAlign = 'center'; g.fillText('VOUS', x, y + 30);
    }
  }
  function retourLaser(ev) {
    const x = $('#lz-texte'); const msg = (t) => { x.textContent = t; lzMsgT = performance.now() + 1500; };
    if (ev === 'touche') { vibre([70, 40, 70]); msg('Touché !'); }
    else if (ev === 'ko') { vibre(400); msg('Éliminé !'); }
    else if (ev === 'hors') { vibre([30, 30, 30, 30, 30]); msg('Sortez de la zone rouge !'); }
    else if (ev === 'gagne') { vibre([40, 40, 160]); msg('Manche gagnée !'); }
  }
  function envoyerJoy(force) {
    const t = performance.now(), cle = lzJoy.x.toFixed(2) + ',' + lzJoy.y.toFixed(2);
    if (cle === lzDernier) return;
    if (!force && t - lzEnvoi < 50) { clearTimeout(lzT); lzT = setTimeout(() => envoyerJoy(true), 55); return; }
    lzEnvoi = t; lzDernier = cle;
    envoyer({ t: 'joy', x: +lzJoy.x.toFixed(2), y: +lzJoy.y.toFixed(2) });
  }
  {
    const joy = $('#lz-joy'), bt = $('#lz-bouton'); let jid = null;
    const suivre = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * .36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      bt.style.transform = `translate(${dx}px,${dy}px)`;
      lzJoy = { x: dx / R, y: -dy / R }; envoyerJoy();
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch {} suivre(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) suivre(e); });
    const fin = (e) => { if (e.pointerId !== jid) return; jid = null; bt.style.transform = ''; lzJoy = { x: 0, y: 0 }; envoyerJoy(true); };
    joy.addEventListener('pointerup', fin); joy.addEventListener('pointercancel', fin);
  }
  $('#lz-feu').addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t: 'feu' }); vibre(15);
    const b = $('#lz-feu'); b.classList.add('flash'); clearTimeout(lzFlash); lzFlash = setTimeout(() => b.classList.remove('flash'), 120);
  });
  $('#lz-go').onclick = () => envoyer({ t: 'lancer' });
  $('#lz-menu').onclick = () => envoyer({ t: 'menu' });
  addEventListener('resize', carteLaser);

  // ================= TOTEM VIKING =================
  // Deux gros boutons : GAUCHE et DROITE. On frappe du côté de la flèche de la brique (sur la télé).
  let ttD = null, ttMsgT = 0, ttEtat = { etourdi: 0, inverse: 0, brouillard: 0 }, ttEtatT = 0;
  function majTotem(d) {
    ttD = d;
    const enJeu = d.phase === 'jeu';
    $('#tt-pts').textContent = d.phase === 'salle' ? '' : d.courses > 1 ? `${d.pts} pt${d.pts > 1 ? 's' : ''}` : '';
    $('#tt-go').style.display = enJeu ? 'none' : '';
    $('#tt-menu').style.display = enJeu ? 'none' : '';
    $('#tt-m').classList.toggle('off', !enJeu || d.etape !== 'course');
    $('#tt-titre').textContent = d.etape === 'pret' ? 'PRÊTS ?' : d.etape === 'course' ? 'FRAPPEZ !' : d.etape === 'arrive' ? (d.rang ? ['1er', '2e', '3e', '4e'][d.rang - 1] + ' !' : 'EN BAS !') : 'TOTEM VIKING';
    $('#tt-reste').innerHTML = enJeu && d.etape !== 'regarde' ? `${d.reste}<small>brique${d.reste > 1 ? 's' : ''} sous vos pieds</small>` : '';
    if (performance.now() > ttMsgT) {
      const x = $('#tt-texte');
      if (d.phase === 'salle') x.textContent = 'Regardez la flèche de la brique sur la télé et frappez de ce côté. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'pret') x.textContent = `Course ${d.course} sur ${d.courses} : trouvez votre viking (votre couleur) sur la télé.`;
      else if (d.etape === 'course') x.textContent = 'Flèche à gauche : GAUCHE. Flèche à droite : DROITE. Vite !';
      else if (d.etape === 'arrive') x.textContent = 'Vous êtes en bas ! Regardez la fin de la course.';
      else if (d.etape === 'manche') x.textContent = 'Fin de la course : la suivante arrive.';
      else if (d.etape === 'regarde') x.textContent = 'Vous regardez cette partie.';
    }
  }
  function ttEtats() {
    const m = $('#tt-m'), t = performance.now();
    const on = (k) => ttEtat[k] > t;
    m.classList.toggle('etourdi', on('etourdi')); m.classList.toggle('inverse', on('inverse')); m.classList.toggle('brouillard', on('brouillard'));
    $('#tt-etat').textContent = on('inverse') ? 'COMMANDES INVERSÉES !' : on('etourdi') ? 'ÉTOURDI…' : on('brouillard') ? 'BROUILLARD : flèches cachées' : '';
    clearTimeout(ttEtatT);
    const fin = Math.max(...Object.values(ttEtat));
    if (fin > t) ttEtatT = setTimeout(ttEtats, Math.min(250, fin - t + 20));
  }
  function retourTotem(d) {
    const x = $('#tt-texte'); const msg = (t, dur = 1600) => { x.textContent = t; ttMsgT = performance.now() + dur; };
    const t = performance.now();
    if (d.ev === 'bon') { vibre(18); if (ttD) { ttD.reste = d.reste; $('#tt-reste').innerHTML = `${d.reste}<small>brique${d.reste > 1 ? 's' : ''} sous vos pieds</small>`; } }
    else if (d.ev === 'rate') { vibre([120, 60, 120]); ttEtat.etourdi = t + 1000; msg('BONG ! Mauvais côté : étourdi une seconde.'); }
    else if (d.ev === 'lance') { vibre([30, 30, 30]); msg(`Rune magique ! « ${d.sort} » pour ${d.nom}.`); }
    else if (d.ev === 'subi') {
      vibre([200, 80, 200]);
      if (d.type === 'inverse') ttEtat.inverse = t + d.dur * 1000;
      if (d.type === 'brouillard') ttEtat.brouillard = t + d.dur * 1000;
      msg(d.type === 'pile' ? `${d.de} vous a ajouté 3 briques !` : d.type === 'inverse' ? `${d.de} a inversé vos commandes : GAUCHE frappe à droite !` : `${d.de} vous envoie du brouillard : devinez !`, 2500);
    }
    else if (d.ev === 'arrive') { vibre(d.rang === 1 ? [60, 40, 60, 40, 300] : [40, 40, 120]); msg(d.rang === 1 ? 'Premier en bas : 3 points !' : `Arrivé ${d.rang}e.`); }
    ttEtats();
  }
  const ttFrappe = (c, b) => (e) => {
    e.preventDefault();
    envoyer({ t: 'frappe', c }); vibre(12);
    b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 90);
  };
  for (const [id, c] of [['#tt-g', 'g'], ['#tt-d', 'd']]) { const b = $(id); b.addEventListener('pointerdown', ttFrappe(c, b)); }
  $('#tt-go').onclick = () => envoyer({ t: 'lancer' });
  $('#tt-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= CHAMBOULE-TOUT =================
  // Chacun son tour : on glisse le doigt pour viser, puis un coup sec vers le haut lance la balle.
  // La vitesse du geste donne la force : trop mou, la balle tombe court ; trop fort, elle part haut.
  const CT_COUL = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
  let ctVise = { x: 0, y: -.35 }, ctEnvoi = 0, ctT = 0, ctMsgT = 0, ctPeut = false;
  function ctMire() {
    const m = $('#ct-mire');
    m.style.left = `${50 + ctVise.x * 38}%`; m.style.top = `${56 - ctVise.y * 30}%`;
  }
  function majChamboule(d) {
    const m = $('#ct-m');
    $('#ct-score').textContent = d.phase === 'salle' ? '' : `${d.score + (d.etape === 'vise' || d.etape === 'vol' ? d.pts || 0 : 0)} pts`;
    const enJeu = d.phase === 'jeu';
    $('#ct-go').style.display = enJeu ? 'none' : '';
    $('#ct-menu').style.display = enJeu ? 'none' : '';
    const monTour = enJeu && ['vise', 'vol', 'annonce'].includes(d.etape);
    ctPeut = enJeu && d.etape === 'vise';
    m.classList.toggle('attend', enJeu && !monTour);
    m.classList.toggle('off', !ctPeut);
    document.querySelectorAll('#ct-balles i').forEach((b, i) => b.classList.toggle('off', i >= (d.balles ?? 3)));
    $('#ct-titre').textContent = !enJeu ? 'CHAMBOULE-TOUT' : monTour ? (d.etape === 'vol' ? 'BOUM…' : 'À VOUS !') : `TOUR ${Math.min(d.tour, d.tours)} / ${d.tours}`;
    if (d.etape === 'annonce') { ctVise = { x: 0, y: -.35 }; ctMire(); }
    // le classement, quand ce n'est pas notre tour
    const esc = (t) => String(t).replace(/[<>&"]/g, '');
    $('#ct-classe').innerHTML = (d.classement || []).map((c) => `<div class="${c.slot === d.actuelSlot ? 'lui' : ''}" style="--c:${CT_COUL[c.slot] || '#888'}"><i style="background:${CT_COUL[c.slot] || '#888'}"></i><span>${esc(c.nom)}</span><b>${+c.score || 0}</b></div>`).join('');
    if (performance.now() > ctMsgT) {
      const x = $('#ct-texte');
      if (d.phase === 'salle') x.textContent = 'Chacun son tour, 3 balles pour tout faire tomber. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'vise') x.textContent = `Balle ${4 - (d.balles ?? 3)} sur 3 : glissez pour viser, puis lancez vers le haut.`;
      else if (d.etape === 'annonce') x.textContent = 'C\'est votre tour : regardez la télé !';
      else if (d.etape === 'vol') x.textContent = 'Ça chamboule…';
      else if (d.etape === 'attend') x.textContent = `Au tour de ${d.actuel || '…'}.`;
      else if (d.etape === 'regarde') x.textContent = 'Vous regardez cette partie.';
    }
  }
  function retourChamboule(d) {
    const x = $('#ct-texte'); const msg = (t, dur = 1800) => { x.textContent = t; ctMsgT = performance.now() + dur; };
    const flash = () => { const m = $('#ct-m'); m.classList.remove('flash'); void m.offsetWidth; m.classList.add('flash'); setTimeout(() => m.classList.remove('flash'), 400); };
    if (d.ev === 'atoi') { vibre([60, 60, 60]); flash(); }
    else if (d.ev === 'touche') { vibre(40); msg(`Touché ! ${d.pts} point${d.pts > 1 ? 's' : ''} ce tour-ci.`); }
    else if (d.ev === 'plein') { vibre([80, 50, 80, 50, 200]); flash(); msg(`CARTON PLEIN ! +${d.bonus}`, 2500); }
    else if (d.ev === 'force') {
      const f = $('#ct-force'), p = d.p || 0, i = f.querySelector('i');
      i.style.width = p + '%'; i.style.background = p >= 50 && p <= 80 ? '#a6e35a' : '#ff8a1a';
      f.classList.add('on'); setTimeout(() => f.classList.remove('on'), 2200);
      msg(p < 35 ? `Force ${p} % : trop mou !` : p > 85 ? `Force ${p} % : trop fort !` : `Force ${p} % : joli !`);
    }
  }
  function envoyerCt(force) {
    const t = performance.now();
    if (!force && t - ctEnvoi < 50) { clearTimeout(ctT); ctT = setTimeout(() => envoyerCt(true), 55); return; }
    ctEnvoi = t;
    envoyer({ t: 'vise', x: +ctVise.x.toFixed(3), y: +ctVise.y.toFixed(3) });
  }
  {
    const z = $('#ct-zone'); let id = null, avant = null, hist = [];
    z.addEventListener('pointerdown', (e) => {
      if (!ctPeut) return;
      e.preventDefault(); id = e.pointerId; try { z.setPointerCapture(id); } catch {}
      avant = { x: e.clientX, y: e.clientY }; hist = [{ t: performance.now(), y: e.clientY, v: { ...ctVise } }];
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id || !avant) return;
      const r = z.getBoundingClientRect();
      ctVise.x = Math.max(-1, Math.min(1, ctVise.x + (e.clientX - avant.x) / (r.width * .45)));
      ctVise.y = Math.max(-1, Math.min(1, ctVise.y - (e.clientY - avant.y) / (r.height * .55)));
      avant = { x: e.clientX, y: e.clientY };
      const t = performance.now();
      hist.push({ t, y: e.clientY, v: { ...ctVise } }); while (hist.length > 2 && t - hist[0].t > 400) hist.shift();
      ctMire(); envoyerCt();
    });
    const fin = (e) => {
      if (e.pointerId !== id) return;
      id = null; avant = null;
      const t = performance.now(), H = innerHeight;
      // la vitesse vers le haut dans les 90 dernières millisecondes (en hauteurs d'écran par seconde)
      const r = hist.filter((h) => t - h.t < 90);
      const a = r[0] || hist[hist.length - 1], dt = Math.max(16, t - a.t) / 1000;
      const v = (a.y - e.clientY) / H / dt;
      if (!ctPeut || v < 1.6) { envoyerCt(true); return; }
      // la visée d'avant le coup sec (le geste vers le haut a aussi fait monter le viseur)
      let k = hist.length - 1;
      while (k > 0 && (hist[k - 1].y - hist[k].y) / H / Math.max(.008, (hist[k].t - hist[k - 1].t) / 1000) > 1.2) k--;
      const vise = hist[k].v;
      ctVise = { ...vise }; ctMire();
      const p = Math.max(0, Math.min(1, (v - 1.6) / 7.5));
      envoyer({ t: 'lance', x: +vise.x.toFixed(3), y: +vise.y.toFixed(3), p: +p.toFixed(3) });
      vibre(30); ctPeut = false; $('#ct-m').classList.add('off');
    };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  $('#ct-go').onclick = () => envoyer({ t: 'lancer' });
  $('#ct-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= PENALTYS FOUS =================
  // Tireur : on pose le doigt près du ballon et on glisse vers le but (là où l'on relâche = la cible ;
  // la vitesse du geste = la force ; une courbe = de l'effet). Gardien : on touche une des 6 zones.
  let pnRole = '', pnMsgT = 0, pnTrace = [], pnEnvoi = 0;
  function majPenalty(d) {
    const m = $('#pn-m');
    pnRole = d.phase === 'jeu' ? d.role : '';
    $('#pn-score').textContent = d.phase === 'salle' ? '' : `${d.buts || 0} ⚽`;
    const enJeu = d.phase === 'jeu';
    $('#pn-go').style.display = enJeu ? 'none' : '';
    $('#pn-menu').style.display = enJeu ? 'none' : '';
    const actifTir = enJeu && d.etape === 'viser' && pnRole === 'tireur';
    const actifGarde = enJeu && ['placer', 'viser', 'elan'].includes(d.etape) && pnRole === 'gardien';
    m.classList.toggle('tireur', pnRole === 'tireur');
    m.classList.toggle('gardien', pnRole === 'gardien');
    m.classList.toggle('off', !(actifTir || actifGarde));
    $$('#pn-but button').forEach((b) => b.classList.toggle('on', !!d.zone && b.dataset.pz === `${d.zone.col},${d.zone.row}`));
    $('#pn-titre').textContent = !enJeu ? 'PENALTYS FOUS' : pnRole === 'tireur' ? 'À VOUS DE TIRER !' : pnRole === 'gardien' ? 'AU BUT !' : 'PENALTYS FOUS';
    const aide = $('#pn-aide');
    aide.innerHTML = actifTir ? '<b>GLISSEZ VERS LE BUT</b>Relâchez sur la cible · vite = fort' : actifGarde ? '<b>OÙ PLONGER ?</b>Touchez une zone du but' : '';
    if (performance.now() > pnMsgT) {
      const x = $('#pn-texte');
      if (d.phase === 'salle') x.textContent = 'Chacun son tour : un tireur, un gardien. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (pnRole === 'tireur') x.textContent = d.etape === 'placer' ? `Face à vous : ${d.gardien}. Préparez-vous…` : d.etape === 'viser' ? `Tir ${d.tirs + 1} sur ${d.total}. Le gardien ne sait pas où vous visez !` : 'Regardez la télé !';
      else if (pnRole === 'gardien') x.textContent = d.etape === 'issue' || d.etape === 'vol' ? 'Regardez la télé !' : `${d.tireur} va tirer. Choisissez votre côté (vous pouvez changer).`;
      else x.textContent = `${d.tireur} tire, ${d.gardien} garde le but.`;
    }
  }
  function retourPenalty(d) {
    const x = $('#pn-texte'); const msg = (t) => { x.textContent = t; pnMsgT = performance.now() + 1800; };
    if (d.ev === 'but') { vibre([60, 40, 60, 40, 200]); msg('BUUUT ! Bien joué !'); }
    else if (d.ev === 'rate') { vibre(200); msg('Raté…'); }
    else if (d.ev === 'arret') { vibre([60, 40, 200]); msg('Quel arrêt !'); }
    else if (d.ev === 'encaisse') { vibre(250); msg('Il est rentré…'); }
    else if (d.ev === 'tir') vibre(40);
  }
  $$('#pn-but button').forEach((b) => b.onclick = () => {
    if (pnRole !== 'gardien') return;
    const [col, row] = b.dataset.pz.split(',').map(Number);
    envoyer({ t: 'garde', col, row }); vibre(20);
    $$('#pn-but button').forEach((x) => x.classList.toggle('on', x === b));
  });
  {
    const z = $('#pn-zone'), cib = $('#pn-cible'), tr = $('#pn-trace');
    let pid = null;
    // la position du doigt -> la cible dans le but (x de -1 à 1 entre les montants, z de 0 au sol à 1 sous la barre)
    const cible = (cx, cy) => {
      const b = $('#pn-but').getBoundingClientRect();
      return { x: ((cx - b.left) / b.width) * 2 - 1, z: (b.bottom - cy) / b.height };
    };
    const dessiner = () => {
      const r = z.getBoundingClientRect(); tr.width = r.width; tr.height = r.height;
      const c = tr.getContext('2d'); c.clearRect(0, 0, r.width, r.height);
      if (pnTrace.length < 2) return;
      c.strokeStyle = '#ffd36acc'; c.lineWidth = 6; c.lineCap = 'round'; c.lineJoin = 'round'; c.setLineDash([10, 8]);
      c.beginPath(); pnTrace.forEach((p) => c.lineTo(p.x - r.left, p.y - r.top)); c.stroke();
    };
    z.addEventListener('pointerdown', (e) => {
      if (pnRole !== 'tireur' || $('#pn-m').classList.contains('off')) return;
      e.preventDefault(); pid = e.pointerId; try { z.setPointerCapture(pid); } catch {}
      pnTrace = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      pnTrace.push({ x: e.clientX, y: e.clientY, t: performance.now() });
      const r = z.getBoundingClientRect(), v = cible(e.clientX, e.clientY);
      cib.style.display = 'block'; cib.style.left = (e.clientX - r.left) + 'px'; cib.style.top = (e.clientY - r.top) + 'px';
      dessiner();
      const t = performance.now(); if (t - pnEnvoi > 60) { pnEnvoi = t; envoyer({ t: 'vise', x: +v.x.toFixed(2), z: +v.z.toFixed(2) }); }
    });
    const fin = (e) => {
      if (e.pointerId !== pid) return; pid = null;
      cib.style.display = 'none';
      const a = pnTrace[0], b = pnTrace[pnTrace.length - 1];
      setTimeout(() => { pnTrace = []; dessiner(); }, 400);
      if (!a || pnTrace.length < 3) return;
      const r = z.getBoundingClientRect();
      const dy = a.y - b.y, dist = Math.hypot(b.x - a.x, dy);
      if (dy < r.height * .2) return;    // un geste trop court ou vers le bas : rien
      // la force : la vitesse des 120 dernières millisecondes
      const t1 = b.t; let k = pnTrace.length - 1; while (k > 0 && t1 - pnTrace[k].t < 120) k--;
      const vit = Math.hypot(b.x - pnTrace[k].x, b.y - pnTrace[k].y) / Math.max(16, t1 - pnTrace[k].t);   // px par ms
      const p = Math.max(0, Math.min(1, (vit * 1000 / r.height - .9) / 4.2));
      // l'effet : de combien le milieu du geste s'écarte de la ligne droite
      const m = pnTrace[Math.floor(pnTrace.length / 2)];
      const ecart = ((m.x - a.x) * (b.y - a.y) - (m.y - a.y) * (b.x - a.x)) / Math.max(1, dist);
      const c = Math.max(-1, Math.min(1, -ecart / (r.width * .18)));
      const v = cible(b.x, b.y);
      envoyer({ t: 'tir', x: +v.x.toFixed(3), z: +Math.max(0, v.z).toFixed(3), p: +p.toFixed(3), c: +c.toFixed(3) });
      vibre(50); $('#pn-m').classList.add('off');
    };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  $('#pn-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pn-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= COURSE À LA NAGE =================
  // BRAS GAUCHE, BRAS DROIT en rythme (le premier appui après le sifflet fait plonger), RESPIRER quand la bulle se vide.
  let ngCote = '', ngMsgT = 0;
  function majNage(d) {
    const m = $('#ng-m');
    $('#ng-long').textContent = d.phase === 'jeu' && d.longueurs ? `${d.longueur || 1}/${d.longueurs}` : '';
    const enJeu = d.phase === 'jeu';
    $('#ng-go').style.display = enJeu ? 'none' : '';
    $('#ng-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || !['marques', 'go', 'faux'].includes(d.etape));
    m.classList.toggle('go', enJeu && d.etape === 'marques');
    $('#ng-moi').style.setProperty('--c', ST_COUL[monSlot] || '#39d0ff');
    if (typeof d.avance === 'number') ngAvance(d.avance);
    if (typeof d.souffle === 'number') ngSouffle(d.souffle);
    $('#ng-titre').textContent = d.etape === 'pret' ? 'SUR LES PLOTS' : d.etape === 'marques' ? 'À VOS MARQUES…' : d.etape === 'go' ? 'NAGEZ !' : d.etape === 'faux' ? 'FAUX DÉPART !' : d.etape === 'arrive' ? (d.rang === 1 ? 'VICTOIRE !' : `${d.rang}e !`) : 'COURSE À LA NAGE';
    if (performance.now() > ngMsgT) {
      const x = $('#ng-texte');
      if (d.phase === 'salle') x.textContent = 'Tapez BRAS GAUCHE, BRAS DROIT l\'un après l\'autre pour nager, et RESPIREZ quand la bulle se vide.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la course !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre nageur (votre couleur).';
      else if (d.etape === 'marques') x.textContent = 'Attendez le coup de sifflet… puis tapez un bras pour plonger !';
      else if (d.etape === 'go') x.textContent = 'En rythme : GAUCHE, DROITE, GAUCHE… Pas trop vite !';
      else if (d.etape === 'faux') x.textContent = 'Parti trop tôt ! Vous perdez un peu de temps.';
      else if (d.etape === 'arrive') x.textContent = d.temps ? `Votre temps : ${String(d.temps.toFixed(2)).replace('.', ',')} s` : '';
      else if (d.etape === 'regarde_partie') x.textContent = 'Vous regardez cette course.';
    }
    ngSuivant();
  }
  function ngAvance(a) {
    const p = $('#ng-piste'), w = p.clientWidth - 32 - 12;
    $('#ng-moi').style.left = (6 + Math.max(0, Math.min(1, a)) * w) + 'px';
  }
  function ngSouffle(s) {
    const b = $('#ng-resp'); b.style.setProperty('--s', s); b.classList.toggle('vide', s < .25);
  }
  function ngSuivant() {
    $('#ng-g').classList.toggle('suivant', ngCote !== 'g');
    $('#ng-d').classList.toggle('suivant', ngCote === 'g');
  }
  function retourNage(d) {
    const x = $('#ng-texte'); const msg = (t) => { x.textContent = t; ngMsgT = performance.now() + 1600; };
    const m = $('#ng-m');
    if (d.ev === 'go') { vibre([120]); m.classList.remove('go', 'off'); $('#ng-titre').textContent = 'GO !'; msg('Tapez un bras pour plonger !'); }
    else if (d.ev === 'faux') { vibre([250, 80, 250]); msg('Faux départ !'); m.classList.remove('faux'); void m.offsetWidth; m.classList.add('faux'); }
    else if (d.ev === 'tasse') { vibre([60, 40, 60, 40, 60]); msg('Glouglou ! Respirez !'); }
    else if (d.ev === 'arrive') { vibre([40, 40, 160]); }
    else if (d.ev === 'etat') { ngSouffle(d.s); ngAvance(d.a); }
  }
  for (const [id, c] of [['#ng-g', 'g'], ['#ng-d', 'd']]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); envoyer({ t: 'bras', c }); ngCote = c; ngSuivant(); vibre(8);
      b.classList.add('appui'); setTimeout(() => b.classList.remove('appui'), 90);
    });
  }
  $('#ng-resp').addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t: 'respire' }); vibre(15);
    const b = $('#ng-resp'); b.classList.add('appui'); setTimeout(() => b.classList.remove('appui'), 120);
  });
  $('#ng-go').onclick = () => envoyer({ t: 'lancer' });
  $('#ng-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= RODÉO MÉCANIQUE =================
  // On garde l'équilibre en penchant le téléphone (ou en glissant le doigt) du côté opposé à la chute ;
  // l'aiguille montre l'équilibre (envoyé par la télé), la pastille de couleur ce que vous faites.
  // Au « ! », on maintient TENIR avant la ruade (la barre verte : la poigne, qui se vide quand on tient).
  let roMode = null, roU = 0, roUEnv = 9, roTEnv = 0, roZero = null, roTenir = false, roMsgT = 0, roPointeur = null, roD = null;
  const roPermis = typeof DeviceOrientationEvent?.requestPermission === 'function';
  function roEnvoyerU(force) {
    const t = performance.now();
    if (!force && (Math.abs(roU - roUEnv) < .02 || t - roTEnv < 50)) return;
    roUEnv = roU; roTEnv = t; envoyer({ t: 'ro', u: +roU.toFixed(3) });
  }
  function roAfficherU() {
    const an = roU * 63;   // degrés, comme l'aiguille
    $('#ro-moi').style.transform = `rotate(${an}deg) translateY(calc(-1 * min(300px,80vw) * .47)) rotate(${-an}deg)`;
    $('#ro-pion').style.left = `calc(50% + ${roU * 42}%)`;
  }
  function modeRodeo(m) {
    roMode = m; roZero = null;
    $('#ro-m').classList.toggle('penche', m === 'penche');
    $('#ro-mpenche').classList.toggle('on', m === 'penche'); $('#ro-mdoigt').classList.toggle('on', m !== 'penche');
    roU = 0; roAfficherU(); roEnvoyerU(true);
  }
  addEventListener('deviceorientation', (e) => {
    if (jeu !== 'rodeo' || e.gamma == null) return;
    if (roMode === null && !roPermis) { modeRodeo('penche'); msgRodeo('Penchez le téléphone pour vous redresser (ou choisissez « Glisser le doigt »).', 3500); }
    if (roMode !== 'penche') return;
    if (!roZero) roZero = { g: e.gamma };
    let x = (e.gamma - roZero.g) / 24;
    x = Math.abs(x) < .06 ? 0 : x;
    roU = Math.max(-1, Math.min(1, x)); roAfficherU(); roEnvoyerU();
  });
  $('#ro-mpenche').onclick = async () => {
    try { if (roPermis) await DeviceOrientationEvent.requestPermission(); } catch {}
    modeRodeo('penche'); vibre(20);
    msgRodeo('Tenez le téléphone devant vous : penchez-le à gauche ou à droite. Touchez encore ce bouton pour recentrer.', 3500);
  };
  $('#ro-mdoigt').onclick = () => { modeRodeo('doigt'); vibre(20); msgRodeo('Glissez le rond à gauche ou à droite pour vous redresser.', 2500); };
  {
    const z = $('#ro-glisse');
    const suivre = (e) => {
      const r = z.getBoundingClientRect();
      roU = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) / .42)); roAfficherU(); roEnvoyerU();
    };
    z.addEventListener('pointerdown', (e) => { e.preventDefault(); if (roMode !== 'doigt') modeRodeo('doigt'); roPointeur = e.pointerId; try { z.setPointerCapture(roPointeur); } catch {} suivre(e); });
    z.addEventListener('pointermove', (e) => { if (e.pointerId === roPointeur) suivre(e); });
    const fin = (e) => { if (e.pointerId !== roPointeur) return; roPointeur = null; roU = 0; roAfficherU(); roEnvoyerU(true); };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  {
    const b = $('#ro-tenir');
    const tenir = (v) => { if (roTenir === v) return; roTenir = v; b.classList.toggle('appui', v); envoyer({ t: 'ro', tenir: v }); if (v) vibre(15); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} tenir(true); });
    b.addEventListener('pointerup', () => tenir(false)); b.addEventListener('pointercancel', () => tenir(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  function msgRodeo(t, ms = 1600) { $('#ro-texte').textContent = t; roMsgT = performance.now() + ms; }
  function roAiguille(a) { $('#ro-aig').style.transform = `rotate(${Math.max(-1, Math.min(1, a)) * 63}deg)`; }
  function majRodeo(d) {
    roD = d;
    const enJeu = d.phase === 'jeu';
    $('#ro-go').style.display = enJeu ? 'none' : '';
    $('#ro-menu').style.display = enJeu ? 'none' : '';
    $('#ro-gagnees').textContent = enJeu || d.phase === 'fin' ? '★'.repeat(d.gagnees || 0) || (d.manches > 1 ? `${d.manche}/${d.manches}` : '') : '';
    $('#ro-m').classList.toggle('off', enJeu && !['pret', 'go'].includes(d.etape));
    $('#ro-moi').style.setProperty('--c', ST_COUL[monSlot] || '#ff8a1a');
    $('#ro-titre').textContent = d.etape === 'pret' ? (d.manches > 1 ? `MANCHE ${d.manche}` : 'EN SELLE !') : d.etape === 'go' ? 'TENEZ BON !' : d.etape === 'tombe' ? 'PATATRAS !'
      : d.etape === 'gagne' ? 'VOUS TENEZ BON !' : d.etape === 'perdu' ? 'MANCHE FINIE' : 'RODÉO MÉCANIQUE';
    if (d.etape === 'pret') { roZero = null; roAiguille(0); }
    if (roMode === null && roPermis) $('#ro-mpenche').classList.add('on');
    if (performance.now() > roMsgT) {
      const x = $('#ro-texte');
      if (d.phase === 'salle') x.textContent = 'Penchez le téléphone (ou glissez le doigt) du côté opposé pour rester droit. Au « ! », maintenez TENIR.';
      else if (d.phase === 'fin') x.textContent = 'Fin du rodéo !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre cavalier (votre couleur).';
      else if (d.etape === 'go') x.textContent = 'Gardez l\'aiguille dans le vert !';
      else if (d.etape === 'tombe') x.textContent = `Vous avez tenu ${String(d.temps).replace('.', ',')} s. Regardez les autres !`;
      else if (d.etape === 'gagne') x.textContent = `Dernier en selle, après ${String(d.temps).replace('.', ',')} s !`;
      else if (d.etape === 'perdu') x.textContent = 'La prochaine sera la bonne.';
      else if (d.etape === 'regarde_partie') x.textContent = 'Vous regardez ce rodéo.';
    }
  }
  function retourRodeo(d) {
    const b = $('#ro-tenir'), m = $('#ro-m');
    if (d.ev === 'etat') {
      roAiguille(d.a);
      b.style.setProperty('--p', d.p); b.classList.toggle('bas', d.p < .25);
      if (Math.abs(d.a) > .75) vibre(10);
    } else if (d.ev === 'alerte') { vibre([80, 50, 80]); b.classList.add('alerte'); msgRodeo('RUADE ! Maintenez TENIR !', 1200); }
    else if (d.ev === 'tenu') { b.classList.remove('alerte'); msgRodeo('Bien tenu !'); }
    else if (d.ev === 'coup') { b.classList.remove('alerte'); vibre(120); msgRodeo('Ouille, le coup de reins !'); }
    else if (d.ev === 'chute') { b.classList.remove('alerte'); vibre([250, 80, 250]); m.classList.remove('aie'); void m.offsetWidth; m.classList.add('aie'); roAiguille(0); }
    else if (d.ev === 'gagne') { vibre([40, 40, 160]); }
    else if (d.ev === 'go') { vibre(120); msgRodeo('C\'est parti !'); }
    if (d.ev !== 'etat' && d.ev !== 'alerte') setTimeout(() => b.classList.remove('alerte'), 900);
  }
  $('#ro-go').onclick = () => envoyer({ t: 'lancer' });
  $('#ro-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= GRIBOUILLE ! =================
  // Le dessinateur choisit un mot puis dessine du doigt (les traits partent à la télé au fil de l'eau) ;
  // les autres tapent leur réponse au clavier.
  const GB_COUL = ['#1a1420', '#8a8494', '#ffffff', '#e8433a', '#ff8a1a', '#ffc21a', '#f2c9a0', '#3ddc84', '#1f8a4a', '#36e3ff', '#2f7de1', '#8b3dff', '#ff3fb4', '#8a5a3a'];
  const gbCv = $('#gb-cv'), gbG = gbCv.getContext('2d');
  let gbD = null, gbCoul = '#1a1420', gbE = 9, gbGomme = false, gbTraits = [], gbEnCours = null, gbTampon = [], gbNum = 0;
  let gbFin = 0, gbDuree = 80, gbCle = '', gbEssais = [];
  const gbNoeud = $('#gb-couleurs');
  GB_COUL.forEach((c) => {
    const b = document.createElement('button'); b.style.background = c; b.setAttribute('aria-label', 'Couleur ' + c);
    if (c === gbCoul) b.classList.add('on');
    b.onclick = () => { gbCoul = c; gbGomme = false; majOutils(); vibre(8); };
    b.dataset.c = c; gbNoeud.appendChild(b);
  });
  function majOutils() {
    $$('#gb-couleurs button').forEach((b) => b.classList.toggle('on', !gbGomme && b.dataset.c === gbCoul));
    $$('#gb-outils [data-e]').forEach((b) => b.classList.toggle('on', +b.dataset.e === gbE));
    $('#gb-gomme').classList.toggle('on', gbGomme);
  }
  $$('#gb-outils [data-e]').forEach((b) => { b.onclick = () => { gbE = +b.dataset.e; majOutils(); vibre(8); }; });
  $('#gb-gomme').onclick = () => { gbGomme = !gbGomme; if (gbGomme && gbE < 18) gbE = 18; majOutils(); vibre(8); };
  $('#gb-annuler').onclick = () => { gbTraits.pop(); gbRedessiner(); envoyer({ t: 'gb', a: 'annuler' }); vibre(12); };
  $('#gb-effacer').onclick = () => { gbTraits = []; gbRedessiner(); envoyer({ t: 'gb', a: 'effacer' }); vibre([20, 30, 20]); };
  function gbTaille() {
    const r = gbCv.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 3);
    if (!r.width) return;
    const w = Math.round(r.width * k), h = Math.round(r.height * k);
    if (gbCv.width !== w || gbCv.height !== h) { gbCv.width = w; gbCv.height = h; gbRedessiner(); }
  }
  addEventListener('resize', gbTaille);
  function gbTracer(t, i0) {
    const k = gbCv.width / 1000, p = t.p;
    gbG.lineCap = 'round'; gbG.lineJoin = 'round'; gbG.lineWidth = t.e * k;
    gbG.strokeStyle = gbG.fillStyle = t.c === 'gomme' ? '#fbf7ee' : t.c;
    if (p.length === 2 && i0 === 0) { gbG.beginPath(); gbG.arc(p[0] * k, p[1] * k, t.e * k / 2, 0, Math.PI * 2); gbG.fill(); return; }
    const s = Math.max(0, i0 - 2);
    gbG.beginPath(); gbG.moveTo(p[s] * k, p[s + 1] * k);
    for (let i = s + 2; i < p.length; i += 2) gbG.lineTo(p[i] * k, p[i + 1] * k);
    gbG.stroke();
  }
  function gbRedessiner() { gbG.clearRect(0, 0, gbCv.width, gbCv.height); for (const t of gbTraits) gbTracer(t, 0); }
  function gbPoint(e) {
    const r = gbCv.getBoundingClientRect();
    return [Math.round(Math.max(0, Math.min(1000, (e.clientX - r.left) / r.width * 1000))), Math.round(Math.max(0, Math.min(750, (e.clientY - r.top) / r.height * 750)))];
  }
  function gbEnvoyer() {
    if (!gbEnCours || !gbTampon.length) return;
    const m = { t: 'gb', a: 'trait', id: gbEnCours.id, p: gbTampon };
    if (!gbEnCours.parti) { m.c = gbEnCours.c; m.e = gbEnCours.e; gbEnCours.parti = true; }
    envoyer(m); gbTampon = [];
  }
  setInterval(gbEnvoyer, 60);
  gbCv.addEventListener('pointerdown', (e) => {
    if (!gbD || gbD.role !== 'dessin' || gbD.etape !== 'dessin') return;
    e.preventDefault(); gbCv.setPointerCapture(e.pointerId);
    gbEnvoyer();
    const p = gbPoint(e);
    gbEnCours = { id: (++gbNum) + '-' + (Date.now() % 100000), c: gbGomme ? 'gomme' : gbCoul, e: gbE, p: [...p], parti: false };
    gbTraits.push(gbEnCours); gbTampon = [...p];
    gbTracer(gbEnCours, 0);
  });
  gbCv.addEventListener('pointermove', (e) => {
    if (!gbEnCours) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of evs.length ? evs : [e]) {
      const p = gbPoint(ev), t = gbEnCours.p, n = t.length;
      if (Math.abs(p[0] - t[n - 2]) + Math.abs(p[1] - t[n - 1]) < 3) continue;
      t.push(...p); gbTampon.push(...p);
      gbTracer(gbEnCours, n);
    }
    if (gbTampon.length > 300) gbEnvoyer();
  });
  const gbLever = () => { if (gbEnCours) { gbEnvoyer(); gbEnCours = null; } };
  gbCv.addEventListener('pointerup', gbLever); gbCv.addEventListener('pointercancel', gbLever);
  $('#gb-devine').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('#gb-rep'), txt = inp.value.trim();
    if (!txt) return;
    envoyer({ t: 'gb', a: 'mot', txt }); inp.value = ''; inp.focus(); vibre(10);
  });
  function gbTemps() {
    const el = $('#gb-temps');
    if (!gbD || gbD.phase !== 'jeu' || (gbD.etape !== 'dessin' && gbD.etape !== 'choix')) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const reste = Math.max(0, (gbFin - performance.now()) / 1000), tot = gbD.etape === 'choix' ? 12 : gbDuree;
    el.querySelector('i').style.width = Math.max(0, Math.min(100, reste / tot * 100)) + '%';
    el.querySelector('b').textContent = Math.ceil(reste) + ' s';
    $('#gb-m').classList.toggle('urgent', gbD.etape === 'dessin' && reste <= 10);
  }
  setInterval(() => { if (jeu === 'gribouille') gbTemps(); }, 250);
  function gbAfficherEssais() {
    $('#gb-essais').innerHTML = gbEssais.slice(-4).map((x) => `<span class="${x.r}">${echap(x.txt)}${x.r === 'presque' ? ' : presque !' : ''}</span>`).join('');
  }
  function majGribouille(d) {
    gbD = d; gbDuree = d.duree || 80;
    gbFin = performance.now() + (d.reste || 0) * 1000;
    const m = $('#gb-m'), enJeu = d.phase === 'jeu';
    $('#gb-go').style.display = enJeu ? 'none' : '';
    $('#gb-menu').style.display = enJeu ? 'none' : '';
    $('#gb-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} pts`;
    const cle = `${d.phase}|${d.etape}|${d.tour}`;
    const nouveau = cle !== gbCle; gbCle = cle;
    const dessine = enJeu && d.role === 'dessin' && d.etape === 'dessin';
    const devine = enJeu && d.role === 'devine' && d.etape === 'dessin' && !d.trouve;
    m.classList.toggle('dessine', dessine);
    $('#gb-choix').style.display = enJeu && d.role === 'dessin' && d.etape === 'choix' ? 'flex' : 'none';
    $('#gb-dessin').style.display = dessine ? 'flex' : 'none';
    $('#gb-devine').style.display = devine ? 'flex' : 'none';
    $('#gb-gagne').style.display = enJeu && d.role === 'devine' && d.etape === 'dessin' && d.trouve ? 'flex' : 'none';
    if (nouveau && enJeu && d.etape === 'choix') { gbTraits = []; gbEssais = []; gbAfficherEssais(); gbRedessiner(); $('#gb-rep').value = ''; }
    if (enJeu && d.role === 'dessin' && d.etape === 'choix' && d.choix) {
      const c = $('#gb-choix'), k = d.choix.map((x) => x.mot).join('|');
      if (c.dataset.k !== k) {
        c.dataset.k = k;
        c.innerHTML = d.choix.map((x, i) => `<button class="${x.niv}" data-i="${i}">${echap(x.mot)}<small>${x.niv === 'facile' ? 'Facile' : x.niv === 'moyen' ? 'Moyen · points ×1,25' : 'Dur · points ×1,5'}</small></button>`).join('');
        c.querySelectorAll('button').forEach((b) => { b.onclick = () => { envoyer({ t: 'gb', a: 'choix', i: +b.dataset.i }); vibre(20); }; });
      }
    }
    if (dessine) { $('#gb-mot b').textContent = d.mot || ''; requestAnimationFrame(gbTaille); }
    if (devine) {
      $('#gb-indice').innerHTML = `${echap(d.indice || '')}<small>${d.lettres || 0} lettres</small>`;
      if (nouveau) { vibre([30, 40, 30]); try { $('#gb-rep').focus(); } catch {} }
    }
    if (d.role === 'devine' && d.trouve) $('#gb-gagne').innerHTML = `TROUVÉ !<small>+${d.gain} points · attendez les autres…</small>`;
    const T = $('#gb-titre'), X = $('#gb-texte');
    if (d.phase === 'salle') { T.textContent = 'GRIBOUILLE !'; X.textContent = d.nb < 2 ? 'Il faut au moins 2 joueurs.' : 'Chacun son tour, un joueur dessine et les autres devinent. Lancez quand tout le monde est là.'; }
    else if (d.phase === 'fin') { T.textContent = 'GRIBOUILLE !'; X.textContent = 'Fin de la partie !'; }
    else if (d.etape === 'choix') { T.textContent = d.role === 'dessin' ? 'À VOUS DE DESSINER !' : 'PRÉPAREZ-VOUS'; X.textContent = d.role === 'dessin' ? 'Choisissez un mot. Plus il est dur, plus il rapporte.' : `${d.dessinateur} choisit un mot…`; }
    else if (d.etape === 'dessin') { T.textContent = d.role === 'dessin' ? '' : d.trouve ? 'BRAVO !' : 'DEVINEZ !'; X.textContent = d.role === 'devine' && !d.trouve ? 'Regardez la toile et tapez votre réponse.' : d.role === 'spectateur' ? 'Vous regardez cette partie.' : ''; }
    else if (d.etape === 'revele') { T.textContent = 'C\'ÉTAIT…'; X.innerHTML = `<b style="font:30px 'Lilita One',sans-serif;color:#fff;text-transform:uppercase">${echap(d.mot || '')}</b>`; if (nouveau && d.role === 'dessin') vibre([30, 40, 30]); }
    if (d.role === 'dessin' && d.etape === 'choix' && nouveau) vibre([60, 50, 60]);
    gbTemps();
  }
  function retourGribouille(d) {
    if (d.ev === 'faux') { gbEssais.push({ txt: d.txt, r: 'non' }); const m = $('#gb-m'); m.classList.remove('secoue'); void m.offsetWidth; m.classList.add('secoue'); vibre(40); }
    else if (d.ev === 'presque') { gbEssais.push({ txt: d.txt, r: 'presque' }); vibre([20, 30, 20]); }
    else if (d.ev === 'trouve') { vibre([40, 40, 160]); try { $('#gb-rep').blur(); } catch {} }
    gbAfficherEssais();
  }
  $('#gb-go').onclick = () => envoyer({ t: 'lancer' });
  $('#gb-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= QUI EST LE MENTEUR ? =================
  // La carte secrète se lit en la maintenant appuyée (les voisins ne voient rien) ; indice, vote, dernière chance.
  let mtD = null, mtFin = 0, mtCle = '', mtTot = 1;
  const MT_TOT = { lecture: 9, indices: 30, debat: 35, vote: 25, chance: 20 };
  function mtTemps() {
    const el = $('#mt-temps');
    if (!mtD || mtD.phase !== 'jeu' || !MT_TOT[mtD.etape]) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const reste = Math.max(0, (mtFin - performance.now()) / 1000);
    el.querySelector('i').style.width = Math.max(0, Math.min(100, reste / mtTot * 100)) + '%';
    el.querySelector('b').textContent = Math.ceil(reste) + ' s';
    $('#mt-m').classList.toggle('urgent', reste <= 5);
  }
  setInterval(() => { if (jeu === 'menteur') mtTemps(); }, 250);
  function mtCarte(d) {
    const c = $('#mt-carte'), f = c.querySelector('.face');
    const menteur = d.role === 'menteur';
    c.classList.toggle('menteur', menteur);
    f.querySelector('small').textContent = menteur ? 'Chut…' : 'Le mot secret';
    f.querySelector('b').textContent = menteur ? 'VOUS ÊTES LE MENTEUR' : (d.mot || '');
    f.querySelector('em').textContent = menteur ? `Thème : ${d.theme}. Faites comme si vous saviez !` : `Thème : ${d.theme}`;
  }
  (function () {
    const c = $('#mt-carte');
    const ouvrir = (e) => { e.preventDefault(); c.classList.add('ouverte'); vibre(15); if (mtD && !mtD.vu) envoyer({ t: 'mt', a: 'vu' }); };
    const fermer = () => c.classList.remove('ouverte');
    c.addEventListener('pointerdown', ouvrir);
    c.addEventListener('pointerup', fermer); c.addEventListener('pointercancel', fermer); c.addEventListener('pointerleave', fermer);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
  })();
  function majMenteur(d) {
    mtD = d; mtTot = MT_TOT[d.etape] || 1;
    mtFin = performance.now() + (d.reste || 0) * 1000;
    const enJeu = d.phase === 'jeu', joue = enJeu && d.role !== 'spectateur';
    $('#mt-go').style.display = enJeu ? 'none' : '';
    $('#mt-menu').style.display = enJeu ? 'none' : '';
    $('#mt-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} pts`;
    const cle = `${d.phase}|${d.etape}|${d.manche}|${d.parleur}`;
    const nouveau = cle !== mtCle; mtCle = cle;
    const carte = joue && !['score'].includes(d.etape);
    $('#mt-carte').style.display = carte ? 'flex' : 'none';
    if (carte) mtCarte(d);
    $('#mt-indice').style.display = joue && d.aMoi ? 'flex' : 'none';
    if (joue && d.aMoi && nouveau) { $('#mt-ind').value = ''; $('#mt-refus').textContent = ''; vibre([60, 50, 60]); try { $('#mt-ind').focus(); } catch {} }
    const liste = enJeu && ['indices', 'debat', 'vote'].includes(d.etape) && d.indices && d.indices.some((x) => x.txt.length);
    $('#mt-liste').style.display = liste ? 'flex' : 'none';
    if (liste) $('#mt-liste').innerHTML = d.indices.filter((x) => x.txt.length).map((x) => `<span style="--c:${ST_COUL[x.slot] || '#fff'}">${echap(x.nom)} : <i>${x.txt.map(echap).join(' · ')}</i></span>`).join('');
    const pret = $('#mt-pret');
    pret.style.display = joue && d.etape === 'debat' ? 'block' : 'none';
    pret.classList.toggle('fait', !!d.pret); pret.textContent = d.pret ? 'PRÊT ✓' : 'ON VOTE !';
    const v = $('#mt-votes');
    v.style.display = joue && d.etape === 'vote' && d.cibles ? 'flex' : 'none';
    if (joue && d.etape === 'vote' && d.cibles) {
      v.innerHTML = d.cibles.map((x) => `<button data-slot="${x.slot}" class="${x.moi ? 'moi' : ''}" style="--c:${ST_COUL[x.slot] || '#888'}">${echap(x.nom)}</button>`).join('');
      v.querySelectorAll('button').forEach((b) => { b.onclick = () => { envoyer({ t: 'mt', a: 'vote', slot: +b.dataset.slot }); vibre(25); v.querySelectorAll('button').forEach((x) => x.classList.toggle('moi', x === b)); }; });
      if (nouveau) vibre([40, 40, 40]);
    }
    const ch = $('#mt-chance');
    ch.style.display = d.etape === 'chance' && d.role === 'menteur' && d.choix ? 'grid' : 'none';
    if (d.etape === 'chance' && d.role === 'menteur' && d.choix && ch.dataset.k !== d.choix.join('|')) {
      ch.dataset.k = d.choix.join('|');
      ch.innerHTML = d.choix.map((m) => `<button data-m="${echap(m)}">${echap(m)}</button>`).join('');
      ch.querySelectorAll('button').forEach((b) => { b.onclick = () => { envoyer({ t: 'mt', a: 'chance', mot: b.dataset.m }); vibre(30); ch.style.display = 'none'; }; });
      vibre([80, 60, 80]);
    }
    const res = $('#mt-res');
    res.style.display = enJeu && d.etape === 'score' ? 'flex' : 'none';
    if (enJeu && d.etape === 'score') {
      const gagne = d.gain > 0;
      res.style.color = gagne ? '#3ddc84' : '#ffd36a';
      res.innerHTML = `${gagne ? '+' + d.gain + ' POINTS' : 'PAS DE POINTS'}<small>Le mot était « ${echap(d.mot || '')} » · le menteur : ${echap(d.menteur || '')}</small>`;
      if (nouveau && gagne) vibre([40, 40, 160]);
    }
    const T = $('#mt-titre'), X = $('#mt-texte');
    if (d.phase === 'salle') { T.textContent = 'QUI EST LE MENTEUR ?'; X.textContent = d.souris ? 'Pour jouer, il faut un téléphone.' : d.nb < 3 ? 'Il faut au moins 3 joueurs.' : 'Tout le monde a le même mot, sauf le menteur. Lancez quand tout le monde est là.'; }
    else if (d.phase === 'fin') { T.textContent = 'QUI EST LE MENTEUR ?'; X.textContent = 'Fin de la partie !'; }
    else if (d.role === 'spectateur') { T.textContent = 'EN COULISSES'; X.textContent = 'Vous regardez cette partie : vous jouerez à la suivante.'; }
    else if (d.etape === 'lecture') { T.textContent = `MANCHE ${d.manche}/${d.manches}`; X.textContent = 'Maintenez la carte pour voir votre mot, sans le montrer !'; if (nouveau) vibre([30, 40, 30]); }
    else if (d.etape === 'indices') { T.textContent = d.aMoi ? 'À VOUS !' : 'LES INDICES'; X.textContent = d.aMoi ? (d.role === 'menteur' ? 'Un mot qui colle au thème, sans vous trahir…' : 'Un mot qui fait penser au mot secret, sans le donner au menteur.') : `${d.parleur} cherche son indice…`; }
    else if (d.etape === 'debat') { T.textContent = 'DÉBATTEZ !'; X.textContent = 'Discutez à voix haute : qui a l\'air de bluffer ?'; }
    else if (d.etape === 'vote') { T.textContent = d.aVote ? 'A VOTÉ !' : 'QUI MENT ?'; X.textContent = d.aVote ? 'Vous pouvez encore changer d\'avis.' : 'Touchez le joueur que vous soupçonnez.'; }
    else if (d.etape === 'devoile') { T.textContent = 'LES VOTES…'; X.textContent = 'Regardez la télé !'; }
    else if (d.etape === 'chance') { T.textContent = d.role === 'menteur' ? 'DÉMASQUÉ !' : 'IL EST DÉMASQUÉ !'; X.textContent = d.role === 'menteur' ? 'Dernière chance : quel était le mot secret ?' : `${d.menteur} cherche le mot secret…`; }
    else if (d.etape === 'score') { T.textContent = d.attrape ? (d.role === 'menteur' ? 'DÉMASQUÉ…' : 'BIEN JOUÉ !') : (d.role === 'menteur' ? 'BIEN MENTI !' : 'BERNÉS !'); X.textContent = ''; }
    mtTemps();
  }
  function retourMenteur(d) {
    if (d.ev === 'refus') { $('#mt-refus').textContent = d.pourquoi || ''; const m = $('#mt-m'); m.classList.remove('secoue'); void m.offsetWidth; m.classList.add('secoue'); vibre(60); }
  }
  $('#mt-indice').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#mt-ind').value.trim(); if (!v) return;
    envoyer({ t: 'mt', a: 'indice', txt: v }); vibre(20);
  });
  $('#mt-pret').onclick = () => { envoyer({ t: 'mt', a: 'pret' }); vibre(20); };
  $('#mt-go').onclick = () => envoyer({ t: 'lancer' });
  $('#mt-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= ENCHÈRES FOLLES =================
  // +5, +10, +20 : on surenchérit sur le prix du moment. L'expert du coffre voit ce qu'il y a dedans.
  let enD = null;
  const EN_NOMS = { diamant: 'Un diamant', couronne: 'Une couronne', lingots: "Des lingots d'or", perles: 'Un collier de perles', chaussette: 'Une vieille chaussette', botte: 'Une vieille botte', canard: 'Un canard en plastique', arete: 'Une arête de poisson' };
  $$('#en-mises button').forEach((b) => { b.onclick = () => { if (b.disabled) return; envoyer({ t: 'en', a: 'mise', k: +b.dataset.k }); vibre(25); }; });
  function majEncheres(d) {
    enD = d;
    const enJeu = d.phase === 'jeu', vente = enJeu && d.etape === 'encheres';
    $('#en-go').style.display = enJeu ? 'none' : '';
    $('#en-menu').style.display = enJeu ? 'none' : '';
    $('#en-pieces').textContent = d.phase === 'salle' ? '' : `${d.pieces} pièces`;
    const sec = $('#en-secret');
    sec.style.display = d.secret ? 'flex' : 'none';
    if (d.secret) {
      sec.querySelector('img').src = `encheres/${d.secret.id}.webp?v=1`;
      sec.querySelector('b').textContent = d.secret.nom;
      sec.querySelector('em').textContent = d.secret.v >= 20 ? `Valeur : ${d.secret.v} pièces` : d.secret.v ? `Ça ne vaut presque rien (${d.secret.v})` : 'Ça ne vaut rien du tout !';
    }
    const px = $('#en-prix');
    px.style.display = enJeu && ['encheres', 'adjuge'].includes(d.etape) ? 'flex' : 'none';
    px.querySelector('b').textContent = d.prix || 5;
    px.querySelector('span').textContent = d.chef ? (d.moiChef ? 'Vous menez !' : `${d.chef} mène`) : 'Mise à prix';
    px.querySelector('span').style.color = d.chefSlot >= 0 ? ['#ff8a80', '#8ac4ff', '#ffd36a', '#c8a2ff'][d.chefSlot] : '#fff';
    const ms = $('#en-mises'); ms.style.display = vente ? 'grid' : 'none';
    $$('#en-mises button').forEach((b) => {
      const n = (d.prix || 0) + +b.dataset.k;
      b.disabled = !vente || d.moiChef || n > d.pieces;
      b.querySelector('small').textContent = n > d.pieces ? 'trop cher' : `→ ${n}`;
    });
    const tr = $('#en-tresor'), cle = (d.gains || []).join(',');
    if (tr.dataset.k !== cle) { tr.dataset.k = cle; tr.innerHTML = ''; for (const id of d.gains || []) { const i = document.createElement('img'); i.src = `encheres/${id}.webp?v=1`; i.alt = EN_NOMS[id] || ''; tr.appendChild(i); } }
    const T = $('#en-titre'), X = $('#en-texte');
    if (d.phase === 'salle') { T.textContent = 'ENCHÈRES FOLLES'; X.textContent = d.nb < 2 ? 'Il faut au moins 2 joueurs.' : 'Trésor ou vieille chaussette ? Lancez quand tout le monde est là.'; }
    else if (d.phase === 'fin') { T.textContent = 'FIN DE LA VENTE'; X.textContent = `${d.pieces} pièces + ${d.valeur} en objets`; }
    else if (d.etape === 'presente') { T.textContent = `COFFRE ${d.lot} / ${d.lots}`; X.textContent = 'Le lama présente le coffre…'; }
    else if (d.etape === 'regard') { T.textContent = d.expert ? 'CHUT…' : `COFFRE ${d.lot} / ${d.lots}`; X.textContent = d.expert ? 'Vous êtes l\'expert : vous seul savez ce qu\'il y a dedans. Bluffez !' : `${d.expertNom} regarde dans le coffre… méfiance !`; }
    else if (vente) { T.textContent = d.moiChef ? 'VOUS MENEZ !' : 'MISEZ !'; X.textContent = d.expert ? 'Faites monter les prix… ou laissez filer.' : (d.moiChef ? 'Tenez bon jusqu\'au coup de marteau.' : 'Surenchérissez avant le coup de marteau !'); }
    else if (d.etape === 'adjuge') { T.textContent = 'ADJUGÉ !'; X.textContent = d.chef ? (d.moiChef ? `À vous pour ${d.prix} pièces !` : `À ${d.chef} pour ${d.prix} pièces.`) : 'Personne n\'a misé.'; }
    else if (d.ouvert) { const o = d.ouvert; T.textContent = o.v >= 20 ? (o.moi ? 'UN TRÉSOR !' : 'C\'ÉTAIT UN TRÉSOR') : (o.moi ? 'AÏE…' : 'HA HA !'); X.textContent = `${o.nom}${o.v >= 20 ? ` (${o.v} pièces)` : ''}${o.acheteur ? ` pour ${o.acheteur}` : ''}`; }
  }
  function retourEncheres(d) {
    if (d.ev === 'secret') vibre([30, 60, 30]);
    else if (d.ev === 'ouvert') vibre(d.tresor ? [40, 30, 40, 30, 160] : [250]);
  }
  $('#en-go').onclick = () => envoyer({ t: 'lancer' });
  $('#en-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= PÉTANQUE DE CHAMPIONS =================
  // On pose le doigt sur la boule, on tire vers le bas pour l'élan (plus bas = plus loin), on glisse à
  // gauche ou à droite pour viser, et on lâche. POINTER : elle roule jusqu'au cochonnet ; TIRER : elle
  // tombe droit sur une boule pour la chasser.
  let pqD = null, pqDep = null, pqEnv = 0;
  const pqVise = { x: 0, p: 0 };
  const pqBorne = (v, a, b) => Math.max(a, Math.min(b, v));
  function pqDessiner() {
    const z = $('#pq-zone'), r = z.getBoundingClientRect();
    const b = $('#pq-bille'), f = $('#pq-fleche');
    b.style.transform = `translate(${pqVise.x * r.width * .3}px, ${pqVise.p * r.height * .45}px)`;
    f.style.transform = `rotate(${pqVise.x * 14}deg)`; f.style.opacity = pqDep ? .9 : .25;
    $('#pq-jauge i').style.height = (pqVise.p * 100) + '%';
  }
  {
    const z = $('#pq-zone');
    z.addEventListener('pointerdown', (e) => {
      if (!pqD || !pqD.monTour || !['vise', 'but'].includes(pqD.etape)) return;
      pqDep = { x: e.clientX, y: e.clientY }; z.setPointerCapture(e.pointerId); vibre(10); pqDessiner();
    });
    z.addEventListener('pointermove', (e) => {
      if (!pqDep) return;
      const r = z.getBoundingClientRect();
      const p = pqBorne((e.clientY - pqDep.y) / (r.height * .55), 0, 1);
      if (Math.floor(p * 10) !== Math.floor(pqVise.p * 10) && p > pqVise.p) vibre(4);
      pqVise.p = p; pqVise.x = pqBorne((e.clientX - pqDep.x) / (r.width * .35), -1, 1);
      pqDessiner();
      const t = performance.now();
      if (t - pqEnv > 60) { pqEnv = t; envoyer({ t: 'pq', a: 'arme', x: +pqVise.x.toFixed(3), p: +pqVise.p.toFixed(3) }); }
    });
    const lacher = () => {
      if (!pqDep) return; pqDep = null;
      if (pqVise.p < .05) { pqVise.p = 0; pqDessiner(); envoyer({ t: 'pq', a: 'arme', x: pqVise.x, p: 0 }); return; }
      envoyer({ t: 'pq', a: 'lance', x: +pqVise.x.toFixed(3), p: +pqVise.p.toFixed(3) }); vibre([20, 30, 60]);
      pqVise.p = 0; pqDessiner();
    };
    z.addEventListener('pointerup', lacher); z.addEventListener('pointercancel', lacher);
  }
  const pqMode = (m) => { envoyer({ t: 'pq', a: 'mode', m }); vibre(15); $('#pq-pointer').classList.toggle('on', m === 'pointer'); $('#pq-tirer').classList.toggle('on', m === 'tirer'); };
  $('#pq-pointer').onclick = () => pqMode('pointer');
  $('#pq-tirer').onclick = () => pqMode('tirer');
  function majPetanque(d) {
    pqD = d;
    const enJeu = d.phase === 'jeu', aMoi = enJeu && d.monTour && ['vise', 'but'].includes(d.etape);
    $('#pq-go').style.display = enJeu ? 'none' : '';
    $('#pq-menu').style.display = enJeu ? 'none' : '';
    $('#pq-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} pts`;
    $('#pq-zone').style.display = aMoi ? 'block' : 'none';
    $('#pq-zone').classList.toggle('but', d.etape === 'but');
    $('#pq-modes').style.display = aMoi && d.etape === 'vise' ? 'flex' : 'none';
    $('#pq-pointer').classList.toggle('on', d.mode !== 'tirer'); $('#pq-tirer').classList.toggle('on', d.mode === 'tirer');
    const bs = $('#pq-boules');
    if (enJeu) { bs.innerHTML = ''; for (let i = 0; i < (d.total || 0); i++) { const e = document.createElement('i'); if (i >= d.reste) e.className = 'jouee'; bs.appendChild(e); } } else bs.innerHTML = '';
    if (!aMoi) { pqDep = null; pqVise.p = 0; }
    pqDessiner();
    const R = $('#pq-res'); R.style.display = d.resultat && d.resultat.moi ? 'block' : 'none';
    if (d.resultat && d.resultat.moi) R.textContent = `+${d.resultat.n} POINT${d.resultat.n > 1 ? 'S' : ''}`;
    const T = $('#pq-titre'), X = $('#pq-texte');
    if (d.phase === 'salle') { T.textContent = 'PÉTANQUE DE CHAMPIONS'; X.textContent = d.nb === 1 ? "Seul ? L'ordinateur joue contre vous. Lancez la partie !" : 'Approchez vos boules du cochonnet. Lancez quand tout le monde est là.'; }
    else if (d.phase === 'fin') { T.textContent = 'FIN DE LA PARTIE'; X.textContent = ''; }
    else if (aMoi && d.etape === 'but') { T.textContent = 'LE COCHONNET'; X.textContent = 'À vous de lancer le cochonnet : tirez vers le bas, lâchez.'; }
    else if (aMoi) { T.textContent = 'À VOUS !'; X.textContent = d.mode === 'tirer' ? 'TIRER : visez une boule pour la chasser.' : 'POINTER : approchez-vous le plus près du cochonnet.'; }
    else if (d.monTour && ['lance', 'lancebut', 'roule'].includes(d.etape)) { T.textContent = 'ÇA ROULE…'; X.textContent = 'Regardez la télé !'; }
    else if (d.etape === 'mesure' || d.etape === 'score') { T.textContent = `MÈNE ${d.mene}`; X.textContent = d.resultat ? (d.resultat.nom ? `${d.resultat.nom} marque ${d.resultat.n} point${d.resultat.n > 1 ? 's' : ''}` : 'Mène nulle') : 'On mesure…'; }
    else { T.textContent = `MÈNE ${d.mene} / ${d.menes}`; X.textContent = d.actuel ? `${d.actuel} joue…` : ''; }
  }
  function retourPetanque(d) {
    if (d.ev === 'carreau') vibre([40, 30, 40, 30, 160]);
    else if (d.ev === 'point') vibre([30, 30, 80]);
    else if (d.ev === 'mort') vibre([120, 60, 120]);
    else if (d.ev === 'mene' && d.gain) vibre([40, 40, 40, 40, 120]);
  }
  $('#pq-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pq-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= CHASSE AUX FANTÔMES =================
  // Le téléphone est une lampe torche : on le bouge pour viser (ou on glisse le doigt). Secouer recharge la dynamo.
  let faMode = null, faOri = null, faCentre = null, faGyroVu = false, faD = null;
  const faVise = { x: 0, y: 0 }, faEnv = { x: 9, y: 9 };
  let faDyn = 0, faDerAcc = null;
  const faBorne = (v) => Math.max(-1.15, Math.min(1.15, v));
  addEventListener('deviceorientation', (e) => {
    if (jeu !== 'fantomes' || e.alpha == null) return;
    faGyroVu = true; faOri = { a: e.alpha, b: e.beta };
    if (!faCentre) faCentre = { ...faOri };
  });
  addEventListener('devicemotion', (e) => {
    if (jeu !== 'fantomes') return;
    const a = e.accelerationIncludingGravity || e.acceleration; if (!a || a.x == null) return;
    if (faDerAcc) {
      const d = Math.abs(a.x - faDerAcc.x) + Math.abs(a.y - faDerAcc.y) + Math.abs(a.z - faDerAcc.z);
      if (d > 6) faDyn += Math.min(1, (d - 6) / 30);
    }
    faDerAcc = { x: a.x, y: a.y, z: a.z };
  });
  function faChoisirMode(m) {
    faMode = m;
    $('#fa-m').classList.toggle('doigt', m === 'doigt');
    $('#fa-mgyro').classList.toggle('on', m === 'gyro'); $('#fa-mdoigt').classList.toggle('on', m === 'doigt');
    $('#fa-centre').style.display = m === 'gyro' ? '' : 'none';
    if (m === 'gyro') {
      faCentre = faOri ? { ...faOri } : null; faVise.x = 0; faVise.y = 0;
      setTimeout(() => { if (faMode === 'gyro' && !faGyroVu) { faChoisirMode('doigt'); $('#fa-texte').textContent = 'Capteur de mouvement indisponible : glissez le doigt.'; } }, 1500);
    }
  }
  $('#fa-mgyro').onclick = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
    faChoisirMode('gyro'); vibre(20);
  };
  $('#fa-mdoigt').onclick = () => { faChoisirMode('doigt'); vibre(20); };
  $('#fa-centre').onclick = () => { if (faOri) faCentre = { ...faOri }; faVise.x = 0; faVise.y = 0; vibre(20); $('#fa-texte').textContent = 'Recentré : la lumière revient au milieu.'; };
  {
    const pave = $('#fa-pave'); let der = null;
    pave.addEventListener('pointerdown', (e) => { der = { x: e.clientX, y: e.clientY }; pave.setPointerCapture(e.pointerId); });
    pave.addEventListener('pointermove', (e) => {
      if (!der) return;
      const r = pave.getBoundingClientRect(), k = 2.8 / Math.max(r.width, 200);
      faVise.x = faBorne(faVise.x + (e.clientX - der.x) * k);
      faVise.y = faBorne(faVise.y - (e.clientY - der.y) * k);
      der = { x: e.clientX, y: e.clientY };
    });
    const fin = () => { der = null; };
    pave.addEventListener('pointerup', fin); pave.addEventListener('pointercancel', fin);
  }
  $('#fa-rech').addEventListener('pointerdown', (e) => { e.preventDefault(); faDyn += .3; vibre(12); });
  setInterval(() => {
    if (jeu !== 'fantomes' || !faD || faD.phase !== 'jeu') return;
    if (faMode === 'gyro' && faOri && faCentre) {
      const da = ((faOri.a - faCentre.a + 540) % 360) - 180;
      const db = faOri.b - faCentre.b;
      faVise.x = faBorne(faVise.x + (-da / 24 - faVise.x) * .6);
      faVise.y = faBorne(faVise.y + (db / 17 - faVise.y) * .6);
    }
    const m = {};
    if (Math.abs(faVise.x - faEnv.x) + Math.abs(faVise.y - faEnv.y) > .004) { faEnv.x = faVise.x; faEnv.y = faVise.y; m.x = +faVise.x.toFixed(3); m.y = +faVise.y.toFixed(3); }
    if (faDyn > .02) { m.dyn = +Math.min(1, faDyn).toFixed(2); faDyn = 0; }
    if (m.x != null || m.dyn) envoyer({ t: 'fa', ...m });
  }, 50);
  function majFantomes(d) {
    faD = d;
    if (faMode === null) faChoisirMode(typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function' ? 'gyro' : 'doigt');
    const enJeu = d.phase === 'jeu', m = $('#fa-m');
    $('#fa-go').style.display = enJeu ? 'none' : '';
    $('#fa-menu').style.display = enJeu ? 'none' : '';
    $('#fa-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} pts`;
    m.classList.toggle('faible', enJeu && !d.eteinte && d.bat < 20);
    m.classList.toggle('off', enJeu && (d.eteinte || d.bat <= 1));
    $('#fa-bat i').style.width = (d.eteinte ? 100 : d.bat) + '%';
    $('#fa-bat b').textContent = d.eteinte ? 'ÉTEINTE' : d.bat + ' %';
    const T = $('#fa-titre'), X = $('#fa-texte');
    if (d.phase === 'salle') { T.textContent = 'CHASSE AUX FANTÔMES'; X.textContent = 'Choisissez comment viser, puis lancez la partie. Attention au grand fantôme violet !'; }
    else if (d.phase === 'fin') { T.textContent = 'LUMIÈRE !'; X.textContent = 'Fin de la chasse.'; }
    else if (d.eteinte) { T.textContent = 'BOUH !'; X.textContent = 'Le grand fantôme a éteint votre lampe…'; }
    else { T.textContent = `${d.reste} s`; X.textContent = faMode === 'gyro' ? 'Pointez la télé et bougez le téléphone pour éclairer.' : 'Glissez le doigt pour déplacer la lumière.'; }
  }
  function retourFantomes(d) {
    if (d.ev === 'attrape') vibre(d.or ? [40, 30, 40, 30, 120] : [30, 30, 80]);
    else if (d.ev === 'bouh') { vibre([300, 80, 300]); const m = $('#fa-m'); m.classList.remove('flash'); void m.offsetWidth; m.classList.add('flash'); }
    else if (d.ev === 'vide') vibre([100, 60, 100]);
  }
  $('#fa-go').onclick = () => envoyer({ t: 'lancer' });
  $('#fa-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= 1, 2, 3… BOOMIX ! =================
  // GAUCHE, DROITE, GAUCHE… pour courir ; quand le lama se retourne (l'écran devient rouge), on ne touche plus à rien.
  let stCote = '', stMsgT = 0;
  const ST_COUL = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
  function majStatues(d) {
    const m = $('#st-m');
    $('#st-manches').textContent = d.phase === 'salle' ? '' : `${d.manches || 0}/${d.but} ★`;
    const enJeu = d.phase === 'jeu';
    $('#st-go').style.display = enJeu ? 'none' : '';
    $('#st-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape !== 'jeu');
    m.classList.toggle('regarde', enJeu && d.etape === 'jeu' && d.lama === 'regarde');
    $('#st-moi').style.setProperty('--c', ST_COUL[monSlot] || '#ff4fb4');
    if (typeof d.avance === 'number') stAvance(d.avance);
    $('#st-titre').textContent = d.etape === 'pret' ? 'PRÊTS ?' : d.etape === 'attrape' ? 'ATTRAPÉ !' : d.etape === 'jeu' ? (d.lama === 'regarde' ? 'STATUE !' : 'COUREZ !') : '1, 2, 3… BOOMIX !';
    if (performance.now() > stMsgT) {
      const x = $('#st-texte');
      if (d.phase === 'salle') x.textContent = 'Tapez GAUCHE, DROITE, l\'une après l\'autre pour courir. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre coureur (votre couleur).';
      else if (d.etape === 'attrape') x.textContent = 'Vous avez bougé ! Retour au départ…';
      else if (d.etape === 'jeu') x.textContent = d.lama === 'regarde' ? 'Le lama regarde : ne touchez plus à rien !' : 'Le lama compte : courez ! Arrêtez-vous au mot BOOMIX.';
      else if (d.etape === 'manche') x.textContent = d.gagnant ? `${d.gagnant} gagne la manche !` : '';
      else if (d.etape === 'regarde_partie') x.textContent = 'Vous regardez cette partie.';
    }
    stSuivant();
  }
  function stAvance(a) {
    const p = $('#st-piste'), w = p.clientWidth - 36 - 12 - 26;
    $('#st-moi').style.left = (6 + Math.max(0, Math.min(1, a)) * w) + 'px';
  }
  function stSuivant() {
    $('#st-g').classList.toggle('suivant', stCote !== 'g');
    $('#st-d').classList.toggle('suivant', stCote === 'g');
  }
  function retourStatues(d) {
    const x = $('#st-texte'); const msg = (t) => { x.textContent = t; stMsgT = performance.now() + 1600; };
    const m = $('#st-m');
    if (d.ev === 'regarde') { vibre([80, 40, 80]); m.classList.add('regarde'); $('#st-titre').textContent = 'STATUE !'; }
    else if (d.ev === 'compte') { m.classList.remove('regarde'); $('#st-titre').textContent = 'COUREZ !'; }
    else if (d.ev === 'attrape') { vibre([250, 80, 250]); msg('Vu ! Vous avez bougé : retour au départ.'); m.classList.remove('attrape'); void m.offsetWidth; m.classList.add('attrape'); }
    else if (d.ev === 'gagne') { vibre([40, 40, 160]); msg('Manche gagnée !'); }
    else if (d.ev === 'avance') stAvance(d.a);
  }
  for (const [id, c] of [['#st-g', 'g'], ['#st-d', 'd']]) {
    const b = $(id);
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); envoyer({ t: 'pas', c }); stCote = c; stSuivant(); vibre(8);
      b.classList.add('appui'); setTimeout(() => b.classList.remove('appui'), 90);
    });
  }
  $('#st-go').onclick = () => envoyer({ t: 'lancer' });
  $('#st-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= SOL EN LAVE =================
  // Joystick pour courir, SAUT pour passer un trou, POUSSE pour bousculer (se recharge).
  let lvJoy = { x: 0, y: 0 }, lvEnvoi = 0, lvDernier = '', lvT = 0, lvMsgT = 0, lvCd = 0, lvCdFin = 0;
  $('#lv-grille').innerHTML = '<i></i>'.repeat(64);
  function majLave(d) {
    const m = $('#lv-m');
    $('#lv-manches').textContent = d.phase === 'salle' ? '' : `${d.manches || 0}/${d.but} ★`;
    const enJeu = d.phase === 'jeu';
    $('#lv-go').style.display = enJeu ? 'none' : '';
    $('#lv-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || ['lave', 'regarde', 'manche'].includes(d.etape));
    $('#lv-titre').textContent = d.etape === 'pret' ? 'PRÊTS ?' : d.etape === 'jeu' ? 'COUREZ !' : d.etape === 'lave' ? 'OUILLE !' : 'SOL EN LAVE';
    if (performance.now() > lvMsgT) {
      const x = $('#lv-texte');
      if (d.phase === 'salle') x.textContent = 'Le joystick pour courir, SAUT et POUSSE. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre coureur (votre couleur).';
      else if (d.etape === 'jeu') x.textContent = 'Quittez les dalles qui tremblent ! SAUT pour passer un trou.';
      else if (d.etape === 'lave') x.textContent = 'Vous êtes tombé dans la lave ! Regardez la fin de la manche.';
      else if (d.etape === 'manche') x.textContent = d.gagnant ? `${d.gagnant} gagne la manche !` : 'Tout le monde dans la lave !';
      else if (d.etape === 'regarde') x.textContent = 'Vous regardez cette partie.';
    }
  }
  function retourLave(d) {
    const x = $('#lv-texte'); const msg = (t) => { x.textContent = t; lvMsgT = performance.now() + 1600; };
    if (d.ev === 'chute') { vibre([200, 80, 400]); msg('Aïe ! Vous êtes tombé dans la lave.'); }
    else if (d.ev === 'choc') vibre(60);
    else if (d.ev === 'pousse') { lvCd = d.cd || 1.6; lvCdFin = performance.now() + lvCd * 1000; rechargeLave(); }
    else if (d.ev === 'elimine') { vibre([30, 30, 90]); msg(`Bien joué : ${d.nom || 'un adversaire'} est dans la lave !`); }
    else if (d.ev === 'alerte') {
      vibre([40, 40, 40, 40, 40]); msg('Votre dalle tremble : bougez !');
      const m = $('#lv-m'); m.classList.remove('alerte'); void m.offsetWidth; m.classList.add('alerte');
    }
    else if (d.ev === 'gagne') { vibre([40, 40, 160]); msg('Manche gagnée !'); }
    else if (d.ev === 'grille' && typeof d.g === 'string') {
      // la grille du téléphone : la rangée du fond en haut, comme à la télé
      const L = $('#lv-grille').children;
      for (let k = 0; k < 64; k++) { const i = k % 8, j = 7 - Math.floor(k / 8), c = d.g[j * 8 + i]; L[k].classList.toggle('trou', c === '0'); L[k].style.boxShadow = c === '2' ? '0 0 0 2px #ff4a0a, 0 0 8px #ff8a1a' : ''; L[k].classList.toggle('moi', j * 8 + i === d.moi); }
    }
  }
  function rechargeLave() {
    const i = $('#lv-pousse i'), k = Math.max(0, (lvCdFin - performance.now()) / (lvCd * 1000));
    i.style.transform = `scaleY(${k})`;
    if (k > 0) requestAnimationFrame(rechargeLave);
  }
  function envoyerLv(force) {
    const t = performance.now(), cle = lvJoy.x.toFixed(2) + ',' + lvJoy.y.toFixed(2);
    if (cle === lvDernier) return;
    if (!force && t - lvEnvoi < 50) { clearTimeout(lvT); lvT = setTimeout(() => envoyerLv(true), 55); return; }
    lvEnvoi = t; lvDernier = cle;
    envoyer({ t: 'joy', x: +lvJoy.x.toFixed(2), y: +lvJoy.y.toFixed(2) });
  }
  {
    const joy = $('#lv-joy'), bt = $('#lv-bouton'); let jid = null;
    const suivre = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * .36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      bt.style.transform = `translate(${dx}px,${dy}px)`;
      lvJoy = { x: dx / R, y: -dy / R }; envoyerLv();
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch {} suivre(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) suivre(e); });
    const fin = (e) => { if (e.pointerId !== jid) return; jid = null; bt.style.transform = ''; lvJoy = { x: 0, y: 0 }; envoyerLv(true); };
    joy.addEventListener('pointerup', fin); joy.addEventListener('pointercancel', fin);
  }
  const lvBouton = (id, t, v) => $(id).addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t }); vibre(v);
    const b = $(id); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 120);
  });
  lvBouton('#lv-saut', 'saut', 20); lvBouton('#lv-pousse', 'pousse', 30);
  $('#lv-go').onclick = () => envoyer({ t: 'lancer' });
  $('#lv-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= PIZZERIA PANIQUE =================
  // Chaque joueur tient un ou plusieurs postes. La pizza du poste est dessinée vue de dessus ; on la travaille au doigt.
  const PZ_POSTES = ['PÂTE', 'SAUCE', 'GARNITURE', 'FOUR'];
  const PZ_G = ['basilic', 'jambon', 'champignon', 'poivron', 'olive', 'chorizo', 'oignon', 'ananas'];
  const PZ_NOMS = { basilic: 'Basilic', jambon: 'Jambon', champignon: 'Champi', poivron: 'Poivron', olive: 'Olive', chorizo: 'Chorizo', oignon: 'Oignon', ananas: 'Ananas' };
  const PZ_PIECES = 3, PZ_R = .3;
  let pzD = null, pzPoste = 0, pzImgs = null, pzInfo = null, pzMsgT = 0;
  let pzPate = { id: 0, v: 0, acc: 0 }, pzSauce = { id: 0, s: 'tomate', c: 0, cases: null, toile: null }, pzTEnvoi = 0;
  function pzCharger() {
    if (pzImgs) return;
    pzImgs = {};
    fetch('pizza/objets.json?v=1').then((r) => r.json()).then((o) => {
      pzInfo = o;
      ['pate_boule', 'pate', 'croute', 'sauce_tomate', 'sauce_creme', 'fromage', ...PZ_G.map((n) => 'g_' + n)].forEach((n) => {
        const i = new Image(); i.onload = () => pzDessiner(); i.src = `pizza/${n}.webp?v=1`; pzImgs[n] = i;
      });
    }).catch(() => { pzImgs = null; });
  }
  const pzPizza = () => pzD && pzD.pz && pzD.pz[pzPoste];
  function pzPeutPasser(pz) {
    if (!pz) return false;
    if (pzPoste === 0) return Math.max(pz.pate, pzPate.id === pz.id ? pzPate.v : 0) >= 1;
    if (pzPoste === 1) return !!pz.sauce && pz.couv >= .75 && pz.fromage >= 1;
    if (pzPoste === 2) return pz.g.length > 0;
    return false;
  }
  function majPizza(d) {
    pzD = d; pzCharger();
    const enJeu = d.phase === 'jeu';
    $('#pz-go').style.display = enJeu ? 'none' : '';
    $('#pz-menu').style.display = enJeu ? 'none' : '';
    $('#pz-caisse').textContent = d.phase === 'salle' ? '' : `${d.caisse} €`;
    const postes = d.postes || [];
    if (!postes.includes(pzPoste)) pzPoste = postes[0] ?? 0;
    // on passe tout seul au poste où une pizza attend, si le poste affiché est vide
    if (enJeu && !pzPizza() && pzPoste !== 3) { const p = postes.find((q) => (q === 3 ? false : d.pz[q])); if (p !== undefined) pzPoste = p; else if (postes.includes(3) && (d.file[3] || (d.four || []).some(Boolean))) pzPoste = 3; }
    $('#pz-onglets').innerHTML = postes.length > 1 ? postes.map((p) => `<button data-p="${p}" class="${p === pzPoste ? 'on' : ''}">${PZ_POSTES[p]}${d.file && d.file[p] ? `<b>${d.file[p]}</b>` : ''}</button>`).join('') : '';
    $('#pz-onglets').querySelectorAll('button').forEach((b) => b.onclick = () => { pzPoste = +b.dataset.p; majPizza(pzD); });
    const pz = pzPizza();
    // le ticket de la pizza en cours, avec ce qui manque
    const tk = $('#pz-ticket');
    if (!enJeu) tk.innerHTML = d.phase === 'fin' ? '<strong>Service terminé !</strong>' : `<strong>Votre poste : ${postes.map((p) => PZ_POSTES[p]).join(' + ') || '…'}</strong>`;
    else if (pz && pz.r) {
      const nb = (n) => pz.g.filter((q) => q[0] === n).length;
      tk.innerHTML = `<strong>${pz.r.nom}</strong>${pz.r.sauce === 'tomate' ? 'Sauce tomate' : 'Crème'} · ` + pz.r.g.map((n) => `<span class="${nb(n) >= PZ_PIECES ? 'ok' : 'manque'}">${PZ_NOMS[n]} ${Math.min(nb(n), PZ_PIECES)}/${PZ_PIECES}</span>`).join(' · ');
    } else if (pzPoste === 3) tk.innerHTML = `<strong>FOUR</strong>Sortez les pizzas quand elles sont dorées (barre verte)`;
    else tk.innerHTML = `<strong>${PZ_POSTES[pzPoste]}</strong>${pzPoste === 0 ? 'La pâte arrive dès qu\'un client commande…' : 'En attente d\'une pizza…'}`;
    // les outils du poste
    const o = $('#pz-outils');
    let h = '';
    if (enJeu && pzPoste === 1) h = ['tomate', 'creme'].map((x) => `<button data-sauce="${x}" class="${pzSauce.s === x ? 'on' : ''} ${pz && pz.r && pz.r.sauce === x ? 'voulu' : ''}"><img alt="" src="pizza/sauce_${x}.webp?v=1">${x === 'tomate' ? 'Tomate' : 'Crème'}</button>`).join('') + `<button data-fromage="1"><img alt="" src="pizza/fromage.webp?v=1">Fromage ${pz ? Math.round(pz.fromage * 5) : 0}/5</button>`;
    else if (enJeu && pzPoste === 2) h = PZ_G.map((n) => `<button data-g="${n}" class="${pz && pz.r && pz.r.g.includes(n) ? 'voulu' : ''}"><img alt="" src="pizza/g_${n}.webp?v=1">${PZ_NOMS[n]}</button>`).join('');
    else if (enJeu && pzPoste === 3) {
      h = (d.four || []).map((f, k) => f ? `<button class="slot" data-sortir="${k}"><span>${f.nom}</span><i><u style="width:${Math.min(100, f.c / 1.35 * 100)}%;background:${f.c < .9 ? '#f2a91a' : f.c < 1.15 ? '#2ab05a' : '#e8433a'}"></u></i><span>${f.c < .45 ? '…' : f.c < .9 ? 'SORTIR' : f.c < 1.15 ? 'PRÊTE !' : 'VITE !'}</span></button>` : `<button class="slot" disabled><span>Place ${k + 1}</span><i></i><span>vide</span></button>`).join('');
    }
    if (o.dataset.h !== h) { o.innerHTML = h; o.dataset.h = h; pzBrancherOutils(); }
    const pass = $('#pz-passer');
    if (pzPoste === 3) { pass.textContent = 'ENFOURNER'; pass.disabled = !enJeu || !d.file || !d.file[3] || !(d.four || []).includes(null); }
    else { pass.textContent = 'PASSER →'; pass.disabled = !enJeu || !pzPeutPasser(pz); }
    $('#pz-jeter').style.display = enJeu && pz && pzPoste !== 3 ? '' : 'none';
    if (performance.now() > pzMsgT) {
      const a = $('#pz-aide');
      if (!enJeu) a.textContent = d.phase === 'salle' ? 'Les postes sont répartis entre les cuisiniers. Ouvrez la pizzeria quand tout le monde est là !' : '';
      else if (pzPoste === 0) a.textContent = pz ? (pzPeutPasser(pz) ? 'Pâte étalée : passez-la !' : 'Roulez : glissez le doigt de haut en bas sur la pâte') : '';
      else if (pzPoste === 1) a.textContent = pz ? (!pz.sauce || pz.couv < .75 ? 'Choisissez la sauce et étalez-la du doigt' : pz.fromage < 1 ? 'Ajoutez le fromage (5 fois)' : 'Parfait : passez-la !') : '';
      else if (pzPoste === 2) a.textContent = pz ? 'Touchez les ingrédients de la commande (3 de chaque)' : '';
      else a.textContent = d.file && d.file[3] ? `${d.file[3]} pizza${d.file[3] > 1 ? 's' : ''} à enfourner` : '';
    }
    pzDessiner();
  }
  function pzBrancherOutils() {
    const o = $('#pz-outils');
    o.querySelectorAll('[data-sauce]').forEach((b) => b.onclick = () => { pzSauce.s = b.dataset.sauce; pzSauce.id = 0; vibre(15); majPizza(pzD); });
    o.querySelectorAll('[data-fromage]').forEach((b) => b.onclick = () => { envoyer({ t: 'fromage' }); vibre(15); });
    o.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); envoyer({ t: 'garni', g: b.dataset.g }); vibre(12); }));
    o.querySelectorAll('[data-sortir]').forEach((b) => b.onclick = () => { envoyer({ t: 'sortir', k: +b.dataset.sortir }); vibre(40); });
  }
  function retourPizza(d) {
    const a = $('#pz-aide'); const msg = (t) => { a.textContent = t; pzMsgT = performance.now() + 1800; };
    if (d.ev === 'arrive') { vibre([30, 40, 30]); if (pzD && !pzPizza()) { pzPoste = d.p; majPizza(pzD); } msg('Une pizza arrive à votre poste !'); }
    else if (d.ev === 'servi') { vibre(d.parfaite ? [40, 40, 90] : 40); msg(`${d.parfaite ? 'PARFAITE ! ' : 'Servie ! '}+${d.pourboire} €`); }
    else if (d.ev === 'dore') { vibre([60, 40, 60]); msg('Une pizza est dorée : sortez-la !'); }
    else if (d.ev === 'attention') { vibre([200, 80, 200]); msg('VITE ! Elle va brûler !'); }
    else if (d.ev === 'brule') { vibre([300, 100, 300]); msg('Pizza brûlée…'); }
  }
  // le dessin de la pizza, vue de dessus
  function pzDessiner() {
    const cv = $('#pz-plan'); if (!cv || !cv.offsetWidth) return;
    const r0 = Math.min(devicePixelRatio || 1, 2), w = cv.offsetWidth, h = cv.offsetHeight;
    if (cv.width !== Math.round(w * r0) || cv.height !== Math.round(h * r0)) { cv.width = Math.round(w * r0); cv.height = Math.round(h * r0); }
    const g = cv.getContext('2d'); g.setTransform(r0, 0, 0, r0, 0, 0); g.clearRect(0, 0, w, h);
    const pz = pzPizza(); if (!pz || !pzImgs || !pzInfo) return;
    const R = Math.min(w, h) * .44, cx = w / 2, cy = h / 2;
    const img = (nom, k = 1, alpha = 1) => {
      const im = pzImgs[nom], inf = pzInfo[nom]; if (!im || !im.complete || !inf) return;
      const s = R / PZ_R / inf.ppu * k;
      g.globalAlpha = alpha; g.drawImage(im, cx - inf.ax * s, cy - inf.ay * s, im.width * s, im.height * s); g.globalAlpha = 1;
    };
    const pate = pzPate.id === pz.id ? Math.max(pz.pate, pzPate.v) : pz.pate;
    if (pate < 1) { img('pate_boule', 1.25 * (1 - pate), 1 - pate * .7); if (pate > .05) img('pate', .35 + .65 * pate, Math.min(1, pate * 2)); }
    else img('pate');
    if (pzPoste === 1 && pzSauce.id === pz.id && pzSauce.toile) g.drawImage(pzSauce.toile, cx - R, cy - R, R * 2, R * 2);
    else if (pz.sauce) img('sauce_' + pz.sauce, .4 + .6 * Math.sqrt(pz.couv), Math.min(1, .3 + pz.couv));
    if (pz.fromage > 0) img('fromage', .5 + .5 * pz.fromage, Math.min(1, pz.fromage * 1.2));
    for (const p of pz.g) {
      const im = pzImgs['g_' + p[0]], inf = pzInfo['g_' + p[0]]; if (!im || !im.complete || !inf) continue;
      const s = R / PZ_R / inf.ppu;
      g.save(); g.translate(cx + p[1] * R / PZ_R, cy + p[2] * R / PZ_R); g.rotate(p[3]);
      g.drawImage(im, -inf.ax * s, -inf.ay * s, im.width * s, im.height * s); g.restore();
    }
  }
  // au doigt : rouler la pâte (PÂTE) ou étaler la sauce (SAUCE)
  {
    const cv = $('#pz-plan'); let prec = null;
    const envoyerSauce = (force) => {
      if (!force && performance.now() - pzTEnvoi < 120) return;
      pzTEnvoi = performance.now(); envoyer({ t: 'sauce', s: pzSauce.s, c: +pzSauce.c.toFixed(3) });
    };
    const geste = (e) => {
      const pz = pzPizza(); if (!pz || !pzD || pzD.phase !== 'jeu') return;
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (pzPoste === 0 && prec) {
        if (pzPate.id !== pz.id) pzPate = { id: pz.id, v: pz.pate, acc: 0 };
        const d = Math.abs(y - prec.y) / r.height * .09;
        pzPate.v = Math.min(1, pzPate.v + d); pzPate.acc += d;
        if (pzPate.acc > .04 || pzPate.v >= 1) { envoyer({ t: 'rouler', d: +pzPate.acc.toFixed(3) }); pzPate.acc = 0; }
        if (pzPate.v >= 1 && !pzPate.fini) { pzPate.fini = true; vibre([30, 30, 60]); majPizza(pzD); }
        pzDessiner();
      } else if (pzPoste === 1) {
        // la sauce : on peint une toile ronde et on compte les cases couvertes
        if (pzSauce.id !== pz.id || !pzSauce.toile) {
          pzSauce = { id: pz.id, s: pzSauce.s, c: pz.sauce === pzSauce.s ? pz.couv : 0, cases: new Uint8Array(24 * 24), toile: document.createElement('canvas') };
          pzSauce.toile.width = pzSauce.toile.height = 256;
        }
        const R = Math.min(r.width, r.height) * .44, u = (x - r.width / 2) / R, v = (y - r.height / 2) / R;
        const t = pzSauce.toile.getContext('2d'), rs = .85;
        t.save(); t.beginPath(); t.arc(128, 128, 128 * rs, 0, Math.PI * 2); t.clip();
        t.fillStyle = pzSauce.s === 'tomate' ? '#c42a18' : '#f2ead6'; t.globalAlpha = .9;
        const pts = prec ? [[prec.u, prec.v], [u, v]] : [[u, v], [u, v]];
        t.lineWidth = 256 * .2; t.lineCap = 'round'; t.strokeStyle = t.fillStyle;
        t.beginPath(); t.moveTo(128 + pts[0][0] * 128, 128 + pts[0][1] * 128); t.lineTo(128 + pts[1][0] * 128, 128 + pts[1][1] * 128); t.stroke(); t.restore();
        // les cases du disque touchées par le pinceau
        let tot = 0, peint = 0;
        for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
          const cu = (i + .5) / 12 - 1, cvv = (j + .5) / 12 - 1; if (Math.hypot(cu, cvv) > rs) continue;
          tot++;
          if (!pzSauce.cases[i * 24 + j]) {
            const [ax, ay] = pts[0], [bx, by] = pts[1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
            const k = L2 ? Math.max(0, Math.min(1, ((cu - ax) * dx + (cvv - ay) * dy) / L2)) : 0;
            if (Math.hypot(cu - ax - k * dx, cvv - ay - k * dy) < .2) pzSauce.cases[i * 24 + j] = 1;
          }
          peint += pzSauce.cases[i * 24 + j];
        }
        const avant = pzSauce.c; pzSauce.c = Math.max(pzSauce.c, peint / tot);
        envoyerSauce(pzSauce.c >= .75 && avant < .75);
        if (pzSauce.c >= .75 && avant < .75) vibre([30, 30, 60]);
        pzDessiner();
        prec = { x, y, u, v }; return;
      }
      prec = { x, y };
    };
    cv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} prec = null; geste(e); });
    cv.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') geste(e); });
    const fin = () => { prec = null; if (pzPoste === 1 && pzSauce.id) envoyerSauce(true); if (pzPoste === 0 && pzPate.acc > 0) { envoyer({ t: 'rouler', d: +pzPate.acc.toFixed(3) }); pzPate.acc = 0; } };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    addEventListener('resize', () => { if (jeu === 'pizza') pzDessiner(); });
  }
  $('#pz-passer').onclick = () => {
    if (!pzD) return;
    vibre(30);
    if (pzPoste === 3) envoyer({ t: 'enfourner' }); else envoyer({ t: 'passer', p: pzPoste });
  };
  $('#pz-jeter').onclick = () => { if (pzPizza() && confirm('Jeter cette pizza ?')) envoyer({ t: 'jeter', p: pzPoste }); };
  $('#pz-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pz-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= CRÊPES EN L'AIR =================
  // Coup de poignet (gyroscope) ou glissé du doigt vers le haut pour faire sauter ; RATTRAPER quand elle retombe.
  let crD = null, crMode = 'geste', crMsgT = 0, crEnvoye = false;
  const crPeutLancer = () => crD && crD.phase === 'jeu' && crD.etape === 'lancer' && crD.crepe === 'poele' && !crD.res && !crEnvoye;
  function majCrepes(d) {
    crD = d;
    const m = $('#cr-m'), enJeu = d.phase === 'jeu';
    if (d.crepe !== 'poele' || d.etape !== 'lancer') crEnvoye = false;
    $('#cr-go').style.display = enJeu ? 'none' : '';
    $('#cr-menu').style.display = enJeu ? 'none' : '';
    $('#cr-mode').style.display = enJeu && d.etape !== 'lancer' ? 'none' : '';
    $('#cr-pts').textContent = d.phase === 'salle' ? '' : `${d.pts} pts`;
    $('#cr-titre').textContent = d.phase === 'salle' ? "CRÊPES EN L'AIR" : d.phase === 'fin' ? 'FIN !' : `MANCHE ${d.manche}/${d.manches} · ${d.nomZone}`;
    const vol = d.crepe === 'vol' || d.crepe === 'part';
    m.classList.toggle('vol', vol);
    $('#cr-attrape').disabled = !vol;
    $('#cr-fleche').style.display = crPeutLancer() ? '' : 'none';
    if (performance.now() > crMsgT) {
      const x = $('#cr-texte');
      if (d.phase === 'salle') x.textContent = "Tenez le téléphone comme le manche d'une poêle. Lancez la partie quand tout le monde est là.";
      else if (d.phase === 'fin') x.textContent = 'La crêperie ferme !';
      else if (d.res) x.textContent = d.res.pts ? `${d.res.txt} +${d.res.pts}` : d.res.txt;
      else if (d.etape === 'annonce') x.textContent = 'Regardez la zone dorée sur la télé…';
      else if (d.etape === 'lancer' && d.crepe === 'poele') x.textContent = crMode === 'geste' ? `Coup de poignet vers le haut ! (${d.reste} s)` : `Glissez vers le haut, plus ou moins fort (${d.reste} s)`;
      else if (vol) x.textContent = 'Regardez la télé et RATTRAPEZ quand elle retombe !';
      else x.textContent = '';
    }
  }
  function retourCrepes(d) {
    const x = $('#cr-texte'); const msg = (t) => { x.textContent = t; crMsgT = performance.now() + 1800; };
    if (d.ev === 'vol') vibre(25);
    else if (d.ev === 'pose') { vibre(d.parfait ? [40, 40, 90] : 50); msg(d.parfait && d.zone ? `PARFAIT ! +${d.pts}` : `Rattrapée ! +${d.pts}`); }
    else if (d.ev === 'rate') { vibre([150, 60, 150]); msg('Ratée… par terre !'); }
    else if (d.ev === 'colle') { vibre([200, 80, 200]); msg('Trop fort : collée au plafond !'); }
  }
  function sauter(f) {
    if (!crPeutLancer()) return;
    crEnvoye = true; vibre(40);
    envoyer({ t: 'saute', f: +Math.max(0, Math.min(1, f)).toFixed(3) });
    $('#cr-jauge i').style.height = Math.round(f * 100) + '%';
    setTimeout(() => { $('#cr-jauge i').style.height = '0'; }, 900);
  }
  function choisirCrMode(m) {
    crMode = m;
    $('#cr-mGeste').classList.toggle('on', m === 'geste'); $('#cr-mDoigt').classList.toggle('on', m === 'doigt');
    if (crD) majCrepes(crD);
  }
  $('#cr-mDoigt').onclick = () => choisirCrMode('doigt');
  $('#cr-mGeste').onclick = async () => {
    try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
    choisirCrMode('geste');
  };
  // le coup de poignet : on mesure la vitesse de rotation (et l'accélération) sur un court instant, la force vient du pic
  {
    let debut = 0, pic = 0;
    addEventListener('devicemotion', (e) => {
      if (jeu !== 'crepes' || crMode !== 'geste' || !crPeutLancer()) { debut = 0; return; }
      const r = e.rotationRate || {}, a = e.acceleration || {};
      const rot = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0), acc = Math.hypot(a.x || 0, a.y || 0, a.z || 0);
      const m = Math.max(rot, acc * 28);
      if (!debut && m > 240) { debut = performance.now(); pic = m; }
      if (debut) {
        pic = Math.max(pic, m);
        $('#cr-jauge i').style.height = Math.round(Math.min(1, (pic - 200) / 950) * 100) + '%';
        if (performance.now() - debut > 220) { debut = 0; sauter((pic - 200) / 950); }
      }
    });
  }
  // au doigt : glisser vers le haut, la force vient de la vitesse et de la longueur du geste
  {
    const z = $('#cr-zone'); let dep = null;
    z.addEventListener('pointerdown', (e) => { if (!crPeutLancer()) return; e.preventDefault(); dep = { y: e.clientY, t: performance.now() }; try { z.setPointerCapture(e.pointerId); } catch {} });
    z.addEventListener('pointermove', (e) => {
      if (!dep) return;
      const dy = dep.y - e.clientY, r = z.getBoundingClientRect();
      $('#cr-jauge i').style.height = Math.round(Math.max(0, Math.min(1, dy / r.height)) * 100) + '%';
    });
    const fin = (e) => {
      if (!dep) return;
      const dy = dep.y - e.clientY, dt = Math.max(40, performance.now() - dep.t), r = z.getBoundingClientRect(); dep = null;
      if (e.type !== 'pointerup' || dy < 30) { $('#cr-jauge i').style.height = '0'; return; }
      sauter(dy / r.height * .55 + Math.min(1, (dy / dt) / 3) * .55 - .05);
    };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  $('#cr-attrape').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!crD || !['vol', 'part'].includes(crD.crepe)) return;
    envoyer({ t: 'attrape' }); vibre(30);
    $('#cr-attrape').disabled = true;
  });
  $('#cr-go').onclick = () => envoyer({ t: 'lancer' });
  $('#cr-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= PEINTURE EN FOLIE =================
  // Joystick pour pousser son rouleau, FONCER pour un coup d'accélérateur ; la tache montre sa part de la bâche.
  let ptJoy = { x: 0, y: 0 }, ptEnvoi = 0, ptDernier = '', ptT = 0, ptMsgT = 0, ptCd = 0, ptCdFin = 0;
  function majPeinture(d) {
    const m = $('#pt-m'), enJeu = d.phase === 'jeu';
    $('#pt-go').style.display = enJeu ? 'none' : '';
    $('#pt-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape !== 'jeu');
    const r = d.reste || 0;
    $('#pt-titre').textContent = d.etape === 'pret' ? 'À VOS ROULEAUX !' : enJeu ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : 'PEINTURE EN FOLIE';
    m.classList.toggle('vite', enJeu && r <= 10);
    const t = $('#pt-tache'); t.style.setProperty('--c', d.couleur || '#f03a30');
    t.textContent = d.phase === 'salle' ? '' : `${d.part || 0}%`;
    $('#pt-pts').textContent = d.phase === 'salle' || !d.rang ? '' : `${d.rang}${d.rang === 1 ? 'er' : 'e'}`;
    const cl = d.classement || [];
    $('#pt-rang').textContent = d.phase === 'salle' ? 'Votre couleur' : d.rang === 1 && cl.length > 1 ? 'Vous menez !' : d.rang > 1 ? `${cl[0].nom} mène avec ${cl[0].part} %` : '';
    if (performance.now() > ptMsgT) {
      const x = $('#pt-texte');
      if (d.phase === 'salle') x.textContent = 'Le joystick pour pousser votre rouleau, FONCER pour accélérer. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Pinceaux en bas !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre rouleau (votre couleur).';
      else x.textContent = 'Couvrez la bâche de votre couleur ! Les pots donnent des bonus.';
    }
  }
  function retourPeinture(d) {
    const x = $('#pt-texte'); const msg = (t) => { x.textContent = t; ptMsgT = performance.now() + 1600; };
    if (d.ev === 'bonus') { vibre([30, 30, 60]); msg(d.sorte === 'large' ? 'Rouleau géant !' : d.sorte === 'turbo' ? 'Turbo !' : 'SPLASH ! Tout autour de vous est à vous.'); }
    else if (d.ev === 'choc') { vibre([120, 60, 120]); msg('Aïe ! Vous êtes éclaboussé…'); }
    else if (d.ev === 'touche') { vibre([30, 30, 30]); msg('SPLATCH ! Bien visé.'); }
    else if (d.ev === 'fonce') { ptCd = d.cd || 2; ptCdFin = performance.now() + ptCd * 1000; rechargePeinture(); }
  }
  function rechargePeinture() {
    const k = Math.max(0, (ptCdFin - performance.now()) / (ptCd * 1000));
    $('#pt-fonce i').style.transform = `scaleY(${k})`;
    if (k > 0) requestAnimationFrame(rechargePeinture);
  }
  function envoyerPt(force) {
    const t = performance.now(), cle = ptJoy.x.toFixed(2) + ',' + ptJoy.y.toFixed(2);
    if (cle === ptDernier) return;
    if (!force && t - ptEnvoi < 50) { clearTimeout(ptT); ptT = setTimeout(() => envoyerPt(true), 55); return; }
    ptEnvoi = t; ptDernier = cle;
    envoyer({ t: 'joy', x: +ptJoy.x.toFixed(2), y: +ptJoy.y.toFixed(2) });
  }
  {
    const joy = $('#pt-joy'), bt = $('#pt-bouton'); let jid = null;
    const suivre = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * .36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      bt.style.transform = `translate(${dx}px,${dy}px)`;
      ptJoy = { x: dx / R, y: -dy / R }; envoyerPt();
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch {} suivre(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) suivre(e); });
    const fin = (e) => { if (e.pointerId !== jid) return; jid = null; bt.style.transform = ''; ptJoy = { x: 0, y: 0 }; envoyerPt(true); };
    joy.addEventListener('pointerup', fin); joy.addEventListener('pointercancel', fin);
  }
  $('#pt-fonce').addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t: 'fonce' }); vibre(30);
    const b = $('#pt-fonce'); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 120);
  });
  $('#pt-go').onclick = () => envoyer({ t: 'lancer' });
  $('#pt-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= GARÇONS DE CAFÉ =================
  // Le plateau vu de dessus (les verres glissent en direct) ; on marche en penchant le téléphone
  // ou avec le doigt (un joystick qui naît là où l'on pose le doigt).
  const GC_BOISSONS = ['cafe', 'chocolat', 'menthe', 'grenadine', 'orange', 'citron'];
  const GC_NOMS = { cafe: 'Café', chocolat: 'Chocolat chaud', menthe: "Menthe à l'eau", grenadine: 'Grenadine', orange: "Jus d'orange", citron: 'Citronnade' };
  const GC_TEINTE = { cafe: '#5a3018', chocolat: '#6a3a1c', menthe: '#2fcf6a', grenadine: '#e8243a', orange: '#ff9a1a', citron: '#f4ea9a' };
  let gcMode = null, gcZero = null, gcJoy = { x: 0, y: 0 }, gcEnv = '', gcTEnv = 0, gcT = 0, gcMsgT = 0, gcCle = '', gcD = null;
  let gcVerres = [], gcVus = [], gcDoigt = null, gcRaf = 0, gcOrient = false;
  function majCafe(d) {
    gcD = d;
    const m = $('#gc-m'), enJeu = d.phase === 'jeu';
    $('#gc-go').style.display = enJeu ? 'none' : '';
    $('#gc-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape !== 'jeu');
    m.style.setProperty('--c', d.couleur || '#e8433a');
    $('#gc-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} €`;
    const r = d.reste || 0;
    $('#gc-titre').textContent = d.etape === 'pret' ? 'EN SERVICE !' : enJeu ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : 'GARÇONS DE CAFÉ';
    m.classList.toggle('vite', enJeu && r <= 10);
    const c = $('#gc-cmd');
    if (enJeu && d.table) {
      c.innerHTML = `<b>TABLE ${d.table}</b><span>${(d.commande || []).map((s) => GC_NOMS[s] || s).join(' · ')}</span>`;
      c.classList.add('pleine');
    } else { c.innerHTML = enJeu ? '<b>AU COMPTOIR</b><span>Arrêtez-vous devant le comptoir pour prendre une commande.</span>' : '<b>VOTRE PLATEAU</b><span>Les verres glissent si vous allez trop vite.</span>'; c.classList.remove('pleine'); }
    if (performance.now() > gcMsgT) {
      const x = $('#gc-texte');
      if (d.phase === 'salle') x.textContent = 'Penchez le téléphone pour marcher (ou utilisez le doigt). Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin du service ! Regardez la télé.';
      else if (d.etape === 'pret') x.textContent = 'Tenez le téléphone devant vous, bien à plat : c\u2019est votre plateau.';
      else x.textContent = d.table ? 'Doucement dans les virages !' : 'Direction le comptoir !';
    }
    const cle = d.phase + d.etape;
    if (cle !== gcCle) { gcCle = cle; if (d.etape === 'pret') gcZero = null; if (d.phase !== 'jeu') gcVerres = []; }
    if (gcMode === null) gcModeChoisir(typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission !== 'function' && /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'penche' : 'doigt');
    if (!gcRaf) gcRaf = requestAnimationFrame(gcDessin);
  }
  function gcPlateau(d) {
    gcVerres = (d.v || []).map(([u, v, k]) => ({ u, v, s: GC_BOISSONS[k] || 'cafe' }));
    if (gcVus.length !== gcVerres.length) gcVus = gcVerres.map((q) => ({ ...q }));
  }
  function retourCafe(d) {
    const x = $('#gc-texte'); const msg = (t, ms = 1800) => { x.textContent = t; gcMsgT = performance.now() + ms; };
    const aie = () => { const m = $('#gc-m'); m.classList.remove('aie'); void m.offsetWidth; m.classList.add('aie'); };
    if (d.ev === 'charge') { vibre([30, 40, 30]); msg(`Commande pour la table ${d.table} !`); }
    else if (d.ev === 'servi') { vibre([40, 30, 40, 30, 120]); msg(d.complet ? `Parfait ! +${d.gain} € de pourboire` : `Servi : +${d.gain} €`); }
    else if (d.ev === 'tombe') { vibre([160, 50, 80]); msg('CRAC ! Un verre de moins…'); aie(); }
    else if (d.ev === 'rate') { vibre([300]); msg('Plateau vide… retour au comptoir.', 2400); }
    else if (d.ev === 'chien') { vibre([100, 40, 100]); msg('Ouaf ! Le chien vous a bousculé.'); aie(); }
    else if (d.ev === 'pigeon') { vibre([40, 20, 40, 20, 40]); msg('Frrrt ! Les pigeons s\u2019envolent sous votre nez.'); }
  }
  function gcEnvoyer(force) {
    const cle = gcJoy.x.toFixed(2) + ',' + gcJoy.y.toFixed(2), t = performance.now();
    if (cle === gcEnv) return;
    if (!force && t - gcTEnv < 50) { clearTimeout(gcT); gcT = setTimeout(() => gcEnvoyer(true), 55); return; }
    gcEnv = cle; gcTEnv = t; envoyer({ t: 'joy', x: +gcJoy.x.toFixed(2), y: +gcJoy.y.toFixed(2) });
  }
  function gcModeChoisir(m) {
    gcMode = m; gcZero = null; gcDoigt = null;
    $('#gc-mpenche').classList.toggle('on', m === 'penche'); $('#gc-mdoigt').classList.toggle('on', m !== 'penche');
    gcJoy = { x: 0, y: 0 }; gcEnvoyer(true);
    if (m === 'penche') { gcOrient = false; setTimeout(() => { if (gcMode === 'penche' && !gcOrient) { gcModeChoisir('doigt'); const x = $('#gc-texte'); x.textContent = 'Capteur de mouvement indisponible : utilisez le doigt.'; gcMsgT = performance.now() + 2500; } }, 1500); }
  }
  // pencher : beta (avant / arrière) et gamma (gauche / droite), par rapport à la position de départ
  addEventListener('deviceorientation', (e) => {
    if (jeu !== 'cafe' || gcMode !== 'penche' || e.beta == null) return;
    gcOrient = true;
    if (!gcZero) gcZero = { b: e.beta, g: e.gamma };
    const morte = 3, plein = 20;
    const f = (a) => Math.sign(a) * Math.max(0, Math.min(1, (Math.abs(a) - morte) / (plein - morte)));
    gcJoy = { x: f(e.gamma - gcZero.g), y: f(gcZero.b - e.beta) };
    gcEnvoyer();
  });
  $('#gc-mpenche').onclick = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    gcModeChoisir('penche'); vibre(20);
    const x = $('#gc-texte'); x.textContent = 'Penchez le téléphone vers l\u2019avant pour avancer. Touchez encore ce bouton pour recentrer.'; gcMsgT = performance.now() + 3500;
  };
  $('#gc-mdoigt').onclick = () => { gcModeChoisir('doigt'); vibre(20); const x = $('#gc-texte'); x.textContent = 'Posez le doigt sur le plateau et glissez dans la direction voulue.'; gcMsgT = performance.now() + 2500; };
  {
    const z = $('#gc-zone');
    const suivre = (e) => {
      const r = z.getBoundingClientRect(), R = Math.min(r.width, r.height) * .22;
      let dx = e.clientX - gcDoigt.x0, dy = e.clientY - gcDoigt.y0; const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      gcDoigt.x = gcDoigt.x0 + dx; gcDoigt.y = gcDoigt.y0 + dy;
      gcJoy = { x: dx / R, y: -dy / R }; gcEnvoyer();
    };
    z.addEventListener('pointerdown', (e) => {
      e.preventDefault(); if (gcMode !== 'doigt') gcModeChoisir('doigt');
      gcDoigt = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY }; try { z.setPointerCapture(e.pointerId); } catch {} suivre(e);
    });
    z.addEventListener('pointermove', (e) => { if (gcDoigt && e.pointerId === gcDoigt.id) suivre(e); });
    const fin = (e) => { if (!gcDoigt || e.pointerId !== gcDoigt.id) return; gcDoigt = null; gcJoy = { x: 0, y: 0 }; gcEnvoyer(true); };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  // le dessin du plateau : inox, rebord, zone rouge près du bord, les verres vus de dessus
  function gcDessin() {
    gcRaf = 0;
    if (jeu !== 'cafe') return;
    gcRaf = requestAnimationFrame(gcDessin);
    const cv = $('#gc-plateau'), z = $('#gc-zone'), r0 = z.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (!r0.width) return;
    if (cv.width !== Math.round(r0.width * dpr) || cv.height !== Math.round(r0.height * dpr)) { cv.width = Math.round(r0.width * dpr); cv.height = Math.round(r0.height * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = r0.width, H = r0.height, cx = W / 2, cy = H / 2, Rp = Math.min(W, H) * .44, k = Rp / .3;
    g.clearRect(0, 0, W, H);
    // les verres glissent en douceur vers leur position reçue
    for (let i = 0; i < gcVerres.length; i++) { const a = gcVus[i] || (gcVus[i] = { ...gcVerres[i] }), b = gcVerres[i]; a.u += (b.u - a.u) * .35; a.v += (b.v - a.v) * .35; a.s = b.s; }
    gcVus.length = gcVerres.length;
    g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(cx + 4, cy + 8, Rp * 1.02, 0, Math.PI * 2); g.fill();
    let gr = g.createRadialGradient(cx - Rp * .3, cy - Rp * .35, Rp * .1, cx, cy, Rp);
    gr.addColorStop(0, '#fbfdff'); gr.addColorStop(.55, '#d4dae2'); gr.addColorStop(1, '#a8b0ba');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, Rp, 0, Math.PI * 2); g.fill();
    gr = g.createRadialGradient(cx, cy, Rp * .62, cx, cy, Rp * .94);
    gr.addColorStop(0, 'rgba(232,40,40,0)'); gr.addColorStop(1, 'rgba(232,40,40,.45)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, Rp * .94, 0, Math.PI * 2); g.fill();
    g.lineWidth = Rp * .06; g.strokeStyle = '#8a929c'; g.beginPath(); g.arc(cx, cy, Rp * .97, 0, Math.PI * 2); g.stroke();
    g.lineWidth = Rp * .02; g.strokeStyle = '#ffffffaa'; g.beginPath(); g.arc(cx, cy, Rp * .99, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
    for (const q of gcVus) {
      const x = cx + q.u * k, y = cy - q.v * k, rv = .05 * k;
      if (q.s === 'cafe') {
        g.fillStyle = '#f8f6f0'; g.beginPath(); g.arc(x, y, rv * 1.6, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#d8d2c6'; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = '#ffffff'; g.beginPath(); g.arc(x, y, rv * .95, 0, Math.PI * 2); g.fill(); g.stroke();
        g.fillStyle = '#a8743a'; g.beginPath(); g.arc(x, y, rv * .75, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffffff'; g.fillRect(x + rv * .9, y - rv * .15, rv * .5, rv * .3);
      } else if (q.s === 'chocolat') {
        g.fillStyle = '#f2c23a'; g.beginPath(); g.arc(x, y, rv * 1.1, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fbf6ee'; g.beginPath(); g.arc(x, y, rv * .85, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#efe6d8'; g.beginPath(); g.arc(x + rv * .1, y + rv * .1, rv * .45, 0, Math.PI * 2); g.fill();
      } else {
        g.fillStyle = 'rgba(230,244,255,.9)'; g.beginPath(); g.arc(x, y, rv, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#9ab0c4'; g.lineWidth = 2; g.stroke();
        g.fillStyle = GC_TEINTE[q.s] || '#ccc'; g.beginPath(); g.arc(x, y, rv * .8, 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(x - rv * .3, y - rv * .3, rv * .25, 0, Math.PI * 2); g.fill();
      }
    }
    if (!gcVus.length) {
      g.fillStyle = '#6a7480'; g.font = `800 ${Math.round(Rp * .11)}px Nunito, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(gcD && gcD.phase === 'jeu' ? 'Plateau vide' : 'Votre plateau', cx, cy);
    }
    // le joystick du doigt, ou le niveau à bulle quand on penche
    if (gcMode === 'doigt' && gcDoigt) {
      const a = gcDoigt.x0 - r0.left, b = gcDoigt.y0 - r0.top, R = Math.min(W, H) * .22;
      g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.beginPath(); g.arc(a, b, R, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.arc(gcDoigt.x - r0.left, gcDoigt.y - r0.top, R * .35, 0, Math.PI * 2); g.fill();
    } else if (gcMode === 'penche') {
      const bx = cx + gcJoy.x * Rp * .8, by = cy - gcJoy.y * Rp * .8;
      g.strokeStyle = 'rgba(30,40,60,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, Rp * .12, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,210,26,.85)'; g.beginPath(); g.arc(bx, by, Rp * .07, 0, Math.PI * 2); g.fill();
    }
  }
  $('#gc-go').onclick = () => envoyer({ t: 'lancer' });
  $('#gc-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= CAISSES À SAVON =================
  // Le téléphone est un volant : on le tourne comme un volant (ou on glisse le doigt sur le volant), FREIN pour ralentir.
  let csMode = null, csZero = null, csS = 0, csEnv = 0, csTEnv = 0, csFrein = false, csMsgT = 0, csPointeur = null, csCle = '';
  function majCaisses(d) {
    const m = $('#cs-m'), enJeu = d.phase === 'jeu';
    $('#cs-go').style.display = enJeu ? 'none' : '';
    $('#cs-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape !== 'course' || d.fini);
    $('#cs-volant').style.setProperty('--c', d.couleur || '#e8433a');
    $('#cs-rang').textContent = d.phase === 'salle' || !d.rang ? '' : `${d.rang}${d.rang === 1 ? 'er' : 'e'}`;
    $('#cs-titre').textContent = d.phase === 'salle' ? 'CAISSES À SAVON' : d.etape === 'pret' ? (d.compte ? String(d.compte) : 'PARTEZ !') : d.fini ? `${String(d.temps).replace('.', ',')} s` : enJeu ? `${d.reste} m` : 'CAISSES À SAVON';
    if (performance.now() > csMsgT) {
      const x = $('#cs-texte');
      if (d.phase === 'salle') x.textContent = 'Tournez le téléphone comme un volant et freinez dans les virages. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Tout le monde en bas ! Regardez la télé.';
      else if (d.etape === 'pret') x.textContent = 'Tenez le téléphone droit devant vous, comme un volant.';
      else if (d.fini) x.textContent = d.rang === 1 ? 'Vous avez gagné la descente !' : `Arrivé ${d.rang}e !`;
      else x.textContent = 'Freinez avant les virages : trop vite, la caisse ne tourne plus !';
    }
    if (!enJeu) { csFrein = false; $('#cs-frein').classList.remove('appui'); }
    const cle = d.phase + d.etape;
    if (cle !== csCle) { csCle = cle; if (d.etape === 'pret') csZero = null; }
    if (csMode === null) modeCaisses(typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission !== 'function' && 'ondevicemotion' in window && /Android|iPhone|iPad/i.test(navigator.userAgent) ? 'penche' : 'doigt');
  }
  function retourCaisses(d) {
    const x = $('#cs-texte'); const msg = (t) => { x.textContent = t; csMsgT = performance.now() + 1800; };
    const aie = () => { const m = $('#cs-m'); m.classList.remove('aie'); void m.offsetWidth; m.classList.add('aie'); };
    if (d.ev === 'paille') { vibre([90, 40, 90]); msg('Dans la paille ! Freinez avant le virage.'); aie(); }
    else if (d.ev === 'botte') { vibre([200, 60, 200]); msg('BOUM ! En plein dans la botte de foin…'); aie(); }
    else if (d.ev === 'poule') { vibre([40, 30, 40]); msg('Cot cot ! Attention aux poules.'); }
    else if (d.ev === 'arrivee') { vibre([60, 40, 60, 40, 200]); msg(d.rang === 1 ? 'Premier en bas ! Bravo !' : `Arrivé ${d.rang}e !`); }
  }
  function csAfficher() { $('#cs-volant').style.transform = `rotate(${csS * 100}deg)`; }
  function csEnvoyer(force) {
    const t = performance.now();
    if (!force && (Math.abs(csS - csEnv) < .03 || t - csTEnv < 50)) return;
    csEnv = csS; csTEnv = t; envoyer({ t: 'vol', s: +csS.toFixed(2) });
  }
  function modeCaisses(m) {
    csMode = m; csZero = null;
    $('#cs-mpenche').classList.toggle('on', m === 'penche'); $('#cs-mdoigt').classList.toggle('on', m !== 'penche');
    csS = 0; csAfficher(); csEnvoyer(true);
  }
  // l'angle du téléphone dans le plan de l'écran, d'après la gravité (marche que le téléphone soit droit ou penché)
  addEventListener('devicemotion', (e) => {
    if (jeu !== 'caisses' || csMode !== 'penche') return;
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    if (Math.hypot(a.x, a.y) < 3.5) return;           // téléphone à plat : on garde le dernier angle
    const ang = Math.atan2(a.x, a.y);
    if (csZero === null) csZero = ang;
    let dA = ang - csZero; if (dA > Math.PI) dA -= 2 * Math.PI; if (dA < -Math.PI) dA += 2 * Math.PI;
    let v = -dA / (38 * Math.PI / 180);
    if (Math.abs(v) < .05) v = 0;
    csS = Math.max(-1, Math.min(1, v)); csAfficher(); csEnvoyer();
  });
  $('#cs-mpenche').onclick = async () => {
    try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
    modeCaisses('penche'); vibre(20);
    const x = $('#cs-texte'); x.textContent = 'Tenez le téléphone droit et tournez-le comme un volant. Touchez encore ce bouton pour recentrer.'; csMsgT = performance.now() + 3500;
  };
  $('#cs-mdoigt').onclick = () => { modeCaisses('doigt'); vibre(20); const x = $('#cs-texte'); x.textContent = 'Glissez le doigt à gauche ou à droite sur le volant.'; csMsgT = performance.now() + 2500; };
  {
    const z = $('#cs-zone');
    const suivre = (e) => { const r = z.getBoundingClientRect(); csS = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - .5) / .36)); csAfficher(); csEnvoyer(); };
    z.addEventListener('pointerdown', (e) => { e.preventDefault(); if (csMode !== 'doigt') modeCaisses('doigt'); csPointeur = e.pointerId; try { z.setPointerCapture(csPointeur); } catch {} suivre(e); });
    z.addEventListener('pointermove', (e) => { if (e.pointerId === csPointeur) suivre(e); });
    const fin = (e) => { if (e.pointerId !== csPointeur) return; csPointeur = null; csS = 0; csAfficher(); csEnvoyer(true); };
    z.addEventListener('pointerup', fin); z.addEventListener('pointercancel', fin);
  }
  {
    const b = $('#cs-frein');
    const freiner = (v) => { if (csFrein === v) return; csFrein = v; b.classList.toggle('appui', v); envoyer({ t: 'frein', on: v }); if (v) vibre(15); };
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch {} freiner(true); });
    b.addEventListener('pointerup', () => freiner(false)); b.addEventListener('pointercancel', () => freiner(false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  $('#cs-go').onclick = () => envoyer({ t: 'lancer' });
  $('#cs-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= SOLDES MONSTRES =================
  // Joystick pour pousser son chariot, FONCER pour un coup d'accélérateur ; la liste de courses en haut.
  const SO_NOMS = { baguette: 'Baguette', lait: 'Lait', fromage: 'Fromage', papier: 'Papier toilette', ananas: 'Ananas', cereales: 'Céréales', pizza: 'Pizza', jus: "Jus d'orange" };
  let soJoy = { x: 0, y: 0 }, soEnvoi = 0, soDernier = '', soT = 0, soMsgT = 0, soCd = 0, soCdFin = 0, soCle = '';
  function majSoldes(d) {
    const m = $('#so-m'), enJeu = d.phase === 'jeu';
    $('#so-pts').textContent = d.phase === 'salle' ? '' : `${d.pts || 0} pts`;
    $('#so-go').style.display = enJeu ? 'none' : '';
    $('#so-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || d.etape !== 'jeu');
    const r = d.reste || 0;
    $('#so-titre').textContent = d.etape === 'pret' ? 'À VOS CHARIOTS !' : enJeu ? `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}` : 'SOLDES MONSTRES';
    m.classList.toggle('vite', enJeu && r <= 10);
    const cle = JSON.stringify(d.liste || []);
    if (cle !== soCle) {
      soCle = cle;
      $('#so-liste').innerHTML = (d.liste || []).map((l) => `<div class="${l.ok ? 'ok' : ''}"><img alt="" src="soldes/${l.id}.webp?v=1"><span>${SO_NOMS[l.id] || l.id}</span></div>`).join('');
    }
    if (performance.now() > soMsgT) {
      const x = $('#so-texte');
      if (d.phase === 'salle') x.textContent = 'Le joystick pour pousser votre chariot, FONCER pour accélérer. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Le magasin ferme !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre chariot (votre couleur).';
      else x.textContent = 'Attrapez les produits de votre liste (3 pts). Le paquet doré vaut 5 pts !';
    }
  }
  function retourSoldes(d) {
    const x = $('#so-texte'); const msg = (t) => { x.textContent = t; soMsgT = performance.now() + 1600; };
    if (d.ev === 'prend') { vibre(d.dore ? [30, 30, 30, 30, 90] : d.liste ? [25, 30, 60] : 25); if (d.dore) msg('SUPER PROMO : +5 !'); }
    else if (d.ev === 'complet') { vibre([40, 40, 40, 40, 200]); msg('Liste complète : +5 ! Voici une nouvelle liste.'); }
    else if (d.ev === 'choc') { vibre([120, 60, 120]); msg('Aïe ! Un produit est tombé de votre chariot.'); }
    else if (d.ev === 'fonce') { soCd = d.cd || 2; soCdFin = performance.now() + soCd * 1000; rechargeSoldes(); }
  }
  function rechargeSoldes() {
    const k = Math.max(0, (soCdFin - performance.now()) / (soCd * 1000));
    $('#so-fonce i').style.transform = `scaleY(${k})`;
    if (k > 0) requestAnimationFrame(rechargeSoldes);
  }
  function envoyerSo(force) {
    const t = performance.now(), cle = soJoy.x.toFixed(2) + ',' + soJoy.y.toFixed(2);
    if (cle === soDernier) return;
    if (!force && t - soEnvoi < 50) { clearTimeout(soT); soT = setTimeout(() => envoyerSo(true), 55); return; }
    soEnvoi = t; soDernier = cle;
    envoyer({ t: 'joy', x: +soJoy.x.toFixed(2), y: +soJoy.y.toFixed(2) });
  }
  {
    const joy = $('#so-joy'), bt = $('#so-bouton'); let jid = null;
    const suivre = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * .36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      bt.style.transform = `translate(${dx}px,${dy}px)`;
      soJoy = { x: dx / R, y: -dy / R }; envoyerSo();
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch {} suivre(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) suivre(e); });
    const fin = (e) => { if (e.pointerId !== jid) return; jid = null; bt.style.transform = ''; soJoy = { x: 0, y: 0 }; envoyerSo(true); };
    joy.addEventListener('pointerup', fin); joy.addEventListener('pointercancel', fin);
  }
  $('#so-fonce').addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t: 'fonce' }); vibre(30);
    const b = $('#so-fonce'); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 120);
  });
  $('#so-go').onclick = () => envoyer({ t: 'lancer' });
  $('#so-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= SUMO BANQUISE =================
  // Joystick (ou téléphone penché) pour glisser sur la glace, BOUM pour charger.
  let sbD = null, sbJoy = { x: 0, y: 0 }, sbEnvoi = 0, sbDernier = '', sbT = 0, sbMsgT = 0, sbPenche = false, sbZero = null, sbCd = 0, sbCdFin = 0;
  function majSumo(d) {
    sbD = d;
    const m = $('#sb-m');
    $('#sb-manches').textContent = d.phase === 'salle' ? '' : `${d.manches || 0}/${d.but} ★`;
    const enJeu = d.phase === 'jeu';
    $('#sb-go').style.display = enJeu ? 'none' : '';
    $('#sb-menu').style.display = enJeu ? 'none' : '';
    m.classList.toggle('off', !enJeu || ['eau', 'regarde', 'manche'].includes(d.etape));
    $('#sb-titre').textContent = d.etape === 'pret' ? 'PRÊTS ?' : d.etape === 'combat' ? 'POUSSEZ !' : d.etape === 'eau' ? 'PLOUF !' : 'SUMO BANQUISE';
    $('#sb-glace').style.transform = `scale(${[1, .88, .76, .64, .52, .42][d.glace || 0] || 1})`;
    if (performance.now() > sbMsgT) {
      const x = $('#sb-texte');
      if (d.phase === 'salle') x.textContent = 'Le joystick pour glisser, BOUM pour charger. Lancez la partie quand tout le monde est là.';
      else if (d.phase === 'fin') x.textContent = 'Fin de la partie !';
      else if (d.etape === 'pret') x.textContent = 'Regardez la télé : trouvez votre lutteur (votre couleur).';
      else if (d.etape === 'combat') x.textContent = 'Glissez vers un adversaire et appuyez sur BOUM pour le pousser à l\'eau !';
      else if (d.etape === 'eau') x.textContent = 'Vous êtes tombé à l\'eau ! Regardez la fin de la manche.';
      else if (d.etape === 'manche') x.textContent = d.gagnant ? `${d.gagnant} gagne la manche !` : 'Tout le monde à l\'eau !';
      else if (d.etape === 'regarde') x.textContent = 'Vous regardez cette partie.';
    }
  }
  function retourSumo(d) {
    const x = $('#sb-texte'); const msg = (t) => { x.textContent = t; sbMsgT = performance.now() + 1600; };
    if (d.ev === 'plouf') { vibre([200, 80, 400]); msg('Plouf ! Vous êtes à l\'eau.'); }
    else if (d.ev === 'choc') vibre(60);
    else if (d.ev === 'charge') { sbCd = d.cd || 1.5; sbCdFin = performance.now() + sbCd * 1000; recharge(); }
    else if (d.ev === 'elimine') { vibre([30, 30, 90]); msg(`Bien joué : ${d.nom || 'un adversaire'} est à l'eau !`); }
    else if (d.ev === 'bord') { vibre([30, 30, 30, 30, 30]); msg('La glace fond sous vos pieds : revenez au centre !'); }
    else if (d.ev === 'gagne') { vibre([40, 40, 160]); msg('Manche gagnée !'); }
  }
  // la recharge de BOUM : le bouton se remplit
  function recharge() {
    const i = $('#sb-boum i'), k = Math.max(0, (sbCdFin - performance.now()) / (sbCd * 1000));
    i.style.transform = `scaleY(${k})`;
    if (k > 0) requestAnimationFrame(recharge);
  }
  function envoyerSb(force) {
    const t = performance.now(), cle = sbJoy.x.toFixed(2) + ',' + sbJoy.y.toFixed(2);
    if (cle === sbDernier) return;
    if (!force && t - sbEnvoi < 50) { clearTimeout(sbT); sbT = setTimeout(() => envoyerSb(true), 55); return; }
    sbEnvoi = t; sbDernier = cle;
    envoyer({ t: 'joy', x: +sbJoy.x.toFixed(2), y: +sbJoy.y.toFixed(2) });
  }
  {
    const joy = $('#sb-joy'), bt = $('#sb-bouton'); let jid = null;
    const suivre = (e) => {
      const r = joy.getBoundingClientRect(), R = r.width * .36;
      let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      const m = Math.hypot(dx, dy); if (m > R) { dx *= R / m; dy *= R / m; }
      bt.style.transform = `translate(${dx}px,${dy}px)`;
      sbJoy = { x: dx / R, y: -dy / R }; envoyerSb();
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; try { joy.setPointerCapture(jid); } catch {} suivre(e); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) suivre(e); });
    const fin = (e) => { if (e.pointerId !== jid) return; jid = null; bt.style.transform = ''; sbJoy = { x: 0, y: 0 }; envoyerSb(true); };
    joy.addEventListener('pointerup', fin); joy.addEventListener('pointercancel', fin);
  }
  // pencher le téléphone : la position au moment du choix sert de « tout droit »
  addEventListener('deviceorientation', (e) => {
    if (!sbPenche || jeu !== 'sumo' || e.beta == null || e.gamma == null) return;
    if (!sbZero) sbZero = { b: e.beta, g: e.gamma };
    const mort = (v) => (Math.abs(v) < .12 ? 0 : v);
    let x = mort((e.gamma - sbZero.g) / 22), y = mort(-(e.beta - sbZero.b) / 22);
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    sbJoy = { x, y }; envoyerSb();
    $('#sb-bouton').style.transform = `translate(${x * 30}px,${-y * 30}px)`;
  });
  function modeSumo(p) {
    sbPenche = p; sbZero = null;
    $('#sb-m').classList.toggle('penche', p);
    $('#sb-mjoy').classList.toggle('on', !p); $('#sb-mpenche').classList.toggle('on', p);
    if (!p) { sbJoy = { x: 0, y: 0 }; envoyerSb(true); $('#sb-bouton').style.transform = ''; }
  }
  $('#sb-mjoy').onclick = () => modeSumo(false);
  $('#sb-mpenche').onclick = async () => {
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    modeSumo(true); vibre(20);
    const x = $('#sb-texte'); x.textContent = 'Tenez le téléphone devant vous : penchez-le pour glisser. Touchez encore ce bouton pour recentrer.'; sbMsgT = performance.now() + 3500;
  };
  $('#sb-boum').addEventListener('pointerdown', (e) => {
    e.preventDefault(); envoyer({ t: 'boum' }); vibre(25);
    const b = $('#sb-boum'); b.classList.add('flash'); setTimeout(() => b.classList.remove('flash'), 120);
  });
  $('#sb-go').onclick = () => envoyer({ t: 'lancer' });
  $('#sb-menu').onclick = () => envoyer({ t: 'menu' });

  // ================= PROUT-RAFTING =================
  // En haut : la bouée vue de dessus (le haut = l'aval, comme sur la télé), partagée en autant de parts
  // que de joueurs ; votre part est en surbrillance, la flèche montre où votre prout pousse la bouée.
  // En bas : le gros bouton PROUT, qu'on fait glisser de gauche à droite pour bouger dans sa part
  // (sa position = votre place dans la part), et qu'on touche pour péter.
  let rfD = null, rfPl = [], rfPa = [], rfGaz = 1, rfS = 0, rfMsgT = 0, rfFlash = 0, rfEnvoi = 0, rfTient = false;
  function majRaft(d) {
    rfD = d; rfPl = d.places || rfPl; rfPa = d.parts || rfPa; rfGaz = d.gaz ?? rfGaz;
    if (!rfTient && Number.isFinite(d.s)) rfS = d.s;
    const enJeu = d.phase === 'jeu';
    $('#rf-go').style.display = enJeu ? 'none' : '';
    $('#rf-menu').style.display = enJeu ? 'none' : '';
    $('#rf-m').classList.toggle('off', enJeu && d.etape === 'plouf');
    $('#rf-score').textContent = enJeu ? `${d.prouts || 0} 💨` : '';
    $('#rf-titre').textContent = d.etape === 'depart' ? `PRÊTS ? ${d.reste || ''}` : d.etape === 'course' ? 'PROUTEZ !' : d.etape === 'plouf' ? 'CREVÉ !' : d.etape === 'arrivee' ? 'ARRIVÉE !' : 'PROUT-RAFTING';
    if (performance.now() > rfMsgT) {
      const x = $('#rf-texte'), n = d.nb || 1;
      if (d.phase === 'salle') x.textContent = `${n > 1 ? `${n} joueurs : la bouée est partagée en ${n} parts.` : 'Seul sur la bouée ? Toute la bouée est à vous !'} Lancez quand tout le monde est là.`;
      else if (d.phase === 'fin') x.textContent = 'Bien joué, l\'équipage !';
      else if (d.etape === 'depart') x.textContent = 'Glissez le bouton pour vous placer : votre prout pousse la bouée dans le sens de la flèche.';
      else if (d.etape === 'course') x.textContent = 'Regardez la télé ! Évitez les ronces, sinon la bouée crève.';
      else if (d.etape === 'plouf') x.textContent = d.bouee ? `Retour au drapeau ${d.bouee}…` : 'Retour au départ…';
      else if (d.etape === 'arrivee') x.textContent = 'Vous avez réussi !';
    }
    placerBouton(); dessineRadeau();
  }
  function rfMaj(d) {
    rfPl = d.pl; if (d.pa) rfPa = d.pa; rfGaz = d.gaz; if (rfD) rfD.prouts = d.prouts;
    $('#rf-score').textContent = rfD && rfD.phase === 'jeu' ? `${d.prouts} 💨` : '';
    dessineRadeau();
  }
  function retourRaft(ev) {
    const x = $('#rf-texte'); const msg = (t, d = 1400) => { x.textContent = t; rfMsgT = performance.now() + d; };
    if (ev === 'prout') vibre([25, 15, 25, 15, 40]);
    else if (ev === 'sec') { vibre(10); msg('Plus de gaz… attendez une seconde !', 1000); }
    else if (ev === 'creve') { vibre([300, 80, 300]); msg('Les ronces ont crevé la bouée !', 2000); }
    else if (ev === 'coince') { vibre([20, 20, 20]); msg('Coincés ? Reculez un peu, puis poussez sur le côté !', 2500); }
    else if (ev === 'arrivee') vibre([40, 40, 160]);
  }
  // l'angle visé dans votre part (le même calcul que la télé)
  const maPart = () => rfPa.find((p) => p[0] === monSlot);
  function monAngle() { const p = maPart(); return p ? p[1] + p[3] * rfS * p[2] : null; }
  function placerBouton() {
    const rail = $('#rf-rail'), b = $('#rf-prout'), w = rail.clientWidth, k = b.offsetWidth;
    if (w) b.style.left = Math.round((rfS + 1) / 2 * (w - k)) + 'px';
    b.style.setProperty('--g', Math.max(0, Math.min(1, rfGaz)).toFixed(2));
    b.classList.toggle('vide', rfGaz < .25);
  }
  function dessineRadeau() {
    const c = $('#rf-radeau'); if (!rfD) return;
    placerBouton();
    const r = c.getBoundingClientRect(); if (!r.width) return;
    const k = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * k) || c.height !== Math.round(r.height * k)) { c.width = Math.round(r.width * k); c.height = Math.round(r.height * k); }
    const g = c.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0);
    const w = r.width, h = r.height, R = Math.min(w * .36, h * .4), cx = w / 2, cy = h / 2 + 6, ry = .78;
    const TAU = Math.PI * 2, X = (a, rr = R) => cx + Math.cos(a) * rr, Y = (a, rr = R) => cy - Math.sin(a) * rr * ry;
    const COUL = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ffffff66'; g.font = '800 12px Nunito,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('▲ AVAL (vers l\'arrivée) ▲', cx, Math.max(9, cy - R * ry - 30));
    // la bouée : le fond, puis le boudin
    g.fillStyle = '#2a3d52'; g.beginPath(); g.ellipse(cx, cy, R * .82, R * .82 * ry, 0, 0, TAU); g.fill();
    g.lineWidth = R * .3; g.strokeStyle = '#eef1f4'; g.beginPath(); g.ellipse(cx, cy, R, R * ry, 0, 0, TAU); g.stroke();
    g.lineWidth = 3; g.strokeStyle = '#ff7a1a'; g.beginPath(); g.ellipse(cx, cy, R * 1.15, R * 1.15 * ry, 0, 0, TAU); g.stroke();
    // les parts aux couleurs des joueurs ; la vôtre bien visible
    const n = rfPa.length;
    if (n > 1) for (const [slot, c0] of rfPa) {
      const moiP = slot === monSlot, a1 = c0 - Math.PI / n + .04, a2 = c0 + Math.PI / n - .04;
      g.globalAlpha = moiP ? .95 : .4; g.strokeStyle = COUL[slot] || '#888'; g.lineWidth = R * (moiP ? .3 : .22);
      g.beginPath(); g.ellipse(cx, cy, R, R * ry, 0, -a1, -a2, true); g.stroke();
      g.globalAlpha = 1;
    }
    else if (n === 1) { g.globalAlpha = .7; g.strokeStyle = COUL[monSlot] || '#888'; g.lineWidth = R * .3; g.beginPath(); g.ellipse(cx, cy, R, R * ry, 0, 0, TAU); g.stroke(); g.globalAlpha = 1; }
    const p = maPart();
    // les deux bouts de votre part : où vous mène le bouton tout à gauche, tout à droite
    if (p && n > 1) {
      for (const [sg, txt] of [[-1, '◀'], [1, '▶']]) {
        const a = p[1] + p[3] * sg * p[2];
        g.fillStyle = '#fff'; g.font = '900 14px Nunito,sans-serif'; g.fillText(txt, X(a, R * 1.36), Y(a, R * 1.36));
      }
    }
    const moiPl = rfPl.find((q) => q[0] === monSlot), aff = rfTient || !moiPl ? monAngle() : moiPl[1];
    // la flèche : la bouée part à l'opposé de votre place
    if (aff !== null) {
      const ux = -Math.cos(aff), uy = Math.sin(aff) * ry;
      const l = Math.hypot(ux, uy), vx = ux / l, vy = uy / l;
      g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round';
      const x1 = cx + vx * R * .5, y1 = cy + vy * R * .5;
      g.beginPath(); g.moveTo(cx - vx * R * .25, cy - vy * R * .25); g.lineTo(x1, y1); g.stroke();
      g.beginPath(); g.moveTo(x1 + vx * 16, y1 + vy * 16); g.lineTo(x1 - vy * 13, y1 + vx * 13); g.lineTo(x1 + vy * 13, y1 - vx * 13); g.closePath(); g.fill();
      // la fumée, derrière vous
      for (const [d, rr, da] of [[1.3, 12, 0], [1.48, 9, .13], [1.44, 8, -.15], [1.6, 7, .02]]) {
        g.fillStyle = `rgba(214,236,130,${.8 - (d - 1.3) * 1.2})`; g.beginPath(); g.arc(X(aff + da, R * d), Y(aff + da, R * d), rr, 0, TAU); g.fill();
      }
    }
    for (const [slot, th] of rfPl) {
      const moiP = slot === monSlot, a = moiP && aff !== null && rfTient ? aff : th;
      g.fillStyle = COUL[slot] || '#888'; g.strokeStyle = '#fff'; g.lineWidth = moiP ? 4 : 2;
      g.beginPath(); g.arc(X(a), Y(a), moiP ? 15 : 11, 0, TAU); g.fill(); g.stroke();
      if (moiP) { g.fillStyle = '#fff'; g.font = '800 12px Nunito,sans-serif'; g.fillText('VOUS', X(a, R * .62), Y(a, R * .62)); }
    }
  }
  {
    // le bouton : on le fait glisser (on bouge), ou on le touche (on pète)
    const rail = $('#rf-rail'), b = $('#rf-prout');
    let pid = null, x0 = 0, s0 = 0, glisse = false;
    const versS = (dx) => { const w = rail.clientWidth - b.offsetWidth; return Math.max(-1, Math.min(1, s0 + dx / Math.max(1, w) * 2)); };
    const envoyerPos = (fin) => { const t = performance.now(); if (fin || t - rfEnvoi > 50) { rfEnvoi = t; envoyer({ t: 'pos', s: +rfS.toFixed(3) }); } };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); pid = e.pointerId; x0 = e.clientX; s0 = rfS; glisse = false; rfTient = true;
      try { b.setPointerCapture(pid); } catch {}
      b.classList.add('tire');
    });
    b.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      if (!glisse && Math.abs(e.clientX - x0) > 10) { glisse = true; vibre(6); }
      if (glisse) { rfS = versS(e.clientX - x0); envoyerPos(false); dessineRadeau(); }
    });
    const lacher = (e, annule) => {
      if (e.pointerId !== pid) return;
      pid = null; rfTient = false; b.classList.remove('tire');
      if (glisse) envoyerPos(true);
      else if (!annule) {
        envoyer({ t: 'prout' });
        b.classList.add('flash'); clearTimeout(rfFlash); rfFlash = setTimeout(() => b.classList.remove('flash'), 140);
      }
      dessineRadeau();
    };
    b.addEventListener('pointerup', (e) => lacher(e, false));
    b.addEventListener('pointercancel', (e) => lacher(e, true));
    // toucher la piste à côté du bouton : le bouton y va directement
    rail.addEventListener('pointerdown', (e) => {
      if (e.target === b || b.contains(e.target)) return;
      const r = rail.getBoundingClientRect(), k = b.offsetWidth;
      rfS = Math.max(-1, Math.min(1, ((e.clientX - r.left - k / 2) / Math.max(1, r.width - k)) * 2 - 1));
      vibre(6); envoyerPos(true); dessineRadeau();
    });
  }
  $('#rf-go').onclick = () => envoyer({ t: 'lancer' });
  $('#rf-menu').onclick = () => envoyer({ t: 'menu' });
  addEventListener('resize', dessineRadeau);

  // ================= TENNIS =================
  // On vise vraiment : glisser le doigt vers la gauche ou la droite envoie la balle de ce côté de
  // l'écran, un tap la joue au centre, la vitesse du glissé donne la force. En mode « Balancer le
  // téléphone », on vise en penchant le téléphone et on frappe d'un coup de poignet.
  let teD = null, teMode = 'doigt', teDernier = 0, teFlash = 0, teVise = 0, teZero = null, teTouche = null;
  const teZone = $('#te-zone');
  function majTennis(d) {
    teD = d;
    $('#te-jeux').textContent = d.jeux || '0 - 0';
    const enJeu = d.phase === 'jeu';
    $('#te-pts').textContent = enJeu && d.etape !== 'regarde' ? d.points : '';
    $('#te-go').style.display = enJeu ? 'none' : '';
    $('#te-menu').style.display = enJeu ? 'none' : '';
    const x = $('#te-texte'), geste = teMode === 'geste';
    if (d.phase === 'salle') x.textContent = geste ? 'Entraînez-vous : penchez le téléphone pour viser, puis un coup de poignet pour frapper.' : 'Entraînez-vous : glissez le doigt vers la gauche ou la droite pour frapper de ce côté.';
    else if (d.phase === 'fin') x.textContent = 'Fin du match !';
    else if (d.etape === 'servir') x.textContent = 'À vous de servir : visez à gauche ou à droite et frappez !';
    else if (d.etape === 'regarde') x.textContent = 'Vous regardez ce match.';
    else x.textContent = (d.equipe ? 'Vous jouez ' + d.equipe + (d.partenaire ? ' avec ' + d.partenaire : '') + '. ' : '') + 'Frappez quand la balle arrive sur vous, du côté où vous voulez l\'envoyer.';
    teZone.classList.toggle('off', d.phase === 'jeu' && d.etape === 'regarde');
  }
  function frapperTennis(p, dir) {
    const t = performance.now();
    if (t - teDernier < 380) return;
    teDernier = t;
    dir = Math.max(-1, Math.min(1, dir));
    vibre(25);
    envoyer({ t: 'frappe', p: +Math.max(.15, Math.min(1, p)).toFixed(2), dir: +dir.toFixed(2) });
    teZone.classList.add('flash'); clearTimeout(teFlash); teFlash = setTimeout(() => teZone.classList.remove('flash'), 200);
    $('#te-raq').style.transform = `rotate(${dir * 35}deg) scale(1.08)`; setTimeout(() => { $('#te-raq').style.transform = ''; }, 220);
    const f = $('#te-fleche'); f.style.transform = `rotate(${-90 + dir * 62}deg)`; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    $('#te-mot').textContent = Math.abs(dir) < .25 ? 'AU CENTRE !' : dir < 0 ? '◀ À GAUCHE !' : 'À DROITE ▶';
    clearTimeout(frapperTennis.t); frapperTennis.t = setTimeout(() => { $('#te-mot').textContent = teMode === 'geste' ? 'VISEZ… ET FRAPPEZ' : 'GLISSEZ POUR FRAPPER'; }, 900);
  }
  function retourTennis(ev) {
    const x = $('#te-texte');
    if (ev === 'parfait') { vibre([30, 30, 60]); x.textContent = 'Parfait ! Pile au bon moment.'; }
    else if (ev === 'ok') { vibre(40); x.textContent = 'Bien frappé !'; }
    else if (ev === 'avous') { vibre(15); x.textContent = 'La balle est pour vous !'; }
    else if (ev === 'vide') { x.textContent = 'Dans le vide… attendez que la balle arrive sur vous.'; }
    else if (ev === 'tot') { vibre(15); x.textContent = 'Trop tôt ! Attendez que la balle arrive sur vous.'; }
    else if (ev === 'tard') { vibre(15); x.textContent = 'Trop tard ! Frappez un peu avant.'; }
  }
  // le glissé : on frappe dès que le doigt a assez bougé (pas besoin de lever le doigt), sinon au lâcher = au centre
  teZone.addEventListener('pointerdown', (e) => {
    e.preventDefault(); try { teZone.setPointerCapture(e.pointerId); } catch {}
    teTouche = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), fait: false, pts: [[e.clientX, e.clientY, performance.now()]] };
  });
  teZone.addEventListener('pointermove', (e) => {
    const T = teTouche; if (!T || T.id !== e.pointerId || T.fait) return;
    const now = performance.now(); T.pts.push([e.clientX, e.clientY, now]); while (T.pts.length > 2 && now - T.pts[0][2] > 120) T.pts.shift();
    const dx = e.clientX - T.x, dy = e.clientY - T.y, d = Math.hypot(dx, dy), larg = teZone.clientWidth;
    if (d < Math.max(34, larg * .1)) return;
    const a = T.pts[0], v = Math.hypot(e.clientX - a[0], e.clientY - a[1]) / Math.max(16, now - a[2]); // px par ms
    T.fait = true;
    // la direction vient de l'angle du glissé : vers le haut = au centre, en biais = sur le côté, à plat = le long de la ligne
    frapperTennis(.25 + v * .45, Math.sign(dx) * Math.min(1, Math.max(0, Math.abs(dx) / d - .12) * 1.45));
  });
  const teLache = (e) => { const T = teTouche; if (!T || T.id !== e.pointerId) return; teTouche = null; if (!T.fait && performance.now() - T.t < 600) frapperTennis(teMode === 'geste' ? .6 : .55, teMode === 'geste' ? teVise : 0); };
  teZone.addEventListener('pointerup', teLache); teZone.addEventListener('pointercancel', (e) => { teTouche = null; });
  function choisirTeMode(m) {
    teMode = m; teZero = null;
    $('#te-mGeste').classList.toggle('on', m === 'geste'); $('#te-mBouton').classList.toggle('on', m === 'doigt');
    $('#te-m').classList.toggle('geste', m === 'geste');
    $('#te-mot').textContent = m === 'geste' ? 'VISEZ… ET FRAPPEZ' : 'GLISSEZ POUR FRAPPER';
    $('#te-aide').textContent = m === 'geste' ? 'penchez le téléphone pour viser, un coup de poignet pour frapper' : 'vers la gauche ou la droite · un tap = au centre';
    if (teD) majTennis(teD);
  }
  $('#te-mGeste').onclick = async () => {
    try { if (typeof DeviceMotionEvent?.requestPermission === 'function') await DeviceMotionEvent.requestPermission(); } catch {}
    try { if (typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
    choisirTeMode('geste');
  };
  $('#te-mBouton').onclick = () => choisirTeMode('doigt');
  $('#te-go').onclick = () => envoyer({ t: 'lancer' });
  $('#te-menu').onclick = () => envoyer({ t: 'menu' });
  // viser en penchant : la position du téléphone quand on choisit ce mode sert de « tout droit »
  addEventListener('deviceorientation', (e) => {
    if (jeu !== 'tennis' || teMode !== 'geste' || e.gamma === null) return;
    if (teZero === null) teZero = e.gamma;
    const g = e.gamma - teZero;
    teVise = Math.max(-1, Math.min(1, Math.abs(g) < 4 ? 0 : (g - Math.sign(g) * 4) / 22));
    $('#te-vise i').style.setProperty('--v', teVise.toFixed(2));
  });
  addEventListener('devicemotion', (e) => {
    if (jeu !== 'tennis' || teMode !== 'geste' || !teD || (teD.phase === 'jeu' && teD.etape === 'regarde')) return;
    const r = e.rotationRate; if (!r) return;
    const m = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);
    if (m > 280) frapperTennis(.25 + (m - 280) / 650, teVise);
  });

  // ----- Écran toujours allumé -----
  async function reveil() { try { await navigator.wakeLock?.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && voulu) reveil(); });
}
