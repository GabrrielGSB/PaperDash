/* =========================================================================
   SPICE Studio — spice-model-import.js
   Janela de importar componentes: abre o seletor de arquivos do sistema, mostra o código no editor, diz o
   subtipo de cada peça e cria o modelo e o desenho. A leitura está em spice-model-formats.js.
   Exposto em window.SpiceModelImport.
========================================================================= */
(function (root) {
  "use strict";

  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const MAX_BYTES = 60 * 1024 * 1024, MAX_SHOWN = 200000;
  const toast = (text, type) => { if (typeof root.showToast === "function") root.showToast(text, type); };
  let current = null;

  // O seletor de arquivos do sistema
  function pick(opts) {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: root.SpiceModelFormats.EXTENSIONS.join(",") });
    input.addEventListener("change", () => { if (input.files[0]) openFile(input.files[0], opts); }, { once: true });
    input.click();
  }

  async function openFile(file, opts) {
    if (file.size > MAX_BYTES) return toast("O arquivo é grande demais para importar (limite de 60 MB).", "error");
    try { return open(file.name, new Uint8Array(await file.arrayBuffer()), opts); } catch (e) { toast(`Não consegui abrir o arquivo: ${e.message}`, "error"); }
  }

  const CATEGORY = { nmos: "Semicondutores", pmos: "Semicondutores", npn: "Semicondutores", pnp: "Semicondutores", diode: "Semicondutores", zener: "Semicondutores", opamp: "Analógico" };
  function categoryOf(part) {
    return CATEGORY[part.shape] || (/lógico|IBIS/i.test(part.subtype) ? "Digital" : /comparador|regulador|referência|555/i.test(part.subtype) ? "Analógico" : /resistor|capacitor|indutor|transformador|magnético/i.test(part.subtype) ? "Passivos" : /chave|driver/i.test(part.subtype) ? "Controle" : "Subcircuitos");
  }
  const sameName = (type, name) => { const E = root.SpiceModelsExplorer, k = E.normalizeNameKey(name); return E.loadTree().items.filter((i) => i.type === type && E.normalizeNameKey(i.name) === k); };
  function folderFor(rootId, category) {
    const E = root.SpiceModelsExplorer, items = E.loadTree().items;
    return items.find((i) => i.type === "folder" && i.parentId === rootId && (i.category === category || i.name === category))?.id || rootId;
  }

  // Cria (ou substitui) o modelo e o desenho de uma peça. Devolve o item do gerenciador
  function importPart(part) {
    const E = root.SpiceModelsExplorer, F = root.SpiceModelFormats, category = categoryOf(part);
    const [code] = sameName("model_code", part.name), [design] = sameName("model_design", part.name);
    if (part.kind === "model") {
      const rec = code ? E.updateModelCode(code.id, { code: part.code }) : E.createModelCode(folderFor("fld_root_codes", category), { name: part.name, code: part.code }), pins = rec.extractedPins || [];
      if (!design) E.createModelDesign(folderFor("fld_root_designs", category), { name: part.name, ...F.designFor(part) });
      else { // um símbolo importado antes: os pinos entram na ordem do modelo
        const ports = F.matchPorts(design.ports || [], pins);
        if (ports !== design.ports) E.updateModelDesign(design.id, { ports });
      }
      return rec;
    }
    const drawn = part.design || F.boxDesign(code?.extractedPins?.length ? code.extractedPins : ["1", "2"]), data = { ...drawn, ports: F.matchPorts(drawn.ports, code?.extractedPins || []) };
    return design ? E.updateModelDesign(design.id, data) : E.createModelDesign(folderFor("fld_root_designs", code ? root.SpiceModelImport.categoryOf(F.describe(code.code)) : "Subcircuitos"), { name: part.name, ...data });
  }

  function open(fileName, bytes, { onImported } = {}) {
    const F = root.SpiceModelFormats, E = root.SpiceModelsExplorer, { BTN, svgIcon, openerRect, settle, fly } = root.SpiceModelCodeEditor.frame, SMALL = `${BTN} is-small`;
    let file = F.read({ name: fileName, bytes });
    const origin = openerRect() || current?.origin;
    current?.win.remove();

    const win = document.createElement("div");
    win.className = "spice-float-win spice-examples-win spice-code-ed-win spice-import-win";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", "Importar componente");
    win.innerHTML = `
      <div class="spice-float-head">
        <div class="files-win-title">${svgIcon('<path d="M12 3.500V15M7.500 10.500L12 15l4.500-4.500M4.500 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>')}<span>Importar componente</span><span class="files-win-module">SPICE</span></div>
        <button type="button" class="files-win-close" data-role="close" title="Fechar janela" aria-label="Fechar janela"></button>
      </div>
      <div class="spice-code-ed-body">
        <div class="spice-code-ed-main"><div class="spice-code-area">
          <div class="spice-gutter" data-role="gutter" aria-hidden="true"></div>
          <div class="spice-code-stack"><pre class="spice-hl-layer" data-role="highlight" aria-hidden="true"></pre><textarea class="spice-textarea" data-role="code" spellcheck="false" autocomplete="off" autocapitalize="off" aria-label="Código do arquivo"></textarea></div>
        </div></div>
        <aside class="spice-code-ed-side" data-role="side"></aside>
      </div>
      <div class="spice-code-ed-foot">
        <button type="button" class="${SMALL}" data-role="other">Outro arquivo</button>
        <div class="spice-code-ed-btns">
          <button type="button" class="${SMALL}" data-role="cancel">Cancelar</button>
          <button type="button" class="${SMALL}" data-active="true" data-role="import">Importar</button>
        </div>
      </div>`;
    document.body.appendChild(win);
    current = { win, origin };

    const el = (r) => win.querySelector(`[data-role="${r}"]`), code = el("code"), side = el("side"), go = el("import");
    const main = file.parts.filter((p, _, all) => !p.helper && !(p.subtype === "Modelo térmico" && all.some((q) => q !== p && !q.helper))), chosen = new Set(main.length <= 6 ? main : main.slice(0, 1));
    let shown = [...chosen][0] || file.parts[0] || null, filter = "", timer = null;

    function paintCode() {
      const text = code.value, spice = shown?.kind === "model" && root.SpiceNetlistEditor?.highlightNetlist && text.length < 100000;
      el("highlight").innerHTML = `${spice ? root.SpiceNetlistEditor.highlightNetlist(text) : esc(text)}\n`;
      el("gutter").textContent = Array.from({ length: text.split("\n").length }, (_, i) => i + 1).join("\n");
    }
    function show(part) {
      shown = part;
      const text = part?.kind === "model" ? part.code : file.text || "";
      code.value = text.length > MAX_SHOWN ? `${text.slice(0, MAX_SHOWN)}\n... (o arquivo continua)` : text;
      code.readOnly = part?.kind !== "model" || text.length > MAX_SHOWN; // num desenho, o texto é só para ver
      code.scrollTop = 0;
      paintCode();
      paintSide();
    }

    function preview(part) {
      const d = part.kind === "model" ? sameName("model_design", part.name)[0] || F.designFor(part) : part.design;
      if (!d) return "";
      const r = Math.max(44, ...d.ports.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) + 10;
      return `<div class="spice-import-preview"><svg viewBox="${-r} ${-r} ${2 * r} ${2 * r}" aria-label="Desenho do componente">${E.compileDesignSvg(d.shapes)}${d.ports.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3" fill="#6366f1"><title>${esc(p.name)}</title></circle>`).join("")}</svg></div>`;
    }

    function paintSide() {
      const list = file.parts.filter((p) => !filter || `${p.name} ${p.subtype}`.toLowerCase().includes(filter)), rows = list.slice(0, 300), exists = shown && sameName(shown.kind === "model" ? "model_code" : "model_design", shown.name).length;
      const keep = side.querySelector(".spice-import-list")?.scrollTop || 0, design = shown ? preview(shown) : ""; // o desenho pode acrescentar um aviso
      const linked = shown?.kind === "symbol" && sameName("model_code", shown.name).length; // o modelo dele já está aqui
      const notes = [...(shown?.notes || []).filter((n) => !linked || !/Importe também/.test(n)), ...file.notes, ...(exists ? [`Já existe ${shown.name}: importar substitui ${shown.kind === "model" ? "o código" : "o desenho"}.`] : [])];
      side.innerHTML = `
        ${file.error ? `<div class="spice-code-ed-box is-err"><div class="spice-code-ed-box-title">Não dá para importar</div><div>${esc(file.error)}</div></div>` : ""}
        ${shown ? `<div class="spice-import-type"><strong>${esc(shown.subtype)}</strong><span>${esc(shown.name)}</span></div>` : ""}
        ${design}
        <div class="spice-code-ed-kv"><span>Arquivo:</span><strong>${esc(fileName)}</strong></div>
        ${file.format ? `<div class="spice-code-ed-kv"><span>Formato:</span><strong>${esc(file.format)}</strong></div>` : ""}
        ${shown?.pins.length ? `<div class="spice-code-ed-kv"><span>Pinos (${shown.pins.length}):</span><code>${esc(shown.pins.map((p, i) => (shown.roles?.[i] && shown.roles[i].toLowerCase() !== p.toLowerCase() ? `${p} (${shown.roles[i]})` : p)).join(", "))}</code></div>` : ""}
        ${notes.length ? `<div class="spice-code-ed-warnings">${notes.map((n) => `<div>${esc(n)}</div>`).join("")}</div>` : ""}
        ${file.parts.length > 1 ? `<div class="spice-code-ed-sec-title">Neste arquivo (${file.parts.length})</div>
          ${file.parts.length > 8 ? `<input type="search" class="spice-code-ed-name-inp" data-role="filter" placeholder="Buscar..." aria-label="Buscar no arquivo" value="${esc(filter)}">` : ""}
          <div class="spice-import-list">${rows.map((p) => `<div class="spice-import-row${p === shown ? " is-shown" : ""}" data-i="${file.parts.indexOf(p)}"><input type="checkbox" aria-label="Importar ${esc(p.name)}"${chosen.has(p) ? " checked" : ""}><button type="button"><strong>${esc(p.name)}</strong><small>${esc(p.helper ? `Peça interna · ${p.subtype}` : p.subtype)}</small></button></div>`).join("")}${list.length > rows.length ? `<small>E mais ${list.length - rows.length}. Use a busca.</small>` : ""}</div>` : ""}`;
      const box = side.querySelector(".spice-import-list");
      if (box) box.scrollTop = keep;
      side.querySelectorAll(".spice-import-row").forEach((row) => {
        const part = file.parts[Number(row.dataset.i)];
        row.querySelector("button").onclick = () => show(part);
        row.querySelector("input").onchange = (e) => { if (e.target.checked) chosen.add(part); else chosen.delete(part); count(); };
      });
      const search = el("filter");
      if (search) search.oninput = () => {
        filter = search.value.trim().toLowerCase();
        paintSide();
        const again = el("filter");
        again.focus();
        again.setSelectionRange(again.value.length, again.value.length);
      };
      count();
    }
    function count() {
      go.disabled = !chosen.size;
      go.textContent = chosen.size > 1 ? `Importar ${chosen.size}` : "Importar";
    }

    // O código pode ser corrigido antes de importar: o nome, os pinos e o subtipo acompanham
    code.addEventListener("input", () => {
      paintCode();
      if (shown?.kind !== "model") return;
      shown.code = code.value;
      clearTimeout(timer);
      timer = setTimeout(refresh, 250);
    });
    function refresh() {
      clearTimeout(timer);
      timer = null;
      const [fresh] = F.read({ name: "x.sub", bytes: new TextEncoder().encode(shown.code) }).parts;
      if (fresh) Object.assign(shown, { name: fresh.name, subtype: fresh.subtype, shape: fresh.shape, pins: fresh.pins, roles: fresh.roles, notes: fresh.notes });
      paintSide();
    }
    code.addEventListener("scroll", () => {
      el("highlight").scrollTop = el("gutter").scrollTop = code.scrollTop;
      el("highlight").scrollLeft = code.scrollLeft;
    });

    function close() {
      if (win.style.pointerEvents) return;
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      if (current?.win === win) current = null;
      win.style.pointerEvents = "none";
      const motion = fly(win, origin, true);
      if (motion) motion.onfinish = () => win.remove(); else win.remove();
    }
    const onKey = (e) => { if (!win.isConnected) document.removeEventListener("keydown", onKey); else if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    el("close").onclick = el("cancel").onclick = close;
    el("other").onclick = () => pick({ onImported });
    go.onclick = () => {
      if (timer) refresh();
      const parts = [...chosen], done = parts.map(importPart).filter(Boolean), alone = parts.filter((p) => p.kind === "symbol" && !sameName("model_code", p.name).length);
      close();
      const what = done.length === 1 ? `${done[0].name} importado` : `${done.length} componentes importados`;
      toast(alone.length ? `${what}. Falta o modelo de ${alone.length === 1 ? alone[0].name : `${alone.length} desenhos`} para poder usar.` : `${what}: já ${done.length === 1 ? "está" : "estão"} no menu circular.`, alone.length ? "info" : "success");
      onImported?.(done);
    };

    settle(win, 900, 580, 520, 340);
    show(shown);
    fly(win, origin, false);
    return win;
  }

  root.SpiceModelImport = { pick, openFile, open, importPart, categoryOf };
})(typeof window !== "undefined" ? window : globalThis);
