/* =========================================================================
   SPICE Studio — spice-live.js
   Controle da simulação em tempo real: pede pedaços ao Worker no ritmo do relógio (vezes a velocidade), guarda
   os últimos segundos num gráfico que rola e troca o circuito sem parar. O cálculo está em spice-live-core.js.
   Exposto em window.SpiceLive.
========================================================================= */
(function (root) {
  "use strict";

  const FRAME_MS = 33;      // um pedaço por quadro, a ~30 por segundo
  const BUSY_MS = 45;       // um pedaço não deve calcular por mais tempo que isto
  const MAX_POINTS = 60000; // por curva; a metade mais antiga perde pontos quando passa disso
  const STUCK_S = 30;       // sem resposta por mais que isto: o motor travou
  const VIEW_SECONDS = 6;   // de relógio, na largura do gráfico

  // Quanto o circuito anda em um segundo de relógio
  const SPEEDS = [10, 1, 0.1, 0.01, 1e-3, 1e-4, 1e-5, 1e-6];
  const speedLabel = (v) => (v === 1 ? "Tempo real (1×)" : v > 1 ? `${v}× mais rápido` : `1 s = ${root.SpiceUtils?.formatSI(v, "s", 3) || `${v} s`}`);

  const UNIT = (name) => (/^v\(/.test(name) ? "V" : "A");
  const display = (name) => name.replace(/^([vi])\(/, (m, c) => `${c.toUpperCase()}(`);

  // Colunas que crescem no fim e são cortadas no começo
  class Tape {
    constructor() { this.clear(); }

    clear() { this.time = new Float64Array(4096); this.cols = new Map(); this.length = 0; }

    grow(need) {
      if (need <= this.time.length) return;
      const size = Math.max(need, this.time.length * 2), wider = (a) => { const b = new Float64Array(size); b.set(a.subarray(0, this.length)); return b; };
      this.time = wider(this.time);
      for (const [n, a] of this.cols) this.cols.set(n, wider(a));
    }

    append({ time, names, cols }) {
      this.grow(this.length + time.length);
      this.time.set(time, this.length);
      for (const n of names) if (!this.cols.has(n)) this.cols.set(n, new Float64Array(this.time.length).fill(NaN, 0, this.length));
      const end = this.length + time.length, at = new Map(names.map((n, i) => [n, i]));
      for (const [n, a] of this.cols) {
        const i = at.get(n) ?? -1;
        if (i < 0) a.fill(NaN, this.length, end); else a.set(cols[i], this.length); // nó que saiu do circuito
      }
      this.length = end;
    }

    // Quantos pontos há do instante `from` em diante
    since(from) {
      let k = this.length;
      while (k > 0 && this.time[k - 1] >= from) k--;
      return Math.max(2, this.length - k);
    }

    // Fica só com o que é mais novo que `from`; demais pontos: a metade mais antiga perde um a cada dois
    trim(from) {
      let first = 0;
      while (first < this.length - 2 && this.time[first + 1] < from) first++;
      const thin = this.length - first > MAX_POINTS;
      if (!thin && first < this.length / 4) return;
      const half = thin ? first + ((this.length - first) >> 1) : first;
      const pack = (a) => {
        let k = 0;
        for (let i = first; i < half; i += 2) a[k++] = a[i];
        a.copyWithin(k, half, this.length);
        return k + this.length - half;
      };
      for (const a of this.cols.values()) pack(a);
      this.length = pack(this.time);
    }

    plot(last = this.length) {
      const from = Math.max(0, this.length - last), traces = {};
      for (const [n, a] of this.cols) traces[n] = { name: n, displayName: display(n), unit: UNIT(n), data: a.subarray(from, this.length) };
      return { id: "live", title: "", plotName: "Tempo real", kind: "tran", isComplex: false, xName: "time", xUnit: "s", xData: this.time.subarray(from, this.length), traces, numPoints: this.length - from };
    }
  }

  /* create({ onFrame(status), onError(erro), arduino? }) → start(circuito), update(circuito), pause(), resume(), setSpeed(v), stop()
     circuito: { netlist, maxStep, uic, save, from, arduino? }, com arduino: { hex, pins: { d13: "nó" }, fast }
     Com um Arduino, order(ordem) manda as ordens de spice-worker.js, também com tudo pausado, e look(true) pede o estado do
     chip até 10 vezes por segundo. arduino: { onSerial(bytes, instantes, velocidade), onState(estado), onChip({ hot, held, clash }), onEeprom(bytes), onBreak(parada), onPause(pausado),
     onParts([o que se vê em cada tela e servo]) } */
  function create({ onFrame, onError, arduino = {}, workerUrl = root.SpiceEngineWasm?.WORKER_URL }) {
    const tape = new Tape();
    let worker = null, seq = 0, waiting = null, stopped = false, paused = false, pending = null, timer = null;
    const orders = [];
    let looking = false, looked = 0, over = false;
    let speed = 1, now = 0, wall = 0, base = 0, chunk = 0, maxStep = 1e-3, rate = 0, marks = [];

    function ask(msg) {
      return new Promise((resolve, reject) => {
        waiting = { id: ++seq, resolve, reject };
        const { id } = waiting;
        let left = msg.op === "start" ? 0 : STUCK_S; // conta segundos acordado: o computador pode ter sido suspenso
        const watch = left && setInterval(() => {
          if (waiting?.id !== id) clearInterval(watch);
          else if (--left <= 0) { clearInterval(watch); fail(new Error("O motor parou de responder.")); }
        }, 1000);
        worker.postMessage({ type: "live", id: seq, ...msg });
      });
    }

    function open() {
      worker = new Worker(workerUrl, { type: "module" });
      worker.onmessage = ({ data }) => {
        if (data?.type !== "live" || data.id !== waiting?.id) return;
        const w = waiting;
        waiting = null;
        if (data.error) w.reject(Object.assign(new Error(data.error), { log: data.log })); else w.resolve(data);
      };
      worker.onerror = (e) => fail(new Error(e.message || "O motor não abriu."));
    }

    function fail(err) {
      if (stopped) return;
      stop();
      onError(err);
    }

    const anchor = () => { wall = performance.now(); base = now; marks = []; };
    const span = () => VIEW_SECONDS * (rate > 0 && marks.length > 3 ? Math.min(speed, rate) : speed);

    // O que chegou de um pedaço ou de um passo
    function take(got) {
      if (got.time?.length) {
        now = got.time[got.time.length - 1];
        tape.append(got);
        tape.trim(now - span() * 1.6);
      }
      if (got.serial?.length) arduino.onSerial?.(got.serial, got.at, got.baud);
      if (got.hot) arduino.onChip?.(got);
      if (got.eeprom) arduino.onEeprom?.(got.eeprom);
      if (got.parts) arduino.onParts?.(got.parts);
    }
    function setPaused(on) { paused = on; anchor(); arduino.onPause?.(on); }

    async function loop() {
      timer = null;
      if (stopped || waiting) return;
      try {
        if (pending && (!paused || orders.some((o) => o.act === "step" || o.act === "over" || o.act === "line"))) {
          const change = pending;
          pending = null;
          maxStep = change.maxStep;
          await ask({ op: "update", ...change });
          anchor();
        }
        while (orders.length && !stopped) {
          const order = orders.shift(), done = await ask({ op: "arduino", ...order });
          if (stopped) return;
          if (done.got) take(done.got);
          if (done.running) { over = true; setPaused(false); }
          if (done.state && looking) arduino.onState?.(done.state);
          if (done.got) onFrame(status());
        }
        if (stopped || paused) return;
        const started = performance.now(), target = base + ((started - wall) / 1000) * speed;
        const dt = Math.min(target - now, chunk);
        if (dt >= maxStep / 4 || target - now >= (FRAME_MS / 1000) * speed) {
          const got = await ask({ op: "advance", dt: Math.max(dt, maxStep / 10), look: looking && started - looked >= 100 });
          if (stopped) return;
          take(got);
          if (got.state) { looked = started; arduino.onState?.(got.state); }
          if (got.stopped) { over = false; setPaused(true); if (got.hitBy) arduino.onBreak?.(got.hitBy); orders.push({ act: "look" }); }
          // O próximo pedaço cabe no tempo de um quadro; começa pequeno, porque não se sabe quanto o circuito pesa
          chunk = Math.min(chunk * 4, Math.max(chunk / 8, (chunk * BUSY_MS) / Math.max(1, got.ms)));
          const at = performance.now();
          marks.push([at, now]);
          while (marks.length > 2 && at - marks[0][0] > 1500) marks.shift();
          const [t0, n0] = marks[0];
          if (at - t0 > 200) rate = (now - n0) / ((at - t0) / 1000);
          // Ficou para trás: segue dali, sem tentar recuperar
          if (base + ((at - wall) / 1000) * speed - now > 0.25 * speed) { wall = at; base = now; }
          onFrame(status());
        }
        if (!stopped && orders.length && paused) return loop();
        if (!stopped && !paused) timer = setTimeout(loop, Math.max(0, FRAME_MS - (performance.now() - started)));
      } catch (err) { fail(err); }
    }

    // behind: o computador não alcança a velocidade pedida
    const status = () => ({ time: now, speed, rate, behind: rate > 0 && marks.length > 3 && rate < speed * 0.8, paused, span: span() });

    async function start(circuit) {
      open();
      maxStep = circuit.maxStep;
      chunk = maxStep * 2;
      try {
        await ask({ op: "start", ...circuit });
        if (stopped) return;
        anchor();
        loop();
      } catch (err) { fail(err); }
    }

    function stop() {
      stopped = true;
      clearTimeout(timer);
      worker?.terminate();
      worker = waiting = null;
    }

    const wake = () => { if (!stopped && worker && !waiting && !timer && (!paused || orders.length)) loop(); };
    return {
      start, stop, status,
      update(circuit) { pending = { ...circuit, from: { ...pending?.from, ...circuit.from } }; wake(); },
      pause() { paused = true; clearTimeout(timer); timer = null; },
      resume() {
        if (over) { over = false; orders.push({ act: "free" }); }
        paused = false;
        anchor();
        wake();
      },
      order(o) { orders.push(o); wake(); },
      look(on) { looking = on; if (on) { orders.push({ act: "look" }); wake(); } },
      setSpeed(v) { speed = v; rate = 0; chunk = Math.min(chunk, maxStep * 8); anchor(); },
      plot: (last) => tape.plot(last),
      recent: (seconds) => tape.plot(tape.since(now - seconds)) // os últimos segundos de circuito
    };
  }

  root.SpiceLive = { create, Tape, SPEEDS, speedLabel };
})(typeof window !== "undefined" ? window : globalThis);
