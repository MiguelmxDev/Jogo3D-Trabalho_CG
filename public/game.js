/* Kidnapper — WebGL puro + Math.js (sem Three.js).
   Depende de webgl-base.js (getGL, createShader, createProgram,
   createPerspective, createCamera, helpers de matriz e parseOBJ). */

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = { pai: 'Matthew', mae: 'Lisa', filho: 'James' };
const FAMILY_COLORS = { pai: '#2D6CDF', mae: '#D94D5F', filho: '#2EA76E' };
const ROLE_REVEAL_SPIN_MS = 3200;
const MAX_TEXTURE_SIZE = 1024;
const MAX_SEEKER_SHOTS = 6;
const SEEKER_GLB_SRC = 'models/sequestrador.glb';
const FAMILY_MODEL_SRC = {
  pai: 'models/matthew.glb',
  mae: 'models/lisa.glb',
  filho: 'models/james.glb',
};
const SEEKER_HEIGHT = 2.2;
const SEEKER_MODEL_YAW_OFFSET = Math.PI;   // sequestrador.glb novo olha para +Z (como a família)
// Os modelos da família olham para +Z; a câmera com yaw 0 olha para -Z.
const FAMILY_MODEL_YAW_OFFSET = Math.PI;
const FRAME_INTERVAL_MS = 1000 / 60;
const REMOTE_INTERPOLATION_DELAY_MS = 120;
const LOCAL_POSITION_RECONCILIATION_THRESHOLD = 2;
const MAX_RENDER_SCALE = 1.25;
const MIN_RENDER_SCALE = 0.65;

// Arquivos de recurso (relativos a /public)
const OBJ_SRC = 'models/cube.obj';
const HOUSE_GLB_SRC = 'models/casa.glb';
const LOBBY_GLB_SRC = 'models/lobby.glb';
const DOOR_GLB_SRC = 'models/door.glb';
const TEXTURE_SRC = {
  wall: 'textures/wall.svg',
  wood: 'textures/wood.svg',
  muro: 'textures/muro.jpg',
  grass: 'textures/grama.png',
};
// Muros do terreno na casa.glb. O GLB não traz material com imagem para eles, então
// a textura muro.jpg é aplicada pelo código, com UVs geradas pela posição dos vértices.
const MURO_PART_NAMES = new Set(['Cube.004', 'Cube.005', 'Cube.006', 'Cube.007', 'Cube.008']);
const MURO_TILE_SIZE = [3.0, 2.0];
// Águas do telhado inclinado (caixas finas no casa.glb, sem material). A cumeeira corre
// ao longo de Z; cada água desce para +X ou -X.
const ROOF_PART_NAMES = new Set(['Cube.015', 'Cube.016', 'Cube.017']);
const ROOF_TILE_SIZE = 2.4;   // metros cobertos por uma repetição da textura de telhas
// Paredes da casa que não seguem o nome "Parede-garagem*" no GLB (térreo, andar de
// cima e muretas da varanda). Todas são pintadas com HOUSE_WALL_COLOR.
const HOUSE_WALL_PART_NAMES = new Set([
  'Cube.002', 'Cube.003', 'Cube.037',
  'Cube.009', 'Cube.010', 'Cube.011', 'Cube.013', 'Cube.014', 'Cube.018', 'Cube.019',
  'Cube.012', 'Cube.020', 'Cube.021', 'Cube.022',
]);
const HOUSE_WALL_COLOR = [0.86, 0.83, 0.78];
// Reboco das paredes (textura procedural wallPlaster): metros cobertos por uma repetição.
const WALL_TILE_SIZE = [2.0, 2.0];
// Pisos da casa. O GLB não separa o chão por cômodo (o térreo é o topo do Terreno e o
// andar de cima é o topo do Telhado.001), então cada piso é um retângulo fino desenhado
// logo acima dessas superfícies, com UVs em coordenadas de mundo (sem emenda entre
// retângulos vizinhos). A camada 1 (cerâmica e cimento) fica acima da madeira (camada 0).
// rect = [xMin, xMax, zMin, zMax], medido nas paredes do casa.glb.
const FLOOR_TILE_SIZE = { floorWood: 2.0, floorTile: 1.2, floorConcrete: 2.5 };
const FLOOR_LAYER_OFFSET = [0.008, 0.014];
const HOUSE_FLOOR_ZONES = [
  // Térreo: madeira em toda a área interna (salas, quartos, corredor e hall).
  { texture: 'floorWood', floorY: 1.0, layer: 0, rect: [-5.9, 8.3, -7.9, 7.0] },
  { texture: 'floorWood', floorY: 1.0, layer: 0, rect: [-5.9, 7.8, 7.0, 12.5] },
  { texture: 'floorWood', floorY: 1.0, layer: 0, rect: [-5.9, 8.3, 12.5, 14.95] },
  { texture: 'floorWood', floorY: 1.0, layer: 0, rect: [-0.5, 8.3, 14.95, 16.9] },
  { texture: 'floorWood', floorY: 1.0, layer: 0, rect: [1.1, 8.3, -10.9, -7.9] },
  // Térreo: áreas molhadas em cerâmica.
  { texture: 'floorTile', floorY: 1.0, layer: 1, rect: [3.2, 8.3, -10.9, -6.2] },     // cozinha
  { texture: 'floorTile', floorY: 1.0, layer: 1, rect: [-4.0, 1.1, -13.4, -7.9] },    // lavanderia
  { texture: 'floorTile', floorY: 1.0, layer: 1, rect: [-5.9, -0.5, -7.8, -4.2] },    // banheiro social
  { texture: 'floorTile', floorY: 1.0, layer: 1, rect: [-5.9, -0.5, 5.6, 8.3] },      // banheiro da suíte
  { texture: 'floorTile', floorY: 1.0, layer: 1, rect: [5.1, 8.3, 12.5, 16.9] },      // banheiro de hóspedes
  // Térreo: garagem em cimento.
  { texture: 'floorConcrete', floorY: 1.0, layer: 0, rect: [1.1, 8.4, -16.8, -10.9] },
  // Andar de cima: madeira, contornando o vão da escada (x -0.39..1.6, z -7.93..-3.37).
  { texture: 'floorWood', floorY: 5.08, layer: 0, rect: [-5.3, 4.8, -13.0, -7.93] },
  { texture: 'floorWood', floorY: 5.08, layer: 0, rect: [-5.3, -0.39, -7.93, -3.37] },
  { texture: 'floorWood', floorY: 5.08, layer: 0, rect: [1.6, 4.8, -7.93, -3.37] },
  { texture: 'floorWood', floorY: 5.08, layer: 0, rect: [-5.3, 4.8, -3.37, 0.3] },
  { texture: 'floorWood', floorY: 5.08, layer: 0, rect: [-5.3, 3.5, 0.3, 6.3] },
];
// Grama do jardim: só no chão de dentro do muro e fora da casa. Retângulos
// [xMin, xMax, zMin, zMax] ao redor da casa (x -6,27..8,49, z -16,93..17,16, medidos
// no telhado do casa.glb), limitados pela face interna dos muros.
const GARDEN_TILE_SIZE = 2.5;        // metros cobertos por uma repetição do grama.png
const GARDEN_LAYER_OFFSET = 0.004;   // logo acima do chão do GLB, abaixo dos caminhos de pedra
const GARDEN_ZONES = [
  [-24.49, 16.0, -26.76, -16.93],    // fundo (lado da árvore grande)
  [-24.49, 16.0, 17.16, 24.33],      // frente oposta
  [-24.49, -6.27, -16.93, 17.16],    // lateral dos fundos da casa
  [8.49, 16.0, -16.93, 17.16],       // jardim da entrada (até o muro da rua)
];
// Divisórias dos boxes dos banheiros: no GLB têm uma textura gerada cheia de ruído e
// opaca, que destoava das paredes. Viram vidro translúcido (continuam colidindo).
const HOUSE_GLASS_PART_NAMES = new Set(['Mesh_0.021', 'Mesh_0.001']);
const HOUSE_GLASS_COLOR = [0.82, 0.9, 0.94];
const HOUSE_GLASS_ALPHA = 0.28;   // metros cobertos por uma repetição da imagem (960x640)

const canvas = document.getElementById('gameCanvas');
canvas.tabIndex = 0;
const statusLine = document.getElementById('statusLine');
const roleLine = document.getElementById('roleLine');
const timerLine = document.getElementById('timerLine');
const objectiveLine = document.getElementById('objectiveLine');
const banner = document.getElementById('messageBanner');
const confirmDialog = document.getElementById('confirmDialog');
const confirmBtn = document.getElementById('confirmBtn');
const cancelBtn = document.getElementById('cancelBtn');
const crosshair = document.getElementById('crosshair');
const shotsCounter = document.getElementById('shotsCounter');
const shotsRemaining = document.getElementById('shotsRemaining');
const characterPicker = document.getElementById('characterPicker');
const lobbyOverlay = document.getElementById('lobbyOverlay');
const lobbyMessage = document.getElementById('lobbyMessage');
const lobbyPlayers = document.getElementById('lobbyPlayers');
const rouletteWheel = document.getElementById('rouletteWheel');
const rouletteText = document.getElementById('rouletteText');
const rouletteResult = document.getElementById('rouletteResult');
const rouletteDisc = document.getElementById('rouletteDisc');
const roleBanner = document.getElementById('roleBanner');
const nameTags = document.getElementById('nameTags');
const nameDialog = document.getElementById('nameDialog');
const nameInput = document.getElementById('nameInput');
const resultOverlay = document.getElementById('resultOverlay');
const resultTitle = document.getElementById('resultTitle');
const resultWinners = document.getElementById('resultWinners');
const resultLosers = document.getElementById('resultLosers');
const PLAYER_NAME_STORAGE_KEY = 'hideSeekPlayerName';
// O servidor volta ao lobby 2 s após o fim; o resultado continua visível um pouco no lobby.
const RESULT_VISIBLE_MS = 5000;
let resultHideTimer = null;
// projeção * câmera do último quadro, para posicionar os nomes acima dos cubos.
let lastViewProj = null;
// Voltas completas antes de parar e curva de desaceleração da roleta.
const ROULETTE_SPINS = 6;
const easeOutQuart = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 4;
// Estado da roleta montada para o sorteio atual (refeita se os jogadores mudarem).
const roulette = { key: '', slices: [], finalAngle: 0, lastSlice: -1, tickFlip: false, revealed: false };

/* ---------- WebGL ---------- */
let gl, prog;
const U = {};                 // uniforms
let cubeMesh = null;
let houseMesh = null;
let lobbyMesh = null;
let seekerModelMesh = null;
let seekerSkeleton = null;       // esqueleto/animações do sequestrador.glb (animador.js)
let seekerAnimModel = null;
let familyModelMeshes = {};
// Personagens com esqueleto e animações (animador.js); null para os estáticos (Lisa).
const familyAnimModels = {};
let familySkeletons = {};       // preenchido no init() a partir dos GLBs
let maxShaderJoints = 0;
const skinAttribs = { joints: -1, weights: -1, enabled: false };
let activeMesh = null;
const textures = {};
let frustumPlanes = [];
let renderScale = MAX_RENDER_SCALE;
let fpsSampleStartedAt = 0;
let fpsSampleFrames = 0;
let lastRenderScaleChangeAt = 0;
const camera = { pos: [0, 2, 5], target: [0, 0, 0], fov: 65, aspect: 1, near: 0.1, far: 200 };
let camLook = [0, 0, -1];
let projGL = null;
// ---------- Iluminação ----------
// A casa usa um clima de fim de tarde: céu azul vivo, sol dourado e baixo vindo de fora
// e, dentro da casa, uma lâmpada pendente por cômodo com luz fraca e amarelada.
// Cada luz só ilumina a caixa do próprio cômodo (calculada a partir das paredes do
// GLB), já que não há sombras: sem isso a luz "atravessaria" as paredes e iluminaria
// os cômodos vizinhos sem nenhuma lâmpada visível. O lobby mantém a iluminação de antes.
const MAX_LIGHTS = 16;          // precisa bater com o #define do frag-shader
const GROUND_FLOOR = { floor: 1.0, ceiling: 4.79, minY: 0.9, maxY: 4.85 };
const UPPER_FLOOR = { floor: 5.08, minY: 5.0, maxY: 12.3 };
const ROOM_LIGHT_COLOR = [1.0, 0.74, 0.42];
const LAMP_DROP = 0.75;          // distância do teto até a lâmpada
const LAMP_MAX_HEIGHT = 3.0;     // lâmpada no máximo a 3 m do piso (tetos altos)

// box = [xMin, xMax, zMin, zMax] do cômodo; a lâmpada fica pendurada no teto em (x, z).
function roomLight(name, x, z, level, ceiling, box, radius, intensity = 1.0) {
  const bulbY = Math.min(ceiling - LAMP_DROP, level.floor + LAMP_MAX_HEIGHT);
  return {
    name,
    pos: [x, bulbY - 0.05, z],
    color: ROOM_LIGHT_COLOR.map((channel) => channel * intensity),
    radius,
    boxMin: [box[0], level.minY, box[2]],
    boxMax: [box[1], level.maxY, box[3]],
    lamp: { pos: [x, bulbY, z], ceiling },
  };
}

const NO_BOX = { boxMin: [-1e4, -1e4, -1e4], boxMax: [1e4, 1e4, 1e4] };

// Luz do lobby: um cubo luminoso no alto que gira em X, Y e Z ao mesmo tempo e
// translada em círculos em torno do centro do lobby. Uma luz pontual acompanha o cubo.
const LOBBY_SPINNER_CENTER = [6.5, 19.0, -2.56];   // centro da órbita (alto do lobby)
const LOBBY_SPINNER_ORBIT_RADIUS = 5.0;
const LOBBY_SPINNER_ORBIT_SPEED = 0.6;             // rad/s da translação circular
const LOBBY_SPINNER_SPEED = [0.7, 1.1, 0.45];      // rad/s da rotação em X, Y e Z
const LOBBY_SPINNER_SIZE = 0.9;
const LOBBY_SPINNER_COLOR = 0xfff1c2;
const LOBBY_SPINNER_LIGHT = [2.2, 2.0, 1.6];
const G = GROUND_FLOOR;
const C = GROUND_FLOOR.ceiling;

const LIGHTING_PROFILES = {
  house: {
    clearColor: [0.42, 0.66, 0.93],
    fogColor: [0.62, 0.75, 0.9],
    fogRange: [40, 170],
    ambientSky: [0.36, 0.42, 0.52],     // céu azul do fim de tarde
    ambientIndoor: [0.2, 0.19, 0.17],   // interior em meia-luz
    hemiStrength: 0.3,
    sunDir: [-0.75, 0.42, 0.5],         // direção PARA o sol (baixo, mas não no horizonte)
    sunColor: [0.95, 0.8, 0.59],        // dourado suave
    sunIndoor: 0.22,                    // um pouco de sol "entra" pelas janelas
    lightWrap: 0.1,                     // quase só luz direta da lâmpada
    specStrength: 0.05,
    lightFalloff: 0.04,
    // Volumes cobertos da casa: dentro deles o sol e o céu são atenuados.
    indoorBoxes: [
      { min: [-5.97, 0.0, -16.63], max: [8.19, 4.95, 16.86] },  // térreo
      { min: [-5.19, 5.0, -12.81], max: [4.71, 12.2, 6.23] },   // andar superior fechado
    ],
    lights: [
      roomLight('Sala de estar', 5.75, 3.7, G, C, [0.13, 8.19, -1.92, 9.27], 6),
      roomLight('Sala de jantar', 4.0, -4.0, G, C, [-0.42, 8.19, -9.62, 1.62], 6),
      roomLight('Cozinha', 6.6, -9.7, G, C, [2.48, 8.19, -11.1, -5.58], 4.5),
      roomLight('Garagem', 4.5, -15.0, G, C, [0.7, 8.19, -16.63, -11.3], 6, 0.8),
      roomLight('Lavanderia', 0.1, -10.7, G, C, [-2.45, 4.7, -13.3, -7.9], 4.5, 0.85),
      roomLight('Banheiro social', -3.6, -6.1, G, C, [-5.94, -0.47, -7.82, -4.13], 4, 0.85),
      roomLight('Quarto do casal', -3.6, 0.8, G, C, [-5.94, -0.47, -4.13, 5.68], 5.5),
      roomLight('Corredor', 1.0, 4.5, G, C, [-0.42, 6.12, -0.62, 9.62], 5, 0.8),
      roomLight('Banheiro da suíte', -3.6, 7.0, G, C, [-5.94, -0.47, 5.68, 8.33], 3.5, 0.85),
      roomLight('Quarto do filho', -3.6, 11.5, G, C, [-5.94, -0.47, 8.33, 14.87], 5),
      roomLight('Hall', 5.0, 9.2, G, C, [0.88, 7.77, 6.63, 12.55], 4.5, 0.8),
      roomLight('Quarto de hóspedes', 2.9, 14.1, G, C, [-0.37, 5.07, 11.33, 16.86], 5),
      roomLight('Banheiro de hóspedes', 6.9, 14.6, G, C, [5.1, 8.28, 12.55, 16.86], 3.5, 0.85),
      roomLight('Sala do andar de cima', -0.3, -6.5, UPPER_FLOOR, 11.86,
        [-5.19, 4.71, -12.81, 1.62], 8.5),
      roomLight('Quarto do andar de cima', -1.0, 3.2, UPPER_FLOOR, 8.78,
        [-5.19, 3.37, -1.92, 6.23], 5.5),
    ],
  },
  lobby: {
    clearColor: [0.62, 0.79, 0.91],
    fogColor: [0.62, 0.79, 0.91],
    fogRange: [9000, 10000],
    ambientSky: [0.42, 0.42, 0.42],
    ambientIndoor: [0.42, 0.42, 0.42],
    hemiStrength: 0,
    sunDir: [0.45, 0.85, 0.45],
    sunColor: [0.07, 0.07, 0.07],
    sunIndoor: 1,
    lightWrap: 0,
    specStrength: 0.12,
    lightFalloff: 0.025,
    indoorBoxes: [],
    lights: [
      { pos: [0, 4, 0], color: [0.78, 0.55, 0.35], radius: 1000, ...NO_BOX },
      { pos: [-5, 3.5, 0], color: [0.41, 0.29, 0.18], radius: 1000, ...NO_BOX },
      { pos: [5, 3.5, 0], color: [0.41, 0.29, 0.18], radius: 1000, ...NO_BOX },
      // Posição recalculada a cada quadro em updateLobbySpinner().
      {
        pos: LOBBY_SPINNER_CENTER.slice(),
        color: LOBBY_SPINNER_LIGHT,
        radius: 1000,
        followsSpinner: true,
        ...NO_BOX,
      },
    ],
  },
};

function packLightingProfile(profile) {
  const lights = profile.lights.slice(0, MAX_LIGHTS);
  const pack = (key) => {
    const values = new Float32Array(MAX_LIGHTS * 3);
    lights.forEach((light, index) => values.set(light[key], index * 3));
    return values;
  };
  const lightRadii = new Float32Array(MAX_LIGHTS);
  lights.forEach((light, index) => { lightRadii[index] = light.radius; });
  // Caixas não usadas ficam "vazias" (mín > máx) e nunca contam como interior.
  const indoorMin = new Float32Array(6).fill(1e4);
  const indoorMax = new Float32Array(6).fill(-1e4);
  profile.indoorBoxes.slice(0, 2).forEach((box, index) => {
    indoorMin.set(box.min, index * 3);
    indoorMax.set(box.max, index * 3);
  });
  return Object.assign({}, profile, {
    lightCount: lights.length,
    lightPositions: pack('pos'),
    lightColors: pack('color'),
    lightBoxMins: pack('boxMin'),
    lightBoxMaxs: pack('boxMax'),
    lightRadii,
    indoorMin,
    indoorMax,
  });
}

Object.keys(LIGHTING_PROFILES).forEach((key) => {
  LIGHTING_PROFILES[key] = packLightingProfile(LIGHTING_PROFILES[key]);
});
let gameTime = 0;
let lastFrame = performance.now();

const keys = new Set();
const staticObjects = [];     // objetos fixos da casa
const lobbyObjects = [];
const lobbyCameraBlockers = [];
const lobbyCollisionBoxes = [];
// Piso (Cube) e plataforma rebaixada (Cube.001) colidem pelas superfícies reais da malha
// (lobbyFloorTriangles), não como caixas; Sphere é a cúpula decorativa no alto.
const LOBBY_NON_COLLIDABLE = new Set(['Cube', 'Cube.001', 'Sphere']);
const LOBBY_FLOOR_PARTS = new Set(['Cube', 'Cube.001']);
// Degrau que o cubo sobe andando no lobby (borda da cavidade do piso = 16 cm).
const LOBBY_STEP_HEIGHT = 0.35;
let lobbyFloorTriangles = new Float32Array(0);
const LOBBY_PEDESTAL_NAME = 'Cube.011';
let lobbySpherePart = null;
let lobbyFloorTop = 0;
let lobbySphereTarget = null;
let lobbySphereBaseColor = null;
let lobbyMovementBounds = null;
const COLLISION_CELL_SIZE = 0.1;
const COLLISION_HEIGHT_CELL_SIZE = 0.1;
// Folga vertical usada para "grudar" no chão: degraus/desníveis até essa altura
// são subidos automaticamente e imprecisões numéricas do piso não derrubam o jogador.
const SURFACE_SNAP_TOLERANCE = 0.12;
const PLAYER_FOOT_CLEARANCE = 0.05;
const SUPPORT_CELL_SIZE = 0.4;
const SUPPORT_HEIGHT_CELL_SIZE = 0.25;
const SUPPORT_FINE_CELL_SIZE = 0.025;
const SUPPORT_FINE_CELLS_PER_COARSE = SUPPORT_CELL_SIZE / SUPPORT_FINE_CELL_SIZE;
const DENSE_SUPPORT_CELL_THRESHOLD = 256;
const SURFACE_NORMAL_Y_THRESHOLD = 0.5;
// Arbustos: são os únicos objetos que o jogador pode atravessar.
const NON_COLLIDABLE_HOUSE_PARTS = new Set([
  'Mesh_0.082',
  'Mesh_0.015',
  'Mesh_0.016',
  'Mesh_0.017',
  'Mesh_0.018',
  'Mesh_0.019',
]);
const collisionGrid = new Map();
const supportGrid = new Map();
const supportFineGrid = new Map();
let supportTriangles = new Float32Array(0);
let supportTriangleFacing = new Int8Array(0);
let collisionMinHeightCell = Infinity;
let collisionMaxHeightCell = -Infinity;
let supportMinHeightCell = Infinity;
let supportMaxHeightCell = -Infinity;
const MAX_CAMERA_PITCH = 1.1;
const MOUSE_SENSITIVITY_SCALE = 0.93;   // 7% menos sensível que o original
const MOUSE_YAW_SENSITIVITY = 0.0015 * MOUSE_SENSITIVITY_SCALE;
const MOUSE_PITCH_SENSITIVITY = 0.0012 * MOUSE_SENSITIVITY_SCALE;

const state = {
  socket: null,
  localPlayerId: null,
  currentState: null,
  playerMeshes: new Map(),
  familyMeshes: {},
  remoteSnapshots: [],
  controlledMesh: null,
  pendingHideConfirmation: false,
  controllingCharacter: false,
  yaw: 0,
  pitch: 0.25,
  hiderFirstPerson: true,
  lobbyFirstPerson: false,
  cameraYaw: 0,
  cameraPitch: Math.tanh(0.25) * MAX_CAMERA_PITCH,
  cameraDistance: 4.5,
  cameraHeight: 0.45,
  resetLocalPosition: true,
  lastRoundNumber: 0,
  lastPhase: null,
  lastCharacter: null,
  lastSentPosition: null,
  lastSentAt: 0,
  previousMouse: null,
  roleRevealStartedAt: 0,
  lastLobbyDisplay: '',
  lobbyTargetAimed: false,
  orbitOffset: 0,
  jumpRequested: false,
  verticalVelocity: 0,
  jumpHeight: 0,
  grounded: true,
};

