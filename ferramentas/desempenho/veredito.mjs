// As contas do desempenho: o valor do meio, as margens, o veredito de cada medida e o saldo do módulo.
// Não mede nem grava nada: quem mede é medir.mjs, e quem guarda é historico.mjs. Testes em tests/js/desempenho-veredito.test.mjs
export const FORMATO = 1;
export const PARES = 7;

// Quanto precisa mudar para deixar de ser "igual". As duas margens valem juntas. Mudar estes números exige a pessoa
export const MARGENS = {
  tempo: { relativa: 0.2, absoluta: 0.2, direcao: 6 / 7 }, // ms; a mesma direção em 6 de cada 7 pares
  contagem: { relativa: 0, absoluta: 0 },
  tamanho: { relativa: 0.02, absoluta: 0 },
  memoria: { relativa: 0.1, absoluta: 1 }, // MB
  sobras: { relativa: 0, absoluta: 0 }
};
export const REGUA_MAXIMA = 0.2; // variação da conta fixa que revela um computador ocupado

// O que o próprio comando mede, sem a ficha explicar: medida → [tipo, unidade]
export const PROPRIAS = { tempo: ["tempo", "ms"], memoria: ["memoria", "MB"], ouvintes: ["sobras", "ouvintes que sobraram"], relogios: ["sobras", "relógios que sobraram"], workers: ["sobras", "Workers que sobraram"] };
export const MEMORIA = (volume) => ({ id: `memoria-${volume}`, nome: "Memória com o módulo aberto", grupo: "memoria", volume });
export const FECHAR = (volume) => ({ id: "fechar", nome: "Abrir e fechar 20 vezes", grupo: "fechar", volume });

// Até quanto uma ação é confortável, em ms, só na conta do JavaScript
export const LIMITES = { gesto: 8, clique: 50, abrir: 500, salvar: 50, grande: 2000 };

export const meio = (lista) => {
  const s = [...lista].sort((a, b) => a - b), k = s.length >> 1;
  return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2;
};

// O meio de cada lado dá a diferença; os pares dizem se ela se repete
export function julgar(tipo, antes, agora, sentido = "menor") {
  const { relativa, absoluta, direcao } = MARGENS[tipo], a = meio(antes), dif = meio(agora) - a;
  if (Math.abs(dif) <= absoluta || Math.abs(dif) <= relativa * Math.abs(a)) return "igual";
  if (direcao && agora.filter((v, i) => Math.sign(v - antes[i]) === Math.sign(dif)).length < Math.round(direcao * agora.length)) return "igual";
  return dif > 0 === (sentido === "menor") ? "piorou" : "melhorou";
}

// Entre os processos, sem os dois extremos: um soluço sozinho não invalida a rodada inteira
export function variacaoDaRegua(valores) {
  const s = [...valores].sort((a, b) => a - b), corte = Math.floor(s.length / 10) || (s.length > 4 ? 1 : 0), util = s.slice(corte, s.length - corte);
  return util.at(-1) / util[0] - 1;
}

// O par em que a conta fixa mais se afastou do normal da rodada: é o que vale refazer. Só a régua decide, nunca o resultado das ações
export function parMaisPerturbado(reguasPorPar) {
  const normal = meio(reguasPorPar.flat()), desvio = reguasPorPar.map((par) => Math.max(...par.map((r) => Math.abs(r / normal - 1))));
  return desvio.indexOf(Math.max(...desvio));
}

// chave = "ação/tamanho/medida". Devolve o que é preciso saber para mostrar e julgar aquela medida
export function definir(ficha, acoes, chave) {
  const [id, tamanho, medida] = chave.split("/"), nomes = Object.keys(ficha.volumes);
  const acao = acoes.find((a) => a.id === id) || [FECHAR(nomes[0]), ...nomes.map(MEMORIA)].find((a) => a.id === id), volume = ficha.volumes[acao.volume];
  const tipo = PROPRIAS[medida]?.[0] || (ficha.tamanhos?.[medida] ? "tamanho" : ficha.contagens?.[medida] ? "contagem" : null);
  if (!tipo) throw new Error(`A ficha não diz o que é "${medida}" (ação ${id}). Ponha em contagens ou em tamanhos.`);
  return {
    acao: id, nome: acao.nome, grupo: acao.grupo, volume: acao.volume, tamanho, n: volume[tamanho], volumeUnidade: volume.unidade,
    medida, tipo, unidade: PROPRIAS[medida]?.[1] || ficha.tamanhos?.[medida] || ficha.contagens[medida], sentido: acao.sentido || "menor",
    limite: tipo === "tempo" ? LIMITES[acao.tipo] ?? null : null
  };
}

