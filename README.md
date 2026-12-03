# Kidnapper

Projeto multiplayer em navegador para até quatro jogadores, com lobby 3D, sorteio de funções, fase de esconder e fase de procura.

## Equipe

- Davi Dias
- Miguel Maia Theodorico Valle

## Apresentação

- Slides: https://claude.ai/artifact/NgGxwpJ8bgVHrKFdhdqQKu#slide-3dd33bdac6c2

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
- Na fase de esconder, escolha Matthew/Lisa/James no painel ou pelas teclas 1/2/3; os já escondidos ficam indisponíveis e os jogadores veem os avatares uns dos outros no mapa; ao escolher, o personagem aparece no centro da tela como holograma, na animação Idle
- Clique esquerdo durante a partida: ocultar o cursor e travá-lo para controlar a câmera
- Clique direito: abrir confirmação do esconderijo
- E: confirmar o esconderijo; Esc: cancelar
- Na procura, clique esquerdo ou E tenta capturar o personagem na mira a até 4 unidades; o procurador tem 6 tentativas e cada disparo, acertando ou errando, consome uma. Se esgotar as tentativas, os escondedores vencem
- Procurador: segurar Shift rasteja só enquanto a tecla estiver pressionada (sem menu de poses e sem agachar); W/S correm para frente/trás, A/D usam a corrida e Espaço pula. Em primeira pessoa a câmera fica à frente do rosto (recua se houver parede) e aparecem o braço direito e a pistola com a animação do corpo; cada disparo dá um recuo na arma e nas mãos e toca um tiro com silenciador (sintetizado com Web Audio, baixo, desligado junto com o botão 🔊)
- O procurador colide com personagens ainda não encontrados; a colisão some após a captura
- Matthew, Lisa e James (escondedor): segurar Shift agacha só enquanto a tecla estiver pressionada; antes de confirmar com E, B abre no centro da tela o menu de poses, com o personagem do jogador congelado em cada uma (1 Em pé, 2 Agachado, 3 Deitado), e a pose escolhida fica até ser trocada no menu de novo. Agachado anda a 50% e deitado (rastejando) a 35% da velocidade; só em pé é possível pular

O procurador usa primeira pessoa. O escondedor usa primeira pessoa enquanto se esconde ou controla um personagem, com a câmera ligeiramente à frente do rosto; Q alterna para terceira pessoa. Sem controlar um personagem na fase de procura, o escondedor acompanha o procurador por trás em terceira pessoa; se houver uma parede no caminho, a câmera reduz a distância sem mudar automaticamente de ângulo. O sorteio mantém os jogadores no lobby durante a animação de revelação.

## Arquitetura

- `server.js`: servidor WebSocket + lógica do jogo
- `public/index.html`: interface principal
- `public/style.css`: estilos e HUD
- `public/game.js`: lógica 3D, câmera e movimentação

## Observações

- A casa é carregada de `public/models/casa.glb`; materiais base color e imagens incorporadas no GLB são renderizados pelo cliente.
- Pisos e paredes da casa usam texturas procedurais geradas em canvas por `public/procedural-textures.js` (madeira nos cômodos, cerâmica na cozinha, lavanderia e banheiros, cimento na garagem e reboco nas paredes). Os retângulos de cada piso ficam em `HOUSE_FLOOR_ZONES` (`game.js`); uma imagem em `TEXTURE_SRC` com a mesma chave (`floorWood`, `floorTile`, `floorConcrete`, `wallPlaster`) substitui a textura procedural.
- O telhado inclinado (`Cube.015`..`Cube.017` no casa.glb) usa uma textura procedural de telhas cerâmicas (`paintRoofTiles` em `procedural-textures.js`), com as fileiras paralelas à cumeeira.
- Degrau automático: andando no chão, obstáculos de até 20 cm (como as pedras do caminho) são subidos sem pular (`HOUSE_STEP_HEIGHT` em `game.js`).
- O jardim (chão dentro do muro e fora da casa) usa `public/textures/grama.png`, repetida a cada 2,5 m; os retângulos ficam em `GARDEN_ZONES` (`game.js`).
- A porta principal (`models/Porta principal.glb`) fica no vão da entrada da casa e a porta da rua (`models/Porta muro (terreno).glb`) no vão do muro. Cada GLB é separado em batente (fixo) e folha (gira na dobradiça); elas abrem e fecham com clique, como as portas dos quartos, sincronizadas pelo servidor.
- Músicas em `public/audio/` (controladas por `public/music.js`), sempre em loop: `lobby.mp3` no lobby e no sorteio, `escondendo.mp3` na escolha de personagem e na fase de esconder, `procurando.mp3` na procura. A troca é feita com crossfade, a música começa no primeiro clique ou tecla (regra dos navegadores) e o botão 🔊 no canto inferior direito liga/desliga o som.
- No sorteio, a roleta tem uma fatia por jogador (na cor do cubo do lobby), desacelera até parar no procurador escolhido pelo servidor e revela a função de cada um.
- O lobby usa `public/models/lobby.glb`; o piso, a esfera de confirmação e os limites de movimentação vêm da geometria desse modelo.
- O procurador usa `public/models/sequestrador.glb` e é normalizado para 1,93 m. Matthew, Lisa e James usam, respectivamente, `public/models/matthew.glb`, `public/models/lisa.glb` e `public/models/james.glb`; os modelos são normalizados para 1,21 m e mantêm os materiais/texturas dos GLBs.
- Para aliviar o WebGL em computadores menos potentes, as partes da casa fora da câmera não são desenhadas e a resolução interna cai automaticamente quando o FPS fica baixo.
- As posições remotas são interpoladas com um buffer curto para suavizar variações de latência sem atrasar o movimento local.
- O bloqueio usa uma grade derivada das malhas triangulares da casa (20 cm no plano e 10 cm na altura); a colisão usa o corpo do personagem, não a extensão dos braços, e ele pode pousar e andar sobre as superfícies dos objetos. Arbustos não bloqueiam movimento nem câmera.
- `public/animador.js` lê o esqueleto e as animações dos GLBs (Idle, Correndo, Corrida pra Trás/Esquerda/Direita, Pulando, Agachado, Rastejando) e anima os personagens no vertex shader (skinning). A pose Deitado é um quadro da animação de rastejar transformado em corpo de bruços. A hitbox acompanha a pose (em pé 1,21 m, agachado ~0,70 m, deitado ~0,29 m e mais comprida), então o personagem entra agachado ou deitado em lugares onde em pé não cabe, e não levanta se não houver espaço. O servidor guarda a hitbox de cada personagem escondido para o tiro e a colisão do procurador.
- A validação do turno e da fase de captura é feita pelo servidor para manter a partida consistente.
