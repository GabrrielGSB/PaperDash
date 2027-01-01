/* Visão Geral: cartões, ordem e edição deles, mapas e a miniatura da Lousa. */

const PENCIL_ICON = `<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/></svg>`;

// Campos de texto da Visão Geral. `list`: guardado como lista, um item por linha na edição
const OVERVIEW_FIELDS = [
  { id: "tldr", label: "Resumo", text: "text-brand-600 dark:text-brand-400" },
  { id: "problem", label: "Problema Atacado", text: "text-amber-600 dark:text-amber-400" },
  { id: "core_idea", label: "Ideia Central", text: "text-emerald-600 dark:text-emerald-400" },
  { id: "contributions", label: "Contribuições", list: true, text: "text-brand-600 dark:text-brand-400", dot: "text-brand-500" },
  { id: "assumptions", label: "Premissas Estruturais", list: true, text: "text-sky-600 dark:text-sky-400", dot: "text-sky-500" },
  { id: "limitations", label: "Limitações & Restrições", list: true, text: "text-rose-600 dark:text-rose-400", dot: "text-rose-500", border: "border-rose-200/80 dark:border-rose-900/50" }
];

// APP.overviewEdit = { paperId, field, draft }: o rascunho sobrevive quando a tela é redesenhada
function overviewEditing(field) {
  const edit = APP.overviewEdit;
  return edit && edit.paperId === APP.currentPaper?.paper_id && edit.field === field ? edit : null;
}

function overviewCardHTML(f, ov) {
  const edit = overviewEditing(f.id);
  const items = f.list ? (ov[f.id] || []) : [];
  const btn = "px-3 py-1.5 rounded-lg text-xs transition";
  const quiet = `${btn} font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200`;
  const empty = `<p class="text-sm italic text-slate-500 dark:text-slate-500">Vazio. Clique no lápis para escrever.</p>`;
  const body = edit
    ? `<textarea id="overview-field-editor" data-typing-rise="1" aria-label="${escapeHtml(f.label)}" oninput="onOverviewFieldInput(this)" onkeydown="onOverviewFieldKey(event)" placeholder="${f.list ? "Um item por linha" : "Escreva aqui"}" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed" style="min-height:110px;resize:vertical">${escapeHtml(edit.draft)}</textarea>
       <p class="mt-1.5 text-xs text-slate-500 dark:text-slate-400">${f.list ? "Um item por linha. " : ""}Equações entre $ e $. Ctrl+Enter salva, Esc cancela.</p>`
    : f.list
      ? (items.length ? `<ul class="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          ${items.map(c => `<li class="flex items-start gap-2"><span class="${f.dot} mt-1">•</span><span>${renderRichText(c)}</span></li>`).join("")}
        </ul>` : empty)
      : (ov[f.id] ? `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed" style="white-space:pre-line">${renderRichText(ov[f.id])}</p>` : empty);
  return `
    <div ${edit ? "" : `ondblclick="onOverviewCardDblClick(event, '${f.id}')"`} data-card="${f.id}" class="ov-card p-5 rounded-2xl bg-white dark:bg-slate-900 border ${f.border || "border-slate-200 dark:border-slate-800"} shadow-sm">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
        <div class="text-xs font-bold uppercase tracking-wider ${f.text}">${f.label}${f.list ? ` (${items.length})` : ""}</div>
        <div class="sunk-buttons flex items-center gap-1.5">
          ${edit ? `
            <button type="button" onclick="cancelOverviewEdit()" class="${quiet}">Cancelar</button>
            <button type="button" onclick="saveOverviewEdit()" class="${btn} font-semibold bg-brand-600 text-white">Salvar</button>
          ` : `<button type="button" onclick="startOverviewEdit('${f.id}')" title="Editar" aria-label="Editar ${escapeHtml(f.label)}" class="${quiet}">${PENCIL_ICON}</button>`}
        </div>
      </div>
      ${body}
    </div>
  `;
}

// Disposição dos cartões: linhas com um ou mais cartões. Quem fica sozinho na linha ocupa a largura toda.
// Vale para todos os documentos deste aparelho
const OVERVIEW_LAYOUT_KEY = "paperdash-visao-geral-layout";
const OVERVIEW_ROW_MAX = 3;
const OVERVIEW_DEFAULT_ROWS = [["tldr", "progress"], ["problem", "core_idea"], ["contributions", "assumptions"], ["limitations"], ["board"], ["argument"], ["prerequisites"]];

function overviewLayout() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(OVERVIEW_LAYOUT_KEY)); } catch (_) { /* guardado com defeito: volta ao padrão */ }
  const known = OVERVIEW_DEFAULT_ROWS.flat();
  const seen = new Set();
  const keep = (id) => known.includes(id) && !seen.has(id) && seen.add(id);
  const rows = (Array.isArray(saved) ? saved : OVERVIEW_DEFAULT_ROWS).map(row => (Array.isArray(row) ? row.filter(keep) : [])).filter(row => row.length);
  return [...rows, ...known.filter(id => !seen.has(id)).map(id => [id])];
}

// Leva o cartão `id` para junto de `anchor`: "left" e "right" na mesma linha, "above" e "below" numa linha só dele
function moveOverviewCard(rows, id, anchor, side) {
  if (id === anchor) return rows;
  const next = rows.map(row => row.filter(i => i !== id));
  const at = next.findIndex(row => row.includes(anchor));
  if (at < 0) return rows;
  if (side === "left" || side === "right") next[at].splice(next[at].indexOf(anchor) + (side === "right" ? 1 : 0), 0, id);
  else next.splice(at + (side === "below" ? 1 : 0), 0, [id]);
  return next.filter(row => row.length);
}

