# Jogo 3D Hide & Seek CG

Projeto multiplayer em navegador para até quatro jogadores, com lobby 3D, sorteio de funções, fase de esconder e fase de procura.

## Requisitos

- Node.js 18+
- Navegador moderno com suporte a WebSocket e WebGL

## Como rodar

1. Abra um terminal na pasta do projeto.
2. Instale as dependências:

   npm install

3. Inicie o servidor:

   npm start

4. Abra a aplicação em duas a quatro abas ou guias separadas do navegador:

   http://localhost:3000

5. Para jogar em computadores diferentes na mesma rede, mantenha o servidor rodando, descubra o IPv4 do computador servidor com `ipconfig` e acesse `http://IPV4:3000` no outro computador. Libere a porta TCP 3000 no Firewall do Windows para redes privadas.

O servidor aceita de dois a quatro jogadores. No lobby, cada jogador aparece como um cubo de cor aleatória, três vezes maior que o personagem normal, e pode andar e pular. A câmera começa em terceira pessoa; Q alterna para primeira pessoa. Para ficar pronto, mire na esfera central, clique com o botão esquerdo e confirme com Enter. O sorteio começa quando todos os jogadores conectados confirmarem; a roleta então revela as funções.

## Controles

- W/A/S/D ou setas: movimentação
- Espaço: pular; é possível aterrissar em móveis e outras superfícies
- Mouse: controle da câmera
- No lobby, Q alterna entre primeira e terceira pessoa; mova a mira branca para a esfera central e clique com o botão esquerdo; Enter confirma e Esc cancela
- Q (escondedor): alternar entre primeira e terceira pessoa durante a fase de esconder ou ao controlar um personagem
- Na fase de esconder, escolha Matthew/Lisa/James no painel ou pelas teclas 1/2/3; os já escondidos ficam indisponíveis e os jogadores veem os avatares uns dos outros no mapa
- Clique esquerdo durante a partida: ocultar o cursor e travá-lo para controlar a câmera
- Clique direito: abrir confirmação do esconderijo
- E: confirmar o esconderijo; Esc: cancelar
- Na procura, clique esquerdo ou E tenta capturar o personagem na mira a até 4 unidades; o procurador tem 5 tentativas e cada disparo, acertando ou errando, consome uma. Se esgotar as tentativas, os escondedores vencem
- O procurador colide com personagens ainda não encontrados; a colisão some após a captura

O procurador usa primeira pessoa. O escondedor usa primeira pessoa enquanto se esconde ou controla um personagem, com a câmera ligeiramente à frente do rosto; Q alterna para terceira pessoa. Sem controlar um personagem na fase de procura, o escondedor acompanha o procurador por trás em terceira pessoa; se houver uma parede no caminho, a câmera reduz a distância sem mudar automaticamente de ângulo. O sorteio mantém os jogadores no lobby durante a animação de revelação.

## Arquitetura

- `server.js`: servidor WebSocket + lógica do jogo
- `public/index.html`: interface principal
- `public/style.css`: estilos e HUD
- `public/game.js`: lógica 3D, câmera e movimentação

## Observações

- A casa é carregada de `public/models/casa.glb`; materiais base color e imagens incorporadas no GLB são renderizados pelo cliente.
- O lobby usa `public/models/lobby.glb`; o piso, a esfera de confirmação e os limites de movimentação vêm da geometria desse modelo.
- O procurador usa `public/models/sequestrador.glb` e é normalizado para 1,93 m. Matthew, Lisa e James usam, respectivamente, `public/models/matthew.glb`, `public/models/lisa.glb` e `public/models/james.glb`; os modelos são normalizados para 1,21 m e mantêm os materiais/texturas dos GLBs.
- Para aliviar o WebGL em computadores menos potentes, as partes da casa fora da câmera não são desenhadas e a resolução interna cai automaticamente quando o FPS fica baixo.
- As posições remotas são interpoladas com um buffer curto para suavizar variações de latência sem atrasar o movimento local.
- O bloqueio usa uma grade derivada das malhas triangulares da casa (20 cm no plano e 10 cm na altura); a colisão usa o corpo do personagem, não a extensão dos braços, e ele pode pousar e andar sobre as superfícies dos objetos. Arbustos não bloqueiam movimento nem câmera.
- A validação do turno e da fase de captura é feita pelo servidor para manter a partida consistente.
