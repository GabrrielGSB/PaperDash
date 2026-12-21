# PaperDash — Plano de implementação do LaTeX Studio

> **Para a IA que vai implementar:** este documento descreve a implementação
> de um módulo novo, o **LaTeX Studio**, cuja interface já foi prototipada e
> aprovada pelo dono do projeto (Gabriel). A página aprovada está reproduzida
> por completo no apêndice (seção 13): implemente **exatamente aquela cara e
> aquele comportamento**, sobre a arquitetura já planejada em
> `Planos/Plano_Latex_studio.md` (que continua sendo a base factual do
> módulo — este plano não o substitui, ele o concretiza na interface
> aprovada e diz, arquivo por arquivo, onde mexer). Siga os padrões que já
> existem no PaperDash (módulo lazy como o Markdown/C/C++ Studio, tema
> slate/índigo claro e escuro, Tailwind compilado local + `styles.css`,
> vendor 100% local, PWA offline). Ao final, confira o checklist da seção 11.

## 0. Contexto rápido

- O LaTeX Studio **ainda não existe** no código: hoje há só o plano
  `Planos/Plano_Latex_studio.md`. Não há `js/latex-studio.js`, não há item
  "latex" em `MODULES` (`js/app.js`), não há bridge em `server/`. Tudo que
  este plano manda criar é novo; tudo que manda modificar está listado na
  seção 10 com o ponto exato de encaixe.
- Referências de padrão já existentes no repo (verificadas no código):
  - `js/markdown-studio.js` — módulo lazy que expõe `window.MarkdownStudio`
    com `renderWorkspace()`, IIFE, estado próprio e persistência local. É o
    molde estrutural do novo módulo.
  - `js/cpp-studio.js` — editor de código com bridge local
    (`serverUrl: "http://127.0.0.1:8765"`, `checkHealth()`), molde da
    integração com a bridge de compilação.
  - `js/spice/spice-examples-explorer.js` + janela `.spice-float-win`
    (`#spice-examples-win` em `js/spice-studio.js`, estilos em
    `styles.css`) — gerenciador de arquivos flutuante a replicar.
  - `js/app.js` — `MODULES`, `renderNavigation()`, `switchTab()`,
    `loadMarkdownStudioModule()` / `loadCppStudioModule()` /
    `loadSpiceStudioModule()` / `loadPdfViewerModule()`,
    `renderActiveModule()` e `syncPdfLayout()` (é esta a função de layout
    do shell; o plano original a chama de `syncWorkspaceLayout()`, nome que
    não existe no código atual).
  - `vendor/katex` e `vendor/dompurify` já carregados em `index.html`;
    `vendor/pdfjs` carregado sob demanda via `loadScriptOnce()` dentro de
    `loadPdfViewerModule()`.
- A interface aprovada herda a linguagem visual já aprovada no Markdown
  Studio: botões só com símbolo, engrenagem de configurações com
  interruptores, abinhas semicirculares meio escondidas sob o nome,
  gerenciador de arquivos flutuante, selos de nível no sumário, tema escuro
  slate/índigo (e claro equivalente).

O que implementar, em resumo:

1. Menu de configurações (engrenagem) com interruptores.
2. Padrões ao abrir: barra de inserção oculta, quebra de linha ligada.
3. Botões Arquivos e Sumário só com símbolo; selos de nível no sumário.
4. Gerenciador de arquivos flutuante de projeto multi-arquivo.
5. Abinhas semicirculares Editor/Dividido/Preview sob o nome do projeto.
6. Editor `.tex`/`.bib` com abas de arquivos, sintaxe e numeração.
7. Preview instantâneo em folha A4, seletor de motor só com símbolos,
   botão Compilar e gaveta de log com diagnósticos clicáveis.
8. Barra de inserção LaTeX, exportação e barra de status.
9. Arquitetura e dados (IndexedDB, prefs, autosave, bridge PDF real).
10. Mapa exato de arquivos: o que criar e o que modificar, um a um.

---

## 1. Menu de configurações (engrenagem)

**O que é**

- Na linha principal da barra do módulo, à direita, ficam nesta ordem:
  botão **Compilar**, botão **Exportar** e botão de **engrenagem, apenas o
  símbolo** (sem texto e sem setinha), que abre o **menu de
  configurações**.
- Dentro do menu, quatro **interruptores liga/desliga** (toggle switch) com
  nome e descrição curta, e um item de ação:
  - **Barra de inserção** — "Seção, equação, figura, tabela, `\cite`,
    `\ref` e ambientes". Mostra/esconde de vez a barra de inserção
    (seção 8).
  - **Quebra** — "Quebra de linha automática no editor".
  - **Sync** — "Rolagem sincronizada entre editor e folha A4".
  - **Folha clara** — "Folha A4 branca mesmo com o PaperDash escuro".
  - Separador, depois **Localizar e substituir** (item de menu com o
    atalho `Ctrl+F` à direita): fecha o menu e abre a barra de
    localizar/substituir do editor.
- O menu fecha ao clicar fora, ao apertar Esc e ao escolher "Localizar".
  Os interruptores **não** fecham o menu ao serem alternados (dá para mexer
  em vários seguidos).
- A engrenagem mantém `title` e `aria-label` "Configurações do editor" e
  `aria-haspopup="menu"` / `aria-expanded`; cada interruptor usa
  `role="menuitemcheckbox"` com `aria-checked` sincronizado ao estado.
- Visual: popover no tema slate/índigo, igual aos outros menus do
  PaperDash (ex.: menu de Exportar do Markdown Studio), nos temas claro e
  escuro.

**Implementação sugerida**

- IDs no padrão do projeto, prefixo `latex-studio-` (ex.:
  `#latex-studio-config-btn`, `#latex-studio-config-menu`), adaptando do
  protótipo (`#btn-config`, `#menu-config`, `.config-menu`, `.config-item`,
  `.switch`).
- Cada interruptor reflete e altera o estado do módulo
  (`insertBarOpen`, `wordWrap`, `syncScroll`, `paperLightMode`) e persiste
  nas preferências (seção 9). Ao abrir o menu, sincronizar os
  interruptores com o estado.

## 2. Padrões ao abrir

- **Barra de inserção desativada por padrão**: o módulo abre sem a barra;
  ela só aparece ligando o interruptor na engrenagem.
- **Quebra de linha ativada por padrão**: o editor abre com quebra ligada e
  o interruptor já ligado no menu.
- **Sync ligado** e **Folha clara ligada** por padrão (folha branca mesmo
  no tema escuro; desligar faz a folha acompanhar o tema).
- **Modo de visualização padrão: Dividido** (editor + preview lado a lado,
  divisor redimensionável, duplo clique volta a 50/50).
- **Motor padrão: Instantâneo** (offline), sem depender de bridge.
- Se o usuário já tiver preferência salva, respeitar a preferência salva;
  os padrões acima valem para quem ainda não tem nada salvo. A tela deve
  abrir já no estado certo, sem "piscar" barra nem folha.

## 3. Botões Arquivos e Sumário só com símbolo; selos no sumário

- À esquerda da linha principal: **Arquivos** só com ícone de **pasta** e
  **Sumário** só com ícone de **índice/lista hierárquica** (linhas com
  recuo). Sem texto visível; `title` e `aria-label` ("Arquivos",
  "Sumário") mantidos, `aria-pressed` quando a janela/painel está aberto.
- O botão Arquivos abre/fecha a janela flutuante da seção 4 (toggle, como
  no SPICE). O botão Sumário abre/fecha o painel de sumário.
- **Sumário**: painel lateral recolhível gerado a partir de `\section`,
  `\subsection`, `\subsubsection` e `\paragraph` (incluindo variantes com
  `*` e capítulos incluídos via `\input`/`\include`), com:
  - **Selo de nível** ao lado de cada item mostrando a numeração
    (`1`, `2.1`, `2.1.1`…), com peso visual decrescente conforme o nível
    aprofunda: nível 1 selo sólido em índigo e texto em negrito; nível 2
    selo índigo suave com borda; nível 3 selo discreto em cinza; nível 4
    selo transparente/discreto, mantendo o recuo crescente por nível.
  - Nome do arquivo de origem à direita do item quando a seção vem de um
    capítulo incluído (ex.: `capitulos/metodologia.tex`), em fonte
    monoespaçada pequena e discreta.
  - Clique no item salta para a linha correspondente no editor (abrindo a
    aba do arquivo, se for outro) e rola o preview até o bloco.
  - Botão ✕ para fechar o painel; estado vazio com texto explicativo
    quando o documento não tem seções.

## 4. Gerenciador de arquivos flutuante (projeto multi-arquivo)

Janela flutuante estilo gerenciador de arquivos de Windows/Linux,
replicando a do SPICE Studio (`js/spice/spice-examples-explorer.js` e a
janela `.spice-float-win` / `#spice-examples-win`), adaptada a **projeto
LaTeX multi-arquivo**:

- Clicar no botão de pasta abre a janela **"Arquivos do projeto"** com o
  nome do projeto no cabeçalho; janela **arrastável pelo cabeçalho**,
  **redimensionável**, botão ✕ para fechar; clicar de novo no botão de
  pasta fecha (toggle).
- Dentro da janela:
  - **Trilha de navegação (breadcrumbs)** com botão de voltar (←):
    ex. `Artigo_SBC_2026 › capitulos`; clicar num trecho navega para
    aquela pasta. À direita da trilha, ações rápidas só com símbolo:
    **novo arquivo .tex**, **nova pasta**, **importar** (`.tex`, `.bib`,
    `.sty`, `.cls`, imagem).
  - **Grade de itens**: pastas (ícone de pasta) e arquivos com selo de
    tipo (**TeX**, **BIB**, imagem etc.), nome embaixo de cada um. O
    **arquivo principal** (`entrypoint`, ex.: `main.tex`) é marcado com
    uma **estrela** no item da grade (e nas abas, seção 6) — atenção: a
    estrela é só aqui e nas abas; ao lado do nome do projeto na barra
    principal fica apenas o selo `.tex`, sem estrela (seção 5).
  - **Subpastas aninhadas** em vários níveis (ex.: `capitulos/`,
    `figuras/`). **Duplo clique** numa pasta entra nela; **duplo clique**
    num arquivo de texto abre o arquivo numa aba do editor (marcando o
    arquivo aberto com um pontinho índigo).
  - **Seleção** com clique simples (destaque visual).
  - **Renomeação inline**: pelo menu de contexto, por F2, ou ao criar item
    novo (já nasce em modo de renomear; Enter confirma, Esc cancela).
    Renomear atualiza o `path` do arquivo no projeto.
  - **Menu de contexto com botão direito** (e toque longo no tablet):
    sobre um item → **Abrir**, **Renomear**, **Definir como principal**
    (só para `.tex`), **Excluir**; sobre o espaço vazio → **Novo arquivo
    .tex**, **Novo arquivo .bib**, **Nova pasta**, **Importar arquivo**.
  - **Arrastar e soltar**: arrastar arquivos/pastas para dentro de outra
    pasta ou para um trecho da trilha move o item (atualizando `path`).
  - **Teclas**: F2 renomeia, Delete exclui o selecionado, Enter abre,
    Backspace volta um nível.
  - Rodapé com contagem (ex.: "2 pastas · 3 arquivos") e dica de uso
    ("Duplo clique abre · botão direito: opções · arraste para mover").
- **Modelo de dados**: o projeto é uma lista de arquivos com caminho
  (`files[]` com `path`, `kind`, `content` — seção 9); as pastas da grade
  são derivadas dos caminhos (e pastas vazias criadas pelo usuário são
  guardadas para não sumirem). Não é a árvore `parentId` do SPICE; adapte
  o comportamento visual, não o modelo.
- Tema visual slate/índigo, claro e escuro; no celular a janela ocupa
  quase a tela toda, sem redimensionar.

## 5. Nome do projeto e abinhas semicirculares Editor/Dividido/Preview

- **Centro da linha principal**: campo editável com o **nome do projeto**
  (ex.: `Artigo_SBC_2026`, placeholder "Nome do projeto...") e, colado à
  direita dele, um selo discreto mostrando **apenas `.tex`** — sem
  estrelinha e sem nome de arquivo. Editar o campo renomeia o projeto
  (persistido).
- Os três botões de modo de visualização são **ícones** em forma de
  mini-janelas, sem texto visível:
  - **Editor**: código `</>`.
  - **Dividido**: janela partida ao meio.
  - **Preview**: um olho.
  - Nome de cada modo no `title`/`aria-label`, modo ativo em **índigo
    sólido**, `aria-pressed` sincronizado.
- Eles ficam **logo abaixo do campo do nome do projeto**, **meio
  escondidos atrás dele**, como abinhas:
  - Forma de cada botão: **laterais retas subindo** (parte escondida atrás
    do campo) e **borda de baixo em semicírculo** bem arredondado
    (meia-elipse).
  - **Encolhido**, só aparece a **pontinha curva** do semicírculo abaixo
    do campo (cerca de 11px), translúcida/discreta; a aba ativa tem a
    pontinha em índigo.
  - **Nada da parte de cima vaza por cima do campo do nome** nem pelas
    laterais: recorte duro na linha de baixo do campo (no protótipo, o
    dock `.view-dock` posicionado atrás do campo, com fundo opaco no
    contêiner do título terminando na base do campo).
  - **Hover por botão individual**: passar o mouse sobre a pontinha de um
    botão faz **só aquele botão descer** e se revelar por completo,
    **flutuando por cima do editor** (overlay absoluto, sem empurrar o
    layout e sem ocupar espaço vertical); os outros dois continuam
    encolhidos. Ao tirar o mouse, recolhe. Clicar troca o modo.
  - **Toque (tablet/celular)**: primeiro toque na pontinha revela só
    aquele botão (sem trocar o modo); segundo toque escolhe o modo e
    recolhe. Foco por teclado também revela.
- As abinhas **não ocupam linha própria** na barra: o editor sobe e usa o
  espaço. Em telas estreitas, garantir que as pontinhas não cubram
  Compilar/Exportar/engrenagem (no protótipo, o nome do projeto desce
  para a última linha da barra no celular).
- **Barra lateral do PaperDash**: o módulo entra na navegação existente
  (seção 10) e, com a sidebar recolhida, aparece só o ícone, destacado
  como ativo — como no protótipo. Não criar uma sidebar própria dentro do
  módulo; reaproveitar a do shell.

## 6. Editor: abas de arquivos, sintaxe, linhas, localizar

- **Abas de arquivos abertos** sobre o editor (como no VS Code): nome do
  arquivo, estrela no arquivo principal, ✕ para fechar a aba, aba ativa
  destacada; abrir arquivo pelo gerenciador cria/foca a aba; fechar a aba
  ativa foca a vizinha. Arquivos de imagem **não** abrem em aba por
  enquanto (ver seção 12).
- **Editor de código** (`textarea` + camada de destaque alinhada por pixel,
  mesmo padrão dos outros studios):
  - **Destaque de sintaxe LaTeX**: comandos (`\section`, `\frac`),
    ambientes (`\begin{...}` / `\end{...}`), delimitadores matemáticos
    (`$...$`, `\[...\]`), comentários (`% ...`), chaves/colchetes.
  - **Destaque próprio para `.bib`**: tipo da entrada (`@article{...}`),
    chave, campos e valores.
  - **Numeração de linhas** (gutter) sincronizada com a rolagem, com
    marcadores de erro/aviso na margem vindos dos diagnósticos (seção 7).
  - Quebra de linha conforme o interruptor **Quebra** (seção 1).
  - Fechamento automático de pares `{ }`, `[ ]`, `$ $` e de ambiente ao
    digitar `\begin{nome}` → insere `\end{nome}`; Tab/Shift+Tab indenta.
  - Atalhos: `Ctrl/Cmd+B` (`\textbf{...}`), `Ctrl/Cmd+I`
    (`\textit{...}`), `Ctrl/Cmd+M` (`$...$`), `Ctrl/Cmd+Enter` compilar,
    `Ctrl/Cmd+S` forçar salvamento, `Ctrl/Cmd+F` localizar/substituir.
  - Autocomplete contextual após `\` (comandos frequentes), dentro de
    `\cite{...}` (chaves do `.bib` do projeto) e de `\ref{...}` /
    `\eqref{...}` (labels do projeto), conforme o plano original.
- **Barra de localizar e substituir** sobre o editor (abre pela engrenagem
  ou `Ctrl+F`): campo de busca, contador `n/total`, anterior/próximo,
  campo de substituição, **Substituir**, **Tudo** e ✕. Suporte a regex
  conforme o plano original.
- **Barra de status** no rodapé do painel do editor: linhas, palavras,
  caracteres, posição do cursor (`Ln X, Col Y`) e estado de salvamento
  (**Salvo** / **Salvando...** / **Erro ao salvar**), à direita.

## 7. Preview: folha A4, seletor de motor, Compilar e log

- **Cabeçalho do painel de preview**, à esquerda: **seletor de motor só
  com símbolos, sem texto e sem rótulo "Folha A4"** (esse rótulo foi
  removido a pedido do Gabriel):
  - **Raio** = motor **Instantâneo** (offline).
  - **Documento** = motor **PDF Real** (bridge local).
  - Nome de cada motor só no `title`/`aria-label` ("Instantâneo",
    "PDF Real"), ativo em índigo sólido, `aria-pressed` sincronizado.
- À direita do cabeçalho: **indicador de status da bridge** (pontinho +
  texto, ex.: "Offline · sem bridge" / "Bridge conectada"), atualizado
  pelo `GET /health` da bridge (seção 9), sem travar a interface quando
  ela não responde.
- **Motor Instantâneo (padrão)**: folha **A4 serifada** sobre fundo escuro
  (Paper View), renderizada ao vivo enquanto digita (debounce ~250 ms):
  título/autor/data do `\maketitle`, resumo, seções numeradas, equações,
  teoremas/provas, tabela, figura com legenda, citações resolvidas pelo
  `.bib`, referências cruzadas clicáveis, notas de rodapé. É uma
  **aproximação estrutural** (parser LaTeX → HTML + KaTeX + DOMPurify,
  seção 9): não é a compilação de verdade e não tem a mesma qualidade
  gráfica do PDF final — isso é esperado e já foi combinado com o
  Gabriel. Comando/pacote desconhecido degrada com elegância (bloco
  discreto ou texto preservado), nunca quebra o preview.
- **Motor PDF Real**: mostra o PDF compilado pela bridge via
  `vendor/pdfjs` dentro do próprio painel (zoom, paginação, ajuste à
  largura, baixar `.pdf`), com SyncTeX bidirecional quando disponível.
  **Sem bridge conectada**, o painel mostra um aviso claro — "PDF real
  indisponível — bridge não conectada", explicando como subir a bridge —
  com ações **Usar preview instantâneo** e **Ver log de compilação**. Nada
  de tela quebrada ou erro de console: degrada bem, inclusive no GitHub
  Pages, onde bridge local não existe.
- **Botão Compilar** na barra principal (destaque índigo, com o atalho
  `Ctrl+↵` visível no botão; `Ctrl/Cmd+Enter` no editor faz o mesmo):
  - No motor Instantâneo: re-renderiza a folha na hora e gera os
    diagnósticos estruturais do projeto.
  - No motor PDF Real: envia o projeto à bridge (`POST /compile`) e
    exibe o PDF retornado.
- **Gaveta de log de compilação** inferior, recolhível: cabeçalho "Log de
  compilação" com resumo (nº de erros/avisos/ok) e ✕; corpo com linhas do
  log e **diagnósticos clicáveis** (severidade, arquivo:linha, mensagem)
  que posicionam o cursor exatamente no arquivo e na linha do problema,
  abrindo a aba se necessário. Vale para os dois motores (diagnósticos do
  parser/KaTeX no Instantâneo; `.log` do TeX no PDF Real).
- **Sync** ligado: rolagem sincronizada editor ↔ folha por âncoras de
  bloco no Instantâneo e via SyncTeX no PDF Real.
- Divisor editor/preview **redimensionável** (arrastar; duplo clique
  50/50), proporção persistida.

## 8. Barra de inserção, exportação e projetos

- **Barra de inserção LaTeX** (oculta por padrão, ligada na engrenagem —
  seções 1 e 2): linha de botões que inserem código no cursor, envolvendo
  a seleção quando houver: **§ Seção**, **§. Subseção**, **B** negrito,
  *I* itálico, **x²** matemática inline, **∑ Equação**, **Figura**,
  **Tabela**, **• Lista**, **1. Lista**, **`\cite`**, **`\ref`**,
  **Teorema**, **Prova** (com separadores visuais entre grupos e
  `title` explicando cada inserção). Conforme o plano original, entram
  ainda gerador rápido de tabela, matriz e **paleta de símbolos
  matemáticos** (gregas, operadores, conjuntos, lógica, setas) — na
  mesma barra ou em popover dela, sem mudar a cara aprovada.
- **Exportar** (menu na barra principal), nesta ordem:
  - **Arquivo ativo** `.tex`;
  - **Projeto completo** `.zip` (todos os arquivos, com os caminhos);
  - **Folha standalone** `.html` (preview instantâneo com estilos e
    KaTeX aplicados);
  - **Copiar código** `.tex` (área de transferência);
  - separador;
  - **PDF** (destaque índigo): no Instantâneo, impressão da folha via
    `@media print` (só a folha, A4, margens); no PDF Real, download do
    PDF compilado.
  - Backup `.json` do projeto (exportar/importar) conforme o plano
    original, no mesmo menu ou no gerenciador.
- **Importar**: `.tex`, `.bib`, `.sty`, `.cls` e imagens (`.png`, `.jpg`,
  `.jpeg`, `.svg`, `.webp`) pelo gerenciador (seção 4) ou arrastando para
  a janela; imagens entram no projeto e o `\includegraphics` as resolve
  no preview (DataURL/Blob no IndexedDB).
- **Projetos**: criar novo (com os templates do plano original: artigo
  padrão, SBC/IEEE, relatório/trabalho, lista de exercícios/notas,
  apresentação `beamer`), renomear (campo do nome, seção 5), duplicar,
  fixar, excluir, importar/exportar backup. O projeto de exemplo do
  protótipo (`Artigo_SBC_2026` com `main.tex`, `capitulos/`,
  `referencias.bib`, `figuras/`) serve de referência visual; o conteúdo
  inicial real vem dos templates.
- **Integração com o PaperDash** (plano original): botão "Importar do
  Artigo" para copiar equações do Cofre Técnico / definições do Glossário
  do artigo aberto para o editor, quando houver artigo carregado. O
  módulo funciona **sem nenhum artigo PDF carregado**, como `pdf`,
  `board`, `kanban`, `cpp`, `markdown` e `spice`.

## 9. Arquitetura e dados (conforme o plano original)

Base: `Planos/Plano_Latex_studio.md`. Em resumo, sem reabrir decisões:

- **Módulo lazy** `js/latex-studio.js`, auto-contido, expondo
  `window.LatexStudio` com `renderWorkspace()` (padrão
  `window.MarkdownStudio` / `window.CppStudio`), organizado internamente
  em: StorageManager, LatexParser & KaTeXRenderer, LatexEditor,
  BridgeClient & PdfPreview, Templates & SymbolPalette.
- **Dois motores de preview**:
  1. **Instantâneo 100% offline**: parser estrutural LaTeX → HTML +
     `vendor/katex` (macros de `\newcommand`/`\renewcommand` na opção
     `macros`, cache por hash, debounce ~250 ms) + sanitização obrigatória
     com `vendor/dompurify` antes de inserir HTML no DOM. Subconjunto
     suportado: o listado no plano original (preâmbulo/metadados,
     estrutura numerada, formatação, ambientes acadêmicos, listas,
     `tabular`/`table`, `figure`/`\includegraphics`, `\footnote`,
     `verbatim`/`lstlisting`, `\label`/`\ref`/`\eqref`/`\cite` com
     `.bib`, matemática `$...$`, `$$...$$`, `\(...\)`, `\[...\]` e
     ambientes `equation`/`align`/`gather`/`cases`/`pmatrix` etc.).
     **Pacote LaTeX arbitrário não roda neste motor** — degrada com aviso
     discreto sugerindo o PDF Real.
  2. **PDF Real opcional**: bridge Python local `server/latex_bridge.py`
     em `127.0.0.1:8766` (convenção de `server/cpp_bridge.py`, FastAPI +
     Uvicorn, CORS para origem local/GitHub Pages/Live Preview), com
     `GET /health` (ferramentas e versões), `POST /compile` (arquivos,
     `entrypoint`, `engine`, `bibTool`, `synctex`; diretório temporário
     isolado, `-interaction=nonstopmode -halt-on-error -synctex=1`,
     **sem `-shell-escape`**, timeout ~30 s, passagens
     latex → bibtex/biber → latex × 2 ou `latexmk`; retorna
     `{ ok, pdfBase64, compileMs, engineUsed, diagnostics, rawLog }`) e
     `POST /synctex` (forward/backward). Neste motor vale **qualquer
     pacote instalado no TeX do usuário** (IEEE, ABNT, TikZ, `beamer`…),
     inclusive `.sty`/`.cls` dentro do próprio projeto. PDF exibido com
     `vendor/pdfjs`. Motor TeX em WASM (SwiftLaTeX/BusyTeX) é evolução
     futura, fora desta rodada.
- **Dados**: objetos `LatexProject` (`id`, `name`, `entrypoint`,
  `activeFileId`, `enginePreference`, `createdAt`, `updatedAt`,
  `isPinned`, `files[]` com `id`, `path`, `kind`
  `tex|bib|cls|sty|image`, `content` texto UTF-8 ou DataURL, `updatedAt`),
  exatamente como no plano original.
- **Persistência**: IndexedDB dedicado **`PaperDashLatexDB` v1**, stores
  `projects` (`keyPath: "id"`) e `snapshots` (`keyPath: "id"`); imagens em
  DataURL/Blob fora do limite do `localStorage`. Preferências de UI em
  `localStorage` na chave **`paperdash_latex_prefs_v1`**
  (`activeProjectId`, `viewMode`, `splitRatio`, `paperLightMode`,
  `bridgeUrl: "http://127.0.0.1:8766"`, `fontSize`, `wordWrap`, e os
  demais interruptores da seção 1).
- **Autosave** com debounce de **400 ms** e indicador na barra de status.
- **Segurança**: DOMPurify em todo HTML gerado; bridge só em `127.0.0.1`,
  sem `-shell-escape`, timeout rigoroso, caminhos validados contra path
  traversal; aviso/compressão para imagens muito grandes.


## 10. Mapa de arquivos — exatamente onde criar e onde modificar

Nada de "integrar ao app" genérico: abaixo está cada arquivo, um a um.
Caminhos relativos à raiz do repositório. Nomes de funções/trechos foram
verificados no código atual; onde o plano original usa um nome que não
existe mais, o nome real está indicado.

### 10.1 Arquivos NOVOS a criar

1. **`js/latex-studio.js`** — o módulo inteiro (o arquivo principal desta
   implementação):
   - IIFE no padrão de `js/markdown-studio.js`, expondo
     `window.LatexStudio` com `renderWorkspace()` (e o estado em
     `LatexStudio.state`, como `MarkdownStudio.state`).
   - Dentro dele: StorageManager (IndexedDB `PaperDashLatexDB` v1 +
     prefs `paperdash_latex_prefs_v1`), LatexParser & KaTeXRenderer
     (parser estrutural + `vendor/katex` + `vendor/dompurify`),
     LatexEditor (abas, destaque `.tex`/`.bib`, gutter, localizar,
     autocomplete, atalhos), gerenciador de arquivos flutuante (seção 4),
     sumário com selos (seção 3), engrenagem e menus (seções 1 e 8),
     abinhas semicirculares (seção 5), Paper View A4, BridgeClient &
     PdfPreview (`vendor/pdfjs` via lazy load), gaveta de log e
     diagnósticos, Templates & SymbolPalette, import/export
     (`.tex`, `.zip`, `.html`, `.json`, PDF).
   - IDs/classes novos com prefixo `latex-studio-` (ex.:
     `#latex-studio-config-btn`, `.latex-studio-paper`), adaptando os do
     protótipo (`.view-dock`/`.seg`, `.config-menu`/`.switch`,
     `.files-win`/`.ex-*`, `.toc-badge`, `.motor-seg`, `.log-drawer`,
     `.sheet`). Não reutilizar IDs `md-studio-*` nem `spice-*`.
2. **`server/latex_bridge.py`** — bridge do motor PDF Real (seção 9),
   seguindo a convenção de `server/cpp_bridge.py` (FastAPI + Uvicorn,
   CORS, detecção de ferramentas), escutando em `127.0.0.1:8766`, com
   `GET /health`, `POST /compile` e `POST /synctex`. Novo; não alterar
   `server/cpp_bridge.py` nem `server/spice_bridge.py` para isso.
