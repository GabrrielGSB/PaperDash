/* Imagens de um aprofundamento: escolher, colar, soltar, arrumar lado a lado e inserir no texto. */

function resetDeepDiveImageDraft() {
  APP._ddImgDraft = {
    items: [],
    sizePct: 60,
    sizeEdited: false,
    align: "center",
    layout: "stack",
    urlInput: ""
  };
}

function openDeepDiveImageModal() {
  resetDeepDiveImageDraft();
  renderDeepDiveImageModal();
  openModal("dd-image-modal");
}

function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Erro ao ler imagem."));
    reader.readAsDataURL(file);
  });
}

async function handleDeepDiveImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith("image/"));
  if (!files.length) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();

  for (const file of files) {
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const baseName = String(file.name || "Imagem").replace(/\.[^.]+$/, "");
      APP._ddImgDraft.items.push({
        id: `ddimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        alt: baseName || "Imagem",
        dataUrl,
        externalUrl: null,
        mime: file.type || "image/png"
      });
    } catch (err) {
      console.warn("Erro ao carregar imagem:", err);
    }
  }

  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function addDeepDiveImageUrl() {
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const inp = document.getElementById("dd-img-url-input");
  const url = (inp?.value || "").trim();
  if (!url) {
    showToast("Informe uma URL de imagem válida.", "info");
    inp?.focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    showToast("A URL precisa começar com http:// ou https://.", "error");
    inp?.focus();
    return;
  }
  APP._ddImgDraft.items.push({
    id: `ddurl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    alt: "Imagem",
    dataUrl: url,
    externalUrl: url,
    mime: ""
  });
  APP._ddImgDraft.urlInput = "";
  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function removeDeepDiveImageDraftItem(idx) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.items.splice(idx, 1);
  renderDeepDiveImageModal();
}

function updateDeepDiveImageAlt(idx, val) {
  if (!APP._ddImgDraft?.items?.[idx]) return;
  APP._ddImgDraft.items[idx].alt = val;
}

function setDeepDiveImageLayout(layout) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.layout = layout === "row" ? "row" : "stack";
  if (APP._ddImgDraft.layout === "row" && APP._ddImgDraft.items.length >= 2 && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function setDeepDiveImageAlign(align) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.align = ["left", "center", "right"].includes(align) ? align : "center";
  renderDeepDiveImageModal();
}

function setDeepDiveImageSize(pct, fromSlider = false) {
  if (!APP._ddImgDraft) return;
  const clamped = Math.max(15, Math.min(100, Math.round(Number(pct) || 60)));
  APP._ddImgDraft.sizePct = clamped;
  APP._ddImgDraft.sizeEdited = true;
  if (fromSlider) {
    const lbl = document.getElementById("dd-img-size-label");
    if (lbl) lbl.textContent = `${clamped}%`;
    const preview = document.getElementById("dd-img-live-preview");
    if (preview) {
      preview.querySelectorAll("img").forEach(img => { img.style.width = `${clamped}%`; });
    }
    return;
  }
  renderDeepDiveImageModal();
}

