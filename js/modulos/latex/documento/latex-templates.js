/* Os modelos de um projeto novo, a paleta de símbolos e os comandos sugeridos ao escrever. */
(function (root) {
  "use strict";
  const { genId } = root.LatexFiles;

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

  root.LatexTemplates = {
    TEMPLATES, createProject, SYMBOL_GROUPS, LATEX_COMMANDS
  };
})(typeof window !== "undefined" ? window : globalThis);
