/* Vídeo quadro a quadro: cada quadro é desenhado, comprimido pelo navegador (WebCodecs) e guardado com o instante exato, demore o
   que demorar. O navegador entrega só o vídeo comprimido; os arquivos MP4 e WebM são montados aqui. Sem tela. */

const text = (s) => [...s].map((c) => c.charCodeAt(0));
const join = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u8 = (...v) => Uint8Array.from(v), u16 = (v) => u8(v >> 8 & 255, v & 255), u32 = (v) => u8(v >>> 24, v >>> 16 & 255, v >>> 8 & 255, v & 255);
const u64 = (v) => join([u32(Math.floor(v / 2 ** 32)), u32(v % 2 ** 32)]);

/* frames: [{ data: Uint8Array, key: é um quadro inteiro? }], na ordem; todos duram 1 ÷ fps.
   config: a descrição que o codificador deu (decoderConfig): { description: avcC, colorSpace } */
const NCLX = { primaries: { bt709: 1, bt470bg: 5, smpte170m: 6 }, transfer: { bt709: 1, smpte170m: 6, "iec61966-2-1": 13 }, matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 } };
export function muxMP4(frames, { width, height, fps, config }) {
  const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), u8(...text(type)), body]); };
  const full = (type, flags, ...parts) => box(type, u32(flags), ...parts);
  // Cada quadro dura TICK em `scale` partes de segundo: serve também para taxas quebradas
  const TICK = 1000, scale = Math.round(fps * TICK), long = frames.length * TICK, MOVIE = 1000, seconds = Math.round((long / scale) * MOVIE);
  const matrix = join([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32)), zeros = (n) => new Uint8Array(n);
  const space = config.colorSpace || {}, known = NCLX.primaries[space.primaries] !== undefined;
  const color = known ? [box("colr", u8(...text("nclx")), u16(NCLX.primaries[space.primaries]), u16(NCLX.transfer[space.transfer] ?? 2), u16(NCLX.matrix[space.matrix] ?? 2), u8(space.fullRange ? 128 : 0))] : [];
  const avcC = config.description instanceof Uint8Array ? config.description : new Uint8Array(config.description.buffer || config.description, config.description.byteOffset || 0, config.description.byteLength);
  const entry = box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box("avcC", avcC), ...color);
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const ftyp = box("ftyp", u8(...text("isom")), u32(512), u8(...text("isomiso2avc1mp41")));
  // O índice vai antes do vídeo, para tocar enquanto baixa; o tamanho dele não depende do lugar do vídeo
  const moov = (offset) => box("moov",
    full("mvhd", 0, u32(0), u32(0), u32(MOVIE), u32(seconds), u32(0x10000), u16(0x100), zeros(10), matrix, zeros(24), u32(2)),
    box("trak",
      full("tkhd", 3, u32(0), u32(0), u32(1), u32(0), u32(seconds), zeros(8), u16(0), u16(0), u16(0), u16(0), matrix, u32(width * 65536), u32(height * 65536)),
      box("mdia",
        full("mdhd", 0, u32(0), u32(0), u32(scale), u32(long), u16(0x55c4), u16(0)),
        full("hdlr", 0, u32(0), u8(...text("vide")), zeros(12), u8(...text("PaperDash"), 0)),
        box("minf",
          full("vmhd", 1, zeros(8)),
          box("dinf", full("dref", 0, u32(1), full("url ", 1))),
          box("stbl",
            full("stsd", 0, u32(1), entry),
            full("stts", 0, u32(1), u32(frames.length), u32(TICK)),
            full("stss", 0, u32(keys.length), join(keys.map(u32))),
            full("stsc", 0, u32(1), u32(1), u32(frames.length), u32(1)),
            full("stsz", 0, u32(0), u32(frames.length), join(frames.map((f) => u32(f.data.length)))),
            full("stco", 0, u32(1), u32(offset)))))));
  const size = frames.reduce((n, f) => n + f.data.length, 0), head = join([ftyp, moov(0)]).length + 8;
  if (size + 8 >= 2 ** 32) throw new Error("o vídeo passou de 4 GB");
  return join([ftyp, moov(head), u32(size + 8), u8(...text("mdat")), ...frames.map((f) => f.data)]);
}

