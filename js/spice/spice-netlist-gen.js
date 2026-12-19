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
    let needsOpampSubckt = false;

    for (const c of comps) {
      if (c.kind === "ground" || c.kind === "net_label") continue;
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
          if (m === "D_IDEAL" || m === "DZ_5V1") neededModels.add(m);
          break;
        }
        case "bjt_npn":
        case "bjt_pnp": {
          const m = c.model || (c.kind === "bjt_npn" ? "NPN_GEN" : "PNP_GEN");
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${m}`);
          if (m === "NPN_GEN" || m === "PNP_GEN") neededModels.add(m);
          break;
        }
        case "mos_n":
        case "mos_p": {
          const m = c.model || (c.kind === "mos_n" ? "NMOS_GEN" : "PMOS_GEN");
          // Bulk (pino 4) amarrado ao Source (pino 3)
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[2]} ${m} W=${c.W || "100u"} L=${c.L || "1u"}`);
          if (m === "NMOS_GEN" || m === "PMOS_GEN") neededModels.add(m);
          break;
        }
        case "sw_v":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${c.model || "SWMOD"}`);
          neededModels.add("SWMOD");
          break;
        case "e_src":
        case "g_src":
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${nodes[3]} ${c.gain || "10"}`);
          break;
        case "opamp_ideal": {
          const sub = c.subckt || "PD_OPAMP_IDEAL";
          bodyLines.push(`${c.id} ${nodes[0]} ${nodes[1]} ${nodes[2]} ${sub}`);
          if (sub === "PD_OPAMP_IDEAL") needsOpampSubckt = true;
          break;
        }
        case "transformer": {
          const l1 = `L${c.id}_1`, l2 = `L${c.id}_2`;
          bodyLines.push(`${l1} ${nodes[0]} ${nodes[1]} ${c.L1 || "10m"}`);
          bodyLines.push(`${l2} ${nodes[2]} ${nodes[3]} ${c.L2 || "10m"}`);
          bodyLines.push(`${c.id} ${l1} ${l2} ${c.k || "0.99"}`);
          break;
        }
        default:
          addErc("warning", "UNKNOWN_KIND", `Componente "${c.kind}" ignorado na extração.`, c.id);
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

    const lines = [`* ${title}`, ...modelLines, ...bodyLines, ...directives, ".end"];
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

  const api = { UnionFind, generate };
  root.SpiceNetlistGen = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
