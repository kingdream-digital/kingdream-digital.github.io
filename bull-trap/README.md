# BOOMIX : SUMO BANQUISE, PROUT-RAFTING, ZONE LASER, TENNIS, PULL !, BARILLET, LA PÊCHE et BOWLING FOU

**BOOMIX**, « Votre téléphone devient une manette ! ». La marque a un logo et une mascotte : un
lama à lunettes de soleil, en sweat violet, avec un téléphone-manette (dossier `boomix/` : logo,
badge, icônes). Le lama est la mascotte de la marque, pas un personnage jouable : dans les jeux,
chacun joue avec le personnage qu'il s'est fait.

- **Télé** : à l'ouverture, une intro de 3,7 s (anneaux qui se chargent, BOUM, le logo, des
  éclats ; on peut toucher ou appuyer sur une touche pour passer), puis le menu néon : le logo et
  « Rejoindre la partie » à gauche, les jeux à droite.
- **Le lama est animé** (`boomix/lama.js`, `boomix/lama.css`, calques dans `boomix/lama/`) : le dessin
  du logo est découpé en 13 calques (corps, tête, oreilles, pouce, téléphone, mot BOOMIX, éclats) qui
  bougent en CSS, sans WebGL : respiration, tête qui se balance, oreilles qui frémissent, pouce levé,
  téléphone qui vibre, reflets sur les lunettes et sur BOOMIX. `BoomixLama.joie()` le fait sauter
  (à chaque joueur qui arrive), `BoomixLama.boum()` le fait apparaître. Le découpage se refait avec
  `Jeux/boomix-outils/decoupe_lama.py`.
- **Le système de design** (en tête des styles de `index.html` et `manette.html`) : nuit #0d0622 /
  #170a33, violet #8b3dff, rose #ff3fb4, cyan #36e3ff, jaune #ffc21a ; le dégradé signature rose →
  violet → cyan pour les bordures ; l'action principale en jaune → orange ; panneaux en verre sombre ;
  mouvements « ressort ». Fond du menu en aurore animée, entrée des cartes en cascade, rideau BOOMIX
  entre deux écrans (avec un souffle sonore une fois le son activé), carillon à l'arrivée d'un joueur.
- **Téléphone**, après le QR code : « Bienvenue sur Boomix, la nouvelle façon de jouer avec son
  téléphone », une jauge de chargement qui avance par à-coups (tac, tac), « BOUM ! » (avec
  vibration), puis le prénom (le code de la partie est déjà rempli par le QR code) et le
  vestiaire.

Des jeux entre amis : la **télé** affiche le jeu et chaque **téléphone** sert de manette. On peut
jouer jusqu'à 4 dans la même pièce. Un menu permet de choisir le jeu, puis d'y revenir pour passer
à un autre, sans que personne n'ait à se reconnecter.

En ligne : https://kingdream-digital.github.io/bull-trap/

## Rejoindre

1. Ouvrir `index.html` sur la télé. Ça marche avec le navigateur de la TV, un ordinateur branché
   en HDMI, un Chromecast, ou en AirPlay depuis un Mac.
2. Chaque joueur scanne le QR code (ou ouvre `manette.html` et tape le code à 4 lettres), puis
   entre son prénom.
3. Chacun habille son personnage (le vestiaire), puis on **vote** pour le jeu (voir plus bas).

## Le vestiaire : son propre personnage

Après le prénom, chaque joueur habille son personnage sur son téléphone : peau (10), tenue (sweat,
t-shirt, imper, poncho, combi, salopette, robe, doudoune), motif (uni, pois, rayures, carreaux),
deux couleurs, capuche ou chapeau (24, avec sa couleur), un accessoire sur le visage (lunettes,
lunettes de soleil, moustache, masque) et un accessoire en plus (écharpe, nœud papillon, cravate,
collier de fleurs, casque, sac à dos, cape), chacun avec sa couleur. La télé affiche le vestiaire et montre chaque personnage en
direct ; quand tout le monde a validé, on revient au menu. Le personnage est retenu sur le
téléphone (« Changer mon personnage » dans le menu du téléphone pour le modifier). Ce personnage
est celui avec lequel on joue ensuite dans tous les jeux (voir plus bas).

