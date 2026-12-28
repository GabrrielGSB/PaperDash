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

  /* ---- simulações salvas (a janela é exemplos/spice-examples-explorer.js) ----
     Valem para todos os projetos: vão em todo backup e, na volta, se juntam às que já existem */
  const SIMULATIONS = "paperdash-spice-simulacoes";

  function readSimulations() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SIMULATIONS)); } catch (err) { console.warn("Aviso ao ler as simulações do SPICE:", err); }
    const list = (name) => (Array.isArray(saved?.[name]) ? saved[name] : []);
    return { ...saved, version: 1, seededTemplateIds: list("seededTemplateIds"), folders: list("folders").filter(f => f?.id), files: list("files").filter(f => f?.id) };
  }

  // As pastas que levam até os itens que vão no backup, e as que o usuário criou
  function foldersToKeep(kept, folders, isOurs) {
    const parents = new Map(folders.map(f => [f.id, f.parentId])), wanted = new Set();
    for (const id of [...kept.map(item => item.parentId), ...folders.map(f => f.id).filter(id => !isOurs.test(id))]) {
      for (let at = id; at && !wanted.has(at); at = parents.get(at)) wanted.add(at);
    }
    return folders.filter(f => wanted.has(f.id));
  }

  // Os exemplos de fábrica (~300 KB) são gravados todos juntos, na abertura; editar ou renomear um muda a hora só dele.
  // Na dúvida, o arquivo conta como do usuário e vai no backup
  function factoryFiles(files) {
    const factory = files.filter(f => f.templateId && f.id === `simu_${f.templateId}`).map(f => [f, Date.parse(f.updatedAt)]);
    return new Set(factory.filter(([f, at]) => factory.some(([other, time]) => other !== f && Math.abs(time - at) < 1000)).map(([f]) => f));
  }

  function collectSimulations(payload) {
    const { files, folders } = readSimulations(), factory = factoryFiles(files);
    const kept = files.filter(f => !factory.has(f));
    const keptFolders = foldersToKeep(kept, folders, /^fld_cat_/);
    if (!kept.length && !keptFolders.length) return null;
    payload.spice_simulations = { files: kept, folders: keptFolders };
    return "simulações salvas do SPICE";
  }

  function restoreSimulations(data) {
    if (!data || typeof data !== "object") return null;
    const saved = readSimulations(), factory = factoryFiles(saved.files), files = new Map(saved.files.map(f => [f.id, f]));
    let count = 0;
    for (const file of Array.isArray(data.files) ? data.files : []) {
      if (!file?.id || !file.name) continue;
      const old = files.get(file.id);
      if (old && !factory.has(old) && String(old.updatedAt || "") >= String(file.updatedAt || "")) continue;
      files.set(file.id, file);
      // Um exemplo de fábrica alterado não pode ser criado de novo por cima
      if (file.id === `simu_${file.templateId}` && !saved.seededTemplateIds.includes(file.templateId)) saved.seededTemplateIds.push(file.templateId);
      count++;
    }
    const known = new Set(saved.folders.map(f => f.id));
    const added = (Array.isArray(data.folders) ? data.folders : []).filter(f => f?.id && f.name && !known.has(f.id));
    if (!count && !added.length) return null;
    const folders = [...saved.folders, ...added], ids = new Set(folders.map(f => f.id));
    const inside = (item) => (item.parentId && !ids.has(item.parentId) ? { ...item, parentId: null } : item);
    try {
      localStorage.setItem(SIMULATIONS, JSON.stringify({ ...saved, folders: folders.map(inside), files: [...files.values()].map(inside) }));
    } catch (err) {
      console.warn("Aviso ao restaurar as simulações do SPICE:", err);
      return "Simulações salvas do SPICE NÃO restauradas: falta espaço no navegador";
    }
    return count ? `${count} simulação(ões) salva(s) do SPICE restaurada(s)` : "Pastas de simulações do SPICE restauradas";
  }

  /* ---- modelos próprios (a janela é modelos/spice-models-explorer.js) ----
     Código e desenho ficam numa árvore só, no localStorage e no banco. Um circuito acha o modelo pelo nome */
  const MODELS = "paperdash-spice-modelos", MODELS_ROW = "__spice_models_tree_v1__";
  // Os de fábrica só contam quando foram editados
  const isOwnModel = (item) => (item.lib ? !!item.userModified : item.userModified !== false);
  const modelName = (item) => `${item.type}:${String(item.name).trim().toLowerCase()}`;

  async function readModels() {
    const parse = (raw) => { try { const tree = JSON.parse(raw); return Array.isArray(tree?.items) ? tree : null; } catch (_) { return null; } };
    const local = parse(localStorage.getItem(MODELS)), row = parse((await DB.getSpiceModel(MODELS_ROW))?.content);
    const tree = !local || (row && String(row.updated_at || "") > String(local.updated_at || "")) ? row : local;
    const items = (tree?.items || []).filter(item => item?.id);
    return { tree, folders: items.filter(item => item.type === "folder"), models: items.filter(item => item.type !== "folder") };
  }

  async function collectModels(payload) {
    const { folders, models } = await readModels();
    const kept = models.filter(isOwnModel), keptFolders = foldersToKeep(kept, folders, /^fld_(root|code|des)_/);
    if (!kept.length && !keptFolders.length) return null;
    // svgBody é refeito a partir de shapes
    payload.spice_models = { items: [...keptFolders, ...kept.map(({ svgBody, ...item }) => item)] };
    return "modelos do SPICE";
  }

  async function restoreModels(data) {
    const incoming = (Array.isArray(data?.items) ? data.items : []).filter(item => /^[\w-]+$/.test(item?.id) && item.name);
    if (!incoming.length) return null;
    const { tree, folders, models } = await readModels(), stamp = (item) => String(item.updated_at || "");
    const items = new Map(models.map(item => [item.id, item])), byName = new Map(models.map(item => [modelName(item), item])), names = new Set();
    for (const { svgBody, ...item } of incoming) {
      if (item.type !== "model_code" && item.type !== "model_design") continue;
      const twin = byName.get(modelName(item)), mine = [items.get(item.id), twin].find(old => old && isOwnModel(old));
      if (mine && stamp(mine) >= stamp(item)) continue;
      if (twin && !isOwnModel(twin)) items.delete(twin.id); // o do usuário fica no lugar do nosso
      items.set(mine?.id || item.id, mine ? { ...item, id: mine.id, parentId: mine.parentId } : item);
      names.add(String(item.name).trim().toLowerCase());
    }
    const known = new Set(folders.map(f => f.id)), added = incoming.filter(item => item.type === "folder" && !known.has(item.id));
    if (!names.size && !added.length) return null;
    const all = [...folders, ...added, ...items.values()], ids = new Set(all.map(item => item.id));
    const root = { model_code: "fld_root_codes", model_design: "fld_root_designs" };
    const next = {
      schema_version: "1.0", updated_at: new Date().toISOString(), libs: tree?.libs || {},
      // partial: o SPICE ainda não abriu neste aparelho; ele põe os de fábrica em volta ao abrir
      ...(!tree || tree.partial ? { partial: true } : {}),
      items: all.map(item => (item.parentId && !ids.has(item.parentId) ? { ...item, parentId: root[item.type] || null } : item))
    };
    try {
      localStorage.setItem(MODELS, JSON.stringify(next));
    } catch (err) {
      console.warn("Aviso ao restaurar os modelos do SPICE:", err);
      return "Modelos do SPICE NÃO restaurados: falta espaço no navegador";
    }
    await DB.saveSpiceModel({ model_id: MODELS_ROW, name: MODELS_ROW, content: JSON.stringify(next), updated_at: next.updated_at });
    window.SpiceModelsExplorer?.reload();
    return names.size ? `${names.size} modelo(s) próprio(s) do SPICE restaurado(s)` : "Pastas de modelos do SPICE restauradas";
  }

  ProjectContent.register("spice", {
    keys: ["circuits", "spice_simulations", "spice_models"],

    async collect({ paperId, library }, payload) {
      const circuits = await circuitsOf(projectRef(paperId));
      if (circuits.length) payload.circuits = circuits.map(sanitize);
      return [circuits.length && "circuitos SPICE", library && collectSimulations(payload), library && await collectModels(payload)].filter(Boolean).join(", ");
    },

    async restore({ circuits, spice_simulations: simulations, spice_models: models }, { paper, boardId }) {
      let count = 0;
      for (const c of Array.isArray(circuits) ? circuits : []) {
        if (!c?.circuit_id) continue;
        await DB.saveCircuit({ ...c, paper_ref: paper ? boardId : "global" });
        count++;
      }
      return [count && `${count} circuito(s) SPICE restaurado(s)`, restoreSimulations(simulations), await restoreModels(models)].filter(Boolean);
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
