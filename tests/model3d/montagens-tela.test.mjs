// Montagens da Modelagem 3D na tela: a janela de cartões, o rascunho, a janela Subpeças, atualizar, tirar, excluir, copiar e importar.
//   node tests/model3d/montagens-tela.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { abrir, caixa, plain } from "./mesa-montagens.mjs";

const limpo = (texto) => texto.replace(/\s+/g, " ").trim();
const mau = '<img src="x" onerror="alert(1)">';

// A janela Subpeças: escolher uma peça na grade e usar o menu do botão direito (ou o rodapé em "Adicionar existente")
const peca = (a, nome) => `.m3d-parts-win [data-key="part:${a.modelo(nome).model_id}"]`;
const rodape = (acao) => `.m3d-parts-win .md-studio-ex-foot [data-p="${acao}"]`;
const abrirMenu = (a, seletor) => a.mandar(seletor, "contextmenu", { clientX: 80, clientY: 80 });
const itemMenu = (a, rotulo) => a.$$(".m3d-parts-win .menu-redondo button").find((b) => limpo(b.textContent) === rotulo || limpo(b.textContent).startsWith(`${rotulo} `));
const usar = async (a, nome, rotulo) => { abrirMenu(a, peca(a, nome)); await a.clicar(itemMenu(a, rotulo)); };
const nomear = (a, nome) => { const campo = ".m3d-parts-win .md-studio-ex-rename-inp"; if (nome !== undefined) a.$(campo).value = nome; a.mandar(campo, "keydown", { key: "Enter" }); };

/* ---------- criar ---------- */

// Abre a janela e vai até o rascunho
async function rascunho(titulo = "Robô", quantas) {
  const a = abrir();
  a.studio.openAssemblies();
  await a.clicar('[data-asm="new"]');
  a.digitar('[data-k="title"]', titulo);
  if (quantas !== undefined) a.digitar('[data-k="count"]', quantas);
  await a.clicar('[data-asm="next"]');
  const win = a.studio.asmWin, achar = (nome) => a.studio.draftItems().find((i) => i.name === nome).key;
  return { ...a, win, achar, nomes: () => plain(win.draft.files.map((f) => f.name)) };
}

test("do botão ao principal aberto: o rascunho vira pasta, subpastas e arquivos gravados", async () => {
  const a = await rascunho("Robô", "3"), { studio } = a;
  studio.draftAdd(true);
  a.digitar(".md-studio-ex-rename-inp", "Mão");
  a.mandar(".md-studio-ex-rename-inp", "keydown", { key: "Enter" });
  studio.draftMove([a.achar("Subpeça 2")], a.win.draft.folders[0].id);
  studio.draftRemove([a.achar("Subpeça 3")]);
  assert.equal(studio.models.length, 1, "nada é criado antes de concluir");
  await a.clicar('[data-asm="done"]');
  await a.passar();
  const main = a.modelo("Robô"), pasta = (m) => a.arquivos.folders.find((f) => f.id === m.folder_id).name;
  assert.equal(studio.model, main);
  assert.deepEqual([!!studio.partsWin, studio.asmWin], [true, null]);
  assert.deepEqual(plain(studio.partsOf(main.model_id).map((m) => [m.name, pasta(m)])), [["Subpeça 1", "Robô"], ["Subpeça 2", "Mão"]]);
  for (const m of [main, ...studio.partsOf(main.model_id)]) assert.equal(a.banco.get(m.model_id)?.partOf, m.partOf, `${m.name} foi gravado`);
  const guardadas = JSON.parse(a.ctx.localStorage.getItem("paperdash-model3d-folders"));
  assert.deepEqual(guardadas.map((f) => f.name), ["Robô", "Mão"]);
});

test("a quantidade fica entre 1 e 50, e sem título não continua", async () => {
  for (const [pedido, sai] of [["0", 1], ["999", 50], ["", 1], ["3.6", 4]]) assert.equal((await rascunho("R", pedido)).nomes().length, sai, pedido);
  const a = abrir();
  a.studio.openAssemblies();
  await a.clicar('[data-asm="new"]');
  a.digitar('[data-k="title"]', "   ");
  assert.equal(a.$('[data-asm="next"]').disabled, true);
});

test("cancelar e fechar perguntam; voltar atrás mantém o rascunho, e descartar não cria nada", async () => {
  for (const sair of ['[data-asm="cancel"]', '[data-asm="close"]']) {
    const a = await rascunho();
    await a.clicar(sair);
    assert.equal(a.$(".m3d-asm-ask h3").textContent, "Descartar esta montagem?");
    await a.clicar(a.$$(".m3d-asm-ask button").at(-1));
    assert.equal(a.studio.asmWin.view, "draft");
    await a.clicar(sair);
    await a.clicar(".m3d-asm-ask .danger");
    assert.deepEqual([a.studio.asmWin?.view ?? "fechada", a.studio.models.length, a.arquivos.folders.length], [sair.includes("cancel") ? "list" : "fechada", 1, 0]);
  }
});

test("nome vazio ou repetido na mesma pasta impede concluir; em pastas diferentes pode", async () => {
  const a = await rascunho("Robô", "2"), { studio } = a, renomear = (nome, novo) => { a.win.renaming = a.achar(nome); studio.finishDraftName(novo); };
  renomear("Subpeça 2", " subpeça 1 ");
  assert.match(a.$(".m3d-asm-error").textContent, /Já existe/);
  assert.equal(a.$('[data-asm="done"]').disabled, true);
  studio.finishAssembly();
  await a.passar();
  assert.equal(studio.models.length, 1);
  studio.draftAdd(true);
  studio.finishDraftName("Mão");
  studio.draftMove([a.achar("subpeça 1")], a.win.draft.folders[0].id);
  assert.equal(studio.draftProblem(), null);
  renomear("Subpeça 1", " ");
  assert.match(studio.draftProblem().text, /sem nome/);
});

