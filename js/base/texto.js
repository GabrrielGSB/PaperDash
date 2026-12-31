/* Texto para a tela: escape de HTML, fórmulas (KaTeX), Markdown, links do glossário e diagramas (Mermaid). */

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderLatexExpr(latex, displayMode = false) {
  if (!latex) return "";
  if (window.katex && typeof window.katex.renderToString === "function") {
    try {
      return window.katex.renderToString(latex, {
        displayMode,
        throwOnError: false,
        strict: false
      });
    } catch (e) { }
  }
  const cls = displayMode ? "latex-fallback latex-fallback-block" : "latex-fallback";
  return `<span class="${cls}">${escapeHtml(latex)}</span>`;
}

function renderRichText(text, enableGlossaryLinks = true) {
  if (!text) return "";
  const mathTokens = [];
  let processed = String(text).replace(/\$\$([\s\S]+?)\$\$/g, (_, expr) => {
    const idx = mathTokens.length;
    mathTokens.push({ expr: expr.trim(), display: true });
    return `@@MATH_${idx}@@`;
  });
  processed = processed.replace(/\$([^$\n]+?)\$/g, (_, expr) => {
    const idx = mathTokens.length;
    mathTokens.push({ expr: expr.trim(), display: false });
    return `@@MATH_${idx}@@`;
  });

  processed = escapeHtml(processed);

  if (enableGlossaryLinks && APP.currentPaper && Array.isArray(APP.currentPaper.glossary)) {
    const candidates = APP.currentPaper.glossary
      .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2)
      .sort((a, b) => b.term.length - a.term.length);

    const termTokens = [];
    candidates.forEach(item => {
      const escapedTerm = item.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`(?<![\\wÀ-ÿ])(${escapedTerm})(?![\\wÀ-ÿ])`, "g");
      processed = processed.replace(regex, (match) => {
        const tIdx = termTokens.length;
        termTokens.push(`<span class="glossary-term-inline" onclick="showGlossaryPopover(event, '${escapeHtml(item.id)}')">${match}</span>`);
        return `@@TERM_${tIdx}@@`;
      });
    });
    termTokens.forEach((html, i) => {
      processed = processed.replace(`@@TERM_${i}@@`, html);
    });
  }

  mathTokens.forEach((tok, i) => {
    processed = processed.replace(`@@MATH_${i}@@`, renderLatexExpr(tok.expr, tok.display));
  });

  return processed.replace(/\n/g, "<br>");
}

let _boardMarkedInstance = null;
let _currentMdSlugCounts = null;