3. **`server/start_latex_bridge.sh`** — script de início no Linux/macOS,
   espelhando `server/start_cpp_bridge.sh` (detecção de `python3`,
   avisos de ferramentas ausentes — aqui `pdflatex`/`xelatex`/`lualatex`/
   `latexmk`/`bibtex`/`biber`/`tectonic` — e `exec` do
   `latex_bridge.py`, porta configurável por variável de ambiente no
   padrão `CPP_BRIDGE_PORT`, ex.: `LATEX_BRIDGE_PORT`, padrão `8766`).
4. **`server/start_latex_bridge.bat`** — equivalente Windows, espelhando
   `server/start_cpp_bridge.bat`.
5. **Testes novos em `tests/`** (hoje só existe `tests/spice/`): criar
   `tests/latex/` com testes do parser estrutural (seções/numeração,
   `\input` de capítulos, `\cite`/`\ref` resolvidos, diagnósticos) e da
   geração do `.zip` do projeto, no mesmo estilo dos testes existentes.
   Se o padrão atual de testes não comportar isso sem infraestrutura
   nova, registrar a pendência em vez de inventar um framework.

Nenhum outro arquivo novo é necessário: sem nova página HTML, sem novo
vendor, sem novo ícone em `icons/` (o ícone do módulo é SVG inline em
`MODULES`, como os demais).

### 10.2 Arquivos EXISTENTES a modificar, um a um

1. **`js/app.js`** — registro e integração do módulo no shell, em cinco
   pontos exatos:
   - **`MODULES`** (array no topo do arquivo): adicionar a entrada
     `latex` logo **após `markdown`** e antes de `spice`, com
     `id: "latex"`, `label: "LaTeX"`, `short: "TeX"` e `icon` SVG inline
     no mesmo estilo "3D" dos vizinhos (o plano original traz uma
     sugestão de ícone; manter o padrão visual de `cpp`/`markdown`/
     `spice`). É isso que faz o item aparecer na sidebar desktop
     (`#desktop-nav`), na navegação mobile (`#mobile-nav`, incluindo a
     folha "Mais" de `renderMobileMoreSheet()`) e nas telas de
     reordenar/ocultar abas (`getOrderedModules()`, `isNavTabHidden()`),
     sem tocar nessas funções.
   - **`renderNavigation()`**: incluir `m.id === "latex"` nas duas
     condições de módulo habilitado sem artigo — a do desktop
     (`const enabled = hasPaper || m.id === "pdf" || ...`) e a do mobile
     (`const isEnabled = (m) => hasPaper || m.id === "__more" || ...`) —
     junto de `pdf`, `board`, `kanban`, `cpp`, `markdown` e `spice`.
   - **Nova função `loadLatexStudioModule()`**, ao lado de
     `loadMarkdownStudioModule()` (e seguindo exatamente o padrão dela e
     de `loadCppStudioModule()`): se `window.LatexStudio` já existe,
     resolve na hora; senão, cache de Promise em
     `APP._latexStudioLoadPromise`, injeção dinâmica de
     `<script src="./js/latex-studio.js">`, `onload` conferindo
     `window.LatexStudio`, `onerror` limpando o cache e rejeitando.
   - **`renderActiveModule()`**: adicionar o bloco
     `if (APP.activeTab === "latex")` espelhando o bloco `markdown`:
     `syncPdfLayout();`, se `window.LatexStudio` existe chama
     `window.LatexStudio.renderWorkspace()`; senão mostra o spinner
     "Carregando LaTeX Studio...", chama `loadLatexStudioModule()` e, ao
     resolver (conferindo `APP.activeTab === "latex"`), renderiza; em
     erro, mostra a mensagem de falha citando `js/latex-studio.js`.
     Colocar o bloco junto dos blocos `cpp`/`markdown`/`spice`, antes do
     `if (!APP.currentPaper)` do estado vazio.
   - **`syncPdfLayout()`** (a função real de layout; o plano original a
     chama de `syncWorkspaceLayout()`, que não existe): adicionar
     `const isLatexTab = APP.activeTab === "latex";`, alternar
     `document.body.classList.toggle("latex-studio-lock", isLatexTab);`
     ao lado dos toggles `board-fullscreen-lock` / `md-studio-lock` /
     `spice-studio-lock`, e tratar `isLatexTab` no ramo final de
     `main.className` com o mesmo padding compacto de tela cheia do
     Markdown (`"flex-1 p-2 sm:p-3 pb-20 md:pb-1.5 min-w-0 min-h-0 flex
     flex-col"`), para o editor ocupar a altura toda com rolagem própria.
   - **Não** é preciso mexer em `switchTab()` (ela já é genérica por
     `tabId`), nem em `getOrderedModules()` / `isNavTabHidden()` (leem de
     `MODULES`).
2. **`styles.css`** — estilos novos, todos escopados com prefixo
   `.latex-studio-*`, sem alterar regras existentes:
   - Trava de viewport `body.latex-studio-lock` espelhando
     `body.md-studio-lock` (e o ajuste de `#app-body-shell` /
     `#main-content`), para rolagem independente entre editor e preview.
   - Barra do módulo, engrenagem e menu de configurações com
     interruptores, abinhas semicirculares (`.view-dock`/`.seg` do
     protótipo adaptados), abas de arquivos, editor monoespaçado com
     gutter e overlay de destaque alinhado por pixel, barra de inserção,
     barra de localizar, barra de status.
   - Gerenciador de arquivos flutuante no padrão de `.spice-float-win`
     (janela fixa, arrastável, redimensionável, temas claro/escuro via
     `html.dark`), grade, breadcrumbs, menu de contexto.
   - Sumário com selos de nível (`.toc-badge` e níveis 1–4 do protótipo).
   - Paper View: folha A4 serifada (`.latex-studio-paper`), variante
     folha clara (`.latex-studio-paper--light`) para o tema escuro,
     tabelas, caixas de teorema/prova, notas de rodapé, seletor de motor
     só com símbolos, indicador de bridge, aviso de bridge não conectada,
     gaveta de log e diagnósticos.
   - Responsividade mobile (painéis alternáveis Arquivos/Editor/Preview
     em telas `< 768px`, nome do projeto descendo na barra, janela de
     arquivos quase em tela cheia) e `@media print` imprimindo só a
     folha A4 (exportação PDF do motor Instantâneo).
3. **`sw.js`** — PWA/offline, em dois pontos:
   - Adicionar `"./js/latex-studio.js"` ao array `PRECACHE_ASSETS`
     (junto de `"./js/markdown-studio.js"`).
   - Incrementar `CACHE_NAME` (hoje `"paperdash-pwa-v92"` → próxima
     versão, ex.: `"paperdash-pwa-v93"`), para o cache antigo não servir
     o shell sem o módulo novo. Não mexer no cache separado do ngspice
     WASM (`SPICE_WASM_CACHE`).
4. **`index.html`** — **nenhuma mudança necessária** no desenho atual:
   KaTeX (`vendor/katex/katex.min.css` + `katex.min.js`) e DOMPurify
   (`vendor/dompurify/purify.min.js`) já são carregados no `<head>`, o
   PDF.js já entra sob demanda por `loadScriptOnce()` em
   `loadPdfViewerModule()` (reaproveitar esse caminho no PdfPreview, sem
   adicionar `<script>` novo), e o módulo novo entra por injeção dinâmica
   em `loadLatexStudioModule()`, não por tag fixa. Se a implementação
   optar por carregar algo novo no `<head>`, justificar — o padrão do
   projeto é lazy.
   - Opcional, só se forem atualizar a versão exibida: o selo
     `#app-version-badge` na sidebar (hoje "versão: 1.6.3", já defasado
     em relação ao código) — decisão do Gabriel, não requisito deste
     plano.
5. **`server/requirements.txt`** — conferir se já cobre o que
   `server/latex_bridge.py` usa (FastAPI, Uvicorn, Pydantic, como
   `server/cpp_bridge.py`); só adicionar o que faltar de fato.
6. **`Planos/Plano_Latex_studio.md`** — não reescrever; se algo da
   arquitetura mudar durante a implementação, registrar a divergência
   nele ou neste plano, para os dois não se contradizerem.

### 10.3 Arquivos que NÃO devem ser modificados nesta rodada

- `js/markdown-studio.js`, `js/cpp-studio.js`, `js/spice-studio.js` e
  `js/spice/*` — são referência de padrão, não alvo de mudança. (As
  mudanças de interface do Markdown Studio têm plano próprio.)
- `vendor/*` — KaTeX, DOMPurify, PDF.js, Tailwind e fontes já estão
  empacotados; nada de baixar biblioteca nova nem usar CDN.
- `manifest.webmanifest` e `icons/*` — o módulo novo não muda nome, ícone
  nem instalação do PWA.
- `server/cpp_bridge.py` e `server/spice_bridge.py` — a bridge LaTeX é
  arquivo próprio (item 2 da seção 10.1).

### 10.4 Ordem sugerida de implementação

1. Shell: `MODULES` + `renderNavigation()` + `loadLatexStudioModule()` +
   `renderActiveModule()` + `syncPdfLayout()` em `js/app.js`, com um
   `js/latex-studio.js` mínimo (placeholder funcional) e o
   `body.latex-studio-lock` em `styles.css`.
2. Interface aprovada completa em `js/latex-studio.js` + `styles.css`
   (seções 1–8), ainda com dados de exemplo em memória.
3. Motor Instantâneo: parser estrutural + KaTeX + DOMPurify + Paper View
   + diagnósticos.
4. Dados reais: IndexedDB `PaperDashLatexDB`, prefs, autosave, projetos
   multi-arquivo, import/export, templates.
