// A folha instantânea: numeração, referências, textos, listas, tabelas, figuras e avisos. Nada do que foi escrito pode sumir.
import test from "node:test";
import assert from "node:assert/strict";
import { abrirLatex, arq, limpo, PNG } from "./mesa.mjs";

const app = abrirLatex(), { folha } = app;
const html = (corpo, opts) => limpo(folha(corpo, opts).html);
const mensagens = (corpo, opts) => Array.from(folha(corpo, opts).diagnostics, (d) => `${d.file}:${d.line} ${d.message}`);

test("\\ref mostra o número certo antes e depois da figura, da tabela e da equação", () => {
  const corpo = `REFS
\\begin{figure}
\\caption{A}
\\label{fig:a}
\\end{figure}
\\begin{table}\\label{tab:a}\\end{table}
\\begin{align}
a
\\end{align}
\\begin{equation*}
s
\\end{equation*}
\\begin{equation}\\label{eq:a}
x
\\end{equation}
\\begin{figure*}\\label{solto}\\end{figure*}
\\begin{lemma}\\label{lema}t\\end{lemma}
\\section{S}\\label{sec:s}
REFS`.replaceAll("REFS", "R \\ref{fig:a} \\ref{tab:a} \\eqref{eq:a} \\ref{solto} \\ref{lema} \\ref{sec:s}.\n");
  const out = html(corpo), refs = [...out.matchAll(/<p>R (.*?)\.<\/p>/g)].map((m) => m[1].replace(/<[^>]+>/g, ""));
  assert.deepEqual(refs, ["1 1 (2) 2 1 1", "1 1 (2) 2 1 1"], out);
  assert.ok(out.includes("Figura 1:") && out.includes("(2)</span></div>"));
  for (const key of ["fig:a", "tab:a", "eq:a", "solto", "lema", "sec:s"]) assert.equal(out.split(`id="lx-lbl-${key}"`).length, 2, `${key} tem um lugar para onde ir`);
});

test("seções e capítulos: números, asterisco e reinício", () => {
  const nums = (corpo) => Array.from(folha(corpo).toc, (t) => `${t.num} ${t.title}`);
  assert.deepEqual(nums("\\section{A}\n\\subsection{B}\n\\subsubsection{C}\n\\section*{D}\n\\section{E}\n\\subsection{\\textbf{F}}"), ["1 A", "1.1 B", "1.1.1 C", "• D", "2 E", "2.1 F"]);
  assert.deepEqual(nums("\\chapter{A}\n\\section{B}\n\\chapter{C}\n\\section{D}"), ["1 A", "1.1 B", "2 C", "2.1 D"]);
});

test("texto na mesma linha do \\begin e do \\end aparece", () => {
  for (const env of ["abstract", "quote", "center", "theorem", "proof", "minipage", "multicols"]) {
    const arg = { minipage: "{5cm}", multicols: "{2}" }[env] || "";
    const out = html(`antes \\begin{${env}}${arg}um\ndois\\end{${env}} depois\n\n\\begin{${env}}${arg}três\\end{${env}}\nfim`);
    for (const palavra of ["antes", "um", "dois", "depois", "três", "fim"]) assert.ok(out.includes(palavra), `${env}: ${palavra} em ${out}`);
  }
  assert.equal(html("\\begin{equation} x=1 \\end{equation}\nResto"), '<div class="equation">⟦x=1⟧<span class="eq-num">(1)</span></div>\n<p>Resto</p>');
  const { L } = app, junto = L.parseLatexProject({ entrypoint: "main.tex", files: [arq("m", "main.tex", "\\begin{document}Início\nfim\\end{document} fora")] });
  assert.match(limpo(junto.html), /^<p>Início\s+fim<\/p>$/);
});

