// Exportar o PDF com as marcações. Quem lê o resultado é o PDF.js, que não participa da gravação.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import vm from "node:vm";
import { deflateSync } from "node:zlib";

const root = new URL("../../", import.meta.url), file = (path) => fileURLToPath(new URL(path, root));
for (const name of ["pdf-document", "pdf-export"]) vm.runInThisContext(readFileSync(file(`js/modulos/pdf/exportar/${name}.js`), "utf8"));
const { build } = globalThis.PdfMarksExport;
const pdfjs = createRequire(import.meta.url)(file("vendor/pdfjs/pdf.min.js"));
pdfjs.GlobalWorkerOptions.workerSrc = file("vendor/pdfjs/pdf.worker.min.js");
const read = (bytes) => pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0, useSystemFonts: false }).promise;
const latin = (text) => Buffer.from(text, "latin1");

/* ---------- PDFs de teste ---------- */
const stream = (text) => `<</Length ${text.length}>>\nstream\n${text}\nendstream`;
// Três páginas: a segunda tem uma anotação e recorte; a terceira herda a caixa e vem girada
const objects = (rotate = 90) => [
  "<</Type/Catalog/Pages 2 0 R>>",
  "<</Type/Pages/Count 3/Kids[3 0 R 4 0 R]/MediaBox[0 0 600 800]>>",
  "<</Type/Page/Parent 2 0 R/Resources<</Font<</F1 6 0 R>>>>/Contents 7 0 R>>",
  `<</Type/Pages/Parent 2 0 R/Count 2/Rotate ${rotate}/Kids[5 0 R 9 0 R]>>`,
  "<</Type/Page/Parent 4 0 R/Rotate 0/CropBox[50 100 550 700]/Annots 8 0 R/Resources<</Font<</F1 6 0 R>>>>/Contents 7 0 R>>",
  "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  stream("BT /F1 24 Tf 60 700 Td (Texto \\(original\\)) Tj ET"),
  "[<</Type/Annot/Subtype/Text/Rect[100 200 120 220]/Contents(antiga)>>]",
  "<</Type/Page/Parent 4 0 R/Resources<</Font<</F1 6 0 R>>>>/Contents 7 0 R>>"
];
function classic(list = objects(), extra = "") {
  let out = "%PDF-1.4\n";
  const at = list.map((body, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${body}\nendobj\n`; return pos; });
  const start = out.length;
  out += `xref\n0 ${list.length + 1}\n0000000000 65535 f \n${at.map((p) => `${String(p).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${list.length + 1}/Root 1 0 R${extra}>>\nstartxref\n${start}\n%%EOF\n`;
  return latin(out);
}
// Objetos dentro de um grupo compactado, e o índice compactado com o previsor que os programas costumam usar
function packed(list = objects()) {
  const inside = [1, 2, 3, 4, 5, 6, 8, 9], pack = 10, table = 11, chunks = [latin("%PDF-1.5\n")], spots = new Map();
  const size = () => chunks.reduce((sum, c) => sum + c.length, 0), put = (num, dict, data) => { spots.set(num, size()); chunks.push(latin(`${num} 0 obj\n<<${dict}/Length ${data.length}>>\nstream\r\n`), data, latin("\nendstream\nendobj\n")); };
  spots.set(7, size());
  chunks.push(latin(`7 0 obj\n${list[6]}\nendobj\n`));
  let body = "", head = "";
  for (const num of inside) { head += `${num} ${body.length} `; body += `${list[num - 1]} `; }
  put(pack, `/Type/ObjStm/N ${inside.length}/First ${head.length}/Filter/FlateDecode`, deflateSync(latin(head + body)));
  const start = size();
  spots.set(table, start);
  const rows = Array.from({ length: 12 }, (_, num) => (inside.includes(num) ? [2, 0, pack, inside.indexOf(num)] : num ? [1, spots.get(num) >> 8, spots.get(num) & 255, 0] : [0, 0, 0, 255]));
  const coded = rows.flatMap((row, i) => [2, ...row.map((v, x) => (v - (i ? rows[i - 1][x] : 0)) & 255)]);
  put(table, "/Type/XRef/Size 12/Root 1 0 R/W[1 2 1]/Filter/FlateDecode/DecodeParms<</Predictor 12/Columns 4>>", deflateSync(Buffer.from(coded)));
  chunks.push(latin(`startxref\n${start}\n%%EOF`));
  return Buffer.concat(chunks);
}

const marks = [
  { kind: "highlight", page: 1, rects: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.03 }, { x: 0.1, y: 0.13, w: 0.2, h: 0.03 }], color: "#facc15", opacity: 0.4, comment: "Revisão: ação α (β) 😀\nsegunda linha", text: "Texto (original)" },
  { kind: "stroke", page: 1, points: [[0.2, 0.5], [0.4, 0.6], [0.6, 0.5]], color: "#2563eb", opacity: 1, width: 2.4, comment: "" },
  { kind: "highlight", page: 2, rects: [{ x: 0, y: 0, w: 0.5, h: 0.1 }], color: "#12ab9c", opacity: 0.38, comment: "", text: "" },
  { kind: "stroke", page: 3, points: [[0.1, 0.2]], color: "#db2777", opacity: 0.38, width: 14, comment: "na página girada" }
];
const near = (a, b, text) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.02, `${text}: ${a} ≠ ${b}`));

