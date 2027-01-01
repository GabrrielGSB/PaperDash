// O resultado do Markdown: o texto que aparece, dinheiro e fórmulas, código de fora, o sumário e o que é exportado em .md, .html e PDF.
// A limpeza do DOMPurify e o desenho do Mermaid não estão aqui: os dois precisam de um navegador.
//   node tests/markdown/resultado.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrirMarkdown, El, plain } from "./mesa.mjs";

const mesa = abrirMarkdown(), { M, html, escrever, el, baixados } = mesa;
const texto = (h) => h.replace(/<[^>]*>/g, "").trim(), titulosDe = (h) => [...h.matchAll(/<h(\d)[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => [Number(m[1]), texto(m[2]).replace(/\s+/g, " ")]);

test("cada marca do Markdown aparece como deve", () => {
  const casos = {
    "**a**": /<strong>a<\/strong>/, "*a*": /<em>a<\/em>/, "~~a~~": /<del>a<\/del>/, "`a`": /<code>a<\/code>/, "# a": /<h1[^>]*>a<\/h1>/, "- a\n- b": /<ul>\s*<li>a<\/li>\s*<li>b/, "1. a": /<ol>\s*<li>a/, "- [x] a": /<input[^>]*checked[^>]*>\s*a/,
    "> a": /<blockquote>\s*<p>a/, "---": /<hr/, "|a|b|\n|-|-|\n|1|2|": /<td>2<\/td>/, "```js\na\n```": /<pre><code class="language-js">a/, "[a](https://x.com)": /<a href="https:\/\/x\.com" target="_blank" rel="noopener noreferrer">a<\/a>/, "[a](#b)": /<a href="#b">a/, "![a](https://x.com/b.png)": /<img src="https:\/\/x\.com\/b\.png" alt="a"/
  };
  for (const [md, espera] of Object.entries(casos)) assert.match(html(md), espera, md);
});

test("dinheiro continua dinheiro, e fórmula continua fórmula", () => {
  for (const md of ["Custa R$ 5,00 e o outro R$ 10,00.", "R$5 ou R$10", "US$ 3 a US$ 4", "de \\$5 a \\$6", "só um $ aqui", "`$x$`", "```\n$x$ e $y$\n```"]) {
    const h = html(md);
    assert.doesNotMatch(h, /katex/, md);
    assert.equal(texto(h), md.replace(/\\\$/g, "$").replace(/```\n?|`/g, "").trim(), md);
  }
  for (const [md, quantas] of [["$x^2$", 1], ["Se $a$ e $b$, então $c$.", 3], ["$$\nx + y\n$$", 1], ["R$ 5 e $n$ e R$ 6", 1], ["**$x$** e *$y$*", 2], ["| $a$ | $b$ |\n|-|-|\n| $c$ | 1 |", 3]]) {
    assert.equal(html(md).match(/class="katex"/g)?.length, quantas, md);
    assert.doesNotMatch(html(md), /PDMATH/, "nenhuma marca interna sobra no texto");
  }
});

test("texto de fora não vira código da página", () => {
  for (const md of ["<script>alert(1)</script>", "<img src=x onerror=alert(1)>", "[a](javascript:alert(1))", "[a](JaVaScRiPt:alert(1))", "![a](javascript:alert(1))", "![a](data:text/html;base64,AAAA)", '[a](https://x.com "\\" onclick=\\"alert(1)")', "`<b onclick=alert(1)>`", "# <svg onload=alert(1)>", '![a" onerror="alert(1)](https://x.com/a.png)']) {
    const h = html(md), tags = h.match(/<[a-z][^>]*>/gi) || [];
    for (const tag of tags) assert.ok(!/^<(script|svg|iframe)/i.test(tag) && !/\son\w+\s*=/i.test(tag.replace(/"[^"]*"/g, '""')) && !/(href|src)="\s*(javascript|data:text)/i.test(tag), `${md}: ${tag}`);
  }
});

test("a tela mostra o nome e o texto do documento sem deixá-los virar HTML", () => {
  const q = abrirMarkdown(), mal = '"><img src=x onerror=alert(1)></textarea>';
  Object.assign(q.M.getActiveDoc(), { title: `${mal}.md`, content: mal });
  for (const modo of ["editor", "split", "preview"]) for (const aberto of [false, true]) {
    Object.assign(q.M.state, { viewMode: modo, tocOpen: aberto, formatBarOpen: aberto });
    q.montarTela();
    const tela = q.el("main-content").innerHTML;
    assert.doesNotMatch(tela, /<img src=x/);
    assert.doesNotMatch(tela, /undefined|NaN|\[object/);
    assert.equal(tela.includes('id="md-studio-textarea"'), modo !== "preview");
    assert.equal(tela.includes('id="md-studio-preview"'), modo !== "editor");
  }
});

/* ---------- sumário ---------- */

test("o sumário tem os mesmos títulos do resultado, na mesma ordem e no mesmo nível", () => {
  const blocos = ["# Um", "## Dois ##", "### Três *itálico*", "Sublinhado\n===", "Outro\n---", "> # Citado", "texto\n# colado", "    # código", "```\n# código\n```", "~~~\n# código\n```\n# ainda\n~~~", "- item", "* * *", "#semespaço", "$$\n# fórmula\n$$", "duas\nlinhas\n===", "####### sete", "|a|\n|-|\n|b|", "# "];
  let seed = 5;
  const sorteio = (n) => (seed = (seed * 16807) % 2147483647) % n;
  const confere = (md) => assert.deepEqual(plain(M.parseHeadings(md).map((h) => [h.level, h.text.trim()])), titulosDe(html(md)).filter(([, t]) => t), JSON.stringify(md));
  for (const bloco of blocos) confere(bloco);
  blocos.splice(blocos.indexOf("- item"), 1); // com recuo depois de uma lista: o teste seguinte
  blocos[blocos.findIndex((b) => b.startsWith("~~~"))] = "~~~\n# código\n~~~"; // crases soltas dentro do ~~~ se juntam às do bloco seguinte
  for (let i = 0; i < 300; i++) confere(Array.from({ length: 2 + sorteio(5) }, () => blocos[sorteio(blocos.length)]).join("\n\n"));
});

test("título dentro de um item de lista também entra no sumário", () => {
  for (const md of ["- item\n\n    # Dentro\n\n# Fora", "- # Dentro\n\n# Fora"]) assert.deepEqual(plain(M.parseHeadings(md).map((h) => h.text)), ["Dentro", "Fora"], md);
});

test("clicar no sumário leva o cursor à linha do título", () => {
  escrever("intro\n\n# Um\n\ntexto\n\n## Dois\nfim", 0);
  const [um, dois] = M.parseHeadings(M.getActiveDoc().content);
  M.jumpToHeading(dois.line, 1);
  assert.equal(mesa.ta.value.slice(mesa.ta.selectionStart), "## Dois\nfim");
  M.jumpToHeading(um.line, 0);
  assert.equal(mesa.ta.value.slice(mesa.ta.selectionStart).split("\n")[0], "# Um");
});

/* ---------- exportar ---------- */

test("o .md exportado é o texto do documento, sem tirar nem pôr", async () => {
  const conteudo = "# Ação\n\n$x$ & <b> \\$ 😀\n\ttab  \n";
  escrever(conteudo);
  M.getActiveDoc().title = "Nota.md";
  baixados.length = 0;
  M.exportMd();
  assert.equal(await baixados[0].text(), conteudo);
  assert.match(baixados[0].type, /markdown/);
});

test("o .html exportado abre sozinho: título, conteúdo, acentos e fórmula uma vez só, sem nada da internet", async () => {
  escrever("# Ação\n\nTexto com $E=mc^2$.");
  M.getActiveDoc().title = "a <b> & c.md";
  M.renderPreview();
  baixados.length = 0;
  M.exportHtml();
  const saida = await baixados[0].text();
  assert.match(saida, /^<!DOCTYPE html>/);
  assert.match(saida, /<meta charset="UTF-8"/);
  assert.match(saida, /<title>a &lt;b&gt; &amp; c<\/title>/);
  assert.match(saida, /<h1[^>]*>Ação<\/h1>/);
  assert.match(saida.split("</style>")[0], /\.katex-html\s*\{\s*display:\s*none/);
  assert.match(saida, /<math/);
  assert.doesNotMatch(saida, /<(script|link)\b|url\(/);
});

test("a imagem do documento vai junto no .md e no .html, mesmo só com o editor aberto", async () => {
  const imagem = "data:image/png;base64,iVBORw0KGgo=", registro = { asset_id: "md-img-1", data_url: imagem };
  const q = abrirMarkdown({ extras: { DB: { available: true, getBoardAsset: async () => registro } } }), { getElementById } = q.ctx.document;
  q.ctx.document.getElementById = (id) => (id === "md-studio-preview" ? null : getElementById(id));
  q.escrever("![foto](pd-asset://md-img-1)");
  for (const exportar of ["exportMd", "exportHtml"]) {
    q.baixados.length = 0;
    await q.M[exportar]();
    assert.ok((await q.baixados[0].text()).includes(imagem), exportar);
  }
});

test("o PDF sai inteiro: todas as páginas, no tamanho A4, com cada parte no endereço que ele informa", async () => {
  const jpg = `data:image/jpeg;base64,${Buffer.from("imagem de mentira").toString("base64")}`, fatias = [];
  const q = abrirMarkdown({ extras: { ensureVendor: async () => {}, html2canvas: async () => ({ width: 1588, height: 5000 }) } });
  q.ctx.document.createElement = () => Object.assign(new El(), { toDataURL() { fatias.push(this.height); return jpg; }, getContext: () => ({ fillRect() {}, drawImage() {} }) });
  await q.M.exportPdf();
  assert.deepEqual(q.avisos.at(-1), ["PDF baixado!", "success"]);
  assert.equal(fatias.reduce((a, b) => a + b, 0), 5000, "nenhum pedaço do documento fica de fora nem se repete");
  const bytes = Buffer.from(await q.baixados[0].arrayBuffer()), pdf = bytes.toString("latin1");
  assert.equal(pdf.match(/\/Type \/Page /g).length, fatias.length);
  assert.match(pdf, new RegExp(`/Count ${fatias.length} `));
  assert.match(pdf, /\/MediaBox \[0 0 595\.28 841\.89\]/);
  const xref = Number(pdf.match(/startxref\n(\d+)/)[1]), linhas = pdf.slice(xref).split("\n");
  assert.equal(linhas[0], "xref");
  linhas.slice(3, 3 + Number(linhas[1].split(" ")[1]) - 1).forEach((linha, i) => assert.ok(pdf.slice(Number(linha.slice(0, 10))).startsWith(`${i + 1} 0 obj`), `parte ${i + 1}`));
});

test("se o PDF falhar, avisa e não baixa nada", async () => {
  const q = abrirMarkdown({ extras: { ensureVendor: async () => {}, html2canvas: async () => { throw new Error("sem memória"); } } });
  await q.M.exportPdf();
  assert.deepEqual([q.avisos.at(-1)[1], q.baixados.length], ["error", 0]);
});

test("salvar na pasta leva cada documento no caminho das pastas dele", () => {
  const q = abrirMarkdown({ salvo: { docs: [{ id: "a", title: "A.md", content: "1", parentId: "g" }, { id: "b", title: "B.md", content: "2", parentId: null }], folders: [{ id: "f", name: "F", parentId: null }, { id: "g", name: "G", parentId: "f" }], foldersV2Applied: true } });
  assert.deepEqual(plain(q.M.arquivos.all()), [{ path: ["F", "G"], name: "A.md", data: "1" }, { path: [], name: "B.md", data: "2" }]);
});
