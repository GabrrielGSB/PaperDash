// Grava a cena em movimento: GIF (codificador próprio) ou vídeo. O vídeo sai quadro a quadro (animation-video.js); só se este
// navegador não souber, usa-se o gravador dele, em tempo real, que pode perder quadros. Sem tela.
import { encodeVideo, pickCodec } from "./animation-video.js";

/* ---------------- GIF ---------------- */
// Paleta de até 255 cores pelo corte da mediana; `samples`: lista de [r, g, b]
export function paletteOf(samples, limit = 255) {
  let boxes = [samples];
  const spread = (box) => { let best = [0, 0]; for (let c = 0; c < 3; c++) { let low = 255, high = 0; for (const s of box) { if (s[c] < low) low = s[c]; if (s[c] > high) high = s[c]; } if (high - low > best[1]) best = [c, high - low]; } return best; };
  let info = [spread(samples)];
  while (boxes.length < limit) {
    let pick = -1, score = 0;
    boxes.forEach((b, i) => { const v = info[i][1] * Math.sqrt(b.length); if (b.length > 1 && info[i][1] > 0 && v > score) { score = v; pick = i; } });
    if (pick < 0) break;
    const [c] = info[pick], box = boxes[pick].sort((a, b) => a[c] - b[c]);
    let half = box.length >> 1;
    // Cores iguais ficam do mesmo lado
    while (half < box.length && box[half][c] === box[half - 1][c]) half++;
    if (half === box.length) { half = box.length >> 1; while (half > 1 && box[half][c] === box[half - 1][c]) half--; }
    boxes.splice(pick, 1, box.slice(0, half), box.slice(half));
    info.splice(pick, 1, spread(boxes[pick]), spread(boxes[pick + 1]));
  }
  return boxes.map((b) => [0, 1, 2].map((c) => Math.round(b.reduce((s, x) => s + x[c], 0) / b.length)));
}
const lzw = (pixels, bits) => {
  const out = [], clear = 1 << bits, end = clear + 1;
  let size = bits + 1, next = end + 1, acc = 0, held = 0, table = new Map();
  const put = (code) => { acc |= code << held; held += size; while (held >= 8) { out.push(acc & 255); acc >>>= 8; held -= 8; } };
  put(clear);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const c = pixels[i], key = prefix * 256 + c, found = table.get(key);
    if (found !== undefined) { prefix = found; continue; }
    put(prefix);
    if (next === 4096) { put(clear); table = new Map(); next = end + 1; size = bits + 1; }
    else { table.set(key, next); if (next === 1 << size && size < 12) size++; next++; }
    prefix = c;
  }
  put(prefix);
  put(end);
  if (held) out.push(acc & 255);
  return out;
};
// add(pixels RGBA) por quadro; o que não mudou de um quadro para o outro fica transparente
export function createGif(width, height, fps, palette) {
  const bytes = [], word = (v) => bytes.push(v & 255, v >> 8), text = (s) => { for (const c of s) bytes.push(c.charCodeAt(0)); };
  const near = new Map(), full = [...palette], clear = 255;
  while (full.length < 256) full.push([0, 0, 0]);
  const indexOf = (r, g, b) => {
    const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
    let hit = near.get(key);
    if (hit === undefined) {
      let best = Infinity;
      palette.forEach((p, i) => { const d = 3 * (p[0] - r) ** 2 + 6 * (p[1] - g) ** 2 + (p[2] - b) ** 2; if (d < best) { best = d; hit = i; } });
      near.set(key, hit);
    }
    return hit;
  };
  text("GIF89a");
  word(width); word(height);
  bytes.push(0xf7, 0, 0);
  full.forEach((c) => bytes.push(...c));
  text("!");
  bytes.push(0xff, 11);
  text("NETSCAPE2.0");
  bytes.push(3, 1, 0, 0, 0);
  let last = null, time = 0, spent = 0;
  return {
    add(data) {
      const now = new Uint8Array(width * height), sent = new Uint8Array(width * height);
      for (let i = 0; i < now.length; i++) { now[i] = indexOf(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]); sent[i] = last && last[i] === now[i] ? clear : now[i]; }
      // Centésimos de segundo, sem acumular o arredondamento
      time += 100 / fps;
      const delay = Math.max(2, Math.round(time - spent));
      spent += delay;
      bytes.push(0x21, 0xf9, 4, 0x05, delay & 255, delay >> 8, clear, 0, 0x2c, 0, 0, 0, 0);
      word(width); word(height);
      bytes.push(0, 8);
      const code = lzw(sent, 8);
      for (let i = 0; i < code.length; i += 255) { const part = code.slice(i, i + 255); bytes.push(part.length); for (const b of part) bytes.push(b); }
      bytes.push(0);
      last = now;
    },
    finish() { bytes.push(0x3b); return Uint8Array.from(bytes); },
  };
}

