// Medição de desempenho da Modelagem 3D. Não é um teste: roda com  node ferramentas/desempenho.mjs model3d
// Só quando a pessoa pedir expressamente: agentes/Guia_do_Projeto.md, receita 7.27
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { serialize } from "node:v8";
import vm from "node:vm";

export const ficha = {
  modulo: "model3d", nome: "Modelagem 3D",
  vendor: ["replicad", "planegcs", "three"],
  minutos: ["5 a 8", "de 10 a 14"], // o motor de sólidos é demorado
  volumes: {
    passos: { unidade: "furos em uma peça", pequeno: 5, medio: 12, grande: 30, extremo: 380 },
    pecas: { unidade: "peças no modelo", pequeno: 10, medio: 25, grande: 80, extremo: 2000 },
    lados: { unidade: "lados no esboço", pequeno: 8, medio: 24, grande: 80, extremo: 400 },
    triangulos: { unidade: "triângulos na peça", pequeno: 2000, medio: 20000, grande: 200000, extremo: 2000000 },
    subpecas: { unidade: "subpeças na montagem", pequeno: 5, medio: 15, grande: 50, extremo: 400 }
  },
  contagens: { gravacoes: "gravações", triangulos: "triângulos na tela", linhas: "linhas no desenho" },
  tamanhos: { bytes: "bytes" },
  trocados: ["refresh", "setTool", "closeSketch", "cancelOperation", "IndexedDB", "a linha de trabalho do motor (Worker)", "a janela do painel Subpeças"],
  naoMede: ["o giro da cena e o desenho na tela", "a lista de peças e a linha do tempo desenhadas", "a memória do motor de sólidos", "a abertura do motor", "as miniaturas das montagens", "as juntas", "a animação", "a simulação de esforço", "as formas livres", "as peças importadas", "a colaboração"],
  naoSeAplica: {}
};

/* ---- o motor de verdade, sem a linha de trabalho do navegador ---- */
const pelaRede = globalThis.fetch, respostas = new Map();
globalThis.fetch = async (url, ...mais) => (String(url).startsWith("file:") ? new Response(await readFile(new URL(url)), { headers: { "Content-Type": "application/wasm" } }) : pelaRede(url, ...mais));
globalThis.self = { postMessage: (r) => { if ("result" in r || "error" in r) { respostas.get(r.id)?.(r); respostas.delete(r.id); } } };
let pedidos = 0;
async function pedir(op, payload) {
  const id = ++pedidos, r = await new Promise((pronto) => { respostas.set(id, pronto); globalThis.self.onmessage({ data: { id, op, payload: structuredClone({ meshes: {}, ...payload }) } }); });
  if (r.error) throw new Error(r.error);
  return r.result;
}
const pasta = "../../js/modulos/model3d/";
let partes = null;
async function carregar() {
  await import(`${pasta}motor/kernel-worker.js`);
  const [THREE, sob, esboco, arquivos] = await Promise.all([import("../../vendor/three/three.module.js"), import(`${pasta}cena/hover.js`), import(`${pasta}esboco/constraints.js`), import(`${pasta}motor/exporters.js`)]);
  const gcs = await esboco.loadSolver();
  await pedir("mesh", { feature: caixa("c", 9, 9, 9) }); // o motor termina de abrir aqui, fora de qualquer tempo
  return { THREE, sob, esboco, arquivos, gcs };
}

