/* =========================================================================
   1. DADOS DO TUTORIAL INTERATIVO (Guia prático para o usuário final)
========================================================================= */
const TUTORIAL_PAPER = {
  "schema_version": "1.0",
  "type": "init",
  "paper_id": "paperdash-tutorial-guia",
  "meta": {
    "title": "Guia Prático: Como Estudar com o PaperDash",
    "authors": [
      "Tutorial Interativo da Interface"
    ],
    "year": 2026,
    "venue": "Guia do Usuário",
    "tags": [
      "tutorial",
      "guia-rapido",
      "estudo-ativo",
      "offline",
      "lousa",
      "pdf"
    ],
    "reproducibility": {
      "has_code": true,
      "has_dataset": true,
      "notes": "Estes selos indicam rapidamente se o material que você está estudando disponibiliza código, planilhas ou conjuntos de dados abertos."
    }
  },
  "overview": {
    "tldr": "O PaperDash organiza seus artigos e documentos em uma tela interativa com 8 módulos que funciona até sem internet. Você lê resumos por camadas, consulta um glossário clicável, acompanha seu progresso seção por seção, abre o PDF original lado a lado para grifar, monta esquemas na Lousa e treina com Flashcards.",
    "problem": "Estudar artigos longos apenas em uma janela de chat faz explicações importantes se perderem na conversa, obriga a depender de internet e dificulta revisar fórmulas, figuras e anotações pessoais depois.",
    "core_idea": "Você pede à sua IA um arquivo JSON organizado para montar toda a área de estudo de uma vez e, conforme surgem novas dúvidas durante a leitura, traz apenas pequenos blocos de Patch ($\\Delta$) que enriquecem o material sem apagar suas anotações.",
    "contributions": [
      "Navegação completa em 8 módulos: Visão Geral, Trilha de Seções, Glossário, Cofre Técnico, Resultados, Estudo Ativo, Lousa e Leitor de PDF.",
      "Leitura lado a lado em Split View: consulte o PDF original com grifos, comentários, marca-texto, caneta e caneta laser sem sair das suas notas.",
      "Lousa infinita integrada: monte mapas mentais com formas, equações em LaTeX, imagens, setas ancoradas, fundos personalizáveis e exportação em PNG.",
      "Portabilidade em um clique: o botão Backup reúne estudo, progresso, grupos do glossário, Lousa (com imagens) e marcações do PDF em um único arquivo."
    ],
    "assumptions": [
      "Para carregar um novo documento, importe pelo botão + um arquivo JSON no formato de início (init), atualização (patch) ou cópia completa (backup).",
      "Os dados ficam salvos diretamente no seu aparelho; para levar seu estudo para outro computador, tablet ou celular, exporte e importe o arquivo de Backup."
    ],
    "limitations": [
      "O Leitor de PDF mantém 1 arquivo PDF salvo por vez no aparelho; ao carregar outro PDF, ele substitui o anterior, mas seus resumos, anotações e marcações continuam protegidos.",
      "As marcações do PDF e a Lousa acompanham o arquivo de Backup apenas quando você exporta o backup depois de criá-las."
    ],
    "argument_map_mermaid": "flowchart TD\n  A[\"1. Importar JSON inicial pelo botão +\"] --> B[\"2. Explorar Visão Geral e Trilha de Seções\"]\n  B --> C[\"3. Abrir PDF em Split View para ler e grifar\"]\n  C --> D[\"4. Consultar Glossário, Cofre Técnico e Lousa\"]\n  D --> E[\"5. Trazer novas dúvidas via Patch\"]\n  E --> F[\"6. Revisar Flashcards e exportar Backup\"]",
    "prerequisites_map_mermaid": "flowchart TD\n  P1[\"1. Documento ou Artigo (PDF / Texto)\"] --> P2[\"2. Noções de Leitura Técnica e Markdown\"]\n  P2 --> P3[\"3. Uso da Skill do PaperDash na IA\"]\n  P3 --> P4[\"4. Entender formato init vs. patch\"]\n  P1 --> P5[\"5. Fórmulas LaTeX básicas\"]\n  P4 --> P6[\"Estudo Completo no PaperDash\"]\n  P5 --> P6"
  },
  "glossary": [
    {
      "id": "g_json",
      "kind": "acronym",
      "term": "JSON",
      "display": "Arquivo estruturado de estudo",
      "meaning": "Arquivo de texto organizado gerado pela sua IA que preenche automaticamente todas as abas do documento quando você cola ou carrega pelo botão +.",
      "first_seen": "sec_1"
    },
    {
      "id": "g_split_view",
      "kind": "concept",
      "term": "Split View",
      "display": "Leitura lado a lado",
      "meaning": "Modo em telas largas (computador) que divide a tela ao meio: o estudo ou a Lousa ficam à esquerda e o PDF original fica aberto à direita ao mesmo tempo.",
      "first_seen": "sec_4"
    },
    {
      "id": "g_menu_circular",
      "kind": "concept",
      "term": "Menu Circular",
      "display": "Menu radial de ferramentas",
      "meaning": "Menu em formato de anel usado tanto no Modo Marcação do PDF quanto na Lousa. No computador abre com o botão direito do mouse; no tablet abre com um dedo parado e dois toques rápidos de outro dedo ou da caneta. Na Lousa, dois toques rápidos também bastam.",
      "first_seen": "sec_4"
    },
    {
      "id": "g_latex",
      "kind": "concept",
      "term": "LaTeX",
      "display": "Escrita matemática formatada",
      "meaning": "Forma de escrever equações e símbolos matemáticos (usando $...$ na linha ou $$...$$ em bloco) para que apareçam formatados de maneira limpa na Trilha de Seções, no Cofre Técnico e na Lousa.",
      "first_seen": "sec_2"
    },
    {
      "id": "g_flashcards",
      "kind": "concept",
      "term": "Flashcards",
      "display": "Cartões de revisão ativa",
      "meaning": "Cartões de pergunta e resposta na aba Estudo Ativo para testar sua memória antes de revelar a solução e acompanhar seu nível de domínio.",
      "first_seen": "sec_6"
    },
    {
      "id": "g_patch",
      "kind": "concept",
      "term": "Patch",
      "display": "Atualização incremental",
      "meaning": "Pequeno bloco JSON usado para adicionar novas dúvidas, termos, aprofundamentos, fórmulas, provas ou Flashcards a um documento já aberto sem apagar suas notas pessoais.",
      "first_seen": "sec_6"
    },
    {
      "id": "g_backup",
      "kind": "concept",
      "term": "Backup",
      "display": "Cópia completa portátil",
      "meaning": "Arquivo .json exportado pelo ícone de download no cabeçalho que reúne o documento, seu progresso, anotações, grupos do glossário, a Lousa (com imagens) e as marcações do PDF aberto.",
      "first_seen": "sec_6"
    },
    {
      "id": "g_delta",
      "kind": "symbol",
      "term": "\\Delta",
      "display": "Acréscimo de conteúdo (Patch)",
      "meaning": "Exemplo de símbolo matemático formatado automaticamente. Neste guia, representa cada novo bloco de explicação ou prova trazido via Patch ao longo do seu estudo.",
      "first_seen": "sec_6"
    }
  ],
  "sections": [
    {
      "id": "sec_1",
      "order": 1,
      "page": 1,
      "title": "1. Primeiros Passos e Organização da Tela",
      "summary": "Use a barra lateral esquerda (no computador) ou a barra inferior (no celular e tablet) para alternar entre os 8 módulos. Você pode recolher tanto o menu lateral quanto o cabeçalho para deixar mais espaço livre na tela.",
      "key_points": [
        "Na Visão Geral, os botões do topo filtram o que você quer ler agora (Resumo, Problema, Ideia Central, Contribuições, Premissas ou Limitações).",
        "No ícone de engrenagem no topo direito (Configurações), você troca entre tema claro e escuro, ajusta o snap da Lousa e escolhe quais abas quer deixar visíveis na barra lateral.",
        "O ícone de livros (Biblioteca) reúne todos os documentos salvos no aparelho para você alternar ou excluir quando quiser, e o botão + importa arquivos JSON."
      ],
      "deep_dive": [
        {
          "id": "dd_tut_1",
          "title": "Como funcionam os blocos de Aprofundamento?",
          "content": "Blocos como este começam recolhidos para manter a leitura leve e objetiva.\n\nQuando você estiver estudando um artigo real e pedir uma explicação mais detalhada à sua IA, o Patch recebido adiciona novos blocos de aprofundamento exatamente dentro da seção certa."
        }
      ]
    },
    {
      "id": "sec_2",
      "order": 2,
      "page": 2,
      "title": "2. Trilha de Seções, Progresso e Edição",
      "summary": "Cada cartão desta aba acompanha uma parte do documento. Experimente mudar o seletor no canto superior direito de A ler para Entendido e veja a barra de Progresso no topo avançar automaticamente.",
      "key_points": [
        "Clique nos selos de página (como p. 1, p. 2...) no topo de cada seção para saltar direto à página correspondente no Leitor de PDF.",
        "Use o ícone de lápis no cabeçalho da seção para editar título, resumo e pontos-chave com atalhos de LaTeX, chips do glossário e pré-visualização em tempo real.",
        "Nos aprofundamentos de cada seção, você pode criar, editar em Markdown + LaTeX ou excluir blocos diretamente pelo cartão."
      ],
      "deep_dive": []
    },
    {
      "id": "sec_3",
      "order": 3,
      "page": 3,
      "title": "3. Glossário Vivo, Grupos e Cofre Técnico",
      "summary": "Repare nas palavras sublinhadas com linha pontilhada, como JSON, Split View e Patch. Clique em qualquer uma delas para abrir a definição em um cartão flutuante sem perder o ponto da leitura.",
      "key_points": [
        "Na aba Glossário & Notação, você busca termos, filtra por Símbolo, Sigla ou Conceito e pode clicar no ícone de olho para ocultar descrições e testar sua memória.",
        "Clique em Novo grupo para organizar termos por tema (e filtrar por grupo) ou arquive termos que você já domina para manter a lista enxuta.",
        "No Cofre Técnico, alterne entre Intuição, Formalismo & Premissas ou Ambos, e clique em Ver Prova ou Adicionar Prova para estudar demonstrações passo a passo (ou copiar um prompt pronto para a IA)."
      ],
      "deep_dive": []
    },
    {
      "id": "sec_4",
      "order": 4,
      "page": 4,
      "title": "4. Leitor de PDF e Modo Marcação",
      "summary": "Abra o Leitor de PDF pelo ícone no cabeçalho para ler o documento original em Split View (lado a lado no computador) ou em Aba Dedicada. Para testar agora, clique em Carregar PDF de teste dentro do leitor.",
      "key_points": [
        "Na engrenagem do leitor, alterne entre Tira longa, Uma página (com virada animada) ou Duas páginas lado a lado; use a lupa para buscar palavras com destaque na página.",
        "Ative o Modo Marcação pelo botão de lápis (ou duplo clique no centro da página) para selecionar texto, grifar em 4 cores e adicionar comentários clicando sobre qualquer grifo.",
        "Com o Modo Marcação ativo, abra o Menu Circular (botão direito no PC) para alternar entre Marcação de Texto e Mão livre (Marca-texto, Caneta e Caneta laser temporária, cada um com espessura própria ajustável rolando o mouse), e para escolher a Cor do traço."
      ],
      "deep_dive": []
    },
    {
      "id": "sec_5",
      "order": 5,
      "page": 5,
      "title": "5. Lousa Infinita: Esquemas e Exportação PNG",
      "summary": "A aba Lousa oferece um quadro infinito exclusivo para cada documento, ideal para rascunhos, mapas mentais e conexões entre ideias. Abra o Menu Circular com o botão direito (no PC) ou dois toques rápidos (no tablet).",
      "key_points": [
        "Arraste Post-its, Retângulos, Elipses, Losangos, caixas de Texto/LaTeX ou insira Imagens (também funciona arrastando ou colando com Ctrl+V) e dê duplo clique para editar.",
        "Conecte qualquer forma com Setas (reta, pontilhada, em L ou curva) que grudam automaticamente nas âncoras das bordas; no Desenho livre, ajuste a grossura pelo scroll do mouse no PC ou gesto de pinça no tablet.",
        "Arraste para selecionar vários itens e clique em Agrupar (Ctrl+G). Na engrenagem do canto inferior direito, troque o Fundo da lousa, ative snap/trava de zoom ou exporte a lousa inteira (ou só um grupo selecionado) como imagem PNG."
      ],
      "deep_dive": []
    },
    {
      "id": "sec_6",
      "order": 6,
      "page": 6,
      "title": "6. Estudo Ativo, Patches e Backup Completo",
      "summary": "Na aba Estudo Ativo, treine sua memória nos Flashcards e consulte o histórico de dúvidas. Para acrescentar conteúdo a um documento, use o botão + no topo (ligue-o nas Configurações) e importe um arquivo de patch.",
      "key_points": [
        "Nos Flashcards, tente lembrar a resposta antes de clicar em Revelar Resposta e marque Errei, Quase ou Dominei para atualizar sua barra de domínio.",
        "Um Patch adiciona novidades (termos, aprofundamentos, fórmulas, provas, dúvidas e cartões) sem apagar suas anotações pessoais e mostra cada novidade em notificações em cascata.",
        "O botão Backup no cabeçalho salva um arquivo .json com o documento, progresso, anotações, grupos do glossário, Lousa (com imagens) e marcações do PDF para abrir em outro aparelho."
      ],
      "deep_dive": []
    }
  ],
  "technical_vault": [
    {
      "id": "eq_1",
      "kind": "equation",
      "label": "Exemplo de Fórmula — Cálculo do Progresso",
      "section_ref": "sec_2",
      "latex": "P = \\frac{S_{\\text{entendidas}}}{S_{\\text{total}}} \\times 100\\%",
      "intuition": "A barra no cabeçalho mostra a porcentagem de seções que você marcou como Entendido. Experimente alternar os botões acima entre Intuição, Formalismo & Premissas e Ambos.",
      "formal_notes": "Aqui $S_{\\text{entendidas}}$ é o número de seções com status Entendido e $S_{\\text{total}}$ é o total de seções do documento. Clique em Adicionar Prova acima para ver como funciona o recurso de demonstrações.",
      "related_glossary_ids": [
        "g_latex",
        "g_delta"
      ]
    },
    {
      "id": "def_1",
      "kind": "definition",
      "label": "Como suas anotações ficam protegidas",
      "section_ref": "sec_2",
      "latex": "\\text{Seu Estudo} = \\text{Conteúdo Importado} \\;\\cup\\; \\text{Suas Marcações}",
      "intuition": "O resumo importado e tudo o que você faz por conta própria (status, anotações, grupos do glossário, Lousa e grifos do PDF) ficam organizados em camadas separadas.",
      "formal_notes": "Por causa dessa separação, importar um Patch ou trocar o arquivo PDF nunca apaga o que você escreveu nas seções nem zera suas revisões de Flashcards.",
      "related_glossary_ids": [
        "g_json",
        "g_patch"
      ]
    },
    {
      "id": "alg_1",
      "kind": "algorithm",
      "label": "Fluxo — Ciclo Incremental de Estudo",
      "section_ref": "sec_6",
      "latex": "\\text{Início (Init)} \\xrightarrow{+\\,\\Delta_1} \\text{Leitura \\& PDF} \\xrightarrow{+\\,\\Delta_2} \\text{Lousa \\& Revisão}",
      "intuition": "Você não precisa entender tudo de primeira: comece com um mapa inicial enxuto e vá trazendo apenas as respostas das dúvidas reais que surgirem durante a leitura.",
      "formal_notes": "Cada bloco $\\Delta$ é um Patch curto que você cola na janela do botão +, evitando precisar refazer o documento inteiro quando quiser acrescentar uma prova ou explicação.",
      "related_glossary_ids": [
        "g_patch",
        "g_delta",
        "g_split_view"
      ]
    },
    {
      "id": "thm_1",
      "kind": "theorem",
      "label": "Regra — Importação Segura sem Duplicatas",
      "section_ref": "sec_6",
      "latex": "\\text{Mesclar}(D, \\Delta) = \\text{Mesclar}(\\text{Mesclar}(D, \\Delta), \\Delta)",
      "intuition": "Se você importar o mesmo Patch duas vezes por engano, o PaperDash reconhece os itens já presentes e evita duplicar cartões, termos ou dúvidas.",
      "formal_notes": "Itens novos são acrescentados normalmente; itens que já existiam são apenas atualizados no lugar ou ignorados com segurança, avisando na notificação.",
      "related_glossary_ids": [
        "g_patch",
        "g_backup"
      ]
    }
  ],
  "results": {
    "setup": "Esta aba organiza tabelas comparativas, selos de recursos extras e uma avaliação crítica. Neste guia, ela compara os três tipos de arquivo JSON que você pode carregar pelo botão + no cabeçalho.",
    "comparisons": [
      {
        "method": "Início (type: init)",
        "metric_name": "Quando usar",
        "value": "Começar um artigo",
        "notes": "Cria um novo documento na sua biblioteca preenchendo automaticamente os módulos de estudo."
      },
      {
        "method": "Atualização (type: patch)",
        "metric_name": "Quando usar",
        "value": "Adicionar novidades",
        "notes": "Acrescenta aprofundamentos, termos, fórmulas, provas, dúvidas e Flashcards sem mexer nas suas anotações."
      },
      {
        "method": "Cópia Completa (type: backup)",
        "metric_name": "Quando usar",
        "value": "Trocar de aparelho",
        "notes": "Restaura de uma vez o documento, seu progresso, grupos do glossário, Lousa (com imagens) e marcações do PDF."
      }
    ],
    "critical_takeaway": "Ao estudar um artigo real, use este quadro de Avaliação Crítica para registrar se os experimentos e argumentos realmente sustentam as conclusões dos autores."
  },
  "flashcards": [
    {
      "id": "fc_tut_1",
      "level": "conceito",
      "section_ref": "sec_4",
      "question": "Como abrir o Menu Circular para trocar entre Marca-texto, Caneta e Caneta laser no PDF ou para adicionar formas na Lousa?",
      "answer": "No computador, clique com o botão direito do mouse (com o Modo Marcação ativo no PDF, ou diretamente na Lousa). No tablet, deixe um dedo parado e dê dois toques rápidos com outro dedo ou com a caneta; na Lousa, dois toques rápidos também bastam."
    },
    {
      "id": "fc_tut_2",
      "level": "aplicacao",
      "section_ref": "sec_5",
      "question": "Como exportar apenas uma parte específica da sua Lousa como imagem PNG em vez do quadro inteiro?",
      "answer": "Selecione os elementos desejados, clique em Agrupar (Ctrl+G) na barra flutuante e depois clique em Exportar PNG ao lado de Desagrupar."
    },
    {
      "id": "fc_tut_3",
      "level": "aplicacao",
      "section_ref": "sec_6",
      "question": "O que vai dentro do arquivo quando você clica em Backup no cabeçalho?",
      "answer": "O arquivo .json inclui o documento completo, seu progresso e anotações, grupos e arquivamentos do glossário, a Lousa (com imagens) e as marcações feitas no PDF aberto."
    },
    {
      "id": "fc_tut_4",
      "level": "critica",
      "section_ref": "sec_3",
      "question": "Se um teorema ou equação no Cofre Técnico ainda não tiver demonstração, como você pode adicioná-la sem montar o JSON na mão?",
      "answer": "Clique em Adicionar Prova no cartão do item: a janela já gera um prompt pronto para copiar, enviar à sua IA e depois colar o Patch retornado no botão +."
    }
  ],
  "qa_log": [
    {
      "id": "qa_tut_1",
      "section_ref": "sec_4",
      "vault_ref": "def_1",
      "question": "Se eu carregar outro arquivo PDF no leitor, vou perder os itens da Lousa ou meu progresso?",
      "answer": "Não. Trocar o PDF substitui apenas o arquivo PDF ativo no leitor; seus resumos, aprofundamentos, Flashcards, grupos do glossário e a Lousa continuam intactos."
    },
    {
      "id": "qa_tut_2",
      "section_ref": "sec_5",
      "vault_ref": "alg_1",
      "question": "Como ajusto a grossura do traço no desenho livre da Lousa e do PDF?",
      "answer": "No computador, passe o mouse sobre o ícone da ferramenta no Menu Circular (Desenho livre na Lousa; Marca-texto ou Caneta no PDF) e role a rodinha do mouse. No tablet, na Lousa, basta fazer o gesto de pinça com dois dedos enquanto o Menu Circular estiver aberto e o Desenho livre estiver ativado."
    },
    {
      "id": "qa_tut_3",
      "section_ref": "sec_6",
      "vault_ref": "thm_1",
      "question": "O que fazer se a IA enviar um JSON que dá erro por causa de fórmulas em LaTeX?",
      "answer": "Ao clicar em Importar / Mesclar, a janela identifica o problema e exibe o botão Auto-escapar LaTeX e validar para corrigir as barras invertidas automaticamente em um clique."
    }
  ]
};