const worldBounds = { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
const LOBBY_SPHERE_NAME = 'Quadsphere';
const LOBBY_THIRD_PERSON_FOV = 80;
const LOBBY_CAMERA_BACK_OFFSET = 6;
const LOBBY_CAMERA_HEIGHT_OFFSET = 1.5;
const LOBBY_MOVEMENT_PADDING = 1;
const PLAYER_HEIGHT = 1.21;
const LOBBY_CUBE_SIZE = PLAYER_HEIGHT * 3 * 0.6;   // cubos do lobby 40% menores
const PLAYER_COLLISION_HALF_WIDTH = 0.3;
const PLAYER_MOVE_SPEED = 5.5 * 0.7;   // m/s (30% mais lento que antes)
const LOBBY_MOVE_SPEED = PLAYER_MOVE_SPEED * 1.18;  // cubos do lobby 18% mais rápidos
// Gravidade mais forte deixa o pulo rápido como na vida real (~0,6 s no ar dentro da
// casa). As velocidades de pulo saem da altura desejada: v = sqrt(2·g·h).
const GRAVITY = 30;
const PLAYER_JUMP_HEIGHT = 1.5;
const PLAYER_JUMP_SPEED = Math.sqrt(2 * GRAVITY * PLAYER_JUMP_HEIGHT);
// Pulo do lobby fixo (~5 m de altura), independente do tamanho do cubo, para alcançar
// os cubinhos presos nas paredes (degraus de até ~3,6 m).
const LOBBY_JUMP_HEIGHT = 5.0;
const LOBBY_JUMP_SPEED = Math.sqrt(2 * GRAVITY * LOBBY_JUMP_HEIGHT);
const FIRST_PERSON_EYE_RATIO = 0.92;
const HIDER_FIRST_PERSON_FORWARD_OFFSET = 0.18;
// Procurador: olhos um pouco mais altos e mais à frente (as mãos e a pistola ficam
// mais visíveis e a câmera não fica "dentro" da cabeça).
const SEEKER_FIRST_PERSON_FORWARD_OFFSET = 1.5;
const SEEKER_FIRST_PERSON_EYE_RATIO = 1.0
const FIRST_PERSON_WALL_MARGIN = 0.25;   // distância mínima entre a câmera e a parede
let FLOOR_TOP = -0.2;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function getActorHeight(role) {
  if (role === 'seeker') return SEEKER_HEIGHT;
  return role === null && isLobbyEnvironmentActive() ? LOBBY_CUBE_SIZE : PLAYER_HEIGHT;
}

function getLocalActorHeight() {
  const poseHitbox = getLocalPoseHitbox();
  if (poseHitbox) return poseHitbox.height;
  return getActorHeight(state.currentState?.role);
}

function getActorCollisionHalfExtents(role) {
  if (role === null && isLobbyEnvironmentActive()) {
    return [LOBBY_CUBE_SIZE / 2, LOBBY_CUBE_SIZE / 2];
  }
  const halfWidth = PLAYER_COLLISION_HALF_WIDTH * (getActorHeight(role) / PLAYER_HEIGHT);
  return [halfWidth, halfWidth];
}

function getLocalActorHalfExtents() {
  const poseHitbox = getLocalPoseHitbox();
  if (poseHitbox) return [poseHitbox.halfX, poseHitbox.halfZ];
  return getActorCollisionHalfExtents(state.currentState?.role);
}

function setBanner(text, visible = true) {
  banner.textContent = text;
  banner.classList.toggle('visible', visible);
}

// aceita 0xRRGGBB ou '#RRGGBB' -> [r,g,b] em 0..1
function rgb(c) {
  const n = typeof c === 'string' ? parseInt(c.slice(1), 16) : c;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* ---------- Inicialização WebGL (estilo do professor) ---------- */
function initGL() {
  gl = getGL(canvas);
  if (!gl) return false;
  gl.getExtension('OES_element_index_uint');

  // Quantos ossos cabem nos uniforms do vertex shader desta placa (cada mat4 usa 4
  // vetores; ~24 ficam para as outras matrizes). Modelos com mais ossos que isso são
  // desenhados parados (pose Idle calculada na CPU).
  const vertexUniformVectors = gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS);
  maxShaderJoints = Math.max(1, Math.min(128, Math.floor((vertexUniformVectors - 24) / 4)));
  const vtxShSrc = `#define MAX_JOINTS ${maxShaderJoints}\n${document.getElementById('vertex-shader').text}`;
  const fragShSrc = document.getElementById('frag-shader').text;
  const vtxShader = createShader(gl, gl.VERTEX_SHADER, vtxShSrc);
  const fragShader = createShader(gl, gl.FRAGMENT_SHADER, fragShSrc);
  prog = createProgram(gl, vtxShader, fragShader);
  gl.useProgram(prog);

  gl.clearColor(0.62, 0.79, 0.91, 1);
  gl.enable(gl.DEPTH_TEST);   // necessário para 3D
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  ['model', 'view', 'proj', 'normalMat', 'tex', 'useTex', 'solidColor', 'uvScale',
    'materialAlpha',
    'unlit', 'shininess', 'viewPos', 'sunDir', 'sunColor', 'sunIndoor',
    'ambientSky', 'ambientIndoor', 'hemiStrength', 'lightWrap', 'specStrength',
    'lightFalloff', 'lightCount', 'fogColor', 'fogRange', 'useSkin', 'hologram', 'timeSec']
    .forEach((name) => { U[name] = gl.getUniformLocation(prog, name); });
  U.jointMats = gl.getUniformLocation(prog, 'jointMats[0]');
  skinAttribs.joints = gl.getAttribLocation(prog, 'joints');
  skinAttribs.weights = gl.getAttribLocation(prog, 'weights');
  ['lightPos', 'lightColor', 'lightBoxMin', 'lightBoxMax', 'lightRadius',
    'indoorMin', 'indoorMax'].forEach((name) => {
    U[name] = gl.getUniformLocation(prog, `${name}[0]`);
  });

  resize();
  return true;
}

function resize() {
  if (!gl) return;
  const dpr = Math.min(window.devicePixelRatio || 1, renderScale);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
  camera.aspect = window.innerWidth / window.innerHeight;
  projGL = toGL4(createPerspective(camera.fov, camera.aspect, camera.near, camera.far));
}

function isPOT(n) { return (n & (n - 1)) === 0; }

function nextPowerOfTwo(value) {
  return 2 ** Math.ceil(Math.log2(Math.max(1, value)));
}

// WebGL1 só repete (REPEAT) e gera mipmap em texturas com lados potência de 2:
// redimensiona as que não são (ex.: muro.jpg 960x640 -> 1024x1024).
function resizeToPowerOfTwo(img) {
  if (isPOT(img.width) && isPOT(img.height)) return img;
  const resized = document.createElement('canvas');
  resized.width = Math.min(MAX_TEXTURE_SIZE, nextPowerOfTwo(img.width));
  resized.height = Math.min(MAX_TEXTURE_SIZE, nextPowerOfTwo(img.height));
  const context = resized.getContext('2d');
  if (!context) return img;
  context.drawImage(img, 0, 0, resized.width, resized.height);
  return resized;
}

function createTexture(img) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  if (!img) {
    // fallback caso o arquivo não exista/carregue
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([170, 130, 90, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return t;
  }
  img = resizeToPowerOfTwo(img);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
  if (isPOT(img.width) && isPOT(img.height)) {
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  } else {
    // WebGL1: textura NPOT só aceita CLAMP e sem mipmap (sem repetição)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}

function createMesh(objText, options) {
  const parsed = parseOBJ(objText, options);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, parsed.data, gl.STATIC_DRAW);
  return { buffer, count: parsed.count };
}

function createGLTFTexture(img, sampler) {
  if (!img) throw new Error('Uma textura incorporada no GLB não pôde ser decodificada.');
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);

  const pot = isPOT(img.width) && isPOT(img.height);
  const requestedWrapS = sampler?.wrapS || 10497;
  const requestedWrapT = sampler?.wrapT || 10497;
  const wrap = (value) => value === 33071 ? gl.CLAMP_TO_EDGE
    : value === 33648 ? gl.MIRRORED_REPEAT : gl.REPEAT;
  const requestedMin = sampler?.minFilter || 9987;
  const mipmapped = requestedMin >= 9984 && requestedMin <= 9987;
  const minFilter = requestedMin === 9728 ? gl.NEAREST
    : requestedMin === 9729 ? gl.LINEAR
      : requestedMin === 9984 ? gl.NEAREST_MIPMAP_NEAREST
        : requestedMin === 9985 ? gl.LINEAR_MIPMAP_NEAREST
          : requestedMin === 9986 ? gl.NEAREST_MIPMAP_LINEAR
            : gl.LINEAR_MIPMAP_LINEAR;
  const magFilter = sampler?.magFilter === 9728 ? gl.NEAREST : gl.LINEAR;

  if (pot) {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap(requestedWrapS));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap(requestedWrapT));
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
  } else {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER,
      mipmapped ? gl.LINEAR : minFilter);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
  return texture;
}

function createGLBMesh(parsed, images) {
  const gltfTextures = [];
  const textureCache = new Map();
  parsed.parts.forEach((part) => {
    const textureIndex = parsed.materials[part.materialIndex]?.textureIndex;
    if (textureIndex === null || textureIndex === undefined || gltfTextures[textureIndex]) return;

    const texture = parsed.textures[textureIndex];
    const sampler = texture.sampler;
    const key = JSON.stringify([
      texture.source,
      sampler?.wrapS,
      sampler?.wrapT,
      sampler?.minFilter,
      sampler?.magFilter,
    ]);
    if (!textureCache.has(key)) {
      const image = texture.source === undefined ? null : images[texture.source];
      textureCache.set(key, createGLTFTexture(image, sampler));
    }
    gltfTextures[textureIndex] = textureCache.get(key);
  });
  const parts = parsed.parts.map((part) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, part.data, gl.STATIC_DRAW);

    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, part.indices, gl.STATIC_DRAW);

    // Ossos e pesos por vértice (só nos personagens animados).
    let skinBuffer = null;
    if (part.skin) {
      skinBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, skinBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, part.skin, gl.STATIC_DRAW);
    }

    const material = parsed.materials[part.materialIndex];
    return {
      name: part.name,
      buffer,
      indexBuffer,
      count: part.indices.length,
      color: material?.color?.slice(0, 3) || [1, 1, 1],
      alpha: material?.alphaMode === 'BLEND' ? material.color[3] : 1,
      blend: material?.alphaMode === 'BLEND',
      texture: material?.textureIndex === null || material?.textureIndex === undefined
        ? null : gltfTextures[material.textureIndex],
      bounds: part.bounds,
      skinBuffer,
    };
  }).sort((a, b) => Number(a.blend) - Number(b.blend));
  return { parts };
}

// Liga/desliga os atributos de osso/peso. Com eles desligados o shader recebe
// (0,0,0,1) e, como useSkin = 0, nem usa.
function bindSkinAttributes(part) {
  if (skinAttribs.joints < 0 || skinAttribs.weights < 0) return;
  if (part?.skinBuffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, part.skinBuffer);
    gl.enableVertexAttribArray(skinAttribs.joints);
    gl.vertexAttribPointer(skinAttribs.joints, 4, gl.FLOAT, false, 8 * 4, 0);
    gl.enableVertexAttribArray(skinAttribs.weights);
    gl.vertexAttribPointer(skinAttribs.weights, 4, gl.FLOAT, false, 8 * 4, 4 * 4);
    skinAttribs.enabled = true;
  } else if (skinAttribs.enabled) {
    gl.disableVertexAttribArray(skinAttribs.joints);
    gl.disableVertexAttribArray(skinAttribs.weights);
    skinAttribs.enabled = false;
  }
}

function bindMesh(mesh) {
  if (activeMesh === mesh) return;
  activeMesh = mesh;
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  if (mesh.indexBuffer) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
  const stride = 8 * 4;
  [['position', 3, 0], ['normal', 3, 3 * 4], ['texCoord', 2, 6 * 4]].forEach(([name, size, off]) => {
    const ptr = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(ptr);
    gl.vertexAttribPointer(ptr, size, gl.FLOAT, false, stride, off);
  });
}

function normalizeCharacterModel(parsed, targetHeight) {
  const bounds = parsed.parts.reduce((combined, part) => {
    for (let axis = 0; axis < 3; axis += 1) {
      combined.min[axis] = Math.min(combined.min[axis], part.bounds.min[axis]);
      combined.max[axis] = Math.max(combined.max[axis], part.bounds.max[axis]);
    }
    return combined;
  }, {
    min: [Infinity, Infinity, Infinity],
    max: [-Infinity, -Infinity, -Infinity],
  });
  const sourceHeight = bounds.max[1] - bounds.min[1];
  if (!Number.isFinite(sourceHeight) || sourceHeight <= 0) {
    throw new Error('O GLB do personagem não tem altura válida.');
  }

  const verticalScale = targetHeight / sourceHeight;
  const scale = [verticalScale * 0.85, verticalScale, verticalScale * 0.85];
  const center = bounds.min.map((value, axis) => (value + bounds.max[axis]) / 2);
  parsed.parts.forEach((part) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < part.data.length; i += 8) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = (part.data[i + axis] - center[axis]) * scale[axis];
        part.data[i + axis] = value;
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      }
      const normal = [
        part.data[i + 3] / scale[0],
        part.data[i + 4] / scale[1],
        part.data[i + 5] / scale[2],
      ];
      const normalLength = Math.hypot(...normal) || 1;
      part.data[i + 3] = normal[0] / normalLength;
      part.data[i + 4] = normal[1] / normalLength;
      part.data[i + 5] = normal[2] / normalLength;
    }
    part.bounds = { min, max };
  });
}

// Projeção "caixa": cada face usa as duas coordenadas do plano em que está, então a
// imagem repete ao longo do muro sem esticar, qualquer que seja o comprimento.
// Usada nos muros do terreno e nas paredes da casa.
function applyBoxTextureCoordinates(parsedHouse, includePart, tileSize) {
  parsedHouse.parts.forEach((part) => {
    if (!includePart(part.name)) return;
    const { data } = part;
    for (let i = 0; i < data.length; i += 8) {
      const x = data[i];
      const y = data[i + 1];
      const z = data[i + 2];
      const nx = Math.abs(data[i + 3]);
      const ny = Math.abs(data[i + 4]);
      const nz = Math.abs(data[i + 5]);
      let u;
      let v;
      if (ny >= nx && ny >= nz) {
        u = x; v = z;              // topo do muro
      } else if (nx >= nz) {
        u = z; v = y;              // face voltada para ±X
      } else {
        u = x; v = y;              // face voltada para ±Z
      }
      data[i + 6] = u / tileSize[0];
      data[i + 7] = v / tileSize[1];
    }
  });
}

// UV das telhas: u ao longo da cumeeira (Z) e v morro abaixo (X, com o sinal da
// inclinação da água), para as fileiras ficarem paralelas à cumeeira.
function applyRoofTextureCoordinates(parsedHouse) {
  parsedHouse.parts.forEach((part) => {
    if (!ROOF_PART_NAMES.has(part.name)) return;
    const { data } = part;
    let downhill = 0;
    for (let i = 0; i < data.length; i += 8) {
      if (data[i + 4] > 0.5) downhill += data[i + 3];   // normal da face de cima
    }
    const sign = downhill >= 0 ? 1 : -1;
    for (let i = 0; i < data.length; i += 8) {
      data[i + 6] = data[i + 2] / ROOF_TILE_SIZE;
      data[i + 7] = sign * data[i] / ROOF_TILE_SIZE;
    }
  });
}

function applyRoofTexture(mesh) {
  if (!textures.roofTiles) return;
  mesh.parts.forEach((part) => {
    if (!ROOF_PART_NAMES.has(part.name)) return;
    part.texture = textures.roofTiles;
    part.color = [1, 1, 1];
  });
}

function applyMuroTexture(mesh) {
  if (!textures.muro) return;
  mesh.parts.forEach((part) => {
    if (!MURO_PART_NAMES.has(part.name)) return;
    part.texture = textures.muro;
    part.color = [1, 1, 1];
  });
}

// As paredes vêm do GLB com materiais diferentes (cinza 0.8 no térreo, sem material =
// branco no andar de cima): todas recebem a mesma cor, multiplicada pelo reboco.
function isHouseWallPart(name) {
  return /^Parede-garagem/.test(name) || HOUSE_WALL_PART_NAMES.has(name);
}

function applyHouseWallColor(mesh) {
  mesh.parts.forEach((part) => {
    if (isHouseWallPart(part.name)) {
      part.color = HOUSE_WALL_COLOR.slice();
      part.texture = textures.wallPlaster || null;
    } else if (HOUSE_GLASS_PART_NAMES.has(part.name)) {
      part.color = HOUSE_GLASS_COLOR.slice();
      part.texture = null;
      part.alpha = HOUSE_GLASS_ALPHA;
      part.blend = true;
    }
  });
  // Partes translúcidas precisam ser desenhadas depois das opacas.
  mesh.parts.sort((a, b) => Number(a.blend) - Number(b.blend));
}

function configScene(
  cubeText,
  parsedHouse,
  houseImages,
  images,
  parsedSeeker,
  seekerImages,
  parsedFamily,
  familyImages,
  parsedLobby,
  lobbyImages,
  parsedDoor,
) {
  cubeMesh = createMesh(cubeText, { unitBox: true });
  // Imagens de TEXTURE_SRC têm prioridade; as procedurais só preenchem o que faltar.
  const procedural = createProceduralTextureImages();
  Object.keys(procedural).forEach((name) => { if (!images[name]) images[name] = procedural[name]; });
  Object.keys(images).forEach((name) => { textures[name] = createTexture(images[name]); });
  applyBoxTextureCoordinates(parsedHouse, (name) => MURO_PART_NAMES.has(name), MURO_TILE_SIZE);
  applyBoxTextureCoordinates(parsedHouse, isHouseWallPart, WALL_TILE_SIZE);
  applyRoofTextureCoordinates(parsedHouse);
  houseMesh = createGLBMesh(parsedHouse, houseImages);
  applyMuroTexture(houseMesh);
  applyRoofTexture(houseMesh);
  applyHouseWallColor(houseMesh);
  doorModel = createDoorModel(parsedDoor);
  lobbyMesh = createGLBMesh(parsedLobby, lobbyImages);
  seekerAnimModel = null;
  if (seekerSkeleton && seekerSkeleton.primitiveSkins.length === parsedSeeker.parts.length) {
    // Procurador animado; a pistola (filha da mão direita) vira skin rígida nesse osso.
    parsedSeeker.parts.forEach((part, index) => {
      part.skin = seekerSkeleton.primitiveSkins[index];
      part.rigidJoint = seekerSkeleton.primitiveRigidJoints[index];
    });
    const model = new AnimatedCharacterModel(seekerSkeleton, parsedSeeker.parts, {
      targetHeight: SEEKER_HEIGHT,
      standHalfWidth: getActorCollisionHalfExtents('seeker')[0],
    });
    if (seekerSkeleton.joints.length <= maxShaderJoints) seekerAnimModel = model;
    else bakeAnimatedPose(model, parsedSeeker.parts);
  } else {
    normalizeCharacterModel(parsedSeeker, SEEKER_HEIGHT);
  }
  seekerModelMesh = createGLBMesh(parsedSeeker, seekerImages);
  seekerViewModel = seekerAnimModel ? createSeekerViewModel(parsedSeeker) : null;
  familyModelMeshes = {};
  FAMILY.forEach((member) => {
    const parsed = parsedFamily[member];
    const skeleton = familySkeletons[member];
    familyAnimModels[member] = null;
    if (skeleton && skeleton.primitiveSkins.length === parsed.parts.length) {
      // Personagem animado: as posições ficam na pose de ligação e a normalização
      // (altura 1,21 m, centralizado) entra nas matrizes dos ossos, não nos vértices.
      parsed.parts.forEach((part, index) => {
        part.skin = skeleton.primitiveSkins[index];
        part.rigidJoint = skeleton.primitiveRigidJoints[index];
      });
      const model = new AnimatedCharacterModel(skeleton, parsed.parts);
      if (skeleton.joints.length <= maxShaderJoints) {
        familyAnimModels[member] = model;
      } else {
        console.warn(`${FAMILY_LABELS[member]}: ${skeleton.joints.length} ossos, a placa só aceita ${maxShaderJoints}; sem animação.`);
        bakeAnimatedPose(model, parsed.parts);
      }
    } else {
      normalizeCharacterModel(parsed, PLAYER_HEIGHT);
    }
    familyModelMeshes[member] = createGLBMesh(parsed, familyImages[member]);
  });
  gl.uniform1i(U.tex, 0);
}

// Plano B para placas com poucos uniforms: deforma a malha na pose Idle uma vez (CPU)
// e desenha como modelo estático.
function bakeAnimatedPose(model, parts) {
  const matrices = model.computeJointMatrices(
    model.samplePose('idle', 0),
    model.normalization,
    new Float32Array(model.skeleton.joints.length * 16),
  );
  parts.forEach((part) => {
    const { data, skin } = part;
    if (!skin) return;
    for (let v = 0; v < data.length / 8; v += 1) {
      const source = data.slice(v * 8, v * 8 + 6);
      const result = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < 4; k += 1) {
        const weight = skin[v * 8 + 4 + k];
        if (!weight) continue;
        const m = skin[v * 8 + k] * 16;
        for (let axis = 0; axis < 3; axis += 1) {
          result[axis] += weight * (matrices[m + axis] * source[0] + matrices[m + 4 + axis] * source[1]
            + matrices[m + 8 + axis] * source[2] + matrices[m + 12 + axis]);
          result[3 + axis] += weight * (matrices[m + axis] * source[3] + matrices[m + 4 + axis] * source[4]
            + matrices[m + 8 + axis] * source[5]);
        }
      }
      const normalLength = Math.hypot(result[3], result[4], result[5]) || 1;
      data.set([result[0], result[1], result[2],
        result[3] / normalLength, result[4] / normalLength, result[5] / normalLength], v * 8);
    }
    part.skin = null;
  });
}

/* ---------- Cena ---------- */
function makeBox(o) {
  return {
    min: [o.pos[0] - o.scale[0] / 2, o.pos[1] - o.scale[1] / 2, o.pos[2] - o.scale[2] / 2],
    max: [o.pos[0] + o.scale[0] / 2, o.pos[1] + o.scale[1] / 2, o.pos[2] + o.scale[2] / 2],
  };
}

function inflateBox(box, margin) {
  return {
    min: box.min.map((value) => value - margin),
    max: box.max.map((value) => value + margin),
  };
}

function createObject(pos, scale, color, extra) {
  return Object.assign({
    pos, scale, rotY: 0, rotX: 0, color: rgb(color), tex: null,
    uvScale: [1, 1], shininess: 32, unlit: false, visible: true, member: null,
  }, extra || {});
}

function buildLobbyEnvironment(parsedLobby) {
  const floor = parsedLobby.bounds.find((bounds) => bounds.name === 'Cube');
  const sphere = parsedLobby.bounds.find((bounds) => bounds.name === LOBBY_SPHERE_NAME);
  if (!floor || !sphere || !lobbyMesh) {
    throw new Error('O GLB do lobby precisa conter o piso Cube e a esfera Quadsphere.');
  }

  // Superfícies voltadas para cima do piso e da plataforma (inclui a cavidade). A
  // altura de referência do lobby (jumpHeight = 0) é a parte mais baixa delas.
  const floorTriangles = [];
  parsedLobby.parts.filter((part) => LOBBY_FLOOR_PARTS.has(part.name)).forEach((part) => {
    const { data, indices } = part;
    for (let index = 0; index + 2 < indices.length; index += 3) {
      const a = indices[index] * 8;
      const b = indices[index + 1] * 8;
      const c = indices[index + 2] * 8;
      if (!isSurfaceTriangle(data, a, b, c)
        || getTriangleNormalY(data, a, b, c) <= 0) continue;
      floorTriangles.push(
        data[a], data[a + 1], data[a + 2],
        data[b], data[b + 1], data[b + 2],
        data[c], data[c + 1], data[c + 2],
      );
    }
  });
  lobbyFloorTriangles = new Float32Array(floorTriangles);
  let lowestFloor = Infinity;
  for (let i = 1; i < lobbyFloorTriangles.length; i += 3) {
    lowestFloor = Math.min(lowestFloor, lobbyFloorTriangles[i]);
  }
  lobbyFloorTop = Number.isFinite(lowestFloor) ? lowestFloor : floor.max[1];
  lobbyMovementBounds = {
    minX: floor.min[0] + LOBBY_MOVEMENT_PADDING,
    maxX: floor.max[0] - LOBBY_MOVEMENT_PADDING,
    minZ: floor.min[2] + LOBBY_MOVEMENT_PADDING,
    maxZ: floor.max[2] - LOBBY_MOVEMENT_PADDING,
  };
  lobbySphereTarget = {
    center: sphere.min.map((value, axis) => (value + sphere.max[axis]) / 2),
    radius: Math.max(...sphere.max.map((value, axis) => value - sphere.min[axis])) / 2,
  };
  lobbySpherePart = lobbyMesh.parts.find((part) => part.name === LOBBY_SPHERE_NAME);
  lobbySphereBaseColor = lobbySpherePart?.color.slice() || null;
  // Tudo que não é o piso vira caixa de colisão (paredes, pilares, pedestal e os
  // cubinhos das paredes). Cube.001 fica abaixo do piso e é ignorado.
  lobbyCollisionBoxes.length = 0;
  lobbyCollisionBoxes.push(...parsedLobby.parts
    .filter((part) => !LOBBY_NON_COLLIDABLE.has(part.name)
      && part.bounds.max[1] > lobbyFloorTop + 0.01)
    .map(createLobbyCollisionBox));
  lobbyCameraBlockers.push(...lobbyCollisionBoxes
    .filter((box) => box.name !== LOBBY_SPHERE_NAME && box.name !== LOBBY_PEDESTAL_NAME));
  lobbyObjects.push(createObject([0, 0, 0], [1, 1, 1], '#ffffff', {
    mesh: lobbyMesh,
    shininess: 24,
  }));
}

function isCollisionTriangle(data, vertexA, vertexB, vertexC) {
  const abX = data[vertexB] - data[vertexA];
  const abY = data[vertexB + 1] - data[vertexA + 1];
  const abZ = data[vertexB + 2] - data[vertexA + 2];
  const acX = data[vertexC] - data[vertexA];
  const acY = data[vertexC + 1] - data[vertexA + 1];
  const acZ = data[vertexC + 2] - data[vertexA + 2];
  const normalX = abY * acZ - abZ * acY;
  const normalY = abZ * acX - abX * acZ;
  const normalZ = abX * acY - abY * acX;
  const normalLength = Math.hypot(normalX, normalY, normalZ);
  return normalLength >= 1e-8
    && Math.abs(normalY) / normalLength <= SURFACE_NORMAL_Y_THRESHOLD;
}

function isSurfaceTriangle(data, vertexA, vertexB, vertexC) {
  const abX = data[vertexB] - data[vertexA];
  const abY = data[vertexB + 1] - data[vertexA + 1];
  const abZ = data[vertexB + 2] - data[vertexA + 2];
  const acX = data[vertexC] - data[vertexA];
  const acY = data[vertexC + 1] - data[vertexA + 1];
  const acZ = data[vertexC + 2] - data[vertexA + 2];
  const normalX = abY * acZ - abZ * acY;
  const normalY = abZ * acX - abX * acZ;
  const normalZ = abX * acY - abY * acX;
  const normalLength = Math.hypot(normalX, normalY, normalZ);
  return normalLength >= 1e-8
    && Math.abs(normalY) / normalLength > SURFACE_NORMAL_Y_THRESHOLD;
}

function getTriangleNormalY(data, vertexA, vertexB, vertexC) {
  const abX = data[vertexB] - data[vertexA];
  const abY = data[vertexB + 1] - data[vertexA + 1];
  const abZ = data[vertexB + 2] - data[vertexA + 2];
  const acX = data[vertexC] - data[vertexA];
  const acZ = data[vertexC + 2] - data[vertexA + 2];
  return abZ * acX - abX * acZ;
}

function triangleOverlapsBox(triangles, triangleIndex, centerX, centerZ, halfX, halfZ) {
  const offset = triangleIndex * 9;
  const ax = triangles[offset];
  const ay = triangles[offset + 1];
  const az = triangles[offset + 2];
  const bx = triangles[offset + 3];
  const bz = triangles[offset + 5];
  const cx = triangles[offset + 6];
  const cz = triangles[offset + 8];
  const separated = (axisX, axisZ) => {
    const projectionA = ax * axisX + az * axisZ;
    const projectionB = bx * axisX + bz * axisZ;
    const projectionC = cx * axisX + cz * axisZ;
    const minProjection = Math.min(projectionA, projectionB, projectionC);
    const maxProjection = Math.max(projectionA, projectionB, projectionC);
    const centerProjection = centerX * axisX + centerZ * axisZ;
    const radius = halfX * Math.abs(axisX) + halfZ * Math.abs(axisZ);
    return minProjection > centerProjection + radius
      || maxProjection < centerProjection - radius;
  };
  return !separated(1, 0)
    && !separated(0, 1)
    && !separated(-(bz - az), bx - ax)
    && !separated(-(cz - bz), cx - bx)
    && !separated(-(az - cz), ax - cx);
}

function indexTriangle(grid, triangles, triangleIndex, cellSize) {
  const offset = triangleIndex * 9;
  const minX = Math.floor(Math.min(
    triangles[offset], triangles[offset + 3], triangles[offset + 6],
  ) / cellSize);
  const maxX = Math.floor(Math.max(
    triangles[offset], triangles[offset + 3], triangles[offset + 6],
  ) / cellSize);
  const minZ = Math.floor(Math.min(
    triangles[offset + 2], triangles[offset + 5], triangles[offset + 8],
  ) / cellSize);
  const maxZ = Math.floor(Math.max(
    triangles[offset + 2], triangles[offset + 5], triangles[offset + 8],
  ) / cellSize);
  const minHeightCell = Math.floor(Math.min(
    triangles[offset + 1], triangles[offset + 4], triangles[offset + 7],
  ) / SUPPORT_HEIGHT_CELL_SIZE);
  const maxHeightCell = Math.floor(Math.max(
    triangles[offset + 1], triangles[offset + 4], triangles[offset + 7],
  ) / SUPPORT_HEIGHT_CELL_SIZE);

  for (let cellX = minX; cellX <= maxX; cellX += 1) {
    for (let cellZ = minZ; cellZ <= maxZ; cellZ += 1) {
      const centerX = (cellX + 0.5) * cellSize;
      const centerZ = (cellZ + 0.5) * cellSize;
      if (!triangleOverlapsBox(
        triangles, triangleIndex, centerX, centerZ,
        cellSize / 2, cellSize / 2,
      )) continue;
      for (let heightCell = minHeightCell; heightCell <= maxHeightCell; heightCell += 1) {
        const key = `${cellX},${cellZ},${heightCell}`;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(triangleIndex);
      }
    }
  }
}