5. Produtividade: autocomplete (`\`, `\cite`, `\ref`), paleta de
   símbolos, sync de rolagem, importar do artigo.
6. Motor PDF Real: `server/latex_bridge.py` + scripts de início +
   PdfPreview com `vendor/pdfjs` + SyncTeX + status da bridge.
7. Fechamento: `sw.js` (precache + `CACHE_NAME`), testes em
   `tests/latex/`, temas claro/escuro, mobile/tablet, checklist da
   seção 11.

---

## 11. Checklist de conferência

- [ ] Item **LaTeX** na sidebar e na navegação mobile (incl. folha
      "Mais"), funcionando **sem artigo PDF aberto**, reordenável/ocultável
      como os outros módulos; `js/latex-studio.js` só carrega no primeiro
      acesso (lazy), com spinner e mensagem de erro no padrão dos outros
      studios.
- [ ] Engrenagem (só símbolo) ao lado do Exportar; menu com interruptores
      Barra de inserção/Quebra/Sync/Folha clara e item Localizar e
      substituir; interruptores não fecham o menu.
- [ ] Ao abrir: barra de inserção oculta, quebra ligada, Sync e folha
      clara ligados, modo Dividido, motor Instantâneo — sem piscar.
- [ ] Arquivos e Sumário só com símbolo, com tooltip; sumário com selos
      de nível numerados (1, 2.1…), peso visual decrescente, arquivo de
      origem nos capítulos incluídos e clique saltando para a linha.
- [ ] Nome do projeto no centro com selo apenas `.tex` (sem estrela);
      Editor/Dividido/Preview como ícones em abinhas semicirculares meio
      escondidas sob o nome, sem vazar por cima dele, revelando uma por
      vez no hover/toque/foco, flutuando sobre o editor sem ocupar espaço
      vertical.
- [ ] Botão Arquivos abre janela flutuante estilo explorador
      (breadcrumbs, grade com selos TeX/BIB, estrela no arquivo
      principal, subpastas, duplo clique, renomear inline, menu de
      contexto com "Definir como principal", arrastar e soltar,
      F2/Delete/Enter/Backspace, contagem no rodapé).
- [ ] Abas de arquivos abertos (estrela no principal, fechar/focar);
      editor com destaque LaTeX e `.bib`, numeração de linhas, marcadores
      de diagnóstico, fechamento automático, atalhos
      (Ctrl+B/I/M/Enter/S/F), autocomplete de comandos/`\cite`/`\ref`;
      barra de localizar/substituir; barra de status com linhas/
      palavras/caracteres, `Ln, Col` e estado de salvamento.
- [ ] Preview instantâneo em folha A4 serifada ao vivo (título/autor/
      data, resumo, seções numeradas, equações KaTeX, teorema/prova,
      tabela, figura com legenda, `\cite` resolvido pelo `.bib`,
      `\ref`/`\eqref` clicáveis, notas de rodapé), 100% offline,
      sanitizado com DOMPurify, degradando com elegância em comando/
      pacote desconhecido.
- [ ] Seletor de motor **só com símbolos** (raio = Instantâneo,
      documento = PDF Real), sem texto e **sem rótulo "Folha A4"**;
      indicador de status da bridge; sem bridge, aviso "PDF real
      indisponível — bridge não conectada" com ações de voltar ao
      instantâneo e ver o log, sem erro de console (inclusive no GitHub
      Pages).
- [ ] Botão Compilar (e `Ctrl+Enter`) nos dois motores; gaveta de log
      com resumo e diagnósticos clicáveis que posicionam o cursor no
      arquivo/linha exatos.
- [ ] Barra de inserção com os botões da seção 8 inserindo no cursor/
      seleção; paleta de símbolos e gerador de tabela sem mudar a cara
      aprovada.
- [ ] Exportar `.tex`, `.zip` do projeto (caminhos preservados), `.html`
      standalone, copiar código e PDF (impressão da folha no Instantâneo;
      download do compilado no PDF Real); importar `.tex`/`.bib`/`.sty`/
      `.cls`/imagens; backup `.json`.
- [ ] Projeto multi-arquivo persiste no IndexedDB `PaperDashLatexDB`
      (recarregar a página mantém tudo, inclusive imagens); prefs em
      `paperdash_latex_prefs_v1`; autosave com debounce de 400 ms.
- [ ] Bridge local (`server/latex_bridge.py` em `127.0.0.1:8766`, scripts
      `.sh`/`.bat`): `/health`, `/compile` sem `-shell-escape` com timeout
      e caminhos validados, `/synctex`; PDF via `vendor/pdfjs` com zoom/
      paginação/download e SyncTeX bidirecional quando disponível.
- [ ] Arquivos criados/modificados exatamente os da seção 10 (nada fora
      do mapa sem justificar); `sw.js` com `./js/latex-studio.js` no
      precache e `CACHE_NAME` incrementado; modo offline do PWA abre o
      LaTeX Studio e renderiza KaTeX.
- [ ] Temas claro e escuro OK (incl. folha clara ligada/desligada);
      layout utilizável no tablet/celular; nenhum outro módulo quebrou
      (Markdown, C/C++, SPICE, PDF, Lousa).

## 12. Fora do escopo (não mexer agora)

Decisões já tomadas com o Gabriel e evoluções futuras — **não** fazem
parte desta implementação:

- **Visualizador de PNG em aba** (clicar numa imagem do gerenciador e
  abri-la numa aba, estilo VS Code): Gabriel disse "não preciso adicionar
  agora". Imagens entram no projeto e aparecem no preview via
  `\includegraphics`; abrir a imagem sozinha fica para depois.
- **Qualidade gráfica do preview instantâneo**: ele é uma aproximação
  estrutural para escrever vendo a estrutura; a fidelidade final
  (tipografia, pacotes, classes IEEE/ABNT/SBC, TikZ, `beamer`) é só do
  **PDF Real** compilado. Não tentar igualar os dois motores.
- **Pacotes LaTeX arbitrários no motor instantâneo**: só o subconjunto
  estrutural do plano original; o resto degrada com aviso e funciona no
  PDF Real.
- **Motor TeX em WebAssembly** (SwiftLaTeX/BusyTeX) para PDF real sem
  bridge: evolução posterior, por tamanho de pacotes/fontes e impacto no
  cache offline.
- **Colaboração em tempo real** (edição simultânea estilo Overleaf),
  comentários na margem e histórico de versões além dos snapshots locais
  já previstos no plano original.
- Mudanças nos outros módulos (Markdown, C/C++, SPICE etc.) e no shell
  além dos cinco pontos de `js/app.js` listados na seção 10.2.

---

## 13. Apêndice — código completo do protótipo aprovado

> **Para a IA que vai implementar:** abaixo está o **código HTML/CSS/JS
> completo do protótipo** que o Gabriel testou e aprovou, já com os
> ajustes finais aplicados (sem o rótulo "Folha A4", seletor de motor só
> com símbolos raio/documento, selo apenas `.tex` ao lado do nome do
> projeto). Use-o como referência visual e de comportamento: copie os
> trechos relevantes (CSS das abinhas semicirculares
> `.view-dock`/`.seg`, menu de configurações `.config-menu`/`.switch`,
> janela de arquivos `.files-win`/`.ex-*`, selos do sumário
> `.toc-badge`, seletor de motor `.motor-seg`, folha `.sheet`, gaveta de
> log `.log-drawer`, ícones SVG e a lógica JS correspondente) e
> **adapte** ids/classes ao padrão do código original (prefixo
> `latex-studio-`, Tailwind + `styles.css`, estado em
> `LatexStudio.state`, KaTeX/DOMPurify/PDF.js reais de `vendor/`). **Não**
> cole este arquivo inteiro no projeto nem o transforme no
> `js/latex-studio.js`: o protótipo é uma página isolada, sem IndexedDB,
> sem bridge, com matemática/figura aproximadas e projeto de exemplo —
> ele serve para mostrar exatamente como a interface deve ficar e se
> comportar. A arquitetura e os dados reais são os das seções 9 e 10.

````html
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta name="color-scheme" content="dark" />
<link rel="icon" href="data:," />
<title>LaTeX Studio — Protótipo</title>
<!--
  ============================================================================
  LATEX STUDIO — PROTÓTIPO (PaperDash)
  ============================================================================
  A "cara" do futuro módulo LaTeX Studio do PaperDash, a partir do plano em
  Planos/Plano_Latex_studio.md, herdando a linguagem visual aprovada no
  protótipo do Markdown Studio (tema escuro slate/índigo, botões só de
  símbolo, abinhas semicirculares de visualização, engrenagem de
  configurações, gerenciador de arquivos flutuante estilo SPICE).

  Este arquivo é o ESQUELETO BASE: as próximas ideias serão adicionadas aqui,
  de forma incremental, editando por cima desta estrutura — sem refazer do
  zero (mesmo fluxo do protótipo do Markdown).

  Organização do código:
    1. CSS ............ tema, layout, editor, folha A4, log, janela de arquivos
    2. HTML ........... barra lateral, barras do módulo, editor e preview
    3. JS — Estado .... projeto multi-arquivo (.tex/.bib/figuras) e preferências
    4. JS — Parser .... LaTeX estrutural -> HTML da folha A4 (motor instantâneo)
    5. JS — Editor .... destaque de sintaxe, abas, estatísticas, atalhos
    6. JS — Ações ..... inserção, menus, exportação, modos, compilação/log
    7. JS — Arquivos .. janela flutuante estilo gerenciador (como no SPICE)
  ============================================================================
-->
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
<style>
  /* ============================ 1. CSS — TEMA ============================ */
  :root{
    color-scheme: dark;
    --bg:#0b1220;            /* slate profundo */
    --panel:#131e33;         /* painéis e barras */
    --panel-soft:#0f172a;    /* slate-900: campos, gutter, cabeçalhos */
    --border:#26354d;
    --border-soft:#1c2942;
    --text:#f1f5f9;          /* slate-100 */
    --text-2:#cbd5e1;        /* slate-300 */
    --text-3:#94a3b8;        /* slate-400 */
    --text-4:#64748b;        /* slate-500 */
    --brand:#6366f1;         /* indigo-500 */
    --brand-hover:#4f46e5;   /* indigo-600 */
    --brand-soft:#20224a;    /* índigo translúcido sobre o painel */
    --brand-border:#4338ca;  /* indigo-700 */
    --brand-text:#a5b4fc;    /* indigo-300 */
    --ok:#34d399;            /* emerald-400 */
    --warn:#fbbf24;          /* amber-400 */
    --erro:#f87171;          /* red-400 */
    --code-bg:#0a0f1c;
    --shadow:0 1px 2px rgba(0,0,0,.35);
    --shadow-lg:0 12px 32px rgba(0,0,0,.55);
    /* Destaque de sintaxe do editor LaTeX */
    --syn-cmd:#818cf8;       /* comandos \section, \frac... */
    --syn-env:#fbbf24;       /* ambientes \begin{...} / \end{...} */
    --syn-math:#c084fc;      /* matemática $...$ */
    --syn-comment:#64748b;   /* comentários % */
    --syn-arg:#7dd3fc;       /* argumentos [opcionais], chaves de \cite/\ref */
    --syn-num:#f472b6;       /* números */
  }
  *{box-sizing:border-box}
  html,body{height:100%}
  body{
    margin:0; background:var(--bg); color:var(--text);
    font-family:"Inter",system-ui,-apple-system,"Segoe UI",sans-serif;
    font-size:14px; -webkit-font-smoothing:antialiased;
    padding-bottom:max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px));
  }
  button{font:inherit; cursor:pointer; background:none; border:none; color:inherit; min-height:2rem}
  input{font:inherit}
  ::selection{background:rgba(99,102,241,.28)}

  /* ========================== 1. CSS — LAYOUT ========================== */
  .app{display:flex; height:100dvh; overflow:hidden}

  /* Barra lateral estreita, só ícones (menus colapsados do PaperDash) */
  .sidebar{
    width:60px; flex-shrink:0; display:flex; flex-direction:column; align-items:center;
    gap:6px; padding:14px 8px; border-right:1px solid var(--border);
    background:color-mix(in srgb, var(--panel) 55%, transparent);
    overflow-y:auto; scrollbar-width:none;
  }
  .sidebar::-webkit-scrollbar{display:none}
  .side-btn{
    width:42px; height:42px; flex-shrink:0; border-radius:13px; display:flex; align-items:center; justify-content:center;
    color:var(--text-3); transition:background .15s,color .15s; position:relative;
  }
  .side-btn svg{width:20px;height:20px}
  .side-btn:hover{background:var(--panel-soft); color:var(--text)}
  .side-btn.active{background:var(--brand); color:#fff; box-shadow:0 4px 14px rgba(79,70,229,.35)}
  .side-spacer{flex:1}
  .side-version{font-family:"JetBrains Mono",monospace; font-size:9px; color:var(--text-4); writing-mode:vertical-rl}

  /* Área principal do módulo */
  .main{flex:1; min-width:0; display:flex; flex-direction:column; gap:10px; padding:16px 20px 14px}
  .toolbar{
    background:var(--panel); border:1px solid var(--border); border-radius:18px;
    box-shadow:var(--shadow); padding:10px 12px; display:flex; flex-direction:column; gap:0;
  }
  .tb-row{display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap}
  .tb-row + .tb-row{margin-top:8px; padding-top:8px; border-top:1px solid var(--border-soft)}
  .tb-group{display:flex; align-items:center; gap:6px; flex-wrap:wrap}
  .tb-group.grow{flex:1}
  .tb-group.end{justify-content:flex-end}

  .btn{
    display:inline-flex; align-items:center; gap:6px; padding:6px 11px; border-radius:11px;
    font-size:12px; font-weight:500; color:var(--text-2);
    background:var(--panel-soft); border:1px solid var(--border); transition:background .15s,color .15s,border-color .15s;
  }
  .btn:hover{background:var(--border-soft); color:var(--text)}
  .btn svg{width:14px;height:14px}
  .btn.on{background:var(--brand-soft); border-color:var(--brand-border); color:var(--brand-text); font-weight:600}
  .btn.primary{background:var(--brand); border-color:var(--brand); color:#fff; font-weight:600; padding:6px 14px}
  .btn.primary:hover{background:var(--brand-hover)}
  .btn.primary:disabled{opacity:.55; cursor:default}
  .btn .kbd{font-family:"JetBrains Mono",monospace; font-size:10px; opacity:.75}

  .title-zone{position:relative; display:flex; justify-content:center; min-width:0}
  .title-wrap{position:relative; z-index:2; display:flex; align-items:center; justify-content:center; gap:6px; min-width:0}
  /* Fundo opaco atrás do campo: esconde a parte das abinhas que fica
     atrás dele (o dock não recorta mais os botões) */
  .title-wrap::before{content:""; position:absolute; inset:-10px -14px 0; z-index:-1;
    background:var(--panel); border-radius:12px 12px 0 0}
  .title-input{
    width:210px; max-width:44vw; text-align:center; padding:6px 10px; border-radius:11px;
    font-size:12px; font-weight:600; color:var(--text);
    background:var(--panel-soft); border:1px solid var(--border); outline:none;
  }
  .title-input:focus{border-color:var(--brand)}
  .ext-badge{
    padding:5px 8px; border-radius:8px; font-family:"JetBrains Mono",monospace; font-size:11px; font-weight:600;
    background:var(--border-soft); border:1px solid var(--border); color:var(--text-3); user-select:none; white-space:nowrap;
  }

  /* Alternância Editor / Dividido / Preview — só ícones, em abinhas
     semicirculares meio escondidas sob o nome do projeto (herdado do
     Markdown Studio): encolhido, só a pontinha curva aparece abaixo do
     campo; o hover/toque individual revela uma aba por vez, flutuando
     sobre o editor, sem ocupar espaço vertical. */
  .view-dock{
    /* O dock começa --seg-hide acima da base do campo, atrás dele
       (z-index menor que o do .title-wrap), em vez de recortar os
       botões com overflow:hidden: visual idêntico, sem corte */
    position:absolute; top:calc(100% - var(--seg-hide)); left:calc(50% - 22px);
    transform:translateX(-50%); z-index:1;
    height:calc(52px + var(--seg-reveal)); padding:0 24px; pointer-events:none;
    display:flex; flex-direction:column; align-items:center;
    -webkit-tap-highlight-color:transparent;
    --seg-hide:33px;   /* quanto a aba sobe para trás do campo */
    --seg-reveal:29px; /* quanto ela desce no hover (restam 4px atrás) */
  }
  .seg{
    display:inline-flex; gap:6px; flex-shrink:0; pointer-events:none;
  }
  .seg button{
    position:relative; width:52px; height:44px; min-height:44px;
    padding:4px 0 0;
    border-radius:5px 5px 26px 26px;
    display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-3); background:var(--panel-soft); border:1px solid var(--border);
    opacity:.88; cursor:pointer; pointer-events:auto;
    transition:transform .22s ease,opacity .22s ease,background .15s,color .15s,
               border-color .22s ease,box-shadow .22s ease;
  }
  .seg button::after{content:""; position:absolute; left:0; right:0; top:-4px; height:0}
  .seg button:hover::after,
  .seg button:focus-visible::after,
  .seg button.revealed::after{height:4px}
  .seg button.closed:hover::after,
  .seg button.closed:focus-visible::after{height:0}
  .seg button svg{width:28px; height:20px; display:block; opacity:0; transition:opacity .18s ease}
  .seg button:hover svg,
  .seg button:focus-visible svg,
  .seg button.revealed svg{opacity:1}
  .seg button.closed:hover svg,
  .seg button.closed:focus-visible svg{opacity:0}
  .seg button:hover{background:var(--border-soft); color:var(--text)}
  .seg button:focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  .seg button.active{background:var(--brand); border-color:var(--brand); color:#fff}
  .seg button.active:hover{background:var(--brand-hover); color:#fff}
  .seg button:hover,
  .seg button:focus-visible,
  .seg button.revealed{
    transform:translateY(var(--seg-reveal)); opacity:1; z-index:3;
    border-color:var(--brand-border); box-shadow:var(--shadow-lg);
  }
  .seg button.active:hover,
  .seg button.active:focus-visible,
  .seg button.active.revealed{border-color:var(--brand)}
  .seg button.closed:hover,
  .seg button.closed:focus-visible{
    transform:none; opacity:.88; box-shadow:none; border-color:var(--border);
  }
  .seg button.active.closed:hover,
  .seg button.active.closed:focus-visible{border-color:var(--brand)}
  @media (prefers-reduced-motion:reduce){
    .seg button,.seg button svg{transition:none}
  }

  /* Barra de inserção LaTeX (oculta por padrão; ligada na engrenagem) */
  .format-bar{display:flex; flex-wrap:wrap; align-items:center; gap:4px}
  .format-bar.hidden{display:none}
  .fmt-btn{
    padding:5px 9px; border-radius:9px; font-size:12px; font-weight:500; color:var(--text-2);
    border:1px solid transparent; min-height:30px; transition:background .12s,color .12s;
  }
  .fmt-btn:hover{background:var(--brand-soft); color:var(--brand-text)}
  .fmt-btn .tex{font-family:Georgia,"Times New Roman",serif; font-style:italic}
  .fmt-sep{width:1px; height:18px; background:var(--border); margin:0 3px}

  /* Menus suspensos (Exportar / Configurações) */
  .menu-wrap{position:relative}
  .menu{
    position:absolute; top:calc(100% + 6px); z-index:40; min-width:196px;
    background:var(--panel); border:1px solid var(--border); border-radius:14px;
    box-shadow:var(--shadow-lg); padding:6px; display:none; flex-direction:column; gap:2px;
  }
  .menu.open{display:flex}
  .menu.left{left:0} .menu.right{right:0}
  .menu-item{
    text-align:left; padding:7px 10px; border-radius:9px; font-size:12px; font-weight:500; color:var(--text-2);
    display:flex; align-items:center; justify-content:space-between; gap:10px; min-height:32px;
  }
  .menu-item:hover{background:var(--border-soft); color:var(--text)}
  .menu-item .meta{font-size:10px; color:var(--text-4); font-family:"JetBrains Mono",monospace}
  .menu-sep{height:1px; background:var(--border-soft); margin:4px 2px}

  /* Botões só de ícone: Arquivos (pasta), Sumário (índice) e Configurações (engrenagem) */
  #btn-files,#btn-toc,#btn-config{padding:6px 8px; justify-content:center}
  #btn-files svg,#btn-toc svg,#btn-config svg{width:16px; height:16px}
  .config-menu{min-width:292px; max-width:min(324px,calc(100vw - 84px)); padding:8px}
  .config-head{
    padding:4px 10px 8px; font-size:11px; font-weight:700; text-transform:uppercase;
    letter-spacing:.08em; color:var(--text-3);
  }
  .config-item{
    width:100%; display:flex; align-items:center; gap:12px; text-align:left;
    padding:9px 10px; border-radius:11px; min-height:44px; transition:background .12s;
  }
  .config-item:hover{background:var(--border-soft)}
  .config-item:focus-visible{outline:2px solid var(--brand); outline-offset:1px}
  .config-text{flex:1; min-width:0}
  .config-name{display:block; font-size:12.5px; font-weight:600; color:var(--text)}
  .config-desc{display:block; margin-top:2px; font-size:11px; line-height:1.35; color:var(--text-3)}
  .config-shortcut{
    flex-shrink:0; font-family:"JetBrains Mono",monospace; font-size:10px; color:var(--text-3);
    padding:3px 7px; border-radius:7px; background:var(--panel-soft); border:1px solid var(--border);
  }
  /* Interruptor liga/desliga dos itens do menu */
  .switch{
    position:relative; flex-shrink:0; width:38px; height:22px; border-radius:999px;
    background:var(--border); border:1px solid var(--border); transition:background .15s,border-color .15s;
  }
  .switch::after{
    content:""; position:absolute; top:2px; left:2px; width:16px; height:16px; border-radius:50%;
    background:#fff; box-shadow:0 1px 3px rgba(15,23,42,.28); transition:transform .15s;
  }
  .config-item.on .switch{background:var(--brand); border-color:var(--brand)}
  .config-item.on .switch::after{transform:translateX(16px)}
  @media (prefers-reduced-motion:reduce){
    .switch,.switch::after,.config-item{transition:none}
  }

  /* Corpo: editor + preview (+ sumário) e gaveta de log embaixo */
  .body{flex:1; min-height:0; display:flex; gap:10px}
  .split{flex:1; min-width:0; display:flex; min-height:0}
  .pane{
    flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; overflow:hidden;
    background:var(--panel); border:1px solid var(--border); border-radius:18px; box-shadow:var(--shadow);
  }
  .pane.hidden{display:none}
  .resizer{width:10px; flex-shrink:0; cursor:col-resize; display:flex; align-items:center; justify-content:center}
  .resizer::after{content:""; width:3px; height:44px; border-radius:3px; background:var(--border)}
  .resizer:hover::after{background:var(--brand)}
  .resizer.hidden{display:none}

  /* Abas dos arquivos abertos, sobre o editor */
  .file-tabs{
    display:flex; flex-wrap:wrap; align-items:flex-end; gap:4px; padding:8px 10px 0;
    background:var(--panel-soft); border-bottom:1px solid var(--border); flex-shrink:0;
  }
  .file-tab{
    display:inline-flex; align-items:center; gap:7px; padding:6px 8px 7px 11px;
    border:1px solid var(--border-soft); border-bottom:none; border-radius:10px 10px 0 0;
    font-family:"JetBrains Mono",monospace; font-size:11.5px; color:var(--text-3);
    background:transparent; min-height:32px; max-width:100%;
    transition:background .12s,color .12s;
  }
  .file-tab:hover{color:var(--text)}
  .file-tab.active{background:var(--panel); border-color:var(--border); color:var(--text); font-weight:600}
  .file-tab .dot{width:7px; height:7px; border-radius:50%; flex-shrink:0}
  .file-tab .dot.tex{background:var(--brand)}
  .file-tab .dot.bib{background:var(--warn)}
  .file-tab .dot.img{background:var(--ok)}
  .file-tab .star{color:var(--warn); font-size:11px}
  .file-tab .tab-name{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .file-tab .tab-close{
    width:20px; height:20px; min-height:20px; border-radius:6px; flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center;
    font-size:10px; color:var(--text-4);
  }
  .file-tab .tab-close:hover{background:var(--border-soft); color:var(--text)}
  .tabs-hint{
    margin-left:auto; padding-bottom:7px; font-size:10.5px; color:var(--text-4); white-space:nowrap;
  }
  .tabs-hint .star{color:var(--warn)}

  /* Barra Localizar */
  .find-bar{
    display:none; flex-wrap:wrap; align-items:center; gap:6px; padding:8px 12px;
    border-bottom:1px solid var(--border); background:var(--panel-soft);
  }
  .find-bar.open{display:flex}
  .find-bar input{
    width:150px; padding:5px 9px; border-radius:9px; font-size:12px; color:var(--text);
    background:var(--panel); border:1px solid var(--border); outline:none;
  }
  .find-bar input:focus{border-color:var(--brand)}
  .find-count{font-family:"JetBrains Mono",monospace; font-size:11px; color:var(--text-3); min-width:38px; text-align:center}
  .find-bar .btn{padding:5px 9px}

  /* Editor: gutter + camada de destaque sob o textarea */
  .editor-wrap{flex:1; min-height:0; display:flex; overflow:hidden}
  .gutter{
    flex-shrink:0; padding:16px 10px 16px 14px; text-align:right; overflow:hidden;
    font-family:"JetBrains Mono",ui-monospace,monospace; font-size:13px; line-height:1.65;
    color:var(--text-4); user-select:none; white-space:pre; border-right:1px solid var(--border-soft);
    background:var(--panel-soft); min-width:46px;
  }
  .code-stage{position:relative; flex:1; min-width:0}
  .code-stage pre, .code-stage textarea{
    position:absolute; inset:0; width:100%; height:100%; margin:0; padding:16px 18px;
    font-family:"JetBrains Mono",ui-monospace,SFMono-Regular,monospace;
    font-size:13px; line-height:1.65; tab-size:2;
    white-space:pre; overflow:auto; overflow-wrap:normal; word-break:normal;
  }
  .editor-wrap.wrapped .code-stage pre, .editor-wrap.wrapped .code-stage textarea{
    white-space:pre-wrap; overflow-wrap:break-word;
  }
  .code-stage pre{pointer-events:none; color:var(--text-2)}
  .code-stage textarea{
    background:transparent; border:none; outline:none; resize:none;
    color:transparent; caret-color:var(--brand); z-index:2;
  }
  .code-stage textarea::selection{background:rgba(99,102,241,.30); color:transparent}
  /* Cores da sintaxe LaTeX */
  .syn-cmd{color:var(--syn-cmd); font-weight:600}
  .syn-env{color:var(--syn-env); font-weight:600}
  .syn-math{color:var(--syn-math)}
  .syn-comment{color:var(--syn-comment); font-style:italic}
  .syn-arg{color:var(--syn-arg)}
  .syn-num{color:var(--syn-num)}
  .syn-brace{color:var(--text-4)}

  /* Barra de status do editor */
  .status-bar{
    display:flex; align-items:center; justify-content:space-between; gap:10px;
    padding:6px 14px; border-top:1px solid var(--border); background:var(--panel-soft);
    font-family:"JetBrains Mono",monospace; font-size:11px; color:var(--text-3);
  }
  .status-bar .stats{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .save-status{color:var(--ok); flex-shrink:0}
  .save-status.dirty{color:var(--text-4)}

  /* ==================== 1. CSS — PREVIEW / FOLHA A4 ==================== */
  .preview-head{
    display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;
    padding:8px 14px; border-bottom:1px solid var(--border); background:var(--panel-soft);
    font-size:11px; color:var(--text-3); flex-shrink:0;
  }
  .preview-head .label{font-weight:700; text-transform:uppercase; letter-spacing:.08em}
  .preview-head .head-group{display:flex; align-items:center; gap:10px; flex-wrap:wrap}

  /* Seletor de motor: Instantâneo (offline) × PDF Real (bridge local) */
  .motor-seg{
    display:inline-flex; padding:3px; gap:2px; border-radius:11px;
    background:var(--panel); border:1px solid var(--border);
  }
  .motor-seg button{
    padding:4px 10px; border-radius:8px; color:var(--text-3);
    min-height:28px; display:inline-flex; align-items:center; justify-content:center;
    transition:background .12s,color .12s;
  }
  .motor-seg button svg{width:15px; height:15px; display:block}
  .motor-seg button:hover{color:var(--text)}
  .motor-seg button.active{background:var(--brand); color:#fff}
  .bridge-status{display:inline-flex; align-items:center; gap:6px; font-size:11px; color:var(--text-3); white-space:nowrap}
  .bridge-dot{width:8px; height:8px; border-radius:50%; background:var(--text-4); flex-shrink:0}
  .bridge-status.off .bridge-dot{background:var(--erro)}
  .bridge-status.on .bridge-dot{background:var(--ok)}
  .bridge-status.busy .bridge-dot{background:var(--warn); animation:pulse 1s ease-in-out infinite}
  @keyframes pulse{50%{opacity:.35}}
  @media (prefers-reduced-motion:reduce){ .bridge-status.busy .bridge-dot{animation:none} }

  /* Área de rolagem do preview: fundo escuro, folha centrada (Paper View) */
  .paper-scroll{
    flex:1; min-height:0; overflow-y:auto; position:relative;
    background:
      radial-gradient(1200px 500px at 50% -10%, rgba(99,102,241,.14), transparent 60%),
      var(--bg);
    padding:26px 18px 44px;
  }
  .sheet{
    --sheet-bg:#ffffff; --sheet-text:#1a1a1a; --sheet-soft:#f4f4f5;
    --sheet-line:#d4d4d8; --sheet-muted:#52525b; --sheet-accent:#4338ca;
    width:min(720px,100%); margin:0 auto; min-height:880px;
    background:var(--sheet-bg); color:var(--sheet-text);
    border-radius:4px; box-shadow:0 18px 50px rgba(0,0,0,.55), 0 2px 8px rgba(0,0,0,.4);
    padding:64px 68px 56px;
    font-family:Georgia,"Times New Roman",Times,serif;
    font-size:15.5px; line-height:1.62;
  }
  /* Folha clara desligada: a folha acompanha o tema escuro do PaperDash */
  .sheet.dark{
    --sheet-bg:#1e293b; --sheet-text:#e2e8f0; --sheet-soft:#26354d;
    --sheet-line:#3b4c68; --sheet-muted:#94a3b8; --sheet-accent:#a5b4fc;
  }
  .sheet .doc-title{
    text-align:center; font-size:24px; line-height:1.3; font-weight:700;
    margin:6px 0 14px;
  }
  .sheet .doc-author{text-align:center; font-size:15px; margin:0 0 4px}
  .sheet .doc-date{text-align:center; font-size:14px; color:var(--sheet-muted); margin:0 0 30px}
  .sheet .abstract{margin:0 34px 26px; font-size:13.5px; line-height:1.55}
  .sheet .abstract h4{
    text-align:center; font-size:13.5px; font-weight:700; margin:0 0 8px;
  }
  .sheet .abstract p{margin:0; text-align:justify; hyphens:auto}
  .sheet .keywords{margin-top:10px; font-size:13px}
  .sheet h2{font-size:18px; margin:30px 0 10px; line-height:1.3}
  .sheet h3{font-size:16px; margin:24px 0 8px; line-height:1.3}
  .sheet h4{font-size:15px; margin:20px 0 6px}
  .sheet h2 .sec-num,.sheet h3 .sec-num,.sheet h4 .sec-num{margin-right:14px}
  .sheet p{margin:0 0 11px; text-align:justify; hyphens:auto; text-indent:0}
  .sheet p + p{text-indent:22px}
  .sheet ul,.sheet ol{margin:0 0 12px; padding-left:30px}
  .sheet li{margin:3px 0; text-align:justify}
  .sheet a{color:var(--sheet-accent); text-decoration:none}
  .sheet code,.sheet .texttt{font-family:"JetBrains Mono",monospace; font-size:.86em}
  .sheet .textsc{font-variant:small-caps}
  .sheet .cite{color:var(--sheet-accent); white-space:nowrap}
  .sheet .cite.undef,.sheet .ref.undef{color:#dc2626; font-weight:700}
  .sheet sup.footnote-ref{font-size:.72em; color:var(--sheet-accent)}
  .sheet .math-inline{font-style:italic; white-space:nowrap}
  .sheet .math-inline .mathrm{font-style:normal}
  .sheet .frac{display:inline-block; vertical-align:middle; text-align:center; margin:0 2px; font-size:.88em; line-height:1.15}
  .sheet .frac .num{display:block; padding:0 4px; border-bottom:1px solid currentColor}
  .sheet .frac .den{display:block; padding:0 4px}
  .sheet .equation{
    position:relative; text-align:center; margin:16px 0; padding:2px 44px;
    font-style:italic; font-size:16.5px; overflow-x:auto; overflow-y:hidden;
  }
  .sheet .equation .eq-num{
    position:absolute; right:4px; top:50%; transform:translateY(-50%);
    font-style:normal; font-size:14.5px;
  }
  .sheet .equation .align-row{display:block; margin:3px 0}
  .sheet blockquote{
    margin:14px 30px; padding:2px 0 2px 16px; border-left:2px solid var(--sheet-line);
    color:var(--sheet-muted); font-size:14.5px;
  }
  .sheet blockquote p{text-indent:0}
  .sheet .theorem{margin:16px 0}
  .sheet .theorem .th-head{font-weight:700; font-style:normal}
  .sheet .theorem .th-body{font-style:italic}
  .sheet .proof{margin:16px 0}
  .sheet .proof .th-head{font-style:italic}
  .sheet .qed{float:right}
  .sheet figure{margin:20px 0; text-align:center}
  .sheet figure img{max-width:88%; border-radius:2px}
  .sheet .fig-placeholder{
    width:min(440px,92%); margin:0 auto; padding:14px 10px 8px;
    border:1px solid var(--sheet-line); border-radius:3px; background:var(--sheet-soft);
    color:var(--sheet-muted);
  }
  .sheet .fig-placeholder svg{width:100%; height:auto; display:block}
  .sheet .fig-placeholder .fig-file{
    font-family:"JetBrains Mono",monospace; font-size:11px; margin-top:6px;
  }
  .sheet figcaption,.sheet .tab-caption{
    font-size:13px; line-height:1.45; margin-top:10px; text-align:center;
  }
  .sheet figcaption .cap-label,.sheet .tab-caption .cap-label{font-weight:700}
  .sheet .tab-caption{margin:0 0 10px}
  .sheet .table-wrap{margin:20px 0; text-align:center; overflow-x:auto}
  .sheet table{
    border-collapse:collapse; margin:0 auto; font-size:14px; line-height:1.45;
    border-top:1.6px solid currentColor; border-bottom:1.6px solid currentColor;
  }
  .sheet th,.sheet td{padding:5px 14px; text-align:left}
  .sheet thead th{border-bottom:.8px solid currentColor; font-weight:700}
  .sheet td.c,.sheet th.c{text-align:center}
  .sheet td.r,.sheet th.r{text-align:right}
  .sheet tr.hline td{border-top:.8px solid currentColor}
  .sheet .verbatim{
    font-family:"JetBrains Mono",monospace; font-size:12.5px; line-height:1.55;
    background:var(--sheet-soft); border:1px solid var(--sheet-line); border-radius:4px;
    padding:12px 16px; margin:14px 0; overflow-x:auto; white-space:pre; text-align:left;
  }
  .sheet .toc-paper{margin:0 0 26px}
  .sheet .toc-paper h4{font-size:16px; margin:0 0 10px}
  .sheet .toc-paper .toc-line{
    display:flex; align-items:baseline; gap:8px; font-size:14px; margin:3px 0;
  }
  .sheet .toc-paper .toc-dots{flex:1; border-bottom:1.5px dotted var(--sheet-line); transform:translateY(-3px)}
  .sheet .references{margin-top:8px}
  .sheet .ref-item{
    font-size:13.5px; line-height:1.5; margin:0 0 7px; padding-left:26px; text-indent:-26px;
    text-align:left;
  }
  .sheet .footnotes{
    margin-top:36px; padding-top:10px; border-top:.8px solid var(--sheet-line);
    font-size:12.5px; color:var(--sheet-muted); line-height:1.5;
  }
  .sheet .footnotes p{margin:0 0 4px; text-align:left; text-indent:0}
  .sheet .page-num{
    margin-top:44px; text-align:center; font-size:13px; color:var(--sheet-muted);
  }
  .sheet .unknown-env{
    border:1px dashed var(--sheet-line); border-radius:4px; padding:10px 14px; margin:14px 0;
    font-size:13px; color:var(--sheet-muted);
  }
  .sheet .unknown-env .env-name{font-family:"JetBrains Mono",monospace; font-size:11.5px}

  /* Aviso sobre a folha quando o motor PDF Real está sem bridge */
  .bridge-notice{
    position:sticky; top:0; z-index:5; width:min(720px,100%); margin:0 auto 16px;
    background:var(--panel); border:1px solid var(--brand-border); border-radius:14px;
    box-shadow:var(--shadow-lg); padding:14px 16px;
    display:none; flex-direction:column; gap:8px;
  }
  .bridge-notice.open{display:flex}
  .bridge-notice h3{margin:0; font-size:13.5px; display:flex; align-items:center; gap:8px}
  .bridge-notice h3 .bridge-dot{background:var(--erro)}
  .bridge-notice p{margin:0; font-size:12.5px; line-height:1.55; color:var(--text-2)}
  .bridge-notice code{
    font-family:"JetBrains Mono",monospace; font-size:11.5px; padding:2px 7px;
    border-radius:6px; background:var(--code-bg); color:var(--brand-text);
  }
  .bridge-notice .notice-actions{display:flex; gap:8px; flex-wrap:wrap}

  /* ==================== 1. CSS — GAVETA DE LOG ==================== */
  .log-drawer{
    flex-shrink:0; display:none; flex-direction:column;
    background:var(--panel); border:1px solid var(--border); border-radius:18px;
    box-shadow:var(--shadow); overflow:hidden; max-height:240px;
  }
  .log-drawer.open{display:flex}
  .log-head{
    display:flex; align-items:center; gap:10px; flex-wrap:wrap;
    padding:8px 14px; background:var(--panel-soft); border-bottom:1px solid var(--border);
    font-size:11px; color:var(--text-3);
  }
  .log-head .label{font-weight:700; text-transform:uppercase; letter-spacing:.08em}
  .log-head .log-summary{font-family:"JetBrains Mono",monospace; font-size:11px}
  .log-head .log-summary .n-erro{color:var(--erro); font-weight:700}
  .log-head .log-summary .n-warn{color:var(--warn); font-weight:700}
  .log-head .log-summary .n-ok{color:var(--ok); font-weight:700}
  .log-close{margin-left:auto; color:var(--text-4); padding:2px 8px; border-radius:7px; min-height:26px}
  .log-close:hover{background:var(--border-soft); color:var(--text)}
  .log-body{overflow-y:auto; padding:8px 10px; display:flex; flex-direction:column; gap:2px}
  .log-line{
    font-family:"JetBrains Mono",monospace; font-size:11.5px; line-height:1.55;
    color:var(--text-3); padding:2px 8px; white-space:pre-wrap; word-break:break-word;
  }
  .log-line.cmd{color:var(--brand-text)}
  .diag{
    display:flex; align-items:flex-start; flex-wrap:wrap; gap:6px 9px; width:100%; text-align:left;
    padding:6px 9px; border-radius:9px; min-height:34px;
    font-family:"JetBrains Mono",monospace; font-size:11.5px; line-height:1.5; color:var(--text-2);
  }
  .diag:hover{background:var(--border-soft); color:var(--text)}
  .diag .sev{
    flex-shrink:0; margin-top:1px; padding:1px 7px; border-radius:6px;
    font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.04em;
  }
  .diag .sev.erro{background:rgba(248,113,113,.16); color:var(--erro)}
  .diag .sev.aviso{background:rgba(251,191,36,.14); color:var(--warn)}
  .diag .sev.info{background:var(--brand-soft); color:var(--brand-text)}
  .diag .where{color:var(--text-4); white-space:nowrap}
  .diag .msg{flex:1 1 220px; min-width:0}
  @media (max-width:640px){
    .diag .where{white-space:normal; word-break:break-all}
    .diag .msg{flex-basis:100%}
  }

  /* Sumário (outline) com selos de nível e numeração */
  .toc{
    width:236px; flex-shrink:0; display:none; flex-direction:column; gap:4px; padding:12px;
    background:var(--panel); border:1px solid var(--border); border-radius:18px; box-shadow:var(--shadow);
    min-height:0;
  }
  .toc.open{display:flex}
  .toc-head{display:flex; align-items:center; justify-content:space-between; padding:0 4px 6px}
  .toc-head span{font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--text-3)}
  .toc-close{color:var(--text-4); padding:2px 7px; border-radius:7px; min-height:26px}
  .toc-close:hover{background:var(--border-soft); color:var(--text)}
  .toc-list{overflow-y:auto; display:flex; flex-direction:column; gap:1px}
  .toc-item{
    display:flex; align-items:center; gap:7px; text-align:left;
    padding:5px 9px; border-radius:8px; font-size:12px; color:var(--text-2); min-height:30px;
  }
  .toc-item:hover{background:var(--brand-soft); color:var(--brand-text)}
  .toc-label{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .toc-file{margin-left:auto; flex-shrink:0; font-family:"JetBrains Mono",monospace; font-size:9.5px; color:var(--text-4)}
  /* Selo com a numeração da seção (1, 1.1, 1.1.1); quanto mais fundo o
     nível, mais recuado e discreto o item — como os H1–H6 do Markdown. */
  .toc-badge{
    flex-shrink:0; min-width:24px; padding:1px 4px; border-radius:5px; text-align:center;
    font-family:"JetBrains Mono",monospace; font-size:9.5px; font-weight:600; line-height:1.5;
    border:1px solid transparent; user-select:none;
  }
  .toc-item.lvl1{font-weight:600; color:var(--text)}
  .toc-item.lvl1 .toc-badge{background:var(--brand); color:#fff}
  .toc-item.lvl2{padding-left:20px}
  .toc-item.lvl2 .toc-badge{background:var(--brand-soft); border-color:var(--brand-border); color:var(--brand-text)}
  .toc-item.lvl3{padding-left:32px; font-size:11.5px; color:var(--text-3)}
  .toc-item.lvl3 .toc-badge{background:var(--panel-soft); border-color:var(--border); color:var(--text-4)}
  .toc-item.lvl4{padding-left:42px; font-size:11.5px; color:var(--text-3)}
  .toc-item.lvl4 .toc-badge{background:transparent; border-color:var(--border-soft); color:var(--text-4)}
  .toc-empty{font-size:12px; color:var(--text-4); padding:4px 9px; line-height:1.5}

  /* Janela flutuante de arquivos — gerenciador estilo Windows/Linux, como o
     de exemplos do SPICE Studio (herdado do Markdown Studio). Aqui ela mostra
     o projeto LaTeX: main.tex, capítulos, referencias.bib e figuras. */
  .files-win{
    position:fixed; top:88px; left:84px; z-index:70;
    width:600px; height:460px; min-width:320px; min-height:260px;
    max-width:calc(100vw - 16px); max-height:calc(100dvh - 24px);
    resize:both; overflow:hidden; display:none; flex-direction:column;
    border-radius:14px; border:1px solid var(--border); background:var(--panel);
    box-shadow:var(--shadow-lg);
  }
  .files-win.open{display:flex}
  .files-head{
    display:flex; align-items:center; justify-content:space-between; gap:8px;
    padding:6px 8px 6px 14px; background:var(--panel-soft);
    border-bottom:1px solid var(--border); cursor:move; user-select:none;
    -webkit-user-select:none; touch-action:none;
    font-size:12.5px; font-weight:600; flex-shrink:0;
  }
  .files-title{display:flex; align-items:center; gap:8px; min-width:0}
  .files-title svg{width:15px; height:15px; color:var(--brand-text); flex-shrink:0}
  .files-title .proj{font-family:"JetBrains Mono",monospace; font-size:11.5px; color:var(--text-3);
    white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  .files-close{
    width:28px; height:28px; min-height:28px; border-radius:8px; flex-shrink:0;
    display:inline-flex; align-items:center; justify-content:center;
    color:var(--text-3); font-size:12px; transition:background .12s,color .12s;
  }
  .files-close:hover{background:var(--border-soft); color:var(--text)}
  .ex-shell{
    flex:1; min-height:0; display:flex; flex-direction:column; outline:none;
    background:color-mix(in srgb, var(--panel) 45%, var(--bg));
  }
  .ex-nav{
    display:flex; align-items:center; gap:6px; padding:6px 10px;
    border-bottom:1px solid var(--border-soft); background:var(--panel); flex-shrink:0;
  }
  .ex-back-btn{
    width:28px; height:28px; min-height:28px; border-radius:8px; flex-shrink:0;
    border:1px solid var(--border); background:transparent; color:var(--text-2);
    font-size:14px; display:inline-flex; align-items:center; justify-content:center;
  }
  .ex-back-btn:hover:not(:disabled){background:var(--border-soft); color:var(--text)}
  .ex-back-btn:disabled{opacity:.35; cursor:default}
  .ex-crumbs{display:flex; align-items:center; flex-wrap:wrap; gap:2px; min-width:0}
  .ex-crumb-sep{opacity:.45; font-size:12px; padding:0 2px; user-select:none}
  .ex-crumb{
    border:1px solid transparent; background:transparent; color:var(--text-2);
    border-radius:7px; padding:3px 8px; min-height:26px; font-size:12px; white-space:nowrap;
    font-family:"JetBrains Mono",monospace;
  }
  .ex-crumb:hover:not(.is-current){background:var(--border-soft); color:var(--text)}
  .ex-crumb.is-current{font-weight:700; color:var(--text); cursor:default}
  .ex-crumb.is-drop-target{border-color:var(--brand); background:var(--brand-soft)}
  .ex-actions{margin-left:auto; display:flex; gap:4px; flex-shrink:0}
  .ex-action-btn{
    width:28px; height:28px; min-height:28px; border-radius:8px;
    border:1px solid var(--border); background:var(--panel-soft); color:var(--text-3);
    display:inline-flex; align-items:center; justify-content:center;
    transition:background .12s,color .12s;
  }
  .ex-action-btn svg{width:15px; height:15px}
  .ex-action-btn:hover{background:var(--brand-soft); color:var(--brand-text)}
  .ex-grid{
    flex:1; min-height:0; overflow:auto;
    display:grid; grid-template-columns:repeat(auto-fill,minmax(100px,1fr));
    align-content:start; gap:10px 8px; padding:14px;
  }
  .ex-tile{
    position:relative; display:flex; flex-direction:column; align-items:center; gap:6px;
    padding:10px 6px 8px; border-radius:12px; border:1.5px solid transparent;
    cursor:pointer; user-select:none; -webkit-user-select:none;
    transition:background-color .12s,border-color .12s,opacity .12s;
  }
  .ex-tile:hover{background:rgba(148,163,184,.12)}
  .ex-tile.is-selected{background:var(--brand-soft); border-color:var(--brand-border)}
  .ex-tile.is-drop-target{border-color:var(--brand); background:rgba(99,102,241,.18)}
  .ex-tile.is-dragging{opacity:.45}
  /* Ponto índigo no arquivo aberto no editor; estrela no principal */
  .ex-tile.is-open::after{
    content:""; position:absolute; top:7px; right:7px; width:8px; height:8px;
    border-radius:50%; background:var(--brand); box-shadow:0 0 0 2px var(--panel);
  }
  .ex-tile .main-star{
    position:absolute; top:5px; left:8px; color:var(--warn); font-size:13px; line-height:1;
  }
  .ex-icon{width:56px; height:48px; display:flex; align-items:center; justify-content:center; pointer-events:none}
  .ex-icon-svg{width:100%; height:100%; display:block; filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))}
  .ex-label{
    width:100%; text-align:center; font-size:11.5px; line-height:1.25; color:var(--text-2);
    font-family:"JetBrains Mono",monospace;
    word-break:break-word; display:-webkit-box; -webkit-line-clamp:2;
    -webkit-box-orient:vertical; overflow:hidden; pointer-events:none;
  }
  .ex-tile.is-selected .ex-label{color:var(--text)}
  .ex-rename-inp{
    width:100%; text-align:center; font-size:11.5px; padding:3px 4px;
    border-radius:6px; border:1.5px solid var(--brand); outline:none;
    background:var(--panel-soft); color:var(--text);
    font-family:"JetBrains Mono",monospace;
  }
  .ex-empty{
    grid-column:1 / -1; padding:36px 16px; text-align:center;
    font-size:12px; color:var(--text-4); user-select:none; line-height:1.6;
  }
  .ex-foot{
    display:flex; align-items:center; justify-content:space-between; gap:10px;
    padding:6px 12px; border-top:1px solid var(--border-soft); background:var(--panel);
    font-size:11px; color:var(--text-4); flex-shrink:0;
  }
  .ex-hint{white-space:nowrap; overflow:hidden; text-overflow:ellipsis}
  /* Menu de contexto (botão direito / toque longo) */
  .ex-ctx{
    position:fixed; z-index:90; min-width:200px; padding:5px; display:none;
    flex-direction:column; gap:2px; border-radius:11px;
    border:1px solid var(--border); background:var(--panel); color:var(--text-2);
    box-shadow:var(--shadow-lg);
  }
  .ex-ctx.open{display:flex}
  .ex-ctx-btn{
    width:100%; text-align:left; border-radius:7px; padding:6px 10px;
    font-size:12px; min-height:32px; color:inherit;
  }
  .ex-ctx-btn:hover{background:var(--border-soft); color:var(--text)}
  .ex-ctx-btn.is-danger{color:#f87171}
  .ex-ctx-btn.is-danger:hover{background:rgba(248,113,113,.12); color:#fca5a5}
  .ex-ctx-sep{height:1px; background:var(--border-soft); margin:3px 4px}
  @media (max-width:640px){
    .files-win{top:64px; left:8px; width:calc(100vw - 16px); height:min(72dvh,520px); resize:none}
    .ex-hint{display:none}
    .ex-label{font-size:10.5px}
  }
  @media (prefers-reduced-motion:reduce){ .ex-tile,.files-close,.ex-action-btn{transition:none} }

  .toast{
    position:fixed; left:50%; bottom:calc(22px + max(env(safe-area-inset-bottom,0px),var(--bottom-padding,0px)));
    transform:translate(-50%,16px); z-index:95; opacity:0; pointer-events:none;
    background:var(--text); color:var(--bg); font-size:12.5px; font-weight:600;
    padding:9px 16px; border-radius:999px; box-shadow:var(--shadow-lg); transition:opacity .2s,transform .2s;
    max-width:calc(100vw - 32px); text-align:center;
  }
  .toast.show{opacity:1; transform:translate(-50%,0)}

  /* ========================= 1. CSS — RESPONSIVO ========================= */
  @media (max-width:900px){
    .main{padding:10px 10px 8px}
    .split{flex-direction:column; gap:10px}
    .resizer{display:none}
    .sheet{padding:40px 30px 40px; min-height:640px; font-size:14.5px}
    .sheet .abstract{margin:0 8px 22px}
    .paper-scroll{padding:16px 10px 34px}
    .toc{position:absolute; right:10px; top:10px; bottom:10px; z-index:50; box-shadow:var(--shadow-lg)}
    .body{position:relative}
    .tabs-hint{display:none}
    .toc-file{display:none}
  }
  /* Estreito: o nome do projeto vai para a última linha da barra, para a
     parte visível das abinhas flutuar sobre o editor */
  @media (max-width:760px){
    .title-zone{order:3; flex:1 1 100%; margin-top:2px}
  }
  @media (max-width:560px){
    .sidebar{width:50px; padding:10px 5px}
    .side-btn{width:38px;height:38px}
    .title-input{width:150px}
    .status-bar{font-size:10px}
    .sheet{padding:32px 20px 34px}
    .sheet .equation{padding:2px 30px}
    /* Tabela da folha cabe na largura do telefone, sem rolagem lateral */
    .sheet table{font-size:12px; width:100%}
    .sheet th,.sheet td{padding:4px 6px}
    .seg button{width:48px; height:42px; min-height:42px; border-radius:5px 5px 24px 24px}
    .view-dock{--seg-hide:31px; --seg-reveal:27px}
    .btn .kbd{display:none}
  }

  /* Impressão: só a folha A4 (exportar PDF pela impressão do navegador) */
  @media print{
    body{background:#fff; padding:0}
    .sidebar,.toolbar,.toc,.files-win,.ex-ctx,.toast,.log-drawer,
    #editor-pane,.resizer,.preview-head,.bridge-notice{display:none !important}
    .app,.main,.body,.split,.pane{height:auto; overflow:visible; padding:0; border:none; box-shadow:none}
    .paper-scroll{overflow:visible; background:#fff; padding:0}
    .sheet{box-shadow:none; width:100%; min-height:0; padding:0;
      --sheet-bg:#fff; --sheet-text:#000; --sheet-soft:#f4f4f5;
      --sheet-line:#d4d4d8; --sheet-muted:#444; --sheet-accent:#000}
  }
</style>
</head>
<body>
<div class="app">

  <!-- ==================== 2. HTML — BARRA LATERAL ==================== -->
  <!-- Ícones dos módulos do PaperDash, colapsados; LaTeX em destaque
       (logo após o Markdown, como no plano de integração). -->
  <nav class="sidebar" aria-label="Módulos do PaperDash">
    <button class="side-btn" title="Recolher menu lateral" aria-label="Recolher menu lateral">
      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M11 19l-7-7 7-7M18 19l-7-7 7-7"/></svg>
    </button>
    <button class="side-btn" title="Início" aria-label="Início">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10.5L12 3l9 7.5V21a1 1 0 0 1-1 1h-5v-7h-6v7H4a1 1 0 0 1-1-1z"/></svg>
    </button>
    <button class="side-btn" title="Leitor PDF" aria-label="Leitor PDF">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M9 13h6M9 17h6"/></svg>
    </button>
    <button class="side-btn" title="Lousa" aria-label="Lousa">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path stroke-linecap="round" d="M12 17v3M8 21h8M7 9l3 3 4-4 3 3"/></svg>
    </button>
    <button class="side-btn" title="Markdown Studio" aria-label="Markdown Studio">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path stroke-linecap="round" stroke-linejoin="round" d="M6 15V9l3 3.5L12 9v6M16.5 9v4.5M14.8 11.8l1.7 1.7 1.7-1.7"/></svg>
    </button>
    <button class="side-btn active" title="LaTeX Studio" aria-label="LaTeX Studio" aria-current="page">
      <!-- Ícone TeX do plano (js/app.js, MODULES) -->
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><rect stroke="none" x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path stroke-linecap="round" stroke-linejoin="round" d="M6.5 9.5h4M8.5 9.5v5.5M12.5 11.5l3 3.5m0-3.5l-3 3.5"/><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/></svg>
    </button>
    <button class="side-btn" title="Simulador SPICE" aria-label="Simulador SPICE">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>
    </button>
    <button class="side-btn" title="Estudos" aria-label="Estudos">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5z"/><path stroke-linecap="round" d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/></svg>
    </button>
    <div class="side-spacer"></div>
    <button class="side-btn" title="Configurações" aria-label="Configurações">
      <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
    </button>
    <span class="side-version">versão: 1.7.1</span>
  </nav>

  <!-- ==================== 2. HTML — MÓDULO LATEX ==================== -->
  <main class="main">
    <div class="toolbar">
      <!-- Linha 1: Arquivos · Sumário | nome do projeto | Compilar · Exportar · Configurações.
           Inserção, Quebra, Sync, Folha clara e Localizar vivem no menu da engrenagem. -->
      <div class="tb-row">
        <div class="tb-group grow">
          <button class="btn" id="btn-files" aria-pressed="false"
                  title="Arquivos do projeto" aria-label="Arquivos do projeto">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          </button>
          <button class="btn" id="btn-toc" title="Sumário" aria-label="Sumário">
            <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" d="M4 5.5h16M7.5 12H20M11 18.5h9"/><circle cx="4" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="18.5" r="1" fill="currentColor" stroke="none"/></svg>
          </button>
        </div>

        <!-- Nome do projeto; sob ele, meio escondidos, os botões do modo de
             visualização (Editor/Dividido/Preview), revelados no hover/toque -->
        <div class="title-zone" id="title-zone">
          <div class="title-wrap">
            <input class="title-input" id="title-input" type="text" value="Artigo_SBC_2026" placeholder="Nome do projeto..." aria-label="Nome do projeto" />
            <span class="ext-badge" id="entrypoint-badge">.tex</span>
          </div>
          <div class="view-dock" id="view-dock">
            <div class="seg" id="view-seg" role="group" aria-label="Modo de visualização" title="Modo de visualização: Dividido">
              <button data-view="editor" title="Editor" aria-label="Editor" aria-pressed="false">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M10.8 7 8 10l2.8 3M17.2 7 20 10l-2.8 3M15.3 6.2l-2.6 7.6"/></svg>
              </button>
              <button data-view="split" class="active" title="Dividido" aria-label="Dividido" aria-pressed="true">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="23" height="15" rx="3"/><path d="M14 2.5v15"/><path d="M5.5 6.8h5M5.5 10h5M5.5 13.2h3.2"/><path stroke-width="2.6" d="M17.2 6.8h5.3"/><path d="M17.2 10.4h5.3M17.2 13.4h5.3"/></svg>
              </button>
              <button data-view="preview" title="Preview" aria-label="Preview" aria-pressed="false">
                <svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="2.5" width="20" height="15" rx="3"/><path d="M7 10c1.9-2.9 4.3-4.3 7-4.3S19.1 7.1 21 10c-1.9 2.9-4.3 4.3-7 4.3S8.9 12.9 7 10Z"/><circle cx="14" cy="10" r="2.1"/></svg>
              </button>
            </div>
          </div>
        </div>

        <div class="tb-group grow end">
          <button class="btn primary" id="btn-compile" title="Compilar (Ctrl+Enter)">
            <svg fill="currentColor" stroke="none" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>
            Compilar
            <span class="kbd">Ctrl+↵</span>
          </button>
          <div class="menu-wrap">
            <button class="btn" id="btn-export" aria-haspopup="menu" aria-expanded="false">
              Exportar
              <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </button>
            <div class="menu right" id="menu-export" role="menu">
              <button class="menu-item" data-export="tex">Arquivo ativo <span class="meta">.tex</span></button>
              <button class="menu-item" data-export="zip">Projeto completo <span class="meta">.zip</span></button>
              <button class="menu-item" data-export="html">Folha standalone <span class="meta">.html</span></button>
              <button class="menu-item" data-export="copy-tex">Copiar código <span class="meta">.tex</span></button>
              <div class="menu-sep"></div>
              <button class="menu-item" data-export="pdf" style="color:var(--brand-text);font-weight:600">PDF <span class="meta">imprimir</span></button>
            </div>
          </div>
          <div class="menu-wrap">
            <button class="btn" id="btn-config" aria-haspopup="menu" aria-expanded="false"
                    title="Configurações do editor" aria-label="Configurações do editor">
              <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/></svg>
            </button>
            <div class="menu right config-menu" id="menu-config" role="menu" aria-label="Configurações do editor">
              <div class="config-head">Configurações do editor</div>
              <button class="config-item" id="btn-insertbar" role="menuitemcheckbox" aria-checked="false"
                      title="Mostrar ou ocultar a barra de inserção LaTeX">
                <span class="config-text">
                  <span class="config-name">Barra de inserção</span>
                  <span class="config-desc">Seção, equação, figura, tabela, \cite, \ref e ambientes</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <button class="config-item on" id="btn-wrap" role="menuitemcheckbox" aria-checked="true"
                      title="Quebra de linha automática">
                <span class="config-text">
                  <span class="config-name">Quebra</span>
                  <span class="config-desc">Quebra de linha automática no editor</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <button class="config-item on" id="btn-sync" role="menuitemcheckbox" aria-checked="true"
                      title="Sincronizar rolagem entre Editor e Preview">
                <span class="config-text">
                  <span class="config-name">Sync</span>
                  <span class="config-desc">Rolagem sincronizada entre editor e folha A4</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <button class="config-item on" id="btn-paperlight" role="menuitemcheckbox" aria-checked="true"
                      title="Manter a folha branca mesmo no tema escuro">
                <span class="config-text">
                  <span class="config-name">Folha clara</span>
                  <span class="config-desc">Folha A4 branca mesmo com o PaperDash escuro</span>
                </span>
                <span class="switch" aria-hidden="true"></span>
              </button>
              <div class="menu-sep"></div>
              <button class="config-item" id="btn-find" role="menuitem"
                      title="Localizar e substituir (Ctrl+F)">
                <span class="config-text">
                  <span class="config-name">Localizar e substituir</span>
                  <span class="config-desc">Buscar texto no arquivo ativo</span>
                </span>
                <span class="config-shortcut">Ctrl+F</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Linha 2: barra de inserção LaTeX (oculta por padrão) -->
      <div class="tb-row format-bar hidden" id="format-bar">
        <button class="fmt-btn" data-ins="section" title="Inserir \section">§ Seção</button>
        <button class="fmt-btn" data-ins="subsection" title="Inserir \subsection">§. Subseção</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-ins="bold" title="Negrito \textbf (Ctrl+B)" style="font-weight:700">B</button>
        <button class="fmt-btn" data-ins="italic" title="Itálico \textit (Ctrl+I)" style="font-style:italic">I</button>
        <button class="fmt-btn" data-ins="math" title="Matemática inline $...$ (Ctrl+M)"><span class="tex">x²</span></button>
        <button class="fmt-btn" data-ins="equation" title="Equação numerada">∑ Equação</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-ins="figure" title="Ambiente figure com legenda">Figura</button>
        <button class="fmt-btn" data-ins="table" title="Ambiente table + tabular">Tabela</button>
        <button class="fmt-btn" data-ins="itemize" title="Lista com marcadores">• Lista</button>
        <button class="fmt-btn" data-ins="enumerate" title="Lista numerada">1. Lista</button>
        <span class="fmt-sep"></span>
        <button class="fmt-btn" data-ins="cite" title="Citação \cite{...}"><span class="tex">\cite</span></button>
        <button class="fmt-btn" data-ins="ref" title="Referência cruzada \ref{...}"><span class="tex">\ref</span></button>
        <button class="fmt-btn" data-ins="theorem" title="Ambiente theorem">Teorema</button>
        <button class="fmt-btn" data-ins="proof" title="Ambiente proof">Prova</button>
      </div>
    </div>

    <!-- Corpo principal: editor + folha A4 + sumário -->
    <div class="body">
      <div class="split" id="split">
        <section class="pane" id="editor-pane" aria-label="Editor LaTeX">
          <div class="file-tabs" id="file-tabs" role="tablist" aria-label="Arquivos abertos"></div>
          <div class="find-bar" id="find-bar">
            <input id="find-input" type="text" placeholder="Localizar..." aria-label="Localizar" />
            <span class="find-count" id="find-count">0/0</span>
            <button class="btn" id="find-prev" title="Anterior">▲</button>
            <button class="btn" id="find-next" title="Próximo">▼</button>
            <input id="replace-input" type="text" placeholder="Substituir por..." aria-label="Substituir por" />
            <button class="btn" id="btn-replace">Substituir</button>
            <button class="btn" id="btn-replace-all">Tudo</button>
            <button class="btn" id="find-close" title="Fechar" style="margin-left:auto">✕</button>
          </div>
          <div class="editor-wrap wrapped" id="editor-wrap">
            <div class="gutter" id="gutter" aria-hidden="true"></div>
            <div class="code-stage">
              <pre id="highlight" aria-hidden="true"></pre>
              <textarea id="editor" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off"
                aria-label="Código LaTeX"></textarea>
            </div>
          </div>
          <div class="status-bar">
            <span class="stats" id="stats"></span>
            <span class="save-status" id="save-status">Salvo</span>
          </div>
        </section>

        <div class="resizer" id="resizer" title="Arraste para redimensionar (duplo clique para 50/50)"></div>

        <section class="pane" id="preview-pane" aria-label="Preview em folha A4">
          <div class="preview-head">
            <span class="head-group">
              <span class="motor-seg" role="group" aria-label="Motor de preview">
                <button data-motor="instant" class="active" aria-pressed="true" aria-label="Instantâneo"
                        title="Instantâneo — parser LaTeX no navegador, 100% offline">
                  <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5z"/></svg>
                </button>
                <button data-motor="pdf" aria-pressed="false" aria-label="PDF Real"
                        title="PDF Real — compilação via bridge local (pdflatex)">
                  <svg fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path stroke-linecap="round" stroke-linejoin="round" d="M14 3v5h5"/><path stroke-linecap="round" d="M9 13h6M9 17h6"/></svg>
                </button>
              </span>
            </span>
            <span class="bridge-status" id="bridge-status" title="Estado da bridge local de compilação">
              <span class="bridge-dot" aria-hidden="true"></span>
              <span id="bridge-text">Offline · sem bridge</span>
            </span>
          </div>
          <div class="paper-scroll" id="paper-scroll">
            <div class="bridge-notice" id="bridge-notice" role="status">
              <h3><span class="bridge-dot" aria-hidden="true"></span> PDF real indisponível — bridge não conectada</h3>
              <p>A compilação com <code>pdflatex</code> roda na bridge local do PaperDash.
                 Inicie <code>python server/latex_bridge.py</code> (porta 8766) e clique em
                 <strong>Compilar</strong> de novo. Enquanto isso, a folha abaixo continua
                 sendo o preview instantâneo offline.</p>
              <div class="notice-actions">
                <button class="btn primary" id="notice-instant">Usar preview instantâneo</button>
                <button class="btn" id="notice-log">Ver log de compilação</button>
              </div>
            </div>
            <article class="sheet" id="sheet" aria-label="Documento renderizado"></article>
          </div>
        </section>
      </div>

      <aside class="toc" id="toc" aria-label="Sumário">
        <div class="toc-head">
          <span>Sumário</span>
          <button class="toc-close" id="toc-close" title="Fechar sumário">✕</button>
        </div>
        <div class="toc-list" id="toc-list"></div>
      </aside>
    </div>

    <!-- Gaveta inferior: log de compilação + diagnósticos clicáveis -->
    <section class="log-drawer" id="log-drawer" aria-label="Log de compilação">
      <div class="log-head">
        <span class="label">Log de compilação</span>
        <span class="log-summary" id="log-summary"></span>
        <button class="log-close" id="log-close" title="Fechar log">✕</button>
      </div>
      <div class="log-body" id="log-body"></div>
    </section>
  </main>
</div>

<!-- Janela flutuante de arquivos do projeto: gerenciador estilo
     Windows/Linux, como o de exemplos do SPICE Studio. Arrastável pelo
     cabeçalho, redimensionável pelo canto, fecha no ✕ ou no botão pasta. -->
<section class="files-win" id="files-win" role="dialog" aria-label="Arquivos do projeto">
  <div class="files-head" id="files-head">
    <span class="files-title">
      <svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      Arquivos
      <span class="proj" id="files-proj">Artigo_SBC_2026</span>
    </span>
    <button class="files-close" id="files-close" title="Fechar janela" aria-label="Fechar janela">✕</button>
  </div>
  <div class="ex-shell" id="ex-shell" tabindex="0">
    <div class="ex-nav">
      <button class="ex-back-btn" id="ex-back" title="Voltar" aria-label="Voltar" disabled>←</button>
      <div class="ex-crumbs" id="ex-crumbs"></div>
      <div class="ex-actions">
        <button class="ex-action-btn" id="ex-new-tex" title="Novo arquivo .tex" aria-label="Novo arquivo .tex">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path stroke-linecap="round" d="M14 3v5h5M12 12v6M9 15h6"/></svg>
        </button>
        <button class="ex-action-btn" id="ex-new-folder" title="Nova pasta" aria-label="Nova pasta">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path stroke-linecap="round" d="M12 11v6M9 14h6"/></svg>
        </button>
        <button class="ex-action-btn" id="ex-import" title="Importar .tex, .bib ou imagem" aria-label="Importar arquivo">
          <svg fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M12 15V4M7.5 8L12 3.5 16.5 8M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
        </button>
      </div>
    </div>
    <div class="ex-grid" id="ex-grid"></div>
    <div class="ex-foot">
      <span id="ex-count"></span>
      <span class="ex-hint">Duplo clique abre · botão direito: opções · arraste para mover</span>
    </div>
  </div>
</section>
<div class="ex-ctx" id="ex-ctx" role="menu"></div>

<div class="toast" id="toast" role="status"></div>
<input type="file" id="import-input" accept=".tex,.bib,.sty,.cls,.txt,image/*" multiple hidden />

<script>
"use strict";
/* ==========================================================================
   3. JS — ESTADO
   Projeto LaTeX multi-arquivo em memória (protótipo: nada é persistido
   entre sessões; no PaperDash real, IndexedDB PaperDashLatexDB, como no
   plano). As próximas ideias entram aqui como novas chaves de `estado`.
   ========================================================================== */
const estado = {
  projeto: "Artigo_SBC_2026",
  pastas: [],            // [{ id, nome, parentId }] — parentId null = raiz do projeto
  arquivos: [],          // [{ id, nome, pastaId, tipo, conteudo }] tipo: tex|bib|img|outro
  principalId: null,     // arquivo principal (entrypoint), ex.: main.tex
  abertos: [],           // ids dos arquivos abertos nas abas, em ordem
  ativoId: null,         // arquivo ativo no editor
  viewMode: "split",     // "editor" | "split" | "preview"
  motor: "instant",      // "instant" (offline) | "pdf" (bridge local)
  bridge: "off",         // "off" | "busy" | "on" — no protótipo, sempre off/busy
  insertBarOpen: false,  // barra de inserção oculta por padrão
  wordWrap: true,        // quebra de linha automática (ativada por padrão)
  syncScroll: true,      // rolagem sincronizada editor <-> folha
  paperLight: true,      // folha clara mesmo no tema escuro
  tocOpen: false,        // sumário aberto
  splitPct: 50,          // largura do editor no modo dividido (%)
};
let seqId = 0, seqPasta = 0;
function novaPasta(nome, parentId) {
  const pasta = { id: ++seqPasta, nome: nome, parentId: parentId === undefined ? null : parentId };
  estado.pastas.push(pasta);
  return pasta;
}
function tipoDoNome(nome) {
  const ext = (nome.split(".").pop() || "").toLowerCase();
  if (ext === "tex" || ext === "sty" || ext === "cls") return "tex";
  if (ext === "bib") return "bib";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].indexOf(ext) >= 0) return "img";
  return "outro";
}
function novoArquivo(nome, conteudo, pastaId) {
  const arq = {
    id: ++seqId, nome: nome, tipo: tipoDoNome(nome),
    pastaId: pastaId === undefined ? null : pastaId,
    conteudo: conteudo || "",
  };
  estado.arquivos.push(arq);
  return arq;
}
function arquivoPorId(id) {
  return estado.arquivos.find(function (a) { return a.id === id; }) || null;
}
function pastaPorId(id) {
  return estado.pastas.find(function (p) { return p.id === id; }) || null;
}
function arquivoAtivo() { return arquivoPorId(estado.ativoId) || estado.arquivos[0]; }
function arquivoPrincipal() {
  return arquivoPorId(estado.principalId) ||
    estado.arquivos.find(function (a) { return a.nome === "main.tex"; }) ||
    estado.arquivos[0];
}
/* Caminho relativo do arquivo dentro do projeto: capitulos/introducao.tex */
function caminhoDe(arq) {
  const partes = [arq.nome];
  let pasta = arq.pastaId ? pastaPorId(arq.pastaId) : null;
  const vistos = {};
  while (pasta && !vistos[pasta.id]) {
    vistos[pasta.id] = true;
    partes.unshift(pasta.nome);
    pasta = pasta.parentId ? pastaPorId(pasta.parentId) : null;
  }
  return partes.join("/");
}
/* Resolve um caminho citado no .tex (\input, \includegraphics, \bibliography) */
function arquivoPorCaminho(caminho) {
  let alvo = String(caminho || "").trim().replace(/^\.\//, "");
  if (!alvo) return null;
  const candidatos = [alvo, alvo + ".tex", alvo + ".bib"];
  for (let i = 0; i < estado.arquivos.length; i++) {
    if (candidatos.indexOf(caminhoDe(estado.arquivos[i])) >= 0) return estado.arquivos[i];
  }
  /* Último recurso: pelo nome do arquivo, sem a pasta */
  const base = alvo.split("/").pop();
  return estado.arquivos.find(function (a) {
    return a.nome === base || a.nome === base + ".tex" || a.nome === base + ".bib";
  }) || null;
}

/* Referências de DOM usadas em todo o módulo */
const $ = function (id) { return document.getElementById(id); };
const editorEl = $("editor"), highlightEl = $("highlight"), gutterEl = $("gutter");
const sheetEl = $("sheet"), paperScrollEl = $("paper-scroll");
const statsEl = $("stats"), saveEl = $("save-status");

function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* --------------------------------------------------------------------------
   Projeto de exemplo: artigo acadêmico em português, multi-arquivo, para a
   folha A4 nascer preenchida (main.tex + capítulos + .bib + figuras).
   -------------------------------------------------------------------------- */
const TEX_MAIN = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{inputenc}
\usepackage[brazil]{babel}
\usepackage{amsmath,amssymb,amsthm}
\usepackage{graphicx}
\usepackage{booktabs}
\usepackage{hyperref}

\newtheorem{theorem}{Teorema}

\title{Análise de um Filtro Passa-Baixas RC de Primeira Ordem}
\author{Gabriel Gonzaga Sá Barreto}
\date{\today}

\begin{document}

\maketitle

\begin{abstract}
Este trabalho analisa o comportamento de um filtro passa-baixas RC de
primeira ordem, relacionando a frequência de corte, a constante de tempo
e a resposta ao degrau do circuito. Os resultados teóricos são comparados
com medições de bancada, mostrando boa concordância entre o modelo e o
circuito montado.

\textbf{Palavras-chave:} filtro RC; frequência de corte; constante de
tempo; resposta ao degrau.
\end{abstract}

\input{capitulos/introducao}

\section{Fundamentação teórica}
\label{sec:fundamentacao}

Um filtro passa-baixas RC é formado por um resistor em série com a fonte
e um capacitor em paralelo com a carga \cite{sedra}. A tensão de saída é
tomada sobre o capacitor, de modo que as componentes de alta frequência
são atenuadas. A frequência de corte $f_c$, na qual o ganho cai
$3\,\mathrm{dB}$, é dada por

\begin{equation}
  f_c = \frac{1}{2\pi RC}
  \label{eq:fc}
\end{equation}

em que $R$ é a resistência, em ohms ($\Omega$), e $C$ é a capacitância,
em farads. Para $R = 1{,}6\,\mathrm{k\Omega}$ e
$C = 100\,\mathrm{nF}$, a Equação~\eqref{eq:fc} fornece
$f_c \approx 1\,\mathrm{kHz}$.

\begin{theorem}
Acima da frequência de corte, o módulo do ganho de um filtro RC de
primeira ordem decai à taxa de $20\,\mathrm{dB}$ por década.
\end{theorem}

As principais grandezas do circuito são:

\begin{itemize}
  \item a constante de tempo $\tau = RC$, que governa a resposta
        transitória;
  \item a frequência de corte $f_c$, definida na
        Equação~\eqref{eq:fc};
  \item o ganho em regime permanente, unitário para sinais contínuos.
\end{itemize}

\subsection{Resposta ao degrau}

Aplicando um degrau de tensão $V_s$ na entrada, a tensão sobre o
capacitor evolui segundo

\begin{align}
  v_C(t) &= V_s \left(1 - e^{-t/\tau}\right) \label{eq:degrau} \\
  i(t)   &= \frac{V_s}{R} e^{-t/\tau}
\end{align}

Em $t = \tau$, o capacitor atinge aproximadamente $63\%$ da tensão
final; em $t = 5\tau$, considera-se atingido o regime permanente
\cite{nilsson}.

\input{capitulos/metodologia}

\section{Resultados e discussão}
\label{sec:resultados}

A Tabela~\ref{tab:medicoes} resume as medições realizadas em bancada e a
Figura~\ref{fig:resposta} mostra a resposta ao degrau registrada no
osciloscópio. O valor medido da frequência de corte ficou a menos de
$2\%$ do valor teórico previsto pela Equação~\eqref{eq:fc}, diferença
atribuída às tolerâncias dos componentes \cite{boylestad}.

\begin{table}[htbp]
  \centering
  \caption{Grandezas teóricas e medidas do filtro RC montado.}
  \label{tab:medicoes}
  \begin{tabular}{lccc}
    \toprule
    Grandeza & Símbolo & Teórico & Medido \\
    \midrule
    Resistência        & $R$   & $1{,}6\,\mathrm{k\Omega}$ & $1{,}58\,\mathrm{k\Omega}$ \\
    Capacitância       & $C$   & $100\,\mathrm{nF}$         & $102\,\mathrm{nF}$ \\
    Constante de tempo & $\tau$ & $160\,\mathrm{\mu s}$     & $161\,\mathrm{\mu s}$ \\
    Freq.\ de corte    & $f_c$ & $995\,\mathrm{Hz}$         & $988\,\mathrm{Hz}$ \\
    \bottomrule
  \end{tabular}
\end{table}

\begin{figure}[htbp]
  \centering
  \includegraphics[width=0.82\textwidth]{figuras/grafico-rc.png}
  \caption{Resposta ao degrau do filtro passa-baixas RC: a tensão sobre o
  capacitor aproxima-se exponencialmente do valor final, com constante
  de tempo $\tau = RC$.}
  \label{fig:resposta}
\end{figure}

\section{Conclusão}

O filtro passa-baixas RC de primeira ordem comportou-se conforme o
modelo teórico: a frequência de corte medida confirmou a
Equação~\eqref{eq:fc} e a resposta ao degrau seguiu a exponencial da
Equação~\eqref{eq:degrau}. Como trabalhos futuros, pretende-se estudar
filtros de segunda ordem e o efeito da carga sobre a resposta em
frequência.

\bibliographystyle{plain}
\bibliography{referencias}

\end{document}
`;

const TEX_INTRODUCAO = String.raw`% Capítulo incluído pelo main.tex com \input{capitulos/introducao}
\section{Introdução}
\label{sec:introducao}

Filtros passa-baixas estão entre os circuitos mais usados em eletrônica
analógica: eles aparecem no condicionamento de sinais de sensores, na
redução de ruído e na limitação de banda antes da conversão
analógico-digital \cite{boylestad}. A versão mais simples, formada por
um único resistor e um único capacitor, já concentra os conceitos
essenciais de resposta em frequência e de resposta transitória
\cite{nilsson}.

Este relatório estuda esse circuito em três frentes\footnote{Os valores
de componentes citados referem-se à montagem de bancada descrita na
Seção~\ref{sec:metodologia}.}:

\begin{enumerate}
  \item deduzir a frequência de corte e a constante de tempo;
  \item montar o circuito e medir sua resposta ao degrau;
  \item comparar os valores teóricos e medidos.
\end{enumerate}

O restante do texto está organizado da seguinte forma: a
Seção~\ref{sec:fundamentacao} apresenta a fundamentação teórica, a
Seção~\ref{sec:metodologia} descreve a montagem e as medições, e a
Seção~\ref{sec:resultados} discute os resultados obtidos.
`;

const TEX_METODOLOGIA = String.raw`% Capítulo incluído pelo main.tex com \input{capitulos/metodologia}
\section{Metodologia}
\label{sec:metodologia}

O circuito foi montado em protoboard com um resistor de
$1{,}6\,\mathrm{k\Omega}$ e um capacitor cerâmico de
$100\,\mathrm{nF}$. A constante de tempo esperada é

\begin{equation}
  \tau = RC = 160\,\mathrm{\mu s}
  \label{eq:tau}
\end{equation}

As medições seguiram o roteiro abaixo:

\begin{enumerate}
  \item medir $R$ e $C$ com o multímetro, fora do circuito;
  \item aplicar um degrau de $5\,\mathrm{V}$ com o gerador de funções;
  \item registrar $v_C(t)$ no osciloscópio e estimar $\tau$ pelo tempo
        até $63\%$ do valor final;
  \item varrer a frequência do gerador e localizar o ponto de
        $-3\,\mathrm{dB}$.
\end{enumerate}

\begin{quote}
A concordância entre o modelo de primeira ordem e a bancada depende,
sobretudo, de medir os componentes reais em vez de confiar apenas nos
valores nominais.
\end{quote}
`;

const BIB_REFERENCIAS = String.raw`% Banco de referências do projeto — citado com \cite{chave}
@book{sedra,
  author    = {Adel S. Sedra and Kenneth C. Smith},
  title     = {Microelectronic Circuits},
  publisher = {Oxford University Press},
  edition   = {7},
  year      = {2015}
}

@book{boylestad,
  author    = {Robert L. Boylestad and Louis Nashelsky},
  title     = {Dispositivos Eletrônicos e Teoria de Circuitos},
  publisher = {Pearson},
  edition   = {11},
  year      = {2013}
}

@book{nilsson,
  author    = {James W. Nilsson and Susan A. Riedel},
  title     = {Circuitos Elétricos},
  publisher = {Pearson},
  edition   = {9},
  year      = {2016}
}
`;
</script>

<script>
"use strict";
/* ==========================================================================
   4. JS — PARSER LATEX -> FOLHA A4 (motor Instantâneo, offline)
   Subconjunto estrutural do plano: preâmbulo (\title/\author/\date),
   seções numeradas, resumo, listas, equações, figura, tabela, teorema/
   prova, notas de rodapé, \cite resolvido pelo .bib e \ref/\eqref pelos
   \label. No PaperDash real, a matemática é do KaTeX; aqui é uma
   aproximação visual própria, sem bibliotecas externas.
   ========================================================================== */

/* Símbolos TeX -> Unicode (aproximação visual da matemática) */
const SIMBOLOS_TEX = {
  "\\alpha": "α", "\\beta": "β", "\\gamma": "γ", "\\delta": "δ", "\\epsilon": "ε",
  "\\varepsilon": "ε", "\\zeta": "ζ", "\\eta": "η", "\\theta": "θ", "\\vartheta": "ϑ",
  "\\iota": "ι", "\\kappa": "κ", "\\lambda": "λ", "\\mu": "μ", "\\nu": "ν",
  "\\xi": "ξ", "\\pi": "π", "\\rho": "ρ", "\\sigma": "σ", "\\tau": "τ",
  "\\upsilon": "υ", "\\phi": "φ", "\\varphi": "φ", "\\chi": "χ", "\\psi": "ψ",
  "\\omega": "ω", "\\Gamma": "Γ", "\\Delta": "Δ", "\\Theta": "Θ", "\\Lambda": "Λ",
  "\\Xi": "Ξ", "\\Pi": "Π", "\\Sigma": "Σ", "\\Phi": "Φ", "\\Psi": "Ψ", "\\Omega": "Ω",
  "\\infty": "∞", "\\partial": "∂", "\\nabla": "∇", "\\sum": "∑", "\\prod": "∏",
  "\\int": "∫", "\\oint": "∮", "\\lim": "lim", "\\sin": "sin", "\\cos": "cos",
  "\\tan": "tan", "\\log": "log", "\\ln": "ln", "\\exp": "exp", "\\min": "min",
  "\\max": "max", "\\det": "det", "\\times": "×", "\\cdot": "·", "\\pm": "±",
  "\\mp": "∓", "\\leq": "≤", "\\geq": "≥", "\\neq": "≠", "\\approx": "≈",
  "\\equiv": "≡", "\\propto": "∝", "\\rightarrow": "→", "\\leftarrow": "←",
  "\\Rightarrow": "⇒", "\\Leftrightarrow": "⇔", "\\mapsto": "↦", "\\in": "∈",
  "\\notin": "∉", "\\subset": "⊂", "\\supset": "⊃", "\\cup": "∪", "\\cap": "∩",
  "\\emptyset": "∅", "\\forall": "∀", "\\exists": "∃", "\\angle": "∠",
  "\\perp": "⊥", "\\parallel": "∥", "\\sim": "∼", "\\simeq": "≃", "\\cong": "≅",
  "\\ldots": "…", "\\cdots": "⋯", "\\vdots": "⋮", "\\ddots": "⋱", "\\prime": "′",
  "\\degree": "°", "\\ohm": "Ω", "\\Omega": "Ω",
};

/* Converte uma expressão TeX em HTML aproximado (fração empilhada, raiz,
   sobrescritos/subscritos, letras gregas e operadores). */
function texParaHtmlMath(tex) {
  let t = escHtml(String(tex).trim());
  t = t.replace(/\{,\}/g, ",").replace(/\{\.\}/g, ".");
  /* Frações e raízes (de dentro para fora, repetindo até estabilizar) */
  for (let volta = 0; volta < 6; volta++) {
    const antes = t;
    t = t.replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g,
      '<span class="frac"><span class="num">$1</span><span class="den">$2</span></span>');
    t = t.replace(/\\sqrt\{([^{}]*)\}/g,
      '√<span style="border-top:1px solid currentColor;padding:0 2px">$1</span>');
    t = t.replace(/\\mathbf\{([^{}]*)\}/g, "<strong>$1</strong>");
    t = t.replace(/\\boldsymbol\{([^{}]*)\}/g, "<strong>$1</strong>");
    t = t.replace(/\\mathbb\{([^{}]*)\}/g, "<strong>$1</strong>");
    t = t.replace(/\\mathcal\{([^{}]*)\}/g, "$1");
    t = t.replace(/\\mathrm\{([^{}]*)\}/g, '<span class="mathrm">$1</span>');
    t = t.replace(/\\text\{([^{}]*)\}/g, '<span class="mathrm">$1</span>');
    t = t.replace(/\\hat\{([^{}]*)\}/g, "$1̂");
    t = t.replace(/\\bar\{([^{}]*)\}/g, "$1̄");
    t = t.replace(/\\vec\{([^{}]*)\}/g, "$1⃗");
    t = t.replace(/\\dot\{([^{}]*)\}/g, "$1̇");
    t = t.replace(/\\tilde\{([^{}]*)\}/g, "$1̃");
    if (t === antes) break;
  }
  t = t.replace(/\\left|\\right|\\big|\\Big|\\bigg|\\Bigg/g, "");
  t = t.replace(/\\[,;:!]/g, " ").replace(/\\quad/g, " ").replace(/\\qquad/g, "  ");
  t = t.replace(/\\ /g, " ");
  Object.keys(SIMBOLOS_TEX)
    .sort(function (a, b) { return b.length - a.length; })
    .forEach(function (k) { t = t.split(k).join(SIMBOLOS_TEX[k]); });
  t = t.replace(/\^\{([^{}]*)\}/g, "<sup>$1</sup>");
  t = t.replace(/_\{([^{}]*)\}/g, "<sub>$1</sub>");
  t = t.replace(/\^([A-Za-z0-9+\-])/g, "<sup>$1</sup>");
  t = t.replace(/_([A-Za-z0-9+\-])/g, "<sub>$1</sub>");
  t = t.replace(/\\([%&#$_])/g, "$1");     /* caracteres escapados: \% \& \# \$ \_ */
  t = t.replace(/\\([a-zA-Z]+)/g, "$1");   /* comando desconhecido: só o nome */
  t = t.replace(/[{}]/g, "").replace(/~/g, "&nbsp;");
  return t;
}

/* Remove comentário % de uma linha, respeitando \% */
function semComentario(linha) {
  for (let i = 0; i < linha.length; i++) {
    if (linha[i] === "%" && linha[i - 1] !== "\\") return linha.slice(0, i);
  }
  return linha;
}

/* Expande \input{...}/\include{...} mantendo a origem de cada linha
   (arquivo + número), para o sumário e os diagnósticos apontarem certo. */
function expandirComOrigem(arq, profundidade, pilha) {
  const saida = [];
  const linhas = String(arq.conteudo || "").split("\n");
  linhas.forEach(function (texto, idx) {
    const limpa = semComentario(texto).trim();
    const m = limpa.match(/^\\(?:input|include)\{([^}]*)\}$/);
    if (m && profundidade < 6) {
      const alvo = arquivoPorCaminho(m[1]);
      if (alvo && pilha.indexOf(alvo.id) < 0) {
        expandirComOrigem(alvo, profundidade + 1, pilha.concat([alvo.id]))
          .forEach(function (l) { saida.push(l); });
        return;
      }
    }
    saida.push({ texto: texto, arquivoId: arq.id, linha: idx + 1 });
  });
  return saida;
}

/* Lê o .bib do projeto: { chave: { tipo, campos } } */
function lerBib() {
  const entradas = {};
  estado.arquivos.filter(function (a) { return a.tipo === "bib"; }).forEach(function (arq) {
    const texto = String(arq.conteudo || "");
    const re = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\}/g;
    let m;
    while ((m = re.exec(texto)) !== null) {
      const campos = {};
      const reCampo = /(\w+)\s*=\s*(?:\{([^{}]*)\}|"([^"]*)"|(\d+))/g;
      let c;
      while ((c = reCampo.exec(m[3])) !== null) {
        campos[c[1].toLowerCase()] = (c[2] || c[3] || c[4] || "").trim();
      }
      entradas[m[2]] = { tipo: m[1].toLowerCase(), campos: campos };
    }
  });
  return entradas;
}
function formatarReferencia(entrada) {
  const c = entrada.campos;
  const partes = [];
  if (c.author) partes.push(escHtml(c.author.replace(/\s+and\s+/g, "; ")) + ".");
  if (c.title) partes.push("<strong>" + escHtml(c.title) + "</strong>.");
  const resto = [];
  if (c.journal) resto.push(escHtml(c.journal));
  if (c.publisher) resto.push(escHtml(c.publisher));
  if (c.edition) resto.push(escHtml(c.edition) + ". ed.");
  if (c.year) resto.push(escHtml(c.year));
  if (resto.length) partes.push(resto.join(", ") + ".");
  return partes.join(" ");
}

