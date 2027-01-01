/* Saltos entre as abas de estudo e o balão do glossário. */

function jumpToSection(secId) {
  closeModal("section-edit-modal");
  closeModal("deep-dive-edit-modal");
  closeModal("vault-proof-modal");
  APP.openSections[secId] = true;
  switchTab("secoes");
  setTimeout(() => {
    const el = document.getElementById(`section-card-${secId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 220); // a troca de aba leva 140 ms para desenhar a Trilha
}

function jumpToVaultBySection(secId) {
  APP.vaultKind = "all";
  APP.vaultSection = secId;
  APP.highlightVaultId = null;
  switchTab("cofre");
}

function jumpToVaultItem(vaultId) {
  APP.vaultKind = "all";
  APP.vaultSection = "all";
  APP.highlightVaultId = vaultId;
  switchTab("cofre");
  setTimeout(() => {
    const card = Array.from(document.querySelectorAll("[data-vault-card]")).find(el => el.dataset.vaultCard === vaultId);
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 220); // a troca de aba leva 140 ms para desenhar o Cofre
}

function jumpToQaBySection(secId) {
  APP.activeStudySubtab = "qa";
  APP.qaSection = secId;
  APP.qaSearch = "";
  switchTab("estudo-ativo");
}

function showGlossaryPopover(event, glossaryId) {
  event.stopPropagation();
  const item = (APP.currentPaper?.glossary || []).find(g => g.id === glossaryId);
  if (!item) return;

  const pop = document.getElementById("glossary-popover");
  const kindMap = {
    symbol: { label: "Símbolo", cls: "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300" },
    acronym: { label: "Sigla", cls: "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300" },
    concept: { label: "Conceito", cls: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" }
  };
  const kInfo = kindMap[item.kind] || { label: item.kind, cls: "bg-slate-100 text-slate-600" };

  const kindEl = document.getElementById("pop-kind");
  kindEl.textContent = kInfo.label;
  kindEl.className = `inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide mb-1 ${kInfo.cls}`;

  document.getElementById("pop-term").innerHTML = item.kind === "symbol" ? renderLatexExpr(item.term, false) : escapeHtml(item.term);
  document.getElementById("pop-display").textContent = item.display || "";
  document.getElementById("pop-meaning").innerHTML = renderRichText(item.meaning, false);

  const footer = document.getElementById("pop-footer");
  footer.innerHTML = item.first_seen
    ? `<span class="text-slate-500 dark:text-slate-400">Origem:</span><button onclick="hideGlossaryPopover(); jumpToSection('${escapeJsArg(item.first_seen)}')" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Ir para seção →</button>`
    : "";

  pop.classList.remove("hidden");

  const rect = event.currentTarget.getBoundingClientRect();
  const popW = 288;
  let left = rect.left;
  if (left + popW > window.innerWidth - 16) left = window.innerWidth - popW - 16;
  if (left < 16) left = 16;

  let top = rect.bottom + 8;
  if (top + 200 > window.innerHeight) top = Math.max(16, rect.top - 180);

  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

function hideGlossaryPopover() {
  document.getElementById("glossary-popover").classList.add("hidden");
}

document.addEventListener("click", (e) => {
  const pop = document.getElementById("glossary-popover");
  if (!pop.classList.contains("hidden") && !pop.contains(e.target)) {
    hideGlossaryPopover();
  }
});