function buildDenseSupportGrid() {
  supportFineGrid.clear();
  for (const [coarseKey, triangleIndices] of supportGrid) {
    if (triangleIndices.length <= DENSE_SUPPORT_CELL_THRESHOLD) continue;

    const [cellX, cellZ] = coarseKey.split(',').map(Number);
    const minCellX = cellX * SUPPORT_FINE_CELLS_PER_COARSE;
    const maxCellX = minCellX + SUPPORT_FINE_CELLS_PER_COARSE - 1;
    const minCellZ = cellZ * SUPPORT_FINE_CELLS_PER_COARSE;
    const maxCellZ = minCellZ + SUPPORT_FINE_CELLS_PER_COARSE - 1;

    triangleIndices.forEach((triangleIndex) => {
      const offset = triangleIndex * 9;
      const minX = Math.floor(Math.min(
        supportTriangles[offset], supportTriangles[offset + 3], supportTriangles[offset + 6],
      ) / SUPPORT_FINE_CELL_SIZE);
      const maxX = Math.floor(Math.max(
        supportTriangles[offset], supportTriangles[offset + 3], supportTriangles[offset + 6],
      ) / SUPPORT_FINE_CELL_SIZE);
      const minZ = Math.floor(Math.min(
        supportTriangles[offset + 2], supportTriangles[offset + 5], supportTriangles[offset + 8],
      ) / SUPPORT_FINE_CELL_SIZE);
      const maxZ = Math.floor(Math.max(
        supportTriangles[offset + 2], supportTriangles[offset + 5], supportTriangles[offset + 8],
      ) / SUPPORT_FINE_CELL_SIZE);

      for (let fineX = Math.max(minCellX, minX);
        fineX <= Math.min(maxCellX, maxX); fineX += 1) {
        for (let fineZ = Math.max(minCellZ, minZ);
          fineZ <= Math.min(maxCellZ, maxZ); fineZ += 1) {
          const centerX = (fineX + 0.5) * SUPPORT_FINE_CELL_SIZE;
          const centerZ = (fineZ + 0.5) * SUPPORT_FINE_CELL_SIZE;
          if (!triangleOverlapsBox(
            supportTriangles,
            triangleIndex,
            centerX,
            centerZ,
            SUPPORT_FINE_CELL_SIZE / 2,
            SUPPORT_FINE_CELL_SIZE / 2,
          )) continue;
          let fineCells = supportFineGrid.get(coarseKey);
          if (!fineCells) {
            fineCells = new Array(SUPPORT_FINE_CELLS_PER_COARSE ** 2);
            supportFineGrid.set(coarseKey, fineCells);
          }
          const localX = fineX - minCellX;
          const localZ = fineZ - minCellZ;
          const fineIndex = localZ * SUPPORT_FINE_CELLS_PER_COARSE + localX;
          if (!fineCells[fineIndex]) fineCells[fineIndex] = [];
          fineCells[fineIndex].push(triangleIndex);
        }
      }
    });
    supportGrid.delete(coarseKey);
  }
}

function getSupportTrianglesAt(x, z, heightCell) {
  const cellX = Math.floor(x / SUPPORT_CELL_SIZE);
  const cellZ = Math.floor(z / SUPPORT_CELL_SIZE);
  const coarseKey = `${cellX},${cellZ},${heightCell}`;
  const fineCells = supportFineGrid.get(coarseKey);
  if (!fineCells) return supportGrid.get(coarseKey) || [];
  const fineX = Math.floor(x / SUPPORT_FINE_CELL_SIZE);
  const fineZ = Math.floor(z / SUPPORT_FINE_CELL_SIZE);
  const localX = fineX - cellX * SUPPORT_FINE_CELLS_PER_COARSE;
  const localZ = fineZ - cellZ * SUPPORT_FINE_CELLS_PER_COARSE;
  const fineIndex = localZ * SUPPORT_FINE_CELLS_PER_COARSE + localX;
  return fineCells[fineIndex] || [];
}

// Alturas mínima e máxima do triângulo dentro do quadrado [x0,x1] x [z0,z1] do plano XZ:
// recorta o triângulo pelos quatro lados do quadrado (Sutherland-Hodgman), levando a
// altura junto. Funciona também para triângulos verticais (que viram um segmento em XZ).
// Retorna null se não sobrar nada (o chamador então usa a faixa inteira).
function triangleHeightRangeInCell(aX, aY, aZ, bX, bY, bZ, cX, cY, cZ, x0, x1, z0, z1) {
  const epsilon = 1e-6;
  let polygon = [[aX, aY, aZ], [bX, bY, bZ], [cX, cY, cZ]];
  const clip = (axis, limit, keepGreater) => {
    const inside = (point) => (keepGreater
      ? point[axis] >= limit - epsilon : point[axis] <= limit + epsilon);
    const result = [];
    for (let i = 0; i < polygon.length; i += 1) {
      const current = polygon[i];
      const previous = polygon[(i + polygon.length - 1) % polygon.length];
      const currentInside = inside(current);
      const previousInside = inside(previous);
      if (currentInside !== previousInside) {
        const t = (limit - previous[axis]) / (current[axis] - previous[axis]);
        result.push(previous.map((value, k) => value + (current[k] - value) * t));
      }
      if (currentInside) result.push(current);
    }
    polygon = result;
  };
  clip(0, x0, true);
  if (polygon.length) clip(0, x1, false);
  if (polygon.length) clip(2, z0, true);
  if (polygon.length) clip(2, z1, false);
  if (!polygon.length) return null;
  let minY = Infinity;
  let maxY = -Infinity;
  polygon.forEach((point) => {
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
  });
  return [minY, maxY];
}

function triangleOverlapsCell(aX, aZ, bX, bZ, cX, cZ, centerX, centerZ, halfSize) {
  const separated = (axisX, axisZ) => {
    const projectionA = aX * axisX + aZ * axisZ;
    const projectionB = bX * axisX + bZ * axisZ;
    const projectionC = cX * axisX + cZ * axisZ;
    const centerProjection = centerX * axisX + centerZ * axisZ;
    const radius = halfSize * (Math.abs(axisX) + Math.abs(axisZ));
    return Math.min(projectionA, projectionB, projectionC) > centerProjection + radius
      || Math.max(projectionA, projectionB, projectionC) < centerProjection - radius;
  };
  return !separated(1, 0)
    && !separated(0, 1)
    && !separated(-(bZ - aZ), bX - aX)
    && !separated(-(cZ - bZ), cX - bX)
    && !separated(-(aZ - cZ), aX - cX);
}

function indexCollisionTriangle(data, vertexA, vertexB, vertexC) {
  const aX = data[vertexA];
  const aY = data[vertexA + 1];
  const aZ = data[vertexA + 2];
  const bX = data[vertexB];
  const bY = data[vertexB + 1];
  const bZ = data[vertexB + 2];
  const cX = data[vertexC];
  const cY = data[vertexC + 1];
  const cZ = data[vertexC + 2];
  const minX = Math.floor(Math.min(aX, bX, cX) / COLLISION_CELL_SIZE);
  const maxX = Math.floor(Math.max(aX, bX, cX) / COLLISION_CELL_SIZE);
  const minZ = Math.floor(Math.min(aZ, bZ, cZ) / COLLISION_CELL_SIZE);
  const maxZ = Math.floor(Math.max(aZ, bZ, cZ) / COLLISION_CELL_SIZE);
  const minHeightCell = Math.floor(
    Math.min(aY, bY, cY) / COLLISION_HEIGHT_CELL_SIZE,
  );
  const maxHeightCell = Math.floor(
    Math.max(aY, bY, cY) / COLLISION_HEIGHT_CELL_SIZE,
  );

  // Triângulo inclinado que atravessa várias alturas: em cada coluna marca só as alturas
  // por onde ele realmente passa (recorte do triângulo pelo quadrado da coluna). Sem
  // isso, cada galho da árvore de Natal enchia a coluna do chão até o topo e a árvore
  // virava um bloco sólido, maior que o desenho, segurando tiros e câmera.
  const clipHeights = maxHeightCell - minHeightCell > 1;

  for (let cellX = minX; cellX <= maxX; cellX += 1) {
    for (let cellZ = minZ; cellZ <= maxZ; cellZ += 1) {
      const centerX = (cellX + 0.5) * COLLISION_CELL_SIZE;
      const centerZ = (cellZ + 0.5) * COLLISION_CELL_SIZE;
      if (!triangleOverlapsCell(
        aX, aZ, bX, bZ, cX, cZ,
        centerX, centerZ, COLLISION_CELL_SIZE / 2,
      )) continue;
      let cellMinHeight = minHeightCell;
      let cellMaxHeight = maxHeightCell;
      if (clipHeights) {
        const range = triangleHeightRangeInCell(
          aX, aY, aZ, bX, bY, bZ, cX, cY, cZ,
          cellX * COLLISION_CELL_SIZE, (cellX + 1) * COLLISION_CELL_SIZE,
          cellZ * COLLISION_CELL_SIZE, (cellZ + 1) * COLLISION_CELL_SIZE,
        );
        if (range) {
          cellMinHeight = Math.max(minHeightCell,
            Math.floor(range[0] / COLLISION_HEIGHT_CELL_SIZE));
          cellMaxHeight = Math.min(maxHeightCell,
            Math.floor(range[1] / COLLISION_HEIGHT_CELL_SIZE));
        }
      }
      const key = `${cellX},${cellZ}`;
      let occupiedHeights = collisionGrid.get(key);
      if (!occupiedHeights) {
        occupiedHeights = new Uint8Array(
          collisionMaxHeightCell - collisionMinHeightCell + 1,
        );
        collisionGrid.set(key, occupiedHeights);
      }
      for (let heightCell = cellMinHeight; heightCell <= cellMaxHeight; heightCell += 1) {
        occupiedHeights[heightCell - collisionMinHeightCell] = 1;
      }
    }
  }
}

function buildCollisionGrid(parts) {
  collisionGrid.clear();
  supportGrid.clear();
  let supportTriangleCount = 0;
  collisionMinHeightCell = Infinity;
  collisionMaxHeightCell = -Infinity;
  supportMinHeightCell = Infinity;
  supportMaxHeightCell = -Infinity;
  parts.forEach(({ data, indices, name }) => {
    if (NON_COLLIDABLE_HOUSE_PARTS.has(name)) return;
    for (let index = 0; index + 2 < indices.length; index += 3) {
      const vertexA = indices[index] * 8;
      const vertexB = indices[index + 1] * 8;
      const vertexC = indices[index + 2] * 8;
      if (isCollisionTriangle(data, vertexA, vertexB, vertexC)) {
        collisionMinHeightCell = Math.min(
          collisionMinHeightCell,
          Math.floor(Math.min(data[vertexA + 1], data[vertexB + 1], data[vertexC + 1])
            / COLLISION_HEIGHT_CELL_SIZE),
        );
        collisionMaxHeightCell = Math.max(
          collisionMaxHeightCell,
          Math.floor(Math.max(data[vertexA + 1], data[vertexB + 1], data[vertexC + 1])
            / COLLISION_HEIGHT_CELL_SIZE),
        );
      } else if (isSurfaceTriangle(data, vertexA, vertexB, vertexC)) {
        supportTriangleCount += 1;
        supportMinHeightCell = Math.min(
          supportMinHeightCell,
          Math.floor(Math.min(data[vertexA + 1], data[vertexB + 1], data[vertexC + 1])
            / SUPPORT_HEIGHT_CELL_SIZE),
        );
        supportMaxHeightCell = Math.max(
          supportMaxHeightCell,
          Math.floor(Math.max(data[vertexA + 1], data[vertexB + 1], data[vertexC + 1])
            / SUPPORT_HEIGHT_CELL_SIZE),
        );
      }
    }
  });

  supportTriangles = new Float32Array(supportTriangleCount * 9);
  supportTriangleFacing = new Int8Array(supportTriangleCount);
  let nextSupportTriangle = 0;
  parts.forEach((part) => {
    if (NON_COLLIDABLE_HOUSE_PARTS.has(part.name)) return;
    const { data, indices } = part;
    for (let index = 0; index + 2 < indices.length; index += 3) {
      const vertexA = indices[index] * 8;
      const vertexB = indices[index + 1] * 8;
      const vertexC = indices[index + 2] * 8;
      const isWall = isCollisionTriangle(data, vertexA, vertexB, vertexC);
      const aX = data[vertexA];
      const aY = data[vertexA + 1];
      const aZ = data[vertexA + 2];
      const bX = data[vertexB];
      const bY = data[vertexB + 1];
      const bZ = data[vertexB + 2];
      const cX = data[vertexC];
      const cY = data[vertexC + 1];
      const cZ = data[vertexC + 2];
      if (isWall) {
        indexCollisionTriangle(data, vertexA, vertexB, vertexC);
      } else if (isSurfaceTriangle(data, vertexA, vertexB, vertexC)) {
        const triangleIndex = nextSupportTriangle;
        const offset = triangleIndex * 9;
        supportTriangleFacing[triangleIndex] = Math.sign(
          getTriangleNormalY(data, vertexA, vertexB, vertexC),
        );
        supportTriangles[offset] = aX;
        supportTriangles[offset + 1] = aY;
        supportTriangles[offset + 2] = aZ;
        supportTriangles[offset + 3] = bX;
        supportTriangles[offset + 4] = bY;
        supportTriangles[offset + 5] = bZ;
        supportTriangles[offset + 6] = cX;
        supportTriangles[offset + 7] = cY;
        supportTriangles[offset + 8] = cZ;
        nextSupportTriangle += 1;
        indexTriangle(supportGrid, supportTriangles, triangleIndex, SUPPORT_CELL_SIZE);
      }
    }
  });
  buildDenseSupportGrid();
}

function getSurfaceHeight(
  x,
  z,
  minY = -Infinity,
  maxY = Infinity,
  highest = true,
  facing = 0,
) {
  const minHeightCell = Math.max(
    supportMinHeightCell,
    Number.isFinite(minY)
      ? Math.floor(minY / SUPPORT_HEIGHT_CELL_SIZE) : supportMinHeightCell,
  );
  const maxHeightCell = Math.min(
    supportMaxHeightCell,
    Number.isFinite(maxY)
      ? Math.floor(maxY / SUPPORT_HEIGHT_CELL_SIZE) : supportMaxHeightCell,
  );
  if (minHeightCell > maxHeightCell) return highest ? -Infinity : Infinity;
  let selectedHeight = highest ? -Infinity : Infinity;
  const checkedTriangles = new Set();

  for (let heightCell = minHeightCell; heightCell <= maxHeightCell; heightCell += 1) {
    const triangles = getSupportTrianglesAt(x, z, heightCell);
    triangles.forEach((triangleIndex) => {
      if (checkedTriangles.has(triangleIndex)) return;
      checkedTriangles.add(triangleIndex);
      if (facing !== 0 && supportTriangleFacing[triangleIndex] !== facing) return;
      const offset = triangleIndex * 9;
      const ax = supportTriangles[offset];
      const az = supportTriangles[offset + 2];
      const bx = supportTriangles[offset + 3];
      const bz = supportTriangles[offset + 5];
      const cx = supportTriangles[offset + 6];
      const cz = supportTriangles[offset + 8];
      const denominator = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(denominator) < 1e-8) return;

      const weightA = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / denominator;
      const weightB = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / denominator;
      const weightC = 1 - weightA - weightB;
      if (weightA < -1e-5 || weightB < -1e-5 || weightC < -1e-5) return;

      const height = weightA * supportTriangles[offset + 1]
        + weightB * supportTriangles[offset + 4]
        + weightC * supportTriangles[offset + 7];
      if (height < minY || height > maxY) return;
      selectedHeight = highest
        ? Math.max(selectedHeight, height)
        : Math.min(selectedHeight, height);
    });
  }
  return selectedHeight;
}

function getActorFootprintSurfaceHeight(x, z, minY, maxY, highest, facing = 0) {
  let selectedHeight = highest ? -Infinity : Infinity;
  const [halfX, halfZ] = getLocalActorHalfExtents();
  [-halfX, 0, halfX].forEach((offsetX) => {
    [-halfZ, 0, halfZ].forEach((offsetZ) => {
      const surfaceHeight = getSurfaceHeight(
        x + offsetX,
        z + offsetZ,
        minY,
        maxY,
        highest,
        facing,
      );
      selectedHeight = highest
        ? Math.max(selectedHeight, surfaceHeight)
        : Math.min(selectedHeight, surfaceHeight);
    });
  });
  return selectedHeight;
}

function buildHouse(parsedHouse, parsedLobby) {
  const objects = parsedHouse.bounds;
  if (!objects.length) throw new Error('O GLB da casa não contém malhas com vértices.');

  const floor = objects.reduce((largest, object) => {
    const area = (object.max[0] - object.min[0]) * (object.max[2] - object.min[2]);
    const largestArea = (largest.max[0] - largest.min[0]) * (largest.max[2] - largest.min[2]);
    return area > largestArea ? object : largest;
  });
  FLOOR_TOP = floor.max[1];
  worldBounds.minX = floor.min[0];
  worldBounds.maxX = floor.max[0];
  worldBounds.minZ = floor.min[2];
  worldBounds.maxZ = floor.max[2];

  buildCollisionGrid(parsedHouse.parts);

  // Pisos antes da casa: as partes translúcidas (vidro dos boxes) não gravam
  // profundidade e precisam ser desenhadas por último para aparecer sobre o chão.
  buildHouseFloors();
  buildGarden();
  staticObjects.push(createObject([0, 0, 0], [1, 1, 1], 0xc8c4bd, {
    mesh: houseMesh, shininess: 16,
  }));

  buildRoomLamps();
  buildDoors();
  buildLobbySpinner();
  buildLobbyEnvironment(parsedLobby);
}

// Uma malha por textura de piso, com dois triângulos voltados para cima por retângulo.
// UV = posição no mundo / tamanho do ladrilho: o desenho continua de um retângulo para
// o outro. São só visuais: a colisão continua usando o chão do GLB logo abaixo.
function buildHouseFloors() {
  const byTexture = new Map();
  HOUSE_FLOOR_ZONES.forEach((zone) => {
    if (!byTexture.has(zone.texture)) byTexture.set(zone.texture, []);
    byTexture.get(zone.texture).push(zone);
  });
  byTexture.forEach((zones, textureName) => {
    if (!textures[textureName]) return;
    const tile = FLOOR_TILE_SIZE[textureName];
    const data = new Float32Array(zones.length * 6 * 8);
    let offset = 0;
    zones.forEach(({ floorY, layer, rect: [x0, x1, z0, z1] }) => {
      const y = floorY + FLOOR_LAYER_OFFSET[layer];
      [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]].forEach(([x, z]) => {
        data.set([x, y, z, 0, 1, 0, x / tile, -z / tile], offset);
        offset += 8;
      });
    });
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    staticObjects.push(createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
      mesh: { buffer, count: zones.length * 6 },
      tex: textureName,
      shininess: textureName === 'floorTile' ? 48 : 20,
    }));
  });
}

// Grama: retângulos voltados para cima com UV pela posição no mundo (a textura
// continua sem emenda de um retângulo para o outro). Só visual: a colisão usa o chão do GLB.
function buildGarden() {
  if (!textures.grass) return;
  const y = FLOOR_TOP + GARDEN_LAYER_OFFSET;
  const data = new Float32Array(GARDEN_ZONES.length * 6 * 8);
  let offset = 0;
  GARDEN_ZONES.forEach(([x0, x1, z0, z1]) => {
    [[x0, z1], [x1, z1], [x1, z0], [x0, z1], [x1, z0], [x0, z0]].forEach(([x, z]) => {
      data.set([x, y, z, 0, 1, 0, x / GARDEN_TILE_SIZE, -z / GARDEN_TILE_SIZE], offset);
      offset += 8;
    });
  });
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  staticObjects.push(createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
    mesh: { buffer, count: GARDEN_ZONES.length * 6 },
    tex: 'grass',
    shininess: 6,
  }));
}

// Luminária pendente de cada cômodo: fio até o teto, cúpula e lâmpada acesa (sem
// iluminação, para parecer emitir luz). A luz do shader sai logo abaixo da lâmpada.
function buildRoomLamps() {
  LIGHTING_PROFILES.house.lights.forEach(({ lamp }) => {
    if (!lamp) return;
    const [x, bulbY, z] = lamp.pos;
    const shadeTop = bulbY + 0.26;
    const cordLength = Math.max(0.05, lamp.ceiling - shadeTop);
    staticObjects.push(
      createObject([x, shadeTop + cordLength / 2, z], [0.035, cordLength, 0.035], 0x2b2620),
      createObject([x, bulbY + 0.13, z], [0.6, 0.26, 0.6], 0xeedcb8, { shininess: 8 }),
      createObject([x, bulbY - 0.03, z], [0.22, 0.16, 0.22], 0xffe7b0, { unlit: true }),
    );
  });
}

function createCube(color, member = null, size = 1.1) {
  return createObject([0, 0, 0], [size, size, size], color, { member });
}

function createActorMesh(role) {
  if (role === 'seeker') {
    return createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
      mesh: seekerModelMesh,
      animator: seekerAnimModel ? new CharacterAnimator(seekerAnimModel) : null,
      actorRole: role,
      modelYawOffset: SEEKER_MODEL_YAW_OFFSET,
    });
  }
  const size = role === null ? LOBBY_CUBE_SIZE : PLAYER_HEIGHT;
  return Object.assign(createCube('#c084fc', null, size), { actorRole: role });
}

function createFamilyCharacterMesh(member) {
  const mesh = familyModelMeshes[member];
  if (!mesh) throw new Error(`Modelo da personagem ${FAMILY_LABELS[member]} não carregado.`);
  return createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
    mesh,
    member,
    animator: familyAnimModels[member] ? new CharacterAnimator(familyAnimModels[member]) : null,
  });
}

/* ---------- Primeira pessoa do procurador: mãos e pistola ----------
   Só os triângulos do antebraço e da mão direitos e a pistola do sequestrador.glb,
   com a mesma animação do corpo, presos à câmera: M = Câmera · T(posição na tela + recuo) ·
   Rx(recuo) · Ry(giro do modelo + mira) · T(-pistola). São desenhados por último, com o
   depth buffer limpo, para não atravessarem paredes quando o procurador encosta nelas. */
// Só o braço direito (o da pistola): o antebraço esquerdo, de apoio, aponta para a
// câmera na pose Idle e mostraria o corte da manga por dentro.
const VIEWMODEL_JOINT_PATTERN = /^right(forearm|hand)/;
const VIEWMODEL_SCREEN_OFFSET = [0.17, -0.2, -0.62];   // pistola: direita, baixo, frente (câmera)
const VIEWMODEL_ANCHOR_FOLLOW = 0.75;
const VIEWMODEL_AIM_INWARD = 0.06;      // rad: cano levemente virado para o centro da tela   // quanto do balanço das mãos na animação é cancelado
const RECOIL_RISE_SECONDS = 0.035;
const RECOIL_RETURN_SECONDS = 0.12;
const RECOIL_KICK_BACK = 0.09;
const RECOIL_KICK_UP = 0.025;
const RECOIL_PITCH = 0.3;               // rad: o cano sobe no disparo
let seekerViewModel = null;
let recoilStartedAt = -Infinity;
let shotAudioContext = null;

function createSeekerViewModel(parsedSeeker) {
  const skeleton = seekerAnimModel.skeleton;
  const allowedJoints = new Set();
  skeleton.joints.forEach((node, index) => {
    if (VIEWMODEL_JOINT_PATTERN.test(skeleton.names[node])) allowedJoints.add(index);
  });
  let anchorBind = null;
  let anchorJoint = -1;
  let barrelBind = null;
  const parts = [];
  seekerModelMesh.parts.forEach((meshPart) => {
    const source = parsedSeeker.parts.find((part) => part.name === meshPart.name);
    if (!source?.skin) return;
    let indices = source.indices;
    if (source.rigidJoint >= 0) {
      // A pistola inteira; o centro dela é o ponto preso na tela.
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < source.data.length; v += 8) {
        for (let axis = 0; axis < 3; axis += 1) {
          min[axis] = Math.min(min[axis], source.data[v + axis]);
          max[axis] = Math.max(max[axis], source.data[v + axis]);
        }
      }
      anchorBind = min.map((value, axis) => (value + max[axis]) / 2);
      anchorJoint = source.rigidJoint;
      // Cano = eixo mais comprido da pistola; o sinal (para onde fica a boca) vem da
      // distribuição dos vértices (o cabo e o ferrolho concentram mais perto da boca).
      const sizes = max.map((value, axis) => value - min[axis]);
      const axis = sizes.indexOf(Math.max(...sizes));
      let sum = 0;
      for (let v = 0; v < source.data.length; v += 8) sum += source.data[v + axis];
      const centroid = sum / (source.data.length / 8);
      barrelBind = [0, 0, 0];
      barrelBind[axis] = centroid < anchorBind[axis] ? -1 : 1;
    } else {
      // Triângulos cujos três vértices têm como osso principal o antebraço/mão/dedos.
      const kept = [];
      const dominant = (vertex) => allowedJoints.has(source.skin[vertex * 8]);
      for (let t = 0; t < indices.length; t += 3) {
        if (dominant(indices[t]) && dominant(indices[t + 1]) && dominant(indices[t + 2])) {
          kept.push(indices[t], indices[t + 1], indices[t + 2]);
        }
      }
      indices = new Uint32Array(kept);
    }
    if (!indices.length) return;
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    parts.push({ ...meshPart, indexBuffer, count: indices.length });
  });
  if (!anchorBind || !parts.length) return null;
  const animator = new CharacterAnimator(seekerAnimModel);
  const viewModel = {
    obj: createObject([0, 0, 0], [1, 1, 1], 0xffffff, { mesh: { parts }, animator, shininess: 24 }),
    animator,
    anchorBind,
    anchorJoint,
    idleAnchor: null,
    aimYaw: 0,
  };
  viewModel.idleAnchor = getViewModelAnchor(viewModel);
  // Giro que deixa o cano (na pose Idle) apontando para dentro da tela (-Z da câmera).
  const m = animator.jointMatrices.subarray(anchorJoint * 16, anchorJoint * 16 + 16);
  const bx = m[0] * barrelBind[0] + m[4] * barrelBind[1] + m[8] * barrelBind[2];
  const bz = m[2] * barrelBind[0] + m[6] * barrelBind[1] + m[10] * barrelBind[2];
  const c = Math.cos(SEEKER_MODEL_YAW_OFFSET);
  const sn = Math.sin(SEEKER_MODEL_YAW_OFFSET);
  const cameraX = c * bx + sn * bz;          // depois de Ry(giro do modelo)
  const cameraZ = -sn * bx + c * bz;
  viewModel.aimYaw = Math.PI - Math.atan2(cameraX, cameraZ) + VIEWMODEL_AIM_INWARD;
  viewModel.obj.visible = false;
  return viewModel;
}

