/* « Comment ce site est fait ? » : le lien du bas devient le titre, l'explication prend la place du contact */
(() => {
  const $ = s => document.querySelector(s);
  const link = $('#howOpen'), box = $('#how'), title = $('#howTitle'), back = $('#howClose');
  const contact = [...document.querySelectorAll('.contact .wrap > h2, .contact .wrap > .body, .contact .wrap > .actions')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let busy = false;

  const lines = () => [...box.querySelectorAll('.body, .how-back')];

  const open = () => {
    if (busy || !box.hidden) return; busy = true;
    const from = link.getBoundingClientRect();
    link.setAttribute('aria-expanded', 'true');
    if (reduce) { contact.forEach(e => e.hidden = true); box.hidden = false; link.style.visibility = 'hidden'; title.focus(); busy = false; return; }

    gsap.to(contact, { opacity: 0, y: -24, duration: .35, stagger: .04, ease: 'power2.in', onComplete: () => {
      contact.forEach(e => e.hidden = true);
      box.hidden = false;
      const to = title.getBoundingClientRect(), cs = getComputedStyle(title), k = parseFloat(getComputedStyle(link).fontSize) / parseFloat(cs.fontSize);
      // Une copie du texte du lien vole jusqu'à la place du titre en grandissant
      const fly = title.cloneNode(true); fly.removeAttribute('id'); fly.className = 'how-title how-fly';
      Object.assign(fly.style, { left: to.left + 'px', top: to.top + 'px', width: to.width + 'px' });
      document.body.append(fly);
      title.style.opacity = 0; link.style.visibility = 'hidden';
      gsap.set(lines(), { opacity: 0, y: 30 });
      gsap.timeline({ onComplete: () => { fly.remove(); title.style.opacity = ''; title.focus({ preventScroll: true }); busy = false; } })
        .fromTo(fly, { x: from.left - to.left, y: from.top - to.top, scale: k, color: '#9a9a9a' }, { x: 0, y: 0, scale: 1, color: '#fff', duration: .9, ease: 'expo.inOut' })
        .to(lines(), { opacity: 1, y: 0, duration: .7, stagger: .08, ease: 'expo.out' }, '-=.25');
    } });
  };

  const close = () => {
    if (busy || box.hidden) return; busy = true;
    link.setAttribute('aria-expanded', 'false');
    const done = () => { box.hidden = true; contact.forEach(e => e.hidden = false); link.style.visibility = ''; busy = false; link.focus({ preventScroll: true }); };
    if (reduce) { done(); return; }
    gsap.to([title, ...lines()], { opacity: 0, y: -20, duration: .3, stagger: .03, ease: 'power2.in', onComplete: () => {
      gsap.set([title, ...lines()], { clearProps: 'opacity,transform' }); done();
      gsap.fromTo(contact, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: .6, stagger: .06, ease: 'expo.out', clearProps: 'opacity,transform' });
      gsap.from(link, { opacity: 0, duration: .5 });
    } });
  };

  link.addEventListener('click', open);
  back.addEventListener('click', close);
  addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
})();
