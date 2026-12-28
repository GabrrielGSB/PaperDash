# Guia de Prompts — PaperDash

Use os modelos de prompt abaixo ao conversar com qualquer IA (junto com o arquivo [paperDashSkill.md](paperDashSkill.md), desta mesma pasta, e o PDF ou texto do artigo) para obter respostas claras, diretas e JSONs que o PaperDash consegue importar.

> **Dica de fluxo:**
> 1. No início do chat, envie o conteúdo de `paperDashSkill.md` (como instrução/sistema ou primeira mensagem) + o PDF do artigo.
> 2. Gere o JSON `init` e importe no PaperDash pelo botão **+** (`Importar ou Mesclar JSON`).
> 3. Durante a leitura no PaperDash, use os prompts de `patch` abaixo para ir alimentando o estudo sem recomeçar do zero.

---

## 1. Começando um novo artigo (`type: "init"`)

### 1.1 Prompt padrão (equilibrado)
Use quando enviar um artigo novo pela primeira vez:

```text
Seguindo estritamente as regras do paperDashSkill.md, analise este artigo e gere o JSON inicial (type: "init") em português (Brasil).

Priorize:
- Todas as seções principais em sections[] com o número real da página do PDF em "page".
- Os símbolos, siglas e conceitos realmente essenciais no glossary[].
- 3 a 5 itens centrais no technical_vault[] com intuição clara antes do formalismo.
- Flashcards de recordação ativa (evitando perguntas óbvias).
- Avaliação crítica honesta em limitations e critical_takeaway.

Responda apenas com um resumo de 3 linhas do que foi mapeado e o bloco ```json``` completo pronto para importar.
```

### 1.2 Para artigos muito longos ou densos
Evita que a resposta da IA seja cortada no meio por excesso de texto:

```text
Seguindo o paperDashSkill.md, gere o JSON inicial (type: "init") deste artigo mantendo o JSON bem enxuto (abaixo de 2.500 tokens).

Agrupe subseções dentro das seções principais em sections[] (mantendo o campo "page" da página inicial de cada seção) e inclua apenas os 4 itens mais críticos no technical_vault[] e 4 flashcards iniciais. Vamos aprofundar os detalhes depois via patches.
```

### 1.3 Adaptando ao seu nível de familiaridade com o tema
Se o artigo for de uma área em que você é iniciante (ou já especialista):

```text
Seguindo o paperDashSkill.md, gere o JSON inicial (type: "init") deste artigo.

Contexto do leitor: [sou iniciante nesta área, então priorize intuição clara e não omita termos básicos no glossário / já domino a base da área, então vá direto ao ponto técnico e foque nas novidades e premissas fortes do método].
```

---

## 2. Aprofundando seções e tirando dúvidas (`patch`)

### 2.1 Explicar uma seção ou trecho específico que ficou confuso
```text
Na seção "[nome ou id da seção, ex.: sec_2 — Método]", não entendi [descreva exatamente o ponto: ex.: como o passo X alimenta o módulo Y].

1. Explique de forma direta e intuitiva (com um exemplo simples se ajudar).
2. Ao final, gere um patch do PaperDash (type: "patch") adicionando:
   - Um aprofundamento em sections_deep_dive_append para essa seção.
   - Esta pergunta e resposta em qa_log_add.
```

### 2.2 Destrinchar uma parte do PDF página a página
Útil quando você está lendo o PDF no **Split View** do PaperDash e trava em uma passagem específica:

```text
Estou lendo a página [número] do PDF, especificamente o trecho sobre "[cite uma frase curta ou conceito]".

Explique o que os autores estão assumindo implicitamente aqui e o que acontece passo a passo nesse trecho. Depois, gere um patch (type: "patch") salvando a explicação em sections_deep_dive_append na seção correspondente e, se houver termos novos importantes, inclua em glossary_upsert.
```

### 2.3 Comparar duas ideias ou métodos do artigo
```text
Qual é a diferença prática entre [conceito/método A] e [conceito/método B] apresentados no artigo? Quais são os prós, contras e quando um supera o outro?

Responda em formato comparativo curto e gere um patch (type: "patch") registrando essa síntese em qa_log_add (ligado à seção mais relevante) e, se fizer sentido, crie 1 flashcard de nível "critica" em flashcards_upsert.
```

---

## 3. Provas e matemática no Cofre Técnico (`patch`)

> **Atalho dentro do PaperDash:** ao clicar no botão **Adicionar Prova** em qualquer equação, teorema, algoritmo ou definição no **Cofre Técnico**, o próprio modal já monta um prompt pronto com o `paper_id` e o `vault_id` exatos para você copiar.

### 3.1 Provar um item já existente no Cofre Técnico (`technical_vault_proof_upsert`)
```text
Prove passo a passo de forma completa e bem estruturada o item "[nome do item]" (vault_id: "[id, ex.: eq_1 ou thm_1]") do artigo atual.

Deixe explícitas todas as hipóteses usadas, a estratégia da prova, cada passagem algébrica ou lógica com justificativa e o fechamento final.
Ao terminar, gere o patch especial do PaperDash usando "technical_vault_proof_upsert" para esse vault_id, seguindo o paperDashSkill.md.
```

