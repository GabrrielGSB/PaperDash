# Criar um módulo

1. Copie esta pasta para `js/modulos/<nome>/`, em minúsculas e sem acento.
2. Preencha o `modulo.json` e troque o `exemplo` dos arquivos pelo nome do módulo.
3. Rode o gerador e os testes:

   ```powershell
   py ferramentas/gerar_manifesto.py
   node ferramentas/testar.mjs
   ```

A aba, as boas-vindas, o Armazenamento, o uso sem rede, a troca de projeto e o backup passam a funcionar sem editar outro arquivo.

**Ainda à mão, se o módulo precisar:**

- **CSS próprio:** crie em `css/modulos/` e ponha o `<link>` no `index.html`. A ordem importa.
- **Tabela no banco:** crie em `DB.open`, no `js/base/dados.js`, subindo a versão do `PaperDashDB`.
- **Ao publicar:** subir `CACHE_NAME`, no `sw.js`, e `VERSION`, no gerador.

Pastas que começam com `_` ficam fora do app.

## A ficha (`modulo.json`)

Os caminhos são relativos à pasta do módulo, ou à raiz quando começam por `js/` ou `vendor/`. Um campo com o nome errado faz o gerador parar e avisar.

| Campo | O que é |
|---|---|
| `id` | Nome interno. Vai para as preferências e o cache de quem usa: não mude depois de publicar |
| `tipo` | `baixavel` (a pessoa escolhe se baixa), `nucleo` (sempre presente) ou `extra` (sempre presente, sem aba) |
| `global` | O objeto que o módulo põe no `window` |
| `abas` | Uma ou mais. `ordem` é a posição na barra; `precisaDocumento` só abre com um documento; `oculta` tira da barra |
| `abas[].boasVindas` | `resumo`, `sobre` e `destaques` da tela inicial. `nome`, se for diferente do da barra; `principal` põe no primeiro grupo |
| `scripts` | Os arquivos carregados ao abrir, **na ordem de carga** |
| `inicio` | `true` para carregar já na abertura do app. Deixa a abertura mais lenta |
| `abertura` | Carregados sempre, mesmo com o módulo não baixado. É o lugar do `projeto.js` |
| `tela` | `margem`: `nenhuma` ou `curta`. `margemDividida`: a mesma coisa com o PDF ao lado. `classe`: posta no `<body>` enquanto a aba está aberta |
| `arquivos` | Pasta do computador: `um` e `muitos` (nomes), `extensoes`, ou `marca` (expressão que reconhece o JSON) e `campos` (grupos de listas que ele tem). `icone` opcional, em 64 × 56 |
| `leve` | `true` para vir junto quando alguém abre o app sem passar pelas boas-vindas |
| `dados` | O que o módulo guarda: `idb`, `localStorage` (com `*`) e `porProjeto` (chaves que mudam com o projeto) |
| `apaga` | Completa a frase "isto apaga…", no Armazenamento |
| `cor`, `icone` | Cor no gráfico do Armazenamento; ícone, só para `extra` |
| `vendor`, `inclui` | Bibliotecas e outros arquivos baixados junto |
| `bibliotecas`, `cacheBibliotecas` | Bibliotecas muito grandes, com um cache próprio que não é refeito a cada versão |
| `usa` | Módulos de que este depende, com o motivo: `{ "lousa": "enviar para a Lousa" }`. O teste acusa uma ligação não declarada |
| `subitens`, `nucleo`, `compartilhado`, `painelProprio` | Casos especiais. Exemplos no SPICE, na Modelagem 3D e no PDF |

## O objeto do módulo

| Função | Quando é chamada |
|---|---|
| `renderWorkspace(aba)` | **Obrigatória.** Desenha em `#main-content` |
| `leaveProject()` | Antes de trocar de projeto: grave o que está pendente |
| `enterProject()` | Depois de trocar: esqueça o que está na memória |
| `loadForCurrentContext()` | Só para `inicio: true`: relê os dados do projeto |
| `onLayoutResize()` | O espaço da aba mudou, com o PDF ao lado |
| `onThemeChange(aba)` | O tema mudou com a aba aberta: só para quem desenha em canvas ou calcula cores |
| `onNavigationChange()` | A barra lateral foi redesenhada |
| `renderSettings(caixa)` | Desenha a seção do módulo nas Configurações. Precisa de um `<div data-module-settings="id">` no `index.html`; sem o módulo carregado, a seção some |
| `applyPlatformConfig(escolhido)` | O sistema operacional ou o perfil de compilação mudou |
| `radialArea()`, `openMainRadial(x, y)` | O botão Menu circular do topo: a área em que o menu vale agora (ou `null`) e a abertura dele naquele ponto. Com um terceiro argumento `true`, o menu do vazio, mesmo com algo escolhido |
| `elementos` | O que a pessoa cria no módulo, para os comandos de voz darem um ID a cada um: `list()` devolve `[{ id, label }]`; `at(nó, x, y)`, o código do que está no ponto; `node(id)`, o elemento da página, ou `box(id)`, o retângulo na tela, se ele for desenhado em canvas; `selected()` e `select(id)`; `ui`, o seletor dos botões que agem sobre a seleção. Sem isso, vale qualquer `data-…-id` da página |
| `isEmptyAt(x, y)` | Se não há nada desenhado naquele ponto. Só para quem desenha em canvas ou acha os elementos pela posição; nos outros, os comandos de voz olham a página |
| `arquivos` | `current()`, `all()` e `open(file)` da pasta do computador |

## Peças prontas

Antes de copiar algo de outro módulo, veja `js/componentes/` e `js/base/`:

| Para | Use |
|---|---|
| Escolher uma cor | `ColorPicker.open({ title, initialHex, anchorEl, onApply })` e `ColorPicker.palette()`. Nada de `<input type="color">` sem `ColorPicker.field(input)` |
| Fonte própria do módulo | `PDFonts.row("<id>", caixa)` no menu de configurações; em canvas, `PDFonts.family("<id>")` |
| Guardar, ler e reduzir imagens | `ImageStore.save`, `.load`, `.normalize` e, para mostrar na página, `.url` |
| Escapar texto em HTML | `escapeHtml(texto)` |
| Microfone para ditar em um campo | um botão com `data-voice-btn` e `data-voice-target="<id do campo>"` |
| Aviso e janela | `showToast`, `openModal` e `closeModal` |
| Editor de menu circular | `RadialMenuEditor.open({ ... })` |
| Mostrar um traço enquanto é feito, em um canvas | `LiveInk.stroke`, `.draw` e `.ahead` |
| Abrir um PDF | `openPdfData(dados, nome)` |
| Carregar outro módulo | `loadModule("id")`, depois de `ModuleState.canOpen("id")` |

Um módulo não pode contar com outro que a pessoa talvez não tenha baixado: confira antes de usar e declare em `usa`.

## O `projeto.js`

Só é preciso se o módulo guarda algo que deve ir no backup. Ele fica separado porque o backup também leva os dados de um módulo que está fechado ou não foi baixado. Se ele não carregar, o backup é recusado, em vez de sair incompleto.
