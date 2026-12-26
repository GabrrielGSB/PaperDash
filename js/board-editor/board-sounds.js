/**
 * Sons de escrita da Lousa. Por enquanto só o giz no Quadro negro, gerado aqui mesmo (sem arquivos de áudio):
 * o bastão toca o quadro com um estalo seco e, ao correr, solta uma areia de grãos que acompanha a velocidade da mão.
 */
Object.assign(BoardEditor, {
  writingSounds: true, // opção "sons" das configurações da Lousa
  chalkSound: false, // som do giz retirado por enquanto; true traz de volta
  _chalkVoice: null,

  toggleWritingSounds() {
    this.writingSounds = !this.writingSounds;
    if (!this.writingSounds) this.stopWritingSound();
    this.savePrefs();
    if (this.settingsOpen) this.renderSettingsPopover();
  },

  // Chiado do giz: ruído quebrado em grãos, porque o bastão agarra e solta na aspereza centenas de vezes por segundo
  chalkNoise(ctx) {
    const rate = ctx.sampleRate, n = Math.floor(rate * 2.7), buffer = ctx.createBuffer(1, n, rate), data = buffer.getChannelData(0);
    const fall = Math.exp(-1 / (rate * 0.0011)), each = 750 / rate;
    let grain = 0, flutter = 0.85, goal = 0.85;
    for (let i = 0; i < n; i++) {
      if (Math.random() < each) grain = Math.max(grain, Math.random() ** 2);
      grain *= fall;
      if (i % 1024 === 0) goal = 0.6 + Math.random() * 0.4; // a pressão da mão nunca é constante
      flutter += (goal - flutter) * 0.0012;
      data[i] = (Math.random() * 2 - 1) * (0.16 + grain * 0.95) * flutter;
    }
    return buffer;
  },

  // Monta a voz do giz num contexto de áudio: { down, move, up }, com a velocidade em pixels por milissegundo
  createChalkVoice(ctx, out = ctx.destination) {
    const node = (type, props) => { const f = ctx.createBiquadFilter(); f.type = type; for (const [k, v] of Object.entries(props)) (f[k].value = v); return f; };
    const master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(out);
    const scrape = ctx.createBufferSource();
    scrape.buffer = this.chalkNoise(ctx);
    scrape.loop = true;
    const level = ctx.createGain();
    level.gain.value = 0;
    // O chiado fica nos médios e agudos; um fio grave é a madeira do quadro respondendo
    const low = node("highpass", { frequency: 900 }), ring = node("peaking", { frequency: 3100, Q: 0.9, gain: 8 }), top = node("lowpass", { frequency: 7600 });
    const wood = node("bandpass", { frequency: 340, Q: 1.1 }), woodLevel = ctx.createGain();
    woodLevel.gain.value = 0.5;
    scrape.connect(low).connect(ring).connect(top).connect(level);
    scrape.connect(wood).connect(woodLevel).connect(level);
    level.connect(master);
    scrape.start();

    const tap = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.09), ctx.sampleRate), hit = tap.getChannelData(0);
    for (let i = 0; i < hit.length; i++) {
      const t = i / ctx.sampleRate;
      hit[i] = (Math.random() * 2 - 1) * Math.exp(-t / 0.0022) * 0.75
        + Math.sin(2 * Math.PI * 1750 * t) * Math.exp(-t / 0.005) * 0.3
        + Math.sin(2 * Math.PI * 410 * t) * Math.exp(-t / 0.016) * 0.38;
    }
    return {
      down(width = 3, at = ctx.currentTime) {
        const s = ctx.createBufferSource(), g = ctx.createGain();
        s.buffer = tap;
        s.playbackRate.value = (0.9 + Math.random() * 0.22) * (1 - Math.min(0.25, width * 0.012));
        g.gain.value = 0.32 + Math.random() * 0.16;
        s.connect(g).connect(master);
        s.start(at);
        ring.frequency.setValueAtTime(3400 - Math.min(1400, width * 90), at); // bastão mais grosso, som mais cheio
      },
      move(speed, at = ctx.currentTime) {
        const v = Math.min(1, speed / 2.4);
        level.gain.setTargetAtTime(0.09 + 0.5 * Math.sqrt(v), at, 0.018);
        scrape.playbackRate.setTargetAtTime(0.82 + v * 0.4, at, 0.04);
        top.frequency.setTargetAtTime(5200 + v * 3600, at, 0.04);
      },
      up(at = ctx.currentTime, slow = false) {
        level.gain.setTargetAtTime(0, at, slow ? 0.035 : 0.014);
      }
    };
  },

  startWritingSound(it, e) {
    if (!this.writingSounds || !this.chalkSound || it.pen !== "chalk" || !this.isChalkboard()) return;
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!this._chalkVoice) {
        const ctx = new Audio({ latencyHint: "interactive" });
        this._chalkVoice = { ctx, ...this.createChalkVoice(ctx) };
      }
      const voice = this._chalkVoice;
      clearTimeout(voice.sleep);
      if (voice.ctx.state !== "running") voice.ctx.resume().catch(() => {});
      voice.down(it.width);
      it.sound = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    } catch (err) {
      console.warn("Aviso: som do giz indisponível:", err);
    }
  },

  moveWritingSound(it, e) {
    const last = it.sound, voice = this._chalkVoice;
    if (!last || !voice) return;
    const ms = Math.max(4, e.timeStamp - last.t);
    voice.move(Math.hypot(e.clientX - last.x, e.clientY - last.y) / ms);
    it.sound = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    // Giz parado no quadro não faz barulho: sem movimento novo, o chiado some
    clearTimeout(voice.rest);
    voice.rest = setTimeout(() => voice.up(undefined, true), 55);
  },

  stopWritingSound() {
    const voice = this._chalkVoice;
    if (!voice) return;
    clearTimeout(voice.rest);
    clearTimeout(voice.sleep);
    voice.up();
    voice.sleep = setTimeout(() => voice.ctx.suspend().catch(() => {}), 4000); // sem uso, não gasta processador
  }
});