const TUTORIAL_PATCH = {
  "schema_version": "1.0",
  "type": "patch",
  "paper_id": "paperdash-tutorial-guia",
  "operations": {
    "glossary_upsert": [
      {
        "id": "g_caneta_laser",
        "kind": "concept",
        "term": "Caneta laser",
        "display": "Apontador temporário no PDF",
        "meaning": "Ferramenta do Menu Circular do PDF que desenha um traço vermelho temporário para acompanhar ou apresentar uma passagem e desaparece sozinha logo em seguida.",
        "first_seen": "sec_4"
      }
    ],
    "sections_deep_dive_append": [
      {
        "section_id": "sec_6",
        "entry": {
          "id": "dd_tut_patch_1",
          "title": "Patch aplicado com sucesso!",
          "content": "Este bloco de aprofundamento não existia antes: ele foi adicionado via Patch mantendo intactas todas as marcações e anotações que você já tinha feito.\n\nAproveite para visitar também o Cofre Técnico: a Equação de Progresso agora exibe o botão verde Ver Prova com uma demonstração passo a passo."
        }
      }
    ],
    "qa_log_add": [
      {
        "id": "qa_tut_patch_1",
        "section_ref": "sec_6",
        "vault_ref": "alg_1",
        "question": "Como funciona a notificação verde em cascata após importar um Patch?",
        "answer": "Ela mostra uma novidade em destaque por vez em sequência rápida, empurrando os itens anteriores para cima com transparência suave. Se passar o mouse em cima, a contagem pausa para você ler com calma."
      }
    ],
    "flashcards_upsert": [
      {
        "id": "fc_tut_patch_1",
        "level": "aplicacao",
        "section_ref": "sec_6",
        "question": "Por que usar um Patch durante a leitura em vez de pedir à IA para gerar o documento inteiro de novo?",
        "answer": "Porque o Patch é curto, rápido de importar, acrescenta apenas o que você pediu naquele momento e preserva todo o seu progresso e anotações pessoais."
      }
    ],
    "technical_vault_proof_upsert": [
      {
        "vault_id": "eq_1",
        "proof": {
          "title": "Demonstração de Exemplo — Consistência da Barra de Progresso",
          "strategy": "Mostra por que a porcentagem de progresso fica sempre entre 0% e 100% e sobe de forma proporcional a cada seção marcada como Entendido.",
          "assumptions": [
            "O documento possui pelo menos $S_{\\text{total}} \\ge 1$ seção na Trilha de Seções.",
            "Cada seção pode estar em apenas um status por vez (A ler, Lendo, Entendido ou Revisar)."
          ],
          "steps": [
            {
              "step_number": 1,
              "title": "Contagem de seções concluídas",
              "justification": "Subconjunto das seções",
              "explanation": "O número de seções marcadas como Entendido nunca pode ser negativo nem maior do que o total de seções do documento:",
              "latex": "0 \\le S_{\\text{entendidas}} \\le S_{\\text{total}}"
            },
            {
              "step_number": 2,
              "title": "Conversão para porcentagem",
              "justification": "Divisão pelo total positivo",
              "explanation": "Dividindo todos os termos por $S_{\\text{total}} > 0$ e multiplicando por $100\\%$, obtemos a faixa exata exibida no cabeçalho:",
              "latex": "0\\% \\le \\frac{S_{\\text{entendidas}}}{S_{\\text{total}}} \\times 100\\% \\le 100\\%"
            }
          ],
          "conclusion": "Portanto, $P$ fica sempre entre $0\\%$ e $100\\%$, e cada nova seção marcada como Entendido faz a barra avançar exatamente $\\frac{100\\%}{S_{\\text{total}}}$.",
          "notes": "Este exemplo mostra como qualquer equação ou teorema do Cofre Técnico pode guardar uma demonstração completa e fácil de revisar."
        }
      }
    ],
    "overview_append": {
      "contributions": [
        "Notificações em cascata que confirmam item por item tudo o que acabou de ser adicionado pelo Patch."
      ]
    }
  }
};

