// O contrato entre a ficha, o gerador e o app
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openApp } from "./app.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url)), python = process.platform === "win32" ? "py" : "python3";
const generate = (...options) => spawnSync(python, [root + "ferramentas/gerar_manifesto.py", "--tela", ...options], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });
const withExample = () => { const out = generate("--modelo"); assert.equal(out.status, 0, out.stderr); return out.stdout; };

test("o app não tem lista de módulos própria", () => {
  const { ctx } = openApp(), ids = [...ctx.PAPERDASH_MODULE_MANIFEST.modules].map((m) => m.id);
  assert.equal(ids.length, 9);
  for (const file of ["modulos.js", "backup.js"]) {
    const code = readFileSync(`${root}js/base/${file}`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    // Só o convite de uma sala (?room=) ainda aponta para um módulo certo, e o PDF não reabre depois de restaurar
    const named = ids.filter((id) => code.replace(/"lousa" : query.*$/m, "").replace(/APP\.activeTab === "pdf"/, "").includes(`"${id}"`));
    assert.deepEqual(named, [], file);
  }
});

test("sem a parte de um módulo, o backup é recusado em vez de sair incompleto", async () => {
  const { ctx, APP } = openApp();
  APP.currentPaper = { paper_id: "p", meta: {}, sections: [] };
  ctx.ProjectContent.parts.delete("model3d");
  await assert.rejects(ctx.buildPaperBackupPayload(APP.currentPaper), /Modelagem 3D/);
  await assert.rejects(ctx.restoreBackupPayload({ type: "backup", paper_data: { paper_id: "p" } }), /Modelagem 3D/);
});

test("um módulo novo entra só com a pasta dele: aba, projeto e backup", async () => {
  const app = openApp({ manifest: withExample(), local: { "paperdash-exemplo-nota:p1": "minha nota", "paperdash-exemplo-nota:p2": "outra" } }), { ctx, APP } = app;
  const tab = ctx.PAPERDASH_MODULE_MANIFEST.tabs.find((t) => t.id === "exemplo");
  assert.equal(tab.label, "Exemplo");
  APP.scopeId = "p1";
  APP.currentPaper = { paper_id: "p1", meta: {}, sections: [] };
  const { payload, extras } = await ctx.buildPaperBackupPayload(APP.currentPaper);
  assert.equal(payload.exemplo.text, "minha nota");
  assert.ok(extras.includes("anotação"));

  const other = openApp({ manifest: withExample() });
  assert.ok((await other.ctx.restoreBackupPayload(JSON.parse(JSON.stringify(payload)))).includes("Anotação restaurada"));
  assert.equal(other.dump().local["paperdash-exemplo-nota:p1"], "minha nota");

  await ctx.moveProjectContent("p1", "novo");
  await ctx.deleteProjectContent("p2");
  assert.deepEqual(Object.entries(app.dump().local).filter(([k]) => k.startsWith("paperdash-exemplo")), [["paperdash-exemplo-nota:novo", "minha nota"]]);
});

test("o gerador explica o erro de uma ficha", () => {
  // Uma cópia só com o que o gerador lê antes de juntar os arquivos
  const dir = mkdtempSync(join(tmpdir(), "paperdash-"));
  try {
    for (const part of ["ferramentas", "js"]) cpSync(root + part, join(dir, part), { recursive: true });
    const card = join(dir, "js/modulos/graficos/modulo.json"), good = JSON.parse(readFileSync(card, "utf8"));
    const run = (data) => { writeFileSync(card, typeof data === "string" ? data : JSON.stringify(data)); return spawnSync(python, [join(dir, "ferramentas/gerar_manifesto.py"), "--tela"], { encoding: "utf8" }); };
    for (const [data, message] of [
      [{ ...good, corr: "x" }, /graficos\/modulo\.json: campo desconhecido: corr/],
      [{ ...good, cor: undefined }, /campo faltando: cor/],
      [{ ...good, scripts: ["nao-existe.js"] }, /Nenhum arquivo para js\/modulos\/graficos\/nao-existe\.js/],
      [{ ...good, id: "latex" }, /"latex" está em mais de uma ficha/],
      ["{ quebrado", /não é um JSON válido/]
    ]) { const out = run(data); assert.notEqual(out.status, 0); assert.match(out.stderr, message); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
