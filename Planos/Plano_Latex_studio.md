# Plano de Implementação — Editor LaTeX Completo com Preview (`LaTeX Studio`) no PaperDash

## 1. Visão Geral e Objetivo

Adicionar um novo módulo **lazy-loaded** na barra lateral esquerda (e na navegação mobile) do **PaperDash**, seguindo o mesmo padrão modular do **Markdown Studio** (`js/markdown-studio.js`) e do **C/C++ Studio** (`js/cpp-studio.js`): o **LaTeX Studio** (`js/latex-studio.js`).

O objetivo é oferecer um ambiente de escrita acadêmica em LaTeX integrado ao PaperDash, **acessível mesmo sem nenhum artigo PDF carregado** (assim como `pdf`, `board`, `kanban`, `cpp` e `markdown`), com:
- Edição rica de código `.tex` e `.bib` (projetos multi-arquivo).
- **Preview em tempo real** com arquitetura híbrida em dois motores complementares:
  1. **Modo Instantâneo 100% Offline (Client-Side):** parser estrutural LaTeX → HTML + `vendor/katex` + `vendor/dompurify`, ideal para PC, tablet e celular sem backend.
  2. **Modo Compilação PDF Real (Opcional, estilo Overleaf):** bridge Python local (`server/latex_bridge.py`) invocando `pdflatex` / `xelatex` / `lualatex` / `latexmk` + `bibtex` / `biber` (ou `tectonic`) e exibindo o PDF compilado via `vendor/pdfjs`, com logs clicáveis e suporte a **SyncTeX**.

---

## 2. Arquitetura Híbrida de Preview (2 Motores Complementares)

```mermaid
flowchart LR
  ED["Editor LaTeX<br/>(js/latex-studio.js)"] -->|"Modo 1: Offline (Debounce ~250ms)"| PARSER["Parser Estrutural LaTeX → HTML<br/>+ Macros (\newcommand)"]
  PARSER --> KATEX["vendor/katex<br/>(Equações inline/bloco)"]
  KATEX --> PURIFY["vendor/dompurify<br/>(Sanitização XSS)"]
  PURIFY --> PAPER["Paper View (Folha A4)<br/>Scroll Sincronizado"]

  ED -->|"Modo 2: PDF Real (Ctrl+Enter / Botão)"| BRIDGE["Bridge Local Python<br/>(127.0.0.1:8766)"]
  BRIDGE --> TEX["pdflatex / xelatex / lualatex<br/>+ bibtex / biber + synctex"]
  TEX -->|"PDF + .log estruturado + SyncTeX"| PDFJS["vendor/pdfjs<br/>Preview PDF + Jump Bidirecional"]
```

### 2.1 Modo 1 — Preview Instantâneo Offline (Client-Side)
Funciona **100% offline** no navegador em qualquer dispositivo (desktop, Android, iOS), sem depender de servidor local ou instalação de TeX Live/MiKTeX.

- **Pipeline:** `Código LaTeX` → `Extração de Preâmbulo & Macros` → `Parser Estrutural LaTeX → HTML` → `Renderização Matemática (vendor/katex)` → `Sanitização (vendor/dompurify)` → `Paper View (Folha A4)`.
- **Subconjunto estrutural suportado:**
  - **Preâmbulo e metadados:** `\documentclass`, `\title{...}`, `\author{...}`, `\date{...}`, `\maketitle`, `\newcommand` / `\renewcommand` (convertidos para a opção `macros` do KaTeX).
  - **Estrutura e hierarquia:** `\section`, `\subsection`, `\subsubsection`, `\paragraph` (com numeração automática e variantes com `*`), `\tableofcontents` (gerado a partir dos títulos).
  - **Formatação de texto:** `\textbf`, `\textit`, `\underline`, `\texttt`, `\emph`, `\textsc`, `\href{url}{texto}`, `\url{...}`, `\color{...}` / `\textcolor{...}`.
  - **Ambientes acadêmicos:** `abstract`, `quote`, `quotation`, `theorem`, `lemma`, `proposition`, `corollary`, `definition`, `example`, `remark`, `proof` (com símbolo `□` ao final).
  - **Listas:** `itemize`, `enumerate`, `description` (incluindo listas aninhadas e `\item[rótulo]`).
  - **Tabelas:** ambiente `tabular` (alinhamentos `l`, `c`, `r`, `\hline`, `&`, `\\`, `\multicolumn` básico) e `table` com `\caption`.
  - **Figuras e imagens:** ambiente `figure` com `\includegraphics[width=...]{caminho}` resolvendo imagens locais armazenadas no projeto (DataURL/Blob no IndexedDB) e `\caption`.
  - **Notas e código:** `\footnote{...}` (renderizado como notas numeradas no rodapé da folha) e ambientes `verbatim` / `lstlisting`.
  - **Referências cruzadas e bibliografia básica:** indexação de `\label{...}` para resolver `\ref{...}` e `\eqref{...}` com links internos clicáveis; resolução de `\cite{...}` usando entradas do arquivo `.bib` do projeto ou ambiente `thebibliography`.