const TUTORIAL_TEST_PDF_BASE64 = "JVBERi0xLjQKJeLjz9MKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFsgNyAwIFIgOSAwIFIgMTEgMCBSIDEzIDAgUiAxNSAwIFIgMTcgMCBSIF0gL0NvdW50IDYgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL0ZvbnQgL1N1YnR5cGUgL1R5cGUxIC9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nID4+CmVuZG9iago0IDAgb2JqCjw8IC9UeXBlIC9Gb250IC9TdWJ0eXBlIC9UeXBlMSAvQmFzZUZvbnQgL0hlbHZldGljYS1Cb2xkIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nID4+CmVuZG9iago1IDAgb2JqCjw8IC9UeXBlIC9Gb250IC9TdWJ0eXBlIC9UeXBlMSAvQmFzZUZvbnQgL0NvdXJpZXIgL0VuY29kaW5nIC9XaW5BbnNpRW5jb2RpbmcgPj4KZW5kb2JqCjYgMCBvYmoKPDwgL0xlbmd0aCAzMDc3ID4+CnN0cmVhbQowLjMxIDAuMjcgMC45MCByZyA0NCA3ODYgNTA3IDMgcmUgZgpCVCAvRjIgOS41IFRmIDAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc5OCBUZCAoUEFQRVJEQVNIIFwyMjcgR1VJQSBQUlwzMDFUSUNPIERFIFVTTyBcKFBERiBERSBURVNURVwpKSBUaiBFVApCVCAvRjEgOS41IFRmIDAuNDUgMC40OCAwLjU1IHJnIDQ4MiA3OTggVGQgKFBcMzQxZ2luYSAxIC8gNikgVGogRVQKQlQgL0YyIDE3IFRmIDAuMDggMC4xMCAwLjE2IHJnIDQ0IDc1NCBUZCAoMS4gUHJpbWVpcm9zIFBhc3NvcyBlIE9yZ2FuaXphXDM0N1wzNDNvIGRhIFRlbGEpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMzYgMC40MCAwLjQ4IHJnIDQ0IDczNSBUZCAoQ29uaGVcMzQ3YSBvcyA4IG1cMzYzZHVsb3MgZG8gUGFwZXJEYXNoIGUgYWp1c3RlIGEgaW50ZXJmYWNlIGFvIHNldSBqZWl0bykgVGogRVQKMC44OCAwLjkwIDAuOTQgcmcgNDQgNzIzIDUwNyAxIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNjk1IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNjk2IFRkIChPcyA4IG1cMzYzZHVsb3MgZGEgYmFycmEgZGUgbmF2ZWdhXDM0N1wzNDNvKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NzYgVGQgKE5vIGNvbXB1dGFkb3IsIG9zIG1cMzYzZHVsb3MgZmljYW0gbmEgYmFycmEgbGF0ZXJhbCBlc3F1ZXJkYTsgbm8gY2VsdWxhciBvdSB0YWJsZXQsIG5hKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NjEgVGQgKGJhcnJhIGluZmVyaW9yLiBWb2NcMzUyIHBvZGUgcmVjb2xoZXIgbyBtZW51IGxhdGVyYWwgZSBvIGNhYmVcMzQ3YWxobyBzdXBlcmlvciBhIHF1YWxxdWVyKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NDYgVGQgKG1vbWVudG8gcGFyYSBnYW5oYXIgZXNwYVwzNDdvIGRlIGxlaXR1cmEuKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2MjUgVGQgKE9zIDggbVwzNjNkdWxvcyBzXDM0M286IFZpc1wzNDNvIEdlcmFsLCBUcmlsaGEgZGUgU2VcMzQ3XDM2NWVzLCBHbG9zc1wzNDFyaW8gJiBOb3RhXDM0N1wzNDNvLCBDb2ZyZSBUXDM1MWNuaWNvLCkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjEwIFRkIChSZXN1bHRhZG9zICYgQ3JcMzU1dGljYSwgRXN0dWRvIEF0aXZvICYgUSZBLCBMb3VzYSBlIExlaXRvciBkZSBQREYuKSBUaiBFVAowLjMxIDAuMjcgMC45MCByZyA0NCA1NzggNCAxMiByZSBmCkJUIC9GMiAxMiBUZiAwLjEyIDAuMTUgMC4yMyByZyA1NSA1NzkgVGQgKFBlcnNvbmFsaXphbmRvIHN1YSBcMzQxcmVhIGRlIGVzdHVkbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTU5IFRkIChObyBcMzU1Y29uZSBkZSBDb25maWd1cmFcMzQ3XDM2NWVzIFwoZW5ncmVuYWdlbSBubyB0b3BvIGRpcmVpdG9cKSwgdm9jXDM1MiBhbHRlcm5hIGVudHJlIHRlbWEgY2xhcm8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU0NCBUZCAoZSBlc2N1cm8sIGRlZmluZSBvIHBhc3NvIGRlIGFsaW5oYW1lbnRvIFwoc25hcFwpIGRhIExvdXNhIGUgZXNjb2xoZSBxdWFpcyBhYmFzIGRlc2VqYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTI5IFRkIChtYW50ZXIgdmlzXDM1NXZlaXMgbmEgYmFycmEgbGF0ZXJhbC4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUwOCBUZCAoTmEgYWJhIFZpc1wzNDNvIEdlcmFsLCB1c2Ugb3MgYm90XDM2NWVzIGRlIGZpbHRybyBubyB0b3BvIHBhcmEgbGVyIGFwZW5hcyBvIFJlc3VtbywgbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDkzIFRkIChQcm9ibGVtYSwgYSBJZGVpYSBDZW50cmFsLCBhcyBDb250cmlidWlcMzQ3XDM2NWVzLCBhcyBQcmVtaXNzYXMgb3UgYXMgTGltaXRhXDM0N1wzNjVlcywgYWxcMzUxbSBkZSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDc4IFRkIChjb25zdWx0YXIgbyBNYXBhIGRvIEFyZ3VtZW50by4pIFRqIEVUCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDQ0NiA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDQ0NyBUZCAoQ29tbyBjb21lXDM0N2FyIGNvbSB1bSBkb2N1bWVudG8gcmVhbCkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDI3IFRkIChDbGlxdWUgbm8gYm90XDM0M28gKyBcKEltcG9ydGFyIG91IE1lc2NsYXIgSlNPTlwpIG5vIGNhYmVcMzQ3YWxobyBwYXJhIGNvbGFyIG8gcmVzdW1vKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0MTIgVGQgKGVzdHJ1dHVyYWRvIGdlcmFkbyBwZWxhIHN1YSBJQSBvdSBjYXJyZWdhciB1bSBhcnF1aXZvIC5qc29uIHNhbHZvLiBUdWRvIGZpY2EgZ3VhcmRhZG8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDM5NyBUZCAobm8gc2V1IHByXDM2M3ByaW8gYXBhcmVsaG8gcGFyYSBjb25zdWx0YSBzZW0gaW50ZXJuZXQuKSBUaiBFVAowLjkzIDAuOTUgMS4wMCByZyA0NCA3NCA1MDcgNTAgcmUgZgowLjMxIDAuMjcgMC45MCByZyA0NCA3NCA0IDUwIHJlIGYKQlQgL0YyIDkuNSBUZiAwLjIyIDAuMjAgMC41OCByZyA1NiAxMDcgVGQgKERpY2EgcHJcMzQxdGljYTogZXhwZXJpbWVudGUgcmVjb2xoZXIgbyBjYWJlXDM0N2FsaG8gcGVsYSBzZXRpbmhhIGNlbnRyYWwgbG9nbyBhYmFpeG8gZGEpIFRqIEVUCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgOTMgVGQgKGJhcnJhIHN1cGVyaW9yLikgVGogRVQKMC44NiAwLjg4IDAuOTIgcmcgNDQgNTIgNTA3IDEgcmUgZgpCVCAvRjEgOC41IFRmIDAuNDUgMC40OCAwLjU1IHJnIDQ0IDM3IFRkIChQYXBlckRhc2ggXDIyNyBHdWlhIGludGVyYXRpdm8gcGFyYSB0ZXN0YXIgbGVpdHVyYSwgU3BsaXQgVmlldywgYnVzY2EsIGdyaWZvcyBlIGFub3RhXDM0N1wzNjVlcyBubyBQREYuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjcgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSAzIDAgUiAvRjIgNCAwIFIgL0YzIDUgMCBSID4+ID4+IC9Db250ZW50cyA2IDAgUiA+PgplbmRvYmoKOCAwIG9iago8PCAvTGVuZ3RoIDMwNjIgPj4Kc3RyZWFtCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc4NiA1MDcgMyByZSBmCkJUIC9GMiA5LjUgVGYgMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzk4IFRkIChQQVBFUkRBU0ggXDIyNyBHVUlBIFBSXDMwMVRJQ08gREUgVVNPIFwoUERGIERFIFRFU1RFXCkpIFRqIEVUCkJUIC9GMSA5LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDgyIDc5OCBUZCAoUFwzNDFnaW5hIDIgLyA2KSBUaiBFVApCVCAvRjIgMTcgVGYgMC4wOCAwLjEwIDAuMTYgcmcgNDQgNzU0IFRkICgyLiBUcmlsaGEgZGUgU2VcMzQ3XDM2NWVzLCBQcm9ncmVzc28gZSBFZGlcMzQ3XDM0M28pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMzYgMC40MCAwLjQ4IHJnIDQ0IDczNSBUZCAoRXN0dWRlIGNhcFwzNTV0dWxvIHBvciBjYXBcMzU1dHVsbywgbWFycXVlIG8gcXVlIGpcMzQxIGRvbWlub3UgZSBmYVwzNDdhIGFub3RhXDM0N1wzNjVlcykgVGogRVQKMC44OCAwLjkwIDAuOTQgcmcgNDQgNzIzIDUwNyAxIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNjk1IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNjk2IFRkIChBY29tcGFuaGFuZG8gc2V1IHByb2dyZXNzbyBkZSBsZWl0dXJhKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NzYgVGQgKENhZGEgY2FydFwzNDNvIGRhIFRyaWxoYSBkZSBTZVwzNDdcMzY1ZXMgcmVwcmVzZW50YSB1bWEgcGFydGUgZG8gZG9jdW1lbnRvLiBNdWRlIG8gc2VsZXRvciBubykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjYxIFRkIChjYW50byBzdXBlcmlvciBkaXJlaXRvIGRvIGNhcnRcMzQzbyBlbnRyZSBBIGxlciwgTGVuZG8sIEVudGVuZGlkbyBlIFJldmlzYXIuKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NDAgVGQgKFNlbXByZSBxdWUgdm9jXDM1MiBtYXJjYSB1bWEgc2VcMzQ3XDM0M28gY29tbyBFbnRlbmRpZG8sIGEgYmFycmEgZGUgUHJvZ3Jlc3NvIG5vIHRvcG8gZGEgdGVsYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjI1IFRkIChhdmFuXDM0N2EgYXV0b21hdGljYW1lbnRlIHBhcmEgbW9zdHJhciBxdWFudG8gZG8gbWF0ZXJpYWwgalwzNDEgZm9pIGNvbmNsdVwzNTVkby4pIFRqIEVUCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDU5MyA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDU5NCBUZCAoU2FsdG8gZGlyZXRvIHBhcmEgbyBQREYgZSBibG9jb3MgZGUgQXByb2Z1bmRhbWVudG8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU3NCBUZCAoU2VcMzQ3XDM2NWVzIGxpZ2FkYXMgYSB1bWEgcFwzNDFnaW5hIGV4aWJlbSB1bSBzZWxvIGNvbW8gcC4gMSwgcC4gMiBvdSBwLiAzLiBDbGlxdWUgbmVsZSBwYXJhKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA1NTkgVGQgKGFicmlyIG8gTGVpdG9yIGRlIFBERiBkaXJldGFtZW50ZSBuYSBwXDM0MWdpbmEgY29ycmVzcG9uZGVudGUgc2VtIHBlcmRlciBvIHBvbnRvIGVtIHF1ZSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTQ0IFRkICh2b2NcMzUyIGVzdGF2YS4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUyMyBUZCAoVXNlIG9zIGJvdFwzNjVlcyBFeHBhbmRpciB0dWRvIC8gUmVjb2xoZXIgdHVkbyBwYXJhIG9yZ2FuaXphciBhIHRlbGEuIEV4cGxpY2FcMzQ3XDM2NWVzIGV4dHJhcykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTA4IFRkICh0cmF6aWRhcyBkbyBjaGF0IGZpY2FtIHJlY29saGlkYXMgZW0gQXByb2Z1bmRhbWVudG9zIGRlbnRybyBkZSBjYWRhIHNlXDM0N1wzNDNvLikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNDc2IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNDc3IFRkIChFZGl0YW5kbyBvIHRleHRvIGUgc2FsdmFuZG8gbm90YXMgcGVzc29haXMpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQ1NyBUZCAoQ2xpcXVlIG5vIFwzNTVjb25lIGRlIGxcMzQxcGlzIG5vIGNhYmVcMzQ3YWxobyBkZSBxdWFscXVlciBzZVwzNDdcMzQzbyBwYXJhIGVkaXRhciB0XDM1NXR1bG8sIHJlc3VtbyBlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0NDIgVGQgKHBvbnRvcy1jaGF2ZSBjb20gYXRhbGhvcyBkZSBMYVRlWCBlIHByXDM1MS12aXN1YWxpemFcMzQ3XDM0M28gYW8gdml2by4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQyMSBUZCAoTm8gcm9kYXBcMzUxIGRlIGNhZGEgc2VcMzQ3XDM0M28sIG8gY2FtcG8gTWluaGFzIEFub3RhXDM0N1wzNjVlcyBkYSBTZVwzNDdcMzQzbyBzYWx2YSBhdXRvbWF0aWNhbWVudGUgc3VhcykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDA2IFRkIChvYnNlcnZhXDM0N1wzNjVlcyBwZXNzb2Fpcywgc2VwYXJhZGFzIGRvIGNvbnRlXDM3MmRvIGltcG9ydGFkby4pIFRqIEVUCjAuOTMgMC45NSAxLjAwIHJnIDQ0IDc0IDUwNyA1MCByZSBmCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc0IDQgNTAgcmUgZgpCVCAvRjIgOS41IFRmIDAuMjIgMC4yMCAwLjU4IHJnIDU2IDEwNyBUZCAoRGljYSBwclwzNDF0aWNhOiBtdWRlIG8gc3RhdHVzIGRhIFNlXDM0N1wzNDNvIDIgcGFyYSBFbnRlbmRpZG8gYWdvcmEgbWVzbW8gZSBvYnNlcnZlIGEpIFRqIEVUCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgOTMgVGQgKGJhcnJhIG5vIHRvcG8gc3ViaXIuKSBUaiBFVAowLjg2IDAuODggMC45MiByZyA0NCA1MiA1MDcgMSByZSBmCkJUIC9GMSA4LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDQgMzcgVGQgKFBhcGVyRGFzaCBcMjI3IEd1aWEgaW50ZXJhdGl2byBwYXJhIHRlc3RhciBsZWl0dXJhLCBTcGxpdCBWaWV3LCBidXNjYSwgZ3JpZm9zIGUgYW5vdGFcMzQ3XDM2NWVzIG5vIFBERi4pIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKOSAwIG9iago8PCAvVHlwZSAvUGFnZSAvUGFyZW50IDIgMCBSIC9NZWRpYUJveCBbMCAwIDU5NSA4NDJdIC9SZXNvdXJjZXMgPDwgL0ZvbnQgPDwgL0YxIDMgMCBSIC9GMiA0IDAgUiAvRjMgNSAwIFIgPj4gPj4gL0NvbnRlbnRzIDggMCBSID4+CmVuZG9iagoxMCAwIG9iago8PCAvTGVuZ3RoIDMxOTggPj4Kc3RyZWFtCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc4NiA1MDcgMyByZSBmCkJUIC9GMiA5LjUgVGYgMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzk4IFRkIChQQVBFUkRBU0ggXDIyNyBHVUlBIFBSXDMwMVRJQ08gREUgVVNPIFwoUERGIERFIFRFU1RFXCkpIFRqIEVUCkJUIC9GMSA5LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDgyIDc5OCBUZCAoUFwzNDFnaW5hIDMgLyA2KSBUaiBFVApCVCAvRjIgMTcgVGYgMC4wOCAwLjEwIDAuMTYgcmcgNDQgNzU0IFRkICgzLiBHbG9zc1wzNDFyaW8gVml2bywgR3J1cG9zIGUgQ29mcmUgVFwzNTFjbmljbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4zNiAwLjQwIDAuNDggcmcgNDQgNzM1IFRkIChEb21pbmUgdGVybW9zLCBzXDM1NW1ib2xvcywgZXF1YVwzNDdcMzY1ZXMgZSBkZW1vbnN0cmFcMzQ3XDM2NWVzIHBhc3NvIGEgcGFzc28pIFRqIEVUCjAuODggMC45MCAwLjk0IHJnIDQ0IDcyMyA1MDcgMSByZSBmCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDY5NSA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDY5NiBUZCAoR2xvc3NcMzQxcmlvIGNsaWNcMzQxdmVsIGVtIHF1YWxxdWVyIGFiYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjc2IFRkIChQYWxhdnJhcyBzdWJsaW5oYWRhcyBjb20gbGluaGEgcG9udGlsaGFkYSBcKGNvbW8gUGF0Y2gsIEJhY2t1cCBvdSBTcGxpdCBWaWV3XCkgcG9kZW0gc2VyKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NjEgVGQgKGNsaWNhZGFzIGVtIHF1YWxxdWVyIG1cMzYzZHVsbyBwYXJhIGFicmlyIHVtIGNhcnRcMzQzbyBmbHV0dWFudGUgY29tIGEgZXhwbGljYVwzNDdcMzQzbyBzZW0gc2FpcikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjQ2IFRkIChkYSBsZWl0dXJhLikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjI1IFRkIChOYSBhYmEgR2xvc3NcMzQxcmlvICYgTm90YVwzNDdcMzQzbywgYnVzcXVlIHRlcm1vcywgZmlsdHJlIHBvciBTXDM1NW1ib2xvLCBTaWdsYSBvdSBDb25jZWl0byBlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2MTAgVGQgKGNsaXF1ZSBubyBcMzU1Y29uZSBkZSBvbGhvIHBhcmEgb2N1bHRhciBhcyBkZXNjcmlcMzQ3XDM2NWVzIGUgdGVzdGFyIHN1YSBtZW1cMzYzcmlhLikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNTc4IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNTc5IFRkIChHcnVwb3MgcGVyc29uYWxpemFkb3MgZSBhcnF1aXZhbWVudG8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU1OSBUZCAoQ2xpcXVlIGVtIE5vdm8gZ3J1cG8gcGFyYSBhZ3J1cGFyIGRlZmluaVwzNDdcMzY1ZXMgcG9yIHRlbWEgXChwb3IgZXhlbXBsbzogTm90YVwzNDdcMzQzbywpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU0NCBUZCAoQ29uY2VpdG9zLWNoYXZlIG91IE1cMzUxdG9kb3NcKSBlIGZpbHRyZSBhIGxpc3RhIHBvciBncnVwbyBjb20gdW0gY2xpcXVlLikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTIzIFRkIChKXDM0MSBkb21pbmEgdW0gdGVybW8/IENsaXF1ZSBubyBcMzU1Y29uZSBkZSBhcnF1aXZhciBubyBjYXJ0XDM0M28gZGVsZSBwYXJhIGxpbXBhciBhIGxpc3RhKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA1MDggVGQgKHByaW5jaXBhbC4gVm9jXDM1MiBwb2RlIHJldmVyIGUgcmVhdGl2YXIgdGVybW9zIGFycXVpdmFkb3MgcXVhbmRvIHF1aXNlci4pIFRqIEVUCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDQ3NiA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDQ3NyBUZCAoQ29mcmUgVFwzNTFjbmljbyBlIFByb3ZhcyBwYXNzbyBhIHBhc3NvKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0NTcgVGQgKE5vIENvZnJlIFRcMzUxY25pY28sIGNhZGEgZXF1YVwzNDdcMzQzbywgdGVvcmVtYSwgYWxnb3JpdG1vIG91IGRlZmluaVwzNDdcMzQzbyBwZXJtaXRlIGFsdGVybmFyIGVudHJlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0NDIgVGQgKEludHVpXDM0N1wzNDNvLCBGb3JtYWxpc21vICYgUHJlbWlzc2FzIG91IEFtYm9zLCBhbFwzNTFtIGRlIGV4aWJpciBib3RcMzY1ZXMgY2xpY1wzNDF2ZWlzIHBhcmEgYXMpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQyNyBUZCAodmFyaVwzNDF2ZWlzIHVzYWRhcy4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQwNiBUZCAoQ2xpcXVlIGVtIFZlciBQcm92YSBwYXJhIGVzdHVkYXIgZGVtb25zdHJhXDM0N1wzNjVlcyBlc3RydXR1cmFkYXMgcGFzc28gYSBwYXNzby4gU2UgdW0gaXRlbSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzkxIFRkIChhaW5kYSBuXDM0M28gdGl2ZXIgcHJvdmEsIGNsaXF1ZSBlbSBBZGljaW9uYXIgUHJvdmEgcGFyYSBjb3BpYXIgdW0gcHJvbXB0IHByb250byBlIHBlZGlyKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCAzNzYgVGQgKFwzNDAgc3VhIElBLikgVGogRVQKMC45MyAwLjk1IDEuMDAgcmcgNDQgNzQgNTA3IDUwIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzQgNCA1MCByZSBmCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgMTA3IFRkIChEaWNhIHByXDM0MXRpY2E6IG5vIENvZnJlIFRcMzUxY25pY28sIGNsaXF1ZSBlbSBBZGljaW9uYXIgUHJvdmEgZW0gcXVhbHF1ZXIgZlwzNjNybXVsYSBwYXJhKSBUaiBFVApCVCAvRjIgOS41IFRmIDAuMjIgMC4yMCAwLjU4IHJnIDU2IDkzIFRkICh2ZXIgbyBwcm9tcHQgcHJvbnRvLikgVGogRVQKMC44NiAwLjg4IDAuOTIgcmcgNDQgNTIgNTA3IDEgcmUgZgpCVCAvRjEgOC41IFRmIDAuNDUgMC40OCAwLjU1IHJnIDQ0IDM3IFRkIChQYXBlckRhc2ggXDIyNyBHdWlhIGludGVyYXRpdm8gcGFyYSB0ZXN0YXIgbGVpdHVyYSwgU3BsaXQgVmlldywgYnVzY2EsIGdyaWZvcyBlIGFub3RhXDM0N1wzNjVlcyBubyBQREYuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjExIDAgb2JqCjw8IC9UeXBlIC9QYWdlIC9QYXJlbnQgMiAwIFIgL01lZGlhQm94IFswIDAgNTk1IDg0Ml0gL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgMyAwIFIgL0YyIDQgMCBSIC9GMyA1IDAgUiA+PiA+PiAvQ29udGVudHMgMTAgMCBSID4+CmVuZG9iagoxMiAwIG9iago8PCAvTGVuZ3RoIDMzNzEgPj4Kc3RyZWFtCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc4NiA1MDcgMyByZSBmCkJUIC9GMiA5LjUgVGYgMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzk4IFRkIChQQVBFUkRBU0ggXDIyNyBHVUlBIFBSXDMwMVRJQ08gREUgVVNPIFwoUERGIERFIFRFU1RFXCkpIFRqIEVUCkJUIC9GMSA5LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDgyIDc5OCBUZCAoUFwzNDFnaW5hIDQgLyA2KSBUaiBFVApCVCAvRjIgMTcgVGYgMC4wOCAwLjEwIDAuMTYgcmcgNDQgNzU0IFRkICg0LiBMZWl0b3IgZGUgUERGIGUgTW9kbyBNYXJjYVwzNDdcMzQzbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4zNiAwLjQwIDAuNDggcmcgNDQgNzM1IFRkIChMZWlhIG8gYXJ0aWdvIG9yaWdpbmFsIGxhZG8gYSBsYWRvLCBmYVwzNDdhIGJ1c2NhcywgZ3JpZm9zIGUgYW5vdGFcMzQ3XDM2NWVzIFwzNDAgbVwzNDNvIGxpdnJlKSBUaiBFVAowLjg4IDAuOTAgMC45NCByZyA0NCA3MjMgNTA3IDEgcmUgZgowLjMxIDAuMjcgMC45MCByZyA0NCA2OTUgNCAxMiByZSBmCkJUIC9GMiAxMiBUZiAwLjEyIDAuMTUgMC4yMyByZyA1NSA2OTYgVGQgKFNwbGl0IFZpZXcsIEFiYSBEZWRpY2FkYSBlIDMgbW9kb3MgZGUgcFwzNDFnaW5hKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NzYgVGQgKE5vIGNvbXB1dGFkb3IsIGNsaXF1ZSBubyBcMzU1Y29uZSBkZSBQREYgbm8gY2FiZVwzNDdhbGhvIHBhcmEgYWJyaXIgbyBkb2N1bWVudG8gZW0gU3BsaXQpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDY2MSBUZCAoVmlldyBcKGxhZG8gYSBsYWRvIGNvbSBzdWFzIGFub3RhXDM0N1wzNjVlc1wpIG91IGFsdGVybmUgcGFyYSBhIEFiYSBEZWRpY2FkYSBlbSB0ZWxhIGNoZWlhLikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjQwIFRkIChOYSBlbmdyZW5hZ2VtIGRhIGJhcnJhIGRvIFBERiwgZXNjb2xoYSBlbnRyZSBUaXJhIGxvbmdhIFwocm9sYWdlbSBjb250XDM1NW51YVwpLCBVbWEgcFwzNDFnaW5hKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2MjUgVGQgKFwoY29tIGVmZWl0byBkZSB2aXJhZGFcKSBvdSBEdWFzIHBcMzQxZ2luYXMgbGFkbyBhIGxhZG8gXChjb21vIGxpdnJvIGFiZXJ0b1wpLikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNTkzIDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNTk0IFRkIChCdXNjYSBkZSB0ZXh0byBlIHNlbGVcMzQ3XDM0M28pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU3NCBUZCAoQ2xpcXVlIG5hIGx1cGEgcGFyYSBwZXNxdWlzYXIgcGFsYXZyYXMgZGVudHJvIGRvIFBERiBjb20gZGVzdGFxdWUgbmEgcFwzNDFnaW5hIGUpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU1OSBUZCAobmF2ZWdhXDM0N1wzNDNvIGVudHJlIG9jb3JyXDM1Mm5jaWFzLiBFeHBlcmltZW50ZSBidXNjYXIgYWdvcmEgYSBwYWxhdnJhIFNwbGl0IFZpZXcgb3UpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU0NCBUZCAoRmxhc2hjYXJkcy4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUyMyBUZCAoQXBlbmFzIDEgUERGIGZpY2Egc2Fsdm8gcG9yIHZleiBubyBuYXZlZ2Fkb3I7IGFvIGNhcnJlZ2FyIG91dHJvIGFycXVpdm8gLnBkZiwgZWxlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA1MDggVGQgKHN1YnN0aXR1aSBvIGFudGVyaW9yIHNlbSBhcGFnYXIgc2V1cyByZXN1bW9zLCBhbm90YVwzNDdcMzY1ZXMgb3UgbWFyY2FcMzQ3XDM2NWVzIGpcMzQxIGZlaXRhcy4pIFRqIEVUCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDQ3NiA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDQ3NyBUZCAoTW9kbyBNYXJjYVwzNDdcMzQzbzogZ3JpZm9zLCBjb21lbnRcMzQxcmlvcywgZGVzZW5obyBlIGxhc2VyKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0NTcgVGQgKEF0aXZlIG8gTW9kbyBNYXJjYVwzNDdcMzQzbyBwZWxvIFwzNTVjb25lIGRlIGxcMzQxcGlzIG5hIGJhcnJhIGRvIFBERiBcKG91IGNvbSBkb2lzIGNsaXF1ZXMgbm8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQ0MiBUZCAoY2VudHJvIGRhIHBcMzQxZ2luYVwpLiBTZWxlY2lvbmUgcXVhbHF1ZXIgdHJlY2hvIGRlIHRleHRvIHBhcmEgZ3JpZmFyIGVtIDQgY29yZXMgb3Ugc2FsdmFyKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0MjcgVGQgKGNvbSBjb21lbnRcMzQxcmlvLikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDA2IFRkIChDbGlxdWUgY29tIG8gYm90XDM0M28gZGlyZWl0byBcKG91IHRvcXVlIGxvbmdvXCkgc29icmUgbyBQREYgbWFyY2FkbyBwYXJhIGFicmlyIG8gbWVudSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzkxIFRkIChjaXJjdWxhcjogYWx0ZXJuZSBlbnRyZSBNYXJjYVwzNDdcMzQzbyBkZSBUZXh0bywgQ2FuZXRhIGxhc2VyIHRlbXBvclwzNDFyaWEgb3UgTVwzNDNvIGxpdnJlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCAzNzYgVGQgKFwoTWFyY2EtdGV4dG8gZSBDYW5ldGFcKS4gUm9sZSBvIG1vdXNlIHNvYnJlIE1hcmNhLXRleHRvIG91IENhbmV0YSBwYXJhIGFqdXN0YXIgYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzYxIFRkIChlc3Blc3N1cmEgZGUgY2FkYSB1bSBzZXBhcmFkYW1lbnRlLikgVGogRVQKMC45MyAwLjk1IDEuMDAgcmcgNDQgNzQgNTA3IDUwIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzQgNCA1MCByZSBmCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgMTA3IFRkIChEaWNhIHByXDM0MXRpY2E6IGF0aXZlIG8gbFwzNDFwaXMgbmEgYmFycmEgYWNpbWEgZGVzdGUgUERGLCBzZWxlY2lvbmUgdW1hIGZyYXNlIGUgdGVzdGUpIFRqIEVUCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgOTMgVGQgKG8gZ3JpZm8gY29tIGNvbWVudFwzNDFyaW8uKSBUaiBFVAowLjg2IDAuODggMC45MiByZyA0NCA1MiA1MDcgMSByZSBmCkJUIC9GMSA4LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDQgMzcgVGQgKFBhcGVyRGFzaCBcMjI3IEd1aWEgaW50ZXJhdGl2byBwYXJhIHRlc3RhciBsZWl0dXJhLCBTcGxpdCBWaWV3LCBidXNjYSwgZ3JpZm9zIGUgYW5vdGFcMzQ3XDM2NWVzIG5vIFBERi4pIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKMTMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSAzIDAgUiAvRjIgNCAwIFIgL0YzIDUgMCBSID4+ID4+IC9Db250ZW50cyAxMiAwIFIgPj4KZW5kb2JqCjE0IDAgb2JqCjw8IC9MZW5ndGggMzUzOCA+PgpzdHJlYW0KMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzg2IDUwNyAzIHJlIGYKQlQgL0YyIDkuNSBUZiAwLjMxIDAuMjcgMC45MCByZyA0NCA3OTggVGQgKFBBUEVSREFTSCBcMjI3IEdVSUEgUFJcMzAxVElDTyBERSBVU08gXChQREYgREUgVEVTVEVcKSkgVGogRVQKQlQgL0YxIDkuNSBUZiAwLjQ1IDAuNDggMC41NSByZyA0ODIgNzk4IFRkIChQXDM0MWdpbmEgNSAvIDYpIFRqIEVUCkJUIC9GMiAxNyBUZiAwLjA4IDAuMTAgMC4xNiByZyA0NCA3NTQgVGQgKDUuIExvdXNhIEluZmluaXRhOiBNYXBhcyBNZW50YWlzIGUgRXhwb3J0YVwzNDdcMzQzbyBQTkcpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMzYgMC40MCAwLjQ4IHJnIDQ0IDczNSBUZCAoT3JnYW5pemUgaWRlaWFzIHZpc3VhbG1lbnRlIGNvbSBibG9jb3MsIGZcMzYzcm11bGFzIExhVGVYLCBzZXRhcyBlIGltYWdlbnMpIFRqIEVUCjAuODggMC45MCAwLjk0IHJnIDQ0IDcyMyA1MDcgMSByZSBmCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDY5NSA0IDEyIHJlIGYKQlQgL0YyIDEyIFRmIDAuMTIgMC4xNSAwLjIzIHJnIDU1IDY5NiBUZCAoTWVudSBjaXJjdWxhciwgZm9ybWFzIGUgZlwzNjNybXVsYXMgTGFUZVgpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDY3NiBUZCAoTmEgYWJhIExvdXNhLCBjbGlxdWUgY29tIG8gYm90XDM0M28gZGlyZWl0byBkbyBtb3VzZSBcKG91IGRcMzUyIGRvaXMgdG9xdWVzIHJcMzQxcGlkb3Mgbm8pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDY2MSBUZCAodGFibGV0XCkgcGFyYSBhYnJpciBvIG1lbnUgY2lyY3VsYXIuIEFycmFzdGUgUG9zdC1pdHMsIFJldFwzNDJuZ3Vsb3MsIEVsaXBzZXMsIExvc2FuZ29zLCkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjQ2IFRkIChjYWl4YXMgZGUgVGV4dG8vTGFUZVggb3UgaW5zaXJhIEltYWdlbnMuKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2MjUgVGQgKERcMzUyIGR1cGxvIGNsaXF1ZSBlbSBxdWFscXVlciBmb3JtYSBwYXJhIGVzY3JldmVyIHRleHRvIG91IGVxdWFcMzQ3XDM2NWVzIFwoJC4uLiQgZSAkJC4uLiQkXCkuKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2MTAgVGQgKFZvY1wzNTIgdGFtYlwzNTFtIHBvZGUgYXJyYXN0YXIgb3UgY29sYXIgXChDdHJsK1ZcKSBpbWFnZW5zIGRpcmV0YW1lbnRlIG5hIGxvdXNhLikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNTc4IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNTc5IFRkIChTZXRhcyBhbmNvcmFkYXMsIGRlc2VuaG8gbGl2cmUgZSBhZ3J1cGFtZW50bykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNTU5IFRkIChObyBtZW51IGNpcmN1bGFyLCBlc2NvbGhhIFNldGFzIFwocGFkclwzNDNvLCBwb250aWxoYWRhLCBlbSBMIG91IGN1cnZhXCk6IGFzIHBvbnRhcyBncnVkYW0pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU0NCBUZCAoYXV0b21hdGljYW1lbnRlIG5hcyBcMzQybmNvcmFzIGRlIHRvZGFzIGFzIGZvcm1hcy4gQ2xpcXVlIGNvbSBvIGJvdFwzNDNvIGRpcmVpdG8gZW0gdW1hIHNldGEpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUyOSBUZCAoc2VsZWNpb25hZGEgcGFyYSBhZGljaW9uYXIgcG9udG9zIGRlIGN1cnZhIG91IHF1aW5hcy4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUwOCBUZCAoUGFyYSBtdWRhciBhIGdyb3NzdXJhIGRvIERlc2VuaG8gbGl2cmUsIHJvbGUgbyBtb3VzZSBzb2JyZSBvIFwzNTVjb25lIG5vIFBDIG91IGZhXDM0N2EgbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDkzIFRkIChnZXN0byBkZSBwaW5cMzQ3YSBjb20gZG9pcyBkZWRvcyBubyB0YWJsZXQgZW5xdWFudG8gbyBtZW51IGNpcmN1bGFyIGVzdGl2ZXIgYWJlcnRvIGUgbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDc4IFRkIChkZXNlbmhvIGxpdnJlIGF0aXZhZG8uKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0NTcgVGQgKEFycmFzdGUgc29icmUgdlwzNDFyaW9zIGl0ZW5zIHBhcmEgc2VsZWNpb25hciBlbSBibG9jbyBlIGNsaXF1ZSBlbSBBZ3J1cGFyIFwoQ3RybCtHXCkgcGFyYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDQyIFRkIChtb3ZcMzUyLWxvcyBqdW50b3MuKSBUaiBFVAowLjMxIDAuMjcgMC45MCByZyA0NCA0MTAgNCAxMiByZSBmCkJUIC9GMiAxMiBUZiAwLjEyIDAuMTUgMC4yMyByZyA1NSA0MTEgVGQgKEZ1bmRvcyBkYSBsb3VzYSBlIGV4cG9ydGFcMzQ3XDM0M28gZW0gaW1hZ2VtIFBORykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzkxIFRkIChObyBib3RcMzQzbyBkZSBlbmdyZW5hZ2VtIG5vIGNhbnRvIGluZmVyaW9yIGRpcmVpdG8gZGEgTG91c2EsIGF0aXZlIFRyYXZhIGRlIHpvb20gb3UgTW9kbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzc2IFRkIChzbmFwLCBlc2NvbGhhIG8gRnVuZG8gZGEgbG91c2EgXChQb250aWxoYWRvLCBRdWFkcmljdWxhZG8sIFBhdXRhZG8sIFBhcGVsIENyZW1lLCkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzYxIFRkIChCbHVlcHJpbnQgb3UgTGlzb1wpIGUgZXhwb3J0ZSBhIGxvdXNhIGludGVpcmEgZW0gUE5HLikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzQwIFRkIChBbyBzZWxlY2lvbmFyIHVtIGdydXBvIGRlIGVsZW1lbnRvcywgYSBiYXJyYSBmbHV0dWFudGUgdGFtYlwzNTFtIG9mZXJlY2UgRXhwb3J0YXIgUE5HKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCAzMjUgVGQgKHBhcmEgc2FsdmFyIGFwZW5hcyBhIHJlZ2lcMzQzbyBkYXF1ZWxlIGdydXBvLikgVGogRVQKMC45MyAwLjk1IDEuMDAgcmcgNDQgNzQgNTA3IDUwIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzQgNCA1MCByZSBmCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgMTA3IFRkIChEaWNhIHByXDM0MXRpY2E6IGFicmEgYSBhYmEgTG91c2EsIGRcMzUyIGJvdFwzNDNvIGRpcmVpdG8gZSBhcnJhc3RlIHVtIFBvc3QtaXQgcGFyYSkgVGogRVQKQlQgL0YyIDkuNSBUZiAwLjIyIDAuMjAgMC41OCByZyA1NiA5MyBUZCAoZXhwZXJpbWVudGFyLikgVGogRVQKMC44NiAwLjg4IDAuOTIgcmcgNDQgNTIgNTA3IDEgcmUgZgpCVCAvRjEgOC41IFRmIDAuNDUgMC40OCAwLjU1IHJnIDQ0IDM3IFRkIChQYXBlckRhc2ggXDIyNyBHdWlhIGludGVyYXRpdm8gcGFyYSB0ZXN0YXIgbGVpdHVyYSwgU3BsaXQgVmlldywgYnVzY2EsIGdyaWZvcyBlIGFub3RhXDM0N1wzNjVlcyBubyBQREYuKSBUaiBFVAplbmRzdHJlYW0KZW5kb2JqCjE1IDAgb2JqCjw8IC9UeXBlIC9QYWdlIC9QYXJlbnQgMiAwIFIgL01lZGlhQm94IFswIDAgNTk1IDg0Ml0gL1Jlc291cmNlcyA8PCAvRm9udCA8PCAvRjEgMyAwIFIgL0YyIDQgMCBSIC9GMyA1IDAgUiA+PiA+PiAvQ29udGVudHMgMTQgMCBSID4+CmVuZG9iagoxNiAwIG9iago8PCAvTGVuZ3RoIDM0MDEgPj4Kc3RyZWFtCjAuMzEgMC4yNyAwLjkwIHJnIDQ0IDc4NiA1MDcgMyByZSBmCkJUIC9GMiA5LjUgVGYgMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzk4IFRkIChQQVBFUkRBU0ggXDIyNyBHVUlBIFBSXDMwMVRJQ08gREUgVVNPIFwoUERGIERFIFRFU1RFXCkpIFRqIEVUCkJUIC9GMSA5LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDgyIDc5OCBUZCAoUFwzNDFnaW5hIDYgLyA2KSBUaiBFVApCVCAvRjIgMTcgVGYgMC4wOCAwLjEwIDAuMTYgcmcgNDQgNzU0IFRkICg2LiBFc3R1ZG8gQXRpdm8sIEF0dWFsaXphXDM0N1wzNjVlcyBcKFBhdGNoXCkgZSBCYWNrdXApIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMzYgMC40MCAwLjQ4IHJnIDQ0IDczNSBUZCAoUmV2aXNlIGNvbSBGbGFzaGNhcmRzLCBleHBhbmRhIG8gZG9jdW1lbnRvIGFvcyBwb3Vjb3MgZSBsZXZlIHR1ZG8gZW50cmUgYXBhcmVsaG9zKSBUaiBFVAowLjg4IDAuOTAgMC45NCByZyA0NCA3MjMgNTA3IDEgcmUgZgowLjMxIDAuMjcgMC45MCByZyA0NCA2OTUgNCAxMiByZSBmCkJUIC9GMiAxMiBUZiAwLjEyIDAuMTUgMC4yMyByZyA1NSA2OTYgVGQgKFJlc3VsdGFkb3MsIEZsYXNoY2FyZHMgZSBMb2cgZGUgRFwzNzJ2aWRhcyBcKFEmQVwpKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NzYgVGQgKE5hIGFiYSBSZXN1bHRhZG9zICYgQ3JcMzU1dGljYSwgY29tcGFyZSBtXDM1MXRvZG9zIGVtIHRhYmVsYSBmaWx0clwzNDF2ZWwgZSByZXZpc2UgbGltaXRhXDM0N1wzNjVlcyBlKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA2NjEgVGQgKHNlbG9zIGRlIGNcMzYzZGlnby9kYWRvcy4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDY0MCBUZCAoRW0gRXN0dWRvIEF0aXZvICYgUSZBLCBwcmF0aXF1ZSByZWNvcmRhXDM0N1wzNDNvIGF0aXZhIG5vcyBGbGFzaGNhcmRzIGF2YWxpYW5kbyBjYWRhIGNhcnRcMzQzbykgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjI1IFRkIChcKEVycmVpLCBRdWFzZSBvdSBEb21pbmVpXCkgZSBhY29tcGFuaGUgc3VhIGJhcnJhIGRlIGRvbVwzNTVuaW8uIE5hIHN1YmFiYSBRJkEsIHJldmVqYSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNjEwIFRkICh0b2RhcyBhcyBkXDM3MnZpZGFzIGVzY2xhcmVjaWRhcyBubyBjaGF0LikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNTc4IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNTc5IFRkIChFeHBhbmRpbmRvIG8gZXN0dWRvIGNvbSBQYXRjaCBzZW0gcGVyZGVyIG5hZGEpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDU1OSBUZCAoQ29uZm9ybWUgc3VyZ2VtIGRcMzcydmlkYXMgYW8gbGVyIHVtIGFydGlnbyByZWFsLCBwZVwzNDdhIHVtIFBhdGNoIFwzNDAgc3VhIElBIGUgaW1wb3J0ZSBwZWxvKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA1NDQgVGQgKGJvdFwzNDNvICsgbm8gY2FiZVwzNDdhbGhvLiBPIFBhdGNoIGFkaWNpb25hIG5vdm9zIHRlcm1vcywgYXByb2Z1bmRhbWVudG9zLCBlcXVhXDM0N1wzNjVlcywpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUyOSBUZCAocHJvdmFzLCBkXDM3MnZpZGFzIG91IGZsYXNoY2FyZHMgcHJlc2VydmFuZG8gc3VhcyBub3RhcyBwZXNzb2Fpcy4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDUwOCBUZCAoUGFyYSB0ZXN0YXIgYWdvcmEgbWVzbW86IGFicmEgbyBib3RcMzQzbyArLCBjbGlxdWUgZW0gQ2FycmVnYXIgUGF0Y2ggZG8gVHV0b3JpYWwgZSBkZXBvaXMpIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDQ5MyBUZCAoZW0gSW1wb3J0YXIgLyBNZXNjbGFyLiBPYnNlcnZlIGFzIG5vdGlmaWNhXDM0N1wzNjVlcyB2ZXJkZXMgZW0gY2FzY2F0YSBubyBjYW50byBpbmZlcmlvcikgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggNDc4IFRkIChkaXJlaXRvLikgVGogRVQKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNDQ2IDQgMTIgcmUgZgpCVCAvRjIgMTIgVGYgMC4xMiAwLjE1IDAuMjMgcmcgNTUgNDQ3IFRkIChCYWNrdXAgY29tcGxldG8gZSB1c28gMTAwJSBvZmZsaW5lKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0MjcgVGQgKENsaXF1ZSBubyBcMzU1Y29uZSBkZSBCYWNrdXAgXChkb3dubG9hZFwpIG5vIGNhYmVcMzQ3YWxobyBwYXJhIGJhaXhhciB1bSBhcnF1aXZvIC5qc29uIGNvbSBvKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCA0MTIgVGQgKGRvY3VtZW50bywgc2V1IHByb2dyZXNzbywgbm90YXMsIGdydXBvcyBkbyBnbG9zc1wzNDFyaW8sIHN1YSBMb3VzYSBcKGluY2x1aW5kbyBpbWFnZW5zXCkgZSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzk3IFRkIChhcyBtYXJjYVwzNDdcMzY1ZXMgZG8gUERGIGFiZXJ0by4pIFRqIEVUCkJUIC9GMSAxMC41IFRmIDAuMjAgMC4yNCAwLjMyIHJnIDQ4IDM3NiBUZCAoUGFyYSBjb250aW51YXIgZW0gb3V0cm8gZGlzcG9zaXRpdm8sIGJhc3RhIGltcG9ydGFyIGVzc2UgYXJxdWl2byAuanNvbiBubyBib3RcMzQzbyArLiBTZSkgVGogRVQKQlQgL0YxIDEwLjUgVGYgMC4yMCAwLjI0IDAuMzIgcmcgNDggMzYxIFRkIChlc3RpdmVyIHVzYW5kbyBvIFBhcGVyRGFzaCBpbnN0YWxhZG8gY29tbyBhcGxpY2F0aXZvIFwoUFdBXCksIHR1ZG8gZnVuY2lvbmEgbWVzbW8gc2VtKSBUaiBFVApCVCAvRjEgMTAuNSBUZiAwLjIwIDAuMjQgMC4zMiByZyA0OCAzNDYgVGQgKGludGVybmV0LikgVGogRVQKMC45MyAwLjk1IDEuMDAgcmcgNDQgNzQgNTA3IDUwIHJlIGYKMC4zMSAwLjI3IDAuOTAgcmcgNDQgNzQgNCA1MCByZSBmCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgMTA3IFRkIChEaWNhIHByXDM0MXRpY2E6IHRlc3RlIG8gQ2FycmVnYXIgUGF0Y2ggZG8gVHV0b3JpYWwgbm8gYm90XDM0M28gKyBwYXJhIHZlciB1bWEgcHJvdmEpIFRqIEVUCkJUIC9GMiA5LjUgVGYgMC4yMiAwLjIwIDAuNTggcmcgNTYgOTMgVGQgKHBhc3NvIGEgcGFzc28gYXBhcmVjZXIgbm8gQ29mcmUuKSBUaiBFVAowLjg2IDAuODggMC45MiByZyA0NCA1MiA1MDcgMSByZSBmCkJUIC9GMSA4LjUgVGYgMC40NSAwLjQ4IDAuNTUgcmcgNDQgMzcgVGQgKFBhcGVyRGFzaCBcMjI3IEd1aWEgaW50ZXJhdGl2byBwYXJhIHRlc3RhciBsZWl0dXJhLCBTcGxpdCBWaWV3LCBidXNjYSwgZ3JpZm9zIGUgYW5vdGFcMzQ3XDM2NWVzIG5vIFBERi4pIFRqIEVUCmVuZHN0cmVhbQplbmRvYmoKMTcgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSAvUmVzb3VyY2VzIDw8IC9Gb250IDw8IC9GMSAzIDAgUiAvRjIgNCAwIFIgL0YzIDUgMCBSID4+ID4+IC9Db250ZW50cyAxNiAwIFIgPj4KZW5kb2JqCnhyZWYKMCAxOAowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA2NCAwMDAwMCBuIAowMDAwMDAwMTU3IDAwMDAwIG4gCjAwMDAwMDAyNTQgMDAwMDAgbiAKMDAwMDAwMDM1NiAwMDAwMCBuIAowMDAwMDAwNDUxIDAwMDAwIG4gCjAwMDAwMDM1ODAgMDAwMDAgbiAKMDAwMDAwMzcyNiAwMDAwMCBuIAowMDAwMDA2ODQwIDAwMDAwIG4gCjAwMDAwMDY5ODYgMDAwMDAgbiAKMDAwMDAxMDIzNyAwMDAwMCBuIAowMDAwMDEwMzg1IDAwMDAwIG4gCjAwMDAwMTM4MDkgMDAwMDAgbiAKMDAwMDAxMzk1NyAwMDAwMCBuIAowMDAwMDE3NTQ4IDAwMDAwIG4gCjAwMDAwMTc2OTYgMDAwMDAgbiAKMDAwMDAyMTE1MCAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDE4IC9Sb290IDEgMCBSID4+CnN0YXJ0eHJlZgoyMTI5OAolJUVPRgo=";
