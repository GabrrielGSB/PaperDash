# Pastas do PaperDash

> **Situação em 27/12/2026.** O uso foi conferido procurando cada pasta no código do app, dos servidores e dos testes. As pastas sem uso já foram para a Lixeira do Windows (seção 2).

## 1. Resumo

| Pasta | Tamanho | Para que serve | Decisão |
|---|---|---|---|
| `js/` | 8,4 MB | Todo o código do app | ✅ Manter |
| `css/` | 608 KB | Estilos, já divididos por módulo | ✅ Manter |
| `vendor/` | 42 MB | Bibliotecas de terceiros, para funcionar offline | ✅ Manter |
| `icons/` | 44 KB | Ícones do app instalado e das boas-vindas | ✅ Manter |
| `server/` | 558 KB | Programas que rodam no computador | ✅ Manter |
| `tutoriais/` | 29 KB | Tutoriais gravados, listados dentro do app | ✅ Manter |
| `tests/` | 2,4 MB | Testes e ferramentas de geração | ✅ Manter |
| `ferramentas/` | 16 KB | Gerador do manifesto e comando dos testes | ✅ Manter |
| `Planos/` | 1,4 MB | Planejamento e histórico das decisões | ✅ Manter |
| `.claude/` | 1 KB | Como o Claude inicia o servidor | ✅ Manter |
| `Skill/` | 44 KB | Instruções para uma IA gerar o JSON de um artigo | 🟡 Manter e juntar com `Tutorial/` |
| `Tutorial/` | 20 KB | Prompts prontos e um PDF antigo | 🟡 Juntar com `Skill/` |
| `.vscode/` | 1 KB | Uma preferência do editor | 🟡 Opcional |
| `prototipos/` | 26 MB | Teste que deu origem à Modelagem 3D | ⚪ Já apagada |
| `Microsoft/` | 60 KB | Cache do PowerShell, não é do projeto | ⚪ Já apagada |
| `Artigos/` | – | Dois backups de artigos | ⚪ Já apagada do disco |

## 2. O que foi apagado

Em 27/12/2026, para a **Lixeira do Windows**, cerca de 27 MB. Depois disso, todos os módulos abriram no navegador e os testes passaram.

| O quê | Por que era seguro | Como recuperar, além da Lixeira |
|---|---|---|
| `prototipos/` (26 MB) | Nada no app usava. A Modelagem 3D real está em `js/modulos/model3d/`. | O código, pelo Git. As bibliotecas, com o `baixar_bibliotecas.py` que vem junto. |
| `Microsoft/` (60 KB) | Só tinha um cache que o PowerShell refaz sozinho. | Não precisa |
| `vendor/opentype/`, `vendor/flatbush/`, `vendor/flatqueue/` (520 KB) | Ninguém importava: o `replicad` já traz o que precisa dentro dele. | Pelo Git |
| `server/__pycache__/`, `tests/storage/__pycache__/` (350 KB) | O Python recria ao rodar. | Não precisa |

O `.gitignore` novo na raiz evita que `__pycache__/` e `Microsoft/` entrem no Git, mesmo que apareçam de novo. Quatro arquivos de `server/__pycache__/` ainda estão no Git: saem no próximo commit que incluir a exclusão deles.

`Artigos/` já não existe no disco, mas o Git ainda registra a exclusão como pendente. Os dois backups (Rosenblatt 1957 e Widrow 1960) continuam no histórico. O próximo commit que incluir a exclusão conclui a remoção.

## 3. O que cada pasta faz

### Usadas pelo app

**`js/`**: a interface, os módulos e a lógica. Dividida em `base/`, `componentes/` e `modulos/`, como o `css/`. Plano e próximas etapas em `Planos/Reorganizar_JS.md`.

**`css/`**: dividida em `base/`, `componentes/`, `modulos/` e `acabamento/`. A ordem dos arquivos no `index.html` importa.

**`vendor/`**: bibliotecas guardadas no projeto para não depender da internet.