for (const [name, make] of [["índice simples", classic], ["índice e objetos compactados", packed]]) {
  test(`${name}: marcações, comentários e a página da lista`, async () => {
    const original = make(), { bytes, marks: done, comments } = await build(original, marks, { title: "Artigo.pdf" });
    assert.deepEqual([done, comments], [4, 2]);
    assert.ok(Buffer.from(bytes.subarray(0, original.length)).equals(original), "o que já estava no arquivo não muda");
    const doc = await read(bytes);
    assert.equal(doc.numPages, 4);
    const [first, second, third, last] = await Promise.all([1, 2, 3, 4].map((i) => doc.getPage(i))), notes = await first.getAnnotations();
    assert.deepEqual(notes.map((a) => a.subtype), ["Highlight", "Ink"]);
    assert.equal(notes[0].contentsObj.str, marks[0].comment);
    assert.ok(notes.every((a) => a.hasAppearance));
    near(notes[0].quadPoints[0].flatMap((p) => [p.x, p.y]), [60, 720, 240, 720, 60, 696, 240, 696], "grifo");
    near(notes[1].inkLists[0].flatMap((p) => [p.x, p.y]), [120, 400, 240, 320, 360, 400], "traço");
    const old = await second.getAnnotations();
    assert.deepEqual(old.map((a) => a.subtype), ["Text", "Highlight"], "a anotação que já existia continua");
    near(old[1].quadPoints[0].flatMap((p) => [p.x, p.y]), [50, 700, 300, 700, 50, 640, 300, 640], "grifo na página recortada");
    assert.equal(third.rotate, 90);
    assert.match((await first.getTextContent()).items.map((i) => i.str).join(""), /Texto \(original\)/);
    const list = (await last.getTextContent()).items.map((i) => i.str).join("|");
    for (const text of ["Comentários", "Artigo.pdf", "Página 1", "“Texto (original)”", "Revisão: ação ? (?) ?", "segunda linha", "Página 3 · desenho", "na página girada"]) assert.ok(list.includes(text), `${text} em ${list}`);
    assert.ok(!/(^|\|)\d+(\||$)/.test(list), "sem números soltos na lista");
    assert.ok(!/\/Font <<\/F1 \d+ 0 R>>>> \/Length/.test(Buffer.from(bytes).toString("latin1")), "sem texto sobre as marcações");
  });
}

for (const rotate of [0, 90, 180, 270]) test(`posição na página girada ${rotate}°`, async () => {
  const [u, v] = [0.1, 0.2], { bytes } = await build(classic(objects(rotate)), [{ kind: "stroke", page: 3, points: [[u, v], [0.5, 0.5]], color: "#000000", opacity: 1, width: 1 }]);
  const page = await (await read(bytes)).getPage(3), view = page.getViewport({ scale: 1 }), [note] = await page.getAnnotations();
  near([note.inkLists[0][0].x, note.inkLists[0][0].y], view.convertToPdfPoint(u * view.width, v * view.height), `${rotate}°`);
});

test("sem comentários, nenhuma página é acrescentada", async () => {
  const { bytes } = await build(classic(), [marks[1]]);
  assert.equal((await read(bytes)).numPages, 3);
});

test("muitos comentários passam para outras páginas, e exportar de novo funciona", async () => {
  const many = Array.from({ length: 60 }, (_, i) => ({ ...marks[0], comment: `Comentário ${i + 1} `.repeat(12) }));
  const once = await build(packed(), many), doc = await read(once.bytes);
  assert.ok(doc.numPages > 5);
  const again = await read((await build(once.bytes, [marks[2]])).bytes);
  assert.equal(again.numPages, doc.numPages);
  assert.equal((await (await again.getPage(1)).getAnnotations()).length, 60);
});

test("índice estragado: encontra os objetos mesmo assim", async () => {
  for (const make of [classic, packed]) {
    const broken = Buffer.from(make().toString("latin1").replace(/startxref\s+\d+/, "startxref\n7"), "latin1"), doc = await read((await build(broken, marks)).bytes);
    assert.equal(doc.numPages, 4);
    assert.equal((await (await doc.getPage(1)).getAnnotations()).length, 2);
  }
});

test("PDF protegido é recusado, com o motivo", async () => {
  await assert.rejects(build(classic(objects(), "/Encrypt<</Filter/Standard>>"), marks), { code: "locked" });
});

test("marcação sem posição, de página que não existe ou de cor inválida é ignorada", async () => {
  const { marks: done } = await build(classic(), [{ ...marks[0], page: 99 }, { ...marks[0], rects: [] }, { ...marks[0], color: "red) Tj" }, marks[1]]);
  assert.equal(done, 1);
});
