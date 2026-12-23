/* Le skin de Zari : squelette, poses et objets qui tombent avec lui. Données : skin.js (tools/build_skin.py). */
window.Figure = (() => {
  const D = window.SKIN; if (!D) return null;
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const points = new Int16Array(bytes(D.points).buffer), colors = bytes(D.colors), suzanne = new Int16Array(bytes(D.suzanne).buffer);
  const J = D.joints, U = D.unit;

  /* ---------- Matrices 4x4 (par colonnes) ---------- */
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const T = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  const S = s => new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]);
  const R = (x, y, z) => {
    const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
    return mul(new Float32Array([e, f, 0, 0, -f, e, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
      mul(new Float32Array([1, 0, 0, 0, 0, a, b, 0, 0, -b, a, 0, 0, 0, 0, 1]), new Float32Array([c, 0, -d, 0, 0, 1, 0, 0, d, 0, c, 0, 0, 0, 0, 1])));
  };
  const about = (j, r) => mul(T(...j), mul(R(...r), T(-j[0], -j[1], -j[2])));

  /* ---------- Squelette ---------- */
  // [os parent, articulation] dans l'ordre des os de build_skin.py
  const BONES = [[-1, 'root'], [0, 'waist'], [1, 'neck'], [1, 'shR'], [3, 'elR'], [4, 'wrR'], [1, 'shL'], [6, 'elL'], [7, 'wrL'], [0, 'hipR'], [0, 'hipL'], [10, 'knL'], [11, 'anL']];
  const centers = BONES.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < D.np; i++) { const c = centers[colors[i * 4 + 3]]; for (let k = 0; k < 3; k++) c[k] += points[i * 3 + k] / U; c[3]++; }
  centers.forEach(c => { for (let k = 0; k < 3; k++) c[k] /= c[3] || 1; });
  // direction dans laquelle chaque os part quand le personnage éclate
  const BLAST = [[.2, -.3, -.5], [-.1, .3, -.7], [.3, 1.5, .5], [-1.2, .8, .3], [-1.9, .3, .6], [-2.3, -.5, .1], [1.2, .7, .4], [1.9, .1, .1], [2.2, -.7, .6], [-1, -1.1, .5], [.5, -.9, .4], [.9, -1.5, .1], [1.2, -2.1, .6]];

  // pendant la chute, les directions sont celles de l'écran : tête devant à gauche, bras arrachés vers le haut par le vent, jambes derrière à droite
  const BLAST_FALL = [[.3, -.5, -.1], [-.25, -.35, -.3], [-.75, -.45, .5], [-.55, .75, .9], [-.95, 1.25, .7], [-1.15, 1.75, .4], [.15, .95, -.7], [.35, 1.5, -.8], [.6, 2, -.5], [.75, -1.15, .6], [.95, .25, -.2], [1.35, .6, .2], [1.55, 1.15, .4]];

  // Chute libre sur le dos, vu de côté : tête à gauche, regard vers le ciel, bras et jambes aspirés vers le haut
  const falling = (t, f, look) => {
    const w = (s, p = 0) => Math.sin(t * s + p) * f, H = Math.PI / 2;
    return [
      [w(.5) * .1, H + w(.7) * .07, H + .14 + w(.6, 1) * .07],
      [.16 + w(1.1) * .04, w(.7) * .06, 0],
      [-.16 + look[1] * .12 + w(1) * .05, -look[0] * .2, w(.8, 1) * .06],
      [-1.5 + w(2.3) * .13, 0, -.1 + w(1.9) * .08], [-.35 + w(3.1, 1) * .13, 0, 0], [-.25 + w(5.3) * .16, 0, 0],
      [-2.15 + w(2.1, 2) * .13, 0, .4 + w(1.8, 1) * .1], [-.3 + w(2.9) * .13, 0, 0], [-.2 + w(5.1, 1) * .16, 0, 0],
      [-1.05 + w(2.4) * .14, 0, -.14],
      [-.85 + w(2, 1) * .12, 0, .12 + w(1.7) * .05], [.8 + w(2.3) * .14, 0, 0], [.3 + w(3.9) * .12, 0, 0]
    ];
  };
  // Salut : il flotte et fait signe de la main droite
  const waving = (t, look) => [
    [.04, Math.sin(t * .6) * .12, Math.sin(t * .8) * .03], [0, 0, Math.sin(t * .8) * .03], [-.05 - look[1] * .25, look[0] * .4, Math.sin(t * 1.2) * .06],
    [.05, 0, -2.45 + Math.sin(t * 4.6) * .1], [0, 0, -.25 + Math.sin(t * 4.6 + .5) * .42], [0, 0, Math.sin(t * 4.6 + 1) * .25],
    [Math.sin(t * .9) * .06, 0, .16], [-.12, 0, 0], [0, 0, 0], [Math.sin(t) * .06, 0, 0], [Math.sin(t + 1) * .05, 0, 0], [.08, 0, 0], [0, 0, 0]
  ];
  const out = new Float32Array(16 * BONES.length);
  const pose = (t, wave, flutter, boom, look) => {
    const A = wave ? waving(t, look) : falling(t, flutter, look), m = [];
    BONES.forEach(([p, j], i) => {
      let q = about(J[j], A[i]);
      m[i] = p < 0 ? mul(T(0, Math.sin(t * 1.1) * .12, 0), q) : mul(m[p], q);
      if (Math.abs(boom) > .001) {
        const b = (wave ? BLAST : BLAST_FALL)[i], s = boom * (wave ? 1.15 : 1), sway = Math.sin(t * 2.2 + i * 1.7) * .1 * boom;   // les morceaux flottent dans le vent
        q = mul(T(b[0] * s, b[1] * s + sway + boom * boom * (wave ? -.35 : .1), b[2] * s), mul(m[i], about(centers[i], [b[1] * boom * 1.6, b[0] * boom * 1.2, b[2] * boom * 2.4])));
      } else q = m[i];
      out.set(q, i * 16);
    });
    return out;
  };

  // squelette seul : une rotation par os, une matrice par os (la course de la section Luau)
  const rig = A => { const m = []; BONES.forEach(([p, j], i) => { const q = about(J[j], A[i]); m[i] = p < 0 ? q : mul(m[p], q); }); return m; };

  /* ---------- Objets autour du personnage ---------- */
  const small = innerWidth < 900, rnd = (a, b) => a + Math.random() * (b - a);
    const NONE = [0, 0, 0, 0], kx = small ? .82 : 1;
  const prop = o => ({ wx: 0, wy: 0, bx: 0, by: 0, bt: 9, ox: 0, oy: 0, vx: 0, vy: 0, spin: 0, chrome: 1, rx: rnd(0, 6), ry: rnd(0, 6), tint: NONE, ...o });
  const props = [
    prop({ kind: 'blender', hold: 1, x: -2.4 * kx, y: 2.15, z: .2, s: .62, ph: 0 }),
    prop({ kind: 'lua', hold: 1, x: 1.95 * kx, y: -1.95, z: .5, s: .55, ph: 2 })
  ];
  for (let i = 0; i < (small ? 5 : 8); i++) {
    const side = i % 2 ? 1 : -1, back = i % 3 === 0;
    props.push(prop({ kind: 'cube', chrome: 0, x: side * rnd(back ? .3 : 1.7, 3.1) * kx, y: -7 + i * 14 / 8 + rnd(-.4, .4), z: back ? rnd(-5, -2.5) : rnd(-2, 0), s: rnd(.3, .62), v: rnd(.9, 1.6) }));
  }
  ['code0', 'code1', 'code2', 'code3'].forEach((kind, i) =>
    props.push(prop({ kind, flat: 1, chrome: .55, x: (i % 2 ? -1 : 1) * rnd(1.4, 2.6) * kx, y: -6 + i * 3.5, z: rnd(-3.2, -1.6), s: small ? .7 : 1, v: rnd(.7, 1), ph: i })));

  // Souffle du trou noir : chaque objet part à l'opposé, puis revient sans rebond
  const blast = (from, f) => props.forEach(p => {
    const k = 10 / (10 - p.z), dx = (p.x + p.ox + p.bx) * k - from[0], dy = (p.y + p.oy + p.by) * k - from[1], d = Math.hypot(dx, dy) || 1, v = f * rnd(9, 15) * Math.exp(-d * .07);
    p.wx += dx / d * v; p.wy += dy / d * v; p.bt = 0; p.spin += f * rnd(3, 8);
  });

  // dt, vitesse de chute, souris par rapport au personnage, écran -> unités du monde
  const update = (dt, t, speed, mouse) => props.forEach(p => {
    if (!p.hold) { p.y += dt * speed * p.v; if (p.y > 7) { p.y -= 14; p.ox = p.oy = p.vx = p.vy = 0; } }
    const k = 10 / (10 - p.z), dx = (p.x + p.ox) * k - mouse[0], dy = (p.y + p.oy) * k - mouse[1], d = Math.hypot(dx, dy) || 1, near = Math.max(0, 1 - d / 1.5);
    if (near > 0) { p.vx += dx / d * near * dt * 34; p.vy += dy / d * near * dt * 34; p.spin += near * dt * 16; }
    p.vx += (-p.ox * 9 - p.vx * 3) * dt; p.vy += (-p.oy * 9 - p.vy * 3) * dt; p.ox += p.vx * dt; p.oy += p.vy * dt; p.spin *= Math.exp(-dt * 1.3);
    if (p.bt < 6) { p.bt += dt; const q = Math.min(1, Math.max(0, (p.bt - .8) / 3)), r = Math.exp(-q * q * (3 - 2 * q) * 5 * dt), s = Math.exp(-dt * 1.7); p.wx *= s; p.wy *= s; p.bx = (p.bx + p.wx * dt) * r; p.by = (p.by + p.wy * dt) * r; } else p.bx = p.by = p.wx = p.wy = 0;
    p.rx += dt * (.5 + speed * .14 + p.spin) * (p.flat ? 0 : 1); p.ry += dt * (.4 + speed * .1 + p.spin);
    const rot = p.hold ? [Math.sin(t * .9 + p.ph) * .2, Math.sin(t * .7 + p.ph) * .5 + p.spin * .5, Math.sin(t * .6 + p.ph) * .12]
      : p.flat ? [0, Math.sin(t * .5 + p.ph) * .3, p.spin * .2] : [p.rx, p.ry, 0];
    p.m = mul(T(p.x + p.ox + p.bx, p.y + p.oy + p.by + (p.hold ? Math.sin(t * 1.2 + p.ph) * .18 : 0), p.z), mul(R(...rot), S(p.s)));
  });

  return { D, points, colors, suzanne, pose, rig, props, update, blast, count: BONES.length, verts: bytes(D.verts), index: new Uint16Array(bytes(D.index).buffer) };
})();
