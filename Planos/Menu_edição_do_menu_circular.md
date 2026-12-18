# Planejamento do menu de edição do menu circular da LOUSA

## Objetivo
Descrever as funcionalidades que esse novo menu de configurações. Aqui vai ter uma descrição de como o seu visual e comportamento deve ser. Analise bem as imagens que vão estar aqui para entender bem como o visual deve se comportar.

## Onde esse menu vai estar?
* Deve estar presente no menu de configurações da LOUSA, logo acima de *fundo da lousa*

## Como o botão de acesso ao menu vai se comportar?
* Quero que uma janela apareça flutuando centralizada na tela com esse novo menu.

## Como a janela vai se comportar?
* Quero que a janela permita ser redimensionada, mas tenha valores máximos e mínimos   que vou definir mais para frente.
* Ela só vai ter apenas dois botões que podem fechar ela, o de sair e o de salvar, como mostrado na Figura 1.
* Os valores mínimos e máximo da redimensionalização quero que você decida inicialmente.
 

## Como ele vai se parecer?
* Deve tentar ser fiel a Imagem 1.
* As cores devem ser condizentes com a palheta de cores do PaperDash com versão no tema claro e escuro.

Imagem 1:
![Imagem 1](</home/gabriel/Downloads/Imagem 1.png>)


## Como o menu lateral de ícones vai se comportar?
* Quero que o menu lateral de ícones possa ser redimensionado horizontalmente, também com um valor mínimo e máximo, que vou definir.
* Eu possa arrastar um ícone do menu lateral para o menu circular que vai ficar a amostra.
* Caso eu apenas clique em algum ícone ele deve ser selecionado e abrir um sub-menu com os ícones filhos dele, como mostrado na Imagem 2. 
* Deixe a abertura desse sub-menu animada.
* Faça que esse sub-menu possa ser fechado de duas formas: se eu clicar em outro ícone para abrir o seu próprio sub-menu ou no mesmo ícone pai.

Imagem 2:
![Imagem 2](</home/gabriel/Downloads/Imagem 2.png>)

## Como o menu circular mostrado no menu vai se comportar?
* Os ícones são todos arrastáveis.
* Eu quero poder clicar com o botão direito em um e aparecer uma opção de ocultar que remove a visualização de desse ícone do menu.
* Quero que tenha um número máximo de ícones no menu circular e esse valor podendo ser trocado em uma configuração presente nesse menu que estamos montando.

## Como vai funcionar as configurações dessa janela de edição?
* Além das informações da Imagem 1 e Imagem 2 quero que você crie um botão com o simbolo de configuração a esquerda do botão de sair da janela, que abre um menu abaixo dele com as configurações descritas nesse texto.
* A única configuração presente até o momento é a do número máximo de ícones em certa seção do menu circular. 

## Como eu quero que seja a resposta?
>Responda, depois de realizar a tarefa, apenas o que estiver descrito aqui.
* Quero uma indicação no código de onde ficam os valores para configurar os valores máximos e mínimos das dimensões da janela de menu e movimento horizontal do menu lateral.