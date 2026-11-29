/*! Viewora embed helper. Paints a real tour poster while the iframe starts and
 *  lets it go full screen on iPhone and browsers without iframe fullscreen.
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

  var MS = 240;
  function reduced() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function vh() { return window.innerHeight + 'px'; }
  function px(r) { return { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' }; }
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
    setTimeout(function () { reveal(f); }, 10000);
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

  // Grow the iframe from where it sits to the full screen. A placeholder keeps
  // the host page from jumping, and the black backdrop means no white flash
  // while the tour re-lays out.
  function expand(f) {
    if (expanded) return;
    var el = f.el, r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    var ph = document.createElement('div');
    ph.setAttribute('aria-hidden', 'true');
    set(ph, { width: r.width + 'px', height: r.height + 'px', margin: cs.margin, display: cs.display === 'inline' ? 'inline-block' : cs.display, verticalAlign: cs.verticalAlign, flex: '0 0 auto' });
    el.parentNode.insertBefore(ph, el);
    expanded = { frame: f, style: el.getAttribute('style') || '', scrollY: window.scrollY, ph: ph, radius: cs.borderRadius };
    set(el, px(r));
    set(el, { position: 'fixed', margin: '0', maxWidth: 'none', zIndex: '2147483647', border: '0', background: '#000', borderRadius: expanded.radius, transition: 'none', willChange: 'top,left,width,height' });
    document.documentElement.style.overflow = 'hidden';
    void el.offsetWidth; // commit the starting box before animating
    if (!reduced()) el.style.transition = 'top ' + MS + 'ms ease, left ' + MS + 'ms ease, width ' + MS + 'ms ease, height ' + MS + 'ms ease, border-radius ' + MS + 'ms ease';
    set(el, { top: '0px', left: '0px', width: '100vw', height: vh(), borderRadius: '0px' });
    reply(el, f.origin, { type: 'fullscreen-state', expanded: true });
  }

  function collapse() {
    if (!expanded) return;
    var st = expanded, el = st.frame.el;
    expanded = null;
    function finish() {
      el.setAttribute('style', st.style);
      if (st.ph.parentNode) st.ph.parentNode.removeChild(st.ph);
      document.documentElement.style.overflow = '';
      window.scrollTo(0, st.scrollY);
    }
    reply(el, st.frame.origin, { type: 'fullscreen-state', expanded: false });
    if (reduced()) return finish();
    set(el, px(st.ph.getBoundingClientRect()));
    el.style.borderRadius = st.radius;
    setTimeout(finish, MS + 40);
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || d.source !== 'viewora') return;
    var frames = viewoFrames();
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      // Only trust the real iframe window, from the real Viewora origin.
      if (e.source !== f.el.contentWindow || e.origin !== f.origin) continue;
      reply(f.el, f.origin, { type: 'hello' });
      if (d.type === 'first-frame') reveal(f);
      if (d.type === 'fullscreen' && d.action === 'enter') expand(f);
      if (d.type === 'fullscreen' && d.action === 'exit') collapse();
      return;
    }
  });

  // Announce ourselves so the viewer knows it can ask us to expand it.
  function announce() {
    var frames = viewoFrames();
    for (var i = 0; i < frames.length; i++) {
      (function (f) {
        prepare(f);
        reply(f.el, f.origin, { type: 'hello' });
        if (!f.el.__vwHooked) { f.el.__vwHooked = true; f.el.addEventListener('load', function () { reply(f.el, f.origin, { type: 'hello' }); }); }
      })(frames[i]);
    }
  }
  announce();
  if (document.readyState !== 'complete') window.addEventListener('load', announce);
  if ('MutationObserver' in window) new MutationObserver(announce).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') collapse(); });
  window.addEventListener('orientationchange', function () { if (expanded) setTimeout(function () { if (expanded) expanded.frame.el.style.height = vh(); }, 120); });
  window.addEventListener('resize', function () { if (expanded) expanded.frame.el.style.height = vh(); });
})();
