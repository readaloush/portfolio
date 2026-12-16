(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let state = null;
  let tab = 'profile';
  let dirty = false;
  let trLang = 'tr', trItems = [], trQuery = '', trMissing = false;

  // ── Editing language ────────────────────────────────────────────────
  // The site's base text is English; Türkçe and العربية are stored as
  // translations keyed by that English text. The admin picks one language
  // after logging in and every text box then reads and writes that language.
  const EDIT_KEY = 'rp_edit_lang';
  const LANG_NAMES = { en: 'English', tr: 'Türkçe', ar: 'العربية' };
  let editLang = (() => { try { const v = sessionStorage.getItem(EDIT_KEY); return LANG_NAMES[v] ? v : ''; } catch { return ''; } })();
  const L = () => editLang || 'en';
  const CORE = () => window.I18N_CORE || {};
  const nrm = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
  const lastKey = (path) => path.split('.').filter((k) => !/^\d+$/.test(k)).pop() || '';
  function isTr(path) {
    if (!path || /^(translations|socials)(\.|$)/.test(path) || path === 'profile.name') return false;
    const k = lastKey(path);
    const skip = CORE().SKIP;
    return !(skip && skip.test(k));
  }
  const seedDict = (lang) => (window.I18N_DICTS || {})[lang] || {};
  function trMap(lang) {
    state.translations = state.translations || {};
    return (state.translations[lang] = state.translations[lang] || {});
  }
  function originMap() {
    state.translations = state.translations || {};
    return (state.translations.origin = state.translations.origin || {});
  }
  const originOf = (text) => ((state.translations || {}).origin || {})[nrm(text)] || '';

  // What a text box shows in the current editing language.
  function shown(path, base) {
    if (base === undefined) base = get(path);
    if (L() === 'en' || !isTr(path) || typeof base !== 'string') return base;
    const k = nrm(base);
    if (!k) return '';
    if (originOf(base) === L()) return base;
    const own = ((state.translations || {})[L()] || {})[k];
    if (own) return own;
    const seed = seedDict(L())[k];
    if (seed) return seed;
    const core = CORE();
    if (core.DATEISH && core.DATEISH.test(lastKey(path)) || core.LOOKS_DATE && core.LOOKS_DATE.test(k)) return core.localDate ? core.localDate(base, L()) : '';
    return '';
  }

  function countText(text) {
    const k = nrm(text);
    let n = 0;
    const walk = (o, path) => {
      if (Array.isArray(o)) return o.forEach((v, i) => walk(v, path + '.' + i));
      if (o && typeof o === 'object') return Object.keys(o).forEach((key) => walk(o[key], path ? path + '.' + key : key));
      if (typeof o === 'string' && nrm(o) === k && isTr(path)) n++;
    };
    walk(state, '');
    return n;
  }

  // English edits: carry the existing translations over to the new English text.
  function rekey(oldText, newText) {
    const ko = nrm(oldText), kn = nrm(newText);
    if (!ko || !kn || ko === kn) return;
    const tr = state.translations || {};
    const shared = countText(oldText) > 0;
    const origin = tr.origin || {};
    if (origin[ko]) {
      const lo = origin[ko];
      if (lo !== 'en') { const m = trMap(lo); if (m[kn] == null) m[kn] = oldText; }
      if (!shared) delete origin[ko];
    }
    for (const lang of Object.keys(LANG_NAMES)) {
      if (lang === 'en') continue;
      const m = tr[lang];
      const had = m && m[ko] != null ? m[ko] : seedDict(lang)[ko];
      if (had == null) continue;
      const mm = trMap(lang);
      if (mm[kn] == null && seedDict(lang)[kn] == null) mm[kn] = had;
      if (!shared && m && m[ko] != null) delete m[ko];
    }
  }

  // Typing changes one box; the bookkeeping (which English text a translation
  // belongs to) is settled once the box is left, so half-typed words never
  // become keys.
  function beginEdit(el, path) {
    if (el._edit) return el._edit;
    const base = get(path);
    const tr = L() !== 'en' && isTr(path);
    el._edit = {
      path,
      base: Array.isArray(base) ? base.slice() : base,
      mirror: tr && typeof base !== 'object' && (!nrm(base) || originOf(base) === L())
    };
    return el._edit;
  }

  function typeText(el, path, v) {
    const ed = beginEdit(el, path);
    if (L() === 'en' || !isTr(path) || ed.mirror) { set(path, v); return; }
    const kb = nrm(ed.base);
    const m = trMap(L());
    if (nrm(v)) m[kb] = v; else delete m[kb];
    dirty = true;
    markDirty();
  }

  function csvNext(el) { return el.value.split(',').map((x) => x.trim()).filter(Boolean); }

  function finishEdit(el) {
    const ed = el && el._edit;
    if (!ed) return;
    el._edit = null;
    const { path } = ed;
    if (el.dataset.csv) {
      const next = csvNext(el);
      const orig = Array.isArray(ed.base) ? ed.base : [];
      if (L() === 'en' || !isTr(path)) {
        set(path, next);
        if (L() === 'en') orig.forEach((o, i) => { if (i < next.length) rekey(o, next[i]); });
        return;
      }
      const arr = orig.slice();
      const o = originMap();
      const m = trMap(L());
      next.forEach((t, i) => {
        if (i >= orig.length) { arr.push(t); o[nrm(t)] = L(); return; }
        const b = orig[i];
        if (originOf(b) === L()) { arr[i] = t; o[nrm(t)] = L(); }
        else if (nrm(t) && nrm(t) !== nrm(shown(`${path}.${i}`, b) || b)) m[nrm(b)] = t;
      });
      arr.splice(next.length);
      set(path, arr);
      return;
    }
    const now = get(path);
    if (L() === 'en') { if (isTr(path) && typeof ed.base === 'string') rekey(ed.base, now); return; }
    if (!ed.mirror) return;
    const o = originMap();
    const kb = nrm(ed.base), kn = nrm(now);
    if (kb === kn) return;
    if (kb && countText(ed.base) === 0) delete o[kb];
    if (kn) o[kn] = L();
  }

  const get = (path) => path.split('.').reduce((o, k) => (o == null ? o : o[/^\d+$/.test(k) ? Number(k) : k]), state);
  function set(path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    let o = state;
    for (let i = 0; i < keys.length; i++) {
      const raw = keys[i];
      const key = /^\d+$/.test(raw) ? Number(raw) : raw;
      const nextRaw = i + 1 < keys.length ? keys[i + 1] : last;
      if (o[key] == null) o[key] = /^\d+$/.test(nextRaw) ? [] : {};
      o = o[key];
    }
    o[/^\d+$/.test(last) ? Number(last) : last] = value;
    dirty = true;
    markDirty();
  }

  let toastTimer;
  function toast(msg, bad = false) {
    const t = $('#toast');
    $('#toastText').textContent = msg;
    t.hidden = false;
    t.classList.toggle('bad', bad);
    requestAnimationFrame(() => t.classList.add('show'));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.classList.remove('show');
      setTimeout(() => (t.hidden = true), 350);
    }, 3200);
  }

  const markDirty = () => { $('#savedAt').textContent = dirty ? 'unsaved changes' : ''; };

  const TOKEN_KEY = 'rp_token';
  const getToken = () => {
    try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
  };
  const setToken = (t) => {
    try { t ? sessionStorage.setItem(TOKEN_KEY, t) : sessionStorage.removeItem(TOKEN_KEY); } catch {  }
  };

  const api = async (url, opts = {}) => {
    const headers = { ...(opts.headers || {}) };
    if (opts.body) headers['Content-Type'] = 'application/json';
    const token = getToken();
    if (token) headers.Authorization = 'Bearer ' + token;

    const res = await fetch(url, { credentials: 'same-origin', ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  };

  const dirAttr = (path) => (L() === 'ar' && isTr(path) ? ' dir="rtl" lang="ar"' : '');
  function srcHint(path) {
    if (!isTr(path)) return '';
    const base = get(path);
    if (typeof base !== 'string' || !nrm(base)) return '';
    const o = originOf(base);
    const cut = (x) => (x.length > 140 ? x.slice(0, 140) + '…' : x);
    if (L() === 'en') return o && o !== 'en' ? `<small class="src-hint warn">Written in ${esc(LANG_NAMES[o])} — type the English here and the ${esc(LANG_NAMES[o])} stays as its translation</small>` : '';
    if (o === L()) return `<small class="src-hint warn">No English yet — the site shows this text in every language until you add it</small>`;
    return `<small class="src-hint"><b>EN</b> ${esc(cut(nrm(base)))}</small>`;
  }
  const phFor = (path, ph) => {
    if (L() === 'en' || !isTr(path)) return ph;
    const base = nrm(get(path));
    return base ? `Not translated — the English is shown: ${base}` : ph;
  };

  const text = (label, path, ph = '') =>
    `<label>${esc(label)}<input type="text" data-path="${path}" value="${esc(shown(path) ?? '')}" placeholder="${esc(phFor(path, ph))}"${dirAttr(path)}>${srcHint(path)}</label>`;

  const num = (label, path, ph = '') =>
    `<label>${esc(label)}<input type="number" step="any" data-path="${path}" data-num="1" value="${esc(get(path) ?? '')}" placeholder="${esc(ph)}"></label>`;

  const area = (label, path, rows = 4, ph = '') =>
    `<label>${esc(label)}<textarea rows="${rows}" data-path="${path}" placeholder="${esc(phFor(path, ph))}"${dirAttr(path)}>${esc(shown(path) ?? '')}</textarea>${srcHint(path)}</label>`;

  const date = (label, path) =>
    `<label>${esc(label)}<input type="date" data-path="${path}" value="${esc(String(get(path) || '').slice(0, 10))}"></label>`;

  const bool = (label, path, hint = '') =>
    `<label class="check"><input type="checkbox" data-path="${path}" data-bool="1"${get(path) ? ' checked' : ''}>
      <span>${esc(label)}${hint ? `<em>${esc(hint)}</em>` : ''}</span></label>`;

  const csv = (label, path, ph = '') =>
    `<label>${esc(label)}<input type="text" data-path="${path}" data-csv="1" value="${esc((get(path) || []).map((t, i) => shown(`${path}.${i}`, t) || t).join(', '))}" placeholder="${esc(ph)}"${dirAttr(path)}></label>`;

  const head = (i, title, arrPath) => `<div class="item-head">
      <b>${esc(title)} ${String(i + 1).padStart(2, '0')}</b>
      <div class="item-tools">
        <button class="icon-btn" data-move="${arrPath}" data-i="${i}" data-dir="-1" title="Move up">↑</button>
        <button class="icon-btn" data-move="${arrPath}" data-i="${i}" data-dir="1" title="Move down">↓</button>
        <button class="icon-btn del" data-del="${arrPath}" data-i="${i}" title="Delete">✕</button>
      </div>
    </div>`;

  const addBtn = (arrPath, label, tpl) =>
    `<div class="row-actions"><button class="btn ghost tiny" data-add="${arrPath}" data-tpl="${esc(tpl)}">+ ${esc(label)}</button></div>`;

  const lines = (label, arrPath) => {
    const arr = get(arrPath) || [];
    return `<label>${esc(label)}</label><div class="lines">
      ${arr
        .map(
          (v, i) => `<div class="line-row">
            <textarea rows="2" data-path="${arrPath}.${i}" placeholder="${esc(phFor(`${arrPath}.${i}`, ''))}"${dirAttr(arrPath)}>${esc(shown(`${arrPath}.${i}`, v))}</textarea>
            <button class="icon-btn del" data-del="${arrPath}" data-i="${i}" title="Delete">✕</button>
          </div>`
        )
        .join('')}
      </div>${addBtn(arrPath, 'Add line', 'string')}`;
  };

  const caseFields = (base, kind) => {
    const ch = get(`${base}.challenges`) || [];
    return `<details class="case-fields"${get(`${base}.problem`) || ch.length ? ' open' : ''}>
      <summary>Detail page — opens when the ${kind} is clicked</summary>
      ${text('Slug — the address (optional)', `${base}.slug`, kind === 'project' ? 'waste-sorting  →  /projects/waste-sorting' : 'imax  →  /experience/imax')}
      ${text('One-line summary', `${base}.summary`, 'What it is, in one sentence')}
      <div class="grid two">
        ${text('Status', `${base}.status`, 'Shipped · Ongoing · Research')}
        ${text('My role', `${base}.role`, kind === 'project' ? 'Solo · Lead developer' : '')}
        ${text('Duration', `${base}.duration`, '3 months')}
        ${text('Team', `${base}.team`, 'Solo · 4 people')}
      </div>
      ${text('Pull quote (optional)', `${base}.quote`, 'The one line you would want remembered')}
      ${area('The problem', `${base}.problem`, 4)}
      ${area('The approach', `${base}.approach`, 4)}
      <label>Challenges &amp; solutions</label>
      <div class="lines">${ch.map((c, j) => `<div class="item sub">
          ${head(j, 'CHALLENGE', `${base}.challenges`)}
          ${area('Challenge', `${base}.challenges.${j}.problem`, 2)}
          ${area('How I solved it', `${base}.challenges.${j}.solution`, 2)}
        </div>`).join('')}</div>
      ${addBtn(`${base}.challenges`, 'Add challenge', 'challenge')}
      ${lines('Results (one per line)', `${base}.results`)}
      ${area('Reflection — what I would do differently', `${base}.reflection`, 3)}
    </details>`;
  };

  const image = (label, path) => {
    const v = get(path) || '';
    return `<div class="thumb-row">
      <div class="thumb">${v ? `<img src="${esc(v)}" alt="">` : ''}</div>
      <div class="grid">
        ${text(label, path, '/assets/img/...')}
        <div class="row-actions">
          <button class="btn ghost tiny" data-upload="${path}">Upload file…</button>
        </div>
      </div>
    </div>`;
  };

  const file = (label, path) => {
    const v = get(path) || '';
    return `<div class="thumb-row">
      <div class="thumb doc">${v ? '<span>PDF</span>' : ''}</div>
      <div class="grid">
        ${text(label, path, '/assets/uploads/report.pdf')}
        <div class="row-actions">
          <button class="btn ghost tiny" data-upload="${path}">Upload PDF…</button>
          ${v ? `<a class="btn ghost tiny" href="${esc(v)}" target="_blank" rel="noopener">Open</a>` : ''}
        </div>
      </div>
    </div>`;
  };

  const attachments = (arrPath) => {
    const arr = get(arrPath) || [];
    return `<label>Attachments — reports, spreadsheets, slides, links</label>
      <div class="lines">
        ${arr.map((f, i) => `<div class="attach-row">
          <input type="text" data-path="${arrPath}.${i}.label" value="${esc(f.label || '')}" placeholder="What it is called">
          <input type="text" data-path="${arrPath}.${i}.url" value="${esc(f.url || '')}" placeholder="/assets/uploads/… or https://…">
          <button class="btn ghost tiny" data-upload="${arrPath}.${i}.url">Upload…</button>
          ${f.url ? `<a class="btn ghost tiny" href="${esc(f.url)}" target="_blank" rel="noopener">Open</a>` : ''}
          <button class="icon-btn del" data-del="${arrPath}" data-i="${i}" title="Delete">✕</button>
        </div>`).join('')}
      </div>
      ${addBtn(arrPath, 'Attach a file or link', 'attachment')}`;
  };

  const advisors = (arrPath) => {
    const arr = get(arrPath) || [];
    return `<label>Advisor — who supervised this project (optional)</label>
      <div class="lines">
        ${arr.map((a, i) => `<div class="attach-row advisor-row">
          <input type="text" data-path="${arrPath}.${i}.name" value="${esc(shown(`${arrPath}.${i}.name`) ?? '')}" placeholder="${esc(phFor(`${arrPath}.${i}.name`, 'Prof. Dr. Ali Yaşar'))}"${dirAttr(`${arrPath}.${i}.name`)}>
          <input type="text" data-path="${arrPath}.${i}.url" value="${esc(a.url || '')}" placeholder="Link opened when the name is clicked — https://…">
          ${a.url ? `<a class="btn ghost tiny" href="${esc(a.url)}" target="_blank" rel="noopener">Open</a>` : ''}
          <button class="icon-btn del" data-del="${arrPath}" data-i="${i}" title="Delete">✕</button>
        </div>`).join('')}
      </div>
      ${addBtn(arrPath, arr.length ? 'Add another advisor' : 'Add advisor', 'advisor')}`;
  };

  const TABS = {
    cv: () => {
      const v = get('profile.cvUrl') || '';
      const name = v.split('/').pop();
      return `
      <section class="panel">
        <h2>CV</h2>
        <p class="desc">The CV button at the top of the site opens this file. Upload a new PDF and it replaces the old one straight away &mdash; it is saved for you, no need to press Save.</p>
        <div class="cv-box">
          <div class="thumb doc"><span>PDF</span></div>
          <div class="cv-meta">
            <b>${v ? esc(name) : 'No CV linked yet'}</b>
            <span>${v ? esc(v) : 'Upload a PDF to put the CV button to work.'}</span>
          </div>
          <div class="row-actions">
            <button class="btn primary" data-upload="profile.cvUrl" data-autosave="1">Upload new CV (PDF)…</button>
            ${v ? `<a class="btn ghost" href="${esc(v)}" target="_blank" rel="noopener">Open current CV</a>` : ''}
          </div>
        </div>
        <div class="grid" style="margin-top:14px">
          ${text('Or paste a link to the CV', 'profile.cvUrl', '/assets/uploads/cv.pdf or https://…')}
        </div>
      </section>`;
    },

    certificates: () => `
      <section class="panel">
        <h2>Certificates</h2>
        <p class="desc">Shown as a wheel you turn. Just add the picture of the certificate — that is all it needs. Every certificate gets a "View" button that opens the picture full size (or the verify link / PDF if you add one). The text fields are optional.</p>
        ${(state.certificates || [])
          .map(
            (c, i) => `<div class="item">
              ${head(i, 'CERTIFICATE', 'certificates')}
              ${image('Certificate picture', `certificates.${i}.image`)}
              <div class="grid two">
                ${text('Title (optional)', `certificates.${i}.title`)}
                ${text('Issued by (optional)', `certificates.${i}.issuer`, 'Coursera, TÜBİTAK, Udemy…')}
                ${text('Date (optional)', `certificates.${i}.date`, 'Mar 2026')}
                ${text('Verify link (optional)', `certificates.${i}.url`, 'https://…')}
              </div>
              ${file('Certificate PDF (optional)', `certificates.${i}.pdf`)}
            </div>`
          )
          .join('') || '<p class="desc">No certificates yet. The section stays hidden on the site until you add one.</p>'}
        ${addBtn('certificates', 'Add certificate', 'certificate')}
      </section>`,

    profile: () => `
      <section class="panel">
        <h2>Profile</h2>
        <p class="desc">The hero section, the photo and the buttons.</p>
        <div class="grid two">
          ${text('Full name', 'profile.name')}
          ${text('Short name', 'profile.shortName')}
          ${text('Job title', 'profile.title')}
          ${text('Availability chip', 'profile.availability')}
          ${text('Location', 'profile.location')}
          ${text('Email', 'profile.email')}
          ${text('Phone', 'profile.phone')}
        </div>
        <div style="margin-top:12px">
          ${bool('Show the availability chip on the site', 'profile.showAvailability', 'off = the chip above your title is hidden')}
        </div>
        <div class="grid" style="margin-top:14px">
          ${text('Tagline under the title', 'profile.tagline')}
          ${area('Short summary (top of the page)', 'profile.summary', 4)}
          ${area('About section text (leave an empty line between paragraphs; the first one is shown large)', 'profile.about', 8)}
          ${lines('About section facts (one per line, e.g. Konya, Türkiye)', 'profile.aboutFacts')}
        </div>
      </section>

      <section class="panel">
        <h2>Rotating job titles</h2>
        <p class="desc">These type themselves out one after another under your name.</p>
        ${lines('Titles', 'profile.roles')}
      </section>

      <section class="panel">
        <h2>Profile photo</h2>
        <p class="desc">This is also the secret door: 5 clicks on it opens the login box.</p>
        ${image('Photo URL', 'profile.photo')}
      </section>

      <section class="panel">
        <h2>Booking page</h2>
        <p class="desc">Replaces the contact form. Any provider works.</p>
        <div class="note">
          <b>Google Calendar:</b> Create → <b>Appointment schedule</b> → click the block on your calendar → Share → Copy link.
          The link must contain <code>/appointments/schedules/</code>. A <code>?cid=</code> link is a
          "subscribe to my calendar" link and will not work.<br><br>
          <b>Option missing?</b> It is hidden on school and work accounts. Switch to your personal
          Gmail account, or just use <b>Calendly</b> or <b>Cal.com</b> — both are free and both work here.
        </div>
        <div class="grid" style="margin-top:14px">
          ${text('Booking page URL', 'profile.calendarUrl', 'https://calendar.google.com/calendar/appointments/schedules/… or https://calendly.com/…')}
          ${area('Text next to the calendar', 'profile.calendarNote', 3)}
        </div>
      </section>`,

    news: () => `
      <section class="panel">
        <h2>Announcements</h2>
        <p class="desc">
          These appear in their own section on the site and behind the bell in the menu.
          Untick <b>Published</b> to keep one as a draft nobody can see.
        </p>
        <div class="note">
          <b>The ID matters.</b> A visitor's browser remembers which IDs it has already
          opened, and that is how the little "new" dot decides. So fixing a typo in an
          announcement does <b>not</b> ring the bell again for people who already read it —
          and if you want it to, change the ID.
          <br><br>
          Newest date first. A <b>pinned</b> announcement sits above everything regardless of its date.
        </div>
        ${(state.announcements || [])
          .map(
            (a, i) => `<div class="item${a.published === false ? ' muted' : ''}">
              ${head(i, 'ANNOUNCEMENT', 'announcements')}
              ${text('Title', `announcements.${i}.title`)}
              ${area('Text', `announcements.${i}.body`, 4)}
              ${image('Picture (shown beside the text)', `announcements.${i}.image`)}
              ${attachments(`announcements.${i}.files`)}
              <div class="grid three">
                ${date('Date', `announcements.${i}.date`)}
                ${text('Tag', `announcements.${i}.tag`, 'Milestone, Project, Award…')}
                ${text('Link (optional)', `announcements.${i}.link`, '#projects or https://…')}
              </div>
              <div class="grid three">
                ${bool('Published', `announcements.${i}.published`, 'visible on the site')}
                ${bool('Pinned', `announcements.${i}.pinned`, 'always at the top')}
                ${text('ID', `announcements.${i}.id`, 'a-2026-09-01')}
              </div>
            </div>`
          )
          .join('') || '<p class="desc">Nothing yet. The section stays hidden on the site until you publish one.</p>'}
        ${addBtn('announcements', 'Write an announcement', 'announcement')}
      </section>`,

    stats: () => `
      <section class="panel">
        <h2>Highlight numbers</h2>
        <p class="desc">The four counters that animate under the hero.</p>
        ${(state.stats || [])
          .map(
            (s, i) => `<div class="item">
              ${head(i, 'STAT', 'stats')}
              <div class="grid three">
                ${num('Value', `stats.${i}.value`)}
                ${text('Suffix', `stats.${i}.suffix`, '%')}
                ${num('Decimals', `stats.${i}.decimals`, '0')}
              </div>
              <div class="grid two">
                ${text('Label', `stats.${i}.label`)}
                ${text('Detail', `stats.${i}.detail`)}
              </div>
            </div>`
          )
          .join('')}
        ${addBtn('stats', 'Add stat', 'stat')}
      </section>`,

    socials: () => `
      <section class="panel">
        <h2>Social links</h2>
        <p class="desc">Instagram, Facebook, TikTok, LinkedIn, GitHub, X, YouTube, email — paste your real URLs here.</p>
        ${(state.socials || [])
          .map(
            (s, i) => `<div class="item">
              ${head(i, 'LINK', 'socials')}
              <div class="grid three">
                ${text('Label', `socials.${i}.label`)}
                `+`<label>Icon<select data-path="socials.${i}.icon">
                  ${['github', 'linkedin', 'instagram', 'facebook', 'tiktok', 'x', 'youtube', 'mail', 'web']
                    .map((o) => `<option value="${o}"${(state.socials[i].icon || '') === o ? ' selected' : ''}>${o}</option>`)
                    .join('')}
                </select></label>`+`
                ${text('URL', `socials.${i}.url`)}
              </div>
            </div>`
          )
          .join('')}
        ${addBtn('socials', 'Add social link', 'social')}
      </section>`,

    skills: () => `
      <section class="panel">
        <h2>Skills</h2>
        <p class="desc">Each group becomes a card; each level fills an animated bar (0–100).</p>
        ${(state.skills || [])
          .map(
            (g, i) => `<div class="item">
              ${head(i, 'GROUP', 'skills')}
              ${text('Category name', `skills.${i}.category`)}
              ${(g.items || [])
                .map(
                  (it, j) => `<div class="grid two" style="align-items:end">
                    ${text('Skill', `skills.${i}.items.${j}.name`)}
                    <div style="display:grid;grid-template-columns:1fr auto;gap:8px;align-items:end">
                      ${num('Level %', `skills.${i}.items.${j}.level`)}
                      <button class="icon-btn del" data-del="skills.${i}.items" data-i="${j}" title="Delete">✕</button>
                    </div>
                  </div>`
                )
                .join('')}
              ${addBtn(`skills.${i}.items`, 'Add skill', 'skill')}
            </div>`
          )
          .join('')}
        ${addBtn('skills', 'Add skill group', 'skillgroup')}
      </section>`,

    languages: () => `
      <section class="panel">
        <h2>Languages</h2>
        ${(state.languages || [])
          .map(
            (l, i) => `<div class="item">
              ${head(i, 'LANG', 'languages')}
              <div class="grid two">
                ${text('Language', `languages.${i}.name`)}
                ${text('Level', `languages.${i}.level`)}
              </div>
            </div>`
          )
          .join('')}
        ${addBtn('languages', 'Add language', 'language')}
      </section>`,

    experience: () => `
      <section class="panel">
        <h2>Experience</h2>
        <p class="desc">Shown as a timeline that slides sideways as the visitor scrolls, oldest on the left. Newest first here.</p>
        ${image('Picture at the start of the timeline (optional — your profile photo is used otherwise)', 'sections.experienceImage')}
        ${(state.experience || [])
          .map(
            (x, i) => `<div class="item">
              ${head(i, 'ROLE', 'experience')}
              <div class="grid two">
                ${text('Job title', `experience.${i}.role`)}
                ${text('Company', `experience.${i}.company`)}
                ${text('Period', `experience.${i}.period`)}
                ${text('Tools used', `experience.${i}.tools`)}
              </div>
              ${lines('Bullet points', `experience.${i}.bullets`)}
              ${text('Company website (optional)', `experience.${i}.link`, 'https://...')}
              ${image('Picture for the detail page (optional)', `experience.${i}.image`)}
              ${caseFields(`experience.${i}`, 'role')}
            </div>`
          )
          .join('')}
        ${addBtn('experience', 'Add experience', 'experience')}
      </section>`,

    projects: () => `
      <section class="panel">
        <h2>Projects</h2>
        <p class="desc">A photo, the code, and the report. The repository is the one a recruiter actually clicks \u2014 fill it in.</p>
        ${(state.projects || [])
          .map(
            (p, i) => `<div class="item">
              ${head(i, 'PROJECT', 'projects')}
              <div class="grid two">
                ${text('Title', `projects.${i}.title`)}
                ${text('Period', `projects.${i}.period`)}
              </div>
              ${image('Project image', `projects.${i}.image`)}
              ${advisors(`projects.${i}.advisors`)}
              ${csv('Tags (comma separated)', `projects.${i}.tags`)}
              <div class="grid two">
                ${text('Code — GitHub repository', `projects.${i}.repo`, 'https://github.com/readaloush/...')}
                ${text('Demo or write-up (optional)', `projects.${i}.link`, 'https://...')}
              </div>
              ${file('Report — PDF', `projects.${i}.report`)}
              ${lines('Bullet points', `projects.${i}.bullets`)}
              ${caseFields(`projects.${i}`, 'project')}
            </div>`
          )
          .join('')}
        ${addBtn('projects', 'Add project', 'project')}
      </section>`,

    education: () => `
      <section class="panel">
        <h2>Education</h2>
        ${(state.education || [])
          .map(
            (e, i) => `<div class="item">
              ${head(i, 'DEGREE', 'education')}
              <div class="grid two">
                ${text('Degree', `education.${i}.degree`)}
                ${text('School', `education.${i}.school`)}
                ${text('Period', `education.${i}.period`)}
              </div>
              ${area('Note', `education.${i}.note`, 3)}
              ${image('Picture — a logo or photo (optional, shown on the card in the glass lens)', `education.${i}.image`)}
            </div>`
          )
          .join('')}
        ${addBtn('education', 'Add education', 'education')}
      </section>`,

    sections: () => `
      <section class="panel">
        <h2>Section titles</h2>
        <p class="desc">Rename any heading on the site.</p>
        <div class="grid two">
          ${text('Announcements — small line', 'sections.newsKicker')}
          ${text('Announcements — title', 'sections.newsTitle')}
          ${text('About — small line', 'sections.aboutKicker')}
          ${text('About — title', 'sections.aboutTitle')}
          ${text('Skills — small line', 'sections.skillsKicker')}
          ${text('Skills — title', 'sections.skillsTitle')}
          ${text('Experience — small line', 'sections.experienceKicker')}
          ${text('Experience — title', 'sections.experienceTitle')}
          ${text('Projects — small line', 'sections.projectsKicker')}
          ${text('Projects — title', 'sections.projectsTitle')}
          ${text('Certificates — small line', 'sections.certificatesKicker')}
          ${text('Certificates — title', 'sections.certificatesTitle')}
          ${text('Education — small line', 'sections.educationKicker')}
          ${text('Education — title', 'sections.educationTitle')}
          ${text('Contact — small line', 'sections.contactKicker')}
          ${text('Contact — title', 'sections.contactTitle')}
        </div>
      </section>`,

    meta: () => `
      <section class="panel">
        <h2>Theme &amp; SEO</h2>
        <p class="desc">The colours are fixed by the site's palette (black, violet #8052ff, amber #ffb829) so every page matches.</p>
        <div class="grid two">
          ${text('Browser tab title', 'meta.siteTitle')}
          ${text('Footer note', 'meta.footerNote')}
        </div>
        <div class="grid" style="margin-top:14px">
          ${area('Meta description', 'meta.metaDescription', 3)}
        </div>
        <div class="grid" style="margin-top:14px">
          <label>Other spellings of your name — comma separated
            <input type="text" data-path="meta.alternateNames" data-csv="1" value="${esc((get('meta.alternateNames') || []).join(', '))}" placeholder="Read ALALLOŞ, Read Alallos">
          </label>
          <p class="desc">Search engines and AI assistants (ChatGPT, Claude, Perplexity) use these to know that a thesis signed "Read ALALLOŞ" and this site are the same person. The site also publishes a plain summary for them at <a href="/llms.txt" target="_blank" rel="noopener">/llms.txt</a>.</p>
        </div>
      </section>`,

    translations: () => {
      const L = trLang;
      const core = window.I18N_CORE;
      const seed = (window.I18N_DICTS || {})[L] || {};
      trItems = core ? core.translatableStrings(state) : [];
      const inContent = new Set(trItems.map((x) => x.text));
      Object.keys(seed).sort((a, b) => a.localeCompare(b)).forEach((k) => {
        if (!inContent.has(k)) trItems.push({ text: k, where: 'site interface' });
      });
      const mine = (state.translations && state.translations[L]) || {};
      const needs = (t) => /(^|\s)[a-zçğıöşü]{3,}/.test(t) || t.length > 30;
      const has = (x) => mine[x.text] || seed[x.text];
      const done = trItems.filter((x) => has(x) || !needs(x.text)).length;
      const q = trQuery.toLowerCase();
      const rows = trItems.map((x, i) => ({ x, i })).filter(({ x }) =>
        (!trMissing || (!has(x) && needs(x.text))) && (!q || x.text.toLowerCase().includes(q) || String(mine[x.text] || seed[x.text] || '').toLowerCase().includes(q)));
      return `<section class="panel">
        <h2>Translations</h2>
        <p class="desc">The site speaks English, Türkçe and العربية. Each line below is a piece of the site in English — your content first, then the menus and buttons — with its translation beside it.
          A grey translation is the one the site came with — type over it to change it. An empty box means the English is shown.</p>
        <div class="tr-bar">
          <div class="tr-langs" role="group" aria-label="Language">
            <button class="btn tiny ${L === 'tr' ? 'primary' : 'ghost'}" data-trlang="tr">Türkçe</button>
            <button class="btn tiny ${L === 'ar' ? 'primary' : 'ghost'}" data-trlang="ar">العربية</button>
          </div>
          <input type="search" id="trSearch" placeholder="Search…" value="${esc(trQuery)}">
          <label class="tr-missing"><input type="checkbox" id="trMissing"${trMissing ? ' checked' : ''}> Only missing</label>
          <span class="tr-count">${done} / ${trItems.length} translated</span>
        </div>
        <div class="tr-list">
          ${rows.map(({ x, i }) => {
            const own = mine[x.text] || '';
            const base = seed[x.text] || '';
            return `<div class="tr-row${own || base || !needs(x.text) ? '' : ' missing'}">
              <div class="tr-src"><span>${esc(x.text)}</span><small>${esc(x.where)}</small></div>
              <textarea rows="${x.text.length > 120 ? 4 : x.text.length > 50 ? 2 : 1}" data-tr="${i}" dir="${L === 'ar' ? 'rtl' : 'ltr'}" lang="${L}"
                placeholder="${esc(base || (needs(x.text) ? 'Not translated — the English is shown' : 'Same as English (a name) — type only if it should change'))}">${esc(own)}</textarea>
            </div>`;
          }).join('') || '<p class="desc">Nothing matches.</p>'}
        </div>
      </section>`;
    },

    media: () => `
      <section class="panel">
        <h2>Media library</h2>
        <p class="desc">Everything you have uploaded. Click a file to copy its URL.</p>
        <div class="row-actions" style="margin-bottom:16px">
          <button class="btn primary tiny" data-upload="__library__">Upload a file</button>
        </div>
        <div class="media-grid" id="mediaGrid"><p class="desc">Loading…</p></div>
      </section>`,

    security: () => `
      <section class="panel">
        <h2>Security</h2>
        <div class="note">
          Your password is stored only as a <b>scrypt hash</b> inside <code>data/portfolio.db</code>.
          It is never written into any HTML or JavaScript file, so nobody can read it from the page source.
          Forgot it? Run <code>npm run reset-password</code> in the project folder.
        </div>
        <form id="credForm" class="grid" style="margin-top:18px;max-width:460px">
          <label>Current password<input type="password" name="currentPassword" required autocomplete="current-password"></label>
          <label>New username (optional)<input type="text" name="newUsername" autocomplete="username"></label>
          <label>New password (optional, min 8 chars)<input type="password" name="newPassword" autocomplete="new-password"></label>
          <button class="btn primary" type="submit">Update credentials</button>
        </form>
      </section>`
  };

  const TEMPLATES = {
    string: () => '',
    challenge: () => ({ problem: '', solution: '' }),
    announcement: () => {
      const today = new Date().toISOString().slice(0, 10);
      const existing = new Set((state.announcements || []).map((a) => a.id));
      let id = 'a-' + today, n = 2;
      while (existing.has(id)) id = `a-${today}-${n++}`;
      return { id, title: 'New announcement', body: '', date: today, tag: '', link: '', image: '', files: [], pinned: false, published: true };
    },
    stat: () => ({ value: 0, suffix: '', decimals: 0, label: 'New stat', detail: '' }),
    social: () => ({ label: 'New link', icon: 'web', url: 'https://' }),
    skill: () => ({ name: 'New skill', level: 70 }),
    skillgroup: () => ({ category: 'New group', items: [{ name: 'New skill', level: 70 }] }),
    language: () => ({ name: 'Language', level: 'Level' }),
    experience: () => ({ role: 'New role', company: '', period: '', tools: '', bullets: [''] }),
    project: () => ({ title: 'New project', period: '', image: '/assets/img/project-waste.svg', tags: [], repo: '', link: '', report: '', bullets: [''] }),
    education: () => ({ degree: 'New degree', school: '', period: '', note: '', image: '' }),
    certificate: () => ({ title: 'New certificate', issuer: '', date: '', url: '', image: '', pdf: '' }),
    attachment: () => ({ label: '', url: '' }),
    advisor: () => ({ name: '', url: '' })
  };

  // New items get English placeholder text ("New project"). When editing another
  // language those placeholders would become the English, so start them empty.
  function blankText(o, path) {
    if (Array.isArray(o)) return o.map((v, i) => blankText(v, path + '.' + i));
    if (o && typeof o === 'object') { const out = {}; for (const k of Object.keys(o)) out[k] = blankText(o[k], path + '.' + k); return out; }
    return typeof o === 'string' && isTr(path) ? '' : o;
  }

  function paintLang() {
    $$('#editLang [data-editlang]').forEach((b) => {
      const on = b.dataset.editlang === L();
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    document.body.dataset.editLang = L();
  }
  function chooseLang(lang) {
    if (!LANG_NAMES[lang]) return;
    finishEdit(document.activeElement);
    editLang = lang;
    try { sessionStorage.setItem(EDIT_KEY, lang); } catch {  }
    if (lang !== 'en') trLang = lang;
    $('#langPick').hidden = true;
    paintLang();
    renderTab();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-editlang]');
    if (b) { e.preventDefault(); chooseLang(b.dataset.editlang); }
  });

  function renderTab() {
    $('#pane').innerHTML = TABS[tab] ? TABS[tab]() : '';
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'media') loadMedia();
    if (tab === 'security') bindCredForm();
  }

  $('#pane').addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.tr != null) {
      const it = trItems[Number(el.dataset.tr)];
      if (!it) return;
      state.translations = state.translations || {};
      const m = (state.translations[trLang] = state.translations[trLang] || {});
      if (el.value.trim()) m[it.text] = el.value; else delete m[it.text];
      dirty = true; markDirty();
      return;
    }
    if (el.id === 'trSearch') {
      trQuery = el.value;
      clearTimeout(el._t);
      el._t = setTimeout(() => { renderTab(); const s = $('#trSearch'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250);
      return;
    }
    const path = el.dataset.path;
    if (!path) return;
    if (el.dataset.bool) return;
    let v = el.value;
    if (el.dataset.num) { set(path, v === '' ? 0 : Number(v)); return; }
    if (el.dataset.csv) { beginEdit(el, path); dirty = true; markDirty(); return; }
    if (typeof get(path) === 'string' || get(path) == null) typeText(el, path, v); else set(path, v);
    if (path.endsWith('.image') || path === 'profile.photo') {
      const thumb = el.closest('.thumb-row')?.querySelector('.thumb');
      if (thumb) thumb.innerHTML = v ? `<img src="${esc(v)}" alt="">` : '';
    }
  });

  $('#pane').addEventListener('change', (e) => {
    const el = e.target;
    if (el.id === 'trMissing') { trMissing = el.checked; renderTab(); return; }
    if (!el.dataset.path) return;
    if (el._edit) { finishEdit(el); return; }
    if (el.tagName === 'SELECT') return set(el.dataset.path, el.value);

    if (el.dataset.bool) {
      set(el.dataset.path, el.checked);
      if (el.dataset.path.endsWith('.published')) renderTab();
    }
  });

  $('#pane').addEventListener('click', (e) => {
    const tl = e.target.closest('[data-trlang]');
    if (tl) { e.preventDefault(); trLang = tl.dataset.trlang; renderTab(); return; }
    const add = e.target.closest('[data-add]');
    const del = e.target.closest('[data-del]');
    const move = e.target.closest('[data-move]');
    const up = e.target.closest('[data-upload]');

    if (add) {
      e.preventDefault();
      const arr = get(add.dataset.add) || [];
      let item = TEMPLATES[add.dataset.tpl] ? TEMPLATES[add.dataset.tpl]() : '';
      if (L() !== 'en') item = blankText(item, add.dataset.add + '.' + arr.length);
      arr.push(item);
      set(add.dataset.add, arr);
      renderTab();
    }
    if (del) {
      e.preventDefault();
      const arr = get(del.dataset.del) || [];
      arr.splice(Number(del.dataset.i), 1);
      set(del.dataset.del, arr);
      renderTab();
    }
    if (move) {
      e.preventDefault();
      const arr = get(move.dataset.move) || [];
      const i = Number(move.dataset.i);
      const j = i + Number(move.dataset.dir);
      if (j < 0 || j >= arr.length) return;
      [arr[i], arr[j]] = [arr[j], arr[i]];
      set(move.dataset.move, arr);
      renderTab();
    }
    if (up) {
      e.preventDefault();
      pickFile(up.dataset.upload, up.dataset.autosave === '1');
    }
  });

  let uploadTarget = null;
  let uploadAutosave = false;
  function pickFile(path, autosave = false) {
    uploadTarget = path;
    uploadAutosave = autosave;
    const input = $('#hiddenFile');
    input.value = '';
    input.click();
  }
  const toBase64 = (file) =>
    new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1]);
      fr.onerror = () => reject(new Error('Could not read the file.'));
      fr.readAsDataURL(file);
    });

  const MAX_SIDE = 1800;
  async function optimizeImage(file, mime) {
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return null;
    let bmp;
    try { bmp = await createImageBitmap(file); } catch { return null; }
    const long = Math.max(bmp.width, bmp.height);
    if (long <= MAX_SIDE && file.size < 350 * 1024) { bmp.close?.(); return null; }
    const k = Math.min(1, MAX_SIDE / long);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const keepPng = mime === 'image/png' && file.size < 600 * 1024;
    const outType = keepPng ? 'image/png' : 'image/webp';
    const blob = await new Promise((r) => c.toBlob(r, outType, 0.86));
    if (!blob || blob.size >= file.size) return null;
    const name = file.name.replace(/\.[a-z0-9]+$/i, '') + (outType === 'image/webp' ? '.webp' : '.png');
    return { file: new File([blob], name, { type: outType }), mime: outType };
  }

  const BY_EXTENSION = {
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    rtf: 'application/rtf',
    csv: 'text/csv',
    txt: 'text/plain',
    zip: 'application/zip',
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml'
  };

  const mimeOf = (file) => {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    return BY_EXTENSION[ext] || file.type || '';
  };

  $('#hiddenFile').addEventListener('change', async (e) => {
    let file = e.target.files[0];
    if (!file) return;
    try {
      let mime = mimeOf(file);
      const slim = await optimizeImage(file, mime).catch(() => null);
      if (slim) {
        toast(`Optimised: ${Math.round(file.size / 1024)} KB → ${Math.round(slim.file.size / 1024)} KB. Uploading…`);
        file = slim.file; mime = slim.mime;
      } else toast('Uploading…');
      const data = await api('/api/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          mimetype: mime,
          data: await toBase64(file)
        })
      });
      if (uploadTarget && uploadTarget !== '__library__') {
        set(uploadTarget, data.url);
        renderTab();
        if (uploadAutosave) {
          await save();
          toast('New CV uploaded and live on the site.');
        } else {
          toast('Uploaded and linked. Do not forget to save.');
        }
      } else {
        toast('Uploaded: ' + data.url);
        if (tab === 'media') loadMedia();
      }
    } catch (err) {
      toast(err.message, true);
    }
  });

  const docLabel = (m) => {
    const ext = (String(m.filename || m.url).split('.').pop() || '').toUpperCase();
    return ext.length <= 5 ? ext : 'FILE';
  };

  async function loadMedia() {
    try {
      const { media } = await api('/api/media');
      const grid = $('#mediaGrid');
      if (!media.length) { grid.innerHTML = '<p class="desc">Nothing uploaded yet.</p>'; return; }
      grid.innerHTML = media
        .map(
          (m) => `<div class="media-cell" data-url="${esc(m.url)}" title="Click to copy">
            ${/^image\//.test(m.mimetype) ? `<img src="${esc(m.url)}" alt="">` : `<div class="media-doc">${esc(docLabel(m))}</div>`}
            <p>${esc(m.filename)}</p>
          </div>`
        )
        .join('');
      $$('.media-cell', grid).forEach((c) =>
        c.addEventListener('click', () => {
          navigator.clipboard?.writeText(c.dataset.url);
          toast('URL copied: ' + c.dataset.url);
        })
      );
    } catch (err) {
      $('#mediaGrid').innerHTML = `<p class="desc">${esc(err.message)}</p>`;
    }
  }

  async function save() {
    finishEdit(document.activeElement);
    try {
      const data = await api('/api/content', { method: 'PUT', body: JSON.stringify({ content: state }) });
      dirty = false;
      $('#savedAt').textContent = 'saved ' + new Date().toLocaleTimeString();
      toast('Saved to the database.');
      return data;
    } catch (err) {
      toast(err.message, true);
    }
  }

  $('#saveBtn').addEventListener('click', async () => { await save(); setTimeout(paintStorage, 600); });
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); }
  });
  addEventListener('beforeunload', (e) => {
    if (dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  $('#logoutBtn').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch {  }
    setToken('');
    try { sessionStorage.removeItem(EDIT_KEY); } catch {  }
    location.href = '/';
  });

  $$('#tabs button').forEach((b) =>
    b.addEventListener('click', () => { tab = b.dataset.tab; renderTab(); })
  );

  function bindCredForm() {
    $('#credForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const data = await api('/api/auth/credentials', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: f.currentPassword.value,
            newUsername: f.newUsername.value,
            newPassword: f.newPassword.value
          })
        });
        setToken('');
        toast(data.message);
        setTimeout(() => location.reload(), 1400);
      } catch (err) {
        toast(err.message, true);
      }
    });
  }

  $('#gateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const errorEl = $('#gateError');
    errorEl.hidden = true;
    try {
      const out = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: f.username.value, password: f.password.value })
      });
      if (out.token) setToken(out.token);
      await start();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
      const card = $('.gate-card');
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    }
  });

  async function start() {
    const me = await api('/api/auth/me');
    const { content } = await api('/api/content');
    state = content;
    $('#whoami').textContent = me.username;
    $('#gate').hidden = true;
    $('#app').hidden = false;

    const wanted = location.hash.replace('#', '');
    if (wanted && TABS[wanted]) tab = wanted;

    if (editLang && editLang !== 'en') trLang = editLang;
    paintLang();
    renderTab();
    paintStorage();
    if (!editLang) $('#langPick').hidden = false;
  }

  async function paintStorage() {
    const el = $('#storeState');
    const text = $('#storeText');
    if (!el) return;
    try {
      const s = await api('/api/storage');
      el.classList.toggle('good', !!s.durable);
      el.classList.toggle('bad', !s.durable);
      if (s.durable) {
        text.textContent = 'saved to GitHub';
        el.title = `Your edits are written to ${s.repo} on the “${s.branch}” branch, so they survive restarts.`
          + (s.lastWriteAt ? `\nLast written: ${new Date(s.lastWriteAt).toLocaleString()}` : '')
          + (s.lastError ? `\n\nLast error: ${s.lastError}` : '');
      } else {
        text.textContent = 'not permanent';
        el.title = 'This server has no permanent storage, so anything you save here is lost when it restarts '
          + '(about fifteen idle minutes on the free plan). Set GITHUB_TOKEN and GITHUB_REPO in the host’s '
          + 'environment settings to fix it.';
      }
    } catch {
      text.textContent = 'unknown';
    }
  }

  (async () => {
    try { await start(); } catch { $('#gate').hidden = false; }
  })();
})();
