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
- Espaço: pular; é possível aterrissar em móveis e outras superfícies
- Mouse: controle da câmera
- Q (escondedor): alternar entre primeira e terceira pessoa durante a fase de esconder ou ao controlar um personagem
- Na fase de esconder, escolha Pai/Mãe/Filho no painel ou pelas teclas 1/2/3; os já escondidos ficam indisponíveis e os jogadores veem os avatares uns dos outros no mapa
- Clique esquerdo durante a partida: ocultar o cursor e travá-lo para controlar a câmera
- Clique direito: abrir confirmação do esconderijo
- E: confirmar o esconderijo; Esc: cancelar
- Na procura, clique esquerdo ou E tenta capturar o personagem na mira a até 4 unidades; o procurador tem 5 tentativas e cada disparo, acertando ou errando, consome uma. Se esgotar as tentativas, os escondedores vencem
- O procurador colide com personagens ainda não encontrados; a colisão some após a captura

O escondedor usa a mesma câmera em primeira pessoa (altura e direção) do procurador enquanto se esconde ou controla um personagem; Q alterna para terceira pessoa. Sem controlar um personagem na fase de procura, acompanha o procurador em terceira pessoa. A sala de espera exibe a roleta de sorteio quando os dois jogadores estão conectados.

## Arquitetura

- `server.js`: servidor WebSocket + lógica do jogo
- `public/index.html`: interface principal
- `public/style.css`: estilos e HUD
- `public/game.js`: lógica 3D, câmera e movimentação

## Observações

- A casa é carregada de `public/models/casa.glb`; materiais base color e imagens incorporadas no GLB são renderizados pelo cliente.
- Para aliviar o WebGL em computadores menos potentes, as partes da casa fora da câmera não são desenhadas e a resolução interna cai automaticamente quando o FPS fica baixo.
- As posições remotas são interpoladas com um buffer curto para suavizar variações de latência sem atrasar o movimento local.
- Os limites para movimento e colisão são calculados a partir das malhas e transformações dos nós do GLB. Cada malha usa uma caixa delimitadora; objetos complexos com vãos podem exigir colisores simplificados próprios.
- A validação do turno e da fase de captura é feita pelo servidor para manter a partida consistente.
