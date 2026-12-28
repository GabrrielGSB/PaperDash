# Reorganizar a pasta `js/`

> **Situação:** Etapas 0 a 4 e 2B feitas em 27/12/2026. Um módulo novo entra só com a pasta dele, o `app.js` não existe mais e nenhum módulo conta com outro sem declarar.
> **Direção:** mesma divisão do `css/` (base, componentes, módulos), sem etapa de build, em passos pequenos que podem ser desfeitos.
> **Próximo passo:** a reorganização está completa. Resta a Etapa 5 (arquivos grandes), feita aos poucos, e as pendências marcadas com `[ ]`.

---

## 1. Objetivo

1. Saber em que pasta mexer só pelo nome do módulo.
2. **Acrescentar um módulo criando uma pasta**, sem editar listas espalhadas pelo app.
3. Não mudar nada para quem usa: mesmos dados, mesmas telas, mesmo funcionamento offline.

Fora do escopo: mudar de linguagem, adotar framework ou bundler, reescrever módulos que funcionam.

## 2. Situação antes da reorganização

Os caminhos e números de linha desta seção são os de antes da Etapa 1.

São 220 arquivos e cerca de 154 mil linhas.

| Onde | Arquivos | Linhas |
|---|---|---|
| raiz de `js/` | 31 | 51.957 |
| `js/model3d/` | 87 | 32.920 |
| `js/board-editor/` | 38 | 30.595 |
| `js/spice/3d-models/` | 12 | 19.638 |
| `js/spice/` | 28 | 14.963 |
| `js/spice/arduino/` | 24 | 3.962 |

### Problemas, do mais ao menos importante

**1. Um módulo novo exige mexer em 8 arquivos.** Levantamento feito com o Gráficos, o módulo mais recente:

| Arquivo | O que é preciso acrescentar |
|---|---|
| `js/app.js` | ícone e nome em `MODULES` (594), `ModuleState.loaded` (461), salvar e reler ao trocar de projeto (1814 e 1821), chaves por projeto (1949 e 1965), três listas de "abre sem documento" (2654, 2755 e 2769), carregar e desenhar a aba (4054), tabelas do banco e backup |
| `js/disk-folders.js` | quais arquivos são do módulo (123) e como reconhecê-los (142 e 151) |
| `js/storage-manager.js` | cor no gráfico de armazenamento (12) |
| `js/file-icons.js` | ícone dos arquivos (39) |
| `boas-vindas.html` | cópia do nome e do ícone (246), resumo (272) e apresentação (435) |
| `tests/storage/build_manifest.py` | arquivos e dados do módulo (83) |
| `index.html` | `<link>` do CSS (71) |
| `sw.js` | subir `CACHE_NAME` |

Esquecer um deles não gera erro: o módulo só fica incompleto.

**2. `app.js` faz tudo.** Em 5.604 linhas estão banco de dados, estado, cronômetro, texto e LaTeX, importação, projetos, backup, navegação, cabeçalho, janelas, configurações e o carregamento de cada módulo. `study-modules.js` (4.673 linhas) reúne seis abas diferentes.

**3. A ordem de carga está em quatro lugares.** `index.html` (núcleo), `build_manifest.py` (Lousa), `app.js:5199` (SPICE) e `model3d-studio.js:665` (Modelagem 3D).

**4. Módulos dependem de outros módulos.** O seletor de cores é do Quadro, mas é usado pela Lousa, pelo SPICE e pela Modelagem 3D, que chega a carregar o Quadro inteiro (cerca de 150 KB) só por ele (`materials.js:139`).

**5. Funções repetidas.** O escape de HTML (`esc`) foi reescrito em mais de 20 arquivos, em versões que não são iguais: algumas não tratam aspas simples.

### O que já está bom e deve ser aproveitado

- Os módulos **já seguem um contrato informal**: `renderWorkspace()`, `leaveProject()` e `enterProject()`. Falta torná-lo oficial.
- Existe um manifesto único (`module-manifest.js`), lido pela página e pelo `sw.js`.
- Há 40 arquivos de teste em Node, e `test_manifest.py` acusa arquivo fora da lista.