La télé assemble et colorie elle-même des calques pré-rendus dans Blender (dossier `perso/`, moins
d'1 Mo) : voir `Jeux/personnage/README.md`. Fichiers : `perso-options.js` (la garde-robe, commune
à la télé et aux téléphones), `perso.js` (l'assemblage côté télé).

## Le vote : le jeu le plus demandé se lance

Au menu, chaque joueur touche sur son téléphone le jeu qu'il veut (il peut changer d'avis). La
télé affiche le portrait des votants sur la carte de chaque jeu et un bandeau « VOTEZ sur votre
téléphone · 1/3 votes · 17 s ». Le jeu se lance quand tout le monde a voté, ou 20 s après le
premier vote (le chrono attend que plus personne ne soit au vestiaire). En cas d'égalité, une
roulette tourne entre les jeux à égalité. Puis l'écran « Le vote a parlé » montre le jeu, le
nombre de voix, les portraits de ses partisans et un compte à rebours 3, 2, 1. Un clic sur une
carte à la télé choisit encore le jeu directement.

## Le personnage de chacun, dans tous les jeux

Chaque joueur joue avec **le personnage qu'il a habillé** dans le vestiaire : raquette en main au
tennis, pistolet dans la Zone laser, en équilibre sur la glace (glissade, charge, plouf) au Sumo, assis sur la bouée du raft, fusil à l'épaule (de dos) à PULL !,
en portrait autour de la table du Barillet (avec ses expressions : joie, peur, KO), de dos avec sa
canne à la Pêche, et en médaillon au Bowling et sur les podiums. Les adversaires joués par
l'ordinateur ont chacun un personnage fixe. Les images viennent de `anim/<jeu>/` (calques Blender
que la télé colorie elle-même, voir `../personnage/README.md`).

## SUMO BANQUISE (1 à 4 joueurs, l'ordinateur complète)

- Une banquise ronde, de nuit, au milieu de la mer polaire (rendue dans Blender : aurores, icebergs,
  pingouins qui regardent, le logo BOOMIX en néon sur l'iceberg du fond et tracé dans la neige).
- **La glace glisse** : on se déplace avec le joystick du téléphone, ou en **penchant le téléphone**
  (bouton « Pencher le téléphone » ; la position au moment du choix sert de repos). On prend de
  l'élan, on freine mal.
- **BOUM** : une charge qui envoie valser celui qu'on percute. Elle se recharge en 1,5 s (le bouton se
  remplit sur le téléphone, la jauge sur la télé).
- **La banquise fond** : toutes les 9 secondes, elle rétrécit d'un cran (6 étapes). Avant, la partie
  qui va fondre clignote et la glace grince ; puis CRAAAC, des morceaux se détachent et coulent.
- Celui qui sort de la glace tombe à l'eau (PLOUF). Le dernier encore dessus gagne la manche. Partie
  en 1, 2 ou 3 manches gagnantes, avec 0 à 3 ordinateurs (facile, normal ou fort). Au clavier :
  flèches et espace.

## PROUT-RAFTING (1 à 4 joueurs, en équipe)

- Toute l'équipe est **assise sur le bord d'une grosse bouée**, les fesses dans le vide et les mains
  sur le boudin, et descend lentement une rivière (rendue dans Blender avec une caméra basse, 32° :
  berges, sapins, roseaux, nénuphars, cabanes, canoës, rochers moussus, ronces, drapeaux et arrivée).
- La bouée est **partagée en autant de parts que de joueurs** (moitié-moitié à deux, en quatre à
  quatre), peintes à vos couleurs sur le boudin. Chacun ne bouge que **dans sa part**.
- Sur le téléphone, un gros bouton **PROUT** : on le **fait glisser à gauche ou à droite** pour se
  déplacer doucement dans sa part, on le **touche** pour péter. La fumée part vers l'extérieur et
  pousse la bouée **de l'autre côté** ; chaque prout coûte du gaz, qui revient vite.
