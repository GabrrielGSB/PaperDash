# PaperDash — Plano de implementação do módulo de Gerenciamento de Armazenamento

> **Para a IA que vai implementar:** este documento descreve a criação de um
> módulo novo do PaperDash, o **Gerenciamento de Armazenamento** (uma página
> nova na navegação), pedido pelo dono do projeto (Gabriel) em 2026-12-22:
> visualizar quanto de memória o PaperDash está consumindo, qual o peso de
> cada módulo, poder **excluir** módulos que não usa e poder **baixar**
> módulos de volta. Ainda **não há protótipo aprovado** desta página (ao
> contrário dos planos do Markdown Studio, do LaTeX Studio e do Quadro):
> a interface descrita na seção 3 segue a linguagem visual atual do
> PaperDash (sidebar com ícones, tema slate/índigo claro e escuro, botões
> só com símbolo quando o padrão pede, Tailwind compilado local +
> `styles.css`, vendor 100% local, PWA offline). Se o Gabriel prototipar a
> página depois, a cara aprovada no protótipo prevalece sobre a seção 3;
> a arquitetura (seções 4–10) continua valendo. Ao final, confira o
> checklist da seção 14.
>
> **Aviso de honestidade técnica (leia antes de codar):** parte do pedido
> esbarra em limites reais do navegador — principalmente "memória RAM por
> módulo", que **não é mensurável** numa página web (seção 2). Este plano
> já traduz o pedido para o que dá para medir de verdade, com os rótulos
> certos na tela. Não prometa na interface nenhuma medição que a seção 2
> marca como impossível, e não invente números para preencher a tela.

## 0. Contexto rápido (estado verificado no código)

Base factual: clone do repositório em `main`, HEAD `ce3af48`
("feat(PDF/Lousa): versão 1.9.3"), lido em 2026-12-22. Todos os tamanhos
abaixo foram **medidos nos arquivos** (bytes em disco, sem compressão de
rede; o GitHub Pages serve gzip, então o download real é menor — o que
importa aqui é o espaço ocupado no aparelho, que é o tamanho descomprimido
guardado no Cache Storage).

### 0.1 Como os módulos existem hoje

- São **13 módulos** em `MODULES` (`js/app.js:383`): `overview` (Visão
  Geral), `sections` (Trilha de Seções), `glossary` (Glossário), `vault`
  (Cofre Técnico), `results` (Críticas), `study` (Estudo Ativo), `board`
  (Lousa), `kanban` (Quadro), `pdf` (Leitor de PDF), `cpp` (C/C++ Studio),
  `markdown` (Markdown), `latex` (LaTeX), `spice` (SPICE Studio). Cada um
  tem `id`, `label`, `short` e `icon` (SVG próprio). A ordem/visibilidade
  das abas é personalizável (`paperdash-nav-tab-order`,
  `paperdash-hidden-nav-tabs` no `localStorage`).
- **Carregamento**: o `index.html` carrega **34 scripts com `defer`** logo
  na abertura (~5,63 MiB de JS), incluindo vendor pesado
  (`vendor/mermaid/mermaid.min.js`, KaTeX, html2canvas, Marked, DOMPurify)
  e os módulos Lousa (editor + 17 arquivos de `js/board-editor/`),
  Quadro, Estudo (`js/study-modules.js`), biblioteca, música, sync e
  colaboração. Só **5 módulos são lazy** (carregam ao abrir a aba, via
  `loadScriptOnce()` em `js/app.js:4536`): `cpp`
  (`loadCppStudioModule()`, `js/app.js:3200`), `markdown`
  (`loadMarkdownStudioModule()`, `:3226`), `latex`
  (`loadLatexStudioModule()`, `:3252`), `spice`
  (`loadSpiceStudioModule()`, `:4516`, que carrega a lista
  `SPICE_STUDIO_SCRIPTS` em sequência) e `pdf`
  (`loadPdfViewerModule()`, `:4548`, que carrega
  `vendor/pdfjs/pdf.min.js` + `js/pdf-viewer.js`).
- **Renderização**: `switchTab(tabId)` (`js/app.js:3126`) troca a aba e
  `renderActiveModule()` (`js/app.js:3278`) decide o que desenhar — para
  os lazy, mostra "Carregando…" e chama o loader; para os de estudo
  (`overview`/`sections`/`glossary`/`vault`/`results`/`study`), chama os
  `build*HTML()` de `js/app.js`/`js/study-modules.js`. `syncPdfLayout()`
  (`js/app.js:4645`) cuida do layout (split com PDF, travas de tela cheia
  por módulo). `renderNavigation()` (`js/app.js:2146`) desenha sidebar e
  nav mobile; um módulo só fica "habilitado" sem paper carregado se for
  `pdf`, `board`, `kanban`, `cpp`, `markdown`, `latex` ou `spice`
  (`js/app.js:2153`) — os de estudo dependem de um paper importado.
- **Não existe hoje** nenhum conceito de "módulo instalado/não instalado",
  nenhum manifesto de módulos, e nenhuma medição de armazenamento ou de
  memória no código (nenhum uso de `navigator.storage.estimate`,
  `performance.memory` ou `measureUserAgentSpecificMemory` em `js/`).

### 0.2 Service worker e precache hoje

- `sw.js`: um cache único `CACHE_NAME = "paperdash-pwa-v192"` com
  **104 assets em `PRECACHE_ASSETS`, somando ~8,92 MiB** — ou seja, hoje
  **tudo** é baixado e guardado de uma vez na instalação/atualização do
  PWA, inclusive os módulos lazy (o JS deles está no precache; "lazy" hoje
  só adia a *execução*, não o download). No `install`, baixa tudo com
  `cache: "reload"`; no `activate`, apaga qualquer cache que não seja o
  atual (com uma exceção, abaixo); no `fetch`, HTML/JS/CSS do app são
  **Network-First** com fallback no cache (e a resposta da rede é gravada
  de volta no `CACHE_NAME`), e o restante é Cache-First gravando no mesmo
  cache.
- **Exceção que já é o embrião deste plano**: o motor ngspice WASM
  (`vendor/ngspice-wasm/`, **~9,66 MiB** — maior que todo o resto junto)
  fica **fora** do precache, num cache separado e opt-in
  `paperdash-spice-wasm-v1`, gravado só por `downloadWasmForOffline()`
  (`js/spice-studio.js:77`) e preservado nas atualizações do app (o
  `activate` não apaga caches com prefixo `paperdash-spice-wasm-`). É
  exatamente o padrão "baixar módulo sob demanda" que este plano
  generaliza — reaproveite o desenho, não invente outro.

### 0.3 Pesos medidos por módulo (código, sem dados do usuário)

| Parte | Arquivos | Peso |
|---|---|---|
| Shell (index.html + styles.css + Tailwind + fontes + ícones) | `index.html`, `styles.css` (235 KiB, monolito de todos os módulos), `vendor/tailwind.min.css`, `vendor/fonts/`, `icons/` | ~722 KiB |
| Núcleo de estudo | `js/app.js`, `js/study-modules.js`, `js/tutorial-data.js`, `js/typing-rise.js`, `js/library-explorer.js` | ~504 KiB |
| Lousa | `js/board-editor.js` + `js/board-editor/*` (17 arquivos) + `js/collab.js` | ~1,22 MiB |
| Quadro | `js/kanban-board.js` | ~122 KiB |
| Leitor de PDF | `js/pdf-viewer.js` + `vendor/pdfjs/` | ~161 KiB + ~1,34 MiB |
| C/C++ Studio | `js/cpp-studio.js` | ~64 KiB |
| Markdown Studio | `js/markdown-studio.js` | ~104 KiB |
| LaTeX Studio | `js/latex-studio.js` | ~165 KiB |
| SPICE Studio (JS) | `js/spice-studio.js` + `js/spice/*` (18 arquivos) | ~495 KiB |
| SPICE motor WASM (opt-in, fora do precache) | `vendor/ngspice-wasm/` | ~9,66 MiB |
| Vendor compartilhado | `vendor/katex/` ~545 KiB · `vendor/mermaid/` ~3,18 MiB · `vendor/html2canvas/` ~194 KiB · `vendor/marked/` ~35 KiB · `vendor/dompurify/` ~21 KiB | ~3,98 MiB |
| Extras do shell | `js/music-player.js` ~61 KiB · `js/gdrive-sync.js` + `js/folder-sync.js` ~60 KiB | ~121 KiB |
| **Total precache atual** | 104 assets | **~8,92 MiB** |