/* ---- o modelo: sempre o mesmo para o mesmo volume ---- */
const LUGAR = { position: [0, 0, 0], rotation: [0, 0, 0], visible: true };
const caixa = (id, x, y, z, mais = {}) => ({ id, type: "box", name: id, params: { x, y, z }, ...LUGAR, ...mais });
const sobre = (peca, id, type, params) => ({ id, type, name: id, params, position: peca.position, rotation: peca.rotation, visible: true, children: [{ ...peca, position: [0, 0, 0], rotation: [0, 0, 0] }] });
const furo = (peca, id, x, y, m = 4, mais = {}) => sobre(peca, id, "thread", { m, depth: 40, plain: true, at: [x, y, 1], normal: [0, 0, 1], ...mais });
// Os furos em grade, longe da beirada; sobra uma faixa na esquerda para o furo a mais
function lugarDo(i, n) {
  const colunas = Math.ceil(Math.sqrt(n * 1.3)), linhas = Math.ceil(n / colunas);
  return [0.14 + (0.78 * (i % colunas)) / Math.max(1, colunas - 1), 0.1 + (0.8 * Math.floor(i / colunas)) / Math.max(1, linhas - 1)];
}
const medidaDoFuro = (n) => (n > 100 ? 1.6 : 4);
// Um número que não muda nada na forma: para o motor é outra peça, e ele calcula tudo de novo
const outra = (f, n) => (f.children ? { ...f, children: f.children.map((c) => outra(c, n)) } : { ...f, params: { ...f.params, nada: n } });

// Uma engrenagem: ponta para fora, ponta para dentro, com todos os lados amarrados
function contorno(n) {
  const ponto = (i) => { const a = (i / n) * Math.PI * 2, r = i % 2 ? 24 : 30; return [Math.round((60 + r * Math.cos(a)) * 1e3) / 1e3, Math.round(r * Math.sin(a) * 1e3) / 1e3]; };
  const loops = [{ type: "path", start: ponto(0), segments: Array.from({ length: n }, (_, i) => ({ to: ponto((i + 1) % n) })) }];
  const lado = Math.hypot(ponto(1)[0] - ponto(0)[0], ponto(1)[1] - ponto(0)[1]);
  const regras = [{ type: "length", value: lado * 1.02, refs: [{ loop: 0, segment: 0 }] }, ...Array.from({ length: Math.floor(n / 2) - 1 }, (_, i) => ({ type: "equal", refs: [{ loop: 0, segment: 0 }, { loop: 0, segment: i * 2 + 2 }] }))];
  return { loops, regras };
}

/* ---- o estúdio, com o histórico de verdade e sem a tela ---- */
function abrirEstudio(contas) {
  const relogios = new Map();
  let n = 0;
  const context = {
    console, structuredClone, performance, navigator: { hardwareConcurrency: 4 }, requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    setTimeout: (f) => (relogios.set(++n, f), n), clearTimeout: (id) => relogios.delete(id), addEventListener() {}, matchMedia: () => ({ matches: true }),
    localStorage: { getItem: () => null, setItem() {} }, showToast() {}, escapeHtml: String, APP: {}, projectRef: () => null, projectKey: (k) => k,
    document: { addEventListener() {}, querySelector: () => null, activeElement: null }, Model3DFiles: { render() {}, confirm: (_, sim) => sim() },
    // O banco do navegador copia o modelo inteiro para gravar: é o que prende a tela
    DB: { async saveModel3d(modelo) { contas.gravacoes++; context.gravado = structuredClone(modelo); } }
  };
  context.window = context;
  vm.createContext(context);
  for (const arquivo of ["model3d-studio.js", "historico/history.js", "historico/parametric.js", "pecas/references.js"]) vm.runInContext(readFileSync(new URL(pasta + arquivo, import.meta.url), "utf8"), context);
  const studio = context.Model3DStudio;
  Object.assign(studio, { refresh() {}, cancelOperation() {}, setTool() {}, closeSketch() {}, isFlat: (f) => f.type === "sketch" });
  studio.model = studio.newModel("Medição");
  return { context, studio, gravarJa() { const lista = [...relogios.values()]; relogios.clear(); return Promise.all(lista.map((f) => f())); }, relogios };
}

