// Visibilidade das barras lateral e do cabeçalho por projeto: herança do global, troca de projeto, backup e importação sobre projeto em branco.
import assert from "node:assert/strict";
import test from "node:test";
import { openApp } from "./app.mjs";

const paper = (id, title = id) => ({
  schema_version: "1.0",
  type: "init",
  paper_id: id,
  meta: { title, authors: [], year: 2026, venue: "", tags: [], has_code: false, has_dataset: false, reproducibility: { notes: "" } },
  overview: { tldr: "", problem: "", core_idea: "", contributions: [], assumptions: [], limitations: [] },
  glossary: [],
  sections: [],
  technical_vault: [],
  results: { setup: "", comparisons: [], critical_takeaway: "" },
  flashcards: [],
  qa_log: []
});

test("projeto sem configuração própria herda a visibilidade global da barra lateral, do cabeçalho e do cronômetro", async () => {
  const { ctx } = openApp({
    stores: { papers: [paper("p1")] },
    local: {
      "paperdash-hidden-nav-tabs": JSON.stringify(["lousa", "quadro"]),
      "paperdash-show-header-music": "1",
      "paperdash-show-header-pdf": "0",
      "paperdash-show-stopwatch": "1"
    }
  });
  await ctx.loadPaperById("p1");
  assert.deepEqual([...ctx.getHiddenNavTabs()], ["lousa", "quadro"]);
  assert.equal(ctx.isHeaderActionEnabled("music"), true);
  assert.equal(ctx.isHeaderActionEnabled("pdf"), false);
  assert.equal(ctx.isHeaderActionEnabled("radial"), false);
  assert.equal(ctx.isStopwatchEnabled(), true);
});

test("alterar barra lateral, cabeçalho e cronômetro vale só para o projeto aberto e muda ao trocar de projeto", async () => {
  const { ctx, dump } = openApp({
    stores: { papers: [paper("p1"), paper("p2")] },
    local: {
      "paperdash-hidden-nav-tabs": JSON.stringify(["quadro"]),
      "paperdash-show-header-music": "1",
      "paperdash-show-stopwatch": "0"
    }
  });

  await ctx.loadPaperById("p1");
  ctx.toggleHiddenNavTab("lousa");
  ctx.toggleHeaderActionVisibility("music");
  ctx.toggleHeaderActionVisibility("radial");
  ctx.toggleStopwatchVisibility();

  assert.deepEqual([...ctx.getHiddenNavTabs()].sort(), ["lousa", "quadro"]);
  assert.equal(ctx.isHeaderActionEnabled("music"), false);
  assert.equal(ctx.isHeaderActionEnabled("radial"), true);
  assert.equal(ctx.isStopwatchEnabled(), true);

  // Global no localStorage não foi alterado
  assert.equal(dump().local["paperdash-hidden-nav-tabs"], JSON.stringify(["quadro"]));
  assert.equal(dump().local["paperdash-show-header-music"], "1");
  assert.equal(dump().local["paperdash-show-stopwatch"], "0");

  // Ao trocar para p2 (sem configuração própria), volta a herdar o global
  await ctx.loadPaperById("p2");
  assert.deepEqual([...ctx.getHiddenNavTabs()], ["quadro"]);
  assert.equal(ctx.isHeaderActionEnabled("music"), true);
  assert.equal(ctx.isHeaderActionEnabled("radial"), false);
  assert.equal(ctx.isStopwatchEnabled(), false);

  // Configurar p2 de forma diferente (mostrar todos na lateral)
  ctx.showAllNavTabs();
  assert.deepEqual([...ctx.getHiddenNavTabs()], []);

  // Voltar para p1 restaura as escolhas de p1
  await ctx.loadPaperById("p1");
  assert.deepEqual([...ctx.getHiddenNavTabs()].sort(), ["lousa", "quadro"]);
  assert.equal(ctx.isHeaderActionEnabled("music"), false);
  assert.equal(ctx.isHeaderActionEnabled("radial"), true);
  assert.equal(ctx.isStopwatchEnabled(), true);
});

test("ao trocar para um projeto onde a aba ativa está oculta, muda para a primeira aba visível", async () => {
  const { ctx, APP } = openApp({
    stores: {
      papers: [paper("p1"), paper("p2")],
      user_states: [
        { paper_id: "p1", hidden_nav_tabs: [] },
        { paper_id: "p2", hidden_nav_tabs: ["lousa", "visao-geral"] }
      ]
    }
  });
  await ctx.loadPaperById("p1");
  APP.activeTab = "lousa";
  APP.lastStudyTab = "lousa";

  await ctx.loadPaperById("p2");
  assert.notEqual(APP.activeTab, "lousa");
  assert.equal(ctx.isNavTabHidden(APP.activeTab), false);
  assert.equal(ctx.isNavTabHidden(APP.lastStudyTab), false);
});

