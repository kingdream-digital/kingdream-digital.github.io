// PULL ! : la partie télé (décor 3D, plateaux, scores, réseau hôte).
import * as THREE from './lib/three.module.min.js?v=4';
import { creerRendu2D } from './rendu2d.js?v=4';

const $ = (s) => document.querySelector(s);
const COULEURS = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
const CHEVEUX = ['#c4471b', '#f3c84b', '#2b2018', '#e9b44c'];
const PEAUX = ['#f2c7a5', '#f6d2b5', '#8d5a3b', '#f0c09a'];
const STYLES = ['pics', 'meche', 'boucles', 'chignon'];

// ---------- Rendu ----------
const scene = new THREE.Scene();
const HORIZON = new THREE.Color('#cdebff');
scene.fog = new THREE.Fog(HORIZON, 140, 460);
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 1200);
camera.position.set(0, 2.7, 9.5);
camera.lookAt(0, 5.6, -30);
// Ce que l'affichage 2D de secours doit connaître du décor
const D = { arbres: [], tribunes: [], cabanes: [], drapeaux: [], collines: [], nuages: [], mancheAir: null, COULEURS, PEAUX, CHEVEUX, STYLES };
// Sans WebGL (accélération graphique coupée, vieux pilote, certaines TV),
// on passe à l'affichage 2D : même scène, même caméra, mêmes tirs.
let renderer, sans3D = false;
try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
catch {
  sans3D = true;
  renderer = creerRendu2D(THREE, document.createElement('canvas'), camera, D);
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: !!o.flat, ...o.extra });
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];

// ---------- Décor ----------
{ // ciel
  const g = new THREE.SphereGeometry(600, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { haut: { value: new THREE.Color('#2a7fe0') }, bas: { value: HORIZON } },
    vertexShader: 'varying float h;void main(){h=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 haut;uniform vec3 bas;varying float h;void main(){gl_FragColor=vec4(mix(bas,haut,smoothstep(0.,.45,h)),1.);}',
  });
  scene.add(new THREE.Mesh(g, m));
}
scene.add(new THREE.HemisphereLight('#d6ecff', '#5d8f34', 1.5));
const soleil = new THREE.DirectionalLight('#fff4de', 2.4);
soleil.position.set(-30, 60, 30);
soleil.castShadow = true;
soleil.shadow.mapSize.set(2048, 2048);
Object.assign(soleil.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 200 });
soleil.target.position.set(0, 0, -20);
scene.add(soleil, soleil.target);

