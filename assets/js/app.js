/*
 * .NET Field Guide: single-page app with hash routing.
 *   #/                     home + learning path
 *   #/t/{track}            track overview
 *   #/t/{track}/{topic}    topic
 *   #/review[/{track}]     flashcards (Leitner boxes)
 *   #/quiz[/{track}]       auto-generated quiz
 *   #/saved                saved topics
 */
(() => {
  'use strict';

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const LEVELS = ['', 'Beginner', 'Intermediate', 'Advanced', 'Expert'];
  const MIN = 6e4;
  const DAY = 864e5;
  const BOX_DAYS = [0, 1, 3, 7, 16, 35];
  const SESSION_SIZE = 20;
  const QUIZ_SIZE = 10;
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- storage (browser-only, never required to render) ---------- */
  const store = {
    get(key, fallback) {
      try {
        const v = localStorage.getItem('fg.' + key);
        return v == null ? fallback : JSON.parse(v);
      } catch { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('fg.' + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
    }
  };

  const S = {
    learned: new Set(store.get('learned', [])),
    saved: new Set(store.get('saved', [])),
    cards: store.get('cards', {}),
    last: store.get('last', null),
    open: new Set(store.get('open', [])),
    examples: store.get('examples', true),
    level: 0,
    levelTrack: null
  };
  function persist() {
    store.set('learned', [...S.learned]);
    store.set('saved', [...S.saved]);
    store.set('cards', S.cards);
    store.set('open', [...S.open]);
  }

  /* ---------- data ---------- */
  const tracks = window.DN.tracks;
  const topics = [];
  const byId = new Map();
  for (const t of tracks) {
    for (const p of t.topics) {
      p.track = t;
      if (!p.links && window.DN.links) p.links = window.DN.links[p.id];
      const deep = (window.DN.deep || {})[p.id] || {};
      if (!p.details && deep.details) p.details = deep.details;
      if (!p.examples && deep.examples) p.examples = deep.examples.map((x) => (typeof x === 'string' ? { src: x } : x));
      p.pos = topics.length;
      topics.push(p);
      byId.set(p.id, p);
    }
  }
  const stages = [];
  for (const t of tracks) if (!stages.includes(t.stage)) stages.push(t.stage);
  const cards = [];
  for (const p of topics) (p.qa || []).forEach(([q, a], i) => cards.push({ key: p.id + '#' + i, q, a, topic: p }));
  const codeCount = topics.reduce((n, p) => n + (p.code ? [].concat(p.code).length : 0) + (p.examples || []).filter(Boolean).length, 0);
  const patternCount = tracks.filter((t) => t.patterns).reduce((n, t) => n + t.topics.length, 0);

  /* ---------- helpers ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const md = (s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const pascal = (id) => id.split('-').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join('');
  const topicHref = (p) => `#/t/${p.track.id}/${p.id}`;
  const trackHref = (t) => `#/t/${t.id}`;
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const hostOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const learnedIn = (t) => t.topics.reduce((n, p) => n + (S.learned.has(p.id) ? 1 : 0), 0);
  const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const level = (l) => `<span class="lvl" data-l="${l}" title="Level: ${LEVELS[l]}"><span class="m" aria-hidden="true"><i></i><i></i><i></i><i></i></span>${LEVELS[l]}</span>`;
  function ring(done, total) {
    const r = 19;
    const C = 2 * Math.PI * r;
    const off = C * (1 - (total ? done / total : 0));
    return `<span class="ring-wrap" aria-hidden="true"><svg class="ring" viewBox="0 0 46 46"><circle class="bg" cx="23" cy="23" r="${r}"/><circle class="fg" cx="23" cy="23" r="${r}" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${off.toFixed(2)}"/></svg><b>${pct(done, total)}%</b></span>`;
  }

  const ICON = {
    check: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
    starOn: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z" fill="currentColor"/></svg>',
    bulb: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2h5c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
    warn: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 4l9 16H3z" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.3v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    cube: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5M12 12v9" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linejoin="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    ext: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrow: '<svg viewBox="0 0 60 24" aria-hidden="true"><path d="M2 12h52M44 4l10 8-10 8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  /* ---------- code panels ---------- */
  const codeStore = new Map();
  let codeSeq = 0;
  const DEFAULT_NAME = { cs: 'Example.cs', sh: 'Terminal', json: 'appsettings.json', xml: 'Project.csproj', yaml: 'workflow.yml', docker: 'Dockerfile', sql: 'query.sql', text: 'Output' };
  const LANG_NAME = { cs: 'C#', sh: 'Terminal', json: 'JSON', xml: 'XML', yaml: 'YAML', docker: 'Dockerfile', sql: 'SQL', text: 'Output', il: 'IL', asm: 'Assembly' };
  function codePanel(code, mini = false) {
    const list = [].concat(code);
    const id = 'cp' + ++codeSeq;
    codeStore.set(id, list.map((s) => HL.clean(s.src)));
    const tabs = list.map((s, i) => {
      const lang = s.lang || 'cs';
      const name = s.name || (mini ? LANG_NAME[lang] : DEFAULT_NAME[lang]) || 'Code';
      return `<button class="code-tab" role="tab" id="${id}-t${i}" aria-selected="${i === 0}" aria-controls="${id}-p${i}" tabindex="${i === 0 ? 0 : -1}" data-act="tab" data-i="${i}"><span class="lang-dot ${lang}"></span>${esc(name)}</button>`;
    }).join('');
    const panes = list.map((s, i) =>
      `<pre id="${id}-p${i}" role="tabpanel" aria-labelledby="${id}-t${i}"${i ? ' hidden' : ''}><code>${HL.render(codeStore.get(id)[i], s.lang || 'cs', true)}</code></pre>`
    ).join('');
    return `<figure class="code${mini ? ' mini' : ''}" data-code="${id}"><div class="code-bar" role="tablist">${tabs}<button class="code-copy" data-act="copy" aria-label="Copy code">${ICON.copy}<span>Copy</span></button></div>${panes}</figure>`;
  }

  /* ---------- views ---------- */
  function viewHome() {
    const last = S.last && byId.get(S.last);
    const due = dueCount();
    const first = topics[0];
    const cta = last
      ? `<a class="btn btn-primary" href="${topicHref(last)}">Continue with ${esc(last.title)}</a>`
      : `<a class="btn btn-primary" href="${topicHref(first)}">Start with ${esc(first.title)}</a>`;

    const cs = 'static int Add(int a, int b)\n    => a + b;\n\n// Call site\nint sum = Add(2, 3);';
    const il = '.method static int32 Add(\n    int32 a, int32 b) cil managed\n{\n  IL_0000: ldarg.0\n  IL_0001: ldarg.1\n  IL_0002: add\n  IL_0003: ret\n}';
    const asm = '; win-x64, RyuJIT\nlea  eax, [rcx+rdx]\nret';
    const delays = (html, start, step) => {
      let i = 0;
      return html.replace(/<span class="line">/g, () => `<span class="line" style="animation-delay:${(start + step * i++).toFixed(2)}s">`);
    };

    const path = stages.map((st) => {
      const ts = tracks.filter((t) => t.stage === st);
      const total = ts.reduce((n, t) => n + t.topics.length, 0);
      const done = ts.reduce((n, t) => n + learnedIn(t), 0);
      return `<li class="path-stage">
        <span class="path-num${total && done === total ? ' done' : ''}" aria-hidden="true"></span>
        <div class="path-body">
          <h3>${esc(st)}</h3>
          <p>${esc((window.DN.stages || {})[st] || '')}</p>
          <div class="stations">${ts.map((t) => {
            const d = learnedIn(t);
            return `<a class="station" href="${trackHref(t)}">${ring(d, t.topics.length)}<div><strong>${esc(t.title)}</strong><span>${plural(t.topics.length, 'topic')}${d ? `, ${d} learned` : ''}</span></div></a>`;
          }).join('')}</div>
        </div>
      </li>`;
    }).join('');

    return `
      <section class="hero">
        <div>
          <h1>From C# source to machine code.</h1>
          <p class="hero-sub"><strong>${topics.length} topics</strong> across ${tracks.length} tracks: the runtime, the language, ASP.NET Core, data access, testing, tooling and libraries, plus <strong>${patternCount} design and architecture patterns</strong>. There are ${codeCount} code samples and ${cards.length} flashcards, and your progress stays in this browser.</p>
          <div class="btn-row">${cta}<a class="btn" href="#/review">Review flashcards${due ? ` <span class="pill">${due} due</span>` : ''}</a></div>
        </div>
        <div class="pipeline play" id="pipeline" aria-label="How C# becomes machine code">
          <div class="pipeline-cap"><span>One method, three forms</span><button class="replay" data-act="replay">Replay</button></div>
          <div class="stage-pane">
            <header><h3>C#</h3><span class="fmt">Math.cs</span></header>
            <pre>${HL.render(cs, 'cs', true)}</pre>
            <p>You write C#. Roslyn compiles it when you build.</p>
          </div>
          <div class="stage-arrow" data-step="1"><div>${ICON.arrow}<span>Roslyn</span></div></div>
          <div class="stage-pane">
            <header><h3>IL</h3><span class="fmt">Math.dll</span></header>
            <pre>${delays(HL.render(il, 'il', true), 0.9, 0.08)}</pre>
            <p style="animation-delay:1.5s">The assembly holds intermediate language and metadata. It is the same file on every OS.</p>
          </div>
          <div class="stage-arrow" data-step="3"><div>${ICON.arrow}<span>JIT</span></div></div>
          <div class="stage-pane">
            <header><h3>x64</h3><span class="fmt">native</span></header>
            <pre>${delays(HL.render(asm, 'asm', true), 2.4, 0.18)}</pre>
            <p style="animation-delay:2.9s">On first call, the JIT turns IL into machine code for this CPU. Native AOT does it at publish time.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="path-title">
        <div class="section-head">
          <h2 id="path-title">Learning path</h2>
          <p>Work top to bottom, or jump to what you need. Rings fill as you mark topics learned.</p>
        </div>
        <ol class="path">${path}</ol>
      </section>

      <section class="practice-strip" aria-label="Practice">
        <a href="#/review"><strong>Flashcards</strong><span>${cards.length} questions from every topic, scheduled so you see weak cards more often.</span></a>
        <a href="#/quiz"><strong>Quiz</strong><span>Ten questions: name the topic or pattern from its description.</span></a>
        <a href="#/saved"><strong>Saved topics</strong><span>${S.saved.size ? plural(S.saved.size, 'topic') + ' saved for later.' : 'Press S on any topic to keep it here.'}</span></a>
      </section>`;
  }

  function viewTrack(t) {
    if (S.levelTrack !== t.id) { S.level = 0; S.levelTrack = t.id; }
    const done = learnedIn(t);
    const total = t.topics.length;
    const levels = [1, 2, 3, 4].filter((l) => t.topics.some((p) => p.level === l));
    const list = t.topics.filter((p) => !S.level || p.level === S.level);
    const filters = `<div class="filters" role="group" aria-label="Filter by level">
      <button data-act="level" data-l="0" aria-pressed="${S.level === 0}">All ${total}</button>
      ${levels.map((l) => `<button data-act="level" data-l="${l}" aria-pressed="${S.level === l}">${LEVELS[l]} ${t.topics.filter((p) => p.level === l).length}</button>`).join('')}
    </div>`;
    return `
      <header class="track-head">
        <p class="ns">Learn.<b>${esc(t.ns || pascal(t.id))}</b></p>
        <h1>${esc(t.title)}</h1>
        <p class="blurb">${md(t.blurb || '')}</p>
        <div class="track-progress"><div class="bar"><i style="width:${pct(done, total)}%"></i></div><span><strong>${done}</strong> of ${total} learned</span></div>
        <div class="btn-row">
          <a class="btn btn-primary" href="${topicHref(t.topics.find((p) => !S.learned.has(p.id)) || t.topics[0])}">${done ? 'Next unlearned topic' : 'Start the track'}</a>
          <a class="btn" href="#/review/${t.id}">Flashcards</a>
          <a class="btn" href="#/quiz/${t.id}">Quiz</a>
        </div>
      </header>
      ${filters}
      <ol class="topic-rows">${list.map((p) => topicRow(p)).join('')}</ol>`;
  }

  function topicRow(p, showTrack = false) {
    return `<li><a href="${topicHref(p)}">
      <span class="tt">${esc(p.title)}</span>
      <span class="tm">${level(p.level)}${S.learned.has(p.id) ? `<span class="learned-tag">${ICON.check} Learned</span>` : ''}${S.saved.has(p.id) ? `<span class="learned-tag">${ICON.starOn}</span>` : ''}</span>
      <span class="ts">${showTrack ? `<em>${esc(p.track.title)}.</em> ` : ''}${md(p.summary)}</span>
    </a></li>`;
  }

  function viewTopic(p) {
    const t = p.track;
    S.last = p.id;
    store.set('last', p.id);
    const toc = [];
    let body = '';
    const sec = (id, title, html, tools = '') => {
      toc.push([id, title]);
      body += `<section id="sec-${id}">${tools ? `<div class="sec-head"><h2>${title}</h2>${tools}</div>` : `<h2>${title}</h2>`}${html}</section>`;
    };

    if (p.details && p.details.length) {
      sec('details', 'In depth', `<div class="prose">${p.details.map((x) =>
        x.startsWith('### ') ? `<h3>${md(x.slice(4))}</h3>` : `<p>${md(x)}</p>`).join('')}</div>`);
    }
    if (p.points && p.points.length) {
      const ex = p.examples || [];
      const has = ex.some(Boolean);
      const items = p.points.map((x, i) => `<li><div class="pt">${md(x)}</div>${ex[i] ? codePanel(ex[i], true) : ''}</li>`).join('');
      const tools = has ? `<button class="switch" role="switch" aria-checked="${S.examples}" data-act="examples"><span class="knob" aria-hidden="true"></span>Code examples</button>` : '';
      sec('points', 'Key points', `<ul class="points${has ? ' with-ex' : ''}${S.examples ? '' : ' hide-ex'}">${items}</ul>`, tools);
    }
    if (p.use || p.avoid) {
      sec('fit', 'When to use it', `<div class="split">
        ${p.use ? `<div class="yes"><h3>${ICON.check} Use it when</h3><ul>${p.use.map((x) => `<li>${md(x)}</li>`).join('')}</ul></div>` : ''}
        ${p.avoid ? `<div class="no"><h3>${ICON.x} Skip it when</h3><ul>${p.avoid.map((x) => `<li>${md(x)}</li>`).join('')}</ul></div>` : ''}
      </div>`);
    }
    if (p.compare) {
      const c = p.compare;
      const rows = c.rows.map((r) => `<tr>${r.map((cell, j) => j ? `<td>${md(cell)}</td>` : `<th scope="row">${md(cell)}</th>`).join('')}</tr>`).join('');
      sec('compare', esc(c.title), `${c.intro ? `<div class="prose compare-intro"><p>${md(c.intro)}</p></div>` : ''}
        <div class="table-wrap compare-table"><table><thead><tr>${c.head.map((h) => `<th scope="col">${md(h)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>
        ${c.code ? `<div class="compare-code">${c.code.map((x) => `<div>${x.label ? `<h3>${md(x.label)}</h3>` : ''}${codePanel(x)}</div>`).join('')}</div>` : ''}
        ${c.note ? `<div class="prose compare-note"><p>${md(c.note)}</p></div>` : ''}`);
    }
    if (p.code) sec('code', 'Code', codePanel(p.code));
    if (p.table) {
      sec('table', esc(p.table.title || 'Reference'), `<div class="table-wrap"><table><thead><tr>${p.table.head.map((h) => `<th>${md(h)}</th>`).join('')}</tr></thead><tbody>${p.table.rows.map((r) => `<tr>${r.map((cell) => `<td>${md(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
    }
    if (p.tip || p.warn || p.real) {
      sec('notes', 'Notes', [
        p.real && `<div class="callout real">${ICON.cube}<div><strong class="k">In .NET itself</strong>${md(p.real)}</div></div>`,
        p.tip && `<div class="callout tip">${ICON.bulb}<div><strong class="k">Tip</strong>${md(p.tip)}</div></div>`,
        p.warn && `<div class="callout warn">${ICON.warn}<div><strong class="k">Watch out</strong>${md(p.warn)}</div></div>`
      ].filter(Boolean).join(''));
    }
    if (p.qa && p.qa.length) {
      sec('qa', 'Check yourself', `<div class="qa">${p.qa.map(([q, a]) => `<details><summary>${md(q)}</summary><div>${md(a)}</div></details>`).join('')}</div>`);
    }
    if (p.links && p.links.length) {
      sec('links', 'Sources', `<ul class="sources">${p.links.map(([title, url]) =>
        `<li><a href="${esc(url)}" target="_blank" rel="noopener noreferrer"><span class="st">${esc(title)}</span><span class="sd">${esc(hostOf(url))}</span>${ICON.ext}</a></li>`).join('')}</ul>`);
    }
    const rel = (p.related || []).map((id) => byId.get(id)).filter(Boolean);
    if (rel.length) sec('related', 'Related topics', `<div class="related">${rel.map((r) => `<a href="${topicHref(r)}">${esc(r.title)}<small>${esc(r.track.title)}</small></a>`).join('')}</div>`);

    const prev = topics[p.pos - 1];
    const next = topics[p.pos + 1];
    const learned = S.learned.has(p.id);
    const saved = S.saved.has(p.id);
    const tDone = learnedIn(t);

    return `<div class="topic-layout">
      <article class="topic">
        <nav class="crumbs" aria-label="Breadcrumb"><a href="#/">Home</a><span aria-hidden="true">/</span><a href="${trackHref(t)}">${esc(t.title)}</a></nav>
        <p class="ns">Learn.${esc(t.ns || pascal(t.id))}.<b>${esc(pascal(p.id))}</b></p>
        <h1>${esc(p.title)}</h1>
        <div class="topic-meta">${level(p.level)}${(p.tags || []).map((g) => `<span class="chip">${esc(g)}</span>`).join('')}</div>
        <p class="lead">${md(p.summary)}</p>
        <div class="topic-actions">
          <button class="btn${learned ? ' is-on' : ''}" data-act="learn" aria-pressed="${learned}">${ICON.check}<span>${learned ? 'Learned' : 'Mark as learned'}</span></button>
          <button class="btn${saved ? ' is-on' : ''}" data-act="save" aria-pressed="${saved}">${saved ? ICON.starOn : ICON.star}<span>${saved ? 'Saved' : 'Save for later'}</span></button>
        </div>
        ${body}
        <nav class="pager" aria-label="Previous and next topic">
          ${prev ? `<a class="prev" href="${topicHref(prev)}"><small>Previous</small><strong>${esc(prev.title)}</strong></a>` : ''}
          ${next ? `<a class="next" href="${topicHref(next)}"><small>Next${next.track !== t ? ' track: ' + esc(next.track.title) : ''}</small><strong>${esc(next.title)}</strong></a>` : ''}
        </nav>
      </article>
      <aside class="toc" aria-label="On this page">
        <p>On this page</p>
        <ol>${toc.map(([id, title]) => `<li><a href="#" data-act="jump" data-to="sec-${id}">${title}</a></li>`).join('')}</ol>
        <div class="mini">
          <span>${esc(t.title)}: ${tDone} of ${t.topics.length} learned</span>
          <span><kbd>[</kbd> <kbd>]</kbd> previous, next</span>
          <span><kbd>L</kbd> learned <kbd>S</kbd> save</span>
        </div>
      </aside>
    </div>`;
  }

  /* ----- saved ----- */
  function viewSaved() {
    const list = topics.filter((p) => S.saved.has(p.id));
    return `<header class="practice-head"><h1>Saved topics</h1><p>Topics you marked to come back to. Press <kbd>S</kbd> on a topic to add or remove it.</p></header>
      <div class="deck">${list.length
        ? `<ol class="topic-rows">${list.map((p) => topicRow(p, true)).join('')}</ol>`
        : `<div class="empty"><h2>Nothing saved yet</h2><p>Open any topic and choose Save for later. It will show up here.</p><div class="btn-row"><a class="btn btn-primary" href="${topicHref(topics[0])}">Open the first topic</a></div></div>`}
      </div>`;
  }

  /* ----- flashcards ----- */
  const R = { scope: '', queue: [], idx: 0, flipped: false, again: new Map(), reviewed: 0 };
  const isDue = (cd, now = Date.now()) => { const st = S.cards[cd.key]; return st && st.due <= now; };
  function dueCount() { const now = Date.now(); return cards.reduce((n, cd) => n + (isDue(cd, now) ? 1 : 0), 0); }

  function scopeSelect(kind, scope) {
    return `<select class="select" data-act="scope" data-kind="${kind}" aria-label="Choose a track">
      <option value="">All tracks</option>
      ${stages.map((st) => `<optgroup label="${esc(st)}">${tracks.filter((t) => t.stage === st).map((t) => `<option value="${t.id}"${t.id === scope ? ' selected' : ''}>${esc(t.title)}</option>`).join('')}</optgroup>`).join('')}
    </select>`;
  }

  function buildSession(scope, any = false) {
    const pool = cards.filter((cd) => !scope || cd.topic.track.id === scope);
    const now = Date.now();
    let queue;
    if (any) queue = shuffle(pool.slice());
    else {
      const due = pool.filter((cd) => isDue(cd, now)).sort((a, b) => S.cards[a.key].due - S.cards[b.key].due);
      const fresh = shuffle(pool.filter((cd) => !S.cards[cd.key]));
      queue = due.concat(fresh);
    }
    Object.assign(R, { scope, queue: queue.slice(0, SESSION_SIZE), idx: 0, flipped: false, again: new Map(), reviewed: 0 });
  }

  function viewReview(scope = '') {
    if (scope && !tracks.some((t) => t.id === scope)) scope = '';
    buildSession(scope);
    const pool = cards.filter((cd) => !scope || cd.topic.track.id === scope);
    const now = Date.now();
    const due = pool.filter((cd) => isDue(cd, now)).length;
    const fresh = pool.filter((cd) => !S.cards[cd.key]).length;
    const strong = pool.filter((cd) => (S.cards[cd.key] || {}).box >= 3).length;
    return `<header class="practice-head">
        <h1>Flashcards</h1>
        <p>Answer in your head, flip the card, then grade yourself. Cards you find easy come back less often.</p>
        <div class="practice-bar">${scopeSelect('review', scope)}
          <div class="stats"><span><b>${due}</b> due</span><span><b>${fresh}</b> new</span><span><b>${strong}</b> of ${pool.length} known well</span></div>
        </div>
      </header>
      <div class="deck" id="deck"></div>`;
  }

  function renderDeck() {
    const deck = $('#deck');
    if (!deck) return;
    if (R.idx >= R.queue.length) {
      const finished = R.reviewed > 0;
      deck.innerHTML = `<div class="empty">
        <h2>${finished ? 'Session complete' : 'No cards due'}</h2>
        <p>${finished ? `You reviewed ${plural(R.reviewed, 'card')}. Cards you graded Again come back first next time.` : 'Every card in this set is scheduled for later. Come back tomorrow, or study a random set now.'}</p>
        <div class="btn-row"><button class="btn btn-primary" data-act="study-any">Study ${SESSION_SIZE} random cards</button><a class="btn" href="#/quiz${R.scope ? '/' + R.scope : ''}">Take a quiz</a></div>
      </div>`;
      return;
    }
    const cd = R.queue[R.idx];
    const st = S.cards[cd.key];
    deck.innerHTML = `
      <div class="deck-progress"><span>${R.idx + 1} / ${R.queue.length}</span><div class="bar"><i style="width:${pct(R.idx, R.queue.length)}%"></i></div><span>${st ? 'Review' : 'New'}</span></div>
      <div class="card-scene">
        <div class="card${R.flipped ? ' flipped' : ''}" data-act="flip" role="button" tabindex="0" aria-label="${R.flipped ? 'Answer shown' : 'Show answer'}">
          <div class="card-face front" aria-hidden="${R.flipped}">
            <p class="q">${md(cd.q)}</p>
            <div class="src"><span>${esc(cd.topic.track.title)}: ${esc(cd.topic.title)}</span><span class="hint">Press <kbd>Space</kbd> or click to flip</span></div>
          </div>
          <div class="card-face back" aria-hidden="${!R.flipped}">
            <p class="hint">${md(cd.q)}</p>
            <p class="a">${md(cd.a)}</p>
            <div class="src"><a href="${topicHref(cd.topic)}">Open ${esc(cd.topic.title)}</a>${level(cd.topic.level)}</div>
          </div>
        </div>
      </div>
      <div class="grades"${R.flipped ? '' : ' hidden'}>
        <button class="again" data-act="grade" data-g="1">Again<small>1, back in this session</small></button>
        <button class="good" data-act="grade" data-g="2">Good<small>2, a little later</small></button>
        <button class="easy" data-act="grade" data-g="3">Easy<small>3, much later</small></button>
      </div>`;
  }

  function flip() {
    if (CUR.kind !== 'review' || R.idx >= R.queue.length) return;
    R.flipped = !R.flipped;
    const card = $('.card');
    if (card) {
      card.classList.toggle('flipped', R.flipped);
      $('.card-face.front').setAttribute('aria-hidden', String(R.flipped));
      $('.card-face.back').setAttribute('aria-hidden', String(!R.flipped));
    }
    const g = $('.grades');
    if (g) g.hidden = !R.flipped;
  }

  function grade(g) {
    if (CUR.kind !== 'review' || !R.flipped || R.idx >= R.queue.length) return;
    const cd = R.queue[R.idx];
    const st = S.cards[cd.key] || { box: 0, due: 0 };
    if (g === 1) {
      st.box = 0;
      st.due = Date.now() + 10 * MIN;
      const n = (R.again.get(cd.key) || 0) + 1;
      R.again.set(cd.key, n);
      if (n <= 2) R.queue.push(cd);
    } else {
      st.box = Math.min(BOX_DAYS.length - 1, st.box + (g === 3 ? 2 : 1));
      st.due = Date.now() + BOX_DAYS[st.box] * DAY;
    }
    S.cards[cd.key] = st;
    R.reviewed++;
    R.idx++;
    R.flipped = false;
    persist();
    renderDeck();
    updateChrome();
  }

  /* ----- quiz ----- */
  const Q = { scope: '', items: [], idx: 0, score: 0, picked: null };
  const STOP = new Set('and with the from into for of vs in on to a an your how what why when its are is c# .net net basics essentials'.split(' '));
  const rxEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function masked(p) {
    let html = md(p.summary);
    const terms = new Set([p.title, p.title.replace(/\s*\(.*?\)\s*/g, ' ').trim()]);
    p.title.split(/[\s,/()]+/).forEach((w) => { if (w.length >= 3 && !STOP.has(w.toLowerCase())) terms.add(w); });
    const list = [...terms].filter(Boolean).sort((a, b) => b.length - a.length).map((w) => esc(w));
    if (!list.length) return html;
    const re = new RegExp(list.map(rxEsc).join('|'), 'gi');
    return html.split(/(<[^>]+>)/).map((part) => (part.startsWith('<') ? part : part.replace(re, '<span class="mask" role="img" aria-label="hidden"></span>'))).join('');
  }

  function buildQuiz(scope) {
    const pool = topics.filter((p) => !scope || p.track.id === scope);
    const picks = shuffle(pool.slice()).slice(0, Math.min(QUIZ_SIZE, pool.length));
    Q.items = picks.map((p) => {
      let others = p.track.topics.filter((o) => o !== p);
      if (others.length < 3) others = others.concat(topics.filter((o) => o.track.stage === p.track.stage && o !== p && !others.includes(o)));
      const options = shuffle([p].concat(shuffle(others.slice()).slice(0, 3)));
      return { p, options };
    });
    Object.assign(Q, { scope, idx: 0, score: 0, picked: null, missed: [] });
  }

  function viewQuiz(scope = '') {
    if (scope && !tracks.some((t) => t.id === scope)) scope = '';
    buildQuiz(scope);
    return `<header class="practice-head">
        <h1>Quiz</h1>
        <p>Each question shows a description with the name hidden. Pick the topic it describes.</p>
        <div class="practice-bar">${scopeSelect('quiz', scope)}</div>
      </header>
      <div class="deck" id="quiz"></div>`;
  }

  function renderQuiz() {
    const box = $('#quiz');
    if (!box) return;
    if (Q.idx >= Q.items.length) {
      const total = Q.items.length;
      const ratio = total ? Q.score / total : 0;
      const verdict = ratio === 1 ? 'A perfect round.' : ratio >= 0.7 ? 'Solid. Review the ones you missed and try again.' : 'Worth another pass. The topics you missed are listed below.';
      box.innerHTML = `<div class="empty score">
        <div class="big">${Q.score}<small> / ${total}</small></div>
        <p>${verdict}</p>
        <div class="btn-row"><button class="btn btn-primary" data-act="quiz-again">Start another round</button><a class="btn" href="#/review${Q.scope ? '/' + Q.scope : ''}">Review flashcards</a></div>
        ${Q.missed.length ? `<ul class="missed">${Q.missed.map((p) => `<li><a href="${topicHref(p)}">${esc(p.title)}</a></li>`).join('')}</ul>` : ''}
      </div>`;
      if (ratio === 1 && total >= 5) confetti();
      return;
    }
    const it = Q.items[Q.idx];
    const answered = Q.picked !== null;
    const ask = it.p.track.patterns ? 'Which pattern or principle is this?' : 'Which topic does this describe?';
    box.innerHTML = `
      <div class="deck-progress"><span>Question ${Q.idx + 1} of ${Q.items.length}</span><div class="bar"><i style="width:${pct(Q.idx, Q.items.length)}%"></i></div><span>${Q.score} correct</span></div>
      <div class="quiz-prompt"><p class="ask">${ask}</p><p class="body">${masked(it.p)}</p></div>
      <div class="choices">${it.options.map((o, i) => {
        let cls = '';
        if (answered && o === it.p) cls = ' right';
        else if (answered && i === Q.picked) cls = ' wrong';
        return `<button class="choice${cls}" data-act="pick" data-i="${i}"${answered ? ' disabled' : ''}><kbd>${i + 1}</kbd><span>${esc(o.title)}<br><small style="font-weight:400;color:var(--faint)">${esc(o.track.title)}</small></span></button>`;
      }).join('')}</div>
      <div class="quiz-foot">
        <p>${answered ? (it.options[Q.picked] === it.p ? 'Correct.' : `The answer is ${esc(it.p.title)}.`) + ` <a href="${topicHref(it.p)}">Read the topic</a>` : 'Press 1 to 4 to answer.'}</p>
        ${answered ? `<button class="btn btn-primary" data-act="quiz-next">${Q.idx + 1 < Q.items.length ? 'Next question' : 'See my score'}</button>` : ''}
      </div>`;
    if (answered) $('[data-act="quiz-next"]', box).focus({ preventScroll: true });
  }

  function pick(i) {
    if (CUR.kind !== 'quiz' || Q.picked !== null || Q.idx >= Q.items.length) return;
    const it = Q.items[Q.idx];
    if (i < 0 || i >= it.options.length) return;
    Q.picked = i;
    if (it.options[i] === it.p) Q.score++;
    else Q.missed.push(it.p);
    renderQuiz();
  }
  function quizNext() {
    if (CUR.kind !== 'quiz' || Q.picked === null) return;
    Q.idx++;
    Q.picked = null;
    renderQuiz();
  }

  function viewMissing() {
    return `<div class="empty" style="max-width:var(--measure);margin:40px auto"><h2>That page does not exist</h2><p>The link may point to a topic that was renamed. Search for it, or go back to the learning path.</p><div class="btn-row"><button class="btn btn-primary" data-act="palette">Search topics</button><a class="btn" href="#/">Go to the learning path</a></div></div>`;
  }

  /* ---------- sidebar ---------- */
  function renderTree() {
    const tree = $('#tree');
    const scroll = tree.scrollTop;
    tree.innerHTML = stages.map((st) => `<p class="tree-stage">${esc(st)}</p>` + tracks.filter((t) => t.stage === st).map((t) => {
      const open = S.open.has(t.id);
      const done = learnedIn(t);
      return `<div class="tree-track">
        <button class="tree-head" data-act="tree" data-id="${t.id}" aria-expanded="${open}">${ICON.chev}<span class="t">${esc(t.title)}</span><span class="n${done === t.topics.length ? ' done' : ''}">${done}/${t.topics.length}</span></button>
        <ul class="tree-list"${open ? '' : ' hidden'}>
          <li><a class="tree-track-link" href="${trackHref(t)}" data-track="${t.id}">Track overview</a></li>
          ${t.topics.map((p) => `<li><a href="${topicHref(p)}" data-id="${p.id}"><span class="dot${S.learned.has(p.id) ? ' on' : ''}"></span>${esc(p.title)}</a></li>`).join('')}
        </ul>
      </div>`;
    }).join('')).join('');
    tree.scrollTop = scroll;
    markActive();
  }

  function markActive() {
    $$('.tree a.active, .tree-head.active').forEach((a) => a.classList.remove('active'));
    $$('.top-links a').forEach((a) => a.classList.toggle('active', a.dataset.nav === CUR.kind));
    let t = null;
    if (CUR.kind === 'topic') {
      const a = $(`.tree a[data-id="${CUR.data.id}"]`);
      if (a) a.classList.add('active');
      t = CUR.data.track;
    } else if (CUR.kind === 'track') {
      t = CUR.data;
      const a = $(`.tree a[data-track="${t.id}"]`);
      if (a) a.classList.add('active');
    }
    if (t) {
      const head = $(`.tree-head[data-id="${t.id}"]`);
      if (head) head.classList.add('active');
    }
  }

  function revealInTree(t) {
    if (!S.open.has(t.id)) {
      S.open.add(t.id);
      persist();
      const head = $(`.tree-head[data-id="${t.id}"]`);
      if (head) { head.setAttribute('aria-expanded', 'true'); head.nextElementSibling.hidden = false; }
    }
    const active = $('.tree a.active') || $(`.tree-head[data-id="${t.id}"]`);
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  function updateChrome() {
    const n = S.learned.size;
    $('#overall').innerHTML = `<div class="overall-row"><span>Your progress</span><span><strong>${n}</strong> of ${topics.length} learned</span></div><div class="bar"><i style="width:${pct(n, topics.length)}%"></i></div>`;
    const due = dueCount();
    $('#due-pill').textContent = due ? String(due) : '';
  }

  /* ---------- router ---------- */
  let CUR = { kind: null, data: null };
  let spy = null;
  let firstRender = true;

  function show(html, kind, data, title) {
    CUR = { kind, data };
    const main = $('#main');
    main.innerHTML = `<div class="view">${html}</div>`;
    document.title = title ? `${title} | .NET Field Guide` : '.NET Field Guide';
    window.scrollTo(0, 0);
    markActive();
    if (data && kind === 'topic') revealInTree(data.track);
    if (data && kind === 'track') revealInTree(data);
    if (spy) { spy.disconnect(); spy = null; }
    if (kind === 'topic') setupSpy();
    if (kind === 'review') renderDeck();
    if (kind === 'quiz') renderQuiz();
    if (!firstRender) main.focus({ preventScroll: true });
    firstRender = false;
    onScroll();
  }

  function route() {
    closeNav();
    closePalette();
    const parts = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
    const [a, b, c] = parts;
    if (!a) return show(viewHome(), 'home', null);
    if (a === 't') {
      const t = tracks.find((x) => x.id === b);
      if (!t) return show(viewMissing(), 'missing');
      if (!c) return show(viewTrack(t), 'track', t, t.title);
      const p = byId.get(c);
      if (p && p.track === t) return show(viewTopic(p), 'topic', p, p.title);
      return show(viewMissing(), 'missing');
    }
    if (a === 'review') return show(viewReview(b), 'review', null, 'Flashcards');
    if (a === 'quiz') return show(viewQuiz(b), 'quiz', null, 'Quiz');
    if (a === 'saved') return show(viewSaved(), 'saved', null, 'Saved topics');
    return show(viewMissing(), 'missing');
  }

  function setupSpy() {
    const links = $$('.toc a[data-to]');
    if (!links.length || !('IntersectionObserver' in window)) return;
    spy = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) links.forEach((l) => l.classList.toggle('on', l.dataset.to === e.target.id));
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    links.forEach((l) => { const s = document.getElementById(l.dataset.to); if (s) spy.observe(s); });
  }

  /* ---------- actions ---------- */
  function toggleLearn() {
    if (CUR.kind !== 'topic') return;
    const p = CUR.data;
    const on = !S.learned.has(p.id);
    if (on) S.learned.add(p.id); else S.learned.delete(p.id);
    persist();
    const btn = $('[data-act="learn"]');
    if (btn) {
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.querySelector('span').textContent = on ? 'Learned' : 'Mark as learned';
    }
    renderTree();
    updateChrome();
    const mini = $('.toc .mini span');
    if (mini) mini.textContent = `${p.track.title}: ${learnedIn(p.track)} of ${p.track.topics.length} learned`;
    if (on && learnedIn(p.track) === p.track.topics.length) {
      toast(`Track complete: ${p.track.title}`);
      confetti();
    } else toast(on ? 'Marked as learned' : 'Removed from learned');
  }

  function toggleSave() {
    if (CUR.kind !== 'topic') return;
    const p = CUR.data;
    const on = !S.saved.has(p.id);
    if (on) S.saved.add(p.id); else S.saved.delete(p.id);
    persist();
    const btn = $('[data-act="save"]');
    if (btn) {
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.innerHTML = `${on ? ICON.starOn : ICON.star}<span>${on ? 'Saved' : 'Save for later'}</span>`;
    }
    toast(on ? 'Saved for later' : 'Removed from saved');
  }

  function step(dir) {
    if (CUR.kind !== 'topic') return;
    const n = topics[CUR.data.pos + dir];
    if (n) location.hash = topicHref(n);
  }

  function currentTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr) return attr;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  function toggleTheme() {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    store.set('theme', next);
  }

  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function confetti() {
    if (reducedMotion()) return;
    const cv = $('#confetti');
    const ctx = cv.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const W = window.innerWidth;
    const H = window.innerHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
    ctx.scale(dpr, dpr);
    const colors = ['#512BD4', '#9B82FF', '#FFB547', '#5FD4C4', '#F79BBE'];
    const bits = Array.from({ length: 150 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * 120, y: H * 0.3,
      vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 13 - 4,
      s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.35,
      c: colors[(Math.random() * colors.length) | 0]
    }));
    let frame = 0;
    (function tick() {
      ctx.clearRect(0, 0, W, H);
      for (const b of bits) {
        b.vy += 0.36; b.vx *= 0.985; b.x += b.vx; b.y += b.vy; b.r += b.vr;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
      }
      if (++frame < 170) requestAnimationFrame(tick); else ctx.clearRect(0, 0, W, H);
    })();
  }

  function copyCode(btn) {
    const fig = btn.closest('.code');
    const srcs = codeStore.get(fig.dataset.code) || [];
    const tabs = $$('.code-tab', fig);
    const i = Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
    const text = srcs[i] || '';
    const done = () => {
      btn.classList.add('done');
      btn.querySelector('span').textContent = 'Copied';
      setTimeout(() => { btn.classList.remove('done'); btn.querySelector('span').textContent = 'Copy'; }, 1600);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
    else fallbackCopy(text, done);
  }
  function fallbackCopy(text, done) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); done(); } catch { toast('Copy failed. Select the code and copy it manually.'); }
    ta.remove();
  }

  function selectTab(btn) {
    const fig = btn.closest('.code');
    const i = Number(btn.dataset.i);
    $$('.code-tab', fig).forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    $$('pre', fig).forEach((pre, k) => { pre.hidden = k !== i; });
  }

  function openNav() { document.body.classList.add('nav-open'); }
  function closeNav() { document.body.classList.remove('nav-open'); }

  function openHelp() { $('#help').hidden = false; $('#help .btn').focus(); }
  function closeHelp() { $('#help').hidden = true; }

  function resetProgress() {
    if (!window.confirm('Reset all progress, saved topics and flashcard schedules in this browser?')) return;
    S.learned.clear();
    S.saved.clear();
    S.cards = {};
    S.last = null;
    store.set('last', null);
    persist();
    renderTree();
    updateChrome();
    route();
    toast('Progress reset');
  }

  /* ---------- command palette ---------- */
  const P = { items: [], sel: 0, opener: null };

  function search(q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    const out = [];
    for (const p of topics) {
      const title = p.title.toLowerCase();
      const tags = (p.tags || []).join(' ').toLowerCase();
      const trackT = p.track.title.toLowerCase();
      const summary = p.summary.toLowerCase();
      let score = 0;
      let ok = true;
      for (const term of terms) {
        if (title.startsWith(term)) score += 12;
        else if (new RegExp('\\b' + rxEsc(term)).test(title)) score += 9;
        else if (title.includes(term)) score += 6;
        else if (tags.includes(term)) score += 4;
        else if (trackT.includes(term)) score += 2;
        else if (summary.includes(term)) score += 1;
        else { ok = false; break; }
      }
      if (ok) out.push([score - p.level * 0.01, p]);
    }
    return out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  }

  function hilite(text, q) {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean).map((t) => rxEsc(esc(t)));
    const html = esc(text);
    if (!terms.length) return html;
    return html.replace(new RegExp('(' + terms.join('|') + ')', 'gi'), '<mark>$1</mark>');
  }

  function renderPalette() {
    const q = $('#palette-q').value.trim();
    const groups = [];
    if (!q) {
      const last = S.last && byId.get(S.last);
      const jump = [];
      if (last) jump.push({ href: topicHref(last), title: last.title, sub: 'Continue where you left off', right: level(last.level) });
      topics.filter((p) => S.saved.has(p.id) && p !== last).slice(0, 4).forEach((p) => jump.push({ href: topicHref(p), title: p.title, sub: 'Saved, ' + p.track.title, right: level(p.level) }));
      if (jump.length) groups.push(['Jump back in', jump]);
      groups.push(['Tracks', tracks.map((t) => ({ href: trackHref(t), title: t.title, sub: `${t.stage}, ${plural(t.topics.length, 'topic')}`, right: `<span class="chip">${learnedIn(t)}/${t.topics.length}</span>` }))]);
      groups.push(['Practice', [
        { href: '#/review', title: 'Flashcards', sub: `${dueCount()} due now` },
        { href: '#/quiz', title: 'Quiz', sub: 'Ten questions across all tracks' },
        { href: '#/saved', title: 'Saved topics', sub: plural(S.saved.size, 'topic') }
      ]]);
    } else {
      const ts = tracks.filter((t) => t.title.toLowerCase().includes(q.toLowerCase()));
      if (ts.length) groups.push(['Tracks', ts.map((t) => ({ href: trackHref(t), title: t.title, html: hilite(t.title, q), sub: plural(t.topics.length, 'topic') }))]);
      const hits = search(q).slice(0, 40);
      if (hits.length) groups.push(['Topics', hits.map((p) => ({ href: topicHref(p), title: p.title, html: hilite(p.title, q), sub: `${p.track.title}. ${p.summary.replace(/[`*]/g, '')}`, right: level(p.level) }))]);
    }
    P.items = groups.flatMap((g) => g[1]);
    P.sel = 0;
    let k = 0;
    const list = $('#palette-list');
    list.innerHTML = groups.length
      ? groups.map(([name, items]) => `<li class="grp" role="presentation">${esc(name)}</li>` + items.map((it) => {
        const i = k++;
        return `<li role="presentation"><a href="${it.href}" role="option" id="po-${i}" data-i="${i}" aria-selected="${i === 0}"><span class="pt">${it.html || esc(it.title)}</span>${it.sub ? `<span class="ps">${esc(it.sub)}</span>` : ''}${it.right ? `<span class="pr">${it.right}</span>` : ''}</a></li>`;
      }).join('')).join('')
      : `<li class="none">No topics match "${esc(q)}". Try a shorter word, a tag such as async or pattern, or a class name.</li>`;
    $('#palette-q').setAttribute('aria-activedescendant', P.items.length ? 'po-0' : '');
  }

  function movePalette(d) {
    if (!P.items.length) return;
    P.sel = (P.sel + d + P.items.length) % P.items.length;
    $$('#palette-list a').forEach((a) => a.setAttribute('aria-selected', String(Number(a.dataset.i) === P.sel)));
    const el = $(`#po-${P.sel}`);
    if (el) el.scrollIntoView({ block: 'nearest' });
    $('#palette-q').setAttribute('aria-activedescendant', 'po-' + P.sel);
  }

  function openPalette() {
    P.opener = document.activeElement;
    $('#palette').hidden = false;
    const input = $('#palette-q');
    input.value = '';
    renderPalette();
    input.focus();
  }
  function closePalette() {
    const pal = $('#palette');
    if (pal.hidden) return;
    pal.hidden = true;
    if (P.opener && document.contains(P.opener)) P.opener.focus({ preventScroll: true });
  }

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) {
      if (e.target.closest('#palette-list a')) closePalette();
      return;
    }
    const act = el.dataset.act;
    switch (act) {
      case 'learn': toggleLearn(); break;
      case 'save': toggleSave(); break;
      case 'copy': copyCode(el); break;
      case 'examples': {
        S.examples = el.getAttribute('aria-checked') !== 'true';
        store.set('examples', S.examples);
        el.setAttribute('aria-checked', String(S.examples));
        const list = $('.points');
        if (list) list.classList.toggle('hide-ex', !S.examples);
        break;
      }
      case 'tab': selectTab(el); break;
      case 'tree': {
        const id = el.dataset.id;
        const open = el.getAttribute('aria-expanded') !== 'true';
        el.setAttribute('aria-expanded', String(open));
        el.nextElementSibling.hidden = !open;
        if (open) S.open.add(id); else S.open.delete(id);
        persist();
        break;
      }
      case 'level': S.level = Number(el.dataset.l); show(viewTrack(CUR.data), 'track', CUR.data, CUR.data.title); break;
      case 'jump': {
        e.preventDefault();
        const target = document.getElementById(el.dataset.to);
        if (target) target.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
        break;
      }
      case 'flip': if (!e.target.closest('a')) flip(); break;
      case 'grade': grade(Number(el.dataset.g)); break;
      case 'study-any': buildSession(R.scope, true); renderDeck(); break;
      case 'pick': pick(Number(el.dataset.i)); break;
      case 'quiz-next': quizNext(); break;
      case 'quiz-again': buildQuiz(Q.scope); renderQuiz(); break;
      case 'palette': openPalette(); break;
      case 'theme': toggleTheme(); break;
      case 'help': openHelp(); break;
      case 'close-help': closeHelp(); break;
      case 'open-nav': openNav(); break;
      case 'close-nav': closeNav(); break;
      case 'reset': resetProgress(); break;
      case 'skip': e.preventDefault(); $('#main').focus(); break;
      case 'replay': {
        const pl = $('#pipeline');
        pl.classList.remove('play');
        void pl.offsetWidth;
        pl.classList.add('play');
        break;
      }
      default: break;
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-act="scope"]');
    if (!el) return;
    const base = el.dataset.kind === 'review' ? '#/review' : '#/quiz';
    location.hash = el.value ? `${base}/${el.value}` : base;
  });

  $('#palette').addEventListener('click', (e) => { if (e.target.id === 'palette') closePalette(); });
  $('#help').addEventListener('click', (e) => { if (e.target.id === 'help') closeHelp(); });
  $('#palette-q').addEventListener('input', renderPalette);

  document.addEventListener('keydown', (e) => {
    const key = e.key;
    if ((e.metaKey || e.ctrlKey) && key.toLowerCase() === 'k') {
      e.preventDefault();
      if ($('#palette').hidden) openPalette(); else closePalette();
      return;
    }
    if (!$('#palette').hidden) {
      if (key === 'Escape') { e.preventDefault(); closePalette(); }
      else if (key === 'ArrowDown') { e.preventDefault(); movePalette(1); }
      else if (key === 'ArrowUp') { e.preventDefault(); movePalette(-1); }
      else if (key === 'Enter') {
        e.preventDefault();
        const it = P.items[P.sel];
        if (it) { closePalette(); location.hash = it.href; }
      }
      return;
    }
    if (key === 'Escape') { closeHelp(); closeNav(); return; }
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!$('#help').hidden && key !== '?') return;

    // Arrow keys move between code tabs when a tab has focus.
    if ((key === 'ArrowRight' || key === 'ArrowLeft') && document.activeElement.classList.contains('code-tab')) {
      const tabs = $$('.code-tab', document.activeElement.closest('.code'));
      const i = tabs.indexOf(document.activeElement);
      const n = tabs[(i + (key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
      selectTab(n);
      n.focus();
      e.preventDefault();
      return;
    }

    switch (key) {
      case '/': e.preventDefault(); openPalette(); break;
      case '?': if ($('#help').hidden) openHelp(); else closeHelp(); break;
      case 't': case 'T': toggleTheme(); break;
      case '[': step(-1); break;
      case ']': step(1); break;
      case 'l': case 'L': toggleLearn(); break;
      case 's': case 'S': toggleSave(); break;
      case ' ':
        if (CUR.kind === 'review' && (!document.activeElement || !/^(BUTTON|A)$/.test(document.activeElement.tagName) || document.activeElement.classList.contains('card'))) { e.preventDefault(); flip(); }
        break;
      case 'Enter':
        if (CUR.kind === 'review' && document.activeElement && document.activeElement.classList.contains('card')) { e.preventDefault(); flip(); }
        break;
      case '1': case '2': case '3': case '4': {
        const n = Number(key);
        if (CUR.kind === 'review' && n <= 3) grade(n);
        if (CUR.kind === 'quiz') pick(n - 1);
        break;
      }
      default: break;
    }
  });

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      $('#readbar').style.transform = `scaleX(${CUR.kind === 'topic' && max > 0 ? Math.min(1, window.scrollY / max) : 0})`;
      ticking = false;
    });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', route);

  /* ---------- boot ---------- */
  const skip = $('.skip');
  skip.dataset.act = 'skip';
  if (navigator.platform && !/Mac|iPhone|iPad/.test(navigator.platform)) $$('.kbd-hint').forEach((k) => { k.textContent = 'Ctrl K'; });
  $('.search-label').textContent = `Search ${topics.length} topics, patterns, tags`;
  if (!S.open.size && tracks[0]) S.open.add(tracks[0].id);
  renderTree();
  updateChrome();
  route();
})();
