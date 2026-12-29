/* O movimento dos cartões ao arrastar: os empurrados deslizam, o que é solto pousa no lugar, e a lista minimizada o engole como um buraco. */
Object.assign(KanbanBoard, {
  CARD_SLIDE: { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
  CARD_FALL_MS: 600,
  _cardMotion: new WeakMap(), // elemento -> animação em curso

  canMoveCards() {
    return !matchMedia("(prefers-reduced-motion: reduce)").matches;
  },

  runCardMotion(el, frames, timing) {
    const animation = el.animate(frames, timing);
    this._cardMotion.set(el, animation);
    const done = () => { if (this._cardMotion.get(el) === animation) this._cardMotion.delete(el); };
    animation.finished.then(done, done);
  },

  stopCardMotion(el) {
    this._cardMotion.get(el)?.cancel();
    this._cardMotion.delete(el);
  },

  // Onde o cartão vai parar. Medir no meio do deslize faria o lugar de soltar ir e voltar sozinho
  cardRestRect(el) {
    const r = el.getBoundingClientRect();
    const moving = [el, el.closest(".kanban-group")].find(node => node && this._cardMotion.has(node));
    if (!moving) return r;
    const { m41, m42 } = new DOMMatrix(getComputedStyle(moving).transform);
    return { left: r.left - m41, right: r.right - m41, top: r.top - m42, bottom: r.bottom - m42, width: r.width, height: r.height };
  },

  /* -------------------- OS EMPURRADOS -------------------- */
  cardHosts() {
    return Array.from(document.querySelectorAll("#kanban-board-scroll [data-kanban-cards-host]"));
  },

  // Os cartões e grupos da lista, a coluna e o que vem abaixo dos cartões nela
  cardHostParts(host) {
    const column = host.closest(".kanban-column");
    const below = Array.from(column.children);
    return {
      column,
      items: Array.from(host.children).filter(el => el.dataset.kanbanGroupId || el.dataset.kanbanCardId),
      below: below.slice(below.indexOf(host) + 1)
    };
  },

  // As posições na tela agora, contando os deslizes pela metade
  snapshotCards(hosts) {
    const cards = new Map(), columns = new Map();
    hosts.forEach(host => {
      const { column, items, below } = this.cardHostParts(host);
      items.forEach(el => cards.set(el.dataset.kanbanGroupId || el.dataset.kanbanCardId, el.getBoundingClientRect()));
      columns.set(host.dataset.kanbanCardsHost, { height: column.getBoundingClientRect().height, tops: below.map(el => el.getBoundingClientRect().top) });
    });
    return { cards, columns };
  },

  // Leva cada cartão de onde estava até onde está. As medidas vêm todas antes das animações, que mudariam o tamanho da lista
  slideCardsFrom(before, hosts, skipId = null) {
    const parts = hosts.map(host => ({ host, ...this.cardHostParts(host) }));
    parts.forEach(({ column, items, below }) => [column, ...items, ...below].forEach(el => this.stopCardMotion(el)));
    const moves = [];
    parts.forEach(({ host, column, items, below }) => {
      const view = host.getBoundingClientRect();
      const inView = (r) => r.bottom > view.top && r.top < view.bottom;
      items.forEach(el => {
        const id = el.dataset.kanbanGroupId || el.dataset.kanbanCardId;
        const from = before.cards.get(id);
        if (!from || id === skipId) return;
        const to = el.getBoundingClientRect();
        const dx = from.left - to.left, dy = from.top - to.top;
        if (Math.hypot(dx, dy) < 1 || (!inView(from) && !inView(to))) return;
        moves.push([el, { transform: [`translate(${dx}px, ${dy}px)`, "none"] }]);
      });
      const old = before.columns.get(host.dataset.kanbanCardsHost);
      if (!old) return;
      const height = column.getBoundingClientRect().height;
      // A lista encolhe junto com os cartões que sobem; curta antes deles, ela os cortaria
      if (old.height > height + 1) moves.push([column, { minHeight: [`${old.height}px`, `${height}px`] }]);
      else below.forEach((el, i) => {
        const dy = old.tops[i] - el.getBoundingClientRect().top;
        if (Math.abs(dy) >= 1) moves.push([el, { transform: [`translateY(${dy}px)`, "none"] }]);
      });
    });
    moves.forEach(([el, frames]) => this.runCardMotion(el, frames, this.CARD_SLIDE));
  },

  // Abre a fresta de soltar em `host`, antes de `beforeEl`, e desliza quem ela empurrou. Sem `host`, a fresta se fecha
  moveCardPlaceholder(st, host, beforeEl = null) {
    const gap = st.placeholderEl;
    if (!gap || (gap.parentNode === host && (!host || gap.nextElementSibling === beforeEl))) return;
    const place = () => {
      if (!host) gap.remove();
      else if (beforeEl) host.insertBefore(gap, beforeEl);
      else host.appendChild(gap);
      this.tuckDraggedCard(st, host);
    };
    if (!this.canMoveCards()) {
      place();
      return;
    }
    const hosts = [...new Set([gap.closest("[data-kanban-cards-host]"), host].filter(Boolean))];
    const before = this.snapshotCards(hosts);
    place();
    this.slideCardsFrom(before, hosts);
  },

  // Na mesma lista, os cartões depois do arrastado sobem o tanto que a fresta abre: cada um anda para o lado em que vai ficar
  tuckDraggedCard(st, host) {
    const el = st.dragEl;
    if (!el) return;
    el.style.marginBottom = "";
    if (!host || el.parentNode !== host) return;
    const items = Array.from(host.children);
    const room = items.slice(items.indexOf(el) + 1).reduce((sum, item) => sum + (item === st.placeholderEl ? 0 : item.offsetHeight), 0);
    const shift = st.placeholderEl.offsetHeight + (parseFloat(getComputedStyle(host).rowGap) || 0);
    // Com pouco cartão depois dele, o arrastado passaria do fim da lista e criaria uma rolagem
    if (room >= shift) el.style.marginBottom = `${-shift}px`;
  },

  // Soltar antes de `beforeEl` deixaria o cartão onde ele já está?
  isCardOwnPlace(st, host, beforeEl) {
    if (!st.dragEl || st.dragEl.parentNode !== host) return false;
    const items = Array.from(host.children).filter(el => el !== st.placeholderEl);
    return (items[items.indexOf(st.dragEl) + 1] || null) === beforeEl;
  },

  /* -------------------- O CARTÃO SOLTO -------------------- */
  // Chamada antes de desfazer o arraste, com tudo ainda no lugar. Devolve null se não há o que animar
  captureCardDrop(st) {
    if (st.kind !== "card" || !st.ghostEl || !this.canMoveCards()) return null;
    const drop = { id: st.id, ghost: null, before: this.snapshotCards(this.cardHosts()) };
    if (st.groupTargetId || !st.targetListId) return drop;
    // Em transform separado por função: com scale(0), o navegador não consegue misturar duas matrizes
    const style = getComputedStyle(st.ghostEl), m = new DOMMatrix(style.transform);
    drop.ghost = st.ghostEl;
    drop.left = parseFloat(st.ghostEl.style.left);
    drop.top = parseFloat(st.ghostEl.style.top);
    drop.offsetX = st.offsetX;
    drop.offsetY = st.offsetY;
    drop.width = st.width;
    drop.opacity = style.opacity;
    drop.pose = { x: m.e, y: m.f, turn: Math.atan2(m.b, m.a) * 180 / Math.PI, scale: Math.hypot(m.a, m.b) };
    const hole = st.miniEl || st.setNameEl;
    if (hole) drop.hole = { rect: hole.getBoundingClientRect(), color: getComputedStyle(hole).getPropertyValue("--kb-set") };
    return drop;
  },

  // Chamada depois de redesenhar as listas
  playCardDrop(drop) {
    if (!drop) return;
    if (drop.ghost) {
      this.makeCloneInert(drop.ghost);
      if (drop.hole) this.dropCardInHole(drop);
      else this.landCard(drop);
    }
    this.slideCardsFrom(drop.before, this.cardHosts(), drop.id);
  },

  cardPose({ x, y, turn, scale }) {
    return `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`;
  },

  removeAfter(el, animation) {
    const done = () => el.remove();
    animation.finished.then(done, done);
  },

  // A cópia segue até o lugar do cartão, que só aparece na chegada
  landCard({ id, ghost, left, top, width, opacity, pose }) {
    const card = document.querySelector(`#kanban-board-scroll [data-kanban-card-id="${CSS.escape(id)}"]`);
    const from = { transform: this.cardPose(pose), opacity, width: `${width}px` };
    if (!card) {
      // O filtro da lista esconde o cartão: não há onde pousar
      this.removeAfter(ghost, ghost.animate([from, { ...from, opacity: 0 }], { ...this.CARD_SLIDE, fill: "forwards" }));
      return;
    }
    const to = card.getBoundingClientRect();
    const end = { transform: this.cardPose({ x: to.left - left, y: to.top - top, turn: 0, scale: 1 }), opacity: 1, width: `${to.width}px` };
    (card.closest(".kanban-group") || card).animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], this.CARD_SLIDE.duration);
    this.removeAfter(ghost, ghost.animate([from, end], { ...this.CARD_SLIDE, fill: "forwards" }));
  },

  // O buraco abre no meio da lista, o cartão sobe um pouco, cai girando até sumir no fundo, e o buraco se fecha
  dropCardInHole({ ghost, left, top, offsetX, offsetY, opacity, pose, hole }) {
    const { rect, color } = hole;
    const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
    const size = Math.min(112, rect.width * 0.8, rect.height * 0.9);
    const el = document.createElement("div");
    el.className = "kanban-card-hole";
    el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, { left: `${centerX - size / 2}px`, top: `${centerY - size / 2}px`, width: `${size}px`, height: `${size}px` });
    if (color) el.style.setProperty("--kb-set", color);
    document.body.appendChild(el);
    this.removeAfter(el, el.animate([
      { transform: "scale(0)", easing: "cubic-bezier(0.2, 0.9, 0.3, 1.15)" },
      { transform: "scale(1)", offset: 0.35 },
      { transform: "scale(1)", offset: 0.75, easing: "ease-in" },
      { transform: "scale(0)" }
    ], { duration: this.CARD_FALL_MS * 1.25, fill: "both" }));

    // O cartão gira e encolhe em torno do ponto em que foi pego: é esse ponto que vai ao centro
    const x = centerX - left - offsetX, y = centerY - top - offsetY;
    const between = (a, b, t) => a + (b - a) * t;
    this.removeAfter(ghost, ghost.animate([
      { transform: this.cardPose(pose), opacity, easing: "ease-out" },
      { transform: this.cardPose({ x: between(pose.x, x, 0.3), y: between(pose.y, y, 0.3), turn: pose.turn, scale: Math.min(1, pose.scale * 1.25) }), opacity: 1, offset: 0.3, easing: "cubic-bezier(0.5, 0, 0.85, 0.6)" },
      { transform: this.cardPose({ x, y, turn: pose.turn + 28, scale: 0 }), opacity: 1 }
    ], { duration: this.CARD_FALL_MS, fill: "forwards" }));
  }
});