function renderDeepDiveImageModal() {
  const body = document.getElementById("dd-image-modal-body");
  if (!body) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const d = APP._ddImgDraft;
  const isRow = d.layout === "row" && d.items.length > 1;
  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");

  const presets = [
    { label: "Pequena (25%)", val: 25 },
    { label: "Média (50%)", val: 50 },
    { label: "Grande (75%)", val: 75 },
    { label: "Total (100%)", val: 100 }
  ];

  const previewInner = d.items.length
    ? (isRow
      ? `<div class="dd-img-row ${alignClass}">${d.items.map(it => `<img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" />`).join("")}</div>`
      : d.items.map(it => `<div class="dd-img-wrap ${alignClass}"><img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" /></div>`).join(""))
    : `<div class="py-5 text-center text-xs text-slate-500 dark:text-slate-400 italic">Adicione uma ou mais imagens acima para visualizar como ficará no texto.</div>`;

  body.innerHTML = `
    <input id="dd-img-file-input" type="file" accept="image/*" multiple class="hidden"
      onchange="handleDeepDiveImageFiles(this.files); this.value='';" />

    <div
      ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40');"
      ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40');"
      ondrop="event.preventDefault(); this.classList.remove('border-brand-500','bg-brand-50/40'); handleDeepDiveImageFiles(event.dataTransfer?.files);"
      class="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 text-center space-y-2 transition">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onclick="document.getElementById('dd-img-file-input')?.click()"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Escolher imagem(ns)</span>
        </button>
      </div>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        Selecione uma ou várias imagens, arraste aqui ou cole com <strong>Ctrl+V</strong>.
      </p>
      <div class="flex items-center gap-2 pt-1 max-w-md mx-auto">
        <input id="dd-img-url-input" type="url" value="${escapeHtml(d.urlInput || '')}"
          placeholder="Ou cole uma URL (https://...)"
          oninput="if(APP._ddImgDraft) APP._ddImgDraft.urlInput=this.value;"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addDeepDiveImageUrl();}"
          class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
        <button type="button" onclick="addDeepDiveImageUrl()"
          class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition shrink-0">
          + URL
        </button>
      </div>
    </div>

    ${d.items.length ? `
      <div class="space-y-1.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Imagens selecionadas (${d.items.length})
        </div>
        <div class="space-y-1.5 max-h-36 overflow-y-auto pr-1">
          ${d.items.map((it, idx) => `
            <div class="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <img src="${escapeHtml(it.dataUrl)}" alt="" class="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900" />
              <input type="text" value="${escapeHtml(it.alt || '')}" placeholder="Descrição / texto alternativo"
                oninput="updateDeepDiveImageAlt(${idx}, this.value)"
                class="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
              <button type="button" onclick="removeDeepDiveImageDraftItem(${idx})" title="Remover imagem"
                class="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Posição no texto</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${[
      { id: "left", label: "Esquerda" },
      { id: "center", label: "Centro" },
      { id: "right", label: "Direita" }
    ].map(p => `
            <button type="button" onclick="setDeepDiveImageAlign('${p.id}')"
              class="px-2 py-1.5 rounded-lg text-xs font-semibold border transition ${d.align === p.id
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
              ${p.label}
            </button>
          `).join("")}
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Disposição</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" onclick="setDeepDiveImageLayout('stack')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'stack'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Empilhadas
          </button>
          <button type="button" onclick="setDeepDiveImageLayout('row')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'row'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Lado a lado
          </button>
        </div>
      </div>
    </div>

    <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tamanho ${d.layout === "row" && d.items.length > 1 ? "de cada imagem na linha" : "no texto"}</span>
        <span id="dd-img-size-label" class="text-xs font-bold tabular-nums text-brand-600 dark:text-brand-400">${d.sizePct}%</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${presets.map(pr => `
          <button type="button" onclick="setDeepDiveImageSize(${pr.val})"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${d.sizePct === pr.val
          ? 'bg-brand-600 text-white border-brand-600'
          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            ${pr.label}
          </button>
        `).join("")}
      </div>
      <input type="range" min="15" max="100" step="1" value="${d.sizePct}"
        oninput="setDeepDiveImageSize(this.value, true)"
        class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
    </div>

    <div class="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Pré-visualização</div>
      <div id="dd-img-live-preview" class="board-md text-xs text-slate-600 dark:text-slate-300">${previewInner}</div>
    </div>
  `;
}

async function insertImagesIntoDeepDiveEditor() {
  const d = APP._ddImgDraft;
  if (!d || !d.items.length) {
    showToast("Carregue pelo menos uma imagem antes de inserir.", "info");
    return;
  }

  const resolvedTags = [];
  for (const item of d.items) {
    let src = "";
    if (item.externalUrl) {
      src = item.externalUrl;
    } else if (item.dataUrl) {
      const assetId = item.id;
      try {
        await ImageStore.save(assetId, item.dataUrl, item.mime || "image/png");
      } catch (err) {
        console.warn("Aviso ao salvar imagem do aprofundamento no IndexedDB:", err);
      }
      src = `pd-asset://${assetId}`;
    }
    if (!src) continue;
    const altSafe = escapeHtml(item.alt || "Imagem");
    resolvedTags.push(`<img src="${escapeHtml(src)}" alt="${altSafe}" style="width: ${d.sizePct}%;" />`);
  }

  if (!resolvedTags.length) return;

  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");
  let snippet = "";
  if (d.layout === "row" && resolvedTags.length > 1) {
    snippet = `<div class="dd-img-row ${alignClass}">\n  ${resolvedTags.join("\n  ")}\n</div>`;
  } else {
    snippet = resolvedTags.map(tag => `<div class="dd-img-wrap ${alignClass}">${tag}</div>`).join("\n");
  }

  closeModal("dd-image-modal");
  insertTextInDeepDiveEditor(`\n\n${snippet}\n\n`);
  const previewEl = document.getElementById("dd-edit-preview");
  if (previewEl) hydrateMarkdownAssets(previewEl);
}

function bindDeepDiveImageShortcuts() {
  if (window._ddImgShortcutsBound) return;
  window._ddImgShortcutsBound = true;

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "m") {
      const imgModal = document.getElementById("dd-image-modal");
      const ddModal = document.getElementById("deep-dive-edit-modal");
      if (imgModal && !imgModal.classList.contains("hidden")) {
        e.preventDefault();
        return;
      }
      if (ddModal && !ddModal.classList.contains("hidden")) {
        e.preventDefault();
        openDeepDiveImageModal();
        return;
      }
      if (APP.activeTab === "secoes" && APP.currentPaper) {
        const anyModalOpen = Array.from(document.querySelectorAll('[id$="-modal"]')).some(el => !el.classList.contains("hidden"));
        if (anyModalOpen) return;
        e.preventDefault();
        let targetSec = null;
        let targetDd = null;
        for (const sec of (APP.currentPaper.sections || [])) {
          for (const dd of (sec.deep_dive || [])) {
            if (APP.openDeepDives?.[dd.id]) {
              targetSec = sec;
              targetDd = dd;
              break;
            }
          }
          if (targetDd) break;
        }
        if (targetSec && targetDd) {
          openDeepDiveEditModal(targetSec.id, targetDd.id);
          openDeepDiveImageModal();
        } else {
          showToast("Abra ou edite um aprofundamento para inserir imagens com Ctrl+M.", "info");
        }
      }
    }
  });

  document.addEventListener("paste", (e) => {
    const imgModal = document.getElementById("dd-image-modal");
    if (!imgModal || imgModal.classList.contains("hidden")) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items
      .filter(it => it.type && it.type.startsWith("image/"))
      .map(it => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length) {
      e.preventDefault();
      handleDeepDiveImageFiles(imgFiles);
    }
  });
}