// Centro da pistola no espaço do modelo, na pose atual do animador.
function getViewModelAnchor(viewModel) {
  const m = viewModel.animator.jointMatrices.subarray(viewModel.anchorJoint * 16, viewModel.anchorJoint * 16 + 16);
  const [x, y, z] = viewModel.anchorBind;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function updateSeekerViewModel(deltaTime, localState) {
  if (!seekerViewModel) return;
  // Rastejando, as mãos ficam no chão: a primeira pessoa mostra só o cenário.
  const visible = isLocalSeekerActive() && getLocalPose() !== 'lying';
  seekerViewModel.obj.visible = visible;
  if (!visible) return;
  seekerViewModel.animator.setState(['run', 'back', 'left', 'right', 'jump'].includes(localState) ? localState : 'idle');
  seekerViewModel.animator.update(deltaTime);
}

function getRecoilAmount() {
  const elapsed = (performance.now() - recoilStartedAt) / 1000;
  if (elapsed < 0) return 0;
  if (elapsed < RECOIL_RISE_SECONDS) return elapsed / RECOIL_RISE_SECONDS;
  const amount = Math.exp(-(elapsed - RECOIL_RISE_SECONDS) / RECOIL_RETURN_SECONDS);
  return amount < 0.002 ? 0 : amount;
}

function drawSeekerViewModel() {
  if (!seekerViewModel?.obj.visible) return;
  const f = camLook;
  let r = [-f[2], 0, f[0]];                       // f × (0, 1, 0)
  const rLength = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rLength, 0, r[2] / rLength];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const p = camera.pos;
  const cameraWorld = math.matrix([
    [r[0], u[0], -f[0], p[0]],
    [r[1], u[1], -f[1], p[1]],
    [r[2], u[2], -f[2], p[2]],
    [0, 0, 0, 1],
  ]);
  const current = getViewModelAnchor(seekerViewModel);
  const idle = seekerViewModel.idleAnchor;
  const anchor = current.map((value, axis) => idle[axis] + (value - idle[axis]) * (1 - VIEWMODEL_ANCHOR_FOLLOW));
  const kick = getRecoilAmount();
  const [ox, oy, oz] = VIEWMODEL_SCREEN_OFFSET;
  const matrix = math.multiply(cameraWorld, math.multiply(
    mTranslate(ox, oy + RECOIL_KICK_UP * kick, oz + RECOIL_KICK_BACK * kick),
    math.multiply(mRotX(RECOIL_PITCH * kick), math.multiply(
      mRotY(seekerViewModel.aimYaw + SEEKER_MODEL_YAW_OFFSET),
      mTranslate(-anchor[0], -anchor[1], -anchor[2]),
    )),
  ));
  seekerViewModel.obj.cache = cachedMats(matrix);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  drawObject(seekerViewModel.obj, false);
}

// Disparo: recuo das mãos/pistola e som de tiro com silenciador.
function fireSeekerWeapon() {
  recoilStartedAt = performance.now();
  playSilencedShot();
}

// Som sintetizado (Web Audio), bem baixo: "pff" de ar filtrado, um baque grave curto e
// o clique do ferrolho. Segue o botão 🔊 da música.
function playSilencedShot() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass || music.muted) return;
    shotAudioContext = shotAudioContext || new AudioContextClass();
    const ctx = shotAudioContext;
    if (ctx.state === 'suspended') ctx.resume();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.3;
    master.connect(ctx.destination);

    const noiseBuffer = (seconds, curve) => {
      const length = Math.floor(ctx.sampleRate * seconds);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, curve);
      return buffer;
    };

    const puff = ctx.createBufferSource();
    puff.buffer = noiseBuffer(0.17, 3);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 0.8;
    band.frequency.setValueAtTime(1900, now);
    band.frequency.exponentialRampToValueAtTime(450, now + 0.15);
    const puffGain = ctx.createGain();
    puffGain.gain.setValueAtTime(0.9, now);
    puffGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    puff.connect(band).connect(puffGain).connect(master);
    puff.start(now);

    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(150, now);
    thump.frequency.exponentialRampToValueAtTime(45, now + 0.09);
    const thumpGain = ctx.createGain();
    thumpGain.gain.setValueAtTime(0.45, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    thump.connect(thumpGain).connect(master);
    thump.start(now);
    thump.stop(now + 0.12);

    const click = ctx.createBufferSource();
    click.buffer = noiseBuffer(0.012, 1);
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 3500;
    const clickGain = ctx.createGain();
    clickGain.gain.value = 0.35;
    click.connect(high).connect(clickGain).connect(master);
    click.start(now + 0.025);
  } catch (error) {
    console.warn('Som do tiro indisponível:', error);
  }
}

/* ---------- Miniaturas das poses (menu B) ----------
   O personagem é desenhado num framebuffer fora da tela, congelado na pose, com uma
   câmera própria (3/4 de frente; de lado para o deitado). Os pixels lidos viram uma
   imagem para o menu. Ficam em cache por personagem e pose. */
const POSE_PREVIEW_SIZE = [240, 300];
const POSE_PREVIEW_FOV = 30;
const posePreviewCache = new Map();
let posePreviewTarget = null;

function getPosePreviewTarget() {
  if (posePreviewTarget) return posePreviewTarget;
  const [width, height] = POSE_PREVIEW_SIZE;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  posePreviewTarget = { framebuffer, texture, depth };
  return posePreviewTarget;
}

function renderPosePreview(member, pose) {
  const key = `${member}:${pose}`;
  if (posePreviewCache.has(key)) return posePreviewCache.get(key);
  const model = familyAnimModels[member];
  if (!model) return null;
  const object = createFamilyCharacterMesh(member);
  object.animator.setState(pose === 'lying' ? 'lying' : pose === 'crouch' ? 'crouch' : 'idle');
  for (let i = 0; i < 30; i += 1) object.animator.update(0.05);
  // No quintal (luz do sol), longe das lâmpadas dos cômodos.
  const base = [12, getFamilyModelCenterY(0), 1.5];
  object.pos = base;
  object.rotY = pose === 'lying' ? 1.25 : 0.45;
  object.visible = true;

  const box = model.poseBoxes[pose] || model.poseBoxes.stand;
  const center = box.min.map((value, axis) => (value + box.max[axis]) / 2);
  const c = Math.cos(object.rotY);
  const s = Math.sin(object.rotY);
  const target = [
    base[0] + c * center[0] + s * center[2],
    base[1] + center[1],
    base[2] - s * center[0] + c * center[2],
  ];
  const extent = Math.max(...box.max.map((value, axis) => value - box.min[axis]));
  const distance = (extent / 2) / Math.tan(POSE_PREVIEW_FOV * Math.PI / 360) * 1.3 + 0.2;
  const direction = [0.3, pose === 'lying' ? 0.55 : 0.3, 1];
  const length = Math.hypot(...direction);
  const eye = direction.map((value, axis) => target[axis] + value / length * distance);

  const [width, height] = POSE_PREVIEW_SIZE;
  const { framebuffer } = getPosePreviewTarget();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.viewport(0, 0, width, height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.view, false, toGL4(createCamera(eye, target, [eye[0], eye[1] + 1, eye[2]])));
  gl.uniformMatrix4fv(U.proj, false, toGL4(createPerspective(POSE_PREVIEW_FOV, width / height, 0.05, 50)));
  gl.uniform3fv(U.viewPos, eye);
  applyLighting(LIGHTING_PROFILES.house);
  drawObject(object, false);
  const pixels = new Uint8Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  // O próximo drawScene() repõe view, proj e a cor de fundo.
  gl.uniformMatrix4fv(U.proj, false, projGL);

  const output = document.createElement('canvas');
  output.width = width;
  output.height = height;
  const context = output.getContext('2d');
  const image = context.createImageData(width, height);
  for (let row = 0; row < height; row += 1) {   // o WebGL lê de baixo para cima
    image.data.set(pixels.subarray(row * width * 4, (row + 1) * width * 4), (height - 1 - row) * width * 4);
  }
  context.putImageData(image, 0, 0);
  const url = output.toDataURL('image/png');
  posePreviewCache.set(key, url);
  return url;
}

/* ---------- Holograma na escolha de personagem ----------
   Assim que o escondedor escolhe um personagem, ele aparece no centro da tela, na
   animação Idle, como holograma (shader: ciano translúcido, linhas de varredura,
   brilho nas bordas), balançando devagar. Desenhado por último, preso à câmera. */
const HOLOGRAM_SCREEN_OFFSET = [0, -0.05, -1.7];
const hologram = { member: null, object: null, time: 0 };

function getHologramMember() {
  const currentState = state.currentState;
  if (currentState?.phase !== 'characterSelect' || currentState.role !== 'hider') return null;
  const member = currentState.selectedCharacter;
  return member && familyAnimModels[member] ? member : null;
}

function updateCharacterHologram(deltaTime) {
  const member = getHologramMember();
  if (member !== hologram.member) {
    hologram.member = member;
    hologram.object = member ? createFamilyCharacterMesh(member) : null;
    hologram.time = 0;
  }
  if (!hologram.object) return;
  hologram.time += deltaTime;
  hologram.object.visible = true;
  hologram.object.animator.setState('idle');
  hologram.object.animator.update(deltaTime);
}

function drawCharacterHologram() {
  if (!hologram.object || !getHologramMember()) return;
  const f = camLook;
  let r = [-f[2], 0, f[0]];
  const rLength = Math.hypot(r[0], r[2]) || 1;
  r = [r[0] / rLength, 0, r[2] / rLength];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const p = camera.pos;
  const cameraWorld = math.matrix([
    [r[0], u[0], -f[0], p[0]],
    [r[1], u[1], -f[1], p[1]],
    [r[2], u[2], -f[2], p[2]],
    [0, 0, 0, 1],
  ]);
  const appear = Math.min(1, hologram.time / 0.35);   // "liga" crescendo na vertical
  const sway = 0.45 * Math.sin(hologram.time * 0.9);
  const [ox, oy, oz] = HOLOGRAM_SCREEN_OFFSET;
  hologram.object.cache = cachedMats(math.multiply(cameraWorld, math.multiply(
    mTranslate(ox, oy, oz),
    math.multiply(mRotY(sway), mScale(1, appear, 1)),
  )));
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.uniform1f(U.hologram, 1);
  gl.uniform1f(U.timeSec, gameTime);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);   // aditivo: brilha sobre o cenário
  drawObject(hologram.object, false);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1f(U.hologram, 0);
}

/* ---------- Poses e animações (animador.js) ---------- */
// Centro do modelo do personagem: os pés ficam no chão em qualquer pose (a altura da
// pose só muda a hitbox, não a posição do desenho).
function getFamilyModelCenterY(jumpHeight) {
  return FLOOR_TOP + PLAYER_HEIGHT / 2 + jumpHeight;
}

function getLocalFamilyModel() {
  const member = state.currentState?.currentCharacter;
  return member ? familyAnimModels[member] : null;
}

// Hider controlando o personagem (fase de esconder, ou movendo na procura).
function isLocalCharacterActive() {
  const currentState = state.currentState;
  return currentState?.role === 'hider'
    && Boolean(currentState.currentCharacter)
    && (currentState.phase === 'hide'
      || (currentState.phase === 'seek' && state.controllingCharacter));
}

// Procurador andando na fase de procura (Shift = rastejar).
function isLocalSeekerActive() {
  const currentState = state.currentState;
  return currentState?.role === 'seeker' && currentState.phase === 'seek';
}

// Modelo animado de quem o jogador local controla (personagem da família ou procurador).
function getLocalAnimModel() {
  if (isLocalSeekerActive()) return seekerAnimModel;
  return getLocalFamilyModel();
}

function getLocalPose() {
  return isLocalCharacterActive() || isLocalSeekerActive() ? Animador.activePose : 'stand';
}

// Hitbox do personagem local na pose (posePreview permite testar outra pose).
let posePreview = null;
function getLocalPoseHitbox() {
  const model = getLocalAnimModel();
  const pose = posePreview || getLocalPose();
  if (!model || pose === 'stand') return null;
  const yawOffset = isLocalSeekerActive() ? SEEKER_MODEL_YAW_OFFSET : FAMILY_MODEL_YAW_OFFSET;
  return model.getHitbox(pose, state.yaw + yawOffset);
}

function canLocalCharacterFitPose(pose) {
  const localMesh = getLocalMesh();
  if (!localMesh || isLobbyEnvironmentActive()) return true;
  const [x, , z] = localMesh.pos;
  const current = getSceneCollisionOverlapCount(x, z, state.jumpHeight);
  posePreview = pose;
  const next = getSceneCollisionOverlapCount(x, z, state.jumpHeight);
  posePreview = null;
  return next <= current;
}

// Hitbox de um personagem escondido, vinda do servidor (ou o padrão em pé).
function getHiddenCharacterHitbox(character) {
  const hitbox = character?.hitbox;
  if (hitbox && [hitbox.height, hitbox.halfX, hitbox.halfZ].every(Number.isFinite)) return hitbox;
  return { height: PLAYER_HEIGHT, halfX: PLAYER_COLLISION_HALF_WIDTH, halfZ: PLAYER_COLLISION_HALF_WIDTH };
}

function getLocalAnimationState() {
  const forward = Number(keys.has('KeyW') || keys.has('w') || keys.has('ArrowUp'))
    - Number(keys.has('KeyS') || keys.has('s') || keys.has('ArrowDown'));
  const sideways = Number(keys.has('KeyD') || keys.has('d') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('a') || keys.has('ArrowLeft'));
  const moving = canMove() ? 1 : 0;
  return Animador.chooseAnimation(getLocalPose(), forward * moving, sideways * moving, !state.grounded);
}

// A cada quadro: pose do jogador local (só troca se couber) e animação de cada boneco.
function updateCharacterAnimations(deltaTime) {
  const localActive = isLocalCharacterActive() || isLocalSeekerActive();
  if (localActive) Animador.updatePose();
  const localState = localActive ? getLocalAnimationState() : 'idle';
  state.localAnimState = localState;
  updateSeekerViewModel(deltaTime, localState);
  updateCharacterHologram(deltaTime);

  if (state.controlledMesh?.animator && state.controlledMesh.visible) {
    state.controlledMesh.animator.setState(localState);
    state.controlledMesh.animator.update(deltaTime);
  }
  const players = state.currentState?.players || [];
  state.playerMeshes.forEach((mesh, playerId) => {
    if (!mesh.animator || !mesh.visible) return;
    const player = players.find((entry) => entry.id === playerId);
    const pose = player?.pose || 'stand';
    mesh.animator.setState(player?.anim
      || (pose === 'lying' ? 'lying' : pose === 'crouch' ? 'crouch' : 'idle'));
    mesh.animator.update(deltaTime);
  });
  FAMILY.forEach((member) => {
    const mesh = state.familyMeshes[member];
    if (!mesh?.animator || !mesh.visible) return;
    const character = state.currentState?.family?.[member];
    const locallyControlled = state.controllingCharacter
      && state.currentState?.role === 'hider'
      && state.currentState?.currentCharacter === member;
    const pose = character?.pose || 'stand';
    const remoteState = character?.anim
      || (pose === 'lying' ? 'lying' : pose === 'crouch' ? 'crouch' : 'idle');
    mesh.animator.setState(locallyControlled ? localState : remoteState);
    mesh.animator.update(deltaTime);
  });
}

Animador.init({
  canUsePoses: () => (isLocalCharacterActive() || isLocalSeekerActive()) && canMove(),
  modelHasPoses: () => (isLocalSeekerActive()
    ? Boolean(seekerAnimModel?.hasCrawl())
    : Boolean(getLocalFamilyModel()?.hasPoses())),
  poseMode: () => (isLocalSeekerActive() ? 'seeker' : 'hider'),
  getPosePreview: (pose) => {
    const member = state.currentState?.currentCharacter;
    return member ? renderPosePreview(member, pose) : null;
  },
  canFitPose: (pose) => canLocalCharacterFitPose(pose),
  onChange: () => { state.lastSentPosition = null; },
});

function getLocalMesh() {
  return state.playerMeshes.get(state.localPlayerId);
}

function getSceneFloorTop() {
  return isLobbyEnvironmentActive() ? lobbyFloorTop : FLOOR_TOP;
}

function isLobbyEnvironmentActive() {
  return state.currentState?.phase === 'lobby'
    || state.currentState?.phase === 'roleReveal';
}

function getRemoteHiderAvatarMember(player, isLocal) {
  const member = player.selectedCharacter;
  if (isLocal || player.role !== 'hider' || state.currentState?.phase !== 'hide') return null;
  return member && familyModelMeshes[member] ? member : null;
}

function ensureActors() {
  const players = state.currentState?.players || [];
  const activeIds = new Set(players.map((player) => player.id));
  const isLobby = isLobbyEnvironmentActive();

  players.forEach((player) => {
    let mesh = state.playerMeshes.get(player.id);
    const actorRole = isLobby ? null : player.role;
    const isLocal = player.id === state.localPlayerId;
    // Na fase de esconder, os outros escondedores aparecem com o personagem que estão
    // controlando (com animação), não como cubo.
    const avatarMember = getRemoteHiderAvatarMember(player, isLocal);
    if (!mesh || mesh.actorRole !== actorRole || (mesh.avatarMember || null) !== avatarMember) {
      mesh = avatarMember
        ? Object.assign(createFamilyCharacterMesh(avatarMember), {
          actorRole,
          avatarMember,
          modelYawOffset: FAMILY_MODEL_YAW_OFFSET,
        })
        : createActorMesh(actorRole);
      state.playerMeshes.set(player.id, mesh);
    }

    const jumpHeight = Number.isFinite(player.position.y) ? player.position.y : 0;
    const actorHeight = getActorHeight(actorRole);
    const targetPos = [
      player.position.x,
      getSceneFloorTop() + actorHeight / 2 + jumpHeight,
      player.position.z,
    ];
    const resetLocalPosition = state.resetLocalPosition
      || (state.currentState?.phase !== 'seek' && state.currentState?.role === 'seeker');
    if (isLocal && resetLocalPosition) {
      state.yaw = Number(player.rotationY) || 0;
      mesh.pos = targetPos;
    } else if (isLocal) {
      const positionDrift = Math.hypot(
        mesh.pos[0] - player.position.x,
        mesh.pos[2] - player.position.z,
      );
      if (positionDrift > LOCAL_POSITION_RECONCILIATION_THRESHOLD) {
        mesh.pos[0] = player.position.x;
        mesh.pos[2] = player.position.z;
      }
    } else {
      if (!mesh.targetPos || state.resetLocalPosition) {
        mesh.pos = targetPos.slice();
        mesh.rotY = (player.rotationY || 0) + (mesh.modelYawOffset || 0);
      }
      mesh.targetPos = targetPos;
    }
    mesh.color = rgb(isLobby
      ? (player.color || '#94a3b8')
      : player.role === 'seeker' ? '#f5d142' : '#c084fc');
    if (isLocal) mesh.rotY = state.yaw + (mesh.modelYawOffset || 0);
    mesh.visible = isLobby
      ? player.id !== state.localPlayerId || !state.lobbyFirstPerson
      : player.id !== state.localPlayerId
        && (state.currentState?.phase === 'hide' || player.role === 'seeker');
    // Depois de confirmado, o personagem aparece no esconderijo (familyMeshes); o
    // avatar do jogador some para não ficar duplicado.
    if (avatarMember && state.currentState?.family?.[avatarMember]?.confirmed) mesh.visible = false;
  });

  state.playerMeshes.forEach((mesh, playerId) => {
    if (!activeIds.has(playerId)) state.playerMeshes.delete(playerId);
  });
  state.resetLocalPosition = false;
}

function recordRemoteSnapshot(nextState) {
  const receivedAt = performance.now();
  const latest = state.remoteSnapshots[state.remoteSnapshots.length - 1];
  if (latest && (latest.phase !== nextState.phase
    || latest.roundNumber !== nextState.roundNumber)) {
    state.remoteSnapshots.length = 0;
  }

  state.remoteSnapshots.push({
    receivedAt,
    phase: nextState.phase,
    roundNumber: nextState.roundNumber,
    players: new Map(nextState.players.map((player) => [
      player.id,
      {
        position: { ...player.position },
        rotationY: player.rotationY || 0,
      },
    ])),
    family: new Map(FAMILY.map((member) => [
      member,
      { ...nextState.family[member].position },
    ])),
  });
  while (state.remoteSnapshots.length > 30
    || (state.remoteSnapshots.length > 2
      && receivedAt - state.remoteSnapshots[0].receivedAt > 1000)) {
    state.remoteSnapshots.shift();
  }
}

function getRemoteSnapshotPair(renderTime) {
  const snapshots = state.remoteSnapshots;
  if (!snapshots.length) return null;

  let before = snapshots[0];
  let after = before;
  for (let i = 1; i < snapshots.length; i += 1) {
    if (snapshots[i].receivedAt >= renderTime) {
      after = snapshots[i];
      break;
    }
    before = snapshots[i];
    after = before;
  }
  const duration = after.receivedAt - before.receivedAt;
  const amount = duration > 0
    ? clamp((renderTime - before.receivedAt) / duration, 0, 1)
    : 0;
  return { before, after, amount };
}

function interpolatePosition(pair, collection, key) {
  const start = pair.before[collection].get(key);
  const end = pair.after[collection].get(key);
  if (!start && !end) return null;
  const from = start || end;
  const to = end || start;
  return {
    x: from.position ? from.position.x + (to.position.x - from.position.x) * pair.amount
      : from.x + (to.x - from.x) * pair.amount,
    y: from.position ? from.position.y + (to.position.y - from.position.y) * pair.amount
      : from.y + (to.y - from.y) * pair.amount,
    z: from.position ? from.position.z + (to.position.z - from.position.z) * pair.amount
      : from.z + (to.z - from.z) * pair.amount,
  };
}

function updateInterpolatedPlayers(now) {
  const pair = getRemoteSnapshotPair(now - REMOTE_INTERPOLATION_DELAY_MS);
  if (!pair) return;

  state.playerMeshes.forEach((mesh, playerId) => {
    if (playerId === state.localPlayerId) return;
    const position = interpolatePosition(pair, 'players', playerId);
    if (!position) return;
    mesh.pos = [
      position.x,
      getSceneFloorTop() + getActorHeight(mesh.actorRole) / 2 + position.y,
      position.z,
    ];

    const start = pair.before.players.get(playerId);
    const end = pair.after.players.get(playerId);
    const from = start || end;
    const to = end || start;
    const yawDelta = Math.atan2(
      Math.sin(to.rotationY - from.rotationY),
      Math.cos(to.rotationY - from.rotationY),
    );
    mesh.rotY = from.rotationY + yawDelta * pair.amount + (mesh.modelYawOffset || 0);
  });
  FAMILY.forEach((member) => {
    const mesh = state.familyMeshes[member];
    const locallyControlled = state.controllingCharacter
      && state.currentState?.role === 'hider'
      && state.currentState?.currentCharacter === member;
    if (!mesh?.visible) return;
    if (locallyControlled) {
      const localMesh = getLocalMesh();
      if (localMesh) mesh.pos = [localMesh.pos[0], getFamilyModelCenterY(state.jumpHeight), localMesh.pos[2]];
      mesh.rotY = state.yaw + FAMILY_MODEL_YAW_OFFSET;
      return;
    }
    const position = interpolatePosition(pair, 'family', member);
    if (position) {
      mesh.pos = [
        position.x,
        getSceneFloorTop() + PLAYER_HEIGHT / 2 + position.y,
        position.z,
      ];
    }
  });
}

function setFirstPersonCamera(
  localMesh,
  fallbackTarget,
  forwardOffset = 0,
  eyeHeight = getLocalActorHeight(),
  eyeHeightRatio = FIRST_PERSON_EYE_RATIO,
) {
  const actorHeight = getLocalActorHeight();
  const eye = localMesh
    ? [
      localMesh.pos[0],
      localMesh.pos[1] - actorHeight / 2 + eyeHeight * eyeHeightRatio,
      localMesh.pos[2],
    ]
    : fallbackTarget.slice();
  // Câmera à frente do corpo: se houver parede na frente, ela recua para não atravessar.
  if (forwardOffset > 0 && localMesh && !isLobbyEnvironmentActive()) {
    const direction = [-Math.sin(state.cameraYaw), 0, -Math.cos(state.cameraYaw)];
    const hit = nearestSceneHit(eye, direction, forwardOffset + FIRST_PERSON_WALL_MARGIN);
    if (Number.isFinite(hit)) forwardOffset = Math.max(0, Math.min(forwardOffset, hit - FIRST_PERSON_WALL_MARGIN));
  }
  eye[0] -= Math.sin(state.cameraYaw) * forwardOffset;
  eye[2] -= Math.cos(state.cameraYaw) * forwardOffset;
  const look = [-Math.sin(state.cameraYaw), -Math.tan(state.cameraPitch), -Math.cos(state.cameraYaw)];
  camera.pos = eye;
  camera.target = [eye[0] + look[0], eye[1] + look[1], eye[2] + look[2]];
  const length = Math.hypot(look[0], look[1], look[2]);
  camLook = [look[0] / length, look[1] / length, look[2] / length];
}

function ensureFamilyMeshes() {
  FAMILY.forEach((member) => {
    if (!state.familyMeshes[member]) {
      state.familyMeshes[member] = createFamilyCharacterMesh(member);
    }

    const mesh = state.familyMeshes[member];
    mesh.rotX = 0;
    const familyMember = state.currentState?.family?.[member];
    mesh.rotY = (Number(familyMember?.rotationY) || 0) + FAMILY_MODEL_YAW_OFFSET;
    const locallyControlled = state.controllingCharacter
      && state.currentState?.role === 'hider'
      && state.currentState?.currentCharacter === member;
    mesh.visible = Boolean(familyMember?.confirmed && !familyMember.found
      && (!locallyControlled || !state.hiderFirstPerson));
    if (!mesh.visible) {
      mesh.targetPos = null;
      return;
    }

    const jumpHeight = Number.isFinite(familyMember.position.y) ? familyMember.position.y : 0;
    const targetPos = [
      familyMember.position.x,
      FLOOR_TOP + 1.21 / 2 + jumpHeight,
      familyMember.position.z,
    ];
    if (state.currentState?.phase !== 'seek' || !mesh.targetPos) {
      mesh.pos = targetPos.slice();
    }
    mesh.targetPos = targetPos;
  });
}

function ensureControlledCharacter() {
  const currentCharacter = state.currentState?.currentCharacter;
  if (!currentCharacter) {
    if (state.controlledMesh) state.controlledMesh.visible = false;
    state.lastCharacter = null;
    return;
  }

  if (!state.controlledMesh) {
    state.controlledMesh = createFamilyCharacterMesh(currentCharacter);
  }

  if (state.lastCharacter !== currentCharacter) {
    state.controlledMesh.mesh = familyModelMeshes[currentCharacter];
    state.controlledMesh.member = currentCharacter;
    state.controlledMesh.animator = familyAnimModels[currentCharacter]
      ? new CharacterAnimator(familyAnimModels[currentCharacter]) : null;
    Animador.reset();
    const localMesh = getLocalMesh();
    if (localMesh) state.controlledMesh.pos = localMesh.pos.slice();
    state.controlledMesh.rotY = state.yaw + FAMILY_MODEL_YAW_OFFSET;
    state.lastCharacter = currentCharacter;
  }

  state.controlledMesh.visible = state.currentState?.phase === 'hide'
    && state.currentState.role === 'hider';
}

