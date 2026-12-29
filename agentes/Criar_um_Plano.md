# Criar um plano

> **O que é:** como escrever, executar e encerrar um plano do PaperDash, sempre do mesmo jeito.
> **Para quem:** todo agente de IA a quem se peça um plano, ou que vá executar um que já existe.
> **Leia antes:** as partes 1 a 5 do [Guia_do_Projeto.md](Guia_do_Projeto.md). Este documento usa as receitas de lá e não as repete.

Um plano serve para duas pessoas: a dona do projeto, que decide, e o próximo agente, que executa **sem ter visto a conversa**. Se um dos dois não entender, o plano não está pronto.

---

## 1. Precisa de plano?

| Situação | O que fazer |
|---|---|
| A pessoa pediu um plano | Escreva o plano. **Não mexa no código** |
| Cabe em uma receita do guia e termina em uma conversa | Faça direto, sem plano |
| Módulo novo, modo novo ou recurso que passa por vários módulos | Plano |
| Muda o formato de dados que já existem | Plano, mesmo que pequeno |
| Traz uma biblioteca, um servidor ou uma permissão nova | Plano |
| Há mais de um caminho, e a escolha é da pessoa | Plano curto, com as opções |
| Correção de erro | Sem plano, a não ser que a causa exija mudar a estrutura |

Na dúvida, diga em uma frase o que faria e pergunte se a pessoa quer um plano.

---

## 2. Antes de escrever

**Um plano errado sobre o que já existe custa mais do que não ter plano.** Confira no código, não de memória:

1. **Já existe?** Procure no app, no catálogo do guia (parte 10) e em `Planos/`, inclusive nas subpastas. Há plano sobre o assunto? Atualize-o, em vez de criar outro.
2. **O que dá para aproveitar?** Componentes, motores e telas parecidas. Anote o caminho de cada um.
3. **Onde vai entrar?** Ache a receita do guia (parte 6).
4. **Que dados toca?** Tabelas, chaves, backup, colaboração e uso sem internet.
5. **O que é incerto?** Velocidade, memória, limite do navegador, licença. O que puder ser testado rápido sem o navegador, teste agora. O resto vira a Etapa 0.
6. **O que só a pessoa pode decidir?** Pergunte antes de escrever, se a resposta mudar o plano inteiro. Senão, siga com a opção recomendada e registre a pergunta.

Fonte de fora do projeto (biblioteca, norma, preço, licença) leva o endereço e a data da consulta. **O que não foi verificado é marcado como "não verificado".**

---

## 3. O arquivo

- **Lugar:** `Planos/`. A pasta fica só no computador do projeto e não vai para o GitHub.
- **Nome:** o assunto, com iniciais maiúsculas e `_`, sem acento e sem a palavra "plano". Exemplo: `Busca_Geral.md`.
- **Um assunto por plano.** Dois assuntos que podem ser feitos separados são dois planos.
- **Tamanho:** o necessário para decidir e executar, em geral de 100 a 300 linhas. Um recurso pequeno cabe em 60.
- Caminhos completos, a partir da raiz, e nomes de funções entre crases. Número de linha não: muda logo.
- Português do Brasil, frases curtas e tabelas para comparar. Datas no formato `27/12/2026`.

---

## 4. O modelo

Copie o bloco abaixo. As seções 1 a 9 são obrigatórias, mesmo que em uma linha. As perguntas em aberto e as fontes saem quando não há nenhuma.

```markdown
# <Nome do recurso>

> **Situação:** planejado em DD/MM/AAAA. Nada implementado.
> **Direção:** <a ideia central, em uma ou duas frases>
> **Próximo passo:** <a próxima ação, e de quem ela depende>

## 1. Objetivo

<O que a pessoa vai conseguir fazer que hoje não consegue. De 1 a 3 frases, pelo lado de quem usa.>

**Pronto quando:** <de 2 a 4 resultados que dá para conferir>

## 2. O que fica de fora

- <O que alguém poderia esperar e não será feito, com o motivo>

## 3. O que já existe

| O quê | Onde | Aproveitar como |
|---|---|---|

Conferido no código em DD/MM/AAAA, versão X.Y.Z.

## 4. Decisões

| Decisão | Motivo | Alternativa descartada |
|---|---|---|

## 5. Como vai funcionar

<A tela, o que se clica e o que acontece. Inclua o celular, o tema escuro, o teclado e os casos vazio e com erro.>

## 6. Onde entra no projeto

| Parte | Arquivo novo ou mudado | Receita do guia |
|---|---|---|

## 7. Dados

<O que é guardado, onde, com que chave ou tabela, e um exemplo do formato.
Projeto, backup, dados antigos, Armazenamento e colaboração.>

## 8. Etapas

### Etapa 0: tirar as dúvidas
- [ ] <teste rápido, com o número que precisa dar>

### Etapa 1: <o menor pedaço que já serve para algo>
- [ ] <tarefa>
- [ ] **Conferir:** <o que prova que a etapa terminou>

## 9. Riscos

| Risco | Como evitar |
|---|---|

## 10. Perguntas em aberto

1. <Pergunta>. **Recomendo** <opção>, porque <motivo>.

## 11. Fontes

- <Endereço>, consultado em DD/MM/AAAA
```

---

## 5. Como escrever cada parte

**Situação, Direção e Próximo passo.** Quem ler só isto precisa saber em que pé está. É a parte que mais envelhece: atualize a cada etapa.

