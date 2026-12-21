/* =========================================================================
   SPICE Studio — spice-netlist-gen.js
   Extração de netlist SPICE a partir do esquemático 2D usando Union-Find
   (DSU) + ERC (Electrical Rule Check). Sem DOM.
   Exposto em window.SpiceNetlistGen (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const getSymbols = () => root.SpiceSymbols || (typeof require === "function" ? require("./spice-symbols.js") : null);
  const getUtils = () => root.SpiceUtils || (typeof require === "function" ? require("./spice-utils.js") : null);
  const getModelsExplorer = () => root.SpiceModelsExplorer || null;

  const key = (x, y) => `${x},${y}`;

  class UnionFind {
    constructor() { this.parent = new Map(); }
    add(k) { if (!this.parent.has(k)) this.parent.set(k, k); }
    find(k) {
      this.add(k);
      let r = k;
      while (this.parent.get(r) !== r) r = this.parent.get(r);
      let c = k;
      while (this.parent.get(c) !== r) {
        const p = this.parent.get(c);
        this.parent.set(c, r);
        c = p;
      }
      return r;
    }
    union(a, b) {
      const ra = this.find(a), rb = this.find(b);
      if (ra !== rb) this.parent.set(rb, ra);
    }
  }

  function pointOnSegment(px, py, x0, y0, x1, y1) {
    if (x0 === x1 && px === x0) return py >= Math.min(y0, y1) && py <= Math.max(y0, y1);
    if (y0 === y1 && py === y0) return px >= Math.min(x0, x1) && px <= Math.max(x0, x1);
    return false;
  }

  /**
   * generate(schematicData, options)
   * schematicData: { components: [...], wires: [...] }
   * options: { title, directives: [".tran 10u 5m"] }
   * Retorna: { netlist, netMap, erc: [{ severity, code, message, refDes }], warnings, errors }
   */
  const SIM_CONVERGENCE_MAP = {
    standard: ".options method=trap reltol=1e-3",
    power: ".options method=gear maxord=2 reltol=3e-3 abstol=1e-9 chgtol=1e-13 gmin=1e-11",
    precision: ".options method=trap reltol=1e-5 abstol=1e-12 vntol=1e-7"
  };

  function buildSimControlDirectives(c) {
    const out = [];
    const type = String(c?.analysisType || "tran").toLowerCase();
    if (type === "tran") {
      const parts = [".tran", c.tstep || "10u", c.tstop || "5m"];
      if (c.tstart) parts.push(c.tstart);
      if (c.tmax) {
        if (!c.tstart) parts.push("0");
        parts.push(c.tmax);
      }
      if (c.uic) parts.push("uic");
      out.push(parts.join(" "));
    } else if (type === "ac") {
      out.push(`.ac ${c.acSweep || "dec"} ${c.acPoints || "40"} ${c.fstart || "1"} ${c.fstop || "100k"}`);
    } else if (type === "dc") {
      out.push(`.dc ${c.dcSource || "V1"} ${c.dcStart ?? "0"} ${c.dcStop ?? "5"} ${c.dcStep || "0.1"}`);
    } else if (type === "op") {
      out.push(".op");
    }

    const conv = String(c?.convergence || "standard");
    if (conv === "custom" && c.customOptions && String(c.customOptions).trim()) {
      const rawOpt = String(c.customOptions).trim();
      out.push(rawOpt.startsWith(".") ? rawOpt : `.options ${rawOpt}`);
    } else if (SIM_CONVERGENCE_MAP[conv]) {
      out.push(SIM_CONVERGENCE_MAP[conv]);
    }

    if (c.extraDirectives && String(c.extraDirectives).trim()) {
      for (const line of String(c.extraDirectives).split(/\r?\n/)) {
        const t = line.trim();
        if (t) out.push(t);
      }
    }
    return out;
  }

  function generate(schematicData, options = {}) {
    const S = getSymbols();
    const U = getUtils();
    const comps = Array.isArray(schematicData?.components) ? schematicData.components : [];
    const wires = Array.isArray(schematicData?.wires) ? schematicData.wires : [];
    const directives = Array.isArray(options.directives) ? options.directives : [".op"];
    const title = options.title || "PaperDash SPICE Schematic";

    const uf = new UnionFind();
    const erc = [];
    const addErc = (severity, code, message, refDes) => erc.push({ severity, code, message, refDes: refDes || null });

    // 1) Registrar todos os segmentos de fio e todos os pontos de pino
    const segments = [];
    for (const w of wires) {
      const pts = w.points || [];
      for (let i = 1; i < pts.length; i++) {
        const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
        const k0 = key(x0, y0), k1 = key(x1, y1);
        uf.add(k0); uf.add(k1);
        uf.union(k0, k1);
        segments.push([x0, y0, x1, y1]);
      }
    }

    const compPins = new Map();
    const seenIds = new Set();
    const groundKeys = [];
    const labelGroups = new Map();

    for (const c of comps) {
      if (c.kind !== "ground" && c.kind !== "net_label") {
        if (seenIds.has(c.id)) addErc("error", "DUP_REF", `Referência duplicada: ${c.id}.`, c.id);
        seenIds.add(c.id);
      }
      const pins = S ? S.getPinsWorld(c) : [];
      compPins.set(c.id, pins);
      for (const p of pins) {
        const pk = key(p.x, p.y);
        uf.add(pk);
        if (c.kind === "ground") groundKeys.push(pk);
        if (c.kind === "net_label") {
          const nm = String(c.name || "NET").trim().toLowerCase();
          if (!labelGroups.has(nm)) labelGroups.set(nm, []);
          labelGroups.get(nm).push({ key: pk, display: String(c.name || "NET").trim() });
        }
      }
    }

    // 2) Conectar qualquer pino/junção que esteja sobre um segmento de fio (junção T)
    const allPts = [...uf.parent.keys()].map(k => {
      const [x, y] = k.split(",").map(Number);
      return { k, x, y };
    });
    for (const [x0, y0, x1, y1] of segments) {
      const segKey = key(x0, y0);
      for (const pt of allPts) {
        if (pointOnSegment(pt.x, pt.y, x0, y0, x1, y1)) {
          uf.union(segKey, pt.k);
        }
      }
    }

    // 3) Unir todos os grounds e todos os net_labels com mesmo nome
    for (let i = 1; i < groundKeys.length; i++) uf.union(groundKeys[0], groundKeys[i]);
    const rootToLabel = new Map();
    for (const list of labelGroups.values()) {
      for (let i = 1; i < list.length; i++) uf.union(list[0].key, list[i].key);
      rootToLabel.set(uf.find(list[0].key), list[0].display);
    }

    const groundRoot = groundKeys.length ? uf.find(groundKeys[0]) : null;
    if (!groundRoot) {
      addErc("error", "NO_GROUND", "Circuito sem referência de terra (símbolo Terra / nó 0).");
    }

    // 4) Atribuir nomes limpos aos nós
    const rootToNet = new Map();
    let netCounter = 1;
    const getNetName = (x, y) => {
      const r = uf.find(key(x, y));
      if (groundRoot && r === groundRoot) return "0";
      if (!rootToNet.has(r)) {
        if (rootToLabel.has(r)) rootToNet.set(r, rootToLabel.get(r));
        else rootToNet.set(r, `N${String(netCounter++).padStart(3, "0")}`);
      }
      return rootToNet.get(r);
    };

    // 5) Gerar linhas de componentes + contagem de grau por nó (para ERC)
    const netDegree = new Map();
    const bumpDeg = (n) => netDegree.set(n, (netDegree.get(n) || 0) + 1);
    const bodyLines = [];
    const neededModels = new Set();
    const customSubckts = new Map();
    const customModels = new Map();
    const explorer = getModelsExplorer();
    const tryInjectExplorerModel = (modelName) => {
      if (!explorer || typeof explorer.findModelCodeByName !== "function" || !modelName) return false;
      const found = explorer.findModelCodeByName(modelName);
      if (!found || !found.code || !String(found.code).trim()) return false;
      const key = String(found.name || modelName).toLowerCase();
      if (found.spiceKind === "subckt") {
        if (!customSubckts.has(key)) customSubckts.set(key, String(found.code).trim());
      } else {
        if (!customModels.has(key)) customModels.set(key, String(found.code).trim());
      }
      return true;
    };
    const simControlDirectives = [];
    let needsOpampSubckt = false;

    for (const c of comps) {
      if (c.kind === "ground" || c.kind === "net_label") continue;
      if (c.kind === "sim_control") {
        simControlDirectives.push(...buildSimControlDirectives(c));
        continue;
      }
      const pins = compPins.get(c.id) || [];
      const nodes = pins.map(p => getNetName(p.x, p.y));
      nodes.forEach(bumpDeg);

      if (U && c.value) {
        const amb = U.detectAmbiguousUnit(c.value, c.kind === "resistor" ? "resistor" : "generic");
        if (amb) addErc("warning", amb.code, `${c.id}: ${amb.message}`, c.id);
      }

      switch (c.kind) {
        case "resistor":
        case "capacitor":
        case "inductor":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${c.value || "1k"}${c.ic ? ` IC=${c.ic}` : ""}`);
          break;
        case "vsource":
        case "isource":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${c.value || "DC 5"}`);
          break;
        case "diode":
        case "zener": {
          const m = c.model || (c.kind === "zener" ? "DZ_5V1" : "D_IDEAL");
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${m}`);
          if (!tryInjectExplorerModel(m) && (m === "D_IDEAL" || m === "DZ_5V1")) neededModels.add(m);
          break;
        }
        case "bjt_npn":
        case "bjt_pnp": {
          const m = c.model || (c.kind === "bjt_npn" ? "NPN_GEN" : "PNP_GEN");
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${m}`);
          if (!tryInjectExplorerModel(m) && (m === "NPN_GEN" || m === "PNP_GEN")) neededModels.add(m);
          break;
        }
        case "mos_n":
        case "mos_p": {
          const m = c.model || (c.kind === "mos_n" ? "NMOS_GEN" : "PMOS_GEN");
          // Bulk (pino 4) amarrado ao Source (pino 3)
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[2]} ${m} W=${c.W || "100u"} L=${c.L || "1u"}`);
          if (!tryInjectExplorerModel(m) && (m === "NMOS_GEN" || m === "PMOS_GEN")) neededModels.add(m);
          break;
        }
        case "sw_v": {
          const m = c.model || "SWMOD";
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${m}`);
          if (!tryInjectExplorerModel(m)) neededModels.add("SWMOD");
          break;
        }
        case "e_src":
        case "g_src":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${c.gain || "10"}`);
          break;
        case "opamp_ideal": {
          const sub = c.subckt || "PD_OPAMP_IDEAL";
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${sub}`);
          if (!tryInjectExplorerModel(sub) && sub === "PD_OPAMP_IDEAL") needsOpampSubckt = true;
          break;
        }
        case "transformer": {
          const l1 = `L${c.id}_1`, l2 = `L${c.id}_2`;
          bodyLines.push(`${l1} ${nodes[0]} ${nodes[1]} ${c.L1 || "10m"}`);
          bodyLines.push(`${l2} ${nodes[2]} ${nodes[3]} ${c.L2 || "10m"}`);
          bodyLines.push(`${c.id} ${l1} ${l2} ${c.k || "0.99"}`);
          break;
        }
        default: {
          const sym = S ? S.getSymbol(c.kind) : null;
          if (sym && sym.spiceKind === "model" && sym.modelName) {
            const pfx = String(sym.prefix || "D").toUpperCase();
            const ref = c.id.toUpperCase().startsWith(pfx) ? c.id : `${pfx}${c.id}`;
            const mName = c.model || sym.modelName;
            const nodeList = (pfx === "M" && nodes.length === 3) ? [...nodes, nodes[2]] : nodes;
            bodyLines.push(`${ref} ${nodeList.join(" ")} ${mName}`);
            if (!tryInjectExplorerModel(mName) && sym.modelDef) {
              const key = mName.toLowerCase();
              if (!customModels.has(key)) customModels.set(key, sym.modelDef);
            }
          } else if (sym && (sym.subcktName || sym.modelName)) {
            const subName = c.subckt || sym.subcktName || sym.modelName;
            const ref = /^x/i.test(c.id) ? c.id : `X${c.id}`;
            const symPorts = Array.isArray(sym.ports) ? sym.ports : (Array.isArray(sym.pins) ? sym.pins : []);
            const codeEntry = explorer?.findModelCodeByName?.(subName) || null;
            const codePinCount = Array.isArray(codeEntry?.extractedPins) ? codeEntry.extractedPins.length : 0;
            let orderedNodes = nodes;
            let paramExtras = "";
            if (codePinCount > 0 && symPorts.length > codePinCount && symPorts.some(p => p.role === "config")) {
              const elecNodes = [];
              const params = [];
              symPorts.forEach((p, idx) => {
                if (p.role === "config") {
                  if (p.defaultValue !== undefined && p.defaultValue !== "") params.push(`${p.name}=${p.defaultValue}`);
                } else if (nodes[idx] !== undefined) {
                  elecNodes.push(nodes[idx]);
                }
              });
              orderedNodes = elecNodes;
              if (params.length) paramExtras = ` ${params.join(" ")}`;
            }
            bodyLines.push(`${ref} ${orderedNodes.join(" ")} ${subName}${paramExtras}`);
            if (!tryInjectExplorerModel(subName) && sym.subcktDef && !customSubckts.has(subName.toLowerCase())) {
              customSubckts.set(subName.toLowerCase(), sym.subcktDef);
            }
          } else {
            addErc("warning", "UNKNOWN_KIND", `Componente "${c.kind}" ignorado na extração.`, c.id);
          }
          break;
        }
      }
    }

    for (const [net, deg] of netDegree.entries()) {
      if (net !== "0" && deg < 2) {
        addErc("warning", "FLOATING_NET", `Nó "${net}" está conectado a apenas ${deg} pino(s) (possível fio solto).`);
      }
    }

    const modelLines = [];
    if (neededModels.has("D_IDEAL")) modelLines.push(".model D_IDEAL D(IS=1e-14 N=1.0 RS=0.05)");
    if (neededModels.has("DZ_5V1")) modelLines.push(".model DZ_5V1 D(IS=1e-14 N=1.0 BV=5.1 IBV=1m)");
    if (neededModels.has("NPN_GEN")) modelLines.push(".model NPN_GEN NPN(BF=100 IS=1e-14)");
    if (neededModels.has("PNP_GEN")) modelLines.push(".model PNP_GEN PNP(BF=100 IS=1e-14)");
    if (neededModels.has("NMOS_GEN")) modelLines.push(".model NMOS_GEN NMOS(VTO=1.5 KP=0.05)");
    if (neededModels.has("PMOS_GEN")) modelLines.push(".model PMOS_GEN PMOS(VTO=-1.5 KP=0.05)");
    if (neededModels.has("SWMOD")) modelLines.push(".model SWMOD SW(Vt=2.5 Vh=0.1 Ron=0.05 Roff=1e6)");
    if (needsOpampSubckt) {
      modelLines.push(
        ".subckt PD_OPAMP_IDEAL inp inm out",
        "E1 out 0 VALUE = { LIMIT(1e5 * (V(inp) - V(inm)), -15, 15) }",
        "Rout out 0 1e6",
        ".ends PD_OPAMP_IDEAL"
      );
    }

    const customSubcktLines = [];
    for (const def of customModels.values()) {
      customSubcktLines.push(def);
    }
    for (const def of customSubckts.values()) {
      customSubcktLines.push(def);
    }

    const finalDirectives = simControlDirectives.length ? simControlDirectives : directives;
    const lines = [`* ${title}`, ...modelLines, ...customSubcktLines, ...bodyLines, ...finalDirectives, ".end"];
    const netMap = {};
    for (const [k, r] of uf.parent.entries()) {
      netMap[k] = (groundRoot && r === groundRoot) ? "0" : (rootToNet.get(r) || rootToLabel.get(r) || r);
    }

    return {
      netlist: lines.join("\n"),
      netMap,
      erc,
      errors: erc.filter(e => e.severity === "error"),
      warnings: erc.filter(e => e.severity === "warning")
    };
  }

  function extractSubcircuit(data, { name, exposedNets } = {}) {
    const safeName = String(name || "SUBCKT").replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "") || "SUBCKT";
    const components = Array.isArray(data?.components) ? data.components : [];
    const wires = Array.isArray(data?.wires) ? data.wires : [];

    let pins = Array.isArray(exposedNets) && exposedNets.length
      ? exposedNets.map(n => String(n).trim()).filter(Boolean)
      : [];
    if (!pins.length) {
      const seen = new Set();
      for (const c of components) {
        if (c.kind === "net_label") {
          const nm = String(c.name || "").trim();
          if (nm && !seen.has(nm.toUpperCase())) {
            seen.add(nm.toUpperCase());
            pins.push(nm);
          }
        }
      }
    }

    const errors = [];
    if (!pins.length) {
      errors.push("Nenhum pino exposto encontrado. Adicione rótulos de nó (net_label) ou informe exposedNets.");
    }

    const gen = generate({ components, wires }, { title: safeName, directives: [] });
    // Remove comentários, título, .end e erros de falta de terra (subcircuitos podem não ter nó 0 interno)
    const internalLines = gen.netlist
      .split(/\r?\n/)
      .filter(line => {
        const t = line.trim();
        if (!t) return false;
        if (t.startsWith("*")) return false;
        if (t.toLowerCase() === ".end") return false;
        return true;
      });

    const subcktDef = [
      `.subckt ${safeName} ${pins.join(" ")}`,
      ...internalLines,
      `.ends ${safeName}`
    ].join("\n");

    return {
      ok: errors.length === 0,
      subcktName: safeName,
      pins,
      subcktDef,
      errors
    };
  }

  const api = { UnionFind, generate, extractSubcircuit, buildSimControlDirectives };
  root.SpiceNetlistGen = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