## 3. Decisões

| Decisão | Motivo |
|---|---|
| **Nomes iguais aos do `css/`** | `css/modulos/lousa/` e `js/modulos/lousa/` andam juntos. |
| **Sem build** | O app abre direto do servidor local e do GitHub Pages. Um bundler traria Node e mais uma etapa a cada mudança. |
| **Não converter tudo para `import`/`export`** | Há cerca de 1.080 `onclick="..."` no JS e 180 no `index.html` que dependem de nomes globais. Código novo usa `import`; o antigo fica como está. |
| **Mover primeiro, renomear depois** | Na mudança de pasta os nomes de arquivo ficam iguais. O Git reconhece o histórico e a busca continua funcionando. |
| **Ids e chaves de dados podem mudar** | Devem combinar com o nome atual do módulo (`board` virou `lousa`). A Etapa 2B converte os dados que já existem. |
| **`js/module-manifest.js` fica onde está** | É lido pelo `sw.js`, inclusive o já instalado nos navegadores. |
| **Pastas em minúsculas e sem acento** | O Windows ignora maiúsculas, o GitHub Pages não: `Lousa` e `lousa` funcionariam aqui e quebrariam lá. |

## 4. Estrutura proposta

```text
js/
├── module-manifest.js     gerado, não editar
├── base/                  o app sem nenhum módulo: banco, projeto, navegação, início
├── componentes/           peças usadas por dois ou mais módulos
│   ├── arquivos/          Biblioteca, pasta do computador, backup
│   └── eletronica-3d/     peças eletrônicas em 3D
└── modulos/               uma pasta por módulo
    ├── _modelo/           ponto de partida de um módulo novo
    ├── estudo/            Visão Geral, Seções, Glossário, Cofre, Críticas, Estudo Ativo
    ├── lousa/   quadro/   pdf/   cpp-studio/   markdown/   latex/
    ├── spice/   model3d/  graficos/
    └── musica/  armazenamento/  desempenho/  tutoriais/
```

### Regras

1. `base/` não conhece nenhum módulo pelo nome.
2. `componentes/` pode usar `base/`, nunca `modulos/`.
3. Um módulo usa `base/` e `componentes/`. Precisou de algo de outro módulo? Ou vira componente, ou passa por uma verificação de que o outro está baixado.
4. Usado por um módulo só: fica no módulo, mesmo que pareça genérico.
5. Cada módulo expõe **um** nome global (`window.GraficosStudio`).

**Exceção conhecida:** o desenho técnico da Lousa usa o esboço 2D da Modelagem 3D. Os dois são um objeto só (`Model3DStudio`), e separá-los é um trabalho à parte. O esboço fica em `model3d/esboco/` e continua no grupo `shared` do manifesto.

## 5. Como fica a criação de um módulo

### 5.1 A ficha: `modulo.json`

Cada pasta de módulo tem uma ficha com tudo o que hoje está espalhado:

```json
{
  "id": "graficos",
  "global": "GraficosStudio",
  "abas": [{ "id": "graficos", "label": "Gráficos", "short": "Gráficos", "ordem": 150, "icon": "<path .../>" }],
  "scripts": ["graficos-studio.js"],
  "precisaDocumento": false,
  "leve": true,
  "cor": "#c084fc",
  "boasVindas": { "resumo": "Crie e exporte gráficos...", "destaques": [["2D e 3D", "Curvas no plano..."]] },
  "dados": {
    "idb": [{ "db": "PaperDashDB", "stores": ["graphs", "graph_presets", "graph_style_snapshots"] }],
    "localStorage": ["paperdash-graficos-*"],
    "porProjeto": ["paperdash-graficos-last"]
  },
  "apaga": "todos os gráficos salvos, os presets e os estilos de exportação"
}
```

- `scripts` é a **ordem de carga**, e passa a ser o único lugar que a define.
- Campos opcionais: `inicio` (carregar na abertura, como Lousa e Quadro), `vendor`, `libCache` e `subitens` (como o motor do SPICE).

O gerador lê todas as fichas e monta o `module-manifest.js`. A página, o `sw.js`, o Armazenamento e as boas-vindas leem dele. As fichas não são baixadas pelo navegador, então não há pedido extra na abertura.

