// RODÉO MÉCANIQUE : la mécanique pure (sans dessin), pour qu'on puisse la régler et la tester à part.
// Un taureau tourne de gauche à droite (lacet) et rue (tangage). Son cavalier a un équilibre « a » :
// 0 = bien droit, -1 / +1 = il tombe à gauche / à droite (de l'écran). Les virages du taureau le
// déportent vers l'extérieur ; le joueur corrige en penchant son téléphone (u, de -1 à 1).
// Avant une ruade, le taureau s'arrête une fraction de seconde (« ! ») : il faut alors TENIR.

const borne = (v, a, b) => Math.max(a, Math.min(b, v));
export const LACET_MAX = 105;          // degrés, de chaque côté (0 = tête vers la caméra)
export const T_ALERTE = .75;            // le temps entre l'alerte et la ruade
export const T_RUADE = .55;
export const PHYS = {
  inst: 1.6,        // l'équilibre instable : plus on penche, plus on tombe vite
  instVit: .22,     // … et de plus en plus quand le taureau accélère
  amort: 2.4,       // le corps amortit
  corr: 4.2,        // la force du joueur quand il penche le téléphone à fond
  virage: .0011,    // ce que les virages du taureau déportent (par degré/s²)
  ruade: 2.6,       // le coup de reins d'une ruade quand on ne tient pas
  ruadeTenue: .5,   // … et quand on tient
  bruit: .35,       // les petites secousses
};
// la poigne : TENIR la vide, la lâcher la remplit
export const POIGNE = { vide: .55, remplit: .4 };

// la vitesse du taureau, de 1 à 10, qui monte avec le temps
export const niveauVitesse = (t) => Math.min(10, 1 + Math.floor(t / 6));

export function nouveauTaureau(rnd = Math.random) {
  return { lacet: 0, vl: 0, al: 0, tangage: 0, vt: 0, cibleL: 0, cibleT: 0, tMvt: 0, mvt: 'repos', tAlerte: -1, tRuade: -1, sens: rnd() < .5 ? -1 : 1, repos: 0, rnd };
}

// un pas de temps du taureau (vit = niveau 1..10, ou 0 = immobile)
export function bougerTaureau(T, vit, dt) {
  const r = T.rnd;
  T.tMvt -= dt;
  if (vit > 0) {
    if (T.tAlerte >= 0) {
      // l'alerte : il se fige, tête basse, puis rue
      T.tAlerte += dt; T.cibleT = -11;
      if (T.tAlerte >= T_ALERTE) { T.tAlerte = -1; T.tRuade = 0; }
    } else if (T.tRuade >= 0) {
      T.tRuade += dt;
      T.cibleT = T.tRuade < T_RUADE * .5 ? 24 : T.tRuade < T_RUADE ? -22 : 0;
      if (T.tRuade >= T_RUADE + .15) { T.tRuade = -1; T.tMvt = .35; }
    } else if (T.tMvt <= 0) {
      // un nouveau mouvement : un virage (le plus souvent de l'autre côté), une secousse, ou une ruade
      const pRuade = .08 + vit * .025;
      const x = r();
      if (x < pRuade) { T.mvt = 'ruade'; T.tAlerte = 0; T.cibleL = T.lacet * .6; }
      else if (x < pRuade + .15) { T.mvt = 'secousse'; T.tMvt = .7; }
      else {
        T.mvt = 'virage';
        T.sens = r() < .78 ? -T.sens : T.sens;
        const amp = 40 + vit * 6 + r() * 20;   // jamais tout droit face à la caméra : on voit mieux le cavalier
        T.cibleL = borne(T.sens * amp, -LACET_MAX, LACET_MAX);
        T.cibleT = 0;
        T.tMvt = (1.5 - vit * .08) * (.7 + r() * .6);
      }
    }
    if (T.mvt === 'secousse' && T.tAlerte < 0 && T.tRuade < 0) T.cibleT = (Math.floor(T.tMvt / .11) % 2 ? 9 : -7) * (T.tMvt > 0 ? 1 : 0);
  } else { T.cibleL = T.repos; T.cibleT = 0; T.tAlerte = -1; T.tRuade = -1; }
  // le lacet suit sa cible comme un ressort (plus dur quand ça va vite)
  const w = vit > 0 ? 4.5 + vit * .55 : 2.5;
  const al = w * w * (T.cibleL - T.lacet) - 2 * .8 * w * T.vl;
  T.vl += al * dt; T.lacet = borne(T.lacet + T.vl * dt, -LACET_MAX - 8, LACET_MAX + 8); T.al = al;
  const wt = 16;
  T.vt += (wt * wt * (T.cibleT - T.tangage) - 2 * .7 * wt * T.vt) * dt; T.tangage = borne(T.tangage + T.vt * dt, -24, 24);
}

