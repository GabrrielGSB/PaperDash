/* Lê o .bib e o LaTeX, monta a prévia instantânea em HTML (seções, equações, tabelas, citações e avisos) e colore a sintaxe do editor. */
(function (root) {
  "use strict";
  const { escHtml, normalizePath } = root.LatexFiles;

  /* -------------------- BIBTEX & PARSER ESTRUTURAL LATEX -------------------- */
  // Posição da chave que fecha a que foi aberta antes de `from`; o fim do texto se faltar
  function closingBrace(text, from) {
    let depth = 1;
    let i = from;
    for (; i < text.length; i++) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}" && --depth === 0) break;
    }
    return i;
  }

  function parseBibTex(bibText) {
    const entries = {};
    const src = String(bibText || "");
    const re = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const type = m[1].toLowerCase();
      const key = m[2].trim();
      const i = closingBrace(src, re.lastIndex) + 1;
      const body = src.slice(re.lastIndex, i - 1);
      const fields = {};
      const fieldRe = /([a-zA-Z_]+)\s*=\s*(?:(\{)|"([^"]*)"|([0-9a-zA-Z]+))/g;
      let fm;
      while ((fm = fieldRe.exec(body)) !== null) {
        let value = fm[3] ?? fm[4] ?? "";
        if (fm[2]) {
          // Entre chaves: vale até a que fecha a primeira, com quantas houver dentro
          const end = closingBrace(body, fieldRe.lastIndex);
          value = body.slice(fieldRe.lastIndex, end);
          fieldRe.lastIndex = end + 1;
        }
        fields[fm[1].toLowerCase()] = value.replace(/\s+/g, " ").trim();
      }
      entries[key] = { key, type, ...fields };
      re.lastIndex = i;
    }
    return entries;
  }

  // Um par de chaves com até dois níveis dentro
  const BRACES = "\\{((?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*)\\}";

  function extractMacros(preamble) {
    const src = String(preamble || "");
    const macros = {};
    const re = new RegExp(`\\\\(?:re)?newcommand\\*?\\s*(?:\\{\\s*(\\\\[a-zA-Z]+)\\s*\\}|(\\\\[a-zA-Z]+))\\s*(?:\\[\\d+\\])?(?:\\s*\\[[^\\]]*\\])?\\s*${BRACES}`, "g");
    for (const m of src.matchAll(re)) macros[m[1] || m[2]] = m[3];
    const op = new RegExp(`\\\\DeclareMathOperator(\\*?)\\s*\\{?\\s*(\\\\[a-zA-Z]+)\\s*\\}?\\s*${BRACES}`, "g");
    for (const m of src.matchAll(op)) macros[m[2]] = `\\operatorname${m[1]}{${m[3]}}`;
    return macros;
  }

  function renderMath(tex, displayMode, macros) {
    const clean = String(tex || "").trim();
    if (!clean) return "";
    if (root.katex && typeof root.katex.renderToString === "function") {
      try {
        return root.katex.renderToString(clean, {
          displayMode: !!displayMode,
          throwOnError: false,
          strict: false,
          macros: macros ? { ...macros } : {}
        });
      } catch (_) {
        // fallback abaixo
      }
    }
    return displayMode
      ? `<span class="math-fallback-block">${escHtml(clean)}</span>`
      : `<span class="math-inline">${escHtml(clean)}</span>`;
  }

  function sanitizeHtml(html) {
    if (root.DOMPurify && typeof root.DOMPurify.sanitize === "function") {
      return root.DOMPurify.sanitize(html, {
        ADD_TAGS: ["figure", "figcaption", "math", "semantics", "mrow", "mi", "mo", "mn", "msup", "msub", "mfrac", "msqrt", "mover", "munder", "mtable", "mtr", "mtd", "mspace", "mtext", "annotation", "svg", "path", "line", "rect", "circle", "polyline", "polygon", "g"],
        ADD_ATTR: ["data-lx-file", "data-lx-line", "data-lx-anchor", "data-lx-ref", "aria-hidden", "viewBox", "d", "fill", "stroke", "stroke-width", "x", "y", "width", "height", "cx", "cy", "r", "points", "xmlns", "encoding", "display", "target"]
      });
    }
    return html;
  }

  // Esconde o que está em \verb, sem mudar as posições do texto
  const maskVerb = (text) => text.replace(/\\verb\*?([^a-zA-Z\s*])[\s\S]*?\1/g, (verb) => " ".repeat(verb.length));

  // Corta o comentário; o % dentro de \verb, \url e \href e o \% não são comentário
  function stripComment(line) {
    for (const m of line.matchAll(/\\verb\*?([^a-zA-Z\s*]).*?\1|\\(?:url|href)\s*\{[^{}]*\}|\\.|%/g)) {
      if (m[0] === "%") return line.slice(0, m.index);
    }
    return line;
  }

  // Título de seção no meio da linha também vale no LaTeX: cada um passa a ter a própria linha, com os
  // \label que o seguem, e o texto em volta continua no documento. Código (verbatim e \verb) não conta
  const HEADING = /\\(?:chapter|section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}(?:\s*\\label\s*\{[^}]+\})*/g;
  const cutLine = (ln, cuts) => cuts.map((at, k) => ({ ...ln, text: ln.text.slice(at, cuts[k + 1]) })).filter((part) => part.text.trim());

  function splitHeadings(lines) {
    return lines.flatMap((ln) => {
      if (ln.code) return ln;
      const text = maskVerb(ln.text);
      const cuts = [0];
      for (const m of text.matchAll(HEADING)) {
        const before = text.slice(0, m.index).replace(/\\[\\{}]/g, "");
        const inside = before.split("{").length !== before.split("}").length; // argumento de outro comando
        if (!inside && text[m.index - 1] !== "\\") cuts.push(m.index, m.index + m[0].length);
      }
      return cuts.length === 1 ? ln : cutLine(ln, cuts);
    });
  }

  // Ambientes que formam um bloco, mesmo abertos no meio da linha; os de dentro de fórmulas ficam onde estão
  const BLOCK_ENVS = new Set(["abstract", "equation", "equation*", "align", "align*", "gather", "gather*", "multline", "multline*", "itemize", "enumerate", "description", "quote", "quotation", "theorem", "lemma", "proposition", "definition", "corollary", "proof", "table", "table*", "figure", "figure*", "center", "flushleft", "flushright", "tabular", "tabular*", "tabularx"]);
  const ARG_ENVS = new Set(["tabular", "tabular*", "tabularx"]);
  const MATH_PARTS = new Set(["matrix", "pmatrix", "bmatrix", "Bmatrix", "vmatrix", "Vmatrix", "smallmatrix", "array", "cases", "dcases", "aligned", "gathered", "split", "subarray"]);

  // Cada \begin, \end, \item, \[ \] e $$ passa a começar (ou terminar) uma linha, para o texto em volta não se perder
  function splitBlocks(lines) {
    let dollars = false; // dentro de um $$
    let inline = false; // dentro de um $: ali "$$" fecha uma fórmula e abre outra
    return lines.flatMap((ln) => {
      if (ln.code) return ln;
      const text = ln.text;
      if (!text.trim()) inline = false;
      const masked = maskVerb(text).replace(/\\(?:url|href)\s*\{[^{}]*\}/g, (url) => " ".repeat(url.length)).replace(/\\\\|\\\$/g, "  ");
      const cuts = new Set([0]);
      for (const m of masked.matchAll(/\\\[|\\\]|\$\$|\$|\\item(?![a-zA-Z])|\\(begin|end)\s*\{([a-zA-Z]+\*?)\}/g)) {
        const start = m.index, end = start + m[0].length;
        if (m[0] === "\\[" || m[0] === "\\item") cuts.add(start);
        else if (m[0] === "\\]") cuts.add(end);
        else if (m[0] === "$") { if (!dollars) inline = !inline; }
        else if (m[0] === "$$") { if (!inline) { cuts.add(dollars ? end : start); dollars = !dollars; } }
        // Qualquer outro ambiente é um bloco, conhecido ou não: senão a linha do \end levaria o texto junto
        else if (!MATH_PARTS.has(m[2]) || !masked.slice(0, start).trim()) {
          let after = end;
          if (m[1] === "begin") {
            // No frame, o que vem entre chaves é o título: fica no texto
            const args = ARG_ENVS.has(m[2]) || (!BLOCK_ENVS.has(m[2]) && m[2] !== "frame")
              ? /(?:\[[^\]]*\])?(?:\{(?:[^{}]|\{[^{}]*\})*\})*/y
              : /(?:\s*\[[^\]]*\])?/y;
            args.lastIndex = end;
            after = end + (args.exec(text)?.[0].length || 0);
          }
          cuts.add(start).add(after);
        }
      }
      return cuts.size === 1 ? ln : cutLine(ln, [...cuts].sort((a, b) => a - b));
    });
  }

  const ACCENTS = { "'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", '"': "\u0308" };
  const MATH_ENVS = ["equation", "equation*", "align", "align*", "gather", "gather*", "multline", "multline*"];
  const THEOREMS = { theorem: "Teorema", lemma: "Lema", proposition: "Proposição", definition: "Definição", corollary: "Corolário" };
  const ALIGNS = { center: "align-center", flushleft: "align-left", flushright: "align-right" };
  const LABEL = /\\label\s*\{([^}]+)\}/g;
  // Comandos que não põem texto no lugar em que estão
  const SILENT = /\\(?:bibliographystyle|bibliography|usepackage|nocite|title|author|date|thanks|[vh]space\*?)\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}|\\(?:tableofcontents|newpage|clearpage|noindent|centering|bigskip|medskip|smallskip|par)(?![a-zA-Z])\s*/g;

  function parseLatexProject(project) {
    const files = Array.isArray(project?.files) ? project.files : [];
    const byPath = new Map();
    files.forEach(f => byPath.set(normalizePath(f.path), f));

    const cleanRef = (ref) => normalizePath(ref).replace(/^(?:\.\/)+/, "");
    const findTexFile = (rawRef) => {
      const clean = cleanRef(rawRef);
      if (byPath.has(clean)) return byPath.get(clean);
      if (!clean.endsWith(".tex") && byPath.has(`${clean}.tex`)) return byPath.get(`${clean}.tex`);
      return null;
    };

    const diagnostics = [];
    const bibMap = {};
    files.filter(f => f.kind === "bib" || f.path.toLowerCase().endsWith(".bib")).forEach(f => {
      Object.assign(bibMap, parseBibTex(f.content));
    });

    const entryFile = findTexFile(project?.entrypoint || "main.tex") || files.find(f => f.kind === "tex") || files[0];
    if (!entryFile) {
      return {
        html: `<p style="color:var(--sheet-muted)">Nenhum arquivo .tex encontrado no projeto.</p>`,
        toc: [],
        labels: {},
        bibMap,
        diagnostics: [{ severity: "erro", file: "main.tex", line: 1, message: "Nenhum arquivo principal encontrado." }],
        citedKeys: []
      };
    }

    // Expande \input / \include preservando origem (file, line)
    const expandedLines = [];
    const expandFile = (file, stack) => {
      const p = normalizePath(file.path);
      if (stack.has(p)) {
        diagnostics.push({ severity: "erro", file: p, line: 1, message: `Inclusão circular detectada: ${p}` });
        return;
      }
      const nextStack = new Set(stack);
      nextStack.add(p);
      let code = null; // ambiente de código aberto
      String(file.content || "").replace(/\r\n/g, "\n").split("\n").forEach((rawLine, idx) => {
        const lineNo = idx + 1;
        const push = (text, raw = text, isCode = false) => expandedLines.push({ text, raw, file: p, line: lineNo, code: isCode });
        // Texto fora de código: cada \input / \include entra no lugar em que está
        const expandText = (text) => {
          let at = 0;
          for (const m of maskVerb(text).matchAll(/\\(?:input|include)\s*\{([^}]+)\}/g)) {
            if (text.slice(at, m.index).trim()) push(text.slice(at, m.index), rawLine);
            const targetRef = m[1].trim();
            const targetFile = findTexFile(targetRef);
            if (targetFile) expandFile(targetFile, nextStack);
            else diagnostics.push({ severity: "erro", file: p, line: lineNo, message: `Arquivo não encontrado em \\input{${targetRef}}.` });
            at = m.index + m[0].length;
          }
          if (!at) push(text, rawLine);
          else if (text.slice(at).trim()) push(text.slice(at), rawLine);
        };

        let rest = rawLine;
        do {
          if (code) {
            const end = new RegExp(`\\\\end\\s*\\{${code}\\}`).exec(rest);
            if (!end) { push(rest, rest, true); break; }
            if (rest.slice(0, end.index).trim()) push(rest.slice(0, end.index), rest.slice(0, end.index), true);
            push(end[0]);
            code = null;
            rest = rest.slice(end.index + end[0].length);
          } else {
            const clean = stripComment(rest);
            const begin = /\\begin\s*\{(verbatim|lstlisting)\}(?:\[[^\]]*\])?/.exec(maskVerb(clean));
            if (!begin) { expandText(clean); break; }
            if (clean.slice(0, begin.index).trim()) expandText(clean.slice(0, begin.index));
            push(begin[0]);
            code = begin[1];
            rest = rest.slice(begin.index + begin[0].length);
          }
        } while (rest.trim());
      });
    };
    expandFile(entryFile, new Set());

    // Separa preâmbulo e corpo
    const beginDocIdx = expandedLines.findIndex(l => !l.code && /\\begin\s*\{document\}/.test(l.text));
    const endDocIdx = expandedLines.findIndex((l, i) => i >= beginDocIdx && !l.code && /\\end\s*\{document\}/.test(l.text));
    let preambleText = "";
    let body = expandedLines;
    if (beginDocIdx >= 0) {
      // O texto que divide a linha com o \begin{document} ou com o \end{document} também é do corpo
      body = expandedLines.slice(beginDocIdx, endDocIdx >= 0 ? endDocIdx + 1 : expandedLines.length);
      const first = body[0];
      const [before, after] = first.text.split(/\\begin\s*\{document\}/);
      preambleText = [...expandedLines.slice(0, beginDocIdx).map(l => l.text), before].join("\n");
      body[0] = { ...first, text: after || "" };
      if (endDocIdx >= 0) body[body.length - 1] = { ...body[body.length - 1], text: body[body.length - 1].text.split(/\\end\s*\{document\}/)[0] };
    }
    const bodyLines = splitBlocks(splitHeadings(body));

    const macros = extractMacros(preambleText);
    const bodyText = bodyLines.filter(l => !l.code).map(l => l.text).join("\n");
    const getMeta = (cmd) => {
      const re = new RegExp(`\\\\${cmd}\\s*(?:\\[[^\\]]*\\])?\\s*${BRACES}`);
      const m = re.exec(preambleText) || re.exec(bodyText);
      return m ? m[1].trim() : "";
    };
    const today = new Date().toLocaleDateString("pt-BR");
    const docTitle = getMeta("title");
    const docAuthor = getMeta("author").replace(/\\and/g, " · ");
    const docDate = getMeta("date").replace(/\\today/g, today);

    // 1a passada: numeração de seções e o número que cada \label recebe (o do ambiente em que está)
    const labels = {};
    const toc = [];
    const counters = { chap: 0, sec: 0, sub: 0, subsub: 0, eq: 0, fig: 0, tab: 0, thm: 0 };
    const lineMeta = new Map();
    const open = []; // ambientes numerados abertos
    const hasChapter = bodyLines.some(l => !l.code && /^\s*\\chapter\b/.test(l.text));
    let curNum = "";
    const counterOf = (env) => {
      if (MATH_ENVS.includes(env)) return env.endsWith("*") ? null : "eq";
      if (THEOREMS[env]) return "thm";
      return { figure: "fig", "figure*": "fig", table: "tab", "table*": "tab" }[env] || null;
    };

    bodyLines.forEach((ln) => {
      if (ln.code) return;
      const t = ln.text;
      const sm = /^\\(chapter|section|subsection|subsubsection|paragraph)(\*)?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(t.trim());
      if (sm) {
        const cmd = sm[1];
        const starred = !!sm[2];
        const rawTitle = sm[3].trim();
        const chap = counters.chap ? `${counters.chap}.` : "";
        let level = 4;
        let num = "";
        if (cmd === "chapter") {
          level = 1;
          if (!starred) { counters.chap++; counters.sec = counters.sub = counters.subsub = 0; num = `${counters.chap}`; }
        } else if (cmd === "section") {
          level = 1;
          if (!starred) { counters.sec++; counters.sub = 0; counters.subsub = 0; num = `${chap}${counters.sec}`; }
        } else if (cmd === "subsection") {
          level = 2;
          if (!starred) { counters.sub++; counters.subsub = 0; num = `${chap}${counters.sec}.${counters.sub}`; }
        } else if (cmd === "subsubsection") {
          level = 3;
          if (!starred) { counters.subsub++; num = `${chap}${counters.sec}.${counters.sub}.${counters.subsub}`; }
        }
        if (hasChapter && cmd !== "chapter") level = Math.min(4, level + 1);
        curNum = num;
        const anchorId = `lx-sec-${toc.length + 1}`;
        toc.push({
          level,
          num: num || "•",
          title: rawTitle.replace(/\\[a-zA-Z]+\{([^}]*)\}/g, "$1").replace(/[{}]/g, ""),
          filePath: ln.file,
          line: ln.line,
          anchorId
        });
        lineMeta.set(ln, { level, num, anchorId, title: rawTitle });
      }
      for (const m of maskVerb(t).matchAll(/\\(begin|end)\s*\{([a-zA-Z]+\*?)\}|\\label\s*\{([^}]+)\}/g)) {
        const [, edge, env, label] = m;
        if (label) labels[label.trim()] = open.length ? open[open.length - 1].num : curNum || "1";
        else if (edge === "begin") {
          const kind = counterOf(env);
          if (kind) open.push({ env, num: String(++counters[kind]) });
        } else if (open.length && open[open.length - 1].env === env) open.pop();
      }
    });

    // Reset contadores para renderização real
    const rCounters = { eq: 0, fig: 0, tab: 0, thm: 0 };
    const footnotes = [];
    const citedSet = new Set();
    const citedOrder = [];

    const imageHtml = (rawPath, opts, alt, file, line) => {
      const imgPath = cleanRef(String(rawPath).trim());
      const images = files.filter(f => f.kind === "image");
      const stem = (p) => p.replace(/\.[^./]+$/, "");
      const img = images.find(f => normalizePath(f.path) === imgPath)
        || images.find(f => stem(normalizePath(f.path)) === imgPath)
        || images.find(f => normalizePath(f.path).endsWith(`/${imgPath}`));
      if (!img || !img.content) {
        diagnostics.push({ severity: "aviso", file, line, message: `Imagem não encontrada no projeto: ${imgPath}` });
        return `<span class="fig-placeholder"><span class="fig-file">${escHtml(imgPath)} (não importada)</span></span>`;
      }
      const w = /width\s*=\s*([\d.]*)\s*\\(?:textwidth|linewidth|columnwidth)/.exec(opts || "");
      const style = w ? ` style="width:${Math.min(100, (parseFloat(w[1]) || 1) * 100)}%"` : "";
      return `<img src="${escHtml(img.content)}" alt="${escHtml(alt || imgPath)}"${style} />`;
    };

    const anchors = (text) => [...maskVerb(text).matchAll(LABEL)].map(m => `<span id="lx-lbl-${escHtml(m[1].trim())}"></span>`).join("");

    const renderInline = (raw, file, line) => {
      // O que já virou HTML fica guardado; um trecho guardado pode conter outro
      const slots = [];
      const put = (html) => { slots.push(html); return `\u0001${slots.length - 1}\u0002`; };
      const restore = (str) => str.replace(/\u0001(\d+)\u0002/g, (_, i) => restore(slots[Number(i)]));
      const link = (url, html) => put(`<a href="${escHtml(url)}" target="_blank" rel="noopener">${html}</a>`);

      const inline = (source) => {
        let s = String(source || "").replace(/\s*\n\s*/g, " ");
        // \verb|...|, endereços e rótulos primeiro: o conteúdo deles não é comando
        s = s.replace(/\\verb\*?([^a-zA-Z\s*])([\s\S]*?)\1/g, (_, _d, code) => put(`<code>${escHtml(code)}</code>`));
        s = s.replace(/\\url\s*\{([^}]+)\}/g, (_, url) => link(url, escHtml(url)));
        s = s.replace(/\\href\s*\{([^}]+)\}\s*\{((?:[^{}]|\{[^{}]*\})+)\}/g, (_, url, txt) => link(url, inline(txt)));
        s = s.replace(SILENT, "");
        s = s.replace(LABEL, (_, key) => put(`<span id="lx-lbl-${escHtml(key.trim())}"></span>`));

        // Notas de rodapé
        s = s.replace(new RegExp(`\\\\footnote\\s*${BRACES}`, "g"), (_, body) => {
          const n = footnotes.push("");
          footnotes[n - 1] = restore(inline(body.trim()));
          return put(`<sup class="footnote-ref">[${n}]</sup>`);
        });

        // Matemática inline \( ... \) e $...$ (o \$ não abre nem fecha fórmula)
        s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_, tex) => put(renderMath(tex, false, macros)));
        s = s.replace(/(\\[\s\S])|\$((?:\\[\s\S]|[^$\\])+)\$/g, (_, escaped, tex) => escaped || put(renderMath(tex, false, macros)));

        s = s.replace(/\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/g, (_, opts, path) =>
          put(imageHtml(path, opts, "", file, line))
        );

        // \cite{a,b}
        s = s.replace(/\\cite(?:p|t)?\s*(?:\[[^\]]*\]\s*){0,2}\{([^}]+)\}/g, (_, keysRaw) => {
          const keys = keysRaw.split(",").map(k => k.trim()).filter(Boolean);
          const parts = keys.map(k => {
            if (!bibMap[k]) {
              diagnostics.push({ severity: "aviso", file, line, message: `Citação indefinida: \\cite{${k}}` });
              return `<span class="cite undef">[?]</span>`;
            }
            if (!citedSet.has(k)) {
              citedSet.add(k);
              citedOrder.push(k);
            }
            const idxNum = citedOrder.indexOf(k) + 1;
            return `<a class="cite" href="#lx-bib-${escHtml(k)}">[${idxNum}]</a>`;
          });
          return put(parts.join(", "));
        });

        // \ref / \eqref
        s = s.replace(/\\(eqref|ref)\s*\{([^}]+)\}/g, (_, kind, keyRaw) => {
          const key = keyRaw.trim();
          const val = labels[key];
          if (!val) {
            diagnostics.push({ severity: "aviso", file, line, message: `Referência indefinida: \\${kind}{${key}}` });
            return put(`<span class="ref undef">??</span>`);
          }
          const txt = kind === "eqref" ? `(${val})` : val;
          return put(`<a class="ref" data-lx-ref="${escHtml(key)}" href="#lx-lbl-${escHtml(key)}">${escHtml(txt)}</a>`);
        });

        // Quebra de linha, caracteres escapados (\% \_ …), acentos e comandos sem argumento
        s = s.replace(/\\\\\*?(?:\[[^\]]*\])?/g, () => put("<br>"));
        s = s.replace(/\\textbackslash(?![a-zA-Z])(?:\{\})?/g, () => put("\\"))
          .replace(/\\textasciitilde(?:\{\})?/g, () => put("~"))
          .replace(/\\textasciicircum(?:\{\})?/g, () => put("^"))
          .replace(/\\([%#_{}$&])/g, (_, c) => put(escHtml(c)));
        s = s.replace(/\\(['`^~"])\s*(?:\{\s*(\\i|[a-zA-Z])\s*\}|(\\i|[a-zA-Z]))/g, (_, mark, a, b) => ((a || b).replace("\\i", "i") + ACCENTS[mark]).normalize("NFC"))
          .replace(/\\c\s*\{\s*([a-zA-Z])\s*\}/g, (_, c) => `${c}\u0327`.normalize("NFC"));
        s = s.replace(/\\newline(?![a-zA-Z])/g, () => put("<br>"))
          .replace(/\\(?:ldots|dots)(?![a-zA-Z])(?:\{\})?/g, "…")
          .replace(/\\(LaTeX|TeX)(?![a-zA-Z])(?:\{\})?/g, "$1")
          .replace(/\\today(?![a-zA-Z])(?:\{\})?/g, today)
          .replace(/\\[,;: ]/g, " ")
          .replace(/``/g, "“").replace(/''/g, "”");

        s = escHtml(s);

        // Formatação inline simples; repete enquanto houver uma dentro da outra
        for (let before = ""; before !== s;) {
          before = s;
          s = s.replace(/\\textbf\s*\{([^{}]*)\}/g, "<strong>$1</strong>")
            .replace(/\\(?:textit|emph)\s*\{([^{}]*)\}/g, "<em>$1</em>")
            .replace(/\\texttt\s*\{([^{}]*)\}/g, `<span class="texttt">$1</span>`)
            .replace(/\\textsc\s*\{([^{}]*)\}/g, `<span class="textsc">$1</span>`)
            .replace(/\\underline\s*\{([^{}]*)\}/g, "<u>$1</u>");
        }
        s = s.replace(/~/g, "&nbsp;");
        return s.replace(/---/g, "—").replace(/--/g, "–");
      };
      return restore(inline(raw));
    };

    const src = (ln) => `data-lx-file="${escHtml(ln.file)}" data-lx-line="${ln.line}"`;
    const joined = (lines) => lines.map(x => x.text).join("\n");
    // Conteúdo de um ambiente: só texto, ou parágrafos, fórmulas e outros ambientes
    const content = (lines, ln) => {
      let from = 0, to = lines.length;
      while (from < to && !lines[from].text.trim()) from++;
      while (to > from && !lines[to - 1].text.trim()) to--;
      const part = lines.slice(from, to);
      const blocks = part.some(x => x.code || !x.text.trim() || /^\s*(?:\\begin|\\\[|\$\$)/.test(x.text));
      return { blocks, html: blocks ? renderBlocks(part).join("") : renderInline(joined(part).trim(), ln.file, ln.line) };
    };

    const listHtml = (envName, envLines, start) => {
      const items = [];
      let depth = 0;
      for (const x of envLines) {
        const m = !depth && !x.code && /^\s*\\item(?![a-zA-Z])\s*(?:\[((?:[^\[\]]|\[[^\]]*\])*)\])?/.exec(x.text);
        if (m) items.push({ term: m[1], at: x, lines: [{ ...x, text: x.text.slice(m[0].length) }] });
        else if (items.length) items[items.length - 1].lines.push(x);
        if (!x.code) depth += (x.text.match(/\\begin\s*\{/g) || []).length - (x.text.match(/\\end\s*\{/g) || []).length;
      }
      const tag = envName === "enumerate" ? "ol" : "ul";
      const plain = envName === "description" ? ' style="list-style:none"' : "";
      return `<${tag}${plain} ${src(start)}>${items.map((item) => {
        const term = item.term ? `<strong>${renderInline(item.term, item.at.file, item.at.line)}</strong> ` : "";
        return `<li>${term}${content(item.lines, item.at).html}</li>`;
      }).join("")}</${tag}>`;
    };

    // As linhas de um tabular (com o \begin e o \end) viram a tabela
    const tabularHtml = (text, start) => {
      const tabM = /\\begin\s*\{(tabular\*?|tabularx)\}\s*(?:\[[^\]]*\])?([\s\S]*?)\\end\s*\{\1\}/.exec(text);
      if (!tabM) return "";
      let body = tabM[2];
      const arg = () => {
        const m = /^\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(body);
        if (m) body = body.slice(m[0].length);
        return m ? m[1] : "";
      };
      if (tabM[1] !== "tabular") arg(); // a largura
      const spec = arg().replace(/[@!<>]\{(?:[^{}]|\{[^{}]*\})*\}/g, "").match(/[lcrX]|[pmb]\{[^}]*\}/g) || [];
      let pendingHline = false;
      const trs = [];
      body.split(/\\\\(?:\[[^\]]*\])?/).forEach((chunk) => {
        let row = chunk.replace(/\\(?:toprule|bottomrule)(?![a-zA-Z])/g, "");
        row = row.replace(/\\(?:hline|midrule)(?![a-zA-Z])|\\c(?:mid)?(?:line|rule)\s*(?:\([^)]*\))?\s*\{[^}]*\}/g, () => { pendingHline = true; return ""; }).trim();
        if (!row) return;
        const cells = row.split(/(?<!\\)&/).map((c, cIdx) => {
          const align = spec[cIdx] === "c" ? "c" : (spec[cIdx] === "r" ? "r" : "");
          const tag = trs.length ? "td" : "th";
          return `<${tag}${align ? ` class="${align}"` : ""}>${renderInline(c.trim(), start.file, start.line)}</${tag}>`;
        }).join("");
        trs.push(`<tr${pendingHline ? ' class="hline"' : ""}>${cells}</tr>`);
        pendingHline = false;
      });
      return trs.length ? `<table><thead>${trs[0]}</thead><tbody>${trs.slice(1).join("")}</tbody></table>` : "";
    };

    // O miolo de figure e table, na ordem em que foi escrito: imagens, tabelas, legendas e o texto em volta
    const floatParts = (envText, start, label, number, figure) => {
      const piece = (text) => {
        const clean = text.replace(LABEL, "").replace(SILENT, "")
          .replace(/\\(?:begin|end)\s*\{(?:center|flushleft|flushright|minipage|subfigure|threeparttable)\}(?:\[[^\]]*\])*(?:\{[^{}]*\})*/g, "")
          .replace(/\\(?:hfill|quad|qquad|footnotesize|scriptsize|small|normalsize|large)(?![a-zA-Z])/g, "")
          .trim().replace(/^\{([^{}]*)\}$/, "$1").trim();
        if (!clean) return "";
        const c = content(clean.split("\n").map(t => ({ ...start, text: t, raw: t })), start);
        return c.blocks ? c.html : `<p>${c.html}</p>`;
      };
      const item = new RegExp(`\\\\begin\\s*\\{(tabular\\*?|tabularx)\\}[\\s\\S]*?\\\\end\\s*\\{\\1\\}|\\\\caption\\*?\\s*(?:\\[[^\\]]*\\])?\\s*${BRACES}|\\\\includegraphics\\s*(?:\\[([^\\]]*)\\])?\\s*\\{([^}]+)\\}`, "g");
      let out = "", at = 0, captions = 0;
      for (const m of envText.matchAll(item)) {
        out += piece(envText.slice(at, m.index));
        at = m.index + m[0].length;
        const [all, tabular, caption, opts, path] = m;
        if (tabular) out += tabularHtml(all, start);
        else if (path) out += imageHtml(path, opts, "", start.file, start.line);
        else {
          const text = renderInline(caption.replace(LABEL, ""), start.file, start.line);
          const head = captions++ ? "" : `<span class="cap-label">${label} ${number}:</span> `;
          out += figure ? `<figcaption>${head}${text}</figcaption>` : `<div class="tab-caption">${head}${text}</div>`;
        }
      }
      return out + piece(envText.slice(at));
    };

    const envHtml = (envName, envOpt, envLines, start) => {
      const text = joined(envLines);
      const base = envName.replace(/\*$/, "");
      const inner = (lines = envLines) => content(lines, start);
      if (envName === "abstract") {
        const c = inner();
        return `<div class="abstract" ${src(start)}><h4>Resumo</h4>${c.blocks ? c.html : `<p>${c.html}</p>`}</div>`;
      }
      if (MATH_ENVS.includes(envName)) {
        const lm = /\\label\s*\{([^}]+)\}/.exec(text);
        const eqLabel = lm ? lm[1].trim() : "";
        const eqClean = text.replace(LABEL, "");
        const eqNumHtml = envName.endsWith("*") ? "" : `<span class="eq-num">(${++rCounters.eq})</span>`;
        const wrap = base === "align" ? "aligned" : (base === "gather" || base === "multline" ? "gathered" : "");
        const wrapTex = wrap ? `\\begin{${wrap}}${eqClean}\\end{${wrap}}` : eqClean;
        return `<div class="equation"${eqLabel ? ` id="lx-lbl-${escHtml(eqLabel)}"` : ""} ${src(start)}>${renderMath(wrapTex, true, macros)}${eqNumHtml}</div>`;
      }
      if (envName === "itemize" || envName === "enumerate" || envName === "description") return listHtml(envName, envLines, start);
      if (envName === "quote" || envName === "quotation") {
        const c = inner();
        return `<blockquote ${src(start)}>${c.blocks ? c.html : `<p>${c.html}</p>`}</blockquote>`;
      }
      if (ALIGNS[envName]) return `<div class="${ALIGNS[envName]}" ${src(start)}>${renderBlocks(envLines).join("")}</div>`;
      if (THEOREMS[envName]) {
        const number = ++rCounters.thm;
        const optHtml = envOpt ? ` (${renderInline(envOpt, start.file, start.line)})` : "";
        const c = inner();
        const tag = c.blocks ? "div" : "span";
        return `<div class="theorem" ${src(start)}><span class="th-head">${THEOREMS[envName]} ${number}${optHtml}.</span> <${tag} class="th-body">${c.html}</${tag}></div>`;
      }
      if (envName === "proof") {
        const head = envOpt ? renderInline(envOpt, start.file, start.line) : "Demonstração";
        return `<div class="proof" ${src(start)}><span class="th-head">${head}.</span> ${inner().html} <span class="qed">□</span></div>`;
      }
      if (envName === "verbatim" || envName === "lstlisting") {
        return `<pre class="verbatim" ${src(start)}>${escHtml(envLines.map(x => x.raw).join("\n"))}</pre>`;
      }
      if (ARG_ENVS.has(envName)) return null; // tabela solta: tratada por quem chamou, com o \begin
      if (base === "table" || base === "figure") {
        const figure = base === "figure";
        const number = figure ? ++rCounters.fig : ++rCounters.tab;
        const lblM = /\\label\s*\{([^}]+)\}/.exec(text);
        const id = lblM ? ` id="lx-lbl-${escHtml(lblM[1].trim())}"` : "";
        const parts = floatParts(text, start, figure ? "Figura" : "Tabela", number, figure);
        return figure ? `<figure${id} ${src(start)}>${parts}</figure>` : `<div class="table-wrap"${id} ${src(start)}>${parts}</div>`;
      }
      return `<div class="unknown-env" ${src(start)}><div class="env-name">\\begin{${escHtml(envName)}} — renderização completa disponível no motor PDF Real</div><div>${inner().html}</div></div>`;
    };

    function renderBlocks(lines) {
      const htmlParts = [];
      let i = 0;

      while (i < lines.length) {
        const ln = lines[i];
        const t = ln.text.trim();
        if (!t) { i++; continue; }

        if (/^\\maketitle\b/.test(t)) {
          if (docTitle) htmlParts.push(`<h1 class="doc-title">${renderInline(docTitle, ln.file, ln.line)}</h1>`);
          if (docAuthor) htmlParts.push(`<div class="doc-author">${renderInline(docAuthor, ln.file, ln.line)}</div>`);
          if (docDate) htmlParts.push(`<div class="doc-date">${renderInline(docDate, ln.file, ln.line)}</div>`);
          i++; continue;
        }

        if (!t.replace(SILENT, "").replace(/\\end\s*\{[a-zA-Z]+\*?\}/g, "").trim()) {
          i++; continue;
        }

        const hm = lineMeta.get(ln);
        if (hm) {
          const tag = hm.level === 1 ? "h2" : (hm.level === 2 ? "h3" : "h4");
          const numSpan = hm.num ? `<span class="sec-num">${escHtml(hm.num)}</span>` : "";
          htmlParts.push(
            `<${tag} id="${escHtml(hm.anchorId)}" ${src(ln)}>${numSpan}${renderInline(hm.title, ln.file, ln.line)}${anchors(ln.text)}</${tag}>`
          );
          i++; continue;
        }

        // Display math \[ ... \] ou $$ ... $$
        if (/^\\\[/.test(t) || /^\$\$/.test(t)) {
          const isBracket = /^\\\[/.test(t);
          const endRe = isBracket ? /\\\]/ : /\$\$/;
          const buf = [t.replace(isBracket ? /^\\\[/ : /^\$\$/, "")];
          if (!endRe.test(buf[0])) {
            i++;
            while (i < lines.length && !endRe.test(lines[i].text)) {
              buf.push(lines[i].text);
              i++;
            }
            if (i < lines.length) buf.push(lines[i].text.replace(endRe, ""));
          } else {
            buf[0] = buf[0].replace(endRe, "");
          }
          htmlParts.push(`<div class="equation" ${src(ln)}>${renderMath(buf.join("\n").replace(LABEL, ""), true, macros)}</div>`);
          i++; continue;
        }

        // Ambientes \begin{env} ... \end{env}
        const envMatch = /^\\begin\s*\{([a-zA-Z]+\*?)\}(?:\s*\[([^\]]*)\])?/.exec(t);
        if (envMatch) {
          const envName = envMatch[1];
          const envLines = [];
          let depth = 1;
          const escEnv = envName.replace(/\*/g, "\\*");
          const openRe = new RegExp(`\\\\begin\\s*\\{${escEnv}\\}`);
          const closeRe = new RegExp(`\\\\end\\s*\\{${escEnv}\\}`);
          let endLine = null;
          i++;
          while (i < lines.length) {
            const cur = lines[i];
            if (!cur.code && openRe.test(cur.text)) depth++;
            if (!cur.code && closeRe.test(cur.text) && --depth === 0) { endLine = cur; break; }
            envLines.push(cur);
            i++;
          }
          if (depth > 0) {
            diagnostics.push({ severity: "erro", file: ln.file, line: ln.line, message: `Ambiente \\begin{${envName}} não fechado.` });
          }
          const html = envHtml(envName, envMatch[2] || "", envLines, ln);
          htmlParts.push(html ?? `<div class="table-wrap" ${src(ln)}>${tabularHtml(joined([ln, ...envLines, ...(endLine ? [endLine] : [])]), ln)}</div>`);
          i++; continue;
        }

        // Parágrafo normal (junta linhas até linha em branco ou comando estrutural)
        const pBuf = [ln.text];
        i++;
        while (i < lines.length && lines[i].text.trim() &&
               !lineMeta.has(lines[i]) &&
               !/^\\(begin|end|maketitle|bibliographystyle|bibliography|tableofcontents|newpage|clearpage|\[)/.test(lines[i].text.trim()) &&
               !/^\$\$/.test(lines[i].text.trim())) {
          pBuf.push(lines[i].text);
          i++;
        }
        const html = renderInline(pBuf.join(" "), ln.file, ln.line);
        const visible = html.replace(/<span id="lx-lbl-[^"]*"><\/span>/g, "").trim();
        htmlParts.push(visible ? `<p ${src(ln)}>${html}</p>` : html);
      }
      return htmlParts;
    }

    const htmlParts = renderBlocks(bodyLines);

    // Referências citadas
    if (citedOrder.length) {
      const items = citedOrder.map((k, idx) => {
        const b = bibMap[k];
        // Os campos do .bib também têm comandos e acentos; as chaves só protegem maiúsculas
        const field = (value) => {
          let text = String(value);
          if (!text.includes("$")) {
            text = text.replace(/\{\\(['`^~"])\{?([a-zA-Z])\}?\}/g, "\\$1$2").replace(/\\c\{([a-zA-Z])\}/g, (_, c) => `${c}\u0327`.normalize("NFC"));
            for (let before = ""; before !== text;) { // uma camada de chaves por volta
              before = text;
              text = text.replace(/(?<!\\[a-zA-Z]+)\{([^{}\\]*)\}/g, "$1");
            }
          }
          return renderInline(text, "referências", 1);
        };
        const parts = [];
        if (b.author) parts.push(field(b.author) + ".");
        if (b.title) parts.push(`<em>${field(b.title)}</em>.`);
        if (b.journal || b.booktitle || b.publisher) parts.push(field(b.journal || b.booktitle || b.publisher) + ".");
        if (b.year) parts.push(field(b.year) + ".");
        return `<div class="ref-item" id="lx-bib-${escHtml(k)}">[${idx + 1}] ${parts.join(" ")}</div>`;
      }).join("");
      htmlParts.push(`<h2>Referências</h2><div class="references">${items}</div>`);
    }

    // Notas de rodapé
    if (footnotes.length) {
      htmlParts.push(`<div class="footnotes">${footnotes.map((fn, idx) => `<p>[${idx + 1}] ${fn}</p>`).join("")}</div>`);
    }

    htmlParts.push(`<div class="page-num">1</div>`);

    return {
      html: sanitizeHtml(htmlParts.join("\n")),
      toc,
      labels,
      bibMap,
      diagnostics,
      citedKeys: citedOrder
    };
  }

  /* -------------------- DESTAQUE DE SINTAXE -------------------- */
  function highlightLatex(code, kind) {
    const src = String(code || "").replace(/\r\n/g, "\n");
    if (kind === "bib") {
      return src.split("\n").map(line => {
        let t = escHtml(line);
        if (/^\s*%/.test(line)) return `<span class="lsyn-comment">${t}</span>`;
        t = t.replace(/^(\s*)(@[a-zA-Z]+)(\s*\{)([^,]*)/, '$1<span class="lsyn-env">$2</span><span class="lsyn-brace">$3</span><span class="lsyn-arg">$4</span>');
        t = t.replace(/^(\s*)([a-zA-Z_]+)(\s*=)/, '$1<span class="lsyn-cmd">$2</span>$3');
        return t;
      }).join("\n") + "\n";
    }
    return src.split("\n").map(line => {
      const commentIdx = (() => {
        for (let i = 0; i < line.length; i++) {
          if (line[i] === "%" && (i === 0 || line[i - 1] !== "\\")) return i;
        }
        return -1;
      })();
      const mainPart = commentIdx >= 0 ? line.slice(0, commentIdx) : line;
      const commentPart = commentIdx >= 0 ? line.slice(commentIdx) : "";
      let t = escHtml(mainPart);
      const slots = [];
      const keep = (html) => { slots.push(html); return `\u0001${slots.length - 1}\u0002`; };
      t = t.replace(/(\$[^$\n]+\$)/g, m => keep(`<span class="lsyn-math">${m}</span>`));
      t = t.replace(/(\\(?:begin|end)\s*\{[^}]*\})/g, m => keep(`<span class="lsyn-env">${m}</span>`));
      t = t.replace(/(\\[a-zA-Z]+\*?)/g, m => keep(`<span class="lsyn-cmd">${m}</span>`));
      t = t.replace(/(\[[^\]\n]*\])/g, m => keep(`<span class="lsyn-arg">${m}</span>`));
      t = t.replace(/([{}])/g, '<span class="lsyn-brace">$1</span>');
      // recursivo: um trecho guardado pode conter outro (ex.: \textwidth dentro de [...])
      const restore = (str) => str.replace(/\u0001(\d+)\u0002/g, (_, i) => restore(slots[Number(i)]));
      t = restore(t);
      if (commentPart) t += `<span class="lsyn-comment">${escHtml(commentPart)}</span>`;
      return t;
    }).join("\n") + "\n";
  }

  root.LatexParser = {
    parseBibTex, parseLatexProject, highlightLatex
  };
})(typeof window !== "undefined" ? window : globalThis);