test("nomes novos não se repetem, e voltar um passo não recria o que foi tirado", async () => {
  const a = await rascunho("Robô", "4"), { studio } = a;
  studio.draftRemove([a.achar("Subpeça 2")]);
  await a.clicar('[data-asm="up"]');
  await a.clicar('[data-asm="next"]');
  assert.deepEqual(a.nomes(), ["Subpeça 1", "Subpeça 3", "Subpeça 4"]);
  for (let i = 0; i < 2; i++) { studio.draftAdd(false); studio.finishDraftName(null); studio.draftAdd(true); studio.finishDraftName(null); }
  assert.deepEqual([new Set(a.nomes()).size, studio.draftProblem()], [5, null]);
});

test("uma pasta não entra nela mesma nem no que há dentro, e tirá-la tira tudo o que ela tem", async () => {
  const a = await rascunho("Robô", "2"), { studio } = a, { draft } = a.win;
  studio.draftAdd(true);
  studio.finishDraftName("Fora");
  const [fora] = draft.folders;
  a.win.folder = fora.id;
  studio.draftAdd(true);
  studio.finishDraftName("Dentro");
  a.win.folder = null;
  const dentro = draft.folders[1];
  studio.renderAssemblies();
  let barrou = false;
  a.mandar('.m3d-asm-win [data-key="main"]', "dragstart", { dataTransfer: { setData() {} }, preventDefault() { barrou = true; } });
  assert.ok(barrou, "o principal não se arrasta");
  for (const alvo of [fora.id, dentro.id]) studio.draftMove([`folder:${fora.id}`], alvo);
  assert.equal(fora.parentId, null);
  studio.draftMove([a.achar("Subpeça 2")], dentro.id);
  studio.draftRemove([`folder:${fora.id}`]);
  assert.deepEqual([draft.folders.length, a.nomes()], [0, ["Subpeça 1"]]);
});

test("Ctrl+Enter no meio de um nome conclui com o nome digitado; Esc no nome só o cancela", async () => {
  const a = await rascunho("Robô", "1"), { studio } = a, editar = () => { a.win.renaming = a.achar("Subpeça 1"); studio.renderAssemblies(); a.digitar(".md-studio-ex-rename-inp", "Garra"); };
  editar();
  a.mandar(".md-studio-ex-rename-inp", "keydown", { key: "Escape" });
  assert.deepEqual([a.nomes(), a.$(".m3d-asm-ask")], [["Subpeça 1"], null]);
  editar();
  a.mandar(".md-studio-ex-rename-inp", "keydown", { key: "Enter", ctrlKey: true });
  await a.passar();
  assert.ok(a.modelo("Garra"));
});

// Abre o nome da Subpeça 1 no rascunho e digita outro, sem confirmar
async function digitando() {
  const a = await rascunho("Robô", "1");
  a.win.renaming = a.achar("Subpeça 1");
  a.studio.renderAssemblies();
  a.digitar(".md-studio-ex-rename-inp", "Garra");
  // No navegador, apertar o botão tira o foco do campo, a não ser que o aperto seja segurado
  const apertar = async (alvo) => { let segurou = false; a.mandar(alvo, "mousedown", { preventDefault() { segurou = true; } }); await a.clicar(alvo); return segurou; };
  return { ...a, apertar };
}

test("clicar num botão com um nome aberto guarda o nome e faz o que o botão faz, de uma vez", async () => {
  const a = await digitando();
  assert.equal(await a.apertar('[data-asm="newfile"]'), true);
  assert.deepEqual([a.nomes(), a.win.renaming], [["Garra", "Subpeça 1"], `file:${a.win.draft.files[1].id}`]);
  const b = await digitando();
  await b.apertar('[data-asm="done"]');
  await b.passar();
  assert.ok(b.modelo("Garra"));
});

test("clicar no caminho das pastas com um nome aberto também guarda o nome", async () => {
  const a = await digitando();
  await a.apertar("[data-crumb]");
  assert.deepEqual([a.nomes(), a.win.renaming], [["Garra"], null]);
});

test("escolher algo no menu do rascunho com um nome aberto também guarda o nome", async () => {
  const a = await rascunho("Robô", "2"), { studio } = a, outra = a.achar("Subpeça 2");
  a.win.renaming = a.achar("Subpeça 1");
  studio.renderAssemblies();
  a.digitar(".md-studio-ex-rename-inp", "Garra");
  studio.draftMenu(0, 0, outra);
  await a.clicar(a.$$(".menu-redondo button").find((b) => b.textContent === "Renomear"));
  assert.deepEqual([a.nomes(), a.win.renaming], [["Garra", "Subpeça 2"], outra]);
});

test("os cartões dizem quantas estão modeladas e quantas mudaram, e abrem o principal", async () => {
  const a = abrir(), { studio } = a, main = await a.montar({ A: 10, B: 20, C: 0 });
  await studio.bringParts([a.modelo("A").model_id]);
  await a.ir(a.modelo("A"));
  studio.change((list) => { list[0].params.x = 99; });
  studio.openAssemblies();
  const cartao = a.$(`.m3d-asm-card[data-id="${main.model_id}"]`);
  assert.match(limpo(cartao.textContent), /Robô.*2 de 3 subpeças modeladas.*1 mudou/);
  await a.clicar(cartao);
  await a.passar();
  assert.deepEqual([studio.model, !!studio.partsWin, a.larguras()], [main, true, [99]]);
});

