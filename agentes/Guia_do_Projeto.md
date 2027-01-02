# Guia do projeto para agentes de IA

> **O que é:** como o PaperDash está dividido, o que cada arquivo faz e o que é preciso para acrescentar qualquer coisa.
> **Para quem:** todo agente de IA que for mexer no projeto. Leia as partes 1 a 5 antes da primeira mudança.
> **Conferido no código em:** 28/12/2026, versão 1.16.1
> **Se o guia e o código discordarem, vale o código.** Corrija o guia na mesma tarefa (parte 11).

## Como usar

| Você vai | Leia |
|---|---|
| Mexer no projeto pela primeira vez | Partes 1 a 5 |
| Acrescentar algo | Parte 6, para achar a receita certa, e depois a receita na parte 7 |
| Achar onde algo está | Parte 10, o catálogo de arquivos |
| Terminar uma mudança | Parte 8 (conferir) e parte 9 (versão e commit) |
| Escrever ou executar um plano | [Criar_um_Plano.md](Criar_um_Plano.md) |
| Criar ou mudar algo que aparece na tela | [Guia_de_Design.md](Guia_de_Design.md) |

---

## 1. O que é o PaperDash

Um app de estudo e engenharia que roda inteiro no navegador e **funciona sem internet**. Tem leitor de PDF, lousa, quadro de tarefas, editores de C/C++, Markdown e LaTeX, simulador de circuitos com Arduino, modelagem 3D e gráficos.

- **JavaScript puro.** Não há framework, `package.json`, `npm install` nem etapa de build. O arquivo que se edita é o que o navegador carrega.
- **Os dados ficam no aparelho da pessoa**, no IndexedDB e no `localStorage`. Não há servidor na nuvem.
- **É publicado como site estático** no GitHub Pages e também roda por um servidor local em Python.
- **O repositório é público.** Nada de senha, dado pessoal ou documento interno em um commit.

### As dez regras que não se quebram

1. **Não perder dados de quem usa.** Mudou o formato de algo guardado? Leia também o formato antigo.
2. **Funcionar sem internet.** Nada de CDN, fonte ou biblioteca buscada na rede: tudo fica em `vendor/`.
3. **Não editar arquivo gerado.** São cinco: `js/module-manifest.js`, `js/modulos/spice/arduino/arduino-programs.js`, `js/modulos/spice/esp32/esp32-programs.js`, `vendor/avr8js/cpu/instruction-table.js` e o que há em `vendor/esp32/` fora de `fonte/`.
4. **Criou, removeu, renomeou ou moveu um arquivo do app? Rode o gerador** (`py ferramentas/gerar_manifesto.py`).
5. **`base/` e `componentes/` não conhecem nenhum módulo baixável.** Um módulo só usa outro se isso estiver em `usa`, na ficha.
6. **Nomes de pastas e arquivos do app em minúsculas e sem acento.** Exceções: `Skill/` e `Planos/`. O Windows não diferencia maiúsculas; o GitHub Pages diferencia.
7. **Texto de fora só entra no HTML com `escapeHtml()`.** Vale para nome de arquivo, título, JSON importado e tudo que a pessoa digita.
8. **O que a pessoa vê é em português do Brasil**, com frases curtas. Comentários no código também.
9. **Tudo funciona no tema claro e no escuro.**
10. **Não commitar nem enviar sem a pessoa pedir** (parte 9).

---

## 2. Mapa das pastas

```text
PaperDash/
├── index.html              a página do app: cabeçalho, barra lateral, janelas e a ordem dos scripts e estilos
├── boas-vindas.html        a primeira tela, em que se escolhe o que baixar
├── sw.js                   service worker: guarda os arquivos para o uso sem internet
├── manifest.webmanifest    nome, cores e ícones do app instalado
├── AGENTS.md, CLAUDE.md    mandam os agentes de IA lerem este guia
├── agentes/                instruções para agentes de IA: este guia, o guia de design e como criar um plano
├── css/                    estilos, com a mesma divisão do js/
├── js/
│   ├── module-manifest.js  GERADO: todos os arquivos, abas e dados de cada módulo
│   ├── base/               o app sem nenhum módulo
│   ├── componentes/        peças usadas por dois ou mais módulos
│   └── modulos/            uma pasta por módulo
├── ferramentas/            gerador do manifesto, o comando que roda os testes e o que mede o desempenho
├── icons/                  ícones do app instalado
├── server/                 servidor local, compiladores e salas de colaboração (Python)
├── Skill/                  textos para uma IA gerar documentos que o app importa
├── tests/                  testes em Node e Python
├── vendor/                 bibliotecas de terceiros, guardadas no projeto
└── Planos/                 documentos internos; ficam fora do Git
```

`Planos/` só existe no computador do projeto. Não cite esses documentos em commits.

### Os três níveis de `js/`

| Nível | O que tem | Pode usar |
|---|---|---|
| `js/base/` | Banco, projeto aberto, navegação, cabeçalho, backup, carregador de módulos | `base/` e `componentes/` |
| `js/componentes/` | Peças comuns: seletor de cor, imagens, janelas, menu circular, arquivos | `base/` e `componentes/` |
| `js/modulos/<nome>/` | Tudo de um módulo | `base/`, `componentes/` e os módulos declarados em `usa` |

`tests/js/dependencias.test.mjs` acusa quem quebrar essa regra.

### Os módulos

| Pasta | `id` | Tipo | Objeto | Abas |
|---|---|---|---|---|
| `estudo` | `estudo` | núcleo | `StudyModules` | `visao-geral`, `secoes`, `glossario`, `cofre`, `criticas`, `estudo-ativo` |
| `lousa` | `lousa` | baixável, carregado na abertura | `BoardEditor` | `lousa` |
| `quadro` | `quadro` | baixável, carregado na abertura | `KanbanBoard` | `quadro` |
| `pdf` | `pdf` | baixável | `PDFViewer` | `pdf` |
| `cpp-studio` | `cpp` | baixável | `CppStudio` | `cpp` |
| `markdown` | `markdown` | baixável | `MarkdownStudio` | `markdown` |
| `latex` | `latex` | baixável | `LatexStudio` | `latex` |
| `spice` | `spice` | baixável | `SpiceStudio` | `spice` |
| `model3d` | `model3d` | baixável | `Model3DStudio` | `model3d` |
| `graficos` | `graficos` | baixável | `GraficosStudio` | `graficos` |
| `armazenamento` | `armazenamento` | núcleo | `PaperStorage` | `armazenamento` (oculta) |
| `desempenho` | `desempenho` | núcleo | `PerfMonitor` | nenhuma: é uma janela |
| `tutoriais` | `tutoriais` | núcleo | `PaperDashTour` | nenhuma: é uma janela |
| `musica` | `musica` | extra | `MusicFiles` | nenhuma: é uma janela |

- **`baixavel`**: a pessoa escolhe se quer. **O módulo pode não estar no aparelho dela.**
- **`nucleo`**: sempre presente. **`extra`**: sempre presente, sem aba, com dados próprios.
- `js/componentes/arquivos/` também tem ficha, do tipo `extra`, com o id `biblioteca`.
- `js/modulos/_modelo/` é o ponto de partida de um módulo novo. Pastas que começam com `_` ficam fora do app.

---

## 3. Como o app funciona

### 3.1 Da ficha até a tela

```text
modulo.json de cada pasta  →  gerar_manifesto.py  →  js/module-manifest.js
                                                         │
        ┌───────────────────────┬────────────────────────┼─────────────────────┐
   js/base/modulos.js         sw.js                boas-vindas.html       Armazenamento
   (abas e carga)      (o que guardar sem rede)   (o que oferecer)     (tamanho e dados)
```

A **ficha** (`modulo.json`) é a única fonte sobre um módulo: nome, ícone, abas, ordem de carga, dados que guarda, cor e textos das boas-vindas. Os campos estão explicados em [LEIA-ME.md](../js/modulos/_modelo/LEIA-ME.md).

### 3.2 A abertura do app

1. `js/modulos/tutoriais/tour-copy.js` e `js/base/conversao.js` rodam primeiro, antes de qualquer leitura de dados.
2. O `index.html` carrega a base, os componentes e os módulos do núcleo, com `<script defer>`, **na ordem em que estão escritos**.
3. `js/base/inicio.js` abre o banco, vê quais módulos estão baixados e carrega os de `"inicio": true` (Lousa e Quadro).
4. Os arquivos em `abertura` (os `projeto.js`) são carregados sempre, mesmo de módulos não baixados. É por eles que o backup não perde nada.
5. Os outros módulos só são carregados quando a aba é aberta. Os arquivos de `scripts` entram **um por vez, na ordem da ficha**.

### 3.3 O contrato de um módulo

O módulo põe **um** objeto no `window`. A base chama estas funções, se existirem:

| Função | Quando |
|---|---|
| `renderWorkspace(aba)` | **Obrigatória** em quem tem aba comum. Desenha em `#main-content` |
| `leaveProject()` | Antes de trocar de projeto. Grave o que está pendente e feche o que estiver aberto |
| `enterProject()` | Depois de trocar. Esqueça tudo que está na memória |
| `loadForCurrentContext()` | Só para `"inicio": true`: relê os dados do projeto |
| `onThemeChange(aba)`, `onLayoutResize()`, `onNavigationChange()` | Avisos de tema, tamanho e barra lateral |
| `renderSettings(caixa)` | Desenha a seção do módulo nas Configurações |
| `applyPlatformConfig(escolhido)` | O sistema operacional ou o perfil de compilação mudou |
| `radialArea()`, `openMainRadial(x, y)` | O botão Menu circular do topo: a área em que o menu vale agora (ou `null`) e a abertura dele naquele ponto. Um terceiro argumento `true` pede o menu do vazio, mesmo com algo escolhido |
| `elementos` | O que a pessoa cria no módulo, para os comandos de voz darem um ID a cada um (E1, E2…): listar, achar num ponto, selecionar. Exemplo: `js/modulos/lousa/board-ids.js` |
| `isEmptyAt(x, y)` | Se não há nada desenhado naquele ponto. Só para quem usa canvas ou acha os elementos pela posição (3D, SPICE, Lousa de longe); os comandos de voz a usam |
| `arquivos` | `current()`, `all()` e `open(file)`, para a pasta do computador |

### 3.4 Projeto e dados

Um **projeto** é um documento aberto, com tudo o que foi feito nele. O id está em `APP.scopeId`.

| Onde guardar | Quando usar | Como |
|---|---|---|
| `localStorage` | Preferências e textos pequenos | Chave `paperdash-<módulo>-<nome>` |
| `localStorage` por projeto | O mesmo, mas próprio de cada projeto | `projectKey("paperdash-<módulo>-<nome>")` e a chave em `dados.porProjeto` |
| IndexedDB `PaperDashDB` | Registros, listas e arquivos | Tabela em `js/base/dados.js`, com o campo `paper_ref` valendo `projectRef()` |
| Imagens | Qualquer imagem | `ImageStore`, e só o id dela no seu registro |
| Junto do documento | Conteúdo de estudo e progresso | `APP.currentPaper` e `APP.currentUserState` |

Bancos que existem: `PaperDashDB` (o principal), `PaperDashLatexDB` (projetos LaTeX), `PaperDashFolder` (a pasta escolhida para o backup), `paperdash-m3d-cache` (formas 3D já calculadas; pode ser apagado), `PaperDashArquivosVinculados` (o acesso aos arquivos vinculados, só neste aparelho), `PaperDashFontes` (os arquivos de fonte adicionados) e `PaperDashNomesAntigos` (cópia de segurança da conversão da versão 1.15).

**A Lousa grande é gravada em grupos:** com 2.000 elementos ou mais, o registro em `boards` vira um índice, e os elementos ficam em `board_parts`. Leia e grave sempre por `DB.getBoard()`, `DB.saveBoard()` e `DB.deleteBoard()`, que cuidam dos dois formatos.

**Os PDFs** ficam em três tabelas: `pdf_files` (a lista), `pdf_files_data` (o conteúdo) e `pdfs` (só qual está aberto). Use `DB.getActivePdf()`, `DB.getPdfFile()` e `DB.savePdfFile()`, que também leem o formato antigo, de um PDF só.

**As marcações dos PDFs** ficam em `pdf_annotations`, com os pontos dos desenhos em texto, para a gravação não travar com milhares de traços. Leia e grave sempre por `DB.getPdfAnnotations()`, `DB.allPdfAnnotations()` e `DB.savePdfAnnotations()`, que devolvem as listas e leem o formato antigo. **Nunca mude a lista `points` de um traço no lugar:** troque-a por outra. O texto, a caixa, o desenho na página e a miniatura são guardados por lista.

**Armadilha das imagens:** o Armazenamento oferece apagar imagens que ninguém usa. Ele procura o id no `PaperDashDB`, nos projetos LaTeX e no `localStorage`. Um módulo que guarde o id em outro lugar teria a imagem listada como sobra.

### 3.5 Backup

O backup (`js/base/backup.js`) junta uma parte de cada módulo. Cada parte se registra em `projeto.js`, com `ProjectContent.register("id", { ... })`:

| Campo | O que faz |
|---|---|
| `keys` | Chaves dele no arquivo. **Não mude depois de publicar**: quebraria backups antigos |
| `collect(ctx, payload)` | Põe os dados em `payload` e devolve o nome para a mensagem |
| `restore(payload, ctx)` | Grava o que veio e devolve a frase da mensagem |
| `reloads` | `true` se o módulo guarda o projeto na memória |
| `inProgress` | `true` se ele guarda algo junto com o progresso do documento |
| `move(ctx)`, `clear(ctx)` | Mudar de dono e excluir. Obrigatórios para quem usa tabela no banco |
| `warning(paperId)` | O que a exclusão vai apagar, para o aviso |

O `projeto.js` **não pode contar com o objeto do módulo**, que pode não estar carregado. Leia do banco ou do `localStorage`.

### 3.6 Uso sem internet

- `sw.js` guarda o núcleo em um cache (`CACHE_NAME`) e cada módulo baixado em outro (`paperdash-module-<id>-v<versão>`).
- O código vem da rede primeiro e do cache quando não há rede. Bibliotecas vêm do cache primeiro.
- Arquivo fora do manifesto **não funciona sem internet**, mesmo que funcione no teste com rede.
- Bibliotecas grandes têm cache próprio, que sobrevive às versões: `cacheBibliotecas` e `bibliotecas`, na ficha.
- Motores que a pessoa baixa à parte também: o do SPICE e o que tira o fundo de imagens na Lousa, este com os modelos de IA junto (`paperdash-bg-ai-v1`). Os modelos vêm da internet só se a pessoa pedir, e não ficam no projeto.

### 3.7 Servidores locais

São opcionais: o app abre sem eles. Só atendem o próprio computador, menos a sala de colaboração.

| Programa | Porta | Para que serve |
|---|---|---|
| `server/paperdash_server.py` | 8123 | Entrega o app e liga a ponte do LaTeX |
| `server/cpp_bridge.py` | 8765 | Compila e roda C/C++; inclui o ngspice nativo e a compilação para Arduino e ESP32 |
| `server/latex_bridge.py` | 8766 | Compila LaTeX em PDF |
| `server/paperdash_room.py` | 8124 | Salas de colaboração da Lousa e da Modelagem 3D, na rede local |

---

## 4. Como os arquivos de um módulo se juntam

Quase tudo são **scripts clássicos**, que dividem o mesmo espaço global. Um `const` ou `function` solto no topo de um arquivo vira nome global e pode bater com outro.

| Padrão | Onde é usado | Regra ao criar um arquivo |
|---|---|---|
| **A.** O principal cria o objeto; os outros o completam com `Object.assign(Objeto, { ... })` | Lousa, Quadro, Modelagem 3D, Música | O arquivo novo vem **depois** do principal |
| **B.** As partes se juntam em um objeto provisório e o principal monta tudo no fim | PDF (`PDFViewerParts`), Markdown (`MarkdownStudioParts`) | O arquivo novo vem **antes** do principal |
| **C.** Funções puras em um objeto de apoio, lido pelo principal | Gráficos (`GraficosBase`), esboço 3D (`SketchBase`), Markdown (`MarkdownStudioBase`) | Vem **antes** de quem usa |
| **D.** Um objeto por arquivo, em função fechada | SPICE (`window.SpiceUtils`, `window.SpiceSymbols`…), LaTeX | Ordem conforme quem usa quem |
| **E.** Módulos com `import` e `export` | Motor, análises, animação e cena do 3D; peças do Arduino; peças eletrônicas 3D | Não entram em `scripts`: quem os usa importa |

No padrão A, o objeto é um só: **dois membros com o mesmo nome se sobrescrevem sem aviso.** `tests/js/caminhos.test.mjs` acusa a repetição dentro do mesmo arquivo, mas não entre arquivos. Procure o nome na pasta antes de criar um.

---

## 5. Convenções

**Código**

- Siga o arquivo vizinho: nomes, aspas duplas, ponto e vírgula e recuo de 2 espaços.
- Todo arquivo começa com um comentário curto dizendo o que há nele. Comente o motivo, não o óbvio.
- Referência de tamanho: acima de 1.500 linhas, procure uma divisão por assunto. Catálogos de peças e dados podem passar disso.
- Mantenha o fim de linha que o arquivo já tem (LF ou CRLF).
- Antes de escrever uma função comum, procure em `js/base/` e `js/componentes/` (tabela abaixo).
- Conta demorada vai para um Worker, para não travar a tela.
- Nada de `eval` ou `new Function` com texto da pessoa. Contas escritas nos blocos de C/C++ da Lousa: `BoardEditor.compileCppExpr(texto)`, em `blocos-cpp/board-cpp-expr.js`.

**Peças prontas**

