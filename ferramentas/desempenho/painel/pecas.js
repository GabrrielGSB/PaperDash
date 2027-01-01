// Painel de desempenho: as peças que as telas repetem: elementos, ícones, selos, a barra do centro, o limite e o comando para copiar.
// Nada aqui usa innerHTML: nomes e motivos vêm dos dados e entram sempre como texto.
// O original fica em ferramentas/desempenho/painel/. A cópia junto dos dados é refeita a cada medição: não a edite.
(function (root) {
  "use strict";
  const C = root.PainelContas, doc = root.document, SVG = "http://www.w3.org/2000/svg";

  // el("p", { class: "x", on: { click } }, "texto", outro). Nulo é ignorado
  function montar(no, props, filhos) {
    for (const [nome, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (nome === "on") for (const [tipo, fn] of Object.entries(v)) no.addEventListener(tipo, fn);
      else if (nome === "vars") for (const [k, x] of Object.entries(v)) no.style.setProperty(k, x);
      else no.setAttribute(nome, v === true ? "" : v);
    }
    for (const f of filhos.flat(Infinity)) if (f !== null && f !== undefined && f !== false) no.append(typeof f === "number" ? String(f) : f);
    return no;
  }
  const el = (tag, props, ...filhos) => montar(doc.createElement(tag), props, filhos);
  const svg = (tag, props, ...filhos) => montar(doc.createElementNS(SVG, tag), props, filhos);

  /* ---- os ícones: 24×24, traço 2 ---- */
  const cheio = { fill: "currentColor", "stroke-linejoin": "round" }, tracejado = { "stroke-dasharray": "3.2 3.2" };
  const ICONES = {
    ganhou: [["path", { d: "M5 7h14l-7 11z", ...cheio }]], perdeu: [["path", { d: "M5 17h14L12 6z", ...cheio }]],
    aceita: [["path", { d: "M5.500 15h13L12 5z" }], ["path", { d: "M5 20h14" }]], igual: [["path", { d: "M5 9h14M5 15h14" }]],
    "marco-zero": [["path", { d: "M6 21V4h12l-3 4 3 4H6" }]],
    "sem-veredito": [["circle", { cx: 12, cy: 12, r: 9.5, ...tracejado }], ["path", { d: "M9.600 9.600a2.500 2.500 0 1 1 3.700 2.200c-.9.500-1.300 1-1.300 1.900M12 16.800v.1" }]],
    nunca: [["circle", { cx: 12, cy: 12, r: 9, ...tracejado }]], cresce: [["path", { d: "M4 20C12 20 17 15 19 4M15 7l4-3 2.500 4.300" }]],
    piso: [["path", { d: "M4 20h16", "stroke-width": 3.5 }], ["path", { d: "M12 3v12M7.500 10.500L12 15l4.500-4.500" }]],
    velocimetro: [["path", { d: "M4.500 18a9 9 0 1 1 15 0M12 14l4-5" }]], voltar: [["path", { d: "M15 5l-7 7 7 7" }]], trocar: [["path", { d: "M4 8h15l-4-4M20 16H5l4 4" }]],
    sol: [["circle", { cx: 12, cy: 12, r: 4 }], ["path", { d: "M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.400 1.400M17.600 17.600L19 19M19 5l-1.400 1.400M6.400 17.600L5 19" }]], lua: [["path", { d: "M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z" }]],
    info: [["circle", { cx: 12, cy: 12, r: 9 }], ["path", { d: "M12 11v5M12 7.500v.1" }]], elos: [["path", { d: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" }]],
    aproximado: [["path", { d: "M4 10c3-4 5 3 8 0s5-4 8 0M4 16c3-4 5 3 8 0s5-4 8 0" }]], alerta: [["path", { d: "M12 4L2.500 20h19zM12 10v4M12 17v.1" }]],
    visto: [["path", { d: "M5 13l4.500 4.500L19 7" }]], fechar: [["path", { d: "M6 6l12 12M18 6L6 18" }]], abrir: [["path", { d: "M9 6l6 6-6 6" }]], ajuda: [["path", { d: "M8.500 8.500a3.500 3.500 0 1 1 5.200 3.100c-1.200.7-1.700 1.400-1.700 2.600M12 18v.1" }]]
  };
  const partes = (nome) => ICONES[nome].map(([tag, a]) => svg(tag, a));
  const TRACO = { fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", viewBox: "0 0 24 24" };
  const icone = (nome, tamanho = 16, props) => svg("svg", { ...TRACO, width: tamanho, height: tamanho, "aria-hidden": "true", class: "icone", ...props }, partes(nome));

  const selo = ({ estado, texto }) => el("span", { class: `selo ${estado}` }, icone(estado, 12), el("span", null, texto));
  const botao = (texto, fn, props) => el("button", { type: "button", class: "poco", ...props, on: { click: fn } }, texto);
  const faixa = (tipo, nome, ...filhos) => el("div", { class: `faixa-aviso ${tipo}`, role: "status" }, icone(nome, 16), el("div", null, ...filhos));
  const vazio = (nome, titulo, texto, ...resto) => el("section", { class: "cartao vazio" }, icone(nome, 40), el("h1", { tabindex: -1 }, titulo), el("p", null, texto), ...resto);

  /* ---- o comando para copiar ---- */
  function comando(texto) {
    const codigo = el("code", { tabindex: 0 }, texto), aviso = el("span", { role: "status", class: "so-leitor" }), rotulo = el("span", null, "Copiar");
    const pronto = () => { rotulo.textContent = "Copiado"; aviso.textContent = "Comando copiado"; root.setTimeout(() => { rotulo.textContent = "Copiar"; aviso.textContent = ""; }, 1600); };
    const selecionar = () => { const s = root.getSelection(), r = doc.createRange(); r.selectNodeContents(codigo); s.removeAllRanges(); s.addRange(r); };
    // Aberta do disco, a página pode não ter a área de transferência: tenta do jeito antigo e, no fim, deixa selecionado
    async function copiar() {
      try { await root.navigator.clipboard.writeText(texto); pronto(); return; } catch (_) { /* tenta do outro jeito */ }
      try { selecionar(); if (doc.execCommand("copy")) { pronto(); return; } } catch (_) { /* fica selecionado */ }
      rotulo.textContent = "Selecionado: aperte Ctrl+C";
    }
    return el("div", { class: "comando" }, codigo, el("button", { type: "button", class: "poco", on: { click: copiar } }, rotulo), aviso);
  }

  /* ---- a barra do centro: para a esquerda, mais rápido; para a direita, mais lento ---- */
  function barra(razao, tipo, sentido = "menor") {
    const v = (sentido === "menor" ? razao : 1 / razao) - 1, largura = Math.min(1, Math.abs(v)) * 50, lado = v < 0 ? "esquerda" : "direita";
    return el("div", { class: `barra ${tipo} ${lado}${Math.abs(v) > 1 ? " passou" : ""}`, "aria-hidden": "true" }, el("i", { vars: { "--largura": `${largura}%` } }));
  }

  /* ---- o medidor de limite: o limite fica em 80% da largura ---- */
  function medidor(m) {
    const uso = m.agora / m.limite, estado = uso > 1 ? "passou" : uso >= 0.8 ? "perto" : "bom", texto = `${C.numero(m.agora)} de ${C.valor(m.limite, m.unidade)}`;
    return el("div", { class: `medidor ${estado}` },
      el("div", { class: "trilho", role: "meter", "aria-valuemin": 0, "aria-valuemax": m.limite, "aria-valuenow": Math.min(m.agora, m.limite), "aria-valuetext": texto, "aria-label": m.nome }, el("i", { vars: { "--largura": `${Math.min(100, uso * 80)}%` } })),
      el("span", { class: "mono" }, texto),
      estado === "perto" ? el("span", { class: "selo aviso" }, "perto do limite") : estado === "passou" ? el("span", { class: "selo perdeu" }, icone("alerta", 12), "passou do limite") : null);
  }

  root.PainelPecas = { el, svg, icone, partes, TRACO, selo, botao, faixa, vazio, comando, barra, medidor };
})(window);
