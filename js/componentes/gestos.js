/* Gravar e repetir o que a pessoa faz na tela (PaperGestures): cliques com qualquer botão, clique duplo, arrastos, teclas, texto
   digitado, controles deslizantes e a roda do mouse. Quem usa hoje são os comandos de voz (js/componentes/voz.js).
   Um passo guarda QUAL item foi usado (id, dados próprios, nome) e em que ponto dele, em fração. Só onde não há item, como no
   vazio da Lousa ou no 3D, vale o ponto da área. Assim ele continua certo com a janela de outro tamanho. */
(function () {
  "use strict";

  const POINTER = 9998;   // o ponteiro de mentira, para não se misturar com o da pessoa
  const MOVED = 6;        // px: mais que isso é arrasto
  const AGAIN = 450;      // ms: outro clique no mesmo lugar antes disso é clique duplo
  const HOLD = 450;       // ms: apertado por mais tempo conta como segurar
  const CONTROL = "button, a[href], summary, label, select, input, textarea";
  const CLICKABLE = `${CONTROL}, [role="button"], [role^="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [onclick], [contenteditable="true"]`;
  // Dizem como o item está agora, ou foram postos nele de passagem (o nome flutuante): não dizem qual ele é
  const STATE_DATA = /^data-(active|hovered|on|next|open|state|selected|checked|pressed|expanded|collapsed|playing|connected|edge|stage|loading|dirty|index|idx|i|x|y|help-title|bound|closing|changed|edited|health|tone|html|sig|count|rows|live|compact|base-width|typing-.+|tour-.+)$/;
  // As alças de um elemento: o que se puxa para redimensionar, girar ou curvar
  const PART_DATA = /handle|endpoint|waypoint|elbow|curve|vertex|corner|grip|resize|rotate|knob|port$/;
  // Código feito na hora: nasce outro a cada vez que a mesma coisa é criada (node_my90xpiq_4mmwl1)
  const MADE = /[a-z]+_[k-q](?=[a-z0-9]*\d)[a-z0-9]{7,}(?:_[a-z0-9]+)?|\d{11,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{8,}/gi;
  const MODIFIERS = ["Shift", "Control", "Alt", "Meta"];

  const shown = (el) => !!el && el.isConnected && el.getClientRects().length > 0;
  const isOff = (el) => !!el.disabled || el.getAttribute("aria-disabled") === "true";
  const isText = (el) => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search|url|tel|email|)$/.test(el.type)));
  const isValue = (el) => !!el && (el.tagName === "SELECT" || (el.tagName === "INPUT" && /^(range|number|color|date|time|month|week|datetime-local)$/.test(el.type)));
  const quote = (value) => `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\a ")}"`;
  const madeIn = (value) => String(value).match(MADE) || [];
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const round = (n) => Math.round(n * 1e4) / 1e4;

  /* ==================== qual item é ==================== */

  function labelOf(el) {
    // A lista no visual do app mostra o valor escolhido, que muda: vale o nome da lista (js/componentes/pd-select.js)
    const field = isText(el) || isValue(el), near = field && (el.closest("label") || el.labels?.[0] || (el.tagName !== "TEXTAREA" && /^(LABEL|SPAN|B|SMALL)$/.test(el.previousElementSibling?.tagName) && el.previousElementSibling));
    const caption = near && [...near.childNodes].map((n) => (n.nodeType === 3 || /^(SPAN|B|STRONG|SMALL|DIV)$/.test(n.tagName) ? n.textContent : "")).join(" ").trim();
    const own = el._pdSelect?.getAttribute("aria-label") || el.getAttribute("aria-label") || (caption?.length < 40 && caption) || el.getAttribute("title");
    const text = own || (isText(el) || isValue(el) ? "" : el.innerText ?? el.textContent) || el.getAttribute("placeholder") || el.getAttribute("name") || "";
    return text.replace(/\s+/g, " ").trim().slice(0, 60);
  }

  function all(seletor, own) {
    try { return [...document.querySelectorAll(seletor)].filter((el) => !(own && el.closest(own)) && shown(el)); } catch (e) { return []; }
  }
  const isLoose = (seletor) => /(^| )[a-z][a-z0-9-]*$/i.test(seletor); // só a etiqueta: não identifica sozinha

  // O que identifica um item, do mais firme para o menos. known: os códigos que já existiam quando a gravação começou
  function marksOf(el, known) {
    const tag = CSS.escape(el.localName), theirs = [], firm = [], weak = [];
    const add = (list, seletor, value) => {
      const codes = madeIn(value);
      if (!codes.length) list.push(seletor);
      else if (codes.every((code) => known.has(code))) theirs.push(seletor); // de um elemento que já existia: é dele que se trata
    };
    if (el.id && !/\d{5,}/.test(el.id)) add(firm, `#${CSS.escape(el.id)}`, el.id);
    for (const { name, value } of el.attributes) {
      if (!name.startsWith("data-") || STATE_DATA.test(name) || !value || value.length > 80 || /^(true|false|\d+)$/.test(value)) continue;
      if (/^data-(.+-)?id$/.test(name) && !madeIn(value).length && !known.has(value)) continue; // código curto que nasceu agora (R3, no SPICE)
      add(firm, `${tag}[${name}=${quote(value)}]`, value);
    }
    for (const name of ["onclick", "aria-label", "title", "name", "placeholder", "href", "value"]) {
      const value = el.getAttribute(name);
      if (value && value.length < 200 && (name !== "value" || /^(radio|checkbox)$/.test(el.type))) add(name === "onclick" ? firm : weak, `${tag}[${name}=${quote(value)}]`, value);
    }
    return { tag, theirs, firm, weak };
  }

  // Pistas para achar o item de novo: [seletor] ou [seletor, posição entre os iguais], da melhor para a pior
  function cluesOf(el, known) {
    const { tag, theirs, firm, weak } = marksOf(el, known), clues = [...theirs, ...firm].map((s) => [s]);
    // Os contêineres que se sabe quais são: a linha de uma lista, a janela
    const homes = [];
    for (let at = el.parentElement, n = 0; at && at !== document.body && homes.length < 3 && n < 12; at = at.parentElement, n++) {
      const m = marksOf(at, known), best = m.theirs[0] || m.firm[0];
      if (best) homes.push(best);
    }
    for (const home of homes) for (const s of [...firm, ...weak]) clues.push([`${home} ${s}`]);
    clues.push(...weak.map((s) => [s]));
    for (const home of homes) clues.push([`${home} ${tag}`]);
    clues.push([tag]);
    for (const home of homes) clues.push([`${home} ${tag}`, -1]); // o último recurso: o terceiro botão daquela janela
    return clues;
  }

  function follow([seletor, place], step, own) {
    if (seletor === "body") return document.body;
    const list = all(seletor, own), same = (el) => !step.rotulo || labelOf(el) === step.rotulo;
    if (place != null) return list[place] && same(list[place]) ? list[place] : null;
    if (step.conteudo) return list[0] || null;
    if (step.area) return list.length === 1 ? list[0] : null;
    if (list.length === 1 && !isLoose(seletor)) return list[0];
    return (step.rotulo && list.find(same)) || null;
  }

  function find(step, own) {
    for (const clue of [[step.seletor, step.lugar], ...(step.outros || [])]) {
      const el = follow(clue, step, own);
      if (el) return el;
    }
    return null;
  }

  function contextOf(el) {
    if (el.closest("#app-header, .header-floating")) return "cabeçalho";
    if (el.closest("#desktop-sidebar, #mobile-nav, .mobile-more-sheet")) return "navegação";
    const heading = el.closest('[id$="-modal"], [role="dialog"]')?.querySelector("h2, h3")?.textContent.trim();
    if (heading) return heading.slice(0, 40);
    try { return getOrderedModules().find((m) => m.id === APP.activeTab)?.label || ""; } catch (e) { return ""; }
  }

  // Um item da interface. Só servem as pistas que, seguidas agora, voltam exatamente para ele
  function itemStep(el, known, own) {
    const step = { seletor: "", rotulo: labelOf(el), contexto: contextOf(el) }, good = [];
    for (const [seletor, place] of cluesOf(el, known)) {
      if (good.length >= 6) break;
      if (good.some(([s, i]) => s === seletor && (i == null) === (place == null))) continue;
      const clue = place == null ? [seletor] : [seletor, all(seletor, own).indexOf(el)];
      if (clue[1] !== -1 && follow(clue, step, own) === el) good.push(clue);
    }
    if (!good.length) return null;
    [step.seletor, step.lugar] = good[0];
    if (step.lugar == null) delete step.lugar;
    if (good.length > 1) step.outros = good.slice(1);
    return step;
  }

  const contentIds = (el) => [...el.attributes].filter(({ name, value }) => /^data-(.+-)?id$/.test(name) && value);

  // O que se desenha dentro da Lousa, do SPICE ou de uma lista, com um código próprio. O que nasceu durante a gravação nasce com
  // outro código ao repetir: numa lista vale o nome; solto num desenho, o ponto da área
  function contentStep(node, known, own) {
    for (let at = node; at && at !== document.body; at = at.parentElement) {
      const mark = contentIds(at)[0];
      if (!mark) continue;
      if (!known.has(mark.value)) {
        if (at.closest("svg, canvas") || getComputedStyle(at).position === "absolute") return null;
        const step = labelOf(at) && itemStep(at, known, own);
        return step ? { el: at, step } : null;
      }
      // As alças de um elemento levam o mesmo código dele: vale o primeiro, que é o elemento
      const seletor = `[${mark.name}=${quote(mark.value)}]`, el = all(seletor, own)[0];
      return el ? { el, step: { seletor, rotulo: labelOf(el).slice(0, 40) || "elemento", contexto: contextOf(el), conteudo: true } } : null;
    }
    return null;
  }

  // Uma alça: é ela que importa, e não o ponto, porque o elemento pode estar em outro lugar ou de outro tamanho
  function partStep(node, known, own) {
    for (let at = node, n = 0; at?.attributes && at !== document.body && n < 4; at = at.parentElement, n++) {
      const part = [...at.attributes].find(({ name, value }) => /^data-/.test(name) && PART_DATA.test(name) && value && value.length < 40);
      if (!part) continue;
      const mark = `[${part.name}=${quote(part.value)}]`, id = contentIds(at)[0];
      const clues = [...(id && known.has(id.value) ? [`${mark}[${id.name}=${quote(id.value)}]`] : []), mark].filter((s) => { const list = all(s, own); return list.length === 1 && list[0] === at; });
      if (clues.length) return { el: at, step: { seletor: clues[0], rotulo: "", contexto: contextOf(at), parte: true, ...(clues[1] && { outros: [[clues[1]]] }) } };
    }
    return null;
  }

  /* ---------- elementos com ID ---------- */
  // O que a pessoa cria (uma forma, uma peça, um cartão) tem um código que muda a cada vez. Nos comandos ele ganha um ID fixo, como E1:
  // quem cria o elemento registra o ID, e quem move, redimensiona ou pinta o procura por ele. `names` é quem guarda os IDs (voz.js)
  let names = { nameOf: () => "", idOf: () => null };

  const active = () => { try { return allModules().map(studioOf).filter((s) => s?.elementos && shown(s.radialArea?.())); } catch (e) { return []; } };
  const ownerOf = (node) => active().find((s) => { const area = s.radialArea(); return area.contains(node) || area.parentElement?.contains(node); }) || null;
  const stampOf = (id) => { const at = /_([k-q][a-z0-9]{7})/.exec(id); return at ? parseInt(at[1], 36) : 0; }; // quando o código nasceu

  // Tudo o que existe agora: código → { id, label, attr }. attr: o atributo que leva o código, nos módulos sem `elementos`
  function everything() {
    const map = new Map(), studios = active();
    for (const s of studios) for (const { id, label } of s.elementos.list()) map.set(id, { id, label });
    document.querySelectorAll("*").forEach((el) => {
      const mark = contentIds(el)[0];
      if (mark && !map.has(mark.value) && stampOf(mark.value) && !studios.some((s) => s.radialArea().contains(el))) map.set(mark.value, { id: mark.value, label: "", attr: mark.name, el });
    });
    return map;
  }
  // O nome de um elemento é o primeiro texto que se lê nele (o título do cartão ou da lista), sem os que só aparecem de vez em quando
  function nameIn(el) {
    const read = (at) => {
      for (const child of at.childNodes) {
        if (child.nodeType === 3 && /\p{L}/u.test(child.textContent)) return child.textContent;
        if (child.nodeType !== 1 || /^(SVG|STYLE)$/i.test(child.tagName)) continue;
        const look = getComputedStyle(child), found = look.display !== "none" && look.visibility !== "hidden" && look.opacity !== "0" && read(child);
        if (found) return found;
      }
      return "";
    };
    return (el.getAttribute("aria-label") || read(el)).replace(/\s+/g, " ").trim().slice(0, 30) || labelOf(el).slice(0, 30) || "Elemento";
  }

  // O que nasceu desde `before`. Um arquivo antigo que só apareceu na tela agora não conta
  function bornSince(before, start) {
    return [...everything().values()].filter((x) => !before.has(x.id) && (!x.attr || stampOf(x.id) >= start - 2000))
      .map((x) => (x.el ? { id: x.id, label: nameIn(x.el), attr: x.attr } : x));
  }

  // O elemento sob o ponto: { id, label, em: "dom" | "desenho", attr, el, tool }
  function elementAt(node, x, y) {
    const studio = ownerOf(node), E = studio?.elementos;
    if (E && studio.radialArea().contains(node)) {
      const tool = !!E.tool?.(), id = tool ? E.selected() : E.at(node, x, y);
      if (!id) return null;
      const el = E.node?.(id) || null, label = E.list().find((x) => x.id === id)?.label || "Elemento";
      return { id, label, em: el ? "dom" : "desenho", el, tool, studio };
    }
    for (let at = node; at && at !== document.body; at = at.parentElement) {
      const mark = contentIds(at)[0];
      if (mark) return stampOf(mark.value) ? { id: mark.value, label: nameIn(at), em: "dom", attr: mark.name, el: at } : null;
    }
    return null;
  }
  // Um botão que age sobre o que está selecionado (a cor, a barra, as propriedades)
  function selectionOf(el) {
    const studio = active().find((s) => s.elementos.ui && el.closest(s.elementos.ui)), id = studio?.elementos.selected();
    return id ? { elemento: names.nameOf(id, studio.elementos.list().find((x) => x.id === id)?.label), em: "selecao" } : null;
  }

  // Acrescenta ao passo o elemento de que ele trata, e o ponto da tela como reserva
  function withElement(step, node, x, y, known, own) {
    if (step.area && step.vazio) return step;
    const at = elementAt(node, x, y);
    if (!at) return { ...step, ...selectionOf(node) };
    const area = areaStep(node, known, own), box = area.el.getBoundingClientRect(), where = (r) => ({ fx: r.width ? round((x - r.left) / r.width) : 0.5, fy: r.height ? round((y - r.top) / r.height) : 0.5 });
    const base = { elemento: names.nameOf(at.id, at.label), em: at.em, ...(at.attr && { attr: at.attr }), ...(at.tool && { ferramenta: true }), reserva: { ...area.step, ...where(box) } };
    if (step.parte) { // a alça diz de quem é
      const mark = /^\[[\w-]+="[^"]*"\]/.exec(step.outros?.[0]?.[0] || step.seletor)?.[0];
      return { ...step, ...base, em: "alca", alca: mark };
    }
    // Um botão dentro do elemento: é aquele botão, naquele elemento
    const near = node.closest(CLICKABLE);
    if (at.el && near && near !== at.el && at.el.contains(near) && !step.conteudo && !step.area) {
      const { tag, firm, weak } = marksOf(near, new Set()), inside = [...firm, ...weak, tag].find((s) => at.el.querySelectorAll(s).length === 1) || tag;
      return { ...step, ...base, em: "dentro", dentro: [inside, [...at.el.querySelectorAll(inside)].indexOf(near)] };
    }
    // O próprio elemento reage a cliques (um cartão): é ele. Já um botão solto por cima do desenho continua sendo só um botão
    if (!step.conteudo && !step.area && !(at.el && (!near || near === at.el))) return step;
    const r = at.em === "dom" ? at.el.getBoundingClientRect() : at.studio.elementos.box(at.id);
    if (!r) return step;
    return { seletor: area.step.seletor, rotulo: at.label, contexto: step.contexto, ...(at.em === "dom" ? { conteudo: true } : { area: true, vazio: false, tela: true }), ...where(r), ...base };
  }

  // Onde está agora o elemento de um passo: { el, p } ou null. p: o ponto, quando ele é só um desenho
  function placeOf(step, id, own) {
    if (step.em === "ponto") return reserveOf(step, own);
    const studio = active().find((s) => s.elementos.list().some((x) => x.id === id)), E = studio?.elementos;
    const q = CSS.escape(id), dom = () => (E ? E.node?.(id) : step.attr ? all(`[${step.attr}="${q}"]`, own)[0] : null);
    if (step.em === "selecao") {
      if (E && E.selected() !== id && !E.select(id)) return null;
      const el = find(step, own);
      return el ? { el } : null;
    }
    if (step.em === "alca") {
      if (E && E.selected() !== id) E.select(id);
      const el = all(step.alca, own).find((h) => contentIds(h)[0]?.value === id) || all(step.alca, own)[0];
      return el ? { el } : null;
    }
    const el = dom();
    if (step.em === "dentro") {
      const inside = el?.querySelectorAll(step.dentro[0])[step.dentro[1]];
      return inside && shown(inside) ? { el: inside } : null;
    }
    if (el && shown(el)) return { el };
    const r = E?.box?.(id), area = E && studio.radialArea();
    if (!r || !area) return null;
    if (step.ferramenta && E.selected() !== id) E.select(id);
    const canvas = area.tagName === "CANVAS" ? area : area.querySelector("canvas") || area, view = area.getBoundingClientRect();
    const at = (fx, fy) => ({ x: r.left + r.width * fx, y: r.top + r.height * fy }), seen = (p) => p.x > view.left && p.x < view.right && p.y > view.top && p.y < view.bottom;
    const wanted = at(step.fx ?? 0.5, step.fy ?? 0.5);
    if (step.ferramenta) return seen(wanted) ? { el: canvas, p: wanted } : null;
    // O ponto gravado pode cair num furo ou atrás de outra peça: vale o mais perto que ainda seja dela
    const points = [wanted];
    for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) points.push(at(i / 16, j / 16));
    points.sort((a, b) => Math.hypot(a.x - wanted.x, a.y - wanted.y) - Math.hypot(b.x - wanted.x, b.y - wanted.y));
    const p = points.find((p) => seen(p) && E.at(canvas, p.x, p.y) === id);
    return p ? { el: canvas, p } : null;
  }
  // O elemento do ID não existe mais: vale o que estiver no mesmo lugar da tela, se houver algum
  function reserveOf(step, own) {
    const area = step.reserva && find(step.reserva, own);
    if (!area) return null;
    const p = pointOf(area, step.reserva), under = document.elementFromPoint(p.x, p.y), at = under && elementAt(under, p.x, p.y);
    return at ? { el: at.el || under, p, id: at.id } : null;
  }

  // O módulo com menu circular dono desta área (o contrato está em js/modulos/_modelo/LEIA-ME.md)
  function radialOwner(el, x, y) {
    let studios = [];
    try { studios = allModules().map(studioOf); } catch (e) { return null; }
    return studios.find((studio) => {
      const area = studio?.radialArea?.();
      if (!area || !shown(area)) return false;
      const r = area.getBoundingClientRect();
      return (area === el || area.contains(el) || el.contains(area)) && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }) || null;
  }
  const radialOpen = () => [...document.querySelectorAll(".pdf-radial-ring")].some((ring) => shown(ring) && ring.parentElement.dataset.open !== "false" && !ring.closest('[inert], [aria-hidden="true"]'));

  // Há algo desenhado sob este nó, até a área?
  const onContent = (node, area) => { for (let at = node; at && at !== area; at = at.parentElement) if (contentIds(at).length) return true; return false; };
  function isEmpty(node, area, x, y) {
    if (onContent(node, area)) return false;
    // Num desenho em canvas, ou achado pela posição, só o módulo sabe
    const studio = radialOwner(area, x, y);
    return studio?.isEmptyAt ? studio.isEmptyAt(x, y) : true;
  }
  // O fundo da área naquele ponto, por baixo do que tiver sido posto ali depois
  function groundAt(area, p) {
    return document.elementsFromPoint(p.x, p.y).find((el) => area.contains(el) && !onContent(el, area) && !(el !== area && el.closest(CONTROL))) || area;
  }

  function areaStep(node, known, own) {
    let spare = null;
    for (let at = node; at && at !== document.body; at = at.parentElement) {
      const canvas = node.tagName === "CANVAS" && { tela: true };
      const { firm, weak } = marksOf(at, known), seletor = [...firm, ...weak].find((s) => all(s, own).length === 1);
      if (!seletor) continue;
      const found = { el: at, step: { seletor, rotulo: at.getAttribute("aria-label") || "", contexto: contextOf(at), area: true, ...canvas } };
      const tag = at.tagName.toLowerCase();
      // A área que recorta o conteúdo não anda com ele; a que anda (o "mundo" da Lousa) não serve de referência
      if (tag === "canvas" || tag === "svg" || getComputedStyle(at).overflow !== "visible") return found;
      spare ||= found;
    }
    return spare || { el: document.body, step: { seletor: "body", rotulo: "", contexto: contextOf(document.body), area: true } };
  }

  // O item sob o ponto e onde nele, em fração
  function targetOf(node, x, y, known, own) {
    // Num menu circular, clicar no setor vale como clicar no ícone aceso
    const ring = node.closest(".pdf-radial-ring");
    const lit = ring?.parentElement.querySelector('.pdf-radial-item[data-hovered="true"]');
    let found = null;
    if (lit) {
      const step = itemStep(lit, known, own);
      if (step) return { ...step, fx: 0.5, fy: 0.5 };
    }
    const near = ring ? null : node.closest(CLICKABLE), box = near?.getBoundingClientRect();
    // Uma caixa grande que reage a cliques (o fundo de uma janela) é área, e não botão
    found = ring ? null : partStep(node, known, own);
    if (!found && near && (near.matches(CONTROL) || box.width <= 420 || box.height <= 160)) {
      const step = itemStep(near, known, own);
      if (step) found = { el: near, step };
    }
    found ||= contentStep(node, known, own);
    if (!found) {
      // Itens feitos com div: o cursor de mãozinha diz que dá para clicar
      let hand = null;
      for (let at = node, n = 0; at && at !== document.body && n < 6 && !/^(canvas|svg)$/i.test(at.tagName) && getComputedStyle(at).cursor === "pointer"; at = at.parentElement, n++) hand = at;
      const step = hand && itemStep(hand, known, own);
      if (step && step.rotulo) found = { el: hand, step };
    }
    found ||= areaStep(node, known, own);
    if (found.step.area) found.step.vazio = isEmpty(node, found.el, x, y);
    const r = found.el.getBoundingClientRect();
    return { ...found.step, ...(found.el.closest('#confirm-modal, [role="alertdialog"]') && { confirma: true }), fx: r.width ? round((x - r.left) / r.width) : 0.5, fy: r.height ? round((y - r.top) / r.height) : 0.5 };
  }

  /* ==================== gravar ==================== */

  const modsOf = (e) => ["ctrl", "shift", "alt", "meta"].filter((m) => e[`${m}Key`]);

  // Começa a gravar. own: o que não entra (seletor); onStep(passo, substitui): um passo novo, ou o último de novo, corrigido;
  // skipKey(e): teclas que não entram; wheel: grava também a roda. Devolve a função que para e entrega o que faltava
  function record({ own = "", onStep, skipKey = () => false, wheel = true }) {
    const started = Date.now(), seen = new Map(everything());
    const known = new Set(); // códigos do que já existia
    document.querySelectorAll("*").forEach((el) => {
      for (const { name, value } of el.attributes) if (/^(data-|on|id$)/.test(name)) madeIn(value).forEach((code) => known.add(code));
      contentIds(el).forEach(({ value }) => known.add(value));
    });
    let g = null, last = null, lastEnd = Date.now(), text = null, number = null, alone = "", mouse = null, marked = null;
    const visited = new WeakSet(); // campos em que se clicou nesta gravação: neles, o lugar do cursor importa
    const mine = (e) => e.isTrusted && e.target instanceof Element && !(own && e.target.closest(own));

    // O que apareceu depois do último passo foi ele que criou
    function noteBorn() {
      const step = last?.step, born = bornSince(seen, started);
      for (const x of born) seen.set(x.id, x);
      if (!step || !born.length || born.length > 8) return; // colou dezenas: não são elementos para chamar pelo nome
      step.cria = [...(step.cria || []), ...born.map((x) => ({ nome: names.nameOf(x.id, x.label), rotulo: x.label, ...(x.attr && { attr: x.attr }) }))];
      onStep(step, true);
    }
    let bornTimers = [];
    function watchBorn() {
      bornTimers.forEach(clearTimeout);
      bornTimers = [60, 350, 1200].map((ms) => setTimeout(noteBorn, ms));
    }

    function emit(step, startedAt = Date.now()) {
      const pause = startedAt - lastEnd;
      // Num desenho em canvas não dá para ver se ele terminou (o 3D calcula a peça): vale o tempo que a pessoa esperou
      if (step.tela && last) step.pausa = Math.min(1500, Math.max(0, pause));
      if (last && pause > 1500) step.espera = Math.min(15000, pause); // um módulo pode ter demorado a abrir
      lastEnd = Date.now();
      last = { step, at: lastEnd };
      noteRadial(step);
      onStep(step, false);
      watchBorn();
    }
    // Abriu um menu circular a partir do vazio: o que se quer é aquele menu, haja o que houver no ponto quando repetir
    function noteRadial(step) {
      if (step.tipo !== "click" || !step.vazio || !(step.botao === 2 || step.ponteiro)) return;
      setTimeout(() => { if (radialOpen()) step.circular = true; }, 150);
    }
    function redo(step) {
      last = { step, at: Date.now() };
      lastEnd = last.at;
      noteRadial(step);
      onStep(step, true);
      watchBorn();
    }

    // Entrega o que ainda era digitado
    function flushText(now = null) {
      flushNumber();
      if (!text) return;
      const { el, before, step } = text, after = now ?? el.value;
      text = null;
      if (before === after) return;
      if (el.tagName === "INPUT") return emit({ tipo: "texto", ...step, texto: after, tudo: true }); // um nome, uma busca: vale como ficou
      let from = 0, end = 0;
      while (from < before.length && from < after.length && before[from] === after[from]) from++;
      while (end < before.length - from && end < after.length - from && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
      const typed = after.slice(from, after.length - end), gone = before.length - end - from;
      if (before && gone === before.length) return emit({ tipo: "texto", ...step, texto: typed, tudo: true });
      // Num texto comprido, só o que mudou: escreve ali sem tocar no resto. Sem clique no campo, vale o cursor de quando repetir
      const place = end === 0 ? "fim" : from === 0 ? "inicio" : from;
      emit({ tipo: "texto", ...step, texto: typed, ...(gone && { apaga: gone }), ...((visited.has(el) || gone) && { onde: place }) });
    }
    function flushNumber() {
      const el = number;
      number = null;
      if (el?.isConnected) emitValue(el);
    }
    function emitValue(el) {
      const item = itemStep(el, known, own), prev = last?.step;
      if (!item) return;
      const step = { tipo: "valor", ...item, ...selectionOf(el), valor: el.value };
      if (prev?.seletor === step.seletor && prev.tipo === "valor" && prev.valor === step.valor) return; // o aviso de saída do campo repete o valor
      if (prev?.seletor === step.seletor && Date.now() - last.at < 60000 && ["valor", "click", "arrasto"].includes(prev.tipo)) redo(step); // o valor diz melhor que o arrasto
      else emit(step);
    }
    // Trecho marcado num campo, antes de um botão ou atalho que age sobre ele
    function flushMarked() {
      const el = marked;
      marked = null;
      if (!isText(el) || !el.isConnected || el.selectionStart === el.selectionEnd) return;
      const item = itemStep(el, known, own), whole = el.selectionStart === 0 && el.selectionEnd === el.value.length;
      if (item) emit({ tipo: "selecao", ...item, ...(whole ? { tudo: true } : { ini: el.selectionStart, fim: el.selectionEnd }) });
    }
    const pageMarked = () => { const sel = window.getSelection?.(); return !!sel && !sel.isCollapsed && !isText(document.activeElement) && !!sel.toString().trim(); };

    function onDown(e) {
      if (!mine(e)) return;
      flushText();
      flushMarked();
      noteBorn();
      alone = "";
      if (isText(e.target)) visited.add(e.target);
      if (g) { g.many = true; return; } // segundo dedo: não é um gesto que se repita
      g = { id: e.pointerId, x: e.clientX, y: e.clientY, at: Date.now(), button: Math.max(0, e.button), kind: e.pointerType, mods: modsOf(e), path: [[0, 0, 0]], from: e.target, target: withElement(targetOf(e.target, e.clientX, e.clientY, known, own), e.target, e.clientX, e.clientY, known, own) };
    }
    function onMove(e) {
      if (!e.isTrusted) return;
      mouse = { x: e.clientX, y: e.clientY };
      if (!g || e.pointerId !== g.id) return;
      const t = Date.now() - g.at;
      if (t - g.path.at(-1)[2] >= 14) g.path.push([Math.round(e.clientX - g.x), Math.round(e.clientY - g.y), t]);
    }
    function onUp(e) {
      if (!g || !e.isTrusted || e.pointerId !== g.id) return;
      const done = g, held = Date.now() - g.at, dx = Math.round(e.clientX - g.x), dy = Math.round(e.clientY - g.y);
      g = null;
      if (done.many) return;
      if (number && number === done.from) return flushNumber(); // controle deslizante: o valor basta
      const select = pageMarked() && { seleciona: true }, field = isText(done.from) && done.from;
      const base = { ...done.target, ...(done.button && { botao: done.button }), ...(done.mods.length && { mods: done.mods }), ...(done.kind && done.kind !== "mouse" && { ponteiro: done.kind }) };
      if (Math.hypot(dx, dy) > MOVED || done.path.some(([x, y]) => Math.hypot(x, y) > MOVED * 2)) {
        done.path.push([dx, dy, held]);
        if (field) marked = field;
        const step = { tipo: "arrasto", ...base, ...select, caminho: thin(done.path) };
        // Levou um botão para dentro de uma área (uma forma do menu para a Lousa): o que importa é onde ele cai
        const under = !step.area && !step.conteudo && !step.parte && !step.elemento && document.elementFromPoint(e.clientX, e.clientY);
        const drop = under && !(own && under.closest(own)) ? areaStep(under, known, own) : null;
        if (drop && drop.el !== document.body && !drop.el.contains(done.from)) {
          const r = drop.el.getBoundingClientRect();
          step.fim = { ...drop.step, fx: round((e.clientX - r.left) / r.width), fy: round((e.clientY - r.top) / r.height) };
        }
        if (step.em === "dom" && step.attr) dropOn(step, e.clientX, e.clientY);
        return emit(step, done.at);
      }
      const prev = last?.step;
      if (prev?.tipo === "click" && prev.seletor === done.target.seletor && done.at - last.at < AGAIN && !done.button && !prev.botao && last.near && Math.hypot(done.x - last.near.x, done.y - last.near.y) < 12) {
        if (field) marked = field;
        redo({ ...prev, ...select, vezes: (prev.vezes || 1) + 1 });
      } else emit({ tipo: "click", ...base, ...(held > HOLD && { segura: Math.min(held, 3000) }), ...(done.menu && { menu: true }) }, done.at);
      last.near = { x: done.x, y: done.y };
    }
    // Soltou um cartão em cima de uma lista: ela também tem o ID dela, e pode estar em outro lugar quando repetir
    function dropOn(step, x, y) {
      const mine = names.idOf(step.elemento);
      for (const node of document.elementsFromPoint(x, y)) {
        if (own && node.closest(own)) continue;
        const at = elementAt(node, x, y);
        if (!at || at.id === mine || node.closest(`[${step.attr}="${CSS.escape(mine || "")}"]`) || getComputedStyle(at.el).pointerEvents === "none") continue;
        const r = at.el.getBoundingClientRect();
        step.fim = { elemento: names.nameOf(at.id, at.label), em: "dom", attr: at.attr, rotulo: at.label, fx: round((x - r.left) / r.width), fy: round((y - r.top) / r.height) };
        return;
      }
    }
    function onCancel(e) { if (g && e.pointerId === g.id && !g.dnd) g = null; } // a página rolou com o dedo
    function onContext(e) { if (g && g.kind !== "mouse" && mine(e)) g.menu = true; } // toque longo do Android

    // Arrastar e soltar do próprio navegador (arquivos e camadas): o ponteiro é cancelado no caminho
    function onDragStart(e) { if (g && mine(e)) g.dnd = true; }
    function onDrop(e) {
      if (!g?.dnd || !mine(e)) return;
      const done = g;
      g = null;
      emit({ tipo: "soltar", ...done.target, destino: targetOf(e.target, e.clientX, e.clientY, known, own) }, done.at);
    }
    function onDragEnd() { if (g?.dnd) g = null; }

    // Enter ou Espaço num botão: chega como clique sem ponteiro. O clique repetido por um rótulo vem logo depois do ponteiro
    function onClick(e) {
      if (!mine(e) || e.detail || g || Date.now() - lastEnd < 400) return;
      const r = e.target.getBoundingClientRect();
      emit({ tipo: "click", ...targetOf(e.target, r.left + r.width / 2, r.top + r.height / 2, known, own) });
    }

    function onBeforeInput(e) {
      if (!mine(e) || !isText(e.target) || text?.el === e.target) return;
      flushText();
      const r = e.target.getBoundingClientRect();
      text = { el: e.target, before: e.target.value, step: targetOf(e.target, r.left + r.width / 2, r.top + r.height / 2, known, own) };
    }
    function onInput(e) { if (mine(e) && isValue(e.target) && e.target.tagName === "INPUT") number = e.target; }
    function onChange(e) {
      if (!mine(e) || !isValue(e.target)) return;
      if (g?.from === e.target) return; // ainda arrastando
      number = null;
      emitValue(e.target);
    }

    function onKeyDown(e) {
      if (!mine(e) || e.isComposing || skipKey(e)) return;
      if (MODIFIERS.includes(e.key)) {
        if (!e.repeat) alone = e.key;
        return;
      }
      alone = "";
      // Enter e Tab num texto: se o app os usa (confirmar um cartão, recuar uma linha), são um passo; senão, só escrevem
      if (/^(Enter|Tab)$/.test(e.key) && e.target.tagName === "TEXTAREA") {
        const mods = modsOf(e), { value } = e.target;
        setTimeout(() => {
          if (!e.defaultPrevented) return;
          flushText(value);
          keyStep(e, mods);
        }, 0);
        return;
      }
      const combo = e.ctrlKey || e.metaKey || e.altKey, field = isText(e.target) || isValue(e.target) || e.target.isContentEditable;
      if (/^(F5|F11|F12|Tab|CapsLock|Dead|Process|Unidentified)$/.test(e.key) || ((e.ctrlKey || e.metaKey) && /^[twnr]$/i.test(e.key))) return;
      if (isText(e.target) && ((e.shiftKey && /^(Arrow|Home|End|Page)/.test(e.key)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a"))) marked = e.target;
      if (field && !(combo && !/^[acvxyz]$/i.test(e.key)) && !(e.key === "Enter" && e.target.tagName === "INPUT")) return; // vira texto
      if (/^(Enter| )$/.test(e.key) && e.target.closest('button, a[href], summary, [role="button"]')) return; // vira clique
      flushText();
      flushMarked();
      keyStep(e, modsOf(e));
    }
    function onKeyUp(e) { // Shift, Ctrl ou Alt sozinhos trocam a opção de um menu circular
      if (e.isTrusted && alone && e.key === alone && !isText(e.target)) keyStep(e, []);
      if (e.key === alone) alone = "";
    }
    function keyStep(e, mods) {
      const prev = last?.step, key = { tecla: e.key, codigo: e.code };
      if (prev?.tipo === "tecla" && prev.tecla === e.key && Date.now() - last.at < 1200 && String(prev.mods || []) === String(mods)) return redo({ ...prev, vezes: (prev.vezes || 1) + 1 });
      // Muitos atalhos valem para o que está sob o mouse
      const under = mouse && document.elementFromPoint(mouse.x, mouse.y);
      const place = under && !(own && under.closest(own)) ? targetOf(under, mouse.x, mouse.y, known, own) : {};
      // Uma tecla que age sobre o que está selecionado (apagar, girar, copiar) vale para aquele elemento
      const studio = active()[0], id = studio?.elementos.selected(), general = (mods.includes("ctrl") || mods.includes("meta")) && /^[vzysanpf]$/i.test(e.key);
      const about = id && !general && !MODIFIERS.includes(e.key) ? { elemento: names.nameOf(id, studio.elementos.list().find((x) => x.id === id)?.label), em: "tecla" } : {};
      emit({ tipo: "tecla", ...place, ...key, ...(mods.length && { mods }), ...about });
    }

    function onWheel(e) {
      if (!mine(e) || g) return;
      alone = "";
      const { deltaX: dx, deltaY: dy, target, clientX, clientY } = e, mods = modsOf(e);
      setTimeout(() => {
        if (!e.defaultPrevented) return; // só a rolagem da página, que não muda nada
        const prev = last?.step;
        if (prev?.tipo === "roda" && Date.now() - last.at < 1200 && String(prev.mods || []) === String(mods)) return redo({ ...prev, dx: prev.dx + dx, dy: prev.dy + dy, vezes: prev.vezes + 1 });
        if (target.isConnected) emit({ tipo: "roda", ...targetOf(target, clientX, clientY, known, own), dx, dy, vezes: 1, ...(mods.length && { mods }) });
      }, 0);
    }

    const events = { pointerdown: onDown, pointermove: onMove, pointerup: onUp, pointercancel: onCancel, contextmenu: onContext, dragstart: onDragStart, drop: onDrop, dragend: onDragEnd, click: onClick, beforeinput: onBeforeInput, input: onInput, change: onChange, keydown: onKeyDown, keyup: onKeyUp, ...(wheel && { wheel: onWheel }) };
    const options = { capture: true, passive: true };
    for (const [type, fn] of Object.entries(events)) window.addEventListener(type, fn, options);
    return () => {
      flushText();
      flushMarked();
      noteBorn();
      bornTimers.forEach(clearTimeout);
      for (const [type, fn] of Object.entries(events)) window.removeEventListener(type, fn, options);
    };
  }

  // Um arrasto longo não precisa de centenas de pontos
  function thin(path) {
    const step = Math.max(1, Math.ceil(path.length / 60));
    return path.filter((_, i) => i % step === 0 || i === path.length - 1);
  }

  /* ==================== repetir ==================== */

  let play = null; // { over, captured, blocked, own, undo }

  // Prepara a repetição: o mouse da pessoa não se mistura (um menu circular fecharia quando ele se afastasse)
  function begin(own = "") {
    end();
    const proto = Element.prototype, original = { setPointerCapture: proto.setPointerCapture, releasePointerCapture: proto.releasePointerCapture, hasPointerCapture: proto.hasPointerCapture };
    // O navegador recusa a captura de um ponteiro que não existe: imitada enquanto dura a repetição
    proto.setPointerCapture = function (id) { if (id === POINTER) play.captured = this; else original.setPointerCapture.call(this, id); };
    proto.releasePointerCapture = function (id) { if (id === POINTER) play.captured = null; else original.releasePointerCapture.call(this, id); };
    proto.hasPointerCapture = function (id) { return id === POINTER ? play?.captured === this : original.hasPointerCapture.call(this, id); };
    const block = (e) => {
      if (!e.isTrusted || !play?.blocked || (play.own && e.target.closest?.(play.own))) return;
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
    };
    const types = ["pointerdown", "pointermove", "pointerup", "pointerover", "pointerout", "pointerenter", "pointerleave", "mousedown", "mousemove", "mouseup", "mouseover", "mouseout", "mouseenter", "mouseleave", "click", "dblclick", "contextmenu", "wheel"];
    for (const type of types) window.addEventListener(type, block, { capture: true, passive: false });
    copied = null;
    play = {
      own, over: null, captured: null, blocked: true,
      undo() {
        Object.assign(proto, original);
        for (const type of types) window.removeEventListener(type, block, { capture: true });
      }
    };
  }
  function end(last = null) {
    // Terminou escrevendo num campo: sair dele conclui a edição, como a pessoa fez ao parar de gravar
    if (play && /^(texto|valor)$/.test(last?.tipo)) document.activeElement?.blur?.();
    play?.undo();
    play = null;
  }

  const buttonsOf = (button) => (button === 2 ? 2 : button === 1 ? 4 : 1);
  function init(p, step, extra) {
    const mods = step.mods || [];
    return { bubbles: true, cancelable: true, composed: true, view: window, clientX: p.x, clientY: p.y, screenX: p.x, screenY: p.y,
      ctrlKey: mods.includes("ctrl"), shiftKey: mods.includes("shift"), altKey: mods.includes("alt"), metaKey: mods.includes("meta"), ...extra };
  }
  const pointer = (el, type, p, step, extra) => el.dispatchEvent(new PointerEvent(type, init(p, step, { pointerId: POINTER, pointerType: step.ponteiro || "mouse", isPrimary: true, width: 1, height: 1, bubbles: !/enter|leave/.test(type), ...extra })));
  const mouseEvent = (el, type, p, step, extra) => el.dispatchEvent(new MouseEvent(type, init(p, step, { bubbles: !/enter|leave/.test(type), ...extra })));
  const chain = (el) => { const list = []; for (; el; el = el.parentElement) list.push(el); return list; };

  function pointOf(el, step) {
    if (step.p) return step.p;
    let r = el.getBoundingClientRect();
    const at = () => ({ x: r.left + r.width * (step.fx ?? 0.5), y: r.top + r.height * (step.fy ?? 0.5) });
    const p = at();
    if (el !== document.body && (p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight)) {
      el.scrollIntoView({ block: "center", inline: "center" });
      r = el.getBoundingClientRect();
      return at();
    }
    return p;
  }
  // O que está sob o ponto, se fizer parte do item; senão, o próprio item
  function hit(el, p) {
    const top = document.elementFromPoint(p.x, p.y);
    return top && el.contains(top) && !(play.own && top.closest(play.own)) ? top : el;
  }

  // Gravado no vazio, continua sendo no vazio: um elemento posto ali depois não recebe o clique
  const aim = (el, step, p) => (step.vazio ? groundAt(el, p) : hit(el, p));

  // O menu circular do vazio é pedido ao módulo, no mesmo ponto: pela tela, um elemento ou uma seleção ali abriria outro menu.
  // Comandos gravados antes desta marca (sem `vazio`): o botão direito numa área também era isso
  function openRadial(el, step, p) {
    const old = step.vazio === undefined && step.area && step.botao === 2 && !step.tela;
    const studio = (step.circular || old) && radialOwner(el, p.x, p.y);
    if (!studio?.openMainRadial) return false;
    // Apertar fora de tudo conclui o texto que se escrevia e fecha o que estava aberto, como um clique de verdade
    const free = down(document.body, p, { ...step, botao: 2 });
    up(document.body, p, { ...step, botao: 2 }, free);
    document.activeElement?.blur?.();
    studio.openMainRadial(p.x, p.y, true);
    return true;
  }

  // Leva o mouse até o ponto, entrando e saindo dos itens: há menus que só reagem com o mouse em cima
  function moveTo(p, step, target, extra = {}) {
    const under = play.captured?.isConnected ? play.captured : target || document.elementsFromPoint(p.x, p.y).find((el) => !(play.own && el.closest(play.own))) || document.body;
    const before = play.over, mouse = !step.ponteiro;
    if (before !== under) {
      const olds = chain(before), news = chain(under);
      if (before?.isConnected) {
        pointer(before, "pointerout", p, step, { relatedTarget: under });
        if (mouse) mouseEvent(before, "mouseout", p, step, { relatedTarget: under });
      }
      for (const el of olds) if (!news.includes(el)) { pointer(el, "pointerleave", p, step); if (mouse) mouseEvent(el, "mouseleave", p, step); }
      pointer(under, "pointerover", p, step, { relatedTarget: before });
      if (mouse) mouseEvent(under, "mouseover", p, step, { relatedTarget: before });
      for (const el of news.reverse()) if (!olds.includes(el)) { pointer(el, "pointerenter", p, step); if (mouse) mouseEvent(el, "mouseenter", p, step); }
      play.over = under;
    }
    pointer(under, "pointermove", p, step, { button: -1, buttons: 0, ...extra });
    if (mouse) mouseEvent(under, "mousemove", p, step, { buttons: 0, ...extra });
  }

  function down(el, p, step, count = 1) {
    const button = step.botao || 0, extra = { button, buttons: buttonsOf(button) };
    const free = pointer(el, "pointerdown", p, step, extra);
    // Muitos módulos redesenham o item ao ser apertado: o resto vale para o que ficou no lugar dele
    if (!el.isConnected) el = document.elementFromPoint(p.x, p.y) || document.body;
    if (free && mouseEvent(el, "mousedown", p, step, { ...extra, detail: count }) && !button) {
      const focus = el.closest('input, textarea, select, button, a[href], [tabindex], [contenteditable="true"]');
      if (focus) focus.focus({ preventScroll: true });
      else document.activeElement?.blur?.();
    }
    return free;
  }
  function up(el, p, step, free, count = 1) {
    const button = step.botao || 0;
    pointer(el, "pointerup", p, step, { button, buttons: 0 });
    if (free) mouseEvent(el, "mouseup", p, step, { button, buttons: 0, detail: count });
  }
  const releaseAt = (p, spare) => {
    const at = play.captured?.isConnected ? play.captured : document.elementFromPoint(p.x, p.y) || spare;
    play.captured = null;
    return at;
  };

  // Os eventos de mentira não marcam texto: quem marca é a página, quando o mouse de verdade passa
  function caretAt(p) {
    const at = document.caretPositionFromPoint?.(p.x, p.y);
    if (at) return [at.offsetNode, at.offset];
    const range = document.caretRangeFromPoint?.(p.x, p.y);
    return range && [range.startContainer, range.startOffset];
  }
  function selectBetween(p, q) {
    const a = caretAt(p), b = caretAt(q);
    if (a && b) window.getSelection().setBaseAndExtent(...a, ...b);
  }
  function selectWord(p) {
    const at = caretAt(p), sel = window.getSelection();
    if (!at) return;
    sel.collapse(...at);
    sel.modify?.("move", "backward", "word");
    sel.modify?.("extend", "forward", "word");
  }

  // O que o navegador faz sozinho depois de uma tecla de verdade, e não faz depois de uma de mentira
  let copied = null;
  async function afterKey(el, step) {
    const mods = step.mods || [], letter = step.tecla.toLowerCase();
    if (letter === "enter" && !mods.length && el.tagName === "INPUT" && el.isConnected) { // confirma o campo e envia o formulário
      el.dispatchEvent(new Event("change", { bubbles: true }));
      if (el.form?.isConnected) el.form.requestSubmit?.();
      return;
    }
    const type = { c: "copy", x: "cut", v: "paste" }[letter];
    if (!type || !(mods.includes("ctrl") || mods.includes("meta")) || mods.includes("alt")) return;
    const data = new DataTransfer();
    if (type === "paste") {
      if (copied) for (const kind of copied.types) data.setData(kind, copied.getData(kind));
      else { // copiado antes, fora desta repetição
        const text = await Promise.race([navigator.clipboard?.readText?.().catch(() => ""), sleep(1500)]);
        if (text) data.setData("text/plain", text);
      }
    }
    el.dispatchEvent(new ClipboardEvent(type, { bubbles: true, cancelable: true, composed: true, clipboardData: data }));
    if (type === "paste") return;
    if (!data.types.length) data.setData("text/plain", window.getSelection().toString());
    copied = data;
    const text = data.getData("text/plain");
    if (text) navigator.clipboard?.writeText?.(text).catch(() => {});
  }

  const RUN = {
    async click(el, step) {
      const p = pointOf(el, step);
      if (openRadial(el, step, p)) return;
      const times = Math.min(step.vezes || 1, 30), button = step.botao || 0;
      for (let n = 1; n <= times; n++) {
        if (n > 1) await sleep(70);
        if (n === 2 && step.seleciona) selectWord(p);
        const target = el.isConnected ? aim(el, step, p) : document.elementFromPoint(p.x, p.y) || document.body;
        moveTo(p, step, target);
        const free = down(target, p, step, n);
        if (step.segura || step.menu) await sleep(Math.max(step.segura || 0, step.menu ? 550 : 0));
        if (step.menu && target.isConnected) mouseEvent(target, "contextmenu", p, step, { button: 0 });
        // Pode ter saído da tela ao apertar: soltar vale para o que ficou no lugar
        const at = target.isConnected && !play.captured ? target : releaseAt(p, target), same = target.isConnected;
        play.captured = null;
        up(at, p, step, free, n);
        if (button === 2) mouseEvent(at.isConnected ? at : document.body, "contextmenu", p, step, { button, buttons: 0 });
        else if (button) mouseEvent(at, "auxclick", p, step, { button, buttons: 0, detail: n });
        else if (same && target.isConnected && !step.menu) {
          mouseEvent(target, "click", p, step, { detail: n });
          if (n === 2 && target.isConnected) mouseEvent(target, "dblclick", p, step, { detail: 2 });
        }
      }
    },

    async arrasto(el, step) {
      const p = pointOf(el, step), target = aim(el, step, p), path = step.caminho?.length ? step.caminho : [[0, 0, 0]], stop = path.at(-1);
      const box = step.fim && (step.fim.elemento ? placeOf(step.fim, names.idOf(step.fim.elemento), play.own)?.el : find(step.fim, play.own)), end = box && pointOf(box, step.fim), miss = end ? [end.x - p.x - stop[0], end.y - p.y - stop[1]] : [0, 0];
      moveTo(p, step, target);
      const free = down(target, p, step), extra = { buttons: buttonsOf(step.botao || 0) };
      let now = p;
      for (let i = 1; i < path.length; i++) {
        await sleep(Math.max(8, Math.min(30, path[i][2] - path[i - 1][2])));
        const part = i / (path.length - 1);
        now = { x: p.x + path[i][0] + miss[0] * part, y: p.y + path[i][1] + miss[1] * part };
        moveTo(now, step, null, extra);
      }
      if (step.seleciona) selectBetween(p, now);
      await sleep(30);
      up(releaseAt(now, target), now, step, free);
    },

    async soltar(el, step) {
      const to = find(step.destino, play.own);
      if (!to) return "destino";
      const p = pointOf(el, step), from = hit(el, p), q = pointOf(to, step.destino), target = hit(to, q), data = new DataTransfer();
      const send = (node, type, at) => node.dispatchEvent(new DragEvent(type, init(at, step, { dataTransfer: data })));
      send(from, "dragstart", p);
      await sleep(40);
      for (const type of ["dragenter", "dragover", "drop"]) send(target, type, q);
      if (from.isConnected) send(from, "dragend", q);
    },

    async tecla(el, step) {
      if (el) {
        const p = pointOf(el, step);
        moveTo(p, step, hit(el, p));
      }
      for (let n = 0; n < Math.min(step.vezes || 1, 50); n++) {
        if (n) await sleep(30);
        const at = document.activeElement || document.body, keys = { key: step.tecla, code: step.codigo };
        const mine = { [`${{ Control: "ctrl" }[step.tecla] || step.tecla.toLowerCase()}Key`]: true };
        if (at.dispatchEvent(new KeyboardEvent("keydown", init({ x: 0, y: 0 }, step, { ...keys, ...(MODIFIERS.includes(step.tecla) && mine) })))) await afterKey(at, step);
        (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keyup", init({ x: 0, y: 0 }, step, keys)));
      }
    },

    async texto(el, step) {
      // O campo pode ter sido trocado por outro igual que já está em uso
      const field = isText(el) ? el : isText(document.activeElement) ? document.activeElement : null;
      if (!field) return "campo";
      if (document.activeElement !== field) field.focus({ preventScroll: true });
      const { length } = field.value, gone = Math.min(step.apaga || 0, length), at = field.selectionStart;
      if (step.tudo) field.select();
      else if (step.onde === "fim") field.setSelectionRange(length - gone, length);
      else if (step.onde === "inicio") field.setSelectionRange(0, gone);
      else if (step.onde != null) field.setSelectionRange(Math.min(step.onde, length), Math.min(step.onde + gone, length));
      else if (gone) field.setSelectionRange(Math.max(0, at - gone), at);
      const { selectionStart: a, selectionEnd: b } = field;
      if (!step.texto && a === b) return;
      const ok = step.texto ? document.execCommand("insertText", false, step.texto) : document.execCommand("delete", false);
      if (ok) return;
      field.setRangeText(step.texto, a, b, "end");
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: step.texto }));
    },

    async selecao(el, step) {
      el.focus({ preventScroll: true });
      if (step.tudo) el.select();
      else el.setSelectionRange(Math.min(step.ini, el.value.length), Math.min(step.fim, el.value.length));
    },

    async valor(el, step) {
      el.focus?.({ preventScroll: true });
      el.value = step.valor;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    },

    async roda(el, step) {
      const p = pointOf(el, step), times = Math.min(Math.max(1, step.vezes || 1), 40);
      moveTo(p, step, hit(el, p));
      for (let n = 0; n < times; n++) {
        if (n) await sleep(16);
        hit(el, p).dispatchEvent(new WheelEvent("wheel", init(p, step, { deltaX: step.dx / times, deltaY: step.dy / times })));
      }
    }
  };

  // Espera o item parar no lugar: com a tela ainda rolando ou abrindo, um menu recém-aberto se fecharia
  async function steady(el) {
    const place = () => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); };
    for (let n = 0, before = place(); n < 30 && el.isConnected; n++) {
      await sleep(50);
      const now = place();
      if (now === before) return;
      before = now;
    }
  }

  // Faz um passo no item já encontrado. Devolve "" ou o que faltou
  async function perform(step, el, p = null) {
    if (p) step = { ...step, p, vazio: false };
    if (el) await steady(el);
    if (el && !el.isConnected) el = find(step, play.own) || el; // redesenhado enquanto se esperava
    return (await (RUN[step.tipo] || RUN.click)(el, step)) || "";
  }

  /* ==================== em palavras ==================== */

  const NAMES = { ctrl: "Ctrl", shift: "Shift", alt: "Alt", meta: "Win", Control: "Ctrl", " ": "Espaço", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
  const keyName = (step) => [...(step.mods || []), step.tecla.length === 1 ? step.tecla.toUpperCase() : step.tecla].map((k) => NAMES[k] || k).join("+");

  // Em vez de um ID, o elemento pode ser escolhido na hora de repetir
  const ID_NAMES = { "@selecionado": "o selecionado", "@ultimo": "o último criado", "@ponto": "o que estiver no lugar" };

  // { verb, name }: "Botão direito em" e "Formas". O nome vazio quer dizer um ponto da área
  function describe(step) {
    if (step.circular) return { verb: "Abrir", name: "menu circular" };
    const who = step.elemento && (step.em === "selecao" ? "" : ID_NAMES[step.elemento] || `${step.elemento}${step.rotulo && step.em !== "alca" && step.em !== "tecla" ? ` · ${step.rotulo}` : ""}`);
    const place = who && step.em !== "dentro" ? (step.parte ? `alça de ${who}` : who) : step.parte ? "alça do elemento" : step.area ? step.rotulo || (step.vazio ? "um ponto vazio" : "") : step.rotulo || (/textarea|input/i.test(step.seletor) ? "campo de texto" : "item sem nome");
    if (step.tipo === "tecla") return { verb: "Tecla", name: keyName(step) + (step.vezes > 1 ? ` (${step.vezes}×)` : "") };
    if (step.tipo === "selecao") return { verb: "Selecionar o texto de", name: place };
    if (step.tipo === "texto" && !step.texto) return { verb: "Apagar texto em", name: place };
    if (step.tipo === "texto") return { verb: step.tudo ? "Escrever" : "Digitar", name: step.texto.length > 40 ? `${step.texto.slice(0, 40)}…` : step.texto || "nada" };
    if (step.tipo === "valor") return { verb: `Mudar ${step.rotulo || "o controle"} para`, name: step.valor };
    const mods = (step.mods || []).map((m) => `${NAMES[m]}+`).join("");
    const verb = step.tipo === "arrasto" ? (step.botao ? "Arrastar com o botão direito" : "Arrastar") : step.tipo === "soltar" ? "Arrastar e soltar" : step.tipo === "roda" ? "Girar a roda em"
      : step.botao === 2 ? "Botão direito em" : step.botao ? "Botão do meio em" : step.vezes === 2 ? "Clique duplo em" : step.vezes > 2 ? `${step.vezes} cliques em` : step.segura ? "Segurar" : "Clique em";
    return { verb: mods + verb, name: place };
  }

  // Uma tecla vale para o elemento selecionado: seleciona-o antes. Devolve se ele existe
  function selectElement(id) {
    const studio = active().find((s) => s.elementos.list().some((x) => x.id === id));
    return !!studio && (studio.elementos.selected() === id || studio.elementos.select(id));
  }
  const selectedNow = () => active()[0]?.elementos.selected() || null;

  window.PaperGestures = { useNames: (source) => { names = source; }, everything, bornSince, placeOf, reserveOf, selectElement, selectedNow, ID_NAMES,
    record, begin, end, perform, find, describe, shown, isOff, setBlocked: (on) => { if (play) play.blocked = on; } };
})();
