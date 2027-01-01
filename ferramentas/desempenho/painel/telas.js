// Painel de desempenho: as três telas (o histórico, um módulo e comparar), os endereços, o tema e o glossário.
// O original fica em ferramentas/desempenho/painel/. A cópia junto dos dados é refeita a cada medição: não a edite.
(function (root) {
  "use strict";
  const C = root.PainelContas, L = root.PainelLeitura, { pequeno, grande } = root.PainelGraficos;
  const { el, icone, selo, botao, faixa, vazio, comando, barra, medidor } = root.PainelPecas;
  const doc = root.document, MEDIR = (id) => `node ferramentas/desempenho.mjs ${id}`, GRUPOS = { abrir: "Abrir", acoes: "Ações", salvar: "Salvar", carregar: "Carregar", tamanho: "Tamanho", memoria: "Memória", fechar: "Fechar" };
  const TAMANHOS = { pequeno: "volume pequeno", medio: "volume médio", grande: "volume grande", extremo: "volume extremo" };
  let dados = null, vez = 0, entrou = false;

  const secao = (titulo, ...filhos) => el("section", { class: "cartao" }, titulo && el("h2", { class: "secao" }, titulo), ...filhos);
  const dobra = (titulo, conteudo, aberta) => el("details", { open: !!aberta }, el("summary", null, icone("abrir", 14), titulo), conteudo);
  const maiuscula = (t) => t[0].toUpperCase() + t.slice(1);
  const resultadoGrande = (razao, classe = "") => { const r = C.desdeOZero(razao); return el("p", { class: `resultado ${r.estado} ${classe}` }, icone(r.estado, 16), el("span", null, el("strong", null, r.forte), r.resto), r.apoio && el("small", null, r.apoio)); };

  /* ---- o histórico ---- */
  function cartao(m, i, compacto) {
    const u = m.ultima, s = C.selo(u), quando = `${C.data(u.quando)} · ${u.versao || "sem versão"} · ${m.medicoes} ${m.medicoes === 1 ? "medição" : "medições"}`;
    const pior = m.pior ? `A pior: ${m.pior.nome} (${m.pior.texto})` : u.ok ? "Nenhuma ação piorou" : "O computador estava ocupado. Meça de novo.", texto = m.estado === "aceita" ? `Aceita: ${u.motivo || "sem motivo"}` : pior;
    const resumo = m.razao === null ? "só o marco zero" : (({ forte, resto }) => `${forte.toLowerCase()}${resto}`)(C.desdeOZero(m.razao));
    return el("a", { class: `cartao modulo${entrou ? "" : " entra"}`, vars: { "--vez": Math.min(i, 8) }, href: `#modulo/${m.id}`, title: compacto ? `${m.nome}. ${texto}` : null, "aria-label": `${m.nome}: ${resumo}; última medição ${s.texto}; ${compacto ? `${texto}; ` : ""}${C.data(u.quando)}` },
      el("div", { class: "texto" },
        el("div", { class: "nome" }, el("h2", { title: m.nome }, m.nome), selo(s)),
        m.razao === null ? el("p", { class: "resultado igual" }, icone("marco-zero", 16), el("strong", null, "Só o marco zero")) : resultadoGrande(m.razao)),
      pequeno(m.pontos),
      el("div", { class: "pe" }, compacto ? null : el("p", { class: `pior${m.estado === "aceita" ? " aceita" : ""}`, title: texto }, texto),
        el("small", null, el("span", null, quando), m.crescem ? el("span", { class: "crescem" }, icone("cresce", 13), `${m.crescem} ${m.crescem === 1 ? "cresce" : "crescem"} rápido`) : null)));
  }

  function naoMedidos(lista) {
    if (!lista.length) return null;
    const caixa = el("div", { class: "pedido" }), botoes = lista.map((m, i) => el("button", { type: "button", class: "pilula", title: m.nome, "aria-expanded": "false", on: { click() {
      const abrir = botoes[i].getAttribute("aria-expanded") !== "true";
      botoes.forEach((b, k) => b.setAttribute("aria-expanded", String(abrir && k === i)));
      caixa.textContent = "";
      if (abrir) caixa.append(el("p", null, `Para medir ${m.nome}, peça ao chat do módulo. O comando é:`), comando(MEDIR(m.id)));
    } } }, icone("nunca", 12), el("span", null, m.nome)));
    return el("section", { class: "nao-medidos" }, el("h2", { class: "secao" }, `Ainda não medidos (${lista.length})`), el("p", null, "Só são medidos quando você pede. Não há nada de errado com eles."), el("div", { class: "pilulas" }, botoes), caixa);
  }

  function historico() {
    const { indice } = dados, lista = C.modulos(indice), medidos = lista.filter((m) => m.ultima), ultima = indice.rodadas.reduce((a, r) => (!a || r.quando > a.quando ? r : a), null), compacto = medidos.length > 8;
    const tela = el("main", null,
      (indice.avisos || []).length ? faixa("aviso", "alerta", indice.avisos.length === 1 ? indice.avisos[0] : dobra(`Não consegui ler ${indice.avisos.length} medições. As outras aparecem normalmente.`, el("ul", null, indice.avisos.map((a) => el("li", null, a))))) : null,
      !indice.marcoZero && medidos.some((m) => m.pontos[0]?.id === C.ZERO) ? faixa("aviso", "alerta", "O arquivo do marco zero não foi encontrado. O histórico começa na medição mais antiga.") : null,
      el("header", { class: "frase" }, el("h1", { tabindex: -1 }, C.resumo(lista).map((p) => (p.forte ? el("b", null, p.texto) : p.texto))), el("p", null, `Última medição: ${C.data(ultima.quando)} · ${medidos.length} de ${lista.length} módulos medidos`)),
      el("div", { class: `cartoes ${compacto ? "compactos" : `n${Math.min(4, medidos.length)}`}` }, medidos.map((m, i) => cartao(m, i, compacto))),
      naoMedidos(lista.filter((m) => !m.ultima)),
      el("p", { class: "nota" }, icone("info", 14), "Medição sem navegador: não mostra travadas de desenho ou de animação."));
    entrou = true;
    return tela;
  }

  /* ---- uma ação: antes, depois, a barra e a frase ---- */
  function linhaDeAcao({ m, de, para, razao }, tipo, { curto = false, extra = null } = {}) {
    const unidade = m.tipo === "tempo" || m.tipo === "memoria" || m.medida === "bytes" ? m.unidade : "", muda = razao ? C.porcento(razao) : 0;
    const frase = tipo === "novas" ? selo({ estado: "igual", texto: "nova" }) : tipo === "sumiram" ? selo({ estado: "igual", texto: "não medida mais" })
      : !razao ? (de === para ? "igual" : "") : m.tipo === "tempo" && m.sentido === "menor" ? C.ritmo(razao).texto : muda ? `${muda}% ${razao > 1 ? "a mais" : "a menos"}` : "igual";
    const valores = para === null ? C.valor(de, unidade).trim() : de === null || de === undefined ? C.valor(para, unidade).trim() : `${C.numero(de)} → ${C.valor(para, unidade).trim()}`;
    return el("div", { class: `acao ${tipo}` },
      el("div", { class: "qual" }, el("span", { title: m.nome }, m.nome), el("small", null, [curto ? null : TAMANHOS[m.tamanho], C.quantidade(m), m.tipo === "tempo" ? null : m.unidade].filter(Boolean).join(" · "), m.confirmado === false ? " · não se repetiu ao medir de novo" : ""), extra),
      el("span", { class: "mono valores" }, valores), razao ? barra(razao, tipo, m.sentido) : el("span"), el("span", { class: "quanto" }, frase));
  }

  // As medidas da mesma ação em vários volumes viram uma linha, a de maior diferença, e as outras abrem embaixo
  function agrupadas(itens, tipo, juntar) {
    const peso = (i) => (i.razao ? Math.abs(Math.log(i.razao)) : 0), grupos = new Map();
    for (const i of itens) { const k = juntar ? `${i.m.acao}/${i.m.medida}` : C.chave(i.m); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(i); }
    return [...grupos.values()].map((g) => {
      const [maior, ...resto] = g.sort((a, b) => peso(b) - peso(a));
      if (!resto.length) return linhaDeAcao(maior, tipo);
      const outras = el("div", { class: "outras", hidden: true }, resto.map((i) => linhaDeAcao(i, tipo)));
      const mais = el("button", { type: "button", class: "mais", "aria-expanded": "false", on: { click() { outras.hidden = !outras.hidden; mais.setAttribute("aria-expanded", String(!outras.hidden)); } } }, `+${resto.length} ${resto.length === 1 ? "volume" : "volumes"}`);
      return [linhaDeAcao(maior, tipo, { extra: mais }), outras];
    });
  }
  const LEGENDA = () => el("p", { class: "sentidos" }, icone("ganhou", 10), "mais rápido à esquerda", el("span", null, "·"), "mais lento à direita", icone("perdeu", 10));
  const listas = (r, juntar) => [["perdas", "Perderam", "perdeu"], ["ganhos", "Ganharam", "ganhou"]].map(([k, t, i]) => (r[k].length ? el("div", { class: "grupo", id: `grupo-${k}` }, el("h3", { class: i }, icone(i, 12), `${t} (${r[k].length})`), agrupadas(r[k], k, juntar)) : null));

  /* ---- um módulo ---- */
  const nomeDaRodada = (id) => { const r = dados.indice.rodadas.find((x) => x.id === id); return r ? `a medição de ${C.data(r.quando)}` : "uma medição que não está mais guardada"; };
  const comparadaCom = (l) => (!l ? "nada: é o marco zero do módulo" : l.antes ? "o código guardado antes da mudança" : l.marcoZero && !l.rodada ? "o marco zero" : nomeDaRodada(l.rodada));

  function medicao(linha, rodada, filtro, aberta) {
    const s = C.selo(linha), corpo = el("div", { class: "corpo" }), caixa = el("div", { class: "dobra" }, corpo), dentro = `medicao-${linha.id}`;
    const encher = () => {
      if (corpo.childNodes.length) return;
      if (!rodada) { corpo.append(el("p", { class: "apoio" }, "O arquivo desta medição não abriu.")); return; }
      const separadas = C.separar(rodada), item = (lado) => (m) => ({ m, de: m[lado], para: m.agora, razao: m[lado] > 0 ? m.agora / m[lado] : null }), r = Object.fromEntries(Object.entries(separadas).map(([k, l]) => [k, l.filter(filtro.serve).map(item("anterior"))])), abaixo = C.abaixoDoPiso(rodada).filter(filtro.serve).map(item("referencia"));
      if (!linha.ok) corpo.append(el("p", { class: "apoio" }, "O computador estava ocupado. Os números foram guardados, mas não valem como comparação."));
      if (linha.motivo) corpo.append(el("p", { class: "motivo" }, icone("aceita", 14), el("span", null, `Aceita: ${linha.motivo}`)));
      if (linha.novoPiso) corpo.append(el("p", { class: "motivo piso" }, icone("piso", 14), el("span", null, `Novo piso: ${linha.novoPiso}`)));
      if (linha.saldo.incluiNaoMedidas) corpo.append(el("p", { class: "apoio" }, "Inclui mudanças que não foram medidas no meio."));
      corpo.append(el("p", { class: "apoio" }, `Comparada com ${comparadaCom(rodada.lados.anterior)}.`));
      if (!r.perdas.length && !r.ganhos.length && !abaixo.length) corpo.append(el("p", { class: "apoio" }, r.iguais.length || r.novas.length ? "Nenhuma ação mudou além da margem." : "Nenhuma ação neste filtro.")); else corpo.append(LEGENDA());
      corpo.append(...listas(r, filtro.todos).filter(Boolean));
      if (abaixo.length) corpo.append(el("div", { class: "grupo" }, el("h3", { class: "perdeu" }, icone("perdeu", 12), `Abaixo do piso (${abaixo.length})`), el("p", { class: "apoio" }, "Iguais à medição anterior, mas piores que a referência: pequenas perdas que se somaram."), agrupadas(abaixo, "perdas", filtro.todos)));
      if (r.novas.length) corpo.append(dobra(`Novas (${r.novas.length})`, agrupadas(r.novas, "novas", filtro.todos)));
      if (r.iguais.length) corpo.append(dobra(`Iguais (${r.iguais.length})`, agrupadas(r.iguais, "iguais", filtro.todos)));
    };
    const abrir = (sim) => { if (sim) encher(); cabeca.setAttribute("aria-expanded", String(sim)); caixa.classList.toggle("aberta", sim); };
    const cabeca = el("button", { type: "button", class: "cabeca", "aria-expanded": "false", "aria-controls": dentro, on: { click: () => abrir(cabeca.getAttribute("aria-expanded") !== "true") } },
      icone("abrir", 14), el("span", { class: "quando" }, C.data(linha.quando)), el("span", { class: "mono versao" }, linha.versao || ""), selo(s), el("span", { class: "mono saldo" }, linha.ok ? `saldo ${Math.round((linha.marcoZero ? 1 : linha.saldo.marcoZero) * 100)}` : ""));
    caixa.setAttribute("id", dentro);
    if (aberta) abrir(true);
    return { no: el("li", { class: "medicao" }, cabeca, caixa), abrir, cabeca };
  }

  function graficoDoModulo(m, linhas, rodadas, aoAbrir) {
    const pontosDoModulo = C.linha(linhas, dados.indice.marcoZero, true).map((p) => ({ ...p, selo: p.id === C.ZERO ? null : C.selo(linhas.find((r) => r.id === p.id)) }));
    const acoes = new Map(rodadas.filter((r) => r.qualidade.ok).toReversed().flatMap((r) => r.medidas).filter((x) => x.tipo === "tempo").map((x) => [C.chave(x), `${x.nome} · ${C.quantidade(x)}`])), escolhidas = new Set();
    let emMs = false, todas = false;
    const onde = el("div"), controles = el("div", { class: "controles" }), numeros = el("div"), rotulo = el("span", null, "Módulo (saldo)");
    const segmentos = (nome, opcoes, atual, mudar) => el("div", { class: "segmentado", role: "group", "aria-label": nome }, opcoes.map(([v, t]) => el("button", { type: "button", "aria-pressed": String(v === atual), on: { click: () => mudar(v) } }, t)));
    const marcas = [...acoes].map(([k, nome]) => {
      const caixa = el("input", { type: "checkbox", on: { change() { if (caixa.checked) escolhidas.add(k); else escolhidas.delete(k); if (!escolhidas.size) emMs = false; desenhar(); } } });
      return [caixa, k, el("label", null, caixa, el("span", null, nome))];
    });
    const seletor = el("details", { class: "seletor", on: { keydown(e) { if (e.key === "Escape") { seletor.removeAttribute("open"); seletor.querySelector("summary").focus(); } } } }, el("summary", { class: "poco" }, rotulo, icone("abrir", 12)),
      el("div", { class: "lista" }, el("p", null, "Escolha até 4 ações, ou nenhuma para ver o saldo do módulo."), marcas.map(([, , l]) => l)));
    doc.addEventListener("pointerdown", (e) => { if (seletor.isConnected && !seletor.contains(e.target)) seletor.removeAttribute("open"); });

    function desenhar() {
      const linhasDoGrafico = escolhidas.size ? [...escolhidas].map((k) => ({ nome: acoes.get(k), pontos: C.historicoDaMedida(rodadas, k) })) : [{ nome: m.nome, pontos: pontosDoModulo, modulo: true }];
      const ids = new Set(linhasDoGrafico.flatMap((l) => l.pontos.map((p) => p.id))), ordem = [C.ZERO, ...linhas.map((r) => r.id)].filter((id) => ids.has(id)), visiveis = todas ? ordem : ordem.slice(-40);
      for (const l of linhasDoGrafico) l.pontos = l.pontos.filter((p) => visiveis.includes(p.id));
      const valores = linhasDoGrafico[0].pontos.filter((p) => !p.fora).map((p) => Math.round(p.indice)), titulo = escolhidas.size ? `Índice de ${escolhidas.size === 1 ? linhasDoGrafico[0].nome : `${escolhidas.size} ações`}` : `Saldo de ${m.nome} em ${valores.length} pontos: de ${valores[0]} a ${valores.at(-1)}`;
      for (const [caixa, k] of marcas) caixa.disabled = escolhidas.size >= 4 && !escolhidas.has(k);
      rotulo.textContent = escolhidas.size ? `${escolhidas.size} ${escolhidas.size === 1 ? "ação" : "ações"}` : "Módulo (saldo)";
      controles.textContent = "";
      controles.append(seletor, ...[escolhidas.size ? segmentos("Medida", [[false, "Índice"], [true, "Milissegundos"]], emMs, (v) => { emMs = v; desenhar(); }) : null, ordem.length > 40 ? segmentos("Período", [[false, "Últimas 40"], [true, "Todas"]], todas, (v) => { todas = v; desenhar(); }) : null].filter(Boolean));
      onde.textContent = "";
      if (emMs) onde.append(el("p", { class: "apoio aviso" }, "Dias diferentes não se comparam: use só como referência."));
      onde.append(...grande({ titulo, linhas: linhasDoGrafico, ordem: visiveis, emMs, margem: (escolhidas.size ? C.MARGEM : C.VARIACAO) * 100, aoAbrir }).filter(Boolean));
      numeros.textContent = "";
      const cabecalho = escolhidas.size ? ["Data", "Versão", "Ação", "Tempo", "Índice"] : ["Data", "Versão", "Resultado", "Desde a anterior", "Saldo"];
      const fileiras = escolhidas.size ? linhasDoGrafico.flatMap((l) => l.pontos.map((p) => [C.data(p.quando), p.versao, l.nome, C.valor(p.valor, p.unidade), Math.round(p.indice)]))
        : pontosDoModulo.filter((p) => visiveis.includes(p.id)).map((p) => [C.data(p.quando), p.versao || "—", p.selo?.texto || "marco zero", p.fora || !p.mudou ? "—" : C.ritmo(p.mudou).texto, p.fora ? "—" : Math.round(p.indice)]);
      numeros.append(dobra("Ver os números", el("div", { class: "rolavel" }, el("table", null, el("thead", null, el("tr", null, cabecalho.map((t) => el("th", { scope: "col" }, t)))), el("tbody", null, fileiras.map((f) => el("tr", null, f.map((t, i) => el("td", { "data-rotulo": cabecalho[i] }, t)))))))));
    }
    desenhar();
    return secao(null, controles, onde, numeros);
  }

  function aguenta(rodada) {
    if (!rodada) return secao("Até onde aguenta", el("p", { class: "apoio" }, "Só uma medição completa mostra isso."), comando(`${MEDIR(dados.aberto)} --completo`));
    return secao("Até onde aguenta", Object.entries(rodada.ateOndeVai).map(([volume, v]) => {
      const n = (x) => x.toLocaleString("pt-BR"), p = v.parou, medida = p && (p.ms ? ` (${C.numero(p.ms)} de ${p.limite} ms)` : p.mb ? ` (${C.numero(p.mb)} de ${p.limite} MB)` : "");
      return el("div", { class: "volume" }, el("p", null, el("b", null, `${maiuscula(v.unidade)}: `), v.n ? ["vai bem até ", el("b", null, n(v.n))] : "passa do limite já no volume médio"),
        el("ol", { class: "regua" }, C.passos(rodada, volume).map((x) => el("li", { class: x.bom ? "bom" : "ruim" }, icone(x.bom ? "visto" : "alerta", 12), el("span", { class: "mono" }, n(x.n))))),
        el("p", { class: "apoio" }, p ? `Com ${n(p.com)}, ${p.acao ? `“${p.nome}”` : p.nome} passa do limite${medida}.` : `Vai bem até ${n(v.n)} ${v.unidade}, o máximo testado.`));
    }));
  }
  function crescem(rodada) {
    const lista = (rodada?.medidas || []).filter((m) => m.cresceDemais);
    if (!lista.length) return null;
    return el("section", { class: "cartao crescem-rapido" }, el("h2", { class: "secao" }, icone("cresce", 14), "Crescem rápido demais"), el("p", { class: "apoio" }, "Não é uma piora: hoje ainda podem estar no limite, mas ficam lentas depressa quando os dados aumentam."),
      el("ul", null, lista.map((m) => el("li", null, el("span", null, m.nome), el("small", null, `${C.numero(m.crescimento.quantidade)}× mais ${m.volumeUnidade} → ${Math.round(m.crescimento.tempo)}× mais tempo`)))));
  }

  function modulo(m, { rodadas, falhas }) {
    const linhas = dados.indice.rodadas.filter((r) => r.modulo === m.id), boas = rodadas.filter((r) => r.qualidade.ok), ultima = boas.at(-1), completa = boas.findLast((r) => r.completo), estado = { grupo: "", volume: "" };
    const volumes = new Map(rodadas.flatMap((r) => r.medidas).map((x) => [`${x.volume}/${x.tamanho}`, `${C.quantidade(x)}`])), grupos = new Set(rodadas.flatMap((r) => r.medidas).map((x) => x.grupo));
    const onde = el("div", { class: "colunas" }), botoes = [["", "Todos"], ...Object.entries(GRUPOS).filter(([g]) => grupos.has(g))].map(([g, t]) => el("button", { type: "button", class: "pilula", "data-grupo": g, on: { click: () => { estado.grupo = g; filtrar(); } } }, t));
    const escolha = el("select", { class: "poco", "aria-label": "Volume", on: { change: () => { estado.volume = escolha.value; filtrar(); } } }, el("option", { value: "" }, "Todos os volumes"), [...volumes].map(([v, t]) => el("option", { value: v }, t)));
    let itens = new Map(), mostrar = 20;

    function filtrar() {
      const serve = (x) => (!estado.grupo || x.grupo === estado.grupo) && (!estado.volume || `${x.volume}/${x.tamanho}` === estado.volume), filtro = { serve, todos: !estado.volume };
      for (const b of botoes) b.setAttribute("aria-pressed", String(b.getAttribute("data-grupo") === estado.grupo));
      const deHoje = C.hoje(rodadas).filter((x) => serve(x.m)), comLimite = deHoje.filter((x) => x.m.limite).sort((a, b) => b.m.agora / b.m.limite - a.m.agora / a.m.limite);
      const item = ({ m: x, quando }) => el("li", null, el("span", null, x.nome), el("small", null, `${C.quantidade(x)}${quando ? ` · medido em ${C.data(quando)}` : ""}`), medidor(x));
      const limpar = () => botao("Limpar filtro", () => { Object.assign(estado, { grupo: "", volume: "" }); escolha.value = ""; filtrar(); });
      const novas = linhas.toReversed().slice(0, mostrar).map((l, i) => [l.id, medicao(l, rodadas.find((r) => r.id === l.id), filtro, i === 0)]);
      itens = new Map(novas);
      onde.textContent = "";
      onde.append(
        secao("Medições", el("ol", { class: "medicoes" }, novas.map(([, x]) => x.no)), linhas.length > mostrar ? botao("Mostrar mais", () => { mostrar += 20; filtrar(); }) : null),
        el("div", { class: "lateral" },
          secao("Como está hoje?", comLimite.length ? [el("p", { class: "apoio" }, "As 3 mais perto do limite são boas candidatas a melhorar."), el("ul", { class: "hoje" }, comLimite.slice(0, 3).map(item)), comLimite.length > 3 ? dobra(`Ver todas (${comLimite.length})`, el("ul", { class: "hoje" }, comLimite.slice(3).map(item))) : null] : [el("p", { class: "apoio" }, deHoje.length ? "Nada com limite neste filtro." : "Nenhuma ação neste filtro."), estado.grupo || estado.volume ? limpar() : null]),
          aguenta(completa), crescem(completa)));
    }
    filtrar();
    const aoAbrir = (id) => { if (id === C.ZERO) return; if (!itens.has(id)) { mostrar = linhas.length; filtrar(); } const x = itens.get(id); x.abrir(true); x.cabeca.scrollIntoView({ block: "center" }); x.cabeca.focus({ preventScroll: true }); };
    const maq = ultima?.maquina, detalhes = ultima && [["Versão", ultima.codigo.versao], ["Commit", ultima.codigo.commit], ["Mudança sem commit", ultima.codigo.semCommit ? "sim" : "não"], ["Computador", `${maq.cpu}, ${maq.nucleos} núcleos, ${C.numero(maq.memoriaGB)} GB, Node ${maq.node}, ${maq.energia}`], ["Comparada com", comparadaCom(ultima.lados.anterior)], ["Pares refeitos", ultima.qualidade.refeitos ?? "—"], ...(ultima.avisos || []).map((a) => ["Aviso", a])];
    return el("main", null,
      falhas.length ? faixa("aviso", "alerta", falhas.map((f) => el("p", null, f.motivo === "formato-novo" ? `${f.id} foi gravada por uma versão mais nova do medidor.` : `Não consegui ler 1 medição: ${f.id}. As outras aparecem normalmente.`))) : null,
      m.razao === null && m.estado === "marco-zero" ? faixa("info", "marco-zero", "Marco zero medido. A próxima medição mostra se houve ganho ou perda.") : null,
      el("header", { class: "do-modulo" }, el("div", null, el("div", { class: "nome" }, el("h1", { tabindex: -1 }, m.nome), selo(C.selo(m.ultima))), m.razao === null ? null : resultadoGrande(m.razao)), el("a", { class: "poco", href: `#comparar/${m.id}` }, icone("trocar", 14), "Comparar medições")),
      graficoDoModulo(m, linhas, rodadas, aoAbrir),
      el("div", { class: "filtros" }, el("div", { class: "pilulas", role: "group", "aria-label": "Grupo" }, botoes), escolha),
      onde,
      ultima ? secao("Não medido aqui", el("ul", { class: "fora" }, (ultima.naoMede || []).map((t) => el("li", null, icone("nunca", 12), t)))) : null,
      ultima ? el("section", { class: "cartao" }, dobra("Detalhes da última medição", el("dl", null, detalhes.flatMap(([k, v]) => [el("dt", null, k), el("dd", null, v ?? "—")])))) : null);
  }

  /* ---- comparar ---- */
  function comparar(m, { rodadas }) {
    const boas = rodadas.filter((r) => r.qualidade.ok), linhas = dados.indice.rodadas, temZero = boas.length && !boas[0].marcoZero, saldoDe = (r) => Math.round((r.marcoZero ? 1 : r.saldo.marcoZero) * 100);
    const topo = el("header", { class: "do-modulo" }, el("h1", { tabindex: -1 }, `Comparar medições · ${m.nome}`));
    if (boas.length + (temZero ? 1 : 0) < 2) return el("main", null, topo, vazio("trocar", "Falta uma medição", "Para comparar são precisas duas medições.", comando(MEDIR(m.id))));
    const opcoes = [...(temZero ? [[C.ZERO, `Marco zero · ${C.data(dados.indice.marcoZero) || "sem data"} · saldo 100`]] : []), ...boas.map((r) => [r.id, `${r.marcoZero ? "Marco zero · " : ""}${C.data(r.quando)} · ${r.codigo.versao} · saldo ${saldoDe(r)}`])];
    const lista = (nome) => el("select", { class: "poco", "aria-label": nome, on: { change: () => mostrar() } }, opcoes.map(([v, t]) => el("option", { value: v }, t))), de = lista("De"), para = lista("Para"), onde = el("div", { class: "comparacao" });
    de.value = opcoes[0][0];
    para.value = opcoes.at(-1)[0];

    function mostrar() {
      onde.textContent = "";
      if (de.value === para.value) { onde.append(el("p", { class: "cartao apoio" }, "Escolha duas medições diferentes.")); return; }
      // As contas andam para a frente: de trás para a frente, compara na ordem certa e inverte
      const posicao = (v) => opcoes.findIndex(([id]) => id === v), invertida = posicao(de.value) > posicao(para.value), r = C.comparar(boas, invertida ? para.value : de.value, invertida ? de.value : para.value);
      if (invertida) {
        const virar = (i) => ({ ...i, de: i.para, para: i.de, razao: i.razao ? 1 / i.razao : null });
        [r.perdas, r.ganhos] = [r.ganhos.map(virar), r.perdas.map(virar)];
        r.iguais = r.iguais.map(virar);
        [r.novas, r.sumiram] = [r.sumiram.map(virar), r.novas.map(virar)];
      }
      const maisAntiga = invertida ? para.value : de.value, ehUltima = (invertida ? de.value : para.value) === boas.at(-1).id, bloco = (k, i, n, um, varios) => el("button", { type: "button", class: `bloco ${i}`, on: { click: () => doc.getElementById(`grupo-${k}`)?.scrollIntoView({ block: "start" }) } }, icone(i, 16), el("b", null, n), el("span", null, n === 1 ? um : varios));
      onde.append(
        r.outraMaquina ? faixa("aviso", "alerta", "Medidas em computadores diferentes: o tempo não se compara. Aparecem só contagens e tamanho.") : "",
        el("div", { class: "cartao medidas-juntas" }, r.junto ? [el("span", { class: "selo ganhou" }, icone("elos", 12), "medido junto"), el("p", { class: "apoio" }, "As duas foram medidas lado a lado.")] : [el("span", { class: "selo aviso" }, icone("aproximado", 12), "estimado"), el("p", { class: "apoio" }, "Estas duas não foram medidas lado a lado; a diferença é uma estimativa."), maisAntiga !== C.ZERO && ehUltima ? comando(`${MEDIR(m.id)} --contra ${maisAntiga}`) : null]),
        el("div", { class: "blocos" }, bloco("perdas", "perdeu", r.perdas.length, "perdeu", "perderam"), bloco("ganhos", "ganhou", r.ganhos.length, "ganhou", "ganharam"), bloco("iguais", "igual", r.iguais.length, "igual", "iguais")),
        el("div", { class: "cartao" }, LEGENDA(), ...listas(r, true).filter(Boolean),
          r.novas.length + r.sumiram.length ? el("div", { class: "grupo" }, el("h3", null, `Novas ou não medidas mais (${r.novas.length + r.sumiram.length})`), agrupadas(r.novas, "novas", true), agrupadas(r.sumiram, "sumiram", true)) : "",
          el("div", { id: "grupo-iguais" }, dobra(`Iguais (${r.iguais.length})`, agrupadas(r.iguais, "iguais", true)))));
    }
    mostrar();
    return el("main", null, topo, el("section", { class: "cartao escolha" }, el("label", null, "De", de), el("button", { type: "button", class: "poco quadrado", "aria-label": "Trocar as duas", title: "Trocar as duas", on: { click: () => { [de.value, para.value] = [para.value, de.value]; mostrar(); } } }, icone("trocar", 16)), el("label", null, "Para", para)), onde);
  }

  /* ---- o glossário e o tema ---- */
  const TERMOS = [["Marco zero", "o ponto 100, de onde tudo é contado: o código como estava em 31/12/2026."], ["Saldo", "a média de tempo das ações contra o marco zero; 80 é 20% mais rápido."], ["Referência (piso)", "a medição aprovada que serve de comparação; só avança quando você aprova."], ["Margem", "o quanto uma ação precisa mudar para contar: 20% no tempo. No saldo, até 5% é variação."], ["Sem veredito", "o computador estava ocupado; a medição foi guardada, mas não vale como comparação."], ["Contagem", "quantas vezes algo aconteceu, como cartões desenhados; não depende do computador."], ["Volume", "a quantidade de dados usada na medição, como 200 cartões."]];
  const ESTADOS = [["ganhou", "ganhou"], ["perdeu", "perdeu"], ["aceita", "perda aceita"], ["igual", "igual"], ["marco-zero", "só o marco zero"], ["sem-veredito", "sem veredito"], ["nunca", "nunca medido"], ["cresce", "cresce rápido"]];
  function glossario(volta) {
    const fechar = () => janela.close(), janela = el("dialog", { class: "glossario", "aria-label": "Glossário", on: { click: (e) => { if (e.target === janela) fechar(); }, close: () => { janela.remove(); volta.focus(); } } },
      el("div", null, el("button", { type: "button", class: "fechar", "aria-label": "Fechar", on: { click: fechar } }, icone("fechar", 18)), el("h2", null, "Glossário"), el("dl", null, TERMOS.flatMap(([t, d]) => [el("dt", null, t), el("dd", null, d)])), el("h3", { class: "secao" }, "As marcas"), el("div", { class: "pilulas" }, ESTADOS.map(([estado, texto]) => selo({ estado, texto })))));
    doc.body.append(janela);
    janela.showModal();
  }
  const temaAtual = () => doc.documentElement.getAttribute("data-tema") || "claro";
  function trocarTema(b) {
    const novo = temaAtual() === "escuro" ? "claro" : "escuro";
    doc.documentElement.setAttribute("data-tema", novo);
    try { root.localStorage.setItem("paperdash-painel-tema", novo); } catch (_) { /* sem armazenamento: vale até fechar */ }
    vestirTema(b);
  }
  function vestirTema(b) {
    const nome = `Usar tema ${temaAtual() === "escuro" ? "claro" : "escuro"}`;
    b.textContent = "";
    b.append(icone(temaAtual() === "escuro" ? "sol" : "lua", 18));
    b.setAttribute("aria-label", nome);
    b.setAttribute("title", nome);
  }
  function barraDoTopo(volta) {
    const tema = el("button", { type: "button", class: "poco quadrado", on: { click: () => trocarTema(tema) } });
    vestirTema(tema);
    const ajuda = el("button", { type: "button", class: "poco abre-glossario", "aria-label": "Glossário", on: { click: () => glossario(ajuda) } }, el("span", { class: "largo" }, "Glossário"), el("span", { class: "estreito" }, icone("ajuda", 18)));
    return el("header", { class: "topo" }, el("div", null, volta ? el("a", { class: "poco quadrado", href: volta, "aria-label": volta === "#" ? "Voltar ao histórico" : "Voltar ao módulo" }, icone("voltar", 18)) : null, el("span", { class: "titulo" }, icone("velocimetro", 18), el("span", { class: "marca-app" }, "PaperDash · "), "Desempenho"), ajuda, tema));
  }

  /* ---- os endereços: vazio, #modulo/quadro e #comparar/quadro ---- */
  async function abrir() {
    const esta = ++vez, [tela, id] = (root.location.hash || "").slice(1).split("/"), primeira = !doc.body.querySelector("main"), pagina = doc.getElementById("pagina");
    const por = (conteudo, titulo, volta) => {
      if (esta !== vez) return;
      pagina.textContent = "";
      pagina.append(barraDoTopo(volta), conteudo);
      doc.title = titulo ? `${titulo} · Desempenho` : "PaperDash · Desempenho";
      if (!primeira) { root.scrollTo?.(0, 0); pagina.querySelector("h1")?.focus({ preventScroll: true }); }
    };
    if (!dados) dados = await L.indice();
    const primeiro = comando(MEDIR("quadro")), envolver = (v) => el("main", null, v);
    if (dados.situacao === "sem-indice") return por(envolver(vazio("velocimetro", "A lista de medições não foi encontrada", "O comando abaixo a refaz, sem medir. As medições guardadas não se perdem.", comando("node ferramentas/desempenho.mjs --painel"))));
    if (dados.situacao === "formato-novo") return por(envolver(vazio("alerta", "Esta página está antiga", "As medições foram gravadas por uma versão mais nova do medidor. Atualize a página.", comando("node ferramentas/desempenho.mjs --painel"))));
    if (dados.situacao === "vazio") return por(envolver(vazio("velocimetro", "Ainda não há medições", "Rode o comando na pasta do PaperDash e recarregue a página.", primeiro)));
    if (!["modulo", "comparar"].includes(tela)) return por(historico());
    const m = C.modulos(dados.indice).find((x) => x.id === id);
    if (!m) return por(envolver(vazio("info", "Módulo não encontrado", "Este endereço não corresponde a nenhum módulo.", el("a", { class: "poco", href: "#" }, "Ver o histórico"))), null, "#");
    if (!m.ultima) return por(envolver(vazio("nunca", `${m.nome} ainda não foi medido`, "Os módulos só são medidos quando você pede.", comando(MEDIR(id)))), m.nome, "#");
    dados.aberto = id;
    const espera = root.setTimeout(() => por(el("main", { class: "carregando", role: "status" }, el("i"), `Carregando ${m.nome}...`), m.nome, "#"), 300), lidas = await L.modulo(id, dados.indice.rodadas);
    root.clearTimeout(espera);
    if (tela === "comparar") return por(comparar(m, lidas), `Comparar ${m.nome}`, `#modulo/${id}`);
    return por(modulo(m, lidas), m.nome, "#");
  }

  root.PainelTelas = { abrir };
  root.addEventListener("hashchange", abrir);
  root.PainelTelas.pronto = abrir();
})(window);
