// OBJ e 3MF a partir dos triângulos calculados pelo motor. Unidade: milímetro.

export function toOBJ(parts) {
  let out = "# PaperDash - Modelagem 3D (mm)\n";
  let base = 1;
  for (const part of parts) {
    out += `o ${part.name.replace(/\s+/g, "_")}\n`;
    const v = part.vertices, t = part.triangles;
    for (let i = 0; i < v.length; i += 3) out += `v ${v[i]} ${v[i + 1]} ${v[i + 2]}\n`;
    for (let i = 0; i < t.length; i += 3) out += `f ${t[i] + base} ${t[i + 1] + base} ${t[i + 2] + base}\n`;
    base += v.length / 3;
  }
  return new Blob([out], { type: "model/obj" });
}

const xml = (s) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));

// O 3MF exige vértices compartilhados entre triângulos: junta os repetidos de cada face
function weld(part) {
  const index = new Map(), vertices = [], map = [];
  for (let i = 0; i < part.vertices.length; i += 3) {
    const key = [0, 1, 2].map((k) => Math.round(part.vertices[i + k] * 1e4)).join(",");
    if (!index.has(key)) {
      index.set(key, vertices.length);
      vertices.push([part.vertices[i], part.vertices[i + 1], part.vertices[i + 2]]);
    }
    map.push(index.get(key));
  }
  const triangles = [];
  for (let i = 0; i < part.triangles.length; i += 3) {
    const t = [0, 1, 2].map((k) => map[part.triangles[i + k]]);
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) triangles.push(t);
  }
  return { vertices, triangles };
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes) => (bytes.reduce((c, b) => CRC[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

// Zip sem compressão (o bastante para um 3MF)
function zip(files) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  const record = (size, fields) => {
    const view = new DataView(new ArrayBuffer(size));
    for (const [at, value, bytes] of fields) bytes === 4 ? view.setUint32(at, value, true) : view.setUint16(at, value, true);
    return new Uint8Array(view.buffer);
  };
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const local = record(30, [[0, 0x04034b50, 4], [4, 20, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, n.length, 2]]);
    chunks.push(local, n, data);
    central.push(record(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, n.length, 2], [42, offset, 4]]), n);
    offset += local.length + n.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = record(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, size, 4], [16, offset, 4]]);
  return new Blob([...chunks, ...central, end], { type: "model/3mf" });
}

export function to3MF(parts) {
  const objects = parts.map((part, i) => {
    const { vertices, triangles } = weld(part);
    return `<object id="${i + 1}" type="model" name="${xml(part.name)}"><mesh><vertices>${vertices.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("")}</vertices><triangles>${triangles.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("")}</triangles></mesh></object>`;
  }).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects}</resources><build>${parts.map((_, i) => `<item objectid="${i + 1}"/>`).join("")}</build></model>`;
  return zip([
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ["3D/3dmodel.model", model],
  ]);
}