{ // pelouse tondue en bandes
  const tex = canvasTex(256, 256, (x, w, h) => {
    for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#62c23c' : '#56b332'; x.fillRect(i * 64, 0, 64, h); }
    for (let i = 0; i < 2500; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? '255,255,200' : '20,80,10'},.07)`; x.fillRect(Math.random() * w, Math.random() * h, 2, 3); }
  }, [70, 70]);
  const sol = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
  sol.rotation.x = -Math.PI / 2;
  sol.receiveShadow = true;
  scene.add(sol);
}
{ // collines lointaines
  const m = mat('#4f9a3a', { flat: true });
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), m);
    c.scale.set(rnd(70, 120), rnd(14, 26), 60);
    c.position.set(-320 + i * 80 + rnd(-20, 20), -4, -300 + rnd(-30, 10));
    scene.add(c);
    D.collines.push({ x: c.position.x, z: c.position.z, sx: c.scale.x, sy: c.scale.y });
  }
}
const FEUILLES = ['#3e9e35', '#4caf3a', '#5bbd44', '#378f2f'].map((c) => mat(c, { flat: true }));
const TRONC = mat('#7a4b2a');
function arbre(x, z, s) {
  const g = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(.22 * s, .32 * s, 2.2 * s, 6), TRONC);
  t.position.y = 1.1 * s; g.add(t);
  const n = 2 + (Math.random() * 2 | 0), blobs = [];
  for (let i = 0; i < n; i++) {
    const r = rnd(1.3, 1.8) * s, m = pick(FEUILLES);
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), m);
    f.position.set(rnd(-.7, .7) * s, (2.6 + i * .7) * s, rnd(-.5, .5) * s);
    f.castShadow = true; g.add(f);
    blobs.push({ x: f.position.x, y: f.position.y, z: f.position.z, r, c: '#' + m.color.getHexString() });
  }
  D.arbres.push({ x, z, s, blobs });
  g.position.set(x, 0, z);
  g.rotation.y = rnd(0, 6);
  scene.add(g);
}
for (let x = -150; x <= 150; x += rnd(6, 9)) arbre(x, rnd(-78, -70), rnd(1.4, 2));
for (let x = -150; x <= 150; x += rnd(9, 14)) arbre(x, rnd(-96, -88), rnd(1.8, 2.4));
for (let z = -60; z <= -10; z += rnd(7, 10)) { arbre(rnd(-52, -46), z, rnd(1.4, 1.9)); arbre(rnd(46, 52), z, rnd(1.4, 1.9)); }
{ // haie
  const h = new THREE.Mesh(new THREE.BoxGeometry(150, 1.6, 2), mat('#2f7f2b', { flat: true }));
  h.position.set(0, .8, -62); h.receiveShadow = true; scene.add(h);
}
{ // tribunes avec public
  const foule = canvasTex(512, 160, (x, w, h) => {
    x.fillStyle = '#2d5aa6'; x.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) {
      x.fillStyle = '#244a8c'; x.fillRect(0, r * 20 + 15, w, 5);
      for (let c = 0; c < 64; c++) {
        if (Math.random() < .2) continue;
        x.fillStyle = pick(['#f4d1b0', '#c58c62', '#8a5a3c', '#f0c09a']);
        x.beginPath(); x.arc(c * 8 + 4 + rnd(-1, 1), r * 20 + 6, 3, 0, 7); x.fill();
        x.fillStyle = pick(['#e8433a', '#ffffff', '#f2a900', '#2f7de1', '#58c25e', '#8b4fd8']);
        x.fillRect(c * 8 + 1, r * 20 + 10, 6, 5);
      }
    }
  });
  const tribune = (x, z, w, rot) => {
    const g = new THREE.Group();
    const gradins = new THREE.Mesh(new THREE.PlaneGeometry(w, 9), new THREE.MeshStandardMaterial({ map: foule, roughness: 1 }));
    gradins.rotation.x = -0.55; gradins.position.y = 4; g.add(gradins);
    const toit = new THREE.Mesh(new THREE.BoxGeometry(w + 2, .5, 6), mat('#e9e4d8'));
    toit.position.set(0, 9.6, -3); g.add(toit);
    const dos = new THREE.Mesh(new THREE.BoxGeometry(w, 9.6, .6), mat('#1f3f78'));
    dos.position.set(0, 4.8, -4.2); g.add(dos);
    g.position.set(x, 0, z); g.rotation.y = rot; scene.add(g);
    const pub = [];
    for (let r = 0; r < 7; r++) for (let c = 0; c < Math.round(w / 1.4); c++) {
      if (Math.random() < .2) continue;
      pub.push({ u: (c + .5) / Math.round(w / 1.4), v: .08 + r * .13, c: pick(['#e8433a', '#ffffff', '#f2a900', '#2f7de1', '#58c25e', '#8b4fd8', '#f4d1b0']) });
    }
    D.tribunes.push({ x, z, w, rot, public: pub });
  };
  tribune(-70, -66, 60, .35); tribune(70, -66, 60, -.35); tribune(0, -104, 90, 0);
}
// cabanes de lancement (d'où partent les plateaux)
const cible = canvasTex(128, 128, (x) => {
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#2257b8'; x.fillRect(8, 8, 112, 112);
  x.fillStyle = '#fff'; x.beginPath(); x.arc(64, 64, 34, 0, 7); x.fill();
  x.fillStyle = '#e8433a'; x.beginPath(); x.arc(64, 64, 18, 0, 7); x.fill();
});
const CABANES = [[-16, -30], [-7, -40], [2, -34], [11, -44], [19, -28]].map(([x, z]) => {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 1.8), mat('#e3dccb'));
  b.position.y = .65; b.castShadow = b.receiveShadow = true; g.add(b);
  const toit = new THREE.Mesh(new THREE.BoxGeometry(2.9, .25, 2.1), mat('#3f8f3a'));
  toit.position.y = 1.42; toit.castShadow = true; g.add(toit);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshStandardMaterial({ map: cible, roughness: .8 }));
  p.position.set(0, .68, .91); g.add(p);
  g.position.set(x, 0, z); g.rotation.y = -x * .01; scene.add(g);
  D.cabanes.push({ x, z, rot: -x * .01 });
  return new THREE.Vector3(x, 1.7, z);
});
// manche à air
const mancheAir = new THREE.Group();
{
  const mat_ = new THREE.Mesh(new THREE.CylinderGeometry(.09, .12, 8, 8), mat('#dddddd'));
  mat_.position.y = 4; mat_.castShadow = true;
  const rayures = canvasTex(64, 8, (x) => { for (let i = 0; i < 5; i++) { x.fillStyle = i % 2 ? '#fff' : '#e8433a'; x.fillRect(i * 13, 0, 13, 8); } });
  const sock = new THREE.Mesh(new THREE.CylinderGeometry(.55, .28, 3.2, 14, 1, true), new THREE.MeshStandardMaterial({ map: rayures, side: THREE.DoubleSide }));
  sock.rotation.z = Math.PI / 2; sock.position.set(1.6, 0, 0);
  const pivot = new THREE.Group(); pivot.position.y = 7.6; pivot.add(sock);
  mancheAir.add(mat_, pivot); mancheAir.userData.pivot = pivot;
  mancheAir.position.set(30, 0, -40); scene.add(mancheAir);
  D.mancheAir = mancheAir;
}
// drapeaux
const DRAPEAUX = [];
for (const [x, z] of [[-34, -50], [-26, -20], [36, -22], [-44, -58]]) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, 4, 6), mat('#eeeeee')); m.position.y = 2;
  const d = new THREE.Mesh(new THREE.PlaneGeometry(1.4, .9, 6, 1), mat('#e8433a', { extra: { side: THREE.DoubleSide } }));
  d.position.set(.7, 3.5, 0);
  g.add(m, d); g.position.set(x, 0, z); scene.add(g); DRAPEAUX.push(d);
  D.drapeaux.push({ x, z });
}
// nuages
const NUAGES = [];
{
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#c9def2', emissiveIntensity: .45, roughness: 1, fog: false });
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    for (let k = 0; k < 6; k++) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(rnd(5, 9), 14, 10), m);
      b.position.set(k * 6 - 15 + rnd(-2, 2), rnd(-1, 3) + (k > 1 && k < 4 ? 3 : 0), rnd(-3, 3));
      b.scale.y = .65; g.add(b);
    }
    g.position.set(rnd(-260, 260), rnd(45, 85), rnd(-330, -200));
    scene.add(g); NUAGES.push(g); D.nuages.push(g);
  }
}

// ---------- Personnages (de dos, au premier plan) ----------
function membre(a, b, r, m) {
  const d = new THREE.Vector3().subVectors(b, a);
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 10), m);
  c.position.copy(a).addScaledVector(d, .5);
  c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  c.castShadow = true;
  return c;
}
function personnage(i) {
  const g = new THREE.Group();
  const maillot = mat(COULEURS[i]), peau = mat(PEAUX[i]), cheveux = mat(CHEVEUX[i], { flat: STYLES[i] === 'pics' });
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  add(new THREE.Mesh(new THREE.CylinderGeometry(.4, .56, 1.7, 18), maillot), 0, .42, 0);
  add(new THREE.Mesh(new THREE.SphereGeometry(.5, 18, 12), maillot), 0, 1.28, 0).scale.set(1, .55, .8);
  add(new THREE.Mesh(new THREE.CylinderGeometry(.13, .15, .2, 10), peau), 0, 1.5, 0);
  const tete = new THREE.Group(); tete.position.y = 1.86; g.add(tete);
  const crane = new THREE.Mesh(new THREE.SphereGeometry(.36, 24, 18), peau); crane.castShadow = true; tete.add(crane);
  for (const s of [-1, 1]) { const o = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), peau); o.position.set(s * .35, 0, .02); o.scale.z = .6; tete.add(o); }
  const calotte = new THREE.Mesh(new THREE.SphereGeometry(.385, 24, 18, 0, Math.PI * 2, 0, Math.PI * .58), cheveux);
  calotte.rotation.x = .35; calotte.position.set(0, .03, .02); calotte.castShadow = true; tete.add(calotte);
  const style = STYLES[i];
  if (style === 'pics') for (let k = 0; k < 9; k++) {
    const p = new THREE.Mesh(new THREE.ConeGeometry(.11, .34, 5), cheveux);
    const a = k / 9 * Math.PI * 2;
    p.position.set(Math.cos(a) * .2, .32, Math.sin(a) * .2 + .05);
    p.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7); tete.add(p);
  }
  if (style === 'boucles') for (let k = 0; k < 14; k++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(.12, 10, 8), cheveux);
    const a = k / 14 * Math.PI * 2;
    b.position.set(Math.cos(a) * .3, .15 + (k % 2) * .1, Math.sin(a) * .3 + .02); tete.add(b);
  }
  if (style === 'chignon') { const b = new THREE.Mesh(new THREE.SphereGeometry(.17, 14, 10), cheveux); b.position.set(0, .33, .16); tete.add(b); }
  if (style === 'meche') { const m = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 8), cheveux); m.scale.set(1.6, .6, 1); m.position.set(.05, .3, -.1); tete.add(m); }
  // fusil + bras, qui suivent la visée
  const visee = new THREE.Group(); visee.position.set(.12, 1.42, 0); g.add(visee);
  const bois = mat('#7b4a26'), acier = mat('#2b2f36', { extra: { metalness: .6, roughness: .4 } });
  visee.add(membre(new THREE.Vector3(.16, -.02, .18), new THREE.Vector3(.1, .03, -.35), .07, bois));
  visee.add(membre(new THREE.Vector3(.07, .05, -.25), new THREE.Vector3(.04, .08, -1.45), .035, acier));
  visee.add(membre(new THREE.Vector3(.12, .05, -.25), new THREE.Vector3(.09, .08, -1.45), .035, acier));
  visee.add(membre(new THREE.Vector3(.06, -.01, -.45), new THREE.Vector3(.06, .02, -.9), .05, bois));
  visee.add(membre(new THREE.Vector3(.4, -.08, .1), new THREE.Vector3(.12, -.06, -.3), .12, maillot));
  visee.add(membre(new THREE.Vector3(-.45, -.08, .05), new THREE.Vector3(.04, -.04, -.75), .12, maillot));
  for (const p of [[.12, -.06, -.3], [.04, -.04, -.75]]) { const m = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), peau); m.position.set(...p); visee.add(m); }
  g.userData = { visee, tete, recul: 0 };
  return g;
}

// ---------- Audio (synthétisé, pas de fichiers) ----------
let AC = null, bruit = null;
function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      bruit = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
      const d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { return null; }
  }
  if (AC.state === 'suspended') AC.resume();
  return AC.state === 'running' ? AC : null;
}
function sonBruit(f, q, vol, dur, type = 'lowpass', f2) {
  const a = audio(); if (!a) return;
  const s = a.createBufferSource(); s.buffer = bruit;
  const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + dur);
  s.connect(fl).connect(g).connect(a.destination); s.start(); s.stop(a.currentTime + dur);
}
function sonOsc(f, f2, vol, dur, type = 'sine') {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, a.currentTime);
  o.frequency.exponentialRampToValueAtTime(f2, a.currentTime + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, a.currentTime); g.gain.exponentialRampToValueAtTime(.001, a.currentTime + dur);
  o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + dur);
}
const SON = {
  tir: () => { sonBruit(2400, .7, .9, .45, 'lowpass', 250); sonOsc(110, 35, .8, .22); },
  lance: () => { sonOsc(180, 60, .35, .12, 'triangle'); sonBruit(900, 1, .15, .15, 'bandpass'); },
  casse: () => { sonBruit(3200, 1.2, .7, .16, 'bandpass'); sonBruit(1400, 2, .35, .25, 'bandpass'); },
  bravo: () => sonBruit(1100, .4, .12, 1.4, 'bandpass', 700),
  bip: (f) => sonOsc(f, f, .25, .18, 'square'),
};
const btnSon = $('#son');
function majSon() { btnSon.style.display = AC && AC.state === 'running' ? 'none' : ''; }
addEventListener('pointerdown', () => { audio(); setTimeout(majSon, 100); }, true);
addEventListener('keydown', () => { audio(); setTimeout(majSon, 100); }, true);

// ---------- État de la partie ----------
const W = { phase: 'salle', total: 20, lances: 0, prochain: 2, groupe: 0, compte: 0, finA: 0, t: 0 };
const joueurs = []; // {slot, nom, conn, score, ammo, ax, ay, tx, ty, el, perso, souris, actif}
const plateaux = [];
const eclats = [];
const lobby = $('#lobby'), hud = $('#hud'), fin = $('#fin'), centre = $('#centre');

const geoPlateau = new THREE.CylinderGeometry(.8, .9, .22, 24);
const matPlateau = [mat('#ff7a1f'), mat('#ff7a1f'), mat('#e0561a')];
const geoEclat = new THREE.TetrahedronGeometry(.18);
const texPouf = canvasTex(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,190,120,1)'); g.addColorStop(1, 'rgba(255,170,90,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
});

function lancer(cabane, groupe) {
  const T = rnd(3.3, 4.1), g = 9;
  const dest = new THREE.Vector3(rnd(-34, 34), 0, cabane.z + rnd(-22, 12));
  const v = new THREE.Vector3((dest.x - cabane.x) / T, g * T / 2, (dest.z - cabane.z) / T);
  const m = new THREE.Mesh(geoPlateau, matPlateau);
  m.position.copy(cabane); m.castShadow = true;
  m.rotation.set(rnd(-.3, .3), 0, rnd(-.3, .3));
  scene.add(m);
  plateaux.push({ m, v, g, groupe, vie: true, spin: rnd(8, 14) });
}
function volee() {
  const double = W.phase === 'jeu' && W.lances > 2 && Math.random() < .35;
  const c = [...CABANES].sort(() => Math.random() - .5);
  W.groupe++;
  lancer(c[0], W.groupe);
  if (double) setTimeout(() => lancer(c[1], W.groupe), rnd(0, 350));
  SON.lance();
}

function eclate(p, joueur) {
  p.vie = false; scene.remove(p.m);
  for (let i = 0; i < 14; i++) {
    const e = new THREE.Mesh(geoEclat, matPlateau[i % 3]);
    e.position.copy(p.m.position);
    e.userData = { v: new THREE.Vector3(rnd(-5, 5), rnd(-1, 6), rnd(-5, 5)).addScaledVector(p.v, .3), r: new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), t: 1.8 };
    scene.add(e); eclats.push(e);
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texPouf, transparent: true, depthWrite: false }));
  s.position.copy(p.m.position); s.scale.setScalar(1.5); s.userData = { t: .7, pouf: true };
  scene.add(s); eclats.push(s);
  SON.casse();
  if (!joueur) return;
  p.par = joueur;
  let pts = 0, txt = '';
  if (W.phase === 'jeu') {
    pts = 1; txt = '+1';
    const memeGroupe = plateaux.filter((q) => q.groupe === p.groupe);
    if (memeGroupe.length === 2 && memeGroupe.every((q) => !q.vie && q.par === joueur)) { pts = 2; txt = 'DOUBLÉ ! +2'; SON.bravo(); }
    joueur.score += pts;
  } else txt = 'Touché !';
  const sp = p.m.position.clone().project(camera);
  popup(txt, (sp.x * .5 + .5) * innerWidth, (-sp.y * .5 + .5) * innerHeight, COULEURS[joueur.slot]);
  envoyer(joueur, { t: 'touche', score: joueur.score, pts });
  majScores();
}
function popup(txt, x, y, c) {
  const d = document.createElement('div');
  d.className = 'pop'; d.textContent = txt; d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.setProperty('--c', c);
  document.body.appendChild(d); setTimeout(() => d.remove(), 1200);
}

function tirer(j) {
  if (W.phase === 'compte') return;
  j.ax = j.tx; j.ay = j.ty;
  SON.tir();
  j.perso.userData.recul = 1;
  j.el.classList.remove('boom'); void j.el.offsetWidth; j.el.classList.add('boom');
  const sx = (j.ax * .5 + .5) * innerWidth, sy = (-j.ay * .5 + .5) * innerHeight;
  let meilleur = null, dMin = Infinity;
  const v = new THREE.Vector3();
  for (const p of plateaux) {
    if (!p.vie) continue;
    v.copy(p.m.position).project(camera);
    if (v.z > 1) continue;
    const d = Math.hypot((v.x * .5 + .5) * innerWidth - sx, (-v.y * .5 + .5) * innerHeight - sy);
    const dist = camera.position.distanceTo(p.m.position);
    const rayon = innerHeight * .075 + innerHeight * 1.1 / dist; // gerbe de plombs + taille du plateau
    if (d < rayon && d < dMin) { dMin = d; meilleur = p; }
  }
  if (meilleur) eclate(meilleur, j);
}

// ---------- Joueurs ----------
function nouveauJoueur(nom, conn, souris) {
  const libres = [0, 1, 2, 3].filter((s) => !joueurs.some((j) => j.slot === s));
  if (!libres.length) return null;
  const slot = libres[0];
  const el = document.createElement('div');
  el.className = 'cross'; el.style.setProperty('--c', COULEURS[slot]);
  el.innerHTML = '<i></i><b></b><span></span>';
  el.querySelector('span').textContent = nom;
  document.body.appendChild(el);
  const perso = personnage(slot);
  perso.position.set([-2.4, -.8, .8, 2.4][slot], 0, 4.2);
  scene.add(perso);
  const j = { slot, nom, conn, souris, score: 0, ammo: 2, ax: 0, ay: 0, tx: 0, ty: 0, el, perso, actif: true };
  joueurs.push(j);
  majSalle(); majScores();
  return j;
}
function retirer(j) {
  j.el.remove(); scene.remove(j.perso);
  joueurs.splice(joueurs.indexOf(j), 1);
  majSalle(); majScores();
}
function envoyer(j, msg) { if (j.conn && j.conn.open) try { j.conn.send(msg); } catch {} }
function diffuser(msg) { joueurs.forEach((j) => envoyer(j, msg)); }

function majSalle() {
  $('#joueurs').innerHTML = [0, 1, 2, 3].map((s) => {
    const j = joueurs.find((x) => x.slot === s);
    return `<div class="slot ${j ? 'on' : ''}" style="--c:${COULEURS[s]}"><span class="num">J${s + 1}</span><span class="n"></span></div>`;
  }).join('');
  [...$('#joueurs').children].forEach((d, s) => {
    const j = joueurs.find((x) => x.slot === s);
    d.querySelector('.n').textContent = j ? j.nom + (j.actif ? '' : ' (reconnexion…)') : 'Libre';
  });
  $('#go').disabled = !joueurs.length;
  $('#souris').classList.toggle('on', joueurs.some((j) => j.souris));
}
function majScores() {
  $('#scores').innerHTML = joueurs.slice().sort((a, b) => a.slot - b.slot).map((j) =>
    `<div class="chip ${j.actif ? '' : 'off'}" style="--c:${COULEURS[j.slot]}" data-s="${j.slot}"><span class="n"></span><span class="num">${j.score}</span><span class="ammo"><i class="${j.ammo > 0 ? 'p' : ''}"></i><i class="${j.ammo > 1 ? 'p' : ''}"></i></span></div>`).join('');
  joueurs.forEach((j) => { const n = $(`.chip[data-s="${j.slot}"] .n`); if (n) n.textContent = j.nom; });
}

// ---------- Déroulé ----------
function phase(p) {
  W.phase = p;
  lobby.style.display = p === 'salle' ? 'flex' : 'none';
  hud.style.display = p === 'jeu' || p === 'compte' ? 'flex' : 'none';
  fin.style.display = p === 'fin' ? 'flex' : 'none';
  diffuser({ t: 'phase', phase: p });
}
function demarrer() {
  if (!joueurs.length) return;
  audio(); majSon();
  joueurs.forEach((j) => { j.score = 0; });
  plateaux.forEach((p) => scene.remove(p.m)); plateaux.length = 0;
  W.lances = 0; W.compte = 3.999; W.prochain = 1.2;
  phase('compte');
  majScores(); majPlateau();
}
function majPlateau() { $('#plateau').textContent = W.lances ? `Plateau ${Math.min(W.lances, W.total)} / ${W.total}` : 'Prêts ?'; }
function grand(txt) {
  centre.style.display = txt ? 'grid' : 'none';
  const b = centre.querySelector('.big'); b.textContent = txt;
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
}
function terminer() {
  phase('fin');
  SON.bravo();
  const tri = joueurs.slice().sort((a, b) => b.score - a.score);
  const max = Math.max(1, tri[0]?.score || 0);
  $('#podium').innerHTML = tri.map((j, i) => {
    const rang = i && j.score === tri[i - 1].score ? '=' : (i + 1) + (i ? 'e' : 'er');
    return `<div class="rang" style="--c:${COULEURS[j.slot]}"><span class="num">${rang}</span><div><span class="n"></span><div class="bar" style="width:${(j.score / max) * 100}%"></div></div><span class="num">${j.score}</span></div>`;
  }).join('');
  [...$('#podium').children].forEach((d, i) => { d.querySelector('.n').textContent = tri[i].nom; });
  tri.forEach((j, i) => envoyer(j, { t: 'resultat', rang: i + 1, score: j.score, nb: tri.length }));
}

// ---------- Boutons télé ----------
$('#go').onclick = demarrer;
$('#rejouer').onclick = demarrer;
$('#salle').onclick = () => phase('salle');
btnSon.onclick = () => { audio(); setTimeout(majSon, 100); };
$('#plein').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); };
document.querySelectorAll('.seg button').forEach((b) => b.onclick = () => {
  W.total = +b.dataset.n;
  document.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === b));
});
// joueur souris (pour tester sans téléphone)
let souris = null;
$('#souris').onclick = () => {
  if (souris) { retirer(souris); souris = null; return; }
  souris = nouveauJoueur('Souris', null, true);
};
addEventListener('pointermove', (e) => {
  if (!souris) return;
  souris.tx = e.clientX / innerWidth * 2 - 1; souris.ty = -(e.clientY / innerHeight * 2 - 1);
});
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (!souris || souris.ammo <= 0 || e.button !== 0) return;
  souris.ax = souris.tx; souris.ay = souris.ty;
  souris.ammo--; tirer(souris); majScores();
  if (souris.ammo <= 0) setTimeout(() => { if (souris) { souris.ammo = 2; majScores(); } }, 900);
});

// ---------- Réseau (la télé est l'hôte) ----------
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
  peer.on('open', () => { etat('Prêt : les téléphones peuvent rejoindre.' + (sans3D ? ' (affichage simplifié : la 3D n\'est pas disponible sur ce navigateur)' : '')); afficherCode(); });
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
  const url = new URL('manette.html' + location.search + '#' + code, location.href).href;
  $('#lien').textContent = url.replace(/#.*$/, '');
  try {
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch { $('#qr').textContent = url; }
}
function reception(conn, d) {
  if (!d || typeof d !== 'object') return;
  let j = joueurs.find((x) => x.conn === conn);
  if (d.t === 'bonjour') {
    const nom = String(d.nom || 'Joueur').slice(0, 14).trim() || 'Joueur';
    j = joueurs.find((x) => !x.souris && !x.actif && x.nom === nom);
    if (j) { j.conn = conn; j.actif = true; majSalle(); majScores(); }
    else j = nouveauJoueur(nom, conn, false);
    if (!j) { conn.send({ t: 'complet' }); setTimeout(() => conn.close(), 500); return; }
    conn.send({ t: 'bienvenue', slot: j.slot, couleur: COULEURS[j.slot], nom: j.nom, score: j.score, phase: W.phase });
    return;
  }
  if (!j) return;
  if (d.t === 'vise') { j.tx = Math.max(-1.1, Math.min(1.1, +d.x || 0)); j.ty = Math.max(-1.1, Math.min(1.1, +d.y || 0)); }
  else if (d.t === 'feu') { if (typeof d.x === 'number') { j.tx = d.x; j.ty = d.y; } tirer(j); }
  else if (d.t === 'munitions') { j.ammo = +d.n || 0; majScores(); }
  else if (d.t === 'lancer' && (W.phase === 'salle' || W.phase === 'fin')) demarrer();
}
function perte(conn) {
  const j = joueurs.find((x) => x.conn === conn);
  if (!j || !j.actif) return;
  j.actif = false; j.conn = null;
  majSalle(); majScores();
  // on garde la place et le score 60 s pour une reconnexion
  setTimeout(() => { if (!j.actif && joueurs.includes(j)) retirer(j); }, 60000);
}

// ---------- Boucle ----------
const horloge = new THREE.Clock();
function boucle() {
  const dt = Math.min(horloge.getDelta(), .05);
  W.t += dt;
  NUAGES.forEach((n) => { n.position.x += dt * 1.5; if (n.position.x > 300) n.position.x = -300; });
  mancheAir.userData.pivot.rotation.y = -.6 + Math.sin(W.t * .7) * .25;
  mancheAir.userData.pivot.rotation.z = -.15 + Math.sin(W.t * 2.3) * .08;
  DRAPEAUX.forEach((d, i) => { const p = d.geometry.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k) + .7; p.setZ(k, Math.sin(W.t * 6 + x * 4 + i) * .12 * x); } p.needsUpdate = true; });

  if (W.phase === 'compte') {
    const avant = Math.ceil(W.compte);
    W.compte -= dt;
    const apres = Math.ceil(W.compte);
    if (apres !== avant || !centre.style.display || centre.style.display === 'none') {
      if (apres > 0) { grand(String(apres)); SON.bip(520); } else { grand('PULL !'); SON.bip(880); }
    }
    if (W.compte <= -.6) { grand(''); phase('jeu'); }
  } else if (W.phase === 'jeu') {
    W.prochain -= dt;
    if (W.prochain <= 0 && W.lances < W.total) {
      W.lances++; majPlateau(); volee();
      W.prochain = rnd(2.4, 3.4);
      if (W.lances === W.total) W.finA = W.t + 5;
    }
    if (W.lances >= W.total && W.t > W.finA && !plateaux.some((p) => p.vie)) terminer();
  } else if (W.phase === 'salle' || W.phase === 'fin') {
    W.prochain -= dt;
    if (W.prochain <= 0) { volee(); W.prochain = rnd(3, 4.5); } // plateaux d'entraînement
  }

  for (let i = plateaux.length - 1; i >= 0; i--) {
    const p = plateaux[i];
    if (!p.vie) { if (!p.par || W.phase !== 'jeu') plateaux.splice(i, 1); continue; }
    p.v.y -= p.g * dt;
    p.m.position.addScaledVector(p.v, dt);
    p.m.rotation.y += p.spin * dt;
    if (p.m.position.y < .2 && p.v.y < 0) { p.vie = false; scene.remove(p.m); }
  }
  if (W.phase !== 'jeu') for (let i = plateaux.length - 1; i >= 0; i--) if (!plateaux[i].vie) plateaux.splice(i, 1);
  for (let i = eclats.length - 1; i >= 0; i--) {
    const e = eclats[i], u = e.userData;
    u.t -= dt;
    if (u.pouf) { e.scale.multiplyScalar(1 + dt * 2.5); e.material.opacity = Math.max(0, u.t / .7); }
    else {
      u.v.y -= 9 * dt; e.position.addScaledVector(u.v, dt);
      e.rotation.x += u.r.x * dt; e.rotation.y += u.r.y * dt;
      if (e.position.y < .05) { e.position.y = .05; u.v.set(0, 0, 0); u.r.set(0, 0, 0); }
    }
    if (u.t <= 0) { scene.remove(e); eclats.splice(i, 1); }
  }
  for (const j of joueurs) {
    const k = 1 - Math.pow(.0005, dt); // lissage
    j.ax += (j.tx - j.ax) * k; j.ay += (j.ty - j.ay) * k;
    j.el.style.transform = `translate(${(j.ax * .5 + .5) * innerWidth}px,${(-j.ay * .5 + .5) * innerHeight}px)`;
    j.el.style.opacity = W.phase === 'fin' ? 0 : j.actif ? 1 : .35;
    const u = j.perso.userData;
    u.recul = Math.max(0, u.recul - dt * 6);
    const lacet = -j.ax * .55 - (j.perso.position.x / 30), tangage = .18 + j.ay * .42;
    u.visee.rotation.set(tangage + u.recul * .25, lacet, 0);
    u.tete.rotation.set(tangage * .4, lacet * .6, 0);
    j.perso.rotation.y = lacet * .35;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(boucle);
}

window.PULL.debug = { plateaux, camera, joueurs, W };
phase('salle');
majSalle();
if (sans3D) renderer.etat = { plateaux, eclats, joueurs, W, COULEURS, PEAUX, CHEVEUX, STYLES };
ouvrir();
majSon();
boucle();
