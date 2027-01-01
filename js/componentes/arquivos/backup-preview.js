/* Revisão de backup antes de baixar ou salvar em pasta.
   Mede o tamanho real de cada estrutura, mostra módulo, origem e papel (no estilo do Armazenamento e do Guia de Design)
   e permite escolher exatamente o que entra no arquivo final. */
(function (root) {
  "use strict";

  const KEY = "paperdash-backup-inspector";
  const META_KEYS = new Set(["type", "schema_version", "exported_at"]);
  const CORE_COLOR = "#6366f1";
  const CORE_ICON = '<path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 0 0 2-2V9.4L13.6 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/><path stroke-linecap="round" stroke-linejoin="round" d="M13 4v5h5M9 13h6M9 17h4"/>';
  const PDF_ICON = '<path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 0 0 2-2V9.4L13.6 4H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/><path stroke-linecap="round" stroke-linejoin="round" d="M13 4v5h5"/>';
  const BACKUP_ICON = '<path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>';

  const plural = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;
  const joinParts = (parts) => parts.filter(Boolean).join(" · ");

  const STRUCTURE_META = {
    paper_data: {
      title: "Documento de estudo",
      origin: "PaperDashDB · papers",
      role: "Título, seções, glossário, cofre, críticas e cartões do documento",
      moduleHint: "estudo",
      count: (v) => {
        const parts = [];
        if (Array.isArray(v?.sections) && v.sections.length) parts.push(plural(v.sections.length, "seção", "seções"));
        if (Array.isArray(v?.glossary) && v.glossary.length) parts.push(plural(v.glossary.length, "termo", "termos"));
        if (Array.isArray(v?.flashcards) && v.flashcards.length) parts.push(plural(v.flashcards.length, "cartão", "cartões"));
        return joinParts(parts);
      }
    },
    user_state: {
      title: "Progresso e anotações",
      origin: "PaperDashDB · user_states",
      role: "Status de leitura, cronômetro, marcações e respostas de estudo",
      moduleHint: "estudo",
      count: (v) => {
        const done = v?.section_status && typeof v.section_status === "object" ? Object.keys(v.section_status).length : 0;
        const parts = [];
        if (done) parts.push(plural(done, "seção marcada", "seções marcadas"));
        if (v?.cpp_studio) parts.push("estado do C/C++");
        return joinParts(parts);
      }
    },
    board: {
      title: "Lousa principal",
      origin: "PaperDashDB · boards",
      role: "Elementos, setas, traços, camadas, animações e desenho técnico da lousa ativa",
      moduleHint: "lousa",
      count: (v) => {
        const items = (Array.isArray(v?.nodes) ? v.nodes.length : 0) + (Array.isArray(v?.cadShapes) ? v.cadShapes.length : 0);
        const strokes = Array.isArray(v?.strokes) ? v.strokes.length : 0;
        const parts = [];
        if (items) parts.push(plural(items, "elemento", "elementos"));
        if (strokes) parts.push(plural(strokes, "traço", "traços"));
        return joinParts(parts);
      }
    },
    board_files: {
      title: "Lousas extras e pastas",
      origin: "PaperDashDB · boards + localStorage",
      role: "Outras lousas do projeto e a organização em pastas",
      moduleHint: "lousa",
      count: (v) => joinParts([
        Array.isArray(v?.files) && v.files.length ? plural(v.files.length, "lousa", "lousas") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : ""
      ])
    },
    board_assets: {
      title: "Imagens das lousas e seções",
      origin: "PaperDashDB · board_assets",
      role: "Arquivos de imagem embutidos usados nas lousas e nos aprofundamentos",
      moduleHint: "lousa",
      count: (v) => (Array.isArray(v) && v.length ? plural(v.length, "imagem", "imagens") : "")
    },
    custom_shapes: {
      title: "Formas próprias",
      origin: "localStorage · paperdash-lousa-formas",
      role: "Biblioteca pessoal de formas reutilizáveis na Lousa",
      moduleHint: "lousa",
      count: (v) => (Array.isArray(v) && v.length ? plural(v.length, "forma", "formas") : "")
    },
    saved_subflows: {
      title: "Subfluxos salvos",
      origin: "localStorage · paperdash-lousa-subfluxos",
      role: "Blocos de subfluxo reutilizáveis na Lousa",
      moduleHint: "lousa",
      count: (v) => (Array.isArray(v) && v.length ? plural(v.length, "subfluxo", "subfluxos") : "")
    },
    kanban: {
      title: "Quadro principal",
      origin: "PaperDashDB · kanbans",
      role: "Listas, cartões, etiquetas e cores do quadro ativo",
      moduleHint: "quadro",
      count: (v) => joinParts([
        Array.isArray(v?.lists) && v.lists.length ? plural(v.lists.length, "lista", "listas") : "",
        Array.isArray(v?.cards) && v.cards.length ? plural(v.cards.length, "cartão", "cartões") : ""
      ])
    },
    kanban_files: {
      title: "Quadros extras e pastas",
      origin: "PaperDashDB · kanbans + localStorage",
      role: "Outros quadros do projeto e a organização em pastas",
      moduleHint: "quadro",
      count: (v) => joinParts([
        Array.isArray(v?.files) && v.files.length ? plural(v.files.length, "quadro", "quadros") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : ""
      ])
    },
    pdf_annotations: {
      title: "Marcações de PDFs",
      origin: "PaperDashDB · pdf_annotations",
      role: "Grifos, desenhos, comentários e áreas destacadas nos PDFs",
      moduleHint: "pdf",
      count: (v) => {
        if (!Array.isArray(v) || !v.length) return "";
        const total = v.reduce((sum, r) => sum + (Array.isArray(r?.items) ? r.items.length : 0), 0);
        return joinParts([plural(v.length, "PDF", "PDFs"), total ? plural(total, "marcação", "marcações") : ""]);
      }
    },
    cpp: {
      title: "Código C/C++ (avulso)",
      origin: "localStorage · paperdash-cpp-studio-standalone",
      role: "Código e estado do C/C++ Studio fora de um documento",
      moduleHint: "cpp"
    },
    markdown: {
      title: "Documentos Markdown",
      origin: "localStorage · paperdash-markdown-documentos",
      role: "Textos em Markdown e pastas criadas no projeto",
      moduleHint: "markdown",
      count: (v) => joinParts([
        Array.isArray(v?.docs) && v.docs.length ? plural(v.docs.length, "documento", "documentos") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : ""
      ])
    },
    latex: {
      title: "Projetos LaTeX",
      origin: "PaperDashLatexDB · projects",
      role: "Arquivos .tex, imagens e estrutura dos projetos LaTeX",
      moduleHint: "latex",
      count: (v) => (Array.isArray(v?.projects) && v.projects.length ? plural(v.projects.length, "projeto", "projetos") : "")
    },
    circuits: {
      title: "Circuitos SPICE",
      origin: "PaperDashDB · circuits",
      role: "Esquemáticos, netlists e código embarcado dos circuitos (sem curvas em cache)",
      moduleHint: "spice",
      count: (v) => (Array.isArray(v) && v.length ? plural(v.length, "circuito", "circuitos") : "")
    },
    spice_simulations: {
      title: "Simulações salvas",
      origin: "localStorage · paperdash-spice-simulacoes",
      role: "Simulações e pastas criadas por você no SPICE Studio",
      moduleHint: "spice",
      count: (v) => joinParts([
        Array.isArray(v?.files) && v.files.length ? plural(v.files.length, "simulação", "simulações") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : ""
      ])
    },
    spice_models: {
      title: "Modelos próprios",
      origin: "PaperDashDB · spice_models",
      role: "Componentes e modelos personalizados do SPICE Studio",
      moduleHint: "spice",
      count: (v) => {
        const items = Array.isArray(v?.items) ? v.items : [];
        const files = items.filter((i) => i && i.type !== "folder").length;
        return files ? plural(files, "modelo", "modelos") : "";
      }
    },
    model3d: {
      title: "Modelos 3D",
      origin: "PaperDashDB · models3d + localStorage",
      role: "Peças, malhas, histórico, pastas e imagens de referência",
      moduleHint: "model3d",
      count: (v) => joinParts([
        Array.isArray(v?.models) && v.models.length ? plural(v.models.length, "modelo", "modelos") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : "",
        Array.isArray(v?.images) && v.images.length ? plural(v.images.length, "imagem", "imagens") : ""
      ])
    },
    graphics: {
      title: "Gráficos e estilos",
      origin: "PaperDashDB · graphs",
      role: "Gráficos, predefinições e estilos salvos do projeto",
      moduleHint: "graficos",
      count: (v) => joinParts([
        Array.isArray(v?.graphs) && v.graphs.length ? plural(v.graphs.length, "gráfico", "gráficos") : "",
        Array.isArray(v?.presets) && v.presets.length ? plural(v.presets.length, "predefinição", "predefinições") : "",
        Array.isArray(v?.styles) && v.styles.length ? plural(v.styles.length, "estilo", "estilos") : ""
      ])
    },
    music: {
      title: "Músicas (links, pastas e ordem)",
      origin: "PaperDashDB · audio_tracks + localStorage",
      role: "Links do YouTube, organização em pastas e ordem da fila (sem arquivos de áudio)",
      moduleHint: "musica",
      count: (v) => joinParts([
        Array.isArray(v?.links) && v.links.length ? plural(v.links.length, "link", "links") : "",
        Array.isArray(v?.folders) && v.folders.length ? plural(v.folders.length, "pasta", "pastas") : "",
        Array.isArray(v?.order) && v.order.length ? plural(v.order.length, "na ordem", "na ordem") : ""
      ])
    },
    added_fonts: {
      title: "Fontes adicionadas",
      origin: "PaperDashFontes · fonts",
      role: "Arquivos de fonte que você adicionou ao app",
      moduleHint: "core",
      count: (v) => (Array.isArray(v) && v.length ? plural(v.length, "fonte", "fontes") : "")
    },
    voice_macros: {
      title: "Macros de voz",
      origin: "localStorage · paperdash-voz-comandos e paperdash-voz-elementos",
      role: "Frases de comando, as ações que elas repetem e os IDs dos elementos usados",
      moduleHint: "core",
      count: (v) => (Array.isArray(v?.commands) && v.commands.length ? plural(v.commands.length, "macro", "macros") : "")
    },
    app_settings: {
      title: "Configurações gerais",
      origin: "localStorage · configurações do app",
      role: "Tema, botões e ordem do cabeçalho, barra lateral, cronômetro, ajustes de voz, perfil C/C++ e revisão de backup",
      moduleHint: "core",
      count: (v) => {
        const n = v && typeof v === "object" ? Object.keys(v).length : 0;
        return n ? plural(n, "configuração", "configurações") : "";
      }
    },
    radial_menus: {
      title: "Menus do botão direito",
      origin: "localStorage · menus circulares",
      role: "Personalização dos menus circulares (botão direito) dos módulos",
      moduleHint: "core",
      count: (v) => {
        if (!v || typeof v !== "object") return "";
        const keys = Object.keys(v);
        const names = [
          ["paperdash-lousa-", "Lousa"],
          ["paperdash-pdf-", "PDF"],
          ["paperdash-spice-", "SPICE"],
          ["paperdash-model3d-", "Modelagem 3D"]
        ].filter(([prefix]) => keys.some((k) => k.startsWith(prefix))).map(([, label]) => label);
        return joinParts([names.join(", "), keys.length ? plural(keys.length, "chave", "chaves") : ""]);
      }
    },
    menu_models: {
      title: "Modelos de menu",
      origin: "localStorage · modelos do menu circular",
      role: "Modelos e pastas do menu do botão direito",
      moduleHint: "core",
      count: (v) => (Array.isArray(v?.models) && v.models.length ? plural(v.models.length, "modelo", "modelos") : "")
    },
    module_settings: {
      title: "Configurações dos módulos",
      origin: "localStorage · preferências dos módulos",
      role: "Preferências salvas de todos os módulos no navegador, mesmo dos que não estão baixados",
      moduleHint: "core",
      count: (v) => {
        if (!v || typeof v !== "object") return "";
        const keys = Object.keys(v);
        const names = [
          ["paperdash-lousa-", "Lousa"],
          ["paperdash-quadro-", "Quadro"],
          ["paperdash-pdf-", "PDF"],
          ["paperdash-cpp-", "C/C++"],
          ["paperdash-latex-", "LaTeX"],
          ["paperdash-spice-", "SPICE"],
          ["paperdash-model3d-", "Modelagem 3D"],
          ["paperdash-graficos-", "Gráficos"],
          ["paperdash-musica-", "Música"]
        ].filter(([prefix]) => keys.some((k) => k.startsWith(prefix))).map(([, label]) => label);
        return joinParts([names.join(", "), keys.length ? plural(keys.length, "chave", "chaves") : ""]);
      }
    }
  };

  function isEnabled() {
    try { return localStorage.getItem(KEY) !== "0"; } catch (_) { return true; }
  }

  function setEnabled(flag) {
    try { localStorage.setItem(KEY, flag ? "1" : "0"); } catch (_) {}
  }

  function toggleEnabled() {
    const next = !isEnabled();
    setEnabled(next);
    return next;
  }

  function formatBytes(bytes) {
    const n = Math.max(0, Number(bytes) || 0);
    if (n < 1024) return `${Math.round(n)} B`;
    const units = ["KiB", "MiB", "GiB", "TiB"];
    let value = n / 1024, i = 0;
    while (value >= 1024 && i < units.length - 1) { value /= 1024; i++; }
    return `${value.toLocaleString("pt-BR", { maximumFractionDigits: value < 10 ? 2 : value < 100 ? 1 : 0 })} ${units[i]}`;
  }

  function utf8Length(text) {
    if (typeof Blob === "function") return new Blob([text]).size;
    if (typeof TextEncoder === "function") return new TextEncoder().encode(text).length;
    return unescape(encodeURIComponent(text)).length;
  }

  function jsonBytes(value) {
    try {
      const str = JSON.stringify(value);
      return str ? utf8Length(str) : 0;
    } catch (_) {
      return 0;
    }
  }

  function inferModuleId(key) {
    const hint = STRUCTURE_META[key]?.moduleHint;
    if (hint) return hint;
    const parts = root.ProjectContent?.parts;
    if (parts?.values) {
      for (const part of parts.values()) {
        if (Array.isArray(part.keys) && part.keys.includes(key)) return part.id;
      }
    }
    return "core";
  }

  function moduleInfo(moduleId) {
    if (moduleId === "estudo") {
      return { id: "estudo", label: "Estudo", color: CORE_COLOR, icon: CORE_ICON };
    }
    const m = root.PAPERDASH_MODULE_MANIFEST;
    if (m) {
      const card = [...(m.modules || []), ...(m.extras || [])].find((c) => c.id === moduleId);
      if (card) {
        return {
          id: card.id,
          label: card.label || card.id,
          color: card.color || CORE_COLOR,
          icon: card.icon || m.tabs?.find((t) => t.module === card.id)?.icon || CORE_ICON
        };
      }
      const tab = (m.tabs || []).find((t) => t.module === moduleId || t.id === moduleId);
      if (tab) {
        return { id: moduleId, label: tab.label || moduleId, color: CORE_COLOR, icon: tab.icon || CORE_ICON };
      }
    }
    return { id: "core", label: "PaperDash", color: CORE_COLOR, icon: CORE_ICON };
  }

  function buildByModule(items) {
    const map = new Map();
    for (const item of items) {
      const current = map.get(item.moduleId);
      if (current) {
        current.bytes += item.bytes;
        current.count++;
      } else {
        map.set(item.moduleId, {
          moduleId: item.moduleId,
          label: item.moduleLabel,
          color: item.color,
          bytes: item.bytes,
          count: 1
        });
      }
    }
    return [...map.values()].sort((a, b) => b.bytes - a.bytes);
  }

  function inspect(payload) {
    const items = [];
    if (payload && typeof payload === "object") {
      for (const [key, value] of Object.entries(payload)) {
        if (META_KEYS.has(key) || value == null) continue;
        const meta = STRUCTURE_META[key];
        const mod = moduleInfo(inferModuleId(key));
        const bytes = jsonBytes(value);
        const detail = meta?.count ? meta.count(value) : "";
        items.push({
          key,
          title: meta?.title || key,
          origin: meta?.origin || "Dados do módulo",
          role: meta?.role || "Estrutura salva pelo módulo no backup",
          detail,
          moduleId: mod.id,
          moduleLabel: mod.label,
          color: mod.color,
          icon: mod.icon,
          bytes
        });
      }
    }
    items.sort((a, b) => b.bytes - a.bytes);
    const totalBytes = items.reduce((sum, item) => sum + item.bytes, 0);
    return { items, totalBytes, byModule: buildByModule(items) };
  }

  function inspectBatch(payloads) {
    const agg = new Map();
    let docCount = 0;
    for (const payload of Array.isArray(payloads) ? payloads : []) {
      if (!payload || typeof payload !== "object") continue;
      docCount++;
      for (const [key, value] of Object.entries(payload)) {
        if (META_KEYS.has(key) || value == null) continue;
        const bytes = jsonBytes(value);
        const cur = agg.get(key);
        if (cur) {
          cur.bytes += bytes;
          cur.docs++;
        } else {
          agg.set(key, { bytes, docs: 1 });
        }
      }
    }
    const items = [...agg.entries()].map(([key, info]) => {
      const meta = STRUCTURE_META[key];
      const mod = moduleInfo(inferModuleId(key));
      return {
        key,
        title: meta?.title || key,
        origin: meta?.origin || "Dados do módulo",
        role: meta?.role || "Estrutura salva pelo módulo no backup",
        detail: docCount > 1 ? `em ${plural(info.docs, "documento", "documentos")}` : "",
        moduleId: mod.id,
        moduleLabel: mod.label,
        color: mod.color,
        icon: mod.icon,
        bytes: info.bytes
      };
    });
    items.sort((a, b) => b.bytes - a.bytes);
    const totalBytes = items.reduce((sum, item) => sum + item.bytes, 0);
    return { items, totalBytes, byModule: buildByModule(items) };
  }

  function filterPayload(payload, selectedKeys) {
    const keep = selectedKeys instanceof Set ? selectedKeys : new Set(selectedKeys || []);
    const out = {};
    if (!payload || typeof payload !== "object") return out;
    for (const [key, value] of Object.entries(payload)) {
      if (META_KEYS.has(key) || keep.has(key)) out[key] = value;
    }
    return out;
  }

  /* ---------------- modal ---------------- */
  let active = null; // { resolve, selected, includeAttachment, info, attachment, modal }

  function ensureModal() {
    let el = document.getElementById("backup-preview-modal");
    if (el) return el;
    document.body.insertAdjacentHTML("beforeend", `
      <div id="backup-preview-modal" class="fixed inset-0 hidden items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="bp-title">
        <div class="bp-win">
          <button type="button" class="files-win-close" data-bp-close aria-label="Fechar revisão do backup" title="Fechar"></button>
          <header class="bp-head">
            <span class="bp-head-title">
              <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${BACKUP_ICON}</svg>
              <h2 id="bp-title">Revisar backup</h2>
              <span class="files-win-module" id="bp-dest"></span>
            </span>
            <p class="bp-sub" id="bp-sub"></p>
          </header>
          <div class="bp-body">
            <section class="bp-summary" aria-live="polite">
              <div class="bp-summary-top">
                <div>
                  <div class="bp-label">Tamanho estimado do backup</div>
                  <div class="bp-total" id="bp-total">0 B</div>
                </div>
                <div class="bp-quick">
                  <button type="button" class="bp-btn" data-bp-all>Marcar tudo</button>
                  <button type="button" class="bp-btn" data-bp-none>Desmarcar tudo</button>
                </div>
              </div>
              <div class="bp-bar" id="bp-bar"></div>
              <div class="bp-legend" id="bp-legend"></div>
            </section>
            <div class="bp-list" id="bp-list"></div>
          </div>
          <footer class="bp-foot">
            <span class="bp-foot-info" id="bp-foot-info"></span>
            <div class="bp-foot-actions">
              <button type="button" class="bp-btn ghost" data-bp-close>Cancelar</button>
              <button type="button" class="bp-btn primary" id="bp-confirm" data-bp-confirm></button>
            </div>
          </footer>
        </div>
      </div>`);
    el = document.getElementById("backup-preview-modal");
    el.addEventListener("click", (e) => {
      if (e.target === el || e.target.closest("[data-bp-close]")) return finish(null);
      if (e.target.closest("[data-bp-all]")) {
        if (!active) return;
        active.selected = new Set(active.info.items.map((i) => i.key));
        if (active.attachment) active.includeAttachment = true;
        syncChecks();
        updateSummary();
        return;
      }
      if (e.target.closest("[data-bp-none]")) {
        if (!active) return;
        active.selected.clear();
        active.includeAttachment = false;
        syncChecks();
        updateSummary();
        return;
      }
      if (e.target.closest("[data-bp-confirm]")) {
        if (!active) return;
        const keys = [...active.selected];
        if (!keys.length && !active.includeAttachment) return;
        const { payload, info, includeAttachment } = active;
        const labels = info.items.filter((i) => active.selected.has(i.key)).map((i) => i.title);
        return finish({
          selectedKeys: keys,
          labels,
          payload: payload ? filterPayload(payload, active.selected) : null,
          includeAttachment
        });
      }
    });
    el.addEventListener("change", (e) => {
      if (!active) return;
      const input = e.target;
      if (input.dataset.bpKey) {
        if (input.checked) active.selected.add(input.dataset.bpKey);
        else active.selected.delete(input.dataset.bpKey);
        syncChecks();
        updateSummary();
      } else if (input.hasAttribute("data-bp-attachment")) {
        active.includeAttachment = !!input.checked;
        syncChecks();
        updateSummary();
      }
    });
    return el;
  }

  function onKeydown(e) {
    if (!active || e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    finish(null);
  }

  function syncChecks() {
    if (!active) return;
    active.modal.querySelectorAll("input[data-bp-key]").forEach((inp) => {
      const checked = active.selected.has(inp.dataset.bpKey);
      inp.checked = checked;
      inp.closest(".bp-row")?.classList.toggle("is-off", !checked);
    });
    const att = active.modal.querySelector("input[data-bp-attachment]");
    if (att) {
      att.checked = active.includeAttachment;
      att.closest(".bp-row")?.classList.toggle("is-off", !active.includeAttachment);
    }
  }

  function updateSummary() {
    if (!active) return;
    const { modal, info, selected, attachment, includeAttachment } = active;
    const chosen = info.items.filter((i) => selected.has(i.key));
    const jsonSum = chosen.reduce((sum, i) => sum + i.bytes, 0);
    const attBytes = attachment && includeAttachment ? (attachment.bytes || 0) : 0;
    const total = jsonSum + attBytes;
    const fullTotal = info.totalBytes + (attachment ? attachment.bytes || 0 : 0);

    modal.querySelector("#bp-total").innerHTML = `${escapeHtml(formatBytes(total))} <small>de ${escapeHtml(formatBytes(fullTotal))}</small>`;

    const grouped = buildByModule(chosen);
    if (attBytes > 0) {
      const pdfMod = moduleInfo("pdf");
      const found = grouped.find((g) => g.moduleId === pdfMod.id);
      if (found) found.bytes += attBytes;
      else grouped.push({ moduleId: pdfMod.id, label: "PDF anexo", color: pdfMod.color, bytes: attBytes, count: 1 });
      grouped.sort((a, b) => b.bytes - a.bytes);
    }

    const bar = modal.querySelector("#bp-bar");
    bar.innerHTML = total > 0
      ? grouped.map((g) => `<i style="width:${Math.max(1.5, (g.bytes / total) * 100).toFixed(2)}%;background:${escapeHtml(g.color)}" title="${escapeHtml(g.label)}: ${escapeHtml(formatBytes(g.bytes))}"></i>`).join("")
      : "";

    const legend = modal.querySelector("#bp-legend");
    legend.innerHTML = grouped.map((g) => `<span><i style="background:${escapeHtml(g.color)}"></i>${escapeHtml(g.label)} <b>${escapeHtml(formatBytes(g.bytes))}</b></span>`).join("");

    const totalItems = info.items.length + (attachment ? 1 : 0);
    const pickedItems = chosen.length + (attachment && includeAttachment ? 1 : 0);
    const foot = modal.querySelector("#bp-foot-info");
    if (!pickedItems) {
      foot.textContent = "Selecione ao menos uma estrutura para continuar.";
      foot.classList.add("is-warn");
    } else {
      foot.textContent = `${pickedItems} de ${totalItems} estrutura(s) selecionada(s)`;
      foot.classList.remove("is-warn");
    }
    const btn = modal.querySelector("#bp-confirm");
    btn.disabled = !pickedItems;
  }

  function finish(result) {
    if (!active) return;
    const { modal, resolve } = active;
    active = null;
    window.removeEventListener("keydown", onKeydown, true);
    modal.classList.add("hidden");
    modal.classList.remove("flex");
    resolve(result);
  }

  function confirm(options = {}) {
    if (active) finish(null);
    const { payload = null, batch = null, destination = "Downloads", fileName = "", actionLabel = "Salvar backup", extraAttachment = null } = options;
    const info = batch ? inspectBatch(batch) : inspect(payload);
    const modal = ensureModal();
    const maxBytes = Math.max(1, ...info.items.map((i) => i.bytes), extraAttachment?.bytes || 0);
    const fullTotal = Math.max(1, info.totalBytes + (extraAttachment?.bytes || 0));

    modal.querySelector("#bp-dest").textContent = destination;
    modal.querySelector("#bp-sub").textContent = fileName || "Escolha quais estruturas incluir neste backup.";
    modal.querySelector("#bp-confirm").textContent = actionLabel;

    const list = modal.querySelector("#bp-list");
    const rows = info.items.map((item) => {
      const pct = ((item.bytes / fullTotal) * 100);
      const pctLabel = pct > 0 && pct < 0.1 ? "<0,1%" : `${pct.toLocaleString("pt-BR", { maximumFractionDigits: pct < 10 ? 1 : 0 })}%`;
      const meter = Math.max(2, (item.bytes / maxBytes) * 100);
      return `
        <label class="bp-row">
          <input type="checkbox" class="bp-check" data-bp-key="${escapeHtml(item.key)}" checked />
          <span class="bp-icon" style="--c:${escapeHtml(item.color)}"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">${item.icon}</svg></span>
          <span class="bp-main">
            <span class="bp-top">
              <span class="bp-title">${escapeHtml(item.title)}</span>
              <span class="bp-mod" style="--c:${escapeHtml(item.color)}">${escapeHtml(item.moduleLabel)}</span>
              <span class="bp-size">${escapeHtml(formatBytes(item.bytes))} <em>${pctLabel}</em></span>
            </span>
            <span class="bp-role">${escapeHtml(item.role)}${item.detail ? ` <span class="bp-detail">(${escapeHtml(item.detail)})</span>` : ""}</span>
            <span class="bp-origin">${escapeHtml(item.origin)}</span>
            <span class="bp-meter"><i style="width:${meter.toFixed(1)}%;background:${escapeHtml(item.color)}"></i></span>
          </span>
        </label>`;
    });

    if (extraAttachment) {
      const pdfMod = moduleInfo("pdf");
      const bytes = extraAttachment.bytes || 0;
      const pct = (bytes / fullTotal) * 100;
      const pctLabel = pct > 0 && pct < 0.1 ? "<0,1%" : `${pct.toLocaleString("pt-BR", { maximumFractionDigits: pct < 10 ? 1 : 0 })}%`;
      const meter = Math.max(2, (bytes / maxBytes) * 100);
      rows.push(`
        <label class="bp-row">
          <input type="checkbox" class="bp-check" data-bp-attachment checked />
          <span class="bp-icon" style="--c:${escapeHtml(pdfMod.color)}"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true">${PDF_ICON}</svg></span>
          <span class="bp-main">
            <span class="bp-top">
              <span class="bp-title">PDF anexo</span>
              <span class="bp-mod" style="--c:${escapeHtml(pdfMod.color)}">PDF</span>
              <span class="bp-size">${escapeHtml(formatBytes(bytes))} <em>${pctLabel}</em></span>
            </span>
            <span class="bp-role">Arquivo PDF original salvo junto do backup na pasta (${escapeHtml(extraAttachment.name || "documento.pdf")})</span>
            <span class="bp-origin">PaperDashDB · pdf_files_data</span>
            <span class="bp-meter"><i style="width:${meter.toFixed(1)}%;background:${escapeHtml(pdfMod.color)}"></i></span>
          </span>
        </label>`);
    }

    list.innerHTML = rows.length ? rows.join("") : `<p class="bp-empty">Nenhuma estrutura encontrada para incluir neste backup.</p>`;

    return new Promise((resolve) => {
      active = {
        resolve,
        payload,
        info,
        attachment: extraAttachment,
        includeAttachment: !!extraAttachment,
        selected: new Set(info.items.map((i) => i.key)),
        modal
      };
      syncChecks();
      updateSummary();
      window.addEventListener("keydown", onKeydown, true);
      modal.classList.remove("hidden");
      modal.classList.add("flex");
      modal.querySelector("#bp-confirm")?.focus({ preventScroll: true });
    });
  }

  root.BackupPreview = {
    KEY,
    isEnabled,
    setEnabled,
    toggleEnabled,
    formatBytes,
    jsonBytes,
    inspect,
    inspectBatch,
    filterPayload,
    confirm
  };
})(window);
