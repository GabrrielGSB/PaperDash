// Um IndexedDB em memória, com o que o app usa: versões, chaves compostas, faixas de chaves e transações que gravam tudo ou nada.
// `interromper`: { depois: n } derruba a transação depois de n gravações, como quando o navegador fecha no meio.
export function bancoFalso({ interromper = null } = {}) {
  const banks = new Map(), order = (a, b) => (a < b ? -1 : a > b ? 1 : 0), text = (key) => JSON.stringify(key);
  const compare = (a, b) => {
    if (!Array.isArray(a) && !Array.isArray(b)) return order(a, b);
    if (!Array.isArray(a) || !Array.isArray(b)) return Array.isArray(a) ? 1 : -1; // uma lista vem depois de qualquer texto
    for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = compare(a[i], b[i]); if (c) return c; }
    return a.length - b.length;
  };
  const IDBKeyRange = { bound: (low, high) => ({ low, high }) };
  const matches = (key, query) => (query == null ? true : query.low !== undefined ? compare(key, query.low) >= 0 && compare(key, query.high) <= 0 : compare(key, query) === 0);
  const stats = { puts: 0, bytes: 0 };

  function transaction(bank, names, mode) {
    // Como no banco de verdade, uma transação espera a anterior terminar
    let release;
    const started = bank.tail || Promise.resolve();
    bank.tail = started.then(() => new Promise((r) => { release = r; }));
    const free = () => started.then(() => release());
    const tx = { error: null, pending: 0, done: false }, copies = new Map(); // tabela → linhas desta transação
    const rowsOf = (name) => {
      if (!bank.stores.has(name)) throw new Error(`Tabela ${name} não existe.`);
      if (!copies.has(name)) copies.set(name, new Map(bank.stores.get(name).rows));
      return copies.get(name);
    };
    const finish = (failed) => {
      if (tx.done) return;
      tx.done = true;
      if (!failed && mode === "readwrite") for (const [name, rows] of copies) bank.stores.get(name).rows = rows;
      free();
      if (failed) tx.onabort?.();
      else tx.oncomplete?.();
    };
    const later = (fn) => started.then(() => setImmediate(fn));
    const settle = () => later(() => { if (!tx.pending && !tx.done) finish(false); });
    const request = (work) => {
      if (tx.done) throw new Error("A transação já terminou.");
      const req = {};
      tx.pending++;
      later(async () => {
        if (tx.done) return;
        try { req.result = work(); req.onsuccess?.({ target: req }); } catch (error) { req.error = tx.error = error; req.onerror?.(); return finish(true); }
        await null; // quem esperava pelo pedido pode fazer outro
        await new Promise((r) => setTimeout(r));
        tx.pending--;
        settle();
      });
      return req;
    };
    tx.abort = () => finish(true);
    tx.objectStore = (name) => {
      const { keyPath } = bank.stores.get(name) || {}, keyOf = (value) => (Array.isArray(keyPath) ? keyPath.map((k) => value[k]) : value[keyPath]);
      const list = (query) => [...rowsOf(name).values()].filter((row) => matches(row.key, query)).sort((a, b) => compare(a.key, b.key));
      return {
        get: (query) => request(() => structuredClone(list(query)[0]?.value)),
        getAll: (query) => request(() => list(query).map((row) => structuredClone(row.value))),
        getAllKeys: (query) => request(() => list(query).map((row) => row.key)),
        put: (value) => {
          const copy = structuredClone(value), key = keyOf(copy);
          return request(() => {
            stats.puts++;
            stats.bytes += text(copy).length;
            if (interromper && --interromper.depois < 0) throw new Error("O navegador fechou.");
            rowsOf(name).set(text(key), { key, value: copy });
          });
        },
        delete: (query) => request(() => { for (const row of list(query)) rowsOf(name).delete(text(row.key)); }),
        clear: () => request(() => rowsOf(name).clear()),
        createIndex() {},
        openCursor: (query) => {
          const req = {};
          let rows = null, at = 0;
          tx.pending++;
          const step = () => later(() => {
            rows ||= list(query);
            const row = rows[at++];
            req.result = row ? { key: row.key, primaryKey: row.key, value: structuredClone(row.value), continue: step } : null;
            req.onsuccess?.({ target: req });
            if (!row) { tx.pending--; settle(); }
          });
          step();
          return req;
        }
      };
    };
    settle();
    return tx;
  }

  const open = (name, version) => {
    const req = {};
    setImmediate(() => {
      if (!banks.has(name)) banks.set(name, { version: 0, stores: new Map() });
      const bank = banks.get(name);
      const db = {
        objectStoreNames: { contains: (s) => bank.stores.has(s), [Symbol.iterator]: () => bank.stores.keys() },
        createObjectStore: (s, { keyPath }) => { bank.stores.set(s, { keyPath, rows: new Map() }); return { createIndex() {} }; },
        transaction: (names, mode = "readonly") => transaction(bank, [names].flat(), mode), close() {}
      };
      req.result = db;
      if (version > bank.version) { bank.version = version; req.onupgradeneeded?.({ target: req }); }
      req.onsuccess?.({ target: req });
    });
    return req;
  };
  const rows = (name, bank = "PaperDashDB") => [...(banks.get(bank)?.stores.get(name)?.rows.values() || [])].map((row) => structuredClone(row.value));
  return { indexedDB: { open }, IDBKeyRange, stats, rows };
}
