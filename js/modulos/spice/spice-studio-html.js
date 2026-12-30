/* =========================================================================
   SPICE Studio — spice-studio-html.js
   HTML da tela do SPICE Studio e os ícones da barra de cima.
   Exposto em window.SpiceStudioHtml.
========================================================================= */
(function () {
  "use strict";

  const { getBoardNavArrow } = window.SpiceStudioUi;

  // Ícones da barra de cima, no traço dos do menu superior
  const TOP_ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity="0.18"/>',
    chip: '<rect x="7" y="4" width="10" height="16" rx="1.5" fill="currentColor" fill-opacity="0.18"/><path d="M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/>',
    save: '<path d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1z" fill="currentColor" fill-opacity="0.18"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    help: '<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.100.600-1.700 1.300-1.700 2.400M12 18.500h.01"/>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
    pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3.600"/>',
    stop: '<rect x="6.500" y="6.500" width="11" height="11" rx="1.500" fill="currentColor"/>',
    export: '<path d="M12 15V3.500M7.500 8L12 3.500 16.500 8M4.500 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
    netlist: '<path d="M6 3h8l4 4v13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z" fill="currentColor" fill-opacity="0.18"/><path d="M14 3v4h4M8.500 11.500h.01M11.500 11.500h3.500M8.500 14.500h.01M11.500 14.500h3.500M8.500 17.500h.01M11.500 17.500h3.500"/>',
    waveforms: '<path d="M2 12h4l3-7 4 14 3-7h6"/>',
    log: '<path d="M6 20v-6M12 20V6M18 20V10"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.500 5l-3 14"/>',
    registers: '<rect x="3" y="5" width="18" height="14" rx="1.500" fill="currentColor" fill-opacity="0.18"/><path d="M3 9.700h18M3 14.300h18M9 5v14M15 5v14"/>',
    memory: '<rect x="5" y="5" width="14" height="14" rx="1.500" fill="currentColor" fill-opacity="0.18"/><path d="M9 9h6v6H9zM9 5V2.500M15 5V2.500M9 21.500V19M15 21.500V19M5 9H2.500M5 15H2.500M21.500 9H19M21.500 15H19"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>'
  };
  const topIcon = (name) => `<svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${TOP_ICONS[name]}</svg>`;

  const statusErrorsHtml = (list) => list.map((e, i) => `
      <span class="spice-status-err-item">
        ${i > 0 ? '<span class="spice-status-err-sep">•</span>' : ""}
        <strong>${escapeHtml(e.message)}</strong>
        ${e.hint ? `<span class="spice-status-err-hint">— ${escapeHtml(e.hint)}</span>` : ""}
        ${e.action && e.action.type === "apply-preset"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label)}</button>`
          : ""}
        ${e.action && e.action.type === "use-live"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label)}</button>`
          : ""}
        ${e.action && e.action.type === "open-models"
          ? `<button type="button" class="spice-btn spice-err-action" data-err-idx="${i}">${escapeHtml(e.action.label || "Abrir Modelos")}</button>`
          : ""}
      </span>`).join("");

  const OP_TABLE_HTML = `
        <div class="spice-op-head">
          <strong>Ponto de Operação (.op)</strong>
          <input type="text" class="spice-inp spice-op-filter" id="spice-op-filter" placeholder="Filtrar nó/ramo...">
        </div>
        <table class="spice-op-table">
          <thead><tr><th>Nó / Ramo</th><th>Valor SI</th><th>Valor Exato</th></tr></thead>
          <tbody id="spice-op-tbody"></tbody>
        </table>`;

  const opRowsHtml = (entries, needle) => entries
    .filter(([k]) => !needle || k.toLowerCase().includes(needle))
    .map(([k, v]) => {
      const unit = k.startsWith("i(") || k.includes("#branch") ? "A" : "V";
      const si = window.SpiceUtils ? window.SpiceUtils.formatSI(v, unit, 4) : `${v} ${unit}`;
      return `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(si)}</td><td>${escapeHtml(String(v))}</td></tr>`;
    }).join("");

  const cornerHtml = () => [["arduinoCode", "Código e Serial da placa", "code"], ["registers", "Registradores da placa"], ["memory", "Memória da placa"], ["waveforms", "Formas de onda"], ["log", "Log e métricas"]].map(([tab, label, icon]) =>
    `<button type="button" data-spice-rtoggle="${tab}" class="spice-corner-btn${tab === "arduinoCode" || tab === "registers" || tab === "memory" ? " hidden" : ""}" title="${label}" aria-label="${label}" aria-pressed="false">${topIcon(icon || tab)}</button>`).join("");

  const workspaceHtml = (state, current) => `
      <div id="spice-studio-shell" class="spice-studio-shell">
        <header class="spice-topbar">
          <div class="spice-topbar-group">
            <button type="button" id="spice-new-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Novo circuito limpo" aria-label="Novo circuito limpo">${topIcon("plus")}</button>
            <button type="button" id="spice-examples-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.examplesOpen}" title="Abrir gerenciador de arquivos" aria-label="Arquivos" aria-pressed="${state.examplesOpen ? "true" : "false"}">${topIcon("folder")}</button>
            <button type="button" id="spice-models-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.modelsOpen}" title="Abrir modelos e designs" aria-label="Modelos e designs" aria-pressed="${state.modelsOpen ? "true" : "false"}">${topIcon("chip")}</button>
            <button type="button" id="spice-save-example-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Salvar este esquemático na raiz dos Arquivos" aria-label="Salvar">${topIcon("save")}</button>
            <button type="button" id="spice-netlist-toggle-btn" class="nav-icon-3d header-action-3d spice-top-btn" data-active="${state.netlistOpen}" title="Netlist" aria-label="Netlist" aria-pressed="${state.netlistOpen ? "true" : "false"}">${topIcon("netlist")}</button>
            <div class="spice-view-switch" role="group" aria-label="Vista do circuito">
              <button type="button" data-spice-view="2d" aria-pressed="true" title="Esquemático 2D">2D</button>
              <button type="button" data-spice-view="3d" aria-pressed="false" title="Bancada 3D (circuito próprio)">3D</button>
            </div>
          </div>
          <div class="spice-sim-title-wrap">
            <input type="text" id="spice-sim-title-inp" class="spice-sim-title-inp"
              value="${escapeHtml(current?.title || "Novo Circuito")}"
              placeholder="Nome da simulação..."
              title="Clique para editar o nome da simulação"
              aria-label="Nome da simulação" />
          </div>
          <div class="spice-topbar-group">
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn" onclick="ShortcutsHelp.toggle('spice', this)" title="Atalhos do SPICE Studio" aria-label="Atalhos do SPICE Studio" aria-haspopup="dialog" aria-expanded="false">${topIcon("help")}</button>
            <select id="spice-engine-sel" class="pd-select spice-topbar-sel" title="Motor de simulação">
              <option value="auto">Motor: Auto</option>
              <option value="wasm">Motor: WASM</option>
              <option value="ideal">Motor: Ideal (PSIM-like)</option>
              <option value="bridge-ngspice">Motor: Bridge (ngspice)</option>
              <option value="bridge-ltspice">Motor: Bridge (LTspice)</option>
              <option value="bridge-qspice">Motor: Bridge (QSPICE)</option>
            </select>
            <button type="button" id="spice-run-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Simular (Ctrl+Enter)" aria-label="Simular">${topIcon("play")}</button>
            <button type="button" id="spice-stop-btn" class="nav-icon-3d header-action-3d spice-top-btn hidden" title="Parar a simulação" aria-label="Parar a simulação">${topIcon("stop")}</button>
            <div class="spice-dropdown" id="spice-export-dropdown">
              <button type="button" id="spice-export-menu-btn" class="nav-icon-3d header-action-3d spice-top-btn" title="Exportar" aria-label="Exportar" aria-haspopup="menu" aria-expanded="false">${topIcon("export")}</button>
              <div id="spice-export-menu" class="spice-dropdown-menu hidden" role="menu">
                <button type="button" id="spice-copy-md-btn" class="spice-btn" role="menuitem" title="Copiar relatório Markdown + LaTeX">📋 MD + LaTeX</button>
                <button type="button" id="spice-import-json-btn" class="spice-btn" role="menuitem" title="Importar circuito via JSON (IA / Backup)">Importar JSON</button>
                <button type="button" id="spice-send-board-btn" class="spice-btn" role="menuitem" title="Enviar cópia do esquemático para a Lousa">${getBoardNavArrow()} Lousa</button>
              </div>
            </div>
            <button type="button" id="spice-offline-btn" class="nav-icon-3d header-action-3d spice-top-btn is-wide" title="Baixar motor WASM para uso offline"></button>
            <button type="button" id="spice-offline-clear" class="nav-icon-3d header-action-3d spice-top-btn hidden" title="Limpar cache WASM" aria-label="Limpar cache WASM">${topIcon("close")}</button>
          </div>
        </header>

        <div id="spice-fallback-banner" class="spice-fallback-banner hidden" role="alert">
          <span id="spice-fallback-msg"></span>
          <button type="button" id="spice-fallback-btn" class="spice-btn spice-btn-primary">Alternar para WASM Offline (ngspice)</button>
          <button type="button" id="spice-fallback-close" class="spice-btn" title="Dispensar">✕</button>
        </div>
        <div class="spice-split-body">
          <section class="spice-panel spice-left-pane" id="spice-left-pane">
            <div id="spice-live-bar" class="spice-live-bar hidden" role="group" aria-label="Simulação em tempo real">
              <i aria-hidden="true"></i><b data-live-time>0 s</b>
              <select data-live-speed title="Velocidade: quanto do circuito passa em um segundo" aria-label="Velocidade">${(window.SpiceLive?.SPEEDS || [1]).map(v => `<option value="${v}">${window.SpiceLive?.speedLabel(v) || v}</option>`).join("")}</select>
              <span data-live-rate title="O computador não alcança a velocidade pedida neste circuito" hidden></span>
              <span data-live-stop hidden></span>
              <span data-live-reset title="O pino RESET está em baixo" hidden>RESET: programa parado</span>
              <span data-live-pwm title="PWM rápido sem ponta de prova no nó: o circuito recebe a tensão média, sem as bordas. Abra uma ponta de prova no gráfico ou ligue o PWM fiel para ver cada borda" hidden></span>
              <button type="button" data-live-pwm-faithful title="PWM fiel: cada borda do PWM rápido vai ao circuito, mesmo sem ponta de prova. Mais lento acima de 2 kHz" hidden></button>
              <button type="button" data-live-mode title="Preciso: a placa vê o circuito no instante exato. Rápido: só a cada 4 ms, para acompanhar o relógio" hidden></button>
              <button type="button" data-live-values title="Valores mostrados no esquemático"></button>
            </div>
            <div id="spice-pane-sch" class="spice-right-content"></div>
            <div id="spice-pane-3d" class="spice-right-content hidden"></div>
          </section>
        </div>
        <div class="spice-statusbar">
          <span id="spice-engine-status" class="spice-status-badge" data-tone="idle">Pronto</span>
          <div id="spice-status-errors" class="spice-status-errors hidden" role="status" aria-live="polite"></div>
          <div class="spice-mobile-tabs">
            <button type="button" data-spice-mtab="netlist" class="spice-tab-btn is-active">Netlist</button>
            <button type="button" data-spice-mtab="waveforms" class="spice-tab-btn">Gráfico</button>
            <button type="button" data-spice-mtab="log" class="spice-tab-btn">Log &amp; .op</button>
          </div>
        </div>
        <div id="spice-netlist-win" class="spice-float-win spice-examples-win spice-code-ed-win spice-wf-win spice-netlist-win hidden" role="dialog" aria-label="Netlist">
          <div id="spice-netlist-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("netlist")}<span>Netlist</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-netlist-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-netlist" class="spice-float-body"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-wf-win" class="spice-float-win spice-examples-win spice-wf-win hidden" role="dialog" aria-label="Formas de onda">
          <div id="spice-wf-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("waveforms")}<span>Formas de onda</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-wf-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-wf" class="spice-float-body"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-log-win" class="spice-float-win spice-examples-win spice-wf-win hidden" role="dialog" aria-label="Log e métricas">
          <div id="spice-log-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("log")}<span>Log e métricas</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-log-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-log" class="spice-float-body spice-log-pane">
            <div id="spice-errors-box" class="spice-errors-box hidden"></div>
            <div id="spice-op-box" class="spice-op-box hidden"></div>
            <pre id="spice-log-box" class="spice-log-box">(execute uma simulação para ver o log do ngspice)</pre>
          </div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-arduino-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Código da placa">
          <div id="spice-arduino-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("code")}<span data-board-title="Código">Código do Arduino</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-arduino-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-arduino" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-registers-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Registradores">
          <div id="spice-registers-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("registers")}<span>Registradores</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-registers-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-registers" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-memory-win" class="spice-float-win spice-examples-win spice-wf-win ard-win hidden" role="dialog" aria-label="Memória">
          <div id="spice-memory-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("memory")}<span>Memória</span><span class="files-win-module" data-board>UNO</span></span>
            <button type="button" id="spice-memory-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-memory" class="spice-float-body ard-pane"></div>
          <div class="spice-wf-grip" data-side="left"></div>
          <div class="spice-wf-grip" data-side="right"></div>
        </div>
        <div id="spice-examples-win" class="spice-float-win spice-examples-win${state.examplesOpen ? "" : " hidden"}" role="dialog" aria-label="Gerenciador de arquivos do SPICE">
          <div id="spice-examples-win-head" class="spice-float-head">
            <span class="files-win-title"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg><span>Gerenciador de arquivos</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-examples-win-close" class="spice-btn" title="Fechar janela">✕</button>
          </div>
          <div id="spice-pane-examples" class="spice-float-body"></div>
        </div>
        <div id="spice-models-win" class="spice-float-win spice-examples-win spice-models-win${state.modelsOpen ? "" : " hidden"}" role="dialog" aria-label="Modelos e Designs do SPICE">
          <div id="spice-models-win-head" class="spice-float-head">
            <span class="files-win-title">${topIcon("chip")}<span>Modelos e Designs</span><span class="files-win-module">SPICE</span></span>
            <button type="button" id="spice-models-win-close" class="files-win-close" title="Fechar janela" aria-label="Fechar janela"></button>
          </div>
          <div id="spice-pane-models" class="spice-float-body"></div>
        </div>
        <div id="spice-json-modal" class="spice-json-modal hidden" role="dialog" aria-modal="true" aria-label="Importar circuito JSON" style="position:fixed;inset:0;z-index:1200;display:none;align-items:center;justify-content:center;background:rgba(15,23,42,0.55);">
          <div style="width:min(640px,92vw);max-height:86vh;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:12px;background:var(--pd-surface,#fff);color:var(--pd-text,#0f172a);border:1px solid rgba(148,163,184,0.35);box-shadow:0 20px 50px rgba(0,0,0,0.28);">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <strong>Importar Circuito (JSON — Contrato IA 3.2)</strong>
              <button type="button" id="spice-json-close" class="spice-btn">✕</button>
            </div>
            <input type="file" id="spice-json-file" accept=".json,application/json" style="font-size:12px;">
            <textarea id="spice-json-textarea" rows="10" class="spice-inp" style="font-family:monospace;font-size:12px;width:100%;resize:vertical;" placeholder='{"title":"Meu Circuito","components":[...],"wires":[...]}'></textarea>
            <div id="spice-json-msg" style="font-size:12px;color:#e11d48;min-height:16px;"></div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" id="spice-json-cancel" class="spice-btn">Cancelar</button>
              <button type="button" id="spice-json-load" class="spice-btn spice-btn-primary">Carregar circuito</button>
            </div>
          </div>
        </div>
      </div>
    `;

  window.SpiceStudioHtml = { topIcon, statusErrorsHtml, OP_TABLE_HTML, opRowsHtml, cornerHtml, workspaceHtml };
})();