| Para | Use | Arquivo |
|---|---|---|
| Escapar texto em HTML | `escapeHtml(texto)` | `js/base/texto.js` |
| Mostrar fórmula e Markdown | `renderRichText`, `renderMarkdownRichText`, `hydrateMarkdownAssets` | `js/base/texto.js` |
| Aviso rápido | `showToast(mensagem, "success" \| "info" \| "warning" \| "error")` | `js/componentes/janelas.js` |
| Abrir e fechar janela | `openModal(id)`, `closeModal(id)` | `js/componentes/janelas.js` |
| Escolher cor, com conta-gotas e recentes (nunca o seletor do navegador) | `ColorPicker.open({ title, initialHex, anchorEl, onApply })`; `.field(input)` e `.strip(faixa, …)`; em menu próprio, `.canPick`, `.pick()` e `.recent()` | `js/componentes/seletor-de-cor.js` |
| Fonte do texto: a linha "Fonte deste módulo" no menu do módulo | `PDFonts.row(id, caixa)`; em canvas e exportações, `PDFonts.family(id)` e o evento `paperdash:fontes` | `js/componentes/fontes.js` e `fontes-tela.js` |
| Guardar e reduzir imagem | `ImageStore.save`, `.load`, `.normalize` | `js/componentes/imagens.js` |
| Vincular um arquivo do computador e reler quando mudar (só Chrome e Edge) | `LinkedFile.pick`, `.read`, `.allow`, `.unlink` e `.hash` | `js/componentes/arquivo-vinculado.js` |
| Lista de opções no visual do app | `initCustomSelects(raiz)` | `js/componentes/pd-select.js` |
| Editor de menu circular | `RadialMenuEditor.open({ ... })` | `js/componentes/radial-editor.js` |
| Menu de contexto circular de um gerenciador de arquivos, com o apertar e segurar (toque e caneta) | `MenuContexto.abrir({ centro, miolo, itens })`, `.em(tile, ponto, caminho)`, `.segurar(grade, { alvoDe, aoCompletar })`, `.peloTeclado` e `.fechar()` | `js/componentes/menu-contexto.js` |
| Mostrar um traço enquanto é feito, em um canvas | `LiveInk.stroke`, `.draw` e `.ahead` | `js/componentes/traco-ao-vivo.js` |
| Microfone para ditar em um campo | Um botão com `data-voice-btn` e `data-voice-target="<id do campo>"`, sem `onclick` (`PaperVoice`) | `js/componentes/voz.js` |
| Gravar e repetir o que a pessoa faz na tela | `PaperGestures.record`, `.begin`, `.find`, `.perform` e `.end` | `js/componentes/gestos.js` |
| Carregar script uma vez só | `loadScriptOnce(src)` | `js/base/modulos.js` |
| Usar outro módulo | `ModuleState.canOpen("id")` e depois `loadModule("id")` | `js/base/modulos.js` |
| Biblioteca sob demanda | `ensureVendor("mermaid")` | `js/base/estado.js` |
| Trocar de aba | `switchTab("id")` | `js/base/navegacao.js` |
| Abrir um PDF | `openPdfData(dados, nome)` | `js/modulos/pdf/divisao.js` |

**Tela**

- **Não fixe a fonte do texto** (`Inter`): herde, ou use `var(--pd-font, Inter)`. Só código e fórmulas têm fonte própria.
- O tema escuro é a classe `dark` no `<html>`. No Tailwind, `dark:`; no CSS próprio, `.dark .minha-classe`.
- **O Tailwind é um arquivo já pronto.** As classes que o app usa e ele não tem ficam em `css/base/utilitarios.css`; uma classe sem regra não faz nada e não dá erro. Usou uma classe nova? Se `node ferramentas/testar.mjs classes` acusar, troque por uma que exista ou escreva a regra nesse arquivo. Se for uma cor `dark:`, acrescente-a em `css/base/tema-escuro.css`: sem ela, vale a cor do claro e o texto some.
- Todo botão só com ícone precisa de `aria-label`. Animações respeitam `prefers-reduced-motion`.
- Canvas transparente por cima da página: nada de `desynchronized`. No tablet, tudo o que está atrás dele fica preto. E nada de `filter` em algo grande que muda a cada quadro: é um desfoque da tela inteira por vez.
- Teste também com a tela estreita e com o PDF ao lado.

**Nomes**

| O quê | Formato | Exemplo |
|---|---|---|
| Pasta e arquivo do app | minúsculas, com hífen, sem acento | `board-frames.js` |
| Chave do `localStorage` | `paperdash-<módulo>-<nome>` | `paperdash-latex-prefs` |
| Classe CSS | prefixo do módulo | `m3d-`, `spice-`, `kb-`, `md-studio-` |
| Documento em `agentes/` | palavras com `_`, em Markdown | `Guia_do_Projeto.md` |

---

## 6. Onde colocar: escolha a receita

| Quero acrescentar | Receita |
|---|---|
| Uma área nova do app, com aba própria | 7.1 Módulo |
| Uma aba dentro de um módulo que já existe | 7.2 Aba |
| Um jeito diferente de trabalhar dentro de um módulo (apresentação, animação…) | 7.3 Modo |
| Uma função, ferramenta ou botão em um módulo | 7.4 Funcionalidade |
| Um arquivo novo em um módulo | 7.5 Arquivo |
| Algo que dois módulos vão usar | 7.6 Componente |
| Algo que o app inteiro usa, sem depender de módulo | 7.7 Função na base |
| Uma janela, um botão no topo, um atalho, uma configuração | 7.8 a 7.11 |
| Estilo | 7.12 CSS |
| Um dado novo para guardar | 7.13 Dados |
| Um campo novo no documento de estudo | 7.14 Documento |
| Uma biblioteca de terceiros | 7.15 Biblioteca |
| Um tipo de arquivo para abrir ou salvar | 7.16 Formato |
| Uma ligação entre dois módulos | 7.17 Ligação |
| Uma conta pesada | 7.18 Worker |
| Algo que precisa de um programa no computador | 7.19 Servidor |
| Edição por várias pessoas | 7.20 Colaboração |
| Elemento, bloco C++, caneta ou fundo na Lousa | 7.21 |
| Componente, modelo, exemplo, placa ou peça do Arduino e do ESP32 no SPICE | 7.22 |
| Forma, operação, peça ou ferramenta no 3D | 7.23 |
| Algo em PDF, LaTeX, Gráficos, Markdown, Quadro, Música ou Tutoriais | 7.24 |
| Um teste | 7.25 |
| Renomear, mover, dividir ou remover | 7.26 |
| Uma medição de desempenho, **só se a pessoa pedir** | 7.27 |

**Na dúvida entre módulo, componente e base**

1. Só um módulo usa? Fica **no módulo**, mesmo que pareça genérico.
2. Dois ou mais usam? Vira **componente**.
3. O app precisa disso mesmo sem nenhum módulo baixado? Vai para a **base**.

### O método que serve para tudo: siga um vizinho

Para acrescentar algo de um tipo que já existe, escolha o item mais parecido e procure o identificador dele no projeto inteiro. **Cada lugar em que ele aparece é um lugar em que o novo pode precisar aparecer.**

| Para acrescentar | Procure por |
|---|---|
| Bloco C++ da Lousa | `cpp-ternary` |
| Forma da Lousa | `hexagon` |
| Peça do Arduino | `hcsr04` |
| Componente do SPICE | `inductor` |
| Forma básica do 3D | `coil` |
| Operação do 3D | `emboss` |
| Ferramenta do esboço | `conic` |
| Peça eletrônica 3D | `keypad_4x4` e `createKeypad4x43D` |
| Botão do topo | `header-perf-btn` e `perf:` |

---

## 7. Receitas

Toda receita termina igual: **conferir (parte 8)** e, se a pessoa pedir, **commitar (parte 9)**.

### 7.1 Um módulo novo

1. Copie `js/modulos/_modelo/` para `js/modulos/<nome>/`, sem o `LEIA-ME.md`.
2. Renomeie `exemplo.js` e troque `exemplo` e `ExemploStudio` em todos os arquivos.
3. Preencha o `modulo.json`. **O `id` não muda mais depois de publicado**: ele está nas preferências e no cache de quem usa.
4. Escreva `renderWorkspace`, `leaveProject` e `enterProject`.
5. Guarda dados que devem ir no backup? Ajuste o `projeto.js`. Não guarda nada? Apague-o e tire `abertura` da ficha.
6. Precisa de CSS? Receita 7.12. De uma tabela? Receita 7.13.
7. Em `tests/base/modulos.test.mjs`, some 1 ao número em `assert.equal(ids.length, 9)`, se o módulo for baixável.
8. Rode o gerador e os testes.
9. Atualize este guia: tabela da parte 2 e catálogo da parte 10.

Aparecem sozinhos: a aba, as boas-vindas, o Armazenamento, o uso sem internet, a troca de projeto e o backup.

**Escolhas da ficha que mudam o comportamento**

| Escolha | Consequência |
|---|---|
| `"inicio": true` | Carrega na abertura. Deixa o app mais lento para todos: evite |
| `"leve": true` | Vem para quem abre o app sem passar pelas boas-vindas. Só para módulo pequeno |
| `precisaDocumento` | A aba só abre com um documento |
| `tela.classe` | Classe no `<body>` enquanto a aba está aberta, para telas que ocupam tudo |
| `"tipo": "nucleo"` | Vai para todos e não pode ser removido. Os arquivos também precisam de `<script defer>` no `index.html`, se devem estar prontos na abertura |

### 7.2 Uma aba nova em um módulo que já existe

1. Acrescente a aba em `abas`, na ficha, com `id`, `label`, `short`, `ordem`, `icon` e `boasVindas`.
2. Trate o novo `id` em `renderWorkspace(aba)`.
3. Em uma aba de estudo, crie `js/modulos/estudo/<aba>.js`, ponha o `<script defer>` no `index.html` junto dos outros e acrescente um `case` em `js/modulos/estudo/estudo.js`.
4. Rode o gerador.

### 7.3 Um modo novo dentro de um módulo

Um modo muda o que o mouse, o teclado e a tela fazem até a pessoa sair dele. Exemplos: apresentação da Lousa, animação e esboço no 3D.

1. **Arquivo próprio**, com `entrar`, `sair` e o desenho do modo.
2. **Um só estado**, no objeto do módulo (por exemplo `apresentando: null`). Nada de espalhar variáveis.
3. **Entrar** fecha os outros modos e menus. **Sair** remove tudo o que o modo criou: ouvintes, elementos, temporizadores e classes no `<body>`.
4. **Esc sai do modo.** Se houver trabalho não salvo, pergunte antes.
5. `leaveProject()` e a troca de aba também saem do modo.
6. Os atalhos do módulo não podem disparar por baixo do modo, nem os do modo fora dele.
7. O que é só do modo **não é gravado** com o conteúdo. O que a pessoa criou nele é, e entra no desfazer.
8. Dê um jeito visível de entrar e de sair, e a ajuda correspondente.

### 7.4 Uma funcionalidade em um módulo

1. Ache o arquivo do assunto no catálogo (parte 10). Assunto novo ou arquivo já grande? Receita 7.5.
2. Escreva a função no objeto do módulo.
3. Ligue-a na tela: barra, menu circular, menu do botão direito ou atalho.
4. Mudou o conteúdo? Passe pelo caminho que já grava e permite desfazer:

   | Módulo | Antes de mudar | Depois |
   |---|---|---|
   | Lousa | `this.pushHistory()` | `this.scheduleSave()` e `this.renderNodesAndSvg()` |
   | Modelagem 3D | `this.change((lista) => { ... })` faz tudo | — |
   | Outros | Veja como a função vizinha faz | — |

5. Item novo em menu circular que a pessoa pode personalizar: quem já salvou o menu dela não o verá sozinho. No 3D, ponha o id em `LATER`, em `js/modulos/model3d/radial-config.js`. No PDF, ele entra sozinho no fim do menu. Na Lousa, veja `addFramesPage` e `renewCadPages`, em `board-radial-menu.js`.
6. Acrescente a ajuda, onde houver: `js/modulos/lousa/board-help.js` ou `js/componentes/header-help.js`.

### 7.5 Um arquivo novo em um módulo

1. Escolha a subpasta pelo assunto. Nome com o prefixo dos vizinhos (`board-`, `kanban-`, `spice-`, `sketch-`…).
2. Comece com um comentário dizendo o que há nele e siga o padrão do módulo (parte 4).
3. Ponha-o em `scripts`, na ficha, na posição certa. Arquivos com `import` não entram na lista.
4. Módulo do núcleo ou `extra` carregado pelo `index.html` (estudo, música, tutoriais): acrescente também o `<script defer>`.
5. **Casos com lista própria:**

   | Arquivo novo | Onde mais registrar |
   |---|---|
   | `studio-*.js` ou `sketch-*.js` do 3D | `scripts` e `compartilhado`, na ficha, e a lista em `js/modulos/lousa/desenho-tecnico/board-cad-sketch.js` |
   | Arquivo do motor 3D (`js/modulos/model3d/motor/`) usado pelo `kernel-worker.js` | Lista `KERNEL`, em `js/modulos/model3d/motor/meshcache.js`. Sem isso, o app reaproveita formas calculadas pela versão antiga |
   | Parte do 3D carregada com `import` ao abrir a tela | `renderWorkspace`, em `js/modulos/model3d/studio-screen.js` |

6. Rode o gerador.

### 7.6 Um componente compartilhado

1. Crie `js/componentes/<nome>.js`, com **um** objeto global.
2. Ele não pode citar módulo nenhum. O que muda de um para outro vem por parâmetro, como em `RadialMenuEditor.open({ ... })`.
3. Ponha o `<script defer>` no `index.html`, junto dos outros componentes.
4. CSS em `css/componentes/<nome>.css` (receita 7.12).
5. Rode o gerador: ele já inclui `js/componentes/*.js`. Uma **subpasta** precisa de ficha própria ou de estar em `inclui` de um módulo.
6. Acrescente-o à tabela de peças prontas (parte 5) e ao `LEIA-ME.md` do modelo.

### 7.7 Uma função na base

1. Ponha no arquivo do assunto. Arquivo novo em `js/base/` precisa de `<script defer>` no `index.html`, **antes** de `js/base/inicio.js`.
2. Nada de nome de módulo. Precisa avisar os módulos de algo? Crie uma função no contrato (parte 3.3) e chame-a se existir.
3. O nome da função é global: confira que não há outro igual. O teste `caminhos` acusa repetição entre os scripts da página.

### 7.8 Uma janela

- **Janela do app** (fundo escurecido, centralizada): o HTML vai no `index.html`, como as outras `*-modal`, e abre com `openModal(id)`. Clique fora fecha com `onclick="if(event.target===this) closeModal('id')"`.
- **Janela de um módulo** (solta, arrastável): o módulo a cria no JS. Prefira esta forma, para o `index.html` não carregar HTML de um módulo que talvez não esteja baixado. O visual de vidro vem de `css/componentes/vidro.css`.
- **Gerenciador de arquivos:** reaproveite as classes `md-studio-files-*` e `md-studio-ex-*`, de `css/componentes/arquivos.css`.
- **Duplo clique num arquivo abre e fecha o gerenciador**; com Ctrl (Cmd no Mac) ele fica aberto. Entrar em pasta não fecha.

Toda janela fecha com Esc e pelo botão ✕, cabe em tela pequena e não guarda estado depois de fechada.

### 7.9 Um botão no cabeçalho

1. O botão vai no `index.html`, em `#header-actions-bar`, com `id` e `data-header-action-id="<chave>"`. A ordem, o arrastar e o encaixe nas bordas já funcionam por esse atributo. O item é o próprio `.nav-icon-3d` ou uma caixa com ele dentro.
2. Ele vem **oculto**: ponha `style="display: none"` no item e acrescente-o a `HEADER_HIDEABLE`, em `js/base/cabecalho.js`. A pessoa o liga nas Configurações. Só o botão de Configurações vem à vista.
3. Ajuda do botão direito: `HELP`, em `js/componentes/header-help.js`, com a mesma chave. Se o botão direito já abre um menu próprio, como no ditado, a ajuda vira um item dele, com `HeaderHelp.open(chave, x, y)`.
4. O código da janela é pesado? Carregue no primeiro clique, como faz `togglePerfMonitor()`.
5. **Para os comandos de voz acharem os botões** (vale para qualquer botão do app): dê a eles `aria-label` ou um `data-` que diga o que fazem. Um atributo que mostra só o estado do momento entra em `STATE_DATA`, em `js/componentes/gestos.js`.

### 7.10 Um atalho de teclado

1. Procure `keydown` no módulo e acrescente no ouvinte que já existe.
2. Só aja com a aba do módulo aberta (`APP.activeTab`) e **nunca** com o foco em campo de texto (`input, textarea, select, [contenteditable='true']`).
3. Não use atalho do navegador (Ctrl+T, Ctrl+W, Ctrl+N, F5) nem os dos tutoriais (Alt+Shift+G e Alt+Shift+P).
4. Mostre o atalho na ajuda do módulo.

### 7.11 Uma configuração

| De quem é | Onde |
|---|---|
| Do app inteiro | `renderAppSettingsOptions()`, em `js/base/configuracoes.js`. Botão liga e desliga: `settingToggle(...)` |
| Fonte do texto de um módulo | `PDFonts.row("<id>", caixa)` no menu dele. Quem fecha o menu com clique fora deve contar `.pd-font-pop` como dentro |
| De um módulo, na janela do app | `renderSettings(caixa)` no módulo e `<div data-module-settings="<id>">` no `index.html` |
| De um módulo, na tela dele | No menu de configurações do próprio módulo |

Guarde em `paperdash-<módulo>-<nome>`, com um valor padrão que mantenha o app como era antes. A mudança vale na hora, sem recarregar.

### 7.12 CSS

1. Módulo: `css/modulos/<nome>.css`. Componente: `css/componentes/<nome>.css`. Do app inteiro: `css/base/`.
2. Ponha o `<link>` no `index.html`, junto dos outros do mesmo tipo. **A ordem importa**: o último vence.
3. Use o prefixo do módulo nas classes. Não mude estilo de outro módulo nem de etiquetas soltas (`button`, `input`).
4. Escreva o tema escuro junto, e siga o [Guia de design](Guia_de_Design.md).
5. Rode o gerador: ele inclui `css/**/*.css` no núcleo.

