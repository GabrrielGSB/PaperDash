/* =========================================================================
   SPICE Studio — spice-models.js
   Biblioteca de modelos do usuário (.lib .sub .mod .cir .txt .inc .lb):
   upload → IndexedDB (store "spice_models"), listagem de .model/.subckt,
   detecção de modelos cifrados e toggle de compatibilidade (ngbehavior).
   Exposto em window.SpiceModels.
========================================================================= */
(function (root) {
  "use strict";

  const PREFS_KEY = "paperdash_spice_prefs_v1";
  const ALLOWED_EXT = [".lib", ".sub", ".mod", ".cir", ".txt", ".inc", ".lb", ".sp", ".spi"];
  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const NAME_RE = /^[A-Za-z0-9._-]+$/;
  const COMPAT_MODES = ["all", "ltpsa", "ps", "hs", "spice3"];
  const ENCRYPTED_MSG = "Modelo cifrado: incompatível com ngspice; requer motor original (LTspice/PSpice) via Bridge Local.";

  const memory = new Map(); // fallback se o DB do app não estiver disponível

  /* ---------------- parser ---------------- */
  function parseModels(text) {
    const models = [];
    const subckts = [];
    const seenM = new Set(), seenS = new Set();
    // junta linhas de continuação ("+")
    const lines = String(text || "").replace(/\r\n?/g, "\n").replace(/\n\+/g, " ").split("\n");
    for (const line of lines) {
      let m = /^\s*\.model\s+(\S+)\s+(\S+)/i.exec(line);
      if (m && !seenM.has(m[1].toLowerCase())) {
        seenM.add(m[1].toLowerCase());
        models.push({ name: m[1], type: m[2].replace(/\(.*/, "").toUpperCase() });
        continue;
      }
      m = /^\s*\.subckt\s+(\S+)\s*(.*)$/i.exec(line);
      if (m && !seenS.has(m[1].toLowerCase())) {
        seenS.add(m[1].toLowerCase());
        const pins = m[2].split(/\s+/).filter(t => t && !t.includes("=") && !/^params:?$/i.test(t));
        subckts.push({ name: m[1], pins });
      }
    }
    return { models, subckts };
  }

  /* ---------------- detector de modelo cifrado ---------------- */
  function detectEncrypted(text) {
    const t = String(text || "");
    if (/\$ENCRYPTED|\*\*\s*ENCRYPTED|\*\s*LTspice\s+Encrypted|\.PROTECT|\bENCRYPTED\b/i.test(t.slice(0, 20000))) return true;
    if (/ENCRYPTED[\s\S]{0,200}?([A-Fa-f0-9]{64,}|[A-Za-z0-9+/=]{120,})/i.test(t)) return true;
    // arquivo sem nenhuma diretiva SPICE legível, mas com linhas longas hex/base64
    const long = t.split(/\r?\n/).filter(l => /^[A-Fa-f0-9]{64,}$/.test(l.trim()) || /^[A-Za-z0-9+/=]{100,}$/.test(l.trim())).length;
    return long >= 3 && !/^\s*\.(model|subckt)\b/im.test(t);
  }

  /* ---------------- persistência ---------------- */
  const hasDB = () => typeof DB !== "undefined" && DB && typeof DB.saveSpiceModel === "function";

  async function _all() {
    if (hasDB()) {
      try {
        const rows = await DB.getAllSpiceModels();
        return (Array.isArray(rows) ? rows : []).filter(r => r && r.model_id !== "__spice_models_tree_v1__");
      } catch (e) { /* memória */ }
    }
    return [...memory.values()].filter(r => r && r.model_id !== "__spice_models_tree_v1__");
  }
  async function _save(rec) {
    memory.set(rec.model_id, rec);
    if (hasDB()) await DB.saveSpiceModel(rec);
  }

  function validateName(name) {
    const n = String(name || "");
    const ext = (n.match(/\.[^.]+$/) || [""])[0].toLowerCase();
    if (!NAME_RE.test(n) || n.startsWith(".") || n.includes("..")) {
      throw new Error(`Nome de arquivo inválido: "${n}". Use apenas letras, números, ponto, hífen e sublinhado.`);
    }
    if (!ALLOWED_EXT.includes(ext)) {
      throw new Error(`Extensão não suportada (${ext || "nenhuma"}). Use: ${ALLOWED_EXT.join(" ")}`);
    }
    return n;
  }

  async function addText(name, text) {
    name = validateName(name);
    if (typeof text !== "string") throw new Error("Conteúdo inválido.");
    if (text.length > MAX_FILE_BYTES) throw new Error("Arquivo maior que 5 MB.");
    const parsed = parseModels(text);
    const encrypted = detectEncrypted(text);
    const existing = (await _all()).find(r => r.name === name);
    const rec = {
      model_id: existing ? existing.model_id : "mdl_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      content: text,
      size: text.length,
      models: parsed.models,
      subckts: parsed.subckts,
      encrypted,
      warning: encrypted ? ENCRYPTED_MSG : "",
      updated_at: Date.now()
    };
    await _save(rec);
    return rec;
  }

  async function addFile(file) {
    if (file.size > MAX_FILE_BYTES) throw new Error("Arquivo maior que 5 MB.");
    return addText(file.name, await file.text());
  }

  async function addFiles(fileList) {
    const out = { added: [], errors: [] };
    for (const f of Array.from(fileList || [])) {
      try { out.added.push(await addFile(f)); } catch (e) { out.errors.push({ name: f.name, message: e.message }); }
    }
    return out;
  }

  const list = async () => (await _all()).sort((a, b) => a.name.localeCompare(b.name));
  async function remove(id) {
    memory.delete(id);
    if (hasDB()) await DB.deleteSpiceModel(id);
  }

  // Todos os nomes de .model/.subckt disponíveis (para associar a componentes no esquemático)
  async function listDefinitions(kind) {
    const out = [];
    for (const r of await list()) {
      if (!kind || kind === "model") for (const m of r.models || []) out.push({ kind: "model", name: m.name, type: m.type, file: r.name, encrypted: r.encrypted });
      if (!kind || kind === "subckt") for (const s of r.subckts || []) out.push({ kind: "subckt", name: s.name, pins: s.pins, file: r.name, encrypted: r.encrypted });
    }
    return out;
  }

  /* ---------------- integração com a simulação ---------------- */
  // Retorna { extraFiles, missing, encrypted } para os .include/.lib do netlist presentes na biblioteca.
  async function resolveExtraFiles(netlist) {
    const all = await list();
    const byName = new Map(all.map(r => [r.name, r]));
    const extraFiles = {}, missing = [], encrypted = [];
    const re = /^\s*\.(?:include|inc|lib)\s+["']?([^\s"']+)["']?/gim;
    let m;
    while ((m = re.exec(String(netlist || "")))) {
      const fname = m[1];
      const rec = byName.get(fname);
      if (!rec) { if (!(fname in extraFiles)) missing.push(fname); continue; }
      extraFiles[fname] = rec.content;
      if (rec.encrypted) encrypted.push(fname);
    }
    return { extraFiles, missing: [...new Set(missing)], encrypted };
  }

  /* ---------------- compatibilidade (ngbehavior) ---------------- */
  function _prefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; } }
  const getCompat = () => (COMPAT_MODES.includes(_prefs().ngbehavior) ? _prefs().ngbehavior : "all");
  function setCompat(mode) {
    if (!COMPAT_MODES.includes(mode)) throw new Error("Modo de compatibilidade inválido: " + mode);
    const p = _prefs(); p.ngbehavior = mode;
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
    return mode;
  }
  // Acrescenta options.ngbehavior (repassado como .spiceinit no tmpdir do Bridge)
  const applyCompat = (req) => Object.assign({}, req, { options: Object.assign({}, req && req.options, { ngbehavior: getCompat() }) });

  root.SpiceModels = {
    ALLOWED_EXT, COMPAT_MODES, ENCRYPTED_MSG,
    parseModels, detectEncrypted,
    addText, addFile, addFiles, list, remove, listDefinitions,
    resolveExtraFiles, getCompat, setCompat, applyCompat
  };
})(window);