/* Ordem das citações no documento (para numerar [1], [2], ...) */
function ordemDasCitacoes(linhas) {
  const ordem = [];
  linhas.forEach(function (l) {
    const texto = semComentario(l.texto);
    const re = /\\cite\w*(?:\[[^\]]*\])?\{([^}]*)\}/g;
    let m;
    while ((m = re.exec(texto)) !== null) {
      m[1].split(",").forEach(function (chave) {
        chave = chave.trim();
        if (chave && ordem.indexOf(chave) < 0) ordem.push(chave);
      });
    }
  });
  return ordem;
}

/* Formatação inline: matemática, \textbf, \cite, \ref, notas etc. */
function renderInline(texto, ctx) {
  const guardados = [];
  function guardar(html) {
    guardados.push(html);
    return "\u0001" + (guardados.length - 1) + "\u0002";
  }
  let t = String(texto);
  /* Nota de rodapé primeiro, com leitura de chaves balanceadas (a nota
     pode conter \ref{...}, matemática etc.): vira número sobrescrito e
     o texto entra no rodapé da folha. */
  for (;;) {
    const inicio = t.indexOf("\\footnote{");
    if (inicio < 0) break;
    let profundidade = 0, fim = -1;
    for (let i = inicio + 9; i < t.length; i++) {
      if (t[i] === "{") profundidade++;
      else if (t[i] === "}") {
        profundidade--;
        if (profundidade === 0) { fim = i; break; }
      }
    }
    if (fim < 0) break;
    const nota = t.slice(inicio + 10, fim);
    ctx.notas.push(renderInline(nota, ctx));
    t = t.slice(0, inicio) +
      guardar('<sup class="footnote-ref">' + ctx.notas.length + "</sup>") +
      t.slice(fim + 1);
  }
  /* Matemática inline */
  t = t.replace(/\$\$([^$]+)\$\$/g, function (_, m) {
    return guardar('<span class="math-inline">' + texParaHtmlMath(m) + "</span>");
  });
  t = t.replace(/\$([^$\n]+)\$/g, function (_, m) {
    return guardar('<span class="math-inline">' + texParaHtmlMath(m) + "</span>");
  });
  t = t.replace(/\\\(([\s\S]*?)\\\)/g, function (_, m) {
    return guardar('<span class="math-inline">' + texParaHtmlMath(m) + "</span>");
  });
  /* Citações resolvidas pelo .bib */
  t = t.replace(/\\cite\w*(?:\[[^\]]*\])?\{([^}]*)\}/g, function (_, chaves) {
    const nums = chaves.split(",").map(function (chave) {
      chave = chave.trim();
      const pos = ctx.ordemCitacoes.indexOf(chave);
      if (pos < 0 || !ctx.bib[chave]) {
        ctx.citacoesIndefinidas[chave] = true;
        return '<span class="cite undef">[?]</span>';
      }
      return '<span class="cite">[' + (pos + 1) + "]</span>";
    });
    return guardar(nums.join(" "));
  });
  /* Referências cruzadas pelos \label */
  t = t.replace(/\\eqref\{([^}]*)\}/g, function (_, rotulo) {
    const num = ctx.rotulos[rotulo.trim()];
    if (num === undefined) {
      ctx.refsIndefinidas[rotulo.trim()] = true;
      return guardar('<span class="ref undef">(??)</span>');
    }
    return guardar("(" + escHtml(num) + ")");
  });
  t = t.replace(/\\(?:ref|pageref|autoref)\{([^}]*)\}/g, function (_, rotulo) {
    const num = ctx.rotulos[rotulo.trim()];
    if (num === undefined) {
      ctx.refsIndefinidas[rotulo.trim()] = true;
      return guardar('<span class="ref undef">??</span>');
    }
    return guardar(escHtml(num));
  });
  /* Links */
  t = t.replace(/\\href\{([^}]*)\}\{([^{}]*)\}/g, function (_, url, rotulo) {
    return guardar('<a href="' + escHtml(url) + '" target="_blank" rel="noopener">' +
      escHtml(rotulo) + "</a>");
  });
  t = t.replace(/\\url\{([^}]*)\}/g, function (_, url) {
    return guardar('<a href="' + escHtml(url) + '" target="_blank" rel="noopener">' +
      escHtml(url) + "</a>");
  });
  /* Caracteres escapados */
  const escapados = { "%": "%", "&": "&amp;", "#": "#", "$": "$", "_": "_", "{": "{", "}": "}" };
  t = t.replace(/\\([%&#$_{}])/g, function (_, c) { return guardar(escapados[c]); });
  t = t.replace(/\\LaTeX\{\}|\\LaTeX\b/g, function () { return guardar("L<sup>A</sup>T<sub>E</sub>X"); });
  t = t.replace(/\\TeX\{\}|\\TeX\b/g, function () { return guardar("T<sub>E</sub>X"); });
  t = t.replace(/\\today\b/g, function () { return guardar(dataHoje()); });

  t = escHtml(t);
  /* Formatação de texto (de dentro para fora) */
  const formatos = [
    [/\\textbf\{([^{}]*)\}/g, "<strong>$1</strong>"],
    [/\\textit\{([^{}]*)\}/g, "<em>$1</em>"],
    [/\\emph\{([^{}]*)\}/g, "<em>$1</em>"],
    [/\\texttt\{([^{}]*)\}/g, '<span class="texttt">$1</span>'],
    [/\\underline\{([^{}]*)\}/g, "<u>$1</u>"],
    [/\\textsc\{([^{}]*)\}/g, '<span class="textsc">$1</span>'],
    [/\\textcolor\{[^{}]*\}\{([^{}]*)\}/g, "$1"],
    [/\\color\{[^{}]*\}/g, ""],
  ];
  for (let volta = 0; volta < 6; volta++) {
    const antes = t;
    formatos.forEach(function (par) { t = t.replace(par[0], par[1]); });
    if (t === antes) break;
  }
  /* Aspas, travessões e espaços do LaTeX */
  t = t.replace(/``/g, "“").replace(/''/g, "”")
       .replace(/---/g, "—").replace(/--/g, "–")
       .replace(/\\ldots|\\dots/g, "…")
       .replace(/\\\\/g, "<br />")
       .replace(/~/g, "&nbsp;")
       .replace(/\\[,;: ]/g, " ")
       .replace(/\\quad/g, " ").replace(/\\qquad/g, "  ");
  /* Comandos restantes: preserva o argumento, descarta o comando */
  for (let volta = 0; volta < 6; volta++) {
    const antes = t;
    t = t.replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?\{([^{}]*)\}/g, "$1");
    t = t.replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, "");
    if (t === antes) break;
  }
  t = t.replace(/[{}]/g, "");
  t = t.replace(/\u0001(\d+)\u0002/g, function (_, i) { return guardados[Number(i)]; });
  return t;
}
function dataHoje() {
  return new Date().toLocaleDateString("pt-BR",
    { day: "numeric", month: "long", year: "numeric" });
}
function textoPuro(tex) {
  return String(tex).replace(/\\[a-zA-Z@]+\*?(?:\[[^\]]*\])?/g, " ")
    .replace(/[{} $]/g, " ").replace(/\s+/g, " ").trim();
}
</script>

