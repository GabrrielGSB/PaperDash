/* =========================================================================
   SPICE Studio — spice-models-explorer.js
   Gerenciador de arquivos flutuante para Modelos (.model/.subckt) e Designs
   (CAD vetorial com portas tipadas):
   - Duas pastas raiz padrão: "Códigos de Modelos" e "Designs"
   - Subpastas por categoria do menu circular
   - Vínculo global por nome normalizado (independente de pasta)
   - Detecção de conflitos (design duplicado) e divergência de pinos
   - Drag & drop com mover para dentro ou juntar (mesclar) pastas
   - Menu de contexto completo (botão direito) e busca global
   Exposto em window.SpiceModelsExplorer (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const STORAGE_KEY = "paperdash-spice-modelos";
  const IDB_TREE_ID = "__spice_models_tree_v1__";
  const GRID = 20;
  const CATEGORIES = [
    "Passivos",
    "Fontes",
    "Semicondutores",
    "Controle",
    "Analógico",
    "Digital",
    "Conexões",
    "Subcircuitos"
  ];
  const VALID_ROLES = new Set(["input", "output", "config"]);
  const ROLE_COLORS = {
    input: "#2563eb",
    output: "#16a34a",
    config: "#d97706"
  };

  const MODEL_TYPE_META = {
    D: { prefix: "D", pins: ["A", "K"] },
    NPN: { prefix: "Q", pins: ["C", "B", "E"] },
    PNP: { prefix: "Q", pins: ["C", "B", "E"] },
    NMOS: { prefix: "M", pins: ["D", "G", "S"] },
    PMOS: { prefix: "M", pins: ["D", "G", "S"] },
    VDMOS: { prefix: "M", pins: ["D", "G", "S"] },
    NMF: { prefix: "Z", pins: ["D", "G", "S"] },
    PMF: { prefix: "Z", pins: ["D", "G", "S"] },
    VSWITCH: { prefix: "S", pins: ["n+", "n-", "nc+", "nc-"] },
    NJF: { prefix: "J", pins: ["D", "G", "S"] },
    PJF: { prefix: "J", pins: ["D", "G", "S"] },
    SW: { prefix: "S", pins: ["n+", "n-", "nc+", "nc-"] },
    CSW: { prefix: "W", pins: ["n+", "n-"] },
    RES: { prefix: "R", pins: ["1", "2"] },
    R: { prefix: "R", pins: ["1", "2"] },
    CAP: { prefix: "C", pins: ["1", "2"] },
    C: { prefix: "C", pins: ["1", "2"] },
    IND: { prefix: "L", pins: ["1", "2"] },
    L: { prefix: "L", pins: ["1", "2"] }
  };

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const genId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  const slugify = (s) => String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  function normalizeNameKey(name) {
    return String(name || "").trim().toLowerCase();
  }

  function snapToGrid(v, grid = GRID) {
    const g = Math.max(1, Number(grid) || GRID);
    return (Math.round((Number(v) || 0) / g) * g) || 0;
  }

  function getSymbolsApi() {
    if (root.SpiceSymbols) return root.SpiceSymbols;
    if (typeof require === "function") {
      try { return require("../esquematico/spice-symbols.js"); } catch (_) { }
    }
    return null;
  }

  /* ---------------- Biblioteca digital (spice-digital-models.js) ---------------- */
  function getDigitalApi() {
    if (root.SpiceDigitalModels) return root.SpiceDigitalModels;
    if (typeof require === "function") {
      try { return require("./spice-digital-models.js"); } catch (_) { }
    }
    return null;
  }

  // Itens prontos da biblioteca, por id: o código e o design de cada modelo
  let digitalCache = null;
  function digitalItems() {
    if (digitalCache) return digitalCache;
    const api = getDigitalApi(), map = new Map();
    if (!api) return map;
    for (const m of api.MODELS) {
      const key = slugify(m.name), analysis = analyzeModelCode(m.code, m.name);
      map.set(`mdl_dig_${key}`, {
        type: "model_code", code: m.code, spiceKind: analysis.spiceKind, prefix: analysis.prefix,
        extractedPins: analysis.extractedPins, extractedParams: analysis.extractedParams, encrypted: false,
        builtinKind: null, userModified: false, defaultName: m.name, folder: `fld_code_digital_${m.group}`
      });
      map.set(`des_dig_${key}`, {
        type: "model_design", gridSize: GRID, shapes: m.shapes, ports: normalizeDesignPorts(m.ports), labelAnchor: m.labelAnchor,
        valueAnchor: { ...m.labelAnchor, y: m.labelAnchor.y + 13 }, svgBody: compileDesignSvg(m.shapes), group: m.group, symbolValue: m.value,
        builtinKind: null, userModified: false, defaultName: m.name, folder: `fld_des_digital_${m.group}`
      });
    }
    return (digitalCache = map);
  }

  // Um item da biblioteca que ninguém editou é guardado só como referência; o conteúdo vem do programa
  const packItem = (it) => (it.lib && !it.userModified ? { id: it.id, type: it.type, name: it.name, parentId: it.parentId, lib: it.lib } : it);
  function unpackItem(it) {
    if (!it.lib || it.shapes || it.code) return it;
    const { defaultName, folder, ...content } = digitalItems().get(it.id) || {};
    return { ...content, ...it };
  }

  // Põe a biblioteca nas pastas uma única vez: o que a pessoa apagar não volta, e um modelo dela com o mesmo nome fica no lugar do nosso
  function addDigitalLibrary(tree) {
    const api = getDigitalApi();
    if (!api || Number(tree.libs?.digital) >= api.VERSION) return false;
    const ids = new Set(tree.items.map(i => i.id));
    const folder = (id, name, parentId) => {
      if (!ids.has(id)) tree.items.push({ id, type: "folder", name, parentId, category: "Digital", system: false });
    };
    for (const [side, rootId] of [["code", "fld_root_codes"], ["des", "fld_root_designs"]]) {
      folder(`fld_${side}_digital`, "Digital", rootId);
      for (const g of api.GROUPS) folder(`fld_${side}_digital_${g.id}`, g.name, `fld_${side}_digital`);
    }
    const taken = new Set(tree.items.filter(i => i.type !== "folder").map(i => normalizeNameKey(i.name)));
    for (const [id, content] of digitalItems()) {
      if (!ids.has(id) && !taken.has(normalizeNameKey(content.defaultName))) {
        tree.items.push(unpackItem({ id, type: content.type, name: content.defaultName, parentId: content.folder, lib: "digital" }));
      }
    }
    tree.libs = { ...tree.libs, digital: api.VERSION };
    return true;
  }

  let memFallback = null;
  const changeListeners = new Set();

  function onChange(fn) {
    if (typeof fn !== "function") return () => { };
    changeListeners.add(fn);
    return () => changeListeners.delete(fn);
  }

  function emitChange(reason = "update") {
    for (const fn of changeListeners) {
      try { fn(reason); } catch (_) { }
    }
  }

  function readRawStorage() {
    try {
      if (typeof root.localStorage !== "undefined" && root.localStorage) {
        return root.localStorage.getItem(STORAGE_KEY);
      }
    } catch (_) { }
    return memFallback;
  }

  function writeRawStorage(str) {
    memFallback = str;
    try {
      if (typeof root.localStorage !== "undefined" && root.localStorage) {
        root.localStorage.setItem(STORAGE_KEY, str);
      }
    } catch (_) { }
  }

  function persistTreeToDB(tree) {
    try {
      if (typeof root.DB?.saveSpiceModel === "function") {
        root.DB.saveSpiceModel({
          model_id: IDB_TREE_ID,
          name: IDB_TREE_ID,
          content: JSON.stringify(tree),
          updated_at: tree.updated_at || new Date().toISOString()
        });
      }
    } catch (_) { }
  }

  async function hydrateFromDB() {
    if (typeof root.DB?.getSpiceModel !== "function") return loadTree();
    try {
      const rec = await root.DB.getSpiceModel(IDB_TREE_ID);
      if (rec && rec.content) {
        const dbTree = JSON.parse(rec.content);
        const rawLocal = readRawStorage();
        const localTree = rawLocal ? JSON.parse(rawLocal) : null;
        if (dbTree && Array.isArray(dbTree.items)) {
          if (!localTree || String(dbTree.updated_at || "") > String(localTree.updated_at || "")) {
            writeRawStorage(JSON.stringify(normalizeTree(dbTree)));
            syncSymbols();
            emitChange("hydrate");
          }
        }
      }
    } catch (_) { }
    return loadTree();
  }

  /* ---------------- Parser e validador de código SPICE ---------------- */
  function detectEncrypted(code) {
    const t = String(code || "");
    if (/\$ENCRYPTED|\*\*\s*ENCRYPTED|\*\s*LTspice\s+Encrypted|\.PROTECT|\bENCRYPTED\b/i.test(t.slice(0, 20000))) return true;
    if (/ENCRYPTED[\s\S]{0,200}?([A-Fa-f0-9]{64,}|[A-Za-z0-9+/=]{120,})/i.test(t)) return true;
    const long = t.split(/\r?\n/).filter(l => /^[A-Fa-f0-9]{64,}$/.test(l.trim()) || /^[A-Za-z0-9+/=]{100,}$/.test(l.trim())).length;
    return long >= 3 && !/^\s*\.(model|subckt)\b/im.test(t);
  }

  function analyzeModelCode(code, fileName = "") {
    const raw = String(code || "");
    const encrypted = detectEncrypted(raw);
    const joined = raw.replace(/\r\n?/g, "\n").replace(/\n\+/g, " ");
    const lines = joined.split("\n");

    let spiceKind = null;
    let declaredName = null;
    let modelType = null;
    let prefix = "X";
    let extractedPins = [];
    let extractedParams = [];
    let hasEnds = false;

    for (const origLine of lines) {
      const noSemi = origLine.split(";")[0];
      const line = noSemi.trim();
      if (!line || line.startsWith("*")) continue;

      if (!spiceKind) {
        const mModel = /^\.model\s+(\S+)\s+([A-Za-z0-9_]+)\s*(?:\(([^)]*)\)|(.*)$)?/i.exec(line);
        if (mModel) {
          spiceKind = "model";
          declaredName = mModel[1];
          modelType = String(mModel[2] || "").replace(/\(.*/, "").toUpperCase();
          const meta = MODEL_TYPE_META[modelType] || { prefix: "D", pins: ["1", "2"] };
          prefix = meta.prefix;
          extractedPins = meta.pins.slice();
          const paramStr = mModel[3] || mModel[4] || "";
          const paramRe = /([A-Za-z_][A-Za-z0-9_]*)\s*=/g;
          let pm;
          while ((pm = paramRe.exec(paramStr))) {
            if (!extractedParams.includes(pm[1])) extractedParams.push(pm[1]);
          }
          continue;
        }

        const mSub = /^\.subckt\s+(\S+)\s*(.*)$/i.exec(line);
        if (mSub) {
          spiceKind = "subckt";
          declaredName = mSub[1];
          prefix = "X";
          const rest = String(mSub[2] || "").trim().split(/\s+/).filter(Boolean);
          let inParams = false;
          for (const tok of rest) {
            if (/^params:?$/i.test(tok)) { inParams = true; continue; }
            if (tok.includes("=")) {
              inParams = true;
              const pName = tok.split("=")[0].trim();
              if (pName && !extractedParams.includes(pName)) extractedParams.push(pName);
              continue;
            }
            if (!inParams) extractedPins.push(tok);
          }
          continue;
        }
      }

      if (spiceKind === "subckt" && /^\.ends\b/i.test(line)) {
        hasEnds = true;
      }
    }

    const nameMismatch = !!(
      declaredName &&
      fileName &&
      normalizeNameKey(declaredName) !== normalizeNameKey(fileName)
    );

    const warnings = [];
    if (!spiceKind && !encrypted) {
      warnings.push("Nenhuma diretiva .model ou .subckt encontrada.");
    }
    if (spiceKind === "subckt" && !hasEnds) {
      warnings.push("Diretiva .ends ausente no final do subcircuito.");
    }
    if (nameMismatch) {
      warnings.push(`Nome interno "${declaredName}" difere do nome do arquivo "${fileName}".`);
    }
    if (encrypted) {
      warnings.push("Modelo criptografado: incompatível com ngspice local (requer motor original via Bridge).");
    }

    return {
      spiceKind: spiceKind || "model",
      declaredName,
      modelType,
      prefix,
      extractedPins,
      extractedParams,
      encrypted,
      hasEnds,
      nameMismatch,
      warnings
    };
  }

  /* ---------------- Compilação SVG e normalização de portas ---------------- */
  function normalizeDesignPorts(ports) {
    if (!Array.isArray(ports)) return [];
    return ports
      .map((p, idx) => {
        const id = String(p?.id || `p_${idx + 1}`);
        const name = String(p?.name || `P${idx + 1}`).trim() || `P${idx + 1}`;
        const role = VALID_ROLES.has(p?.role) ? p.role : "input";
        const order = Number.isFinite(Number(p?.order)) ? Number(p.order) : idx;
        const x = snapToGrid(p?.x ?? 0, GRID);
        const y = snapToGrid(p?.y ?? 0, GRID);
        const side = p?.side || inferPortSide(x, y);
        const out = { id, name, role, order, x, y, side };
        if (p?.defaultValue !== undefined && p?.defaultValue !== "") {
          out.defaultValue = String(p.defaultValue);
        }
        return out;
      })
      .sort((a, b) => a.order - b.order)
      .map((p, idx) => ({ ...p, order: idx }));
  }

  function inferPortSide(x, y) {
    if (Math.abs(x) >= Math.abs(y)) return x < 0 ? "left" : "right";
    return y < 0 ? "top" : "bottom";
  }

  function fmtNum(v) {
    const n = Number(v) || 0;
    return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
  }

  function compileSingleShapeFallback(s) {
    if (!s || typeof s !== "object") return "";
    const kind = s.cadKind || s.kind;
    const sw = fmtNum(s.strokeWidth ?? s.width ?? 2);
    const dash = s.dashed ? ' stroke-dasharray="5 3"' : "";
    const strokeAttrs = `fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash}`;

    if (kind === "line") {
      return `<line x1="${fmtNum(s.x1)}" y1="${fmtNum(s.y1)}" x2="${fmtNum(s.x2)}" y2="${fmtNum(s.y2)}" ${strokeAttrs}/>`;
    }
    if (kind === "polyline" || kind === "polygon") {
      const pts = Array.isArray(s.points) ? s.points : [];
      if (pts.length < 2) return "";
      const tag = (kind === "polygon" || s.closed) ? "polygon" : "polyline";
      const ptsStr = pts.map(p => `${fmtNum(p[0])},${fmtNum(p[1])}`).join(" ");
      return `<${tag} points="${ptsStr}" ${strokeAttrs}/>`;
    }
    if (kind === "rect") {
      const rx = s.rx ? ` rx="${fmtNum(s.rx)}"` : "";
      return `<rect x="${fmtNum(s.x)}" y="${fmtNum(s.y)}" width="${fmtNum(s.w)}" height="${fmtNum(s.h)}"${rx} ${strokeAttrs}/>`;
    }
    if (kind === "circle") {
      return `<circle cx="${fmtNum(s.cx)}" cy="${fmtNum(s.cy)}" r="${fmtNum(s.r)}" ${strokeAttrs}/>`;
    }
    if (kind === "arc") {
      if (s.cx !== undefined && Number(s.r) > 0 && s.sweep !== undefined && !s.collinear) {
        return `<path d="M ${fmtNum(s.x1)} ${fmtNum(s.y1)} A ${fmtNum(s.r)} ${fmtNum(s.r)} 0 ${s.largeArc ? 1 : 0} ${s.sweep ? 1 : 0} ${fmtNum(s.x2)} ${fmtNum(s.y2)}" ${strokeAttrs}/>`;
      }
      if (root.BoardEditor?.computeArcFrom3Points) {
        const g = root.BoardEditor.computeArcFrom3Points(
          { x: s.x1, y: s.y1 },
          { x: s.xm ?? (s.x1 + s.x2) / 2, y: s.ym ?? (s.y1 + s.y2) / 2 },
          { x: s.x2, y: s.y2 }
        );
        if (!g.collinear && g.r > 0 && g.r < 1e6) {
          return `<path d="M ${fmtNum(g.x1)} ${fmtNum(g.y1)} A ${fmtNum(g.r)} ${fmtNum(g.r)} 0 ${g.largeArc} ${g.sweep} ${fmtNum(g.x2)} ${fmtNum(g.y2)}" ${strokeAttrs}/>`;
        }
      }
      return `<line x1="${fmtNum(s.x1)}" y1="${fmtNum(s.y1)}" x2="${fmtNum(s.x2)}" y2="${fmtNum(s.y2)}" ${strokeAttrs}/>`;
    }
    if (kind === "text") {
      return `<text x="${fmtNum(s.x)}" y="${fmtNum(s.y)}" font-size="${fmtNum(s.size || 9)}" text-anchor="${esc(s.anchor || "middle")}" fill="currentColor" font-family="ui-monospace, monospace">${esc(s.text)}</text>`;
    }
    if (kind === "path" && s.d) {
      return `<path d="${esc(s.d)}" ${strokeAttrs}/>`;
    }
    return "";
  }

  function compileDesignSvg(shapes) {
    const list = Array.isArray(shapes) ? shapes : [];
    const be = root.BoardEditor;
    const out = [];
    for (const s of list) {
      if (!s) continue;
      const cadKind = s.cadKind || s.kind;
      if (cadKind === "dimension") continue; // cotas são auxiliares, não entram no símbolo final
      if (cadKind !== "path" && cadKind !== "text" && be && typeof be.buildCadShapeSvgMarkup === "function") {
        try {
          const fakeHost = {
            ...be,
            resolveStrokeHex: () => "currentColor",
            isDarkMode: () => false
          };
          const normItem = {
            ...s,
            cadKind,
            width: Number(s.strokeWidth ?? s.width ?? 2)
          };
          const markup = be.buildCadShapeSvgMarkup.call(fakeHost, normItem, {
            forBoard: false,
            overrideStrokeHex: "currentColor",
            strokeWidthOverride: normItem.width
          });
          if (markup) {
            out.push(markup.replace(/\s*vector-effect="non-scaling-stroke"/g, ""));
            continue;
          }
        } catch (_) { /* fallback puro */ }
      }
      const fb = compileSingleShapeFallback(s);
      if (fb) out.push(fb);
    }
    return out.join("\n");
  }

  /* ---------------- Resolvedor global de vínculo ---------------- */
  function checkPinMismatch(codeItem, designItem) {
    if (!codeItem || !designItem) return null;
    const codePins = Array.isArray(codeItem.extractedPins) ? codeItem.extractedPins : [];
    const ports = Array.isArray(designItem.ports) ? designItem.ports : [];
    if (codeItem.spiceKind === "subckt" && codePins.length > 0 && ports.length !== codePins.length) {
      return {
        expected: codePins.length,
        actual: ports.length,
        message: `O código .subckt declara ${codePins.length} pino(s), mas o design "${designItem.name}" possui ${ports.length} porta(s).`
      };
    }
    return null;
  }

  function resolveModelBindings(items) {
    const list = Array.isArray(items) ? items : [];
    const designsByKey = new Map();
    const codesByKey = new Map();

    for (const it of list) {
      if (!it || (it.type !== "model_code" && it.type !== "model_design")) continue;
      const key = normalizeNameKey(it.name);
      if (!key) continue;
      if (it.type === "model_design") {
        if (!designsByKey.has(key)) designsByKey.set(key, []);
        designsByKey.get(key).push(it);
      } else {
        if (!codesByKey.has(key)) codesByKey.set(key, []);
        codesByKey.get(key).push(it);
      }
    }

    const byCodeId = new Map();
    const byDesignId = new Map();
    const linkedPairs = [];
    const duplicates = [];

    for (const [key, designs] of designsByKey.entries()) {
      if (designs.length > 1) {
        duplicates.push({ key, name: designs[0].name, count: designs.length, ids: designs.map(d => d.id) });
      }
    }

    for (const it of list) {
      if (it.type === "model_code") {
        const key = normalizeNameKey(it.name);
        const designs = key ? (designsByKey.get(key) || []) : [];
        if (designs.length === 1) {
          const d = designs[0];
          const pinMismatch = checkPinMismatch(it, d);
          byCodeId.set(it.id, { status: "linked", design: d, pinMismatch, duplicates: [] });
          if ((codesByKey.get(key) || []).length === 1) {
            linkedPairs.push({ key, code: it, design: d, pinMismatch });
          }
        } else if (designs.length === 0) {
          byCodeId.set(it.id, { status: "missing_design", design: null, pinMismatch: null, duplicates: [] });
        } else {
          byCodeId.set(it.id, { status: "duplicate_design", design: null, pinMismatch: null, duplicates: designs });
        }
      } else if (it.type === "model_design") {
        const key = normalizeNameKey(it.name);
        const designs = key ? (designsByKey.get(key) || []) : [];
        const codes = key ? (codesByKey.get(key) || []) : [];
        if (designs.length > 1) {
          byDesignId.set(it.id, { status: "duplicate_design", model: null, pinMismatch: null, duplicates: designs });
        } else if (codes.length === 1) {
          const c = codes[0];
          const pinMismatch = checkPinMismatch(c, it);
          byDesignId.set(it.id, { status: "linked", model: c, pinMismatch, duplicates: [] });
        } else if (codes.length > 1) {
          byDesignId.set(it.id, { status: "duplicate_model", model: null, pinMismatch: null, duplicates: codes });
        } else {
          byDesignId.set(it.id, { status: "orphan_design", model: null, pinMismatch: null, duplicates: [] });
        }
      }
    }

    return { byCodeId, byDesignId, linkedPairs, duplicates, designsByKey, codesByKey };
  }

  /* ---------------- Seed inicial idempotente ---------------- */
  // own: itens restaurados de um backup antes de o SPICE abrir neste aparelho. Ficam no lugar dos nossos de mesmo id, ou de mesmo tipo e nome
  function createInitialSeed(own = []) {
    const now = new Date().toISOString();
    const items = [
      {
        id: "fld_root_codes",
        type: "folder",
        name: "Códigos de Modelos",
        parentId: null,
        role: "codes_root",
        system: true,
        category: null
      },
      {
        id: "fld_root_designs",
        type: "folder",
        name: "Designs",
        parentId: null,
        role: "designs_root",
        system: true,
        category: null
      }
    ];

    const codeCatFolder = {};
    const desCatFolder = {};
    for (const cat of CATEGORIES) {
      const sl = slugify(cat);
      const cid = `fld_code_${sl}`;
      const did = `fld_des_${sl}`;
      codeCatFolder[cat] = cid;
      desCatFolder[cat] = did;
      items.push({ id: cid, type: "folder", name: cat, parentId: "fld_root_codes", category: cat, system: false });
      items.push({ id: did, type: "folder", name: cat, parentId: "fld_root_designs", category: cat, system: false });
    }

    const seedPairs = [
      {
        idKey: "resistor",
        name: "RESISTOR",
        category: "Passivos",
        builtinKind: "resistor",
        code: "* Resistor ideal (parâmetro direto no componente)\n.model RESISTOR R()\n",
        shapes: [
          { kind: "polyline", points: [[0, -40], [0, -24], [-9, -19], [9, -11], [-9, -3], [9, 5], [-9, 13], [9, 21], [0, 24], [0, 40]], strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "1", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "2", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "capacitor",
        name: "CAPACITOR",
        category: "Passivos",
        builtinKind: "capacitor",
        code: "* Capacitor ideal (parâmetro direto no componente)\n.model CAPACITOR C()\n",
        shapes: [
          { kind: "line", x1: 0, y1: -40, x2: 0, y2: -6, strokeWidth: 2 },
          { kind: "line", x1: -16, y1: -6, x2: 16, y2: -6, strokeWidth: 2 },
          { kind: "line", x1: -16, y1: 6, x2: 16, y2: 6, strokeWidth: 2 },
          { kind: "line", x1: 0, y1: 6, x2: 0, y2: 40, strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "1", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "2", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "inductor",
        name: "INDUCTOR",
        category: "Passivos",
        builtinKind: "inductor",
        code: "* Indutor ideal (parâmetro direto no componente)\n.model INDUCTOR L()\n",
        shapes: [
          { kind: "path", d: "M0 -40 V-24 A6 6 0 0 1 0 -12 A6 6 0 0 1 0 0 A6 6 0 0 1 0 12 A6 6 0 0 1 0 24 V40", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "1", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "2", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "vsource",
        name: "VSOURCE",
        category: "Fontes",
        builtinKind: "vsource",
        code: "* Fonte de tensão independente\n",
        shapes: [
          { kind: "circle", cx: 0, cy: 0, r: 18, strokeWidth: 2 },
          { kind: "path", d: "M0 -40 V-18 M0 18 V40 M-5 -8 H5 M0 -13 V-3 M-5 9 H5", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "+", role: "output", order: 0, x: 0, y: -40 },
          { id: "p2", name: "-", role: "input", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "isource",
        name: "ISOURCE",
        category: "Fontes",
        builtinKind: "isource",
        code: "* Fonte de corrente independente\n",
        shapes: [
          { kind: "circle", cx: 0, cy: 0, r: 18, strokeWidth: 2 },
          { kind: "path", d: "M0 -40 V-18 M0 18 V40 M0 -10 V10 M-5 4 L0 10 L5 4", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "+", role: "output", order: 0, x: 0, y: -40 },
          { id: "p2", name: "-", role: "input", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "d_ideal",
        name: "D_IDEAL",
        category: "Semicondutores",
        builtinKind: "diode",
        code: ".model D_IDEAL D(IS=1e-14 N=1.0 RS=0.05 CJO=5p)\n",
        shapes: [
          { kind: "line", x1: 0, y1: -40, x2: 0, y2: -10, strokeWidth: 2 },
          { kind: "polyline", points: [[-12, -10], [12, -10], [0, 10], [-12, -10]], strokeWidth: 2 },
          { kind: "line", x1: -12, y1: 10, x2: 12, y2: 10, strokeWidth: 2 },
          { kind: "line", x1: 0, y1: 10, x2: 0, y2: 40, strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "A", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "K", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "d1n4148",
        name: "D1N4148",
        category: "Semicondutores",
        builtinKind: null,
        code: ".model D1N4148 D(Is=2.52n Rs=0.568 N=1.752 Cjo=4p M=0.4 tt=20n)\n",
        shapes: [
          { kind: "line", x1: 0, y1: -40, x2: 0, y2: -10, strokeWidth: 2 },
          { kind: "polyline", points: [[-12, -10], [12, -10], [0, 10], [-12, -10]], strokeWidth: 2 },
          { kind: "line", x1: -12, y1: 10, x2: 12, y2: 10, strokeWidth: 2 },
          { kind: "line", x1: 0, y1: 10, x2: 0, y2: 40, strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "A", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "K", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "dz_5v1",
        name: "DZ_5V1",
        category: "Semicondutores",
        builtinKind: "zener",
        code: ".model DZ_5V1 D(IS=1e-14 N=1.0 BV=5.1 IBV=1m)\n",
        shapes: [
          { kind: "path", d: "M0 -40 V-10 M-12 -10 H12 L0 10 Z M-16 6 L-12 10 H12 L16 14 M0 10 V40", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "A", role: "input", order: 0, x: 0, y: -40 },
          { id: "p2", name: "K", role: "output", order: 1, x: 0, y: 40 }
        ]
      },
      {
        idKey: "npn_gen",
        name: "NPN_GEN",
        category: "Semicondutores",
        builtinKind: "bjt_npn",
        code: ".model NPN_GEN NPN(BF=100 IS=1e-14)\n",
        shapes: [
          { kind: "path", d: "M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M10 23 L19 23 L14 15", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "C", role: "output", order: 0, x: 20, y: -40 },
          { id: "p2", name: "B", role: "input", order: 1, x: -40, y: 0 },
          { id: "p3", name: "E", role: "output", order: 2, x: 20, y: 40 }
        ]
      },
      {
        idKey: "pnp_gen",
        name: "PNP_GEN",
        category: "Semicondutores",
        builtinKind: "bjt_pnp",
        code: ".model PNP_GEN PNP(BF=100 IS=1e-14)\n",
        shapes: [
          { kind: "path", d: "M-40 0 H-10 M-10 -18 V18 M-10 -8 L20 -24 V-40 M-10 8 L20 24 V40 M-1 -14 L-9 -8 L0 -6", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "C", role: "output", order: 0, x: 20, y: 40 },
          { id: "p2", name: "B", role: "input", order: 1, x: -40, y: 0 },
          { id: "p3", name: "E", role: "input", order: 2, x: 20, y: -40 }
        ]
      },
      {
        idKey: "nmos_gen",
        name: "NMOS_GEN",
        category: "Semicondutores",
        builtinKind: "mos_n",
        code: ".model NMOS_GEN NMOS(VTO=1.5 KP=0.05)\n",
        shapes: [
          { kind: "path", d: "M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V13", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "D", role: "output", order: 0, x: 20, y: -40 },
          { id: "p2", name: "G", role: "input", order: 1, x: -40, y: 0 },
          { id: "p3", name: "S", role: "output", order: 2, x: 20, y: 40 }
        ]
      },
      {
        idKey: "pmos_gen",
        name: "PMOS_GEN",
        category: "Semicondutores",
        builtinKind: "mos_p",
        code: ".model PMOS_GEN PMOS(VTO=-1.5 KP=0.05)\n",
        shapes: [
          { kind: "path", d: "M-40 0 H-14 M-14 -16 V16 M-6 -18 V-8 M-6 -5 V5 M-6 8 V18 M-6 -13 H20 V-40 M-6 13 H20 V40 M-6 0 H20 V-13", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "D", role: "output", order: 0, x: 20, y: 40 },
          { id: "p2", name: "G", role: "input", order: 1, x: -40, y: 0 },
          { id: "p3", name: "S", role: "input", order: 2, x: 20, y: -40 }
        ]
      },
      {
        idKey: "swmod",
        name: "SWMOD",
        category: "Controle",
        builtinKind: "sw_v",
        code: ".model SWMOD SW(Vt=2.5 Vh=0.1 Ron=0.05 Roff=1e6)\n",
        shapes: [
          { kind: "rect", x: -24, y: -24, w: 52, h: 48, rx: 4, strokeWidth: 1.5, dashed: true },
          { kind: "path", d: "M20 -40 V-14 L8 12 M20 14 V40 M-40 -20 H-24 M-40 20 H-24", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "n+", role: "input", order: 0, x: 20, y: -40 },
          { id: "p2", name: "n-", role: "output", order: 1, x: 20, y: 40 },
          { id: "p3", name: "nc+", role: "config", order: 2, x: -40, y: -20 },
          { id: "p4", name: "nc-", role: "config", order: 3, x: -40, y: 20 }
        ]
      },
      {
        idKey: "pd_opamp_ideal",
        name: "PD_OPAMP_IDEAL",
        category: "Analógico",
        builtinKind: "opamp_ideal",
        code: ".subckt PD_OPAMP_IDEAL inp inm out\nE1 out 0 VALUE = { max(-15, min(15, 1e5 * (V(inp) - V(inm)))) }\nRout out 0 1e6\n.ends PD_OPAMP_IDEAL\n",
        shapes: [
          { kind: "polygon", points: [[-24, -32], [-24, 32], [28, 0]], strokeWidth: 2 },
          { kind: "path", d: "M-40 -20 H-24 M-40 20 H-24 M28 0 H40 M-18 -16 H-10 M-14 -20 V-12 M-18 16 H-10", strokeWidth: 2 }
        ],
        ports: [
          { id: "p1", name: "in+", role: "input", order: 0, x: -40, y: -20 },
          { id: "p2", name: "in-", role: "input", order: 1, x: -40, y: 20 },
          { id: "p3", name: "out", role: "output", order: 2, x: 40, y: 0 }
        ]
      }
    ];

    for (const sp of seedPairs) {
      const analysis = analyzeModelCode(sp.code, sp.name);
      const normPorts = normalizeDesignPorts(sp.ports);
      items.push({
        id: `mdl_${sp.idKey}`,
        type: "model_code",
        name: sp.name,
        parentId: codeCatFolder[sp.category] || "fld_root_codes",
        code: sp.code,
        spiceKind: analysis.spiceKind,
        prefix: analysis.prefix,
        extractedPins: analysis.extractedPins,
        extractedParams: analysis.extractedParams,
        encrypted: analysis.encrypted,
        builtinKind: sp.builtinKind || null,
        userModified: false,
        updated_at: now
      });
      items.push({
        id: `des_${sp.idKey}`,
        type: "model_design",
        name: sp.name,
        parentId: desCatFolder[sp.category] || "fld_root_designs",
        gridSize: GRID,
        shapes: sp.shapes,
        ports: normPorts,
        labelAnchor: { x: 24, y: -4, anchor: "start" },
        valueAnchor: { x: 24, y: 9, anchor: "start" },
        svgBody: compileDesignSvg(sp.shapes),
        builtinKind: sp.builtinKind || null,
        userModified: false,
        updated_at: now
      });
    }

    const seed = { schema_version: "1.0", updated_at: now, items };
    addDigitalLibrary(seed);
    if (own.length) {
      const nameOf = i => (i.type === "folder" ? null : `${i.type}:${normalizeNameKey(i.name)}`);
      const ids = new Set(own.map(i => i.id)), names = new Set(own.map(nameOf).filter(Boolean));
      seed.items = seed.items.filter(i => !ids.has(i.id) && !names.has(nameOf(i))).concat(own);
    }
    return seed;
  }

  // A fórmula do amp-op ideal até a 1.14: o ngspice não limita com LIMIT, e a saída ia a 100000 V. Os modelos já gravados e
  // os que vêm de um backup antigo são corrigidos ao ler
  const OLD_OPAMP = "LIMIT(1e5 * (V(inp) - V(inm)), -15, 15)", OPAMP = "max(-15, min(15, 1e5 * (V(inp) - V(inm))))";
  const fixOpamp = (it) => (typeof it?.code === "string" && it.code.includes(OLD_OPAMP) ? { ...it, code: it.code.split(OLD_OPAMP).join(OPAMP) } : it);

  function normalizeTree(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) {
      return createInitialSeed();
    }
    if (raw.partial) return createInitialSeed(raw.items.map(fixOpamp));
    return {
      schema_version: "1.0",
      updated_at: raw.updated_at || new Date().toISOString(),
      libs: raw.libs || {},
      items: raw.items.map(fixOpamp)
    };
  }

  function loadTree() {
    let parsed = null;
    try {
      const raw = readRawStorage();
      parsed = raw ? JSON.parse(raw) : null;
    } catch (_) {
      parsed = null;
    }
    const tree = normalizeTree(parsed);
    tree.items = tree.items.map(unpackItem);
    if (addDigitalLibrary(tree) || !parsed || parsed.partial) {
      saveTree(tree);
    }
    return tree;
  }

  function saveTree(tree) {
    const clean = {
      schema_version: "1.0",
      updated_at: new Date().toISOString(),
      libs: tree?.libs || {},
      items: Array.isArray(tree?.items) ? tree.items.map(packItem) : []
    };
    writeRawStorage(JSON.stringify(clean));
    persistTreeToDB(clean);
    return clean;
  }

  /* ---------------- Operações de árvore e CRUD ---------------- */
  function isDescendant(items, candidateParentId, folderId) {
    if (!candidateParentId || !folderId) return false;
    if (candidateParentId === folderId) return true;
    const parentById = new Map((items || []).filter(i => i.type === "folder").map(f => [f.id, f.parentId ?? null]));
    let cur = candidateParentId;
    const guard = new Set();
    while (cur !== null && cur !== undefined) {
      if (guard.has(cur)) return true;
      guard.add(cur);
      if (cur === folderId) return true;
      cur = parentById.get(cur) ?? null;
    }
    return false;
  }

  function findItem(id) {
    const tree = loadTree();
    return tree.items.find(i => i.id === id) || null;
  }

  function findCategoryOfFolder(items, folderId) {
    const byId = new Map(items.filter(i => i.type === "folder").map(f => [f.id, f]));
    let cur = byId.get(folderId);
    const guard = new Set();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      if (cur.category && CATEGORIES.includes(cur.category)) return cur.category;
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return "Subcircuitos";
  }

  function uniqueNameInFolder(items, parentId, baseName, filterType = null) {
    const base = String(baseName || "Novo").trim() || "Novo";
    const siblings = new Set(
      items
        .filter(i => (i.parentId ?? null) === (parentId ?? null) && (!filterType || i.type === filterType))
        .map(i => normalizeNameKey(i.name))
    );
    if (!siblings.has(normalizeNameKey(base))) return base;
    let idx = 2;
    while (siblings.has(normalizeNameKey(`${base}_${idx}`))) idx++;
    return `${base}_${idx}`;
  }

  function createFolder(parentId, name) {
    const tree = loadTree();
    const pid = parentId ?? null;
    if (pid !== null && !tree.items.some(i => i.type === "folder" && i.id === pid)) return null;
    const folder = {
      id: genId("fld"),
      type: "folder",
      name: uniqueNameInFolder(tree.items, pid, name || "Nova pasta", "folder"),
      parentId: pid,
      category: null,
      system: false
    };
    tree.items.push(folder);
    saveTree(tree);
    emitChange("folder_create");
    return folder;
  }

  function createModelCode(parentId, data = {}) {
    const tree = loadTree();
    const safeParent = (parentId && tree.items.some(i => i.type === "folder" && i.id === parentId))
      ? parentId
      : "fld_root_codes";
    const name = data.name
      ? String(data.name).trim()
      : uniqueNameInFolder(tree.items, safeParent, "NOVO_MODELO", "model_code");
    const defaultCode = `.subckt ${name} IN OUT\nR1 IN OUT 1k\n.ends ${name}\n`;
    const code = data.code !== undefined ? String(data.code) : defaultCode;
    const analysis = analyzeModelCode(code, name);
    const rec = {
      id: genId("mdl"),
      type: "model_code",
      name,
      parentId: safeParent,
      code,
      spiceKind: analysis.spiceKind,
      prefix: analysis.prefix,
      extractedPins: analysis.extractedPins,
      extractedParams: analysis.extractedParams,
      encrypted: analysis.encrypted,
      builtinKind: null,
      userModified: true,
      updated_at: new Date().toISOString()
    };
    tree.items.push(rec);
    saveTree(tree);
    syncSymbols();
    emitChange("code_create");
    return rec;
  }

  function createModelDesign(parentId, data = {}) {
    const tree = loadTree();
    const safeParent = (parentId && tree.items.some(i => i.type === "folder" && i.id === parentId))
      ? parentId
      : "fld_root_designs";
    const name = data.name
      ? String(data.name).trim()
      : uniqueNameInFolder(tree.items, safeParent, "NOVO_DESIGN", "model_design");
    const shapes = Array.isArray(data.shapes) && data.shapes.length
      ? clone(data.shapes)
      : [{ kind: "rect", x: -20, y: -20, w: 40, h: 40, rx: 4, strokeWidth: 2 }];
    const ports = normalizeDesignPorts(
      Array.isArray(data.ports) && data.ports.length
        ? data.ports
        : [
          { id: "p1", name: "IN", role: "input", order: 0, x: -40, y: 0 },
          { id: "p2", name: "OUT", role: "output", order: 1, x: 40, y: 0 }
        ]
    );
    const rec = {
      id: genId("des"),
      type: "model_design",
      name,
      parentId: safeParent,
      gridSize: GRID,
      shapes,
      ports,
      labelAnchor: data.labelAnchor ? clone(data.labelAnchor) : { x: 24, y: -4, anchor: "start" },
      valueAnchor: data.valueAnchor ? clone(data.valueAnchor) : { x: 24, y: 9, anchor: "start" },
      svgBody: data.svgBody !== undefined ? String(data.svgBody) : compileDesignSvg(shapes),
      builtinKind: null,
      userModified: true,
      updated_at: new Date().toISOString()
    };
    tree.items.push(rec);
    saveTree(tree);
    syncSymbols();
    emitChange("design_create");
    return rec;
  }

  function updateModelCode(id, patch = {}) {
    const tree = loadTree();
    const rec = tree.items.find(i => i.id === id && i.type === "model_code");
    if (!rec) return null;
    if (patch.name !== undefined && String(patch.name).trim()) {
      rec.name = String(patch.name).trim();
    }
    if (patch.code !== undefined) {
      rec.code = String(patch.code);
    }
    const analysis = analyzeModelCode(rec.code, rec.name);
    rec.spiceKind = analysis.spiceKind;
    rec.prefix = analysis.prefix;
    rec.extractedPins = analysis.extractedPins;
    rec.extractedParams = analysis.extractedParams;
    rec.encrypted = analysis.encrypted;
    rec.userModified = true;
    rec.updated_at = new Date().toISOString();
    saveTree(tree);
    syncSymbols();
    emitChange("code_update");
    return rec;
  }

  function updateModelDesign(id, patch = {}) {
    const tree = loadTree();
    const rec = tree.items.find(i => i.id === id && i.type === "model_design");
    if (!rec) return null;
    if (patch.name !== undefined && String(patch.name).trim()) {
      rec.name = String(patch.name).trim();
    }
    if (Array.isArray(patch.shapes)) {
      rec.shapes = clone(patch.shapes);
      rec.svgBody = patch.svgBody !== undefined ? String(patch.svgBody) : compileDesignSvg(rec.shapes);
    } else if (patch.svgBody !== undefined) {
      rec.svgBody = String(patch.svgBody);
    }
    if (Array.isArray(patch.ports)) {
      rec.ports = normalizeDesignPorts(patch.ports);
    }
    if (patch.labelAnchor) rec.labelAnchor = clone(patch.labelAnchor);
    if (patch.valueAnchor) rec.valueAnchor = clone(patch.valueAnchor);
    rec.gridSize = GRID;
    rec.userModified = true;
    rec.updated_at = new Date().toISOString();
    saveTree(tree);
    syncSymbols();
    emitChange("design_update");
    return rec;
  }

  function renameItem(id, newName) {
    const trimmed = String(newName || "").trim();
    if (!trimmed) return false;
    const tree = loadTree();
    const item = tree.items.find(i => i.id === id);
    if (!item || item.system) return false;
    item.name = trimmed;
    if (item.type === "model_code") {
      const analysis = analyzeModelCode(item.code, item.name);
      item.spiceKind = analysis.spiceKind;
      item.prefix = analysis.prefix;
      item.extractedPins = analysis.extractedPins;
      item.extractedParams = analysis.extractedParams;
      item.encrypted = analysis.encrypted;
      item.userModified = true;
    } else if (item.type === "model_design") {
      item.userModified = true;
    }
    item.updated_at = new Date().toISOString();
    saveTree(tree);
    syncSymbols();
    emitChange("rename");
    return true;
  }

  function duplicateItem(id) {
    const tree = loadTree();
    const orig = tree.items.find(i => i.id === id);
    if (!orig || orig.type === "folder") return null;
    const copy = clone(orig);
    copy.id = genId(orig.type === "model_code" ? "mdl" : "des");
    copy.name = uniqueNameInFolder(tree.items, orig.parentId, `${orig.name}_copia`, orig.type);
    copy.builtinKind = null;
    copy.userModified = true;
    copy.updated_at = new Date().toISOString();
    tree.items.push(copy);
    saveTree(tree);
    syncSymbols();
    emitChange("duplicate");
    return copy;
  }

  function moveItem(id, targetFolderId) {
    const tree = loadTree();
    const destId = targetFolderId ?? null;
    const item = tree.items.find(i => i.id === id);
    if (!item || item.system) return false;
    if (destId !== null && !tree.items.some(i => i.type === "folder" && i.id === destId)) return false;
    if (item.type === "folder") {
      if (destId === item.id || isDescendant(tree.items, destId, item.id)) return false;
    }
    if ((item.parentId ?? null) === destId) return false;
    item.parentId = destId;
    item.updated_at = new Date().toISOString();
    saveTree(tree);
    syncSymbols();
    emitChange("move");
    return true;
  }

  function mergeFolders(sourceFolderId, targetFolderId, opts = {}) {
    const removeSource = opts.removeSource !== false;
    const tree = loadTree();
    const src = tree.items.find(i => i.id === sourceFolderId && i.type === "folder");
    const dst = tree.items.find(i => i.id === targetFolderId && i.type === "folder");
    if (!src || !dst) return false;
    if (src.system) return false;
    if (src.id === dst.id || isDescendant(tree.items, dst.id, src.id)) return false;

    for (const child of tree.items) {
      if (child.parentId === src.id) {
        child.parentId = dst.id;
        child.updated_at = new Date().toISOString();
      }
    }
    if (removeSource) {
      tree.items = tree.items.filter(i => i.id !== src.id);
    }
    saveTree(tree);
    syncSymbols();
    emitChange("merge");
    return true;
  }

  function deleteItem(id) {
    const tree = loadTree();
    const target = tree.items.find(i => i.id === id);
    if (!target || target.system) return false;

    if (target.type === "folder") {
      const toRemove = new Set([id]);
      let added = true;
      while (added) {
        added = false;
        for (const it of tree.items) {
          if (!toRemove.has(it.id) && toRemove.has(it.parentId)) {
            if (it.system) return false; // protege raiz de sistema
            toRemove.add(it.id);
            added = true;
          }
        }
      }
      tree.items = tree.items.filter(i => !toRemove.has(i.id));
    } else {
      tree.items = tree.items.filter(i => i.id !== id);
    }

    saveTree(tree);
    syncSymbols();
    emitChange("delete");
    return true;
  }

  function findModelCodeByName(name) {
    const key = normalizeNameKey(name);
    if (!key) return null;
    const tree = loadTree();
    return tree.items.find(i => i.type === "model_code" && normalizeNameKey(i.name) === key) || null;
  }

  /* ---------------- Sincronização com SpiceSymbols ---------------- */
  function syncSymbols() {
    const S = getSymbolsApi();
    if (!S || typeof S.registerCustomSymbol !== "function") return 0;
    if (typeof S.clearExplorerSymbols === "function") {
      S.clearExplorerSymbols();
    }
    const tree = loadTree();
    const bindings = resolveModelBindings(tree.items);
    let count = 0;

    for (const pair of bindings.linkedPairs) {
      const { code, design } = pair;
      // Símbolos built-in não editados pelo usuário mantêm a definição nativa para não duplicar no menu circular
      if ((code.builtinKind || design.builtinKind) && !code.userModified && !design.userModified) {
        continue;
      }
      const category = findCategoryOfFolder(tree.items, design.parentId || code.parentId);
      const isBuiltinOverride = !!(design.builtinKind || code.builtinKind) && S.SYMBOLS[design.builtinKind || code.builtinKind];
      const kind = isBuiltinOverride ? (design.builtinKind || code.builtinKind) : undefined;
      S.registerCustomSymbol({
        kind,
        name: code.name,
        label: code.name,
        modelName: code.name,
        category,
        group: design.group || null,
        value: design.symbolValue || null,
        prefix: code.prefix || (code.spiceKind === "model" ? "D" : "X"),
        spiceKind: code.spiceKind || "subckt",
        subcktDef: code.spiceKind === "subckt" ? code.code : "",
        modelDef: code.code,
        ports: normalizeDesignPorts(design.ports),
        svgBody: design.svgBody || compileDesignSvg(design.shapes),
        labelOffset: design.labelAnchor || null,
        valueOffset: design.valueAnchor || null,
        fromModelsExplorer: !isBuiltinOverride
      });
      count += 1;
    }
    return count;
  }

  /* ---------------- Helpers de ícone e UI ---------------- */
  function buildBreadcrumbs(items, folderId) {
    const crumbs = [{ id: null, name: "Modelos" }];
    if (!folderId) return crumbs;
    const byId = new Map(items.filter(i => i.type === "folder").map(f => [f.id, f]));
    const chain = [];
    let cur = byId.get(folderId);
    const guard = new Set();
    while (cur && !guard.has(cur.id)) {
      guard.add(cur.id);
      chain.unshift({ id: cur.id, name: cur.name });
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
    return crumbs.concat(chain);
  }

  function folderSvg(role) {
    const c1 = role === "codes_root" ? "#4f46e5" : (role === "designs_root" ? "#0d9488" : "#65a30d");
    const c2 = role === "codes_root" ? "#6366f1" : (role === "designs_root" ? "#14b8a6" : "#84cc16");
    const c3 = role === "codes_root" ? "#a5b4fc" : (role === "designs_root" ? "#5eead4" : "#a3e635");
    return `
      <svg class="spice-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
        <path d="M4 10a5 5 0 015-5h14l6 6h26a5 5 0 015 5v26a6 6 0 01-6 6H10a6 6 0 01-6-6V10z" fill="${c1}"/>
        <path d="M4 17a5 5 0 015-5h46a5 5 0 015 5v25a6 6 0 01-6 6H10a6 6 0 01-6-6V17z" fill="${c2}"/>
        <rect x="4" y="17" width="56" height="4" rx="2" fill="${c3}" fill-opacity="0.5"/>
      </svg>`;
  }

  function designPreviewSvg(item) {
    const body = item.svgBody || compileDesignSvg(item.shapes);
    const ports = Array.isArray(item.ports) ? item.ports : [];
    const dots = ports.map(p => {
      const color = ROLE_COLORS[p.role] || "#64748b";
      return `<circle cx="${fmtNum(p.x)}" cy="${fmtNum(p.y)}" r="4.2" fill="${color}" stroke="#ffffff" stroke-width="1.2"/>`;
    }).join("");
    return `
      <svg class="spice-mdl-design-svg" viewBox="${getSymbolsApi()?.fitViewBox?.(ports, 56) || "-56 -56 112 112"}" aria-hidden="true">
        <g>${body}</g>
        <g>${dots}</g>
      </svg>`;
  }

  function bindingBadgeHtml(info) {
    if (!info) return "";
    if (info.status === "linked") {
      if (info.pinMismatch) {
        return `<span class="spice-mdl-badge is-warn" title="${esc(info.pinMismatch.message)}">⚠ pinos</span>`;
      }
      return `<span class="spice-mdl-badge is-ok" title="Vinculado por nome global">● ok</span>`;
    }
    if (info.status === "missing_design") {
      return `<span class="spice-mdl-badge is-warn" title="Nenhum design com este nome">○ sem design</span>`;
    }
    if (info.status === "orphan_design") {
      return `<span class="spice-mdl-badge is-muted" title="Nenhum código de modelo com este nome">○ sem código</span>`;
    }
    if (info.status === "duplicate_design") {
      return `<span class="spice-mdl-badge is-err" title="Mais de um design com o mesmo nome">! conflito</span>`;
    }
    if (info.status === "duplicate_model") {
      return `<span class="spice-mdl-badge is-err" title="Mais de um código de modelo com o mesmo nome">! duplicado</span>`;
    }
    return "";
  }

  function mount(container, callbacks = {}) {
    if (!container) return null;
    const onOpenCodeEditor = typeof callbacks.onOpenCodeEditor === "function" ? callbacks.onOpenCodeEditor : () => { };
    const onOpenDesignEditor = typeof callbacks.onOpenDesignEditor === "function" ? callbacks.onOpenDesignEditor : () => { };
    const onModelsChanged = typeof callbacks.onModelsChanged === "function" ? callbacks.onModelsChanged : () => { };

    let currentFolderId = null;
    let searchQuery = "";
    let selectedId = null;
    let renamingId = null;
    let draggingId = null;
    let folderOpenGuardUntil = 0;

    container.innerHTML = `
      <div class="spice-ex-shell spice-mdl-shell" tabindex="0">
        <div class="spice-ex-nav spice-mdl-nav">
          <button type="button" class="spice-ex-back-btn" data-role="back" title="Voltar" aria-label="Voltar">←</button>
          <div class="spice-ex-crumbs" data-role="crumbs"></div>
          <div class="spice-mdl-actions">
            <input type="search" class="spice-mdl-search" data-role="search" placeholder="Buscar..." aria-label="Buscar modelos e designs" />
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn is-small" data-role="import-model" title="Importar componente (.lib, .sub, .asy, .kicad_sym...)" aria-label="Importar componente"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.500V15M7.500 10.500L12 15l4.500-4.500M4.500 14v4a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/></svg></button>
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn is-small" data-role="from-schematic" title="Criar subcircuito do esquema aberto" aria-label="Criar subcircuito do esquema aberto"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="4" width="10" height="16" rx="1.500" fill="currentColor" fill-opacity="0.18"/><path d="M2.500 8.500H7M2.500 15.500H7M17 12h4.500"/><circle cx="12" cy="12" r="1.500" fill="currentColor" stroke="none"/></svg></button>
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn is-small" data-role="new-folder" title="Nova pasta" aria-label="Nova pasta"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="currentColor" fill-opacity="0.18"/><path d="M12 10.500v6M9 13.500h6"/></svg></button>
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn is-small" data-role="new-code" title="Novo arquivo de modelo" aria-label="Novo arquivo de modelo"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="12" height="16" rx="1.5" fill="currentColor" fill-opacity="0.18"/><path d="M2.500 8H6M2.500 12H6M2.500 16H6M18 8h3.500M18 12h3.500M18 16h3.500M12 9v6M9 12h6"/></svg></button>
            <button type="button" class="nav-icon-3d header-action-3d spice-top-btn is-small" data-role="new-design" title="Novo arquivo de design" aria-label="Novo arquivo de design"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.500l15.500 8.500L6 20.500z" fill="currentColor" fill-opacity="0.18"/><path d="M2.500 8.500H6M2.500 15.500H6M11.500 9.200v5.600M8.700 12h5.600"/></svg></button>
          </div>
        </div>
        <div class="spice-ex-grid spice-mdl-grid" data-role="grid"></div>
      </div>
    `;

    const shellEl = container.querySelector(".spice-mdl-shell");
    const backBtn = container.querySelector('[data-role="back"]');
    const crumbsEl = container.querySelector('[data-role="crumbs"]');
    const searchInp = container.querySelector('[data-role="search"]');
    const gridEl = container.querySelector('[data-role="grid"]');

    const ctxMenu = document.createElement("div");
    ctxMenu.className = "spice-ex-ctx hidden";
    document.body.appendChild(ctxMenu);

    function closeCtxMenu() {
      ctxMenu.classList.add("hidden");
      ctxMenu.innerHTML = "";
    }

    function openCtxMenu(clientX, clientY, items) {
      closeCtxMenu();
      ctxMenu.innerHTML = items.map((it, idx) => (
        it.sep
          ? `<div class="spice-ex-ctx-sep"></div>`
          : `<button type="button" class="spice-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-idx="${idx}" ${it.disabled ? "disabled" : ""}>${esc(it.label)}</button>`
      )).join("");
      ctxMenu.querySelectorAll(".spice-ex-ctx-btn").forEach(btn => {
        btn.onclick = (ev) => {
          ev.stopPropagation();
          const it = items[Number(btn.dataset.idx)];
          closeCtxMenu();
          if (it?.onClick && !it.disabled) it.onClick();
        };
      });
      ctxMenu.classList.remove("hidden");
      const mw = ctxMenu.offsetWidth || 190;
      const mh = ctxMenu.offsetHeight || 140;
      const winW = root.innerWidth || 1024;
      const winH = root.innerHeight || 768;
      ctxMenu.style.left = `${Math.max(8, Math.min(winW - mw - 8, Math.round(clientX)))}px`;
      ctxMenu.style.top = `${Math.max(8, Math.min(winH - mh - 8, Math.round(clientY)))}px`;
    }

    function onGlobalPointerDown(ev) {
      if (!ctxMenu.classList.contains("hidden") && !ctxMenu.contains(ev.target)) {
        closeCtxMenu();
      }
    }
    document.addEventListener("pointerdown", onGlobalPointerDown, true);

    const unsub = onChange(() => {
      render();
      onModelsChanged();
    });

    function openFolder(folderId) {
      closeCtxMenu();
      const tree = loadTree();
      if (folderId !== null && !tree.items.some(i => i.type === "folder" && i.id === folderId)) {
        folderId = null;
      }
      currentFolderId = folderId;
      searchQuery = "";
      if (searchInp) searchInp.value = "";
      selectedId = null;
      renamingId = null;
      folderOpenGuardUntil = Date.now() + 200;
      render();
    }

    function startRename(id) {
      const it = findItem(id);
      if (!it || it.system) return;
      selectedId = id;
      renamingId = id;
      render();
    }

    function handleCreateCode(parentId = currentFolderId) {
      const target = parentId || "fld_root_codes";
      const rec = createModelCode(target);
      selectedId = rec.id;
      render();
      onOpenCodeEditor(clone(rec));
    }

    function handleCreateDesign(parentId = currentFolderId) {
      const target = parentId || "fld_root_designs";
      const rec = createModelDesign(target);
      selectedId = rec.id;
      render();
      onOpenDesignEditor(clone(rec));
    }

    function handleCreateFolder(parentId = currentFolderId) {
      const created = createFolder(parentId, "Nova pasta");
      if (created) {
        selectedId = created.id;
        renamingId = created.id;
        render();
      }
    }

    function showItem(item) { // mostra onde ficou
      if (item) openFolder(item.parentId);
      selectedId = item?.id || null;
      render();
    }
    const handleFromSchematic = () => callbacks.onCreateFromSchematic?.(showItem);

    container.querySelector('[data-role="import-model"]').onclick = () => root.SpiceModelImport?.pick({ onImported: (items) => showItem(items[0]) });
    container.querySelector('[data-role="from-schematic"]').onclick = handleFromSchematic;
    container.querySelector('[data-role="new-folder"]').onclick = () => handleCreateFolder(currentFolderId);
    container.querySelector('[data-role="new-code"]').onclick = () => handleCreateCode(currentFolderId);
    container.querySelector('[data-role="new-design"]').onclick = () => handleCreateDesign(currentFolderId);
    searchInp.oninput = () => {
      searchQuery = String(searchInp.value || "").trim().toLowerCase();
      render();
    };
    searchInp.onkeydown = (ev) => ev.stopPropagation();

    function bindDropTarget(el, targetFolderId, allowMerge = false) {
      el.addEventListener("dragover", (ev) => {
        if (!draggingId) return;
        const tree = loadTree();
        const dragged = tree.items.find(i => i.id === draggingId);
        if (!dragged || dragged.system) return;
        if (dragged.type === "folder" && (dragged.id === targetFolderId || isDescendant(tree.items, targetFolderId, dragged.id))) {
          return;
        }
        ev.preventDefault();
        ev.dataTransfer.dropEffect = "move";
        el.classList.add("is-drop-target");
      });
      el.addEventListener("dragleave", (ev) => {
        if (el.contains(ev.relatedTarget)) return;
        el.classList.remove("is-drop-target");
      });
      el.addEventListener("drop", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        el.classList.remove("is-drop-target");
        const srcId = draggingId;
        draggingId = null;
        if (!srcId) return;
        const tree = loadTree();
        const dragged = tree.items.find(i => i.id === srcId);
        if (!dragged || dragged.system) return;

        if (allowMerge && dragged.type === "folder" && targetFolderId) {
          openCtxMenu(ev.clientX, ev.clientY, [
            {
              label: `Mover "${dragged.name}" para dentro`,
              onClick: () => { moveItem(srcId, targetFolderId); selectedId = null; render(); }
            },
            {
              label: `Juntar pastas (mesclar conteúdo)`,
              onClick: () => { mergeFolders(srcId, targetFolderId, { removeSource: true }); selectedId = null; render(); }
            }
          ]);
          return;
        }
        if (moveItem(srcId, targetFolderId)) {
          selectedId = null;
          render();
        }
      });
    }

    function render() {
      const tree = loadTree();
      const items = tree.items;
      const bindings = resolveModelBindings(items);

      if (currentFolderId !== null && !items.some(i => i.type === "folder" && i.id === currentFolderId)) {
        currentFolderId = null;
      }

      const crumbs = buildBreadcrumbs(items, currentFolderId);
      backBtn.disabled = crumbs.length <= 1;
      backBtn.onclick = () => {
        if (crumbs.length > 1) openFolder(crumbs[crumbs.length - 2].id);
      };

      crumbsEl.innerHTML = crumbs.map((c, idx) => `
        ${idx > 0 ? `<span class="spice-ex-crumb-sep">›</span>` : ""}
        <button type="button" class="spice-ex-crumb${idx === crumbs.length - 1 ? " is-current" : ""}" data-crumb-idx="${idx}">${esc(c.name)}</button>
      `).join("");
      crumbsEl.querySelectorAll(".spice-ex-crumb").forEach(btn => {
        const idx = Number(btn.dataset.crumbIdx);
        const targetId = crumbs[idx].id;
        btn.onclick = () => { if (idx !== crumbs.length - 1) openFolder(targetId); };
        if (idx !== crumbs.length - 1) bindDropTarget(btn, targetId, false);
      });

      let visible = [];
      if (searchQuery) {
        visible = items.filter(i => i.type !== "folder" && normalizeNameKey(i.name).includes(searchQuery));
      } else {
        visible = items.filter(i => (i.parentId ?? null) === currentFolderId);
      }

      const typeOrder = { folder: 0, model_code: 1, model_design: 2 };
      visible.sort((a, b) => {
        const d = (typeOrder[a.type] ?? 9) - (typeOrder[b.type] ?? 9);
        if (d !== 0) return d;
        return String(a.name || "").localeCompare(String(b.name || ""), "pt-BR", { sensitivity: "base" });
      });

      gridEl.innerHTML = "";
      if (!visible.length) {
        const empty = document.createElement("div");
        empty.className = "spice-ex-empty";
        empty.textContent = searchQuery
          ? `Nenhum modelo ou design encontrado para "${searchQuery}".`
          : "Pasta vazia. Clique com o botão direito para criar pasta, modelo ou design.";
        gridEl.appendChild(empty);
        root.PDFileFx?.enter("spice-models", `${currentFolderId || ""}|${searchQuery}`, gridEl);
        return;
      }

      for (const item of visible) {
        const isSel = selectedId === item.id;
        const isRen = renamingId === item.id;
        const tile = document.createElement("div");
        const extraClass = item.type === "model_design" ? " is-design" : (item.type === "model_code" ? " is-code" : " is-folder");
        tile.className = `spice-ex-tile spice-mdl-tile${extraClass}${isSel ? " is-selected" : ""}`;
        tile.draggable = !isRen && !item.system;
        tile.dataset.id = item.id;
        tile.dataset.type = item.type;

        let iconHtml = "";
        let badgeHtml = "";
        if (item.type === "folder") {
          const childCount = items.filter(x => x.parentId === item.id).length;
          iconHtml = `<div class="spice-ex-icon">${folderSvg(item.role)}</div>`;
          badgeHtml = `<span class="spice-mdl-count">${childCount}</span>`;
        } else if (item.type === "model_code") {
          const info = bindings.byCodeId.get(item.id);
          iconHtml = `<div class="spice-ex-icon">${FileIcons.svg("chip", "spice-ex-icon-svg")}</div>`;
          badgeHtml = bindingBadgeHtml(info);
        } else {
          const info = bindings.byDesignId.get(item.id);
          iconHtml = `<div class="spice-mdl-design-preview">${designPreviewSvg(item)}</div>`;
          badgeHtml = bindingBadgeHtml(info);
        }

        tile.title = item.type === "folder"
          ? item.name
          : `${item.name} (duplo clique para editar)`;

        tile.innerHTML = `
          ${iconHtml}
          ${isRen
            ? `<input type="text" class="spice-ex-rename-inp" value="${esc(item.name)}" aria-label="Renomear ${esc(item.name)}" />`
            : `<div class="spice-ex-label">${esc(item.name)}</div>`}
          ${badgeHtml}
        `;

        if (isRen) {
          const inp = tile.querySelector(".spice-ex-rename-inp");
          let finished = false;
          const finish = (commit) => {
            if (finished) return;
            finished = true;
            renamingId = null;
            if (commit) renameItem(item.id, inp.value);
            render();
          };
          inp.addEventListener("pointerdown", (ev) => ev.stopPropagation());
          inp.addEventListener("click", (ev) => ev.stopPropagation());
          inp.addEventListener("dblclick", (ev) => ev.stopPropagation());
          inp.addEventListener("keydown", (ev) => {
            ev.stopPropagation();
            if (ev.key === "Enter") { ev.preventDefault(); finish(true); }
            else if (ev.key === "Escape") { ev.preventDefault(); finish(false); }
          });
          inp.addEventListener("blur", () => finish(true));
          setTimeout(() => { inp.focus(); inp.select(); }, 0);
        } else {
          tile.addEventListener("click", (ev) => {
            ev.stopPropagation();
            closeCtxMenu();
            if (Date.now() < folderOpenGuardUntil) return;
            selectedId = item.id;
            // Marca sem redesenhar, para o duplo clique chegar ao mesmo elemento
            tile.parentElement.querySelectorAll(".spice-ex-tile").forEach(t => t.classList.toggle("is-selected", t === tile));
          });

          tile.addEventListener("dblclick", (ev) => {
            ev.stopPropagation();
            closeCtxMenu();
            if (Date.now() < folderOpenGuardUntil) return;
            if (item.type === "folder") openFolder(item.id);
            else if (item.type === "model_code") onOpenCodeEditor(clone(item));
            else onOpenDesignEditor(clone(item));
          });

          tile.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            selectedId = item.id;
            render();

            if (item.type === "folder") {
              openCtxMenu(ev.clientX, ev.clientY, [
                { label: "Abrir pasta", onClick: () => openFolder(item.id) },
                { label: "Renomear", disabled: !!item.system, onClick: () => startRename(item.id) },
                { sep: true },
                {
                  label: "Excluir",
                  danger: true,
                  disabled: !!item.system,
                  onClick: () => removeWithFx(item.id)
                }
              ]);
              return;
            }

            const pairInfo = item.type === "model_code"
              ? bindings.byCodeId.get(item.id)
              : bindings.byDesignId.get(item.id);
            const pairTarget = item.type === "model_code" ? pairInfo?.design : pairInfo?.model;

            openCtxMenu(ev.clientX, ev.clientY, [
              {
                label: "Abrir editor",
                onClick: () => {
                  if (item.type === "model_code") onOpenCodeEditor(clone(item));
                  else onOpenDesignEditor(clone(item));
                }
              },
              {
                label: "Ir para par vinculado",
                disabled: !pairTarget,
                onClick: () => {
                  if (pairTarget) {
                    openFolder(pairTarget.parentId);
                    selectedId = pairTarget.id;
                    render();
                  }
                }
              },
              { label: "Renomear", onClick: () => startRename(item.id) },
              {
                label: "Duplicar",
                onClick: () => {
                  const cp = duplicateItem(item.id);
                  if (cp) { selectedId = cp.id; render(); }
                }
              },
              { sep: true },
              {
                label: "Excluir",
                danger: true,
                onClick: () => removeWithFx(item.id)
              }
            ]);
          });

          if (!item.system) {
            tile.addEventListener("dragstart", (ev) => {
              draggingId = item.id;
              tile.classList.add("is-dragging");
              ev.dataTransfer.effectAllowed = "move";
              try { ev.dataTransfer.setData("text/plain", item.id); } catch (_) { }
            });
            tile.addEventListener("dragend", () => {
              draggingId = null;
              tile.classList.remove("is-dragging");
              container.querySelectorAll(".is-drop-target").forEach(el => el.classList.remove("is-drop-target"));
            });
          }

          if (item.type === "folder") {
            bindDropTarget(tile, item.id, true);
          }
        }

        gridEl.appendChild(tile);
      }
      root.PDFileFx?.enter("spice-models", `${currentFolderId || ""}|${searchQuery}`, gridEl);
    }

    // O item encolhe e só então é excluído; os do sistema ficam
    function removeWithFx(id) {
      if (!findItem(id) || findItem(id).system) return;
      const done = () => {
        if (deleteItem(id) && selectedId === id) selectedId = null;
        render();
      };
      if (root.PDFileFx) root.PDFileFx.leave(gridEl, id, done);
      else done();
    }

    gridEl.addEventListener("click", () => {
      closeCtxMenu();
      if (selectedId) { selectedId = null; render(); }
    });

    gridEl.addEventListener("contextmenu", (ev) => {
      if (ev.target.closest?.(".spice-ex-tile")) return;
      ev.preventDefault();
      ev.stopPropagation();
      openCtxMenu(ev.clientX, ev.clientY, [
        { label: "Novo arquivo de modelo", onClick: () => handleCreateCode(currentFolderId) },
        { label: "Novo arquivo de design", onClick: () => handleCreateDesign(currentFolderId) },
        { label: "Criar subcircuito do esquema", onClick: handleFromSchematic },
        { label: "Nova pasta", onClick: () => handleCreateFolder(currentFolderId) }
      ]);
    });

    shellEl.addEventListener("keydown", (ev) => {
      if (renamingId) return;
      if (ev.key === "F2" && selectedId) {
        ev.preventDefault();
        startRename(selectedId);
      } else if (ev.key === "Delete" && selectedId) {
        ev.preventDefault();
        removeWithFx(selectedId);
      } else if (ev.key === "Escape") {
        closeCtxMenu();
      } else if (ev.key === "Backspace" && currentFolderId !== null) {
        ev.preventDefault();
        const tree = loadTree();
        const crumbs = buildBreadcrumbs(tree.items, currentFolderId);
        if (crumbs.length > 1) openFolder(crumbs[crumbs.length - 2].id);
      }
    });

    render();

    return {
      render,
      openFolder,
      selectItem: (id) => { selectedId = id; render(); },
      getCurrentFolderId: () => currentFolderId,
      destroy: () => {
        unsub();
        closeCtxMenu();
        ctxMenu.remove();
        document.removeEventListener("pointerdown", onGlobalPointerDown, true);
        container.innerHTML = "";
      }
    };
  }

  const api = {
    STORAGE_KEY,
    IDB_TREE_ID,
    GRID,
    CATEGORIES,
    ROLE_COLORS,
    normalizeNameKey,
    snapToGrid,
    analyzeModelCode,
    detectEncrypted,
    normalizeDesignPorts,
    compileDesignSvg,
    resolveModelBindings,
    createInitialSeed,
    loadTree,
    saveTree,
    hydrateFromDB,
    isDescendant,
    findItem,
    findModelCodeByName,
    createFolder,
    createModelCode,
    createModelDesign,
    updateModelCode,
    updateModelDesign,
    renameItem,
    duplicateItem,
    moveItem,
    mergeFolders,
    deleteItem,
    syncSymbols,
    reload() { syncSymbols(); emitChange("restore"); }, // a árvore foi trocada por fora (backup)
    onChange,
    mount
  };

  root.SpiceModelsExplorer = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