### 5.2 O contrato: o que o módulo sabe fazer

```js
window.GraficosStudio = {
  renderWorkspace(aba) {},   // obrigatório: desenha a aba em #main-content
  leaveProject() {},         // opcional: grava o que está pendente
  enterProject() {},         // opcional: esquece a memória e relê o projeto atual
  arquivos: {}               // opcional: como salvar e abrir na pasta do computador
};
```

**O backup fica à parte, em `projeto.js`** (diferente do que este plano previa). O backup leva os dados de um módulo mesmo que ele esteja fechado ou não baixado. Dentro do script do módulo, esses dados sumiriam do arquivo sem aviso. O `projeto.js` é pequeno, carregado sempre na abertura, e cuida também de mudar o dono e excluir o conteúdo do projeto. Se algum não carregar, o backup é recusado, em vez de sair incompleto.

### 5.3 Passo a passo

Está em `js/modulos/_modelo/LEIA-ME.md`, com todos os campos da ficha: copiar a pasta, preencher o `modulo.json`, rodar `py ferramentas/gerar_manifesto.py` e os testes.

**Continua manual:** o `<link>` do CSS no `index.html`, porque a ordem dos estilos importa, e a criação de uma tabela nova no banco, subindo a versão, porque mexe em dados do usuário.

## 6. Para onde vai cada arquivo

Todos os nomes abaixo são de arquivos `.js` e não mudam nesta etapa.

### Núcleo e componentes

| Destino | Arquivos |
|---|---|
| `js/` | `module-manifest` |
| `js/base/` | `app` (dividido na Etapa 3, ver a lista lá) |
| `js/componentes/` | `file-icons`, `header-help`, `radial-sectors`, `typing-rise` (e os criados nas Etapas 3 e 4) |
| `js/componentes/arquivos/` | `library-explorer`, `disk-folders`, `folder-sync`, `gdrive-sync` |
| `js/componentes/eletronica-3d/` | toda a pasta `spice/3d-models/` (12 arquivos e o `preview.html`) |

As peças 3D hoje ficam em `spice/`, mas só a Modelagem 3D as usa. O plano `Spice_Studio_3D.md` prevê usá-las também no SPICE, por isso viram componente.

### Módulos de um ou poucos arquivos

| Destino | Arquivos |
|---|---|
| `js/modulos/estudo/` | `study-modules` (dividido na Etapa 3) |
| `js/modulos/quadro/` | `kanban-board` |
| `js/modulos/pdf/` | `pdf-viewer` |
| `js/modulos/cpp-studio/` | `cpp-studio` |
| `js/modulos/markdown/` | `markdown-studio` |
| `js/modulos/latex/` | `latex-studio` |
| `js/modulos/graficos/` | `graficos-studio` |
| `js/modulos/musica/` | `music-player`, `music-files` |
| `js/modulos/armazenamento/` | `storage-manager` |
| `js/modulos/desempenho/` | `perf-monitor` |
| `js/modulos/tutoriais/` | `tour-copy`, `tutorial-data`, `tutorial-engine`, `tutorial-timeline`, `tutorial-colors`, `tutorial-library` |

### Lousa

| Destino | Arquivos |
|---|---|
| `js/modulos/lousa/` | `board-editor`, `board-files`, `board-help`, `collab` |
| `js/modulos/lousa/edicao/` | `board-arrows`, `board-rotate`, `board-elements`, `board-frames`, `board-resize-guides`, `board-clipboard`, `board-custom-shapes`, `board-model3d` |
| `js/modulos/lousa/aparencia/` | `board-colors`, `board-text-styles`, `board-pens`, `board-chalk`, `board-sounds` |
| `js/modulos/lousa/menu-circular/` | `board-radial-menu`, `board-radial-editor` |
| `js/modulos/lousa/desenho-tecnico/` | `board-cad`, `board-cad-sketch` |
| `js/modulos/lousa/blocos-cpp/` | `board-cpp-adapter`, `board-cpp-defs`, `board-cpp-eval`, `board-cpp-loop-blocks`, `board-cpp-map`, `board-cpp-math`, `board-cpp-menus`, `board-cpp-render`, `board-cpp-runner`, `board-cpp-set`, `board-cpp-ternary`, `board-cpp-vector` |
| `js/modulos/lousa/animacoes/` | `board-anim-core`, `board-anim-export`, `board-anim-presets`, `board-anim-render`, `board-anim-stage`, `board-anim-timeline`, `board-anim-ui` |