### 3.2 Derivar ou explicar uma equação/algoritmo que ainda não está no Cofre
```text
A [equação / definição / algoritmo / teorema] "[nome ou número no PDF, na página X]" ficou de fora do resumo inicial e quero adicioná-la ao Cofre Técnico.

Explique a intuição e o significado de cada variável. Ao final, gere um patch (type: "patch") com:
- O novo item em technical_vault_upsert (vinculado à seção certa).
- Os novos símbolos/termos em glossary_upsert, referenciados em related_glossary_ids.
- Se houver demonstração no artigo (ou derivação direta a partir dele), já inclua também em technical_vault_proof_upsert.
```

### 3.3 Entender "por que isso é verdade?" sem formalismo pesado
```text
Antes da demonstração formal do item "[label ou vault_id]", me dê a intuição geométrica/conceitual do porquê esse resultado funciona e o que quebraria se a premissa [X] fosse removida.

Gere um patch (type: "patch") adicionando essa dúvida em qa_log_add (com vault_ref apontando para esse item) e atualizando o item em technical_vault_upsert se a explicação intuitiva puder ficar melhor.
```

---

## 4. Glossário, Crítica e Estudo Ativo (`patch`)

### 4.1 Expandir o Glossário com símbolos ou siglas que faltaram
```text
Durante a leitura apareceram os seguintes termos/símbolos que ainda não estão no glossário: [liste aqui, ex.: KL, \beta, tokenizador BPE].

Explique o papel exato de cada um neste artigo e gere um patch (type: "patch") apenas com glossary_upsert apontando cada termo para a seção onde aparece primeiro.
```

### 4.2 Fazer leitura crítica rigorosa (o que os autores não enfatizaram)
```text
Faça papel de revisor rigoroso deste artigo. Quais são as premissas ocultas, possíveis vieses nos experimentos, baselines ausentes ou riscos de generalização que não ficaram evidentes no texto?

Depois da análise, gere um patch (type: "patch") adicionando os pontos válidos em overview_append (assumptions e limitations) e 1 ou 2 flashcards de nível "critica" em flashcards_upsert.
```

### 4.3 Gerar flashcards focados no que você está errando
```text
Quero treinar especificamente o tema "[tópico ou seção]" usando flashcards difíceis (níveis "aplicacao" e "critica", sem perguntas de decoreba).

Crie 4 flashcards com cenários práticos, pegadinhas comuns ou testes de "o que acontece se mudarmos X?" e devolva em um patch (type: "patch") com flashcards_upsert.
```

---

## 5. Correções e manutenção do JSON

### 5.1 Corrigir ou melhorar um card específico sem duplicar
```text
No último JSON, o item [ex.: flashcard fc_2 / termo g_tau / equação eq_1] ficou [incompleto / impreciso / com notação diferente do PDF].

Corrija para que fique [descreva a correção] e gere um patch (type: "patch") usando exatamente o mesmo id ("[id]") no *_upsert correspondente para atualizar no lugar sem duplicar.
```

### 5.2 Gerar apenas o JSON (sem texto explicativo)
Útil quando você já discutiu o tema na mensagem anterior e só quer o bloco para colar no PaperDash:

```text
Transforme toda a nossa discussão acima sobre [tema] em um único patch do PaperDash (type: "patch") seguindo o paperDashSkill.md. Responda apenas com o bloco ```json```.
```

### 5.3 Atualizar algo que o `patch` não cobre (reconstrução segura)
Os campos `meta`, `results`, `overview.tldr`, `overview.problem` e `overview.core_idea` só mudam com um novo `init`. Para o resto, inclusive criar uma seção que faltou (`sections_upsert`) ou trocar os mapas da Visão Geral (`overview_upsert`), basta um `patch`. Use este prompt para **não perder suas anotações e progresso** salvos no navegador:

```text
Preciso atualizar [ex.: corrigir o ano em meta / corrigir a tabela em results.comparisons].

Gere um "type": "init" atualizado seguindo o paperDashSkill.md, mas preservando obrigatoriamente o mesmo "paper_id" ("[paper_id]") e todos os mesmos IDs de sections[] e flashcards[] já usados antes para não perder meu progresso e minhas anotações locais.
```

---

## 6. Regras de ouro para escrever bons prompts

1. **Um objetivo principal por mensagem:** pedir "me explique 4 seções, prove 3 equações e crie 10 flashcards" de uma vez aumenta a chance de JSON truncado ou superficial. Prefira patches curtos e cirúrgicos.
2. **Aponte onde está no artigo:** sempre que puder, cite a seção (`sec_2`), a página do PDF (`p. 5`) ou o ID do item (`eq_1`, `thm_2`). Isso reduz alucinações e melhora os links cruzados no PaperDash.
3. **Diga o que você já entendeu e onde travou:** em vez de *"não entendi a seção 3"*, escreva *"entendi que o algoritmo faz X, mas não entendi de onde sai o termo Y na equação"*. A resposta vem muito mais objetiva.
4. **Se der erro de barra invertida ao importar o JSON:** antes de pedir para a IA regerar tudo, clique em **Auto-escapar LaTeX (`\\`) e validar** dentro da própria janela de importação do PaperDash.
5. **Mantenha o mesmo chat para o mesmo artigo:** assim a IA lembra do `paper_id` e dos IDs (`sec_*`, `g_*`, `eq_*`) já criados. Se abrir um chat novo para continuar um artigo antigo, exporte o **Backup (`.json`)** no PaperDash ou informe à IA qual é o `paper_id` e a lista de IDs das seções/itens existentes.
