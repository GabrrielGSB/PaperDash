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

function autoEscapeLatexInJson(raw) {
  return raw.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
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

  if (Array.isArray(ops.glossary_upsert) && ops.glossary_upsert.length) {
    clone.glossary = clone.glossary || [];
    let added = 0, updated = 0;
    ops.glossary_upsert.forEach(item => {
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
    const targetId = rawEntry.id || rawEntry.deep_dive_id;
    delete rawEntry.deep_dive_id;
    if (!targetId) return { added: 0, updated: 0 };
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
    ops.technical_vault_upsert.forEach(item => {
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
    ops.qa_log_add.forEach(item => {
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
    ops.flashcards_upsert.forEach(item => {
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

  return { updatedPaper: clone, stats };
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
    if (parsed.type === "init") {
      if (!parsed.paper_id) throw new Error('Campo "paper_id" é obrigatório em type: "init".');
      if (APP.activeTab === "pdf") APP.activeTab = "visao-geral";
      const blankId = (APP.currentPaper?._isBlankProject && APP.currentPaper.paper_id !== parsed.paper_id)
        ? APP.currentPaper.paper_id
        : null;
      if (DB.available) {
        if (blankId) {
          try {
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
          await DB.saveUserState(defaultUserState(parsed.paper_id));
        }
        await loadPaperById(parsed.paper_id);
      } else {
        APP.currentPaper = parsed;
        APP.currentUserState = defaultUserState(parsed.paper_id);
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
