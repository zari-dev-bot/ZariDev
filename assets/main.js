gsap.registerPlugin(ScrollTrigger, SplitText);
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const K = window.Constellation;

/* ---------- Défilement ---------- */
let lenis;
if (!reduce) {
  lenis = new Lenis({ lerp: .1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(t => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
let jumping = false, nextJump = null;
const goTo = y => {
  if (jumping) { nextJump = y; return; }              // clic pendant un saut : on y va juste après
  lenis?.resize();                                  // clic juste après le chargement : la hauteur de page doit être à jour
  if (typeof y !== 'number') y = (y.closest('.pin-spacer') || y).getBoundingClientRect().top + scrollY;
  if (!lenis) return scrollTo(0, y);
  const from = lenis.scroll, d = Math.abs(y - from) / innerHeight, smooth = t => -(Math.cos(Math.PI * t) - 1) / 2;
  if (d <= 2.5) return lenis.scrollTo(y, { duration: 1 + d * .35, easing: smooth });
  // Loin : le texte s'efface, les particules se transforment directement en la forme d'arrivée, le nouveau texte apparaît
  const page = $('main'); jumping = true; K?.hold(); Sound.leap();
  gsap.to(page, { opacity: 0, duration: .35, ease: 'sine.in', overwrite: true, onComplete: () => {
    K?.warp(1.5);
    lenis.scrollTo(y, { immediate: true, force: true });
    gsap.to(page, { opacity: 1, duration: .9, delay: .45, ease: 'sine.out' });
    gsap.delayedCall(1.6, () => { jumping = false; if (nextJump !== null) { const n = nextJump; nextJump = null; goTo(n); } });
  } });
};

document.addEventListener('click', e => {
  const a = e.target.closest('a'); if (!a) return;
  const id = a.getAttribute('href'); if (!id?.startsWith('#') || a.matches('.skip')) return;
  e.preventDefault(); history.replaceState(null, '', id);
  if (a.dataset.cat) Gallery.filter(a.dataset.cat);
  goTo(id === '#top' ? 0 : $(id));
});

/* ---------- Lettres qui roulent ---------- */
$$('.roll').forEach(el => {
  const text = el.textContent.trim(); el.setAttribute('aria-label', text);
  el.innerHTML = [...text].map((c, i) => `<span class="r" aria-hidden="true"><i style="--i:${i}" data-c="${c}">${c}</i></span>`).join('');
});

/* ---------- Logo : au clic, le Z finit de se désintégrer puis se reforme ---------- */
if (!reduce) {
  const svg = $('.logo svg'), body = $('g > path', svg), bits = $('.e', svg), facets = svg.lastElementChild;
  const make = (tag, at) => { const el = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) el.setAttribute(k, at[k]); return el; };
  // Le Z plein, découpé en bandes de triangles : [points du haut, hauteur, points du bas, hauteur]
  const box = make('g', { stroke: body.parentNode.getAttribute('fill'), 'stroke-width': .5, opacity: 0 });
  [[[3, 15, 28, 42], 8, [3, 17, 32, 48], 21], [[27, 37.5, 48], 21, [15, 27, 39], 32], [[15, 27, 39], 32, [3, 16.5, 30], 43], [[3, 16, 30, 44], 43, [3, 18, 34, 50], 56]].forEach(([p, y, q, z]) => {
    for (let i = 0; i < p.length - 1; i++) for (const t of [[p[i], y, p[i + 1], y, q[i], z], [p[i + 1], y, q[i + 1], z, q[i], z]]) box.append(make('path', { d: `M${t.join(' ')}z` }));
  });
  body.after(box);
  // Les éclats déjà détachés sont emballés, pour garder leur mouvement au survol
  const loose = $$('path', bits).map(p => { const g = make('g', {}); p.replaceWith(g); g.append(p); return g; });
  const mid = el => { const b = el.getBBox(); return b.x + b.width / 2; };
  const all = [...loose, ...box.children].map(el => [el, mid(el)]).sort((a, b) => b[1] - a[1]).map(a => a[0]), n = all.length;
  const R = gsap.utils.random; let tl;
  $('.logo').addEventListener('click', () => {
    if (tl?.isActive()) return;
    Sound.shatter(-.8, 1.7);
    tl = gsap.timeline()
      .set(box, { opacity: 1 }).set(body, { opacity: 0 }).to(facets, { opacity: 0, duration: .2 }, 0)
      // Départ : de la droite vers la gauche, dans le sens des éclats
      .to(all, { x: () => R(38, 95), y: () => R(-34, 16), rotation: () => R(-120, 120), scale: () => R(.15, .45), opacity: 0, transformOrigin: '50% 50%', duration: .95, ease: 'power2.in', stagger: .5 / n }, 0)
      // Retour : de la gauche vers la droite
      .to(all.slice().reverse(), { x: 0, y: 0, rotation: 0, scale: 1, opacity: 1, duration: 1.1, ease: 'power3.out', stagger: .55 / n }, '+=.2')
      .to(facets, { opacity: .16, duration: .4 }, '-=.4')
      .set(body, { opacity: 1 }).set(box, { opacity: 0 });
  });
}

// Lettres proches de la souris : elles se soulèvent et changent de couleur (titres et phrase d'entrée)
const ramp = gsap.utils.interpolate(['#ffffff', '#4c86ff', '#8fd0ff']);
const lift = (h, chars) => {
  let key = -1;
  h.addEventListener('pointermove', e => {
    if (!h.ready) return;
    const R = parseFloat(getComputedStyle(h).fontSize) * 1.5;
    const mid = chars.map(c => { const r = c.parentElement.getBoundingClientRect(); return [r.left + c.offsetLeft + c.offsetWidth / 2, r.top + r.height / 2]; });
    // Un petit son à chaque lettre survolée
    const at = mid.reduce((b, m, i) => Math.hypot(m[0] - e.clientX, m[1] - e.clientY) < Math.hypot(mid[b][0] - e.clientX, mid[b][1] - e.clientY) ? i : b, 0); if (at !== key) { key = at; Sound.hover('letter', at % 12, e.clientX / innerWidth * 2 - 1); }
    chars.forEach((c, i) => {
      const dx = mid[i][0] - e.clientX, k = Math.max(0, 1 - Math.hypot(dx, mid[i][1] - e.clientY) / R);
      gsap.to(c, { y: -k * R * .2, rotation: dx / R * k * 18, color: ramp(Math.min(1, k * 1.15)), duration: .35, ease: 'power3.out', overwrite: 'auto' });
    });
  });
  h.addEventListener('pointerleave', () => {
    key = -1;
    if (h.ready) gsap.to(chars, { y: 0, rotation: 0, color: '#ffffff', duration: .9, ease: 'elastic.out(1,.45)', stagger: { each: .008, from: 'random' }, overwrite: 'auto' });
  });
};

/* ---------- Entrée : « Clique pour entrer », une fois par visite ---------- */
// Pas d'entrée si on arrive par un lien vers une section, si on recharge la page, ou si les animations sont réduites
let entered = Promise.resolve();
// La phrase se défait en triangles à partir du clic, et ils rejoignent ceux qui forment le personnage
const crumble = (door, words, chars, from) => {
  const cv = document.createElement('canvas'), c = cv.getContext('2d'), d = Math.min(devicePixelRatio, 1.5), W = innerWidth, H = innerHeight, rnd = gsap.utils.random;
  cv.width = W * d; cv.height = H * d; cv.className = 'crumble';
  // On redessine chaque lettre là où elle est, puis on lit ses pixels
  const cs = getComputedStyle(words), box = words.getBoundingClientRect(), size = parseFloat(cs.fontSize);
  const w = Math.ceil(box.width), h = Math.ceil(box.height), q = Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  q.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`; q.fillStyle = '#fff'; q.translate(-box.left, -box.top);
  chars.forEach(ch => {
    const r = ch.parentElement.getBoundingClientRect(), m = q.measureText(ch.textContent), up = m.fontBoundingBoxAscent;
    q.fillText(ch.textContent, r.left + ch.offsetLeft, r.top + (r.height - up - m.fontBoundingBoxDescent) / 2 + up + gsap.getProperty(ch, 'y'));
  });
  const px = q.getImageData(0, 0, w, h).data;
  const step = Math.max(1.4, size / (fine ? 21 : 15)), [cx, cy] = K.center(), bits = [], far = Math.max(1, box.width);
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const X = x + rnd(0, step), Y = y + rnd(0, step); if (!(px[((Y | 0) * w + (X | 0)) * 4 + 3] > 110)) continue;
    const sx = box.left + X, sy = box.top + Y, a = rnd(0, 6.28), g = rnd(.04, .15) * Math.min(W, H);
    bits.push({ sx, sy, mx: sx + Math.cos(a) * g * 1.5, my: sy + Math.sin(a) * g - H * .05, ex: cx * W + (rnd(-1, 1) + rnd(-1, 1)) * W * (fine ? .1 : .2), ey: cy * H + (rnd(-1, 1) + rnd(-1, 1)) * H * .09,
      at: Math.abs(sx - from) / far * .5 + rnd(0, .12), len: rnd(1.1, 1.6), r: step * rnd(.6, .95), big: fine ? rnd(2.4, 5.2) : rnd(1.3, 2.4), a, turn: rnd(-2, 2), tint: rnd(0, 3) | 0 });
  }
  door.after(cv);
  gsap.to(chars, { opacity: 0, duration: .2, delay: i => { const r = chars[i].getBoundingClientRect(); return Math.abs(r.left + r.width / 2 - from) / far * .5; }, ease: 'none' });
  gsap.to(words, { '--veil': 0, duration: .5 });
  const inks = [['#ffffff', '#2f6bff'], ['#ffffff', '#4c9dff'], ['#ffffff', '#8fd0ff']].map(p => { const f = gsap.utils.interpolate(...p); return [0, .2, .4, .6, .8, 1].map(f); });
  const state = { t: 0 };
  gsap.to(state, { t: 2.3, duration: 2.3, ease: 'none', onUpdate: () => {
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H);
    for (const b of bits) {
      const u = (state.t - b.at) / b.len; if (u >= 1) continue;
      const v = Math.max(0, u), k = (1 - Math.cos(Math.PI * v)) / 2, q = 1 - k, x = q * q * b.sx + 2 * q * k * b.mx + k * k * b.ex, y = q * q * b.sy + 2 * q * k * b.my + k * k * b.ey, r = b.r + (b.big - b.r) * Math.min(1, v * 1.6), a = b.a + b.turn * k;
      c.globalAlpha = Math.min(1, Math.min(state.t - b.at + .2, .2) * 5) * Math.min(1, (1 - v) * 7); if (c.globalAlpha <= 0 || u < -.25) continue;
      c.fillStyle = inks[b.tint][Math.min(5, v * 14 | 0)]; c.beginPath();
      for (let i = 0; i < 3; i++) c.lineTo(x + Math.cos(a + i * 2.0944) * r, y + Math.sin(a + i * 2.0944) * r);
      c.fill();
    }
  }, onComplete: () => { cv.remove(); door.remove(); } });
};
const gate = (() => { try { return !!K && !reduce && location.hash.length < 2 && !sessionStorage.getItem('entre'); } catch { return false; } })();
if (gate) entered = new Promise(go => {
  const door = $('#enter'), root = document.documentElement, behind = $$('main, .nav, .skip');
  if (!fine) door.textContent = root.lang === 'en' ? 'Tap to enter' : 'Appuie pour entrer';
  const words = document.createElement('span'); words.textContent = door.textContent; door.setAttribute('aria-label', door.textContent); door.replaceChildren(words);
  root.classList.add('gate'); behind.forEach(e => { e.inert = true; }); door.hidden = false; lenis?.stop();
  const chars = new SplitText(words, { type: 'words,chars', aria: 'none' }).chars, show = gsap.from(chars, { opacity: 0, duration: 1.1, ease: 'sine.out', stagger: { each: .035, from: 'center' }, delay: .3 });
  if (fine) { words.ready = true; lift(words, chars); }
  let open = false;
  const enter = e => {
    if (open) return; open = true;
    try { sessionStorage.setItem('entre', '1'); } catch {}
    removeEventListener('keydown', key); show.progress(1); door.style.pointerEvents = 'none';
    root.classList.remove('gate'); behind.forEach(e => { e.inert = false; }); lenis?.start();
    words.ready = false; crumble(door, words, chars, e?.detail ? e.clientX : innerWidth / 2); go();
  };
  const key = e => { if (!['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'Escape'].includes(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); enter(); } };
  door.addEventListener('click', enter); addEventListener('keydown', key);
});

/* ---------- Constellation ---------- */
if (K) {
  K.setStages($$('[data-stage]'));
  K.state.still = reduce;
  // Explosion de la section VFX : l'onde de choc secoue le texte
  const hit = $('[data-stage="vortex"] .wrap');
  if (!reduce) K.state.onBoom = () => gsap.timeline().fromTo(hit, { x: 0, y: 0, rotation: 0 }, { x: -26, y: 6, rotation: -.7, duration: .09, delay: .12, ease: 'power2.out' }).to(hit, { x: 0, y: 0, rotation: 0, duration: 1.3, ease: 'elastic.out(1,.28)' });
  if (reduce) K.state.intro = 1; else entered.then(() => gsap.to(K.state, { intro: 1, duration: 2.6, ease: 'none', delay: .1 }));
  gsap.ticker.add(t => { K.state.vel = lenis ? lenis.velocity : 0; K.frame(t); });
  // Sons (voir sound.js) : ils suivent le trou noir, le défilement et les animations
  if (!reduce) { Sound.button($('#sound')); gsap.ticker.add((t, ms) => Sound.frame(K, Math.min(.05, ms / 1000))); }
  if (fine && !reduce) {
    addEventListener('pointermove', e => { const m = [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2]; K.state.mouse = m; K.state.look = m; });
    document.documentElement.addEventListener('pointerleave', () => { K.state.mouse = [9, 9]; });
  }
} else $('#reset').hidden = true;

// Le personnage se disloque puis se recompose
let breaking;
const breakAvatar = () => {
  if (!K || !['avatar', 'wave'].includes(K.stage()) || breaking?.isActive()) return;
  Sound.shatter(K.center()[0] * 2 - 1, 1.35, 16);
  breaking = gsap.timeline()
    .to(K.state, { break: 1, duration: reduce ? .01 : .9, ease: 'expo.out' })
    .to(K.state, { break: 0, duration: reduce ? .01 : 1.1, ease: 'back.out(1.3)' }, '+=.45');
};
$('#reset').addEventListener('click', breakAvatar);
// Appui long dans le vide : un mini trou noir s'ouvre sous la souris ou le doigt, et explose quand on relâche (voir HOLE dans constellation.js)
let gathered = false;   // vrai si le clic qui arrive est la fin d'un appui long
if (K && !reduce) {
  const root = document.documentElement, at = e => [e.clientX / innerWidth * 2 - 1, 1 - e.clientY / K.state.tall * 2];
  let id = null, spot, timer;
  const drop = () => { clearTimeout(timer); id = null; K.state.grab = null; root.classList.remove('hold'); };
  addEventListener('pointerdown', e => {
    gathered = false;
    if (id !== null || e.button || !e.isPrimary || e.clientX >= root.clientWidth || e.target.closest?.('a,button,input,label,dialog,video,img,h1,h2,h3,p,li,.level,.nav')) return;
    id = e.pointerId; spot = at(e); root.classList.add('hold');
    // Au doigt on attend un peu plus, pour ne pas gêner le défilement
    timer = setTimeout(() => { gathered = true; K.state.grab = spot; }, e.pointerType === 'mouse' ? 170 : 280);
  });
  addEventListener('pointermove', e => { if (e.pointerId !== id) return; spot = at(e); if (K.state.grab) K.state.grab = spot; });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (e.pointerId === id) drop(); });
  addEventListener('blur', drop); document.addEventListener('visibilitychange', drop);
}
addEventListener('click', e => {
  if (gathered) { gathered = false; return; }
  if (!K || e.target.closest('a,button,h1,h2,p')) return;
  const [cx, cy] = K.center();
  if (Math.abs(e.clientX / innerWidth - cx) < .2 && Math.abs(e.clientY / innerHeight - cy) < .4) breakAvatar();
});
const pulse = v => K && !reduce && gsap.to(K.state, { pulse: v, duration: .5, overwrite: 'auto' });
$$('.level, .btn').forEach(el => { el.addEventListener('pointerenter', () => pulse(1)); el.addEventListener('pointerleave', () => pulse(0)); });

/* ---------- Tout ce qui dépend de la police ---------- */
document.fonts.ready.then(() => {
  const nav = $('#nav'), splits = new Map();
  // Souffle du trou noir : le personnage éclate, les titres partent lettre par lettre, le reste bloc par bloc, puis tout revient
  if (K && !reduce) K.state.onBang = (nx, ny, f) => {
    Sound.blast(nx, f);
    if (['avatar', 'wave'].includes(K.stage())) {
      breaking?.kill(); breaking = gsap.timeline().to(K.state, { break: .35 + f * 1.15, duration: 1.1, ease: 'expo.out' }).to(K.state, { break: 0, duration: 1.7, ease: 'power3.inOut' }, '+=.2');
    }
    const cx = (nx + 1) / 2 * innerWidth, cy = (1 - ny) / 2 * K.state.tall, all = [];
    splits.forEach((chars, h) => { const r = h.getBoundingClientRect(); if (r.bottom > 0 && r.top < innerHeight) chars.forEach(c => all.push([c, 1])); });
    $$('.logo, .nav nav a, .sound, .hero-copy > *, .reset, #manifesto > *, .skill .col > :not(h2), .intro p, .shot, .meta, .filters > *, .marquee li, .contact .wrap > p, .contact .actions > *, footer > *, #how > *').forEach(e => all.push([e, 0]));
    // On mesure tout, puis on anime tout
    all.map(([e, letter]) => [e, letter, e.getBoundingClientRect()]).forEach(([e, letter, r]) => {
      if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return;
      const dx = r.x + r.width / 2 - cx, dy = r.y + r.height / 2 - cy, d = Math.hypot(dx, dy) || 1, far = f * f * 420 * Math.exp(-d / innerWidth) * gsap.utils.random(.65, 1.35) + 14;
      let x = dx / d * far, y = dy / d * far; const turn = gsap.utils.random(-1, 1) * f * (letter ? 75 : 9);
      const end = e.closest('.contact'); if (end) y = Math.min(y, Math.max(0, end.getBoundingClientRect().bottom - r.bottom - 6));   // ne pas allonger la page
      const out = k => ({ translate: `${x * k}px ${y * k}px`, rotate: `${turn * k}deg` });
      e.animate([{ ...out(0), easing: 'cubic-bezier(.08,.75,.2,1)' }, { ...out(1), offset: .36, easing: 'cubic-bezier(.7,0,.15,1)' }, out(0)], { duration: 1700 + f * 1500, delay: d / 2.6, composite: 'add' });
    });
  };

  if (!reduce) {
    $$('[data-near]').forEach(h => splits.set(h, new SplitText(h, { type: 'words,chars' }).chars));

    // Accueil : les lettres tombent et s'empilent comme des blocs
    const hero = $('.hero h1');
    // Si la sécurité de index.html a déjà affiché le texte, on ne le cache pas pour l'animer
    if (!gate && !document.documentElement.classList.contains('wait')) hero.ready = true;
    else { const fall = gsap.timeline({ paused: true, delay: .25 })
      .from(splits.get(hero), { y: () => -innerHeight * gsap.utils.random(.5, .9), rotation: () => gsap.utils.random(-50, 50), opacity: 0, duration: 1.15, ease: 'bounce.out', stagger: .028 })
      .from('.hero-copy > *, .reset', { opacity: 0, y: 24, duration: 1, ease: 'expo.out', stagger: .1 }, 1.1)
      .from('.logo, .nav nav', { opacity: 0, duration: .8 }, 1.1)
      .add(() => { hero.ready = true; }); entered.then(() => fall.restart(true)); }
    document.documentElement.classList.remove('wait');   // les lettres sont en place hors de vue : on peut montrer la page
    gsap.to(hero, { yPercent: -45, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

    // Manifeste : la vague des titres traverse le texte au scroll, lettre par lettre
    const man = $('#manifesto'), read = man.cloneNode(true);
    read.removeAttribute('id'); read.className = 'sr'; man.before(read); man.setAttribute('aria-hidden', 'true');
    const letters = new SplitText(man, { type: 'words,chars', aria: 'none' }).chars, last = [];
    const HEAD = 5, TAIL = 16, front = { at: -HEAD };   // longueur de la vague, en lettres : devant, derrière
    let said = 0;
    const surf = () => { const w = Math.floor(front.at / 6); if (w !== said) { said = w; if (w >= 0 && w * 6 < letters.length) Sound.word(w); } letters.forEach((c, i) => {
      const d = gsap.utils.clamp(-HEAD, TAIL, front.at - i);
      if (last[i] === d) return;
      last[i] = d;
      const t = d < 0 ? 1 + d / HEAD : 1 - d / TAIL, k = t * t * (3 - 2 * t);
      c.style.transform = k ? `translateY(${-.34 * k}em) rotate(${(d < 0 ? 1 : -1) * k * (1 - k) * 40}deg)` : '';
      c.style.color = ramp(Math.min(1, k * 1.15));
      c.style.opacity = d < 0 ? .12 + .88 * k : 1;
    }); };
    surf();
    gsap.to(front, { at: letters.length + TAIL, ease: 'none', onUpdate: surf, scrollTrigger: { trigger: '.manifesto', start: 'top 45%', end: 'bottom 115%', scrub: .5 } });

    // Chaque titre entre avec un geste lié à son sujet
    const enter = {
      type: { opacity: 0, duration: .01, stagger: .045 },
      jump: { y: -160, opacity: 0, rotation: () => gsap.utils.random(-25, 25), duration: 1, ease: 'bounce.out', stagger: .025 },
      rise: { scaleY: 0, transformOrigin: '50% 100%', duration: .9, ease: 'expo.out', stagger: { each: .03, from: 'center' } },
      swirl: { scale: 0, rotation: 360, x: () => gsap.utils.random(-300, 300), y: () => gsap.utils.random(-200, 200), duration: 1.1, ease: 'expo.out', stagger: .05 },
      draw: { x: -90, skewX: 40, opacity: 0, duration: .9, ease: 'expo.out', stagger: .06 },
      pop: { scale: 0, duration: .7, ease: 'back.out(2.4)', stagger: { each: .02, from: 'random' } }
    };
    $$('[data-enter]').forEach(h => {
      const sec = h.closest('section');
      gsap.timeline({ scrollTrigger: { trigger: h, start: () => innerWidth < 900 && h.closest('.skill') ? 'top 92%' : 'top 72%', toggleActions: 'play none none reverse' }, onStart: () => { h.ready = false; Sound.title(splits.get(h).length, enter[h.dataset.enter].stagger.each || enter[h.dataset.enter].stagger); }, onComplete: () => { h.ready = true; } })
        .from(splits.get(h), enter[h.dataset.enter])
        .from($$('.body, .level, .see, .actions', sec), { opacity: 0, x: sec.matches('.right') ? 60 : -60, duration: .9, ease: 'expo.out', stagger: .09 }, .35);
    });

    // Niveau : les triangles s'allument un par un pendant que le pourcentage monte
    $$('.level').forEach(l => {
      const max = +l.dataset.level, num = $('b', l), tris = $$('.tris i', l), o = { v: 0 }; let lit = 0;
      num.textContent = '0 %'; tris.forEach(t => t.classList.remove('on'));
      gsap.to(o, { v: max, duration: 1.5, ease: 'power2.out', delay: .35, scrollTrigger: { trigger: l, start: () => innerWidth < 900 ? 'top 95%' : 'top 80%', toggleActions: 'play none none reset' },
        onUpdate: () => { num.textContent = Math.round(o.v) + ' %'; tris.forEach((t, i) => t.classList.toggle('on', i < Math.round(o.v / 5))); const n = Math.round(o.v / 5); if (n > lit) Sound.tri(n / 20, n / 20 - .5); lit = n; } });
    });
  }

  // Sur mobile, le texte de la section UI s'efface avant que le script Luau s'écrive au même endroit
  if (!reduce) gsap.matchMedia().add('(max-width:899px)', () => {
    gsap.fromTo('[data-stage="ui"] .col', { opacity: 1 }, { opacity: 0, ease: 'none', immediateRender: false, scrollTrigger: { trigger: '[data-stage="code"]', start: 'top 55%', end: 'top 36%', scrub: true } });
  });

  Gallery.init({ lenis, goTo, K, reduce, fine });

  /* ---------- Bandeaux ---------- */
  if (!reduce) $$('.marquee').forEach(m => {
    const ul = $('ul', m), n = Math.ceil(innerWidth * 2 / ul.offsetWidth) + 1;
    for (let i = 0; i < n; i++) { const c = ul.cloneNode(true); c.setAttribute('aria-hidden', 'true'); m.append(c); }
    const dir = +m.dataset.dir; let x = 0, hover = 1, hv = 1, skew = 0;
    m.addEventListener('pointerenter', () => { hover = .15; }); m.addEventListener('pointerleave', () => { hover = 1; });
    gsap.ticker.add((t, ms) => {
      const r = m.getBoundingClientRect(); if (r.top > innerHeight || r.bottom < 0) return;
      const v = lenis.velocity; hv += (hover - hv) * .08; skew += (gsap.utils.clamp(-14, 14, v * .35) - skew) * .1;
      x = gsap.utils.wrap(-ul.offsetWidth, 0, x - dir * hv * (Math.min(ms, 50) * .09 + Math.abs(v) * .8));
      m.style.transform = `translate3d(${x}px,0,0) skewX(${-skew * dir}deg)`;
    });
  });

  /* ---------- Navigation ---------- */
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: s => nav.classList.toggle('hidden', s.direction > 0 && s.scroll() > 200) });
  const links = $$('.nav nav a').map(a => [a, $(a.getAttribute('href'))]);
  const mark = () => links.forEach(([a, s]) => {
    const r = (s.closest('.pin-spacer') || s).getBoundingClientRect(), on = r.top < innerHeight / 2 && r.bottom > innerHeight / 2;
    a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  });
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: mark }); mark();
  ScrollTrigger.sort(); ScrollTrigger.refresh();
  if (location.hash.length > 1 && $(location.hash)) goTo($(location.hash));

  /* ---------- Survols ---------- */
  if (!fine || reduce) return;

  // Titres : les lettres proches de la souris se soulèvent et changent de couleur
  splits.forEach((chars, h) => {
    if (!h.dataset.enter && !h.matches('.hero h1')) h.ready = true;
    lift(h, chars);
  });

  // Boutons magnétiques
  $$('[data-magnet]').forEach(b => {
    const s = $('span', b);
    b.addEventListener('pointermove', e => {
      const r = b.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
      gsap.to(b, { x: x * .3, y: y * .45, duration: .4, overwrite: 'auto' }); gsap.to(s, { x: x * .15, y: y * .2, duration: .4, overwrite: 'auto' });
    });
    b.addEventListener('pointerleave', () => gsap.to([b, s], { x: 0, y: 0, duration: 1, ease: 'elastic.out(1,.35)', overwrite: 'auto' }));
  });

  // Triangle qui suit la souris
  const f = $('#follower'); let mx = 0, my = 0, x = 0, y = 0, rot = 0, sc = 1, on = false, seen = false;
  addEventListener('pointermove', e => {
    mx = e.clientX; my = e.clientY; if (!seen) { seen = true; x = mx; y = my; f.style.opacity = 1; }
    on = !!e.target.closest?.('a,button:not(.enter),.tris'); f.classList.toggle('on', on);
  });
  gsap.ticker.add(() => {
    if (!seen) return;
    const dx = mx - x, dy = my - y; x += dx * .16; y += dy * .16;
    if (Math.hypot(dx, dy) > 4) { const a = Math.atan2(dy, dx) * 57.3 + 90; rot += (((a - rot) % 360 + 540) % 360 - 180) * .15; }
    sc += ((on ? 2.1 : 1) - sc) * .15; f.style.transform = `translate(${x}px,${y}px) rotate(${rot}deg) scale(${sc})`;
  });
});
