// Testes unitários do inspetor/revisor de backup (js/componentes/arquivos/backup-preview.js)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../../", import.meta.url);

function loadPreview(local = {}) {
  const memory = new Map(Object.entries(local));
  const localStorage = {
    getItem: (k) => (memory.has(k) ? memory.get(k) : null),
    setItem: (k, v) => void memory.set(k, String(v)),
    removeItem: (k) => void memory.delete(k)
  };
  const ctx = vm.createContext({
    localStorage,
    escapeHtml: (s) => String(s),
    Blob,
    TextEncoder,
    ProjectContent: { parts: new Map([["custom_mod", { id: "custom_mod", keys: ["custom_key"] }]]) },
    PAPERDASH_MODULE_MANIFEST: {
      tabs: [{ id: "visao-geral", module: "estudo", label: "Visão Geral", icon: "<path/>" }],
      modules: [
        { id: "lousa", label: "Lousa", color: "#38bdf8", icon: "<path/>" },
        { id: "quadro", label: "Quadro", color: "#f59e0b", icon: "<path/>" },
        { id: "custom_mod", label: "Custom", color: "#10b981", icon: "<path/>" }
      ],
      extras: [
        { id: "musica", label: "Player de música", color: "#f472b6", icon: "<path/>" }
      ]
    }
  });
  ctx.window = ctx;
  vm.runInContext(readFileSync(new URL("js/componentes/arquivos/backup-preview.js", root), "utf8"), ctx);
  return { bp: ctx.BackupPreview, memory };
}

test("preferência isEnabled/setEnabled/toggleEnabled", () => {
  const { bp, memory } = loadPreview();
  assert.equal(bp.isEnabled(), true);
  assert.equal(bp.toggleEnabled(), false);
  assert.equal(bp.isEnabled(), false);
  assert.equal(memory.get(bp.KEY), "0");
  bp.setEnabled(true);
  assert.equal(bp.isEnabled(), true);
  assert.equal(memory.get(bp.KEY), "1");
});

test("formatBytes formata em português", () => {
  const { bp } = loadPreview();
  assert.equal(bp.formatBytes(0), "0 B");
  assert.equal(bp.formatBytes(512), "512 B");
  assert.equal(bp.formatBytes(1024), "1 KiB");
  assert.equal(bp.formatBytes(2.5 * 1024 * 1024), "2,5 MiB");
});

test("inspect mede tamanhos, ordena decrescente, identifica origem, papel, módulo e byModule", () => {
  const { bp } = loadPreview();
  const payload = {
    type: "backup",
    schema_version: "1.0",
    exported_at: "2026-12-30T19:00:00.000Z",
    paper_data: { paper_id: "p1", sections: [{ id: "s1" }], glossary: [{ id: "g1" }] },
    board_assets: [{ asset_id: "a1", data_url: "x".repeat(5000) }],
    board: { nodes: [{ id: "n1" }], strokes: [{ id: "t1" }] },
    music: { links: [{ track_id: "yt1", kind: "yt-video" }], folders: [{ id: "f1", name: "Foco" }], order: ["yt1"] },
    custom_key: { value: 42 }
  };

  const info = bp.inspect(payload);
  assert.equal(info.items.length, 5);
  // Ordenado do maior para o menor
  assert.equal(info.items[0].key, "board_assets");
  assert.ok(info.items[0].bytes >= 5000);
  assert.equal(info.items[0].moduleLabel, "Lousa");
  assert.equal(info.items[0].origin, "PaperDashDB · board_assets");
  assert.match(info.items[0].role, /imagem/i);
  assert.equal(info.items[0].detail, "1 imagem");

  const musicItem = info.items.find((i) => i.key === "music");
  assert.equal(musicItem.moduleLabel, "Player de música");
  assert.equal(musicItem.detail, "1 link · 1 pasta · 1 na ordem");

  const customItem = info.items.find((i) => i.key === "custom_key");
  assert.equal(customItem.moduleLabel, "Custom");
  assert.equal(customItem.color, "#10b981");

  const sumByMod = info.byModule.reduce((s, g) => s + g.bytes, 0);
  assert.equal(sumByMod, info.totalBytes);
  const lousaGroup = info.byModule.find((g) => g.moduleId === "lousa");
  assert.equal(lousaGroup.count, 2);
});

test("inspectBatch agrega vários payloads e filterPayload não muta o original", () => {
  const { bp } = loadPreview();
  const p1 = { type: "backup", schema_version: "1.0", paper_data: { paper_id: "p1" }, kanban: { lists: [{ id: "l1" }] } };
  const p2 = { type: "backup", schema_version: "1.0", paper_data: { paper_id: "p2" } };
  const batch = bp.inspectBatch([p1, p2]);
  assert.equal(batch.items.find((i) => i.key === "paper_data").detail, "em 2 documentos");
  assert.equal(batch.items.find((i) => i.key === "kanban").detail, "em 1 documento");
  assert.equal(batch.totalBytes, bp.jsonBytes(p1.paper_data) + bp.jsonBytes(p2.paper_data) + bp.jsonBytes(p1.kanban));

  const filtered = bp.filterPayload(p1, ["paper_data"]);
  assert.equal(filtered.type, "backup");
  assert.equal(filtered.schema_version, "1.0");
  assert.ok("paper_data" in filtered);
  assert.ok(!("kanban" in filtered));
  assert.ok("kanban" in p1, "payload original não deve ser alterado");
});

test("inspect descreve app_settings, module_settings e radial_menus com módulos presentes", () => {
  const { bp } = loadPreview();
  const info = bp.inspect({
    type: "backup",
    app_settings: { "paperdash-theme": "dark", "paperdash-show-header-gdrive": "1" },
    module_settings: { "paperdash-lousa-prefs": "{}", "paperdash-latex-prefs": "{}", "paperdash-musica-prefs": "{}" },
    radial_menus: { "paperdash-lousa-menu-circular": "[]", "paperdash-pdf-menu-circular": "[]" }
  });

  const appItem = info.items.find((i) => i.key === "app_settings");
  assert.equal(appItem.title, "Configurações gerais");
  assert.equal(appItem.origin, "localStorage · configurações do app");
  assert.equal(appItem.detail, "2 configurações");

  const modItem = info.items.find((i) => i.key === "module_settings");
  assert.equal(modItem.title, "Configurações dos módulos");
  assert.match(modItem.role, /não estão baixados/i);
  assert.equal(modItem.detail, "Lousa, LaTeX, Música · 3 chaves");

  const radialItem = info.items.find((i) => i.key === "radial_menus");
  assert.equal(radialItem.title, "Menus do botão direito");
  assert.equal(radialItem.detail, "Lousa, PDF · 2 chaves");
});