<script>
"use strict";
/* ---- Renderização em blocos da folha A4 ---- */
const NOMES_TEOREMA = {
  theorem: "Teorema", lemma: "Lema", proposition: "Proposição",
  corollary: "Corolário", definition: "Definição", example: "Exemplo",
  remark: "Observação",
};

/* Argumento { ... } de um comando, tolerando chaves aninhadas simples */
function argumentoDe(texto, comando) {
  const re = new RegExp("\\\\" + comando + "\\*?\\s*(?:\\[[^\\]]*\\])?\\{((?:[^{}]|\\{[^{}]*\\})*)\\}");
  const m = String(texto).match(re);
  return m ? m[1] : null;
}

/* Gráfico de exemplo desenhado na folha quando a figura é um arquivo do
   projeto sem imagem importada (resposta exponencial do filtro RC). */
function graficoPlaceholder(nomeArquivo) {
  return '<div class="fig-placeholder">' +
    '<svg viewBox="0 0 440 230" role="img" aria-label="Gráfico da resposta ao degrau">' +
    '<line x1="46" y1="196" x2="420" y2="196" stroke="currentColor" stroke-width="1.4"/>' +
    '<line x1="46" y1="196" x2="46" y2="18" stroke="currentColor" stroke-width="1.4"/>' +
    '<line x1="46" y1="46" x2="420" y2="46" stroke="currentColor" stroke-width="1" stroke-dasharray="5 5" opacity="0.55"/>' +
    '<path d="M46 196 C 110 92, 170 58, 250 49 C 320 42, 380 44, 418 45" fill="none" stroke="#6366f1" stroke-width="3" stroke-linecap="round"/>' +
    '<line x1="150" y1="196" x2="150" y2="86" stroke="#6366f1" stroke-width="1" stroke-dasharray="4 4" opacity="0.7"/>' +
    '<circle cx="150" cy="86" r="4" fill="#6366f1"/>' +
    '<text x="140" y="216" font-size="14" fill="currentColor" font-style="italic">τ</text>' +
    '<text x="404" y="216" font-size="14" fill="currentColor" font-style="italic">t</text>' +
    '<text x="10" y="40" font-size="14" fill="currentColor" font-style="italic">v<tspan baseline-shift="sub" font-size="10">C</tspan></text>' +
    '<text x="356" y="38" font-size="12.5" fill="currentColor">63% em t = τ</text>' +
    "</svg>" +
    '<div class="fig-file">' + escHtml(nomeArquivo) + "</div></div>";
}

function novoContexto(rotulos, bib, ordemCitacoes, secoesConhecidas) {
  return {
    rotulos: rotulos || {},          /* \label -> número (da passagem anterior) */
    rotulosNovos: {},                /* coletados nesta passagem */
    bib: bib, ordemCitacoes: ordemCitacoes,
    secoesConhecidas: secoesConhecidas || null,
    secoes: [], notas: [],
    contadores: { secao: [0, 0, 0], equacao: 0, figura: 0, tabela: 0, teorema: 0 },
    ultimoRotulavel: null,           /* número que um \label solto captura */
    citacoesIndefinidas: {}, refsIndefinidas: {},
    caracteres: 0,
  };
}
function registrarRotulo(ctx, rotulo, numero) {
  if (rotulo && numero !== null && numero !== undefined) {
    ctx.rotulosNovos[rotulo.trim()] = String(numero);
  }
}

