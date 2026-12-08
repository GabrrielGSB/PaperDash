# Plano de Implementação — Módulo Quadro (Estilo Trello) no PaperDash

## 1. Objetivo

Adicionar ao **PaperDash** um novo módulo na barra de navegação principal chamado **Planejamento** (`id: "kanban"`), com experiência inspirada no **Trello** para organizar o fluxo de estudo e pesquisa (listas/colunas, cartões arrastáveis, checklists, etiquetas, prazos e descrições em Markdown + LaTeX), mantendo **100% de funcionamento offline** e integração opcional com os dados do artigo aberto.

---

## 2. Decisões de Arquitetura

1. **Escopo por documento com fallback global (mesmo padrão da Lousa):**
   - Cada artigo terá seu próprio quadro identificado por `kanban_id: "paper:<paper_id>"` (e `"global"` quando nenhum artigo estiver aberto).
   - O módulo ficará acessível mesmo na tela vazia (`hasPaper || m.id === "pdf" || m.id === "board" || m.id === "kanban"` em `renderNavigation()` de `js/app.js`), permitindo usar o quadro livremente ou associado a um paper específico.
2. **Isolamento em módulo dedicado (`js/kanban-board.js`):**
   - Seguir o padrão de `BoardEditor` (`js/board-editor.js`), encapsulando estado, renderização, drag & drop e persistência no objeto `KanbanBoard`.
3. **Drag & Drop com Pointer Events (Desktop + Mobile/Touch):**
   - Evitar depender apenas da API nativa `draggable="true"` do HTML5, pois ela não funciona de forma confiável em dispositivos móveis/touch (Android/iOS). Usar `pointerdown` / `pointermove` / `pointerup` com *long-press* no touch e arraste imediato (após pequeno limiar de movimento) no mouse, mantendo botões de fallback para mover o cartão entre colunas dentro do modal.
4. **Compatibilidade com `vendor/tailwind.min.css`:**
   - Como o Tailwind do projeto é um CSS pré-compilado estático, toda classe ou layout específico que não exista no bundle (largura fixa de colunas, scroll horizontal, *ghost* de arraste, *placeholder* de soltura, ajustes da `#mobile-nav`) deverá ser escrita em `styles.css`.

---

## 3. Modelo de Dados e Persistência (`IndexedDB` + Backup)

### 3.1 Estrutura do Quadro (`kanbans` store)

```json
{
  "kanban_id": "paper:rosenblatt-1957-perceptron",
  "updated_at": "2026-12-07T22:20:00.000Z",
  "labels": [
    { "id": "lbl_urgente", "name": "Prioridade", "color": "rose" },
    { "id": "lbl_teoria", "name": "Teoria", "color": "indigo" },
    { "id": "lbl_revisao", "name": "Revisar", "color": "amber" },
    { "id": "lbl_ok", "name": "Concluído", "color": "emerald" }
  ],
  "lists": [
    { "id": "lst_todo", "title": "A Fazer", "collapsed": false },
    { "id": "lst_doing", "title": "Estudando", "collapsed": false },
    { "id": "lst_review", "title": "Revisar", "collapsed": false },
    { "id": "lst_done", "title": "Concluído", "collapsed": false }
  ],
  "cards": [
    {
      "id": "card_abc123",
      "listId": "lst_todo",
      "order": 0,
      "title": "Demonstrar convergência do Perceptron",
      "description": "Revisar a prova com margem $\\gamma > 0$.",
      "coverColor": "indigo",
      "labelIds": ["lbl_teoria"],
      "dueDate": "2026-12-15",
      "priority": "high",
      "paperRef": { "kind": "section", "id": "sec_3" },
      "checklist": [
        { "id": "chk_1", "text": "Verificar hipóteses de separabilidade", "done": true },
        { "id": "chk_2", "text": "Passar passo a passo para o Cofre Técnico", "done": false }
      ],
      "createdAt": "2026-12-07T22:20:00.000Z",
      "updatedAt": "2026-12-07T22:20:00.000Z"
    }
  ]
}
```

### 3.2 Alterações na Camada de Banco (`js/app.js`)

- Atualizar `indexedDB.open("PaperDashDB", 6)` em `DB.open()`:
  - Criar a object store `"kanbans"` com `{ keyPath: "kanban_id" }`.
- Adicionar métodos em `DB`:
  - `getKanban(kanbanId)`
  - `saveKanban(record)`
  - `deleteKanban(kanbanId)`