### 7.13 Um dado novo

**Uma preferência ou texto pequeno:** chave `paperdash-<módulo>-<nome>`. O curinga `paperdash-<módulo>-*`, em `dados.localStorage` da ficha, já a cobre. Se muda com o projeto, use `projectKey()` e acrescente a chave em `dados.porProjeto`: mover e excluir passam a funcionar sozinhos.

**Uma tabela no banco:**

1. Em `js/base/dados.js`: crie a tabela em `open()`, **dentro de um `if (!db.objectStoreNames.contains(...))`**, e suba o número da versão em `indexedDB.open("PaperDashDB", n)`.
2. Acrescente as funções de ler, gravar e excluir ao objeto `DB`.
3. Todo registro que pertence a um projeto leva `paper_ref: projectRef()`. Para ler só os do projeto, `projectRecords(...)`.
4. Funcione também com `DB.available === false`: há uma cópia em memória em `APP`, no `js/base/estado.js`.
5. Na ficha: `dados.idb`.
6. No `projeto.js` do módulo: `collect`, `restore`, `move` e `clear`.
7. Em `js/modulos/armazenamento/sobras.js`: acrescente a tabela a `TABLES`. Sem isso, o conteúdo de documentos excluídos não aparece no Armazenamento.
8. Em `tests/base/app.mjs`: a tabela e a chave dela em `KEYS`. Em `tests/base/backup.test.mjs`: um caso para o dado novo.

**Mudar o formato de um dado que já existe:** aceite o antigo ao ler e grave no novo. Nunca suponha que um campo novo existe. Backups antigos passam pelo mesmo caminho.

### 7.14 Um campo novo no documento de estudo

O documento é um JSON que uma IA também gera. Um campo novo mexe em tudo isto:

1. `newBlankPaper()`, em `js/base/projeto.js`: o valor inicial.
2. `applyPatchToPaper()`, em `js/base/importacao.js`: a operação de `patch` (`<nome>_upsert`).
3. A tela da aba, em `js/modulos/estudo/`: mostrar e editar. Documentos antigos não têm o campo.
4. `Skill/paperDashSkill.md`: o formato, as regras e os exemplos. Se mudar o modo de pedir, `Skill/tutorial.md`.
5. `js/modulos/tutoriais/tutorial-data.js`: o documento de exemplo, se fizer sentido.

Progresso da pessoa (lido, anotações, acertos) não vai no documento: vai em `defaultUserState()`, em `js/base/estado.js`.

### 7.15 Uma biblioteca de terceiros

1. **Pergunte antes de baixar.** Diga o nome, a versão, o tamanho e a licença.
2. Ponha em `vendor/<nome>/`, com o arquivo de licença. A licença precisa permitir a distribuição.
3. Registre onde ela é usada:

   | Quem usa | Onde |
   |---|---|
   | Um módulo | `vendor`, na ficha. Se deve ser carregada antes do código, também em `scripts` |
   | Um módulo, com muitos MB | `bibliotecas` e `cacheBibliotecas` |
   | Um módulo, como opção à parte | `subitens` (exemplos: o motor do SPICE e o que tira o fundo na Lousa). O cache também precisa ser poupado na limpeza de versões, em `sw.js` |
   | Vários módulos | Lista `shared`, em `ferramentas/gerar_manifesto.py`, e `VENDORS`, em `js/base/estado.js`, para carregar só quando preciso |

4. Confira que ela não busca nada na internet ao rodar.

### 7.16 Abrir ou salvar um tipo de arquivo

- **Na pasta do computador:** `arquivos`, na ficha (como reconhecer), e `arquivos`, no objeto do módulo (`current`, `all` e `open`).
- **Ícone do tipo:** `ART` e `BY_EXT`, em `js/componentes/file-icons.js`.
- **JSON próprio:** inclua um campo que o identifique (`"type": "paperdash-<módulo>"`) e a versão do formato. **Não mude esse campo depois de publicar.**
- **Importar:** trate o arquivo como não confiável. Confira o tamanho e os campos, escape os textos e mostre um erro claro.
- **Exportar no 3D:** o botão em `js/modulos/model3d/studio-screen.js`, o formato em `exportModel()`, de `js/modulos/model3d/pecas/tools.js`, e a escrita em `js/modulos/model3d/motor/exporters.js`.

### 7.17 Uma ligação entre dois módulos

1. Confira `ModuleState.canOpen("id")`. Se não estiver baixado, avise e ofereça baixar, sem erro.
2. Carregue com `await loadModule("id")` e use o objeto que ele devolve.
3. Declare em `usa`, na ficha de quem usa: `"usa": { "lousa": "enviar o desenho para a Lousa" }`.
4. Só precisa de uma peça do outro módulo? Transforme-a em componente (7.6).

### 7.18 Uma conta pesada (Worker)

- **3D:** arquivo em `js/modulos/model3d/analise/`, chamado por `studio.background("arquivo.js", mensagem, avanço)`. Exemplos: `analysis-worker.js` e `sim-worker.js`.
- **Outros:** `new Worker("./js/modulos/<módulo>/<arquivo>.js", { type: "module" })`.
- As contas ficam em um arquivo sem tela, para poderem ser testadas no Node.
- Mostre o avanço, permita cancelar e encerre o Worker no fim.

### 7.19 Algo que precisa de um programa no computador

1. Compilador ou motor de C/C++, SPICE ou Arduino: acrescente a rota em `server/cpp_bridge.py`, **nas duas versões** (FastAPI e a de biblioteca padrão), e a lógica em um arquivo à parte, como `spice_bridge.py`.
2. Recurso do próprio app: `server/paperdash_server.py`.
3. Escute só em `127.0.0.1`. Exija o cabeçalho `X-PaperDash` e confira o `Host`, como em `trusted()`.
4. Nada de caminho, comando ou opção vindo da página sem uma lista do que é permitido.
5. O app continua funcionando sem o servidor: mostre como ligá-lo.
6. Teste em `tests/`, sem acessar a internet.

### 7.20 Colaboração

A Lousa e o 3D dividem a mesma sala (`server/paperdash_room.py`). A cada ciclo, o app compara com a última versão e envia só o que mudou.

- Um **campo novo** em um elemento que já existe é sincronizado sozinho, se fizer parte do objeto e couber em JSON.
- Uma **lista nova** precisa entrar em `COLLECTIONS` ou `COLLECTIONS_3D`, no servidor, e em `js/modulos/lousa/collab.js` ou `js/modulos/model3d/collab3d.js`.
- O convidado pode ter outro tema e outra tela: não grave preferências dentro dos elementos.
- A sala só entrega `css/`, `js/`, `vendor/` e `icons/`.

### 7.21 Lousa

**Como ela aguenta muitos elementos.** A pasta `motor/` decide o que desenhar, gravar e guardar no Desfazer. Cinco regras valem para qualquer código novo:

1. **O elemento pode não estar na página.** Só o que está à vista vira HTML. Ache o elemento por `findItem(kind, id)`, e a parte dele na página por `liveEl(kind, id)`, que pode dar `null`. Para o que está em uma região, `entriesIn()`; nunca percorra a Lousa inteira a cada passo de um gesto.
2. **Mudou um elemento, avise.** `renderNodesAndSvg()` confere tudo e serve para uma ação isolada. Em um gesto, use `paintItems([[kind, item]])`, que já avisa, ou `touchItem(kind, item)`.
3. **Desfazer e gravar:** `pushHistory()` antes e `scheduleSave()` depois sempre funcionam. Se você sabe o que vai mudar, `pushHistory([[kind, item]])` e `scheduleSave(true)` não percorrem a Lousa.
4. **De longe, a Lousa é uma pintura.** Todo tipo de elemento precisa do desenho simples, em `motor/board-far-paint.js`.
5. **Precisa da lousa inteira?** Use `BoardIndex.live(id)`. Com um subfluxo aberto ou uma forma própria em criação, `BoardEditor.board` só tem aquela parte.

Operação que pode pegar milhares de elementos: um gerador executado por `runSteps()`, em `motor/board-bulk.js` (vizinho: `removeSteps`). Mexeu no desenho? `node tests/board/navegador.mjs` mede no navegador; peça autorização antes.

**Uma forma nova** (vizinho: `hexagon`)

1. `SHAPE_DEFS`, em `js/modulos/lousa/board-editor.js`: nome, tamanho e cor padrão.
2. O desenho em `js/modulos/lousa/board-render.js`, inclusive nas listas de formas do começo do arquivo.
3. O item no menu, em `js/modulos/lousa/menu-circular/board-radial-menu.js`: `{ id: "shape:<nome>", dragShape: "<nome>", label, icon }`. Arrastar e atalho já funcionam.
4. O desenho dentro de uma forma própria: `edicao/board-custom-shapes.js` e `edicao/formas/board-custom-shape-ports.js`.
5. A ajuda, em `js/modulos/lousa/board-help.js`: chave `shape:<nome>`.
6. O contorno na visão de longe: `farShape`, em `motor/board-far-paint.js`.
7. Confira girar, redimensionar, setas, animação, exportar em PNG, colaboração e a visão de longe.

**Uma forma tridimensional** (vizinho: `solid-pyramid`): um item em `SOLIDS`, em `js/modulos/lousa/edicao/board-solids.js`, com as medidas, o que cada aresta mede (`keys`) e os cantos, faces e arestas. Menu, ícone, setas, redimensionar e edição das medidas saem dali.

**Um bloco de C/C++** (vizinho: `cpp-ternary`)

1. Crie `js/modulos/lousa/blocos-cpp/board-cpp-<nome>.js` com `SHAPE_DEFS`, as portas, o desenho, o valor na tela e a expressão em C++.
2. Ponha-o em `scripts`, junto dos outros blocos.
3. Registre o tipo:

   | O quê | Arquivo, em `js/modulos/lousa/` |
   |---|---|
   | É um bloco de C/C++ | `isCppFlowBlockType`, em `blocos-cpp/board-cpp-defs.js` |
   | Desenho | `blocos-cpp/board-cpp-render.js` |
   | Valor mostrado na tela | `blocos-cpp/board-cpp-eval.js` |
   | Código que vai para o compilador | `blocos-cpp/board-cpp-program.js` |
   | Onde as setas encaixam, e setas sem ponta | `edicao/board-arrows.js` (dois lugares) |
   | Item do menu | `menu-circular/board-radial-menu.js` |
   | Não usar o editor de texto comum | `edicao/board-text-editor.js` e `menu-circular/board-radial-menu.js` (dois lugares) |
   | Tamanho mínimo | `edicao/board-pointer.js` |
   | Botão e atalho de executar | `edicao/board-context-bar.js` e `board-editor.js` |
   | Ajuda | `board-help.js` |
   | Cor na visão de longe | `FAR_CPP_HUES`, em `motor/board-far-paint.js` |

4. O valor da tela e o do programa compilado precisam ser iguais. Teste os dois. O `type` que acompanha o valor (ou `cppType`, se o `type` for só um rótulo) precisa ser o do programa: é ele que diz se `5 / 2` é 2 ou 2,5.
5. Cor de etiqueta ou de nome dentro do bloco: uma das variáveis `--cpp-…`, em `css/modulos/lousa/blocos-cpp.css`, que muda com o tema. Uma cor escura escrita direto no HTML some no tema escuro.

**Ordem, ocultar e travar** (`edicao/board-layers.js`): um elemento novo só precisa entrar na lista dele; sem `z`, nasce por cima. Código que acha elementos pelo ponto usa `visibleFromTop`; código que muda um elemento confere `isLocked`.

**Uma caneta:** `PEN_STYLES` e as camadas do traço, em `js/modulos/lousa/aparencia/board-pens.js`; ajuda `pen:<id>` em `board-help.js`; o risco da visão de longe em `farStroke`, em `motor/board-far-paint.js`. Caneta com textura custa caro para o navegador: veja como o giz vira imagem, em `motor/board-ink.js`. O traço ao vivo é `drawLivePen`; a caneta comum usa `js/componentes/traco-ao-vivo.js`.

**Um fundo:** `BACKGROUND_OPTIONS`, em `js/modulos/lousa/aparencia/board-backgrounds.js`, e o desenho em `css/modulos/lousa/fundos.css`. Fundo escuro nos dois temas leva `dark: true`.

**Uma região** (tamanho de folha ou tela): `FRAME_PRESETS`, em `js/modulos/lousa/edicao/board-frames.js`.

**Uma animação pronta:** `js/modulos/lousa/animacoes/board-anim-presets.js`.

**Um modelo que tira o fundo de imagens:** `LIST`, em `js/modulos/lousa/edicao/board-bg-models.js`, com licença livre, endereço em uma revisão fixa, tamanho e SHA-256. Ele aparece sozinho na janela e no Armazenamento. O texto sobre cada um fica em `CONCLUSIONS`, em `board-bg-remove.js`. Mostre a origem, o tamanho e a licença à pessoa antes.

**A imagem original de um recorte** (`originalAssetId`, no elemento) fica só no aparelho: não vai no arquivo exportado, no backup nem para a sala. Ela pode não existir: confira com `hasOriginalImage()`.

### 7.22 SPICE Studio

**Um componente** (vizinho: `inductor`)

1. `SYMBOLS`, em `js/modulos/spice/esquematico/spice-symbols.js`: tipo, nome, prefixo, categoria, pinos na grade de 20, valores padrão, campos e desenho. Ele entra no menu sozinho, pela categoria.
2. Nome curto do menu: `RADIAL_SHORT_LABELS`, em `spice-schematic-menu.js`, na mesma pasta. Categoria nova: `SPICE_RADIAL_CATEGORIES`, no mesmo arquivo.
3. A linha na netlist: um `case` em `js/modulos/spice/netlist/spice-netlist-gen.js`. Quem tem `.model` ou `.subckt` próprio já é tratado pelo caso padrão.
4. Campo que nenhum outro componente tem: veja em `spice-schematic.js` como os outros são editados.
5. Curva de corrente: `js/modulos/spice/esquematico/spice-probe.js`.
6. Teste no ngspice de verdade, comparando com a conta feita à mão.

**Uma peça na bancada 3D:** com o componente e o desenho 3D prontos, ponha o encapsulamento em `PACKAGES`, no `3d/spice-3d-packages.js`, com os terminais pelo nome, e a peça em `CATALOG`, no `3d/spice-3d-layout.js`. O teste `spice-3d-netlist` confere os nomes com os do desenho. Se ela tem duas pernas moles, ponha o vão mínimo e o máximo em `SPANS`, no `3d/spice-3d-fit.js`, e abra as pernas com `openLegs`, de `materials.js`, no desenho.

**Um modelo digital:** `def(grupo, nome, ...)`, em `js/modulos/spice/modelos/spice-digital-models.js`, e **suba o `VERSION` desse arquivo**: é ele que leva o modelo a quem já usa o app. Teste em `tests/spice/digital-models.test.mjs`, com uma referência escrita à parte.

**Um exemplo:** `spice-templates.js` (analógico) ou `spice-digital-templates.js`, em `js/modulos/spice/exemplos/`. Com `id` novo, ele aparece também para quem já usa o app.

**Um exemplo de Arduino**

1. O `.ino`, o `.hex` e o `.elf` em `tests/spice/arduino/exemplos/`, com o mesmo nome.
2. `node tests/spice/build_arduino_examples.mjs`, que gera o `arduino-programs.js`.
3. O circuito em `js/modulos/spice/arduino/arduino-examples.js`.

**Uma peça para o Arduino** (vizinho: `hcsr04`)

1. O comportamento em `js/modulos/spice/arduino/pecas/<nome>.js`, com `export class` e sem tela.
2. `import` e `CHIPS`, em `js/modulos/spice/arduino/arduino-sync.js`. O que a classe precisa ter está no comentário acima de `CHIPS`.
3. O símbolo em `spice-symbols.js`, com `category: "Microcontroladores"` e `part: true`. O que se ajusta com a simulação rodando vai em `knobs`.
4. A parte elétrica em `spice-netlist-gen.js`: `PART_LOGIC`, a função `<nome>Part` e o mapa que a chama. Avise quando faltar alimentação ou um fio.
5. Tem tela ou parte móvel? `pecas/<nome>-view.js`, em `scripts`, e a chamada em `spice-schematic.js`.
6. O nome curto do menu, um exemplo e um teste `tests/spice/arduino-<nome>.test.mjs`, com a biblioteca de verdade.
7. A mesma peça serve ao ESP32. Conte o tempo em microssegundos, com `uno.us`, e não em ciclos. Só para uma família? Ponha `folder`, com o nome da pasta de `BOARD_FOLDERS`, em `spice-schematic-menu.js`.

**Uma placa com programa** (vizinho: `esp32_devkit`)

1. O símbolo, com `board` e `folder`. No ESP32, também `esp: true`, `io`, `led` ou `lampRgb`, `inputOnly`, `touch`, `usb`, `reset`, `serial`, `straps` e `wire`.
2. A ficha do chip: `avr-chips.js` ou `esp32/esp32-chips.js`.
3. O emulador, com os métodos do `Uno` (`arduino-core.js`), e a família dele, como `AVR`, em `arduino-sync.js`, e `FAMILIES`, em `esp32-core.js`: relógio, tensões, resistência dos pinos e ADC. Outro ESP32 usa o mesmo núcleo: faltam o `.wasm` e a ROM dele em `vendor/esp32/`, e o mapa em `esp32-map.js`.
4. A parte elétrica, na netlist (`espBoard`), e a compilação, em `server/arduino_bridge.py`.

**Um exemplo de ESP32**

1. O código em `tests/spice/esp32/exemplos/`: `.ino` no estilo Arduino, `.c` no estilo ESP-IDF. Com o nome começando por `s3_`, é do ESP32-S3.
2. `node tests/spice/build_esp32.mjs <nome>`, com o pacote do ESP32 instalado pela ponte. Ele gera o `esp32-programs.js` e o programa em `vendor/esp32/exemplos/`.
3. O circuito em `js/modulos/spice/esp32/esp32-examples.js`.

