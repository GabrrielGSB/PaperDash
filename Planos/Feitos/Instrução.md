# Instrução inicial do PaperDash

> **Documento histórico.** Descreve o começo do projeto e está guardado pelas decisões que explica (seções 3 e 4).
> O que mudou: o app não é mais um arquivo único com 7 módulos e bibliotecas da internet. O `paperDash.html` virou `index.html`, `css/` e `js/`, funciona sem internet, e a Skill de IA já existe em `Skill/`. Os links para o `paperDash.html` e para o PDF de teste não funcionam mais.
> Para o estado atual, veja `Planos/Pastas_do_PaperDash.md` e `Skill/paperDashSkill.md`.

---

## 1. Objetivo

Criar uma skill de IA para gerar e atualizar incrementalmente, ao longo de uma conversa sobre um artigo científico em PDF, uma dashboard interativa de estudo que permita compreender o documento por completo sem depender de perguntas avulsas no histórico do chat. O objetivo é acelerar o processo de leitura e revisão, oferecendo um formato acessível sem internet (offline), compatível com PC, celular e tablet, e voltado para estudo ativo (não apenas leitura passiva).

---

## 2. Situação atual

* **Fase atual:** o usuário está aprimorando a interface do visualizador antes de empacotá-lo como PWA 100% offline e criar a skill de IA.
* **O que já está pronto:**
  * Arquitetura definida: **Modelo Híbrido (Visualizador HTML/PWA fixo + dados em JSON)**.
  * Esquema JSON (`"schema_version": "1.0"`) definido para carga inicial (`"type": "init"`), atualização incremental declarativa por IDs (`"type": "patch"`), backup completo (`"type": "backup"`) e estado local do usuário (`user_state`).
  * Visualizador funcional em arquivo único HTML/CSS/JS ([paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html)), evoluído a partir de `paperdash.html` / `paperdash_visualizador_interativo_de_artigos_cient_ficos.html`, `paperDashV1.html` e `paperDashV2.html`, contendo:
    * **7 módulos interativos (`MODULES`):** **Visão Geral** (`overview`), **Glossário & Notação** (`glossary`), **Trilha de Seções** (`sections`), **Cofre Técnico** (`vault`), **Resultados & Crítica** (`results`), **Estudo Ativo & Q&A** (`study`) e **Leitor de PDF** (`pdf`).
    * **Leitor de PDF embutido (`PDFViewer` via `PDF.js 3.11.174`):**
      * Exibição em **Split View** (lado a lado em telas `>= 1024px`) ou em **Aba Dedicada** (`pdf`).
      * **3 modos de visualização** configuráveis no modal de configurações do PDF (`#pdf-settings-modal`): **Tira longa** (`scroll`), **Uma página** (`single`, com transição animada de página) e **Duas páginas lado a lado** (`double`).
      * Seleção de arquivo ou arrastar-e-soltar (drag-and-drop), botão **"Carregar PDF de teste"** embutido (`TUTORIAL_TEST_PDF_BASE64`, correspondente ao arquivo [tutorial-paperdash-teste.pdf](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/tutorial-paperdash-teste.pdf) na pasta do projeto), e substituição do PDF sem alterar o JSON nem as anotações.
      * Zoom (`0.5x` a `10.0x`), ajuste à largura (`fitWidth`), pinch-to-zoom e toque lateral em dispositivos touch, camada de texto selecionável (`textLayer`), busca de termos no PDF com destaque e navegação entre ocorrências, atalhos de teclado (`ArrowLeft`/`ArrowRight`) e salto direto por página a partir das seções (`sec.page` via `jumpToPdfPage()`).
    * **Persistência offline via `IndexedDB` (`"PaperDashDB"`, versão `2`):**
      * Stores `"papers"` (`keyPath: "paper_id"`), `"user_states"` (`keyPath: "paper_id"`) e `"pdfs"` (`keyPath: "slot_id"`), mantendo o isolamento entre conteúdo importado, progresso/anotações locais e o PDF ativo (limite de 1 PDF ativo salvo por vez em `"active"`), além de fallback em memória.
    * **Motor de importação e merge idempotente:** detecta `"init"`, `"patch"` e `"backup"`, com correção automática de barras invertidas de LaTeX (`autoEscapeLatexInJson`).
    * **Renderização e leitura ativa:** KaTeX e Mermaid com fallback em texto legível quando offline, popover clicável do glossário dentro dos textos, navegação cruzada entre módulos, alternância para ocultar/exibir detalhes no Glossário (`glossaryHideDetails`) e no Cofre Técnico (`vaultHideDetails`), e botão para expandir/recolher todas as seções.
    * **Layout e feedback visual aprimorados:** cabeçalho retrátil (`#header-toggle-btn`) e menu lateral retrátil no desktop (`#sidebar-toggle-btn`) com estado salvo em `localStorage`; tema claro/escuro; barra de progresso de leitura animada em duas camadas (`#reading-progress-lead` e `#reading-progress-bar`, `1000ms`); indicador de PDF ativo no botão do cabeçalho (`#header-pdf-dot`); e notificações em cascata sequencial (`ToastManager`).
    * **Inicialização vazia + Tutorial agnóstico:** inicia em espaço vazio (`setEmptyWorkspace()`) quando não há documentos salvos, com botão de Tutorial no cabeçalho que carrega `TUTORIAL_PAPER`, opção `"Carregar Patch do Tutorial"` (`TUTORIAL_PATCH`) no modal de importação e PDF de teste embutido para experimentar o leitor.
