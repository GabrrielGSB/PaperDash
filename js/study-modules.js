/* -------------------------------------------------------------------------
   MÓDULO 1: VISÃO GERAL & MAPA
------------------------------------------------------------------------- */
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
  const empty = `<p class="text-sm italic text-slate-400 dark:text-slate-500">Vazio. Clique no lápis para escrever.</p>`;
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
const OVERVIEW_LAYOUT_KEY = "paperdash-overview-layout";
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
const OVERVIEW_HIDDEN_KEY = "paperdash-overview-hidden"; // como a ordem dos cartões, vale para todos os documentos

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
  const missing = [...new Set(board.nodes.filter(n => n.assetId && !BoardEditor.assetCache.has(n.assetId)).map(n => n.assetId))];
  if (DB.available) await Promise.all(missing.map(async id => {
    const rec = await DB.getBoardAsset(id).catch(() => null);
    if (rec?.data_url) BoardEditor.assetCache.set(id, rec.data_url);
  }));
  // Enquanto lia, a tela pode ter mudado de aba ou de documento
  if (!thumb.isConnected || APP.activeTab !== "overview" || board.board_id !== BoardEditor.getBoardId()) return;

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
        <div id="board-nodes"></div>
        <svg id="board-svg" overflow="visible" width="1" height="1" class="relative z-10 pointer-events-none"></svg>
      </div>
    </div>`;
  const nodes = thumb.querySelector("#board-nodes"), svg = thumb.querySelector("#board-svg");
  // A Lousa desenha o que estiver em `board`: troca só durante o desenho e devolve tudo como estava
  const kept = { board: BE.board, selectedItems: BE.selectedItems, editingNodeId: BE.editingNodeId, _groupStack: BE._groupStack, _cppFloatingOutputs: BE._cppFloatingOutputs, _customShapeDraft: BE._customShapeDraft };
  const area = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  try {
    Object.assign(BE, { board, selectedItems: [], editingNodeId: null, _groupStack: [], _cppFloatingOutputs: null, _customShapeDraft: null });
    BE.renderNodesAndSvg();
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
  } finally {
    Object.assign(BE, kept);
    // Estes nomes são da Lousa de verdade
    nodes.removeAttribute("id");
    svg.removeAttribute("id");
  }
  svg.querySelectorAll("#board-anchor-overlay, #board-guides-overlay").forEach(el => el.remove());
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
        ? `<textarea id="overview-mermaid-editor-argument" data-typing-rise="1" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  A[&quot;Início&quot;] --> B[&quot;Fim&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(ov.argument_map_mermaid || "")}</textarea>`
        : (APP.showMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.argument_map_mermaid)}</pre>`
          : `<div id="mermaid-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-400">Renderizando fluxograma...</div>`)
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
        ? `<textarea id="overview-mermaid-editor-prerequisites" data-typing-rise="1" rows="8" spellcheck="false" placeholder="flowchart TD&#10;  P1[&quot;Base&quot;] --> P2[&quot;Conceito&quot;]" class="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500 leading-relaxed">${escapeHtml(ov.prerequisites_map_mermaid || "")}</textarea>`
        : (APP.showPrereqMermaidCode
          ? `<pre class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto text-slate-700 dark:text-slate-300">${escapeHtml(ov.prerequisites_map_mermaid)}</pre>`
          : `<div id="mermaid-prereq-target" class="min-h-[120px] flex items-center justify-center text-xs text-slate-400">Renderizando fluxograma...</div>`)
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

function cancelOverviewMermaidEdit() {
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
  APP.editingMermaidKind = null;
  if (kind === "prerequisites") APP.showPrereqMermaidCode = false;
  else APP.showMermaidCode = false;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar diagrama no IndexedDB:", err);
      showToast("Diagrama atualizado em memória (erro ao gravar no IndexedDB).", "info");
    }
  }
  renderActiveModule();
  showToast(kind === "prerequisites" ? "Mapa de Pré-Requisitos salvo." : "Mapa do Argumento salvo.", "success");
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

/* -------------------------------------------------------------------------
   MÓDULO 2: GLOSSÁRIO & NOTAÇÃO
------------------------------------------------------------------------- */
function isGlossaryArchived(id) {
  return !!(APP.currentUserState?.archived_glossary?.[id]);
}

function getArchivedGlossaryCount() {
  const list = APP.currentPaper?.glossary || [];
  return list.reduce((acc, g) => acc + (isGlossaryArchived(g.id) ? 1 : 0), 0);
}

async function toggleGlossaryArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};

  const wasArchived = !!APP.currentUserState.archived_glossary[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_glossary[id];
  } else {
    APP.currentUserState.archived_glossary[id] = true;
  }

  if (APP.glossaryShowArchived && getArchivedGlossaryCount() === 0) {
    APP.glossaryShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Definição reativada no glossário." : "Definição arquivada.", "info");
}

function toggleGlossaryArchivedView() {
  APP.glossaryShowArchived = !APP.glossaryShowArchived;
  renderActiveModule();
}

function getGlossaryGroups() {
  const groups = APP.currentUserState?.glossary_groups;
  return Array.isArray(groups) ? groups : [];
}

function getGlossaryItemGroupIds(id) {
  const map = APP.currentUserState?.glossary_item_groups;
  return Array.isArray(map?.[id]) ? map[id] : [];
}

function setGlossaryGroupFilter(groupId) {
  APP.glossaryGroup = groupId || "all";
  renderActiveModule();
}

function openGlossaryGroupModal(groupId = null) {
  if (!APP.currentPaper) return;
  const groups = getGlossaryGroups();
  const existing = groupId ? groups.find(g => g.id === groupId) : null;
  APP.glossaryGroupModalEditId = existing ? existing.id : null;
  APP.glossaryGroupModalSelectedIds = new Set();

  const list = APP.currentPaper.glossary || [];
  if (existing) {
    list.forEach(item => {
      if (getGlossaryItemGroupIds(item.id).includes(existing.id)) {
        APP.glossaryGroupModalSelectedIds.add(item.id);
      }
    });
  }

  const titleEl = document.getElementById("glossary-group-modal-title");
  const nameInput = document.getElementById("glossary-group-name-input");
  const filterInput = document.getElementById("glossary-group-filter-input");
  const deleteBtn = document.getElementById("glossary-group-delete-btn");

  if (titleEl) titleEl.textContent = existing ? "Editar Grupo do Glossário" : "Novo Grupo do Glossário";
  if (nameInput) nameInput.value = existing ? existing.name : "";
  if (filterInput) filterInput.value = "";
  if (deleteBtn) deleteBtn.classList.toggle("hidden", !existing);

  renderGlossaryGroupModalItems();
  openModal("glossary-group-modal");
  setTimeout(() => nameInput?.focus(), 40);
}

function renderGlossaryGroupModalItems() {
  const container = document.getElementById("glossary-group-items-list");
  if (!container || !APP.currentPaper) return;
  const q = (document.getElementById("glossary-group-filter-input")?.value || "").trim().toLowerCase();
  const list = (APP.currentPaper.glossary || []).filter(g => {
    if (!q) return true;
    return (g.term || "").toLowerCase().includes(q)
      || (g.display || "").toLowerCase().includes(q)
      || (g.meaning || "").toLowerCase().includes(q);
  });

  if (!list.length) {
    container.innerHTML = `<div class="p-4 text-center text-xs text-slate-400">Nenhuma definição encontrada.</div>`;
    return;
  }

  container.innerHTML = list.map(g => {
    const checked = APP.glossaryGroupModalSelectedIds.has(g.id);
    const archived = isGlossaryArchived(g.id);
    return `
      <label class="flex items-center gap-2.5 p-2 rounded-xl border cursor-pointer transition ${checked
        ? 'border-brand-400 bg-brand-50/70 dark:bg-brand-950/30 dark:border-brand-700'
        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'}">
        <input type="checkbox" ${checked ? "checked" : ""}
          onchange="toggleGlossaryGroupModalItem('${escapeHtml(g.id)}', this.checked)"
          class="rounded border-slate-300 text-brand-600 focus:ring-brand-500" />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="text-xs font-bold text-slate-900 dark:text-white truncate">${escapeHtml(g.display || g.term || g.id)}</span>
            ${archived ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-300">Arquivada</span>` : ""}
          </div>
          <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${escapeHtml(g.meaning || "")}</div>
        </div>
      </label>
    `;
  }).join("");
}

function toggleGlossaryGroupModalItem(id, checked) {
  if (checked) APP.glossaryGroupModalSelectedIds.add(id);
  else APP.glossaryGroupModalSelectedIds.delete(id);
  renderGlossaryGroupModalItems();
}

async function saveGlossaryGroupModal() {
  if (!APP.currentPaper) return;
  const nameInput = document.getElementById("glossary-group-name-input");
  const name = (nameInput?.value || "").trim();
  if (!name) {
    showToast("Digite um nome para o grupo.", "error");
    nameInput?.focus();
    return;
  }

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!Array.isArray(APP.currentUserState.glossary_groups)) APP.currentUserState.glossary_groups = [];
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};

  let groupId = APP.glossaryGroupModalEditId;
  const isNew = !groupId;
  if (isNew) {
    groupId = "ggrp_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    APP.currentUserState.glossary_groups.push({ id: groupId, name });
  } else {
    const grp = APP.currentUserState.glossary_groups.find(g => g.id === groupId);
    if (grp) grp.name = name;
  }

  const list = APP.currentPaper.glossary || [];
  list.forEach(item => {
    const cur = Array.isArray(APP.currentUserState.glossary_item_groups[item.id])
      ? APP.currentUserState.glossary_item_groups[item.id].filter(gid => gid !== groupId)
      : [];
    if (APP.glossaryGroupModalSelectedIds.has(item.id)) {
      cur.push(groupId);
    }
    if (cur.length) APP.currentUserState.glossary_item_groups[item.id] = cur;
    else delete APP.currentUserState.glossary_item_groups[item.id];
  });

  APP.glossaryGroup = groupId;
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast(isNew ? `Grupo "${name}" criado.` : `Grupo "${name}" atualizado.`, "success");
}

async function deleteEditingGlossaryGroup() {
  const groupId = APP.glossaryGroupModalEditId;
  if (!groupId || !APP.currentUserState) return;
  APP.currentUserState.glossary_groups = getGlossaryGroups().filter(g => g.id !== groupId);
  const map = APP.currentUserState.glossary_item_groups || {};
  Object.keys(map).forEach(itemId => {
    const next = (map[itemId] || []).filter(gid => gid !== groupId);
    if (next.length) map[itemId] = next;
    else delete map[itemId];
  });
  if (APP.glossaryGroup === groupId) APP.glossaryGroup = "all";
  await persistUserState(APP.currentUserState);
  closeModal("glossary-group-modal");
  renderActiveModule();
  showToast("Grupo removido.", "info");
}

async function toggleGlossaryItemGroup(itemId, groupId) {
  if (!APP.currentPaper || !itemId || !groupId) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const cur = getGlossaryItemGroupIds(itemId);
  const exists = cur.includes(groupId);
  const next = exists ? cur.filter(gid => gid !== groupId) : [...cur, groupId];
  if (next.length) APP.currentUserState.glossary_item_groups[itemId] = next;
  else delete APP.currentUserState.glossary_item_groups[itemId];
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function toggleGlossaryCardGroupMenu(event, itemId) {
  event.stopPropagation();
  const menu = document.getElementById(`glossary-card-group-menu-${itemId}`);
  if (!menu) return;
  const willOpen = menu.classList.contains("hidden");
  document.querySelectorAll("[data-glossary-group-menu]").forEach(el => el.classList.add("hidden"));
  if (willOpen) menu.classList.remove("hidden");
}

function updateGlossaryEditTermHint() {
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const hintEl = document.getElementById("glossary-edit-term-hint");
  if (!hintEl) return;
  if (kind === "symbol") {
    hintEl.textContent = "Para símbolos, use LaTeX puro sem $ (ex.: \\alpha, W_{ij}, \\mathbb{R}^d).";
  } else if (kind === "acronym") {
    hintEl.textContent = "Sigla exata como aparece no texto (ex.: MLP, SGD).";
  } else {
    hintEl.textContent = "Nome exato do conceito para destaque inline nos textos.";
  }
}

function renderGlossaryEditGroups() {
  const wrap = document.getElementById("glossary-edit-groups-wrap");
  const listEl = document.getElementById("glossary-edit-groups-list");
  if (!wrap || !listEl) return;
  const groups = getGlossaryGroups();
  if (!groups.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = groups.map(gr => {
    const active = APP.glossaryEditSelectedGroupIds.has(gr.id);
    return `
      <button type="button" onclick="toggleGlossaryEditGroup('${escapeHtml(gr.id)}')"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${escapeHtml(gr.name)}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleGlossaryEditGroup(groupId) {
  if (!groupId) return;
  if (APP.glossaryEditSelectedGroupIds.has(groupId)) {
    APP.glossaryEditSelectedGroupIds.delete(groupId);
  } else {
    APP.glossaryEditSelectedGroupIds.add(groupId);
  }
  renderGlossaryEditGroups();
}

function openGlossaryEditModal(itemId = null) {
  const isNew = !itemId;
  const item = isNew ? null : (APP.currentPaper?.glossary || []).find(g => g.id === itemId);
  if (!isNew && !item) return;

  APP.editingGlossaryId = isNew ? null : item.id;
  APP.glossaryEditSelectedGroupIds = new Set(
    isNew
      ? (APP.glossaryGroup && APP.glossaryGroup !== "all" ? [APP.glossaryGroup] : [])
      : getGlossaryItemGroupIds(item.id)
  );

  const titleEl = document.getElementById("glossary-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Glossário" : "Editar Item do Glossário";
  const delBtn = document.getElementById("glossary-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.glossaryKind && APP.glossaryKind !== "all") ? APP.glossaryKind : "concept";
  document.getElementById("glossary-edit-kind").value = isNew ? defaultKind : (item.kind || "concept");
  document.getElementById("glossary-edit-term").value = isNew ? "" : (item.term || "");
  document.getElementById("glossary-edit-display").value = isNew ? "" : (item.display || "");
  document.getElementById("glossary-edit-meaning").value = isNew ? "" : (item.meaning || "");
  document.getElementById("glossary-edit-archived").checked = isNew ? false : isGlossaryArchived(item.id);

  const firstSeenEl = document.getElementById("glossary-edit-first-seen");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curFirstSeen = isNew ? "" : (item.first_seen || "");
  const hasKnownSection = !curFirstSeen || sections.some(s => s.id === curFirstSeen);
  firstSeenEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSection ? [`<option value="${escapeHtml(curFirstSeen)}">${escapeHtml(curFirstSeen)}</option>`] : [])
  ].join("");
  firstSeenEl.value = curFirstSeen;

  renderGlossaryEditGroups();
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
  openModal("glossary-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("glossary-edit-modal"));
    if (isNew) document.getElementById("glossary-edit-term")?.focus();
  });
}

function onGlossaryEditKindChange() {
  updateGlossaryEditTermHint();
  updateGlossaryEditPreview();
}

function insertLatexInGlossaryEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("glossary-edit-meaning");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateGlossaryEditPreview();
}