**O emulador do ESP32** é um projeto de terceiros com mudanças nossas. Como refazê-lo está em `vendor/esp32/LEIA-ME.md`.

### 7.23 Modelagem 3D

**Uma forma básica** (vizinho: `coil`)

1. `SHAPES` e `PARAM_LABELS`, em `js/modulos/model3d/model3d-studio.js`. No mesmo arquivo, `restHeight` e `applyTransform`, se a forma não for uma caixa.
2. O sólido em `assemble()`, de `js/modulos/model3d/motor/kernel-worker.js`.
3. O ícone em `studio-radial.js` e em `ICONS`, de `historico/history.js`.
4. Como ela é esticada pelos cantos: `pecas/tools.js`.
5. O id em `LATER`, em `radial-config.js`.

**Uma operação** (varredura, relevo, filete… vizinho: `emboss`)

1. Uma entrada em `SOLID_OPS` e outra em `SOLID_ICONS`. Operação simples: `pecas/solids.js`. Família nova: arquivo próprio em `pecas/`, com `Object.assign(studio.SOLID_OPS, { ... })`, como `modify.js`.
2. O cálculo no motor: `kernel-modify.js`, `kernel-sweep.js`, `kernel-surface.js` ou um arquivo novo (receita 7.5).
3. Ligue o tipo em `kernel-worker.js`: `MODIFY` ou `GROWN` e a lista de acabamentos em `assemble()`.
4. O menu em que ela aparece, o ícone em `history.js` e o id em `LATER`.
5. As medidas ficam no passo, para poder editar depois pelo histórico. Faces e arestas são guardadas por posição relativa.
6. Teste no Node com o motor de verdade: volume, faces e malha fechada. Exemplo: `tests/model3d/kernel-holes.test.mjs`.

**Uma ferramenta de esboço** (vizinho: `conic`), em `js/modulos/model3d/esboco/`

1. `sketch-tools.js`: `TOOLS`, ou `VARIANTS` para uma variante com Shift, Ctrl ou Alt.
2. `TOOL_HINTS`, em `sketch-geometry.js`: a frase de ajuda.
3. `sketch-draw.js` (cliques), `sketch-render.js` (prévia) e `sketch-typed.js` (medida digitada).
4. O id em `LATER`, em `radial-config.js`.
5. **A Lousa usa as mesmas ferramentas no desenho técnico.** Um tipo novo de contorno precisa também de `board-cad-sketch.js` e `board-cad.js`, em `js/modulos/lousa/desenho-tecnico/`.

**Outros itens**

| O quê | Onde, em `js/modulos/model3d/` |
|---|---|
| Peça padrão (parafuso, porca) | `KINDS`, em `motor/standard-data.js`, e a forma em `motor/kernel-standard.js` |
| Material (densidade) | `cena/materials.js` |
| Aparência | `LOOKS`, em `cena/textures.js`. Desenho novo: `DRAW` e `TEXTURES` |
| Janela na faixa Ferramentas | `RIBBON_TOOLS`, em `studio-screen.js`, e a função que a abre |
| Botão deitado na mesa | `TABLE_BUTTONS`, em `studio-windows.js` |
| Simulação ou análise | `analise/`, com a conta sem tela e um Worker (7.18) |
| Tipo de faixa na animação | `animacao/animation-core.js` e `animacao/animation-timeline.js` |

**Uma peça eletrônica 3D** (vizinho: `keypad_4x4`), em `js/componentes/eletronica-3d/`

1. A função `create<Nome>3D()` no arquivo do grupo. Uma unidade é 1 mm; medidas conferidas na folha de dados.
2. Em `index.js`: exporte a função, acrescente a entrada em `SPICE_3D_CATALOG` (`id`, `category`, `label`, `build`) e o tipo em `createComponent3D`.
3. Ela entra sozinha no menu do 3D. Veja o resultado em `preview.html`, na mesma pasta.

### 7.24 Outros módulos

| O quê | Onde |
|---|---|
| Ferramenta de marcação no PDF | `getDefaultMenuItems()` e `handleContextMenuItemClick()`, em `js/modulos/pdf/pdf-context-menu.js` (menu), `marcacoes/pdf-ink.js` (o traço ao vivo e os gestos dele), `marcacoes/pdf-drawing.js` (o traço pronto) e `pdf-gestures.js` (os outros gestos) |
| Botão na barra do PDF | `pdfButton()`, em `js/modulos/pdf/pdf-toolbar.js`; as classes `.pdf-btn`, `.pdf-well`, `.pdf-field` e `.pdf-win` estão em `css/modulos/pdf.css` |
| Marcação nova no PDF exportado | `shapeOf()`, em `js/modulos/pdf/exportar/pdf-export.js`, com teste em `tests/pdf/exportar.test.mjs` |
| Tipo de link do PDF | `js/modulos/pdf/marcacoes/pdf-links.js`, com `usa` na ficha |
| Modelo de projeto LaTeX | `TEMPLATES`, em `js/modulos/latex/documento/latex-templates.js` |
| Símbolo ou comando sugerido no LaTeX | `SYMBOL_GROUPS` e `LATEX_COMMANDS`, no mesmo arquivo |
| Comando que a prévia do LaTeX entende | `js/modulos/latex/documento/latex-parser.js`, com teste em `tests/latex/` |
| Estilo de periódico nos Gráficos | `JOURNAL_STYLES`, em `js/modulos/graficos/graficos-export-tools.js` |
| Função matemática nos Gráficos | `js/modulos/graficos/graficos-expressions.js` |
| Botão de formatação no Markdown | `js/modulos/markdown/markdown-editor.js` e a barra, em `markdown-studio.js` |
| Formato de exportação do Markdown | `js/modulos/markdown/markdown-export.js` |
| Campo no cartão do Quadro | `js/modulos/quadro/cartao/card-modal.js`, `kanban-render.js` e o HTML de `kanban-card-modal`, no `index.html` |
| Opção do C/C++ Studio | `js/modulos/cpp-studio/cpp-studio.js`; comandos por sistema em `js/base/plataforma.js` |
| Item no Armazenamento | Vem da ficha do módulo. A página é `js/modulos/armazenamento/storage-manager.js` |
| Tutorial | Grave pelo próprio app, com o servidor local ligado. **Confira o JSON antes de publicar**: ele guarda preferências de quem gravou |

### 7.25 Um teste

1. `tests/<pasta>/<nome>.test.mjs`, com `node:test` e `node:assert/strict`. O `testar.mjs` o acha sozinho.
2. Comece com um comentário dizendo o que ele garante e como rodá-lo.
3. Teste o comportamento, com números conferidos por outro caminho.
4. Precisa da base e do banco? `openApp()`, em `tests/base/app.mjs`. De um circuito com Arduino? `tests/spice/arduino/board.mjs`. Com ESP32? `tests/spice/esp32/placa.mjs`.
5. Não acesse a internet nem dependa da ordem dos testes.
6. Demora mais de 20 segundos? Ponha o nome em `SLOW`, em `ferramentas/testar.mjs`.
7. Da Lousa? `abrirLousa()` e `montar(tipo, n)`, em `tests/board/carga.mjs`.
8. De um componente que mexe na página? `openPage()`, em `tests/componentes/pagina.mjs`: elementos, eventos, campos e relógio de mentira.

Corrigiu um erro? Escreva antes o teste que falha por causa dele.

### 7.26 Renomear, mover, dividir ou remover

**Mover ou renomear um arquivo:** procure o nome no projeto inteiro (JS, HTML, testes, fichas e este guia), rode o gerador e o teste `caminhos`. Atenção aos caminhos montados na hora: `KERNEL`, em `meshcache.js`, e `background()`, em `js/modulos/model3d/analise/inspect.js`. `import()` e `new URL(..., import.meta.url)` são relativos ao próprio arquivo.

**Dividir um arquivo grande:** só mova o código, sem reescrever. O estado fica no arquivo principal. Compare o objeto antes e depois, membro por membro. Se for preciso mudar variáveis internas para conseguir dividir, pare: isso é reescrever.

**Mudar o `id` de um módulo ou uma chave de dados:** evite. Se for mesmo preciso, siga `js/base/conversao.js`: converta na abertura, guarde uma cópia dos valores antigos, use `idAntigo` na ficha e teste a atualização.

**Remover:** confira quem usa, tire da ficha, do `index.html`, do CSS e dos testes, e rode o gerador. **Os dados da pessoa não são apagados junto**: avise e ofereça exportar. Antes de apagar um arquivo que você não criou, veja o que há nele e pergunte.

### 7.27 Uma medição de desempenho

> **Só quando a pessoa pedir expressamente, e só para aquele pedido.** Terminar uma função, ler esta receita ou ver um número ruim não é um pedido. Sem ele, não meça, não crie medidor, não acrescente ações e não ofereça a cada tarefa.

`ferramentas/desempenho.mjs` mede o código de antes e o de agora lado a lado e diz se o módulo ganhou ou perdeu desempenho. O módulo precisa de um medidor, `tests/<pasta>/<módulo>.medida.mjs`. Os usos de cada opção estão no começo do comando; sem módulo, ele lista os que já têm medidor.

**A pessoa pediu, e o módulo já tem medidor**

1. O pedido veio junto com uma mudança? Rode `--antes` **antes de mexer no código**, e meça no fim. Veio depois? Meça direto: a comparação é com a última rodada.
2. A mudança criou uma função que a pessoa vai usar muito? Acrescente a ação dela ao medidor, antes de medir.
3. Meça: `node ferramentas/desempenho.mjs <módulo>` leva de 1 a 2 minutos; com `--completo`, de 3 a 5. Não rode testes nem outra medição ao mesmo tempo.
4. Mostre o resultado à pessoa, com a pior ação. Sem veredito? O computador estava ocupado: meça de novo.
5. **Piorou?** Pergunte: corrigir ou aceitar? Só use `--aceitar` com o aceite dela e o motivo que ela deu. `--aprovar`, que faz da rodada o novo piso, também é só quando ela mandar.

**O módulo ainda não tem medidor**

1. Copie `tests/quadro/quadro.medida.mjs` para a pasta de testes do módulo e troque o conteúdo. O nome do arquivo é o nome da pasta em `js/modulos/`.
2. **Bancada:** use a dos testes do módulo (parte 10.15). Há mais de uma? A mais leve que abra o módulo: o tempo que ela gasta entra na conta. Leia o código dela e veja o que troca por uma função vazia ou desliga, como a gravação. O que é caro no app tem de rodar de verdade, por uma opção, ou ao menos ser contado.
3. **Volumes:** pequeno (quem começa), médio (meses de uso), grande (o maior uso real) e extremo (dez vezes isso), na unidade que a pessoa entende. O conteúdo é sorteado com semente fixa, nunca um documento dela. Escreva um número de que você não tem certeza como proposta, e diga isso a ela.
4. **Ações:** de 5 a 12. Abrir, as mais repetidas, as que mexem em tudo (buscar, desfazer) e as de que já se reclamou. Inclua ler o que está guardado e o tamanho gravado, este antes das outras do volume: uma ação desfeita pode mudar o tamanho do arquivo.
5. **Cada ação roda centenas de vezes seguidas.** Por isso `voltar` deixa tudo como estava: o conteúdo, a seleção, o Desfazer, os relógios e o que ficou por gravar. Um gesto contínuo, como arrastar, começa em `antes` só quando `i` é 0 ou 1, e é solto em `fim`.
6. `ciclo(m)` abre e fecha o módulo como o app, e `sobras(m)` conta os ouvintes, relógios e Workers ligados.
7. **Veja se tudo funciona**, sem guardar nada. `falhas` tem de sair vazio:
   `node ferramentas/desempenho/medir.mjs . tests/<pasta>/<módulo>.medida.mjs`
8. **Prove que ele enxerga**, sem sujar o histórico: crie uma pasta temporária com uma cópia de `codigo/marco-zero_2026-12-31.tar.gz` dentro e aponte para ela a variável `PAPERDASH_DESEMPENHO`.
   - Em uma cópia do projeto, deixe uma ação 50% mais lenta, com uma espera de metade do tempo dela. Escolha uma de mais de 1 ms: abaixo de 0,4 ms, a margem não acusa 50%. Meça e veja o "PIOROU".
   - Desfaça e meça com **outra** pasta temporária, porque a rodada lenta viraria o ponto de comparação. Tudo tem de sair igual.
9. Meça de verdade, com `--completo` e sem a variável. A primeira rodada de um módulo compara com o **marco zero**, a cópia do código de 31/12/2026.

**O que vai no medidor**

| Parte | O que é |
|---|---|
| `ficha.contagens` e `ficha.tamanhos` | Nome → unidade do que é contado. Nas contagens, uma a mais já é piora; nos tamanhos, a margem é de 2% |
| `ficha.trocados`, `naoMede` e `naoSeAplica` | O que a bancada troca, o que só o navegador mostraria e os grupos que não valem para o módulo, com o motivo |
| `ficha.vendor` | As pastas de `vendor/` que a bancada abre, como `["marked", "katex"]`. Sem isso, elas não vão para a cópia medida |
| `ficha.minutos` | Opcional: quanto a medição e a `--completo` demoram, se for mais que o comum, como `["4 a 6", "de 8 a 12"]` |
| `ficha.pastas` | O código do módulo, se não for só `js/modulos/<módulo>`. Ponha também os arquivos de outros módulos que ele usa: é por aqui que o `--conferir` sabe se o código mudou |
| `preparar(volume, n)` | Abre o módulo com `n` itens e devolve a bancada, `m` |
| `contas(m)` | Os totais contados até agora. O comando faz a diferença |
| `id` | Nunca muda nem é reaproveitado: liga as rodadas antigas às novas |
| `grupo` | `abrir`, `acoes`, `salvar`, `carregar` ou `tamanho` |
| `tipo` | `gesto` (limite de 8 ms), `clique` e `salvar` (50), `abrir` (500) ou `grande` (2.000) |
| `contar` | Quais contas valem nesta ação |
| `antes`, `fazer`, `voltar`, `conferir`, `fim` | O preparo, **só o que a pessoa espera**, o conserto, a prova de que aconteceu e o encerramento, uma vez só. Recebem `(m, i)`: `i` é a vez, e 0 é a da contagem. Só `fazer` entra no tempo, e todas podem ser assíncronas |
| `tamanhos` | Opcional: só nesses tamanhos, como `["medio", "grande"]`. Para uma ação demorada, que no pequeno só gastaria tempo |
| `valor(m)` | No lugar de `fazer`, para um número pronto, como o tamanho gravado |
| `sentido: "maior"` | Mais é melhor |

**Como ler o resultado**

| Aparece | Quer dizer |
|---|---|
| PIOROU ou melhor | Mudou em relação ao código anterior, e a mudança se repetiu ao medir de novo. Com o mesmo código dos dois lados, tudo sai igual |
| ABAIXO | Igual ao anterior, mas pior que o piso: são pequenas perdas que se somaram |
| no geral | A média de todas as ações. Até 5% é variação |
| Cresce rápido demais | O tempo cresce mais que o dobro do que a quantidade cresceu |
| Até onde vai | A maior quantidade em que nenhuma ação passou do limite de conforto. É aproximada: dobra a cada passo, e perto do limite pode variar um passo |

- **Um "igual" não quer dizer que a tela está lisa.** O comando mede a conta em JavaScript, sem navegador: estilo, desenho, imagens e animações não aparecem.
- As margens e os limites ficam em `ferramentas/desempenho/veredito.mjs`. Valem para todos os módulos, e mudá-los exige a pessoa.
- As rodadas ficam fora do repositório, em `Análises/Desempenho/dados/`, ao lado da pasta do projeto. **Nunca apague nem edite uma rodada, nem a cópia do marco zero.**
- A pessoa vê tudo em `Análises/Desempenho/Painel_de_Desempenho.html`, com duplo clique. Cada medição atualiza a página; `node ferramentas/desempenho.mjs --painel` faz isso sem medir. Ela abre do disco, sem servidor: nada de `import`, `fetch` ou Worker.
- Módulo novo no app? Ponha o nome dele em `MODULOS`, em `ferramentas/desempenho/historico.mjs`.

---

## 8. Conferir antes de terminar

```powershell
py ferramentas/gerar_manifesto.py
node --check caminho/do/arquivo.js
node ferramentas/testar.mjs tests/board
node ferramentas/testar.mjs
```

O terceiro comando roda só os testes daquela pasta (os da Lousa ficam em `tests/board`); o quarto roda todos e leva de 3 a 4 minutos. Ele já usa quatro processos: **não rode dois ao mesmo tempo**, porque os do Arduino dividem uma pasta de compilação.

**Testes que protegem a estrutura**

| Se falhar | O que houve |
|---|---|
| `tests/storage/test_manifest.py` | Faltou rodar o gerador, há arquivo fora do manifesto ou um `<script>` no lugar errado |
| `tests/js/caminhos.test.mjs` | Erro de sintaxe, caminho que não existe, nome global ou membro repetido |
| `tests/js/dependencias.test.mjs` | Um módulo usa outro sem declarar em `usa`, ou sobrou uma declaração |
| `tests/base/modulos.test.mjs` | A ficha ou o número de módulos mudou |
| `tests/base/backup.test.mjs` | O formato do backup mudou ou algo deixou de ir nele. **Não ajuste a referência para passar**: entenda o motivo |

**Lista final**

- [ ] Funciona sem o módulo, a internet ou o servidor de que depende, ou avisa com clareza
- [ ] Dados e backups antigos continuam abrindo
- [ ] Trocar de projeto não mistura nem perde nada
- [ ] Desfazer funciona
- [ ] Tema claro, tema escuro e tela estreita
- [ ] Nenhum texto de fora entra sem `escapeHtml()`
- [ ] Testes passando
- [ ] A pessoa pediu uma medição de desempenho? Feita, e o resultado mostrado a ela (7.27). Não pediu? Não meça
- [ ] Este guia atualizado, se a estrutura mudou