test("documentos montados ao acaso não perdem nenhuma palavra", () => {
  let n = 0, seed = 11;
  const w = () => `palavra${++n}z`, sorteio = (max) => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % max; };
  const formas = [
    w, () => `\\textbf{${w()} \\emph{${w()}}}`, () => `\\begin{itemize}\n\\item ${w()} $x$\n\\begin{enumerate}\\item ${w()}\n\\end{enumerate}\n\\item ${w()}\\end{itemize}`, () => `\\begin{equation}\nx\n\\end{equation} ${w()}`,
    () => `\\section{${w()}} ${w()}`, () => `${w()} \\begin{center} ${w()} \\end{center} ${w()}`, () => `\\begin{table}\n\\begin{tabular}{l|c}\n${w()} & ${w()} \\\\ \\hline\n${w()} & 2\\\\[2pt]\n\\end{tabular}\n${w()}\n\\caption{${w()}}\n\\end{table}`,
    () => `${w()}\\footnote{${w()} $a$ \\textbf{${w()}}}`, () => `\\begin{verbatim}\n${w()} \\begin{x} % ${w()}\n\\end{verbatim}`, () => `\\verb|${w()}{$| ${w()}`, () => `\\begin{theorem}[${w()}]\n${w()}\n\n${w()}\\end{theorem}`,
    () => `\\begin{figure}\n\\includegraphics{${w()}}\\includegraphics{${w()}}\n${w()}\n\\caption{${w()} \\textit{${w()}}}\n\\end{figure}`, () => `$$ y $$ ${w()}`, () => `${w()} \\[ x \\] ${w()}`, () => `${w()} $a$$b$ ${w()}`, () => `${w()} \\\\ ${w()}`,
    () => `% oculto\n${w()}`, () => `\\begin{description}\\item[${w()}] ${w()}\\end{description}`, () => `\\begin{minipage}{5cm}${w()}\\end{minipage}`, () => `\\href{http://a.b}{${w()}}`, () => `custa \\$5 ${w()} 10\\% ${w()}`, () => `\\newpage ${w()}`
  ];
  for (let i = 0; i < 600; i++) {
    const src = Array.from({ length: 1 + sorteio(4) }, () => formas[sorteio(formas.length)]()).join(["\n\n", "\n", " "][sorteio(3)]), out = folha(src).html;
    assert.deepEqual((src.match(/palavra\d+z/g) || []).filter((p) => !out.includes(p)), [], src);
    assert.doesNotMatch(out, /[\u0001-\u0008]/, src);
  }
});

test("formatação dentro de formatação, notas com fórmula e código como foi escrito", () => {
  assert.equal(html("\\textbf{\\textit{oi}} \\emph{a \\texttt{b}}"), '<p><strong><em>oi</em></strong> <em>a <span class="texttt">b</span></em></p>');
  assert.match(html("Oi\\footnote{Vale $x^2$ e \\textbf{b}.}"), /<p>\[1\] Vale ⟦x\^2⟧ e <strong>b<\/strong>\.<\/p>/);
  assert.equal(html("\\verb|$x$ \\cite{a} %| fim"), "<p><code>$x$ \\cite{a} %</code> fim</p>");
  assert.equal(html("\\begin{verbatim}\n\\input{x}\n% nota <b>\n\\end{verbatim}"), '<pre class="verbatim">\\input{x}\n% nota &lt;b&gt;</pre>');
});

