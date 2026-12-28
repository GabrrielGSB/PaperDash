/* =========================================================================
   LATEX STUDIO — Editor LaTeX Completo com Preview Instantâneo e Bridge PDF
   PaperDash (módulo lazy; expõe window.LatexStudio e module.exports)
   ========================================================================= */
(function (root) {
  "use strict";

  const DB_NAME = "PaperDashLatexDB";
  const DB_VERSION = 1;
  const PREFS_KEY = "paperdash_latex_prefs_v1";
  const DEFAULT_BRIDGE_URL = "http://127.0.0.1:8766";

  const DEFAULT_PREFS = {
    activeProjectId: null,
    viewMode: "split",
    splitRatio: 50,
    insertBarOpen: false,
    wordWrap: true,
    syncScroll: true,
    paperLightMode: true,
    engine: "instant",
    bridgeUrl: DEFAULT_BRIDGE_URL,
    fontSize: 13
  };

  /* -------------------- HELPERS -------------------- */
  function genId(prefix = "lx") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizePath(p) {
    return String(p || "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .replace(/\/+/g, "/")
      .replace(/\/$/, "")
      .trim();
  }

  function dirOf(p) {
    const clean = normalizePath(p);
    const idx = clean.lastIndexOf("/");
    return idx >= 0 ? clean.slice(0, idx) : "";
  }

  function baseOf(p) {
    const clean = normalizePath(p);
    const idx = clean.lastIndexOf("/");
    return idx >= 0 ? clean.slice(idx + 1) : clean;
  }

  function detectKind(filePath) {
    const lower = String(filePath || "").toLowerCase();
    if (lower.endsWith(".bib")) return "bib";
    if (lower.endsWith(".cls")) return "cls";
    if (lower.endsWith(".sty")) return "sty";
    if (/\.(png|jpe?g|webp|svg|gif)$/.test(lower)) return "image";
    return "tex";
  }

  function dataUrlToBytes(dataUrl) {
    const base64 = String(dataUrl || "").split(",")[1] || "";
    if (typeof atob === "function") {
      const bin = atob(base64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(base64, "base64"));
  }

  /* -------------------- CRC-32 & PKZIP (STORE) -------------------- */
  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBytes(files) {
    const enc = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    const u16 = (arr, pos, v) => { arr[pos] = v & 0xff; arr[pos + 1] = (v >>> 8) & 0xff; };
    const u32 = (arr, pos, v) => {
      arr[pos] = v & 0xff;
      arr[pos + 1] = (v >>> 8) & 0xff;
      arr[pos + 2] = (v >>> 16) & 0xff;
      arr[pos + 3] = (v >>> 24) & 0xff;
    };

    const list = Array.isArray(files) ? files : [];
    for (const f of list) {
      const pathStr = normalizePath(f.path);
      if (!pathStr) continue;
      const nameBytes = enc.encode(pathStr);
      const dataBytes = (f.kind === "image" || String(f.content || "").startsWith("data:"))
        ? dataUrlToBytes(f.content)
        : enc.encode(String(f.content ?? ""));
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      u32(lh, 0, 0x04034b50);
      u16(lh, 4, 20);
      u16(lh, 6, 0x0800); // UTF-8
      u16(lh, 8, 0); // STORE
      u16(lh, 10, 0);
      u16(lh, 12, 0);
      u32(lh, 14, crc);
      u32(lh, 18, dataBytes.length);
      u32(lh, 22, dataBytes.length);
      u16(lh, 26, nameBytes.length);
      u16(lh, 28, 0);
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      u32(ch, 0, 0x02014b50);
      u16(ch, 4, 20);
      u16(ch, 6, 20);
      u16(ch, 8, 0x0800);
      u16(ch, 10, 0);
      u16(ch, 12, 0);
      u16(ch, 14, 0);
      u32(ch, 16, crc);
      u32(ch, 20, dataBytes.length);
      u32(ch, 24, dataBytes.length);
      u16(ch, 28, nameBytes.length);
      u16(ch, 30, 0);
      u16(ch, 32, 0);
      u16(ch, 34, 0);
      u16(ch, 36, 0);
      u32(ch, 38, 0);
      u32(ch, 42, offset);
      ch.set(nameBytes, 46);
      centralChunks.push(ch);

      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralChunks.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    u32(eocd, 0, 0x06054b50);
    u16(eocd, 4, 0);
    u16(eocd, 6, 0);
    u16(eocd, 8, centralChunks.length);
    u16(eocd, 10, centralChunks.length);
    u32(eocd, 12, centralSize);
    u32(eocd, 16, offset);
    u16(eocd, 20, 0);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of localChunks) { out.set(c, pos); pos += c.length; }
    for (const c of centralChunks) { out.set(c, pos); pos += c.length; }
    out.set(eocd, pos);
    return out;
  }

  /* -------------------- TEMPLATES -------------------- */
  function createStarterFilesSbc() {
    const now = Date.now();
    return [
      {
        id: "f_main",
        path: "main.tex",
        kind: "tex",
        updatedAt: now,
        content: `\\documentclass[12pt,a4paper]{article}
\\usepackage[utf8]{inputenc}
\\usepackage[brazilian]{babel}
\\usepackage{amsmath,amssymb,amsthm}
\\usepackage{graphicx}
\\newcommand{\\R}{\\mathbb{R}}
\\newtheorem{theorem}{Teorema}

\\title{Modelagem e Análise de Filtros RC no PaperDash}
\\author{Gabriel Oliveira \\and Equipe PaperDash}
\\date{\\today}

\\begin{document}
\\maketitle

\\begin{abstract}
Este artigo demonstra o fluxo de escrita acadêmica no \\textbf{LaTeX Studio} do PaperDash, com capítulos separados via \\verb|\\input|, matemática em KaTeX, referências cruzadas e bibliografia \\texttt{.bib} offline.
\\end{abstract}

\\input{capitulos/introducao}
\\input{capitulos/metodologia}

\\section{Resultados}\\label{sec:resultados}
A Tabela~\\ref{tab:comparativo} resume a atenuação medida para três frequências de teste.

\\begin{table}[h]
\\centering
\\caption{Resposta em frequência do filtro RC passa-baixas.}
\\label{tab:comparativo}
\\begin{tabular}{lcr}
Frequência & Ganho (dB) & Fase ($^\\circ$) \\\\
\\hline
$0.1 f_c$ & $-0.04$ & $-5.7$ \\\\
$f_c$ & $-3.01$ & $-45.0$ \\\\
$10 f_c$ & $-20.04$ & $-84.3$ \\\\
\\end{tabular}
\\end{table}

\\begin{theorem}[Estabilidade]
Para todo $R > 0$ e $C > 0$, o polo $s = -1/(RC)$ pertence ao semiplano esquerdo aberto de $\\mathbb{C}$, garantindo estabilidade assintótica\\footnote{Validado via transformada de Laplace unilateral.}.
\\end{theorem}

\\begin{proof}
Da função de transferência $H(s) = \\frac{1}{1 + sRC}$, o denominador se anula apenas em $s = -\\frac{1}{RC} < 0$.
\\end{proof}

\\section{Conclusão}
O ambiente permite iterar rapidamente no motor \\emph{Instantâneo} e compilar o PDF final pela bridge local conforme \\cite{oppenheim1999} e \\cite{sedra2015}.

\\bibliographystyle{plain}
\\bibliography{referencias}
\\end{document}
`
      },
      {
        id: "f_intro",
        path: "capitulos/introducao.tex",
        kind: "tex",
        updatedAt: now,
        content: `\\section{Introdução}\\label{sec:intro}
Filtros analógicos de primeira ordem são blocos fundamentais em processamento de sinais e instrumentação \\cite{oppenheim1999}.

\\subsection{Motivação}
Combinar o editor multi-arquivo com preview instantâneo reduz o atrito na escrita de artigos, relatórios e listas de exercícios.
`
      },
      {
        id: "f_metodologia",
        path: "capitulos/metodologia.tex",
        kind: "tex",
        updatedAt: now,
        content: `\\section{Metodologia}\\label{sec:metodologia}
Considere um circuito RC série submetido a uma tensão de entrada $v_{in}(t)$. A resposta em frequência é dada por:

\\begin{equation}\\label{eq:tf}
H(j\\omega) = \\frac{1}{1 + j\\omega RC}
\\end{equation}

Conforme mostrado na Equação~\\eqref{eq:tf}, a frequência de corte ocorre em $f_c = \\frac{1}{2\\pi RC}$.

\\begin{itemize}
  \\item Definir valores nominais de $R$ e $C$.
  \\item Medir ganho e fase em regime senoidal permanente.
  \\item Comparar com a curva teórica.
\\end{itemize}
`
      },
      {
        id: "f_bib",
        path: "referencias.bib",
        kind: "bib",
        updatedAt: now,
        content: `@book{oppenheim1999,
  author = {Alan V. Oppenheim and Ronald W. Schafer},
  title = {Discrete-Time Signal Processing},
  publisher = {Prentice Hall},
  year = {1999}
}

@book{sedra2015,
  author = {Adel S. Sedra and Kenneth C. Smith},
  title = {Microelectronic Circuits},
  publisher = {Oxford University Press},
  year = {2015}
}
`
      }
    ];
  }

  const TEMPLATES = [
    {
      id: "sbc",
      name: "Artigo SBC/IEEE",
      desc: "Multi-arquivo com capítulos, tabela, teorema e referencias.bib.",
      build: createStarterFilesSbc
    },
    {
      id: "article",
      name: "Artigo padrão",
      desc: "Estrutura enxuta em arquivo único com resumo e seções.",
      build: () => [{
        id: genId("f"),
        path: "main.tex",
        kind: "tex",
        updatedAt: Date.now(),
        content: `\\documentclass[12pt,a4paper]{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[brazilian]{babel}\n\\usepackage{amsmath,amssymb}\n\n\\title{Título do Artigo}\n\\author{Seu Nome}\n\\date{\\today}\n\n\\begin{document}\n\\maketitle\n\n\\begin{abstract}\nResumo do trabalho.\n\\end{abstract}\n\n\\section{Introdução}\nComece a escrever aqui.\n\n\\section{Desenvolvimento}\nExemplo de equação:\n\\begin{equation}\nE = mc^2\n\\end{equation}\n\n\\section{Conclusão}\nConsiderações finais.\n\\end{document}\n`
      }]
    },
    {
      id: "report",
      name: "Relatório / Trabalho",
      desc: "Relatório acadêmico com objetivos, metodologia e resultados.",
      build: () => [{
        id: genId("f"),
        path: "main.tex",
        kind: "tex",
        updatedAt: Date.now(),
        content: `\\documentclass[12pt,a4paper]{report}\n\\usepackage[utf8]{inputenc}\n\\usepackage[brazilian]{babel}\n\\usepackage{amsmath,graphicx}\n\n\\title{Relatório Técnico}\n\\author{Seu Nome}\n\\date{\\today}\n\n\\begin{document}\n\\maketitle\n\n\\section{Objetivos}\nDescreva o objetivo do relatório.\n\n\\section{Procedimento Experimental}\n\\begin{enumerate}\n  \\item Montar o experimento.\n  \\item Coletar as medidas.\n\\end{enumerate}\n\n\\section{Resultados e Discussão}\nApresente os resultados obtidos.\n\\end{document}\n`
      }]
    },
    {
      id: "exercises",
      name: "Lista de Exercícios",
      desc: "Template prático para notas de aula e resolução de exercícios.",
      build: () => [{
        id: genId("f"),
        path: "main.tex",
        kind: "tex",
        updatedAt: Date.now(),
        content: `\\documentclass[11pt,a4paper]{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[brazilian]{babel}\n\\usepackage{amsmath,amssymb,amsthm}\n\n\\title{Lista de Exercícios 01}\n\\author{Disciplina}\n\\date{\\today}\n\n\\begin{document}\n\\maketitle\n\n\\section*{Exercício 1}\nCalcule a integral abaixo:\n\\[\n\\int_0^{\\pi} \\sin(x)\\,dx\n\\]\n\n\\begin{proof}[Solução]\nComo $\\int \\sin(x)\\,dx = -\\cos(x)$, temos $-\\cos(\\pi) + \\cos(0) = 2$.\n\\end{proof}\n\\end{document}\n`
      }]
    },
    {
      id: "beamer",
      name: "Apresentação (Beamer)",
      desc: "Slides em LaTeX (melhor fidelidade no motor PDF Real).",
      build: () => [{
        id: genId("f"),
        path: "main.tex",
        kind: "tex",
        updatedAt: Date.now(),
        content: `\\documentclass{beamer}\n\\usepackage[utf8]{inputenc}\n\\usepackage[brazilian]{babel}\n\\usetheme{Madrid}\n\n\\title{Título da Apresentação}\n\\author{Seu Nome}\n\\date{\\today}\n\n\\begin{document}\n\\begin{frame}\n  \\titlepage\n\\end{frame}\n\n\\section{Introdução}\n\\begin{itemize}\n  \\item Primeiro tópico\n  \\item Segundo tópico\n\\end{itemize}\n\\end{document}\n`
      }]
    }
  ];

  function createProject(name, templateId = "sbc") {
    const tpl = TEMPLATES.find(t => t.id === templateId) || TEMPLATES[0];
    const files = tpl.build();
    const now = Date.now();
    return {
      id: genId("lxproj"),
      name: String(name || "Novo_Projeto").trim() || "Novo_Projeto",
      entrypoint: "main.tex",
      activeFileId: files[0]?.id || null,
      openFileIds: files[0] ? [files[0].id] : [],
      emptyFolders: [],
      enginePreference: "pdflatex",
      createdAt: now,
      updatedAt: now,
      isPinned: false,
      files
    };
  }

  /* -------------------- PALETA DE SÍMBOLOS & AUTOCOMPLETE -------------------- */
  const SYMBOL_GROUPS = [
    {
      name: "Gregas",
      items: ["\\alpha", "\\beta", "\\gamma", "\\delta", "\\epsilon", "\\theta", "\\lambda", "\\mu", "\\pi", "\\sigma", "\\tau", "\\phi", "\\omega", "\\Delta", "\\Theta", "\\Lambda", "\\Sigma", "\\Omega"]
    },
    {
      name: "Operadores",
      items: ["\\sum", "\\prod", "\\int", "\\oint", "\\lim", "\\infty", "\\partial", "\\nabla", "\\frac{a}{b}", "\\sqrt{x}", "\\cdot", "\\times", "\\pm", "\\approx", "\\neq", "\\leq", "\\geq"]
    },
    {
      name: "Conjuntos",
      items: ["\\in", "\\notin", "\\subset", "\\subseteq", "\\cup", "\\cap", "\\emptyset", "\\mathbb{R}", "\\mathbb{C}", "\\mathbb{N}", "\\mathbb{Z}"]
    },
    {
      name: "Lógica",
      items: ["\\forall", "\\exists", "\\neg", "\\land", "\\lor", "\\implies", "\\iff", "\\equiv"]
    },
    {
      name: "Setas",
      items: ["\\to", "\\leftarrow", "\\rightarrow", "\\Rightarrow", "\\Leftarrow", "\\Leftrightarrow", "\\mapsto"]
    }
  ];

  const LATEX_COMMANDS = [
    "\\section{}", "\\subsection{}", "\\subsubsection{}", "\\paragraph{}",
    "\\textbf{}", "\\textit{}", "\\emph{}", "\\texttt{}", "\\textsc{}",
    "\\underline{}", "\\footnote{}", "\\label{}", "\\ref{}", "\\eqref{}",
    "\\cite{}", "\\input{}", "\\include{}", "\\includegraphics{}", "\\caption{}",
    "\\begin{equation}", "\\begin{align}", "\\begin{itemize}", "\\begin{enumerate}",
    "\\begin{figure}", "\\begin{table}", "\\begin{theorem}", "\\begin{proof}",
    "\\frac{}{}", "\\sqrt{}", "\\sum", "\\int", "\\alpha", "\\beta", "\\gamma",
    "\\theta", "\\lambda", "\\mu", "\\pi", "\\sigma", "\\omega", "\\infty"
  ];

  /* -------------------- STORAGE MANAGER (IndexedDB + Fallback) -------------------- */
  const StorageManager = {
    _dbPromise: null,
    _memProjects: new Map(),

    openDB() {
      if (this._dbPromise) return this._dbPromise;
      if (typeof indexedDB === "undefined") {
        return Promise.resolve(null);
      }
      this._dbPromise = new Promise((resolve) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains("projects")) {
              db.createObjectStore("projects", { keyPath: "id" });
            }
            if (!db.objectStoreNames.contains("snapshots")) {
              db.createObjectStore("snapshots", { keyPath: "id" });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      return this._dbPromise;
    },

    async getAllProjects() {
      const db = await this.openDB();
      if (!db) return Array.from(this._memProjects.values());
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readonly");
          const req = tx.objectStore("projects").getAll();
          req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
          req.onerror = () => resolve([]);
        } catch (_) {
          resolve([]);
        }
      });
    },

    async saveProject(project) {
      if (project && typeof projectRef === "function" && projectRef()) project.paper_ref ||= projectRef();
      if (!project || !project.id) return false;
      this._memProjects.set(project.id, JSON.parse(JSON.stringify(project)));
      const db = await this.openDB();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readwrite");
          tx.objectStore("projects").put(project);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    },

    async deleteProject(id) {
      this._memProjects.delete(id);
      const db = await this.openDB();
      if (!db) return true;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction("projects", "readwrite");
          tx.objectStore("projects").delete(id);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (_) {
          resolve(false);
        }
      });
    },

    loadPrefs() {
      try {
        if (typeof localStorage === "undefined") return { ...DEFAULT_PREFS };
        const raw = localStorage.getItem(PREFS_KEY);
        if (!raw) return { ...DEFAULT_PREFS };
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_PREFS,
          ...(parsed && typeof parsed === "object" ? parsed : {}),
          insertBarOpen: parsed?.insertBarOpen !== undefined ? !!parsed.insertBarOpen : false,
          wordWrap: parsed?.wordWrap !== undefined ? !!parsed.wordWrap : true,
          syncScroll: parsed?.syncScroll !== undefined ? !!parsed.syncScroll : true,
          paperLightMode: parsed?.paperLightMode !== undefined ? !!parsed.paperLightMode : true,
          splitRatio: typeof parsed?.splitRatio === "number" ? Math.min(80, Math.max(20, parsed.splitRatio)) : 50
        };
      } catch (_) {
        return { ...DEFAULT_PREFS };
      }
    },

    savePrefs(prefs) {
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
        }
      } catch (_) { /* ignora */ }
    }
  };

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

  /* -------------------- ÍCONES SVG DO EXPLORADOR -------------------- */
  function exFolderSvg() {
    return `<svg class="latex-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
      <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>
      <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
    </svg>`;
  }

  /* -------------------- OBJETO PRINCIPAL -------------------- */
  const prefs = StorageManager.loadPrefs();

  const LatexStudio = {
    state: {
      projects: [],
      activeProjectId: prefs.activeProjectId,
      viewMode: prefs.viewMode,
      splitRatio: prefs.splitRatio,
      insertBarOpen: prefs.insertBarOpen,
      wordWrap: prefs.wordWrap,
      syncScroll: prefs.syncScroll,
      paperLightMode: prefs.paperLightMode,
      engine: prefs.engine, // "instant" | "pdf"
      bridgeUrl: prefs.bridgeUrl,
      tocOpen: false,
      logOpen: false,
      configMenuOpen: false,
      exportMenuOpen: false,
      symbolPopoverOpen: false,
      findOpen: false,
      findQuery: "",
      replaceQuery: "",
      findRegex: false,
      findMatches: [],
      findIndex: -1,
      bridgeOnline: false,
      bridgeBusy: false,
      bridgeInfo: null,
      lastPdfBase64: "",
      lastJobId: "",
      pdfScale: 1.0,
      pdfPage: 1,
      pdfNumPages: 1,
      lastParse: null,
      diagnostics: [],
      rawLog: ""
    },
    explorer: {
      open: false,
      cwd: "",
      selected: null,   // { kind: "folder"|"file", id }
      renaming: null,   // { kind: "folder"|"file", id }
      dragging: null,
      ctxOpenedAt: 0,
      suppressClickUntil: 0,
      winStyle: null
    },
    _initialized: false,
    _saveTimer: null,
    _previewTimer: null,
    _scrollSyncLock: false,
    _lastViewPointerType: "mouse",
    _globalListenersAttached: false,
    _acItems: [],
    _acIndex: 0,
    _acRange: null,

    // Como salvar e abrir na pasta do computador (ver js/componentes/arquivos/disk-folders.js)
    arquivos: {
      async item(f, path) {
        const data = f.kind === "image" ? await (await fetch(f.content)).blob() : f.content || "";
        return { path, name: DiskFolders.safeName(baseOf(f.path)), data };
      },
      current() {
        const file = LatexStudio.getActiveFile();
        if (!file) throw new Error("Nenhum arquivo aberto no LaTeX Studio.");
        return this.item(file, []);
      },
      all() {
        const project = LatexStudio.getActiveProject(), { safeName, foldersOf } = DiskFolders;
        return Promise.all(project.files.map(f => this.item(f, [safeName(project.name), ...foldersOf(f.path).map(safeName)])));
      },
      open(file) {
        // No projeto dois arquivos não podem ter o mesmo caminho
        const used = new Set(LatexStudio.getActiveProject().files.map(f => f.path)), cwd = LatexStudio.explorer.cwd, ext = DiskFolders.extOf(file.name);
        let name = file.name;
        for (let n = 2; used.has(cwd ? `${cwd}/${name}` : name); n++) name = `${file.name.slice(0, file.name.length - ext.length)}-${n}${ext}`;
        return LatexStudio.handleImportFiles([name === file.name ? file : new File([file], name, { type: file.type })]);
      }
    },

    async leaveProject() {
      clearTimeout(this._previewTimer);
      await this.saveNow();
    },

    async saveNow() {
      if (!this._initialized) return;
      clearTimeout(this._saveTimer);
      const proj = this.getActiveProject();
      if (!proj) return;
      const ok = await StorageManager.saveProject(proj);
      this.setSaveStatus(ok ? "Salvo" : "Erro ao salvar", !ok);
    },

    enterProject() {
      this._initialized = false;
      this.state.projects = [];
      this.state.activeProjectId = null;
      this.state.lastPdfBase64 = "";
      this.state.lastParse = null;
      this.state.diagnostics = [];
      this.state.rawLog = "";
      this.explorer.cwd = "";
      this.explorer.selected = this.explorer.renaming = null;
    },

    async ensureInit() {
      if (this._initialized) return;
      this._initialized = true;
      let loaded = await StorageManager.getAllProjects();
      if (typeof projectRecords === "function") loaded = await projectRecords(loaded, (p) => StorageManager.saveProject(p));
      if (loaded && loaded.length) {
        this.state.projects = loaded;
        // Corrige automaticamente projetos de exemplo ja salvos sem \newtheorem{theorem}
        for (const p of this.state.projects) {
          let patched = false;
          for (const f of (p.files || [])) {
            if (
              f.kind === "tex" &&
              typeof f.content === "string" &&
              f.content.includes("\\begin{theorem}[Estabilidade]") &&
              !f.content.includes("\\newtheorem{theorem}") &&
              f.content.includes("\\usepackage{amsmath,amssymb,amsthm}")
            ) {
              f.content = f.content
                .replace("\\usepackage[brazil]{babel}", "\\usepackage[brazilian]{babel}")
                .replace("\\usepackage{amsmath,amssymb,amsthm}", "\\usepackage{amsmath,amssymb,amsthm}\n\\newtheorem{theorem}{Teorema}")
                .replace("Fase (°)", "Fase ($^\\circ$)");
              f.updatedAt = Date.now();
              patched = true;
            }
          }
          if (patched) await StorageManager.saveProject(p);
        }
      } else {
        const starter = createProject("Artigo_SBC_2026", "sbc");
        this.state.projects = [starter];
        await StorageManager.saveProject(starter);
      }
      if (!this.getActiveProject()) {
        this.state.activeProjectId = this.state.projects[0].id;
        this.persistPrefs();
      }
      this.checkBridgeHealth();
    },

    persistPrefs() {
      StorageManager.savePrefs({
        activeProjectId: this.state.activeProjectId,
        viewMode: this.state.viewMode,
        splitRatio: this.state.splitRatio,
        insertBarOpen: this.state.insertBarOpen,
        wordWrap: this.state.wordWrap,
        syncScroll: this.state.syncScroll,
        paperLightMode: this.state.paperLightMode,
        engine: this.state.engine,
        bridgeUrl: this.state.bridgeUrl,
        fontSize: 13
      });
    },

    getActiveProject() {
      return this.state.projects.find(p => p.id === this.state.activeProjectId) || this.state.projects[0] || null;
    },

    getActiveFile() {
      const proj = this.getActiveProject();
      if (!proj) return null;
      // "" = o usuário fechou todas as abas; não reabre nada sozinho.
      if (proj.activeFileId === "") return null;
      let f = proj.files.find(x => x.id === proj.activeFileId);
      if (!f) {
        f = proj.files.find(x => x.path === proj.entrypoint) || proj.files.find(x => x.kind !== "image") || proj.files[0] || null;
        if (f) proj.activeFileId = f.id;
      }
      return f;
    },

    setSaveStatus(text, isDirty = false) {
      const el = document.getElementById("latex-studio-save-status");
      if (!el) return;
      el.textContent = text;
      el.classList.toggle("dirty", isDirty);
    },

    scheduleSave() {
      const proj = this.getActiveProject();
      if (!proj) return;
      proj.updatedAt = Date.now();
      this.setSaveStatus("Salvando...", true);
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(async () => {
        const ok = await StorageManager.saveProject(proj);
        this.setSaveStatus(ok ? "Salvo" : "Erro ao salvar", !ok);
      }, 400);
    },

    /* -------------------- BRIDGE PDF REAL -------------------- */
    async checkBridgeHealth() {
      try {
        const ctrl = typeof AbortController === "function" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
        const res = await fetch(`${this.state.bridgeUrl}/health`, {
          cache: "no-store",
          signal: ctrl?.signal
        });
        if (timer) clearTimeout(timer);
        if (res.ok) {
          const data = await res.json();
          this.state.bridgeOnline = true;
          this.state.bridgeInfo = data;
        } else {
          this.state.bridgeOnline = false;
        }
      } catch (_) {
        this.state.bridgeOnline = false;
      }
      this.updateBridgeStatusUI();
    },

    // Offline: pede ao server/paperdash_server.py que ligue a bridge. Online: só reconfere.
    async startBridge() {
      if (this.state.bridgeStarting) return;
      await this.checkBridgeHealth();
      if (this.state.bridgeOnline) return;
      this.state.bridgeStarting = true;
      this.updateBridgeStatusUI();
      let asked = false;
      try {
        const res = await fetch("./api/bridge/latex/start", { method: "POST", headers: { "X-PaperDash": "1" } });
        asked = res.ok && (await res.json()).ok === true;
      } catch (_) { /* servidor comum, sem a rota */ }
      for (let i = 0; asked && i < 30 && !this.state.bridgeOnline; i++) {
        await new Promise(r => setTimeout(r, 500));
        await this.checkBridgeHealth();
      }
      this.state.bridgeStarting = false;
      this.updateBridgeStatusUI();
      if (!this.state.bridgeOnline && typeof showToast === "function") {
        showToast(asked
          ? "A bridge não respondeu. Rode server/start_latex_bridge para ver o erro."
          : "Para ligar por aqui, abra o PaperDash com server/start_paperdash.", "warning");
      }
    },

    updateBridgeStatusUI() {
      const el = document.getElementById("latex-studio-bridge-status");
      if (!el) return;
      el.classList.remove("on", "off", "busy");
      el.title = this.state.bridgeOnline ? "Clique para verificar a conexão" : "Ligar o servidor LaTeX";
      if (this.state.bridgeStarting) {
        el.classList.add("busy");
        el.innerHTML = `<span class="bridge-dot"></span><span>Ligando...</span>`;
      } else if (this.state.bridgeBusy) {
        el.classList.add("busy");
        el.innerHTML = `<span class="bridge-dot"></span><span>Compilando...</span>`;
      } else if (this.state.bridgeOnline) {
        el.classList.add("on");
        el.innerHTML = `<span class="bridge-dot"></span><span>Bridge conectada</span>`;
      } else {
        el.classList.add("off");
        el.innerHTML = `<span class="bridge-dot"></span><span>Ligar servidor</span>`;
      }
      const notice = document.getElementById("latex-studio-bridge-notice");
      if (notice) {
        notice.classList.toggle("open", this.state.engine === "pdf" && !this.state.bridgeOnline && !this.state.lastPdfBase64);
      }
    },

    async compile() {
      const proj = this.getActiveProject();
      if (!proj) return;
      if (this.state.engine === "instant") {
        this.renderInstantPreview(true);
        this.state.logOpen = true;
        this.renderLogDrawer();
        if (typeof showToast === "function") showToast("Preview instantâneo atualizado.", "info");
        return;
      }
      this.state.bridgeBusy = true;
      this.updateBridgeStatusUI();
      try {
        const res = await fetch(`${this.state.bridgeUrl}/compile`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            files: proj.files.map(f => ({ path: f.path, content: f.content, kind: f.kind })),
            entrypoint: proj.entrypoint,
            engine: proj.enginePreference || "pdflatex",
            bibTool: "bibtex",
            synctex: true
          })
        });
        const data = await res.json();
        this.state.bridgeOnline = true;
        this.state.diagnostics = Array.isArray(data.diagnostics) ? data.diagnostics : [];
        this.state.rawLog = data.rawLog || "";
        this.state.lastJobId = data.jobId || "";
        if (data.ok && data.pdfBase64) {
          this.state.lastPdfBase64 = data.pdfBase64;
          await this.renderPdfPreview();
          if (typeof showToast === "function") showToast(`PDF compilado em ${data.compileMs || 0} ms.`, "success");
        } else {
          this.state.logOpen = true;
          if (typeof showToast === "function") showToast("Falha na compilação. Verifique o log.", "error");
        }
      } catch (_) {
        this.state.bridgeOnline = false;
        this.state.rawLog = "Bridge local não conectada em " + this.state.bridgeUrl + ".\nExecute server/start_latex_bridge.sh ou .bat.";
        this.state.diagnostics = [{
          severity: "erro",
          file: proj.entrypoint,
          line: 1,
          message: `Bridge local indisponível em ${this.state.bridgeUrl}.`
        }];
        this.state.logOpen = true;
      } finally {
        this.state.bridgeBusy = false;
        this.updateBridgeStatusUI();
        this.renderLogDrawer();
        this.renderGutter();
      }
    },

    async renderPdfPreview() {
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      if (!host || !this.state.lastPdfBase64) return;
      if (!root.pdfjsLib && typeof loadPdfViewerModule === "function") {
        try { await loadPdfViewerModule(); } catch (_) { /* fallback */ }
      }
      if (!root.pdfjsLib) {
        host.innerHTML = `<div class="latex-studio-pdf-fallback">PDF compilado com sucesso. Use <strong>Exportar → PDF</strong> para baixar.</div>`;
        return;
      }
      try {
        const bytes = dataUrlToBytes(`data:application/pdf;base64,${this.state.lastPdfBase64}`);
        const pdf = await root.pdfjsLib.getDocument({ data: bytes }).promise;
        this.state.pdfNumPages = pdf.numPages;
        this.state.pdfPage = Math.max(1, Math.min(this.state.pdfPage, pdf.numPages));
        const page = await pdf.getPage(this.state.pdfPage);
        // 100% = largura ajustada ao painel (limitada a 1.3x da página); o zoom multiplica essa base.
        const baseWidth = page.getViewport({ scale: 1 }).width;
        const fitWidth = Math.min(baseWidth * 1.3, host.clientWidth || baseWidth * 1.3);
        const cssWidth = fitWidth * (this.state.pdfScale || 1);
        const vp = page.getViewport({ scale: (cssWidth / baseWidth) * (root.devicePixelRatio || 1) });
        const canvas = document.createElement("canvas");
        canvas.width = vp.width;
        canvas.height = vp.height;
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = "auto";
        canvas.dataset.fitWidth = fitWidth;
        canvas.dataset.baseWidth = baseWidth;
        this._pdfDoc = pdf;
        const token = this._pdfRenderToken = (this._pdfRenderToken || 0) + 1;
        await page.render({ canvasContext: canvas.getContext("2d"), viewport: vp }).promise;
        if (token !== this._pdfRenderToken) return; // um zoom mais recente já está renderizando
        host.innerHTML = "";
        host.appendChild(canvas);
        const pgInfo = document.getElementById("latex-studio-pdf-page-info");
        if (pgInfo) pgInfo.textContent = `/ ${this.state.pdfNumPages}`;
        const pgInput = document.getElementById("latex-studio-pdf-page-input");
        if (pgInput) { pgInput.max = this.state.pdfNumPages; pgInput.value = this.state.pdfPage; }
      } catch (err) {
        host.innerHTML = `<div class="latex-studio-pdf-fallback">Erro ao exibir PDF: ${escHtml(err?.message || err)}</div>`;
      }
    },

    // Redimensiona o canvas na hora e re-renderiza (nítido) quando o zoom para.
    // `anchor` ({x, y} do mouse) mantém o ponto sob o cursor parado.
    updatePdfZoomLabel() {
      const btn = document.getElementById("latex-studio-pdf-zoom-btn");
      if (!btn) return;
      const fit = this.state.pdfScale === 1;
      btn.textContent = `${Math.round(this.state.pdfScale * 100)}%`;
      btn.className = "h-7 px-1.5 inline-flex items-center justify-center rounded-lg text-[11px] font-medium tabular-nums transition " +
        (fit ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800");
    },

    goToPdfPage(page) {
      this.state.pdfPage = Math.max(1, Math.min(this.state.pdfNumPages || 1, page || 1));
      const input = document.getElementById("latex-studio-pdf-page-input");
      if (input) input.value = this.state.pdfPage;
      this.renderPdfPreview();
    },

    /* -------------------- SINCRONIA PDF <-> CÓDIGO -------------------- */
    async synctex(body) {
      if (!this.state.lastJobId) return null;
      try {
        const res = await fetch(`${this.state.bridgeUrl}/synctex`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jobId: this.state.lastJobId, ...body })
        });
        const data = await res.json();
        return data.ok ? data : null;
      } catch (_) { return null; }
    },

    // Comparação sem acentos: o pdflatex costuma extrair "á" como "´a".
    syncNorm(text) {
      return String(text || "").replace(/[´`^~¨¸ˆ˜]/g, "").normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "").replace(/ı/g, "i").toLowerCase();
    },

    // Palavras de uma página com suas caixas (em pontos, origem no topo).
    async pdfPageWords(pageNo) {
      const page = await this._pdfDoc.getPage(pageNo);
      const vp = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      const measure = document.createElement("canvas").getContext("2d");
      measure.font = "100px serif";
      const lines = [];
      content.items.filter(it => it.str).forEach(it => {
        const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
        const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
        let line = lines.find(l => Math.abs(l.y - y) < 2.5);
        if (!line) lines.push(line = { y, items: [] });
        line.items.push({ str: it.str, x, width: it.width, size });
      });
      const words = [];
      lines.forEach(line => {
        let text = "";
        const chars = [];
        let end = null;
        line.items.sort((a, b) => a.x - b.x).forEach(it => {
          if (end != null && it.x - end > it.size * 0.18) { text += " "; chars.push(null); }
          const total = measure.measureText(it.str).width || 1;
          let done = "";
          for (const ch of it.str) {
            const x0 = it.x + it.width * (measure.measureText(done).width / total);
            done += ch;
            const x1 = it.x + it.width * (measure.measureText(done).width / total);
            for (let k = 0; k < ch.length; k++) chars.push({ x0, x1, size: it.size });
            text += ch;
          }
          end = it.x + it.width;
        });
        const re = /[\p{L}\p{N}\p{M}´`^~¨¸ˆ˜]+/gu;
        let m;
        while ((m = re.exec(text))) {
          const first = chars[m.index], last = chars[m.index + m[0].length - 1];
          const norm = this.syncNorm(m[0]);
          if (first && last && norm) {
            words.push({ norm, page: pageNo, x0: first.x0, x1: last.x1, y: line.y, size: first.size });
          }
        }
      });
      return words;
    },

    // Duplo clique no PDF: seleciona a palavra correspondente no código.
    async syncPdfToSource(canvas, clientX, clientY) {
      if (!this._pdfDoc) return;
      const rect = canvas.getBoundingClientRect();
      const k = Number(canvas.dataset.baseWidth) / rect.width;
      const x = (clientX - rect.left) * k;
      const y = (clientY - rect.top) * k;
      const pageNo = this.state.pdfPage;
      const words = await this.pdfPageWords(pageNo);
      const word = words.find(w => x >= w.x0 - 1 && x <= w.x1 + 1 && y >= w.y - w.size && y <= w.y + w.size * 0.3);
      if (!word) return;
      const hit = await this.synctex({ mode: "inverse", page: pageNo, x, y });
      const proj = this.getActiveProject();
      if (!proj) return;
      const texts = proj.files.filter(f => f.kind !== "image");
      const hitPath = hit ? normalizePath(hit.file) : "";
      const hitFile = hit && texts.find(f => hitPath === normalizePath(f.path) || hitPath.endsWith(`/${normalizePath(f.path)}`));
      let best = null;
      texts.forEach(f => {
        (f.content || "").split("\n").forEach((line, idx) => {
          const re = /[\p{L}\p{N}\p{M}]+/gu;
          let m;
          while ((m = re.exec(line))) {
            if (this.syncNorm(m[0]) !== word.norm) continue;
            // Perto da linha do SyncTeX vence; comandos (\palavra) só em último caso.
            const score = (f === hitFile ? Math.abs(idx + 1 - hit.line) : 100000 + idx)
              + (line[m.index - 1] === "\\" ? 0.5 : 0);
            if (!best || score < best.score) best = { score, file: f, line: idx, col: m.index, len: m[0].length };
          }
        });
      });
      if (best) this.selectInEditor(best.file, best.line, best.col, best.len);
      else if (hitFile) this.jumpToFileLine(hitFile.path, hit.line);
      else if (typeof showToast === "function") showToast("Não achei essa palavra no código.", "info");
    },

    selectInEditor(file, lineIdx, col, len) {
      if (this.state.viewMode === "preview") this.setViewMode("split");
      this.openFileTab(file.id);
      requestAnimationFrame(() => {
        const ta = document.getElementById("latex-studio-textarea");
        const hl = document.getElementById("latex-studio-highlight");
        if (!ta || !hl) return;
        const lines = ta.value.split("\n");
        const pos = lines.slice(0, lineIdx).reduce((n, l) => n + l.length + 1, 0) + col;
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(pos, pos + len);
        // altura real no <pre>, que acompanha a quebra de linha
        const walker = document.createTreeWalker(hl, NodeFilter.SHOW_TEXT);
        let node, seen = 0;
        while ((node = walker.nextNode())) {
          if (seen + node.length > pos) {
            const range = document.createRange();
            range.setStart(node, pos - seen);
            range.setEnd(node, pos - seen + 1);
            ta.scrollTop = Math.max(0, hl.scrollTop + range.getBoundingClientRect().top - hl.getBoundingClientRect().top - ta.clientHeight / 2);
            break;
          }
          seen += node.length;
        }
        this.syncEditorScroll(ta);
        this.updateCursorStats(ta);
      });
    },

    // Triplo clique no código: mostra a palavra no PDF.
    async syncSourceToPdf(offset) {
      const ta = document.getElementById("latex-studio-textarea");
      const file = this.getActiveFile();
      if (!ta || !file || this.state.engine !== "pdf") return;
      if (!this._pdfDoc || !this.state.lastPdfBase64) {
        if (typeof showToast === "function") showToast("Compile o PDF antes de localizar palavras.", "info");
        return;
      }
      const text = ta.value;
      const isWord = (c) => /[\p{L}\p{N}\p{M}]/u.test(c || "");
      let a = offset, b = offset;
      while (a > 0 && isWord(text[a - 1])) a--;
      while (isWord(text[b])) b++;
      if (a === b) return;
      ta.setSelectionRange(a, b);
      const norm = this.syncNorm(text.slice(a, b));
      const before = text.slice(0, a).split("\n");
      const hit = await this.synctex({ mode: "forward", file: file.path, line: before.length, col: before[before.length - 1].length + 1 });
      const pages = Array.from({ length: this._pdfDoc.numPages }, (_, i) => i + 1);
      if (hit) pages.sort((p, q) => Math.abs(p - hit.page) - Math.abs(q - hit.page));
      let target = null;
      for (const pageNo of pages) {
        const found = (await this.pdfPageWords(pageNo)).filter(w => w.norm === norm);
        if (hit) found.sort((u, v) => Math.abs(u.y - hit.y) - Math.abs(v.y - hit.y));
        if (found.length) { target = found[0]; break; }
      }
      if (!target) {
        if (typeof showToast === "function") showToast("Essa palavra não aparece no PDF. Recompile se o texto mudou.", "info");
        return;
      }
      if (this.state.viewMode === "editor") this.setViewMode("split");
      this.state.pdfPage = target.page;
      await this.renderPdfPreview();
      this.flashPdfWord(target);
    },

    flashPdfWord(word) {
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      const scroller = document.getElementById("latex-studio-paper-scroll");
      const canvas = host?.querySelector("canvas");
      if (!canvas || !scroller) return;
      const k = canvas.getBoundingClientRect().width / Number(canvas.dataset.baseWidth);
      const mark = document.createElement("div");
      mark.className = "latex-studio-sync-mark";
      mark.style.cssText = `left:${canvas.offsetLeft + word.x0 * k - 2}px;top:${canvas.offsetTop + (word.y - word.size * 0.85) * k}px;width:${(word.x1 - word.x0) * k + 4}px;height:${word.size * 1.1 * k}px`;
      host.appendChild(mark);
      const m = mark.getBoundingClientRect(), view = scroller.getBoundingClientRect(), h = host.getBoundingClientRect();
      scroller.scrollTop += m.top - view.top - view.height / 2;
      host.scrollLeft += m.left - h.left - h.width / 2;
      setTimeout(() => mark.remove(), 2500);
    },

    bindSync() {
      document.getElementById("latex-studio-paper-scroll")?.addEventListener("dblclick", (ev) => {
        const canvas = ev.target.closest?.("#latex-studio-pdf-canvas-wrap canvas");
        if (!canvas) return;
        ev.preventDefault();
        window.getSelection()?.removeAllRanges();
        this.syncPdfToSource(canvas, ev.clientX, ev.clientY);
      });
      document.getElementById("latex-studio-textarea")?.addEventListener("click", (ev) => {
        if (ev.detail !== 3) return;
        this.syncSourceToPdf(this.textOffsetAt(ev.clientX, ev.clientY));
      });
    },

    setPdfZoom(scale, anchor) {
      this.state.pdfScale = Math.max(0.5, Math.min(3, +scale.toFixed(2)));
      this.updatePdfZoomLabel();
      const host = document.getElementById("latex-studio-pdf-canvas-wrap");
      const scroller = document.getElementById("latex-studio-paper-scroll");
      const canvas = host?.querySelector("canvas");
      if (canvas) {
        const before = canvas.getBoundingClientRect();
        canvas.style.width = `${canvas.dataset.fitWidth * this.state.pdfScale}px`;
        if (anchor && before.width) {
          const after = canvas.getBoundingClientRect();
          const k = after.width / before.width;
          host.scrollLeft += after.left + (anchor.x - before.left) * k - anchor.x;
          if (scroller) scroller.scrollTop += after.top + (anchor.y - before.top) * k - anchor.y;
        }
      }
      clearTimeout(this._pdfZoomTimer);
      this._pdfZoomTimer = setTimeout(() => this.renderPdfPreview(), 150);
    },

    togglePreviewHead() {
      document.getElementById("latex-studio-preview-pane")?.classList.toggle("head-collapsed");
    },

    setEngine(engine) {
      if (engine !== "instant" && engine !== "pdf") return;
      this.state.engine = engine;
      this.persistPrefs();
      document.querySelectorAll("[data-lx-engine]").forEach(btn => {
        const act = btn.dataset.lxEngine === engine;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-pressed", String(act));
      });
      const sheet = document.getElementById("latex-studio-sheet");
      const pdfWrap = document.getElementById("latex-studio-pdf-wrap");
      if (sheet) sheet.classList.toggle("hidden", engine !== "instant");
      if (pdfWrap) pdfWrap.classList.toggle("hidden", engine !== "pdf");
      document.getElementById("latex-studio-pdf-toolbar")?.classList.toggle("hidden", engine !== "pdf");
      this.updateBridgeStatusUI();
      if (engine === "pdf") {
        this.checkBridgeHealth();
        if (this.state.lastPdfBase64) this.renderPdfPreview();
      } else {
        this.renderInstantPreview(false);
      }
    },

    /* -------------------- RENDER INSTANTÂNEO (FOLHA A4) -------------------- */
    schedulePreview() {
      clearTimeout(this._previewTimer);
      this._previewTimer = setTimeout(() => {
        if (this.state.engine === "instant") this.renderInstantPreview(false);
      }, 250);
    },

    renderInstantPreview(forceDiag) {
      const proj = this.getActiveProject();
      const sheet = document.getElementById("latex-studio-sheet");
      if (!proj || !sheet) return;
      const parsed = parseLatexProject(proj);
      this.state.lastParse = parsed;
      if (this.state.engine === "instant" || forceDiag) {
        this.state.diagnostics = parsed.diagnostics;
      }
      sheet.innerHTML = parsed.html;
      sheet.classList.toggle("dark", !this.state.paperLightMode);
      sheet.querySelectorAll("[data-lx-ref]").forEach(a => {
        a.addEventListener("click", (ev) => {
          ev.preventDefault();
          const key = a.dataset.lxRef;
          const target = sheet.querySelector(`#lx-lbl-${CSS.escape ? CSS.escape(key) : key}`);
          if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      });
      this.renderToc();
      this.renderGutter();
      this.renderLogDrawer();
    },

    /* -------------------- EDITOR -------------------- */
    syncEditorVisuals() {
      const ta = document.getElementById("latex-studio-textarea");
      const hl = document.getElementById("latex-studio-highlight");
      const file = this.getActiveFile();
      if (!ta || !hl) return;
      hl.innerHTML = highlightLatex(ta.value, file?.kind || "tex");
      this.renderGutter();
      this.syncEditorScroll(ta);
      this.updateCursorStats(ta);
    },

    renderGutter() {
      const gutter = document.getElementById("latex-studio-gutter");
      const ta = document.getElementById("latex-studio-textarea");
      const file = this.getActiveFile();
      if (!gutter || !ta) return;
      const total = ta.value.split("\n").length;
      const curPath = file ? normalizePath(file.path) : "";
      const diagByLine = new Map();
      (this.state.diagnostics || []).forEach(d => {
        if (normalizePath(d.file) === curPath) {
          const prev = diagByLine.get(d.line);
          if (!prev || d.severity === "erro") diagByLine.set(d.line, d.severity);
        }
      });
      let out = "";
      for (let i = 1; i <= total; i++) {
        const sev = diagByLine.get(i);
        const cls = sev === "erro" ? " is-err" : (sev === "aviso" ? " is-warn" : "");
        out += `<div class="latex-studio-gutter-line${cls}">${i}</div>`;
      }
      gutter.innerHTML = out;
      this.sizeGutterLines();
    },

    // Com quebra de linha, cada número precisa ter a altura que a sua linha ocupa.
    sizeGutterLines() {
      const gutter = document.getElementById("latex-studio-gutter");
      const ta = document.getElementById("latex-studio-textarea");
      const wrapped = document.getElementById("latex-studio-editor-wrap")?.classList.contains("wrapped");
      if (!gutter || !ta || !wrapped || !ta.clientWidth) return;
      const mirror = document.createElement("div");
      const style = getComputedStyle(ta);
      ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "tabSize",
        "paddingLeft", "paddingRight", "whiteSpace", "overflowWrap", "wordBreak"].forEach(k => { mirror.style[k] = style[k]; });
      Object.assign(mirror.style, { position: "absolute", visibility: "hidden", top: "0", left: "0", boxSizing: "border-box", width: `${ta.clientWidth}px` });
      ta.value.split("\n").forEach(line => {
        const row = document.createElement("div");
        row.textContent = line || "\u200b";
        mirror.appendChild(row);
      });
      ta.parentElement.appendChild(mirror);
      const heights = Array.from(mirror.children, row => row.getBoundingClientRect().height);
      mirror.remove();
      heights.forEach((h, i) => { if (gutter.children[i]) gutter.children[i].style.height = `${h}px`; });
      gutter.scrollTop = ta.scrollTop;
    },

    // A largura do editor muda (divisória, janela, menu): as quebras mudam junto.
    bindGutterResize() {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || typeof ResizeObserver !== "function") return;
      this._gutterObserver?.disconnect();
      let width = 0;
      this._gutterObserver = new ResizeObserver(() => {
        if (ta.clientWidth === width) return;
        width = ta.clientWidth;
        this.renderGutter();
      });
      this._gutterObserver.observe(ta);
    },

    syncEditorScroll(ta) {
      const hl = document.getElementById("latex-studio-highlight");
      const gutter = document.getElementById("latex-studio-gutter");
      if (hl) { hl.scrollTop = ta.scrollTop; hl.scrollLeft = ta.scrollLeft; }
      if (gutter) gutter.scrollTop = ta.scrollTop;
      if (this.state.syncScroll && this.state.engine === "instant" && !this._scrollSyncLock) {
        const ps = document.getElementById("latex-studio-paper-scroll");
        if (ps) {
          const maxO = ta.scrollHeight - ta.clientHeight;
          const maxD = ps.scrollHeight - ps.clientHeight;
          if (maxO > 0 && maxD > 0) {
            this._scrollSyncLock = true;
            ps.scrollTop = (ta.scrollTop / maxO) * maxD;
            requestAnimationFrame(() => { this._scrollSyncLock = false; });
          }
        }
      }
    },

    updateCursorStats(ta) {
      const el = document.getElementById("latex-studio-stats");
      if (!el || !ta) return;
      const val = ta.value || "";
      const before = val.slice(0, ta.selectionStart || 0);
      const lines = before.split("\n");
      const ln = lines.length;
      const col = lines[lines.length - 1].length + 1;
      const totalLines = val.split("\n").length;
      const words = (val.trim().match(/\S+/g) || []).length;
      el.textContent = `Ln ${ln}, Col ${col} · ${totalLines} linhas · ${words} palavras · ${val.length} caracteres`;
    },

    onEditorInput(ta) {
      const file = this.getActiveFile();
      if (file) {
        file.content = ta.value;
        file.updatedAt = Date.now();
      }
      this.syncEditorVisuals();
      this.schedulePreview();
      this.scheduleSave();
      this.updateAutocomplete(ta);
      if (this.state.findOpen) this.updateFindMatches();
    },

    onEditorKeyDown(e, ta) {
      if (this._acItems.length) {
        if (e.key === "ArrowDown") { e.preventDefault(); this._acIndex = (this._acIndex + 1) % this._acItems.length; this.renderAutocompleteMenu(); return; }
        if (e.key === "ArrowUp") { e.preventDefault(); this._acIndex = (this._acIndex - 1 + this._acItems.length) % this._acItems.length; this.renderAutocompleteMenu(); return; }
        if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); this.applyAutocomplete(this._acItems[this._acIndex]); return; }
        if (e.key === "Escape") { this.closeAutocomplete(); return; }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key === "Enter") { e.preventDefault(); this.compile(); return; }
      if (mod && !e.shiftKey) {
        const k = e.key.toLowerCase();
        if (k === "b") { e.preventDefault(); this.wrapSelection("\\textbf{", "}", "texto"); return; }
        if (k === "i") { e.preventDefault(); this.wrapSelection("\\textit{", "}", "texto"); return; }
        if (k === "m") { e.preventDefault(); this.wrapSelection("$", "$", "x"); return; }
        if (k === "f") { e.preventDefault(); this.toggleFindBar(true); return; }
        if (k === "s") {
          e.preventDefault();
          StorageManager.saveProject(this.getActiveProject()).then(() => {
            this.setSaveStatus("Salvo", false);
            if (typeof showToast === "function") showToast("Projeto salvo.", "success");
          });
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        this.handleIndent(ta, e.shiftKey);
        return;
      }

      // Auto-fechamento de \begin{nome} ao apertar Enter
      if (e.key === "Enter" && !mod) {
        const pos = ta.selectionStart;
        const lineStart = ta.value.lastIndexOf("\n", pos - 1) + 1;
        const curLine = ta.value.slice(lineStart, pos);
        const bm = /\\begin\s*\{([a-zA-Z*]+)\}\s*$/.exec(curLine);
        if (bm && !ta.value.slice(pos, pos + 60).includes(`\\end{${bm[1]}}`)) {
          e.preventDefault();
          const insert = `\n  \n\\end{${bm[1]}}`;
          ta.setRangeText(insert, pos, ta.selectionEnd, "end");
          ta.setSelectionRange(pos + 3, pos + 3);
          this.onEditorInput(ta);
          return;
        }
      }

      // Auto-fechamento de pares { } [ ] $ $
      const pairs = { "{": "}", "[": "]", "$": "$" };
      if (!mod && !e.altKey && pairs[e.key] && ta.selectionStart === ta.selectionEnd) {
        const pos = ta.selectionStart;
        if (e.key === "$" && ta.value[pos] === "$") return;
        e.preventDefault();
        ta.setRangeText(e.key + pairs[e.key], pos, pos, "end");
        ta.setSelectionRange(pos + 1, pos + 1);
        this.onEditorInput(ta);
      }
    },

    handleIndent(ta, outdent) {
      const val = ta.value;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const lineStart = val.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const nl = val.indexOf("\n", end);
      const blockEnd = nl === -1 ? val.length : nl;
      const lines = val.slice(lineStart, blockEnd).split("\n").map(l =>
        outdent ? l.replace(/^ {1,2}/, "") : "  " + l
      ).join("\n");
      ta.setRangeText(lines, lineStart, blockEnd, "end");
      this.onEditorInput(ta);
    },

    wrapSelection(before, after, placeholder = "") {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta) return;
      const ini = ta.selectionStart, fim = ta.selectionEnd;
      const inner = ta.value.slice(ini, fim) || placeholder;
      ta.setRangeText(before + inner + after, ini, fim, "end");
      ta.setSelectionRange(ini + before.length, ini + before.length + inner.length);
      ta.focus();
      this.onEditorInput(ta);
    },

    insertSnippet(text, cursorOffset = null) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta) return;
      const ini = ta.selectionStart, fim = ta.selectionEnd;
      ta.setRangeText(text, ini, fim, "end");
      const pos = cursorOffset != null ? ini + cursorOffset : ini + text.length;
      ta.setSelectionRange(pos, pos);
      ta.focus();
      this.onEditorInput(ta);
    },

    /* -------------------- AUTOCOMPLETE (\, \cite, \ref) -------------------- */
    updateAutocomplete(ta) {
      const pos = ta.selectionStart;
      const before = ta.value.slice(0, pos);
      const citeM = /\\cite(?:p|t)?\s*\{([^},]*)$/.exec(before);
      const refM = /\\(?:eq)?ref\s*\{([^}]*)$/.exec(before);
      const cmdM = /(\\[a-zA-Z]*)$/.exec(before);

      const imgM = /\\includegraphics\s*(?:\[[^\]]*\])?\s*\{([^}]*)$/.exec(before);

      if (imgM) {
        const q = imgM[1].toLowerCase();
        const paths = (this.getActiveProject()?.files || []).filter(f => f.kind === "image").map(f => normalizePath(f.path));
        this._acItems = paths.filter(x => x.toLowerCase().includes(q)).slice(0, 8);
        this._acRange = [pos - imgM[1].length, pos];
      } else if (citeM) {
        const q = citeM[1].toLowerCase();
        const keys = Object.keys(this.state.lastParse?.bibMap || {}).filter(k => k.toLowerCase().includes(q));
        this._acItems = keys.slice(0, 8);
        this._acRange = [pos - citeM[1].length, pos];
      } else if (refM) {
        const q = refM[1].toLowerCase();
        const keys = Object.keys(this.state.lastParse?.labels || {}).filter(k => k.toLowerCase().includes(q));
        this._acItems = keys.slice(0, 8);
        this._acRange = [pos - refM[1].length, pos];
      } else if (cmdM && cmdM[1].length >= 2) {
        const q = cmdM[1].toLowerCase();
        this._acItems = LATEX_COMMANDS.filter(c => c.toLowerCase().startsWith(q)).slice(0, 8);
        this._acRange = [pos - cmdM[1].length, pos];
      } else {
        this.closeAutocomplete();
        return;
      }
      this._acIndex = 0;
      this.renderAutocompleteMenu();
    },

    renderAutocompleteMenu() {
      const el = document.getElementById("latex-studio-ac-menu");
      if (!el) return;
      if (!this._acItems.length) { el.classList.add("hidden"); return; }
      el.classList.remove("hidden");
      el.innerHTML = this._acItems.map((it, idx) =>
        `<button type="button" class="latex-studio-ac-item${idx === this._acIndex ? " active" : ""}" data-ac-idx="${idx}">${escHtml(it)}</button>`
      ).join("");
      el.querySelectorAll("[data-ac-idx]").forEach(btn => {
        btn.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          this.applyAutocomplete(this._acItems[Number(btn.dataset.acIdx)]);
        });
      });
    },

    applyAutocomplete(item) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || !item || !this._acRange) return;
      const [s, e] = this._acRange;
      ta.setRangeText(item, s, e, "end");
      const braceIdx = item.indexOf("{}");
      const pos = braceIdx >= 0 ? s + braceIdx + 1 : s + item.length;
      ta.setSelectionRange(pos, pos);
      this.closeAutocomplete();
      this.onEditorInput(ta);
    },

    closeAutocomplete() {
      this._acItems = [];
      this._acRange = null;
      const el = document.getElementById("latex-studio-ac-menu");
      if (el) el.classList.add("hidden");
    },

    /* -------------------- LOCALIZAR E SUBSTITUIR -------------------- */
    toggleFindBar(force) {
      this.state.findOpen = typeof force === "boolean" ? force : !this.state.findOpen;
      const bar = document.getElementById("latex-studio-find-bar");
      if (bar) bar.classList.toggle("open", this.state.findOpen);
      if (this.state.findOpen) {
        requestAnimationFrame(() => {
          const inp = document.getElementById("latex-studio-find-input");
          if (inp) { inp.focus(); inp.select(); this.updateFindMatches(); }
        });
      }
    },

    updateFindMatches() {
      const ta = document.getElementById("latex-studio-textarea");
      const countEl = document.getElementById("latex-studio-find-count");
      this.state.findMatches = [];
      const q = this.state.findQuery;
      if (!ta || !q) {
        this.state.findIndex = -1;
        if (countEl) countEl.textContent = "0/0";
        return;
      }
      try {
        const re = this.state.findRegex
          ? new RegExp(q, "gi")
          : new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
        let m;
        while ((m = re.exec(ta.value)) !== null) {
          this.state.findMatches.push([m.index, m.index + m[0].length]);
          if (m[0].length === 0) re.lastIndex++;
        }
      } catch (_) {
        // regex inválida
      }
      this.state.findIndex = this.state.findMatches.length ? 0 : -1;
      if (countEl) countEl.textContent = `${this.state.findIndex + 1}/${this.state.findMatches.length}`;
    },

    stepFind(dir = 1) {
      const ta = document.getElementById("latex-studio-textarea");
      const list = this.state.findMatches;
      if (!ta || !list.length) return;
      this.state.findIndex = (this.state.findIndex + dir + list.length) % list.length;
      const [s, e] = list[this.state.findIndex];
      ta.focus();
      ta.setSelectionRange(s, e);
      const countEl = document.getElementById("latex-studio-find-count");
      if (countEl) countEl.textContent = `${this.state.findIndex + 1}/${list.length}`;
    },

    replaceMatch(all = false) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || !this.state.findQuery) return;
      if (all) {
        try {
          const re = this.state.findRegex
            ? new RegExp(this.state.findQuery, "gi")
            : new RegExp(this.state.findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
          ta.value = ta.value.replace(re, this.state.replaceQuery || "");
          this.onEditorInput(ta);
          this.updateFindMatches();
        } catch (_) { /* regex inválida */ }
        return;
      }
      const pair = this.state.findMatches[this.state.findIndex];
      if (!pair) return;
      ta.setRangeText(this.state.replaceQuery || "", pair[0], pair[1], "end");
      this.onEditorInput(ta);
      this.updateFindMatches();
    },

    /* -------------------- SUMÁRIO & LOG -------------------- */
    renderToc() {
      const list = document.getElementById("latex-studio-toc-list");
      if (!list) return;
      const toc = this.state.lastParse?.toc || [];
      if (!toc.length) {
        list.innerHTML = `<p class="latex-studio-toc-empty">Nenhuma seção encontrada ainda. Use \\section{...}.</p>`;
        return;
      }
      const entryPath = normalizePath(this.getActiveProject()?.entrypoint || "main.tex");
      list.innerHTML = toc.map((t, i) => `
        <button type="button" class="latex-studio-toc-item lvl${t.level}"
          onclick="LatexStudio.jumpToToc(${i})"
          title="${escHtml(t.num + " " + t.title)} (${escHtml(t.filePath)}:${t.line})">
          <span class="latex-studio-toc-badge" aria-hidden="true">${escHtml(t.num)}</span>
          <span class="latex-studio-toc-label">${escHtml(t.title)}</span>
          ${normalizePath(t.filePath) !== entryPath ? `<span class="latex-studio-toc-file">${escHtml(baseOf(t.filePath))}</span>` : ""}
        </button>
      `).join("");
    },

    jumpToToc(idx) {
      const item = this.state.lastParse?.toc?.[idx];
      if (!item) return;
      this.jumpToFileLine(item.filePath, item.line);
      const sheet = document.getElementById("latex-studio-sheet");
      const anchor = sheet?.querySelector(`#${item.anchorId}`);
      if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
    },

    jumpToFileLine(filePath, lineNo) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const target = proj.files.find(f => normalizePath(f.path) === normalizePath(filePath));
      if (!target || target.kind === "image") return;
      this.openFileTab(target.id);
      requestAnimationFrame(() => {
        const ta = document.getElementById("latex-studio-textarea");
        if (!ta) return;
        const lines = ta.value.split("\n");
        let pos = 0;
        for (let i = 0; i < Math.max(0, lineNo - 1) && i < lines.length; i++) pos += lines[i].length + 1;
        ta.focus();
        ta.setSelectionRange(pos, pos + (lines[lineNo - 1]?.length || 0));
        ta.scrollTop = Math.max(0, (lineNo - 3) * 21.5);
        this.syncEditorScroll(ta);
        this.updateCursorStats(ta);
      });
    },

    renderLogDrawer() {
      const drawer = document.getElementById("latex-studio-log-drawer");
      const sum = document.getElementById("latex-studio-log-summary");
      const body = document.getElementById("latex-studio-log-body");
      if (!drawer || !body || !sum) return;
      drawer.classList.toggle("open", this.state.logOpen);
      const diags = this.state.diagnostics || [];
      const nErr = diags.filter(d => d.severity === "erro").length;
      const nWarn = diags.filter(d => d.severity === "aviso").length;
      sum.innerHTML = `<span class="${nErr ? "n-erro" : "n-ok"}">${nErr} erro(s)</span> · <span class="${nWarn ? "n-warn" : ""}">${nWarn} aviso(s)</span>`;
      const diagHtml = diags.map((d, i) => `
        <button type="button" class="latex-studio-diag" onclick="LatexStudio.jumpToDiag(${i})">
          <span class="sev ${d.severity}">${escHtml(d.severity)}</span>
          <span class="where">${escHtml(d.file)}:${d.line}</span>
          <span class="msg">${escHtml(d.message)}</span>
        </button>
      `).join("");
      const rawHtml = this.state.rawLog
        ? `<div class="latex-studio-log-line">${escHtml(this.state.rawLog.slice(-4000))}</div>`
        : (!diags.length ? `<div class="latex-studio-log-line cmd">Nenhum erro ou aviso estrutural encontrado.</div>` : "");
      body.innerHTML = diagHtml + rawHtml;
    },

    jumpToDiag(idx) {
      const d = this.state.diagnostics?.[idx];
      if (!d) return;
      this.jumpToFileLine(d.file, d.line || 1);
    },

    /* -------------------- ABAS DE ARQUIVOS -------------------- */
    openFileTab(fileId) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const file = proj.files.find(f => f.id === fileId);
      if (!file || file.kind === "image") return;
      if (!Array.isArray(proj.openFileIds)) proj.openFileIds = [];
      if (!proj.openFileIds.includes(fileId)) proj.openFileIds.push(fileId);
      proj.activeFileId = fileId;
      this.scheduleSave();
      this.renderFileTabs();
      const ta = document.getElementById("latex-studio-textarea");
      if (ta) {
        ta.value = file.content || "";
        ta.scrollTop = 0;
        this.syncEditorVisuals();
      }
      if (this.explorer.open) this.renderExplorer();
    },

    closeFileTab(fileId, ev) {
      if (ev) ev.stopPropagation();
      const proj = this.getActiveProject();
      if (!proj || !Array.isArray(proj.openFileIds)) return;
      const idx = proj.openFileIds.indexOf(fileId);
      if (idx < 0) return;
      proj.openFileIds.splice(idx, 1);
      if (proj.activeFileId === fileId) {
        const nextId = proj.openFileIds[Math.max(0, idx - 1)] || null;
        proj.activeFileId = nextId || "";
        const nextFile = proj.files.find(f => f.id === nextId);
        const ta = document.getElementById("latex-studio-textarea");
        if (ta) { ta.value = nextFile?.content || ""; this.syncEditorVisuals(); }
      }
      this.scheduleSave();
      this.renderFileTabs();
      if (this.explorer.open) this.renderExplorer();
    },

    renderFileTabs() {
      const host = document.getElementById("latex-studio-file-tabs");
      const proj = this.getActiveProject();
      if (!host || !proj) return;
      if (!Array.isArray(proj.openFileIds) || !proj.openFileIds.length) {
        const first = this.getActiveFile();
        proj.openFileIds = first ? [first.id] : [];
      }
      const tabs = proj.openFileIds.map(id => proj.files.find(f => f.id === id)).filter(Boolean);
      host.innerHTML = tabs.map(f => {
        const isAct = f.id === proj.activeFileId;
        const isMain = normalizePath(f.path) === normalizePath(proj.entrypoint);
        const dotCls = f.kind === "bib" ? "bib" : (f.kind === "image" ? "img" : "tex");
        return `<div class="latex-studio-file-tab${isAct ? " active" : ""}" onclick="LatexStudio.openFileTab('${escHtml(f.id)}')">
          <span class="dot ${dotCls}"></span>
          ${isMain ? `<span class="star" title="Arquivo principal">★</span>` : ""}
          <span class="tab-name" title="${escHtml(f.path)}">${escHtml(baseOf(f.path))}</span>
          <button type="button" class="tab-close" onclick="LatexStudio.closeFileTab('${escHtml(f.id)}', event)" title="Fechar aba">✕</button>
        </div>`;
      }).join("");
      this.syncEmptyEditor();
    },

    syncEmptyEditor() {
      const empty = this.getActiveProject()?.activeFileId === "";
      document.getElementById("latex-studio-editor-wrap")?.classList.toggle("is-empty", empty);
      const ta = document.getElementById("latex-studio-textarea");
      if (ta) ta.disabled = empty;
      const stats = document.getElementById("latex-studio-stats");
      if (empty && stats) stats.textContent = "";
    },

    /* -------------------- GERENCIADOR DE ARQUIVOS FLUTUANTE -------------------- */
    toggleFilesWin(force) {
      this.explorer.open = typeof force === "boolean" ? force : !this.explorer.open;
      const win = document.getElementById("latex-studio-files-win");
      const btn = document.getElementById("latex-studio-files-btn");
      if (win) win.classList.toggle("open", this.explorer.open);
      if (btn) {
        btn.classList.toggle("on", this.explorer.open);
        btn.setAttribute("aria-pressed", String(this.explorer.open));
      }
      if (this.explorer.open) {
        this.closeMenus();
        this.renderExplorer();
        document.getElementById("latex-studio-ex-shell")?.focus({ preventScroll: true });
      } else {
        this.closeExplorerCtx();
      }
    },

    listExplorerEntries(cwd) {
      const proj = this.getActiveProject();
      if (!proj) return { folders: [], files: [] };
      const prefix = cwd ? `${cwd}/` : "";
      const folderSet = new Set();
      const files = [];
      (proj.emptyFolders || []).forEach(ef => {
        const clean = normalizePath(ef);
        if (!clean || (prefix && !clean.startsWith(prefix))) return;
        const rest = clean.slice(prefix.length);
        const firstSeg = rest.split("/")[0];
        if (firstSeg) folderSet.add(firstSeg);
      });
      proj.files.forEach(f => {
        const clean = normalizePath(f.path);
        if (prefix && !clean.startsWith(prefix)) return;
        const rest = clean.slice(prefix.length);
        if (rest.includes("/")) {
          folderSet.add(rest.split("/")[0]);
        } else {
          files.push(f);
        }
      });
      const cmp = (a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" });
      return {
        folders: Array.from(folderSet).sort(cmp).map(name => ({
          id: prefix + name,
          name,
          path: prefix + name
        })),
        files: files.sort((a, b) => cmp(baseOf(a.path), baseOf(b.path)))
      };
    },

    renderExplorer() {
      const proj = this.getActiveProject();
      const grid = document.getElementById("latex-studio-ex-grid");
      const crumbsEl = document.getElementById("latex-studio-ex-crumbs");
      const backBtn = document.getElementById("latex-studio-ex-back");
      const countEl = document.getElementById("latex-studio-ex-count");
      const projLbl = document.getElementById("latex-studio-files-proj");
      if (!proj || !grid || !crumbsEl) return;
      if (projLbl) projLbl.textContent = proj.name;

      const segs = this.explorer.cwd ? this.explorer.cwd.split("/").filter(Boolean) : [];
      const crumbs = [{ name: proj.name, path: "" }];
      segs.forEach((s, idx) => crumbs.push({ name: s, path: segs.slice(0, idx + 1).join("/") }));
      if (backBtn) backBtn.disabled = crumbs.length <= 1;
      crumbsEl.innerHTML = crumbs.map((c, idx) =>
        `${idx > 0 ? '<span class="latex-studio-ex-crumb-sep">›</span>' : ""}` +
        `<button type="button" class="latex-studio-ex-crumb${idx === crumbs.length - 1 ? " is-current" : ""}" data-lx-crumb="${escHtml(c.path)}">${escHtml(c.name)}</button>`
      ).join("");
      crumbsEl.querySelectorAll("[data-lx-crumb]").forEach((btn, idx) => {
        if (idx === crumbs.length - 1) return;
        const targetPath = btn.dataset.lxCrumb;
        btn.addEventListener("click", () => {
          this.explorer.cwd = targetPath;
          this.explorer.selected = null;
          this.explorer.renaming = null;
          this.renderExplorer();
        });
        this.bindDropTarget(btn, targetPath);
      });

      const { folders, files } = this.listExplorerEntries(this.explorer.cwd);
      const sel = this.explorer.selected;
      const ren = this.explorer.renaming;
      if (!folders.length && !files.length) {
        grid.innerHTML = `<div class="latex-studio-ex-empty">Pasta vazia. Botão direito para criar arquivo ou pasta.</div>`;
      } else {
        const folderHtml = folders.map(fo => {
          const isSel = sel && sel.kind === "folder" && sel.id === fo.id;
          const isRen = ren && ren.kind === "folder" && ren.id === fo.id;
          return `<div class="latex-studio-ex-tile${isSel ? " is-selected" : ""}" data-kind="folder" data-id="${escHtml(fo.id)}" ${isRen ? "" : 'draggable="true"'}>
            <div class="latex-studio-ex-icon">${exFolderSvg()}</div>
            ${isRen
              ? `<input type="text" class="latex-studio-ex-rename-inp" value="${escHtml(fo.name)}" />`
              : `<div class="latex-studio-ex-label">${escHtml(fo.name)}</div>`}
          </div>`;
        }).join("");
        const fileHtml = files.map(fi => {
          const isSel = sel && sel.kind === "file" && sel.id === fi.id;
          const isRen = ren && ren.kind === "file" && ren.id === fi.id;
          const isOpen = (proj.openFileIds || []).includes(fi.id);
          const isMain = normalizePath(fi.path) === normalizePath(proj.entrypoint);
          return `<div class="latex-studio-ex-tile${isSel ? " is-selected" : ""}${isOpen ? " is-open" : ""}" data-kind="file" data-id="${escHtml(fi.id)}" ${isRen ? "" : 'draggable="true"'} title="${escHtml(fi.path)}">
            ${isMain ? `<span class="main-star" title="Arquivo principal">★</span>` : ""}
            <div class="latex-studio-ex-icon">${fi.kind === "image" ? `<img class="latex-studio-ex-thumb" src="${escHtml(fi.content)}" alt="" draggable="false" />` : FileIcons.svg(FileIcons.typeOf(fi.path, "tex"), "latex-studio-ex-icon-svg")}</div>
            ${isRen
              ? `<input type="text" class="latex-studio-ex-rename-inp" value="${escHtml(baseOf(fi.path))}" />`
              : `<div class="latex-studio-ex-label">${escHtml(baseOf(fi.path))}</div>`}
          </div>`;
        }).join("");
        grid.innerHTML = folderHtml + fileHtml;
        grid.querySelectorAll(".latex-studio-ex-tile").forEach(tile => this.bindExplorerTile(tile));
      }
      window.PDFileFx.enter("latex", `${proj.name}/${this.explorer.cwd}`, grid);

      if (countEl) {
        const parts = [];
        if (folders.length) parts.push(`${folders.length} ${folders.length === 1 ? "pasta" : "pastas"}`);
        if (files.length) parts.push(`${files.length} ${files.length === 1 ? "arquivo" : "arquivos"}`);
        countEl.textContent = parts.length ? parts.join(" · ") : "0 itens";
      }
    },

    bindExplorerTile(tile) {
      const kind = tile.dataset.kind;
      const id = tile.dataset.id;
      const ren = this.explorer.renaming;
      if (ren && ren.kind === kind && ren.id === id) {
        const inp = tile.querySelector(".latex-studio-ex-rename-inp");
        if (!inp) return;
        let done = false;
        const finish = (commit) => {
          if (done) return;
          done = true;
          this.commitExplorerRename(kind, id, inp.value, commit);
        };
        ["pointerdown", "click", "dblclick", "contextmenu"].forEach(ev => inp.addEventListener(ev, e => e.stopPropagation()));
        inp.addEventListener("keydown", e => {
          e.stopPropagation();
          if (e.key === "Enter") { e.preventDefault(); finish(true); }
          else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        });
        inp.addEventListener("blur", () => finish(true));
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        return;
      }

      tile.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (Date.now() < this.explorer.suppressClickUntil) return;
        this.closeExplorerCtx();
        this.explorer.selected = { kind, id };
        this.renderExplorer();
      });
      tile.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        this.openExplorerItem(kind, id);
      });
      tile.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (Date.now() - this.explorer.ctxOpenedAt < 600) return;
        this.openExplorerItemMenu(kind, id, ev.clientX, ev.clientY);
      });
      let touchTimer = null, tx = 0, ty = 0;
      tile.addEventListener("pointerdown", (ev) => {
        if (ev.pointerType === "mouse") return;
        tx = ev.clientX; ty = ev.clientY;
        clearTimeout(touchTimer);
        touchTimer = setTimeout(() => {
          this.explorer.suppressClickUntil = Date.now() + 600;
          this.openExplorerItemMenu(kind, id, tx, ty);
        }, 550);
      });
      ["pointerup", "pointercancel", "pointerleave"].forEach(n => tile.addEventListener(n, () => clearTimeout(touchTimer)));
      tile.addEventListener("pointermove", (ev) => {
        if (Math.abs(ev.clientX - tx) > 10 || Math.abs(ev.clientY - ty) > 10) clearTimeout(touchTimer);
      });
      tile.addEventListener("dragstart", (ev) => {
        this.explorer.dragging = { kind, id };
        tile.classList.add("is-dragging");
        ev.dataTransfer.effectAllowed = "copyMove";
        ev.dataTransfer.setData("application/x-paperdash-file", id); // Firefox exige dados no arrasto
      });
      tile.addEventListener("dragend", () => {
        this.explorer.dragging = null;
        tile.classList.remove("is-dragging");
        document.querySelectorAll("#latex-studio-files-win .is-drop-target").forEach(e => e.classList.remove("is-drop-target"));
      });
      if (kind === "folder") this.bindDropTarget(tile, id);
    },

    bindDropTarget(el, targetFolder) {
      el.addEventListener("dragover", (ev) => {
        const d = this.explorer.dragging;
        if (!d) return;
        if (d.kind === "folder" && (targetFolder === d.id || targetFolder.startsWith(`${d.id}/`))) return;
        ev.preventDefault();
        el.classList.add("is-drop-target");
      });
      el.addEventListener("dragleave", (ev) => {
        if (el.contains(ev.relatedTarget)) return;
        el.classList.remove("is-drop-target");
      });
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove("is-drop-target");
        const d = this.explorer.dragging;
        this.explorer.dragging = null;
        if (d) this.moveExplorerItem(d.kind, d.id, targetFolder);
      });
    },

    moveExplorerItem(kind, id, targetFolder) {
      const proj = this.getActiveProject();
      if (!proj) return;
      const prefix = targetFolder ? `${targetFolder}/` : "";
      if (kind === "file") {
        const f = proj.files.find(x => x.id === id);
        if (!f) return;
        const oldPath = normalizePath(f.path);
        const newPath = normalizePath(prefix + baseOf(oldPath));
        if (oldPath === newPath) return;
        f.path = newPath;
        if (normalizePath(proj.entrypoint) === oldPath) proj.entrypoint = newPath;
      } else {
        const oldDir = normalizePath(id);
        const newDir = normalizePath(prefix + baseOf(oldDir));
        if (oldDir === newDir) return;
        proj.files.forEach(f => {
          const p = normalizePath(f.path);
          if (p.startsWith(`${oldDir}/`)) {
            const np = `${newDir}/${p.slice(oldDir.length + 1)}`;
            if (normalizePath(proj.entrypoint) === p) proj.entrypoint = np;
            f.path = np;
          }
        });
        proj.emptyFolders = (proj.emptyFolders || []).map(ef => {
          const c = normalizePath(ef);
          if (c === oldDir) return newDir;
          if (c.startsWith(`${oldDir}/`)) return `${newDir}/${c.slice(oldDir.length + 1)}`;
          return c;
        });
      }
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    openExplorerItem(kind, id) {
      if (kind === "folder") {
        this.explorer.cwd = id;
        this.explorer.selected = null;
        this.renderExplorer();
        return;
      }
      const proj = this.getActiveProject();
      const file = proj?.files.find(f => f.id === id);
      if (!file) return;
      if (file.kind === "image") {
        if (typeof showToast === "function") showToast("Arraste a imagem para o texto ou use o botão direito.", "info");
        return;
      }
      this.openFileTab(id);
      if (window.innerWidth <= 640) this.toggleFilesWin(false);
    },

    commitExplorerRename(kind, id, rawName, commit) {
      this.explorer.renaming = null;
      const proj = this.getActiveProject();
      const clean = String(rawName || "").trim().replace(/[\\/]/g, "");
      if (!proj || !commit || !clean) { this.renderExplorer(); return; }
      if (kind === "file") {
        const f = proj.files.find(x => x.id === id);
        if (!f) { this.renderExplorer(); return; }
        const oldPath = normalizePath(f.path);
        const dir = dirOf(oldPath);
        const newPath = normalizePath(dir ? `${dir}/${clean}` : clean);
        if (proj.files.some(x => x.id !== id && normalizePath(x.path) === newPath)) {
          if (typeof showToast === "function") showToast(`Já existe "${clean}" nesta pasta.`, "warning");
          this.renderExplorer();
          return;
        }
        f.path = newPath;
        f.kind = detectKind(newPath);
        if (normalizePath(proj.entrypoint) === oldPath) proj.entrypoint = newPath;
      } else {
        const oldDir = normalizePath(id);
        const parent = dirOf(oldDir);
        const newDir = normalizePath(parent ? `${parent}/${clean}` : clean);
        proj.files.forEach(f => {
          const p = normalizePath(f.path);
          if (p.startsWith(`${oldDir}/`)) {
            const np = `${newDir}/${p.slice(oldDir.length + 1)}`;
            if (normalizePath(proj.entrypoint) === p) proj.entrypoint = np;
            f.path = np;
          }
        });
        proj.emptyFolders = (proj.emptyFolders || []).map(ef =>
          normalizePath(ef) === oldDir ? newDir : normalizePath(ef).replace(new RegExp(`^${oldDir}/`), `${newDir}/`)
        );
      }
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    createFile(ext = "tex") {
      const proj = this.getActiveProject();
      if (!proj) return;
      const prefix = this.explorer.cwd ? `${this.explorer.cwd}/` : "";
      let n = 1;
      let path = `${prefix}novo_${n}.${ext}`;
      while (proj.files.some(f => normalizePath(f.path) === path)) {
        n++;
        path = `${prefix}novo_${n}.${ext}`;
      }
      const file = {
        id: genId("f"),
        path,
        kind: ext === "bib" ? "bib" : "tex",
        updatedAt: Date.now(),
        content: ext === "bib" ? `@article{chave${n},\n  author = {},\n  title = {},\n  year = {2026}\n}\n` : `% ${path}\n\\section{Nova Seção}\n`
      };
      proj.files.push(file);
      this.explorer.selected = { kind: "file", id: file.id };
      this.explorer.renaming = { kind: "file", id: file.id };
      this.scheduleSave();
      this.renderExplorer();
    },

    createFolder() {
      const proj = this.getActiveProject();
      if (!proj) return;
      if (!Array.isArray(proj.emptyFolders)) proj.emptyFolders = [];
      const prefix = this.explorer.cwd ? `${this.explorer.cwd}/` : "";
      let n = 1;
      let folderPath = `${prefix}pasta_${n}`;
      while (proj.emptyFolders.includes(folderPath) || proj.files.some(f => normalizePath(f.path).startsWith(`${folderPath}/`))) {
        n++;
        folderPath = `${prefix}pasta_${n}`;
      }
      proj.emptyFolders.push(folderPath);
      this.explorer.selected = { kind: "folder", id: folderPath };
      this.explorer.renaming = { kind: "folder", id: folderPath };
      this.scheduleSave();
      this.renderExplorer();
    },

    deleteExplorerItem(kind, id) {
      window.PDFileFx.leave(document.getElementById("latex-studio-ex-grid"), id, () => this.removeExplorerItem(kind, id));
    },

    removeExplorerItem(kind, id) {
      const proj = this.getActiveProject();
      if (!proj) return;
      if (kind === "file") {
        proj.files = proj.files.filter(f => f.id !== id);
        proj.openFileIds = (proj.openFileIds || []).filter(x => x !== id);
        if (proj.activeFileId === id) proj.activeFileId = proj.openFileIds[0] || proj.files[0]?.id || null;
      } else {
        const dir = normalizePath(id);
        proj.files = proj.files.filter(f => !normalizePath(f.path).startsWith(`${dir}/`));
        proj.emptyFolders = (proj.emptyFolders || []).filter(ef => ef !== dir && !ef.startsWith(`${dir}/`));
      }
      this.explorer.selected = null;
      this.explorer.renaming = null;
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    setEntrypoint(fileId) {
      const proj = this.getActiveProject();
      const f = proj?.files.find(x => x.id === fileId);
      if (!proj || !f || f.kind !== "tex") return;
      proj.entrypoint = normalizePath(f.path);
      this.scheduleSave();
      this.renderExplorer();
      this.renderFileTabs();
      this.renderInstantPreview(false);
    },

    openExplorerCtx(x, y, items) {
      const ctx = document.getElementById("latex-studio-ex-ctx");
      if (!ctx) return;
      ctx.innerHTML = items.map((it, idx) =>
        it.sep ? `<div class="latex-studio-ex-ctx-sep"></div>` :
        `<button type="button" class="latex-studio-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-ctx-idx="${idx}">${escHtml(it.label)}</button>`
      ).join("");
      ctx.querySelectorAll("[data-ctx-idx]").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const it = items[Number(btn.dataset.ctxIdx)];
          this.closeExplorerCtx();
          if (it?.onClick) it.onClick();
        });
      });
      ctx.classList.add("open");
      this.explorer.ctxOpenedAt = Date.now();
      const w = ctx.offsetWidth || 200, h = ctx.offsetHeight || 120;
      ctx.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, Math.round(x)))}px`;
      ctx.style.top = `${Math.max(8, Math.min(window.innerHeight - h - 8, Math.round(y)))}px`;
    },

    closeExplorerCtx() {
      const ctx = document.getElementById("latex-studio-ex-ctx");
      if (ctx) { ctx.classList.remove("open"); ctx.innerHTML = ""; }
    },

    openExplorerItemMenu(kind, id, x, y) {
      this.explorer.selected = { kind, id };
      this.renderExplorer();
      const proj = this.getActiveProject();
      const file = kind === "file" ? proj?.files.find(f => f.id === id) : null;
      const items = [
        { label: "Abrir", onClick: () => this.openExplorerItem(kind, id) },
        { label: "Renomear", onClick: () => { this.explorer.renaming = { kind, id }; this.renderExplorer(); } }
      ];
      if (file && file.kind === "image") {
        items[0] = { label: "Inserir no texto", onClick: () => this.insertImage(file) };
        items.push({ label: "Copiar \\includegraphics", onClick: () => {
          navigator.clipboard?.writeText(`\\includegraphics[width=0.7\\textwidth]{${normalizePath(file.path)}}`).then(() => {
            if (typeof showToast === "function") showToast("Código copiado.", "success");
          }).catch(() => {});
        } });
      }
      if (file && file.kind === "tex") {
        items.push({ label: "Definir como principal", onClick: () => this.setEntrypoint(id) });
      }
      items.push({ sep: true }, { label: "Excluir", danger: true, onClick: () => this.deleteExplorerItem(kind, id) });
      this.openExplorerCtx(x, y, items);
    },

    // `folder` indefinido = pasta atual do gerenciador. Resolve com os arquivos criados.
    handleImportFiles(fileList, folder) {
      const proj = this.getActiveProject();
      if (!proj || !fileList?.length) return Promise.resolve([]);
      const dir = folder ?? this.explorer.cwd;
      const prefix = dir ? `${dir}/` : "";
      const read = (file, asUrl) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(reader.error);
        if (asUrl) reader.readAsDataURL(file); else reader.readAsText(file);
      });
      const jobs = Array.from(fileList).map(async (file) => {
        try {
          const kind = detectKind(file.name);
          let name = file.name;
          let content = await read(file, kind === "image");
          if (kind === "image") {
            // espaços, acentos e símbolos quebram o \includegraphics
            name = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "-");
            if (!/\.(png|jpe?g)$/i.test(name)) { // o LaTeX não lê webp/svg/gif
              content = await this.toPngDataUrl(content);
              name = name.replace(/\.[^.]+$/, "") + ".png";
            }
          }
          let path = normalizePath(prefix + name);
          if (kind === "image") {
            const m = /^(.*?)(\.[^./]+)$/.exec(path);
            for (let n = 2; m && proj.files.some(x => normalizePath(x.path) === path); n++) path = `${m[1]}-${n}${m[2]}`;
          }
          const fObj = { id: genId("f"), path, kind, content, updatedAt: Date.now() };
          proj.files.push(fObj);
          return fObj;
        } catch (_) {
          if (typeof showToast === "function") showToast(`Não foi possível importar "${file.name}".`, "error");
          return null;
        }
      });
      return Promise.all(jobs).then((results) => {
        const added = results.filter(Boolean);
        this.scheduleSave();
        if (this.explorer.open) this.renderExplorer();
        const text = added.find(f => f.kind !== "image");
        if (text) this.openFileTab(text.id);
        this.renderInstantPreview(false);
        return added;
      });
    },

    toPngDataUrl(dataUrl) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || 800;
          canvas.height = img.naturalHeight || 600;
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/png"));
        };
        img.onerror = reject;
        img.src = dataUrl;
      });
    },

    /* -------------------- IMAGENS NO TEXTO -------------------- */
    // Posição do texto sob o ponteiro: mede no <pre>, que tem o mesmo layout do textarea.
    textOffsetAt(x, y) {
      const ta = document.getElementById("latex-studio-textarea");
      const hl = document.getElementById("latex-studio-highlight");
      if (!ta || !hl) return 0;
      const prev = [ta.style.pointerEvents, hl.style.pointerEvents];
      ta.style.pointerEvents = "none";
      hl.style.pointerEvents = "auto";
      const caret = document.caretPositionFromPoint?.(x, y);
      const range = caret ? null : document.caretRangeFromPoint?.(x, y);
      const node = caret ? caret.offsetNode : range?.startContainer;
      const offset = caret ? caret.offset : range?.startOffset;
      [ta.style.pointerEvents, hl.style.pointerEvents] = prev;
      if (!node || !hl.contains(node)) return ta.value.length;
      const measure = document.createRange();
      measure.setStart(hl, 0);
      measure.setEnd(node, offset);
      return Math.min(measure.toString().length, ta.value.length);
    },

    // Insere na linha indicada (ou no cursor), sem partir uma linha ao meio.
    insertImage(fileObj, offset) {
      const ta = document.getElementById("latex-studio-textarea");
      if (!ta || !fileObj || !this.getActiveFile()) return;
      const text = ta.value;
      let pos = offset ?? ta.selectionStart;
      const begin = text.indexOf("\\begin{document}");
      if (begin >= 0) pos = Math.max(pos, begin + "\\begin{document}".length);
      const end = text.lastIndexOf("\\end{document}"); // depois disso o LaTeX ignora tudo
      if (end >= 0) pos = Math.min(pos, end);
      const lineStart = text.lastIndexOf("\n", pos - 1) + 1;
      if (pos !== lineStart) {
        const nl = text.indexOf("\n", pos);
        pos = nl < 0 ? text.length : nl + 1;
      }
      const path = normalizePath(fileObj.path);
      const label = baseOf(path).replace(/\.[^.]+$/, "");
      const before = text.slice(0, pos);
      const inFigure = before.lastIndexOf("\\begin{figure") > before.lastIndexOf("\\end{figure");
      const inc = `\\includegraphics[width=0.7\\textwidth]{${path}}\n`;
      const snippet = (before && !before.endsWith("\n") ? "\n" : "") + (inFigure ? inc
        : `\\begin{figure}[h]\n\\centering\n${inc}\\caption{Legenda}\n\\label{fig:${label}}\n\\end{figure}\n`);
      ta.setSelectionRange(pos, pos);
      this.insertSnippet(snippet);
      this.ensureGraphicx();
    },

    // Sem o pacote graphicx o \includegraphics não compila.
    ensureGraphicx() {
      const proj = this.getActiveProject();
      const main = proj?.files.find(f => normalizePath(f.path) === normalizePath(proj.entrypoint));
      if (!main || /^[^%\n]*\\usepackage\s*(?:\[[^\]]*\])?\s*\{[^}]*\bgraphicx\b/m.test(main.content)) return;
      const cls = /^[^%\n]*\\documentclass[^\n]*\n/m.exec(main.content);
      if (!cls) return;
      const at = cls.index + cls[0].length;
      const line = "\\usepackage{graphicx}\n";
      main.content = main.content.slice(0, at) + line + main.content.slice(at);
      const ta = document.getElementById("latex-studio-textarea");
      if (ta && this.getActiveFile()?.id === main.id) {
        const caret = ta.selectionStart;
        ta.value = main.content;
        ta.setSelectionRange(caret + line.length, caret + line.length);
        this.onEditorInput(ta);
      } else {
        this.scheduleSave();
      }
      if (typeof showToast === "function") showToast("Adicionei \\usepackage{graphicx} ao arquivo principal.", "info");
    },

    // Aceita imagens arrastadas do gerenciador ou do computador para o editor.
    bindImageDrop() {
      const wrap = document.getElementById("latex-studio-editor-wrap");
      const ta = document.getElementById("latex-studio-textarea");
      if (!wrap || !ta) return;
      const draggedImage = () => {
        const d = this.explorer.dragging;
        const f = d?.kind === "file" ? this.getActiveProject()?.files.find(x => x.id === d.id) : null;
        return f?.kind === "image" ? f : null;
      };
      const isOsDrag = (ev) => Array.from(ev.dataTransfer?.types || []).includes("Files");
      wrap.addEventListener("dragover", (ev) => {
        if (!draggedImage() && !isOsDrag(ev)) return;
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "copy";
        if (ta.disabled) return;
        const at = this.textOffsetAt(ev.clientX, ev.clientY);
        ta.focus({ preventScroll: true });
        ta.setSelectionRange(at, at); // o cursor mostra onde a imagem vai cair
      });
      wrap.addEventListener("drop", async (ev) => {
        const own = draggedImage();
        const osFiles = Array.from(ev.dataTransfer?.files || []);
        if (!own && !osFiles.length) return;
        ev.preventDefault();
        const at = ta.disabled ? null : this.textOffsetAt(ev.clientX, ev.clientY);
        this.explorer.dragging = null;
        if (own) { if (at != null) this.insertImage(own, at); return; }
        const added = await this.handleImportFiles(osFiles.filter(f => detectKind(f.name) === "image"), "figuras");
        if (at != null) added.reverse().forEach(f => this.insertImage(f, at));
      });
      const grid = document.getElementById("latex-studio-ex-grid");
      grid?.addEventListener("dragover", (ev) => { if (isOsDrag(ev)) ev.preventDefault(); });
      grid?.addEventListener("drop", (ev) => {
        if (!ev.dataTransfer?.files?.length) return;
        ev.preventDefault();
        this.handleImportFiles(ev.dataTransfer.files);
      });
    },

    /* -------------------- EXPORTAÇÃO -------------------- */
    downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    exportAction(kind) {
      this.closeMenus();
      const proj = this.getActiveProject();
      const file = this.getActiveFile();
      if (!proj) return;
      if (kind === "tex" && file) {
        this.downloadBlob(new Blob([file.content || ""], { type: "text/plain;charset=utf-8" }), baseOf(file.path));
      } else if (kind === "zip") {
        const zip = buildZipBytes(proj.files);
        this.downloadBlob(new Blob([zip], { type: "application/zip" }), `${proj.name}.zip`);
      } else if (kind === "html") {
        const parsed = this.state.lastParse || parseLatexProject(proj);
        const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>${escHtml(proj.name)}</title><style>body{font-family:Georgia,serif;max-width:740px;margin:40px auto;padding:0 24px;line-height:1.62;color:#1a1a1a}table{border-collapse:collapse;margin:16px auto;border-top:2px solid #000;border-bottom:2px solid #000}th,td{padding:5px 12px}pre{background:#f4f4f5;padding:12px;overflow:auto}</style></head><body>${parsed.html}</body></html>`;
        this.downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), `${proj.name}.html`);
      } else if (kind === "copy" && file) {
        navigator.clipboard?.writeText(file.content || "").then(() => {
          if (typeof showToast === "function") showToast("Código copiado.", "success");
        }).catch(() => {});
      } else if (kind === "json") {
        this.downloadBlob(new Blob([JSON.stringify(proj, null, 2)], { type: "application/json" }), `${proj.name}.json`);
      } else if (kind === "pdf") {
        if (this.state.engine === "pdf" && this.state.lastPdfBase64) {
          const bytes = dataUrlToBytes(`data:application/pdf;base64,${this.state.lastPdfBase64}`);
          this.downloadBlob(new Blob([bytes], { type: "application/pdf" }), `${proj.name}.pdf`);
        } else {
          document.body.classList.add("latex-studio-printing");
          window.print();
          setTimeout(() => document.body.classList.remove("latex-studio-printing"), 500);
        }
      }
    },

    importFromActivePaper() {
      const paper = (typeof APP !== "undefined" && APP.currentPaper) ? APP.currentPaper : null;
      if (!paper) {
        if (typeof showToast === "function") showToast("Abra um artigo PDF no PaperDash primeiro.", "info");
        return;
      }
      const chunks = [];
      (paper.technical_vault || []).slice(0, 6).forEach(v => {
        if (v.latex || v.formula || v.content) {
          chunks.push(`% ${v.label || "Equação"}\n\\begin{equation}\n${v.latex || v.formula || v.content}\n\\end{equation}`);
        }
      });
      if (!chunks.length) {
        if (typeof showToast === "function") showToast("Nenhuma equação encontrada no Cofre Técnico.", "info");
        return;
      }
      this.insertSnippet("\n" + chunks.join("\n\n") + "\n");
      if (typeof showToast === "function") showToast(`${chunks.length} equação(ões) importada(s) do artigo.`, "success");
    },

    /* -------------------- MENUS & CONFIG -------------------- */
    toggleConfigMenu(ev) {
      if (ev) ev.stopPropagation();
      const willOpen = !this.state.configMenuOpen;
      this.closeMenus();
      this.state.configMenuOpen = willOpen;
      document.getElementById("latex-studio-config-menu")?.classList.toggle("open", willOpen);
      document.getElementById("latex-studio-config-btn")?.setAttribute("aria-expanded", String(willOpen));
      this.syncConfigSwitches();
    },

    toggleExportMenu(ev) {
      if (ev) ev.stopPropagation();
      const willOpen = !this.state.exportMenuOpen;
      this.closeMenus();
      this.state.exportMenuOpen = willOpen;
      document.getElementById("latex-studio-export-menu")?.classList.toggle("open", willOpen);
      document.getElementById("latex-studio-export-btn")?.setAttribute("aria-expanded", String(willOpen));
    },

    toggleSymbolPopover(ev) {
      if (ev) ev.stopPropagation();
      this.state.symbolPopoverOpen = !this.state.symbolPopoverOpen;
      document.getElementById("latex-studio-symbols-pop")?.classList.toggle("open", this.state.symbolPopoverOpen);
    },

    closeMenus() {
      this.state.configMenuOpen = false;
      this.state.exportMenuOpen = false;
      this.state.symbolPopoverOpen = false;
      document.getElementById("latex-studio-config-menu")?.classList.remove("open");
      document.getElementById("latex-studio-config-btn")?.setAttribute("aria-expanded", "false");
      document.getElementById("latex-studio-export-menu")?.classList.remove("open");
      document.getElementById("latex-studio-export-btn")?.setAttribute("aria-expanded", "false");
      document.getElementById("latex-studio-symbols-pop")?.classList.remove("open");
    },

    syncConfigSwitches() {
      const map = [
        ["latex-studio-cfg-insert", this.state.insertBarOpen],
        ["latex-studio-cfg-wrap", this.state.wordWrap],
        ["latex-studio-cfg-sync", this.state.syncScroll],
        ["latex-studio-cfg-paperlight", this.state.paperLightMode]
      ];
      map.forEach(([id, on]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle("on", !!on);
        el.setAttribute("aria-checked", String(!!on));
      });
    },

    togglePref(key) {
      this.state[key] = !this.state[key];
      this.persistPrefs();
      this.syncConfigSwitches();
      if (key === "insertBarOpen") {
        document.getElementById("latex-studio-insert-bar")?.classList.toggle("hidden", !this.state.insertBarOpen);
      } else if (key === "wordWrap") {
        document.getElementById("latex-studio-editor-wrap")?.classList.toggle("wrapped", this.state.wordWrap);
        this.renderGutter();
      } else if (key === "paperLightMode") {
        document.getElementById("latex-studio-sheet")?.classList.toggle("dark", !this.state.paperLightMode);
      }
    },

    setViewMode(mode) {
      if (!["editor", "split", "preview"].includes(mode)) return;
      this.state.viewMode = mode;
      this.persistPrefs();
      const ed = document.getElementById("latex-studio-editor-pane");
      const pv = document.getElementById("latex-studio-preview-pane");
      const rz = document.getElementById("latex-studio-resizer");
      if (ed) ed.classList.toggle("hidden", mode === "preview");
      if (pv) pv.classList.toggle("hidden", mode === "editor");
      if (rz) rz.classList.toggle("hidden", mode !== "split");
      document.querySelectorAll("[data-lx-view]").forEach(btn => {
        const act = btn.dataset.lxView === mode;
        btn.classList.toggle("active", act);
        btn.setAttribute("aria-pressed", String(act));
      });
      this.applySplit();
    },

    applySplit() {
      const ed = document.getElementById("latex-studio-editor-pane");
      const pv = document.getElementById("latex-studio-preview-pane");
      if (!ed || !pv) return;
      if (this.state.viewMode === "split" && window.innerWidth > 900) {
        ed.style.flex = `0 0 ${this.state.splitRatio}%`;
        pv.style.flex = "1 1 0";
      } else {
        ed.style.flex = "";
        pv.style.flex = "";
      }
    },

    /* -------------------- LISTENERS GLOBAIS -------------------- */
    attachGlobalListeners() {
      if (this._globalListenersAttached) return;
      this._globalListenersAttached = true;
      document.addEventListener("pointerdown", (ev) => {
        const ctx = document.getElementById("latex-studio-ex-ctx");
        if (ctx && ctx.classList.contains("open") && !ctx.contains(ev.target)) this.closeExplorerCtx();
        const dock = document.getElementById("latex-studio-view-dock");
        if (dock && !dock.contains(ev.target)) {
          dock.querySelectorAll("[data-lx-view]").forEach(b => b.classList.remove("revealed", "closed"));
        }
      }, true);
      document.addEventListener("click", (ev) => {
        if (!ev.target.closest(".latex-studio-menu-wrap") && !ev.target.closest("#latex-studio-symbols-pop")) {
          this.closeMenus();
        }
      });
      document.addEventListener("keydown", (ev) => {
        if (ev.key !== "Escape") return;
        this.closeMenus();
        this.closeExplorerCtx();
        this.closeAutocomplete();
      });
      window.addEventListener("resize", () => this.applySplit());
      window.addEventListener("focus", () => {
        if (typeof APP !== "undefined" && APP.activeTab === "latex" && !this.state.bridgeOnline) {
          this.checkBridgeHealth();
        }
      });
    },

    /* -------------------- RENDERIZAÇÃO PRINCIPAL -------------------- */
    async renderWorkspace() {
      const main = document.getElementById("main-content");
      if (!main) return;
      await this.ensureInit();
      this.attachGlobalListeners();

      const proj = this.getActiveProject();
      const file = this.getActiveFile();
      const s = this.state;
      const viewLabels = { editor: "Editor", split: "Dividido", preview: "Preview" };

      main.innerHTML = `
        <div class="latex-studio-shell">
          <div class="latex-studio-toolbar">
            <div class="latex-studio-tb-row">
              <div class="latex-studio-tb-group grow">
                <button type="button" id="latex-studio-files-btn" class="latex-studio-btn latex-studio-icon-btn${this.explorer.open ? " on" : ""}"
                  aria-pressed="${this.explorer.open}" onclick="LatexStudio.toggleFilesWin()"
                  title="Arquivos do projeto" aria-label="Arquivos do projeto">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                </button>
                <button type="button" id="latex-studio-toc-btn" class="latex-studio-btn latex-studio-icon-btn${s.tocOpen ? " on" : ""}"
                  aria-pressed="${s.tocOpen}" onclick="LatexStudio.state.tocOpen=!LatexStudio.state.tocOpen; document.getElementById('latex-studio-toc-aside')?.classList.toggle('open', LatexStudio.state.tocOpen); this.classList.toggle('on', LatexStudio.state.tocOpen); this.setAttribute('aria-pressed', String(LatexStudio.state.tocOpen)); LatexStudio.renderToc();"
                  title="Sumário" aria-label="Sumário">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M4 5.5h16M7.5 12H20M11 18.5h9"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="18.5" r="1" fill="currentColor" stroke="none"/></svg>
                </button>
              </div>

              <div class="latex-studio-title-zone" id="latex-studio-title-zone">
                <div class="latex-studio-title-wrap">
                  <input id="latex-studio-title-input" class="latex-studio-title-input" type="text"
                    value="${escHtml(proj?.name || "")}" placeholder="Nome do projeto..." aria-label="Nome do projeto"
                    oninput="const p=LatexStudio.getActiveProject(); if(p){p.name=this.value||'Projeto'; LatexStudio.scheduleSave();}" />
                  <span class="latex-studio-ext-badge">.tex</span>
                </div>
                <div class="latex-studio-view-dock" id="latex-studio-view-dock">
                  <div class="latex-studio-view-seg" role="group" aria-label="Modo de visualização" title="Modo de visualização: ${viewLabels[s.viewMode] || "Dividido"}">
                    <button type="button" data-lx-view="editor" title="Editor" aria-label="Editor" aria-pressed="${s.viewMode === "editor"}" class="${s.viewMode === "editor" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M10.8 7 8 10l2.8 3M17.2 7 20 10l-2.8 3M15.3 6.2l-2.6 7.6"/></svg>
                    </button>
                    <button type="button" data-lx-view="split" title="Dividido" aria-label="Dividido" aria-pressed="${s.viewMode === "split"}" class="${s.viewMode === "split" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="23" height="15" rx="3"/><path d="M14 2.5v15"/><path d="M5.5 6.8h5M5.5 10h5M5.5 13.2h3.2"/><path stroke-width="2.6" d="M17.2 6.8h5.3"/><path d="M17.2 10.4h5.3M17.2 13.4h5.3"/></svg>
                    </button>
                    <button type="button" data-lx-view="preview" title="Preview" aria-label="Preview" aria-pressed="${s.viewMode === "preview"}" class="${s.viewMode === "preview" ? "active" : ""}">
                      <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M7 10c1.9-2.9 4.3-4.3 7-4.3S19.1 7.1 21 10c-1.9 2.9-4.3 4.3-7 4.3S8.9 12.9 7 10Z"/><circle cx="14" cy="10" r="2.1"/></svg>
                    </button>
                  </div>
                </div>
              </div>

              <div class="latex-studio-tb-group grow end">
                <button type="button" id="latex-studio-compile-btn" class="latex-studio-btn primary" onclick="LatexStudio.compile()" title="Compilar (Ctrl+Enter)">
                  <span>Compilar</span>
                </button>
                <div class="latex-studio-menu-wrap">
                  <button type="button" id="latex-studio-export-btn" class="latex-studio-btn" aria-haspopup="menu" aria-expanded="false" onclick="LatexStudio.toggleExportMenu(event)">
                    Exportar
                    <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
                  </button>
                  <div class="latex-studio-menu right" id="latex-studio-export-menu" role="menu">
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('tex')">Arquivo ativo <span class="meta">.tex</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('zip')">Projeto completo <span class="meta">.zip</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('html')">Folha standalone <span class="meta">.html</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('copy')">Copiar código <span class="meta">.tex</span></button>
                    <button type="button" class="latex-studio-menu-item" onclick="LatexStudio.exportAction('json')">Backup projeto <span class="meta">.json</span></button>
                    <div class="latex-studio-menu-sep"></div>
                    <button type="button" class="latex-studio-menu-item is-accent" onclick="LatexStudio.exportAction('pdf')">PDF</button>
                  </div>
                </div>
                <div class="latex-studio-menu-wrap">
                  <button type="button" id="latex-studio-config-btn" class="latex-studio-btn latex-studio-icon-btn"
                    aria-haspopup="menu" aria-expanded="false" onclick="LatexStudio.toggleConfigMenu(event)"
                    title="Configurações do editor" aria-label="Configurações do editor">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
                  </button>
                  <div class="latex-studio-menu right latex-studio-config-menu" id="latex-studio-config-menu" role="menu" onclick="event.stopPropagation()">
                    <div class="latex-studio-config-head">Configurações do editor</div>
                    <button type="button" id="latex-studio-cfg-insert" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.insertBarOpen}" onclick="LatexStudio.togglePref('insertBarOpen')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Barra de inserção</span>
                        <span class="latex-studio-config-desc">Seção, equação, figura, tabela, \\cite, \\ref e ambientes</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-wrap" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.wordWrap}" onclick="LatexStudio.togglePref('wordWrap')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Quebra</span>
                        <span class="latex-studio-config-desc">Quebra de linha automática no editor</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-sync" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.syncScroll}" onclick="LatexStudio.togglePref('syncScroll')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Sync</span>
                        <span class="latex-studio-config-desc">Rolagem sincronizada entre editor e folha A4</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <button type="button" id="latex-studio-cfg-paperlight" class="latex-studio-config-item" role="menuitemcheckbox" aria-checked="${s.paperLightMode}" onclick="LatexStudio.togglePref('paperLightMode')">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Folha clara</span>
                        <span class="latex-studio-config-desc">Folha A4 branca mesmo com o PaperDash escuro</span>
                      </span>
                      <span class="latex-studio-switch" aria-hidden="true"></span>
                    </button>
                    <div class="latex-studio-menu-sep"></div>
                    <button type="button" class="latex-studio-config-item" role="menuitem" onclick="LatexStudio.closeMenus(); LatexStudio.toggleFindBar(true);">
                      <span class="latex-studio-config-text">
                        <span class="latex-studio-config-name">Localizar e substituir</span>
                        <span class="latex-studio-config-desc">Buscar texto no arquivo ativo</span>
                      </span>
                      <span class="latex-studio-config-shortcut">Ctrl+F</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Barra de inserção LaTeX (oculta por padrão) -->
            <div id="latex-studio-insert-bar" class="latex-studio-insert-bar${s.insertBarOpen ? "" : " hidden"}" onmousedown="event.preventDefault()">
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\section{Título}\\\\label{sec:nova}\\n', 10)" title="Inserir \\section">§ Seção</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\subsection{Subtítulo}\\n', 13)" title="Inserir \\subsection">§. Subseção</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" style="font-weight:700" onclick="LatexStudio.wrapSelection('\\\\textbf{', '}', 'negrito')" title="Negrito (Ctrl+B)">B</button>
              <button type="button" class="latex-studio-fmt-btn" style="font-style:italic" onclick="LatexStudio.wrapSelection('\\\\textit{', '}', 'itálico')" title="Itálico (Ctrl+I)">I</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.wrapSelection('$', '$', 'x^2')" title="Matemática inline (Ctrl+M)">x²</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{equation}\\\\label{eq:nova}\\n  \\n\\\\end{equation}\\n', 33)" title="Inserir equação">∑ Equação</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{figure}[h]\\n\\\\centering\\n\\\\includegraphics[width=0.7\\\\textwidth]{figuras/imagem.png}\\n\\\\caption{Legenda}\\n\\\\label{fig:nova}\\n\\\\end{figure}\\n')" title="Inserir figura">Figura</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{table}[h]\\n\\\\centering\\n\\\\caption{Legenda}\\n\\\\begin{tabular}{lr}\\nA & B \\\\\\\\ \\\\hline\\n1 & 2 \\\\\\\\\\n\\\\end{tabular}\\n\\\\end{table}\\n')" title="Inserir tabela">Tabela</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{pmatrix}\\n  a & b \\\\\\\\\\n  c & d\\n\\\\end{pmatrix}\\n')" title="Inserir matriz">Matriz</button>
              <span class="latex-studio-fmt-sep"></span>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{itemize}\\n  \\\\item Item 1\\n\\\\end{itemize}\\n')" title="Lista com marcadores">• Lista</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{enumerate}\\n  \\\\item Item 1\\n\\\\end{enumerate}\\n')" title="Lista numerada">1. Lista</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\\\cite{}', 6)" title="Inserir citação">\\cite</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\\\ref{}', 5)" title="Inserir referência">\\ref</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{theorem}\\n  \\n\\\\end{theorem}\\n', 18)" title="Inserir teorema">Teorema</button>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.insertSnippet('\\n\\\\begin{proof}\\n  \\n\\\\end{proof}\\n', 16)" title="Inserir prova">Prova</button>
              <span class="latex-studio-fmt-sep"></span>
              <div class="latex-studio-menu-wrap">
                <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.toggleSymbolPopover(event)" title="Paleta de símbolos matemáticos">Ω Símbolos</button>
                <div id="latex-studio-symbols-pop" class="latex-studio-symbols-pop" onclick="event.stopPropagation()">
                  ${SYMBOL_GROUPS.map(g => `
                    <div class="latex-studio-sym-group">
                      <div class="latex-studio-sym-title">${g.name}</div>
                      <div class="latex-studio-sym-grid">
                        ${g.items.map(sym => `<button type="button" class="latex-studio-sym-btn" onclick="LatexStudio.insertSnippet('${sym.replace(/\\/g, "\\\\")} ')">${escHtml(sym)}</button>`).join("")}
                      </div>
                    </div>
                  `).join("")}
                </div>
              </div>
              <button type="button" class="latex-studio-fmt-btn" onclick="LatexStudio.importFromActivePaper()" title="Importar equações do artigo aberto">Do Artigo</button>
            </div>
          </div>

          <div class="latex-studio-body">
            <div class="latex-studio-split" id="latex-studio-split">
              <section class="latex-studio-pane${s.viewMode === "preview" ? " hidden" : ""}" id="latex-studio-editor-pane">
                <div class="latex-studio-file-tabs" id="latex-studio-file-tabs"></div>
                <div class="latex-studio-find-bar${s.findOpen ? " open" : ""}" id="latex-studio-find-bar">
                  <input id="latex-studio-find-input" type="text" placeholder="Localizar..." value="${escHtml(s.findQuery)}"
                    oninput="LatexStudio.state.findQuery=this.value; LatexStudio.updateFindMatches();"
                    onkeydown="if(event.key==='Enter'){event.preventDefault();LatexStudio.stepFind(event.shiftKey?-1:1);}else if(event.key==='Escape'){LatexStudio.toggleFindBar(false);}" />
                  <button type="button" class="latex-studio-btn${s.findRegex ? " on" : ""}" title="Expressão regular"
                    onclick="LatexStudio.state.findRegex=!LatexStudio.state.findRegex; this.classList.toggle('on',LatexStudio.state.findRegex); LatexStudio.updateFindMatches();">.*</button>
                  <span class="latex-studio-find-count" id="latex-studio-find-count">0/0</span>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.stepFind(-1)" title="Anterior">▲</button>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.stepFind(1)" title="Próximo">▼</button>
                  <input id="latex-studio-replace-input" type="text" placeholder="Substituir..." value="${escHtml(s.replaceQuery)}"
                    oninput="LatexStudio.state.replaceQuery=this.value;" />
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.replaceMatch(false)">Substituir</button>
                  <button type="button" class="latex-studio-btn" onclick="LatexStudio.replaceMatch(true)">Tudo</button>
                  <button type="button" class="latex-studio-btn" style="margin-left:auto" onclick="LatexStudio.toggleFindBar(false)" title="Fechar">✕</button>
                </div>
                <div class="latex-studio-editor-wrap${s.wordWrap ? " wrapped" : ""}" id="latex-studio-editor-wrap">
                  <div class="latex-studio-gutter" id="latex-studio-gutter" aria-hidden="true"></div>
                  <div class="latex-studio-code-stage">
                    <pre id="latex-studio-highlight" aria-hidden="true"></pre>
                    <textarea id="latex-studio-textarea" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                      aria-label="Código LaTeX"
                      oninput="LatexStudio.onEditorInput(this)"
                      onkeydown="LatexStudio.onEditorKeyDown(event, this)"
                      onkeyup="LatexStudio.updateCursorStats(this)"
                      onclick="LatexStudio.updateCursorStats(this)"
                      onscroll="LatexStudio.syncEditorScroll(this)">${escHtml(file?.content || "")}</textarea>
                    <div id="latex-studio-ac-menu" class="latex-studio-ac-menu hidden"></div>
                  </div>
                  <div class="latex-studio-editor-empty">
                    <strong>Nenhum arquivo aberto</strong>
                    <span>Não há nada aqui. Seus arquivos continuam salvos no projeto.</span>
                    <button type="button" class="latex-studio-btn" onclick="LatexStudio.toggleFilesWin(true)">Abrir arquivos</button>
                  </div>
                </div>
                <div class="latex-studio-status-bar">
                  <span class="stats" id="latex-studio-stats"></span>
                  <button type="button" class="latex-studio-log-toggle" onclick="LatexStudio.state.logOpen=!LatexStudio.state.logOpen; LatexStudio.renderLogDrawer();">Log</button>
                  <span class="save-status" id="latex-studio-save-status">Salvo</span>
                </div>
              </section>

              <div class="latex-studio-resizer${s.viewMode !== "split" ? " hidden" : ""}" id="latex-studio-resizer" title="Arraste para redimensionar (duplo clique para 50/50)"></div>

              <section class="latex-studio-pane${s.viewMode === "editor" ? " hidden" : ""}" id="latex-studio-preview-pane">
                <div class="latex-studio-preview-head">
                  <div class="latex-studio-motor-seg" role="group" aria-label="Motor de preview">
                    <button type="button" data-lx-engine="instant" title="Instantâneo" aria-label="Instantâneo" aria-pressed="${s.engine === "instant"}" class="${s.engine === "instant" ? "active" : ""}" onclick="LatexStudio.setEngine('instant')">
                      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>
                    </button>
                    <button type="button" data-lx-engine="pdf" title="PDF Real" aria-label="PDF Real" aria-pressed="${s.engine === "pdf"}" class="${s.engine === "pdf" ? "active" : ""}" onclick="LatexStudio.setEngine('pdf')">
                      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M9 13h6M9 17h4"/></svg>
                    </button>
                  </div>
                  <div id="latex-studio-pdf-toolbar" class="latex-studio-pdf-toolbar flex items-center gap-1${s.engine !== "pdf" ? " hidden" : ""}">
                    <button type="button" onclick="LatexStudio.goToPdfPage(LatexStudio.state.pdfPage-1)" title="Página anterior" aria-label="Página anterior" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&lsaquo;</button>
                    <div class="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300 h-7">
                      <input id="latex-studio-pdf-page-input" type="number" min="1" max="${s.pdfNumPages || 1}" value="${s.pdfPage}" aria-label="Página" onchange="LatexStudio.goToPdfPage(parseInt(this.value || '1', 10))" class="w-11 h-7 px-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-center text-xs tabular-nums outline-none focus:ring-2 focus:ring-brand-500" />
                      <span id="latex-studio-pdf-page-info" class="tabular-nums text-slate-400">/ ${s.pdfNumPages || 1}</span>
                    </div>
                    <button type="button" onclick="LatexStudio.goToPdfPage(LatexStudio.state.pdfPage+1)" title="Próxima página" aria-label="Próxima página" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">&rsaquo;</button>
                    <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
                    <button type="button" onclick="LatexStudio.setPdfZoom(LatexStudio.state.pdfScale-0.15)" title="Diminuir zoom (Ctrl+scroll)" aria-label="Diminuir zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">-</button>
                    <button type="button" id="latex-studio-pdf-zoom-btn" onclick="LatexStudio.setPdfZoom(1)" title="Ajustar à largura"></button>
                    <button type="button" onclick="LatexStudio.setPdfZoom(LatexStudio.state.pdfScale+0.15)" title="Aumentar zoom (Ctrl+scroll)" aria-label="Aumentar zoom" class="h-7 px-2 inline-flex items-center justify-center rounded-lg text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">+</button>
                  </div>
                  <div class="latex-studio-preview-head-end">
                  <button type="button" class="latex-studio-head-toggle" onclick="LatexStudio.togglePreviewHead()" title="Recolher barra do preview" aria-label="Recolher barra do preview"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 15l6-6 6 6"/></svg></button>
                  <button type="button" class="latex-studio-bridge-status off" id="latex-studio-bridge-status"
                    onclick="LatexStudio.startBridge()" title="Ligar o servidor LaTeX">
                    <span class="bridge-dot"></span><span>Ligar servidor</span>
                  </button>
                  </div>
                </div>
                <button type="button" class="latex-studio-head-toggle latex-studio-head-show" onclick="LatexStudio.togglePreviewHead()" title="Mostrar barra do preview" aria-label="Mostrar barra do preview"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M6 9l6 6 6-6"/></svg></button>
                <div class="latex-studio-paper-scroll" id="latex-studio-paper-scroll">
                  <div class="latex-studio-bridge-notice" id="latex-studio-bridge-notice">
                    <h3><span class="bridge-dot"></span>PDF real indisponível — bridge não conectada</h3>
                    <p>Para compilar com TeX Live / MiKTeX / Tectonic localmente, execute <code>server/Windows/start_latex_bridge.ps1</code> (ou <code>server/start_latex_bridge.sh</code> / <code>.bat</code>) na porta <code>8766</code>.</p>
                    <div class="notice-actions">
                      <button type="button" class="latex-studio-btn primary" onclick="LatexStudio.startBridge()">Ligar servidor</button>
                      <button type="button" class="latex-studio-btn" onclick="LatexStudio.setEngine('instant')">Usar preview instantâneo</button>
                      <button type="button" class="latex-studio-btn" onclick="LatexStudio.state.logOpen=true; LatexStudio.renderLogDrawer();">Ver log de compilação</button>
                    </div>
                  </div>
                  <article class="latex-studio-paper${s.paperLightMode ? "" : " dark"}${s.engine !== "instant" ? " hidden" : ""}" id="latex-studio-sheet"></article>
                  <div id="latex-studio-pdf-wrap" class="latex-studio-pdf-wrap${s.engine !== "pdf" ? " hidden" : ""}">
                    <div id="latex-studio-pdf-canvas-wrap" class="latex-studio-pdf-canvas-wrap"></div>
                  </div>
                </div>
              </section>
            </div>

            <aside class="latex-studio-toc${s.tocOpen ? " open" : ""}" id="latex-studio-toc-aside" aria-label="Sumário">
              <div class="latex-studio-toc-head">
                <span>Sumário</span>
                <button type="button" class="latex-studio-toc-close" onclick="LatexStudio.state.tocOpen=false; document.getElementById('latex-studio-toc-aside')?.classList.remove('open'); document.getElementById('latex-studio-toc-btn')?.classList.remove('on');">✕</button>
              </div>
              <div class="latex-studio-toc-list" id="latex-studio-toc-list"></div>
            </aside>
          </div>

          <section class="latex-studio-log-drawer${s.logOpen ? " open" : ""}" id="latex-studio-log-drawer" aria-label="Log de compilação">
            <div class="latex-studio-log-head">
              <span class="label">Log de compilação</span>
              <span class="log-summary" id="latex-studio-log-summary"></span>
              <button type="button" class="log-close" onclick="LatexStudio.state.logOpen=false; LatexStudio.renderLogDrawer();">✕</button>
            </div>
            <div class="latex-studio-log-body" id="latex-studio-log-body"></div>
          </section>

          <!-- Janela flutuante de arquivos do projeto -->
          <section class="latex-studio-files-win${this.explorer.open ? " open" : ""}" id="latex-studio-files-win" role="dialog" aria-label="Gerenciador de arquivos do LaTeX">
            <div class="latex-studio-files-head" id="latex-studio-files-head">
              <span class="latex-studio-files-title">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
                <span>Gerenciador de arquivos</span><span class="files-win-module">LaTeX</span>
                <span class="proj" id="latex-studio-files-proj">${escHtml(proj?.name || "")}</span>
              </span>
              <button type="button" class="latex-studio-files-close" onclick="LatexStudio.toggleFilesWin(false)" title="Fechar janela">✕</button>
            </div>
            <div class="latex-studio-ex-shell" id="latex-studio-ex-shell" tabindex="0">
              <div class="latex-studio-ex-nav">
                <button type="button" class="latex-studio-ex-back-btn" id="latex-studio-ex-back" title="Voltar" disabled>←</button>
                <div class="latex-studio-ex-crumbs" id="latex-studio-ex-crumbs"></div>
                <div class="latex-studio-ex-actions">
                  <button type="button" class="latex-studio-ex-action-btn" onclick="LatexStudio.createFile('tex')" title="Novo arquivo .tex">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M12 12v6M9 15h6"/></svg>
                  </button>
                  <button type="button" class="latex-studio-ex-action-btn" onclick="LatexStudio.createFolder()" title="Nova pasta">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path stroke-linecap="round" d="M12 11v6M9 14h6"/></svg>
                  </button>
                  <button type="button" class="latex-studio-ex-action-btn" onclick="document.getElementById('latex-studio-import-input')?.click()" title="Importar arquivo">
                    <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
                  </button>
                </div>
              </div>
              <div class="latex-studio-ex-grid" id="latex-studio-ex-grid"></div>
              <div class="latex-studio-ex-foot">
                <span id="latex-studio-ex-count"></span>
                <span class="latex-studio-ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
              </div>
            </div>
          </section>
          <div id="latex-studio-ex-ctx" class="latex-studio-ex-ctx" role="menu"></div>
          <input id="latex-studio-import-input" type="file" multiple accept=".tex,.bib,.sty,.cls,.png,.jpg,.jpeg,.webp,.svg,.gif" hidden onchange="LatexStudio.handleImportFiles(this.files); this.value='';" />
        </div>
      `;

      this.bindViewDock();
      this.bindResizer();
      this.bindExplorerWindow();
      window.DiskFolders?.attach("latex", document.getElementById("latex-studio-files-win"), document.getElementById("latex-studio-ex-shell"));
      this.syncConfigSwitches();
      this.renderFileTabs();
      this.syncEditorVisuals();
      this.applySplit();
      this.renderInstantPreview(false);
      this.updateBridgeStatusUI();
      this.checkBridgeHealth();
      if (this.explorer.open) this.renderExplorer();
    },

    bindViewDock() {
      const dock = document.getElementById("latex-studio-view-dock");
      if (!dock) return;
      dock.addEventListener("pointerdown", (ev) => { this._lastViewPointerType = ev.pointerType || "mouse"; });
      dock.querySelectorAll("[data-lx-view]").forEach(btn => {
        btn.addEventListener("click", (ev) => {
          const isTouch = ev.detail !== 0 && (this._lastViewPointerType === "touch" || this._lastViewPointerType === "pen");
          if (isTouch && !btn.classList.contains("revealed")) {
            dock.querySelectorAll("[data-lx-view]").forEach(o => o.classList.remove("revealed", "closed"));
            btn.classList.add("revealed");
            return;
          }
          if (isTouch) { btn.classList.remove("revealed"); btn.classList.add("closed"); }
          this.setViewMode(btn.dataset.lxView);
        });
      });
      dock.addEventListener("mouseleave", () => {
        dock.querySelectorAll("[data-lx-view]").forEach(b => b.classList.remove("revealed", "closed"));
      });
    },

    bindResizer() {
      const rz = document.getElementById("latex-studio-resizer");
      const split = document.getElementById("latex-studio-split");
      if (!rz || !split) return;
      let dragging = false;
      document.getElementById("latex-studio-paper-scroll")?.addEventListener("wheel", (ev) => {
        if (!ev.ctrlKey || this.state.engine !== "pdf" || !this.state.lastPdfBase64) return;
        ev.preventDefault(); // impede o zoom da página inteira do navegador
        const delta = Math.max(-100, Math.min(100, ev.deltaY));
        this.setPdfZoom(this.state.pdfScale * Math.exp(-delta * 0.0015), { x: ev.clientX, y: ev.clientY });
      }, { passive: false });
      this.updatePdfZoomLabel();
      this.bindImageDrop();
      this.bindSync();
      this.bindGutterResize();
      rz.addEventListener("pointerdown", (ev) => { dragging = true; try { rz.setPointerCapture(ev.pointerId); } catch (_) {} ev.preventDefault(); });
      rz.addEventListener("pointermove", (ev) => {
        if (!dragging) return;
        const r = split.getBoundingClientRect();
        this.state.splitRatio = Math.min(80, Math.max(20, ((ev.clientX - r.left) / Math.max(1, r.width)) * 100));
        this.applySplit();
      });
      rz.addEventListener("pointerup", () => { dragging = false; this.persistPrefs(); });
      rz.addEventListener("dblclick", () => { this.state.splitRatio = 50; this.applySplit(); this.persistPrefs(); });
    },

    bindExplorerWindow() {
      const win = document.getElementById("latex-studio-files-win");
      const head = document.getElementById("latex-studio-files-head");
      const grid = document.getElementById("latex-studio-ex-grid");
      const shell = document.getElementById("latex-studio-ex-shell");
      const backBtn = document.getElementById("latex-studio-ex-back");
      if (!win || !head || !grid || !shell) return;

      if (backBtn) {
        backBtn.addEventListener("click", () => {
          const dir = dirOf(this.explorer.cwd);
          this.explorer.cwd = dir;
          this.explorer.selected = null;
          this.renderExplorer();
        });
      }

      let dragWin = null;
      head.addEventListener("pointerdown", (ev) => {
        if (ev.target.closest("button")) return;
        const r = win.getBoundingClientRect();
        dragWin = { dx: ev.clientX - r.left, dy: ev.clientY - r.top };
        try { head.setPointerCapture(ev.pointerId); } catch (_) {}
        ev.preventDefault();
      });
      head.addEventListener("pointermove", (ev) => {
        if (!dragWin) return;
        win.style.left = `${Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - dragWin.dx))}px`;
        win.style.top = `${Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - dragWin.dy))}px`;
      });
      ["pointerup", "pointercancel"].forEach(n => head.addEventListener(n, () => { dragWin = null; }));

      grid.addEventListener("click", () => {
        this.closeExplorerCtx();
        if (this.explorer.selected) { this.explorer.selected = null; this.renderExplorer(); }
      });
      grid.addEventListener("contextmenu", (ev) => {
        if (ev.target.closest(".latex-studio-ex-tile")) return;
        ev.preventDefault();
        this.openExplorerCtx(ev.clientX, ev.clientY, [
          { label: "Novo arquivo .tex", onClick: () => this.createFile("tex") },
          { label: "Novo arquivo .bib", onClick: () => this.createFile("bib") },
          { label: "Nova pasta", onClick: () => this.createFolder() },
          { sep: true },
          { label: "Importar arquivo…", onClick: () => document.getElementById("latex-studio-import-input")?.click() }
        ]);
      });

      shell.addEventListener("keydown", (ev) => {
        if (this.explorer.renaming || ev.target.closest("button, input")) return;
        const sel = this.explorer.selected;
        if (ev.key === "F2" && sel) { ev.preventDefault(); this.explorer.renaming = sel; this.renderExplorer(); }
        else if (ev.key === "Delete" && sel) { ev.preventDefault(); this.deleteExplorerItem(sel.kind, sel.id); }
        else if (ev.key === "Enter" && sel) { ev.preventDefault(); this.openExplorerItem(sel.kind, sel.id); }
        else if (ev.key === "Backspace" && this.explorer.cwd) {
          ev.preventDefault();
          this.explorer.cwd = dirOf(this.explorer.cwd);
          this.renderExplorer();
        }
      });
    },

    /* API exportada para testes */
    parseLatexProject,
    parseBibTex,
    buildZipBytes,
    TEMPLATES
  };

  root.LatexStudio = LatexStudio;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = LatexStudio;
  }
})(typeof window !== "undefined" ? window : globalThis);
