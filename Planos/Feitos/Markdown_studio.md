# Plano de Implementação — Editor de Código Markdown Completo no Menu Lateral (`Markdown Studio`)

## 1. Objetivo
Adicionar um novo item na barra lateral esquerda (e na navegação mobile) do **PaperDash**, seguindo o mesmo padrão modular do **C/C++ Studio** (`js/cpp-studio.js`), oferecendo um **editor de código Markdown completo**, offline-first, com pré-visualização em tempo real, suporte a matemática (LaTeX/KaTeX), diagramas (Mermaid), gerenciamento de documentos locais e exportação.

---

## 2. Escopo e Decisões de Arquitetura

### 2.1 Integração Nativa com o PaperDash
- **Novo módulo lazy-loaded:** `js/markdown-studio.js`, expondo `window.MarkdownStudio` com o método `renderWorkspace()`.
- **Identificador da aba:** `id: "markdown"`, `label: "Markdown"`, `short: "MD"`.
- **Acesso independente de artigo:** Assim como `pdf`, `board`, `kanban` e `cpp`, o menu ficará habilitado mesmo sem um artigo selecionado (`hasPaper || ... || m.id === "markdown"`).
- **Reaproveitamento das bibliotecas já presentes em `vendor/`:**
  - `vendor/marked` — parsing de Markdown (GFM: tabelas, checklists, blocos de código, citações).
  - `vendor/dompurify` — sanitização do HTML gerado no preview (segurança XSS).
  - `vendor/katex` — renderização de fórmulas matemáticas inline (`$...$`) e em bloco (`$$...$$`).
  - `vendor/mermaid` — renderização de blocos ```` ```mermaid ```` no preview.
  - `vendor/html2canvas` (opcional) — captura/exportação visual, além de exportação nativa via `window.print()` / HTML / `.md`.

### 2.2 Persistência e Armazenamento
- **Documentos locais no navegador:** Armazenar arquivos Markdown no `localStorage` (ou `IndexedDB` se o volume crescer), com chave dedicada (ex.: `paperdash_md_studio_v1`).
- **Estrutura de cada documento:**
  ```js
  {
    id: "md-1734567890",
    title: "Sem título.md",
    content: "# Novo documento\n...",
    folder: "Geral",
    tags: [],
    createdAt: 1734567890000,
    updatedAt: 1734567890000,
    isPinned: false
  }
  ```
- **Auto-save com debounce** (ex.: 400 ms) e indicador visual de status (`Salvo` / `Salvando...`).
- **Compatibilidade com PWA:** Atualizar `sw.js` (`CACHE_NAME`) para incluir `./js/markdown-studio.js` no cache offline.

---

## 3. Funcionalidades do Editor Markdown Completo

### 3.1 Barra Lateral de Arquivos (Explorador Interno)
- Painel recolhível com:
  - Botão **Novo documento** (`+`).
  - **Importar `.md` / `.txt`** do computador (`<input type="file" accept=".md,.markdown,.txt">`).
  - Lista de documentos com **busca rápida**, **filtro por pasta/tag** e opção de **fixar (pin)**.
  - Ações por documento: renomear, duplicar, exportar e excluir (com confirmação).

### 3.2 Área de Edição (Editor de Código)
- **Numeração de linhas (gutter)** sincronizada com a rolagem.
- **Destaque de sintaxe em Markdown** (camada leve de highlight ou integração com editor dedicado): títulos, negrito, itálico, código inline/bloco, links, listas, blockquotes e delimitadores LaTeX.
- **Atalhos de produtividade:**
  - `Ctrl/Cmd + B` (negrito), `Ctrl/Cmd + I` (itálico), `Ctrl/Cmd + K` (link)
  - `Ctrl/Cmd + S` (forçar salvamento / baixar `.md`)
  - `Ctrl/Cmd + Z` / `Ctrl/Cmd + Shift + Z` (desfazer / refazer)
  - `Tab` / `Shift + Tab` (indentação / desindentação de listas e código)
  - `Ctrl/Cmd + F` (localizar e substituir no documento)
- **Fechamento automático de pares:** `` ` ``, `*`, `_`, `(`, `[`, `{`.
- **Contadores no rodapé:** palavras, caracteres, linhas, tempo estimado de leitura e posição do cursor (`Ln X, Col Y`).

### 3.3 Barra de Ferramentas (Toolbar)
- Formatação: Títulos (`H1`–`H3`), Negrito, Itálico, Tachado, Citação, Linha horizontal.
- Listas: Lista com marcadores, numerada e **checklist** (`- [ ]`).
- Inserção: Link, Imagem (URL ou base64 local), Tabela (gerador rápido), Bloco de código com linguagem, Fórmula KaTeX, Diagrama Mermaid.
- **Modos de visualização:**
  - **Editor** (apenas código)
  - **Dividido (Split View)** — lado a lado com divisor redimensionável e **scroll sincronizado**
  - **Preview** (apenas visualização renderizada)
