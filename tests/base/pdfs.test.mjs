// Os PDFs guardados no navegador: o formato antigo entra na lista, renomear leva as marcações e excluir não deixa nada.
import assert from "node:assert/strict";
import test from "node:test";
import { openApp } from "./app.mjs";

const data = new Uint8Array([37, 80, 68, 70, 45, 49]);
const plain = (value) => JSON.parse(JSON.stringify(value));
const file = (id, name) => ({ file_id: id, fileName: name, size: 6, folder_id: null, updatedAt: "2026-01-01", data });

test("o PDF guardado por uma versão antiga entra na lista, uma vez só, com o conteúdo", async () => {
  const { DB, dump } = openApp({ stores: { pdfs: [{ slot_id: "active", fileName: "a.pdf", size: 6, updatedAt: "2025-01-01", data }], pdf_annotations: [{ pdf_key: "a.pdf::6", items: [{ id: "x" }] }] } });
  const first = await DB.getActivePdf(), again = await DB.getActivePdf();
  assert.equal(first.fileName, "a.pdf");
  assert.deepEqual([...first.data], [...data]);
  assert.equal(again.file_id, first.file_id);
  assert.deepEqual([...again.data], [...data]);
  const { stores } = dump();
  assert.equal(stores.pdf_files.length, 1);
  assert.deepEqual(plain(stores.pdfs), [{ slot_id: "active", file_id: first.file_id }]);
  assert.equal(stores.pdf_annotations.length, 1);
});

test("a lista não traz o conteúdo", async () => {
  const { DB } = openApp();
  await DB.savePdfFile(file("p1", "a.pdf"));
  const [meta] = await DB.pdfFiles();
  assert.equal(meta.fileName, "a.pdf");
  assert.equal(meta.data, undefined);
});

test("renomear leva as marcações para o nome novo", async () => {
  const { DB, dump } = openApp({ stores: { pdf_annotations: [{ pdf_key: "a.pdf::6", items: [{ id: "x" }] }] } });
  await DB.savePdfFile(file("p1", "a.pdf"));
  const [meta] = await DB.pdfFiles();
  await DB.renamePdfFile({ ...meta, fileName: "b.pdf" }, "a.pdf::6", "b.pdf::6");
  assert.equal((await DB.getPdfFile("p1")).fileName, "b.pdf");
  assert.deepEqual(plain(dump().stores.pdf_annotations), [{ pdf_key: "b.pdf::6", items: [{ id: "x" }] }]);
});

test("excluir apaga a entrada, o conteúdo, as marcações e a indicação de aberto, e só do arquivo certo", async () => {
  const { DB, dump } = openApp({ stores: { pdf_annotations: [{ pdf_key: "a.pdf::6", items: [] }, { pdf_key: "b.pdf::6", items: [] }] } });
  await DB.savePdfFile(file("p1", "a.pdf"));
  await DB.savePdfFile(file("p2", "b.pdf"));
  await DB.setActivePdf("p1");
  await DB.deletePdfFile("p1", "a.pdf::6");
  assert.equal(await DB.getActivePdf(), null);
  assert.equal(await DB.getPdfFile("p1"), null);
  const { stores } = dump();
  assert.deepEqual(stores.pdf_files.map((f) => f.file_id), ["p2"]);
  assert.deepEqual(stores.pdf_files_data.map((f) => f.file_id), ["p2"]);
  assert.deepEqual(stores.pdf_annotations.map((a) => a.pdf_key), ["b.pdf::6"]);
  assert.equal(stores.pdfs, undefined);
});

test("os pontos dos desenhos vão compactados para o banco e voltam iguais; os registros antigos, em listas, continuam abrindo", async () => {
  const points = [[0.1, 0.2], [0.30001, 0.4]], items = [{ id: "t", kind: "stroke", points }, { id: "g", rects: [{ x: 0, y: 0, w: 1, h: 1 }] }];
  const { DB, dump } = openApp({ stores: { pdf_annotations: [{ pdf_key: "velho.pdf::1", items }] } });
  assert.deepEqual(plain((await DB.getPdfAnnotations("velho.pdf::1")).items), items);
  await DB.savePdfAnnotations({ pdf_key: "novo.pdf::1", updatedAt: "2026-01-01", items });
  assert.equal(typeof dump().stores.pdf_annotations.find((r) => r.pdf_key === "novo.pdf::1").items[0].points, "string");
  assert.equal(items[0].points, points, "quem está na tela não muda");
  assert.deepEqual(plain((await DB.getPdfAnnotations("novo.pdf::1")).items), items);
  assert.deepEqual(plain((await DB.allPdfAnnotations()).map((r) => r.items)), [items, items]);
  assert.equal(await DB.getPdfAnnotations("nenhum.pdf::1") ?? null, null);
});