export function muxWebM(frames, { width, height, fps, codec }) {
  // Tamanho sempre em 8 bytes: não precisa saber quantos cabem
  const size = (n) => join([u8(1), u64(n).subarray(1)]), id = (hex) => u8(...hex.match(/../g).map((h) => parseInt(h, 16)));
  const el = (hex, ...parts) => { const body = join(parts); return join([id(hex), size(body.length), body]); };
  const uint = (hex, v) => { let n = 1; while (v >= 2 ** (8 * n)) n++; return el(hex, u64(v).subarray(8 - n)); }, string = (hex, s) => el(hex, u8(...text(s)));
  const float = (hex, v) => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v); return el(hex, b); };
  const at = (i) => Math.round((i * 1000) / fps); // em ms
  const head = el("1a45dfa3", uint("4286", 1), uint("42f7", 1), uint("42f2", 4), uint("42f3", 8), string("4282", "webm"), uint("4287", 4), uint("4285", 2));
  const info = el("1549a966", uint("2ad7b1", 1000000), float("4489", at(frames.length)), string("4d80", "PaperDash"), string("5741", "PaperDash"));
  const track = el("1654ae6b", el("ae", uint("d7", 1), uint("73c5", 1), uint("83", 1), string("86", codec), uint("23e383", Math.round(1e9 / fps)), el("e0", uint("b0", width), uint("ba", height))));
  // Um grupo por quadro inteiro: é por eles que se pula no vídeo. O instante dentro do grupo cabe em 16 bits
  const groups = [];
  frames.forEach((f, i) => { const g = groups.at(-1); if (!g || f.key || at(i) - at(g[0]) > 30000) groups.push([i]); else g.push(i); });
  const clusters = groups.map((g) => el("1f43b675", uint("e7", at(g[0])), ...g.map((i) => el("a3", u8(0x81), u16(at(i) - at(g[0])), u8(frames[i].key ? 0x80 : 0), frames[i].data))));
  let place = info.length + track.length;
  const cues = el("1c53bb6b", ...groups.map((g, k) => { const cue = el("bb", uint("b3", at(g[0])), el("b7", uint("f7", 1), el("f1", u64(place)))); place += clusters[k].length; return cue; }));
  return join([head, el("18538067", info, track, ...clusters, cues)]);
}

/* ---------------- codificar ---------------- */
// O nível do H.264 que dá conta do tamanho e da velocidade: [quadradinhos por quadro, por segundo, nível]
const LEVELS = [[3600, 108000, 31], [8192, 245760, 40], [8704, 522240, 42], [22080, 589824, 50], [36864, 983040, 51], [36864, 2073600, 52]];
export function codecsFor(ext, width, height, fps) {
  if (ext === "webm") return [["vp09.00.51.08", "V_VP9"], ["vp8", "V_VP8"]];
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16), from = LEVELS.findIndex(([size, rate]) => blocks <= size && blocks * fps <= rate);
  const levels = (from < 0 ? LEVELS.slice(-1) : LEVELS.slice(from)).map(([, , l]) => l.toString(16).padStart(2, "0"));
  return levels.flatMap((l) => ["6400", "4d00", "42e0"].map((profile) => [`avc1.${profile}${l}`, "avc1"]));
}
const setup = (codec, width, height, fps) => ({ codec, width, height, framerate: fps, bitrate: Math.round(width * height * fps * 0.18), bitrateMode: "variable", latencyMode: "quality", ...(codec.startsWith("avc1") && { avc: { format: "avc" } }) });
// A configuração que este navegador aceita, ou null
export async function pickCodec(ext, width, height, fps) {
  if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
  for (const [codec, name] of codecsFor(ext, width, height, fps)) {
    try { const { supported } = await VideoEncoder.isConfigSupported(setup(codec, width, height, fps)); if (supported) return { ext, codec, name }; } catch (_) { /* codec desconhecido aqui */ }
  }
  return null;
}
// Dá a vez à tela. Com a aba escondida, um setTimeout esperaria 1 s
const breathe = () => new Promise((resolve) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); resolve(); }; c.port2.postMessage(0); });

// draw(t): canvas do instante t, de 0 a 1 (ou uma promessa dele). stopped(): a pessoa cancelou? Devolve um Blob, ou null
export async function encodeVideo({ draw, seconds, fps, width, height, pick, progress, stopped }) {
  const count = Math.max(1, Math.round(seconds * fps)), frames = [], every = Math.max(1, Math.round(fps * 2));
  let config = null, failed = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => { if (meta?.decoderConfig) config = meta.decoderConfig; const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); frames.push({ data, key: chunk.type === "key" }); },
    error: (e) => { failed = e; },
  });
  try {
    encoder.configure(setup(pick.codec, width, height, fps));
    for (let i = 0; i < count; i++) {
      if (stopped()) return null;
      const frame = new VideoFrame(await draw(i / count), { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i % every === 0 });
      frame.close();
      progress(((i + 1) / count) * 0.97);
      do await breathe(); while (encoder.encodeQueueSize > 4 && !failed && !stopped());
      if (failed) throw failed;
    }
    await encoder.flush();
    if (failed) throw failed;
    if (frames.length !== count) throw new Error(`saíram ${frames.length} de ${count} quadros`);
    const info = { width, height, fps, config: config || {}, codec: pick.name };
    progress(1);
    return new Blob([pick.ext === "webm" ? muxWebM(frames, info) : muxMP4(frames, info)], { type: `video/${pick.ext}` });
  } finally { if (encoder.state !== "closed") encoder.close(); }
}