/* ---- uma montagem: cada subpeça é uma placa com 8 furos e aparece duas vezes ---- */
const placa = (i, x = 60) => { let f = caixa(`b${i}`, x, 40, 6); for (let k = 0; k < 8; k++) f = furo(f, `t${i}_${k}`, 0.1 + k * 0.1, 0.5); return [f]; };
// Uma função de um arquivo que é módulo, e por isso não abre aqui inteiro
function trecho(arquivo, nome) {
  const fonte = readFileSync(new URL(pasta + arquivo, import.meta.url), "utf8"), at = fonte.search(new RegExp(`^ +${nome}\\(`, "m"));
  assert.ok(at >= 0, `não há ${nome}() em ${arquivo}`);
  const recuo = /^ +/.exec(fonte.slice(at))[0];
  return fonte.slice(at, fonte.indexOf(`\n${recuo}},`, at) + recuo.length + 3);
}
// Os dados são montados à mão: assim o código de antes das Montagens abre o mesmo modelo, e só as ações novas ficam sem comparação
function montar(m, n) {
  const { context, studio } = m;
  for (const arquivo of ["montagem/assembly.js", "montagem/montagens.js", "montagem/montagens-tela.js"]) { const url = new URL(pasta + arquivo, import.meta.url); if (existsSync(url)) vm.runInContext(readFileSync(url, "utf8"), context); }
  vm.runInContext(`{ const round = (v) => Math.round(v * 1000) / 1000 || 0; Object.assign(Model3DStudio, { ${trecho("montagem/joints.js", "componentOf")} ${trecho("pecas/tools.js", "groupOf")} }); }`, context);
  let id = 0;
  Object.assign(studio, {
    uid: (prefixo) => `${prefixo}_${String(++id).padStart(7, "0")}`, unpinned: (f) => f, root: null, painel: null,
    openTool(_, painel) { this.painel = painel; },
    // O que o redesenho da tela faz pelas montagens
    refresh() { this.checkLinked(); if (this.painel) this.desenhado = this.painel.html.call(this); }
  });
  const principal = studio.model = Object.assign(studio.newModel("Robô"), { assembly: { created_at: "2027-01-01T00:00:00.000Z" } });
  m.partes = Array.from({ length: n }, (_, i) => Object.assign(studio.newModel(`Peça ${i}`), { partOf: principal.model_id, features: placa(i), updated_at: `0_${i}` }));
  studio.models = [principal, ...m.partes];
  studio.linkedChecked = principal.model_id;
  studio.resetHistory();
  for (const parte of m.partes) studio.change((lista) => { for (let k = 0; k < 2; k++) { const g = studio.componentOf(parte, "component"); g.source = studio.sourceMark(parte, g); g.name = `${parte.name} ${k}`; lista.push(g); } });
  studio.openParts?.();
  m.painel = studio.painel;
  studio.painel = null;
  m.vez = 0;
}
// O arquivo de cada subpeça muda (a largura da placa), como quem foi lá e voltou
const LARGURA = 60;
function mudarSubpecas(m, quantas, largura) { m.vez++; for (let i = 0; i < quantas; i++) Object.assign(m.partes[i], { features: placa(i, largura), updated_at: `${m.vez}_${i}` }); }
function atualizar(m) { m.studio.updateParts(); const lista = [...m.relogios.values()]; m.relogios.clear(); for (const f of lista) f(); }
function desatualizar(m, quantas) { desfazer(m); mudarSubpecas(m, quantas, LARGURA); }
const mudadas = (m) => m.studio.model.features.filter((f) => { let no = f; while (no.children) no = no.children[0]; return no.params.x !== LARGURA; }).length;