### SPICE

| Destino | Arquivos |
|---|---|
| `js/modulos/spice/` | `spice-studio`, `spice-utils`, `spice-json-io` |
| `js/modulos/spice/motor/` | `spice-engine-adapter`, `spice-engine-bridge`, `spice-engine-ideal`, `spice-engine-wasm`, `spice-worker`, `spice-raw-parser`, `spice-live`, `spice-live-core` |
| `js/modulos/spice/netlist/` | `spice-netlist-gen`, `spice-netlist-editor` |
| `js/modulos/spice/esquematico/` | `spice-schematic`, `spice-symbols`, `spice-design-editor`, `spice-radial`, `spice-probe` |
| `js/modulos/spice/modelos/` | `spice-models`, `spice-models-explorer`, `spice-model-code-editor`, `spice-model-formats`, `spice-model-import`, `spice-digital-models` |
| `js/modulos/spice/exemplos/` | `spice-examples-explorer`, `spice-templates`, `spice-digital-templates` |
| `js/modulos/spice/resultados/` | `spice-waveforms`, `spice-report` |
| `js/modulos/spice/arduino/` | `arduino-breaks`, `arduino-code`, `arduino-core`, `arduino-dwarf`, `arduino-elf`, `arduino-examples`, `arduino-memory`, `arduino-programs`, `arduino-registers`, `arduino-sync`, `atmega328p-map`, `avr-chips`, `avr-disasm` |
| `js/modulos/spice/arduino/pecas/` | `dht11`, `hc-sr04`, `i2c-bus`, `keypad4x4`, `lcd-i2c`, `lcd-view`, `lcd1602`, `oled-view`, `servo`, `servo-view`, `ssd1306` |

### Modelagem 3D

| Destino | Arquivos |
|---|---|
| `js/modulos/model3d/` | `model3d-studio`, `collab3d`, `files-window`, `clipboard`, `configs`, `parts`, `radial-config` |
| `js/modulos/model3d/motor/` | `kernel-worker`, `kernel-form`, `kernel-inspect`, `kernel-mesh`, `kernel-modify`, `kernel-scale`, `kernel-standard`, `kernel-surface`, `mesh-core`, `mesh-edit`, `mesh-recognize`, `meshcache`, `standard-data`, `subd`, `spline`, `exporters` |
| `js/modulos/model3d/esboco/` | `sketch`, `sketch-edit`, `sketch-import`, `sketch-text`, `sketch-tools`, `constraints`, `dimensions`, `marquee` |
| `js/modulos/model3d/pecas/` | `solids`, `extrude`, `revolve`, `modify`, `refine`, `surface`, `forms`, `mesh-ops`, `construct`, `references`, `tools`, `electronics` |
| `js/modulos/model3d/historico/` | `history`, `parametric`, `steppreview` |
| `js/modulos/model3d/montagem/` | `assembly`, `joints`, `joints-solve`, `contact` |
| `js/modulos/model3d/analise/` | `inspect`, `mesh-analysis`, `analysis-worker`, `simulate`, `sim-worker`, `fem`, `fem-mesh`, `fem-shape`, `dynamics`, `inertia` |
| `js/modulos/model3d/animacao/` | `animation`, `animation-core`, `animation-curves`, `animation-extras`, `animation-glb`, `animation-shapes`, `animation-timeline`, `animation-tools`, `animation-video`, `record` |
| `js/modulos/model3d/cena/` | `viewport`, `viewcube`, `ruler`, `hover`, `arrow`, `measures`, `boxselect`, `refimages`, `tablebuttons`, `formcage`, `looks`, `render`, `textures`, `materials`, `appearance`, `images` |
| `js/modulos/model3d/desenho/` | `drawing`, `drawing-sheet` |

