/* Menu circular flutuante ao tirar o mouse da janela do cartão: Salvar e Sair sem salvar,
   no mesmo visual de vidro e setores dos menus circulares do app. */
Object.assign(KanbanBoard, {
  CARD_EXIT_RADIAL: {
    SIZE: 168,
    INNER: 28,
    OUTER: 76,
    LIFT: 7,
    ICON_R: 52,
    ZONE_R: 92,
    MARGIN: 14,
    GAP_RAD: 0.055
  },

  CARD_EXIT_ICONS: {
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>',
    discard: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/><path d="M3 3l18 18" stroke-width="2.2"/>'
  },

  CARD_EXIT_LABELS: {
    save: "Salvar cartão",
    discard: "Sair sem salvar"
  },

  startCardExitRadial() {
    this.stopCardExitRadial();
    const modal = document.getElementById("kanban-card-modal");
    if (!modal || modal.classList.contains("hidden")) return;

    const st = {
      el: null,
      cx: 0,
      cy: 0,
      tx: 0,
      ty: 0,
      mx: 0,
      my: 0,
      visible: false,
      chasing: false,
      hovered: null,
      raf: 0,
      lastTs: 0,
      onMove: (e) => this.onCardExitRadialMove(e),
      onLeave: (e) => {
        if (!e || e.relatedTarget == null) this.hideCardExitRadial();
      },
      onBlur: () => this.hideCardExitRadial()
    };

    this._cardExitRadial = st;
    window.addEventListener("pointermove", st.onMove, true);
    document.documentElement.addEventListener("pointerleave", st.onLeave);
    window.addEventListener("blur", st.onBlur);
  },

  ensureCardExitRadialEl() {
    const st = this._cardExitRadial;
    if (!st) return null;
    if (st.el) return st.el;

    const modal = document.getElementById("kanban-card-modal");
    if (!modal || modal.classList.contains("hidden")) return null;

    const cfg = this.CARD_EXIT_RADIAL;
    const half = cfg.SIZE / 2;
    const pt = (r, a) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`;
    const arcPath = (a, b) => {
      const large = b - a > Math.PI ? 1 : 0;
      return `M${pt(cfg.INNER, a)}L${pt(cfg.OUTER, a)}A${cfg.OUTER} ${cfg.OUTER} 0 ${large} 1 ${pt(cfg.OUTER, b)}L${pt(cfg.INNER, b)}A${cfg.INNER} ${cfg.INNER} 0 ${large} 0 ${pt(cfg.INNER, a)}Z`;
    };
    const edge = Math.PI / 2 - cfg.GAP_RAD;
    const corner = (r, side) => `${(cfg.LIFT + Math.cos(edge) * r).toFixed(2)} ${(side * Math.sin(edge) * r).toFixed(2)}`;
    const coneD = `M0 0L${corner(cfg.INNER, -1)}L${corner(cfg.OUTER, -1)}A${cfg.OUTER} ${cfg.OUTER} 0 0 1 ${corner(cfg.OUTER, 1)}L${corner(cfg.INNER, 1)}Z`;
    const iconLifted = cfg.ICON_R + cfg.LIFT;
    const svgIcon = (body) => `<svg width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;

    const el = document.createElement("div");
    el.id = "kanban-card-exit-radial";
    el.className = "kb-exit-radial";
    el.setAttribute("role", "menu");
    el.setAttribute("aria-label", "Ações ao sair do cartão");
    el.setAttribute("data-open", "false");
    el.innerHTML = `
      <div class="kb-exit-radial-body">
        <div class="kb-exit-ring"></div>
        <svg class="kb-exit-fx" viewBox="-${half} -${half} ${cfg.SIZE} ${cfg.SIZE}" aria-hidden="true">
          <defs>
            <radialGradient id="kb-exit-beam-save" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${cfg.OUTER + cfg.LIFT}">
              <stop offset="0" stop-color="#10b981" stop-opacity="0.34"/>
              <stop offset="0.6" stop-color="#10b981" stop-opacity="0.22"/>
              <stop offset="1" stop-color="#10b981" stop-opacity="0.1"/>
            </radialGradient>
            <radialGradient id="kb-exit-aura-save">
              <stop offset="0" stop-color="#34d399" stop-opacity="0.5"/>
              <stop offset="0.6" stop-color="#10b981" stop-opacity="0.24"/>
              <stop offset="1" stop-color="#10b981" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="kb-exit-beam-discard" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="${cfg.OUTER + cfg.LIFT}">
              <stop offset="0" stop-color="#f43f5e" stop-opacity="0.34"/>
              <stop offset="0.6" stop-color="#f43f5e" stop-opacity="0.22"/>
              <stop offset="1" stop-color="#f43f5e" stop-opacity="0.1"/>
            </radialGradient>
            <radialGradient id="kb-exit-aura-discard">
              <stop offset="0" stop-color="#fda4af" stop-opacity="0.5"/>
              <stop offset="0.6" stop-color="#f43f5e" stop-opacity="0.24"/>
              <stop offset="1" stop-color="#f43f5e" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <path class="kb-exit-slice" data-action="discard" d="${arcPath(Math.PI / 2 + cfg.GAP_RAD, (Math.PI * 3) / 2 - cfg.GAP_RAD)}" style="--lx:-${cfg.LIFT}px; --ly:0px"/>
          <path class="kb-exit-slice" data-action="save" d="${arcPath(-Math.PI / 2 + cfg.GAP_RAD, Math.PI / 2 - cfg.GAP_RAD)}" style="--lx:${cfg.LIFT}px; --ly:0px"/>
          <g class="kb-exit-beam">
            <g class="kb-exit-ray">
              <path class="kb-exit-cone" d="${coneD}" fill="url(#kb-exit-beam-save)"/>
              <path class="kb-exit-mist" d="M14 0L${iconLifted - 16} 0"/>
            </g>
            <g class="kb-exit-target" transform="translate(${iconLifted} 0)">
              <circle r="24" fill="url(#kb-exit-aura-save)"/>
            </g>
          </g>
        </svg>
        <div class="kb-exit-hub" aria-hidden="true"><span class="kb-exit-hub-dot"></span></div>
        <button type="button" role="menuitem" class="kb-exit-item" data-action="discard" data-hovered="false"
          title="${this.CARD_EXIT_LABELS.discard}" aria-label="${this.CARD_EXIT_LABELS.discard}"
          style="--rx:-${cfg.ICON_R}px; --ry:0px; --rx-hover:-${iconLifted}px; --ry-hover:0px;">${svgIcon(this.CARD_EXIT_ICONS.discard)}</button>
        <button type="button" role="menuitem" class="kb-exit-item" data-action="save" data-hovered="false"
          title="${this.CARD_EXIT_LABELS.save}" aria-label="${this.CARD_EXIT_LABELS.save}"
          style="--rx:${cfg.ICON_R}px; --ry:0px; --rx-hover:${iconLifted}px; --ry-hover:0px;">${svgIcon(this.CARD_EXIT_ICONS.save)}</button>
        <div class="pdf-radial-caption kb-exit-caption" data-visible="false"></div>
      </div>`;

    const runAction = (action, ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (action === "save") this.saveCardModal();
      else if (action === "discard") this.closeCardWindow();
    };

    el.querySelectorAll(".kb-exit-slice").forEach((slice) => {
      slice.addEventListener("click", (ev) => runAction(slice.dataset.action, ev));
    });
    el.querySelectorAll(".kb-exit-item").forEach((btn) => {
      const action = btn.dataset.action;
      btn.addEventListener("click", (ev) => runAction(action, ev));
      btn.addEventListener("pointerenter", () => this.setCardExitRadialHover(action));
      btn.addEventListener("focus", () => this.setCardExitRadialHover(action));
      btn.addEventListener("blur", () => {
        if (st.hovered === action) this.setCardExitRadialHover(null);
      });
    });

    modal.appendChild(el);
    st.el = el;
    return el;
  },

  stopCardExitRadial() {
    const st = this._cardExitRadial;
    if (!st) return;
    this._cardExitRadial = null;
    if (st.raf) cancelAnimationFrame(st.raf);
    window.removeEventListener("pointermove", st.onMove, true);
    document.documentElement?.removeEventListener?.("pointerleave", st.onLeave);
    window.removeEventListener("blur", st.onBlur);
    st.el?.remove();
  },

  hideCardExitRadial() {
    const st = this._cardExitRadial;
    if (!st) return;
    if (st.raf) {
      cancelAnimationFrame(st.raf);
      st.raf = 0;
    }
    st.chasing = false;
    if (st.hovered) this.setCardExitRadialHover(null);
    if (!st.visible) return;
    st.visible = false;
    st.el?.setAttribute("data-open", "false");
  },

  cardExitRadialBlocked(e) {
    if (this._finishCardMorph) return true;
    const modal = document.getElementById("kanban-card-modal");
    if (!modal || modal.classList.contains("hidden")) return true;
    if (e?.pointerType === "touch") return true;
    if (this.descFullscreenOpen) return true;
    const fs = document.getElementById("kanban-desc-fullscreen-overlay");
    if (fs && !fs.classList.contains("hidden")) return true;
    if (typeof ColorPicker !== "undefined" && ColorPicker.isOpen) return true;
    if (e?.target?.closest?.(".kb-color-popover, .kanban-filter-menu")) return true;
    const confirming = document.getElementById("confirm-modal");
    if (confirming && !confirming.classList.contains("hidden")) return true;
    if (this._chkDrag?.active) return true;
    if (document.getElementById("kanban-list-radial")) return true;
    return false;
  },

  clampCardExitRadial(x, y) {
    const cfg = this.CARD_EXIT_RADIAL;
    const padX = Math.min(cfg.OUTER + cfg.LIFT + cfg.MARGIN, window.innerWidth / 2);
    const padY = Math.min(cfg.OUTER + cfg.LIFT + cfg.MARGIN, window.innerHeight / 2);
    return {
      x: Math.min(Math.max(x, padX), Math.max(padX, window.innerWidth - padX)),
      y: Math.min(Math.max(y, padY), Math.max(padY, window.innerHeight - padY))
    };
  },

  applyCardExitRadialPos() {
    const st = this._cardExitRadial;
    if (!st || !st.el) return;
    st.el.style.setProperty("--fx", `${st.cx.toFixed(1)}px`);
    st.el.style.setProperty("--fy", `${st.cy.toFixed(1)}px`);
  },

  setCardExitRadialHover(action) {
    const st = this._cardExitRadial;
    if (!st || st.hovered === action) return;
    st.hovered = action || null;
    if (!st.el) return;

    st.el.querySelectorAll(".kb-exit-item").forEach((btn) => {
      btn.setAttribute("data-hovered", String(btn.dataset.action === st.hovered));
    });
    st.el.querySelectorAll(".kb-exit-slice").forEach((slice) => {
      slice.classList.toggle("is-on", slice.dataset.action === st.hovered);
    });

    const caption = st.el.querySelector(".kb-exit-caption");
    if (caption) {
      caption.textContent = st.hovered ? (this.CARD_EXIT_LABELS[st.hovered] || "") : "";
      caption.setAttribute("data-visible", String(!!st.hovered));
    }

    const beam = st.el.querySelector(".kb-exit-beam");
    if (!beam) return;
    beam.classList.toggle("is-on", !!st.hovered);
    if (!st.hovered) return;
    beam.setAttribute("data-action", st.hovered);
    beam.style.transform = `rotate(${st.hovered === "save" ? 0 : 180}deg)`;
    beam.querySelector(".kb-exit-cone")?.setAttribute("fill", `url(#kb-exit-beam-${st.hovered})`);
    beam.querySelector(".kb-exit-target circle")?.setAttribute("fill", `url(#kb-exit-aura-${st.hovered})`);

    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    beam.querySelector(".kb-exit-ray")?.animate?.(
      [{ transform: "scaleX(0.1)", opacity: 0 }, { transform: "scaleX(1)", opacity: 1 }],
      { duration: 170, easing: "ease-in" }
    );
    beam.querySelector(".kb-exit-target circle")?.animate?.(
      [{ opacity: 0 }, { opacity: 0.5 }],
      { delay: 140, duration: 280, fill: "backwards", easing: "ease-out" }
    );
  },

  cardExitRadialHit(mx, my) {
    const st = this._cardExitRadial;
    if (!st || !st.visible) return null;
    const cfg = this.CARD_EXIT_RADIAL;
    const dist = Math.hypot(mx - st.cx, my - st.cy);
    if (dist < cfg.INNER || dist > cfg.OUTER + cfg.LIFT) return null;
    return mx < st.cx ? "discard" : "save";
  },

  isInsideCardModalWin(mx, my, target) {
    if (target?.closest?.(".kanban-card-win")) return true;
    const win = document.getElementById("kanban-card-modal")?.querySelector(".kanban-card-win");
    if (!win) return false;
    const r = win.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom;
  },

  stepCardExitRadial(ts) {
    const st = this._cardExitRadial;
    if (!st || !st.visible || !st.chasing) {
      if (st) st.raf = 0;
      return;
    }
    const dt = st.lastTs ? Math.min(0.05, Math.max(0.001, (ts - st.lastTs) / 1000)) : 1 / 60;
    st.lastTs = ts;
    const k = 1 - Math.exp(-14 * dt);
    const dx = st.tx - st.cx;
    const dy = st.ty - st.cy;
    if (Math.hypot(dx, dy) < 0.75) {
      st.cx = st.tx;
      st.cy = st.ty;
      st.chasing = false;
      st.raf = 0;
      this.applyCardExitRadialPos();
      this.setCardExitRadialHover(this.cardExitRadialHit(st.mx, st.my));
      return;
    }
    st.cx += dx * k;
    st.cy += dy * k;
    this.applyCardExitRadialPos();
    st.raf = requestAnimationFrame((nextTs) => this.stepCardExitRadial(nextTs));
  },

  onCardExitRadialMove(e) {
    const st = this._cardExitRadial;
    if (!st) return;
    if (this.cardExitRadialBlocked(e)) {
      this.hideCardExitRadial();
      return;
    }
    const mx = e.clientX;
    const my = e.clientY;
    st.mx = mx;
    st.my = my;

    if (this.isInsideCardModalWin(mx, my, e.target)) {
      this.hideCardExitRadial();
      return;
    }

    const cfg = this.CARD_EXIT_RADIAL;
    if (!st.visible) {
      const el = this.ensureCardExitRadialEl();
      if (!el) return;
      const pos = this.clampCardExitRadial(mx, my);
      st.cx = st.tx = pos.x;
      st.cy = st.ty = pos.y;
      st.chasing = false;
      st.visible = true;
      this.applyCardExitRadialPos();
      this.setCardExitRadialHover(null);
      el.setAttribute("data-open", "true");
      return;
    }

    if (st.chasing) {
      const next = this.clampCardExitRadial(mx, my);
      st.tx = next.x;
      st.ty = next.y;
      return;
    }

    const dist = Math.hypot(mx - st.cx, my - st.cy);
    if (dist <= cfg.ZONE_R) {
      this.setCardExitRadialHover(this.cardExitRadialHit(mx, my));
      return;
    }

    const next = this.clampCardExitRadial(mx, my);
    if (Math.hypot(next.x - st.cx, next.y - st.cy) <= 4) {
      this.setCardExitRadialHover(this.cardExitRadialHit(mx, my));
      return;
    }

    this.setCardExitRadialHover(null);
    st.tx = next.x;
    st.ty = next.y;
    const reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      st.cx = st.tx;
      st.cy = st.ty;
      st.chasing = false;
      this.applyCardExitRadialPos();
      this.setCardExitRadialHover(this.cardExitRadialHit(mx, my));
      return;
    }
    st.chasing = true;
    st.lastTs = 0;
    if (!st.raf) st.raf = requestAnimationFrame((ts) => this.stepCardExitRadial(ts));
  }
});
