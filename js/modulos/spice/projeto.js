/* Os circuitos no projeto e no backup (ver ProjectContent, em js/base/backup.js). Carregado na abertura, mesmo com o SPICE fechado. */
(() => {
  async function circuitsOf(ref) {
    try {
      return ((await DB.getAllCircuits()) || []).filter(c => c && (ref ? c.paper_ref === ref : !c.paper_ref || c.paper_ref === "global"));
    } catch (err) {
      console.warn("Aviso ao ler circuitos SPICE:", err);
      return [];
    }
  }

  // Remove dados transitórios (resultados/curvas/cache) e mantém apenas o circuito + savedSnapshot leve.
  function sanitize(circuit) {
    const clean = JSON.parse(JSON.stringify(circuit));
    for (const key of Object.keys(clean)) {
      if (key.startsWith("_") || ["last_result", "results", "raw_data", "waveforms", "sim_cache"].includes(key)) delete clean[key];
    }
    return clean;
  }

  ProjectContent.register("spice", {
    keys: ["circuits"],

    async collect({ paperId }, payload) {
      const circuits = await circuitsOf(projectRef(paperId));
      if (!circuits.length) return null;
      payload.circuits = circuits.map(sanitize);
      return "circuitos SPICE";
    },

    async restore({ circuits }, { paper, boardId }) {
      let count = 0;
      for (const c of Array.isArray(circuits) ? circuits : []) {
        if (!c?.circuit_id) continue;
        await DB.saveCircuit({ ...c, paper_ref: paper ? boardId : "global" });
        count++;
      }
      return count ? `${count} circuito(s) SPICE restaurado(s)` : null;
    },

    async move({ from, to }) {
      for (const c of await circuitsOf(from)) await DB.saveCircuit({ ...c, paper_ref: to, updated_at: new Date().toISOString() });
    },

    async clear({ ref }) {
      for (const c of await circuitsOf(ref)) await DB.deleteCircuit(c.circuit_id);
    },

    async warning(paperId) {
      const count = (await circuitsOf(projectRef(paperId))).length;
      return count ? `Isso também exclui ${count} circuito(s) SPICE vinculado(s) a este documento.` : null;
    }
  });
})();