function renderCorpo(linhas, ctx, meta) {
  const html = [];
  let i = 0;

  function limpaDe(l) { return semComentario(l.texto).trim(); }
  /* Coleta as linhas de um ambiente até o \end correspondente */
  function coletarAmbiente(nome) {
    const conteudo = [];
    let nivel = 1;
    i++; /* pula o \begin */
    while (i < linhas.length) {
      const limpa = limpaDe(linhas[i]);
      const abre = limpa.match(new RegExp("\\\\begin\\{" + nome + "\\*?\\}"));
      const fecha = limpa.match(new RegExp("\\\\end\\{" + nome + "\\*?\\}"));
      if (fecha && nivel === 1) { i++; break; }
      if (abre) nivel++;
      if (fecha) nivel--;
      conteudo.push(linhas[i]);
      i++;
    }
    return conteudo;
  }
  function textoDe(conteudo) {
    return conteudo.map(function (l) { return semComentario(l.texto); }).join("\n");
  }
  function paragrafosDe(texto) {
    return texto.split(/\n\s*\n/).map(function (p) { return p.replace(/\n/g, " ").trim(); })
      .filter(Boolean)
      .map(function (p) { return "<p>" + renderInline(p, ctx) + "</p>"; }).join("");
  }

  function renderLista(nome, conteudo) {
    const texto = textoDe(conteudo)
      .replace(/\\begin\{(?:itemize|enumerate|description)\}/g, "")
      .replace(/\\end\{(?:itemize|enumerate|description)\}/g, "");
    const itens = texto.split(/\\item\b/).slice(1);
    const tag = nome === "enumerate" ? "ol" : "ul";
    const lis = itens.map(function (item) {
      let rotulo = "";
      const m = item.match(/^\s*\[([^\]]*)\]/);
      if (m) { rotulo = "<strong>" + renderInline(m[1], ctx) + "</strong> "; item = item.slice(m[0].length); }
      return "<li>" + rotulo + renderInline(item.replace(/\n/g, " ").trim(), ctx) + "</li>";
    }).join("");
    return "<" + tag + ">" + lis + "</" + tag + ">";
  }

  function renderEquacao(nome, conteudo, estrela) {
    let texto = textoDe(conteudo);
    const rotulos = [];
    texto = texto.replace(/\\label\{([^}]*)\}/g, function (_, r) { rotulos.push(r); return ""; });
    texto = texto.replace(/\\nonumber|\\notag/g, "");
    let numero = null;
    if (!estrela) {
      numero = ++ctx.contadores.equacao;
      ctx.ultimoRotulavel = numero;
      rotulos.forEach(function (r) { registrarRotulo(ctx, r, numero); });
    }
    const linhasEq = texto.split(/\\\\/).map(function (linha) {
      return linha.replace(/&/g, " ").trim();
    }).filter(Boolean);
    const corpo = linhasEq.map(function (linha) {
      return '<span class="align-row">' + texParaHtmlMath(linha) + "</span>";
    }).join("");
    return '<div class="equation">' + corpo +
      (numero !== null ? '<span class="eq-num">(' + numero + ")</span>" : "") + "</div>";
  }

  function renderFigura(conteudo) {
    const texto = textoDe(conteudo);
    const numero = ++ctx.contadores.figura;
    ctx.ultimoRotulavel = numero;
    registrarRotulo(ctx, argumentoDe(texto, "label"), numero);
    const caminho = argumentoDe(texto, "includegraphics") || "";
    const legenda = argumentoDe(texto, "caption");
    const arq = caminho ? arquivoPorCaminho(caminho) : null;
    let visual;
    if (arq && /^data:/.test(arq.conteudo || "")) {
      visual = '<img src="' + arq.conteudo + '" alt="' + escHtml(textoPuro(legenda || caminho)) + '" />';
    } else {
      visual = graficoPlaceholder(caminho || "figura");
    }
    return "<figure>" + visual +
      (legenda ? '<figcaption><span class="cap-label">Figura ' + numero + ":</span> " +
        renderInline(legenda.replace(/\n/g, " "), ctx) + "</figcaption>" : "") +
      "</figure>";
  }

  function renderTabela(conteudo) {
    const texto = textoDe(conteudo);
    const numero = ++ctx.contadores.tabela;
    ctx.ultimoRotulavel = numero;
    registrarRotulo(ctx, argumentoDe(texto, "label"), numero);
    const legenda = argumentoDe(texto, "caption");
    const mTab = texto.match(/\\begin\{tabular\}\{([^}]*)\}([\s\S]*?)\\end\{tabular\}/);
    if (!mTab) return '<div class="unknown-env">Tabela sem ambiente <span class="env-name">tabular</span>.</div>';
    const alinhamentos = mTab[1].replace(/[^lcr]/g, "").split("");
    const linhasTab = mTab[2].split(/\\\\/);
    let cabecalho = [], corpo = [], viuMidrule = false;
    linhasTab.forEach(function (linha) {
      let l = linha.trim();
      if (!l) return;
      const ehRegra = /\\(toprule|bottomrule)/.test(l);
      if (/\\midrule|\\hline/.test(l) && cabecalho.length && !corpo.length) viuMidrule = true;
      l = l.replace(/\\(toprule|midrule|bottomrule|hline|centering)\b(\[[^\]]*\])?/g, "").trim();
      if (!l) return;
      const celulas = l.split("&").map(function (celula, idx) {
        let colspan = 1, conteudoCel = celula.trim();
        const mc = conteudoCel.match(/\\multicolumn\{(\d+)\}\{[^}]*\}\{([\s\S]*)\}/);
        if (mc) { colspan = Number(mc[1]); conteudoCel = mc[2]; }
        return { html: renderInline(conteudoCel, ctx), align: alinhamentos[idx] || "l", colspan: colspan };
      });
      if (!viuMidrule && !corpo.length && cabecalho.length === 0) cabecalho.push(celulas);
      else corpo.push(celulas);
      if (ehRegra) { /* regra do booktabs vira borda via CSS */ }
    });
    function linhaHtml(celulas, tag) {
      return "<tr>" + celulas.map(function (c) {
        return "<" + tag + (c.align !== "l" ? ' class="' + c.align + '"' : "") +
          (c.colspan > 1 ? ' colspan="' + c.colspan + '"' : "") + ">" + c.html + "</" + tag + ">";
      }).join("") + "</tr>";
    }
    const tabela = "<table>" +
      (cabecalho.length ? "<thead>" + cabecalho.map(function (l) { return linhaHtml(l, "th"); }).join("") + "</thead>" : "") +
      "<tbody>" + corpo.map(function (l) { return linhaHtml(l, "td"); }).join("") + "</tbody></table>";
    return '<div class="table-wrap">' +
      (legenda ? '<div class="tab-caption"><span class="cap-label">Tabela ' + numero + ":</span> " +
        renderInline(legenda.replace(/\n/g, " "), ctx) + "</div>" : "") +
      tabela + "</div>";
  }

  function renderReferencias() {
    const citadas = ctx.ordemCitacoes.filter(function (chave) { return ctx.bib[chave]; });
    const chaves = citadas.length ? citadas : Object.keys(ctx.bib);
    if (!chaves.length) {
      return '<h2>Referências</h2><p><em>Nenhuma entrada encontrada no arquivo .bib do projeto.</em></p>';
    }
    ctx.ultimoRotulavel = null;
    return '<h2>Referências</h2><div class="references">' +
      chaves.map(function (chave, idx) {
        return '<p class="ref-item">[' + (idx + 1) + "] " + formatarReferencia(ctx.bib[chave]) + "</p>";
      }).join("") + "</div>";
  }

  const ehInicioBloco = function (limpa) {
    return /^\\(section|subsection|subsubsection|paragraph|chapter)\*?\{/.test(limpa) ||
      /^\\begin\{/.test(limpa) || /^\\end\{/.test(limpa) ||
      /^\\(maketitle|tableofcontents|bibliography|bibliographystyle)\b/.test(limpa) ||
      /^\\label\{[^}]*\}$/.test(limpa) ||
      /^\\\[/.test(limpa) || /^\$\$/.test(limpa) ||
      /^\\(newpage|clearpage|centering|noindent|small|footnotesize|large|Large|normalsize|vspace|hspace)\b.*$/.test(limpa) && limpa.length < 40;
  };

  while (i < linhas.length) {
    const linha = linhas[i];
    const limpa = limpaDe(linha);
    ctx.caracteres += linha.texto.length;
    if (!limpa) { i++; continue; }

    /* Título do documento */
    if (/^\\maketitle\b/.test(limpa)) {
      i++;
      html.push(
        (meta.titulo ? '<div class="doc-title">' + renderInline(meta.titulo, ctx) + "</div>" : "") +
        (meta.autor ? '<div class="doc-author">' + renderInline(meta.autor, ctx) + "</div>" : "") +
        (meta.data !== "" ? '<div class="doc-date">' +
          renderInline(meta.data === null ? "\\today" : meta.data, ctx) + "</div>" : "")
      );
      continue;
    }
    /* Sumário impresso na folha */
    if (/^\\tableofcontents\b/.test(limpa)) {
      i++;
      const secoes = ctx.secoesConhecidas || ctx.secoes;
      html.push('<div class="toc-paper"><h4>Sumário</h4>' +
        secoes.filter(function (s) { return s.numero; }).map(function (s) {
          return '<div class="toc-line" style="padding-left:' + ((s.nivel - 1) * 22) + 'px">' +
            "<span>" + escHtml(s.numero) + "&nbsp;&nbsp;" + escHtml(s.texto) + "</span>" +
            '<span class="toc-dots"></span><span>' + s.pagina + "</span></div>";
        }).join("") + "</div>");
      continue;
    }
    /* Bibliografia a partir do .bib */
    if (/^\\bibliography\{/.test(limpa)) { i++; html.push(renderReferencias()); continue; }
    if (/^\\bibliographystyle\{/.test(limpa)) { i++; continue; }
    /* \label solto: captura o último elemento numerado */
    const mLabel = limpa.match(/^\\label\{([^}]*)\}$/);
    if (mLabel) { i++; registrarRotulo(ctx, mLabel[1], ctx.ultimoRotulavel); continue; }
    /* Comandos de espaçamento/alinhamento sozinhos na linha */
    if (/^\\(newpage|clearpage|centering|noindent|small|footnotesize|large|Large|normalsize|vspace\{[^}]*\}|hspace\{[^}]*\})$/.test(limpa)) {
      i++; continue;
    }
    /* Seções numeradas */
    const mSecao = limpa.match(/^\\(section|subsection|subsubsection|paragraph|chapter)(\*)?\{(.*)\}\s*(?:\\label\{([^}]*)\})?$/);
    if (mSecao) {
      i++;
      const nivel = { chapter: 1, section: 1, subsection: 2, subsubsection: 3, paragraph: 4 }[mSecao[1]];
      const estrela = !!mSecao[2];
      let numero = "";
      if (!estrela && nivel <= 3) {
        const c = ctx.contadores.secao;
        c[nivel - 1]++;
        for (let n = nivel; n < 3; n++) c[n] = 0;
        numero = c.slice(0, nivel).join(".");
        ctx.ultimoRotulavel = numero;
      } else {
        ctx.ultimoRotulavel = null;
      }
      registrarRotulo(ctx, mSecao[4], numero || null);
      const tituloHtml = renderInline(mSecao[3], ctx);
      ctx.secoes.push({
        nivel: nivel, numero: numero, texto: textoPuro(mSecao[3]),
        comando: "\\" + mSecao[1], arquivoId: linha.arquivoId, linha: linha.linha,
        pagina: 1 + Math.floor(ctx.caracteres / 2800),
      });
      if (nivel === 4) {
        html.push("<p><strong>" + tituloHtml + "</strong></p>");
      } else {
        const tag = nivel === 1 ? "h2" : nivel === 2 ? "h3" : "h4";
        html.push("<" + tag + ">" +
          (numero ? '<span class="sec-num">' + numero + "</span>" : "") +
          tituloHtml + "</" + tag + ">");
      }
      continue;
    }
    /* Matemática em bloco \[ ... \] ou $$ ... $$ */
    if (/^\\\[/.test(limpa) || /^\$\$/.test(limpa)) {
      const fecha = limpa.indexOf("\\]") >= 0 || /\$\$.*\$\$/.test(limpa);
      let tex = limpa.replace(/^\\\[|^\$\$/, "").replace(/\\\]$|\$\$$/, "");
      i++;
      if (!fecha) {
        const buf = [];
        while (i < linhas.length && !/\\\]|\$\$/.test(limpaDe(linhas[i]))) {
          buf.push(semComentario(linhas[i].texto)); i++;
        }
        i++;
        tex = buf.join(" ");
      }
      html.push('<div class="equation"><span class="align-row">' +
        texParaHtmlMath(tex) + "</span></div>");
      continue;
    }
    /* Ambientes */
    const mAmb = limpa.match(/^\\begin\{([a-zA-Z]+)(\*)?\}\s*(?:\[([^\]]*)\])?/);
    if (mAmb) {
      const nome = mAmb[1], estrela = !!mAmb[2], opcional = mAmb[3] || "";
      const conteudo = coletarAmbiente(nome);
      const texto = textoDe(conteudo);
      if (nome === "document") {
        html.push(renderCorpo(conteudo, ctx, meta));
      } else if (nome === "abstract") {
        html.push('<div class="abstract"><h4>Resumo</h4>' + paragrafosDe(texto) + "</div>");
      } else if (nome === "itemize" || nome === "enumerate" || nome === "description") {
        html.push(renderLista(nome, conteudo));
      } else if (["equation", "align", "gather", "multline", "eqnarray"].indexOf(nome) >= 0) {
        html.push(renderEquacao(nome, conteudo, estrela));
      } else if (nome === "figure") {
        html.push(renderFigura(conteudo));
      } else if (nome === "table") {
        html.push(renderTabela(conteudo));
      } else if (NOMES_TEOREMA[nome]) {
        const numero = ++ctx.contadores.teorema;
        ctx.ultimoRotulavel = numero;
        registrarRotulo(ctx, argumentoDe(texto, "label"), numero);
        const corpo = texto.replace(/\\label\{[^}]*\}/g, "");
        html.push('<div class="theorem"><span class="th-head">' + NOMES_TEOREMA[nome] +
          " " + numero + (opcional ? " (" + renderInline(opcional, ctx) + ")" : "") +
          '.</span> <span class="th-body">' +
          renderInline(corpo.replace(/\n/g, " ").trim(), ctx) + "</span></div>");
      } else if (nome === "proof") {
        html.push('<div class="proof"><span class="th-head">Demonstração.</span> ' +
          renderInline(texto.replace(/\n/g, " ").trim(), ctx) +
          '<span class="qed">□</span></div>');
      } else if (nome === "quote" || nome === "quotation") {
        html.push("<blockquote>" + paragrafosDe(texto) + "</blockquote>");
      } else if (nome === "center") {
        html.push('<div style="text-align:center">' + paragrafosDe(texto) + "</div>");
      } else if (nome === "verbatim" || nome === "lstlisting") {
        html.push('<div class="verbatim">' +
          escHtml(conteudo.map(function (l) { return l.texto; }).join("\n")) + "</div>");
      } else if (nome === "thebibliography") {
        const itens = texto.split(/\\bibitem(?:\[[^\]]*\])?\{[^}]*\}/).slice(1);
        html.push('<h2>Referências</h2><div class="references">' +
          itens.map(function (item, idx) {
            return '<p class="ref-item">[' + (idx + 1) + "] " +
              renderInline(item.replace(/\n/g, " ").trim(), ctx) + "</p>";
          }).join("") + "</div>");
      } else {
        /* Degradação graciosa: ambiente desconhecido não quebra a folha */
        html.push('<div class="unknown-env"><span class="env-name">\\begin{' + escHtml(nome) +
          "}</span> — ambiente não renderizado no preview instantâneo; " +
          "use o PDF Real para fidelidade total." +
          paragrafosDe(texto) + "</div>");
      }
      continue;
    }
    if (/^\\end\{/.test(limpa)) { i++; continue; }

    /* Parágrafo comum: junta linhas até a próxima linha em branco/bloco */
    const buf = [semComentario(linha.texto).trim()];
    i++;
    while (i < linhas.length) {
      const prox = limpaDe(linhas[i]);
      if (!prox || ehInicioBloco(prox)) break;
      ctx.caracteres += linhas[i].texto.length;
      buf.push(semComentario(linhas[i].texto).trim());
      i++;
    }
    html.push("<p>" + renderInline(buf.join(" "), ctx) + "</p>");
  }
  return html.join("\n");
}

/* Renderiza a folha inteira a partir do arquivo principal, em duas
   passagens: a primeira coleta \label e seções; a segunda resolve
   \ref/\eqref e o \tableofcontents. */
function renderFolha() {
  const principal = arquivoPrincipal();
  if (!principal) return { html: "<p><em>Projeto vazio.</em></p>", secoes: [] };
  const expandido = expandirComOrigem(principal, 0, [principal.id]);
  const meta = {
    titulo: argumentoDe(principal.conteudo, "title"),
    autor: argumentoDe(principal.conteudo, "author"),
    data: argumentoDe(principal.conteudo, "date"),
  };
  /* Corpo entre \begin{document} e \end{document} (se houver) */
  let inicio = 0, fim = expandido.length;
  expandido.forEach(function (l, idx) {
    const limpa = semComentario(l.texto).trim();
    if (/^\\begin\{document\}/.test(limpa)) inicio = idx + 1;
    if (/^\\end\{document\}/.test(limpa)) fim = idx;
  });
  const corpo = expandido.slice(inicio, fim);
  const bib = lerBib();
  const ordem = ordemDasCitacoes(corpo);

  const ctx1 = novoContexto({}, bib, ordem, null);
  renderCorpo(corpo, ctx1, meta);
  const ctx2 = novoContexto(ctx1.rotulosNovos, bib, ordem, ctx1.secoes);
  let html = renderCorpo(corpo, ctx2, meta);
  if (ctx2.notas.length) {
    html += '<div class="footnotes">' + ctx2.notas.map(function (nota, idx) {
      return "<p>" + (idx + 1) + ". " + nota + "</p>";
    }).join("") + "</div>";
  }
  html += '<div class="page-num">1</div>';
  return { html: html, secoes: ctx2.secoes };
}

let timerPreview = null;
function atualizarPreview() {
  clearTimeout(timerPreview);
  timerPreview = setTimeout(function () {
    const resultado = renderFolha();
    sheetEl.innerHTML = resultado.html;
    estado._secoes = resultado.secoes;
    if (estado.tocOpen) renderToc();
  }, 160);
}
function atualizarPreviewAgora() {
  clearTimeout(timerPreview);
  const resultado = renderFolha();
  sheetEl.innerHTML = resultado.html;
  estado._secoes = resultado.secoes;
  if (estado.tocOpen) renderToc();
}
</script>

<script>
"use strict";
/* ==========================================================================
   5. JS — EDITOR: destaque de sintaxe, abas, estatísticas e rolagem
   ========================================================================== */

/* Destaque de sintaxe linha a linha, desenhado na camada sob o textarea.
   Comandos em índigo, ambientes em âmbar, matemática em roxo, comentários
   em cinza itálico e argumentos de \cite/\ref em azul. */
function destacarSintaxe(codigo, tipo) {
  return String(codigo).split("\n").map(function (linha) {
    /* Separa o comentário % do código */
    let codigoLinha = linha, comentario = "";
    for (let i = 0; i < linha.length; i++) {
      if (linha[i] === "%" && linha[i - 1] !== "\\") {
        codigoLinha = linha.slice(0, i);
        comentario = linha.slice(i);
        break;
      }
    }
    let t = escHtml(codigoLinha);
    const guardados = [];
    /* Marcador sem dígitos, para o destaque de números não pegá-lo */
    const guardar = function (html) {
      guardados.push(html);
      let n = guardados.length - 1, letras = "";
      do { letras = String.fromCharCode(97 + (n % 26)) + letras; n = Math.floor(n / 26) - 1; } while (n >= 0);
      return "\u0001" + letras + "\u0002";
    };
    if (tipo === "bib") {
      t = t.replace(/@(\w+)(\s*\{)([^,\s]+)/g, function (_, tipoEntrada, chave, nome) {
        return guardar('<span class="syn-env">@' + tipoEntrada + "</span>" + chave +
          '<span class="syn-arg">' + nome + "</span>");
      });
      t = t.replace(/^(\s*)(\w+)(\s*=)/, function (_, espaco, campo, igual) {
        return espaco + guardar('<span class="syn-cmd">' + campo + "</span>") + igual;
      });
      t = t.replace(/\{([^{}]*)\}/g, function (_, valor) {
        return "{" + guardar('<span class="syn-math">' + valor + "</span>") + "}";
      });
    } else {
      /* Matemática inline e em bloco */
      t = t.replace(/\$[^$\n]+\$/g, function (m) {
        return guardar('<span class="syn-math">' + m + "</span>");
      });
      t = t.replace(/\\\[|\\\]/g, function (m) {
        return guardar('<span class="syn-math">' + m + "</span>");
      });
      /* Ambientes \begin{...} / \end{...} */
      t = t.replace(/\\(begin|end)\{([^}]*)\}/g, function (_, comando, ambiente) {
        return guardar('<span class="syn-env">\\' + comando + "{" + ambiente + "}</span>");
      });
      /* Comandos com argumento em destaque (\cite, \ref, \label, \input...) */
      t = t.replace(/\\(cite\w*|ref|eqref|label|input|include|includegraphics|bibliography)(\[[^\]]*\])?\{([^}]*)\}/g,
        function (_, comando, opcional, argumento) {
          return guardar('<span class="syn-cmd">\\' + comando + "</span>" +
            (opcional ? '<span class="syn-arg">' + opcional + "</span>" : "") +
            '{<span class="syn-arg">' + argumento + "</span>}");
        });
      /* Demais comandos */
      t = t.replace(/\\[a-zA-Z@]+\*?/g, function (m) {
        return guardar('<span class="syn-cmd">' + m + "</span>");
      });
      t = t.replace(/\\\\/g, function () {
        return guardar('<span class="syn-cmd">\\\\</span>');
      });
      /* Argumentos opcionais [ ... ] */
      t = t.replace(/\[[^\]\n]*\]/g, function (m) {
        return guardar('<span class="syn-arg">' + m + "</span>");
      });
    }
    /* Números e chaves restantes */
    t = t.replace(/\b\d+(?:[.,]\d+)?\b/g, '<span class="syn-num">$&</span>');
    t = t.replace(/([{}])/g, '<span class="syn-brace">$1</span>');
    t = t.replace(/\u0001([a-z]+)\u0002/g, function (_, letras) {
      let n = 0;
      for (let i = 0; i < letras.length; i++) n = n * 26 + (letras.charCodeAt(i) - 96);
      return guardados[n - 1];
    });
    if (comentario) t += '<span class="syn-comment">' + escHtml(comentario) + "</span>";
    return t;
  }).join("\n") + "\n"; /* \n final: mantém a altura igual à do textarea */
}

function atualizarEditor() {
  const arq = arquivoAtivo();
  highlightEl.innerHTML = destacarSintaxe(editorEl.value, arq ? arq.tipo : "tex");
  const totalLinhas = editorEl.value.split("\n").length;
  let numeros = "";
  for (let n = 1; n <= totalLinhas; n++) numeros += n + "\n";
  gutterEl.textContent = numeros;
  sincronizarCamadas();
  atualizarStats();
}
function sincronizarCamadas() {
  highlightEl.scrollTop = editorEl.scrollTop;
  highlightEl.scrollLeft = editorEl.scrollLeft;
  gutterEl.scrollTop = editorEl.scrollTop;
}

/* Barra de status: Ln/Col, linhas, palavras, motor ativo, salvo */
let timerSalvar = null;
function atualizarStats() {
  const texto = editorEl.value;
  const ateCursor = texto.slice(0, editorEl.selectionStart || 0);
  const ln = ateCursor.split("\n").length;
  const col = ateCursor.length - ateCursor.lastIndexOf("\n");
  const totalLinhas = texto.split("\n").length;
  const palavras = (texto.replace(/\\[a-zA-Z@]+\*?/g, " ").trim().match(/\S+/g) || []).length;
  statsEl.textContent = "Ln " + ln + ", Col " + col + " · " + totalLinhas + " linhas · " +
    palavras + " palavras";
}
function marcarEditando() {
  saveEl.textContent = "Editando…";
  saveEl.classList.add("dirty");
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(function () {
    saveEl.textContent = "Salvo";
    saveEl.classList.remove("dirty");
  }, 700);
}

/* ---- Abas dos arquivos abertos ---- */
function renderAbas() {
  const barra = $("file-tabs");
  barra.innerHTML = estado.abertos.map(function (id) {
    const arq = arquivoPorId(id);
    if (!arq) return "";
    const ativo = id === estado.ativoId;
    const principal = id === estado.principalId;
    return '<div class="file-tab' + (ativo ? " active" : "") + '" role="tab" tabindex="0"' +
      ' aria-selected="' + ativo + '" data-tab="' + id + '"' +
      ' title="' + escHtml(caminhoDe(arq)) + (principal ? " — arquivo principal" : "") + '">' +
      '<span class="dot ' + arq.tipo + '"></span>' +
      (principal ? '<span class="star" aria-hidden="true">★</span>' : "") +
      '<span class="tab-name">' + escHtml(arq.nome) + "</span>" +
      '<button type="button" class="tab-close" data-fechar="' + id +
      '" title="Fechar aba" aria-label="Fechar ' + escHtml(arq.nome) + '">✕</button></div>';
  }).join("") +
    '<span class="tabs-hint"><span class="star">★</span> arquivo principal</span>';
  barra.querySelectorAll("[data-tab]").forEach(function (aba) {
    const id = Number(aba.dataset.tab);
    aba.addEventListener("click", function () { abrirArquivo(id); });
    aba.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrirArquivo(id); }
    });
  });
  barra.querySelectorAll("[data-fechar]").forEach(function (btn) {
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      fecharAba(Number(btn.dataset.fechar));
    });
  });
}
function fecharAba(id) {
  const pos = estado.abertos.indexOf(id);
  if (pos < 0) return;
  estado.abertos.splice(pos, 1);
  if (!estado.abertos.length) {
    abrirArquivo(estado.principalId);
    return;
  }
  if (estado.ativoId === id) {
    abrirArquivo(estado.abertos[Math.min(pos, estado.abertos.length - 1)]);
  } else {
    renderAbas();
  }
}

/* Trocar de arquivo (abas, gerenciador, sumário, diagnóstico) */
function abrirArquivo(id, linha) {
  const arq = arquivoPorId(id);
  if (!arq) return;
  if (estado.abertos.indexOf(id) < 0) estado.abertos.push(id);
  estado.ativoId = id;
  if (arq.tipo === "img") {
    /* Figura não é editável como texto: mostra como usá-la no .tex */
    editorEl.readOnly = true;
    editorEl.value =
      "% Arquivo de imagem do projeto\n" +
      "% Caminho: " + caminhoDe(arq) + "\n%\n" +
      "% Para incluí-la no documento:\n" +
      "% \\includegraphics[width=0.82\\textwidth]{" + caminhoDe(arq) + "}\n";
  } else {
    editorEl.readOnly = false;
    editorEl.value = arq.conteudo;
  }
  editorEl.scrollTop = 0;
  renderAbas();
  atualizarEditor();
  atualizarPreview();
  if (typeof explorador !== "undefined" && explorador.aberto) renderExplorador();
  if (linha) irParaLinha(id, linha, true);
  else { editorEl.setSelectionRange(0, 0); atualizarStats(); }
}
function irParaLinha(id, linha, jaAberto) {
  if (!jaAberto || estado.ativoId !== id) { abrirArquivo(id, linha); return; }
  const linhas = editorEl.value.split("\n");
  const alvo = Math.max(1, Math.min(linha, linhas.length));
  let pos = 0;
  for (let n = 0; n < alvo - 1; n++) pos += linhas[n].length + 1;
  editorEl.focus();
  editorEl.setSelectionRange(pos, pos + (linhas[alvo - 1] || "").length);
  const alturaLinha = 13 * 1.65;
  editorEl.scrollTop = Math.max(0, (alvo - 1) * alturaLinha - 60);
  sincronizarCamadas();
  atualizarStats();
}

editorEl.addEventListener("input", function () {
  const arq = arquivoAtivo();
  if (!arq || arq.tipo === "img") return;
  arq.conteudo = editorEl.value;
  atualizarEditor();
  atualizarPreview();
  marcarEditando();
});
["keyup", "click", "select"].forEach(function (ev) {
  editorEl.addEventListener(ev, atualizarStats);
});

/* Rolagem sincronizada editor <-> folha (proporcional) */
let rolando = false;
function sincronizarRolagem(origem, destino) {
  if (!estado.syncScroll || rolando) return;
  const maxO = origem.scrollHeight - origem.clientHeight;
  const maxD = destino.scrollHeight - destino.clientHeight;
  if (maxO <= 0 || maxD <= 0) return;
  rolando = true;
  destino.scrollTop = (origem.scrollTop / maxO) * maxD;
  requestAnimationFrame(function () { rolando = false; });
}
editorEl.addEventListener("scroll", function () {
  sincronizarCamadas();
  sincronizarRolagem(editorEl, paperScrollEl);
});
paperScrollEl.addEventListener("scroll", function () {
  sincronizarRolagem(paperScrollEl, editorEl);
});

/* Atalhos do editor: Ctrl+B/I/M/F/S, Ctrl+Enter compila, Tab indenta */
editorEl.addEventListener("keydown", function (ev) {
  const mod = ev.ctrlKey || ev.metaKey;
  if (mod && ev.key === "Enter") { ev.preventDefault(); compilar(); }
  else if (mod && ev.key.toLowerCase() === "b") { ev.preventDefault(); envolverSelecao("\\textbf{", "}", "negrito"); }
  else if (mod && ev.key.toLowerCase() === "i") { ev.preventDefault(); envolverSelecao("\\textit{", "}", "itálico"); }
  else if (mod && ev.key.toLowerCase() === "m") { ev.preventDefault(); envolverSelecao("$", "$", "x^2"); }
  else if (mod && ev.key.toLowerCase() === "f") { ev.preventDefault(); alternarFind(true); }
  else if (mod && ev.key.toLowerCase() === "s") {
    ev.preventDefault();
    saveEl.textContent = "Salvo"; saveEl.classList.remove("dirty");
    mostrarToast("Projeto salvo");
  }
  else if (ev.key === "Tab") {
    ev.preventDefault();
    if (ev.shiftKey) desindentarLinhas(); else indentarLinhas();
  }
});

/* ==========================================================================
   6. JS — AÇÕES: inserção, menus, modos, configurações
   ========================================================================== */

/* Insere texto no cursor, mantendo o foco e atualizando tudo */
function inserirNoCursor(texto, selecionar) {
  const arq = arquivoAtivo();
  if (!arq || arq.tipo === "img") { mostrarToast("Abra um arquivo .tex para inserir código"); return; }
  const ini = editorEl.selectionStart, fim = editorEl.selectionEnd;
  editorEl.setRangeText(texto, ini, fim, "end");
  if (selecionar) editorEl.setSelectionRange(ini + selecionar[0], ini + selecionar[1]);
  editorEl.focus();
  arq.conteudo = editorEl.value;
  atualizarEditor(); atualizarPreview(); marcarEditando();
}
/* Envolve a seleção (\textbf, \textit, $...$) */
function envolverSelecao(antes, depois, exemplo) {
  const ini = editorEl.selectionStart, fim = editorEl.selectionEnd;
  const sel = editorEl.value.slice(ini, fim) || exemplo;
  inserirNoCursor(antes + sel + depois, [antes.length, antes.length + sel.length]);
}
function indentarLinhas() {
  const valor = editorEl.value;
  const ini = valor.lastIndexOf("\n", editorEl.selectionStart - 1) + 1;
  let fim = valor.indexOf("\n", editorEl.selectionEnd);
  if (fim === -1) fim = valor.length;
  const novo = valor.slice(ini, fim).split("\n").map(function (l) { return "  " + l; }).join("\n");
  editorEl.setRangeText(novo, ini, fim, "end"); editorEl.focus();
  arquivoAtivo().conteudo = editorEl.value;
  atualizarEditor(); atualizarPreview(); marcarEditando();
}
function desindentarLinhas() {
  const valor = editorEl.value;
  const ini = valor.lastIndexOf("\n", editorEl.selectionStart - 1) + 1;
  let fim = valor.indexOf("\n", editorEl.selectionEnd);
  if (fim === -1) fim = valor.length;
  const novo = valor.slice(ini, fim).split("\n").map(function (l) { return l.replace(/^ {1,2}/, ""); }).join("\n");
  editorEl.setRangeText(novo, ini, fim, "end"); editorEl.focus();
  arquivoAtivo().conteudo = editorEl.value;
  atualizarEditor(); atualizarPreview(); marcarEditando();
}