**No navegador:** o projeto tem a configuração `paperdash` em `.claude/launch.json`, na porta 8123. **É proibido testar ou conferir no navegador sem permissão explícita da pessoa**, nem em uma aba separada ou em segundo plano. Pedir uma mudança não é dar essa permissão, e a que foi dada vale só para aquele pedido, não para os seguintes. Sem ela, confira pelo código e pelos testes e diga, ao relatar, o que falta olhar na tela. Não pare um servidor que você não iniciou.

**Ao relatar:** diga o que foi feito, o que foi testado e **o que não foi**. Se um teste falhou, mostre.

---

## 9. Versão e commit

**Nunca faça commit ou envio sem pedido.** São três passos, cada um com aprovação:

1. **Proposta:** quantos commits, a versão de cada um e um resumo.
2. **Textos:** as mensagens completas.
3. **Commit e envio**, só quando a pessoa mandar.

Um commit por assunto, e cada um com o app funcionando.

**A versão muda em dois lugares, no mesmo commit:**

- `VERSION`, em `ferramentas/gerar_manifesto.py`, e depois rode o gerador. Ela refaz o cache dos módulos baixados.
- `CACHE_NAME`, em `sw.js`: some 1 ao número. Sem isso, quem já usa o app não recebe a mudança.

O último número sobe a cada commit. O do meio sobe em mudança grande.

**Mudança só em documentos** (`agentes/`, `Skill/`, `AGENTS.md`) não mexe em nenhum dos dois: o commit usa a versão atual. Subir a versão faria todos baixarem os módulos de novo, sem nada novo neles.

**Formato da mensagem**

```text
feat(Lousa): versão 1.15.11

Canetas
- Nova caneta de giz colorido
- A borracha apaga só por onde passa

Correções
- Girar uma imagem não muda mais o tamanho dela
```

- Tipos: `feat`, `fix`, `refactor`, `perf`, `style` e `chore`.
- Entre parênteses, o nome do módulo como aparece no app.
- Tópicos pelo efeito para quem usa, em português e sem jargão. Linhas de até 72 letras.
- No fim, as linhas de autoria que a sua ferramenta pedir.

**Medição de desempenho.** Quem faz o commit confere, mas **nunca mede**. Se a pessoa não pediu medição para a mudança, siga sem cobrar nem sugerir. Se pediu, rode `node ferramentas/desempenho.mjs <módulo> --conferir`, que só lê:

| O que ele diz | O que fazer |
|---|---|
| É do código que está na pasta, e nada piorou | Siga, e cite o ganho na proposta |
| Há piora, já aceita | Siga, e cite a perda e o motivo na proposta |
| Há piora sem aceite | Avise a pessoa. O commit só segue com o aceite e o motivo dela |
| Não foi medido, ficou sem veredito ou o código mudou depois | Avise a pessoa e espere a resposta |

Não sabe se houve pedido? Pergunte a quem fez a mudança ou à pessoa.

**Confira o que vai no commit.** Fique de fora: `Planos/`, tutoriais de teste, arquivos temporários e mudanças que você não fez.

---

## 10. Catálogo de arquivos

Os nomes são relativos à pasta do título. Todo módulo tem também um `modulo.json`, que é a ficha dele. Os que guardam algo no projeto têm um `projeto.js`, que cuida do backup, da mudança de dono e da exclusão.

### 10.1 Raiz e ferramentas

| Arquivo | O que faz |
|---|---|
| `index.html` | A página: cabeçalho, barra lateral, janelas do app e a ordem de estilos e scripts |
| `boas-vindas.html` | Primeira tela: apresenta os módulos e guarda a escolha do que baixar |
| `sw.js` | Guarda os arquivos para o uso sem internet, por módulo, e atualiza os baixados |
| `manifest.webmanifest` | Nome, cores e ícones do app instalado |
| `AGENTS.md` | O essencial para agentes de IA e o caminho deste guia |
| `CLAUDE.md` | Só inclui o `AGENTS.md`, porque o Claude Code procura por este nome |
| `ferramentas/gerar_manifesto.py` | Lê as fichas, confere erros e escreve o manifesto. Guarda a versão do app |
| `ferramentas/testar.mjs` | Roda os testes, quatro por vez, e mostra só o que falhou |
| `ferramentas/desempenho.mjs` | Mede se um módulo ganhou ou perdeu desempenho, com o código de antes e o de agora lado a lado. **Só quando a pessoa pedir expressamente** |
| `ferramentas/desempenho/medir.mjs` | Um lado de uma medição, em um processo só dele |
| `ferramentas/desempenho/veredito.mjs` | As margens, os limites, o veredito de cada medida, o saldo do módulo e o que cresce rápido demais |
| `ferramentas/desempenho/historico.mjs` | Guarda e lê as rodadas, os aceites, as referências aprovadas e as cópias do código, em `Análises/Desempenho/dados/`, fora do repositório. Também copia a página para lá |
| `ferramentas/desempenho/painel/` | A página que mostra os resultados, aberta com duplo clique: `contas.js` (as contas e as frases), `leitura.js` (os arquivos de dados), `pecas.js`, `graficos.js`, `telas.js` e `estilo.css`. **Edite aqui**, e não a cópia |
| `js/module-manifest.js` | Gerado. Lista de arquivos, abas, dados e tamanhos |
| `.claude/launch.json` | Como iniciar o servidor local a partir do Claude Code |

### 10.2 `js/base/`

| Arquivo | O que faz |
|---|---|
| `backup.js` | Exportar, restaurar, mudar de dono e excluir o conteúdo de um projeto (`ProjectContent`) |
| `cabecalho.js` | Título e subtítulo editáveis, progresso de leitura, botões do topo (ordem, soltos, presos às bordas), menu circular do módulo aberto e recolher |
| `configuracoes.js` | Tema e a janela de Configurações |
| `conversao.js` | Converte ids e chaves de antes da versão 1.15 |
| `dados.js` | O banco `PaperDashDB`: tabelas e acesso (`DB`) |
| `estado.js` | O estado na memória (`APP`), o progresso inicial e as bibliotecas sob demanda |
| `importacao.js` | Importar JSON: documento novo, atualização e backup |
| `inicio.js` | A abertura do app |
| `modulos.js` | Quais módulos existem e estão baixados, como carregar e abrir |
| `navegacao.js` | Barra lateral e menu do celular: ordem, abas ocultas, arrastar e trocar de aba |
| `plataforma.js` | Sistema operacional e perfil de programação: comandos e opções de compilação |
| `projeto.js` | O projeto aberto: de quem é cada conteúdo, abrir, trocar, criar e excluir |
| `texto.js` | Escape de HTML, fórmulas, Markdown, links do glossário e diagramas |

### 10.3 `js/componentes/`

| Arquivo | O que faz |
|---|---|
| `cronometro.js` | Cronômetro de estudo e alarme do cabeçalho |
| `file-icons.js` | Ícone de cada tipo de arquivo |
| `header-help.js` | A janelinha que explica os botões do topo, no botão direito |
| `imagens.js` | O depósito único de imagens (`ImageStore`): guardar, carregar e um endereço curto para a página (`url`) |
| `janelas.js` | Abrir e fechar janelas, avisos e animações dos gerenciadores de arquivos |
| `pd-select.js` | Listas de opções no visual do app |
| `popover-arrastavel.js` | A barrinha que aparece ao selecionar um texto |
| `arquivos/fechar-com-esc.js` | Esc fecha o gerenciador de arquivos aberto, antes de qualquer outra função da tecla |
| `toque-com-caneta.js` | Um dedo parado e dois toques com a caneta, ou o contrário: abre o menu circular da Lousa e do PDF |
| `arquivo-vinculado.js` | O arquivo do computador vinculado a um texto do app: escolher, lembrar o acesso neste aparelho (banco `PaperDashArquivosVinculados`, fora do backup) e reler |
| `roda-de-ajuste.js` | Mudar um valor com a roda, o touchpad ou a pinça, sem disparar (`wheelStepper`, `penWidthStep`) |
| `radial-editor.js` | Editor dos menus circulares |
| `arquivos/modelos-de-menu-dados.js` | Modelos do menu circular: o que fica guardado, exportar, importar e backup |
| `arquivos/modelos-de-menu.js` | Janela dos modelos dentro do editor, com prévia. Todo editor ganha o botão; um módulo novo informa `moduleId` e entra em `MODULES` (no arquivo de dados) |
| `radial-sectors.js` | O visual dos menus circulares, os atalhos e a reordenação |
| `menu-contexto.js` | O menu de botão direito dos gerenciadores de arquivos, circular e centrado no item (`MenuContexto`), e o círculo de apertar e segurar |
| `traco-ao-vivo.js` | O traço enquanto é feito, na Lousa e no PDF (`LiveInk`): refaz só a ponta a cada quadro e prevê aonde a caneta vai |
| `seletor-de-cor.js` | A janelinha de escolher cor (`ColorPicker`), o conta-gotas e as cores capturadas (`paperdash-cores-recentes`): aparecem antes do "+" e se apagam segurando |
| `fontes.js` | A fonte do texto (`PDFonts`): a geral, a de cada módulo e as adicionadas (banco `PaperDashFontes`; escolha em `paperdash-fontes`) |
| `fontes-tela.js` | O seletor de fonte, a seção Fonte das Configurações e a linha de cada módulo |
| `gestos.js` | Grava e repete gestos (`PaperGestures`): cliques com qualquer botão, clique duplo, arrastos, teclas, texto, controles e a roda. Guarda qual item foi usado, com várias pistas para achá-lo de novo, e em que ponto dele; no vazio de um desenho, o ponto da área |
| `voz.js` | Ditado por voz e comandos de voz (`PaperVoice`): o reconhecimento do navegador, os modos, o texto provisório, a tecla de falar e a janela que grava ações e as repete por uma frase. Preferências em `paperdash-voz-*`. Os macros (`-comandos` e `-elementos`) vão no backup em parte própria, e restaurar só acrescenta (`backupData` e `restoreBackup`) |
| `typing-rise.js` | O efeito das letras ao digitar e o destaque de sintaxe nos campos |

**`js/componentes/arquivos/`**

| Arquivo | O que faz |
|---|---|
| `auto-backup.js` | Salvamento automático: atualiza, no intervalo escolhido e na troca de documento, a cópia que já existe na pasta |
| `backup-config.js` | Configurações gerais, preferências de todos os módulos e menus do botão direito no backup global |
| `backup-preview.js` | Janela informativa de revisão do backup (tamanho, origem, papel e seleção por estrutura) |
| `disk-folders.js` | A pasta do computador dentro do gerenciador de cada módulo |
| `folder-sync.js` | Backup em uma pasta do computador |
| `library-explorer.js` | A Biblioteca Local, como gerenciador de arquivos |

**`js/componentes/eletronica-3d/`**: peças eletrônicas desenhadas em 3D

| Arquivo | O que faz |
|---|---|
| `index.js` | O catálogo e a função que cria cada peça |
| `materials.js` | Materiais, terminais e placas em comum |
| `textures.js` | Texturas desenhadas por código: faixas de resistor, rótulos, placas |
| `passives.js` | Resistores, capacitores, indutores, potenciômetros e afins |
| `semiconductors.js` | LEDs, diodos, transistores e optoeletrônicos |
| `ics-and-boards.js` | Circuitos integrados, chaves, relé, fontes, Arduino e protoboard |
| `mcus-and-comms.js` | Placas com microcontrolador e módulos de comunicação |
| `sensors-specialized.js` | Sensores |
| `displays-and-hmi.js` | Displays, botões e som de painel |
| `robotics-and-drivers.js` | Motores, drivers e módulos de relé |
| `power-and-panel.js` | Conversores, medidores e conectores de painel |
| `enclosure-hardware.js` | Baterias, ventilador e peças de gabinete |
| `preview.html` | Página para ver todas as peças |

### 10.4 `js/modulos/estudo/`

| Arquivo | O que faz |
|---|---|
| `estudo.js` | As seis abas no contrato dos módulos |
| `atalhos.js` | Saltos entre as abas e o balão do glossário |
| `visao-geral.js` | Cartões, ordem e edição, mapas e a miniatura da Lousa |
| `glossario.js` | Termos, siglas e símbolos, com grupos e arquivados |
| `cofre.js` | Equações, teoremas e algoritmos, com provas passo a passo |
| `criticas.js` | Comparações e avaliação do documento |
| `estudo-ativo.js` | Cartões de memória e registro de dúvidas |
| `secoes.js` | Cartões das seções, status e progresso |
| `secoes/marcacoes.js` | Marcações coloridas no texto |
| `secoes/edicao.js` | A janela que edita uma seção |
| `secoes/aprofundamentos.js` | Aprofundamentos: árvore, cartão e ordem |
| `secoes/aprofundamentos-editor.js` | A janela que escreve um aprofundamento |
| `secoes/aprofundamentos-imagens.js` | Imagens de um aprofundamento |

### 10.5 `js/modulos/lousa/`

| Arquivo | O que faz |
|---|---|
| `board-editor.js` | O objeto principal: estado, preferências, abrir e gravar, tela e eventos |
| `board-render.js` | Desenha os elementos |
| `board-viewport.js` | Mover e aproximar a tela |
| `board-settings-menu.js` | O menu de configurações da própria Lousa |
| `board-settings.js` | A seção da Lousa nas Configurações do app |
| `board-export.js` | Exportar como PNG |
| `board-files.js` | O gerenciador de lousas, com pastas |
| `board-layers-win.js` | A janela de camadas e o número no botão dela |
| `board-ids.js` | Os elementos da Lousa para os comandos de voz: listar, achar num ponto e selecionar (`BoardEditor.elementos`) |
| `board-help.js` | A explicação de cada botão e ícone |
| `collab.js` | Colaboração em tempo real |
| `projeto.js` | Backup e o índice das lousas do projeto (`BoardIndex`) |

**`motor/`**

| Arquivo | O que faz |
|---|---|
| `board-index.js` | Acha um elemento pelo id, as setas de cada um e o que há em uma região |
| `board-view.js` | Põe na página só o que está à vista e troca só o que mudou |
| `board-camera.js` | Mover e aproximar gastando pouco, e o fundo que desliza |
| `board-ink.js` | O giz e as manchas do apagador, pintados uma vez como imagem |
| `board-quality.js` | Mede o ritmo e tira efeitos se o aparelho não acompanha; a opção Desempenho |
| `board-far-paint.js` | O desenho simples de cada tipo de elemento |
| `board-far.js` | A visão de longe: quando entra, como é pintada e o que há sob o toque |
| `board-history.js` | Desfazer e refazer por diferenças, e o registro do que mudou |
| `board-store.js` | Quando e o que gravar |
| `board-bulk.js` | Operações com milhares de elementos, em fatias, com avanço e Cancelar |

**`aparencia/`**

| Arquivo | O que faz |
|---|---|
| `board-backgrounds.js` | Fundos e a janela de escolher |
| `board-chalk.js` | O giz e as manchas do quadro negro |
| `board-colors.js` | O arco de cores dos elementos |
| `board-pens.js` | Estilos do desenho livre |
| `board-sounds.js` | Som do giz |
| `board-text-styles.js` | Cor e tamanho de trechos do texto |

**`edicao/`**

| Arquivo | O que faz |
|---|---|
| `board-pointer.js` | Mouse, caneta e toque: selecionar, mover, redimensionar e ligar. Com o desenho livre ou a borracha, o dedo só move a Lousa (`fingerMoves`). Dois toques com o dedo abrem o menu circular (`openRadialByFinger`). Com dois dedos: pinça, desfazer e refazer (`readTwoFingers`) |
| `board-drawing.js` | Desenho livre e borracha |
| `board-alignment.js` | Encaixe na grade e linhas de alinhamento ao mover |
| `board-resize-guides.js` | Linhas de alinhamento ao redimensionar |
| `board-links.js` | Links entre lousas: guardar no elemento, a janelinha, escolher o ponto, o selo, saltar e voltar |
| `board-measure.js` | Com Alt segurado, as distâncias do que está selecionado |
| `board-images.js` | Imagens: escolher, colar, soltar e carregar |
| `board-image-hold.js` | Segurar a tela por 2 s: menu com a imagem copiada e a galeria |
| `board-bg-cut.js` | Tirar o fundo de uma imagem: só as contas, sem tela. Também é usado pelo Worker |
| `board-bg-models.js` | Os modelos de IA que tiram o fundo: a lista, baixar, desinstalar e rodar um por vez (`BoardEditor.bgModels`) |
| `board-bg-remove.js` | A janela Tirar fundo, aplicar o recorte e restaurar a imagem original |
| `board-bg-worker.js` | Roda o modelo de IA em segundo plano. Não entra em `scripts` |
| `board-palette.js` | Arrastar um elemento novo do menu |
| `board-text-editor.js` | Escrever dentro de um elemento |
| `board-context-bar.js` | A barra que acompanha a seleção |
| `board-clipboard.js` | Seleção, copiar, colar, duplicar e agrupar |
| `board-rotate.js` | Girar |
| `board-elements.js` | Efeito 3D das formas, sombras na imagem e no vídeo exportados, e como os elementos nascem |
| `board-solids.js` | Formas tridimensionais: medidas, desenho em perspectiva e a edição de uma aresta |
| `board-layers.js` | Camadas: a altura de cada elemento, ocultar e travar |
| `board-frames.js` | Regiões e modo de apresentação |
| `board-frame-zoom.js` | O aviso de região maior que a tela e o ajuste do zoom |
| `board-arrows.js` | Setas: encaixe, caminho e desenho |
| `board-arrow-joints.js` | Pontas presas no corpo de outra seta |
| `board-arrow-edit.js` | Texto e opções de uma seta |
| `board-arrow-block-anchors.js` | Onde as setas encaixam nos blocos e nas formas próprias |
| `board-custom-shapes.js` | Formas próprias: lista, criar, editar e colocar |
| `board-model3d.js` | Um modelo 3D dentro da Lousa |
| `board-spice.js` | Recebe um circuito do SPICE |
| `formas/board-custom-shape-draft.js` | A tela de criar uma forma |
| `formas/board-custom-shape-node.js` | A forma já colocada na Lousa |
| `formas/board-custom-shape-ports.js` | As portas da forma em criação |