## 7. Execução

Cada etapa termina com o app funcionando. Dá para parar depois de qualquer uma. Sem commits: antes de cada etapa, renovar a cópia local do projeto.

### Etapa 0: preparar

- [x] **Ponto de volta:** cópia local do projeto, no lugar do commit.
- [x] **Peças eletrônicas 3D no manifesto.** Os 12 arquivos de `spice/3d-models/` agora são baixados com a Modelagem 3D.
- [x] **Títulos no meio da linha no LaTeX.** O teste estava certo: `\subsection` no meio da linha vale no LaTeX. A pré-visualização também perdia o texto depois de um título na mesma linha, como em `\paragraph{Nota} texto`. Os dois foram corrigidos e têm teste.
- [x] **`node ferramentas/testar.mjs`** roda todos os testes, quatro por vez. Com um nome depois (`latex`, `model3d`), roda só aqueles. Resultado: 42 de 42, em cerca de 2 minutos.

### Etapa 1: mover os arquivos

- [x] 219 arquivos `.js` e o `preview.html` nas pastas da seção 6. Só mudaram linhas de caminho.
- [x] Os quatro casos manuais abaixo. O cache de formas 3D agora falha, e recalcula, se faltar um arquivo do motor.
- [x] Gerador e manifesto: mesmo conteúdo de antes, com os caminhos novos. Versão 1.14.1 e cache 881.
- [x] `tests/js/caminhos.test.mjs`, que fica no projeto: confere a sintaxe de todo o `js/` e se cada caminho citado existe, com maiúsculas e minúsculas exatas. Roda junto com os outros testes.
- [x] 43 de 43 testes, e o servidor local entregando todos os arquivos.
- [x] Todos os módulos abertos no navegador, sem erro: motor 3D, análises, desenho técnico, simulação de circuito, Arduino em tempo real, PDF, salas da Lousa e da Modelagem 3D com um convidado, instalação e uso sem rede.

**Corrigido depois do teste:** quem marca a Modelagem 3D nas boas-vindas agora recebe também as bibliotecas grandes dela (25 MB), e a primeira abertura funciona sem rede. O download vem em segundo plano, depois do núcleo, e continua na abertura seguinte se for interrompido (`fetchChosenLibraries`, em `js/base/app.js`).

**Como foi feito:** só mudança de pasta e de caminhos, por um script de uso único com a tabela da seção 6. Ele usa o caminho completo, e não só o nome: `materials` e `textures` existem em duas pastas.

O script acertou sozinho:

- `import` relativos, inclusive os de `vendor/`, que mudam de profundidade;
- textos `"./js/..."` no JS e no `index.html`;
- caminhos nos testes e no gerador do manifesto;
- comentários que citam arquivos.

**Acertados à parte, porque o caminho é montado em tempo de execução:**

| Arquivo | Cuidado |
|---|---|
| `model3d/meshcache.js:17` e `:19` | Lê 14 arquivos do motor para saber se a forma guardada ainda vale. **Com o caminho errado não aparece erro:** o app passa a reaproveitar formas calculadas por uma versão antiga. Fazer falhar se a resposta não for `ok`. |
| `model3d/inspect.js:19` | Abre `analysis-worker` e `sim-worker` pelo nome. Os dois ficam na mesma pasta que ele. |
| `model3d/kernel-worker.js:14` e `constraints.js:6` | Caminho do `.wasm` relativo ao próprio arquivo. |
| `spice/spice-engine-wasm.js:13` a `15` | Worker e motor relativos ao próprio arquivo. |

Outros pontos:

- `tour-copy.js` continua sendo o **primeiro** script do `index.html`.
- Subir `VERSION` no gerador **e** `CACHE_NAME` no `sw.js`. Sem a nova versão, os caminhos antigos ficam ocupando espaço no cache dos módulos.
- Quem estiver com o app aberto durante a atualização pode não conseguir abrir um módulo ainda não carregado até recarregar a página. Acontece uma vez só.

**Conferir:** nenhum caminho antigo restante, todo arquivo citado existe, sintaxe de todos os arquivos, todos os testes, e abrir cada módulo no app.