/* Botões da barra de inserção LaTeX */
const acoesInsercao = {
  section: function () { inserirNoCursor("\n\\section{Título da seção}\n\\label{sec:rotulo}\n\n", [10, 25]); },
  subsection: function () { inserirNoCursor("\n\\subsection{Título da subseção}\n\n", [13, 31]); },
  bold: function () { envolverSelecao("\\textbf{", "}", "negrito"); },
  italic: function () { envolverSelecao("\\textit{", "}", "itálico"); },
  math: function () { envolverSelecao("$", "$", "x^2"); },
  equation: function () {
    inserirNoCursor("\n\\begin{equation}\n  E = mc^2\n  \\label{eq:rotulo}\n\\end{equation}\n", [19, 27]);
  },
  figure: function () {
    inserirNoCursor(
      "\n\\begin{figure}[htbp]\n  \\centering\n" +
      "  \\includegraphics[width=0.82\\textwidth]{figuras/grafico-rc.png}\n" +
      "  \\caption{Legenda da figura.}\n  \\label{fig:rotulo}\n\\end{figure}\n",
      [103, 121]);
  },
  table: function () {
    inserirNoCursor(
      "\n\\begin{table}[htbp]\n  \\centering\n  \\caption{Legenda da tabela.}\n" +
      "  \\label{tab:rotulo}\n  \\begin{tabular}{lcc}\n    \\toprule\n" +
      "    Grandeza & Símbolo & Valor \\\\\n    \\midrule\n" +
      "    Resistência & $R$ & $1{,}6\\,\\mathrm{k\\Omega}$ \\\\\n" +
      "    \\bottomrule\n  \\end{tabular}\n\\end{table}\n",
      [45, 63]);
  },
  itemize: function () {
    inserirNoCursor("\n\\begin{itemize}\n  \\item Primeiro item;\n  \\item Segundo item.\n\\end{itemize}\n", [24, 37]);
  },
  enumerate: function () {
    inserirNoCursor("\n\\begin{enumerate}\n  \\item Primeiro passo;\n  \\item Segundo passo.\n\\end{enumerate}\n", [26, 40]);
  },
  cite: function () { inserirNoCursor("\\cite{chave}", [6, 11]); },
  ref: function () { inserirNoCursor("\\ref{sec:rotulo}", [5, 15]); },
  theorem: function () {
    inserirNoCursor("\n\\begin{theorem}\n  Enunciado do teorema.\n\\end{theorem}\n", [18, 39]);
  },
  proof: function () {
    inserirNoCursor("\n\\begin{proof}\n  Demonstração do resultado.\n\\end{proof}\n", [16, 42]);
  },
};
$("format-bar").addEventListener("mousedown", function (ev) { ev.preventDefault(); });
$("format-bar").addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-ins]");
  if (btn && acoesInsercao[btn.dataset.ins]) acoesInsercao[btn.dataset.ins]();
});

/* Modos de visualização: Editor / Dividido / Preview */
function aplicarViewMode() {
  const modo = estado.viewMode;
  $("editor-pane").classList.toggle("hidden", modo === "preview");
  $("preview-pane").classList.toggle("hidden", modo === "editor");
  $("resizer").classList.toggle("hidden", modo !== "split");
  document.querySelectorAll("[data-view]").forEach(function (b) {
    const ativo = b.dataset.view === modo;
    b.classList.toggle("active", ativo);
    b.setAttribute("aria-pressed", String(ativo));
  });
  const nomesModo = { editor: "Editor", split: "Dividido", preview: "Preview" };
  $("view-seg").title = "Modo de visualização: " + nomesModo[modo];
  aplicarSplit();
}
function aplicarSplit() {
  if (estado.viewMode === "split" && window.innerWidth > 900) {
    $("editor-pane").style.flex = "0 0 " + estado.splitPct + "%";
    $("preview-pane").style.flex = "1 1 0";
  } else {
    $("editor-pane").style.flex = "";
    $("preview-pane").style.flex = "";
  }
}
/* Abinhas meio escondidas sob o nome do projeto: hover revela uma por vez
   (CSS); no toque, o primeiro toque revela e o segundo escolhe o modo. */
let ultimoPonteiro = "mouse";
$("view-dock").addEventListener("pointerdown", function (ev) {
  ultimoPonteiro = ev.pointerType || "mouse";
});
document.querySelectorAll("[data-view]").forEach(function (b) {
  b.addEventListener("click", function (ev) {
    const toque = ev.detail !== 0 &&
      (ultimoPonteiro === "touch" || ultimoPonteiro === "pen");
    if (toque && !b.classList.contains("revealed")) {
      document.querySelectorAll("[data-view]").forEach(function (o) {
        o.classList.remove("revealed", "closed");
      });
      b.classList.add("revealed");
      return;
    }
    estado.viewMode = b.dataset.view; aplicarViewMode();
    if (toque) {
      b.classList.remove("revealed");
      b.classList.add("closed");
    }
  });
});
window.addEventListener("resize", aplicarSplit);
(function () {
  const dock = $("view-dock");
  function recolher() {
    dock.querySelectorAll("[data-view]").forEach(function (b) {
      b.classList.remove("revealed", "closed");
    });
  }
  dock.addEventListener("mouseleave", recolher);
  document.addEventListener("pointerdown", function (ev) {
    if (!dock.contains(ev.target)) recolher();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key !== "Escape") return;
    recolher();
    if (dock.contains(document.activeElement)) document.activeElement.blur();
  });
})();

/* Divisor arrastável entre editor e folha */
(function () {
  const resizer = $("resizer");
  let arrastando = false;
  resizer.addEventListener("pointerdown", function (ev) {
    arrastando = true; resizer.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  resizer.addEventListener("pointermove", function (ev) {
    if (!arrastando) return;
    const caixa = $("split").getBoundingClientRect();
    const pct = ((ev.clientX - caixa.left) / caixa.width) * 100;
    estado.splitPct = Math.min(80, Math.max(20, pct));
    aplicarSplit();
  });
  resizer.addEventListener("pointerup", function () { arrastando = false; });
  resizer.addEventListener("dblclick", function () { estado.splitPct = 50; aplicarSplit(); });
})();

/* Interruptores do menu de configurações */
function sincronizarConfig() {
  const itens = [
    ["btn-insertbar", estado.insertBarOpen],
    ["btn-wrap", estado.wordWrap],
    ["btn-sync", estado.syncScroll],
    ["btn-paperlight", estado.paperLight],
  ];
  itens.forEach(function (par) {
    const item = $(par[0]);
    item.classList.toggle("on", par[1]);
    item.setAttribute("aria-checked", String(par[1]));
  });
  $("format-bar").classList.toggle("hidden", !estado.insertBarOpen);
  $("editor-wrap").classList.toggle("wrapped", estado.wordWrap);
  sheetEl.classList.toggle("dark", !estado.paperLight);
}
$("btn-insertbar").addEventListener("click", function () {
  estado.insertBarOpen = !estado.insertBarOpen;
  sincronizarConfig();
});
$("btn-wrap").addEventListener("click", function () {
  estado.wordWrap = !estado.wordWrap;
  sincronizarConfig();
  sincronizarCamadas();
});
$("btn-sync").addEventListener("click", function () {
  estado.syncScroll = !estado.syncScroll;
  sincronizarConfig();
});
$("btn-paperlight").addEventListener("click", function () {
  estado.paperLight = !estado.paperLight;
  sincronizarConfig();
});

/* Localizar e substituir no arquivo ativo */
let ocorrencias = [], ocorrenciaAtual = -1;
function alternarFind(abrir) {
  const barra = $("find-bar");
  const abrirAgora = abrir !== undefined ? abrir : !barra.classList.contains("open");
  barra.classList.toggle("open", abrirAgora);
  if (abrirAgora) { $("find-input").focus(); $("find-input").select(); atualizarOcorrencias(); }
}
$("btn-find").addEventListener("click", function () {
  $("menu-config").classList.remove("open");
  $("btn-config").setAttribute("aria-expanded", "false");
  alternarFind();
});
$("find-close").addEventListener("click", function () { alternarFind(false); editorEl.focus(); });
function atualizarOcorrencias() {
  const q = $("find-input").value;
  ocorrencias = [];
  if (q) {
    const texto = editorEl.value.toLowerCase(), busca = q.toLowerCase();
    let pos = texto.indexOf(busca);
    while (pos !== -1) { ocorrencias.push(pos); pos = texto.indexOf(busca, pos + Math.max(1, busca.length)); }
  }
  ocorrenciaAtual = ocorrencias.length ? 0 : -1;
  mostrarOcorrencia();
}
function mostrarOcorrencia() {
  $("find-count").textContent = (ocorrenciaAtual + 1) + "/" + ocorrencias.length;
  if (ocorrenciaAtual >= 0) {
    const q = $("find-input").value;
    editorEl.setSelectionRange(ocorrencias[ocorrenciaAtual], ocorrencias[ocorrenciaAtual] + q.length);
    atualizarStats();
  }
}
function passoFind(dir) {
  if (!ocorrencias.length) return;
  ocorrenciaAtual = (ocorrenciaAtual + dir + ocorrencias.length) % ocorrencias.length;
  mostrarOcorrencia();
}
$("find-input").addEventListener("input", atualizarOcorrencias);
$("find-input").addEventListener("keydown", function (ev) {
  if (ev.key === "Enter") { ev.preventDefault(); passoFind(ev.shiftKey ? -1 : 1); }
  if (ev.key === "Escape") alternarFind(false);
});
$("find-prev").addEventListener("click", function () { passoFind(-1); });
$("find-next").addEventListener("click", function () { passoFind(1); });
function aplicarSubstituicao() {
  const arq = arquivoAtivo();
  if (arq && arq.tipo !== "img") arq.conteudo = editorEl.value;
  atualizarEditor(); atualizarPreview(); marcarEditando(); atualizarOcorrencias();
}
$("btn-replace").addEventListener("click", function () {
  if (ocorrenciaAtual < 0) return;
  const q = $("find-input").value, r = $("replace-input").value;
  editorEl.setRangeText(r, ocorrencias[ocorrenciaAtual], ocorrencias[ocorrenciaAtual] + q.length, "end");
  aplicarSubstituicao();
});
$("btn-replace-all").addEventListener("click", function () {
  const q = $("find-input").value;
  if (!q) return;
  editorEl.value = editorEl.value.split(q).join($("replace-input").value);
  aplicarSubstituicao();
});

/* Sumário (outline) a partir das seções do documento, com selos de
   numeração (1, 1.1, 1.1.1) — clique salta para a linha no arquivo. */
function renderToc() {
  const lista = $("toc-list");
  const secoes = estado._secoes || [];
  if (!secoes.length) {
    lista.innerHTML = '<p class="toc-empty">Nenhuma seção ainda. ' +
      'Use <span style="font-family:\'JetBrains Mono\',monospace">\\section{...}</span> ' +
      "no arquivo principal ou nos capítulos incluídos.</p>";
    return;
  }
  lista.innerHTML = secoes.map(function (s, idx) {
    const arq = arquivoPorId(s.arquivoId);
    const selo = s.numero || "§";
    return '<button type="button" class="toc-item lvl' + s.nivel + '" data-toc="' + idx +
      '" title="' + escHtml(s.comando + " — " + s.texto) +
      '" aria-label="Seção ' + escHtml(selo + " " + s.texto) + '">' +
      '<span class="toc-badge" aria-hidden="true">' + escHtml(selo) + "</span>" +
      '<span class="toc-label">' + escHtml(s.texto) + "</span>" +
      (arq && arq.id !== estado.principalId
        ? '<span class="toc-file">' + escHtml(arq.nome) + "</span>" : "") +
      "</button>";
  }).join("");
  lista.querySelectorAll("[data-toc]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const alvo = secoes[Number(btn.dataset.toc)];
      if (estado.viewMode === "preview") { estado.viewMode = "split"; aplicarViewMode(); }
      irParaLinha(alvo.arquivoId, alvo.linha);
      if (window.innerWidth <= 900) alternarToc(false);
    });
  });
}
function alternarToc(abrir) {
  estado.tocOpen = abrir !== undefined ? abrir : !estado.tocOpen;
  $("toc").classList.toggle("open", estado.tocOpen);
  $("btn-toc").classList.toggle("on", estado.tocOpen);
  if (estado.tocOpen) { atualizarPreviewAgora(); renderToc(); }
}
$("btn-toc").addEventListener("click", function () { alternarToc(); });
$("toc-close").addEventListener("click", function () { alternarToc(false); });

/* Menus suspensos: abrir/fechar e fechar ao clicar fora */
function ligarMenu(btnId, menuId) {
  const btn = $(btnId), menu = $(menuId);
  btn.addEventListener("click", function (ev) {
    ev.stopPropagation();
    const abrir = !menu.classList.contains("open");
    document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
    document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
      b.setAttribute("aria-expanded", "false");
    });
    menu.classList.toggle("open", abrir);
    btn.setAttribute("aria-expanded", String(abrir));
  });
  menu.addEventListener("click", function (ev) { ev.stopPropagation(); });
}
ligarMenu("btn-export", "menu-export");
ligarMenu("btn-config", "menu-config");
document.addEventListener("click", function () {
  document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
  document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
    b.setAttribute("aria-expanded", "false");
  });
});
document.addEventListener("keydown", function (ev) {
  if (ev.key !== "Escape") return;
  document.querySelectorAll(".menu.open").forEach(function (m) { m.classList.remove("open"); });
  document.querySelectorAll("[aria-haspopup='menu']").forEach(function (b) {
    b.setAttribute("aria-expanded", "false");
  });
});

/* Nome do projeto (centro da barra) */
$("title-input").addEventListener("input", function () {
  estado.projeto = this.value || "Sem título";
  $("files-proj").textContent = estado.projeto;
  if (typeof explorador !== "undefined" && explorador.aberto) renderExplorador();
});

/* Aviso rápido (toast) */
let timerToast = null;
function mostrarToast(msg) {
  const toast = $("toast");
  toast.textContent = msg;
  toast.classList.add("show");
  clearTimeout(timerToast);
  timerToast = setTimeout(function () { toast.classList.remove("show"); }, 2400);
}
</script>

<script>
"use strict";
/* ==========================================================================
   6. JS — AÇÕES (cont.): motor de preview, compilação, log e exportação
   ========================================================================== */

/* ---- Seletor de motor e estado da bridge ---- */
function atualizarBridge() {
  const caixa = $("bridge-status"), texto = $("bridge-text");
  caixa.classList.remove("off", "on", "busy");
  if (estado.motor === "instant") {
    texto.textContent = "Offline · sem bridge";
  } else if (estado.bridge === "busy") {
    caixa.classList.add("busy");
    texto.textContent = "Bridge: conectando…";
  } else if (estado.bridge === "on") {
    caixa.classList.add("on");
    texto.textContent = "Bridge: conectada (pdflatex)";
  } else {
    caixa.classList.add("off");
    texto.textContent = "Bridge: não conectada";
  }
}
function definirMotor(motor) {
  estado.motor = motor;
  document.querySelectorAll("[data-motor]").forEach(function (b) {
    const ativo = b.dataset.motor === motor;
    b.classList.toggle("active", ativo);
    b.setAttribute("aria-pressed", String(ativo));
  });
  /* No protótipo a bridge nunca está rodando: o PDF Real mostra o aviso
     sobre a folha e a folha continua sendo o preview instantâneo. */
  $("bridge-notice").classList.toggle("open", motor === "pdf");
  atualizarBridge();
  atualizarStats();
}
document.querySelectorAll("[data-motor]").forEach(function (b) {
  b.addEventListener("click", function () { definirMotor(b.dataset.motor); });
});
$("notice-instant").addEventListener("click", function () { definirMotor("instant"); });
$("notice-log").addEventListener("click", function () {
  if (!estado._log) compilar();
  else abrirLog(true);
});

/* ---- Análise do projeto: diagnósticos reais do código atual ---- */
function analisarProjeto() {
  const diagnosticos = [];
  const bib = lerBib();
  const rotulos = {};   /* label -> [{ arquivoId, linha }] */
  const figurasUsadas = {};
  const texArquivos = estado.arquivos.filter(function (a) { return a.tipo === "tex"; });

  texArquivos.forEach(function (arq) {
    String(arq.conteudo || "").split("\n").forEach(function (linhaBruta, idx) {
      const linha = semComentario(linhaBruta);
      let m;
      const reLabel = /\\label\{([^}]*)\}/g;
      while ((m = reLabel.exec(linha)) !== null) {
        (rotulos[m[1].trim()] = rotulos[m[1].trim()] || [])
          .push({ arquivoId: arq.id, linha: idx + 1 });
      }
      const reFig = /\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}/g;
      while ((m = reFig.exec(linha)) !== null) {
        figurasUsadas[m[1].trim().split("/").pop()] = true;
      }
    });
  });

  texArquivos.forEach(function (arq) {
    const pilhaAmbientes = [];
    String(arq.conteudo || "").split("\n").forEach(function (linhaBruta, idx) {
      const nLinha = idx + 1;
      const linha = semComentario(linhaBruta);
      let m;
      const reCite = /\\cite\w*(?:\[[^\]]*\])?\{([^}]*)\}/g;
      while ((m = reCite.exec(linha)) !== null) {
        m[1].split(",").forEach(function (chave) {
          chave = chave.trim();
          if (chave && !bib[chave]) {
            diagnosticos.push({ sev: "erro", arquivoId: arq.id, linha: nLinha,
              msg: "Citação indefinida: \\cite{" + chave + "} não existe no .bib" });
          }
        });
      }
      const reRef = /\\(?:ref|eqref)\{([^}]*)\}/g;
      while ((m = reRef.exec(linha)) !== null) {
        if (!rotulos[m[1].trim()]) {
          diagnosticos.push({ sev: "aviso", arquivoId: arq.id, linha: nLinha,
            msg: "Referência indefinida: \\ref{" + m[1].trim() + "} sem \\label correspondente" });
        }
      }
      const reInput = /\\(?:input|include)\{([^}]*)\}/g;
      while ((m = reInput.exec(linha)) !== null) {
        if (!arquivoPorCaminho(m[1])) {
          diagnosticos.push({ sev: "erro", arquivoId: arq.id, linha: nLinha,
            msg: "Arquivo não encontrado: \\input{" + m[1].trim() + "}" });
        }
      }
      const reFig = /\\includegraphics(?:\[[^\]]*\])?\{([^}]*)\}/g;
      while ((m = reFig.exec(linha)) !== null) {
        if (!arquivoPorCaminho(m[1])) {
          diagnosticos.push({ sev: "aviso", arquivoId: arq.id, linha: nLinha,
            msg: "Figura não encontrada no projeto: " + m[1].trim() });
        }
      }
      const reAmb = /\\(begin|end)\{([a-zA-Z]+)\*?\}/g;
      while ((m = reAmb.exec(linha)) !== null) {
        if (m[1] === "begin") {
          pilhaAmbientes.push({ nome: m[2], linha: nLinha });
        } else {
          const topo = pilhaAmbientes[pilhaAmbientes.length - 1];
          if (topo && topo.nome === m[2]) pilhaAmbientes.pop();
          else {
            diagnosticos.push({ sev: "erro", arquivoId: arq.id, linha: nLinha,
              msg: "\\end{" + m[2] + "} sem \\begin correspondente" });
          }
        }
      }
    });
    pilhaAmbientes.forEach(function (aberto) {
      diagnosticos.push({ sev: "erro", arquivoId: arq.id, linha: aberto.linha,
        msg: "Ambiente não fechado: \\begin{" + aberto.nome + "} sem \\end{" + aberto.nome + "}" });
    });
  });

  Object.keys(rotulos).forEach(function (rotulo) {
    if (rotulos[rotulo].length > 1) {
      const segundo = rotulos[rotulo][1];
      diagnosticos.push({ sev: "aviso", arquivoId: segundo.arquivoId, linha: segundo.linha,
        msg: "Rótulo duplicado: \\label{" + rotulo + "} definido mais de uma vez" });
    }
  });
  estado.arquivos.filter(function (a) { return a.tipo === "img"; }).forEach(function (arq) {
    if (!figurasUsadas[arq.nome]) {
      diagnosticos.push({ sev: "info", arquivoId: arq.id, linha: 1,
        msg: "Figura do projeto ainda não referenciada: " + caminhoDe(arq) });
    }
  });

  const ordemSev = { erro: 0, aviso: 1, info: 2 };
  diagnosticos.sort(function (a, b) {
    return ordemSev[a.sev] - ordemSev[b.sev] || a.linha - b.linha;
  });
  return diagnosticos;
}

/* ---- Gaveta de log ---- */
function abrirLog(abrir) {
  $("log-drawer").classList.toggle("open", abrir !== undefined ? abrir : true);
}
$("log-close").addEventListener("click", function () { abrirLog(false); });
function renderLog() {
  const log = estado._log || { linhas: [], diagnosticos: [] };
  const erros = log.diagnosticos.filter(function (d) { return d.sev === "erro"; }).length;
  const avisos = log.diagnosticos.filter(function (d) { return d.sev === "aviso"; }).length;
  $("log-summary").innerHTML =
    (erros ? '<span class="n-erro">' + erros + (erros === 1 ? " erro" : " erros") + "</span> · " : "") +
    (avisos ? '<span class="n-warn">' + avisos + (avisos === 1 ? " aviso" : " avisos") + "</span> · " : "") +
    (!erros && !avisos ? '<span class="n-ok">sem erros</span> · ' : "") +
    escHtml(log.resumo || "");
  $("log-body").innerHTML =
    log.linhas.map(function (l) {
      return '<div class="log-line' + (l.classe ? " " + l.classe : "") + '">' +
        escHtml(l.texto) + "</div>";
    }).join("") +
    log.diagnosticos.map(function (d, idx) {
      const arq = arquivoPorId(d.arquivoId);
      return '<button type="button" class="diag" data-diag="' + idx + '"' +
        ' title="Ir para ' + escHtml(arq ? caminhoDe(arq) : "") + ":" + d.linha + '">' +
        '<span class="sev ' + d.sev + '">' + d.sev + "</span>" +
        '<span class="where">' + escHtml(arq ? caminhoDe(arq) : "?") + ":" + d.linha + "</span>" +
        '<span class="msg">' + escHtml(d.msg) + "</span></button>";
    }).join("");
  $("log-body").querySelectorAll("[data-diag]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      const d = log.diagnosticos[Number(btn.dataset.diag)];
      if (estado.viewMode === "preview") { estado.viewMode = "split"; aplicarViewMode(); }
      irParaLinha(d.arquivoId, d.linha);
    });
  });
  const corpo = $("log-body");
  corpo.scrollTop = corpo.scrollHeight;
}

/* ---- Compilar (Ctrl+Enter ou botão) ----
   Instantâneo: re-renderiza a folha e analisa o projeto.
   PDF Real: simula a chamada à bridge local (que no protótipo não está
   rodando) e mostra o erro no log, com o aviso sobre a folha. */
let compilando = false;
function compilar() {
  if (compilando) return;
  const principal = arquivoPrincipal();
  const diagnosticos = analisarProjeto();
  abrirLog(true);

  if (estado.motor === "instant") {
    const t0 = performance.now();
    atualizarPreviewAgora();
    const ms = Math.max(1, Math.round(performance.now() - t0));
    estado._log = {
      linhas: [
        { texto: "$ latex-studio --instant " + caminhoDe(principal) + "  (parser offline, sem bridge)", classe: "cmd" },
        { texto: "Projeto " + estado.projeto + ": " + estado.arquivos.length +
          " arquivos · principal " + caminhoDe(principal) },
        { texto: "Folha A4 atualizada em " + ms + " ms." },
      ],
      diagnosticos: diagnosticos,
      resumo: "motor instantâneo · " + ms + " ms",
    };
    renderLog();
    mostrarToast("Preview atualizado");
    return;
  }

  compilando = true;
  estado.bridge = "busy";
  atualizarBridge();
  const btn = $("btn-compile");
  btn.disabled = true;
  estado._log = {
    linhas: [
      { texto: "$ POST http://127.0.0.1:8766/compile  { engine: \"pdflatex\", synctex: true }", classe: "cmd" },
      { texto: "Enviando " + estado.arquivos.length + " arquivos do projeto " + estado.projeto + "…" },
      { texto: "Tentando conectar à bridge local (server/latex_bridge.py)…" },
    ],
    diagnosticos: [],
    resumo: "compilando via bridge…",
  };
  renderLog();
  setTimeout(function () {
    compilando = false;
    btn.disabled = false;
    estado.bridge = "off";
    atualizarBridge();
    $("bridge-notice").classList.add("open");
    estado._log.linhas.push(
      { texto: "Falha: conexão recusada em 127.0.0.1:8766 — a bridge não está rodando." },
      { texto: "Inicie com:  python server/latex_bridge.py   e compile de novo." },
      { texto: "Enquanto isso, o preview instantâneo offline continua disponível." }
    );
    estado._log.diagnosticos = [{
      sev: "erro", arquivoId: principal.id, linha: 1,
      msg: "Bridge local não conectada: PDF real indisponível (inicie server/latex_bridge.py)",
    }].concat(diagnosticos);
    estado._log.resumo = "PDF real · bridge offline";
    renderLog();
    mostrarToast("Bridge não conectada — veja o log");
  }, 900);
}
$("btn-compile").addEventListener("click", compilar);

/* ---- Exportação: .tex, .zip do projeto, .html, PDF ---- */
function baixar(nome, conteudo, tipo) {
  const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome; a.click();
  setTimeout(function () { URL.revokeObjectURL(url); }, 800);
}
function copiarTexto(texto, msg) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(texto).then(
      function () { mostrarToast(msg); },
      function () { mostrarToast("Não foi possível copiar"); });
  } else {
    const ta = document.createElement("textarea");
    ta.value = texto; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); mostrarToast(msg); }
    catch (e) { mostrarToast("Não foi possível copiar"); }
    ta.remove();
  }
}
function htmlStandalone() {
  const resultado = renderFolha();
  return "<!doctype html>\n<html lang=\"pt-BR\"><head><meta charset=\"utf-8\" />" +
    "<title>" + escHtml(textoPuro(argumentoDe(arquivoPrincipal().conteudo, "title") || estado.projeto)) + "</title>" +
    "<style>body{font-family:Georgia,'Times New Roman',serif;max-width:720px;margin:48px auto;padding:0 24px;" +
    "line-height:1.62;color:#1a1a1a;font-size:15.5px}" +
    ".doc-title{text-align:center;font-size:24px;font-weight:700;margin-bottom:14px}" +
    ".doc-author,.doc-date{text-align:center}.doc-date{color:#52525b;margin-bottom:30px}" +
    ".abstract{margin:0 34px 26px;font-size:13.5px}.abstract h4{text-align:center}" +
    "h2{font-size:18px;margin:30px 0 10px}h3{font-size:16px;margin:24px 0 8px}" +
    ".sec-num{margin-right:14px}p{text-align:justify}.equation{text-align:center;font-style:italic;margin:16px 0;position:relative}" +
    ".eq-num{position:absolute;right:4px}.frac{display:inline-block;vertical-align:middle;text-align:center;font-size:.88em;line-height:1.15}" +
    ".frac .num{display:block;border-bottom:1px solid currentColor;padding:0 4px}.frac .den{display:block;padding:0 4px}" +
    "table{border-collapse:collapse;margin:0 auto;border-top:1.6px solid #1a1a1a;border-bottom:1.6px solid #1a1a1a}" +
    "th,td{padding:5px 14px;text-align:left}thead th{border-bottom:.8px solid #1a1a1a}" +
    "figure{text-align:center}figcaption,.tab-caption{font-size:13px;text-align:center}" +
    ".ref-item{font-size:13.5px;padding-left:26px;text-indent:-26px;text-align:left}" +
    ".footnotes{margin-top:36px;border-top:.8px solid #d4d4d8;font-size:12.5px;color:#52525b}" +
    ".page-num{margin-top:44px;text-align:center;color:#52525b;font-size:13px}" +
    ".fig-placeholder{border:1px solid #d4d4d8;background:#f4f4f5;padding:14px;max-width:440px;margin:0 auto}" +
    ".fig-file{font-family:monospace;font-size:11px}.cite{color:#4338ca}</style></head><body>" +
    resultado.html + "</body></html>";
}

/* ZIP simples (método "store", sem compressão) com todos os arquivos do
   projeto nos seus caminhos — suficiente para levar o projeto ao Overleaf. */
