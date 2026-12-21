# PaperDash — Mudanças de interface e comportamento do Quadro (Kanban)

> **Para a IA que vai implementar:** este documento descreve um conjunto de
> mudanças já prototipadas e aprovadas pelo dono do projeto (Gabriel) para o
> módulo **Quadro (Kanban)** do PaperDash. Aplique as mudanças no código
> original, principalmente em `js/kanban-board.js`, no modal do cartão em
> `index.html` e nos estilos do Quadro em `styles.css`, reaproveitando as
> funções, o estado e os dados que já existem. Não mude o formato dos dados
> salvos além do que as seções 8, 9 e 16 dizem explicitamente, e não perca
> nenhum quadro existente na migração. A página aprovada está reproduzida
> por completo no apêndice (seção 20): implemente **exatamente aquela cara e
> aquele comportamento**. Ao final, confira o checklist da seção 18.

## 0. Contexto rápido

- O Quadro hoje é o objeto global `KanbanBoard` em `js/kanban-board.js`
  (1.702 linhas), carregado por `<script defer>` fixo em `index.html`
  (linha 1840) — não é lazy como os studios. O modal do cartão
  (`#kanban-card-modal`) é HTML estático em `index.html` (linhas
  1277–1455); a barra superior, as colunas e os cartões são gerados por
  template strings em `renderWorkspace()`, `buildColumnsHTML()` e
  `buildCardHTML(card)`.
- **Persistência atual** (verificada no código): um registro por contexto
  na store `kanbans` do IndexedDB `PaperDashDB` v8 (`DB.getKanban()` /
  `DB.saveKanban()` em `js/app.js`, linhas 87–89), com chave `kanban_id`
  (`"global"` ou `paper:<paper_id>`, ver `getKanbanId()`). O registro tem
  `kanban_id`, `updated_at`, `labels[]`, `lists[]` e `cards[]`
  (`createDefaultKanban()` / `normalizeRecord()`, linhas 72–102).
  `scheduleSave()` grava com debounce de 250 ms e mantém cópia em memória
  em `APP.kanbanMemory`. **Não há `localStorage` do Quadro hoje**: estado
  de interface (`searchQuery`, `filterLabelId`, `filterPriority`,
  `compactMode`, `kanbanFullscreen`) vive só em memória no objeto
  `KanbanBoard` (linhas 5–28) e zera ao recarregar.
- Cartão atual: `{ id, listId, order, title, description, coverColor,
  labelIds, dueDate, priority, paperRef, checklist, createdAt, updatedAt }`
  (ver `generateCardsFromSections()`, linhas 588–602, e
  `submitNewCard()`). `coverColor` é o **id** de uma cor de `COLOR_DEFS`
  (linhas 46–54: `indigo`, `sky`, `emerald`, `amber`, `rose`, `purple`,
  `slate`) ou `""` (sem capa); a faixa do cartão usa a classe
  `.kb-bg-<id>` (`buildCardHTML()`, linha 479) e as etiquetas usam
  `.kb-pill-<id>`. `priority` é `"none" | "low" | "medium" | "high"`
  (`PRIORITY_DEFS`, linhas 56–61); `dueDate` é `"AAAA-MM-DD"` ou `""`;
  `paperRef` é `{ kind: "section" | "vault" | "glossary", id }` ou `null`.
- Drag & drop atual por Pointer Events em `bindGlobalEvents()`,
  `prepareDrag()`, `activateDrag()`, `onPointerMove()`,
  `updateCardDropTarget()`, `updateListDropTarget()` e `onPointerUp()`
  (linhas 1448–1701): no mouse arrasta após 6px; no toque, segurar
  ~210 ms ativa o arrasto; fantasma `.kanban-drag-ghost`, placeholder
  `.kanban-drop-placeholder`, `_suppressClickUntil` para o clique não
  abrir o modal depois de arrastar. **Limitação atual a preservar**:
  arrastar cartão só funciona sem filtro/busca ativos
  (`if (cardEl && !this.hasActiveFilter())`, linha ~1482).
- A barra superior atual (`renderWorkspace()`, linhas 246–304) tem: campo
  de busca `#kanban-search-input` sempre aberto, dois `<select>` de filtro
  (etiqueta e prioridade, linhas 255–268, estilizados pelo
  `initCustomSelects()` de `js/app.js`), botão **Limpar filtros**
  condicional, contagem "N cartões" (linha 278), botão **Compacto**
  (linhas 280–286), botão **Gerar das Seções** quando há artigo aberto
  (linhas 288–294) e botão **+ Nova lista** com texto (linhas 296–302).
  O botão de tela cheia `#kanban-fullscreen-btn` fica fixo no canto
  inferior direito (`fixed bottom-4 right-4 z-30`, linhas 309–318),
  usando a classe `.board-fullscreen-btn` de `styles.css` (linha 2393).
- Referência de design da engrenagem: a **Lousa** (`js/board-editor.js`):
  popover `#board-settings-popover` (linhas 872–877, `absolute right-4`,
  `bottom: 7.25rem`, `w-72 sm:w-80`, vidro fosco), pilha de botões
  flutuantes no canto inferior direito (linhas 892–925: coluna
  centralizada `flex flex-col items-center gap-2`, botão de tela cheia
  `.board-fullscreen-btn` de 36px **acima** e engrenagem
  `#board-settings-fab` de 48px índigo **abaixo**, com o SVG de
  engrenagem das linhas 916–921) e o padrão de interruptor liga/desliga
  de `renderSettingsPopover()` (linhas 1904–1911: `switchClass` /
  `knobClass`, `role="switch"`, `aria-checked`). **Copie esse design;
  não modifique a Lousa.**
- Estilos do Quadro em `styles.css`: seção "QUADRO KANBAN" a partir da
  linha 1677 (`.kanban-workspace`, `.kanban-search-wrap`,
  `.kanban-board-scroll`, `.kanban-column`, `.kanban-card`,
  `.kanban-card-cover`, `.kanban-add-list-btn`, `.kanban-drag-ghost`,
  `.kanban-drop-placeholder`, `.kanban-cover-btn` na linha 2015,
  `.kb-bg-*` nas linhas 2046–2079, `.kb-pill-*` nas linhas 2081–2149) e
  a seção de tela cheia nas linhas 2367–2432
  (`#kanban-workspace.is-kanban-fullscreen`, `.board-fullscreen-btn`).
  Tema claro/escuro via `html.dark`, slate + índigo "brand".

As mudanças são 15, mais um bug a corrigir (seção 10):

1. Engrenagem de configurações igual à da Lousa, com painel flutuante
   "Configurações do Quadro"; tela cheia acima dela.
2. Modo compacto só nas configurações (botão Compacto fora da barra).
3. Gerar das Seções dentro das configurações (fora da barra).
4. Contagem "N cartões" removida da barra superior.
5. Busca colapsada em botão de lupa, abrindo/fechando animada.
6. Filtros de etiqueta e prioridade como ícones (só símbolo).
7. Botão de nova lista só com "+" (barra e fim do quadro).
8. Agrupamento de cartões (pai/filhos) arrastando um sobre o outro.
9. Capa do cartão: imagem de fundo, cor personalizada e paleta editável
   (apagar cor com toque longo).
10. **Bug**: cores de capa todas azul-marinho no tema escuro (corrigir).
11. Opção "Vínculo com o artigo" nas configurações (esconder campo/selo).
12. Dropdowns de Lista e Posição removidos do modal do cartão.
13. Prioridade e Prazo no modal como ícones, no padrão dos filtros.
14. Criar etiqueta colapsado por padrão, com botãozinho ao lado.
15. Cor da nova etiqueta pelo seletor de cor personalizada da capa, sem
    HEX ao lado do botão; botão só com a palavra "Criar".

---

## 1. Engrenagem de configurações igual à da Lousa

**O que muda**

- O Quadro ganha um botão de **engrenagem de configurações** no canto
  inferior direito, **exatamente no design da Lousa**: círculo de 48px
  (`w-12 h-12 rounded-full bg-brand-600 hover:bg-brand-700 text-white
  shadow-xl border-2 border-white/80 dark:border-slate-800`), ícone de
  engrenagem de 20px (`w-5 h-5`) com o mesmo SVG de
  `#board-settings-fab` (`js/board-editor.js`, linhas 916–921),
  `title`/`aria-label` "Configurações do Quadro",
  `aria-haspopup="true"` e `aria-expanded` sincronizado.
- O botão de **tela cheia** (`#kanban-fullscreen-btn`, classe
  `.board-fullscreen-btn`, 36px) sai da posição fixa isolada e passa a
  ficar **acima da engrenagem, na mesma posição relativa que tem na
  Lousa**: os dois numa coluna centralizada (`flex flex-col items-center
  gap-2`) ancorada em `absolute bottom-4 right-4 z-30` dentro de
  `#kanban-workspace` (que já é `relative`). Remover as classes
  `fixed bottom-4 right-4 z-30` do botão de tela cheia. O comportamento
  de `toggleKanbanFullscreen()` não muda.
- Clicar na engrenagem abre/fecha um **painel flutuante** no padrão do
  `#board-settings-popover` da Lousa: `absolute right-4 z-40 w-72
  sm:w-80`, `bottom: 7.25rem` (acima da pilha de botões), vidro fosco
  (`bg-white/95 dark:bg-slate-900/95 backdrop-blur-md`), borda e sombra
  iguais, cabeçalho com o título **"Configurações do Quadro"** e botão
  ✕, linhas de opção no padrão visual de `renderSettingsPopover()` da
  Lousa (cartãozinho `rounded-xl bg-slate-50/90 dark:bg-slate-800/60`
  com título, descrição curta e interruptor `role="switch"` à direita).
- O painel fecha ao clicar fora, ao apertar **Esc** e no ✕. Os
  interruptores **não** fecham o painel ao serem alternados. Clicar
  dentro do painel ou na pilha de botões não pode disparar o
  `onclick="KanbanBoard.closeListMenus()"` do `#kanban-workspace` nem o
  drag/pan do quadro: usar `onpointerdown="event.stopPropagation()"` no
  painel e na pilha, como a Lousa faz (linhas 873 e 893).
- **Não** existe opção de tela cheia dentro do painel (a tela cheia é só
  o botão flutuante acima da engrenagem).

**Implementação sugerida**

- Em `renderWorkspace()`: substituir o botão solto
  `#kanban-fullscreen-btn` por uma pilha
  `<div class="kanban-fab-stack absolute bottom-4 right-4 z-30 flex
  flex-col items-center gap-2" onpointerdown="event.stopPropagation()">`
  contendo, nesta ordem, o botão de tela cheia e o novo
  `#kanban-settings-fab`; e adicionar o
  `<div id="kanban-settings-popover" class="hidden absolute right-4 z-40
  ..." style="bottom: 7.25rem; ...">` vazio, preenchido por JS.
- Novos métodos em `KanbanBoard`, espelhando a Lousa:
  `toggleSettingsPopover()`, `openSettingsPopover()`,
  `closeSettingsPopover()` e `renderSettingsPopover()` (que monta o
  conteúdo do painel com o estado atual). Estado novo:
  `settingsOpen: false`.
- Fechar ao clicar fora: estender o tratamento existente — por exemplo,
  no `onclick` do `#kanban-workspace` chamar também
  `KanbanBoard.closeSettingsPopover()` (o clique dentro do painel/pilha
  já é barrado pelo `stopPropagation`), e tratar Esc em
  `bindGlobalEvents()` (listener de `keydown` uma única vez, só agindo
  quando `APP.activeTab === "kanban"` e o painel estiver aberto).
- Como `renderWorkspace()` reconstrói o HTML inteiro, preservar
  `settingsOpen` entre renderizações (reabrir o painel já preenchido se
  estava aberto) ou fechar o painel explicitamente nas ações que
  re-renderizam tudo — o importante é não deixar painel fantasma nem
  `aria-expanded` dessincronizado. No protótipo, alternar os
  interruptores não fecha o painel.

## 2. Modo compacto só nas configurações

- Remover o botão **Compacto** da barra superior (linhas 280–286 de
  `renderWorkspace()`).
- O modo compacto vira uma linha do painel de configurações: título
  **"Modo compacto"**, descrição curta (ex.: "Esconde etiquetas e
  detalhes dos cartões") e interruptor ligado/desligado refletindo
  `this.compactMode`.
- Alternar chama o `toggleCompactMode()` existente (linhas 565–568),
  adaptado para **não fechar o painel** nem reconstruir a barra de um
  jeito que feche o painel: re-renderizar as colunas
  (`renderBoardColumns()`) e o conteúdo do painel
  (`renderSettingsPopover()`), em vez de `renderWorkspace()` inteiro —
  ou preservar `settingsOpen` no `renderWorkspace()`, conforme a
  seção 1. O efeito visual nos cartões (`buildCardHTML()` esconde
  etiquetas e metadados quando `compactMode`) não muda.
- Persistência: hoje `compactMode` é só memória. Passa a ser preferência
  salva (ver seção 16): ao abrir o Quadro, o interruptor já vem no
  estado salvo, sem piscar.

## 3. Gerar das Seções dentro das configurações

- Remover o botão **Gerar das Seções** da barra superior (linhas
  288–294 de `renderWorkspace()`).
- Ele vira uma linha do painel de configurações, abaixo do Modo
  compacto: título **"Gerar das Seções"**, descrição curta (ex.: "Cria
  cartões a partir das seções do artigo aberto") e botão **"Gerar"**
  verde à direita, no mesmo espírito visual do botão atual
  (emerald). Clicar **fecha o painel** e chama o
  `generateCardsFromSections()` existente (linhas 570–613), sem mudar a
  lógica (não duplica cartões já vinculados, toast de resultado etc.).
- Sem artigo aberto (ou sem seções), a linha fica desabilitada ou
  ausente — no protótipo ela aparece com o botão desabilitado e a
  descrição indicando que é preciso abrir um artigo. Não gerar erro de
  console no quadro global (`kanban_id === "global"`).

## 4. Contagem "N cartões" removida da barra superior

- Remover o `<span>` com `${totalCards} cartão/cartões` da barra
  (linha 278 de `renderWorkspace()`) e a variável `totalCards` se ficar
  sem uso. A contagem por lista no cabeçalho das colunas
  (`buildColumnsHTML()`) **permanece** — só some a contagem total da
  barra superior.

## 5. Busca colapsada em botão de lupa

**O que muda**

- O campo de busca sempre aberto (`.kanban-search-wrap` +
  `#kanban-search-input`, linhas 248–253) vira um **botão de lupa**
  (só o símbolo, quadrado de ~36px no mesmo padrão visual dos outros
  botões de ícone da barra), com `title`/`aria-label` "Buscar cartões"
  e `aria-expanded`.
- Ao apertar a lupa, o campo de busca **aparece de forma animada**
  (expande a largura a partir da lupa, ex.: transição de `width`/
  `max-width` + opacidade de ~200–250 ms), **empurrando os ícones
  seguintes para a direita** (filtros, limpar filtros, botão + de nova
  lista) — é layout de verdade empurrando, não overlay por cima.
- O campo já abre **focado**, pronto para digitar, com o mesmo
  placeholder "Buscar cartões ou etiquetas..." e o mesmo comportamento
  de `setSearch()` (linhas 543–546: filtra ao digitar via
  `renderBoardColumns()`, sem reconstruir a barra — importante para não
  perder o foco nem a animação a cada tecla).
- Apertar a lupa de novo **colapsa** o campo com a mesma animação,
  **mantendo o texto buscado** e o filtro aplicado. Com busca ativa e
  campo colapsado, um **pontinho** (indicador, ex.: índigo) aparece no
  canto do botão da lupa avisando que há busca ativa.
- **Limpar filtros** (`clearFilters()`, linhas 558–563) também limpa o
  texto da busca e some o pontinho; o campo pode continuar aberto ou
  colapsar — no protótipo ele colapsa junto com os outros filtros
  voltando a só símbolo (seção 6).

**Implementação sugerida**

- Estado novo: `searchOpen: false` (só memória; o texto continua em
  `searchQuery`). A barra passa a ter, nesta ordem: botão da lupa,
  contêiner do campo com largura animada (0 quando colapsado, ~200px
  quando aberto; no celular pode ocupar a largura disponível
  empurrando/quebrando a linha como a barra já faz com `flex-wrap`),
  filtros de etiqueta/prioridade (seção 6), Limpar filtros condicional
  e o botão + de nova lista (seção 7) à direita.
- Não reconstruir o `#kanban-search-input` a cada tecla: `setSearch()`
  já só re-renderiza as colunas — manter assim. Ao abrir, focar via
  `requestAnimationFrame` depois de aplicar a classe de aberto.
- Ajustar `.kanban-search-wrap` em `styles.css` (linha 1684): hoje
  `flex: 1 1 200px; min-width: 160px`; passa a ser o contêiner animado
  (largura 0 + `overflow: hidden` quando colapsado).

## 6. Filtros de etiqueta e prioridade como ícones

**O que muda**

- Os dois `<select>` de filtro da barra (etiqueta, linhas 255–259;
  prioridade, linhas 261–268) viram **botões só com símbolo**, no mesmo
  quadrado da lupa: **etiqueta** (ícone de tag) e **bandeirinha**
  (prioridade), com `title`/`aria-label` "Filtrar por etiqueta" /
  "Filtrar por prioridade", `aria-haspopup="menu"` e `aria-expanded`.
- Ao tocar, abre um **menu** (popover ancorado no botão, tema
  slate/índigo igual aos outros menus do Quadro, ex.:
  `.kanban-list-menu`):
  - Etiqueta: opção **"Todas"** + cada etiqueta do quadro com a **cor
    dela** (bolinha/selo tingido) e marca (✓) na opção atual.
  - Prioridade: **"Todas"**, **Alta**, **Média**, **Baixa**, cada uma
    com bandeirinha na cor da prioridade (vermelha/âmbar/azul, mesmas
    cores de `.kanban-prio-high/medium/low` em `styles.css`, linhas
    1866–1894) e marca na atual.
  - O menu fecha ao escolher, ao clicar fora e com Esc; só um menu
    aberto por vez (abrir um fecha o outro e fecha o painel de
    configurações, se aberto).
- Ao selecionar um valor, o botão **cresce com animação e mostra o
  texto ao lado do símbolo** (nome da etiqueta ou Alta/Média/Baixa),
  **tingido com a cor** da etiqueta/prioridade. Voltar para "Todas" ou
  **Limpar filtros** recolhe o texto e deixa só o símbolo de novo.
- O comportamento de filtro não muda: continua chamando
  `setLabelFilter()` / `setPriorityFilter()` / `clearFilters()`
  (linhas 548–563) e `matchesFilters()` continua decidindo o que
  aparece (com o ajuste de grupos da seção 8).

**Implementação sugerida**

- Remover os `<select>` do template de `renderWorkspace()`; com isso
  eles saem do `initCustomSelects(main)` (que continua valendo para os
  selects que restarem no modal, ex.: `#kanban-card-ref-select`).
- Estado novo: `openFilterMenu: null | "label" | "priority"`. Menus
  renderizados junto da barra (ou como popover absoluto dentro de um
  contêiner `relative` de cada botão), fechando no clique fora pelo
  mesmo mecanismo da seção 1 (clique no `#kanban-workspace` fecha;
  clique no botão/menu com `stopPropagation`).
- A cor da etiqueta no botão/menu: etiquetas legadas têm `color` como
  id de `COLOR_DEFS` (usar `.kb-pill-<id>` ou a cor de `.kb-bg-<id>`);
  etiquetas novas podem ter cor hexadecimal (seção 15) — tingir via
  estilo inline a partir do hex (ver helper na seção 16).

## 7. Botão de nova lista só com "+"

- Barra superior: o botão **+ Nova lista** (linhas 296–302) perde o
  texto e vira um **quadrado índigo só com o símbolo +** (~36px, mesmo
  padrão da lupa/filtros), mantendo `title`/`aria-label` "Nova lista" e
  o `onclick="KanbanBoard.openNewListComposer()"`.
- Fim do quadro: o botão tracejado **"+ Adicionar outra lista"**
  (`.kanban-add-list-btn`, linhas 454–460 de `buildColumnsHTML()`)
  também fica **só com o +**, em formato quadrado (~48px), mantendo o
  tracejado e o `title`/`aria-label` "Adicionar outra lista". Ajustar
  `.kanban-add-list-btn` em `styles.css` (linha 1952): hoje
  `flex: 0 0 260px; width: 260px`; passa a largura fixa quadrada com o
  símbolo centrado.
- O compositor de nova lista (`addingListOpen`, `#kanban-new-list-input`,
  `submitNewList()` etc.) não muda.

## 8. Agrupamento de cartões (pai e filhos)

Esta é a mudança maior. Um cartão pode ser **pai** de outros cartões
(**filhos**), formando um grupo dentro de uma lista — um nível só, sem
netos.

**Comportamento esperado**

- **Agrupar arrastando**: arrastar um cartão (mouse, ou segurar no
  toque, como já funciona o drag atual) e passá-lo **sobre o centro de
  outro cartão** mostra uma **seleção específica** naquele cartão-alvo
  (destaque com borda índigo + selo **"Soltar para agrupar"**), no lugar
  do placeholder de reordenação. Ao soltar ali:
  - o cartão **arrastado vira o pai**, em destaque, ocupando a posição
    que era do alvo na lista;
  - o cartão **alvo vira filho** dele;
  - o grupo nasce **recolhido** (só o pai visível, com a barrinha da
    setinha — abaixo) e com uma animação de pouso/agrupamento.
- **Soltar nas bordas** (topo/base) de um cartão continua sendo
  **reordenar**, como hoje (placeholder entre cartões). A distinção é
  pela posição vertical do ponteiro sobre o alvo: faixa central
  (ex.: 25%–75% da altura) agrupa; bordas reordenam.
- **Setinha do pai**: o pai ganha uma barrinha inferior com **setinha**
  (chevron) e a contagem de filhos (ex.: "▸ 2 cartões agrupados" /
  "▾ ..."). Apertar a setinha **expande** os filhos **abaixo do pai**,
  ainda agrupados (recuo leve + linha de ligação à esquerda, pai em
  destaque com borda índigo), com **animação de desagrupamento**;
  apertar de novo **recolhe** com a animação inversa. O estado
  expandido/recolhido é salvo por grupo (ver modelo de dados).
- **Cartão normal**: clicar no pai abre o **modal normal do cartão**
  dele; clicar num filho expandido abre o modal do filho. Só a setinha
  alterna o grupo (ela é um `<button>`, e `onCardClick()` já ignora
  cliques em botões — linhas 825–829). Arrastar o pai **move o grupo
  inteiro** (para outra posição ou outra lista, filhos junto).
- **Desagrupar**: arrastar um **filho para fora** do grupo (soltar numa
  borda/área de lista, não no centro de outro cartão) tira ele do grupo
  e o deixa como cartão normal na posição solta. Se o grupo ficar sem
  filhos, o pai volta a ser cartão normal (some a setinha).
- **Soltar sobre um pai**: arrastar um cartão para o centro de um pai
  existente adiciona o arrastado como **filho daquele pai** — atenção à
  regra geral: quem é arrastado para o centro de um cartão **comum**
  vira pai dele; quem é arrastado para o centro de um **pai** entra no
  grupo dele. Soltar um **pai** sobre o centro de outro cartão
  **achata**: o pai arrastado vira o novo pai e os filhos dos dois
  lados viram filhos dele (sem criar nível extra). Soltar sobre um
  **filho** (grupo expandido) agrupa com aquele filho seguindo a regra
  geral, achatando o que for necessário para manter um nível só.
  Filhos de grupo **recolhido** não são alvo de soltar (não estão
  visíveis). Não mostrar a seleção de agrupar quando o alvo já faz
  parte do mesmo grupo do arrastado (pai/filhos entre si) — nesse caso
  só vale reordenar/desagrupar pelas bordas.
- **Excluir o pai promove os filhos**: excluir um pai (modal →
  Excluir, `promptDeleteEditingCard()`) **não** exclui os filhos; eles
  viram cartões normais na posição que o grupo ocupava, na ordem em que
  estavam. Excluir um filho só remove ele.
- **Busca/filtros encontram filhos recolhidos**: se um filho casa com a
  busca/filtro, o grupo aparece (pai visível) com esse filho revelado,
  mesmo com o grupo recolhido; se o pai casa, o grupo aparece como
  está. Filhos que não casam continuam escondidos durante o filtro.
  (Arrastar continua desabilitado com filtro ativo, como hoje.)
- **Duplicar** um pai duplica só o cartão (cópia sem filhos, como
  cartão normal logo depois); duplicar um filho gera cópia normal
  fora do grupo. **Limpar lista / excluir lista** remove pais e filhos
  daquela lista juntos (comportamento atual por `listId`).
  **Gerar das Seções** cria cartões normais, sem grupo.

**Modelo de dados (ver também a seção 16)**

- Novos campos opcionais no cartão: `parentId` (`null`/ausente =
  cartão normal ou pai; preenchido = filho daquele pai) e
  `groupCollapsed` (bool, só relevante no pai; padrão `false`, mas
  grupo recém-criado nasce `true`).
- `listId` do filho é **sempre igual ao do pai** (sincronizar ao mover
  o grupo de lista). `order` passa a ser **escopado**: entre cartões de
  topo da lista, ordena os de topo; entre filhos do mesmo pai, ordena
  os filhos. Um nível só: filho nunca tem filhos.
- Migração compatível: cartões antigos não têm `parentId` → tratados
  como cartões normais; nada muda para quadros existentes. Em
  `normalizeRecord()` (linhas 92–102), validar e sanear: `parentId`
  apontando para cartão inexistente, para si mesmo, para um filho
  (neto) ou para cartão de outra lista → limpar (`null`) ou achatar
  para o pai válido, e sincronizar `listId` do filho com o do pai.
  Nunca descartar cartão por causa disso.

**Implementação sugerida**

- `getListCards(listId, includeFiltered)` (linhas 141–148) passa a
  devolver só os cartões de **topo** da lista (`!c.parentId`), na ordem;
  novo helper `getGroupChildren(parentId)` devolve os filhos ordenados
  por `order`. Com filtro, um cartão de topo entra se ele casa **ou**
  algum filho casa (`matchesFilters()` continua por cartão).
- `buildColumnsHTML()` / `buildCardHTML(card)`: pai renderiza dentro de
  um contêiner de grupo (`.kanban-group`) com o cartão do pai em
  destaque, a barrinha da setinha (`.kanban-group-toggle`, botão com
  chevron + contagem) e o contêiner de filhos
  (`.kanban-group-children`) animado (ex.: `grid-template-rows: 0fr →
  1fr` com filho interno `overflow: hidden`, ou altura animada),
  filhos com recuo e linha de ligação. Filho renderiza com o mesmo
  `buildCardHTML()`. Novo método `toggleGroupCollapsed(parentId)`:
  alterna `groupCollapsed`, salva (`scheduleSave()`) e re-renderiza as
  colunas preservando a rolagem (o `renderBoardColumns()` já preserva
  `scrollLeft`; preservar também a rolagem vertical das listas se a
  animação exigir).
- Drag: estender `updateCardDropTarget()` (linhas 1607–1645) para
  detectar o cartão sob o ponteiro e a faixa central: nesse caso,
  esconder o placeholder, aplicar a classe de seleção no alvo
  (`.kanban-group-drop-target` + selo "Soltar para agrupar",
  `.kanban-group-drop-chip`) e guardar `st.groupTargetId`; nas bordas,
  comportamento atual (placeholder + `targetListId`/`targetIndex`),
  limpando a seleção. Em `onPointerUp()` (linhas 1673–1701): se há
  `groupTargetId`, chamar o novo `groupCards(draggedId, targetId)`;
  senão, `moveCardToPosition()` como hoje (que passa a tratar
  desagrupar filho e mover grupo — abaixo).
- Novo `groupCards(draggedId, targetId)` aplicando as regras acima:
  define pai/filhos, achata filhos dos dois lados quando necessário,
  pai ocupa `listId`/`order` do alvo (ou mantém a posição do pai-alvo
  ao entrar no grupo dele), filhos com `order` sequencial,
  `groupCollapsed = true` no grupo resultante, reindexa a(s) lista(s),
  `scheduleSave()` + `renderBoardColumns()`.
- `moveCardToPosition()` (linhas 1428–1446) e `reindexList()` (linhas
  1421–1427) passam a operar sobre cartões de topo; ao mover um pai de
  lista, sincronizar `listId` dos filhos; ao mover um filho para uma
  posição de topo (desagrupar), limpar `parentId` e reindexar os
  filhos restantes do antigo pai. Novo `reindexChildren(parentId)`.
- `promptDeleteEditingCard()` (linhas 1400–1419): antes de remover,
  promover os filhos (se houver) para a posição do pai.
  `duplicateEditingCard()` (linhas 1379–1398): cópia sempre com
  `parentId: null` e `groupCollapsed: false`.

## 9. Capa do cartão: imagem, cor personalizada e paleta editável

Hoje a capa é só uma faixa colorida de 6px (`.kanban-card-cover`,
`styles.css` linha 1827) escolhida entre as 7 cores de `COLOR_DEFS`
no modal (`#kanban-card-cover-picker`, gerado por
`renderModalCoverPicker()`, linhas 936–947). A linha de botões do
modal passa a ser, nesta ordem: **sem capa (×)**, **cores
predefinidas** (paleta editável), botão **"+" de cor personalizada** e
botão de **imagem** — todos do mesmo tamanho/formato dos atuais
(`.kanban-cover-btn`, 1.75rem).

**Imagem de capa**

- Botão com símbolo de imagem, ao lado das cores. Ao escolher uma
  imagem do aparelho, ela vira a **capa preenchendo o fundo inteiro do
  cartão**, com o conteúdo (etiquetas, título, metadados) **por cima**,
  sobre um **véu em gradiente escuro** para o texto continuar legível
  (texto claro sobre a imagem). Não é uma faixa no topo: é o fundo do
  cartão todo (`background-size: cover`, centralizada).
- No modal, o botão de imagem mostra a miniatura da imagem escolhida e
  estado selecionado; aparece uma opção **"Remover imagem"**. Colar
  (Ctrl+V) ou arrastar uma imagem para a área da capa no modal também
  pode definir a capa, como caminho alternativo (foi o que o protótipo
  ganhou — ver o ponto em pausa abaixo).
- **Exclusividade**: capa é **ou** cor (predefinida ou personalizada)
  **ou** imagem **ou** nenhuma. Escolher um tipo limpa o outro.
- Dados: novo campo `coverImage` no cartão (DataURL, ver seção 16);
  ao definir imagem, `coverColor = ""`; ao definir cor,
  `coverImage = ""`. `buildCardHTML()` renderiza o fundo com imagem +
  véu quando há `coverImage`; senão, a faixa colorida como hoje.

> **⚠️ Ponto em pausa — seletor de imagens em webview (não está
> resolvido):** no aparelho do Gabriel (webview móvel), o botão de
> imagem da capa do protótipo **parou de abrir o seletor de imagens**
> depois de edições posteriores, apesar de três correções tentadas:
> (1) `<label for>` ligado a input oculto; (2) input `type=file` com
> `opacity: 0` cobrindo o botão; (3) o próprio input visível como o
> botão (ícone como fundo), com colar/arrastar como alternativa. No
> navegador de teste (desktop/headless) o clique funciona e o seletor
> abre. Gabriel **pausou** esse problema. Ao implementar: use a
> **ativação mais nativa possível** (o toque deve cair direto num
> `<input type="file" accept="image/*">` de verdade, sem clique
> programático em input escondido, sem `preventDefault`/`stopPropagation`
> de handlers globais interceptando o toque nessa área, sem recriar o
> input no toque), mantenha colar/arrastar como alternativa e **teste
> em webview móvel de verdade** antes de considerar pronto. Não afirme
> que está resolvido sem esse teste no aparelho.

**Cor personalizada (botão "+")**

- À esquerda do botão de imagem, um botão **"+"** do mesmo tamanho, com
  **anel arco-íris** (gradiente cônico) ao redor. Clicar abre um
  **seletor de cor** (popover) com: quadrado de **saturação/brilho**
  arrastável, **faixa de matiz** arrastável, prévia da cor, campo
  **HEX** e campos **R/G/B** numéricos — tudo **sincronizado em tempo
  real** — e botões **Cancelar / Aplicar**. Sem biblioteca externa:
  HTML/CSS/JS próprios, como no protótipo.
- Aplicar define a capa do cartão naquela cor (faixa colorida como as
  predefinidas) e o botão "+" passa a mostrar a cor escolhida no miolo,
  em estado selecionado. Dados: `coverColor` aceita também um hex
  `"#RRGGBB"` (ver seção 16); `buildCardHTML()` usa estilo inline
  quando `coverColor` começa com `#`, e a classe `.kb-bg-<id>` nos
  demais casos (compatível com cartões antigos).
- Este seletor é **compartilhado** com a cor da nova etiqueta
  (seção 15): implementar uma vez só, parametrizado por título, cor
  inicial e callback de aplicar — ex.:
  `openColorPicker({ title, initialHex, onApply })`.

**Paleta predefinida editável (apagar cor com toque longo)**

- **Pressionar e segurar** (~500 ms, toque ou mouse) uma cor
  predefinida mostra um **× pequenino acima dela**; clicar no ×
  **apaga aquela cor da paleta**, com animação de encolher/sumir e as
  vizinhas deslizando para fechar o espaço. Clicar em outro lugar ou
  Esc esconde o × sem apagar. Clique normal continua selecionando a
  cor (o toque longo **não** seleciona).
- Se a cor apagada era a capa do cartão aberto no modal, ele fica
  **sem capa**; cartões do quadro que usavam aquela cor também ficam
  sem capa (limpar `coverColor` deles e salvar). Apagar cor da paleta
  **não** afeta as cores das etiquetas (que continuam vindo de
  `COLOR_DEFS`/hex próprio — são paletas separadas).
- A paleta é **persistida por quadro** (seção 16): apagar uma cor vale
  para aquele quadro e sobrevive a recarregar a página. Paleta padrão
  inicial: as 7 cores atuais de `COLOR_DEFS`, com os hex de
  `.kb-bg-*` (`indigo #6366f1`, `sky #0ea5e9`, `emerald #10b981`,
  `amber #f59e0b`, `rose #f43f5e`, `purple #a855f7`, `slate #64748b`).

**Implementação sugerida**

- Estado do modal: além de `modalCoverColor`, novos
  `modalCoverImage` e o controle do × de apagar
  (`coverDeleteArmedId` ou equivalente). `openCardModal()` carrega os
  dois do cartão; `saveCardModal()` grava os dois respeitando a
  exclusividade. `setModalCover()` passa a limpar `modalCoverImage`;
  definir imagem limpa `modalCoverColor`.
- `renderModalCoverPicker()` (linhas 936–947) passa a renderizar:
  sem capa, paleta do quadro (`this.kanban.coverPalette`, seção 16),
  botão "+" e botão de imagem (com o input de arquivo — ver o aviso de
  webview acima), ligando os handlers de toque longo só nas cores
  predefinidas. Cuidado para o toque longo não conflitar com a rolagem
  do modal nem com o drag global do quadro (o modal está fora de
  `#kanban-board-scroll`; `bindGlobalEvents()` já ignora cliques em
  `button`).
- Leitura da imagem: `FileReader` → DataURL, com **redução** antes de
  salvar (canvas, lado maior ~1200px, JPEG/WebP qualidade ~0.82) para
  não inchar o registro do quadro nem o backup JSON. Aceitar só
  `image/*`; erro de leitura mostra toast e não altera a capa.

## 10. Bug a corrigir: cores de capa azul-marinho no tema escuro

Diagnóstico já feito e guardado para este plano — corrigir junto com a
seção 9:

- **Sintoma**: no tema escuro, no modal do cartão, todos os botões de
  cor da capa aparecem azul-marinho, indistinguíveis do botão "sem
  capa". No tema claro funciona.
- **Causa**: especificidade CSS. Em `styles.css`, a regra
  `html.dark .kanban-cover-btn { border-color: #475569; background:
  #0f172a; color: #94a3b8; }` (linha 2030, especificidade 0-2-1) vence
  as classes de cor `.kb-bg-indigo`, `.kb-bg-sky` etc. (linhas
  2046–2079, especificidade 0-1-0), que definem `background-color` e
  `border-color`. O JS aplica as duas classes juntas no mesmo botão:
  `class="kanban-cover-btn kb-bg-${c.id} ..."` em
  `renderModalCoverPicker()` (`js/kanban-board.js`, linha 944). No tema
  claro só "funciona" porque `.kb-bg-*` vem depois de
  `.kanban-cover-btn` no arquivo.
- **Não são afetados**: a faixa de capa do cartão (`.kanban-card-cover
  .kb-bg-*`, sem `.kanban-cover-btn`) nem as etiquetas (`.kb-pill-*`
  têm variantes `html.dark .kb-pill-*` corretas, linhas 2116–2149).
- **Correção sugerida** (qualquer uma das duas, a primeira é a
  preferida):
  1. Tirar `background`/`border-color` da regra escura genérica
     (linha 2030), deixando nela só o `color`, e escopar o visual
     escuro do botão "sem capa" numa classe própria — ex.:
     `.kanban-cover-btn.is-none` no botão da linha 941 de
     `renderModalCoverPicker()`, com `html.dark
     .kanban-cover-btn.is-none { background: #0f172a; border-color:
     #475569; }`.
  2. Ou subir a especificidade das cores: `.kanban-cover-btn.kb-bg-*`
     (e conferir que isso não quebra a faixa do cartão, que não usa
     `.kanban-cover-btn`).
- Com a paleta editável da seção 9, as cores predefinidas passam a ser
  renderizadas com o hex da paleta (estilo inline ou classe gerada) —
  garantir que, de um jeito ou de outro, **nenhuma regra
  `html.dark .kanban-cover-btn` volte a pintar por cima das cores**, e
  conferir visualmente os dois temas: cada botão na sua cor, "sem
  capa" distinguível, estado selecionado (`.is-active`, linhas
  2036–2044) visível nos dois temas.

## 11. Opção "Vínculo com o artigo" nas configurações

- Nova linha no painel de configurações: título **"Vínculo com o
  artigo"**, descrição curta (ex.: "Mostra o campo de vínculo no cartão
  e o selo nos cartões do quadro") e interruptor **ligado por
  padrão**.
- Ao **desligar**: o campo "Vínculo com o artigo (opcional)" some da
  janela do cartão e o **selo do vínculo** (`.kanban-ref-chip`) some
  dos cartões do quadro. Os vínculos já salvos (`card.paperRef`) são
  **preservados** — religar faz campo e selos voltarem como estavam.
  Salvar um cartão com a opção desligada **não** apaga o vínculo dele.
- Implementação: estado `showPaperRef` (padrão `true`, preferência
  salva — seção 16). Em `index.html`, envolver o bloco do campo
  (linhas 1366–1378) num contêiner com id próprio, ex.:
  `#kanban-card-ref-field`, e alternar a visibilidade em
  `openCardModal()` e ao mudar o interruptor. Em `saveCardModal()`
  (linhas 1331–1377), só ler `#kanban-card-ref-select` e regravar
  `card.paperRef` quando `showPaperRef` estiver ligado; desligado,
  manter o `paperRef` atual do cartão. Em `buildCardHTML()`, só
  renderizar o selo (linhas 527–535) quando `showPaperRef` estiver
  ligado. `populatePaperRefSelect()` / `syncPaperRefGoBtn()` /
  `jumpFromModalRef()` continuam como estão.

## 12. Dropdowns de Lista e Posição removidos do modal

- Remover do modal do cartão (`index.html`, linhas 1306–1320) os campos
  **Lista** (`#kanban-card-list-select`) e **Posição**
  (`#kanban-card-pos-select`). Mover cartão de lista/posição passa a ser
  **só arrastando** no quadro (seção 8).
- Remover o código que só servia a eles em `js/kanban-board.js`: a
  população do select de listas em `openCardModal()` (linhas 849–853),
  `syncCardPositionSelect()` (linhas 871–883) e `onModalListChange()`
  (linhas 885–888). `moveCardToPosition()` **fica** — é o drag & drop
  que usa.
- `saveCardModal()` (linhas 1331–1377) não lê mais lista/posição nem
  chama `moveCardToPosition()`: **salvar não move o cartão de lugar nem
  desfaz agrupamento** — ele fica onde está (lista, posição e grupo).
- Atualizar o subtítulo do modal (`index.html`, linhas 1286–1287), que
  hoje diz "Edite título, lista, etiquetas, checklist, descrição
  (Markdown + LaTeX) e vínculo com o artigo." — tirar o "lista," (e
  ajustar a frase se a opção da seção 11 estiver desligada não é
  necessário; o subtítulo é fixo).