function updateGlossaryEditPreview() {
  const previewEl = document.getElementById("glossary-edit-preview");
  if (!previewEl) return;
  const kind = document.getElementById("glossary-edit-kind")?.value || "concept";
  const term = document.getElementById("glossary-edit-term")?.value || "";
  const display = document.getElementById("glossary-edit-display")?.value || "";
  const meaning = document.getElementById("glossary-edit-meaning")?.value || "";

  const kindLabels = { symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const termHtml = term.trim()
    ? (kind === "symbol" ? renderLatexExpr(term.trim(), false) : escapeHtml(term.trim()))
    : `<span class="opacity-40 italic text-xs">Termo</span>`;

  previewEl.innerHTML = `
    <div class="flex items-center gap-2.5">
      <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-sm text-slate-900 dark:text-white shrink-0">${termHtml}</span>
      <div class="min-w-0">
        <div class="text-xs font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(display.trim() || "—")}</div>
        <span class="inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[kind] || kind}</span>
      </div>
    </div>
    ${meaning.trim()
      ? `<p class="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(meaning, false)}</p>`
      : `<p class="text-xs text-slate-400 italic">Nenhum significado informado ainda.</p>`}
  `;
}

async function saveGlossaryEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingGlossaryId;
  let item = isNew ? null : (APP.currentPaper.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!isNew && !item) return;

  const kind = document.getElementById("glossary-edit-kind").value;
  const term = document.getElementById("glossary-edit-term").value.trim();
  const display = document.getElementById("glossary-edit-display").value.trim();
  const meaning = document.getElementById("glossary-edit-meaning").value.trim();
  const firstSeen = document.getElementById("glossary-edit-first-seen").value.trim();
  const archived = !!document.getElementById("glossary-edit-archived").checked;

  if (!term) {
    showToast("O termo / símbolo não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-term")?.focus();
    return;
  }
  if (!meaning) {
    showToast("O significado não pode ficar vazio.", "error");
    document.getElementById("glossary-edit-meaning")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.glossary)) APP.currentPaper.glossary = [];
    const newId = "g_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.glossary.push(item);
  }

  item.kind = kind;
  item.term = term;
  item.display = display || term;
  item.meaning = meaning;
  if (firstSeen) item.first_seen = firstSeen;
  else delete item.first_seen;

  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_glossary) APP.currentUserState.archived_glossary = {};
  if (archived) APP.currentUserState.archived_glossary[item.id] = true;
  else delete APP.currentUserState.archived_glossary[item.id];

  if (!APP.currentUserState.glossary_item_groups) APP.currentUserState.glossary_item_groups = {};
  const validGroupIds = new Set(getGlossaryGroups().map(gr => gr.id));
  const nextGroupIds = Array.from(APP.glossaryEditSelectedGroupIds).filter(gid => validGroupIds.has(gid));
  if (nextGroupIds.length) APP.currentUserState.glossary_item_groups[item.id] = nextGroupIds;
  else delete APP.currentUserState.glossary_item_groups[item.id];

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição do glossário no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }
  await persistUserState(APP.currentUserState);

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast(isNew ? "Item adicionado ao glossário." : "Item do glossário atualizado.", "success");
}

function promptDeleteEditingGlossaryItem() {
  const item = (APP.currentPaper?.glossary || []).find(g => g.id === APP.editingGlossaryId);
  if (!item) return;
  const label = item.display || item.term || item.id;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${label}" do glossário?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteGlossaryItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteGlossaryItem(item.id);
  }
}

async function executeDeleteGlossaryItem(itemId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.glossary)) return;
  APP.currentPaper.glossary = APP.currentPaper.glossary.filter(g => g.id !== itemId);

  if (APP.currentUserState) {
    if (APP.currentUserState.archived_glossary) delete APP.currentUserState.archived_glossary[itemId];
    if (APP.currentUserState.glossary_item_groups) delete APP.currentUserState.glossary_item_groups[itemId];
    await persistUserState(APP.currentUserState);
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir item do glossário no IndexedDB:", err);
    }
  }

  closeModal("glossary-edit-modal");
  APP.editingGlossaryId = null;
  renderActiveModule();
  showToast("Item removido do glossário.", "info");
}

function buildGlossaryCardsHTML() {
  const list = APP.currentPaper.glossary || [];
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const activeGroupFilter = APP.glossaryGroup;
  const q = APP.glossarySearch.toLowerCase();
  const filtered = list.filter(g => {
    const archived = isGlossaryArchived(g.id);
    if (showArchived ? !archived : archived) return false;
    const matchGroup = activeGroupFilter === "all" || getGlossaryItemGroupIds(g.id).includes(activeGroupFilter);
    const matchKind = APP.glossaryKind === "all" || g.kind === APP.glossaryKind;
    const matchQ = !q || (g.term || "").toLowerCase().includes(q) || (g.display || "").toLowerCase().includes(q) || (g.meaning || "").toLowerCase().includes(q);
    return matchGroup && matchKind && matchQ;
  });

  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const kindBadge = {
    symbol: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    acronym: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    concept: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
  };

  const emptyMsg = showArchived
    ? "Nenhuma definição arquivada."
    : (activeGroupFilter !== "all" ? "Nenhuma definição neste grupo." : "Nenhum termo encontrado.");

  return filtered.length ? filtered.map(g => {
    const termHtml = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    const sec = (APP.currentPaper.sections || []).find(s => s.id === g.first_seen);
    const archived = isGlossaryArchived(g.id);
    const itemGroupIds = getGlossaryItemGroupIds(g.id);
    const itemGroups = groups.filter(gr => itemGroupIds.includes(gr.id));
    return `
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-3">
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div class="flex items-center gap-2.5 min-w-0">
              <span class="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 font-bold text-base text-slate-900 dark:text-white shrink-0">${termHtml}</span>
              <div class="min-w-0">
                <div class="text-sm font-semibold text-slate-800 dark:text-slate-100">${escapeHtml(g.display || "")}</div>
                <div class="flex flex-wrap items-center gap-1 mt-0.5">
                  <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${kindBadge[g.kind] || 'bg-slate-100 text-slate-600'}">${kindLabels[g.kind] || g.kind}</span>
                  ${itemGroups.map(gr => `
                    <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                      class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-brand-50 text-brand-700 dark:bg-brand-950/50 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 hover:bg-brand-100 dark:hover:bg-brand-900/60 transition">
                      ${escapeHtml(gr.name)}
                    </button>
                  `).join("")}
                </div>
              </div>
            </div>
            <div class="flex items-center gap-1 shrink-0 relative">
              <button type="button" onclick="openGlossaryEditModal('${escapeHtml(g.id)}')"
                title="Editar item do glossário" aria-label="Editar ${escapeHtml(g.display || g.term || 'item')}"
                class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                </svg>
              </button>
              ${groups.length ? `
                <button type="button" onclick="toggleGlossaryCardGroupMenu(event, '${escapeHtml(g.id)}')"
                  title="Colocar em grupo" aria-label="Colocar em grupo"
                  class="p-1 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
                  </svg>
                </button>
                <div id="glossary-card-group-menu-${escapeHtml(g.id)}" data-glossary-group-menu
                  onclick="event.stopPropagation()"
                  class="hidden absolute right-0 top-7 z-30 w-44 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl space-y-1">
                  <div class="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">Grupos</div>
                  ${groups.map(gr => {
      const inGrp = itemGroupIds.includes(gr.id);
      return `
                      <button type="button" onclick="toggleGlossaryItemGroup('${escapeHtml(g.id)}', '${escapeHtml(gr.id)}')"
                        class="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left transition ${inGrp
          ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-700 dark:text-brand-300 font-semibold'
          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                        <span class="truncate">${escapeHtml(gr.name)}</span>
                        ${inGrp ? `<span>✓</span>` : ""}
                      </button>
                    `;
    }).join("")}
                </div>
              ` : ""}
              <button type="button" onclick="toggleGlossaryArchive('${escapeHtml(g.id)}')"
                title="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                aria-label="${archived ? 'Reativar definição' : 'Arquivar definição'}"
                class="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium transition ${archived
        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60'
        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                ${archived
        ? `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/></svg><span>Ativar</span>`
        : `<svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"/></svg>`}
              </button>
            </div>
          </div>
          ${APP.glossaryHideDetails ? "" : `<p class="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">${renderRichText(g.meaning, false)}</p>`}
        </div>
        ${g.first_seen ? `
          <div class="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span class="text-slate-400">Primeira aparição:</span>
            <button onclick="jumpToSection('${escapeHtml(g.first_seen)}')" class="text-brand-600 dark:text-brand-400 hover:underline font-medium">
              ${escapeHtml(sec ? sec.title : g.first_seen)} →
            </button>
          </div>
        ` : ""}
      </div>
    `;
  }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${emptyMsg}</div>`;
}

function updateGlossaryList() {
  const container = document.getElementById("glossary-results");
  if (container) container.innerHTML = buildGlossaryCardsHTML();
}

function toggleGlossaryDetails() {
  APP.glossaryHideDetails = !APP.glossaryHideDetails;
  const btn = document.getElementById("glossary-details-toggle");
  if (btn) {
    const hidden = APP.glossaryHideDetails;
    const label = hidden ? "Mostrar descrições" : "Ocultar descrições";
    btn.className = `p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
    btn.title = label;
    btn.setAttribute("aria-label", label);
    btn.innerHTML = getDetailsToggleInnerHTML(hidden, true);
  }
  updateGlossaryList();
}

function getDetailsToggleInnerHTML(hidden, iconOnly = false) {
  const icon = hidden
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"/>`;
  const svg = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${icon}</svg>`;
  return iconOnly ? svg : `${svg}<span>${hidden ? "Mostrar descrições" : "Ocultar descrições"}</span>`;
}

function buildGlossaryHTML() {
  const kindLabels = { all: "Todos", symbol: "Símbolo", acronym: "Sigla", concept: "Conceito" };
  const hidden = APP.glossaryHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";
  const archivedCount = getArchivedGlossaryCount();
  const showArchived = !!APP.glossaryShowArchived;
  const groups = getGlossaryGroups();
  if (APP.glossaryGroup !== "all" && !groups.some(gr => gr.id === APP.glossaryGroup)) {
    APP.glossaryGroup = "all";
  }
  const list = APP.currentPaper?.glossary || [];

  return `
    <div class="space-y-4" onclick="document.querySelectorAll('[data-glossary-group-menu]').forEach(el => el.classList.add('hidden'))">
      <div class="flex flex-col lg:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.glossarySearch)}" oninput="APP.glossarySearch=this.value; updateGlossaryList();" placeholder="Buscar símbolo, sigla ou significado..." class="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm focus:ring-2 focus:ring-brand-500 outline-none" />
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800">
            ${Object.entries(kindLabels).map(([k, lbl]) => `
              <button onclick="APP.glossaryKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.glossaryKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
            `).join("")}
          </div>
          <button type="button" onclick="openGlossaryEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo termo</span>
          </button>
          <button type="button" onclick="openGlossaryGroupModal()"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-800 hover:border-brand-400 hover:text-brand-600 dark:hover:text-brand-300 transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo grupo</span>
          </button>
          <button id="glossary-details-toggle" onclick="toggleGlossaryDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button id="glossary-archived-toggle" onclick="toggleGlossaryArchivedView()"
            title="${showArchived ? 'Voltar às definições ativas' : `Ver definições arquivadas${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar às definições ativas' : 'Ver definições arquivadas'}"
            class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
          </button>
        </div>
      </div>

      ${groups.length ? `
        <div class="flex flex-wrap items-center gap-1.5">
          <button type="button" onclick="setGlossaryGroupFilter('all')"
            class="px-3 py-1.5 rounded-xl text-xs font-medium transition border ${APP.glossaryGroup === 'all'
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            Todos os grupos
          </button>
          ${groups.map(gr => {
          const count = list.filter(g => !isGlossaryArchived(g.id) && getGlossaryItemGroupIds(g.id).includes(gr.id)).length;
          const active = APP.glossaryGroup === gr.id;
          return `
              <div class="inline-flex items-center rounded-xl border overflow-hidden transition ${active
              ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800'}">
                <button type="button" onclick="setGlossaryGroupFilter('${escapeHtml(gr.id)}')"
                  class="px-3 py-1.5 text-xs font-medium flex items-center gap-1.5">
                  <span>${escapeHtml(gr.name)}</span>
                  <span class="text-[10px] opacity-80">(${count})</span>
                </button>
                <button type="button" onclick="openGlossaryGroupModal('${escapeHtml(gr.id)}')"
                  title="Editar grupo" aria-label="Editar grupo ${escapeHtml(gr.name)}"
                  class="pr-2 pl-1 py-1.5 opacity-75 hover:opacity-100 transition">
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
              </div>
            `;
        }).join("")}
        </div>
      ` : ""}

      ${showArchived ? `
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo definições arquivadas (${archivedCount}). Clique em <strong>Ativar</strong> para restaurá-las.</span>
          <button type="button" onclick="toggleGlossaryArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline">Voltar</button>
        </div>
      ` : ""}

      <div id="glossary-results" class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${buildGlossaryCardsHTML()}
      </div>
    </div>
  `;
}

/* -------------------------------------------------------------------------
   MÓDULO 3: TRILHA DE SEÇÕES
------------------------------------------------------------------------- */
function applySectionCardOpenUI(secId, isOpen) {
  const wrap = document.getElementById(`section-collapse-${secId}`);
  const hdr = document.getElementById(`section-header-${secId}`);
  const chev = document.getElementById(`section-chevron-${secId}`);
  const btn = document.getElementById(`section-toggle-btn-${secId}`);
  if (wrap) {
    wrap.setAttribute("data-open", isOpen ? "true" : "false");
    if (isOpen) requestAnimationFrame(() => syncAllTypingRiseMirrors(wrap));
  }
  if (hdr) hdr.classList.toggle("border-b", isOpen);
  if (chev) chev.classList.toggle("rotate-90", isOpen);
  if (btn) btn.setAttribute("aria-expanded", isOpen ? "true" : "false");
}

function updateToggleAllSectionsButton() {
  const btn = document.getElementById("sections-toggle-all-btn");
  if (!btn) return;
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;
  btn.className = `px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}`;
  btn.innerHTML = `<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg><span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>`;
}

function toggleSectionOpen(secId) {
  const currentlyOpen = APP.openSections[secId] !== false;
  const nextOpen = !currentlyOpen;
  APP.openSections[secId] = nextOpen;
  applySectionCardOpenUI(secId, nextOpen);
  updateToggleAllSectionsButton();
}

const SEC_HIGHLIGHT_COLORS = {
  yellow: { label: "Amarelo", bg: "rgba(250, 204, 21, 0.40)", swatch: "#facc15" },
  green: { label: "Verde", bg: "rgba(74, 222, 128, 0.36)", swatch: "#4ade80" },
  blue: { label: "Azul", bg: "rgba(96, 165, 250, 0.36)", swatch: "#60a5fa" },
  pink: { label: "Rosa", bg: "rgba(244, 114, 182, 0.36)", swatch: "#f472b6" }
};

function getSecVisibleTextNodes(root) {
  const nodes = [];
  if (!root) return nodes;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest(".katex-mathml, script, style, textarea, input")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let cur;
  while ((cur = walker.nextNode())) nodes.push(cur);
  return nodes;
}

function computeSecRangeOffsets(root, range) {
  const nodes = getSecVisibleTextNodes(root);
  let acc = 0;
  let minStart = Infinity;
  let maxEnd = -1;
  for (const node of nodes) {
    const len = node.nodeValue.length;
    let intersects = false;
    try { intersects = range.intersectsNode(node); } catch (_) { intersects = false; }
    if (intersects) {
      const sOff = node === range.startContainer ? range.startOffset : 0;
      const eOff = node === range.endContainer ? range.endOffset : len;
      if (eOff > sOff) {
        minStart = Math.min(minStart, acc + sOff);
        maxEnd = Math.max(maxEnd, acc + eOff);
      }
    }
    acc += len;
  }
  if (!Number.isFinite(minStart) || maxEnd <= minStart) return null;
  return { start: minStart, end: maxEnd };
}

function applySectionHighlightsToDOM(root = document) {
  if (!root) return;
  const all = Array.isArray(APP.currentUserState?.section_highlights)
    ? APP.currentUserState.section_highlights
    : [];
  const byKey = new Map();
  all.forEach(hl => {
    if (!hl || !hl.secId || !hl.scope) return;
    const key = `${hl.secId}::${hl.scope}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(hl);
  });

  root.querySelectorAll("[data-sec-hl-scope][data-sec-id]").forEach(scopeEl => {
    scopeEl.querySelectorAll("mark.sec-hl-mark").forEach(m => {
      const parent = m.parentNode;
      if (!parent) return;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
    });
    scopeEl.normalize();

    const key = `${scopeEl.dataset.secId}::${scopeEl.dataset.secHlScope}`;
    const list = byKey.get(key);
    if (!list || !list.length) return;

    const sorted = [...list].sort((a, b) => (b.start || 0) - (a.start || 0));
    for (const hl of sorted) {
      const nodes = getSecVisibleTextNodes(scopeEl);
      const cfg = SEC_HIGHLIGHT_COLORS[hl.color] || SEC_HIGHLIGHT_COLORS.yellow;
      const hasComment = !!(hl.comment && hl.comment.trim());
      let acc = 0;
      const slices = [];
      for (const node of nodes) {
        const len = node.nodeValue.length;
        const nStart = acc;
        const nEnd = acc + len;
        const s = Math.max(hl.start, nStart) - nStart;
        const e = Math.min(hl.end, nEnd) - nStart;
        if (e > s) slices.push({ node, s, e });
        acc = nEnd;
      }
      for (let i = slices.length - 1; i >= 0; i--) {
        const { node, s, e } = slices[i];
        if (!node.isConnected) continue;
        const mark = document.createElement("mark");
        mark.className = `sec-hl-mark${hasComment ? " has-comment" : ""}`;
        mark.dataset.secHlId = hl.id;
        mark.style.backgroundColor = cfg.bg;
        if (hasComment) mark.title = hl.comment;
        const target = s > 0 ? node.splitText(s) : node;
        if (e - s < target.nodeValue.length) target.splitText(e - s);
        target.parentNode.insertBefore(mark, target);
        mark.appendChild(target);
      }
    }
  });
}

function clearSectionPendingSelection() {
  APP.pendingSecSelection = null;
  renderSectionSelectionPopover();
}

function getSecPopoverOffset(key = "paperdash-sec-popover-offset") {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.dx === "number" && typeof parsed?.dy === "number" &&
      Number.isFinite(parsed.dx) && Number.isFinite(parsed.dy)) {
      return parsed;
    }
  } catch (_) { }
  return null;
}

function saveSecPopoverOffset(dx, dy, key = "paperdash-sec-popover-offset") {
  try {
    localStorage.setItem(key, JSON.stringify({
      dx: Math.round(dx),
      dy: Math.round(dy)
    }));
  } catch (_) { }
}