- **Matemática via `vendor/katex`:**
  - Delimitadores: `$...$`, `$$...$$`, `\(...\)`, `\[...\]`.
  - Ambientes matemáticos de bloco: `equation`, `equation*`, `align`, `align*`, `gather`, `gather*`, `multline`, `cases`, `pmatrix`, `bmatrix`, `vmatrix`.
  - Cache incremental de expressões KaTeX (por hash da string + modo display) e debounce (~250 ms) para manter digitação fluida em documentos longos.
- **Visualização em Folha A4 (Paper View):**
  - Moldura simulando páginas A4 com tipografia acadêmica (serifada para corpo, monoespaçada para código), numeração automática de seções, figuras, tabelas e equações.
  - Toggle dedicado de **"Folha clara"** (mantém a folha branca mesmo quando o PaperDash está em modo escuro).
  - Degradação graciosa: comandos/ambientes desconhecidos não quebram o preview — são exibidos como blocos discretos informativos ou preservam seu conteúdo textual, com aviso sugerindo o **Modo PDF Real** quando necessário.

### 2.2 Modo 2 — Compilação PDF Real (Opcional, Overleaf-like)
Para documentos que exigem fidelidade tipográfica total do TeX (TikZ, `beamer`, pacotes ABNT/IEEE/SBC complexos, bibliografia avançada com `biblatex`/`biber`).

- **Bridge Local (`server/latex_bridge.py`):**
  - Segue exatamente a convenção de `server/cpp_bridge.py` (FastAPI + Uvicorn em `127.0.0.1:8766`, CORS configurado para origem local/GitHub Pages/Live Preview).
  - `GET /health`: verifica ferramentas disponíveis no sistema (`pdflatex`, `xelatex`, `lualatex`, `latexmk`, `bibtex`, `biber`, `tectonic`, `synctex`) e retorna versões e status para o indicador de conexão do LaTeX Studio.
  - `POST /compile`:
    - Recebe os arquivos do projeto (`files`: mapa relativo caminho → conteúdo texto ou base64 para imagens), `entrypoint` (ex.: `main.tex`), `engine` (`pdflatex` | `xelatex` | `lualatex` | `tectonic`), `bibTool` (`auto` | `bibtex` | `biber` | `none`) e `synctex: true`.
    - Grava em diretório temporário isolado por requisição/sessão (`tempfile.mkdtemp(prefix="paperdash_latex_")`), executando com `-interaction=nonstopmode -halt-on-error -synctex=1` (**sem `-shell-escape`** por segurança) e timeout configurável (ex.: `30s`).
    - Executa passagens necessárias (ex.: `latex` → `bibtex`/`biber` → `latex` × 2, ou `latexmk`).
    - Retorna `{ ok, pdfBase64, compileMs, engineUsed, diagnostics: [{ severity, file, line, message }], rawLog }`.
  - `POST /synctex`:
    - Suporta `forward` (arquivo + linha + coluna → `{ page, x, y, width, height }`) e `backward` (página + coordenadas no PDF → `{ file, line, column }`) usando o binário `synctex` quando disponível.
