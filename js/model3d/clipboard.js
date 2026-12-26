// Ctrl+C e Ctrl+V de peças e de elementos do esboço. O conteúdo fica na memória; a área de
// transferência do sistema leva só uma marca, para não disputar o Ctrl+V com as imagens.
const MARK = "paperdash-3d-clipboard";
const clone = (v) => JSON.parse(JSON.stringify(v));
let held = null; // { parts, joints } ou { sketch: { loops, constraints } }, mais `count` colagens

const studio = () => window.Model3DStudio;
const busy = (e) => APP.activeTab !== "model3d" || !studio().root?.isConnected
  || e.target.closest?.("input, textarea, select, [contenteditable='true'], .md-studio-files-win")
  || studio().root.querySelector(".m3d-draft") || document.getElementById("board-radial-editor-backdrop");

function copyParts() {
  const s = studio();
  const parts = s.model.features.filter((f) => s.selection.includes(f.id));
  if (!parts.length) return null;
  const ids = new Set(parts.map((f) => f.id));
  // Vão junto as juntas, os grupos e os contatos só entre as copiadas, e os vínculos entre essas juntas
  const all = s.model.joints || [], inside = all.filter((j) => (j.parts ? j.parts.every((p) => ids.has(p.id || p)) : ids.has(j.parent) && ids.has(j.child)));
  const kept = new Set(inside.map((j) => j.id)), joints = [...inside, ...all.filter((j) => j.type === "link" && kept.has(j.from.joint) && kept.has(j.to.joint))];
  return { parts: clone(parts), joints: clone(joints) };
}

function pasteParts() {
  const s = studio();
  const shift = 10 * held.count;
  const renamed = new Map();
  const names = new Set(s.model.features.map((f) => f.name));
  const copies = clone(held.parts).map((f) => {
    renamed.set(f.id, (f.id = s.uid("f")));
    let name = f.name;
    for (let n = 2; names.has(name); n++) name = `${held.parts.find((p) => p.name === f.name).name} (${n})`;
    names.add((f.name = name));
    f.position = [f.position[0] + shift, f.position[1] - shift, f.position[2]].map((v) => Math.round(v * 1000) / 1000);
    return f;
  });
  const fresh = new Map(held.joints.map((j) => [j.id, s.uid("j")])), end = (e) => ({ ...e, joint: fresh.get(e.joint) });
  const joints = clone(held.joints).map((j) => ({
    ...j, id: fresh.get(j.id),
    ...(j.parts ? { parts: j.parts.map((p) => (p.id ? { ...p, id: renamed.get(p.id) } : renamed.get(p))) } : j.type === "link" ? { from: end(j.from), to: end(j.to) } : { parent: renamed.get(j.parent), child: renamed.get(j.child) }),
  }));
  s.childPath = null;
  s.selection = copies.map((f) => f.id);
  s.change((list) => {
    list.push(...copies);
    if (joints.length) s.model.joints = [...(s.model.joints || []), ...joints];
  });
}

document.addEventListener("copy", (e) => {
  if (busy(e)) return;
  const s = studio();
  const content = s.sketch ? s.copySketch() : copyParts();
  if (!content) return;
  held = { ...content, count: 0 };
  e.clipboardData.setData("text/plain", MARK);
  e.preventDefault();
});

document.addEventListener("paste", (e) => {
  if (busy(e) || !held || e.clipboardData.getData("text/plain") !== MARK) return;
  e.preventDefault();
  const s = studio();
  // Cada colagem cai um pouco adiante da anterior
  if (s.sketch && held.sketch) { held.count++; s.pasteSketch(held.sketch, 5 * held.count); }
  else if (!s.sketch && held.parts) { held.count++; pasteParts(); }
  else showToast(held.sketch ? "Entre num esboço para colar esses traços." : "Saia do esboço para colar as peças.", "info");
});