/* ---------- a janela Subpeças ---------- */

test("trazer: vinculada, ao lado do que já existe, com as malhas, e a vazia não vem", async () => {
  const a = abrir(), { studio } = a, main = await a.montar({ A: 10, B: 20, Vazia: 0 });
  a.modelo("B").meshes = { m1: new ArrayBuffer(2) };
  studio.openParts();
  await a.clicar(peca(a, "Vazia"));
  assert.equal(a.$$(".m3d-parts-win .md-studio-ex-foot button").length, 0, "rodapé não mostra botões ao selecionar subpeça");
  abrirMenu(a, peca(a, "Vazia"));
  assert.equal(itemMenu(a, "Trazer").disabled, true);
  await usar(a, "A", "Trazer");
  await usar(a, "B", "Trazer");
  const [x, y] = main.features;
  assert.deepEqual([x.source.model, y.source.model], [a.modelo("A").model_id, a.modelo("B").model_id]);
  assert.ok(y.position[0] - 5 >= x.position[0] + 5, "uma ao lado da outra");
  assert.ok(main.meshes.m1);
  assert.match(a.$(peca(a, "A")).textContent, /na montagem/);
  await a.passar();
  assert.equal(a.banco.get(main.model_id).features.length, 2);
});

test("as selecionadas vêm todas num passo só, e dois cliques rápidos trazem uma", async () => {
  const a = abrir(), { studio } = a, main = await a.montar({ A: 10, B: 20 });
  studio.openParts();
  await a.clicar(peca(a, "A"));
  await a.clicar(peca(a, "B"), { ctrlKey: true });
  assert.match(a.$(".m3d-parts-win .md-studio-ex-foot").textContent, /2 selecionadas/);
  assert.equal(a.$$(".m3d-parts-win .md-studio-ex-foot button").length, 0, "rodapé não mostra botões na seleção múltipla");
  abrirMenu(a, peca(a, "B"));
  await a.clicar(itemMenu(a, "Trazer"));
  assert.deepEqual([main.features.length, studio.undoStack.length], [2, 1]);
  abrirMenu(a, peca(a, "B"));
  await a.clicar(itemMenu(a, "Limpar"));
  abrirMenu(a, peca(a, "A"));
  const trazer = () => itemMenu(a, "Trazer");
  const botao = trazer();
  a.mandar(botao, "click");
  a.mandar(botao, "click", { detail: 2 });
  await a.respirar();
  abrirMenu(a, peca(a, "A"));
  a.mandar(trazer(), "click", { detail: 2 });
  await a.respirar();
  assert.equal(main.features.length, 3);
  assert.equal(new Set(main.features.map((f) => f.position[0])).size, 3, "nenhuma por cima da outra");
});

test("se o cálculo falha, o botão Trazer continua funcionando", async () => {
  const a = abrir(), { studio } = a, main = await a.montar();
  const { call } = studio;
  studio.call = async () => { throw new Error("motor parado"); };
  await studio.bringParts([a.modelo("Base").model_id]);
  studio.call = call;
  await studio.bringParts([a.modelo("Base").model_id]);
  assert.equal(main.features.length, 2);
});

test("nova subpeça e subpasta pela janela, com nome, na pasta da montagem e gravadas", async () => {
  const a = abrir(), { studio } = a, main = await a.montar();
  studio.openParts();
  await a.clicar('.m3d-parts-win [data-p="newpart"]');
  nomear(a, "Mão");
  await a.clicar('.m3d-parts-win [data-p="newsub"]');
  nomear(a, "Dedos");
  await a.passar();
  const nova = a.modelo("Mão");
  assert.deepEqual([nova.partOf, nova.folder_id, a.banco.get(nova.model_id).partOf], [main.model_id, main.folder_id, main.model_id]);
  assert.equal(a.arquivos.folders.find((f) => f.name === "Dedos").parentId, main.folder_id);
});

test("na janela, Enter sem mudar o nome fecha o campo e mantém o nome", async () => {
  const a = abrir(), { studio } = a;
  await a.montar();
  studio.openParts();
  await a.clicar('.m3d-parts-win [data-p="newpart"]');
  nomear(a);
  assert.deepEqual([a.$(".md-studio-ex-rename-inp"), !!a.modelo("Subpeça"), studio.model.features.length], [null, true, 0]);
});

test("adicionar existente: o solto entra; o de outra montagem é duplicado e fica onde está", async () => {
  const a = abrir(), { studio } = a, main = await a.montar(), base = a.modelo("Base");
  studio.models.push(Object.assign(studio.newModel("Solto"), { features: [caixa()] }));
  const carro = studio.createAssembly({ title: "Carro" });
  studio.showAssembly(carro);
  for (const nome of ["Solto", "Base"]) {
    await a.clicar('[data-p="existing"]');
    await a.clicar(`[data-key="other:${a.modelo(nome).model_id}"]`);
    await a.clicar(rodape("adopt"));
  }
  await a.passar();
  assert.deepEqual(plain(studio.partsOf(carro).map((m) => m.name)), ["Solto", "Base (cópia)"]);
  assert.equal(base.partOf, main.model_id);
  assert.equal(a.banco.get(a.modelo("Solto").model_id).partOf, carro);
  await a.clicar('[data-p="existing"]');
  assert.equal(a.$(`[data-key="other:${main.model_id}"]`), null, "um principal não vira subpeça");
});

