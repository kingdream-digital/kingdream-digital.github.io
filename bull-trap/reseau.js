// Réglages réseau partagés par la télé et les manettes.
// La télé et les téléphones se parlent en direct (WebRTC) ; le serveur PeerJS
// gratuit (0.peerjs.com) sert seulement à les présenter l'un à l'autre.
// Pour un serveur PeerJS à soi : ajouter ?serveur=hote:port à l'adresse
// (?serveur=local = la même machine que la page, port 9000).
window.PULL = {
  prefixe: 'pull-kd-',
  alphabet: 'ABCDEFGHJKMNPQRSTUVWXYZ23456789',
  options() {
    const s = new URLSearchParams(location.search).get('serveur');
    if (!s) return { debug: 1 };
    const [h, p] = s.split(':');
    return {
      host: h === 'local' ? location.hostname : h,
      port: +(p || 9000),
      path: '/',
      secure: location.protocol === 'https:',
      debug: 1,
    };
  },
  Peer: window.Peer || (window.peerjs && window.peerjs.Peer),
};
