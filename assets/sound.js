/* Sons du site : de vrais enregistrements (assets/sons), superposés et placés sur chaque animation.
   Ils ne se téléchargent (1 Mo) que si le visiteur clique sur le bouton du menu. Coupés par défaut. */
window.Sound = (() => {
  // ★ RÉGLAGES : volume général, puis volume de chaque famille (0 = coupé, 1 = normal)
  const VOLUME = .9, MIX = { ambiance: 1, trounoir: 1, explosion: 1, passages: 1, animations: 1, defilement: 1, clic: 1, survol: 1 };
  const REPEAT = [1, .5, .25];   // une animation qui tourne en boucle est plus discrète au 2e puis au 3e tour

  const FILES = ['grave', 'vent', 'montee', 'explosion', 'impact', 'retour', 'casse', 'recolle', 'passage1', 'passage2', 'passage3', 'saut', 'clic', 'touche1', 'touche2', 'touche3', 'touche4', 'touche5', 'eclat1', 'eclat2', 'eclat3', 'eclat4', 'pose1', 'pose2', 'pose3', 'crayon', 'piece'];
  const TAKES = { passage: 3, touche: 5, eclat: 4, pose: 3 };   // plusieurs prises d'un même son, jamais deux fois la même de suite
  const PEAK = { passage: .55, saut: .9 };                      // moment le plus fort, en secondes
  const EDGE = .3;                                              // marge des boucles, pour un raccord inaudible
  const R = (a, b) => a + Math.random() * (b - a), lim = v => Math.max(-1, Math.min(1, v));

  // Le moteur est séparé du bouton pour pouvoir être testé hors ligne. bank : les sons décodés, remplis au fur et à mesure
  const engine = (ctx, bank) => {
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const F = (type, f, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = .5; n.connect(to); return n; };
    const P = (v, to) => { if (!ctx.createStereoPanner) return G(1, to); const n = ctx.createStereoPanner(); n.pan.value = lim(v); n.connect(to); return n; };
    const glide = (p, v, s) => p.setTargetAtTime(v, ctx.currentTime, s);
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 12; limit.attack.value = .003; limit.release.value = .25; limit.connect(ctx.destination);
    const master = G(0, limit), main = G(1, master), touch = G(1, master), world = G(1, master);   // trou noir, boutons, animations
    const turn = {}; let alive = 0, laid = 0;
    // Joue un enregistrement. rate : plus petit = plus grave et plus lent. from, len : morceau à jouer. lp : adoucit
    const play = (name, { t = ctx.currentTime + .005, vol = 1, pan = 0, pan2 = pan, rate = 1, from = 0, len = 0, rise = 0, lp = 0, to = world } = {}) => {
      if (TAKES[name]) { turn[name] = ((turn[name] ?? -1) + 1) % TAKES[name]; name += turn[name] + 1; }
      const b = bank[name]; if (!b || vol < .004 || alive > 26) return null;
      const s = ctx.createBufferSource(), p = P(pan, to), g = G(vol, lp ? F('lowpass', lp, p) : p); s.buffer = b; s.playbackRate.value = rate; s.connect(g);
      if (pan2 !== pan && p.pan) { p.pan.setValueAtTime(lim(pan), t); p.pan.linearRampToValueAtTime(lim(pan2), t + (b.duration - from) / rate * .6); }
      if (rise) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + rise); }
      if (len) { g.gain.setValueAtTime(vol, t + len * .55); g.gain.linearRampToValueAtTime(0, t + len); }
      alive++; s.onended = () => { alive--; p.disconnect(); }; s.start(t, from); if (len) s.stop(t + len + .02); return { s, g, p };
    };
    const loop = (name, to, rate = 1) => { const b = bank[name]; if (!b) return null; const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = EDGE; s.loopEnd = b.duration - EDGE; s.playbackRate.value = rate; s.connect(to); s.start(ctx.currentTime, EDGE + Math.random() * (b.duration - 2 * EDGE)); return s; };
    // Un souffle dont le moment fort tombe à l'instant t + at
    const air = (t, at, vol, pan, pan2, rate = 1, lp = 0) => { const from = Math.max(0, PEAK.passage - at * rate); return play('passage', { t, vol, pan, pan2, rate, from, rise: Math.min(.12, at * .6), lp }); };

    // Un geste d'animation, un son. a : volume, x : côté, lap : numéro du tour. La partition est dans constellation.js
    const cues = {
      none() {},
      slice(t, a, x) { air(t, .16, .3 * a, x - .3, x + .3, 1.5); play('eclat', { t: t + .16, vol: .16 * a, pan: x }); },
      pull(t, a, x) { air(t, .26, .16 * a, x, x, 1.1, 3000); play('pose', { t: t + .3, vol: .42 * a, pan: x }); },
      tuck(t, a, x) { air(t, .36, .2 * a, x, x, .9, 3000); play('pose', { t: t + .42, vol: .5 * a, pan: x, rate: .9 }); },
      round(t, a, x) { air(t, .5, .28 * a, x - .4, x + .4, .75); },
      square(t, a, x) { air(t, .5, .24 * a, x + .4, x - .4, .7); play('pose', { t: t + .95, vol: .42 * a, pan: x }); },
      tile(t, a, x, lap, size, at) { if (Math.random() < .4) play('touche', { t, vol: .09 * a, pan: x + at * .5, rate: R(.95, 1.08) }); },
      block(t, a, x, lap, size, at) { const big = size > .8; if (t - laid < (big ? .1 : .16)) return; laid = t; play('pose', { t, vol: Math.min(.3, .08 + size * .13) * a, pan: x + at * .5, rate: Math.min(1.9, Math.max(1, 1.35 / size ** .3)) }); play('touche', { t, vol: .12 * a, pan: x + at * .5, rate: R(.7, .9) }); },
      water(t, a, x, lap, size, at) { play('vent', { t, vol: .06 * a, pan: x + at * .5, rate: .8, from: R(1, 5), len: .4, rise: .1 }); },
      chord(t, a, x) { play('pose', { t, vol: .5 * a, pan: x, rate: .8 }); play('eclat', { t: t + .02, vol: .2 * a, pan: x, rate: .9 }); },
      sink(t, a, x) { air(t, .3, .34 * a, x + .2, x - .3, .75); },
      boom(t, a, x) { play('impact', { t, vol: .75 * a, pan: x }); play('retour', { t: t + 1.6, vol: .22 * a, pan: x }); },
      spark(t, a, x) { if (Math.random() < .5) play('eclat', { t, vol: .1 * a, pan: x + R(-.6, .6), rate: R(1, 1.3) }); },
      pen(t, a, x, lap, len) { for (let i = 0; i < 3; i++) play('crayon', { t: t + i * len / 3, vol: .22 * a, pan: x + i * .2 - .2, rate: R(.92, 1.06), len: len / 3 * .9 }); },
      pick(t, a, x) { play('clic', { t, vol: .3 * a, pan: x }); },
      brush(t, a, x, lap, len, k) { const n = Math.max(2, Math.round(len / .5)); for (let i = 0; i < n; i++) play('vent', { t: t + i * len / n, vol: .22 * a, pan: x + (i % 2 ? .3 : -.3), rate: 1.1 * k + i % 2 * .15, from: R(.5, 6), len: len / n * .95, rise: .12 }); },
      keys(t, a, x, lap, len, words) { const n = Math.min(words[lap % words.length], Math.ceil(len * 12)); for (let i = 0; i < n; i++) play('touche', { t: t + i * len / n + R(0, .025), vol: R(.26, .36) * a, pan: x + i / n * .3 - .15 }); },
      grow(t, a, x, lap, len) { air(t, len * .8, .3 * a, x, x, Math.max(.45, .5 / len)); },
      layers(t, a, x, lap, way) { for (let i = 0; i < 4; i += 1) play('pose', { t: t + .1 + i * .14, vol: .2 * a, pan: x + i * .15 - .2, rate: 1.1 + (way > 0 ? i : 3 - i) * .1 }); air(t, .35, .22 * a, x - way * .3, x + way * .3); },
      glint(t, a, x) { air(t, .45, .16 * a, x - .5, x + .5, 1.2); play('eclat', { t: t + .4, vol: .1 * a, pan: x + .2, rate: 1.1 }); },
      part(t, a, x, lap, n) { play('touche', { t, vol: .26 * a, pan: x + (n % 3 - 1) * .25, rate: .85 + n * .02 }); },
      paint(t, a, x) { air(t, .6, .32 * a, x - .5, x + .5, .7); },
      over(t, a, x, lap, n) { play('clic', { t, vol: .13 * a, pan: x + .35 - n * .35, rate: 1.1 }); },
      coin(t, a, x) { play('piece', { t, vol: .4 * a, pan: x }); },
      level(t, a, x) { air(t, .9, .24 * a, x - .2, x + .2, .55); play('pose', { t: t + 1.05, vol: .4 * a, pan: x }); },
      fold(t, a, x, lap, len, way) { air(t, len * .6, .24 * a, x - way * .2, x + way * .2, .9); play('pose', { t: t + len - .1, vol: .36 * a, pan: x }); },
      line(t, a, x) { play('touche', { t, vol: .3 * a, pan: x, rate: .8 }); },
      faster(t, a, x, lap, n, last) { const k = n / last; air(t, .4, (.12 + k * .3) * a, x + .5, x - .5, .75 + k * .8); if (k > .6) play('grave', { t, vol: .3 * k * a, pan: x, rate: .8 + k * .5, from: R(1, 8), len: 1, rise: .3 }); },
      dust(t, a, x) { play('impact', { t, vol: .6 * a, pan: x, rate: 1.1 }); play('vent', { t, vol: .3 * a, pan: x - .2, pan2: x + .6, rate: .9, from: 1, len: 2.6 }); for (let i = 0; i < 6; i++) play('eclat', { t: t + .1 + i * .22 + R(0, .1), vol: (.16 - i * .02) * a, pan: x + i * .12, rate: R(.8, 1.1) }); },
      rebuild(t, a, x) { play('recolle', { t, vol: .4 * a, pan: x, rate: 1.7, lp: 6000 }); }
    };

    let v = null, back = null, bed = null, tick = 0;
    // Trou noir : un grondement et un vent qui s'ouvrent, puis une longue montée qui culmine à pleine charge
    const open = (x, who) => {
      const to = who === 'main' ? main : world, place = P(x * .6, to), out = G(0, place), lp = F('lowpass', 260, out), low = G(.9, lp), wind = G(0, out), hum = loop('grave', low, .8), w = loop('vent', wind, .55);
      v = { who, place, out, lp, wind, src: [hum, w].filter(Boolean), hum, w, up: null }; tick = 0;
      if (who === 'main') { const r = play('montee', { vol: .55, to: out }); if (r) v.up = r; if (back) { glide(back.g.gain, 0, .1); back = null; } }
    };
    // Au relâchement, tout se tait en un souffle : ce petit vide rend l'explosion plus forte
    const shut = () => { const t = ctx.currentTime, { out, src, up } = v; v = null; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, .03); for (const s of [...src, ...(up ? [up.s] : [])]) try { s.stop(t + .3); } catch {} };

    const breeze = G(0, world); let gale = null, rest = 0, low = 0, foot = 0, last = { name: '', t: 0 };
    const me = {
      ctx, master, bank,
      duck(k) { if (k === low) return; low = k; glide(world.gain, 1 - k, k ? .08 : .6); },
      // Fond d'espace, à peine audible, et vent qui suit la vitesse du défilement
      ambient() { if (bed || !bank.grave) return; bed = G(0, main); loop('grave', F('lowpass', 420, bed), .7); glide(bed.gain, .09 * MIX.ambiance, 1.5); },
      scroll(vel, dt) {
        if ((rest -= dt) > 0) return; rest = .05; const k = Math.min(1, Math.abs(vel) / 70); if (!gale) { if (k < .02) return; gale = loop('vent', breeze); if (!gale) return; }
        glide(breeze.gain, Math.pow(k, 1.1) * .2 * MIX.defilement, k ? .12 : .22); glide(gale.playbackRate, .6 + k * .5, .15);
      },
      // Suit une animation : s vient de constellation.js, score est sa partition
      scene(s, score) {
        if (!s || s.near < .05) { last.name = ''; return; }
        const [len, list] = score[s.name], fresh = last.name !== s.name || s.t < last.t || s.t - last.t > .5, from = fresh ? (s.t < .5 ? 0 : s.t) : last.t, lap = Math.floor(s.t / len), t = ctx.currentTime + .005;
        const a = s.near * REPEAT[Math.min(lap, REPEAT.length - 1)] * MIX.animations;
        for (const [at, name, ...more] of list) if (s.t >= at && Math.floor((s.t - at) / len) > Math.floor((from - at) / len)) cues[name](t, a, s.x * .35, lap, ...more);
        const f = Math.floor(s.stride * 2); if (s.stride && f !== foot) play('pose', { vol: .16 * a, pan: s.x * .35 + (f % 2 ? .1 : -.1), rate: 1.5 }); foot = f;   // un appui par demi-foulée
        last = { name: s.name, t: s.t };
      },
      hover(kind, n = 0, x = 0) { play('clic', { vol: (kind === 'tri' || kind === 'letter' ? .05 : .09) * MIX.survol, pan: x * .4, rate: 1.25, lp: 4500, to: touch }); },
      click(kind, x = 0) {
        const t = ctx.currentTime + .003, c = MIX.clic; play('clic', { t, vol: .62 * c, pan: x * .15, to: touch }); play('clic', { t: t + .085, vol: .36 * c, pan: x * .15, rate: 1.12, to: touch });
        if (kind === 'open') play('passage', { t, vol: .3 * c, pan: x * .5, pan2: 0, rate: 1.1, from: .3, rise: .06, to: touch });   // seule l'ouverture d'une création a un souffle
      },
      // Une forme devient la suivante
      morph(n, down, far) { const m = MIX.passages; if (far) play('saut', { vol: .5 * m, pan: -.3, pan2: .3 }); else play('passage', { vol: .34 * m, pan: down ? -.4 : .4, pan2: down ? .4 : -.4, from: .2, rise: .15, rate: down ? 1 : .88 }); },
      tri(k, x) { play('touche', { vol: .12 * MIX.animations, pan: x * .5, rate: .9 + k * .3 }); },
      word() { play('vent', { vol: .07 * MIX.defilement, rate: 1, from: R(.5, 6), len: .5, rise: .15 }); },
      title() { play('passage', { vol: .13 * MIX.animations, from: .15, rise: .2, rate: 1.2, lp: 5000 }); },
      panel(x) { play('clic', { vol: .16 * MIX.clic, pan: x, rate: .9, to: touch }); },
      // À appeler à chaque image. e : charge de 0 à 1, ou -1 sans trou noir. x : position de -1 à 1
      hole(e, x, dt, vol = 1, who = 'main') {
        if (v && e >= 0 && v.who !== who) shut(); if (e < 0) { if (v) shut(); return; } if (!v) open(x, who);
        if ((tick -= dt) > 0) return; tick = .05; const g = vol * MIX.trounoir;
        glide(v.out.gain, (.42 + e * .4) * g, .15); glide(v.lp.frequency, 260 + e * e * 2400, .2); glide(v.wind.gain, .12 + e * .4, .2);
        if (v.hum) glide(v.hum.playbackRate, .8 + e * .45, .25); if (v.w) glide(v.w.playbackRate, .55 + e * .75, .25); if (v.place.pan) glide(v.place.pan, x * .6, .06);
      },
      // f : force de 0 à 1. Petite : un impact. Grande : l'explosion entière, plus grave et plus longue
      blast(x, f) {
        const t = ctx.currentTime + .01, m = MIX.explosion, k = lim(Math.max(0, (f - .35) / .5)), o = { t, pan: x * .3, to: main };
        play('impact', { ...o, vol: (.8 - k * .35) * m, rate: 1.12 - k * .2 }); play('explosion', { ...o, vol: k * .95 * m, rate: 1.1 - k * .14 });
        back = play('retour', { t: t + 1.7, vol: (.18 + f * .2) * m, to: main });
      },
      // Le logo ou le personnage se casse, puis se recompose après `wait` secondes
      shatter(x, wait) { const t = ctx.currentTime + .01; play('casse', { t, vol: .75, pan: x * .4, to: main }); play('recolle', { t: t + Math.max(0, wait - 1.35), from: Math.max(0, 1.57 - Math.min(wait, 1.35)), vol: .42, pan: x * .4, to: main }); },
      stop() { if (v) shut(); }
    };
    return me;
  };
  const here = document.currentScript?.src || location.href;
  const load = (ctx, bank = {}) => Promise.all(FILES.map(async n => { try { const b = await (await fetch(new URL('sons/' + n + '.mp3', here))).arrayBuffer(); bank[n] = await new Promise((ok, no) => ctx.decodeAudioData(b, ok, no)); } catch {} })).then(() => bank);

  let E = null, on = false, nap;
  const save = v => { try { localStorage.setItem('son', v); } catch {} };
  const wake = () => {
    if (!on || document.hidden) return;
    if (!E) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = new C({ latencyHint: 'interactive' }), bank = {}; E = engine(c, bank); load(c, bank); }
    clearTimeout(nap); if (E.ctx.state !== 'running') E.ctx.resume().catch(() => {});
    const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(VOLUME, t, .03);
  };
  const sleep = () => { if (!E) return; E.stop(); const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .04); clearTimeout(nap); nap = setTimeout(() => E.ctx.suspend(), 350); };
  const say = (fn, ...a) => { if (on && !document.hidden && E?.ctx.state === 'running') E[fn](...a); };

  const button = b => {
    const show = () => b.setAttribute('aria-pressed', on);
    try { on = localStorage.getItem('son') === '1'; } catch {}
    b.hidden = false; show();
    b.addEventListener('click', () => { on = !on; save(on ? '1' : '0'); show(); if (on) wake(); else sleep(); });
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
    if (held) E.hole(s.charge, s.grab ? s.grab[0] : 0, dt); else if (sc?.name === 'vortex' && sc.load > 0 && sc.near > .3) E.hole(sc.load * .7, sc.x * .5, dt, .55 * sc.near * REPEAT[Math.min(2, sc.t / K.score.vortex[0] | 0)] * MIX.animations, 'vortex'); else E.hole(-1, 0, dt);
    E.ambient(); E.scene(sc, K.score); E.scroll(far ? 0 : s.vel, dt);
    const n = K.index(); if (n !== spot) { if (spot >= 0) E.morph(n, n > spot, far); spot = n; far = false; }
  };
  const live = {}; for (const k of ['blast', 'shatter', 'hover', 'click', 'tri', 'word', 'title', 'panel']) live[k] = (...a) => say(k, ...a);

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
  return { engine, load, button, frame, leap: () => { far = true; }, ...live };
})();
