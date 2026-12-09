/* =========================================================================
   11. INTEGRAÇÃO GOOGLE DRIVE (OAUTH 2.0 + PASTA PaperDash/)
========================================================================= */
const GDriveSync = {
  DEFAULT_CLIENT_ID: "",
  CLIENT_ID_STORAGE_KEY: "paperdash-gdrive-client-id",
  FOLDER_NAME: "PaperDash",
  SCOPE: "https://www.googleapis.com/auth/drive.file",

  accessToken: null,
  expiresAt: 0,
  user: null,
  folderId: null,
  files: [],
  busy: false,
  busyMessage: "",
  configOpen: false,
  errorMessage: "",
  tokenClient: null,
  _tokenClientForId: null,
  _gisLoadPromise: null,

  getClientId() {
    try {
      const saved = (localStorage.getItem(this.CLIENT_ID_STORAGE_KEY) || "").trim();
      if (saved) return saved;
    } catch (e) { }
    return (this.DEFAULT_CLIENT_ID || "").trim();
  },

  setClientId(val) {
    const cleaned = (val || "").trim();
    try {
      if (cleaned) localStorage.setItem(this.CLIENT_ID_STORAGE_KEY, cleaned);
      else localStorage.removeItem(this.CLIENT_ID_STORAGE_KEY);
    } catch (e) { }
    this.tokenClient = null;
    this._tokenClientForId = null;
  },

  isConnected() {
    return !!(this.accessToken && Date.now() < this.expiresAt - 15000);
  },

  isFileProtocol() {
    return location.protocol === "file:";
  },

  renderHeaderIndicator() {
    const btn = document.getElementById("header-gdrive-btn");
    const connected = this.isConnected();
    if (btn) {
      btn.dataset.connected = connected ? "true" : "false";
      btn.title = connected
        ? `Google Drive conectado${this.user?.emailAddress ? ` (${this.user.emailAddress})` : ""}`
        : "Google Drive — Backup e Restauração";
    }
  },

  openModal() {
    this.errorMessage = "";
    if (!this.getClientId()) {
      this.configOpen = true;
    }
    this.renderModal();
    openModal("gdrive-modal");
    if (this.getClientId() && !this.isFileProtocol() && navigator.onLine !== false) {
      this.ensureGisLoaded().catch(() => { });
    }
    if (this.isConnected() && !this.busy) {
      this.refreshFileList();
    }
  },

  ensureGisLoaded() {
    if (window.google?.accounts?.oauth2) return Promise.resolve();
    if (this._gisLoadPromise) return this._gisLoadPromise;
    this._gisLoadPromise = new Promise((resolve, reject) => {
      if (navigator.onLine === false) {
        this._gisLoadPromise = null;
        reject(new Error("Sem conexão com a internet para carregar a autenticação do Google."));
        return;
      }
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.oauth2) resolve();
        else {
          this._gisLoadPromise = null;
          reject(new Error("Serviço de login do Google indisponível no momento."));
        }
      };
      script.onerror = () => {
        this._gisLoadPromise = null;
        reject(new Error("Falha ao carregar Google Identity Services (verifique sua conexão)."));
      };
      document.head.appendChild(script);
    });
    return this._gisLoadPromise;
  },

  async connect(promptMode = "select_account") {
    this.errorMessage = "";
    if (this.isFileProtocol()) {
      this.errorMessage = "O login do Google não funciona em arquivos locais (file://). Abra o PaperDash via http://localhost ou HTTPS (ex.: GitHub Pages).";
      this.renderModal();
      return;
    }

    const clientId = this.getClientId();
    if (!clientId) {
      this.configOpen = true;
      this.errorMessage = "Configure um Client ID OAuth 2.0 do Google Cloud antes de conectar.";
      this.renderModal();
      return;
    }

    const gisWasReady = !!window.google?.accounts?.oauth2;
    try {
      if (!gisWasReady) {
        this.setBusy(true, "Carregando autenticação do Google...");
        await this.ensureGisLoaded();
      }
      await new Promise((resolve, reject) => {
        if (!this.tokenClient || this._tokenClientForId !== clientId) {
          this._tokenClientForId = clientId;
          this.tokenClient = window.google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: this.SCOPE,
            callback: () => { }
          });
        }
        this.tokenClient.callback = (resp) => {
          if (resp.error) {
            reject(new Error(resp.error_description || resp.error || "Autorização cancelada."));
            return;
          }
          this.accessToken = resp.access_token;
          this.expiresAt = Date.now() + ((Number(resp.expires_in) || 3600) * 1000);
          resolve(resp);
        };
        this.tokenClient.error_callback = (err) => {
          const msg = err?.message || "";
          if (err?.type === "popup_failed_to_open" || /popup/i.test(msg)) {
            reject(new Error("Não foi possível abrir o popup de login. Permita popups para este site e clique novamente em Conectar Google Drive."));
            return;
          }
          reject(new Error(msg || "Janela de login fechada ou bloqueada."));
        };
        this.tokenClient.requestAccessToken({ prompt: promptMode });
        this.setBusy(true, "Aguardando autorização do Google Drive...");
      });

      this.setBusy(true, "Sincronizando pasta PaperDash/...");
      await this.fetchUserInfo();
      await this.ensureAppFolder();
      this.files = await this.fetchFolderFiles();
      this.renderHeaderIndicator();
      if (typeof renderAppSettingsOptions === "function") renderAppSettingsOptions();
      showToast("Conectado ao Google Drive.", "success");
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao conectar ao Google Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  disconnect() {
    const token = this.accessToken;
    this.accessToken = null;
    this.expiresAt = 0;
    this.user = null;
    this.folderId = null;
    this.files = [];
    this.errorMessage = "";
    if (token && window.google?.accounts?.oauth2?.revoke) {
      try {
        window.google.accounts.oauth2.revoke(token, () => { });
      } catch (e) { }
    }
    this.renderHeaderIndicator();
    if (typeof renderAppSettingsOptions === "function") renderAppSettingsOptions();
    this.renderModal();
    showToast("Desconectado do Google Drive.", "info");
  },

  setBusy(flag, msg = "") {
    this.busy = !!flag;
    this.busyMessage = msg || "";
    this.renderModal();
  },

  async apiFetch(url, options = {}) {
    if (!this.isConnected()) {
      throw new Error("Sessão do Google Drive expirada. Conecte novamente.");
    }
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Bearer ${this.accessToken}`);
    const res = await fetch(url, { ...options, headers });
    if (res.status === 401) {
      this.accessToken = null;
      this.expiresAt = 0;
      this.renderHeaderIndicator();
      throw new Error("Token do Google expirado. Clique em Conectar novamente.");
    }
    if (!res.ok) {
      let detail = "";
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || "";
      } catch (e) { }
      throw new Error(detail || `Erro na API do Google Drive (HTTP ${res.status}).`);
    }
    return res;
  },

  async fetchUserInfo() {
    try {
      const res = await this.apiFetch("https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)");
      const data = await res.json();
      this.user = data.user || null;
    } catch (e) {
      this.user = null;
    }
  },

  async ensureAppFolder() {
    if (this.folderId) {
      try {
        const check = await this.apiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(this.folderId)}?fields=id,trashed`);
        const meta = await check.json();
        if (meta?.id && !meta.trashed) return this.folderId;
      } catch (e) {
        this.folderId = null;
      }
    }

    const q = encodeURIComponent(`name = '${this.FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
    const res = await this.apiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`);
    const data = await res.json();
    if (Array.isArray(data.files) && data.files.length) {
      this.folderId = data.files[0].id;
      return this.folderId;
    }

    const createRes = await this.apiFetch("https://www.googleapis.com/drive/v3/files?fields=id,name", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: this.FOLDER_NAME,
        mimeType: "application/vnd.google-apps.folder"
      })
    });
    const created = await createRes.json();
    this.folderId = created.id;
    return this.folderId;
  },

  async fetchFolderFiles() {
    const folderId = await this.ensureAppFolder();
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const res = await this.apiFetch(
      `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,modifiedTime)&orderBy=modifiedTime desc&pageSize=100`
    );
    const data = await res.json();
    return Array.isArray(data.files) ? data.files : [];
  },

  async refreshFileList() {
    if (!this.isConnected()) return;
    this.errorMessage = "";
    this.setBusy(true, "Atualizando arquivos da pasta PaperDash/...");
    try {
      this.files = await this.fetchFolderFiles();
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao listar arquivos.";
    } finally {
      this.setBusy(false);
    }
  },

  async findFileInFolder(fileName) {
    const folderId = await this.ensureAppFolder();
    const safeName = fileName.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const q = encodeURIComponent(`'${folderId}' in parents and name = '${safeName}' and trashed = false`);
    const res = await this.apiFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`);
    const data = await res.json();
    return (Array.isArray(data.files) && data.files.length) ? data.files[0] : null;
  },

  async uploadOrUpdateFile(fileName, mimeType, contentBlob) {
    const folderId = await this.ensureAppFolder();
    const existing = await this.findFileInFolder(fileName);

    const metadata = existing
      ? { name: fileName }
      : { name: fileName, parents: [folderId] };

    const boundary = `paperdash_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const metaPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`;
    const endPart = `\r\n--${boundary}--`;
    const body = new Blob([metaPart, contentBlob, endPart]);

    const url = existing
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,name,size,modifiedTime`
      : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,modifiedTime`;

    const res = await this.apiFetch(url, {
      method: existing ? "PATCH" : "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body
    });
    return res.json();
  },

  async uploadCurrentBackup() {
    if (!APP.currentPaper) {
      showToast("Nenhum documento aberto para enviar.", "info");
      return;
    }
    const includePdf = !!document.getElementById("gdrive-include-pdf-chk")?.checked;
    this.errorMessage = "";
    this.setBusy(true, "Enviando backup para o Google Drive...");
    try {
      const paperId = APP.currentPaper.paper_id;
      const result = await buildPaperBackupPayload(APP.currentPaper);
      if (!result) throw new Error("Não foi possível gerar o payload de backup.");
      const jsonStr = JSON.stringify(result.payload, null, 2);
      const jsonName = typeof buildPaperJsonFilename === "function"
        ? buildPaperJsonFilename(APP.currentPaper)
        : `paperdash-backup-${paperId}.json`;
      await this.uploadOrUpdateFile(jsonName, "application/json", new Blob([jsonStr], { type: "application/json" }));

      let pdfUploadedName = "";
      if (includePdf && APP.currentPdfRecord?.data) {
        const pdfName = APP.currentPdfRecord.fileName || `${paperId}.pdf`;
        await this.uploadOrUpdateFile(pdfName, "application/pdf", new Blob([APP.currentPdfRecord.data], { type: "application/pdf" }));
        pdfUploadedName = pdfName;
      }

      this.files = await this.fetchFolderFiles();
      showToast(
        pdfUploadedName
          ? `Backup e PDF "${pdfUploadedName}" salvos no Drive.`
          : `Backup "${jsonName}" salvo no Drive.`,
        "success"
      );
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao enviar backup para o Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  async uploadActivePdf() {
    if (!APP.currentPdfRecord?.data) {
      showToast("Nenhum PDF ativo carregado.", "info");
      return;
    }
    this.errorMessage = "";
    const pdfName = APP.currentPdfRecord.fileName || "documento.pdf";
    this.setBusy(true, `Enviando "${pdfName}" para o Drive...`);
    try {
      await this.uploadOrUpdateFile(pdfName, "application/pdf", new Blob([APP.currentPdfRecord.data], { type: "application/pdf" }));
      this.files = await this.fetchFolderFiles();
      showToast(`PDF "${pdfName}" salvo na pasta PaperDash/ do Drive.`, "success");
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao enviar PDF para o Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  async uploadAllLibraryBackups() {
    const papers = DB.available ? await DB.getAllPapers() : (APP.currentPaper ? [APP.currentPaper] : []);
    if (!papers.length) {
      showToast("Nenhum documento salvo na biblioteca local.", "info");
      return;
    }
    this.errorMessage = "";
    this.setBusy(true, `Enviando ${papers.length} documento(s) para o Drive...`);
    try {
      let sent = 0;
      for (const p of papers) {
        const res = await buildPaperBackupPayload(p);
        if (!res) continue;
        const jsonName = typeof buildPaperJsonFilename === "function"
          ? buildPaperJsonFilename(p)
          : `paperdash-backup-${p.paper_id}.json`;
        await this.uploadOrUpdateFile(
          jsonName,
          "application/json",
          new Blob([JSON.stringify(res.payload, null, 2)], { type: "application/json" })
        );
        sent++;
      }
      this.files = await this.fetchFolderFiles();
      showToast(`${sent} backup(s) enviado(s) para a pasta PaperDash/ no Drive.`, "success");
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao enviar biblioteca para o Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  async restoreJsonFromDrive(fileId, fileName) {
    this.errorMessage = "";
    this.setBusy(true, `Baixando "${fileName}" do Drive...`);
    try {
      const res = await this.apiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
      const text = await res.text();
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (e) {
        parsed = JSON.parse(autoEscapeLatexInJson(text));
      }

      if (parsed.type === "backup") {
        const restoredItems = await restoreBackupPayload(parsed, { closeImportModal: false });
        closeModal("gdrive-modal");
        showToastSequence(restoredItems, "success");
      } else if (parsed.type === "init" && parsed.paper_id) {
        if (DB.available) {
          await DB.savePaper(parsed);
          await loadPaperById(parsed.paper_id);
        } else {
          APP.currentPaper = parsed;
          APP.currentUserState = defaultUserState(parsed.paper_id);
          renderHeader();
          renderNavigation();
          renderActiveModule();
        }
        closeModal("gdrive-modal");
        showToast(`Documento "${parsed.meta?.title || parsed.paper_id}" carregado do Drive.`, "success");
      } else {
        throw new Error("Arquivo JSON não é um backup válido do PaperDash.");
      }
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao restaurar backup do Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  async openPdfFromDrive(fileId, fileName) {
    this.errorMessage = "";
    this.setBusy(true, `Baixando PDF "${fileName}" do Drive...`);
    try {
      const res = await this.apiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`);
      const buf = await res.arrayBuffer();
      await PDFViewer.saveAndOpen(buf, fileName);
      closeModal("gdrive-modal");
      if (!PDFViewer.isPanelVisible()) {
        if (window.innerWidth >= 1024 && APP.activeTab !== "pdf") {
          APP.pdfSplitOpen = true;
          syncPdfLayout();
        } else {
          switchTab("pdf");
        }
      }
      showToast(`PDF "${fileName}" carregado do Drive.`, "success");
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao baixar PDF do Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  promptDeleteFile(fileId, fileName) {
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = `Excluir "${fileName}" da pasta PaperDash/ no seu Google Drive?`;
      btn.onclick = async () => {
        closeModal("confirm-modal");
        await this.executeDeleteFile(fileId, fileName);
      };
      openModal("confirm-modal");
    } else {
      this.executeDeleteFile(fileId, fileName);
    }
  },

  async executeDeleteFile(fileId, fileName) {
    this.errorMessage = "";
    this.setBusy(true, `Excluindo "${fileName}" do Drive...`);
    try {
      await this.apiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`, {
        method: "DELETE"
      });
      this.files = this.files.filter(f => f.id !== fileId);
      showToast(`"${fileName}" removido do Drive.`, "info");
    } catch (err) {
      this.errorMessage = err?.message || "Erro ao excluir arquivo do Drive.";
      showToast(this.errorMessage, "error");
    } finally {
      this.setBusy(false);
    }
  },

  saveClientIdFromInput() {
    const inp = document.getElementById("gdrive-client-id-input");
    const val = (inp?.value || "").trim();
    this.setClientId(val);
    this.errorMessage = "";
    if (val) {
      this.configOpen = false;
      if (!this.isFileProtocol() && navigator.onLine !== false) {
        this.ensureGisLoaded().catch(() => { });
      }
      showToast("Client ID salvo localmente.", "success");
    } else {
      showToast("Client ID removido.", "info");
    }
    this.renderModal();
  },

  async copyOrigin() {
    const origin = location.origin || "";
    try {
      await navigator.clipboard.writeText(origin);
      showToast("Origem copiada!", "success");
    } catch (e) {
      showToast(`Copie manualmente: ${origin}`, "info");
    }
  },

  formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  },

  formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch (e) {
      return "";
    }
  },

  renderModal() {
    const body = document.getElementById("gdrive-modal-body");
    if (!body) return;

    const clientId = this.getClientId();
    const connected = this.isConnected();
    const hasPaper = !!APP.currentPaper;
    const hasPdf = !!APP.currentPdfRecord?.data;
    const isFileProto = this.isFileProtocol();

    const filesHtml = this.files.length
      ? this.files.map(f => {
        const isPdf = f.mimeType === "application/pdf" || (f.name || "").toLowerCase().endsWith(".pdf");
        const sizeTxt = this.formatBytes(f.size);
        const dateTxt = this.formatDate(f.modifiedTime);
        const metaTxt = [isPdf ? "PDF" : "Backup JSON", sizeTxt, dateTxt].filter(Boolean).join(" • ");
        return `
            <div class="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div class="min-w-0">
                <div class="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">${escapeHtml(f.name)}</div>
                <div class="text-[11px] text-slate-500 dark:text-slate-400">${escapeHtml(metaTxt)}</div>
              </div>
              <div class="flex items-center gap-1.5 shrink-0">
                ${isPdf ? `
                  <button type="button" ${this.busy ? "disabled" : ""}
                    onclick="GDriveSync.openPdfFromDrive('${escapeHtml(f.id)}', '${escapeHtml(f.name)}')"
                    class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition">
                    Abrir no Leitor
                  </button>
                ` : `
                  <button type="button" ${this.busy ? "disabled" : ""}
                    onclick="GDriveSync.restoreJsonFromDrive('${escapeHtml(f.id)}', '${escapeHtml(f.name)}')"
                    class="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                    Restaurar
                  </button>
                `}
                <button type="button" ${this.busy ? "disabled" : ""}
                  onclick="GDriveSync.promptDeleteFile('${escapeHtml(f.id)}', '${escapeHtml(f.name)}')"
                  title="Excluir do Google Drive"
                  class="px-2 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition">
                  Excluir
                </button>
              </div>
            </div>
          `;
      }).join("")
      : `<div class="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">Nenhum arquivo encontrado na pasta <strong>PaperDash/</strong> do seu Drive.</div>`;

    body.innerHTML = `
      ${isFileProto ? `
        <div class="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          Você abriu o arquivo via <code class="font-mono">file://</code>. O OAuth 2.0 do Google exige <code class="font-mono">http://localhost</code> ou <code class="font-mono">https://</code> (ex.: GitHub Pages).
        </div>
      ` : ""}

      ${this.errorMessage ? `
        <div class="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
          ${escapeHtml(this.errorMessage)}
        </div>
      ` : ""}

      <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <span class="inline-block w-2 h-2 rounded-full ${connected ? "bg-emerald-500" : "bg-slate-400"}"></span>
            <span class="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
              ${connected ? "Conectado ao Google Drive" : "Desconectado"}
            </span>
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
            ${connected
              ? `${escapeHtml(this.user?.displayName || "Conta Google")}${this.user?.emailAddress ? ` (${escapeHtml(this.user.emailAddress)})` : ""} • Pasta: PaperDash/`
              : (clientId ? "Clique em Conectar para autorizar acesso apenas à pasta PaperDash/." : "Informe seu Client ID OAuth para habilitar a conexão.")}
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <button type="button" onclick="GDriveSync.configOpen = !GDriveSync.configOpen; GDriveSync.renderModal();"
            class="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            Client ID
          </button>
          ${connected ? `
            <button type="button" ${this.busy ? "disabled" : ""} onclick="GDriveSync.disconnect()"
              class="px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-800 transition">
              Desconectar
            </button>
          ` : `
            <button type="button" ${this.busy ? "disabled" : ""} onclick="GDriveSync.connect()"
              class="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
              Conectar Google Drive
            </button>
          `}
        </div>
      </div>

      ${this.configOpen ? `
        <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <label for="gdrive-client-id-input" class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Google OAuth Client ID (Web)
            </label>
            <button type="button" onclick="GDriveSync.copyOrigin()"
              class="text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:underline">
              Copiar origem atual (${escapeHtml(location.origin || "")})
            </button>
          </div>
          <div class="flex items-center gap-2">
            <input id="gdrive-client-id-input" type="text" value="${escapeHtml(clientId)}"
              placeholder="1234567890-abcdef.apps.googleusercontent.com"
              class="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 font-mono text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
            <button type="button" onclick="GDriveSync.saveClientIdFromInput()"
              class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white transition shrink-0">
              Salvar
            </button>
          </div>
          <p class="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            No <strong>Google Cloud Console</strong>: ative a <strong>Google Drive API</strong>, crie uma credencial <strong>OAuth Client ID (Aplicativo da Web)</strong>, adicione a origem acima em <em>Origens JavaScript autorizadas</em> e cole o ID aqui. Escopo usado: <code class="font-mono">drive.file</code>.
          </p>
        </div>
      ` : ""}

      ${this.busy ? `
        <div class="p-3 rounded-xl bg-brand-50 dark:bg-indigo-950/60 border border-brand-200 dark:border-brand-800 text-xs font-medium text-brand-700 dark:text-brand-300 flex items-center gap-2">
          <span>⏳</span>
          <span>${escapeHtml(this.busyMessage || "Processando...")}</span>
        </div>
      ` : ""}

      ${connected ? `
        <div class="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2.5">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Enviar para a nuvem</div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" ${!hasPaper || this.busy ? "disabled" : ""} onclick="GDriveSync.uploadCurrentBackup()"
              class="px-3 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition ${!hasPaper ? "opacity-50" : ""}">
              Enviar documento atual (.json)
            </button>
            <button type="button" ${!hasPdf || this.busy ? "disabled" : ""} onclick="GDriveSync.uploadActivePdf()"
              class="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition ${!hasPdf ? "opacity-50" : ""}">
              Enviar PDF ativo
            </button>
            <button type="button" ${this.busy ? "disabled" : ""} onclick="GDriveSync.uploadAllLibraryBackups()"
              class="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
              Enviar toda a biblioteca
            </button>
          </div>
          ${hasPaper && hasPdf ? `
            <label class="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer pt-0.5">
              <input id="gdrive-include-pdf-chk" type="checkbox"
                class="w-3.5 h-3.5 rounded border-slate-300 dark:border-slate-700 text-brand-600 focus:ring-brand-500" />
              <span>Incluir PDF ativo (<span class="font-medium">${escapeHtml(APP.currentPdfRecord.fileName || "documento.pdf")}</span>) ao enviar o documento atual</span>
            </label>
          ` : ""}
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Arquivos na pasta PaperDash/ (${this.files.length})
            </span>
            <button type="button" ${this.busy ? "disabled" : ""} onclick="GDriveSync.refreshFileList()"
              class="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              Atualizar lista
            </button>
          </div>
          <div class="space-y-2 max-h-60 overflow-y-auto pr-1">
            ${filesHtml}
          </div>
        </div>
      ` : ""}
    `;
  }
};