- Les **ronces** crèvent la bouée au moindre contact : tout le monde tombe à l'eau et l'on repart du
  dernier **drapeau** passé (3 drapeaux, puis l'arrivée). Les rochers et les berges font rebondir ;
  ceux qui sont devant la bouée repassent par-dessus (calques), pour garder l'effet de profondeur.
- On joue contre le chrono ; le meilleur temps reste en mémoire sur la télé. À la fin, le classement
  des prouts désigne le « pétomane en chef ». Au clavier : flèches pour glisser, espace pour péter.

## ZONE LASER (1 à 4 joueurs, l'ordinateur complète)

- Une arène hexagonale de nuit, en cage, avec néons et public (rendue dans Blender). Chacun joue
  avec son personnage, un pistolet laser jouet à sa couleur 1 en main, dessiné en 8 directions.
- **Phase secrète (5 secondes)** : chacun se place avec le joystick de son téléphone. La télé ne
  montre personne ; seul le téléphone affiche sa propre position sur une mini-carte.
- **Révélation** : tout le monde apparaît d'un coup sur la télé, pistolet en main.
- **Combat** : le joystick fait bouger et viser, le bouton FEU tire. Les lasers rebondissent une
  fois sur les murs (attention au retour !). 3 vies, un court moment d'invincibilité après un tir
  reçu.
- **La zone se réduit** : le sol rouge hors de la zone fait perdre une vie toutes les 1,2 s.
- Le dernier debout gagne la manche. Partie en 1, 2 ou 3 manches gagnantes, avec 0 à 3
  ordinateurs (facile, normal ou fort). Au clavier : flèches et espace.

## TENNIS (1 à 4 joueurs)

- Un vrai match sur un court central rendu en 3D (Blender, Cycles). Les images sont calculées à
  l'avance, donc le jeu tourne aussi sur les télés sans 3D.
- 1 joueur contre l'ordinateur, 1 contre 1, ou en double (à 3, l'ordinateur complète une équipe).
- Les joueurs se placent tout seuls. Quand la balle arrive, on **balance le téléphone comme une
  raquette** (ou on appuie sur FRAPPER). Frapper tôt envoie la balle en croisé, frapper tard le
  long de la ligne. Un geste fort donne une balle rapide, qui peut sortir.
- Au service, un grand coup de raquette. Deux fautes de suite font une double faute.
- Score de tennis (15, 30, 40, jeu), avec un point décisif à 40-40. On joue en 2, 3 ou 4 jeux
  gagnants, contre un ordinateur facile, normal ou fort.

## PULL ! (ball-trap, 1 à 4 joueurs)

- Tenir le téléphone à plat, le haut tourné vers la télé, puis viser le milieu de l'écran et
  appuyer sur **Recentrer le viseur**.
- Appuyer sur **FEU** pour tirer. On a deux cartouches. Quand c'est vide, on **glisse les
  cartouches** vers les canons pour recharger.
