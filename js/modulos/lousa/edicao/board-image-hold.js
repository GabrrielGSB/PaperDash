/**
 * Segurar a tela por 2 segundos com a ferramenta Selecionar, num lugar vazio: abre ali um menuzinho com a imagem copiada, para
 * colocá-la na Lousa com um toque, e o atalho para a galeria. Vale para o dedo, a caneta e o mouse.
 * O navegador só deixa ler a área de cópia: os prints guardados na galeria só chegam pela escolha da pessoa.
 */
(() => {
  const B = BoardEditor;
  const HOLD_MS = 2000, RING_AFTER_MS = 400; // o anel só aparece quando já não parece um toque comum
  const ICON = d => `<svg fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const PASTE = '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 5V3.500h6V5M8.500 17l2.500-3 2 2 1.500-1.500 1.500 2.500"/>';
  const GALLERY = '<rect x="3" y="4" width="18" height="16" rx="2.500"/><circle cx="8.500" cy="9" r="1.400" fill="currentColor"/><path d="M21 15l-5-5L5 20"/>';

  const Hold = {
    press: null, // { id, pen, x, y, tolerance, timers, ring }
    menu: null,
    url: null,   // endereço da prévia

    // Chamado quando a pressão começa num lugar vazio, com a ferramenta Selecionar
    start(e) {
      this.cancel();
      if (e.button !== 0 || e.shiftKey) return;
      // A ponta de uma caneta treme mesmo parada: a folga dela é a maior
      const press = this.press = { id: e.pointerId, pen: e.pointerType === "pen", x: e.clientX, y: e.clientY, tolerance: { mouse: 4, pen: 16 }[e.pointerType] || 10, ring: null };
      press.timers = [
        setTimeout(() => {
          press.ring = document.createElement("div");
          press.ring.className = "board-hold-ring";
          press.ring.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" pathLength="1"/></svg>';
          press.ring.style.cssText = `left:${press.x}px; top:${press.y}px; --hold:${HOLD_MS - RING_AFTER_MS}ms;`;
          document.body.appendChild(press.ring);
        }, RING_AFTER_MS),
        setTimeout(() => this.finish(press), HOLD_MS)
      ];
    },

    cancel() {
      if (!this.press) return;
      this.press.timers.forEach(clearTimeout);
      this.press.ring?.remove();
      this.press = null;
    },

    finish(press) {
      if (this.press !== press) return;
      this.cancel();
      if (APP.activeTab !== "lousa" || B.activeTool !== "select") return;
      // Com a caneta, a palma da mão apoiada na tela conta como outro dedo: não atrapalha
      if (press.pen) B.pinchState = null;
      else if (B.activePointers.size > 1 || B.interaction?.mode !== "marquee-select") return;
      // A pressão deixa de ser uma região de seleção ou um toque
      B.interaction = null;
      B._pendingTapCandidate = B._pendingMouseClick = null;
      B.hideMarqueeEl();
      try { navigator.vibrate?.(25); } catch (_) { }
      this.open(press.x, press.y);
    },

    /* ---------- a imagem copiada ---------- */

    // { blob } ou { reason: "vazia" | "bloqueada" | "sem-acesso" }
    async read() {
      if (!navigator.clipboard?.read) return { reason: "sem-acesso" };
      let items;
      try { items = await navigator.clipboard.read(); } catch (_) { return { reason: "bloqueada" }; }
      for (const item of items) {
        const type = item.types.find(t => t.startsWith("image/"));
        if (type) try { return { blob: await item.getType(type) }; } catch (_) { return { reason: "bloqueada" }; }
      }
      return { reason: "vazia" };
    },

    // Chrome e Edge leem sem outro toque. Safari e Firefox só leem dentro de um clique: neles o menu mostra um botão antes
    async canReadNow() {
      if (!navigator.clipboard?.read) return true; // responde na hora que não há acesso
      try { return (await navigator.permissions.query({ name: "clipboard-read" })).state !== "denied"; } catch (_) { return false; }
    },

    /* ---------- o menu ---------- */

    async open(x, y) {
      this.close();
      const menu = this.menu = document.createElement("div");
      menu.className = "board-hold-menu";
      menu.setAttribute("role", "dialog");
      menu.setAttribute("aria-label", "Colocar uma imagem");
      menu.innerHTML = `<div class="board-hold-image"></div><button type="button" class="board-hold-action" data-act="gallery">${ICON(GALLERY)}<span>Prints e galeria</span></button>`;
      this.spot = { x, y, world: B.screenToWorld(x, y) };
      document.body.appendChild(menu);
      menu.addEventListener("click", (e) => {
        const act = e.target.closest("[data-act]")?.dataset.act, { world } = this.spot;
        if (act === "gallery") {
          this.close();
          B.triggerImageUpload(world);
        } else if (act === "read") this.show(this.read());
        else if (act === "place") {
          const { blob } = this;
          this.close();
          B.insertImageFromBlob(blob, world, "Imagem copiada");
        }
      });
      this.say("Procurando a imagem copiada…");
      if (await this.canReadNow()) await this.show(this.read(), true);
      else if (this.menu === menu) this.ask();
    },

    // quiet: tentativa sem clique. Se o navegador recusar, oferece o botão em vez de um erro
    async show(reading, quiet = false) {
      const menu = this.menu, { blob, reason } = await reading;
      if (!menu || this.menu !== menu) return;
      if (blob) {
        this.blob = blob;
        this.dropPreview();
        this.url = URL.createObjectURL(blob);
        const box = menu.querySelector(".board-hold-image");
        box.innerHTML = '<button type="button" class="board-hold-preview" data-act="place" title="Colocar na Lousa" aria-label="Colocar a imagem copiada na Lousa"><img alt="Imagem copiada"><span>Toque para colocar</span></button>';
        const img = box.querySelector("img");
        img.onload = () => this.place();
        img.src = this.url;
        this.place();
      } else if (reason === "bloqueada" && quiet) this.ask();
      else this.say({
        "vazia": "Nenhuma imagem copiada. Copie um print ou uma foto e segure a tela de novo.",
        "bloqueada": "O navegador não deixou ler a imagem copiada. Libere a área de transferência nas permissões do site.",
        "sem-acesso": "Neste endereço o navegador não permite ler a imagem copiada. Use a galeria."
      }[reason]);
    },

    ask() {
      this.menu.querySelector(".board-hold-image").innerHTML = `<button type="button" class="board-hold-action" data-act="read">${ICON(PASTE)}<span>Ver a imagem copiada</span></button>`;
      this.place();
    },

    say(text) {
      const p = document.createElement("p");
      p.textContent = text;
      this.menu.querySelector(".board-hold-image").replaceChildren(p);
      this.place();
    },

    // Acima do dedo, para a mão não cobrir; sem espaço, abaixo
    place() {
      const { menu, spot } = this;
      if (!menu) return;
      const w = menu.offsetWidth, h = menu.offsetHeight, gap = 26, above = spot.y - h - gap;
      menu.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, spot.x - w / 2))}px`;
      menu.style.top = `${above >= 8 ? above : Math.max(8, Math.min(innerHeight - h - 8, spot.y + gap))}px`;
    },

    dropPreview() {
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = null;
    },

    close() {
      this.menu?.remove();
      this.menu = this.blob = null;
      this.dropPreview();
    }
  };

  B.startImageHold = e => Hold.start(e);

  window.addEventListener("pointermove", (e) => {
    const p = Hold.press;
    if (p && p.id === e.pointerId && Math.hypot(e.clientX - p.x, e.clientY - p.y) > p.tolerance) Hold.cancel();
  }, true);
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, (e) => { if (Hold.press?.id === e.pointerId) Hold.cancel(); }, true);
  window.addEventListener("blur", () => Hold.cancel());
  // Outro dedo: é zoom ou o menu circular. Tocar fora do menu o fecha
  window.addEventListener("pointerdown", (e) => {
    if (Hold.press?.pen && e.pointerType === "touch") return; // a palma da mão, com a caneta na tela
    Hold.cancel();
    if (Hold.menu && !Hold.menu.contains(e.target)) Hold.close();
  }, true);
  window.addEventListener("wheel", () => { Hold.cancel(); Hold.close(); }, { capture: true, passive: true });
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !Hold.menu) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    Hold.close();
  }, true);

  window.BoardImageHold = Hold;
})();