// leituras: { agora: [{ valores: { chave: número } }…], anterior, referencia }, na ordem em que foram medidas.
// Uma medida que falta em um dos lados não é comparável: a ação não existia, ou mudou de nome
export function comparar(ficha, acoes, leituras) {
  const serie = (lado, chave) => {
    const s = (leituras[lado] || []).map((l) => l.valores[chave]);
    return s.length && s.every(Number.isFinite) ? s : null;
  };
  return Object.keys(leituras.agora[0].valores).map((chave) => {
    const d = definir(ficha, acoes, chave), agora = serie("agora", chave), r = { ...d, agora: null, anterior: null, referencia: null, pares: null, veredito: {} };
    if (!agora) throw new Error(`"${d.nome}" não foi medida em todas as repetições.`);
    r.agora = meio(agora);
    for (const lado of ["anterior", "referencia"]) {
      const antes = serie(lado, chave);
      if (antes) r[lado] = meio(antes);
      r.veredito[lado] = antes ? julgar(d.tipo, antes, agora, d.sentido) : "nao-comparavel";
      if (antes && lado === "anterior" && d.tipo === "tempo") r.pares = agora.map((v, i) => v / antes[i]);
    }
    return r;
  });
}

// O código é o mesmo naquele lado: qualquer diferença é só variação
export function igualar(medidas, lado) {
  for (const m of medidas) if (m.veredito[lado] !== "nao-comparavel") m.veredito[lado] = "igual";
  return medidas;
}

export const mudancasDeTempo = (medidas) => medidas.filter((m) => m.tipo === "tempo" && Object.values(m.veredito).some((v) => v === "piorou" || v === "melhorou"));

// A segunda medição só das que mudaram: a piora ou o ganho que não se repete vira "igual"
export function confirmar(medidas, segunda) {
  const nova = new Map(segunda.map((m) => [`${m.acao}/${m.tamanho}/${m.medida}`, m]));
  for (const m of mudancasDeTempo(medidas)) {
    const outra = nova.get(`${m.acao}/${m.tamanho}/${m.medida}`);
    m.confirmado = false;
    for (const lado of ["anterior", "referencia"]) {
      if (m.veredito[lado] !== "piorou" && m.veredito[lado] !== "melhorou") continue;
      if (outra?.veredito[lado] === m.veredito[lado]) m.confirmado = true;
      else m.veredito[lado] = "igual";
    }
  }
  return medidas;
}

// O ganho ou a perda média de tempo (média geométrica de agora ÷ antes). Abaixo de 1, mais rápido. Nulo sem nada a comparar
export function saldo(medidas, lado) {
  const razoes = medidas.filter((m) => m.tipo === "tempo" && m[lado] > 0 && m.agora > 0).map((m) => (m.sentido === "menor" ? m.agora / m[lado] : m[lado] / m.agora));
  return razoes.length ? Math.exp(razoes.reduce((s, r) => s + Math.log(r), 0) / razoes.length) : null;
}

// Do médio ao grande: se o tempo cresceu mais que o dobro do que a quantidade cresceu, a ação vai travar com muito conteúdo.
// É um aviso, e não entra no veredito: vale mesmo que nada tenha piorado
export const CRESCE_DEMAIS = 2;
export function marcarCrescimento(medidas) {
  for (const g of medidas.filter((m) => m.tamanho === "grande" && m.tipo === "tempo")) {
    const m = medidas.find((x) => x.acao === g.acao && x.tamanho === "medio" && x.tipo === "tempo");
    if (!m?.agora) continue;
    g.crescimento = { quantidade: g.n / m.n, tempo: g.agora / m.agora };
    g.cresceDemais = g.agora >= 1 && g.crescimento.tempo > CRESCE_DEMAIS * g.crescimento.quantidade;
  }
  return medidas;
}

// Há ganho sobre a referência, e nenhuma perda: a pessoa pode aprovar um piso novo
export const pisoNovo = (medidas) => medidas.some((m) => m.veredito.referencia === "melhorou") && !medidas.some((m) => m.veredito.referencia === "piorou");

// Uma medida que piorou basta: ganho em uma não apaga perda em outra
export function resultado(medidas, ok = true) {
  if (!ok) return "sem-veredito";
  const todos = medidas.flatMap((m) => Object.values(m.veredito));
  return todos.includes("piorou") ? "perdeu" : todos.includes("melhorou") ? "ganhou" : "igual";
}
export const pioras = (medidas) => medidas.filter((m) => Object.values(m.veredito).includes("piorou"));

// As que estão mais perto do limite de conforto, ou já passaram dele: as candidatas à próxima melhora
export const maisPertoDoLimite = (medidas, quantas = 3) => medidas.filter((m) => m.limite).sort((a, b) => b.agora / b.limite - a.agora / a.limite).slice(0, quantas);