- **Sumário automático (Outline / TOC):** gerado a partir dos headings `#`..`######` com clique para navegar.

### 3.4 Preview e Exportação
- Renderização ao vivo com suporte a:
  - GitHub Flavored Markdown (GFM)
  - KaTeX inline e bloco
  - Mermaid (fluxogramas, sequência, estado, ER, etc.)
  - Blocos de código com botão **Copiar código**
  - Tema **claro / escuro** sincronizado com o tema do PaperDash
- **Exportações:**
  - Baixar arquivo `.md`
  - Exportar `.html` standalone (com estilos embutidos)
  - Copiar Markdown puro ou HTML gerado
  - Imprimir / Salvar como PDF via CSS `@media print`

---

## 4. Alterações Necessárias por Arquivo

### 4.1 Novo arquivo: `js/markdown-studio.js`
- Criar o módulo `window.MarkdownStudio` contendo:
  - Gerenciamento de estado e persistência (`localStorage` + auto-save).
  - Renderização do layout (sidebar de arquivos + toolbar + editor + resizer + preview + status bar).
  - Pipeline de renderização: `marked.parse()` → pós-processamento KaTeX e Mermaid → `DOMPurify.sanitize()`.
  - Atalhos de teclado, busca/substituição, inserção de snippets na posição do cursor e scroll sincronizado.
  - Funções de importação e exportação (`.md`, `.html`, impressão PDF).

### 4.2 `js/app.js`
- Adicionar entrada em `MODULES` (logo após `cpp`):
  ```js
  {
    id: "markdown",
    label: "Markdown",
    short: "MD",
    icon: `<rect stroke="none" x="3.5" y="5" width="17" height="14" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 15V9l3 3.5L12.5 9v6M17.5 9v6m0 0l-2-2m2 2l2-2"/><rect x="3.5" y="5" width="17" height="14" rx="2.5"/>`
  }
  ```
- Em `renderNavigation()`: incluir `m.id === "markdown"` na condição de itens sempre habilitados (desktop e mobile).
- Criar `loadMarkdownStudioModule()` seguindo exatamente o padrão de `loadCppStudioModule()`.
- Em `renderActiveModule()`: adicionar o bloco `if (APP.activeTab === "markdown") { ... }`.

### 4.3 `styles.css`
- Adicionar estilos escopados com prefixo `.md-studio-*` para:
  - Layout em altura total (`min-h-[calc(100vh-...)]`) e resizer do Split View.
  - Editor monoespaçado com gutter de linhas e camada de syntax highlight.
  - Tipografia do preview (`.md-studio-preview`: headings, tabelas, blockquotes, código, checklists).
  - Suporte completo a `dark:` e `@media print`.

### 4.4 `sw.js`
- Adicionar `./js/markdown-studio.js` à lista de ativos em cache e incrementar `CACHE_NAME`.

---

## 5. Etapas de Execução Recomendadas

1. **Fase 1 — Integração no Shell:** Registrar `markdown` em `MODULES`, `renderNavigation()`, `loadMarkdownStudioModule()` e `renderActiveModule()` em `js/app.js`, com um placeholder funcional em `js/markdown-studio.js`.
2. **Fase 2 — Editor + Preview Base:** Implementar layout Split View, `textarea` com numeração de linhas, `marked` + `DOMPurify`, auto-save no `localStorage` e barra de status.
3. **Fase 3 — Recursos Ricos:** Integrar KaTeX, Mermaid, toolbar de formatação, atalhos de teclado, scroll sincronizado e botão de copiar em blocos de código.
4. **Fase 4 — Gerenciador de Documentos & Exportação:** Adicionar lista de arquivos (criar, renomear, duplicar, buscar, excluir, pin), importação `.md`, exportação `.md`/`.html`/PDF e sumário (TOC).
5. **Fase 5 — Polimento e Offline:** Refinar estilos claro/escuro em `styles.css`, testar responsividade mobile, atualizar `sw.js` e validar funcionamento sem conexão.

---

## 6. Critérios de Aceitação
- O novo botão **Markdown** aparece na barra lateral esquerda (recolhível) e no menu mobile, podendo ser reordenado e ocultado como os demais itens.
- É possível criar, editar, buscar, importar e exportar múltiplos arquivos `.md` sem precisar abrir um artigo PDF.
- Alterações no editor refletem instantaneamente no preview com suporte a GFM, KaTeX e Mermaid, sem risco de XSS.
- O estado é preservado ao recarregar a página e funciona offline via Service Worker.