function renderSectionSelectionPopover() {
  const pop = document.getElementById("sec-selection-popover");
  if (!pop) return;
  const pending = APP.pendingSecSelection;
  const modal = document.getElementById("sec-highlight-modal");
  const modalOpen = modal && !modal.classList.contains("hidden");
  if (APP.activeTab !== "sections" || !pending || modalOpen) {
    pop.classList.add("hidden");
    pop.classList.remove("flex");
    pop.innerHTML = "";
    return;
  }

  const curColor = APP.secHighlightColor || "yellow";
  const swatches = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = curColor === k;
    return `<button type="button" onclick="commitSectionHighlight(false, '${k}')" title="Grifar em ${cfg.label}" aria-label="Grifar em ${cfg.label}" class="w-6 h-6 rounded-full border-2 transition hover:scale-110 ${active ? 'border-slate-900 dark:border-white ring-2 ring-brand-500/30' : 'border-white dark:border-slate-800 shadow-sm'}" style="background:${cfg.swatch}"></button>`;
  }).join("");

  pop.innerHTML = `
    <div class="flex items-center gap-1.5">${swatches}</div>
    <span class="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5"></span>
    <button type="button" onclick="commitSectionHighlight(true)" title="Grifar e adicionar comentário" aria-label="Grifar e adicionar comentário"
      class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-brand-600 hover:bg-brand-700 text-white transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"/></svg>
    </button>
    <button type="button" onclick="window.getSelection()?.removeAllRanges(); clearSectionPendingSelection()" title="Cancelar seleção" aria-label="Cancelar seleção"
      class="p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
    </button>
  `;

  pop.classList.remove("hidden");
  pop.classList.add("flex");
  const rect = pending.anchorRect;
  if (!rect) return;
  const popW = pop.offsetWidth || 220;
  const popH = pop.offsetHeight || 38;
  const savedOff = getSecPopoverOffset();
  let left = savedOff ? (rect.right + savedOff.dx) : (rect.right + 8);
  left = Math.max(12, Math.min(window.innerWidth - popW - 12, left));
  let top = savedOff ? (rect.top + savedOff.dy) : (rect.top - popH - 10);
  if (!savedOff && top < 12) top = Math.min(window.innerHeight - popH - 12, rect.bottom + 10);
  top = Math.max(12, Math.min(window.innerHeight - popH - 12, top));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function captureSectionSelectionForHighlight() {
  if (APP.activeTab !== "sections" || !APP.currentPaper || !APP.currentUserState) return;
  const modal = document.getElementById("sec-highlight-modal");
  if (modal && !modal.classList.contains("hidden")) return;

  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const text = sel.toString().trim();
  if (!text) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const range = sel.getRangeAt(0);
  const commonEl = range.commonAncestorContainer.nodeType === 3
    ? range.commonAncestorContainer.parentElement
    : range.commonAncestorContainer;
  if (!commonEl || commonEl.closest("input, textarea, select, [contenteditable]")) return;
  const scopeEl = commonEl.closest("[data-sec-hl-scope][data-sec-id]");
  if (!scopeEl) {
    if (APP.pendingSecSelection) clearSectionPendingSelection();
    return;
  }
  const offsets = computeSecRangeOffsets(scopeEl, range);
  if (!offsets) return;

  const rects = range.getClientRects();
  const r = (rects && rects.length) ? rects[rects.length - 1] : range.getBoundingClientRect();
  APP.pendingSecSelection = {
    secId: scopeEl.dataset.secId,
    scope: scopeEl.dataset.secHlScope,
    start: offsets.start,
    end: offsets.end,
    text,
    anchorRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  };
  renderSectionSelectionPopover();
}

async function commitSectionHighlight(openComment = false, colorOverride = null) {
  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) return;
  const color = (colorOverride && SEC_HIGHLIGHT_COLORS[colorOverride])
    ? colorOverride
    : (APP.secHighlightColor || "yellow");
  APP.secHighlightColor = color;

  if (openComment) {
    APP.editingSecHighlightId = null;
    openSectionHighlightModalWithData({
      isNew: true,
      secId: pending.secId,
      text: pending.text,
      color,
      comment: ""
    });
    return;
  }

  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  const item = {
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color,
    comment: "",
    createdAt: new Date().toISOString()
  };
  APP.currentUserState.section_highlights.push(item);
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  renderSectionSelectionPopover();
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  await persistUserState(APP.currentUserState);
  showToast("Trecho marcado.", "success");
}

function renderSectionHighlightModalColors() {
  const el = document.getElementById("sec-hl-color-picker");
  if (!el) return;
  el.innerHTML = Object.entries(SEC_HIGHLIGHT_COLORS).map(([k, cfg]) => {
    const active = (APP.editingSecHighlightColor || "yellow") === k;
    return `<button type="button" onclick="APP.editingSecHighlightColor='${k}'; renderSectionHighlightModalColors();" title="${cfg.label}" class="px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition ${active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/30 text-slate-900 dark:text-white' : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}"><span class="w-3 h-3 rounded-full" style="background:${cfg.swatch}"></span><span>${cfg.label}</span></button>`;
  }).join("");
}

function openSectionHighlightModalWithData({ isNew, secId, text, color, comment }) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  document.getElementById("sec-hl-modal-title").textContent = isNew ? "Novo grifo com comentário" : "Marcação na Seção";
  document.getElementById("sec-hl-modal-meta").textContent = sec?.title ? sec.title : (secId || "");
  document.getElementById("sec-hl-quote").textContent = `"${text}"`;
  document.getElementById("sec-hl-comment").value = comment || "";
  document.getElementById("sec-hl-delete-btn").classList.toggle("hidden", isNew);
  APP.editingSecHighlightColor = color || "yellow";
  renderSectionHighlightModalColors();
  openModal("sec-highlight-modal");
  renderSectionSelectionPopover();
  setTimeout(() => document.getElementById("sec-hl-comment")?.focus(), 20);
}

function openSectionHighlightModal(hlId) {
  const list = APP.currentUserState?.section_highlights || [];
  const hl = list.find(h => h.id === hlId);
  if (!hl) return;
  APP.editingSecHighlightId = hl.id;
  openSectionHighlightModalWithData({
    isNew: false,
    secId: hl.secId,
    text: hl.text,
    color: hl.color || "yellow",
    comment: hl.comment || ""
  });
}

async function saveSectionHighlightModal() {
  const commentVal = (document.getElementById("sec-hl-comment")?.value || "").trim();
  const colorVal = APP.editingSecHighlightColor || "yellow";

  if (APP.editingSecHighlightId) {
    const hl = (APP.currentUserState?.section_highlights || []).find(h => h.id === APP.editingSecHighlightId);
    if (!hl) { closeModal("sec-highlight-modal"); return; }
    hl.color = colorVal;
    hl.comment = commentVal;
    APP.editingSecHighlightId = null;
    await persistUserState(APP.currentUserState);
    applySectionHighlightsToDOM(document.getElementById("main-content"));
    closeModal("sec-highlight-modal");
    showToast("Marcação atualizada.", "success");
    return;
  }

  const pending = APP.pendingSecSelection;
  if (!pending || !APP.currentUserState) {
    closeModal("sec-highlight-modal");
    return;
  }
  if (!Array.isArray(APP.currentUserState.section_highlights)) {
    APP.currentUserState.section_highlights = [];
  }
  APP.currentUserState.section_highlights.push({
    id: `shl_${Date.now().toString(36)}_${Math.floor(Math.random() * 1000)}`,
    secId: pending.secId,
    scope: pending.scope,
    start: pending.start,
    end: pending.end,
    text: pending.text,
    color: colorVal,
    comment: commentVal,
    createdAt: new Date().toISOString()
  });
  APP.secHighlightColor = colorVal;
  APP.pendingSecSelection = null;
  window.getSelection()?.removeAllRanges();
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  renderSectionSelectionPopover();
  closeModal("sec-highlight-modal");
  showToast("Marcação e comentário salvos.", "success");
}

async function deleteEditingSectionHighlight() {
  if (!APP.editingSecHighlightId || !APP.currentUserState) return;
  const list = APP.currentUserState.section_highlights || [];
  const idx = list.findIndex(h => h.id === APP.editingSecHighlightId);
  if (idx < 0) return;
  list.splice(idx, 1);
  APP.editingSecHighlightId = null;
  await persistUserState(APP.currentUserState);
  applySectionHighlightsToDOM(document.getElementById("main-content"));
  closeModal("sec-highlight-modal");
  showToast("Marcação removida.", "info");
}

function bindSectionHighlightEvents() {
  if (window._secHighlightEventsBound) return;
  window._secHighlightEventsBound = true;
  let isPointerDown = false;
  const main = document.getElementById("main-content");
  if (main) {
    main.addEventListener("mousedown", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    });
    main.addEventListener("touchstart", () => {
      if (APP.activeTab === "sections") isPointerDown = true;
    }, { passive: true });
    main.addEventListener("click", (e) => {
      if (APP.activeTab !== "sections") return;
      const mark = e.target.closest("mark.sec-hl-mark[data-sec-hl-id]");
      if (!mark) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      e.stopPropagation();
      openSectionHighlightModal(mark.dataset.secHlId);
    });
  }
  const onRelease = (delay) => {
    if (APP.activeTab !== "sections") return;
    isPointerDown = false;
    setTimeout(captureSectionSelectionForHighlight, delay);
  };
  document.addEventListener("mouseup", () => onRelease(10));
  document.addEventListener("touchend", () => onRelease(60), { passive: true });
  document.addEventListener("touchcancel", () => { isPointerDown = false; });
  document.addEventListener("selectionchange", () => {
    if (APP.activeTab !== "sections") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) {
      if (APP.pendingSecSelection) clearSectionPendingSelection();
      return;
    }
    if (!isPointerDown) return;
  });
  document.addEventListener("mousedown", (e) => {
    const pop = document.getElementById("sec-selection-popover");
    if (pop && !pop.classList.contains("hidden") && !pop.contains(e.target)) {
      clearSectionPendingSelection();
    }
  });

  bindDraggableSelectionPopover(document.getElementById("sec-selection-popover"), (left, top) => {
    const rect = APP.pendingSecSelection?.anchorRect;
    if (rect) saveSecPopoverOffset(left - rect.right, top - rect.top);
  });
}

// Barra de cores arrastável (Trilha de Seções e Leitor de PDF): solta e ela passa a abrir ali.
function bindDraggableSelectionPopover(popEl, onDrop) {
  if (!popEl) return;
  let popDrag = null;
  let suppressClickUntil = 0;

  popEl.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  popEl.addEventListener("dragstart", (e) => e.preventDefault());

  popEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    const r = popEl.getBoundingClientRect();
    popDrag = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: r.left,
      origTop: r.top,
      dragging: false
    };
  });

  window.addEventListener("pointermove", (e) => {
    if (!popDrag || e.pointerId !== popDrag.pointerId) return;
    const dx = e.clientX - popDrag.startX;
    const dy = e.clientY - popDrag.startY;
    if (!popDrag.dragging) {
      if (Math.hypot(dx, dy) < 5) return;
      popDrag.dragging = true;
      popEl.style.cursor = "grabbing";
      try { popEl.setPointerCapture(e.pointerId); } catch (_) { }
    }
    const popW = popEl.offsetWidth || 220;
    const popH = popEl.offsetHeight || 38;
    const nextLeft = Math.max(12, Math.min(window.innerWidth - popW - 12, popDrag.origLeft + dx));
    const nextTop = Math.max(12, Math.min(window.innerHeight - popH - 12, popDrag.origTop + dy));
    popEl.style.left = `${Math.round(nextLeft)}px`;
    popEl.style.top = `${Math.round(nextTop)}px`;
  }, true);

  const endPopDrag = (e) => {
    if (!popDrag || e.pointerId !== popDrag.pointerId) return;
    const st = popDrag;
    popDrag = null;
    popEl.style.cursor = "";
    try { popEl.releasePointerCapture(e.pointerId); } catch (_) { }
    if (!st.dragging) return;
    suppressClickUntil = Date.now() + 250;
    onDrop(parseFloat(popEl.style.left) || st.origLeft, parseFloat(popEl.style.top) || st.origTop);
  };
  window.addEventListener("pointerup", endPopDrag, true);
  window.addEventListener("pointercancel", endPopDrag, true);
}

function toggleDeepDiveOpen(ddId) {
  const nextOpen = !APP.openDeepDives[ddId];
  APP.openDeepDives[ddId] = nextOpen;
  const wrap = document.getElementById(`dd-collapse-${ddId}`);
  const chev = document.getElementById(`dd-chevron-${ddId}`);
  const btn = document.getElementById(`dd-toggle-btn-${ddId}`);
  if (wrap) wrap.setAttribute("data-open", nextOpen ? "true" : "false");
  if (chev) chev.style.transform = nextOpen ? "rotate(180deg)" : "";
  if (btn) {
    btn.setAttribute("aria-expanded", nextOpen ? "true" : "false");
    btn.setAttribute("title", nextOpen ? "Recolher" : "Expandir");
    btn.setAttribute("aria-label", nextOpen ? "Recolher" : "Expandir");
  }
  const stackWrap = wrap?.closest(`[data-dd-stack="${ddId}"]`);
  if (stackWrap) {
    const count = Number(stackWrap.dataset.stackCount || 0);
    stackWrap.style.marginBottom = nextOpen ? "0px" : `${count * 5}px`;
    stackWrap.style.marginRight = nextOpen ? "0px" : `${count * 4}px`;
    stackWrap.querySelectorAll(":scope > [data-dd-stack-layer='1']").forEach(layer => {
      layer.style.display = nextOpen ? "none" : "";
    });
  }
}

function toggleAllSections() {
  const sections = APP.currentPaper?.sections || [];
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const nextOpen = !anyOpen;
  sections.forEach(s => {
    APP.openSections[s.id] = nextOpen;
    applySectionCardOpenUI(s.id, nextOpen);
  });
  updateToggleAllSectionsButton();
}

function buildDeepDiveChildrenMap(deepDives) {
  const list = Array.isArray(deepDives) ? deepDives : [];
  const validIds = new Set(list.map(d => d.id));
  const byParent = new Map();
  byParent.set("", []);
  list.forEach(d => {
    const p = (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
    if (!byParent.has(p)) byParent.set(p, []);
    byParent.get(p).push(d);
  });
  return byParent;
}

function getDeepDiveDescendantIds(deepDives, rootId) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return visited;
}

function flattenDeepDiveTreeForSelect(deepDives, excludeIds = new Set()) {
  const byParent = buildDeepDiveChildrenMap(deepDives);
  const out = [];
  const visited = new Set();
  const walk = (parentId, depth) => {
    const list = byParent.get(parentId) || [];
    for (const d of list) {
      if (visited.has(d.id) || excludeIds.has(d.id)) continue;
      visited.add(d.id);
      out.push({ dd: d, depth });
      walk(d.id, depth + 1);
    }
  };
  walk("", 0);
  return out;
}

function countDeepDiveDescendants(byParent, rootId) {
  let count = 0;
  const visited = new Set();
  const queue = [...(byParent.get(rootId) || [])];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur || visited.has(cur.id)) continue;
    visited.add(cur.id);
    count++;
    const kids = byParent.get(cur.id) || [];
    kids.forEach(k => queue.push(k));
  }
  return count;
}

