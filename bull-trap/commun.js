// BOOMIX : ce que partagent tous les jeux côté télé (couleurs, sons, textes à l'écran).
export const $ = (s) => document.querySelector(s);
export const COULEURS = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
export const CHEVEUX = ['#c4471b', '#f3c84b', '#2b2018', '#e9b44c'];
export const PEAUX = ['#f2c7a5', '#f6d2b5', '#8d5a3b', '#f0c09a'];
export const STYLES = ['pics', 'meche', 'boucles', 'chignon'];
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[(Math.random() * a.length) | 0];

// ---------- Audio ----------
// Les bruitages et les musiques sont des fichiers (sons/, calculés par Jeux/boomix-outils/sons :
// modèles physiques en Python, instruments FluidR3 sous licence MIT). Tant qu'un fichier n'est
// pas chargé, on joue à sa place l'ancien son synthétisé ci-dessous.
let AC = null, bruit = null;
function contexte() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      bruit = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      AC.onstatechange = () => { if (AC.state === 'running') relancerMusique(); };
    } catch { return null; }
  }
  return AC;
}
export function audio() {
  if (!contexte()) return null;
  if (AC.state === 'suspended') AC.resume();
  return AC.state === 'running' ? AC : null;
}
function sonBruit(f, q, vol, dur, type = 'lowpass', f2, retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard;
  const s = a.createBufferSource(); s.buffer = bruit;
  const fl = a.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(fl).connect(g).connect(a.destination); s.start(t); s.stop(t + dur);
}
function sonOsc(f, f2, vol, dur, type = 'sine', retard = 0) {
  const a = audio(); if (!a) return;
  const t = a.currentTime + retard;
  const o = a.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = a.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur);
}
const SYNTH = {
  tir: () => { sonBruit(2400, .7, .9, .45, 'lowpass', 250); sonOsc(110, 35, .8, .22); },
  lance: () => { sonOsc(180, 60, .35, .12, 'triangle'); sonBruit(900, 1, .15, .15, 'bandpass'); },
  casse: () => { sonBruit(3200, 1.2, .7, .16, 'bandpass'); sonBruit(1400, 2, .35, .25, 'bandpass'); },
  bravo: () => sonBruit(1100, .4, .12, 1.4, 'bandpass', 700),
  bip: (f) => sonOsc(f, f, .25, .18, 'square'),
  cliquet: () => { sonBruit(5000, 3, .25, .03, 'bandpass'); sonOsc(2200, 1800, .06, .025, 'square'); },
  clic: () => { sonBruit(4200, 4, .7, .05, 'bandpass'); sonBruit(1800, 3, .4, .08, 'bandpass', null, .03); },
  pan: () => { sonBruit(3000, .6, 1, .7, 'lowpass', 180); sonOsc(90, 30, 1, .35); sonBruit(6000, 1, .3, .2, 'highpass'); },
  roulement: (dur) => { for (let i = 0; i < dur * 22; i++) sonBruit(300 + i * 4, 1.5, .08 + i / (dur * 22) * .12, .05, 'bandpass', null, i / 22); },
  ouf: () => { sonOsc(392, 392, .18, .16, 'triangle'); sonOsc(523, 523, .18, .25, 'triangle', .14); },
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => sonOsc(f, f, .2, i === 3 ? .6 : .16, 'triangle', i * .15)),
  roule: (dur) => { sonBruit(160, .9, .35, dur, 'lowpass', 90); sonOsc(55, 40, .12, dur, 'sine'); },
  quilles: (n) => { for (let i = 0; i < Math.min(9, n + 1); i++) { sonBruit(1800 + Math.random() * 2200, 5, .45, .14, 'bandpass', null, i * .035); sonOsc(900 + Math.random() * 500, 500, .08, .09, 'triangle', i * .035); } },
  coin: () => { sonOsc(720, 480, .25, .16, 'square'); sonOsc(700, 460, .25, .18, 'square', .2); },
  frappe: (p = .6) => { sonBruit(1400 + p * 900, 2.5, .5 + p * .4, .07, 'bandpass'); sonOsc(520 + p * 200, 260, .22, .06, 'triangle'); },
  rebond: () => { sonBruit(700, 3, .3, .05, 'bandpass'); sonOsc(240, 160, .12, .05, 'sine'); },
  filet: () => { sonBruit(500, 1, .35, .18, 'lowpass'); sonBruit(2200, 6, .15, .1, 'bandpass'); },
  laser: () => { sonOsc(1900, 240, .13, .22, 'sawtooth'); sonOsc(950, 160, .09, .2, 'square'); sonBruit(4000, 1, .12, .08, 'highpass'); },
  zap: () => { sonBruit(2600, 2, .45, .2, 'bandpass', 600); sonOsc(320, 70, .25, .28, 'square'); },
  boum: () => { sonBruit(900, .7, .8, .6, 'lowpass', 120); sonOsc(140, 40, .5, .5, 'sine'); },
  alarme: () => { sonOsc(880, 640, .1, .14, 'square'); },
  // un prout de dessin animé : grondement grave, vibrato rapide et souffle
  prout: (h = 1) => { const d = .32 + Math.random() * .2; for (let i = 0; i < 9; i++) sonOsc((95 + Math.random() * 40) * h, (70 + Math.random() * 30) * h, .2, .05, i % 2 ? 'sawtooth' : 'square', i * d / 9); sonBruit(320 * h, 1.2, .3, d, 'lowpass', 140); },
  pschit: () => { sonBruit(5200, .8, .5, .7, 'highpass', 1800); sonOsc(600, 90, .15, .3, 'triangle'); },
  plouf: () => { sonBruit(700, .8, .6, .5, 'lowpass', 160); sonOsc(380, 90, .2, .25, 'sine'); sonBruit(2400, 2, .18, .3, 'bandpass', 900, .08); },
  // BOOMIX : le rideau qui passe (souffle) et l'arrivée d'un joueur (carillon)
  vague: () => { sonBruit(320, 1.4, .22, .55, 'bandpass', 3400); sonBruit(2600, 1, .12, .45, 'bandpass', 500, .28); },
  arrivee: () => { sonOsc(784, 784, .16, .14, 'triangle'); sonOsc(1175, 1175, .16, .3, 'triangle', .1); sonOsc(1568, 1568, .06, .35, 'sine', .1); },
  rigole: () => [392, 370, 349, 262].forEach((f, i) => sonOsc(f, f * .97, .18, i === 3 ? .7 : .25, 'triangle', i * .28)),
};