* **O que ainda falta:**
  * Definir e aplicar eventuais melhorias adicionais na interface de [paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html) antes de congelá-la (ex.: busca global entre módulos, edição direta de cards, refinamentos visuais/mobile).
  * Transformar o protótipo em PWA 100% offline real (manifesto, Service Worker e bibliotecas locais sem dependência de CDN, inclusive para Tailwind, KaTeX, Mermaid e PDF.js).
  * Criar e testar a skill de IA (system prompt e regras de geração para `"init"` e `"patch"` com PDFs reais, incluindo `sections[].page` para integração direta com o leitor de PDF).

---

## 3. Decisões tomadas

* **Modelo Híbrido (Visualizador fixo + JSON):** escolhido em vez de HTML único reescrito pela IA ou Markdown simples porque separa interface de conteúdo, evita quebra de layout e estouro de tokens em conversas longas, garante interatividade rica e viabiliza uso offline em PC, Android e iOS (via PWA).
* **Ordem de construção (Interface primeiro, Skill depois):** escolhida pelo usuário para deixar a interface no melhor estado possível antes de projetar a skill de IA.
* **Isolamento de estado (`paper_data` vs. `user_state` vs. `pdfs`):** os dados vindos da IA ficam na store `"papers"`, as marcações pessoais (status de seção, anotações e revisões de flashcards) ficam na store `"user_states"` e o PDF ativo fica na store `"pdfs"` do `IndexedDB`, garantindo que nenhum `"patch"` nem troca de PDF apague anotações ou zere o progresso do usuário.
* **Limite de 1 PDF ativo no `IndexedDB` (`slot_id: "active"`):** evita que múltiplos binários PDF saturem o armazenamento local do navegador; carregar um novo PDF substitui o anterior sem afetar a biblioteca de JSONs nem as notas.
* **Leitor de PDF em Split View + Aba Dedicada + 3 modos de página:** permite estudar os módulos ao lado do artigo original no desktop (ou em tela cheia/aba dedicada) com modos `"scroll"`, `"single"` e `"double"`, além de salto direto por página (`sections[].page`).
* **Patch declarativo baseado em IDs semânticos (em vez de JSON Patch RFC 6902 por índice):** escolhido porque LLMs erram índices numéricos de array com frequência e porque IDs semânticos (`"sec_2"`, `"g_lambda"`, `"thm_1"`) permitem merge idempotente (importar o mesmo patch duas vezes não duplica dados).
* **Notificações de importação em cascata (`ToastManager`):** definidas pelo usuário com 1 item em destaque por vez, 2 itens anteriores acima com transparência progressivamente maior, animação completa e intervalo de `0.5s` (`500ms`) entre itens.
* **Interface inicialmente vazia + Tutorial agnóstico (com JSON, Patch e PDF de teste):** decisão do usuário para que a tela comece limpa e qualquer pessoa consiga aprender a usar a ferramenta (inclusive o leitor de PDF) sem depender de um artigo científico específico.
* **Maximização da área útil de leitura:** cabeçalho e menu lateral retráteis persistidos em `localStorage`, útil especialmente durante leitura em Split View.

---

## 4. Restrições e preferências

* **Acesso offline e multiplataforma:** precisa funcionar sem internet e ser visualizável em praticamente qualquer aparelho (PC, celular, tablet — Android e iOS).
* **Interatividade obrigatória:** o usuário não quer apenas ler texto estático; a dashboard precisa permitir interação (filtros, abas, tooltips, acordeões, progresso, anotações, flashcards, leitor de PDF com busca e zoom).
* **O que deve ser evitado:**
  * PDF interativo (leitores mobile bloqueiam JavaScript embutido).
  * Jupyter/Colab (depende de internet/kernel e tem leitura ruim no celular).
  * IA reescrevendo o arquivo HTML completo a cada turno da conversa.
  * JSON Patch RFC 6902 baseado em índices numéricos de array.
  * Tutorial atrelado a um artigo científico específico.
