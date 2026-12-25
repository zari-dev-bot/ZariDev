/* Sons du site : un son par moment, choisi dans SONS ci-dessous. Sources : SND Sine (snd.dev) et UI SFX Zen (uisfx.com, CC0), avec des subs, des trous noirs et des explosions calculés pour le site.
   Les fichiers sont dans assets/sons et se téléchargent une fois la page affichée, sauf si le visiteur a coupé le son. Actifs par défaut. */
window.Sound = (() => {
  // ★ RÉGLAGES : pour chaque moment, le son (fichier dans assets/sons, '' = pas de son) et son volume
  const SONS = {
    // Souris et boutons
    survol: ['choix/touche-32', 0.7], petit: ['choix/touche-10', 0.2], clic: ['choix/pose-23', 1], ouvrir: ['choix/swoosh-05', 1], fermer: ['choix/swoosh-01', 1], suivant: ['choix/swoosh-40', 1], precedent: ['choix/swoosh-42', 1], filtre: ['', 1], barre: ['choix/frappe-37', 0.3],
    // Appui long dans le vide
    trounoir: ['choix/trou-26', 1], souffle: ['choix/explosion-24', 1],
    // Défilement et personnage
    descendre: ['', 0.8], monter: ['', 0.8], saut: ['', 0.8], casse: ['choix/casse-08', 1.1], recompose: ['', 0.9],
    // Blender
    'cube-coupe': ['choix/swoosh-61', 0.7], 'cube-tire': ['choix/swoosh-62', 0.7], 'cube-rentre': ['choix/swoosh-60', 0.7], 'cube-rond': ['mix/expand', 0.8], 'cube-carre': ['mix/collapse', 0.8],
    // Mapper : l'île
    'ile-sol': ['choix/pose-24', 0.3], 'ile-eau': ['choix/pose-24', 0.3], 'ile-petit': ['choix/pose-23', 0.5], 'ile-gros': ['choix/pose-24', 0.5], 'ile-finie': ['choix/reussite-28', 0.8], 'ile-part': ['mix/collapse', 0.6],
    // VFX : la galaxie
    'vfx-trou': ['choix/trou-26', 1.8], 'vfx-boum': ['choix/explosion-24', 2.2],
    // GFX : la miniature
    'gfx-trace': ['', 0.6], 'gfx-clic': ['choix/touche-02', 0.7], 'gfx-pinceau': ['choix/swoosh-72', 0.6], 'gfx-texte': ['choix/frappe-08', 0.4], 'gfx-agrandir': ['mix/expand', 0.7], 'gfx-finie': ['', 0.8], 'gfx-calques': ['choix/swoosh-58', 0.7], 'gfx-range': ['choix/swoosh-55', 0.7], 'gfx-reflet': ['', 0.7], 'gfx-part': ['mix/collapse', 0.6],
    // UI : le menu
    'ui-piece': ['choix/touche-04', 0.55], 'ui-couleur': ['choix/swoosh-78', 0.7], 'ui-survol': ['choix/touche-10', 0.6], 'ui-clic': ['choix/clic-56', 0.7], 'ui-achat': ['mix/purchase', 0.8], 'ui-niveau': ['', 0.8], 'ui-plie': ['choix/swoosh-02', 0.7], 'ui-part': ['', 0.6],
    // LuaU : la course
    'code-texte': ['choix/frappe-08', 0.4], 'code-ligne': ['choix/touche-02', 0.45], 'code-vitesse': ['choix/swoosh-55', 0.8], 'code-poussiere': ['choix/explosion-31', 0.9], 'code-retour': ['', 0.8]
  };
  const VOLUME = .9;             // volume général
  const REPEAT = [1, .5, .25];   // une animation qui tourne en boucle est plus discrète au 2e puis au 3e tour

  const PRISES = {};   // sons en plusieurs prises, jouées à tour de rôle
  const prises = id => PRISES[id] ? Array.from({ length: PRISES[id] }, (_, i) => id + (i + 1)) : [id];
  const PETITS = /touche|frappe|pose|hover|typing|progress|snap|drop/;   // très répétés : la hauteur change un tout petit peu à chaque fois
  const TROUS = { main: 'trounoir', vortex: 'vfx-trou' };
  const lim = v => Math.max(-1, Math.min(1, v));

  // Le moteur est séparé du bouton pour pouvoir être testé hors ligne. bank : les sons décodés, remplis au fur et à mesure
  const engine = (ctx, bank) => {
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const P = (v, to) => { if (!ctx.createStereoPanner) return G(1, to); const n = ctx.createStereoPanner(); n.pan.value = lim(v); n.connect(to); return n; };
    const glide = (p, v, s) => p.setTargetAtTime(v, ctx.currentTime, s);
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -6; limit.knee.value = 4; limit.ratio.value = 12; limit.attack.value = .005; limit.release.value = .3; limit.connect(ctx.destination);
    const master = G(0, limit), main = G(1, master), touch = G(1, master), world = G(.7, master);   // trou noir, boutons, animations
    const turn = {}, last = {}; let alive = 0;
    const find = id => { const l = prises(id); turn[id] = ((turn[id] ?? -1) + 1) % l.length; return bank[l[turn[id]]]; };
    // Joue le son d'un moment. Le même moment ne rejoue jamais à moins de 60 ms d'intervalle
    const play = (quoi, t, vol = 1, pan = 0, to = world) => {
      const [id, v] = SONS[quoi]; vol *= v; if (!id || Math.abs(t - (last[quoi] ?? -1)) < .06 || vol < .01 || alive > 24) return null;
      const b = find(id); if (!b) return null; last[quoi] = t;
      const s = ctx.createBufferSource(), p = P(pan, to); s.buffer = b; if (PETITS.test(id)) s.playbackRate.value = .975 + Math.random() * .05; s.connect(G(vol, p)); alive++; s.onended = () => { alive--; p.disconnect(); }; s.start(t); return s;
    };

    // Un geste d'animation, un son. a : volume, x : côté, lap : numéro du tour. La partition est dans constellation.js
    let laid = -1, low = 0, hum = null, seen = { name: '', t: 0 }, ici = 'ui';
    const cues = {
      none() {}, spark() {},
      slice(t, a, x) { play('cube-coupe', t, a, x); },
      pull(t, a, x) { play('cube-tire', t + .3, a, x); },
      tuck(t, a, x) { play('cube-rentre', t + .42, a, x); },
      round(t, a, x) { play('cube-rond', t + .25, a, x); },
      square(t, a, x) { play('cube-carre', t + .25, a, x); },
      tile(t, a, x, lap, size, at, quoi = 'ile-sol') { if (t - laid < .16) return; laid = t; play(quoi, t, a, x + at * .5); },
      block(t, a, x, lap, size, at) { cues.tile(t, a, x, lap, size, at, size > .9 ? 'ile-gros' : 'ile-petit'); },
      water(t, a, x, lap, size, at) { cues.tile(t, a, x, lap, size, at, 'ile-eau'); },
      chord(t, a, x) { play(ici === 'map' ? 'ile-finie' : 'gfx-finie', t, a, x); },
      sink(t, a, x) { play({ map: 'ile-part', thumb: 'gfx-part' }[ici] || 'ui-part', t, a, x); },
      boom(t, a, x) { play('vfx-boum', t, a, x * .3); },
      pen(t, a, x) { play('gfx-trace', t, a, x); },
      pick(t, a, x) { play(ici === 'thumb' ? 'gfx-clic' : 'ui-clic', t, a, x); },
      brush(t, a, x) { play('gfx-pinceau', t, a, x); },
      keys(t, a, x, lap, len, words) { const n = Math.min(words[lap % words.length], Math.ceil(len * 9)); for (let i = 0; i < n; i++) play(ici === 'thumb' ? 'gfx-texte' : 'code-texte', t + i * len / n, a, x); },
      grow(t, a, x) { play('gfx-agrandir', t, a, x); },
      layers(t, a, x, lap, way) { play(way > 0 ? 'gfx-calques' : 'gfx-range', t, a, x); },
      glint(t, a, x) { play('gfx-reflet', t + .1, a, x); },
      part(t, a, x, lap, n) { play('ui-piece', t, a, x + (n % 3 - 1) * .25); },
      paint(t, a, x) { play('ui-couleur', t, a, x); },
      over(t, a, x, lap, n) { play('ui-survol', t, a, x + .35 - n * .35); },
      coin(t, a, x) { play('ui-achat', t, a, x); },
      level(t, a, x) { play('ui-niveau', t + .9, a, x); },
      fold(t, a, x, lap, len) { play('ui-plie', t + Math.max(0, len - .3), a, x); },
      line(t, a, x) { play('code-ligne', t, a, x); },
      faster(t, a, x, lap, n, end) { if (n > 1) play('code-vitesse', t, (.5 + n / end * .5) * a, x); },   // la marche est muette ; ensuite, un son par palier de vitesse
      dust(t, a, x) { play('code-poussiere', t, a, x); },
      rebuild(t, a, x) { play('code-retour', t + .9, a, x); }
    };

    const me = {
      ctx, master, bank, play, touch,
      duck(k) { if (k === low) return; low = k; glide(world.gain, .7 * (1 - k), k ? .08 : .6); },
      // Suit une animation : s vient de constellation.js, score est sa partition
      scene(s, score) {
        if (!s || s.near < .05) { seen.name = ''; return; }
        const [len, list] = score[s.name], fresh = seen.name !== s.name || s.t < seen.t || s.t - seen.t > .5, at0 = fresh ? (s.t < .5 ? 0 : s.t) : seen.t, lap = Math.floor(s.t / len), t = ctx.currentTime + .005;
        const a = s.near * REPEAT[Math.min(lap, REPEAT.length - 1)]; ici = s.name;
        for (const [at, name, ...more] of list) if (s.t >= at && Math.floor((s.t - at) / len) > Math.floor((at0 - at) / len)) cues[name](t, a, s.x * .35, lap, ...more);
        seen = { name: s.name, t: s.t };
      },
      hover(kind, n = 0, x = 0) { play(kind === 'link' || kind === 'logo' ? 'survol' : 'petit', ctx.currentTime + .002, 1, x * .4, touch); },
      click(kind, x = 0) { play({ open: 'ouvrir', close: 'fermer', next: 'suivant', prev: 'precedent', filter: 'filtre' }[kind] || 'clic', ctx.currentTime + .002, 1, x * .3, touch); },
      // Une forme devient la suivante
      morph(n, down, far) { play(far ? 'saut' : down ? 'descendre' : 'monter', ctx.currentTime + .003, 1, 0); },
      tri(k, x) { play('barre', ctx.currentTime + .002, 1, x * .5); },
      word() {}, title() {},
      // Trou noir. e : charge de 0 à 1, ou -1. Plus il se charge, plus il est fort, plus on entend la matière tourner, et plus le temps ralentit : le son descend
      hole(e, x, dt, vol = 1, who = 'main', son = SONS[TROUS[who]]) {
        if (hum && (e < 0 || hum.who !== who || hum.id !== son[0])) me.stop(); if (e < 0 || !son[0]) return;
        const to = who === 'vortex' ? world : main, t = ctx.currentTime;
        if (!hum) { const b = bank[son[0]]; if (!b) return; const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), p = P(x * .5, to), g = G(0, p); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.Q.value = .3; f.frequency.value = 140; s.connect(f); f.connect(g); s.start(t, Math.random() * 9); hum = { who, id: son[0], s, f, p, g }; }
        glide(hum.g.gain, vol * son[1] * (.35 + e * .9), .16); glide(hum.f.frequency, 140 * Math.pow(7, Math.sqrt(e)), .12); glide(hum.s.playbackRate, 1.15 - .33 * e, .2); if (hum.p.pan) glide(hum.p.pan, lim(x * .5), .05);
      },
      stop() { if (!hum) return; const o = hum; hum = null; glide(o.g.gain, 0, .025); o.s.onended = () => o.p.disconnect(); o.s.stop(ctx.currentTime + .2); },
      // f : force de 0 à 1
      blast(x, f) { play('souffle', ctx.currentTime + .004, 1 + f * .8, x * .3, main); },
      // Le logo ou le personnage se casse, puis se recompose après `wait` secondes
      shatter(x, wait) { const t = ctx.currentTime + .004; play('casse', t, 1, x * .4, main); play('recompose', t + wait + .6, 1, x * .4, main); }
    };
    return me;
  };
  const here = document.currentScript?.src || location.href;
  const load = (ctx, bank = {}, ids = Object.values(SONS).map(s => s[0])) => Promise.all([...new Set(ids.filter(Boolean).flatMap(prises))].filter(n => !bank[n]).map(async n => { try { const b = await (await fetch(new URL('sons/' + n + '.mp3', here))).arrayBuffer(); bank[n] = await new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)); } catch {} })).then(() => bank);

  const bank = {};   // les sons décodés
  let E = null, on = true, nap;
  const save = v => { try { localStorage.setItem('son', v); } catch {} };
  const wake = () => {
    if (!on || document.hidden) return;
    if (!E) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = new C({ latencyHint: 'interactive' }); E = engine(c, bank); load(c, bank); }
    clearTimeout(nap); if (E.ctx.state !== 'running') E.ctx.resume().catch(() => {});
    const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(VOLUME, t, .03);
  };
  const sleep = () => { if (!E) return; E.stop(); const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .04); clearTimeout(nap); nap = setTimeout(() => E.ctx.suspend(), 350); };
  const say = (fn, ...a) => { if (on && !document.hidden && E?.ctx.state === 'running') E[fn](...a); };

  // Le bouton : un haut-parleur en triangles, comme le logo. Au clic tout se désintègre, puis les mêmes triangles se reforment : des ondes si le son est actif, une croix s'il est coupé
  const icon = b => {
    const NS = 'http://www.w3.org/2000/svg', make = (tag, at, to) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); to.append(e); return e; };
    const svg = b.querySelector('svg'), R = gsap.utils.random, tint = gsap.utils.interpolate(['#1f55ff', '#38a4ff', '#8be0ff', '#ffffff']); svg.textContent = '';
    const one = (pts, on, off, wave) => { const g = make('g', wave ? { class: 'w' } : {}, svg); make('path', { d: `M${pts.join(' ')}z` }, g); return { g, on, off }; };
    // Le corps : [les 3 points, éclat de la facette]
    const M = [12.2, 12], body = [[[2, 8], [8, 8], [2, 16], .1], [[8, 8], [8, 16], [2, 16], 0], [[8, 8], [17, 2], M, .42], [[17, 2], [17, 9], M, .62], [[17, 9], [17, 15], M, .5], [[17, 15], [17, 22], M, .3], [[17, 22], [8, 16], M, .12], [[8, 16], [8, 8], M, .24]].map(([p, q, r, k], i) => {
      const x = (p[0] + q[0] + r[0]) / 3, y = (p[1] + q[1] + r[1]) / 3, at = { x, y, rotation: 0, scale: .93, opacity: 1 };
      return one([p, q, r].map(v => (v[0] - x).toFixed(2) + ' ' + (v[1] - y).toFixed(2)), { ...at, fill: tint(k) }, { ...at, fill: ['#6f7788', '#5d6475', '#9aa2b3', '#aab2c2', '#8b93a5', '#747c8e', '#666d7e', '#7d8597'][i] });
    });
    // Les ondes, 3 puis 5 triangles, qui deviennent les deux barres de la croix
    const waves = [[7.6, -42], [7.6, 0], [7.6, 42], [14.4, -50], [14.4, -25], [14.4, 0], [14.4, 25], [14.4, 50]].map(([d, a], i) => {
      const c = a * Math.PI / 180, far = d > 10, k = [-5, -1.9, 1.9, 5][i % 4], way = i < 4 ? 1 : -1;
      return one(['2.5 0', '-1.5 2.3', '-1.5 -2.3'], { x: 15 + d * Math.cos(c), y: 12 + d * Math.sin(c), rotation: a, scaleX: far ? 1 : .86, scaleY: far ? 1 : .86, opacity: 1, fill: tint(far ? .94 - Math.abs(a) / 300 : .68) }, { x: 26 + k, y: 12 + k * way, rotation: 45 * way + (k < 0 ? 180 : 0), scaleX: 1.05, scaleY: .62, opacity: 1, fill: '#d5dae4' }, true);
    });
    const all = [...body, ...waves]; let tl; gsap.set(all.map(o => o.g), { svgOrigin: '0 0' });
    return (on, still) => {
      tl?.kill(); if (still) return all.forEach(o => gsap.set(o.g, on ? o.on : o.off));
      tl = gsap.timeline();
      all.forEach((o, i) => {
        const to = on ? o.on : o.off, a = Math.atan2(to.y - 12, to.x - 16) + R(-.7, .7), d = R(9, 24), late = to.x / 34 * .16;   // la casse part de droite, la reconstruction de gauche
        tl.to(o.g, { x: '+=' + Math.cos(a) * d, y: '+=' + Math.sin(a) * d, rotation: '+=' + R(-150, 150), scale: R(.25, .6), opacity: R(.35, .9), duration: .42, ease: 'power2.out' }, .16 - late)
          .to(o.g, { ...to, duration: .72, ease: 'power3.inOut' }, .5 + late);
      });
    };
  };
  const button = b => {
    const draw = icon(b), show = still => { b.setAttribute('aria-pressed', on); draw(on, still); };
    try { on = localStorage.getItem('son') !== '0'; } catch {}
    b.hidden = false; show(true);
    b.addEventListener('click', () => { on = !on; save(on ? '1' : '0'); show(); if (on) wake(); else sleep(); });
    // Les sons se préparent une fois la page affichée, pour être prêts au premier geste
    const ready = () => setTimeout(() => { const O = window.OfflineAudioContext; if (on && O && !navigator.connection?.saveData) load(new O(2, 1, 48000), bank); }, document.querySelector('#enter')?.hidden === false ? 200 : 2500);
    if (document.readyState === 'complete') ready(); else addEventListener('load', ready, { once: true });
    // Le navigateur n'autorise le son qu'après un geste : on le réveille au premier
    for (const n of ['pointerdown', 'pointerup', 'keydown']) addEventListener(n, () => { if (on && E?.ctx.state !== 'running') wake(); }, { passive: true });
    document.addEventListener('visibilitychange', () => document.hidden ? sleep() : E && wake());
  };
  // À chaque image : trou noir, animation de la section, vent du défilement, passage d'une section à l'autre
  let spot = -1, calm = 0, far = false;
  const frame = (K, dt) => {
    if (!on || document.hidden || E?.ctx.state !== 'running') { spot = -1; return; }
    const s = K.state, held = (s.charge ?? -1) >= 0, big = !!document.querySelector('dialog[open]'), sc = s.scene;
    calm = held ? 1.6 : calm - dt; E.duck(big ? 1 : calm > 0 ? .75 : 0);
    if (held) E.hole(s.charge, s.grab ? s.grab[0] : 0, dt); else if (sc?.name === 'vortex' && sc.load > 0 && sc.near > .3) E.hole(sc.load * .7, sc.x * .5, dt, sc.near * REPEAT[Math.min(2, sc.t / K.score.vortex[0] | 0)], 'vortex'); else E.hole(-1, 0, dt);
    E.scene(sc, K.score);
    const n = K.index(); if (n !== spot) { if (spot >= 0) E.morph(n, n > spot, far); spot = n; far = false; }
  };
  const live = {}; for (const k of ['blast', 'shatter', 'hover', 'click', 'tri', 'word', 'title']) live[k] = (...a) => say(k, ...a);

  // Survols et clics : un seul écouteur pour toute la page
  const side = e => e.clientX / innerWidth * 2 - 1; let over = null, when = 0;
  addEventListener('pointerover', e => {
    if (e.pointerType !== 'mouse' || !on) return;
    const el = e.target.closest?.('a,button,.tris i,.marquee li'); if (el === over) return; over = el;
    if (!el || e.timeStamp - when < 28) return; when = e.timeStamp;
    if (el.matches('.tris i')) live.hover('tri', [...el.parentNode.children].indexOf(el), side(e)); else if (el.matches('.logo')) live.hover('logo', 0, side(e)); else live.hover(el.matches('li') ? 'word' : 'link', 0, side(e));
  }, { passive: true });
  addEventListener('click', e => {
    const el = e.target.closest?.('a,button,dialog'); if (!el || el.matches('.sound,.logo,#reset')) return;
    if (el.matches('dialog') && e.target !== el && e.target.id !== 'lbStage') return;
    live.click(el.matches('.shot,#howOpen') ? 'open' : el.matches('#lbClose,#howClose,dialog') ? 'close' : el.id === 'lbNext' ? 'next' : el.id === 'lbPrev' ? 'prev' : el.matches('.filters button') ? 'filter' : 'link', side(e));
  }, true);
  return { engine, load, button, frame, SONS, leap: () => { far = true; }, ...live };
})();
