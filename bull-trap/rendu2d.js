// PULL ! : affichage de secours en 2D (Canvas), utilisé quand le navigateur
// refuse la 3D (WebGL). Il dessine la même scène avec la même caméra, donc la
// visée et les tirs restent identiques.
export function creerRendu2D(THREE, canvas, camera, D) {
  const g = canvas.getContext('2d');
  const BRUME = [205, 235, 255];
  let W = 0, H = 0;
  const v = new THREE.Vector3(), w = new THREE.Vector3(), tmp = new THREE.Vector3();
  const rgb = {};
  const parse = (h) => rgb[h] || (rgb[h] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  // couleur assombrie (f < 1) ou éclaircie, puis voilée par la brume selon la distance
  function col(h, d = 0, f = 1) {
    const c = parse(h), b = Math.max(0, Math.min(1, (d - 140) / 320));
    return `rgb(${c.map((x, i) => Math.round(Math.min(255, x * f) * (1 - b) + BRUME[i] * b)).join(',')})`;
  }
  // projection d'un point du monde : position écran, pixels par mètre, profondeur
  function P(x, y, z) {
    v.set(x, y, z);
    w.copy(v).applyMatrix4(camera.matrixWorldInverse);
    const d = -w.z;
    if (d < .3) return null;
    v.project(camera);
    return { x: (v.x * .5 + .5) * W, y: (-v.y * .5 + .5) * H, k: H / (2 * Math.tan(camera.fov * Math.PI / 360) * d), d };
  }
  const PV = (p) => P(p.x, p.y, p.z);
  function poly(pts, fill) {
    if (pts.some((p) => !p)) return;
    g.beginPath(); g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath(); g.fillStyle = fill; g.fill();
  }
  function rond(p, r, fill, ry = r) {
    if (!p || r <= 0) return;
    g.beginPath(); g.ellipse(p.x, p.y, r, Math.max(.1, ry), 0, 0, 7); g.fillStyle = fill; g.fill();
  }
  function trait(a, b, larg, coul) {
    if (!a || !b) return;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    g.lineWidth = Math.max(1, larg); g.lineCap = 'round'; g.strokeStyle = coul; g.stroke();
  }
  // boîte orientée : on ne dessine que les faces tournées vers la caméra
  const FACES = [[[0, 1, 3, 2], [-1, 0, 0], .7], [[4, 6, 7, 5], [1, 0, 0], .8], [[0, 4, 5, 1], [0, -1, 0], .5],
    [[2, 3, 7, 6], [0, 1, 0], 1.1], [[0, 2, 6, 4], [0, 0, -1], .75], [[1, 5, 7, 3], [0, 0, 1], .92]];
  function boite(cx, cy, cz, sx, sy, sz, rot, h) {
    const c = Math.cos(rot), s = Math.sin(rot), coins = [];
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
      const x = dx * sx / 2, z = dz * sz / 2;
      coins.push(new THREE.Vector3(cx + x * c + z * s, cy + dy * sy / 2, cz - x * s + z * c));
    }
    const d = camera.position.distanceTo(tmp.set(cx, cy, cz));
    for (const [idx, n, f] of FACES) {
      const nx = n[0] * c + n[2] * s, nz = -n[0] * s + n[2] * c;
      const m = idx.reduce((a, i) => a.add(coins[i]), new THREE.Vector3()).multiplyScalar(.25);
      if (nx * (camera.position.x - m.x) + n[1] * (camera.position.y - m.y) + nz * (camera.position.z - m.z) <= 0) continue;
      poly(idx.map((i) => PV(coins[i])), col(h, d, f));
    }
  }

  function decor(t) {
    // ciel
    const hz = P(0, 0, -2000), yH = hz ? hz.y : H * .55;
    const ciel = g.createLinearGradient(0, 0, 0, yH);
    ciel.addColorStop(0, '#2a7fe0'); ciel.addColorStop(1, '#cdebff');
    g.fillStyle = ciel; g.fillRect(0, 0, W, yH + 1);
    // nuages
    for (const n of D.nuages) for (const b of n.children) {
      const p = P(n.position.x + b.position.x, n.position.y + b.position.y, n.position.z + b.position.z);
      if (p) { const r = b.geometry.parameters.radius * p.k; rond(p, r, '#eef5fc', r * .65); rond({ x: p.x - r * .15, y: p.y - r * .12 }, r * .8, '#ffffff', r * .5); }
    }
    // collines
    for (const c of D.collines) { const p = P(c.x, 0, c.z); if (p) rond(p, c.sx * p.k, col('#4f9a3a', p.d), c.sy * p.k); }
    // pelouse en bandes
    g.fillStyle = col('#56b332', 200); g.fillRect(0, yH, W, H - yH);
    for (let i = -60; i < 60; i += 2) {
      const x0 = i * 4.3, x1 = x0 + 4.3;
      poly([P(x0, 0, 8), P(x1, 0, 8), P(x1, 0, -420), P(x0, 0, -420)], '#62c23c');
    }
    const voile = g.createLinearGradient(0, yH, 0, yH + H * .12);
    voile.addColorStop(0, 'rgba(205,235,255,.95)'); voile.addColorStop(1, 'rgba(205,235,255,0)');
    g.fillStyle = voile; g.fillRect(0, yH, W, H * .12);

    // éléments posés sur le terrain, du plus loin au plus proche
    const liste = [];
    for (const a of D.arbres) liste.push([camera.position.distanceTo(tmp.set(a.x, 0, a.z)), () => arbre(a)]);
    for (const tr of D.tribunes) liste.push([camera.position.distanceTo(tmp.set(tr.x, 0, tr.z)) + 6, () => tribune(tr)]);
    liste.push([camera.position.distanceTo(tmp.set(0, 0, -62)), () => boite(0, .8, -62, 150, 1.6, 2, 0, '#2f7f2b')]);
    for (const c of D.cabanes) liste.push([camera.position.distanceTo(tmp.set(c.x, 0, c.z)), () => cabane(c)]);
    for (const f of D.drapeaux) liste.push([camera.position.distanceTo(tmp.set(f.x, 0, f.z)), () => drapeau(f, t)]);
    const ma = D.mancheAir;
    liste.push([camera.position.distanceTo(tmp.set(ma.position.x, 0, ma.position.z)), () => mancheAir(ma)]);
    liste.sort((a, b) => b[0] - a[0]).forEach((e) => e[1]());
  }
  function arbre(a) {
    const b = P(a.x, 0, a.z), h = P(a.x, 2.2 * a.s, a.z);
    if (!b || !h) return;
    trait(b, h, .55 * a.s * b.k, col('#7a4b2a', b.d));
    for (const f of a.blobs) {
      const p = P(a.x + f.x, f.y, a.z + f.z); if (!p) continue;
      const r = f.r * p.k;
      rond(p, r, col(f.c, p.d, .85));
      rond({ x: p.x - r * .18, y: p.y - r * .2 }, r * .72, col(f.c, p.d, 1.08));
    }
  }
  function tribune(tr) {
    const c = Math.cos(tr.rot), s = Math.sin(tr.rot);
    const M = (lx, ly, lz) => P(tr.x + lx * c + lz * s, ly, tr.z - lx * s + lz * c);
    const pente = (u, vv) => { const py = (vv - .5) * 9; return M((u - .5) * tr.w, 4 + py * Math.cos(-.55), py * Math.sin(-.55)); };
    const d = camera.position.distanceTo(tmp.set(tr.x, 4, tr.z));
    poly([M(-tr.w / 2, 0, -4.2), M(tr.w / 2, 0, -4.2), M(tr.w / 2, 9.6, -4.2), M(-tr.w / 2, 9.6, -4.2)], col('#1f3f78', d));
    poly([pente(0, 0), pente(1, 0), pente(1, 1), pente(0, 1)], col('#2d5aa6', d));
    for (const p0 of tr.public) { const p = pente(p0.u, p0.v); if (p) { g.fillStyle = col(p0.c, d); g.fillRect(p.x - p.k * .25, p.y - p.k * .25, p.k * .5, p.k * .5); } }
    poly([M(-tr.w / 2 - 1, 9.6, -6), M(tr.w / 2 + 1, 9.6, -6), M(tr.w / 2 + 1, 9.6, 0), M(-tr.w / 2 - 1, 9.6, 0)], col('#e9e4d8', d));
    // fanions de fête
    const n = Math.floor(tr.w / 1.3);
    for (let k = 0; k < n; k++) {
      const fx = -tr.w / 2 + .65 + k * 1.3, fy = 9.25 - Math.sin(k / n * Math.PI * 4) ** 2 * .35;
      poly([M(fx - .45, fy, .2), M(fx + .45, fy, .2), M(fx, fy - .9, .2)], col(['#e8433a', '#ffffff', '#f2a900', '#2f7de1', '#58c25e'][k % 5], d));
    }
  }
  function cabane(c) {
    boite(c.x, .65, c.z, 2.6, 1.3, 1.8, c.rot, '#e3dccb');
    boite(c.x, 1.42, c.z, 2.9, .25, 2.1, c.rot, '#3f8f3a');
    const s = Math.sin(c.rot), co = Math.cos(c.rot);
    const F = (lx, ly) => P(c.x + lx * co + .91 * s, ly, c.z - lx * s + .91 * co);
    poly([F(-.55, .13), F(.55, .13), F(.55, 1.23), F(-.55, 1.23)], '#2257b8');
    const m = F(0, .68); if (m) { rond(m, .34 * m.k, '#fff'); rond(m, .18 * m.k, '#e8433a'); }
  }
  function drapeau(f, t) {
    const b = P(f.x, 0, f.z), h = P(f.x, 4, f.z); if (!b || !h) return;
    trait(b, h, .12 * b.k, '#eeeeee');
    const o = Math.sin(t * 6 + f.x) * .12;
    poly([P(f.x, 4, f.z), P(f.x + 1.4, 3.95 + o, f.z + o), P(f.x + 1.4, 3.05 + o, f.z + o), P(f.x, 3.05, f.z)], col('#e8433a', b.d));
  }
  function mancheAir(m) {
    const x = m.position.x, z = m.position.z;
    trait(P(x, 0, z), P(x, 8, z), .2 * (P(x, 0, z)?.k || 1), '#dddddd');
    const ry = m.userData.pivot.rotation.y, dx = Math.cos(ry), dz = -Math.sin(ry);
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * 3.2, b = (i + 1) / 5 * 3.2, ra = .55 - i / 5 * .27, rb = .55 - (i + 1) / 5 * .27;
      poly([P(x + dx * a, 7.6 + ra, z + dz * a), P(x + dx * b, 7.6 + rb - i * .06, z + dz * b), P(x + dx * b, 7.6 - rb - i * .06, z + dz * b), P(x + dx * a, 7.6 - ra, z + dz * a)], i % 2 ? '#ffffff' : '#e8433a');
    }
  }

  function plateaux(liste) {
    for (const p of liste) {
      if (!p.vie) continue;
      const q = PV(p.m.position); if (!q) continue;
      const r = .85 * q.k, e = .32 + Math.abs(Math.sin(p.m.rotation.x + p.m.rotation.y * .2)) * .15;
      rond({ x: q.x, y: q.y + r * .12 }, r, '#b8430f', r * e);
      rond(q, r, '#ff7a1f', r * e);
      rond({ x: q.x, y: q.y - r * .05 }, r * .45, '#ff9a4a', r * e * .45);
    }
  }
  function eclats(liste) {
    for (const e of liste) {
      const q = PV(e.position); if (!q) continue;
      if (e.userData.pouf) {
        const r = e.scale.x * .5 * q.k, a = Math.max(0, e.userData.t / .7);
        const gr = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
        gr.addColorStop(0, `rgba(255,190,120,${a})`); gr.addColorStop(1, 'rgba(255,170,90,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(q.x, q.y, r, 0, 7); g.fill();
      } else {
        const r = .2 * q.k, a = e.rotation.x;
        g.beginPath(); g.moveTo(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r);
        g.lineTo(q.x + Math.cos(a + 2.2) * r, q.y + Math.sin(a + 2.2) * r);
        g.lineTo(q.x + Math.cos(a + 4.2) * r * .7, q.y + Math.sin(a + 4.2) * r * .7);
        g.closePath(); g.fillStyle = '#ff7a1f'; g.fill();
      }
    }
  }

  // personnages de dos, au premier plan
  function personnage(j, D_) {
    const o = j.perso, u = o.userData, x = o.position.x, z = o.position.z, i = j.slot;
    o.updateMatrixWorld(true);
    const L = (a, b, c) => PV(u.visee.localToWorld(tmp.set(a, b, c)));
    const chemise = D_.COULEURS[i], peau = D_.PEAUX[i], cheveux = D_.CHEVEUX[i];
    // bras et fusil (devant le corps, donc cachés en partie par le dos)
    trait(L(-.45, -.08, .05), L(.04, -.04, -.75), .26 * (L(0, 0, 0)?.k || 1), col(chemise, 0, .85));
    trait(L(.16, -.02, .18), L(.1, .03, -.35), .15 * (L(0, 0, 0)?.k || 1), '#7b4a26');
    trait(L(.06, -.01, -.45), L(.06, .02, -.9), .11 * (L(0, 0, 0)?.k || 1), '#7b4a26');
    trait(L(.08, .06, -.25), L(.06, .08, -1.45), .09 * (L(0, 0, 0)?.k || 1), '#2b2f36');
    rond(L(.04, -.04, -.75), .09 * (L(0, 0, 0)?.k || 1), peau);
    trait(L(.4, -.08, .1), L(.12, -.06, -.3), .26 * (L(0, 0, 0)?.k || 1), col(chemise, 0, .9));
    // la mascotte : corps tout rond, short blanc, petites jambes
    const b = P(x, -.5, z), ventre = P(x, .78, z); if (!b || !ventre) return;
    const k = ventre.k;
    for (const sx of [-1, 1]) {
      const pd = P(x + sx * .26, -.45, z), gn = P(x + sx * .26, .05, z);
      if (pd && gn) { trait(gn, pd, .28 * k, col(peau, 0, .9)); rond({ x: pd.x, y: pd.y + .02 * k }, .2 * k, '#ffffff', .12 * k); }
    }
    const sh = P(x, .22, z); if (sh) rond(sh, .58 * k, '#f2f0ea', .32 * k);
    const grad = g.createLinearGradient(ventre.x - .62 * k, 0, ventre.x + .62 * k, 0);
    grad.addColorStop(0, col(chemise, 0, .8)); grad.addColorStop(.45, col(chemise)); grad.addColorStop(1, col(chemise, 0, .72));
    rond(ventre, .62 * k, grad, .67 * k);
    // tête vue de dos, grosse comme dans un dessin animé
    const lacet = u.tete.rotation.y;
    const t = P(x - Math.sin(lacet) * .07, 1.78 + u.tete.rotation.x * .14, z); if (!t) return;
    const r = .55 * t.k;
    rond({ x: t.x - r * .95, y: t.y + r * .05 }, r * .24, col(peau, 0, .9), r * .3);
    rond({ x: t.x + r * .95, y: t.y + r * .05 }, r * .24, col(peau, 0, .9), r * .3);
    rond(t, r, peau);
    g.save(); g.beginPath(); g.rect(t.x - r * 1.5, t.y - r * 1.5, r * 3, r * 1.5 + r * .78); g.clip();
    rond({ x: t.x, y: t.y - r * .03 }, r * 1.04, cheveux);
    g.restore();
    const style = D_.STYLES[i];
    g.fillStyle = cheveux;
    if (style === 'pics') for (let n = 0; n < 7; n++) {
      const a = -Math.PI * (.12 + n * .127), cx = t.x + Math.cos(a) * r * .85, cy = t.y + Math.sin(a) * r * .85;
      g.beginPath(); g.moveTo(cx + Math.cos(a + 1.4) * r * .22, cy + Math.sin(a + 1.4) * r * .22);
      g.lineTo(cx + Math.cos(a) * r * .5, cy + Math.sin(a) * r * .5);
      g.lineTo(cx + Math.cos(a - 1.4) * r * .22, cy + Math.sin(a - 1.4) * r * .22); g.fill();
    }
    if (style === 'boucles') for (let n = 0; n < 11; n++) {
      const a = Math.PI * (1.05 + n * .09);
      rond({ x: t.x + Math.cos(a) * r * .92, y: t.y + Math.sin(a) * r * .92 }, r * .3, col(cheveux, 0, n % 2 ? 1 : 1.25));
    }
    if (style === 'chignon') { rond({ x: t.x, y: t.y - r * .55 }, r * .48, col(cheveux, 0, 1.1)); rond({ x: t.x, y: t.y - r * .62 }, r * .25, col(cheveux, 0, 1.3)); }
    if (style === 'meche') rond({ x: t.x + r * .1, y: t.y - r * .78 }, r * .7, col(cheveux, 0, 1.1), r * .3);
    // bandeau aux couleurs du joueur
    g.save(); g.beginPath(); g.arc(t.x, t.y, r * 1.06, 0, Math.PI * 2); g.clip();
    g.fillStyle = chemise; g.beginPath(); g.ellipse(t.x, t.y - r * .1, r * 1.1, r * .2, 0, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  const rendu = {
    etat: null,
    setPixelRatio() {}, shadowMap: {}, capabilities: { getMaxAnisotropy: () => 1 }, domElement: canvas,
    setSize(w_, h_) {
      W = w_; H = h_;
      const r = Math.min(devicePixelRatio || 1, 2);
      canvas.width = W * r; canvas.height = H * r; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      g.setTransform(r, 0, 0, r, 0, 0);
    },
    render() {
      camera.updateMatrixWorld();
      const e = rendu.etat; if (!e) return;
      decor(e.W.t);
      plateaux(e.plateaux);
      eclats(e.eclats);
      e.joueurs.slice().sort((a, b) => Math.abs(b.perso.position.x) - Math.abs(a.perso.position.x)).forEach((j) => personnage(j, e));
    },
  };
  return rendu;
}
