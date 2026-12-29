# PaperDash: leia antes de mudar qualquer coisa

O guia do projeto é [agentes/Guia_do_Projeto.md](agentes/Guia_do_Projeto.md). Ele diz como o projeto está dividido, o que cada arquivo faz e o passo a passo para acrescentar qualquer coisa.

1. **Antes da primeira mudança**, leia as partes 1 a 5.
2. **Para acrescentar algo**, ache a receita na parte 6 e siga-a na parte 7.
3. **Para achar um arquivo**, procure na parte 10. Não precisa ler o catálogo inteiro.
4. **Antes de terminar**, siga a parte 8. Mudou a estrutura? Atualize o guia na mesma tarefa.

**Vai criar ou executar um plano?** Siga [agentes/Criar_um_Plano.md](agentes/Criar_um_Plano.md). Pediram um plano: escreva o plano e não mexa no código até ser aprovado.

## O essencial

- App em JavaScript puro, sem build nem npm. Funciona sem internet: nada de CDN.
- Não perca dados de quem usa: formatos e backups antigos continuam abrindo.
- Criou, moveu ou removeu um arquivo do app? Rode `py ferramentas/gerar_manifesto.py`.
- Não edite arquivos gerados, como `js/module-manifest.js`.
- Um módulo só usa outro se isso estiver em `usa`, no `modulo.json`.
- Textos do app, comentários e respostas em português do Brasil.
- Testes: `node ferramentas/testar.mjs`, uma rodada por vez.
- Não faça commit nem envio sem pedido. O processo está na parte 9.
- **É proibido testar ou conferir no navegador sem permissão explícita da pessoa.** A permissão vale só para o pedido em que foi dada. Sem ela, rode os testes do projeto e diga o que não foi conferido na tela.