/* ---------- HUD / lobby (inalterados) ---------- */
function updateHud() {
  const currentState = state.currentState;
  if (!currentState) return;

  const roleText = currentState.role === 'hider' ? 'Escondedor'
    : currentState.role === 'seeker' ? 'Procurador' : 'Aguardando';
  const phaseText = currentState.phase === 'lobby' ? 'Lobby'
    : currentState.phase === 'roleReveal' ? 'Sorteio'
      : currentState.phase === 'characterSelect' ? 'Escolha de personagem'
        : currentState.phase === 'hide' ? 'Esconder'
          : currentState.phase === 'seek' ? 'Procurar' : 'Partida encerrada';

  let objective = currentState.phase === 'lobby'
    ? `Jogadores conectados: ${currentState.playerCount}/4`
    : 'Aguarde a próxima fase.';
  if (currentState.phase === 'hide' && currentState.role === 'hider') {
    objective = currentState.currentCharacter
      ? `Posicione e esconda o ${FAMILY_LABELS[currentState.currentCharacter]} · Q alterna a câmera`
        + `${familyAnimModels[currentState.currentCharacter]?.hasPoses() ? ' · Shift agacha · B escolhe a pose' : ''}.`
      : 'Aguarde a confirmação.';
  } else if (currentState.phase === 'characterSelect' && currentState.role === 'hider') {
    objective = currentState.characterReady
      ? 'Aguarde os outros escondedores escolherem seus personagens.'
      : 'Escolha e confirme o personagem que você vai controlar.';
  } else if (currentState.phase === 'characterSelect' && currentState.role === 'seeker') {
    objective = 'Aguarde os escondedores escolherem seus personagens.';
  } else if (currentState.phase === 'hide' && currentState.role === 'seeker') {
    objective = 'Aguarde do lado de fora da casa.';
  } else if (currentState.phase === 'seek' && currentState.role === 'seeker') {
    objective = `Encontrados: ${currentState.foundCount}/${currentState.assignedCount || 3}`
      + (seekerAnimModel?.hasCrawl() ? ' · segure Shift para rastejar' : '');
  } else if (currentState.phase === 'seek' && currentState.role === 'hider') {
    objective = state.controllingCharacter
      ? `W/A/S/D move · Q alterna a câmera${familyAnimModels[currentState.currentCharacter]?.hasPoses() ? ' · Shift agacha · B pose' : ''} · E confirma e volta ao procurador.`
      : `Pressione M para movimentar ${FAMILY_LABELS[currentState.currentCharacter] || 'seu personagem'} durante a procura.`;
  } else if (currentState.phase === 'finished') {
    objective = currentState.winner === 'seeker' ? 'Vitória do procurador!' : 'Vitória do escondedor!';
  }

  statusLine.textContent = `Fase: ${phaseText}`;
  roleLine.textContent = `Função: ${roleText}`;
  const minutes = Math.floor(currentState.timer / 60);
  const seconds = currentState.timer % 60;
  timerLine.textContent = currentState.phase === 'hide'
    && currentState.role === 'hider'
    && !currentState.currentCharacter
    ? 'Tempo: aguardando posição'
    : `Tempo: ${minutes}:${String(seconds).padStart(2, '0')}`;
  const showShotsCounter = currentState.phase === 'seek' && currentState.role === 'seeker';
  shotsCounter.classList.toggle('hidden', !showShotsCounter);
  const availableShots = Number.isFinite(currentState.shotsRemaining)
    ? clamp(currentState.shotsRemaining, 0, MAX_SEEKER_SHOTS) : MAX_SEEKER_SHOTS;
  shotsRemaining.textContent = String(availableShots);
  objectiveLine.textContent = objective;
  crosshair.style.display = (currentState.phase === 'seek' && currentState.role === 'seeker')
    || (currentState.phase === 'lobby' && !currentState.lobbyReady)
    ? 'block' : 'none';
  const selectingCharacter = currentState.phase === 'characterSelect'
    && currentState.role === 'hider'
    && !currentState.characterReady;
  characterPicker.classList.toggle('hidden', !selectingCharacter);
  characterPicker.querySelectorAll('button[data-character]').forEach((button) => {
    const usedByOther = (currentState.players || []).some((player) =>
      player.id !== currentState.currentPlayerId
      && player.selectedCharacter === button.dataset.character,
    );
    button.disabled = usedByOther;
    button.classList.toggle('selected', currentState.selectedCharacter === button.dataset.character);
  });

  if (currentState.phase === 'roleReveal') {
    setBanner('', false);
  } else if (['lobby', 'characterSelect'].includes(currentState.phase)) {
    setBanner('', false);
  } else if (currentState.phase === 'seek' && currentState.role === 'hider') {
    setBanner(state.controllingCharacter
      ? 'Você está controlando seu personagem. Pressione E para confirmar e voltar a observar.'
      : 'Pressione M para movimentar seu personagem escondido.');
  } else {
    setBanner(currentState.message || '');
  }
  updateLobby();
}

function updateLobby() {
  const currentState = state.currentState;
  if (!currentState) return;

  const isWaiting = currentState.phase === 'lobby';
  const isRevealing = currentState.phase === 'roleReveal';
  lobbyOverlay.classList.toggle('hidden', !isWaiting && !isRevealing);
  lobbyOverlay.classList.toggle('inWorld', isWaiting);
  lobbyOverlay.classList.toggle('roleReveal', isRevealing);
  rouletteWheel.classList.toggle('hidden', isWaiting);
  lobbyPlayers.textContent = `Jogadores: ${currentState.playerCount}/4`;

  if (isWaiting) {
    const readyCount = (currentState.players || []).filter((player) => player.ready).length;
    const isReady = Boolean(currentState.lobbyReady);
    const cameraHint = state.lobbyFirstPerson
      ? 'Q volta para terceira pessoa'
      : 'Q muda para primeira pessoa';
    state.lobbyTargetAimed = !isReady && isLobbySphereAimed();
    lobbyMessage.textContent = isReady
      ? `Você confirmou. Aguardando os outros jogadores... (${readyCount}/${currentState.playerCount})`
      : state.lobbyTargetAimed
        ? `Mira na esfera! Clique para confirmar · ${cameraHint} · Prontos: ${readyCount}/${currentState.playerCount}`
        : `W/A/S/D para andar · Espaço para pular · ${cameraHint} · Aponte a mira para a esfera e clique. Prontos: ${readyCount}/${currentState.playerCount}`;
    resetRoulette();
    rouletteText.textContent = isReady ? 'PRONTO' : 'MIRE';
    if (lobbySpherePart && lobbySphereBaseColor) {
      lobbySpherePart.color = state.lobbyTargetAimed
        ? rgb('#67e8f9') : lobbySphereBaseColor.slice();
    }
    return;
  }

  state.lobbyTargetAimed = false;
  if (!isRevealing) {
    resetRoulette();
    return;
  }

  const elapsed = Date.now() - state.roleRevealStartedAt;
  const players = currentState.players || [];
  buildRoulette(players);
  if (!roulette.slices.length) return;

  // Ângulo do disco: desacelera de forma contínua até o ângulo final, em que o ponteiro
  // (no topo) aponta para a fatia do procurador. Todos os clientes param nela porque o
  // procurador vem do servidor.
  const progress = elapsed / ROLE_REVEAL_SPIN_MS;
  const angle = roulette.finalAngle * easeOutQuart(progress);
  rouletteDisc.style.transform = `rotate(${angle}deg)`;

  // Fatia sob o ponteiro: o topo do disco girado corresponde ao ângulo -angle do disco.
  const sliceSize = 360 / roulette.slices.length;
  const pointerAngle = ((-angle % 360) + 360) % 360;
  const current = Math.min(roulette.slices.length - 1, Math.floor(pointerAngle / sliceSize));
  if (current !== roulette.lastSlice) {
    roulette.lastSlice = current;
    roulette.tickFlip = !roulette.tickFlip;
    rouletteWheel.classList.toggle('tickA', roulette.tickFlip);
    rouletteWheel.classList.toggle('tickB', !roulette.tickFlip);
    const slice = roulette.slices[current];
    rouletteText.textContent = slice.label.toUpperCase();
    rouletteText.style.color = slice.color;
  }

  const stopped = progress >= 1;
  lobbyMessage.textContent = stopped
    ? 'Funções sorteadas!'
    : 'A roleta está sorteando o procurador...';
  if (stopped && !roulette.revealed) revealRouletteResult(players);
}

function getPlayerName(player, index) {
  return player.name || `Jogador ${index + 1}`;
}

function getPlayerLabel(player, index) {
  return player.id === state.localPlayerId ? 'Você' : getPlayerName(player, index);
}

// Monta as fatias (uma por jogador, na cor do cubo do lobby) e calcula o ângulo final.
function buildRoulette(players) {
  const seekerIndex = players.findIndex((player) => player.role === 'seeker');
  const key = players.map((player) => `${player.id}:${player.name}:${player.color}:${player.role}`).join('|');
  if (key === roulette.key) return;
  resetRoulette();
  roulette.key = key;
  if (!players.length || seekerIndex < 0) return;

  const sliceSize = 360 / players.length;
  roulette.slices = players.map((player, index) => ({
    label: getPlayerLabel(player, index),
    color: player.color || '#94a3b8',
  }));
  rouletteDisc.style.background = `conic-gradient(${roulette.slices.map((slice, index) => (
    `${slice.color} ${index * sliceSize}deg ${(index + 1) * sliceSize}deg`
  )).join(', ')})`;
  roulette.slices.forEach((slice, index) => {
    const divider = document.createElement('div');
    divider.className = 'divider';
    divider.style.transform = `rotate(${index * sliceSize}deg)`;
    rouletteDisc.appendChild(divider);
    const label = document.createElement('div');
    label.className = 'slice';
    label.style.transform = `rotate(${(index + 0.5) * sliceSize}deg)`;
    const text = document.createElement('b');
    text.textContent = slice.label;
    label.appendChild(text);
    rouletteDisc.appendChild(label);
    slice.element = label;
  });

  // Parada dentro da fatia do procurador, deslocada do centro por um valor derivado do
  // id dele (igual em todos os clientes), para não parecer sempre "no meio".
  const seekerId = String(players[seekerIndex].id);
  let hash = 0;
  for (let i = 0; i < seekerId.length; i += 1) hash = (hash * 31 + seekerId.charCodeAt(i)) >>> 0;
  const jitter = ((hash % 1000) / 1000 - 0.5) * 0.6 * sliceSize;
  const target = (seekerIndex + 0.5) * sliceSize + jitter;
  roulette.finalAngle = ROULETTE_SPINS * 360 + (360 - target);
}

function revealRouletteResult(players) {
  roulette.revealed = true;
  rouletteWheel.classList.add('stopped');
  rouletteWheel.classList.remove('tickA', 'tickB');
  rouletteText.textContent = 'PROCURADOR';
  rouletteText.style.color = '';
  players.forEach((player, index) => {
    const slice = roulette.slices[index];
    if (slice?.element) slice.element.classList.add(player.role === 'seeker' ? 'winner' : 'loser');
  });

  const local = players.find((player) => player.id === state.localPlayerId);
  if (local) {
    const isSeeker = local.role === 'seeker';
    roleBanner.textContent = isSeeker ? 'Você é o PROCURADOR' : 'Você é ESCONDEDOR';
    roleBanner.className = `roleBanner ${isSeeker ? 'seeker' : 'hider'}`;
  }

  rouletteResult.replaceChildren();
  players.forEach((player, index) => {
    const item = document.createElement('li');
    item.classList.toggle('seeker', player.role === 'seeker');
    item.classList.toggle('local', player.id === state.localPlayerId);
    item.style.animationDelay = `${0.25 + index * 0.12}s`;
    const swatch = document.createElement('i');
    swatch.style.background = player.color || '#94a3b8';
    item.append(swatch, `${getPlayerLabel(player, index)}: ${
      player.role === 'seeker' ? 'Procurador' : 'Escondedor'
    }`);
    rouletteResult.appendChild(item);
  });
}

function resetRoulette() {
  if (!roulette.key && !roulette.revealed) return;
  Object.assign(roulette, {
    key: '', slices: [], finalAngle: 0, lastSlice: -1, tickFlip: false, revealed: false,
  });
  rouletteDisc.replaceChildren();
  rouletteDisc.style.transform = '';
  rouletteDisc.style.background = '';
  rouletteWheel.classList.remove('stopped', 'tickA', 'tickB');
  rouletteText.style.color = '';
  roleBanner.className = 'roleBanner hidden';
  roleBanner.textContent = '';
  rouletteResult.replaceChildren();
}

function openConfirmationDialog() {
  const phase = state.currentState?.phase;
  if (phase === 'lobby') {
    if (state.currentState?.lobbyReady) return;
    if (!state.lobbyTargetAimed) return;
  } else if (phase === 'characterSelect') {
    if (state.currentState?.role !== 'hider' || !state.currentState?.currentCharacter
      || state.currentState?.characterReady) return;
  } else if (phase !== 'hide'
    || state.currentState.role !== 'hider'
    || !state.currentState.currentCharacter) {
    return;
  }
  const title = document.getElementById('confirmTitle');
  const message = document.getElementById('confirmMessage');
  if (title) {
    title.textContent = phase === 'lobby' ? 'Confirmar início do sorteio'
      : phase === 'characterSelect' ? 'Confirmar personagem' : 'Confirmar esconderijo';
  }
  confirmBtn.textContent = 'Enter — Confirmar';
  if (message) {
    message.textContent = phase === 'lobby'
      ? 'Confirmar que está pronto para iniciar o sorteio do procurador?'
      : phase === 'characterSelect'
        ? `Você será ${FAMILY_LABELS[state.currentState.currentCharacter]}. Confirmar escolha?`
        : 'Deseja confirmar o esconderijo deste personagem?';
  }
  confirmDialog.classList.remove('hidden');
  state.pendingHideConfirmation = true;
  document.exitPointerLock?.();
}

function closeConfirmationDialog() {
  confirmDialog.classList.add('hidden');
  state.pendingHideConfirmation = false;
}

function confirmLobbyReady() {
  if (!state.pendingHideConfirmation || state.currentState?.phase !== 'lobby'
    || state.socket?.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify({ type: 'confirmLobbyReady' }));
  closeConfirmationDialog();
}

function confirmCharacterSelection() {
  if (!state.pendingHideConfirmation || state.currentState?.phase !== 'characterSelect'
    || state.socket?.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify({ type: 'confirmCharacterSelection' }));
  closeConfirmationDialog();
}

function confirmHide() {
  if (!state.pendingHideConfirmation || state.currentState?.role !== 'hider'
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }
  const localMesh = getLocalMesh();
  if (localMesh) {
    state.socket.send(JSON.stringify({
      type: 'playerState',
      payload: {
        x: localMesh.pos[0],
        z: localMesh.pos[2],
        y: state.jumpHeight,
        rotationY: localMesh.rotY,
        ...getLocalPoseNetworkFields(),
        anim: getLocalPose() === 'lying' ? 'lying' : getLocalPose() === 'crouch' ? 'crouch' : 'idle',
      },
    }));
  }
  state.socket.send(JSON.stringify({ type: 'confirmHide' }));
  closeConfirmationDialog();
}

function selectCharacter(member) {
  if (state.socket?.readyState !== WebSocket.OPEN) return;
  if (state.currentState?.phase === 'characterSelect') {
    state.socket.send(JSON.stringify({
      type: 'selectCharacter',
      payload: { member },
    }));
  }
}

/* ---------- Movimento / câmera ---------- */
function canMove() {
  const currentState = state.currentState;
  return !state.pendingHideConfirmation
    && ((currentState?.phase === 'lobby' && !currentState.lobbyReady)
      || (currentState?.phase === 'hide' && currentState.role === 'hider'
      && Boolean(currentState.currentCharacter))
      || (currentState?.phase === 'seek' && currentState.role === 'seeker')
      || (currentState?.phase === 'seek' && currentState.role === 'hider'
        && state.controllingCharacter
        && Boolean(currentState.currentCharacter)
        && !currentState.family[currentState.currentCharacter]?.found));
}

function isObservingSeeker() {
  return state.currentState?.role === 'hider'
    && state.currentState.phase === 'seek'
    && !state.controllingCharacter;
}

function startCharacterControl() {
  const currentState = state.currentState;
  const member = currentState?.currentCharacter;
  const familyMember = currentState?.family?.[member];
  const localMesh = getLocalMesh();
  if (currentState?.phase !== 'seek' || currentState.role !== 'hider'
    || !familyMember?.confirmed || familyMember.found || !localMesh
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }

  const jumpHeight = Number.isFinite(familyMember.position.y) ? familyMember.position.y : 0;
  localMesh.pos = [
    familyMember.position.x,
    FLOOR_TOP + 1.21 / 2 + jumpHeight,
    familyMember.position.z,
  ];
  state.jumpHeight = jumpHeight;
  state.verticalVelocity = 0;
  state.grounded = true;
  const hiddenPose = ANIM_POSES.includes(familyMember.pose) ? familyMember.pose : 'stand';
  Animador.menuPose = hiddenPose;
  Animador.activePose = hiddenPose;
  state.yaw = state.cameraYaw;
  localMesh.rotY = state.yaw;
  state.controllingCharacter = true;
  state.lastSentPosition = null;
  state.socket.send(JSON.stringify({ type: 'startCharacterControl' }));
  ensureFamilyMeshes();
  updateHud();
}

function confirmCharacterMove() {
  if (!state.controllingCharacter || state.currentState?.phase !== 'seek'
    || state.currentState?.role !== 'hider'
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }

  const localMesh = getLocalMesh();
  if (localMesh) {
    const member = state.currentState.currentCharacter;
    const character = state.currentState.family[member];
    if (!character) return;
    state.socket.send(JSON.stringify({
      type: 'playerState',
      payload: {
        x: localMesh.pos[0],
        z: localMesh.pos[2],
        y: state.jumpHeight,
        rotationY: localMesh.rotY,
        ...getLocalPoseNetworkFields(),
        anim: getLocalPose() === 'lying' ? 'lying' : getLocalPose() === 'crouch' ? 'crouch' : 'idle',
      },
    }));
    character.position = {
      x: localMesh.pos[0],
      y: state.jumpHeight,
      z: localMesh.pos[2],
    };
  }
  state.socket.send(JSON.stringify({ type: 'confirmCharacterMove' }));
  state.controllingCharacter = false;
  state.lastSentPosition = null;
  ensureFamilyMeshes();
  updateHud();
}

/* ---------- Lobby: colisão por caixas orientadas (OBB) ----------
   Vários objetos do lobby estão girados (pilares diagonais dos cantos, cubinhos das
   paredes). A caixa alinhada aos eixos (AABB) de um objeto girado é bem maior que ele e
   criava "blocos invisíveis"; por isso cada objeto vira um retângulo girado no plano XZ
   (eixos tirados das normais da malha) com uma faixa de altura [min[1], max[1]].
   Alturas relativas ao piso do lobby (como state.jumpHeight). */
function createLobbyCollisionBox(part) {
  const { data, bounds, name } = part;
  const axes = [];
  for (let i = 0; i < data.length; i += 8) {
    const length = Math.hypot(data[i + 3], data[i + 4], data[i + 5]);
    if (length < 1e-6) continue;
    const normal = [data[i + 3] / length, data[i + 4] / length, data[i + 5] / length];
    if (!axes.some((axis) => Math.abs(
      axis[0] * normal[0] + axis[1] * normal[1] + axis[2] * normal[2],
    ) > 0.999)) {
      axes.push(normal);
    }
  }
  const horizontal = axes.filter((axis) => Math.abs(axis[1]) < 0.001);
  const isYawBox = axes.length === 3 && horizontal.length === 2;
  // Formas que não são caixas giradas só em Y (esfera, pedestal) usam a própria AABB.
  const u = isYawBox ? [horizontal[0][0], horizontal[0][2]] : [1, 0];
  const v = isYawBox ? [-u[1], u[0]] : [0, 1];
  const range = (axis) => {
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < data.length; i += 8) {
      const t = data[i] * axis[0] + data[i + 2] * axis[1];
      min = Math.min(min, t);
      max = Math.max(max, t);
    }
    return [min, max];
  };
  const [uMin, uMax] = range(u);
  const [vMin, vMax] = range(v);
  const uCenter = (uMin + uMax) / 2;
  const vCenter = (vMin + vMax) / 2;
  return {
    name,
    min: bounds.min.slice(),
    max: bounds.max.slice(),
    u,
    v,
    center: [u[0] * uCenter + v[0] * vCenter, u[1] * uCenter + v[1] * vCenter],
    half: [(uMax - uMin) / 2, (vMax - vMin) / 2],
  };
}

// SAT 2D entre o retângulo girado do objeto e a pegada (quadrado alinhado) do cubo.
function lobbyFootprintOverlaps(box, x, z) {
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const dx = x - box.center[0];
  const dz = z - box.center[1];
  const epsilon = 1e-6;
  // Eixos do mundo (X e Z).
  const boxRadiusX = box.half[0] * Math.abs(box.u[0]) + box.half[1] * Math.abs(box.v[0]);
  const boxRadiusZ = box.half[0] * Math.abs(box.u[1]) + box.half[1] * Math.abs(box.v[1]);
  if (Math.abs(dx) >= halfX + boxRadiusX - epsilon) return false;
  if (Math.abs(dz) >= halfZ + boxRadiusZ - epsilon) return false;
  // Eixos do objeto (u e v).
  const actorRadiusU = halfX * Math.abs(box.u[0]) + halfZ * Math.abs(box.u[1]);
  const actorRadiusV = halfX * Math.abs(box.v[0]) + halfZ * Math.abs(box.v[1]);
  if (Math.abs(dx * box.u[0] + dz * box.u[1]) >= box.half[0] + actorRadiusU - epsilon) return false;
  if (Math.abs(dx * box.v[0] + dz * box.v[1]) >= box.half[1] + actorRadiusV - epsilon) return false;
  return true;
}

// Raio contra a caixa orientada: leva o raio para os eixos (u, y, v) do objeto.
function rayLobbyBox(origin, direction, box) {
  const ox = origin[0] - box.center[0];
  const oz = origin[2] - box.center[1];
  return rayBox(
    [ox * box.u[0] + oz * box.u[1], origin[1], ox * box.v[0] + oz * box.v[1]],
    [
      direction[0] * box.u[0] + direction[2] * box.u[1],
      direction[1],
      direction[0] * box.v[0] + direction[2] * box.v[1],
    ],
    {
      min: [-box.half[0], box.min[1], -box.half[1]],
      max: [box.half[0], box.max[1], box.half[1]],
    },
  );
}

// Altura (mundo) do piso do lobby no ponto (x, z), ou -Infinity fora dele.
function getLobbyFloorHeightAt(x, z, minY, maxY) {
  let best = -Infinity;
  const t = lobbyFloorTriangles;
  for (let i = 0; i < t.length; i += 9) {
    const denominator = (t[i + 5] - t[i + 8]) * (t[i] - t[i + 6])
      + (t[i + 6] - t[i + 3]) * (t[i + 2] - t[i + 8]);
    if (Math.abs(denominator) < 1e-9) continue;
    const wA = ((t[i + 5] - t[i + 8]) * (x - t[i + 6])
      + (t[i + 6] - t[i + 3]) * (z - t[i + 8])) / denominator;
    const wB = ((t[i + 8] - t[i + 2]) * (x - t[i + 6])
      + (t[i] - t[i + 6]) * (z - t[i + 8])) / denominator;
    const wC = 1 - wA - wB;
    if (wA < -1e-5 || wB < -1e-5 || wC < -1e-5) continue;
    const y = wA * t[i + 1] + wB * t[i + 4] + wC * t[i + 7];
    if (y >= minY && y <= maxY && y > best) best = y;
  }
  return best;
}

// Topo mais alto (relativo ao piso) entre minHeight e maxHeight sob a pegada do cubo:
// considera o piso real (com a cavidade), amostrado em 9 pontos da pegada, e as caixas.
function getLobbySurfaceHeight(x, z, minHeight, maxHeight) {
  let best = -Infinity;
  const [halfX, halfZ] = getLocalActorHalfExtents();
  [-halfX, 0, halfX].forEach((offsetX) => {
    [-halfZ, 0, halfZ].forEach((offsetZ) => {
      const floorY = getLobbyFloorHeightAt(
        x + offsetX * 0.98, z + offsetZ * 0.98,
        lobbyFloorTop + minHeight, lobbyFloorTop + maxHeight,
      );
      if (floorY - lobbyFloorTop > best) best = floorY - lobbyFloorTop;
    });
  });
  lobbyCollisionBoxes.forEach((box) => {
    const top = box.max[1] - lobbyFloorTop;
    if (top < minHeight || top > maxHeight || top <= best) return;
    if (lobbyFootprintOverlaps(box, x, z)) best = top;
  });
  return best;
}

function getLobbyOverlapCount(x, z, jumpHeight) {
  const bottom = lobbyFloorTop + jumpHeight + PLAYER_FOOT_CLEARANCE;
  const top = lobbyFloorTop + jumpHeight + getLocalActorHeight();
  return lobbyCollisionBoxes.filter((box) => box.max[1] > bottom && box.min[1] < top
    && lobbyFootprintOverlaps(box, x, z)).length;
}

function getLobbyCeilingHeight(x, z, jumpHeight) {
  const height = getLocalActorHeight();
  const top = lobbyFloorTop + jumpHeight + height;
  let ceiling = Infinity;
  lobbyCollisionBoxes.forEach((box) => {
    if (box.min[1] < top - 0.05 || !lobbyFootprintOverlaps(box, x, z)) return;
    ceiling = Math.min(ceiling, box.min[1] - lobbyFloorTop - height);
  });
  return ceiling;
}

function nearestLobbyHit(origin, direction, maxDistance) {
  let nearest = Infinity;
  lobbyCollisionBoxes.forEach((box) => {
    const distance = rayLobbyBox(origin, direction, box);
    if (distance !== null && distance <= maxDistance && distance < nearest) nearest = distance;
  });
  return nearest;
}

function getSupportHeight(x, z, jumpHeight) {
  if (isLobbyEnvironmentActive()) {
    return Math.max(0, getLobbySurfaceHeight(
      x, z, -Infinity, jumpHeight + LOBBY_STEP_HEIGHT,
    ));
  }
  const supportWorldY = getActorFootprintSurfaceHeight(
    x, z, FLOOR_TOP, FLOOR_TOP + jumpHeight + SURFACE_SNAP_TOLERANCE,
    true,
  );
  if (!Number.isFinite(supportWorldY)) return 0;
  const supportHeight = supportWorldY - FLOOR_TOP;
  return Math.max(0, supportHeight);
}

function getLandingHeight(
  x,
  z,
  previousHeight,
  nextHeight,
  stepUpTolerance = null,
) {
  if (isLobbyEnvironmentActive()) {
    const floorHeight = previousHeight >= 0 && nextHeight <= 0 ? 0 : -Infinity;
    return Math.max(floorHeight, getLobbySurfaceHeight(
      x, z, nextHeight - SURFACE_SNAP_TOLERANCE,
      previousHeight + (stepUpTolerance ?? LOBBY_STEP_HEIGHT),
    ));
  }
  stepUpTolerance = stepUpTolerance ?? SURFACE_SNAP_TOLERANCE;
  let supportHeight = previousHeight >= 0 && nextHeight <= 0 ? 0 : -Infinity;
  const surfaceWorldY = getActorFootprintSurfaceHeight(
    x,
    z,
    FLOOR_TOP + nextHeight - SURFACE_SNAP_TOLERANCE,
    FLOOR_TOP + previousHeight + stepUpTolerance,
    true,
  );
  if (Number.isFinite(surfaceWorldY)) {
    const surfaceHeight = surfaceWorldY - FLOOR_TOP;
    if (surfaceHeight >= 0 && surfaceHeight > supportHeight) {
      supportHeight = surfaceHeight;
    }
  }
  return supportHeight;
}

