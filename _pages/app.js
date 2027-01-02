// Tsuzuri Documentation & Visual Handbook client runtime — vanilla JavaScript, zero external libraries.
(function () {
  'use strict';

  const spec = globalThis.TSUZURI_DOCS_SPEC;
  const refIndex = globalThis.TSUZURI_REF_INDEX;
  const shared = globalThis.TSUZURI_GUIDE_SHARED;
  const langs = globalThis.TSUZURI_GUIDE_LANGS;
  if (!spec || !refIndex || !shared || !langs) return;

  const SUPPORTED_LANGS = ['en', 'ja', 'zh', 'ko', 'es'];
  const DEFAULT_LANG = 'en';
  const STORAGE_LANG_KEY = 'tsuzuri_pages_lang';
  const STORAGE_THEME_KEY = 'tsuzuri_pages_theme';
  const PLACEHOLDER_RE = /\{\{([a-zA-Z0-9_]+)\}\}/g;
  const HTML_TAG_STRIP_RE = /<[^>]+>/g;

  const TZ_KEYWORDS = new Set([
    'record', 'union', 'pure', 'io', 'const', 'def', 'rec', 'and', 'let', 'let!', 'mut',
    'match', 'with', 'when', 'if', 'then', 'elif', 'else', 'for', 'in', 'do', 'while',
    'to', 'downto', 'return', 'return!', 'use', 'use!', 'do!', 'and!', 'match!', 'yield', 'yield!',
    'ref', 'own', 'deref', 'as', 'of', 'new', 'try', 'finally', 'raise', 'tzroutine', 'select',
    'default', 'class', 'instance', 'deriving', 'dyn', 'using', 'namespace', 'export', 'extern',
    'view', 'test', 'assert', 'where', 'private', 'type', 'fn', 'true', 'false', 'break', 'continue',
  ]);

  const TZ_TYPES = new Set([
    'i8', 'i16', 'i32', 'i64', 'i128', 'i8u', 'i16u', 'i32u', 'i64u', 'i128u', 'ubyte', 'isize', 'usize',
    'f16', 'f32', 'f64', 'f128', 'd32', 'd64', 'd128', 'r64', 'r128',
    'fix64', 'fix128', 'bigint', 'bool', 'char', 'utf8char', 'string', 'utf8string', 'unit',
    'Array', 'FixedArray', 'List', 'Seq', 'Iter', 'Iterator', 'Result', 'Maybe', 'IO',
    'Channel', 'SendOnly', 'ReceiveOnly', 'DataChannel', 'Vec', 'SmallVec', 'SmallBytes',
    'Map', 'Set', 'HashMap', 'HashSet', 'PriorityQueue', 'Matrix', 'MatrixView', 'Tensor',
    'Rc', 'Arc', 'Weak', 'Arena', 'BumpArena', 'Mutex', 'RwMutex', 'Atomic', 'Context', 'Lazy',
  ]);

  const TZ_TOKEN_RE = /(\/\/[^\n]*|u8\$"(?:[^"\\]|\\.)*"|\$"(?:[^"\\]|\\.)*"|u8"(?:[^"\\]|\\.)*"|b"(?:[^"\\]|\\.)*"|"(?:[^"\\]|\\.)*"|b?'(?:[^'\\]|\\.)*'|@[a-z_][a-z0-9_]*|'(?:[a-z_][a-z0-9_]*)\b|0x[0-9a-fA-F_]+(?:i(?:8|16|32|64|128)u?|ubyte)?|0b[01_]+(?:i(?:8|16|32|64|128)u?|ubyte)?|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?(?:i(?:8|16|32|64|128)u?|ubyte|f(?:16|32|64|128)|d(?:32|64|128)|r(?:64|128)|fix(?:64|128)|n)?\b|\b(?:let|use|do|and|match|return|yield)!|\b[A-Za-z_][A-Za-z0-9_]*\b|\|>|>>|<<|::|->|<-|\.\.=|\.\.<|<\.\.<|<\.\.|\?[A-Za-z_]*|\^\d+)/g;

  const guideOrder = shared.parts.flatMap((part) => part.chapters);
  const partById = new Map(shared.parts.map((part) => [part.id, part]));
  const refPageBySlug = new Map(refIndex.pages.map((page) => [page.slug, page]));
  const refOrder = refIndex.pages.map((page) => page.slug);
  const refPartByNum = new Map(refIndex.parts.map((part) => [part.num, part]));
  const chunkPromises = new Map();

  // Map each reference slug (and part fallback) to a companion Visual Guide chapter
  const pairedGuideByRefSlug = new Map();
  for (const chapterId of guideOrder) {
    const meta = shared.chaptersMeta[chapterId];
    if (!meta) continue;
    for (const slug of meta.refSlugs || []) {
      if (!pairedGuideByRefSlug.has(slug)) pairedGuideByRefSlug.set(slug, chapterId);
    }
  }
  const pairedGuideByPart = {
    0: 'cheat-stdlib',
    1: 'quickstart',
    2: 'tour',
    3: 'pipelines',
    4: 'shapes',
    5: 'ownership',
    6: 'packages',
    7: 'concurrency',
    8: 'collections',
    9: 'cheat-cli',
  };

  const templateVars = {
    compilerVersion: spec.compilerVersion,
    tag: spec.tag,
    extensionVersion: spec.extensionVersion,
    stdlibModules: String(spec.stdlibModules),
    refCount: String(spec.referencePagesCount),
    hostsCount: String(spec.hostsCount),
  };

  let currentLang = DEFAULT_LANG;
  let navMode = 'guide';
  let currentRoute = { kind: 'home', id: 'home', section: '' };
  let renderSeq = 0;
  let cachedSearchLang = '';
  let cachedGuideDocs = [];

  function escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  function stripTags(html) {
    return String(html).replace(HTML_TAG_STRIP_RE, ' ').replace(/\s+/g, ' ').trim();
  }

  function formatVars(str) {
    return String(str).replace(PLACEHOLDER_RE, (_, key) => (Object.hasOwn(templateVars, key) ? templateVars[key] : ''));
  }

  function dict() {
    return langs[currentLang] || langs[DEFAULT_LANG];
  }

  function ui(key) {
    const d = dict();
    return formatVars(d.ui[key] ?? langs[DEFAULT_LANG].ui[key] ?? key);
  }

  function readStorage(key) {
    try {
      return globalThis.localStorage ? globalThis.localStorage.getItem(key) : null;
    } catch {
      // Ignore storage errors in restricted browser privacy contexts.
      return null;
    }
  }

  function writeStorage(key, value) {
    try {
      if (globalThis.localStorage) globalThis.localStorage.setItem(key, value);
    } catch {
      // Ignore quota or restricted browsing storage errors.
    }
  }

  function detectInitialLang() {
    try {
      const params = new URLSearchParams(globalThis.location.search);
      const fromQuery = params.get('lang');
      if (fromQuery && SUPPORTED_LANGS.includes(fromQuery)) return fromQuery;
    } catch {
      // Fall back to saved or default language.
    }
    const saved = readStorage(STORAGE_LANG_KEY);
    if (saved && SUPPORTED_LANGS.includes(saved)) return saved;
    return DEFAULT_LANG;
  }

  function detectInitialTheme() {
    const saved = readStorage(STORAGE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (globalThis.matchMedia && globalThis.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
    return 'light';
  }

  function highlightCode(source, lang) {
    if (lang !== 'tsuzuri') {
      const escaped = escapeHtml(source);
      if (lang === 'sh' || lang === 'toml') {
        return escaped.replace(/(^|\s)(#[^\n]*)/gm, '$1<span class="tok-cm">$2</span>');
      }
      return escaped;
    }
    let html = '';
    let cursor = 0;
    for (const match of source.matchAll(TZ_TOKEN_RE)) {
      const index = match.index;
      if (index > cursor) html += escapeHtml(source.slice(cursor, index));
      const token = match[0];
      let cls = '';
      if (token.startsWith('//')) cls = 'tok-cm';
      else if (
        token.startsWith('"') ||
        token.startsWith('$"') ||
        token.startsWith('u8"') ||
        token.startsWith('u8$"') ||
        token.startsWith('b"') ||
        token.startsWith("b'") ||
        (token.startsWith("'") && token.endsWith("'") && token.length >= 3)
      ) {
        cls = 'tok-str';
      } else if (token.startsWith('@')) cls = 'tok-attr';
      else if (token.startsWith("'")) cls = 'tok-ty';
      else if (/^\d/.test(token)) cls = 'tok-num';
      else if (TZ_KEYWORDS.has(token)) cls = 'tok-kw';
      else if (TZ_TYPES.has(token)) cls = 'tok-ty';
      else if (/^[A-Z]/.test(token)) cls = 'tok-mod';
      else if (/^(?:\|>|>>|<<|::|->|<-|\.\.=|\.\.<|<\.\.<|<\.\.|\?[A-Za-z_]*|\^\d+)$/.test(token)) cls = 'tok-op';
      html += cls ? `<span class="${cls}">${escapeHtml(token)}</span>` : escapeHtml(token);
      cursor = index + token.length;
    }
    if (cursor < source.length) html += escapeHtml(source.slice(cursor));
    return html;
  }

  function parseHash(rawHash) {
    const clean = decodeURIComponent((rawHash || '').replace(/^#/, '').trim());
    if (!clean || clean === 'home') {
      return { kind: 'home', id: 'home', section: '' };
    }
    if (clean.startsWith('ref/')) {
      const rest = clean.slice(4);
      if (refPageBySlug.has(rest)) {
        return { kind: 'ref', id: rest, section: '' };
      }
      const lastSlash = rest.lastIndexOf('/');
      if (lastSlash > 0) {
        const candidateSlug = rest.slice(0, lastSlash);
        const anchor = rest.slice(lastSlash + 1);
        if (refPageBySlug.has(candidateSlug)) {
          return { kind: 'ref', id: candidateSlug, section: anchor };
        }
      }
      return { kind: 'ref', id: 'index', section: '' };
    }
    const slash = clean.indexOf('/');
    const chapterId = slash >= 0 ? clean.slice(0, slash) : clean;
    const section = slash >= 0 ? clean.slice(slash + 1) : '';
    if (shared.chaptersMeta[chapterId]) {
      return { kind: 'guide', id: chapterId, section };
    }
    return { kind: 'home', id: 'home', section: '' };
  }

  function loadRefChunk(chunkName) {
    globalThis.TSUZURI_REF_PAGES = globalThis.TSUZURI_REF_PAGES || {};
    if (chunkPromises.has(chunkName)) return chunkPromises.get(chunkName);
    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `./ref-chunks/${encodeURIComponent(chunkName)}.js`;
      script.async = true;
      script.onload = () => resolve(globalThis.TSUZURI_REF_PAGES);
      script.onerror = () => {
        chunkPromises.delete(chunkName);
        reject(new Error(`Failed to load reference bundle: ${chunkName}`));
      };
      document.head.appendChild(script);
    });
    chunkPromises.set(chunkName, promise);
    return promise;
  }

  function refPartTitle(partNum) {
    const labels = dict().refLabels;
    return labels[`part${partNum}`] || `Part ${partNum}`;
  }

  function refGroupTitle(groupKey, fallbackJa) {
    const groups = dict().refLabels.groups || {};
    return groups[groupKey] || fallbackJa || '';
  }

  function renderCodeBlockById(codeId) {
    const item = shared.codeBlocks[codeId];
    if (!item) return '';
    const headTitle = escapeHtml(item.title || item.file || item.lang || 'Tsuzuri');
    const highlighted = highlightCode(item.code, item.lang);
    let foot = '';
    if (item.run !== undefined) {
      foot = `<div class="code-foot"><span class="code-foot-label">${escapeHtml(ui('runVerified'))}</span><code class="code-foot-out">${escapeHtml(item.run)}</code></div>`;
    } else if (item.test) {
      foot = `<div class="code-foot"><span class="code-foot-label">${escapeHtml(ui('testVerified'))}</span><code class="code-foot-out">ok</code></div>`;
    } else if (item.check) {
      foot = `<div class="code-foot"><span class="code-foot-label">${escapeHtml(ui('checkVerified'))}</span><code class="code-foot-out">ok</code></div>`;
    }
    return [
      `<div class="code-card${item.lang === 'tsuzuri' ? ' is-tz' : ''}">`,
      `<div class="code-head"><span class="code-lang">${headTitle}</span><button type="button" class="copy-code-btn" data-copy-code>${escapeHtml(ui('copy'))}</button></div>`,
      `<pre class="code-body"><code>${highlighted}</code></pre>`,
      foot,
      '</div>',
    ].join('');
  }

  function renderStdlibDirectoryHtml() {
    const part8 = refPartByNum.get(8);
    if (!part8) return '';
    return part8.groups
      .map((group) => {
        const label = escapeHtml(refGroupTitle(group.groupKey, group.titleJa));
        const chips = group.slugs
          .map((slug) => {
            const page = refPageBySlug.get(slug);
            if (!page) return '';
            const tip = page.summary ? ` title="${escapeHtml(page.summary)}"` : '';
            return `<a class="ref-chip" href="#ref/${escapeHtml(slug)}"${tip}>${escapeHtml(page.navTitle)}</a>`;
          })
          .join('');
        return `<div class="v-card" style="margin-bottom:0.85rem"><h3>${label}</h3><div class="ref-chip-list" style="margin-top:0.5rem">${chips}</div></div>`;
      })
      .join('');
  }

  function renderGuideBlock(block) {
    if (block.type === 'p') {
      return `<p>${block.html}</p>`;
    }
    if (block.type === 'ul' || block.type === 'ol') {
      const tag = block.type;
      return `<${tag}>${(block.items || []).map((item) => `<li>${item}</li>`).join('')}</${tag}>`;
    }
    if (block.type === 'code') {
      return renderCodeBlockById(block.id);
    }
    if (block.type === 'diagram') {
      const svg = shared.diagrams[block.id] || '';
      const cap = block.caption ? `<div class="diagram-caption">${escapeHtml(block.caption)}</div>` : '';
      return `<figure class="diagram-card">${svg}${cap}</figure>`;
    }
    if (block.type === 'split') {
      const renderSide = (side) => {
        const tone = side.tone ? ` is-${side.tone}` : '';
        return [
          `<div class="v-card${tone}">`,
          `<span class="v-card-tag">${escapeHtml(side.tag)}</span>`,
          `<h3>${escapeHtml(side.title)}</h3>`,
          `<p>${escapeHtml(side.desc)}</p>`,
          renderCodeBlockById(side.codeId),
          '</div>',
        ].join('');
      };
      return `<div class="visual-grid-2">${renderSide(block.left)}${renderSide(block.right)}</div>`;
    }
    if (block.type === 'cards') {
      const gridCls = block.cols === 2 ? 'visual-grid-2' : 'visual-grid-3';
      const items = (block.items || [])
        .map((item) => {
          const tone = item.tone ? ` is-${item.tone}` : '';
          return `<div class="v-card${tone}"><span class="v-card-tag">${escapeHtml(item.tag)}</span><h3>${escapeHtml(item.title)}</h3><p>${escapeHtml(item.body)}</p></div>`;
        })
        .join('');
      return `<div class="${gridCls}">${items}</div>`;
    }
    if (block.type === 'table') {
      const thead = `<thead><tr>${block.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${block.rows
        .map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      return `<div class="table-scroll"><table>${thead}${tbody}</table></div>`;
    }
    if (block.type === 'callout') {
      const tone = block.tone ? ` is-${block.tone}` : '';
      return `<aside class="callout${tone}"><div class="callout-title">${escapeHtml(block.title)}</div>${block.html}</aside>`;
    }
    if (block.type === 'stdlibMap') {
      return renderStdlibDirectoryHtml();
    }
    return '';
  }

  function renderHomeHtml() {
    const d = dict();
    const h = d.home;
    const pills = h.pills
      .map((pill) => `<span class="stat-pill">${escapeHtml(formatVars(pill))}</span>`)
      .join('');

    const tracks = h.tracks
      .map((track) => {
        const steps = track.steps
          .map((step) => `<li><a href="${escapeHtml(step.href)}">${escapeHtml(step.label)}</a></li>`)
          .join('');
        return `<section class="go-card"><h2>${escapeHtml(track.title)}</h2><ol class="go-steps">${steps}</ol></section>`;
      })
      .join('');

    const guideParts = shared.parts
      .map((part) => {
        const pText = d.parts[part.id] || { title: part.id, desc: '' };
        const tiles = part.chapters
          .map((cid) => {
            const meta = shared.chaptersMeta[cid];
            const cText = d.chapters[cid];
            if (!meta || !cText) return '';
            const rec = meta.rec ? `<em class="rec-badge">${escapeHtml(ui('recommended'))}</em>` : '';
            return [
              `<a class="tile" href="#${escapeHtml(cid)}">`,
              `<span class="tile-pic">${meta.tileSvg}</span>`,
              `<span class="tile-title">${escapeHtml(cText.title)}${rec}</span>`,
              `<small class="tile-desc">${escapeHtml(cText.summary)}</small>`,
              '</a>',
            ].join('');
          })
          .join('');
        return [
          `<section class="part-section" style="--h:${part.hue}">`,
          `<header class="part-head"><span class="part-num">${escapeHtml(part.num)}</span><h2>${escapeHtml(pText.title)}</h2><p>${escapeHtml(pText.desc)}</p></header>`,
          `<div class="tiles-grid">${tiles}</div>`,
          '</section>',
        ].join('');
      })
      .join('');

    const refCards = refIndex.parts
      .map((part) => {
        const isStdlib = part.num === 8;
        const inner = isStdlib
          ? part.groups
              .map((group) => {
                const gLabel = escapeHtml(refGroupTitle(group.groupKey, group.titleJa));
                const chips = group.slugs
                  .map((slug) => {
                    const p = refPageBySlug.get(slug);
                    return p ? `<a class="ref-chip" href="#ref/${escapeHtml(slug)}">${escapeHtml(p.navTitle)}</a>` : '';
                  })
                  .join('');
                return `<div class="ref-subcat"><span class="ref-subcat-label">${gLabel}</span><div class="ref-chip-list">${chips}</div></div>`;
              })
              .join('')
          : `<div class="ref-chip-list">${part.groups
              .flatMap((g) => g.slugs)
              .map((slug) => {
                const p = refPageBySlug.get(slug);
                return p ? `<a class="ref-chip" href="#ref/${escapeHtml(slug)}">${escapeHtml(p.navTitle)}</a>` : '';
              })
              .join('')}</div>`;
        return `<section class="ref-part-card${isStdlib ? ' is-wide' : ''}" style="--h:${part.hue}"><h3>${escapeHtml(refPartTitle(part.num))}</h3>${inner}</section>`;
      })
      .join('');

    return [
      '<div class="home-top">',
      `<h1><img class="home-top-mark" src="./favicon.svg" alt="" aria-hidden="true">${escapeHtml(h.title)}</h1>`,
      '<div class="home-top-links">',
      `<span>${escapeHtml(formatVars(h.topNote))}</span>`,
      `<a href="${escapeHtml(spec.langPagesUrl)}" target="_blank" rel="noopener">${escapeHtml(h.topLangLink)}</a>`,
      `<a href="${escapeHtml(spec.docsRepoUrl)}" target="_blank" rel="noopener">${escapeHtml(h.topRepoLink)}</a>`,
      '</div>',
      '</div>',
      '<section class="home-intro">',
      `<strong class="home-headline">${escapeHtml(formatVars(h.headline))}</strong>`,
      `<p>${escapeHtml(formatVars(h.intro))}</p>`,
      `<div class="pill-strip">${pills}</div>`,
      '</section>',
      `<div class="verified-note"><strong>${escapeHtml(h.verifiedTitle)}</strong> ${escapeHtml(formatVars(h.verifiedBody))}</div>`,
      `<div class="go-grid">${tracks}</div>`,
      guideParts,
      '<section class="ref-home-block">',
      '<div class="ref-home-head">',
      `<div><h2>${escapeHtml(formatVars(h.refSectionTitle))}</h2><p>${escapeHtml(formatVars(h.refSectionDesc))}</p></div>`,
      `<a class="ref-chip" href="#ref/index">${escapeHtml(refPartTitle(0))} →</a>`,
      '</div>',
      `<div class="ref-parts-grid">${refCards}</div>`,
      '</section>',
    ].join('');
  }

  function renderPagerHtml(prevItem, nextItem) {
    const left = prevItem
      ? `<a class="pager-link" href="${escapeHtml(prevItem.href)}"><span class="pager-dir">← ${escapeHtml(ui('prevPage'))}</span><span class="pager-title">${escapeHtml(prevItem.title)}</span></a>`
      : `<a class="pager-link" href="#home"><span class="pager-dir">← ${escapeHtml(ui('toc'))}</span><span class="pager-title">${escapeHtml(dict().home.title)}</span></a>`;
    const right = nextItem
      ? `<a class="pager-link is-next" href="${escapeHtml(nextItem.href)}"><span class="pager-dir">${escapeHtml(ui('nextPage'))} →</span><span class="pager-title">${escapeHtml(nextItem.title)}</span></a>`
      : `<a class="pager-link is-next" href="#ref/index"><span class="pager-dir">${escapeHtml(refPartTitle(0))} →</span><span class="pager-title">${escapeHtml(ui('refTab'))}</span></a>`;
    return `<nav class="pager" aria-label="Pagination">${left}${right}</nav>`;
  }

  function renderGuideChapterHtml(chapterId) {
    const d = dict();
    const meta = shared.chaptersMeta[chapterId];
    const chapter = d.chapters[chapterId];
    if (!meta || !chapter) return renderHomeHtml();
    const part = partById.get(meta.part) || { num: '1', hue: 218 };
    const partText = d.parts[meta.part] || { title: '' };

    const sectionsHtml = chapter.sections
      .map((sec) => {
        const blocksHtml = sec.blocks.map(renderGuideBlock).join('\n');
        return `<section><h2 id="${escapeHtml(sec.id)}"><a class="perma" href="#${escapeHtml(chapterId)}/${escapeHtml(sec.id)}" aria-label="Section link">#</a>${escapeHtml(sec.title)}</h2>${blocksHtml}</section>`;
      })
      .join('\n');

    const refLinks = (meta.refSlugs || [])
      .map((slug) => {
        const page = refPageBySlug.get(slug);
        if (!page) return '';
        const label = slug === 'index' ? refPartTitle(0) : page.navTitle;
        return `<a class="ref-chip" href="#ref/${escapeHtml(slug)}">${escapeHtml(label)} →</a>`;
      })
      .filter(Boolean)
      .join('');

    const deepBox = refLinks
      ? `<div class="deep-ref-box"><div class="deep-ref-title">${escapeHtml(ui('deepRefTitle'))}</div><div class="deep-ref-links">${refLinks}</div></div>`
      : '';

    const idx = guideOrder.indexOf(chapterId);
    const prevId = idx > 0 ? guideOrder[idx - 1] : null;
    const nextId = idx >= 0 && idx + 1 < guideOrder.length ? guideOrder[idx + 1] : null;
    const prevItem = prevId ? { href: `#${prevId}`, title: d.chapters[prevId].title } : null;
    const nextItem = nextId ? { href: `#${nextId}`, title: d.chapters[nextId].title } : null;

    return [
      `<article class="doc-article" style="--h:${part.hue}">`,
      '<div class="doc-eyebrow">',
      `<span class="doc-part-pill" style="--h:${part.hue}">${escapeHtml(part.num)} · ${escapeHtml(partText.title)}</span>`,
      `<a class="doc-source-link" href="#home">${escapeHtml(ui('toc'))}</a>`,
      '</div>',
      `<h1>${escapeHtml(chapter.title)}</h1>`,
      `<p class="chapter-lead">${escapeHtml(chapter.lead)}</p>`,
      sectionsHtml,
      deepBox,
      renderPagerHtml(prevItem, nextItem),
      '</article>',
    ].join('\n');
  }

  function renderRefArticleHtml(slug, payload) {
    const meta = refPageBySlug.get(slug);
    if (!meta || !payload) return '';
    const partHue = meta.part > 0 ? (refPartByNum.get(meta.part)?.hue ?? 218) : 218;
    const partLabel = refPartTitle(meta.part);
    const mdSourceUrl = `${spec.docsRepoUrl}/blob/main/docs/${slug}.md`;

    let noticeHtml = '';
    if (currentLang !== 'ja' && ui('refLangNotice')) {
      const pairedId = pairedGuideByRefSlug.get(slug) || pairedGuideByPart[meta.part] || 'quickstart';
      const pairedChapter = dict().chapters[pairedId];
      const pairedLink = pairedChapter
        ? `<a href="#${escapeHtml(pairedId)}">${escapeHtml(ui('refPairedGuide'))}: ${escapeHtml(pairedChapter.title)} →</a>`
        : '';
      noticeHtml = `<div class="lang-notice"><span>${escapeHtml(ui('refLangNotice'))}</span>${pairedLink}</div>`;
    }

    const idx = refOrder.indexOf(slug);
    const prevSlug = idx > 0 ? refOrder[idx - 1] : null;
    const nextSlug = idx >= 0 && idx + 1 < refOrder.length ? refOrder[idx + 1] : null;
    const prevPage = prevSlug ? refPageBySlug.get(prevSlug) : null;
    const nextPage = nextSlug ? refPageBySlug.get(nextSlug) : null;

    return [
      `<article class="doc-article" style="--h:${partHue}">`,
      '<div class="doc-eyebrow">',
      `<span class="doc-part-pill" style="--h:${partHue}">${escapeHtml(partLabel)}</span>`,
      `<a class="doc-source-link" href="${escapeHtml(mdSourceUrl)}" target="_blank" rel="noopener">${escapeHtml(ui('viewSourceMd'))} ↗</a>`,
      '</div>',
      noticeHtml,
      payload.html,
      renderPagerHtml(
        prevPage ? { href: `#ref/${prevSlug}`, title: prevPage.navTitle } : null,
        nextPage ? { href: `#ref/${nextSlug}`, title: nextPage.navTitle } : null,
      ),
      '</article>',
    ].join('\n');
  }

  function renderSidebarNav() {
    const navEl = document.getElementById('nav-tree');
    const guideTab = document.getElementById('mode-tab-guide');
    const refTab = document.getElementById('mode-tab-ref');
    if (guideTab) {
      guideTab.textContent = ui('guideTab');
      guideTab.setAttribute('aria-selected', navMode === 'guide' ? 'true' : 'false');
    }
    if (refTab) {
      refTab.textContent = ui('refTab');
      refTab.setAttribute('aria-selected', navMode === 'ref' ? 'true' : 'false');
    }
    if (!navEl) return;

    const d = dict();
    const out = [];
    const homeActive = currentRoute.kind === 'home' ? ' is-active' : '';
    out.push(`<a class="nav-item${homeActive}" href="#home">${escapeHtml(ui('toc'))}</a>`);

    if (navMode === 'guide') {
      for (const part of shared.parts) {
        const pText = d.parts[part.id] || { title: part.id };
        out.push(`<div class="nav-part-head" style="--h:${part.hue}"><i class="nav-part-badge">${escapeHtml(part.num)}</i><span>${escapeHtml(pText.title)}</span></div>`);
        for (const cid of part.chapters) {
          const meta = shared.chaptersMeta[cid];
          const ch = d.chapters[cid];
          if (!meta || !ch) continue;
          const isCurrent = currentRoute.kind === 'guide' && currentRoute.id === cid;
          const itemCls = isCurrent
            ? (currentRoute.section ? ' is-parent-active' : ' is-active')
            : '';
          const rec = meta.rec ? `<em class="rec-badge">${escapeHtml(ui('recommended'))}</em>` : '';
          out.push(`<a class="nav-item${itemCls}" href="#${escapeHtml(cid)}" data-nav-active="${isCurrent && !currentRoute.section ? '1' : ''}">${escapeHtml(ch.title)}${rec}</a>`);
          if (isCurrent) {
            for (const sec of ch.sections) {
              const subActive = currentRoute.section === sec.id ? ' is-active' : '';
              out.push(`<a class="nav-sub${subActive}" href="#${escapeHtml(cid)}/${escapeHtml(sec.id)}" data-nav-active="${subActive ? '1' : ''}">${escapeHtml(sec.title)}</a>`);
            }
          }
        }
      }
    } else {
      const isIdx = currentRoute.kind === 'ref' && currentRoute.id === 'index';
      out.push(`<a class="nav-item${isIdx ? ' is-active' : ''}" href="#ref/index" data-nav-active="${isIdx ? '1' : ''}">${escapeHtml(refPartTitle(0))}</a>`);
      for (const part of refIndex.parts) {
        out.push(`<div class="nav-part-head" style="--h:${part.hue}"><i class="nav-part-badge">${part.num}</i><span>${escapeHtml(refPartTitle(part.num).replace(/^[^·]+·\s*/, ''))}</span></div>`);
        for (const group of part.groups) {
          if (group.titleJa) {
            out.push(`<div class="nav-group-label">${escapeHtml(refGroupTitle(group.groupKey, group.titleJa))}</div>`);
          }
          for (const slug of group.slugs) {
            const page = refPageBySlug.get(slug);
            if (!page) continue;
            const isCurrent = currentRoute.kind === 'ref' && currentRoute.id === slug;
            const itemCls = isCurrent
              ? (currentRoute.section ? ' is-parent-active' : ' is-active')
              : '';
            out.push(`<a class="nav-item${itemCls}" href="#ref/${escapeHtml(slug)}" data-nav-active="${isCurrent && !currentRoute.section ? '1' : ''}">${escapeHtml(page.navTitle)}</a>`);
            if (isCurrent && Array.isArray(page.headings)) {
              for (const h of page.headings) {
                if (h.level !== 2) continue;
                const subActive = currentRoute.section === h.id ? ' is-active' : '';
                out.push(`<a class="nav-sub${subActive}" href="#ref/${escapeHtml(slug)}/${escapeHtml(h.id)}" data-nav-active="${subActive ? '1' : ''}">${escapeHtml(h.text)}</a>`);
              }
            }
          }
        }
      }
    }

    navEl.innerHTML = out.join('');
    const activeEl = navEl.querySelector('[data-nav-active="1"]');
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  function populateMobileSelect() {
    const sel = document.getElementById('mobile-nav-select');
    if (!sel) return;
    const d = dict();
    const groups = [`<option value="home">${escapeHtml(ui('toc'))}</option>`];

    for (const part of shared.parts) {
      const pText = d.parts[part.id] || { title: part.id };
      const opts = part.chapters
        .map((cid) => `<option value="${escapeHtml(cid)}">${escapeHtml(d.chapters[cid]?.title || cid)}</option>`)
        .join('');
      groups.push(`<optgroup label="${escapeHtml(`${part.num}. ${pText.title}`)}">${opts}</optgroup>`);
    }

    groups.push(`<optgroup label="${escapeHtml(refPartTitle(0))}"><option value="ref/index">${escapeHtml(refPartTitle(0))}</option></optgroup>`);
    for (const part of refIndex.parts) {
      const opts = part.groups
        .flatMap((g) => g.slugs)
        .map((slug) => {
          const page = refPageBySlug.get(slug);
          return page ? `<option value="ref/${escapeHtml(slug)}">${escapeHtml(page.navTitle)}</option>` : '';
        })
        .join('');
      groups.push(`<optgroup label="${escapeHtml(refPartTitle(part.num))}">${opts}</optgroup>`);
    }

    sel.innerHTML = groups.join('');
    syncMobileSelectValue();
  }

  function syncMobileSelectValue() {
    const sel = document.getElementById('mobile-nav-select');
    if (!sel) return;
    const val = currentRoute.kind === 'home'
      ? 'home'
      : currentRoute.kind === 'ref'
        ? `ref/${currentRoute.id}`
        : currentRoute.id;
    if (sel.value !== val) sel.value = val;
  }

  function syncCopyButtonsInDom(container) {
    for (const btn of container.querySelectorAll('[data-copy-code]')) {
      btn.textContent = ui('copy');
    }
  }

  function scrollToAnchor(anchorId) {
    if (!anchorId) {
      globalThis.scrollTo(0, 0);
      return;
    }
    const target = document.getElementById(anchorId);
    if (target) {
      target.scrollIntoView({ block: 'start' });
    } else {
      globalThis.scrollTo(0, 0);
    }
  }

  async function renderRoute(route, preserveScroll) {
    currentRoute = route;
    if (route.kind === 'ref') navMode = 'ref';
    else if (route.kind === 'guide') navMode = 'guide';

    const wrap = document.getElementById('page-wrap');
    if (!wrap) return;
    const seq = ++renderSeq;

    renderSidebarNav();
    syncMobileSelectValue();

    if (route.kind === 'home') {
      wrap.classList.remove('is-doc');
      wrap.innerHTML = renderHomeHtml();
      document.title = ui('metaTitle');
      if (!preserveScroll) globalThis.scrollTo(0, 0);
      return;
    }

    wrap.classList.add('is-doc');

    if (route.kind === 'guide') {
      const ch = dict().chapters[route.id];
      wrap.innerHTML = renderGuideChapterHtml(route.id);
      if (ch) document.title = `${ch.title} — Tsuzuri Docs`;
      if (!preserveScroll) scrollToAnchor(route.section);
      return;
    }

    const meta = refPageBySlug.get(route.id);
    if (!meta) {
      wrap.classList.remove('is-doc');
      wrap.innerHTML = renderHomeHtml();
      return;
    }

    try {
      const store = await loadRefChunk(meta.chunk);
      if (seq !== renderSeq) return;
      const payload = store[route.id];
      wrap.innerHTML = renderRefArticleHtml(route.id, payload);
      syncCopyButtonsInDom(wrap);
      document.title = `${meta.title} — Tsuzuri Docs`;
      if (!preserveScroll) scrollToAnchor(route.section);
    } catch (err) {
      if (seq !== renderSeq) return;
      wrap.innerHTML = `<article class="doc-article"><h1>${escapeHtml(meta.navTitle)}</h1><p>${escapeHtml(err.message)}</p><p><a href="${escapeHtml(spec.docsRepoUrl)}/blob/main/docs/${escapeHtml(route.id)}.md" target="_blank" rel="noopener">${escapeHtml(ui('viewSourceMd'))}</a></p></article>`;
    }
  }

  // Instant Search across 18 Guide chapters (active language) + 152 Reference pages
  function buildGuideSearchDocs() {
    if (cachedSearchLang === currentLang && cachedGuideDocs.length > 0) {
      return cachedGuideDocs;
    }
    const d = dict();
    const docs = [];
    for (const cid of guideOrder) {
      const ch = d.chapters[cid];
      if (!ch) continue;
      docs.push({
        kind: 'guide',
        href: `#${cid}`,
        title: ch.title,
        text: `${ch.summary} ${ch.lead}`,
      });
      for (const sec of ch.sections) {
        const bodyText = sec.blocks
          .map((blk) => {
            if (blk.type === 'p') return stripTags(blk.html);
            if (blk.type === 'ul' || blk.type === 'ol') return (blk.items || []).map(stripTags).join(' ');
            if (blk.type === 'table') return blk.rows.flat().map(stripTags).join(' ');
            if (blk.type === 'cards') return (blk.items || []).map((i) => `${i.tag} ${i.title} ${i.body}`).join(' ');
            if (blk.type === 'callout') return `${blk.title} ${stripTags(blk.html)}`;
            if (blk.type === 'code' && shared.codeBlocks[blk.id]) return shared.codeBlocks[blk.id].code;
            return '';
          })
          .join(' ');
        docs.push({
          kind: 'guide',
          href: `#${cid}/${sec.id}`,
          title: `${ch.title} — ${sec.title}`,
          text: bodyText,
        });
      }
    }
    cachedSearchLang = currentLang;
    cachedGuideDocs = docs;
    return docs;
  }

  function highlightMatchSnippet(text, word) {
    const clean = String(text || '');
    const lower = clean.toLowerCase();
    const idx = lower.indexOf(word);
    const start = idx > 28 ? idx - 24 : 0;
    const slice = clean.slice(start, start + 108);
    const prefix = start > 0 ? '…' : '';
    const suffix = start + 108 < clean.length ? '…' : '';
    if (idx < 0) return escapeHtml(prefix + slice + suffix);
    const relIdx = idx - start;
    const before = escapeHtml(prefix + slice.slice(0, relIdx));
    const mid = escapeHtml(slice.slice(relIdx, relIdx + word.length));
    const after = escapeHtml(slice.slice(relIdx + word.length) + suffix);
    return `${before}<mark>${mid}</mark>${after}`;
  }

  function runSearch() {
    const input = document.getElementById('search-input');
    const hitsEl = document.getElementById('search-hits');
    const sidebar = document.getElementById('sidebar');
    if (!input || !hitsEl || !sidebar) return;

    const query = input.value.trim().toLowerCase();
    const words = query.split(/\s+/).filter(Boolean);
    sidebar.classList.toggle('is-searching', words.length > 0);
    if (words.length === 0) {
      hitsEl.hidden = true;
      hitsEl.innerHTML = '';
      return;
    }

    const candidates = [];
    for (const item of buildGuideSearchDocs()) {
      const hayTitle = item.title.toLowerCase();
      const hayBody = item.text.toLowerCase();
      const hay = `${hayTitle} ${hayBody}`;
      if (!words.every((w) => hay.includes(w))) continue;
      let score = 20;
      if (words.every((w) => hayTitle.includes(w))) score += 40;
      if (hayTitle.startsWith(words[0])) score += 25;
      candidates.push({
        score,
        kind: 'guide',
        href: item.href,
        title: item.title,
        snippetSource: item.text,
      });
    }

    for (const page of refIndex.pages) {
      const headingsJoined = (page.headings || []).map((h) => h.text).join(' · ');
      const hayTitle = `${page.navTitle} ${page.title}`.toLowerCase();
      const haySymbols = (page.symbols || '').toLowerCase();
      const hayBody = `${page.summary} ${headingsJoined} ${haySymbols}`.toLowerCase();
      const hay = `${hayTitle} ${hayBody}`;
      if (!words.every((w) => hay.includes(w))) continue;
      let score = 10;
      if (page.navTitle.toLowerCase() === words[0]) score += 70;
      else if (words.every((w) => hayTitle.includes(w))) score += 38;
      if (words.some((w) => haySymbols.includes(w))) score += 18;

      // Link directly to a matching H2/H3 anchor if a heading matches specifically
      let targetHref = `#ref/${page.slug}`;
      let displayTitle = page.navTitle;
      if (!words.every((w) => hayTitle.includes(w))) {
        const matchedHeading = (page.headings || []).find((h) => words.some((w) => h.text.toLowerCase().includes(w)));
        if (matchedHeading) {
          targetHref = `#ref/${page.slug}/${matchedHeading.id}`;
          displayTitle = `${page.navTitle} — ${matchedHeading.text}`;
        }
      }

      candidates.push({
        score,
        kind: 'ref',
        href: targetHref,
        title: displayTitle,
        snippetSource: `${page.summary} ${headingsJoined}`,
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    hitsEl.hidden = false;

    if (candidates.length === 0) {
      hitsEl.innerHTML = `<p class="search-hits-status">${escapeHtml(ui('searchEmpty'))}</p>`;
      return;
    }

    const status = ui('searchStatus').replace('{{count}}', String(candidates.length));
    const rows = candidates.slice(0, 36).map((hit) => {
      const badgeCls = hit.kind === 'ref' ? 'hit-kind is-ref' : 'hit-kind';
      const badgeText = hit.kind === 'ref' ? ui('refBadge') : ui('guideBadge');
      const matchedWord = words.find((w) => hit.snippetSource.toLowerCase().includes(w)) || words[0];
      return [
        `<a class="search-hit-link" href="${escapeHtml(hit.href)}">`,
        `<span class="search-hit-head"><span class="${badgeCls}">${escapeHtml(badgeText)}</span><span>${highlightMatchSnippet(hit.title, words[0])}</span></span>`,
        `<span class="search-hit-snippet">${highlightMatchSnippet(hit.snippetSource, matchedWord)}</span>`,
        '</a>',
      ].join('');
    });

    hitsEl.innerHTML = `<p class="search-hits-status">${escapeHtml(status)}</p>${rows.join('')}`;
  }

  function applyStaticUiStrings() {
    document.documentElement.setAttribute('lang', currentLang);
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta) descMeta.setAttribute('content', ui('metaDesc'));
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', ui('metaTitle'));
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', ui('metaDesc'));

    const setText = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.textContent = ui(key);
    };
    const setAria = (id, key) => {
      const el = document.getElementById(id);
      if (el) el.setAttribute('aria-label', ui(key));
    };

    setText('skip-link', 'skipLink');
    setAria('lang-select', 'langSelectAria');
    setAria('theme-toggle', 'themeToggleAria');
    setAria('mobile-nav-select', 'mobileNavAria');
    setAria('mobile-search-btn', 'mobileSearchAria');

    const searchInput = document.getElementById('search-input');
    if (searchInput) {
      searchInput.setAttribute('placeholder', ui('searchPlaceholder'));
      searchInput.setAttribute('aria-label', ui('searchPlaceholder'));
    }

    setText('kb-btn-label', 'shortcutsBtn');
    setText('keys-dialog-title', 'keysTitle');
    setText('key-desc-next', 'keyNext');
    setText('key-desc-prev', 'keyPrev');
    setText('key-desc-hnext', 'keyHNext');
    setText('key-desc-hprev', 'keyHPrev');
    setText('key-desc-home', 'keyHome');
    setText('key-desc-search', 'keySearch');
    setText('key-desc-help', 'keyHelp');
    setText('key-ime-note', 'keyImeNote');
    setText('keys-close-btn', 'keysClose');
    setText('foot-lang-site', 'footLangSite');
    setText('foot-releases', 'footReleases');
    setText('foot-vscode', 'footVscode');

    const verEl = document.getElementById('sidebar-version');
    if (verEl) verEl.textContent = spec.tag;

    const langSelect = document.getElementById('lang-select');
    if (langSelect && langSelect.value !== currentLang) langSelect.value = currentLang;
  }

  function setLanguage(nextLang, persist) {
    currentLang = SUPPORTED_LANGS.includes(nextLang) ? nextLang : DEFAULT_LANG;
    applyStaticUiStrings();
    populateMobileSelect();
    if (persist) {
      writeStorage(STORAGE_LANG_KEY, currentLang);
      try {
        const url = new URL(globalThis.location.href);
        if (currentLang === DEFAULT_LANG) url.searchParams.delete('lang');
        else url.searchParams.set('lang', currentLang);
        globalThis.history.replaceState(null, '', url);
      } catch {
        // Ignore history.replaceState failures on restricted local origins.
      }
    }
    runSearch();
    renderRoute(currentRoute, true);
  }

  // Keyboard shortcuts inspired by blood-notes (n, p, j, k, t, /, ?)
  function stepPage(delta) {
    if (currentRoute.kind === 'ref') {
      const idx = refOrder.indexOf(currentRoute.id);
      const nextSlug = refOrder[idx + delta];
      if (nextSlug) globalThis.location.hash = `ref/${nextSlug}`;
      else if (delta < 0) globalThis.location.hash = 'home';
      return;
    }
    if (currentRoute.kind === 'home') {
      if (delta > 0 && guideOrder[0]) globalThis.location.hash = guideOrder[0];
      return;
    }
    const idx = guideOrder.indexOf(currentRoute.id);
    const nextId = guideOrder[idx + delta];
    if (nextId) globalThis.location.hash = nextId;
    else if (delta < 0) globalThis.location.hash = 'home';
    else if (delta > 0) globalThis.location.hash = 'ref/index';
  }

  function stepHeading(delta) {
    const wrap = document.getElementById('page-wrap');
    if (!wrap) return;
    const headings = Array.from(wrap.querySelectorAll('h2[id], h3[id]')).filter((el) => el.getClientRects().length > 0);
    if (headings.length === 0) return;

    let targetIdx = -1;
    if (delta > 0) {
      targetIdx = headings.findIndex((el) => el.getBoundingClientRect().top > 16);
    } else {
      const above = headings.filter((el) => el.getBoundingClientRect().top < -12);
      targetIdx = above.length - 1;
    }

    if (targetIdx >= 0 && headings[targetIdx]) {
      headings[targetIdx].scrollIntoView({ block: 'start' });
    } else if (delta < 0) {
      globalThis.scrollTo(0, 0);
    }
  }

  function toggleKeysDialog() {
    const dlg = document.getElementById('keys-dialog');
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (dlg.open) dlg.close();
    else dlg.showModal();
  }

  function setMobileSearchOpen(open) {
    const sidebar = document.getElementById('sidebar');
    const btn = document.getElementById('mobile-search-btn');
    const input = document.getElementById('search-input');
    if (!sidebar || !btn || !input) return;
    sidebar.classList.toggle('is-mobile-find', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      input.focus();
      input.select();
    } else {
      input.value = '';
      runSearch();
    }
  }

  function initEvents() {
    const dlg = document.getElementById('keys-dialog');
    const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');
    if (dlg) dlg.classList.toggle('is-mac', isMac);

    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme');
        const next = cur === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        writeStorage(STORAGE_THEME_KEY, next);
      });
    }

    const langSelect = document.getElementById('lang-select');
    if (langSelect) {
      langSelect.addEventListener('change', (event) => {
        setLanguage(event.target.value, true);
      });
    }

    for (const tab of document.querySelectorAll('[data-nav-mode]')) {
      tab.addEventListener('click', () => {
        navMode = tab.getAttribute('data-nav-mode') === 'ref' ? 'ref' : 'guide';
        renderSidebarNav();
      });
    }

    const mobileSelect = document.getElementById('mobile-nav-select');
    if (mobileSelect) {
      mobileSelect.addEventListener('change', () => {
        globalThis.location.hash = mobileSelect.value;
      });
    }

    const mobileSearchBtn = document.getElementById('mobile-search-btn');
    if (mobileSearchBtn) {
      mobileSearchBtn.addEventListener('click', () => {
        const open = mobileSearchBtn.getAttribute('aria-expanded') !== 'true';
        setMobileSearchOpen(open);
      });
    }

    const searchInput = document.getElementById('search-input');
    const hitsEl = document.getElementById('search-hits');
    if (searchInput) {
      searchInput.addEventListener('input', runSearch);
      searchInput.addEventListener('keydown', (event) => {
        if (event.isComposing) return;
        if (event.key === 'Enter' && hitsEl) {
          const first = hitsEl.querySelector('a.search-hit-link');
          if (first) first.click();
        } else if (event.key === 'Escape') {
          searchInput.value = '';
          runSearch();
          searchInput.blur();
          if (mobileSearchBtn && mobileSearchBtn.offsetParent) {
            setMobileSearchOpen(false);
          }
        }
      });
    }

    if (hitsEl) {
      hitsEl.addEventListener('click', (event) => {
        if (event.target.closest('a.search-hit-link')) {
          if (searchInput) searchInput.value = '';
          runSearch();
          if (mobileSearchBtn && mobileSearchBtn.offsetParent) {
            setMobileSearchOpen(false);
          }
        }
      });
    }

    const kbBtn = document.getElementById('kb-btn');
    if (kbBtn) kbBtn.addEventListener('click', toggleKeysDialog);

    // Delegated copy button handler for both Guide and 152 Reference pages
    document.addEventListener('click', async (event) => {
      const btn = event.target.closest('[data-copy-code]');
      if (!btn) return;
      const card = btn.closest('.code-card');
      const codeEl = card ? card.querySelector('pre code') : null;
      if (!codeEl || !globalThis.navigator?.clipboard) return;
      try {
        await globalThis.navigator.clipboard.writeText(codeEl.textContent || '');
        btn.textContent = ui('copied');
        globalThis.setTimeout(() => {
          btn.textContent = ui('copy');
        }, 1500);
      } catch {
        // Ignore clipboard denials on insecure local contexts.
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || event.altKey) return;
      const inField = event.target.closest && event.target.closest('input:not([type="checkbox"]), textarea, select, [contenteditable="true"]');
      if (inField) return;
      if (event.ctrlKey && !(isMac && (event.key === 'n' || event.key === 'p'))) return;
      if (dlg && dlg.open && event.key !== '?') return;

      if (event.key === 'n') {
        event.preventDefault();
        stepPage(1);
      } else if (event.key === 'p') {
        event.preventDefault();
        stepPage(-1);
      } else if (event.key === 'j') {
        event.preventDefault();
        stepHeading(1);
      } else if (event.key === 'k') {
        event.preventDefault();
        stepHeading(-1);
      } else if (event.key === 't') {
        event.preventDefault();
        globalThis.location.hash = 'home';
      } else if (event.key === '/') {
        event.preventDefault();
        if (mobileSearchBtn && mobileSearchBtn.offsetParent) {
          setMobileSearchOpen(true);
        } else if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      } else if (event.key === '?') {
        event.preventDefault();
        toggleKeysDialog();
      }
    });

    globalThis.addEventListener('hashchange', () => {
      renderRoute(parseHash(globalThis.location.hash), false);
    });
  }

  function init() {
    document.documentElement.setAttribute('data-theme', detectInitialTheme());
    currentLang = detectInitialLang();
    applyStaticUiStrings();
    populateMobileSelect();
    initEvents();
    renderRoute(parseHash(globalThis.location.hash), false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
