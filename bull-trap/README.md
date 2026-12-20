# PULL ! : ball-trap entre amis

Jeu de tir aux pigeons d'argile : la **télé** affiche le terrain en 3D, chaque **téléphone** devient
un fusil. Jusqu'à 4 joueurs dans la même pièce.

## Jouer

1. Sur la télé, ouvrir `index.html` (navigateur de la TV, ordinateur branché en HDMI, Chromecast
   ou AirPlay depuis un Mac).
2. Chaque joueur scanne le QR code affiché (ou ouvre `manette.html` et tape le code à 4 lettres),
   puis entre son prénom.
3. Tenir le téléphone à plat, le haut pointé vers la télé, et appuyer sur **Recentrer le viseur**
   en visant le milieu de l'écran.
4. **FEU** pour tirer. Deux cartouches : quand c'est vide, on **glisse les cartouches** du bas
   vers les canons verts pour recharger.
5. Pendant l'attente, des plateaux d'entraînement volent déjà. **Lancer la partie** (télé ou
   téléphone) : 10, 20 ou 30 plateaux, 1 point par plateau cassé, +1 pour un doublé (les deux
   plateaux d'une volée cassés par le même joueur).

Sans gyroscope (ou si l'iPhone refuse l'accès au mouvement), la manette passe en **visée au doigt**.
Le bouton **Jouer à la souris** sur la télé permet de tester sans téléphone.

## Comment ça marche

- Page statique, aucune installation : `index.html` + `jeu.js` (télé, Three.js),
  `manette.html` + `manette.js` (téléphone), `reseau.js` (réglages partagés), `lib/` (Three.js,
  PeerJS, QR code, licences MIT).
- Les téléphones et la télé se parlent en direct (WebRTC, via PeerJS). Le serveur gratuit
  `0.peerjs.com` sert seulement à les présenter ; il faut donc une connexion internet.
- **Il faut l'héberger en HTTPS** (Netlify, GitHub Pages, Vercel…) : sur iPhone, le gyroscope
  n'est accessible que sur une page en HTTPS.
- Tous les sons sont synthétisés dans le navigateur (aucun fichier audio).

## Tester en local

```bash
npx peer --port 9000            # serveur de mise en relation local
python3 -m http.server 8080     # dans ce dossier
# puis ouvrir http://localhost:8080/index.html?serveur=local
```
