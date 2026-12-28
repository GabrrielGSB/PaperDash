/* =========================================================================
   SPICE Studio — spice-model-formats.js
   Lê arquivos de componentes e diz o que há neles. Sem DOM.
     Modelos:  .lib .sub .mod .model .cir .sp .spi .inc .txt (SPICE) e .ibs (IBIS, convertido para SPICE)
     Desenhos: .asy (LTspice), .kicad_sym e .lib antigo (KiCad), .olb (OrCAD; o binário só entrega os nomes)
   read({ name, bytes }) → { format, text, parts, notes, error }
     parts: { name, kind: "model" | "symbol", subtype, code?, pins, design?, notes }
   O conteúdo manda mais que a extensão. Exposto em window.SpiceModelFormats (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const Explorer = () => root.SpiceModelsExplorer || (typeof require === "function" ? require("./spice-models-explorer.js") : null);
  const EXTENSIONS = [".lib", ".sub", ".mod", ".model", ".mdl", ".cir", ".ckt", ".sp", ".spi", ".spice", ".inc", ".lb", ".txt", ".ibs", ".asy", ".kicad_sym", ".olb", ".xml"];
  const GRID = 20;
  const baseName = (file) => String(file || "").replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "");
  const cleanName = (s) => String(s || "").trim().replace(/[^\w.+-]+/g, "_").replace(/^_+|_+$/g, "") || "MODELO";
  const r2 = (v) => Math.round(v * 100) / 100;

  /* ---------------- bytes → texto ---------------- */
  function decode(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b.subarray(2));
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b.subarray(2));
    const head = b.subarray(0, 400);
    let odd = 0;
    for (let i = 1; i < head.length; i += 2) if (head[i] === 0) odd++;
    if (head.length > 8 && odd > head.length * 0.35) return new TextDecoder("utf-16le").decode(b); // LTspice, sem marca no começo
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return new TextDecoder("windows-1252").decode(b); }
  }

  /* ---------------- subtipo de um modelo SPICE ---------------- */
  const MODEL_TYPES = {
    D: ["Diodo", "diode"], NPN: ["Transistor bipolar NPN", "npn"], PNP: ["Transistor bipolar PNP", "pnp"], LPNP: ["Transistor bipolar PNP lateral", "pnp"],
    NMOS: ["MOSFET canal N", "nmos"], PMOS: ["MOSFET canal P", "pmos"], NJF: ["JFET canal N", "nmos"], PJF: ["JFET canal P", "pmos"],
    NMF: ["MESFET canal N", "nmos"], PMF: ["MESFET canal P", "pmos"], NIGBT: ["IGBT canal N", "npn"],
    SW: ["Chave controlada por tensão", "box"], VSWITCH: ["Chave controlada por tensão", "box"], CSW: ["Chave controlada por corrente", "box"], ISWITCH: ["Chave controlada por corrente", "box"],
    R: ["Resistor", "box"], RES: ["Resistor", "box"], C: ["Capacitor", "box"], CAP: ["Capacitor", "box"], L: ["Indutor", "box"], IND: ["Indutor", "box"],
    CORE: ["Núcleo magnético", "box"], URC: ["Linha RC", "box"], LTRA: ["Linha de transmissão", "box"]
  };
  const NOT_NGSPICE = new Set(["NIGBT", "CORE", "UGATE", "UTGATE", "UEFF", "UGFF", "UIO", "UDLY", "DINPUT", "DOUTPUT"]);
  const PIN_ROLE = [["D", /^(d|drain|dreno)\d*$/i], ["G", /^(g|gate|porta)\d*$/i], ["S", /^(s|source|fonte)\d*$/i], ["C", /^(c|collector|coletor)\d*$/i], ["B", /^(b|base)\d*$/i], ["E", /^(e|emitter|emissor)\d*$/i], ["A", /^(a|anode|anodo)\d*$/i], ["K", /^(k|cathode|catodo)\d*$/i]];
  const roleOf = (name) => PIN_ROLE.find(([, re]) => re.test(name))?.[0] || null;

  const joined = (code) => String(code).replace(/\r\n?/g, "\n").replace(/\n\s*\+/g, " ").split("\n");

  // "* Node 1 -> Drain", "* 2 = Gate", "* pin 3: Source"
  function rolesFromComments(code, pins) {
    const roles = pins.map(roleOf);
    for (const line of joined(code)) {
      const m = /^\s*[*;]\s*(?:external\s+)?(?:node|pin|terminal)?\s*(\S+?)\s*(?:->|=>|=|:|-)\s*([a-z]+)\b/i.exec(line);
      const i = m ? pins.findIndex((p) => p.toLowerCase() === m[1].toLowerCase()) : -1, role = m && roleOf(m[2]);
      if (i >= 0 && role && !roles[i]) roles[i] = role;
    }
    return roles;
  }

  // Tipo de cada .model declarado: nome em minúsculas → { type, body }
  function modelTypes(code) {
    const out = new Map();
    for (const line of joined(code)) {
      const m = /^\s*\.model\s+(\S+)\s+(?:ako:\s*\S+\s+)?([a-z]\w*)\s*(.*)$/i.exec(line);
      if (m) out.set(m[1].toLowerCase(), { type: m[2].toUpperCase(), body: m[3] });
    }
    return out;
  }

  // Um .model solto
  function describeModel(name, type, body) {
    if (type === "VDMOS") { const p = /\bpchan\b/i.test(body); return { subtype: `MOSFET de potência canal ${p ? "P" : "N"}`, shape: p ? "pmos" : "nmos" }; }
    if (type === "D") {
      const n = Number(/\bn\s*=\s*([\d.]+)/i.exec(body)?.[1]);
      if (/\bled\b|led/i.test(name) || n >= 1.7) return { subtype: "LED", shape: "diode" };
      if (/zener|^(1n47|1n52|bz[xvt]|dz|mmsz)/i.test(name)) return { subtype: "Diodo Zener", shape: "zener" };
      if (/schottky|^(1n58|mbr|bat\d|ss\d\d)/i.test(name)) return { subtype: "Diodo Schottky", shape: "diode" };
    }
    const [subtype, shape] = MODEL_TYPES[type] || [`Modelo ${type}`, "box"];
    return { subtype, shape };
  }

  // Um subcircuito: os pinos e o nome valem mais que os comentários, e estes mais que o conteúdo
  function describeSubckt(name, pins, code) {
    const roles = rolesFromComments(code, pins), has = (...r) => r.every((x) => roles.includes(x)), lines = joined(code);
    const words = `${name} ${lines.filter((l) => /^\s*[*;]/.test(l)).slice(0, 60).join(" ")}`, says = (re) => re.test(words);
    const elements = lines.filter((l) => /^\s*[a-z]/i.test(l)).map((l) => l.trim()), count = (c) => elements.filter((e) => e[0].toUpperCase() === c).length;
    const types = modelTypes(code), pinText = pins.join(" ");
    const amp = /\b(in\+|inp|\+in|non_?inv\w*|vin\+|vp)\b|in\+|\+in/i.test(pinText) && /\b(in-|inn|inm|-in|inv\w*|vin-|vn)\b|in-|-in/i.test(pinText);

    if (count("R") && count("C") && !count("M") && !count("Q") && !count("D") && /therm|zth|foster|cauer/i.test(`${name} ${lines.join(" ")}`)) return { subtype: "Modelo térmico", shape: "box", roles };
    if (has("C", "G", "E") || says(/\bigbt\b/i)) return { subtype: "IGBT", shape: "npn", roles: roles.map((r) => (r === "G" ? "B" : r)) };
    if (has("D", "G", "S") || (pins.length >= 3 && pins.length <= 6 && says(/mosfet|power mos|hexfet|trench|optimos|coolmos|\bsic\b|\bgan\b/i)) || (count("M") && pins.length === 3 && !count("Q"))) {
      const m = elements.find((e) => /^m/i.test(e)), t = m && [...types].find(([n]) => m.toLowerCase().split(/\s+/).includes(n))?.[1];
      const p = t ? t.type === "PMOS" || (t.type === "VDMOS" && /\bpchan\b/i.test(t.body)) : says(/\bp[- ]?ch(annel)?\b|\bpmos\b/i);
      return { subtype: `MOSFET de potência canal ${p ? "P" : "N"}`, shape: p ? "pmos" : "nmos", roles };
    }
    if (says(/opto-?\s?(coupler|isolator|acoplador)|phototransistor/i)) return { subtype: "Optoacoplador", shape: "box", roles };
    if (says(/\bcomparator\b|comparador/i)) return { subtype: "Comparador", shape: amp ? "opamp" : "box", roles };
    if (says(/op-?\s?amps?\b|operational amplifier|amplificador operacional/i) || (amp && pins.length === 5)) return { subtype: "Amplificador operacional", shape: "opamp", roles };
    if (says(/\bregulator\b|\bldo\b|regulador|\bl?m?7[89]l?\d\d\b/i)) return { subtype: "Regulador de tensão", shape: "box", roles };
    if (says(/voltage reference|shunt reference|tl431/i)) return { subtype: "Referência de tensão", shape: "box", roles };
    if (says(/gate driver/i)) return { subtype: "Driver de gate", shape: "box", roles };
    if (says(/\b(ne|lm|tlc)?555\b/i)) return { subtype: "Temporizador 555", shape: "box", roles };
    if (says(/\btransformer\b|transformador/i)) return { subtype: "Transformador", shape: "box", roles };
    if (has("C", "B", "E") || (count("Q") && pins.length === 3)) {
      const pnp = [...types.values()].some((t) => /PNP/.test(t.type)) && ![...types.values()].some((t) => t.type === "NPN");
      return { subtype: `Transistor bipolar ${pnp ? "PNP" : "NPN"}`, shape: pnp ? "pnp" : "npn", roles };
    }
    if (pins.length === 2 && (count("D") || has("A", "K"))) {
      const kind = says(/zener/i) ? ["Diodo Zener", "zener"] : says(/\bled\b/i) ? ["LED", "diode"] : says(/schottky/i) ? ["Diodo Schottky", "diode"] : says(/\btvs\b/i) ? ["Diodo TVS", "zener"] : ["Diodo", "diode"];
      return { subtype: kind[0], shape: kind[1], roles };
    }
    if (says(/\b(nand|nor|xor|inverter|flip-?flop|logic gate|buffer)\b/i)) return { subtype: "Circuito lógico", shape: "box", roles };
    return { subtype: `Subcircuito de ${pins.length} pinos`, shape: "box", roles };
  }

  // O subtipo do código de um modelo, para o editor
  function describe(code) {
    const top = readSpice(String(code || ""), "x.sub").parts[0];
    return top ? { subtype: top.subtype, shape: top.shape, roles: top.roles, pins: top.pins } : { subtype: "", shape: "box", roles: [], pins: [] };
  }

  /* ---------------- SPICE ---------------- */
  function pinsOfHeader(line) {
    const out = [];
    for (const t of line.replace(/;.*$/, "").trim().split(/\s+/).slice(2)) {
      if (/^(params|optional|text):?$/i.test(t) || t.includes("=")) break;
      out.push(t);
    }
    return out;
  }

  function readSpice(text, fileName) {
    const lines = text.replace(/\r\n?/g, "\n").split("\n"), blocks = [], globals = [], loose = [];
    const notes = [];
    let comments = [], cur = null, depth = 0;
    const title = /\.(cir|ckt|sp|spi|spice)$/i.test(fileName) && lines[0]?.trim() && !/^\s*[*.;+]/.test(lines[0]) ? 1 : 0; // a primeira linha de um circuito é o título
    for (let i = title; i < lines.length; i++) {
      const line = lines[i];
      if (cur) {
        cur.lines.push(line);
        if (/^\s*\.subckt\b/i.test(line)) depth++;
        if (/^\s*\.ends\b/i.test(line) && --depth === 0) { blocks.push(cur); cur = null; }
        continue;
      }
      if (/^\s*\.subckt\b/i.test(line)) {
        cur = { kind: "subckt", name: line.trim().split(/\s+/)[1] || "", head: comments, lines: [line] };
        comments = [];
        depth = 1;
      } else if (/^\s*\.model\b/i.test(line)) {
        const block = { kind: "model", name: line.trim().split(/\s+/)[1] || "", head: comments, lines: [line] };
        comments = [];
        // Continuações, e comentários no meio delas
        while (/^\s*\+/.test(lines[i + 1] || "") || (/^\s*\*/.test(lines[i + 1] || "") && /^\s*\+/.test(lines[i + 2] || ""))) block.lines.push(lines[++i]);
        blocks.push(block);
      } else if (/^\s*\.(param|func)\b/i.test(line)) {
        globals.push(line);
        while (/^\s*\+/.test(lines[i + 1] || "")) globals.push(lines[++i]);
      } else if (/^\s*[*;]/.test(line)) comments.push(line);
      else if (line.trim()) { loose.push(line); comments = []; } else if (comments.length > 60) comments = [];
    }
    if (cur) {
      cur.lines.push(`.ends ${cur.name}`);
      blocks.push(cur);
      notes.push(`Faltava o .ends de ${cur.name}: foi acrescentado.`);
    }

    // Cada peça leva junto o que ela usa do mesmo arquivo
    const byName = new Map();
    for (const b of blocks) if (b.name && !byName.has(b.name.toLowerCase())) byName.set(b.name.toLowerCase(), b);
    const words = (b) => new Set(joined(b.lines.join("\n")).filter((l) => !/^\s*[*;]/.test(l)).join(" ").toLowerCase().split(/[\s(),={}]+/));
    const usedBy = new Map([...byName.values()].map((b) => [b, [...words(b)].map((w) => byName.get(w)).filter((x) => x && x !== b)]));
    const withDeps = (b, seen = new Set([b])) => { for (const d of usedBy.get(b) || []) if (!seen.has(d)) { seen.add(d); withDeps(d, seen); } return seen; };
    const needed = new Set([...usedBy.values()].flat());

    const parts = [...byName.values()].map((b) => {
      const own = [...b.head, ...b.lines].join("\n").trim(), deps = [...withDeps(b)].slice(1), params = globals.length ? `${globals.join("\n")}\n` : "";
      const code = `${params}${own}\n${deps.map((d) => `\n${d.lines.join("\n")}\n`).join("")}`;
      const part = { name: b.name, kind: "model", code, helper: needed.has(b), notes: [] };
      if (deps.length) part.notes.push(`Leva junto: ${deps.map((d) => d.name).join(", ")}.`);
      if (b.kind === "model") {
        const { type = "", body = "" } = modelTypes(b.lines.join("\n")).get(b.name.toLowerCase()) || {};
        Object.assign(part, describeModel(b.name, type, body), { pins: Explorer()?.analyzeModelCode(own, b.name).extractedPins || [] });
        part.roles = part.pins.map(roleOf);
        if (NOT_NGSPICE.has(type)) part.notes.push(`O ngspice não tem o tipo ${type}: este modelo é só do PSpice.`);
      } else {
        part.pins = pinsOfHeader(joined(b.lines.join("\n"))[0]);
        Object.assign(part, describeSubckt(b.name, part.pins, own));
        if ((part.shape === "nmos" || part.shape === "pmos") && !["D", "G", "S"].every((r) => part.roles.includes(r)) && part.pins.length >= 3) {
          part.notes.push("O arquivo não diz qual pino é qual: usei a ordem dreno, gate, fonte. Confira no manual.");
          part.roles = part.pins.map((_, i) => ["D", "G", "S"][i] || null);
        }
        if (part.shape === "npn" || part.shape === "pnp") if (!["C", "B", "E"].every((r) => part.roles.includes(r)) && part.pins.length >= 3) {
          part.notes.push("O arquivo não diz qual pino é qual: usei a ordem coletor, base, emissor. Confira no manual.");
          part.roles = part.pins.map((_, i) => ["C", "B", "E"][i] || null);
        }
      }
      return part;
    });
    // O principal na frente: os que ninguém usa, e os subcircuitos antes dos modelos soltos
    parts.sort((a, b) => a.helper - b.helper);

    if (!parts.length && loose.some((l) => /^\s*[a-z]\S*\s+\S+\s+\S+/i.test(l))) parts.push(...circuitAsPart(loose, globals, fileName));
    return { format: "Modelo SPICE", parts, notes };
  }

  // Um circuito inteiro, sem .subckt: os nós com nome (ou soltos) viram pinos
  function circuitAsPart(loose, globals, fileName) {
    const lines = joined(loose.join("\n")).filter((l) => !/^\s*\.(end|tran|ac|dc|op|print|plot|probe|save|noise|four|tf|control|endc|backanno)\b/i.test(l));
    const TERMINALS = { R: 2, C: 2, L: 2, V: 2, I: 2, D: 2, B: 2, Q: 3, J: 3, M: 4, E: 4, G: 4, S: 4, F: 2, H: 2, T: 4 }, degree = new Map();
    for (const l of lines) {
      const w = l.trim().split(/\s+/), n = /^x/i.test(w[0]) ? w.slice(1, -1).filter((x) => !x.includes("=")) : w.slice(1, 1 + (TERMINALS[w[0][0].toUpperCase()] || 0));
      for (const x of n) if (x !== "0" && x.toLowerCase() !== "gnd") degree.set(x, (degree.get(x) || 0) + 1);
    }
    const named = [...degree.keys()].filter((n) => !/^(\d+|n\d+)$/i.test(n)), open = [...degree].filter(([, d]) => d === 1).map(([n]) => n), pins = (named.length ? named : open).slice(0, 24);
    if (!pins.length) return [];
    const name = cleanName(baseName(fileName));
    return [{ name, kind: "model", subtype: "Circuito inteiro", shape: "box", roles: [], pins, helper: false, code: `* Feito a partir do circuito ${baseName(fileName)}\n.subckt ${name} ${pins.join(" ")}\n${[...globals, ...lines].join("\n")}\n.ends ${name}\n`, notes: [`Era um circuito, sem .SUBCKT: virou um componente com os pinos ${pins.join(", ")}. Confira a linha .subckt.`] }];
  }

  /* ---------------- IBIS → SPICE ---------------- */
  const IBIS_SCALE = { T: 1e12, G: 1e9, M: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 }; // aqui, M é mega e m é mili
  function ibisNumber(s) {
    const m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([TGMkmunpf])?/i.exec(String(s || ""));
    return m ? Number(m[1]) * (IBIS_SCALE[m[2]] ?? IBIS_SCALE[(m[2] || "").toLowerCase()] ?? 1) : NaN;
  }

  function readIbis(text, fileName) {
    const parts = [], notes = [];
    let component = "", key = "", model = null;
    for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
      const line = raw.replace(/\|.*$/, "").trimEnd(); // | começa um comentário
      if (!line.trim()) continue;
      const m = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(line);
      if (m) {
        key = m[1].trim().toLowerCase().replace(/[_\s]+/g, " ");
        const rest = m[2].trim().split(/\s+/);
        if (key === "component") component = m[2].trim();
        else if (key === "model") parts.push(model = { name: m[2].trim(), type: "", c: 0, vcc: NaN, tables: {}, rise: NaN, fall: NaN });
        else if (key === "voltage range" && model) model.vcc = ibisNumber(rest[0]);
        else if (/^(end|component|submodel|external model|define package model)$/.test(key)) model = null;
        continue;
      }
      if (!model) continue;
      const w = line.trim().split(/[\s=]+/);
      if (key === "model") {
        if (/^model_type$/i.test(w[0])) model.type = w[1];
        if (/^c_comp$/i.test(w[0])) model.c = ibisNumber(w[1]);
      } else if (["pulldown", "pullup", "gnd clamp", "power clamp"].includes(key)) {
        const v = ibisNumber(w[0]), i = ibisNumber(w[1]);
        if (Number.isFinite(v) && Number.isFinite(i)) (model.tables[key] ||= []).push([v, i]);
      } else if (key === "ramp") {
        const t = /dt_(r|f)/i.exec(w[0]) || /dv\/dt_(r|f)/i.exec(w[0]), d = t && /\/\s*([\d.]+\s*[a-z]?)/i.exec(line.replace(/dv\/dt_./i, ""));
        if (d) model[t[1].toLowerCase() === "r" ? "rise" : "fall"] = ibisNumber(d[1]);
      }
    }
    if (parts.length) notes.push("O IBIS descreve só o comportamento elétrico dos pinos: a lógica interna do chip não existe no arquivo.");
    const TYPE = { input: "Entrada", output: "Saída", "i/o": "Entrada e saída", "3-state": "Saída de três estados", open_drain: "Saída em dreno aberto", open_sink: "Saída em dreno aberto", "i/o_open_drain": "Entrada e saída em dreno aberto", "i/o_open_sink": "Entrada e saída em dreno aberto", terminator: "Terminação" };
    return { format: "IBIS", notes, parts: parts.map((m) => ibisPart(m, component || baseName(fileName), TYPE)) };
  }

  function ibisPart(m, component, TYPE) {
    const type = m.type.toLowerCase(), drives = !!(m.tables.pulldown || m.tables.pullup), name = cleanName(`${component.split(/\s+/)[0]}_${m.name}`), notes = [];
    const enable = drives && !/^output$/.test(type), pins = drives ? ["IN", ...(enable ? ["EN"] : []), "PAD", "VCC", "GND"] : ["PAD", "VCC", "GND"];
    const table = (key, x) => {
      const pts = [...new Map((m.tables[key] || []).map((p) => [p[0], p[1]]))].sort((a, b) => a[0] - b[0]);
      const step = Math.ceil(pts.length / 60) || 1, kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
      return kept.length > 1 ? `pwl(${x}, ${kept.map(([v, i]) => `${+v.toPrecision(6)}, ${+i.toPrecision(6)}`).join(", ")})` : null;
    };
    const low = "V(PAD,GND)", high = "V(VCC,PAD)", L = [`* ${component} · ${m.name} (${m.type || "sem tipo"}), convertido do IBIS: valores típicos`, `.subckt ${name} ${pins.join(" ")}`];
    const clamps = [["Bgc PAD GND", "gnd clamp", low], ["Bpc PAD VCC", "power clamp", high]];
    for (const [ref, key, x] of clamps) { const t = table(key, x); if (t) L.push(`${ref} I = ${t}`); }
    if (m.c > 0) L.push(`Cpad PAD GND ${m.c}`);
    L.push("Rpad PAD GND 1G");
    if (drives) {
      const tau = (t) => Math.max(1e-12, (Number.isFinite(t) && t > 0 ? t : 1e-9) / 1.386); // de 20% a 80% numa subida exponencial
      const vt = Number.isFinite(m.vcc) && m.vcc > 0 ? +(m.vcc / 2).toPrecision(4) : 1.5, on = enable ? `(V(EN,GND) > ${vt})` : "1";
      L.push(`Bu u0 0 V = (V(IN,GND) > ${vt}) ? ${on} : 0`, `Bd d0 0 V = (V(IN,GND) > ${vt}) ? 0 : ${on}`, `Ru u0 u ${+tau(m.rise).toPrecision(4)}`, "Cu u 0 1", `Rd d0 d ${+tau(m.fall).toPrecision(4)}`, "Cd d 0 1");
      const pd = table("pulldown", low), pu = table("pullup", high);
      if (pd) L.push(`Bpd PAD GND I = V(d)*${pd}`);
      if (pu) L.push(`Bpu PAD VCC I = V(u)*${pu}`);
      if (!pu) notes.push("Dreno aberto: precisa de um resistor para a alimentação.");
      if (enable) notes.push("EN em nível alto liga a saída.");
    }
    L.push(`.ends ${name}`, "");
    return { name, kind: "model", subtype: `Pino IBIS: ${TYPE[type] || m.type || "sem tipo"}`, shape: "box", roles: [], pins, code: L.join("\n"), notes, helper: false };
  }

  /* ---------------- desenhos ---------------- */
  // Leva os pinos para a grade de 20 e o meio do desenho para o centro. scale: unidades do arquivo → px
  function toDesign(shapes, pins, scale) {
    const xs = pins.map((p) => p.x), ys = pins.map((p) => p.y), off = (a) => (a.length ? Math.round(((Math.min(...a) + Math.max(...a)) / 2) * scale / GRID) * GRID : 0), ox = off(xs), oy = off(ys);
    const X = (v) => r2(v * scale - ox), Y = (v) => r2(v * scale - oy);
    const out = shapes.flatMap((s) => {
      if (s.k === "line") return [{ kind: "line", x1: X(s.x1), y1: Y(s.y1), x2: X(s.x2), y2: Y(s.y2), strokeWidth: 2 }];
      if (s.k === "poly") return [{ kind: "polyline", points: s.points.map(([x, y]) => [X(x), Y(y)]), strokeWidth: 2 }];
      if (s.k === "rect") return [{ kind: "rect", x: Math.min(X(s.x1), X(s.x2)), y: Math.min(Y(s.y1), Y(s.y2)), w: r2(Math.abs(s.x2 - s.x1) * scale), h: r2(Math.abs(s.y2 - s.y1) * scale), strokeWidth: 2 }];
      if (s.k === "ellipse") {
        const rx = r2(s.rx * scale), ry = r2(s.ry * scale), cx = X(s.cx), cy = Y(s.cy);
        return [Math.abs(rx - ry) < 0.1 ? { kind: "circle", cx, cy, r: rx, strokeWidth: 2 } : { kind: "path", d: `M${r2(cx - rx)} ${cy} A${rx} ${ry} 0 1 0 ${r2(cx + rx)} ${cy} A${rx} ${ry} 0 1 0 ${r2(cx - rx)} ${cy}`, strokeWidth: 2 }];
      }
      if (s.k === "arc") return [{ kind: "path", d: `M${X(s.x1)} ${Y(s.y1)} A${r2(s.rx * scale)} ${r2(s.ry * scale)} 0 ${s.large ? 1 : 0} ${s.sweep ? 1 : 0} ${X(s.x2)} ${Y(s.y2)}`, strokeWidth: 2 }];
      if (s.k === "text" && s.text) return [{ kind: "text", x: X(s.x), y: Y(s.y) + 3, text: s.text, size: 9, anchor: s.anchor || "middle" }];
      return [];
    });
    return { shapes: out, ports: pins.map((p, i) => ({ id: `p${i + 1}`, name: p.name || String(i + 1), role: p.role || "input", order: i, x: Math.round(X(p.x) / GRID) * GRID || 0, y: Math.round(Y(p.y) / GRID) * GRID || 0 })) };
  }

  // Arco que passa por três pontos (eixo y para baixo)
  function arcThrough([x1, y1], [xm, ym], [x2, y2]) {
    const a = 2 * (x1 * (ym - y2) + xm * (y2 - y1) + x2 * (y1 - ym));
    if (Math.abs(a) < 1e-9) return { k: "line", x1, y1, x2, y2 };
    const s1 = x1 * x1 + y1 * y1, sm = xm * xm + ym * ym, s2 = x2 * x2 + y2 * y2;
    const cx = (s1 * (ym - y2) + sm * (y2 - y1) + s2 * (y1 - ym)) / a, cy = (s1 * (x2 - xm) + sm * (x1 - x2) + s2 * (xm - x1)) / a, r = Math.hypot(x1 - cx, y1 - cy);
    const turn = (p, q) => { const d = (Math.atan2(q[1] - cy, q[0] - cx) - Math.atan2(p[1] - cy, p[0] - cx)) % (2 * Math.PI); return d < 0 ? d + 2 * Math.PI : d; };
    const all = turn([x1, y1], [x2, y2]), sweep = turn([x1, y1], [xm, ym]) < all; // y para baixo: ângulo crescente é o sentido horário
    return { k: "arc", x1, y1, x2, y2, rx: r, ry: r, sweep, large: sweep ? all > Math.PI : all < Math.PI };
  }

  /* LTspice .asy: 16 unidades por passo da grade */
  function readAsy(text, fileName) {
    const shapes = [], pins = [], attr = {};
    for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
      const w = raw.trim().split(/\s+/), n = w.slice(2).map(Number), k = w[0].toUpperCase();
      if (k === "LINE") shapes.push({ k: "line", x1: n[0], y1: n[1], x2: n[2], y2: n[3] });
      else if (k === "RECTANGLE") shapes.push({ k: "rect", x1: n[0], y1: n[1], x2: n[2], y2: n[3] });
      else if (k === "CIRCLE") shapes.push({ k: "ellipse", cx: (n[0] + n[2]) / 2, cy: (n[1] + n[3]) / 2, rx: Math.abs(n[2] - n[0]) / 2, ry: Math.abs(n[3] - n[1]) / 2 });
      else if (k === "ARC") {
        // A caixa da elipse e dois pontos que dão os ângulos; vai do primeiro ao segundo no sentido anti-horário
        const cx = (n[0] + n[2]) / 2, cy = (n[1] + n[3]) / 2, rx = Math.abs(n[2] - n[0]) / 2 || 1, ry = Math.abs(n[3] - n[1]) / 2 || 1;
        const a = Math.atan2(-(n[5] - cy) / ry, (n[4] - cx) / rx), b = Math.atan2(-(n[7] - cy) / ry, (n[6] - cx) / rx), span = ((b - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
        shapes.push({ k: "arc", x1: cx + rx * Math.cos(a), y1: cy - ry * Math.sin(a), x2: cx + rx * Math.cos(b), y2: cy - ry * Math.sin(b), rx, ry, sweep: false, large: span > Math.PI });
      } else if (k === "TEXT") shapes.push({ k: "text", x: Number(w[1]), y: Number(w[2]), anchor: /left/i.test(w[3]) ? "start" : /right/i.test(w[3]) ? "end" : "middle", text: w.slice(5).join(" ") });
      else if (k === "PIN") pins.push({ x: Number(w[1]), y: Number(w[2]), order: pins.length + 1 });
      else if (k === "PINATTR" && pins.length) {
        const p = pins[pins.length - 1], v = w.slice(2).join(" ");
        if (/^pinname$/i.test(w[1])) p.name = v;
        if (/^spiceorder$/i.test(w[1])) p.order = Number(v) || p.order;
      } else if (k === "SYMATTR") attr[w[1].toLowerCase()] = w.slice(2).join(" ");
    }
    pins.sort((a, b) => a.order - b.order);
    const isFile = (v) => /\.(lib|sub|mod|cir|inc|txt)$/i.test(v || ""), file = [attr.modelfile, attr.spicemodel].find(isFile);
    const name = cleanName((attr.spicemodel && !isFile(attr.spicemodel) && attr.spicemodel) || attr.value2 || attr.value || baseName(fileName)), part = { name, kind: "symbol", subtype: "Símbolo do LTspice", pins: pins.map((p, i) => p.name || String(i + 1)), notes: [], helper: false };
    part.design = toDesign(shapes, pins, GRID / 16);
    part.notes.push(file ? `O modelo está em outro arquivo: ${file}. Importe também esse arquivo.` : "Um .asy guarda só o desenho. Importe também o arquivo do modelo (.lib ou .sub).");
    if (attr.description) part.notes.push(attr.description);
    return { format: "Símbolo do LTspice (.asy)", parts: pins.length || shapes.length ? [part] : [], notes: [] };
  }

  /* KiCad .kicad_sym: listas entre parênteses, em mm, com y para cima */
  function parseList(text) {
    const stack = [[]], re = /"((?:[^"\\]|\\.)*)"|([()])|([^\s()"]+)/g;
    for (let m; (m = re.exec(text));) {
      if (m[2] === "(") stack.push([]);
      else if (m[2] === ")") { if (stack.length > 1) { const done = stack.pop(); stack[stack.length - 1].push(done); } }
      else stack[stack.length - 1].push(m[3] !== undefined ? m[3] : m[1].replace(/\\(.)/g, "$1"));
    }
    return stack[0];
  }
  const ROLE = (type) => (/output|open_|tri_state|power_out/.test(type) ? "output" : "input");

  function readKicad(text) {
    const lib = parseList(text).find((x) => x[0] === "kicad_symbol_lib") || [];
    const kids = (n, key) => n.filter((x) => Array.isArray(x) && x[0] === key), kid = (n, key) => kids(n, key)[0], nums = (n) => (n || []).slice(1).map(Number);
    const symbols = new Map(kids(lib, "symbol").map((s) => [s[1], s])), parts = [];
    for (const [name, s] of symbols) {
      const base = symbols.get(kid(s, "extends")?.[1]) || s, prop = (k) => [...kids(s, "property"), ...kids(base, "property")].find((p) => p[1] === k)?.[2] || "";
      const units = new Map(), shapes = [], pins = [];
      for (const u of kids(base, "symbol")) {
        const [, unit, style] = /_(\d+)_(\d+)$/.exec(u[1]) || [0, "1", "1"];
        if (Number(style) > 1) continue; // o desenho alternativo
        const has = kids(u, "pin").length;
        if (Number(unit) > 0 && has) units.set(unit, true);
        const dst = Number(unit) <= 1 ? shapes : [];
        for (const g of u.slice(2)) {
          if (!Array.isArray(g)) continue;
          if (g[0] === "rectangle") { const [x1, y1] = nums(kid(g, "start")), [x2, y2] = nums(kid(g, "end")); dst.push({ k: "rect", x1, y1: -y1, x2, y2: -y2 }); }
          if (g[0] === "polyline") dst.push({ k: "poly", points: kids(kid(g, "pts") || [], "xy").map((p) => [Number(p[1]), -Number(p[2])]) });
          if (g[0] === "circle") { const [cx, cy] = nums(kid(g, "center")), r = Number(kid(g, "radius")?.[1]); dst.push({ k: "ellipse", cx, cy: -cy, rx: r, ry: r }); }
          if (g[0] === "arc" && kid(g, "mid")) { const p = ["start", "mid", "end"].map((k) => { const [x, y] = nums(kid(g, k)); return [x, -y]; }); dst.push(arcThrough(...p)); }
          if (g[0] === "text") { const [x, y] = nums(kid(g, "at")); dst.push({ k: "text", x, y: -y, text: g[1] }); }
          if (g[0] === "pin") {
            const [x, y, turn = 0] = nums(kid(g, "at")), len = Number(kid(g, "length")?.[1]) || 0, a = (turn * Math.PI) / 180;
            const label = kid(g, "name")?.[1];
            pins.push({ x, y: -y, name: label && label !== "~" ? label : kid(g, "number")?.[1], number: kid(g, "number")?.[1] || "", role: ROLE(g[1]) });
            if (len) dst.push({ k: "line", x1: x, y1: -y, x2: x + len * Math.cos(a), y2: -(y + len * Math.sin(a)) });
          }
        }
      }
      if (!pins.length) continue;
      pins.sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true }));
      // "1=D 2=G 3=S": a ordem e os nomes que o modelo espera
      const map = prop("Sim.Pins").split(/\s+/).map((x) => x.split("=")).filter((x) => x.length === 2);
      const ordered = map.length ? map.map(([n, to]) => { const p = pins.find((q) => q.number === n); return p && { ...p, name: to }; }).filter(Boolean) : pins;
      const kind = prop("ki_description") || prop("Description"), part = { name: cleanName(prop("Sim.Name") || name), kind: "symbol", subtype: "Símbolo do KiCad", pins: ordered.map((p) => p.name), notes: [], helper: false };
      if (units.size > 1) { part.design = boxDesign(ordered.map((p) => p.name)); part.notes.push(`Tem ${units.size} partes no KiCad: juntei todos os pinos numa caixa.`); } else {
        // Pinos em meio passo de 2,54 mm: o desenho dobra, para eles caírem na grade
        const half = pins.some((p) => [p.x, p.y].some((v) => Math.abs(v / 2.54 - Math.round(v / 2.54)) > 0.01));
        part.design = toDesign(shapes, ordered, GRID / (half ? 1.27 : 2.54));
      }
      if (kind) part.notes.push(kind);
      const file = prop("Sim.Library");
      part.notes.push(file ? `O modelo está em outro arquivo: ${file.replace(/^.*[\\/]/, "")}. Importe também esse arquivo.` : "Guarda só o desenho. Importe também o arquivo do modelo (.lib ou .sub).");
      parts.push(part);
    }
    return { format: "Símbolos do KiCad (.kicad_sym)", parts, notes: [] };
  }

  /* KiCad antigo (.lib que começa com EESchema-LIBRARY): milésimos de polegada, y para cima */
  function readOldKicad(text) {
    const parts = [];
    let cur = null;
    for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
      const w = raw.trim().split(/\s+/), n = w.map(Number);
      if (w[0] === "DEF") cur = { name: w[1].replace(/^~/, ""), shapes: [], pins: [], units: Number(w[7]) || 1 };
      else if (!cur) continue;
      else if (w[0] === "S") cur.shapes.push({ k: "rect", x1: n[1], y1: -n[2], x2: n[3], y2: -n[4] });
      else if (w[0] === "C") cur.shapes.push({ k: "ellipse", cx: n[1], cy: -n[2], rx: n[3], ry: n[3] });
      else if (w[0] === "P") cur.shapes.push({ k: "poly", points: Array.from({ length: n[1] }, (_, i) => [n[5 + 2 * i], -n[6 + 2 * i]]) });
      else if (w[0] === "X" && Number(w[10] ?? 1) <= 1) {
        const [dx, dy] = { U: [0, 1], D: [0, -1], L: [-1, 0], R: [1, 0] }[w[6]] || [0, 0], x = n[3], y = n[4], len = n[5] || 0;
        cur.pins.push({ x, y: -y, name: w[1] !== "~" ? w[1] : w[2], number: w[2], role: /^[OCET]/.test(w[11] || "") ? "output" : "input" });
        if (len) cur.shapes.push({ k: "line", x1: x, y1: -y, x2: x + dx * len, y2: -(y + dy * len) });
      } else if (w[0] === "ENDDEF") {
        cur.pins.sort((a, b) => a.number.localeCompare(b.number, "en", { numeric: true }));
        if (cur.pins.length) parts.push({ name: cleanName(cur.name), kind: "symbol", subtype: "Símbolo do KiCad", pins: cur.pins.map((p) => p.name), helper: false, notes: ["Guarda só o desenho. Importe também o arquivo do modelo (.lib ou .sub)."], design: toDesign(cur.shapes, cur.pins, GRID / (cur.pins.some((p) => p.x % 100 || p.y % 100) ? 50 : 100)) });
        cur = null;
      }
    }
    return { format: "Símbolos do KiCad antigo (.lib)", parts, notes: [] };
  }

  /* OrCAD: o XML exportado pelo Capture traz o desenho; o .olb binário é um formato fechado */
  function readOrcadXml(text) {
    const parts = [], attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((m) => [m[1].toLowerCase(), m[2]]));
    for (const m of text.matchAll(/<(NormalView|LibPart|Symbol\w*)\b[\s\S]*?<\/\1>/g)) {
      const body = m[0], defs = (tag) => [...body.matchAll(new RegExp(`<${tag}\\b[^>]*>\\s*<Defn\\b([^>]*)`, "g"))].map((x) => attrs(x[1])), num = (o, ...k) => k.map((x) => Number(o[x]));
      const name = attrs(/<Defn\b([^>]*)/.exec(body)?.[1] || "").name, pins = ["SymbolPinScalar", "SymbolPinBus"].flatMap(defs).map((p, i) => ({ x: Number(p.hotptx), y: Number(p.hotpty), sx: Number(p.startx), sy: Number(p.starty), name: p.name, order: Number(p.position ?? i), role: p.type === "2" ? "output" : "input" }));
      if (!name || !pins.length || parts.some((p) => p.name === cleanName(name))) continue;
      pins.sort((a, b) => a.order - b.order);
      const shapes = [...defs("Line").map((l) => { const [x1, y1, x2, y2] = num(l, "x1", "y1", "x2", "y2"); return { k: "line", x1, y1, x2, y2 }; }), ...defs("Rect").map((l) => { const [x1, y1, x2, y2] = num(l, "x1", "y1", "x2", "y2"); return { k: "rect", x1, y1, x2, y2 }; }),
        ...defs("Ellipse").map((l) => { const [x1, y1, x2, y2] = num(l, "x1", "y1", "x2", "y2"); return { k: "ellipse", cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, rx: Math.abs(x2 - x1) / 2, ry: Math.abs(y2 - y1) / 2 }; }),
        ...pins.filter((p) => Number.isFinite(p.sx) && Number.isFinite(p.sy)).map((p) => ({ k: "line", x1: p.x, y1: p.y, x2: p.sx, y2: p.sy }))];
      parts.push({ name: cleanName(name), kind: "symbol", subtype: "Símbolo do OrCAD", pins: pins.map((p) => p.name), helper: false, notes: ["Guarda só o desenho. Importe também o arquivo do modelo (.lib)."], design: toDesign(shapes, pins, GRID / 10) });
    }
    return { format: "Biblioteca do OrCAD em XML", parts, notes: [] };
  }

  // Os arquivos dentro de um contêiner do Windows (Compound File), que é o que o .olb é por fora
  function compoundFile(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), size = 1 << v.getUint16(30, true), at = (s) => (s + 1) * size, fat = [], entries = [];
    const difat = Array.from({ length: 109 }, (_, i) => v.getUint32(76 + 4 * i, true)).filter((s) => s < 0xfffffffa);
    for (let s = v.getUint32(68, true), guard = 0; s < 0xfffffffa && guard++ < 1000; s = v.getUint32(at(s) + size - 4, true)) for (let i = 0; i < size / 4 - 1; i++) { const x = v.getUint32(at(s) + 4 * i, true); if (x < 0xfffffffa) difat.push(x); }
    for (const s of difat) for (let i = 0; i < size / 4; i++) fat.push(v.getUint32(at(s) + 4 * i, true));
    for (let s = v.getUint32(48, true), guard = 0; s < 0xfffffffa && guard++ < 1e5; s = fat[s]) for (let o = at(s); o < at(s) + size; o += 128) {
      const len = v.getUint16(o + 64, true), type = v.getUint8(o + 66);
      entries.push({ name: type ? new TextDecoder("utf-16le").decode(bytes.subarray(o, o + Math.max(0, len - 2))) : "", type, left: v.getUint32(o + 68, true), right: v.getUint32(o + 72, true), child: v.getUint32(o + 76, true) });
    }
    const list = (id, out = []) => { const e = entries[id]; if (e && !e.seen) { e.seen = true; list(e.left, out); out.push(e); list(e.right, out); } return out; };
    const tree = (e) => (e.child < entries.length ? list(e.child).map((c) => ({ name: c.name, folder: c.type === 1, items: c.type === 1 ? tree(c) : [] })) : []);
    return entries.length ? tree(entries[0]) : [];
  }

  function readOlb(bytes, fileName) {
    const top = compoundFile(bytes), folder = (n) => top.find((e) => e.folder && e.name.toLowerCase() === n)?.items.map((e) => e.name) || [];
    const names = [...new Set([...folder("packages"), ...folder("parts"), ...folder("symbols")].map((n) => n.replace(/\.(normal|convert)$/i, "")))].filter((n) => n && !/^(\$types\$|titleblock|border)/i.test(n));
    const text = [`Biblioteca do OrCAD Capture: ${fileName}`, "", ...top.flatMap((e) => (e.folder ? [`${e.name}/`, ...e.items.map((i) => `    ${i.name}`)] : [e.name]))].join("\n");
    return {
      format: "Biblioteca do OrCAD (.olb)", text,
      notes: ["O .olb é um formato fechado: dá para ler os nomes, mas não o desenho. No OrCAD Capture, exporte a biblioteca em XML e importe esse arquivo para trazer o desenho."],
      parts: names.map((n) => ({ name: cleanName(n), kind: "symbol", subtype: "Símbolo do OrCAD, só o nome", pins: [], design: null, notes: ["O desenho será uma caixa, com os pinos do modelo de mesmo nome, se ele já estiver aqui."], helper: false }))
    };
  }

  /* ---------------- desenho automático para um modelo ---------------- */
  // Uma caixa com os pinos: a primeira metade à esquerda e o resto à direita; as saídas vão para a direita
  function boxDesign(pins) {
    const isOut = (n) => /^(v?out\w*|o|q\w*|y\w*|pad)$/i.test(n), outs = pins.filter(isOut);
    const right = new Set(outs.length && outs.length <= pins.length / 2 ? outs : []);
    for (const p of [...pins].reverse()) { if (right.size >= Math.floor(pins.length / 2)) break; right.add(p); }
    const sides = [pins.filter((p) => !right.has(p)), pins.filter((p) => right.has(p))], rows = Math.max(sides[0].length, sides[1].length, 1), top = -Math.floor((rows - 1) / 2) * GRID;
    const wide = Math.max(...pins.map((p) => p.length), 1) > 4 ? 60 : 40, shapes = [{ kind: "rect", x: -wide, y: top - 16, w: 2 * wide, h: (rows - 1) * GRID + 32, rx: 4, strokeWidth: 2 }], ports = [];
    pins.forEach((name, i) => {
      const s = right.has(name) ? 1 : 0, y = top + sides[s].indexOf(name) * GRID, dir = s ? 1 : -1;
      shapes.push({ kind: "line", x1: dir * (wide + 20), y1: y, x2: dir * wide, y2: y, strokeWidth: 2 }, { kind: "text", x: dir * (wide - 5), y: y + 3, text: name, size: 9, anchor: s ? "end" : "start" });
      ports.push({ id: `p${i + 1}`, name, role: s ? "output" : "input", order: i, x: dir * (wide + 20), y });
    });
    return { shapes, ports, labelAnchor: { x: 0, y: top - 34, anchor: "middle" }, valueAnchor: { x: 0, y: top - 21, anchor: "middle" } };
  }

  const TEMPLATE = { nmos: ["NMOS_GEN", { D: 0, G: 1, S: 2 }], pmos: ["PMOS_GEN", { D: 0, G: 1, S: 2 }], npn: ["NPN_GEN", { C: 0, B: 1, E: 2 }], pnp: ["PNP_GEN", { C: 0, B: 1, E: 2 }], diode: ["D_IDEAL", { A: 0, K: 1 }], zener: ["DZ_5V1", { A: 0, K: 1 }] };
  let seed = null;

  // O desenho para um modelo lido: o símbolo de sempre nos tipos conhecidos, uma caixa nos outros
  function designFor(part) {
    const { shape, pins, roles = [] } = part, [base, slots] = TEMPLATE[shape] || [];
    seed ||= Explorer()?.createInitialSeed().items.filter((i) => i.type === "model_design" && !i.lib);
    const model = base && seed?.find((d) => d.name === base);
    if (model) {
      const spots = roles.length === pins.length && Object.keys(slots).every((r) => roles.includes(r)) ? roles : pins.map((_, i) => Object.keys(slots)[i]);
      const extra = [[-40, 40], [-40, -40], [60, -40], [60, 40]], taken = new Set(); // temperatura, substrato, segundo dreno...
      const ports = pins.map((name, i) => {
        const p = spots[i] && !taken.has(spots[i]) && model.ports[slots[spots[i]]];
        taken.add(spots[i]);
        const [x, y] = p ? [p.x, p.y] : extra.shift() || [];
        return { id: `p${i + 1}`, name, role: p ? p.role : "input", order: i, x, y };
      });
      if (ports.every((p) => Number.isFinite(p.x))) return { shapes: model.shapes, ports };
    }
    if (shape === "opamp") {
      const find = (re) => pins.findIndex((p) => re.test(p)), at = [[find(/^(in\+|inp|\+in|non_?inv\w*|vin\+|vp|1|\+)$/i), -40, -20], [find(/^(in-|inn|inm|-in|inv\w*|vin-|vn|2|-)$/i), -40, 20], [find(/^(v?out\w*|o|5|3)$/i), 40, 0], [find(/^(v\+|vcc\+?|vdd|\+vs|vs\+|vpos|99|3)$/i), 0, -40], [find(/^(v-|vee|vss|vcc-|-vs|vs-|gnd|vneg|50|4)$/i), 0, 40]];
      // A ordem de quase todos os modelos de amp-op: entrada +, entrada -, alimentação +, alimentação -, saída
      const byOrder = [[0, -40, -20], [1, -40, 20], [2, 0, -40], [3, 0, 40], [4, 40, 0]], ok = at.every(([i]) => i >= 0) && new Set(at.map(([i]) => i)).size === 5;
      if (pins.length === 5) {
        const ports = (ok ? at : byOrder).map(([i, x, y]) => ({ id: `p${i + 1}`, name: pins[i], role: x === 40 ? "output" : "input", order: i, x, y })).sort((a, b) => a.order - b.order);
        if (!ok && !part.notes?.some((n) => /ordem/.test(n))) part.notes?.push("Usei a ordem comum dos amp-ops: entrada +, entrada -, V+, V- e saída. Confira no manual.");
        return { ports, shapes: [{ kind: "polygon", points: [[-24, -32], [-24, 32], [28, 0]], strokeWidth: 2 }, { kind: "path", d: "M-40 -20 H-24 M-40 20 H-24 M28 0 H40 M0 -40 V-17 M0 40 V17 M-20 -20 H-12 M-16 -24 V-16 M-20 20 H-12", strokeWidth: 2 }] };
      }
    }
    return boxDesign(pins);
  }

  // Os pinos do desenho na ordem do modelo, quando os nomes são os mesmos
  function matchPorts(ports, pins) {
    const key = (s) => String(s).toLowerCase(), found = pins.map((p) => ports.find((q) => key(q.name) === key(p)));
    if (found.length !== ports.length || found.some((p) => !p) || new Set(found).size !== found.length) return ports;
    return found.map((p, i) => ({ ...p, order: i }));
  }

  /* ---------------- entrada ---------------- */
  function read({ name, bytes }) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), is = (...sig) => sig.every((x, i) => b[i] === x), fail = (error, text = "") => ({ format: "", text, parts: [], notes: [], error });
    if (!b.length) return fail("O arquivo está vazio.");
    if (is(0x50, 0x4b, 3, 4)) return fail("Este arquivo é um .zip. Extraia e escolha o arquivo de dentro dele.");
    if (is(0xd0, 0xcf, 0x11, 0xe0)) { try { return { error: "", ...readOlb(b, name) }; } catch (e) { return fail("Não consegui ler esta biblioteca do OrCAD."); } }
    const text = decode(b);
    if (/^<Binary File>/.test(text) || Explorer()?.detectEncrypted?.(text) || /\$CDNENC/.test(text)) return { ...fail("O modelo está criptografado: só abre no programa para o qual foi feito. Procure uma versão aberta no site do fabricante.", text.slice(0, 20000)), format: "Modelo criptografado" };
    let nul = 0;
    for (let i = 0; i < Math.min(text.length, 4000); i++) if (text.charCodeAt(i) < 9) nul++;
    if (nul > 20) return fail("O arquivo é binário e não reconheci o formato.");
    const reader = /^\s*\(\s*kicad_symbol_lib/.test(text) ? readKicad : /^\s*EESchema-LIBRARY/i.test(text) ? readOldKicad : /^\s*\[\s*IBIS\s+Ver/im.test(text) ? readIbis
      : /^\s*Version\s+\d/i.test(text) && /^\s*(SymbolType|PIN|LINE)\b/im.test(text) ? readAsy : /^\s*<\?xml|^\s*<Lib\b/i.test(text) ? readOrcadXml : readSpice;
    const out = { text, error: "", ...reader(text, name) };
    if (!out.parts.length) out.error = "Não encontrei nenhum modelo nem símbolo neste arquivo.";
    return out;
  }

  const api = { EXTENSIONS, read, describe, designFor, boxDesign, matchPorts, _arcThrough: arcThrough, _ibisNumber: ibisNumber, _compoundFile: compoundFile };
  root.SpiceModelFormats = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