function renderSectionDeepDiveCard(sec, dd, siblings, ddIdx, byParent, depth = 0) {
  const ddOpen = !!APP.openDeepDives[dd.id];
  const children = byParent.get(dd.id) || [];
  const childCount = children.length;
  const totalDescendants = countDeepDiveDescendants(byParent, dd.id);
  const stackCount = Math.min(totalDescendants, 3);
  const canReorder = siblings.length > 1;
  const secIdEsc = escapeHtml(sec.id);
  const ddIdEsc = escapeHtml(dd.id);

  let stackLayers = "";
  for (let k = stackCount; k >= 1; k--) {
    const opacity = (1 - (k - 1) * 0.16).toFixed(2);
    stackLayers += `<div aria-hidden="true" data-dd-stack-layer="1" class="pointer-events-none absolute rounded-xl border border-slate-300/90 dark:border-slate-700/90 bg-slate-100/90 dark:bg-slate-800/80" style="inset:0; transform:translate(${k * 4}px, ${k * 4}px); z-index:${5 - k}; opacity:${opacity}; ${ddOpen ? "display:none;" : ""}"></div>`;
  }

  const cardInner = `
    <div data-dd-card="${ddIdEsc}" style="position:relative; z-index:10;" class="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition"
      ${canReorder ? `ondragover="onDeepDiveDragOver(event, '${secIdEsc}')" ondragleave="onDeepDiveDragLeave(event)" ondrop="onDeepDiveDrop(event, '${secIdEsc}', '${ddIdEsc}')"` : ""}>
      <div class="px-3.5 py-2 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2"
        ${canReorder ? `draggable="true" ondragstart="onDeepDiveDragStart(event, '${secIdEsc}', '${ddIdEsc}')" ondragend="onDeepDiveDragEnd()"` : ""}>
        <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" class="flex-1 min-w-0 flex items-center justify-between gap-2 text-left text-xs font-semibold text-slate-800 dark:text-slate-200 py-0.5">
          <span class="truncate">${escapeHtml(dd.title)}</span>
        </button>
        <div class="flex items-center gap-1 shrink-0">
          ${canReorder ? `
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', -1)" ${ddIdx === 0 ? "disabled" : ""} style="${ddIdx === 0 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para cima" aria-label="Mover para cima"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M5 15l7-7 7 7"/></svg>
            </button>
            <button type="button" onclick="moveSectionDeepDive('${secIdEsc}', '${ddIdEsc}', 1)" ${ddIdx === siblings.length - 1 ? "disabled" : ""} style="${ddIdx === siblings.length - 1 ? "opacity:0.3;pointer-events:none;" : ""}" title="Mover para baixo" aria-label="Mover para baixo"
              class="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          ` : ""}
          <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', '${ddIdEsc}')" title="Editar aprofundamento" aria-label="Editar aprofundamento"
            class="p-1 rounded-md text-slate-500 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
          </button>
          <button type="button" onclick="deleteSectionDeepDive('${secIdEsc}', '${ddIdEsc}')" title="Excluir aprofundamento" aria-label="Excluir aprofundamento"
            class="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
          ${totalDescendants > 0 ? `
            <button type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')"
              title="${totalDescendants} ${totalDescendants === 1 ? 'aprofundamento aninhado' : 'aprofundamentos aninhados'}"
              aria-label="${totalDescendants} filhos"
              class="px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none bg-brand-100 dark:bg-brand-950/80 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 hover:bg-brand-200/70 dark:hover:bg-brand-900/70 transition">
              +${totalDescendants}
            </button>
          ` : ""}
          <button id="dd-toggle-btn-${ddIdEsc}" type="button" onclick="toggleDeepDiveOpen('${ddIdEsc}')" title="${ddOpen ? 'Recolher' : 'Expandir'}" aria-label="${ddOpen ? 'Recolher' : 'Expandir'}" aria-expanded="${ddOpen ? 'true' : 'false'}"
            class="p-1 rounded-md text-brand-600 dark:text-brand-400 hover:bg-white dark:hover:bg-slate-800 transition">
            <svg id="dd-chevron-${ddIdEsc}" class="w-4 h-4 transition-transform duration-200" style="${ddOpen ? 'transform:rotate(180deg);' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
          </button>
        </div>
      </div>
      <div id="dd-collapse-${ddIdEsc}" class="section-collapse-wrap" data-open="${ddOpen ? 'true' : 'false'}">
        <div class="section-collapse-inner">
          <div data-sec-id="${secIdEsc}" data-sec-hl-scope="dd-${ddIdEsc}" class="p-4 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderDeepDiveContent(dd.content)}</div>
          ${childCount > 0 ? `
            <div class="px-4 pb-5 pt-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-200/70 dark:border-slate-800 space-y-3">
              <div class="flex items-center justify-end gap-2 pl-1">
                <button type="button" onclick="openDeepDiveEditModal('${secIdEsc}', null, '${ddIdEsc}')"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white dark:bg-slate-900 hover:bg-brand-50 dark:hover:bg-brand-950/60 text-slate-600 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-slate-200 dark:border-slate-700 transition">
                  + Novo
                </button>
              </div>
              <div class="pl-3 ml-1 border-l-2 border-brand-300/70 dark:border-brand-700/60 space-y-2.5">
                ${children.map((child, cIdx) => renderSectionDeepDiveCard(sec, child, children, cIdx, byParent, depth + 1)).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      </div>
    </div>
  `;

  if (stackCount > 0) {
    return `
      <div data-dd-stack="${ddIdEsc}" data-stack-count="${stackCount}" class="relative" style="isolation:isolate; margin-bottom:${ddOpen ? 0 : stackCount * 5}px; margin-right:${ddOpen ? 0 : stackCount * 4}px;">
        ${stackLayers}
        ${cardInner}
      </div>
    `;
  }
  return cardInner;
}

function buildSectionsHTML() {
  const sections = [...(APP.currentPaper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const anyOpen = sections.some(s => APP.openSections[s.id] !== false);
  const statusMap = {
    todo: { label: "A ler", cls: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
    reading: { label: "Lendo", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
    understood: { label: "Entendido", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
    review: { label: "Revisar", cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300" }
  };

  const collapseIcon = anyOpen
    ? `<path stroke-linecap="round" stroke-linejoin="round" d="M4 14h16M4 10h16M8 6l4 4 4-4M8 18l4-4 4 4"/>`
    : `<path stroke-linecap="round" stroke-linejoin="round" d="M4 8l4-4 4 4M4 16l4 4 4-4M16 4v16"/>`;

  const stMap = APP.currentUserState?.section_status || {};
  const totalSec = sections.length;
  const understoodSec = sections.filter(s => stMap[s.id] === "understood").length;
  const targetPctSec = totalSec ? (understoodSec / totalSec) * 100 : 0;
  const animMatch = APP.progressAnim?.paperId === APP.currentPaper?.paper_id;
  const curLeadPct = animMatch ? APP.progressAnim.leadPct : targetPctSec;
  const curBarPct = animMatch ? APP.progressAnim.currentPct : targetPctSec;

  return `
    <div class="space-y-4">
      ${sections.length ? `
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div id="sections-progress-wrap" data-visible="${APP.headerCollapsed ? 'true' : 'false'}"
            class="sections-progress-wrap flex items-center gap-2 flex-1 max-w-md text-xs">
            <span class="text-slate-500 dark:text-slate-400 font-medium whitespace-nowrap">Progresso:</span>
            <div class="relative flex-1 h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
              <div id="sections-progress-lead" class="absolute inset-y-0 left-0 bg-indigo-300 dark:bg-brand-200/80 rounded-full" style="width: ${curLeadPct.toFixed(2)}%"></div>
              <div id="sections-progress-bar" class="absolute inset-y-0 left-0 bg-brand-600 dark:bg-brand-500 rounded-full" style="width: ${curBarPct.toFixed(2)}%"></div>
            </div>
            <span id="sections-progress-text" class="font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">${Math.round(curBarPct)}% (${understoodSec}/${totalSec})</span>
          </div>
          <button id="sections-toggle-all-btn" onclick="toggleAllSections()" class="ml-auto px-3 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition shrink-0 ${!anyOpen ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">${collapseIcon}</svg>
            <span>${anyOpen ? "Recolher tudo" : "Expandir tudo"}</span>
          </button>
        </div>
      ` : ""}
      ${sections.map(sec => {
    const st = APP.currentUserState?.section_status?.[sec.id] || "todo";
    const isOpen = APP.openSections[sec.id] !== false;
    const vaultCount = (APP.currentPaper.technical_vault || []).filter(v => v.section_ref === sec.id).length;
    const qaCount = (APP.currentPaper.qa_log || []).filter(q => q.section_ref === sec.id).length;
    const deepDives = sec.deep_dive || [];

    return `
          <div id="section-card-${escapeHtml(sec.id)}" class="section-card-floating rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-700/70 overflow-hidden">
            <div id="section-header-${escapeHtml(sec.id)}" class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-b from-white via-slate-50/80 to-slate-100/50 dark:from-slate-800/60 dark:via-slate-800/40 dark:to-slate-900/40 border-slate-200/70 dark:border-slate-800 ${isOpen ? 'border-b' : ''}">
              <button id="section-toggle-btn-${escapeHtml(sec.id)}" onclick="toggleSectionOpen('${escapeHtml(sec.id)}')" aria-expanded="${isOpen ? 'true' : 'false'}" class="flex items-center gap-2.5 text-left min-w-0 flex-1">
                <svg id="section-chevron-${escapeHtml(sec.id)}" class="w-4 h-4 text-slate-400 shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-90' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>
                <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(sec.title)}</h3>
              </button>

              <div class="flex flex-wrap items-center gap-2">
                ${sec.page ? `<button onclick="jumpToPdfPage(${Number(sec.page)})" title="Abrir página ${Number(sec.page)} no leitor de PDF" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/40 dark:hover:text-brand-300 transition">p. ${Number(sec.page)}</button>` : ""}
                ${vaultCount ? `<button onclick="jumpToVaultBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 transition">${vaultCount} item(ns) técnico(s)</button>` : ""}
                ${qaCount ? `<button onclick="jumpToQaBySection('${escapeHtml(sec.id)}')" class="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 hover:bg-amber-100 transition">${qaCount} dúvida(s)</button>` : ""}

                <button onclick="openSectionEditModal('${escapeHtml(sec.id)}')" title="Editar texto da seção" aria-label="Editar texto da seção"
                  class="inline-flex items-center justify-center p-1.5 rounded-lg bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                  <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"/></svg>
                </button>

                <select onchange="updateSectionStatus('${escapeHtml(sec.id)}', this.value)" class="px-2.5 py-1 rounded-lg text-xs font-semibold border-0 outline-none cursor-pointer ${statusMap[st].cls}">
                  ${Object.entries(statusMap).map(([k, info]) => `<option value="${k}" ${st === k ? 'selected' : ''}>${info.label}</option>`).join("")}
                </select>
              </div>
            </div>

            <div id="section-collapse-${escapeHtml(sec.id)}" class="section-collapse-wrap" data-open="${isOpen ? 'true' : 'false'}">
              <div class="section-collapse-inner">
                <div class="p-4 sm:p-5 space-y-4">
                  <div data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="summary" class="board-md text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderSectionText(sec.summary)}</div>

                  ${(sec.key_points || []).length ? `
                    <div class="space-y-1.5">
                      <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Pontos-Chave</div>
                      <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                        ${sec.key_points.map((kp, kpIdx) => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-1">•</span><div data-sec-id="${escapeHtml(sec.id)}" data-sec-hl-scope="kp-${kpIdx}" class="board-md min-w-0 flex-1">${renderSectionText(kp)}</div></li>`).join("")}
                      </ul>
                    </div>
                  ` : ""}

                  <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold uppercase tracking-wider text-slate-400">Aprofundamentos (${deepDives.length})</span>
                      <button type="button" onclick="openDeepDiveEditModal('${escapeHtml(sec.id)}', null)"
                        class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-200 dark:hover:text-brand-300 border border-slate-200/80 dark:border-slate-700 transition">
                        <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                        <span>Novo</span>
                      </button>
                    </div>
                    ${(() => {
      if (!deepDives.length) {
        return `<div class="text-xs text-slate-400 italic">Nenhum aprofundamento ainda. Clique em "+ Novo" ou use um patch no chat para adicionar detalhes desta seção.</div>`;
      }
      const byParent = buildDeepDiveChildrenMap(deepDives);
      const roots = byParent.get("") || [];
      return roots.map((dd, ddIdx) => renderSectionDeepDiveCard(sec, dd, roots, ddIdx, byParent, 0)).join("");
    })()}
                  </div>
                </div>
              </div>
            </div>
          </div>
        `;
  }).join("")}
    </div>
  `;
}

function understoodPercent() {
  const sections = APP.currentPaper?.sections || [];
  const map = APP.currentUserState?.section_status || {};
  return sections.length ? (sections.filter(sec => map[sec.id] === "understood").length / sections.length) * 100 : 0;
}

async function updateSectionStatus(secId, status) {
  const before = understoodPercent();
  APP.currentUserState.section_status[secId] = status;
  const after = understoodPercent();
  await persistUserState(APP.currentUserState);
  renderHeader();
  renderActiveModule();
  if (after !== before) showProgressRing(before, after);
}

// Círculo no canto da tela: surge com o progresso de antes, a borda se preenche (ou se esvazia) até o de agora e ele some
function showProgressRing(from, to) {
  let ring = document.getElementById("progress-ring");
  if (!ring) {
    ring = document.createElement("div");
    ring.id = "progress-ring";
    ring.setAttribute("role", "status");
    ring.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="52"/><circle class="fill" cx="60" cy="60" r="52" pathLength="100"/></svg><span aria-hidden="true">Progresso<b></b></span>`;
    ring.querySelector(".fill").style.strokeDashoffset = 100 - from;
    document.body.appendChild(ring);
    void ring.offsetWidth; // sem isto ele já nasceria no estado final, sem animar
    // O número lê a própria borda a cada quadro: os dois andam sempre juntos
    const fill = ring.querySelector(".fill"), number = ring.querySelector("b");
    const count = () => {
      if (!ring.isConnected) return;
      number.textContent = `${Math.round(100 - parseFloat(getComputedStyle(fill).strokeDashoffset))}%`;
      requestAnimationFrame(count);
    };
    count();
  }
  ring.setAttribute("aria-label", `Progresso de leitura: ${Math.round(to)}%`);
  ring.classList.add("is-on");
  clearTimeout(showProgressRing.fill);
  clearTimeout(showProgressRing.hide);
  clearTimeout(showProgressRing.drop);
  showProgressRing.fill = setTimeout(() => { ring.querySelector(".fill").style.strokeDashoffset = 100 - to; }, 350);
  showProgressRing.hide = setTimeout(() => {
    ring.classList.remove("is-on");
    showProgressRing.drop = setTimeout(() => ring.remove(), 400);
  }, 4500);
}

function openSectionEditModal(secId) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;

  APP.editingSectionId = sec.id;
  APP.sectionEditActiveField = "section-edit-summary";

  document.getElementById("section-edit-id-badge").textContent = sec.id;
  document.getElementById("section-edit-title").value = sec.title || "";
  document.getElementById("section-edit-summary").value = sec.summary || "";
  document.getElementById("section-edit-keypoints").value = (sec.key_points || []).join("\n");

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("section-edit-glossary-wrap");
  const chipsEl = document.getElementById("section-edit-glossary-chips");

  if (glossaryTerms.length) {
    wrap.classList.remove("hidden");
    chipsEl.innerHTML = glossaryTerms.map(g => `
      <button type="button" onclick="insertTextInSectionEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
        title="${escapeHtml(g.display || g.term)}"
        class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
        ${escapeHtml(g.term)}
      </button>
    `).join("");
  } else {
    wrap.classList.add("hidden");
    chipsEl.innerHTML = "";
  }

  updateSectionEditPreview();
  openModal("section-edit-modal");
  requestAnimationFrame(() => {
    const modal = document.getElementById("section-edit-modal");
    initTypingRiseMirrors(modal);
  });
}

function getActiveSectionEditorField() {
  const id = APP.sectionEditActiveField || "section-edit-summary";
  return document.getElementById(id) || document.getElementById("section-edit-summary");
}

function insertTextInSectionEditor(snippet) {
  const el = getActiveSectionEditorField();
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateSectionEditPreview();
}

function insertLatexInSectionEditor(prefix, suffix, placeholder) {
  const el = getActiveSectionEditorField();
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateSectionEditPreview();
}

// Resumo e pontos-chave em Markdown. Sem as quebras de linha entre as tags, que contariam como texto
// e deslocariam os grifos já salvos (eles são guardados por posição).
function renderSectionText(text) {
  return renderDeepDiveContent(text).replace(/>\n+</g, "><").trim();
}

function updateSectionEditPreview() {
  const previewEl = document.getElementById("section-edit-preview");
  if (!previewEl) return;
  const summary = document.getElementById("section-edit-summary")?.value || "";
  const rawPoints = document.getElementById("section-edit-keypoints")?.value || "";
  const points = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!summary.trim() && !points.length) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }

  previewEl.innerHTML = `
    ${summary.trim() ? `<div class="board-md">${renderSectionText(summary)}</div>` : ""}
    ${points.length ? `
      <ul class="space-y-1.5">
        ${points.map(kp => `<li class="flex items-start gap-2"><span class="text-brand-500 mt-0.5">•</span><div class="board-md min-w-0 flex-1">${renderSectionText(kp)}</div></li>`).join("")}
      </ul>
    ` : ""}
  `;
}

async function saveSectionEdit() {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingSectionId);
  if (!sec) return;

  const titleVal = document.getElementById("section-edit-title").value.trim();
  const summaryVal = document.getElementById("section-edit-summary").value.trim();
  const rawPoints = document.getElementById("section-edit-keypoints").value;
  const pointsVal = rawPoints.split(/\r?\n/).map(l => l.trim()).filter(Boolean);

  if (!titleVal) {
    showToast("O título da seção não pode ficar vazio.", "error");
    return;
  }

  sec.title = titleVal;
  sec.summary = summaryVal;
  sec.key_points = pointsVal;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição da seção no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("section-edit-modal");
  APP.editingSectionId = null;
  renderActiveModule();
  showToast("Texto da seção atualizado.", "success");
}

let _ddPreviewTimer = null;

function openDeepDiveEditModal(secId, ddId = null, defaultParentId = null) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec) return;
  const deepDives = sec.deep_dive || [];
  const existing = ddId ? deepDives.find(d => d.id === ddId) : null;

  APP.editingDeepDiveSecId = sec.id;
  APP.editingDeepDiveId = existing ? existing.id : null;

  const headingEl = document.getElementById("dd-edit-modal-heading");
  const badgeEl = document.getElementById("dd-edit-id-badge");
  const titleEl = document.getElementById("dd-edit-title");
  const parentEl = document.getElementById("dd-edit-parent");
  const contentEl = document.getElementById("dd-edit-content");
  const delBtn = document.getElementById("dd-edit-delete-btn");

  if (headingEl) headingEl.textContent = existing ? "Editar Aprofundamento" : "Novo Aprofundamento";
  if (badgeEl) badgeEl.textContent = existing ? `${sec.id} / ${existing.id}` : `${sec.id} / novo`;
  if (titleEl) titleEl.value = existing ? (existing.title || "") : "";
  if (contentEl) contentEl.value = existing ? (existing.content || "") : "";
  if (delBtn) delBtn.classList.toggle("hidden", !existing);

  if (parentEl) {
    const exclude = new Set();
    if (existing) {
      exclude.add(existing.id);
      getDeepDiveDescendantIds(deepDives, existing.id).forEach(id => exclude.add(id));
    }
    const candidates = flattenDeepDiveTreeForSelect(deepDives, exclude);
    parentEl.innerHTML = `<option value="">Nenhum (nível principal)</option>` + candidates.map(({ dd, depth }) => {
      const prefix = depth > 0 ? `${"— ".repeat(depth)}` : "";
      return `<option value="${escapeHtml(dd.id)}">${prefix}${escapeHtml(dd.title || dd.id)}</option>`;
    }).join("");
    const selectedParent = existing ? (existing.parentId || "") : (defaultParentId || "");
    parentEl.value = (!exclude.has(selectedParent) && deepDives.some(d => d.id === selectedParent)) ? selectedParent : "";
  }

  const glossaryTerms = (APP.currentPaper?.glossary || [])
    .filter(g => (g.kind === "acronym" || g.kind === "concept") && g.term && g.term.length >= 2);
  const wrap = document.getElementById("dd-edit-glossary-wrap");
  const chipsEl = document.getElementById("dd-edit-glossary-chips");
  if (wrap && chipsEl) {
    if (glossaryTerms.length) {
      wrap.classList.remove("hidden");
      chipsEl.innerHTML = glossaryTerms.map(g => `
        <button type="button" onclick="insertTextInDeepDiveEditor(this.dataset.term)" data-term="${escapeHtml(g.term)}"
          title="${escapeHtml(g.display || g.term)}"
          class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white dark:bg-slate-900 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800/70 hover:bg-brand-50 dark:hover:bg-brand-950/50 transition">
          ${escapeHtml(g.term)}
        </button>
      `).join("");
    } else {
      wrap.classList.add("hidden");
      chipsEl.innerHTML = "";
    }
  }

  updateDeepDiveEditPreview();
  openModal("deep-dive-edit-modal");

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddDirtySinceOpen = false;
  APP._ddAutoSaveTimer = setInterval(() => {
    const modalEl = document.getElementById("deep-dive-edit-modal");
    if (!modalEl || modalEl.classList.contains("hidden")) {
      clearInterval(APP._ddAutoSaveTimer);
      APP._ddAutoSaveTimer = null;
      if (APP._ddDirtySinceOpen) {
        APP._ddDirtySinceOpen = false;
        renderActiveModule();
      }
      return;
    }
    saveDeepDiveEdit(true);
  }, 1000);

  requestAnimationFrame(() => {
    const modal = document.getElementById("deep-dive-edit-modal");
    initTypingRiseMirrors(modal);
    if (contentEl && typeof syncTypingRiseMirror === "function") {
      syncTypingRiseMirror(contentEl, true);
    }
  });
}