// Onde o cartão cairia com o mouse em (x, y): { anchor, side, line }; `line` é o traço que mostra o lugar
function overviewDropTarget(id, x, y) {
  const rows = [...document.querySelectorAll("#overview-rows > .ov-row")].map(el => ({
    box: el.getBoundingClientRect(),
    stacked: getComputedStyle(el).flexDirection === "column",
    cards: [...el.children].map(card => ({ id: card.dataset.card, box: card.getBoundingClientRect() }))
  }));
  if (!rows.length) return null;
  const between = (row, side) => {
    const anchor = row.cards.find(c => c.id !== id);
    return anchor && { anchor: anchor.id, side, line: { x: row.box.left, y: side === "above" ? row.box.top - 10 : row.box.bottom + 6, w: row.box.width, h: 4 } };
  };
  const row = rows.find(r => y <= r.box.bottom + 8) || rows[rows.length - 1];
  const others = row.cards.filter(c => c.id !== id);
  if (!others.length) return null; // em cima do próprio lugar
  const edge = Math.min(40, row.box.height * 0.25);
  const upper = y < row.box.top + row.box.height / 2;
  if (row.stacked || others.length >= OVERVIEW_ROW_MAX || y < row.box.top + edge || y > row.box.bottom - edge) return between(row, upper ? "above" : "below");
  const card = row.cards.find(c => x <= c.box.right + 8) || row.cards[row.cards.length - 1];
  if (card.id === id) return null;
  const side = x < card.box.left + card.box.width / 2 ? "left" : "right";
  return { anchor: card.id, side, line: { x: side === "left" ? card.box.left - 10 : card.box.right + 6, y: card.box.top, w: 4, h: card.box.height } };
}