test("tirar: Só desligar guarda o arquivo, Apagar o apaga, Cancelar não muda; as cópias ficam, mesmo dentro de outra peça", async () => {
  for (const [botao, arquivo, ligada] of [[".on", true, false], [".danger", false, false], [null, true, true]]) {
    const a = abrir(), { studio } = a, main = await a.montar(), base = a.modelo("Base");
    await studio.bringParts([base.model_id]);
    main.features = [{ ...caixa(), id: "u", type: "group", children: main.features }];
    studio.openParts();
    await usar(a, "Base", "Tirar");
    assert.match(a.$(".m3d-asm-ask").textContent, /aparece 1 vez/);
    await a.clicar(botao ? `.m3d-asm-ask ${botao}` : a.$$(".m3d-asm-ask button").at(-1));
    await a.passar();
    assert.deepEqual([!!a.modelo("Base"), a.banco.has(base.model_id), !!studio.parentOf(base), main.features[0].children.length, !!main.features[0].children[0].source], [arquivo, arquivo, ligada, 1, ligada], String(botao));
    if (botao === ".on") assert.equal(a.banco.get(base.model_id).partOf, undefined, "o desligar é gravado");
  }
});

test("na subpeça, o botão leva ao principal; fora dela, some", async () => {
  const a = abrir(), { studio } = a, main = await a.montar(), pilula = () => a.$(".m3d-parent");
  assert.equal(pilula(), null);
  await a.ir(a.modelo("Base"));
  assert.equal(limpo(pilula().textContent), "Robô");
  await a.clicar(pilula());
  assert.deepEqual([studio.model, pilula()], [main, null]);
});

test("nomes com código são só texto, na janela, no painel, nas perguntas e no gerenciador", async () => {
  const a = abrir(), { studio } = a, conferir = (onde) => assert.equal(a.$$("img[onerror]").length, 0, onde);
  const id = studio.createAssembly({ title: mau, folders: [{ id: "f", name: mau, parentId: null }], files: [{ name: mau, folderId: "f" }] }), [parte] = studio.partsOf(id);
  studio.openAssemblies();
  conferir("cartões");
  studio.showAssembly(id);
  conferir("janela");
  await a.clicar('[data-p="existing"]');
  conferir("existente");
  studio.askDetach(parte.model_id);
  conferir("tirar");
  await a.ir(parte);
  conferir("botão do principal");
  assert.ok(a.$(".m3d-parent"));
});

/* ---------- a janela Subpeças: pastas, menu, teclado e aviso ---------- */

const JANELA = ".m3d-parts-win", CAMPO = `${JANELA} .md-studio-ex-rename-inp`;
// Robô com Base na raiz, e Mão / Dedos com Dedo dentro de Dedos
async function comPastas() {
  const a = abrir(), { studio } = a;
  const id = studio.createAssembly({ title: "Robô", folders: [{ id: "m", name: "Mão", parentId: null }, { id: "d", name: "Dedos", parentId: "m" }], files: [{ name: "Base", folderId: null }, { name: "Dedo", folderId: "d" }] });
  for (const nome of ["Base", "Dedo"]) a.modelo(nome).features = [caixa()];
  studio.showAssembly(id);
  await a.passar();
  const pasta = (nome) => a.arquivos.folders.find((f) => f.name === nome), chave = (nome) => (pasta(nome) && nome !== "Robô" ? `folder:${pasta(nome).id}` : `part:${a.modelo(nome).model_id}`);
  const tile = (nome) => `${JANELA} [data-key="${nome === "Robô" ? "main" : chave(nome)}"]`;
  const ve = () => a.$$(`${JANELA} .md-studio-ex-label`).map((e) => e.textContent), caminho = () => a.$$(`${JANELA} [data-crumb]`).map((e) => e.textContent);
  const entrar = async (nome) => { a.mandar(tile(nome), "dblclick"); await a.passar(); };
  const menu = () => a.$$(`${JANELA} .menu-redondo button`), direito = (nome) => a.mandar(nome ? tile(nome) : `${JANELA} .md-studio-ex-grid`, "contextmenu", { clientX: 5, clientY: 5 });
  const escolher = async (texto) => { const b = menu().find((x) => x.textContent === texto); assert.ok(b, `não há "${texto}" no menu`); await a.clicar(b); };
  const tecla = async (nome, key, extra) => { a.mandar(nome ? tile(nome) : `${JANELA} .md-studio-ex-grid`, "keydown", { key, ...extra }); await a.passar(); };
  // Como no navegador: apertar o botão tira o foco do campo, e o clique só chega se o botão ainda está na tela
  const apertar = async (alvo) => {
    const botao = a.$(alvo), campo = a.$(CAMPO);
    let segurou = false;
    a.mandar(botao, "mousedown", { preventDefault() { segurou = true; } });
    if (campo && !segurou) a.mandar(campo, "blur");
    if (botao.isConnected) await a.clicar(botao);
  };
  return { ...a, main: a.modelo("Robô"), pasta, chave, tile, ve, caminho, entrar, menu, direito, escolher, tecla, apertar };
}

test("entrar nas pastas por duplo clique e voltar pela seta e pelo caminho", async () => {
  const a = await comPastas();
  assert.deepEqual([a.ve(), a.caminho()], [["Robô", "Mão", "Base"], ["Robô"]]);
  assert.equal(a.$(`${JANELA} [data-p="up"]`).disabled, true);
  await a.entrar("Mão");
  await a.entrar("Dedos");
  assert.deepEqual([a.ve(), a.caminho()], [["Dedo"], ["Robô", "Mão", "Dedos"]]);
  await a.clicar(`${JANELA} [data-p="up"]`);
  assert.deepEqual(a.ve(), ["Dedos"]);
  await a.clicar(a.$$(`${JANELA} [data-crumb]`)[0]);
  assert.deepEqual(a.ve(), ["Robô", "Mão", "Base"]);
});