**`blocos-cpp/`**

| Arquivo | O que faz |
|---|---|
| `board-cpp-defs.js` | Tipos de bloco e leitura do código C/C++ |
| `board-cpp-render.js` | O HTML dos blocos |
| `board-cpp-ports.js` | As portas dos blocos de código, operação, entrada e saída |
| `board-cpp-code-input.js` | A digitação dentro dos blocos |
| `board-cpp-output.js` | A saída: prévia, erros e tempos |
| `board-cpp-expr.js` | Faz as contas digitadas nos blocos e segue o corpo das funções, com os tipos do C++ e sem rodar o texto como código |
| `board-cpp-eval.js` | Calcula na tela o valor de cada bloco |
| `board-cpp-program.js` | Monta o programa em C++ a partir do fluxo |
| `board-cpp-runner.js` | Envia ao compilador, recebe a saída e trata a entrada interativa |
| `board-cpp-menus.js` | Menus e janelas de configuração dos blocos |
| `board-cpp-output-menus.js` | Os mesmos, para os blocos de saída e de código |
| `board-cpp-flow-blocks.js` | Blocos if, switch, for, while e do-while |
| `board-cpp-loop-blocks.js` | Laços montados com blocos ou com um subfluxo |
| `board-cpp-value-blocks.js` | Matriz, número aleatório, conversão, espera e string |
| `board-cpp-vector.js` | Bloco `std::vector` |
| `board-cpp-map.js` | Bloco `std::map` |
| `board-cpp-set.js` | Bloco `std::set` |
| `board-cpp-adapter.js` | Blocos de pilha, fila e fila de prioridade |
| `board-cpp-math.js` | Bloco de funções matemáticas |
| `board-cpp-ternary.js` | Bloco do operador ternário. Bom modelo para um bloco novo |
| `csv-e-graficos/board-cpp-csv.js` | Bloco de CSV |
| `csv-e-graficos/board-cpp-csv-menus.js` | Menu e configuração do CSV |
| `csv-e-graficos/board-cpp-plot.js` | Bloco de gráfico |
| `csv-e-graficos/board-cpp-plot-menus.js` | Menus, eixos e tela cheia do gráfico |
| `grupos/board-cpp-groups.js` | Agrupar blocos em um subfluxo |
| `grupos/board-cpp-group-view.js` | O desenho do bloco de grupo |

**`animacoes/`**, **`desenho-tecnico/`** e **`menu-circular/`**

| Arquivo | O que faz |
|---|---|
| `animacoes/board-anim-core.js` | As contas da animação, sem tela |
| `animacoes/board-anim-render.js` | Aplica a animação na tela sem mudar o conteúdo |
| `animacoes/board-anim-presets.js` | Animações prontas |
| `animacoes/board-anim-ui.js` | A janela de animação de um elemento |
| `animacoes/board-anim-timeline.js` | A linha do tempo e a gravação de poses |
| `animacoes/board-anim-stage.js` | Trajetórias, fantasmas e curvas |
| `animacoes/board-anim-export.js` | Exportar em vídeo, GIF e PNGs |
| `desenho-tecnico/board-cad.js` | Os desenhos técnicos na Lousa: contas, desenho e encaixe |
| `desenho-tecnico/board-cad-sketch.js` | Liga o esboço da Modelagem 3D à Lousa |
| `menu-circular/board-radial-menu.js` | O menu circular: itens, páginas e ações |
| `menu-circular/board-radial-editor.js` | A Lousa no editor de menus circulares |

### 10.6 `js/modulos/quadro/`

| Arquivo | O que faz |
|---|---|
| `kanban-board.js` | O objeto principal: estado, preferências, abrir e gravar |
| `kanban-render.js` | Desenha a barra, as listas e os cartões |
| `kanban-toolbar.js` | Busca, filtros, configurações e cartões criados das seções |
| `kanban-files.js` | Exportar e importar o quadro em JSON |
| `kanban-file-manager.js` | Os arquivos do Quadro: a janela, o `Ctrl+S` e trocar de quadro |
| `kanban-lists.js` | Criar, renomear, mover, limpar e excluir listas |
| `kanban-list-filters.js` | Os filtros de cada lista, por etiqueta e prioridade |
| `kanban-list-groups.js` | Selecionar, agrupar e recolher listas |
| `kanban-list-family.js` | Lista pai e filhas: soltar uma lista sobre outra e a pilha |
| `kanban-list-mini.js` | A lista minimizada |
| `kanban-archive.js` | Arquivar listas, e o painel para restaurar |
| `kanban-undo.js` | O `Ctrl+Z`: devolve as últimas 10 exclusões de listas e cartões |
| `kanban-list-radial.js` | O menu circular (`openRadial`) e as opções das listas, com o nome e as cores do grupo |
| `kanban-cards.js` | Criar, renomear, mover e agrupar cartões |
| `kanban-card-select.js` | Cartões selecionados: `Ctrl` e clique, o menu circular deles, mover e excluir vários |
| `kanban-list-keys.js` | As setas do teclado: mover as listas selecionadas, com o deslize e a batida no limite |
| `kanban-motion.js` | O movimento dos cartões ao arrastar: os empurrados deslizam, o solto pousa ou cai na lista minimizada |
| `kanban-drag.js` | Eventos e arrastar |
| `cartao/card-modal.js` | A janela do cartão: prazo, prioridade, lista de verificação |
| `cartao/card-morph.js` | A animação de abrir e fechar: o cartão vira a janela |
| `cartao/card-exit-radial.js` | O menu circular flutuante (Salvar / Sair sem salvar) ao sair da janela do cartão |
| `cartao/card-cover.js` | A capa |
| `cartao/card-labels.js` | As etiquetas |
| `cartao/card-description.js` | A descrição |
| `cartao/card-description-fullscreen.js` | A descrição em tela cheia |
| `projeto.js` | Backup e o índice dos quadros do projeto (`KanbanIndex`) |

### 10.7 `js/modulos/pdf/`

| Arquivo | O que faz |
|---|---|
| `pdf-viewer.js` | O objeto principal: abrir e guardar o PDF, configurações |
| `divisao.js` | O leitor em aba própria ou ao lado. Vem sempre, mesmo sem o módulo |
| `pdf-pages.js` | Montar as páginas, ir de uma a outra e zoom |
| `pdf-render.js` | A fila que desenha as páginas, uma por vez, a memória das que ficaram longe e a próxima página pronta de antemão |
| `pdf-gestures.js` | Mouse, caneta, toque, rolagem e teclado |
| `pdf-swipe.js` | Deslizar para passar a página, no modo "Uma página" |
| `pdf-pan.js` | Mover o PDF com o botão direito do mouse pressionado |
| `pdf-toolbar.js` | A barra, os ícones e botões do leitor (`pdfIcon`, `pdfButton`) e a tela sem PDF aberto |
| `pdf-width-pinch.js` | A pinça que muda a espessura com a roda aberta |
| `pdf-menu-config.js` | O menu circular arrumado pela pessoa: editor, submenus, opções no Shift, Ctrl e Alt e atalhos |
| `pdf-corner.js` | Os botões do canto de baixo e a opção que os oculta |
| `pdf-scrub.js` | A bolinha de rolagem do modo "Tira longa" |
| `pdf-files.js` | Os PDFs guardados no navegador e a janela que os organiza (`PdfFiles`) |
| `pdf-context-menu.js` | O menu do botão direito |
| `pdf-search.js` | Busca no texto |
| `marcacoes/pdf-drawing.js` | Ferramentas, os traços prontos na página, formas, desfazer e refazer |
| `marcacoes/pdf-ink.js` | O traço enquanto é feito e a caneta laser: a tela em que nascem e os gestos. O desenho é de `js/componentes/traco-ao-vivo.js` |
| `marcacoes/pdf-stroke-selection.js` | Mover e redimensionar um desenho |
| `marcacoes/pdf-eraser.js` | A borracha e o desfazer dela |
| `marcacoes/pdf-areas.js` | Áreas de destaque: escolher, salvar, o submenu e a janela do recorte, que se minimiza numa etiqueta com o nome e volta com o documento |
| `marcacoes/pdf-highlights.js` | Grifos e comentários |
| `marcacoes/pdf-color-arc.js` | A barra curva de cores que aparece ao selecionar um texto, e a paleta dos grifos |
| `marcacoes/pdf-menu-colors.js` | O submenu Cor do traço do menu circular: escolher, reordenar, apagar e adicionar |
| `marcacoes/pdf-annotations-sidebar.js` | A lista das marcações |
| `exportar/pdf-document.js` | Lê a estrutura de um PDF e acrescenta objetos no fim, sem tocar no original |
| `exportar/pdf-export.js` | As marcações como anotações do PDF, a lista de comentários e o download |
| `marcacoes/pdf-links.js` | Marcadores que abrem algo de outro módulo |
| `projeto.js` | Backup das marcações e áreas de destaque de todos os PDFs |

### 10.8 `js/modulos/cpp-studio/`, `markdown/` e `graficos/`

| Arquivo | O que faz |
|---|---|
| `cpp-studio/cpp-studio.js` | Editor, depurador e modo notebook de C/C++ |
| `cpp-studio/projeto.js` | Backup do código |
| `markdown/markdown-studio.js` | O objeto principal: estado, gravar e montar a tela |
| `markdown/markdown-storage.js` | Os documentos guardados. Vem antes dos outros |
| `markdown/markdown-files.js` | Criar, renomear, mover, excluir e importar |
| `markdown/markdown-explorer.js` | A janela de arquivos |
| `markdown/markdown-editor.js` | O campo de escrita: teclas, formatação, localizar |
| `markdown/markdown-preview.js` | O resultado, os diagramas e o sumário |
| `markdown/markdown-export.js` | Exportar em `.md`, `.html` e PDF, e imprimir |
| `markdown/markdown-vinculo.js` | O documento vinculado a um arquivo: atualizar, conflito, etiqueta e painel. O acesso ao arquivo é de `js/componentes/arquivo-vinculado.js` |
| `markdown/projeto.js` | Backup dos documentos |
| `graficos/graficos-studio.js` | O miolo: tela, gráficos 2D e 3D, gravação e exportação |
| `graficos/graficos-expressions.js` | Lê e calcula as expressões digitadas |
| `graficos/graficos-numbers.js` | Escrita de números e divisões dos eixos |
| `graficos/graficos-drawing.js` | Traços, marcadores, fontes e legenda |
| `graficos/graficos-export-tools.js` | Paletas, estilos de periódico, SVG e PDF |
| `graficos/graficos-html.js` | O HTML da tela e os ícones |
| `graficos/projeto.js` | Backup dos gráficos |

### 10.9 `js/modulos/latex/`

| Arquivo | O que faz |
|---|---|
| `latex-studio.js` | O objeto principal: abrir, gravar, exportar, restaurar o backup `.json` e trazer equações e Glossário do artigo |
| `latex-workspace.js` | A tela, os menus, a divisão e os atalhos |
| `documento/latex-files.js` | Caminhos, tipos, o `.zip` e a pasta |
| `documento/latex-storage.js` | O banco próprio e as preferências |
| `documento/latex-templates.js` | Modelos de projeto, símbolos e comandos sugeridos |
| `documento/latex-parser.js` | Lê o LaTeX e o `.bib` e monta a prévia instantânea |
| `editor/latex-editor.js` | Teclado, sugestões, localizar, sumário e avisos |
| `editor/latex-explorer.js` | As abas abertas e a janela de arquivos |
| `editor/latex-images.js` | Imagens soltas ou coladas |
| `resultado/latex-preview.js` | A prévia, a compilação e o PDF |
| `resultado/latex-sync.js` | Do texto para o PDF e de volta |
| `projeto.js` | Backup dos projetos |

### 10.10 `js/modulos/spice/`

| Arquivo | O que faz |
|---|---|
| `spice-studio.js` | O objeto principal: junta editor, motor, curvas e gravação |
| `spice-studio-data.js` | Circuito inicial, preferências e nomes dos motores |
| `spice-studio-html.js` | O HTML da tela |
| `spice-studio-ui.js` | Avisos, janelas soltas e importar JSON |
| `spice-utils.js` | Números, unidades, expressões de curva e FFT, sem tela |
| `spice-json-io.js` | Importar e exportar circuitos em JSON |
| `projeto.js` | Backup dos circuitos, modelos e simulações |

**`esquematico/`**

| Arquivo | O que faz |
|---|---|
| `spice-schematic.js` | O editor do esquema: peças, fios, seleção e desfazer |
| `spice-schematic-helpers.js` | Grade, limites e outras funções puras |
| `spice-schematic-html.js` | HTML e ícones do esquema |
| `spice-schematic-menu.js` | O que há no menu circular de inserir |
| `spice-symbols.js` | O catálogo de símbolos e a posição dos pinos |
| `spice-radial.js` | O menu circular e a roda de cores |
| `spice-probe.js` | Pontas de prova |
| `spice-design-editor.js` | Editor do desenho de um componente |

**`motor/`** e **`netlist/`**

| Arquivo | O que faz |
|---|---|
| `motor/spice-engine-adapter.js` | Escolhe o motor e padroniza o resultado |
| `motor/spice-engine-wasm.js` | Conversa com o ngspice que roda no navegador |
| `motor/spice-engine-bridge.js` | Conversa com o ngspice instalado no computador |
| `motor/spice-engine-ideal.js` | Motor próprio, rápido, para circuitos chaveados |
| `motor/spice-worker.js` | O ngspice fora da tela |
| `motor/spice-live.js` | Controle do tempo real |
| `motor/spice-live-core.js` | O tempo real em pedaços |
| `motor/spice-live-remote.js` | O tempo real em outra thread |
| `motor/spice-raw-parser.js` | Lê os arquivos `.raw` |
| `netlist/spice-netlist-gen.js` | Do esquema para a netlist, com avisos de ligação |
| `netlist/spice-netlist-editor.js` | O editor de netlist |

**`modelos/`**, **`exemplos/`** e **`resultados/`**

| Arquivo | O que faz |
|---|---|
| `modelos/spice-models.js` | A biblioteca de modelos da pessoa |
| `modelos/spice-models-explorer.js` | Dados e regras do gerenciador de modelos |
| `modelos/spice-models-window.js` | A janela do gerenciador |
| `modelos/spice-model-code-editor.js` | O editor de código de um modelo |
| `modelos/spice-model-formats.js` | Lê os formatos de arquivo de componente |
| `modelos/spice-model-import.js` | A janela de importar |
| `modelos/spice-subcircuit.js` | Cria um subcircuito a partir do esquema |
| `modelos/spice-digital-models.js` | Modelos de eletrônica digital |
| `exemplos/spice-templates.js` | Circuitos de exemplo |
| `exemplos/spice-digital-templates.js` | Circuitos digitais de exemplo |
| `exemplos/spice-examples-explorer.js` | O gerenciador de simulações e exemplos |
| `resultados/spice-waveforms.js` | As curvas: zoom, cursores, Bode e expressões |
| `resultados/spice-report.js` | O relatório em Markdown |

**`arduino/`**

| Arquivo | O que faz |
|---|---|
| `arduino-core.js` | O Arduino emulado |
| `arduino-sync.js` | A placa e o ngspice no mesmo tempo. Serve ao Arduino e ao ESP32 |
| `arduino-code.js` | A janela de código, a compilação e o Monitor Serial |
| `arduino-registers.js` | A janela de registradores |
| `arduino-memory.js` | A janela de memória |
| `arduino-breaks.js` | As paradas do programa |
| `arduino-elf.js` | Lê do `.elf` as variáveis e funções |
| `arduino-dwarf.js` | Liga o programa compilado às linhas do código |
| `arduino-examples.js` | Circuitos de exemplo |
| `arduino-programs.js` | Gerado. Os exemplos já compilados |
| `atmega328p-map.js` | Os registradores e a explicação de cada bit |
| `avr-chips.js` | O que muda de um chip para outro |
| `avr-disasm.js` | Do binário para assembly |
| `pecas/dht11.js` | Sensor de temperatura e umidade |
| `pecas/hc-sr04.js` | Sensor ultrassônico |
| `pecas/keypad4x4.js` | Teclado |
| `pecas/servo.js` | Servo motor |
| `pecas/servo-view.js` | O desenho do servo |
| `pecas/lcd1602.js` | O controlador do LCD |
| `pecas/lcd-i2c.js` | O LCD com a placa de dois fios |
| `pecas/lcd-view.js` | O desenho do LCD |
| `pecas/ssd1306.js` | A tela OLED |
| `pecas/oled-view.js` | O desenho da OLED |
| `pecas/i2c-bus.js` | O barramento I2C |
| `pecas/touch-pad.js` | O sensor de toque, só para o ESP32 |

**`esp32/`**: as janelas são as de `arduino/`

| Arquivo | O que faz |
|---|---|
| `esp32-core.js` | O ESP32 e o ESP32-S3 emulados: pinos, PWM, UART, SPI, paradas e cópia do estado |
| `esp32-dirty.js` | Reescreve o `.wasm` do emulador e os blocos do JIT para marcar as páginas de 4 KB escritas (um byte por página, sem cache), para a cópia incremental do estado |
| `esp32-i2c.js` | Os dois barramentos I2C |
| `esp32-chips.js` | A ficha de cada placa e o programa guardado no circuito |
| `esp32-map.js` | Os registradores de cada chip e o que cada um faz |
| `esp32-symbols.js` | Do `.elf`, os nomes e as linhas do código da pessoa |
| `esp32-examples.js` | Circuitos de exemplo |
| `esp32-programs.js` | Gerado. O código dos exemplos |

**`3d/`**: a bancada 3D. São módulos com `import`, fora de `scripts`: o Studio importa o `spice-3d-editor.js` ao abrir a vista 3D. Cada circuito guarda `schematic` (2D) e `scene3d` (3D), e `view: "3d"` diz que a bancada está aberta

