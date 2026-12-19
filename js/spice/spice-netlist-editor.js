/* =========================================================================
   SPICE Studio — spice-netlist-editor.js
   Editor de netlist (.cir/.sp) com numeração de linhas, destaque de sintaxe
   leve, construtor visual de análises, presets de convergência e tradutor
   amigável de erros do ngspice.
   Exposto em window.SpiceNetlistEditor.
========================================================================= */
(function (root) {
  "use strict";

  const CONVERGENCE_PRESETS = {
    standard: {
      id: "standard",
      label: "Analógico padrão",
      directive: ".options method=trap reltol=1e-3"
    },
    power: {
      id: "power",
      label: "Chaveamento / Potência",
      directive: ".options method=gear maxord=2 reltol=3e-3 abstol=1e-9 chgtol=1e-13 gmin=1e-11"
    },
    precision: {
      id: "precision",
      label: "Alta precisão",
      directive: ".options method=trap reltol=1e-5 abstol=1e-12 vntol=1e-7"
    }
  };

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  /* ---------------------------------------------------------------------
     1. Tradutor amigável de erros do ngspice
  --------------------------------------------------------------------- */
  function translateSpiceErrors(log) {
    const text = String(log || "");
    const lines = text.split(/\r?\n/);
    const errors = [];
    const seen = new Set();

    const pushErr = (code, message, hint, raw, action) => {
      const key = `${code}:${message}`;
      if (seen.has(key)) return;
      seen.add(key);
      errors.push({ code, message, hint, raw: raw || message, action: action || null });
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      if (/timestep too small/i.test(trimmed)) {
        pushErr(
          "TIMESTEP_TOO_SMALL",
          "Passo de tempo pequeno demais (não convergiu).",
          "Ative o preset \"Chaveamento / Potência (method=gear)\", aumente t_rise/t_fall dos pulsos, ou adicione um pequeno resistor série / snubber RC.",
          trimmed,
          { type: "apply-preset", preset: "power", label: "Aplicar preset Potência" }
        );
        continue;
      }

      const singMatch = /singular matrix.*?(?:check node\s+(\S+))?/i.exec(trimmed);
      if (singMatch) {
        const node = singMatch[1] ? ` (nó "${singMatch[1]}")` : "";
        pushErr(
          "SINGULAR_MATRIX",
          `Matriz singular${node}.`,
          "Verifique se há um nó flutuante sem referência ao terra (nó 0), capacitor em série sem caminho DC, ou malha fechada de fontes de tensão / indutores.",
          trimmed
        );
        continue;
      }

      const checkNode = /check nodes?\s+([A-Za-z0-9_.\-]+)/i.exec(trimmed);
      if (checkNode && /matrix|gmin|floating|error/i.test(text)) {
        pushErr(
          "CHECK_NODE",
          `Possível problema no nó "${checkNode[1]}".`,
          "Confirme que o nó possui caminho DC até o nó 0 (terra).",
          trimmed
        );
        continue;
      }

      if (/could not find library|unable to find definition of model|could not find a valid modelname|can't find model/i.test(trimmed)) {
        pushErr(
          "MODEL_NOT_FOUND",
          "Modelo ou biblioteca (.lib/.model) não encontrado.",
          "Importe o arquivo .lib/.mod no gerenciador de modelos ou adicione a definição .model/.subckt na própria netlist.",
          trimmed,
          { type: "open-models", label: "Abrir Modelos (.lib)" }
        );
        continue;
      }

      if (/no such function|unknown parameter|unrecognized/i.test(trimmed)) {
        pushErr(
          "SYNTAX_COMPAT",
          "Função ou sintaxe não reconhecida pelo ngspice.",
          "Se o circuito veio do LTspice, ative o modo de compatibilidade ngbehavior=ltpsa (ou verifique nomes de parâmetros).",
          trimmed,
          { type: "enable-ltpsa", label: "Ativar ngbehavior=ltpsa" }
        );
        continue;
      }

      if (/^error\b|circuit not parsed|simulation interrupted due to error|fatal/i.test(trimmed)) {
        pushErr("SPICE_ERROR", trimmed, "Revise a linha indicada e o log completo do ngspice.", trimmed);
      }
    }

    return errors;
  }

  /* ---------------------------------------------------------------------
     2. Highlight leve de sintaxe SPICE (HTML escapado)
  --------------------------------------------------------------------- */
  function highlightLine(raw) {
    const line = String(raw || "");
    if (/^\s*\*/.test(line)) {
      return `<span class="spice-hl-comment">${escapeHtml(line)}</span>`;
    }
    // Separa comentário inline ";" se houver
    const semi = line.indexOf(";");
    const code = semi >= 0 ? line.slice(0, semi) : line;
    const tail = semi >= 0 ? `<span class="spice-hl-comment">${escapeHtml(line.slice(semi))}</span>` : "";

    let html = escapeHtml(code);
    // Diretivas (.tran, .ac, .dc, .op, .model, .subckt, .param, .options, .include, .end...)
    html = html.replace(/^(\s*)(\.[A-Za-z_][A-Za-z0-9_]*)/i, `$1<span class="spice-hl-directive">$2</span>`);
    // Números e sufixos SPICE (1k, 10uF, 1.5MEG, 1e-9...)
    html = html.replace(/\b([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:meg|mil|[tgkmunpf])?[a-zµμΩ]*)\b/gi, (m, g1) => {
      if (/^[a-z]/i.test(g1)) return m;
      return `<span class="spice-hl-num">${g1}</span>`;
    });
    // Instância no início da linha (R1, C1, V1, D1, M1, X1...)
    html = html.replace(/^(\s*)([RCLVIGQMDJKSXBEFH][A-Za-z0-9_]*)/, (m, sp, inst) => {
      return `${sp}<span class="spice-hl-inst">${inst}</span>`;
    });
    return html + tail;
  }

  function highlightNetlist(text) {
    return String(text || "").split("\n").map(highlightLine).join("\n");
  }

  /* ---------------------------------------------------------------------
     3. Formatar / comentar linhas
  --------------------------------------------------------------------- */
  function formatNetlist(text) {
    const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    const out = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return "";
      if (trimmed.startsWith("*")) return "* " + trimmed.slice(1).trim();
      return trimmed.replace(/\s+/g, " ");
    });
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  }

  function toggleCommentSelection(textarea) {
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const val = textarea.value;
    const lineStart = val.lastIndexOf("\n", start - 1) + 1;
    let lineEnd = val.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = val.length;
    const block = val.slice(lineStart, lineEnd);
    const lines = block.split("\n");
    const allCommented = lines.every(l => /^\s*\*/.test(l) || !l.trim());
    const next = lines.map(l => {
      if (!l.trim()) return l;
      return allCommented ? l.replace(/^(\s*)\*\s?/, "$1") : `* ${l}`;
    }).join("\n");
    textarea.setRangeText(next, lineStart, lineEnd, "select");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /* ---------------------------------------------------------------------
     4. Construtor visual de diretivas (.tran/.ac/.dc/.op + .options)
  --------------------------------------------------------------------- */
  function buildAnalysisDirectives(cfg) {
    const lines = [];
    if (cfg.preset && CONVERGENCE_PRESETS[cfg.preset]) {
      lines.push(CONVERGENCE_PRESETS[cfg.preset].directive);
    }
    if (cfg.tran?.enabled) {
      const parts = [".tran", cfg.tran.tstep || "10u", cfg.tran.tstop || "5m"];
      if (cfg.tran.tstart) parts.push(cfg.tran.tstart);
      if (cfg.tran.tmax) parts.push(cfg.tran.tmax);
      if (cfg.tran.uic) parts.push("uic");
      lines.push(parts.join(" "));
    }
    if (cfg.ac?.enabled) {
      lines.push(`.ac ${cfg.ac.sweep || "dec"} ${cfg.ac.points || "40"} ${cfg.ac.fstart || "1"} ${cfg.ac.fstop || "100k"}`);
    }
    if (cfg.dc?.enabled) {
      lines.push(`.dc ${cfg.dc.source || "V1"} ${cfg.dc.start || "0"} ${cfg.dc.stop || "5"} ${cfg.dc.step || "0.1"}`);
    }
    if (cfg.op?.enabled) {
      lines.push(".op");
    }
    return lines;
  }

  function applyDirectivesToNetlist(netlist, directives) {
    const clean = String(netlist || "").replace(/\r\n/g, "\n").split("\n").filter((l) => {
      return !/^\s*\.(tran|ac|dc|op|options)\b/i.test(l);
    });
    const endIdx = clean.findIndex(l => /^\s*\.end\s*$/i.test(l));
    if (endIdx >= 0) {
      clean.splice(endIdx, 0, ...directives);
    } else {
      clean.push(...directives, ".end");
    }
    return clean.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
  }

  /* ---------------------------------------------------------------------
     5. Componente UI montável em um container
  --------------------------------------------------------------------- */
  function mount(container, opts = {}) {
    if (!container) return null;
    const onRun = typeof opts.onRun === "function" ? opts.onRun : () => {};
    const onChange = typeof opts.onChange === "function" ? opts.onChange : () => {};

    const builderState = {
      preset: "standard",
      tran: { enabled: true, tstep: "10u", tstop: "5m", tstart: "", tmax: "", uic: false },
      ac: { enabled: false, sweep: "dec", points: "40", fstart: "1", fstop: "100k" },
      dc: { enabled: false, source: "V1", start: "0", stop: "5", step: "0.1" },
      op: { enabled: false }
    };

    container.innerHTML = `
      <div class="spice-editor-wrap">
        <div class="spice-editor-toolbar">
          <div class="spice-editor-toolbar-group">
            <button type="button" data-act="format" class="spice-btn" title="Formatar espaços da netlist">Formatar</button>
            <button type="button" data-act="comment" class="spice-btn" title="Comentar/descomentar linhas selecionadas">Comentar *</button>
          </div>
          <div class="spice-editor-toolbar-group">
            <label class="spice-mini-label">Convergência</label>
            <select data-act="preset" class="pd-select spice-preset-select">
              <option value="standard">Analógico padrão</option>
              <option value="power">Chaveamento / Potência</option>
              <option value="precision">Alta precisão</option>
            </select>
            <button type="button" data-act="toggle-builder" class="spice-btn">Análises</button>
          </div>
        </div>

        <div class="spice-analysis-builder hidden" data-role="builder">
          <div class="spice-builder-row">
            <label class="spice-check"><input type="checkbox" data-b="tran.enabled" checked> <span>.tran</span></label>
            <input class="spice-inp" data-b="tran.tstep" value="10u" placeholder="tstep">
            <input class="spice-inp" data-b="tran.tstop" value="5m" placeholder="tstop">
            <input class="spice-inp" data-b="tran.tstart" value="" placeholder="tstart">
            <input class="spice-inp" data-b="tran.tmax" value="" placeholder="tmax">
            <label class="spice-check"><input type="checkbox" data-b="tran.uic"> <span>uic</span></label>
          </div>
          <div class="spice-builder-row">
            <label class="spice-check"><input type="checkbox" data-b="ac.enabled"> <span>.ac</span></label>
            <select class="spice-inp" data-b="ac.sweep">
              <option value="dec">dec</option>
              <option value="oct">oct</option>
              <option value="lin">lin</option>
            </select>
            <input class="spice-inp" data-b="ac.points" value="40" placeholder="pts">
            <input class="spice-inp" data-b="ac.fstart" value="1" placeholder="fstart">
            <input class="spice-inp" data-b="ac.fstop" value="100k" placeholder="fstop">
          </div>
          <div class="spice-builder-row">
            <label class="spice-check"><input type="checkbox" data-b="dc.enabled"> <span>.dc</span></label>
            <input class="spice-inp" data-b="dc.source" value="V1" placeholder="fonte">
            <input class="spice-inp" data-b="dc.start" value="0" placeholder="início">
            <input class="spice-inp" data-b="dc.stop" value="5" placeholder="fim">
            <input class="spice-inp" data-b="dc.step" value="0.1" placeholder="passo">
          </div>
          <div class="spice-builder-row">
            <label class="spice-check"><input type="checkbox" data-b="op.enabled"> <span>.op (Ponto de operação)</span></label>
            <button type="button" data-act="apply-builder" class="spice-btn spice-btn-primary">Aplicar na netlist</button>
          </div>
          <pre class="spice-builder-preview" data-role="preview"></pre>
        </div>

        <div class="spice-code-area">
          <div class="spice-gutter" data-role="gutter" aria-hidden="true">1</div>
          <div class="spice-code-stack">
            <pre class="spice-hl-layer" data-role="highlight" aria-hidden="true"></pre>
            <textarea class="spice-textarea" data-role="textarea" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="* Digite sua netlist SPICE aqui...&#10;.end"></textarea>
          </div>
        </div>
      </div>
    `;

    const ta = container.querySelector('[data-role="textarea"]');
    const hl = container.querySelector('[data-role="highlight"]');
    const gutter = container.querySelector('[data-role="gutter"]');
    const builder = container.querySelector('[data-role="builder"]');
    const preview = container.querySelector('[data-role="preview"]');
    const presetSel = container.querySelector('[data-act="preset"]');

    const syncHighlight = () => {
      const val = ta.value;
      hl.innerHTML = highlightNetlist(val) + "\n";
      const count = val.split("\n").length;
      const nums = [];
      for (let i = 1; i <= count; i++) nums.push(i);
      gutter.textContent = nums.join("\n");
    };

    const syncScroll = () => {
      hl.scrollTop = ta.scrollTop;
      hl.scrollLeft = ta.scrollLeft;
      gutter.scrollTop = ta.scrollTop;
    };

    const syncBuilderPreview = () => {
      const lines = buildAnalysisDirectives(builderState);
      preview.textContent = lines.length ? lines.join("\n") : "(nenhuma diretiva selecionada)";
    };

    ta.value = String(opts.value || "");
    syncHighlight();
    syncBuilderPreview();

    ta.addEventListener("input", () => { syncHighlight(); onChange(ta.value); });
    ta.addEventListener("scroll", syncScroll);
    ta.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        onRun(ta.value);
      } else if (e.key === "Tab") {
        e.preventDefault();
        ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end");
        syncHighlight();
        onChange(ta.value);
      }
    });

    container.querySelector('[data-act="format"]').onclick = () => {
      ta.value = formatNetlist(ta.value);
      syncHighlight();
      onChange(ta.value);
    };
    container.querySelector('[data-act="comment"]').onclick = () => toggleCommentSelection(ta);
    container.querySelector('[data-act="toggle-builder"]').onclick = () => {
      builder.classList.toggle("hidden");
      syncBuilderPreview();
    };
    presetSel.onchange = () => {
      builderState.preset = presetSel.value;
      syncBuilderPreview();
    };
    builder.addEventListener("input", (e) => {
      const key = e.target?.dataset?.b;
      if (!key) return;
      const [sec, field] = key.split(".");
      if (builderState[sec] && field in builderState[sec]) {
        builderState[sec][field] = e.target.type === "checkbox" ? e.target.checked : e.target.value.trim();
        syncBuilderPreview();
      }
    });
    container.querySelector('[data-act="apply-builder"]').onclick = () => {
      const dirs = buildAnalysisDirectives(builderState);
      ta.value = applyDirectivesToNetlist(ta.value, dirs);
      syncHighlight();
      onChange(ta.value);
    };

    return {
      getValue: () => ta.value,
      setValue: (v) => { ta.value = String(v || ""); syncHighlight(); },
      applyPreset: (presetId) => {
        if (!CONVERGENCE_PRESETS[presetId]) return;
        builderState.preset = presetId;
        presetSel.value = presetId;
        syncBuilderPreview();
        ta.value = applyDirectivesToNetlist(ta.value, buildAnalysisDirectives(builderState));
        syncHighlight();
        onChange(ta.value);
      },
      focus: () => ta.focus()
    };
  }

  root.SpiceNetlistEditor = {
    CONVERGENCE_PRESETS,
    translateSpiceErrors,
    highlightNetlist,
    formatNetlist,
    buildAnalysisDirectives,
    applyDirectivesToNetlist,
    mount
  };
})(window);
