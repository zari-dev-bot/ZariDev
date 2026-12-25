/* Constellation : un seul nuage de triangles qui change de forme au scroll. */
window.Constellation = (() => {
  const canvas = document.getElementById('constellation');
  const F = window.Figure, gl = F && canvas.getContext('webgl2', { antialias: innerWidth >= 900 || devicePixelRatio < 2, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const small = innerWidth < 900;
  const N = 11000;                           // au maximum : power en retire si l'appareil ralentit
  const AMB = Math.round(N * .05);           // triangles d'ambiance, toujours dispersés
  const M = N - AMB;
  // live : triangles animés dessinés. flow : part affichée, qui glisse vers le réglage de power. Les BAND derniers triangles gardés sont en fondu
  const BAND = 1600; let flow = small ? .6 : 1, live = M;

  /* ---------- Puissance de l'appareil ---------- */
  // Priorité à la fluidité : si des images sautent, on descend d'un niveau ; si tout est fluide, on remonte vers la qualité maximale.
  // LEVELS : [part des triangles, netteté]. Chaque section garde son niveau, car certaines sont plus lourdes à dessiner
  const power = (() => {
    const LEVELS = [[1, 1], [.8, 1], [.6, 1], [.6, .85], [.45, .75], [.35, .65], [.3, .55]], START = small ? 2 : 0, GOAL = 1000 / 60;
    const mid = a => a.sort((x, y) => x - y)[a.length >> 1], zones = {};
    let times = [], sum = 0, beat = GOAL, late = 0, settle = false, trial = null, zone = '-';
    const me = { share: LEVELS[START][0], sharp: 1, fps: 0, zones };
    const clear = () => { times = []; sum = 0; };
    // Section jamais vue : si une autre a déjà ralenti, on part directement aussi bas qu'elle
    const first = () => Math.max(START, ...Object.values(zones).filter(z => z.slow).map(z => z.level));
    // ms : temps réel depuis l'image précédente, name : forme à l'écran
    me.tick = (ms, name) => {
      const z = zones[name] ??= { level: first(), slow: false, calm: 0, wait: 2, probe: false };
      if (name !== zone) { zone = name; late = 0; settle = true; trial = null; clear(); }
      else if (!(ms > 0) || ms > 250) clear();   // onglet en pause : on oublie
      else { times.push(ms); if ((sum += ms) >= 300 && times.length >= 6) judge(z); }
      [me.share, me.sharp] = LEVELS[z.level];
    };
    const judge = z => {
      const n = times.length, avg = (sum - Math.max(...times)) / (n - 1), half = mid(times);   // une saccade isolée ne compte pas
      beat = Math.max(GOAL, Math.min(beat, half)); const lost = times.filter(x => x > beat * 1.5).length / n;
      clear(); if (settle) { settle = false; return; }   // on vient de changer : le temps que ça se voie
      me.fps = Math.round(1000 / avg);
      if (trial && avg < trial.avg * .9) trial = null;   // il y a du mieux : on était sur la bonne piste
      if (avg > beat * 1.15 || lost > .15) {
        z.calm = 0; if (++late < 2 && avg < beat * 1.5 && !trial && !z.probe) return;
        settle = true; trial ??= { avg, level: z.level };
        if (z.level < LEVELS.length - 1) { z.level = Math.min(LEVELS.length - 1, z.level + (avg > beat * 1.8 ? 2 : 1)); z.wait = z.probe ? Math.min(400, Math.max(8, z.wait * 3)) : Math.max(8, z.wait); z.slow = true; z.probe = false; }
        else if (trial.avg <= avg * 1.1) { z.level = trial.level; z.slow = false; beat = avg; trial = null; }   // rien n'y fait : c'est l'écran qui est limité (économie d'énergie), on rend tout
      } else {
        late = 0; trial = null; if (++z.calm < z.wait) return;
        z.calm = 0; z.probe = z.level > 0; if (z.level) { z.level--; settle = true; }
      }
    };
    return me;
  })();
  /* ---------- Fin puissance ---------- */
  const rnd = Math.random, sgn = () => rnd() < .5 ? -1 : 1;

  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const C = { iris: hex('#2f6bff'), amber: hex('#a9ccff'), teal: hex('#35b6ff'), magenta: hex('#6aa6ff'), blue: hex('#2756f0'), white: hex('#ffffff') };
  const PAL = [C.iris, C.iris, C.amber, C.teal, C.magenta, C.blue];
  const any = () => PAL[rnd() * PAL.length | 0];
  const tint = (c, keep = .8) => rnd() < keep ? c : any();

  /* ---------- Formes ---------- */
  const scatterPoint = () => [(rnd() - .5) * 24, (rnd() - .5) * 13, (rnd() - .5) * 10 - 1];
  const ambP = new Float32Array(AMB * 3), ambC = new Float32Array(AMB * 3);
  for (let i = 0; i < AMB; i++) { ambP.set(scatterPoint(), i * 3); ambC.set(any(), i * 3); }
  const shape = fn => {
    const p = new Float32Array(N * 3), c = new Float32Array(N * 3);
    for (let i = 0; i < M; i++) { const [pos, col] = fn(i); p.set(pos, i * 3); c.set(col, i * 3); }
    p.set(ambP, M * 3); c.set(ambC, M * 3);
    return { p, c };
  };

  /* ---------- Calcul des formes animées, sur la carte graphique ---------- */
  // Chaque triangle a ses données fixes (a0, a1…). À chaque image, le processeur n'envoie que quelques réglages (ce que anim renvoie)
  // et la carte graphique calcule la place oP et la couleur oC de tous les triangles d'un coup.
  const pack = (n, fn) => { const d = new Float32Array(M * n * 4); for (let i = 0; i < M; i++) d.set(fn(i).map(v => +v || 0), i * n * 4); return d; };
  const CALC = n => `#version 300 es
  precision highp float; precision highp int;
  ${Array.from({ length: n }, (_, k) => `in vec4 a${k};`).join('')} out vec3 oP,oC; uniform float uT;
  float sat(float x){ return clamp(x,0.,1.); } float ease(float x){ return x*x*(3.-2.*x); } float span(float a,float b){ return sat((uT-a)/(b-a)); }
  float hash(vec2 p){ vec3 q=fract(p.xyx*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  `;

  const pickWeighted = list => {
    const tot = list.reduce((s, b) => s + b.w, 0);
    return () => { let r = rnd() * tot; for (const b of list) if ((r -= b.w) <= 0) return b; return list[0]; };
  };

  // Le skin de Zari : points déjà échantillonnés, chacun rattaché à un os
  const part = new Float32Array(N).fill(-1), sk = F.points, sc3 = F.colors, unit = F.D.unit;
  const avatar = shape(i => {
    part[i] = sc3[i * 4 + 3];
    return [[sk[i * 3] / unit, sk[i * 3 + 1] / unit, sk[i * 3 + 2] / unit], [sc3[i * 4] / 255, sc3[i * 4 + 1] / 255, sc3[i * 4 + 2] / 255]];
  });

  // Le cube de Blender, qui se modèle tout seul. Une ligne = une modification, appliquée par-dessus les précédentes
  // cut : position des découpes par axe, out : extrusion des faces [droite, gauche, haut, bas, avant, arrière]
  // cap : taille des faces extrudées, ball : sphère, sel : partie allumée
  const START = { cut: [1, 1, 1], out: [0, 0, 0, 0, 0, 0], cap: 1, ball: 0 };
  const EDITS = [
    { sel: '' },
    { sel: 'y', cut: [1, .45, 1] },
    { sel: 'x', cut: [.45, .45, 1] },
    { sel: 'z', cut: [.45, .45, .45] },
    { sel: '2', out: [0, 0, .95, 0, 0, 0] },
    { sel: '0', out: [.95, 0, .95, 0, 0, 0] },
    { sel: '1', out: [.95, .95, .95, 0, 0, 0] },
    { sel: '4', out: [.95, .95, .95, 0, .95, 0] },
    { sel: 'cap', cap: 1.5 },
    { sel: 'all', out: [0, 0, 0, 0, 0, 0], cap: 1 },   // les blocs rentrent : cube propre avant la sphère
    { sel: 'all', ball: 1 },
    { sel: 'all', ball: 0 },
    { sel: 'all', ...START }
  ];
  const STEP = 1.25, SIZE = 1.2;               // secondes par modification, taille du cube
  const cube = (() => {
    const AX = [[0, 1, 2], [0, 1, 2], [1, 0, 2], [1, 0, 2], [2, 0, 1], [2, 0, 1]], info = [];
    const seg = () => [0, 1, 2, 2, 3, 4, 0, 4][rnd() * 8 | 0] + rnd();
    const s = shape(i => {
      const r = rnd(), f = [0, 0, 1, 1, 2, 2, 4, 4, 3, 5][rnd() * 10 | 0], ex = f !== 3 && f !== 5; let o;
      if (r < .07) { const a = rnd() * 3 | 0, tip = rnd() < .45, h = rnd(), q = tip ? (1 - h) * .11 : .012, g = rnd() * 6.283; o = { g: [0, 0, 0], axis: a, c: a ? C.amber : C.white }; o.g[a] = tip ? .85 + h * .3 : h * .85; o.g[(a + 1) % 3] = Math.cos(g) * q; o.g[(a + 2) % 3] = Math.sin(g) * q; }
      else if (r < .15) { const n = (rnd() * 9 | 0) - 4, l = (rnd() - .5) * 6; o = { floor: rnd() < .5 ? [n * .75, l] : [l, n * .75], c: C.blue.map(v => v * .75) }; }
      else {
        let u, v, line = -1;
        if (r < .27) { u = ex && rnd() < .5 ? 2 + (rnd() * 2 | 0) : rnd() * 6 | 0; v = ex && u % 5 && rnd() < .6 ? 2 + (rnd() * 2 | 0) : rnd() * 6 | 0; }                       // sommets
        else if (r < .84) { const n = (ex ? [0, 5, 1, 4, 2, 3, 2, 3, 2, 3, 2, 3] : [0, 5, 0, 5, 1, 4, 1, 4, 0, 5, 1, 4])[rnd() * 12 | 0], m = ex && (n === 2 || n === 3) && rnd() < .92 ? [1, 3, 2, 2, 1, 3, 2][rnd() * 7 | 0] + rnd() : seg(); if (rnd() < .5) { u = n; v = m; line = AX[f][1]; } else { u = m; v = n; line = AX[f][2]; } if (n % 5 === 0) line = -1; }   // arêtes
        else { const c = ex && rnd() < .7; u = c ? 2 + rnd() : seg(); v = c ? 2 + rnd() : seg(); }   // faces
        // place sur la sphère : même face, quadrillage régulier de 4 cases sur 4
        const even = n => n === 0 ? -1 : n === 5 ? 1 : rnd() < .34 ? 0 : n < 3 ? -.5 : .5, mid = r >= .84 ? [0, 0, 1, 0, 0] : [0, 2, 3, 2, 0], flow = (n, w) => { let a = 0; for (let k = 0; k < (n | 0); k++) a += w[k]; return (a + w[n | 0] * (n % 1)) / w.reduce((p, q) => p + q) * 2 - 1; },   // chaque point garde son rang, donc rien ne se croise
          inner = (n, m) => ex && (r >= .84 ? n > 2 && n < 3 : (m === 2 || m === 3) && n > 1 && n < 4), bu = Number.isInteger(u) ? even(u) : flow(u, inner(u, v) ? mid : [2, 1, 2, 1, 2]), bv = Number.isInteger(v) ? even(v) : flow(v, inner(v, u) ? mid : [2, 1, 2, 1, 2]), d = [0, 0, 0];
        d[AX[f][0]] = f % 2 ? -1 : 1; d[AX[f][1]] = Math.tan(bu * Math.PI / 4); d[AX[f][2]] = Math.tan(bv * Math.PI / 4); const far = 1.5 / Math.hypot(...d), round = d.map(v => v * far);
        // part arrière de la sphère, vue depuis l'écran
        const deep = Math.sin(.38) * round[1] + Math.cos(.38) * (Math.sin(.55) * round[0] + Math.cos(.55) * round[2]);
        o = { round, dim: .82 * (1 - Math.min(1, Math.max(0, deep / .5 + .5))), f, u, v, line, cap: u >= 1.9 && u <= 3.1 && v >= 1.9 && v <= 3.1, c: r < .27 ? C.amber : r < .84 ? tint(C.iris, .8) : C.blue };
      }
      info[i] = o; return [[0, 0, 0], o.c];
    });
    const mixS = (a, b, t) => { const o = {}; for (const k in START) o[k] = Array.isArray(a[k]) ? a[k].map((v, i) => v + (b[k][i] - v) * t) : a[k] + (b[k] - a[k]) * t; return o; };
    const keys = []; EDITS.reduce((p, e) => { const n = { ...p, ...e }; keys.push(n); return n; }, START);
    // Réglages de la forme à l'instant t, pour le shader ci-dessous
    s.anim = t => {
      const n = Math.floor(t / STEP) % keys.length, q = (t / STEP) % 1, now = keys[n], from = keys[(n || keys.length) - 1];
      const g = Math.min(1, q / .8), e = now.ball !== from.ball ? g * g * (3 - 2 * g) : 1 - Math.pow(1 - Math.min(1, q / .6), 4), S = mixS(from, now, e), lit = Math.min(1, q * 8) * (1 - Math.max(0, q - .55) / .45);
      const tool = '012345'.includes(now.sel) && now.sel ? now.sel >> 1 : 'xyz'.indexOf(now.sel || '-');   // axe utilisé par la modification en cours
      return { uCut: S.cut, uOut: new Float32Array(S.out), uCap: S.cap, uBall: S.ball, uLit: lit, uTool: tool,
        uSel: now.sel === 'all' ? [1, 0] : now.sel === 'cap' ? [2, 0] : !now.sel ? [0, 0] : 'xyz'.includes(now.sel) ? [3, 'xyz'.indexOf(now.sel)] : [4, +now.sel] };
    };
    s.gpu = {
      // a0 : sorte, face, u, v ; a1 : place fixe, ou place sur la sphère ; a2 : ombre, axe de l'arête, extrémité, axe de la flèche ; a3 : couleur
      n: 4, data: pack(4, i => { const o = info[i]; return [o.g ? 0 : o.floor ? 1 : 2, o.f, o.u, o.v, ...(o.g || (o.floor ? [o.floor[0], -1.6, o.floor[1]] : o.round)), 0, o.dim, o.line, o.cap, o.axis, ...o.c, 0]; }),
      glsl: `uniform vec3 uCut; uniform float uOut[6],uCap,uBall,uLit,uTool; uniform vec2 uSel;
      float up(float x){ return sat(min(x-1.,4.-x)); }
      float at(float i,float c,float k){ return i<.5?-1.:i<1.5?-c:i<2.5?-c*k:i<3.5?c*k:i<4.5?c:1.; }
      float grid(float x,float c,float k){ float i=min(4.,floor(x)); return mix(at(i,c,k),at(i+1.,c,k),x-i); }
      void main(){
        vec3 x=a1.xyz; float glow=1., sel=0.;
        if(a0.x<.5) glow=(1.-uBall)*(uTool==a2.w?.5+.5*uLit:.5);   // les flèches restent au centre, seul l'axe utilisé s'allume
        else if(a0.x>1.5){
          int f=int(a0.y+.5); float h=uOut[f], w=min(up(a0.z),up(a0.w)), cap=h>.01?1.+(uCap-1.)*min(1.,h):1.;
          vec3 q=vec3((f%2==1?-1.:1.)*(1.+h*w),grid(a0.z,f<2?uCut.y:uCut.x,cap),grid(a0.w,f<4?uCut.z:uCut.y,cap));
          q=f<2?q:f<4?q.yxz:q.yzx; x=mix(q,x,uBall); glow=1.-a2.x*uBall;
          sel=uSel.x==1.?.55-.3*uBall:uSel.x==2.?(a2.z>.5&&h>.01?1.:0.):uSel.x==3.?(a2.y==uSel.y?1.:0.):uSel.x==4.&&a0.y==uSel.y&&w>.01?1.:0.;
        }
        oP=x*${SIZE.toFixed(2)}; oC=mix(a3.rgb,vec3(1.),sel*uLit)*glow;
      }`
    };
    s.rest = STEP * 7.99; return s;
  })();

  // Galaxie : un coeur, deux grands bras, des étoiles éparses. Les étoiles tournent plus vite près du centre et traversent les bras
  const TWIST = 2.5, stars = Array.from({ length: M }, () => {
    const k = rnd(), g = () => rnd() + rnd() + rnd() - 1.5;
    if (k < .09) return { core: 1, r: 0, a: rnd() * 6.283, at: [g() * .55, g() * .32, g() * .55], c: rnd() < .4 ? C.amber : C.magenta, lum: .32 };
    const r = .5 + 3.8 * Math.pow(rnd(), .78) + rnd() * rnd() * .9, far = r / 4.4, x = rnd();
    return { r, a: rnd() * 6.283, y: g() * (.05 + .1 * (1 - far)), pull: k < .84 ? .95 : .3, w: .85 / (.5 + r), c: x < .05 ? C.white : far < .28 ? (x < .6 ? C.amber : C.magenta) : far < .6 ? (x < .5 ? C.teal : C.magenta) : (x < .7 ? C.iris : C.blue), lum: (x < .05 ? 1.3 : 1) * Math.min(1, .16 + r * .36) * (1 - .8 * Math.min(1, Math.max(0, (far - .62) / .5))) };
  });
  // Place et éclat d'une étoile à l'instant t : [x, y, z, éclat, angle]
  const star = (o, t) => {
    if (o.core) { const a = -t * .7, c = Math.cos(a), s = Math.sin(a), [x, y, z] = o.at; return [x * c - z * s, y, x * s + z * c, o.lum, 0]; }
    const S = TWIST * Math.log(o.r / .5), th = o.a - t * o.w, a = th - o.pull * Math.sin(2 * (th - S)) / 2, n = .5 + .5 * Math.cos(2 * (a - S));
    return [Math.cos(a) * o.r, o.y, Math.sin(a) * o.r, o.lum * (.22 + .78 * n * n), a];
  };
  const vortex = shape(i => [star(stars[i], 0).slice(0, 3), stars[i].c]);

  // La galaxie est un effet complet : calme, charge vers le centre, silence, explosion, puis elle se reforme
  const CALM = 1.8, CHARGE = 2.6, HUSH = .4, BOOM = CALM + CHARGE + HUSH, BACK = 2.3, CYCLE = BOOM + 6.6;   // en secondes
  (() => {
    const dir = () => { const a = rnd() * 6.283, y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q]; };
    const BOLTS = Array.from({ length: 13 }, (_, i) => { const a = i * 2.4 + rnd() * .3, y = .9 - i * .15, q = Math.sqrt(1 - y * y), l = .6 + rnd() * .5; return [Math.cos(a) * q * l, y * l, Math.sin(a) * q * l]; });
    const info = Array.from({ length: M }, () => { const k = rnd(); return { kind: k < .26 ? 'ring' : k < .36 ? 'jet' : k < .6 ? 'bolt' : 'spark', d: dir(), a: rnd() * 6.283, u: rnd(), v: rnd() - .5, late: rnd(), bolt: rnd() * 13 | 0, w: [rnd() - .5, rnd() - .5, rnd() - .5] }; });
    const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x, ease = x => x * x * (3 - 2 * x);
    vortex.gpu = {
      // a0 : cœur, rayon, angle, resserrement ; a1 : place du cœur, ou vitesse et hauteur, puis éclat ; a2 : couleur, sorte ; a3 : direction, retard ; a4 : angle, u, v, éclair ; a5 : écart, sens
      n: 6, data: pack(6, i => { const m = stars[i], o = info[i]; return [m.core, m.r, m.a, m.pull, ...(m.core ? m.at : [m.w, m.y, 0]), m.lum, ...m.c, ['ring', 'jet', 'bolt', 'spark'].indexOf(o.kind), ...o.d, o.late, o.a, o.u, o.v, o.bolt, ...o.w, i % 2]; }),
      glsl: `uniform float uTime,uB,uBeat; const vec3 BOLT[13]=vec3[13](${BOLTS.map(b => `vec3(${b.map(v => v.toFixed(4))})`)});
      vec3 node(float m){ return vec3(hash(vec2(a4.w*31.+m*7.,uBeat*13.)),hash(vec2(a4.w*31.+m*7.+3.,uBeat*13.+5.)),hash(vec2(a4.w*31.+m*7.+1.,uBeat*13.+9.)))-.5; }
      void main(){
        float t=uT, b=uB, r=a0.y, late=a3.w, shine, a00=0.; vec3 p0;
        if(a0.x>.5){ float a=-uTime*.7, c=cos(a), s=sin(a); p0=vec3(a1.x*c-a1.z*s,a1.y,a1.x*s+a1.z*c); shine=a1.w; }
        else { float S=${TWIST.toFixed(2)}*log(r/.5), th=a0.z-uTime*a1.x, a=th-a0.w*sin(2.*(th-S))/2., n=.5+.5*cos(2.*(a-S)); p0=vec3(cos(a)*r,a1.y,sin(a)*r); shine=a1.w*(.22+.78*n*n); a00=a; }
        vec3 p=p0; float white=0., glow=shine;
        if(b<0.){
          // charge : chaque étoile tombe en spirale dans le trou noir et y disparaît, puis d'autres arrivent de plus loin, en flux continu
          float r0=a0.x>.5?length(p0.xz):r, go=${CALM.toFixed(2)}+(r0/4.4*.7+late*.3)*.9, u=(t-go)/1.15;
          if(t>${CALM.toFixed(2)}&&u>0.){
            float a, from=r0, v=u;
            if(u>=1.){ float n=(u-1.)*1.6+a4.y, m=floor(n); v=n-m; from=2.6+3.6*hash(vec2(a4.y*917.,m*17.+a4.x)); a=mod(a4.w,3.)*2.094+m*.7+a5.x*1.1; glow=m<.5||go+1.15+(m+1.-a4.y)/1.6*1.15>=${(BOOM - .12).toFixed(2)}?0.:sat(v*5.); }
            else a=a0.x>.5?atan(p0.z,p0.x):a00;
            float q=max(.04,from*(1.-pow(v,1.9))); a+=2.6*log(q/from); p=vec3(cos(a)*q,u<1.?p0.y*q/from:a4.z*.25*q/from,sin(a)*q);
            glow*=ease(sat((q-.3)/.55)); white=sat(1.-q/2.)*.7;
          }
        } else {
          float o=1.-exp(-b*2.6); glow=1.;
          if(a2.w<.5){ float q=.2+10.*(1.-exp(-b*1.5))*(1.-a4.y*a4.y*.12); p=vec3(cos(a4.x)*q,a4.z*.12,sin(a4.x)*q); glow=1.-ease(sat(b-.5)); white=.7-b*1.5; }
          else if(a2.w<1.5){ float q=8.*o*(.15+a4.y*.85), n=.05+q*.06; p=vec3(cos(a4.x)*n,(a5.w>.5?1.:-1.)*q,sin(a4.x)*n); glow=1.-ease(sat(b-.4)); white=.6-b; }
          else if(a2.w<2.5){     // éclairs : une ligne brisée redessinée 9 fois par seconde
            float n=a4.y*9., m=floor(n); p=BOLT[int(a4.w+.5)]*a4.y*3.9*sat(b*3.)+mix(node(m),node(m+1.),n-m)*1.1*min(1.,a4.y*4.)+a5.xyz*.035; glow=1.-ease(sat((b-1.1)/.5)); white=.6;
          } else { float q=(.7+a4.y*a4.y*8.)*o; p=a3.xyz*q*vec3(1.,.8,1.); white=sat(.7-b*1.6); glow=.75+.25*sat(1.-b*.6); }
          // retour : les débris reprennent la rotation et retrouvent leur place
          float e=ease(sat((b-${BACK.toFixed(2)}-late*.7)/1.9)), a=(1.-e)*2.6, c=cos(a), s=sin(a), g=1.+(1.-e)*.5;
          p=mix(p,vec3((p0.x*c-p0.z*s)*g,p0.y,(p0.x*s+p0.z*c)*g),e); glow=mix(glow,shine,e); white*=1.-e;
        }
        oP=p; oC=mix(a2.rgb,vec3(1.),sat(white))*glow;
      }`
    };
    vortex.rest = 0; vortex.kick = 0; vortex.load = 0; vortex.hush = 0; vortex.blast = -1;
    vortex.anim = function (time) {
      const t = time % CYCLE, b = t - BOOM, beat = Math.floor(t * 9);
      this.kick = b > 0 ? Math.exp(-b * 3.5) * 2.2 : 0; this.load = b > 0 ? 0 : Math.pow(clamp((t - CALM) / CHARGE), 2); this.blast = b; this.hush = b > 0 ? 0 : ease(clamp((t - CALM - CHARGE) / HUSH));
      return { uT: t, uTime: time, uB: b, uBeat: beat };
    };
  })();

  // Baseplate : grille et tenons
  const baseplate = shape(() => {
    const line = rnd() < .5, g = 1.1;
    let x = (rnd() - .5) * 24, z = (rnd() - .5) * 16 - 2;
    if (line) { if (rnd() < .5) x = Math.round(x / g) * g; else z = Math.round(z / g) * g; }
    else { const a = rnd() * 6.283; x = (Math.floor(x / g) + .5) * g + Math.cos(a) * .3; z = (Math.floor(z / g) + .5) * g + Math.sin(a) * .3; }
    return [[x, -2.7 + (line ? 0 : .12), z], line ? tint(C.iris, .75) : tint(C.teal, .6)];
  });

  // Dessin 2D converti en volume
  const raster = (draw, depth) => {
    const W = 360, H = 270, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d', { willReadFrequently: true });
    x.lineCap = x.lineJoin = 'round'; draw(x);
    const d = x.getImageData(0, 0, W, H).data, fill = [], edge = [];
    const key = (i, j) => { const o = (j * W + i) * 4; return d[o + 3] < 128 ? 0 : 1 + (d[o] >> 5) * 64 + (d[o + 1] >> 5) * 8 + (d[o + 2] >> 5); };
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const k = key(i, j); if (!k) continue;
      const o = (j * W + i) * 4, e = [i, j, [d[o] / 255, d[o + 1] / 255, d[o + 2] / 255]];
      fill.push(e);
      if (key(i - 1, j) !== k || key(i + 1, j) !== k || key(i, j - 1) !== k || key(i, j + 1) !== k) edge.push(e);
    }
    return shape(() => {
      const onEdge = rnd() < .62, src = onEdge ? edge : fill, e = src[rnd() * src.length | 0];
      const z = onEdge && rnd() < .45 ? (rnd() - .5) * depth : sgn() * depth / 2;
      return [[(e[0] + rnd() - W / 2) / 45, -(e[1] + rnd() - H / 2) / 45, z], tint(e[2], .82)];
    });
  };
  const V = '#2f6bff', A = '#a9ccff', T = '#35b6ff', B = '#2756f0', P = '#6aa6ff';
  const path = (x, pts) => { x.beginPath(); pts.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](...p)); };
  const stroke = (x, c, w, pts) => { x.strokeStyle = c; x.lineWidth = w; path(x, pts); x.stroke(); };
  const rr = (x, c, ...r) => { x.fillStyle = c; x.beginPath(); x.roundRect(...r); x.fill(); };
  const dot = (x, c, a, b, r) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };

  const logo = raster(x => {
    stroke(x, V, 30, [[100, 65], [35, 135], [100, 205]]);
    stroke(x, A, 30, [[208, 45], [152, 225]]);
    stroke(x, T, 30, [[260, 65], [325, 135], [260, 205]]);
  }, 1.1);
  // GFX : un logiciel de graphisme où une miniature de jeu se compose, puis s'ouvre calque par calque
  // Un titre par tour : change ou ajoute des mots ici
  const TITLES = ['UPDATE', 'NEW', 'x2 LUCK'];
  // Début de chaque étape, en secondes : plume, sélection, pinceau du perso, pinceau du fond, texte tapé, agrandi, validé, calques ouverts, refermés, reflet, effacement, fin
  const G = { pen: .4, ants: 2.3, paint: 2.9, back: 4.7, type: 6.1, scale: 7, done: 7.9, open: 8.5, shut: 11.6, shine: 12.7, wipe: 14.6, end: 15.5 };
  const thumb = (() => {
    const W = 6.5, H = 3.66, clamp = x => x < 0 ? 0 : x > 1 ? 1 : x, ease = x => x * x * (3 - 2 * x), span = (t, a, b) => clamp((t - a) / (b - a)), pick = l => l[rnd() * l.length | 0], lerp = (a, b, t) => a + (b - a) * t;
    const cells = q => { const m = new Set(); return { add: (x, y, w = 1) => { for (let a = -w; a <= w; a++) for (let b = -w; b <= w; b++) m.add((Math.round(x / q) + a) + ',' + (Math.round(y / q) + b)); }, has: (x, y) => m.has(Math.round(x / q) + ',' + Math.round(y / q)), all: m }; };
    const sheet = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true }); x.lineCap = x.lineJoin = 'round'; draw(x); const d = x.getImageData(0, 0, w, h).data; return (i, j) => d[(j * w + i) * 4 + 3] > 127; };
    // titres
    const titles = TITLES.map(word => {
      const on = sheet(540, 130, x => { x.font = 'italic 900 118px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, 270, 68, 510); });
      const ink = [], rim = [], mask = cells(.09); let hw = 0;
      for (let j = 2; j < 128; j++) for (let i = 2; i < 538; i++) if (on(i, j)) { const p = [(i - 270) / 92, -(j - 65) / 92]; ink.push(p); mask.add(p[0], p[1] - 1.2); hw = Math.max(hw, Math.abs(p[0])); if (!on(i - 2, j) || !on(i + 2, j) || !on(i, j - 2) || !on(i, j + 2)) rim.push(p); }
      return { ink, rim, mask, hw: hw + .1, hh: .56 };
    });
    // personnage et son contour, remis dans l'ordre où la plume le trace
    const body = [], shade = cells(.09), fine = cells(.07);
    for (let i = 0; i < F.D.np; i++) {
      const q = [0, 1, 2].map(k => F.points[i * 3 + k] / F.D.unit), X = q[0] * 1.25 + .1, Y = q[1] * 1.25 - .95; if (Y < -H / 2 + .05) continue;
      body.push([[X, Y, q[2] * 1.25 + .1], [0, 1, 2].map(k => F.colors[i * 4 + k] / 255)]); shade.add(X, Y); fine.add(X, Y);
    }
    const left = [...fine.all].map(k => k.split(',').map(Number)).filter(([a, b]) => b * .07 > -H / 2 + .1 && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, y]) => !fine.all.has((a + x) + ',' + (b + y)))).map(([a, b]) => [a * .07, b * .07]);
    const line = []; let at = left.reduce((m, p) => p[0] + p[1] < m[0] + m[1] ? p : m, left[0]);
    while (left.length) {
      let n = 0, best = 1e9; left.forEach((p, i) => { const d = Math.hypot(p[0] - at[0], p[1] - at[1]); if (d < best) { best = d; n = i; } });
      const p = left.splice(n, 1)[0]; if (best < .3 || left.length > 24) { line.push(p); at = p; }
    }
    // interface : fenêtre, barre d'outils, panneau des calques. Une unité = 100 pixels
    const UW = 710, UH = 460, TOOLS = ['move', 'select', 'pen', 'brush', 'type'], ty = i => 78 + i * 62, ry = i => 76 + i * 74, ink = { win: [], tool: [], row: [], panel: [] };
    const collect = (key, id, draw) => { const on = sheet(UW, UH, x => { x.lineWidth = 3; draw(x); }), pts = []; for (let j = 0; j < UH; j++) for (let i = 0; i < UW; i++) if (on(i, j)) pts.push([(i - UW / 2) / 100, (UH / 2 - j) / 100]); ink[key].push({ id, pts }); };
    const lines = (x, ...l) => l.forEach(p => { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...q)); x.stroke(); });
    collect('win', 0, x => { x.strokeRect(3, 3, UW - 6, UH - 6); lines(x, [[3, 38], [UW - 3, 38]], [[56, 38], [56, UH - 3]], [[556, 38], [556, UH - 3]]); x.lineWidth = 7; let a = 20; for (const w of [30, 44, 34, 52, 38]) { lines(x, [[a, 21], [a + w, 21]]); a += w + 24; } });
    TOOLS.forEach((n, i) => collect('tool', i, x => {
      const c = 30, y = ty(i); x.translate(c, y);
      if (n === 'move') { lines(x, [[-13, 0], [13, 0]], [[0, -13], [0, 13]], [[-5, -8], [0, -14], [5, -8]], [[-5, 8], [0, 14], [5, 8]], [[-8, -5], [-14, 0], [-8, 5]], [[8, -5], [14, 0], [8, 5]]); }
      if (n === 'select') { x.setLineDash([7, 7]); x.strokeRect(-13, -11, 26, 22); }
      if (n === 'pen') { lines(x, [[-12, 13], [-7, -4], [5, -13], [13, -5], [4, 7], [-12, 13], [0, 0]]); }
      if (n === 'brush') { x.lineWidth = 5; lines(x, [[13, -13], [-1, 2]]); x.beginPath(); x.ellipse(-7, 8, 7, 5, -.7, 0, 7); x.fill(); }
      if (n === 'type') { x.lineWidth = 5; lines(x, [[-11, -12], [11, -12]], [[0, -12], [0, 13]]); }
    }));
    ['title', 'body', 'back'].forEach((n, i) => collect('row', i, x => {
      const y = ry(i); x.strokeRect(566, y - 24, 132, 54); x.beginPath(); x.ellipse(580, y + 3, 7, 5, 0, 0, 7); x.stroke(); x.strokeRect(596, y - 14, 38, 34);
      x.lineWidth = 6; if (n === 'title') lines(x, [[606, y - 5], [624, y - 5]], [[615, y - 5], [615, y + 12]]); if (n === 'body') { x.beginPath(); x.arc(615, y + 3, 8, 0, 7); x.fill(); } if (n === 'back') { x.lineWidth = 3; for (let a = 0; a < 6; a++) lines(x, [[615, y + 3], [615 + Math.cos(a * 1.047) * 13, y + 3 + Math.sin(a * 1.047) * 13]]); }
      x.lineWidth = 6; lines(x, [[646, y - 3], [686, y - 3]], [[646, y + 11], [[672, 680, 666][i], y + 11]]);
    }));
    collect('panel', 0, x => { x.lineWidth = 6; for (let i = 0; i < 3; i++) { const y = 330 + i * 38; x.lineWidth = 3; lines(x, [[570, y], [694, y]]); x.beginPath(); x.arc([660, 610, 640][i], y, 7, 0, 7); x.fill(); } });

    // coups de pinceau en zigzag : ordre de peinture d'un point, et place du pinceau
    const zig = (x0, x1, y0, y1, n) => ({ ord: (x, y) => { const q = clamp((y1 - y) / (y1 - y0)) * n, k = Math.min(n - 1, q | 0), g = clamp((x - x0) / (x1 - x0)); return (k + (k % 2 ? 1 - g : g)) / n; }, at: p => { const q = Math.min(n - .001, p * n), k = q | 0, g = q - k; return [lerp(x0, x1, k % 2 ? 1 - g : g), y1 - (k + .5 + (g > .85 ? (g - .85) / .3 : g < .15 ? (g - .15) / .3 : 0)) * (y1 - y0) / n]; } });
    const zBody = zig(-1.5, 1.7, -1.8, 2.75, 6), zBack = zig(-W / 2, W / 2, -H / 2, H / 2, 4);
    const info = [], CH = W / 16, near = (a, b) => [(rnd() - .5) * a, (rnd() - .5) * b];
    const arrow = () => { const P = [[0, 0], [0, -.46], [.11, -.36], [.18, -.53], [.26, -.49], [.19, -.33], [.33, -.33]], k = rnd() * 7 | 0, a = P[k], b = P[(k + 1) % 7], q = rnd(); return [lerp(a[0], b[0], q), lerp(a[1], b[1], q)]; };
    const s = shape(i => {
      const r = rnd(); let o;
      if (r < .25) { const q = rnd(), key = q < .36 ? 'win' : q < .56 ? 'tool' : q < .92 ? 'row' : 'panel', g = pick(ink[key]), p = pick(g.pts); o = { kind: 'ui', key, id: g.id, at: [p[0], p[1], 0], c: key === 'win' ? C.blue : key === 'tool' ? C.magenta : key === 'row' ? C.magenta : C.iris }; }
      else if (r < .28) { const a = rnd() * 6.283; o = { kind: 'cursor', at: [0, 0, .5], c: C.white, arrow: arrow(), ring: [Math.cos(a), Math.sin(a)], bar: [0, rnd() - .5] }; }
      else if (r < .39) { const k = rnd() < .2 ? (rnd() * 18 | 0) / 18 * (line.length - 1) | 0 : -1, n = k < 0 ? rnd() * line.length | 0 : k, p = line[n], e = near(k < 0 ? .03 : .13, k < 0 ? .03 : .13); o = { kind: 'line', dot: k >= 0, at: [p[0] + e[0], p[1] + e[1], .32], c: k < 0 ? C.white : C.amber, turn: n / line.length, sheet: 1 }; }
      else if (r < .64) { const [at, c] = pick(body); o = { kind: 'body', at, c, sheet: 1, ord: zBody.ord(at[0], at[1]), under: titles.map(t => t.mask.has(at[0], at[1])) }; }
      else if (r < .79) { const u = rnd(), v = rnd(); o = { kind: 'title', at: [0, 0, .45], spots: titles.map(t => { const l = u < .82 ? t.rim : t.ink; return l[v * l.length | 0]; }), c: u < .82 ? C.white : C.iris, sheet: 2 }; }
      else if (r < .82) { const h = rnd() < .55, q = rnd() * 4; let X, Y; if (h) { do { X = (rnd() * 3 | 0) - 1; Y = (rnd() * 3 | 0) - 1; } while (!X && !Y); } else [X, Y] = q < 2 ? [q < 1 ? -1 : 1, rnd() * 2 - 1] : [rnd() * 2 - 1, q < 3 ? -1 : 1]; o = { kind: 'box', at: [X, Y, .5], e: h ? near(.13, .13) : near(.02, .02), c: C.teal, sheet: 2 }; }
      else if (r < .89) {        // un cadre par calque
        const q = rnd() * (W + H) * 2, e = (rnd() - .5) * .03, n = rnd() * 3 | 0, [X, Y] = q < W * 2 ? [q % W - W / 2, (q < W ? 1 : -1) * H / 2 + e] : [(q - W * 2 < H ? 1 : -1) * W / 2 + e, (q - W * 2) % H - H / 2];
        o = { kind: 'frame', at: [X, Y, 0], c: n === 1 ? C.teal : C.iris, sheet: n };
      } else {                    // damier de la toile vide, qui devient les rayons du fond
        let X = W / 2, Y = H / 2, ray = 0;
        for (let n = 0; n < 60; n++) { const a = (rnd() * 18 | 0) * .349 + (rnd() - .5) * .13, q = .3 + rnd() * 3.6; X = Math.cos(a) * q; Y = Math.sin(a) * q + .3; ray = q; if (Math.abs(X) < W / 2 - .08 && Math.abs(Y) < H / 2 - .08) break; }
        let a, b; do { a = rnd() * 16 | 0; b = rnd() * 9 | 0; } while ((a + b) % 2);
        const tile = [(a + rnd() - 8) * CH, (b + rnd() - 4.5) * H / 9, -.1];
        o = { kind: 'ray', at: [X, Y, -.3], c: rnd() < .65 ? C.iris : C.teal, sheet: 0, ray, tile, ord: zBack.ord(X, Y), hid: shade.has(X, Y), under: titles.map(t => t.mask.has(X, Y)) };
      }
      info[i] = o; return [o.tile || o.at, o.c];
    });
    const f = v => v.toFixed(2), KIND = ['win', 'tool', 'row', 'panel', 'cursor', 'line', 'body', 'title', 'box', 'ray', 'frame'];
    s.gpu = {
      // a0 : sorte, numéro, calque, repère ; a1 : place, ordre ; a2 : couleur, rayon ; a3 : case du damier, ou curseur ; aS : place dans le titre en cours, caché par lui
      n: 4, data: pack(4, i => { const o = info[i]; return [KIND.indexOf(o.key || o.kind), o.id, o.sheet ?? 1, o.dot || o.hid || o.kind === 'title' && o.c === C.iris, ...o.at, o.ord ?? o.turn ?? (o.bar ? o.bar[1] : 0), ...o.c, o.ray, ...(o.tile ? [...o.tile, 0] : o.arrow ? [...o.arrow, ...o.ring] : o.e ? [...o.e, 0, 0] : [0, 0, 0, 0])]; }),
      sets: titles.map((_, T) => { const d = new Float32Array(M * 3); info.forEach((o, i) => d.set(o.spots ? [...o.spots[T], 0] : [0, 0, +!!o.under?.[T]], i * 3)); return d; }),
      glsl: `in vec3 aS; uniform float uOut,uOpen,uDrawn,uPB,uPR,uTyped,uK,uTy,uSel,uCover,uGlint,uTool,uRow,uBrush,uCaret; uniform vec3 uCur,uQ; uniform vec4 uTurn; uniform vec2 uBox;
      void main(){
        float kind=a0.x, id=a0.y, glow=1., white=0., ord=a1.w; vec3 p=a1.xyz; bool mark=a0.w>.5;
        if(kind<3.5){
          glow=kind<.5?.75:.55;
          if(kind==1.&&id==uTool){ glow=1.1; white=.85; }
          if(kind==2.){ float born=id<.5?${f(G.type)}:id<1.5?${f(G.pen)}:${f(G.back)}, e=ease(span(born-.1,born+.35))*(1.-uOut); glow=e*.6; p.x+=(1.-e)*.5; if(id==uRow){ glow=e*1.1; white=.75; } }
          glow*=1.-uOpen; p.z-=uOpen*1.5;
        } else {
          if(kind<4.5){ vec2 q=uBrush>0.?a3.zw*uBrush:uCaret>.5?vec2(0.,ord*.62):a3.xy*1.25; p.xy=uCur.xy+q; glow=uCur.z; white=1.; }
          else if(kind<5.5){
            // la plume pose ses points d'ancrage, puis la sélection court autour, puis il reste un liseré
            glow=uDrawn<=ord?0.:mark?1.-span(${f(G.ants)},${f(G.ants + .3)}):uT>${f(G.ants)}&&uT<${f(G.back - .2)}?(sin((p.x+p.y)*17.-uT*9.)>0.?1.:.05):uT<${f(G.ants)}?.8:.65; glow*=1.-uOut;
          } else if(kind<6.5){ float d=uPB-ord; glow=d>0.||uPB>=1.?1.:0.; white=uPB<1.?sat(1.-d*14.)*.8:0.; glow*=(1.-uCover*aS.z)*(1.-uOut); }
          else if(kind<7.5){ p.xy=aS.xy*uK+vec2(0.,uTy); glow=uTyped*1.04-.02>(aS.x+uBox.x)/(2.*uBox.x)?(mark?.7:1.)*(1.-uOut):0.; }
          else if(kind<8.5){ p.xy=p.xy*uBox*uK+vec2(0.,uTy)+a3.xy; glow=uSel; white=.35; }
          else if(kind<9.5){
            float e=uPR>=1.?1.-uOut:ease(sat((uPR-ord)*9.)), g=.7+.3*sin(uT*1.6-a2.w*2.);
            p=mix(a3.xyz,p,e); glow=mix(.32,g,e); white=e>0.&&e<1.?.5*(1.-e):0.; if(mark) glow*=1.-e*(1.-uOpen); glow*=1.-uCover*aS.z;
          } else glow=a0.z==1.?.8:.85;
          float g=abs(a1.x+p.y*.45-uGlint); if(kind>4.5&&g<.4) white=max(white,(1.-g/.4)*.85);
          p.z+=(a0.z-1.)*2.9*uOpen; p*=uQ.x; p.xy+=uQ.yz;
        }
        float X=p.x*uTurn.x+p.z*uTurn.y, Z=p.z*uTurn.x-p.x*uTurn.y;
        oP=vec3(X,p.y*uTurn.z-Z*uTurn.w,p.y*uTurn.w+Z*uTurn.z); oC=mix(a2.rgb,vec3(1.),white)*glow;
      }`
    };
    s.rest = G.shine + 1.2; s.jit = .25; s.px = .8;
    s.anim = function (time) {
      const t = time % G.end, T = (time / G.end | 0) % TITLES.length, box = titles[T], out = ease(span(t, G.wipe, G.wipe + .7));
      const opened = ease(span(t, G.open, G.open + 1.1)) * (1 - ease(span(t, G.shut, G.shut + .8)));
      const drawn = ease(span(t, G.pen, G.ants - .1)), pB = span(t, G.paint, G.back - .25), pR = span(t, G.back, G.type - .2), typed = span(t, G.type, G.scale - .15), big = ease(span(t, G.scale + .15, G.done - .1));
      const k = lerp(.52, 1, big), tyy = lerp(-.95, -1.2, big), sel = t > G.scale && t < G.done + .1, cover = big * (1 - opened) * (1 - out), glint = t > G.shine ? -5.5 + (t - G.shine) * 8 : 99;
      const tool = t < G.ants ? 2 : t < G.paint ? 1 : t < G.type ? 3 : t < G.scale ? 4 : 0, row = t < G.back - .1 ? 1 : t < G.type - .1 ? 2 : 0;
      // curseur : ce qu'il montre et où il va, avec un trajet doux entre deux tâches
      const home = [2.2, -1.1], stops = [[G.pen, line[0]], [G.ants, line[line.length - 1]], [G.paint, zBody.at(0)], [G.back - .25, zBody.at(1)], [G.back, zBack.at(0)], [G.type - .2, zBack.at(1)], [G.type, [-box.hw * .52, -.95]], [G.scale - .15, [box.hw * .52, -.95]], [G.scale + .15, [box.hw * .52, -.95 + box.hh * .52]], [G.done - .1, [box.hw, -1.2 + box.hh]], [G.open, home]];
      let cur = home; for (let n = 0; n < stops.length; n++) if (t >= stops[n][0]) { const a = stops[n], b = stops[n + 1]; const e = b ? ease(span(t, a[0], b[0])) : 0; cur = b ? [lerp(a[1][0], b[1][0], e), lerp(a[1][1], b[1][1], e)] : a[1]; } else { if (!n) { const e = ease(span(t, 0, G.pen)); cur = [lerp(home[0], stops[0][1][0], e), lerp(home[1], stops[0][1][1], e)]; } break; }
      if (drawn > 0 && drawn < 1) cur = line[Math.min(line.length - 1, drawn * line.length | 0)]; if (pB > 0 && pB < 1) cur = zBody.at(pB); if (pR > 0 && pR < 1) cur = zBack.at(pR); if (typed > 0 && typed < 1) cur = [lerp(-box.hw, box.hw, typed) * .52, -.95];
      const brush = t > G.paint - .2 && t < G.back - .1 ? .38 : t >= G.back - .1 && t < G.type - .15 ? .55 : 0, caret = t >= G.type - .15 && t < G.scale;
      const Q = lerp(.73, .8, opened), ox = lerp(-.49, -.3, opened), oy = lerp(-.27, -.1, opened);
      const ay = opened * (.27 + Math.sin((t - G.open) * 1.2) * .1), ax = opened * .16, cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      return { uT: t, uOut: out, uOpen: opened, uDrawn: drawn, uPB: pB, uPR: pR, uTyped: typed, uK: k, uTy: tyy, uSel: sel, uCover: cover, uGlint: glint, uTool: t < G.done ? tool : -1, uRow: t < G.done ? row : -1,
        uCur: [cur[0], cur[1], (caret && t % .5 > .32 && typed >= 1 ? 0 : 1 - opened) * (1 - out)], uBrush: brush, uCaret: caret, uQ: [Q, ox, oy], uTurn: [cy, sy, cx, sx], uBox: [box.hw, box.hh], set: T };
    };
    return s;
  })();
  // UI : une boutique de jeu. Maquette, puis style, puis on s'en sert : survol, achat, et passage au format téléphone
  // Début de chaque étape, en secondes
  const U = { wire: .2, style: 2.2, hover: 3.8, buy: 6.3, pay: 6.6, xp: 7.4, grab: 9, phone: 10.6, back: 12.6, wide: 14, out: 14.8, end: 15.7 };
  const SHOP = { title: 'SHOP', before: '120', after: '70', prices: ['50', '80', '95'] };
  const ui = (() => {
    const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x, ease = x => x * x * (3 - 2 * x), span = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, t) => a + (b - a) * t;
    // un dessin en points, à l'échelle de sa hauteur
    const glyph = draw => {
      const cv = document.createElement('canvas'), w = 420, h = 120; cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true });
      x.translate(w / 2, h / 2); x.lineWidth = 9; x.lineCap = x.lineJoin = 'round'; draw(x);
      const d = x.getImageData(0, 0, w, h).data, pts = []; for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 127) pts.push([(i - w / 2) / 100, (h / 2 - j) / 100]); return pts;
    };
    const text = word => glyph(x => { x.font = '800 118px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, 0, 6, 410); });
    const lines = (x, ...l) => l.forEach(p => { x.beginPath(); p.forEach((q, i) => x[i ? 'lineTo' : 'moveTo'](...q)); x.stroke(); });
    const sword = glyph(x => { x.lineWidth = 6; lines(x, [[-20, 12], [30, -46], [46, -50], [42, -34], [-10, 22], [-20, 12]], [[-34, 4], [-2, 36]], [[-22, 24], [-42, 46]], [[-10, 12], [34, -38]]); });
    const gem = glyph(x => { x.lineWidth = 6; lines(x, [[-28, -38], [28, -38], [50, -10], [0, 48], [-50, -10], [-28, -38]], [[-50, -10], [50, -10]], [[-28, -38], [-16, -10], [0, 48], [16, -10], [28, -38]], [[-16, -10], [0, -38], [16, -10]]); });
    const potion = glyph(x => { x.lineWidth = 6; x.beginPath(); x.arc(0, 16, 32, -1.2, 4.34); x.stroke(); lines(x, [[-12, -14], [-12, -40]], [[12, -14], [12, -40]], [[-18, -46], [18, -46]]); x.beginPath(); x.arc(0, 16, 22, .15, 2.99); x.fill(); });
    const coin = glyph(x => { x.beginPath(); x.arc(0, 0, 40, 0, 7); x.stroke(); lines(x, [[0, -16], [0, 16]]); });
    const cross = glyph(x => lines(x, [[-26, -26], [26, 26]], [[26, -26], [-26, 26]])), tick = glyph(x => { x.lineWidth = 15; lines(x, [[-34, 2], [-10, 28], [38, -28]]); });

    // Pièces de l'interface. pc et ph : [x, y, largeur, hauteur] en grand écran et en téléphone ; n : part des triangles
    const parts = [], add = (kind, n, pc, ph, c, o = {}) => parts.push({ kind, n, pc, ph, c, card: -1, r: .1, g: 1, ...o });
    add('frame', 15, [0, 0, 6, 4], [0, 0, 2.4, 4.7], C.iris, { r: .08, win: 1 });
    add('fill', 2, [0, 1.98, .5, .03], [0, 2.14, .6, .09], C.iris, { mob: 1 }); add('fill', 2, [0, -1.98, .5, .03], [0, -2.2, .8, .04], C.iris, { mob: 1 });
    add('glyph', 6, [-2.15, 1.47, 0, .42], [-.66, 1.84, 0, .23], C.white, { pts: text(SHOP.title), bar: 3 });
    add('frame', 3, [1.4, 1.47, 1.4, .54], [.3, 1.84, .84, .33], C.teal, { r: .5 });
    add('glyph', 1.6, [1, 1.47, 0, .42], [.06, 1.84, 0, .25], C.amber, { pts: coin });
    add('glyph', 3, [1.6, 1.47, 0, .4], [.42, 1.84, 0, .24], C.white, { pts: text(SHOP.before), alt: text(SHOP.after), bar: 1.7, count: 1 });
    add('frame', 2, [2.55, 1.47, .54, .54], [.94, 1.84, .33, .33], C.magenta, { r: .3 }); add('glyph', 1, [2.55, 1.47, 0, .46], [.94, 1.84, 0, .28], C.white, { pts: cross });
    add('fill', 2.5, [0, 1.08, 5.4, .012], [0, 1.58, 2.05, .01], C.blue, { g: .7 });
    [sword, gem, potion].forEach((pts, i) => {
      const X = (i - 1) * 1.87, Y = [.98, -.06, -1.1][i], tone = [C.iris, C.teal, C.magenta][i], o = { card: i };
      add('frame', 7, [X, -.15, 1.62, 2.1], [0, Y, 2.05, .93], tone, { ...o, r: .13 });
      add('glyph', 7, [X, .3, 0, 1], [-.58, Y, 0, .68], i ? C.amber : C.white, { ...o, pts, box: 1 });
      add('frame', 3, [X, -.84, 1.34, .5], [.4, Y, 1.05, .48], tone, { ...o, r: .3, btn: 1 }); add('fill', 4, [X, -.84, 1.27, .43], [.4, Y, .98, .41], C.blue, { ...o, btn: 1, g: .38 });
      add('glyph', 3.2, [X, -.84, 0, .4], [.4, Y, 0, .38], C.white, { ...o, pts: text(SHOP.prices[i]), alt: i ? null : tick, bar: 1.3, btn: 1 });
    });
    add('frame', 6, [0, -1.6, 5.4, .3], [0, -1.86, 2.05, .22], C.iris, { r: .5 }); add('fill', 8, [0, -1.6, 5.3, .2], [0, -1.86, 1.97, .13], C.teal, { xp: 1 });
    add('cursor', 3, [0, 0, 0, 0], [0, 0, 0, 0], C.white); add('coin', 5, [0, 0, 0, 0], [0, 0, 0, 0], C.amber); add('ring', 1.5, [0, 0, 0, 0], [0, 0, 0, 0], C.white);
    const total = parts.reduce((n, p) => n + p.n, 0), cards = parts.filter(p => p.card >= 0 && p.r === .13), btn = parts.find(p => p.btn), purse = parts.find(p => p.count), pick = l => l[rnd() * l.length | 0];
    const arrow = [[0, 0], [0, -.46], [.11, -.36], [.18, -.53], [.26, -.49], [.19, -.33], [.33, -.33]], info = [];
    const s = shape(i => {
      let q = rnd() * total, k = 0; while ((q -= parts[k].n) > 0 && k < parts.length - 1) k++;
      const p = parts[k], o = info[i] = { p, e: (rnd() - .5) * .025, f: (rnd() - .5) * .025 };
      if (p.kind === 'frame') {
        const w = p.pc[2], h = p.pc[3], a = rnd() * 6.283, d = rnd() * (w + h) * 2, u = rnd() * 2 - 1, r = p.r * Math.min(w, h);
        o.b = rnd() < 6.283 * r / (2 * (w + h)) ? [Math.sign(Math.cos(a)), Math.sign(Math.sin(a)), Math.cos(a), Math.sin(a)] : d < w * 2 ? [u, d < w ? 1 : -1, 0, d < w ? 1 : -1] : [d < w * 2 + h ? 1 : -1, u, d < w * 2 + h ? 1 : -1, 0];
      } else if (p.kind === 'fill') o.b = [rnd() - .5, rnd() - .5];
      else if (p.kind === 'glyph') {
        o.b = pick(p.pts); if (p.alt) o.alt = pick(p.alt);
        // en maquette : une boîte barrée pour une image, un trait plein pour un texte
        const u = rnd() * 2 - 1, d = rnd() * 6 | 0; o.w = p.bar ? [u * p.bar / 2, (rnd() - .5) * .4] : [[u, 1], [u, -1], [1, u], [-1, u], [u, u], [u, -u]][d].map(v => v * .5);
      } else if (p.kind === 'cursor') { const n = rnd() * 7 | 0, a = arrow[n], b = arrow[(n + 1) % 7], u = rnd(); o.b = [lerp(a[0], b[0], u) * 1.1, lerp(a[1], b[1], u) * 1.1]; }
      else { const a = rnd() * 6.283; o.b = [Math.cos(a), Math.sin(a)]; o.n = rnd() * 7 | 0; o.k = rnd() < .7 ? 1 : rnd() * .6; }
      return [[p.pc[0], p.pc[1], 0], p.c];
    });
    const f = v => v.toFixed(2);
    s.gpu = {
      // a0 : sorte, pièce, carte, repères ; a1 : place dans la pièce (et après l'achat) ; a2 : place en maquette, écart ; a3 : couleur, éclat ; a4 : x et largeur de départ, arrondi
      n: 5, data: pack(5, i => { const o = info[i], p = o.p, alt = o.alt || o.b; return [['frame', 'fill', 'glyph', 'cursor', 'coin', 'ring'].indexOf(p.kind), parts.indexOf(p), p.card, (p.win ? 1 : 0) + (p.mob ? 2 : 0) + (p.xp ? 4 : 0) + (p.btn ? 8 : 0) + (p.count ? 16 : 0) + (p.alt ? 32 : 0),
        ...(p.kind === 'frame' ? o.b : p.kind === 'coin' ? [...o.b, o.n, o.k] : [o.b[0], o.b[1], alt[0], alt[1]]), ...(o.w || [0, 0]), o.e, o.f, ...p.c, p.g, p.pc[0], p.pc[2], p.r, 0]; }),
      glsl: `uniform vec4 uAt[${parts.length}],uCard[3]; uniform float uIn[${parts.length}],uSeen,uSweep,uGone,uXp,uPaid,uSpent,uPress,uM,uQ; uniform vec3 uOver; uniform vec2 uCur;
      void main(){
        int part=int(a0.y+.5), flags=int(a0.w+.5); vec4 at=uAt[part]; float w=at.z, h=at.w, kind=a0.x, glow=a3.w, white=0., st=1.; vec2 b=a1.xy; vec3 p=vec3(0.);
        if(kind==3.){ p=vec3(uCur+b,.5); glow=uSeen; white=1.; }
        else if(kind==4.){
          // les pièces partent du compteur et vont au bouton
          float u=ease(span(${f(U.pay)}+a1.z*.07,${f(U.pay + .55)}+a1.z*.07)), j=sin(u*3.14159); p=vec3(mix(uAt[${parts.indexOf(purse)}].xy,uAt[${parts.indexOf(btn)}].xy,u)+b*.13*a1.w+vec2(0.,j*.5),.4+j*.6); glow=u>0.&&u<1.?1.:0.;
        } else if(kind==5.){ float u=span(${f(U.buy + .15)},${f(U.buy + .85)}), q=1.-(1.-u)*(1.-u); p=vec3(uCur+b*q*.8,.4); glow=u>0.&&u<1.?1.-u:0.; }
        else {
          // à la fin, la boutique redevient une maquette et la boucle repart de là
          bool win=(flags&1)!=0, mob=(flags&2)!=0, bar=(flags&4)!=0, push=(flags&8)!=0, main_=a0.z==0.;
          float left=1.-ease(sat(uGone*1.6-(a4.x+3.)/6.*.6)), shown=win?1.:uIn[part]*left;
          st=left*ease(sat((uSweep*1.3-(a4.x+(kind==2.?0.:b.x*a4.y/2.)+3.)/6.)/.3));
          if(kind==0.){ float r=a4.z*min(w,h)*mix(.15,1.,st); p.xy=b*(vec2(w,h)/2.-r)+a1.zw*r; }
          else if(kind==1.){ p.x=bar?((b.x+.5)*uXp*st-.5)*w:b.x*w; p.y=b.y*h; glow*=st; if(mob) glow*=uM; if(bar&&uT>${f(U.xp)}&&uT<${f(U.xp + 1.3)}) white=sat(1.-(uXp*w-w/2.-p.x)*2.)*.8; }
          else { float m=(flags&32)==0?0.:(flags&16)!=0?uSpent:uPaid; p.xy=mix(a2.xy,mix(b,a1.zw,m),st)*h; }
          if(push&&main_){ p.xy*=1.-uPress*.1; white=max(uPress*.7,kind==1.?0.:uPaid*.5); if(kind==1.) glow+=uPaid*.35; }
          p.xy+=at.xy+a2.zw;
          if(a0.z>=0.){ int n=int(a0.z+.5); float v=n==0?uOver.x:n==1?uOver.y:uOver.z; vec2 c=uCard[n].xy; p.xy=c+(p.xy-c)*(1.+v*.08)+vec2(0.,v*.08); p.z+=v*.45; if(kind==0.) white=max(white,v*.75); }
          if(st>0.&&st<1.){ float j=sin(st*3.14159); white=max(white,j*.9); p.z+=j*.35; }
          p.y-=(1.-shown)*.12; glow*=mix(.4,1.,shown)*mix(.6,1.,st);
        }
        oP=vec3(p.xy*uQ,p.z); oC=mix(mix(vec3(${C.blue.map(v => v.toFixed(4))}),a3.rgb,st),vec3(1.),white)*glow;
      }`
    };
    s.rest = U.grab - .3; s.jit = .15; s.px = .66;
    s.anim = function (time) {
      const t = time % U.end, mob = ease(span(t, U.grab, U.phone)) * (1 - ease(span(t, U.back, U.wide))), sweep = span(t, U.style, U.style + 1.3), gone = span(t, U.out, U.end - .1);
      const paid = ease(span(t, U.pay + .15, U.pay + .5)), spent = ease(span(t, U.pay + .5, U.xp + .1)), xp = lerp(.3, .78, ease(span(t, U.xp, U.xp + 1.1)));
      const press = Math.sin(Math.PI * span(t, U.buy, U.buy + .35)), Q = lerp(1, 1.04, mob);
      // place de chaque pièce : les cartes passent d'abord sur trois lignes, puis la fenêtre se resserre, donc rien ne se croise
      const rows = ease(clamp(mob / .62)), cols = ease(clamp((mob - .38) / .62));
      parts.forEach((p, n) => {
        p.at = p.pc.map((v, k) => lerp(v, p.ph[k], k % 2 ? rows : cols)); p.m = rows * cols;
        if (p.card >= 0) { const c = cards[p.card]; p.at[0] = lerp(c.pc[0], c.ph[0], cols) + lerp(p.pc[0] - c.pc[0], p.ph[0] - c.ph[0], rows); if (p.btn) p.at[2] = lerp(p.pc[2], p.ph[2], rows); } const born = U.wire + n / parts.length * 1.5; p.in = ease(span(t, born, born + .45));
      });
      // curseur : il survole les cartes, achète la première, puis attrape le coin de la fenêtre
      const win = parts[0].at, corner = [win[2] / 2, -win[3] / 2], stops = [[U.hover - .7, [3.4, -2.6]], [U.hover, [2.1, .2]], [U.hover + .5, [2, .1]], [U.hover + .95, [.15, .3]], [U.hover + 1.35, [.1, .2]], [U.hover + 1.8, [-1.7, .3]], [U.hover + 2.05, [-1.7, .25]], [U.buy - .1, [-1.4, -1]], [U.xp + .1, [-1.4, -1]], [U.grab - .15, [3, -2]]];
      let cur = stops[0][1]; for (let n = 0; n < stops.length; n++) if (t >= stops[n][0]) { const b = stops[n + 1], e = b ? ease(span(t, stops[n][0], b[0])) : 0; cur = b ? [lerp(stops[n][1][0], b[1][0], e), lerp(stops[n][1][1], b[1][1], e)] : corner; }
      const seen = span(t, U.hover - .7, U.hover - .3) * (1 - span(t, U.phone, U.phone + .3) + span(t, U.back - .4, U.back - .1)) * (1 - span(t, U.wide, U.wide + .4));
      const over = [[U.hover + 1.75, U.grab - .5], [U.hover + .85, U.hover + 1.65], [U.hover - .15, U.hover + .75]].map(([a, b]) => ease(span(t, a, a + .3)) * (1 - ease(span(t, b, b + .35))));
      return { uT: t, uAt: { v: parts.flatMap(p => p.at) }, uIn: new Float32Array(parts.map(p => p.in)), uCard: { v: cards.flatMap(c => [c.at[0], c.at[1], 0, 0]) }, uOver: over, uCur: cur, uSeen: clamp(seen), uSweep: sweep, uGone: gone, uXp: xp, uPaid: paid, uSpent: spent, uPress: press, uM: rows * cols, uQ: Q };
    };
    return s;
  })();

  // Luau : le logo s'écrit en lignes de code, la vitesse du personnage double chaque seconde, et passé 1000 il se désintègre
  const SCRIPT = ['local zari = script.Parent', 'local hum = zari.Humanoid', 'while hum.WalkSpeed < 1000 do', '  task.wait(1)', '  hum.WalkSpeed *= 2', 'end', 'desintegrer(zari)'];
  const SPEEDS = [16, 32, 64, 128, 256, 512, 1024];   // le compteur : 16, la vitesse de départ dans Roblox, puis le double chaque seconde
  const PACE = [30, 48, 64, 80, 95, 108, 118];   // la vitesse montrée à l'écran : un vrai doublement serait illisible
  // Début de chaque étape, en secondes ; loop : début de la boucle, dust : début de la désintégration
  const L = { write: .6, hero: 2.5, hum: 2.9, loop: 3.6, dust: 10.4, back: 12.9, end: 14.9 }, TYPE = 1.2;   // TYPE : durée d'écriture du code
  const GHOST_LEG = .6;   // opacité de la seconde jambe, 0 pour l'enlever
  const code = (() => {
    const clamp = x => x < 0 ? 0 : x > 1 ? 1 : x, ease = x => x * x * (3 - 2 * x), span = (t, a, b) => clamp((t - a) / (b - a)), lerp = (a, b, t) => a + (b - a) * t;
    const COLS = 29, CW = .216, LH = .47, X0 = -COLS * CW / 2, lineY = k => 3.27 - k * LH, FLOOR = -3.2, TALL = 3.05;
    // le texte en points, avec les couleurs d'un éditeur
    const cv = document.createElement('canvas'), px = 40, row = 90; cv.width = COLS * px; cv.height = row * SCRIPT.length;
    const g = cv.getContext('2d', { willReadFrequently: true }), ink = [], tint = [];
    g.font = '700 100px Consolas, Menlo, "Courier New", monospace'; const size = 100 * px / g.measureText('0').width; g.font = `700 ${size}px Consolas, Menlo, "Courier New", monospace`; g.textBaseline = 'middle';
    SCRIPT.forEach((l, k) => {
      const c = []; for (const m of l.matchAll(/"[^"]*"|[A-Za-z]+|[\d.]*\d|\s+|./g)) { const w = m[0], next = l[m.index + w.length], tone = /^(for|do|local|end|function|if|then|return|while)$/.test(w) ? C.magenta : /^[\d.]*\d$|^true$|^"/.test(w) ? C.teal : next === '(' ? C.teal : /^[A-Za-z]/.test(w) ? C.white : C.amber; for (let n = 0; n < w.length; n++) c.push(tone); }
      tint.push(c); [...l].forEach((ch, n) => g.fillText(ch, n * px, row * (k + .5)));
    });
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    for (let j = 0; j < cv.height; j++) for (let i = 0; i < cv.width; i++) if (d[(j * cv.width + i) * 4 + 3] > 140) { const k = j / row | 0, n = i / px | 0; ink.push([X0 + i / px * CW, lineY(k) - ((j - k * row) / row - .5) * row / px * CW, k, tint[k][n] || C.white]); }
    // le même texte en vraie image, affiché net par-dessus les triangles une fois chaque lettre posée
    const page = document.createElement('canvas'), cw = 64, ch = Math.round(cw * LH / CW); page.width = COLS * cw; page.height = ch * SCRIPT.length;
    const pg = page.getContext('2d'); pg.fillStyle = '#000'; pg.fillRect(0, 0, page.width, page.height); pg.font = `700 ${size * cw / px}px Consolas, Menlo, "Courier New", monospace`; pg.textBaseline = 'middle';
    SCRIPT.forEach((l, k) => [...l].forEach((c, n) => { const q = tint[k][n] === C.magenta ? [.42, .62, 1] : tint[k][n] === C.teal ? [.3, .85, 1] : [.93, .96, 1]; pg.fillStyle = `rgb(${q.map(v => v * 255 | 0)})`; pg.fillText(c, n * cw, ch * (k + .5)); }));
    // ordre d'écriture : la place de chaque ligne dans le texte entier
    const starts = []; let count = 0; SCRIPT.forEach(l => { starts.push(count - l.search(/\S/)); count += l.trim().length; });
    // le personnage : chaque point garde son os, l'échelle le ramène à TALL de haut
    const U = F.D.unit, np = F.D.np; let lo = 1e9, hi = -1e9; for (let i = 0; i < np; i++) { const y = F.points[i * 3 + 1] / U; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    const unit = TALL / (hi - lo), skin = i => ({ b: [0, 1, 2].map(k => F.points[i * 3 + k] / U), c: [0, 1, 2].map(k => .06 + .94 * F.colors[i * 4 + k] / 255), bone: F.colors[i * 4 + 3] });
    // ordre de la désintégration, des pieds et des mains vers les cornes (le même calcul est dans le shader FM)
    const order = b => clamp((b[1] - lo) / (hi - lo) - (b[1] < .78 ? Math.max(0, Math.abs(b[0]) - .55) * .7 : 0));
    const counter = SPEEDS.map(v => { const w = document.createElement('canvas'); w.width = 330; w.height = 110; const x = w.getContext('2d', { willReadFrequently: true }); x.font = '800 104px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(v, 165, 60); const d = x.getImageData(0, 0, 330, 110).data, l = []; for (let n = 0; n < 330 * 110; n++) if (d[n * 4 + 3] > 127) l.push([(n % 330 - 165) / 150, (55 - (n / 330 | 0)) / 150]); return l; });
    const info = [], pick = l => l[rnd() * l.length | 0], first = ink.filter(p => p[2] === 0);
    // Une foulée en poses clés, en degrés : [instant, trot, sprint]. 0 : le pied se pose, .33 : il quitte le sol, puis la jambe revient devant
    const HIP = [[0, 32, 42], [.13, 18, 20], [.33, -20, -32], [.48, -12, -20], [.67, 28, 50], [.84, 42, 78]], KNEE = [[0, 12, 18], [.13, 22, 24], [.33, 12, 14], [.48, 62, 92], [.67, 84, 120], [.84, 40, 64]], FOOT = [[0, -6, -4], [.13, -13, -10], [.33, 20, 28], [.48, 26, 34], [.67, 10, 14], [.84, -8, -6]];
    const curve = (keys, f, k) => {   // courbe lisse qui passe par les poses et boucle sans à-coup
      f -= Math.floor(f); const n = keys.length, at = i => { const q = keys[(i + n) % n]; return [q[0] + Math.floor(i / n), lerp(q[1], q[2], k)]; }; let i = n - 1; while (i > 0 && keys[i][0] > f) i--;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], h = c[0] - b[0], x = (f - b[0]) / h, m = (c[1] - a[1]) / (c[0] - a[0]) * h, w = (d[1] - b[1]) / (d[0] - b[0]) * h, x2 = x * x, x3 = x2 * x;
      return ((2 * x3 - 3 * x2 + 1) * b[1] + (x3 - 2 * x2 + x) * m + (3 * x2 - 2 * x3) * c[1] + (x3 - x2) * w) * Math.PI / 180;
    };
    // f : moment de la foulée (0 à 1), e : 0 debout, 1 en course, k : 0 trot, 1 sprint
    const stride = (f, e, k) => {
      const root = lerp(.14, .26, k) * e, chest = lerp(.16, .32, k) * e, swing = Math.cos((f - .88) * Math.PI * 2), arm = lerp(.5, 1.02, k) * e, bend = lerp(1.35, 1.6, k) * e, out = .07 * e;
      return F.rig([[root, -.12 * swing * e, 0], [chest, .3 * swing * e, 0], [-(root + chest) * .8, -.18 * swing * e, 0],
        [.12 * e - swing * arm, 0, -out], [-bend - swing * .3 * e, 0, 0], [0, 0, 0], [.12 * e + swing * arm, 0, out], [-bend + swing * .3 * e, 0, 0], [0, 0, 0],
        [-curve(HIP, f + .5, k) * e - root, 0, 0], [-curve(HIP, f, k) * e - root, 0, 0], [curve(KNEE, f, k) * e, 0, 0], [curve(FOOT, f, k) * e, 0, 0]]);
    };
    const hash = n => { const v = Math.sin(n * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v) - .5; }, GONE = 1.9, POSES = 7, YAW = 1, cyaw = Math.cos(YAW), syaw = Math.sin(YAW), TILT = .17, ctilt = Math.cos(TILT), stilt = Math.sin(TILT); let ph = .9, dist = 0, last = 0, eye = 0;
    const bones = new Float32Array(16 * F.count), LEG = { a: 0, bones: new Float32Array(16 * F.count) }, GHOSTS = [2, 4, 6].map(n => ({ n, a: 0, bones: new Float32Array(16 * F.count) }));
    // la jambe : sa longueur donne la vitesse de la route, sa semelle garde le pied au sol
    const leg = Array.from({ length: np }, (_, n) => n).filter(n => F.colors[n * 4 + 3] >= 10), soles = leg.filter(n => F.points[n * 3 + 1] / U < lo + .12).slice(0, 40);
    // position de la semelle dans une pose : point le plus bas, et avance moyenne
    const under = q => { let y = 1e9, z = 0; for (const n of soles) { const m = q[F.colors[n * 4 + 3]], [a, b, c] = [0, 1, 2].map(k => F.points[n * 3 + k] / U); y = Math.min(y, m[1] * a + m[5] * b + m[9] * c + m[13]); z += (m[2] * a + m[6] * b + m[10] * c + m[14]) / soles.length; } return [y, z]; };
    const s = shape(i => {
      const r = rnd(), o = info[i] = { w: [rnd() - .5, rnd() - .5, rnd() - .5], late: rnd() };
      if (r < .5) { const p = pick(ink); o.kind = 'text'; o.at = p; o.c = p[3]; o.line = p[2]; o.ord = (starts[p[2]] + (p[0] - X0) / CW) / count; }
      else if (r < .73) { o.kind = 'hero'; Object.assign(o, skin(rnd() * np | 0)); o.from = pick(first); o.lag = rnd() * POSES | 0; o.go = L.dust + (order(o.b) * .72 + (.25 + rnd() * .5) * .28) * GONE; }
      else if (r < .85) { o.kind = 'speed'; const u = rnd(); o.at = counter.map(l => l[u * l.length | 0]); o.c = C.white; }
      else if (r < .98) { o.kind = 'wind'; const n = rnd() * 26 | 0; o.x = hash(n * 7 + 1) * 7.2; o.y = FLOOR + .25 + (hash(n * 13 + 5) + .5) * 3; o.z = hash(n * 5 + 2) * 3.4; o.k = rnd(); o.v = 1 + (hash(n * 3) + .5) * .6; o.c = C.teal; }
      else if (r < .985) { o.kind = 'caret'; o.b = [(rnd() - .5) * .05, (rnd() - .5) * .36]; o.c = C.white; }
      else { o.kind = 'mark'; const u = rnd(), v = rnd(), q = u + v > 1; o.b = [(q ? 2 - u - v : u + v) * -.17 + .1, ((q ? 1 - u : u) - (q ? 1 - v : v)) * .13]; o.c = C.teal; }
      return [[logo.p[i * 3], logo.p[i * 3 + 1], logo.p[i * 3 + 2]], [logo.c[i * 3], logo.c[i * 3 + 1], logo.c[i * 3 + 2]]];
    });
    // le logo se vide de haut en bas : ses triangles du haut écrivent les premières lignes
    const home = new Float32Array(M * 3), tone = new Float32Array(M * 3), rank = Array.from({ length: M }, (_, i) => i), high = rank.slice().sort((a, b) => (logo.p[b * 3 + 1] - logo.p[a * 3 + 1]) || a - b);
    rank.sort((a, b) => (info[a].ord ?? info[a].late) - (info[b].ord ?? info[b].late)).forEach((i, n) => { for (let k = 0; k < 3; k++) { s.p[i * 3 + k] = home[i * 3 + k] = logo.p[high[n] * 3 + k]; s.c[i * 3 + k] = tone[i * 3 + k] = logo.c[high[n] * 3 + k]; } });
    s.page = page;
    const f = v => v.toFixed(4), ROWS = new Float32Array(POSES * F.count * 12);
    s.gpu = {
      // a0 : sorte, retard, écart ; a1 : place dans le logo, écart ; a2 : couleur du logo, ligne, pose ou traînée ; a3 : couleur, instant ; a4 : place, os ou vitesse ; a5 : lettre de départ ; aS : place dans le nombre affiché
      n: 6, data: pack(6, i => { const o = info[i], h = i * 3; return [['text', 'hero', 'speed', 'wind', 'caret', 'mark'].indexOf(o.kind), o.late, o.w[0], o.w[1], home[h], home[h + 1], home[h + 2], o.w[2], tone[h], tone[h + 1], tone[h + 2], o.line ?? o.lag ?? o.k, ...o.c, o.ord ?? o.go,
        ...(o.kind === 'text' ? [o.at[0], o.at[1], 0, 0] : o.kind === 'hero' ? [...o.b, o.bone] : o.kind === 'wind' ? [o.x, o.y, o.z, o.v] : o.kind === 'speed' ? [0, 0, 0, 0] : [...o.b, 0, 0]), ...(o.from ? [o.from[0], o.from[1]] : [0, 0]), 0, 0]; }),
      sets: SPEEDS.map((_, n) => { const d = new Float32Array(M * 3); info.forEach((o, i) => { if (o.kind === 'speed') d.set(o.at[n], i * 3); }); return d; }),
      rows: ROWS.length, free: true,   // free : la place d'où chaque triangle du personnage a été arraché, gardée d'une image à l'autre
      glsl: `in vec3 aS; in vec4 aF; out vec4 oF; layout(std140) uniform Pose{ vec4 uP[${POSES * F.count * 3}]; };
      uniform float uEye,uBusy,uCrisp,uRun,uBob,uHaste,uTrail,uNamed,uHot,uFast,uDist,uMoving,uCaret; uniform vec2 uLap; uniform vec3 uPen;
      const float WRITE=${f(L.write)}, HERO=${f(L.hero)}, FLOOR=${f(FLOOR)}, UNIT=${f(unit)}, CY=${f(cyaw)}, SY=${f(syaw)}, CT=${f(ctilt)}, ST=${f(stilt)};
      void main(){
        float t=uT, late=a0.y, kind=a0.x, glow=1., white=0., m; vec3 W=vec3(a0.zw,a1.w), c=a3.rgb, p=vec3(0.); oF=vec4(0.);
        float back=ease(span(${f(L.back)}+late*.5,${f(L.back + 1.3)}+late*.3));
        if(kind<.5){
          float a=WRITE+a3.w*${f(TYPE)}; m=ease(span(a,a+.75)); p.xy=a4.xy; if(m==1.&&t<a+1.05) white=1.-(t-a-.75)/.3;
          if(uBusy>0.){ float lit=max(0.,1.-abs(a2.w-uEye)); glow=mix(1.,mix(.6,1.15,lit),uBusy); white=max(white,.55*uBusy*lit); p.z=.1*lit; }
          glow*=1.-.93*uCrisp*sat((t-a-.75)/.35);
        } else if(kind<1.5){
          float e=ease(span(HERO+late*.35,HERO+.75+late*.35)), u=t-a3.w; m=ease(span(WRITE+late*${f(TYPE)},WRITE+.75+late*${f(TYPE)}));
          if(u<=0.||aF.w<.5){
            p.xy=a5.xy;
            if(uRun>.5){
              int k=(int(a2.w+.5)*${F.count}+int(a4.w+.5))*3; vec4 b=vec4(a4.xyz,1.); vec3 q=vec3(dot(uP[k],b),dot(uP[k+1],b),dot(uP[k+2],b));
              float far=late*late*uHaste*uHaste*2.6, up=(q.y-(${f(lo)}))*UNIT+uBob, deep=(q.z*CY-q.x*SY)*UNIT-far*CY;
              p=mix(p,vec3((q.x*CY+q.z*SY)*UNIT-.1-far*SY,up*CT-deep*ST+FLOOR,up*ST+deep*CT),e); p.z+=sin(e*3.14159)*.6;
            }
            if(u>0.) oF=vec4(p,1.); glow=e>0.?uTrail*(1.-uHaste*(.35+late*.5)):1.-sat((m-.45)/.55); white=e>0.&&e<1.?.7*(1.-e):max(uNamed*.7,uHot*.3);
          } else {
            // désintégration : le triangle est arraché et emporté vers l'arrière par la vitesse
            float w=min(u,1.4), pull=(w*.9+w*w*4.2)*(.55+late*.9); oF=aF;
            p=aF.xyz+vec3(-pull*SY,pull*CY*ST+sin(w*5.+late*20.)*.16*w+W.y*w*.9+w*w*.25,-pull*CY*CT+W.z*w*1.6); glow=1.-ease(sat((u-.3)/.85)); white=1.-sat(u/.45);
          }
        } else if(kind<2.5){
          float k=1.+(1.-sat(uLap.x/.3))*.18, u=max(0.,t-${f(L.dust)}-late*1.2); m=ease(span(WRITE+late,WRITE+.8+late));
          p=vec3(2.3+aS.x*k-u*u*4.,FLOOR+1.75+aS.y*k+W.y*u,.2); glow=span(${f(L.loop)},${f(L.loop + .3)})*(1.-sat((u-.1)/.7))+1.-sat((m-.45)/.55); white=1.-sat(uLap.x/.4); c=mix(vec3(${C.iris.map(f)}),vec3(1.),uFast);
        } else if(kind<3.5){
          float q=mod(a4.x-uDist*a4.w,7.2)-3.6, a=q+a2.w*(.2+uFast*uFast*2.6), up=a4.y-FLOOR, deep=a*CY-a4.z*SY; m=ease(span(WRITE+late,WRITE+.8+late));
          p=vec3(a*SY+a4.z*CY,up*CT-deep*ST+FLOOR,up*ST+deep*CT); glow=uMoving*(1.-a2.w*.8)*sat((3.4-abs(q))*1.2)*sat((3.5-a)*1.2)+1.-sat((m-.45)/.55);
        } else if(kind<4.5){ m=ease(span(WRITE,WRITE+.6)); p=vec3(uPen.xy+a4.xy,.05); white=1.; glow=uCaret; }
        else { m=ease(span(WRITE,WRITE+.6)); p=vec3(${f(X0 - .22)}+a4.x,uPen.z+a4.y,.1); white=.5; glow=m<1.?1.-m:uBusy; }
        float q=m*(1.-back), arc=sin(q*3.14159); if(back>0.) glow=mix(glow,1.,back); white*=1.-back;
        oP=mix(a1.xyz,vec3(p.xy*1.04+vec2(0.,.1),p.z*1.04),q)+W*arc*vec3(.9,.9,1.6);
        oC=mix(mix(a2.rgb,c,q),vec3(1.),white)*glow;
      }`
    };
    // le chemin : chaque particule a 4 nombres au hasard, et deux extrémités (la tête et la fin de sa traînée)
    s.path = new Float32Array((small ? 3200 : 9000) * 10); for (let n = 0; n < s.path.length; n += 10) { const q = [rnd(), rnd(), rnd(), rnd()]; s.path.set([...q, 0, ...q, 1], n); }
    s.way = [syaw, cyaw]; s.tilt = [ctilt, stilt]; s.starts = new Float32Array(starts.map(v => v / count)); s.cols = COLS / count; s.near = 1;
    { const a = X0 * 1.04, b = -a, h = (lineY(0) + LH / 2) * 1.04 + .1, l = (lineY(SCRIPT.length - 1) - LH / 2) * 1.04 + .1; s.sheet = new Float32Array([a, l, 0, 1, b, l, 1, 1, a, h, 0, 0, b, h, 1, 0]); }
    s.rest = L.dust - .9; s.jit = 1; s.px = 1;
    s.anim = function (time) {
      const t = time % L.end, all = ease(span(t, L.write, L.write + 1.2)) * (1 - ease(span(t, L.back + .3, L.end - .5))); this.px = lerp(1, .52, all); this.jit = lerp(1, .06, all);
      // la vitesse double à chaque tour ; la phase et la distance s'accumulent, donc la course accélère sans à-coup
      const tick = Math.max(0, Math.min(SPEEDS.length - 1, Math.floor(t - L.loop))), v = t < L.loop ? 0 : lerp(tick ? PACE[tick - 1] : 0, PACE[tick], ease(span((t - L.loop) - tick, 0, .4))), fast = v / 116, gait = span(v, 0, 85), beat = v ? 1.15 + fast * 5.2 : 0, amp = ease(span(t, L.loop, L.loop + .3));
      // la jambe à la pose, au milieu de l'appui et au départ : la hauteur du corps garde le pied au sol, et la route avance exactement comme lui
      const steps = t > L.hero && t < L.back + 2 ? [0, .13, .33].map(f => under(stride(f, amp, gait))) : null, rate = steps ? (steps[0][1] - steps[2][1]) * unit / .33 * beat : 0;
      const dt = time > last && time - last < .1 ? time - last : 0; last = time; ph += dt * beat; dist += dt * rate;
      this.stride = v ? ph : 0;
      const lap = t - L.loop, sub = lap % 1, lineOn = t < L.hero ? -1 : t < L.hum ? 0 : t < L.loop ? 1 : t >= L.dust ? 6 : lap < .3 ? 2 : lap < 1 || (sub >= .5 && tick < SPEEDS.length - 1) ? 3 : sub < .25 ? 4 : 2, over = L.dust + 2.2;
      // la flèche et la surbrillance glissent vers la ligne lue au lieu d'y sauter
      eye = dt && t > L.hero ? eye + (lineOn - eye) * (1 - Math.exp(-dt * 13)) : Math.max(0, lineOn);
      const busy = span(t, L.hero - .2, L.hero + .1) * (1 - span(t, over, over + .4)), named = Math.sin(Math.PI * span(t, L.hum, L.hum + .5));
      const crisp = this.near * (1 - span(t, L.back - .1, L.back + .25)); this.t = t - L.write - .75; this.line = eye; this.busy = busy; this.crisp = crisp;
      // plusieurs instants de la même foulée : à grande vitesse, bras et jambes deviennent une traînée
      const blur = Math.max(0, fast - .2) * .38, poses = t > L.hero && t < L.back + 2 ? Array.from({ length: POSES }, (_, n) => stride(ph - n / (POSES - 1) * blur, amp, gait)) : null;
      let bob = 0; if (steps) {
        const f = (ph % .5 + .5) % .5, [a, b, c] = steps.map(q => (lo - q[0]) * unit), mid = (a + b + c) / 3;
        if (f < .33) bob = a * (f - .13) * (f - .33) / (.13 * .33) + b * f * (f - .33) / (.13 * -.2) + c * f * (f - .13) / (.33 * .2);
        else { const x = (f - .33) / .17; bob = lerp(c, a, ease(x)) + 4 * x * (1 - x) * .03 * amp; }
        bob = lerp(bob, mid, .88);   // le corps glisse à hauteur presque constante, sans sautiller
      }
      const hot = span(v, 90, 116) * (1 - span(t, L.dust + 1.4, L.dust + 2)), moving = span(t, L.loop, L.loop + .5) * (1 - span(t, L.dust + 1.3, L.dust + 2.1));
      // le vrai skin : mêmes os que les triangles, placés au même endroit
      this.show = ease(span(t, L.hero + .85, L.hero + 1.4)) * (t < L.dust ? 1 : 1 - span(t, L.dust, L.dust + GONE)); this.gone = t >= L.dust ? 1 : 0; this.bones = bones; this.low = lo; this.high = hi;
      // YAW : direction de la course, TILT : vue un peu d'en haut. Le skin, le chemin et le vent subissent les mêmes, donc ils restent alignés
      const place = (pose, out, far) => pose.forEach((q, n) => { for (let k = 0; k < 16; k += 4) { const w = k === 12 ? 1 : 0, X = q[k], Y = q[k + 1], Z = q[k + 2], up = (Y - lo * w) * unit + bob * w, deep = (Z * cyaw - X * syaw) * unit - far * cyaw * w; out[n * 16 + k] = ((X * cyaw + Z * syaw) * unit - (.1 + far * syaw) * w) * 1.04; out[n * 16 + k + 1] = (up * ctilt - deep * stilt + FLOOR * w) * 1.04 + .1 * w; out[n * 16 + k + 2] = (up * stilt + deep * ctilt) * 1.04; out[n * 16 + k + 3] = w; } });
      if (this.show > 0) place(poses[0], bones, 0);
      // le skin n'a qu'une jambe entière : pendant la course, la gauche en miroir, translucide, fait la foulée opposée
      this.leg = LEG; LEG.a = GHOST_LEG * this.show && GHOST_LEG * ease(span(t, L.loop - .3, L.loop + .3));
      if (LEG.a > .01) { place(stride(ph + .5, amp, gait).map((q, n) => { const o = new Float32Array(16); if (n >= 10) { o.set(q); for (let k = 0; k < 16; k += 4) o[k] = -q[k]; } return o; }), LEG.bones, 0); LEG.bones.fill(0, 0, 160); }
      this.road = ease(span(t, L.hero + .5, L.loop + .3)) * (1 - ease(span(t, L.dust + 1.3, L.back))); if (t < L.hero) dist = 0; this.dist = dist; this.rush = fast; this.smear = Math.min(1.6, rate * .02);
      // à grande vitesse, des images du skin restent en retard derrière lui
      const haste = span(fast, .3, 1); this.ghosts = GHOSTS; GHOSTS.forEach((g, k) => { g.a = this.show > .9 || t >= L.dust ? haste * (.2 - k * .055) : 0; g.vis = 1 - span(t, L.dust + (2 - k) * .2, L.dust + (2 - k) * .2 + 1.4); if (g.a > .01) place(poses[g.n], g.bones, haste * haste * (k + 1) * .34); });
      const trail = lerp(1, Math.max(0, fast - .2) * .75, ease(span(t, L.hero + 1, L.hero + 1.4)));
      // le curseur d'écriture suit le dernier caractère posé
      const typed = clamp((t - L.write - .75) / TYPE) * count; let k = 0; while (k < SCRIPT.length - 1 && typed >= starts[k + 1] + SCRIPT[k + 1].search(/\S/)) k++;
      const cx = X0 + (typed - starts[k]) * CW + .05, cy = lineY(k), my = lineY(eye);
      if (poses) poses.forEach((q, n) => q.forEach((m, b) => { for (let k = 0; k < 3; k++) { const j = ((n * F.count + b) * 3 + k) * 4; ROWS[j] = m[k]; ROWS[j + 1] = m[4 + k]; ROWS[j + 2] = m[8 + k]; ROWS[j + 3] = m[12 + k]; } }));
      return { uT: t, uEye: eye, uBusy: busy, uCrisp: crisp, uRun: poses ? 1 : 0, uBob: bob, uHaste: haste, uTrail: trail, uNamed: named, uHot: hot, uLap: [lap - tick, tick], uFast: fast, uDist: dist, uMoving: moving * span(v, 20, 90), uPen: [cx, cy, my], uCaret: t > L.write + TYPE + .85 && (t > L.hero || t % .6 > .35) ? 0 : 1, set: tick, rows: poses && ROWS };
    };
    return s;
  })();

  // La map qui se construit : un plan au sol, puis chaque pièce apparaît au-dessus et se pose
  // at : centre, s : taille, c : couleur, w : part des triangles, t : seconde où la pièce arrive
  // top : largeur du haut par rapport au bas [x, z] (0 = pointe), dy : hauteur d'où elle tombe
  const BUILT = 9.5, HOLD = 6, S = .8, LV = .5;   // durée du chantier, temps où la map reste finie, taille d'une case, hauteur d'un étage
  const map = (() => {
    const list = [], add = (t, at, size, c, w, o = {}) => list.push({ t, at, s: size, c, w, top: [1, 1], dy: 1.5, ...o });
    const dim = (c, k) => c.map(v => v * k), ground = { skin: .88 };   // skin : part des triangles sur le dessus
    const river = (i, j) => i < 1 && j === 1 || i > -1 && j === 2, road = (i, j) => i === -2 && j > -2 || j === 0 && i > -2 && i < 3;
    // socle, puis le terrain case par case en partant du fond
    add(.1, [0, -.62, 0], [S * 7, .62, S * 7], C.iris, 7, { dy: -1.2 });
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = i * S, z = j * S;
      if (river(i, j)) add(2.5 + (i + 3) * .08, [x, -.22, z], [S, .03, S], C.teal, 1.5, { wet: 1, dy: .5 });
      else add(.25 + (i + j + 6) * .13, [x, -.15, z], [S, .3, S], road(i, j) ? dim(C.amber, .75) : dim(C.iris, .75), road(i, j) ? 1.7 : 1.2, ground);
    }
    // colline en deux étages, avec ses marches
    add(2.3, [2 * S, LV / 2, -2 * S], [S * 3, LV, S * 3], C.teal, 6, { skin: .6 }); add(2.7, [2.1 * S, LV * 1.5, -2.1 * S], [S * 2, LV, S * 2], C.teal, 5, { skin: .6 });
    add(3, [2 * S, .17, -.38 * S], [.6, .34, .22], C.amber, 1.3); add(3.1, [2 * S, .085, -.12 * S], [.6, .17, .22], C.amber, 1.1);
    // pont
    add(3.6, [-2 * S, .08, S], [S * .9, .12, S * 1.4], C.amber, 2.4); for (const e of [-1, 1]) add(3.8, [(-2 + e * .42) * S, .27, S], [.07, .26, S * 1.4], C.white, 1.1);
    // arbres : un tronc et deux étages de feuillage
    [[0, -2.7], [-3, .1], [-3, 2.9], [.2, 3], [3, .6], [2.4, 3]].forEach(([i, j], n) => {
      const t = 4.2 + n * .2, x = i * S, z = j * S, k = 1 + (n * 5 % 3) * .14;
      add(t, [x, .16, z], [.16, .32, .16], C.amber, .5); add(t + .15, [x, .32 + .36 * k, z], [.74 * k, .72 * k, .74 * k], C.teal, 3.2, { top: [.3, .3] }); add(t + .3, [x, .32 + .95 * k, z], [.54 * k, .66 * k, .54 * k], C.teal, 2.3, { top: [0, 0] });
    });
    // maison : murs, porte, fenêtre, toit, cheminée
    const hx = -2 * S, hz = -2.15 * S;
    add(5.8, [hx, .45, hz], [1.5, .9, 1.15], C.magenta, 4.5); add(6.2, [hx, .3, hz + .59], [.32, .6, .03], C.white, 1); for (const e of [-1, 1]) add(6.35, [hx + e * .48, .5, hz + .59], [.28, .28, .03], C.white, .8);
    add(6.6, [hx, 1.2, hz], [1.75, .6, 1.4], C.white, 4, { top: [1, 0] }); add(6.9, [hx + .5, 1.42, hz - .25], [.2, .5, .2], C.amber, .8);
    // moulin sur la colline, dont les ailes tournent une fois posées
    const mx = 2.1 * S, mz = -2.1 * S, my = LV * 2, hub = [mx, my + 1.4, mz + .5];
    add(7.2, [mx, my + .4, mz], [.95, .8, .95], C.magenta, 3, { top: [.86, .86] }); add(7.5, [mx, my + 1.15, mz], [.82, .7, .82], C.magenta, 2.6, { top: [.84, .84] }); add(7.8, [mx, my + 1.75, mz], [.86, .5, .86], C.white, 2, { top: [0, 0] });
    for (let k = 0; k < 4; k++) add(8.1 + k * .16, [0, .62, 0], [.24, .92, .03], C.amber, 1.8, { hub, turn: k * Math.PI / 2, dy: .9 });

    const pick = pickWeighted(list), L = 3.5 * S, info = [];
    const s = shape(i => {
      const b = pick(), u = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], a = rnd() * 3 | 0;
      if (rnd() < .84) { u[(a + 1) % 3] = sgn(); u[(a + 2) % 3] = sgn(); } else u[a] = sgn();
      if (b.skin && rnd() < b.skin) u[1] = 1;
      const n = ((rnd() * 8 | 0) - 3.5) * S, l = (rnd() * 2 - 1) * L, k = (u[1] + 1) / 2;
      info[i] = { b, home: rnd() < .5 ? [n, 0, l] : [l, 0, n], c: tint(b.c, .9), late: rnd() * .08, leave: rnd() * .3,
        q: [u[0] * b.s[0] / 2 * (1 + (b.top[0] - 1) * k), u[1] * b.s[1] / 2, u[2] * b.s[2] / 2 * (1 + (b.top[1] - 1) * k)] };
      return [info[i].home, b.c];
    });
    const LOOP = BUILT + HOLD + 2.2;
    s.anim = time => ({ uT: time % LOOP, uTime: time });
    s.gpu = {
      // a0 : centre de la pièce, instant ; a1 : place dans la pièce, retard ; a2 : place sur le plan, départ, hauteur de chute ; a3 : couleur, eau ou moulin ; a4 : axe du moulin, angle de l'aile
      n: 5, data: pack(5, i => { const { b, home, c, late, leave, q } = info[i]; return [...b.at, b.t, ...q, late, home[0], home[2], leave, b.dy, ...c, b.wet ? 1 : b.hub ? 2 : 0, ...(b.hub || [0, 0, 0]), b.turn]; }),
      glsl: `uniform float uTime;
      void main(){
        // les triangles quittent le plan, forment la pièce en l'air, puis elle tombe à sa place ; à la fin tout redescend sur le plan
        float d=uT-a0.w, back=1.-ease(sat((uT-${(BUILT + HOLD).toFixed(2)}-a2.z-(${BUILT.toFixed(2)}-a0.w)*.07)/.8)), form=ease(sat((d-a1.w)/.26))*back, f=sat((d-.34)/.26);
        float lit=d<.34?form:max(0.,1.-max(0.,d-.6)/.5)*back; vec3 p=a0.xyz+a1.xyz;
        if(a3.w>1.5){ float a=a4.w-uTime*.9, c=cos(a), s=sin(a); p=a4.xyz+vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z); }
        else if(a3.w>.5) p.y+=sin(uTime*2.4+p.x*3.+p.z*2.)*.035;
        vec3 home=vec3(a2.x,0.,a2.y); p.y+=a2.w*(1.-f*f); oP=mix(home,p,form);
        oC=mix((form>0.?a3.rgb:vec3(${C.blue.map(v => v.toFixed(4))}))*(.4+.6*form),vec3(1.),lit*.85);
      }`
    };
    // Les pièces posées cachent ce qui est derrière elles : leurs volumes, un peu rentrés, dessinés en noir par le shader VO
    const CORNERS = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], TRI = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
    const solid = list.filter(b => !b.hub && !b.wet && b.s[2] > .04);
    s.solid = new Float32Array(solid.flatMap(b => TRI.flatMap(n => [...CORNERS[n], ...b.at, ...b.s, ...b.top, b.t, b.dy])));   // 13 nombres par sommet
    s.end = BUILT + HOLD; s.loop = LOOP;
    s.marks = list.map(b => [b.t + .6, b.wet ? 'water' : b.skin ? 'tile' : 'block', Math.cbrt(b.s[0] * b.s[1] * b.s[2]), b.at[0] / 3]);   // instant où chaque pièce touche le sol, pour le son
    s.rest = BUILT + 1; return s;
  })();
  const scatter = shape(() => [scatterPoint(), any()]);

  // x : position horizontale (-1 à 1), s : échelle, rx/ry : rotation, wob : ondulation, a : opacité
  const base = { x: 0, y: 0, s: 1, rx: 0, ry: 0, wob: 0, a: 1, av: 0, wave: 0 };
  const STAGES = {
    avatar: { ...base, ...avatar, x: .54, y: 0, s: 1.08, rx: .3, ry: -.2, av: 1, fall: 1 },
    baseplate: { ...base, ...baseplate, rx: .04, wob: .4, a: .75, fixed: 1 },
    cube: { ...base, ...cube, x: .5, y: -.4, s: .98, rx: .38, ry: .55 },
    map: { ...base, ...map, x: -.48, y: -.3, s: .84, rx: .52, ry: .6, spin: -.25, turns: 1 },   // tourne dans le même sens que la galaxie qu'elle devient
    vortex: { ...base, ...vortex, x: .48, rx: .5, s: .82, spin: -.9, turns: 2 },   // turns : tours en passant à la section suivante, dans le sens de spin (sinon celui de la galaxie). 
    thumb: { ...base, ...thumb, x: -.49, y: 0, s: .98, rx: .04, ry: -.2, turns: 1 },
    ui: { ...base, ...ui, x: .5, rx: .05, ry: .28, turns: 1, dir: 1 },   // dir: 1 = tour dans l'autre sens
    code: { ...base, ...code, x: -.48, s: .88, rx: .04, ry: -.16, m: 1.3 },
    scatter: { ...base, ...scatter, wob: .3, a: .22, fixed: 1 },
    wave: { ...base, ...avatar, x: .5, y: 0, s: 1.15, av: 1, wave: 1 }
  };

  /* ---------- Shaders ---------- */
  const VS = `
  precision highp float;
  attribute vec3 aA,aB,aCA,aCB; attribute vec4 aR; attribute float aP,aI;
  attribute vec4 aS; attribute vec3 aG; varying vec4 oS; varying vec3 oG;   // physique du trou noir : position et vitesse à l'écran ; mode, âge, lumière
  uniform float uT,uMix,uIntro,uBreak,uPulse,uPx,uAspect,uScale,uDrift,uVis,uFall,uWind,uJit,uLift,uFront,uWide,uLive,uFine; uniform vec4 uHole,uSim; uniform vec2 uMove; uniform vec4 uBlow;   // centre de l'explosion, temps, force
  uniform mat4 uB[13],uB2[13];   // pose du skin au départ, pose du skin à l'arrivée
  uniform vec2 uAv,uRot,uMouse,uOff,uWob;
  varying vec3 vC; varying float vA,vRot,vSize,vFine;
  mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  vec3 body(mat4 m,vec3 p){ return (m*vec4(p,1.)).xyz+(aR.yzw-.5)*uBreak*uBreak*.8; }
  void main(){
    bool amb=aP<-.5;
    vec3 a=aA,b=aB;
    if(!amb){ int j=int(aP+.5); if(uAv.x>.5)a=body(uB[j],a); if(uAv.y>.5)b=body(uB2[j],b); }
    a.y+=sin(a.x*.7+uT)*cos(a.z*.6+uT*.8)*uWob.x; b.y+=sin(b.x*.7+uT)*cos(b.z*.6+uT*.8)*uWob.y;
    float t=clamp(uMix*1.7-aR.x*.7,0.,1.); t=t*t*(3.-2.*t);
    vec3 p=mix(a,b,t);
    p+=(aR.yzw-.5)*sin(t*3.1416)*4.2;
    // le vent arrache des triangles au personnage, les autres laissent place au vrai skin
    float av=amb?0.:mix(uAv.x,uAv.y,t), show=1.;
    if(av>.001){
      float k=fract(uT*(.22+aR.y*.35)+aR.z*7.);
      if(aR.w<.2){p.y+=k*4.2*uWind*av;p.x+=sin(uT*2.+aR.x*30.)*k*.35*av;show=mix(1.,(1.-k)*.9,av);}
      else show=1.-uVis*av;
    }
    float it=clamp(uIntro*1.8-aR.y*.8,0.,1.); it=1.-pow(1.-it,4.); show*=mix(amb?step(fract(aR.w*7.),.16):0.,1.,smoothstep(0.,.3,it));   // avant l'entrée : seulement quelques particules du fond
    p+=(aR.zwx-.5)*vec3(26.,16.,14.)*(1.-it);
    p+=sin(uT*(.5+aR.yzw)+aR.x*40.)*.022*uJit;
    if(!amb){
      p*=1.+uPulse*.1*sin(length(p)*3.-uT*9.);
      p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; p*=uScale;
    } else { p.x=mod(p.x+uDrift*(.4+aR.x)+uWide*.5,uWide)-uWide*.5; p.y=mod(p.y+uFall*(.5+aR.z)+7.,14.)-7.+sin(uT*.2+aR.x*9.)*.4;
      if(uBlow.w>0.){ vec2 o=p.xy-uBlow.xy; float l=length(o)+.01; p.xy+=o/l*uBlow.w*exp(-uBlow.z*1.1)*3.2*smoothstep(0.,2.5,uBlow.z*16.-l); } }
    float w=10.-p.z;
    vec2 s=p.xy*2.2/w; s.x/=uAspect; if(!amb)s+=uOff;
    vec2 d=s-uMouse; d.x*=uAspect; float l=length(d);
    float f=1.-smoothstep(0.,.3,l);
    d=d/(l+.0001)*f*(.1+aR.y*.16); d.x/=uAspect; s+=d;
    // Trou noir. uHole : centre, rayon, rotation. uSim : temps écoulé, charge, événement (1 remise à zéro, 2 explosion), actif
    // Mode de chaque triangle : 0 à sa place, 1 aspiré, 2 soufflé puis de retour
    float grow=1.,lit=0.,near=0.; oS=vec4(0.); oG=vec3(0.);
    if(uSim.w>.5){
      vec2 H=vec2(s.x*uAspect,s.y), X=aS.xy, V=aS.zw, C=uHole.xy; float m=aG.x, g=aG.y, dt=uSim.x; lit=aG.z;
      if(uSim.z>.5&&uSim.z<1.5){ m=0.; lit=0.; }
      if(m<.5){ X=H; V=vec2(0.); g=0.; }
      vec2 o=X-C; float L=length(o)+.0001, turn=aR.x*6.2832*7.;
      bool front=false;
      if(uSim.z>1.5){
        // Explosion : ce qui a été avalé jaillit, tout le reste est soufflé
        vec2 d=o/L; bool full=m>.5&&m<1.5&&lit>.8&&L<.75;
        if(full){ vec2 h=fract(sin(vec2(dot(aR,vec4(127.1,311.7,74.7,19.3)),dot(aR,vec4(269.5,183.3,246.1,91.7))))*43758.5453); d=vec2(cos(h.x*6.2832),sin(h.x*6.2832)); V=d*(.03+pow(h.y,1.25)*7.2)*uSim.y; }
        else V=V*.3+d*(2.+aR.y*3.4)*uSim.y*exp(-L*.35);
        m=2.; g=0.;
      } else if((m<.5||m>1.5)&&uSim.y>fract(aR.z*7.3+aR.x*3.1)*mix(.55,1.,min(1.,L*.5))){ m=1.; g=0.; }
      // Le disque se déplace d'un bloc avec la souris ; seuls les triangles encore loin suivent à leur rythme
      if(m>.5&&m<1.5){ X+=uMove*(1.-smoothstep(uHole.z*6.,uHole.z*12.+.08,length(X-C+uMove))); o=X-C; L=length(o)+.0001;
        g+=dt; float halo=step(aR.w,.16), rr=mix(1.6+pow(aR.y,1.5)*mix(2.2,4.4,uSim.y),1.2+aR.y*.45,halo), om=9./pow(1.6+aR.y*2.4,1.5), a=turn+uHole.w*om;
        vec2 q=vec2(cos(a),sin(a)*mix(.3,1.,halo))*rr*uHole.z, qv=vec2(-sin(a),cos(a)*mix(.3,1.,halo))*rr*uHole.z*om; mat2 tilt=mat2(.94,-.34,.34,.94); q=tilt*q; qv=tilt*qv;
        float k=mix(2.5,70.,smoothstep(0.,1.8,g)), in1=smoothstep(.6,1.8,g);
        V+=((C+q-X)*k-(V-qv*in1)*1.9*sqrt(k)+vec2(-o.y,o.x)*k*.55*smoothstep(.1,.5,L))*dt; X+=V*dt;
        lit+=(1.-lit)*(1.-exp(-dt*5.)); front=halo<.5&&sin(a)<0.; near=1.-smoothstep(uHole.z*4.,uHole.z*8.+.05,length(X-C));
      } else if(m>1.5){
        g+=dt; V*=exp(-dt*1.75); X+=V*dt; float b=smoothstep(.9,4.4,g); X+=(H-X)*(1.-exp(-b*b*b*34.*dt)); lit*=exp(-b*b*5.*dt); if(g>4.8){ m=0.; lit=0.; }
      }
      oS=vec4(X,V); oG=vec3(m,g,lit);
      s=vec2(X.x/uAspect,X.y); show=mix(show,.85*uLift,lit); w=mix(w,min(w,6.),lit); 
      grow=mix(1.,.62,near); show*=mix(1.,mix(.8,.24,pow(uSim.y,.6))*(1.-.8*aR.y*aR.y*step(.16,aR.w)),near);
      if((uFront>1.5&&!front)||(uFront>.5&&uFront<1.5&&front)) s=vec2(9.);
    }
    gl_Position=vec4(s*w,(w/15.-1.)*w,w); w=mix(w,max(w,9.),lit);
    float depth=clamp(1.15-(w-7.)*.11,.22,1.1);
    vFine=amb?1.:mix(uFine,1.,lit);   // sur téléphone, les triangles rapetissent avec la forme : sinon ils se superposent et tout devient blanc
    vSize=clamp((5.+aR.w*5.5)*uPx*vFine*(10./w)*(1.+f*.8+uPulse*.25)*grow,3.,40.);
    float keep=aI<0.?1.:smoothstep(0.,1.,(uLive-aI)/${BAND}.); vSize=max(3.,vSize*(.45+.55*keep));   // apparition et disparition en fondu
    gl_PointSize=vSize; vC=mix(aCA,aCB,t)+f*.25;
    vA=keep*show*depth*(amb?.55:1.)*(.8+.25*sin(uT*(1.+aR.z*2.)+aR.x*30.));
    vRot=aR.x*6.283+uT*(aR.y-.5)*1.4+f*2.5;
  }`;
  const FS = `
  precision mediump float; varying vec3 vC; varying float vA,vRot,vSize,vFine; uniform float uAlpha,uLine;
  void main(){
    vec2 q=gl_PointCoord*2.-1.; float c=cos(vRot),s=sin(vRot); q=mat2(c,s,-s,c)*q; q.y+=.12;
    float d=max(abs(q.x)*.866+q.y*.5,-q.y)-.42;
    float line=max(min(1.,uLine),uLine*vFine), px=2./vSize, e=abs(d+px*.5*line)-px*.45*line;
    float a=1.-smoothstep(0.,px*1.2,e); if(a<.02)discard;
    gl_FragColor=vec4(vC*a*vA*uAlpha,1.);
  }`;
  // Le trou noir : disque noir, anneau de lumière, halo. uB : temps depuis l'explosion
  const FH = `
  precision highp float; varying vec2 vQ; uniform float uAspect,uSize,uGlow,uB,uForce; uniform vec2 uAt,uFrom;
  void main(){
    vec3 c=vec3(0.); float black=0.;
    if(uSize>.0005){
      vec2 q=(vQ-uAt)*vec2(uAspect,1.)/uSize; float r=length(q), side=.72-.28*q.x/(r+.001), e=(r-1.1)/.075;
      black=1.-smoothstep(.97,1.05,r);
      vec2 d=mat2(.94,.34,-.34,.94)*q; float rd=length(d*vec2(1.,3.3)), disc=smoothstep(1.3,1.9,rd)*exp(-max(0.,rd-1.6)*.95)*(d.y<0.?1.:1.-black);
      c=(vec3(.62,.84,1.)*exp(-e*e)*1.1+vec3(.12,.36,1.)*exp(-max(0.,r-1.)*1.5)*.34*(1.-black)+vec3(.16,.45,1.)*disc*.5)*side*uGlow;
      black*=min(1.,uGlow*1.4);
    }
    if(uB>=0.){
      float l=length((vQ-uFrom)*vec2(uAspect,1.)), f=uForce, w=.012+uB*.09, e=(l-(1.-exp(-uB*2.6))*(.5+f*1.3))/w;
      c+=vec3(.75,.9,1.)*exp(-l*l/(.004+f*.03))*exp(-uB*9.)*1.4+vec3(.15,.42,1.)*(exp(-l*3.4/(.35+f))*exp(-uB*4.5)*.7*f+exp(-e*e)*exp(-uB*3.4)*.55*(.25+f*.75));
    }
    gl_FragColor=vec4(c,black);
  }`;
  // Lumière de l'effet VFX : halo, aspiration, éclairs, plasma, ondes de choc. Calculée en petit, puis agrandie
  const VQ = `attribute vec2 aQ; varying vec2 vQ; void main(){ vQ=aQ; gl_Position=vec4(aQ,0.,1.); }`;
  const FE = `
  precision highp float; varying vec2 vQ; uniform float uT,uAspect,uScale,uLoad,uHush,uB,uG,uTurn; uniform vec2 uOff;
  float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.; a*=.5; } return s; }
  float ring(float d,float w){ d/=w; return exp(-d*d); }
  // un éclair : une ligne brisée qui part du centre, avec son halo
  float bolt(vec2 q,float a,float seed,float len){
    vec2 d=vec2(cos(a),sin(a)); float x=dot(q,d), y=dot(q,vec2(-d.y,d.x)); if(x<0.||x>len) return 0.;
    float w=min(1.,x*1.2), j=(fbm(vec2(x*1.5+seed*17.,seed*3.1))-.48)*2.6*w+(ns(vec2(x*7.,seed*9.7))-.5)*.22*w;
    float e=abs(y-j); return (.02/(e+.012)+.05/(e*e*14.+.12)*.35)*smoothstep(len,len*.55,x);
  }
  void main(){
    vec2 q=(vQ-uOff)*vec2(uAspect,1.)/(.22*uScale); float r=length(q);
    // le plan de la galaxie, vu avec la même perspective que les triangles
    float Y=q.y*uScale, Z=10.*Y/(uScale*min(.878*Y-4.79,-.25)); vec2 dq=vec2(q.x*(1.-uScale*.0878*Z),-Z); float rd=length(dq)+.001, ad=atan(dq.y,dq.x);
    vec3 deep=vec3(.07,.2,1.), mid=vec3(.2,.55,1.), hot=vec3(.75,.9,1.), c=vec3(0.);
    float L=uLoad, b=uB, boom=step(0.,b);
    // la galaxie baigne dans un gaz bleu qui tourne avec elle
    float calm=(1.-L)*mix(1.,smoothstep(3.6,5.6,b),boom), sa=ad+uTurn+2.5*log(rd/.5), arm=.5+.5*cos(2.*sa);
    float gas=fbm(vec2(cos(ad+uTurn),sin(ad+uTurn))*rd*1.3+vec2(3.,uT*.06)), edge=exp(-rd*.26)*(1.-smoothstep(3.4,5.4,rd));
    c+=(mix(deep,mid,.4)*arm*arm*arm*(.2+gas*1.5)*1.5+deep*gas*.3)*edge*calm*smoothstep(.2,1.2,rd)+(mid*.45+hot*.5)*exp(-(q.x*q.x+q.y*q.y*2.4)*3.2)*calm+mid*exp(-r*1.7)*calm*.3;
    if(boom<.5){
      // charge : le gaz est aspiré en spirale dans un trou noir cerclé de lumière
      float H=uHush, ss=ad+log(rd)*3.2-uT*.5, st=ns(vec2(cos(ss),sin(ss))*7.+log(rd)*2.5+uT*5.);
      c+=mix(deep,mid,st)*pow(st,3.)*L*4.*exp(-rd*.32)*(1.-H*.85);
      float tr=1.+.12*sin(uT*31.)*L, R0=.46*smoothstep(.05,.5,L)*(1.-H), sw=.55+.9*ns(vec2(cos(ad-uT*7.),sin(ad-uT*7.))*2.2+uT);
      c+=mid*L*.55/(r*1.6+.35)+hot*L*exp(-abs(rd-R0*2.1)*2.6)*sw*.55*(1.-H);
      c*=mix(1.,smoothstep(R0*.82,R0*1.02,r),step(.02,R0));
      c+=hot*ring(r-R0,.045+R0*.07)*L*(1.-H)*(1.1+sw)*tr;
      // silence : le trou noir s'effondre en un point aveuglant
      c+=(hot*.05/(r*r*2.+.012)+mid*.35/(r*2.+.3))*H*(1.+.3*sin(uT*37.));
      c+=mid*L*L*exp(-abs(q.y)*(16.+H*20.))*exp(-abs(q.x)*(.32-H*.2))*(1.2+H*1.2)*step(R0*.95,r);
      c+=mid*ring(rd-(1.-fract(uT*1.3))*6.,.3)*L*(1.-fract(uT*1.3))*fract(uT*1.3)*2.4*(1.-H);
      if(L>.25) for(int i=0;i<4;i++){ float k=float(i), t=floor(uT*8.+k*.3); c+=mid*bolt(q,h(vec2(k,t))*6.283,h(vec2(t,k+3.))*20.,1.+L*3.)*L*L*.8*smoothstep(R0,R0+.15,r); }
    } else {
      float f1=exp(-b*4.5); c+=(hot*exp(-r*.55)*3.4+vec3(.1,.36,1.)*exp(-r*.13)*1.5)*f1+hot*exp(-b*1.5)*.5/(r*r*1.5+.12);
      // boule de plasma
      float R=8.5*(1.-exp(-b*1.35)), t=b*.7; vec2 w=q*(1.3/(1.+b*.55)); vec2 wr=vec2(fbm(w+t),fbm(w+9.-t));
      float n=fbm(w*1.4+wr*2.6), body=smoothstep(R,R*.25,r+(n-.5)*R*.9), fil=pow(1.-abs(n*2.-1.),6.), life=exp(-b*.85);
      c+=(deep*n*n*3.4+mid*fil*1.5+hot*pow(fil,3.)*1.4*exp(-b*1.2))*body*life*1.7;
      // rayons de lumière
      float an=atan(q.y,q.x), ray=ns(vec2(cos(an),sin(an))*9.+b*.6)*ns(vec2(cos(an),sin(an))*23.-b*.4);
      c+=mix(mid,hot,.4)*pow(ray,2.)*9.*exp(-r/(1.5+b*7.))*exp(-b*1.7);
      // ondes de choc : deux à plat, une face à l'écran
      float R1=17.*(1.-exp(-b*1.15)), b2=max(0.,b-.22), R2=12.*(1.-exp(-b2*1.2)), R3=13.*(1.-exp(-b*1.5));
      c+=(hot*ring(rd-R1,.1+b*.22)*2.2+mid*ring(rd-R1+.5+b*.5,.5+b*.8)*.9)*exp(-b*1.25);
      c+=mid*ring(rd-R2,.08+b2*.2)*1.6*exp(-b2*1.5)*step(.22,b);
      c+=mid*ring(r-R3,.05+b*.16)*1.1*exp(-b*1.8);
      // colonne de lumière et trait horizontal
      c+=(hot*exp(-abs(q.x)*(5.+b*9.))*1.8+mid*exp(-abs(q.x)*(1.6+b*2.))*.6)*exp(-b*1.7)*smoothstep(b*26.+.5,b*18.,abs(q.y));
      c+=mid*exp(-abs(q.y)*(9.+b*12.))*exp(-abs(q.x)*.12)*1.4*exp(-b*2.6);
      float z=exp(-b*1.5)*(1.-smoothstep(1.5,2.1,b));
      for(int i=0;i<6;i++){ float k=float(i), tt=floor(b*8.+k*.37); c+=mix(mid,hot,.35)*bolt(q,k*1.047+h(vec2(k,tt))*.9,h(vec2(tt,k+5.))*20.,min(9.,b*40.))*z*1.5; }
    }
    c=1.-exp(-c*1.15*uG); gl_FragColor=vec4(c,1.);
  }`;
  const FB = `precision mediump float; varying vec2 vQ; uniform sampler2D uTex; uniform float uT;
  void main(){ vec3 c=texture2D(uTex,vQ*.5+.5).rgb; c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+uT)*43758.5)-.5)/170.*step(.004,c.b); gl_FragColor=vec4(max(c,0.),1.); }`;
  // Volumes noirs qui cachent les triangles derrière eux (la map)
  const VO = `
  precision highp float; attribute vec3 aU,aAt,aS; attribute vec4 aK; uniform float uAspect,uScale,uT,uSize; uniform vec2 uRot,uOff;
  mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  void main(){ float d=uT-aK.z, f=clamp((d-.34)/.26,0.,1.), z=uSize*clamp((d-.3)/.1,0.,1.);   // aK : haut de la pièce, instant, hauteur de chute
    vec3 g=max(vec3(0.),aS/2.-.035)*aU*z; g.xz*=1.+(aK.xy-1.)*(aU.y+1.)/2.; vec3 p=aAt+g+vec3(0.,aK.w*(1.-f*f),0.); p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; p*=uScale;
    float w=10.-p.z; vec2 s=p.xy*2.2/w; s.x/=uAspect; s+=uOff; gl_Position=vec4(s*w,(w/15.-1.)*w,w); }`;
  const FO = `precision mediump float; void main(){ gl_FragColor=vec4(0.,0.,0.,1.); }`;
  // Le script Luau en texte net : chaque lettre apparaît quand ses triangles sont posés
  const VT = `
  precision highp float; attribute vec4 aS; uniform float uAspect,uScale; uniform vec2 uRot,uOff; varying vec2 vT;
  mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  void main(){ vT=aS.zw; vec3 p=vec3(aS.xy,0.); p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; p*=uScale;
    float w=10.-p.z; vec2 s=p.xy*2.2/w; s.x/=uAspect; s+=uOff; gl_Position=vec4(s*w,(w/15.-1.)*w,w); }`;
  const FT = `
  precision highp float; varying vec2 vT; uniform sampler2D uTex; uniform float uStart[${SCRIPT.length}]; uniform float uT,uCols,uLine,uBusy,uCrisp;
  void main(){ float k=floor(vT.y*${SCRIPT.length}.), st=0.; for(int i=0;i<${SCRIPT.length};i++) if(abs(float(i)-k)<.5) st=uStart[i];
    vec3 c=texture2D(uTex,vT,-.5).rgb; float lit=max(0.,1.-abs(k-uLine)), on=clamp((uT-(st+vT.x*uCols)*${TYPE.toFixed(2)})/.35,0.,1.);
    c=mix(c,vec3(max(c.r,max(c.g,c.b))),lit*uBusy*.75)*mix(1.,mix(.8,1.,lit),uBusy); gl_FragColor=vec4(c*on*uCrisp,1.); }`;
  // Le chemin de la section Luau : un courant de particules qui coule sous le skin au rythme de ses foulées
  const VL = `
  precision highp float; attribute vec4 aR; attribute float aE; uniform float uAspect,uScale,uDist,uRush,uSmear,uShow,uT,uDot; uniform vec2 uRot,uOff,uWay,uTilt; varying vec4 vC;
  mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  void main(){
    float r2=fract(aR.x*61.7+aR.w*7.3), r3=fract(aR.y*43.1+aR.z*17.9), fly=step(.86,aR.w);
    float d=uDist*(1.+fly*r2*.35), a=mod(aR.x*8.8-d,8.8)-4.4, w=a+d;
    // deux tiers des particules suivent des filets qui ondulent, les autres sont libres
    float k=floor(aR.y*13.), free=step(.66,aR.z);
    float b=mix((k/12.-.5)*1.9+sin(w*.9+k*1.7)*.09+(r3-.5)*.07,(aR.y+r3-1.)*1.5,free);
    float y=sin(w*1.3+b*2.4)*.035+fly*(.08+r3*.5)*(.6+.4*sin(uT*1.5+aR.y*40.));
    // sous le skin le sol s'allume, derrière lui les particules se soulèvent et s'écartent
    float wake=smoothstep(.1,-.5,a)*exp(a*.75)*exp(-b*b*3.)*uRush; y+=wake*r2*r2*(.5+r3)*1.1; b+=sign(b)*wake*.35*r2;
    float lit=exp(-(a*a*1.6+b*b*2.2));
    float len=.03+uSmear*(.35+r2*.9), side=smoothstep(1.45,.55,abs(b)), end=smoothstep(0.,1.9,4.3*uShow-abs(a));
    a+=aE*len; float z=a*uWay.y-b*uWay.x;
    vec3 p=vec3(a*uWay.x+b*uWay.y-.1,-3.2+y*uTilt.x-z*uTilt.y,y*uTilt.y+z*uTilt.x)*1.04; p.y+=.1;
    p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; p*=uScale;
    float q=10.-p.z; vec2 s=p.xy*2.2/q; s.x/=uAspect; s+=uOff; gl_Position=vec4(s*q,(q/15.-1.)*q,q);
    float big=pow(r3,6.); gl_PointSize=uDot*(10./q)*(1.6+r2*1.8+big*3.2+lit*1.2);
    vec3 c=mix(mix(vec3(.1,.3,1.),vec3(.2,.72,1.),r2),vec3(.85,.95,1.),max(step(.92,r3),lit*.35));
    vC=vec4(c*side*end*uShow*(.32+.46*r3+lit*.35),aE);
  }`;
  const FL = `precision mediump float; varying vec4 vC; uniform float uLines;
  void main(){ float k=1.;
    if(uLines>.5) k=(1.-vC.a)*(1.-vC.a)*uLines*.42;
    else { if(vC.a>.5) discard; vec2 q=gl_PointCoord*2.-1.; q.y+=.15; k=1.-smoothstep(.35,.62,max(abs(q.x)*.866+q.y*.5,-q.y)); }
    gl_FragColor=vec4(vC.rgb*k,1.); }`;
  /* Skin et objets : textures, lumière de contour, dissolution en triangles */
  const VM = `
  precision highp float;
  attribute vec3 aV,aN; attribute vec2 aT; attribute float aB;
  uniform mat4 uB[13]; uniform float uUnit,uAspect,uScale,uChrome; uniform vec2 uRot,uOff;
  varying vec3 vN,vP; varying vec2 vT;
  mat2 R(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
  void main(){
    mat4 m=uB[int(aB+.5)]; vP=aV*uUnit; vT=aT;
    vec3 p=(m*vec4(vP,1.)).xyz, n=mat3(m)*(aN+vec3(vP.xy*.3,0.)*step(.9,uChrome)*step(.5,abs(aN.z)));
    p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; n.xz=R(uRot.y)*n.xz; n.yz=R(uRot.x)*n.yz; p*=uScale; vN=n;
    float w=10.-p.z; vec2 s=p.xy*2.2/w; s.x/=uAspect; s+=uOff;
    gl_Position=vec4(s*w,(w/15.-1.)*w,w);
  }`;
  const FM = `
  precision highp float; varying vec3 vN,vP; varying vec2 vT; uniform sampler2D uTex; uniform vec4 uTint; uniform float uVis,uChrome,uOrder; uniform vec2 uSpan;
  // studio imaginaire reflété par le chrome : ciel bleu, horizon blanc, sol sombre, projecteur
  vec3 env(vec3 r){float y=r.y+.18*r.x;
    vec3 sky=mix(vec3(.62,.8,1.),vec3(.03,.1,.4),smoothstep(.02,.85,y)), gnd=mix(vec3(.01,.02,.06),vec3(.1,.28,.8),smoothstep(-.08,-.95,y));
    vec3 c=mix(gnd,sky,smoothstep(-.025,.025,y));
    c+=exp(-pow((y-.07)*8.,2.))*.75+exp(-pow((y-.55)*16.,2.))*.35;
    return c+smoothstep(.9,.96,dot(r,normalize(vec3(-.5,.6,.62))))*1.1;}
  float h(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
  float ns(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
  void main(){
    float e=1.; if(uVis<.999){ float d=ns(vP*7.)*.7+ns(vP*19.)*.3; d=mix(d,clamp((vP.y-uSpan.x)/(uSpan.y-uSpan.x)-step(vP.y,.78)*max(0.,abs(vP.x)-.55)*.7,0.,1.)*.72+d*.28,uOrder); e=d-(1.02-uVis*1.04); if(e<0.)discard; }
    vec4 t=texture2D(uTex,vT); vec3 c=mix(t.rgb,uTint.rgb,uTint.a); float glow=max(0.,t.a-.5)*2.*(1.-uTint.a);
    vec3 n=normalize(vN); if(!gl_FrontFacing)n=-n;
    float key=max(0.,dot(n,normalize(vec3(-.45,.7,.75)))), up=max(0.,-n.y), rim=pow(1.-clamp(n.z,0.,1.),2.4);
    vec3 col=c*(.34+key*.95)+c*glow*.9;
    col+=rim*(n.x<0.?vec3(.2,.42,1.):vec3(.2,.66,1.))*.75+up*vec3(.2,.42,1.)*.3+vec3(.02,.025,.05);
    if(uChrome>.1){vec3 r=reflect(vec3(0.,0.,-1.),n);vec3 m=env(r)*mix(vec3(1.),c,.8)*1.15+rim*vec3(.35,.6,1.)*.5;
      col=mix(m,c,max(1.-uChrome,.6*smoothstep(.9,.95,c.r)));}
    if(uVis<.999)col=mix(vec3(.66,.82,1.)*1.3,col,smoothstep(0.,.09,e));
    gl_FragColor=vec4(col,1.);
  }`;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  // Tous les programmes sont lancés d'abord et vérifiés à la fin : la carte graphique les prépare en même temps
  const made = [], program = (v, f, keep, mode = gl.INTERLEAVED_ATTRIBS) => {
    const p = gl.createProgram(), locs = {};
    const pair = [sh(gl.VERTEX_SHADER, v), sh(gl.FRAGMENT_SHADER, f)]; pair.forEach(x => gl.attachShader(p, x)); if (keep) gl.transformFeedbackVaryings(p, keep, mode); gl.linkProgram(p); made.push([p, pair]);
    return { p, loc: k => locs[k] ??= gl.getUniformLocation(p, k) };
  };
  const dots = program(VS, FS, ['oS', 'oG']), mesh = program(VM, FM), black = program(VO, FO), glow = program(VQ, FE), blit = program(VQ, FB), type = program(VT, FT), lane = program(VL, FL), hole = program(VQ, FH);
  const NONE = `#version 300 es
  precision mediump float; out vec4 o; void main(){ o=vec4(0.); }`;
  const LIVE = Object.values(STAGES).filter(s => s.anim);
  // Partition des sons (voir sound.js) : pour chaque animation, sa durée puis [instant, son, réglages]. Tout vient des durées ci-dessus, donc le son suit si on les change
  const SCORE = {
    cube: [STEP * EDITS.length, EDITS.map((e, n) => [n * STEP + .02, !e.sel ? 'none' : 'xyz'.includes(e.sel) ? 'slice' : e.ball === 1 ? 'round' : EDITS[n - 1].ball ? 'square' : e.sel === 'all' ? 'tuck' : 'pull', n])],
    map: [map.loop, [...map.marks, [BUILT - .3, 'chord'], [map.end, 'sink']]],
    vortex: [CYCLE, [[BOOM, 'boom'], ...Array.from({ length: 9 }, (_, n) => [BOOM + .12 + n / 9, 'spark', n])]],
    thumb: [G.end, [[G.pen, 'pen', G.ants - .1 - G.pen], [G.ants, 'pick'], [G.paint, 'brush', G.back - .25 - G.paint, 1], [G.back, 'brush', G.type - .2 - G.back, .6], [G.type, 'keys', G.scale - .15 - G.type, TITLES.map(w => w.length)], [G.scale + .15, 'grow', G.done - G.scale - .25], [G.done, 'chord'], [G.open, 'layers', 1], [G.shut, 'layers', -1], [G.shine, 'glint'], [G.wipe, 'sink']]],
    ui: [U.end, [...Array.from({ length: 10 }, (_, n) => [U.wire + .1 + n * .16, 'part', n]), [U.style, 'paint'], ...[-.1, .9, 1.8].map((d, n) => [U.hover + d, 'over', n]), [U.buy + .1, 'pick'], [U.pay + .15, 'coin'], [U.xp, 'level'], [U.grab, 'pick'], [U.grab + .1, 'fold', U.phone - U.grab, -1], [U.back, 'fold', U.wide - U.back, 1], [U.wide, 'pick'], [U.out, 'sink']]],
    code: [L.end, [[L.write + .75, 'keys', TYPE, [17]], [L.hero, 'line', 0], [L.hum, 'line', 1], ...SPEEDS.map((_, n) => [L.loop + n, 'faster', n, SPEEDS.length - 1]), [L.dust, 'dust'], [L.back, 'rebuild']]]
  }, scene = {};
  for (const x of LIVE) x.calc = program(CALC(x.gpu.n) + x.gpu.glsl, NONE, x.gpu.free ? ['oP', 'oC', 'oF'] : ['oP', 'oC'], gl.SEPARATE_ATTRIBS);
  for (const [p, pair] of made) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error([gl.getProgramInfoLog(p), ...pair.map(x => gl.getShaderInfoLog(x))].join(' '));
  let cur; const use = (pr, vao) => { cur = pr; gl.useProgram(pr.p); gl.bindVertexArray(vao); };
  const u1 = (k, v) => gl.uniform1f(cur.loc(k), v), u2 = (k, a, b) => gl.uniform2f(cur.loc(k), a, b);
  const uBones = (m, k = 'uB[0]') => gl.uniformMatrix4fv(cur.loc(k), false, m);
  gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

  const buf = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const bind = (name, b, n) => { const l = gl.getAttribLocation(dots.p, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); };
  const vDots = gl.createVertexArray(); gl.bindVertexArray(vDots);
  bind('aR', buf(new Float32Array(N * 4).map(rnd)), 4); bind('aP', buf(part), 1); bind('aI', buf(new Float32Array(N).map((_, i) => i < M ? i : -1)), 1);
  for (const s of Object.values(STAGES)) { s.bp = buf(s.p); s.bc = buf(s.c); }

  // Prépare les données de chaque forme animée, puis run : la carte graphique écrit places et couleurs directement dans les tampons de la forme
  const link = (x, name, b, n, stride = 0, off = 0) => { const l = gl.getAttribLocation(x.calc.p, name); if (l < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, stride, off); };
  const tfCalc = gl.createTransformFeedback(); let bones0;
  for (const x of LIVE) {
    const g = x.gpu, b = buf(g.data); x.vao = gl.createVertexArray(); gl.bindVertexArray(x.vao);
    for (let k = 0; k < g.n; k++) link(x, 'a' + k, b, 4, g.n * 16, k * 16);
    if (g.sets) g.bufs = g.sets.map(buf); if (g.free) { g.keep = [0, 1].map(() => buf(new Float32Array(M * 4))); g.flip = 0; }
    if (g.rows) { bones0 = gl.createBuffer(); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, bones0); gl.bufferData(gl.UNIFORM_BUFFER, g.rows * 4, gl.DYNAMIC_DRAW); gl.uniformBlockBinding(x.calc.p, gl.getUniformBlockIndex(x.calc.p, 'Pose'), 0); }
    delete g.data; delete g.sets;
  }
  const run = (x, u, n) => {
    const g = x.gpu; use(x.calc, x.vao);
    for (const k in u) {
      const v = u[k]; if (k === 'set' || k === 'rows') continue; const l = cur.loc(k); if (!l) continue;
      if (v.v) gl.uniform4fv(l, v.v); else if (v instanceof Float32Array) gl.uniform1fv(l, v); else if (Array.isArray(v)) gl['uniform' + v.length + 'fv'](l, v); else gl.uniform1f(l, +v);
    }
    if (u.rows) { gl.bindBuffer(gl.UNIFORM_BUFFER, bones0); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, u.rows); }
    if (g.bufs) link(x, 'aS', g.bufs[u.set], 3); if (g.free) link(x, 'aF', g.keep[g.flip], 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tfCalc); const out = [x.bp, x.bc]; if (g.free) out.push(g.keep[g.flip = 1 - g.flip]);
    out.forEach((b, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, b)); gl.enable(gl.RASTERIZER_DISCARD); gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, n); gl.endTransformFeedback(); gl.disable(gl.RASTERIZER_DISCARD);
    out.forEach((_, k) => gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, k, null)); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
  };
  for (const x of LIVE) run(x, x.anim(0), M);   // première position, et la carte graphique est prête avant qu'on arrive sur la section

  const quad = buf(new Float32Array([-1, -1, 3, -1, -1, 3])), vQuad = [glow, blit, hole].map(pr => {
    const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    const l = gl.getAttribLocation(pr.p, 'aQ'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); return v;
  });
  const lightTex = gl.createTexture(), lightBuf = gl.createFramebuffer(); let lw = 1, lh = 1;
  const vBlack = gl.createVertexArray(); gl.bindVertexArray(vBlack);
  buf(STAGES.map.solid); [['aU', 3, 0], ['aAt', 3, 12], ['aS', 3, 24], ['aK', 4, 36]].forEach(([n, k, o]) => { const l = gl.getAttribLocation(black.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 52, o); });

  const vType = gl.createVertexArray(); gl.bindVertexArray(vType); buf(STAGES.code.sheet);
  { const l = gl.getAttribLocation(type.p, 'aS'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 0, 0); }
  gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, STAGES.code.page); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.activeTexture(gl.TEXTURE0);

  const vLane = gl.createVertexArray(); gl.bindVertexArray(vLane); buf(STAGES.code.path);
  [['aR', 4, 0], ['aE', 1, 16]].forEach(([n, k, off]) => { const l = gl.getAttribLocation(lane.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 20, off); });

  const vMesh = gl.createVertexArray(); gl.bindVertexArray(vMesh);
  buf(F.verts);
  [['aV', 3, gl.SHORT, false, 0], ['aB', 1, gl.UNSIGNED_SHORT, false, 6], ['aN', 3, gl.BYTE, true, 8], ['aT', 2, gl.UNSIGNED_SHORT, true, 12]].forEach(([n, k, type, norm, off]) => {
    const l = gl.getAttribLocation(mesh.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, type, norm, 16, off);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, F.index, gl.STATIC_DRAW);
  let ready = false; const img = new Image();
  img.onload = () => {
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); ready = true;
  };
  img.src = F.D.atlas;

  let wide = 24;   // largeur du décor flottant : resserrée quand l'écran est en hauteur, sinon les trois quarts sont hors écran
  const state = { power, intro: 0, break: 0, pulse: 0, drift: 0, mouse: [9, 9], look: [0, 0], vel: 0, still: false, grab: null };
  let W, H, VH, dpr, sharp = 1;   // H : hauteur du dessin (barre d'adresse repliée), VH : hauteur visible
  const resize = () => {
    const d = Math.max(Math.min(devicePixelRatio || 1, 2) * sharp, .75), h = canvas.clientHeight || innerHeight; VH = innerHeight;
    if (W === innerWidth && H === h && dpr === d) return;   // la barre d'adresse du téléphone bouge : rien à refaire
    dpr = d; W = innerWidth; H = h; state.tall = H;
    canvas.width = W * dpr; canvas.height = H * dpr; gl.viewport(0, 0, canvas.width, canvas.height);
    wide = small && W < H ? 13 : 24;
    const q = small ? .5 * sharp : Math.min(.7, 1000 / W); lw = Math.ceil(W * q); lh = Math.ceil(H * q);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lightTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lightBuf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, lightTex, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.activeTexture(gl.TEXTURE0);
  };
  addEventListener('resize', resize); resize();

  let stages = [], p = 0, fall = 0, walk = 0, last = 0, seg = -1, spinT = 0, wrapN = 0, wrapSeg = -1, wasRest = true, boomed = false, warp = null, drift = 0, driftOff = 0;
  LIVE.forEach(s => { s.clock = s.idle = 0; }); let stamp = 0, zone = '';
  const sm = [9, 9], lk = [0, 0], mix = (a, b, t) => a + (b - a) * t;

  /* ---------- Appui long dans le vide : un mini trou noir avale les triangles du site, puis souffle tout quand on relâche ---------- */
  // full : secondes pour tout avaler, size : rayon du trou vide et plein, force : souffle après un appui bref et à pleine charge
  const HOLE = { full: 20, size: [.024, .085], force: [.3, 1] };
  const pit = (() => {
    const state2 = [0, 1].map(() => buf(new Float32Array(N * 7))), tf = gl.createTransformFeedback(), c = [0, 0], move = [0, 0], me = { live: false, eat: 0, calm: 0, blow: 0, at: [0, 0] };
    let phase = 0, held = 0, close = 0, spin = 0, since = 9, force = 0, ev = 0, turn = 0, size = 0, pop = 0, eff = 0, step = 0;
    const u4 = (k, ...v) => gl.uniform4f(cur.loc(k), ...v), ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    me.step = (dt, asp) => {
      const m = state.grab, fit = Math.min(1, .45 + asp * .4); since += dt; step = dt;
      if (m && phase !== 1) { if (!phase) { held = 0; c[0] = m[0] * asp; c[1] = m[1]; if (!me.live) ev = 1; } phase = 1; me.live = true; }
      if (!m && phase === 1) { phase = 2; close = 0; }
      if (!me.live) { state.charge = -1; return; }
      move[0] = move[1] = 0; if (m) { move[0] = m[0] * asp - c[0]; move[1] = m[1] - c[1]; c[0] += move[0]; c[1] += move[1]; }
      if (phase === 1) held += dt;
      eff = phase ? Math.pow(Math.min(1, held / HOLE.full), .75) : 0; pop = 1 - Math.pow(1 - Math.min(1, held / .4), 3); spin += dt * (1 + eff * .4);
      state.charge = phase === 1 ? eff : -1;   // suivi par le son
      let squash = 1; if (phase === 2) { close += dt; squash = Math.max(0, 1 - close / .14); }   // il s'effondre juste avant d'exploser
      size = phase ? mix(HOLE.size[0], HOLE.size[1], Math.pow(eff, .7)) * fit * pop * squash * squash : 0;
      if (phase === 2 && close >= .14) {
        phase = 0; since = 0; ev = 2; me.at = [...c]; force = mix(HOLE.force[0], HOLE.force[1], Math.pow(eff, .55)); state.gust = [c[0] / asp, c[1], force]; state.onBang?.(c[0] / asp, c[1], force);
      }
      // eat : ce qui a disparu du décor (skin, lumières). calm : la chute s'arrête tant que tout n'est pas revenu
      if (phase) { me.eat = mix(me.eat, Math.max(me.eat, eff), 1 - Math.exp(-dt * 6)); me.calm = mix(me.calm, 1, 1 - Math.exp(-dt * 4)); }
      else { if (since > 1.8) me.eat *= Math.exp(-dt * 2.2 * ss(1.8, 3.4, since)); if (since > 3.6) me.calm *= Math.exp(-dt * 2.4); if (since > 5.4) { me.live = false; me.eat = me.calm = 0; } }
      me.blow = since < 4 ? (1 - Math.exp(-since * 3.2)) * (1 - ss(.9, 3, since)) * force : 0;
    };
    const read = () => { gl.bindBuffer(gl.ARRAY_BUFFER, state2[turn]); [['aS', 4, 0], ['aG', 3, 16]].forEach(([n, k, o]) => { const l = gl.getAttribLocation(dots.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 28, o); }); gl.bindBuffer(gl.ARRAY_BUFFER, null); };
    // Les triangles animés gardés par power, puis ceux d'ambiance, rangés à la fin des tampons
    const both = out => { for (const [from, n] of [[0, live], [M, AMB]]) {
      if (out) { gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out, from * 28, n * 28); gl.beginTransformFeedback(gl.POINTS); }
      gl.drawArrays(gl.POINTS, from, n); if (out) gl.endTransformFeedback();
    } };
    // Dessine tous les triangles ; le nouvel état de chacun est écrit en même temps dans l'autre tampon
    me.points = asp => {
      read(); u4('uSim', step, ev === 2 ? force : eff, ev, me.live ? 1 : 0); u4('uHole', c[0], c[1], size, spin); u2('uMove', ...move); u1('uFront', phase ? 1 : 0);
      if (!me.live) return both();
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf); both(state2[1 - turn]);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); turn = 1 - turn; ev = 0;
      const flash = since < 1.8 ? since : -1;
      if (size || flash >= 0) {
        gl.disable(gl.DEPTH_TEST); use(hole, vQuad[2]); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        u1('uAspect', asp); u1('uSize', size); u1('uGlow', pop); u2('uAt', c[0] / asp, c[1]); u1('uB', flash); u1('uForce', force); u2('uFrom', me.at[0] / asp, me.at[1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3); gl.blendFunc(gl.ONE, gl.ONE);
        if (phase) { use(dots, vDots); read(); u4('uSim', 0, eff, 0, 1); u2('uMove', 0, 0); u1('uFront', 2); both(); }   // l'avant du disque passe devant le trou
        gl.enable(gl.DEPTH_TEST);
      }
    };
    return me;
  })();

  const frame = time => {
    const dt = Math.min(.05, time - last || .016); last = time;
    const now = performance.now(); if (state.intro >= 1 && !state.still) power.tick(now - stamp, zone); stamp = now;
    if (sharp !== power.sharp) { sharp = power.sharp; resize(); }
    // Le nombre de triangles glisse vers le réglage : vite pour baisser, doucement pour monter. Pendant le trou noir il ne peut que baisser
    { const goal = power.share, was = live; if (goal < flow || !pit.live) flow += (goal - flow) * (1 - Math.exp(-dt * (goal < flow ? 5 : 1.6))); if (Math.abs(goal - flow) < .002) flow = goal;
      live = Math.min(M, Math.ceil(flow * (M + BAND))); if (live > was) for (const x of LIVE) x.idle = 0; }
    // Chaque frontière entre deux sections fait avancer la transformation
    // from, span : début et longueur de la transformation, en hauteurs d'écran. Plus courte sur mobile, où les sections sont plus petites
    let target = 0; const [from, span] = W < 900 ? [.88, .66] : [.95, .8];
    for (let i = 1; i < stages.length; i++) {
      const late = W < 900 && stages[i - 1].name === 'code' ? .11 : 0;   // sur mobile, le script Luau reste net plus longtemps avant de se décomposer
      target += Math.min(1, Math.max(0, (VH * (from - late) - stages[i].el.getBoundingClientRect().top) / (VH * (span - late * .6))));
    }
    let ia, ib, k;
    if (warp?.go && warp.to < 0) { warp.to = Math.round(target); warp.t0 = time; if (warp.to === warp.from) warp = null; }
    // Pendant un saut, les triangles d'ambiance restent où ils sont, même si la galerie change leur décalage
    if (warp) driftOff = drift - state.drift; else drift = state.drift + driftOff;
    const jump = warp && warp.to >= 0;
    if (jump) {
      // Saut d'un lien : les particules passent directement de la forme de départ à celle d'arrivée
      k = Math.min(1, (time - warp.t0) / warp.dur); ia = warp.from; ib = warp.to;
      if (k >= 1) { p = warp.to; warp = null; }
    } else {
      // Avant un saut, la forme en cours finit de se poser ; sinon elle suit le scroll
      p = state.still ? Math.round(target) : warp ? mix(p, warp.from, 1 - Math.exp(-dt * 14)) : mix(p, target, 1 - Math.exp(-dt * 7));
      ia = Math.min(stages.length - 2, Math.floor(p + 1e-4)); ib = ia + 1; k = Math.min(1, Math.max(0, p - ia));
    }
    const i = ia * 64 + ib, e = k * k * (3 - 2 * k);
    const A = STAGES[stages[ia].name], B = STAGES[stages[ib].name];
    if (seg !== i) { gl.bindVertexArray(vDots); seg = i; bind('aA', A.bp, 3); bind('aB', B.bp, 3); bind('aCA', A.bc, 3); bind('aCB', B.bc, 3); }

    // Le cube se modèle, la map se construit, la galaxie explose : chacun repart du début à chaque arrivée sur sa section
    for (const x of LIVE) {
      if (A !== x && B !== x) { x.clock = x.idle = 0; continue; }
      if (state.still) x.clock = x.rest; else if (A === x || e > .75) x.clock += dt; else x.clock = 0;
      { const q = Math.min(1, Math.max(0, A === x ? 1 - k / .15 : (k - .85) / .15)); x.near = q * q * (3 - 2 * q); }   // part de la section à l'écran
      if (x.clock) x.idle = 0; else if (++x.idle > 2) continue;   // forme encore à l'arrêt : déjà calculée
      run(x, x.anim(x.clock), live);
    }

    { const x = k < .5 ? ia : ib; zone = STAGES[stages[x].name].anim ? stages[x].name : '';
      const s = STAGES[zone]; state.scene = s ? Object.assign(scene, { name: zone, t: s.clock, near: s.near, x: W < 900 ? 0 : s.x, load: s.hush ? -1 : s.load || -1, stride: s.stride || 0 }) : null; }

    // Plus on défile vite, plus la chute accélère
    const spd = Math.min(1, Math.abs(state.vel) / 22);
    walk = mix(walk, spd * .85, 1 - Math.exp(-dt * 6));
    const falls = (A.fall ? 1 - e : 0) + (B.fall ? e : 0); if (!state.still) fall += dt * falls * (2.6 + walk * 12) * (1 - pit.calm);
    // Horloge des formes qui tournent : elle n'avance que sur une section qui tourne
    if (!state.still) spinT += dt * ((A.spin ? 1 - e : 0) + (B.spin ? e : 0));
    for (const j of [0, 1]) { sm[j] = mix(sm[j], state.mouse[j], 1 - Math.exp(-dt * 12)); lk[j] = mix(lk[j], state.look[j], 1 - Math.exp(-dt * 4)); }

    const asp = W / H, mob = W < 900, t = state.still ? 4 : time;
    pit.step(dt, asp); const left = 1 - pit.eat, blow = pit.blow;
    // Script Luau sur mobile : le plus large possible, toujours sous le menu (72 px) et au-dessus du titre
    const page = Math.min(W * 1.18, (Math.max(VH, 680) - 285) / .885, (VH - 80) / .885, 620);
    const ox = s => mob ? 0 : s.x, oy = s => mob && !s.fixed ? s === STAGES.code ? 1 - 2 * (76 + page * .423) / H : .42 : s.y * .1;
    const sc = s => s.fixed ? 1 : mob && s === STAGES.code ? page / H : s.s * (mob ? Math.min(.62, asp * (s.av ? .95 : 1.05) * (s.m || 1)) : Math.min(1, asp / 1.65));
    const ry = s => s.ry - (s.fixed ? lk[0] * .06 : lk[0] * .45) + (s.fixed ? 0 : s.spin ? spinT * s.spin + (s.phase || 0) : Math.sin(t * .4) * .12);
    const al = s => s.a * (mob && s === STAGES.scatter ? .65 : 1);   // fond de la galerie plus discret sur téléphone

    // Le vrai skin apparaît quand les triangles l'ont formé, et se dissout en quittant la section
    const st = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const whole = !ready ? 0 : Math.min(st((state.intro - .62) / .38), Math.max(A.av ? 1 - st(k / .34) : 0, B.av ? st((k - .62) / .38) : 0)), vis = whole * left;   // whole : les objets, vis : le skin, que le trou noir avale
    const pose = s => s.av ? F.pose(t, s.wave, 1 + walk * 1.6, state.break, lk).slice() : null, bA = pose(A), bB = pose(B);
    // De l'accueil au contact, le skin est des deux côtés : chacun garde sa pose
    const [body, bones] = A.av && (!B.av || k < .5) ? [A, bA] : [B, bB];
    const fine = s => small && !s.fixed && s !== STAGES.scatter ? Math.pow(Math.min(1, sc(s) * H / (s.s * 860)), .8) : 1;   // taille de la forme par rapport à un écran d'ordinateur
    const scale = mix(sc(A), sc(B), e), off = [mix(ox(A), ox(B), e), mix(oy(A), oy(B), e)], rot = [mix(A.rx, B.rx, e) - lk[1] * .12, 0];
    // Rotation entre deux sections : le plus court chemin plus les tours voulus (turns), jamais le cumul depuis l'ouverture de la page
    let rA = ry(A); const rB = ry(B), TAU = Math.PI * 2;
    // On choisit le nombre de tours entiers le plus proche de turns, dans le sens où la forme tourne déjà
    const want = A.turns && A !== B && !jump ? (B.spin ? Math.sign(B.spin) : A.spin ? Math.sign(A.spin) : A.dir || -1) * A.turns * TAU : 0;
    const rest = k < 1e-3 || k > 1 - 1e-3;
    const enter = !rest && (wrapSeg !== i || wasRest);
    if (wrapSeg !== i || rest) wrapN = Math.round((want - (rB - rA)) / TAU);
    if (enter && A.sym && (k < .05 || k > .95)) {
      // On commence à défiler : la galaxie (3 bras identiques) se recale sur une position qui lui ressemble exactement, pour viser turns au plus juste
      const P = TAU / A.sym, m = Math.round((rB - rA + wrapN * TAU - want) / P);
      A.phase = (A.phase || 0) + m * P; rA += m * P;
    }
    wrapSeg = i; wasRest = rest;
    rot[1] = rA + (rB - rA + wrapN * TAU) * e;

    // Effet VFX : part de lumière à l'écran, secousse, et signal envoyé à la page au moment de l'explosion
    const Vx = STAGES.vortex, lum = A === Vx ? 1 - st(k / .45) : B === Vx ? st((k - .6) / .4) : 0, blast = lum > 0 ? Vx.blast : -1;
    if (blast > 0 && blast < 2.5 && !state.still) { const m = lum * Math.exp(-blast * 2.6) * .055; off[0] += Math.sin(time * 71) * m * .6; off[1] += Math.sin(time * 83 + 1) * m; }
    if (blast >= 0 && !boomed && lum > .5) state.onBoom?.(); boomed = blast >= 0;

    // Le souffle emporte aussi le skin et la scène Luau, puis les ramène
    let offR = off; if (blow > .001) { const dx = off[0] * asp - pit.at[0], dy = off[1] - pit.at[1], d = Math.hypot(dx, dy) + .001; offR = [off[0] + dx / d * blow * .7 / asp, off[1] + dy / d * blow * .7]; }
    gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (whole > 0) {
      const part = ([from, n]) => gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, from * 2), tint = c => gl.uniform4f(cur.loc('uTint'), ...c);
      gl.disable(gl.BLEND); use(mesh, vMesh);
      u1('uUnit', 1 / unit); u1('uAspect', asp); u1('uScale', scale); u1('uVis', vis); u2('uOff', ...offR); u2('uRot', ...rot);
      uBones(bones); u1('uOrder', 0); u1('uChrome', 0); tint([0, 0, 0, 0]); part(F.D.ranges.skin);
      if (body.fall) {
        const un = 10 / 2.2 / scale;
        if (state.gust) { F.blast([(state.gust[0] - off[0]) * asp * un, (state.gust[1] - off[1]) * un], state.gust[2]); }
        F.update(state.still ? 0 : dt, t, 1 + walk * 6, [(sm[0] - off[0]) * asp * un, (sm[1] - off[1]) * un]);
        u2('uRot', -lk[1] * .06, -lk[0] * .1);
        u1('uVis', whole); u2('uOff', ...off);
        for (const o of F.props) { uBones(o.m); tint(o.tint); u1('uChrome', o.chrome); part(F.D.ranges[o.kind]); }
      }
    }

    state.gust = null;

    // Section Luau : le skin court sur place, puis se désintègre dans l'ordre choisi
    const Rn = STAGES.code, seen = !ready || !Rn.show ? 0 : Math.min(Rn.show, A === Rn ? 1 - st(k / .34) : B === Rn ? st((k - .62) / .38) : 0) * left;
    if (seen > 0) {
      gl.disable(gl.BLEND); use(mesh, vMesh); u1('uUnit', 1 / unit); u1('uAspect', asp); u1('uScale', scale); u1('uVis', seen); u2('uOff', ...offR); u2('uRot', ...rot);
      uBones(Rn.bones); u1('uOrder', Rn.gone); u2('uSpan', Rn.low, Rn.high); u1('uChrome', 0); gl.uniform4f(cur.loc('uTint'), 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, F.D.ranges.skin[1], gl.UNSIGNED_SHORT, F.D.ranges.skin[0] * 2);
      gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); gl.depthMask(false);
      if (Rn.leg.a > .01) { gl.depthMask(true); gl.colorMask(false, false, false, false); gl.frontFace(gl.CW); u1('uVis', seen); uBones(Rn.leg.bones); const leg = () => gl.drawElements(gl.TRIANGLES, F.D.ranges.skin[1], gl.UNSIGNED_SHORT, F.D.ranges.skin[0] * 2); leg(); gl.colorMask(true, true, true, true); gl.depthMask(false); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); gl.blendColor(0, 0, 0, Rn.leg.a); leg(); gl.frontFace(gl.CCW); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); }
      for (const g of Rn.ghosts) if (g.a > .01) { gl.blendColor(0, 0, 0, g.a); u1('uVis', Math.min(1, seen / Math.max(.01, Rn.show)) * g.vis); uBones(g.bones); gl.drawElements(gl.TRIANGLES, F.D.ranges.skin[1], gl.UNSIGNED_SHORT, F.D.ranges.skin[0] * 2); }
      gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE);
    }

    if ((A === Rn || B === Rn) && Rn.road * Rn.near > .003) {
      gl.enable(gl.BLEND); gl.depthMask(false); use(lane, vLane); u1('uAspect', asp); u1('uScale', scale); u2('uOff', ...offR); u2('uRot', ...rot);
      u1('uDist', Rn.dist); u1('uRush', Rn.rush); u1('uSmear', Rn.smear); u1('uShow', Rn.road * Rn.near * left); u1('uT', t % 600); u2('uWay', ...Rn.way); u2('uTilt', ...Rn.tilt); u1('uDot', dpr * Math.max(.8, scale));
      const n = Math.round(Rn.path.length / 10 * flow) * 2; u1('uLines', 0); gl.drawArrays(gl.POINTS, 0, n); u1('uLines', 1); gl.drawArrays(gl.LINES, 0, n); gl.depthMask(true);
    }

    // Dès que la map se transforme, ses volumes rétrécissent et laissent passer les triangles
    const Mp = STAGES.map, full = (A === Mp ? 1 - st(k / .12) : B === Mp ? st((k - .85) / .15) : 0) * Math.max(0, 1 - pit.eat * 4) * (1 - Math.min(1, blow * 4));
    if (full > 0) {
      const mt = Mp.clock % Mp.loop; gl.disable(gl.BLEND); use(black, vBlack); u1('uT', mt); u1('uSize', full * (1 - Math.min(1, Math.max(0, (mt - Mp.end) / .4))));
      u1('uAspect', asp); u1('uScale', scale); u2('uOff', ...off); u2('uRot', ...rot); gl.drawArrays(gl.TRIANGLES, 0, Mp.solid.length / 13);
    }

    if (lum > .004) {
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, lightBuf); gl.viewport(0, 0, lw, lh); use(glow, vQuad[0]);
      u1('uT', t % 600); u1('uAspect', asp); u1('uScale', scale); u1('uLoad', Vx.load); u1('uHush', Vx.hush); u1('uB', Vx.blast); u1('uG', lum * left); u1('uTurn', rot[1]); u2('uOff', ...off); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height); gl.enable(gl.BLEND); use(blit, vQuad[1]);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, lightTex); gl.uniform1i(cur.loc('uTex'), 1); u1('uT', t % 10); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
      gl.enable(gl.DEPTH_TEST);
    }

    gl.depthMask(false); gl.enable(gl.BLEND); use(dots, vDots);
    gl.uniform4f(cur.loc('uBlow'), off[0] * asp * 4.55, off[1] * 4.55, Math.max(0, blast), blast > 0 ? lum * (1 - st((blast - 3) / 2)) : 0);
    if (bA) uBones(bA); if (bB) uBones(bB, 'uB2[0]');
    u1('uT', t); u1('uMix', k); u1('uIntro', state.intro); u1('uBreak', state.break); u1('uPulse', state.pulse + (A.kick || 0) * (1 - e) + (B.kick || 0) * e); u1('uPx', dpr * mix(A.px || 1, B.px || 1, e) * Math.pow(flow, -.25)); u1('uJit', mix(A.jit ?? 1, B.jit ?? 1, e)); u1('uLine', dpr);
    u1('uAspect', asp); u1('uDrift', drift); u1('uWide', wide); u1('uLive', flow * (M + BAND)); u1('uFine', mix(fine(A), fine(B), e)); u1('uVis', vis); u1('uFall', fall); u1('uWind', A.av && B.av ? mix(A.fall ? 1 : .3, B.fall ? 1 : .3, e) : A.fall || B.fall ? 1 : .3);
    u2('uAv', A.av, B.av); u2('uWob', A.wob, B.wob); u2('uMouse', sm[0], sm[1]);
    u1('uScale', scale); u1('uAlpha', mix(al(A), al(B), e) * (small ? 1 : Math.pow(flow, -.2))); u1('uLift', Math.min(2.6, Math.max(1, .75 / mix(al(A), al(B), e)))); u2('uOff', ...off); u2('uRot', ...rot);
    pit.points(asp);

    if ((A === Rn || B === Rn) && Rn.crisp > 0 && Rn.t > 0) {
      gl.disable(gl.DEPTH_TEST); use(type, vType); gl.uniform1i(cur.loc('uTex'), 2); gl.uniform1fv(cur.loc('uStart[0]'), Rn.starts);
      u1('uAspect', asp); u1('uScale', scale); u2('uOff', ...offR); u2('uRot', ...rot); u1('uT', Rn.t); u1('uCols', Rn.cols); u1('uLine', Rn.line); u1('uBusy', Rn.busy); u1('uCrisp', Rn.crisp * state.intro * left);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.enable(gl.DEPTH_TEST);
    }
  };

  return {
    state, frame, score: SCORE,
    setStages: els => { stages = els.map(el => ({ el, name: el.dataset.stage })); },
    stage: () => stages[Math.round(p)]?.name, index: () => Math.round(p),
    // Saut d'un lien : hold() pose la forme en cours, warp() la transforme en celle de la section où l'on vient d'arriver
    hold: () => { if (!state.still) warp = { from: Math.round(p), to: -1 }; },
    warp: dur => { if (warp) { warp.go = true; warp.dur = dur; } },
    center: () => [W < 900 ? .5 : .75, W < 900 ? .3 : .5]
  };
})();
