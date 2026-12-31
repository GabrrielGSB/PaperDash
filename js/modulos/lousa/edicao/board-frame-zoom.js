/**
 * Região de apresentação maior do que a tela no zoom atual: um aviso surge da Lousa, no ponto em que ela caiu, e pergunta se é
 * para ajustar. Com a resposta, ele é sugado de volta para o mesmo ponto, e só então o zoom muda.
 */
(() => {
  const B = BoardEditor;
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let open = null; // { el, spot, nodeId, busy }

  // De onde o aviso sai e para onde volta, contado a partir do meio dele
  function journey(el, spot) {
    const r = el.getBoundingClientRect(), x = spot.x - r.left - r.width / 2, y = spot.y - r.top - r.height / 2;
    const at = (k, sx, sy, blur, opacity) => ({ transform: `translate(${x * k}px, ${y * k}px) scale(${sx}, ${sy})`, filter: `blur(${blur}px)`, opacity });
    return {
      // Nasce como uma gota no ponto, estica ao sair e assenta
      rise: [at(1, 0.02, 0.02, 6, 0), { ...at(0.75, 0.2, 0.34, 3, 0.9), offset: 0.3 }, { ...at(-0.03, 1.05, 0.96, 0, 1), offset: 0.75 }, at(0, 1, 1, 0, 1)],
      // Incha um pouco, afina na direção do ponto e some nele
      sink: [at(0, 1, 1, 0, 1), { ...at(-0.02, 1.04, 0.97, 0, 1), offset: 0.18 }, { ...at(0.55, 0.3, 0.5, 2, 1), offset: 0.7 }, at(1, 0.02, 0.02, 6, 0)]
    };
  }

  // A onda na superfície da Lousa quando o aviso sai ou entra
  function ripple(vp, spot, inward) {
    const ring = document.createElement("i");
    ring.className = "board-frame-ripple";
    const box = vp.getBoundingClientRect();
    ring.style.left = `${spot.x - box.left}px`;
    ring.style.top = `${spot.y - box.top}px`;
    vp.appendChild(ring);
    const frames = [{ transform: "scale(0.1)", opacity: 0.9 }, { transform: "scale(1)", opacity: 0 }];
    ring.animate(inward ? [{ transform: "scale(1)", opacity: 0 }, { transform: "scale(0.1)", opacity: 0.9 }] : frames, { duration: 480, easing: "ease-out" }).finished.finally(() => ring.remove());
  }

  async function answer(yes) {
    const now = open;
    if (!now || now.busy) return;
    now.busy = true;
    const { el, spot, nodeId } = now;
    el.style.pointerEvents = "none";
    if (!calm()) {
      ripple(el.parentElement, spot, true);
      await el.animate(journey(el, spot).sink, { duration: 420, easing: "ease-in", fill: "forwards" }).finished.catch(() => {});
    }
    el.remove();
    if (open === now) open = null;
    const node = yes && B.findItem("node", nodeId); // pode ter sido apagada enquanto o aviso estava aberto
    if (node) B.zoomToFrame(node);
  }

  Object.assign(B, {
    frameTooBig(node) {
      const vp = document.getElementById("board-viewport"), zoom = this.board?.viewport?.zoom || 1;
      return !!vp?.clientWidth && (node.w * zoom > vp.clientWidth || node.h * zoom > vp.clientHeight);
    },

    // Chamado depois de uma região ser colocada
    offerFrameZoom(node) {
      open?.el.remove();
      open = null;
      const vp = document.getElementById("board-viewport");
      if (!node || !vp || !this.frameTooBig(node)) return;
      const box = vp.getBoundingClientRect(), mid = this.worldToScreen(node.x + node.w / 2, node.y + node.h / 2);
      const keep = (v, size) => Math.max(24, Math.min(size - 24, v));
      const spot = { x: box.left + keep(mid.x, box.width), y: box.top + keep(mid.y, box.height) };
      const el = document.createElement("div");
      el.className = "board-frame-warning";
      el.setAttribute("role", "alertdialog");
      el.setAttribute("aria-labelledby", "board-frame-warning-text");
      el.innerHTML = `
        <p id="board-frame-warning-text">Zoom muito alto para a região de apresentação posicionada.</p>
        <b>Ajustar o zoom?</b>
        <div>
          <button type="button" class="nav-icon-3d header-action-3d kb-win-btn" data-answer="no">Não</button>
          <button type="button" class="nav-icon-3d header-action-3d kb-win-btn" data-answer="yes" data-active="true">Sim</button>
        </div>`;
      for (const type of ["pointerdown", "dblclick", "wheel", "contextmenu", "keydown"]) el.addEventListener(type, e => e.stopPropagation());
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        const choice = e.target.closest("[data-answer]")?.dataset.answer;
        if (choice) answer(choice === "yes");
      });
      vp.appendChild(el);
      open = { el, spot, nodeId: node.id, busy: false };
      if (!calm()) {
        const wait = 260; // a região termina de cair antes
        el.animate(journey(el, spot).rise, { duration: 560, delay: wait, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "backwards" });
        setTimeout(() => { if (open?.el === el) ripple(vp, spot, false); }, wait);
      }
      el.querySelector('[data-answer="yes"]').focus({ preventScroll: true });
    },

    // Leva a região inteira para o meio da tela, com uma folga em volta
    zoomToFrame(node) {
      const vp = document.getElementById("board-viewport");
      if (!vp?.clientWidth) return;
      const room = 40, title = 34; // o nome da região fica em cima dela
      const zoom = Math.max(0.01, Math.min(1, (vp.clientWidth - room * 2) / node.w, (vp.clientHeight - room * 2 - title) / node.h));
      const from = { ...this.board.viewport }, board = this.board;
      const to = { panX: vp.clientWidth / 2 - (node.x + node.w / 2) * zoom, panY: (vp.clientHeight + title) / 2 - (node.y + node.h / 2) * zoom, zoom };
      const set = (view) => { Object.assign(board.viewport, view); this.applyViewportTransform(); };
      const finish = () => { set(to); this.scheduleSave(); };
      if (calm()) return finish();
      // O ponto do mundo no meio da tela e o zoom andam juntos; o zoom em proporção, para o ritmo parecer constante
      const w2 = vp.clientWidth / 2, h2 = vp.clientHeight / 2, center = v => [(w2 - v.panX) / v.zoom, (h2 - v.panY) / v.zoom];
      const [ax, ay] = center(from), [bx, by] = center(to), began = performance.now();
      let last = "";
      const step = (now) => {
        // Outra lousa, ou a pessoa mexeu na tela no meio do caminho: quem manda é ela
        if (this.board !== board || (last && last !== JSON.stringify(board.viewport))) return;
        const t = Math.min(1, Math.max(0, now - began) / 420), k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
        if (t >= 1) return finish();
        const z = from.zoom * (to.zoom / from.zoom) ** k;
        set({ zoom: z, panX: w2 - (ax + (bx - ax) * k) * z, panY: h2 - (ay + (by - ay) * k) * z });
        last = JSON.stringify(board.viewport);
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !open?.el.isConnected) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    answer(false);
  }, true);
})();
