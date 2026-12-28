/* =========================================================================
   SPICE Studio — spice-subcircuit.js
   Janela "Criar do esquema": transforma o esquema aberto em um subcircuito, com o nome e os pinos escolhidos,
   e guarda o código e o desenho no Gerenciador de Modelos. A extração está em netlist/spice-netlist-gen.js.
   Exposto em window.SpiceSubcircuit.
========================================================================= */
(function (root) {
  "use strict";

  const esc = (v) => escapeHtml(v);
  let current = null;

  // Uma peça do programa não pode ser trocada por um subcircuito de mesmo nome
  const isOurs = (item) => !!item && !!(item.builtinKind || item.lib);
  const saved = (name) => ["model_code", "model_design"].map((type) => root.SpiceModelImport.sameName(type, name)[0]);

  // Cria (ou substitui) o código e o desenho. Devolve o item do código
  function save({ subcktName: name, subcktDef: code, pins }) {
    const E = root.SpiceModelsExplorer, F = root.SpiceModelFormats, { folderFor } = root.SpiceModelImport;
    const [oldCode, oldDesign] = saved(name), drawn = F.boxDesign(pins);
    const rec = oldCode ? E.updateModelCode(oldCode.id, { code }) : E.createModelCode(folderFor("fld_root_codes", "Subcircuitos"), { name, code });
    if (!oldDesign) E.createModelDesign(folderFor("fld_root_designs", "Subcircuitos"), { name, ...drawn });
    else { // com os mesmos pinos, o desenho que a pessoa fez continua
      const ports = F.matchPorts(oldDesign.ports || [], pins);
      E.updateModelDesign(oldDesign.id, ports === oldDesign.ports ? drawn : { ports });
    }
    return rec;
  }

  // source: () => o esquema como está agora; name: o nome sugerido
  function open({ source, name = "", onSaved }) {
    const { BTN, svgIcon, openerRect, settle, fly } = root.SpiceModelCodeEditor.frame, SMALL = `${BTN} is-small`;
    const origin = openerRect() || current?.origin, off = new Set(); // off: os rótulos que não viram pino
    current?.close(true);

    const win = document.createElement("div");
    win.className = "spice-float-win spice-examples-win spice-code-ed-win spice-import-win";
    win.setAttribute("role", "dialog");
    win.setAttribute("aria-label", "Criar subcircuito do esquema");
    win.innerHTML = `
      <div class="spice-float-head">
        <div class="files-win-title spice-code-ed-title">${svgIcon('<rect x="7" y="5" width="10" height="14" rx="1.500"/><path d="M2.500 9H7M2.500 15H7M17 12h4.500"/>')}<span>Criar do esquema</span>
          <input type="text" class="spice-code-ed-name-inp" data-role="name" aria-label="Nome do subcircuito" placeholder="Nome" spellcheck="false" autocomplete="off">
          <span class="files-win-module">SPICE</span></div>
        <button type="button" class="files-win-close" data-role="close" title="Fechar janela" aria-label="Fechar janela"></button>
      </div>
      <div class="spice-code-ed-body">
        <div class="spice-code-ed-main"><div class="spice-code-area">
          <div class="spice-gutter" data-role="gutter" aria-hidden="true"></div>
          <div class="spice-code-stack"><pre class="spice-hl-layer" data-role="highlight" aria-hidden="true"></pre><textarea class="spice-textarea" data-role="code" readonly spellcheck="false" aria-label="Código do subcircuito"></textarea></div>
        </div></div>
        <aside class="spice-code-ed-side" data-role="side"></aside>
      </div>
      <div class="spice-code-ed-foot">
        <span></span>
        <div class="spice-code-ed-btns">
          <button type="button" class="${SMALL}" data-role="cancel">Cancelar</button>
          <button type="button" class="${SMALL}" data-active="true" data-role="save">Criar</button>
        </div>
      </div>`;
    document.body.appendChild(win);

    const el = (r) => win.querySelector(`[data-role="${r}"]`), nameInp = el("name"), code = el("code"), side = el("side"), go = el("save");

    // O esquema pode mudar com a janela aberta: tudo sai dele a cada vez
    function read() {
      const Gen = root.SpiceNetlistGen, data = source(), typed = nameInp.value.trim(), all = Gen.extractSubcircuit(data, { name: typed }).available;
      const res = Gen.extractSubcircuit(data, { name: typed, exposedNets: all.filter((n) => !off.has(n)) }), errors = [...res.errors], old = saved(res.subcktName);
      if (!typed) errors.unshift("Dê um nome ao subcircuito.");
      else if (old.some(isOurs)) errors.unshift(`${res.subcktName} é o nome de uma peça do programa: escolha outro.`);
      return { ...res, errors, exists: old.some(Boolean) };
    }

    function paint() {
      const res = read(), { pins, available, errors, sources } = res, F = root.SpiceModelFormats, d = pins.length ? F.boxDesign(pins) : null;
      const text = res.subcktDef, spice = root.SpiceNetlistEditor?.highlightNetlist && text.length < 100000;
      code.value = text;
      el("highlight").innerHTML = `${spice ? root.SpiceNetlistEditor.highlightNetlist(text) : esc(text)}\n`;
      el("gutter").textContent = text.split("\n").map((_, i) => i + 1).join("\n");
      const r = d && Math.max(44, ...d.ports.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y)))) + 10;
      const notes = [
        ...(res.exists && !errors.length ? [`Já existe ${res.subcktName}: criar substitui o que está no Gerenciador.`] : []),
        ...(sources.length ? [`${sources.join(", ")} ${sources.length > 1 ? "entram" : "entra"} no bloco. Se ${sources.length > 1 ? "servem" : "serve"} só para testar, tire do esquema antes.`] : [])
      ];
      const scroll = side.scrollTop;
      side.innerHTML = `
        ${errors.length ? `<div class="spice-code-ed-box is-err"><div class="spice-code-ed-box-title">Falta resolver</div>${errors.map((e) => `<div>${esc(e)}</div>`).join("")}</div>` : ""}
        ${d ? `<div class="spice-import-preview"><svg viewBox="${-r} ${-r} ${2 * r} ${2 * r}" aria-label="Desenho do subcircuito">${root.SpiceModelsExplorer.compileDesignSvg(d.shapes)}${d.ports.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3" fill="#6366f1"/>`).join("")}</svg></div>` : ""}
        <div class="spice-code-ed-kv"><span>Nome no circuito:</span><code>${esc(res.subcktName)}</code></div>
        ${available.length ? `<div class="spice-code-ed-sec-title">Pinos (${pins.length} de ${available.length})</div>
          <div class="spice-import-list">${available.map((n, i) => `<label class="spice-import-row spice-subckt-pin"><input type="checkbox" data-i="${i}"${off.has(n) ? "" : " checked"}><strong>${esc(n)}</strong></label>`).join("")}</div>` : ""}
        ${notes.length ? `<div class="spice-code-ed-warnings">${notes.map((n) => `<div>${esc(n)}</div>`).join("")}</div>` : ""}`;
      side.scrollTop = scroll;
      side.querySelectorAll("input").forEach((box) => {
        box.onchange = () => {
          const pin = available[Number(box.dataset.i)];
          if (box.checked) off.delete(pin); else off.add(pin);
          paint();
          side.querySelector(`input[data-i="${box.dataset.i}"]`)?.focus();
        };
      });
      go.disabled = !!errors.length;
      go.textContent = res.exists ? "Substituir" : "Criar";
      return res;
    }

    function close(now) {
      if (win.style.pointerEvents) return;
      document.removeEventListener("keydown", onKey);
      if (current?.win === win) current = null;
      win.style.pointerEvents = "none";
      const motion = now === true ? null : fly(win, origin, true);
      if (motion) motion.onfinish = () => win.remove(); else win.remove();
    }
    function create() {
      const res = paint();
      if (res.errors.length) return;
      const rec = save(res);
      close();
      root.showToast?.(`${rec.name} criado: já está no menu circular, em Subcircuitos.`, "success");
      onSaved?.(rec);
    }
    const onKey = (e) => { if (!win.isConnected) document.removeEventListener("keydown", onKey); else if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    win.addEventListener("pointerenter", paint);
    nameInp.value = name;
    nameInp.oninput = paint;
    nameInp.onkeydown = (e) => { if (e.key === "Enter") create(); };
    code.addEventListener("scroll", () => {
      el("highlight").scrollTop = el("gutter").scrollTop = code.scrollTop;
      el("highlight").scrollLeft = code.scrollLeft;
    });
    el("close").onclick = el("cancel").onclick = close;
    go.onclick = create;
    current = { win, origin, close };

    settle(win, 760, 500, 480, 320);
    paint();
    fly(win, origin, false);
    nameInp.focus({ preventScroll: true });
    nameInp.select();
    return win;
  }

  root.SpiceSubcircuit = { open, save };
})(typeof window !== "undefined" ? window : globalThis);