const TABELA_CRC = (function () {
  const tabela = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    tabela[n] = c >>> 0;
  }
  return tabela;
})();
function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = TABELA_CRC[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function gerarZipDoProjeto() {
  const codificador = new TextEncoder();
  const partes = [], diretorio = [];
  let deslocamento = 0;
  estado.arquivos.forEach(function (arq) {
    const nomeBytes = codificador.encode(caminhoDe(arq));
    let dados;
    if (arq.tipo === "img" && /^data:/.test(arq.conteudo || "")) {
      const base64 = arq.conteudo.split(",")[1] || "";
      const binario = atob(base64);
      dados = new Uint8Array(binario.length);
      for (let i = 0; i < binario.length; i++) dados[i] = binario.charCodeAt(i);
    } else if (arq.tipo === "img") {
      dados = new Uint8Array(0); /* figura de exemplo, sem bytes no protótipo */
    } else {
      dados = codificador.encode(arq.conteudo || "");
    }
    const crc = crc32(dados);
    const cabecalho = new DataView(new ArrayBuffer(30));
    cabecalho.setUint32(0, 0x04034b50, true);
    cabecalho.setUint16(4, 20, true);
    cabecalho.setUint16(6, 0x0800, true); /* nomes em UTF-8 */
    cabecalho.setUint16(8, 0, true);      /* método store */
    cabecalho.setUint32(14, crc, true);
    cabecalho.setUint32(18, dados.length, true);
    cabecalho.setUint32(22, dados.length, true);
    cabecalho.setUint16(26, nomeBytes.length, true);
    partes.push(new Uint8Array(cabecalho.buffer), nomeBytes, dados);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint16(8, 0x0800, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, dados.length, true);
    central.setUint32(24, dados.length, true);
    central.setUint16(28, nomeBytes.length, true);
    central.setUint32(42, deslocamento, true);
    diretorio.push(new Uint8Array(central.buffer), nomeBytes);
    deslocamento += 30 + nomeBytes.length + dados.length;
  });
  const tamanhoDiretorio = diretorio.reduce(function (soma, p) { return soma + p.length; }, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, estado.arquivos.length, true);
  fim.setUint16(10, estado.arquivos.length, true);
  fim.setUint32(12, tamanhoDiretorio, true);
  fim.setUint32(16, deslocamento, true);
  return new Blob(partes.concat(diretorio, [new Uint8Array(fim.buffer)]),
    { type: "application/zip" });
}

$("menu-export").addEventListener("click", function (ev) {
  const btn = ev.target.closest("[data-export]");
  if (!btn) return;
  $("menu-export").classList.remove("open");
  const projeto = (estado.projeto || "projeto").replace(/[\\/:*?"<>|]/g, "-");
  const ativo = arquivoAtivo();
  const acao = btn.dataset.export;
  if (acao === "tex") {
    if (!ativo || ativo.tipo === "img") { mostrarToast("Abra um arquivo de texto para exportar"); return; }
    baixar(ativo.nome, ativo.conteudo, "text/x-tex");
    mostrarToast("Exportado " + ativo.nome);
  } else if (acao === "zip") {
    baixar(projeto + ".zip", gerarZipDoProjeto());
    mostrarToast("Projeto exportado em .zip (" + estado.arquivos.length + " arquivos)");
  } else if (acao === "html") {
    baixar(projeto + ".html", htmlStandalone(), "text/html");
    mostrarToast("Exportado " + projeto + ".html");
  } else if (acao === "copy-tex") {
    if (!ativo || ativo.tipo === "img") { mostrarToast("Abra um arquivo de texto para copiar"); return; }
    copiarTexto(ativo.conteudo, "Código de " + ativo.nome + " copiado");
  } else if (acao === "pdf") {
    if (estado.motor === "pdf") {
      mostrarToast("PDF real precisa da bridge — compilando para mostrar o log");
      compilar();
    } else {
      estado.viewMode = "preview"; aplicarViewMode();
      mostrarToast("Use a impressão do navegador para salvar a folha em PDF");
    }
  }
});
</script>

<script>
"use strict";
/* ==========================================================================
   7. JS — JANELA DE ARQUIVOS DO PROJETO (gerenciador flutuante, SPICE)
   Pastas aninhadas e arquivos em grade, trilha de navegação, seleção com
   clique, duplo clique abre (pasta entra / arquivo abre numa aba),
   renomeação inline, menu de contexto (botão direito ou toque longo),
   arrastar-e-soltar entre pastas e pela trilha, e "definir como arquivo
   principal" para o entrypoint do projeto.
   ========================================================================== */
const explorador = {
  aberto: false,
  pastaAtualId: null,   // null = raiz do projeto
  selecionado: null,    // { tipo: "pasta" | "arquivo", id }
  renomeando: null,     // { tipo, id }
  arrastando: null,     // { tipo, id }
  ctxAbertoEm: 0,
  suprimirCliqueAte: 0,
};

function nomeItem(tipo, item) { return item.nome; }
function ordenarPorNome(a, b) {
  return String(a).localeCompare(String(b), "pt-BR", { sensitivity: "base" });
}
function subpastasDe(parentId) {
  return estado.pastas.filter(function (p) { return p.parentId === parentId; })
    .sort(function (a, b) { return ordenarPorNome(a.nome, b.nome); });
}
function arquivosDe(pastaId) {
  return estado.arquivos.filter(function (a) { return a.pastaId === pastaId; })
    .sort(function (a, b) {
      /* Principal primeiro, depois .tex, .bib, figuras, por nome */
      const peso = function (x) {
        return (x.id === estado.principalId ? 0 : 1) * 10 +
          ({ tex: 1, bib: 2, img: 3, outro: 4 }[x.tipo] || 4);
      };
      return peso(a) - peso(b) || ordenarPorNome(a.nome, b.nome);
    });
}
/* Trilha da raiz até a pasta atual: Artigo_SBC_2026 › capitulos */
function trilhaPastas(pastaId) {
  const trilha = [{ id: null, nome: estado.projeto }];
  const cadeia = [];
  let atual = pastaId ? pastaPorId(pastaId) : null;
  const vistos = {};
  while (atual && !vistos[atual.id]) {
    vistos[atual.id] = true;
    cadeia.unshift({ id: atual.id, nome: atual.nome });
    atual = atual.parentId ? pastaPorId(atual.parentId) : null;
  }
  return trilha.concat(cadeia);
}
function ehDescendente(destinoId, pastaId) {
  let atual = destinoId;
  const vistos = {};
  while (atual !== null && atual !== undefined && !vistos[atual]) {
    if (atual === pastaId) return true;
    vistos[atual] = true;
    const p = pastaPorId(atual);
    atual = p ? p.parentId : null;
  }
  return false;
}
function nomeUnicoPasta(parentId, base) {
  const irmas = subpastasDe(parentId).map(function (p) { return p.nome.toLowerCase(); });
  if (irmas.indexOf(base.toLowerCase()) < 0) return base;
  let n = 2;
  while (irmas.indexOf((base + " (" + n + ")").toLowerCase()) >= 0) n++;
  return base + " (" + n + ")";
}
function nomeUnicoArquivo(pastaId, nome) {
  const irmaos = arquivosDe(pastaId).map(function (a) { return a.nome.toLowerCase(); });
  if (irmaos.indexOf(nome.toLowerCase()) < 0) return nome;
  const ponto = nome.lastIndexOf(".");
  const base = ponto > 0 ? nome.slice(0, ponto) : nome;
  const ext = ponto > 0 ? nome.slice(ponto) : "";
  let n = 2;
  while (irmaos.indexOf((base + "-" + n + ext).toLowerCase()) >= 0) n++;
  return base + "-" + n + ext;
}

/* Ícones em grade: pasta verde e folha com selo por tipo (TeX/BIB/IMG),
   como no SPICE Studio (lá o selo diz SIMU; no Markdown, MD). */
function iconePasta() {
  return '<svg class="ex-icon-svg" viewBox="0 0 64 52" aria-hidden="true">' +
    '<path d="M4 10a5 5 0 0 1 5-5h14l6 6h26a5 5 0 0 1 5 5v26a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#65a30d"/>' +
    '<path d="M4 17a5 5 0 0 1 5-5h46a5 5 0 0 1 5 5v25a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" fill="#84cc16"/>' +
    '<rect x="4" y="17" width="56" height="4" rx="2" fill="#a3e635" fill-opacity="0.55"/>' +
    '<path d="M23 27h18M23 32h14M23 37h10" stroke="#365314" stroke-opacity="0.45" stroke-width="2.4" stroke-linecap="round"/>' +
    "</svg>";
}
function iconeArquivo(arq) {
  if (arq.tipo === "img" && /^data:/.test(arq.conteudo || "")) {
    return '<img src="' + arq.conteudo + '" alt="" ' +
      'style="width:52px;height:44px;object-fit:cover;border-radius:6px;display:block" />';
  }
  const selos = {
    tex: { texto: "TeX", cor: "#4f46e5" },
    bib: { texto: "BIB", cor: "#d97706" },
    img: { texto: "IMG", cor: "#059669" },
    outro: { texto: (arq.nome.split(".").pop() || "?").toUpperCase().slice(0, 4), cor: "#64748b" },
  };
  const selo = selos[arq.tipo] || selos.outro;
  return '<svg class="ex-icon-svg" viewBox="0 0 56 64" aria-hidden="true">' +
    '<path d="M10 4h24l14 14v38a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4z" fill="#f8fafc" stroke="#94a3b8" stroke-width="2.2" stroke-linejoin="round"/>' +
    '<path d="M34 4v10a4 4 0 0 0 4 4h10" fill="#cbd5e1" stroke="#94a3b8" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M14 24h20M14 51h28" stroke="#cbd5e1" stroke-width="2.4" stroke-linecap="round"/>' +
    '<rect x="10" y="29" width="36" height="17" rx="4" fill="' + selo.cor + '"/>' +
    '<text x="28" y="41.5" text-anchor="middle" fill="#ffffff" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="12" font-weight="800" letter-spacing="0.6">' +
    escHtml(selo.texto) + "</text></svg>";
}

/* --- Menu de contexto (botão direito / toque longo) --- */
function fecharMenuContexto() {
  const ctx = $("ex-ctx");
  ctx.classList.remove("open");
  ctx.innerHTML = "";
}
function abrirMenuContexto(x, y, itens) {
  const ctx = $("ex-ctx");
  ctx.innerHTML = itens.map(function (it, idx) {
    return it.sep
      ? '<div class="ex-ctx-sep"></div>'
      : '<button type="button" class="ex-ctx-btn' + (it.danger ? " is-danger" : "") +
        '" data-idx="' + idx + '" role="menuitem">' + escHtml(it.label) + "</button>";
  }).join("");
  ctx.querySelectorAll(".ex-ctx-btn").forEach(function (btn) {
    btn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      const it = itens[Number(btn.dataset.idx)];
      fecharMenuContexto();
      if (it && it.onClick) it.onClick();
    });
  });
  ctx.classList.add("open");
  explorador.ctxAbertoEm = Date.now();
  const largura = ctx.offsetWidth || 200, altura = ctx.offsetHeight || 140;
  ctx.style.left = Math.max(8, Math.min(window.innerWidth - largura - 8, Math.round(x))) + "px";
  ctx.style.top = Math.max(8, Math.min(window.innerHeight - altura - 8, Math.round(y))) + "px";
}
document.addEventListener("pointerdown", function (ev) {
  const ctx = $("ex-ctx");
  if (ctx.classList.contains("open") && !ctx.contains(ev.target)) fecharMenuContexto();
}, true);

/* --- Abrir / fechar a janela --- */
function alternarExplorador(abrir) {
  explorador.aberto = abrir !== undefined ? abrir : !explorador.aberto;
  $("files-win").classList.toggle("open", explorador.aberto);
  $("btn-files").classList.toggle("on", explorador.aberto);
  $("btn-files").setAttribute("aria-pressed", String(explorador.aberto));
  if (explorador.aberto) {
    renderExplorador();
    $("ex-shell").focus({ preventScroll: true });
  } else {
    fecharMenuContexto();
  }
}
$("btn-files").addEventListener("click", function () { alternarExplorador(); });
$("files-close").addEventListener("click", function () { alternarExplorador(false); });

/* Arrastar a janela pelo cabeçalho (mouse e toque) */
(function () {
  const win = $("files-win"), head = $("files-head");
  let arrastando = null;
  head.addEventListener("pointerdown", function (ev) {
    if (ev.target.closest("button")) return;
    const caixa = win.getBoundingClientRect();
    arrastando = { dx: ev.clientX - caixa.left, dy: ev.clientY - caixa.top };
    head.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  head.addEventListener("pointermove", function (ev) {
    if (!arrastando) return;
    const maxX = window.innerWidth - 80, maxY = window.innerHeight - 40;
    win.style.left = Math.max(0, Math.min(maxX, ev.clientX - arrastando.dx)) + "px";
    win.style.top = Math.max(0, Math.min(maxY, ev.clientY - arrastando.dy)) + "px";
  });
  ["pointerup", "pointercancel"].forEach(function (evNome) {
    head.addEventListener(evNome, function () { arrastando = null; });
  });
})();

/* --- Navegação e ações sobre itens --- */
function navegarPara(pastaId) {
  explorador.pastaAtualId = pastaId;
  explorador.selecionado = null;
  explorador.renomeando = null;
  fecharMenuContexto();
  renderExplorador();
}
function abrirItem(tipo, id) {
  if (tipo === "pasta") { navegarPara(id); return; }
  abrirArquivo(id);
  if (window.innerWidth <= 640) alternarExplorador(false);
}
function selecionar(tipo, id) {
  explorador.selecionado = { tipo: tipo, id: id };
  renderExplorador();
}
function iniciarRenomeio(tipo, id) {
  explorador.selecionado = { tipo: tipo, id: id };
  explorador.renomeando = { tipo: tipo, id: id };
  renderExplorador();
}
function confirmarRenomeio(tipo, id, valor, confirmar) {
  explorador.renomeando = null;
  const item = tipo === "pasta" ? pastaPorId(id) : arquivoPorId(id);
  if (!item || !confirmar) { renderExplorador(); return; }
  const nome = String(valor || "").trim().replace(/[\\/]/g, "-");
  if (!nome || nome === item.nome) { renderExplorador(); return; }
  const parentId = tipo === "pasta" ? item.parentId : item.pastaId;
  const irmaos = (tipo === "pasta" ? subpastasDe(parentId) : arquivosDe(parentId))
    .filter(function (i) { return i.id !== id; })
    .map(function (i) { return i.nome.toLowerCase(); });
  if (irmaos.indexOf(nome.toLowerCase()) >= 0) {
    mostrarToast('Já existe "' + nome + '" nesta pasta');
    renderExplorador();
    return;
  }
  item.nome = nome;
  if (tipo === "arquivo") {
    item.tipo = tipoDoNome(nome);
    renderAbas();
    atualizarPreview();
  }
  renderExplorador();
}
function criarArquivoTex() {
  const nome = nomeUnicoArquivo(explorador.pastaAtualId, "novo.tex");
  const arq = novoArquivo(nome,
    "% " + nome + "\n\\section{Nova seção}\n\nComece a escrever…\n",
    explorador.pastaAtualId);
  iniciarRenomeio("arquivo", arq.id);
}
function criarPasta() {
  const nome = nomeUnicoPasta(explorador.pastaAtualId, "nova-pasta");
  const pasta = novaPasta(nome, explorador.pastaAtualId);
  iniciarRenomeio("pasta", pasta.id);
}
function definirPrincipal(id) {
  const arq = arquivoPorId(id);
  if (!arq || arq.tipo !== "tex") return;
  estado.principalId = id;
  renderAbas();
  renderExplorador();
  atualizarPreviewAgora();
  mostrarToast(arq.nome + " agora é o arquivo principal");
}
function excluirItem(tipo, id) {
  const item = tipo === "pasta" ? pastaPorId(id) : arquivoPorId(id);
  if (!item) return;
  const nome = item.nome;
  if (tipo === "arquivo") {
    estado.arquivos = estado.arquivos.filter(function (a) { return a.id !== id; });
  } else {
    const remover = {};
    remover[id] = true;
    let mudou = true;
    while (mudou) {
      mudou = false;
      estado.pastas.forEach(function (p) {
        if (!remover[p.id] && remover[p.parentId]) { remover[p.id] = true; mudou = true; }
      });
    }
    estado.pastas = estado.pastas.filter(function (p) { return !remover[p.id]; });
    estado.arquivos = estado.arquivos.filter(function (a) { return !remover[a.pastaId]; });
    if (remover[explorador.pastaAtualId]) explorador.pastaAtualId = null;
  }
  explorador.selecionado = null;
  explorador.renomeando = null;
  /* Mantém o projeto utilizável: principal e abas sempre apontam para
     arquivos existentes */
  if (!arquivoPorId(estado.principalId)) {
    const candidato = estado.arquivos.find(function (a) { return a.tipo === "tex"; }) ||
      novoArquivo("main.tex",
        "\\documentclass{article}\n\\begin{document}\nNovo documento.\n\\end{document}\n", null);
    estado.principalId = candidato.id;
  }
  estado.abertos = estado.abertos.filter(function (abaId) { return !!arquivoPorId(abaId); });
  if (!arquivoPorId(estado.ativoId)) {
    abrirArquivo(estado.abertos[0] || estado.principalId);
  } else {
    renderAbas();
    atualizarPreview();
  }
  renderExplorador();
  mostrarToast(tipo === "pasta" ? 'Pasta "' + nome + '" excluída.' : '"' + nome + '" excluído.');
}
function moverItem(tipo, id, destinoId) {
  const item = tipo === "pasta" ? pastaPorId(id) : arquivoPorId(id);
  if (!item) return;
  if (tipo === "pasta") {
    if (destinoId === id || ehDescendente(destinoId, id) || item.parentId === destinoId) return;
    item.parentId = destinoId;
  } else {
    if (item.pastaId === destinoId) return;
    item.pastaId = destinoId;
    atualizarPreview();
  }
  explorador.selecionado = null;
  renderExplorador();
}

/* --- Renderização da grade --- */
function tileHtml(tipo, item) {
  const sel = explorador.selecionado;
  const ren = explorador.renomeando;
  const isSel = sel && sel.tipo === tipo && sel.id === item.id;
  const isRen = ren && ren.tipo === tipo && ren.id === item.id;
  const isAtivo = tipo === "arquivo" && item.id === estado.ativoId;
  const isPrincipal = tipo === "arquivo" && item.id === estado.principalId;
  const dica = tipo === "pasta"
    ? item.nome + " (duplo clique para abrir)"
    : caminhoDe(item) + " (duplo clique para abrir)" +
      (isPrincipal ? " — arquivo principal" : "") + (isAtivo ? " — aberto no editor" : "");
  return '<div class="ex-tile' + (isSel ? " is-selected" : "") + (isAtivo ? " is-open" : "") +
    '" data-tipo="' + tipo + '" data-id="' + item.id + '" role="button" tabindex="-1"' +
    ' aria-label="' + escHtml((tipo === "pasta" ? "Pasta " : "Arquivo ") + item.nome) + '"' +
    (isRen ? "" : ' draggable="true"') + ' title="' + escHtml(dica) + '">' +
    (isPrincipal ? '<span class="main-star" aria-hidden="true">★</span>' : "") +
    '<div class="ex-icon">' + (tipo === "pasta" ? iconePasta() : iconeArquivo(item)) + "</div>" +
    (isRen
      ? '<input type="text" class="ex-rename-inp" value="' + escHtml(item.nome) +
        '" aria-label="Renomear ' + escHtml(item.nome) + '" />'
      : '<div class="ex-label">' + escHtml(item.nome) + "</div>") +
    "</div>";
}

function ligarDestinoDrop(el, destinoId) {
  el.addEventListener("dragover", function (ev) {
    const arr = explorador.arrastando;
    if (!arr) return;
    if (arr.tipo === "pasta" && (arr.id === destinoId || ehDescendente(destinoId, arr.id))) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";
    el.classList.add("is-drop-target");
  });
  el.addEventListener("dragleave", function (ev) {
    if (el.contains(ev.relatedTarget)) return;
    el.classList.remove("is-drop-target");
  });
  el.addEventListener("drop", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    el.classList.remove("is-drop-target");
    const arr = explorador.arrastando;
    explorador.arrastando = null;
    if (arr) moverItem(arr.tipo, arr.id, destinoId);
  });
}

function menuDoItem(tipo, id, x, y) {
  explorador.selecionado = { tipo: tipo, id: id };
  renderExplorador();
  const itens = [{
    label: tipo === "pasta" ? "Abrir pasta" : "Abrir arquivo",
    onClick: function () { abrirItem(tipo, id); },
  }];
  const arq = tipo === "arquivo" ? arquivoPorId(id) : null;
  if (arq && arq.tipo === "tex" && id !== estado.principalId) {
    itens.push({
      label: "★ Definir como arquivo principal",
      onClick: function () { definirPrincipal(id); },
    });
  }
  itens.push(
    { label: "Renomear", onClick: function () { iniciarRenomeio(tipo, id); } },
    { sep: true },
    { label: "Excluir", danger: true, onClick: function () { excluirItem(tipo, id); } }
  );
  abrirMenuContexto(x, y, itens);
}

function ligarTile(tile) {
  const tipo = tile.dataset.tipo, id = Number(tile.dataset.id);
  const ren = explorador.renomeando;
  if (ren && ren.tipo === tipo && ren.id === id) {
    const inp = tile.querySelector(".ex-rename-inp");
    let terminou = false;
    const finalizar = function (confirmar) {
      if (terminou) return;
      terminou = true;
      confirmarRenomeio(tipo, id, inp.value, confirmar);
    };
    ["pointerdown", "click", "dblclick", "contextmenu"].forEach(function (evNome) {
      inp.addEventListener(evNome, function (ev) { ev.stopPropagation(); });
    });
    inp.addEventListener("keydown", function (ev) {
      ev.stopPropagation();
      if (ev.key === "Enter") { ev.preventDefault(); finalizar(true); }
      else if (ev.key === "Escape") { ev.preventDefault(); finalizar(false); }
    });
    inp.addEventListener("blur", function () { finalizar(true); });
    setTimeout(function () { inp.focus(); inp.select(); }, 0);
    return;
  }

  tile.addEventListener("click", function (ev) {
    ev.stopPropagation();
    if (Date.now() < explorador.suprimirCliqueAte) return;
    fecharMenuContexto();
    selecionar(tipo, id);
    $("ex-shell").focus({ preventScroll: true });
  });
  tile.addEventListener("dblclick", function (ev) {
    ev.stopPropagation();
    fecharMenuContexto();
    abrirItem(tipo, id);
  });
  tile.addEventListener("contextmenu", function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (Date.now() - explorador.ctxAbertoEm < 600) return;
    menuDoItem(tipo, id, ev.clientX, ev.clientY);
  });
  /* Toque longo no tablet/celular abre o mesmo menu do botão direito */
  let timerToque = null, toqueX = 0, toqueY = 0;
  tile.addEventListener("pointerdown", function (ev) {
    if (ev.pointerType === "mouse") return;
    toqueX = ev.clientX; toqueY = ev.clientY;
    clearTimeout(timerToque);
    timerToque = setTimeout(function () {
      explorador.suprimirCliqueAte = Date.now() + 600;
      menuDoItem(tipo, id, toqueX, toqueY);
    }, 550);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(function (evNome) {
    tile.addEventListener(evNome, function () { clearTimeout(timerToque); });
  });
  tile.addEventListener("pointermove", function (ev) {
    if (Math.abs(ev.clientX - toqueX) > 10 || Math.abs(ev.clientY - toqueY) > 10) {
      clearTimeout(timerToque);
    }
  });

  tile.addEventListener("dragstart", function (ev) {
    explorador.arrastando = { tipo: tipo, id: id };
    tile.classList.add("is-dragging");
    ev.dataTransfer.effectAllowed = "move";
    try { ev.dataTransfer.setData("text/plain", tipo + ":" + id); } catch (e) { /* sem dados */ }
  });
  tile.addEventListener("dragend", function () {
    explorador.arrastando = null;
    tile.classList.remove("is-dragging");
    document.querySelectorAll(".is-drop-target").forEach(function (el) {
      el.classList.remove("is-drop-target");
    });
  });
  if (tipo === "pasta") ligarDestinoDrop(tile, id);
}

function renderExplorador() {
  if (explorador.pastaAtualId !== null && !pastaPorId(explorador.pastaAtualId)) {
    explorador.pastaAtualId = null;
  }
  const trilha = trilhaPastas(explorador.pastaAtualId);
  $("ex-back").disabled = trilha.length <= 1;
  $("ex-crumbs").innerHTML = trilha.map(function (c, idx) {
    return (idx > 0 ? '<span class="ex-crumb-sep">›</span>' : "") +
      '<button type="button" class="ex-crumb' + (idx === trilha.length - 1 ? " is-current" : "") +
      '" data-crumb="' + idx + '">' + escHtml(c.nome) + "</button>";
  }).join("");
  $("ex-crumbs").querySelectorAll(".ex-crumb").forEach(function (btn) {
    const idx = Number(btn.dataset.crumb);
    if (idx === trilha.length - 1) return;
    btn.addEventListener("click", function () { navegarPara(trilha[idx].id); });
    ligarDestinoDrop(btn, trilha[idx].id);
  });

  const pastas = subpastasDe(explorador.pastaAtualId);
  const arquivos = arquivosDe(explorador.pastaAtualId);
  const grade = $("ex-grid");
  if (!pastas.length && !arquivos.length) {
    grade.innerHTML = '<div class="ex-empty">Pasta vazia. Clique com o botão direito ' +
      "para criar um novo arquivo .tex ou pasta.</div>";
  } else {
    grade.innerHTML =
      pastas.map(function (p) { return tileHtml("pasta", p); }).join("") +
      arquivos.map(function (a) { return tileHtml("arquivo", a); }).join("");
    grade.querySelectorAll(".ex-tile").forEach(ligarTile);
  }

  const partes = [];
  if (pastas.length) partes.push(pastas.length + (pastas.length === 1 ? " pasta" : " pastas"));
  if (arquivos.length) partes.push(arquivos.length + (arquivos.length === 1 ? " arquivo" : " arquivos"));
  $("ex-count").textContent = partes.length ? partes.join(" · ") : "0 itens";
}

/* Barra de navegação da janela: voltar, novo .tex/pasta, importar */
$("ex-back").addEventListener("click", function () {
  const trilha = trilhaPastas(explorador.pastaAtualId);
  if (trilha.length > 1) navegarPara(trilha[trilha.length - 2].id);
});
$("ex-new-tex").addEventListener("click", criarArquivoTex);
$("ex-new-folder").addEventListener("click", criarPasta);
$("ex-import").addEventListener("click", function () { $("import-input").click(); });

/* Clique no vazio limpa a seleção; botão direito no vazio cria itens */
$("ex-grid").addEventListener("click", function () {
  fecharMenuContexto();
  if (explorador.selecionado) { explorador.selecionado = null; renderExplorador(); }
});
$("ex-grid").addEventListener("contextmenu", function (ev) {
  if (ev.target.closest(".ex-tile")) return;
  ev.preventDefault();
  ev.stopPropagation();
  abrirMenuContexto(ev.clientX, ev.clientY, [
    { label: "Novo arquivo .tex", onClick: criarArquivoTex },
    { label: "Nova pasta", onClick: criarPasta },
    { sep: true },
    { label: "Importar .tex, .bib ou imagem…", onClick: function () { $("import-input").click(); } },
  ]);
});

/* Teclas do gerenciador: F2 renomeia, Delete exclui, Enter abre,
   Backspace volta uma pasta, Esc fecha o menu de contexto */
$("ex-shell").addEventListener("keydown", function (ev) {
  if (explorador.renomeando) return;
  if (ev.target.closest("button, input")) return;
  const sel = explorador.selecionado;
  if (ev.key === "F2" && sel) { ev.preventDefault(); iniciarRenomeio(sel.tipo, sel.id); }
  else if (ev.key === "Delete" && sel) { ev.preventDefault(); excluirItem(sel.tipo, sel.id); }
  else if (ev.key === "Enter" && sel) { ev.preventDefault(); abrirItem(sel.tipo, sel.id); }
  else if (ev.key === "Backspace" && explorador.pastaAtualId !== null) {
    ev.preventDefault();
    const trilha = trilhaPastas(explorador.pastaAtualId);
    if (trilha.length > 1) navegarPara(trilha[trilha.length - 2].id);
  } else if (ev.key === "Escape") {
    fecharMenuContexto();
  }
});

/* Importação: .tex/.bib/.sty/.cls como texto; imagens como DataURL
   (a figura importada passa a aparecer de verdade na folha). */
$("import-input").addEventListener("change", function () {
  const arquivos = Array.prototype.slice.call(this.files);
  const destino = explorador.pastaAtualId;
  arquivos.forEach(function (arq) {
    const leitor = new FileReader();
    const ehImagem = /^image\//.test(arq.type) || tipoDoNome(arq.name) === "img";
    leitor.onload = function () {
      const nome = nomeUnicoArquivo(destino, arq.name);
      const novo = novoArquivo(nome, String(leitor.result), destino);
      if (novo.tipo !== "img") abrirArquivo(novo.id);
      else if (explorador.aberto) renderExplorador();
      atualizarPreview();
      mostrarToast("Importado: " + nome);
    };
    if (ehImagem) leitor.readAsDataURL(arq);
    else leitor.readAsText(arq);
  });
  this.value = "";
});

/* ==========================================================================
   INICIALIZAÇÃO — projeto de exemplo multi-arquivo
   ========================================================================== */
(function init() {
  const capitulos = novaPasta("capitulos", null);
  const figuras = novaPasta("figuras", null);

  const main = novoArquivo("main.tex", TEX_MAIN, null);
  const referencias = novoArquivo("referencias.bib", BIB_REFERENCIAS, null);
  const introducao = novoArquivo("introducao.tex", TEX_INTRODUCAO, capitulos.id);
  novoArquivo("metodologia.tex", TEX_METODOLOGIA, capitulos.id);
  novoArquivo("grafico-rc.png", "", figuras.id);
  novoArquivo("diagrama-filtro.svg", "", figuras.id);

  estado.principalId = main.id;
  estado.abertos = [main.id, introducao.id, referencias.id];

  sincronizarConfig();
  aplicarViewMode();
  definirMotor("instant");
  abrirArquivo(main.id);
  atualizarPreviewAgora();
  editorEl.setSelectionRange(0, 0);
  atualizarStats();
})();
</script>
</body>
</html>

````
