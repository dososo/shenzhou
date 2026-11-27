// Run in the film page (film/hf/index.html served as-is). Lays out every scene's markup (scripts dropped, so
// every element sits at its resting place) and records each clip's text line boxes and its time window.
(async () => {
  const hosts = [...document.querySelectorAll('[data-composition-src]')].map((h) => ({ id: h.id, src: h.dataset.compositionSrc, start: +h.dataset.start }));
  const out = [];
  for (const h of hosts) {
    const html = await (await fetch(`/${h.src}?qa=${Date.now()}`)).text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const tpl = doc.querySelector('template');
    const frag = tpl ? tpl.content : doc.body;
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;left:0;top:0;width:1920px;height:1080px;z-index:99;pointer-events:none;';
    for (const n of [...frag.childNodes]) if (n.nodeName !== 'SCRIPT') box.appendChild(document.importNode(n, true));
    box.querySelectorAll('script').forEach((s) => s.remove());
    document.body.appendChild(box);
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    for (const c of box.querySelectorAll('.clip')) {
      const rects = [];
      const odos = [...c.querySelectorAll('.odo')];
      if (odos.length) {
        for (const o of odos) {
          const q = o.getBoundingClientRect();
          rects.push({ x: q.left, y: q.top, w: q.width, h: q.height });
        }
      } else {
        const walker = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode()); ) {
          if (!n.textContent.trim()) continue;
          const r = document.createRange();
          r.selectNodeContents(n);
          for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) rects.push({ x: q.left, y: q.top, w: q.width, h: q.height });
        }
      }
      if (rects.length) out.push({ comp: h.id, id: c.id, t0: h.start + +c.dataset.start, t1: h.start + +c.dataset.start + +c.dataset.duration, text: c.textContent.trim().replace(/\s+/g, ' ').slice(0, 40), rects });
    }
    box.remove();
  }
  const dom = document.getElementById('end-domain');
  if (dom) {
    const q = dom.getBoundingClientRect();
    out.push({ comp: 'main', id: 'end-domain', t0: +dom.dataset.start, t1: +dom.dataset.start + +dom.dataset.duration, text: dom.textContent.trim(), rects: [{ x: q.left, y: q.top, w: q.width, h: q.height }] });
  }
  window.__qaText = out;
  window.__qaRes = {};
  return { clips: out.length, rects: out.reduce((a, c) => a + c.rects.length, 0), comps: [...new Set(out.map((c) => c.comp))] };
})();
