// BOOMIX · le site vitrine : ouverture, lama 3D qu'on fait tourner, scène « comment ça marche »,
// galerie des jeux qui défile à l'horizontale avec de vraies parties, confettis.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const souris = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const borne = (v, a, b) => Math.max(a, Math.min(b, v));
  const JEU = 'https://kingdream-digital.github.io/bull-trap/';
  const large = matchMedia('(min-width: 901px)');

  // ------------------------------------------------------------ confettis (une seule toile)
  const toile = $('#eclats'), cx = toile.getContext('2d');
  let parts = [], tourne = false;
  const COUL = ['#ff3fb4', '#8b3dff', '#36e3ff', '#ffc21a', '#ff7a1a', '#ffffff', '#7dff5a'];
  function taille() { const d = Math.min(devicePixelRatio || 1, 2); toile.width = innerWidth * d; toile.height = innerHeight * d; cx.setTransform(d, 0, 0, d, 0, 0); }
  taille(); addEventListener('resize', taille);
  function boum(x, y, n = 90, force = 1) {
    if (calme) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (4 + Math.random() * 9) * force;
      parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4 * force, r: Math.random() * Math.PI, vr: (Math.random() - .5) * .4,
        w: 6 + Math.random() * 8, h: 3 + Math.random() * 5, c: COUL[i % COUL.length], vie: 1, rond: Math.random() < .25 });
    }
    if (!tourne) { tourne = true; requestAnimationFrame(anime); }
  }
  function anime() {
    cx.clearRect(0, 0, innerWidth, innerHeight);
    parts = parts.filter(p => p.vie > 0 && p.y < innerHeight + 40);
    for (const p of parts) {
      p.vy += .32; p.vx *= .985; p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; p.vie -= .006;
      cx.save(); cx.globalAlpha = Math.min(1, p.vie * 2); cx.translate(p.x, p.y); cx.rotate(p.r); cx.fillStyle = p.c;
      if (p.rond) { cx.beginPath(); cx.arc(0, 0, p.h, 0, 7); cx.fill(); } else cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
      cx.restore();
    }
    if (parts.length) requestAnimationFrame(anime); else { tourne = false; cx.clearRect(0, 0, innerWidth, innerHeight); }
  }
  // les boutons « BOUM » : confettis, puis on ouvre le jeu
  $$('.boum').forEach(b => b.addEventListener('click', (e) => {
    const r = b.getBoundingClientRect(); boum(r.left + r.width / 2, r.top + r.height / 2, 120);
  }));

  // ------------------------------------------------------------ l'ouverture
  const ouv = $('#ouverture');
  if (calme || sessionStorage.getItem('boomix-vu')) ouv.remove();
  else {
    sessionStorage.setItem('boomix-vu', '1');
    const go = () => {
      ouv.classList.add('boum');
      setTimeout(() => { boum(innerWidth / 2, innerHeight / 2, 160, 1.3); }, 120);
      setTimeout(() => { ouv.classList.add('parti'); document.body.classList.add('pret'); }, 900);
      setTimeout(() => ouv.remove(), 2000);
    };
    const t0 = performance.now();
    const lance = () => setTimeout(go, Math.max(0, 900 - (performance.now() - t0)));
    if (document.readyState === 'complete') lance(); else addEventListener('load', lance, { once: true });
    setTimeout(() => ouv.isConnected && !ouv.classList.contains('boum') && go(), 3500);
    ouv.addEventListener('click', go, { once: true });
  }

  // ------------------------------------------------------------ apparitions
  const parents = new Map();
  $$('.rv').forEach(el => {
    const p = el.parentElement, i = parents.get(p) || 0; parents.set(p, i + 1);
    el.style.setProperty('--d', Math.min(i * .09, .6) + 's');
  });
  const voir = new IntersectionObserver((es) => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('vu'); voir.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: .12 });
  $$('.rv').forEach(el => voir.observe(el));

  // chiffres qui comptent
  const compte = new IntersectionObserver((es) => es.forEach(e => {
    if (!e.isIntersecting) return; compte.unobserve(e.target);
    const b = e.target, n = +b.dataset.n, t0 = performance.now(), d = 1100;
    if (calme) return;
    const pas = (t) => { const k = Math.min(1, (t - t0) / d), v = 1 - Math.pow(1 - k, 3); b.textContent = Math.round(n * v); if (k < 1) requestAnimationFrame(pas); };
    requestAnimationFrame(pas);
  }), { threshold: .6 });
  $$('.p-chiffres b').forEach(b => compte.observe(b));

  // la barre du haut se cache quand on descend
  let derY = scrollY; const barre = $('.barre');
  addEventListener('scroll', () => {
    const y = scrollY; barre.classList.toggle('cachee', y > derY && y > 300); derY = y;
  }, { passive: true });

  // ------------------------------------------------------------ le lama : le vrai dessin du logo, découpé en calques et animé
  // (mêmes calques que le lama de la télé : Jeux/pull-ball-trap/boomix/lama). Cadre : x 200 → 1000, y 0 → 640 du dessin d'origine.
  const LX = 200, LW = 800, LH = 640;
  const CALQUES = { corps: [200, 0, 800, 640], tete: [273, 6, 422, 486], oreilleG: [276, 55, 136, 170], oreilleD: [511, 6, 121, 170],
    pouce: [239, 353, 189, 249], tel: [687, 236, 285, 339], traitG: [805, 116, 80, 111], traitD: [861, 126, 123, 110], verres: [383, 181, 280, 148] };
  const PIVOTS = { perso: [592, 600], tete: [520, 470], oreilleG: [352, 200], oreilleD: [574, 146], pouce: [300, 588], tel: [905, 548], traitG: [838, 222], traitD: [876, 230] };
  const pcx = (v) => ((v - LX) / LW * 100).toFixed(3) + '%', pcy = (v) => (v / LH * 100).toFixed(3) + '%';
  function lamaDessin(parent) {
    const l = document.createElement('div'); l.className = 'lama';
    const place = (e, n) => { const [x, y, w, h] = CALQUES[n]; e.style.left = pcx(x); e.style.top = pcy(y); e.style.width = (w / LW * 100).toFixed(3) + '%'; e.style.height = (h / LH * 100).toFixed(3) + '%'; return e; };
    const img = (n) => { const e = document.createElement('img'); e.src = `img/lama2d/${n}.webp`; e.alt = ''; e.draggable = false; e.className = 'l-img'; return place(e, n); };
    const grp = (cls, p) => { const g = document.createElement('div'); g.className = 'l-g ' + cls; if (p) g.style.transformOrigin = `${pcx(p[0])} ${pcy(p[1])}`; return g; };
    const reflet = place(document.createElement('div'), 'verres'); reflet.className = 'l-reflet';
    reflet.style.webkitMaskImage = reflet.style.maskImage = 'url(img/lama2d/verres.webp)';
    const anim = grp('l-anim', [600, 640]), perso = grp('l-perso', PIVOTS.perso), regard = grp('l-regard', PIVOTS.tete), tete = grp('l-tete', PIVOTS.tete);
    const og = grp('l-oreilleG', PIVOTS.oreilleG); og.appendChild(img('oreilleG'));
    const od = grp('l-oreilleD', PIVOTS.oreilleD); od.appendChild(img('oreilleD'));
    tete.append(og, od, img('tete'), reflet); regard.appendChild(tete);
    const pouce = grp('l-pouce', PIVOTS.pouce); pouce.appendChild(img('pouce'));
    const tel = grp('l-tel', PIVOTS.tel); tel.appendChild(img('tel'));
    perso.append(img('corps'), regard, pouce, tel); anim.appendChild(perso);
    for (const n of ['traitG', 'traitD']) { const g = grp('l-trait l-' + n, PIVOTS[n]); g.appendChild(img(n)); anim.appendChild(g); }
    l.appendChild(anim); l.regard = regard;
    if (parent) parent.appendChild(l);
    return l;
  }
  function rejouer(l, cls, ms) { l.classList.remove(cls); void l.offsetWidth; l.classList.add(cls); clearTimeout(l['_' + cls]); l['_' + cls] = setTimeout(() => l.classList.remove(cls), ms); }

  // le grand lama du haut de page : il penche vers la souris, et saute de joie quand on le touche
  const zone = $('#lama'), lamaH = lamaDessin($('.l-flotte', zone));
  let sx = 0, sy = 0, hx = 0, hy = 0, hVisible = true;
  if (souris) addEventListener('pointermove', (e) => { sx = (e.clientX / innerWidth - .5) * 2; sy = (e.clientY / innerHeight - .5) * 2; }, { passive: true });
  zone.addEventListener('click', (e) => { rejouer(lamaH, 'joie', 1300); boum(e.clientX, e.clientY, 70, 1); zone.classList.add('touche'); });
  new IntersectionObserver(([e]) => { hVisible = e.isIntersecting; if (hVisible) requestAnimationFrame(suivreH); }, { threshold: 0 }).observe(zone);
  function suivreH() {
    hx += (sx - hx) * .07; hy += (sy - hy) * .07;
    lamaH.style.transform = `perspective(1400px) rotateY(${hx * 9}deg) rotateX(${-hy * 4}deg)`;
    lamaH.regard.style.transform = `rotate(${hx * 6}deg) translate(${hx * 1.5}%, ${hy}%)`;
    if (hVisible && !calme) requestAnimationFrame(suivreH);
  }
  requestAnimationFrame(suivreH);

  // ------------------------------------------------------------ le lama compagnon : il vous suit dans tout le site
  // Le même dessin que le héros (le lama du logo). Il passe la tête en bas de l'écran, se déplace d'une section à
  // l'autre en sautillant et en se penchant, regarde la souris, et commente ce que vous voyez.
  const compagnon = (() => {
    const cp = $('#compagnon'), corps = $('.cp-corps', cp), bulle = $('.cp-bulle', cp), lamaC = lamaDessin(corps);
    const rappel = $('#cpRappel');
    let x = .08, cibleX = .08, vx = 0, a = 0, cibleA = 0, visible = false, section = 'heros', jeuK = 0,
      saut = 0, parti = sessionStorage.getItem('boomix-lama-parti') === '1', derBulle = 0, minuteur = 0, attente = 0, mx = innerWidth / 2;
    const POS = { comment: .07, perso: .9, details: .07, mascotte: .93, jouer: .9, pied: .9 };
    const PHRASES = {
      comment: 'Suivez-moi, je vous fais visiter !',
      etapes: ['D\'abord, la télé. Le reste se passe sur votre téléphone.', 'L\'appareil photo, le code… et vous êtes dans la partie !',
        'Moi, c\'est sweat violet. Et vous ?', 'Votez bien… je ne dirai rien.', 'Et là, votre téléphone devient une manette !'],
      jeux: { totem: 'Gauche, droite, gauche… BONG ! Mauvais côté.', sumo: 'Ça glisse ! Et la banquise fond…', raft: 'PROUT-RAFTING… ne restez pas derrière la bouée.', laser: 'Cachez-vous bien, ils arrivent !', tennis: 'Balancez fort… mais tenez bien le téléphone !',
        pull: 'PULL ! … et BOUM, le plateau.', barillet: 'Clic… ouf. À qui le tour ?', peche: 'Chut… ça mord !', bowling: 'Les quilles ont des yeux. Et elles ont peur.' },
      collection: 'Neuf jeux ! Venez, je vous les montre.',
      perso: 'Toute l\'équipe est là. Il ne manque que le vôtre !',
      details: 'Les petits détails, c\'est mon rayon.',
      mascotte: 'Hé, c\'est moi, en grand !',
      jouer: 'Le bouton, c\'est juste là. On lance BOOMIX ?',
      clic: ['BOUM !', 'Encore !', 'Hop là !', 'Hé, ça chatouille !', 'Vous avez vu mes lunettes ?'],
    };
    function dit(texte, force) {
      const t = performance.now(); if (!texte || parti) return;
      clearTimeout(attente);
      if (!force && t - derBulle < 900) { attente = setTimeout(() => dit(texte, true), 900 - (t - derBulle)); return; }   // la dernière phrase gagne
      derBulle = t; bulle.textContent = texte; bulle.classList.remove('vu'); void bulle.offsetWidth; bulle.classList.add('vu');
      clearTimeout(minuteur); minuteur = setTimeout(() => bulle.classList.remove('vu'), 4200);
    }
    function aller(nom) {
      if (nom === section) return; section = nom;
      if (nom === 'heros') { visible = false; bulle.classList.remove('vu'); return; }
      visible = !parti;
      if (nom !== 'jeux') cibleX = POS[nom] ?? cibleX;
      if (nom === 'jeux') dit(PHRASES.collection, true);
      else if (nom !== 'comment') dit(PHRASES[nom]); else dit(PHRASES.comment, true);
      if (nom === 'mascotte' || nom === 'jouer') saut = 1;
    }
    const obs = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) aller(e.target.dataset.cp); }), { rootMargin: '-48% 0px -48% 0px' });
    [['.heros', 'heros'], ['#comment', 'comment'], ['#jeux', 'jeux'], ['#perso', 'perso'], ['#details', 'details'], ['#mascotte', 'mascotte'], ['#jouer', 'jouer'], ['.pied', 'pied']]
      .forEach(([s, n]) => { const el = $(s); if (el) { el.dataset.cp = n; obs.observe(el); } });
    addEventListener('pointermove', (e) => { mx = e.clientX; }, { passive: true });
    corps.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); corps.click(); } });
    corps.addEventListener('click', () => {
      rejouer(lamaC, 'joie', 1300); const r = corps.getBoundingClientRect(); boum(r.left + r.width / 2, r.top + r.height * .3, 50, .8);
      dit(PHRASES.clic[Math.floor(Math.random() * PHRASES.clic.length)], true);
    });
    $('.cp-ferme', cp).addEventListener('click', (e) => {
      e.stopPropagation(); dit('À tout à l\'heure !', true); parti = true; sessionStorage.setItem('boomix-lama-parti', '1');
      setTimeout(() => { visible = false; bulle.classList.remove('vu'); rappel.hidden = false; }, 1100);
    });
    rappel.addEventListener('click', () => {
      parti = false; sessionStorage.removeItem('boomix-lama-parti'); rappel.hidden = true; visible = section !== 'heros'; saut = 1;
      dit('Me revoilà !', true);
    });
    if (parti) rappel.hidden = false;
    let y = 1, t0 = performance.now();
    function boucle(t) {
      const dt = Math.min(50, t - t0) / 16.7; t0 = t;
      if (section === 'jeux' && large.matches) cibleX = .1 + jeuK * .8;
      const etroit = innerWidth < 700, xx = etroit ? Math.max(cibleX, .62) : cibleX;
      const ax = x; x += (xx - x) * (calme ? 1 : .045 * dt); vx = (x - ax) / Math.max(dt, .01);
      const marche = Math.abs(vx) > .0012;
      // il penche la tête vers où il va, sinon vers la souris (ou vers le bouton final)
      if (marche) cibleA = vx > 0 ? 10 : -10;
      else if (section === 'jouer' || section === 'pied') cibleA = -9;
      else if (souris) cibleA = borne((mx - x * innerWidth) / innerWidth * 30, -9, 9);
      else cibleA = 0;
      a += (cibleA - a) * .1 * dt;
      y += ((visible ? 0 : 1) - y) * .12 * dt;
      saut = Math.max(0, saut - .028 * dt);
      const hop = calme ? 0 : (marche ? Math.abs(Math.sin(t / 95)) * 14 : 0) + Math.sin(saut * Math.PI) * 60 * (saut > 0 ? 1 : 0);
      const ecrase = marche ? 1 + Math.sin(t / 95 * 2) * .03 : 1;
      cp.style.transform = `translate3d(calc(${x * 100}vw - 50%), ${y * 100}%, 0)`;
      corps.style.transform = `translateY(${-hop}px) scale(${2 - ecrase}, ${ecrase}) rotate(${(marche ? Math.sin(t / 190) * 4 : 0) + Math.max(-6, Math.min(6, vx * 900))}deg)`;
      lamaC.regard.style.transform = `rotate(${a}deg)`;
      cp.classList.toggle('droite', x > .55);
      requestAnimationFrame(boucle);
    }
    requestAnimationFrame(boucle);
    return {
      etape(i) { if (section === 'comment') dit(PHRASES.etapes[i]); },
      carte(id) { if (section === 'jeux' && id) dit(PHRASES.jeux[id]); },
      jeux(k) { jeuK = k; },
    };
  })();

  // ------------------------------------------------------------ comment ça marche : la télé et le téléphone suivent les étapes
  const etapes = $$('.c-etape'), tvs = $$('.tele-ecran .ecr'), tels = $$('.tel-ecran .ecr'), tel = $('.tel'), ondes = $('.c-ondes');
  let tvI = 0, telI = 0, courante = -1;
  function montrer(liste, idx, src, video) {
    const actif = liste.find(x => x.classList.contains('actif'));
    if (actif && (actif.getAttribute('src') || actif.dataset.src) === src) return idx;
    let el;
    if (video) el = liste.find(x => x.tagName === 'VIDEO');
    else { const imgs = liste.filter(x => x.tagName === 'IMG' && x !== actif); el = imgs[0]; }
    if (video) { if (el.getAttribute('src') !== src) el.src = src; el.play().catch(() => {}); }
    else { el.src = src; }
    const montre = () => { liste.forEach(x => x.classList.toggle('actif', x === el)); liste.forEach(x => { if (x.tagName === 'VIDEO' && x !== el) x.pause(); }); };
    if (!video && !el.complete) el.onload = montre; else montre();
    return idx;
  }
  function etape(i) {
    if (i === courante) return; courante = i;
    etapes.forEach((e, k) => e.classList.toggle('actif', k === i));
    const e = etapes[i], tv = e.dataset.tv, t = e.dataset.tel;
    montrer(tvs, i, tv, /\.mp4$/.test(tv));
    tel.classList.toggle('vu', !!t);
    if (t) montrer(tels, i, t, false);
    ondes.classList.toggle('vu', i === 1);
    compagnon.etape(i);
  }
  const obsEtapes = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) etape(etapes.indexOf(e.target)); }), { rootMargin: '-45% 0px -45% 0px' });
  etapes.forEach(e => obsEtapes.observe(e));
  etape(0);

  // ------------------------------------------------------------ les jeux
  const JEUX = [
    { id: 'totem', nom: 'TOTEM <em>VIKING</em>', c: '#ffc21a', acc: 'Un gros marteau, un totem de briques : le premier en bas gagne.',
      desc: 'Chaque brique montre une flèche : frappez du bon côté, à gauche ou à droite. Mauvais côté : BONG, étourdi. Le bouclier tient 2 coups, la glace 3, et la rune lance un sort à celui qui mène.', joueurs: '1 à 4 · l\'ordinateur complète', geste: 'Le téléphone : GAUCHE / DROITE' },
    { id: 'sumo', nom: 'SUMO <em>BANQUISE</em>', c: '#5fd6f7', acc: 'Sur une banquise qui fond, poussez les autres à l\'eau.',
      desc: 'La glace glisse, BOUM envoie valser ceux que vous touchez. Toutes les 9 secondes, CRAAAC : la banquise rétrécit. Le dernier encore dessus gagne la manche.', joueurs: '1 à 4 · l\'ordinateur complète', geste: 'Le téléphone : joystick + BOUM' },
    { id: 'raft', nom: 'PROUT-<em>RAFTING</em>', c: '#c6f05a', acc: 'Tous sur la même bouée, et c\'est vous le moteur.',
      desc: 'Faites glisser le gros bouton PROUT pour vous placer, touchez-le pour pousser la bouée. Une ronce, et tout le monde finit à l\'eau.', joueurs: '1 à 4 · en équipe', geste: 'Le téléphone : un bouton PROUT' },
    { id: 'laser', nom: 'ZONE <em>LASER</em>', c: '#ff3fb4', acc: 'Cachez-vous en secret… puis tout le monde apparaît d\'un coup.',
      desc: 'Joystick et bouton FEU. Les lasers rebondissent sur les murs, la zone rétrécit. Le dernier debout gagne la manche.', joueurs: '1 à 4 · l\'ordinateur complète', geste: 'Le téléphone : joystick + FEU' },
    { id: 'tennis', nom: '<em>TENNIS</em>', c: '#7dff5a', acc: 'Balancez le téléphone comme une raquette.',
      desc: 'Frappez tôt pour le croisé, tard pour la ligne, fort pour une balle qui fuse. En simple ou en double, sur un court central.', joueurs: '1 à 4 · simple ou double', geste: 'Le téléphone : une raquette' },
    { id: 'pull', nom: 'PULL <em>!</em>', c: '#ff7a1a', acc: 'Le ball-trap où votre téléphone sert de fusil.',
      desc: 'Visez en bougeant le téléphone, tirez, puis glissez les cartouches pour recharger. Un doublé rapporte un point de plus.', joueurs: '1 à 4', geste: 'Le téléphone : un fusil' },
    { id: 'barillet', nom: 'BARILLET', c: '#ff5a5a', acc: 'Autour de la table, chacun son tour : « Clic »… ou « PAN » ?',
      desc: 'Faites tourner le barillet du doigt, maintenez la détente et croisez les doigts. Le perdant finit sous les confettis et la peinture.', joueurs: '2 à 4 · autour de la table', geste: 'Le téléphone : le barillet' },
    { id: 'peche', nom: 'LA <em>PÊCHE</em>', c: '#36e3ff', acc: 'Lancez, ferrez, moulinez… sans casser la ligne.',
      desc: 'Un grand geste de canne pour lancer, un coup sec quand ça mord. Gardon, brochet, vieille botte ou poisson d\'or : le panier le plus lourd gagne.', joueurs: '1 à 4 · tous en même temps', geste: 'Le téléphone : une canne' },
    { id: 'bowling', nom: 'BOWLING <em>FOU</em>', c: '#b27bff', acc: 'Lancez du bout du doigt, sur une piste qui devient folle.',
      desc: 'Boule géante, quilles qui dansent, piste savonneuse, canard en plastique… Et les quilles ont des yeux : elles paniquent quand la boule arrive.', joueurs: '1 à 4 · à tour de rôle', geste: 'Le téléphone : la boule' },
  ];
  const rail = $('#rail');
  rail.innerHTML = JEUX.map(j => `
    <article class="jeu" data-jeu="${j.id}" style="--c:${j.c}">
      <div class="haut"><div class="vis">
        <img src="img/jeux/${j.id}.webp" alt="Affiche du jeu ${j.nom.replace(/<[^>]+>/g, '')}" loading="lazy">
        <video muted loop playsinline preload="none" data-src="video/${j.id}.mp4"></video>
        <span class="direct">VRAIE PARTIE</span>
      </div>
      <div class="tel-mini"><img src="img/ecrans/tel_${j.id}.webp" alt="La manette sur le téléphone" loading="lazy"></div></div>
      <div class="txt">
        <h3>${j.nom}</h3>
        <p class="acc">${j.acc}</p>
        <p class="desc">${j.desc}</p>
        <div class="tags"><span>${j.joueurs}</span><span class="geste">${j.geste}</span></div>
      </div>
    </article>`).join('');
  const cartes = $$('.jeu', rail);
  let survolee = null, centree = null;
  function jouer(carte, oui) {
    const v = $('video', carte);
    if (oui) { if (!v.src) v.src = v.dataset.src; v.play().then(() => carte.classList.add('joue')).catch(() => {}); }
    else { v.pause(); carte.classList.remove('joue'); }
  }
  function majLecture() { const qui = survolee || centree; cartes.forEach(c => jouer(c, c === qui)); if (qui) compagnon.carte(qui.dataset.jeu); }
  cartes.forEach(c => {
    if (souris) {
      c.addEventListener('pointerenter', () => { survolee = c; majLecture(); });
      c.addEventListener('pointerleave', () => { survolee = null; c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); majLecture(); });
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        c.style.setProperty('--ry', (x * 10) + 'deg'); c.style.setProperty('--rx', (-y * 8) + 'deg');
      });
    }
  });
  // défilement horizontal : la section reste collée, les cartes glissent
  const sect = $('#jeux'), prog = $('#jProg');
  let course = 0;
  function mesure() {
    if (!large.matches) { sect.style.removeProperty('--hauteur'); rail.style.transform = ''; return; }
    course = Math.max(0, rail.scrollWidth - innerWidth);
    sect.style.setProperty('--hauteur', (innerHeight + course * 1.1) + 'px');
    defile();
  }
  function defile() {
    if (large.matches) {
      const r = sect.getBoundingClientRect(), total = sect.offsetHeight - innerHeight;
      const k = borne(-r.top / Math.max(1, total), 0, 1);
      rail.style.transform = `translate3d(${-k * course}px,0,0)`; prog.style.transform = `scaleX(${k})`; compagnon.jeux(k);
      if (r.top < innerHeight && r.bottom > 0) {
        let best = null, d = 1e9;
        cartes.forEach(c => { const b = c.getBoundingClientRect(), m = Math.abs(b.left + b.width / 2 - innerWidth / 2); if (m < d) { d = m; best = c; } });
        if (best !== centree) { centree = best; majLecture(); }
      } else if (centree) { centree = null; majLecture(); }
    }
  }
  addEventListener('scroll', defile, { passive: true });
  addEventListener('resize', mesure); large.addEventListener('change', mesure);
  addEventListener('load', mesure); mesure();
  // sur téléphone : la carte à l'écran joue sa partie
  const obsCartes = new IntersectionObserver((es) => es.forEach(e => {
    if (large.matches) return;
    if (e.isIntersecting) { centree = e.target; majLecture(); } else if (centree === e.target) { centree = null; majLecture(); }
  }), { threshold: .65 });
  cartes.forEach(c => obsCartes.observe(c));

  // ------------------------------------------------------------ copier / envoyer le lien
  const copier = $('#copier'), partager = $('#partager');
  copier.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(JEU); copier.textContent = 'Copié !'; copier.classList.add('ok'); }
    catch { copier.textContent = JEU; }
    setTimeout(() => { copier.textContent = 'Copier'; copier.classList.remove('ok'); }, 2200);
  });
  if (navigator.share) {
    partager.hidden = false;
    partager.addEventListener('click', () => navigator.share({ title: 'BOOMIX', text: 'Ce soir on joue à BOOMIX : votre téléphone devient une manette !', url: JEU }).catch(() => {}));
  }
})();
