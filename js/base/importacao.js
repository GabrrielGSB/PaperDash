/* Importar JSON: documento novo (init), atualização (patch), backup e o tutorial de exemplo. */

async function loadTutorial() {
  const tutorialClone = JSON.parse(JSON.stringify(TUTORIAL_PAPER));
  APP.activeTab = "visao-geral";

  if (DB.available) {
    try {
      await DB.savePaper(tutorialClone);
      const existingState = await DB.getUserState(tutorialClone.paper_id);
      if (!existingState) {
        await DB.saveUserState(defaultUserState(tutorialClone.paper_id));
      }
      await loadPaperById(tutorialClone.paper_id);
    } catch (err) {
      console.warn("Fallback em memória para tutorial:", err);
      APP.currentPaper = tutorialClone;
      APP.currentUserState = defaultUserState(tutorialClone.paper_id);
      renderHeader();
      renderNavigation();
      renderActiveModule();
    }
  } else {
    APP.currentPaper = tutorialClone;
    APP.currentUserState = defaultUserState(tutorialClone.paper_id);
    renderHeader();
    renderNavigation();
    renderActiveModule();
  }

  showToastSequence([
    "Tutorial interativo carregado",
    `+${tutorialClone.sections.length} seções explicativas`,
    `+${tutorialClone.glossary.length} termos clicáveis no Glossário`,
    `+${tutorialClone.technical_vault.length} exemplos no Cofre Técnico`,
    `+${tutorialClone.flashcards.length} flashcards de demonstração`
  ], "success");
}

// Comandos que começam com b, f, n, r ou t: com uma barra só, o JSON os aceita calado e os troca por caractere de
// controle. Ficam de fora "ne" e "ni", que se confundem com uma quebra de linha antes de "e" ou "i"
const LATEX_LOOKALIKE = /^(?:frac|forall|flat|beta|bar|begin|bigcup|bigcap|bigvee|bigwedge|bigoplus|binom|boldsymbol|bot|bullet|bmod|nabla|neq|neg|notin|nu|rho|right|rightarrow|rangle|rceil|rfloor|theta|tau|times|text|textbf|textit|textrm|texttt|textsf|tilde|to|top|triangle)(?![a-zA-Z])/;
const CONTROL_LETTER = { "\b": "b", "\f": "f", "\n": "n", "\r": "r", "\t": "t" };

