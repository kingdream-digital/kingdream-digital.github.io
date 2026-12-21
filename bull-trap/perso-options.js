// Soirée jeux : la garde-robe du personnage, commune à la télé et aux téléphones.
// Un personnage = { peau, tenue, motif, c1, c2, tete, cc, acc, ca } (couleurs en #rrggbb).
(function () {
  const PEAUX = [
    ['#f6d7c3', 'Lait'], ['#f0bf9b', 'Pêche'], ['#d9a06f', 'Miel'], ['#b57a4f', 'Caramel'], ['#82512f', 'Cacao'],
    ['#5a3622', 'Ébène'], ['#ff8fb0', 'Bonbon'], ['#8fe0b0', 'Menthe'], ['#b9a3f0', 'Lavande'], ['#8ccaf2', 'Ciel'],
  ];
  const COULEURS = [
    ['#e8433a', 'Rouge'], ['#ff7a1a', 'Orange'], ['#f2a900', 'Moutarde'], ['#ffd24a', 'Jaune'], ['#c6f05a', 'Citron'],
    ['#58c25e', 'Vert'], ['#14b8a6', 'Turquoise'], ['#8ccaf2', 'Ciel'], ['#2f7de1', 'Bleu'], ['#25386a', 'Marine'],
    ['#8b4fd8', 'Violet'], ['#ff8fb0', 'Rose'], ['#f4f1ea', 'Blanc'], ['#a7a39b', 'Gris'], ['#3a3a44', 'Noir'], ['#9a6038', 'Marron'],
  ];
  const TENUES = [['sweat', 'Sweat'], ['tshirt', 'T-shirt'], ['imper', 'Imper'], ['poncho', 'Poncho'], ['combi', 'Combi']];
  const MOTIFS = [['uni', 'Uni'], ['pois', 'Pois'], ['rayures', 'Rayures'], ['carreaux', 'Carreaux']];
  const TETES = [
    ['rien', 'Rien'], ['capuche', 'Capuche'], ['capuche_ours', 'Ours'], ['capuche_chat', 'Chat'], ['capuche_lapin', 'Lapin'],
    ['capuche_grenouille', 'Grenouille'], ['capuche_dino', 'Dino'], ['capuche_lutin', 'Lutin'],
    ['bonnet', 'Bonnet'], ['casquette', 'Casquette'], ['bob', 'Bob'], ['couronne', 'Couronne'], ['helice', 'Hélice'],
    ['sorcier', 'Sorcier'], ['fete', 'Fête'], ['pousse', 'Pousse'], ['cowboy', 'Cowboy'],
  ];
  const ACCS = [
    ['aucun', 'Aucun'], ['lunettes', 'Lunettes'], ['lunettes_soleil', 'Soleil'], ['echarpe', 'Écharpe'],
    ['noeud', 'Nœud pap'], ['casque', 'Casque'], ['sac', 'Sac à dos'],
  ];
  // couvre-chefs qui gardent leurs propres couleurs (pas de choix de couleur)
  const TETE_FIXE = ['rien', 'couronne', 'helice', 'pousse'];
  const ids = (l) => l.map((x) => x[0]);
  const hasard = (l) => l[(Math.random() * l.length) | 0][0];
  function auHasard() {
    const c1 = hasard(COULEURS);
    let c2 = hasard(COULEURS); if (c2 === c1) c2 = '#f4f1ea';
    return {
      peau: hasard(PEAUX), tenue: hasard(TENUES), motif: Math.random() < .6 ? 'uni' : hasard(MOTIFS.slice(1)),
      c1, c2, tete: hasard(TETES.slice(1)), cc: hasard(COULEURS), acc: Math.random() < .4 ? 'aucun' : hasard(ACCS.slice(1)), ca: hasard(COULEURS),
    };
  }
  // ne garde que des valeurs connues (les messages viennent des téléphones)
  function nettoyer(c) {
    const d = auHasard(); c = c && typeof c === 'object' ? c : {};
    const coul = (v, def) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def);
    const dans = (v, l, def) => (ids(l).includes(v) ? v : def);
    return {
      peau: coul(c.peau, d.peau), tenue: dans(c.tenue, TENUES, d.tenue), motif: dans(c.motif, MOTIFS, 'uni'),
      c1: coul(c.c1, d.c1), c2: coul(c.c2, d.c2), tete: dans(c.tete, TETES, d.tete), cc: coul(c.cc, d.cc),
      acc: dans(c.acc, ACCS, 'aucun'), ca: coul(c.ca, d.ca),
    };
  }
  window.PERSO = { PEAUX, COULEURS, TENUES, MOTIFS, TETES, ACCS, TETE_FIXE, auHasard, nettoyer };
})();
