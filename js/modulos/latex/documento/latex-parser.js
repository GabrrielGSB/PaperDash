/* Lê o .bib e o LaTeX, monta a prévia instantânea em HTML (seções, equações, tabelas, citações e avisos) e colore a sintaxe do editor. */
(function (root) {
  "use strict";
  const { escHtml, normalizePath } = root.LatexFiles;

  /* -------------------- BIBTEX & PARSER ESTRUTURAL LATEX -------------------- */
  function parseBibTex(bibText) {
    const entries = {};
    const src = String(bibText || "");
    const re = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/g;
    let m;
    while ((m = re.exec(src)) !== null) {
      const type = m[1].toLowerCase();
      const key = m[2].trim();
      let depth = 1;
      let i = re.lastIndex;
      while (i < src.length && depth > 0) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}") depth--;
        i++;
      }
      const body = src.slice(re.lastIndex, i - 1);
      const fields = {};
      const fieldRe = /([a-zA-Z_]+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|([0-9a-zA-Z]+))/g;
      let fm;
      while ((fm = fieldRe.exec(body)) !== null) {
        fields[fm[1].toLowerCase()] = (fm[2] ?? fm[3] ?? fm[4] ?? "").replace(/\s+/g, " ").trim();
      }
      entries[key] = { key, type, ...fields };
      re.lastIndex = i;
    }
    return entries;
  }

  function extractMacros(preamble) {
    const macros = {};
    const re = /\\(?:re)?newcommand\*?\s*\{\s*(\\[a-zA-Z]+)\s*\}(?:\[(\d+)\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g;
    let m;
    while ((m = re.exec(String(preamble || ""))) !== null) {
      macros[m[1]] = m[3];
    }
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
        ADD_ATTR: ["data-lx-file", "data-lx-line", "data-lx-anchor", "data-lx-ref", "aria-hidden", "viewBox", "d", "fill", "stroke", "stroke-width", "x", "y", "width", "height", "cx", "cy", "r", "points", "xmlns", "encoding", "display"]
      });
    }
    return html;
  }

  // Título de seção no meio da linha também vale no LaTeX: cada um passa a ter a própria linha, com os
  // \label que o seguem, e o texto em volta continua no documento. Código (verbatim e \verb) não conta
  const HEADING = /\\(?:section|subsection|subsubsection|paragraph)\*?\s*(?:\[[^\]]*\])?\s*\{(?:[^{}]|\{[^{}]*\})*\}(?:\s*\\label\s*\{[^}]+\})*/g;
  function splitHeadings(lines) {
    let code = null; // ambiente de código aberto
    return lines.flatMap((ln) => {
      if (!code) code = /\\begin\s*\{(verbatim|lstlisting)\}/.exec(ln.text)?.[1] || null;
      if (code) {
        if (new RegExp(`\\\\end\\s*\\{${code}\\}`).test(ln.text)) code = null;
        return ln;
      }
      const text = ln.text.replace(/\\verb([^a-zA-Z\s])[\s\S]*?\1/g, (verb) => " ".repeat(verb.length));
      const cuts = [0];
      for (const m of text.matchAll(HEADING)) {
        const before = text.slice(0, m.index).replace(/\\[\\{}]/g, "");
        const inside = before.split("{").length !== before.split("}").length; // argumento de outro comando
        if (!inside && text[m.index - 1] !== "\\") cuts.push(m.index, m.index + m[0].length);
      }
      if (cuts.length === 1) return ln;
      return cuts.map((at, k) => ({ ...ln, text: ln.text.slice(at, cuts[k + 1]) })).filter((part) => part.text.trim());
    });
  }

  function parseLatexProject(project) {
    const files = Array.isArray(project?.files) ? project.files : [];
    const byPath = new Map();
    files.forEach(f => byPath.set(normalizePath(f.path), f));

    const findTexFile = (rawRef) => {
      const clean = normalizePath(rawRef);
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
      const rawLines = String(file.content || "").replace(/\r\n/g, "\n").split("\n");
      rawLines.forEach((rawLine, idx) => {
        const lineNo = idx + 1;
        // Remove comentário preservando \%
        const noComment = rawLine.replace(/(^|[^\\])%.*$/, "$1");
        const impMatch = /^\s*\\(?:input|include)\s*\{([^}]+)\}\s*$/.exec(noComment);
        if (impMatch) {
          const targetRef = impMatch[1].trim();
          const targetFile = findTexFile(targetRef);
          if (targetFile) {
            expandFile(targetFile, nextStack);
          } else {
            diagnostics.push({
              severity: "erro",
              file: p,
              line: lineNo,
              message: `Arquivo não encontrado em \\input{${targetRef}}.`
            });
          }
          return;
        }
        expandedLines.push({ text: noComment, raw: rawLine, file: p, line: lineNo });
      });
    };
    expandFile(entryFile, new Set());

    // Separa preâmbulo e corpo
    let beginDocIdx = expandedLines.findIndex(l => /\\begin\s*\{document\}/.test(l.text));
    let endDocIdx = expandedLines.findIndex((l, i) => i > beginDocIdx && /\\end\s*\{document\}/.test(l.text));
    const preambleText = beginDocIdx >= 0
      ? expandedLines.slice(0, beginDocIdx).map(l => l.text).join("\n")
      : "";
    const bodyLines = splitHeadings(beginDocIdx >= 0
      ? expandedLines.slice(beginDocIdx + 1, endDocIdx >= 0 ? endDocIdx : expandedLines.length)
      : expandedLines);

    const macros = extractMacros(preambleText);
    const getMeta = (cmd) => {
      const m = new RegExp(`\\\\${cmd}\\s*\\{((?:[^{}]|\\{[^{}]*\\})*)\\}`).exec(preambleText);
      return m ? m[1].trim() : "";
    };
    const docTitle = getMeta("title");
    const docAuthor = getMeta("author").replace(/\\and/g, " · ");
    const docDate = getMeta("date").replace(/\\today/g, new Date().toLocaleDateString("pt-BR"));

    // 1a passada: coletar labels, numeração de seções, equações, figuras, tabelas
    const labels = {};
    const toc = [];
    const counters = { sec: 0, sub: 0, subsub: 0, eq: 0, fig: 0, tab: 0, thm: 0 };
    const lineMeta = new Map();
    let curNum = "";

    bodyLines.forEach((ln, idx) => {
      const t = ln.text;
      const sm = /^\\(section|subsection|subsubsection|paragraph)(\*)?\s*(?:\[[^\]]*\])?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(t.trim());
      if (sm) {
        const cmd = sm[1];
        const starred = !!sm[2];
        const rawTitle = sm[3].trim();
        let level = 1;
        let num = "";
        if (cmd === "section") {
          level = 1;
          if (!starred) { counters.sec++; counters.sub = 0; counters.subsub = 0; num = `${counters.sec}`; }
        } else if (cmd === "subsection") {
          level = 2;
          if (!starred) { counters.sub++; counters.subsub = 0; num = `${counters.sec}.${counters.sub}`; }
        } else if (cmd === "subsubsection") {
          level = 3;
          if (!starred) { counters.subsub++; num = `${counters.sec}.${counters.sub}.${counters.subsub}`; }
        } else {
          level = 4;
        }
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
        lineMeta.set(idx, { kind: "heading", level, num, anchorId, title: rawTitle });
      }
      const lm = /\\label\s*\{([^}]+)\}/g;
      let lb;
      while ((lb = lm.exec(t)) !== null) {
        const key = lb[1].trim();
        if (key.startsWith("eq:")) labels[key] = String(counters.eq + 1);
        else if (key.startsWith("fig:")) labels[key] = String(counters.fig + 1);
        else if (key.startsWith("tab:")) labels[key] = String(counters.tab + 1);
        else labels[key] = curNum || "1";
      }
      if (/\\begin\s*\{equation\}/.test(t)) counters.eq++;
      if (/\\begin\s*\{figure\}/.test(t)) counters.fig++;
      if (/\\begin\s*\{table\}/.test(t)) counters.tab++;
    });

    // Reset contadores para renderização real
    const rCounters = { eq: 0, fig: 0, tab: 0, thm: 0 };
    const footnotes = [];
    const citedSet = new Set();
    const citedOrder = [];

    const imageHtml = (rawPath, opts, alt, file, line) => {
      const imgPath = normalizePath(String(rawPath).trim());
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

    const renderInline = (raw, file, line) => {
      const slots = [];
      const put = (html) => { slots.push(html); return `\u0001${slots.length - 1}\u0002`; };
      let s = String(raw || "");

      // Remove \label{...}
      s = s.replace(/\\label\s*\{[^}]+\}/g, "");

      // Matemática inline \( ... \) e $...$
      s = s.replace(/\\\(([\s\S]*?)\\\)/g, (_, tex) => put(renderMath(tex, false, macros)));
      s = s.replace(/(^|[^\\])\$([^$\n]+)\$/g, (_, pre, tex) => pre + put(renderMath(tex, false, macros)));

      s = s.replace(/\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/g, (_, opts, path) =>
        put(imageHtml(path, opts, "", file, line))
      );

      // Notas de rodapé
      s = s.replace(/\\footnote\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, body) => {
        footnotes.push(body.trim());
        const n = footnotes.length;
        return put(`<sup class="footnote-ref">[${n}]</sup>`);
      });

      // \verb|...|
      s = s.replace(/\\verb([^a-zA-Z\s])([\s\S]*?)\1/g, (_, _d, code) => put(`<code>${escHtml(code)}</code>`));

      // \cite{a,b}
      s = s.replace(/\\cite(?:p|t)?\s*(?:\[[^\]]*\])?\s*\{([^}]+)\}/g, (_, keysRaw) => {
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

      // \href{url}{texto} e \url{url}
      s = s.replace(/\\href\s*\{([^}]+)\}\s*\{([^}]+)\}/g, (_, url, txt) =>
        put(`<a href="${escHtml(url)}" target="_blank" rel="noopener">${escHtml(txt)}</a>`)
      );
      s = s.replace(/\\url\s*\{([^}]+)\}/g, (_, url) =>
        put(`<a href="${escHtml(url)}" target="_blank" rel="noopener">${escHtml(url)}</a>`)
      );

      s = escHtml(s);

      // Formatação inline simples
      s = s.replace(/\\textbf\s*\{([^{}]*)\}/g, "<strong>$1</strong>");
      s = s.replace(/\\(?:textit|emph)\s*\{([^{}]*)\}/g, "<em>$1</em>");
      s = s.replace(/\\texttt\s*\{([^{}]*)\}/g, `<span class="texttt">$1</span>`);
      s = s.replace(/\\textsc\s*\{([^{}]*)\}/g, `<span class="textsc">$1</span>`);
      s = s.replace(/\\underline\s*\{([^{}]*)\}/g, "<u>$1</u>");
      s = s.replace(/~/g, "&nbsp;");
      s = s.replace(/---/g, "—").replace(/--/g, "–");
      // Caracteres escapados (\% \_ …), depois da formatação para as chaves não a atrapalharem
      s = s.replace(/\\textbackslash\{\}/g, "\\").replace(/\\textasciitilde\{\}/g, "~").replace(/\\textasciicircum\{\}/g, "^");
      s = s.replace(/\\([%#_{}$]|&amp;)/g, "$1");
      s = s.replace(/\u0001(\d+)\u0002/g, (_, i) => slots[Number(i)]);
      return s;
    };

    const htmlParts = [];
    let i = 0;

    while (i < bodyLines.length) {
      const ln = bodyLines[i];
      const t = ln.text.trim();
      if (!t) { i++; continue; }

      if (/^\\maketitle\b/.test(t)) {
        if (docTitle) htmlParts.push(`<h1 class="doc-title">${renderInline(docTitle, ln.file, ln.line)}</h1>`);
        if (docAuthor) htmlParts.push(`<div class="doc-author">${renderInline(docAuthor, ln.file, ln.line)}</div>`);
        if (docDate) htmlParts.push(`<div class="doc-date">${renderInline(docDate, ln.file, ln.line)}</div>`);
        i++; continue;
      }

      if (/^\\(?:bibliographystyle|bibliography|tableofcontents|newpage|clearpage|centering|usepackage)\b/.test(t)) {
        i++; continue;
      }

      const hm = lineMeta.get(i);
      if (hm && hm.kind === "heading") {
        const tag = hm.level === 1 ? "h2" : (hm.level === 2 ? "h3" : "h4");
        const numSpan = hm.num ? `<span class="sec-num">${escHtml(hm.num)}</span>` : "";
        htmlParts.push(
          `<${tag} id="${escHtml(hm.anchorId)}" data-lx-file="${escHtml(ln.file)}" data-lx-line="${ln.line}">${numSpan}${renderInline(hm.title, ln.file, ln.line)}</${tag}>`
        );
        i++; continue;
      }

      // Display math \[ ... \] ou $$ ... $$
      if (/^\\\[/.test(t) || /^\$\$/.test(t)) {
        const isBracket = /^\\\[/.test(t);
        const endRe = isBracket ? /\\\]/ : /\$\$/;
        const startLine = ln.line;
        const buf = [t.replace(isBracket ? /^\\\[/ : /^\$\$/, "")];
        if (!endRe.test(buf[0])) {
          i++;
          while (i < bodyLines.length && !endRe.test(bodyLines[i].text)) {
            buf.push(bodyLines[i].text);
            i++;
          }
          if (i < bodyLines.length) buf.push(bodyLines[i].text.replace(endRe, ""));
        } else {
          buf[0] = buf[0].replace(endRe, "");
        }
        htmlParts.push(`<div class="equation" data-lx-file="${escHtml(ln.file)}" data-lx-line="${startLine}">${renderMath(buf.join("\n"), true, macros)}</div>`);
        i++; continue;
      }

      // Ambientes \begin{env} ... \end{env}
      const envMatch = /^\\begin\s*\{([a-zA-Z*]+)\}(?:\[([^\]]*)\])?/.exec(t);
      if (envMatch) {
        const envName = envMatch[1];
        const envOpt = envMatch[2] || "";
        const startFile = ln.file;
        const startLine = ln.line;
        const envLines = [];
        let depth = 1;
        const escEnv = envName.replace(/\*/g, "\\*");
        const openRe = new RegExp(`\\\\begin\\s*\\{${escEnv}\\}`);
        const closeRe = new RegExp(`\\\\end\\s*\\{${escEnv}\\}`);
        i++;
        while (i < bodyLines.length && depth > 0) {
          const cur = bodyLines[i];
          if (openRe.test(cur.text)) depth++;
          if (closeRe.test(cur.text)) {
            depth--;
            if (depth === 0) break;
          }
          envLines.push(cur);
          i++;
        }
        if (depth > 0) {
          diagnostics.push({ severity: "erro", file: startFile, line: startLine, message: `Ambiente \\begin{${envName}} não fechado.` });
        }
        const envContent = envLines.map(x => x.text).join("\n");

        if (envName === "abstract") {
          htmlParts.push(`<div class="abstract" data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}"><h4>Resumo</h4><p>${renderInline(envContent, startFile, startLine)}</p></div>`);
        } else if (["equation", "equation*", "align", "align*", "gather", "gather*"].includes(envName)) {
          const numbered = !envName.endsWith("*");
          let eqLabel = "";
          const lm = /\\label\s*\{([^}]+)\}/.exec(envContent);
          if (lm) eqLabel = lm[1].trim();
          const eqClean = envContent.replace(/\\label\s*\{[^}]+\}/g, "");
          let eqNumHtml = "";
          if (numbered) {
            rCounters.eq++;
            eqNumHtml = `<span class="eq-num">(${rCounters.eq})</span>`;
            if (eqLabel) labels[eqLabel] = String(rCounters.eq);
          }
          const wrapTex = envName.startsWith("align") ? `\\begin{aligned}${eqClean}\\end{aligned}` : eqClean;
          htmlParts.push(`<div class="equation"${eqLabel ? ` id="lx-lbl-${escHtml(eqLabel)}"` : ""} data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}">${renderMath(wrapTex, true, macros)}${eqNumHtml}</div>`);
        } else if (envName === "itemize" || envName === "enumerate") {
          const tag = envName === "enumerate" ? "ol" : "ul";
          const items = envContent.split(/\\item\b/).slice(1).map(it => `<li>${renderInline(it.trim(), startFile, startLine)}</li>`);
          htmlParts.push(`<${tag} data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}">${items.join("")}</${tag}>`);
        } else if (envName === "quote" || envName === "quotation") {
          htmlParts.push(`<blockquote data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}"><p>${renderInline(envContent, startFile, startLine)}</p></blockquote>`);
        } else if (["theorem", "lemma", "proposition", "definition", "corollary"].includes(envName)) {
          rCounters.thm++;
          const labelPt = { theorem: "Teorema", lemma: "Lema", proposition: "Proposição", definition: "Definição", corollary: "Corolário" }[envName] || envName;
          const optHtml = envOpt ? ` (${escHtml(envOpt)})` : "";
          htmlParts.push(`<div class="theorem" data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}"><span class="th-head">${labelPt} ${rCounters.thm}${optHtml}.</span> <span class="th-body">${renderInline(envContent, startFile, startLine)}</span></div>`);
        } else if (envName === "proof") {
          const head = envOpt ? escHtml(envOpt) : "Demonstração";
          htmlParts.push(`<div class="proof" data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}"><span class="th-head">${head}.</span> ${renderInline(envContent, startFile, startLine)} <span class="qed">□</span></div>`);
        } else if (envName === "verbatim" || envName === "lstlisting") {
          const rawCode = envLines.map(x => x.raw).join("\n");
          htmlParts.push(`<pre class="verbatim" data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}">${escHtml(rawCode)}</pre>`);
        } else if (envName === "table") {
          rCounters.tab++;
          const capM = /\\caption\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(envContent);
          const lblM = /\\label\s*\{([^}]+)\}/.exec(envContent);
          if (lblM) labels[lblM[1].trim()] = String(rCounters.tab);
          const tabM = /\\begin\s*\{tabular\}\s*(?:\{([^}]*)\})?([\s\S]*?)\\end\s*\{tabular\}/.exec(envContent);
          let tabHtml = "";
          if (tabM) {
            const spec = (tabM[1] || "").replace(/\|/g, "");
            const rowsRaw = tabM[2].split(/\\\\/).map(r => r.trim()).filter(Boolean);
            let pendingHline = false;
            const trs = [];
            rowsRaw.forEach((row, rIdx) => {
              if (/\\hline/.test(row)) {
                pendingHline = true;
                row = row.replace(/\\hline/g, "").trim();
              }
              if (!row) return;
              const cells = row.split("&").map((c, cIdx) => {
                const align = spec[cIdx] === "c" ? "c" : (spec[cIdx] === "r" ? "r" : "");
                const tag = rIdx === 0 ? "th" : "td";
                return `<${tag}${align ? ` class="${align}"` : ""}>${renderInline(c.trim(), startFile, startLine)}</${tag}>`;
              }).join("");
              trs.push(`<tr${pendingHline ? ' class="hline"' : ""}>${cells}</tr>`);
              pendingHline = false;
            });
            if (trs.length) {
              tabHtml = `<table><thead>${trs[0]}</thead><tbody>${trs.slice(1).join("")}</tbody></table>`;
            }
          }
          const capHtml = capM ? `<div class="tab-caption"><span class="cap-label">Tabela ${rCounters.tab}:</span> ${renderInline(capM[1], startFile, startLine)}</div>` : "";
          htmlParts.push(`<div class="table-wrap"${lblM ? ` id="lx-lbl-${escHtml(lblM[1].trim())}"` : ""} data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}">${capHtml}${tabHtml}</div>`);
        } else if (envName === "figure") {
          rCounters.fig++;
          const capM = /\\caption\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(envContent);
          const lblM = /\\label\s*\{([^}]+)\}/.exec(envContent);
          const incM = /\\includegraphics\s*(?:\[([^\]]*)\])?\s*\{([^}]+)\}/.exec(envContent);
          if (lblM) labels[lblM[1].trim()] = String(rCounters.fig);
          const imgHtml = incM ? imageHtml(incM[2], incM[1], capM ? capM[1] : "", startFile, startLine) : "";
          const capHtml = capM ? `<figcaption><span class="cap-label">Figura ${rCounters.fig}:</span> ${renderInline(capM[1], startFile, startLine)}</figcaption>` : "";
          htmlParts.push(`<figure${lblM ? ` id="lx-lbl-${escHtml(lblM[1].trim())}"` : ""} data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}">${imgHtml}${capHtml}</figure>`);
        } else {
          htmlParts.push(`<div class="unknown-env" data-lx-file="${escHtml(startFile)}" data-lx-line="${startLine}"><div class="env-name">\\begin{${escHtml(envName)}} — renderização completa disponível no motor PDF Real</div><div>${renderInline(envContent, startFile, startLine)}</div></div>`);
        }
        i++; continue;
      }

      // Parágrafo normal (junta linhas até linha em branco ou comando estrutural)
      const pStart = ln.line;
      const pFile = ln.file;
      const pBuf = [ln.text];
      i++;
      while (i < bodyLines.length && bodyLines[i].text.trim() &&
             !lineMeta.has(i) &&
             !/^\\(begin|end|maketitle|bibliographystyle|bibliography|tableofcontents|newpage|clearpage|\[)/.test(bodyLines[i].text.trim()) &&
             !/^\$\$/.test(bodyLines[i].text.trim())) {
        pBuf.push(bodyLines[i].text);
        i++;
      }
      htmlParts.push(`<p data-lx-file="${escHtml(pFile)}" data-lx-line="${pStart}">${renderInline(pBuf.join(" "), pFile, pStart)}</p>`);
    }

    // Referências citadas
    if (citedOrder.length) {
      const items = citedOrder.map((k, idx) => {
        const b = bibMap[k];
        const parts = [];
        if (b.author) parts.push(escHtml(b.author) + ".");
        if (b.title) parts.push(`<em>${escHtml(b.title)}</em>.`);
        if (b.journal || b.booktitle || b.publisher) parts.push(escHtml(b.journal || b.booktitle || b.publisher) + ".");
        if (b.year) parts.push(escHtml(b.year) + ".");
        return `<div class="ref-item" id="lx-bib-${escHtml(k)}">[${idx + 1}] ${parts.join(" ")}</div>`;
      }).join("");
      htmlParts.push(`<h2>Referências</h2><div class="references">${items}</div>`);
    }

    // Notas de rodapé
    if (footnotes.length) {
      htmlParts.push(`<div class="footnotes">${footnotes.map((fn, idx) => `<p>[${idx + 1}] ${escHtml(fn)}</p>`).join("")}</div>`);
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
