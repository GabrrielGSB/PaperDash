// Painel de desempenho: o gráfico do histórico, pequeno no cartão e grande no módulo. Uma posição por medição, e menor é mais rápido.
// O original fica em ferramentas/desempenho/painel/. A cópia junto dos dados é refeita a cada medição: não a edite.
(function (root) {
  "use strict";
  const C = root.PainelContas, { el, svg, icone, partes, TRACO, selo } = root.PainelPecas;
  const ESTILOS = ["um", "dois", "tres", "quatro"]; // cor, traço e forma de cada ação comparada
  const MARCAS = { ganhou: "ganhou", perdeu: "perdeu", aceita: "aceita", "marco-zero": "marco-zero" };
  let serie = 0;

  // Redesenha no tamanho de verdade, para o texto não esticar
  function ajustavel(classe, desenhar, [largura, altura]) {
    const caixa = el("div", { class: classe });
    let antes = "";
    const refazer = (w, h) => { const medida = `${Math.round(w)}x${Math.round(h)}`; if (!w || !h || medida === antes) return; antes = medida; desenhar(caixa, Math.round(w), Math.round(h)); };
    if (root.ResizeObserver) new root.ResizeObserver(([e]) => refazer(e.contentRect.width, e.contentRect.height)).observe(caixa);
    else refazer(largura, altura);
    return caixa;
  }

  const marca = (nome, x, y, t, classe = "") => svg("svg", { ...TRACO, x: x - t / 2, y: y - t / 2, width: t, height: t, class: `marca ${classe || nome}` }, partes(nome));
  const limites = (valores, perto) => { const v = valores.filter(Number.isFinite); return [Math.min(100 - perto, ...v.map((n) => n - 5)), Math.max(100 + perto, ...v.map((n) => n + 5))]; };

  // Os trechos da linha: o tracejado traz mudanças não medidas, e um computador novo interrompe tudo
  function trechos(pontos, x, y, classe = "") {
    const lista = [];
    let antes = null;
    for (const p of pontos) {
      if (antes && antes.p.maquina === p.maquina) {
        const d = `L${x(p)} ${y(p)}`, ultimo = lista.at(-1);
        if (ultimo && ultimo.ate === antes.p && ultimo.tracejado === !!p.tracejado) { ultimo.d += d; ultimo.ate = p; } else lista.push({ d: `M${x(antes.p)} ${y(antes.p)}${d}`, ate: p, tracejado: !!p.tracejado });
      }
      antes = { p };
    }
    return lista.map((t) => svg("path", { d: t.d, class: `linha ${classe}${t.tracejado ? " nao-medida" : ""}` }));
  }
  // A linha aparece uma vez, da esquerda para a direita. Com um recorte, e não com o traço, que os tracejados já usam
  function revelar(largura, altura, filhos) {
    const id = `recorte-${++serie}`;
    return [svg("defs", null, svg("clipPath", { id }, svg("rect", { width: largura, height: altura, class: "recorte" }))), svg("g", { "clip-path": `url(#${id})` }, filhos)];
  }

  /* ---- no cartão ---- */
  function pequeno(pontos) {
    return ajustavel("grafico-pequeno", (caixa, w, h) => {
      caixa.textContent = "";
      const vistos = pontos.slice(-24), so = vistos.length === 1, [min, max] = limites(vistos.map((p) => p.indice), 15), fim = w - 46;
      const x = (p) => 38 + (vistos.length > 1 ? (vistos.indexOf(p) * (fim - 38)) / (vistos.length - 1) : 0), yv = (v) => 8 + ((max - v) * (h - 16)) / (max - min), y = (p) => yv(p.indice), ultimo = vistos.at(-1);
      caixa.append(svg("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, "aria-hidden": "true" },
        svg("rect", { x: 28, y: yv(105), width: w - 28, height: yv(95) - yv(105), class: "faixa" }),
        svg("line", { x1: 28, x2: w, y1: yv(100), y2: yv(100), class: "cem" }), svg("text", { x: 22, y: yv(100) + 3.5, class: "eixo fim" }, "100"),
        so ? [svg("line", { x1: 50, x2: w - 8, y1: yv(100), y2: yv(100), class: "futura" }), svg("text", { x: w / 2 + 10, y: yv(100) - 10, class: "espera" }, "a próxima medição aparece aqui")] : revelar(w, h, trechos(vistos, x, y)),
        vistos.map((p) => {
          if (p === ultimo && !so) return [svg("circle", { cx: x(p), cy: y(p), r: 7, class: "halo" }), MARCAS[p.estado] ? marca(p.estado, x(p), y(p), 12) : svg("circle", { cx: x(p), cy: y(p), r: 4.5, class: "ponto" })];
          return MARCAS[p.estado] ? marca(p.estado, x(p) + (p.estado === "marco-zero" ? 3 : 0), y(p) - (p.estado === "marco-zero" ? 5 : 0), p.estado === "marco-zero" ? 13 : 10) : null;
        }),
        so ? null : svg("text", { x: fim + 12, y: y(ultimo) + 4, class: "saldo" }, Math.round(ultimo.indice))));
    }, [420, 140]);
  }

  /* ---- no módulo ---- */
  // Valores redondos, com o 100 entre eles quando é índice
  function degraus(min, max, indice) {
    const passo = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].map((p) => (indice ? p : p / 100)).concat([50, 100, 250, 500, 1000, 2500]).find((p) => (max - min) / p <= 5) || (max - min) / 4, lista = [];
    for (let v = Math.ceil(min / passo) * passo; v <= max + 1e-9; v += passo) lista.push(Math.round(v * 1000) / 1000);
    if (indice && !lista.includes(100)) lista.push(100);
    return lista;
  }
  function forma(estilo, x, y, r) {
    if (estilo === "dois") return svg("rect", { x: x - r, y: y - r, width: r * 2, height: r * 2, class: "ponto dois" });
    if (estilo === "tres") return svg("path", { d: `M${x} ${y - r * 1.3}L${x + r * 1.3} ${y}L${x} ${y + r * 1.3}L${x - r * 1.3} ${y}z`, class: "ponto tres" });
    if (estilo === "quatro") return svg("path", { d: `M${x} ${y - r * 1.2}L${x + r * 1.2} ${y + r}L${x - r * 1.2} ${y + r}z`, class: "ponto quatro" });
    return svg("circle", { cx: x, cy: y, r, class: `ponto ${estilo}` });
  }

  // linhas: [{ nome, pontos }]; ordem: os ids das medições, da mais antiga à mais nova. aoAbrir(id) leva à medição na lista
  function grande({ titulo, linhas, ordem, emMs = false, margem = C.VARIACAO * 100, aoAbrir }) {
    const modulo = linhas.length === 1 && linhas[0].modulo, valorDe = (p) => (p.fora ? null : emMs ? p.valor : p.indice);
    const todos = linhas.flatMap((l) => l.pontos), porId = new Map(ordem.map((id) => [id, linhas.map((l) => l.pontos.find((p) => p.id === id) || null)]));
    const dica = el("div", { class: "dica", hidden: true }), leitor = el("div", { role: "status", class: "so-leitor" });
    let geometria = null, atual = -1;
    const area = ajustavel("grafico-grande", (caixa, w, h) => {
      const valores = todos.map(valorDe).filter((v) => v !== null), [min, max] = emMs ? [0, Math.max(...valores, 0.01) * 1.12] : limites(valores, modulo ? 15 : 25);
      const E = 44, D = 16, T = 30, B = 28, x = (id) => E + 12 + (ordem.length > 1 ? (ordem.indexOf(id) * (w - E - D - 24)) / (ordem.length - 1) : 0), yv = (v) => T + ((max - v) * (h - T - B)) / (max - min);
      const passo = ordem.length > 1 ? x(ordem[1]) - x(ordem[0]) : w, filhos = [];
      if (!emMs) filhos.push(svg("rect", { x: E, y: yv(100 + margem), width: w - E - D, height: yv(100 - margem) - yv(100 + margem), class: "faixa" }), svg("text", { x: w - D - 4, y: yv(100 + margem) + 12, class: "eixo fim" }, modulo ? "variação" : "margem"));
      for (const v of degraus(min, max, !emMs)) filhos.push(svg("line", { x1: E, x2: w - D, y1: yv(v), y2: yv(v), class: v === 100 && !emMs ? "cem" : "grade" }), svg("text", { x: E - 8, y: yv(v) + 3.5, class: "eixo fim" }, C.numero(v)));
      filhos.push(svg("text", { x: E, y: 12, class: "eixo" }, emMs ? "ms" : "mais lento"), emMs ? null : marca("perdeu", E + 66, 8, 9, "apagada"), svg("text", { x: E, y: h - B - 6, class: "eixo" }, "mais rápido"), marca("ganhou", E + 72, h - B - 10, 9, "apagada"));
      // As datas, quantas couberem, sempre com a primeira e a última
      let livre = -Infinity;
      const fimX = x(ordem.at(-1)), quandoDe = (id) => porId.get(id).find(Boolean)?.quando;
      ordem.forEach((id, i) => {
        const ultimo = i === ordem.length - 1;
        if (!ultimo && (x(id) < livre || (i > 0 && fimX - x(id) < 80))) return;
        livre = x(id) + 80;
        filhos.push(svg("text", { x: x(id), y: h - 8, class: `eixo ${ultimo && ordem.length > 1 ? "fim" : i ? "meio" : ""}` }, C.data(quandoDe(id)).split(",")[0] || "marco zero"));
      });
      const linha = linhas.flatMap((l, k) => trechos(l.pontos.filter((p) => valorDe(p) !== null), (p) => x(p.id), (p) => yv(valorDe(p)), ESTILOS[k]));
      filhos.push(...revelar(w, h, linha));
      // Onde o computador mudou
      const primeira = linhas[0].pontos.filter((p) => !p.fora);
      primeira.forEach((p, i) => { const a = primeira[i - 1]; if (a && a.maquina !== p.maquina) { const meio = (x(a.id) + x(p.id)) / 2; filhos.push(svg("line", { x1: meio, x2: meio, y1: T, y2: h - B, class: "troca" }), svg("text", { x: meio, y: T + 10, class: "eixo meio" }, "outro computador")); } });
      linhas.forEach((l, k) => {
        let yAntes = yv(emMs ? 0 : 100);
        for (const p of l.pontos) {
          if (p.fora) { filhos.push(svg("circle", { cx: x(p.id), cy: yAntes - 12, r: 5, class: "ponto fora" })); continue; }
          const px = x(p.id), py = yAntes = yv(valorDe(p));
          const evento = modulo && (p.estado === "marco-zero" ? ["marco-zero", "marco zero"] : p.novoPiso !== null && p.novoPiso !== undefined ? ["piso", "novo piso"] : p.estado === "aceita" ? ["aceita", "perda aceita"] : null);
          if (evento) filhos.push(svg("line", { x1: px, x2: px, y1: 24, y2: py - 7, class: `evento ${evento[0]}` }), marca(evento[0], px, 16, 14), passo >= 110 && px + 90 < w ? svg("text", { x: px + 11, y: 20, class: `eixo ${evento[0]}` }, evento[1]) : null);
          if (modulo && MARCAS[p.estado] && p.estado !== "marco-zero") filhos.push(svg("circle", { cx: px, cy: py, r: 8, class: "halo" }), marca(p.estado, px, py, 13));
          else if (passo >= 14 || p === l.pontos.at(-1)) filhos.push(forma(modulo ? "um" : ESTILOS[k], px, py, 4.5));
        }
      });
      const guia = svg("g", { class: "guia" });
      caixa.textContent = "";
      caixa.append(svg("svg", { viewBox: `0 0 ${w} ${h}`, width: w, height: h, "aria-hidden": "true" }, filhos, guia), dica);
      geometria = { x, yv, guia, w, h, T, B };
      if (atual >= 0) mostrar(atual);
    }, [900, 300]);

    const textoDe = (p) => (emMs ? C.valor(p.valor, p.unidade) : `${modulo ? "Saldo " : ""}${Math.round(p.indice)}`);
    function mostrar(i) {
      if (!geometria) return;
      atual = Math.max(0, Math.min(ordem.length - 1, i));
      const id = ordem[atual], pontos = porId.get(id), p = pontos.find(Boolean), { x, yv, guia, w, T, h, B } = geometria;
      guia.textContent = "";
      guia.append(svg("line", { x1: x(id), x2: x(id), y1: T, y2: h - B }), ...pontos.flatMap((q, k) => (q && valorDe(q) !== null ? [forma(ESTILOS[k], x(id), yv(valorDe(q)), 7)] : [])));
      const marco = p.estado === "marco-zero", quando = marco && !p.versao ? `Marco zero${p.quando ? `, ${C.data(p.quando)}` : ""}` : [C.data(p.quando), p.versao].filter(Boolean).join(" · ");
      const estado = p.fora ? { estado: "sem-veredito", texto: "sem veredito" } : p.selo || null;
      const extras = modulo ? [p.tracejado && "inclui mudanças não medidas", p.novoPiso !== null && p.novoPiso !== undefined && "novo piso aprovado", p.estado === "aceita" && `Aceita: ${p.motivo || "sem motivo"}`].filter(Boolean) : [];
      dica.textContent = "";
      dica.append(el("small", null, quando), modulo && estado ? selo(estado) : "", ...(modulo ? (p.fora ? [] : [el("strong", null, textoDe(p) + (Math.abs(p.indice - 100) <= margem && !marco ? " · dentro da variação" : ""))]) : pontos.flatMap((q, k) => (q ? [el("span", { class: "da-acao" }, el("i", { class: `amostra ${ESTILOS[k]}` }), `${linhas[k].nome}: `, el("strong", null, textoDe(q)))] : []))), ...extras.map((t) => el("span", null, t)));
      dica.hidden = false;
      dica.style.left = `${Math.max(4, Math.min(w - 244, x(id) > w / 2 ? x(id) - 252 : x(id) + 12))}px`;
      leitor.textContent = [quando, estado?.texto, ...(p.fora ? [] : pontos.flatMap((q, k) => (q ? [`${modulo ? "" : `${linhas[k].nome}: `}${textoDe(q)}`] : []))), ...extras].filter(Boolean).join(". ");
    }
    const esconder = () => { atual = -1; dica.hidden = true; leitor.textContent = ""; if (geometria) geometria.guia.textContent = ""; };
    const apontar = (e) => { if (!geometria) return; const r = area.getBoundingClientRect(), px = e.clientX - r.left; let perto = 0; ordem.forEach((id, i) => { if (Math.abs(geometria.x(id) - px) < Math.abs(geometria.x(ordem[perto]) - px)) perto = i; }); if (perto !== atual) mostrar(perto); };
    const teclas = { ArrowLeft: () => mostrar(atual < 0 ? ordem.length - 1 : atual - 1), ArrowRight: () => mostrar(atual + 1), Home: () => mostrar(0), End: () => mostrar(ordem.length - 1), Escape: esconder, Enter: () => { if (atual >= 0) aoAbrir?.(ordem[atual]); } };
    const grupo = el("div", { class: "grafico", tabindex: 0, role: "group", "aria-label": `${titulo}. Use as setas para andar pelas medições.`, on: { pointermove: apontar, pointerdown: apontar, pointerleave: esconder, blur: esconder, keydown: (e) => { const fn = teclas[e.key]; if (!fn) return; e.preventDefault(); fn(); } } }, area, leitor);
    const legenda = modulo ? null : el("div", { class: "legenda" }, linhas.map((l, k) => el("span", null, svg("svg", { width: 34, height: 12, "aria-hidden": "true" }, svg("path", { d: "M1 6H33", class: `linha ${ESTILOS[k]}` }), forma(ESTILOS[k], 17, 6, 3.5)), l.nome)));
    return [grupo, legenda];
  }

  root.PainelGraficos = { pequeno, grande, icone };
})(window);
