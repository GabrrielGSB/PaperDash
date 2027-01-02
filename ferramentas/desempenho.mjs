// Mede se um módulo ganhou ou perdeu desempenho: o código de antes e o de agora, lado a lado, na mesma rodada.
// SÓ A PEDIDO EXPRESSO DA PESSOA. --conferir e a lista de módulos apenas leem, e não medem nada.
//   node ferramentas/desempenho.mjs                                  os módulos que têm medidor e a última rodada de cada um
//   node ferramentas/desempenho.mjs --painel                         atualiza a página que mostra os resultados, sem medir
//   node ferramentas/desempenho.mjs quadro --antes                   guarda o código como está, antes de começar a mudança
//   node ferramentas/desempenho.mjs quadro                           mede, mostra o que mudou e guarda a rodada
//   node ferramentas/desempenho.mjs quadro --completo                com o volume grande, a memória e até onde o módulo vai (3 a 5 minutos)
//   node ferramentas/desempenho.mjs quadro --contra <rodada>         compara com o código daquela rodada, e não com o da última
//   node ferramentas/desempenho.mjs quadro --conferir                a última rodada é deste código? há piora sem aceite?
//   node ferramentas/desempenho.mjs quadro --aceitar <rodada> "motivo"   só quando a pessoa aceitar a piora
//   node ferramentas/desempenho.mjs quadro --aprovar <rodada> "motivo"   a rodada vira o novo piso. Só quando a pessoa mandar
// Termina com 0 (nada piorou), 1 (piorou) ou 2 (sem veredito, ou não deu para medir).
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, tmpdir, totalmem } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COMMIT_DO_MARCO_ZERO, abrirHistorico, agoraIso, copiarCodigo, copiarPainel, copiarVendor, extrairCodigo, extrairDoCommit, idDaRodada, marcas, pastaDados, versaoDoCodigo } from "./desempenho/historico.mjs";
import { FORMATO, PARES, REGUA_MAXIMA, comparar, confirmar, igualar, maisPertoDoLimite, marcarCrescimento, mudancasDeTempo, parMaisPerturbado, pioras, pisoNovo, resultado, saldo, variacaoDaRegua } from "./desempenho/veredito.mjs";

const RAIZ = fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, ""), MEDIR = fileURLToPath(new URL("desempenho/medir.mjs", import.meta.url));
const TAMANHOS = ["pequeno", "medio"], REFAZER = 5, TRAVA = join(tmpdir(), "paperdash-desempenho.trava");
const historico = abrirHistorico(pastaDados(RAIZ)), esperar = (ms) => new Promise((r) => setTimeout(r, ms));
class Recado extends Error {} // um aviso para a pessoa, sem a pilha de erro