- Adicionar `kanbanMemory: {}` em `APP` para fallback caso `IndexedDB` não esteja disponível.
- **Backup e Importação (`exportCurrentBackup()` e importação de `"type": "backup"`):**
  - Incluir `payload.kanban` quando o quadro `paper:<paperId>` possuir conteúdo (listas customizadas ou cartões).
  - Restaurar `parsed.kanban` ao importar um `.json` de backup (mantendo retrocompatibilidade total com backups antigos sem essa chave).
- **Exclusão na Biblioteca (`confirmDeletePaper`):**
  - Remover também `DB.deleteKanban("paper:" + paperId)` ao excluir um artigo salvo.

---

## 4. Arquivos que Serão Criados / Modificados

| Arquivo | Mudanças previstas |
| :--- | :--- |
| `js/kanban-board.js` *(novo)* | Lógica completa do módulo `KanbanBoard`: estado, CRUD de listas/cartões/etiquetas/checklists, busca/filtros, drag & drop com Pointer Events, gerador de cartões a partir de seções e renderização. |
| `js/app.js` | Registro em `MODULES`, `renderNavigation()`, `switchTab()`, `renderActiveModule()`, `DB` v6 (`kanbans`), backup/restore e limpeza na exclusão de artigo. |
| `index.html` | Inclusão de `<script defer src="./js/kanban-board.js"></script>` e criação do modal `#kanban-card-modal` (detalhes/edição completa do cartão) + modal `#kanban-labels-modal` (ou seção inline para gerenciar etiquetas). |
| `styles.css` | Layout do quadro horizontal (`.kanban-board-scroll`, `.kanban-column`, `.kanban-card`), estilos de drag & drop (`.kanban-drag-ghost`, `.kanban-drop-placeholder`), paleta de etiquetas/capas em modo claro/escuro e ajuste da `#mobile-nav` para 9 itens. |
| `sw.js` | Adicionar `"./js/kanban-board.js"` em `PRECACHE_ASSETS` e incrementar `CACHE_NAME` (ex.: `"paperdash-pwa-v71"`). |

---

## 5. Funcionalidades Detalhadas da Interface

### 5.1 Barra Superior do Quadro
- **Busca rápida:** filtra cartões por título, descrição ou nome da etiqueta em tempo real.
- **Filtros:** por etiqueta, prioridade ou apenas cartões com prazo vencido/próximo.
- **Botão `+ Nova lista`:** adiciona uma coluna diretamente no quadro.
- **Botão `Gerar das Seções` (quando houver artigo aberto):** cria rapidamente cartões na coluna inicial a partir de `APP.currentPaper.sections` (evitando duplicar se já existir cartão vinculado à mesma `section_ref`).
- **Modo compacto:** alterna exibição de prévias (descrição/etiquetas/checklist) nos cartões para visualizar mais itens de uma só vez.

### 5.2 Colunas (Listas)
- Cabeçalho com título editável (duplo clique ou botão de edição), contador de cartões e menu de ações da lista:
  - Renomear lista
  - Mover lista para esquerda/direita
  - Limpar cartões concluídos / excluir lista (com `#confirm-modal`)
- Rodapé com botão `+ Adicionar cartão` que abre um formulário inline rápido (Digitar título + `Enter` para criar e já continuar digitando o próximo).
- Scroll vertical independente dentro de colunas longas e scroll horizontal fluido entre colunas no container principal.

### 5.3 Cartões na Visão do Quadro
Cada cartão exibe de forma limpa:
- Faixa superior de cor (capa opcional) e badges das etiquetas.
- Título do cartão.
- Rodapé compacto com indicadores quando presentes:
  - Ícone de descrição (se houver texto)
  - Progresso da checklist (`✓ 2/4`, ficando verde quando `4/4`)
  - Data limite (com destaque âmbar se próxima ou vermelho se vencida)
  - Tag clicável do vínculo com o artigo (ex.: `Seção 2` → ao clicar, salta direto para a seção/item correspondente)

### 5.4 Modal de Detalhes do Cartão (`#kanban-card-modal`)
Ao clicar em um cartão, abre o modal completo estilo Trello:
- **Título editável** + seletor rápido de **Coluna/Lista** e **Posição** (garante movimentação acessível mesmo sem arrastar).
- **Capa / Cor de destaque** (nenhuma ou paleta harmônica com o PaperDash).
- **Etiquetas:** marcar/desmarcar etiquetas existentes e criar/editar/remover etiquetas do quadro.
- **Prioridade e Data limite:** seletor (`Nenhuma`, `Baixa`, `Média`, `Alta`) + `<input type="date">`.
- **Descrição (Markdown + LaTeX):** editor com barra de inserção rápida de LaTeX (`$...$`, `$$...$$`, `\frac`, `\alpha`, `\mathbb{R}^d`) e alternância ou pré-visualização ao vivo usando `renderMarkdownRichText` / `renderRichText`.
- **Checklists:**
  - Barra de progresso percentual animada.
  - Marcar/desmarcar itens, editar texto inline, remover item e campo rápido para adicionar novo item (`Enter`).
