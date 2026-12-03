// Runs inside the page while capturing documentation screenshots (see capture-docs-screenshots.mjs).
// window.__docs.find(spec)         -> the element a step points at
// window.__docs.annotate(marks, o) -> draws numbered boxes and labels, returns the area to crop
// window.__docs.clear()            -> removes them
(() => {
  const RED = '#e11d48';
  const visible = (e) => {
    if (!e || !e.getBoundingClientRect) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // spec: { text | re | title | placeholder | css, tag, within, nth, up, grow, closest, last }
  function find(spec) {
    if (!spec) return null;
    let root = document;
    if (spec.within) {
      root = find(spec.within);
      if (!root) return null;
    }
    let els;
    if (spec.css) els = [...root.querySelectorAll(spec.css)];
    else if (spec.title) els = [...root.querySelectorAll('[title],[aria-label]')].filter((e) => e.title === spec.title || e.getAttribute('aria-label') === spec.title);
    else if (spec.placeholder) els = [...root.querySelectorAll('input,textarea')].filter((e) => (e.placeholder || '').startsWith(spec.placeholder));
    else {
      const test = spec.re ? ((t) => new RegExp(spec.re).test(t)) : ((t) => t === spec.text);
      els = [...root.querySelectorAll(spec.tag || '*')].filter((e) => e.children.length < 40 && test(norm(e.textContent)));
      // Keep the innermost matches only.
      els = els.filter((e) => !els.some((o) => o !== e && e.contains(o)));
    }
    els = els.filter(visible);
    let el = spec.last ? els[els.length - 1] : els[spec.nth || 0];
    if (!el) return null;
    for (let i = 0; i < (spec.up || 0) && el.parentElement; i++) el = el.parentElement;
    // grow: { w, h } climbs to the first ancestor at least that big (a whole card or day cell).
    if (spec.grow) {
      const big = (e) => { const r = e.getBoundingClientRect(); return r.width >= (spec.grow.w || 0) && r.height >= (spec.grow.h || 0); };
      while (el.parentElement && !big(el)) el = el.parentElement;
    }
    if (spec.closest) el = el.closest(spec.closest) || el;
    return el;
  }

  function rectOf(specs, pad) {
    const list = Array.isArray(specs) ? specs : [specs];
    let r = null;
    for (const s of list) {
      const el = find(s);
      if (!el) throw new Error('Not found: ' + JSON.stringify(s));
      const b = el.getBoundingClientRect();
      r = r
        ? { l: Math.min(r.l, b.left), t: Math.min(r.t, b.top), r: Math.max(r.r, b.right), b: Math.max(r.b, b.bottom) }
        : { l: b.left, t: b.top, r: b.right, b: b.bottom };
    }
    return { l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad };
  }

  // The documented typefaces (DESIGN.md), served with the docs.
  async function ensureFonts() {
    if (!document.getElementById('docs-annotate-fonts')) {
      const st = document.createElement('style');
      st.id = 'docs-annotate-fonts';
      st.textContent = ['400', '600'].map((w) => `@font-face{font-family:"IBM Plex Sans Thai";font-weight:${w};src:url(/docs/assets/fonts/ibm-plex-sans-thai-thai-${w}.woff2) format("woff2")}`).join('') +
        '@font-face{font-family:Archivo;font-weight:400 700;src:url(/docs/assets/fonts/archivo-latin-400-700.woff2) format("woff2")}';
      document.head.appendChild(st);
    }
    await Promise.all([document.fonts.load('600 14px "IBM Plex Sans Thai"', 'ก'), document.fonts.load('600 14px Archivo', 'A')]);
  }

  let layer = null;
  function clear() {
    if (layer) layer.remove();
    layer = null;
  }

  // marks: [{ find, n, label, side, dx, dy, pad, maxw }]; opts: { crop: 'full' | 'band' | 'auto', frame, minW, minH, margin }
  async function annotate(marks, opts = {}) {
    await ensureFonts();
    clear();
    const W = innerWidth, H = innerHeight;
    layer = document.createElement('div');
    layer.setAttribute('data-docs-annotations', '');
    layer.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;margin:0;padding:0;border:0;background:transparent;overflow:visible;z-index:2147483647;pointer-events:none;font-family:Archivo,"IBM Plex Sans Thai",system-ui,-apple-system,"Segoe UI",sans-serif';
    document.documentElement.appendChild(layer);
    // A popover joins the browser's top layer, so the marks draw above an open modal <dialog> as well.
    if (layer.showPopover) { layer.setAttribute('popover', 'manual'); layer.showPopover(); }
    const used = [];
    const overlaps = (a) => used.some((u) => a.l < u.r && a.r > u.l && a.t < u.b && a.b > u.t);
    const keepIn = (a) => {
      const dx = Math.max(0, 6 - a.l) - Math.max(0, a.r - (W - 6));
      const dy = Math.max(0, 6 - a.t) - Math.max(0, a.b - (H - 6));
      return { l: a.l + dx, r: a.r + dx, t: a.t + dy, b: a.b + dy };
    };
    for (const m of marks) {
      const box = rectOf(m.find, m.pad ?? 5);
      if (!m.nobox) {
        const d = document.createElement('div');
        d.style.cssText = `position:absolute;left:${box.l}px;top:${box.t}px;width:${box.r - box.l}px;height:${box.b - box.t}px;border:3px solid ${RED};border-radius:9px;box-shadow:0 0 0 3px rgba(255,255,255,.85),0 4px 14px rgba(225,29,72,.35)`;
        layer.appendChild(d);
      }
      used.push(box);
      if (!m.label) {
        // No label: a numbered dot on the box's corner, matched to a numbered list or table in the guide.
        const dot = document.createElement('div');
        dot.textContent = String(m.n);
        const dl = Math.max(4, Math.min(W - 28, box.l - 11)), dt = Math.max(4, Math.min(H - 28, box.t - 11));
        dot.style.cssText = `position:absolute;left:${dl}px;top:${dt}px;width:24px;height:24px;border-radius:50%;background:${RED};color:#fff;font:700 13px/24px Archivo,system-ui,sans-serif;text-align:center;box-shadow:0 0 0 2px #fff,0 2px 6px rgba(0,0,0,.3)`;
        layer.appendChild(dot);
        used.push({ l: dl, t: dt, r: dl + 24, b: dt + 24 });
        continue;
      }
      const lab = document.createElement('div');
      lab.innerHTML = `<span style="display:inline-block;min-width:20px;height:20px;border-radius:50%;background:#fff;color:${RED};font:800 12px/20px system-ui,sans-serif;text-align:center;margin-right:7px;vertical-align:1px">${m.n}</span>`;
      lab.appendChild(document.createTextNode(m.label));
      lab.style.cssText = `position:absolute;left:0;top:0;max-width:${m.maxw || 300}px;background:${RED};color:#fff;font-size:14px;font-weight:600;line-height:1.45;padding:7px 12px 7px 8px;border-radius:9px;box-shadow:0 0 0 2px #fff,0 6px 18px rgba(0,0,0,.25)`;
      layer.appendChild(lab);
      const lw = lab.offsetWidth, lh = lab.offsetHeight, gap = 12;
      const cy = (box.t + box.b) / 2 - lh / 2, cx = (box.l + box.r) / 2 - lw / 2;
      const at = {
        right: { l: box.r + gap, t: cy }, left: { l: box.l - gap - lw, t: cy },
        bottom: { l: cx, t: box.b + gap }, top: { l: cx, t: box.t - gap - lh },
        'bottom-left': { l: box.l, t: box.b + gap }, 'top-left': { l: box.l, t: box.t - gap - lh },
      };
      const order = [m.side, 'right', 'left', 'bottom', 'top', 'bottom-left', 'top-left'].filter(Boolean);
      let pos = null;
      for (const side of order) {
        const p = { l: at[side].l + (m.dx || 0), t: at[side].t + (m.dy || 0) };
        const cand = { l: p.l, t: p.t, r: p.l + lw, b: p.t + lh };
        const fits = cand.l >= 6 && cand.t >= 6 && cand.r <= W - 6 && cand.b <= H - 6;
        if (fits && !overlaps(cand)) { pos = cand; break; }
      }
      if (!pos) {
        const p = at[order[0]];
        pos = keepIn({ l: p.l, t: p.t, r: p.l + lw, b: p.t + lh });
        for (let i = 0; i < 12 && overlaps(pos); i++) pos = keepIn({ ...pos, t: pos.t + lh + 6, b: pos.b + lh + 6 });
      }
      lab.style.left = pos.l + 'px';
      lab.style.top = pos.t + 'px';
      used.push(pos);
      // A line from the label to its box when they are not side by side.
      const nx = Math.max(box.l, Math.min((pos.l + pos.r) / 2, box.r)), ny = Math.max(box.t, Math.min((pos.t + pos.b) / 2, box.b));
      const lx = Math.max(pos.l, Math.min(nx, pos.r)), ly = Math.max(pos.t, Math.min(ny, pos.b));
      if (Math.hypot(nx - lx, ny - ly) > gap + 4) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('width', W); svg.setAttribute('height', H);
        svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
        svg.innerHTML = `<line x1="${lx}" y1="${ly}" x2="${nx}" y2="${ny}" stroke="#fff" stroke-width="6" stroke-linecap="round"/><line x1="${lx}" y1="${ly}" x2="${nx}" y2="${ny}" stroke="${RED}" stroke-width="3" stroke-linecap="round"/><circle cx="${nx}" cy="${ny}" r="5" fill="${RED}" stroke="#fff" stroke-width="2"/>`;
        layer.insertBefore(svg, layer.firstChild);
      }
    }
    if (opts.crop === 'full' || !used.length) return { x: 0, y: 0, width: W, height: H };
    // frame: crop to a whole dialog or panel as well as the marks.
    if (opts.frame) used.push(rectOf(opts.frame, 0));
    const u = used.reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) }));
    const margin = opts.margin ?? 56;
    if (opts.crop === 'band') {
      // Full width, only as tall as the marks need (a header or toolbar).
      const t = Math.max(0, u.t - 24), b = Math.min(H, Math.max(u.b + 24, t + (opts.minH ?? 120)));
      return { x: 0, y: Math.round(t), width: W, height: Math.round(b - t) };
    }
    let l = u.l - margin, t = u.t - margin, r = u.r + margin, b = u.b + margin;
    const minW = Math.min(W, opts.minW ?? 860), minH = Math.min(H, opts.minH ?? 460);
    if (r - l < minW) { const c = (l + r) / 2; l = c - minW / 2; r = c + minW / 2; }
    if (b - t < minH) { const c = (t + b) / 2; t = c - minH / 2; b = c + minH / 2; }
    if (l < 0) { r -= l; l = 0; }
    if (t < 0) { b -= t; t = 0; }
    if (r > W) { l = Math.max(0, l - (r - W)); r = W; }
    if (b > H) { t = Math.max(0, t - (b - H)); b = H; }
    return { x: Math.round(l), y: Math.round(t), width: Math.round(r - l), height: Math.round(b - t) };
  }

  window.__docs = { find, annotate, clear, rectOf };
})();