* **Formato e ferramentas em uso:** HTML/CSS/JS em arquivo único, Tailwind CSS, KaTeX, Mermaid.js, PDF.js, `IndexedDB`, arquivos `.json` (`init`, `patch`, `backup`) e `.pdf`.
* **Idioma:** português (Brasil).
* **Público:** o próprio usuário e, para o tutorial, "qualquer um" que precise entender o funcionamento da interface.
* **Prazos:** não informado.
* **Orçamento:** não informado (mencionado que hospedagem estática como GitHub Pages e exportação `.json` têm custo zero).
* **Tom:** não informado explicitamente.

---

## 5. Informações e dados importantes

* **Nomes e arquivos citados:**
  * Nome da aplicação: `PaperDash` (`"PaperDash — Visualizador Interativo de Estudo"`).
  * Arquivo principal atual no workspace: [paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html) (`4.146` linhas).
  * PDF de teste do tutorial no workspace: [tutorial-paperdash-teste.pdf](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/tutorial-paperdash-teste.pdf) (também embutido em base64 na constante `TUTORIAL_TEST_PDF_BASE64`).
  * Versões anteriores de referência: `paperdash.html`, `paperdash_visualizador_interativo_de_artigos_cient_ficos.html`, `paperDashV1.html` e `paperDashV2.html`.
* **Persistência local:**
  * `IndexedDB`: banco `"PaperDashDB"`, versão `2`, stores `"papers"` (`keyPath: "paper_id"`), `"user_states"` (`keyPath: "paper_id"`) e `"pdfs"` (`keyPath: "slot_id"`, utilizando o registro único `"active"`).
  * `localStorage`: chaves `"paperdash-theme"`, `"paperdash-last-paper"`, `"paperdash-sidebar-collapsed"`, `"paperdash-header-collapsed"` e `"paperdash-pdf-view-mode"`.
* **Links e bibliotecas no protótipo atual (CDNs):**
  * Tailwind CSS: `https://cdn.tailwindcss.com`
  * KaTeX `0.16.11`: `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css` e `https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js`
  * Mermaid `10.9.1`: `https://cdn.jsdelivr.net/npm/mermaid@10.9.1/dist/mermaid.min.js`
  * PDF.js `3.11.174`: `https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js` e `https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js`
  * Google Fonts: `Inter` (`400;500;600;700`) e `JetBrains Mono` (`400;500`).
* **Contrato JSON (`"schema_version": "1.0"`):**
  * Tipos aceitos: `"type": "init"`, `"type": "patch"`, `"type": "backup"`.
  * Enums controlados:
    * `glossary[].kind`: `"symbol"`, `"acronym"`, `"concept"`
    * `technical_vault[].kind`: `"equation"`, `"theorem"`, `"algorithm"`, `"definition"`
    * `flashcards[].level`: `"conceito"`, `"aplicacao"`, `"critica"`
    * `user_state.section_status`: `"todo"` (`"A ler"`), `"reading"` (`"Lendo"`), `"understood"` (`"Entendido"`), `"review"` (`"Revisar"`)
    * `user_state.flashcard_progress[].rating`: `"errei"`, `"quase"`, `"dominei"` (filtro adicional: `"novo"`).
  * Integração seção ↔ PDF: `sections[].page` (número inteiro opcional) gera botão de salto direto para a página correspondente no leitor via `jumpToPdfPage()`.
  * Operações suportadas em `"type": "patch"`:

```json
{
  "schema_version": "1.0",
  "type": "patch",
  "paper_id": "id-do-documento",
  "operations": {
    "glossary_upsert": [],
    "sections_deep_dive_append": [],
    "technical_vault_upsert": [],
    "qa_log_add": [],
    "flashcards_upsert": [],
    "overview_append": {
      "contributions": [],
      "assumptions": [],
      "limitations": []
    }
  }
}
```

* **Auto-escape de LaTeX no JSON (`autoEscapeLatexInJson`):**

```javascript
return raw.replace(/\\(?!["\\/bfnrtu])/g, "\\\\");
```

* **Parâmetros exatos dos toasts em cascata (`ToastManager` e CSS):**
  * `intervalMs: 500`, `holdMs: 2800`, retomada após pausa na fase `"holding"`: `1200` ms.
  * Transição CSS: `0.42s cubic-bezier(0.22, 1, 0.36, 1)`.
  * Estágios visuais: `data-stage="0"` (`opacity: 1`, `scale(1)`, `blur(0px)`), `data-stage="1"` (`opacity: 0.52`, `scale(0.96)`, `blur(0.2px)`), `data-stage="2"` (`opacity: 0.22`, `scale(0.92)`, `blur(0.5px)`), `data-stage="exiting"` (`opacity: 0`, `translateY(-10px) scale(0.88)`).