export async function preparar(volume, n) {
  partes ||= await carregar();
  const contas = { gravacoes: 0, triangulos: 0, linhas: 0 }, m = { ...partes, volume, n, contas, contando: false };
  if (volume === "passos" || volume === "pecas") {
    Object.assign(m, abrirEstudio(contas));
    const { studio } = m;
    if (volume === "passos") {
      studio.change((lista) => lista.push(caixa("base", 120, 90, 12)));
      for (let i = 0; i < n; i++) studio.change((lista) => lista.splice(0, 1, furo(lista[0], `f${i}`, ...lugarDo(i, n), medidaDoFuro(n))));
    } else {
      // Cada caixa entra um pouco na vizinha da mesma fila
      studio.change((lista) => { for (let i = 0; i < n; i++) lista.push(caixa(`p${i}`, 22, 12, 10, { position: [(i % 10) * 20, Math.floor(i / 10) * 20, 0] })); });
    }
    m.passos = studio.timeline().steps.length;
    limpar(m);
    m.peca = JSON.parse(JSON.stringify(studio.model.features[0]));
    m.todas = JSON.parse(JSON.stringify(studio.model.features));
  }
  if (volume === "subpecas") {
    Object.assign(m, abrirEstudio(contas));
    montar(m, n);
    m.passos = m.studio.timeline().steps.length;
    limpar(m);
  }
  if (volume === "lados") Object.assign(m, contorno(n));
  if (volume === "triangulos") {
    const { THREE } = m, colunas = Math.round(Math.sqrt(n / 2) * 1.2), esfera = new THREE.SphereGeometry(20, colunas, Math.round(n / 2 / colunas)), p = esfera.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + 0.05 * Math.sin(v.x * 0.7) * Math.cos(v.z)); p.setXYZ(i, v.x, v.y, v.z); }
    esfera.setIndex(new THREE.BufferAttribute(Uint32Array.from(esfera.index.array), 1));
    m.malha = new THREE.Mesh(esfera, new THREE.MeshBasicMaterial());
    m.malha.updateMatrixWorld();
    m.camera = new THREE.PerspectiveCamera(45, 1.6, 1, 500);
    m.camera.position.set(40, 30, 50); m.camera.lookAt(0, 0, 0); m.camera.updateMatrixWorld();
    m.raio = new THREE.Raycaster();
    m.tela = new THREE.Matrix4().multiplyMatrices(m.camera.projectionMatrix, m.camera.matrixWorldInverse).toArray();
  }
  return m;
}
export const contas = (m) => ({ ...m.contas });
export const sobras = (m) => (m.studio ? { relogios: m.relogios.size } : {});

// O desfazer como no começo, e nada esperando para gravar
function limpar(m) { m.studio.undoStack = []; m.studio.redoStack = []; m.relogios.clear(); }
function desfazer(m) { m.studio.undo(); limpar(m); }
const abaixo = (m, no) => { let k = 0; for (let f = no; f; f = f.children?.[0]) k++; return k; };
// A peça já montada no motor, como depois de aberta na tela: só a mudança é calculada
// Só na primeira vez de cada ação: o motor guarda as últimas 80 formas, e cada pedido renova a da peça
const pronta = async (m, i) => { if (!i) await pedir("mass", { feature: m.peca }); };
async function mostrar(m, feature) { const r = await pedir("mesh", { feature }); m.contas.triangulos += r.triangles.length / 3; m.saiu = r; }
const temFaces = (quantas) => (m) => { assert.equal(m.saiu.lost, 0); assert.ok(m.saiu.faceGroups.length >= quantas(m), `${m.saiu.faceGroups.length} faces`); };

// Abrir e fechar como o app: o modelo volta do banco, ganha um passo e sai
export async function ciclo(m) {
  const { studio } = m;
  await m.context.DB.saveModel3d(studio.model);
  studio.model = m.context.gravado;
  studio.resetHistory();
  studio.fold = null;
  studio.stepPool.clear();
  studio.replay(studio.timeline().marker);
  studio.change((lista) => { lista[0].position = [5, 0, 0]; });
  desfazer(m);
}

const VISTAS = [["frente", [0, -1, 0], [1, 0, 0]], ["cima", [0, 0, 1], [1, 0, 0]], ["lado", [1, 0, 0], [0, 1, 0]]].map(([key, dir, x]) => ({ key, dir, x, hidden: true }));
const QUINAS = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ({ at: [x, y, 0.5], dir: [0, 0, 1] }));
const ponteiro = (m, i) => [Math.sin(i * 0.7) * 0.25, Math.cos(i * 1.1) * 0.3];

const DEMORADA = ["medio", "grande"]; // com o motor, o tamanho pequeno só gastaria tempo