function getCeilingHeight(x, z, jumpHeight) {
  if (isLobbyEnvironmentActive()) return getLobbyCeilingHeight(x, z, jumpHeight);
  let ceilingHeight = Infinity;
  const playerHeight = getLocalActorHeight();
  const minSurfaceY = FLOOR_TOP + jumpHeight + playerHeight - 0.05;
  const surfaceWorldY = getActorFootprintSurfaceHeight(
    x, z, minSurfaceY, Infinity, false,
  );
  if (Number.isFinite(surfaceWorldY)) {
    ceilingHeight = Math.min(ceilingHeight, surfaceWorldY - FLOOR_TOP - playerHeight);
  }
  return ceilingHeight;
}

/* ---------- Portas dos quartos ----------
   Modelo: models/door.glb (batente = door_panel_1..3; folha = door_panel_4..6 + maçaneta
   door_round_7). O batente fica fixo no vão. A folha é girada em torno da dobradiça com
   M = T(dobradiça) · Ry(ângulo) · S(escala) · T(-borda da folha): a matriz de rotação em Y
   gira a folha. O estado aberta/fechada é sincronizado pelo servidor; o ângulo é animado
   localmente até o alvo. */
const DOOR_OPEN_ANGLE = Math.PI / 2;
const DOOR_SPEED = 2.4;          // rad/s
const DOOR_REACH = 4.0;          // distância máxima jogador -> ponto mirado na porta
const DOOR_PENDING_MS = 800;     // ignora o estado do servidor logo após o clique local
const DOOR_WALL_THICKNESS = 0.2; // espessura das paredes internas (o batente a cobre)
const DOOR_FRAME_PARTS = new Set(['door_panel_1', 'door_panel_2', 'door_panel_3']);
const DOOR_LEAF_PARTS = new Set(['door_panel_4', 'door_panel_5', 'door_panel_6', 'door_round_7']);
// Almofadas e maçaneta só existem de um lado no modelo: são espelhadas para o outro.
const DOOR_MIRRORED_PARTS = new Set(['door_panel_5', 'door_panel_6', 'door_round_7']);
// hinge = [x, z] da borda do vão (jamb da parede); along = direção do vão a partir dela.
const DOOR_DEFINITIONS = [
  { id: 'casal', hinge: [-0.47, -2.777], along: [0, 1], width: 1.628 },
  { id: 'filho', hinge: [-0.47, 9.011], along: [0, 1], width: 1.498 },
  { id: 'hospedes', hinge: [3.053, 11.339], along: [1, 0], width: 1.565 },
];
const doors = [];
const doorFrames = [];           // batentes (desenho + colisão fixa)
let doorModel = null;

/* ---------- Portas de entrada (porta principal da casa e porta do muro) ----------
   Cada GLB traz batente e folha numa malha só. Os triângulos são separados pela posição
   (dentro do retângulo da folha = folha; resto = batente) para só a folha girar.
   Medidas do vão no casa.glb:
   - principal: parede x 8,272..8,472, vão z -3,493..-1,271, chão 1,0 até a laje 4,8;
   - rua: muro x 16,005..16,81, vão z -3,389..-1,389, chão 1,0 até a verga 5,0.
   flip gira o modelo 180° em Y para a dobradiça ficar no lado oposto à maçaneta. */
const ENTRY_DOOR_DEFINITIONS = [
  {
    id: 'principal',
    src: 'models/Porta principal.glb',
    hinge: [8.372, -3.493],
    along: [0, 1],
    width: 2.222,
    top: 4.8,
    depth: 0.2,              // espessura da parede: o batente preenche a parede toda
    flip: true,
    leaf: { minX: -0.415, maxX: 0.415, minY: -0.96, maxY: 0.855 },
  },
  {
    id: 'rua',
    src: 'models/Porta muro (terreno).glb',
    hinge: [16.408, -3.389],
    along: [0, 1],
    width: 2.0,
    top: 5.0,
    depth: 0.3,              // o muro tem 0,8 m: o batente fica no meio da espessura
    flip: false,
    leaf: { minX: -0.405, maxX: 0.405, minY: -0.85, maxY: 0.835 },
  },
];
let entryDoorModels = [];

function combineBounds(parts) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  parts.forEach((part) => {
    for (let axis = 0; axis < 3; axis += 1) {
      min[axis] = Math.min(min[axis], part.bounds.min[axis]);
      max[axis] = Math.max(max[axis], part.bounds.max[axis]);
    }
  });
  return { min, max };
}

function createDoorModel(parsedDoor) {
  const subset = (names) => ({
    parts: parsedDoor.parts.filter((part) => names.has(part.name)),
    materials: parsedDoor.materials,
    textures: parsedDoor.textures,
  });
  const frame = subset(DOOR_FRAME_PARTS);
  const leaf = subset(DOOR_LEAF_PARTS);
  if (!frame.parts.length || !leaf.parts.length) {
    throw new Error('O door.glb precisa ter as partes door_panel_1..6 e door_round_7.');
  }
  const frameBounds = combineBounds(frame.parts);
  const leafPanel = parsedDoor.parts.find((part) => part.name === 'door_panel_4');
  const leafBounds = combineBounds(leaf.parts.filter((part) => part.name !== 'door_round_7'));
  const jamb = (name) => parsedDoor.parts.find((part) => part.name === name)?.bounds;
  return {
    frameMesh: createGLBMesh(frame, []),
    leafMesh: createGLBMesh(leaf, []),
    mirroredMesh: createGLBMesh(subset(DOOR_MIRRORED_PARTS), []),
    frameBounds,
    leafBounds: { min: [leafPanel.bounds.min[0], frameBounds.min[1], 0], max: leafPanel.bounds.max },
    leafHalfThickness: Math.max(
      Math.abs(leafBounds.max[2] - (frameBounds.min[2] + frameBounds.max[2]) / 2),
      Math.abs(leafBounds.min[2] - (frameBounds.min[2] + frameBounds.max[2]) / 2),
    ),
    jambs: [jamb('door_panel_1'), jamb('door_panel_2')].filter(Boolean),
  };
}

// Separa batente e folha de um GLB de porta (malha única). Também aplica o giro de 180°
// (x -> -x, z -> -z: rotação, não espelho, então a ordem dos triângulos continua certa).
function splitEntryDoor(parsed, definition) {
  const frameParts = [];
  const leafParts = [];
  parsed.parts.forEach((part) => {
    const source = part.data;
    if (definition.flip) {
      for (let i = 0; i < source.length; i += 8) {
        source[i] = -source[i];
        source[i + 2] = -source[i + 2];
        source[i + 3] = -source[i + 3];
        source[i + 5] = -source[i + 5];
      }
    }
    const { minX, maxX, minY, maxY } = definition.leaf;
    const lists = { frame: [], leaf: [] };
    for (let t = 0; t < part.indices.length; t += 3) {
      const a = part.indices[t];
      const b = part.indices[t + 1];
      const c = part.indices[t + 2];
      const x = (source[a * 8] + source[b * 8] + source[c * 8]) / 3;
      const y = (source[a * 8 + 1] + source[b * 8 + 1] + source[c * 8 + 1]) / 3;
      const target = x > minX && x < maxX && y > minY && y < maxY ? lists.leaf : lists.frame;
      target.push(a, b, c);
    }
    // Cada metade ganha só os vértices que usa (menos memória na placa de vídeo).
    const compact = (indices) => {
      const remap = new Map();
      const data = [];
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      const newIndices = new Uint32Array(indices.length);
      indices.forEach((index, i) => {
        if (!remap.has(index)) {
          remap.set(index, remap.size);
          for (let k = 0; k < 8; k += 1) data.push(source[index * 8 + k]);
          for (let axis = 0; axis < 3; axis += 1) {
            min[axis] = Math.min(min[axis], source[index * 8 + axis]);
            max[axis] = Math.max(max[axis], source[index * 8 + axis]);
          }
        }
        newIndices[i] = remap.get(index);
      });
      return { ...part, data: new Float32Array(data), indices: newIndices, bounds: { min, max } };
    };
    if (lists.frame.length) frameParts.push(compact(lists.frame));
    if (lists.leaf.length) leafParts.push(compact(lists.leaf));
  });
  return { frameParts, leafParts };
}

function createEntryDoorModel(parsed, images, definition) {
  const { frameParts, leafParts } = splitEntryDoor(parsed, definition);
  if (!frameParts.length || !leafParts.length) {
    throw new Error(`Não foi possível separar folha e batente de ${definition.src}.`);
  }
  const subset = (parts) => ({ parts, materials: parsed.materials, textures: parsed.textures });
  return {
    definition,
    frameMesh: createGLBMesh(subset(frameParts), images),
    leafMesh: createGLBMesh(subset(leafParts), images),
    frameBounds: combineBounds(frameParts),
    leafBounds: combineBounds(leafParts),
  };
}

// Encaixa a porta no vão: largura e altura do batente = largura e altura do vão;
// a profundidade segue a espessura escolhida. A folha gira em torno da dobradiça
// (borda -X da folha), com o mesmo sistema das portas dos quartos.
function buildEntryDoor(model) {
  const { definition, frameBounds, leafBounds } = model;
  const frameWidth = frameBounds.max[0] - frameBounds.min[0];
  const frameHeight = frameBounds.max[1] - frameBounds.min[1];
  const frameDepth = frameBounds.max[2] - frameBounds.min[2];
  const frameCenterX = (frameBounds.min[0] + frameBounds.max[0]) / 2;
  const frameCenterZ = (frameBounds.min[2] + frameBounds.max[2]) / 2;
  const scale = [
    definition.width / frameWidth,
    (definition.top - FLOOR_TOP) / frameHeight,
    definition.depth / frameDepth,
  ];
  const baseYaw = Math.atan2(-definition.along[1], definition.along[0]);
  const center = [
    definition.hinge[0] + definition.along[0] * definition.width / 2,
    FLOOR_TOP,
    definition.hinge[1] + definition.along[1] * definition.width / 2,
  ];
  const pointAlong = (modelX) => [
    center[0] + definition.along[0] * (modelX - frameCenterX) * scale[0],
    FLOOR_TOP,
    center[2] + definition.along[1] * (modelX - frameCenterX) * scale[0],
  ];
  const frameMatrix = math.multiply(
    mTranslate(center[0], center[1], center[2]),
    math.multiply(
      mRotY(baseYaw),
      math.multiply(
        mScale(scale[0], scale[1], scale[2]),
        mTranslate(-frameCenterX, -frameBounds.min[1], -frameCenterZ),
      ),
    ),
  );
  doorFrames.push(createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
    mesh: model.frameMesh,
    cache: cachedMats(frameMatrix),
  }));
  const frameHeightWorld = frameHeight * scale[1];
  // Laterais do batente colidem; a folha começa logo depois da lateral da dobradiça.
  [[frameBounds.min[0], leafBounds.min[0]], [leafBounds.max[0], frameBounds.max[0]]]
    .forEach(([from, to]) => {
      if (to - from <= 0.001) return;
      doorFrames.push({
        collisionOnly: true,
        hinge: pointAlong(from),
        baseYaw,
        angle: 0,
        width: (to - from) * scale[0],
        height: frameHeightWorld,
        thickness: definition.depth,
      });
    });

  const door = {
    id: definition.id,
    hinge: pointAlong(leafBounds.min[0]),
    baseYaw,
    scale,
    modelOffset: [-leafBounds.min[0], -frameBounds.min[1], -frameCenterZ],
    width: (leafBounds.max[0] - leafBounds.min[0]) * scale[0],
    height: (leafBounds.max[1] - frameBounds.min[1]) * scale[1],
    // Colisão só da placa da folha (as maçanetas aumentariam a caixa à toa).
    thickness: 0.1,
    angle: 0,
    target: 0,
    pendingUntil: 0,
    leaf: createObject([0, 0, 0], [1, 1, 1], 0xffffff, { mesh: model.leafMesh }),
    mirrored: null,
  };
  updateDoorMatrices(door);
  doors.push(door);
}

function cachedMats(matrix) {
  return { m: toGL4(matrix), n: normalMat3(matrix) };
}

function buildDoors() {
  doors.length = 0;
  doorFrames.length = 0;
  if (!doorModel) {
    entryDoorModels.forEach(buildEntryDoor);
    return;
  }
  const { frameBounds, leafBounds } = doorModel;
  const frameWidth = frameBounds.max[0] - frameBounds.min[0];
  const frameHeight = frameBounds.max[1] - frameBounds.min[1];
  const frameDepth = frameBounds.max[2] - frameBounds.min[2];
  const frameCenterX = (frameBounds.min[0] + frameBounds.max[0]) / 2;
  const frameCenterZ = (frameBounds.min[2] + frameBounds.max[2]) / 2;

  DOOR_DEFINITIONS.forEach((definition) => {
    const scale = [
      definition.width / frameWidth,
      (GROUND_FLOOR.ceiling - FLOOR_TOP) / frameHeight,
      DOOR_WALL_THICKNESS / frameDepth,
    ];
    const baseYaw = Math.atan2(-definition.along[1], definition.along[0]);
    const center = [
      definition.hinge[0] + definition.along[0] * definition.width / 2,
      FLOOR_TOP,
      definition.hinge[1] + definition.along[1] * definition.width / 2,
    ];
    const pointAlong = (modelX) => [
      center[0] + definition.along[0] * (modelX - frameCenterX) * scale[0],
      FLOOR_TOP,
      center[2] + definition.along[1] * (modelX - frameCenterX) * scale[0],
    ];
    const frameMatrix = math.multiply(
      mTranslate(center[0], center[1], center[2]),
      math.multiply(
        mRotY(baseYaw),
        math.multiply(
          mScale(scale[0], scale[1], scale[2]),
          mTranslate(-frameCenterX, -frameBounds.min[1], -frameCenterZ),
        ),
      ),
    );
    doorFrames.push(createObject([0, 0, 0], [1, 1, 1], 0xffffff, {
      mesh: doorModel.frameMesh,
      cache: cachedMats(frameMatrix),
    }));
    // Laterais do batente também colidem (são caixas fixas, ângulo 0).
    doorModel.jambs.forEach((jamb) => {
      doorFrames.push({
        collisionOnly: true,
        hinge: pointAlong(jamb.min[0]),
        baseYaw,
        angle: 0,
        width: (jamb.max[0] - jamb.min[0]) * scale[0],
        height: frameHeight * scale[1],
        thickness: DOOR_WALL_THICKNESS,
      });
    });

    const door = {
      id: definition.id,
      hinge: pointAlong(leafBounds.min[0]),
      baseYaw,
      scale,
      modelOffset: [-leafBounds.min[0], -frameBounds.min[1], -frameCenterZ],
      width: (leafBounds.max[0] - leafBounds.min[0]) * scale[0],
      height: (leafBounds.max[1] - frameBounds.min[1]) * scale[1],
      thickness: 2 * doorModel.leafHalfThickness * scale[2],
      angle: 0,
      target: 0,
      pendingUntil: 0,
      leaf: createObject([0, 0, 0], [1, 1, 1], 0xffffff, { mesh: doorModel.leafMesh }),
      mirrored: createObject([0, 0, 0], [1, 1, 1], 0xffffff, { mesh: doorModel.mirroredMesh }),
    };
    updateDoorMatrices(door);
    doors.push(door);
  });
  entryDoorModels.forEach(buildEntryDoor);
}

function updateDoorMatrices(door) {
  const rotated = math.multiply(
    mTranslate(door.hinge[0], door.hinge[1], door.hinge[2]),
    math.multiply(
      mRotY(door.baseYaw + door.angle),
      mScale(door.scale[0], door.scale[1], door.scale[2]),
    ),
  );
  const offset = mTranslate(door.modelOffset[0], door.modelOffset[1], door.modelOffset[2]);
  door.leaf.cache = cachedMats(math.multiply(rotated, offset));
  if (!door.mirrored) return;
  // Espelho em Z (S(1,1,-1)) põe almofadas e maçaneta também no outro lado da folha.
  door.mirrored.cache = cachedMats(math.multiply(
    rotated,
    math.multiply(mScale(1, 1, -1), offset),
  ));
}

// Eixos da folha no plano XZ: u = largura (local +X), n = espessura (local +Z).
function getDoorAxes(door, angle = door.angle) {
  const yaw = door.baseYaw + angle;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  return { u: [c, -s], n: [s, c] };
}

function getDoorCorners(door, angle) {
  const { u, n } = getDoorAxes(door, angle);
  const halfThickness = door.thickness / 2;
  return [[0, -halfThickness], [door.width, -halfThickness],
    [door.width, halfThickness], [0, halfThickness]]
    .map(([along, across]) => [
      door.hinge[0] + u[0] * along + n[0] * across,
      door.hinge[2] + u[1] * along + n[1] * across,
    ]);
}

// Teste de separação de eixos (SAT) entre a folha (retângulo girado) e a caixa do ator.
function doorOverlapsBox(door, angle, x, z, halfX, halfZ, bottom, top) {
  if (top <= door.hinge[1] || bottom >= door.hinge[1] + door.height) return false;
  const doorCorners = getDoorCorners(door, angle);
  const boxCorners = [[x - halfX, z - halfZ], [x + halfX, z - halfZ],
    [x + halfX, z + halfZ], [x - halfX, z + halfZ]];
  const { u, n } = getDoorAxes(door, angle);
  return ![[1, 0], [0, 1], u, n].some(([axisX, axisZ]) => {
    const project = (points) => points.map(([px, pz]) => px * axisX + pz * axisZ);
    const doorProjection = project(doorCorners);
    const boxProjection = project(boxCorners);
    return Math.max(...doorProjection) <= Math.min(...boxProjection)
      || Math.max(...boxProjection) <= Math.min(...doorProjection);
  });
}

function getActorVerticalSpan(jumpHeight) {
  return [
    FLOOR_TOP + jumpHeight + PLAYER_FOOT_CLEARANCE,
    FLOOR_TOP + jumpHeight + getLocalActorHeight(),
  ];
}

function getDoorOverlapCount(x, z, jumpHeight) {
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const [bottom, top] = getActorVerticalSpan(jumpHeight);
  const overlaps = (obstacle) => doorOverlapsBox(
    obstacle, obstacle.angle, x, z, halfX, halfZ, bottom, top,
  );
  return doors.filter(overlaps).length
    + doorFrames.filter((frame) => frame.collisionOnly && overlaps(frame)).length;
}

// Distância do raio até a folha: leva o raio para o espaço local da porta com a
// rotação inversa (transposta) e testa contra a caixa [0,largura]x[0,altura]x[±esp/2].
function rayDoorDistance(origin, direction, door) {
  const yaw = door.baseYaw + door.angle;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const ox = origin[0] - door.hinge[0];
  const oz = origin[2] - door.hinge[2];
  const localOrigin = [c * ox - s * oz, origin[1] - door.hinge[1], s * ox + c * oz];
  const localDirection = [
    c * direction[0] - s * direction[2],
    direction[1],
    s * direction[0] + c * direction[2],
  ];
  const halfThickness = door.thickness / 2;
  return rayBox(localOrigin, localDirection, {
    min: [0, 0, -halfThickness],
    max: [door.width, door.height, halfThickness],
  });
}

function nearestDoorHit(origin, direction) {
  if (isLobbyEnvironmentActive()) return null;
  let best = null;
  doors.forEach((door) => {
    const distance = rayDoorDistance(origin, direction, door);
    if (distance !== null && (!best || distance < best.distance)) best = { door, distance };
  });
  return best;
}

function getAimedDoor() {
  const localMesh = getLocalMesh();
  if (!localMesh || !canMove()) return null;
  const hit = nearestDoorHit(camera.pos, camLook);
  if (!hit) return null;
  const point = camLook.map((value, axis) => camera.pos[axis] + value * hit.distance);
  if (Math.hypot(point[0] - localMesh.pos[0], point[2] - localMesh.pos[2]) > DOOR_REACH) {
    return null;
  }
  // Não abre através de paredes.
  if (nearestSceneHit(camera.pos, camLook, hit.distance) < hit.distance - 0.05) return null;
  return hit.door;
}

function tryToggleAimedDoor() {
  const door = getAimedDoor();
  if (!door) return false;
  const opening = door.target === 0;
  let side = 1;
  if (opening) {
    // Ângulo positivo leva a folha para o lado -n: abre para longe de quem clicou.
    const localMesh = getLocalMesh();
    const { n } = getDoorAxes(door, 0);
    const playerSide = (localMesh.pos[0] - door.hinge[0]) * n[0]
      + (localMesh.pos[2] - door.hinge[2]) * n[1];
    side = playerSide >= 0 ? 1 : -1;
  }
  door.target = opening ? side * DOOR_OPEN_ANGLE : 0;
  door.pendingUntil = performance.now() + DOOR_PENDING_MS;
  if (state.socket?.readyState === WebSocket.OPEN) {
    state.socket.send(JSON.stringify({
      type: 'setDoor',
      payload: { id: door.id, open: opening, side },
    }));
  }
  return true;
}

function syncDoorsFromState(doorStates) {
  if (!doorStates) return;
  const now = performance.now();
  doors.forEach((door) => {
    const doorState = doorStates[door.id];
    if (!doorState || now < door.pendingUntil) return;
    door.target = doorState.open ? (doorState.side === -1 ? -1 : 1) * DOOR_OPEN_ANGLE : 0;
  });
}

function updateDoors(deltaTime) {
  const localMesh = getLocalMesh();
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const [bottom, top] = getActorVerticalSpan(state.jumpHeight);
  doors.forEach((door) => {
    const remaining = door.target - door.angle;
    if (remaining === 0) return;
    const nextAngle = door.angle
      + Math.sign(remaining) * Math.min(Math.abs(remaining), DOOR_SPEED * deltaTime);
    // A folha não empurra o jogador local para dentro de si: espera ele sair da frente.
    if (localMesh && !isLobbyEnvironmentActive()
      && doorOverlapsBox(door, nextAngle, localMesh.pos[0], localMesh.pos[2],
        halfX, halfZ, bottom, top)
      && !doorOverlapsBox(door, door.angle, localMesh.pos[0], localMesh.pos[2],
        halfX, halfZ, bottom, top)) {
      return;
    }
    door.angle = nextAngle;
    updateDoorMatrices(door);
  });
}

// Percorre as células de parede ocupadas sob a pegada do jogador entre as células de
// altura [minHeightCell, maxHeightCell]. Retorna a quantidade e a menor/maior célula achada.
function scanCollisionCells(x, z, minHeightCell, maxHeightCell) {
  const result = { count: 0, lowest: Infinity, highest: -Infinity };
  const firstHeightCell = Math.max(collisionMinHeightCell, minHeightCell);
  const lastHeightCell = Math.min(collisionMaxHeightCell, maxHeightCell);
  if (firstHeightCell > lastHeightCell) return result;
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const minCellX = Math.floor((x - halfX) / COLLISION_CELL_SIZE);
  const maxCellX = Math.floor((x + halfX) / COLLISION_CELL_SIZE);
  const minCellZ = Math.floor((z - halfZ) / COLLISION_CELL_SIZE);
  const maxCellZ = Math.floor((z + halfZ) / COLLISION_CELL_SIZE);

  for (let cellX = minCellX; cellX <= maxCellX; cellX += 1) {
    for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ += 1) {
      const occupiedHeights = collisionGrid.get(`${cellX},${cellZ}`);
      if (!occupiedHeights) continue;
      for (let heightCell = firstHeightCell; heightCell <= lastHeightCell; heightCell += 1) {
        if (!occupiedHeights[heightCell - collisionMinHeightCell]) continue;
        result.count += 1;
        if (heightCell < result.lowest) result.lowest = heightCell;
        if (heightCell > result.highest) result.highest = heightCell;
      }
    }
  }
  return result;
}

function getPlayerBottomCell(jumpHeight) {
  return Math.floor(
    (FLOOR_TOP + jumpHeight + PLAYER_FOOT_CLEARANCE) / COLLISION_HEIGHT_CELL_SIZE,
  );
}

function getPlayerTopCell(jumpHeight) {
  return Math.floor(
    (FLOOR_TOP + jumpHeight + getLocalActorHeight()) / COLLISION_HEIGHT_CELL_SIZE,
  );
}

function getSceneCollisionOverlapCount(x, z, jumpHeight = state.jumpHeight) {
  if (isLobbyEnvironmentActive()) return getLobbyOverlapCount(x, z, jumpHeight);
  return scanCollisionCells(
    x, z, getPlayerBottomCell(jumpHeight), getPlayerTopCell(jumpHeight),
  ).count + getDoorOverlapCount(x, z, jumpHeight);
}

// Impede que o movimento vertical (pulo/queda) enfie o jogador dentro de objetos:
// só testa as células que o corpo passaria a ocupar e para logo antes da primeira parede.
function resolveVerticalCollision(x, z, previousHeight, nextHeight) {
  if (isLobbyEnvironmentActive() || nextHeight === previousHeight) {
    return { height: nextHeight, blocked: false };
  }
  const epsilon = 1e-4;
  if (nextHeight < previousHeight) {
    const hit = scanCollisionCells(
      x, z, getPlayerBottomCell(nextHeight), getPlayerBottomCell(previousHeight) - 1,
    );
    if (!hit.count) return { height: nextHeight, blocked: false };
    const restingHeight = (hit.highest + 1) * COLLISION_HEIGHT_CELL_SIZE
      - FLOOR_TOP - PLAYER_FOOT_CLEARANCE + epsilon;
    return {
      height: clamp(restingHeight, nextHeight, previousHeight),
      blocked: true,
    };
  }
  const hit = scanCollisionCells(
    x, z, getPlayerTopCell(previousHeight) + 1, getPlayerTopCell(nextHeight),
  );
  if (!hit.count) return { height: nextHeight, blocked: false };
  const limitHeight = hit.lowest * COLLISION_HEIGHT_CELL_SIZE
    - FLOOR_TOP - getLocalActorHeight() - epsilon;
  return {
    height: clamp(limitHeight, previousHeight, nextHeight),
    blocked: true,
  };
}

// Verdadeiro quando há uma parede (borda de móvel, mureta...) logo abaixo dos pés,
// permitindo pular de cima dela mesmo sem uma superfície horizontal detectada.
function isRestingOnCollision(x, z, jumpHeight) {
  if (isLobbyEnvironmentActive()) return false;
  const belowFeetCell = getPlayerBottomCell(jumpHeight) - 1;
  return scanCollisionCells(x, z, belowFeetCell, belowFeetCell).count > 0;
}

function isActorGrounded(x, z) {
  if (state.verticalVelocity !== 0) return false;
  const supportHeight = getSupportHeight(x, z, state.jumpHeight);
  return Math.abs(state.jumpHeight - supportHeight) <= SURFACE_SNAP_TOLERANCE
    || isRestingOnCollision(x, z, state.jumpHeight);
}

function isCharacterBlocked(x, z, jumpHeight = state.jumpHeight) {
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const playerHeight = getLocalActorHeight();
  const playerBottom = FLOOR_TOP + jumpHeight + 0.05;
  const playerTop = FLOOR_TOP + jumpHeight + playerHeight;
  const currentState = state.currentState;
  if (currentState?.phase !== 'seek' || currentState.role !== 'seeker') return false;

  return FAMILY.some((member) => {
    const character = currentState.family[member];
    if (!character.confirmed || character.found) return false;
    const hitbox = getHiddenCharacterHitbox(character);
    const characterBottom = FLOOR_TOP + (Number(character.position.y) || 0);
    const characterTop = characterBottom + hitbox.height;
    if (playerTop <= characterBottom || playerBottom >= characterTop) return false;
    return Math.abs(x - character.position.x) < halfX + hitbox.halfX
      && Math.abs(z - character.position.z) < halfZ + hitbox.halfZ;
  });
}