test("o que se cria ou adiciona dentro de uma pasta nasce nela", async () => {
  const a = await comPastas(), { studio } = a;
  studio.models.push(Object.assign(studio.newModel("Solto"), { features: [caixa()] }));
  await a.entrar("Mão");
  for (const [acao, nome] of [["newpart", "Palma"], ["newsub", "Unhas"]]) { await a.clicar(`${JANELA} [data-p="${acao}"]`); nomear(a, nome); }
  await a.clicar(`${JANELA} [data-p="existing"]`);
  await a.clicar(`[data-key="other:${a.modelo("Solto").model_id}"]`);
  await a.clicar(rodape("adopt"));
  const mao = a.pasta("Mão").id;
  assert.deepEqual([a.modelo("Palma").folder_id, a.pasta("Unhas").parentId, a.modelo("Solto").folder_id], [mao, mao, mao]);
});

test("arrastar para uma pasta ou para o caminho move e grava; uma pasta não entra nela mesma nem no que tem dentro", async () => {
  const a = await comPastas(), guardadas = () => JSON.parse(a.ctx.localStorage.getItem("paperdash-model3d-folders"));
  const arrastar = async (nome, alvo) => { a.mandar(a.tile(nome), "dragstart", { dataTransfer: { setData() {} } }); a.mandar(alvo, "dragover"); a.mandar(alvo, "drop"); await a.passar(); };
  await arrastar("Base", a.tile("Mão"));
  assert.equal(a.banco.get(a.modelo("Base").model_id).folder_id, a.pasta("Mão").id);
  await arrastar("Mão", a.tile("Mão"));
  assert.equal(a.pasta("Mão").parentId, a.main.folder_id);
  a.studio.moveInAssembly([a.chave("Mão")], a.pasta("Dedos").id);
  assert.equal(a.pasta("Mão").parentId, a.main.folder_id, "não entra na de dentro");
  await a.entrar("Mão");
  await arrastar("Dedos", a.$$(`${JANELA} [data-crumb]`)[0]);
  assert.equal(guardadas().find((f) => f.name === "Dedos").parentId, a.main.folder_id);
  let barrou = false;
  await a.clicar(a.$$(`${JANELA} [data-crumb]`)[0]);
  a.mandar(a.tile("Robô"), "dragstart", { preventDefault() { barrou = true; } });
  assert.ok(barrou, "o principal não se arrasta");
});

test("o menu do botão direito: cria no vazio, age na peça e move as escolhidas", async () => {
  const a = await comPastas(), { studio } = a;
  a.direito();
  assert.deepEqual(a.menu().map((b) => b.textContent), ["Nova subpeça", "Nova pasta", "Adicionar existente"]);
  a.direito("Base");
  await a.escolher("Renomear");
  nomear(a, "Pé");
  a.direito("Pé");
  await a.escolher("Trazer");
  assert.equal(a.main.features[0].name, "Pé");
  a.direito("Pé");
  await a.escolher("Mover para…");
  await a.escolher("Mão");
  assert.equal(a.modelo("Pé").folder_id, a.pasta("Mão").id);
  a.direito("Mão");
  await a.escolher("Abrir");
  a.direito("Pé");
  await a.escolher("Tirar");
  assert.match(a.$(".m3d-asm-ask").textContent, /Tirar “Pé”/);
  await a.clicar(a.$$(".m3d-asm-ask button").at(-1));
  assert.ok(studio.parentOf(a.modelo("Pé")));
});

test("Mover para… só oferece as pastas onde dá para pôr", async () => {
  const a = await comPastas();
  a.direito("Mão");
  await a.escolher("Mover para…");
  assert.deepEqual(a.menu().map((b) => b.textContent), ["Robô"]);
});

test("só com o teclado: andar, escolher, trazer, renomear, entrar, voltar, tirar e fechar", async () => {
  const a = await comPastas(), { studio } = a, escolhidas = () => plain([...studio.partsWin.picked]);
  await a.tecla("Robô", "ArrowRight");
  assert.deepEqual(escolhidas(), [a.chave("Mão")]);
  await a.tecla("Mão", " ");
  await a.tecla("Base", " ");
  assert.deepEqual(escolhidas(), [a.chave("Base")]);
  await a.tecla("Base", "Enter", { ctrlKey: true });
  assert.equal(a.main.features.length, 1);
  await a.tecla("Base", "F2");
  nomear(a, "Pé");
  await a.tecla("Mão", "Enter");
  assert.deepEqual(a.ve(), ["Dedos"]);
  await a.tecla("Dedos", "Backspace");
  await a.tecla("Pé", "ArrowLeft");
  await a.tecla("Mão", "ArrowRight");
  await a.tecla("Pé", "Delete");
  assert.match(a.$(".m3d-asm-ask").textContent, /Tirar “Pé”/);
  await a.clicar(a.$$(".m3d-asm-ask button").at(-1));
  await a.tecla("Pé", "Escape");
  assert.deepEqual([escolhidas(), !!studio.partsWin], [[], true]);
  await a.tecla("Pé", "Escape");
  assert.equal(studio.partsWin, null);
});

test("Esc no nome mantém o antigo, e um redesenho no meio não perde o que foi digitado", async () => {
  const a = await comPastas(), { studio } = a;
  await a.tecla("Base", "F2");
  a.digitar(CAMPO, "Pé");
  studio.refresh();
  assert.equal(a.$(CAMPO).value, "Pé");
  a.mandar(CAMPO, "keydown", { key: "Escape" });
  assert.deepEqual([a.$(CAMPO), !!a.modelo("Base"), !!studio.partsWin], [null, true, true]);
});

