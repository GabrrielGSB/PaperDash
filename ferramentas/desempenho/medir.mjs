// Um lado de uma medição, em um processo só dele: abre o módulo de uma cópia do código, mede cada ação e escreve os números.
// Quem chama é ferramentas/desempenho.mjs, que compara os lados. Sozinho:
//   node ferramentas/desempenho/medir.mjs <pasta do código> <medidor> '{"tamanhos":["medio"]}'
// Opções: tamanhos; so (["ação/tamanho"], só essas); memoria (true, com as sobras ao fechar); limite (true, só o "até onde vai").
// Tudo o que o medidor exporta pode ser assíncrono, e só o tempo de `fazer` é contado.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { FECHAR, LIMITES, MEMORIA, meio } from "./veredito.mjs";

setFlagsFromString("--expose-gc");
setFlagsFromString("--no-flush-bytecode"); // jogar fora o código parado, no meio da medição, dava memória negativa
const limparMemoria = runInNewContext("gc");
const AQUECER = 5, AMOSTRAS = 15, BLOCO = 5; // ms que cada amostra de uma ação curta soma

// Uma conta fixa, que não usa o app: se ela mudar de um processo para outro, foi o computador
function regua() {
  const uma = () => {
    const t = performance.now(), m = new Map();
    let x = 0;
    for (let i = 0; i < 100000; i++) { m.set(i % 5000, x); x = (x * 31 + i) % 1000003; }
    JSON.stringify([...m]);
    return performance.now() - t;
  };
  for (let i = 0; i < AQUECER; i++) uma();
  return meio(Array.from({ length: AMOSTRAS }, uma));
}

// Só a ação conta; o preparo (antes) e o conserto (voltar) ficam fora do tempo
async function fazer(acao, m, i) {
  await acao.antes?.(m, i);
  try {
    const t = performance.now(), r = acao.fazer(m, i);
    if (r?.then) await r;
    return performance.now() - t;
  } finally { await acao.voltar?.(m, i); } // mesmo se falhou: a próxima ação precisa do módulo inteiro
}

async function tempo(acao, m) {
  let i = 1;
  const uns = [];
  for (let k = 0; k < AQUECER && !(uns[k - 1] > (k > 1 ? 40 : 200)); k++) uns.push(await fazer(acao, m, i++)); // uma ação demorada já esquentou
  const um = meio(uns), amostras = um > 200 ? 3 : um > 40 ? 7 : AMOSTRAS, vezes = Math.min(2000, Math.max(1, Math.ceil(BLOCO / Math.max(um, 0.001)))), lidas = [];
  for (let k = 0; k < amostras; k++) {
    let soma = 0;
    for (let v = 0; v < vezes; v++) soma += await fazer(acao, m, i++);
    lidas.push(soma / vezes);
  }
  return meio(lidas);
}

// Uma vez só, antes de medir: a ação aconteceu mesmo? E quanto ela refez e gravou?
async function contar(acao, m, contas) {
  m.contando = true;
  await acao.antes?.(m, 0);
  let antes, depois;
  try {
    antes = { ...await contas?.(m) };
    await acao.fazer(m, 0);
    depois = { ...await contas?.(m) };
    await acao.conferir(m);
  } finally {
    await acao.voltar?.(m, 0);
    m.contando = false;
  }
  return Object.fromEntries((acao.contar || []).map((nome) => [nome, depois[nome] - antes[nome]]));
}

// A memória que o JavaScript ainda usa, depois de limpar até ela parar de cair três vezes seguidas: o que a função anterior
// segurava pode demorar umas voltas para ser solto
async function memoria() {
  let menor = Infinity;
  for (let i = 0, paradas = 0; i < 40 && paradas < 3; i++) {
    await new Promise((r) => setTimeout(r, 5));
    limparMemoria();
    const usada = process.memoryUsage().heapUsed / 2 ** 20;
    paradas = menor - usada < 0.01 ? paradas + 1 : 0;
    menor = Math.min(menor, usada);
  }
  return menor;
}
async function comEleAberto(volume) {
  const antes = await memoria(), m = await preparar(volume, ficha.volumes[volume].grande), depois = await memoria();
  await fechar?.(m);
  return depois - antes;
}