function insertTextInDeepDiveEditor(snippet) {
  const el = document.getElementById("dd-edit-content");
  if (!el || !snippet) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  el.value = el.value.slice(0, start) + snippet + el.value.slice(end);
  el.focus();
  const pos = start + snippet.length;
  el.setSelectionRange(pos, pos);
  syncTypingRiseMirror(el, false);
  updateDeepDiveEditPreview();
}

function insertLatexInDeepDiveEditor(prefix, suffix, placeholder) {
  const el = document.getElementById("dd-edit-content");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateDeepDiveEditPreview();
}

function scheduleDeepDiveEditPreview() {
  clearTimeout(_ddPreviewTimer);
  _ddPreviewTimer = setTimeout(updateDeepDiveEditPreview, 140);
}

function updateDeepDiveEditPreview() {
  const previewEl = document.getElementById("dd-edit-preview");
  if (!previewEl) return;
  const content = document.getElementById("dd-edit-content")?.value || "";
  if (!content.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = renderDeepDiveContent(content);
  hydrateMarkdownAssets(previewEl);
}

function resetDeepDiveImageDraft() {
  APP._ddImgDraft = {
    items: [],
    sizePct: 60,
    sizeEdited: false,
    align: "center",
    layout: "stack",
    urlInput: ""
  };
}

function openDeepDiveImageModal() {
  resetDeepDiveImageDraft();
  renderDeepDiveImageModal();
  openModal("dd-image-modal");
}

function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error("Erro ao ler imagem."));
    reader.readAsDataURL(file);
  });
}

async function handleDeepDiveImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith("image/"));
  if (!files.length) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();

  for (const file of files) {
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const baseName = String(file.name || "Imagem").replace(/\.[^.]+$/, "");
      APP._ddImgDraft.items.push({
        id: `ddimg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        alt: baseName || "Imagem",
        dataUrl,
        externalUrl: null,
        mime: file.type || "image/png"
      });
    } catch (err) {
      console.warn("Erro ao carregar imagem:", err);
    }
  }

  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function addDeepDiveImageUrl() {
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const inp = document.getElementById("dd-img-url-input");
  const url = (inp?.value || "").trim();
  if (!url) {
    showToast("Informe uma URL de imagem válida.", "info");
    inp?.focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    showToast("A URL precisa começar com http:// ou https://.", "error");
    inp?.focus();
    return;
  }
  APP._ddImgDraft.items.push({
    id: `ddurl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    alt: "Imagem",
    dataUrl: url,
    externalUrl: url,
    mime: ""
  });
  APP._ddImgDraft.urlInput = "";
  if (APP._ddImgDraft.items.length >= 2 && APP._ddImgDraft.layout === "row" && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function removeDeepDiveImageDraftItem(idx) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.items.splice(idx, 1);
  renderDeepDiveImageModal();
}

function updateDeepDiveImageAlt(idx, val) {
  if (!APP._ddImgDraft?.items?.[idx]) return;
  APP._ddImgDraft.items[idx].alt = val;
}

function setDeepDiveImageLayout(layout) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.layout = layout === "row" ? "row" : "stack";
  if (APP._ddImgDraft.layout === "row" && APP._ddImgDraft.items.length >= 2 && !APP._ddImgDraft.sizeEdited) {
    APP._ddImgDraft.sizePct = Math.max(15, Math.min(48, Math.floor(94 / APP._ddImgDraft.items.length)));
  }
  renderDeepDiveImageModal();
}

function setDeepDiveImageAlign(align) {
  if (!APP._ddImgDraft) return;
  APP._ddImgDraft.align = ["left", "center", "right"].includes(align) ? align : "center";
  renderDeepDiveImageModal();
}

function setDeepDiveImageSize(pct, fromSlider = false) {
  if (!APP._ddImgDraft) return;
  const clamped = Math.max(15, Math.min(100, Math.round(Number(pct) || 60)));
  APP._ddImgDraft.sizePct = clamped;
  APP._ddImgDraft.sizeEdited = true;
  if (fromSlider) {
    const lbl = document.getElementById("dd-img-size-label");
    if (lbl) lbl.textContent = `${clamped}%`;
    const preview = document.getElementById("dd-img-live-preview");
    if (preview) {
      preview.querySelectorAll("img").forEach(img => { img.style.width = `${clamped}%`; });
    }
    return;
  }
  renderDeepDiveImageModal();
}

function renderDeepDiveImageModal() {
  const body = document.getElementById("dd-image-modal-body");
  if (!body) return;
  if (!APP._ddImgDraft) resetDeepDiveImageDraft();
  const d = APP._ddImgDraft;
  const isRow = d.layout === "row" && d.items.length > 1;
  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");

  const presets = [
    { label: "Pequena (25%)", val: 25 },
    { label: "Média (50%)", val: 50 },
    { label: "Grande (75%)", val: 75 },
    { label: "Total (100%)", val: 100 }
  ];

  const previewInner = d.items.length
    ? (isRow
      ? `<div class="dd-img-row ${alignClass}">${d.items.map(it => `<img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" />`).join("")}</div>`
      : d.items.map(it => `<div class="dd-img-wrap ${alignClass}"><img src="${escapeHtml(it.dataUrl)}" alt="${escapeHtml(it.alt || 'Imagem')}" style="width:${d.sizePct}%;" /></div>`).join(""))
    : `<div class="py-5 text-center text-xs text-slate-400 italic">Adicione uma ou mais imagens acima para visualizar como ficará no texto.</div>`;

  body.innerHTML = `
    <input id="dd-img-file-input" type="file" accept="image/*" multiple class="hidden"
      onchange="handleDeepDiveImageFiles(this.files); this.value='';" />

    <div
      ondragover="event.preventDefault(); this.classList.add('border-brand-500','bg-brand-50/40');"
      ondragleave="this.classList.remove('border-brand-500','bg-brand-50/40');"
      ondrop="event.preventDefault(); this.classList.remove('border-brand-500','bg-brand-50/40'); handleDeepDiveImageFiles(event.dataTransfer?.files);"
      class="p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 text-center space-y-2 transition">
      <div class="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onclick="document.getElementById('dd-img-file-input')?.click()"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
          </svg>
          <span>Escolher imagem(ns)</span>
        </button>
      </div>
      <p class="text-[11px] text-slate-500 dark:text-slate-400">
        Selecione uma ou várias imagens, arraste aqui ou cole com <strong>Ctrl+V</strong>.
      </p>
      <div class="flex items-center gap-2 pt-1 max-w-md mx-auto">
        <input id="dd-img-url-input" type="url" value="${escapeHtml(d.urlInput || '')}"
          placeholder="Ou cole uma URL (https://...)"
          oninput="if(APP._ddImgDraft) APP._ddImgDraft.urlInput=this.value;"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addDeepDiveImageUrl();}"
          class="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
        <button type="button" onclick="addDeepDiveImageUrl()"
          class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-brand-400 transition shrink-0">
          + URL
        </button>
      </div>
    </div>

    ${d.items.length ? `
      <div class="space-y-1.5">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Imagens selecionadas (${d.items.length})
        </div>
        <div class="space-y-1.5 max-h-36 overflow-y-auto pr-1">
          ${d.items.map((it, idx) => `
            <div class="flex items-center gap-2.5 p-2 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <img src="${escapeHtml(it.dataUrl)}" alt="" class="w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-white dark:bg-slate-900" />
              <input type="text" value="${escapeHtml(it.alt || '')}" placeholder="Descrição / texto alternativo"
                oninput="updateDeepDiveImageAlt(${idx}, this.value)"
                class="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 outline-none focus:ring-2 focus:ring-brand-500" />
              <button type="button" onclick="removeDeepDiveImageDraftItem(${idx})" title="Remover imagem"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition shrink-0">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          `).join("")}
        </div>
      </div>
    ` : ""}

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Posição no texto</div>
        <div class="grid grid-cols-3 gap-1.5">
          ${[
      { id: "left", label: "Esquerda" },
      { id: "center", label: "Centro" },
      { id: "right", label: "Direita" }
    ].map(p => `
            <button type="button" onclick="setDeepDiveImageAlign('${p.id}')"
              class="px-2 py-1.5 rounded-lg text-xs font-semibold border transition ${d.align === p.id
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
              ${p.label}
            </button>
          `).join("")}
        </div>
      </div>

      <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
        <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Disposição</div>
        <div class="grid grid-cols-2 gap-1.5">
          <button type="button" onclick="setDeepDiveImageLayout('stack')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'stack'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Empilhadas
          </button>
          <button type="button" onclick="setDeepDiveImageLayout('row')"
            class="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${d.layout === 'row'
      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            Lado a lado
          </button>
        </div>
      </div>
    </div>

    <div class="p-3 rounded-xl bg-slate-50/90 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Tamanho ${d.layout === "row" && d.items.length > 1 ? "de cada imagem na linha" : "no texto"}</span>
        <span id="dd-img-size-label" class="text-xs font-bold tabular-nums text-brand-600 dark:text-brand-400">${d.sizePct}%</span>
      </div>
      <div class="flex flex-wrap gap-1.5">
        ${presets.map(pr => `
          <button type="button" onclick="setDeepDiveImageSize(${pr.val})"
            class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${d.sizePct === pr.val
          ? 'bg-brand-600 text-white border-brand-600'
          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-brand-400'}">
            ${pr.label}
          </button>
        `).join("")}
      </div>
      <input type="range" min="15" max="100" step="1" value="${d.sizePct}"
        oninput="setDeepDiveImageSize(this.value, true)"
        class="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-slate-200 dark:bg-slate-700 accent-brand-600" />
    </div>

    <div class="p-3 rounded-xl bg-white dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">Pré-visualização</div>
      <div id="dd-img-live-preview" class="board-md text-xs text-slate-600 dark:text-slate-300">${previewInner}</div>
    </div>
  `;
}

async function insertImagesIntoDeepDiveEditor() {
  const d = APP._ddImgDraft;
  if (!d || !d.items.length) {
    showToast("Carregue pelo menos uma imagem antes de inserir.", "info");
    return;
  }

  const resolvedTags = [];
  for (const item of d.items) {
    let src = "";
    if (item.externalUrl) {
      src = item.externalUrl;
    } else if (item.dataUrl) {
      const assetId = item.id;
      if (typeof BoardEditor !== "undefined") {
        BoardEditor.assetCache.set(assetId, item.dataUrl);
      }
      if (DB.available) {
        try {
          await DB.saveBoardAsset({
            asset_id: assetId,
            data_url: item.dataUrl,
            mime: item.mime || "image/png",
            created_at: new Date().toISOString()
          });
        } catch (err) {
          console.warn("Aviso ao salvar imagem do aprofundamento no IndexedDB:", err);
        }
      }
      src = `pd-asset://${assetId}`;
    }
    if (!src) continue;
    const altSafe = escapeHtml(item.alt || "Imagem");
    resolvedTags.push(`<img src="${escapeHtml(src)}" alt="${altSafe}" style="width: ${d.sizePct}%;" />`);
  }

  if (!resolvedTags.length) return;

  const alignClass = d.align === "left" ? "dd-align-left" : (d.align === "right" ? "dd-align-right" : "dd-align-center");
  let snippet = "";
  if (d.layout === "row" && resolvedTags.length > 1) {
    snippet = `<div class="dd-img-row ${alignClass}">\n  ${resolvedTags.join("\n  ")}\n</div>`;
  } else {
    snippet = resolvedTags.map(tag => `<div class="dd-img-wrap ${alignClass}">${tag}</div>`).join("\n");
  }

  closeModal("dd-image-modal");
  insertTextInDeepDiveEditor(`\n\n${snippet}\n\n`);
  const previewEl = document.getElementById("dd-edit-preview");
  if (previewEl) hydrateMarkdownAssets(previewEl);
}

function bindDeepDiveImageShortcuts() {
  if (window._ddImgShortcutsBound) return;
  window._ddImgShortcutsBound = true;

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "m") {
      const imgModal = document.getElementById("dd-image-modal");
      const ddModal = document.getElementById("deep-dive-edit-modal");
      if (imgModal && !imgModal.classList.contains("hidden")) {
        e.preventDefault();
        return;
      }
      if (ddModal && !ddModal.classList.contains("hidden")) {
        e.preventDefault();
        openDeepDiveImageModal();
        return;
      }
      if (APP.activeTab === "sections" && APP.currentPaper) {
        const anyModalOpen = Array.from(document.querySelectorAll('[id$="-modal"]')).some(el => !el.classList.contains("hidden"));
        if (anyModalOpen) return;
        e.preventDefault();
        let targetSec = null;
        let targetDd = null;
        for (const sec of (APP.currentPaper.sections || [])) {
          for (const dd of (sec.deep_dive || [])) {
            if (APP.openDeepDives?.[dd.id]) {
              targetSec = sec;
              targetDd = dd;
              break;
            }
          }
          if (targetDd) break;
        }
        if (targetSec && targetDd) {
          openDeepDiveEditModal(targetSec.id, targetDd.id);
          openDeepDiveImageModal();
        } else {
          showToast("Abra ou edite um aprofundamento para inserir imagens com Ctrl+M.", "info");
        }
      }
    }
  });

  document.addEventListener("paste", (e) => {
    const imgModal = document.getElementById("dd-image-modal");
    if (!imgModal || imgModal.classList.contains("hidden")) return;
    const items = Array.from(e.clipboardData?.items || []);
    const imgFiles = items
      .filter(it => it.type && it.type.startsWith("image/"))
      .map(it => it.getAsFile())
      .filter(Boolean);
    if (imgFiles.length) {
      e.preventDefault();
      handleDeepDiveImageFiles(imgFiles);
    }
  });
}

async function saveDeepDiveEdit(isAutoSave = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === APP.editingDeepDiveSecId);
  if (!sec) return;
  const titleVal = (document.getElementById("dd-edit-title")?.value || "").trim();
  const contentVal = (document.getElementById("dd-edit-content")?.value || "").trim();
  let parentVal = (document.getElementById("dd-edit-parent")?.value || "").trim() || null;
  if (!titleVal) {
    if (!isAutoSave) showToast("O título do tópico não pode ficar vazio.", "error");
    return;
  }

  sec.deep_dive = sec.deep_dive || [];
  let savedId = APP.editingDeepDiveId;
  let changed = false;
  if (savedId) {
    const forbidden = getDeepDiveDescendantIds(sec.deep_dive, savedId);
    forbidden.add(savedId);
    if (parentVal && (forbidden.has(parentVal) || !sec.deep_dive.some(d => d.id === parentVal))) {
      parentVal = null;
    }
    const idx = sec.deep_dive.findIndex(d => d.id === savedId);
    if (idx >= 0) {
      const prev = sec.deep_dive[idx];
      const updated = { ...prev, title: titleVal, content: contentVal };
      if (parentVal) updated.parentId = parentVal;
      else delete updated.parentId;
      if (prev.title !== updated.title || prev.content !== updated.content || (prev.parentId || null) !== (updated.parentId || null)) {
        sec.deep_dive[idx] = updated;
        changed = true;
      }
    } else {
      const item = { id: savedId, title: titleVal, content: contentVal };
      if (parentVal) item.parentId = parentVal;
      sec.deep_dive.push(item);
      changed = true;
    }
  } else {
    savedId = `dd_${Date.now().toString(36)}`;
    if (parentVal && !sec.deep_dive.some(d => d.id === parentVal)) parentVal = null;
    const item = { id: savedId, title: titleVal, content: contentVal };
    if (parentVal) item.parentId = parentVal;
    sec.deep_dive.push(item);
    APP.editingDeepDiveId = savedId;
    changed = true;
  }
  if (parentVal) {
    const byId = new Map(sec.deep_dive.map(d => [d.id, d]));
    let curId = parentVal;
    const seen = new Set();
    while (curId && !seen.has(curId)) {
      seen.add(curId);
      APP.openDeepDives[curId] = true;
      curId = byId.get(curId)?.parentId || null;
    }
  }
  APP.openDeepDives[savedId] = true;

  if (changed && DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar aprofundamento no IndexedDB:", err);
      if (!isAutoSave) showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  if (isAutoSave) {
    if (changed) APP._ddDirtySinceOpen = true;
    return;
  }

  clearInterval(APP._ddAutoSaveTimer);
  APP._ddAutoSaveTimer = null;
  APP._ddDirtySinceOpen = false;
  closeModal("deep-dive-edit-modal");
  APP.editingDeepDiveSecId = null;
  APP.editingDeepDiveId = null;
  renderActiveModule();
  showToast("Aprofundamento salvo.", "success");
}

async function executeDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;

  const toRemove = getDeepDiveDescendantIds(sec.deep_dive, ddId);
  toRemove.add(ddId);
  sec.deep_dive = sec.deep_dive.filter(d => !toRemove.has(d.id));
  toRemove.forEach(id => { delete APP.openDeepDives[id]; });

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir aprofundamento no IndexedDB:", err);
      showToast("Excluído em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  if (fromModal) {
    closeModal("deep-dive-edit-modal");
    APP.editingDeepDiveSecId = null;
    APP.editingDeepDiveId = null;
  }
  renderActiveModule();
  showToast(toRemove.size > 1 ? `Aprofundamento e ${toRemove.size - 1} filho(s) excluídos.` : "Aprofundamento excluído.", "info");
}