| Arquivo | O que faz |
|---|---|
| `spice-3d-editor.js` | Montar com o mouse e o dedo: ferramentas, peça na mão, seleção, alças, menu e valor |
| `spice-3d-drawer.js` | A gaveta de peças, com busca e miniaturas |
| `spice-3d-layout.js` | As peças da gaveta, a cor e a forma dos jumpers e o lugar da bateria, sem tela |
| `spice-3d-live.js` | A simulação rodando: valor de cada peça e nó, limites e onde escrever as etiquetas, sem tela |
| `spice-3d-guide.js` | O guia de montagem: do esquemático para as peças, e o que falta ou está errado, sem tela |
| `spice-3d-links.js` | As linhas do guia, por cima da cena |
| `spice-3d-mini.js` | A miniatura do esquema no canto, com o guia ligado |
| `spice-3d-values.js` | O próximo valor da série E12, como escrever os valores e o modelo de LED de cada cor, sem tela |
| `spice-3d-glow.js` | A luz do LED aceso |
| `spice-3d-readout.js` | A etiqueta do que se aponta, a ponta de prova, as etiquetas dos nós, as marcas de limite e de aviso e as curvas marcadas na placa |
| `spice-3d-marks.js` | O contorno, os anéis dos furos de destino e o fantasma da peça na mão |
| `spice-breadboard-model.js` | A protoboard como conta: furos, nós internos, furo mais próximo e furos em uso, sem tela |
| `spice-netlist-3d.js` | Do que está encaixado na placa para a netlist, com os avisos de montagem, sem tela |
| `spice-3d-packages.js` | Os terminais de cada peça e os pinos do SPICE que eles são |
| `spice-3d-scene.js` | O circuito montado e as mudanças nele: pôr, mover, girar, ligar, apagar e desfazer, sem tela |
| `spice-3d-fit.js` | Dos furos escolhidos para o lugar, o giro e as pernas da peça, ou o motivo da recusa, sem tela |
| `spice-3d-viewport.js` | A cena: tampo, luz, placa, câmera, furo apontado e os avisos de carregamento e de erro |
| `spice-3d-camera.js` | As contas da câmera: ângulos, enquadramento e transição, sem tela |
| `spice-3d-highlight.js` | O destaque dos furos ligados e a animação dele |
| `spice-3d-batch.js` | Junta as malhas das peças por material e troca o vidro por transparência comum |
| `preview.html` | Página para ver a bancada sozinha e medir o tempo por quadro |

### 10.11 `js/modulos/model3d/`

O documento é a lista de formas e parâmetros; a malha na tela é só o desenho dele.

| Arquivo | O que faz |
|---|---|
| `model3d-studio.js` | O objeto principal: formas, seleção, medidas, gravar e desfazer |
| `studio-engine.js` | Conversa com o motor: pedidos, cancelamento e avanço |
| `studio-models.js` | Abrir, criar, renomear, duplicar e excluir modelos |
| `studio-screen.js` | Monta a tela e a faixa de ferramentas |
| `studio-radial.js` | O menu circular e as formas que ele oferece |
| `studio-windows.js` | Menus, botões da mesa e janelas |
| `studio-events.js` | Cliques e teclas da página |
| `files-window.js` | O gerenciador de modelos |
| `parts.js` | A janela Peças |
| `configs.js` | Variações da mesma peça |
| `radial-config.js` | Personalização dos menus circulares |
| `clipboard.js` | Copiar e colar peças e esboços |
| `collab3d.js` | Colaboração em tempo real |
| `projeto.js` | Backup dos modelos |

**`motor/`**: as contas, fora da tela

| Arquivo | O que faz |
|---|---|
| `kernel-worker.js` | O motor (OpenCascade): recebe os pedidos e monta cada peça |
| `kernel-profile.js` | Do desenho ao sólido: contornos, extrusão e revolução |
| `kernel-sweep.js` | Varredura, tubo, loft, mola, nervura, alma e relevo |
| `kernel-modify.js` | Modificações de sólidos e faces |
| `kernel-surface.js` | Superfícies |
| `kernel-mesh.js` | Malhas importadas e a conversão em sólido |
| `kernel-form.js` | Formas livres |
| `kernel-scale.js` | Escala diferente em cada eixo |
| `kernel-standard.js` | Peças padrão |
| `kernel-inspect.js` | Distância e momentos de inércia |
| `mesh-core.js` | Ler, reparar, cortar e separar malhas |
| `mesh-edit.js` | Reduzir, refazer e combinar malhas |
| `mesh-recognize.js` | Reconhece planos, cilindros, cones e esferas em uma malha |
| `meshcache.js` | Guarda formas já calculadas. Tem a lista `KERNEL` |
| `spline.js` | A curva spline, na tela e no motor |
| `standard-data.js` | Medidas das peças padrão |
| `subd.js` | A gaiola das formas livres |
| `exporters.js` | Exportar em OBJ e 3MF |

**`esboco/`**

| Arquivo | O que faz |
|---|---|
| `sketch.js` | Entrar, sair, escolher o plano e trocar de ferramenta |
| `sketch-tools.js` | A lista de ferramentas e variantes |
| `sketch-geometry.js` | Contas de contornos, arcos e tangentes (`SketchBase`) |
| `sketch-snap.js` | Encaixe e seleção |
| `sketch-constraints.js` | Restrições e medidas |
| `sketch-draw.js` | Desenho com o mouse |
| `sketch-typed.js` | Medidas digitadas |
| `sketch-trim.js` | Aparar, estender, espelhar e repetir |
| `sketch-project.js` | Trazer arestas, cortes e arquivos SVG ou DXF |
| `sketch-render.js` | O desenho na tela |
| `sketch-solid.js` | Do esboço ao sólido |
| `sketch-edit.js` | As contas de aparar, deslocar e espelhar |
| `sketch-import.js` | Lê SVG e DXF |
| `sketch-text.js` | Texto no esboço |
| `dimensions.js` | Cotas, fórmulas e o menu de cada elemento |
| `constraints.js` | O solucionador de restrições |
| `marquee.js` | O retângulo de seleção |

**`pecas/`**

| Arquivo | O que faz |
|---|---|
| `tools.js` | Furo, grupo, alinhar, espelhar, repetir, régua e exportação |
| `extrude.js` | Extrusão interativa |
| `revolve.js` | Revolução interativa |
| `solids.js` | A caixa das operações: varredura, loft, tubo, relevo |
| `modify.js` | Empurrar face, inclinação, dividir e padrões |
| `refine.js` | Filete, chanfro, casca e rosca |
| `surface.js` | Superfícies |
| `forms.js` | Formas livres |
| `mesh-ops.js` | Operações em malhas |
| `construct.js` | Planos, eixos e pontos de apoio |
| `references.js` | Medidas que dependem de outras |
| `electronics.js` | Os componentes eletrônicos no menu e na cena |

**`cena/`**

| Arquivo | O que faz |
|---|---|
| `viewport.js` | A cena: câmera, grade, seleção e setas |
| `viewcube.js` | O cubo de navegação |
| `hover.js` | O destaque sob o mouse |
| `arrow.js` | A seta de ajuste |
| `boxselect.js` | Seleção por retângulo |
| `ruler.js` | A régua |
| `measures.js` | Medidas fixas na cena |
| `formcage.js` | A gaiola das formas livres |
| `tablebuttons.js` | Os botões deitados na mesa |
| `looks.js` | Estilos visuais, corte e materiais com textura |
| `textures.js` | A biblioteca de aparências |
| `appearance.js` | A janela de aparência e as vistas salvas |
| `materials.js` | Materiais, massa e volume |
| `render.js` | A imagem com sombras macias |
| `images.js` | Imagens de referência: arquivos |
| `refimages.js` | Imagens de referência: na cena |

**`historico/`**, **`montagem/`** e **`desenho/`**

| Arquivo | O que faz |
|---|---|
| `historico/history.js` | A linha do tempo de passos e os ramos |
| `historico/parametric.js` | Refazer, editar e reordenar passos |
| `historico/steppreview.js` | O cartão que mostra um passo |
| `montagem/assembly.js` | Grupos, vínculos, interferência, lista de materiais e peças padrão |
| `montagem/montagens.js` | Modelo principal e subpeças: criar, ligar, tirar, atualizar sozinho e religar ao importar |
| `montagem/montagens-tela.js` | Janela de montagens, criação em rascunho, janela "Subpeças" e botão para o principal |
| `montagem/joints.js` | Juntas entre as peças |
| `montagem/joints-solve.js` | As contas das juntas |
| `montagem/contact.js` | Diz se duas peças se atravessam |
| `desenho/drawing.js` | A janela do desenho técnico 2D |
| `desenho/drawing-sheet.js` | A folha: vistas, cotas e legenda |

**`analise/`**

| Arquivo | O que faz |
|---|---|
| `inspect.js` | Distância, corte, inércia e análise de superfície. Tem `background()` |
| `mesh-analysis.js` | Curvatura, espessura e alcance da ferramenta |
| `analysis-worker.js` | Essas análises, fora da tela |
| `simulate.js` | As janelas de simulação |
| `sim-worker.js` | As simulações, fora da tela |
| `fem.js` | Elementos finitos: tensão, vibração, calor e impacto |
| `fem-mesh.js` | A malha das simulações |
| `fem-shape.js` | Otimização de forma |
| `dynamics.js` | Movimento com forças |
| `inertia.js` | Soma de inércias |

**`animacao/`**

| Arquivo | O que faz |
|---|---|
| `animation.js` | Guardar, desfazer e tocar animações |
| `animation-core.js` | As contas da pose, sem tela |
| `animation-timeline.js` | A linha do tempo |
| `animation-curves.js` | O editor de curvas |
| `animation-extras.js` | Movimentos prontos, legendas, rastro e fantasmas |
| `animation-shapes.js` | Parâmetros animados: a forma em cada instante |
| `animation-tools.js` | Reduzir quadros e outras contas |
| `animation-video.js` | Vídeo quadro a quadro |
| `animation-glb.js` | Exportar em `.glb` |
| `record.js` | Gravar em GIF ou vídeo |

### 10.12 `js/modulos/musica/`, `armazenamento/`, `desempenho/` e `tutoriais/`

| Arquivo | O que faz |
|---|---|
| `musica/music-player.js` | Estado, preferências e reprodução |
| `musica/music-youtube.js` | Vídeos e playlists do YouTube |
| `musica/music-playlists.js` | As playlists abertas em fileira |
| `musica/music-tracks.js` | As faixas da lista |
| `musica/music-popover.js` | O botão do topo e a janela |
| `musica/music-files.js` | O gerenciador de arquivos |
| `musica/projeto.js` | Links, pastas e ordem das músicas no backup global (sem arquivos de áudio) |
| `armazenamento/storage-manager.js` | A página: espaço, módulos, dados, modelos de IA e as originais de imagens com fundo removido |
| `armazenamento/sobras.js` | O que sobrou de documentos excluídos e imagens sem uso |
| `desempenho/perf-monitor.js` | FPS, travadas, memória e testes gravados |
| `tutoriais/tour-copy.js` | Cópia temporária do trabalho, para assistir sem mexer nos dados. É o primeiro script da página |
| `tutoriais/tutorial-engine.js` | Grava e reproduz as ações |
| `tutoriais/tutorial-timeline.js` | A linha do tempo, os balões e as marcações |
| `tutoriais/tutorial-colors.js` | O menu de cor das marcações |
| `tutoriais/tutorial-library.js` | O gerenciador de tutoriais |
| `tutoriais/tutorial-data.js` | O documento de exemplo |
| `tutoriais/linha-do-tempo/timeline-style.js` | O estilo da linha do tempo |
| `tutoriais/linha-do-tempo/timeline-drawing.js` | Os símbolos e desenhos |
| `tutoriais/linha-do-tempo/timeline-times.js` | As contas de tempo |

`js/modulos/_modelo/` tem `modulo.json`, `exemplo.js`, `projeto.js` e o `LEIA-ME.md`.

### 10.13 `css/`

| Arquivo | O que faz |
|---|---|
| `base/base.css` | Barras de rolagem e ajustes gerais |
| `base/utilitarios.css` | Classes utilitárias que o app usa e o Tailwind pronto não tem |
| `base/tema-escuro.css` | As cores `dark:` que o app usa e o Tailwind pronto não tem |
| `base/shell.css` | Barra lateral, cabeçalho e a moldura do app |
| `componentes/efeitos-texto.css` | O efeito de digitação |
| `componentes/pd-select.css` | Listas de opções |
| `componentes/seletor-de-cor.css` | Seletor de cor |
| `componentes/fontes.css` | Aplicação da fonte escolhida e os seletores dela |
| `componentes/menu-circular.css` | Menus circulares e o editor deles |
| `componentes/menu-contexto.css` | O que o menu dos gerenciadores tem de diferente: miolo com o item, rótulos, item perigoso e o círculo de segurar |
| `componentes/arquivos.css` | Gerenciadores de arquivos e backup |
| `componentes/modelos-de-menu.css` | Botão, prévia e perguntas dos modelos de menu |
| `componentes/backup-preview.css` | Janela de revisão do backup antes de baixar ou salvar em pasta |
| `componentes/vidro.css` | O aspecto de vidro das janelas soltas |
| `componentes/tela-cheia.css` | Tela cheia da Lousa, do PDF e do Quadro |
| `componentes/relevo.css` | Botões em relevo e a janela de ajuda |
| `modulos/visao-geral.css` | Visão Geral |
| `modulos/pdf.css` | Leitor de PDF |
| `modulos/quadro.css` | Quadro |
| `modulos/cpp-studio.css` | C/C++ Studio |
| `modulos/markdown.css` | Markdown |
| `modulos/latex.css` | LaTeX |
| `modulos/model3d.css` | Modelagem 3D |
| `modulos/graficos.css` | Gráficos |
| `modulos/armazenamento.css` | Armazenamento |
| `modulos/musica.css` | Música |
| `modulos/desempenho.css` | Desempenho |
| `modulos/spice/spice.css` | SPICE Studio |
| `modulos/spice/arduino.css` | Janelas do Arduino |
| `modulos/lousa/lousa.css` | Lousa |
| `modulos/lousa/fundos.css` | Fundos da Lousa |
| `modulos/lousa/blocos-cpp.css` | Blocos de C/C++ |
| `modulos/lousa/animacoes.css` | Animações da Lousa |
| `acabamento/configuracoes.css` | A janela de Configurações |

### 10.14 `server/`

| Arquivo | O que faz |
|---|---|
| `paperdash_server.py` | Entrega o app e recebe os pedidos dele |
| `cpp_bridge.py` | Compila, roda e depura C/C++ |
| `spice_bridge.py` | O ngspice nativo. Usado pelo `cpp_bridge.py` |
| `arduino_bridge.py` | Compila para Arduino e ESP32, este nos estilos Arduino e ESP-IDF. Usado pelo `cpp_bridge.py` |
| `latex_bridge.py` | Compila LaTeX |
| `paperdash_room.py` | As salas de colaboração |
| `requirements.txt` | Dependências opcionais (FastAPI e Uvicorn) |
| `start_*.bat`, `start_*.sh` e `Windows/` | Iniciadores de cada programa. O app cita esses caminhos nas mensagens de ajuda |

### 10.15 `tests/`