- **Visualizador de PDF integrado (`vendor/pdfjs`):**
  - Reaproveita `vendor/pdfjs` já empacotado no PaperDash para renderizar o PDF compilado dentro do próprio painel de preview do LaTeX Studio (sem sair da aba), com controles de zoom, paginação, ajuste à largura, destaque visual de SyncTeX e botão **Baixar `.pdf`**.
- **Alternativa futura 100% browser (WASM):**
  - Possibilidade de integrar futuramente um motor TeX em WebAssembly (como **SwiftLaTeX** ou **BusyTeX**) para compilação PDF real sem servidor Python. Mantido como evolução posterior por conta do tamanho dos pacotes/fontes TeX (dezenas de MB) e impacto no cache offline do PWA.

---

## 3. Modelo de Dados, Projetos Multi-Arquivo e Persistência

Diferente de editores de arquivo único, projetos LaTeX frequentemente possuem `main.tex`, `referencias.bib`, capítulos em `.tex` e figuras.

### 3.1 Estrutura de Dados
```js
// LatexProject
{
  id: "tex-proj-1734567890",
  name: "Artigo_SBC_2026",
  entrypoint: "main.tex",
  activeFileId: "file-main",
  enginePreference: "instant", // "instant" | "pdflatex" | "xelatex" | "lualatex" | "tectonic"
  createdAt: 1734567890000,
  updatedAt: 1734567890000,
  isPinned: false,
  files: [
    {
      id: "file-main",
      path: "main.tex",
      kind: "tex", // "tex" | "bib" | "cls" | "sty" | "image"
      content: "\\documentclass{article}...", // texto UTF-8 ou DataURL para imagens
      updatedAt: 1734567890000
    }
  ]
}
```

### 3.2 Persistência Offline (`IndexedDB` + `localStorage`)
- **`IndexedDB` dedicado (`PaperDashLatexDB`, versão `1`):**
  - Store `"projects"` (`keyPath: "id"`): armazena projetos completos, incluindo imagens locais em DataURL/Blob sem esbarrar no limite de ~5 MB do `localStorage`.
  - Store `"snapshots"` (`keyPath: "id"`): histórico leve de versões/snapshots manuais ou automáticos por projeto.
- **`localStorage` para preferências rápidas de UI:**
  - `paperdash_latex_prefs_v1`: `{ activeProjectId, viewMode: "split" | "editor" | "preview", splitRatio: 0.5, paperLightMode: true, bridgeUrl: "http://127.0.0.1:8766", fontSize: 14, wordWrap: true }`.
- **Auto-save:** debounce de `400 ms` com indicador visual de status (`Salvo` / `Salvando...` / `Erro ao salvar`).
- **Importação e Exportação:**
  - **Importar:** arquivos `.tex`, `.bib`, `.sty`, `.cls` e imagens (`.png`, `.jpg`, `.jpeg`, `.svg`, `.webp`).
  - **Exportar:**
    - Arquivo `.tex` ativo (ou pacote `.json` com todos os arquivos do projeto para backup/compartilhamento).
    - `.html` standalone (no Modo 1, com estilos e KaTeX aplicados).
    - `.pdf` via `@media print` (no Modo 1) ou download direto do `.pdf` compilado (no Modo 2).

---

## 4. Funcionalidades do Editor e Experiência de Uso (UX)

### 4.1 Layout de 3 Painéis Recolhíveis
1. **Painel Esquerdo — Explorador de Projetos e Arquivos (recolhível):**
   - Seletor/lista de projetos (criar novo, escolher template, renomear, duplicar, fixar, excluir, importar/exportar backup `.json`).
   - Árvore de arquivos do projeto ativo (`main.tex`, `referencias.bib`, `figuras/...`), com botão para definir o arquivo principal (`entrypoint`) e upload de imagens.
   - Aba alternável para **Sumário (Outline)** gerado automaticamente a partir de `\section`, `\subsection`, `\subsubsection` com clique para saltar para a linha.