- Com a saída dos dois dropdowns, a linha de Prioridade/Prazo (seção
  13) ocupa a largura inteira logo abaixo do título.

## 13. Prioridade e Prazo no modal como ícones

Mesmo padrão dos filtros da barra (seção 6), dentro da janela do
cartão:

- O `<select>` de **Prioridade** (`#kanban-card-priority-select`,
  `index.html` linhas 1322–1332) e o campo de **Prazo**
  (`#kanban-card-due-input`, linhas 1334–1340) viram **botões só com
  símbolo**: **bandeirinha** (prioridade) e **calendário** (prazo), no
  mesmo quadrado dos ícones da barra, com `title`/`aria-label`
  "Prioridade" / "Prazo", `aria-haspopup="menu"` e `aria-expanded`.
  Sem valor, é só o símbolo; com valor, o **texto aparece ao lado do
  símbolo, tingido com a cor correspondente** (Alta vermelha, Média
  âmbar, Baixa azul; data no tom do prazo — vencido/hoje/futuro,
  reaproveitando `getDueBadgeInfo()`, linhas 173–186).
- Menu de **prioridade** ao tocar: **Alta**, **Média**, **Baixa** e
  **Sem prioridade**, com bandeirinha colorida e marca na opção atual.
  Escolher atualiza o botão com animação; "Sem prioridade" recolhe
  para só o símbolo.
- Menu de **prazo** ao tocar: atalhos **Hoje**, **Amanhã**, **Em 7
  dias** (com a data de cada um ao lado e marca no que coincidir com o
  valor atual), campo de **data específica** (`<input type="date">`
  dentro do menu) e **Sem prazo**. Escolher mostra a data ao lado do
  calendário (formato curto, ex.: "22/12"); "Sem prazo" recolhe para só
  o símbolo.
- Os menus fecham ao escolher, ao clicar fora e com Esc; só um aberto
  por vez; e não podem ficar cortados pela rolagem do modal (posicionar
  como popover absoluto dentro do modal, com `z-index` acima do
  conteúdo, abrindo para baixo — ou para cima se faltar espaço).
- Dados inalterados: continua gravando `card.priority`
  (`"none"|"low"|"medium"|"high"`) e `card.dueDate`
  (`"AAAA-MM-DD"` ou `""`).
- Implementação: estado do modal `modalPriority` e `modalDueDate`
  (carregados em `openCardModal()` no lugar das linhas 846–847, lidos
  em `saveCardModal()` no lugar das linhas 1343–1344), botões e menus
  renderizados por JS num contêiner no `index.html` onde hoje ficam os
  dois campos (a grade das linhas 1305–1342 vira uma linha só com os
  dois botões). Os rótulos "Prioridade"/"Prazo" acima dos campos saem
  (o nome fica no `title`/`aria-label`, como nos filtros).

## 14. Criar etiqueta colapsado por padrão

- Na seção **Etiquetas** do modal (`index.html`, linhas 1348–1364), a
  linha de criar etiqueta (nome + cor + Criar) nasce **colapsada**.
  Ao lado do título "Etiquetas" entra um **botãozinho "+"** que
  **expande/recolhe** essa linha com animação (ex.: `grid-template-rows:
  0fr → 1fr` ou altura animada, como os filhos do grupo da seção 8),
  com `aria-expanded`/`aria-controls` e o símbolo girando/trocando
  conforme o estado.
- Colapsado é o padrão **a cada abertura do cartão**: `openCardModal()`
  sempre volta a linha para colapsada, mesmo que tenha sido expandida
  no cartão anterior.
- Ao expandir, o **foco vai para o campo do nome**
  (`#kanban-new-label-name`). Enter no nome continua criando
  (`createBoardLabel()`), como hoje.
- As etiquetas existentes (`#kanban-card-labels-picker`, gerado por
  `renderModalLabelsPicker()`) continuam sempre visíveis; só a linha de
  **criar** colapsa. Criar uma etiqueta não recolhe a linha sozinho
  (dá para criar várias seguidas); quem recolhe é o botãozinho ou
  fechar/reabrir o cartão.

## 15. Cor da nova etiqueta pelo seletor da capa

- O `<select>` de cor da nova etiqueta (`#kanban-new-label-color`,
  `index.html` linhas 1358–1359, populado em
  `renderModalLabelsPicker()`, linhas 957–962) é substituído por um
  botão **"+" com anel arco-íris**, igual ao de cor personalizada da
  capa (seção 9), com o miolo pintado na cor escolhida. Tocar abre o
  **mesmo seletor de cor** (quadrado saturação/brilho, faixa de matiz,
  HEX, R/G/B sincronizados, Cancelar/Aplicar), com o título **"Cor da
  etiqueta"**.
- **Não mostrar o código hexadecimal ao lado do botão** — só o botão,
  com o miolo na cor. (O HEX continua existindo **dentro** do seletor.)
- O botão ao lado mostra **apenas a palavra "Criar"**, sem o símbolo
  "+" (hoje é "+ Criar", `index.html` linhas 1360–1362).
- Dados: a etiqueta criada guarda a cor escolhida em `label.color`,
  que passa a aceitar hex `"#RRGGBB"` além dos ids legados de
  `COLOR_DEFS` (seção 16). Estado novo `newLabelColor` (hex, padrão
  índigo `#6366f1`), lido por `createBoardLabel()` (linhas 991–1005)
  no lugar de `#kanban-new-label-color`. A etiqueta nova já nasce
  selecionada no cartão, como hoje, e o selo dela aparece tingido na
  cor escolhida no modal, nos cartões e no filtro de etiquetas da
  barra (seção 6).

## 16. Modelo de dados, migração e persistência (consolidado)

Nada de banco novo nem de subir a versão do IndexedDB: tudo cabe no
registro atual da store `kanbans` (`PaperDashDB` v8) e numa preferência
de interface em `localStorage`. Resumo do que muda:

**Registro do quadro** (`createDefaultKanban()` / `normalizeRecord()`,
`js/kanban-board.js` linhas 72–102):

- Novo campo opcional `coverPalette: [{ id, label, hex }]` — a paleta
  de cores predefinidas da capa **daquele quadro** (seção 9). Ausente
  (quadros antigos) → semear com as 7 cores de `COLOR_DEFS` e os hex de
  `.kb-bg-*`. `normalizeRecord()` precisa **preservar** esse campo (hoje
  ele reconstrói o registro só com `kanban_id`, `updated_at`, `labels`,
  `lists` e `cards` — qualquer campo novo some se não for incluído
  aqui).
- `labels[]`, `lists[]` e `cards[]` continuam como estão, com os campos
  novos abaixo dentro de cada cartão/etiqueta.

**Cartão** (campos novos, todos opcionais e retrocompatíveis):

- `parentId: string | null` — pai do grupo (seção 8); ausente/`null` =
  cartão de topo. `groupCollapsed: boolean` — grupo recolhido (só no
  pai). Filho tem `listId` igual ao do pai; `order` é escopado (topo
  da lista ou filhos do pai).
- `coverColor: string` — como hoje, id de cor da paleta ou `""`; passa
  a aceitar também hex `"#RRGGBB"` (cor personalizada). Renderização:
  hex → estilo inline; id → `.kb-bg-<id>` (ou o hex da paleta, se a
  implementação preferir unificar — o importante é cartão antigo
  continuar pintando igual).
- `coverImage: string` — DataURL da imagem de capa (reduzida, seção
  9) ou `""`/ausente. Exclusivo com `coverColor`.
- Todo cartão novo criado por qualquer caminho (`submitNewCard()`,
  `generateCardsFromSections()`, `duplicateEditingCard()`) nasce com
  `parentId: null`, `groupCollapsed: false`, `coverImage: ""` (a cópia
  duplicada pode herdar capa/cor/imagem do original, mas nunca o
  grupo).
- Saneamento em `normalizeRecord()`: `parentId` inválido (inexistente,
  si mesmo, filho de outro, outra lista) → achatar/limpar sem perder o
  cartão; `listId` do filho sincronizado com o do pai; `coverColor`/
  `coverImage` exclusivos (se os dois vierem preenchidos, a imagem
  vence e `coverColor` é limpo — ou o contrário, mas um só fica).

**Etiqueta**: `label.color` aceita id legado de `COLOR_DEFS` **ou** hex
`"#RRGGBB"` (seção 15). Criar um helper único de cor de etiqueta —
ex.: `labelColorStyle(color)` — que devolve a classe `.kb-pill-<id>`
para ids legados e estilo inline derivado do hex (fundo translúcido da
cor, texto na cor ou ajustado para contraste, nos dois temas) para
hex. Usar esse helper em todos os lugares que pintam etiqueta:
`buildCardHTML()` (linha 484), `renderModalLabelsPicker()` (linha
~977) e o filtro de etiquetas da barra (seção 6).

**Preferências de interface** (novas, globais, não por quadro):
`localStorage` na chave `paperdash-kanban-prefs-v1`, JSON
`{ compactMode: boolean, showPaperRef: boolean }`, seguindo o padrão
das outras prefs do app (`paperdash-theme`, `paperdash-sidebar-collapsed`
etc. em `js/app.js`). Padrões: `compactMode: false`,
`showPaperRef: true`. Ler ao inicializar o `KanbanBoard` (ou no
primeiro `renderWorkspace()`), gravar ao alternar nos interruptores.
Busca aberta/fechada, menus abertos e painel de configurações são só
memória, como hoje.

**Backup/importação JSON** (`js/app.js`): o backup já copia o registro
inteiro (`payload.kanban = JSON.parse(JSON.stringify(kanbanRec))`,
linha 1697), então grupos, capas, imagens e paleta vão junto sem
mudança. Mas a **importação** reconstrói o registro só com `labels`,
`lists` e `cards` (linhas 1520–1526): incluir `coverPalette` nessa
reconstrução (com validação `Array.isArray`), senão a paleta editável
se perde ao restaurar um backup. Os campos novos dentro de
`cards[]`/`labels[]` já atravessam a importação porque os arrays são
copiados inteiros. Atenção ao tamanho: imagem de capa em DataURL entra
no backup — mais um motivo para reduzir a imagem ao salvar (seção 9).

**O que não muda**: store `kanbans` e versão do `PaperDashDB` (sem
bump), chave `kanban_id`, debounce de `scheduleSave()`, cópia em
`APP.kanbanMemory`, e o comportamento sem IndexedDB (memória apenas).

---

## 17. Mapa de arquivos — exatamente onde modificar

Nada de "integrar ao app" genérico: abaixo está cada arquivo, um a um.
Caminhos relativos à raiz do repositório. Nomes de funções/trechos foram
verificados no código atual (HEAD `b9b657a`, v1.7.1). **Nenhum arquivo
novo é necessário** e nenhum vendor novo entra: tudo é
`js/kanban-board.js` + `index.html` + `styles.css`, com dois toques em
`js/app.js` e um em `sw.js`.

### 17.1 Arquivos EXISTENTES a modificar, um a um

1. **`js/kanban-board.js`** — o arquivo principal, quase tudo aqui:
   - **Estado** (linhas 5–28): novos `settingsOpen`, `searchOpen`,
     `openFilterMenu`, `showPaperRef`, `modalCoverImage`,
     `modalPriority`, `modalDueDate`, `newLabelColor`, estado do
     seletor de cor compartilhado e do toque longo da paleta; leitura/
     gravação das prefs `paperdash-kanban-prefs-v1` (seção 16).
   - **`createDefaultKanban()` / `normalizeRecord()`** (linhas 72–102):
     semear e preservar `coverPalette`; sanear `parentId`/
     `groupCollapsed`/`coverColor`/`coverImage` dos cartões (seção 16).
   - **`getListCards()` / `matchesFilters()`** (linhas 141–167): só
     cartões de topo na lista; novo `getGroupChildren()`; filtro/busca
     revelando filho que casa (seção 8).
   - **`renderWorkspace()`** (linhas 231–321): barra nova — lupa +
     busca animada (seção 5), filtros-ícone com menus (seção 6), sem
     contagem/Compacto/Gerar das Seções (seções 2–4), botão + de nova
     lista (seção 7); pilha flutuante engrenagem + tela cheia e
     `#kanban-settings-popover` (seção 1).
   - **`buildColumnsHTML()`** (linhas 334–463): botão tracejado de nova
     lista só com "+" (seção 7); contagem por lista mantida.
   - **`buildCardHTML()`** (linhas 465–541): grupo pai/filhos com
     setinha e animação (seção 8), capa com imagem + véu e cor hex
     inline (seção 9), selo de vínculo condicionado a `showPaperRef`
     (seção 11), etiqueta com cor hex via helper (seção 16).
   - **Filtros/ações da barra** (linhas 543–613): `setSearch()`,
     `setLabelFilter()`, `setPriorityFilter()`, `clearFilters()`,
     `toggleCompactMode()` e `generateCardsFromSections()` reaproveitados
     com os ajustes das seções 2, 3, 5 e 6; novos
     `toggleSettingsPopover()`/`openSettingsPopover()`/
     `closeSettingsPopover()`/`renderSettingsPopover()`,
     `toggleSearch()`, `toggleFilterMenu()` e os interruptores de Modo
     compacto e Vínculo com o artigo.
   - **Modal do cartão** (linhas 832–1419): `openCardModal()` sem
     lista/posição, com `modalPriority`/`modalDueDate`/
     `modalCoverImage`, criar-etiqueta colapsado e campo de vínculo
     conforme `showPaperRef`; **remover** `syncCardPositionSelect()` e
     `onModalListChange()`; `renderModalCoverPicker()`/`setModalCover()`
     novos (paleta editável, toque longo, "+", imagem — seções 9 e 10);
     seletor de cor compartilhado `openColorPicker()` (seções 9 e 15);
     `renderModalLabelsPicker()`/`createBoardLabel()` com cor hex e sem
     o `<select>` de cor (seção 15); menus de prioridade/prazo
     (seção 13); `saveCardModal()` sem mover/desagrupar e preservando
     `paperRef` com a opção desligada (seções 11 e 12);
     `duplicateEditingCard()` e `promptDeleteEditingCard()` com as
     regras de grupo (seção 8).
   - **Ordenação/drag** (linhas 1421–1701): `reindexList()` só topo,
     novo `reindexChildren()`, `moveCardToPosition()` com
     desagrupar/mover grupo, `updateCardDropTarget()` com a faixa
     central de agrupar, `onPointerUp()` chamando o novo
     `groupCards()`, `toggleGroupCollapsed()` (seção 8); Esc fechando
     painel/menus em `bindGlobalEvents()`.
2. **`index.html`** — só o modal do cartão (`#kanban-card-modal`,
   linhas 1277–1455):
   - Subtítulo sem "lista," (linhas 1286–1287; seção 12).
   - Remover os campos Lista/Posição (linhas 1306–1320) e trocar
     Prioridade/Prazo (linhas 1322–1340) pelos contêineres dos botões-
     ícone e menus (seção 13).
   - Seção Etiquetas (linhas 1348–1364): título com botãozinho "+",
     linha de criar dentro de contêiner colapsável, botão de cor "+"
     arco-íris no lugar de `#kanban-new-label-color`, botão só "Criar"
     (seções 14 e 15).
   - Envolver o campo de vínculo (linhas 1366–1378) em
     `#kanban-card-ref-field` (seção 11).
   - A área da capa continua sendo `#kanban-card-cover-picker`
     (linha 1346), preenchida por JS; o input de arquivo da imagem de
     capa entra aqui ou é criado por JS — respeitando o aviso de
     webview da seção 9.
   - Nenhum `<script>` novo: `js/kanban-board.js` já carrega na
     linha 1840.
3. **`styles.css`** — estilos do Quadro, nas seções que já existem:
   - Barra/busca/filtros: `.kanban-search-wrap` animado (linha 1684),
     botões-ícone da barra, pontinho da lupa, menus de filtro, texto
     tingido ao lado do símbolo (seções 5 e 6).
   - Pilha flutuante e painel de configurações no padrão da Lousa
     (`.kanban-fab-stack`, `#kanban-settings-popover`, interruptores) —
     reaproveitar `.board-fullscreen-btn` (linha 2393) como está
     (seção 1).
   - `.kanban-add-list-btn` quadrado só com "+" (linha 1952; seção 7).
   - Grupo: `.kanban-group`, pai em destaque, `.kanban-group-toggle`
     (barrinha da setinha), `.kanban-group-children` animado com recuo
     e linha de ligação, seleção de soltar para agrupar
     (`.kanban-group-drop-target`/`.kanban-group-drop-chip`) (seção 8).
   - Capa: cartão com imagem de fundo + véu em gradiente e texto claro
     por cima, botão "+" com anel arco-íris, botão de imagem com
     miniatura, × de apagar cor da paleta e animações, popover do
     seletor de cor (quadrado, faixa de matiz, campos HEX/RGB)
     (seção 9).
   - **Correção do bug** da linha 2030 (`html.dark .kanban-cover-btn`)
     conforme a seção 10.
   - Modal: botões-ícone de prioridade/prazo e menus, linha de criar
     etiqueta colapsável, botão de cor da etiqueta (seções 13–15).
   - Tudo com prefixo `kanban-`/`kb-`, temas claro e escuro via
     `html.dark`, sem alterar regras de outros módulos.
4. **`js/app.js`** — dois toques pequenos, nada além:
   - Importação de backup: incluir `coverPalette` na reconstrução do
     registro do quadro (linhas 1520–1526; seção 16).
   - Nada de novo no shell: o módulo `kanban` já existe em `MODULES`,
     `renderNavigation()` e `renderActiveModule()`; `DB.getKanban()`/
     `saveKanban()` (linhas 87–89) e a store `kanbans` não mudam;
     **não** subir a versão do `PaperDashDB`.
5. **`sw.js`** — incrementar `CACHE_NAME` (hoje `"paperdash-pwa-v92"`,
   linha 1 → próxima versão, ex.: `"paperdash-pwa-v93"`), para o cache
   antigo não servir o shell sem as mudanças. `./js/kanban-board.js` já
   está no precache (linha 15); nenhum arquivo novo para adicionar. Não
   mexer no cache separado do ngspice WASM.

### 17.2 Arquivos que NÃO devem ser modificados nesta rodada

- `js/board-editor.js` e `js/board-editor/*` — a Lousa é só a
  **referência de design** da engrenagem/painel/interruptores; copiar o
  padrão, não alterar a Lousa.
- `js/markdown-studio.js`, `js/cpp-studio.js`, `js/spice-studio.js`,
  `js/spice/*`, `js/study-modules.js`, `js/pdf-viewer.js` — outros
  módulos, fora desta rodada (Markdown e LaTeX têm planos próprios).
- `vendor/*` — Tailwind, KaTeX, DOMPurify, PDF.js e fontes já estão
  empacotados; nada de baixar biblioteca nova (o seletor de cor é
  próprio) nem usar CDN.
- `manifest.webmanifest`, `icons/*` e `server/*` — o Quadro não muda
  nome, ícone, instalação do PWA nem depende de bridge local.

### 17.3 Ordem sugerida de implementação

1. **Dados primeiro**: `coverPalette` + campos novos do cartão +
   saneamento em `normalizeRecord()`, prefs
   `paperdash-kanban-prefs-v1`, importação em `js/app.js` (seção 16).
   Conferir que quadros antigos abrem idênticos.
2. **Barra e configurações**: engrenagem/pilha/painel (seção 1), Modo
   compacto e Gerar das Seções no painel (seções 2 e 3), contagem fora
   (seção 4), lupa animada (seção 5), filtros-ícone (seção 6), "+" de
   nova lista (seção 7), opção Vínculo com o artigo (seção 11).
3. **Modal enxuto**: Lista/Posição fora (seção 12), Prioridade/Prazo
   em ícones (seção 13), criar etiqueta colapsado (seção 14).
4. **Cores**: seletor de cor compartilhado, cor personalizada da capa,
   paleta editável com toque longo, **correção do bug do tema escuro**
   (seções 9, 10 e 15).
5. **Imagem de capa** com o cuidado de webview da seção 9 (ativação
   nativa + colar/arrastar), testando em aparelho de verdade.
6. **Agrupamento** (seção 8): renderização do grupo, setinha animada,
   faixa central no drag, `groupCards()`, desagrupar, excluir pai,
   busca revelando filhos.
7. **Fechamento**: `sw.js` (`CACHE_NAME`), temas claro/escuro,
   celular/tablet, checklist da seção 18.

---

## 18. Checklist de conferência

- [ ] Engrenagem de 48px índigo no canto inferior direito, idêntica à
      da Lousa, com o botão de tela cheia de 36px **acima** dela;
      painel "Configurações do Quadro" flutuante acima da pilha,
      fechando no clique fora/Esc/✕, interruptores sem fechar o painel
      e **sem** opção de tela cheia dentro dele.
- [ ] Modo compacto só no painel (botão Compacto fora da barra),
      alternando sem fechar o painel e lembrado ao recarregar.
- [ ] Gerar das Seções só no painel (fora da barra), fechando o painel
      ao gerar, sem duplicar cartões; sem artigo aberto, desabilitado
      ou ausente, sem erro de console.
- [ ] Contagem "N cartões" fora da barra superior (contagem por lista
      mantida).
- [ ] Busca colapsada na lupa; abrir expande animado **empurrando** os
      ícones para a direita e já focado; fechar colapsa mantendo texto
      e filtro, com pontinho na lupa; Limpar filtros limpa texto e
      pontinho.
- [ ] Filtros de etiqueta/prioridade só com símbolo; menu ao tocar com
      cores e marca na opção atual; selecionar mostra o texto tingido
      ao lado do símbolo com animação; "Todas"/Limpar recolhe para só
      símbolo.
- [ ] Botão de nova lista só com "+" na barra e no fim do quadro
      (tracejado quadrado), com tooltip; criar lista funciona como
      antes.
- [ ] Agrupar: arrastar sobre o **centro** de outro cartão mostra
      "Soltar para agrupar" e, ao soltar, o arrastado vira pai em
      destaque e o alvo filho, grupo recolhido com animação; bordas
      reordenam como antes; setinha expande/recolhe os filhos abaixo
      do pai com animação e estado salvo; clicar no pai/filho abre o
      modal normal; arrastar o pai move o grupo (inclusive de lista);
      arrastar filho para fora desagrupa; soltar sobre pai entra no
      grupo e soltar pai sobre cartão achata (um nível só); excluir o
      pai promove os filhos; busca/filtro encontra filho recolhido;
      duplicar não copia o grupo.
- [ ] Capa com imagem preenchendo o fundo do cartão, texto legível por
      cima do véu; botão de imagem com miniatura e "Remover imagem";
      cor/imagem/sem capa exclusivos; imagem reduzida antes de salvar
      e sobrevivendo a recarregar e a backup/importação.
- [ ] Botão "+" arco-íris abre o seletor de cor (quadrado, faixa de
      matiz, HEX e R/G/B sincronizados, Cancelar/Aplicar); cor aplicada
      vira a capa e o "+" mostra a cor no miolo.
- [ ] Toque longo (~500 ms) numa cor predefinida mostra o × acima;
      apagar remove da paleta com animação, vizinhas fecham o espaço,
      cartão aberto que usava a cor fica sem capa, clique fora/Esc só
      esconde o ×, clique normal seleciona; paleta apagada continua
      apagada ao recarregar (por quadro) e não afeta cores de etiqueta.
- [ ] **Bug corrigido**: no tema escuro, cada botão de cor da capa no
      modal aparece na sua cor, distinguível do "sem capa", com estado
      selecionado visível; tema claro continua certo.
- [ ] Opção "Vínculo com o artigo" ligada por padrão; desligar esconde
      o campo no modal e o selo nos cartões, preservando os vínculos
      salvos (salvar cartão não apaga vínculo; religar mostra tudo de
      volta) e lembrada ao recarregar.
- [ ] Modal sem dropdowns de Lista/Posição; salvar não move o cartão
      nem desfaz grupo; subtítulo sem "lista".
- [ ] Prioridade/Prazo no modal como ícones (bandeirinha/calendário),
      só símbolo sem valor, menu ao tocar com marca na opção atual,
      valor como texto tingido ao lado; prazo com Hoje/Amanhã/Em 7
      dias/data específica/Sem prazo; prioridade com
      Alta/Média/Baixa/Sem prioridade; menus não cortados pela rolagem
      do modal.
- [ ] Criar etiqueta colapsado por padrão e a cada abertura do cartão;
      botãozinho "+" ao lado de "Etiquetas" expande/recolhe com
      animação e foco no nome ao expandir.
- [ ] Cor da nova etiqueta pelo mesmo seletor da capa (botão "+"
      arco-íris, título "Cor da etiqueta"), **sem HEX ao lado do
      botão**, botão ao lado só com "Criar"; etiqueta criada tingida na
      cor no modal, nos cartões e no filtro da barra.
- [ ] Dados: quadros antigos abrem sem perder nada (cartões, listas,
      etiquetas, capas, vínculos); backup JSON leva grupos/capas/
      paleta e a importação restaura tudo, inclusive `coverPalette`;
      sem bump de versão do IndexedDB.
- [ ] Arquivos modificados exatamente os da seção 17 (nada fora do mapa
      sem justificar); `sw.js` com `CACHE_NAME` incrementado; modo
      offline do PWA abre o Quadro atualizado.
- [ ] Temas claro e escuro OK; layout utilizável no tablet/celular
      (barra com lupa/filtros/+ cabendo, painel de configurações sem
      estourar a tela, drag por toque longo agrupando); nenhum outro
      módulo quebrou (Lousa, Markdown, SPICE, PDF).
- [ ] **Webview**: botão de imagem da capa testado em aparelho/webview
      móvel de verdade abrindo o seletor de imagens (ponto em pausa da
      seção 9 — só marcar depois desse teste; colar/arrastar como
      alternativa funcionando).

## 19. Fora do escopo (não mexer agora)

Decisões já tomadas com o Gabriel e evoluções futuras — **não** fazem
parte desta implementação:

- **Resolver definitivamente o seletor de imagens na webview** além do
  cuidado da seção 9: o problema está **pausado** por decisão do
  Gabriel. Implementar a ativação mais nativa possível e o caminho
  alternativo (colar/arrastar), testar no aparelho e reportar o
  resultado — sem prometer que está resolvido sem esse teste.
- **Grupos aninhados** (filho com filhos, mais de um nível): o
  agrupamento aprovado é pai + filhos, um nível só, achatando o resto.
- **Arrastar cartão com busca/filtro ativos**: continua desabilitado,
  como hoje (`bindGlobalEvents()`); a busca só revela filhos
  recolhidos, não vira modo de reorganizar.
- **Restaurar cores apagadas da paleta** ou gerenciar a paleta além de
  apagar com toque longo (renomear, reordenar, adicionar predefinida
  nova): fora desta rodada; a cor personalizada cobre o caso avulso.
- Mudanças nos outros módulos (Lousa, Markdown, LaTeX, SPICE, C/C++,
  PDF) e no shell além dos dois toques em `js/app.js` da seção 17.

---

## 20. Apêndice — código completo do protótipo aprovado

> **Para a IA que vai implementar:** abaixo está o **código HTML/CSS/JS
> completo do protótipo** que o Gabriel testou e aprovou, já com todas
> as mudanças das seções 1–15 aplicadas (engrenagem igual à da Lousa,
> busca na lupa, filtros-ícone, agrupamento pai/filhos, capa com
> imagem/cor personalizada/paleta editável, modal enxuto, criar
> etiqueta colapsado). Use-o como referência visual e de comportamento:
> copie os trechos relevantes (pilha flutuante `.kanban-fab-stack` e
> painel de configurações, busca `.kanban-search`/`.kanban-search-field-wrap`,
> filtros `.kanban-filter-btn`/`.kanban-filter-menu`, grupo
> `.kanban-group`/`.kanban-group-toggle`/`.kanban-group-children`/
> `.kanban-group-drop-chip`, capa `.kanban-cover-btn`/
> `.kanban-cover-custom-btn`/`.kanban-cover-delete`/
> `.kanban-custom-color-popover`, criar etiqueta
> `.kanban-new-label-wrap`/`.kanban-new-label-toggle`/
> `.kanban-new-label-color-btn`, ícones SVG e a lógica JS
> correspondente) e **adapte** ids/classes ao padrão do código original
> (`KanbanBoard` em `js/kanban-board.js`, modal estático em
> `index.html`, Tailwind compilado + `styles.css`, dados reais no
> IndexedDB conforme a seção 16). **Não** substitua o
> `js/kanban-board.js` nem o `index.html` por este arquivo: o protótipo
> é uma página isolada, sem IndexedDB, com estado em memória e cartões
> de exemplo — ele serve para mostrar exatamente como a interface deve
> ficar e se comportar. Lembre também do aviso da seção 9: no aparelho
> do Gabriel o botão de imagem da capa parou de abrir o seletor na
> webview (ponto em pausa); o código do apêndice mostra a última
> tentativa (input visível como o próprio botão + colar/arrastar), que
> funciona no navegador de teste — valide em webview móvel de verdade.

````html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<link rel="icon" href="data:," />
<title>Quadro — Protótipo</title>
<!--
  ============================================================================
  QUADRO (KANBAN) — PROTÓTIPO (PaperDash)
  ============================================================================
  Clone interativo do módulo Quadro já implementado no PaperDash, para o
  Gabriel revisar o que existe e pedir melhorias incrementais por cima deste
  mesmo arquivo — como nos protótipos do Markdown Studio e do LaTeX Studio.

  Código reaproveitado do repo (~/workspace/paperdash/repo), adaptado só para
  rodar isolado, sem o app global nem o IndexedDB:
    · js/kanban-board.js  → objeto KanbanBoard (render, filtros, listas,
      cartões, modal, checklist, etiquetas, capas, drag & drop, pan, tela
      cheia), com os mesmos nomes de métodos e os mesmos textos da interface;
    · styles.css          → classes .kanban-* e .kb-* (valores do tema escuro);
    · index.html          → modal do cartão e modal de confirmação;
    · js/app.js           → lista MODULES (ícones da barra lateral);
    · js/tutorial-data.js → seções/cofre/glossário do tutorial, usados no
      vínculo do cartão e no botão "Gerar das Seções".

  O que muda na adaptação: o estado vive em memória (semeado com cartões de
  exemplo de estudo) em vez do IndexedDB; as classes utilitárias do Tailwind
  viraram CSS próprio com os mesmos valores slate/índigo; a descrição usa um
  renderizador Markdown simples no lugar do Marked/KaTeX do app; e abrir um
  item vinculado mostra um aviso, já que os outros módulos não estão aqui.

  Organização do código:
    1. CSS ............ tema, barra lateral, barra do módulo, quadro, modal
    2. HTML ........... barra lateral, área do módulo, modais e avisos
    3. JS — Dados ..... módulos, tutorial e cartões de exemplo
    4. JS — Utilidades  escape, avisos (toast), modais, Markdown da descrição
    5. JS — KanbanBoard o módulo em si (adaptado do kanban-board.js)
    6. JS — Início .... monta a barra lateral e renderiza o quadro
  ============================================================================
