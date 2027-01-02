/* Salvamento automático na pasta de backup.
   De tempos em tempos, atualiza a cópia do documento aberto que já existe na pasta escolhida.
   Nunca cria uma cópia nova, e não passa por cima de uma que mudou fora daqui sem a pessoa confirmar.
   A pasta e a permissão são do FolderSync (folder-sync.js). */
(function (root) {
  "use strict";

  // O intervalo e o registro valem só neste aparelho, como a pasta: não vão no backup
  const KEY = "paperdash-backup-auto";
  const LOG = "paperdash-backup-auto-registro";
  const SHORTCUT_KEY = "paperdash-backup-shortcut";
  const OPTIONS = [0, 1, 5, 10, 30];
  const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

  function keyLabel(code, key) {
    if (code === "Space" || key === " ") return "Espaço";
    if (code?.startsWith("Key")) return code.slice(3).toUpperCase();
    if (code?.startsWith("Digit")) return code.slice(5);
    if (key && key.length === 1) return key.toUpperCase();
    return key || code || "";
  }

  function formatShortcut(sc) {
    const parts = [];
    if (sc.ctrl) parts.push("Ctrl");
    if (sc.alt) parts.push("Alt");
    if (sc.shift) parts.push("Shift");
    if (sc.meta) parts.push("Cmd");
    parts.push(keyLabel(sc.code, sc.key));
    return parts.filter(Boolean).join("+");
  }

  function isReservedShortcut(sc) {
    const k = (sc.key || "").toLowerCase();
    const onlyCtrlOrMeta = (sc.ctrl || sc.meta) && !sc.alt;
    if (onlyCtrlOrMeta && !sc.shift && (k === "t" || k === "w" || k === "n")) return true;
    if (!sc.ctrl && !sc.alt && !sc.shift && !sc.meta && k === "f5") return true;
    if (sc.alt && sc.shift && !sc.ctrl && !sc.meta && (k === "g" || k === "p")) return true;
    return false;
  }

  function shortcutFromEvent(event) {
    if (!event?.key || MODIFIER_KEYS.has(event.key)) return null;
    const sc = {
      code: event.code || "",
      key: event.key,
      ctrl: !!event.ctrlKey,
      alt: !!event.altKey,
      shift: !!event.shiftKey,
      meta: !!event.metaKey
    };
    sc.label = formatShortcut(sc);
    return sc;
  }

  function matchesShortcut(event, sc) {
    if (!event || !sc || event.repeat) return false;
    if (!!event.ctrlKey !== !!sc.ctrl || !!event.altKey !== !!sc.alt || !!event.shiftKey !== !!sc.shift || !!event.metaKey !== !!sc.meta) return false;
    if (sc.code && event.code) return event.code === sc.code;
    return !!sc.key && !!event.key && event.key.toLowerCase() === sc.key.toLowerCase();
  }

  function isTextTarget(target) {
    return !!target?.closest?.("input, textarea, select, [contenteditable=''], [contenteditable='true']");
  }

  const read = () => { try { return JSON.parse(localStorage.getItem(LOG)) || {}; } catch (_) { return {}; } };

  async function hash(text) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  // A hora da exportação muda sempre: fica fora da comparação
  const contentHash = (payload) => hash(JSON.stringify({ ...payload, exported_at: undefined }));
  const paperIdOf = (data) => data?.paper_data?.paper_id || data?.paper_id;

  const REASONS = { NotAllowedError: "sem permissão", SecurityError: "sem permissão", NotFoundError: "a pasta não foi encontrada", QuotaExceededError: "sem espaço", NoModificationAllowedError: "o arquivo está em uso" };
  const ICONS = {
    off: "M9 5v14M15 5v14",
    alert: "M12 4 2.500 20h19zM12 10v4M12 17h.01",
    folder: "M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
    lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
    info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 11v5M12 8h.01",
    check: "M5 12.500 10 17l9-10"
  };

  const AutoBackup = {
    OPTIONS,
    state: { kind: "idle" },
    lastRun: 0,
    queue: Promise.resolve(),
    warned: "",
    failKey: "",
    assigning: false,
    shortcutBox: null,

    minutes() {
      const value = Number(localStorage.getItem(KEY));
      return OPTIONS.includes(value) ? value : 0;
    },

    setMinutes(value) {
      try { localStorage.setItem(KEY, String(Number(value) || 0)); } catch (_) {}
      this.warned = "";
      if (!Number(value)) this.mark({ kind: "off" });
      this.paint();
      return this.run();
    },

    // Chamado depois de cada gravação ou leitura de um backup na pasta: esta é a versão que este aparelho conhece
    async remember(paperId, path, text) {
      try {
        let content = "";
        try { content = await contentHash(JSON.parse(text)); } catch (_) {}
        const log = read();
        log[paperId] = { path, file: await hash(text), content, at: Date.now() };
        localStorage.setItem(LOG, JSON.stringify(log));
      } catch (err) {
        console.warn("Salvamento automático: registro não guardado.", err); // no pior caso, ele volta a pedir confirmação
      }
    },

    // A cópia do documento na pasta: onde ela estava, a pasta dele na Biblioteca, a raiz e, por fim, as subpastas
    async locate(paper) {
      const name = buildPaperJsonFilename(paper);
      const names = [name, name.replace(/\.json$/i, ` (${paper.paper_id}).json`)];
      let broken = null; // cópia com o nome certo que não dá para ler
      const check = async (dir, path, fileName) => {
        try {
          const text = await (await (await dir.getFileHandle(fileName)).getFile()).text();
          const data = JSON.parse(text);
          return paperIdOf(data) === paper.paper_id ? { dir, name: fileName, path: path ? `${path}/${fileName}` : fileName, text, data } : null;
        } catch (err) {
          if (err instanceof SyntaxError) broken ||= { broken: fileName };
          if (err?.name === "NotFoundError" || err?.name === "TypeMismatchError" || err instanceof SyntaxError) return null;
          throw err;
        }
      };
      const inFolder = async (path) => {
        let dir;
        try { dir = await FolderSync.dir(path.split("/").filter(Boolean)); } catch (_) { return null; }
        for (const fileName of names) {
          const found = await check(dir, path, fileName);
          if (found) return found;
        }
        return null;
      };

      const known = read()[paper.paper_id]?.path;
      const placed = root.LibraryExplorer?.readStore().placement[paper.paper_id];
      const first = [...new Set([known ? known.slice(0, Math.max(0, known.lastIndexOf("/"))) : null, placed, ""])];
      for (const path of first) {
        if (typeof path !== "string") continue;
        const found = await inFolder(path);
        if (found) return found;
        if (broken && known) return broken; // a cópia conhecida estragou: não vale atualizar outra no lugar
      }

      const pending = [{ dir: FolderSync.handle, path: "" }];
      for (let left = 3000; pending.length && left > 0;) {
        const { dir, path } = pending.shift();
        for await (const [child, handle] of dir.entries()) {
          if (child.startsWith(".") || left-- <= 0) continue;
          if (handle.kind === "directory") pending.push({ dir: handle, path: path ? `${path}/${child}` : child });
          else if (names.includes(child)) {
            const found = await check(dir, path, child);
            if (found) return found;
          }
        }
      }
      return broken;
    },

    // Confere se há o que gravar e grava. `prepared` é o backup já montado, usado na troca de documento
    async save(paper, { force = false, prepared = null } = {}) {
      if (!root.FolderSync?.supported()) return { kind: "unsupported" };
      await FolderSync.loadHandle();
      if (!FolderSync.handle) return { kind: "nofolder" };
      const folder = FolderSync.handle.name;
      if (!(await FolderSync.allowed())) return { kind: "locked", folder };
      if (!paper) return { kind: "nopaper", folder };

      const found = await this.locate(paper);
      if (!found) return { kind: "absent", folder };
      if (found.broken) return { kind: "unreadable", folder, file: found.broken, paperId: paper.paper_id };

      const result = prepared || await buildPaperBackupPayload(paper);
      if (!result) return { kind: "nopaper", folder };
      const content = await contentHash(result.payload);
      const info = { folder, file: found.name, paperId: paper.paper_id };
      const record = read()[paper.paper_id];
      const untouched = record?.file === await hash(found.text);

      if (!force) {
        if (untouched && record.content === content) return { kind: "saved", at: record.at, ...info };
        if (!untouched) {
          // Igual ao que está aqui: não há o que perder, e a cópia passa a ser conhecida
          if (await contentHash(found.data) !== content) return { kind: "conflict", ...info };
          await this.remember(paper.paper_id, found.path, found.text);
          return { kind: "saved", ...info };
        }
      }

      const text = JSON.stringify(result.payload, null, 2);
      await FolderSync.write(found.dir, found.name, text);
      await this.remember(paper.paper_id, found.path, text);
      return { kind: "saved", wrote: true, at: Date.now(), ...info };
    },

    // Uma gravação por vez, também entre abas
    enqueue(task) {
      const locked = () => root.navigator?.locks ? root.navigator.locks.request("paperdash-backup-auto", task) : task();
      return (this.queue = this.queue.then(locked).catch((err) => console.warn("Salvamento automático:", err)));
    },

    // O ícone de Backup e arquivos no cabeçalho: verde quando grava, âmbar quando não consegue
    mark(state) {
      const button = document.getElementById("header-gdrive-btn");
      if (!button) return;
      const reason = {
        locked: "falta a permissão da pasta",
        conflict: "a cópia da pasta foi alterada fora daqui",
        unreadable: "a cópia da pasta está ilegível",
        error: state.reason
      }[state.kind];
      const key = reason ? `${state.kind}:${state.paperId || ""}:${reason}` : "";
      const label = reason ? `Backup e arquivos · não consegui salvar: ${reason}` : "Backup e arquivos";
      button.title = label;
      button.setAttribute("aria-label", label);
      if (reason) button.dataset.autosave = "fail";
      else delete button.dataset.autosave;
      // O âmbar treme só quando o problema aparece ou muda; depois fica o ponto
      const flash = reason ? (key !== this.failKey && "is-autosave-fail") : (state.wrote && "is-autosaved");
      this.failKey = key;
      if (!flash) return;
      button.classList.remove("is-autosaved", "is-autosave-fail");
      void button.offsetWidth; // sem isto, a mesma animação não recomeça
      button.classList.add(flash);
      button.querySelector("svg")?.addEventListener("animationend", () => button.classList.remove(flash), { once: true });
    },

    report(state) {
      this.state = state;
      if (state.kind !== "conflict") this.confirming = false;
      const messages = {
        locked: `Salvamento automático parado: o navegador precisa da sua permissão para a pasta "${state.folder}". Veja em Configurações › Backup.`,
        conflict: `Salvamento automático parado: a cópia "${state.file}" na pasta é diferente da conhecida. Veja em Configurações › Backup.`,
        unreadable: `Salvamento automático parado: a cópia "${state.file}" na pasta está ilegível. Veja em Configurações › Backup.`,
        error: "O salvamento automático falhou. Veja em Configurações › Backup."
      };
      const key = messages[state.kind] ? `${state.kind}:${state.paperId || ""}` : "";
      if (key && key !== this.warned) showToast(messages[state.kind], "warning");
      this.warned = key;
      this.mark(state);
      this.paint();
    },

    failed(paper, err) {
      console.warn("Salvamento automático:", err);
      this.report({ kind: "error", paperId: paper?.paper_id, folder: FolderSync.handle?.name, reason: REASONS[err?.name] || err?.name || "erro desconhecido" });
    },

    run({ force = false } = {}) {
      this.lastRun = Date.now();
      if (!this.minutes()) return Promise.resolve();
      return this.enqueue(async () => {
        // Desligado enquanto esperava a vez, ou a pessoa está salvando ou restaurando agora
        if (!this.minutes() || root.FolderSync?.busy) return;
        const paper = root.APP.currentPaper;
        if (paper && root.APP.scopeId !== paper.paper_id) return; // no meio de uma troca de documento
        try {
          this.report(await this.save(paper, { force }));
        } catch (err) {
          this.failed(paper, err);
        }
      });
    },

    // Última cópia do documento que está saindo. O backup é montado antes da troca; a gravação segue sozinha
    async beforeSwitch() {
      const paper = root.APP.currentPaper;
      if (!this.minutes() || !paper || root.APP.scopeId !== paper.paper_id || !root.FolderSync?.handle) return;
      try {
        const prepared = await buildPaperBackupPayload(paper);
        this.enqueue(async () => {
          if (!this.minutes()) return;
          try {
            const state = await this.save(paper, { prepared });
            if (state.wrote) this.mark(state);
            else if (["conflict", "locked", "unreadable"].includes(state.kind)) this.report(state);
          } catch (err) {
            this.failed(paper, err);
          }
        });
      } catch (err) {
        this.failed(paper, err);
      }
    },

    tick() {
      const minutes = this.minutes();
      if (minutes && Date.now() - this.lastRun >= minutes * 60000) this.run();
    },

    async allow() {
      await FolderSync.allow();
      return this.run();
    },

    async choose() {
      await FolderSync.choose();
      return this.run();
    },

    // Só com a confirmação da pessoa, e só para o documento de que o aviso falava
    replace() {
      this.confirming = false;
      return this.run({ force: this.state.paperId === root.APP.currentPaper?.paper_id });
    },

    askReplace(on) {
      this.confirming = on;
      this.paint();
      this.box?.querySelector(on ? ".is-outline" : ".pd-auto-state button")?.focus();
    },

    async saveNow() {
      closeModal("app-settings-modal"); // a revisão do backup abre por cima do app
      await FolderSync.saveCurrent();
      return this.run();
    },

    /* ---------- atalho de teclado para salvar na pasta ---------- */
    shortcut() {
      try {
        const raw = localStorage.getItem(SHORTCUT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object" || (!parsed.code && !parsed.key)) return null;
        return { ...parsed, label: parsed.label || formatShortcut(parsed) };
      } catch (_) {
        return null;
      }
    },

    setShortcut(sc) {
      try {
        if (!sc) localStorage.removeItem(SHORTCUT_KEY);
        else localStorage.setItem(SHORTCUT_KEY, JSON.stringify({ ...sc, label: sc.label || formatShortcut(sc) }));
      } catch (_) {}
      this.assigning = false;
      this.paintShortcut();
    },

    toggleAssignShortcut() {
      this.assigning = !this.assigning;
      this.paintShortcut();
    },

    clearShortcut() {
      this.setShortcut(null);
      showToast("Atalho de backup removido.", "info");
    },

    // Salva a cópia já existente na pasta sob demanda, mesmo com o salvamento automático por tempo desligado
    saveByShortcut() {
      return this.enqueue(async () => {
        if (root.FolderSync?.busy) {
          showToast("Já há um backup em andamento.", "info");
          return;
        }
        const paper = root.APP?.currentPaper;
        if (paper && root.APP?.scopeId !== paper.paper_id) return;
        try {
          const state = await this.save(paper, { force: false });
          this.state = state;
          if (state.kind !== "conflict") this.confirming = false;
          this.mark(state);
          this.paint();
          switch (state.kind) {
            case "saved":
              showToast(state.wrote ? `Salvo na pasta "${state.folder}".` : "Backup na pasta já está atualizado.", state.wrote ? "success" : "info");
              break;
            case "unsupported":
              showToast("Este navegador não dá acesso a pastas. Use o Chrome ou o Edge.", "warning");
              break;
            case "nofolder":
              showToast("Nenhuma pasta de backup escolhida.", "info");
              break;
            case "locked":
              showToast(`Falta permissão para gravar em "${state.folder}". Libere em Configurações › Backup.`, "warning");
              break;
            case "nopaper":
              showToast("Nenhum documento aberto para salvar.", "info");
              break;
            case "absent":
              showToast(`Este projeto ainda não tem cópia em "${state.folder}". Salve-o uma vez na pasta primeiro.`, "info");
              break;
            case "conflict":
              showToast(`A cópia "${state.file}" na pasta mudou fora daqui. Resolva em Configurações › Backup.`, "warning");
              break;
            case "unreadable":
              showToast(`A cópia "${state.file}" na pasta está ilegível.`, "warning");
              break;
            case "error":
              showToast(`Não consegui salvar na pasta: ${state.reason || "erro desconhecido"}.`, "error");
              break;
          }
          return state;
        } catch (err) {
          this.failed(paper, err);
          return null;
        }
      });
    },

    handleCaptureKeydown(event) {
      if (!this.assigning) return false;
      const modal = document.getElementById("app-settings-modal");
      if (modal && modal.classList?.contains?.("hidden")) {
        this.assigning = false;
        return false;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        this.assigning = false;
        this.paintShortcut();
        return true;
      }
      const sc = shortcutFromEvent(event);
      if (!sc) return false;
      event.preventDefault();
      event.stopImmediatePropagation?.();
      if (isReservedShortcut(sc)) {
        showToast("Esse atalho é reservado. Escolha outro.", "info");
        return true;
      }
      this.setShortcut(sc);
      showToast(`Atalho de backup definido: ${sc.label}.`, "success");
      return true;
    },

    handleShortcutKeydown(event) {
      if (this.assigning || event.defaultPrevented) return false;
      const sc = this.shortcut();
      if (!sc || !matchesShortcut(event, sc)) return false;
      // Tecla única fora de F1–F12 não interrompe quem está digitando
      const hasMod = sc.ctrl || sc.alt || sc.meta;
      const isFnKey = /^F\d{1,2}$/i.test(sc.key || "");
      if (!hasMod && !isFnKey && isTextTarget(event.target)) return false;
      event.preventDefault();
      this.saveByShortcut();
      return true;
    },

    renderShortcutSettings(box) {
      this.shortcutBox = box;
      this.assigning = false;
      this.paintShortcut();
    },

    paintShortcut() {
      const box = this.shortcutBox;
      if (!box) return;
      const sc = this.shortcut();
      const active = this.assigning;
      const btnCls = active
        ? "px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-brand-600 dark:text-brand-400 border border-brand-500 transition"
        : "px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition";
      box.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs sm:text-sm font-semibold text-slate-900 dark:text-white">Atalho para salvar na pasta</div>
            <div class="text-[11px] text-slate-500 dark:text-slate-400">Atual: <strong class="font-mono text-slate-700 dark:text-slate-200">${escapeHtml(sc ? sc.label : "Nenhum")}</strong></div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <button type="button" onclick="AutoBackup.toggleAssignShortcut()" class="${btnCls}">${active ? "Aperte o atalho… Esc cancela" : "Atribuir"}</button>
            ${sc && !active ? `<button type="button" onclick="AutoBackup.clearShortcut()" class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">Limpar</button>` : ""}
          </div>
        </div>
      `;
    },

    /* ---------- a parte da tela (Configurações › Backup) ---------- */
    renderSettings(box) {
      this.box = box;
      this.html = "";
      this.confirming = false;
      this.paint();
      this.tick();
    },

    // { kind: cor da linha, icon, text, buttons: [[rótulo, ação, contornado?]] }
    status() {
      if (!root.FolderSync?.supported()) return { kind: "warn", icon: "alert", text: "Este navegador não dá acesso a pastas. Use o Chrome ou o Edge no computador." };
      if (!this.minutes()) return { kind: "off", icon: "off", text: "Desligado. Nada é salvo sozinho." };
      const s = this.state;
      const folder = escapeHtml(s.folder || "");
      switch (s.kind) {
        case "nofolder": return { kind: "info", icon: "folder", text: "Escolha a pasta onde salvar.", buttons: [["Escolher pasta", "choose()"]] };
        case "locked": return { kind: "warn", icon: "lock", text: `O navegador pede um clique para gravar em "${folder}".`, buttons: [["Permitir acesso", "allow()"]] };
        case "nopaper": return { kind: "info", icon: "info", text: "Nenhum documento aberto." };
        case "absent": return { kind: "info", icon: "info", text: "Este documento ainda não está na pasta. Salve-o uma vez na pasta e o automático passa a atualizá-lo.", buttons: [["Salvar na pasta", "saveNow()"]] };
        case "saved": return { kind: "ok", icon: "check", text: s.at ? `Salvo às ${new Date(s.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })} em "${folder}".` : `Ligado. Salva em "${folder}" quando houver mudança.` };
        case "conflict": return this.confirming
          ? { kind: "warn", icon: "alert", text: "Substituir apaga as mudanças feitas na cópia da pasta.", buttons: [["Substituir", "replace()"], ["Cancelar", "askReplace(false)", true]] }
          : { kind: "warn", icon: "alert", text: `A cópia em "${folder}" foi alterada fora daqui. O salvamento automático deste documento está parado.`, buttons: [["Substituir pela versão daqui", "askReplace(true)"]] };
        case "unreadable": return { kind: "warn", icon: "alert", text: `A cópia "${escapeHtml(s.file || "")}" em "${folder}" está ilegível. Nada foi gravado por cima dela.`, buttons: [["Salvar na pasta", "saveNow()"]] };
        case "error": return { kind: "error", icon: "alert", text: `Não consegui salvar em "${folder}": ${escapeHtml(s.reason || "")}. Tento de novo no próximo intervalo.`, buttons: [["Tentar agora", "run()"]] };
        default: return { kind: "info", icon: "info", text: "Conferindo a pasta…" };
      }
    },

    paint() {
      const box = this.box;
      if (!box) return;
      const supported = !!root.FolderSync?.supported();
      const chosen = supported ? this.minutes() : 0;
      const { kind, icon, text, buttons = [] } = this.status();
      const html = `
        <div class="pd-auto-title" id="pd-auto-title">Salvamento automático</div>
        <div class="pd-auto-seg" role="radiogroup" aria-labelledby="pd-auto-title">
          ${OPTIONS.map((n) => `<button type="button" role="radio" data-min="${n}" aria-checked="${n === chosen}" tabindex="${n === chosen ? 0 : -1}" ${supported ? "" : "disabled"}>${n ? `${n} min` : "Desligado"}</button>`).join("")}
        </div>
        <div class="pd-auto-state" data-kind="${kind}" role="status">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>
          <p>${text}</p>
          ${buttons.map(([label, action, outline]) => `<button type="button" ${outline ? 'class="is-outline"' : ""} onclick="AutoBackup.${action}">${label}</button>`).join("")}
        </div>`;
      if (html === this.html) return; // sem mudança, não redesenha: o foco fica e o leitor de tela não repete
      this.html = html;
      const focused = box.contains(document.activeElement) ? document.activeElement.dataset.min : undefined;
      box.innerHTML = html;
      if (focused !== undefined) box.querySelector(`[data-min="${focused}"]`)?.focus();
      box.onclick = (event) => {
        const option = event.target.closest("[data-min]");
        if (option) this.setMinutes(option.dataset.min);
      };
      // As setas passam de uma opção para a outra
      box.onkeydown = (event) => {
        const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
        if (!step || !event.target.dataset.min) return;
        event.preventDefault();
        const next = OPTIONS[(OPTIONS.indexOf(Number(event.target.dataset.min)) + step + OPTIONS.length) % OPTIONS.length];
        this.setMinutes(next);
        box.querySelector(`[data-min="${next}"]`)?.focus();
      };
    }
  };

  root.AutoBackup = AutoBackup;
  root.addEventListener?.("keydown", (e) => AutoBackup.handleCaptureKeydown(e), true);
  root.addEventListener?.("keydown", (e) => AutoBackup.handleShortcutKeydown(e), false);
  root.setInterval?.(() => AutoBackup.tick(), 15000);
})(window);