### Etapa 2: fichas e contrato

- [x] 15 fichas `modulo.json`, montadas por script a partir dos dados que já existiam.
- [x] Gerador em `ferramentas/gerar_manifesto.py`, no lugar de `tests/storage/build_manifest.py`. O manifesto tem os mesmos arquivos de antes, mais os 8 novos. Campo errado na ficha para o gerador com uma mensagem clara.
- [x] `js/base/modulos.js`: um carregador só, sem nenhuma lista de módulos. Cada script é carregado uma única vez, peça quem pedir.
- [x] `js/base/backup.js` e um `projeto.js` em cada módulo que guarda dados.
- [x] `arquivos` dentro de cada módulo; os nomes e o reconhecimento vêm da ficha.
- [x] Armazenamento e boas-vindas leem o manifesto. A cópia dos nomes e ícones nas boas-vindas acabou.
- [x] `_modelo/`, com um módulo de exemplo que funciona e o `LEIA-ME.md`.
- [x] A ordem de carga está só nas fichas. Exceções: o núcleo, no `index.html`, e as partes da Modelagem 3D que usam `import`.

**Como foi conferido:**

- `tests/base/backup.test.mjs`: o backup foi gravado com o código antigo e comparado com o novo, exportando, restaurando, mudando de projeto e excluindo.
- `tests/base/modulos.test.mjs`: o módulo de exemplo entra sem mexer em outro arquivo.
- No navegador: todos os módulos, uso sem rede, salas com convidado e a atualização de quem tinha a versão anterior, com os dados mantidos.

**Corrigido no caminho:** um projeto em branco só com desenho técnico na Lousa perdia o desenho ao importar um documento por cima.

**Visto no caminho, já era assim antes. Decidir:**

- [x] **Markdown e LaTeX no backup.** O código do C/C++ já ia, junto com o progresso do documento; faltava só o escrito sem documento. Os exemplos que ninguém mexeu ficam de fora.
- [x] **Importar um documento sobre um projeto em branco** não perde mais o código C/C++ nem os projetos LaTeX escritos nele.
- [x] **Restaurar o backup do documento aberto** relê também o C/C++, que antes regravava o código antigo por cima.
- [x] Ao excluir um documento, a lousa principal e os projetos LaTeX dele também são apagados, e o aviso diz quantos são. O documento aberto é fechado antes: na troca para o próximo, o que estava na memória era gravado de novo.
- [x] O que sobrou de documentos excluídos antes disso e as imagens que nada mais usa aparecem no Armazenamento, em "Sobras de documentos excluídos" (`armazenamento/sobras.js`). Dá para exportar como backup ou apagar, sempre com confirmação.

### Etapa 2B: ids e chaves com o nome atual

- [x] **Ids:** `board` → `lousa`, `kanban` → `quadro`, `overview` → `visao-geral`, `sections` → `secoes`, `glossary` → `glossario`, `vault` → `cofre`, `results` → `criticas`, `study` → `estudo-ativo`, `music` → `musica`, `library` → `biblioteca`, `storage` → `armazenamento`.
- [x] **Chaves** sempre como `paperdash-<módulo>-<nome>`. A lista completa está em `js/base/conversao.js`.
- [x] **Conversão na primeira abertura**, antes de qualquer leitura: chaves, ordem e abas ocultas, última aba, módulos baixados, limpeza pendente, tutoriais gravados e links do PDF.
- [x] **Cópia dos valores antigos** no banco `PaperDashNomesAntigos`. Não ficam duplicados no `localStorage`, que tem limite pequeno e poderia parar de salvar.
- [x] **Ficam como estavam, de propósito:** tabelas do banco, caches das bibliotecas grandes, marcas dos arquivos exportados, campos do JSON dos artigos e do backup, e os links das salas.
- [x] **Versão 1.15.0**, no gerador e na barra lateral; cache 886.
- [x] `tests/base/conversao.test.mjs`, e uma atualização de verdade no navegador, da 1.14.0 publicada para esta, com lousa, cartões, Markdown, formas, abas, módulos baixados, link do PDF e backup antigo.
- [ ] **Numa versão futura**, quando ninguém mais vier de antes da 1.15: apagar `conversao.js`, `idAntigo` nas fichas, `formerId` no `sw.js` e em `modulos.js`, e o banco `PaperDashNomesAntigos`.