- On choisit une partie de 10, 20 ou 30 plateaux. Chaque plateau cassé rapporte 1 point. Un
  **doublé** (les deux plateaux d'une volée cassés par le même joueur) rapporte 1 point de plus.
- Sans gyroscope, on vise au doigt. Si le navigateur de la télé n'a pas de 3D (WebGL), le jeu
  s'affiche quand même, en 2D.

## BARILLET (2 à 4 joueurs, autour d'une table)

- Chacun son tour, on fait tourner le barillet en le **balayant du doigt** sur son téléphone,
  puis on **maintient la détente**.
- Si on entend « Clic », on est sauvé. Si c'est « PAN ! », on est éliminé et on reçoit une pluie
  de confettis et de peinture (version dessin animé).
- Au départ, il y a 1 balle sur 6. Après chaque tour de table, on en ajoute une, jusqu'à 3.
  Après un PAN, on recharge avec 1 balle. Le dernier joueur en lice gagne.

## LA PÊCHE (1 à 4 joueurs, tous en même temps)

- **Lancer** : faire un grand geste de canne vers l'avant avec le téléphone, ou glisser le doigt
  vers le haut. Plus le geste est fort, plus on lance loin, et plus les poissons sont gros (et
  coriaces).
- **Ferrer** : quand le bouchon plonge (« ÇA MORD ! », le téléphone vibre), on donne un coup sec
  vers le haut ou on appuie sur FERRER. Si on ferre trop tôt, le poisson a peur et s'en va.
- **Mouliner** : tourner le doigt en rond sur le moulinet. Quand le poisson tire (« IL TIRE ! »),
  il faut arrêter, sinon la ligne casse. Si on arrête trop longtemps, il s'échappe.
- Gardon, perche, truite, carpe, brochet… mais aussi parfois une vieille botte, ou un rare poisson
  d'or. On s'entraîne librement, puis une partie dure 2 minutes : le panier le plus lourd gagne.

## BOWLING FOU (1 à 4 joueurs, à tour de rôle)

- **Au doigt** : glisser la boule à gauche ou à droite pour la placer, puis glisser vers le haut.
  Plus le geste est rapide, plus la boule va vite. Un tracé courbe donne de l'effet.
- **Au geste** : maintenir le bouton, balancer le bras, puis lâcher.
- Le score suit les vraies règles du bowling (strike, spare, lancers bonus dans la dernière
  manche), en 3, 5 ou 10 manches.
- Les **manches folles** commencent à la 2e manche (on peut les couper) : boule géante, quilles
  qui dansent, piste savonneuse, canard en plastique sur la piste, mini boule, bumpers. Les
  quilles ont des yeux et paniquent quand la boule arrive.

Sur la télé, le bouton **Jouer à la souris** permet de tester sans téléphone.

## Comment ça marche

- C'est une page statique, sans installation ni étape de build :
  - pour la télé : `index.html` et `hote.js` (menu, joueurs, réseau), `pull.js` (PULL ! en 3D),
    `rendu2d.js` (rendu 2D de secours), `barillet.js` (BARILLET), `peche.js` (LA PÊCHE), `bowling.js` (BOWLING FOU), `tennis.js` (TENNIS), `laser.js` (ZONE LASER), `raft.js` (PROUT-RAFTING), `sumo.js` (SUMO BANQUISE), `perso.js` (le personnage de chacun : vestiaire et planches des jeux), `mascotte.js` (ses portraits),
    `commun.js` (sons et outils) ;
  - les images rendues dans Blender : `tennis/` (stade, filet), `laser/` (arène, murs avant),
    `raft/` (11 bandes de rivière, bouée, fumée, calques des obstacles, tracé du parcours),
    `sumo/` (la mer, les 6 étapes de fonte de la banquise et leur contour),
    `perso/` (les calques du vestiaire) et `anim/` (les calques animés du personnage pour chaque
    jeu : `tennis`, `laser`, `raft`, `sumo`, `pull`, `portraits`) ;
  - pour le téléphone : `manette.html` et `manette.js` ;
  - les réglages partagés sont dans `reseau.js`, et les bibliothèques (Three.js, PeerJS, QR code,
    sous licence MIT) dans `lib/`.
- Pour **ajouter un jeu**, on crée un module qui exporte `creerXxx(hote)`, sur le modèle de
  `barillet.js` ou `peche.js`, puis on le déclare dans `JEUX` (`hote.js`) avec une carte dans le menu.
- Les téléphones et la télé communiquent directement (WebRTC, avec PeerJS). Le serveur gratuit
  `0.peerjs.com` sert seulement à les mettre en relation : il faut donc une connexion internet.
- Le jeu doit être hébergé en **HTTPS**, car sur iPhone les capteurs de mouvement (viser, lancer,
  ferrer) ne marchent que sur une page sécurisée.
- Tous les sons sont créés par le navigateur : il n'y a aucun fichier audio.
- Après une mise à jour, augmenter le numéro `?v=` des scripts dans `index.html` et
  `manette.html`, ainsi que celui des `import`, pour que les navigateurs ne gardent pas l'ancienne
  version.

## Tester en local

```bash
npx peer --port 9000            # serveur de mise en relation local
python3 -m http.server 8080     # dans ce dossier
# puis ouvrir http://localhost:8080/index.html?serveur=local
```
