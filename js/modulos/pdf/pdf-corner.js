/* Os botões do canto de baixo (tela cheia e configurações) e a opção que os oculta.
   Ocultos, eles deixam de receber cliques, mas o lugar deles não: um toque ali só os traz de volta. */
Object.assign(window.PDFViewerParts ||= {}, {
  CORNER_TIMES: [3, 5, 10, 30, 60],
  cornerHide: "never", // never | once (some agora e volta de vez no toque) | timer (some sempre que passa o tempo)
  cornerSeconds: 5,
  cornerTimer: null,

  initCorner() {
    const corner = document.getElementById("pdf-corner");
    if (!corner) return;
    const mode = localStorage.getItem("paperdash-pdf-botoes-ocultar");
    const seconds = Number(localStorage.getItem("paperdash-pdf-botoes-segundos"));
    if (["once", "timer"].includes(mode)) this.cornerHide = mode;
    if (this.CORNER_TIMES.includes(seconds)) this.cornerSeconds = seconds;

    corner.addEventListener("click", () => this.revealCorner());
    corner.addEventListener("focusin", () => this.revealCorner()); // quem chega pelo teclado
    // Com o mouse em cima dos botões, o tempo não corre
    corner.addEventListener("pointerenter", () => clearTimeout(this.cornerTimer));
    corner.addEventListener("pointerleave", () => this.restartCornerTimer());
    this.applyCornerHide();
  },

  isCornerHidden() {
    return !!document.getElementById("pdf-corner")?.classList.contains("is-hidden");
  },

  setCornerHidden(hidden) {
    const corner = document.getElementById("pdf-corner");
    if (!corner) return;
    // Sem isto, voltar para a janela do navegador devolveria o foco ao botão, e ele reapareceria sozinho
    if (hidden && corner.contains(document.activeElement)) document.activeElement.blur();
    corner.classList.toggle("is-hidden", hidden);
  },

  applyCornerHide() {
    this.setCornerHidden(this.cornerHide === "once");
    this.restartCornerTimer();
  },

  restartCornerTimer() {
    clearTimeout(this.cornerTimer);
    if (this.cornerHide !== "timer" || this.isCornerHidden()) return;
    this.cornerTimer = setTimeout(() => {
      // Com as configurações abertas, a conta recomeça: os botões somem depois que a janela fecha
      const settings = document.getElementById("pdf-settings-modal");
      if (settings && !settings.classList.contains("hidden")) return this.restartCornerTimer();
      this.setCornerHidden(true);
    }, this.cornerSeconds * 1000);
  },

  revealCorner() {
    if (this.isCornerHidden()) {
      this.setCornerHidden(false);
      if (this.cornerHide === "once") return this.setCornerHide("never");
    }
    this.restartCornerTimer();
  },

  setCornerHide(mode, seconds = this.cornerSeconds) {
    this.cornerHide = mode;
    this.cornerSeconds = seconds;
    try {
      if (mode === "never") localStorage.removeItem("paperdash-pdf-botoes-ocultar");
      else localStorage.setItem("paperdash-pdf-botoes-ocultar", mode);
      localStorage.setItem("paperdash-pdf-botoes-segundos", String(seconds));
    } catch (e) { }
    this.applyCornerHide();
    this.renderCornerOptions();
  },

  renderCornerOptions() {
    const host = document.getElementById("pdf-corner-options");
    if (!host) return;
    const choice = (on, action, text) => `<button type="button" aria-pressed="${on}" onclick="${action}" class="pdf-btn is-text ${on ? "is-on" : ""}">${text}</button>`;
    const about = {
      never: "Tela cheia e configurações ficam sempre à vista.",
      once: "Ocultos agora. Toque no canto onde eles ficam para trazê-los de volta; esta opção se desliga sozinha.",
      timer: "Somem depois desse tempo sem uso. Toque no canto onde eles ficam para vê-los de novo."
    };
    host.innerHTML = `
      <div class="pdf-choices">
        ${choice(this.cornerHide === "never", "PDFViewer.setCornerHide('never')", "Não ocultar")}
        ${choice(this.cornerHide === "once", "PDFViewer.setCornerHide('once')", "Uma vez")}
        ${choice(this.cornerHide === "timer", "PDFViewer.setCornerHide('timer')", "Após um tempo")}
      </div>
      ${this.cornerHide === "timer" ? `<div class="pdf-choices is-small" role="group" aria-label="Tempo até ocultar">
        ${this.CORNER_TIMES.map((s) => choice(this.cornerSeconds === s, `PDFViewer.setCornerHide('timer', ${s})`, s === 60 ? "1 min" : `${s} s`)).join("")}
      </div>` : ""}
      <p class="pdf-win-hint">${about[this.cornerHide]}</p>
    `;
  }
});
