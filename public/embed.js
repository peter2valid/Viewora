/*! Viewora embed helper. Paints a real tour poster while the iframe starts and
 *  lets it fill the whole browser window, on every phone and computer.
 *  It only touches iframes whose src is a Viewora /embed/ URL. No tracking. */
(function () {
  'use strict';
  if (window.__vieworaEmbed) return;
  window.__vieworaEmbed = true;

  var expanded = null; // { frame, style, scrollY }

  function viewoFrames() {
    var out = [];
    var all = document.getElementsByTagName('iframe');
    for (var i = 0; i < all.length; i++) {
      try {
        var u = new URL(all[i].src, location.href);
        var match = u.pathname.match(/^\/embed\/([^/]+)/);
        if (match && (/(^|\.)viewora\.software$/.test(u.hostname) || u.hostname === 'localhost')) out.push({ el: all[i], origin: u.origin, slug: match[1] });
      } catch (e) { /* ignore */ }
    }
    return out;
  }

  function reply(frame, origin, msg) {
    try { frame.contentWindow.postMessage(Object.assign({ source: 'viewora-host' }, msg), origin); } catch (e) { /* ignore */ }
  }

  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function vh() { return window.innerHeight + 'px'; }
  function set(el, o) { for (var k in o) el.style[k] = o[k]; }

  function size(value, fallback) {
    if (!value) return fallback;
    return /^\d+(?:\.\d+)?$/.test(value) ? value + 'px' : value;
  }

  function posterUrl(f) {
    var api = f.origin.indexOf('localhost') !== -1 ? f.origin + '/api' : 'https://api.viewora.software';
    return api + '/embed/' + encodeURIComponent(f.slug) + '/poster';
  }

  // Give old copied iframe snippets the same real-photo facade as new ones.
  // The frame stays mounted and loading behind it, so this never adds a second
  // tour request or makes the host page wait for JavaScript to create the frame.
  function prepare(f) {
    var el = f.el;
    if (el.__vwPrepared) return el.__vwPrepared;

    // A page with its own loading picture: full screen only, no poster.
    if (el.hasAttribute('data-viewora-no-poster')) return (el.__vwPrepared = { revealed: true });

    var cs = getComputedStyle(el);
    var shell = el.parentNode && el.parentNode.nodeType === 1 && el.parentNode.hasAttribute('data-viewora-shell') ? el.parentNode : null;
    if (!shell) {
      shell = document.createElement('div');
      shell.setAttribute('data-viewora-shell', '');
      set(shell, {
        position: 'relative', overflow: 'hidden', background: '#050505',
        width: size(el.getAttribute('width'), el.style.width || cs.width || '100%'),
        height: size(el.getAttribute('height'), el.style.height || cs.height || '600px'),
        maxWidth: el.style.maxWidth || cs.maxWidth || '100%',
        margin: cs.margin, display: cs.display === 'inline' ? 'inline-block' : cs.display,
        verticalAlign: cs.verticalAlign, borderRadius: cs.borderRadius,
        boxSizing: 'border-box'
      });
      el.parentNode.insertBefore(shell, el);
      shell.appendChild(el);
      set(el, { margin: '0', borderRadius: '0' });
    }

    var poster = shell.querySelector('[data-viewora-poster]');
    if (!poster) {
      poster = document.createElement('img');
      poster.setAttribute('data-viewora-poster', '');
      poster.setAttribute('alt', '');
      poster.setAttribute('aria-hidden', 'true');
      poster.setAttribute('decoding', 'async');
      poster.src = posterUrl(f);
      shell.insertBefore(poster, shell.firstChild);
    }
    set(poster, { position: 'absolute', inset: '0', zIndex: '2', width: '100%', height: '100%', objectFit: 'cover', display: 'block', opacity: '1', transition: reduced() ? 'none' : 'opacity 160ms ease', pointerEvents: 'none' });

    var status = shell.querySelector('[data-viewora-status]');
    if (!status) {
      status = document.createElement('div');
      status.setAttribute('data-viewora-status', '');
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      status.textContent = 'Loading virtual tour…';
      shell.appendChild(status);
    }
    set(status, { position: 'absolute', left: '50%', top: '50%', zIndex: '3', transform: 'translate(-50%,-50%)', padding: '8px 12px', borderRadius: '4px', background: 'rgba(0,0,0,.72)', color: '#fff', font: "600 13px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif", whiteSpace: 'nowrap', opacity: '1', transition: reduced() ? 'none' : 'opacity 160ms ease', pointerEvents: 'none' });

    set(el, { position: 'absolute', inset: '0', zIndex: '4', width: '100%', height: '100%', maxWidth: 'none', display: 'block', opacity: '0', transition: reduced() ? 'none' : 'opacity 160ms ease', background: '#050505' });

    var state = { shell: shell, poster: poster, status: status, revealed: false };
    el.__vwPrepared = state;
    el.addEventListener('load', function () { setTimeout(function () { reveal(f); }, 2500); });
    // Old viewer builds do not send first-frame. Never strand them behind a facade.
    // Counted from when the tour comes near the screen: until then a lazy frame
    // hasn't started, and its photo must stay.
    var strand = function () { setTimeout(function () { reveal(f); }, 10000); };
    if ('IntersectionObserver' in window) {
      var near = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) if (entries[i].isIntersecting) { near.disconnect(); strand(); return; }
      }, { rootMargin: '600px' });
      near.observe(shell);
    } else strand();
    return state;
  }

  function reveal(f) {
    var state = prepare(f);
    if (state.revealed) return;
    state.revealed = true;
    f.el.style.opacity = '1';
    state.poster.style.opacity = '0';
    state.status.style.opacity = '0';
    state.status.setAttribute('aria-hidden', 'true');
    setTimeout(function () {
      state.poster.style.visibility = 'hidden';
      state.status.style.visibility = 'hidden';
    }, reduced() ? 0 : 180);
  }

  // Full screen as one motion: the tour spreads from its place, over the page,
  // until it fills the browser window, and shrinks back the same way.
  //
  // It never asks for the browser's own full screen. That folds the browser's
  // bars away, and the whole site jumps up and down with them, behind the tour,
  // on phones and computers alike.
  //
  // Opening moves first and lays out last. Giving the tour its full size means a
  // new canvas and new buttons, which can hold the page still for a good part of
  // a second. So the picture that is already drawn grows, and the tour gets its
  // real size once it has landed, looking the same before and after.
  //
  // Each frame works out the box from where the tour's place is *now*. Place and
  // clip are written together: animated separately, Firefox runs one of them a
  // frame behind and the edges shake.
  var GROW = 400, SHRINK = 300;

  // Above everything on the site, whatever its z-index or the boxes around the tour.
  function lift(st) {
    var el = st.frame.el;
    if (!el.showPopover || el.hasAttribute('popover')) return;
    try { el.style.display = 'block'; el.setAttribute('popover', 'manual'); el.showPopover(); st.lifted = true; } catch (e) { el.removeAttribute('popover'); }
  }
  function lower(st) {
    if (!st.lifted) return;
    st.lifted = false;
    try { st.frame.el.hidePopover(); } catch (e) { /* already down */ }
    st.frame.el.removeAttribute('popover');
  }
  // The phone's back button closes the tour rather than leaving the site.
  function watchBack(st) {
    if (!window.CloseWatcher) return;
    try { st.back = new CloseWatcher(); st.back.onclose = function () { st.back = null; if (expanded === st) collapse(); }; } catch (e) { /* back works as usual */ }
  }
  function unwatchBack(st) { if (st.back) { var b = st.back; st.back = null; b.onclose = null; b.destroy(); } }

  function cssOnce() {
    if (cssOnce.done) return;
    cssOnce.done = true;
    var css = 'iframe[data-viewora-full]::backdrop{background:transparent!important}';
    try { var sh = new CSSStyleSheet(); sh.replaceSync(css); document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sh]); return; } catch (e) { /* older browser */ }
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  }

  // Slow start, long glide, soft landing: cubic-bezier(.4,.05,.1,1).
  function ease(x) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    var lo = 0, hi = 1, t = x;
    for (var i = 0; i < 18; i++) {
      t = (lo + hi) / 2;
      if (3 * (1 - t) * (1 - t) * t * 0.4 + 3 * (1 - t) * t * t * 0.1 + t * t * t < x) lo = t; else hi = t;
    }
    return 3 * (1 - t) * (1 - t) * t * 0.05 + 3 * (1 - t) * t * t + t * t * t;
  }

  // Corner sizes [tl, tr, br, bl] of whatever rounds the tour off on this page.
  function corners(el) {
    var r = el.getBoundingClientRect(), n = el;
    for (var i = 0; n && n.nodeType === 1 && i < 5; i++, n = n.parentNode) {
      var b = n.getBoundingClientRect();
      if (Math.abs(b.width - r.width) > 6 || Math.abs(b.height - r.height) > 6) break;
      var cs = getComputedStyle(n), c = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(function (v) { return parseFloat(v) || 0; });
      if (c[0] || c[1] || c[2] || c[3]) return c;
    }
    return [0, 0, 0, 0];
  }

  // Draw the iframe (laid out at st.w x st.h) over a box between its place (e = 0)
  // and the whole window (e = 1).
  function place(st, e) {
    var el = st.frame.el, r = st.ph.getBoundingClientRect();
    var vw = window.innerWidth, vh_ = window.innerHeight, W = st.w, H = st.h;
    var x = r.left * (1 - e), y = r.top * (1 - e), w = r.width + (vw - r.width) * e, h = r.height + (vh_ - r.height) * e;
    var s = Math.max(w / W, h / H), cx = Math.max(0, (W - w / s) / 2), cy = Math.max(0, (H - h / s) / 2);
    var rad = st.corners.map(function (c) { return (c * (1 - e) / s).toFixed(2) + 'px'; }).join(' ');
    var c = 'inset(' + cy.toFixed(2) + 'px ' + cx.toFixed(2) + 'px round ' + rad + ')';
    // st.bx, st.by: fixed inside a transformed parent isn't at 0,0.
    el.style.translate = (x + w / 2 - W * s / 2 - st.bx).toFixed(2) + 'px ' + (y + h / 2 - H * s / 2 - st.by).toFixed(2) + 'px';
    el.style.scale = s.toFixed(5);
    el.style.webkitClipPath = c; el.style.clipPath = c;
    // The part of the tour in view, across and down: it frames its picture for that
    // part, so nothing shifts when it gets its real size.
    return { zoom: h / H / s, across: w / W / s };
  }

  function run(st, from, to, ms, done) {
    var t0 = null, my = st.run = {};
    function step(t) {
      if (st.run !== my) return;
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / ms), e = from + (to - from) * ease(p);
      var seen = place(st, st.e = e);
      reply(st.frame.el, st.frame.origin, { type: 'fullscreen-zoom', zoom: seen.zoom, across: seen.across });
      if (p < 1) requestAnimationFrame(step); else done();
    }
    requestAnimationFrame(step);
  }

  // On another company's site the tour runs in a process of its own, and a new size
  // reaches it a few frames late: its old picture would sit in a corner on black.
  // So the tour hands over a still of what it shows, laid on top until it is ready.
  var APART = !/(^|\.)viewora\.software$/.test(location.hostname);
  function withStill(st, resize) {
    if (!APART) return resize();
    var done = false, frame = st.frame, closing = st.leaving;
    function go(picture) {
      if (done) return;
      done = true;
      if (st.still === go) st.still = null;
      if (!frame.el.isConnected || expanded !== st || st.leaving !== closing) return; // closed meanwhile
      var cover = picture && layStill(st, picture);
      if (cover) {
        var late, ready = frame.el.__vwReady = function () { clearTimeout(late); if (frame.el.__vwReady === ready) frame.el.__vwReady = null; cover.remove(); };
        late = setTimeout(ready, 1200);
      }
      resize();
    }
    st.still = go;
    setTimeout(go, 200); // no answer: an older tour, or a picture the browser won't share
    reply(frame.el, frame.origin, { type: 'fullscreen-still' });
  }
  function layStill(st, picture) {
    try {
      var full = st.e === 1, r = full ? { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight } : st.ph.getBoundingClientRect(), c = document.createElement('canvas');
      c.width = picture.width; c.height = picture.height;
      c.getContext('2d').drawImage(picture, 0, 0);
      if (picture.close) picture.close();
      c.setAttribute('aria-hidden', 'true');
      set(c, { position: 'fixed', inset: 'auto', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', objectFit: 'cover', margin: '0', padding: '0', border: '0', maxWidth: 'none', maxHeight: 'none', zIndex: '2147483647', pointerEvents: 'none', borderRadius: full ? '0' : st.corners.map(function (v) { return v + 'px'; }).join(' ') });
      document.body.appendChild(c);
      if (c.showPopover) { c.setAttribute('popover', 'manual'); c.showPopover(); }
      return c;
    } catch (e) { return null; }
  }

  function clearPlace(el) { el.style.translate = 'none'; el.style.scale = 'none'; el.style.webkitClipPath = 'none'; el.style.clipPath = 'none'; }

  function say(st, expanded, moving) { reply(st.frame.el, st.frame.origin, { type: 'fullscreen-state', expanded: expanded, moving: moving }); }

  // The size the tour's own page has now, to the fraction: a rounded one would
  // make it lay itself out again before the growth.
  function inner(cs, side, a, b) {
    var n = parseFloat(cs[side]) || 0;
    if (cs.boxSizing === 'border-box') n -= (parseFloat(cs['border' + a + 'Width']) || 0) + (parseFloat(cs['border' + b + 'Width']) || 0) + (parseFloat(cs['padding' + a]) || 0) + (parseFloat(cs['padding' + b]) || 0);
    return n;
  }

  function expand(f) {
    dropLost();
    if (expanded) return;
    if (f.el.__vwReady) f.el.__vwReady();
    var el = f.el, r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    var ph = document.createElement('div');
    ph.setAttribute('aria-hidden', 'true');
    var out = cs.position === 'absolute' || cs.position === 'fixed';
    set(ph, { width: r.width + 'px', height: r.height + 'px', margin: cs.margin, display: cs.display === 'inline' ? 'inline-block' : cs.display, verticalAlign: cs.verticalAlign, flex: '0 0 auto', visibility: 'hidden', pointerEvents: 'none' });
    if (out) set(ph, { position: 'absolute', inset: '0', width: 'auto', height: 'auto', margin: '0' });
    var st = expanded = {
      frame: f, ph: ph, style: el.getAttribute('style') || '', scrollY: window.scrollY, overflow: document.documentElement.style.overflow, corners: corners(el), bx: 0, by: 0, e: 0,
      w: inner(cs, 'width', 'Left', 'Right') || r.width, h: inner(cs, 'height', 'Top', 'Bottom') || r.height
    };
    el.parentNode.insertBefore(ph, el);
    cssOnce();
    el.setAttribute('data-viewora-full', '');
    say(st, true, true); // the tour puts its buttons away
    lift(st);
    watchBack(st);

    if (reduced()) {
      set(el, { position: 'fixed', inset: '0', width: '100vw', height: vh(), margin: '0', maxWidth: 'none', maxHeight: 'none', padding: '0', border: '0', zIndex: '2147483647', transition: 'none' });
      document.documentElement.style.overflow = 'hidden';
      st.settled = true;
      say(st, true, false);
      return;
    }

    set(el, { position: 'fixed', inset: 'auto', top: '0px', left: '0px', width: st.w + 'px', height: st.h + 'px', boxSizing: 'content-box', margin: '0', maxWidth: 'none', maxHeight: 'none', minWidth: '0', minHeight: '0', padding: '0', zIndex: '2147483647', border: '0', borderRadius: '0px', opacity: '1', transition: 'none', transformOrigin: '0 0', background: '#000' });
    var at = el.getBoundingClientRect(); st.bx = at.left; st.by = at.top;
    place(st, 0);
    run(st, 0, 1, GROW, function () {
      withStill(st, function () {
        set(el, { width: '100vw', height: vh() });
        clearPlace(el);
        document.documentElement.style.overflow = 'hidden';
        st.settled = true;
        say(st, true, false);
      });
    });
  }

  function restore(st) {
    var el = st.frame.el;
    st.run = null;
    unwatchBack(st);
    lower(st);
    el.removeAttribute('data-viewora-full');
    el.setAttribute('style', st.style);
    if (st.ph.parentNode) st.ph.parentNode.removeChild(st.ph);
    document.documentElement.style.overflow = st.overflow;
    window.scrollTo(0, st.scrollY);
    say(st, false, false);
  }

  function collapse() {
    dropLost();
    var st = expanded;
    if (!st || st.leaving) return;
    st.leaving = true;
    var big = st.settled;
    function leave() { if (expanded === st) { expanded = null; restore(st); } }
    if (st.frame.el.__vwReady) st.frame.el.__vwReady();
    if (reduced() || !st.e) return leave();
    if (st.settled) { st.w = window.innerWidth; st.h = window.innerHeight; }
    document.documentElement.style.overflow = st.overflow;
    say(st, true, true);
    run(st, st.e, 0, SHRINK, function () { if (big) withStill(st, leave); else leave(); }); // from wherever it has got to
  }

  // The site took the tour away while it filled the window: let the page scroll again.
  function dropLost() {
    var st = expanded;
    if (!st || st.frame.el.isConnected) return;
    expanded = null;
    st.run = null;
    unwatchBack(st);
    if (st.frame.el.__vwReady) st.frame.el.__vwReady();
    if (st.ph.parentNode) st.ph.parentNode.removeChild(st.ph);
    document.documentElement.style.overflow = st.overflow;
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== 'viewora') return;
    var frames = viewoFrames();
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      // Only trust the real iframe window, from the real Viewora origin.
      if (e.source !== f.el.contentWindow || e.origin !== f.origin) continue;
      // The tour answers a hello with its first frame: greeting that back would never end.
      if (d.type === 'first-frame') { reveal(f); return; }
      reply(f.el, f.origin, { type: 'hello', grows: true });
      if (d.type === 'fullscreen' && d.action === 'enter') expand(f);
      if (d.type === 'fullscreen-still' && expanded && expanded.frame.el === f.el && expanded.still) expanded.still(d.picture);
      if (d.type === 'fullscreen-ready' && f.el.__vwReady) f.el.__vwReady();
      if (d.type === 'fullscreen' && d.action === 'exit' && expanded && expanded.frame.el === f.el) collapse();
      return;
    }
  });

  // Announce ourselves so the viewer knows it can ask us to expand it.
  function announce() {
    var frames = viewoFrames();
    for (var i = 0; i < frames.length; i++) {
      (function (f) {
        if (f.el.__vwHello === f.el.src) return; // greeted already
        f.el.__vwHello = f.el.src;
        prepare(f);
        reply(f.el, f.origin, { type: 'hello', grows: true });
        if (!f.el.__vwHooked) { f.el.__vwHooked = true; f.el.addEventListener('load', function () { reply(f.el, f.origin, { type: 'hello', grows: true }); }); }
      })(frames[i]);
    }
  }
  announce();
  if (document.readyState !== 'complete') window.addEventListener('load', announce);
  // Sites change their own page all the time (tickers, counters, menus). Only a
  // new iframe concerns us, and looking for one must not cost a drag its frames.
  function bringsFrame(changes) {
    for (var i = 0; i < changes.length; i++) {
      if (changes[i].type === 'attributes') { if (changes[i].target.tagName === 'IFRAME') return true; continue; }
      for (var j = 0, added = changes[i].addedNodes; j < added.length; j++) {
        var n = added[j];
        if (n.nodeType === 1 && (n.tagName === 'IFRAME' || (n.firstElementChild && n.getElementsByTagName('iframe').length))) return true;
      }
    }
    return false;
  }
  if ('MutationObserver' in window) new MutationObserver(function (changes) { if (expanded) dropLost(); if (bringsFrame(changes)) announce(); }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

  // First in line, so one press closes the tour and not also a popup it sits in.
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && expanded) { e.stopImmediatePropagation(); collapse(); } }, true);
  window.addEventListener('orientationchange', function () { if (expanded) setTimeout(function () { if (expanded && expanded.settled && !expanded.leaving) expanded.frame.el.style.height = vh(); }, 120); });
  window.addEventListener('resize', function () { if (expanded && expanded.settled && !expanded.leaving) expanded.frame.el.style.height = vh(); });
})();
