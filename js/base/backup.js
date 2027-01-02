/* Conteúdo de cada projeto: backup, restauração, mudança de dono e exclusão.
   Aqui ficam o documento e as regras gerais. O que é de um módulo está no projeto.js da pasta dele, que se registra em
   ProjectContent e é carregado na abertura mesmo com o módulo fechado ou não baixado. */

const ProjectContent = {
  parts: new Map(),

  /* id do módulo → {
       keys: chaves dele no arquivo de backup,
       collect(ctx, payload): põe em payload o que é do projeto e devolve como isso se chama na mensagem (ou nada)
       restore(payload, ctx): grava o que veio e devolve a frase da mensagem (ou uma lista delas, ou nada)
       reloads: true se o módulo guarda o projeto na memória e precisa reler depois de restaurar
       inProgress: true se ele guarda algo junto com o progresso do documento (user_state)
       move({ from, to, oldId, newId }), clear({ ref, paperId }): opcionais
       warning(paperId): opcional; o que a exclusão vai apagar ("2 lousas"), para o aviso
     }  ctx: { paper, paperId, isCurrent, boardId, kanbanId, targetId, library }
     library: levar também o que vale para todos os projetos (formas próprias, simulações salvas…) */
  register(id, part) { this.parts.set(id, { id, ...part }); },

  // As partes na ordem dos módulos. Faltando uma, para tudo: um backup incompleto é pior do que nenhum
  async all() {
    const wanted = allModules().filter((m) => m.startup.length);
    if (wanted.some((m) => !this.parts.has(m.id))) await loadStartupScripts().catch(() => {});
    const missing = wanted.filter((m) => !this.parts.has(m.id));
    if (missing.length) throw new Error(`Não foi possível carregar a parte de ${missing.map((m) => m.label).join(", ")}. Recarregue a página e tente de novo.`);
    return wanted.map((m) => this.parts.get(m.id));
  }
};
window.ProjectContent = ProjectContent;

const projectKeyBases = () => allModules().flatMap((m) => m.projectKeys);

// Um projeto em branco substituído por um documento importado leva o conteúdo junto
async function moveProjectContent(oldId, newId) {
  const parts = await ProjectContent.all();
  await leaveProjectModules();
  const ctx = { from: projectRef(oldId), to: projectRef(newId), oldId, newId };
  for (const part of parts) await part.move?.(ctx);
  for (const base of projectKeyBases()) {
    const value = localStorage.getItem(projectKey(base, oldId));
    if (value === null) continue;
    localStorage.removeItem(`${base}:${oldId}`);
    localStorage.setItem(`${base}:${newId}`, value);
  }
  if (localStorage.getItem(LEGACY_OWNER_KEY) === oldId) localStorage.setItem(LEGACY_OWNER_KEY, newId);
  enterProjectModules();
}

async function deleteProjectContent(paperId) {
  const ctx = { ref: projectRef(paperId), paperId }, parts = await ProjectContent.all();
  // O documento aberto é fechado antes: na troca para o próximo, o que está em memória seria gravado de novo
  if (APP.scopeId === paperId) {
    await leaveProjectModules();
    APP.scopeId = null;
    enterProjectModules();
  }
  for (const part of parts) {
    try { await part.clear?.(ctx); } catch (e) { console.warn("Aviso ao excluir o conteúdo do projeto:", e); }
  }
  for (const base of projectKeyBases()) localStorage.removeItem(`${base}:${paperId}`);
}

/* ---- ajudantes para os módulos ---- */
// Binários (malhas importadas) no JSON viram { $bin: tipo, data: base64 }
function encodeBackupBinary(value) {
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    let text = "";
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { $bin: value.constructor.name, data: btoa(text) };
  }
  if (Array.isArray(value)) return value.map(encodeBackupBinary);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encodeBackupBinary(v)]));
  }
  return value;
}

function decodeBackupBinary(value) {
  if (Array.isArray(value)) return value.map(decodeBackupBinary);
  if (!value || typeof value !== "object") return value;
  if (typeof value.$bin === "string" && typeof value.data === "string") {
    const buffer = Uint8Array.from(atob(value.data), c => c.charCodeAt(0)).buffer;
    const Type = value.$bin !== "ArrayBuffer" && typeof window[value.$bin] === "function" ? window[value.$bin] : null;
    return Type ? new Type(buffer) : buffer;
  }
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decodeBackupBinary(v)]));
}

function readStoredList(key) {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    return Array.isArray(list) ? list : [];
  } catch (_) {
    return [];
  }
}

