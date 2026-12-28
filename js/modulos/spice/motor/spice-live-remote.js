/* =========================================================================
   SPICE Studio — motor/spice-live-remote.js  (módulo ES)
   Um LiveRunner (spice-live-core.js) em outra thread: quem o usa continua livre enquanto o ngspice calcula. RemoteRunner fica de um
   lado, e serve() do outro, com o LiveRunner de verdade. Uma ordem por vez. Sem DOM.
========================================================================= */

// send(mensagem) leva à outra thread; as respostas voltam por receive(mensagem)
export class RemoteRunner {
  constructor(send) {
    this.send = send;
    this.seq = 0;
    this.waiting = new Map();
    Object.assign(this, { time: 0, t0: 0, full: false, last: undefined, broken: null });
  }

  ask(op, args) {
    if (this.broken) return Promise.reject(this.broken);
    return new Promise((resolve, reject) => { const id = ++this.seq; this.waiting.set(id, { resolve, reject }); this.send({ type: "circuit", id, op, args }); });
  }
  receive({ id, error, log, got, state }) {
    const w = this.waiting.get(id);
    if (!w) return;
    this.waiting.delete(id);
    if (error) { w.reject(Object.assign(new Error(error), { log })); return; }
    Object.assign(this, state);
    w.resolve(got);
  }
  // A outra thread morreu: ninguém fica esperando
  fail(err) { this.broken = err; for (const w of this.waiting.values()) w.reject(err); this.waiting.clear(); }

  // Como no LiveRunner, não espera; um erro aparece na próxima ordem
  start(netlist, { maxStep, uic, save }) {
    Object.assign(this, { time: 0, t0: 0, full: false, last: undefined });
    this.ask("start", [netlist, { maxStep, uic, save }]).catch((err) => { this.broken ||= err; });
  }
  async go(commands) {
    const got = await this.ask("go", [commands]), { time, names, cols } = got;
    this.last = new Map(names.map((n, i) => [n, cols[i]?.[time.length - 1]]));
    return got;
  }
  restart(change = {}) { return this.ask("restart", [change]); }
}

// Devolve a função que recebe cada mensagem. create(): promessa de um LiveRunner novo; post(mensagem, transferidos)
export function serve(create, post) {
  let runner = null, queue = Promise.resolve();
  const handle = async ({ id, op, args }) => {
    try {
      if (op === "start") { runner = await create(); runner.start(...args); }
      const got = op === "start" ? undefined : await runner[op](...args);
      post({ type: "circuit", id, got: op === "go" ? got : undefined, state: { time: runner.time, t0: runner.t0, full: !!runner.names && runner.full } }, op === "go" ? [got.time.buffer, ...got.cols.map((c) => c.buffer)] : []);
    } catch (err) { post({ type: "circuit", id, error: String(err?.message || err), log: err?.log || "" }); }
  };
  return (msg) => { queue = queue.then(() => handle(msg)); };
}
