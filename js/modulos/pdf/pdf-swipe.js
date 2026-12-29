/* Deslizar para os lados passa a página, no modo "Uma página". O toque nas laterais (pdf-gestures.js) continua valendo.
   Vale com o dedo, com o touchpad (rolagem para os lados) e com o mouse, arrastando a partir de uma parte sem texto. */
Object.assign(window.PDFViewerParts ||= {}, {
  pageSwipe: null, // { x, y, time, mouse, wrap (depois que vira um deslizar), dx }

  canSwipePage() {
    if (!this.pdfDoc || APP.pdfViewMode !== "single" || !this.isPanelVisible()) return false;
    // Desenhando, apagando ou selecionando traços, o dedo é da ferramenta
    return !APP.pdfMarkMode || APP.pdfMarkTool === "text";
  },

  // Com a página ampliada, arrastar para o lado anda por ela: só passa a página quem já está na borda
  isSwipeFree(vp, dir) {
    const room = vp.scrollWidth - vp.clientWidth;
    return room <= 4 || (dir > 0 ? vp.scrollLeft >= room - 2 : vp.scrollLeft <= 2);
  },

  hasPageTo(dir) {
    const target = this.currentPage + dir;
    return target >= 1 && target <= this.numPages;
  },

  // Devolve true enquanto o movimento é um deslizar
  moveSwipe(vp, x, y) {
    const swipe = this.pageSwipe;
    if (!swipe) return false;
    const dx = x - swipe.x, dy = y - swipe.y;
    if (!swipe.wrap) {
      if (Math.hypot(dx, dy) < 6) return false;
      const selecting = !swipe.mouse && !!String(window.getSelection?.() || "").trim();
      const held = !swipe.mouse && performance.now() - swipe.time > 450; // dedo parado antes: é seleção de texto
      const wrap = vp.querySelector("#pdf-pages-stage > .pdf-page-wrap:not(.pdf-turn-ghost)");
      if (!wrap || selecting || held || Math.abs(dx) < Math.abs(dy) * 1.3 || !this.isSwipeFree(vp, dx < 0 ? 1 : -1)) {
        this.pageSwipe = null;
        return false;
      }
      swipe.wrap = wrap;
      wrap.classList.remove("pdf-turn-next", "pdf-turn-prev"); // a animação de entrada venceria o transform daqui
      wrap.style.transition = "none";
      vp.classList.add("is-swiping");
      if (swipe.mouse) window.getSelection?.()?.removeAllRanges();
    }
    swipe.dx = dx;
    // Sem página para aquele lado, ela resiste
    const shift = this.hasPageTo(dx < 0 ? 1 : -1) ? dx : dx * 0.22;
    swipe.wrap.style.transform = `translateX(${shift}px)`;
    swipe.wrap.style.opacity = String(1 - Math.min(0.45, Math.abs(shift) / Math.max(1, vp.clientWidth)));
    return true;
  },

  async endSwipe(vp, cancelled = false) {
    const swipe = this.pageSwipe;
    this.pageSwipe = null;
    if (!swipe?.wrap) return;
    const { wrap, dx } = swipe;
    const dir = dx < 0 ? 1 : -1, way = Math.abs(dx);
    const fast = way > 35 && way / Math.max(1, performance.now() - swipe.time) > 0.35;
    const turn = !cancelled && this.hasPageTo(dir) && (way > Math.min(110, vp.clientWidth * 0.2) || fast);
    if (swipe.mouse) this.lastStrokeFinishTime = performance.now(); // o clique que vem ao soltar não abre um comentário

    wrap.style.transition = calmMotion() ? "none" : "transform 0.2s ease-out, opacity 0.2s ease-out";
    if (turn) {
      wrap.style.transform = `translateX(${-dir * vp.clientWidth * 0.6}px)`;
      wrap.style.opacity = "0";
      try { await this.stepPage(dir); } catch (err) { console.warn("Erro ao passar a página:", err); }
    }
    // Voltou ao lugar, ou a página nova não pôde ser mostrada: a atual não pode ficar escondida
    if (!wrap.classList.contains("pdf-turn-ghost")) {
      wrap.style.transform = "";
      wrap.style.opacity = "";
      if (!calmMotion()) await new Promise((done) => setTimeout(done, 210));
      if (this.pageSwipe?.wrap !== wrap) wrap.style.transition = "";
    }
    if (!this.pageSwipe?.wrap) vp.classList.remove("is-swiping");
  },

  bindPageSwipe(vp) {
    const start = (x, y, mouse) => { this.pageSwipe = { x, y, mouse, time: performance.now(), wrap: null, dx: 0 }; };

    vp.addEventListener("touchstart", (e) => {
      if (e.touches.length > 1) return void this.endSwipe(vp, true); // virou pinça
      if (this.canSwipePage() && !e.target.closest("button, .pdf-link-chip")) start(e.touches[0].clientX, e.touches[0].clientY, false);
    }, { passive: true });
    vp.addEventListener("touchmove", (e) => {
      if (!this.pageSwipe || e.touches.length !== 1) return;
      if (!e.cancelable) return void this.endSwipe(vp, true); // o navegador já está rolando
      if (this.moveSwipe(vp, e.touches[0].clientX, e.touches[0].clientY)) e.preventDefault();
    }, { passive: false });
    vp.addEventListener("touchend", () => this.endSwipe(vp));
    vp.addEventListener("touchcancel", () => this.endSwipe(vp, true));

    // Mouse: sobre o texto, arrastar continua selecionando
    vp.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || APP.pdfMarkMode || !this.canSwipePage()) return;
      if (!e.target.closest("#pdf-pages-stage") || e.target.closest(".textLayer span, button, .pdf-link-chip")) return;
      start(e.clientX, e.clientY, true);
    });
    document.addEventListener("pointermove", (e) => {
      if (!this.pageSwipe?.mouse || e.pointerType !== "mouse") return;
      if (!(e.buttons & 1)) return void this.endSwipe(vp, true); // o botão foi solto fora da janela
      if (this.moveSwipe(vp, e.clientX, e.clientY)) e.preventDefault();
    });
    document.addEventListener("pointerup", (e) => { if (this.pageSwipe?.mouse && e.pointerType === "mouse") this.endSwipe(vp); });

    // Touchpad: uma página por gesto. O embalo que vem depois não conta, até a rolagem parar
    let sum = 0, turned = false, quiet = 0;
    vp.addEventListener("wheel", (e) => {
      if (e.ctrlKey || e.metaKey || !this.canSwipePage() || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) return;
      const dir = e.deltaX > 0 ? 1 : -1;
      if (!turned && !this.isSwipeFree(vp, dir)) return;
      e.preventDefault();
      clearTimeout(quiet);
      quiet = setTimeout(() => { sum = 0; turned = false; }, 180);
      if (turned) return;
      sum += e.deltaX * (e.deltaMode === 1 ? 16 : 1);
      if (Math.abs(sum) < 60) return;
      turned = true;
      this.stepPage(sum > 0 ? 1 : -1);
    }, { passive: false });
  }
});
