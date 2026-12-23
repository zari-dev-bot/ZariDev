/* Galerie : lit media/galerie.json (même système que l'ancien site).
   Page ouverte sans serveur : la liste ci-dessous prend le relais.
   Défilement : miniatures de vignettes/ (tools/vignettes.py), ou l'original si la miniature n'existe pas. Affichage en grand : originaux. */
window.Gallery = (() => {
  const COPY = [
    ['3D - Blender - Boost table.png'], ['3D - Blender - Citerne.png'], ['3D - Blender - Poteau à champ de force.png'], ['3D - Blender - Socle fusée.png'],
    ['3D - Blender - Zari on grass.mp4', 1], ['UI - Figma - UI Fiul_Money_Gemmes.png'], ['UI - Figma - UI Fuel Tank Upgrade.png'], ['UI - Figma - UI Fuel Tank.png'], ['UI - Figma - Ui Luck.png'], ['UI - Figma - UI Rebirth.png'],
    ['UI - Figma - Ui Settings (my first UI).png'], ['Ui - Figma - Ui Upgrade Gold.png'], ['VFX - Roblox Studio - Aura Black Hole.mp4', 1],
    ['VFX - Roblox Studio - Aura blizzard.mp4', 1], ['VFX - Roblox Studio - Aura Orage.mp4', 1], ['VFX - Roblox Studio - Aura supernova.mp4', 1]
  ].map(([f, video]) => {
    const [categorie, outil, titre] = f.replace(/\.\w+$/, '').split(' - ');
    return { fichier: f, categorie: categorie.toUpperCase(), outil, titre, miniature: video ? 'mini/' + f.replace(/\.\w+$/, '.png') : '' };
  });

  const q = s => document.querySelector(s);
  const EN = document.documentElement.lang === 'en';
  const sec = q('#galerie'), track = q('#track'), filters = q('#filters');
  const box = q('#lightbox'), stage = q('#lbStage'), caption = q('#lbCaption');
  let data = [], view = [], cat = '', ctx, o = {}, pos = 0, items = [];
  const url = f => 'media/' + f.split('/').map(encodeURIComponent).join('/');
  const light = d => 'vignettes/' + d.fichier.replace(/\.\w+$/, '').split('/').map(encodeURIComponent).join('/') + '.webp';
  const isVideo = d => /\.(mp4|webm|mov)$/i.test(d.fichier);
  const name = d => (d.titre || d.fichier).replace(/_/g, ', ');
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  const tile = (d, i) => {
    const b = el('button', { type: 'button', className: 'shot' }); b.setAttribute('aria-label', (EN ? 'View full size: ' : 'Agrandir : ') + name(d));
    const src = isVideo(d) ? d.miniature : d.fichier;
    const film = extra => Object.assign(el('video', { muted: true, loop: true, playsInline: true, src: url(d.fichier) + '#t=0.1' }), extra);
    if (src) {
      const img = el('img', { alt: '', className: 'wait', loading: 'lazy', decoding: 'async', draggable: false });
      img.onload = () => img.classList.remove('wait'); img.onerror = () => { img.onerror = null; img.src = url(src); }; img.src = light(d); b.append(img);
    } else b.append(film({ preload: 'metadata' }));
    if (isVideo(d)) {
      b.append(el('span', { className: 'play' }));
      if (o.fine && !o.reduce && src) {                 // la vidéo démarre au survol
        let v;
        b.addEventListener('pointerenter', () => { v = film({ preload: 'auto' }); v.style.opacity = 0; v.onplaying = e => { e.target.style.opacity = 1; }; b.querySelector('img').after(v); v.play().catch(() => {}); });
        b.addEventListener('pointerleave', () => { if (v) { v.pause(); v.remove(); v = null; } });
      }
    }
    b.addEventListener('click', () => open(i, b));
    if (o.fine && !o.reduce) {                          // la vignette se penche vers la souris
      gsap.set(b, { transformPerspective: 900 });
      b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); gsap.to(b, { rotationY: ((e.clientX - r.left) / r.width - .5) * 16, rotationX: (.5 - (e.clientY - r.top) / r.height) * 12, duration: .5, overwrite: 'auto' }); });
      b.addEventListener('pointerleave', () => gsap.to(b, { rotationX: 0, rotationY: 0, duration: 1, ease: 'elastic.out(1,.5)', overwrite: 'auto' }));
    }
    return el('article', { className: 'panel item' }, el('div', { className: 'drift' }, b, el('div', { className: 'meta' }, el('h3', { textContent: name(d) }), el('p', { textContent: [d.categorie, d.outil].filter(Boolean).join(', ') }))));
  };

  // Un petit cran sonore à chaque création qui passe
  let notch = 0; const click = n => { if (n === notch) return; notch = n; window.Sound?.panel(0); };
  sec.addEventListener('scroll', () => { if (sec.classList.contains('swipe')) click(Math.round(sec.scrollLeft / (items[0]?.offsetWidth + 20 || 300))); }, { passive: true });
  const scroll = () => {
    const mm = gsap.matchMedia();
    mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
      const dist = () => Math.max(1, track.scrollWidth - document.documentElement.clientWidth);
      const slide = gsap.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: {
        trigger: sec, pin: true, start: 'top top', end: () => '+=' + dist(), scrub: true, invalidateOnRefresh: true, onUpdate: s => { if (o.K) o.K.state.drift = -s.progress * 8; click(Math.round(s.progress * items.length)); }
      } });
      const ac = new AbortController();
      items.forEach((p, i) => {
        p.addEventListener('focusin', e => { if (e.target.matches(':focus-visible')) { sec.scrollLeft = 0; o.goTo(slide.scrollTrigger.start + gsap.utils.clamp(0, dist(), p.offsetLeft + p.offsetWidth / 2 - innerWidth / 2)); } }, ac);
        const s = i % 2 ? 1 : -1;
        gsap.fromTo(p.querySelector('.drift'), { y: s * innerHeight * .07, rotation: s * 5, scale: .8 }, { y: -s * innerHeight * .025, rotation: 0, scale: 1, ease: 'none', scrollTrigger: { containerAnimation: slide, trigger: p, start: 'left right', end: 'center center', scrub: true } });
      });
      return () => { ac.abort(); gsap.set(track, { clearProps: 'transform' }); };
    });
    mm.add('(max-width: 899px), (prefers-reduced-motion: reduce)', () => { sec.classList.add('swipe'); return () => sec.classList.remove('swipe'); });
    return mm;
  };

  const build = () => {
    ctx?.revert(); items.forEach(i => i.remove());
    view = data.filter(d => !cat || d.categorie === cat); items = view.map(tile); track.append(...items);
    [...filters.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === cat));
    ctx = scroll(); sec.scrollLeft = 0;
  };
  const filter = c => {
    if (c === cat || !data.length) return;
    cat = data.some(d => d.categorie === c) ? c : ''; const y = scrollY, inside = Math.abs(sec.getBoundingClientRect().top) < 2;
    build(); ScrollTrigger.sort(); ScrollTrigger.refresh(); o.lenis?.resize();
    if (inside) {                                       // on repart sur la première création de la catégorie
      const top = (sec.closest('.pin-spacer') || sec).getBoundingClientRect().top + scrollY, to = innerWidth < 900 ? top : top + items[0].offsetLeft - innerWidth * .18;
      o.lenis ? o.lenis.scrollTo(to, { immediate: true, force: true }) : scrollTo(0, top);
      if (innerWidth < 900) sec.scrollLeft = items[0].offsetLeft - 20;
      if (!o.reduce) gsap.from(items.slice(0, 3).map(i => i.querySelector('.shot')), { opacity: 0, scale: .7, duration: .9, ease: 'expo.out', stagger: .08, clearProps: 'opacity' });
    } else scrollTo(0, Math.min(y, document.documentElement.scrollHeight));
  };

  /* ---------- Création en grand ---------- */
  const show = i => {
    pos = (i + view.length) % view.length; const d = view[pos]; stage.querySelector('video')?.pause();
    const m = isVideo(d) ? el('video', { controls: true, autoplay: true, loop: true, playsInline: true, poster: light(d), src: url(d.fichier) }) : el('img', { alt: name(d), src: url(d.fichier) });
    stage.replaceChildren(m); caption.textContent = EN ? `${name(d)}${d.outil ? ', made with ' + d.outil : ''} (${pos + 1} of ${view.length})` : `${name(d)}${d.outil ? ', réalisé sur ' + d.outil : ''} (${pos + 1} sur ${view.length})`;
    return m;
  };
  const open = (i, from) => {
    const r = from.getBoundingClientRect(), m = show(i); box.showModal(); o.lenis?.stop();
    if (o.reduce) return;
    const end = stage.getBoundingClientRect();          // l'image part de sa vignette
    gsap.fromTo(m, { x: r.left + r.width / 2 - end.left - end.width / 2, y: r.top + r.height / 2 - end.top - end.height / 2, scale: r.width / Math.min(end.width, end.height * 4 / 3) }, { x: 0, y: 0, scale: 1, duration: .8, ease: 'expo.out' });
  };
  const step = n => { const m = show(pos + n); if (!o.reduce) gsap.from(m, { x: n * 160, opacity: 0, duration: .6, ease: 'expo.out' }); };
  q('#lbPrev').onclick = () => step(-1); q('#lbNext').onclick = () => step(1); q('#lbClose').onclick = () => box.close();
  box.addEventListener('close', () => { stage.replaceChildren(); o.lenis?.start(); });
  box.addEventListener('click', e => { if (e.target === stage || e.target === box) box.close(); });
  box.addEventListener('keydown', e => { if (e.target.matches('video')) return; if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); });
  let tx = 0;
  box.addEventListener('touchstart', e => { tx = e.changedTouches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', e => { const d = e.changedTouches[0].clientX - tx; if (Math.abs(d) > 50) step(d < 0 ? 1 : -1); }, { passive: true });

  const setData = list => {
    data = list.filter(d => d && typeof d.fichier === 'string').map(d => ({ ...d, categorie: (d.categorie || '').trim().toUpperCase() }));
    filters.replaceChildren(...[['', EN ? 'All' : 'Tout'], ...[...new Set(data.map(d => d.categorie))].filter(Boolean).sort().map(c => [c, c])].map(([c, label]) => {
      const b = el('button', { type: 'button', textContent: label }); b.dataset.cat = c; b.onclick = () => filter(c); return b;
    }));
    build();
  };
  const init = opts => {
    o = opts; setData(COPY);
    if (location.protocol === 'file:') return;
    fetch('media/galerie.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : []).then(list => {
      if (!Array.isArray(list) || !list.length) return;
      if (list.map(d => d.fichier).join() === data.map(d => d.fichier).join()) return;
      setData(list); ScrollTrigger.sort(); ScrollTrigger.refresh();
    }).catch(() => {});
  };
  return { init, filter };
})();