/* ---------------- gravação ---------------- */
export const videoTypes = () => [["mp4", "MP4", ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01E", "video/mp4"]], ["webm", "WebM", ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]]]
  .map(([ext, name, list]) => ({ ext, name, mime: typeof MediaRecorder !== "undefined" && list.find((m) => MediaRecorder.isTypeSupported(m)) })).filter((t) => t.mime);

// Os formatos que este navegador grava: { ext, name, mime (do gravador em tempo real, ou undefined), exact: quadro a quadro? }
export async function movieTypes() {
  const live = new Map(videoTypes().map((t) => [t.ext, t])), out = [];
  for (const [ext, name] of [["mp4", "MP4"], ["webm", "WebM"]]) {
    const exact = !!(await pickCodec(ext, 1280, 720, 30));
    if (exact || live.has(ext)) out.push({ ext, name, mime: live.get(ext)?.mime, exact });
  }
  return out;
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// `draw(t)`: canvas do instante t (0 a 1), ou uma promessa dele. `type`: "gif", "mp4" ou "webm"; `mime`: para o gravador em tempo real. `stopped()`: a pessoa cancelou? Devolve um Blob, ou null
export async function record({ draw, seconds, fps, width, height, type, mime, progress, stopped }) {
  if (type === "gif") {
    const count = Math.max(2, Math.round(seconds * fps)), read = async (t) => (await draw(t)).getContext("2d").getImageData(0, 0, width, height).data, samples = [];
    for (let i = 0; i < 8; i++) {
      const data = await read(i / 8), step = Math.max(1, Math.floor((width * height) / 5000));
      for (let k = 0; k < data.length; k += step * 4) samples.push([data[k], data[k + 1], data[k + 2]]);
      progress((i / 8) * 0.1);
      await pause(0);
      if (stopped()) return null;
    }
    const gif = createGif(width, height, fps, paletteOf(samples));
    for (let i = 0; i < count; i++) {
      gif.add(await read(i / count));
      progress(0.1 + (0.9 * (i + 1)) / count);
      await pause(0);
      if (stopped()) return null;
    }
    return new Blob([gif.finish()], { type: "image/gif" });
  }
  const pick = await pickCodec(type, width, height, fps);
  if (pick) return encodeVideo({ draw, seconds, fps, width, height, pick, progress, stopped });
  if (!mime) throw new Error("este navegador não grava vídeo nesse tamanho");
  // O navegador grava em tempo real: cada quadro mostra o instante em que é desenhado
  const canvas = document.createElement("canvas"), pen = canvas.getContext("2d");
  canvas.width = width;
  canvas.height = height;
  pen.drawImage(await draw(0), 0, 0);
  const stream = canvas.captureStream(0), track = stream.getVideoTracks()[0], chunks = [], recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: Math.round(width * height * fps * 0.18) });
  recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = (e) => reject(e.error || new Error("o navegador não conseguiu gravar")); });
  recorder.start();
  const begin = performance.now();
  for (let i = 0; !stopped(); i++) {
    const t = (performance.now() - begin) / 1000 / seconds;
    if (t >= 1) break;
    pen.drawImage(await draw(t), 0, 0);
    track.requestFrame();
    progress(t);
    await pause(Math.max(0, begin + ((i + 1) * 1000) / fps - performance.now()));
  }
  recorder.stop();
  await done;
  track.stop();
  return stopped() ? null : new Blob(chunks, { type: mime.split(";")[0] });
}
