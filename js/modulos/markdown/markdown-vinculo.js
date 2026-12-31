/* O documento vinculado a um arquivo do computador: conferir se o arquivo mudou, atualizar, resolver conflito, a etiqueta e o painel.
   O arquivo é só lido, nunca escrito. A leitura fica em LinkedFile (js/componentes/arquivo-vinculado.js).
   No documento: vinculo = { id, nome, auto, base (resumo do último texto lido), lidoEm }. */
(function () {
  const { esc, createDoc } = window.MarkdownStudioBase;

  const CHECK_EVERY = 4000;
  const IMPORT_TYPES = { accept: [".md", ".markdown", ".txt"] };
  const LINK_PATH = '<path d="M10 14a4.5 4.5 0 0 0 6.4.1l3-3a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2M14 10a4.5 4.5 0 0 0-6.4-.1l-3 3a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/>';

  const linkSvg = (broken) => `<svg class="md-studio-link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${LINK_PATH}${broken ? '<path d="M4 4l16 16"/>' : ""}</svg>`;
  const supported = () => !!window.LinkedFile?.supported();
  const hashOf = (text) => window.LinkedFile.hash(text || "");
  const toast = (msg, type) => { if (typeof showToast === "function") showToast(msg, type); };
  const lineCount = (text) => String(text || "").split("\n").length;

  // O que fazer com o que está no app e o que veio do arquivo. `base` é o resumo do último texto lido.
  function decideLink({ content, file, base, auto }, hash) {
    if (content === file) return "igual";
    if (hash(file) === base) return "editado";
    if (hash(content) === base) return auto ? "aplicar" : "ha-nova";
    return "conflito";
  }
  window.MarkdownStudioBase.decideLink = decideLink;

  // Classe de cor, texto da linha de estado e botão principal de cada estado
  const STATES = {
    ok: { tone: "ok", label: "Atualizado", act: "refresh", button: "Atualizar agora" },
    editado: { tone: "edited", label: "Você editou aqui. O arquivo não mudou.", act: "refresh", button: "Atualizar agora" },
    "ha-nova": { tone: "new", label: "O arquivo mudou.", act: "refresh", button: "Atualizar agora" },
    permissao: { tone: "warn", label: "O navegador pede um clique para ler o arquivo de novo.", act: "allow", button: "Liberar acesso" },
    sumiu: { tone: "error", label: "Arquivo movido, renomeado ou sem acesso.", act: "pick", button: "Escolher o arquivo…" },
    "outro-computador": { tone: "error", label: "Este vínculo é de outro computador. Escolha o arquivo de novo.", act: "pick", button: "Escolher o arquivo…" },
    conflito: { tone: "warn", label: "Mudou aqui e no arquivo.", act: "resolve", button: "Resolver…" }
  };

  Object.assign(window.MarkdownStudioParts ||= {}, {
    /* ---------- conferir e atualizar ---------- */

    linkInfo(docId) {
      this._link ||= {};
      return this._link[docId] ||= { status: "", checkedAt: 0, busy: false };
    },

    linkStillThere(state, doc, linkId) {
      return state === this.state && state.docs.includes(doc) && doc.vinculo?.id === linkId;
    },

    async checkLink(doc, { manual = false } = {}) {
      if (!doc?.vinculo || !supported()) return;
      const info = this.linkInfo(doc.id);
      if (info.busy || this._linkDialog) return;
      info.busy = true;
      const state = this.state, linkId = doc.vinculo.id;
      if (manual) this.setLinkSpinning(true);
      try {
        const read = await window.LinkedFile.read(linkId);
        if (!this.linkStillThere(state, doc, linkId)) return;
        const before = info.status, name = doc.vinculo.nome;
        if (read.status !== "ok") {
          info.status = read.status === "permissao" ? "permissao" : read.status === "sem-vinculo" ? "outro-computador" : "sumiu";
          if (info.status === "sumiu" && before !== "sumiu") toast(`${name} não foi encontrado. Mantive o último conteúdo.`, "warning");
          return;
        }
        info.checkedAt = Date.now();
        info.file = read;
        const what = decideLink({ content: doc.content || "", file: read.text, base: doc.vinculo.base, auto: doc.vinculo.auto !== false }, hashOf);
        doc.vinculo.lidoEm = info.checkedAt;
        if (what === "aplicar" || (manual && what === "ha-nova")) {
          this.applyFileText(doc, read.text);
          info.status = "ok";
          toast(`Atualizado a partir de ${name}.`, "success");
        } else if (what === "igual") {
          const base = hashOf(read.text);
          if (doc.vinculo.base !== base) {
            doc.vinculo.base = base;
            this.saveNow();
          }
          info.status = "ok";
        } else {
          info.status = what;
          if (what === "conflito" && before !== "conflito") toast(`${name} mudou aqui e no arquivo. Toque em "Conflito" para escolher.`, "warning");
        }
      } catch (err) {
        console.warn("Aviso ao ler o arquivo vinculado:", err);
      } finally {
        info.busy = false;
        if (manual) this.setLinkSpinning(false);
        this.refreshLinkUi();
      }
    },

    checkActiveLink() {
      if (typeof APP !== "undefined" && APP.activeTab !== "markdown") return;
      if (document.visibilityState === "hidden") return;
      this.checkLink(this.getActiveDoc());
    },

    // Troca o texto do documento pelo do arquivo sem redesenhar a tela
    applyFileText(doc, text) {
      doc.content = text;
      doc.updatedAt = Date.now();
      doc.vinculo.base = hashOf(text);
      doc.vinculo.lidoEm = Date.now();
      this.saveNow();
      if (doc !== this.getActiveDoc()) return;
      const ta = document.getElementById("md-studio-textarea");
      if (ta) {
        const { selectionStart, selectionEnd, scrollTop, scrollLeft } = ta;
        ta.value = text;
        ta.setSelectionRange(Math.min(selectionStart, text.length), Math.min(selectionEnd, text.length));
        if (typeof syncTypingRiseMirror === "function") syncTypingRiseMirror(ta, true);
        this.renderGutter(text);
        ta.scrollTop = scrollTop;
        ta.scrollLeft = scrollLeft;
        this.updateCursorStats(ta);
        if (this.findOpen) this.updateFindMatches();
      }
      this.renderToc();
      const pv = document.getElementById("md-studio-preview");
      if (pv) {
        const top = pv.scrollTop;
        Promise.resolve(this.renderPreview()).then(() => { pv.scrollTop = top; });
      }
      ["md-studio-editor-pane", "md-studio-preview-pane"].forEach(id => {
        const pane = document.getElementById(id);
        if (!pane) return;
        pane.classList.remove("md-studio-link-flash");
        void pane.offsetWidth; // recomeça a animação
        pane.classList.add("md-studio-link-flash");
      });
    },

    async allowLink(doc) {
      if (!doc?.vinculo || !supported()) return;
      if (!(await window.LinkedFile.allow(doc.vinculo.id))) return;
      await this.checkLink(doc);
      // Um clique vale para os outros vinculados que o navegador já liberar junto
      for (const other of this.state.docs) {
        if (other !== doc && other.vinculo && this.linkInfo(other.id).status === "permissao") await this.checkLink(other);
      }
    },

    /* ---------- vincular, trocar e desvincular ---------- */

    // Apaga a leitura guardada se nenhum documento a usa mais
    forgetLink(linkId) {
      if (!linkId || this.state.docs.some(d => d.vinculo?.id === linkId)) return;
      window.LinkedFile?.unlink(linkId);
    },

    async linkDoc(doc) {
      if (!doc || !supported()) return;
      const state = this.state;
      try {
        const picked = await window.LinkedFile.pick(IMPORT_TYPES);
        if (!picked) return;
        const read = await window.LinkedFile.read(picked.id);
        if (read.status !== "ok" || state !== this.state || !state.docs.includes(doc)) {
          window.LinkedFile.unlink(picked.id);
          if (read.status !== "ok") toast("Não foi possível ler o arquivo.", "error");
          return;
        }
        let choice = "file";
        if ((doc.content || "") !== read.text) {
          choice = await this.askVersion(doc, picked.name, read, {
            title: "O arquivo é diferente do documento",
            text: `“${doc.title}” e o arquivo ${picked.name} têm conteúdos diferentes.`,
            cancel: "Cancelar"
          });
          if (!choice || !state.docs.includes(doc)) {
            window.LinkedFile.unlink(picked.id);
            return;
          }
        }
        const oldId = doc.vinculo?.id;
        doc.vinculo = { id: picked.id, nome: picked.name, auto: doc.vinculo?.auto !== false, base: hashOf(read.text), lidoEm: Date.now() };
        this.linkInfo(doc.id).checkedAt = Date.now();
        this.useVersion(doc, choice, read.text);
        this.forgetLink(oldId);
        toast(`Vinculado a ${picked.name}.`, "success");
      } catch (err) {
        console.warn("Aviso ao vincular o arquivo:", err);
        toast("Não foi possível vincular o arquivo.", "error");
      }
    },

    unlinkDoc(doc) {
      if (!doc?.vinculo) return;
      const linkId = doc.vinculo.id;
      delete doc.vinculo;
      delete this.linkInfo(doc.id).file;
      this.linkInfo(doc.id).status = "";
      this.forgetLink(linkId);
      this.saveNow();
      this.closeLinkPanel();
      this.refreshLinkUi();
      toast("Vínculo removido.", "info");
    },

    toggleLinkAuto(doc) {
      if (!doc?.vinculo) return;
      doc.vinculo.auto = doc.vinculo.auto === false;
      this.saveNow();
      this.refreshLinkUi();
      if (doc.vinculo.auto) this.checkLink(doc);
    },

    /* ---------- conflito ---------- */

    // "both" guarda a versão daqui em uma cópia; "file" usa a do arquivo; "here" mantém a daqui
    useVersion(doc, choice, fileText) {
      if (choice === "here") {
        doc.vinculo.base = hashOf(fileText);
        this.linkInfo(doc.id).status = (doc.content || "") === fileText ? "ok" : "editado";
        this.saveNow();
      } else {
        if (choice === "both") {
          const parentId = doc.parentId ?? null;
          const name = this.uniqueItemName("doc", parentId, `${this.stripMdExt(doc.title)} (versão daqui)`);
          this.state.docs.push(createDoc(`${name}.md`, doc.content || "", parentId));
        }
        this.applyFileText(doc, fileText);
        this.linkInfo(doc.id).status = "ok";
      }
      this.refreshLinkUi();
      if (this.explorer.open) this.renderExplorer();
    },

    // "Atualizar agora" e "Resolver…": se há edição daqui em jogo, pergunta antes
    async refreshLink(doc) {
      if (!doc?.vinculo) return;
      await this.checkLink(doc, { manual: true });
      const info = this.linkInfo(doc.id);
      if (info.status !== "conflito" && info.status !== "editado") return;
      const state = this.state, linkId = doc.vinculo.id, read = info.file, name = doc.vinculo.nome;
      const choice = await this.askVersion(doc, name, read, {
        title: "Qual versão manter?",
        text: info.status === "conflito"
          ? `“${doc.title}” foi editado aqui e o arquivo ${name} também mudou.`
          : `“${doc.title}” foi editado aqui. Usar o arquivo ${name} desfaz essa edição.`,
        cancel: "Decidir depois"
      });
      if (choice && this.linkStillThere(state, doc, linkId)) this.useVersion(doc, choice, read.text);
    },

    askVersion(doc, name, read, { title, text, cancel }) {
      this.closeLinkPanel();
      const back = document.activeElement;
      return new Promise(resolve => {
        const overlay = document.createElement("div");
        overlay.className = "md-studio-link-overlay";
        overlay.innerHTML = `
          <div class="md-studio-link-dialog" role="dialog" aria-modal="true" aria-labelledby="md-studio-link-dialog-title">
            <h2 id="md-studio-link-dialog-title">${esc(title)}</h2>
            <p>${esc(text)}</p>
            <p class="md-studio-link-compare">Aqui: editado ${esc(this.formatDate(doc.updatedAt))} · ${lineCount(doc.content)} linhas<br>
              Arquivo: salvo ${esc(this.formatDate(read.lastModified))} · ${lineCount(read.text)} linhas</p>
            <button type="button" class="md-studio-link-main" data-choice="both">Guardar as duas</button>
            <button type="button" class="md-studio-link-second is-danger" data-choice="file">Usar a do arquivo</button>
            <span class="md-studio-link-note">Descarta o que você editou aqui.</span>
            <button type="button" class="md-studio-link-second" data-choice="here">Manter a minha</button>
            <button type="button" class="md-studio-link-later" data-choice="">${esc(cancel)}</button>
          </div>`;
        const close = (choice) => {
          this._linkDialog = null;
          overlay.remove();
          back?.focus?.({ preventScroll: true });
          resolve(choice || null);
        };
        overlay.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-choice]");
          if (btn) close(btn.dataset.choice);
        });
        overlay.addEventListener("keydown", (ev) => {
          ev.stopPropagation();
          if (ev.key === "Escape") return close(null);
          if (ev.key !== "Tab") return;
          const items = [...overlay.querySelectorAll("button")];
          const next = (items.indexOf(document.activeElement) + (ev.shiftKey ? -1 : 1) + items.length) % items.length;
          ev.preventDefault();
          items[next].focus();
        });
        this._linkDialog = () => close(null);
        document.body.appendChild(overlay);
        overlay.querySelector("[data-choice='both']").focus();
      });
    },

    /* ---------- importar ---------- */

    // No Chrome e no Edge o importado já sai vinculado; devolve false para usar o campo de arquivo comum
    async importLinked() {
      const state = this.state;
      const folderId = this.explorer.currentFolderId ?? null;
      const picked = await window.LinkedFile.pickMany(IMPORT_TYPES);
      const names = [];
      for (const item of picked) {
        const read = await window.LinkedFile.read(item.id);
        if (read.status !== "ok" || state !== this.state) {
          window.LinkedFile.unlink(item.id);
          continue;
        }
        const title = this.uniqueItemName("doc", folderId, this.stripMdExt(item.name.replace(/\.txt$/i, "")));
        const doc = createDoc(`${title}.md`, read.text, folderId);
        doc.vinculo = { id: item.id, nome: item.name, auto: true, base: hashOf(read.text), lidoEm: Date.now() };
        this.linkInfo(doc.id).checkedAt = Date.now();
        this.linkInfo(doc.id).status = "ok";
        state.docs.unshift(doc);
        state.activeDocId = doc.id;
        names.push(item.name);
      }
      if (names.length) {
        this.saveNow();
        this.renderWorkspace();
        toast(names.length === 1 ? `Importado e vinculado a ${names[0]}.` : `${names.length} arquivos importados e vinculados.`, "success");
      }
    },

    /* ---------- etiqueta, painel e marca na janela de arquivos ---------- */

    linkStatus(doc) {
      if (!doc?.vinculo) return "";
      return supported() ? this.linkInfo(doc.id).status || "ok" : "sem-suporte";
    },

    linkButtonParts(doc) {
      if (!doc?.vinculo) return { html: ".md", tone: "none", label: "Arquivo Markdown" };
      const status = this.linkStatus(doc), name = doc.vinculo.nome;
      const state = STATES[status];
      const tone = state ? state.tone : "off";
      const text = status === "permissao" ? "Liberar acesso" : status === "conflito" ? "Conflito" : name;
      const broken = tone === "error" || tone === "off";
      return {
        tone,
        label: `Vinculado a ${name}: ${state ? state.label : "este navegador não acompanha o arquivo"}`,
        html: `${linkSvg(broken)}<span class="md-studio-link-name">${esc(text)}</span><span class="md-studio-link-short" aria-hidden="true">.md</span>`
      };
    },

    refreshLinkUi() {
      const btn = document.getElementById("md-studio-link-btn");
      if (btn) {
        const { html, tone, label } = this.linkButtonParts(this.getActiveDoc());
        if (btn.innerHTML !== html) btn.innerHTML = html;
        btn.dataset.tone = tone;
        btn.title = label;
        btn.setAttribute("aria-label", label);
      }
      this.renderLinkPanel();
      // A janela de arquivos só é redesenhada quando algum selo muda
      const marks = this.state.docs.filter(d => d.vinculo).map(d => `${d.id}:${this.linkStatus(d)}`).join();
      if (marks !== this._linkMarks) {
        this._linkMarks = marks;
        if (this.explorer.open && !this.explorer.renaming) this.renderExplorer();
      }
    },

    setLinkSpinning(on) {
      document.getElementById("md-studio-link-panel")?.classList.toggle("is-checking", on);
    },

    onLinkButton(ev) {
      ev.stopPropagation();
      const doc = this.getActiveDoc();
      if (this.linkStatus(doc) === "permissao") return this.allowLink(doc);
      const panel = document.getElementById("md-studio-link-panel");
      if (!panel) return;
      if (!panel.hidden) return this.closeLinkPanel();
      this.closeConfigMenu();
      this.closeExportMenu();
      panel.hidden = false;
      panel.dataset.html = "";
      this.renderLinkPanel();
      const rect = ev.currentTarget.getBoundingClientRect();
      const width = panel.offsetWidth || 300;
      panel.style.left = `${Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2))}px`;
      panel.style.top = `${rect.bottom + 6}px`;
      ev.currentTarget.setAttribute("aria-expanded", "true");
      panel.querySelector("button")?.focus({ preventScroll: true });
    },

    closeLinkPanel(restoreFocus = false) {
      const panel = document.getElementById("md-studio-link-panel");
      if (!panel || panel.hidden) return;
      panel.hidden = true;
      const btn = document.getElementById("md-studio-link-btn");
      btn?.setAttribute("aria-expanded", "false");
      if (restoreFocus) btn?.focus({ preventScroll: true });
    },

    linkPanelHtml(doc) {
      const noSupport = "Acompanhar um arquivo do computador funciona apenas no Chrome e no Edge para computador. Para atualizar aqui, importe o arquivo de novo.";
      const item = (act, label, desc, extra = "") => `<button type="button" data-link-act="${act}" class="md-studio-config-item" ${extra}>
        <span class="md-studio-config-text"><span class="md-studio-config-name">${label}</span>${desc ? `<span class="md-studio-config-desc">${desc}</span>` : ""}</span>${act === "auto" ? '<span class="md-studio-switch" aria-hidden="true"></span>' : ""}</button>`;
      const main = (act, label) => `<button type="button" class="md-studio-link-main" data-link-act="${act}">${label}</button>`;
      const foot = `<div class="md-studio-link-foot">O PaperDash só lê o arquivo, nunca escreve nele.</div>`;

      if (!doc?.vinculo) {
        return `<div class="md-studio-config-head">Arquivo</div>` + (supported()
          ? `<div class="md-studio-link-text">Vincule para este documento acompanhar um arquivo do computador.</div>${main("pick", "Vincular a um arquivo…")}${foot}`
          : `<div class="md-studio-link-text">${noSupport}</div>`);
      }

      const head = `<div class="md-studio-config-head">Arquivo vinculado</div><div class="md-studio-link-file">${esc(doc.vinculo.nome)}</div>`;
      if (!supported()) {
        return `${head}<div class="md-studio-link-text">${noSupport}</div><div class="md-studio-menu-sep"></div>${item("unlink", "Desvincular", "O documento continua aqui; deixa de acompanhar o arquivo.")}`;
      }

      const status = this.linkStatus(doc), state = STATES[status], info = this.linkInfo(doc.id);
      let line = state.label;
      if (status === "ok" && info.checkedAt) line += ` · conferido às ${new Date(info.checkedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
      if (status === "sumiu" && doc.vinculo.lidoEm) line += ` Este é o último conteúdo lido (${this.formatDate(doc.vinculo.lidoEm)}).`;
      const auto = doc.vinculo.auto !== false;
      return `${head}
        <div class="md-studio-link-status" data-tone="${state.tone}" aria-live="polite">${esc(line)}</div>
        ${main(state.act, state.button)}
        ${status === "sumiu" ? `<button type="button" class="md-studio-link-second" data-link-act="refresh">Tentar de novo</button>` : ""}
        <div class="md-studio-menu-sep"></div>
        ${item("auto", "Atualizar automaticamente", "Quando o arquivo mudar, o documento muda junto.", `role="switch" aria-checked="${auto}" data-on="${auto}"`)}
        ${item("pick", "Trocar arquivo…", "")}
        ${item("unlink", "Desvincular", "O documento continua aqui; deixa de acompanhar o arquivo.")}
        ${foot}`;
    },

    renderLinkPanel() {
      const panel = document.getElementById("md-studio-link-panel");
      if (!panel || panel.hidden) return;
      const html = this.linkPanelHtml(this.getActiveDoc());
      if (panel.dataset.html === html) return;
      panel.dataset.html = html;
      const focused = panel.contains(document.activeElement) ? document.activeElement.dataset.linkAct : null;
      panel.innerHTML = html;
      panel.querySelector('[data-link-act="auto"][data-on="true"]')?.classList.add("on");
      if (focused) panel.querySelector(`[data-link-act="${focused}"]`)?.focus({ preventScroll: true });
    },

    onLinkAction(ev) {
      ev.stopPropagation();
      const act = ev.target.closest("[data-link-act]")?.dataset.linkAct;
      const doc = this.getActiveDoc();
      if (act === "pick") this.linkDoc(doc);
      else if (act === "allow") this.allowLink(doc);
      else if (act === "refresh" || act === "resolve") this.refreshLink(doc);
      else if (act === "auto") this.toggleLinkAuto(doc);
      else if (act === "unlink") this.unlinkDoc(doc);
    },

    // Selo no ícone do documento, na janela de arquivos
    linkBadgeHtml(doc) {
      if (!doc.vinculo) return "";
      const tone = STATES[this.linkStatus(doc)]?.tone;
      const shown = tone === "warn" || tone === "error" ? tone : "none";
      return `<span class="md-studio-link-badge" data-tone="${shown}">${linkSvg(shown === "error" || !tone)}</span>`;
    },

    linkMenuItems(doc) {
      if (!doc || !supported()) return [];
      if (!doc.vinculo) return [{ label: "Vincular a um arquivo…", onClick: () => this.linkDoc(doc) }];
      return [
        { label: "Atualizar agora", onClick: () => { this.selectDoc(doc.id); this.refreshLink(doc); } },
        { label: "Desvincular", onClick: () => { this.unlinkDoc(doc); this.renderExplorer(); } }
      ];
    },

    // Chamada depois de desenhar a tela: liga os avisos uma vez e confere o documento aberto
    attachLink() {
      const panel = document.getElementById("md-studio-link-panel");
      if (panel) panel.addEventListener("click", (ev) => this.onLinkAction(ev));
      if (!this._linkListening) {
        this._linkListening = true;
        window.addEventListener("focus", () => this.checkActiveLink());
        document.addEventListener("visibilitychange", () => this.checkActiveLink());
        document.addEventListener("click", (ev) => {
          if (!ev.target.closest?.("#md-studio-link-panel, #md-studio-link-btn")) this.closeLinkPanel();
        });
        document.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape") this.closeLinkPanel(true);
        });
        setInterval(() => this.checkActiveLink(), CHECK_EVERY);
      }
      this.refreshLinkUi();
      this.checkActiveLink();
    }
  });
})();