// Degrau automático: andando no chão, se o passo bater num obstáculo baixo (pedras do
// caminho, soleiras), o jogador sobe até HOUSE_STEP_HEIGHT sem precisar pular. Procura a
// menor altura em que o corpo cabe na próxima posição (sem bater a cabeça).
const HOUSE_STEP_HEIGHT = 0.2;
const HOUSE_STEP_INCREMENT = 0.02;
function findStepUpHeight(nextX, nextZ) {
  if (isLobbyEnvironmentActive() || !state.grounded || state.verticalVelocity > 0) return null;
  for (let rise = HOUSE_STEP_INCREMENT; rise <= HOUSE_STEP_HEIGHT + 1e-6; rise += HOUSE_STEP_INCREMENT) {
    const height = state.jumpHeight + rise;
    if (getSceneCollisionOverlapCount(nextX, nextZ, height) === 0
      && !isCharacterBlocked(nextX, nextZ, height)) {
      return height;
    }
  }
  return null;
}

function moveAxisWithCollision(localMesh, axis, distance) {
  const stepCount = Math.max(1, Math.ceil(Math.abs(distance) / 0.1));
  const step = distance / stepCount;
  let currentOverlap = getSceneCollisionOverlapCount(
    localMesh.pos[0], localMesh.pos[2], state.jumpHeight,
  );
  for (let index = 0; index < stepCount; index += 1) {
    const nextX = axis === 0 ? localMesh.pos[0] + step : localMesh.pos[0];
    const nextZ = axis === 2 ? localMesh.pos[2] + step : localMesh.pos[2];
    const nextOverlap = getSceneCollisionOverlapCount(nextX, nextZ, state.jumpHeight);
    // Fora de objetos: qualquer parede bloqueia. Se por algum motivo o jogador já
    // estiver dentro de um (teleporte, reconciliação com o servidor), ele pode se
    // mover desde que não se afunde mais, para conseguir sair em vez de travar.
    if (nextOverlap > currentOverlap
      || isCharacterBlocked(nextX, nextZ, state.jumpHeight)) {
      const stepHeight = nextOverlap > currentOverlap ? findStepUpHeight(nextX, nextZ) : null;
      if (stepHeight === null) break;
      state.jumpHeight = stepHeight;
      state.verticalVelocity = 0;
      localMesh.pos[axis] += step;
      currentOverlap = 0;
      continue;
    }
    localMesh.pos[axis] += step;
    currentOverlap = nextOverlap;
  }
}

// Pousa no chão/superfície mais alta dentro da faixa varrida neste frame. A superfície
// pode estar até SURFACE_SNAP_TOLERANCE acima da altura anterior: antes exigia-se
// altura anterior >= superfície, e diferenças minúsculas (até 1e-6) entre triângulos
// do piso do 2º andar faziam o pouso falhar e o jogador afundar até o térreo.
function landOnSurface(localMesh, previousJumpHeight) {
  if (state.verticalVelocity > 0) return;
  const [x, , z] = localMesh.pos;
  let supportHeight = getLandingHeight(x, z, previousJumpHeight, state.jumpHeight);
  // Subir um desnível só é permitido se isso não enfiar o corpo em alguma parede;
  // caso contrário, procura apenas superfícies abaixo (folga mínima p/ ruído numérico).
  if (supportHeight > previousJumpHeight
    && getSceneCollisionOverlapCount(x, z, supportHeight)
      > getSceneCollisionOverlapCount(x, z, previousJumpHeight)) {
    supportHeight = getLandingHeight(x, z, previousJumpHeight, state.jumpHeight, 1e-3);
  }
  if (supportHeight >= 0 && state.jumpHeight <= supportHeight) {
    state.jumpHeight = supportHeight;
    state.verticalVelocity = 0;
  } else if (state.jumpHeight < 0) {
    state.jumpHeight = 0;
    state.verticalVelocity = 0;
  }
}

function updateMovement(deltaTime) {
  const localMesh = getLocalMesh();
  if (!localMesh) return;
  if (!canMove()) {
    state.jumpRequested = false;
    return;
  }

  const playerBaseY = getSceneFloorTop() + getLocalActorHeight() / 2;
  const previousSupportHeight = getSupportHeight(
    localMesh.pos[0],
    localMesh.pos[2],
    state.jumpHeight,
  );
  state.grounded = Math.abs(state.jumpHeight - previousSupportHeight) <= SURFACE_SNAP_TOLERANCE
    || isRestingOnCollision(localMesh.pos[0], localMesh.pos[2], state.jumpHeight);

  // Agachado ou deitado não pula.
  if (state.jumpRequested && state.grounded && getLocalPose() === 'stand') {
    state.verticalVelocity = isLobbyEnvironmentActive()
      ? LOBBY_JUMP_SPEED : PLAYER_JUMP_SPEED;
    state.grounded = false;
  }
  state.jumpRequested = false;

  const previousJumpHeight = state.jumpHeight;
  state.verticalVelocity -= GRAVITY * deltaTime;
  state.jumpHeight += state.verticalVelocity * deltaTime;
  if (state.verticalVelocity > 0) {
    const ceilingHeight = getCeilingHeight(
      localMesh.pos[0],
      localMesh.pos[2],
      previousJumpHeight,
    );
    if (state.jumpHeight > ceilingHeight) {
      state.jumpHeight = Math.max(previousJumpHeight, ceilingHeight);
      state.verticalVelocity = 0;
    }
  }

  const verticalCollision = resolveVerticalCollision(
    localMesh.pos[0],
    localMesh.pos[2],
    previousJumpHeight,
    state.jumpHeight,
  );
  if (verticalCollision.blocked) {
    state.jumpHeight = verticalCollision.height;
    state.verticalVelocity = 0;
  }

  landOnSurface(localMesh, previousJumpHeight);
  state.grounded = isActorGrounded(localMesh.pos[0], localMesh.pos[2]);
  localMesh.pos[1] = playerBaseY + state.jumpHeight;
  if (state.controlledMesh?.visible) {
    state.controlledMesh.pos = [localMesh.pos[0], getFamilyModelCenterY(state.jumpHeight), localMesh.pos[2]];
    state.controlledMesh.rotY = state.yaw + FAMILY_MODEL_YAW_OFFSET;
  }

  const forward = Number(keys.has('KeyW') || keys.has('w') || keys.has('ArrowUp'))
    - Number(keys.has('KeyS') || keys.has('s') || keys.has('ArrowDown'));
  const sideways = Number(keys.has('KeyD') || keys.has('d') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('a') || keys.has('ArrowLeft'));
  if (forward === 0 && sideways === 0) return;

  // Primeiro-persona: WASD usa a direção horizontal da câmera.
  // A terceira pessoa continua usando a mesma direção relativa ao yaw.
  const horizontalForward = [
    -Math.sin(state.yaw),
    -Math.cos(state.yaw),
  ];
  const horizontalRight = [
    Math.cos(state.yaw),
    -Math.sin(state.yaw),
  ];
  let dirX = horizontalForward[0] * forward + horizontalRight[0] * sideways;
  let dirZ = horizontalForward[1] * forward + horizontalRight[1] * sideways;
  const length = Math.hypot(dirX, dirZ) || 1;
  dirX /= length;
  dirZ /= length;

  const distance = (isLobbyEnvironmentActive() ? LOBBY_MOVE_SPEED : PLAYER_MOVE_SPEED)
    * Animador.speedFactor(getLocalPose()) * deltaTime;
  const [halfX, halfZ] = getLocalActorHalfExtents();
  const movementBounds = isLobbyEnvironmentActive() ? lobbyMovementBounds : worldBounds;
  const targetX = clamp(
    localMesh.pos[0] + dirX * distance,
    movementBounds.minX + halfX,
    movementBounds.maxX - halfX,
  );
  const targetZ = clamp(
    localMesh.pos[2] + dirZ * distance,
    movementBounds.minZ + halfZ,
    movementBounds.maxZ - halfZ,
  );

  moveAxisWithCollision(localMesh, 0, targetX - localMesh.pos[0]);
  moveAxisWithCollision(localMesh, 2, targetZ - localMesh.pos[2]);

  if (state.verticalVelocity <= 0) landOnSurface(localMesh, previousJumpHeight);
  state.grounded = isActorGrounded(localMesh.pos[0], localMesh.pos[2]);
  localMesh.pos[1] = playerBaseY + state.jumpHeight;
  if (state.controlledMesh?.visible) {
    state.controlledMesh.pos = [localMesh.pos[0], getFamilyModelCenterY(state.jumpHeight), localMesh.pos[2]];
    state.controlledMesh.rotY = state.yaw + FAMILY_MODEL_YAW_OFFSET;
  }
}

function updateCamera(deltaTime) {
  const localMesh = getLocalMesh();
  const lobbyCamera = isLobbyEnvironmentActive();
  const desiredFov = lobbyCamera && !state.lobbyFirstPerson ? LOBBY_THIRD_PERSON_FOV : 65;
  if (camera.fov !== desiredFov) {
    camera.fov = desiredFov;
    projGL = toGL4(createPerspective(camera.fov, camera.aspect, camera.near, camera.far));
  }
  if (lobbyCamera) {
    state.cameraYaw = state.yaw;
    state.cameraPitch = state.pitch;
    if (state.lobbyFirstPerson) {
      const target = [
        localMesh.pos[0],
        localMesh.pos[1] + LOBBY_CUBE_SIZE / 2,
        localMesh.pos[2],
      ];
      setFirstPersonCamera(localMesh, target, 0.18, LOBBY_CUBE_SIZE, 1);
      return;
    }

    const look = [
      -Math.sin(state.yaw),
      -Math.tan(state.pitch),
      -Math.cos(state.yaw),
    ];
    const lookLength = Math.hypot(...look);
    camLook = look.map((value) => value / lookLength);
    // Mesmo esquema da casa: se houver parede/cubo entre o jogador e a câmera,
    // a câmera se aproxima do cubo em vez de ficar dentro da parede.
    const pivot = [localMesh.pos[0], localMesh.pos[1], localMesh.pos[2]];
    const offset = [
      Math.sin(state.yaw) * LOBBY_CAMERA_BACK_OFFSET,
      LOBBY_CAMERA_HEIGHT_OFFSET,
      Math.cos(state.yaw) * LOBBY_CAMERA_BACK_OFFSET,
    ];
    const desiredDistance = Math.hypot(...offset);
    const direction = offset.map((value) => value / desiredDistance);
    const obstruction = nearestLobbyHit(pivot, direction, desiredDistance);
    const cameraDistance = Number.isFinite(obstruction)
      ? Math.max(0.3, obstruction - 0.3) : desiredDistance;
    camera.pos = pivot.map((value, axis) => value + direction[axis] * cameraDistance);
    camera.target = [
      camera.pos[0] + camLook[0] * 10,
      camera.pos[1] + camLook[1] * 10,
      camera.pos[2] + camLook[2] * 10,
    ];
    return;
  }

  const controllingCharacter = state.controllingCharacter
    && state.currentState?.role === 'hider'
    && state.currentState.phase === 'seek';
  const observingSeeker = isObservingSeeker();
  const seekerPlayer = observingSeeker
    ? state.currentState.players?.find((player) => player.role === 'seeker')
    : null;
  const followMesh = seekerPlayer
    ? state.playerMeshes.get(seekerPlayer.id) || localMesh
    : localMesh;
  const hiderActive = state.currentState?.role === 'hider'
    && (state.currentState.phase === 'hide' || controllingCharacter);
  const target = followMesh
    ? [
      followMesh.pos[0],
      followMesh.pos[1] + getActorHeight(followMesh.actorRole) * 0.45,
      followMesh.pos[2],
    ]
    : [0, 0.55, 0];

  const smoothing = 1 - Math.exp(-28 * deltaTime);
  if (controllingCharacter) {
    state.cameraYaw = state.yaw;
  } else if (seekerPlayer) {
    const seekerYaw = followMesh
      ? followMesh.rotY - (followMesh.modelYawOffset || 0)
      : seekerPlayer.rotationY;
    const desiredYaw = seekerYaw + state.orbitOffset;
    const yawDelta = Math.atan2(
      Math.sin(desiredYaw - state.cameraYaw),
      Math.cos(desiredYaw - state.cameraYaw),
    );
    state.cameraYaw += yawDelta * smoothing;
  } else {
    state.cameraYaw = state.yaw;
  }
  state.cameraPitch = state.pitch;

  if (state.currentState?.role === 'seeker'
    || (hiderActive && state.hiderFirstPerson)) {
    const seekerView = state.currentState?.role === 'seeker';
    setFirstPersonCamera(
      localMesh,
      target,
      seekerView ? SEEKER_FIRST_PERSON_FORWARD_OFFSET
        : hiderActive ? HIDER_FIRST_PERSON_FORWARD_OFFSET : 0,
      undefined,
      seekerView ? SEEKER_FIRST_PERSON_EYE_RATIO : FIRST_PERSON_EYE_RATIO,
    );
    return;
  }

  const cameraPlacement = getThirdPersonCameraPosition(
    target,
    state.cameraYaw,
    state.cameraDistance,
    state.cameraHeight,
  );
  camera.pos = cameraPlacement.position;
  camera.target = [
    target[0],
    target[1] - Math.tan(state.cameraPitch) * cameraPlacement.distance,
    target[2],
  ];
  // Direção real do olhar em terceira pessoa (holograma, cliques em portas etc.).
  const look = camera.target.map((value, axis) => value - camera.pos[axis]);
  const lookLength = Math.hypot(...look) || 1;
  camLook = look.map((value) => value / lookLength);
}

function getThirdPersonCameraPosition(target, yaw, distance, height) {
  const offset = [
    Math.sin(yaw) * distance,
    height,
    Math.cos(yaw) * distance,
  ];
  const desiredDistance = Math.hypot(...offset);
  const direction = offset.map((value) => value / desiredDistance);
  const obstructionDistance = nearestSceneHit(target, direction, desiredDistance);
  const actualDistance = Number.isFinite(obstructionDistance)
    ? Math.max(0.05, Math.min(desiredDistance, obstructionDistance - 0.2))
    : desiredDistance;

  return {
    distance: actualDistance,
    position: target.map((value, axis) => value + direction[axis] * actualDistance),
  };
}

function rayTriangleDistance(triangles, triangleIndex, origin, direction) {
  const offset = triangleIndex * 9;
  const edge1 = [
    triangles[offset + 3] - triangles[offset],
    triangles[offset + 4] - triangles[offset + 1],
    triangles[offset + 5] - triangles[offset + 2],
  ];
  const edge2 = [
    triangles[offset + 6] - triangles[offset],
    triangles[offset + 7] - triangles[offset + 1],
    triangles[offset + 8] - triangles[offset + 2],
  ];
  const p = [
    direction[1] * edge2[2] - direction[2] * edge2[1],
    direction[2] * edge2[0] - direction[0] * edge2[2],
    direction[0] * edge2[1] - direction[1] * edge2[0],
  ];
  const determinant = edge1[0] * p[0] + edge1[1] * p[1] + edge1[2] * p[2];
  if (Math.abs(determinant) < 1e-8) return Infinity;

  const inverseDeterminant = 1 / determinant;
  const fromA = [
    origin[0] - triangles[offset],
    origin[1] - triangles[offset + 1],
    origin[2] - triangles[offset + 2],
  ];
  const u = (fromA[0] * p[0] + fromA[1] * p[1] + fromA[2] * p[2])
    * inverseDeterminant;
  if (u < 0 || u > 1) return Infinity;

  const q = [
    fromA[1] * edge1[2] - fromA[2] * edge1[1],
    fromA[2] * edge1[0] - fromA[0] * edge1[2],
    fromA[0] * edge1[1] - fromA[1] * edge1[0],
  ];
  const v = (direction[0] * q[0] + direction[1] * q[1] + direction[2] * q[2])
    * inverseDeterminant;
  if (v < 0 || u + v > 1) return Infinity;

  const distance = (edge2[0] * q[0] + edge2[1] * q[1] + edge2[2] * q[2])
    * inverseDeterminant;
  return distance > 0.15 ? distance : Infinity;
}

function nearestSceneHit(origin, direction, maxDistance) {
  let nearestDistance = Infinity;
  const doorHit = nearestDoorHit(origin, direction);
  if (doorHit && doorHit.distance > 0.15 && doorHit.distance <= maxDistance) {
    nearestDistance = doorHit.distance;
  }
  const checkedSurfaces = new Set();
  const stepSize = Math.min(COLLISION_CELL_SIZE, COLLISION_HEIGHT_CELL_SIZE);
  const stepCount = Math.max(1, Math.ceil(maxDistance / stepSize));

  for (let step = 0; step <= stepCount; step += 1) {
    const distance = maxDistance * step / stepCount;
    if (distance >= nearestDistance) break;
    const x = origin[0] + direction[0] * distance;
    const y = origin[1] + direction[1] * distance;
    const z = origin[2] + direction[2] * distance;
    const collisionCellKey = `${Math.floor(x / COLLISION_CELL_SIZE)},${Math.floor(z / COLLISION_CELL_SIZE)}`;
    const collisionHeightCell = Math.floor(y / COLLISION_HEIGHT_CELL_SIZE);
    const occupiedHeights = collisionGrid.get(collisionCellKey);
    if (distance > 0.15 && occupiedHeights
      && occupiedHeights[collisionHeightCell - collisionMinHeightCell]) {
      nearestDistance = distance;
    }

    getSupportTrianglesAt(
      x,
      z,
      Math.floor(y / SUPPORT_HEIGHT_CELL_SIZE),
    ).forEach((triangleIndex) => {
      if (checkedSurfaces.has(triangleIndex)) return;
      checkedSurfaces.add(triangleIndex);
      const hitDistance = rayTriangleDistance(supportTriangles, triangleIndex, origin, direction);
      if (hitDistance <= maxDistance && hitDistance < nearestDistance) {
        nearestDistance = hitDistance;
      }
    });
  }
  return nearestDistance;
}

/* ---------- Rede ---------- */
function connectSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  state.socket = new WebSocket(`${protocol}//${window.location.host}`);

  state.socket.addEventListener('open', () => {
    setBanner('Conectado ao servidor');
    sendPlayerName();
  });
  state.socket.addEventListener('message', (event) => {
    const packet = JSON.parse(event.data);
    if (packet.type !== 'state') return;

    const nextState = packet.state;
    if (nextState.phase === 'finished' && state.currentState?.phase !== 'finished') {
      showMatchResult(nextState);
    }
    if (nextState.phase === 'roleReveal'
      && state.currentState?.phase !== 'roleReveal') {
      state.roleRevealStartedAt = Date.now();
    }
    if (state.currentState
      && (nextState.phase !== state.currentState.phase
        || nextState.currentCharacter !== state.currentState.currentCharacter)) {
      closeConfirmationDialog();
      state.orbitOffset = 0;
    }
    if (!state.localPlayerId) {
      state.localPlayerId = nextState.currentPlayerId;
      state.resetLocalPosition = true;
    }
    if (state.currentState?.phase !== 'lobby' && nextState.phase === 'lobby') {
      state.lobbyFirstPerson = false;
      state.resetLocalPosition = true;
      state.jumpHeight = 0;
      state.verticalVelocity = 0;
    }
    if (nextState.roundNumber !== state.lastRoundNumber
      || (state.lastPhase === 'roleReveal'
        && ['characterSelect', 'hide'].includes(nextState.phase))) {
      state.resetLocalPosition = true;
      state.lastRoundNumber = nextState.roundNumber;
      state.jumpHeight = 0;
      state.verticalVelocity = 0;
    }
    recordRemoteSnapshot(nextState);
    syncDoorsFromState(nextState.doors);
    state.currentState = nextState;
    state.controllingCharacter = Boolean(nextState.controllingCharacter);
    state.lastPhase = nextState.phase;

    ensureActors();
    ensureFamilyMeshes();
    ensureControlledCharacter();
    updateHud();
  });
  state.socket.addEventListener('close', () => setBanner('Conexão encerrada. Atualize a página para tentar novamente.'));
  state.socket.addEventListener('error', () => setBanner('Não foi possível conectar ao servidor.'));
}

// Pose, animação e hitbox do personagem local, enviadas junto com a posição: o
// servidor guarda no personagem escondido (tiro e colisão do procurador usam a
// hitbox) e os outros jogadores veem a pose/animação.
function getLocalPoseNetworkFields() {
  if (isLocalSeekerActive()) {
    return { pose: getLocalPose(), anim: state.localAnimState || 'idle' };
  }
  if (!isLocalCharacterActive()) return {};
  const hitbox = getLocalPoseHitbox()
    || { height: PLAYER_HEIGHT, halfX: PLAYER_COLLISION_HALF_WIDTH, halfZ: PLAYER_COLLISION_HALF_WIDTH };
  return { pose: getLocalPose(), anim: state.localAnimState || 'idle', hitbox };
}

function sendPlayerState() {
  if (state.socket?.readyState !== WebSocket.OPEN || !canMove()) return;
  const localMesh = getLocalMesh();
  if (!localMesh) return;

  const position = {
    x: localMesh.pos[0],
    z: localMesh.pos[2],
    y: state.jumpHeight,
    rotationY: localMesh.rotY - (localMesh.modelYawOffset || 0),
    ...getLocalPoseNetworkFields(),
  };
  const moved = !state.lastSentPosition
    || Math.hypot(position.x - state.lastSentPosition.x, position.z - state.lastSentPosition.z) > 0.02
    || Math.abs(position.y - (state.lastSentPosition.y || 0)) > 0.02
    || Math.abs(position.rotationY - state.lastSentPosition.rotationY) > 0.02
    || position.pose !== state.lastSentPosition.pose
    || position.anim !== state.lastSentPosition.anim;
  const now = performance.now();
  if (!moved || now - state.lastSentAt < 33) return;

  state.socket.send(JSON.stringify({ type: 'playerState', payload: position }));
  state.lastSentPosition = position;
  state.lastSentAt = now;
}

/* ---------- Captura: raio próprio x AABB (substitui o Raycaster) ---------- */
function rayBox(o, d, b) {
  let tmin = -Infinity;
  let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-8) {
      if (o[i] < b.min[i] || o[i] > b.max[i]) return null;
    } else {
      const t1 = (b.min[i] - o[i]) / d[i];
      const t2 = (b.max[i] - o[i]) / d[i];
      tmin = Math.max(tmin, Math.min(t1, t2));
      tmax = Math.min(tmax, Math.max(t1, t2));
    }
  }
  if (tmax < Math.max(tmin, 0)) return null;
  return Math.max(tmin, 0);
}

function isLobbySphereAimed() {
  if (!lobbySphereTarget) return false;
  const origin = camera.pos;
  const offset = [
    origin[0] - lobbySphereTarget.center[0],
    origin[1] - lobbySphereTarget.center[1],
    origin[2] - lobbySphereTarget.center[2],
  ];
  const projected = offset[0] * camLook[0]
    + offset[1] * camLook[1]
    + offset[2] * camLook[2];
  const discriminant = projected * projected
    - (offset[0] ** 2 + offset[1] ** 2 + offset[2] ** 2
      - lobbySphereTarget.radius ** 2);
  if (discriminant < 0) return false;
  let sphereDistance = -projected - Math.sqrt(discriminant);
  if (sphereDistance <= 0) sphereDistance = -projected + Math.sqrt(discriminant);
  if (sphereDistance <= 0) return false;

  let blockerDistance = Infinity;
  lobbyCameraBlockers.forEach((blocker) => {
    const distance = rayLobbyBox(origin, camLook, blocker);
    if (distance !== null && distance > 0.15 && distance < blockerDistance) {
      blockerDistance = distance;
    }
  });
  state.playerMeshes.forEach((mesh, playerId) => {
    if (playerId === state.localPlayerId || !mesh.visible) return;
    const distance = rayBox(origin, camLook, inflateBox(makeBox(mesh), 0.02));
    if (distance !== null && distance > 0.15 && distance < blockerDistance) {
      blockerDistance = distance;
    }
  });
  return sphereDistance < blockerDistance;
}

// Obstáculo mais próximo no caminho do tiro, até maxDistance. Usa a geometria real da
// casa (grade de colisão de 10 cm + superfícies exatas + portas), a mesma usada pela
// câmera. Antes eram as caixas envolventes (AABB) de cada objeto: num objeto como a
// árvore de Natal a caixa é bem maior que a árvore, e o tiro em quem estava logo atrás
// dela contava como erro mesmo com a mira no personagem.
function nearestBlockerT(origin, dir, maxDistance) {
  return nearestSceneHit(origin, dir, maxDistance);
}

function flashCrosshair(color) {
  crosshair.style.background = color;
  crosshair.style.width = crosshair.style.height = '14px';
  setTimeout(() => {
    crosshair.style.background = '';
    crosshair.style.width = crosshair.style.height = '';
  }, 250);
}

// Caixa do personagem para o tiro, conforme a pose (em pé, agachado ou deitado):
// pés no chão (centro do modelo - 0,605 m) até a altura da hitbox.
function getFamilyCaptureBox(member, mesh) {
  const hitbox = getHiddenCharacterHitbox(state.currentState?.family?.[member]);
  const feet = mesh.pos[1] - PLAYER_HEIGHT / 2;
  return {
    min: [mesh.pos[0] - hitbox.halfX, feet, mesh.pos[2] - hitbox.halfZ],
    max: [mesh.pos[0] + hitbox.halfX, feet + hitbox.height, mesh.pos[2] + hitbox.halfZ],
  };
}

function tryCapture() {
  if (state.currentState?.phase !== 'seek' || state.currentState.role !== 'seeker'
    || state.socket?.readyState !== WebSocket.OPEN
    || state.currentState.shotsRemaining <= 0) {
    return;
  }

  const o = camera.pos;
  let hit = null;
  let bestT = Infinity;

  // 1) raio exato contra a caixa do personagem (levemente aumentada), desde que nada
  //    da casa esteja na frente dele
  FAMILY.forEach((member) => {
    const m = state.familyMeshes[member];
    if (state.currentState.family[member].found || !m?.visible) return;
    const t = rayBox(o, camLook, inflateBox(getFamilyCaptureBox(member, m), 0.15));
    if (t !== null && t < bestT && nearestBlockerT(o, camLook, t) >= t) {
      bestT = t;
      hit = member;
    }
  });

  // 2) se errou, aceita o personagem visível mais perto da mira (cone de ~10°)
  if (!hit) {
    let bestCos = 0.985;
    FAMILY.forEach((member) => {
      const m = state.familyMeshes[member];
      if (state.currentState.family[member].found || !m?.visible) return;
      const d = [m.pos[0] - o[0], m.pos[1] - o[1], m.pos[2] - o[2]];
      const dist = Math.hypot(d[0], d[1], d[2]);
      if (dist === 0) return;
      const u = [d[0] / dist, d[1] / dist, d[2] / dist];
      const c = u[0] * camLook[0] + u[1] * camLook[1] + u[2] * camLook[2];
      if (c > bestCos
        && nearestBlockerT(o, u, dist - 0.8) >= dist - 0.8) {
        bestCos = c;
        hit = member;
      }
    });
  }

  fireSeekerWeapon();
  flashCrosshair(hit ? '#22c55e' : '#ef4444');
  state.socket.send(JSON.stringify({ type: 'capture', payload: { member: hit } }));
}