// Só corrige o que o JSON recusaria: \n, \t e os outros escapes dele podem ser quebra de linha e tabulação de verdade
function autoEscapeLatexInJson(raw) {
  return raw.replace(/\\\\|\\u[0-9a-fA-F]{4}|\\["\\/bfnrt]|\\/g, (m) => (m.length === 1 ? "\\\\" : m));
}

// Procura, no documento já lido, comandos de LaTeX que viraram caractere de controle. Quebra de linha e tabulação
// só contam dentro de uma fórmula ($…$ ou campo só de LaTeX): fora dela "\nu = 2" é uma linha nova. Com fix, conserta
function silentLatex(holder, fix = false) {
  let found = 0;
  for (const [key, value] of Object.entries(holder)) {
    if (value && typeof value === "object") found += silentLatex(value, fix);
    if (typeof value !== "string") continue;
    const math = [...value.matchAll(/\$\$[\s\S]+?\$\$|\$[^$]+?\$/g)].map(m => [m.index, m.index + m[0].length]);
    // Campos que são LaTeX sem cifrão: latex, o enunciado da prova e o termo de um símbolo
    const pureLatex = key === "latex" || key === "statement" || (key === "term" && holder.kind === "symbol");
    const text = value.replace(/[\b\f\n\r\t]/g, (control, at) => {
      const letter = CONTROL_LETTER[control];
      const inMath = pureLatex || control === "\b" || control === "\f" || math.some(([from, to]) => at > from && at < to);
      if (!inMath || !LATEX_LOOKALIKE.test(letter + value.slice(at + 1, at + 20))) return control;
      found++;
      return `\\${letter}`;
    });
    if (fix) holder[key] = text;
  }
  return found;
}

/* ---------- documento vindo de fora ---------- */
const isPlainObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const asText = (v) => (typeof v === "string" ? v : v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

function toTextList(value, separator = /\r?\n/) {
  if (Array.isArray(value)) return value.filter(v => v !== null && v !== undefined);
  if (typeof value === "string") return value.split(separator).map(v => v.trim()).filter(Boolean);
  return isPlainObject(value) ? Object.values(value).map(asText).filter(Boolean) : [];
}

// Lista de objetos com id. O que não dá para aproveitar fica guardado em "<campo>_original"
function fixList(owner, key, prefix) {
  const value = owner[key];
  if (value === undefined) return [];
  let list = Array.isArray(value) ? value : isPlainObject(value) ? ("id" in value ? [value] : Object.values(value)) : [];
  if ((!Array.isArray(value) && !isPlainObject(value) && value) || list.some(v => v !== null && !isPlainObject(v))) owner[`${key}_original`] = value;
  if (!Array.isArray(value) || !list.every(isPlainObject)) owner[key] = list = list.filter(isPlainObject);
  const used = new Set(list.map(item => String(item.id ?? "")));
  list.forEach((item, i) => {
    if (typeof item.id === "number") item.id = String(item.id);
    else if (typeof item.id !== "string" || !item.id) {
      let id = `${prefix}_${i + 1}`;
      while (used.has(id)) id += "x";
      used.add(item.id = id);
    }
    for (const ref of ["section_ref", "first_seen", "parentId"]) if (typeof item[ref] === "number") item[ref] = String(item[ref]);
  });
  return list;
}

// Conserta só o que viria a quebrar as telas: um documento bem formado sai igual ao que entrou
function normalizePaper(paper) {
  if (!isPlainObject(paper)) return paper;
  const fixText = (obj, keys) => keys.forEach(k => { if (obj[k] !== undefined && obj[k] !== null && typeof obj[k] !== "string") obj[k] = asText(obj[k]); });
  if (paper.meta !== undefined && !isPlainObject(paper.meta)) paper.meta = { title: asText(paper.meta) };
  if (paper.overview !== undefined && !isPlainObject(paper.overview)) paper.overview = { tldr: asText(paper.overview) };
  for (const k of ["contributions", "assumptions", "limitations"]) {
    const value = paper.overview?.[k];
    if (value !== undefined && (!Array.isArray(value) || value.includes(null))) paper.overview[k] = toTextList(value);
  }
  for (const sec of fixList(paper, "sections", "sec")) {
    fixText(sec, ["title", "summary"]);
    if (sec.key_points !== undefined && (!Array.isArray(sec.key_points) || sec.key_points.some(v => typeof v !== "string"))) {
      sec.key_points = toTextList(sec.key_points).map(asText);
    }
    fixList(sec, "deep_dive", `dd_${sec.id}`).forEach(dd => fixText(dd, ["title", "content"]));
  }
  fixList(paper, "glossary", "g").forEach(g => fixText(g, ["term", "display", "meaning", "kind"]));
  for (const item of fixList(paper, "technical_vault", "v")) {
    fixText(item, ["label", "kind"]);
    if (item.related_glossary_ids !== undefined && !Array.isArray(item.related_glossary_ids)) {
      item.related_glossary_ids = toTextList(item.related_glossary_ids, /[,\n]/);
    }
    const proof = item.proof;
    if (!isPlainObject(proof)) continue;
    if (proof.assumptions !== undefined && !Array.isArray(proof.assumptions)) proof.assumptions = toTextList(proof.assumptions);
    if (proof.steps !== undefined && (!Array.isArray(proof.steps) || !proof.steps.every(isPlainObject))) {
      const steps = Array.isArray(proof.steps) ? proof.steps : isPlainObject(proof.steps) ? Object.values(proof.steps) : [proof.steps];
      proof.steps = steps.filter(st => st !== null && st !== "").map((st, i) => (isPlainObject(st) ? st : { step_number: i + 1, explanation: asText(st) }));
    }
  }
  fixList(paper, "flashcards", "fc").forEach(c => fixText(c, ["question", "answer", "level"]));
  fixList(paper, "qa_log", "qa").forEach(q => fixText(q, ["question", "answer"]));
  return paper;
}

// Há algo escrito no documento? Um projeto em branco só pode ser substituído se não houver
function paperHasContent(paper) {
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" ? !!v.trim() : isPlainObject(v) && Object.values(v).some(filled));
  return ["sections", "glossary", "technical_vault", "flashcards", "qa_log", "overview", "results"].some(k => filled(paper?.[k]));
}

// A janela de confirmação com outros textos. Resolve "primary", "secondary" ou null (cancelar, Esc)
function askChoice({ title, message, primary, secondary = null, cancel = "Cancelar" }) {
  const modal = document.getElementById("confirm-modal");
  const heading = modal.querySelector("h3");
  const ok = document.getElementById("confirm-modal-btn");
  const no = modal.querySelectorAll("button")[0];
  const before = { title: heading.textContent, ok: ok.textContent, no: no.textContent, onNo: no.onclick };
  document.getElementById("confirm-modal-text").textContent = message;
  heading.textContent = title;
  ok.textContent = primary;
  no.textContent = cancel;
  let other = null;
  if (secondary) {
    other = document.createElement("button");
    other.type = "button";
    other.className = no.className;
    other.textContent = secondary;
    ok.before(other);
  }
  return new Promise((resolve) => {
    let timer = null;
    const done = (choice) => {
      clearInterval(timer);
      other?.remove();
      Object.assign(heading, { textContent: before.title });
      ok.textContent = before.ok;
      no.textContent = before.no;
      no.onclick = before.onNo;
      ok.onclick = null;
      closeModal("confirm-modal");
      resolve(choice);
    };
    ok.onclick = () => done("primary");
    no.onclick = () => done(null);
    if (other) other.onclick = () => done("secondary");
    openModal("confirm-modal");
    timer = setInterval(() => { if (modal.classList.contains("hidden")) done(null); }, 200); // Esc
  });
}

function applyAutoEscapeLatex() {
  const ta = document.getElementById("import-textarea");
  ta.value = autoEscapeLatexInJson(ta.value);
  clearImportError();
  showToast("Barras invertidas de LaTeX escapadas automaticamente. Clique em Importar/Mesclar.", "info");
}

function applyPatchToPaper(paper, patchObj) {
  const ops = patchObj.operations || {};
  const stats = [];
  const clone = JSON.parse(JSON.stringify(paper));
  // Item sem id: é o mesmo se o texto principal for igual; senão ganha um id novo
  const withId = (list, item, field, prefix) => {
    if (item.id !== undefined && item.id !== null && item.id !== "") return item;
    const same = item[field] !== undefined && list.find(x => x[field] === item[field]);
    return { ...item, id: same ? same.id : `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}` };
  };
  const objects = (list) => (Array.isArray(list) ? list.filter(isPlainObject) : []);

  if (Array.isArray(ops.glossary_upsert) && ops.glossary_upsert.length) {
    clone.glossary = clone.glossary || [];
    let added = 0, updated = 0;
    objects(ops.glossary_upsert).forEach(raw => {
      const item = withId(clone.glossary, raw, "term", "g");
      const idx = clone.glossary.findIndex(g => g.id === item.id);
      if (idx >= 0) { clone.glossary[idx] = { ...clone.glossary[idx], ...item }; updated++; }
      else { clone.glossary.push(item); added++; }
    });
    if (added) stats.push(`+${added} termo(s) no Glossário`);
    if (updated) stats.push(`${updated} termo(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_upsert) && ops.sections_upsert.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_upsert.forEach(item => {
      const targetId = item?.id || item?.section_id;
      if (!targetId) return;
      const idx = clone.sections.findIndex(s => s.id === targetId);
      if (idx >= 0) {
        const prev = clone.sections[idx];
        const next = { ...prev, ...item, id: targetId };
        delete next.section_id;
        if (!Array.isArray(item.deep_dive)) next.deep_dive = prev.deep_dive || [];
        if (!Array.isArray(item.key_points)) next.key_points = prev.key_points || [];
        if (JSON.stringify(prev) !== JSON.stringify(next)) {
          clone.sections[idx] = next;
          updated++;
        }
      } else {
        const next = {
          ...item,
          id: targetId,
          order: typeof item.order === "number" ? item.order : clone.sections.length + 1,
          key_points: Array.isArray(item.key_points) ? item.key_points : [],
          deep_dive: Array.isArray(item.deep_dive) ? item.deep_dive : []
        };
        delete next.section_id;
        clone.sections.push(next);
        added++;
      }
    });
    if (added) stats.push(`+${added} seção(ões) adicionada(s)`);
    if (updated) stats.push(`${updated} seção(ões) atualizada(s)`);
  }

  const applyDeepDiveUpsertOp = (op) => {
    const rawEntry = op?.entry ? { ...op.entry } : { ...op };
    delete rawEntry.section_id;
    let targetId = rawEntry.id || rawEntry.deep_dive_id;
    delete rawEntry.deep_dive_id;
    if (!targetId) {
      if (!rawEntry.title && !rawEntry.content) return { added: 0, updated: 0 };
      const host = clone.sections.find(s => s.id === op.section_id);
      const same = (host?.deep_dive || []).find(d => d.title === rawEntry.title);
      targetId = same ? same.id : `dd_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    }
    rawEntry.id = targetId;

    let sec = op?.section_id ? clone.sections.find(s => s.id === op.section_id) : null;
    if (!sec) {
      sec = clone.sections.find(s => Array.isArray(s.deep_dive) && s.deep_dive.some(d => d.id === targetId));
    }
    if (!sec) return { added: 0, updated: 0 };

    sec.deep_dive = sec.deep_dive || [];
    const idx = sec.deep_dive.findIndex(d => d.id === targetId);
    if (idx >= 0) {
      const prev = sec.deep_dive[idx];
      const next = { ...prev, ...rawEntry, id: targetId };
      if (JSON.stringify(prev) !== JSON.stringify(next)) {
        sec.deep_dive[idx] = next;
        return { added: 0, updated: 1 };
      }
      return { added: 0, updated: 0 };
    }
    sec.deep_dive.push({
      ...rawEntry,
      id: targetId,
      title: rawEntry.title || "Tópico",
      content: rawEntry.content || ""
    });
    return { added: 1, updated: 0 };
  };

  if (Array.isArray(ops.sections_deep_dive_append) && ops.sections_deep_dive_append.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_deep_dive_append.forEach(op => {
      const res = applyDeepDiveUpsertOp(op);
      added += res.added;
      updated += res.updated;
    });
    if (added) stats.push(`+${added} aprofundamento(s) em Seções`);
    if (updated) stats.push(`${updated} aprofundamento(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_deep_dive_upsert) && ops.sections_deep_dive_upsert.length) {
    clone.sections = clone.sections || [];
    let added = 0, updated = 0;
    ops.sections_deep_dive_upsert.forEach(op => {
      const res = applyDeepDiveUpsertOp(op);
      added += res.added;
      updated += res.updated;
    });
    if (added) stats.push(`+${added} aprofundamento(s) adicionado(s)`);
    if (updated) stats.push(`${updated} aprofundamento(s) atualizado(s)`);
  }

  if (Array.isArray(ops.sections_deep_dive_delete) && ops.sections_deep_dive_delete.length) {
    clone.sections = clone.sections || [];
    let removed = 0;
    ops.sections_deep_dive_delete.forEach(op => {
      const targetId = typeof op === "string" ? op : (op?.id || op?.deep_dive_id);
      if (!targetId) return;
      const targetSecs = op?.section_id
        ? clone.sections.filter(s => s.id === op.section_id)
        : clone.sections;
      targetSecs.forEach(sec => {
        if (!Array.isArray(sec.deep_dive)) return;
        const before = sec.deep_dive.length;
        sec.deep_dive = sec.deep_dive.filter(d => d.id !== targetId);
        removed += (before - sec.deep_dive.length);
      });
    });
    if (removed) stats.push(`-${removed} aprofundamento(s) removido(s)`);
  }

  if (Array.isArray(ops.technical_vault_upsert) && ops.technical_vault_upsert.length) {
    clone.technical_vault = clone.technical_vault || [];
    let added = 0, updated = 0;
    objects(ops.technical_vault_upsert).forEach(raw => {
      const item = withId(clone.technical_vault, raw, "label", "v");
      const idx = clone.technical_vault.findIndex(v => v.id === item.id);
      if (idx >= 0) { clone.technical_vault[idx] = { ...clone.technical_vault[idx], ...item }; updated++; }
      else { clone.technical_vault.push(item); added++; }
    });
    if (added) stats.push(`+${added} item(ns) no Cofre Técnico`);
    if (updated) stats.push(`${updated} item(ns) técnico(s) atualizado(s)`);
  }

  if (Array.isArray(ops.technical_vault_proof_upsert) && ops.technical_vault_proof_upsert.length) {
    clone.technical_vault = clone.technical_vault || [];
    let added = 0, updated = 0;
    ops.technical_vault_proof_upsert.forEach(entry => {
      const targetId = entry?.vault_id || entry?.id;
      const proofPayload = entry?.proof ?? (entry?.steps ? entry : null);
      if (!targetId || !proofPayload) return;
      const idx = clone.technical_vault.findIndex(v => v.id === targetId);
      if (idx < 0) return;
      const existing = clone.technical_vault[idx].proof;
      if (!existing) {
        clone.technical_vault[idx].proof = proofPayload;
        added++;
      } else if (JSON.stringify(existing) !== JSON.stringify(proofPayload)) {
        clone.technical_vault[idx].proof = proofPayload;
        updated++;
      }
    });
    if (added) stats.push(`+${added} prova(s) no Cofre Técnico`);
    if (updated) stats.push(`${updated} prova(s) atualizada(s)`);
  }

  if (Array.isArray(ops.qa_log_add) && ops.qa_log_add.length) {
    clone.qa_log = clone.qa_log || [];
    let added = 0;
    objects(ops.qa_log_add).forEach(raw => {
      const item = withId(clone.qa_log, raw, "question", "qa");
      if (!clone.qa_log.some(q => q.id === item.id)) {
        clone.qa_log.push(item);
        added++;
      }
    });
    if (added) stats.push(`+${added} dúvida(s) no Q&A`);
  }

  if (Array.isArray(ops.flashcards_upsert) && ops.flashcards_upsert.length) {
    clone.flashcards = clone.flashcards || [];
    let added = 0, updated = 0;
    objects(ops.flashcards_upsert).forEach(raw => {
      const item = withId(clone.flashcards, raw, "question", "fc");
      const idx = clone.flashcards.findIndex(f => f.id === item.id);
      if (idx >= 0) { clone.flashcards[idx] = { ...clone.flashcards[idx], ...item }; updated++; }
      else { clone.flashcards.push(item); added++; }
    });
    if (added) stats.push(`+${added} flashcard(s)`);
    if (updated) stats.push(`${updated} flashcard(s) atualizado(s)`);
  }

  if (ops.overview_append && typeof ops.overview_append === "object") {
    clone.overview = clone.overview || {};
    ["contributions", "assumptions", "limitations"].forEach(field => {
      const incoming = ops.overview_append[field];
      if (Array.isArray(incoming) && incoming.length) {
        clone.overview[field] = clone.overview[field] || [];
        let added = 0;
        incoming.forEach(str => {
          if (str && !clone.overview[field].includes(str)) {
            clone.overview[field].push(str);
            added++;
          }
        });
        if (added) {
          const labelMap = { contributions: "contribuição(ões)", assumptions: "premissa(s)", limitations: "limitação(ões)" };
          stats.push(`+${added} ${labelMap[field]}`);
        }
      }
    });
  }

  if (ops.overview_upsert && typeof ops.overview_upsert === "object") {
    clone.overview = clone.overview || {};
    if (typeof ops.overview_upsert.prerequisites_map_mermaid === "string" && ops.overview_upsert.prerequisites_map_mermaid.trim()) {
      const had = !!clone.overview.prerequisites_map_mermaid;
      clone.overview.prerequisites_map_mermaid = ops.overview_upsert.prerequisites_map_mermaid.trim();
      stats.push(had ? "Mapa de Pré-Requisitos atualizado" : "+Mapa de Pré-Requisitos adicionado");
    }
    if (typeof ops.overview_upsert.argument_map_mermaid === "string" && ops.overview_upsert.argument_map_mermaid.trim()) {
      const had = !!clone.overview.argument_map_mermaid;
      clone.overview.argument_map_mermaid = ops.overview_upsert.argument_map_mermaid.trim();
      stats.push(had ? "Mapa do Argumento atualizado" : "+Mapa do Argumento adicionado");
    }
  }

  if (typeof ops.prerequisites_map_mermaid === "string" && ops.prerequisites_map_mermaid.trim()) {
    clone.overview = clone.overview || {};
    const had = !!clone.overview.prerequisites_map_mermaid;
    clone.overview.prerequisites_map_mermaid = ops.prerequisites_map_mermaid.trim();
    stats.push(had ? "Mapa de Pré-Requisitos atualizado" : "+Mapa de Pré-Requisitos adicionado");
  }

  return { updatedPaper: normalizePaper(clone), stats };
}

async function processImport() {
  const raw = document.getElementById("import-textarea").value.trim();
  clearImportError();
  if (!raw) {
    showImportError("Campo vazio", "Cole um JSON válido ou carregue um arquivo .json.", false);
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const maybeLatex = /\\[^"\\/bfnrtu]/.test(raw);
    showImportError(
      "Erro de sintaxe JSON",
      `${err.message}. ${maybeLatex ? "Detectamos barras invertidas simples (comum em LaTeX como \\Delta em vez de \\\\Delta). Use o botão abaixo para corrigir automaticamente." : "Verifique vírgulas, aspas ou chaves faltando."}`,
      maybeLatex
    );
    return;
  }

  if (!parsed || typeof parsed !== "object" || !parsed.type) {
    showImportError("Formato não reconhecido", 'O JSON precisa conter o campo "type" com valor "init", "patch" ou "backup".', false);
    return;
  }

  try {
    // Um backup é o conteúdo da própria pessoa: nunca é conferido nem mudado
    if ((parsed.type === "init" || parsed.type === "patch") && silentLatex(parsed)) {
      const choice = await askChoice({
        title: "Fórmulas com barra simples",
        message: "Há comandos como \\frac ou \\beta escritos com uma barra só, e o JSON os trocou por outro caractere.",
        primary: "Corrigir e importar",
        secondary: "Importar como está"
      });
      if (!choice) return;
      if (choice === "primary") silentLatex(parsed, true);
    }
    if (parsed.type === "init") {
      if (!parsed.paper_id) throw new Error('Campo "paper_id" é obrigatório em type: "init".');
      normalizePaper(parsed);
      const findPaper = async (id) => (DB.available ? DB.getPaper(id) : APP.currentPaper?.paper_id === id ? APP.currentPaper : null);
      let inUse = await findPaper(parsed.paper_id);
      if (inUse && JSON.stringify(inUse) !== JSON.stringify(parsed) && !(inUse._isBlankProject && !paperHasContent(inUse))) {
        const choice = await askChoice({
          title: "Documento já existe",
          message: `Já existe um documento com este identificador: "${inUse.meta?.title || inUse.paper_id}". Substituir grava o importado por cima dele; guardar como cópia mantém os dois.`,
          primary: "Substituir",
          secondary: "Guardar como cópia"
        });
        if (!choice) return;
        if (choice === "secondary") {
          let n = 1, id = `${parsed.paper_id}-copia`;
          while (await findPaper(id)) id = `${parsed.paper_id}-copia-${++n}`;
          parsed.paper_id = id;
          if (parsed.meta?.title) parsed.meta.title += " (cópia)";
          inUse = null;
        }
      }
      if (APP.activeTab === "pdf") APP.activeTab = "visao-geral";
      // Só some o projeto em branco que está vazio, e nunca para escrever por cima do conteúdo de outro
      const blankId = (APP.currentPaper?._isBlankProject && !paperHasContent(APP.currentPaper) && !inUse && APP.currentPaper.paper_id !== parsed.paper_id)
        ? APP.currentPaper.paper_id
        : null;
      if (DB.available) {
        let blankState = null;
        if (blankId) {
          try {
            blankState = APP.currentUserState?.paper_id === blankId
              ? structuredClone(APP.currentUserState)
              : await DB.getUserState(blankId);
            await moveProjectContent(blankId, parsed.paper_id);
            await DB.deletePaper(blankId);
            await DB.deleteUserState(blankId);
          } catch (migErr) {
            console.warn("Aviso ao substituir projeto em branco:", migErr);
          }
        }
        await DB.savePaper(parsed);
        const existingState = await DB.getUserState(parsed.paper_id);
        if (!existingState) {
          const nextState = defaultUserState(parsed.paper_id);
          copyProjectBarPrefs(blankState, nextState);
          await DB.saveUserState(nextState);
        } else if (copyProjectBarPrefs(blankState, existingState)) {
          await DB.saveUserState(existingState);
        }
        await loadPaperById(parsed.paper_id);
      } else {
        const prevState = blankId ? APP.currentUserState : null;
        APP.currentPaper = parsed;
        APP.currentUserState = defaultUserState(parsed.paper_id);
        copyProjectBarPrefs(prevState, APP.currentUserState);
        applyProjectBarsVisibility();
        renderHeader();
        renderNavigation();
        renderActiveModule();
      }
      closeModal("import-modal");

      const initItems = [`"${parsed.meta?.title || parsed.paper_id}" importado`];
      if ((parsed.sections || []).length) initItems.push(`+${parsed.sections.length} seção(ões) estruturada(s)`);
      if ((parsed.glossary || []).length) initItems.push(`+${parsed.glossary.length} termo(s) no Glossário`);
      if ((parsed.technical_vault || []).length) initItems.push(`+${parsed.technical_vault.length} item(ns) no Cofre Técnico`);
      if ((parsed.flashcards || []).length) initItems.push(`+${parsed.flashcards.length} flashcard(s) de revisão`);
      showToastSequence(initItems, "success");
    }
    else if (parsed.type === "patch") {
      if (!parsed.paper_id) throw new Error('Campo "paper_id" é obrigatório em type: "patch".');
      let target = DB.available ? await DB.getPaper(parsed.paper_id) : (APP.currentPaper?.paper_id === parsed.paper_id ? APP.currentPaper : null);
      if (!target) {
        throw new Error(`Documento com paper_id "${parsed.paper_id}" não encontrado na biblioteca local. Carregue o documento inicial (ou o Tutorial) primeiro.`);
      }
      const { updatedPaper, stats } = applyPatchToPaper(target, parsed);
      if (DB.available) {
        await DB.savePaper(updatedPaper);
        await loadPaperById(updatedPaper.paper_id);
      } else {
        APP.currentPaper = updatedPaper;
        renderHeader();
        renderNavigation();
        renderActiveModule();
      }
      closeModal("import-modal");

      if (stats.length) {
        showToastSequence([...stats, "Notas pessoais preservadas"], "success");
      } else {
        showToast("Patch processado: todos os itens já estavam presentes (merge idempotente).", "info");
      }
    }
    else if (parsed.type === "backup") {
      const restoredItems = await restoreBackupPayload(parsed, { closeImportModal: true });
      showToastSequence(restoredItems, "success");
    }
    else {
      throw new Error(`Tipo "${parsed.type}" não suportado. Use "init", "patch" ou "backup".`);
    }
  } catch (e) {
    showImportError("Falha ao importar", e.message, false);
  }
}

function showImportError(title, msg, showEscapeBtn) {
  document.getElementById("import-error-title").textContent = title;
  document.getElementById("import-error-msg").textContent = msg;
  document.getElementById("import-error-box").classList.remove("hidden");
  document.getElementById("import-escape-action").classList.toggle("hidden", !showEscapeBtn);
}

function clearImportError() {
  document.getElementById("import-error-box").classList.add("hidden");
}

function handleFileUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    document.getElementById("import-textarea").value = ev.target.result;
    clearImportError();
  };
  reader.readAsText(file);
  e.target.value = "";
}

function openImportModal() {
  clearImportError();
  document.getElementById("import-textarea").value = "";
  openModal("import-modal");
}