**Pronto quando.** Resultado que se vê ou se mede. "Abre um PDF de 300 páginas em menos de 2 segundos" serve; "ficar rápido" não serve.

**O que fica de fora.** Evita que o próximo agente aumente o trabalho por conta própria.

**O que já existe.** Só o que você abriu e conferiu.

**Decisões.** Registre também o que foi descartado, para ninguém reabrir a discussão sem um fato novo. Decisão tomada pela pessoa leva a marca "decidido por quem é dono do projeto".

**Como vai funcionar.** Tela nova ou muito diferente? Proponha um protótipo antes de programar. Depois de aprovado, o plano descreve **o que foi aprovado** e aponta o protótipo.

**Onde entra no projeto.** Cada linha aponta uma receita, por exemplo "7.5 Arquivo". Não copie a receita para o plano: ela pode mudar. Nenhuma serve? Diga isso, e acrescente a receita ao guia quando o recurso ficar pronto.

**Dados.** Responda sempre a estas cinco perguntas, mesmo que a resposta seja "não se aplica":

1. É do projeto aberto ou vale para o app inteiro?
2. Entra no backup, na mudança de dono e na exclusão?
3. O que acontece com quem já tem dados no formato antigo?
4. Aparece no Armazenamento?
5. Vai para os convidados da sala?

**Riscos.** Só os que mudariam o plano. Olhe para memória e velocidade em computador fraco, uso sem internet, licença, dados de quem usa e o limite do navegador.

**Perguntas em aberto.** Poucas, cada uma com a sua recomendação. Assim a pessoa responde "sim" ou escolhe outra.

---

## 6. As etapas

1. **Cada etapa termina com o app funcionando** e com algo que dá para usar. Dá para parar depois de qualquer uma.
2. **A primeira etapa é a menor versão útil.** O acabamento vem depois.
3. **O mais incerto vem primeiro**, na Etapa 0. Se ela falhar, o plano muda antes de custar caro.
4. **Uma etapa cabe em uma conversa** e em um commit. Maior do que isso, divida.
5. Mudança de dados vem com a conversão e o teste **na mesma etapa**, nunca depois.
6. Toda etapa tem a linha **Conferir**, com o teste ou o que olhar. O que só dá para ver no navegador leva a marca "a pessoa confere, ou autoriza o agente a conferir".
7. Diga quando uma etapa depende de outra. Sem aviso, elas vão na ordem.
8. **Não prometa prazo.** O tamanho aparece pela lista de tarefas.

---

## 7. Entregar o plano

Antes de entregar, confira:

- [ ] Todo caminho e função citados existem, ou estão marcados como novos
- [ ] Nada proposto já existe no app
- [ ] As seções obrigatórias estão preenchidas, sem texto do modelo sobrando
- [ ] Cada etapa tem a linha Conferir
- [ ] As cinco perguntas sobre dados têm resposta
- [ ] Um agente que não viu a conversa conseguiria começar

Na resposta, diga em poucas linhas a direção, as etapas e **o que precisa ser decidido**, com o caminho do arquivo. Não repita o plano inteiro. **Espere a aprovação antes de programar.**

---

## 8. Executar um plano

1. Leia o plano inteiro. **Confira se ele ainda vale:** o código pode ter mudado desde a data em "O que já existe".
2. Faça **uma etapa por vez**, a que a pessoa pediu. Ao terminar, pare e relate.
3. **Não teste nada no navegador sem permissão explícita da pessoa.** Aprovar o plano ou pedir uma etapa não é essa permissão, e a que foi dada vale só para aquele pedido. Sem ela, use os testes do projeto e relate o que falta olhar na tela.
4. Marque `[x]` só no que foi feito **e conferido**. O que falta conferir continua `[ ]`, com uma nota.
5. Mudou de ideia no meio? Atualize o plano e diga por quê. Uma decisão da pessoa só muda com ela.
6. Achou outro problema? Anote no plano ou relate. Não aumente a etapa.
7. Ao fim de cada etapa, atualize Situação e Próximo passo, com a data.
8. A estrutura do projeto mudou? Atualize também o guia, na mesma tarefa.
9. Conferir, versão e commit seguem as partes 8 e 9 do guia. **O commit não cita o plano**, que não está no GitHub.

---

## 9. A vida de um plano

| Onde está | O que significa |
|---|---|
| `Planos/` | Por fazer ou em andamento |
| `Planos/Revisar/` | Tudo feito; falta a pessoa usar e conferir |
| `Planos/Feitos/` | Terminado e conferido |

| Situação | Quando usar |
|---|---|
| `planejado em <data>. Nada implementado.` | Esperando aprovação ou começo |
| `Etapas 1 e 2 feitas em <data>.` | Em andamento |
| `parado em <data>, porque <motivo>.` | Espera algo de fora |
| `concluído em <data>. Falta conferir <o quê>.` | Vai para `Revisar/` |
| `concluído e conferido em <data>.` | Vai para `Feitos/` |
| `abandonado em <data>, porque <motivo>.` | Vai para `Feitos/`, para a ideia não voltar sem motivo |

- **Mova o arquivo só com a pessoa de acordo**, e nunca apague um plano sem ela pedir.
- Ao mover, procure quem cita o caminho dele, em outros planos e nos comentários do código.
- Plano terminado não é documentação. O que continua valendo vai para o guia.
- Planos anteriores a este documento seguem outros formatos. **Não os reescreva por conta própria.** Ao retomar um, acerte só o começo (Situação, Direção e Próximo passo).