function promptDeleteSectionDeepDive(secId, ddId, fromModal = false) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const target = sec.deep_dive.find(d => d.id === ddId);
  if (!target) return;
  const descCount = getDeepDiveDescendantIds(sec.deep_dive, ddId).size;

  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = descCount > 0
      ? `Tem certeza que deseja excluir "${target.title || ddId}" e seus ${descCount} aprofundamento(s) filho(s)?`
      : `Tem certeza que deseja excluir "${target.title || ddId}"?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteSectionDeepDive(secId, ddId, fromModal);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteSectionDeepDive(secId, ddId, fromModal);
  }
}

function deleteSectionDeepDive(secId, ddId) {
  promptDeleteSectionDeepDive(secId, ddId, false);
}

function deleteCurrentDeepDiveFromModal() {
  if (!APP.editingDeepDiveSecId || !APP.editingDeepDiveId) return;
  promptDeleteSectionDeepDive(APP.editingDeepDiveSecId, APP.editingDeepDiveId, true);
}

function captureDeepDivePositions(secId) {
  const map = new Map();
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return map;
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    map.set(el.dataset.ddCard, el.getBoundingClientRect().top);
  });
  return map;
}

function animateDeepDiveReorder(secId, prevTops, movedDdId) {
  if (!prevTops || !prevTops.size) return;
  const secCard = document.getElementById(`section-card-${secId}`);
  if (!secCard) return;
  const animated = [];
  secCard.querySelectorAll("[data-dd-card]").forEach(el => {
    const id = el.dataset.ddCard;
    const prevTop = prevTops.get(id);
    if (prevTop === undefined) return;
    const dy = prevTop - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    if (id === movedDdId) {
      el.style.position = "relative";
      el.style.zIndex = "5";
    }
    animated.push(el);
  });
  if (!animated.length) return;
  void secCard.offsetHeight;
  requestAnimationFrame(() => {
    animated.forEach(el => {
      el.style.transition = "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translateY(0)";
      const cleanup = () => {
        el.style.transition = "";
        el.style.transform = "";
        el.style.position = "";
        el.style.zIndex = "";
      };
      el.addEventListener("transitionend", cleanup, { once: true });
      setTimeout(cleanup, 320);
    });
  });
}

async function moveSectionDeepDive(secId, ddId, delta) {
  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive) || sec.deep_dive.length < 2) return;
  const validIds = new Set(sec.deep_dive.map(d => d.id));
  const normParent = (d) => (d.parentId && d.parentId !== d.id && validIds.has(d.parentId)) ? d.parentId : "";
  const curItem = sec.deep_dive.find(d => d.id === ddId);
  if (!curItem) return;
  const parentKey = normParent(curItem);
  const siblings = sec.deep_dive.filter(d => normParent(d) === parentKey);
  const sibIdx = siblings.findIndex(d => d.id === ddId);
  const nextSibIdx = sibIdx + delta;
  if (sibIdx < 0 || nextSibIdx < 0 || nextSibIdx >= siblings.length) return;

  const otherId = siblings[nextSibIdx].id;
  const idxA = sec.deep_dive.findIndex(d => d.id === ddId);
  const idxB = sec.deep_dive.findIndex(d => d.id === otherId);
  if (idxA < 0 || idxB < 0) return;

  const prevTops = captureDeepDivePositions(secId);
  const tmp = sec.deep_dive[idxA];
  sec.deep_dive[idxA] = sec.deep_dive[idxB];
  sec.deep_dive[idxB] = tmp;

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar ordem dos aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragStart(e, secId, ddId) {
  e.stopPropagation();
  APP._draggingDeepDive = { secId, ddId };
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", ddId);
  }
}

function onDeepDiveDragOver(e, secId) {
  if (!APP._draggingDeepDive || APP._draggingDeepDive.secId !== secId) return;
  e.preventDefault();
  e.stopPropagation();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  e.currentTarget.classList.add("ring-2", "ring-brand-500");
}

function onDeepDiveDragLeave(e) {
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
}

async function onDeepDiveDrop(e, secId, targetDdId) {
  e.preventDefault();
  e.stopPropagation();
  e.currentTarget.classList.remove("ring-2", "ring-brand-500");
  const drag = APP._draggingDeepDive;
  APP._draggingDeepDive = null;
  if (!drag || drag.secId !== secId || drag.ddId === targetDdId) return;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === secId);
  if (!sec || !Array.isArray(sec.deep_dive)) return;
  const fromIdx = sec.deep_dive.findIndex(d => d.id === drag.ddId);
  const toIdx = sec.deep_dive.findIndex(d => d.id === targetDdId);
  if (fromIdx < 0 || toIdx < 0) return;
  const fromParent = sec.deep_dive[fromIdx].parentId || "";
  const toParent = sec.deep_dive[toIdx].parentId || "";
  if (fromParent !== toParent) return;

  const prevTops = captureDeepDivePositions(secId);
  const [item] = sec.deep_dive.splice(fromIdx, 1);
  sec.deep_dive.splice(toIdx, 0, item);

  renderActiveModule();
  animateDeepDiveReorder(secId, prevTops, drag.ddId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao reordenar aprofundamentos no IndexedDB:", err);
    }
  }
}

function onDeepDiveDragEnd() {
  APP._draggingDeepDive = null;
}

/* -------------------------------------------------------------------------
   MÓDULO 4: COFRE TÉCNICO
------------------------------------------------------------------------- */
function toggleVaultDetails() {
  APP.vaultHideDetails = !APP.vaultHideDetails;
  renderActiveModule();
}

function buildVaultHTML() {
  const items = APP.currentPaper.technical_vault || [];
  const sections = APP.currentPaper.sections || [];
  const kindLabels = { all: "Todos", equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };
  const hidden = APP.vaultHideDetails;
  const toggleLabel = hidden ? "Mostrar descrições" : "Ocultar descrições";

  const filtered = items.filter(it => {
    const mKind = APP.vaultKind === "all" || it.kind === APP.vaultKind;
    const mSec = APP.vaultSection === "all" || it.section_ref === APP.vaultSection;
    return mKind && mSec;
  });

  return `
    <div class="space-y-5">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-2 min-w-0">
          <select onchange="APP.vaultSection=this.value; renderActiveModule();" class="min-w-0 max-w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 outline-none">
            <option value="all" ${APP.vaultSection === "all" ? "selected" : ""}>Todas as Seções</option>
            ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.vaultSection === s.id ? "selected" : ""}>${escapeHtml(s.title)}</option>`).join("")}
          </select>
          <button onclick="toggleVaultDetails()" title="${toggleLabel}" aria-label="${toggleLabel}" class="p-2.5 rounded-xl border flex items-center justify-center transition shrink-0 ${hidden ? 'bg-brand-600 text-white border-brand-600 shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'}">
            ${getDetailsToggleInnerHTML(hidden, true)}
          </button>
          <button type="button" onclick="openVaultEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo item</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 shrink-0">
          ${Object.entries(kindLabels).map(([k, lbl]) => `
            <button onclick="APP.vaultKind='${k}'; renderActiveModule();" class="px-3 py-1.5 rounded-lg text-xs font-medium transition ${APP.vaultKind === k ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}">${lbl}</button>
          `).join("")}
        </div>
      </div>

      <div class="space-y-4">
        ${filtered.length ? filtered.map(it => {
    const mode = APP.vaultModes[it.id] || "both";
    const sec = sections.find(s => s.id === it.section_ref);
    const isHighlighted = APP.highlightVaultId === it.id;

    return `
            <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${isHighlighted ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-slate-200 dark:border-slate-800'} shadow-sm space-y-4">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase shrink-0 ${kindColors[it.kind] || 'bg-slate-100'}">${kindLabels[it.kind] || it.kind}</span>
                  <h3 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white">${escapeHtml(it.label)}</h3>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" onclick="openVaultEditModal('${escapeHtml(it.id)}')"
                    title="Editar item do Cofre Técnico" aria-label="Editar ${escapeHtml(it.label || 'item')}"
                    class="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 border border-transparent hover:border-slate-200 dark:hover:border-slate-700 transition">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  </button>
                  ${it.proof ? `
                    <button onclick="openVaultProofModal('${escapeHtml(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>
                      <span>Ver Prova${Array.isArray(it.proof?.steps) && it.proof.steps.length ? ` (${it.proof.steps.length})` : ""}</span>
                    </button>
                  ` : `
                    <button onclick="openVaultProofModal('${escapeHtml(it.id)}')" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 hover:bg-brand-50 dark:bg-slate-800 dark:hover:bg-brand-950/50 text-slate-700 hover:text-brand-700 dark:text-slate-300 dark:hover:text-brand-300 border border-dashed border-slate-300 dark:border-slate-700 hover:border-brand-400 transition">
                      <svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                      <span>Adicionar Prova</span>
                    </button>
                  `}
                  ${sec ? `<button onclick="jumpToSection('${escapeHtml(sec.id)}')" class="text-xs text-brand-600 dark:text-brand-400 hover:underline">${escapeHtml(sec.title)}</button>` : ""}
                </div>
              </div>

              ${it.latex ? `
                <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                  ${renderLatexExpr(it.latex, true)}
                </div>
              ` : ""}

              ${!hidden ? `
                <div class="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl w-fit">
                  ${[["both", "Ambos"], ["intuition", "Intuição"], ["formal", "Formalismo & Premissas"]].map(([m, lbl]) => `
                    <button onclick="APP.vaultModes['${escapeHtml(it.id)}']='${m}'; renderActiveModule();" class="px-2.5 py-1 rounded-lg text-xs font-medium transition ${mode === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'}">${lbl}</button>
                  `).join("")}
                </div>

                <div class="grid grid-cols-1 ${mode === 'both' ? 'md:grid-cols-2' : ''} gap-3">
                  ${(mode === "both" || mode === "intuition") ? `
                    <div class="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-900/40">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">Intuição</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.intuition)}</p>
                    </div>
                  ` : ""}
                  ${(mode === "both" || mode === "formal") ? `
                    <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
                      <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Formalismo & Premissas</div>
                      <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(it.formal_notes)}</p>
                    </div>
                  ` : ""}
                </div>
              ` : ""}

              ${(it.related_glossary_ids || []).length ? `
                <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span class="text-[11px] text-slate-400 mr-1">Variáveis / Termos:</span>
                  ${it.related_glossary_ids.map(gid => {
      const g = (APP.currentPaper.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeHtml(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).join("")}
                </div>
              ` : ""}
            </div>
          `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhum item técnico encontrado para este filtro.</div>`}
      </div>
    </div>
  `;
}

function buildProofPromptText(item) {
  const paperTitle = APP.currentPaper?.meta?.title || APP.currentPaper?.paper_id || "artigo atual";
  const paperId = APP.currentPaper?.paper_id || "id-do-documento";
  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindText = kindLabels[item.kind] || "Item";
  const eqInfo = item.latex ? `\n${kindText} em LaTeX: ${item.latex}` : "";
  return `Prove passo a passo de forma completa e bem estruturada o item "${item.label}" (vault_id: "${item.id}") do artigo "${paperTitle}" (paper_id: "${paperId}").${eqInfo}\n\nAo final da explicação, gere o patch especial do PaperDash usando "technical_vault_proof_upsert" para o vault_id "${item.id}" seguindo o paperDashSkill.md.`;
}

function openImportFromProofModal() {
  closeModal("vault-proof-modal");
  openImportModal();
}

async function copyProofPrompt(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;
  const text = buildProofPromptText(item);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.getElementById("proof-prompt-preview");
      if (ta) {
        ta.select();
        document.execCommand("copy");
      }
    }
    showToast("Prompt copiado! Cole no chat da IA para gerar o patch da prova.", "success");
  } catch (err) {
    showToast("Selecione e copie o prompt manualmente na caixa abaixo.", "info");
  }
}

function openVaultProofModal(vaultId) {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!item) return;

  const kindLabels = { equation: "Equação", theorem: "Teorema", algorithm: "Algoritmo", definition: "Definição" };
  const kindColors = {
    equation: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300",
    theorem: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
    algorithm: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
    definition: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300"
  };

  const kindEl = document.getElementById("proof-modal-kind");
  const titleEl = document.getElementById("proof-modal-title");
  const subEl = document.getElementById("proof-modal-subtitle");
  const secBtn = document.getElementById("proof-modal-section-btn");
  const bodyEl = document.getElementById("proof-modal-body");
  const footerLeftEl = document.getElementById("proof-modal-footer-left");

  kindEl.className = `px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase ${kindColors[item.kind] || "bg-slate-100 text-slate-600"}`;
  kindEl.textContent = kindLabels[item.kind] || item.kind;

  const sec = (APP.currentPaper?.sections || []).find(s => s.id === item.section_ref);
  if (sec) {
    secBtn.classList.remove("hidden");
    secBtn.textContent = `${sec.title} →`;
    secBtn.onclick = () => {
      closeModal("vault-proof-modal");
      jumpToSection(sec.id);
    };
  } else {
    secBtn.classList.add("hidden");
    secBtn.onclick = null;
  }

  const proof = item.proof;
  if (!proof) {
    const kindSubject = {
      equation: "Esta equação",
      theorem: "Este teorema",
      algorithm: "Este algoritmo",
      definition: "Esta definição"
    }[item.kind] || "Este item";
    titleEl.textContent = `Adicionar Prova — ${item.label}`;
    subEl.textContent = "Peça a demonstração para a IA e cole o patch de atualização gerado.";
    const promptText = buildProofPromptText(item);

    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}

      <div class="p-4 rounded-2xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/80 dark:border-brand-900/50 space-y-3">
        <div class="space-y-1">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300">Como adicionar a prova</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            ${kindSubject} ainda não possui uma demonstração vinculada. Copie o prompt abaixo, envie para a sua IA junto com o artigo e depois importe o JSON de patch retornado.
          </p>
        </div>
        <textarea id="proof-prompt-preview" readonly rows="5"
          class="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 font-mono text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(promptText)}</textarea>
        <div class="flex flex-wrap items-center gap-2">
          <button onclick="copyProofPrompt('${escapeHtml(item.id)}')"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition">
            Copiar prompt para IA
          </button>
          <button onclick="openImportFromProofModal()"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
            Importar Patch JSON
          </button>
        </div>
      </div>
    `;
    footerLeftEl.innerHTML = "";
    openModal("vault-proof-modal");
    return;
  }

  if (typeof proof === "string") {
    titleEl.textContent = `Prova — ${item.label}`;
    subEl.textContent = "Demonstração vinculada a este item do Cofre Técnico.";
    bodyEl.innerHTML = `
      ${item.latex ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-x-auto text-center">
          ${renderLatexExpr(item.latex, true)}
        </div>
      ` : ""}
      <div class="p-4 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
        ${renderRichText(proof)}
      </div>
    `;
  } else {
    titleEl.textContent = proof.title || `Prova — ${item.label}`;
    subEl.textContent = proof.title ? item.label : "Demonstração estruturada passo a passo";

    const assumptions = Array.isArray(proof.assumptions) ? proof.assumptions.filter(Boolean) : [];
    const steps = Array.isArray(proof.steps) ? proof.steps : [];
    const statementLatex = proof.statement && proof.statement !== item.latex ? proof.statement : "";

    const relatedChips = (item.related_glossary_ids || []).map(gid => {
      const g = (APP.currentPaper?.glossary || []).find(x => x.id === gid);
      if (!g) return "";
      const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
      return `<button onclick="showGlossaryPopover(event, '${escapeHtml(g.id)}')" class="px-2.5 py-1 rounded-lg text-xs font-medium bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/50 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200/70 dark:border-brand-800/60 transition">${label}</button>`;
    }).filter(Boolean).join("");

    bodyEl.innerHTML = `
      ${(item.latex || statementLatex) ? `
        <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-400">Enunciado / Alvo</div>
          ${item.latex ? `<div class="overflow-x-auto text-center">${renderLatexExpr(item.latex, true)}</div>` : ""}
          ${statementLatex ? `<div class="overflow-x-auto text-center pt-1 border-t border-slate-200/70 dark:border-slate-800">${renderLatexExpr(statementLatex, true)}</div>` : ""}
        </div>
      ` : ""}

      ${proof.strategy ? `
        <div class="p-4 rounded-xl bg-brand-50/60 dark:bg-brand-950/20 border border-brand-200/70 dark:border-brand-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-1">Estratégia da Prova</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.strategy)}</p>
        </div>
      ` : ""}

      ${assumptions.length ? `
        <div class="p-4 rounded-xl bg-sky-50/60 dark:bg-sky-950/20 border border-sky-200/70 dark:border-sky-900/50">
          <div class="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300 mb-2">Hipóteses & Premissas (${assumptions.length})</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${assumptions.map(a => `<li class="flex items-start gap-2"><span class="text-sky-500 mt-1">•</span><span>${renderRichText(a)}</span></li>`).join("")}
          </ul>
        </div>
      ` : ""}

      ${steps.length ? `
        <div class="space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-400">Passos da Demonstração (${steps.length})</div>
          <div class="space-y-3">
            ${steps.map((st, idx) => {
      const num = st.step_number || (idx + 1);
      return `
                <div class="p-4 rounded-xl bg-white dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <span class="w-6 h-6 rounded-full bg-brand-600 text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">${escapeHtml(String(num))}</span>
                      <h4 class="text-sm font-bold text-slate-900 dark:text-white">${escapeHtml(st.title || `Passo ${num}`)}</h4>
                    </div>
                    ${st.justification ? `<span class="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">${escapeHtml(st.justification)}</span>` : ""}
                  </div>
                  ${st.explanation ? `<p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(st.explanation)}</p>` : ""}
                  ${st.latex ? `
                    <div class="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 overflow-x-auto text-center">
                      ${renderLatexExpr(st.latex, true)}
                    </div>
                  ` : ""}
                </div>
              `;
    }).join("")}
          </div>
        </div>
      ` : ""}

      ${proof.conclusion ? `
        <div class="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">Conclusão</span>
            <span class="text-xs font-bold text-emerald-700 dark:text-emerald-400" title="Q.E.D.">∎ Q.E.D.</span>
          </div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(proof.conclusion)}</p>
        </div>
      ` : ""}

      ${proof.notes ? `
        <div class="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-700/60">
          <div class="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">Observações</div>
          <p class="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(proof.notes)}</p>
        </div>
      ` : ""}

      ${relatedChips ? `
        <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-[11px] text-slate-400 mr-1">Variáveis / Termos:</span>
          ${relatedChips}
        </div>
      ` : ""}
    `;
  }

  footerLeftEl.innerHTML = `
    <button onclick="openImportFromProofModal()"
      class="px-3.5 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition">
      Atualizar via Patch
    </button>
    <button type="button" onclick="closeModal('vault-proof-modal'); openVaultEditModal('${escapeHtml(item.id)}', true)"
      class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-brand-50 hover:bg-brand-100 dark:bg-brand-950/60 dark:hover:bg-brand-900/60 text-brand-700 dark:text-brand-300 border border-brand-200 dark:border-brand-800 transition">
      Editar Prova
    </button>
  `;

  openModal("vault-proof-modal");
}

function renderVaultEditGlossaryList() {
  const wrap = document.getElementById("vault-edit-glossary-wrap");
  const listEl = document.getElementById("vault-edit-glossary-list");
  if (!wrap || !listEl) return;
  const glossary = APP.currentPaper?.glossary || [];
  if (!glossary.length) {
    wrap.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  listEl.innerHTML = glossary.map(g => {
    const active = APP.vaultEditSelectedGlossaryIds.has(g.id);
    const label = g.kind === "symbol" ? renderLatexExpr(g.term, false) : escapeHtml(g.term);
    return `
      <button type="button" onclick="toggleVaultEditGlossary('${escapeHtml(g.id)}')"
        title="${escapeHtml(g.display || g.term || '')}"
        class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium border transition ${active
        ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'}">
        <span>${label}</span>
        ${active ? `<span>✓</span>` : ""}
      </button>
    `;
  }).join("");
}

function toggleVaultEditGlossary(gid) {
  if (!gid) return;
  if (APP.vaultEditSelectedGlossaryIds.has(gid)) {
    APP.vaultEditSelectedGlossaryIds.delete(gid);
  } else {
    APP.vaultEditSelectedGlossaryIds.add(gid);
  }
  renderVaultEditGlossaryList();
}

function updateVaultEditLatexPreview() {
  const latex = document.getElementById("vault-edit-latex")?.value || "";
  const preview = document.getElementById("vault-edit-latex-preview");
  if (!preview) return;
  if (!latex.trim()) {
    preview.classList.add("hidden");
    preview.innerHTML = "";
    return;
  }
  preview.classList.remove("hidden");
  preview.innerHTML = renderLatexExpr(latex.trim(), true);
}

function updateVaultEditRichPreview() {
  const preview = document.getElementById("vault-edit-rich-preview");
  if (!preview) return;
  const intuition = document.getElementById("vault-edit-intuition")?.value || "";
  const formal = document.getElementById("vault-edit-formal")?.value || "";
  if (!intuition.trim() && !formal.trim()) {
    preview.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  preview.innerHTML = `
    ${intuition.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-0.5">Intuição</div><p class="leading-relaxed">${renderRichText(intuition)}</p></div>` : ""}
    ${formal.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5">Formalismo &amp; Premissas</div><p class="leading-relaxed">${renderRichText(formal)}</p></div>` : ""}
  `;
}

function insertLatexInVaultEditor(prefix, suffix, placeholder) {
  const fieldId = APP.vaultEditActiveField || "vault-edit-intuition";
  const el = document.getElementById(fieldId) || document.getElementById("vault-edit-intuition");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateVaultEditRichPreview();
}

function toggleVaultEditProofSection() {
  const checked = !!document.getElementById("vault-edit-has-proof")?.checked;
  const box = document.getElementById("vault-edit-proof-fields");
  if (box) box.classList.toggle("hidden", !checked);
}

function renderVaultEditProofSteps() {
  const container = document.getElementById("vault-edit-proof-steps");
  if (!container) return;
  const steps = APP.vaultEditProofSteps || [];
  if (!steps.length) {
    container.innerHTML = `<div class="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-center text-xs text-slate-400">Nenhum passo adicionado ainda.</div>`;
    return;
  }
  container.innerHTML = steps.map((st, idx) => `
    <div class="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-bold text-brand-600 dark:text-brand-400">Passo ${idx + 1}</span>
        <button type="button" onclick="removeVaultEditProofStep(${idx})"
          class="text-[11px] font-semibold text-rose-600 hover:underline">Remover</button>
      </div>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-2">
        <input type="text" value="${escapeHtml(st.title || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].title = this.value"
          placeholder="Título do passo"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
        <input type="text" value="${escapeHtml(st.justification || '')}"
          oninput="APP.vaultEditProofSteps[${idx}].justification = this.value"
          placeholder="Justificativa (opcional)"
          class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-brand-500" />
      </div>
      <textarea rows="2" oninput="APP.vaultEditProofSteps[${idx}].explanation = this.value"
        placeholder="Explicação do passo (aceita $...$)"
        class="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 p-2 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500">${escapeHtml(st.explanation || '')}</textarea>
      <input type="text" value="${escapeHtml(st.latex || '')}"
        oninput="APP.vaultEditProofSteps[${idx}].latex = this.value"
        placeholder="Equação LaTeX do passo (opcional, sem $)"
        class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-brand-500" />
    </div>
  `).join("");
}

function addVaultEditProofStep() {
  if (!Array.isArray(APP.vaultEditProofSteps)) APP.vaultEditProofSteps = [];
  APP.vaultEditProofSteps.push({ title: "", justification: "", explanation: "", latex: "" });
  renderVaultEditProofSteps();
}

function removeVaultEditProofStep(idx) {
  if (!Array.isArray(APP.vaultEditProofSteps)) return;
  APP.vaultEditProofSteps.splice(idx, 1);
  renderVaultEditProofSteps();
}

function openVaultEditModal(vaultId = null, focusProof = false) {
  const isNew = !vaultId;
  const item = isNew ? null : (APP.currentPaper?.technical_vault || []).find(v => v.id === vaultId);
  if (!isNew && !item) return;

  APP.editingVaultId = isNew ? null : item.id;
  APP.vaultEditActiveField = "vault-edit-intuition";
  APP.vaultEditSelectedGlossaryIds = new Set(
    !isNew && Array.isArray(item.related_glossary_ids) ? item.related_glossary_ids : []
  );

  const titleEl = document.getElementById("vault-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Item do Cofre Técnico" : "Editar Item do Cofre Técnico";
  const delBtn = document.getElementById("vault-edit-delete-btn");
  if (delBtn) delBtn.classList.toggle("hidden", isNew);

  const defaultKind = (isNew && APP.vaultKind && APP.vaultKind !== "all") ? APP.vaultKind : "equation";
  document.getElementById("vault-edit-kind").value = isNew ? defaultKind : (item.kind || "equation");
  document.getElementById("vault-edit-label").value = isNew ? "" : (item.label || "");
  document.getElementById("vault-edit-latex").value = isNew ? "" : (item.latex || "");
  document.getElementById("vault-edit-intuition").value = isNew ? "" : (item.intuition || "");
  document.getElementById("vault-edit-formal").value = isNew ? "" : (item.formal_notes || "");

  const sectionEl = document.getElementById("vault-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? (APP.vaultSection && APP.vaultSection !== "all" ? APP.vaultSection : "") : (item.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  const hasProof = !isNew && !!item.proof;
  document.getElementById("vault-edit-has-proof").checked = hasProof;
  const p = (!isNew && item.proof && typeof item.proof === "object") ? item.proof : {};
  const legacyText = (!isNew && typeof item.proof === "string") ? item.proof : "";
  document.getElementById("vault-edit-proof-title").value = p.title || "";
  document.getElementById("vault-edit-proof-statement").value = p.statement || "";
  document.getElementById("vault-edit-proof-strategy").value = p.strategy || legacyText;
  document.getElementById("vault-edit-proof-assumptions").value = Array.isArray(p.assumptions) ? p.assumptions.join("\n") : "";
  document.getElementById("vault-edit-proof-conclusion").value = p.conclusion || "";
  document.getElementById("vault-edit-proof-notes").value = p.notes || "";
  APP.vaultEditProofSteps = Array.isArray(p.steps)
    ? p.steps.map(st => ({
      title: st.title || "",
      justification: st.justification || "",
      explanation: st.explanation || "",
      latex: st.latex || ""
    }))
    : [];

  toggleVaultEditProofSection();
  renderVaultEditProofSteps();
  renderVaultEditGlossaryList();
  updateVaultEditLatexPreview();
  updateVaultEditRichPreview();
  openModal("vault-edit-modal");

  requestAnimationFrame(() => {
    const modal = document.getElementById("vault-edit-modal");
    initTypingRiseMirrors(modal);
    if (isNew) {
      document.getElementById("vault-edit-label")?.focus();
    } else if (focusProof) {
      document.getElementById("vault-edit-has-proof")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
}

async function saveVaultEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingVaultId;
  let item = isNew ? null : (APP.currentPaper.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!isNew && !item) return;

  const kind = document.getElementById("vault-edit-kind").value;
  const label = document.getElementById("vault-edit-label").value.trim();
  const sectionRef = document.getElementById("vault-edit-section").value.trim();
  const latex = document.getElementById("vault-edit-latex").value.trim();
  const intuition = document.getElementById("vault-edit-intuition").value.trim();
  const formal = document.getElementById("vault-edit-formal").value.trim();

  if (!label) {
    showToast("O rótulo / título não pode ficar vazio.", "error");
    document.getElementById("vault-edit-label")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.technical_vault)) APP.currentPaper.technical_vault = [];
    const prefixMap = { equation: "eq_", theorem: "thm_", algorithm: "alg_", definition: "def_" };
    const prefix = prefixMap[kind] || "v_";
    const newId = prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    item = { id: newId };
    APP.currentPaper.technical_vault.push(item);
  }

  item.kind = kind;
  item.label = label;
  if (sectionRef) item.section_ref = sectionRef;
  else delete item.section_ref;
  if (latex) item.latex = latex;
  else delete item.latex;
  item.intuition = intuition;
  item.formal_notes = formal;

  const validGlossaryIds = new Set((APP.currentPaper?.glossary || []).map(g => g.id));
  item.related_glossary_ids = Array.from(APP.vaultEditSelectedGlossaryIds).filter(gid => validGlossaryIds.has(gid));

  const hasProof = !!document.getElementById("vault-edit-has-proof")?.checked;
  if (hasProof) {
    const pTitle = document.getElementById("vault-edit-proof-title").value.trim();
    const pStatement = document.getElementById("vault-edit-proof-statement").value.trim();
    const pStrategy = document.getElementById("vault-edit-proof-strategy").value.trim();
    const pAssumptions = document.getElementById("vault-edit-proof-assumptions").value
      .split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const pConclusion = document.getElementById("vault-edit-proof-conclusion").value.trim();
    const pNotes = document.getElementById("vault-edit-proof-notes").value.trim();
    const pSteps = (APP.vaultEditProofSteps || [])
      .map((st, idx) => {
        const out = { step_number: idx + 1 };
        if (st.title?.trim()) out.title = st.title.trim();
        if (st.justification?.trim()) out.justification = st.justification.trim();
        if (st.explanation?.trim()) out.explanation = st.explanation.trim();
        if (st.latex?.trim()) out.latex = st.latex.trim();
        return out;
      })
      .filter(st => st.title || st.justification || st.explanation || st.latex);

    const proofObj = {};
    if (pTitle) proofObj.title = pTitle;
    if (pStatement) proofObj.statement = pStatement;
    if (pStrategy) proofObj.strategy = pStrategy;
    if (pAssumptions.length) proofObj.assumptions = pAssumptions;
    if (pSteps.length) proofObj.steps = pSteps;
    if (pConclusion) proofObj.conclusion = pConclusion;
    if (pNotes) proofObj.notes = pNotes;

    if (Object.keys(proofObj).length) item.proof = proofObj;
    else delete item.proof;
  } else {
    delete item.proof;
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar edição do Cofre Técnico no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  showToast(isNew ? "Item adicionado ao Cofre Técnico." : "Item do Cofre Técnico atualizado.", "success");
}

function promptDeleteEditingVaultItem() {
  const item = (APP.currentPaper?.technical_vault || []).find(v => v.id === APP.editingVaultId);
  if (!item) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = `Tem certeza que deseja excluir "${item.label || item.id}" do Cofre Técnico?`;
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteVaultItem(item.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteVaultItem(item.id);
  }
}

async function executeDeleteVaultItem(vaultId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.technical_vault)) return;
  APP.currentPaper.technical_vault = APP.currentPaper.technical_vault.filter(v => v.id !== vaultId);

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir item do Cofre Técnico no IndexedDB:", err);
    }
  }

  closeModal("vault-edit-modal");
  APP.editingVaultId = null;
  renderActiveModule();
  showToast("Item removido do Cofre Técnico.", "info");
}

/* -------------------------------------------------------------------------
   MÓDULO 5: RESULTADOS & CRÍTICA
------------------------------------------------------------------------- */
function buildResultsRowsHTML() {
  const res = APP.currentPaper.results || {};
  const q = APP.resultsSearch.toLowerCase();
  const rows = (res.comparisons || []).filter(r =>
    !q || (r.method || "").toLowerCase().includes(q) || (r.notes || "").toLowerCase().includes(q) || (r.value || "").toLowerCase().includes(q)
  );
  return rows.map((r, idx) => `
    <tr class="${idx === 0 && !q ? 'bg-brand-50/40 dark:bg-brand-950/20' : ''}">
      <td class="py-3 pr-4 font-semibold text-slate-900 dark:text-white">${escapeHtml(r.method)}</td>
      <td class="py-3 px-4 text-slate-500 dark:text-slate-400">${escapeHtml(r.metric_name)}</td>
      <td class="py-3 px-4 font-mono text-xs font-semibold text-brand-700 dark:text-brand-300">${escapeHtml(r.value)}</td>
      <td class="py-3 pl-4 text-slate-600 dark:text-slate-300 text-xs sm:text-sm">${renderRichText(r.notes)}</td>
    </tr>
  `).join("");
}

function updateResultsRows() {
  const tbody = document.getElementById("results-table-body");
  if (tbody) tbody.innerHTML = buildResultsRowsHTML();
}

function buildResultsHTML() {
  const res = APP.currentPaper.results || {};
  const repro = APP.currentPaper.meta?.reproducibility || {};

  return `
    <div class="space-y-5">
      <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div class="lg:col-span-2 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400 mb-2">Contexto & Comparação</div>
          <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(res.setup)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <div class="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Reprodutibilidade</div>
          <div class="flex flex-wrap gap-2">
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_code ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_code ? "✓ Código Disponível" : "✕ Sem Código"}
            </span>
            <span class="px-2.5 py-1 rounded-lg text-xs font-semibold ${repro.has_dataset ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}">
              ${repro.has_dataset ? "✓ Dataset Disponível" : "✕ Sem Dataset"}
            </span>
          </div>
          ${repro.notes ? `<p class="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">${renderRichText(repro.notes)}</p>` : ""}
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-2">Avaliação Crítica</div>
          <p class="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">${renderRichText(res.critical_takeaway)}</p>
        </div>
        <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div class="text-xs font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 mb-2">Limitações Mapeadas</div>
          <ul class="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
            ${(APP.currentPaper.overview?.limitations || []).map(l => `<li class="flex items-start gap-2"><span class="text-rose-500 mt-1">•</span><span>${renderRichText(l)}</span></li>`).join("")}
          </ul>
        </div>
      </div>
    </div>
  `;
}

/* -------------------------------------------------------------------------
   MÓDULO 6: ESTUDO ATIVO (FLASHCARDS) & LOG DE DÚVIDAS (Q&A)
------------------------------------------------------------------------- */
function buildStudyHTML() {
  const allCards = APP.currentPaper.flashcards || [];
  const fcCount = allCards.filter(c => !isFlashcardArchived(c.id)).length;
  const qaCount = (APP.currentPaper.qa_log || []).length;

  return `
    <div class="space-y-5">
      <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button onclick="APP.activeStudySubtab='flashcards'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'flashcards' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Flashcards (${fcCount})
        </button>
        <button onclick="APP.activeStudySubtab='qa'; renderActiveModule();" class="px-4 py-2 rounded-xl text-xs font-semibold transition ${APP.activeStudySubtab === 'qa' ? 'bg-brand-600 text-white shadow-sm' : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'}">
          Log de Dúvidas Q&A (${qaCount})
        </button>
      </div>

      ${APP.activeStudySubtab === "flashcards" ? buildFlashcardsSubtab() : buildQaSubtab()}
    </div>
  `;
}

function isFlashcardArchived(id) {
  return !!(APP.currentUserState?.archived_flashcards?.[id]);
}

function getArchivedFlashcardsCount() {
  const cards = APP.currentPaper?.flashcards || [];
  return cards.reduce((acc, c) => acc + (isFlashcardArchived(c.id) ? 1 : 0), 0);
}

async function toggleFlashcardArchive(id) {
  if (!APP.currentPaper || !id) return;
  if (!APP.currentUserState) APP.currentUserState = defaultUserState(APP.currentPaper.paper_id);
  if (!APP.currentUserState.archived_flashcards) APP.currentUserState.archived_flashcards = {};

  const wasArchived = !!APP.currentUserState.archived_flashcards[id];
  if (wasArchived) {
    delete APP.currentUserState.archived_flashcards[id];
  } else {
    APP.currentUserState.archived_flashcards[id] = true;
    delete APP.fcRevealed[id];
  }

  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  await persistUserState(APP.currentUserState);
  renderActiveModule();
  showToast(wasArchived ? "Flashcard restaurado." : "Flashcard arquivado.", "info");
}

function toggleFlashcardsArchivedView() {
  APP.fcShowArchived = !APP.fcShowArchived;
  renderActiveModule();
}

function buildFlashcardsSubtab() {
  const allCards = APP.currentPaper.flashcards || [];
  const prog = APP.currentUserState?.flashcard_progress || {};
  const showArchived = !!APP.fcShowArchived;
  const archivedCount = getArchivedFlashcardsCount();
  const activeCards = allCards.filter(c => !isFlashcardArchived(c.id));
  const mastered = activeCards.filter(c => prog[c.id]?.rating === "dominei").length;
  const pct = activeCards.length ? Math.round((mastered / activeCards.length) * 100) : 0;

  const filtered = allCards.filter(c => {
    const archived = isFlashcardArchived(c.id);
    if (showArchived ? !archived : archived) return false;
    const mLvl = APP.fcLevel === "all" || c.level === APP.fcLevel;
    const r = prog[c.id]?.rating || "novo";
    const mSt = APP.fcStatus === "all" || r === APP.fcStatus;
    return mLvl && mSt;
  });

  const levelColors = {
    conceito: "bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300",
    aplicacao: "bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300",
    critica: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
  };

  return `
    <div class="space-y-4">
      <div class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="flex-1 space-y-1.5">
          <div class="flex justify-between text-xs">
            <span class="font-semibold text-slate-700 dark:text-slate-200">Domínio dos Flashcards</span>
            <span class="font-bold text-emerald-600 dark:text-emerald-400">${pct}% (${mastered}/${activeCards.length})</span>
          </div>
          <div class="h-2 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
            <div class="h-full bg-emerald-500 rounded-full transition-all duration-300" style="width:${pct}%"></div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <select onchange="APP.fcLevel=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcLevel === 'all' ? 'selected' : ''}>Nível: Todos</option>
            <option value="conceito" ${APP.fcLevel === 'conceito' ? 'selected' : ''}>Conceito</option>
            <option value="aplicacao" ${APP.fcLevel === 'aplicacao' ? 'selected' : ''}>Aplicação</option>
            <option value="critica" ${APP.fcLevel === 'critica' ? 'selected' : ''}>Crítica</option>
          </select>
          <select onchange="APP.fcStatus=this.value; renderActiveModule();" class="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs outline-none">
            <option value="all" ${APP.fcStatus === 'all' ? 'selected' : ''}>Status: Todos</option>
            <option value="novo" ${APP.fcStatus === 'novo' ? 'selected' : ''}>Não revisado</option>
            <option value="errei" ${APP.fcStatus === 'errei' ? 'selected' : ''}>Errei</option>
            <option value="quase" ${APP.fcStatus === 'quase' ? 'selected' : ''}>Quase</option>
            <option value="dominei" ${APP.fcStatus === 'dominei' ? 'selected' : ''}>Dominei</option>
          </select>
          <button type="button" onclick="openFlashcardEditModal(null)"
            class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-700 text-white shadow-sm transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Novo flashcard</span>
          </button>
          <button id="flashcards-archived-toggle" type="button" onclick="toggleFlashcardsArchivedView()"
            title="${showArchived ? 'Voltar aos flashcards ativos' : `Ver flashcards arquivados${archivedCount ? ` (${archivedCount})` : ''}`}"
            aria-label="${showArchived ? 'Voltar aos flashcards ativos' : 'Ver flashcards arquivados'}"
            class="p-2 rounded-xl border flex items-center gap-1.5 justify-center transition shrink-0 ${showArchived
      ? 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 border-slate-300 dark:border-slate-700'
      : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 border-transparent'}">
            <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
            ${archivedCount ? `<span class="text-[11px] font-semibold tabular-nums">${archivedCount}</span>` : ""}
          </button>
        </div>
      </div>

      ${showArchived ? `
        <div class="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300">
          <span>Exibindo flashcards arquivados (${archivedCount}). Você pode <strong>Restaurar</strong> ou <strong>Excluir</strong> permanentemente.</span>
          <button type="button" onclick="toggleFlashcardsArchivedView()" class="text-brand-600 dark:text-brand-400 font-semibold hover:underline shrink-0">Voltar</button>
        </div>
      ` : ""}

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        ${filtered.length ? filtered.map(c => {
        const revealed = !!APP.fcRevealed[c.id];
        const p = prog[c.id];
        const archived = isFlashcardArchived(c.id);
        return `
            <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border ${archived ? 'border-dashed border-slate-300 dark:border-slate-700 opacity-90' : 'border-slate-200 dark:border-slate-800'} shadow-sm flex flex-col justify-between gap-4">
              <div class="space-y-3">
                <div class="flex items-center justify-between gap-2">
                  <span class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${levelColors[c.level] || 'bg-slate-100'}">${escapeHtml(c.level || "geral")}</span>
                  <div class="flex items-center gap-1.5">
                    <span class="text-[11px] text-slate-400 mr-0.5">
                      ${p ? `Revisões: ${p.reviews} • Último: <strong class="capitalize">${escapeHtml(p.rating)}</strong>` : "Novo"}
                    </span>
                    <button type="button" onclick="openFlashcardEditModal('${escapeHtml(c.id)}')"
                      title="Editar flashcard" aria-label="Editar flashcard"
                      class="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 dark:hover:text-brand-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      title="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      aria-label="${archived ? 'Restaurar flashcard' : 'Arquivar flashcard'}"
                      class="p-1 rounded-lg transition ${archived ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'}">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                      </svg>
                    </button>
                  </div>
                </div>
                <p class="text-sm font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(c.question)}</p>

                ${(revealed || archived) ? `
                  <div class="p-3.5 rounded-xl bg-brand-50/70 dark:bg-slate-950 border border-brand-200/70 dark:border-slate-800 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    ${renderRichText(c.answer)}
                  </div>
                ` : ""}
              </div>

              <div class="pt-3 border-t border-slate-100 dark:border-slate-800">
                ${archived ? `
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" onclick="toggleFlashcardArchive('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">
                      Restaurar
                    </button>
                    <button type="button" onclick="promptDeleteFlashcardPermanent('${escapeHtml(c.id)}')"
                      class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">
                      Excluir
                    </button>
                  </div>
                ` : (!revealed ? `
                  <button onclick="APP.fcRevealed['${escapeHtml(c.id)}']=true; renderActiveModule();" class="w-full py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition">
                    Revelar Resposta
                  </button>
                ` : `
                  <div class="grid grid-cols-3 gap-2">
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'errei')" class="py-2 rounded-xl text-xs font-semibold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 transition">Errei</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'quase')" class="py-2 rounded-xl text-xs font-semibold bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 transition">Quase</button>
                    <button onclick="rateFlashcard('${escapeHtml(c.id)}', 'dominei')" class="py-2 rounded-xl text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition">Dominei</button>
                  </div>
                `)}
              </div>
            </div>
          `;
      }).join("") : `<div class="col-span-full p-8 text-center text-sm text-slate-500">${showArchived ? "Nenhum flashcard arquivado." : "Nenhum flashcard para este filtro."}</div>`}
      </div>
    </div>
  `;
}

async function rateFlashcard(fcId, rating) {
  const prev = APP.currentUserState.flashcard_progress[fcId] || { reviews: 0 };
  APP.currentUserState.flashcard_progress[fcId] = {
    rating,
    reviews: (prev.reviews || 0) + 1,
    last_reviewed: new Date().toISOString().slice(0, 10)
  };
  APP.fcRevealed[fcId] = false;
  await persistUserState(APP.currentUserState);
  renderActiveModule();
}

function openFlashcardEditModal(fcId = null) {
  const isNew = !fcId;
  const card = isNew ? null : (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!isNew && !card) return;

  APP.editingFlashcardId = isNew ? null : card.id;
  APP.flashcardEditActiveField = "flashcard-edit-question";

  const titleEl = document.getElementById("flashcard-edit-modal-title");
  if (titleEl) titleEl.textContent = isNew ? "Novo Flashcard" : "Editar Flashcard";
  const archBtn = document.getElementById("flashcard-edit-archive-btn");
  if (archBtn) {
    archBtn.classList.toggle("hidden", isNew);
    if (!isNew) {
      archBtn.textContent = isFlashcardArchived(card.id) ? "Desarquivar flashcard" : "Arquivar flashcard";
    }
  }

  const defaultLevel = (isNew && APP.fcLevel && APP.fcLevel !== "all") ? APP.fcLevel : "conceito";
  document.getElementById("flashcard-edit-level").value = isNew ? defaultLevel : (card.level || "conceito");
  document.getElementById("flashcard-edit-question").value = isNew ? "" : (card.question || "");
  document.getElementById("flashcard-edit-answer").value = isNew ? "" : (card.answer || "");

  const sectionEl = document.getElementById("flashcard-edit-section");
  const sections = [...(APP.currentPaper?.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
  const curSec = isNew ? "" : (card.section_ref || "");
  const hasKnownSec = !curSec || sections.some(s => s.id === curSec);
  sectionEl.innerHTML = [
    `<option value="">Nenhuma</option>`,
    ...sections.map(s => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`),
    ...(!hasKnownSec ? [`<option value="${escapeHtml(curSec)}">${escapeHtml(curSec)}</option>`] : [])
  ].join("");
  sectionEl.value = curSec;

  updateFlashcardEditPreview();
  openModal("flashcard-edit-modal");
  requestAnimationFrame(() => {
    initTypingRiseMirrors(document.getElementById("flashcard-edit-modal"));
    if (isNew) document.getElementById("flashcard-edit-question")?.focus();
  });
}

