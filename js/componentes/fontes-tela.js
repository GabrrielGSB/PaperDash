/* Tela da troca de fonte: o seletor com prévia, a seção "Fonte" das Configurações e a linha "Fonte deste módulo"
   (PDFonts.row), que cada módulo pode pôr no próprio menu. O que é guardado e aplicado está em fontes.js.
   A lista do seletor tem a classe .pd-font-pop e fica no body: um menu que fecha com clique fora deve contá-la como dentro. */
(() => {
  const F = window.PDFonts;
  const svg = (d, size = 16) => `<svg width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const CHEVRON = '<path d="M19 9l-7 7-7-7"/>', LOCK = '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
  const TRASH = '<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>';
  const fold = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  /* ---------------- fontes do computador (Chrome e Edge) ---------------- */
  let local = null; // nomes, depois de lidos
  let localStatus = ""; // "" | "lendo" | "negado"
  const canQueryLocal = () => typeof window.queryLocalFonts === "function";

  async function readLocal() {
    localStatus = "lendo";
    renderList();
    try {
      const names = new Set((await window.queryLocalFonts()).map((f) => f.family));
      if (!names.size) throw new Error("vazio"); // sem permissão, a lista vem vazia
      // Só os nomes que podem ir para dentro do CSS (os que o fontes.js aceita de volta)
      local = [...names].filter((n) => n && n.length <= 60 && !/["\\<>]|\s\s/.test(n)).sort((a, b) => a.localeCompare(b, "pt-BR"));
      localStatus = "";
    } catch (_) {
      localStatus = "negado";
    }
    renderList();
  }

  // Uma fonte escolhida que este aparelho não tem (backup de outro computador, por exemplo)
  let measure = null;
  function missing(value) {
    if (value.startsWith("add:")) return !F.added().some((f) => f.name === F.nameOf(value));
    if (!value.startsWith("pc:")) return false;
    measure ||= document.createElement("canvas").getContext?.("2d");
    if (!measure) return false;
    const width = (stack) => { measure.font = `72px ${stack}`; return measure.measureText("mmmwwwiiilll0123456789").width; };
    return ["monospace", "serif"].every((base) => width(`"${F.nameOf(value)}", ${base}`) === width(base));
  }

  /* ---------------- o seletor ---------------- */
  // moduleId null: a fonte do app
  function picker(moduleId, label) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pd-font-select";
    button.setAttribute("aria-haspopup", "listbox");
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", label);
    const state = F.state(), own = moduleId ? state.modulos[moduleId] || null : state.app;
    const value = own || state.app, lost = missing(value);
    const name = `${own ? "" : "Seguir a geral ("}${F.nameOf(value)}${own ? "" : ")"}${lost ? " (não encontrada)" : ""}`;
    const locked = !moduleId && F.different().length > 0;
    button.innerHTML = `<span class="pd-font-name">${escapeHtml(name)}</span>${svg(locked ? LOCK : CHEVRON, 13)}`;
    const text = button.querySelector(".pd-font-name");
    if (text.style) text.style.fontFamily = own ? F.stackOf(value) : "";
    if (!own) button.classList.add("is-follow");
    if (lost) button.classList.add("is-missing");
    if (locked) {
      button.disabled = true;
      button.setAttribute("aria-describedby", "pd-font-lock");
    }
    button.addEventListener("click", (e) => {
      e.stopPropagation();
      if (open?.button === button) close();
      else openList(button, moduleId);
    });
    return button;
  }

  let open = null; // { button, moduleId, pop, search, list, observer }

  function openList(button, moduleId) {
    close();
    const pop = document.createElement("div");
    pop.className = "pd-font-pop";
    pop.innerHTML = `
      <div class="pd-font-backdrop"></div>
      <div class="pd-font-sheet">
        <input type="search" class="pd-font-search" placeholder="Buscar fonte…" aria-label="Buscar fonte" autocomplete="off" spellcheck="false">
        <div class="pd-font-list" role="listbox"></div>
      </div>`;
    // Não deixa o menu ou a janela de baixo reagir como a um clique fora
    for (const type of ["pointerdown", "mousedown", "click", "wheel", "keydown"]) pop.addEventListener(type, (e) => e.stopPropagation());
    document.body.appendChild(pop);
    open = { button, moduleId, pop, search: pop.querySelector(".pd-font-search"), list: pop.querySelector(".pd-font-list"), sheet: pop.querySelector(".pd-font-sheet") };
    button.setAttribute("aria-expanded", "true");
    open.search.addEventListener("input", renderList);
    open.search.addEventListener("keydown", onKey);
    open.list.addEventListener("keydown", onKey);
    pop.querySelector(".pd-font-backdrop").addEventListener("click", close);
    renderList();
    place();
    if (!window.matchMedia?.("(pointer: coarse)").matches) open.search.focus();
    open.list.querySelector(".is-selected")?.scrollIntoView({ block: "nearest" });
  }

  // Ao lado do botão; na tela estreita o CSS a transforma em uma folha no rodapé
  function place() {
    const box = open.button.getBoundingClientRect(), sheet = open.sheet;
    const width = Math.min(300, window.innerWidth - 16);
    const below = window.innerHeight - box.bottom - 14, above = box.top - 14;
    const up = below < 260 && above > below;
    sheet.style.width = `${width}px`;
    sheet.style.maxHeight = `${Math.max(160, Math.min(360, up ? above : below))}px`;
    sheet.style.left = `${Math.max(8, Math.min(box.left, window.innerWidth - width - 8))}px`;
    sheet.style.top = up ? "auto" : `${box.bottom + 6}px`;
    sheet.style.bottom = up ? `${window.innerHeight - box.top + 6}px` : "auto";
  }

  function close() {
    if (!open) return;
    open.observer?.disconnect();
    open.button.setAttribute("aria-expanded", "false");
    open.pop.remove();
    open = null;
  }

  function choose(value) {
    const { moduleId, button } = open;
    close();
    button.focus();
    if (moduleId) F.setModule(moduleId, value);
    else F.setApp(value);
  }

  function renderList() {
    if (!open) return;
    const { list, moduleId } = open, query = fold(open.search.value.trim());
    const state = F.state(), selected = moduleId ? state.modulos[moduleId] || null : state.app;
    open.observer?.disconnect();
    // A prévia de cada nome só é desenhada quando aparece: são centenas de fontes
    open.observer = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.style.fontFamily = entry.target.dataset.stack; open?.observer.unobserve(entry.target); }
    }, { root: list }) : null;
    list.textContent = "";
    let found = 0;

    const note = (text) => {
      const el = document.createElement("div");
      el.className = "pd-font-note";
      el.textContent = text;
      list.appendChild(el);
    };
    const option = (value, label) => {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(value === selected));
      button.className = `pd-select-option pd-font-option${value === selected ? " is-selected" : ""}`;
      button.innerHTML = `<span class="pd-font-name">${escapeHtml(label)}</span>${value === selected ? svg('<path d="M5 13l4 4L19 7"/>', 14) : ""}`;
      button.addEventListener("click", () => choose(value));
      list.appendChild(button);
      const name = button.querySelector(".pd-font-name");
      if (value !== null) {
        name.dataset.stack = F.stackOf(value);
        if (open.observer) open.observer.observe(name);
        else name.style.fontFamily = name.dataset.stack;
      }
    };
    const group = (title, entries) => {
      const shown = entries.filter(([, label]) => !query || fold(label).includes(query));
      if (!shown.length) return;
      found += shown.length;
      const head = document.createElement("div");
      head.className = "pd-select-group-label";
      head.textContent = title;
      list.appendChild(head);
      for (const [value, label] of shown) option(value, label);
    };

    if (moduleId) group("Módulo", [[null, "Seguir a geral"]]);
    group("Do app", Object.entries(F.BUILTIN).map(([value, font]) => [value, font.label]));
    group("Adicionadas", F.added().map((f) => [`add:${f.name}`, f.name]));
    if (local) group("Do computador", local.map((n) => [`pc:${n}`, n]));
    else if (canQueryLocal()) {
      const head = document.createElement("div");
      head.className = "pd-select-group-label";
      head.textContent = "Do computador";
      list.appendChild(head);
      if (localStatus === "lendo") note("Lendo fontes…");
      else if (localStatus === "negado") note("O navegador não liberou as fontes. Adicione o arquivo abaixo.");
      else {
        const ask = document.createElement("button");
        ask.type = "button";
        ask.className = "pd-select-option pd-font-option";
        ask.textContent = "Mostrar as fontes deste computador…";
        ask.addEventListener("click", readLocal);
        list.appendChild(ask);
      }
    }
    if (query && !found) note("Nenhuma fonte com esse nome.");
  }

  function onKey(e) {
    const options = [...open.list.querySelectorAll(".pd-font-option")];
    const at = options.indexOf(document.activeElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? at + 1 : at - 1;
      if (next < 0) open.search.focus();
      else options[Math.min(next, options.length - 1)]?.focus();
    } else if (e.key === "Enter" && at < 0 && options.length) {
      e.preventDefault();
      options[0].click();
    } else if (at >= 0 && e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey) {
      open.search.focus(); // digitar em cima da lista vai para a busca
    }
  }

  // Antes de configuracoes.js na página: o Esc fecha só a lista, não a janela de trás
  window.addEventListener("keydown", (e) => {
    if (!open || e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const { button } = open;
    close();
    button.focus();
  }, true);
  window.addEventListener("pointerdown", (e) => {
    if (open && !open.pop.contains(e.target) && !open.button.contains(e.target)) close();
  }, true);
  window.addEventListener("resize", () => { if (open && !window.matchMedia?.("(pointer: coarse)").matches) close(); });
  window.addEventListener("scroll", (e) => { if (open && !open.pop.contains(e.target) && window.innerWidth >= 480) close(); }, true);

  /* ---------------- linha do módulo ---------------- */
  function fillRow(row) {
    const id = row.getAttribute("data-pd-font-module");
    row.innerHTML = '<span class="pd-font-row-label">Fonte deste módulo</span>';
    row.appendChild(picker(id, "Fonte deste módulo"));
    if (!F.state().modulos[id]) return;
    const follow = document.createElement("button");
    follow.type = "button";
    follow.className = "pd-font-link pd-font-follow";
    follow.textContent = "Seguir a geral";
    follow.addEventListener("click", (e) => { e.stopPropagation(); F.setModule(id, null); });
    row.appendChild(follow);
  }

  F.row = (moduleId, container) => {
    const row = container.querySelector(".pd-font-row") || container.appendChild(document.createElement("div"));
    row.className = "pd-font-row";
    row.setAttribute("data-pd-font-module", moduleId);
    fillRow(row);
    return row;
  };

  /* ---------------- seção das Configurações ---------------- */
  const form = { link: false, url: "", busy: "", error: null, removing: "" };
  let undo = null; // { modulos, timer }

  function card(title) {
    const el = document.createElement("div");
    el.className = "pd-font-card";
    el.innerHTML = `<div class="pd-font-title">${title}</div>`;
    return el;
  }

  function control(parent, text, className, onClick) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = className;
    button.textContent = text;
    button.addEventListener("click", onClick);
    parent.appendChild(button);
    return button;
  }

  const add = (parent, html) => {
    const el = document.createElement("div");
    el.innerHTML = html;
    return parent.appendChild(el);
  };

  function appCard() {
    const el = card("Fonte do app");
    el.appendChild(picker(null, "Fonte do app"));
    const sample = add(el, "O rato roeu a roupa · 0123456789 · ção");
    sample.className = "pd-font-sample";
    if (sample.style) sample.style.fontFamily = F.stackOf(F.state().app);
    const others = F.different().map((m) => m.label);
    if (others.length) {
      const names = others.length > 4 ? `${others.slice(0, 4).join(", ")} e mais ${others.length - 4}` : others.join(", ");
      const warn = add(el, `A fonte geral está bloqueada porque ${others.length > 1 ? "estes módulos usam" : "este módulo usa"} outra: <b>${escapeHtml(names)}</b>.`);
      warn.className = "pd-font-lock";
      warn.id = "pd-font-lock";
      control(warn, "Usar a mesma fonte em todos", "pd-font-fill", () => {
        clearTimeout(undo?.timer);
        undo = { modulos: F.state().modulos };
        undo.timer = setTimeout(() => { undo = null; render(); }, 8000);
        F.followAll();
      });
    } else if (undo) {
      const done = add(el, "Todos usam a fonte do app. · ");
      done.className = "pd-font-done";
      control(done, "Desfazer", "pd-font-link", () => {
        const { modulos, timer } = undo;
        clearTimeout(timer);
        undo = null;
        F.restoreModules(modulos);
      });
    }
    return el;
  }

  function moduleCard() {
    const el = card("Por módulo");
    for (const m of F.modules()) {
      const line = add(el, `<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">${m.icon}</svg>
        <span class="pd-font-module">${m.font ? '<i class="pd-font-dot" title="Fonte própria"></i>' : ""}${escapeHtml(m.label)}</span>`);
      line.className = "pd-font-line";
      line.appendChild(picker(m.id, `Fonte de ${m.label}`));
    }
    return el;
  }

  async function run(label, task) {
    Object.assign(form, { busy: label, error: null });
    render();
    try {
      const name = await task();
      Object.assign(form, { link: false, url: "" });
      showToast(`Fonte ${name} adicionada.`, "success");
    } catch (err) {
      form.error = err;
      if (!err.code) console.warn("Fonte:", err);
    }
    form.busy = "";
    render();
  }

  function chooseFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".ttf,.otf,.woff,.woff2";
    input.onchange = () => { const file = input.files?.[0]; if (file) run(file.name, () => F.addFile(file)); };
    input.click();
  }

  function addedCard() {
    const el = card("Fontes adicionadas");
    const list = F.added();
    if (!list.length) add(el, "Nenhuma fonte adicionada. TTF, OTF, WOFF ou WOFF2.").className = "pd-font-note";
    for (const font of list) {
      const line = add(el, `<span class="pd-font-module">${escapeHtml(font.name)}</span>`);
      line.className = "pd-font-line";
      const name = line.querySelector(".pd-font-module");
      if (name.style) name.style.fontFamily = F.stackOf(`add:${font.name}`);
      if (form.removing === font.name) {
        const used = F.usage(font.name);
        line.classList.add("is-removing");
        add(line, escapeHtml(used.length ? `Em uso em: ${used.join(", ")}. Voltam à fonte padrão.` : "Remover?")).className = "pd-font-ask";
        control(line, "Remover", "pd-font-danger", () => {
          form.removing = "";
          F.remove(font.name).catch((err) => { console.warn("Fonte:", err); showToast("Não foi possível remover a fonte.", "error"); });
        });
        const cancel = control(line, "Cancelar", "pd-font-outline", () => { form.removing = ""; render(); });
        queueMicrotask(() => cancel.focus());
        continue;
      }
      add(line, font.origin === "link" ? "Link" : "Arquivo").className = "pd-font-origin";
      const trash = control(line, "", "pd-font-trash", () => { form.removing = font.name; render(); });
      trash.setAttribute("aria-label", `Remover ${font.name}`);
      trash.innerHTML = svg(TRASH, 14);
    }

    if (form.busy) add(el, `<span class="pd-font-spin"></span> Adicionando ${escapeHtml(form.busy)}…`).className = "pd-font-busy";
    const actions = add(el, "");
    actions.className = "pd-font-actions";
    control(actions, "Adicionar arquivo", "pd-font-outline", chooseFile).disabled = !!form.busy;
    control(actions, "Por link", "pd-font-outline", () => { Object.assign(form, { link: !form.link, error: null }); render(); }).disabled = !!form.busy;

    if (form.link) {
      const box = add(el, '<input type="url" class="pd-font-url" placeholder="https://… .woff2" aria-label="Endereço da fonte">');
      box.className = "pd-font-form";
      const url = box.querySelector("input");
      url.value = form.url;
      const download = () => run("do link", () => F.addLink(form.url));
      url.addEventListener("input", () => { form.url = url.value; });
      url.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); download(); } });
      control(box, "Baixar", "pd-font-outline", download).disabled = !!form.busy;
      control(box, "✕", "pd-font-trash", () => { Object.assign(form, { link: false, url: "", error: null }); render(); }).setAttribute("aria-label", "Fechar o campo de link");
      add(box, "Baixa uma vez e guarda neste aparelho; depois funciona sem internet.").className = "pd-font-hint";
    }
    if (form.error) {
      const error = add(el, escapeHtml(form.error.code ? form.error.message : "Não foi possível adicionar a fonte."));
      error.className = "pd-font-error";
      error.setAttribute("role", "alert");
      if (form.error.code === "bloqueado") control(error, "Adicionar arquivo", "pd-font-outline", chooseFile);
    }
    return el;
  }

  let section = null;
  function render() {
    if (!section?.isConnected) return;
    if (open && section.contains(open.button)) close();
    section.textContent = "";
    for (const make of [appCard, moduleCard, addedCard]) section.appendChild(make());
  }

  F.renderSettings = (container) => {
    section = container;
    render();
  };

  F.onChange(() => {
    if (open) close();
    render();
    document.querySelectorAll(".pd-font-row[data-pd-font-module]").forEach(fillRow);
  });
})();