const VS = '?v=1';
let INDEX = null;
const indexPret = fetch('sons/index.json' + VS).then((r) => r.json()).then((j) => (INDEX = j)).catch(() => null);
const tampons = new Map();   // url -> AudioBuffer, ou la promesse de son chargement, ou null (échec)
function chargerTampon(u) {
  if (tampons.has(u)) return tampons.get(u);
  const c = contexte(); if (!c) return null;
  const p = fetch(u).then((r) => { if (!r.ok) throw new Error(u); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, ko) => c.decodeAudioData(b, ok, ko)))
    .then((t) => { tampons.set(u, t); return t; }, () => { tampons.set(u, null); return null; });
  tampons.set(u, p);
  return p;
}
const urlSon = (nom, i) => `sons/${nom.replace('.', '-')}_${i}.mp3${VS}`;
// charge d'avance les bruitages communs (jeu = '') ou ceux d'un jeu
export function prechargerSons(jeu = '') {
  indexPret.then(() => {
    if (!INDEX) return;
    for (const [nom, nb] of Object.entries(INDEX)) {
      if (nom === 'musique' || (nom.includes('.') ? nom.split('.')[0] : '') !== jeu) continue;
      for (let i = 0; i < nb; i++) chargerTampon(urlSon(nom, i));
    }
  });
}
let BUS = null, BUS_MUS = null, voix = 0;
function bus(a) {
  if (!BUS) {
    // un compresseur doux en sortie : vingt quilles et une foule en même temps ne saturent pas
    const comp = a.createDynamicsCompressor();
    comp.threshold.value = -12; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = .003; comp.release.value = .2;
    comp.connect(a.destination);
    BUS = a.createGain(); BUS.gain.value = .95; BUS.connect(comp);
    BUS_MUS = a.createGain(); BUS_MUS.gain.value = musiqueCoupee() ? 0 : VOL_MUS; BUS_MUS.connect(comp);
  }
  return BUS;
}
const derniers = new Map();   // nom -> { t, i } : pas deux fois de suite la même variante, ni le même son en rafale
// joue le bruitage « nom » (o : v = variante, vol, vit = vitesse de lecture, retard en s).
// Renvoie false si le fichier n'est pas encore là (l'appelant joue alors le son synthétisé).
export function jouer(nom, o = {}) {
  if (!INDEX || !INDEX[nom]) return false;
  const a = audio(); if (!a) return true;
  const nb = INDEX[nom], d = derniers.get(nom), now = performance.now();
  if (d && now - d.t < (o.ecart ?? 30)) return true;
  let i = o.v ?? ((Math.random() * nb) | 0);
  if (o.v == null && nb > 1 && d && i === d.i) i = (i + 1 + ((Math.random() * (nb - 1)) | 0)) % nb;
  i = Math.min(nb - 1, Math.max(0, i));
  const t = tampons.get(urlSon(nom, i));
  if (!(t instanceof AudioBuffer)) { chargerTampon(urlSon(nom, i)); return false; }
  if (voix > 28) return true;
  derniers.set(nom, { t: now, i });
  const src = a.createBufferSource(); src.buffer = t;
  src.playbackRate.value = o.vit || 1;
  const g = a.createGain(); g.gain.value = o.vol ?? 1;
  src.connect(g).connect(bus(a));
  voix++; src.onended = () => { voix--; g.disconnect(); };
  src.start(a.currentTime + (o.retard || 0));
  return true;
}
// les sons communs : ce que chaque appel veut dire en fichier (variante, volume, vitesse)
const REGLES = {
  bip: (f = 660) => (f >= 300 ? { vit: f / 880, vol: .55 } : null),
  prout: (h = 1) => ({ vit: h }),
  frappe: (p = .6) => ({ vol: .45 + .55 * Math.min(1, p) }),
  quilles: (n = 0) => ({ nom: n <= 0 ? 'quille' : n < 4 ? 'quilles_peu' : n < 8 ? 'quilles_beaucoup' : 'quilles_strike', vol: n <= 0 ? .55 : 1, ecart: n <= 0 ? 45 : 120 }),
  rebond: () => ({ vol: .8 }),
  cliquet: () => ({ vol: .7, ecart: 20 }),
  roulement: () => ({ vol: .9 }),
  bravo: () => ({ vol: .8 }),
  vague: () => ({ vol: .6 }),
};
export const SON = {};
for (const k of new Set([...Object.keys(SYNTH), 'quilles'])) {
  SON[k] = (...a) => {
    const r = REGLES[k] ? REGLES[k](...a) : {};
    if (r && jouer(r.nom || k, r)) return;
    SYNTH[k]?.(...a);
  };
}
// les sons propres à un jeu : chaque SONS.x du jeu passe par le fichier « jeu.x » s'il existe
// (ses fichiers sont chargés quand on entre dans le jeu : prechargerSons(jeu), appelé par l'hôte)
export function habiller(jeu, SONS, regles = {}) {
  for (const k of Object.keys(SONS)) {
    const synth = SONS[k];
    SONS[k] = (...a) => {
      const r = regles[k] ? regles[k](...a) : {};
      if (r && jouer(jeu + '.' + k, r)) return;
      synth(...a);
    };
  }
  return SONS;
}