2. **Painel Central — Editor de Código LaTeX:**
   - **Numeração de linhas (gutter)** sincronizada com a rolagem e marcadores clicáveis de erro/aviso na margem.
   - **Realce de sintaxe LaTeX:** comandos (`\section`, `\frac`), ambientes (`\begin{...}` / `\end{...}`), delimitadores matemáticos (`$...$`, `\[...\]`), comentários (`% ...`) e destaque de chaves/colchetes correspondentes.
   - **Fechamento automático:** pares `{ }`, `[ ]`, `$ $` e auto-fechamento de ambiente ao digitar `\begin{nome}` → insere `\end{nome}`.
   - **Autocomplete contextual (`Ctrl+Space` ou automático após `\`):**
     - Comandos LaTeX e símbolos matemáticos frequentes.
     - Chaves de `\cite{...}` extraídas em tempo real do arquivo `.bib` do projeto.
     - Labels de `\ref{...}` e `\eqref{...}` extraídos de `\label{...}` no projeto.
   - **Atalhos de produtividade:**
     - `Ctrl/Cmd + B` (`\textbf{...}`), `Ctrl/Cmd + I` (`\textit{...}`), `Ctrl/Cmd + M` (`$...$`)
     - `Ctrl/Cmd + Enter` (compilar/atualizar preview imediatamente)
     - `Ctrl/Cmd + S` (forçar salvamento / exportar)
     - `Ctrl/Cmd + F` (localizar e substituir com suporte a regex)
     - `Tab` / `Shift + Tab` (indentar / desindentar seleção)
3. **Painel Direito — Preview + Diagnósticos:**
   - Divisor redimensionável (Split View) e seletor de modo: **Editor** | **Dividido** | **Preview**.
   - Alternador rápido de motor: **Preview Instantâneo (Offline)** vs **PDF Real (Bridge)**.
   - **Painel inferior recolhível de Diagnósticos (Logs & Erros):** lista erros e warnings (de sintaxe KaTeX no Modo 1 ou do `.log` do TeX no Modo 2); clicar em um item posiciona o cursor exatamente no arquivo e linha correspondentes.
   - **Scroll sincronizado:** por âncoras de linha/bloco no Modo 1 e via **SyncTeX** (bidirecional) no Modo 2.

### 4.2 Toolbar Acadêmica, Templates e Integração com o PaperDash
- **Toolbar:** negrito, itálico, título/seção, lista, tabela (gerador rápido de linhas/colunas), matriz, figura, equação em bloco, citação `\cite{}` e **Paleta de Símbolos Matemáticos** (letras gregas, operadores, conjuntos, lógica, setas).
- **Templates iniciais prontos:**
  1. Artigo Acadêmico Padrão (`article`)
  2. Artigo SBC / IEEE (duas colunas simuladas no preview)
  3. Relatório / Trabalho Acadêmico (com capa, resumo e bibliografia)
  4. Lista de Exercícios / Notas de Aula (com ambientes `theorem`, `definition`, `proof`)
  5. Apresentação (`beamer` — renderização por slides no Modo 1 ou PDF real no Modo 2)
- **Integração nativa com o PaperDash:** botão **"Importar do Artigo"** na toolbar para copiar equações do *Cofre Técnico* ou definições do *Glossário* do artigo científico aberto no PaperDash diretamente para o editor LaTeX.
- **Barra de status no rodapé:** contagem de linhas, palavras, posição do cursor (`Ln X, Col Y`), motor ativo, status do Bridge Local (`Conectado` / `Offline`) e tempo da última compilação.

---

## 5. Alterações Necessárias por Arquivo no Repositório

### 5.1 Novo arquivo: `js/latex-studio.js`
Módulo auto-contido expondo `window.LatexStudio` com `renderWorkspace()`, organizado internamente em submódulos claros:
- **StorageManager:** wrapper assíncrono para `PaperDashLatexDB` (`IndexedDB`) + preferências no `localStorage`.
- **LatexParser & KaTeXRenderer:** tokenizador/parser estrutural LaTeX → HTML com suporte a macros, referências cruzadas, `.bib` básico, cache de KaTeX e sanitização com `DOMPurify`.
- **LatexEditor:** controle de `textarea` + camada de syntax highlight, gutter de numeração/erros, autocomplete (`\`, `\ref`, `\cite`), localizar/substituir e atalhos.
- **BridgeClient & PdfPreview:** comunicação HTTP com `server/latex_bridge.py` (`/health`, `/compile`, `/synctex`) e renderização das páginas via `vendor/pdfjs`.
- **Templates & SymbolPalette:** catálogo de templates iniciais e paleta de símbolos matemáticos.

### 5.2 `js/app.js`
1. **Registrar módulo em `MODULES`** (logo após `markdown`):
   ```js
   {
     id: "latex",
     label: "LaTeX",
     short: "TeX",
     icon: `<rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 9.5h4M8.5 9.5v5.5M12.5 11.5l3 3.5m0-3.5l-3 3.5"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/>`
   }
   ```
2. **Habilitar navegação independente de artigo em `renderNavigation()`:** incluir `m.id === "latex"` nas condições `enabled` (desktop e mobile).
3. **Carregamento sob demanda (`loadLatexStudioModule()`):** seguir exatamente o padrão de `loadMarkdownStudioModule()` (cache de Promise em `APP._latexStudioLoadPromise`, injeção dinâmica de `./js/latex-studio.js`).
4. **Renderização em `renderActiveModule()`:** adicionar o bloco `if (APP.activeTab === "latex")` chamando `window.LatexStudio.renderWorkspace()` ou `loadLatexStudioModule()`.
5. **Layout de estúdio em `syncWorkspaceLayout()`:**
   - Adicionar `const isLatexTab = APP.activeTab === "latex";`
   - Alternar `document.body.classList.toggle("latex-studio-lock", isLatexTab);`
   - Aplicar ao `#main-content` o mesmo padding compacto de tela cheia usado em `isMarkdownTab` (`"flex-1 p-2 sm:p-3 pb-20 md:pb-1.5 min-w-0 min-h-0 flex flex-col"`).

### 5.3 `styles.css`
- Adicionar estilos escopados com prefixo `.latex-studio-*`:
  - Trava de viewport `.latex-studio-lock` (espelhando `.md-studio-lock` para rolagem independente entre editor e preview).
  - Editor monoespaçado com gutter de linhas, marcadores de erro/warning e overlay de syntax highlight alinhado por pixel.
  - Popover de autocomplete e paleta de símbolos matemáticos.
  - Estilo **Paper View (Folha A4)** para o preview do Modo 1 (`.latex-studio-paper`), tipografia acadêmica, tabelas, caixas de teorema/prova, notas de rodapé e suporte a `.latex-studio-paper--light` no tema escuro.
  - Responsividade mobile (abas alternáveis entre Arquivos / Editor / Preview em telas `< 768px`) e regras `@media print` para imprimir/salvar a folha A4 diretamente.

### 5.4 `sw.js`
- Adicionar `"./js/latex-studio.js"` ao array `PRECACHE_ASSETS`.
- Incrementar `CACHE_NAME` (ex.: `"paperdash-pwa-v92"`).

### 5.5 `server/latex_bridge.py` + scripts auxiliares (Opcional — Modo 2)
- `server/latex_bridge.py`: servidor FastAPI/Uvicorn em `127.0.0.1:8766` com `/health`, `/compile` e `/synctex`.
- `server/start_latex_bridge.sh` e `server/start_latex_bridge.bat`: scripts práticos para iniciar o bridge local no Linux/macOS/Windows, seguindo o padrão de `server/start_cpp_bridge.sh` e `server/start_cpp_bridge.bat`.

---

## 6. Roadmap de Implementação em Fases

1. **Fase 1 — Integração no Shell do PaperDash:**
   - Registrar `latex` em `MODULES`, `renderNavigation()`, `loadLatexStudioModule()`, `renderActiveModule()` e `syncWorkspaceLayout()` em `js/app.js`.
   - Criar `js/latex-studio.js` com estrutura base e placeholder funcional.
2. **Fase 2 — Editor Base + Preview Instantâneo Offline (Modo 1):**
   - Implementar Split View redimensionável (Editor / Dividido / Preview), numeração de linhas, toolbar básica e barra de status.
   - Construir o parser estrutural LaTeX → HTML integrado a `vendor/katex` (com extração de `\newcommand`) e `vendor/dompurify`, exibido em Paper View (Folha A4).
3. **Fase 3 — Projetos Multi-Arquivo em IndexedDB + Templates + Exportação:**
   - Implementar `PaperDashLatexDB` no `IndexedDB`, auto-save com debounce, explorador de projetos/arquivos, upload de imagens locais e os 5 templates prontos.
   - Adicionar importação (`.tex`, `.bib`, imagens) e exportação (`.tex`, `.html`, `.json` de backup e impressão PDF via `@media print`).
4. **Fase 4 — Produtividade Avançada no Editor:**
   - Adicionar syntax highlight, fechamento automático de pares/ambientes, autocomplete (`\`, `\ref`, `\eqref`, `\cite`), localizar/substituir, paleta de símbolos matemáticos, outline clicável, scroll sincronizado e importação de snippets do artigo aberto no PaperDash.
5. **Fase 5 — Bridge Local (`server/latex_bridge.py`) + PDF.js + SyncTeX (Modo 2):**
   - Implementar `server/latex_bridge.py` (`/health`, `/compile`, `/synctex`) e scripts de inicialização.
   - Integrar `vendor/pdfjs` no painel de preview do LaTeX Studio, painel de logs/diagnósticos clicáveis e salto bidirecional SyncTeX.
6. **Fase 6 — Polimento, Responsividade Mobile e PWA Offline:**
   - Refinar tema claro/escuro, alternância de painéis no mobile, atalhos de teclado, cache no `sw.js` e bateria completa de testes.

---

## 7. Riscos Técnicos, Limitações e Mitigações

| Risco / Limitação | Impacto | Mitigação |
| :--- | :--- | :--- |
| **Cobertura parcial do parser client-side** (pacotes como TikZ ou macros complexas não rodam em JS puro) | Preview do Modo 1 não reproduz 100% de documentos avançados | Degradação graciosa (exibe aviso discreto sem quebrar o layout) e botão rápido para alternar ao **Modo PDF Real** via bridge. |
| **Performance em arquivos grandes** | Travamento ao digitar se re-renderizar tudo a cada tecla | Debounce (~250 ms), cache de expressões KaTeX por hash e atualização apenas quando o conteúdo mudar. |
| **Segurança XSS no preview HTML** | Injeção de HTML/JS malicioso via conteúdo importado | Sanitização obrigatória com `vendor/dompurify` antes de inserir qualquer HTML gerado no DOM. |
| **Segurança na compilação local (`server/latex_bridge.py`)** | Execução de comandos arbitrários ou acesso fora do diretório temporário | Escutar apenas em `127.0.0.1`, nunca passar `-shell-escape`, aplicar timeout rigoroso (30s) e validar/sanitizar todos os caminhos de arquivo contra *path traversal*. |
| **Quota de armazenamento offline** | Projetos com muitas imagens pesadas podem consumir espaço | Usar `IndexedDB` (em vez de `localStorage`), comprimir/avisar sobre imagens muito grandes e permitir exportar backup `.json`. |

---

## 8. Critérios de Aceitação e Verificação

- [ ] **Navegação e Lazy Loading:** O botão **LaTeX** aparece na barra lateral esquerda e no menu mobile, funciona sem artigo PDF aberto e só carrega `js/latex-studio.js` quando acessado pela primeira vez.
- [ ] **Modo 1 (Offline):** Digitar texto LaTeX com `\section`, listas, tabelas, `\textbf`, `\cite`, `\ref` e equações `$...$` / `align` atualiza o preview em Folha A4 em tempo real, sem erros no console e sem acesso à internet.
- [ ] **Multi-arquivo e Persistência:** Criar um projeto com `main.tex`, `referencias.bib` e uma imagem local, recarregar a página e confirmar que tudo permanece salvo no `IndexedDB`.
- [ ] **Modo 2 (Bridge Local, quando ativo):** Compilar um projeto real via `server/latex_bridge.py`, visualizar o PDF renderizado por `vendor/pdfjs`, clicar em um erro no painel de logs e verificar o salto do cursor para a linha exata, além do SyncTeX bidirecional.
- [ ] **Temas e Responsividade:** Validar tema claro/escuro (incluindo toggle de folha clara), layout desktop Split View e navegação por abas no mobile.
- [ ] **PWA Offline:** Após atualizar `sw.js`, simular modo offline no DevTools e confirmar que o LaTeX Studio abre e renderiza fórmulas KaTeX normalmente.