// A memória com o volume grande aberto, e o que sobra ao abrir e fechar. Antes dos tempos, com o processo ainda limpo
async function medirMemoria() {
  const volumes = Object.keys(ficha.volumes);
  if (!ficha.naoSeAplica?.memoria) await comEleAberto(volumes[0]); // a primeira vez carrega o que depois é reaproveitado: não conta
  for (const volume of ficha.naoSeAplica?.memoria ? [] : volumes) saida.valores[`${MEMORIA(volume).id}/grande/memoria`] = await comEleAberto(volume);
  if (!ciclo || ficha.naoSeAplica?.fechar) return;
  const m = await preparar(volumes[0], ficha.volumes[volumes[0]].medio), vezes = async (n) => { for (let i = 0; i < n; i++) await ciclo(m); return { ...await sobras?.(m), memoria: await memoria() }; };
  const cinco = await vezes(5), vinte = await vezes(15); // as primeiras montam o que fica guardado de propósito
  for (const nome of Object.keys(vinte)) saida.valores[`${FECHAR().id}/medio/${nome}`] = vinte[nome] - cinco[nome];
  await fechar?.(m);
}

// Começa pelo pequeno e, do médio em diante, dobra a quantidade, até uma ação passar do limite dela, de 10 segundos ou de 1,5 GB de memória
async function ateOndeVai() {
  const r = {};
  for (const [volume, v] of Object.entries(ficha.volumes)) {
    const daqui = acoes.filter((a) => a.volume === volume && a.fazer);
    for (let n = v.pequeno, parou = null; !parou && n <= v.extremo; n = n < v.medio ? v.medio : n < v.extremo ? Math.min(n * 2, v.extremo) : Infinity) {
      const m = await preparar(volume, n);
      for (const acao of daqui) {
        const limite = Math.min(LIMITES[acao.tipo] ?? 10000, 10000), lidas = [];
        // Passou? Mede mais vezes antes de parar: um soluço do computador cortaria o resultado pela metade
        for (let i = 0, fim = 5; i < fim && !(i > 2 && meio(lidas) > 1000); i++) { lidas.push(await fazer(acao, m, i)); if (i === 4 && meio(lidas) > limite) fim = 15; }
        await acao.fim?.(m);
        if (meio(lidas) > limite) { parou = { acao: acao.id, nome: acao.nome, com: n, ms: meio(lidas), limite }; break; }
      }
      const usada = parou ? 0 : await memoria();
      if (usada > 1536) parou = { acao: null, nome: "a memória", com: n, mb: usada, limite: 1536 };
      await fechar?.(m);
      r[volume] = { n: parou ? r[volume]?.n ?? 0 : n, unidade: v.unidade, parou };
    }
  }
  return r;
}

const [raiz, medidor, texto = "{}"] = process.argv.slice(2), { tamanhos = ["pequeno", "medio"], so = null, memoria: comMemoria = false, limite = false } = JSON.parse(texto);
const { ficha, acoes, preparar, contas, fechar, ciclo, sobras } = await import(pathToFileURL(join(raiz, medidor)).href);
if (limite) { process.stdout.write(JSON.stringify(await ateOndeVai())); process.exit(0); }
const saida = { regua: 0, valores: {}, falhas: {} }, comeco = regua();
if (comMemoria) await medirMemoria();

for (const volume of Object.keys(ficha.volumes)) for (const tamanho of tamanhos) {
  const daqui = acoes.filter((a) => a.volume === volume && (!a.tamanhos || a.tamanhos.includes(tamanho)) && (!so || so.includes(`${a.id}/${tamanho}`)));
  if (!daqui.length) continue;
  const m = await preparar(volume, ficha.volumes[volume][tamanho]);
  for (const acao of daqui) {
    const chave = `${acao.id}/${tamanho}`;
    try {
      if (acao.valor) { for (const [nome, v] of Object.entries(await acao.valor(m))) saida.valores[`${chave}/${nome}`] = v; continue; }
      const contagens = await contar(acao, m, contas);
      saida.valores[`${chave}/tempo`] = await tempo(acao, m);
      for (const [nome, v] of Object.entries(contagens)) saida.valores[`${chave}/${nome}`] = v;
    } catch (e) { saida.falhas[chave] = e.stack?.split("\n").slice(0, 3).join(" ") || String(e); }
    try { await acao.fim?.(m); } catch (e) { saida.falhas[chave] ||= `ao terminar: ${e.message}`; }
  }
  await fechar?.(m);
}
saida.regua = (comeco + regua()) / 2;
process.stdout.write(JSON.stringify(saida));