function slugifyMarkdownHeading(rawText) {
  const plain = String(rawText || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return plain
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

function getBoardMarkedInstance() {
  if (_boardMarkedInstance) return _boardMarkedInstance;
  if (!window.marked || typeof window.marked.Marked !== "function") return null;

  const renderer = new window.marked.Renderer();
  renderer.html = (html) => {
    const raw = String(html || "");
    if (/^\s*<div\s+class="dd-img-(?:wrap|row)\b/i.test(raw)) {
      return raw;
    }
    return escapeHtml(raw);
  };
  renderer.heading = (text, level, raw) => {
    // As marcas de estilo da Lousa (board-text-styles.js) não fazem parte do título
    const base = slugifyMarkdownHeading(String(text || raw).replace(/[\uE000-\uF8FF]/g, "")) || `secao-${level}`;
    let slug = base;
    if (_currentMdSlugCounts) {
      const count = _currentMdSlugCounts.get(base) || 0;
      if (count > 0) slug = `${base}-${count}`;
      _currentMdSlugCounts.set(base, count + 1);
    }
    return `<h${level} data-md-slug="${escapeHtml(slug)}">${text}</h${level}>\n`;
  };
  renderer.link = (href, title, text) => {
    const rawHref = String(href || "").trim();
    if (!/^(https?:|mailto:|#|\/)/i.test(rawHref)) {
      return text || escapeHtml(rawHref);
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    if (rawHref.startsWith("#")) {
      return `<a href="${escapeHtml(rawHref)}"${titleAttr}>${text}</a>`;
    }
    return `<a href="${escapeHtml(rawHref)}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
  };
  renderer.image = (href, title, text) => {
    const rawHref = String(href || "").trim();
    if (!/^(https?:|\/|pd-asset:\/\/)/i.test(rawHref)) {
      return escapeHtml(text || rawHref);
    }
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<img src="${escapeHtml(rawHref)}" alt="${escapeHtml(text || "")}"${titleAttr} loading="lazy" />`;
  };

  _boardMarkedInstance = new window.marked.Marked({
    gfm: true,
    breaks: false,
    renderer
  });
  return _boardMarkedInstance;
}

const _mdRenderCache = new Map();
const MD_RENDER_CACHE_MAX = 120;

function renderMarkdownRichText(text) {
  if (!text) return "";
  const str = String(text);
  const parser = getBoardMarkedInstance();
  if (!parser || !window.DOMPurify || typeof window.DOMPurify.sanitize !== "function") {
    return renderRichText(str, false);
  }

  if (_mdRenderCache.has(str)) {
    const cached = _mdRenderCache.get(str);
    _mdRenderCache.delete(str);
    _mdRenderCache.set(str, cached);
    return cached;
  }

  const mathTokens = [];
  const salt = Math.random().toString(36).slice(2, 8);
  const normalized = str.replace(/\r\n?/g, "\n");
  const protectedInput = normalized.replace(
    /(```[\s\S]*?```|`[^`\n]+`)|\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g,
    (full, codeSpan, displayExpr, inlineExpr) => {
      if (codeSpan !== undefined) return codeSpan;
      const expr = (displayExpr !== undefined ? displayExpr : inlineExpr || "").trim();
      if (!expr) return full;
      const idx = mathTokens.length;
      mathTokens.push({ expr, display: displayExpr !== undefined });
      return `PDMATH${salt}Q${idx}END`;
    }
  );

  let html = "";
  _currentMdSlugCounts = new Map();
  try {
    html = parser.parse(protectedInput);
  } finally {
    _currentMdSlugCounts = null;
  }

  html = window.DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ["target", "rel", "data-md-slug", "style"],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|ftp|tel|pd-asset|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    FORBID_TAGS: ["form", "button", "textarea", "select"]
  });

  html = html.replace(/<img([^>]*?)\ssrc="pd-asset:\/\/([a-zA-Z0-9_-]+)"([^>]*)>/gi, (_, before, assetId, after) => {
    const cached = ImageStore.cache.get(assetId);
    const srcAttr = cached ? ` src="${cached}"` : "";
    return `<img${before} data-pd-asset="${assetId}"${srcAttr}${after}>`;
  });

  for (let i = 0; i < mathTokens.length; i++) {
    const tok = mathTokens[i];
    const rendered = renderLatexExpr(tok.expr, tok.display);
    html = html.replace(`PDMATH${salt}Q${i}END`, () => rendered);
  }

  if (_mdRenderCache.size >= MD_RENDER_CACHE_MAX) {
    const oldestKey = _mdRenderCache.keys().next().value;
    _mdRenderCache.delete(oldestKey);
  }
  _mdRenderCache.set(str, html);

  return html;
}

async function hydrateMarkdownAssets(rootEl) {
  const host = rootEl || document;
  const imgs = Array.from(host.querySelectorAll("img[data-pd-asset]"));
  if (!imgs.length) return;
  for (const img of imgs) {
    const assetId = img.dataset.pdAsset;
    if (!assetId) continue;
    let url = ImageStore.cache.get(assetId);
    if (!url && DB.available) {
      try {
        const rec = await DB.getBoardAsset(assetId);
        if (rec?.data_url) {
          url = rec.data_url;
          ImageStore.cache.set(assetId, url);
        }
      } catch (e) { }
    }
    if (url && img.getAttribute("src") !== url) {
      img.setAttribute("src", url);
    }
  }
}

function linkifyHtmlGlossaryTerms(html) {
  if (!html || !APP.currentPaper || !Array.isArray(APP.currentPaper.glossary)) return html;
  const candidates = APP.currentPaper.glossary
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2)
    .sort((a, b) => b.term.length - a.term.length);
  if (!candidates.length) return html;

  const termToItem = new Map();
  candidates.forEach(item => {
    if (!termToItem.has(item.term)) termToItem.set(item.term, item);
  });
  const pattern = candidates
    .map(g => g.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  if (!pattern) return html;
  const regex = new RegExp(`(?<![\\wÀ-ÿ])(${pattern})(?![\\wÀ-ÿ])`, "g");

  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const skipSelector = "code, pre, a, script, style, .katex, .katex-display, .glossary-term-inline";
  const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
  const textNodes = [];
  while (walker.nextNode()) {
    const tn = walker.currentNode;
    if (!tn.data || !tn.parentElement || tn.parentElement.closest(skipSelector)) continue;
    textNodes.push(tn);
  }

  for (let i = 0; i < textNodes.length; i++) {
    const tn = textNodes[i];
    const str = tn.data;
    regex.lastIndex = 0;
    let m = regex.exec(str);
    if (!m) continue;
    const frag = document.createDocumentFragment();
    let lastIdx = 0;
    while (m) {
      if (m.index > lastIdx) {
        frag.appendChild(document.createTextNode(str.slice(lastIdx, m.index)));
      }
      const matched = m[1];
      const item = termToItem.get(matched);
      if (item) {
        const sp = document.createElement("span");
        sp.className = "glossary-term-inline";
        sp.textContent = matched;
        sp.setAttribute("onclick", `showGlossaryPopover(event, '${escapeHtml(item.id)}')`);
        frag.appendChild(sp);
      } else {
        frag.appendChild(document.createTextNode(matched));
      }
      lastIdx = m.index + matched.length;
      m = regex.exec(str);
    }
    if (lastIdx < str.length) {
      frag.appendChild(document.createTextNode(str.slice(lastIdx)));
    }
    tn.replaceWith(frag);
  }
  return tpl.innerHTML;
}

function renderDeepDiveContent(text) {
  if (!text) return "";
  if (typeof getBoardMarkedInstance === "function" && getBoardMarkedInstance() && window.DOMPurify) {
    return linkifyHtmlGlossaryTerms(renderMarkdownRichText(text));
  }
  return renderRichText(text, true);
}

async function renderMermaidDiagram(containerId, code) {
  const el = document.getElementById(containerId);
  if (!el || !code) return;

  await ensureVendor("mermaid");
  if (window.mermaid) {
    try {
      const isDark = document.documentElement.classList.contains("dark");
      window.mermaid.initialize({
        startOnLoad: false,
        theme: isDark ? "dark" : "default",
        securityLevel: "loose",
        fontFamily: "var(--pd-font, Inter), sans-serif"
      });
      const uniqueId = "mmd_" + Date.now() + "_" + Math.floor(Math.random() * 1000);
      const { svg } = await window.mermaid.render(uniqueId, code);
      el.innerHTML = `<div class="overflow-x-auto flex justify-center py-2">${svg}</div>`;
      return;
    } catch (err) {
      console.warn("Mermaid fallback:", err);
    }
  }

  const lines = code.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("flowchart") && !l.startsWith("graph"));
  el.innerHTML = `
    <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-xs font-semibold text-slate-500 dark:text-slate-400">Modo Offline — Estrutura do Fluxograma:</div>
      <div class="space-y-1.5 font-mono text-xs text-slate-700 dark:text-slate-300">
        ${lines.map(l => `<div class="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">${escapeHtml(l)}</div>`).join("")}
      </div>
    </div>
  `;
}