| Subpasta | Usada por |
|---|---|
| `replicad` (23 MB), `three` | Modelagem 3D |
| `planegcs` | Esboço 2D da Modelagem 3D e desenho técnico da Lousa |
| `ngspice-wasm` (9,7 MB), `avr8js` | Simulação de circuitos e de Arduino |
| `pdfjs` | Leitor de PDF |
| `katex`, `marked`, `dompurify`, `mermaid` | Fórmulas, Markdown e diagramas |
| `html2canvas` | Captura de tela para exportar |
| `fonts`, `tailwind.min.css` | Aparência geral |

**`icons/`**: quatro imagens usadas no atalho do app, na aba do navegador e nas boas-vindas.

**`tutoriais/`**: tutoriais gravados pelo próprio app. O servidor local lê e grava aqui, e refaz o `index.json` a cada mudança. Não confundir com `Tutorial/`.

**`server/`**: o navegador sozinho não compila código nem grava no disco, e estes programas fazem isso.

| Arquivo | Função |
|---|---|
| `paperdash_server.py`, `tutorial_store.py` | Abre o app no computador e guarda os tutoriais |
| `paperdash_room.py` | Salas de colaboração da Lousa e da Modelagem 3D |
| `cpp_bridge.py` | Compila e depura C/C++ |
| `latex_bridge.py` | Compila LaTeX |
| `spice_bridge.py` | Roda o ngspice instalado no computador |
| `arduino_bridge.py` | Compila programas de Arduino |
| `start_*` e `Windows/` | Atalhos para iniciar os programas acima. O app cita esses nomes nas mensagens de ajuda. |

### Usadas no desenvolvimento

**`tests/`**: 48 arquivos de teste em Node e 2 em Python, com programas de Arduino compilados como material de teste. Não vai para o usuário, mas é o que mostra se a reorganização do `js/` quebrou algo. 

**`ferramentas/`**: o gerador do manifesto (`gerar_manifesto.py`), **obrigatório** ao criar ou remover arquivos do app, e o comando que roda todos os testes (`testar.mjs`).

**`Planos/`**: na raiz, o que está por fazer; em `Feitos/`, o que terminou; em `Revisar/`, o que espera conferência. Alguns comentários do código apontam para cá.

**`.claude/`**: guarda só como iniciar o servidor local. Sem ela, o Claude teria de descobrir isso de novo.

**`.vscode/`**: silencia um aviso do editor. Apagar não afeta o app.

### Material de apoio

**`Skill/`**: `paperDashSkill.md`, as regras que uma IA segue para transformar um artigo no JSON que o PaperDash importa. O app não lê o arquivo, mas ele faz parte do fluxo de estudo.

**`Tutorial/`**: tem dois arquivos.

- `tutorial.md`: prompts para usar com a Skill. Vale manter, junto dela.
- `tutorial-paperdash-teste.pdf`: versão antiga do PDF de teste. A atual está embutida em `js/modulos/tutoriais/tutorial-data.js`. Pode ser apagado.

Sugestão: levar o `tutorial.md` para `Skill/` e apagar `Tutorial/`. Isso também acaba com a confusão de nome com `tutoriais/`. Os dois textos ainda citam `paperDash.html`, que não existe mais, e precisam dessa correção.

## 4. Arquivos soltos na raiz

| Arquivo | Decisão |
|---|---|
| `index.html`, `boas-vindas.html`, `sw.js`, `manifest.webmanifest` | ✅ Obrigatórios, e precisam ficar na raiz |
| `Instrução.md` | 🟡 Resumo do início do projeto. Descreve 7 módulos, um arquivo único e bibliotecas da internet, o que já não vale. Levar para `Planos/Feitos/` ou apagar. |
| `styles.css`, `tutorial-paperdash-teste.pdf` | ⚪ Já apagados do disco, com a exclusão pendente no Git |

## 5. Ordem sugerida

1. Fazer o commit do que está pendente, para ter um ponto de volta.
2. ~~Apagar os itens da seção 2 e criar o `.gitignore`.~~ Feito.
3. Juntar `Tutorial/` com `Skill/` e resolver o `Instrução.md`.
4. Seguir com a reorganização do `js/`.
