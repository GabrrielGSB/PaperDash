/* Colaboração em tempo real na Lousa (fase 1: sincronização por objeto + trava por bloco).
   Servidor: server/paperdash_room.py. Em vez de interceptar cada ação do editor, compara a lousa
   com a última versão sincronizada e envia só os objetos que mudaram. */
(function (root) {
  "use strict";

  const COLS = ["nodes", "arrows", "strokes", "cadShapes", "animations", "layers"];
  const COL_OF = { node: "nodes", arrow: "arrows", stroke: "strokes", cad: "cadShapes" }, KIND_OF = Object.fromEntries(Object.entries(COL_OF).map(([kind, col]) => [col, kind]));
  const TICK_MS = 200;
  const ROOM_PORT = 8124;
  const guestCode = new URLSearchParams(location.search).get("room");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ---------- o que vem da rede não pode virar script na tela de ninguém ---------- */
  // texto e código são escapados pelo editor na hora de desenhar; o resto não pode conter HTML
  const FREE_TEXT = /^(text|code)$/i;
  const DANGEROUS = /<\s*\/?\s*(script|iframe|object|embed|img|svg|style|link|meta|form)\b|\bon(error|load|click|dblclick|mouse\w+|pointer\w+|touch\w+|key\w+|focus\w*|blur|input|change|toggle|animation\w+|transition\w+|begin|drag\w*|drop|wheel|scroll|contextmenu)\s*=|javascript:/i;
  function clean(value, key = "") {
    if (typeof value === "string") {
      if (key === "svgBody" || key === "svg") return root.DOMPurify ? root.DOMPurify.sanitize(value, { USE_PROFILES: { svg: true } }) : "";
      if (key === "id" || key === "type" || /(Id|color|Color)$/.test(key)) return value.replace(/["'<>`\\]/g, "");
      if (key === "data_url") return /^data:image\/[\w.+-]+;base64,[\w+/=]+$/.test(value) ? value : "";
      if (FREE_TEXT.test(key)) return value;
      return DANGEROUS.test(value) ? value.replace(/[<>"'`]/g, "") : value;
    }
    if (Array.isArray(value)) return value.map(v => clean(v, key));
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k.replace(/["'<>`]/g, ""), clean(v, k)]));
    }
    return value;
  }

  const valid = (col, o) => {
    if (col === "strokes") return !o || (Array.isArray(o.points) && o.points.every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])));
    if (col === "animations") return !o || (typeof o.id === "string" && Array.isArray(o.tracks));
    return true;
  };

  const Collab = {
    session: null, // { base, code, id, seq, boardId, hostKey, link }
    people: [],
    shadow: {},
    sentAssets: new Set(),
    needsRender: false,
    pushing: false,
    flight: null, // o envio em andamento
    mine: new Map(), // "lista|id" → a ordem, na sala, da minha última mudança
    panelOpen: false,
    status: "",

    /* ---------- conexão ---------- */
    async api(path, body, base = this.session?.base) {
      const res = await fetch(`${base}/api/room/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PaperDash": "1" },
        body: JSON.stringify(body || {})
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || "Falha na sala."), { status: res.status });
      return data;
    },

    // O Host procura a sala no próprio computador, sem sair do endereço onde os dados dele estão.
    async startAsHost() {
      const base = location.port === String(ROOM_PORT) ? location.origin : `http://localhost:${ROOM_PORT}`;
      this.setStatus("Procurando a sala...");
      let info;
      try {
        info = await this.api("info", {}, base);
      } catch (_) {
        return this.setStatus("Sala não encontrada. Abra server/start_room.bat neste computador e tente de novo.");
      }
      const board = BoardEditor.board;
      const assets = await this.assetsFor(board.nodes);
      try {
        const joined = await this.api("join", {
          code: info.code, hostKey: info.hostKey, assets,
          board: Object.fromEntries(COLS.map(c => [c, board[c] || []]))
        }, base);
        this.session = { base, code: info.code, id: joined.id, seq: joined.seq, boardId: board.board_id, hostKey: info.hostKey, link: info.link };
        this.people = joined.people;
        this.remember();
        this.run();
      } catch (err) {
        this.setStatus(err.message);
      }
    },

    async joinAsGuest() {
      this.setStatus("Entrando na sala...");
      try {
        const joined = await this.api("join", { code: guestCode }, location.origin);
        const boardId = BoardEditor.getBoardId();
        this.session = { base: location.origin, code: guestCode, id: joined.id, seq: joined.seq, boardId };
        this.people = joined.people;
        await this.saveAssets(clean(joined.assets));
        COLS.forEach(c => { BoardEditor.board[c] = clean(joined.state[c] || []).filter(o => valid(c, o)); });
        BoardEditor.resetHistory();
        this.remember();
        BoardEditor.scheduleSave();
        this.render();
        this.run();
        showToast("Você entrou na sala.", "success");
      } catch (err) {
        this.setStatus(err.message);
        showToast(err.message, "error");
      }
    },

    remember() {
      this.shadow = {};
      COLS.forEach(c => { this.shadow[c] = new Map((BoardEditor.board[c] || []).map(o => [o.id, JSON.stringify(o)])); });
      BoardEditor.settleJournal();
      BoardEditor._outbox = new Set(); // daqui em diante, a Lousa anota o que precisa ir para a sala
      this.sentAssets = new Set(BoardEditor.board.nodes.filter(n => n.assetId).map(n => n.assetId));
    },

    run() {
      this.status = "";
      this.mine = new Map();
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.pollLoop(this.session);
      this.renderPanel();
    },

    async pollLoop(session) {
      let failures = 0;
      while (this.session === session) {
        try {
          const data = await this.api("poll", { code: session.code, id: session.id, since: session.seq });
          if (this.session !== session) return;
          if (this.paused()) { await new Promise(r => setTimeout(r, 500)); continue; } // recebe de novo depois
          // Duas pessoas mudaram o mesmo objeto juntas: vale a última mudança que chegou à sala, para todos. Sem isto, cada uma
          // ficaria com a da outra. O envio em andamento termina antes, para já se saber a ordem dele
          await this.flight;
          if (this.session !== session) return;
          await this.receive(data.ops.filter(o => !(o.n < this.mine.get(`${o.col}|${o.id}`))));
          session.seq = data.seq;
          this.people = data.people;
          failures = 0;
          this.paintLocks();
          this.renderPanel();
        } catch (err) {
          if (this.session !== session) return;
          if (err.status === 410 || err.status === 403 || ++failures > 5) return this.stop(err.message || "Conexão perdida.");
          await new Promise(r => setTimeout(r, 1500));
        }
      }
    },

    leave() {
      if (this.session) this.api("leave", { code: this.session.code, id: this.session.id }).catch(() => {});
      this.stop("Você saiu da sala.");
    },

    stop(message) {
      clearInterval(this.timer);
      BoardEditor._outbox = null;
      this.session = null;
      this.people = [];
      this.paintLocks();
      this.setStatus(message || "");
    },

    // Fora da lousa compartilhada (outro documento ou dentro de um grupo) nada é comparado nem aplicado.
    paused() {
      return !this.session || !BoardEditor.board || BoardEditor.board.board_id !== this.session.boardId
        || !!BoardEditor._groupStack?.length || !!BoardEditor._customShapeDraft;
    },

    /* ---------- envio ---------- */
    // O que mudou desde o último envio. O diário da Lousa diz em que elementos olhar; animações e camadas são poucas
    collectOps() {
      const ops = [], B = BoardEditor;
      B.settleJournal();
      const outbox = B._outbox ||= new Set();
      for (const key of outbox) {
        const at = key.indexOf(":"), kind = key.slice(0, at), id = key.slice(at + 1), col = COL_OF[kind], item = B.findItem(kind, id), json = item && JSON.stringify(item);
        if (!item) {
          if (this.shadow[col].delete(id)) ops.push({ col, id, value: null });
        } else if (this.shadow[col].get(id) !== json) {
          this.shadow[col].set(id, json);
          ops.push({ col, id, value: JSON.parse(json) });
        }
      }
      outbox.clear();
      for (const col of ["animations", "layers"]) {
        const seen = new Set();
        for (const obj of B.board[col] || []) {
          if (!obj?.id) continue;
          seen.add(obj.id);
          const json = JSON.stringify(obj);
          if (this.shadow[col].get(obj.id) === json) continue;
          this.shadow[col].set(obj.id, json);
          ops.push({ col, id: obj.id, value: JSON.parse(json) });
        }
        for (const id of [...this.shadow[col].keys()]) if (!seen.has(id)) { this.shadow[col].delete(id); ops.push({ col, id, value: null }); }
      }
      return ops;
    },

    // Blocos que só eu posso mexer agora: o que estou editando, digitando ou arrastando.
    myLocks() {
      const ids = new Set();
      if (BoardEditor.editingNodeId) ids.add(BoardEditor.editingNodeId);
      const focused = document.activeElement?.closest?.("#board-nodes [data-node-id]");
      if (focused) ids.add(focused.dataset.nodeId);
      if (BoardEditor.interaction) (BoardEditor.selectedItems || []).forEach(i => ids.add(i.id));
      return [...ids];
    },

    async assetsFor(nodes) {
      const out = [];
      for (const id of new Set(nodes.filter(n => n?.assetId).map(n => n.assetId))) {
        const rec = DB.available ? await DB.getBoardAsset(id) : null;
        const dataUrl = rec?.data_url || BoardEditor.assetCache.get(id);
        if (dataUrl) out.push({ asset_id: id, data_url: dataUrl, mime: rec?.mime || "image/png" });
      }
      return out;
    },

    async saveAssets(assets) {
      for (const a of assets || []) {
        if (!a?.asset_id || !a.data_url) continue;
        this.sentAssets.add(a.asset_id);
        BoardEditor.assetCache.set(a.asset_id, a.data_url);
        if (DB.available) await DB.saveBoardAsset({ ...a, created_at: new Date().toISOString() });
      }
    },

    tick() {
      const before = this.pushing, cycle = this.cycle();
      if (!before && this.pushing) this.flight = cycle;
    },
    async cycle() {
      if (this.needsRender && !this.busy()) this.render();
      if (this.pushing || this.paused()) return;
      this.pushing = true;
      const session = this.session;
      const ops = this.collectOps();
      const lock = this.myLocks();
      const fresh = ops.filter(o => o.col === "nodes" && o.value?.assetId && !this.sentAssets.has(o.value.assetId)).map(o => o.value);
      const lockKey = lock.join();
      try {
        if (ops.length || lockKey !== this.lockKey) {
          const assets = fresh.length ? await this.assetsFor(fresh) : [];
          const res = await this.api("push", { code: session.code, id: session.id, ops, lock, assets });
          this.lockKey = lockKey;
          assets.forEach(a => this.sentAssets.add(a.asset_id));
          if (res.seq) ops.forEach(o => this.mine.set(`${o.col}|${o.id}`, res.seq));
          if (res.rejected.length) await this.receive(res.rejected);
        }
      } catch (_) {
        // Tenta de novo no próximo ciclo
        ops.forEach(o => { this.shadow[o.col].set(o.id, ""); if (KIND_OF[o.col]) BoardEditor._outbox?.add(`${KIND_OF[o.col]}:${o.id}`); });
      }
      this.pushing = false;
    },

    /* ---------- recebimento ---------- */
    applyTo(target, op) {
      if (!Array.isArray(target[op.col])) target[op.col] = [];
      const list = target[op.col];
      const index = list.findIndex(o => o.id === op.id);
      if (!op.value) {
        if (index >= 0) list.splice(index, 1);
      } else if (index >= 0) {
        if (op.col === "animations") {
          const localTs = Number(list[index].updatedAt);
          const remoteTs = Number(op.value.updatedAt);
          if (Number.isFinite(localTs) && Number.isFinite(remoteTs) && localTs > remoteTs) return;
        }
        // altera o próprio objeto para não soltar referências que o editor esteja usando
        Object.keys(list[index]).forEach(k => delete list[index][k]);
        Object.assign(list[index], JSON.parse(JSON.stringify(op.value)));
      } else {
        list.push(JSON.parse(JSON.stringify(op.value)));
      }
    },

    async receive(incoming) {
      const assets = incoming.filter(o => o.asset).map(o => clean(o.asset));
      if (assets.length) await this.saveAssets(assets);
      const ops = incoming.filter(o => !o.asset && COLS.includes(o.col))
        .map(o => ({ col: o.col, id: clean(o.id, "id"), value: o.value ? clean(o.value) : null }))
        .filter(o => valid(o.col, o.value));
      if (!ops.length) { if (assets.length) this.render(); return; }
      for (const op of ops) {
        if (op.value) this.shadow[op.col].set(op.id, JSON.stringify(op.value));
        else this.shadow[op.col].delete(op.id);
      }
      BoardEditor.applyRemote(ops.filter(op => KIND_OF[op.col]).map(op => ({ kind: KIND_OF[op.col], id: op.id, value: op.value })));
      const rest = ops.filter(op => !KIND_OF[op.col]);
      if (rest.length) BoardEditor.applyRemoteExtra(board => rest.forEach(op => this.applyTo(board, op)));
      BoardEditor.scheduleSave(true);
      this.needsRender = true;
      if (!this.busy()) this.render();
    },

    // Redesenhar agora tiraria o foco de quem está digitando ou interromperia um arraste.
    busy() {
      return !!(BoardEditor.interaction || BoardEditor.editingNodeId
        || document.activeElement?.matches?.("#board-shell input, #board-shell textarea, #board-shell select"));
    },

    render() {
      this.needsRender = false;
      if (APP.activeTab !== "lousa") return;
      // um objeto defeituoso vindo de outra pessoa não pode derrubar a conexão
      try {
        BoardEditor.renderNodesAndSvg();
        if (BoardEditor._animTimelineOpen) BoardEditor.renderAnimTimeline?.();
        if (BoardEditor._animInspectorEl && !BoardEditor._animInspectorEl.hidden) BoardEditor.renderAnimInspector?.();
      } catch (err) { console.warn("Colaboração: falha ao redesenhar", err); }
    },

    /* ---------- travas na tela ---------- */
    lockedBy(nodeId) {
      return this.people.find(p => p.id !== this.session?.id && p.lock.includes(nodeId));
    },

    paintLocks() {
      for (const { el } of BoardEditor._live?.node.values() || []) {
        const owner = this.lockedBy(el.dataset.nodeId);
        el.classList.toggle("collab-locked", !!owner);
        if (owner) {
          el.style.setProperty("--collab-color", owner.color);
          el.dataset.collabName = owner.name;
        } else {
          delete el.dataset.collabName;
        }
      }
    },

    guard(ev) {
      if (!this.session) return;
      const el = ev.target.closest?.("#board-nodes [data-node-id]");
      const owner = el && this.lockedBy(el.dataset.nodeId);
      if (!owner) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ev.type === "pointerdown") showToast(`${owner.name} está usando este bloco.`, "info");
    },

    /* ---------- painel ---------- */
    toggle() {
      this.panelOpen = !this.panelOpen;
      this.renderPanel(true);
    },

    setStatus(message) {
      this.status = message;
      this.renderPanel(true);
    },

    link() {
      if (!this.session) return "";
      return this.session.link || `${location.origin}/?room=${this.session.code}`;
    },

    async copyLink() {
      try { await navigator.clipboard.writeText(this.link()); showToast("Link copiado.", "success"); }
      catch (_) { document.getElementById("collab-link")?.select(); }
    },

    renderPanel(force) {
      const fab = document.getElementById("board-collab-fab");
      if (fab) {
        fab.classList.toggle("on", !!this.session);
        fab.dataset.count = this.session ? String(this.people.length) : "";
      }
      const panel = document.getElementById("board-collab-popover");
      if (!panel) return;
      panel.classList.toggle("hidden", !this.panelOpen);
      if (!this.panelOpen) return;
      const html = this.session ? `
        <div class="collab-title">Sala aberta</div>
        ${this.people.map(p => `<div class="collab-person"><span style="background:${esc(p.color)}"></span>${esc(p.name)}${p.id === this.session.id ? " (você)" : ""}${p.host ? " · Host" : ""}</div>`).join("")}
        <input id="collab-link" readonly value="${esc(this.link())}" />
        <div class="collab-actions">
          <button type="button" onclick="Collab.copyLink()">Copiar link</button>
          <button type="button" class="is-danger" onclick="Collab.leave()">Sair</button>
        </div>
        <p>Convide só pessoas de confiança: elas podem editar os blocos de código que você executa.</p>` : `
        <div class="collab-title">Colaborar nesta lousa</div>
        <p>Abra <strong>server/start_room.bat</strong> neste computador e inicie a sala.</p>
        <div class="collab-actions"><button type="button" onclick="${guestCode ? "Collab.joinAsGuest()" : "Collab.startAsHost()"}">${guestCode ? "Entrar de novo" : "Iniciar sala"}</button></div>
        ${this.status ? `<p class="collab-status">${esc(this.status)}</p>` : ""}`;
      if (force || html !== this.lastPanel) panel.innerHTML = this.lastPanel = html;
    },

    init() {
      ["pointerdown", "dblclick", "click", "contextmenu"].forEach(type => document.addEventListener(type, ev => this.guard(ev), true));
      const draw = BoardEditor.renderNodesAndSvg;
      BoardEditor.renderNodesAndSvg = function (...args) {
        const result = draw.apply(this, args);
        Collab.paintLocks();
        return result;
      };
      const workspace = BoardEditor.renderWorkspace;
      BoardEditor.renderWorkspace = function (...args) {
        const result = workspace.apply(this, args);
        Collab.lastPanel = "";
        Collab.renderPanel(true);
        return result;
      };
      if (guestCode) this.openBoardForGuest();
    },

    // Quem chega pelo link vai direto para a Lousa e entra assim que ela estiver na tela.
    openBoardForGuest(tries = 0) {
      if (document.getElementById("board-viewport") && BoardEditor.board) return this.joinAsGuest();
      if (tries > 40) return showToast("Abra a Lousa para entrar na sala.", "info");
      if (tries % 5 === 2) switchTab("lousa", true); // mesmo com o módulo oculto: a pessoa foi convidada
      setTimeout(() => this.openBoardForGuest(tries + 1), 250);
    }
  };

  root.Collab = Collab;
  // Lousa baixada com o app já aberto: a página não vai avisar de novo que carregou
  if (document.readyState === "complete") Collab.init();
  else window.addEventListener("load", () => Collab.init());
})(window);
