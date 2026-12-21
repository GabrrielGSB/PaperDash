/* =========================================================================
   SPICE Studio — spice-examples-explorer.js
   Gerenciador de arquivos flutuante para Exemplos SPICE:
   pastas horizontais, subpastas aninhadas, arquivos SIMU, drag-and-drop,
   renomeação inline e menu de contexto (botão direito).
   Exposto em window.SpiceExamplesExplorer (e module.exports para testes).
========================================================================= */
(function (root) {
  "use strict";

  const STORAGE_KEY = "paperdash_spice_examples_fs_v1";

  const clone = (v) => JSON.parse(JSON.stringify(v));
  const genId = (prefix) => `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const esc = (s) => String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  const getTemplates = () => {
    if (root.SpiceTemplates?.getAll) return root.SpiceTemplates.getAll();
    if (typeof require === "function") {
      try { return require("./spice-templates.js").getAll(); } catch (_) { }
    }
    return [];
  };

  let memFallback = null;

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

  function normalizeFS(raw) {
    const fs = (raw && typeof raw === "object") ? raw : {};
    return {
      version: 1,
      seededTemplateIds: Array.isArray(fs.seededTemplateIds) ? fs.seededTemplateIds.slice() : [],
      folders: Array.isArray(fs.folders) ? fs.folders.slice() : [],
      files: Array.isArray(fs.files) ? fs.files.slice() : []
    };
  }

  function seedFromTemplates(fs, templates) {
    let changed = false;
    const seeded = new Set(fs.seededTemplateIds);
    const tplList = Array.isArray(templates) ? templates : [];
    for (const tpl of tplList) {
      if (!tpl || !tpl.id || seeded.has(tpl.id)) continue;
      const catName = String(tpl.category || "Geral").trim() || "Geral";
      let folder = fs.folders.find(
        f => f.parentId === null && String(f.name || "").toLowerCase() === catName.toLowerCase()
      );
      if (!folder) {
        folder = {
          id: `fld_cat_${catName.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_")}`,
          name: catName,
          parentId: null
        };
        if (fs.folders.some(f => f.id === folder.id)) folder.id = genId("fld");
        fs.folders.push(folder);
      }
      fs.files.push({
        id: `simu_${tpl.id}`,
        name: tpl.title || tpl.id,
        parentId: folder.id,
        templateId: tpl.id,
        netlist: tpl.netlist || "",
        schematic: tpl.schematic ? clone(tpl.schematic) : { components: [], wires: [] },
        stepSweep: tpl.stepSweep ? clone(tpl.stepSweep) : null,
        updatedAt: new Date().toISOString()
      });
      seeded.add(tpl.id);
      fs.seededTemplateIds.push(tpl.id);
      changed = true;
    }
    return changed;
  }

  function loadFS() {
    let parsed = null;
    try {
      const raw = readRawStorage();
      parsed = raw ? JSON.parse(raw) : null;
    } catch (_) {
      parsed = null;
    }
    const fs = normalizeFS(parsed);
    const changed = seedFromTemplates(fs, getTemplates());
    if (!parsed || changed) {
      saveFS(fs);
    }
    return fs;
  }

  function saveFS(fs) {
    const clean = normalizeFS(fs);
    writeRawStorage(JSON.stringify(clean));
    return clean;
  }

  function uniqueFolderName(fs, parentId, baseName) {
    const base = String(baseName || "Nova pasta").trim() || "Nova pasta";
    const siblings = new Set(
      fs.folders
        .filter(f => (f.parentId ?? null) === (parentId ?? null))
        .map(f => String(f.name || "").toLowerCase())
    );
    if (!siblings.has(base.toLowerCase())) return base;
    let i = 2;
    while (siblings.has(`${base} (${i})`.toLowerCase())) i++;
    return `${base} (${i})`;
  }

  function createFolder(parentId, name) {
    const fs = loadFS();
    const pid = parentId ?? null;
    if (pid !== null && !fs.folders.some(f => f.id === pid)) return null;
    const folder = {
      id: genId("fld"),
      name: uniqueFolderName(fs, pid, name || "Nova pasta"),
      parentId: pid
    };
    fs.folders.push(folder);
    saveFS(fs);
    return folder;
  }

  function saveFile(data = {}) {
    const fs = loadFS();
    const parentId = data.parentId ?? null;
    const safeParent = (parentId !== null && fs.folders.some(f => f.id === parentId)) ? parentId : null;
    const name = String(data.name || "Nova Simulação").trim() || "Nova Simulação";
    const now = new Date().toISOString();

    if (data.id) {
      const existing = fs.files.find(f => f.id === data.id);
      if (existing) {
        existing.name = name;
        existing.parentId = safeParent;
        existing.netlist = String(data.netlist || "");
        existing.schematic = data.schematic ? clone(data.schematic) : { components: [], wires: [] };
        existing.stepSweep = data.stepSweep ? clone(data.stepSweep) : null;
        existing.updatedAt = now;
        saveFS(fs);
        return existing;
      }
    }

    const file = {
      id: genId("simu"),
      name,
      parentId: safeParent,
      templateId: data.templateId || null,
      netlist: String(data.netlist || ""),
      schematic: data.schematic ? clone(data.schematic) : { components: [], wires: [] },
      stepSweep: data.stepSweep ? clone(data.stepSweep) : null,
      updatedAt: now
    };
    fs.files.push(file);
    saveFS(fs);
    return file;
  }

  function saveExampleToRoot(data = {}) {
    const fs = loadFS();
    const name = String(data.name || "Novo Exemplo").trim() || "Novo Exemplo";
    const existing = fs.files.find(
      f => f.parentId === null && String(f.name || "").trim().toLowerCase() === name.toLowerCase()
    );
    if (existing) {
      return saveFile({ ...data, id: existing.id, parentId: null, name });
    }
    return saveFile({ ...data, parentId: null, name });
  }

  function renameItem(kind, id, newName) {
    const trimmed = String(newName || "").trim();
    if (!trimmed) return false;
    const fs = loadFS();
    const list = kind === "folder" ? fs.folders : fs.files;
    const item = list.find(x => x.id === id);
    if (!item) return false;
    item.name = trimmed;
    if (kind === "file") item.updatedAt = new Date().toISOString();
    saveFS(fs);
    return true;
  }

  function isDescendantFolder(fs, candidateParentId, folderId) {
    if (!candidateParentId || !folderId) return false;
    if (candidateParentId === folderId) return true;
    const parentById = new Map(fs.folders.map(f => [f.id, f.parentId ?? null]));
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

  function moveItem(kind, id, targetFolderId) {
    const fs = loadFS();
    const destId = targetFolderId ?? null;
    if (destId !== null && !fs.folders.some(f => f.id === destId)) return false;

    if (kind === "folder") {
      const folder = fs.folders.find(f => f.id === id);
      if (!folder) return false;
      if (destId === folder.id || isDescendantFolder(fs, destId, folder.id)) return false;
      if ((folder.parentId ?? null) === destId) return false;
      folder.parentId = destId;
      saveFS(fs);
      return true;
    }

    const file = fs.files.find(f => f.id === id);
    if (!file) return false;
    if ((file.parentId ?? null) === destId) return false;
    file.parentId = destId;
    file.updatedAt = new Date().toISOString();
    saveFS(fs);
    return true;
  }

  function deleteItem(kind, id) {
    const fs = loadFS();
    if (kind === "file") {
      const idx = fs.files.findIndex(f => f.id === id);
      if (idx < 0) return false;
      fs.files.splice(idx, 1);
      saveFS(fs);
      return true;
    }
    if (kind === "folder") {
      if (!fs.folders.some(f => f.id === id)) return false;
      const toRemove = new Set([id]);
      let added = true;
      while (added) {
        added = false;
        for (const f of fs.folders) {
          if (!toRemove.has(f.id) && toRemove.has(f.parentId)) {
            toRemove.add(f.id);
            added = true;
          }
        }
      }
      fs.folders = fs.folders.filter(f => !toRemove.has(f.id));
      fs.files = fs.files.filter(f => !toRemove.has(f.parentId));
      saveFS(fs);
      return true;
    }
    return false;
  }

  function buildBreadcrumbs(fs, folderId) {
    const crumbs = [{ id: null, name: "Exemplos" }];
    if (!folderId) return crumbs;
    const byId = new Map(fs.folders.map(f => [f.id, f]));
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

  function folderSvg() {
    return `
      <svg class="spice-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
        <path d="M4 10a5 5 0 015-5h14l6 6h26a5 5 0 015 5v26a6 6 0 01-6 6H10a6 6 0 01-6-6V10z" fill="#65a30d"/>
        <path d="M4 17a5 5 0 015-5h46a5 5 0 015 5v25a6 6 0 01-6 6H10a6 6 0 01-6-6V17z" fill="#84cc16"/>
        <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
        <path d="M23 27h18M23 32h14M23 37h10" stroke="#365314" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>
      </svg>`;
  }

  function simuFileSvg() {
    return `
      <svg class="spice-ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">
        <path d="M10 4h24l14 14v38a4 4 0 01-4 4H10a4 4 0 01-4-4V8a4 4 0 014-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="M34 4v10a4 4 0 004 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>
        <rect x="10" y="29" width="36" height="17" rx="4" fill="#4f46e5"/>
        <text x="28" y="41" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="11.5" font-weight="800" letter-spacing="0.6">SIMU</text>
      </svg>`;
  }

  function mount(container, callbacks = {}) {
    if (!container) return null;
    const onLoadExample = typeof callbacks.onLoadExample === "function" ? callbacks.onLoadExample : () => { };
    const onStartNewSimulation = typeof callbacks.onStartNewSimulation === "function" ? callbacks.onStartNewSimulation : () => { };

    let currentFolderId = null;
    let selected = null; // { kind: "folder"|"file", id }
    let renaming = null; // { kind: "folder"|"file", id }
    let dragging = null; // { kind: "folder"|"file", id }
    let folderOpenGuardUntil = 0;

    container.innerHTML = `
      <div class="spice-ex-shell" tabindex="0">
        <div class="spice-ex-nav">
          <button type="button" class="spice-ex-back-btn" data-role="back" title="Voltar" aria-label="Voltar">←</button>
          <div class="spice-ex-crumbs" data-role="crumbs"></div>
        </div>
        <div class="spice-ex-grid" data-role="grid"></div>
      </div>
    `;

    const shellEl = container.querySelector(".spice-ex-shell");
    const backBtn = container.querySelector('[data-role="back"]');
    const crumbsEl = container.querySelector('[data-role="crumbs"]');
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
          : `<button type="button" class="spice-ex-ctx-btn${it.danger ? " is-danger" : ""}" data-idx="${idx}">${esc(it.label)}</button>`
      )).join("");
      ctxMenu.querySelectorAll(".spice-ex-ctx-btn").forEach(btn => {
        btn.onclick = (ev) => {
          ev.stopPropagation();
          const it = items[Number(btn.dataset.idx)];
          closeCtxMenu();
          if (it?.onClick) it.onClick();
        };
      });
      ctxMenu.classList.remove("hidden");
      const mw = ctxMenu.offsetWidth || 180;
      const mh = ctxMenu.offsetHeight || 120;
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

    function openFolder(folderId) {
      closeCtxMenu();
      const fs = loadFS();
      if (folderId !== null && !fs.folders.some(f => f.id === folderId)) folderId = null;
      currentFolderId = folderId;
      selected = null;
      renaming = null;
      folderOpenGuardUntil = Date.now() + 220;
      render();
    }

    function startRename(kind, id) {
      selected = { kind, id };
      renaming = { kind, id };
      render();
    }

    function bindDropTarget(el, targetFolderId) {
      el.addEventListener("dragover", (ev) => {
        if (!dragging) return;
        const fs = loadFS();
        if (dragging.kind === "folder" && (dragging.id === targetFolderId || isDescendantFolder(fs, targetFolderId, dragging.id))) {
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
        if (!dragging) return;
        const { kind, id } = dragging;
        dragging = null;
        if (moveItem(kind, id, targetFolderId)) {
          selected = null;
          render();
        }
      });
    }

    function render() {
      const fs = loadFS();
      if (currentFolderId !== null && !fs.folders.some(f => f.id === currentFolderId)) {
        currentFolderId = null;
      }

      const crumbs = buildBreadcrumbs(fs, currentFolderId);
      backBtn.disabled = crumbs.length <= 1;
      backBtn.onclick = () => {
        if (crumbs.length > 1) {
          openFolder(crumbs[crumbs.length - 2].id);
        }
      };

      crumbsEl.innerHTML = crumbs.map((c, idx) => `
        ${idx > 0 ? `<span class="spice-ex-crumb-sep">›</span>` : ""}
        <button type="button" class="spice-ex-crumb${idx === crumbs.length - 1 ? " is-current" : ""}" data-crumb-idx="${idx}">${esc(c.name)}</button>
      `).join("");
      crumbsEl.querySelectorAll(".spice-ex-crumb").forEach(btn => {
        const idx = Number(btn.dataset.crumbIdx);
        const targetId = crumbs[idx].id;
        btn.onclick = () => {
          if (idx !== crumbs.length - 1) openFolder(targetId);
        };
        if (idx !== crumbs.length - 1) {
          bindDropTarget(btn, targetId);
        }
      });

      const subFolders = fs.folders
        .filter(f => (f.parentId ?? null) === currentFolderId)
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR", { sensitivity: "base" }));
      const files = fs.files
        .filter(f => (f.parentId ?? null) === currentFolderId)
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "pt-BR", { sensitivity: "base" }));

      gridEl.innerHTML = "";
      if (!subFolders.length && !files.length) {
        const empty = document.createElement("div");
        empty.className = "spice-ex-empty";
        empty.textContent = "Pasta vazia. Clique com o botão direito para criar uma nova pasta ou simulação.";
        gridEl.appendChild(empty);
        return;
      }

      const makeTile = (kind, item) => {
        const tile = document.createElement("div");
        const isSel = selected && selected.kind === kind && selected.id === item.id;
        const isRen = renaming && renaming.kind === kind && renaming.id === item.id;
        tile.className = `spice-ex-tile${isSel ? " is-selected" : ""}`;
        tile.draggable = !isRen;
        tile.dataset.kind = kind;
        tile.dataset.id = item.id;
        tile.title = kind === "folder" ? item.name : `${item.name} (duplo clique para abrir)`;

        tile.innerHTML = `
          <div class="spice-ex-icon">${kind === "folder" ? folderSvg() : simuFileSvg()}</div>
          ${isRen
            ? `<input type="text" class="spice-ex-rename-inp" value="${esc(item.name)}" aria-label="Renomear ${esc(item.name)}" />`
            : `<div class="spice-ex-label">${esc(item.name)}</div>`}
        `;

        if (isRen) {
          const inp = tile.querySelector(".spice-ex-rename-inp");
          let finished = false;
          const finish = (commit) => {
            if (finished) return;
            finished = true;
            renaming = null;
            if (commit) renameItem(kind, item.id, inp.value);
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
          setTimeout(() => {
            inp.focus();
            inp.select();
          }, 0);
        } else {
          tile.addEventListener("click", (ev) => {
            ev.stopPropagation();
            closeCtxMenu();
            if (Date.now() < folderOpenGuardUntil) return;
            selected = { kind, id: item.id };
            if (kind === "folder") {
              openFolder(item.id);
              return;
            }
            render();
          });

          if (kind === "file") {
            tile.addEventListener("dblclick", (ev) => {
              ev.stopPropagation();
              closeCtxMenu();
              if (Date.now() < folderOpenGuardUntil) return;
              onLoadExample(clone(item));
            });
          }

          tile.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            selected = { kind, id: item.id };
            render();
            openCtxMenu(ev.clientX, ev.clientY, [
              {
                label: kind === "folder" ? "Abrir pasta" : "Abrir simulação",
                onClick: () => {
                  if (kind === "folder") openFolder(item.id);
                  else onLoadExample(clone(item));
                }
              },
              {
                label: "Renomear",
                onClick: () => startRename(kind, item.id)
              },
              { sep: true },
              {
                label: "Excluir",
                danger: true,
                onClick: () => {
                  const ok = deleteItem(kind, item.id);
                  if (selected?.id === item.id) selected = null;
                  render();
                  if (ok && typeof root.showToast === "function") {
                    root.showToast(
                      kind === "folder" ? `Pasta "${item.name}" excluída.` : `Exemplo "${item.name}" excluído.`,
                      "info"
                    );
                  }
                }
              }
            ]);
          });

          tile.addEventListener("dragstart", (ev) => {
            dragging = { kind, id: item.id };
            tile.classList.add("is-dragging");
            ev.dataTransfer.effectAllowed = "move";
            try { ev.dataTransfer.setData("text/plain", `${kind}:${item.id}`); } catch (_) { }
          });
          tile.addEventListener("dragend", () => {
            dragging = null;
            tile.classList.remove("is-dragging");
            container.querySelectorAll(".is-drop-target").forEach(el => el.classList.remove("is-drop-target"));
          });

          if (kind === "folder") {
            bindDropTarget(tile, item.id);
          }
        }

        return tile;
      };

      for (const f of subFolders) gridEl.appendChild(makeTile("folder", f));
      for (const fl of files) gridEl.appendChild(makeTile("file", fl));
    }

    gridEl.addEventListener("click", () => {
      closeCtxMenu();
      if (selected) {
        selected = null;
        render();
      }
    });

    gridEl.addEventListener("contextmenu", (ev) => {
      if (ev.target.closest?.(".spice-ex-tile")) return;
      ev.preventDefault();
      ev.stopPropagation();
      openCtxMenu(ev.clientX, ev.clientY, [
        {
          label: "Nova simulação",
          onClick: () => onStartNewSimulation(currentFolderId)
        },
        {
          label: "Nova pasta",
          onClick: () => {
            const created = createFolder(currentFolderId, "Nova pasta");
            if (created) {
              selected = { kind: "folder", id: created.id };
              renaming = { kind: "folder", id: created.id };
              render();
            }
          }
        }
      ]);
    });

    shellEl.addEventListener("keydown", (ev) => {
      if (renaming) return;
      if (ev.key === "F2" && selected) {
        ev.preventDefault();
        startRename(selected.kind, selected.id);
      } else if (ev.key === "Delete" && selected) {
        ev.preventDefault();
        const { kind, id } = selected;
        const fs = loadFS();
        const list = kind === "folder" ? fs.folders : fs.files;
        const item = list.find(x => x.id === id);
        if (deleteItem(kind, id)) {
          selected = null;
          render();
          if (item && typeof root.showToast === "function") {
            root.showToast(
              kind === "folder" ? `Pasta "${item.name}" excluída.` : `Exemplo "${item.name}" excluído.`,
              "info"
            );
          }
        }
      } else if (ev.key === "Escape") {
        closeCtxMenu();
      } else if (ev.key === "Backspace" && currentFolderId !== null) {
        ev.preventDefault();
        const fs = loadFS();
        const crumbs = buildBreadcrumbs(fs, currentFolderId);
        if (crumbs.length > 1) openFolder(crumbs[crumbs.length - 2].id);
      }
    });

    render();

    return {
      render,
      openFolder,
      getCurrentFolderId: () => currentFolderId,
      saveExampleToRoot: (data) => {
        const saved = saveExampleToRoot(data);
        render();
        return saved;
      },
      saveExampleInFolder: (folderId, data) => {
        const saved = saveFile({ ...data, parentId: folderId ?? null });
        render();
        return saved;
      },
      destroy: () => {
        closeCtxMenu();
        ctxMenu.remove();
        document.removeEventListener("pointerdown", onGlobalPointerDown, true);
        container.innerHTML = "";
      }
    };
  }

  const api = {
    STORAGE_KEY,
    loadFS,
    saveFS,
    createFolder,
    saveFile,
    saveExampleToRoot,
    renameItem,
    moveItem,
    deleteItem,
    isDescendantFolder,
    mount
  };
  root.SpiceExamplesExplorer = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