Leituras importantes dessa tabela:

- O **Mermaid sozinho (~3,18 MiB)** é mais de um terço do precache e hoje
  carrega com `defer` na abertura, embora só seja usado para renderizar
  diagramas (Markdown/Lousa/estudo). É o maior ganho fácil deste plano.
- A **Lousa (~1,22 MiB)** e o **Quadro** hoje são *eager* (entram nos 34
  scripts iniciais); para poderem ser excluídos/baixados, precisam virar
  lazy antes (seção 6.4) — é a parte mais delicada da fase 2.
- `styles.css` é um monolito com as regras de **todos** os módulos:
  excluir um módulo **não** libera o CSS dele sem antes fatiar o arquivo.
  Neste plano o CSS conta como núcleo (seção 4.3); fatiar fica fora de
  escopo (seção 15).

### 0.4 Onde os dados do usuário moram hoje

- **IndexedDB `PaperDashDB` v8** (`js/app.js:10`), 10 stores:
  `papers` e `user_states` (estudo: conteúdo importado, progresso, notas,
  flashcards), `pdfs` (o PDF ativo, arquivo inteiro) e `pdf_annotations`,
  `boards` e `board_assets` (Lousa), `kanbans` (Quadro), `audio_tracks`
  (músicas do player), `circuits` e `spice_models` (SPICE).
- **IndexedDB `PaperDashLatexDB` v1** (`js/latex-studio.js:8`): stores
  `projects` e `snapshots`.
- **IndexedDB `PaperDashFolder` v1** (`js/folder-sync.js:14`): store
  `handles` (o handle da pasta de backup — minúsculo, mas é uma
  *permissão*, não dado descartável; ver seção 7).
- **`localStorage`**: preferências espalhadas em chaves próprias —
  `paperdash_md_studio_v1` (**atenção: guarda os documentos do Markdown
  Studio inteiros**, `js/markdown-studio.js:5`), `paperdash_latex_prefs_v1`,
  `paperdash-kanban-prefs-v1`, `paperdash_spice_prefs_v1` +
  `paperdash_spice_active_v1`, `paperdash-cpp-studio-standalone` (snapshot
  do C/C++ Studio) + `paperdash-cpp-debug-width`, `paperdash-board-prefs`
  e chaves de split da Lousa, `paperdash-music-prefs`,
  `paperdash-library-folders`, `paperdash-gdrive-client-id`, além das
  chaves do shell (tema, sidebar, ordem das abas, cronômetro etc.).
- **Cache Storage**: o `paperdash-pwa-v192` (~8,92 MiB de código) e, se o
  usuário baixou, o `paperdash-spice-wasm-v1` (~9,66 MiB).

## 1. Objetivo e decisões de produto

Criar a página **Armazenamento** (módulo novo, `id: "storage"`), onde o
Gabriel consiga, numa tela só:

1. Ver **quanto o PaperDash ocupa** no aparelho (total, quota do
   navegador, composição código × dados).
2. Ver **o peso de cada módulo**, separado em **código** (o que foi
   baixado para o módulo funcionar offline) e **dados** (o que ele
   guardou do usuário).
3. **Excluir** um módulo que não usa (liberar o código dele) e **baixar**
   de volta quando quiser — como instalar/desinstalar app.
4. Ver o **consumo de memória** da aba, dentro do que o navegador
   permite medir (seção 2), sem número inventado.
5. Separadamente, **limpar os dados** de um módulo (ação destrutiva,
   distinta de excluir o módulo — seção 7).

Decisões que este plano já toma (para a IA não precisar adivinhar; o
Gabriel pode mudar qualquer uma ao prototipar):

- **Excluir módulo ≠ apagar dados.** Excluir remove só o código baixado e
  marca o módulo como "não baixado"; os dados do usuário ficam intactos e
  voltam a aparecer ao baixar de novo. Apagar dados é outra ação, com
  confirmação própria e texto explícito do que será perdido.
- **Módulo não baixado não abre.** Tocar na aba dele mostra a tela de
  "módulo não baixado" com o peso e o botão Baixar (online, baixa e abre;
  offline, explica que precisa de internet uma vez). Não existe modo
  "usar sem baixar" — é o que torna o estado instalado/não instalado
  significativo e previsível, igual a app de celular. (Alternativa
  considerada e descartada por ora: abrir via rede sem guardar; ela
  desfaz a economia de espaço a cada uso e complica o service worker —
  ver seção 8.3.)
- **Núcleo não se exclui.** Visão Geral, Seções, Glossário, Cofre,
  Críticas e Estudo Ativo compartilham `js/app.js` +
  `js/study-modules.js` e são a razão de ser do PaperDash: aparecem na
  lista como "Núcleo do PaperDash", com peso e dados visíveis, mas sem
  botão de excluir. O mesmo vale para a própria página de Armazenamento.
- **Baixáveis/excluíveis**: Lousa, Quadro, Leitor de PDF, C/C++ Studio,
  Markdown, LaTeX e SPICE (este com o motor WASM como subitem separado,
  porque ele sozinho pesa mais que todos os outros juntos). Player de
  música, Biblioteca e sync são extras do shell (não são abas): entram na
  lista como itens informativos na fase 1 e só viram excluíveis numa fase
  posterior, se valer a pena (seção 11).

## 2. Limites honestos: o que dá e o que não dá para medir

Esta seção é normativa para a interface: cada número na tela precisa de um
rótulo que diga o que ele é, e o que não dá para medir aparece como
indisponível com explicação curta — nunca como zero, nunca estimado em
silêncio.

### 2.1 Memória RAM

- **RAM total da aba/processo: não mensurável** por uma página web. O
  navegador não expõe quanto o processo da aba consome (isso inclui
  renderização, imagens decodificadas, workers, GPU etc.). Não existe API
  para isso em nenhum navegador. A página **não** deve mostrar um número
  chamado "RAM do PaperDash".
- **`performance.memory`** (só Chromium/Chrome/Edge/Android WebView
  Chromium): expõe `usedJSHeapSize`, `totalJSHeapSize` e
  `jsHeapSizeLimit` — é o **heap JavaScript** da página, não a RAM total.
  Rótulo correto na tela: "Memória JavaScript (heap)" com a nota "medido
  pelo navegador; não inclui imagens, PDF renderizado nem o restante da
  aba". Atualizar a cada ~2 s enquanto a página estiver aberta (e só
  então — sem timer rodando em outras abas).
- **`performance.measureUserAgentSpecificMemory()`**: mede a memória da
  página com quebra por tipo/URL, mas exige **cross-origin isolation**
  (cabeçalhos COOP/COEP), que o **GitHub Pages não permite configurar** —
  na prática, indisponível no deploy atual; pode funcionar servindo local
  com os cabeçalhos certos. Implementar como melhoria oportunista: se
  `window.crossOriginIsolated` e a API existirem, mostrar o total dela
  com o rótulo próprio; senão, nem mencionar.