**Corrigido no caminho:**

- O Armazenamento não contava nem apagava os documentos do Markdown de cada projeto.
- Apagar os dados da Lousa apagava também a preferência de sistema operacional, que é do app inteiro.

**Visto no caminho, já era assim antes:**

- [x] As formas próprias e os subfluxos da Lousa, e as simulações salvas no SPICE, não iam no backup. Agora vão em todo backup, menos nos tutoriais, porque valem para todos os projetos. Na volta se juntam ao que já existe, e os exemplos de fábrica sem alteração ficam de fora.
- [x] Os modelos próprios do SPICE também não iam. Agora vão os criados e os de fábrica editados. Na volta, um modelo do usuário fica no lugar do de fábrica com o mesmo nome.
- [x] A função que cria um subcircuito a partir do esquema existia, mas nenhum botão a chamava. Agora há o botão "Criar subcircuito do esquema" no Gerenciador de Modelos (`modelos/spice-subcircuit.js`). O subcircuito fica salvo ali e vai no backup.
- [x] **Amp-op ideal do SPICE dava valor errado no motor offline:** o ngspice não limita com `LIMIT(x, -15, 15)`, e a saída ia a 100000 V. Agora é `max(-15, min(15, x))`. Os modelos já gravados e os de um backup antigo são corrigidos ao ler.

### Etapa 3: dividir `app.js` e `study-modules.js`

- [x] `app.js` virou 15 arquivos e `study-modules.js`, 7. Um script comparou linha a linha: são as mesmas, só mudaram de lugar.
- [x] Os arquivos novos ficam na mesma posição da página, e os eventos continuam na mesma ordem.
- [x] Teste novo em `tests/js/caminhos.test.mjs`: nenhum nome global repetido entre os scripts da página, e todo botão do `index.html` chama uma função que existe.
- [x] Conferido no navegador: cabeçalho, cronômetro, configurações, barra lateral, estudo, importação, exclusão, todos os módulos, salas, uso sem rede e atualização da versão anterior.

| Arquivo em `js/` | O que tem | Linhas |
|---|---|---|
| `base/dados.js` | banco `PaperDashDB` | 195 |
| `base/plataforma.js` | sistema operacional e perfil de programação | 162 |
| `base/estado.js` | `APP`, progresso do documento e bibliotecas sob demanda | 111 |
| `base/modulos.js` | registro, carga e abertura dos módulos | 180 |
| `base/backup.js` | exportar, restaurar, mudar de dono e excluir | 218 |
| `base/texto.js` | Markdown, fórmulas, diagramas, escape de HTML | 334 |
| `base/projeto.js` | abrir, trocar, criar em branco e excluir projeto | 217 |
| `base/importacao.js` | importar e mesclar JSON, tutorial de exemplo | 409 |
| `base/navegacao.js` | barra lateral, abas ocultas, arrastar | 733 |
| `base/cabecalho.js` | título, progresso, botões do topo | 672 |
| `base/configuracoes.js` | tema e janela de Configurações | 340 |
| `base/inicio.js` | abertura do app, sempre por último | 84 |
| `componentes/cronometro.js` | cronômetro e alarme | 300 |
| `componentes/janelas.js` | abrir e fechar janelas, avisos | 221 |
| `componentes/pd-select.js` | listas de opções | 272 |
| `modulos/pdf/divisao.js` | PDF em aba própria ou ao lado | 287 |
| `modulos/estudo/atalhos.js` | saltos entre abas, balão do glossário | 86 |
| `modulos/estudo/visao-geral.js` | Visão Geral | 926 |
| `modulos/estudo/glossario.js` | Glossário | 708 |
| `modulos/estudo/secoes.js` | Trilha de Seções | 1793 |
| `modulos/estudo/cofre.js` | Cofre Técnico | 708 |
| `modulos/estudo/criticas.js` | Críticas | 63 |
| `modulos/estudo/estudo-ativo.js` | flashcards e dúvidas | 463 |
| `modulos/estudo/estudo.js` | as seis abas no contrato dos módulos | 21 |