* **Parâmetros da barra de progresso (`animateReadingProgress`):**
  * Duração: `1000` ms (`requestAnimationFrame`), com camada de antecipação (`#reading-progress-lead`) e barra principal (`#reading-progress-bar`).
* **IDs de dados de exemplo:**
  * Tutorial atual embutido em `paperDash.html`: `"paper_id": "paperdash-tutorial-guia"` (`TUTORIAL_PAPER`, `TUTORIAL_PATCH` e `TUTORIAL_TEST_PDF_BASE64`).
  * Artigo demo removido na V2: `"paper_id": "smith-2026-controle-adaptativo"` (`DEMO_PAPER` e `DEMO_PATCH`).
* **Regras de tamanho recomendadas para a futura skill (`init`):** ~5–10 itens de glossário, 3–5 itens no Cofre Técnico, 3–5 flashcards iniciais, mantendo o JSON abaixo de `2.500` tokens e com escape duplo nas barras invertidas do LaTeX (`\\alpha`, `\\frac{a}{b}`).

---

## 6. Problemas em aberto

* **Dependência de CDNs no protótipo atual:** embora os dados fiquem no `IndexedDB` e KaTeX/Mermaid tenham fallback em texto, [paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html) ainda referencia Tailwind CSS, Google Fonts, KaTeX, Mermaid e PDF.js (`pdf.min.js` e `pdf.worker.min.js`) via CDN; sem internet (ou em modo PWA offline antes do empacotamento), o visual completo e o leitor PDF.js ainda dependem de pacote local/Service Worker.
* **Resíduo no `IndexedDB` de testes anteriores:** navegadores que abriram versões iniciais (`paperdash.html` ou `paperDashV1.html`) ainda podem manter o artigo `"smith-2026-controle-adaptativo"` gravado localmente; para ver o estado inicial vazio, é preciso excluí-lo pela Biblioteca.
* **Pequeno descompasso de texto no Tutorial:** o conteúdo textual de `TUTORIAL_PAPER` (`overview.tldr` e `sec_1`) ainda menciona "6 módulos", enquanto a navegação atual (`MODULES`) já conta com 7 itens incluindo a aba `Leitor de PDF` (`pdf`).
* **Skill de IA não implementada:** ainda não foi redigida nem validada com PDFs reais.

---

## 7. Próximo passo

Definir e aplicar eventuais ajustes finais na interface de [paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html) (como alinhar o texto do tutorial para os 7 módulos/PDF, busca global entre módulos, edição direta de cards ou empacotamento PWA 100% offline com manifest/Service Worker e assets locais); quando a interface estiver congelada, redigir o prompt e as regras completas da skill de IA para gerar `"init"` e `"patch"` no esquema `"1.0"`.

---

## 8. O que não é consenso ou está incerto

* Quais refinamentos específicos o usuário ainda quer fazer na interface antes de passar para o empacotamento PWA offline e para a criação da skill de IA.
* Qual será o método definitivo de sincronização entre dispositivos (manter apenas exportação/importação manual de `.json` ou integrar sincronização em nuvem opcional como Firestore/Supabase).
* Como o visualizador será hospedado ou aberto no dia a dia (PWA hospedado em GitHub Pages vs. pacote/arquivo local com bibliotecas embutidas).
* Em qual plataforma ou assistente de IA a skill final será configurada (não informado).

**3 informações mais críticas:** (1) Arquitetura híbrida escolhida: visualizador web `PaperDash` ([paperDash.html](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/paperDash.html)) com `IndexedDB` `"PaperDashDB"` v2 isolando `"papers"`, `"user_states"` e `"pdfs"` (máximo 1 PDF ativo) + JSON `"schema_version": "1.0"` (`"init"`, `"patch"` idempotente por IDs e `"backup"`); (2) A interface já conta com 7 módulos incluindo leitor PDF.js em Split View/Aba Dedicada (modos `scroll`, `single`, `double`), cabeçalho/sidebar retráteis, toasts em cascata de `0.5s`, barra de progresso animada e tutorial agnóstico com PDF de teste ([tutorial-paperdash-teste.pdf](file:///c:/Users/G.Gonzaga.S.Barreto/Desktop/paperDash/tutorial-paperdash-teste.pdf)); (3) Ainda faltam eventuais ajustes finais de UI, o empacotamento PWA 100% offline sem dependência de CDN (incluindo PDF.js/worker) e a criação do prompt/regras da skill de IA.
