// BOOMIX : le lama animé (dessin du logo découpé en calques, animé en CSS).
// Utilisable sur la télé et sur le téléphone, sans WebGL :
//   const l = BoomixLama.creer(conteneur);
//   BoomixLama.joie(l);   // un saut de joie (arrivée d'un joueur, victoire…)
//   BoomixLama.boum(l);   // apparition explosive
(() => {
  const V = 2;
  const W = 1185, H = 1024;
  // [x, y, largeur, hauteur] en pixels du dessin d'origine (voir boomix/lama/meta.json)
  const C = {
    tete: [273, 6, 422, 486], oreilleG: [276, 55, 136, 170], oreilleD: [511, 6, 121, 170],
    pouce: [239, 353, 189, 249], tel: [687, 236, 285, 339], jauneG: [65, 501, 99, 117],
    roseG: [3, 567, 129, 59], cyanD: [1018, 480, 127, 106], roseD: [1074, 538, 105, 74],
    traitG: [805, 116, 80, 111], traitD: [861, 126, 123, 110], mot: [33, 545, 1152, 479],
    corps: [4, 132, 1181, 892], verres: [383, 181, 280, 148], lettres: [45, 564, 1087, 405],
  };
  // pivots (pixels du dessin) : là où chaque morceau tourne
  const PIVOT = {
    perso: [592, 600], tete: [520, 470], oreilleG: [352, 200], oreilleD: [574, 146],
    pouce: [300, 588], tel: [905, 548], traitG: [838, 222], traitD: [876, 230],
    jauneG: [142, 602], roseG: [122, 604], cyanD: [1040, 572], roseD: [1088, 578],
  };
  const pc = (v, t) => (v / t * 100).toFixed(3) + '%';
  const racine = (() => { const s = document.currentScript && document.currentScript.src; return s ? s.replace(/lama\.js.*$/, '') : 'boomix/'; })();
  const url = (n) => `${racine}lama/${n}.webp?v=${V}`;

  function img(n) {
    const [x, y, w, h] = C[n], e = document.createElement('img');
    e.src = url(n); e.alt = ''; e.draggable = false; e.className = 'l-img';
    e.style.cssText = `left:${pc(x, W)};top:${pc(y, H)};width:${pc(w, W)};height:${pc(h, H)}`;
    return e;
  }
  function groupe(cls, pivot) {
    const g = document.createElement('div'); g.className = 'l-g ' + cls;
    if (pivot) g.style.transformOrigin = `${pc(pivot[0], W)} ${pc(pivot[1], H)}`;
    return g;
  }
  function reflet(n, cls) {
    const [x, y, w, h] = C[n], r = document.createElement('div');
    r.className = 'l-reflet ' + cls;
    r.style.cssText = `left:${pc(x, W)};top:${pc(y, H)};width:${pc(w, W)};height:${pc(h, H)};` +
      `-webkit-mask-image:url(${url(n)});mask-image:url(${url(n)})`;
    return r;
  }

  function creer(parent, opt = {}) {
    const l = document.createElement('div');
    l.className = 'lama';
    l.setAttribute('role', 'img'); l.setAttribute('aria-label', opt.label || 'BOOMIX : le lama, votre téléphone devient une manette !');
    const anim = groupe('l-anim', [592, 1024]);          // sauts et apparitions
    const perso = groupe('l-perso', PIVOT.perso);       // respiration
    perso.appendChild(img('corps'));
    const tete = groupe('l-tete', PIVOT.tete);
    const og = groupe('l-oreilleG', PIVOT.oreilleG); og.appendChild(img('oreilleG'));
    const od = groupe('l-oreilleD', PIVOT.oreilleD); od.appendChild(img('oreilleD'));
    tete.append(og, od, img('tete'), reflet('verres', 'l-verres'));
    const pouce = groupe('l-pouce', PIVOT.pouce); pouce.appendChild(img('pouce'));
    const tel = groupe('l-tel', PIVOT.tel); tel.appendChild(img('tel'));
    perso.append(tete, pouce, tel);
    anim.appendChild(perso);
    for (const n of ['traitG', 'traitD']) { const g = groupe('l-trait l-' + n, PIVOT[n]); g.appendChild(img(n)); anim.appendChild(g); }
    anim.appendChild(img('mot'));
    anim.appendChild(reflet('lettres', 'l-brillant'));
    for (const n of ['jauneG', 'roseG', 'cyanD', 'roseD']) { const g = groupe('l-eclat l-' + n, PIVOT[n]); g.appendChild(img(n)); anim.appendChild(g); }
    l.appendChild(anim);
    if (parent) parent.appendChild(l);
    return l;
  }
  function rejouer(l, cls, ms) {
    if (!l) return;
    l.classList.remove(cls); void l.offsetWidth; l.classList.add(cls);
    clearTimeout(l['_t' + cls]); l['_t' + cls] = setTimeout(() => l.classList.remove(cls), ms);
  }
  window.BoomixLama = {
    creer,
    joie: (l) => rejouer(l, 'joie', 1300),
    boum: (l) => rejouer(l, 'boum', 1100),
  };
})();