test("clicar num botão com um nome aberto guarda o nome e faz o que o botão faz, também nesta janela", async () => {
  const a = await comPastas();
  await a.tecla("Base", "F2");
  a.digitar(CAMPO, "Pé");
  await a.apertar(`${JANELA} [data-p="newpart"]`);
  assert.ok(a.modelo("Pé"), "o nome é guardado");
  assert.equal(a.studio.partsOf(a.main.model_id).length, 3, "e a subpeça nova é criada");
});

test("com um nome aberto, o caminho, o menu e o ✕ guardam o nome e agem no primeiro clique", async () => {
  for (const [onde, agir, quer] of [
    ["caminho", (a) => a.apertar(`${JANELA} [data-crumb]`), (a) => a.ve().includes("Mão")],
    ["menu", async (a) => { a.direito("Dedos"); await a.apertar(`${JANELA} .menu-redondo button`); }, (a) => a.ve().join() === "Dedo"],
    ["fechar", (a) => a.apertar(`${JANELA} [data-p="close"]`), (a) => a.studio.partsWin === null]
  ]) {
    const a = await comPastas();
    await a.entrar("Mão");
    a.studio.partsAct("newpart");
    a.digitar(CAMPO, "Palma");
    await agir(a);
    assert.ok(a.modelo("Palma"), `${onde}: o nome é guardado`);
    assert.ok(quer(a), `${onde}: a ação acontece`);
  }
});

test("busca de existentes: filtra e guarda o foco, e Voltar volta", async () => {
  const a = await comPastas(), { studio } = a;
  for (const nome of ["Parafuso", "Porca"]) studio.models.push(studio.newModel(nome));
  await a.clicar(`${JANELA} [data-p="existing"]`);
  assert.deepEqual(a.ve(), ["Modelo 1", "Parafuso", "Porca"]);
  a.$(`${JANELA} [data-k="search"]`).focus();
  a.digitar(`${JANELA} [data-k="search"]`, "PARA");
  assert.deepEqual([a.ve(), a.foco().dataset.k, a.foco().value], [["Parafuso"], "search", "PARA"]);
  a.$(rodape("back")).focus(); // o clique leva o foco para o botão
  await a.clicar(rodape("back"));
  assert.deepEqual(a.ve(), ["Robô", "Mão", "Base"]);
});

test("Esc na busca volta às subpeças sem erro", async () => {
  const a = await comPastas(), busca = `${JANELA} [data-k="search"]`;
  await a.clicar(`${JANELA} [data-p="existing"]`);
  a.$(busca).focus();
  a.mandar(busca, "keydown", { key: "Escape" });
  assert.deepEqual(a.ve(), ["Robô", "Mão", "Base"]);
});

test("a faixa avisa o que mudou, e Atualizar agora atualiza e a tira", async () => {
  const a = await comPastas(), { studio } = a, faixa = () => a.$(`${JANELA} .m3d-asm-stale`);
  await studio.bringParts([a.modelo("Base").model_id]);
  await a.mudar("Base", 44);
  assert.equal(studio.partsWin, null, "a janela fecha ao sair da montagem");
  studio.openParts();
  assert.equal(faixa(), null, "já atualizou sozinha");
  studio.undo();
  await a.passar();
  assert.match(faixa().textContent, /1 subpeça mudou/);
  await a.clicar(`${JANELA} [data-p="update"]`);
  await a.passar();
  assert.deepEqual([a.larguras(), faixa()], [[44], null]);
  studio.createAssembly({ title: "Carro" });
  await a.ir(a.modelo("Carro"));
  assert.equal(studio.partsWin, null, "a janela é da montagem em que foi aberta");
});

/* ---------- atualizar sozinha ---------- */

test("mudou a subpeça: as cópias mudam juntas, no lugar, com os mesmos ids, num passo que se desfaz e é gravado", async () => {
  const a = abrir(), { studio } = a, main = await a.montar(), id = a.modelo("Base").model_id;
  await studio.bringParts([id]);
  await studio.bringParts([id]);
  main.features[0].position = [70, 5, 0];
  const antes = plain(main.features.map((f) => [f.id, f.children[0].id, f.position]));
  await a.mudar("Base", 44);
  assert.deepEqual(a.larguras(), [44, 44]);
  assert.deepEqual(plain(main.features.map((f) => [f.id, f.children[0].id, f.position])), antes);
  assert.deepEqual([a.falou(), studio.undoStack.length, a.banco.get(main.model_id).features[0].children[0].params.x], [["1 subpeça atualizada: Base. Ctrl+Z desfaz."], 1, 44]);
  studio.undo();
  await a.passar();
  assert.deepEqual([a.larguras(), a.falou()], [[10, 10], []], "o desfeito não volta sozinho");
});

test("espera acabar o que está em andamento, e não mexe em outro modelo aberto no meio", async () => {
  for (const coisa of ["sketch", "tool", "operating", "editingStep", "anim"]) {
    const a = abrir(), { studio } = a, main = await a.montar();
    await studio.bringParts([a.modelo("Base").model_id]);
    a.modelo("Base").features = [caixa(44)];
    await a.ir(a.modelo("Modelo 1"));
    studio[coisa] = { undoLength: 0 };
    await a.ir(main);
    assert.deepEqual(a.larguras(main), [10], coisa);
    studio[coisa] = null;
    studio.refresh();
    await a.passar();
    assert.deepEqual(a.larguras(main), [44], coisa);
  }
  const a = abrir(), { studio } = a, main = await a.montar();
  await studio.bringParts([a.modelo("Base").model_id]);
  a.modelo("Base").features = [caixa(44)];
  await a.ir(a.modelo("Modelo 1"));
  studio.openModel(main.model_id);
  studio.openModel(a.modelo("Braço").model_id);
  await a.passar();
  assert.deepEqual([a.larguras(main), a.modelo("Braço").features.length], [[10], 0]);
});

