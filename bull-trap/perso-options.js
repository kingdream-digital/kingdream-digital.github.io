// BOOMIX : la garde-robe du personnage, commune à la télé et aux téléphones.
// Un personnage = { peau, haut, c1, c2, tete, cc, vis, cv, acc, ca, dos, cd } (couleurs en #rrggbb) :
// peau = la couleur du visage, haut = le vêtement, tete = capuche, chapeau ou rien,
// vis = sur le visage (ou au-dessus : l'auréole), acc = autour du cou, dos = ailes, sac à dos ou cape.
(function () {
  const PEAUX = [
    ['#d8006e', 'Framboise'], ['#ff5fa8', 'Bonbon'], ['#ff8a3a', 'Mandarine'], ['#ffc23a', 'Soleil'], ['#5fd34a', 'Pomme'],
    ['#36e3ff', 'Lagon'], ['#2f7de1', 'Océan'], ['#8b3dff', 'Raisin'], ['#b9a3f0', 'Lavande'], ['#f6f1ea', 'Nuage'],
    ['#6b4a3a', 'Chocolat'], ['#1d1730', 'Nuit'],
  ];
  const COULEURS = [
    ['#f6f1ea', 'Blanc'], ['#ffc23a', 'Or'], ['#ff8a2a', 'Orange'], ['#e8433a', 'Rouge'], ['#ff3fb4', 'Rose néon'],
    ['#ff8fc8', 'Rose'], ['#8b3dff', 'Violet'], ['#b9a3f0', 'Lavande'], ['#2f7de1', 'Bleu'], ['#36e3ff', 'Cyan'],
    ['#14b8a6', 'Turquoise'], ['#5fd34a', 'Vert'], ['#c6f05a', 'Citron'], ['#9a6038', 'Marron'], ['#a7a39b', 'Gris'], ['#1d1730', 'Nuit'],
  ];
  const HAUTS = [['manteau', 'Manteau'], ['sweat', 'Sweat'], ['tshirt', 'T-shirt'], ['doudoune', 'Doudoune'], ['robe', 'Robe'], ['salopette', 'Salopette']];
  const TETES = [
    ['rien', 'Rien'], ['capuche', 'Capuche'], ['capuche_chat', 'Chat'], ['capuche_panda', 'Panda'], ['capuche_lapin', 'Lapin'],
    ['capuche_dino', 'Dino'], ['capuche_diable', 'Diable'], ['capuche_grenouille', 'Grenouille'],
    ['bonnet', 'Bonnet'], ['casquette', 'Casquette'], ['bob', 'Bob'], ['couronne', 'Couronne'], ['helice', 'Hélice'],
    ['sorcier', 'Sorcier'], ['fete', 'Fête'], ['pousse', 'Pousse'], ['cowboy', 'Cowboy'], ['beret', 'Béret'],
    ['hautdeforme', 'Haut-de-forme'], ['viking', 'Viking'], ['chef', 'Toque'], ['paille', 'Paille'], ['antennes', 'Antennes'],
  ];
  const VISAGES = [['aucun', 'Rien'], ['aureole', 'Auréole'], ['lunettes', 'Lunettes'], ['lunettes_soleil', 'Soleil'],
    ['moustache', 'Moustache'], ['masque', 'Masque'], ['casque', 'Casque']];
  const ACCS = [['aucun', 'Rien'], ['echarpe', 'Écharpe'], ['noeud', 'Nœud pap'], ['cravate', 'Cravate'], ['collier', 'Fleurs']];
  const DOS = [
    ['aucun', 'Rien'], ['ailes_ange', 'Ange'], ['ailes_demon', 'Démon'], ['ailes_papillon', 'Papillon'],
    ['ailes_chauvesouris', 'Vampire'], ['ailes_neon', 'Néon'],
    ['sac_ange', 'Sac ange'], ['sac_licorne', 'Sac licorne'], ['sac_etoile', 'Sac étoile'], ['sac_robot', 'Sac robot'],
    ['sac_chat', 'Sac chat'], ['sac_coeur', 'Sac cœur'], ['cape', 'Cape'],
  ];
  // ce qui garde ses propres couleurs (pas de choix de couleur)
  const TETE_FIXE = ['rien', 'couronne', 'helice', 'pousse', 'chef'];
  const VIS_FIXE = ['aucun', 'aureole'];
  const DOS_COULEUR = ['cape'];
  // les capuches prennent les couleurs du haut ; leurs oreilles, cornes ou piques, la couleur « cc »
  // un sac, des ailes ou une cape : la silhouette du haut sur laquelle ils ont été rendus
  const SILHOUETTE = { manteau: 'large', doudoune: 'large', sweat: 'etroit', tshirt: 'etroit', salopette: 'etroit', robe: 'robe' };
  const silhouette = (dos, haut) => { const s = SILHOUETTE[haut] || 'etroit'; return dos === 'cape' || s !== 'robe' ? s : 'etroit'; };
  const ids = (l) => l.map((x) => x[0]);
  const hasard = (l) => l[(Math.random() * l.length) | 0][0];
  function auHasard() {
    const c1 = hasard(COULEURS);
    let c2 = hasard(COULEURS); if (c2 === c1) c2 = '#ffc23a';
    return {
      peau: hasard(PEAUX), haut: hasard(HAUTS), c1, c2,
      tete: Math.random() < .55 ? hasard(TETES.slice(1, 8)) : hasard(TETES.slice(8)), cc: hasard(COULEURS),
      vis: Math.random() < .55 ? 'aucun' : hasard(VISAGES.slice(1)), cv: Math.random() < .5 ? '#1d1730' : hasard(COULEURS),
      acc: Math.random() < .6 ? 'aucun' : hasard(ACCS.slice(1)), ca: hasard(COULEURS),
      dos: Math.random() < .5 ? 'aucun' : hasard(DOS.slice(1)), cd: hasard(COULEURS),
    };
  }
  // les anciens réglages (premier personnage) : on garde ce qui a un équivalent
  const ANCIENS = { tenue: { imper: 'manteau', poncho: 'sweat', combi: 'doudoune' },
    tete: { capuche_ours: 'capuche_panda', capuche_lutin: 'capuche', capuche_requin: 'capuche_dino', capuche_licorne: 'capuche_lapin' } };
  // ne garde que des valeurs connues (les messages viennent des téléphones)
  function nettoyer(c) {
    const d = auHasard(); c = c && typeof c === 'object' ? { ...c } : {};
    if (c.haut === undefined && c.tenue) {   // ancienne version
      c.haut = ANCIENS.tenue[c.tenue] || c.tenue;
      c.tete = ANCIENS.tete[c.tete] || c.tete;
      if (c.acc === 'sac') { c.dos = 'sac_ange'; c.acc = 'aucun'; }
      else if (c.acc === 'cape') { c.dos = 'cape'; c.cd = c.ca; c.acc = 'aucun'; }
      else if (c.acc === 'casque') { c.vis = 'casque'; c.cv = c.ca; c.acc = 'aucun'; }
      delete c.peau;   // les anciennes couleurs de peau n'existent plus : on en tire une nouvelle
    }
    const coul = (v, def) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);
    const dans = (v, l, def) => (ids(l).includes(v) ? v : def);
    return {
      peau: dans(coul(c.peau, ''), PEAUX, d.peau), haut: dans(c.haut, HAUTS, d.haut),
      c1: coul(c.c1, d.c1), c2: coul(c.c2, d.c2), tete: dans(c.tete, TETES, d.tete), cc: coul(c.cc, d.cc),
      vis: dans(c.vis, VISAGES, 'aucun'), cv: coul(c.cv, d.cv), acc: dans(c.acc, ACCS, 'aucun'), ca: coul(c.ca, d.ca),
      dos: dans(c.dos, DOS, 'aucun'), cd: coul(c.cd, d.cd),
    };
  }
  window.PERSO = { PEAUX, COULEURS, HAUTS, TETES, VISAGES, ACCS, DOS, TETE_FIXE, VIS_FIXE, DOS_COULEUR, silhouette, auHasard, nettoyer };
})();