/* ---- os números como texto ---- */
const numero = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(v) < 1 ? 3 : Math.abs(v) < 100 ? 1 : 0 });
const ritmo = (r) => { const p = Math.round(Math.abs(r - 1) * 100); return p ? `${p}% mais ${r > 1 ? "lento" : "rápido"}` : "igual"; };
const noGeral = (r) => `${ritmo(r)}${r !== 1 && Math.abs(r - 1) <= 0.05 && ritmo(r) !== "igual" ? ", dentro da variação" : ""}`; // o saldo do mesmo código contra ele mesmo oscilou até 5%
const mudanca = (de, para) => (de ? `${para > de ? "+" : "−"}${numero(Math.abs(para / de - 1) * 100)}%` : "");
const dataCurta = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ""}`;
const onde = (m) => `${m.nome} · ${m.n.toLocaleString("pt-BR")} ${m.volumeUnidade}`;

/* ---- o computador ---- */
async function usoDoProcessador(ms = 1000) {
  const ler = () => cpus().reduce((s, c) => { const t = Object.values(c.times).reduce((a, b) => a + b); return [s[0] + t, s[1] + c.times.idle]; }, [0, 0]);
  const a = ler();
  await esperar(ms);
  const b = ler();
  return 1 - (b[1] - a[1]) / (b[0] - a[0] || 1);
}

// Sem o nome do computador, do usuário ou de pastas
function lerMaquina() {
  const m = { cpu: cpus()[0].model.replace(/\((R|TM)\)|CPU|@.*$/g, "").replace(/\s+/g, " ").trim(), nucleos: availableParallelism(), memoriaGB: Math.round(totalmem() / 2 ** 30 * 10) / 10, node: process.versions.node };
  let energia = "desconhecida";
  if (process.platform === "win32") {
    const r = spawnSync("powershell", ["-NoProfile", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $b=(Get-CimInstance Win32_Battery).BatteryStatus; if($b -eq 1){'bateria'}else{'tomada'}; (powercfg /getactivescheme) -replace '.*\\((.*)\\).*','$1'"], { encoding: "utf8", timeout: 15000 });
    if (r.status === 0) energia = r.stdout.trim().split(/\r?\n/).join(", ");
  }
  return { id: createHash("sha256").update(JSON.stringify(m)).digest("hex").slice(0, 4), ...m, energia };
}

// Uma medição por vez neste computador. A trava de um comando que já morreu não segura ninguém
async function travar() {
  for (let avisou = false, fim = Date.now() + 10 * 60000; ; await esperar(2000)) {
    try { writeFileSync(TRAVA, String(process.pid), { flag: "wx" }); return; } catch (e) { if (e.code !== "EEXIST") throw e; }
    let viva = true;
    try { process.kill(Number(readFileSync(TRAVA, "utf8")), 0); } catch (e) { viva = e.code === "EPERM"; }
    if (!viva) { rmSync(TRAVA, { force: true }); continue; }
    if (Date.now() > fim) throw new Recado("Outra medição está rodando há mais de 10 minutos. Tente de novo depois.");
    if (!avisou) console.log("Outra medição está rodando. Esperando ela terminar…");
    avisou = true;
  }
}

/* ---- a medição ---- */
const medirLado = (pasta, medidor, opcoes) => new Promise((certo, erro) => {
  const filho = spawn(process.execPath, [MEDIR, pasta, medidor, JSON.stringify(opcoes)], { stdio: ["ignore", "pipe", "pipe"], timeout: 5 * 60000 });
  let saida = "", erros = "";
  filho.stdout.setEncoding("utf8").on("data", (t) => { saida += t; });
  filho.stderr.setEncoding("utf8").on("data", (t) => { erros += t; });
  filho.on("error", erro);
  filho.on("close", (codigo) => (codigo === 0 ? certo(JSON.parse(saida)) : erro(new Recado(`O medidor parou:\n${erros.trim().split("\n").slice(0, 8).join("\n")}`))));
});

// A B C, C B A, A B C…: nenhum lado fica sempre com o computador mais quente. O par em que o computador soluçou é refeito inteiro
async function medirPares(lados, medidor, opcoes, titulo) {
  const nomes = Object.keys(lados), leituras = Object.fromEntries(nomes.map((l) => [l, []]));
  const avisar = (texto) => { if (process.stderr.isTTY) process.stderr.write(`\r\x1b[K${texto}`); };
  const par = async (i) => { for (const lado of i % 2 ? nomes.toReversed() : nomes) leituras[lado][i] = await medirLado(lados[lado], medidor, opcoes); };
  const porPar = () => Array.from({ length: PARES }, (_, i) => nomes.map((l) => leituras[l][i].regua));
  for (let i = 0; i < PARES; i++) { avisar(`${titulo}: ${i + 1} de ${PARES}`); await par(i); }
  let refeitos = 0;
  for (; variacaoDaRegua(porPar().flat()) > REGUA_MAXIMA && refeitos < REFAZER; refeitos++) { avisar(`${titulo}: refazendo um par em que o computador estava ocupado`); await par(parMaisPerturbado(porPar())); }
  avisar("");
  return { leituras, refeitos, reguas: porPar().flat().map((r) => Math.round(r * 1000) / 1000), regua: variacaoDaRegua(porPar().flat()) };
}

async function abrirModulo(modulo) {
  const medidor = medidores().get(modulo);
  if (!medidor) throw new Recado(`"${modulo}" não tem medidor. Há: ${[...medidores().keys()].join(", ") || "nenhum"}.`);
  const { ficha, acoes } = await import(pathToFileURL(join(RAIZ, medidor)).href);
  return { medidor, ficha, acoes, pastas: ficha.pastas || [`js/modulos/${modulo}`] };
}
const medidores = () => new Map(globSync("tests/**/*.medida.mjs", { cwd: RAIZ }).sort().map((f) => [f.replaceAll("\\", "/").split("/").at(-1).replace(".medida.mjs", ""), f.replaceAll("\\", "/")]));

// Com o que comparar, do mais ao menos específico. Sem nada, esta rodada é o marco zero do módulo
function escolherLados(modulo, contra) {
  const zero = historico.marcoZero(), [referencia] = historico.referencias(modulo).slice(-1), ultima = historico.ultima(modulo), antes = `${modulo}_antes.tar.gz`;
  const daReferencia = referencia || (zero && { marcoZero: true, codigo: zero, quando: zero.match(/\d{4}-\d\d-\d\d/)?.[0], rodada: null, indice: 1 });
  const pedida = contra && acharRodada(modulo, contra);
  if (pedida && !historico.temCodigo(pedida.codigo.copia) && (pedida.codigo.semCommit || !pedida.codigo.commit)) throw new Recado("O código daquela rodada não está mais guardado, e tinha mudanças sem commit: não dá para medi-lo de novo.");
  const anterior = pedida ? { codigo: pedida.codigo.copia, commit: historico.temCodigo(pedida.codigo.copia) ? null : pedida.codigo.commit, rodada: pedida.id, nome: `a rodada de ${dataCurta(pedida.quando)}` }
    : historico.temCodigo(antes) ? { codigo: antes, nome: "o código guardado com --antes", antes: true }
    : ultima && historico.temCodigo(ultima.codigo.copia) ? { codigo: ultima.codigo.copia, rodada: ultima.id, nome: `a rodada de ${dataCurta(ultima.quando)}` }
      : daReferencia && { codigo: daReferencia.codigo, rodada: daReferencia.rodada, marcoZero: !!daReferencia.marcoZero, nome: daReferencia.marcoZero ? `o marco zero, de ${dataCurta(daReferencia.quando)}` : `a referência de ${dataCurta(daReferencia.quando)}` };
  if (daReferencia && !historico.temCodigo(daReferencia.codigo)) throw new Recado(`Falta a cópia do código da referência: ${daReferencia.codigo}`);
  return { anterior, referencia: daReferencia, ultima };
}

function acharRodada(modulo, id) {
  const rodada = historico.rodadas(modulo).find((r) => r.id === id);
  if (!rodada) throw new Recado(`Não há a rodada "${id || ""}" de ${modulo}.`);
  return rodada;
}

async function medir(modulo, { completo = false, contra = null } = {}) {
  const { medidor, ficha, acoes, pastas } = await abrirModulo(modulo), avisos = [];
  await travar();
  const temp = mkdtempSync(join(tmpdir(), "paperdash-desempenho-"));
  const limpar = () => { rmSync(temp, { recursive: true, force: true, maxRetries: 5 }); rmSync(TRAVA, { force: true }); };
  for (const sinal of ["SIGINT", "SIGTERM"]) process.once(sinal, () => { limpar(); process.exit(2); });
  try {
    const { anterior, referencia, ultima } = escolherLados(modulo, contra), quando = agoraIso(), codigo = versaoDoCodigo(RAIZ);
    // Mede cópias: outro chat pode continuar mexendo na pasta do projeto sem estragar a rodada
    const lados = { agora: join(temp, "agora") };
    const bibliotecas = ficha.vendor || [], doCommit = (lado) => (lado.marcoZero && lado.codigo === historico.marcoZero() ? COMMIT_DO_MARCO_ZERO : historico.rodadas(modulo).find((r) => r.id === lado.rodada)?.codigo.commit || codigo.commit);
    copiarVendor(RAIZ, null, bibliotecas, lados.agora);
    copiarCodigo(RAIZ, lados.agora);
    if (anterior) copiarVendor(RAIZ, doCommit(anterior), bibliotecas, lados.anterior = join(temp, "anterior"));
    if (anterior?.commit) extrairDoCommit(RAIZ, anterior.commit, lados.anterior);
    else if (anterior) extrairCodigo(historico.codigo(anterior.codigo), lados.anterior);
    const mesmo = anterior && referencia && anterior.codigo === referencia.codigo; // não mede a mesma cópia duas vezes
    if (referencia && !mesmo) {
      copiarVendor(RAIZ, doCommit(referencia), bibliotecas, lados.referencia = join(temp, "referencia"));
      extrairCodigo(historico.codigo(referencia.codigo), lados.referencia);
    }
    for (const pasta of Object.values(lados)) cpSync(join(RAIZ, "tests"), join(pasta, "tests"), { recursive: true }); // o mesmo medidor nos dois lados
    const marca = marcas(lados.agora, pastas, modulo), doAnterior = anterior && marcas(lados.anterior, pastas, modulo);
    // As bibliotecas entram na conta: com outra versão delas, o mesmo código pode mudar de velocidade
    const conteudo = (pasta) => { const { modulo: doModulo, base } = marcas(pasta, [...pastas, ...bibliotecas.map((b) => `vendor/${b}`)], modulo); return doModulo + base; };
    const iguais = Object.keys(lados).filter((lado) => lado !== "agora" && conteudo(lados[lado]) === conteudo(lados.agora));
    if (mesmo && iguais.includes("anterior")) iguais.push("referencia");

    const maquina = lerMaquina();
    if (maquina.energia.startsWith("bateria")) avisos.push("Medido na bateria: o processador pode estar mais lento que na tomada.");
    let uso = await usoDoProcessador();
    for (let i = 0; uso > 0.25 && i < 15; i++) { if (!i) console.log("O computador está ocupado. Esperando até 30 segundos…"); await esperar(1000); uso = await usoDoProcessador(); }
    if (uso > 0.25) avisos.push(`O processador estava com ${Math.round(uso * 100)}% de uso ao começar.`);

    console.log(`Medindo ${ficha.nome}: ${ficha.minutos?.[completo ? 1 : 0] || (completo ? "de 3 a 5" : "1 a 2")} minutos. Nada aparece até o fim.`);
    const tamanhos = completo ? [...TAMANHOS, "grande"] : TAMANHOS;
    const { leituras, ...qualidade } = await medirPares(lados, medidor, { tamanhos, memoria: completo }, `Medindo ${ficha.nome}`);
    const falhas = Object.entries(leituras.agora[0].falhas);
    if (falhas.length) throw new Recado(`Uma ação não funcionou no código atual, e nada foi guardado:\n${falhas.map(([k, e]) => `  ${k}: ${e}`).join("\n")}`);
    const juntar = (l) => (mesmo ? { ...l, referencia: l.anterior } : l), medidas = comparar(ficha, acoes, juntar(leituras));
    for (const lado of iguais) igualar(medidas, lado);
    const mudaram = mudancasDeTempo(medidas);
    if (qualidade.regua <= REGUA_MAXIMA && mudaram.length) {
      const so = [...new Set(mudaram.map((m) => `${m.acao}/${m.tamanho}`))], segunda = await medirPares(lados, medidor, { tamanhos, so }, "Conferindo o que mudou");
      confirmar(medidas, comparar(ficha, acoes, juntar(segunda.leituras)));
      qualidade.regua = Math.max(qualidade.regua, segunda.regua);
      qualidade.refeitos += segunda.refeitos;
    }
    const ok = qualidade.regua <= REGUA_MAXIMA, ateOnde = completo ? await medirLado(lados.agora, medidor, { limite: true }) : {};
    marcarCrescimento(medidas);
    for (const m of medidas) if (m.tipo === "sobras" && m.agora > 0) avisos.push(`Ao abrir e fechar, ficam ${m.agora} ${m.unidade} a cada 15 vezes.`);
    qualidade.regua = Math.round(qualidade.regua * 1000) / 1000;

    const daReferencia = saldo(medidas, "referencia"), copia = `${modulo}_${createHash("sha256").update(JSON.stringify(marca)).digest("hex").slice(0, 12)}.tar.gz`;
    const rodada = {
      formato: FORMATO, id: idDaRodada(quando, modulo), modulo, nome: ficha.nome, quando, nivel: 1, completo, ...(anterior ? {} : { marcoZero: true }),
      codigo: { ...codigo, marca, ...(ok ? { copia } : {}) }, maquina, qualidade: { ...qualidade, ok },
      lados: { anterior: anterior && { rodada: anterior.rodada || null, antes: !!anterior.antes, marcoZero: !!anterior.marcoZero, mesmoCodigo: iguais.includes("anterior") }, referencia: referencia && { rodada: referencia.rodada, marcoZero: !!referencia.marcoZero, quando: referencia.quando } },
      saldo: { anterior: saldo(medidas, "anterior"), marcoZero: daReferencia === null ? 1 : daReferencia * referencia.indice, incluiNaoMedidas: !!anterior?.antes && !!ultima && ultima.codigo.marca.modulo !== doAnterior.modulo },
      medidas: medidas.map(({ tipo, ...m }) => ({ ...m, tipo })), ateOndeVai: ateOnde, naoMede: ficha.naoMede, avisos
    };
    if (ok) {
      historico.guardarCodigo(lados.agora, copia);
      if (!historico.referencias(modulo).length) historico.gravarReferencias(modulo, [referencia || { marcoZero: true, codigo: copia, quando, rodada: rodada.id, indice: 1 }]);
    }
    historico.gravarRodada(rodada);
    copiarPainel(historico.dados);
    // A cópia do --antes vale até a mudança terminar: se piorou, a correção será comparada com o mesmo ponto
    const fim = resultado(medidas, ok);
    if (ok) historico.limparCodigo(modulo, [copia, historico.referencias(modulo).at(-1).codigo, ...(fim === "perdeu" ? [`${modulo}_antes.tar.gz`] : [])]);
    mostrar(rodada, anterior?.nome, anterior && doAnterior.css !== marca.css);
    return { "sem-veredito": 2, perdeu: 1 }[fim] || 0;
  } finally { limpar(); }
}

/* ---- o que aparece ---- */
const FRASES = { perdeu: "PERDEU desempenho", ganhou: "GANHOU desempenho", igual: "IGUAL", "sem-veredito": "SEM VEREDITO" };

function mostrar(r, comparadaCom, mudouCss) {
  const fim = resultado(r.medidas, r.qualidade.ok), partes = [], linha = (etiqueta, m, lado) => console.log(`${etiqueta.padEnd(8)}${onde(m).padEnd(62)} ${m.tipo === "tempo" ? "" : `${m.unidade}: `}${numero(m[lado])} → ${numero(m.agora)}${m.tipo === "tempo" ? " ms" : ""}  ${mudanca(m[lado], m.agora)}`);
  console.log(`\n${r.nome} · ${r.codigo.versao || "sem versão"} · ${comparadaCom ? `comparado com ${comparadaCom}` : "primeira medição: este é o marco zero"}`);
  if (r.saldo.anterior) partes.push(`no geral: ${noGeral(r.saldo.anterior)}`, `desde o marco zero: ${noGeral(r.saldo.marcoZero)}${r.saldo.incluiNaoMedidas ? " (inclui mudanças não medidas)" : ""}`);
  console.log([FRASES[fim], ...partes].join(" · "));
  if (!r.qualidade.ok) console.log(`O computador estava ocupado: a conta fixa variou ${Math.round(r.qualidade.regua * 100)}%. Feche o que estiver pesado e meça de novo.`);
  else {
    if (r.lados.anterior?.mesmoCodigo) console.log("O código é o mesmo dos dois lados: as diferenças são só variação, e contam como igual.");
    for (const m of r.medidas.filter((x) => x.veredito.anterior === "piorou")) linha("PIOROU", m, "anterior");
    for (const m of r.medidas.filter((x) => x.veredito.anterior !== "piorou" && x.veredito.referencia === "piorou")) linha("ABAIXO", m, "referencia");
    for (const m of r.medidas.filter((x) => x.veredito.anterior === "melhorou")) linha("melhor", m, "anterior");
    const iguais = r.medidas.filter((m) => m.veredito.anterior === "igual").length, novas = r.medidas.filter((m) => m.veredito.anterior === "nao-comparavel");
    if (iguais) console.log(`igual   ${iguais} medidas`);
    if (novas.length && comparadaCom) console.log(`nova    ${[...new Set(novas.map((m) => m.nome))].join(", ")}: não existia no código anterior`);
    if (r.medidas.some((m) => m.confirmado === false)) console.log("Uma diferença apareceu e não se repetiu ao medir de novo: contou como igual.");
    if (r.medidas.some((m) => m.veredito.anterior !== "piorou" && m.veredito.referencia === "piorou")) console.log("ABAIXO: perdeu em relação à referência, mesmo igual à rodada anterior.");
    if (pisoNovo(r.medidas)) console.log(`Novo piso disponível. Só se a pessoa aprovar: node ferramentas/desempenho.mjs ${r.modulo} --aprovar ${r.id} "motivo"`);
  }
  for (const v of Object.values(r.ateOndeVai)) console.log(`Até onde vai: ${v.n.toLocaleString("pt-BR")} ${v.unidade}${v.parou ? `. Com ${v.parou.com.toLocaleString("pt-BR")}, ${v.parou.nome} passa do limite (${v.parou.ms ? `${numero(v.parou.ms)} de ${v.parou.limite} ms` : `${numero(v.parou.mb)} de ${v.parou.limite} MB`})` : ", o máximo testado, sem passar de nenhum limite"}`);
  const crescem = r.medidas.filter((m) => m.cresceDemais);
  if (crescem.length) console.log(`Cresce rápido demais: ${crescem.map((m) => `${m.nome} (${numero(m.crescimento.quantidade)}× a quantidade, ${numero(m.crescimento.tempo)}× o tempo)`).join("; ")}`);
  console.log(`Mais perto do limite: ${maisPertoDoLimite(r.medidas).map((m) => `${onde(m)} (${numero(m.agora)} de ${m.limite} ms)`).join("; ")}`);
  console.log(`Não medido aqui: ${r.naoMede.join(", ")}.${mudouCss ? " Há mudança no CSS do módulo: só uma medição no navegador a veria." : ""}`);
  for (const a of r.avisos) console.log(`Aviso: ${a}`);
  console.log(`Rodada guardada: ${r.id}`);
  if (fim === "perdeu") console.log("Mostre à pessoa e pergunte: corrigir ou aceitar? Uma piora só entra com o aceite dela e o motivo.");
}

// Não mede. Para o Github, antes do commit
async function conferir(modulo) {
  const { pastas } = await abrirModulo(modulo), ultima = historico.rodadas(modulo).at(-1);
  if (!ultima) { console.log(`${modulo}: ainda não foi medido.`); return 2; }
  const agora = marcas(RAIZ, pastas, modulo), fim = resultado(ultima.medidas, ultima.qualidade.ok), aceite = historico.aceites(modulo).find((a) => a.rodada === ultima.id);
  console.log(`${ultima.nome}: última rodada em ${dataCurta(ultima.quando)}, ${FRASES[fim]}${ultima.saldo.anterior ? ` (${noGeral(ultima.saldo.anterior)})` : ""}. ${ultima.id}`);
  if (fim === "sem-veredito") { console.log("Ela não teve veredito: não vale como medição."); return 2; }
  if (ultima.codigo.marca.modulo !== agora.modulo) { console.log("O código do módulo mudou depois dela."); return 2; }
  if (ultima.codigo.marca.base !== agora.base) console.log("O módulo é o mesmo; mudaram a base ou os componentes, que outros chats também mexem.");
  if (fim !== "perdeu") { console.log("É do código que está na pasta, e nada piorou."); return 0; }
  for (const m of pioras(ultima.medidas)) console.log(`  piorou: ${onde(m)}, ${m.unidade}`);
  console.log(aceite ? `A pessoa aceitou em ${dataCurta(aceite.quando)}: ${aceite.motivo}` : "Há piora sem aceite: avise a pessoa. O commit só segue com o aceite e o motivo.");
  return aceite ? 0 : 1;
}

function aceitar(modulo, id, motivo) {
  const rodada = acharRodada(modulo, id);
  if (resultado(rodada.medidas, rodada.qualidade.ok) !== "perdeu") throw new Recado("Essa rodada não tem piora para aceitar.");
  if (!motivo?.trim()) throw new Recado("Falta o motivo, entre aspas: é ele que o histórico mostra.");
  if (historico.aceites(modulo).some((a) => a.rodada === id)) throw new Recado("Essa piora já foi aceita.");
  historico.aceitar(modulo, id, motivo.trim());
  historico.refazerIndice();
  if (historico.ultima(modulo)?.id === id) historico.limparCodigo(modulo, [rodada.codigo.copia, historico.referencias(modulo).at(-1).codigo]); // a mudança terminou
  console.log(`Piora aceita: ${motivo.trim()}\nEla continua aparecendo contra a referência até a pessoa aprovar um novo piso, com --aprovar.`);
  return 0;
}

// O piso avança (ou desce, com uma piora já aceita) para o código desta rodada. O saldo desde o marco zero continua a conta
function aprovar(modulo, id, motivo) {
  const rodada = acharRodada(modulo, id), lista = historico.referencias(modulo);
  if (!rodada.qualidade.ok) throw new Recado("Essa rodada não teve veredito: não serve de referência.");
  if (resultado(rodada.medidas) === "perdeu" && !historico.aceites(modulo).some((a) => a.rodada === id)) throw new Recado("Essa rodada tem piora sem aceite. Primeiro a pessoa aceita, com --aceitar.");
  if (!motivo?.trim()) throw new Recado("Falta o motivo, entre aspas: é ele que o histórico mostra.");
  if (lista.at(-1)?.rodada === id) throw new Recado("Essa rodada já é a referência.");
  if (!historico.temCodigo(rodada.codigo.copia)) throw new Recado("O código dessa rodada não está mais guardado. Só dá para aprovar a última, ou a que ainda tem cópia.");
  historico.gravarReferencias(modulo, [...lista, { marcoZero: false, codigo: rodada.codigo.copia, quando: rodada.quando, rodada: id, indice: rodada.saldo.marcoZero, motivo: motivo.trim(), aprovadaEm: agoraIso() }]);
  historico.refazerIndice();
  historico.limparCodigo(modulo, [rodada.codigo.copia, historico.ultima(modulo).codigo.copia, `${modulo}_antes.tar.gz`]);
  console.log(`Novo piso: a rodada de ${dataCurta(rodada.quando)}, ${ritmo(rodada.saldo.marcoZero)} desde o marco zero.`);
  return 0;
}

async function guardarAntes(modulo) {
  await abrirModulo(modulo);
  const temp = mkdtempSync(join(tmpdir(), "paperdash-desempenho-"));
  try { copiarCodigo(RAIZ, temp); historico.guardarCodigo(temp, `${modulo}_antes.tar.gz`); } finally { rmSync(temp, { recursive: true, force: true, maxRetries: 5 }); }
  console.log("Código guardado. Faça a mudança e depois meça: a comparação será com este ponto.");
  return 0;
}

function atualizarPainel() {
  historico.refazerIndice();
  copiarPainel(historico.dados);
  console.log(`Abra com duplo clique: ${join(historico.dados, "..", "Painel_de_Desempenho.html")}`);
  return 0;
}

function listar() {
  for (const modulo of medidores().keys()) {
    const u = historico.ultima(modulo);
    console.log(`${modulo.padEnd(14)}${u ? `${dataCurta(u.quando)} · ${FRASES[resultado(u.medidas)]} · desde o marco zero: ${noGeral(u.saldo.marcoZero)}` : "ainda não foi medido"}`);
  }
  return 0;
}

const [modulo, opcao, ...resto] = process.argv.slice(2);
try {
  if (modulo && modulo !== "--painel" && (modulo.startsWith("-") || (opcao && !["--antes", "--completo", "--contra", "--conferir", "--aceitar", "--aprovar"].includes(opcao)))) throw new Recado(`Não conheço "${modulo.startsWith("-") ? modulo : opcao}". Os usos estão no começo de ferramentas/desempenho.mjs`);
  process.exitCode = !modulo ? listar() : modulo === "--painel" ? atualizarPainel() : opcao === "--antes" ? await guardarAntes(modulo) : opcao === "--conferir" ? await conferir(modulo) : opcao === "--aceitar" ? aceitar(modulo, resto[0], resto[1]) : opcao === "--aprovar" ? aprovar(modulo, resto[0], resto[1])
    : await medir(modulo, { completo: opcao === "--completo" || resto.includes("--completo"), contra: opcao === "--contra" ? resto[0] || "" : null });
} catch (e) {
  console.error(e instanceof Recado ? e.message : e);
  process.exitCode = 2;
}
for (const aviso of historico.avisos) console.error(aviso);
