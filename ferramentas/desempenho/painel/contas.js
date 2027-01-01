// Painel de desempenho: as contas e as frases. Não toca na página, e é testado em tests/js/desempenho-painel.test.mjs
// O original fica em ferramentas/desempenho/painel/. A cópia junto dos dados é refeita a cada medição: não a edite.
(function (root) {
  "use strict";
  const VARIACAO = 0.05; // o saldo do mesmo código contra ele mesmo oscilou até aqui
  const MARGEM = 0.2; // a de uma ação
  const ZERO = "marco-zero";
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

  const numero = (v) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(v) < 1 ? 3 : Math.abs(v) < 100 ? 1 : 0 });
  const porcento = (r) => Math.round(Math.abs(r - 1) * 100);
  // "31 dez, 14:05", no horário em que foi medido; o ano só quando não é o de agora
  function data(iso, agora = new Date()) {
    const [, ano, mes, dia, hora] = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d:\d\d))?/.exec(iso || "") || [];
    return ano ? `${Number(dia)} ${MESES[mes - 1]}${Number(ano) === agora.getFullYear() ? "" : ` ${ano}`}${hora ? `, ${hora}` : ""}` : "";
  }
  const valor = (v, unidade) => `${numero(v)} ${unidade}`;

  // r é agora ÷ antes: abaixo de 1, mais rápido
  function ritmo(r, margem = 0) {
    if (!porcento(r)) return { estado: "igual", texto: "igual" };
    const texto = `${porcento(r)}% mais ${r > 1 ? "lento" : "rápido"}`;
    return Math.abs(r - 1) <= margem ? { estado: "igual", texto: `${texto}, dentro da variação` } : { estado: r > 1 ? "perdeu" : "ganhou", texto };
  }

  // "Abrir um cartão ficou 66% mais lento", "… passou de 1 para 2 gravações"
  function frase(m, lado = "anterior") {
    const antes = m[lado];
    if (antes === null || antes === undefined) return `${m.nome}: medido pela primeira vez`;
    if (m.tipo === "tempo" && antes > 0) { const r = ritmo(m.agora / antes); return `${m.nome} ${r.texto === "igual" ? "não mudou" : `ficou ${r.texto}`}`; }
    return m.agora === antes ? `${m.nome}: ${valor(m.agora, m.unidade)}, sem mudar` : `${m.nome} passou de ${numero(antes)} para ${valor(m.agora, m.unidade)}`;
  }
  const quantidade = (m) => `${Number(m.n).toLocaleString("pt-BR")} ${m.volumeUnidade}`;

  /* ---- a tela de abertura ---- */
  const ORDEM = ["perdeu", "sem-veredito", "ganhou", "aceita", "igual", "marco-zero", "nunca"];
  const estadoDaRodada = (r) => (!r.ok ? "sem-veredito" : r.marcoZero ? "marco-zero" : r.resultado === "perdeu" && r.aceita ? "aceita" : r.resultado);

  // O que vai no selo de uma medição. Uma ação que piorou deixa "perdeu", mesmo com a média igual: aí, sem o número
  function selo(r) {
    const estado = estadoDaRodada(r), mudou = r.saldo.anterior, passou = Math.abs(mudou - 1) > VARIACAO;
    if (estado === "perdeu") return { estado, texto: passou && mudou > 1 ? `perdeu ${porcento(mudou)}%` : "perdeu" };
    if (estado === "ganhou") return { estado, texto: passou && mudou < 1 ? `ganhou ${porcento(mudou)}%` : "ganhou" };
    return { estado, texto: { aceita: "perda aceita", "sem-veredito": "sem veredito", "marco-zero": "só o marco zero" }[estado] || (porcento(mudou) && !passou ? "dentro da variação" : "igual") };
  }
  // O resultado grande: o saldo contra o marco zero
  function desdeOZero(r) {
    const { estado } = ritmo(r, VARIACAO);
    if (estado === "igual") return { estado, forte: "Igual", resto: " ao marco zero", apoio: porcento(r) ? `${Math.round(r * 100)} de 100 · dentro da variação` : null };
    return { estado, forte: `${porcento(r)}% mais ${r > 1 ? "lento" : "rápido"}`, resto: " que no marco zero", apoio: null };
  }

  // A linha do módulo: o marco zero em 100 e um ponto por medição com veredito. Um computador novo começa outro trecho.
  // comFora traz também as sem veredito, que o gráfico grande mostra fora da linha
  function linha(rodadas, zero, comFora = false) {
    const pontos = rodadas.length && !rodadas[0].marcoZero ? [{ id: ZERO, quando: zero || null, versao: null, indice: 100, estado: "marco-zero", maquina: rodadas[0].maquina }] : [];
    for (const r of rodadas) {
      if (!r.ok && !comFora) continue;
      pontos.push({ id: r.id, fora: !r.ok, quando: r.quando, versao: r.versao, indice: r.marcoZero ? 100 : r.saldo.marcoZero * 100, mudou: r.saldo.anterior, estado: estadoDaRodada(r), tracejado: !!r.saldo.incluiNaoMedidas, maquina: r.maquina, novoPiso: r.novoPiso || null, motivo: r.motivo || null, completo: r.completo });
    }
    return pontos;
  }

  function modulos(indice) {
    const nomes = new Map((indice.modulos || []).map((m) => [m.id, m.nome]));
    for (const r of indice.rodadas) if (!nomes.has(r.modulo)) nomes.set(r.modulo, r.nome);
    return [...nomes].map(([id, nome], ordem) => {
      const rodadas = indice.rodadas.filter((r) => r.modulo === id), ultima = rodadas.at(-1), boa = rodadas.findLast((r) => r.ok), completa = rodadas.findLast((r) => r.ok && r.completo);
      return {
        id, nome, ordem, estado: ultima ? estadoDaRodada(ultima) : "nunca", ultima: ultima || null, medicoes: rodadas.length, razao: boa && !boa.marcoZero ? boa.saldo.marcoZero : null,
        pontos: linha(rodadas, indice.marcoZero), saldo: boa && !boa.marcoZero ? ritmo(boa.saldo.marcoZero, VARIACAO) : null,
        mudou: ultima?.ok && ultima.saldo.anterior ? ritmo(ultima.saldo.anterior, VARIACAO) : null,
        pior: ultima?.ok && ultima.destaque ? { nome: ultima.destaque[0], texto: `${numero(ultima.destaque[2])} → ${valor(ultima.destaque[3], ultima.destaque[4])}` } : null,
        ateOnde: completa?.ateOndeVai || null, crescem: completa?.crescem || 0
      };
    }).sort((a, b) => ORDEM.indexOf(a.estado) - ORDEM.indexOf(b.estado) || (a.estado === "nunca" ? a.ordem - b.ordem : a.nome.localeCompare(b.nome, "pt-BR")));
  }

  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  // A frase do alto, em pedaços: { texto, forte }
  function resumo(lista) {
    const medidos = lista.filter((m) => m.saldo), conta = (e) => medidos.filter((m) => m.saldo.estado === e).length;
    if (!medidos.length) return [{ texto: lista.some((m) => m.medicoes) ? "Marco zero medido. A próxima medição mostra se houve ganho ou perda." : "Ainda não há medições." }];
    const partes = [];
    const por = (n, modulo, sozinho, fim) => { if (n) partes.push(partes.length ? [{ texto: sozinho, forte: true }] : [{ texto: modulo, forte: true }, { texto: fim }]); };
    const g = conta("ganhou"), p = conta("perdeu"), i = conta("igual");
    por(g, plural(g, "módulo ganhou", "módulos ganharam"), "", " desempenho");
    por(p, plural(p, "módulo perdeu", "módulos perderam"), plural(p, "perdeu", "perderam"), " desempenho");
    por(i, plural(i, "módulo está igual", "módulos estão iguais"), plural(i, "está igual", "estão iguais"), "");
    return [{ texto: "Desde o marco zero, " }, ...partes.flatMap((parte, k) => [...(k ? [{ texto: k === partes.length - 1 ? " e " : ", " }] : []), ...parte]), { texto: "." }];
  }

  /* ---- um módulo ---- */
  const chave = (m) => `${m.acao}/${m.tamanho}/${m.medida}`;

  // As medidas de uma rodada, separadas pelo que aconteceu. As maiores diferenças primeiro
  function separar(rodada, lado = "anterior") {
    const r = { perdas: [], ganhos: [], iguais: [], novas: [] }, onde = { piorou: "perdas", melhorou: "ganhos", igual: "iguais", "nao-comparavel": "novas" };
    for (const m of rodada.medidas) r[onde[m.veredito[lado]] || "novas"].push(m);
    const tamanho = (m) => (m[lado] > 0 ? Math.abs(Math.log(m.agora / m[lado])) : Infinity);
    for (const nome of ["perdas", "ganhos"]) r[nome].sort((a, b) => tamanho(b) - tamanho(a));
    return r;
  }
  // Iguais à medição anterior, mas abaixo do piso: pequenas perdas que se somaram
  const abaixoDoPiso = (rodada) => rodada.medidas.filter((m) => m.veredito.anterior !== "piorou" && m.veredito.referencia === "piorou");
  const limites = (rodada) => rodada.medidas.filter((m) => m.limite).map((m) => ({ m, uso: m.agora / m.limite })).sort((a, b) => b.uso - a.uso);

  // Cada ação como está hoje. O que só a medição completa mede vem da última delas, com a data
  function hoje(rodadas) {
    const boas = rodadas.filter((r) => r.qualidade.ok), ultima = boas.at(-1), completa = boas.findLast((r) => r.completo), vistas = new Map();
    for (const r of [ultima, completa]) for (const m of r?.medidas || []) if (!vistas.has(chave(m))) vistas.set(chave(m), { m, quando: r === ultima ? null : r.quando });
    return [...vistas.values()];
  }

  // Os passos da busca de "até onde vai": do volume médio, dobrando, até onde parou
  function passos(rodada, volume) {
    const v = rodada.ateOndeVai[volume], medio = rodada.medidas.find((m) => m.volume === volume && m.tamanho === "medio")?.n || v.n || v.parou?.com, lista = [];
    for (let n = medio; n && n <= v.n; n *= 2) lista.push({ n, bom: true });
    if (v.n && lista.at(-1)?.n !== v.n) lista.push({ n: v.n, bom: true });
    if (v.parou) lista.push({ n: v.parou.com, bom: false });
    return lista;
  }

  // O índice de uma medida em cada rodada, 100 no começo. Vem de agora ÷ referência, medidos juntos, vezes o índice que a
  // referência tinha. Sem referência (ação nova), segue a rodada anterior; sem ela, começa em 100
  function historicoDaMedida(rodadas, qual) {
    const indices = new Map([[ZERO, 100]]), pontos = [];
    let antes = null;
    for (const r of rodadas) {
      if (!r.qualidade.ok) continue;
      const m = r.medidas.find((x) => chave(x) === qual);
      if (!m) continue;
      const ref = r.lados.referencia, base = ref && indices.get(ref.marcoZero ? ref.rodada || ZERO : ref.rodada);
      const indice = m.referencia > 0 && base ? (m.agora / m.referencia) * base : m.anterior > 0 && antes ? (m.agora / m.anterior) * antes : 100;
      indices.set(r.id, indice);
      antes = indice;
      pontos.push({ id: r.id, quando: r.quando, versao: r.codigo.versao, indice, valor: m.agora, unidade: m.unidade, estado: { piorou: "perdeu", melhorou: "ganhou" }[m.veredito.anterior] || "igual", maquina: r.maquina.id, tracejado: !!r.saldo.incluiNaoMedidas });
    }
    return pontos;
  }

  // De uma rodada (ou do marco zero) para outra
  function comparar(rodadas, deId, paraId) {
    const para = rodadas.find((r) => r.id === paraId), de = rodadas.find((r) => r.id === deId) || null;
    if (!para || (!de && deId !== ZERO)) return null;
    const ehZero = (l) => l && l.marcoZero && !l.rodada, lado = ["anterior", "referencia"].find((l) => (deId === ZERO ? ehZero(para.lados[l]) : para.lados[l]?.rodada === deId));
    const outraMaquina = !!de && de.maquina.id !== para.maquina.id, r = { junto: !!lado, outraMaquina, perdas: [], ganhos: [], iguais: [], novas: [], sumiram: [] };
    for (const m of para.medidas) {
      const velha = de?.medidas.find((x) => chave(x) === chave(m));
      if (lado) { const v = m.veredito[lado]; r[{ piorou: "perdas", melhorou: "ganhos", igual: "iguais" }[v] || "novas"].push({ m, de: m[lado], para: m.agora, razao: m[lado] > 0 ? m.agora / m[lado] : null }); continue; }
      if (!velha && de) { r.novas.push({ m, de: null, para: m.agora, razao: null }); continue; }
      if (m.tipo !== "tempo") { // não varia com o computador: o valor direto
        const antes = velha ? velha.agora : m.referencia;
        r[antes === m.agora || antes === null ? "iguais" : m.agora > antes ? "perdas" : "ganhos"].push({ m, de: antes, para: m.agora, razao: antes > 0 ? m.agora / antes : null });
        continue;
      }
      if (outraMaquina) continue;
      const h = historicoDaMedida(rodadas, chave(m)), a = deId === ZERO ? 100 : h.find((p) => p.id === deId)?.indice, b = h.find((p) => p.id === paraId)?.indice, razao = a && b ? b / a : null;
      const pior = m.sentido === "menor" ? razao > 1 : razao < 1;
      r[razao === null ? "novas" : Math.abs(razao - 1) <= MARGEM ? "iguais" : pior ? "perdas" : "ganhos"].push({ m, de: null, para: m.agora, razao });
    }
    for (const m of de?.medidas || []) if (!para.medidas.some((x) => chave(x) === chave(m))) r.sumiram.push({ m, de: m.agora, para: null, razao: null });
    return r;
  }

  root.PainelContas = { VARIACAO, MARGEM, ZERO, numero, porcento, data, valor, ritmo, frase, quantidade, estadoDaRodada, selo, desdeOZero, linha, hoje, passos, modulos, resumo, chave, separar, abaixoDoPiso, limites, historicoDaMedida, comparar };
})(typeof window === "undefined" ? globalThis : window);
