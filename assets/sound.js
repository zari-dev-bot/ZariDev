/* Sons du site, fabriqués en direct par le navigateur : aucun fichier audio à télécharger.
   Un grave d'espace pour le trou noir, des éclats de verre pour les triangles. Coupés tant que le visiteur n'a pas cliqué sur le bouton du menu. */
window.Sound = (() => {
  // ★ RÉGLAGES : volume général, puis volume de chaque son (0 = coupé, 1 = normal)
  const VOLUME = .8, MIX = { souffle: 1, eclats: 1, explosion: 1, retour: 1, survol: 1, clic: 1, defilement: 1, animations: 1 };
  const REPEAT = [1, .55, .3];   // une animation qui tourne en boucle est plus discrète au 2e puis au 3e tour

  const LEVEL = { cube: 1.4, map: 1.4, vortex: 1.6, thumb: 2.3, ui: 2.3, code: 1.4 };   // volume de chaque animation, pour qu'elles s'entendent autant les unes que les autres
  const NOTES = [587.33, 698.46, 880, 1046.5, 1318.5, 1760, 2093, 2637];   // toujours les mêmes notes : les éclats restent accordés entre eux
  const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];

  // Le moteur est séparé du bouton pour pouvoir être testé hors ligne
  const engine = ctx => {
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
    const F = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const P = (v, to) => { if (!ctx.createStereoPanner) return G(1, to); const n = ctx.createStereoPanner(); n.pan.value = Math.max(-1, Math.min(1, v)); n.connect(to); return n; };
    const osc = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); return o; };
    const glide = (p, v, s) => p.setTargetAtTime(v, ctx.currentTime, s);
    const fill = (sec, ch, fn) => { const n = ctx.sampleRate * sec | 0, b = ctx.createBuffer(ch, n, ctx.sampleRate); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = fn(i / n); } return b; };

    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -10; limit.knee.value = 8; limit.ratio.value = 12; limit.attack.value = .003; limit.release.value = .25; limit.connect(ctx.destination);
    const master = G(0, limit), hall = ctx.createConvolver(); hall.buffer = fill(1.9, 2, x => (Math.random() * 2 - 1) * Math.pow(1 - x, 3.2));
    const wet = G(1, F('highpass', 160, .5, F('lowpass', 5200, .5, hall))); hall.connect(G(.5, master));
    const noise = fill(2, 1, () => Math.random() * 2 - 1);
    // Trois voies : le trou noir, les boutons, et les animations, qui s'effacent pendant le trou noir ou une création en grand
    const way = () => ({ dry: G(1, master), wet: G(1, wet) }), main = way(), touch = way(), world = way();
    let bus = main, amp = 1, alive = 0;
    const via = (b, a, fn) => { bus = b; amp = a; fn(); bus = main; amp = 1; };
    const hiss = (to, loop) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = loop; s.connect(to); return s; };
    // Sature un peu les graves : leurs harmoniques s'entendent même sur un haut-parleur de téléphone
    const warm = to => { const w = ctx.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh((i / 512 - 1) * 2.6); w.curve = c; w.connect(to); return w; };

    // Un éclat de verre. bend : hauteur à la fin (moins de 1 = il tombe), rise : il apparaît en douceur
    const glass = (t, f, vol, pan, bend = 1, len = .5, rise = .003) => {
      if ((vol *= amp) < .0008 || alive > 40) return;   // trop faible, ou trop de sons à la fois pour un téléphone
      const p = P(pan, bus.dry); p.connect(bus.wet); alive++;
      for (const [k, v, l] of [[1, 1, 1], [2.76, .32, .55], [5.4, .1, .3]]) {
        if (f * k > 11000) continue;
        const g = G(0, p), o = osc('sine', f * k, g), end = t + rise + len * l;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + rise); g.gain.exponentialRampToValueAtTime(vol * v * .001, end); g.gain.linearRampToValueAtTime(0, end + .01);
        if (bend !== 1) { o.frequency.setValueAtTime(f * k, t); o.frequency.exponentialRampToValueAtTime(f * k * bend, end); }
        o.start(t); o.stop(end + .02); if (k === 1) o.onended = () => { alive--; };
      }
    };
    const env = (g, t, v, up, end) => { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + up); g.gain.exponentialRampToValueAtTime(v * .001, end); g.gain.linearRampToValueAtTime(0, end + .01); };
    // Un souffle qui passe : de f à f2, d'un côté à l'autre
    const air = (t, f, f2, len, vol, pan = 0, pan2 = pan, q = 1.1) => {
      if ((vol *= amp) < .001) return;
      const p = P(pan, bus.dry), g = G(0, p), b = F('bandpass', f, q, g), n = hiss(b, true); p.connect(G(.5, bus.wet));
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + len * .4); g.gain.setTargetAtTime(0, t + len * .4, len * .17);
      b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(f2, t + len); if (p.pan) p.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, pan2)), t + len);
      n.start(t, Math.random()); n.stop(t + len * 1.7);
    };
    // Une note douce qui glisse
    const tone = (t, f, f2, len, vol, pan = 0, type = 'sine') => { if ((vol *= amp) < .0008) return; const p = P(pan, bus.dry), g = G(0, p), o = osc(type, f, g); p.connect(G(.6, bus.wet)); env(g, t, vol, Math.min(.05, len * .2), t + len); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + len * .8); o.start(t); o.stop(t + len + .02); };
    // Un choc sourd, comme un bloc qui se pose
    const thud = (t, f, vol, pan = 0) => { if ((vol *= amp) < .0008) return; const p = P(pan, bus.dry), g = G(0, p), o = osc('triangle', f, g); p.connect(G(.25, bus.wet)); env(g, t, vol, .003, t + .24); o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + .05); o.start(t); o.stop(t + .27); };
    // Un petit clic net
    const tap = (t, f, vol, pan = 0) => { if ((vol *= amp) < .0008) return; const p = P(pan, bus.dry), g = G(0, p), o = osc('sine', f, g), h = G(0, p), n = hiss(F('bandpass', Math.min(9000, f * 3.2), 1.4, h), true); p.connect(G(.15, bus.wet)); env(g, t, vol, .002, t + .055); env(h, t, vol * .8, .001, t + .018); o.frequency.setValueAtTime(f * 1.25, t); o.frequency.exponentialRampToValueAtTime(f, t + .03); o.start(t); o.stop(t + .07); n.start(t, Math.random()); n.stop(t + .04); };
    const note = n => NOTES[(n %= 14) < 8 ? n : 14 - n];   // monte la gamme puis la redescend
    const chord = (t, vol, pan = 0) => [0, 2, 4, 5].forEach((n, i) => glass(t + i * .055, NOTES[n], vol, pan + i * .2 - .3, 1, .95, .004));
    // Un son par geste des animations, joué par la partition de constellation.js
    const cues = {
      none() {},
      slice(t, x, lap, n) { air(t, 900, 5200, .28, .22, x - .3, x + .3, 2); glass(t + .16, NOTES[n + 2], .05, x, 1, .4); },
      pull(t, x, lap, n) { tone(t, NOTES[n - 4] / 4, NOTES[n - 4] / 2, .5, .1, x, 'triangle'); thud(t + .3, 120, .12, x); glass(t + .3, NOTES[n - 4], .04, x, 1, .5); },
      tuck(t, x) { tone(t, 587, 147, .6, .09, x, 'triangle'); air(t, 2600, 400, .5, .12, x); thud(t + .42, 98, .15, x); },
      round(t, x) { air(t, 300, 2200, 1.1, .2, x - .4, x + .4); tone(t, 146.8, 440, 1.2, .09, x); [0, 2, 4, 5].forEach((k, i) => glass(t + .3 + i * .16, NOTES[k], .035, x + i * .2 - .3, 1, .8, .03)); },
      square(t, x) { air(t, 2200, 300, 1.1, .18, x + .4, x - .4); tone(t, 440, 146.8, 1.2, .08, x); thud(t + .95, 110, .12, x); },
      tile(t, x, lap, size, at) { tap(t, 420 + at * 90 + R(-20, 20), .022, x + at * .5); if (Math.random() < .25) glass(t, NOTES[2 + Math.round((at + 1) * 1.5)], .012, x + at * .5, 1, .3); },
      block(t, x, lap, size, at) { thud(t, Math.min(330, 95 / size ** .8), Math.min(.2, .06 + size * .09), x + at * .4); glass(t + .01, pick(NOTES), .02, x + at * .4, 1, .35); },
      water(t, x, lap, size, at) { tone(t, 500 + R(0, 300), 1100 + R(0, 400), .16, .03, x + at * .5); air(t, 1200, 700, .3, .03, x + at * .5); },
      chord(t, x) { chord(t, .06, x); },
      sink(t, x) { air(t, 2400, 220, 1, .16, x); [5, 4, 2, 0].forEach((k, i) => glass(t + i * .11, NOTES[k], .03, x + .3 - i * .2, .8, .45)); },
      boom(t, x) { me.blast(x * 1.5, .5, 2.2, .3); },
      spark(t, x) { const p = x + R(-.6, .6); for (let i = 0; i < 3; i++) tap(t + i * R(.012, .03), R(1400, 3200), .035, p); },
      pen(t, x, lap, len) { for (let i = 0; i < 7; i++) { air(t + i * len / 7, 3200 + R(-500, 500), 4600, len / 6, .035, x + i / 7 - .5, x + i / 7 - .4, 3); tap(t + i * len / 7, 1300 + i * 90, .02, x + i / 7 - .5); } },
      pick(t, x) { tap(t, 880, .07, x); glass(t + .02, NOTES[4], .025, x, 1, .3); },
      brush(t, x, lap, len, k) { const n = Math.round(len / .22); for (let i = 0; i < n; i++) air(t + i * len / n, (i % 2 ? 1500 : 850) * k, (i % 2 ? 850 : 1500) * k, len / n * 1.3, .07, x + (i % 2 ? .3 : -.3), x + (i % 2 ? -.3 : .3), 1.4); },
      keys(t, x, lap, len, words) { const n = words[lap % words.length]; for (let i = 0; i < n; i++) tap(t + i * len / n + R(0, .012), R(620, 860), .045, x + i / n * .6 - .3); },
      grow(t, x, lap, len) { tone(t, 220, 587, len + .15, .08, x, 'triangle'); air(t, 500, 2400, len, .1, x); },
      layers(t, x, lap, way) { for (let i = 0; i < 4; i++) { const n = way > 0 ? i : 3 - i; air(t + i * .14, 700 + n * 350, (700 + n * 350) * (way > 0 ? 2 : .5), .45, .08, x - way * .3, x + way * .3); glass(t + .1 + i * .14, NOTES[n * 2], .04, x + n * .2 - .3, 1, .7); } },
      glint(t, x) { for (let i = 0; i < 8; i++) glass(t + i * .08, note(i), .022, x + i / 9 - .5, 1, .5); air(t, 3000, 8000, .9, .05, x - .5, x + .5, 2); },
      part(t, x, lap, n) { tap(t, 520 + n * 60, .04, x + (n % 3 - 1) * .25); glass(t, NOTES[n % 8], .016, x + (n % 3 - 1) * .25, 1, .3); },
      paint(t, x) { air(t, 600, 4200, 1.3, .13, x - .5, x + .5); for (let i = 0; i < 7; i++) glass(t + i * .17, NOTES[i], .026, x + i / 6 - .5, 1, .6); },
      over(t, x, lap, n) { tap(t, 700 + n * 120, .04, x + .35 - n * .35); },
      coin(t, x) { glass(t, NOTES[5], .07, x, 1, .18); glass(t + .09, NOTES[7], .075, x, 1, .8); for (let i = 0; i < 8; i++) tap(t + .38 + i * .045, 1500 - i * 70, .018, x + .3); },
      level(t, x) { tone(t, 293.7, 880, 1.1, .06, x, 'triangle'); for (let i = 0; i < 10; i++) tap(t + i * .1, 600 + i * 80, .022, x + i * .05 - .25); chord(t + 1.05, .04, x); },
      fold(t, x, lap, len, way) { tone(t, way > 0 ? 293.7 : 587.3, way > 0 ? 587.3 : 293.7, len, .06, x, 'triangle'); air(t, way > 0 ? 600 : 2400, way > 0 ? 2400 : 600, len, .1, x); thud(t + len - .1, 130, .1, x); },
      line(t, x, lap, n) { tap(t, 760, .05, x); glass(t, NOTES[n * 2], .035, x, 1, .4); },
      faster(t, x, lap, n, last) { const k = n / last; glass(t, NOTES[n], .045 + k * .025, x, 1, .5); air(t, 260 + n * 130, 520 + n * 420, 1.05, .07 + k * .2, x + .4, x - .4); tone(t, 73.4 * Math.pow(2, n / 6), 73.4 * Math.pow(2, (n + 1) / 6), 1, .05 + k * .06, x, 'triangle'); },
      dust(t, x) { me.blast(x, .3, 0, .3); air(t, 5200, 300, 2.4, .22, x - .3, x + .6); for (let i = 0; i < 26; i++) glass(t + Math.pow(i / 26, .8) * 2, pick(NOTES) * pick([1, 2]), R(.02, .045) * (1 - i / 40), x + i / 26 * .8 - .2, R(.6, .9), R(.2, .6)); },
      rebuild(t, x) { air(t, 260, 1800, 1.4, .12, x); [0, 1, 2, 4, 5].forEach((k, i) => glass(t + .3 + i * .16, NOTES[k], .028, x + i * .15 - .3, 1, .6, .02)); }
    };

    let v = null, due = 0, tick = 0, back = null;
    const open = (pan, who) => {
      const t = ctx.currentTime, place = P(pan, bus.dry), out = G(0, place), send = G(.35, bus.wet); out.connect(send);
      const lp = F('lowpass', 170, .7, out), deep = G(.34, warm(lp));
      const low = [osc('sine', 36.7, deep), osc('sine', 37.05, deep), osc('triangle', 73.4, G(.4, deep))];
      const swirl = P(0, out), wind = G(.1, swirl), band = F('bandpass', 160, 1.1, wind), air = G(0, swirl), thin = F('bandpass', 1500, 2.2, air);
      const turn = osc('sine', .35, G(1, null)), amt = G(.55, null); turn.disconnect(); turn.connect(amt); if (swirl.pan) amt.connect(swirl.pan);   // le vent tourne autour du trou
      const w = hiss(band, true); w.connect(thin);
      for (const o of [...low, turn]) o.start(t); w.start(t, Math.random());
      out.gain.setTargetAtTime(.1 * MIX.souffle, t, .12);
      v = { who, place, out, lp, low, band, wind, air, thin, turn, src: [...low, turn, w] }; due = 0; tick = 0;
      if (back) { back.gain.cancelScheduledValues(t); back.gain.setTargetAtTime(0, t, .08); back = null; }
    };
    // Juste avant d'exploser, tout est aspiré d'un coup
    const shut = () => {
      const t = ctx.currentTime, { out, low, band, src } = v; v = null;
      band.frequency.cancelScheduledValues(t); band.frequency.setTargetAtTime(2600, t, .05);
      for (const o of low) { o.frequency.cancelScheduledValues(t); o.frequency.setTargetAtTime(o.frequency.value * 1.8, t, .06); }
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t + .06, .025); for (const s of src) s.stop(t + .4);
    };

    // Défilement : un vent doux qui suit la vitesse, une seule voie toujours ouverte
    const wind = G(0, world.dry), breeze = F('bandpass', 300, .8, wind); wind.connect(G(.4, world.wet)); let gale = null, blow = 0, rest = 0;
    let last = { name: '', t: 0 }, foot = 0, low = 0;
    const me = {
      ctx, master,
      duck(k) { if (k === low) return; low = k; glide(world.dry.gain, 1 - k, k ? .08 : .6); glide(world.wet.gain, 1 - k, k ? .08 : .6); },
      scroll(vel, dt) {
        const k = Math.min(1, Math.abs(vel) / 70); if ((rest -= dt) > 0) return; rest = .05;
        if (k < .01 && blow < .01) { if (gale) { gale.stop(ctx.currentTime + .6); gale = null; } return; }
        if (!gale) { gale = hiss(breeze, true); gale.start(ctx.currentTime, Math.random()); }
        blow = k; glide(wind.gain, Math.pow(k, .8) * .1 * MIX.defilement, k ? .09 : .16); glide(breeze.frequency, 260 + k * 1100, .12);
      },
      // Suit une animation : s vient de constellation.js, score est sa partition
      scene(s, score) {
        if (!s || s.near < .05) { last.name = ''; return; }
        const [len, list] = score[s.name], fresh = last.name !== s.name || s.t < last.t || s.t - last.t > .5, from = fresh ? (s.t < .5 ? 0 : s.t) : last.t, lap = Math.floor(s.t / len), t = ctx.currentTime + .005;
        const a = s.near * LEVEL[s.name] * REPEAT[Math.min(lap, REPEAT.length - 1)] * MIX.animations;
        via(world, a, () => {
          for (const [at, name, ...more] of list) if (s.t >= at && Math.floor((s.t - at) / len) > Math.floor((from - at) / len)) cues[name](t, s.x * .35, lap, ...more);
          // Les pas de la course : un appui toutes les demi-foulées
          const f = Math.floor(s.stride * 2); if (s.stride && f !== foot) thud(t, 150, .07, s.x * .35 + (f % 2 ? .12 : -.12)); foot = f;
        });
        last = { name: s.name, t: s.t };
      },
      hover(kind, n = 0, x = 0) { const t = ctx.currentTime + .003; via(touch, MIX.survol * 2.8, () => { if (kind === 'letter') glass(t, note(n), .022, x, 1, .35); else if (kind === 'tri') glass(t, note(n / 2.5 | 0), .02, x, 1, .25); else if (kind === 'logo') for (let i = 0; i < 4; i++) glass(t + i * .04, note(3 + i), .014, x, 1.02, .25); else tap(t, kind === 'word' ? 480 : 640, .035, x); }); },
      click(kind, x = 0) {
        const t = ctx.currentTime + .003; via(touch, MIX.clic * 2.2, () => {
          tap(t, 420, .1, x);
          if (kind === 'open') { air(t, 400, 3200, .5, .14, x, 0); [0, 2, 4].forEach((n, i) => glass(t + .05 + i * .06, NOTES[n], .035, x * (1 - i / 2), 1, .7)); }
          else if (kind === 'close') { air(t, 2600, 350, .4, .12, 0); [4, 2, 0].forEach((n, i) => glass(t + .03 + i * .06, NOTES[n], .028, 0, 1, .45)); }
          else if (kind === 'next' || kind === 'prev') { const d = kind === 'next' ? 1 : -1; air(t, 900, 2200, .35, .13, d * .7, -d * .5); glass(t + .06, NOTES[d > 0 ? 4 : 2], .035, d * .3, 1, .4); }
          else if (kind === 'filter') [1, 3].forEach((n, i) => glass(t + i * .05, NOTES[n], .035, x, 1, .4));
          else [0, 4].forEach((n, i) => glass(t + i * .045, NOTES[n], .035, x, 1, .5));
        });
      },
      // Une forme devient la suivante : une note par section, qui monte à mesure qu'on descend dans la page
      morph(n, down, far) { const t = ctx.currentTime + .005; via(world, MIX.defilement, () => { const l = far ? 1.5 : .9; air(t, down ? 350 : 1500, down ? 1500 : 350, l, far ? .2 : .11, -.5, .5); glass(t + l * .3, NOTES[n % 8] / 2, .05, -.2, 1, 1.4, .06); glass(t + l * .42, NOTES[(n + 2) % 8] / 2, .035, .2, 1, 1.4, .06); }); },
      tri(k, x) { via(world, MIX.animations, () => tap(ctx.currentTime + .003, 500 + k * 900, .05, x)); },
      word(k) { via(world, MIX.defilement, () => glass(ctx.currentTime + .003, NOTES[[0, 2, 4, 3, 1, 4, 5, 2][k % 8]], .035, (k % 5 - 2) * .2, 1, .45, .01)); },
      title(n, gap) { const t = ctx.currentTime + .01; via(world, MIX.animations, () => { for (let i = 0; i < Math.min(n, 12); i++) glass(t + .08 + i * Math.max(.03, gap), NOTES[i % 6], .028, i / n - .5, 1, .4, .008); }); },
      panel(x) { via(world, MIX.defilement, () => { const t = ctx.currentTime + .003; tap(t, 340, .09, x); glass(t, NOTES[2], .03, x, 1, .35); }); },
      // À appeler à chaque image. e : charge de 0 à 1, ou -1 sans trou noir. x : position de -1 à 1
      hole(e, x, dt, vol = 1, who = 'main') {
        if (v && e >= 0 && v.who !== who) shut();
        if (e < 0) { if (v) shut(); return; }
        if (!v) via(who === 'main' ? main : world, 1, () => open(x * .6, who));
        due += dt * (4 + e * 13);
        if (due >= 1) { due %= 1; via(who === 'main' ? main : world, vol, () => glass(ctx.currentTime + R(0, .04), pick(NOTES) * (e > .5 && Math.random() < .4 ? 2 : 1), R(.012, .035) * (.8 + e * .8) * MIX.eclats, x * .5 + R(-.6, .6), R(.35, .6), R(.16, .34), .012)); }
        if ((tick -= dt) > 0) return; tick = .05;   // vingt réglages par seconde suffisent, le navigateur lisse le reste
        const up = Math.pow(2, e * 7 / 12);
        glide(v.low[0].frequency, 36.7 * up, .2); glide(v.low[1].frequency, 37.05 * up + e * .8, .2); glide(v.low[2].frequency, 73.4 * up, .2);
        glide(v.lp.frequency, 190 + e * 420, .2); glide(v.band.frequency, 160 + e * e * 900, .2); glide(v.wind.gain, .9 + e * 1.5, .2);
        glide(v.thin.frequency, 1500 + e * 2200, .2); glide(v.air.gain, e * e * .55, .2); glide(v.turn.frequency, .35 + e * 1.5, .3);
        glide(v.out.gain, (.1 + e * .17) * vol * MIX.souffle, .2); if (v.place.pan) glide(v.place.pan, x * .6, .06);
      },
      // f : force de 0 à 1
      blast(x, f, wait = 1.7, k = 1) {
        const t = ctx.currentTime + .01, out = P(x * .4, bus.dry), vol = (.3 + f * .7) * MIX.explosion * amp * k; out.connect(G(.4, bus.wet)); if (vol < .002) return;
        const tail = .7 + f * 1.5, g = G(0, out), drop = osc('sine', 130, warm(g));
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * .62, t + .008); g.gain.exponentialRampToValueAtTime(.0006, t + tail); g.gain.linearRampToValueAtTime(0, t + tail + .02);
        drop.frequency.setValueAtTime(95 + f * 45, t); drop.frequency.exponentialRampToValueAtTime(29, t + .22 + f * .5); drop.start(t); drop.stop(t + tail + .05);
        const b = G(0, out), sweep = F('lowpass', 200, .6, b), n = hiss(sweep, true), len = tail * 1.25;
        b.gain.setValueAtTime(0, t); b.gain.linearRampToValueAtTime(vol * .85, t + .012); b.gain.exponentialRampToValueAtTime(.0006, t + len); b.gain.linearRampToValueAtTime(0, t + len + .02);
        sweep.frequency.setValueAtTime(1600 + f * 5200, t); sweep.frequency.exponentialRampToValueAtTime(110, t + len * .8); n.start(t, Math.random()); n.stop(t + len + .05);
        for (let i = 0, k = 8 + f * 26 | 0; i < k; i++) { const d = Math.pow(i / k, 1.7) * (.5 + f * 1.1); glass(t + .03 + d + R(0, .03), pick(NOTES) * pick([1, 1, 2]), R(.03, .075) * (.5 + f * .5) * (1 - d * .4) * MIX.eclats, R(-.9, .9), R(.8, .97), R(.25, .8)); }
        // Les triangles reviennent : un souffle léger qui monte, puis quelques notes
        if (!wait) return;
        const h = G(1, bus.dry), r = G(0, h), lift = F('bandpass', 300, .9, r), s = hiss(lift, true), t2 = t + wait; h.connect(bus.wet); if (bus === main) back = h;
        r.gain.setValueAtTime(0, t2); r.gain.linearRampToValueAtTime(.2 * (.5 + f * .5) * MIX.retour * amp, t2 + 1.3); r.gain.linearRampToValueAtTime(0, t2 + 2.2);
        lift.frequency.setValueAtTime(260, t2); lift.frequency.exponentialRampToValueAtTime(1500, t2 + 2); s.start(t2); s.stop(t2 + 2.3);
      },
      // Le logo ou le personnage se casse, puis se recompose après `wait` secondes
      shatter(x, wait, k = 12) {
        const t = ctx.currentTime + .01, one = (d, i, b) => glass(t + d, b ? NOTES[i % 8] : pick(NOTES) * pick([1, 2]), R(.05, .09) * (b ? .6 * MIX.retour : MIX.eclats), x * .5 + R(-.35, .35), b ? 1 : R(.75, .95), R(.2, .5), b ? .03 : .003);
        for (let i = 0; i < k; i++) one(Math.pow(i / k, 1.4) * .6 + R(0, .02), i); for (let i = 0; i < 8; i++) one(wait + i * .1, i, true);
      },
      hello() { const t = ctx.currentTime + .05; [0, 2, 4].forEach((n, i) => glass(t + i * .09, NOTES[n], .05, i * .3 - .3, 1, .7)); },
      stop() { if (v) shut(); }
    };
    return me;
  };

  let E = null, on = false, nap;
  const save = v => { try { localStorage.setItem('son', v); } catch {} };
  const wake = () => {
    if (!on || document.hidden) return;
    if (!E) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; E = engine(new C({ latencyHint: 'interactive' })); }
    clearTimeout(nap); if (E.ctx.state !== 'running') E.ctx.resume().catch(() => {});
    const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(VOLUME, t, .03);
  };
  const sleep = () => { if (!E) return; E.stop(); const g = E.master.gain, t = E.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .04); clearTimeout(nap); nap = setTimeout(() => E.ctx.suspend(), 350); };
  const say = (fn, ...a) => { if (on && !document.hidden && E?.ctx.state === 'running') E[fn](...a); };

  const button = b => {
    const show = () => b.setAttribute('aria-pressed', on);
    try { on = localStorage.getItem('son') === '1'; } catch {}
    b.hidden = false; show();
    b.addEventListener('click', () => { on = !on; save(on ? '1' : '0'); show(); if (on) { wake(); E?.hello(); } else sleep(); });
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
    E.scene(sc, K.score); E.scroll(far ? 0 : s.vel, dt);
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
  return { engine, button, frame, leap: () => { far = true; }, ...live };
})();
