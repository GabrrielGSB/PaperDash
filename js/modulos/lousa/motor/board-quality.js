/**
 * A qualidade da Lousa se ajusta ao aparelho. Enquanto algo se mexe, o ritmo dos quadros é medido; se ele cai, a Lousa abre mão
 * de efeitos, um degrau por vez, e só durante o movimento. Se o ritmo volta a sobrar, os efeitos voltam.
 *   1: sem desfoque nas janelas de vidro
 *   2: também sem sombras nos blocos e sem suavizar as setas, durante uma animação; pintura de longe com menos pontos
 *   3: também giz e pintura de longe com menos pontos mesmo com a tela parada
 *
 * `perfMode`, nas configurações da Lousa: "auto", "bonito" (nunca abre mão) ou "fluido" (sempre no degrau 3, mesmo parada).
 * O que é exportado sai sempre completo.
 */
Object.assign(BoardEditor, {
  perfMode: "auto",
  PERF_MODES: [
    { id: "auto", label: "Automático", hint: "Tira efeitos só quando o aparelho não acompanha, e só durante o movimento." },
    { id: "bonito", label: "Mais bonito", hint: "Todos os efeitos, sempre. Pode travar com muitos elementos." },
    { id: "fluido", label: "Mais fluido", hint: "Menos efeitos, para mexer com mais folga." }
  ],
  LITE_FLOOR: (navigator.deviceMemory || 8) <= 4 ? 1 : 0, // aparelho com pouca memória já começa sem desfoque em movimento
  HTML_FULL: null, // o HTML_MAX deste aparelho, antes de qualquer ajuste
  _lite: null, // o degrau de agora, no automático
  _pace: null,

  liteLevel() {
    if (this.perfMode === "bonito") return 0;
    if (this.perfMode === "fluido") return 3;
    return this._lite ??= this.LITE_FLOOR;
  },

  setPerfMode(id) {
    if (!this.PERF_MODES.some(m => m.id === id)) return;
    this.perfMode = id;
    this._lite = null;
    this._pace = null;
    this.savePrefs();
    this.applyLite();
    if (this.board && this._live) { this.farChanged(); this.cameraMoved(); this.inkCheck(); }
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  /* ---------- medir ---------- */

  // Algo está se mexendo: a câmera, uma animação ou um arraste. Chamar a cada passo; a medida para sozinha
  paceOn() {
    const pace = this._pace ||= { raf: 0, until: 0, last: 0, skip: 0, n: 0, slow: 0, good: 0, floor: this.LITE_FLOOR, eased: -Infinity };
    pace.until = performance.now() + 220;
    if (pace.raf) return;
    pace.last = 0;
    pace.skip = 3; // os primeiros quadros pagam a preparação
    const step = (now) => {
      pace.raf = 0;
      if (this._pace !== pace) return;
      if (performance.now() > pace.until || document.hidden) return this.applyLite();
      if (pace.last && --pace.skip < 0) this.notePace(now - pace.last, now);
      pace.last = now;
      pace.raf = requestAnimationFrame(step);
    };
    pace.raf = requestAnimationFrame(step);
    this.applyLite();
  },

  // Um quadro levou `took` ms. Decide a cada 24 deles, ou a cada 0,8 s quando eles são poucos
  notePace(took, now = performance.now()) {
    const pace = this._pace;
    if (!pace || this.perfMode !== "auto") return;
    pace.n++;
    pace.sum = (pace.sum || 0) + took;
    if (took > 24) pace.slow++;
    if (pace.n < 24 && pace.sum < 800) return;
    const share = pace.slow / pace.n, level = this.liteLevel();
    pace.n = pace.slow = pace.sum = 0;
    if (share > 0.4) {
      pace.good = 0;
      if (level >= 3) return;
      this._lite = level + 1;
      if (now - pace.eased < 10000) pace.floor = this._lite; // já tinha tentado voltar e não deu
      return this.applyLite();
    }
    pace.good = share < 0.05 ? pace.good + 1 : 0;
    if (pace.good < 8 || level <= pace.floor) return;
    this._lite = level - 1;
    pace.good = 0;
    pace.eased = now;
    this.applyLite();
  },

  /* ---------- aplicar ---------- */

  applyLite() {
    const level = this.liteLevel(), always = this.perfMode === "fluido", body = document.body, busy = performance.now() < (this._pace?.until || 0), playing = this.isAnimRunning();
    if (!body) return;
    const set = (name, on) => { if (body.classList.contains(name) !== on) body.classList.toggle(name, on); };
    set("board-lite-blur", level >= 1 && (busy || always));
    set("board-lite-shadow", level >= 2 && (playing || always));
    set("board-lite-lines", level >= 2 && playing);
    this.HTML_FULL ??= this.HTML_MAX;
    this.HTML_MAX = this.HTML_FULL * (this.perfMode === "bonito" ? 1.5 : 1);
  },

  isAnimRunning() { return !!(this._animPlaying || this._presentAnim?.raf); },

  // Pontos por px da pintura de longe
  farRatio() {
    const level = this.liteLevel(), cap = level >= 3 ? 1 : level >= 1 ? 1.5 : 2;
    return Math.min(window.devicePixelRatio || 1, level >= 2 && this.isCameraMoving() ? 1 : cap);
  },

  perfChoiceHTML() {
    const now = this.PERF_MODES.find(m => m.id === this.perfMode) || this.PERF_MODES[0];
    return `
      <div class="board-perf" role="radiogroup" aria-labelledby="board-perf-title">
        <b id="board-perf-title">Desempenho</b>
        <span>${now.hint}</span>
        <div>${this.PERF_MODES.map(m => `<button type="button" role="radio" aria-checked="${m === now}" onclick="BoardEditor.setPerfMode('${m.id}')">${m.label}</button>`).join("")}</div>
      </div>`;
  }
});
