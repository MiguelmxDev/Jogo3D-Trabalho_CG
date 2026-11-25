# Jogo 3D Hide & Seek CG

Projeto multiplayer em navegador para dois jogadores, com rodadas de sorteio, fase de esconder e fase de procura em ambiente 3D simples.

## Requisitos

- Node.js 18+
- Navegador moderno com suporte a WebSocket e WebGL

## Como rodar

1. Abra um terminal na pasta do projeto.
2. Instale as dependências:

   npm install

3. Inicie o servidor:

   npm start

4. Abra a aplicação em duas abas ou guias separadas do navegador:

   http://localhost:3000

5. Para jogar em computadores diferentes na mesma rede, mantenha o servidor rodando, descubra o IPv4 do computador servidor com `ipconfig` e acesse `http://IPV4:3000` no outro computador. Libere a porta TCP 3000 no Firewall do Windows para redes privadas.

O servidor aceita exatamente dois jogadores. O sorteio acontece quando ambos estiverem conectados; a interface mostra quantos jogadores já entraram.

## Controles

- W/A/S/D ou setas: movimentação
- Mouse: controle da câmera
- Na fase de esconder, escolha Pai/Mãe/Filho no painel ou pelas teclas 1/2/3; os já escondidos ficam indisponíveis
- Clique esquerdo durante a partida: ocultar o cursor e travá-lo para controlar a câmera
- Clique direito: abrir confirmação do esconderijo
- E: confirmar o esconderijo; Esc: cancelar
- Na procura, clique esquerdo ou E tenta capturar o personagem na mira
- O procurador colide com personagens ainda não encontrados; a colisão some após a captura

O escondedor acompanha o procurador em terceira pessoa durante a fase de procura. A sala de espera exibe a roleta de sorteio quando os dois jogadores estão conectados.

## Arquitetura

- `server.js`: servidor WebSocket + lógica do jogo
- `public/index.html`: interface principal
- `public/style.css`: estilos e HUD
- `public/game.js`: lógica 3D, câmera e movimentação

## Observações

- A casa é carregada de `public/models/casa.obj`. O OBJ deve manter o chão e as paredes como objetos separados; as hitboxes retangulares são calculadas por objeto. O chão é identificado pela maior área no plano XZ, e a cobertura não bloqueia o personagem quando ele está abaixo dela.
- O modelo deve estar orientado com Y para cima e ter as transformações aplicadas no Blender. A casa é renderizada com uma cor sólida; os materiais do MTL não são aplicados.
- A validação do turno e da fase de captura é feita pelo servidor para manter a partida consistente.