- **RAM por módulo: não mensurável.** Não há como atribuir heap a um
  módulo (objetos globais compartilhados, GC, closures). O que dá para
  mostrar, qualitativamente: **quais módulos já foram carregados nesta
  sessão** (o JS deles já executou e está na memória — ex.:
  `window.SpiceStudio !== undefined`) versus os que ainda não foram
  abertos desde que a página carregou. Isso responde "o que está pesando
  na memória agora" sem fingir precisão. Medir "heap antes/depois de
  abrir o módulo" e apresentar a diferença como peso do módulo é
  **proibido** neste plano: o GC torna o número arbitrário.
- Em Firefox/Safari, onde `performance.memory` não existe, a área de
  memória mostra: "Este navegador não expõe a medição de memória da
  página." — e o restante da página funciona igual.

### 2.2 Armazenamento

- **`navigator.storage.estimate()`**: total usado pela origem e quota
  aproximada. É o número oficial do navegador (inclui IndexedDB, Cache
  Storage, localStorage, service worker), mas é **aproximado** (o
  navegador pode arredondar/quantizar por privacidade) e a quota varia
  por aparelho/navegador. Rótulo: "Espaço usado (estimativa do
  navegador)". Quando disponível, `usageDetails` (Chromium) quebra por
  tipo (`indexedDB`, `caches`, `serviceWorkerRegistrations`…) — usar
  para a barra de composição quando existir, sem depender dele.
- **Peso por módulo é calculado pelo app**, somando: (a) os bytes dos
  assets do módulo no Cache Storage (lendo cada resposta guardada) e
  (b) os bytes estimados dos dados dele (serialização dos registros —
  seção 5.3). A soma dos módulos **não** vai fechar exatamente com o
  `estimate()` (overhead de índices do IndexedDB, compressão interna,
  arredondamento do navegador): a tela mostra a diferença como
  "Outros / overhead do navegador", em vez de esconder o resíduo ou
  forçar a conta. Essa honestidade é requisito, não detalhe.
- **Persistência**: `navigator.storage.persisted()` diz se o navegador
  pode despejar os dados sob pressão de espaço; `persist()` pede
  proteção. Mostrar o estado ("Protegido contra limpeza automática" /
  "O navegador pode limpar se faltar espaço") com botão para pedir
  proteção quando ainda não houver. É informação valiosa e hoje o
  PaperDash não mostra em lugar nenhum.

## 3. A página Armazenamento (interface, elemento a elemento)

Módulo novo `storage`, rótulo **"Armazenamento"**, `short: "Espaço"`,
ícone no mesmo estilo 3D dos outros (disco/cilindro de banco de dados ou
caixas empilhadas — desenhar no padrão dos ícones de `MODULES`, traço +
preenchimento `currentColor` com opacidades). Entra no fim da lista de
módulos (depois do SPICE), é **sempre habilitado** (não depende de paper
carregado — ajustar a condição de `renderNavigation()`, `js/app.js:2153`,
e o equivalente mobile) e o código dele é **lazy**
(`js/storage-manager.js`, carregado como os outros studios), mas o asset
dele fica no precache do núcleo: a página que gerencia downloads nunca
pode depender de download para abrir.

Layout: coluna única rolável, largura máxima confortável (~880px,
centralizada), cartões `rounded-3xl` no padrão do app
(`bg-white dark:bg-slate-900 border border-slate-200
dark:border-slate-800`), espaçamento e tipografia iguais aos das outras
páginas. No celular, tudo empilha sem rolagem horizontal.

### 3.1 Cartão de visão geral (topo)

- Título "Armazenamento" + subtítulo curto: "Espaço que o PaperDash
  ocupa neste aparelho".
- **Número grande**: total usado (de `storage.estimate()`), com
  "de ~X disponíveis para o PaperDash" (quota) ao lado em texto menor.
- **Barra de composição** horizontal segmentada e arredondada: código dos
  módulos baixados · dados dos módulos · núcleo e compartilhado · outros/
  overhead. Cada segmento com a cor do seu grupo e legenda embaixo com
  nome + valor. Segmento menor que ~1% some da barra mas continua na
  legenda.
- Linha de estado de persistência (seção 2.2): ícone de escudo +
  "Protegido contra limpeza automática" ou, se não, texto + botão
  **"Proteger dados"** que chama `navigator.storage.persist()` e
  atualiza o estado (se o navegador negar, toast explicando que a
  decisão é do navegador).
- Botão **Atualizar** (só símbolo, setas circulares) no canto do cartão:
  recalcula tudo (a medição de dados pode levar um instante — mostrar
  estado de carregando nos valores, sem travar a tela).

### 3.2 Cartão de memória (RAM/heap)

- Título "Memória agora".
- Se `performance.memory` existir: número grande do heap usado
  (`usedJSHeapSize` formatado), barra fina heap usado × heap total
  (`totalJSHeapSize`), e a nota de honestidade da seção 2.1 em texto
  pequeno. Atualiza a cada 2 s com a página aberta.
- Se `measureUserAgentSpecificMemory` estiver disponível (cross-origin
  isolado), mostrar também o total dela, rotulado à parte.
- **Módulos carregados nesta sessão**: fileira de selos com o nome de
  cada módulo cujo JS já executou desde que o PaperDash abriu (selo
  cheio = carregado; selo vazado/cinza = ainda não aberto). Nota curta:
  "Módulos abertos continuam na memória até recarregar a página, mesmo
  trocando de aba." (É verdade hoje: não há descarregamento de módulo, e
  este plano não promete um — ver seção 15.)
- Se nada for mensurável (Firefox/Safari): o cartão mostra só a
  explicação da seção 2.1 e os selos de módulos carregados.

### 3.3 Lista de módulos

Um cartão por módulo (ou um cartão único com linhas separadas — preferir
linhas num cartão só, mais fácil de escanear), ordenado por peso total
decrescente, com o núcleo agrupado no topo:

- **Linha do núcleo** ("Núcleo do PaperDash — Visão Geral, Seções,
  Glossário, Cofre, Críticas e Estudo Ativo"): ícone genérico do app,
  peso de código (shell + estudo + vendor compartilhado, detalhado ao
  expandir), peso de dados (`papers` + `user_states`), selo **"Núcleo"**,
  nenhuma ação de excluir. Ação disponível: **Limpar dados** apenas na
  fase 3 e com o aviso mais forte da página (apaga papers e progresso —
  seção 7.3).
- **Linha de cada módulo baixável** (Lousa, Quadro, PDF, C/C++, Markdown,
  LaTeX, SPICE): ícone e nome do módulo (reaproveitar `icon`/`label` de
  `MODULES`), e:
  - **Estado**: selo "Baixado" (verde/índigo), "Não baixado" (cinza) ou
    "Atualização disponível" (âmbar — quando o cache guardado é de uma
    versão anterior do app, seção 8.4).
  - **Pesos**: "Código 495 KiB · Dados 1,2 MiB" em texto secundário; se
    não baixado, código mostra o tamanho do download ("Baixar ocupa
    ~495 KiB") em vez de zero.
  - **Barra fina** proporcional ao peso total do módulo em relação ao
    maior, para leitura visual rápida.
  - **Ações** (botões só com símbolo + `title`/`aria-label`, no padrão
    do app; no celular, alvo de toque ≥ 40px):
    - Baixado: **Excluir** (lixeira) e, no menu "⋯" da linha, **Limpar
      dados** e **Ver detalhes**.
    - Não baixado: **Baixar** (seta para baixo) como botão principal da
      linha; **Limpar dados** continua no menu "⋯" se houver dados
      guardados (dá para apagar dados de módulo excluído sem baixar).
    - Atualização disponível: **Atualizar** (setas circulares) no lugar
      do Baixar, e Excluir no menu.
  - **Detalhes expansíveis** (tocar na linha ou em "Ver detalhes"):
    lista dos arquivos do módulo com peso individual, stores/chaves de
    dados com nº de registros e peso estimado, e a data em que foi
    baixado. É a tela de "prova" dos números — o Gabriel gosta de
    conferir.
- **Subitem do SPICE**: dentro dos detalhes (e como linha própria
  indentada, se o desenho pedir), "Motor ngspice WASM — 9,66 MiB" com
  Baixar/Excluir próprios, reaproveitando `downloadWasmForOffline()` e o
  cache `paperdash-spice-wasm-v1` que já existem. Excluir o SPICE
  pergunta separadamente se o motor WASM vai junto (padrão: sim, é o
  maior peso; mas quem usa SPICE com frequência pode querer manter).
- **Extras do shell** (Player de música com `audio_tracks`, Biblioteca,
  Backup/sync): linhas informativas com peso de código e de dados, selo
  "Parte do app", sem excluir nesta versão do plano. A música merece a
  linha: `audio_tracks` guarda arquivos de áudio inteiros e pode ser o
  maior dado do usuário sem ele perceber.

### 3.4 Tela de módulo não baixado (ao tocar na aba)

Quando o usuário abre a aba de um módulo não baixado, `renderActiveModule()`
mostra, no lugar do módulo, um cartão centralizado no padrão do estado
vazio atual (`buildEmptyStateHTML()`, `js/app.js:3172`): ícone grande do
módulo, nome, "Este módulo não está baixado neste aparelho.", o peso do
download, nota de que os dados dele estão guardados (se houver: "Seus
dados (X) continuam salvos."), botão principal **"Baixar e abrir"** e
botão secundário "Voltar". Offline: botão desabilitado com o texto
"Conecte-se à internet para baixar este módulo uma vez. Depois ele
funciona offline." Durante o download: barra de progresso real (arquivos
baixados/total — o Cache API não dá progresso por byte, então progresso
por arquivo, honesto) e botão Cancelar.

### 3.5 Confirmações

Reaproveitar o padrão de modal de confirmação do app. Textos exatos
importam (o usuário precisa entender o que perde):

- Excluir módulo: "Excluir o {módulo}? Serão liberados {peso} de código.
  Seus dados ({pesoDados}) **não** serão apagados e voltam ao baixar de
  novo." Botões: Cancelar / Excluir.
- Limpar dados: "Apagar os dados do {módulo}? Isso apaga {descrição
  concreta: ex. 'todos os quadros e cartões'} ({peso}) deste aparelho e
  **não tem volta**. O módulo continua baixado." Botões: Cancelar /
  Apagar dados (vermelho). Para o núcleo e para dados grandes, exigir
  digitar o nome do módulo ou segurar o botão — decidir no protótipo;
  no mínimo, confirmação em dois passos.

## 4. Manifesto de módulos (a fonte única da verdade)

Hoje o conhecimento "quais arquivos são de qual módulo" não existe em
lugar nenhum: está implícito nos loaders de `js/app.js`, na lista
`PRECACHE_ASSETS` do `sw.js` e nas tags `<script>` do `index.html` — três
listas que já precisam ser mantidas em sincronia na mão. Este plano cria
**um manifesto único** do qual as três passam a derivar (ou, no mínimo,
contra o qual são conferidas).

### 4.1 Arquivo e formato

Novo arquivo `js/module-manifest.js`, pequeno, carregado no shell (antes
de `js/app.js`) e também importável pelo service worker via
`importScripts("./js/module-manifest.js")` no topo do `sw.js`. Para
funcionar nos dois contextos, ele só anexa um objeto global, sem usar
`window` nem `self` diretamente:

```js
// js/module-manifest.js — fonte única: módulos, arquivos, dados.
(function (root) {
  root.PAPERDASH_MODULE_MANIFEST = {
    version: "1.9.3",          // acompanha a versão do app
    modules: [
      {
        id: "spice",
        kind: "downloadable",  // "core" | "downloadable" | "extra"
        assets: ["./js/spice-studio.js", "./js/spice/spice-utils.js", /* … */],
        data: {
          idb: [{ db: "PaperDashDB", stores: ["circuits", "spice_models"] }],
          localStorage: ["paperdash_spice_prefs_v1", "paperdash_spice_active_v1"]
        },
        subitems: [
          { id: "spice-wasm", label: "Motor ngspice WASM",
            cacheName: "paperdash-spice-wasm-v1",
            assets: ["./vendor/ngspice-wasm/ngspice-engine.mjs",
                     "./vendor/ngspice-wasm/ngspice.wasm"] }
        ]
      },
      // …
    ],
    shared: { /* vendor usado por mais de um módulo — seção 4.3 */ }
  };
})(typeof self !== "undefined" ? self : this);
```

Cada entrada de módulo declara: `id` (igual ao de `MODULES`, quando é
aba), `kind`, `assets` (caminhos relativos exatamente como no precache),
`data` (stores do IndexedDB e chaves do `localStorage` que pertencem a
ele) e, quando houver, `subitems` com cache próprio. O manifesto **não**
duplica `label`/`icon` (isso continua em `MODULES`); para extras sem aba
(música, biblioteca), o manifesto traz `label` próprio.

### 4.2 Classificação dos módulos

| id | kind | Assets exclusivos (resumo) | Dados |
|---|---|---|---|
| overview/sections/glossary/vault/results/study | core (um item só, "núcleo") | shell + `js/app.js`, `js/study-modules.js`, `js/tutorial-data.js`, `js/typing-rise.js`, `styles.css`, Tailwind, fontes, ícones | `papers`, `user_states` |
| board (Lousa) | downloadable | `js/board-editor.js`, `js/board-editor/*`, `js/collab.js` | `boards`, `board_assets`; chaves `paperdash-board-*` |
| kanban (Quadro) | downloadable | `js/kanban-board.js` | `kanbans`; `paperdash-kanban-prefs-v1` |
| pdf | downloadable | `js/pdf-viewer.js`, `vendor/pdfjs/*` | `pdfs`, `pdf_annotations`; chaves `paperdash-pdf-*`, split |
| cpp | downloadable | `js/cpp-studio.js` | `paperdash-cpp-studio-standalone`, `paperdash-cpp-debug-width` |
| markdown | downloadable | `js/markdown-studio.js` | `paperdash_md_studio_v1` (documentos!) |
| latex | downloadable | `js/latex-studio.js` | `PaperDashLatexDB` (`projects`, `snapshots`); `paperdash_latex_prefs_v1` |
| spice | downloadable | `js/spice-studio.js`, `js/spice/*` (+ subitem WASM) | `circuits`, `spice_models`; chaves `paperdash_spice_*` |
| music (extra) | extra | `js/music-player.js` | `audio_tracks`; `paperdash-music-prefs` |
| library/backup (extra) | extra | `js/library-explorer.js`, `js/gdrive-sync.js`, `js/folder-sync.js` | `paperdash-library-folders`, `paperdash-gdrive-client-id`, `PaperDashFolder/handles` |
| storage | core | `js/storage-manager.js`, `js/module-manifest.js` | `paperdash-module-state-v1` (seção 6.1) |

### 4.3 Vendor compartilhado (o problema dos 3,98 MiB)

KaTeX, Mermaid, Marked, DOMPurify e html2canvas são usados por mais de
um módulo (estudo renderiza KaTeX/Markdown; Markdown usa todos; Lousa tem
blocos Markdown/LaTeX; LaTeX usa KaTeX). Regras deste plano:

- **Fase 1–2**: vendor compartilhado conta como **núcleo** na tela
  ("Bibliotecas compartilhadas", dentro do cartão do núcleo, detalhado
  arquivo a arquivo). Nenhum módulo, ao ser excluído, leva vendor
  compartilhado junto. Simples e seguro.
- **Ganho imediato mesmo assim**: tirar o **Mermaid (~3,18 MiB)** e o
  **html2canvas (~194 KiB)** do carregamento inicial (`defer` no
  `index.html`) e carregá-los sob demanda com `loadScriptOnce()` na
  primeira renderização que precisar deles (Markdown/Lousa/estudo). Isso
  não libera espaço em disco (continuam no precache do núcleo), mas corta
  ~3,4 MiB de JS parseado na abertura — ganho de memória/tempo real, que
  é parte do espírito do pedido. KaTeX/Marked/DOMPurify são menores e
  usados cedo; ficam como estão.
- **Fase 3 (opcional)**: transformar vendor compartilhado em itens
  baixáveis com contagem de dependências (só exclui quando nenhum módulo
  baixado depende dele). Só vale se o Gabriel quiser espremer os últimos
  MiB; a complexidade (grafo de dependências, estados intermediários) não
  se paga nas primeiras fases. Registrar como decisão consciente, não
  esquecimento.

## 5. Como medir (código, dados, total)

Toda a medição vive em `js/storage-manager.js` e só roda quando a página
de Armazenamento abre ou o usuário toca em Atualizar. Nada de medir em
segundo plano nem a cada abertura do app.

### 5.1 Total e quota

```js
const { usage, quota, usageDetails } = await navigator.storage.estimate();
const persisted = await navigator.storage.persisted();
```

Guardar também o resultado anterior em memória para a tela não piscar
valores ao reabrir na mesma sessão.

### 5.2 Peso de código por módulo

Para cada módulo, somar os bytes das respostas guardadas nos caches
dele (seção 8: cache do núcleo para o núcleo, `paperdash-module-<id>-*`
para baixáveis, `paperdash-spice-wasm-v1` para o subitem):

```js
async function cacheWeight(cacheName) {
  const cache = await caches.open(cacheName);
  let total = 0; const files = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    const size = res ? (await res.clone().blob()).size : 0;
    total += size; files.push({ url: req.url, size });
  }
  return { total, files };
}
```

Notas: `blob().size` é o tamanho descomprimido guardado — é o número
certo para "quanto ocupa". Ler todos os blobs do precache (~9 MiB, ou
~19 MiB com o WASM) é rápido o bastante para uma tela de configurações,
mas faça em sequência com `await` e mostre estado de carregando; não
paralelize dezenas de leituras. Para módulo **não baixado**, o peso
mostrado como "tamanho do download" vem de uma tabela de tamanhos
declarada no manifesto (gerada na mão a cada release — seção 12) ou, se
online, de um `HEAD` por asset somando `Content-Length` (comprimido,
portanto menor que o ocupado; rotular "download de ~X"). Preferir a
tabela do manifesto: funciona offline e é o número que vai ocupar.

### 5.3 Peso de dados por módulo

IndexedDB não expõe tamanho por store. Estimativa por serialização,
store a store, com cursor (nunca `getAll()` de store grande de uma vez —
`pdfs` e `audio_tracks` guardam arquivos inteiros):

```js
function recordBytes(value) {
  if (value == null) return 0;
  if (value instanceof Blob) return value.size;
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  // objetos: JSON em UTF-8 é a aproximação padrão
  return new TextEncoder().encode(JSON.stringify(value)).length;
}
// percorrer a store com cursor, somando recordBytes de cada campo
// relevante e contando registros; ceder a thread a cada N registros
// (await new Promise(r => setTimeout(r))) para a tela não travar.
```

- Campos `Blob`/`ArrayBuffer` (PDF, áudio, assets da Lousa, imagens de
  capa do Quadro dentro dos registros) contam pelo tamanho real — são
  justamente os dados grandes, e aí a estimativa é boa.
- Objetos contam pelo JSON: subestima o overhead real do IndexedDB
  (índices, chaves, páginas) e ignora compressão interna. Por isso o
  rótulo na tela é "Dados (estimado)" e o resíduo contra o
  `estimate()` aparece como overhead (seção 2.2).
- `localStorage`: somar `(chave.length + valor.length) * 2` (UTF-16) das
  chaves do módulo. Para o Markdown isso é o peso dos documentos — não
  tratar como "preferência" na tela.
- Cache de medição: guardar o resultado em memória com timestamp;
  recalcular só no Atualizar ou ao voltar à página depois de ações
  (baixar/excluir/limpar invalidam o cache).

### 5.4 Memória (heap)

```js
const mem = performance.memory; // pode ser undefined
// mem.usedJSHeapSize / mem.totalJSHeapSize / mem.jsHeapSizeLimit
```

Atualizar a cada 2 s com a página visível (`document.visibilityState`),
limpar o timer ao sair da aba. Módulos carregados na sessão: testar a
presença dos globais conhecidos (`window.SpiceStudio`,
`window.MarkdownStudio`, `window.LatexStudio`, `window.CppStudio`,
`window.PDFViewer`, e para os eager — Lousa/Quadro/estudo — considerar
carregados desde a abertura até virarem lazy na fase 2; depois disso,
marcar no loader quando cada um carregar pela primeira vez, num registro
`APP.loadedModules` em `js/app.js`).

## 6. Baixar e excluir módulos

### 6.1 Estado instalado

Duas fontes, com papéis distintos:

- **Cache Storage é a verdade**: módulo baixado ⇔ existe o cache
  `paperdash-module-<id>-v<versão>` com todos os assets do manifesto.
  Se o navegador despejar caches sob pressão, a página reflete a
  realidade na próxima medição, sem estado fantasma.
- **Registro leve no `localStorage`** (`paperdash-module-state-v1`):
  `{ [id]: { installedVersion, installedAt } }` — serve para mostrar
  "baixado em 22/12" e detectar atualização disponível sem abrir cache
  por cache na abertura do app. Na abertura, `js/app.js` lê só este
  registro (barato) para saber quais abas mostram a tela de "não
  baixado"; a página de Armazenamento reconcilia registro × caches ao
  medir e corrige divergências.

### 6.2 Baixar

1. Abrir/criar o cache `paperdash-module-<id>-v<versãoAtual>`.
2. Baixar os assets do manifesto um a um com `cache.add()` (ou `fetch` +
   `cache.put`), atualizando a barra de progresso por arquivo; em erro
   de rede, apagar o cache parcial, manter o estado "não baixado" e
   mostrar o erro com opção de tentar de novo. Download parcial nunca
   conta como instalado.
3. Gravar o registro (`installedVersion`, `installedAt`), atualizar a
   navegação e, se o download veio da tela "Baixar e abrir", abrir o
   módulo em seguida.
4. Subitem WASM do SPICE: reaproveitar `downloadWasmForOffline()`
   existente em vez de duplicar a lógica.

### 6.3 Excluir

1. Confirmação com os textos da seção 3.5.
2. `caches.delete()` do(s) cache(s) do módulo (todas as versões
   `paperdash-module-<id>-*`); no SPICE, conforme a escolha do usuário,
   também o `paperdash-spice-wasm-v1`.
3. Remover do registro; a aba continua visível na navegação (com um
   indicador discreto de "não baixado", ex.: ícone esmaecido + pontinho),
   porque esconder a aba faria o usuário "perder" o módulo — quem quiser
   esconder já tem o recurso de abas ocultáveis das Configurações.
4. **Se o módulo estiver carregado na memória** (foi aberto nesta
   sessão), excluir o código não o descarrega: ele continua funcionando
   até recarregar a página. Avisar no toast: "Código excluído. O módulo
   continua aberto até você recarregar o PaperDash." Não tentar
   descarregar JS já executado — não é possível de forma confiável.
5. Dados não são tocados (seção 7 é outra ação).

### 6.4 Pré-requisito: Lousa e Quadro precisam virar lazy

Hoje `js/board-editor.js` + 17 arquivos e `js/kanban-board.js` entram
nos 34 scripts `defer` do `index.html` e o código deles roda na abertura
(registram globais, listeners etc.). Para serem excluíveis:

- Criar `loadBoardModule()` / `loadKanbanModule()` no padrão dos loaders
  existentes (`loadMarkdownStudioModule()` etc.), carregando os scripts
  em sequência com `loadScriptOnce()`; tirar as tags do `index.html`.
- Auditar dependências cruzadas antes: outros módulos chamam coisas da
  Lousa/Quadro sem a aba aberta? (Links do PDF para cartão/bloco —
  v1.9.3 —, "Gerar das Seções" do Quadro, integração Markdown↔Lousa
  planejada.) Cada chamada dessas precisa de guarda
  (`typeof KanbanBoard !== "undefined"`) ou de carregar o módulo sob
  demanda — e, se o módulo estiver **excluído**, o link deve mostrar a
  tela de baixar em vez de quebrar. Listar todos esses pontos no código
  antes de mexer; é o risco principal da fase 2.
- O mesmo cuidado, menor, vale para `js/collab.js` (colaboração da
  Lousa): vai junto no pacote da Lousa.
- Benefício colateral: a abertura do PaperDash fica ~1,35 MiB de JS mais
  leve para todo mundo, mesmo quem nunca excluir nada.

## 7. Limpar dados de um módulo (ação destrutiva separada)

### 7.1 Regras gerais

- Só na fase 3, depois que baixar/excluir estiver estável.
- Confirmação forte (seção 3.5), descrição concreta do que some, peso
  estimado, e sugestão de backup antes quando fizer sentido (o PaperDash
  já tem exportar backup/Biblioteca — apontar para lá no modal).
- Limpar dados **não** exclui o módulo nem o contrário; as duas ações
  aparecem separadas no menu da linha.
- Depois de limpar, se o módulo estiver carregado na memória com dados
  em variáveis globais, ele pode regravar por cima ao salvar qualquer
  coisa. Mitigação: após limpar dados de módulo carregado, pedir para
  recarregar a página (toast + botão "Recarregar agora") — ou, melhor,
  só permitir limpar dados de módulo não carregado nesta sessão e
  explicar o porquê. Preferir a segunda: é previsível.

### 7.2 O que cada limpeza apaga

| Módulo | Apaga | Observação |
|---|---|---|
| Lousa | stores `boards`, `board_assets`; chaves `paperdash-board-*` | assets são imagens dos quadros |
| Quadro | store `kanbans`; `paperdash-kanban-prefs-v1` | capas com imagem moram nos registros |
| PDF | stores `pdfs`, `pdf_annotations` | o PDF ativo e as marcações |
| C/C++ | `paperdash-cpp-studio-standalone` | snapshot do editor |
| Markdown | `paperdash_md_studio_v1` | **são os documentos** — aviso reforçado |
| LaTeX | `PaperDashLatexDB` inteira (`projects`, `snapshots`); prefs | fechar conexões antes de `deleteDatabase` |
| SPICE | stores `circuits`, `spice_models`; chaves `paperdash_spice_*` | modelos `.model/.subckt` do usuário |
| Música (extra) | store `audio_tracks`; `paperdash-music-prefs` | arquivos de áudio importados |
| Núcleo | stores `papers`, `user_states` | papers importados + progresso/notas/flashcards; a ação mais destrutiva da página |

Nunca apagar: `PaperDashFolder/handles` (handle da pasta de backup —
apagar força o usuário a reautorizar a pasta e não libera espaço
relevante), `paperdash-gdrive-client-id` (credencial configurada pelo
usuário) e as preferências do shell (tema, abas, cronômetro). Se um dia
houver "restaurar padrões", é outra funcionalidade, fora daqui.

### 7.3 Implementação

Limpar store = transação `readwrite` com `store.clear()` (não apagar o
banco `PaperDashDB`, que é compartilhado). Para o `PaperDashLatexDB`,
`indexedDB.deleteDatabase()` com tratamento de `onblocked` (conexão
aberta pelo módulo). Chaves do `localStorage`: `removeItem` uma a uma
pela lista do manifesto — nunca `localStorage.clear()`.

## 8. Service worker: do cache único aos caches por módulo

### 8.1 Desenho alvo

- `paperdash-pwa-v<versão>` continua existindo, mas só com o **núcleo**:
  shell, estudo, vendor compartilhado, página de Armazenamento e o
  manifesto. É o precache de instalação — deve cair de ~8,92 MiB para
  algo em torno de **5,2 MiB** (núcleo ~1,23 MiB + vendor compartilhado
  ~3,98 MiB), e menos ainda se o Mermaid virar item baixável na fase 3.
- `paperdash-module-<id>-v<versão>` por módulo baixável, criado **só**
  quando o usuário baixa (ou na migração, seção 10). O `activate` passa
  a preservar caches com prefixo `paperdash-module-` e
  `paperdash-spice-wasm-`, apagando só caches antigos do núcleo e
  versões antigas de módulo que já tenham substituta baixada.
- O `sw.js` importa o manifesto (`importScripts`) para saber a qual
  módulo cada asset pertence, em vez de manter lista própria.

### 8.2 Roteamento no `fetch`

- Asset de módulo baixável: servir do cache do módulo (Cache-First);
  se não estiver lá, ir à rede **sem gravar** no cache do núcleo (senão
  excluir não liberaria nada — o fetch atual grava tudo de volta no
  `CACHE_NAME`). Na prática, com a regra "não baixado não abre"
  (seção 1), esse caminho só acontece em corrida/atualização, mas a
  regra protege a exclusão de ser desfeita em silêncio.
- Asset do núcleo: comportamento atual (Network-First para HTML/JS/CSS
  do app, Cache-First para o resto), gravando só no cache do núcleo.
- WASM do SPICE: comportamento atual, intocado.

### 8.3 Por que não "usar sem baixar"

Se módulo excluído pudesse abrir via rede, o `fetch` precisaria decidir
não guardar nada dele (ok), mas cada abertura baixaria o código de novo
(lento, e offline quebraria sem aviso), e o estado "excluído" viraria
apenas cosmético. O modelo instalar/desinstalar é o que o Gabriel
descreveu ("excluir um módulo", "baixar módulos") e o que o WASM do
SPICE já faz hoje. Fica registrado como decisão.

### 8.4 Atualizações de versão

Hoje cada release sobe o `CACHE_NAME` e o precache inteiro (~9 MiB) é
rebaixado. No desenho novo:

- Release nova sobe a versão do núcleo; o precache do núcleo rebaixa
  (~5,2 MiB) como hoje.
- Módulos baixados ficam na versão antiga e a página mostra
  "Atualização disponível" por módulo; atualizar baixa o cache novo e
  apaga o antigo. Enquanto não atualizar, o módulo antigo continua
  funcionando offline — mas atenção ao **acoplamento**: módulo antigo
  rodando sobre núcleo novo pode quebrar se uma release mudar APIs
  internas compartilhadas (globais de `js/app.js`). Mitigação pragmática:
  se a versão do módulo estiver mais de uma release atrás, a tela de
  abrir o módulo pede a atualização antes (online) ou avisa do risco
  (offline, deixa abrir). Documentar isso no checklist de release:
  mudou contrato interno ⇒ marcar no manifesto `minCoreVersion` do
  módulo.
- Quem nunca abrir a página de Armazenamento não pode ficar com módulo
  velho para sempre sem saber: selo discreto na aba do módulo quando
  houver atualização pendente há mais de uma versão, e o toast de
  atualização do PWA (se existir um dia) menciona os módulos.

## 9. Navegação e estados

- `MODULES` ganha `{ id: "storage", label: "Armazenamento", short:
  "Espaço", icon: … }` no fim; `renderActiveModule()` ganha o ramo
  `storage` no padrão dos lazy (spinner → `loadStorageModule()` →
  `window.StorageManager.renderWorkspace()`); `syncPdfLayout()` trata
  `storage` como página comum (sem trava de tela cheia, rolagem normal).
- Aba de módulo não baixado: ícone esmaecido + pontinho; tocar abre a
  tela da seção 3.4 (não um toast de erro). `switchTab()` não bloqueia;
  quem decide é o `renderActiveModule()` consultando o registro de
  estado (seção 6.1). Links internos para módulos (PDF → cartão/bloco,
  atalhos) passam pela mesma checagem.
- A página de Armazenamento também é acessível por um item nas
  Configurações ("Armazenamento e módulos →"), para quem escondeu a aba.
- Ordem/visibilidade personalizadas das abas continuam valendo; módulo
  novo entra visível no fim para quem já tem ordem salva (o código atual
  já trata ids novos — conferir `getOrderedModules()` em `js/app.js`).

## 10. Migração de quem já usa o PaperDash

Usuários atuais (o Gabriel, antes de tudo) têm **tudo** no cache único
`paperdash-pwa-v192` e nenhum registro de estado. Na primeira abertura
com a versão nova:

1. O service worker novo instala o precache do núcleo (menor) como de
   costume.
2. **Não apagar** o cache antigo de imediato: a página de Armazenamento
   (ou uma rotina única de migração em `js/app.js`, na primeira abertura)
   detecta "sem registro de estado + cache antigo presente" e oferece/
   executa a conversão: copiar os assets de cada módulo do cache antigo
   para `paperdash-module-<id>-v<versão>`, marcar todos como baixados no
   registro, e só então apagar o cache antigo. Resultado: ninguém perde
   o offline de módulo nenhum na atualização, e o estado inicial reflete
   a realidade ("tudo baixado", como sempre foi).
3. Se a conversão falhar no meio (fechou a aba), ela é idempotente:
   rodar de novo completa o que falta, sem duplicar.
4. Quem instalar do zero (primeira vez): baixa só o núcleo; os módulos
   aparecem como "Não baixado" e a primeira abertura de cada um pede o
   download — comportamento novo que precisa estar claro na tela de
   boas-vindas/tutorial. Decisão a confirmar com o Gabriel: para não
   estranhar, a instalação nova pode baixar automaticamente os módulos
   leves (Quadro, C/C++, Markdown, LaTeX — somam ~455 KiB) e deixar só
   Lousa, PDF e SPICE como opt-in. O plano recomenda esse meio-termo.

## 11. Ordem sugerida de implementação (fases)

Cada fase é entregável e testável sozinha; não pular fases, porque a
seguinte depende das garantias da anterior.

- **Fase 1 — só enxergar (sem baixar/excluir).** Manifesto
  (`js/module-manifest.js`), página de Armazenamento completa na parte
  de leitura: visão geral, composição, persistência, cartão de memória
  (heap + módulos carregados), lista de módulos com peso de código (do
  precache atual, atribuído pelo manifesto) e de dados, detalhes por
  módulo. Mermaid/html2canvas fora do carregamento inicial (ganho de
  abertura). Nenhuma mudança no service worker além de importar o
  manifesto (ou nem isso, se a fase 1 não precisar). Critério de saída:
  os números da tela batem com a realidade conferida à mão (seção 14).
- **Fase 2 — baixar/excluir de verdade.** Lousa e Quadro viram lazy
  (seção 6.4, com auditoria de dependências cruzadas); caches por módulo
  e novo roteamento no `sw.js` (seção 8); registro de estado; tela de
  módulo não baixado; ações Baixar/Excluir/Atualizar; migração da
  seção 10; subitem WASM integrado à lista. Critério de saída: excluir
  o SPICE + WASM libera ~10,1 MiB medidos no `estimate()`, e o app
  continua íntegro offline sem ele.
- **Fase 3 — limpar dados e refinamentos.** Limpar dados por módulo
  (seção 7), vendor compartilhado baixável com dependências (se
  aprovado), extras do shell excluíveis (música/biblioteca) se fizer
  sentido, `minCoreVersion` e avisos de atualização. Critério de saída:
  limpar dados de um módulo não afeta nenhum outro (teste da seção 14).

## 12. Mapa exato de arquivos

### Criar

- `js/module-manifest.js` — manifesto (seção 4), incluindo a tabela de
  tamanhos dos assets para o "tamanho do download" offline. **Regra de
  release**: ao publicar versão nova, atualizar `version` e os tamanhos
  (um scriptzinho em `tests/` ou `server/` pode gerar a tabela a partir
  dos arquivos; se não houver script, conferir na mão — tamanho errado
  na tela é bug visível).
- `js/storage-manager.js` — a página: `window.StorageManager` com
  `renderWorkspace()`, medição (seção 5), ações baixar/excluir (fase 2)
  e limpar dados (fase 3), no padrão IIFE dos outros studios.
- `tests/storage/manifest.test.mjs` — teste de sanidade do manifesto:
  todo asset listado existe no repo, nenhum asset de módulo está fora do
  manifesto, ids batem com `MODULES`. (É o teste que impede as três
  listas de dessincronizarem de novo.)

### Modificar

- `index.html` — tag do manifesto antes de `js/app.js`; remover Mermaid/
  html2canvas do `defer` inicial (fase 1); remover as tags da Lousa/
  Quadro/collab quando virarem lazy (fase 2). Nada de modal novo: a
  página é um módulo, não um modal.
- `js/app.js` — item `storage` em `MODULES`; `loadStorageModule()` ao
  lado dos outros loaders; ramo `storage` e checagem de "não baixado" em
  `renderActiveModule()`; condição de habilitado em `renderNavigation()`
  (desktop e mobile); registro `APP.loadedModules`; leitura do registro
  de estado na abertura; item nas Configurações apontando para a página;
  `loadBoardModule()`/`loadKanbanModule()` e guardas de dependência
  cruzada (fase 2).
- `sw.js` — `importScripts` do manifesto; precache só do núcleo;
  preservação dos caches de módulo no `activate`; roteamento por módulo
  no `fetch` (seção 8); bump de versão a cada release, como hoje.
- `styles.css` — só regras novas com prefixo `storage-` (barra de
  composição, selos de estado, linhas de módulo), nos temas claro e
  escuro. Não reorganizar o arquivo.
- `js/spice-studio.js` — expor o estado do WASM (baixado ou não, peso)
  para a página de Armazenamento reutilizar, sem duplicar
  `downloadWasmForOffline()`.
- Módulos que chamam Lousa/Quadro de fora (links do PDF em
  `js/pdf-viewer.js`, etc.) — guardas da seção 6.4, só na fase 2.

### Não modificar

- Os formatos de dados existentes (stores, chaves, schemas de
  import/export): este plano não migra dado nenhum do usuário.
- `server/*` (bridges e colaboração): armazenamento é assunto do
  navegador; o servidor local não entra.
- O comportamento do cache do WASM do SPICE além de expô-lo na lista.

## 13. Riscos e limites (resumo para não tropeçar)

1. **Prometer RAM que não existe.** O maior risco é de produto, não de
   código: se a tela disser "RAM: X MB" sem o rótulo de heap, o número
   vai parecer errado para quem comparar com o gerenciador de tarefas.
   Seguir a seção 2 à risca.
2. **Excluir e o fetch regravar.** Sem a regra da seção 8.2, o service
   worker atual grava de volta no cache tudo que passa pela rede —
   excluir viraria teatro. Testar explicitamente (checklist).
3. **Dependências cruzadas da Lousa/Quadro** (seção 6.4): links do PDF,
   geração de cartões, blocos que chamam outros módulos. Módulo excluído
   precisa degradar para a tela de baixar, nunca para erro de JS.
4. **Módulo antigo sobre núcleo novo** (seção 8.4): sem `minCoreVersion`,
   uma release que mude globais compartilhados quebra módulos não
   atualizados em silêncio.
5. **Medição de dados cara**: percorrer `pdfs`/`audio_tracks`/
   `board_assets` com cursor lendo blobs grandes pode demorar em
   aparelho fraco. Medir sob demanda, com estado de carregando, cedendo
   a thread, e cachear o resultado na sessão.
6. **Quota e despejo**: navegadores podem apagar Cache Storage/IndexedDB
   sob pressão (principalmente sem persistência concedida e em iOS).
   A página deve tratar "cache sumiu" como estado normal (módulo volta a
   "não baixado", dados podem ter sumido) e incentivar backup — não
   como erro.
7. **`file://` e contextos não seguros**: Cache API, service worker e
   `storage.estimate()` exigem contexto seguro (https ou localhost).
   Rodando de arquivo local, a página mostra o que der (dados via
   IndexedDB/localStorage) e explica o resto, sem quebrar.
8. **Tabela de tamanhos desatualizada** no manifesto mostra download
   menor/maior que o real. O teste de sanidade (seção 12) deve conferir
   os tamanhos contra os arquivos e falhar se divergirem além de uma
   tolerância pequena.

## 14. Checklist de conferência

Fase 1 (visualização):

- [ ] Página abre pela aba e pelas Configurações, nos temas claro/escuro,
      desktop e celular, sem rolagem horizontal.
- [ ] Total usado e quota batem (aproximadamente) com o que o navegador
      mostra nas ferramentas de desenvolvedor (Application → Storage).
- [ ] Soma código + dados + overhead fecha com o total exibido; o
      resíduo aparece rotulado, não escondido.
- [ ] Peso de código de cada módulo confere com os arquivos do repo
      (comparar com a tabela da seção 0.3 na versão da implementação).
- [ ] Dados: importar um paper, um PDF e uma música e ver os pesos
      subirem nos módulos certos; apagar pelo app e ver descerem.
- [ ] Heap aparece no Chrome/Android com o rótulo correto e atualiza;
      no Firefox a área mostra a explicação, sem número falso.
- [ ] Selos de "carregado nesta sessão" refletem os módulos abertos.
- [ ] Estado de persistência correto; botão Proteger funciona ou explica
      a negativa.
- [ ] Abertura do app não carrega mais Mermaid/html2canvas (conferir na
      aba Network) e diagramas continuam renderizando ao abrir um
      documento com Mermaid.

Fase 2 (baixar/excluir):

- [ ] Instalação nova baixa só o núcleo (+ leves, se a decisão da
      seção 10 for essa); precache medido confere com o esperado.
- [ ] Atualização de quem já tinha tudo: migração marca todos como
      baixados, nada some offline, cache antigo é removido no fim.
- [ ] Excluir um módulo libera o espaço no `estimate()` e ele **não**
      volta sozinho ao navegar pelo app online (regra da seção 8.2).
- [ ] Módulo excluído: aba mostra tela de baixar; offline, explica;
      online, "Baixar e abrir" baixa com progresso e abre com os dados
      de antes intactos.
- [ ] Excluir o módulo aberto na sessão avisa que ele continua até
      recarregar; depois de recarregar, está excluído de verdade.
- [ ] SPICE: excluir com e sem o WASM; os dois pesos conferem
      (~495 KiB e ~9,66 MiB).
- [ ] Links cruzados (PDF → cartão/bloco) com o módulo alvo excluído
      mostram a tela de baixar, sem erro no console.
- [ ] Release nova: núcleo atualiza, módulos baixados mostram
      "Atualização disponível", atualizar troca o cache e apaga o antigo.
- [ ] Cancelar um download no meio não deixa módulo "meio instalado".

Fase 3 (limpar dados):

- [ ] Limpar dados de cada módulo apaga só o dele (conferir os outros
      módulos um a um depois).
- [ ] Confirmações mostram descrição concreta e peso; núcleo exige a
      confirmação reforçada.
- [ ] Módulo carregado na sessão não pode ter dados limpos sem recarregar
      (ou o fluxo força o recarregamento).
- [ ] Handle da pasta de backup e Client ID do Drive sobrevivem a
      qualquer limpeza.

## 15. Fora de escopo

- Descarregar módulo da memória sem recarregar a página (não é viável de
  forma confiável com scripts globais).
- Fatiar o `styles.css` por módulo para liberar CSS ao excluir.
- Medição de RAM total da aba ou por módulo (impossível — seção 2).
- Gerenciar armazenamento de outros sites/origens, ou do servidor local.
- Backup automático antes de limpar dados (a página aponta para o backup
  existente; automatizar é outro plano).
- Loja de módulos de terceiros / baixar código de fora do repositório:
  "baixar módulo" aqui é só buscar os arquivos do próprio PaperDash que
  já estão no GitHub Pages.

## Apêndice — assinaturas e estruturas sugeridas

Sem protótipo, este apêndice fixa só os contratos entre as peças, para a
IA implementadora não precisar inventar nomes que depois não combinam:

```js
// js/storage-manager.js
window.StorageManager = {
  renderWorkspace(),          // desenha a página em #main-content
  async measureAll(),         // { total, quota, persisted, modules: [...] }
  async downloadModule(id),   // baixa código (fase 2)
  async removeModule(id),     // exclui código, mantém dados (fase 2)
  async clearModuleData(id),  // apaga dados (fase 3)
  isInstalled(id),            // lê o registro de estado (síncrono)
};

// Registro de estado (localStorage "paperdash-module-state-v1")
// { "spice": { "installedVersion": "1.9.3", "installedAt": 1766448000000 } }

// Resultado de medição por módulo
// {
//   id, kind, state: "installed" | "not-installed" | "update-available" | "core",
//   codeBytes,        // guardado no cache (0 se não baixado)
//   downloadBytes,    // tamanho para baixar (manifesto)
//   dataBytes,        // estimado (seção 5.3)
//   dataDetail: [{ source: "PaperDashDB/kanbans", records: 3, bytes: 12345 }],
//   codeDetail: [{ url: "./js/kanban-board.js", bytes: 125311 }],
//   loadedThisSession: true
// }
```

Nomes de cache: núcleo `paperdash-pwa-v<versão>` (como hoje), módulo
`paperdash-module-<id>-v<versão>`, WASM `paperdash-spice-wasm-v1`
(como hoje). Prefixos preservados no `activate` do service worker:
`paperdash-module-` e `paperdash-spice-wasm-`.
