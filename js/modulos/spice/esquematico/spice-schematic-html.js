/* =========================================================================
   SPICE Studio — spice-schematic-html.js
   HTML e ícones do esquemático: a moldura com os botões do canto, a janela do controle
   de simulação, as configurações e os ícones do menu de cada peça.
   Exposto em window.SpiceSchematicHtml.
========================================================================= */
(function (root) {
  "use strict";

  // As análises, como botões da barra de cima
  const ANALYSES = [
    ["live", "Tempo real", '<path d="M18 8a4 4 0 0 1 0 8c-4 0-8-8-12-8a4 4 0 0 0 0 8c4 0 8-8 12-8z"/>', "Roda até você pausar, e aceita mudanças no circuito enquanto roda. Usa o ngspice offline."],
    ["tran", "Transiente", '<path d="M3 19V5M3 19h18M6 15c2-9 4-9 6-3s4 3 7-6"/>', "As tensões e correntes ao longo do tempo (.tran)."],
    ["ac", "Frequência", '<path d="M3 19V5M3 19h18M5 8h7c3 0 4 3 7 9"/>', "Ganho e fase em cada frequência, o diagrama de Bode (.ac)."],
    ["dc", "Varredura DC", '<path d="M3 19V5M3 19h18M6 16L18 6M15 6h3v3"/>', "Varia uma fonte contínua e mostra o resultado de cada valor (.dc)."],
    ["op", "Ponto de operação", '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', "As tensões e correntes contínuas do circuito em repouso (.op)."]
  ];

  const escapeAttr = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  const COMP_ICONS = {
    edit: '<path d="M4 20h4L19 9a2.100 2.100 0 0 0-3-3L5 17zM14.500 7.500l3 3"/>',
    rename: '<path d="M4 7V5h11v2M9.500 5v11M7.500 16h4M15 19l5-5M20 14l1.500 1.500-5 5H15z"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-2.340-5.660L20 8.500M20 3.500v5h-5"/>',
    flip: '<path d="M12 3v18" stroke-dasharray="2.500 2.500"/><path d="M9 7v10H3zM15 7v10h6z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    delete: '<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
    sim: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>'
  };
  // "R1" ou "1k" com um olho embaixo: riscado quando a opção esconde, aberto quando mostra
  const textIcon = (text, hides) => `<text x="12" y="11" text-anchor="middle" font-size="12.500" font-weight="800" fill="currentColor" stroke="none" font-family="system-ui, sans-serif">${text}</text><path d="M5 18c2.300-3.200 4.600-4.600 7-4.600s4.700 1.400 7 4.600c-2.300 3.200-4.600 4.600-7 4.600S7.300 21.200 5 18z" stroke-width="1.500"/>${hides ? '<path d="M6.500 23L17.500 13" stroke-width="1.700"/>' : '<circle cx="12" cy="18" r="1.700" fill="currentColor" stroke="none"/>'}`;

  const frameHtml = (opts) => `
      <div class="spice-sch-wrap">
        <div class="spice-sch-stage" data-role="stage">
          <div class="spice-wire-badge hidden" data-role="wire-badge">Modo Fio (W) · Esc para sair</div>
          <svg class="spice-sch-svg" data-role="svg" tabindex="0">
            <defs>
              <pattern id="spice-sch-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <circle cx="0" cy="0" r="1" fill="currentColor" opacity="0.28"></circle>
              </pattern>
            </defs>
            <rect data-role="bg-grid" width="100%" height="100%" fill="url(#spice-sch-grid)"></rect>
            <g data-role="world">
              <g data-layer="wires"></g>
              <g data-layer="junctions"></g>
              <g data-layer="comps"></g>
              <g data-layer="lamps" pointer-events="none"></g>
              <g data-layer="displays" pointer-events="none"></g>
              <g data-layer="live" pointer-events="none"></g>
              <g data-layer="preview"></g>
              <g data-layer="sim-selection"></g>
            </g>
          </svg>

          <!-- Janela flutuante de configurações do Esquemático SPICE -->
          <div data-role="settings-popover"
            style="bottom: 4.75rem; touch-action: pan-y; overscroll-behavior: contain;"
            class="spice-settings-pop hidden absolute right-4 z-40 w-72 sm:w-80 overflow-hidden">
          </div>

          <!-- Botões flutuantes do Esquemático SPICE (Tela cheia + Configurações) -->
          <div data-role="settings-fab-wrap" class="absolute bottom-4 right-4 z-30 flex items-end gap-2.5">
            ${opts.cornerHtml || ""}
            <div class="flex flex-col items-center gap-2">
              <button type="button" data-role="fullscreen-fab"
                title="Tela cheia do SPICE Studio"
                aria-label="Tela cheia do SPICE Studio"
                aria-pressed="false"
                class="board-fullscreen-btn spice-corner-btn">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
              </button>
              <button type="button" data-role="settings-fab"
                title="Configurações do esquemático"
                aria-label="Configurações do esquemático"
                aria-expanded="false"
                class="spice-corner-btn is-gear">
                <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round"
                    d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

  function simControlHtml(c) {
    const esc = escapeAttr, svgIcon = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
    const button = "nav-icon-3d header-action-3d spice-top-btn is-wide";
    const field = (key, label, value, hint = "") => `<label><span>${label}</span><input data-sc="${key}" value="${esc(value)}" placeholder="${hint}" autocomplete="off" spellcheck="false"></label>`;
    const list = (key, label, options, current) => `<label><span>${label}</span><select data-sc="${key}" class="w-full">${options.map(([v, text]) => `<option value="${v}"${String(v) === String(current) ? " selected" : ""}>${text}</option>`).join("")}</select></label>`;
    const check = (key, label, on) => `<label class="is-check"><input type="checkbox" data-sc="${key}"${on ? " checked" : ""}><span>${label}</span></label>`;
    const convergence = c.convergence || "standard", advanced = convergence !== "standard" || !!c.extraDirectives;
    return `
        <form class="radial-ed-win spice-sim-win" role="dialog" aria-modal="true" aria-label="Controle de simulação ${esc(c.id)}">
          <header class="files-win-title">${svgIcon('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>')}<span>Controle de simulação</span><span class="files-win-module">${esc(c.id)}</span></header>
          <button type="button" class="radial-ed-close-btn" data-sc="close" title="Fechar" aria-label="Fechar">${svgIcon('<path d="M6 18L18 6M6 6l12 12"/>')}</button>
          <div class="spice-sim-body">
            <div class="spice-sim-types" role="radiogroup" aria-label="Tipo de análise">
              ${ANALYSES.map(([type, name, icon]) => `<button type="button" role="radio" class="${button}" data-type="${type}">${svgIcon(icon)}${name}</button>`).join("")}
            </div>
            <p data-sc-about></p>
            <section data-sc-sec="live">
              ${list("liveSpeed", "Velocidade", (root.SpiceLive?.SPEEDS || [1]).map(v => [v, root.SpiceLive?.speedLabel(v) || v]), Number(c.liveSpeed) || 1)}
              ${field("liveStep", "Passo máximo", c.liveStep || "", "auto")}
              ${check("liveUic", "Começar com o circuito descarregado, como ao ligar", c.liveUic !== false)}
            </section>
            <section data-sc-sec="tran">
              ${field("tstep", "Passo", c.tstep || "10u")}${field("tstop", "Tempo final", c.tstop || "5m")}
              ${field("tstart", "Início", c.tstart || "", "0")}${field("tmax", "Passo máximo", c.tmax || "", "auto")}
              ${check("uic", "Usar condições iniciais (uic)", c.uic)}
            </section>
            <section data-sc-sec="ac">
              ${list("acSweep", "Varredura", [["dec", "Década"], ["oct", "Oitava"], ["lin", "Linear"]], c.acSweep || "dec")}${field("acPoints", "Pontos", c.acPoints || "40")}
              ${field("fstart", "Frequência inicial", c.fstart || "1")}${field("fstop", "Frequência final", c.fstop || "100k")}
            </section>
            <section data-sc-sec="dc">
              ${field("dcSource", "Fonte", c.dcSource || "V1")}${field("dcStep", "Passo", c.dcStep || "0.1")}
              ${field("dcStart", "Início", c.dcStart ?? "0")}${field("dcStop", "Fim", c.dcStop ?? "5")}
            </section>
            <details${advanced ? " open" : ""}>
              <summary>Avançado</summary>
              <section>
                <div class="is-full">${list("convergence", "Convergência", [["standard", "Padrão (analógico)"], ["power", "Chaveamento e potência"], ["precision", "Alta precisão"], ["custom", "Personalizada"], ["none", "Nenhuma"]], convergence)}</div>
                <div class="is-full" data-sc-custom>${field("customOptions", "Opções do .options", c.customOptions || "", "method=gear reltol=1e-3")}</div>
                <label class="is-full"><span>Diretivas extras</span><textarea data-sc="extraDirectives" rows="2" spellcheck="false" placeholder=".param Rload=100">${esc(c.extraDirectives || "")}</textarea></label>
              </section>
            </details>
          </div>
          <footer>
            <button type="button" class="${button}" data-sc="cancel">Cancelar</button>
            <button type="submit" class="${button}" data-active="true">Aplicar</button>
          </footer>
        </form>`;
  }

  function settingsHtml(curTimeout) {
    const presets = [
      { label: "10s", val: 10 },
      { label: "20s", val: 20 },
      { label: "60s", val: 60 },
      { label: "120s", val: 120 },
      { label: "Sem limite", val: 0 }
    ];
    return `
        <div class="px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <div>
            <div class="text-xs font-bold text-slate-900 dark:text-white">Configurações do SPICE Studio</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">Simulação e menu circular</div>
          </div>
          <button type="button" data-role="settings-close" class="files-win-close" title="Fechar" aria-label="Fechar"></button>
        </div>

        <div class="board-settings-list p-3.5 space-y-3">
          <button type="button" data-role="settings-edit-radial" class="opt-action">
            <b>Editar o menu circular</b>
            <span>Escolher e ordenar os ícones</span>
          </button>

          <div class="spice-set-card">
            <label>
              <b>Tempo máximo de simulação</b>
              <input type="number" min="0" max="600" step="5" data-role="settings-timeout" value="${curTimeout}" aria-label="Tempo máximo de simulação, em segundos">
            </label>
            <span>Em segundos. Depois disso a simulação é interrompida; 0 deixa sem limite.</span>
            <div>
              ${presets.map(p => `<button type="button" data-timeout-preset="${p.val}" aria-pressed="${curTimeout === p.val}">${p.label}</button>`).join("")}
            </div>
          </div>
        </div>
      `;
  }

  root.SpiceSchematicHtml = { escapeAttr, ANALYSES, COMP_ICONS, textIcon, frameHtml, simControlHtml, settingsHtml };
})(window);