export const acoes = [
  /* uma peça com muitos passos: o histórico */
  {
    id: "refazer-historico", nome: "Abrir o modelo e refazer o histórico", grupo: "carregar", volume: "passos", tipo: "abrir",
    antes(m) { m.studio.fold = null; },
    fazer(m) { m.refeito = m.studio.replay(m.passos); },
    conferir: (m) => assert.equal(abaixo(m, m.refeito.features[0]), m.n + 1)
  },
  {
    id: "registrar-furo", nome: "Registrar mais um furo", grupo: "acoes", volume: "passos", tipo: "clique",
    fazer: (m) => m.studio.change((lista) => lista.splice(0, 1, furo(lista[0], "novo", 0.05, 0.5))),
    voltar: desfazer,
    conferir(m) { assert.equal(m.studio.timeline().steps.length, m.passos + 1); assert.equal(abaixo(m, m.studio.model.features[0]), m.n + 2); }
  },
  {
    id: "voltar-metade", nome: "Voltar o histórico até a metade", grupo: "acoes", volume: "passos", tipo: "clique",
    fazer: (m) => m.studio.goToStep(Math.ceil(m.n / 2)),
    voltar(m) { m.studio.goToStep(m.passos); limpar(m); },
    conferir: (m) => assert.equal(abaixo(m, m.studio.model.features[0]), Math.ceil(m.n / 2))
  },
  {
    id: "suprimir-passo", nome: "Suprimir o primeiro furo", grupo: "acoes", volume: "passos", tipo: "clique",
    fazer: (m) => m.studio.toggleStep(1),
    voltar(m) { m.studio.toggleStep(1); limpar(m); },
    conferir: (m) => assert.equal(abaixo(m, m.studio.model.features[0]), m.n)
  },
  {
    id: "desfazer", nome: "Desfazer", grupo: "acoes", volume: "passos", tipo: "clique",
    antes: (m) => m.studio.change((lista) => lista.splice(0, 1, furo(lista[0], "novo", 0.05, 0.5))),
    fazer: (m) => m.studio.undo(),
    voltar: limpar,
    conferir: (m) => assert.equal(abaixo(m, m.studio.model.features[0]), m.n + 1)
  },
  {
    id: "gravar-modelo", nome: "Gravar o modelo", grupo: "salvar", volume: "passos", tipo: "salvar", contar: ["gravacoes"],
    antes(m) { m.studio.save(); },
    fazer: (m) => m.gravarJa(),
    conferir: (m) => assert.equal(m.context.gravado.timeline.steps.length, m.passos)
  },
  {
    id: "tamanho-modelo", nome: "Tamanho do modelo gravado", grupo: "tamanho", volume: "passos",
    valor: (m) => ({ bytes: serialize({ ...m.studio.model, updated_at: "" }).byteLength })
  },
  /* a mesma peça: o motor de sólidos */
  {
    id: "montar-do-zero", nome: "Montar a peça desde o começo", grupo: "carregar", volume: "passos", tipo: "grande", tamanhos: DEMORADA, contar: ["triangulos"],
    fazer: (m, i) => mostrar(m, outra(m.peca, i + 1)),
    conferir: temFaces((m) => m.n + 6)
  },
  {
    id: "furar", nome: "Ver a peça com mais um furo", grupo: "acoes", volume: "passos", tipo: "abrir", tamanhos: DEMORADA, contar: ["triangulos"],
    antes: pronta,
    fazer: (m, i) => mostrar(m, furo(m.peca, "novo", 0.05, 0.1 + (i % 800) / 1000, 3)),
    conferir: temFaces((m) => m.n + 7)
  },
  {
    id: "rosca", nome: "Ver a peça com uma rosca", grupo: "acoes", volume: "passos", tipo: "grande", tamanhos: DEMORADA, contar: ["triangulos"],
    antes: pronta,
    fazer: (m, i) => mostrar(m, furo(m.peca, "novo", 0.055, 0.1 + (i % 800) / 1000, 6, { plain: false, pitch: 0, depth: 5 })),
    conferir: temFaces((m) => m.n + 8)
  },
  {
    id: "arredondar", nome: "Arredondar as quatro quinas", grupo: "acoes", volume: "passos", tipo: "abrir", tamanhos: DEMORADA, contar: ["triangulos"],
    antes: pronta,
    fazer: (m, i) => mostrar(m, sobre(m.peca, "novo", "fillet", { r: 3 + (i % 1000) / 1000, edges: QUINAS, corners: [] })),
    conferir: temFaces((m) => m.n + 10)
  },
  {
    id: "massa", nome: "Medir volume e massa", grupo: "acoes", volume: "passos", tipo: "abrir",
    antes: pronta,
    async fazer(m) { m.medidas = await pedir("mass", { feature: m.peca }); },
    conferir(m) { const r = medidaDoFuro(m.n); assert.ok(m.medidas.volume < 120 * 90 * 12 - m.n * 12 * r * r * 0.5 && m.medidas.volume > 120 * 90 * 6); }
  },
  {
    id: "desenho-tecnico", nome: "Fazer as três vistas do desenho técnico", grupo: "acoes", volume: "passos", tipo: "grande", tamanhos: DEMORADA, contar: ["linhas"],
    antes: pronta,
    async fazer(m) { m.vistas = (await pedir("drawing", { features: [m.peca], views: VISTAS })).views; for (const v of Object.values(m.vistas)) m.contas.linhas += v.visible.length + v.hidden.length; },
    conferir(m) { assert.equal(Object.keys(m.vistas).length, 3); assert.ok(m.vistas.cima.visible.length >= m.n); }
  },
  {
    id: "exportar-malha", nome: "Exportar a peça em 3MF", grupo: "acoes", volume: "passos", tipo: "grande", tamanhos: DEMORADA,
    antes: pronta,
    async fazer(m) { m.arquivo = m.arquivos.to3MF((await pedir("triangles", { features: [m.peca] })).map((p) => ({ name: "Peça", ...p }))); },
    conferir: (m) => assert.ok(m.arquivo.size > 10000)
  },
  /* muitas peças */
  {
    id: "mover-peca", nome: "Mover uma peça", grupo: "acoes", volume: "pecas", tipo: "clique",
    fazer: (m, i) => m.studio.change((lista) => { lista[3].position = [60, 0, 1 + i]; }),
    voltar: desfazer,
    conferir: (m) => assert.equal(m.studio.timeline().steps.length, m.passos + 1)
  },
  {
    id: "apagar-peca", nome: "Apagar uma peça", grupo: "acoes", volume: "pecas", tipo: "clique",
    fazer: (m) => m.studio.change((lista) => lista.splice(2, 1)),
    voltar: desfazer,
    conferir: (m) => assert.equal(m.studio.model.features.length, m.n - 1)
  },
  {
    id: "conferir-colisoes", nome: "Procurar peças que se invadem", grupo: "acoes", volume: "pecas", tipo: "grande", tamanhos: DEMORADA,
    async fazer(m) { m.achadas = await pedir("interference", { features: m.todas }); },
    conferir(m) { assert.equal(m.achadas.list.length, m.n - Math.ceil(m.n / 10)); assert.equal(m.achadas.failed.length, 0); }
  },
  {
    id: "unir-pecas", nome: "Unir todas as peças", grupo: "acoes", volume: "pecas", tipo: "grande", tamanhos: DEMORADA, contar: ["triangulos"],
    fazer: (m, i) => mostrar(m, outra({ id: "g", type: "group", params: { op: "union", k: 1 }, ...LUGAR, children: m.todas }, i + 1)),
    conferir: temFaces((m) => Math.ceil(m.n / 10) * 6)
  },
  /* o esboço */
  {
    id: "ajustar-esboco", nome: "Ajustar o esboço às cotas e restrições", grupo: "acoes", volume: "lados", tipo: "clique",
    fazer(m) { m.ajustado = m.esboco.solve(m.gcs, m.loops, m.regras); },
    conferir(m) {
      assert.ok(m.ajustado, "as restrições valem juntas");
      const { start, segments } = m.ajustado[0], lado = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      assert.ok(Math.abs(lado(start, segments[0].to) - m.regras[0].value) < 1e-3);
      assert.ok(Math.abs(lado(segments[m.n - 3].to, segments[m.n - 2].to) - m.regras[0].value) < 1e-3);
    }
  },
  {
    id: "conferir-esboco", nome: "Ver o que ainda está solto no esboço", grupo: "acoes", volume: "lados", tipo: "clique",
    fazer(m) { m.solto = m.esboco.analyze(m.loops, m.regras); },
    conferir: (m) => assert.ok(m.solto || m.n > 150)
  },
  {
    id: "extrudar", nome: "Extrudar o esboço", grupo: "acoes", volume: "lados", tipo: "abrir", contar: ["triangulos"],
    fazer: (m, i) => mostrar(m, { id: "e", type: "extrude", params: { loops: m.loops, h: 10 + i / 1000, dir: 1, mode: "one" }, ...LUGAR }),
    conferir: temFaces((m) => m.n + 2)
  },
  /* a peça sob o mouse */
  {
    id: "preparar-busca", nome: "Preparar a busca sob o mouse", grupo: "abrir", volume: "triangulos", tipo: "clique",
    antes(m) { const g = m.malha.geometry; m.nova = new m.THREE.BufferGeometry().setAttribute("position", g.attributes.position).setIndex(g.index); },
    fazer(m) { m.indice = m.sob.indexOf(m.nova); },
    conferir: (m) => assert.ok(m.indice.triangles > m.n * 0.8)
  },
  {
    id: "achar-face", nome: "Achar a face sob o mouse", grupo: "acoes", volume: "triangulos", tipo: "gesto",
    antes(m, i) { m.raio.setFromCamera(new m.THREE.Vector2(...ponteiro(m, i)), m.camera); m.achou = []; },
    fazer: (m) => m.sob.quickRaycast.call(m.malha, m.raio, m.achou),
    conferir: (m) => assert.ok(m.achou.length)
  },
  {
    id: "achar-vertice", nome: "Achar o vértice mais perto do mouse", grupo: "acoes", volume: "triangulos", tipo: "gesto",
    antes(m, i) { m.onde = ponteiro(m, i).map((v, k) => (k ? ((1 - v) / 2) * 800 : ((v + 1) / 2) * 1280)); },
    fazer(m) { m.vertice = m.sob.nearestVertex(m.malha.geometry, m.tela, { left: 0, top: 0, width: 1280, height: 800 }, ...m.onde, 40); },
    conferir: (m) => assert.ok(m.vertice >= 0)
  },
  /* as montagens: modelo principal e subpeças */
  // Antes das outras: desfazer separa trechos que o arquivo compartilhava, e o tamanho muda
  {
    id: "tamanho-montagem", nome: "Tamanho da montagem gravada", grupo: "tamanho", volume: "subpecas",
    valor: (m) => ({ bytes: serialize({ ...m.studio.model, updated_at: "" }).byteLength })
  },
  {
    id: "abrir-montagens", nome: "Abrir a janela de montagens", grupo: "abrir", volume: "subpecas", tipo: "clique",
    antes(m) { m.studio.stamps = new WeakMap(); }, // como na primeira vez
    fazer(m) { m.cartoes = m.studio.assemblyCards(); },
    conferir: (m) => assert.ok(m.cartoes.includes(`${m.n} de ${m.n} `))
  },
  {
    id: "mover-na-montagem", nome: "Mover uma peça com o painel Subpeças aberto", grupo: "acoes", volume: "subpecas", tipo: "clique",
    antes(m) { assert.ok(m.painel, "não há painel Subpeças"); m.studio.painel = m.painel; },
    fazer: (m, i) => m.studio.change((lista) => { lista[1].position = [0, 0, i + 1]; }),
    voltar(m) { m.studio.painel = null; desfazer(m); },
    conferir(m) { assert.equal(m.studio.timeline().steps.length, m.passos + 1); assert.equal(m.studio.desenhado.split("na montagem ×2").length - 1, m.n); }
  },
  // A montagem se atualiza sozinha depois de abrir: o limite é o de abrir
  ...[["atualizar-subpeca", "Atualizar uma subpeça que mudou", () => 1], ["atualizar-subpecas", "Atualizar todas as subpeças de uma vez", (m) => m.n]].map(([id, nome, quantas]) => ({
    id, nome, grupo: "carregar", volume: "subpecas", tipo: "abrir",
    antes: (m, i) => mudarSubpecas(m, quantas(m), LARGURA + 1 + (i % 1000) / 100),
    fazer: atualizar,
    voltar: (m) => desatualizar(m, quantas(m)),
    conferir(m) { assert.equal(mudadas(m), quantas(m) * 2); assert.equal(m.studio.timeline().steps.length, m.passos + 1); }
  }))
];
