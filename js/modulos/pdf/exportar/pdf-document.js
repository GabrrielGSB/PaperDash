/* Lê a estrutura de um PDF e acrescenta objetos no fim dele (gravação incremental, a mesma que os leitores usam para salvar anotações).
   O que já estava no arquivo não é tocado. Cada valor é tratado como o texto cru dele: só se lê o que é preciso mudar.
   Não mexe com a tela nem com o app: roda também no Node (tests/pdf/exportar.test.mjs). */
(function (root) {
  "use strict";

  const latin = (bytes) => { let out = ""; for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768)); return out; };
  const toBytes = (text) => { const out = new Uint8Array(text.length); for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i); return out; };
  const REF = /^(\d+)\s+(\d+)\s+R$/;

  class PdfError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  class NeedMore extends Error {} // o valor passa do pedaço do arquivo que foi lido

  /* ---------- valores ---------- */
  function skip(s, i) {
    for (;;) {
      while (i < s.length && "\0\t\n\f\r ".includes(s[i])) i++;
      if (s[i] !== "%") return i;
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++;
    }
  }

  // Devolve onde termina o valor que começa em i
  function endOf(s, i) {
    if (i >= s.length) throw new NeedMore();
    const c = s[i];
    if (c === "<" && s[i + 1] === "<") {
      for (i = skip(s, i + 2); !(s[i] === ">" && s[i + 1] === ">"); i = skip(s, endOf(s, i))) if (i >= s.length) throw new NeedMore();
      return i + 2;
    }
    if (c === "[") {
      for (i = skip(s, i + 1); s[i] !== "]"; i = skip(s, endOf(s, i))) if (i >= s.length) throw new NeedMore();
      return i + 1;
    }
    if (c === "(") {
      let depth = 0;
      for (; i < s.length; i++) {
        if (s[i] === "\\") i++;
        else if (s[i] === "(") depth++;
        else if (s[i] === ")" && --depth === 0) return i + 1;
      }
      throw new NeedMore();
    }
    if (c === "<") {
      const end = s.indexOf(">", i);
      if (end < 0) throw new NeedMore();
      return end + 1;
    }
    const ref = /(\d+)[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+R(?![^\0\t\n\f\r ()<>[\]{}/%])/y;
    ref.lastIndex = i;
    if (ref.test(s)) return ref.lastIndex;
    const word = /\/?[^\0\t\n\f\r ()<>[\]{}/%]*/y;
    word.lastIndex = i;
    word.test(s);
    if (word.lastIndex === i) throw new PdfError("broken", `Valor inesperado no PDF: ${s.slice(i, i + 12)}`);
    return word.lastIndex;
  }

  const nameOf = (raw) => raw.slice(1).replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

  // Só as chaves do primeiro nível, com o valor cru
  function dictOf(raw) {
    const map = new Map();
    if (!raw?.startsWith("<<")) return map;
    for (let i = skip(raw, 2); raw[i] !== ">" && i < raw.length;) {
      const end = endOf(raw, i), at = skip(raw, end), stop = endOf(raw, at);
      map.set(nameOf(raw.slice(i, end)), raw.slice(at, stop));
      i = skip(raw, stop);
    }
    return map;
  }
  function arrayOf(raw) {
    const list = [];
    if (!raw?.startsWith("[")) return list;
    for (let i = skip(raw, 1); raw[i] !== "]" && i < raw.length;) {
      const end = endOf(raw, i);
      list.push(raw.slice(i, end));
      i = skip(raw, end);
    }
    return list;
  }
  const dictText = (map) => `<<${[...map].map(([k, v]) => `/${k.replace(/[^\x21-\x7e]|[()<>[\]{}/%#]/g, (c) => `#${c.charCodeAt(0).toString(16).padStart(2, "0")}`)} ${v}`).join(" ")}>>`;

  /* ---------- filtros ---------- */
  async function inflate(bytes) {
    const stream = new DecompressionStream("deflate"), writer = stream.writable.getWriter(), reader = stream.readable.getReader(), parts = [];
    writer.write(bytes).catch(() => {});
    writer.close().catch(() => {});
    // Sobras depois do conteúdo são comuns e dão erro no fim: vale o que já saiu
    try { for (let r = await reader.read(); !r.done; r = await reader.read()) parts.push(r.value); } catch (error) { if (!parts.length) throw error; }
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
  }

  function unpredict(data, parms) {
    const predictor = Number(parms.get("Predictor") || 1);
    if (predictor < 2) return data;
    if (predictor === 2) throw new PdfError("unsupported", "Compressão de PDF não suportada.");
    const bpp = Math.max(1, Math.ceil(Number(parms.get("Colors") || 1) * Number(parms.get("BitsPerComponent") || 8) / 8));
    const width = Math.ceil(Number(parms.get("Columns") || 1) * Number(parms.get("Colors") || 1) * Number(parms.get("BitsPerComponent") || 8) / 8);
    const rows = Math.floor(data.length / (width + 1)), out = new Uint8Array(rows * width);
    for (let y = 0; y < rows; y++) {
      const type = data[y * (width + 1)], from = y * (width + 1) + 1, to = y * width;
      for (let x = 0; x < width; x++) {
        const left = x >= bpp ? out[to + x - bpp] : 0, up = y ? out[to + x - width] : 0, corner = y && x >= bpp ? out[to + x - width - bpp] : 0;
        let guess = 0;
        if (type === 1) guess = left;
        else if (type === 2) guess = up;
        else if (type === 3) guess = (left + up) >> 1;
        else if (type === 4) {
          const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
          guess = a <= b && a <= c ? left : b <= c ? up : corner;
        }
        out[to + x] = data[from + x] + guess;
      }
    }
    return out;
  }

  /* ---------- o arquivo ---------- */
  class PdfDocument {
    static async open(buffer) {
      const doc = new PdfDocument();
      doc.bytes = new Uint8Array(buffer);
      doc.packs = new Map(); // conteúdo dos objetos compactados, já aberto
      try {
        await doc.readTables();
        if (!(await doc.pages()).length) throw new PdfError("broken", "Nenhuma página encontrada.");
      } catch (error) {
        if (error.code === "locked") throw error;
        await doc.rebuild(); // índice estragado: procura os objetos um a um, como fazem os leitores
        if (!(await doc.pages()).length) throw new PdfError("broken", "Não foi possível ler a estrutura deste PDF.");
      }
      doc.next = Math.max(Number(doc.trailer.get("Size")) || 0, ...[...doc.entries.keys()].map((n) => n + 1), 1);
      doc.changed = new Map(); // número → { gen, text } ou { gen, text, stream }
      return doc;
    }

    text(from, size) { return latin(this.bytes.subarray(from, from + size)); }

    async readTables() {
      this.entries = new Map();
      this.trailer = null;
      const tail = this.text(Math.max(0, this.bytes.length - 2048), 2048), at = tail.lastIndexOf("startxref");
      const start = Number(/startxref\s+(\d+)/.exec(tail.slice(Math.max(0, at)))?.[1] ?? NaN);
      if (at < 0 || !Number.isFinite(start)) throw new PdfError("broken", "Índice do PDF não encontrado.");
      this.start = start;
      const queue = [start], seen = new Set();
      while (queue.length) {
        const offset = queue.shift();
        if (seen.has(offset) || !(offset < this.bytes.length)) continue;
        seen.add(offset);
        const isTable = /^\s*xref/.test(this.text(offset, 24));
        if (offset === start) this.usesStream = !isTable;
        const trailer = isTable ? this.readTable(offset) : await this.readStreamTable(offset);
        this.trailer ||= trailer;
        // Arquivo híbrido: a parte em stream vem antes da tabela anterior
        for (const key of ["XRefStm", "Prev"]) if (trailer.has(key)) queue.push(Number(trailer.get(key)));
      }
      this.checkTrailer();
    }

    checkTrailer() {
      if (this.trailer?.has("Encrypt")) throw new PdfError("locked", "Este PDF é protegido por senha ou por permissões.");
      if (!REF.test(this.trailer?.get("Root") || "")) throw new PdfError("broken", "O PDF não indica onde começa.");
    }

    readTable(offset) {
      let at = offset + /^\s*xref/.exec(this.text(offset, 24))[0].length;
      for (;;) {
        const head = this.text(at, 64), section = /^\s*(\d+)\s+(\d+)[ \t]*(\r\n|\r|\n)?/.exec(head);
        if (!section) break;
        at += section[0].length;
        const first = Number(section[1]), count = Number(section[2]), lines = this.text(at, count * 20 + 64), line = /\s*(\d{1,10})\s+(\d{1,5})\s+([nf])/y;
        for (let i = 0; i < count; i++) {
          const m = line.exec(lines);
          if (!m) throw new PdfError("broken", "Índice do PDF incompleto.");
          if (!this.entries.has(first + i)) this.entries.set(first + i, m[3] === "n" ? { offset: Number(m[1]), gen: Number(m[2]) } : null);
        }
        at += line.lastIndex;
      }
      const gap = /^\s*trailer\s*/.exec(this.text(at, 64));
      if (!gap) throw new PdfError("broken", "O fim do índice do PDF não foi encontrado.");
      return dictOf(this.valueAt(at + gap[0].length).raw);
    }

    async readStreamTable(offset) {
      const { dict, data } = await this.streamAt(offset);
      if (dict.get("Type") !== "/XRef") throw new PdfError("broken", "Índice do PDF não encontrado.");
      const [a, b, c] = arrayOf(dict.get("W")).map(Number), row = a + b + c;
      const index = dict.has("Index") ? arrayOf(dict.get("Index")).map(Number) : [0, Number(dict.get("Size"))];
      const field = (at, size) => { let v = 0; for (let i = 0; i < size; i++) v = v * 256 + data[at + i]; return v; };
      let at = 0;
      for (let s = 0; s < index.length; s += 2) for (let i = 0; i < index[s + 1] && at + row <= data.length; i++, at += row) {
        const type = a ? field(at, a) : 1, two = field(at + a, b), three = field(at + a + b, c), num = index[s] + i;
        if (!this.entries.has(num)) this.entries.set(num, type === 1 ? { offset: two, gen: three } : type === 2 ? { pack: two, gen: 0 } : null);
      }
      return dict;
    }

    // Sem índice confiável: o último objeto com cada número é o que vale
    async rebuild() {
      this.entries = new Map();
      this.packs.clear();
      this.pageList = null;
      this.rebuilt = this.usesStream = true;
      const size = 1 << 20, trailers = [];
      for (let from = 0; from < this.bytes.length; from += size) {
        const text = this.text(from, size + 64);
        for (const m of text.matchAll(/(?<![0-9])(\d{1,9})[\0\t\n\f\r ]+(\d{1,5})[\0\t\n\f\r ]+obj(?![a-z])/g)) if (m.index < size) this.entries.set(Number(m[1]), { offset: from + m.index, gen: Number(m[2]) });
        for (const m of text.matchAll(/trailer(?=\s*<<)/g)) if (m.index < size) trailers.push(from + m.index + 7);
      }
      const found = [];
      for (const at of trailers) { try { found.push(dictOf(this.valueAt(at).raw)); } catch (_) { /* pedaço estragado */ } }
      let catalog = null;
      for (const [num, entry] of [...this.entries]) {
        let raw;
        try { raw = this.valueAt(entry.offset, num).raw; } catch (_) { continue; }
        const type = /\/Type\s*\/(XRef|ObjStm|Catalog)\b/.exec(raw)?.[1];
        if (type === "XRef") found.push(dictOf(raw));
        else if (type === "Catalog") catalog = `${num} ${entry.gen} R`;
        else if (type === "ObjStm") {
          const pack = await this.openPack(num).catch(() => null);
          for (const inner of pack?.keys() || []) {
            if (!this.entries.has(inner)) this.entries.set(inner, { pack: num, gen: 0 });
            if (/\/Type\s*\/Catalog\b/.test(pack.get(inner))) catalog = `${inner} 0 R`;
          }
        }
      }
      this.trailer = found.reverse().find((t) => t.has("Encrypt")) || found.find((t) => REF.test(t.get("Root") || "")) || new Map(catalog ? [["Root", catalog]] : []);
      this.checkTrailer();
    }

    // O valor em um ponto do arquivo. Com `num`, confere se é o objeto esperado
    valueAt(offset, num) {
      for (let size = 2048; ; size *= 4) {
        const s = this.text(offset, size), whole = offset + size >= this.bytes.length;
        try {
          let i = 0;
          if (num !== undefined) {
            const head = /^\s*(\d+)\s+(\d+)\s+obj/.exec(s);
            if (!head || (num !== null && Number(head[1]) !== num)) throw new PdfError("broken", `Objeto ${num} fora do lugar.`);
            i = head[0].length;
          }
          i = skip(s, i);
          const end = endOf(s, i), after = skip(s, end);
          if (!whole && after + 8 > s.length) throw new NeedMore();
          const stream = /stream(\r\n|\n|\r)?/y;
          stream.lastIndex = after;
          return { raw: s.slice(i, end), data: stream.test(s) ? offset + stream.lastIndex : null };
        } catch (error) {
          if (!(error instanceof NeedMore) || whole) throw error instanceof NeedMore ? new PdfError("broken", "O PDF termina no meio de um objeto.") : error;
        }
      }
    }

    async streamAt(offset, num = null) {
      const { raw, data } = this.valueAt(offset, num);
      if (data === null) throw new PdfError("broken", "Conteúdo esperado não encontrado no PDF.");
      const dict = dictOf(raw), length = Number(await this.resolve(dict.get("Length")));
      let bytes = this.bytes.subarray(data, data + (Number.isFinite(length) ? length : 0));
      if (!Number.isFinite(length) || !/^\s*endstream/.test(this.text(data + length, 24))) {
        let end = data; // tamanho errado: vai até o fim marcado
        const mark = toBytes("endstream");
        while (end < this.bytes.length && !mark.every((b, i) => this.bytes[end + i] === b)) end++;
        bytes = this.bytes.subarray(data, end);
      }
      const filter = await this.resolve(dict.get("Filter")), names = filter?.startsWith("[") ? arrayOf(filter) : filter ? [filter] : [];
      const parms = await this.resolve(dict.get("DecodeParms")), list = parms?.startsWith("[") ? arrayOf(parms) : [parms];
      for (const [i, name] of names.entries()) {
        if (!["/FlateDecode", "/Fl"].includes(name)) throw new PdfError("unsupported", "Compressão de PDF não suportada.");
        bytes = unpredict(await inflate(bytes), dictOf(await this.resolve(list[i])));
      }
      return { dict, data: bytes };
    }

    async openPack(num) {
      if (this.packs.has(num)) return this.packs.get(num);
      const entry = this.entries.get(num);
      if (!entry || entry.pack !== undefined) throw new PdfError("broken", "Grupo de objetos não encontrado.");
      const { dict, data } = await this.streamAt(entry.offset, num), text = latin(data), first = Number(await this.resolve(dict.get("First")));
      const head = text.slice(0, first).trim().split(/\s+/).map(Number), pack = new Map();
      for (let i = 0; i + 1 < head.length; i += 2) {
        const at = skip(text, first + head[i + 1]);
        pack.set(head[i], text.slice(at, endOf(text, at)));
      }
      this.packs.set(num, pack);
      return pack;
    }

    async object(num) {
      if (this.changed?.has(num)) return this.changed.get(num).text;
      const entry = this.entries.get(num);
      if (!entry) return "null";
      if (entry.pack !== undefined) return (await this.openPack(entry.pack)).get(num) ?? "null";
      return this.valueAt(entry.offset, num).raw;
    }

    // Segue uma referência até o valor
    async resolve(raw) {
      for (let i = 0; i < 20; i++) {
        const ref = REF.exec(raw || "");
        if (!ref) return raw;
        raw = await this.object(Number(ref[1]));
      }
      return "null";
    }

    // [{ num, box: [x0, y0, x1, y1], rotate }], na ordem do documento
    async pages() {
      if (this.pageList) return this.pageList;
      const list = [], seen = new Set(), numbers = async (raw) => Promise.all(arrayOf(await this.resolve(raw)).map(async (v) => Number(await this.resolve(v))));
      const walk = async (ref, inherited) => {
        const num = Number(REF.exec(ref || "")?.[1]);
        if (!num || seen.has(num)) return;
        seen.add(num);
        const dict = dictOf(await this.object(num)), own = { ...inherited };
        for (const key of ["MediaBox", "CropBox", "Rotate"]) if (dict.has(key)) own[key] = dict.get(key);
        if (dict.has("Kids")) {
          for (const kid of arrayOf(await this.resolve(dict.get("Kids")))) await walk(kid, own);
          return;
        }
        const sorted = (b) => (b.length === 4 && b.every(Number.isFinite) ? [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])] : null);
        const media = sorted(await numbers(own.MediaBox)) || [0, 0, 612, 792], crop = sorted(await numbers(own.CropBox)) || media;
        const both = [Math.max(media[0], crop[0]), Math.max(media[1], crop[1]), Math.min(media[2], crop[2]), Math.min(media[3], crop[3])];
        const turn = Number(await this.resolve(own.Rotate)) || 0;
        list.push({ num, box: both[2] > both[0] && both[3] > both[1] ? both : media, rotate: ((Math.round(turn / 90) * 90) % 360 + 360) % 360 });
      };
      this.rootPages = dictOf(await this.resolve(this.trailer.get("Root"))).get("Pages");
      await walk(this.rootPages, {});
      return (this.pageList = list);
    }

    /* ---------- acrescentar ---------- */
    add(text, stream = null) {
      const num = this.next++;
      this.changed.set(num, { gen: 0, text, stream });
      return `${num} 0 R`;
    }
    change(num, text) { this.changed.set(num, { gen: this.entries.get(num)?.gen || 0, text, stream: null }); }

    async annotate(page, refs) {
      const dict = dictOf(await this.object(page.num)), old = arrayOf(await this.resolve(dict.get("Annots")));
      dict.set("Annots", `[${[...old, ...refs].join(" ")}]`);
      this.change(page.num, dictText(dict));
    }

    // Páginas novas no fim. make(pai) devolve o texto de cada uma
    async appendPages(pages) {
      const num = Number(REF.exec(this.rootPages)[1]), dict = dictOf(await this.object(num));
      const kids = arrayOf(await this.resolve(dict.get("Kids"))), count = Number(await this.resolve(dict.get("Count"))) || this.pageList.length;
      const refs = pages.map((make) => this.add(make(this.rootPages)));
      dict.set("Kids", `[${[...kids, ...refs].join(" ")}]`);
      dict.set("Count", String(count + refs.length));
      this.change(num, dictText(dict));
    }

    save() {
      const parts = [this.bytes], spots = new Map();
      let at = this.bytes.length;
      const put = (piece) => { const bytes = typeof piece === "string" ? toBytes(piece) : piece; parts.push(bytes); at += bytes.length; };
      put("\n");
      for (const [num, { gen, text, stream }] of this.changed) {
        spots.set(num, { offset: at, gen });
        put(`${num} ${gen} obj\n${text}`);
        if (stream) { put("\nstream\n"); put(stream); put("\nendstream"); }
        put("\nendobj\n");
      }
      const trailer = new Map([["Size", String(this.next + (this.usesStream ? 1 : 0))]]);
      for (const key of ["Root", "Info", "ID"]) if (this.trailer.has(key)) trailer.set(key, this.trailer.get(key));
      if (!this.rebuilt) trailer.set("Prev", String(this.start));
      const start = at;
      if (this.usesStream) {
        const own = this.next, rows = new Map(spots);
        rows.set(own, { offset: start, gen: 0 });
        if (this.rebuilt) {
          rows.set(0, null);
          for (const [num, entry] of this.entries) if (!rows.has(num)) rows.set(num, entry && entry.pack !== undefined ? { pack: entry.pack, index: [...(this.packs.get(entry.pack)?.keys() || [])].indexOf(num) } : entry);
        }
        const nums = [...rows.keys()].sort((a, b) => a - b), table = new Uint8Array(nums.length * 8), view = new DataView(table.buffer), index = [];
        nums.forEach((num, i) => {
          const row = rows.get(num), last = index.at(-1);
          if (last && last[0] + last[1] === num) last[1]++; else index.push([num, 1]);
          view.setUint8(i * 8, !row ? 0 : row.pack !== undefined ? 2 : 1);
          view.setUint32(i * 8 + 1, !row ? 0 : row.pack ?? row.offset);
          view.setUint16(i * 8 + 6, !row ? 65535 : row.pack !== undefined ? row.index : row.gen);
        });
        put(`${own} 0 obj\n${dictText(new Map([["Type", "/XRef"], ...trailer, ["W", "[1 4 3]"], ["Index", `[${index.flat().join(" ")}]`], ["Length", String(table.length)]]))}\nstream\n`);
        put(table);
        put("\nendstream\nendobj\n");
      } else {
        put("xref\n");
        const nums = [...spots.keys()].sort((a, b) => a - b);
        for (let i = 0; i < nums.length;) {
          let j = i;
          while (nums[j + 1] === nums[j] + 1) j++;
          put(`${nums[i]} ${j - i + 1}\n${nums.slice(i, j + 1).map((n) => `${String(spots.get(n).offset).padStart(10, "0")} ${String(spots.get(n).gen).padStart(5, "0")} n\r\n`).join("")}`);
          i = j + 1;
        }
        put(`trailer\n${dictText(trailer)}\n`);
      }
      put(`startxref\n${start}\n%%EOF\n`);
      const out = new Uint8Array(at);
      let to = 0;
      for (const part of parts) { out.set(part, to); to += part.length; }
      return out;
    }
  }

  root.PdfDocument = PdfDocument;
  root.PdfDocumentError = PdfError;
})(typeof window === "undefined" ? globalThis : window);