test("peça ligada a um modelo que não é subpeça avisa, sem mudar sozinha", async () => {
  const a = abrir(), { studio } = a;
  studio.models.push(Object.assign(studio.newModel("Solto"), { features: [caixa()] }));
  await a.montar();
  studio.insertComponent(a.modelo("Solto").model_id, true);
  await a.mudar("Solto", 50);
  assert.deepEqual([a.larguras(), a.falou().length], [[10], 1]);
});

test("com um esboço aberto, o aviso aparece uma vez só", async () => {
  const a = abrir(), { studio } = a, solto = Object.assign(studio.newModel("Solto"), { features: [caixa()] });
  studio.models.push(solto);
  const main = await a.montar();
  await studio.bringParts([a.modelo("Base").model_id]);
  studio.insertComponent(solto.model_id, true);
  a.modelo("Base").features = [caixa(33)];
  solto.features = [caixa(44)];
  await a.ir(a.modelo("Modelo 1"));
  studio.sketch = {};
  await a.ir(main);
  for (let i = 0; i < 3; i++) { studio.refresh(); await a.passar(); }
  assert.equal(a.falou().length, 1);
});

test("a montagem não entra na própria subpeça, nem por outro modelo no meio", async () => {
  const a = abrir(), { studio } = a, main = await a.montar(), meio = Object.assign(studio.newModel("Meio"), { features: [] });
  studio.models.push(meio);
  await studio.bringParts([a.modelo("Base").model_id]);
  await a.ir(meio);
  studio.insertComponent(main.model_id, true);
  assert.equal(meio.features.length, 1);
  await a.ir(a.modelo("Base"));
  for (const outro of [main, meio]) {
    assert.ok(!studio.otherModels().includes(outro), outro.name);
    studio.insertComponent(outro.model_id, true);
  }
  assert.equal(a.modelo("Base").features.length, 1);
});

test("o painel calcula cada subpeça uma vez por desenho, e não uma vez por cópia", async () => {
  const a = abrir(), { studio } = a;
  await a.montar();
  const base = a.modelo("Base");
  for (let i = 0; i < 20; i++) await studio.bringParts([base.model_id]);
  let leituras = 0;
  const { params } = base.features[0];
  Object.defineProperty(base.features[0], "params", { configurable: true, enumerable: true, get() { leituras++; return params; } });
  studio.openParts();
  studio.renderParts();
  assert.ok(leituras <= 6, `${leituras} leituras para 20 cópias`);
});

/* ---------- desfazer o tirar ---------- */

test("Desfazer o tirar devolve a subpeça, e Refazer a tira de novo", async () => {
  const a = abrir(), { studio } = a, main = await a.montar(), base = a.modelo("Base"), estado = () => [!!main.features[0].source, !!studio.parentOf(base), a.banco.get(base.model_id).partOf === main.model_id];
  await studio.bringParts([base.model_id]);
  studio.detachPart(base.model_id, false);
  for (const [acao, quer] of [["undo", true], ["redo", false], ["undo", true]]) {
    studio[acao]();
    await a.passar();
    assert.deepEqual(estado(), [quer, quer, quer], acao);
  }
});

test("desfazer também o Trazer não tira a subpeça da montagem", async () => {
  const a = abrir(), { studio } = a;
  await a.montar();
  const base = a.modelo("Base");
  await studio.bringParts([base.model_id]);
  studio.detachPart(base.model_id, false);
  studio.undo();
  studio.undo();
  assert.ok(studio.parentOf(base), "ela já era subpeça antes de ser trazida");
});

test("com duas cópias, ir e voltar por todo o histórico mantém a ligação certa em cada passo", async () => {
  const a = abrir(), { studio } = a;
  await a.montar();
  const base = a.modelo("Base"), estado = () => `${studio.model.features.length} cópias, ${studio.model.features.filter((f) => f.source).length} ligadas, ${studio.parentOf(base) ? "subpeça" : "solta"}`;
  const vistos = [estado()];
  for (const fazer of [() => studio.bringParts([base.model_id]), () => studio.bringParts([base.model_id]), () => studio.detachPart(base.model_id, false)]) { await fazer(); vistos.push(estado()); }
  assert.deepEqual(vistos, ["0 cópias, 0 ligadas, subpeça", "1 cópias, 1 ligadas, subpeça", "2 cópias, 2 ligadas, subpeça", "2 cópias, 0 ligadas, solta"]);
  for (let volta = 0; volta < 2; volta++) {
    for (const quer of vistos.slice(0, 3).reverse()) { studio.undo(); assert.equal(estado(), quer, "desfazer"); }
    for (const quer of vistos.slice(1)) { studio.redo(); assert.equal(estado(), quer, "refazer"); }
  }
});

/* ---------- excluir, copiar e importar ---------- */