// ---------- Musique d'ambiance : une boucle par jeu, fondu enchaîné ----------
const VOL_MUS = .3;
let musVoulue = null, musJouee = null;   // musJouee : { nom, src, g }
const musiqueCoupee = () => { try { return localStorage.getItem('boomix-musique') === 'non'; } catch { return false; } };
export function musique(nom) { musVoulue = nom; relancerMusique(); }
function relancerMusique() {
  const nom = musVoulue;
  indexPret.then(async () => {
    const M = INDEX && INDEX.musique;
    if (!M || nom !== musVoulue) return;
    if (!M[nom]) { arreterMusique(); return; }
    if (musJouee && musJouee.nom === nom) return;
    const t = await chargerTampon(`sons/musique/${nom}.mp3${VS}`);
    const a = audio();
    if (!t || !a || nom !== musVoulue || (musJouee && musJouee.nom === nom)) return;
    arreterMusique();
    bus(a);
    const [deb, dur] = M[nom];
    const src = a.createBufferSource(); src.buffer = t;
    src.loop = true; src.loopStart = deb; src.loopEnd = deb + dur;
    const g = a.createGain(); g.gain.setValueAtTime(0, a.currentTime); g.gain.linearRampToValueAtTime(1, a.currentTime + 1.4);
    src.connect(g).connect(BUS_MUS);
    src.start(a.currentTime + .05, deb);
    musJouee = { nom, src, g };
  });
}
function arreterMusique() {
  if (!musJouee || !AC) return;
  const { src, g } = musJouee, t = AC.currentTime;
  g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 1);
  src.stop(t + 1.05);
  musJouee = null;
}
// la touche M (ou le bouton ♪) coupe ou remet la musique ; le choix est gardé sur la télé
export function basculerMusique() {
  const coupee = !musiqueCoupee();
  try { localStorage.setItem('boomix-musique', coupee ? 'non' : 'oui'); } catch {}
  if (BUS_MUS && AC) BUS_MUS.gain.setTargetAtTime(coupee ? 0 : VOL_MUS, AC.currentTime, .15);
  return !coupee;
}
addEventListener('keydown', (e) => { if ((e.key === 'm' || e.key === 'M') && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName || '')) basculerMusique(); });
prechargerSons('');
const btnSon = $('#son');
export function majSon() { if (btnSon) btnSon.style.display = AC && AC.state === 'running' ? 'none' : ''; }
addEventListener('pointerdown', () => { audio(); setTimeout(majSon, 100); }, true);
addEventListener('keydown', () => { audio(); setTimeout(majSon, 100); }, true);
if (btnSon) btnSon.onclick = () => { audio(); setTimeout(majSon, 100); };

// ---------- Textes à l'écran ----------
export function popup(txt, x, y, c) {
  const d = document.createElement('div');
  d.className = 'pop'; d.textContent = txt; d.style.left = x + 'px'; d.style.top = y + 'px'; d.style.setProperty('--c', c);
  document.body.appendChild(d); setTimeout(() => d.remove(), 1200);
}
export function grand(txt, c = '#e8433a') {
  const centre = $('#centre');
  centre.style.display = txt ? 'grid' : 'none';
  const b = centre.querySelector('.big'); b.textContent = txt; b.style.setProperty('--c', c);
  b.style.animation = 'none'; void b.offsetWidth; b.style.animation = '';
}