test("esconder o cronômetro no projeto pausa a contagem se estiver rodando", async () => {
  const { ctx } = openApp({
    stores: {
      papers: [paper("p1")],
      user_states: [{ paper_id: "p1", header_actions: { stopwatch: true } }]
    }
  });
  await ctx.loadPaperById("p1");
  ctx.STOPWATCH_STATE.running = true;
  ctx.STOPWATCH_STATE.lastTickAt = Date.now() - 2000;

  ctx.toggleStopwatchVisibility();
  assert.equal(ctx.isStopwatchEnabled(), false);
  assert.equal(ctx.STOPWATCH_STATE.running, false);
});

test("backup do projeto leva a visibilidade das barras e restaura em outro ambiente", async () => {
  const { ctx } = openApp({
    stores: { papers: [paper("p1")] }
  });
  await ctx.loadPaperById("p1");
  ctx.focusOnlyNavTab("lousa");
  ctx.toggleHeaderActionVisibility("radial");
  ctx.toggleStopwatchVisibility();

  const { payload } = await ctx.buildPaperBackupPayload(ctx.APP.currentPaper, { library: false });
  assert.ok(Array.isArray(payload.user_state.hidden_nav_tabs));
  assert.equal(payload.user_state.hidden_nav_tabs.includes("lousa"), false);
  assert.equal(payload.user_state.header_actions.radial, true);
  assert.equal(payload.user_state.header_actions.stopwatch, true);

  const target = openApp();
  await target.ctx.restoreBackupPayload(payload);
  assert.equal(target.ctx.isNavTabHidden("lousa"), false);
  assert.equal(target.ctx.isNavTabHidden("visao-geral"), true);
  assert.equal(target.ctx.isHeaderActionEnabled("radial"), true);
  assert.equal(target.ctx.isStopwatchEnabled(), true);
});

test("copyProjectBarPrefs transfere visibilidade das barras de um projeto em branco para o destino sem sobrescrever escolhas existentes", () => {
  const { ctx } = openApp();
  const from = {
    hidden_nav_tabs: ["quadro"],
    header_actions: { radial: true, music: false }
  };
  const to = {
    header_actions: { music: true }
  };
  assert.equal(ctx.copyProjectBarPrefs(from, to), true);
  assert.deepEqual([...to.hidden_nav_tabs], ["quadro"]);
  assert.equal(to.header_actions.radial, true);
  assert.equal(to.header_actions.music, true);
});

test("ao trocar de projeto e voltar, reabre exatamente no último módulo aberto nele (inclusive PDF)", async () => {
  const { ctx, APP } = openApp({
    stores: { papers: [paper("p1"), paper("p2")] }
  });

  await ctx.loadPaperById("p1");
  ctx.switchTab("quadro");
  assert.equal(APP.activeTab, "quadro");

  await ctx.selectPaperFromLibrary("p2");
  ctx.switchTab("pdf");
  assert.equal(APP.activeTab, "pdf");

  // Voltar para p1 reabre em quadro
  await ctx.selectPaperFromLibrary("p1");
  assert.equal(APP.activeTab, "quadro");

  // Voltar para p2 reabre em pdf
  await ctx.selectPaperFromLibrary("p2");
  assert.equal(APP.activeTab, "pdf");
});

test("abrir a tela de Armazenamento não sobrescreve o último módulo salvo do projeto", async () => {
  const { ctx, APP } = openApp({
    stores: { papers: [paper("p1"), paper("p2")] }
  });

  await ctx.loadPaperById("p1");
  ctx.switchTab("lousa");
  ctx.switchTab("armazenamento", true);
  assert.equal(APP.activeTab, "armazenamento");

  await ctx.loadPaperById("p2");
  await ctx.loadPaperById("p1");
  assert.equal(APP.activeTab, "lousa");
});

test("quando o último módulo salvo está oculto ou não baixado, abre na primeira aba visível disponível", async () => {
  const { ctx, APP } = openApp({
    stores: {
      papers: [paper("p1"), paper("p2")],
      user_states: [
        { paper_id: "p1", last_tab: "lousa", hidden_nav_tabs: ["lousa"] },
        { paper_id: "p2", last_tab: "quadro" }
      ]
    }
  });

  await ctx.loadPaperById("p1");
  assert.notEqual(APP.activeTab, "lousa");
  assert.equal(ctx.isNavTabHidden(APP.activeTab), false);

  const origCanOpen = ctx.ModuleState.canOpen;
  ctx.ModuleState.canOpen = (id) => id !== "quadro";
  try {
    await ctx.loadPaperById("p2");
    assert.notEqual(APP.activeTab, "quadro");
  } finally {
    ctx.ModuleState.canOpen = origCanOpen;
  }
});

test("backup e restauração preservam o último módulo aberto do projeto", async () => {
  const { ctx } = openApp({
    stores: { papers: [paper("p1")] }
  });
  await ctx.loadPaperById("p1");
  ctx.switchTab("quadro");

  const { payload } = await ctx.buildPaperBackupPayload(ctx.APP.currentPaper, { library: false });
  assert.equal(payload.user_state.last_tab, "quadro");

  const target = openApp();
  await target.ctx.restoreBackupPayload(payload);
  assert.equal(target.APP.activeTab, "quadro");
});