test("excluir no gerenciador avisa onde a subpeça está em uso, e as cópias ficam sem vínculo, gravadas", async () => {
  const a = abrir(), { studio } = a;
  const id = studio.createAssembly({ title: "Robô", folders: [{ id: "f", name: "Mão", parentId: null }], files: [{ name: "Dedo", folderId: "f" }, { name: "Base", folderId: null }] }), main = a.modelo("Robô");
  for (const nome of ["Dedo", "Base"]) a.modelo(nome).features = [caixa()];
  studio.openModel(id);
  await studio.bringParts([a.modelo("Dedo").model_id, a.modelo("Base").model_id]);
  await a.ir(a.modelo("Modelo 1"));
  const pergunta = () => a.$("#confirm-modal-text").textContent;
  a.arquivos.remove(`model:${a.modelo("Base").model_id}`);
  assert.match(pergunta(), /1 vez na montagem "Robô"/);
  await a.clicar("#confirm-modal-btn");
  a.arquivos.remove(`folder:${a.arquivos.folders.find((f) => f.name === "Mão").id}`);
  assert.match(pergunta(), /1 é uma subpeça em uso/);
  await a.clicar("#confirm-modal-btn");
  await a.passar();
  assert.deepEqual([a.modelo("Base"), a.modelo("Dedo")], [undefined, undefined]);
  assert.deepEqual(a.banco.get(main.model_id).features.map((f) => f.source), [undefined, undefined]);
});

test("copiar: a da subpeça é mais uma; a do principal e a de uma versão antiga são modelos comuns", async () => {
  const a = abrir(), { studio } = a, main = await a.montar();
  await studio.bringParts([a.modelo("Base").model_id]);
  main.versions = [{ id: "v", n: 2, data: { features: plain(main.features), joints: [] } }];
  studio.duplicateModel(a.modelo("Base").model_id);
  studio.duplicateModel(main.model_id);
  studio.openVersionCopy("v");
  assert.equal(studio.model.name, "Robô (V2)");
  assert.deepEqual(plain(studio.assemblies().map((m) => m.name)), ["Robô"]);
  assert.deepEqual(plain(studio.partsOf(main.model_id).map((m) => m.name)), ["Base", "Braço", "Base (cópia)"]);
});

test("importar: o backup volta ligado e gravado assim; só o principal vira um modelo comum que ainda avisa", async () => {
  const a = abrir(), main = await a.montar();
  await a.studio.bringParts([a.modelo("Base").model_id]);
  const modelos = plain(a.studio.models), b = abrir();
  for (let i = 0; i < 99; i++) b.studio.uid("x"); // outro aparelho: os identificadores não coincidem
  await b.importar({ type: "backup", model3d: { models: modelos, folders: plain(a.arquivos.folders) } });
  await b.passar();
  const la = b.modelo("Robô"), [base] = b.studio.partsOf(la.model_id);
  assert.deepEqual([b.studio.model, base.name, la.features[0].source.model], [la, "Base", base.model_id]);
  assert.equal(b.banco.get(base.model_id).partOf, la.model_id);
  await b.mudar("Base", 44);
  assert.deepEqual(b.larguras(), [44]);

  await a.importar({ type: "paperdash-model3d", model: plain(main) });
  assert.ok(!a.studio.model.assembly);
  await a.mudar("Base", 61);
  assert.equal(a.falou().filter((t) => /mudou no modelo de origem/.test(t)).length, 1);
});

test("modelos de antes das montagens continuam iguais", async () => {
  const a = abrir(), { studio } = a, antigo = { model_id: "velho", name: "Velho", units: "mm", features: [caixa()], updated_at: "1" }, antes = plain(antigo);
  studio.models.push(antigo);
  await a.ir(antigo);
  studio.openAssemblies();
  assert.deepEqual([plain(antigo.features), antigo.assembly, antigo.partOf, studio.parentOf(antigo), a.$(".m3d-parent"), a.falou()], [antes.features, undefined, undefined, null, null, []]);
  assert.match(a.$(".m3d-asm-none").textContent, /Nenhuma montagem/);
});

/* ---------- excluir pasta na janela ---------- */

test("excluir uma pasta da montagem: vazia sai direto; com subpeça pergunta, e só apaga arquivo se pedirem", async () => {
  for (const [botao, fica] of [[".on", true], [".danger", false], [null, true]]) {
    const a = abrir(), { studio } = a;
    const id = studio.createAssembly({ title: "Robô", folders: [{ id: "m", name: "Mão", parentId: null }, { id: "v", name: "Vazia", parentId: null }], files: [{ name: "Dedo", folderId: "m" }] });
    const main = a.modelo("Robô"), dedo = a.modelo("Dedo"), pasta = (nome) => a.arquivos.folders.find((f) => f.name === nome);
    dedo.features = [caixa()];
    studio.openModel(id);
    await studio.bringParts([dedo.model_id]);
    studio.openParts();
    const excluir = async (nome) => { await a.clicar(`.m3d-parts-win [data-key="folder:${pasta(nome).id}"]`); assert.equal(a.$$(".m3d-parts-win .md-studio-ex-foot button").length, 0, "rodapé não mostra botões ao selecionar pasta"); abrirMenu(a, `.m3d-parts-win [data-key="folder:${pasta(nome).id}"]`); await a.clicar(itemMenu(a, "Excluir")); };
    await excluir("Vazia");
    assert.deepEqual([pasta("Vazia"), a.$(".m3d-asm-ask")], [undefined, null]);
    await excluir("Mão");
    assert.match(a.$(".m3d-asm-ask").textContent, /1 subpeça.*na montagem/);
    await a.clicar(botao ? `.m3d-asm-ask ${botao}` : a.$$(".m3d-asm-ask button").at(-1));
    await a.passar();
    assert.deepEqual([!!a.modelo("Dedo"), !!pasta("Mão"), main.features.length], [fica, botao === null, 1], String(botao));
    if (botao === ".on") assert.deepEqual([dedo.folder_id, dedo.partOf, !!main.features[0].source], [main.folder_id, main.model_id, true]);
    if (botao === ".danger") assert.equal(main.features[0].source, undefined);
  }
});
