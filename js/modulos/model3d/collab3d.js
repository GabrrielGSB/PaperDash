/* Colaboração em tempo real na Modelagem 3D, sobre a mesma sala da Lousa (server/paperdash_room.py).
   A cada ciclo compara o modelo com a última versão sincronizada e envia só o que mudou
   (peças, juntas e dados do modelo). Cada aparelho calcula o 3D por conta própria. */
(function (root) {
  "use strict";

  const COLS = ["parts", "joints", "meta", "animations"];
  const META = ["name", "material", "density", "drawing", "measures", "bom", "explode", "views", "render", "sim", "variables", "motion"];
  const TICK_MS = 250;
  const ROOM_PORT = 8124;
  const guestCode = new URLSearchParams(location.search).get("room3d");
  const studio = () => root.Model3DStudio;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // O que vem da rede não pode virar HTML na tela de ninguém
  const clean = (value) => {
    if (typeof value === "string") return value.replace(/[<>"`]/g, "");
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [clean(k), clean(v)]));
    return value;
  };

  // Cada animação e cada faixa vão em separado: duas pessoas podem mexer em faixas diferentes da mesma animação
  const flat = (animations) => (animations || []).flatMap(({ tracks = [], ...own }) => [own, ...tracks.map((t) => ({ ...t, of: own.id }))]);
  function applyAnimation(list, op) {
    const { of, ...value } = structuredClone(op.value || {}), home = list.findIndex((a) => a.id === op.id);
    if (op.value && !of) {
      if (home >= 0) list[home] = { ...value, tracks: list[home].tracks || [] }; else list.push({ ...value, tracks: [] });
    } else if (home >= 0) list.splice(home, 1);
    else {
      const owner = list.find((a) => (of ? a.id === of : a.tracks?.some((t) => t.id === op.id)));
      if (!owner) return;
      const tracks = [...(owner.tracks || [])], i = tracks.findIndex((t) => t.id === op.id);
      if (!op.value) tracks.splice(i, 1); else if (i >= 0) tracks[i] = value; else tracks.push(value);
      owner.tracks = tracks;
    }
  }
  const gather = (items) => {
    const list = [];
    for (const track of [false, true]) for (const value of items) if (!!value.of === track) applyAnimation(list, { id: value.id, value });
    return list;
  };

  const lists = (model) => ({
    parts: model.features,
    joints: model.joints || [],
    animations: flat(model.animations),
    meta: [{ id: "meta", ...Object.fromEntries(META.filter((k) => model[k] !== undefined).map((k) => [k, model[k]])) }],
  });

  // Aplica uma alteração recebida numa lista (do modelo ou de um passo do desfazer)
  const applyTo = (list, op) => {
    const index = list.findIndex((o) => o.id === op.id);
    if (!op.value) {
      if (index >= 0) list.splice(index, 1);
    } else if (index >= 0) {
      // altera o próprio objeto para não soltar referências que o editor esteja usando
      Object.keys(list[index]).forEach((k) => delete list[index][k]);
      Object.assign(list[index], structuredClone(op.value));
    } else list.push(structuredClone(op.value));
  };

  const toBase64 = (buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  };
  const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

  const Collab3D = {
    session: null, // { base, code, id, seq, modelId, link }
    people: [],
    shadow: {},
    sent: new Set(), // arquivos importados (STL/STEP) que a sala já tem
    stale: false,
    pushing: false,
    flight: null, // o envio em andamento
    mine: new Map(), // "lista|id" → a ordem, na sala, da minha última mudança
    open: false,
    status: "",

    async api(path, body, base = this.session?.base) {
      const res = await fetch(`${base}/api/room/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-PaperDash": "1" },
        body: JSON.stringify(body || {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(data.error || "Falha na sala."), { status: res.status });
      return data;
    },

    model() {
      return studio().models.find((m) => m.model_id === this.session?.modelId);
    },

    assets(model, skip = new Set()) {
      return Object.entries(model.meshes || {}).filter(([id]) => !skip.has(id)).map(([id, buffer]) => ({ asset_id: id, data: toBase64(buffer) }));
    },

    saveAssets(model, assets) {
      for (const a of assets || []) {
        if (!a?.asset_id || typeof a.data !== "string") continue;
        const id = clean(String(a.asset_id));
        (model.meshes ||= {})[id] = fromBase64(a.data);
        this.sent.add(id);
      }
    },

    async startAsHost() {
      const base = location.port === String(ROOM_PORT) ? location.origin : `http://localhost:${ROOM_PORT}`;
      this.setStatus("Procurando a sala...");
      let info;
      try {
        info = await this.api("info", { kind: "model3d" }, base);
        // um servidor aberto antes desta versão responde com o link da Lousa
        if (!info.link.includes("room3d=")) return this.setStatus("A sala aberta é antiga: feche a janela dela e abra server/start_room.bat de novo.");
      } catch (_) {
        return this.setStatus("Sala não encontrada. Abra server/start_room.bat neste computador e tente de novo.");
      }
      const model = studio().model;
      try {
        const assets = this.assets(model);
        const joined = await this.api("join", { code: info.code, hostKey: info.hostKey, board: lists(model), assets }, base);
        this.session = { base, code: info.code, id: joined.id, seq: joined.seq, modelId: model.model_id, link: info.link };
        this.people = joined.people;
        this.sent = new Set(assets.map((a) => a.asset_id));
        this.run();
      } catch (e) {
        this.setStatus(e.message);
      }
    },

    async joinAsGuest() {
      this.setStatus("Entrando na sala...");
      try {
        const joined = await this.api("join", { code: guestCode }, location.origin);
        const S = studio();
        const modelId = `room_${guestCode.replace(/[^\w-]/g, "")}`;
        let model = S.models.find((m) => m.model_id === modelId);
        if (!model) {
          model = { model_id: modelId, name: "Modelo da sala", folder_id: null, features: [], meshes: {}, created_at: new Date().toISOString() };
          S.models.push(model);
        }
        this.sent = new Set();
        this.saveAssets(model, joined.assets);
        const state = clean(joined.state);
        const { id: _, ...meta } = state.meta?.[0] || {};
        Object.assign(model, meta, { features: state.parts || [], joints: state.joints || [], animations: gather(state.animations || []) });
        S.openModel(modelId);
        S.undoStack = [];
        S.redoStack = [];
        S.save();
        this.session = { base: location.origin, code: guestCode, id: joined.id, seq: joined.seq, modelId };
        this.people = joined.people;
        this.run();
        showToast("Você entrou na sala.", "success");
      } catch (e) {
        this.setStatus(e.message);
        showToast(e.message, "error");
      }
    },

    remember() {
      const current = lists(this.model());
      this.shadow = Object.fromEntries(COLS.map((c) => [c, new Map(current[c].map((o) => [o.id, JSON.stringify(o)]))]));
    },

    run() {
      this.status = "";
      this.lockKey = "";
      this.mine = new Map();
      this.remember();
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.pollLoop(this.session);
      this.render();
    },

    // Em outro modelo, ou editando um passo dentro de um grupo ou acabamento, nada é enviado nem recebido
    paused() {
      const S = studio();
      return !this.session || S.model?.model_id !== this.session.modelId || !!S.tool?.path || !!S.childPath;
    },

    collectOps() {
      const current = lists(this.model()), ops = [];
      for (const col of COLS) {
        const seen = new Set();
        for (const obj of current[col]) {
          seen.add(obj.id);
          const json = JSON.stringify(obj);
          if (this.shadow[col].get(obj.id) !== json) {
            this.shadow[col].set(obj.id, json);
            ops.push({ col, id: obj.id, value: JSON.parse(json) });
          }
        }
        for (const id of [...this.shadow[col].keys()].filter((i) => !seen.has(i))) {
          this.shadow[col].delete(id);
          ops.push({ col, id, value: null });
        }
      }
      return ops;
    },

    // Só eu mexo, por enquanto, nas peças que escolhi (ou no esboço que estou editando)
    myLocks() {
      const S = studio();
      return [...new Set([...S.selection, ...(S.sketch?.edit || [])])].filter((id) => typeof id === "string");
    },

    owner(id) {
      return this.people.find((p) => p.id !== this.session?.id && p.lock.includes(id));
    },

    // Peça que outra pessoa já escolheu sai da minha seleção
    respectLocks() {
      const S = studio();
      const taken = S.selection.map((id) => this.owner(id)).filter(Boolean);
      if (!taken.length) return;
      S.selection = S.selection.filter((id) => !this.owner(id));
      showToast(`${taken[0].name} está usando essa peça.`, "info");
      S.refresh();
    },

    tick() {
      const before = this.pushing, cycle = this.cycle();
      if (!before && this.pushing) this.flight = cycle;
    },
    async cycle() {
      if (this.paused()) return;
      this.respectLocks();
      if (this.stale && !this.busy()) this.redraw();
      this.paint();
      if (this.pushing) return;
      this.pushing = true;
      const session = this.session;
      const model = this.model();
      const ops = this.collectOps();
      const lock = this.myLocks();
      try {
        if (ops.length || lock.join() !== this.lockKey) {
          const assets = this.assets(model, this.sent);
          const res = await this.api("push", { code: session.code, id: session.id, ops, lock, assets });
          this.lockKey = lock.join();
          assets.forEach((a) => this.sent.add(a.asset_id));
          if (res.seq) ops.forEach((o) => this.mine.set(`${o.col}|${o.id}`, res.seq));
          if (res.rejected.length) this.receive(res.rejected);
        }
      } catch (_) {
        ops.forEach((o) => this.shadow[o.col].set(o.id, "")); // tenta de novo no próximo ciclo
      }
      this.pushing = false;
    },

    receive(incoming) {
      const model = this.model();
      const assets = incoming.filter((o) => o.asset).map((o) => o.asset);
      this.saveAssets(model, assets);
      const ops = incoming.filter((o) => !o.asset && COLS.includes(o.col))
        .map((o) => ({ col: o.col, id: clean(o.id), value: o.value ? clean(o.value) : null }));
      if (!ops.length && !assets.length) return;
      if (ops.some((op) => op.col === "animations")) model.animations = structuredClone(model.animations || []);
      for (const op of ops) {
        if (op.col === "animations") applyAnimation(model.animations, op);
        else if (op.col === "meta") {
          if (op.value) META.forEach((k) => { if (op.value[k] !== undefined) model[k] = op.value[k]; });
        } else applyTo(op.col === "parts" ? model.features : (model.joints ||= []), op);
        if (op.value) this.shadow[op.col].set(op.id, JSON.stringify(op.col === "meta" ? lists(model).meta[0] : op.value));
        else this.shadow[op.col].delete(op.id);
      }
      // O Ctrl+Z desfaz só o que é meu: o que veio dos outros entra também no histórico
      const S = studio();
      const rewrite = (stack) => stack.map((snapshot) => {
        const saved = JSON.parse(snapshot);
        if (saved.animations) {
          ops.forEach((op) => op.col === "animations" && applyAnimation(saved.animations, op));
          return JSON.stringify(saved);
        }
        const [features, joints, line] = saved;
        ops.forEach((op) => (op.col === "parts" || op.col === "joints") && applyTo(op.col === "parts" ? features : joints, op));
        return JSON.stringify([features, joints, line]);
      });
      S.undoStack = rewrite(S.undoStack);
      S.redoStack = rewrite(S.redoStack);
      S.persist(model);
      this.stale = true;
      if (!this.busy()) this.redraw();
    },

    // Redesenhar agora interromperia quem está digitando, arrastando, esboçando ou animando
    busy() {
      const S = studio();
      return !!(this.pointerDown || S.extruding || S.revolving || S.operating || S.sketch || S.tool || S.animation || S.timelineRun?.playing || S.renaming
        || document.activeElement?.matches?.(".m3d input:not([type='checkbox']), .m3d textarea, .m3d select"));
    },

    redraw() {
      this.stale = false;
      const S = studio();
      if (APP.activeTab !== "model3d" || !S.root?.isConnected) return;
      S.selection = S.selection.filter((id) => S.model.features.some((f) => f.id === id));
      // um objeto defeituoso vindo de outra pessoa não pode derrubar a conexão
      try { S.refresh(); } catch (e) { console.warn("Colaboração 3D: falha ao redesenhar", e); }
    },

    // Caixa e nome, na cor de cada pessoa, em volta das peças que ela escolheu
    paint() {
      const S = studio();
      if (!S.view?.setPeerMarks) return;
      const items = [];
      if (this.session && !this.paused() && !S.sketch) {
        for (const person of this.people.filter((p) => p.id !== this.session.id)) {
          for (const id of person.lock) {
            const box = S.view.bounds(id);
            if (!box) continue;
            const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((axis) => (i & (1 << axis) ? box.max : box.min)[axis]));
            const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
            items.push({
              color: parseInt(person.color.slice(1), 16), className: "m3d-peer", title: person.name,
              lines: [edges.flatMap(([a, b]) => [c[a], c[b]])],
              texts: [{ at: [(box.min[0] + box.max[0]) / 2, (box.min[1] + box.max[1]) / 2, box.max[2]], text: clean(person.name), tint: person.color }],
              remove: () => {},
            });
          }
        }
      }
      const key = JSON.stringify(items);
      if (key === this.painted && this.paintedView === S.view) return;
      this.painted = key;
      this.paintedView = S.view;
      S.view.setPeerMarks(items);
    },

    async pollLoop(session) {
      let failures = 0;
      while (this.session === session) {
        try {
          const data = await this.api("poll", { code: session.code, id: session.id, since: session.seq });
          if (this.session !== session) return;
          if (this.paused()) { await wait(500); continue; } // recebe de novo depois
          // Duas pessoas mudaram a mesma coisa juntas: vale a última que chegou à sala, para todos. Sem isto, cada uma ficaria com
          // a mudança da outra. O envio em andamento termina antes, para já se saber a ordem dele
          await this.flight;
          if (this.session !== session) return;
          this.receive(data.ops.filter((o) => !(o.n < this.mine.get(`${o.col}|${o.id}`))));
          session.seq = data.seq;
          this.people = data.people;
          failures = 0;
          this.render();
        } catch (e) {
          if (this.session !== session) return;
          if (e.status === 410 || e.status === 403 || ++failures > 5) return this.stop(e.message || "Conexão perdida.");
          await wait(1500);
        }
      }
    },

    leave() {
      if (this.session) this.api("leave", { code: this.session.code, id: this.session.id }).catch(() => {});
      this.stop("Você saiu da sala.");
    },

    stop(message) {
      clearInterval(this.timer);
      this.session = null;
      this.people = [];
      this.paint();
      this.setStatus(message || "");
    },

    /* ---------- painel ---------- */
    toggle() {
      this.open = !this.open;
      this.render();
    },

    setStatus(message) {
      this.status = message;
      this.render();
    },

    link() {
      return this.session ? this.session.link || `${location.origin}/?room3d=${this.session.code}` : "";
    },

    async copyLink() {
      try {
        await navigator.clipboard.writeText(this.link());
        showToast("Link copiado.", "success");
      } catch (_) {
        document.querySelector(".m3d-collab input")?.select();
      }
    },

    render() {
      const host = studio().root;
      if (!host) return;
      const button = host.querySelector('[data-act="collab"]');
      if (button) {
        button.classList.toggle("on", !!this.session);
        const count = button.querySelector("span") || button.appendChild(document.createElement("span"));
        count.textContent = this.session ? String(this.people.length) : "";
        count.hidden = !this.session;
      }
      let panel = host.querySelector(".m3d-collab");
      if (!this.open) return panel?.remove();
      if (!panel) {
        panel = document.createElement("div");
        panel.className = "m3d-collab";
        panel.addEventListener("click", (e) => {
          const action = e.target.closest("button")?.dataset.collab;
          if (action === "close") this.toggle();
          else if (action === "start") guestCode ? this.joinAsGuest() : this.startAsHost();
          else if (action === "copy") this.copyLink();
          else if (action === "leave") this.leave();
        });
        host.appendChild(panel);
        this.html = "";
      }
      const button2 = (action, label, extra = "") => `<button type="button" class="m3d-btn ${extra}" data-collab="${action}">${label}</button>`;
      const body = this.session ? `
        ${this.people.map((p) => `<div class="m3d-person"><span style="background:${esc(p.color)}"></span>${esc(p.name)}${p.id === this.session.id ? " (você)" : ""}${p.host ? " · Host" : ""}</div>`).join("")}
        <input class="m3d-field" readonly value="${esc(this.link())}" aria-label="Link da sala">
        <div class="m3d-actions">${button2("copy", "Copiar link")}${button2("leave", "Sair", "danger")}</div>
        ${this.paused() ? "<p>Pausada: volte ao modelo compartilhado.</p>" : ""}` : `
        <p>Abra <strong>server/start_room.bat</strong> neste computador e inicie a sala com este modelo.</p>
        <div class="m3d-actions">${button2("start", guestCode ? "Entrar de novo" : "Iniciar sala")}</div>
        ${this.status ? `<p>${esc(this.status)}</p>` : ""}`;
      const html = `<header><strong>Colaborar neste modelo</strong>${button2("close", "✕")}</header>${body}`;
      if (html !== this.html) panel.innerHTML = this.html = html;
    },

    // Quem chega pelo link vai direto para a Modelagem 3D e entra assim que ela estiver pronta
    async openForGuest() {
      for (let tries = 0; tries < 80; tries++) {
        const S = root.Model3DStudio;
        if (S?.view && S.root?.isConnected && S.model && S.massOf) return this.joinAsGuest();
        if (tries % 12 === 2) switchTab("model3d", true); // mesmo com o módulo oculto: a pessoa foi convidada
        await wait(250);
      }
      showToast("Abra a Modelagem 3D para entrar na sala.", "info");
    },
  };

  root.Collab3D = Collab3D;
  document.addEventListener("pointerdown", () => { Collab3D.pointerDown = true; }, true);
  document.addEventListener("pointerup", () => { Collab3D.pointerDown = false; }, true);
  if (guestCode) root.addEventListener("load", () => Collab3D.openForGuest());
})(window);