test("fórmulas: na linha, coladas, em bloco, em várias linhas e com macros", () => {
  assert.equal(html("A $a$$b$ e \\(c\\), \\$5 e \\$6.\n\nOutro"), "<p>A ⟦a⟧⟦b⟧ e ⟦c⟧, $5 e $6.</p>\n<p>Outro</p>");
  assert.equal(html("Temos \\[ x \\] e $$ y $$ fim").replace(/<\/?p>|\n/g, "").replace(/\s+/g, " "), 'Temos <div class="equation">⟦x⟧</div> e <div class="equation">⟦y⟧</div> fim');
  assert.match(html("\\begin{quote}\n$a +\nb$\n\\end{quote}"), /⟦a \+ b⟧/);
  assert.match(html("$A=\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$ fim"), /^<p>⟦A=.*⟧ fim<\/p>$/);
  const pre = "\\newcommand{\\R}{\\mathbb{R}}\n\\newcommand\\N{\\mathbb{N}}\n\\newcommand{\\dois}[2]{\\frac{#1}{#2}}\n\\DeclareMathOperator{\\posto}{posto}\n", out = folha("$\\R \\N \\dois{a}{b} \\posto$", { pre }).html;
  assert.doesNotMatch(out, /#cc0000|katex-error/, "comando desconhecido sairia em vermelho");
  assert.match(folha("$\\naoexiste$").html, /#cc0000/);
});

test("listas dentro de listas, com termo e com fórmula", () => {
  assert.equal(html("\\begin{itemize}\n\\item a\n\\begin{enumerate}\n\\item b\n\\end{enumerate}\n\\item c\n\\end{itemize}").replace(/<\/?p>/g, ""), "<ul><li>a<ol><li>b</li></ol></li><li>c</li></ul>");
  assert.match(html("\\begin{description}\n\\item[Termo] def\n\\end{description}"), /<li><strong>Termo<\/strong> def<\/li>/);
  assert.match(html("\\begin{enumerate}\n\\item a\n\\begin{equation}\nx\n\\end{equation}\n\\end{enumerate}"), /<li>.*a.*<div class="equation">⟦x⟧/);
});

test("tabelas: células com \\&, colunas de largura fixa, linhas e tabela solta", () => {
  const celulas = (corpo) => [...html(corpo).matchAll(/<t[hd](?: [^>]*)?>(.*?)<\/t[hd]>/g)].map((m) => m[1]);
  assert.deepEqual(celulas("\\begin{table}\n\\begin{tabular}{p{3cm}r}\n\\toprule\nR\\&D & b \\\\\n\\midrule\n1 & $x$ \\\\[2pt]\n\\bottomrule\n\\end{tabular}\n\\end{table}"), ["R&amp;D", "b", "1", "⟦x⟧"]);
  assert.deepEqual(celulas("\\begin{tabular}{|l|c|}\\hline A & B \\\\ \\hline 1 & 2 \\\\ \\hline\\end{tabular}"), ["A", "B", "1", "2"]);
  assert.match(html("\\begin{tabular}{lr}\na & b \\\\ \\hline\n1 & 2\n\\end{tabular}"), /<tr class="hline"><td>1<\/td><td class="r">2<\/td>/);
});

test("imagens: com ./, sem extensão, com largura e a que falta", () => {
  const outros = [arq("i", "fig/a.png", PNG)];
  for (const ref of ["fig/a.png", "./fig/a.png", "fig/a", "a.png"]) assert.ok(html(`\\includegraphics[width=0.5\\textwidth]{${ref}}`, { outros }).includes(`<img src="${PNG}" alt="fig/a.png" style="width:50%" />`.replace("fig/a.png", ref.replace("./", ""))), ref);
  assert.deepEqual(mensagens("\n\\includegraphics{nada}", { outros }), ["main.tex:3 Imagem não encontrada no projeto: nada"]);
});

test("\\input: com ./, dois na linha, dentro de outro, em círculo e ausente", () => {
  const outros = [arq("a", "cap/a.tex", "AAA \\input{b}"), arq("b", "b.tex", "BBB"), arq("c", "c.tex", "CCC\n\\input{c}")];
  assert.deepEqual(html("x \\input{./cap/a} y \\input{b} z", { outros }).replace(/<[^>]+>/g, "").match(/\w+/g), ["x", "AAA", "BBB", "y", "BBB", "z"]);
  assert.deepEqual(mensagens("\\input{c}", { outros }), ["c.tex:1 Inclusão circular detectada: c.tex"]);
  assert.deepEqual(mensagens("% \\input{nada}\n\\input{nada}"), ["main.tex:3 Arquivo não encontrado em \\input{nada}."]);
});

test("título, acentos por comando, aspas e comandos comuns", () => {
  assert.match(html("\\maketitle", { pre: "\\title[curto]{Longo}\n\\author{Ana \\and Rui}\n\\date{2026}\n" }), /<h1 class="doc-title">Longo<\/h1>\s*<div class="doc-author">Ana\s+·\s+Rui<\/div>\s*<div class="doc-date">2026<\/div>/);
  assert.equal(html("Caf\\'e e a\\c{c}\\~{a}o, ``oi'' \\ldots{} 10--20"), "<p>Café e ação, “oi” … 10–20</p>");
  assert.equal(html("\\noindent Oi\\\\tchau \\vspace{1cm}% nota"), "<p>Oi<br>tchau </p>");
  assert.match(html("\\url{http://a.b/x%20y} \\href{http://c.d}{\\textbf{oi}}"), /href="http:\/\/a\.b\/x%20y".*href="http:\/\/c\.d"[^>]*><strong>oi<\/strong>/);
});

test("citações: ordem, a que falta e os dados do .bib", () => {
  const outros = [arq("b", "r.bib", '@article{a, author={Jos{\\\'e} Silva}, title={O {IEEE} de {X}}, journal="Rev", year=2020}\n@book{b, title={B}}')];
  const corpo = "\\cite{b} \\citep[p. 2]{a,b} \\cite{zz}", out = html(corpo, { outros });
  assert.deepEqual(out.match(/\[(?:\d|\?)\]/g).slice(0, 4), ["[1]", "[2]", "[1]", "[?]"]);
  assert.match(out, /id="lx-bib-a">\[2\] José Silva\. <em>O IEEE de X<\/em>\. Rev\. 2020\./);
  assert.deepEqual(mensagens(corpo, { outros }), ["main.tex:2 Citação indefinida: \\cite{zz}"]);
});

test("título do .bib com chaves dentro de chaves aparece", () => {
  assert.match(html("\\cite{a}", { outros: [arq("b", "r.bib", "@book{a, title={{O caso {{X}}}}}")] }), /<em>O caso X<\/em>/);
});

test("avisa ambiente aberto e referência que não existe; HTML digitado não vira HTML", () => {
  assert.deepEqual(mensagens("a\n\\begin{itemize}\n\\item x"), ["main.tex:3 Ambiente \\begin{itemize} não fechado."]);
  assert.deepEqual(mensagens("\\ref{nada}"), ["main.tex:2 Referência indefinida: \\ref{nada}"]);
  for (const corpo of ["<img src=x onerror=y>", "\\section{<img>}", "\\begin{theorem}[<img>]a\\end{theorem}", "\\footnote{<img>}", "\\begin{x}<img>\\end{x}", '\\url{"><img>}']) assert.doesNotMatch(folha(corpo).html, /<img/, corpo);
});

test("os modelos de projeto abrem sem avisos e com título e seções", () => {
  for (const modelo of app.L.TEMPLATES) {
    const res = app.L.parseLatexProject({ entrypoint: "main.tex", files: modelo.build() });
    assert.equal(res.diagnostics.length, 0, modelo.id);
    assert.ok(res.toc.length, modelo.id);
  }
});