// Reposiciona os cartões que já estão na tela (os mapas não são desenhados de novo), deslizando até o lugar novo
function applyOverviewLayout(ghostBox, movedId) {
  const root = document.getElementById("overview-rows");
  if (!root) return;
  const cards = new Map([...root.querySelectorAll("[data-card]")].map(el => [el.dataset.card, el]));
  const before = new Map([...cards].map(([id, el]) => [id, el.getBoundingClientRect()]));
  if (ghostBox) before.set(movedId, ghostBox);
  const rows = overviewLayout().map(row => row.filter(id => cards.has(id))).filter(row => row.length);
  root.replaceChildren(...rows.map(row => {
    const el = document.createElement("div");
    el.className = "ov-row";
    row.forEach(id => {
      if (id !== "progress") return el.appendChild(cards.get(id));
      el.insertAdjacentHTML("beforeend", overviewProgressHTML(row.length > 1));
    });
    return el;
  }));
  const editor = document.getElementById("overview-field-editor");
  if (editor) growOverviewEditor(editor);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  root.querySelectorAll("[data-card]").forEach(el => {
    const old = before.get(el.dataset.card), now = el.getBoundingClientRect();
    if (!old || (Math.abs(old.left - now.left) < 1 && Math.abs(old.top - now.top) < 1)) return;
    el.animate([{ transform: `translate(${old.left - now.left}px, ${old.top - now.top}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  });
}

// Arrastar um cartão. Fora do texto, basta puxar; sobre o texto (e no toque) é preciso segurar um instante,
// para continuar dando para selecionar palavras e rolar a página
function startOverviewDrag(e) {
  const card = e.target.closest("[data-card]");
  if (!card || e.button !== 0 || !e.isPrimary) return;
  if (e.target.closest("button, a, input, textarea, select, [onclick]")) return;
  const id = card.dataset.card;
  const touch = e.pointerType === "touch";
  const mustHold = touch || !!e.target.closest("p, li, pre");
  const start = { x: e.clientX, y: e.clientY };
  const last = { ...start };
  const box = card.getBoundingClientRect();
  let ghost = null, line = null, target = null, moved = false, raf = 0;

  const lift = () => {
    window.getSelection()?.removeAllRanges();
    ghost = card.cloneNode(true);
    ghost.querySelectorAll("[id]").forEach(el => { if (!el.closest("svg")) el.removeAttribute("id"); });
    ghost.classList.add("ov-ghost");
    Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    line = document.createElement("div");
    line.className = "ov-drop-line";
    line.hidden = true;
    document.body.append(ghost, line);
    document.body.classList.add("ov-dragging");
    card.classList.add("ov-lifted");
    raf = requestAnimationFrame(follow);
  };
  // A cada quadro: o cartão segue o mouse, a página rola perto das bordas e o traço mostra onde ele cai
  const follow = () => {
    raf = requestAnimationFrame(follow);
    ghost.style.transform = `translate(${last.x - start.x}px, ${last.y - start.y}px) scale(1.01)`;
    if (!moved) return;
    if (last.y < 90) window.scrollBy(0, -14);
    else if (last.y > window.innerHeight - 90) window.scrollBy(0, 14);
    target = overviewDropTarget(id, last.x, last.y);
    line.hidden = !target;
    if (target) Object.assign(line.style, { left: `${target.line.x}px`, top: `${target.line.y}px`, width: `${target.line.w}px`, height: `${target.line.h}px` });
  };
  const timer = mustHold ? setTimeout(lift, touch ? 350 : 250) : 0;

  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    last.x = ev.clientX;
    last.y = ev.clientY;
    const far = Math.hypot(last.x - start.x, last.y - start.y) > 5;
    if (ghost) {
      moved ||= far;
      ev.preventDefault();
    } else if (far) {
      if (mustHold) return end(); // mexeu antes de segurar: é seleção de texto ou rolagem
      moved = true;
      lift();
    }
  };
  const end = () => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", drop);
    window.removeEventListener("pointercancel", end);
    window.removeEventListener("blur", end);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("touchmove", still);
    ghost?.remove();
    line?.remove();
    card.classList.remove("ov-lifted");
    document.body.classList.remove("ov-dragging");
  };
  const drop = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    const ghostBox = ghost?.getBoundingClientRect();
    const place = moved && ghost ? overviewDropTarget(id, ev.clientX, ev.clientY) : null;
    end();
    if (!place) return;
    localStorage.setItem(OVERVIEW_LAYOUT_KEY, JSON.stringify(moveOverviewCard(overviewLayout(), id, place.anchor, place.side)));
    applyOverviewLayout(ghostBox, id);
  };
  const key = (ev) => {
    if (ev.key !== "Escape" || !ghost) return;
    ev.preventDefault();
    ev.stopPropagation();
    end();
  };
  const still = (ev) => { if (ghost && ev.cancelable) ev.preventDefault(); }; // no toque, a página não rola junto
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", drop);
  window.addEventListener("pointercancel", end);
  window.addEventListener("blur", end);
  window.addEventListener("keydown", key, true);
  window.addEventListener("touchmove", still, { passive: false });
}

function overviewBoardHTML() {
  return `
    <div data-card="board" class="ov-card p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
        <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Lousa</div>
        <span id="overview-board-count" class="text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums"></span>
      </div>
      <div id="overview-board-thumb" class="ov-board" role="img" aria-label="Miniatura da Lousa"></div>
      <div id="overview-board-kinds" class="flex flex-wrap items-center gap-3 mt-3 text-xs text-slate-500 dark:text-slate-400"></div>
    </div>
  `;
}

// Atalhos do topo, na ordem em que aparecem
const OVERVIEW_SHORTCUTS = [
  { id: "progress", label: "Progresso" },
  { id: "tldr", label: "Resumo" },
  { id: "problem", label: "Problema" },
  { id: "core_idea", label: "Ideia Central" },
  { id: "contributions", label: "Contribuições" },
  { id: "assumptions", label: "Premissas" },
  { id: "limitations", label: "Limitações" },
  { id: "board", label: "Lousa" },
  { id: "argument", label: "Mapa do Argumento" },
  { id: "prerequisites", label: "Mapa de Pré-Requisitos" }
];
const OVERVIEW_HIDDEN_KEY = "paperdash-visao-geral-hidden"; // como a ordem dos cartões, vale para todos os documentos

function overviewHidden() {
  try {
    const saved = JSON.parse(localStorage.getItem(OVERVIEW_HIDDEN_KEY));
    return Array.isArray(saved) ? OVERVIEW_SHORTCUTS.map(l => l.id).filter(id => saved.includes(id)) : [];
  } catch (_) {
    return [];
  }
}

// A barra do topo: os atalhos e, à direita, o símbolo que abre a gaveta das seções ocultas
function overviewNavHTML() {
  const hidden = overviewHidden();
  const items = OVERVIEW_SHORTCUTS.filter(l => (APP.overviewAvailable || []).includes(l.id));
  const away = items.filter(l => hidden.includes(l.id));
  const base = "px-3 py-1.5 rounded-xl text-xs font-medium transition";
  const quiet = "text-slate-600 dark:text-slate-300";
  const open = !!APP.overviewTrayOpen && away.length > 0;
  return `
    <div id="overview-bar" class="bg-white dark:bg-slate-900 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
      <div class="flex items-center gap-2">
        <div id="overview-nav" onwheel="onOverviewNavWheel(event)" onscroll="APP.overviewNavScroll = this.scrollLeft" class="ov-nav sunk-buttons flex items-center gap-1.5">
          ${items.filter(l => !hidden.includes(l.id)).map(l => `<button type="button" data-goto="${l.id}" onclick="onOverviewShortcut(event, '${l.id}')" title="Clique para ir até a seção; dois cliques para ocultar" class="${base} ${APP.overviewFocus === l.id ? "bg-brand-600 text-white" : quiet}">${l.label}</button>`).join("")}
        </div>
        ${away.length ? `<div class="sunk-buttons shrink-0">
          <button type="button" id="overview-tray-btn" onclick="toggleOverviewTray()" aria-expanded="${open}" aria-controls="overview-tray" title="Seções ocultas" aria-label="Seções ocultas: ${away.length}" class="inline-flex items-center gap-1.5 ${base} ${quiet}">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.600 5.100A10.500 10.500 0 0 1 12 5c6 0 9.500 7 9.500 7a16 16 0 0 1-2.600 3.500M6.500 6.500C4 8.200 2.500 12 2.500 12S6 19 12 19a9.500 9.500 0 0 0 5.400-1.600M9.900 9.900a3 3 0 0 0 4.200 4.200"/></svg>
            <span class="tabular-nums">${away.length}</span>
          </button>
        </div>` : ""}
      </div>
      ${away.length ? `<div id="overview-tray" class="ov-tray" data-open="${open}"><div>
        <div class="sunk-buttons flex flex-wrap items-center gap-1.5 pt-2">
          <span class="text-xs text-slate-500 dark:text-slate-400">Ocultas:</span>
          ${away.map(l => `<button type="button" onclick="showOverviewCard('${l.id}')" title="Mostrar de novo" class="${base} ${quiet}">${l.label}</button>`).join("")}
        </div>
      </div></div>` : ""}
    </div>
  `;
}

// Refaz só a barra; os atalhos que ficaram deslizam até o lugar novo
function refreshOverviewNav() {
  const bar = document.getElementById("overview-bar");
  if (!bar) return;
  const lefts = new Map([...bar.querySelectorAll("[data-goto]")].map(b => [b.dataset.goto, b.getBoundingClientRect().left]));
  bar.outerHTML = overviewNavHTML();
  const nav = document.getElementById("overview-nav");
  nav.scrollLeft = APP.overviewNavScroll || 0;
  if (overviewCalm()) return;
  nav.querySelectorAll("[data-goto]").forEach(b => {
    const shift = lefts.get(b.dataset.goto) - b.getBoundingClientRect().left;
    if (Math.abs(shift) > 1) b.animate([{ transform: `translateX(${shift}px)` }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  });
}

function overviewCalm() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// Um clique leva à seção; dois a ocultam. O primeiro espera um instante: se a página rolasse logo, o segundo cairia fora do botão
function onOverviewShortcut(e, id) {
  const wait = onOverviewShortcut.wait;
  clearTimeout(wait?.timer);
  onOverviewShortcut.wait = null;
  if (wait?.id === id || e.detail > 1) return hideOverviewCard(id);
  if (e.detail === 0) return goToOverviewCard(id); // pelo teclado
  onOverviewShortcut.wait = { id, timer: setTimeout(() => { onOverviewShortcut.wait = null; goToOverviewCard(id); }, 280) };
}

function hideOverviewCard(id) {
  if (overviewEditing(id) || APP.editingMermaidKind === id) return showToast("Salve ou cancele a edição desta seção antes de ocultá-la.", "info");
  const hidden = overviewHidden();
  if (hidden.includes(id)) return;
  const button = document.querySelector(`#overview-nav [data-goto="${id}"]`);
  if (button && !overviewCalm()) shatterButton(button);
  localStorage.setItem(OVERVIEW_HIDDEN_KEY, JSON.stringify([...hidden, id]));
  if (APP.overviewFocus === id) APP.overviewFocus = null;
  refreshOverviewNav();
  document.getElementById("overview-tray-btn")?.classList.add("ov-tray-pulse");
  const card = document.querySelector(`#overview-rows [data-card="${id}"]`);
  if (!card) return;
  const leave = () => {
    if (!card.isConnected) return;
    card.remove();
    applyOverviewLayout();
  };
  if (overviewCalm()) return leave();
  card.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.9)" }], { duration: 260, easing: "ease-in", fill: "forwards" }).onfinish = leave;
}

function showOverviewCard(id) {
  localStorage.setItem(OVERVIEW_HIDDEN_KEY, JSON.stringify(overviewHidden().filter(i => i !== id)));
  renderActiveModule();
  if (overviewCalm()) return;
  const pop = [{ opacity: 0, transform: "scale(0.85)" }, { opacity: 1, transform: "none" }];
  document.querySelectorAll(`#overview-nav [data-goto="${id}"], #overview-rows [data-card="${id}"]`).forEach(el => el.animate(pop, { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }));
}

function toggleOverviewTray() {
  APP.overviewTrayOpen = !APP.overviewTrayOpen;
  document.getElementById("overview-tray")?.setAttribute("data-open", String(APP.overviewTrayOpen));
  document.getElementById("overview-tray-btn")?.setAttribute("aria-expanded", String(APP.overviewTrayOpen));
}

// Quebra um botão em cacos: cada um é uma cópia dele recortada em triângulo, a partir do ponto da batida
function shatterButton(button) {
  const box = button.getBoundingClientRect(), look = getComputedStyle(button);
  const edge = [[0, 0], [28, 0], [61, 0], [100, 0], [100, 58], [100, 100], [72, 100], [36, 100], [0, 100], [0, 44]];
  const hit = [46, 52];
  edge.forEach((from, i) => {
    const to = edge[(i + 1) % edge.length];
    const shard = document.createElement("div");
    shard.className = "ov-shard";
    shard.setAttribute("aria-hidden", "true");
    shard.textContent = button.textContent.trim();
    Object.assign(shard.style, {
      left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`, lineHeight: `${box.height}px`,
      background: look.background, color: look.color, font: look.font, borderRadius: look.borderRadius,
      clipPath: `polygon(${[hit, from, to].map(([x, y]) => `${x}% ${y}%`).join(", ")})`,
      transformOrigin: `${(hit[0] + from[0] + to[0]) / 3}% ${(hit[1] + from[1] + to[1]) / 3}%`
    });
    shard.style.lineHeight = `${box.height}px`; // `font` traz a altura de linha junto
    document.body.appendChild(shard);
    const dx = ((from[0] + to[0]) / 2 - hit[0]) * 0.22, dy = ((from[1] + to[1]) / 2 - hit[1]) * 0.12;
    const spin = (Math.random() - 0.5) * 36;
    shard.animate([
      { transform: "none", opacity: 0.45 },
      { transform: `translate(${dx}px, ${dy + 14}px) rotate(${spin}deg)`, opacity: 0 }
    ], { duration: 480, easing: "cubic-bezier(0.3, 0.6, 0.5, 1)", fill: "forwards" }).onfinish = () => shard.remove();
  });
}

// A roda do mouse anda os atalhos para o lado; chegando na ponta, ela volta a rolar a página
function onOverviewNavWheel(e) {
  const nav = e.currentTarget;
  if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // já é um gesto para o lado
  const step = -(e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY); // para cima vai à direita; para baixo, à esquerda
  const end = nav.scrollWidth - nav.clientWidth;
  if (step < 0 ? nav.scrollLeft <= 0 : nav.scrollLeft >= end - 1) return;
  e.preventDefault();
  nav.scrollLeft += step;
}

// Atalhos do topo: levam a tela até o cartão, no meio do espaço livre abaixo do menu superior
function goToOverviewCard(id) {
  const card = document.querySelector(`#overview-rows [data-card="${id}"]`);
  if (!card) return;
  APP.overviewFocus = id;
  refreshOverviewNav();
  const nav = document.getElementById("overview-nav"), button = nav?.querySelector(`[data-goto="${id}"]`);
  if (button) nav.scrollTo({ left: button.offsetLeft - (nav.clientWidth - button.offsetWidth) / 2, behavior: "smooth" });
  const calm = overviewCalm();
  const top = Math.max(0, document.getElementById("app-header")?.getBoundingClientRect().bottom || 0);
  const box = card.getBoundingClientRect();
  const free = window.innerHeight - top;
  // Cartão mais alto que a tela: mostra o começo dele
  const place = box.height + 32 > free ? top + 16 : top + (free - box.height) / 2;
  window.scrollTo({ top: Math.max(0, window.scrollY + box.top - place), behavior: calm ? "auto" : "smooth" });
  document.querySelectorAll(".ov-found").forEach(el => el.classList.remove("ov-found"));
  void card.offsetWidth; // recomeça o brilho se for o mesmo cartão
  card.classList.add("ov-found");
}

// O quadro do documento aberto, inteiro (mesmo com um grupo aberto na Lousa), sem mexer no estado da Lousa
async function currentBoardRecord() {
  const id = BoardEditor.getBoardId();
  let rec = BoardEditor.board?.board_id === id ? BoardEditor.board : APP.boardMemory[id];
  const root = rec === BoardEditor.board && BoardEditor._groupStack?.[0];
  if (root) rec = { ...rec, nodes: root.parentNodes || rec.nodes, arrows: root.parentArrows || rec.arrows, strokes: root.parentStrokes || rec.strokes, cadShapes: root.parentCadShapes || rec.cadShapes };
  if (!rec && DB.available) rec = await DB.getBoard(id).catch(() => null);
  const list = (key) => (Array.isArray(rec?.[key]) ? rec[key] : []);
  return { viewport: { panX: 0, panY: 0, zoom: 1 }, ...rec, board_id: id, nodes: list("nodes"), arrows: list("arrows"), strokes: list("strokes"), cadShapes: list("cadShapes") };
}

function boardKindCounts(board) {
  const nodes = (type) => board.nodes.filter(n => n.type === type).length;
  const images = nodes("image"), models = nodes("model3d");
  return [
    ["Blocos e textos", board.nodes.length - images - models], ["Imagens", images], ["Modelos 3D", models],
    ["Setas", board.arrows.length], ["Traços", board.strokes.filter(s => s.pen !== "smudge").length], ["Formas CAD", board.cadShapes.length]
  ].filter(([, n]) => n);
}

// Miniatura da Lousa: a própria Lousa desenha os elementos aqui dentro, reduzidos para caber e sem interação
async function renderOverviewBoard() {
  const thumb = document.getElementById("overview-board-thumb");
  if (!thumb || typeof BoardEditor === "undefined") return;
  const board = await currentBoardRecord();
  await Promise.all([...new Set(board.nodes.filter(n => n.assetId).map(n => n.assetId))].map(id => ImageStore.load(id)));
  // Enquanto lia, a tela pode ter mudado de aba ou de documento
  if (!thumb.isConnected || APP.activeTab !== "visao-geral" || board.board_id !== BoardEditor.getBoardId()) return;

  const kinds = boardKindCounts(board);
  const total = kinds.reduce((sum, [, n]) => sum + n, 0);
  document.getElementById("overview-board-count").textContent = total === 1 ? "1 elemento" : `${total} elementos`;
  document.getElementById("overview-board-kinds").innerHTML = kinds.map(([label, n]) => `<span>${label}: ${n}</span>`).join("");
  thumb.classList.toggle("is-empty", !total);
  if (!total) { thumb.textContent = "A Lousa está vazia."; return; }
  try {
    drawBoardThumb(thumb, board);
  } catch (err) {
    console.warn("Aviso ao desenhar a miniatura da Lousa:", err);
    thumb.classList.add("is-empty");
    thumb.textContent = "Não foi possível desenhar a miniatura.";
  }
}

function drawBoardThumb(thumb, board) {
  const BE = BoardEditor;
  BE.loadPrefs();
  thumb.innerHTML = `
    <div class="board-viewport board-export-stage" data-board-bg="${escapeHtml(BE.bgStyle || "dots")}" style="background-size:${BE.backgroundSizeCss()}" inert>
      <div class="board-world">
      </div>
    </div>`;
  // A Lousa desenha o que estiver em `board`: troca só durante o desenho e devolve tudo como estava
  const kept = { board: BE.board, selectedItems: BE.selectedItems, editingNodeId: BE.editingNodeId, _groupStack: BE._groupStack, _customShapeDraft: BE._customShapeDraft };
  const area = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  try {
    Object.assign(BE, { board, selectedItems: [], editingNodeId: null, _groupStack: [], _customShapeDraft: null });
    BE.settleBoard();
    const add = (kind, list, extra) => list.forEach(item => {
      const b = BE.getElementBox(kind, item);
      if (!b) return;
      area.minX = Math.min(area.minX, b.minX - extra);
      area.minY = Math.min(area.minY, b.minY - extra);
      area.maxX = Math.max(area.maxX, b.maxX + extra);
      area.maxY = Math.max(area.maxY, b.maxY + extra);
    });
    add("node", board.nodes, 8);
    add("arrow", board.arrows, 16);
    add("stroke", board.strokes, 10);
    add("cad", board.cadShapes, 10);
    const world = thumb.querySelector(".board-world"), total = board.nodes.length + board.arrows.length + board.strokes.length + board.cadShapes.length;
    if (total > 600 && Number.isFinite(area.minX)) {
      // Lousa grande: a pintura da visão de longe, já do tamanho do cartão
      const w = area.maxX - area.minX, h = area.maxY - area.minY, picture = BE.farSnapshot(area, Math.min(1, 1400 / w, 900 / h), { board });
      picture.style.cssText = `position:absolute; left:${area.minX}px; top:${area.minY}px; width:${w}px; height:${h}px; max-width:none;`;
      world.append(picture);
    } else {
      const { nodes, slices } = BE.drawApart(board), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.innerHTML = `<defs>${BE.svgDefs()}</defs>`;
      slices.className = "board-slices";
      world.append(nodes, slices, svg);
    }
  } finally {
    Object.assign(BE, kept);
  }
  if (!Number.isFinite(area.minX)) return;
  const world = thumb.querySelector(".board-world");
  const fit = () => {
    const w = area.maxX - area.minX, h = area.maxY - area.minY, room = 16;
    const scale = Math.min(1, (thumb.clientWidth - room * 2) / w, (thumb.clientHeight - room * 2) / h);
    if (!(scale > 0)) return;
    const x = (thumb.clientWidth - w * scale) / 2 - area.minX * scale, y = (thumb.clientHeight - h * scale) / 2 - area.minY * scale;
    world.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
  };
  fit();
  thumb._fit?.disconnect();
  thumb._fit = new ResizeObserver(fit); // a largura muda quando o cartão troca de lugar
  thumb._fit.observe(thumb);
}

// Progresso da Trilha de Seções: a mesma conta (e a mesma barra animada) do topo da Trilha
function overviewProgressHTML(round) {
  const sections = APP.currentPaper.sections || [];
  if (!sections.length) return "";
  const stMap = APP.currentUserState?.section_status || {};
  const done = sections.filter(sec => stMap[sec.id] === "understood").length;
  const target = (done / sections.length) * 100;
  const anim = APP.progressAnim?.paperId === APP.currentPaper.paper_id ? APP.progressAnim : null;
  const lead = anim ? anim.leadPct : target;
  const bar = anim ? anim.currentPct : target;
  // Ao lado de outro cartão a barra vira um círculo; sozinho na linha, continua reta
  if (round) return `
    <div data-card="progress" class="ov-card ov-card-round p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
      <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Progresso de Leitura</div>
      <div class="ov-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="52"/><circle id="sections-ring-lead" class="lead" cx="60" cy="60" r="52" pathLength="100" style="stroke-dashoffset:${100 - lead}"/><circle id="sections-ring-bar" class="fill" cx="60" cy="60" r="52" pathLength="100" style="stroke-dashoffset:${100 - bar}"/></svg>
        <span><b id="sections-ring-text">${Math.round(bar)}%</b>${done} de ${sections.length}</span>
      </div>
    </div>
  `;
  return `
    <div data-card="progress" class="ov-card p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
      <div class="flex items-center justify-between gap-2 flex-wrap mb-3">
        <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Progresso de Leitura</div>
        <span id="sections-progress-text" class="text-sm font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">${Math.round(bar)}% (${done}/${sections.length})</span>
      </div>
      <div class="relative h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
        <div id="sections-progress-lead" class="absolute inset-y-0 left-0 bg-indigo-300 dark:bg-brand-200/80 rounded-full" style="width: ${lead.toFixed(2)}%"></div>
        <div id="sections-progress-bar" class="absolute inset-y-0 left-0 bg-brand-600 dark:bg-brand-500 rounded-full" style="width: ${bar.toFixed(2)}%"></div>
      </div>
    </div>
  `;
}

function buildOverviewHTML() {
  const ov = APP.currentPaper.overview || {};
  const cards = {
    progress: APP.currentPaper.sections?.length ? "progress" : "",
    board: typeof BoardEditor !== "undefined" ? overviewBoardHTML() : "",
    argument: ov.argument_map_mermaid || APP.editingMermaidKind === "argument" ? `
        <div data-card="argument" class="ov-card p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Mapa do Argumento</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Fluxo lógico sintetizado em diagrama interativo.</p>
            </div>
            <div class="sunk-buttons flex items-center gap-1.5">
              ${APP.editingMermaidKind === "argument" ? `
                <button type="button" onclick="cancelOverviewMermaidEdit()" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Cancelar</button>
                <button type="button" onclick="saveOverviewMermaidEdit('argument')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">Salvar</button>
              ` : `
                <button type="button" onclick="openOverviewMermaidZoom('argument')" title="Ampliar e dar zoom" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zm0-11v6m-3-3h6"/></svg>
                  <span>Zoom</span>
                </button>
                <button type="button" onclick="startOverviewMermaidEdit('argument')" title="Editar" aria-label="Editar o mapa" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">${PENCIL_ICON}</button>
                <button type="button" onclick="APP.showMermaidCode = !APP.showMermaidCode; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  ${APP.showMermaidCode ? "Ver Diagrama" : "Ver Código"}
                </button>
              `}
            </div>
          </div>
          ${APP.editingMermaidKind === "argument"
        ? `<textarea id="overview-mermaid-editor-argument" oninput="onOverviewMermaidInput('argument', this)" data-typing-rise="1" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  A[&quot;Início&quot;] --> B[&quot;Fim&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(APP.mermaidDrafts?.[mermaidDraftKey("argument")] ?? ov.argument_map_mermaid ?? "")}</textarea>`
        : (APP.showMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.argument_map_mermaid)}</pre>`
          : `<div id="mermaid-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">Renderizando fluxograma...</div>`)
      }
        </div>
      ` : "",
    prerequisites: ov.prerequisites_map_mermaid || APP.editingMermaidKind === "prerequisites" ? `
        <div data-card="prerequisites" class="ov-card p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 class="text-sm font-bold text-slate-900 dark:text-white">Mapa de Pré-Requisitos</h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">Critérios de conhecimento prévio necessários para compreender os conceitos do documento.</p>
            </div>
            <div class="sunk-buttons flex items-center gap-1.5">
              ${APP.editingMermaidKind === "prerequisites" ? `
                <button type="button" onclick="cancelOverviewMermaidEdit()" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">Cancelar</button>
                <button type="button" onclick="saveOverviewMermaidEdit('prerequisites')" class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">Salvar</button>
              ` : `
                <button type="button" onclick="openOverviewMermaidZoom('prerequisites')" title="Ampliar e dar zoom" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16zm0-11v6m-3-3h6"/></svg>
                  <span>Zoom</span>
                </button>
                <button type="button" onclick="startOverviewMermaidEdit('prerequisites')" title="Editar" aria-label="Editar o mapa" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">${PENCIL_ICON}</button>
                <button type="button" onclick="APP.showPrereqMermaidCode = !APP.showPrereqMermaidCode; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
                  ${APP.showPrereqMermaidCode ? "Ver Diagrama" : "Ver Código"}
                </button>
              `}
            </div>
          </div>
          ${APP.editingMermaidKind === "prerequisites"
        ? `<textarea id="overview-mermaid-editor-prerequisites" oninput="onOverviewMermaidInput('prerequisites', this)" data-typing-rise="1" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  P1[&quot;Base&quot;] --> P2[&quot;Conceito&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(APP.mermaidDrafts?.[mermaidDraftKey("prerequisites")] ?? ov.prerequisites_map_mermaid ?? "")}</textarea>`
        : (APP.showPrereqMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.prerequisites_map_mermaid)}</pre>`
          : `<div id="mermaid-prereq-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">Renderizando fluxograma...</div>`)
      }
        </div>
      ` : ""
  };
  OVERVIEW_FIELDS.forEach(f => { cards[f.id] = overviewCardHTML(f, ov); });
  APP.overviewAvailable = OVERVIEW_SHORTCUTS.map(l => l.id).filter(id => cards[id]);
  const hidden = overviewHidden();
  const rows = overviewLayout().map(row => row.filter(id => cards[id] && !hidden.includes(id))).filter(row => row.length);

  return `
    <div class="space-y-6">
      ${overviewNavHTML()}

      <div id="overview-rows" class="ov-rows" onpointerdown="startOverviewDrag(event)">
        ${rows.map(row => `<div class="ov-row">${row.map(id => id === "progress" ? overviewProgressHTML(row.length > 1) : cards[id]).join("")}</div>`).join("")}
      </div>

      ${(!ov.argument_map_mermaid && APP.editingMermaidKind !== "argument") || (!ov.prerequisites_map_mermaid && APP.editingMermaidKind !== "prerequisites") ? `
        <div class="flex flex-wrap items-center gap-2">
          ${!ov.argument_map_mermaid && APP.editingMermaidKind !== "argument" ? `
            <button type="button" onclick="startOverviewMermaidEdit('argument')" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-brand-400 transition">+ Adicionar Mapa do Argumento</button>
          ` : ""}
          ${!ov.prerequisites_map_mermaid && APP.editingMermaidKind !== "prerequisites" ? `
            <button type="button" onclick="startOverviewMermaidEdit('prerequisites')" class="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:border-brand-400 transition">+ Adicionar Mapa de Pré-Requisitos</button>
          ` : ""}
        </div>
      ` : ""}
    </div>
  `;
}

function growOverviewEditor(ta) {
  ta.style.height = "auto";
  ta.style.height = `${ta.scrollHeight + 2}px`;
}

function onOverviewFieldInput(ta) {
  if (APP.overviewEdit) APP.overviewEdit.draft = ta.value;
  growOverviewEditor(ta);
}

function onOverviewFieldKey(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    cancelOverviewEdit();
  } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    saveOverviewEdit();
  }
}

function onOverviewCardDblClick(e, field) {
  if (e.target.closest("button, a, [onclick]")) return;
  startOverviewEdit(field);
}

async function startOverviewEdit(field) {
  const f = OVERVIEW_FIELDS.find(i => i.id === field);
  if (!f || !APP.currentPaper || overviewEditing(field)) return;
  // Outro campo aberto: guarda o que foi escrito nele antes de trocar
  if (APP.overviewEdit && overviewEditing(APP.overviewEdit.field)) await saveOverviewEdit(true);
  const value = APP.currentPaper.overview?.[field];
  APP.overviewEdit = {
    paperId: APP.currentPaper.paper_id,
    field,
    draft: f.list ? (value || []).map(v => String(v).replace(/\s*\n\s*/g, " ")).join("\n") : String(value || "")
  };
  renderActiveModule();
  const ta = document.getElementById("overview-field-editor");
  if (!ta) return;
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);
}

function cancelOverviewEdit() {
  APP.overviewEdit = null;
  renderActiveModule();
}

async function saveOverviewEdit(quiet = false) {
  const edit = APP.overviewEdit;
  const paper = APP.currentPaper;
  const f = OVERVIEW_FIELDS.find(i => i.id === edit?.field);
  if (!f || !paper || !overviewEditing(f.id)) return;
  paper.overview = paper.overview || {};
  paper.overview[f.id] = f.list ? edit.draft.split("\n").map(l => l.trim()).filter(Boolean) : edit.draft.trim();
  delete paper._isBlankProject; // com texto próprio, importar um documento não pode mais apagar este projeto
  APP.overviewEdit = null;
  if (!quiet) renderActiveModule();
  if (DB.available) {
    try {
      await DB.savePaper(paper);
    } catch (err) {
      console.warn("Erro ao salvar a Visão Geral no IndexedDB:", err);
      showToast("Texto atualizado só na memória: não foi possível gravar neste aparelho.", "error");
      return;
    }
  }
  if (!quiet) showToast(`${f.label}: texto salvo.`, "success");
}

function startOverviewMermaidEdit(kind) {
  if (kind !== "argument" && kind !== "prerequisites") return;
  APP.editingMermaidKind = kind;
  renderActiveModule();
  requestAnimationFrame(() => {
    const ta = document.getElementById(`overview-mermaid-editor-${kind}`);
    if (ta) ta.focus();
  });
}

// O texto do mapa em edição sobrevive aos redesenhos, como o rascunho dos outros campos
const mermaidDraftKey = (kind) => `${APP.currentPaper?.paper_id}:${kind}`;

function onOverviewMermaidInput(kind, textarea) {
  (APP.mermaidDrafts ||= {})[mermaidDraftKey(kind)] = textarea.value;
}

function cancelOverviewMermaidEdit() {
  delete APP.mermaidDrafts?.[mermaidDraftKey(APP.editingMermaidKind)];
  APP.editingMermaidKind = null;
  renderActiveModule();
}

async function saveOverviewMermaidEdit(kind) {
  if (!APP.currentPaper) return;
  const field = kind === "prerequisites" ? "prerequisites_map_mermaid" : "argument_map_mermaid";
  const ta = document.getElementById(`overview-mermaid-editor-${kind}`);
  const val = (ta?.value || "").trim();
  if (!val) {
    showToast("O código Mermaid não pode ficar vazio.", "error");
    return;
  }
  APP.currentPaper.overview = APP.currentPaper.overview || {};
  APP.currentPaper.overview[field] = val;
  delete APP.mermaidDrafts?.[mermaidDraftKey(kind)];
  APP.editingMermaidKind = null;
  if (kind === "prerequisites") APP.showPrereqMermaidCode = false;
  else APP.showMermaidCode = false;

  delete APP.currentPaper._isBlankProject;
  const saved = await persistPaper(APP.currentPaper);
  renderActiveModule();
  if (saved) showToast(kind === "prerequisites" ? "Mapa de Pré-Requisitos salvo." : "Mapa do Argumento salvo.", "success");
}

function postRenderOverview() {
  const editor = document.getElementById("overview-field-editor");
  if (typeof initTypingRiseMirrors === "function") initTypingRiseMirrors(document.getElementById("main-content"));
  if (editor) growOverviewEditor(editor);
  const nav = document.getElementById("overview-nav");
  if (nav) nav.scrollLeft = APP.overviewNavScroll || 0; // redesenhar não perde o lugar
  renderOverviewBoard();
  const code = APP.currentPaper?.overview?.argument_map_mermaid;
  if (code && !APP.showMermaidCode && APP.editingMermaidKind !== "argument") {
    renderMermaidDiagram("mermaid-target", code);
  }
  const prereqCode = APP.currentPaper?.overview?.prerequisites_map_mermaid;
  if (prereqCode && !APP.showPrereqMermaidCode && APP.editingMermaidKind !== "prerequisites") {
    renderMermaidDiagram("mermaid-prereq-target", prereqCode);
  }
}

const OVERVIEW_MERMAID_ZOOM = {
  scale: 1,
  panX: 0,
  panY: 0,
  bound: false
};

function applyOverviewMermaidZoomTransform() {
  const stage = document.getElementById("overview-mermaid-zoom-stage");
  const pct = document.getElementById("overview-mermaid-zoom-pct");
  if (stage) {
    stage.style.transform = `translate(${OVERVIEW_MERMAID_ZOOM.panX}px, ${OVERVIEW_MERMAID_ZOOM.panY}px) scale(${OVERVIEW_MERMAID_ZOOM.scale})`;
  }
  if (pct) pct.textContent = `${Math.round(OVERVIEW_MERMAID_ZOOM.scale * 100)}%`;
}

function resetOverviewMermaidZoom() {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  const stage = document.getElementById("overview-mermaid-zoom-stage");
  if (!vp || !stage) return;
  const vw = vp.clientWidth;
  const vh = vp.clientHeight;
  const sw = stage.offsetWidth || 1;
  const sh = stage.offsetHeight || 1;
  const fit = Math.min(1.6, Math.max(0.5, Math.min((vw - 40) / sw, (vh - 40) / sh)));
  OVERVIEW_MERMAID_ZOOM.scale = Number(fit.toFixed(2));
  OVERVIEW_MERMAID_ZOOM.panX = Math.round((vw - sw * OVERVIEW_MERMAID_ZOOM.scale) / 2);
  OVERVIEW_MERMAID_ZOOM.panY = Math.round((vh - sh * OVERVIEW_MERMAID_ZOOM.scale) / 2);
  applyOverviewMermaidZoomTransform();
}

function zoomOverviewMermaidAt(nextScale, clientX, clientY) {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  const clamped = Math.min(5, Math.max(0.25, nextScale));
  const r = vp.getBoundingClientRect();
  const mx = clientX - r.left;
  const my = clientY - r.top;
  const old = OVERVIEW_MERMAID_ZOOM.scale;
  OVERVIEW_MERMAID_ZOOM.panX = mx - (mx - OVERVIEW_MERMAID_ZOOM.panX) * (clamped / old);
  OVERVIEW_MERMAID_ZOOM.panY = my - (my - OVERVIEW_MERMAID_ZOOM.panY) * (clamped / old);
  OVERVIEW_MERMAID_ZOOM.scale = clamped;
  applyOverviewMermaidZoomTransform();
}

function stepOverviewMermaidZoom(delta) {
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  const r = vp.getBoundingClientRect();
  zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale + delta, r.left + r.width / 2, r.top + r.height / 2);
}

function bindOverviewMermaidZoomEvents() {
  if (OVERVIEW_MERMAID_ZOOM.bound) return;
  const vp = document.getElementById("overview-mermaid-zoom-viewport");
  if (!vp) return;
  OVERVIEW_MERMAID_ZOOM.bound = true;

  const pointers = new Map();
  let panDrag = null;
  let pinch = null;

  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    const factor = Math.min(1.22, Math.max(0.82, Math.exp(-e.deltaY * 0.0022)));
    zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale * factor, e.clientX, e.clientY);
  }, { passive: false });

  vp.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { vp.setPointerCapture(e.pointerId); } catch (_) { }
    if (pointers.size === 2) {
      panDrag = null;
      const pts = Array.from(pointers.values());
      pinch = {
        dist: Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2
      };
      return;
    }
    if (pointers.size === 1) {
      vp.style.cursor = "grabbing";
      panDrag = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        origX: OVERVIEW_MERMAID_ZOOM.panX,
        origY: OVERVIEW_MERMAID_ZOOM.panY
      };
    }
  });

  vp.addEventListener("pointermove", (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const newDist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      OVERVIEW_MERMAID_ZOOM.panX += midX - pinch.midX;
      OVERVIEW_MERMAID_ZOOM.panY += midY - pinch.midY;
      zoomOverviewMermaidAt(OVERVIEW_MERMAID_ZOOM.scale * (newDist / pinch.dist), midX, midY);
      pinch = { dist: newDist, midX, midY };
      return;
    }
    if (panDrag && e.pointerId === panDrag.pointerId) {
      OVERVIEW_MERMAID_ZOOM.panX = panDrag.origX + (e.clientX - panDrag.startX);
      OVERVIEW_MERMAID_ZOOM.panY = panDrag.origY + (e.clientY - panDrag.startY);
      applyOverviewMermaidZoomTransform();
    }
  });

  const endPtr = (e) => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (panDrag && e.pointerId === panDrag.pointerId) {
      panDrag = null;
      vp.style.cursor = "grab";
    }
  };
  vp.addEventListener("pointerup", endPtr);
  vp.addEventListener("pointercancel", endPtr);
}

async function openOverviewMermaidZoom(kind) {
  const ov = APP.currentPaper?.overview || {};
  const isPrereq = kind === "prerequisites";
  const code = isPrereq ? ov.prerequisites_map_mermaid : ov.argument_map_mermaid;
  if (!code) return;

  const titleEl = document.getElementById("overview-mermaid-zoom-title");
  if (titleEl) titleEl.textContent = isPrereq ? "Mapa de Pré-Requisitos" : "Mapa do Argumento";

  openModal("overview-mermaid-zoom-modal");
  bindOverviewMermaidZoomEvents();
  await renderMermaidDiagram("overview-mermaid-zoom-target", code);

  const svg = document.querySelector("#overview-mermaid-zoom-target svg");
  if (svg) {
    svg.style.maxWidth = "none";
    const vb = svg.viewBox?.baseVal;
    if (vb && vb.width > 0 && vb.height > 0) {
      svg.style.width = `${Math.round(vb.width)}px`;
      svg.style.height = `${Math.round(vb.height)}px`;
    } else {
      svg.style.height = "auto";
    }
  }
  requestAnimationFrame(() => resetOverviewMermaidZoom());
}

function closeOverviewMermaidZoom() {
  closeModal("overview-mermaid-zoom-modal");
}
