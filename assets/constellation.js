/* Constellation : un seul nuage de triangles qui change de forme au scroll. */
window.Constellation = (() => {
  const canvas = document.getElementById('constellation');
  const F = window.Figure, gl = F && canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;

  const small = innerWidth < 900;
  const N = small ? 5200 : 11000;
  const AMB = Math.round(N * .05);           // triangles d'ambiance, toujours dispersés
  const M = N - AMB;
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

  // point sur une boîte, avec une préférence pour les arêtes
  const onBox = ([x, y, z], [w, h, d], edge = .6) => {
    const u = [rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1], a = rnd() * 3 | 0;
    if (rnd() < edge) { u[(a + 1) % 3] = sgn(); u[(a + 2) % 3] = sgn(); } else u[a] = sgn();
    return [x + u[0] * w / 2, y + u[1] * h / 2, z + u[2] * d / 2];
  };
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

  // Suzanne, la mascotte de Blender
  const suzanne = shape(i => {
    const q = [0, 1, 2].map(k => F.suzanne[i * 4 + k] / 5000 * 2.35);
    return [[q[0], q[1] + .2, q[2]], F.suzanne[i * 4 + 3] ? C.white : tint(Math.abs(q[0]) > 2 ? C.magenta : q[1] > 1.25 ? C.iris : C.amber, .9)];
  });

  // Trou noir : horizon, anneau de lumière et disque en spirale
  const vortex = shape(i => {
    const r = rnd();
    if (r < .16) { const a = rnd() * 6.283, q = 1.12 + rnd() * .07, b = (rnd() - .5) * .9; return [[Math.cos(a) * Math.cos(b) * q, Math.sin(b) * q, Math.sin(a) * Math.cos(b) * q], rnd() < .5 ? C.white : C.amber]; }
    const arm = (rnd() * 3 | 0) * 2.094, d = Math.pow(rnd(), 1.5), q = 1.35 + d * 2.5, a = arm + d * 4.6 + (rnd() - .5) * (r < .72 ? .45 : 6.28);
    return [[Math.cos(a) * q, (rnd() - .5) * (.1 + d * .25), Math.sin(a) * q], tint(d < .22 ? C.amber : d < .5 ? C.magenta : C.iris, .84)];
  });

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

  const code = raster(x => {
    stroke(x, V, 30, [[100, 65], [35, 135], [100, 205]]);
    stroke(x, A, 30, [[208, 45], [152, 225]]);
    stroke(x, T, 30, [[260, 65], [325, 135], [260, 205]]);
  }, 1.1);
  // GFX : une miniature de jeu. Cadre 16:9, rayons, titre en gros et Zari qui sort de l'image
  const thumb = (() => {
    const W = 6.5, H = 3.66, G = .09, seen = new Set(), key = (x, y) => Math.round(x / G) + ',' + Math.round(y / G);
    const cv = document.createElement('canvas'); cv.width = 520; cv.height = 110;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.font = 'italic 900 112px Inter, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('UPDATE', 260, 60, 500);
    const d = x.getImageData(0, 0, 520, 110).data, on = (i, j) => d[(j * 520 + i) * 4 + 3] > 127, ink = [], rim = [], TY = -1.22, S = 92;
    for (let j = 2; j < 108; j++) for (let i = 2; i < 518; i++) if (on(i, j)) { const p = [(i - 260) / S, TY - (j - 55) / S]; ink.push(p); if (!on(i - 2, j) || !on(i + 2, j) || !on(i, j - 2) || !on(i, j + 2)) rim.push(p); }
    for (const p of ink) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) seen.add(key(p[0] + a * G, p[1] + b * G));
    const body = [];
    for (let i = 0; i < F.D.np; i++) {
      const q = [0, 1, 2].map(k => F.points[i * 3 + k] / F.D.unit);
      const X = q[0] * 1.25 + .1, Y = q[1] * 1.25 - .95; if (Y < -H / 2 + .05 || seen.has(key(X, Y))) continue;
      body.push([[X, Y, q[2] * 1.25 + .55], [0, 1, 2].map(k => F.colors[i * 4 + k] / 255)]);
    }
    for (const [p] of body) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) seen.add(key(p[0] + a * G, p[1] + b * G));
    const pick = l => l[rnd() * l.length | 0];
    return shape(() => {
      const r = rnd();
      if (r < .44) return pick(body);
      if (r < .66) { const p = pick(rnd() < .7 ? rim : ink); return [[p[0], p[1], .95 + (rnd() - .5) * .12], rnd() < .85 ? C.white : C.amber]; }
      if (r < .8) { const s = rnd() * (W + H) * 2, o = (rnd() - .5) * .09; const [X, Y] = s < W * 2 ? [s % W - W / 2, (s < W ? 1 : -1) * H / 2 + o] : [(s - W * 2 < H ? 1 : -1) * W / 2 + o, (s - W * 2) % H - H / 2]; return [[X, Y, (rnd() - .5) * .2], C.iris]; }
      for (let n = 0; n < 60; n++) {              // rayons derrière le personnage
        const a = (rnd() * 18 | 0) * .349 + (rnd() - .5) * .15, q = .6 + rnd() * 3.6, X = Math.cos(a) * q, Y = Math.sin(a) * q + .3;
        if (Math.abs(X) < W / 2 - .1 && Math.abs(Y) < H / 2 - .1 && !seen.has(key(X, Y))) return [[X, Y, -.35], rnd() < .7 ? C.blue : C.teal];
      }
      return [[W / 2, H / 2, 0], C.iris];
    });
  })();
  const ui = raster(x => {
    stroke(x, V, 8, [[30, 30], [330, 30], [330, 235], [30, 235], [30, 30]]); stroke(x, V, 6, [[30, 68], [330, 68]]);
    dot(x, P, 50, 50, 7); dot(x, A, 72, 50, 7); dot(x, T, 94, 50, 7);
    rr(x, B, 50, 88, 72, 58, 8); rr(x, T, 144, 88, 72, 58, 8); rr(x, P, 238, 88, 72, 58, 8);
    rr(x, T, 50, 166, 170, 14, 7); rr(x, A, 50, 196, 110, 14, 7);
    x.fillStyle = A; path(x, [[232, 150], [232, 232], [253, 213], [268, 244], [283, 236], [268, 206], [296, 204]]); x.fill();
  }, .5);

  // Île en voxels
  const isle = [], S = .62;
  for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
    const r = Math.hypot(i, j); if (r > 4.5) continue;
    const h = Math.max(0, Math.round(2.6 - Math.hypot(i + 1.4, j + 1.2) * .85 + Math.sin(i * 2.1 + j) * .5));
    // dessus de chaque bloc, puis les marches du relief
    isle.push({ at: [i * S, (h + .5) * S, j * S], s: [S, .03, S], c: h > 1 ? C.white : h ? C.amber : C.teal, w: 1.5 });
    if (h) isle.push({ at: [i * S, h * S / 2, j * S], s: [S, h * S, S], c: C.teal, w: h * .7 });
  }
  // roche sous l'île, en étages qui rétrécissent
  [[5.6, -.1], [4.2, -.85], [2.7, -1.6], [1.2, -2.35]].forEach(([w, y], i) => isle.push({ at: [0, y, 0], s: [w, .7, w], c: i % 2 ? C.magenta : C.iris, w: 4 + w * 2 }));
  [[2, 1], [1, 3], [3, -1], [-1, 3]].forEach(([i, j]) => {
    isle.push({ at: [i * S, S, j * S], s: [.2, S * 1.4, .2], c: C.amber, w: .8 }, { at: [i * S, S * 2.1, j * S], s: [.9, .9, .9], c: C.amber, w: 2.2 });
  });
  const pickIsle = pickWeighted(isle);
  const island = shape(() => { const b = pickIsle(); return [onBox(b.at, b.s, .86), tint(b.c, .85)]; });
  const scatter = shape(() => [scatterPoint(), any()]);

  // x : position horizontale (-1 à 1), s : échelle, rx/ry : rotation, wob : ondulation, a : opacité
  const base = { x: 0, y: 0, s: 1, rx: 0, ry: 0, wob: 0, a: 1, av: 0, wave: 0 };
  const STAGES = {
    avatar: { ...base, ...avatar, x: .54, y: 0, s: 1.08, rx: .3, ry: -.2, av: 1, fall: 1 },
    baseplate: { ...base, ...baseplate, rx: .04, wob: .4, a: .75, fixed: 1 },
    suzanne: { ...base, ...suzanne, x: .5, s: 1.1, rx: .05, ry: .3 },
    island: { ...base, ...island, x: -.48, y: .1, s: .86, rx: .48, ry: .6, spin: -.25, turns: 1 },   // tourne dans le même sens que la galaxie qu'elle devient
    vortex: { ...base, ...vortex, x: .48, rx: .5, s: .82, spin: -.9, turns: 2 },   // turns : tours en passant à la section suivante, dans le sens de spin (sinon celui de la galaxie). 
    thumb: { ...base, ...thumb, x: -.48, y: -.2, s: .98, rx: .04, ry: -.32, turns: 1 },
    ui: { ...base, ...ui, x: .5, rx: .08, ry: .45, turns: 1, dir: 1 },   // dir: 1 = tour dans l'autre sens
    code: { ...base, ...code, x: -.48, s: .88, rx: .08, ry: -.4 },
    scatter: { ...base, ...scatter, wob: .3, a: .22, fixed: 1 },
    wave: { ...base, ...avatar, x: .5, y: 0, s: 1.15, av: 1, wave: 1 }
  };

  /* ---------- Shaders ---------- */
  const VS = `
  precision highp float;
  attribute vec3 aA,aB,aCA,aCB; attribute vec4 aR; attribute float aP;
  uniform float uT,uMix,uIntro,uBreak,uPulse,uPx,uAspect,uScale,uDrift,uVis,uFall,uWind;
  uniform mat4 uB[13],uB2[13];   // pose du skin au départ, pose du skin à l'arrivée
  uniform vec2 uAv,uRot,uMouse,uOff,uWob;
  varying vec3 vC; varying float vA,vRot,vSize;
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
    float it=clamp(uIntro*1.8-aR.y*.8,0.,1.); it=1.-pow(1.-it,4.);
    p+=(aR.zwx-.5)*vec3(26.,16.,14.)*(1.-it);
    p+=sin(uT*(.5+aR.yzw)+aR.x*40.)*.022;
    if(!amb){
      p*=1.+uPulse*.1*sin(length(p)*3.-uT*9.);
      p.xz=R(uRot.y)*p.xz; p.yz=R(uRot.x)*p.yz; p*=uScale;
    } else { p.x=mod(p.x+uDrift*(.4+aR.x)+12.,24.)-12.; p.y=mod(p.y+uFall*(.5+aR.z)+7.,14.)-7.+sin(uT*.2+aR.x*9.)*.4; }
    float w=10.-p.z;
    vec2 s=p.xy*2.2/w; s.x/=uAspect; if(!amb)s+=uOff;
    vec2 d=s-uMouse; d.x*=uAspect; float l=length(d);
    float f=1.-smoothstep(0.,.3,l);
    d=d/(l+.0001)*f*(.1+aR.y*.16); d.x/=uAspect; s+=d;
    gl_Position=vec4(s*w,(w/15.-1.)*w,w);
    float depth=clamp(1.15-(w-7.)*.11,.22,1.1);
    vSize=clamp((5.+aR.w*5.5)*uPx*(10./w)*(1.+f*.8+uPulse*.25),3.,40.);
    gl_PointSize=vSize; vC=mix(aCA,aCB,t)+f*.25;
    vA=show*depth*(amb?.55:1.)*(.8+.25*sin(uT*(1.+aR.z*2.)+aR.x*30.));
    vRot=aR.x*6.283+uT*(aR.y-.5)*1.4+f*2.5;
  }`;
  const FS = `
  precision mediump float; varying vec3 vC; varying float vA,vRot,vSize; uniform float uAlpha,uLine;
  void main(){
    vec2 q=gl_PointCoord*2.-1.; float c=cos(vRot),s=sin(vRot); q=mat2(c,s,-s,c)*q; q.y+=.12;
    float d=max(abs(q.x)*.866+q.y*.5,-q.y)-.42;
    float px=2./vSize, e=abs(d+px*.5*uLine)-px*.45*uLine;
    float a=1.-smoothstep(0.,px*1.2,e); if(a<.02)discard;
    gl_FragColor=vec4(vC*a*vA*uAlpha,1.);
  }`;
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
  precision highp float; varying vec3 vN,vP; varying vec2 vT; uniform sampler2D uTex; uniform vec4 uTint; uniform float uVis,uChrome;
  // studio imaginaire reflété par le chrome : ciel bleu, horizon blanc, sol sombre, projecteur
  vec3 env(vec3 r){float y=r.y+.18*r.x;
    vec3 sky=mix(vec3(.62,.8,1.),vec3(.03,.1,.4),smoothstep(.02,.85,y)), gnd=mix(vec3(.01,.02,.06),vec3(.1,.28,.8),smoothstep(-.08,-.95,y));
    vec3 c=mix(gnd,sky,smoothstep(-.025,.025,y));
    c+=exp(-pow((y-.07)*8.,2.))*.75+exp(-pow((y-.55)*16.,2.))*.35;
    return c+smoothstep(.9,.96,dot(r,normalize(vec3(-.5,.6,.62))))*1.1;}
  float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
  float ns(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
  void main(){
    float d=ns(vP*7.)*.7+ns(vP*19.)*.3, e=d-(1.02-uVis*1.04); if(e<0.)discard;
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
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  };
  const program = (v, f) => {
    const p = gl.createProgram(), locs = {};
    gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    return { p, loc: k => locs[k] ??= gl.getUniformLocation(p, k) };
  };
  const dots = program(VS, FS), mesh = program(VM, FM);
  let cur; const use = (pr, vao) => { cur = pr; gl.useProgram(pr.p); gl.bindVertexArray(vao); };
  const u1 = (k, v) => gl.uniform1f(cur.loc(k), v), u2 = (k, a, b) => gl.uniform2f(cur.loc(k), a, b);
  const uBones = (m, k = 'uB[0]') => gl.uniformMatrix4fv(cur.loc(k), false, m);
  gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(0, 0, 0, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);

  const buf = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const bind = (name, b, n) => { const l = gl.getAttribLocation(dots.p, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); };
  const vDots = gl.createVertexArray(); gl.bindVertexArray(vDots);
  bind('aR', buf(new Float32Array(N * 4).map(rnd)), 4); bind('aP', buf(part), 1);
  for (const s of Object.values(STAGES)) { s.bp = buf(s.p); s.bc = buf(s.c); }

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

  let W, H, dpr;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, small ? 1.5 : 2); W = innerWidth; H = innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr; gl.viewport(0, 0, canvas.width, canvas.height);
  };
  addEventListener('resize', resize); resize();

  const state = { intro: 0, break: 0, pulse: 0, drift: 0, mouse: [9, 9], look: [0, 0], vel: 0, still: false };
  let stages = [], p = 0, fall = 0, walk = 0, last = 0, seg = -1, spinT = 0, wrapN = 0, wrapSeg = -1, wasRest = true, warp = null, drift = 0, driftOff = 0;
  const sm = [9, 9], lk = [0, 0], mix = (a, b, t) => a + (b - a) * t;

  const frame = time => {
    const dt = Math.min(.05, time - last || .016); last = time;
    // Chaque frontière entre deux sections fait avancer la transformation
    let target = 0;
    for (let i = 1; i < stages.length; i++) target += Math.min(1, Math.max(0, (H * .95 - stages[i].el.getBoundingClientRect().top) / (H * .8)));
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

    // Plus on défile vite, plus la chute accélère
    const spd = Math.min(1, Math.abs(state.vel) / 22);
    walk = mix(walk, spd * .85, 1 - Math.exp(-dt * 6));
    const falls = (A.fall ? 1 - e : 0) + (B.fall ? e : 0); if (!state.still) fall += dt * falls * (2.6 + walk * 12);
    // Horloge des formes qui tournent : elle n'avance que sur une section qui tourne
    if (!state.still) spinT += dt * ((A.spin ? 1 - e : 0) + (B.spin ? e : 0));
    for (const j of [0, 1]) { sm[j] = mix(sm[j], state.mouse[j], 1 - Math.exp(-dt * 12)); lk[j] = mix(lk[j], state.look[j], 1 - Math.exp(-dt * 4)); }

    const asp = W / H, mob = W < 900, t = state.still ? 4 : time;
    const ox = s => mob ? 0 : s.x, oy = s => mob && !s.fixed ? .42 : s.y * .1;
    const sc = s => s.fixed ? 1 : s.s * (mob ? Math.min(.62, asp * (s.av ? .95 : 1.05)) : Math.min(1, asp / 1.65));
    const ry = s => s.ry - (s.fixed ? lk[0] * .06 : lk[0] * .45) + (s.fixed ? 0 : s.spin ? spinT * s.spin + (s.phase || 0) : Math.sin(t * .4) * .12);
    const al = s => s.a * (mob ? .75 : 1);

    // Le vrai skin apparaît quand les triangles l'ont formé, et se dissout en quittant la section
    const st = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
    const vis = !ready ? 0 : Math.min(st((state.intro - .62) / .38), Math.max(A.av ? 1 - st(k / .34) : 0, B.av ? st((k - .62) / .38) : 0));
    const pose = s => s.av ? F.pose(t, s.wave, 1 + walk * 1.6, state.break, lk).slice() : null, bA = pose(A), bB = pose(B);
    // De l'accueil au contact, le skin est des deux côtés : chacun garde sa pose
    const [body, bones] = A.av && (!B.av || k < .5) ? [A, bA] : [B, bB];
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

    gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (vis > 0) {
      const part = ([from, n]) => gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, from * 2), tint = c => gl.uniform4f(cur.loc('uTint'), ...c);
      gl.disable(gl.BLEND); use(mesh, vMesh);
      u1('uUnit', 1 / unit); u1('uAspect', asp); u1('uScale', scale); u1('uVis', vis); u2('uOff', ...off); u2('uRot', ...rot);
      uBones(bones); u1('uChrome', 0); tint([0, 0, 0, 0]); part(F.D.ranges.skin);
      if (body.fall) {
        const un = 10 / 2.2 / scale;
        F.update(state.still ? 0 : dt, t, 1 + walk * 6, [(sm[0] - off[0]) * asp * un, (sm[1] - off[1]) * un]);
        u2('uRot', -lk[1] * .06, -lk[0] * .1);
        for (const o of F.props) { uBones(o.m); tint(o.tint); u1('uChrome', o.chrome); part(F.D.ranges[o.kind]); }
      }
    }

    gl.depthMask(false); gl.enable(gl.BLEND); use(dots, vDots);
    if (bA) uBones(bA); if (bB) uBones(bB, 'uB2[0]');
    u1('uT', t); u1('uMix', k); u1('uIntro', state.intro); u1('uBreak', state.break); u1('uPulse', state.pulse); u1('uPx', dpr); u1('uLine', dpr);
    u1('uAspect', asp); u1('uDrift', drift); u1('uVis', vis); u1('uFall', fall); u1('uWind', A.av && B.av ? mix(A.fall ? 1 : .3, B.fall ? 1 : .3, e) : A.fall || B.fall ? 1 : .3);
    u2('uAv', A.av, B.av); u2('uWob', A.wob, B.wob); u2('uMouse', sm[0], sm[1]);
    u1('uScale', scale); u1('uAlpha', mix(al(A), al(B), e)); u2('uOff', ...off); u2('uRot', ...rot);
    gl.drawArrays(gl.POINTS, 0, N);
  };

  return {
    state, frame,
    setStages: els => { stages = els.map(el => ({ el, name: el.dataset.stage })); },
    stage: () => stages[Math.round(p)]?.name,
    // Saut d'un lien : hold() pose la forme en cours, warp() la transforme en celle de la section où l'on vient d'arriver
    hold: () => { if (!state.still) warp = { from: Math.round(p), to: -1 }; },
    warp: dur => { if (warp) { warp.go = true; warp.dur = dur; } },
    center: () => [W < 900 ? .5 : .75, W < 900 ? .3 : .5]
  };
})();
