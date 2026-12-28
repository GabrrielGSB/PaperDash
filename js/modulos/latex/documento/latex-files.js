/* Os arquivos do projeto LaTeX: caminhos, tipos, identificadores, texto seguro para HTML, o .zip para baixar e o desenho da pasta. */
(function (root) {
  "use strict";

  /* -------------------- HELPERS -------------------- */
  function genId(prefix = "lx") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function escHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizePath(p) {
    return String(p || "")
      .replace(/\\/g, "/")
      .replace(/^\/+/, "")
      .replace(/\/+/g, "/")
      .replace(/\/$/, "")
      .trim();
  }

  function dirOf(p) {
    const clean = normalizePath(p);
    const idx = clean.lastIndexOf("/");
    return idx >= 0 ? clean.slice(0, idx) : "";
  }

  function baseOf(p) {
    const clean = normalizePath(p);
    const idx = clean.lastIndexOf("/");
    return idx >= 0 ? clean.slice(idx + 1) : clean;
  }

  function detectKind(filePath) {
    const lower = String(filePath || "").toLowerCase();
    if (lower.endsWith(".bib")) return "bib";
    if (lower.endsWith(".cls")) return "cls";
    if (lower.endsWith(".sty")) return "sty";
    if (/\.(png|jpe?g|webp|svg|gif)$/.test(lower)) return "image";
    return "tex";
  }

  function dataUrlToBytes(dataUrl) {
    const base64 = String(dataUrl || "").split(",")[1] || "";
    if (typeof atob === "function") {
      const bin = atob(base64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(base64, "base64"));
  }

  /* -------------------- CRC-32 & PKZIP (STORE) -------------------- */
  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipBytes(files) {
    const enc = new TextEncoder();
    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    const u16 = (arr, pos, v) => { arr[pos] = v & 0xff; arr[pos + 1] = (v >>> 8) & 0xff; };
    const u32 = (arr, pos, v) => {
      arr[pos] = v & 0xff;
      arr[pos + 1] = (v >>> 8) & 0xff;
      arr[pos + 2] = (v >>> 16) & 0xff;
      arr[pos + 3] = (v >>> 24) & 0xff;
    };

    const list = Array.isArray(files) ? files : [];
    for (const f of list) {
      const pathStr = normalizePath(f.path);
      if (!pathStr) continue;
      const nameBytes = enc.encode(pathStr);
      const dataBytes = (f.kind === "image" || String(f.content || "").startsWith("data:"))
        ? dataUrlToBytes(f.content)
        : enc.encode(String(f.content ?? ""));
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      u32(lh, 0, 0x04034b50);
      u16(lh, 4, 20);
      u16(lh, 6, 0x0800); // UTF-8
      u16(lh, 8, 0); // STORE
      u16(lh, 10, 0);
      u16(lh, 12, 0);
      u32(lh, 14, crc);
      u32(lh, 18, dataBytes.length);
      u32(lh, 22, dataBytes.length);
      u16(lh, 26, nameBytes.length);
      u16(lh, 28, 0);
      lh.set(nameBytes, 30);

      localChunks.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      u32(ch, 0, 0x02014b50);
      u16(ch, 4, 20);
      u16(ch, 6, 20);
      u16(ch, 8, 0x0800);
      u16(ch, 10, 0);
      u16(ch, 12, 0);
      u16(ch, 14, 0);
      u32(ch, 16, crc);
      u32(ch, 20, dataBytes.length);
      u32(ch, 24, dataBytes.length);
      u16(ch, 28, nameBytes.length);
      u16(ch, 30, 0);
      u16(ch, 32, 0);
      u16(ch, 34, 0);
      u16(ch, 36, 0);
      u32(ch, 38, 0);
      u32(ch, 42, offset);
      ch.set(nameBytes, 46);
      centralChunks.push(ch);

      offset += lh.length + dataBytes.length;
    }

    const centralSize = centralChunks.reduce((s, a) => s + a.length, 0);
    const eocd = new Uint8Array(22);
    u32(eocd, 0, 0x06054b50);
    u16(eocd, 4, 0);
    u16(eocd, 6, 0);
    u16(eocd, 8, centralChunks.length);
    u16(eocd, 10, centralChunks.length);
    u32(eocd, 12, centralSize);
    u32(eocd, 16, offset);
    u16(eocd, 20, 0);

    const totalLen = offset + centralSize + eocd.length;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const c of localChunks) { out.set(c, pos); pos += c.length; }
    for (const c of centralChunks) { out.set(c, pos); pos += c.length; }
    out.set(eocd, pos);
    return out;
  }

  /* -------------------- ÍCONES SVG DO EXPLORADOR -------------------- */
  function exFolderSvg() {
    return `<svg class="latex-studio-ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">
      <path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>
      <path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>
      <rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>
    </svg>`;
  }

  root.LatexFiles = {
    genId, escHtml, normalizePath, dirOf, baseOf, detectKind, dataUrlToBytes, buildZipBytes, exFolderSvg
  };
})(typeof window !== "undefined" ? window : globalThis);