### Etapa 4: desfazer as dependências entre módulos

**A regra:** ninguém conta com um módulo que a pessoa talvez não tenha baixado. Depender do que está sempre presente (núcleo, componentes, estudo) não é problema.

- [x] **Seletor de cores** em `componentes/seletor-de-cor.js` (`ColorPicker`). A Modelagem 3D não carrega mais o Quadro por causa dele, e a Lousa e o SPICE não caem mais no seletor do navegador.
- [x] **Imagens** em `componentes/imagens.js` (`ImageStore`): um depósito só para a Lousa, os aprofundamentos e a Modelagem 3D.
- [x] **Editor do menu circular** em `componentes/radial-editor.js`.
- [x] **Barrinha de seleção de texto** em `componentes/popover-arrastavel.js`, usada pelas Seções e pelo PDF.
- [x] **`base/` e `componentes/` sem nenhum módulo baixável.** Tema, tamanho da tela, barra lateral, perfil de programação e Configurações agora avisam os módulos pelo contrato (`onThemeChange`, `renderSettings` e outros, no `LEIA-ME.md` do modelo).
- [x] **Um `escapeHtml` só** para o que roda na página. Os arquivos testados sem a página mantêm o próprio, agora todos com aspas simples e duplas.
- [x] **`tests/js/dependencias.test.mjs`** acusa uma ligação nova. As que são de verdade ficam em `"usa"`, na ficha, com o motivo: enviar um circuito ou um modelo para a Lousa, links das marcações do PDF, miniatura da Lousa na Visão Geral e o desenho técnico, que é o esboço da Modelagem 3D.

**Corrigido no caminho:**

- Sem a Lousa baixada, o SPICE e a Modelagem 3D não conseguiam editar o menu circular, e imagens grandes não eram reduzidas no 3D.
- Abrir um PDF pela pasta do computador falhava se o leitor ainda não tivesse sido usado.
- A seção da Lousa nas Configurações aparecia, sem efeito, para quem não a baixou.

### Etapa 5: dividir os arquivos grandes, aos poucos

Sem mutirão: dividir quando for mexer. Ordem sugerida: `board-editor` (5.872), `graficos-studio` (4.004), `pdf-viewer` (3.780), `kanban-board` (3.650), `sketch` (3.646), `latex-studio` (3.471). Referência: acima de 1.500 linhas, procurar uma divisão natural. Catálogos de peças e dados podem passar disso.

## 8. Riscos

| Risco | Como evitar |
|---|---|
| Caminho esquecido só aparece ao abrir um recurso raro | Script que confere se todo caminho citado existe, mais os quatro casos manuais da Etapa 1 |
| App quebrar só no GitHub Pages por causa de maiúsculas | O mesmo script compara o nome exato no disco |
| Perda de dados na troca de ids e chaves | Conversão da Etapa 2B, com cópia dos valores antigos; backup testado antes e depois |
| Sala de colaboração parar | O servidor da sala libera `/js/` inteiro, então as subpastas já funcionam. Testar com um convidado |
| Trabalho novo no meio da mudança | Fazer a Etapa 1 de uma vez, sem outra tarefa aberta em `js/` |

## 9. Outras pastas que vale organizar

Nenhuma é urgente. A lista completa, com o que pode ser apagado, está em `Planos/Pastas_do_PaperDash.md`.

- **`tests/`**: o gerador do manifesto já foi para `ferramentas/`. Faltam `build_arduino_examples.mjs` e `build_avr_instructions.py`.
- **`server/`**: junta sete arquivos Python e nove iniciadores. Separar os iniciadores em `server/iniciar/` só depois do JS, porque o app cita esses caminhos nas mensagens de ajuda.
- ~~**`Skill/` e `Tutorial/`**: tratam do mesmo assunto e podem virar uma pasta só.~~ Feito em 27/12/2026.
- **`css/`, `icons/`, `vendor/`**: estrutura boa, não mexer.