/* ---- restaurar ---- */
async function restoreBackupPayload(parsed, options = {}) {
  const { closeImportModal = false } = options;
  const parts = await ProjectContent.all();
  const has = part => part.keys.some(key => parsed[key]);
  const paper = parsed?.paper_data || null;
  if (!parsed || parsed.type !== "backup" || (paper ? !paper.paper_id : !parts.some(has))) {
    throw new Error('Backup inválido: faltando "paper_data.paper_id".');
  }
  const paperId = paper?.paper_id || null;
  const boardId = paper ? `paper:${paperId}` : "global-board";
  const ctx = { paper, paperId, boardId, kanbanId: paper ? boardId : "global", targetId: paperId || APP.scopeId };
  const restoredItems = paper
    ? [`Backup "${paper.meta?.title || paperId}" restaurado`, "Conteúdo do documento carregado", "Progresso e anotações locais restaurados"]
    : ["Backup restaurado"];

  // O que está em memória é gravado antes e relido depois, senão cairia por cima do restaurado. Só nos módulos que mudam:
  // sair do projeto também encerra a colaboração e limpa o desfazer
  const reload = parts.filter(part => part.reloads && (has(part) || (paper && part.inProgress))).map(part => part.id);
  await leaveProjectModules(reload);
  for (const part of parts) {
    const message = await part.restore(parsed, ctx);
    if (message) restoredItems.push(...[message].flat());
  }
  enterProjectModules(reload);

  if (!paper) {
    // Nada de documento: o que estiver aberto continua, só relendo os módulos
    await loadBootModulesData();
    renderActiveModule();
    if (closeImportModal) closeModal("import-modal");
    return restoredItems;
  }

  if (APP.activeTab === "pdf") APP.activeTab = "visao-geral";
  if (DB.available) {
    await DB.savePaper(parsed.paper_data);
    await DB.saveUserState(parsed.user_state || defaultUserState(paperId));
    await loadPaperById(paperId);
  } else {
    APP.currentPaper = parsed.paper_data;
    APP.currentUserState = parsed.user_state || defaultUserState(paperId);
    loadStopwatchFromCurrentContext();
    applyProjectBarsVisibility();
    await loadBootModulesData();
    renderHeader();
    renderNavigation();
    renderActiveModule();
  }
  if (closeImportModal) closeModal("import-modal");
  return restoredItems;
}

/* ---- exportar ---- */
// allowNoPaper: sem documento aberto, leva o que não pertence a um (Lousa e Quadro gerais, circuitos, modelos, gráficos)
async function buildPaperBackupPayload(targetPaper = null, { allowNoPaper = false, library = true } = {}) {
  const paper = targetPaper || APP.currentPaper;
  if (!paper && !allowNoPaper) return null;
  const parts = await ProjectContent.all();
  const paperId = paper?.paper_id || null;
  const boardId = paper ? `paper:${paperId}` : "global-board";
  const isCurrent = paper ? APP.currentPaper?.paper_id === paperId : !APP.currentPaper;
  if (paper && isCurrent) syncStopwatchToUserState(false);

  let userState = isCurrent ? APP.currentUserState : null;
  if (paper && !userState && DB.available) {
    try {
      userState = await DB.getUserState(paperId);
    } catch (err) {
      console.warn("Aviso ao ler user_state para backup:", err);
    }
  }

  const payload = {
    type: "backup",
    schema_version: "1.0",
    exported_at: new Date().toISOString(),
    ...(paper ? { paper_data: paper, user_state: userState || defaultUserState(paperId) } : {})
  };
  const extras = paper ? ["documento", "seu progresso"] : [];
  for (const part of parts) {
    const name = await part.collect({ paper, paperId, isCurrent, boardId, kanbanId: paper ? boardId : "global", library }, payload);
    if (name) extras.push(name);
  }
  return { payload, extras };
}

function buildPaperJsonFilename(paper) {
  const rawTitle = (paper?.meta?.title || paper?.paper_id || "paperdash-backup").trim();
  const safe = rawTitle
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " - ")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .slice(0, 120)
    .trim();
  const base = safe || (paper?.paper_id || "paperdash-backup");
  return /\.json$/i.test(base) ? base : `${base}.json`;
}

async function exportCurrentBackup() {
  let result;
  try {
    result = await buildPaperBackupPayload(APP.currentPaper, { allowNoPaper: true });
  } catch (err) {
    console.error(err);
    showToast(`O backup não foi feito. ${err.message}`, "error");
    return;
  }
  if (!result) return;
  const { payload, extras } = result;
  if (!APP.currentPaper && !extras.length) {
    showToast("Ainda não há nada para exportar.", "info");
    return;
  }

  let finalPayload = payload;
  let finalExtras = extras;
  const fileName = APP.currentPaper
    ? buildPaperJsonFilename(APP.currentPaper)
    : `paperdash-backup-${new Date().toISOString().slice(0, 10)}.json`;

  if (typeof BackupPreview !== "undefined" && BackupPreview.isEnabled()) {
    const decision = await BackupPreview.confirm({
      payload,
      extras,
      destination: "Downloads",
      fileName,
      actionLabel: "Baixar backup (.json)"
    });
    if (!decision) return;
    finalPayload = decision.payload;
    if (Array.isArray(decision.labels) && decision.labels.length) finalExtras = decision.labels;
  }

  const blob = new Blob([JSON.stringify(finalPayload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  showToast(`Backup .json exportado (${finalExtras.join(", ")}).`, "success");
}
