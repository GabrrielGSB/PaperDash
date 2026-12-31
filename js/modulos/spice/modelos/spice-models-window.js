/* =========================================================================
   SPICE Studio — spice-models-window.js
   A janela do Gerenciador de Modelos e Designs: pastas, ícones, busca, arrastar e
   menu de contexto. Completa window.SpiceModelsExplorer com mount(); os dados e as
   regras ficam em spice-models-explorer.js, que funciona sem esta parte.
========================================================================= */
(function (root) {
  "use strict";

  const {
    ROLE_COLORS, normalizeNameKey, compileDesignSvg, resolveModelBindings, loadTree, isDescendant, findItem,
    createFolder, createModelCode, createModelDesign, renameItem, duplicateItem, moveItem, mergeFolders, deleteItem,
    onChange, esc, clone, fmtNum, getSymbolsApi
  } = root.SpiceModelsExplorer;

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
    const onClose = typeof callbacks.onClose === "function" ? callbacks.onClose : () => { };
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
            if (item.type === "folder") return openFolder(item.id);
            if (item.type === "model_code") onOpenCodeEditor(clone(item));
            else onOpenDesignEditor(clone(item));
            if (!(ev.ctrlKey || ev.metaKey)) onClose(); // Duplo clique num arquivo fecha a janela; com Ctrl (Cmd no Mac), ela fica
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

  Object.assign(root.SpiceModelsExplorer, { mount });
})(typeof window !== "undefined" ? window : globalThis);
