// Configurações: variações da mesma peça. Cada uma guarda medidas, parâmetros com nome, o que aparece e os
// passos suprimidos; a tabela mostra o que muda de uma para outra. Completa o window.Model3DStudio.
(() => {
  const studio = window.Model3DStudio;
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const read = (v) => parseFloat(String(v).replace(",", "."));
  const text = (v) => String(v).replace(".", ",");
  const stepKey = (step) => step.key || step.id;

  Object.assign(studio, {
    configs() { return (this.model.configs ||= []); },

    // Tudo o que uma configuração pode mudar: chave → { nome, valor, tipo }
    configFields() {
      const fields = new Map();
      for (const { name, expr } of this.model.variables || []) fields.set(`v|${name}`, { label: name, value: expr, type: "text" });
      const walk = (list, prefix) => list.forEach((f) => {
        const name = prefix ? `${prefix} › ${f.name}` : f.name;
        for (const [key, value] of Object.entries(f.params || {})) {
          // Medida com conta é calculada: não é a configuração que a decide
          if (typeof value !== "number" || ["dir", "k", "size"].includes(key) || f.expr?.[`params.${key}`]) continue;
          fields.set(`p|${f.id}|${key}`, { label: `${name}: ${this.PARAM_LABELS[key] || key}`, value, type: "number" });
        }
        if (!prefix) fields.set(`s|${f.id}`, { label: `${name}: visível`, value: f.visible !== false, type: "boolean" });
        if (f.children) walk(f.children, name);
      });
      walk(this.model.features, "");
      // Passos de troca de configuração não entram: suprimir um deles não faz sentido
      for (const step of this.timeline().steps.filter((s) => !s.config)) fields.set(`o|${stepKey(step)}`, { label: `Passo “${step.label}”: suprimido`, value: !!step.off, type: "boolean" });
      return fields;
    },

    snapshotConfig() {
      return Object.fromEntries([...this.configFields()].map(([key, field]) => [key, field.value]));
    },

    addConfig() {
      let n = this.configs().length + 1;
      while (this.configs().some((c) => c.name === `Configuração ${n}`)) n++;
      const config = { id: this.uid("c"), name: `Configuração ${n}`, values: this.snapshotConfig() };
      this.configs().push(config);
      this.model.activeConfig = config.id;
      this.save();
      this.renderConfigs();
      return config;
    },

    // Leva o modelo para os valores da configuração. Vira um passo só: trocar de novo o substitui
    applyConfig(id) {
      const config = this.configs().find((c) => c.id === id);
      if (!config) return;
      if (this.editingStep) return showToast("Conclua a edição do passo primeiro.", "info");
      this.closeSketch();
      this.setTool(null);
      this.catchUp();
      const line = this.model.timeline;
      const last = line.steps.at(-1);
      if (last?.config && line.marker === line.steps.length) this.removeStep(line.steps.length - 1);
      const values = config.values;
      // Passos suprimidos primeiro: eles mudam quais peças existem
      let reshaped = false;
      this.model.timeline.steps.forEach((step, index) => {
        const off = values[`o|${stepKey(step)}`];
        if (off === undefined || !!step.off === off) return;
        const { off: was, ...rest } = step;
        this.replaceStep(index, { ...rest, key: stepKey(step), ...(off && { off: true }) });
        reshaped = true;
      });
      if (reshaped) this.showStep(this.model.timeline.marker);
      let variables = false;
      for (const v of this.model.variables || []) {
        const expr = values[`v|${v.name}`];
        if (expr !== undefined && expr !== v.expr) { v.expr = String(expr); variables = true; }
      }
      this.stepNote = { label: `Configuração: ${config.name}`, kind: "size", config: true };
      this.change((list) => {
        const walk = (items, top) => items.forEach((f) => {
          for (const key of Object.keys(f.params || {})) {
            const value = values[`p|${f.id}|${key}`];
            if (value !== undefined) f.params[key] = value;
          }
          if (top && values[`s|${f.id}`] !== undefined) f.visible = values[`s|${f.id}`];
          if (f.children) walk(f.children, false);
        });
        walk(list, true);
      });
      this.stepNote = null;
      this.model.activeConfig = id;
      if (variables) this.paramsDirty = true;
      this.save();
      this.refresh();
      this.renderConfigs();
    },

    openConfigs() {
      if (this.configPanel) return this.closeConfigs();
      const panel = document.createElement("div");
      panel.className = "m3d-configs";
      panel.addEventListener("click", (e) => this.configClick(e));
      panel.addEventListener("change", (e) => this.configChange(e));
      panel.addEventListener("keydown", (e) => e.stopPropagation());
      this.root.querySelector(".m3d-stage").appendChild(panel);
      this.configPanel = panel;
      this.renderConfigs();
    },

    closeConfigs() {
      this.configPanel?.remove();
      this.configPanel = null;
    },

    renderConfigs() {
      const panel = this.configPanel;
      if (!panel) return;
      if (!panel.isConnected) return this.closeConfigs();
      const fields = this.configFields();
      const list = this.configs();
      const extra = (this.model.configColumns ||= []);
      // Colunas: o que difere entre as configurações e o que o usuário pôs na tabela
      // O que uma configuração mais antiga não tem vale como está no modelo (passo que nem existia: não suprimido)
      const valueOf = (c, key) => c.values[key] ?? (key.startsWith("o|") ? false : fields.get(key).value);
      const differs = [...fields.keys()].filter((key) => new Set(list.map((c) => JSON.stringify(valueOf(c, key)))).size > 1);
      const columns = [...new Set([...extra, ...differs])].filter((key) => fields.has(key));
      const cell = (c, key) => {
        const { type } = fields.get(key);
        const value = valueOf(c, key);
        return type === "boolean" ? `<input type="checkbox" data-cell="${key}"${value ? " checked" : ""}>`
          : `<input class="m3d-field" type="text" data-cell="${key}" value="${escapeHtml(String(type === "number" ? text(value) : value))}">`;
      };
      panel.innerHTML = `
        <header><b>Configurações</b><button type="button" class="m3d-btn" data-c="close" aria-label="Fechar">✕</button></header>
        <div class="m3d-configs-table"><table>
          <tr><th>Nome</th>${columns.map((key) => `<th>${escapeHtml(fields.get(key).label)}</th>`).join("")}<th></th></tr>
          ${list.map((c) => `<tr data-id="${c.id}"${c.id === this.model.activeConfig ? ' class="on"' : ""}>
            <td><input class="m3d-field" type="text" data-name value="${escapeHtml(c.name)}" aria-label="Nome da configuração"></td>
            ${columns.map((key) => `<td>${cell(c, key)}</td>`).join("")}
            <td><button type="button" class="m3d-btn" data-c="apply">Aplicar</button>
              <button type="button" class="m3d-btn" data-c="update" title="Guardar nela o modelo como está agora">Atualizar</button>
              <button type="button" class="m3d-btn" data-c="remove" aria-label="Excluir ${escapeHtml(c.name)}">✕</button></td></tr>`).join("")}
        </table></div>
        ${list.length ? "" : "<p>Crie uma configuração com o modelo como está; depois mude o que quiser na tabela ou no modelo.</p>"}
        <div class="m3d-configs-actions">
          <button type="button" class="m3d-btn on" data-c="add">+ Nova a partir do modelo</button>
          ${list.length ? `<select class="m3d-field" data-column aria-label="Acrescentar coluna"><option value="">+ Coluna…</option>${[...fields].filter(([key]) => !columns.includes(key)).map(([key, f]) => `<option value="${escapeHtml(key)}">${escapeHtml(f.label)}</option>`).join("")}</select>` : ""}
        </div>`;
    },

    // Tempo de regeneração de cada peça, da mais lenta para a mais rápida: achar o passo culpado
    openTimes() {
      if (this.timesPanel) return this.closeTimes();
      const panel = document.createElement("div");
      panel.className = "m3d-configs m3d-times";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "Tempo por passo");
      panel.addEventListener("click", (e) => {
        if (e.target.closest("[data-c]")) return this.closeTimes();
        const btn = e.target.closest("[data-suppress]");
        if (btn) { this.toggleStep(Number(btn.dataset.suppress)); this.closeTimes(); this.openTimes(); }
      });
      panel.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Escape") this.closeTimes(); });
      this.root.querySelector(".m3d-stage").appendChild(panel);
      this.timesPanel = panel;
      const steps = this.timeline?.().steps || [];
      const rows = [...(this.stepTimes || new Map()).values()].sort((a, b) => b.ms - a.ms)
        .map((r) => ({ ...r, step: steps.findIndex((s) => s.label === r.name), off: steps.find((s) => s.label === r.name)?.off }));
      const top = rows[0]?.ms || 1;
      panel.innerHTML = `
        <header><b>Tempo por passo</b><button type="button" class="m3d-btn" data-c="close" aria-label="Fechar">✕</button></header>
        ${rows.length ? `<div class="m3d-configs-table"><table>
          ${rows.map((r) => `<tr><td>${escapeHtml(r.name)}</td>
            <td><span class="m3d-time-bar${r.ms >= 1000 ? " slow" : ""}" style="width:${Math.max(4, Math.round(r.ms / top * 120))}px"></span></td>
            <td class="m3d-time-ms${r.ms >= 1000 ? " slow" : ""}">${r.ms.toLocaleString("pt-BR")} ms${r.ms >= 1000 ? " · lento" : ""}${r.off ? " · suprimido" : ""}</td>
            <td>${r.step >= 0 ? `<button type="button" class="m3d-btn" data-suppress="${r.step}" title="${r.off ? "Reativar o passo: ele volta ao cálculo e à peça" : "Suprimir o passo: sai do cálculo e a peça sai sem ele"}">${r.off ? "Reativar" : "Suprimir"}</button>` : ""}</td></tr>`).join("")}
        </table></div>` : "<p>Nenhum passo calculado ainda nesta sessão.</p>"}`;
      panel.querySelector("[data-c]")?.focus();
    },

    closeTimes() {
      this.timesPanel?.remove();
      this.timesPanel = null;
    },

    configClick(e) {
      const action = e.target.closest("[data-c]")?.dataset.c;
      const id = e.target.closest("tr")?.dataset.id;
      const config = this.configs().find((c) => c.id === id);
      if (action === "close") return this.closeConfigs();
      if (action === "add") return this.addConfig();
      if (!config) return;
      if (action === "apply") return this.applyConfig(id);
      if (action === "update") config.values = this.snapshotConfig();
      if (action === "remove") this.model.configs = this.configs().filter((c) => c.id !== id);
      this.save();
      this.renderConfigs();
    },

    configChange(e) {
      const t = e.target;
      if (t.dataset.column !== undefined) {
        if (t.value) (this.model.configColumns ||= []).push(t.value);
      } else {
        const config = this.configs().find((c) => c.id === t.closest("tr")?.dataset.id);
        if (!config) return;
        if (t.dataset.name !== undefined) config.name = t.value.trim() || config.name;
        else if (t.type === "checkbox") config.values[t.dataset.cell] = t.checked;
        else if (t.dataset.cell.startsWith("p|")) {
          if (Number.isFinite(read(t.value))) config.values[t.dataset.cell] = read(t.value);
        } else config.values[t.dataset.cell] = t.value;
      }
      this.save();
      this.renderConfigs();
    },
  });
})();
