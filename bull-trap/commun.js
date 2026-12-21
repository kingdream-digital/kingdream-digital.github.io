// BOOMIX : ce que partagent tous les jeux côté télé (couleurs, sons, textes à l'écran).
export const $ = (s) => document.querySelector(s);
export const COULEURS = ['#e8433a', '#2f7de1', '#f2a900', '#8b4fd8'];
export const CHEVEUX = ['#c4471b', '#f3c84b', '#2b2018', '#e9b44c'];
export const PEAUX = ['#f2c7a5', '#f6d2b5', '#8d5a3b', '#f0c09a'];
export const STYLES = ['pics', 'meche', 'boucles', 'chignon'];
export const rnd = (a, b) => a + Math.random() * (b - a);
export const pick = (a) => a[(Math.random() * a.length) | 0];

// ---------- Audio synthétisé (aucun fichier) ----------
let AC = null, bruit = null;
export function audio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      bruit = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const d = bruit.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch { return null; }
  }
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
export const SON = {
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