-->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
<style>
  /* ============================ 1. CSS — TEMA ============================ */
  /* Mesma paleta slate + índigo dos protótipos anteriores (tema escuro). */
  :root{
    color-scheme:dark;
    --bg:#0b1220;            /* fundo da página */
    --panel:#131e33;         /* barra do módulo e modais */
    --panel-soft:#0f172a;    /* slate-900: campos e colunas */
    --card:#1e293b;          /* slate-800: cartão */
    --border:#26354d;
    --border-soft:#1c2942;
    --border-card:#334155;   /* slate-700 */
    --text:#f1f5f9;          /* slate-100 */
    --text-2:#cbd5e1;        /* slate-300 */
    --text-3:#94a3b8;        /* slate-400 */
    --text-4:#64748b;        /* slate-500 */
    --brand:#6366f1;         /* indigo-500 */
    --brand-hover:#4f46e5;   /* indigo-600 */
    --brand-soft:rgba(67,56,202,.24);
    --brand-border:#4338ca;  /* indigo-700 */
    --brand-text:#a5b4fc;    /* indigo-300 */
    --shadow:0 1px 2px rgba(0,0,0,.35);
    --shadow-lg:0 12px 32px rgba(0,0,0,.55);
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{
    margin:0; background:var(--bg); color:var(--text);
    font-family:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;
    font-size:14px; -webkit-font-smoothing:antialiased;
    padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
  }
  button{font:inherit; cursor:pointer; background:none; border:none; color:inherit}
  input,select,textarea{font:inherit; color:inherit}
  ::selection{background:rgba(99,102,241,.28)}
  :focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  .hidden{display:none !important}

  /* ========================== 1. CSS — LAYOUT ========================== */
  .app{
    display:flex; height:100dvh; overflow:hidden;
    /* Respiro para a barra inferior do celular não cobrir o fim do quadro */
    padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
  }

  /* Barra lateral estreita, só ícones (módulos do PaperDash colapsados) */
  .sidebar{
    width:60px; flex-shrink:0; display:flex; flex-direction:column; align-items:center;
    gap:4px; padding:12px 8px; border-right:1px solid var(--border);
    background:color-mix(in srgb, var(--panel) 55%, transparent);
    overflow-y:auto; scrollbar-width:none;
  }
  .sidebar::-webkit-scrollbar{display:none}
  .side-btn{
    width:42px; height:42px; min-height:42px; flex-shrink:0; border-radius:13px;
    display:flex; align-items:center; justify-content:center;
    color:var(--text-3); transition:background .15s,color .15s;
  }
  .side-btn svg{width:20px; height:20px}
  .side-btn:hover{background:var(--panel-soft); color:var(--text)}
  .side-btn.active{background:var(--brand); color:#fff; box-shadow:0 4px 14px rgba(79,70,229,.35)}
  .side-spacer{flex:1; min-height:8px}
  .side-version{font-family:"JetBrains Mono",monospace; font-size:9px; color:var(--text-4); writing-mode:vertical-rl}

  /* Área principal do módulo */
  .main{flex:1; min-width:0; display:flex; flex-direction:column; padding:16px 20px 14px}
  #main-content{flex:1; min-height:0; display:flex}

  /* ===================== 1. CSS — QUADRO (styles.css) ===================== */
  /* Classes .kanban-* / .kb-* trazidas do styles.css do PaperDash,
     com os valores do tema escuro (html.dark) como padrão. */
  .kanban-workspace{flex:1; min-width:0; display:flex; flex-direction:column; gap:1rem; min-height:0; position:relative}
  .kanban-workspace.is-kanban-fullscreen{
    position:fixed; inset:0; z-index:45; width:100vw; height:100dvh;
    background:#020617; padding:1rem;
    padding-bottom:max(1rem, env(safe-area-inset-bottom,0px), var(--bottom-padding,0px));
  }

  /* Barra do módulo: busca, filtros e ações */
  .kanban-toolbar{
    background:var(--panel); border:1px solid var(--border); border-radius:1rem;
    box-shadow:var(--shadow); padding:.75rem;
    display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.625rem;
  }
  .kanban-toolbar-group{display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; min-width:0}
  .kanban-toolbar-group.grow{flex:1}
  /* Busca colapsável: fechada é só o botão de lupa (36px); aberta, o
     contêiner cresce (flex-basis + flex-grow animados) até preencher o
     espaço livre da barra, empurrando os filtros para a direita. */
  .kanban-search{
    display:flex; align-items:center; min-width:0;
    flex:0 1 36px;
    transition:flex-basis .42s cubic-bezier(.22,1,.36,1),flex-grow .42s cubic-bezier(.22,1,.36,1);
  }
  .kanban-search.is-open{flex:1 1 220px}
  .kanban-search-toggle{
    position:relative; flex-shrink:0;
    width:36px; height:36px; min-height:36px; padding:0; border-radius:.75rem;
    display:inline-flex; align-items:center; justify-content:center;
    background:#020617; color:var(--text-2); border:1px solid var(--border-card);
    transition:background .18s,color .18s,border-color .18s;
  }
  .kanban-search-toggle:hover{background:var(--card); color:var(--text)}
  .kanban-search-toggle svg{width:16px; height:16px}
  .kanban-search.is-open .kanban-search-toggle{
    background:var(--brand-hover); border-color:var(--brand-hover); color:#fff;
    box-shadow:var(--shadow);
  }
  /* Busca ativa mas colapsada: pontinho no botão avisa que há filtro */
  .kanban-search.has-query:not(.is-open) .kanban-search-toggle{
    color:var(--brand-text); border-color:var(--brand-border);
  }
  .kanban-search.has-query:not(.is-open) .kanban-search-toggle::after{
    content:""; position:absolute; top:5px; right:5px;
    width:7px; height:7px; border-radius:9999px;
    background:var(--brand); border:1.5px solid #020617;
  }
  .kanban-search-field-wrap{
    flex:1 1 0; min-width:0; margin-left:0;
    opacity:0; visibility:hidden;
    overflow:hidden; overflow:clip; overflow-clip-margin:4px;
    transition:margin-left .42s cubic-bezier(.22,1,.36,1),opacity .28s ease,
      visibility 0s linear .42s;
  }
  .kanban-search.is-open .kanban-search-field-wrap{
    margin-left:.5rem; opacity:1; visibility:visible;
    transition:margin-left .42s cubic-bezier(.22,1,.36,1),opacity .28s ease .06s,
      visibility 0s;
  }
  .kanban-search-field-wrap .kanban-field{width:100%}
  .kanban-field{
    min-height:36px; padding:.375rem .75rem; border-radius:.75rem;
    border:1px solid var(--border-card); background:#020617;
    font-size:.8rem; color:var(--text); outline:none;
  }
  .kanban-field:focus{border-color:var(--brand); box-shadow:0 0 0 2px rgba(99,102,241,.35)}
  .kanban-btn{
    min-height:36px; display:inline-flex; align-items:center; gap:.25rem;
    padding:.375rem .625rem; border-radius:.75rem; font-size:.75rem; font-weight:500;
    background:#020617; color:var(--text-2); border:1px solid var(--border-card);
    transition:background .15s,color .15s,border-color .15s; white-space:nowrap;
  }
  .kanban-btn:hover{background:var(--card); color:var(--text)}
  .kanban-btn svg{width:14px; height:14px}
  .kanban-btn.is-on{background:var(--brand-hover); border-color:var(--brand-hover); color:#fff; box-shadow:var(--shadow)}
  .kanban-btn.is-clear{background:none; border-color:transparent; color:var(--brand-text)}
  .kanban-btn.is-clear:hover{background:var(--card)}
  .kanban-btn.is-sections{
    background:rgba(6,78,59,.55); border-color:#065f46; color:#6ee7b7; font-weight:600;
  }
  .kanban-btn.is-sections:hover{background:rgba(6,95,70,.65); color:#a7f3d0}
  .kanban-btn.is-primary{background:var(--brand-hover); border-color:var(--brand-hover); color:#fff; font-weight:600; padding-left:.75rem; padding-right:.75rem}
  .kanban-btn.is-primary:hover{background:var(--brand)}
  /* Nova lista na barra: só o símbolo de mais, botão quadrado */
  .kanban-btn.is-icon-only{width:36px; min-width:36px; padding:0; justify-content:center}
  .kanban-btn.is-icon-only svg{width:16px; height:16px}

  /* Filtros de etiqueta e prioridade: sem seleção são só o símbolo
     (etiqueta / bandeirinha), no mesmo quadrado da lupa; ao selecionar,
     o botão cresce e mostra o texto ao lado do símbolo, tingido com a
     cor da etiqueta ou da prioridade escolhida. */
  .kanban-filter{position:relative; flex-shrink:0}
  .kanban-filter-btn{
    min-height:36px; min-width:36px; padding:0 10px; border-radius:.75rem;
    display:inline-flex; align-items:center; justify-content:center;
    background:#020617; color:var(--text-2); border:1px solid var(--border-card);
    transition:background .18s,color .18s,border-color .18s;
  }
  /* Sem :not(.is-active) o hover apagaria a cor da seleção (a classe
     de cor, sozinha, perde em especificidade para o :hover). */
  .kanban-filter-btn:not(.is-active):hover{background:var(--card); color:var(--text)}
  .kanban-filter-btn>svg{width:16px; height:16px; flex-shrink:0}
  .kanban-filter-btn.is-active{border-color:transparent; font-weight:600}
  .kanban-filter-btn.is-active:hover{filter:brightness(1.18); color:inherit}
  /* Texto da seleção: colapsado some (largura e opacidade), selecionado
     abre ao lado do símbolo — a animação roda na troca de classe, sem
     re-renderizar a barra. */
  .kanban-filter-value{
    display:inline-flex; min-width:0; max-width:0; margin-left:0;
    overflow:hidden; opacity:0;
    transition:max-width .38s cubic-bezier(.22,1,.36,1),
      margin-left .38s cubic-bezier(.22,1,.36,1),opacity .24s ease;
  }
  .kanban-filter-btn.is-active .kanban-filter-value{
    max-width:150px; margin-left:.45rem; opacity:1;
  }
  .kanban-filter-value>span{
    white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
    font-size:.8rem; line-height:1.25;
  }
  /* Menu de opções do filtro, abaixo do botão */
  .kanban-filter-menu{
    position:absolute; left:0; top:calc(100% + .5rem); z-index:40;
    width:13rem; max-width:calc(100vw - 5rem);
    background:var(--panel); border:1px solid var(--border-card); border-radius:.85rem;
    box-shadow:var(--shadow-lg); padding:.375rem;
    display:none; transform-origin:top left;
  }
  .kanban-filter.is-open .kanban-filter-menu,
  .kb-card-meta.is-open .kanban-filter-menu{
    display:block; animation:kb-filter-menu-in .18s cubic-bezier(.22,1,.36,1);
  }
  @keyframes kb-filter-menu-in{
    from{opacity:0; transform:translateY(-4px) scale(.98)}
    to{opacity:1; transform:none}
  }
  .kanban-filter-menu-head{
    padding:.375rem .5rem .25rem; font-size:11px; font-weight:700; color:var(--text-3);
  }
  .kanban-filter-option{
    width:100%; min-height:38px; display:flex; align-items:center; gap:.5rem;
    padding:.375rem .5rem; border-radius:.6rem; text-align:left;
    font-size:.8rem; color:var(--text-2); transition:background .14s,color .14s;
  }
  .kanban-filter-option:hover{background:var(--card); color:var(--text)}
  .kanban-filter-option.is-selected{background:var(--brand-soft); color:var(--text); font-weight:600}
  .kanban-filter-option-label{flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .kanban-filter-dot{
    width:10px; height:10px; border-radius:9999px; flex-shrink:0; margin:0 2px;
    border:1px solid rgba(255,255,255,.18);
  }
  .kanban-filter-dot.is-all{background:transparent; border:1.5px dashed var(--text-4)}
  .kanban-filter-flag{width:14px; height:14px; flex-shrink:0}
  .kanban-filter-flag.is-high{color:#fda4af}
  .kanban-filter-flag.is-medium{color:#fcd34d}
  .kanban-filter-flag.is-low{color:#7dd3fc}
  .kanban-filter-flag.is-all{color:var(--text-4)}
  .kanban-filter-check{
    width:14px; height:14px; flex-shrink:0; color:var(--brand-text);
    opacity:0; transform:scale(.6); transition:opacity .14s,transform .18s cubic-bezier(.34,1.56,.64,1);
  }
  .kanban-filter-option.is-selected .kanban-filter-check{opacity:1; transform:scale(1)}
  .kanban-filter-empty{padding:.375rem .5rem; font-size:.75rem; color:var(--text-3)}

  /* Prioridade e prazo dentro do modal do cartão: mesmo padrão dos
     filtros da barra — só o símbolo (bandeirinha / calendário) e, com
     valor escolhido, o texto abre ao lado tingido com a cor dele.
     Reaproveita botão, menu e opções de .kanban-filter-*; aqui só o
     tamanho um pouco maior (altura dos campos do modal) e o menu do
     prazo, que também guarda o campo de data específica. */
  .kb-card-meta-row{display:flex; flex-wrap:wrap; align-items:flex-start; gap:.5rem}
  .kb-card-meta{position:relative; flex-shrink:0}
  .kb-card-meta.is-open{z-index:45}
  .kb-card-meta .kanban-filter-btn{min-height:40px; min-width:40px; padding:0 12px}
  .kb-card-meta .kanban-filter-btn>svg{width:17px; height:17px}
  .kb-card-meta .kanban-filter-menu{width:13.5rem}
  .kb-card-meta.is-due .kanban-filter-menu{width:15rem}
  .kb-card-meta-divider{height:1px; background:var(--border); margin:.375rem .25rem}
  .kb-card-meta-hint{
    font-size:11px; color:var(--text-4); flex-shrink:0;
    font-variant-numeric:tabular-nums;
  }
  .kanban-filter-option.is-selected .kb-card-meta-hint{color:var(--brand-text)}
  .kb-card-meta-date{
    padding:.25rem .5rem .375rem;
    display:flex; flex-direction:column; gap:.375rem;
  }
  .kb-card-meta-date label{font-size:11px; font-weight:700; color:var(--text-3)}

  /* Área rolável das listas (rolagem horizontal é do próprio quadro) */
  .kanban-board-scroll{
    flex:1; min-height:0; display:flex; align-items:flex-start; gap:1rem;
    overflow-x:auto; overflow-y:hidden; padding-bottom:1rem;
    -webkit-overflow-scrolling:touch;
    scrollbar-width:thin; scrollbar-color:rgba(71,85,105,.75) transparent;
  }
  .kanban-board-scroll::-webkit-scrollbar{height:8px}
  .kanban-board-scroll::-webkit-scrollbar-thumb{background:rgba(71,85,105,.75); border-radius:9999px}

  .kanban-column{
    flex:0 0 296px; width:296px; max-height:100%;
    display:flex; flex-direction:column; border-radius:1rem;
    background:var(--panel-soft); border:1px solid #1e293b;
    box-shadow:0 4px 14px rgba(0,0,0,.35);
  }
  .kanban-column.is-dragging,.kanban-card.is-dragging{opacity:.35}
  .kanban-column-header{flex-shrink:0; display:flex; align-items:center; gap:.45rem; padding:.7rem .75rem .55rem}
  .kanban-list-drag-handle{
    cursor:grab; padding:.45rem .2rem; border-radius:.375rem; touch-action:none;
    display:inline-flex; align-items:center; color:var(--text-3); flex-shrink:0;
  }
  .kanban-list-drag-handle:active{cursor:grabbing}
  .kanban-list-drag-handle svg{width:14px; height:14px}
  .kanban-list-title{
    flex:1; min-width:0; min-height:36px; text-align:left; padding:.25rem .1rem;
    font-size:.875rem; font-weight:700; color:var(--text);
    white-space:nowrap; overflow:hidden; text-overflow:ellipsis; transition:color .15s;
  }
  .kanban-list-title:hover{color:var(--brand-text)}
  .kanban-list-title-input{
    flex:1; min-width:0; min-height:36px; padding:.25rem .5rem; border-radius:.5rem;
    border:1px solid var(--brand); background:#020617; outline:none;
    font-size:.875rem; font-weight:700; color:var(--text);
  }
  .kanban-list-count{
    padding:.125rem .5rem; border-radius:9999px; font-size:11px; font-weight:600;
    background:var(--card); color:var(--text-2); font-variant-numeric:tabular-nums; flex-shrink:0;
  }
  .kanban-list-menu-wrap{position:relative; flex-shrink:0}
  .kanban-icon-btn{
    width:36px; height:36px; min-height:36px; border-radius:.5rem;
    display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-3); transition:background .15s,color .15s;
  }
  .kanban-icon-btn:hover{background:var(--card); color:var(--text)}
  .kanban-icon-btn svg{width:16px; height:16px}
  .kanban-list-menu{
    position:absolute; right:0; top:2.5rem; z-index:30; width:11.5rem;
    background:var(--panel); border:1px solid var(--border-card); border-radius:.75rem;
    box-shadow:var(--shadow-lg); padding:.375rem;
  }
  .kanban-list-menu button{
    width:100%; min-height:36px; text-align:left; padding:.375rem .625rem;
    border-radius:.5rem; font-size:.75rem; color:var(--text-2);
  }
  .kanban-list-menu button:hover{background:var(--card)}
  .kanban-list-menu button.is-warn{color:#fbbf24}
  .kanban-list-menu button.is-danger{color:#fb7185; font-weight:600}
  .kanban-list-menu button.is-danger:hover{background:rgba(136,19,55,.35)}

  .kanban-cards-list{
    flex:1 1 auto; min-height:0; overflow-y:auto; overflow-x:hidden;
    padding:.25rem .55rem .4rem .65rem;
    display:flex; flex-direction:column; gap:.55rem;
    scrollbar-width:thin; scrollbar-color:rgba(71,85,105,.75) transparent;
  }
  .kanban-cards-list::-webkit-scrollbar{width:6px}
  .kanban-cards-list::-webkit-scrollbar-track{background:transparent}
  .kanban-cards-list::-webkit-scrollbar-thumb{background:rgba(71,85,105,.75); border-radius:9999px}
  .kanban-cards-list::-webkit-scrollbar-thumb:hover{background:rgba(100,116,139,.9)}
  .kanban-column-footer{flex-shrink:0; padding:.45rem .65rem .65rem}

  /* Cartão */
  .kanban-card{
    position:relative; flex-shrink:0; border-radius:.85rem;
    background:var(--card); border:1px solid var(--border-card);
    box-shadow:0 2px 6px rgba(0,0,0,.28); cursor:pointer; overflow:hidden;
    transition:border-color .15s,box-shadow .15s; touch-action:pan-y;
  }
  .kanban-card:hover{border-color:var(--brand); box-shadow:0 4px 12px rgba(79,70,229,.18)}
  .kanban-card-cover{height:6px; width:100%}
  .kanban-card-body{padding:.7rem .75rem}
  /* Capa com imagem: preenche o cartão inteiro, texto por cima do véu */
  .kanban-card.has-cover-image{background:#020617}
  .kanban-card.has-cover-image::before{
    content:""; position:absolute; inset:0;
    background-image:var(--kb-cover-image);
    background-size:cover; background-position:center;
  }
  .kanban-card.has-cover-image::after{
    content:""; position:absolute; inset:0;
    background:linear-gradient(180deg,rgba(2,6,23,.38) 0%,rgba(2,6,23,.55) 55%,rgba(2,6,23,.82) 100%);
  }
  .kanban-card.has-cover-image .kanban-card-body{
    position:relative; z-index:1; min-height:108px;
    display:flex; flex-direction:column; justify-content:flex-end;
  }
  .kanban-card.has-cover-image .kanban-card-title{color:#fff; text-shadow:0 1px 8px rgba(0,0,0,.65)}
  .kanban-card.has-cover-image .kanban-label-pill{backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px); box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
  .kanban-card.has-cover-image .kanban-meta-chip{background:rgba(2,6,23,.62); color:#e2e8f0; backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px)}
  .kanban-card.has-cover-image .kanban-prio-high,.kanban-card.has-cover-image .kanban-due-overdue{color:#fecdd3}
  .kanban-card.has-cover-image .kanban-prio-medium,.kanban-card.has-cover-image .kanban-due-soon{color:#fde68a}
  .kanban-card.has-cover-image .kanban-prio-low{color:#bae6fd}
  .kanban-card.has-cover-image .kanban-due-done{color:#bbf7d0}
  .kanban-card.has-cover-image .kanban-ref-chip{color:#c7d2fe}
  .kanban-card-labels{display:flex; flex-wrap:wrap; gap:.25rem; margin-bottom:.375rem}
  .kanban-label-pill{
    display:inline-flex; align-items:center; padding:.12rem .5rem; border-radius:9999px;
    font-size:10px; font-weight:700; line-height:1.3;
  }
  .kanban-card-title{font-size:.875rem; font-weight:600; color:var(--text); line-height:1.35; overflow-wrap:anywhere}
  .kanban-card-meta{display:flex; flex-wrap:wrap; align-items:center; gap:.375rem; margin-top:.5rem; font-size:11px}
  .kanban-meta-chip{
    display:inline-flex; align-items:center; gap:.25rem; padding:.12rem .45rem;
    border-radius:.45rem; font-weight:600; line-height:1.25; min-height:20px;
  }
  .kanban-meta-chip svg{width:12px; height:12px; flex-shrink:0}
  .kanban-meta-neutral{background:var(--panel-soft); color:var(--text-3)}
  .kanban-prio-high{background:rgba(190,18,60,.24); color:#fda4af}
  .kanban-prio-medium{background:rgba(180,83,9,.24); color:#fcd34d}
  .kanban-prio-low{background:rgba(3,105,161,.24); color:#7dd3fc}
  .kanban-due-overdue{background:rgba(190,18,60,.24); color:#fda4af}
  .kanban-due-soon{background:rgba(180,83,9,.24); color:#fcd34d}
  .kanban-due-normal{background:var(--panel-soft); color:var(--text-2)}
  .kanban-due-done{background:rgba(21,128,61,.26); color:#86efac}
  .kanban-ref-chip{
    background:var(--brand-soft); color:var(--brand-text);
    border:1px solid rgba(129,140,248,.35); font-size:11px;
  }
  .kanban-ref-chip:hover{background:rgba(67,56,202,.4)}
  .kanban-ref-chip span{white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:140px}

  /* Agrupamento de cartões: arrastar um cartão sobre outro torna o
     arrastado o pai (em destaque) e o alvo um filho, mostrado abaixo
     dele ao expandir pela setinha da barra inferior do pai. */
  .kanban-group{position:relative; flex-shrink:0; border-radius:.85rem}
  .kanban-group.is-group-target{outline:2px dashed var(--brand); outline-offset:3px}
  .kanban-card.is-group-parent{
    border-color:var(--brand-border);
    background:linear-gradient(180deg,#243154,var(--card) 72%);
  }
  .kanban-card.is-group-parent .kanban-card-title{font-weight:700}
  .kanban-card.is-group-parent .kanban-card-body{padding-bottom:.55rem}
  /* Colapsado, camadas atrás da base sugerem a pilha de cartões */
  .kanban-group.is-collapsed .kanban-card.is-group-parent{
    box-shadow:0 4px 0 -1px #22304e,0 8px 0 -3px #182440,0 6px 14px rgba(0,0,0,.32);
  }
  .kanban-group.is-just-formed .kanban-card.is-group-parent{animation:kb-group-pulse .55s ease}
  @keyframes kb-group-pulse{
    0%{box-shadow:0 0 0 0 rgba(99,102,241,.65)}
    100%{box-shadow:0 0 0 12px rgba(99,102,241,0)}
  }
  /* Barra da setinha: único controle extra do pai; o resto do cartão
     continua clicável e abre o modal normal. */
  .kanban-group-toggle{
    position:relative; z-index:1; width:100%; min-height:34px;
    display:flex; align-items:center; justify-content:space-between; gap:.5rem;
    padding:.35rem .75rem; border-top:1px solid rgba(129,140,248,.28);
    background:rgba(67,56,202,.2); color:var(--brand-text);
    font-size:11px; font-weight:700; text-align:left;
    transition:background .15s,color .15s;
  }
  .kanban-group-toggle:hover{background:rgba(67,56,202,.34); color:#c7d2fe}
  .kanban-group-toggle-label{display:inline-flex; align-items:center; gap:.4rem; min-width:0}
  .kanban-group-toggle-label svg{width:13px; height:13px; flex-shrink:0}
  .kanban-group-chevron{
    width:22px; height:22px; flex-shrink:0; border-radius:9999px;
    display:inline-flex; align-items:center; justify-content:center;
    background:rgba(99,102,241,.28); color:#c7d2fe;
  }
  .kanban-group-chevron svg{width:13px; height:13px; transition:transform .35s cubic-bezier(.22,1,.36,1)}
  .kanban-group.is-expanded .kanban-group-chevron svg{transform:rotate(180deg)}
  .kanban-card.has-cover-image .kanban-group-toggle{
    background:rgba(2,6,23,.58); border-top-color:rgba(255,255,255,.16); color:#c7d2fe;
    backdrop-filter:blur(4px); -webkit-backdrop-filter:blur(4px);
  }
  /* Filhos: recuados, ligados ao pai por uma linha vertical.
     A altura anima com grid-template-rows 0fr↔1fr. */
  .kanban-group-children{
    display:grid; grid-template-rows:1fr; opacity:1; visibility:visible;
    transition:grid-template-rows .38s cubic-bezier(.22,1,.36,1),opacity .28s ease,visibility 0s;
  }
  .kanban-group.is-collapsed .kanban-group-children{
    grid-template-rows:0fr; opacity:0; visibility:hidden;
    transition:grid-template-rows .38s cubic-bezier(.22,1,.36,1),opacity .22s ease,visibility 0s linear .38s;
  }
  .kanban-group-children-inner{min-height:0; overflow:hidden}
  .kanban-group-children-pad{
    position:relative; display:flex; flex-direction:column; gap:.45rem;
    padding:.5rem 0 .15rem 1.05rem;
    transform:translateY(0); transition:transform .38s cubic-bezier(.22,1,.36,1);
  }
  .kanban-group.is-collapsed .kanban-group-children-pad{transform:translateY(-6px)}
  .kanban-group-children-pad::before{
    content:""; position:absolute; left:.42rem; top:.1rem; bottom:.9rem;
    width:2px; border-radius:9999px; background:rgba(129,140,248,.35);
  }
  .kanban-card.is-group-child{background:#1a2740; border-color:#2b3a55}
  .kanban-card.is-group-child .kanban-card-title{font-size:.84rem}
  .kanban-card.is-group-child .kanban-card-body{padding:.6rem .7rem}
  .kanban-card.is-just-added{animation:kb-child-in .45s cubic-bezier(.22,1,.36,1)}
  @keyframes kb-child-in{from{opacity:0; transform:translateY(-8px) scale(.98)} to{opacity:1; transform:none}}
  /* Seleção específica ao pairar sobre o cartão-alvo do agrupamento */
  .kanban-group-drop-chip{
    position:absolute; top:.5rem; left:50%; z-index:3; pointer-events:none;
    display:inline-flex; align-items:center; gap:.3rem; white-space:nowrap;
    padding:.28rem .6rem; border-radius:9999px;
    background:var(--brand-hover); color:#fff; font-size:11px; font-weight:700;
    box-shadow:0 6px 16px rgba(0,0,0,.45);
    opacity:0; transform:translate(-50%,-5px) scale(.92);
    transition:opacity .16s ease,transform .2s cubic-bezier(.34,1.56,.64,1);
  }
  .kanban-group-drop-chip svg{width:12px; height:12px}
  .kanban-card.is-group-target{
    border-color:var(--brand);
    box-shadow:0 0 0 2px var(--brand),inset 0 0 0 1px rgba(165,180,252,.55),0 10px 24px rgba(79,70,229,.35);
  }
  .kanban-card.is-group-target .kanban-group-drop-chip{opacity:1; transform:translate(-50%,0) scale(1)}

  /* Compositores inline (novo cartão / nova lista) */
  .kanban-composer{display:flex; flex-direction:column; gap:.5rem}
  .kanban-composer textarea,.kanban-composer input{
    width:100%; border-radius:.75rem; border:1px solid var(--border-card);
    background:#020617; padding:.625rem; font-size:.8rem; color:var(--text);
    outline:none; resize:none;
  }
  .kanban-composer textarea:focus,.kanban-composer input:focus{
    border-color:var(--brand); box-shadow:0 0 0 2px rgba(99,102,241,.35);
  }
  .kanban-composer-actions{display:flex; align-items:center; gap:.375rem}
  .kanban-add-card-btn{
    width:100%; min-height:36px; display:flex; align-items:center; gap:.375rem;
    padding:.375rem .625rem; border-radius:.75rem; font-size:.75rem; font-weight:500;
    color:var(--text-2); transition:background .15s;
  }
  .kanban-add-card-btn:hover{background:var(--card)}
  .kanban-add-card-btn svg{width:14px; height:14px}
  /* No fim do quadro, também só o símbolo de mais: quadrado tracejado */
  .kanban-add-list-btn{
    flex:0 0 48px; width:48px; min-height:48px; padding:0; border-radius:1rem;
    border:1.5px dashed var(--border-card); background:rgba(15,23,42,.5); color:var(--text-3);
    display:inline-flex; align-items:center; justify-content:center;
    transition:border-color .15s,color .15s,background .15s;
  }
  .kanban-add-list-btn:hover{border-color:var(--brand); color:var(--brand-text); background:var(--panel-soft)}
  .kanban-add-list-btn svg{width:18px; height:18px}
  .kanban-new-list-box{padding:.625rem}

  /* Arrastar e soltar */
  .kanban-drag-ghost{
    position:fixed; pointer-events:none; z-index:80;
    transform:rotate(1.5deg) scale(1.01);
    box-shadow:0 18px 36px rgba(0,0,0,.45); opacity:.94;
    transition:transform .18s ease,opacity .18s ease;
  }
  /* Sobre o alvo de agrupamento, o fantasma endireita e encolhe um
     pouco, como quem vai pousar em cima do outro cartão. */
  .kanban-drag-ghost.is-grouping{transform:rotate(0deg) scale(.96); opacity:.8}
  .kanban-drop-placeholder{
    border-radius:.85rem; border:2px dashed var(--brand);
    background:rgba(99,102,241,.1); flex-shrink:0;
    transition:opacity .15s ease;
  }
  /* No modo agrupar o espaço reservado fica, só invisível: esconder de
     verdade deslocaria o alvo e faria a seleção piscar. */
  .kanban-drop-placeholder.is-drop-hidden{opacity:0}
  .kanban-list-drop-placeholder{
    flex:0 0 296px; border-radius:1rem; border:2px dashed var(--brand);
    background:rgba(99,102,241,.1);
  }
  body.kanban-dragging-active{user-select:none; -webkit-user-select:none; cursor:grabbing}

  /* Botões flutuantes do canto inferior direito — mesmo empilhamento da
     Lousa (js/board-editor.js): coluna centrada com gap de 8px ancorada em
     bottom-4/right-4, tela cheia (36px) acima e configurações (48px) embaixo,
     na posição que era do botão de tela cheia do Quadro. */
  .kanban-fab-stack{
    position:absolute; z-index:30; right:1rem;
    bottom:calc(1rem + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    display:flex; flex-direction:column; align-items:center; gap:.5rem;
  }
  /* Tela cheia: .board-fullscreen-btn do styles.css (valores html.dark) */
  .board-fullscreen-btn{
    width:36px; height:36px; min-height:36px; flex-shrink:0;
    border-radius:9999px; display:inline-flex; align-items:center; justify-content:center;
    background:rgba(15,23,42,.38); border:1px solid rgba(71,85,105,.5); color:var(--text-2);
    backdrop-filter:blur(6px); -webkit-backdrop-filter:blur(6px);
    box-shadow:0 2px 10px rgba(0,0,0,.28);
    transition:background-color .16s ease,color .16s ease,border-color .16s ease,transform .14s ease;
  }
  .board-fullscreen-btn:hover{
    background:rgba(30,41,59,.88); color:var(--text); border-color:rgba(129,140,248,.55);
  }
  .board-fullscreen-btn:active{transform:scale(.94)}
  .board-fullscreen-btn svg{width:16px; height:16px}
  /* Configurações gerais: mesmo design do #board-settings-fab da Lousa
     (w-12 h-12 rounded-full bg-brand-600 hover:bg-brand-700 text-white
     shadow-xl border-2 dark:border-slate-800, ícone de 20px, active:scale-95) */
  .board-settings-fab{
    position:relative; width:48px; height:48px; min-height:48px; flex-shrink:0;
    border-radius:9999px; display:flex; align-items:center; justify-content:center;
    background:var(--brand-hover); color:#fff;
    border:2px solid var(--card);
    box-shadow:0 20px 25px -5px rgba(0,0,0,.35),0 8px 10px -6px rgba(0,0,0,.35);
    transition:transform .15s ease,background-color .15s ease;
  }
  .board-settings-fab:hover{background:var(--brand-border)}
  .board-settings-fab:active{transform:scale(.95)}
  .board-settings-fab svg{width:20px; height:20px}

  /* Janela flutuante de configurações — mesmo padrão do
     #board-settings-popover da Lousa: right-4, bottom 7.25rem (8px acima do
     botão de tela cheia), w-72/sm:w-80, vidro escuro, sombra 2xl. */
  .kanban-settings-popover{
    position:absolute; right:1rem; z-index:40;
    bottom:calc(7.25rem + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    width:18rem; max-width:calc(100% - 2rem);
    border-radius:1rem; overflow:hidden;
    background:rgba(15,23,42,.95); backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
    border:1px solid var(--border-card);
    box-shadow:0 25px 50px -12px rgba(0,0,0,.6);
    touch-action:pan-y; overscroll-behavior:contain;
  }
  @media (min-width:640px){ .kanban-settings-popover{width:20rem} }
  .kanban-settings-head{
    padding:.75rem 1rem; border-bottom:1px solid rgba(30,41,59,.8);
    display:flex; align-items:center; justify-content:space-between; gap:.75rem;
  }
  .kanban-settings-title{font-size:.75rem; font-weight:700; color:#fff}
  .kanban-settings-subtitle{font-size:11px; color:var(--text-3); margin-top:1px}
  .kanban-settings-close{
    padding:.25rem; border-radius:.5rem; color:var(--text-3); flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center;
    transition:background .15s,color .15s;
  }
  .kanban-settings-close:hover{color:var(--text); background:var(--card)}
  .kanban-settings-close svg{width:16px; height:16px}
  .kanban-settings-body{
    padding:.875rem; display:flex; flex-direction:column; gap:.75rem;
    max-height:70vh; overflow-y:auto;
  }
  .kanban-settings-row{
    display:flex; align-items:center; justify-content:space-between; gap:.75rem;
    padding:.625rem; border-radius:.75rem;
    background:rgba(30,41,59,.6); border:1px solid rgba(51,65,85,.7);
  }
  .kanban-settings-row-text{min-width:0}
  .kanban-settings-row-title{font-size:.75rem; font-weight:600; color:var(--text)}
  .kanban-settings-row-desc{font-size:11px; color:var(--text-3); line-height:1.35; margin-top:1px}
  .kanban-settings-action{flex-shrink:0}
  /* Interruptor do painel da Lousa: h-5 w-9, botão de 16px que anda 16px */
  .kanban-switch{
    position:relative; display:inline-flex; flex-shrink:0; cursor:pointer;
    width:36px; height:20px; min-height:20px; padding:0;
    border-radius:9999px; border:2px solid transparent;
    background:var(--border-card); transition:background-color .2s ease;
  }
  .kanban-switch.is-on{background:var(--brand-hover)}
  .kanban-switch-knob{
    pointer-events:none; display:inline-block; width:16px; height:16px;
    border-radius:9999px; background:#fff;
    box-shadow:0 1px 3px rgba(0,0,0,.35);
    transform:translateX(0); transition:transform .2s ease;
  }
  .kanban-switch.is-on .kanban-switch-knob{transform:translateX(16px)}

  /* Paleta de capas e etiquetas (styles.css) */
  .kb-bg-indigo{background-color:#6366f1; border-color:#4f46e5}
  .kb-bg-sky{background-color:#0ea5e9; border-color:#0284c7}
  .kb-bg-emerald{background-color:#10b981; border-color:#059669}
  .kb-bg-amber{background-color:#f59e0b; border-color:#d97706}
  .kb-bg-rose{background-color:#f43f5e; border-color:#e11d48}
  .kb-bg-purple{background-color:#a855f7; border-color:#9333ea}
  .kb-bg-slate{background-color:#64748b; border-color:#475569}
  .kb-pill-indigo{background-color:rgba(79,70,229,.28); color:#c7d2fe}
  .kb-pill-sky{background-color:rgba(2,132,199,.28); color:#bae6fd}
  .kb-pill-emerald{background-color:rgba(5,150,105,.28); color:#a7f3d0}
  .kb-pill-amber{background-color:rgba(217,119,6,.28); color:#fde68a}
  .kb-pill-rose{background-color:rgba(225,29,72,.28); color:#fecdd3}
  .kb-pill-purple{background-color:rgba(147,51,234,.28); color:#e9d5ff}
  .kb-pill-slate{background-color:rgba(71,85,105,.4); color:#cbd5e1}

  /* ======================= 1. CSS — MODAIS E AVISOS ======================= */
  .modal-backdrop{
    position:fixed; inset:0; z-index:50; display:none; align-items:center; justify-content:center;
    padding:1rem; background:rgba(2,6,23,.65); backdrop-filter:blur(4px);
  }
  .modal-backdrop.open{display:flex}
  .modal-backdrop.is-confirm{z-index:60}
  .modal-box{
    background:var(--panel); border:1px solid var(--border); border-radius:1rem;
    box-shadow:var(--shadow-lg); width:100%; max-width:48rem; overflow:hidden;
    display:flex; flex-direction:column; max-height:90dvh;
  }
  .modal-box.is-small{max-width:24rem; padding:1.25rem; gap:1rem}
  .modal-head{
    padding:1rem 1.25rem; border-bottom:1px solid var(--border);
    display:flex; align-items:flex-start; justify-content:space-between; gap:.75rem; flex-shrink:0;
  }
  .modal-head h2{margin:0; font-size:1.05rem; font-weight:700}
  .modal-head p{margin:.25rem 0 0; font-size:.75rem; color:var(--text-3); line-height:1.45}
  .modal-body{padding:1.25rem; overflow-y:auto; display:flex; flex-direction:column; gap:1rem; flex:1}
  .modal-foot{
    padding:.875rem 1.25rem; border-top:1px solid var(--border); background:rgba(15,23,42,.5);
    display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:.5rem; flex-shrink:0;
  }
  .modal-foot-group{display:flex; align-items:center; gap:.5rem; flex-wrap:wrap}
  .modal-foot-group.end{margin-left:auto}
  .confirm-title{margin:0; font-size:1rem; font-weight:700}
  .confirm-text{margin:0; font-size:.8rem; color:var(--text-3); line-height:1.55}
  .confirm-actions{display:flex; justify-content:flex-end; gap:.5rem}

  .form-label{
    display:block; font-size:.72rem; font-weight:700; text-transform:uppercase;
    letter-spacing:.06em; color:var(--text-3); margin-bottom:.375rem;
  }
  .form-field{
    width:100%; min-height:40px; padding:.5rem .875rem; border-radius:.75rem;
    border:1px solid var(--border); background:#020617; font-size:.875rem;
    color:var(--text); outline:none;
  }
  .form-field:focus{border-color:var(--brand); box-shadow:0 0 0 2px rgba(99,102,241,.35)}
  .form-field.is-title{font-weight:600}
  .form-row{display:flex; gap:.5rem}
  .form-row .grow{flex:1; min-width:0}
  .form-box{
    display:flex; flex-direction:column; gap:.5rem; padding:.875rem; border-radius:.75rem;
    border:1px solid var(--border); background:rgba(2,6,23,.5);
  }
  .form-box .form-label{margin-bottom:0}

  .btn{
    min-height:38px; display:inline-flex; align-items:center; justify-content:center; gap:.375rem;
    padding:.5rem .875rem; border-radius:.75rem; font-size:.75rem; font-weight:600;
    background:var(--card); color:var(--text-2); border:1px solid transparent;
    transition:background .15s,color .15s; white-space:nowrap;
  }
  .btn:hover{background:var(--border-card); color:var(--text)}
  .btn.is-primary{background:var(--brand-hover); color:#fff; box-shadow:var(--shadow); padding-left:1rem; padding-right:1rem}
  .btn.is-primary:hover{background:var(--brand)}
  .btn.is-ghost{background:none; color:var(--text-2)}
  .btn.is-ghost:hover{background:var(--card)}
  .btn.is-danger-ghost{background:none; color:#fb7185}
  .btn.is-danger-ghost:hover{background:rgba(136,19,55,.35)}
  .btn.is-danger{background:#e11d48; color:#fff}
  .btn.is-danger:hover{background:#be123c}
  .btn.is-ref{background:var(--brand-soft); color:var(--brand-text); border-color:rgba(129,140,248,.35)}
  .btn.is-ref:hover{background:rgba(67,56,202,.4)}

  /* Seletor de capa do cartão */
  /* padding-top dá respiro para o botãozinho de apagar (badge acima da cor) */
  .kanban-cover-picker{display:flex; flex-wrap:wrap; align-items:center; gap:.5rem; padding-top:.5rem}
  .kanban-cover-btn{
    width:36px; height:36px; min-height:36px; border-radius:.55rem;
    border:2px solid var(--border-card); color:var(--text-3);
    font-weight:700; font-size:.85rem; display:inline-flex; align-items:center; justify-content:center;
    transition:transform .12s,box-shadow .12s;
    /* Segurar a cor não pode selecionar texto nem abrir o menu do toque longo */
    -webkit-touch-callout:none; -webkit-user-select:none; user-select:none;
    touch-action:manipulation;
  }
  /* Cor predefinida + botãozinho "×" de apagar, que só aparece ao
     apertar e segurar na cor (estado .is-armed, com balanço sutil). */
  .kanban-cover-swatch-wrap{
    position:relative; display:inline-flex; flex-shrink:0; width:36px; height:36px;
  }
  /* Balanço curto ao armar (não infinito, para o "×" ficar parado
     e fácil de tocar). */
  .kanban-cover-swatch-wrap.is-armed{
    z-index:2; animation:kb-cover-wiggle .28s ease-in-out 4 alternate;
  }
  @keyframes kb-cover-wiggle{from{transform:rotate(-1.4deg)} to{transform:rotate(1.4deg)}}
  .kanban-cover-delete{
    position:absolute; top:-8px; right:-8px; z-index:3;
    width:20px; height:20px; min-height:20px; padding:0; border-radius:9999px;
    display:inline-flex; align-items:center; justify-content:center;
    background:#e11d48; color:#fff; border:2px solid var(--panel);
    box-shadow:0 2px 8px rgba(0,0,0,.45);
    opacity:0; visibility:hidden; pointer-events:none; transform:scale(.4);
    transition:opacity .16s ease,transform .22s cubic-bezier(.34,1.56,.64,1),
      visibility 0s linear .22s,background .15s;
  }
  /* Área de toque maior que o desenho do botãozinho */
  .kanban-cover-delete::after{content:""; position:absolute; inset:-7px; border-radius:9999px}
  .kanban-cover-delete svg{width:11px; height:11px}
  .kanban-cover-delete:hover{background:#be123c}
  .kanban-cover-swatch-wrap.is-armed .kanban-cover-delete{
    opacity:1; visibility:visible; pointer-events:auto; transform:scale(1);
    transition:opacity .16s ease,transform .22s cubic-bezier(.34,1.56,.64,1),background .15s;
  }
  .kanban-cover-swatch-wrap.is-deleting{pointer-events:none}
  .kanban-cover-btn.is-active{transform:scale(1.08); box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--brand)}
  /* Só o botão "sem capa" (×) tem fundo neutro; os demais usam .kb-bg-* */
  .kanban-cover-btn:not([class*="kb-bg-"]){background:var(--panel-soft)}
  /* Botão de imagem da capa: mesmo tamanho/formato dos botões de cor,
     mas quem é o botão é o próprio input[type=file], VISÍVEL e
     renderizado (opacity:1, sem display/visibility escondidos, sem
     <label> e sem clique programático). As tentativas anteriores —
     label apontando para input escondido e input com opacity:0 sobre
     um desenho — deixavam o controle invisível, e webview móvel pode
     recusar abrir o seletor do aparelho para controle que não está
     visível na tela. Aqui o ícone é o fundo do próprio input e o
     botão nativo dele (::file-selector-button) ocupa a área toda,
     transparente mas presente: o toque cai num controle nativo
     visível, que é o caminho que o sistema aceita. */
  .kanban-cover-file-input{
    flex-shrink:0; width:36px; height:36px; min-height:36px;
    margin:0; padding:0; overflow:hidden; cursor:pointer;
    border:2px solid var(--border-card); border-radius:.55rem;
    background-color:var(--panel-soft);
    background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' stroke='%2394a3b8' stroke-width='1.8' viewBox='0 0 24 24'%3E%3Crect x='3' y='5' width='18' height='14' rx='2'/%3E%3Ccircle cx='8.5' cy='10' r='1.5'/%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' d='M21 15l-5-5L5 21'/%3E%3C/svg%3E");
    background-repeat:no-repeat; background-position:center; background-size:18px 18px;
    color:transparent; font-size:0; line-height:0;
    -webkit-tap-highlight-color:transparent; touch-action:manipulation;
    transition:border-color .12s,box-shadow .12s,transform .12s;
  }
  /* Botão nativo do input cobrindo a área toda (sem texto visível) */
  .kanban-cover-file-input::file-selector-button{
    width:100%; height:100%; margin:0; padding:0; border:0;
    background:transparent; color:transparent;
    font-size:0; line-height:0; cursor:pointer;
  }
  .kanban-cover-file-input:hover{border-color:var(--brand)}
  .kanban-cover-file-input:focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  /* Com imagem aplicada, o fundo do input vira a prévia da capa */
  .kanban-cover-file-input.has-image{background-size:cover}
  .kanban-cover-file-input.is-active{
    transform:scale(1.08);
    box-shadow:0 0 0 2px var(--panel),0 0 0 4px var(--brand);
  }
  .kanban-cover-remove{
    min-height:36px; padding:.375rem .5rem; border-radius:.55rem;
    font-size:.75rem; font-weight:600; color:#fda4af;
  }
  .kanban-cover-remove:hover{background:rgba(136,19,55,.35); color:#fecdd3}
  /* Botão "+" de cor personalizada: mesmo tamanho/formato dos demais,
     com anel arco-íris indicando "qualquer cor". Quando a cor escolhida
     está aplicada, o fundo vira a própria cor (style inline). */
  .kanban-cover-btn.is-custom{
    color:var(--text); border:3px solid transparent;
    background:
      linear-gradient(var(--panel-soft),var(--panel-soft)) padding-box,
      conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box;
  }
  .kanban-cover-btn.is-custom:hover{filter:brightness(1.25)}
  .kanban-cover-btn.is-custom svg{width:16px; height:16px; flex-shrink:0; filter:drop-shadow(0 1px 3px rgba(0,0,0,.6))}

  /* Janelinha do seletor de cor personalizada (popover sobre o modal) */
  .kb-color-popover{
    position:fixed; z-index:65; width:min(272px,calc(100vw - 16px));
    padding:.875rem; border-radius:1rem;
    background:rgba(19,30,51,.97); backdrop-filter:blur(12px); -webkit-backdrop-filter:blur(12px);
    border:1px solid var(--border-card); box-shadow:var(--shadow-lg);
    display:flex; flex-direction:column; gap:.75rem;
    animation:kb-color-in .16s ease;
  }
  @keyframes kb-color-in{from{opacity:0; transform:translateY(4px)} to{opacity:1; transform:none}}
  .kb-color-head{display:flex; align-items:center; justify-content:space-between; gap:.5rem}
  .kb-color-title{font-size:.8rem; font-weight:700; color:var(--text)}
  .kb-color-close{
    padding:.25rem; border-radius:.5rem; color:var(--text-3); flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center;
    transition:background .15s,color .15s;
  }
  .kb-color-close:hover{color:var(--text); background:var(--card)}
  .kb-color-close svg{width:16px; height:16px}
  /* Quadrado saturação × brilho (fundo pintado pelo JS conforme o matiz) */
  .kb-color-sv{
    position:relative; height:160px; border-radius:.75rem;
    border:1px solid var(--border-card); cursor:crosshair; touch-action:none;
  }
  .kb-color-thumb{
    position:absolute; width:16px; height:16px; border-radius:9999px;
    border:2px solid #fff; box-shadow:0 1px 5px rgba(0,0,0,.55),inset 0 0 0 1px rgba(0,0,0,.25);
    transform:translate(-50%,-50%); pointer-events:none;
  }
  /* Faixa de matiz (hue) */
  .kb-color-hue{
    position:relative; height:16px; border-radius:9999px; cursor:pointer; touch-action:none;
    border:1px solid var(--border-card);
    background:linear-gradient(to right,#f00 0%,#ff0 17%,#0f0 33%,#0ff 50%,#00f 67%,#f0f 83%,#f00 100%);
  }
  .kb-color-hue .kb-color-thumb{width:18px; height:18px; top:50%}
  .kb-color-fields{display:flex; flex-direction:column; gap:.5rem}
  .kb-color-hex-row{display:flex; align-items:flex-end; gap:.5rem}
  .kb-color-preview{
    width:38px; height:38px; min-height:38px; flex-shrink:0; border-radius:.6rem;
    border:1px solid var(--border-card); box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);
  }
  .kb-color-field{display:flex; flex-direction:column; gap:.25rem; min-width:0}
  .kb-color-field.grow{flex:1}
  .kb-color-field label{
    font-size:10px; font-weight:700; text-transform:uppercase;
    letter-spacing:.06em; color:var(--text-3);
  }
  .kb-color-field input{
    width:100%; min-height:38px; padding:.375rem .5rem; border-radius:.6rem;
    border:1px solid var(--border); background:#020617; color:var(--text);
    font-family:"JetBrains Mono",monospace; font-size:.8rem; outline:none;
  }
  .kb-color-field input:focus{border-color:var(--brand); box-shadow:0 0 0 2px rgba(99,102,241,.35)}
  .kb-color-field input.is-invalid{border-color:#e11d48; box-shadow:0 0 0 2px rgba(225,29,72,.3)}
  .kb-color-rgb-row{display:grid; grid-template-columns:1fr 1fr 1fr; gap:.5rem}
  .kb-color-rgb-row input{text-align:center}
  .kb-color-foot{display:flex; justify-content:flex-end; gap:.5rem}

  /* Etiquetas no modal */
  .kanban-labels-head{display:flex; align-items:center; gap:.375rem}
  .kanban-labels-head .form-label{margin-bottom:0}
  /* Botãozinho ao lado de "Etiquetas": expande/recolhe a criação de
     nova etiqueta (nome, cor e Criar), colapsada por padrão. O "+"
     gira 45° e vira "×" quando aberta. */
  .kanban-new-label-toggle{
    width:28px; height:28px; min-height:28px; flex-shrink:0; border-radius:.5rem;
    display:inline-flex; align-items:center; justify-content:center;
    background:var(--panel); border:1px solid var(--border-card); color:var(--text-3);
    transition:background .15s,color .15s,border-color .15s;
  }
  .kanban-new-label-toggle:hover{background:var(--card); color:var(--text); border-color:var(--brand)}
  .kanban-new-label-toggle svg{width:14px; height:14px; transition:transform .3s cubic-bezier(.22,1,.36,1)}
  .kanban-new-label-toggle.is-expanded{
    background:var(--brand-soft); border-color:var(--brand-border); color:var(--brand-text);
  }
  .kanban-new-label-toggle.is-expanded svg{transform:rotate(45deg)}
  /* Altura anima com grid-template-rows 0fr↔1fr, como os filhos do
     agrupamento; colapsado fica invisível e fora da tabulação. */
  .kanban-new-label-wrap{
    display:grid; grid-template-rows:1fr; opacity:1; visibility:visible; margin-top:0;
    transition:grid-template-rows .34s cubic-bezier(.22,1,.36,1),margin-top .34s cubic-bezier(.22,1,.36,1),opacity .24s ease,visibility 0s;
  }
  .kanban-new-label-wrap.is-collapsed{
    /* margin negativa cancela o gap do .form-box, sem sobrar respiro */
    grid-template-rows:0fr; opacity:0; visibility:hidden; margin-top:-.5rem;
    transition:grid-template-rows .34s cubic-bezier(.22,1,.36,1),margin-top .34s cubic-bezier(.22,1,.36,1),opacity .18s ease,visibility 0s linear .34s;
  }
  .kanban-new-label-inner{min-height:0; overflow:hidden}
  @media (prefers-reduced-motion:reduce){
    .kanban-new-label-wrap,.kanban-new-label-toggle svg{transition:none}
  }
  .kanban-labels-picker{display:flex; flex-wrap:wrap; align-items:center; gap:.375rem}
  .kanban-labels-empty{font-size:.75rem; color:var(--text-3)}
  .kanban-label-toggle{
    display:inline-flex; align-items:stretch; border-radius:.75rem; overflow:hidden;
    border:1px solid var(--border-card);
  }
  .kanban-label-toggle.is-active{border-color:var(--brand); box-shadow:0 0 0 1px var(--brand)}
  .kanban-label-toggle-main{
    min-height:36px; padding:.25rem .625rem; font-size:.75rem; font-weight:600;
    display:inline-flex; align-items:center; gap:.375rem;
  }
  .kanban-label-toggle-del{
    min-width:32px; min-height:36px; padding:.25rem .375rem; font-size:13px;
    background:var(--panel); color:var(--text-3); transition:color .15s;
  }
  .kanban-label-toggle-del:hover{color:#fb7185}
  .kanban-new-label{
    display:flex; flex-wrap:wrap; align-items:center; gap:.5rem;
    padding-top:.5rem; border-top:1px solid var(--border);
  }
  .kanban-new-label input{
    flex:1; min-width:140px; min-height:38px; padding:.375rem .75rem; border-radius:.75rem;
    border:1px solid var(--border); background:var(--panel); font-size:.75rem; outline:none;
  }
  .kanban-new-label input:focus{border-color:var(--brand)}
  /* Cor da nova etiqueta: mesmo botão "+" de cor personalizada da capa
     (anel arco-íris), com o miolo pintado da cor escolhida; abre o
     mesmo seletor (quadrado, faixa de matiz, HEX e RGB). */
  .kanban-new-label-color-btn{
    width:38px; height:38px; min-height:38px; flex-shrink:0;
    border-radius:.75rem;
  }

  /* Descrição (Markdown + LaTeX): preview e editor */
  .desc-head{display:flex; align-items:center; justify-content:space-between; gap:.5rem; margin-bottom:.375rem}
  .desc-head-left{display:flex; align-items:center; gap:.375rem}
  .desc-head .form-label{margin-bottom:0}
  .desc-collapse-btn{
    width:32px; height:32px; min-height:32px; border-radius:.5rem;
    display:inline-flex; align-items:center; justify-content:center; color:var(--text-3);
  }
  .desc-collapse-btn:hover{background:var(--card); color:var(--text)}
  .desc-collapse-btn svg{width:14px; height:14px; transition:transform .15s}
  .desc-collapse-btn svg.is-collapsed{transform:rotate(-90deg)}
  .desc-hint{font-size:11px; color:var(--text-4)}
  .desc-preview{
    min-height:112px; padding:.875rem; border-radius:.75rem;
    border:1px solid var(--border); background:rgba(2,6,23,.5);
    font-size:.875rem; color:var(--text-2); line-height:1.6; cursor:text; user-select:text;
    overflow-wrap:anywhere;
  }
  .desc-preview .is-empty{font-size:.75rem; color:var(--text-3); font-style:italic}
  .desc-preview p{margin:0 0 .6em}
  .desc-preview p:last-child{margin-bottom:0}
  .desc-preview h1,.desc-preview h2,.desc-preview h3{margin:.7em 0 .35em; color:var(--text); line-height:1.3}
  .desc-preview h1{font-size:1.15rem} .desc-preview h2{font-size:1.02rem} .desc-preview h3{font-size:.92rem}
  .desc-preview ul,.desc-preview ol{margin:0 0 .6em; padding-left:1.3em}
  .desc-preview blockquote{margin:0 0 .6em; padding-left:.8em; border-left:3px solid var(--brand-border); color:var(--text-3)}
  .desc-preview code{
    font-family:"JetBrains Mono",monospace; font-size:.82em; padding:.1em .35em;
    border-radius:.35em; background:var(--card); color:#f9a8d4;
  }
  .desc-preview .tex{font-family:"JetBrains Mono",monospace; font-size:.85em; color:#c084fc}
  .desc-preview a{color:#38bdf8}
  .desc-editor{
    width:100%; border-radius:.75rem; border:1px solid var(--border); background:#020617;
    padding:.75rem; font-size:.875rem; color:var(--text-2); outline:none; line-height:1.6; resize:vertical;
  }
  .desc-editor:focus{border-color:var(--brand); box-shadow:0 0 0 2px rgba(99,102,241,.35)}

  /* Checklist do cartão */
  .chk-section{display:flex; flex-direction:column; gap:.625rem; padding-top:.5rem; border-top:1px solid var(--border)}
  .chk-head{display:flex; align-items:center; justify-content:space-between; gap:.5rem}
  .chk-head .form-label{margin-bottom:0}
  .chk-count{font-size:.75rem; font-weight:600; color:#34d399; font-variant-numeric:tabular-nums}
  .chk-bar{height:8px; background:var(--card); border-radius:9999px; overflow:hidden}
  .chk-bar-fill{height:100%; background:#10b981; border-radius:9999px; transition:width .3s}
  .chk-list{display:flex; flex-direction:column; gap:.375rem}
  .chk-empty{font-size:.75rem; color:var(--text-3); font-style:italic; padding:.25rem 0}
  .chk-item{
    display:flex; align-items:center; gap:.5rem; padding:.375rem .5rem; border-radius:.75rem;
    background:#020617; border:1px solid var(--border);
  }
  .chk-item label{display:inline-flex; align-items:center; padding:.35rem; cursor:pointer; flex-shrink:0}
  .chk-item input[type="checkbox"]{width:17px; height:17px; accent-color:var(--brand-hover); cursor:pointer}
  .chk-item input[type="text"]{
    flex:1; min-width:0; min-height:32px; background:transparent; border:none; outline:none;
    font-size:.875rem; color:var(--text);
  }
  .chk-item input[type="text"].is-done{text-decoration:line-through; color:var(--text-3)}
  .chk-remove{
    width:34px; height:34px; min-height:34px; border-radius:.5rem; flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center; color:var(--text-3); font-size:15px;
  }
  .chk-remove:hover{color:#fb7185}
  .chk-add{display:flex; align-items:center; gap:.5rem}
  .chk-add input{
    flex:1; min-width:0; min-height:40px; padding:.5rem .75rem; border-radius:.75rem;
    border:1px solid var(--border); background:#020617; font-size:.875rem; outline:none;
  }
  .chk-add input:focus{border-color:var(--brand)}

  /* Avisos (toasts) */
  #toast-container{
    position:fixed; left:50%; transform:translateX(-50%); z-index:70;
    bottom:calc(1rem + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    display:flex; flex-direction:column; align-items:center; gap:.5rem;
    width:calc(100vw - 2rem); max-width:28rem; pointer-events:none;
  }
  .toast-card{
    max-width:100%; padding:.625rem 1rem; border-radius:.75rem; font-size:.8rem; font-weight:500;
    background:var(--panel); border:1px solid var(--border-card); color:var(--text);
    box-shadow:var(--shadow-lg); text-align:center;
    animation:toast-in .22s ease;
  }
  .toast-card.is-success{border-color:#065f46; color:#a7f3d0}
  .toast-card.is-error{border-color:#9f1239; color:#fecdd3}
  @keyframes toast-in{from{opacity:0; transform:translateY(8px)} to{opacity:1; transform:none}}

  /* ========================= 1. CSS — RESPONSIVO ========================= */
  @media (max-width:640px){
    .sidebar{width:52px; padding:10px 6px}
    .side-btn{width:38px; height:38px; min-height:38px}
    .main{padding:12px 12px 10px}
    /* Texto do filtro selecionado mais curto no celular, para a barra
       não quebrar de linha à toa */
    .kanban-filter-btn.is-active .kanban-filter-value{max-width:96px}
    .kanban-column{flex-basis:min(296px,82vw); width:min(296px,82vw)}
    .kanban-list-drop-placeholder{flex-basis:min(296px,82vw)}
    .kanban-add-list-btn{flex-basis:48px; width:48px}
    .modal-body{padding:1rem}
    .modal-head,.modal-foot{padding-left:1rem; padding-right:1rem}
  }
  @media (prefers-reduced-motion:reduce){
    .toast-card,.kb-color-popover,.kanban-cover-swatch-wrap.is-armed,
    .kanban-filter.is-open .kanban-filter-menu,
    .kb-card-meta.is-open .kanban-filter-menu,
    .kanban-group.is-just-formed .kanban-card.is-group-parent,
    .kanban-card.is-just-added{animation:none}
    .kanban-cover-delete{transition:none}
    .chk-bar-fill,.desc-collapse-btn svg,.kanban-switch,.kanban-switch-knob,
    .board-settings-fab,.board-fullscreen-btn,
    .kanban-search,.kanban-search-field-wrap,.kanban-search-toggle,
    .kanban-filter-btn,.kanban-filter-value,.kanban-filter-menu,.kanban-filter-check,
    .kanban-group-children,.kanban-group-children-pad,.kanban-group-chevron svg,
    .kanban-group-drop-chip,.kanban-drag-ghost,.kanban-drop-placeholder{transition:none}
  }
</style>
</head>
<body>
<div class="app">

  <!-- ==================== 2. HTML — BARRA LATERAL ==================== -->
  <!-- Ícones dos 12 módulos do PaperDash, colapsados; Quadro em destaque.
       Os botões são montados pelo JS a partir da lista MODULES (js/app.js). -->
  <nav class="sidebar" id="sidebar" aria-label="Módulos do PaperDash"></nav>

  <!-- ==================== 2. HTML — MÓDULO QUADRO ==================== -->
  <!-- O workspace (barra + listas) é renderizado pelo KanbanBoard,
       como no app real (renderWorkspace em js/kanban-board.js). -->
  <main class="main">
    <div id="main-content"></div>
  </main>
</div>

<!-- ==================== 2. HTML — MODAL DO CARTÃO ==================== -->
<!-- Adaptado do modal #kanban-card-modal do index.html do PaperDash. -->
<div id="kanban-card-modal" class="modal-backdrop"
     onclick="if(event.target===this) closeModal('kanban-card-modal')">
  <div class="modal-box" role="dialog" aria-modal="true" aria-label="Cartão do Quadro">
    <div class="modal-head">
      <div>
        <h2>Cartão do Quadro</h2>
        <p id="kanban-card-modal-subtitle">Edite título, etiquetas, checklist, descrição (Markdown + LaTeX) e vínculo com o artigo.</p>
      </div>
      <button type="button" class="kanban-icon-btn" onclick="closeModal('kanban-card-modal')" aria-label="Fechar cartão">
        <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
      </button>
    </div>

    <div class="modal-body">
      <div>
        <label class="form-label" for="kanban-card-title-input">Título</label>
        <input id="kanban-card-title-input" class="form-field is-title" type="text" />
      </div>

      <!-- Prioridade e prazo como ícones, no mesmo padrão dos filtros
           do menu superior: só o símbolo, menu ao tocar e o valor
           escolhido aparece como texto ao lado do símbolo. -->
      <div class="kb-card-meta-row">
        <div id="kb-card-priority" class="kb-card-meta" onclick="event.stopPropagation()">
          <button type="button" id="kb-card-priority-btn" class="kanban-filter-btn"
                  onclick="KanbanBoard.toggleCardMetaMenu('priority')"
                  title="Prioridade" aria-label="Prioridade"
                  aria-haspopup="listbox" aria-expanded="false"
                  aria-controls="kb-card-priority-menu">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>
            <span class="kanban-filter-value" aria-hidden="true"><span></span></span>
          </button>
          <div id="kb-card-priority-menu" class="kanban-filter-menu" role="listbox" aria-label="Prioridade">
            <div class="kanban-filter-menu-head">Prioridade</div>
            <button type="button" role="option" data-card-priority="high" aria-selected="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalPriority('high')">
              <svg class="kanban-filter-flag is-high" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>
              <span class="kanban-filter-option-label">Alta</span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" role="option" data-card-priority="medium" aria-selected="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalPriority('medium')">
              <svg class="kanban-filter-flag is-medium" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>
              <span class="kanban-filter-option-label">Média</span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" role="option" data-card-priority="low" aria-selected="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalPriority('low')">
              <svg class="kanban-filter-flag is-low" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>
              <span class="kanban-filter-option-label">Baixa</span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" role="option" data-card-priority="none" aria-selected="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalPriority('none')">
              <svg class="kanban-filter-flag is-all" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>
              <span class="kanban-filter-option-label">Sem prioridade</span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
          </div>
        </div>

        <div id="kb-card-due" class="kb-card-meta is-due" onclick="event.stopPropagation()">
          <button type="button" id="kb-card-due-btn" class="kanban-filter-btn"
                  onclick="KanbanBoard.toggleCardMetaMenu('due')"
                  title="Prazo" aria-label="Prazo"
                  aria-haspopup="dialog" aria-expanded="false"
                  aria-controls="kb-card-due-menu">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
            <span class="kanban-filter-value" aria-hidden="true"><span></span></span>
          </button>
          <div id="kb-card-due-menu" class="kanban-filter-menu" role="dialog" aria-label="Prazo">
            <div class="kanban-filter-menu-head">Prazo</div>
            <button type="button" data-due-offset="0" aria-pressed="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalDueOffset(0)">
              <svg class="kanban-filter-flag is-all" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <span class="kanban-filter-option-label">Hoje</span>
              <span class="kb-card-meta-hint" data-due-hint="0"></span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" data-due-offset="1" aria-pressed="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalDueOffset(1)">
              <svg class="kanban-filter-flag is-all" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <span class="kanban-filter-option-label">Amanhã</span>
              <span class="kb-card-meta-hint" data-due-hint="1"></span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <button type="button" data-due-offset="7" aria-pressed="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalDueOffset(7)">
              <svg class="kanban-filter-flag is-all" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <span class="kanban-filter-option-label">Em 7 dias</span>
              <span class="kb-card-meta-hint" data-due-hint="7"></span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
            <div class="kb-card-meta-divider" aria-hidden="true"></div>
            <div class="kb-card-meta-date">
              <label for="kb-card-due-input">Data específica</label>
              <input id="kb-card-due-input" class="form-field" type="date"
                     onchange="KanbanBoard.setModalDueDate(this.value)" />
            </div>
            <div class="kb-card-meta-divider" aria-hidden="true"></div>
            <button type="button" data-due-clear aria-pressed="false"
                    class="kanban-filter-option" onclick="KanbanBoard.setModalDueDate('', true)">
              <svg class="kanban-filter-flag is-all" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/></svg>
              <span class="kanban-filter-option-label">Sem prazo</span>
              <svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>
            </button>
          </div>
        </div>
      </div>

      <div>
        <span class="form-label">Capa do cartão</span>
        <div id="kanban-card-cover-picker" class="kanban-cover-picker"></div>

        <!-- Seletor de cor personalizada: abre pelo botão "+" da capa
             e pelo botão de cor da nova etiqueta (mesma janelinha) -->
        <div id="kanban-custom-color-popover" class="kb-color-popover hidden"
             role="dialog" aria-label="Cor personalizada">
          <div class="kb-color-head">
            <span id="kb-color-title" class="kb-color-title">Cor personalizada</span>
            <button type="button" class="kb-color-close" onclick="KanbanBoard.closeCustomColorPicker(true)"
                    aria-label="Fechar sem aplicar">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
            </button>
          </div>

          <div id="kb-color-sv" class="kb-color-sv" tabindex="0" role="slider"
               aria-label="Saturação e brilho"
               onkeydown="KanbanBoard.onCustomColorKeyDown(event, 'sv')">
            <div id="kb-color-sv-thumb" class="kb-color-thumb"></div>
          </div>

          <div id="kb-color-hue" class="kb-color-hue" tabindex="0" role="slider"
               aria-label="Matiz" aria-valuemin="0" aria-valuemax="360" aria-valuenow="0"
               onkeydown="KanbanBoard.onCustomColorKeyDown(event, 'hue')">
            <div id="kb-color-hue-thumb" class="kb-color-thumb"></div>
          </div>

          <div class="kb-color-fields">
            <div class="kb-color-hex-row">
              <div id="kb-color-preview" class="kb-color-preview" aria-hidden="true"></div>
              <div class="kb-color-field grow">
                <label for="kb-color-hex-input">HEX</label>
                <input id="kb-color-hex-input" type="text" maxlength="7" spellcheck="false"
                       autocomplete="off" placeholder="#RRGGBB"
                       oninput="KanbanBoard.onCustomHexInput(this)"
                       onblur="KanbanBoard.onCustomColorInputBlur()"
                       onkeydown="KanbanBoard.onCustomColorInputKeyDown(event)" />
              </div>
            </div>
            <div class="kb-color-rgb-row">
              <div class="kb-color-field">
                <label for="kb-color-r-input">R</label>
                <input id="kb-color-r-input" type="number" min="0" max="255" step="1" inputmode="numeric"
                       oninput="KanbanBoard.onCustomRgbInput()"
                       onblur="KanbanBoard.onCustomColorInputBlur()"
                       onkeydown="KanbanBoard.onCustomColorInputKeyDown(event)" />
              </div>
              <div class="kb-color-field">
                <label for="kb-color-g-input">G</label>
                <input id="kb-color-g-input" type="number" min="0" max="255" step="1" inputmode="numeric"
                       oninput="KanbanBoard.onCustomRgbInput()"
                       onblur="KanbanBoard.onCustomColorInputBlur()"
                       onkeydown="KanbanBoard.onCustomColorInputKeyDown(event)" />
              </div>
              <div class="kb-color-field">
                <label for="kb-color-b-input">B</label>
                <input id="kb-color-b-input" type="number" min="0" max="255" step="1" inputmode="numeric"
                       oninput="KanbanBoard.onCustomRgbInput()"
                       onblur="KanbanBoard.onCustomColorInputBlur()"
                       onkeydown="KanbanBoard.onCustomColorInputKeyDown(event)" />
              </div>
            </div>
          </div>

          <div class="kb-color-foot">
            <button type="button" class="btn is-ghost" onclick="KanbanBoard.closeCustomColorPicker(true)">Cancelar</button>
            <button type="button" class="btn is-primary" onclick="KanbanBoard.applyCustomColor()">Aplicar</button>
          </div>
        </div>
      </div>

      <div class="form-box">
        <div class="kanban-labels-head">
          <span class="form-label">Etiquetas</span>
          <button id="kanban-new-label-toggle" type="button" class="kanban-new-label-toggle"
                  onclick="KanbanBoard.toggleNewLabelForm()"
                  aria-expanded="false" aria-controls="kanban-new-label-wrap"
                  aria-label="Nova etiqueta" title="Nova etiqueta">
            <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" d="M12 5v14M5 12h14"/></svg>
          </button>
        </div>
        <div id="kanban-card-labels-picker" class="kanban-labels-picker"></div>
        <div id="kanban-new-label-wrap" class="kanban-new-label-wrap is-collapsed">
          <div class="kanban-new-label-inner">
            <div class="kanban-new-label">
              <input id="kanban-new-label-name" type="text" placeholder="Nova etiqueta..."
                     onkeydown="if(event.key==='Enter'){event.preventDefault(); KanbanBoard.createBoardLabel();}" />
              <button type="button" id="kanban-new-label-color-btn"
                      class="kanban-cover-btn is-custom kanban-new-label-color-btn"
                      style="background:linear-gradient(#6366f1,#6366f1) padding-box,conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box;color:#fff"
                      onclick="KanbanBoard.toggleCustomColorPicker('label')"
                      title="Cor da nova etiqueta"
                      aria-label="Cor da nova etiqueta, trocar"
                      aria-haspopup="dialog" aria-expanded="false">
                <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M12 5v14M5 12h14"/></svg>
              </button>
              <button type="button" class="btn" onclick="KanbanBoard.createBoardLabel()">Criar</button>
            </div>
          </div>
        </div>
      </div>

      <div id="kanban-card-ref-field">
        <label class="form-label" for="kanban-card-ref-select">Vínculo com o artigo (opcional)</label>
        <div class="form-row">
          <select id="kanban-card-ref-select" class="form-field grow" onchange="KanbanBoard.syncPaperRefGoBtn()"></select>
          <button id="kanban-card-ref-go-btn" type="button" class="btn is-ref hidden"
                  onclick="KanbanBoard.jumpFromModalRef()">Abrir item →</button>
        </div>
      </div>

      <div>
        <div class="desc-head">
          <div class="desc-head-left">
            <label class="form-label" for="kanban-card-desc-input">Descrição</label>
            <button id="kanban-card-desc-collapse-btn" type="button" class="desc-collapse-btn"
                    onclick="KanbanBoard.toggleCardDescCollapse()"
                    aria-expanded="true" title="Recolher descrição">
              <svg id="kanban-card-desc-collapse-icon" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
          </div>
          <span id="kanban-card-desc-hint" class="desc-hint">Clique 3× para editar</span>
        </div>
        <div id="kanban-card-desc-body">
          <div id="kanban-card-desc-preview" class="desc-preview" tabindex="0"
               onclick="KanbanBoard.onCardDescPreviewClick(event)"
               onkeydown="KanbanBoard.onCardDescPreviewKeyDown(event)"
               title="Clique 3 vezes para editar"></div>
          <div id="kanban-card-desc-editor-wrap" class="hidden">
            <textarea id="kanban-card-desc-input" class="desc-editor" rows="4"
                      oninput="KanbanBoard.updateCardDescPreview()"
                      onblur="KanbanBoard.onCardDescBlur(event)"
                      onkeydown="KanbanBoard.onCardDescKeyDown(event)"
                      placeholder="Anote detalhes, dúvidas, passos ou equações..."></textarea>
          </div>
        </div>
      </div>

      <div class="chk-section">
        <div class="chk-head">
          <span class="form-label">Checklist</span>
          <span id="kanban-card-chk-text" class="chk-count">0/0</span>
        </div>
        <div class="chk-bar"><div id="kanban-card-chk-progress" class="chk-bar-fill" style="width:0%"></div></div>
        <div id="kanban-card-chk-list" class="chk-list"></div>
        <div class="chk-add">
          <input id="kanban-card-chk-input" type="text"
                 onkeydown="KanbanBoard.onChecklistInputKeyDown(event)"
                 placeholder="Adicionar item à checklist... (Enter)" />
          <button type="button" class="btn" onclick="KanbanBoard.addChecklistItem()">Adicionar</button>
        </div>
      </div>
    </div>

    <div class="modal-foot">
      <div class="modal-foot-group">
        <button type="button" class="btn is-danger-ghost" onclick="KanbanBoard.promptDeleteEditingCard()">Excluir</button>
        <button type="button" class="btn" onclick="KanbanBoard.duplicateEditingCard()">Duplicar</button>
      </div>
      <div class="modal-foot-group end">
        <button type="button" class="btn is-ghost" onclick="closeModal('kanban-card-modal')">Cancelar</button>
        <button type="button" class="btn is-primary" onclick="KanbanBoard.saveCardModal()">Salvar cartão</button>
      </div>
    </div>
  </div>
</div>

<!-- ==================== 2. HTML — MODAL DE CONFIRMAÇÃO ==================== -->
<div id="confirm-modal" class="modal-backdrop is-confirm"
     onclick="if(event.target===this) closeModal('confirm-modal')">
  <div class="modal-box is-small" role="alertdialog" aria-modal="true" aria-label="Confirmar exclusão">
    <h3 class="confirm-title">Excluir?</h3>
    <p id="confirm-modal-text" class="confirm-text"></p>
    <div class="confirm-actions">
      <button type="button" class="btn is-ghost" onclick="closeModal('confirm-modal')">Cancelar</button>
      <button type="button" id="confirm-modal-btn" class="btn is-danger">Excluir</button>
    </div>
  </div>
</div>

<!-- Avisos -->
<div id="toast-container" aria-live="polite"></div>

<script>
"use strict";
/* ==========================================================================
   3. JS — DADOS
   ========================================================================== */

/* Módulos da barra lateral — lista MODULES do js/app.js (ícones incluídos). */
const MODULES = [
  { id:"overview", label:"Visão Geral", icon:'<path stroke="none" d="M5 10.5L12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5h-11A1.5 1.5 0 015 19v-8.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M12 4.5l7 6V19a1.5 1.5 0 01-1.5 1.5H12V4.5z" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v9a1 1 0 001 1h3m10-10l2 2m-2-2v9a1 1 0 01-1 1h-3"/><path d="M9.5 20v-4.5a1.5 1.5 0 011.5-1.5h2a1.5 1.5 0 011.5 1.5V20" fill="currentColor" fill-opacity="0.28" stroke-linecap="round" stroke-linejoin="round"/>' },
  { id:"sections", label:"Trilha de Seções", icon:'<rect stroke="none" x="6" y="4.5" width="13" height="16" rx="2" fill="currentColor" fill-opacity="0.14"/><path stroke-linecap="round" stroke-linejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2"/><rect stroke="none" x="9" y="3" width="6" height="3.5" rx="1.2" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 14l2.2 2.2 4.8-4.8"/>' },
  { id:"glossary", label:"Glossário", icon:'<path stroke="none" d="M3 6.5C5.2 5.2 9 5 12 6.5v12.5c-3-1.4-6.8-1.2-9 0V6.5z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M21 6.5C18.8 5.2 15 5 12 6.5v12.5c3-1.4 6.8-1.2 9 0V6.5z" fill="currentColor" fill-opacity="0.32"/><path stroke-linecap="round" stroke-linejoin="round" d="M12 6.3v12.7m0-12.7C10.8 5.5 9.2 5 7.5 5S4.2 5.5 3 6.3v12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.4 4.5 1.2m0-12.7c1.2-.8 2.8-1.2 4.5-1.2s3.3.5 4.5 1.3v12.7c-1.2-.8-2.8-1.3-4.5-1.3s-3.3.5-4.5 1.3"/>' },
  { id:"vault", label:"Cofre Técnico", icon:'<rect stroke="none" x="5" y="3" width="14" height="18" rx="2.5" fill="currentColor" fill-opacity="0.16"/><rect stroke="none" x="8" y="6" width="8" height="3.5" rx="1" fill="currentColor" fill-opacity="0.34"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01"/>' },
  { id:"results", label:"Críticas", icon:'<rect stroke="none" x="3.5" y="13" width="4" height="7" rx="1" fill="currentColor" fill-opacity="0.22"/><rect stroke="none" x="10" y="9" width="4" height="11" rx="1" fill="currentColor" fill-opacity="0.32"/><rect stroke="none" x="16.5" y="5" width="4" height="15" rx="1" fill="currentColor" fill-opacity="0.45"/><path stroke-linecap="round" stroke-linejoin="round" d="M3.5 20V14a1 1 0 011-1h2a1 1 0 011 1v6m2.5 0V10a1 1 0 011-1h2a1 1 0 011 1v10m2.5 0V6a1 1 0 011-1h2a1 1 0 011 1v14"/>' },
  { id:"study", label:"Estudo Ativo", icon:'<circle stroke="none" cx="12" cy="11" r="4.5" fill="currentColor" fill-opacity="0.24"/><path stroke-linecap="round" stroke-linejoin="round" d="M9.7 17h4.6M12 3v1m6.4 1.6l-.7.7M21 12h-1M4 12H3m3.3-5.7l-.7-.7m2.8 9.9a5 5 0 117.1 0l-.5.5a3.4 3.4 0 00-1 2.4V19a2 2 0 11-4 0v-.5c0-.9-.4-1.8-1-2.4l-.5-.5z"/>' },
  { id:"board", label:"Lousa", icon:'<rect stroke="none" x="4" y="4" width="7" height="7" rx="1.5" fill="currentColor" fill-opacity="0.26"/><rect stroke="none" x="14" y="13" width="6" height="7" rx="1.5" fill="currentColor" fill-opacity="0.4"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 5a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM14 13a1 1 0 011-1h4a1 1 0 011 1v6a1 1 0 01-1 1h-4a1 1 0 01-1-1v-6zM11 7h4a2 2 0 012 2v3"/>' },
  { id:"kanban", label:"Quadro", icon:'<rect stroke="none" x="3.5" y="4" width="4.5" height="14" rx="1.2" fill="currentColor" fill-opacity="0.24"/><rect stroke="none" x="9.75" y="4" width="4.5" height="9.5" rx="1.2" fill="currentColor" fill-opacity="0.34"/><rect stroke="none" x="16" y="4" width="4.5" height="12" rx="1.2" fill="currentColor" fill-opacity="0.44"/><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 4h2.5a1 1 0 011 1v12a1 1 0 01-1 1H4.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v7.5a1 1 0 01-1 1h-2.5a1 1 0 01-1-1V5a1 1 0 011-1zm6.25 0h2.5a1 1 0 011 1v10a1 1 0 01-1 1H17a1 1 0 01-1-1V5a1 1 0 011-1z"/>' },
  { id:"pdf", label:"Leitor de PDF", icon:'<path stroke="none" d="M5 4.5A1.5 1.5 0 016.5 3H13l5 5v11.5a1.5 1.5 0 01-1.5 1.5h-10A1.5 1.5 0 015 19.5v-15z" fill="currentColor" fill-opacity="0.18"/><path stroke="none" d="M13 3v4a1 1 0 001 1h4l-5-5z" fill="currentColor" fill-opacity="0.38"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 21h10a2 2 0 002-2V9.4a1 1 0 00-.3-.7l-5.4-5.4a1 1 0 00-.7-.3H7a2 2 0 00-2 2v14a2 2 0 002 2zM9 13h6M9 17h4"/>' },
  { id:"cpp", label:"C/C++ Studio", icon:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M8.5 9.5L5.5 12l3 2.5M15.5 9.5l3 2.5-3 2.5M13 8.5l-2 7"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>' },
  { id:"markdown", label:"Markdown", icon:'<rect stroke="none" x="3.5" y="5" width="17" height="14" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 15V9l3 3.5L12.5 9v6M17.5 9v6m0 0l-2-2m2 2l2-2"/><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>' },
  { id:"spice", label:"SPICE Studio", icon:'<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 13.5h2l1.5-4 3 7 1.5-3h4"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>' }
];

/* Artigo aberto de mentira: o tutorial do PaperDash (js/tutorial-data.js).
   É dele que saem as opções de vínculo do cartão e os cartões do botão
   "Gerar das Seções" — no app real, é o artigo carregado no momento. */
const CURRENT_PAPER = {
  sections: [
    { id:"sec_1", order:1, title:"1. Primeiros Passos e Organização da Tela",
      summary:"Use a barra lateral esquerda (no computador) ou a barra inferior (no celular e tablet) para alternar entre os 8 módulos. Você pode recolher tanto o menu lateral quanto o cabeçalho para deixar mais espaço livre na tela." },
    { id:"sec_2", order:2, title:"2. Trilha de Seções, Progresso e Edição",
      summary:"Cada cartão desta aba acompanha uma parte do documento. Experimente mudar o seletor no canto superior direito de A ler para Entendido e veja a barra de Progresso no topo avançar automaticamente." },
    { id:"sec_3", order:3, title:"3. Glossário Vivo, Grupos e Cofre Técnico",
      summary:"Repare nas palavras sublinhadas com linha pontilhada, como JSON, Split View e Patch. Clique em qualquer uma delas para abrir a definição em um cartão flutuante sem perder o ponto da leitura." },
    { id:"sec_4", order:4, title:"4. Leitor de PDF e Modo Marcação",
      summary:"Abra o Leitor de PDF pelo ícone no cabeçalho para ler o documento original em Split View (lado a lado no computador) ou em Aba Dedicada. Para testar agora, clique em Carregar PDF de teste dentro do leitor." },
    { id:"sec_5", order:5, title:"5. Lousa Infinita: Esquemas e Exportação PNG",
      summary:"A aba Lousa oferece um quadro infinito exclusivo para cada documento, ideal para rascunhos, mapas mentais e conexões entre ideias. Abra o Menu Circular com o botão direito (no PC) ou dois toques rápidos (no tablet)." },
    { id:"sec_6", order:6, title:"6. Estudo Ativo, Patches e Backup Completo",
      summary:"Na aba Estudo Ativo, treine sua memória nos Flashcards e consulte o histórico de dúvidas. Para experimentar uma atualização agora mesmo, clique no botão + no topo, escolha Carregar Patch do Tutorial e depois Importar / Mesclar." }
  ],
  technical_vault: [
    { id:"eq_1", label:"Exemplo de Fórmula — Cálculo do Progresso" },
    { id:"def_1", label:"Como suas anotações ficam protegidas" },
    { id:"alg_1", label:"Fluxo — Ciclo Incremental de Estudo" },
    { id:"thm_1", label:"Regra — Importação Segura sem Duplicatas" }
  ],
  glossary: [
    { id:"g_json", term:"JSON", display:"Arquivo estruturado de estudo" },
    { id:"g_split_view", term:"Split View", display:"Leitura lado a lado" },
    { id:"g_menu_circular", term:"Menu Circular", display:"Menu radial de ferramentas" },
    { id:"g_latex", term:"LaTeX", display:"Escrita matemática formatada" },
    { id:"g_flashcards", term:"Flashcards", display:"Cartões de revisão ativa" },
    { id:"g_patch", term:"Patch", display:"Atualização incremental" },
    { id:"g_backup", term:"Backup", display:"Cópia completa portátil" },
    { id:"g_delta", term:"\\Delta", display:"Acréscimo de conteúdo (Patch)" }
  ]
};

/* Prazo relativo a hoje, para os selos de prazo dos exemplos fazerem
   sentido em qualquer dia que o protótipo for aberto. */
function dueInDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/* Cartões de exemplo (estudo de eletrônica/digitais) só para o quadro abrir
   povoado na revisão. As listas e etiquetas padrão são as do app real
   (createDefaultKanban). Um cartão já nasce vinculado à seção 5 do tutorial,
   então "Gerar das Seções" cria as outras cinco — e avisa se clicar de novo. */
function seedKanban() {
  const now = new Date().toISOString();
  const card = (id, listId, order, fields) => Object.assign({
    id, listId, order, title:"", description:"", coverColor:"", coverImage:"", labelIds:[],
    dueDate:"", priority:"none", paperRef:null, checklist:[],
    /* Agrupamento: parentId aponta para o cartão pai (null = solto na
       lista); groupCollapsed vale para o pai (filhos ocultos ou não). */
    parentId:null, groupCollapsed:false,
    createdAt:now, updatedAt:now
  }, fields);
  const chk = (items) => items.map(([text, done], i) => ({ id:`chk_seed_${i}_${text.length}`, text, done:!!done }));

  return {
    kanban_id: "prototipo",
    updated_at: now,
    labels: [
      { id:"lbl_prioridade", name:"Prioridade", color:"rose" },
      { id:"lbl_teoria", name:"Teoria", color:"indigo" },
      { id:"lbl_revisar", name:"Revisar", color:"amber" },
      { id:"lbl_concluido", name:"Concluído", color:"emerald" }
    ],
    lists: [
      { id:"lst_todo", title:"A Fazer", collapsed:false },
      { id:"lst_doing", title:"Estudando", collapsed:false },
      { id:"lst_review", title:"Revisar", collapsed:false },
      { id:"lst_done", title:"Concluído", collapsed:false }
    ],
    cards: [
      card("card_karnaugh", "lst_todo", 0, {
        title:"Revisar mapa de Karnaugh de 4 variáveis",
        description:"Agrupamentos de **1, 2, 4, 8 e 16** células e condições *don't care*.\n\n- Refazer os exercícios da lista 3\n- Comparar com o método de Quine-McCluskey",
        coverColor:"indigo", labelIds:["lbl_teoria"], priority:"medium", dueDate:dueInDays(2),
        checklist:chk([["Reler o resumo da aula", true], ["Exercícios 1 a 6 da lista 3", false], ["Montar um exemplo com don't care", false]])
      }),
      card("card_somador", "lst_todo", 1, {
        title:"Montar a tabela-verdade do somador completo",
        description:"Entradas `A`, `B` e `Cin`; saídas `S` e `Cout`. Depois desenhar o circuito só com portas XOR, AND e OR.",
        labelIds:["lbl_prioridade"], priority:"high", dueDate:dueInDays(0),
        checklist:chk([["Tabela-verdade (8 linhas)", false], ["Expressões de S e Cout", false]])
      }),
      card("card_lousa", "lst_todo", 2, {
        title:"5. Lousa Infinita: Esquemas e Exportação PNG",
        description:CURRENT_PAPER.sections[4].summary,
        labelIds:["lbl_teoria"], priority:"low",
        paperRef:{ kind:"section", id:"sec_5" }
      }),
      card("card_bjt", "lst_doing", 0, {
        title:"Polarização do transistor BJT (ponto Q)",
        description:"Reta de carga e ponto de operação na região ativa.\n\n$I_C = \\beta \\cdot I_B$ e $V_{CE} = V_{CC} - I_C \\cdot R_C$\n\n> Cuidado com a saturação: conferir se $V_{CE} > V_{CE(sat)}$ no pior caso.",
        coverColor:"rose", labelIds:["lbl_teoria", "lbl_revisar"], priority:"high", dueDate:dueInDays(-1),
        checklist:chk([["Polarização fixa", true], ["Divisor de tensão na base", true], ["Estabilidade térmica", false], ["Exercício do livro, cap. 4", false]])
      }),
      card("card_rc", "lst_doing", 1, {
        title:"Simular filtro RC passa-baixas no SPICE",
        description:"Frequência de corte $f_c = \\dfrac{1}{2\\pi RC}$ com $R = 1\\,k\\Omega$ e $C = 100\\,nF$. Conferir o Bode e o ponto de -3 dB.",
        labelIds:["lbl_teoria"], priority:"medium", dueDate:dueInDays(4),
        checklist:chk([["Montar o esquemático", true], ["Análise AC (Bode)", false], ["Anotar f_c medida × calculada", false]])
      }),
      card("card_flipflop", "lst_review", 0, {
        title:"Flip-flops JK e D: diagramas de tempo",
        description:"Setup, hold e propagação. Refazer o diagrama com clock de 10 MHz e entradas mudando na borda de descida.",
        coverColor:"amber", labelIds:["lbl_revisar"], priority:"medium", dueDate:dueInDays(1),
        checklist:chk([["Tabela característica do JK", true], ["Conversão JK → D", true], ["Diagrama de tempo", true], ["Tempos de setup/hold", false], ["Questões da prova antiga", false]])
      }),
      card("card_thevenin", "lst_review", 1, {
        title:"Teorema de Thévenin — exercícios",
        description:"Circuito equivalente visto dos terminais da carga, incluindo fonte dependente no exercício 7.",
        labelIds:["lbl_revisar"], priority:"low", dueDate:dueInDays(6)
      }),
      card("card_kirchhoff", "lst_done", 0, {
        title:"Leis de Kirchhoff — lista 1",
        description:"LKT e LKC nos exercícios 1 a 10, com conferência por análise nodal.",
        coverColor:"emerald", labelIds:["lbl_concluido"],
        checklist:chk([["Exercícios 1 a 4", true], ["Exercícios 5 a 8", true], ["Exercícios 9 e 10", true], ["Conferir gabarito", true]])
      }),
      card("card_portas", "lst_done", 1, {
        title:"Portas lógicas básicas e álgebra booleana",
        description:"De Morgan, absorção e consenso. Resumo feito na lousa.",
        labelIds:["lbl_concluido", "lbl_teoria"]
      })
    ]
  };
}

/* ==========================================================================
   4. JS — UTILIDADES
   ========================================================================== */

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/* Aviso rápido (toast). No app real é o ToastManager em cascata do app.js;
   aqui basta um cartão por vez, com os mesmos tipos: success/error/info. */
let toastTimer = null;
function showToast(message, type = "info") {
  const host = document.getElementById("toast-container");
  host.innerHTML = "";
  const el = document.createElement("div");
  el.className = "toast-card" + (type === "success" ? " is-success" : type === "error" ? " is-error" : "");
  el.textContent = message;
  host.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.remove(); }, 3200);
}

/* Abrir/fechar modal — mesmo par openModal/closeModal do app real. */
function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add("open");
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove("open");
  /* Fechar o cartão também fecha os menus de prioridade/prazo dele */
  if (id === "kanban-card-modal") KanbanBoard.closeCardMetaMenus();
}

/* Renderizador Markdown simples da descrição do cartão. No app real quem
   renderiza é o Marked + KaTeX (renderMarkdownRichText); aqui cobrimos o
   básico — títulos, listas, citação, negrito/itálico, código e $LaTeX$
   destacado — sem biblioteca, só para o preview funcionar no protótipo. */
function renderMarkdownRichText(source) {
  const blocks = [];
  const stash = (html) => { blocks.push(html); return "\u0001" + (blocks.length - 1) + "\u0002"; };

  let text = String(source || "");
  /* Protege código e LaTeX antes de escapar/formatar o resto. */
  text = text.replace(/`([^`\n]+)`/g, (_, code) => stash("<code>" + escapeHtml(code) + "</code>"));
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stash('<span class="tex">$$' + escapeHtml(tex) + "$$</span>"));
  text = text.replace(/\$([^$\n]+)\$/g, (_, tex) => stash('<span class="tex">$' + escapeHtml(tex) + "$</span>"));

  const inline = (line) => escapeHtml(line)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

  const html = [];
  let list = null; /* "ul" | "ol" | null */
  const closeList = () => { if (list) { html.push("</" + list + ">"); list = null; } };

  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const quote = line.match(/^>\s?(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
    } else if (bullet || numbered) {
      const kind = bullet ? "ul" : "ol";
      if (list !== kind) { closeList(); html.push("<" + kind + ">"); list = kind; }
      html.push("<li>" + inline((bullet || numbered)[1]) + "</li>");
    } else if (quote) {
      closeList();
      html.push("<blockquote>" + inline(quote[1]) + "</blockquote>");
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      html.push("<p>" + inline(line) + "</p>");
    }
  }
  closeList();
  return html.join("").replace(/\u0001(\d+)\u0002/g, (_, i) => blocks[Number(i)]);
}
/* ==========================================================================
   5. JS — QUADRO KANBAN (adaptado de js/kanban-board.js)
   Mesma estrutura do app real: estado no objeto, renderização por template
   strings e onclick inline chamando os métodos. As adaptações para rodar
   isolado estão marcadas com "Protótipo:".
   ========================================================================== */
const KanbanBoard = {
  kanban: null,
  searchQuery: "",
  searchOpen: false,
  filterLabelId: "all",
  filterPriority: "all",
  /* Menu de filtro aberto na barra: "label", "priority" ou null */
  openFilterMenu: null,
  compactMode: false,
  /* Exibição do vínculo com o artigo (configurações do Quadro):
     desligado, some o campo no modal do cartão e o selo nos cartões,
     sem apagar os vínculos já salvos. */
  showPaperRef: true,
  addingCardListId: null,
  addingListOpen: false,
  editingListTitleId: null,
  openListMenuId: null,

  editingCardId: null,
  isEditingCardDesc: false,
  cardDescCollapsed: false,
  modalChecklist: [],
  modalLabelIds: new Set(),
  /* Prioridade e prazo do cartão em edição, escolhidos nos ícones do
     modal (mesmo padrão dos filtros da barra); openCardMetaMenu é o
     menu aberto deles: "priority", "due" ou null. */
  modalPriority: "none",
  modalDueDate: "",
  openCardMetaMenu: null,
  /* coverColor guarda o id de uma cor predefinida ("indigo", "rose"...)
     ou uma cor personalizada em HEX ("#rrggbb"), escolhida no botão "+". */
  modalCoverColor: "",
  modalCoverImage: "",
  /* Paleta de cores predefinidas da capa: estado editável em memória
     (começa como cópia de COLOR_DEFS; apagar uma cor vale para a sessão).
     coverDeleteArmedId = cor cujo botãozinho "×" está visível. */
  coverPalette: null,
  coverDeleteArmedId: null,
  _coverPress: null,
  _coverSuppressClickUntil: 0,
  _deletingCoverColorId: null,
  _coverDeleteBound: false,
  customColorOpen: false,
  /* Para quem o seletor de cor está aberto: "cover" (capa do cartão)
     ou "label" (cor da nova etiqueta). newLabelColor guarda a cor
     escolhida para a próxima etiqueta, sempre em HEX. */
  customColorTarget: "cover",
  newLabelColor: "#6366f1",
  customColorDraft: { h: 239, s: 0.52, v: 0.95 },
  _customColorBound: false,

  _eventsBound: false,
  _dragState: null,
  /* Destaques passageiros logo após agrupar (animação de pouso) */
  _justGroupedId: null,
  _justAddedChildIds: [],
  _panState: null,
  _pressTimer: null,
  _suppressClickUntil: 0,
  kanbanFullscreen: false,
  settingsOpen: false,

  toggleKanbanFullscreen(forceState) {
    this.kanbanFullscreen = typeof forceState === "boolean" ? forceState : !this.kanbanFullscreen;
    const ws = document.getElementById("kanban-workspace");
    const btn = document.getElementById("kanban-fullscreen-btn");
    if (ws) ws.classList.toggle("is-kanban-fullscreen", this.kanbanFullscreen);
    if (btn) {
      btn.innerHTML = this.kanbanFullscreen
        ? '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5"/></svg>'
        : '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
      const lbl = this.kanbanFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do quadro";
      btn.title = lbl;
      btn.setAttribute("aria-label", this.kanbanFullscreen ? "Sair da tela cheia" : "Tela cheia do quadro");
      btn.setAttribute("aria-pressed", this.kanbanFullscreen ? "true" : "false");
    }
  },

  /* Configurações gerais do Quadro — mesmo padrão de abertura do painel da
     Lousa (toggleSettingsPopover/openSettingsPopover/closeSettingsPopover
     do BoardEditor): janela flutuante acima dos botões do canto. */
  toggleSettingsPopover() {
    if (this.settingsOpen) this.closeSettingsPopover();
    else this.openSettingsPopover();
  },

  openSettingsPopover() {
    const pop = document.getElementById("kanban-settings-popover");
    if (!pop) return;
    this.closeListMenus();
    this.closeFilterMenus();
    this.settingsOpen = true;
    pop.classList.remove("hidden");
    this.renderSettingsPopover();
    document.getElementById("kanban-settings-fab")?.setAttribute("aria-expanded", "true");
  },

  closeSettingsPopover() {
    const pop = document.getElementById("kanban-settings-popover");
    this.settingsOpen = false;
    if (pop) pop.classList.add("hidden");
    document.getElementById("kanban-settings-fab")?.setAttribute("aria-expanded", "false");
  },

  renderSettingsPopover() {
    const pop = document.getElementById("kanban-settings-popover");
    if (pop) pop.innerHTML = this.buildSettingsPopoverHTML();
  },

  buildSettingsPopoverHTML() {
    const hasSections = !!(CURRENT_PAPER?.sections?.length);
    const row = (title, desc, on, onclick) => `
      <div class="kanban-settings-row">
        <div class="kanban-settings-row-text">
          <div class="kanban-settings-row-title">${title}</div>
          <div class="kanban-settings-row-desc">${desc}</div>
        </div>
        <button type="button" role="switch" aria-checked="${on ? "true" : "false"}"
          aria-label="${title}" onclick="${onclick}" class="kanban-switch${on ? " is-on" : ""}">
          <span class="kanban-switch-knob"></span>
        </button>
      </div>`;
    return `
      <div class="kanban-settings-head">
        <div>
          <div class="kanban-settings-title">Configurações do Quadro</div>
          <div class="kanban-settings-subtitle">Visualização e ações do quadro</div>
        </div>
        <button type="button" onclick="KanbanBoard.closeSettingsPopover()" aria-label="Fechar"
          class="kanban-settings-close">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="kanban-settings-body">
        ${row("Modo compacto", "Oculta etiquetas e detalhes dos cartões, mostrando só os títulos.",
          this.compactMode, "KanbanBoard.toggleCompactMode()")}
        ${row("Vínculo com o artigo", "Mostra o campo de vínculo ao abrir um cartão e o selo do vínculo nos cartões.",
          this.showPaperRef, "KanbanBoard.toggleShowPaperRef()")}
        ${hasSections ? `
        <div class="kanban-settings-row">
          <div class="kanban-settings-row-text">
            <div class="kanban-settings-row-title">Gerar das Seções</div>
            <div class="kanban-settings-row-desc">Cria cartões a partir das seções do artigo.</div>
          </div>
          <button type="button" class="kanban-btn is-sections kanban-settings-action"
            onclick="KanbanBoard.closeSettingsPopover(); KanbanBoard.generateCardsFromSections()"
            title="Criar cartões a partir das seções do artigo">Gerar</button>
        </div>` : ""}
      </div>
    `;
  },

  /* hex = mesmo valor das classes .kb-bg-*; serve de ponto de partida
     do seletor personalizado quando uma cor predefinida está aplicada. */
  COLOR_DEFS: [
    { id: "indigo", label: "Índigo", hex: "#6366f1" },
    { id: "sky", label: "Azul", hex: "#0ea5e9" },
    { id: "emerald", label: "Verde", hex: "#10b981" },
    { id: "amber", label: "Âmbar", hex: "#f59e0b" },
    { id: "rose", label: "Rosa", hex: "#f43f5e" },
    { id: "purple", label: "Roxo", hex: "#a855f7" },
    { id: "slate", label: "Cinza", hex: "#64748b" }
  ],

  PRIORITY_DEFS: {
    none: { label: "Sem prioridade" },
    low: { label: "Baixa" },
    medium: { label: "Média" },
    high: { label: "Alta" }
  },

  genId(prefix = "kb") {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  },

  /* Protótipo: no app real o quadro é carregado/salvo no IndexedDB por
     artigo (loadForCurrentContext/scheduleSave). Aqui o estado vive em
     memória, semeado com os cartões de exemplo — recarregar volta ao início. */
  loadSeed() {
    this.kanban = seedKanban();
  },
  scheduleSave() {
    if (this.kanban) this.kanban.updated_at = new Date().toISOString();
  },

  /* Cartões de topo da lista: os filhos de um grupo não aparecem aqui,
     eles vivem dentro do pai (getChildren). O order de um filho é a
     posição dele entre os irmãos, não na lista. */
  isTopLevelCard(card) {
    if (!card.parentId) return true;
    return !this.kanban?.cards.some(c => c.id === card.parentId);
  },

  getChildren(cardId) {
    if (!this.kanban) return [];
    return this.kanban.cards
      .filter(c => c.parentId === cardId)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  },

  getParentCard(card) {
    if (!card?.parentId) return null;
    return this.kanban?.cards.find(c => c.id === card.parentId) || null;
  },

  /* Total de cartões da lista contando os agrupados (para exclusões) */
  countAllListCards(listId) {
    if (!this.kanban) return 0;
    return this.kanban.cards.filter(c => c.listId === listId).length;
  },

  getListCards(listId, includeFiltered = true) {
    if (!this.kanban) return [];
    let cards = this.kanban.cards
      .filter(c => c.listId === listId && this.isTopLevelCard(c))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    if (!includeFiltered) return cards;
    /* Com filtro, o pai aparece se ele ou algum filho casar — assim um
       filho escondido no grupo continua encontrável pela busca. */
    return cards.filter(c =>
      this.matchesFilters(c) || this.getChildren(c.id).some(k => this.matchesFilters(k)));
  },

  matchesFilters(card) {
    const q = (this.searchQuery || "").trim().toLowerCase();
    if (q) {
      const labelNames = (card.labelIds || [])
        .map(lid => this.kanban.labels.find(l => l.id === lid)?.name || "")
        .join(" ")
        .toLowerCase();
      const hay = `${card.title || ""} ${card.description || ""} ${labelNames}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (this.filterLabelId !== "all") {
      if (!(card.labelIds || []).includes(this.filterLabelId)) return false;
    }
    if (this.filterPriority !== "all") {
      if ((card.priority || "none") !== this.filterPriority) return false;
    }
    return true;
  },

  hasActiveFilter() {
    return !!(this.searchQuery.trim() || this.filterLabelId !== "all" || this.filterPriority !== "all");
  },

  getDueBadgeInfo(dueDateStr) {
    if (!dueDateStr) return null;
    const today = new Date();
    const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const [y, m, d] = dueDateStr.split("-");
    const formatted = (y && m && d) ? `${d}/${m}` : dueDateStr;
    if (dueDateStr < todayYmd) {
      return { text: formatted, status: "overdue", title: "Prazo vencido" };
    }
    if (dueDateStr === todayYmd) {
      return { text: "Hoje", status: "soon", title: "Vence hoje" };
    }
    return { text: formatted, status: "normal", title: `Entrega em ${formatted}` };
  },

  getPaperRefDisplay(ref) {
    if (!ref || !ref.id || !CURRENT_PAPER) return null;
    if (ref.kind === "section") {
      const s = (CURRENT_PAPER.sections || []).find(x => x.id === ref.id);
      if (!s) return null;
      return { label: s.title || s.id, kindLabel: "Seção" };
    }
    if (ref.kind === "vault") {
      const v = (CURRENT_PAPER.technical_vault || []).find(x => x.id === ref.id);
      if (!v) return null;
      return { label: v.label || v.id, kindLabel: "Cofre" };
    }
    if (ref.kind === "glossary") {
      const g = (CURRENT_PAPER.glossary || []).find(x => x.id === ref.id);
      if (!g) return null;
      return { label: g.display || g.term || g.id, kindLabel: "Glossário" };
    }
    return null;
  },

  /* Protótipo: no app real isto troca de módulo (jumpToSection, switchTab).
     Como os outros módulos não estão neste arquivo, mostramos um aviso. */
  jumpToPaperRef(kind, id) {
    const info = this.getPaperRefDisplay({ kind, id });
    if (!info) return;
    showToast(`Abriria ${info.kindLabel}: ${info.label}`, "info");
  },

  /* ---------------- FILTROS DA BARRA (SÍMBOLO + TEXTO) ---------------- */
  /* Etiqueta e prioridade são só um símbolo na barra; quando há seleção,
     o texto aparece ao lado do símbolo (ver .kanban-filter-* no CSS).
     O menu de opções é próprio (não um <select>) justamente para o
     botão poder ser só o símbolo. */
  filterIcon(kind) {
    return kind === "label"
      ? '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><path stroke-linecap="round" stroke-linejoin="round" d="M7 7h.01"/></svg>'
      : '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>';
  },

  /* Seleção atual do filtro: texto ao lado do símbolo + classe de cor,
     ou null quando está em "Todas" (só o símbolo). */
  getFilterSelection(kind) {
    if (kind === "label") {
      const label = (this.kanban?.labels || []).find(l => l.id === this.filterLabelId);
      if (!label) return null;
      /* Etiqueta de cor personalizada (HEX) não tem classe .kb-pill-*:
         o botão é tingido direto, com as cores calculadas da cor dela. */
      const pill = this.labelPillColors(label.color);
      return pill
        ? { text: label.name, activeClass: "", pillColors: pill }
        : { text: label.name, activeClass: `kb-pill-${label.color || "indigo"}` };
    }
    const def = this.PRIORITY_DEFS[this.filterPriority];
    return this.filterPriority !== "all" && def
      ? { text: def.label, activeClass: `kanban-prio-${this.filterPriority}` }
      : null;
  },

  buildFilterMenuHTML(kind) {
    const check = '<svg class="kanban-filter-check" fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/></svg>';
    let head, options, emptyNote = "";
    if (kind === "label") {
      head = "Etiqueta";
      const labels = this.kanban?.labels || [];
      options = [
        { value: "all", text: "Todas", leading: '<span class="kanban-filter-dot is-all" aria-hidden="true"></span>' },
        ...labels.map(l => ({
          value: l.id,
          text: l.name,
          leading: this.isCustomCoverColor(l.color)
            ? `<span class="kanban-filter-dot" style="background-color:${l.color.toLowerCase()}" aria-hidden="true"></span>`
            : `<span class="kanban-filter-dot kb-bg-${escapeHtml(l.color || "indigo")}" aria-hidden="true"></span>`
        }))
      ];
      if (!labels.length) emptyNote = '<div class="kanban-filter-empty">Nenhuma etiqueta criada ainda.</div>';
    } else {
      head = "Prioridade";
      options = ["all", "high", "medium", "low"].map(value => ({
        value,
        text: value === "all" ? "Todas" : this.PRIORITY_DEFS[value].label,
        leading: `<svg class="kanban-filter-flag is-${value}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><path stroke-linecap="round" stroke-linejoin="round" d="M4 22v-7"/></svg>`
      }));
    }
    const current = kind === "label" ? this.filterLabelId : this.filterPriority;
    const setter = kind === "label" ? "setLabelFilter" : "setPriorityFilter";
    return `
      <div class="kanban-filter-menu-head">${head}</div>
      ${options.map(o => `
        <button type="button" role="option" data-filter-value="${escapeHtml(o.value)}"
          aria-selected="${current === o.value ? "true" : "false"}"
          class="kanban-filter-option${current === o.value ? " is-selected" : ""}"
          onclick="KanbanBoard.${setter}('${escapeHtml(o.value)}')">
          ${o.leading}
          <span class="kanban-filter-option-label">${escapeHtml(o.text)}</span>
          ${check}
        </button>`).join("")}
      ${emptyNote}
    `;
  },

  buildFilterDropdownHTML(kind) {
    const sel = this.getFilterSelection(kind);
    const title = kind === "label" ? "Filtrar por etiqueta" : "Filtrar por prioridade";
    const label = sel ? `${title}: ${sel.text}` : title;
    const isOpen = this.openFilterMenu === kind;
    return `
      <div id="kanban-filter-${kind}" class="kanban-filter${isOpen ? " is-open" : ""}"
        onclick="event.stopPropagation()">
        <button type="button" id="kanban-filter-${kind}-btn"
          class="kanban-filter-btn${sel ? ` is-active ${escapeHtml(sel.activeClass)}` : ""}"
          ${sel?.pillColors ? `style="background-color:${sel.pillColors.bg};color:${sel.pillColors.fg}"` : ""}
          onclick="KanbanBoard.toggleFilterMenu('${kind}')"
          title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}"
          aria-haspopup="listbox" aria-expanded="${isOpen ? "true" : "false"}"
          aria-controls="kanban-filter-${kind}-menu">
          ${this.filterIcon(kind)}
          <span class="kanban-filter-value" aria-hidden="true"><span>${sel ? escapeHtml(sel.text) : ""}</span></span>
        </button>
        <div id="kanban-filter-${kind}-menu" class="kanban-filter-menu" role="listbox"
          aria-label="${escapeHtml(title)}">${this.buildFilterMenuHTML(kind)}</div>
      </div>
    `;
  },

  /* Atualiza os botões de filtro no lugar (sem re-renderizar a barra),
     para o texto abrir/fechar ao lado do símbolo com animação. Ao
     voltar para "Todas" o texto antigo fica no DOM, colapsado, só para
     a animação de fechar ter o que encolher. */
  syncFilterButtons() {
    for (const kind of ["label", "priority"]) {
      const wrap = document.getElementById(`kanban-filter-${kind}`);
      const btn = document.getElementById(`kanban-filter-${kind}-btn`);
      if (!wrap || !btn) continue;
      const sel = this.getFilterSelection(kind);
      btn.classList.remove(...[...btn.classList]
        .filter(c => c.startsWith("kb-pill-") || c.startsWith("kanban-prio-")));
      btn.classList.toggle("is-active", !!sel);
      /* Cor personalizada de etiqueta tinge direto; sem ela, limpa
         para a classe (ou o estado sem seleção) mandar de novo. */
      btn.style.backgroundColor = sel?.pillColors ? sel.pillColors.bg : "";
      btn.style.color = sel?.pillColors ? sel.pillColors.fg : "";
      if (sel) {
        if (sel.activeClass) btn.classList.add(sel.activeClass);
        const valueEl = btn.querySelector(".kanban-filter-value > span");
        if (valueEl) valueEl.textContent = sel.text;
      }
      const title = kind === "label" ? "Filtrar por etiqueta" : "Filtrar por prioridade";
      const label = sel ? `${title}: ${sel.text}` : title;
      btn.title = label;
      btn.setAttribute("aria-label", label);
      const current = kind === "label" ? this.filterLabelId : this.filterPriority;
      wrap.querySelectorAll("[data-filter-value]").forEach(opt => {
        const selected = opt.dataset.filterValue === current;
        opt.classList.toggle("is-selected", selected);
        opt.setAttribute("aria-selected", selected ? "true" : "false");
      });
    }
  },

  /* Reconstrói as opções dos menus (etiqueta criada/apagada no modal)
     e ressincroniza os botões. */
  refreshFilterMenus() {
    for (const kind of ["label", "priority"]) {
      const menu = document.getElementById(`kanban-filter-${kind}-menu`);
      if (menu) menu.innerHTML = this.buildFilterMenuHTML(kind);
    }
    this.syncFilterButtons();
  },

  toggleFilterMenu(kind) {
    if (this.openFilterMenu === kind) {
      this.closeFilterMenus();
      return;
    }
    this.closeListMenus();
    this.closeSettingsPopover();
    this.openFilterMenu = kind;
    for (const k of ["label", "priority"]) {
      document.getElementById(`kanban-filter-${k}`)
        ?.classList.toggle("is-open", k === kind);
      document.getElementById(`kanban-filter-${k}-btn`)
        ?.setAttribute("aria-expanded", k === kind ? "true" : "false");
    }
    /* Com o texto da seleção aberto, o botão anda para a direita e o
       menu pode passar da borda da tela: desloca para caber. */
    const menu = document.getElementById(`kanban-filter-${kind}-menu`);
    if (menu) {
      menu.style.left = "";
      const rect = menu.getBoundingClientRect();
      let shift = Math.min(0, window.innerWidth - 8 - rect.right);
      if (rect.left + shift < 8) shift = 8 - rect.left;
      if (shift) menu.style.left = `${shift}px`;
    }
    document.querySelector(`#kanban-filter-${kind} .kanban-filter-option.is-selected`)
      ?.focus({ preventScroll: true });
  },

  closeFilterMenus() {
    if (!this.openFilterMenu) return;
    this.openFilterMenu = null;
    document.querySelectorAll(".kanban-filter.is-open")
      .forEach(el => el.classList.remove("is-open"));
    /* Só os botões da barra: os ícones do modal usam a mesma classe,
       mas têm estado próprio (closeCardMetaMenus). */
    document.querySelectorAll(".kanban-filter .kanban-filter-btn")
      .forEach(el => el.setAttribute("aria-expanded", "false"));
  },

  updateClearFiltersSlot() {
    const slot = document.getElementById("kanban-clear-filters-slot");
    if (slot) {
      slot.innerHTML = this.hasActiveFilter()
        ? '<button type="button" class="kanban-btn is-clear" onclick="KanbanBoard.clearFilters()">Limpar filtros</button>'
        : "";
    }
  },

  /* -------------------- RENDERIZAÇÃO DO WORKSPACE -------------------- */
  renderWorkspace() {
    const main = document.getElementById("main-content");
    if (!main) return;
    if (!this.kanban) this.loadSeed();
    this.bindGlobalEvents();

    main.innerHTML = `
      <div id="kanban-workspace" class="kanban-workspace${this.kanbanFullscreen ? " is-kanban-fullscreen" : ""}" onclick="KanbanBoard.closeListMenus(); KanbanBoard.closeSettingsPopover(); KanbanBoard.closeFilterMenus()">
        <div class="kanban-toolbar">
          <div class="kanban-toolbar-group grow">
            <div id="kanban-search" role="search"
              class="kanban-search${this.searchOpen ? " is-open" : ""}${this.searchQuery.trim() ? " has-query" : ""}">
              <button type="button" id="kanban-search-toggle-btn" class="kanban-search-toggle"
                onclick="KanbanBoard.toggleSearch()"
                title="${this.searchOpen ? "Fechar busca" : "Buscar cartões"}"
                aria-label="${this.searchOpen ? "Fechar busca" : "Buscar cartões"}"
                aria-expanded="${this.searchOpen ? "true" : "false"}"
                aria-controls="kanban-search-input">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z"/></svg>
              </button>
              <div id="kanban-search-field-wrap" class="kanban-search-field-wrap"
                aria-hidden="${this.searchOpen ? "false" : "true"}">
                <input id="kanban-search-input" class="kanban-field" type="text" value="${escapeHtml(this.searchQuery)}"
                  tabindex="${this.searchOpen ? "0" : "-1"}" autocomplete="off"
                  oninput="KanbanBoard.setSearch(this.value)"
                  onkeydown="KanbanBoard.onSearchKeyDown(event)"
                  placeholder="Buscar cartões ou etiquetas..." aria-label="Buscar cartões ou etiquetas" />
              </div>
            </div>

            ${this.buildFilterDropdownHTML("label")}

            ${this.buildFilterDropdownHTML("priority")}

            <span id="kanban-clear-filters-slot">${this.hasActiveFilter() ? `
              <button type="button" class="kanban-btn is-clear" onclick="KanbanBoard.clearFilters()">Limpar filtros</button>
            ` : ""}</span>
          </div>

          <div class="kanban-toolbar-group">
            <button type="button" class="kanban-btn is-primary is-icon-only" onclick="KanbanBoard.openNewListComposer()"
              title="Nova lista" aria-label="Nova lista">
              <svg fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
            </button>
          </div>
        </div>

        <div id="kanban-board-scroll" class="kanban-board-scroll" oncontextmenu="event.preventDefault()">
          ${this.buildColumnsHTML()}
        </div>
        <!-- Janela flutuante de configurações do Quadro (padrão da Lousa) -->
        <div id="kanban-settings-popover" onpointerdown="event.stopPropagation()" onwheel="event.stopPropagation()"
          onclick="event.stopPropagation()"
          class="kanban-settings-popover${this.settingsOpen ? "" : " hidden"}">${this.settingsOpen ? this.buildSettingsPopoverHTML() : ""}</div>

        <!-- Botões flutuantes (Tela cheia + Configurações), empilhados como na Lousa -->
        <div class="kanban-fab-stack" onpointerdown="event.stopPropagation()">
          <button type="button" id="kanban-fullscreen-btn" class="board-fullscreen-btn"
            onclick="event.stopPropagation(); KanbanBoard.toggleKanbanFullscreen()"
            title="${this.kanbanFullscreen ? "Sair da tela cheia (Esc)" : "Tela cheia do quadro"}"
            aria-label="${this.kanbanFullscreen ? "Sair da tela cheia" : "Tela cheia do quadro"}"
            aria-pressed="${this.kanbanFullscreen ? "true" : "false"}">
            ${this.kanbanFullscreen
              ? '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 9V4H4M15 9V4h5M9 15v5H4M15 15v5h5"/></svg>'
              : '<svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'}
          </button>
          <button type="button" id="kanban-settings-fab" class="board-settings-fab"
            onclick="event.stopPropagation(); KanbanBoard.toggleSettingsPopover()"
            title="Configurações do quadro"
            aria-label="Configurações do quadro"
            aria-expanded="${this.settingsOpen ? "true" : "false"}">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round"
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path stroke-linecap="round" stroke-linejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </div>
    `;
  },

  renderBoardColumns() {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) {
      this.renderWorkspace();
      return;
    }
    const prevScrollLeft = scroll.scrollLeft;
    scroll.innerHTML = this.buildColumnsHTML();
    scroll.scrollLeft = prevScrollLeft;
  },

  buildColumnsHTML() {
    if (!this.kanban) return "";
    const lists = this.kanban.lists || [];
    const filtering = this.hasActiveFilter();

    const colsHtml = lists.map((list, idx) => {
      const cards = this.getListCards(list.id, true);
      const totalInList = this.getListCards(list.id, false).length;
      const totalCardsInList = this.countAllListCards(list.id);
      const isEditingTitle = this.editingListTitleId === list.id;
      const isMenuOpen = this.openListMenuId === list.id;
      const isAddingCard = this.addingCardListId === list.id;

      return `
        <section class="kanban-column" data-kanban-list-id="${escapeHtml(list.id)}">
          <div class="kanban-column-header">
            <div class="kanban-list-drag-handle" title="Arrastar para reordenar lista">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01"/>
              </svg>
            </div>

            ${isEditingTitle ? `
              <input id="kanban-list-title-input-${escapeHtml(list.id)}" class="kanban-list-title-input" type="text"
                value="${escapeHtml(list.title)}" aria-label="Nome da lista"
                onkeydown="KanbanBoard.onListTitleKeyDown(event, '${escapeHtml(list.id)}')"
                onblur="KanbanBoard.commitListTitle('${escapeHtml(list.id)}', this.value)" />
            ` : `
              <button type="button" class="kanban-list-title" onclick="KanbanBoard.beginEditListTitle('${escapeHtml(list.id)}')"
                title="Clique para renomear">${escapeHtml(list.title)}</button>
            `}

            <span class="kanban-list-count">${filtering ? `${cards.length}/${totalInList}` : totalInList}</span>

            <div class="kanban-list-menu-wrap" onclick="event.stopPropagation()">
              <button type="button" class="kanban-icon-btn" onclick="KanbanBoard.toggleListMenu('${escapeHtml(list.id)}')"
                title="Opções da lista" aria-label="Opções da lista ${escapeHtml(list.title)}">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M12 5v.01M12 12v.01M12 19v.01"/>
                </svg>
              </button>
              ${isMenuOpen ? `
                <div class="kanban-list-menu">
                  <button type="button" onclick="KanbanBoard.beginEditListTitle('${escapeHtml(list.id)}')">Renomear lista</button>
                  <button type="button" onclick="KanbanBoard.openAddCard('${escapeHtml(list.id)}')">Adicionar cartão</button>
                  ${idx > 0 ? `<button type="button" onclick="KanbanBoard.moveList('${escapeHtml(list.id)}', -1)">Mover para esquerda</button>` : ""}
                  ${idx < lists.length - 1 ? `<button type="button" onclick="KanbanBoard.moveList('${escapeHtml(list.id)}', 1)">Mover para direita</button>` : ""}
                  ${totalCardsInList > 0 ? `<button type="button" class="is-warn" onclick="KanbanBoard.promptClearList('${escapeHtml(list.id)}')">Limpar cartões (${totalCardsInList})</button>` : ""}
                  <button type="button" class="is-danger" onclick="KanbanBoard.promptDeleteList('${escapeHtml(list.id)}')">Excluir lista</button>
                </div>
              ` : ""}
            </div>
          </div>

          <div class="kanban-cards-list" data-kanban-cards-host="${escapeHtml(list.id)}">
            ${cards.map(c => this.buildCardHTML(c)).join("")}
          </div>

          <div class="kanban-column-footer">
            ${isAddingCard ? `
              <div class="kanban-composer">
                <textarea id="kanban-new-card-title-${escapeHtml(list.id)}" rows="2"
                  onkeydown="KanbanBoard.onNewCardKeyDown(event, '${escapeHtml(list.id)}')"
                  placeholder="Título do cartão... (Enter para adicionar)"
                  aria-label="Título do novo cartão"></textarea>
                <div class="kanban-composer-actions">
                  <button type="button" class="kanban-btn is-primary" onclick="KanbanBoard.submitNewCard('${escapeHtml(list.id)}', false)">Adicionar</button>
                  <button type="button" class="kanban-btn is-clear" onclick="KanbanBoard.cancelAddCard()">Cancelar</button>
                </div>
              </div>
            ` : `
              <button type="button" class="kanban-add-card-btn" onclick="KanbanBoard.openAddCard('${escapeHtml(list.id)}')">
                <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
                <span>Adicionar cartão</span>
              </button>
            `}
          </div>
        </section>
      `;
    }).join("");

    const addListHtml = this.addingListOpen ? `
      <div class="kanban-column kanban-new-list-box">
        <div class="kanban-composer">
          <input id="kanban-new-list-input" type="text"
            onkeydown="KanbanBoard.onNewListKeyDown(event)"
            placeholder="Nome da nova lista..." aria-label="Nome da nova lista" />
          <div class="kanban-composer-actions">
            <button type="button" class="kanban-btn is-primary" onclick="KanbanBoard.submitNewList()">Criar lista</button>
            <button type="button" class="kanban-btn is-clear" onclick="KanbanBoard.cancelNewList()">Cancelar</button>
          </div>
        </div>
      </div>
    ` : `
      <button type="button" class="kanban-add-list-btn" onclick="KanbanBoard.openNewListComposer()"
        title="Adicionar outra lista" aria-label="Adicionar outra lista">
        <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg>
      </button>
    `;

    return colsHtml + addListHtml;
  },

  /* Cartão solto ou filho: só o artigo. Pai: artigo em destaque +
     filhos abaixo, dentro de um invólucro que anima ao expandir. */
  buildCardHTML(card) {
    const children = this.isTopLevelCard(card) ? this.getChildren(card.id) : [];
    if (!children.length) return this.buildCardInnerHTML(card, {});

    const filtering = this.hasActiveFilter();
    /* Com filtro ativo o grupo abre sozinho para o filho que casou
       aparecer; se o pai casou, mostra todos os filhos. */
    const visibleChildren = filtering && !this.matchesFilters(card)
      ? children.filter(k => this.matchesFilters(k))
      : children;
    const collapsed = !!card.groupCollapsed && !filtering;
    return `
      <div class="kanban-group ${collapsed ? "is-collapsed" : "is-expanded"}${this._justGroupedId === card.id ? " is-just-formed" : ""}"
        data-kanban-group-id="${escapeHtml(card.id)}">
        ${this.buildCardInnerHTML(card, { childCount: children.length, collapsed })}
        <div class="kanban-group-children" data-kanban-group-children="${escapeHtml(card.id)}"
          ${collapsed ? 'inert aria-hidden="true"' : ""}>
          <div class="kanban-group-children-inner">
            <div class="kanban-group-children-pad">
              ${visibleChildren.map(k => this.buildCardInnerHTML(k, { isChild: true })).join("")}
            </div>
          </div>
        </div>
      </div>
    `;
  },

  buildCardInnerHTML(card, { isChild = false, childCount = 0, collapsed = false } = {}) {
    const labels = (card.labelIds || [])
      .map(lid => this.kanban.labels.find(l => l.id === lid))
      .filter(Boolean);
    const checklist = Array.isArray(card.checklist) ? card.checklist : [];
    const chkDone = checklist.filter(i => i.done).length;
    const due = this.getDueBadgeInfo(card.dueDate);
    const refInfo = this.showPaperRef ? this.getPaperRefDisplay(card.paperRef) : null;
    const hasDesc = !!(card.description && card.description.trim());
    const prio = card.priority && card.priority !== "none" ? card.priority : null;

    const coverImage = typeof card.coverImage === "string" && card.coverImage.startsWith("data:image/")
      ? card.coverImage : "";
    /* Cor personalizada (HEX validado) pinta a faixa direto; predefinida usa a classe. */
    const customCover = this.isCustomCoverColor(card.coverColor) ? card.coverColor.toLowerCase() : "";
    return `
      <article class="kanban-card ${coverImage ? "has-cover-image" : ""}${childCount ? " is-group-parent" : ""}${isChild ? " is-group-child" : ""}${this._justAddedChildIds.includes(card.id) ? " is-just-added" : ""}" data-kanban-card-id="${escapeHtml(card.id)}"
        ${coverImage ? `style="--kb-cover-image:url('${escapeHtml(coverImage)}')"` : ""}
        onclick="KanbanBoard.onCardClick(event, '${escapeHtml(card.id)}')">
        <span class="kanban-group-drop-chip" aria-hidden="true">
          <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg>
          Soltar para agrupar
        </span>
        ${!coverImage && customCover ? `<div class="kanban-card-cover" style="background-color:${customCover}"></div>`
          : !coverImage && card.coverColor ? `<div class="kanban-card-cover kb-bg-${escapeHtml(card.coverColor)}"></div>` : ""}
        <div class="kanban-card-body">
          ${!this.compactMode && labels.length ? `
            <div class="kanban-card-labels">
              ${labels.map(l => {
                const pill = this.labelPillColors(l.color);
                return pill
                  ? `<span class="kanban-label-pill" style="background-color:${pill.bg};color:${pill.fg}">${escapeHtml(l.name)}</span>`
                  : `<span class="kanban-label-pill kb-pill-${escapeHtml(l.color || "indigo")}">${escapeHtml(l.name)}</span>`;
              }).join("")}
            </div>
          ` : ""}

          <div class="kanban-card-title">${escapeHtml(card.title)}</div>

          ${!this.compactMode && (hasDesc || checklist.length || due || prio || refInfo) ? `
            <div class="kanban-card-meta">
              ${prio ? `<span class="kanban-meta-chip kanban-prio-${escapeHtml(prio)}">${escapeHtml(this.PRIORITY_DEFS[prio]?.label || prio)}</span>` : ""}

              ${due ? `
                <span title="${escapeHtml(due.title)}" class="kanban-meta-chip kanban-due-${due.status}">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"/>
                  </svg>
                  <span>${escapeHtml(due.text)}</span>
                </span>
              ` : ""}

              ${hasDesc ? `
                <span title="Possui descrição" class="kanban-meta-chip kanban-meta-neutral">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h10"/>
                  </svg>
                </span>
              ` : ""}

              ${checklist.length ? `
                <span class="kanban-meta-chip ${chkDone === checklist.length ? "kanban-due-done" : "kanban-meta-neutral"}">
                  <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"/>
                  </svg>
                  <span>${chkDone}/${checklist.length}</span>
                </span>
              ` : ""}

              ${refInfo ? `
                <button type="button" class="kanban-meta-chip kanban-ref-chip"
                  onclick="event.stopPropagation(); KanbanBoard.jumpToPaperRef('${escapeHtml(card.paperRef.kind)}', '${escapeHtml(card.paperRef.id)}')"
                  title="Ir para ${escapeHtml(refInfo.kindLabel)}: ${escapeHtml(refInfo.label)}">
                  <span>${escapeHtml(refInfo.kindLabel)}: ${escapeHtml(refInfo.label)}</span>
                </button>
              ` : ""}
            </div>
          ` : ""}
        </div>
        ${childCount ? `
          <button type="button" class="kanban-group-toggle"
            onclick="KanbanBoard.toggleGroup(event, '${escapeHtml(card.id)}')"
            aria-expanded="${collapsed ? "false" : "true"}"
            aria-label="${collapsed ? "Expandir" : "Recolher"} ${childCount} cartão(ões) agrupado(s) em ${escapeHtml(card.title)}"
            title="${collapsed ? "Mostrar cartões agrupados" : "Ocultar cartões agrupados"}">
            <span class="kanban-group-toggle-label">
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5"/></svg>
              <span>${childCount} ${childCount === 1 ? "cartão agrupado" : "cartões agrupados"}</span>
            </span>
            <span class="kanban-group-chevron" aria-hidden="true">
              <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </span>
          </button>
        ` : ""}
      </article>
    `;
  },

  /* -------------------- FILTROS E AÇÕES DA BARRA -------------------- */
  /* Abre/fecha a busca sem re-renderizar a barra: só alterna a classe
     .is-open e o CSS anima a largura, empurrando os filtros à direita.
     Colapsar mantém o texto buscado (o pontinho na lupa avisa). */
  toggleSearch(forceState) {
    this.searchOpen = typeof forceState === "boolean" ? forceState : !this.searchOpen;
    const box = document.getElementById("kanban-search");
    if (!box) return;
    const btn = document.getElementById("kanban-search-toggle-btn");
    const wrap = document.getElementById("kanban-search-field-wrap");
    const input = document.getElementById("kanban-search-input");
    if (!this.searchOpen && input && document.activeElement === input && btn) btn.focus();
    box.classList.toggle("is-open", this.searchOpen);
    if (btn) {
      const lbl = this.searchOpen ? "Fechar busca" : "Buscar cartões";
      btn.title = lbl;
      btn.setAttribute("aria-label", lbl);
      btn.setAttribute("aria-expanded", this.searchOpen ? "true" : "false");
    }
    if (wrap) wrap.setAttribute("aria-hidden", this.searchOpen ? "false" : "true");
    if (input) {
      input.tabIndex = this.searchOpen ? 0 : -1;
      if (this.searchOpen) {
        input.focus({ preventScroll: true });
        input.select();
      }
    }
  },

  onSearchKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      this.toggleSearch(false);
    }
  },

  setSearch(val) {
    this.searchQuery = val || "";
    const box = document.getElementById("kanban-search");
    if (box) box.classList.toggle("has-query", !!this.searchQuery.trim());
    this.renderBoardColumns();
    /* Atualiza o botão "Limpar filtros" sem re-renderizar a barra,
       para não perder o foco do campo de busca enquanto digita. */
    this.updateClearFiltersSlot();
  },

  /* Escolher no menu fecha o menu e atualiza só o botão do filtro e as
     colunas — assim o texto abre/fecha ao lado do símbolo animando,
     em vez de a barra inteira ser redesenhada de uma vez. */
  setLabelFilter(val) {
    this.filterLabelId = val || "all";
    this.applyFilterSelection("label");
  },

  setPriorityFilter(val) {
    this.filterPriority = val || "all";
    this.applyFilterSelection("priority");
  },

  applyFilterSelection(kind) {
    if (!document.getElementById(`kanban-filter-${kind}-btn`)) {
      this.openFilterMenu = null;
      this.renderWorkspace();
      return;
    }
    const focusWasInMenu = !!document.activeElement?.closest?.(".kanban-filter-menu");
    this.closeFilterMenus();
    this.syncFilterButtons();
    this.renderBoardColumns();
    this.updateClearFiltersSlot();
    if (focusWasInMenu) {
      document.getElementById(`kanban-filter-${kind}-btn`)?.focus({ preventScroll: true });
    }
  },

  clearFilters() {
    this.searchQuery = "";
    this.filterLabelId = "all";
    this.filterPriority = "all";
    this.closeFilterMenus();
    if (!document.getElementById("kanban-filter-label-btn")) {
      this.renderWorkspace();
      return;
    }
    const input = document.getElementById("kanban-search-input");
    if (input) input.value = "";
    document.getElementById("kanban-search")?.classList.remove("has-query");
    this.syncFilterButtons();
    this.renderBoardColumns();
    this.updateClearFiltersSlot();
  },

  toggleCompactMode() {
    this.compactMode = !this.compactMode;
    this.renderWorkspace();
  },

  /* Liga/desliga a visualização do vínculo com o artigo: o campo no
     modal do cartão e o selo nos cartões do quadro. Os vínculos já
     salvos são mantidos, só deixam de ser mostrados. */
  toggleShowPaperRef() {
    this.showPaperRef = !this.showPaperRef;
    this.syncPaperRefFieldVisibility();
    this.renderWorkspace();
  },

  syncPaperRefFieldVisibility() {
    document.getElementById("kanban-card-ref-field")
      ?.classList.toggle("hidden", !this.showPaperRef);
    const subtitle = document.getElementById("kanban-card-modal-subtitle");
    if (subtitle) {
      subtitle.textContent = this.showPaperRef
        ? "Edite título, etiquetas, checklist, descrição (Markdown + LaTeX) e vínculo com o artigo."
        : "Edite título, etiquetas, checklist e descrição (Markdown + LaTeX).";
    }
  },

  generateCardsFromSections() {
    if (!CURRENT_PAPER || !Array.isArray(CURRENT_PAPER.sections) || !this.kanban) return;
    if (!this.kanban.lists.length) {
      this.kanban.lists.push({ id: this.genId("lst"), title: "A Fazer", collapsed: false });
    }
    const targetListId = this.kanban.lists[0].id;
    const existingRefs = new Set(
      this.kanban.cards
        .filter(c => c.paperRef?.kind === "section" && c.paperRef.id)
        .map(c => c.paperRef.id)
    );
    const sections = [...CURRENT_PAPER.sections].sort((a, b) => (a.order || 0) - (b.order || 0));
    let nextOrder = this.getListCards(targetListId, false).length;
    let added = 0;

    for (const sec of sections) {
      if (existingRefs.has(sec.id)) continue;
      const now = new Date().toISOString();
      this.kanban.cards.push({
        id: this.genId("card"),
        listId: targetListId,
        order: nextOrder++,
        title: sec.title || sec.id,
        description: sec.summary || "",
        coverColor: "",
        coverImage: "",
        labelIds: [],
        dueDate: "",
        priority: "none",
        paperRef: { kind: "section", id: sec.id },
        checklist: [],
        parentId: null,
        groupCollapsed: false,
        createdAt: now,
        updatedAt: now
      });
      added++;
    }

    if (!added) {
      showToast("Todas as seções já possuem cartões vinculados.", "info");
      return;
    }
    this.scheduleSave();
    this.renderWorkspace();
    showToast(`${added} cartão(ões) criado(s) a partir das seções.`, "success");
  },

  /* -------------------- LISTAS: CRIAR, RENOMEAR, MOVER, EXCLUIR -------------------- */
  openNewListComposer() {
    this.addingListOpen = true;
    this.addingCardListId = null;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById("kanban-new-list-input");
      inp?.focus();
      inp?.scrollIntoView({ behavior: "smooth", inline: "end", block: "nearest" });
    });
  },

  onNewListKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.submitNewList();
    } else if (e.key === "Escape") {
      this.cancelNewList();
    }
  },

  submitNewList() {
    const inp = document.getElementById("kanban-new-list-input");
    const title = (inp?.value || "").trim();
    if (!title) {
      showToast("Digite um nome para a lista.", "error");
      inp?.focus();
      return;
    }
    this.kanban.lists.push({ id: this.genId("lst"), title, collapsed: false });
    this.addingListOpen = false;
    this.scheduleSave();
    this.renderBoardColumns();
  },

  cancelNewList() {
    this.addingListOpen = false;
    this.renderBoardColumns();
  },

  toggleListMenu(listId) {
    this.closeFilterMenus();
    this.openListMenuId = this.openListMenuId === listId ? null : listId;
    this.renderBoardColumns();
  },

  closeListMenus() {
    if (this.openListMenuId) {
      this.openListMenuId = null;
      this.renderBoardColumns();
    }
  },

  beginEditListTitle(listId) {
    this.editingListTitleId = listId;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      const inp = document.getElementById(`kanban-list-title-input-${listId}`);
      if (inp) {
        inp.focus();
        inp.select();
      }
    });
  },

  onListTitleKeyDown(e, listId) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.commitListTitle(listId, e.target.value);
    } else if (e.key === "Escape") {
      this.editingListTitleId = null;
      this.renderBoardColumns();
    }
  },

  commitListTitle(listId, rawTitle) {
    if (this.editingListTitleId !== listId) return;
    this.editingListTitleId = null;
    const title = (rawTitle || "").trim();
    const list = this.kanban.lists.find(l => l.id === listId);
    if (list && title && list.title !== title) {
      list.title = title;
      this.scheduleSave();
    }
    this.renderBoardColumns();
  },

  moveList(listId, delta) {
    this.openListMenuId = null;
    const idx = this.kanban.lists.findIndex(l => l.id === listId);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= this.kanban.lists.length) return;
    const [moved] = this.kanban.lists.splice(idx, 1);
    this.kanban.lists.splice(target, 0, moved);
    this.scheduleSave();
    this.renderBoardColumns();
  },

  promptClearList(listId) {
    this.openListMenuId = null;
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = `Remover todos os cartões da lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Cartões da lista removidos.", "info");
      };
      openModal("confirm-modal");
    }
  },

  promptDeleteList(listId) {
    this.openListMenuId = null;
    const list = this.kanban.lists.find(l => l.id === listId);
    if (!list) return;
    const count = this.countAllListCards(listId);
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    if (textEl && btn) {
      textEl.textContent = count
        ? `Excluir a lista "${list.title}" e seus ${count} cartão(ões)?`
        : `Excluir a lista "${list.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        this.kanban.lists = this.kanban.lists.filter(l => l.id !== listId);
        this.kanban.cards = this.kanban.cards.filter(c => c.listId !== listId);
        this.scheduleSave();
        this.renderWorkspace();
        showToast("Lista excluída.", "info");
      };
      openModal("confirm-modal");
    }
  },

  /* -------------------- CARTÕES: CRIAR INLINE -------------------- */
  openAddCard(listId) {
    this.addingCardListId = listId;
    this.addingListOpen = false;
    this.openListMenuId = null;
    this.renderBoardColumns();
    requestAnimationFrame(() => {
      document.getElementById(`kanban-new-card-title-${listId}`)?.focus();
    });
  },

  onNewCardKeyDown(e, listId) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      this.submitNewCard(listId, true);
    } else if (e.key === "Escape") {
      this.cancelAddCard();
    }
  },

  submitNewCard(listId, keepOpen = false) {
    const ta = document.getElementById(`kanban-new-card-title-${listId}`);
    const title = (ta?.value || "").trim();
    if (!title) {
      showToast("Digite um título para o cartão.", "error");
      ta?.focus();
      return;
    }
    const order = this.getListCards(listId, false).length;
    const now = new Date().toISOString();
    this.kanban.cards.push({
      id: this.genId("card"),
      listId,
      order,
      title,
      description: "",
      coverColor: "",
      coverImage: "",
      labelIds: [],
      dueDate: "",
      priority: "none",
      paperRef: null,
      checklist: [],
      parentId: null,
      groupCollapsed: false,
      createdAt: now,
      updatedAt: now
    });
    this.addingCardListId = keepOpen ? listId : null;
    this.scheduleSave();
    this.renderWorkspace();
    if (keepOpen) {
      requestAnimationFrame(() => {
        document.getElementById(`kanban-new-card-title-${listId}`)?.focus();
      });
    }
  },

  cancelAddCard() {
    this.addingCardListId = null;
    this.renderBoardColumns();
  },

  onCardClick(e, cardId) {
    if (Date.now() < this._suppressClickUntil) return;
    if (e.target.closest("button")) return;
    this.openCardModal(cardId);
  },

  /* -------------------- MODAL DO CARTÃO -------------------- */
  openCardModal(cardId) {
    const card = this.kanban?.cards.find(c => c.id === cardId);
    if (!card) return;

    this.editingCardId = card.id;
    this.modalCoverColor = card.coverColor || "";
    this.modalCoverImage = card.coverImage || "";
    this.coverDeleteArmedId = null;
    this.cancelCoverPress();
    this.closeCustomColorPicker();
    this.modalLabelIds = new Set(Array.isArray(card.labelIds) ? card.labelIds : []);
    this.modalChecklist = Array.isArray(card.checklist)
      ? card.checklist.map(i => ({ id: i.id || this.genId("chk"), text: i.text || "", done: !!i.done }))
      : [];

    this.modalPriority = card.priority || "none";
    this.modalDueDate = card.dueDate || "";
    this.closeCardMetaMenus();
    this.syncCardMetaPickers();

    document.getElementById("kanban-card-title-input").value = card.title || "";
    document.getElementById("kanban-card-desc-input").value = card.description || "";
    document.getElementById("kanban-card-chk-input").value = "";
    document.getElementById("kanban-new-label-name").value = "";
    this.setNewLabelFormExpanded(false);

    this.populatePaperRefSelect(card.paperRef);
    this.syncPaperRefFieldVisibility();
    this.renderModalCoverPicker();
    this.renderModalLabelsPicker();
    this.renderModalChecklist();
    this.setCardDescEditMode(false);
    this.setCardDescCollapsed(false);

    openModal("kanban-card-modal");
  },

  /* ------------- PRIORIDADE E PRAZO DO MODAL (ÍCONES) ------------- */
  /* Mesmo comportamento dos filtros do menu superior: sem valor é só
     o símbolo; com valor, o texto abre ao lado do símbolo tingido com
     a cor da prioridade ou do estado do prazo. A sincronização é no
     lugar (sem redesenhar), para o texto animar ao abrir/fechar. */
  syncCardMetaPickers() {
    const prioBtn = document.getElementById("kb-card-priority-btn");
    if (prioBtn) {
      const def = this.PRIORITY_DEFS[this.modalPriority];
      const sel = this.modalPriority !== "none" && def
        ? { text: def.label, activeClass: `kanban-prio-${this.modalPriority}` }
        : null;
      prioBtn.classList.remove(...[...prioBtn.classList]
        .filter(c => c.startsWith("kanban-prio-")));
      prioBtn.classList.toggle("is-active", !!sel);
      if (sel) {
        prioBtn.classList.add(sel.activeClass);
        const valueEl = prioBtn.querySelector(".kanban-filter-value > span");
        if (valueEl) valueEl.textContent = sel.text;
      }
      const label = sel ? `Prioridade: ${sel.text}` : "Prioridade";
      prioBtn.title = label;
      prioBtn.setAttribute("aria-label", label);
      document.querySelectorAll("[data-card-priority]").forEach(opt => {
        const selected = opt.dataset.cardPriority === this.modalPriority;
        opt.classList.toggle("is-selected", selected);
        opt.setAttribute("aria-selected", selected ? "true" : "false");
      });
    }

    const dueBtn = document.getElementById("kb-card-due-btn");
    if (dueBtn) {
      const info = this.getDueBadgeInfo(this.modalDueDate);
      const [y, m, d] = (this.modalDueDate || "").split("-");
      const sel = info && y && m && d
        ? { text: `${d}/${m}/${y}`, activeClass: `kanban-due-${info.status}` }
        : null;
      dueBtn.classList.remove(...[...dueBtn.classList]
        .filter(c => c.startsWith("kanban-due-")));
      dueBtn.classList.toggle("is-active", !!sel);
      if (sel) {
        dueBtn.classList.add(sel.activeClass);
        const valueEl = dueBtn.querySelector(".kanban-filter-value > span");
        if (valueEl) valueEl.textContent = sel.text;
      }
      const label = sel ? `Prazo: ${sel.text}` : "Prazo";
      dueBtn.title = label;
      dueBtn.setAttribute("aria-label", label);

      const input = document.getElementById("kb-card-due-input");
      if (input && input.value !== this.modalDueDate) input.value = this.modalDueDate;
      document.querySelectorAll("[data-due-offset]").forEach(opt => {
        const selected = this.modalDueDate === dueInDays(Number(opt.dataset.dueOffset));
        opt.classList.toggle("is-selected", selected);
        opt.setAttribute("aria-pressed", selected ? "true" : "false");
      });
      document.querySelectorAll("[data-due-hint]").forEach(hint => {
        const [, hm, hd] = dueInDays(Number(hint.dataset.dueHint)).split("-");
        hint.textContent = `${hd}/${hm}`;
      });
      const clearOpt = document.querySelector("[data-due-clear]");
      if (clearOpt) {
        const selected = !this.modalDueDate;
        clearOpt.classList.toggle("is-selected", selected);
        clearOpt.setAttribute("aria-pressed", selected ? "true" : "false");
      }
    }
  },

  toggleCardMetaMenu(kind) {
    if (this.openCardMetaMenu === kind) {
      this.closeCardMetaMenus();
      return;
    }
    this.openCardMetaMenu = kind;
    for (const k of ["priority", "due"]) {
      document.getElementById(`kb-card-${k}`)
        ?.classList.toggle("is-open", k === kind);
      document.getElementById(`kb-card-${k}-btn`)
        ?.setAttribute("aria-expanded", k === kind ? "true" : "false");
    }
    /* Com o texto do valor aberto, o ícone anda para a direita e o
       menu pode passar da borda da tela: desloca para caber, como
       nos filtros da barra. */
    const menu = document.getElementById(`kb-card-${kind}-menu`);
    if (menu) {
      menu.style.left = "";
      const rect = menu.getBoundingClientRect();
      let shift = Math.min(0, window.innerWidth - 8 - rect.right);
      if (rect.left + shift < 8) shift = 8 - rect.left;
      if (shift) menu.style.left = `${shift}px`;
    }
    const selected = document.querySelector(`#kb-card-${kind} .kanban-filter-option.is-selected`);
    if (selected) selected.focus({ preventScroll: true });
    else if (kind === "due") {
      document.getElementById("kb-card-due-input")?.focus({ preventScroll: true });
    }
  },

  closeCardMetaMenus() {
    if (!this.openCardMetaMenu) return;
    this.openCardMetaMenu = null;
    document.querySelectorAll(".kb-card-meta.is-open")
      .forEach(el => el.classList.remove("is-open"));
    document.querySelectorAll(".kb-card-meta .kanban-filter-btn")
      .forEach(el => el.setAttribute("aria-expanded", "false"));
  },

  /* Escolher no menu fecha o menu e o texto abre/fecha ao lado do
     símbolo animando; o foco volta para o ícone. */
  setModalPriority(val) {
    this.modalPriority = this.PRIORITY_DEFS[val] ? val : "none";
    const focusWasInMenu = !!document.activeElement?.closest?.("#kb-card-priority-menu");
    this.closeCardMetaMenus();
    this.syncCardMetaPickers();
    if (focusWasInMenu) {
      document.getElementById("kb-card-priority-btn")?.focus({ preventScroll: true });
    }
  },

  setModalDueOffset(days) {
    this.setModalDueDate(dueInDays(days), true);
  },

  /* Atalhos e "Sem prazo" fecham o menu; a data específica mantém o
     menu aberto para ajustar, com o texto já atualizado no ícone. */
  setModalDueDate(val, closeMenu = false) {
    this.modalDueDate = val || "";
    const focusWasInMenu = !!document.activeElement?.closest?.("#kb-card-due-menu");
    if (closeMenu) this.closeCardMetaMenus();
    this.syncCardMetaPickers();
    if (closeMenu && focusWasInMenu) {
      document.getElementById("kb-card-due-btn")?.focus({ preventScroll: true });
    }
  },

  populatePaperRefSelect(currentRef) {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel) return;

    const paper = CURRENT_PAPER;
    if (!paper) {
      sel.innerHTML = '<option value="">Nenhum artigo aberto</option>';
      sel.disabled = true;
      if (goBtn) goBtn.classList.add("hidden");
      return;
    }

    sel.disabled = false;
    const sections = [...(paper.sections || [])].sort((a, b) => (a.order || 0) - (b.order || 0));
    const vault = paper.technical_vault || [];
    const glossary = paper.glossary || [];

    const curVal = currentRef?.kind && currentRef?.id ? `${currentRef.kind}:${currentRef.id}` : "";

    sel.innerHTML = [
      '<option value="">Nenhum vínculo</option>',
      sections.length ? `<optgroup label="Seções">${sections.map(s => `<option value="section:${escapeHtml(s.id)}">${escapeHtml(s.title || s.id)}</option>`).join("")}</optgroup>` : "",
      vault.length ? `<optgroup label="Cofre Técnico">${vault.map(v => `<option value="vault:${escapeHtml(v.id)}">${escapeHtml(v.label || v.id)}</option>`).join("")}</optgroup>` : "",
      glossary.length ? `<optgroup label="Glossário">${glossary.map(g => `<option value="glossary:${escapeHtml(g.id)}">${escapeHtml(g.display || g.term || g.id)}</option>`).join("")}</optgroup>` : ""
    ].join("");
    sel.value = curVal;
    this.syncPaperRefGoBtn();
  },

  syncPaperRefGoBtn() {
    const sel = document.getElementById("kanban-card-ref-select");
    const goBtn = document.getElementById("kanban-card-ref-go-btn");
    if (!sel || !goBtn) return;
    goBtn.classList.toggle("hidden", !sel.value);
  },

  jumpFromModalRef() {
    const val = document.getElementById("kanban-card-ref-select")?.value || "";
    if (!val.includes(":")) return;
    const [kind, ...rest] = val.split(":");
    const id = rest.join(":");
    closeModal("kanban-card-modal");
    this.jumpToPaperRef(kind, id);
  },

  /* Cor personalizada é guardada como HEX ("#rrggbb") no próprio
     coverColor (e, nas etiquetas, no color); qualquer outro valor é
     id de cor predefinida ou "". */
  isCustomCoverColor(value) {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
  },

  /* Selo de etiqueta de cor personalizada: fundo translúcido da cor e
     texto bem clareado dela, no mesmo espírito das classes .kb-pill-*
     (que continuam valendo para as cores predefinidas). Devolve null
     para cor predefinida, para quem chama usar a classe. */
  labelPillColors(color) {
    if (!this.isCustomCoverColor(color)) return null;
    const { r, g, b } = this.hexToRgb(color.toLowerCase());
    const lighten = (n) => Math.round(n + (255 - n) * 0.72);
    return {
      bg: `rgba(${r},${g},${b},.28)`,
      fg: `rgb(${lighten(r)},${lighten(g)},${lighten(b)})`
    };
  },

  /* Botão de cor da nova etiqueta: miolo na cor escolhida dentro do
     anel arco-íris (igual ao "+" da capa). */
  syncNewLabelColorBtn() {
    const btn = document.getElementById("kanban-new-label-color-btn");
    if (!btn) return;
    const hex = this.isCustomCoverColor(this.newLabelColor)
      ? this.newLabelColor.toLowerCase() : "#6366f1";
    btn.style.background =
      `linear-gradient(${hex},${hex}) padding-box, ` +
      `conic-gradient(from 210deg,#f43f5e,#f59e0b,#10b981,#0ea5e9,#6366f1,#a855f7,#f43f5e) border-box`;
    btn.style.color = this.contrastTextColor(hex);
    btn.title = "Cor da nova etiqueta";
    btn.setAttribute("aria-label", "Cor da nova etiqueta, trocar");
    btn.setAttribute("aria-expanded",
      this.customColorOpen && this.customColorTarget === "label" ? "true" : "false");
  },

  /* Paleta editável da capa (cópia de COLOR_DEFS na primeira leitura);
     as etiquetas seguem usando COLOR_DEFS, sem serem afetadas. */
  getCoverPalette() {
    if (!this.coverPalette) this.coverPalette = this.COLOR_DEFS.map(c => ({ ...c }));
    return this.coverPalette;
  },

  renderModalCoverPicker() {
    const host = document.getElementById("kanban-card-cover-picker");
    if (!host) return;
    const hasImage = !!this.modalCoverImage;
    const customColor = this.isCustomCoverColor(this.modalCoverColor)
      ? this.modalCoverColor.toLowerCase() : "";
    const hasCustom = !!customColor && !hasImage;
    host.innerHTML = [
      `<button type="button" class="kanban-cover-btn ${!this.modalCoverColor && !hasImage ? "is-active" : ""}"
        onclick="KanbanBoard.setModalCover('')" title="Sem capa" aria-label="Sem capa">×</button>`,
      ...this.getCoverPalette().map(c => `
        <span class="kanban-cover-swatch-wrap ${this.coverDeleteArmedId === c.id ? "is-armed" : ""}"
          data-cover-swatch="${c.id}">
          <button type="button" class="kanban-cover-btn kb-bg-${c.id} ${!hasImage && this.modalCoverColor === c.id ? "is-active" : ""}"
            data-cover-color="${c.id}"
            onpointerdown="KanbanBoard.onCoverSwatchPointerDown(event, '${c.id}')"
            onpointermove="KanbanBoard.onCoverSwatchPointerMove(event, '${c.id}')"
            onpointerup="KanbanBoard.onCoverSwatchPointerUp(event, '${c.id}')"
            onpointercancel="KanbanBoard.cancelCoverPress()"
            onpointerleave="KanbanBoard.cancelCoverPress()"
            oncontextmenu="event.preventDefault()"
            onkeydown="KanbanBoard.onCoverSwatchKeyDown(event, '${c.id}')"
            onclick="KanbanBoard.onCoverSwatchClick(event, '${c.id}')"
            title="${c.label} — segure para apagar" aria-label="Capa ${c.label}"></button>
          <button type="button" class="kanban-cover-delete"
            onclick="KanbanBoard.deleteCoverColor(event, '${c.id}')"
            title="Apagar cor ${c.label}" aria-label="Apagar cor ${c.label} da paleta">
            <svg fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </span>
      `),
      `<button type="button" id="kanban-cover-custom-btn"
        class="kanban-cover-btn is-custom ${hasCustom ? "has-custom is-active" : ""}"
        ${hasCustom ? `style="background:${customColor};color:${this.contrastTextColor(customColor)}"` : ""}
        onclick="KanbanBoard.toggleCustomColorPicker()"
        title="${hasCustom ? `Cor personalizada ${customColor.toUpperCase()}` : "Cor personalizada"}"
        aria-label="${hasCustom ? `Cor personalizada ${customColor.toUpperCase()}, trocar` : "Escolher cor personalizada"}"
        aria-haspopup="dialog" aria-expanded="${this.customColorOpen && this.customColorTarget === "cover" ? "true" : "false"}"
        aria-pressed="${hasCustom ? "true" : "false"}">
        <svg fill="none" stroke="currentColor" stroke-width="2.4" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M12 5v14M5 12h14"/></svg>
      </button>`,
      /* O próprio input[type=file] visível é o botão (ver CSS
         .kanban-cover-file-input): nada de label, input escondido ou
         .click() programático. O pointerdown só isola o toque dos
         handlers globais (fechar cor personalizada / desarmar o "×" /
         arrastar) e nunca chama preventDefault nem re-renderiza o
         picker — destruir este input entre o toque e o clique é o que
         impediria o seletor do aparelho de abrir. */
      `<input id="kanban-card-cover-image-input" type="file" accept="image/*"
        class="kanban-cover-file-input ${hasImage ? "has-image is-active" : ""}"
        ${hasImage ? `style="background-image:linear-gradient(rgba(2,6,23,.25),rgba(2,6,23,.25)),url('${escapeHtml(this.modalCoverImage)}')"` : ""}
        onpointerdown="KanbanBoard.onCoverImagePointerDown(event)"
        onclick="event.stopPropagation()"
        onchange="KanbanBoard.onModalCoverImageChange(event)"
        title="${hasImage ? "Trocar imagem de capa" : "Imagem de capa — toque para escolher do aparelho, ou cole/arraste uma imagem"}"
        aria-label="${hasImage ? "Trocar imagem de capa" : "Adicionar imagem de capa"}" />`,
      ...(hasImage ? [`
        <button type="button" class="kanban-cover-remove"
          onclick="KanbanBoard.removeModalCoverImage()">Remover imagem</button>
      `] : [])
    ].join("");
  },

  /* Cor e imagem são alternativas: escolher cor (ou sem capa) tira a imagem. */
  setModalCover(colorId) {
    this.modalCoverColor = colorId || "";
    this.modalCoverImage = "";
    this.coverDeleteArmedId = null;
    this.closeCustomColorPicker();
    this.renderModalCoverPicker();
  },

  /* ---------- Apagar cor predefinida da capa ----------
     Apertar e segurar (~500ms, toque ou mouse) numa cor faz aparecer o
     botãozinho "×" acima dela; clicar no "×" apaga a cor da paleta com
     animação de sumir. Clique normal continua selecionando a cor, e o
     clique que segue o toque longo é ignorado (não seleciona). Clicar
     em outro lugar ou Esc esconde o "×" sem apagar. */
  onCoverSwatchPointerDown(e, colorId) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (this._deletingCoverColorId) return;
    this.cancelCoverPress();
    const press = {
      id: colorId, pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY, fired: false, timer: null
    };
    press.timer = setTimeout(() => {
      if (this._coverPress !== press) return;
      press.fired = true;
      this._coverSuppressClickUntil = Date.now() + 800;
      this.armCoverDelete(colorId);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 500);
    this._coverPress = press;
  },

  /* Mover o dedo/mouse durante a espera cancela o toque longo. */
  onCoverSwatchPointerMove(e, colorId) {
    const press = this._coverPress;
    if (!press || press.id !== colorId || press.pointerId !== e.pointerId || press.fired) return;
    if (Math.hypot(e.clientX - press.startX, e.clientY - press.startY) > 10) {
      this.cancelCoverPress();
    }
  },

  onCoverSwatchPointerUp(e, colorId) {
    const press = this._coverPress;
    if (press && press.id === colorId && press.fired) {
      /* O clique logo após soltar o toque longo não seleciona a cor. */
      this._coverSuppressClickUntil = Date.now() + 350;
    }
    this.cancelCoverPress();
  },

  cancelCoverPress() {
    if (this._coverPress?.timer) clearTimeout(this._coverPress.timer);
    this._coverPress = null;
  },

  onCoverSwatchClick(e, colorId) {
    if (Date.now() < this._coverSuppressClickUntil) return;
    /* Com o "×" visível, clicar na própria cor só esconde o botãozinho. */
    if (this.coverDeleteArmedId === colorId) {
      this.disarmCoverDelete();
      return;
    }
    this.setModalCover(colorId);
  },

  /* Equivalente de teclado do toque longo: Delete/Backspace na cor
     focada mostra o "×" e já foca nele. */
  onCoverSwatchKeyDown(e, colorId) {
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    this.armCoverDelete(colorId);
    document.querySelector(`[data-cover-swatch="${colorId}"] .kanban-cover-delete`)
      ?.focus({ preventScroll: true });
  },

  armCoverDelete(colorId) {
    this.coverDeleteArmedId = colorId;
    document.querySelectorAll("[data-cover-swatch]").forEach(wrap => {
      wrap.classList.toggle("is-armed", wrap.dataset.coverSwatch === colorId);
    });
  },

  disarmCoverDelete() {
    if (!this.coverDeleteArmedId) return;
    this.coverDeleteArmedId = null;
    document.querySelectorAll("[data-cover-swatch].is-armed").forEach(wrap => {
      wrap.classList.remove("is-armed");
    });
  },

  /* Clicar fora da cor armada (inclusive em outra cor) esconde o "×". */
  bindCoverDeleteEvents() {
    if (this._coverDeleteBound) return;
    this._coverDeleteBound = true;
    document.addEventListener("pointerdown", (e) => {
      if (!this.coverDeleteArmedId) return;
      /* Toque no botão de imagem é isolado (onCoverImagePointerDown) */
      if (e.target.closest("#kanban-card-cover-image-input")) return;
      const wrap = e.target.closest("[data-cover-swatch]");
      if (wrap && wrap.dataset.coverSwatch === this.coverDeleteArmedId) return;
      this.disarmCoverDelete();
    });
  },

  deleteCoverColor(e, colorId) {
    e?.stopPropagation();
    if (this._deletingCoverColorId) return;
    const palette = this.getCoverPalette();
    if (!palette.some(c => c.id === colorId)) return;
    this.coverDeleteArmedId = null;

    /* Para onde vai o foco depois que a cor some. */
    const swatches = Array.from(document.querySelectorAll("[data-cover-color]"));
    const pos = swatches.findIndex(el => el.dataset.coverColor === colorId);
    const nextId = swatches[pos + 1]?.dataset.coverColor
      || swatches[pos - 1]?.dataset.coverColor || null;

    const finish = () => {
      const idx = palette.findIndex(c => c.id === colorId);
      if (idx >= 0) palette.splice(idx, 1);
      /* Se era a capa do cartão aberto, ele fica sem capa. */
      if (this.modalCoverColor === colorId) this.modalCoverColor = "";
      this._deletingCoverColorId = null;
      this.renderModalCoverPicker();
      const target = nextId
        ? document.querySelector(`[data-cover-color="${nextId}"]`)
        : document.getElementById("kanban-cover-custom-btn");
      target?.focus({ preventScroll: true });
    };

    const wrap = document.querySelector(`[data-cover-swatch="${colorId}"]`);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!wrap || reduced || !wrap.animate) {
      finish();
      return;
    }
    /* Encolhe e desvanece; como a largura anima, os botões vizinhos
       deslizam para fechar o espaço. A margem negativa come o gap. */
    this._deletingCoverColorId = colorId;
    wrap.classList.add("is-deleting");
    const anim = wrap.animate([
      { width: "36px", marginRight: "0px", opacity: "1", transform: "scale(1)" },
      { width: "0px", marginRight: "-8px", opacity: "0", transform: "scale(.35)" }
    ], { duration: 300, easing: "cubic-bezier(.4, 0, .2, 1)", fill: "forwards" });
    let finished = false;
    const once = () => { if (!finished) { finished = true; finish(); } };
    anim.onfinish = once;
    setTimeout(once, 400);
  },

  /* ---------- Cor personalizada: seletor do botão "+" ----------
     Quadrado de saturação/brilho + faixa de matiz + HEX + RGB, tudo
     sincronizado a partir de um rascunho em HSV (guardar em HSV evita
     perder o matiz ao passar por cinza/preto). A mesma janelinha serve
     à capa do cartão ("cover") e à cor da nova etiqueta ("label"):
     só vale no Aplicar; fechar de qualquer outro jeito descarta. */
  customColorAnchorId() {
    return this.customColorTarget === "label"
      ? "kanban-new-label-color-btn" : "kanban-cover-custom-btn";
  },

  toggleCustomColorPicker(target = "cover") {
    if (this.customColorOpen && this.customColorTarget === target) {
      this.closeCustomColorPicker(true);
    } else {
      this.openCustomColorPicker(target);
    }
  },

  openCustomColorPicker(target = "cover") {
    const pop = document.getElementById("kanban-custom-color-popover");
    if (!pop) return;
    this.customColorTarget = target === "label" ? "label" : "cover";
    /* Ponto de partida: na etiqueta, a cor já escolhida para ela; na
       capa, a cor atual (personalizada ou predefinida) ou, sem
       capa/imagem, o índigo da marca. */
    let startHex;
    if (this.customColorTarget === "label") {
      startHex = this.isCustomCoverColor(this.newLabelColor)
        ? this.newLabelColor : "#6366f1";
    } else {
      const preset = this.COLOR_DEFS.find(c => c.id === this.modalCoverColor);
      startHex = this.isCustomCoverColor(this.modalCoverColor)
        ? this.modalCoverColor
        : (preset ? preset.hex : "#6366f1");
    }
    this.customColorDraft = this.rgbToHsv(this.hexToRgb(startHex));
    this.customColorOpen = true;
    const title = this.customColorTarget === "label"
      ? "Cor da etiqueta" : "Cor personalizada";
    const titleEl = document.getElementById("kb-color-title");
    if (titleEl) titleEl.textContent = title;
    pop.setAttribute("aria-label", title);
    pop.classList.remove("hidden");
    document.getElementById("kanban-cover-custom-btn")
      ?.setAttribute("aria-expanded",
        this.customColorTarget === "cover" ? "true" : "false");
    this.syncNewLabelColorBtn();
    this.syncCustomColorUI();
    this.positionCustomColorPopover();
    document.getElementById("kb-color-sv")?.focus({ preventScroll: true });
  },

  closeCustomColorPicker(refocus = false) {
    const pop = document.getElementById("kanban-custom-color-popover");
    const wasOpen = this.customColorOpen;
    this.customColorOpen = false;
    if (pop) pop.classList.add("hidden");
    document.getElementById("kanban-cover-custom-btn")
      ?.setAttribute("aria-expanded", "false");
    this.syncNewLabelColorBtn();
    if (refocus && wasOpen) {
      document.getElementById(this.customColorAnchorId())?.focus({ preventScroll: true });
    }
  },

  applyCustomColor() {
    const { r, g, b } = this.hsvToRgb(this.customColorDraft);
    const hex = this.rgbToHex(r, g, b);
    if (this.customColorTarget === "label") {
      this.newLabelColor = hex;
      this.closeCustomColorPicker();
      this.syncNewLabelColorBtn();
      document.getElementById("kanban-new-label-color-btn")?.focus({ preventScroll: true });
      return;
    }
    this.modalCoverColor = hex;
    this.modalCoverImage = "";
    this.coverDeleteArmedId = null;
    this.closeCustomColorPicker();
    this.renderModalCoverPicker();
    document.getElementById("kanban-cover-custom-btn")?.focus({ preventScroll: true });
  },

  /* Janelinha fixa logo abaixo do botão que a abriu (acima, se não
     couber), sempre dentro da tela. */
  positionCustomColorPopover() {
    const pop = document.getElementById("kanban-custom-color-popover");
    const anchor = document.getElementById(this.customColorAnchorId());
    if (!pop || !anchor || !this.customColorOpen) return;
    const rect = anchor.getBoundingClientRect();
    const width = pop.offsetWidth;
    const height = pop.offsetHeight;
    const margin = 8;
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
    let top = rect.bottom + margin;
    if (top + height > window.innerHeight - margin) top = rect.top - height - margin;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  },

  /* Liga arrastar no quadrado/faixa, clique fora para fechar e
     reposicionamento em rolagem/redimensionamento. Uma vez só. */
  bindCustomColorEvents() {
    if (this._customColorBound) return;
    this._customColorBound = true;
    let dragging = null;
    for (const kind of ["sv", "hue"]) {
      const el = document.getElementById(kind === "sv" ? "kb-color-sv" : "kb-color-hue");
      if (!el) continue;
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        e.preventDefault();
        el.focus({ preventScroll: true });
        dragging = kind;
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        this.updateCustomColorFromPointer(kind, e);
      });
      el.addEventListener("pointermove", (e) => {
        if (dragging === kind) this.updateCustomColorFromPointer(kind, e);
      });
      const stop = () => { if (dragging === kind) dragging = null; };
      el.addEventListener("pointerup", stop);
      el.addEventListener("pointercancel", stop);
    }
    document.addEventListener("pointerdown", (e) => {
      if (!this.customColorOpen) return;
      /* Toque no botão de imagem é isolado (onCoverImagePointerDown) */
      if (e.target.closest("#kanban-card-cover-image-input")) return;
      if (e.target.closest("#kanban-custom-color-popover, #kanban-cover-custom-btn, #kanban-new-label-color-btn")) return;
      this.closeCustomColorPicker();
    });
    window.addEventListener("resize", () => this.positionCustomColorPopover());
    document.querySelector("#kanban-card-modal .modal-body")
      ?.addEventListener("scroll", () => this.positionCustomColorPopover(), { passive: true });
  },

  updateCustomColorFromPointer(kind, e) {
    const el = document.getElementById(kind === "sv" ? "kb-color-sv" : "kb-color-hue");
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    if (kind === "sv") {
      this.customColorDraft.s = x;
      this.customColorDraft.v = 1 - y;
    } else {
      this.customColorDraft.h = x * 360;
    }
    this.syncCustomColorUI();
  },

  /* Setas ajustam saturação/brilho no quadrado e matiz na faixa
     (Shift = passo maior). */
  onCustomColorKeyDown(e, kind) {
    const d = this.customColorDraft;
    const big = e.shiftKey;
    let handled = true;
    if (kind === "sv") {
      const step = big ? 0.1 : 0.01;
      if (e.key === "ArrowLeft") d.s = Math.max(0, d.s - step);
      else if (e.key === "ArrowRight") d.s = Math.min(1, d.s + step);
      else if (e.key === "ArrowUp") d.v = Math.min(1, d.v + step);
      else if (e.key === "ArrowDown") d.v = Math.max(0, d.v - step);
      else handled = false;
    } else {
      const step = big ? 10 : 1;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") d.h = Math.max(0, d.h - step);
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") d.h = Math.min(360, d.h + step);
      else if (e.key === "PageDown") d.h = Math.max(0, d.h - 10);
      else if (e.key === "PageUp") d.h = Math.min(360, d.h + 10);
      else handled = false;
    }
    if (handled) {
      e.preventDefault();
      this.syncCustomColorUI();
    }
  },

  onCustomHexInput(input) {
    const rgb = this.parseHexColor(input.value);
    if (!rgb) {
      input.classList.add("is-invalid");
      return;
    }
    input.classList.remove("is-invalid");
    this.setCustomDraftFromRgb(rgb);
    this.syncCustomColorUI("hex");
  },

  onCustomRgbInput() {
    const read = (id) => {
      const raw = document.getElementById(id)?.value ?? "";
      if (raw.trim() === "") return null;
      const n = Number(raw);
      return Number.isFinite(n) ? Math.max(0, Math.min(255, Math.round(n))) : null;
    };
    const r = read("kb-color-r-input");
    const g = read("kb-color-g-input");
    const b = read("kb-color-b-input");
    if (r === null || g === null || b === null) return;
    this.setCustomDraftFromRgb({ r, g, b });
    this.syncCustomColorUI("rgb");
  },

  /* Ao sair do campo, volta a mostrar os valores do rascunho
     (descarta HEX inválido e normaliza RGB fora da faixa). */
  onCustomColorInputBlur() {
    this.syncCustomColorUI();
  },

  onCustomColorInputKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.applyCustomColor();
    }
  },

  setCustomDraftFromRgb(rgb) {
    const hsv = this.rgbToHsv(rgb);
    /* Cinza/preto/branco não têm matiz: mantém o atual para a faixa
       não pular para o vermelho. */
    if (hsv.s === 0) hsv.h = this.customColorDraft.h;
    this.customColorDraft = hsv;
  },

  /* Repinta quadrado, faixa, prévia e campos a partir do rascunho.
     source = campo sendo digitado, que não é sobrescrito. */
  syncCustomColorUI(source = null) {
    const d = this.customColorDraft;
    const { r, g, b } = this.hsvToRgb(d);
    const hex = this.rgbToHex(r, g, b);
    const sv = document.getElementById("kb-color-sv");
    const svThumb = document.getElementById("kb-color-sv-thumb");
    const hue = document.getElementById("kb-color-hue");
    const hueThumb = document.getElementById("kb-color-hue-thumb");
    const preview = document.getElementById("kb-color-preview");
    const hexInput = document.getElementById("kb-color-hex-input");
    if (!sv || !svThumb || !hue || !hueThumb) return;

    sv.style.background =
      `linear-gradient(to top, #000, rgba(0,0,0,0)), ` +
      `linear-gradient(to right, #fff, hsl(${d.h}, 100%, 50%))`;
    svThumb.style.left = `${d.s * 100}%`;
    svThumb.style.top = `${(1 - d.v) * 100}%`;
    svThumb.style.background = hex;
    sv.setAttribute("aria-valuetext",
      `Saturação ${Math.round(d.s * 100)}%, brilho ${Math.round(d.v * 100)}%`);

    hueThumb.style.left = `${(d.h / 360) * 100}%`;
    hueThumb.style.background = `hsl(${d.h}, 100%, 50%)`;
    hue.setAttribute("aria-valuenow", String(Math.round(d.h)));
    hue.setAttribute("aria-valuetext", `${Math.round(d.h)} graus`);

    if (preview) preview.style.background = hex;
    if (hexInput && source !== "hex") {
      hexInput.value = hex.toUpperCase();
      hexInput.classList.remove("is-invalid");
    }
    if (source !== "rgb") {
      const set = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.value = String(val);
      };
      set("kb-color-r-input", r);
      set("kb-color-g-input", g);
      set("kb-color-b-input", b);
    }
  },

  /* Conversões de cor (sem biblioteca). */
  hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  },

  parseHexColor(raw) {
    let text = String(raw || "").trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{3}$/.test(text)) {
      text = text.split("").map(ch => ch + ch).join("");
    }
    if (!/^[0-9a-fA-F]{6}$/.test(text)) return null;
    return this.hexToRgb("#" + text);
  },

  rgbToHex(r, g, b) {
    const part = (n) => Math.max(0, Math.min(255, Math.round(n)))
      .toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`;
  },

  rgbToHsv({ r, g, b }) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const delta = max - min;
    let h = 0;
    if (delta !== 0) {
      if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
      else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
      else h = 60 * ((rn - gn) / delta + 4);
    }
    if (h < 0) h += 360;
    return { h, s: max === 0 ? 0 : delta / max, v: max };
  },

  hsvToRgb({ h, s, v }) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let rn = 0, gn = 0, bn = 0;
    if (h < 60) { rn = c; gn = x; }
    else if (h < 120) { rn = x; gn = c; }
    else if (h < 180) { gn = c; bn = x; }
    else if (h < 240) { gn = x; bn = c; }
    else if (h < 300) { rn = x; bn = c; }
    else { rn = c; bn = x; }
    return {
      r: Math.round((rn + m) * 255),
      g: Math.round((gn + m) * 255),
      b: Math.round((bn + m) * 255)
    };
  },

  /* Cor do "+" sobre a cor escolhida: escuro em cor clara, branco no resto. */
  contrastTextColor(hex) {
    const { r, g, b } = this.hexToRgb(hex);
    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return luminance > 0.62 ? "#0f172a" : "#ffffff";
  },

  /* Toque no botão de imagem: isola dos handlers globais de
     pointerdown (cor personalizada, "×" de apagar cor, arrastar) para
     nenhum deles mexer no picker no meio do toque, fecha essas
     janelinhas só com troca de classe e deixa o comportamento padrão
     intacto — sem preventDefault e sem re-renderizar, para o sistema
     abrir o seletor de imagens do aparelho. */
  onCoverImagePointerDown(e) {
    e.stopPropagation();
    this.disarmCoverDelete();
    if (this.customColorOpen) this.closeCustomColorPicker();
  },

  onModalCoverImageChange(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    if (!file) return;
    this.applyCoverImageFile(file, input);
  },

  /* Aplica um arquivo de imagem como capa (seletor, colar ou arrastar).
     Tipo vazio é aceito: alguns aparelhos entregam a foto da galeria
     sem MIME, e recusar aqui faria a escolha "não fazer nada". */
  applyCoverImageFile(file, input = null) {
    if (file.type && !file.type.startsWith("image/")) {
      if (input) input.value = "";
      showToast("Escolha um arquivo de imagem para a capa.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      /* Limpa só depois de ler: permite escolher o mesmo arquivo de novo
         depois de remover a imagem, sem invalidar a leitura atual. */
      if (input) input.value = "";
      this.modalCoverImage = String(reader.result || "");
      this.modalCoverColor = "";
      this.coverDeleteArmedId = null;
      this.closeCustomColorPicker();
      this.renderModalCoverPicker();
    };
    reader.onerror = () => {
      if (input) input.value = "";
      showToast("Não foi possível ler essa imagem.", "error");
    };
    reader.readAsDataURL(file);
  },

  /* Alternativas ao seletor do aparelho, caso o ambiente bloqueie o
     seletor: colar uma imagem copiada (com o modal aberto, fora de
     campos de texto) ou arrastar o arquivo para a área da capa. */
  bindCoverImagePasteDrop() {
    if (this._coverPasteDropBound) return;
    this._coverPasteDropBound = true;
    document.addEventListener("paste", (e) => {
      if (!document.getElementById("kanban-card-modal")?.classList.contains("open")) return;
      if (e.target.closest("input, textarea, select, [contenteditable]")) return;
      const items = Array.from(e.clipboardData?.items || []);
      const item = items.find(i => i.type.startsWith("image/"));
      const file = item?.getAsFile();
      if (!file) return;
      e.preventDefault();
      this.applyCoverImageFile(file);
    });
    const picker = document.getElementById("kanban-card-cover-picker");
    if (!picker) return;
    picker.addEventListener("dragover", (e) => e.preventDefault());
    picker.addEventListener("drop", (e) => {
      e.preventDefault();
      const file = e.dataTransfer?.files?.[0];
      if (file) this.applyCoverImageFile(file);
    });
  },

  removeModalCoverImage() {
    this.modalCoverImage = "";
    this.renderModalCoverPicker();
  },

  renderModalLabelsPicker() {
    const host = document.getElementById("kanban-card-labels-picker");
    this.syncNewLabelColorBtn();
    if (!host || !this.kanban) return;
    const labels = this.kanban.labels || [];
    if (!labels.length) {
      host.innerHTML = '<span class="kanban-labels-empty">Nenhuma etiqueta criada ainda.</span>';
      return;
    }
    host.innerHTML = labels.map(l => {
      const active = this.modalLabelIds.has(l.id);
      const pill = this.labelPillColors(l.color);
      return `
        <div class="kanban-label-toggle ${active ? "is-active" : ""}">
          <button type="button" class="kanban-label-toggle-main ${pill ? "" : `kb-pill-${escapeHtml(l.color || "indigo")}`}"
            ${pill ? `style="background-color:${pill.bg};color:${pill.fg}"` : ""}
            onclick="KanbanBoard.toggleModalLabel('${escapeHtml(l.id)}')"
            aria-pressed="${active ? "true" : "false"}">
            <span>${escapeHtml(l.name)}</span>
            ${active ? "<span>✓</span>" : ""}
          </button>
          <button type="button" class="kanban-label-toggle-del"
            onclick="KanbanBoard.deleteBoardLabel('${escapeHtml(l.id)}')"
            title="Remover etiqueta do quadro" aria-label="Remover etiqueta ${escapeHtml(l.name)}">×</button>
        </div>
      `;
    }).join("");
  },

  /* Criação de nova etiqueta: colapsada por padrão (a cada abertura
     do modal); o botãozinho ao lado de "Etiquetas" expande/recolhe. */
  toggleNewLabelForm() {
    this.setNewLabelFormExpanded(!this.newLabelFormExpanded);
    if (this.newLabelFormExpanded) {
      document.getElementById("kanban-new-label-name")?.focus();
    }
  },

  setNewLabelFormExpanded(expanded) {
    this.newLabelFormExpanded = !!expanded;
    /* Recolher a criação fecha o seletor de cor dela, se estiver aberto */
    if (!this.newLabelFormExpanded && this.customColorOpen
        && this.customColorTarget === "label") {
      this.closeCustomColorPicker();
    }
    const wrap = document.getElementById("kanban-new-label-wrap");
    const btn = document.getElementById("kanban-new-label-toggle");
    wrap?.classList.toggle("is-collapsed", !this.newLabelFormExpanded);
    if (btn) {
      btn.classList.toggle("is-expanded", this.newLabelFormExpanded);
      btn.setAttribute("aria-expanded", this.newLabelFormExpanded ? "true" : "false");
      const label = this.newLabelFormExpanded ? "Recolher nova etiqueta" : "Nova etiqueta";
      btn.setAttribute("aria-label", label);
      btn.title = label;
    }
  },

  toggleModalLabel(labelId) {
    if (this.modalLabelIds.has(labelId)) this.modalLabelIds.delete(labelId);
    else this.modalLabelIds.add(labelId);
    this.renderModalLabelsPicker();
  },

  createBoardLabel() {
    const nameEl = document.getElementById("kanban-new-label-name");
    const name = (nameEl?.value || "").trim();
    if (!name) {
      showToast("Digite um nome para a etiqueta.", "error");
      nameEl?.focus();
      return;
    }
    const id = this.genId("lbl");
    /* Cor escolhida no botão/seletor, guardada em HEX como a da capa */
    const color = this.isCustomCoverColor(this.newLabelColor)
      ? this.newLabelColor.toLowerCase() : "#6366f1";
    this.kanban.labels.push({ id, name, color });
    this.modalLabelIds.add(id);
    if (nameEl) nameEl.value = "";
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.refreshFilterMenus();
  },

  deleteBoardLabel(labelId) {
    this.kanban.labels = (this.kanban.labels || []).filter(l => l.id !== labelId);
    this.modalLabelIds.delete(labelId);
    for (const c of this.kanban.cards) {
      if (Array.isArray(c.labelIds)) {
        c.labelIds = c.labelIds.filter(id => id !== labelId);
      }
    }
    if (this.filterLabelId === labelId) this.filterLabelId = "all";
    this.scheduleSave();
    this.renderModalLabelsPicker();
    this.refreshFilterMenus();
    this.updateClearFiltersSlot();
    this.renderBoardColumns();
  },

  /* Descrição: preview renderizado; clique triplo entra no editor,
     Esc ou clicar fora volta ao preview (como no app real). */
  toggleCardDescCollapse() {
    this.setCardDescCollapsed(!this.cardDescCollapsed);
  },

  setCardDescCollapsed(collapsed) {
    this.cardDescCollapsed = !!collapsed;
    if (this.cardDescCollapsed && this.isEditingCardDesc) {
      this.setCardDescEditMode(false);
    }
    const body = document.getElementById("kanban-card-desc-body");
    const hint = document.getElementById("kanban-card-desc-hint");
    const btn = document.getElementById("kanban-card-desc-collapse-btn");
    const icon = document.getElementById("kanban-card-desc-collapse-icon");

    if (body) body.classList.toggle("hidden", this.cardDescCollapsed);
    if (hint) hint.classList.toggle("hidden", this.cardDescCollapsed);
    if (btn) {
      btn.setAttribute("aria-expanded", String(!this.cardDescCollapsed));
      btn.title = this.cardDescCollapsed ? "Expandir descrição" : "Recolher descrição";
    }
    if (icon) icon.classList.toggle("is-collapsed", this.cardDescCollapsed);
  },

  setCardDescEditMode(editing) {
    this.isEditingCardDesc = !!editing;
    const preview = document.getElementById("kanban-card-desc-preview");
    const wrap = document.getElementById("kanban-card-desc-editor-wrap");
    const ta = document.getElementById("kanban-card-desc-input");
    const hint = document.getElementById("kanban-card-desc-hint");

    if (preview) preview.classList.toggle("hidden", this.isEditingCardDesc);
    if (wrap) wrap.classList.toggle("hidden", !this.isEditingCardDesc);
    if (hint) {
      hint.textContent = this.isEditingCardDesc
        ? "Esc ou clique fora para visualizar"
        : "Clique 3× para editar";
    }

    if (this.isEditingCardDesc && ta) {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(ta.value.length, ta.value.length);
    } else {
      this.updateCardDescPreview();
    }
  },

  onCardDescPreviewClick(e) {
    if (e.detail !== 3) return;
    try { window.getSelection()?.removeAllRanges?.(); } catch (_) {}
    this.setCardDescEditMode(true);
  },

  /* Protótipo: atalho de teclado equivalente ao clique triplo. */
  onCardDescPreviewKeyDown(e) {
    if (e.key === "Enter" || e.key === "F2") {
      e.preventDefault();
      this.setCardDescEditMode(true);
    }
  },

  onCardDescBlur() {
    this.setCardDescEditMode(false);
  },

  onCardDescKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      this.setCardDescEditMode(false);
    }
  },

  updateCardDescPreview() {
    const preview = document.getElementById("kanban-card-desc-preview");
    const val = document.getElementById("kanban-card-desc-input")?.value || "";
    if (!preview) return;
    if (!val.trim()) {
      preview.innerHTML = '<span class="is-empty">Sem descrição ainda. Clique 3 vezes para editar...</span>';
      return;
    }
    preview.innerHTML = renderMarkdownRichText(val);
  },

  /* Checklist do modal: progresso, marcar, editar texto, remover, adicionar. */
  renderModalChecklist() {
    const barEl = document.getElementById("kanban-card-chk-progress");
    const txtEl = document.getElementById("kanban-card-chk-text");
    const host = document.getElementById("kanban-card-chk-list");
    if (!host) return;

    const total = this.modalChecklist.length;
    const done = this.modalChecklist.filter(i => i.done).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    if (barEl) barEl.style.width = `${pct}%`;
    if (txtEl) txtEl.textContent = `${done}/${total} (${pct}%)`;

    if (!total) {
      host.innerHTML = '<div class="chk-empty">Nenhum item na checklist.</div>';
      return;
    }

    host.innerHTML = this.modalChecklist.map((item, idx) => `
      <div class="chk-item">
        <label><input type="checkbox" ${item.done ? "checked" : ""}
          onchange="KanbanBoard.toggleChecklistItem(${idx})"
          aria-label="Marcar item da checklist" /></label>
        <input type="text" value="${escapeHtml(item.text)}" class="${item.done ? "is-done" : ""}"
          oninput="KanbanBoard.modalChecklist[${idx}].text = this.value"
          aria-label="Texto do item da checklist" />
        <button type="button" class="chk-remove" onclick="KanbanBoard.removeChecklistItem(${idx})"
          title="Remover item" aria-label="Remover item">×</button>
      </div>
    `).join("");
  },

  toggleChecklistItem(idx) {
    const item = this.modalChecklist[idx];
    if (!item) return;
    item.done = !item.done;
    this.renderModalChecklist();
  },

  removeChecklistItem(idx) {
    this.modalChecklist.splice(idx, 1);
    this.renderModalChecklist();
  },

  onChecklistInputKeyDown(e) {
    if (e.key === "Enter") {
      e.preventDefault();
      this.addChecklistItem();
    }
  },

  addChecklistItem() {
    const inp = document.getElementById("kanban-card-chk-input");
    const text = (inp?.value || "").trim();
    if (!text) return;
    this.modalChecklist.push({ id: this.genId("chk"), text, done: false });
    if (inp) {
      inp.value = "";
      inp.focus();
    }
    this.renderModalChecklist();
  },

  saveCardModal() {
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;

    const title = (document.getElementById("kanban-card-title-input")?.value || "").trim();
    if (!title) {
      showToast("O título do cartão não pode ficar vazio.", "error");
      document.getElementById("kanban-card-title-input")?.focus();
      return;
    }

    const description = (document.getElementById("kanban-card-desc-input")?.value || "").trim();
    const priority = this.modalPriority || "none";
    const dueDate = this.modalDueDate || "";
    const refRaw = document.getElementById("kanban-card-ref-select")?.value || "";

    card.title = title;
    card.description = description;
    card.priority = priority;
    card.dueDate = dueDate;
    card.coverImage = this.modalCoverImage || "";
    card.coverColor = card.coverImage ? "" : (this.modalCoverColor || "");
    const validLabels = new Set((this.kanban.labels || []).map(l => l.id));
    card.labelIds = Array.from(this.modalLabelIds).filter(id => validLabels.has(id));
    card.checklist = this.modalChecklist
      .map(i => ({ id: i.id || this.genId("chk"), text: (i.text || "").trim(), done: !!i.done }))
      .filter(i => i.text);

    /* Com a visualização do vínculo desligada, o campo está oculto:
       salvar o cartão preserva o vínculo que ele já tinha. */
    if (this.showPaperRef) {
      if (refRaw && refRaw.includes(":")) {
        const [kind, ...rest] = refRaw.split(":");
        card.paperRef = { kind, id: rest.join(":") };
      } else {
        card.paperRef = null;
      }
    }

    card.updatedAt = new Date().toISOString();

    /* Sem dropdowns de lista/posição no modal, salvar não move o
       cartão nem desfaz agrupamento: ele fica onde está no quadro. */
    this.scheduleSave();
    closeModal("kanban-card-modal");
    this.editingCardId = null;
    this.renderWorkspace();
    showToast("Cartão atualizado.", "success");
  },

  duplicateEditingCard() {
    const src = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!src) return;
    const siblings = this.getListCards(src.listId, false);
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = this.genId("card");
    copy.title = `${src.title} (cópia)`;
    /* A cópia nasce solta no fim da lista, sem levar os agrupados */
    copy.parentId = null;
    copy.groupCollapsed = false;
    copy.order = siblings.length;
    copy.createdAt = new Date().toISOString();
    copy.updatedAt = copy.createdAt;
    if (Array.isArray(copy.checklist)) {
      copy.checklist = copy.checklist.map(i => ({ ...i, id: this.genId("chk") }));
    }
    this.kanban.cards.push(copy);
    this.scheduleSave();
    closeModal("kanban-card-modal");
    this.editingCardId = null;
    this.renderWorkspace();
    showToast("Cartão duplicado.", "success");
  },

  promptDeleteEditingCard() {
    const card = this.kanban?.cards.find(c => c.id === this.editingCardId);
    if (!card) return;
    const textEl = document.getElementById("confirm-modal-text");
    const btn = document.getElementById("confirm-modal-btn");
    const children = this.getChildren(card.id);
    if (textEl && btn) {
      textEl.textContent = children.length
        ? `Tem certeza que deseja excluir o cartão "${card.title}"? Os ${children.length} cartão(ões) agrupado(s) serão desagrupados e ficarão na lista.`
        : `Tem certeza que deseja excluir o cartão "${card.title}"?`;
      btn.onclick = () => {
        closeModal("confirm-modal");
        /* Filhos do pai excluído sobem para a lista no lugar dele */
        const units = this.getListCards(card.listId, false);
        const idx = units.findIndex(c => c.id === card.id);
        this.kanban.cards = this.kanban.cards.filter(c => c.id !== card.id);
        if (children.length && idx >= 0) {
          children.forEach(k => { k.parentId = null; k.groupCollapsed = false; });
          const finalUnits = [...units.slice(0, idx), ...children, ...units.slice(idx + 1)];
          finalUnits.forEach((c, i) => { c.order = i; });
        }
        this.reindexList(card.listId);
        this.scheduleSave();
        closeModal("kanban-card-modal");
        this.editingCardId = null;
        this.renderWorkspace();
        showToast("Cartão excluído.", "info");
      };
      openModal("confirm-modal");
    }
  },

  /* Renumera os cartões de topo da lista e, dentro de cada grupo,
     os filhos entre si. */
  reindexList(listId) {
    const units = this.getListCards(listId, false);
    units.forEach((c, idx) => {
      c.order = idx;
      this.getChildren(c.id).forEach((k, kIdx) => {
        k.order = kIdx;
        k.listId = listId;
      });
    });
  },

  /* Move para uma posição de topo da lista. Se o cartão era filho,
     desagrupa; se era pai, os filhos acompanham para a nova lista. */
  moveCardToPosition(cardId, targetListId, targetIndex, prevListId = null) {
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card) return;
    const sourceListId = prevListId || card.listId;
    card.parentId = null;
    card.listId = targetListId;
    this.getChildren(card.id).forEach(k => { k.listId = targetListId; });

    const targetCards = this.getListCards(targetListId, false)
      .filter(c => c.id !== cardId);

    const clamped = Math.max(0, Math.min(targetIndex, targetCards.length));
    targetCards.splice(clamped, 0, card);
    targetCards.forEach((c, idx) => { c.order = idx; });

    this.reindexList(targetListId);
    if (sourceListId !== targetListId) {
      this.reindexList(sourceListId);
    }
  },

  /* -------------------- AGRUPAMENTO DE CARTÕES -------------------- */
  /* Soltar um cartão sobre outro: o arrastado vira o pai e o alvo vira
     filho. Se o alvo já era pai, os filhos dele passam para o novo pai
     (um nível só). Se o arrastado já tinha filhos, o alvo entra no
     grupo dele. O grupo ocupa o lugar onde o alvo estava. */
  groupCards(draggedId, targetId) {
    const dragged = this.kanban.cards.find(c => c.id === draggedId);
    const target = this.kanban.cards.find(c => c.id === targetId);
    if (!dragged || !target || dragged.id === target.id) return false;
    if (target.parentId === dragged.id || dragged.parentId === target.id) return false;
    if (dragged.parentId && dragged.parentId === target.parentId) return false;

    const sourceListId = dragged.listId;
    const anchor = this.getParentCard(target) || target;
    const anchorListId = anchor.listId;
    /* Posição final do grupo: onde o alvo (ou o grupo dele) estava,
       descontando o arrastado e o alvo dos cartões de topo. */
    const unitsBefore = this.getListCards(anchorListId, false);
    const anchorPos = unitsBefore.findIndex(c => c.id === anchor.id);
    const insertIndex = unitsBefore
      .slice(0, Math.max(0, anchorPos))
      .filter(c => c.id !== dragged.id && c.id !== target.id).length;

    const existingChildren = this.getChildren(dragged.id);
    const newChildren = this.isTopLevelCard(target)
      ? [target, ...this.getChildren(target.id)]
      : [target];

    dragged.parentId = null;
    dragged.listId = anchorListId;
    if (!existingChildren.length) dragged.groupCollapsed = true;
    existingChildren.forEach(k => { k.listId = anchorListId; });
    newChildren.forEach((k, i) => {
      k.parentId = dragged.id;
      k.listId = anchorListId;
      k.groupCollapsed = false;
      k.order = existingChildren.length + i;
    });

    this.moveCardToPosition(dragged.id, anchorListId, insertIndex, sourceListId);
    this.reindexList(anchorListId);
    if (sourceListId !== anchorListId) this.reindexList(sourceListId);
    this._justGroupedId = dragged.id;
    this._justAddedChildIds = newChildren.map(k => k.id);
    return true;
  },

  /* Setinha do pai: expande/recolhe os filhos com animação, sem
     re-renderizar (só alterna a classe) e sem abrir o modal. */
  toggleGroup(event, cardId) {
    event.stopPropagation();
    const card = this.kanban.cards.find(c => c.id === cardId);
    if (!card) return;
    card.groupCollapsed = !card.groupCollapsed;
    this.scheduleSave();

    const groupEl = document.querySelector(`[data-kanban-group-id="${cardId}"]`);
    if (!groupEl) {
      this.renderBoardColumns();
      return;
    }
    const collapsed = !!card.groupCollapsed;
    groupEl.classList.toggle("is-collapsed", collapsed);
    groupEl.classList.toggle("is-expanded", !collapsed);
    const childrenEl = groupEl.querySelector("[data-kanban-group-children]");
    if (childrenEl) {
      if (collapsed) {
        childrenEl.setAttribute("inert", "");
        childrenEl.setAttribute("aria-hidden", "true");
      } else {
        childrenEl.removeAttribute("inert");
        childrenEl.removeAttribute("aria-hidden");
      }
    }
    const btn = groupEl.querySelector(".kanban-group-toggle");
    if (btn) {
      const count = this.getChildren(cardId).length;
      btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
      btn.setAttribute("aria-label",
        `${collapsed ? "Expandir" : "Recolher"} ${count} cartão(ões) agrupado(s) em ${card.title}`);
      btn.title = collapsed ? "Mostrar cartões agrupados" : "Ocultar cartões agrupados";
    }
  },

  /* -------------------- DRAG & DROP (POINTER EVENTS) -------------------- */
  /* Arrastar cartão entre/dentro das listas e lista pela alça do cabeçalho.
     Soltar um cartão no centro de outro agrupa os dois (o arrastado vira
     pai, o alvo vira filho); soltar nas bordas/vãos reordena, e arrastar
     um filho para fora do grupo desagrupa. No toque, o arrasto começa
     após segurar ~210ms; com filtro ativo o arrasto de cartão fica
     desligado (como no app real). Botão direito arrastando sobre o
     quadro faz pan horizontal. */
  bindGlobalEvents() {
    if (this._eventsBound) return;
    this._eventsBound = true;
    this.bindCustomColorEvents();
    this.bindCoverDeleteEvents();
    this.bindCoverImagePasteDrop();

    document.addEventListener("pointerdown", (e) => {
      if (!this.kanban) return;
      /* Tocar fora do filtro fecha o menu dele (inclusive na barra lateral) */
      if (this.openFilterMenu && !e.target.closest(".kanban-filter")) {
        this.closeFilterMenus();
      }
      /* Idem para os ícones de prioridade/prazo do modal do cartão */
      if (this.openCardMetaMenu && !e.target.closest(".kb-card-meta")) {
        this.closeCardMetaMenus();
      }
      if (document.querySelector(".modal-backdrop.open")) return;
      if (e.button === 2) {
        if (e.target.closest("input, textarea, select")) return;
        const scrollEl = e.target.closest("#kanban-board-scroll");
        if (scrollEl) {
          this._panState = {
            pointerId: e.pointerId,
            startX: e.clientX,
            origScrollLeft: scrollEl.scrollLeft,
            scrollEl,
            moved: false
          };
          return;
        }
      }
      if (e.button !== 0 && e.pointerType === "mouse") return;
      if (e.target.closest("input, textarea, select, button")) return;

      const listHandle = e.target.closest(".kanban-list-drag-handle");
      if (listHandle) {
        const colEl = listHandle.closest("[data-kanban-list-id]");
        if (!colEl) return;
        this.prepareDrag(e, "list", colEl.dataset.kanbanListId, colEl);
        return;
      }

      const cardEl = e.target.closest("[data-kanban-card-id]");
      if (cardEl && !this.hasActiveFilter()) {
        /* Pai arrasta o grupo inteiro (invólucro); filho e cartão
           solto arrastam só a si — filho solto fora do grupo desagrupa. */
        const groupEl = cardEl.closest("[data-kanban-group-id]");
        const sourceEl = groupEl && groupEl.dataset.kanbanGroupId === cardEl.dataset.kanbanCardId
          ? groupEl
          : cardEl;
        this.prepareDrag(e, "card", cardEl.dataset.kanbanCardId, sourceEl, cardEl);
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        const dx = e.clientX - this._panState.startX;
        if (Math.abs(dx) > 3) {
          this._panState.moved = true;
          document.body.style.cursor = "grabbing";
        }
        this._panState.scrollEl.scrollLeft = this._panState.origScrollLeft - dx;
        return;
      }
      this.onPointerMove(e);
    });
    const finishAll = (e) => {
      if (this._panState && e.pointerId === this._panState.pointerId) {
        this._panState = null;
        document.body.style.cursor = "";
      }
      this.onPointerUp(e);
    };
    window.addEventListener("pointerup", finishAll);
    window.addEventListener("pointercancel", finishAll);
  },

  prepareDrag(e, kind, id, sourceEl, cardEl = null) {
    this.cancelPendingPress();
    const rect = sourceEl.getBoundingClientRect();
    const candidate = {
      kind,
      id,
      sourceEl,
      cardEl: cardEl || sourceEl,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      active: false,
      ghostEl: null,
      placeholderEl: null,
      targetListId: null,
      targetIndex: 0,
      /* "move" = reordenar no espaço reservado; "group" = soltar sobre
         o cartão-alvo para agrupar; "none" = soltar cancela. */
      dropMode: null,
      groupTargetId: null,
      groupTargetEl: null
    };
    this._dragState = candidate;

    if (e.pointerType !== "mouse") {
      this._pressTimer = setTimeout(() => {
        if (this._dragState && this._dragState.pointerId === e.pointerId && !this._dragState.active) {
          this.activateDrag(this._dragState, e.clientX, e.clientY);
        }
      }, 210);
    }
  },

  cancelPendingPress() {
    if (this._pressTimer) {
      clearTimeout(this._pressTimer);
      this._pressTimer = null;
    }
  },

  activateDrag(st, clientX, clientY) {
    this.cancelPendingPress();
    st.active = true;
    this.openListMenuId = null;

    const ghost = st.sourceEl.cloneNode(true);
    ghost.classList.add("kanban-drag-ghost");
    ghost.style.width = `${st.width}px`;
    ghost.style.left = `${clientX - st.offsetX}px`;
    ghost.style.top = `${clientY - st.offsetY}px`;
    document.body.appendChild(ghost);
    st.ghostEl = ghost;

    const placeholder = document.createElement("div");
    placeholder.className = st.kind === "card" ? "kanban-drop-placeholder" : "kanban-list-drop-placeholder";
    placeholder.style.height = `${Math.max(44, st.height)}px`;
    if (st.kind === "list") placeholder.style.width = `${st.width}px`;
    st.placeholderEl = placeholder;

    st.sourceEl.classList.add("is-dragging");
    /* Filho arrastado: o espaço reservado nasce na lista, depois do
       grupo — é lá que ele pousa se for desagrupado. */
    const host = st.sourceEl.closest("[data-kanban-cards-host]");
    if (st.kind === "card" && host && st.sourceEl.parentNode !== host) {
      const groupEl = st.sourceEl.closest("[data-kanban-group-id]");
      host.insertBefore(placeholder, groupEl ? groupEl.nextSibling : null);
    } else {
      st.sourceEl.parentNode.insertBefore(placeholder, st.sourceEl.nextSibling);
    }
    document.body.classList.add("kanban-dragging-active");
  },

  onPointerMove(e) {
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;

    const dist = Math.hypot(e.clientX - st.startX, e.clientY - st.startY);
    if (!st.active) {
      if (st.pointerType === "mouse") {
        if (dist < 6) return;
        this.activateDrag(st, e.clientX, e.clientY);
      } else {
        if (dist > 12) {
          this.cancelPendingPress();
          this._dragState = null;
        }
        return;
      }
    }

    e.preventDefault();
    st.ghostEl.style.left = `${e.clientX - st.offsetX}px`;
    st.ghostEl.style.top = `${e.clientY - st.offsetY}px`;

    const boardScroll = document.getElementById("kanban-board-scroll");
    if (boardScroll) {
      const bRect = boardScroll.getBoundingClientRect();
      if (e.clientX < bRect.left + 48) boardScroll.scrollLeft -= 14;
      else if (e.clientX > bRect.right - 48) boardScroll.scrollLeft += 14;
    }

    if (st.kind === "card") {
      /* Rolagem vertical automática da lista sob o ponteiro, para
         alcançar um cartão distante para agrupar ou reordenar. */
      const col = Array.from(document.querySelectorAll("#kanban-board-scroll .kanban-column[data-kanban-list-id]"))
        .find(c => {
          const r = c.getBoundingClientRect();
          return e.clientX >= r.left && e.clientX <= r.right;
        });
      const host = col?.querySelector("[data-kanban-cards-host]");
      if (host) {
        const hRect = host.getBoundingClientRect();
        if (e.clientY < hRect.top + 44) host.scrollTop -= 12;
        else if (e.clientY > hRect.bottom - 44) host.scrollTop += 12;
      }
      this.updateCardDropTarget(st, e.clientX, e.clientY);
    } else if (st.kind === "list") {
      this.updateListDropTarget(st, e.clientX);
    }
  },

  clearGroupTarget(st) {
    if (st.groupTargetEl) {
      st.groupTargetEl.classList.remove("is-group-target");
      st.groupTargetEl.closest("[data-kanban-group-id]")?.classList.remove("is-group-target");
    }
    st.groupTargetEl = null;
    st.groupTargetId = null;
    st.ghostEl?.classList.remove("is-grouping");
  },

  /* Dois destinos possíveis ao arrastar um cartão:
     · centro de outro cartão → agrupar (seleção específica no alvo);
     · bordas, vãos e fim da lista → reordenar (espaço reservado).
     Soltar sobre o próprio grupo (pai/filho/irmão) cancela. */
  updateCardDropTarget(st, clientX, clientY) {
    const cols = Array.from(document.querySelectorAll("#kanban-board-scroll .kanban-column[data-kanban-list-id]"));
    let targetCol = cols.find(col => {
      const r = col.getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right;
    });
    if (!targetCol && cols.length) {
      targetCol = cols.reduce((best, col) => {
        const r = col.getBoundingClientRect();
        const cx = (r.left + r.right) / 2;
        const bestR = best.getBoundingClientRect();
        const bestCx = (bestR.left + bestR.right) / 2;
        return Math.abs(clientX - cx) < Math.abs(clientX - bestCx) ? col : best;
      }, cols[0]);
    }
    if (!targetCol) return;

    const host = targetCol.querySelector("[data-kanban-cards-host]");
    if (!host) return;
    st.targetListId = targetCol.dataset.kanbanListId;

    const dragged = this.kanban.cards.find(c => c.id === st.id);
    const sameGroup = (other) => !!dragged && !!other && (
      other.id === dragged.id ||
      other.parentId === dragged.id ||
      dragged.parentId === other.id ||
      (!!dragged.parentId && dragged.parentId === other.parentId)
    );

    /* Filho ainda sobre si mesmo: cancelar, para não desagrupar sem querer */
    if (dragged?.parentId && st.cardEl) {
      const r = st.cardEl.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        this.clearGroupTarget(st);
        st.dropMode = "none";
        st.placeholderEl.classList.add("is-drop-hidden");
        return;
      }
    }

    /* Faixa central (28%–72% da altura) de um cartão visível = agrupar.
       Filhos de grupo colapsado ficam fora: estão recortados, mas o
       retângulo deles ainda ocuparia a área dos cartões de baixo. */
    const cardEls = Array.from(host.querySelectorAll("[data-kanban-card-id]"))
      .filter(el => !st.sourceEl.contains(el))
      .filter(el => !el.closest(".kanban-group.is-collapsed .kanban-group-children"));
    let groupEl = null;
    let groupCard = null;
    for (const el of cardEls) {
      const r = el.getBoundingClientRect();
      if (clientX < r.left || clientX > r.right) continue;
      if (clientY < r.top + r.height * 0.28 || clientY > r.bottom - r.height * 0.28) continue;
      groupEl = el;
      groupCard = this.kanban.cards.find(c => c.id === el.dataset.kanbanCardId) || null;
      break;
    }

    if (groupEl && groupCard) {
      if (sameGroup(groupCard)) {
        this.clearGroupTarget(st);
        st.dropMode = "none";
        st.placeholderEl.classList.add("is-drop-hidden");
        return;
      }
      if (st.groupTargetEl !== groupEl) {
        this.clearGroupTarget(st);
        st.groupTargetEl = groupEl;
        st.groupTargetId = groupCard.id;
        groupEl.classList.add("is-group-target");
        /* Alvo é pai: destaca o grupo inteiro, que vai para baixo */
        const wrap = groupEl.closest("[data-kanban-group-id]");
        if (wrap && wrap.dataset.kanbanGroupId === groupCard.id) {
          wrap.classList.add("is-group-target");
        }
      }
      st.dropMode = "group";
      st.placeholderEl.classList.add("is-drop-hidden");
      st.ghostEl?.classList.add("is-grouping");
      return;
    }

    /* Reordenar entre os cartões/grupos de topo da lista */
    this.clearGroupTarget(st);
    st.dropMode = "move";
    st.placeholderEl.classList.remove("is-drop-hidden");
    const units = Array.from(host.children).filter(el =>
      el !== st.sourceEl &&
      el !== st.placeholderEl &&
      (el.hasAttribute("data-kanban-card-id") || el.hasAttribute("data-kanban-group-id")));

    let insertBeforeEl = null;
    let index = units.length;
    for (let i = 0; i < units.length; i++) {
      const r = units[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) {
        insertBeforeEl = units[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) host.insertBefore(st.placeholderEl, insertBeforeEl);
    else host.appendChild(st.placeholderEl);
    st.targetIndex = index;
  },

  updateListDropTarget(st, clientX) {
    const scroll = document.getElementById("kanban-board-scroll");
    if (!scroll) return;
    st.dropMode = "move";
    const cols = Array.from(scroll.querySelectorAll(".kanban-column[data-kanban-list-id]"))
      .filter(el => el !== st.sourceEl);

    let insertBeforeEl = null;
    let index = cols.length;
    for (let i = 0; i < cols.length; i++) {
      const r = cols[i].getBoundingClientRect();
      if (clientX < r.left + r.width / 2) {
        insertBeforeEl = cols[i];
        index = i;
        break;
      }
    }

    if (insertBeforeEl) scroll.insertBefore(st.placeholderEl, insertBeforeEl);
    else {
      const tail = scroll.querySelector(".kanban-add-list-btn, .kanban-new-list-box");
      if (tail) scroll.insertBefore(st.placeholderEl, tail);
      else scroll.appendChild(st.placeholderEl);
    }
    st.targetIndex = index;
  },

  /* Animação de pouso ao agrupar: um clone do alvo encolhe e some
     sob o novo pai, mostrando para onde ele foi. */
  animateGroupedLanding(clone, fromRect, parentId) {
    if (!clone || !fromRect) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const parentEl = document.querySelector(`[data-kanban-card-id="${parentId}"]`);
    if (!parentEl) return;
    const to = parentEl.getBoundingClientRect();
    clone.classList.remove("is-group-target");
    clone.querySelector(".kanban-group-drop-chip")?.remove();
    Object.assign(clone.style, {
      position: "fixed",
      left: `${fromRect.left}px`,
      top: `${fromRect.top}px`,
      width: `${fromRect.width}px`,
      height: `${fromRect.height}px`,
      margin: "0",
      zIndex: "79",
      pointerEvents: "none",
      transformOrigin: "top left",
      transition: "transform .4s cubic-bezier(.22,1,.36,1),opacity .4s ease"
    });
    document.body.appendChild(clone);
    requestAnimationFrame(() => {
      const sx = Math.max(.2, to.width / Math.max(1, fromRect.width));
      const sy = Math.max(.2, to.height / Math.max(1, fromRect.height));
      clone.style.transform =
        `translate(${to.left - fromRect.left}px,${to.top - fromRect.top}px) scale(${sx},${sy})`;
      clone.style.opacity = "0";
    });
    setTimeout(() => clone.remove(), 460);
  },

  clearJustGroupedFlags() {
    setTimeout(() => {
      this._justGroupedId = null;
      this._justAddedChildIds = [];
      document.querySelectorAll(".kanban-group.is-just-formed")
        .forEach(el => el.classList.remove("is-just-formed"));
      document.querySelectorAll(".kanban-card.is-just-added")
        .forEach(el => el.classList.remove("is-just-added"));
    }, 650);
  },

  onPointerUp(e) {
    this.cancelPendingPress();
    const st = this._dragState;
    if (!st || e.pointerId !== st.pointerId) return;
    this._dragState = null;

    if (!st.active) return;

    this._suppressClickUntil = Date.now() + 250;
    document.body.classList.remove("kanban-dragging-active");
    /* Guarda o alvo antes de limpar, para a animação de pouso */
    const groupTargetId = st.dropMode === "group" ? st.groupTargetId : null;
    const landingClone = groupTargetId && st.groupTargetEl
      ? st.groupTargetEl.cloneNode(true) : null;
    const landingRect = groupTargetId && st.groupTargetEl
      ? st.groupTargetEl.getBoundingClientRect() : null;
    this.clearGroupTarget(st);
    st.ghostEl?.remove();
    st.placeholderEl?.remove();
    st.sourceEl?.classList.remove("is-dragging");

    if (st.kind === "card" && groupTargetId) {
      if (this.groupCards(st.id, groupTargetId)) {
        this.scheduleSave();
        this.renderBoardColumns();
        this.animateGroupedLanding(landingClone, landingRect, st.id);
        this.clearJustGroupedFlags();
        showToast("Cartões agrupados.", "success");
      }
    } else if (st.kind === "card" && st.dropMode === "move" && st.targetListId) {
      this.moveCardToPosition(st.id, st.targetListId, st.targetIndex);
      this.scheduleSave();
      this.renderBoardColumns();
    } else if (st.kind === "list" && st.dropMode === "move") {
      const oldIdx = this.kanban.lists.findIndex(l => l.id === st.id);
      if (oldIdx >= 0 && Number.isFinite(st.targetIndex)) {
        const [moved] = this.kanban.lists.splice(oldIdx, 1);
        const clamped = Math.max(0, Math.min(st.targetIndex, this.kanban.lists.length));
        this.kanban.lists.splice(clamped, 0, moved);
        this.scheduleSave();
        this.renderBoardColumns();
      }
    }
  }
};
/* ==========================================================================
   6. JS — INÍCIO
   ========================================================================== */

/* Barra lateral só de ícones, com o Quadro destacado. Os outros módulos
   são só referência visual neste protótipo. */
function renderSidebar() {
  const nav = document.getElementById("sidebar");
  nav.innerHTML = MODULES.map(m => `
    <button type="button" class="side-btn${m.id === "kanban" ? " active" : ""}"
      title="${escapeHtml(m.label)}" aria-label="${escapeHtml(m.label)}"
      ${m.id === "kanban" ? 'aria-current="page"' : `onclick="showToast('${escapeHtml(m.label)} fica no PaperDash — aqui é só o Quadro.', 'info')"`}>
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true">${m.icon}</svg>
    </button>
  `).join("") + `
    <div class="side-spacer"></div>
    <span class="side-version">versão: 1.7.1</span>
  `;
}

/* Esc esconde o "×" de apagar cor, fecha o seletor de cor,
   confirmação/modal, sai da tela cheia e fecha o menu da lista
   (nessa ordem). */
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (KanbanBoard.coverDeleteArmedId) {
    KanbanBoard.disarmCoverDelete();
  } else if (KanbanBoard.customColorOpen) {
    KanbanBoard.closeCustomColorPicker(true);
  } else if (document.getElementById("confirm-modal").classList.contains("open")) {
    closeModal("confirm-modal");
  } else if (KanbanBoard.openCardMetaMenu) {
    const kind = KanbanBoard.openCardMetaMenu;
    KanbanBoard.closeCardMetaMenus();
    document.getElementById(`kb-card-${kind}-btn`)?.focus({ preventScroll: true });
  } else if (document.getElementById("kanban-card-modal").classList.contains("open")) {
    closeModal("kanban-card-modal");
  } else if (KanbanBoard.settingsOpen) {
    KanbanBoard.closeSettingsPopover();
  } else if (KanbanBoard.openFilterMenu) {
    const kind = KanbanBoard.openFilterMenu;
    KanbanBoard.closeFilterMenus();
    document.getElementById(`kanban-filter-${kind}-btn`)?.focus({ preventScroll: true });
  } else if (KanbanBoard.kanbanFullscreen) {
    KanbanBoard.toggleKanbanFullscreen(false);
  } else {
    KanbanBoard.closeListMenus();
  }
});

renderSidebar();
KanbanBoard.loadSeed();
KanbanBoard.renderWorkspace();
</script>
</body>
</html>
````