- **Vínculo com o Artigo Atual (opcional):**
  - Seletor para associar o cartão a uma **Seção**, **Cofre Técnico** ou **Glossário** do paper aberto, com botão de atalho para abrir o item vinculado.
- **Ações:** Duplicar cartão e Excluir cartão (via `#confirm-modal`).

---

## 6. Fases de Execução

### Fase 1 — Infraestrutura, Persistência e Navegação
1. Atualizar `DB.open()` em `js/app.js` para a versão `6` com a store `"kanbans"` e métodos CRUD.
2. Registrar o módulo `"kanban"` em `MODULES` (com ícone SVG coerente com o estilo 3D da barra lateral), atualizar `renderNavigation()`, `switchTab()` e `renderActiveModule()`.
3. Criar `js/kanban-board.js` com `KanbanBoard`, inicialização padrão de listas (`A Fazer`, `Estudando`, `Revisar`, `Concluído`), renderização básica das colunas/cartões e salvamento com *debounce* no `IndexedDB`.
4. Registrar `"./js/kanban-board.js"` em `index.html` e `sw.js`.

### Fase 2 — CRUD Completo e Modal de Cartão
1. Implementar criação inline de cartões e criação/renomeação/exclusão de listas.
2. Criar `#kanban-card-modal` em `index.html` e a lógica de edição completa em `js/kanban-board.js` (descrição Markdown/LaTeX com preview, etiquetas, checklists com barra de progresso, data/prioridade, duplicação e exclusão via `#confirm-modal`).

### Fase 3 — Drag & Drop Multiplataforma (Desktop + Touch)
1. Implementar em `js/kanban-board.js` e `styles.css` o arraste de cartões com Pointer Events:
   - Cálculo de alvo por colisão com colunas e cartões vizinhos (`getBoundingClientRect()`).
   - *Ghost* flutuante seguindo o ponteiro e *placeholder* indicando exatamente onde o cartão será solto.
   - Auto-scroll horizontal suave quando o ponteiro se aproxima das bordas do quadro.
2. Implementar reordenação de listas por arraste pelo cabeçalho da coluna (além dos botões de mover no menu da lista).

### Fase 4 — Integração com PaperDash e Backup
1. Adicionar vínculo opcional de cartões com `sections`, `technical_vault` e `glossary` do `APP.currentPaper`, com salto direto (`jumpToSection`, etc.).
2. Implementar o recurso **Gerar das Seções** para popular cartões iniciais a partir das seções do artigo atual.
3. Integrar `kanban` em `exportCurrentBackup()`, importação de backup e `confirmDeletePaper()`.
4. Implementar busca e filtros na barra superior do quadro.

### Fase 5 — Polimento Responsivo, Split View e Offline
1. Ajustar `#mobile-nav` em `styles.css` / `js/app.js` para acomodar 9 módulos confortavelmente em telas pequenas (sem cortes de texto).
2. Testar funcionamento em **Split View** com o Leitor de PDF aberto lado a lado ou cima/baixo.
3. Validar tema claro/escuro, persistência no `IndexedDB`, exportação/importação de backup e funcionamento 100% offline via Service Worker (`sw.js`).

---

## 7. Checklist de Verificação Final
- [ ] Quadro carrega vazio/padrão mesmo sem artigo importado (`global`) e alterna corretamente ao abrir/trocar de artigo (`paper:<id>`).
- [ ] Criar, renomear, reordenar e excluir listas persiste após recarregar a página.
- [ ] Criar, editar (título, descrição LaTeX/MD, etiquetas, checklist, prazo, prioridade, vínculo), duplicar e excluir cartões persiste no `IndexedDB`.
- [ ] Drag & drop funciona tanto no mouse (desktop) quanto no touch (mobile/tablet) sem travar a rolagem.
- [ ] Exportar e reimportar `.json` de backup preserva integralmente listas, etiquetas e cartões do quadro.
- [ ] Todas as classes CSS usadas no HTML/JS existem em `vendor/tailwind.min.css` ou estão declaradas em `styles.css`.
- [ ] `sw.js` atualizado com `"./js/kanban-board.js"` e cache versionado para uso offline.