function insertLatexInFlashcardEditor(prefix, suffix, placeholder) {
  const fieldId = APP.flashcardEditActiveField || "flashcard-edit-question";
  const el = document.getElementById(fieldId) || document.getElementById("flashcard-edit-question");
  if (!el) return;
  const start = el.selectionStart ?? el.value.length;
  const end = el.selectionEnd ?? el.value.length;
  const selected = el.value.slice(start, end);
  const inner = selected || placeholder || "";
  const inserted = `${prefix}${inner}${suffix}`;
  el.value = el.value.slice(0, start) + inserted + el.value.slice(end);
  el.focus();
  if (selected) {
    const pos = start + inserted.length;
    el.setSelectionRange(pos, pos);
  } else {
    const selStart = start + prefix.length;
    el.setSelectionRange(selStart, selStart + inner.length);
  }
  syncTypingRiseMirror(el, false);
  updateFlashcardEditPreview();
}

function updateFlashcardEditPreview() {
  const previewEl = document.getElementById("flashcard-edit-preview");
  if (!previewEl) return;
  const question = document.getElementById("flashcard-edit-question")?.value || "";
  const answer = document.getElementById("flashcard-edit-answer")?.value || "";
  if (!question.trim() && !answer.trim()) {
    previewEl.innerHTML = `<span class="text-xs text-slate-400 italic">Nada para visualizar ainda.</span>`;
    return;
  }
  previewEl.innerHTML = `
    ${question.trim() ? `<div><div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">Pergunta</div><p class="font-semibold text-slate-900 dark:text-white leading-relaxed">${renderRichText(question)}</p></div>` : ""}
    ${answer.trim() ? `<div class="p-3 rounded-xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200/70 dark:border-brand-900/50 text-slate-800 dark:text-slate-200 leading-relaxed"><div class="text-[10px] font-bold uppercase tracking-wider text-brand-700 dark:text-brand-300 mb-0.5">Resposta</div>${renderRichText(answer)}</div>` : ""}
  `;
}

async function saveFlashcardEdit() {
  if (!APP.currentPaper) return;
  const isNew = !APP.editingFlashcardId;
  let card = isNew ? null : (APP.currentPaper.flashcards || []).find(c => c.id === APP.editingFlashcardId);
  if (!isNew && !card) return;

  const level = document.getElementById("flashcard-edit-level").value;
  const sectionRef = document.getElementById("flashcard-edit-section").value.trim();
  const question = document.getElementById("flashcard-edit-question").value.trim();
  const answer = document.getElementById("flashcard-edit-answer").value.trim();

  if (!question) {
    showToast("A pergunta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-question")?.focus();
    return;
  }
  if (!answer) {
    showToast("A resposta não pode ficar vazia.", "error");
    document.getElementById("flashcard-edit-answer")?.focus();
    return;
  }

  if (isNew) {
    if (!Array.isArray(APP.currentPaper.flashcards)) APP.currentPaper.flashcards = [];
    const newId = "fc_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    card = { id: newId };
    APP.currentPaper.flashcards.push(card);
  }

  card.level = level;
  if (sectionRef) card.section_ref = sectionRef;
  else delete card.section_ref;
  card.question = question;
  card.answer = answer;

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao salvar flashcard no IndexedDB:", err);
      showToast("Alteração aplicada em memória (erro ao gravar no IndexedDB).", "info");
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast(isNew ? "Flashcard adicionado." : "Flashcard atualizado.", "success");
}

async function archiveEditingFlashcard() {
  const fcId = APP.editingFlashcardId;
  if (!fcId) return;
  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  await toggleFlashcardArchive(fcId);
}

function promptDeleteFlashcardPermanent(fcId) {
  const card = (APP.currentPaper?.flashcards || []).find(c => c.id === fcId);
  if (!card) return;
  const textEl = document.getElementById("confirm-modal-text");
  const btn = document.getElementById("confirm-modal-btn");
  if (textEl && btn) {
    textEl.textContent = "Tem certeza que deseja excluir permanentemente este flashcard?";
    btn.onclick = async () => {
      closeModal("confirm-modal");
      await executeDeleteFlashcard(card.id);
    };
    openModal("confirm-modal");
  } else {
    executeDeleteFlashcard(card.id);
  }
}

async function executeDeleteFlashcard(fcId) {
  if (!APP.currentPaper || !Array.isArray(APP.currentPaper.flashcards)) return;
  APP.currentPaper.flashcards = APP.currentPaper.flashcards.filter(c => c.id !== fcId);
  delete APP.fcRevealed[fcId];

  let stateChanged = false;
  if (APP.currentUserState?.flashcard_progress && APP.currentUserState.flashcard_progress[fcId]) {
    delete APP.currentUserState.flashcard_progress[fcId];
    stateChanged = true;
  }
  if (APP.currentUserState?.archived_flashcards && APP.currentUserState.archived_flashcards[fcId]) {
    delete APP.currentUserState.archived_flashcards[fcId];
    stateChanged = true;
  }
  if (stateChanged) {
    await persistUserState(APP.currentUserState);
  }
  if (APP.fcShowArchived && getArchivedFlashcardsCount() === 0) {
    APP.fcShowArchived = false;
  }

  if (DB.available) {
    try {
      await DB.savePaper(APP.currentPaper);
    } catch (err) {
      console.warn("Erro ao excluir flashcard no IndexedDB:", err);
    }
  }

  closeModal("flashcard-edit-modal");
  APP.editingFlashcardId = null;
  renderActiveModule();
  showToast("Flashcard excluído permanentemente.", "info");
}

function buildQaItemsHTML() {
  const list = APP.currentPaper.qa_log || [];
  const sections = APP.currentPaper.sections || [];
  const vault = APP.currentPaper.technical_vault || [];
  const q = APP.qaSearch.toLowerCase();

  const filtered = list.filter(item => {
    const mSec = APP.qaSection === "all" || item.section_ref === APP.qaSection;
    const mQ = !q || (item.question || "").toLowerCase().includes(q) || (item.answer || "").toLowerCase().includes(q);
    return mSec && mQ;
  });

  return filtered.length ? filtered.map(qa => {
    const sec = sections.find(s => s.id === qa.section_ref);
    const vItem = vault.find(v => v.id === qa.vault_ref);
    return `
      <div class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
        <div class="flex flex-wrap items-center gap-2">
          ${sec ? `<button onclick="jumpToSection('${escapeHtml(sec.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-brand-600 transition">${escapeHtml(sec.title)}</button>` : ""}
          ${vItem ? `<button onclick="jumpToVaultItem('${escapeHtml(vItem.id)}')" class="px-2.5 py-0.5 rounded-lg text-[11px] font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:underline">${escapeHtml(vItem.label)}</button>` : ""}
        </div>
        <h4 class="text-sm font-bold text-slate-900 dark:text-white">${renderRichText(qa.question)}</h4>
        <p class="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">${renderRichText(qa.answer)}</p>
      </div>
    `;
  }).join("") : `<div class="p-8 text-center text-sm text-slate-500">Nenhuma dúvida registrada para este filtro.</div>`;
}

function updateQaList() {
  const container = document.getElementById("qa-results");
  if (container) container.innerHTML = buildQaItemsHTML();
}

function buildQaSubtab() {
  const sections = APP.currentPaper.sections || [];

  return `
    <div class="space-y-4">
      <div class="flex flex-col sm:flex-row gap-3">
        <input type="text" value="${escapeHtml(APP.qaSearch)}" oninput="APP.qaSearch=this.value; updateQaList();" placeholder="Buscar nas dúvidas resolvidas..." class="flex-1 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm outline-none focus:ring-2 focus:ring-brand-500" />
        <select onchange="APP.qaSection=this.value; renderActiveModule();" class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs outline-none">
          <option value="all" ${APP.qaSection === 'all' ? 'selected' : ''}>Todas as Seções</option>
          ${sections.map(s => `<option value="${escapeHtml(s.id)}" ${APP.qaSection === s.id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join("")}
        </select>
      </div>

      <div id="qa-results" class="space-y-3">
        ${buildQaItemsHTML()}
      </div>
    </div>
  `;
}

