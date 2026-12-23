/* The build: a small swarm of cursors draws a box around each part of the page,
   then types its text letter by letter. Runs once per browser session, in the
   Modern view only, and never when the visitor asks for reduced motion. */
(function () {
  const KEY = 'rp_agents_views';
  const root = document.documentElement;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) { root.classList.remove('rp-pre'); return; }
  const viewName = () => (location.pathname.replace(/\/+$/, '') || '/home').slice(1) || 'home';
  const seenViews = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
  const markSeen = (v) => { try { const a = seenViews(); if (!a.includes(v)) a.push(v); sessionStorage.setItem(KEY, JSON.stringify(a)); } catch (e) {} };

  const L = {
    en: { agents: 'agents', parts: 'parts', words: 'words written', done: (n, s) => `Written by <b>${n}</b> agents in <b>${s}</b> s`, skip: 'Skip', writing: 'writing' },
    tr: { agents: 'ajan', parts: 'parça', words: 'kelime yazıldı', done: (n, s) => `<b>${n}</b> ajan <b>${s}</b> saniyede yazdı`, skip: 'Geç', writing: 'yazıyor' },
    ar: { agents: 'وكلاء', parts: 'أجزاء', words: 'كلمة كُتبت', done: (n, s) => `كتبها <b>${n}</b> وكيلًا في <b>${s}</b> ث`, skip: 'تخطٍّ', writing: 'يكتب' }
  };
  const t = () => L[(root.lang || 'en').slice(0, 2)] || L.en;

  const css = `
  #rpOv{position:absolute;left:0;top:0;width:100%;pointer-events:none;z-index:9000;overflow:hidden}
  #rpOv .rp-box{position:absolute;border:1.5px dashed #3fd4ff;background:rgba(63,212,255,.05);border-radius:3px;width:0;height:0;transition:width .34s ease-out,height .34s ease-out,opacity .3s}
  #rpOv .rp-box em{position:absolute;left:-1px;top:-21px;font:500 11px/1 'JetBrains Mono',monospace;font-style:normal;background:#3fd4ff;color:#04141a;padding:4px 6px;border-radius:3px;white-space:nowrap}
  #rpOv .rp-box.done{opacity:0}
  #rpOv .rp-ag{position:absolute;left:0;top:0;width:18px;height:22px;transition:transform .55s cubic-bezier(.3,.7,.3,1),opacity .5s;will-change:transform}
  #rpOv .rp-ag svg{width:100%;height:100%;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
  #rpOv .rp-ag.gone{opacity:0}
  rp-h{opacity:0}
  rp-v.c{box-shadow:2px 0 0 #3fd4ff}
  [data-rp]:not(.rp-on){opacity:0 !important}
  [data-rp]{transition:opacity .4s}
  #rpPill{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9001;display:flex;align-items:center;gap:12px;padding:8px 8px 8px 14px;border-radius:999px;background:rgba(19,19,22,.94);color:#f3f0ea;border:1px solid #29292f;box-shadow:0 10px 30px rgba(0,0,0,.35);font:13px/1.2 var(--text-font, system-ui), sans-serif;white-space:nowrap;max-width:calc(100vw - 24px)}
  #rpPill .faces{display:flex}
  #rpPill .faces i{width:16px;height:16px;border-radius:50%;border:2px solid #131316;margin-left:-6px;background:#3fd4ff}
  #rpPill .faces i:nth-child(2){background:#fff}#rpPill .faces i:nth-child(3){background:#ff7a1f}#rpPill .faces i:nth-child(4){background:#7b7bff}
  #rpPill .cnt{color:#a29f98}#rpPill .cnt b{color:#f3f0ea}
  #rpPill .prog{width:90px;height:4px;border-radius:4px;background:#29292f;overflow:hidden}
  #rpPill .prog i{display:block;height:100%;width:0;background:#3fd4ff;transition:width .3s}
  #rpPill button{min-height:32px;border-radius:999px;border:0;cursor:pointer;font:700 13px/1 inherit;padding:0 12px;color:#04141a;background:#3fd4ff}
  #rpPill button.sp{background:#1a1a1e;color:#f3f0ea}
  @media(max-width:560px){#rpPill .prog,#rpPill .faces,#rpPill .wd{display:none}#rpPill{gap:8px}}
  `;

  const AG = 12;
  const COLORS = ['#3fd4ff', '#ffffff', '#c9c6bf', '#3fd4ff', '#8fe6ff', '#ffffff'];
  const arrow = (c) => `<svg viewBox="0 0 18 22" aria-hidden="true"><path d="M1 1l15 10.5-6.6 1.2L13 20.5l-3 1.2-3.6-7.8L1 18z" fill="${c}" stroke="#0b0b0d" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  const PICK = 'h1,h2,h3,h4,p,li,.btn,dt,dd';
  const SKIP = '#nav,#site-loader,#rpOv,#rpPill,footer,.orb,#chatOrb,#chatPanel,.chat,.lb,.ph-name,.ph-photo,svg,canvas,script,style,.sr-only,[aria-hidden="true"],.news-marquee,.ticker,#toast,#ixTime';

  let ov, pill, agents = [], queue = [], layers = [], built = 0, speed = 1, timer = 0, run = 0, t0 = 0, words = 0, over = false;
  const typing = new Set();
  let io;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function visible(el) {
    if (!el.getClientRects().length) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  }

  function candidates() {
    const main = document.querySelector('main') || document.body;
    const all = [...main.querySelectorAll(PICK)].filter((el) => !el.closest(SKIP) && visible(el) && el.textContent.trim());
    // keep the outermost text block only: a list item that holds a paragraph is one layer
    const set = new Set(all);
    const out = all.filter((el) => { let p = el.parentElement; while (p && p !== main) { if (set.has(p)) return false; p = p.parentElement; } return true; });
    return out.slice(0, 120);
  }

  function textsIn(el) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => !n.data.trim() || n.parentElement.closest('svg,textarea,input,select') || !n.parentElement.getClientRects().length
        ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    });
    const r = []; while (w.nextNode()) r.push(w.currentNode); return r;
  }

  function write(el, a, sp, done) {
    const parts = textsIn(el).map((n) => {
      const w = document.createElement('rp-w'), v = document.createElement('rp-v'), h = document.createElement('rp-h');
      h.textContent = n.data; n.replaceWith(w); w.append(v, h);
      return { n, w, v, h, s: n.data, k: 0 };
    });
    if (!parts.length) { done(); return; }
    const total = parts.reduce((x, p) => x + p.s.length, 0);
    const ms = Math.min(1600, Math.max(300, total * 12)) / sp;
    const job = { end() { parts.forEach((p) => p.w.isConnected && p.w.replaceWith(p.n)); typing.delete(job); } };
    typing.add(job);
    let got = 0, last = performance.now(), moved = 0;
    const step = (now) => {
      if (!typing.has(job)) return;
      got += total * Math.max(0, Math.min(now - last, 80)) / ms; last = now;
      if (got >= total) { job.end(); words += parts.reduce((x, p) => x + p.s.trim().split(/\s+/).length, 0); done(); return; }
      let left = Math.floor(got), cur = null;
      parts.forEach((p) => {
        const k = Math.min(p.s.length, left); left -= k; if (k) cur = p;
        if (k !== p.k) { p.k = k; p.v.textContent = p.s.slice(0, k); p.h.textContent = p.s.slice(k); }
      });
      parts.forEach((p) => p.v.classList.toggle('c', p === cur));
      if (cur && now - moved > 70) {
        moved = now;
        const q = cur.v.getClientRects(), c = q[q.length - 1];
        if (c) place(a, c.right + scrollX + 3, c.top + scrollY + c.height * 0.55, 80);
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const sizeOv = () => { if (ov) ov.style.height = document.documentElement.scrollHeight + 'px'; };
  function place(a, x, y, ms) { a.el.style.transitionDuration = ms + 'ms'; a.el.style.transform = `translate(${x}px,${y}px)`; a.x = x; a.y = y; }
  function rectOf(el) { const r = el.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }
  function tagOf(el) {
    const n = el.tagName.toLowerCase();
    if (el.classList.contains('btn')) return 'button';
    return { p: 'text', li: 'item', dt: 'label', dd: 'value' }[n] || n;
  }

  function count() {
    if (!pill) return;
    const all = layers.length;
    built = layers.filter((x) => x.classList.contains('rp-on')).length - typing.size;
    const s = t();
    pill.querySelector('.cnt').innerHTML = `<b>${AG}</b> ${s.agents} · <b>${Math.max(0, built)}</b> / ${all} ${s.parts}<span class="wd"> · <b>${words}</b> ${s.words}</span>`;
    pill.querySelector('.prog i').style.width = (all ? built / all * 100 : 0) + '%';
  }

  function cleanup(delay) {
    const o = ov, p = pill, ls = layers, i = io;
    ov = null; pill = null; agents = []; queue = []; layers = []; io = null; active = false;
    if (i) i.disconnect();
    setTimeout(() => {
      ls.forEach((x) => { x.classList.remove('rp-on'); x.removeAttribute('data-rp'); });
      if (o) o.remove();
      if (p) { p.style.transition = 'opacity .5s'; p.style.opacity = '0'; setTimeout(() => p.remove(), 600); }
    }, delay);
  }

  function finish() {
    if (over) return; over = true; run++; clearTimeout(timer); clearInterval(guard);
    markSeen(current);
    agents.forEach((a) => a.el.classList.add('gone'));
    const s = Math.max(1, Math.round((performance.now() - t0) / 1000));
    pill.querySelector('.cnt').innerHTML = t().done(AG, s);
    pill.querySelectorAll('button').forEach((b) => (b.hidden = true));
    pill.querySelector('.prog i').style.width = '100%';
    cleanup(2600);
  }

  function work(a, my) {
    if (my !== run) return;
    const mid = scrollY + innerHeight / 2;
    queue.sort((p, q) => Math.abs(rectOf(p).y - mid) - Math.abs(rectOf(q).y - mid));
    const el = queue.shift();
    if (!el) { a.busy = false; count(); if (built >= layers.length) finish(); return; }
    if (el.classList.contains('rp-on')) { work(a, my); return; }
    a.busy = true;
    const r = rectOf(el);
    if (!r.w || !r.h) { el.classList.add('rp-on'); count(); work(a, my); return; }
    const sp = speed * (1 + queue.length / 8);
    const t1 = Math.min(800, Math.max(200, Math.hypot(r.x - a.x, r.y - a.y) * 0.8)) / sp;
    place(a, r.x - 4, r.y - 4, t1);
    setTimeout(() => {
      if (my !== run) return;
      const b = document.createElement('div');
      b.className = 'rp-box'; b.style.left = r.x + 'px'; b.style.top = r.y + 'px';
      b.style.transitionDuration = (340 / sp) + 'ms';
      b.innerHTML = `<em>${esc(tagOf(el) + ' · ' + Math.round(r.w) + '×' + Math.round(r.h))}</em>`;
      ov.appendChild(b);
      requestAnimationFrame(() => requestAnimationFrame(() => { b.style.width = r.w + 'px'; b.style.height = r.h + 'px'; }));
      place(a, r.x + r.w - 6, r.y + r.h - 6, 340 / sp);
      setTimeout(() => {
        if (my !== run) return;
        el.classList.add('rp-on');
        b.firstChild.textContent = `agent ${agents.indexOf(a) + 1} · ${t().writing} ${tagOf(el)}`;
        write(el, a, sp, () => {
          if (my !== run) return;
          count();
          setTimeout(() => { b.classList.add('done'); setTimeout(() => b.remove(), 320); }, 220 / sp);
          if (built >= layers.length) { finish(); return; }
          work(a, my);
        });
      }, 380 / sp);
    }, t1 + 30);
  }

  function wander(my) {
    if (my !== run) return;
    const vis = queue.length ? rectOf(queue[0]) : null;
    agents.forEach((a) => {
      if (a.busy || a.el.classList.contains('gone')) return;
      const cx = vis ? vis.x + vis.w / 2 : innerWidth / 2, cy = vis ? vis.y + vis.h / 2 : scrollY + innerHeight / 2;
      place(a, cx + (Math.random() - 0.5) * Math.min(innerWidth, 700), cy + (Math.random() - 0.5) * 240, 900);
    });
    timer = setTimeout(() => wander(my), 1000);
  }
  let guard = 0;
  function watch(my) {
    const since = new Map();
    guard = setInterval(() => {
      if (my !== run) return clearInterval(guard);
      const now = performance.now();
      layers.forEach((el) => {
        if (el.classList.contains('rp-on')) return;
        const r = el.getBoundingClientRect();
        const inView = r.bottom > 0 && r.top < innerHeight;
        if (!inView) { since.delete(el); return; }
        if (!since.has(el)) since.set(el, now);
        else if (now - since.get(el) > 2500) { el.classList.add('rp-on'); queue = queue.filter((x) => x !== el); count(); }
      });
      if (layers.length && layers.every((x) => x.classList.contains('rp-on')) && !typing.size) finish();
    }, 500);
  }
  const kick = (my) => agents.forEach((a) => { if (!a.busy && queue.length) work(a, my); });

  function skip() {
    run++; clearTimeout(timer); [...typing].forEach((j) => j.end()); queue = [];
    layers.forEach((x) => x.classList.add('rp-on')); built = layers.length;
    if (ov) ov.querySelectorAll('.rp-box').forEach((n) => n.remove());
    count(); finish();
  }

  let tries = 0, active = false, current = '', styled = false;
  function start() {
    if (active) return;
    if (root.dataset.mode && root.dataset.mode !== 'modern') { root.classList.remove('rp-pre'); return; }
    current = viewName();
    if (current !== 'home' || seenViews().includes(current)) { root.classList.remove('rp-pre'); return; }
    layers = candidates();
    // the page renders its content a moment after the intro or a page switch; wait for it
    if (layers.length < 4) { if (++tries < 20) setTimeout(start, 400); else root.classList.remove('rp-pre'); return; }
    tries = 0; active = true; over = false; built = 0; words = 0; speed = 1; agents = []; queue = [];
    if (!styled) { const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st); styled = true; }
    ov = document.createElement('div'); ov.id = 'rpOv'; ov.setAttribute('aria-hidden', 'true'); document.body.appendChild(ov);
    pill = document.createElement('div'); pill.id = 'rpPill';
    pill.innerHTML = `<span class="faces" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="cnt" aria-live="polite"></span><span class="prog" aria-hidden="true"><i></i></span><button type="button" class="sp">1x</button><button type="button" class="sk">${esc(t().skip)}</button>`;
    document.body.appendChild(pill);
    pill.querySelector('.sk').addEventListener('click', skip);
    pill.querySelector('.sp').addEventListener('click', (e) => { speed = speed >= 4 ? 1 : speed * 2; e.currentTarget.textContent = speed + 'x'; });

    run++; const my = run;
    layers.forEach((x) => x.setAttribute('data-rp', ''));
    root.classList.remove('rp-pre');
    for (let i = 0; i < AG; i++) {
      const el = document.createElement('div'); el.className = 'rp-ag'; el.innerHTML = arrow(COLORS[i % COLORS.length]); ov.appendChild(el);
      const a = { el, busy: false, x: 0, y: 0 }; agents.push(a);
      place(a, innerWidth * (0.2 + Math.random() * 0.6), scrollY + innerHeight * (0.1 + Math.random() * 0.5), 0);
    }
    sizeOv(); new ResizeObserver(sizeOv).observe(document.body);
    t0 = performance.now(); count();
    // parts in view go first; the rest join the queue as they scroll into view
    io = new IntersectionObserver((es) => {
      es.forEach((en) => {
        if (!en.isIntersecting) return; io.unobserve(en.target);
        if (!en.target.classList.contains('rp-on') && !queue.includes(en.target)) { queue.push(en.target); kick(run); }
      });
    }, { threshold: 0.05 });
    layers.forEach((x) => io.observe(x));
    wander(my); watch(my);
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && active && !over) skip(); });
  document.addEventListener('view:changed', () => {
    if (active && !over) skip();
    if ((!root.dataset.mode || root.dataset.mode === 'modern') && viewName() === 'home' && !seenViews().includes('home')) root.classList.add('rp-pre');
    // a new page: let it render, then write it
    const later = () => { if (active) return setTimeout(later, 300); tries = 0; setTimeout(start, 450); };
    setTimeout(later, 50);
  });

  const go = () => setTimeout(start, 350);
  if (document.body.classList.contains('is-ready')) go();
  else document.addEventListener('loader:done', go, { once: true });
})();