// un pas de temps du cavalier sur ce taureau. Renvoie 'chute' quand il tombe, 'coup' au coup de reins.
export function equilibre(C, T, vit, dt, rnd = Math.random) {
  let ev = '';
  C.poigne = C.tenir ? Math.max(0, C.poigne - POIGNE.vide * dt) : Math.min(1, C.poigne + POIGNE.remplit * dt);
  if (C.poigne <= 0) C.tenir = false;
  let f = -T.al * PHYS.virage * (1 + vit * .08) + PHYS.bruit * (rnd() * 2 - 1) * (vit / 10);
  // le coup de reins, au moment où il se cabre
  if (T.tRuade >= 0 && !C.ruadeVue) {
    C.ruadeVue = true;
    const s = C.a !== 0 ? Math.sign(C.a) : rnd() < .5 ? -1 : 1;
    C.v += s * (C.tenir ? PHYS.ruadeTenue : PHYS.ruade * (1 + vit * .06));
    ev = C.tenir ? 'tenu' : 'coup';
  }
  if (T.tRuade < 0) C.ruadeVue = false;
  C.v += (PHYS.inst * (1 + vit * PHYS.instVit) * C.a + f + PHYS.corr * borne(C.u, -1, 1) - PHYS.amort * C.v) * dt;
  C.a += C.v * dt;
  if (Math.abs(C.a) >= 1) return 'chute';
  return ev;
}

export function nouveauCavalier() { return { a: 0, v: 0, u: 0, tenir: false, poigne: 1, ruadeVue: false, ia: { u: 0, t: 0, retard: [] } }; }

// le pilote de l'ordinateur : il corrige avec un temps de réaction et un peu de maladresse
export const NIVEAUX = [
  { nom: 'Facile', reac: .32, gain: 1.5, flou: .45, tenir: .45 },
  { nom: 'Normal', reac: .24, gain: 1.9, flou: .3, tenir: .7 },
  { nom: 'Fort', reac: .16, gain: 2.3, flou: .18, tenir: .9 },
];
export function pilote(C, T, N, dt, rnd = Math.random) {
  C.ia.retard.push({ a: C.a, v: C.v, t: 0 });
  for (const x of C.ia.retard) x.t += dt;
  while (C.ia.retard.length > 1 && C.ia.retard[1].t >= N.reac) C.ia.retard.shift();
  const vu = C.ia.retard[0];
  C.ia.t -= dt;
  if (C.ia.t <= 0) { C.ia.flou = (rnd() * 2 - 1) * N.flou; C.ia.t = .25 + rnd() * .3; }
  C.u = borne(-(vu.a * N.gain + vu.v * .55) + C.ia.flou, -1, 1);
  if (T.tAlerte >= 0 && T.tAlerte > N.reac && C.ia.decide === undefined) C.ia.decide = rnd() < N.tenir;
  if (T.tAlerte < 0 && T.tRuade < 0) C.ia.decide = undefined;
  C.tenir = !!C.ia.decide && C.poigne > .05;
}