| Arquivo | O que garante |
|---|---|
| `base/app.mjs` | Apoio: carrega a base no Node, com banco e página falsos |
| `base/backup.test.mjs` | O backup não muda de formato nem perde nada |
| `base/backup-referencia.json` | A referência desse teste |
| `componentes/toque-com-caneta.test.mjs` | O gesto do menu circular com o dedo e a caneta |
| `componentes/arquivo-vinculado.test.mjs` | A leitura do arquivo vinculado: texto, permissão, arquivo movido e desistência |
| `markdown/mesa.mjs` | Apoio: o Markdown Studio no Node, com um campo de texto e um relógio de mentira |
| `markdown/escrita.test.mjs` | Digitar letra por letra, atalhos, botões, recuo, localizar e substituir, e gravar sozinho |
| `markdown/documentos.test.mjs` | Criar, renomear, mover, excluir e importar, trocar de projeto, formatos antigos e falhas ao gravar |
| `markdown/resultado.test.mjs` | O resultado, dinheiro e fórmulas, código de fora, o sumário e a exportação em `.md`, `.html` e PDF |
| `markdown/vinculo-completo.test.mjs` | O documento vinculado, do começo ao fim: acompanhar, conflito, permissão e desvincular |
| `markdown/correcoes.test.mjs` | Defeitos do Markdown que não podem voltar |
| `markdown/vinculo.test.mjs` | O que o Markdown faz quando o app, o arquivo ou os dois mudaram |
| `componentes/roda-de-ajuste.test.mjs` | A espessura pela roda do mouse e pelo touchpad |
| `componentes/seletor-de-cor.test.mjs` | O conta-gotas, as cores capturadas (ordem e apagar), a faixa e os campos de cor |
| `componentes/fontes.test.mjs` | A fonte geral e a dos módulos, o bloqueio, as fontes adicionadas e o backup |
| `componentes/traco-ao-vivo.test.mjs` | A previsão da ponta, o que é refeito a cada quadro e a proibição do modo `desynchronized` |
| `componentes/macros-backup.test.mjs` | Os macros de voz têm parte própria no backup, a restauração só acrescenta e os backups antigos continuam abrindo |
| `componentes/voz.test.mjs` | O ditado não repete nem perde texto, os modos param quando devem, e os comandos de voz fazem as ações gravadas |
| `componentes/gestos.test.mjs` | Cada gesto vira o passo certo, e repetir provoca os mesmos eventos na mesma ordem |
| `componentes/pagina.mjs` | Apoio: uma página de mentira, com elementos, eventos, campos de texto e relógio |
| `componentes/papel.mjs` | Apoio: um canvas de mentira que pinta ponto a ponto, para comparar desenhos |
| `pdf/exportar.test.mjs` | O PDF exportado com as marcações, lido de volta pelo PDF.js |
| `pdf/borracha-e-areas.test.mjs` | O que a borracha apaga e devolve, e as áreas de destaque |
| `pdf/escrita.test.mjs` | O traço ao vivo em um canvas simulado, os traços prontos, a borracha e o painel com muitas marcações, e a gravação que espera |
| `pdf/paginas.test.mjs` | A fila que desenha as páginas e a memória das distantes |
| `pdf/menu-circular.test.mjs` | O menu arrumado no editor: ordem, submenus, opções por tecla, itens novos e atalhos |
| `pdf/pinca.test.mjs` | A pinça da espessura e o que ela não pode atrapalhar |
| `pdf/barra-de-cores.test.mjs` | A curva da barra de cores conforme a posição |
| `base/textos-prontos.test.mjs` | Os textos já transformados em HTML: muitos curtos são aproveitados, e um longo sendo escrito não enche a memória |
| `base/pdfs.test.mjs` | Os PDFs guardados: o formato antigo, renomear e excluir |
| `base/conversao.test.mjs` | Quem vem de antes da 1.15 não perde nada |
| `base/modulos.test.mjs` | O contrato entre a ficha, o gerador e o app |
| `js/caminhos.test.mjs` | Sintaxe, caminhos e nomes repetidos |
| `js/dependencias.test.mjs` | Nenhum módulo usa outro sem declarar |
| `js/desempenho-veredito.test.mjs` | As margens, o saldo, o histórico e as cópias do código da medição de desempenho |
| `js/desempenho-painel.test.mjs` | A página de desempenho: as contas feitas à mão, as três telas em uma página de mentira, os vazios, os erros e texto com código |
| `js/classes-do-tema-escuro.test.mjs` | Toda classe `dark:` do app existe em algum CSS |
| `js/classes-utilitarias.test.mjs` | Toda classe utilitária do app tem regra em algum CSS |
| `componentes/modelos-de-menu.test.mjs` | Modelos do menu circular: guardar, importar, backup e aplicar no editor |
| `componentes/menu-pagina.mjs` | Apoio: o menu de contexto circular no Node, com a ordem dos eventos do navegador e um relógio |
| `componentes/menu-contexto.test.mjs` | Menu circular dos gerenciadores: abrir, escolher, fechar, apertar e segurar, e o teclado |
| `componentes/menu-gerenciadores.test.mjs` | As opções do menu circular em cada janela de arquivos, e a ação que cada uma chama |
| `storage/test_manifest.py` | O manifesto está em dia |
| `storage/sobras.test.mjs` | Só é apagado o que é sobra |
| `quadro/arquivos.test.mjs` | Os arquivos do Quadro, com backup e importação |
| `quadro/grupos-de-listas.test.mjs` | Listas, grupos, filtros e o JSON do Quadro |
| `quadro/desfazer.test.mjs` | O `Ctrl+Z` das exclusões do Quadro |
| `quadro/cartoes-selecionados.test.mjs` | Selecionar, mover e excluir vários cartões, e o menu deles |
| `quadro/setas.test.mjs` | Mover listas selecionadas com as setas do teclado |
| `quadro/cartao.test.mjs` | A janela do cartão: abrir, mudar cada campo, salvar, fechar sem salvar e duplicar |
| `quadro/acoes-comuns.test.mjs` | Criar e renomear, arrastar e agrupar com o mouse, buscar, filtrar, prazos e o que o cartão mostra |
| `quadro/defeitos.test.mjs` | Defeitos que não podem voltar: perda de dados, backup com código e outros |
| `quadro/checklist.test.mjs` | Reordenar os itens da checklist |
| `quadro/capa.test.mjs` | As cores da capa: criar, apagar e as do conta-gotas |
| `quadro/arquivo-vinculado.test.mjs` | A descrição do cartão vinculada a um arquivo `.md` |
| `quadro/listas-cliques-e-menu.test.mjs` | Um e dois cliques nas listas, e o menu do botão direito delas |
| `quadro/movimento-das-listas.test.mjs` | O espaço que se abre ao arrastar uma lista, desistir e a rolagem na borda |
| `quadro/mesa.mjs` | Apoio: o Quadro no Node, com a janela do cartão e um mouse de mentira. Com `desenho: true`, monta o HTML de verdade e conta o que foi refeito |
| `quadro/tela.mjs` | Apoio: o Quadro de `mesa.mjs` com a página em árvore, para clicar em painéis, janelas e avisos |
| `quadro/automacoes.test.mjs` | Automações: o que cada regra muda no cartão, desfazer, backup e arquivo |
| `quadro/automacoes-tela.test.mjs` | Automações: o painel, a janela da regra, o aviso com Desfazer, a gravação e as regras estragadas |
| `quadro/quadro.medida.mjs` | Não é um teste: as ações do Quadro que `ferramentas/desempenho.mjs` mede |
| `board/lousa.medida.mjs` | Não é um teste: as ações da Lousa que `ferramentas/desempenho.mjs` mede |
| `markdown/markdown.medida.mjs` | Não é um teste: as ações do Markdown que `ferramentas/desempenho.mjs` mede, com as letras coloridas de verdade |
| `latex/latex.medida.mjs` | Não é um teste: as ações do LaTeX que `ferramentas/desempenho.mjs` mede |
| `storage/armazenamento.medida.mjs` | Não é um teste: a página Armazenamento, a busca e a procura de sobras, que `ferramentas/desempenho.mjs` mede |
| `musica/musica.medida.mjs` | Não é um teste: o player, a ordem das faixas e o gerenciador da Música, que `ferramentas/desempenho.mjs` mede sem áudio nem YouTube |
| `graficos/graficos.medida.mjs` | Não é um teste: o desenho das curvas e das superfícies, a exportação e a lista dos Gráficos, que `ferramentas/desempenho.mjs` mede |
| `cpp/cpp-studio.medida.mjs` | Não é um teste: o editor, o depurador, o notebook e a saída do C/C++ Studio, que `ferramentas/desempenho.mjs` mede sem o servidor local |
| `componentes/tutoriais.medida.mjs` | Não é um teste: a linha do tempo, a gravação, a reprodução e o gerenciador dos Tutoriais, que `ferramentas/desempenho.mjs` mede |
| `base/base.medida.mjs` | Não é um teste: a abertura do app, a Biblioteca, o backup e os textos da tela, que `ferramentas/desempenho.mjs` mede |
| `spice/spice.medida.mjs` | Não é um teste: as ações do SPICE Studio que `ferramentas/desempenho.mjs` mede, com o ngspice e os emuladores de Arduino e ESP32 de verdade |
| `model3d/model3d.medida.mjs` | Não é um teste: as ações da Modelagem 3D que `ferramentas/desempenho.mjs` mede, com o motor de sólidos, o histórico, o esboço, a busca sob o mouse e as montagens de verdade |
| `estudo/estudo.medida.mjs` | Não é um teste: as ações das abas de estudo que `ferramentas/desempenho.mjs` mede, com os links do Glossário e os grifos ligados |
| `pdf/pdf.medida.mjs` | Não é um teste: as ações do leitor de PDF que `ferramentas/desempenho.mjs` mede, com uma página de mentira própria |
| `quadro/movimento.test.mjs` | A fresta de soltar, o deslize dos cartões e a queda na lista minimizada |
| `board/animation.test.mjs` | Animações da Lousa |
| `board/contas-cpp.test.mjs` | As contas dos blocos de C/C++: o valor da tela é o do programa (compila, se houver `g++`), e nenhum texto da lousa roda como código |
| `board/desenho-tecnico.test.mjs` | A medida digitada na Lousa e as contas que o SPICE usa dela |
| `board/lacos-cpp.test.mjs` | Laços montados com blocos: o valor da tela é o do programa em C++ (compila, se houver `g++`) |
| `board/collab.test.mjs` | Duas pessoas na mesma Lousa |
| `board/desempenho.test.mjs` | O que a Lousa aproveita dá o mesmo que refazer tudo, e o tempo não cresce com o tamanho dela |
| `board/gravacao.test.mjs` | A gravação em grupos: formatos antigos, falhas no meio e o que mudou |
| `board/arquivos.test.mjs` | O JSON e o backup de uma lousa vão e voltam iguais, e nada se perde com um grupo aberto ou uma forma sendo criada |
| `board/escrita.test.mjs` | Em todas as canetas, a ponta chega à caneta, e a previsão não deixa rastro nem entra no traço |
| `board/toque.test.mjs` | O dedo move e a caneta desenha, a palma da mão não atrapalha, dois toques com o dedo abrem o menu circular, um dedo parado e outro passando desfaz e refaz, e arrastar um ícone do menu circular para fora troca a opção e já a escolhe |
| `board/gestos.test.mjs` | Cada gesto do mouse e cada atalho faz o que promete, no lugar certo, em um passo do Desfazer |
| `board/um-de-cada.test.mjs` | Todo bloco, seta, caneta e desenho técnico aparece de perto e de longe, se move, é copiado e apagado. Um tipo novo entra sozinho |
| `board/edicao-em-lote.test.mjs` | Igualar dimensões, a ordem da seleção, e várias setas e textos de uma vez |
| `board/massa.test.mjs` | Colar, apagar e desfazer milhares, em fatias e com Cancelar |
| `board/tirar-fundo.test.mjs` | Tirar o fundo de uma imagem: as contas, aplicar, desfazer e restaurar, e o download dos modelos com rede de mentira |
| `board/tirar-fundo-motor.test.mjs` | O motor de IA de `vendor/` e o Worker rodam um modelo minúsculo, no processador |
| `board/*.test.mjs` (os outros) | Camadas, setas presas em setas e formas tridimensionais |
| `board/carga.mjs` | Apoio: lousas de teste de qualquer tamanho e a Lousa no Node, sem página |
| `board/tela-igual.test.mjs` | Depois de cada ação, a tela mostra o que está guardado: sem fantasmas, sem sumiços e igual ao desenho feito do zero |
| `board/texto.test.mjs` | Escrever em um bloco: concluir, tela cheia, resultado ao lado e a cor de um trecho |
| `board/menu-circular.test.mjs` | Cada página e cada ícone do menu circular, o caminho de volta e o que muda no elemento |
| `board/imagens.test.mjs` | Escolher, colar, soltar e carregar imagens, e o que acontece quando uma falha |
| `board/mesa.mjs` | Apoio: um mouse e um teclado de mentira na Lousa, e `umPasso()`, que confere o Desfazer e o Refazer |
| `board/tela.mjs` | Apoio: a mesa com uma página que guarda o HTML, e `conferirTela()`, que compara a tela com os dados |
| `board/navegador.mjs` | Apoio: abre o app em um Edge ou Chrome à parte para medir o ritmo e conferir a tela |
| `board/links.test.mjs` | Links entre lousas: o que fica guardado no elemento, achar pelo nome, ir e voltar |
| `board/links-tela.test.mjs` | Links entre lousas na tela: seguir, voltar, a janelinha, escolher o ponto, quebrado e repetido, subfluxos e arquivos |
| `base/banco-falso.mjs` | Apoio: um IndexedDB na memória, com transações |
| `estudo/mesa.mjs` | Apoio: o app com as abas de estudo no Node, a página do `index.html`, um relógio e cliques que executam o que está no botão |
| `estudo/importacao.test.mjs` | Importar documento novo, repetido, patch e malformado, as barras das fórmulas e o backup |
| `estudo/conteudo.test.mjs` | Glossário, Cofre Técnico e flashcards: criar, editar, arquivar, avaliar e excluir |
| `estudo/secoes.test.mjs` | Status, edição, grifos que acompanham o texto e aprofundamentos |
| `estudo/abas.test.mjs` | Todas as abas, Visão Geral, troca de documento, falha ao gravar, código de fora e o cronômetro |
| `latex/backup-e-artigo.test.mjs` | Backup `.json`, Glossário do artigo e a folha `.html` |
| `latex/parser-and-zip.test.mjs` | Leitura do LaTeX e o `.zip` |
| `latex/mesa.mjs` | Apoio: o LaTeX Studio no Node, com o banco, um campo de texto e um relógio de mentira |
| `latex/arquivos.test.mjs` | Abrir, excluir, mover, renomear e importar sem misturar textos, e imagens no texto |
| `latex/gravacao.test.mjs` | Gravar sozinho, `Ctrl+S`, trocar de projeto, falhas do banco e os backups |
| `latex/escrita.test.mjs` | Digitar letra por letra, atalhos, recuo, sugestões, localizar e substituir |
| `latex/folha.test.mjs` | A folha: numeração, referências, fórmulas, listas, tabelas, imagens e avisos |
| `latex/pdf.test.mjs` | O pedido ao servidor, a resposta, as falhas e a troca de projeto no meio |
| `latex/test_servidor.py` | O servidor do PDF: passagens, bibliografia, origem do pedido e leitura de arquivos de fora |
| `model3d/animation.test.mjs` e `animation-tools.test.mjs` | Animação do 3D |
| `model3d/arquivo-json.test.mjs` | O JSON de um modelo leva passos, versões e imagens, e abre igual em outro computador |
| `model3d/collab3d.test.mjs` | Duas pessoas no mesmo modelo |
| `model3d/electronics-export.test.mjs` | Peças eletrônicas em OBJ e 3MF |
| `model3d/glb.test.mjs` | O arquivo `.glb` |
| `model3d/historico-incremental.test.mjs` | O modelo refeito aos poucos pelo histórico é igual ao refeito do começo |
| `model3d/indice-da-malha.test.mjs` | A busca sob o mouse acha o mesmo que o three.js, olhando poucos triângulos |
| `model3d/kernel-holes.test.mjs` e `kernel-threads.test.mjs` | Furos e roscas no motor de verdade |
| `model3d/botao-direito.test.mjs` | No 3D o botão direito não abre o menu do navegador |
| `model3d/montagens.test.mjs` | Montagens: criar, ligar, tirar, atualizar e importar sem perder a ligação |
| `model3d/passos-em-sequencia.test.mjs` | Uma peça feita passo a passo é igual à calculada do começo, no motor de verdade |
| `model3d/mesa-montagens.mjs` | Apoio: as montagens com o histórico e o gerenciador de verdade e a página em árvore, sem o motor |
| `model3d/montagens-tela.test.mjs` | Montagens: criar, o painel Subpeças, atualizar sozinha, tirar, desfazer, excluir, copiar e importar |
| `spice/arduino-*.test.mjs` | O Arduino: emulador, janelas e cada peça |
| `spice/test_arduino_bridge.py` | A ponte de compilação |
| `spice/digital-*.test.mjs` | Modelos e circuitos digitais |
| `spice/*.test.mjs` (os outros) | Motor, tempo real, modelos, exemplos, pontas de prova e utilidades |
| `spice/arduino/` | Programas compilados e apoio dos testes do Arduino |
| `spice/build_arduino_examples.mjs` | Gera o `arduino-programs.js` |
| `spice/build_avr_instructions.py` | Gera a tabela de instruções do `vendor/avr8js` |
| `spice/build_esp32.mjs` | Compila os programas de teste e os exemplos do ESP32 |

### 10.16 `vendor/`

| Pasta | O que é | Quem usa |
|---|---|---|
| `tailwind.min.css` | Tailwind compilado, só com as classes usadas | Todos |
| `fonts/` | Fontes | Todos |
| `katex/` | Fórmulas | Todos |
| `marked/` e `dompurify/` | Markdown e limpeza do HTML | Todos |
| `mermaid/` | Diagramas | Todos, sob demanda |
| `html2canvas/` | Imagem de um pedaço da tela | Todos, sob demanda |
| `planegcs/` | Restrições do esboço | 3D e Lousa |
| `three/` | Desenho em 3D | 3D |
| `replicad/` | Motor de sólidos (OpenCascade) | 3D |
| `pdfjs/` | Leitura de PDF | PDF |
| `ngspice-wasm/` | ngspice no navegador; a pessoa baixa à parte | SPICE |
| `onnxruntime-web/` | Roda modelos de IA no navegador; a pessoa baixa à parte | Lousa, para tirar o fundo de imagens |
| `avr8js/` | Emulador do Arduino | SPICE |
| `esp32/` | Emuladores do ESP32 e do ESP32-S3, a ROM de cada chip e os exemplos compilados | SPICE |

Não edite arquivos de `vendor/`. Exceção: `vendor/avr8js/cpu/instruction-table.js`, que é gerado.

### 10.17 Outras pastas

| Pasta | O que tem |
|---|---|
| `agentes/Guia_de_Design.md` | O padrão visual do app: cores, botões, janelas, animações, tela estreita e acessibilidade |
| `agentes/Criar_um_Plano.md` | Como escrever, executar e encerrar um plano, com o modelo |
| `Skill/paperDashSkill.md` | As regras para uma IA gerar o JSON de um documento |
| `Skill/tutorial.md` | Pedidos prontos para usar com essas regras |
| `icons/` | Ícones do app instalado, em quatro tamanhos |

---

## 11. Manter este guia

- **Mudou a estrutura, mude o guia na mesma tarefa.** Arquivo novo, removido ou movido: parte 10. Módulo: também a parte 2. Regra ou passo novo: a receita.
- Descreva **como é hoje**. O histórico fica no Git.
- Escreva para quem nunca viu o projeto: frases curtas, caminho completo e um exemplo real.
- Não copie o que já está em outro documento. Os campos da ficha ficam no `LEIA-ME.md` do modelo.
- Não cole trechos longos de código: eles envelhecem. Aponte o arquivo e o nome da função.
- Medidor de desempenho novo: só a parte 10.15, e só quando a pessoa pediu a medição (7.27).
- Uma receita só entra aqui depois de conferida no código. Encontrou um passo faltando? Acrescente.
- Ao revisar tudo, atualize a data e a versão no começo.
- O `AGENTS.md`, na raiz, é lido em toda conversa: mantenha-o curto. Mudou uma regra essencial ou o número de uma parte, ajuste-o também. O `CLAUDE.md` não tem texto próprio.

Outros documentos desta pasta seguem o mesmo formato: Markdown, em português, um assunto por arquivo.