/* ---------- Renderização ---------- */
function matsFor(o) {
  // M = T * Ry * Rx * S
  const m = math.multiply(
    mTranslate(o.pos[0], o.pos[1], o.pos[2]),
    math.multiply(mRotY(o.rotY), math.multiply(mRotX(o.rotX), mScale(o.scale[0], o.scale[1], o.scale[2]))),
  );
  return { m: toGL4(m), n: normalMat3(m) };
}

function multiplyMat4(a, b) {
  const result = new Float32Array(16);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      result[column * 4 + row] = a[row] * b[column * 4]
        + a[4 + row] * b[column * 4 + 1]
        + a[8 + row] * b[column * 4 + 2]
        + a[12 + row] * b[column * 4 + 3];
    }
  }
  return result;
}

function extractFrustumPlanes(matrix) {
  const rows = [
    [matrix[0], matrix[4], matrix[8], matrix[12]],
    [matrix[1], matrix[5], matrix[9], matrix[13]],
    [matrix[2], matrix[6], matrix[10], matrix[14]],
    [matrix[3], matrix[7], matrix[11], matrix[15]],
  ];
  return [
    rows[3].map((value, i) => value + rows[0][i]),
    rows[3].map((value, i) => value - rows[0][i]),
    rows[3].map((value, i) => value + rows[1][i]),
    rows[3].map((value, i) => value - rows[1][i]),
    rows[3].map((value, i) => value + rows[2][i]),
    rows[3].map((value, i) => value - rows[2][i]),
  ].map((plane) => {
    const length = Math.hypot(plane[0], plane[1], plane[2]) || 1;
    return plane.map((value) => value / length);
  });
}

function isBoundsVisible(bounds, planes) {
  if (!bounds) return true;
  return planes.every(([x, y, z, offset]) => {
    const px = x >= 0 ? bounds.max[0] : bounds.min[0];
    const py = y >= 0 ? bounds.max[1] : bounds.min[1];
    const pz = z >= 0 ? bounds.max[2] : bounds.min[2];
    return x * px + y * py + z * pz + offset >= 0;
  });
}

function drawObject(o, isStatic) {
  if (!o.visible) return;
  const mesh = o.mesh || cubeMesh;
  let mats = o.cache;
  if (!mats) {
    mats = matsFor(o);
    if (isStatic) o.cache = mats;   // objetos fixos: calcula uma única vez
  }
  gl.uniformMatrix4fv(U.model, false, mats.m);
  gl.uniformMatrix3fv(U.normalMat, false, mats.n);
  gl.uniform1f(U.unlit, o.unlit ? 1 : 0);
  gl.uniform1f(U.shininess, o.shininess);
  gl.uniform1f(U.materialAlpha, 1);
  if (mesh.parts) {
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2fv(U.uvScale, [1, 1]);
    const skinned = Boolean(o.animator);
    if (skinned) gl.uniformMatrix4fv(U.jointMats, false, o.animator.jointMatrices);
    mesh.parts.forEach((part) => {
      if (isStatic && !isBoundsVisible(part.bounds, frustumPlanes)) return;
      gl.uniform3fv(U.solidColor, part.color);
      gl.uniform1f(U.useTex, part.texture ? 1 : 0);
      gl.uniform1f(U.materialAlpha, part.alpha);
      gl.bindTexture(gl.TEXTURE_2D, part.texture);
      bindMesh(part);
      const useSkin = skinned && Boolean(part.skinBuffer);
      gl.uniform1f(U.useSkin, useSkin ? 1 : 0);
      bindSkinAttributes(useSkin ? part : null);
      if (part.blend) gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_INT, 0);
      if (part.blend) gl.depthMask(true);
    });
    return;
  }

  gl.uniform3fv(U.solidColor, o.color);
  gl.uniform1f(U.useTex, o.tex ? 1 : 0);
  gl.uniform1f(U.useSkin, 0);
  bindSkinAttributes(null);
  gl.uniform2fv(U.uvScale, o.uvScale);
  if (o.tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[o.tex]);
  }
  bindMesh(mesh);
  if (mesh.indexBuffer) {
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
  } else {
    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
}

/* ---------- Luz giratória do lobby ----------
   Matriz do cubo a cada quadro:
     M(t) = T(centro) · T(R·cos(ωt), 0, R·sin(ωt)) · Rx(t·ωx) · Ry(t·ωy) · Rz(t·ωz) · S(lado)
   A primeira translação leva ao centro da órbita, a segunda faz o cubo andar em círculo,
   as três rotações o giram nos três eixos e a escala dá o tamanho. A luz pontual fica no
   centro do cubo: M · [0, 0, 0, 1]. */
let lobbySpinner = null;

function buildLobbySpinner() {
  lobbySpinner = createObject([0, 0, 0], [1, 1, 1], LOBBY_SPINNER_COLOR, { unlit: true });
}

function getLobbySpinnerMatrix(time) {
  const orbitAngle = time * LOBBY_SPINNER_ORBIT_SPEED;
  const [speedX, speedY, speedZ] = LOBBY_SPINNER_SPEED;
  return math.multiply(
    mTranslate(LOBBY_SPINNER_CENTER[0], LOBBY_SPINNER_CENTER[1], LOBBY_SPINNER_CENTER[2]),
    math.multiply(
      mTranslate(
        LOBBY_SPINNER_ORBIT_RADIUS * Math.cos(orbitAngle),
        0,
        LOBBY_SPINNER_ORBIT_RADIUS * Math.sin(orbitAngle),
      ),
      math.multiply(
        mRotX(time * speedX),
        math.multiply(
          mRotY(time * speedY),
          math.multiply(
            mRotZ(time * speedZ),
            mScale(LOBBY_SPINNER_SIZE, LOBBY_SPINNER_SIZE, LOBBY_SPINNER_SIZE),
          ),
        ),
      ),
    ),
  );
}

function updateLobbySpinner() {
  if (!isLobbyEnvironmentActive() || !lobbySpinner) return;
  const spinnerMatrix = getLobbySpinnerMatrix(gameTime);
  lobbySpinner.cache = cachedMats(spinnerMatrix);
  const center = math.multiply(spinnerMatrix, math.matrix([0, 0, 0, 1])).toArray();
  const lobbyLighting = LIGHTING_PROFILES.lobby;
  lobbyLighting.lights.forEach((light, index) => {
    if (light.followsSpinner) lobbyLighting.lightPositions.set(center.slice(0, 3), index * 3);
  });
}

function animateObjects(deltaTime) {
  updateDoors(deltaTime);
  updateLobbySpinner();
}

function applyLighting(lighting) {
  gl.uniform1i(U.lightCount, lighting.lightCount);
  gl.uniform3fv(U.lightPos, lighting.lightPositions);
  gl.uniform3fv(U.lightColor, lighting.lightColors);
  gl.uniform3fv(U.lightBoxMin, lighting.lightBoxMins);
  gl.uniform3fv(U.lightBoxMax, lighting.lightBoxMaxs);
  gl.uniform1fv(U.lightRadius, lighting.lightRadii);
  gl.uniform3fv(U.indoorMin, lighting.indoorMin);
  gl.uniform3fv(U.indoorMax, lighting.indoorMax);
  gl.uniform3fv(U.sunDir, lighting.sunDir);
  gl.uniform3fv(U.sunColor, lighting.sunColor);
  gl.uniform1f(U.sunIndoor, lighting.sunIndoor);
  gl.uniform3fv(U.ambientSky, lighting.ambientSky);
  gl.uniform3fv(U.ambientIndoor, lighting.ambientIndoor);
  gl.uniform1f(U.hemiStrength, lighting.hemiStrength);
  gl.uniform1f(U.lightWrap, lighting.lightWrap);
  gl.uniform1f(U.specStrength, lighting.specStrength);
  gl.uniform1f(U.lightFalloff, lighting.lightFalloff);
  gl.uniform3fv(U.fogColor, lighting.fogColor);
  gl.uniform2fv(U.fogRange, lighting.fogRange);
}

function drawScene() {
  const lighting = isLobbyEnvironmentActive()
    ? LIGHTING_PROFILES.lobby : LIGHTING_PROFILES.house;
  gl.clearColor(...lighting.clearColor, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // "up" do professor é um ponto: posição + (0,1,0)
  const view = createCamera(camera.pos, camera.target,
    [camera.pos[0], camera.pos[1] + 1, camera.pos[2]]);
  const viewGL = toGL4(view);
  lastViewProj = multiplyMat4(projGL, viewGL);
  frustumPlanes = extractFrustumPlanes(lastViewProj);
  gl.uniformMatrix4fv(U.view, false, viewGL);
  gl.uniformMatrix4fv(U.proj, false, projGL);
  gl.uniform3fv(U.viewPos, camera.pos);
  applyLighting(lighting);

  if (isLobbyEnvironmentActive()) {
    lobbyObjects.forEach((o) => drawObject(o, true));
    if (lobbySpinner) drawObject(lobbySpinner, false);
  } else {
    staticObjects.forEach((o) => drawObject(o, true));
  }
  state.playerMeshes.forEach((o) => drawObject(o, false));
  FAMILY.forEach((member) => { if (state.familyMeshes[member]) drawObject(state.familyMeshes[member], false); });
  if (state.controlledMesh) drawObject(state.controlledMesh, false);
  if (!isLobbyEnvironmentActive()) {
    doorFrames.forEach((frame) => { if (!frame.collisionOnly) drawObject(frame, false); });
    doors.forEach((door) => {
      drawObject(door.leaf, false);
      if (door.mirrored) drawObject(door.mirrored, false);
    });
  }
  drawSeekerViewModel();
  drawCharacterHologram();
}

/* ---------- Nome do jogador ---------- */
function sendPlayerName() {
  if (!state.playerName || state.socket?.readyState !== WebSocket.OPEN) return;
  state.socket.send(JSON.stringify({ type: 'setName', payload: { name: state.playerName } }));
}

nameInput.value = localStorage.getItem(PLAYER_NAME_STORAGE_KEY) || '';
nameInput.focus();
nameDialog.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = nameInput.value.replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!name) return;
  state.playerName = name;
  localStorage.setItem(PLAYER_NAME_STORAGE_KEY, name);
  nameDialog.classList.add('hidden');
  nameInput.blur();
  canvas.focus();
  sendPlayerName();
});

// Nome em preto acima de cada cubo do lobby: projeta o ponto acima do cubo para a tela.
function updateNameTags() {
  const players = state.currentState?.players || [];
  const showTags = state.currentState?.phase === 'lobby' && lastViewProj;
  const used = new Set();
  if (showTags) {
    players.forEach((player, index) => {
      const mesh = state.playerMeshes.get(player.id);
      if (!mesh || !mesh.visible || !player.name) return;
      const top = [mesh.pos[0], mesh.pos[1] + mesh.scale[1] / 2 + 0.3, mesh.pos[2]];
      const m = lastViewProj;
      const clipX = m[0] * top[0] + m[4] * top[1] + m[8] * top[2] + m[12];
      const clipY = m[1] * top[0] + m[5] * top[1] + m[9] * top[2] + m[13];
      const clipW = m[3] * top[0] + m[7] * top[1] + m[11] * top[2] + m[15];
      if (clipW <= 0.1) return;
      const x = (clipX / clipW * 0.5 + 0.5) * window.innerWidth;
      const y = (1 - (clipY / clipW * 0.5 + 0.5)) * window.innerHeight;
      if (x < -100 || x > window.innerWidth + 100 || y < -50 || y > window.innerHeight + 50) return;
      let tag = nameTags.querySelector(`[data-player="${CSS.escape(player.id)}"]`);
      if (!tag) {
        tag = document.createElement('span');
        tag.dataset.player = player.id;
        nameTags.appendChild(tag);
      }
      if (tag.textContent !== player.name) tag.textContent = player.name;
      tag.style.left = `${x}px`;
      tag.style.top = `${y}px`;
      used.add(player.id);
    });
  }
  [...nameTags.children].forEach((tag) => {
    if (!used.has(tag.dataset.player)) tag.remove();
  });
}

/* ---------- Fim da partida ---------- */
function showMatchResult(finishedState) {
  const players = finishedState.players || [];
  const describe = (list) => list.map((player) => {
    const index = players.indexOf(player);
    const name = getPlayerName(player, index);
    return player.id === state.localPlayerId ? `${name} (você)` : name;
  }).join(', ') || '—';
  const seekers = players.filter((player) => player.role === 'seeker');
  const hiders = players.filter((player) => player.role === 'hider');
  const seekerWon = finishedState.winner === 'seeker';
  const winners = seekerWon ? seekers : hiders;
  const losers = seekerWon ? hiders : seekers;
  const localWon = finishedState.winner === finishedState.role;

  resultTitle.textContent = localWon ? 'Você venceu!' : 'Você perdeu!';
  resultWinners.textContent = `Venceu: ${describe(winners)} (${seekerWon ? 'procurador' : 'escondedores'})`;
  resultLosers.textContent = `Perdeu: ${describe(losers)} (${seekerWon ? 'escondedores' : 'procurador'})`;
  resultOverlay.className = `resultOverlay ${localWon ? 'won' : 'lost'}`;
  if (document.pointerLockElement) document.exitPointerLock();
  clearTimeout(resultHideTimer);
  resultHideTimer = setTimeout(() => resultOverlay.classList.add('hidden'), RESULT_VISIBLE_MS);
}

/* ---------- Eventos ---------- */
document.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement) return;
  keys.add(event.code);
  if (event.key.length === 1) keys.add(event.key.toLowerCase());
  if (event.code.startsWith('Arrow')) event.preventDefault();
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) state.jumpRequested = true;
  }

  if (event.code === 'KeyQ'
    && state.currentState?.phase === 'lobby'
    && !event.repeat) {
    event.preventDefault();
    state.lobbyFirstPerson = !state.lobbyFirstPerson;
    ensureActors();
    return;
  }

  const hiderCanToggleCamera = state.currentState?.role === 'hider'
    && (state.currentState.phase === 'hide' || state.controllingCharacter);
  if (event.code === 'KeyQ' && hiderCanToggleCamera && !event.repeat) {
    event.preventDefault();
    state.hiderFirstPerson = !state.hiderFirstPerson;
    ensureFamilyMeshes();
    return;
  }

  if (event.code === 'KeyM'
    && state.currentState?.phase === 'seek'
    && state.currentState.role === 'hider'
    && !state.controllingCharacter) {
    event.preventDefault();
    startCharacterControl();
    return;
  }

  const characterKey = { Digit1: 'pai', Numpad1: 'pai', Digit2: 'mae',
    Numpad2: 'mae', Digit3: 'filho', Numpad3: 'filho' }[event.code];
  if (characterKey) {
    event.preventDefault();
    selectCharacter(characterKey);
    return;
  }

  const isConfirmKey = event.code === 'KeyE' || event.key === 'e' || event.key === 'E';
  if (isConfirmKey && state.currentState?.phase === 'seek'
    && state.currentState.role === 'hider'
    && state.controllingCharacter) {
    event.preventDefault();
    confirmCharacterMove();
  } else if (event.code === 'Enter' && state.pendingHideConfirmation) {
    event.preventDefault();
    if (state.currentState?.phase === 'lobby') confirmLobbyReady();
    else if (state.currentState?.phase === 'characterSelect') confirmCharacterSelection();
    else confirmHide();
  } else if (isConfirmKey && state.currentState?.phase === 'lobby') {
    event.preventDefault();
  } else if (isConfirmKey && state.currentState?.phase === 'characterSelect') {
    event.preventDefault();
    if (!state.pendingHideConfirmation) openConfirmationDialog();
  } else if (isConfirmKey && state.pendingHideConfirmation) {
    event.preventDefault();
    confirmHide();
  } else if (isConfirmKey
    && state.currentState?.phase === 'hide'
    && state.currentState.role === 'hider') {
    event.preventDefault();
    openConfirmationDialog();
  } else if (isConfirmKey
    && state.currentState?.phase === 'seek'
    && state.currentState.role === 'seeker') {
    event.preventDefault();
    tryCapture();
  } else if (event.key === 'Escape' && state.pendingHideConfirmation) {
    event.preventDefault();
    closeConfirmationDialog();
  }
}, true);

document.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.key.length === 1) keys.delete(event.key.toLowerCase());
}, true);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') keys.clear();
});
window.addEventListener('resize', resize);

window.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement !== canvas) return;
  if (Math.abs(event.movementX) > 300 || Math.abs(event.movementY) > 300) return;
  if (isObservingSeeker()) state.orbitOffset -= event.movementX * MOUSE_YAW_SENSITIVITY;
  else {
    state.yaw -= event.movementX * MOUSE_YAW_SENSITIVITY;
    const localMesh = getLocalMesh();
    if (localMesh) localMesh.rotY = state.yaw + (localMesh.modelYawOffset || 0);
    if (state.controlledMesh) state.controlledMesh.rotY = state.yaw + FAMILY_MODEL_YAW_OFFSET;
  }
  state.pitch = clamp(
    state.pitch + event.movementY * MOUSE_PITCH_SENSITIVITY,
    -MAX_CAMERA_PITCH,
    MAX_CAMERA_PITCH,
  );
});

canvas.addEventListener('click', (event) => {
  if (event.button !== 0) return;
  if (!nameDialog.classList.contains('hidden')) {
    nameInput.focus();
    return;
  }

  const phase = state.currentState?.phase;
  if (phase === 'lobby') {
    if (state.pendingHideConfirmation || state.currentState?.lobbyReady) return;
    if (state.lobbyTargetAimed) {
      openConfirmationDialog();
      return;
    }
    if (document.pointerLockElement !== canvas) {
      canvas.focus();
      try {
        const pointerLockPromise = canvas.requestPointerLock({ unadjustedMovement: true });
        pointerLockPromise?.catch?.(() => canvas.requestPointerLock());
      } catch {
        canvas.requestPointerLock();
      }
    }
    return;
  }
  if (!['hide', 'seek'].includes(phase) || state.pendingHideConfirmation) {
    return;
  }

  // primeiro clique: só trava o mouse
  if (document.pointerLockElement !== canvas) {
    canvas.focus();
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: true });
      p?.catch?.(() => canvas.requestPointerLock());
    } catch {
      canvas.requestPointerLock();
    }
    return;
  }

  // mouse já travado: clique na porta abre/fecha; senão, o procurador tenta capturar
  if (tryToggleAimedDoor()) return;
  if (phase === 'seek' && state.currentState.role === 'seeker') {
    tryCapture();
  }
});

canvas.addEventListener('mousedown', (event) => {
  if (event.button !== 2
    || state.currentState?.phase !== 'hide'
    || state.currentState.role !== 'hider'
    || !state.currentState.currentCharacter) {
    return;
  }

  event.preventDefault();
  openConfirmationDialog();
});

canvas.addEventListener('contextmenu', (event) => {
  if (state.currentState?.phase === 'hide' && state.currentState.role === 'hider') {
    event.preventDefault();
  }
});

confirmBtn.addEventListener('click', () => {
  if (state.currentState?.phase === 'lobby') confirmLobbyReady();
  else if (state.currentState?.phase === 'characterSelect') confirmCharacterSelection();
  else confirmHide();
});
cancelBtn.addEventListener('click', closeConfirmationDialog);

characterPicker.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-character]');
  if (button) selectCharacter(button.dataset.character);
});

/* ---------- Loop principal ---------- */
function animate() {
  const now = performance.now();
  const elapsed = now - lastFrame;
  if (elapsed < FRAME_INTERVAL_MS * 0.9) {
    requestAnimationFrame(animate);
    return;
  }
  updateRenderScale(now);
  const deltaTime = Math.min(elapsed / 1000, 0.033);
  lastFrame += FRAME_INTERVAL_MS;
  if (now - lastFrame > FRAME_INTERVAL_MS) lastFrame = now;
  gameTime += deltaTime;

  updateMovement(deltaTime);
  sendPlayerState();
  updateInterpolatedPlayers(now);
  updateCamera(deltaTime);
  animateObjects(deltaTime);
  updateCharacterAnimations(deltaTime);
  updateMusic(state.currentState?.phase);
  updateLobby();
  drawScene();
  updateNameTags();
  requestAnimationFrame(animate);
}

function updateRenderScale(now) {
  fpsSampleFrames += 1;
  const sampleDuration = now - fpsSampleStartedAt;
  if (sampleDuration < 2000) return;

  const fps = fpsSampleFrames * 1000 / sampleDuration;
  const cooldownElapsed = now - lastRenderScaleChangeAt >= 3000;
  let scaleChanged = false;
  if (cooldownElapsed && fps < 42 && renderScale > MIN_RENDER_SCALE) {
    renderScale = Math.max(MIN_RENDER_SCALE, renderScale - 0.15);
    scaleChanged = true;
  } else if (cooldownElapsed && fps > 57 && renderScale < MAX_RENDER_SCALE) {
    renderScale = Math.min(MAX_RENDER_SCALE, renderScale + 0.05);
    scaleChanged = true;
  }
  if (scaleChanged) {
    lastRenderScaleChangeAt = now;
    resize();
  }

  fpsSampleStartedAt = now;
  fpsSampleFrames = 0;
}

/* ---------- Carregamento de recursos (OBJ + texturas) e início ---------- */
function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => { console.warn('Textura não carregou:', src); resolve(null); };
    img.src = src;
  });
}

function decodeGLTFImage(image) {
  const blob = new Blob([image.data], { type: image.mimeType });
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(blob).then(limitGLTFImageSize);
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      try {
        resolve(limitGLTFImageSize(img));
      } catch (error) {
        reject(error);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Não foi possível decodificar uma textura ${image.mimeType}.`));
    };
    img.src = url;
  });
}

async function decodeGLTFImages(parsed) {
  const usedImageIndices = new Set();
  parsed.parts.forEach((part) => {
    const textureIndex = parsed.materials[part.materialIndex]?.textureIndex;
    if (textureIndex === null || textureIndex === undefined) return;
    const imageIndex = parsed.textures[textureIndex]?.source;
    if (imageIndex !== undefined) usedImageIndices.add(imageIndex);
  });

  const images = new Array(parsed.images.length);
  await Promise.all([...usedImageIndices].map(async (imageIndex) => {
    const image = parsed.images[imageIndex];
    if (!image) throw new Error(`Imagem glTF ausente: ${imageIndex}`);
    images[imageIndex] = await decodeGLTFImage(image);
  }));
  return images;
}

function limitGLTFImageSize(image) {
  const largestDimension = Math.max(image.width, image.height);
  if (largestDimension <= MAX_TEXTURE_SIZE) return image;

  const scale = MAX_TEXTURE_SIZE / largestDimension;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Não foi possível redimensionar uma textura do GLB.');
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  if (typeof image.close === 'function') image.close();
  return canvas;
}

function init() {
  const names = Object.keys(TEXTURE_SRC);
  const familyMembers = Object.keys(FAMILY_MODEL_SRC);
  Promise.all([
    fetch(OBJ_SRC).then((r) => { if (!r.ok) throw new Error(`OBJ não encontrado (${OBJ_SRC})`); return r.text(); }),
    fetch(HOUSE_GLB_SRC).then((r) => { if (!r.ok) throw new Error(`Modelo não encontrado (${HOUSE_GLB_SRC})`); return r.arrayBuffer(); }),
    fetch(SEEKER_GLB_SRC).then((r) => { if (!r.ok) throw new Error(`Modelo não encontrado (${SEEKER_GLB_SRC})`); return r.arrayBuffer(); }),
    ...familyMembers.map((member) => fetch(FAMILY_MODEL_SRC[member]).then((r) => {
      if (!r.ok) throw new Error(`Modelo não encontrado (${FAMILY_MODEL_SRC[member]})`);
      return r.arrayBuffer();
    })),
    fetch(LOBBY_GLB_SRC).then((r) => {
      if (!r.ok) throw new Error(`Modelo não encontrado (${LOBBY_GLB_SRC})`);
      return r.arrayBuffer();
    }),
    fetch(DOOR_GLB_SRC).then((r) => {
      if (!r.ok) throw new Error(`Modelo não encontrado (${DOOR_GLB_SRC})`);
      return r.arrayBuffer();
    }),
    ...ENTRY_DOOR_DEFINITIONS.map(({ src }) => fetch(encodeURI(src)).then((r) => {
      if (!r.ok) throw new Error(`Modelo não encontrado (${src})`);
      return r.arrayBuffer();
    })),
    ...names.map((n) => loadImage(TEXTURE_SRC[n])),
  ]).then((res) => {
    const parsedHouse = parseGLB(res[1]);
    const parsedSeeker = parseGLB(res[2]);
    seekerSkeleton = parseSkinnedGLB(res[2]);
    const parsedLobby = parseGLB(res[3 + familyMembers.length]);
    const parsedDoor = parseGLB(res[4 + familyMembers.length]);
    const parsedEntryDoors = ENTRY_DOOR_DEFINITIONS
      .map((definition, index) => parseGLB(res[5 + familyMembers.length + index]));
    const parsedFamily = {};
    familyMembers.forEach((member, index) => {
      parsedFamily[member] = parseGLB(res[index + 3]);
      familySkeletons[member] = parseSkinnedGLB(res[index + 3]);
    });
    return (async () => {
      const decodedGLTFImages = await Promise.all([
        decodeGLTFImages(parsedHouse),
        decodeGLTFImages(parsedSeeker),
        ...familyMembers.map((member) => decodeGLTFImages(parsedFamily[member])),
        decodeGLTFImages(parsedLobby),
        ...parsedEntryDoors.map(decodeGLTFImages),
      ]);
      const entryDoorImages = decodedGLTFImages.slice(3 + familyMembers.length);
      const houseImages = decodedGLTFImages[0];
      const seekerImages = decodedGLTFImages[1];
      const familyImageSets = decodedGLTFImages.slice(2, 2 + familyMembers.length);
      const lobbyImages = decodedGLTFImages[2 + familyMembers.length];
      const familyImages = {};
      familyMembers.forEach((member, index) => {
        familyImages[member] = familyImageSets[index];
      });
      return {
        resources: res,
        parsedHouse,
        houseImages,
        parsedSeeker,
        seekerImages,
        parsedFamily,
        familyImages,
        parsedLobby,
        lobbyImages,
        parsedDoor,
        parsedEntryDoors,
        entryDoorImages,
      };
    })();
  }).then(({
    resources,
    parsedHouse,
    houseImages,
    parsedSeeker,
    seekerImages,
    parsedFamily,
    familyImages,
    parsedLobby,
    lobbyImages,
    parsedDoor,
    parsedEntryDoors,
    entryDoorImages,
  }) => {
    const images = {};
    const imageOffset = 5 + familyMembers.length + ENTRY_DOOR_DEFINITIONS.length;
    names.forEach((n, i) => { images[n] = resources[i + imageOffset]; });
    if (!initGL()) return;
    configScene(
      resources[0],
      parsedHouse,
      houseImages,
      images,
      parsedSeeker,
      seekerImages,
      parsedFamily,
      familyImages,
      parsedLobby,
      lobbyImages,
      parsedDoor,
    );
    entryDoorModels = ENTRY_DOOR_DEFINITIONS.map((definition, index) => createEntryDoorModel(
      parsedEntryDoors[index], entryDoorImages[index], definition,
    ));
    buildHouse(parsedHouse, parsedLobby);
    connectSocket();
    fpsSampleStartedAt = performance.now();
    requestAnimationFrame(animate);
  }).catch((err) => setBanner(`Erro ao carregar recursos: ${err.message}`));
}

init();