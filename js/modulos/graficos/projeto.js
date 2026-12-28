/* Os gráficos no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com os Gráficos fechados. */
ProjectContent.register("graficos", {
  keys: ["graphics"],
  reloads: true,

  async collect({ paperId }, payload) {
    try {
      await window.GraficosStudio?.leaveProject();
      const graphs = await projectRecords(await DB.getAllGraphs(), g => DB.saveGraph(g), projectRef(paperId));
      const presets = (await DB.getAllGraphPresets()) || [];
      const styles = (await DB.getAllGraphStyleSnapshots()) || [];
      if (!graphs.length && !presets.length && !styles.length) return null;
      payload.graphics = { graphs, presets, styles };
      return "gráficos";
    } catch (err) {
      console.warn("Aviso ao ler os gráficos para backup:", err);
      return null;
    }
  },

  async restore({ graphics: data }, { targetId }) {
    if (!data) return null;
    const graphs = new Map(((await DB.getAllGraphs()) || []).map(g => [g.graph_id, g]));
    let count = 0;
    for (const graph of data.graphs || []) {
      if (!graph?.graph_id) continue;
      const old = graphs.get(graph.graph_id);
      if (old && (old.updatedAt || 0) >= (graph.updatedAt || 0)) continue;
      await DB.saveGraph(targetId ? { ...graph, paper_ref: projectRef(targetId) } : graph);
      count++;
    }
    const presets = (await DB.getAllGraphPresets()) || [];
    const ids = new Set(presets.map(p => p.preset_id));
    let number = presets.reduce((max, p) => Math.max(max, Number(p.presetNumber) || 0), 0);
    for (const preset of data.presets || []) {
      if (!preset?.preset_id || ids.has(preset.preset_id)) continue;
      await DB.saveGraphPreset({ ...preset, presetNumber: ++number });
    }
    const styles = new Set(((await DB.getAllGraphStyleSnapshots()) || []).map(s => s.style_id));
    for (const style of data.styles || []) {
      if (style?.style_id && !styles.has(style.style_id)) await DB.saveGraphStyleSnapshot(style);
    }
    return count ? `${count} gráfico(s) restaurado(s)` : null;
  },

  async move({ from, to }) {
    for (const g of (await DB.getAllGraphs()) || []) if (g.paper_ref === from) await DB.saveGraph({ ...g, paper_ref: to });
  },

  async clear({ ref }) {
    for (const g of (await DB.getAllGraphs()) || []) if (g.paper_ref === ref) await DB.deleteGraph(g.graph_id);
  }
});
