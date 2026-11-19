/* Hide & Seek 3D — WebGL puro + Math.js (sem Three.js).
   Depende de webgl-base.js (getGL, createShader, createProgram,
   createPerspective, createCamera, helpers de matriz e parseOBJ). */

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = { pai: 'Pai', mae: 'Mãe', filho: 'Filho' };
const FAMILY_COLORS = { pai: '#2D6CDF', mae: '#D94D5F', filho: '#2EA76E' };
const ROLE_REVEAL_SPIN_MS = 2000;

// Arquivos de recurso (relativos a /public)
const OBJ_SRC = 'models/cube.obj';
const TEXTURE_SRC = { wall: 'textures/wall.svg', wood: 'textures/wood.svg' };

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
const characterPicker = document.getElementById('characterPicker');
const lobbyOverlay = document.getElementById('lobbyOverlay');
const lobbyMessage = document.getElementById('lobbyMessage');
const lobbyPlayers = document.getElementById('lobbyPlayers');
const rouletteWheel = document.getElementById('rouletteWheel');
const rouletteText = document.getElementById('rouletteText');
const rouletteResult = document.getElementById('rouletteResult');

/* ---------- WebGL ---------- */
let gl, prog;
const U = {};                 // uniforms
let cubeMesh = null;          // malha carregada do OBJ
const textures = {};
const camera = { pos: [0, 2, 5], target: [0, 0, 0], fov: 65, aspect: 1, near: 0.1, far: 200 };
let camLook = [0, 0, -1];
let projGL = null;
const light = { pos: [0, 4, 0], color: [1.0, 0.95, 0.8] };
let gameTime = 0;
let lastFrame = performance.now();

const keys = new Set();
const colliders = [];
const raycastBlockers = [];   // AABBs {min,max}
const staticObjects = [];     // objetos fixos da casa
let lamp = null;              // objeto animado (marcador da luz)
const MAX_CAMERA_PITCH = 1.1;

const state = {
  socket: null,
  localPlayerId: null,
  currentState: null,
  playerMeshes: new Map(),
  familyMeshes: {},
  controlledMesh: null,
  pendingHideConfirmation: false,
  yaw: 0,
  pitch: 0.25,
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
  orbitOffset: 0,
};

const worldBounds = { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
const playerHalfSize = 0.64;
const FLOOR_TOP = -0.2;
const HOUSE_WALL_HEIGHT = 6;

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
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

  const vtxShSrc = document.getElementById('vertex-shader').text;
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
    'unlit', 'shininess', 'lightPos', 'lightColor', 'viewPos', 'sunDir']
    .forEach((name) => { U[name] = gl.getUniformLocation(prog, name); });

  resize();
  return true;
}

function resize() {
  if (!gl) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  gl.viewport(0, 0, canvas.width, canvas.height);
  camera.aspect = window.innerWidth / window.innerHeight;
  projGL = toGL4(createPerspective(camera.fov, camera.aspect, camera.near, camera.far));
}

function isPOT(n) { return (n & (n - 1)) === 0; }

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

function configScene(objText, images) {
  // Malha vinda do leitor OBJ próprio; unitBox -> cubo 1x1x1 centrado na origem
  cubeMesh = parseOBJ(objText, { unitBox: true });

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, cubeMesh.data, gl.STATIC_DRAW);

  const stride = 8 * 4;
  [['position', 3, 0], ['normal', 3, 3 * 4], ['texCoord', 2, 6 * 4]].forEach(([name, size, off]) => {
    const ptr = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(ptr);
    gl.vertexAttribPointer(ptr, size, gl.FLOAT, false, stride, off);
  });

  Object.keys(images).forEach((name) => { textures[name] = createTexture(images[name]); });
  gl.uniform1i(U.tex, 0);
}

/* ---------- Cena ---------- */
function makeBox(o) {
  return {
    min: [o.pos[0] - o.scale[0] / 2, o.pos[1] - o.scale[1] / 2, o.pos[2] - o.scale[2] / 2],
    max: [o.pos[0] + o.scale[0] / 2, o.pos[1] + o.scale[1] / 2, o.pos[2] + o.scale[2] / 2],
  };
}

function createObject(pos, scale, color, extra) {
  return Object.assign({
    pos, scale, rotY: 0, rotX: 0, color: rgb(color), tex: null,
    uvScale: [1, 1], shininess: 32, unlit: false, visible: true, member: null,
  }, extra || {});
}

function addWall(x, z, width, depth, height = HOUSE_WALL_HEIGHT) {
  const wall = createObject([x, FLOOR_TOP + height / 2, z], [width, height, depth], 0x8b5e34, {
    tex: 'wall', uvScale: [Math.max(width, depth) / 3, height / 3], shininess: 8,
  });
  staticObjects.push(wall);
  raycastBlockers.push(makeBox(wall));
  colliders.push({ x, z, halfX: width / 2, halfZ: depth / 2 });
}

function addFurniture(x, z, width, height, depth, color) {
  const f = createObject([x, FLOOR_TOP + height / 2, z], [width, height, depth], color, { shininess: 64 });
  staticObjects.push(f);
  raycastBlockers.push(makeBox(f));
  colliders.push({ x, z, halfX: width / 2, halfZ: depth / 2 });
}

function buildHouse() {
  // chão com textura de madeira
  staticObjects.push(createObject([0, -0.5, 0], [32, 0.6, 32], 0xd9b38c, {
    tex: 'wood', uvScale: [8, 8], shininess: 16,
  }));

  addWall(0, -10, 20, 0.6);
  addWall(-5.75, 10, 8.5, 0.6);
  addWall(5.75, 10, 8.5, 0.6);
  addWall(-10, 0, 0.6, 20);
  addWall(10, 0, 0.6, 20);

  addWall(-2.65, 0, 2.7, 0.5);
  addWall(2.65, 0, 2.7, 0.5);
  addWall(-5, -2.5, 0.5, 7);
  addWall(5, -2.5, 0.5, 7);

  addFurniture(-6, -5, 2.6, 1.2, 1.2, 0x6b7280);
  addFurniture(6, -5, 1.5, 0.8, 3, 0x7c3aed);
  addFurniture(-6, 5, 1.5, 0.8, 3, 0x7c3aed);
  addFurniture(0, -3.2, 2.8, 1.6, 1.8, 0x6b7280);
  addFurniture(7.2, -1.8, 1.4, 2.2, 1.3, 0xd1d5db);
  addFurniture(-7.3, -1.8, 1.3, 2.4, 0.8, 0x7c2d12);
  addFurniture(7.2, 5.4, 2.8, 0.3, 3.5, 0x8b5e34);
  addFurniture(-2.4, -3.2, 0.7, 0.9, 0.7, 0x475569);
  addFurniture(2.4, -3.2, 0.7, 0.9, 0.7, 0x475569);

  // tapete (cor sólida, sem colisão)
  staticObjects.push(createObject([0, FLOOR_TOP + 0.025, -3.2], [4.5, 0.05, 4.2], 0x9f4b4b, { shininess: 4 }));

  // teto
  staticObjects.push(createObject([0, FLOOR_TOP + HOUSE_WALL_HEIGHT + 0.2, 0], [20, 0.4, 20], 0x5b3a25, { shininess: 4 }));

  // marcador da fonte de luz (objeto animado: orbita e gira) — sem iluminação
  lamp = createObject([0, 4, 0], [0.35, 0.35, 0.35], 0xfff2a0, { unlit: true });
}

function createCube(color, member = null, size = 1.1) {
  return createObject([0, 0, 0], [size, size, size], color, { member });
}

function getLocalMesh() {
  return state.playerMeshes.get(state.localPlayerId);
}

function ensureActors() {
  const players = state.currentState?.players || [];
  const activeIds = new Set(players.map((player) => player.id));

  players.forEach((player) => {
    if (!state.playerMeshes.has(player.id)) {
      state.playerMeshes.set(player.id,
        createCube(player.role === 'seeker' ? '#f5d142' : '#c084fc', null, 1.21));
    }

    const mesh = state.playerMeshes.get(player.id);
    if (player.id !== state.localPlayerId
      || state.resetLocalPosition
      || (state.currentState?.phase !== 'seek' && state.currentState?.role === 'seeker')) {
      mesh.pos = [player.position.x, FLOOR_TOP + 1.21 / 2, player.position.z];
    }
    mesh.color = rgb(player.role === 'seeker' ? '#f5d142' : '#c084fc');
    mesh.rotY = player.rotationY || 0;
    mesh.visible = player.role === 'seeker' && player.id !== state.localPlayerId;
  });

  state.playerMeshes.forEach((mesh, playerId) => {
    if (!activeIds.has(playerId)) state.playerMeshes.delete(playerId);
  });
  state.resetLocalPosition = false;
}

function ensureFamilyMeshes() {
  FAMILY.forEach((member) => {
        if (!state.familyMeshes[member]) {
      state.familyMeshes[member] = createCube(FAMILY_COLORS[member], member, 1.21);
    }

    const mesh = state.familyMeshes[member];
    mesh.rotY = 0;
    mesh.rotX = 0;
    const familyMember = state.currentState?.family?.[member];
    mesh.visible = Boolean(familyMember?.confirmed && !familyMember.found);
    if (mesh.visible) {
      mesh.pos = [familyMember.position.x, FLOOR_TOP + 1.21 / 2, familyMember.position.z];
    }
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
    state.controlledMesh = createCube(FAMILY_COLORS[currentCharacter], currentCharacter, 1.21);
  }

  if (state.lastCharacter !== currentCharacter) {
    state.controlledMesh.color = rgb(FAMILY_COLORS[currentCharacter]);
    state.controlledMesh.member = currentCharacter;
    const localMesh = getLocalMesh();
    if (localMesh) state.controlledMesh.pos = localMesh.pos.slice();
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
  const phaseText = currentState.phase === 'waiting' ? 'Aguardando jogadores'
    : currentState.phase === 'roleReveal' ? 'Sorteio'
      : currentState.phase === 'hide' ? 'Esconder'
        : currentState.phase === 'seek' ? 'Procurar' : 'Partida encerrada';

  let objective = currentState.phase === 'waiting'
    ? `Jogadores conectados: ${currentState.playerCount}/2`
    : 'Aguarde a próxima fase.';
  if (currentState.phase === 'hide' && currentState.role === 'hider') {
    objective = currentState.currentCharacter
      ? `Esconda o ${FAMILY_LABELS[currentState.currentCharacter]}.`
      : 'Escolha qual personagem deseja esconder.';
  } else if (currentState.phase === 'hide' && currentState.role === 'seeker') {
    objective = 'Aguarde do lado de fora da casa.';
  } else if (currentState.phase === 'seek' && currentState.role === 'seeker') {
    objective = `Encontrados: ${currentState.foundCount}/3`;
  } else if (currentState.phase === 'seek' && currentState.role === 'hider') {
    objective = 'Os personagens estão escondidos.';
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
    ? 'Tempo: começa após escolher'
    : `Tempo: ${minutes}:${String(seconds).padStart(2, '0')}`;
  objectiveLine.textContent = objective;
  crosshair.style.display = currentState.phase === 'seek' && currentState.role === 'seeker'
    ? 'block' : 'none';
  const selectingCharacter = currentState.phase === 'hide'
    && currentState.role === 'hider'
    && !currentState.currentCharacter;
  characterPicker.classList.toggle('hidden', !selectingCharacter);
  characterPicker.querySelectorAll('button[data-character]').forEach((button) => {
    button.disabled = Boolean(currentState.family[button.dataset.character]?.confirmed);
  });

  if (currentState.phase === 'roleReveal') {
    setBanner(`Sorteio concluído: você será ${roleText.toLowerCase()}!`);
  } else {
    setBanner(currentState.message || '');
  }
  updateLobby();
}

function updateLobby() {
  const currentState = state.currentState;
  if (!currentState) return;

  const isWaiting = currentState.phase === 'waiting';
  const isRevealing = currentState.phase === 'roleReveal';
  lobbyOverlay.classList.toggle('hidden', !isWaiting && !isRevealing);
  lobbyPlayers.textContent = `Jogadores: ${currentState.playerCount}/2`;

  if (isWaiting) {
    lobbyMessage.textContent = currentState.playerCount < 2
      ? 'Aguardando outro jogador para iniciar...'
      : 'Preparando o sorteio...';
    rouletteWheel.classList.add('stopped');
    rouletteText.textContent = 'AGUARDANDO';
    rouletteResult.textContent = '';
    return;
  }

  if (!isRevealing) return;

  const elapsed = Date.now() - state.roleRevealStartedAt;
  const players = currentState.players || [];
  const roles = players.map((player) => (
    `${player.id === state.localPlayerId ? 'Você' : 'Outro jogador'}: ${
      player.role === 'hider' ? 'Escondedor' : 'Procurador'
    }`
  ));
  lobbyMessage.textContent = elapsed >= ROLE_REVEAL_SPIN_MS
    ? 'Funções sorteadas!'
    : 'A roleta está sorteando as funções...';
  rouletteText.textContent = elapsed % 240 < 120 ? 'ESCONDEDOR' : 'PROCURADOR';
  rouletteWheel.classList.toggle('stopped', elapsed >= ROLE_REVEAL_SPIN_MS);
  rouletteResult.textContent = elapsed >= ROLE_REVEAL_SPIN_MS ? roles.join('\n') : '';
}

function openConfirmationDialog() {
  if (state.currentState?.phase !== 'hide'
    || state.currentState.role !== 'hider'
    || !state.currentState.currentCharacter) {
    return;
  }
  confirmDialog.classList.remove('hidden');
  state.pendingHideConfirmation = true;
  document.exitPointerLock?.();
}

function closeConfirmationDialog() {
  confirmDialog.classList.add('hidden');
  state.pendingHideConfirmation = false;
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
      payload: { x: localMesh.pos[0], z: localMesh.pos[2], rotationY: localMesh.rotY },
    }));
  }
  state.socket.send(JSON.stringify({ type: 'confirmHide' }));
  closeConfirmationDialog();
}

function selectCharacter(member) {
  if (state.currentState?.phase !== 'hide'
    || state.currentState.role !== 'hider'
    || state.currentState.currentCharacter
    || state.currentState.family[member]?.confirmed
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }

  state.socket.send(JSON.stringify({
    type: 'selectCharacter',
    payload: { member },
  }));
}

/* ---------- Movimento / câmera ---------- */
function canMove() {
  const currentState = state.currentState;
  return !state.pendingHideConfirmation
    && ((currentState?.phase === 'hide' && currentState.role === 'hider'
      && Boolean(currentState.currentCharacter))
      || (currentState?.phase === 'seek' && currentState.role === 'seeker'));
}

function isObservingSeeker() {
  return state.currentState?.role === 'hider' && state.currentState.phase === 'seek';
}

function isBlocked(x, z) {
  return colliders.some((collider) =>
    Math.abs(x - collider.x) < collider.halfX + playerHalfSize
      && Math.abs(z - collider.z) < collider.halfZ + playerHalfSize,
  );
}

function updateMovement(deltaTime) {
  const localMesh = getLocalMesh();
  if (!localMesh || !canMove()) return;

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

  const distance = 5.5 * deltaTime;
  const nextX = clamp(localMesh.pos[0] + dirX * distance, worldBounds.minX, worldBounds.maxX);
  const nextZ = clamp(localMesh.pos[2] + dirZ * distance, worldBounds.minZ, worldBounds.maxZ);

  const stuck = isBlocked(localMesh.pos[0], localMesh.pos[2]);   // saída se estiver preso
  if (stuck || !isBlocked(nextX, localMesh.pos[2])) localMesh.pos[0] = nextX;
  if (stuck || !isBlocked(localMesh.pos[0], nextZ)) localMesh.pos[2] = nextZ;

  if (state.controlledMesh?.visible) {
    state.controlledMesh.pos = localMesh.pos.slice();
  }
}

function updateCamera(deltaTime) {
  const localMesh = getLocalMesh();
  const observingSeeker = state.currentState?.role === 'hider'
    && state.currentState.phase === 'seek';
  const seekerPlayer = observingSeeker
    ? state.currentState.players?.find((player) => player.role === 'seeker')
    : null;
  const followMesh = seekerPlayer
    ? state.playerMeshes.get(seekerPlayer.id) || localMesh
    : localMesh;
  const target = [0, 0.55, 0];
  if (followMesh) {
    target[0] += followMesh.pos[0];
    target[1] += followMesh.pos[1];
    target[2] += followMesh.pos[2];
  }

  const smoothing = 1 - Math.exp(-14 * deltaTime);
  if (seekerPlayer) {
    const desiredYaw = seekerPlayer.rotationY - Math.PI + state.orbitOffset;
    const yawDelta = Math.atan2(
      Math.sin(desiredYaw - state.cameraYaw),
      Math.cos(desiredYaw - state.cameraYaw),
    );
    state.cameraYaw += yawDelta * smoothing;
  } else {
    state.cameraYaw = state.yaw;
  }
  state.cameraPitch = state.pitch;

  if (state.currentState?.role === 'seeker') {
    const eye = localMesh
      ? [localMesh.pos[0], localMesh.pos[1] + 0.9, localMesh.pos[2]]
      : target.slice();
    const look = [-Math.sin(state.cameraYaw), -Math.tan(state.cameraPitch), -Math.cos(state.cameraYaw)];
    camera.pos = eye;
    camera.target = [eye[0] + look[0], eye[1] + look[1], eye[2] + look[2]];
    const l = Math.hypot(look[0], look[1], look[2]);
    camLook = [look[0] / l, look[1] / l, look[2] / l];
    return;
  }

  camera.pos = [
    target[0] + Math.sin(state.cameraYaw) * state.cameraDistance,
    target[1] + state.cameraHeight,
    target[2] + Math.cos(state.cameraYaw) * state.cameraDistance,
  ];
  camera.target = [target[0], target[1] - Math.tan(state.cameraPitch) * state.cameraDistance, target[2]];
}

/* ---------- Rede ---------- */
function connectSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  state.socket = new WebSocket(`${protocol}//${window.location.host}`);

  state.socket.addEventListener('open', () => setBanner('Conectado ao servidor'));
  state.socket.addEventListener('message', (event) => {
    const packet = JSON.parse(event.data);
    if (packet.type !== 'state') return;

    const nextState = packet.state;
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
    if (nextState.roundNumber !== state.lastRoundNumber
      || (state.lastPhase === 'roleReveal' && nextState.phase === 'hide')) {
      state.resetLocalPosition = true;
      state.lastRoundNumber = nextState.roundNumber;
    }
    state.currentState = nextState;
    state.lastPhase = nextState.phase;

    ensureActors();
    ensureFamilyMeshes();
    ensureControlledCharacter();
    updateHud();
  });
  state.socket.addEventListener('close', () => setBanner('Conexão encerrada. Atualize a página para tentar novamente.'));
  state.socket.addEventListener('error', () => setBanner('Não foi possível conectar ao servidor.'));
}

function sendPlayerState() {
  if (state.socket?.readyState !== WebSocket.OPEN || !canMove()) return;
  const localMesh = getLocalMesh();
  if (!localMesh) return;

  const position = {
    x: localMesh.pos[0],
    z: localMesh.pos[2],
    rotationY: localMesh.rotY,
  };
  const moved = !state.lastSentPosition
    || Math.hypot(position.x - state.lastSentPosition.x, position.z - state.lastSentPosition.z) > 0.02
    || Math.abs(position.rotationY - state.lastSentPosition.rotationY) > 0.02;
  const now = performance.now();
  if (!moved || now - state.lastSentAt < 50) return;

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

function nearestBlockerT(origin, dir) {
  let best = Infinity;
  raycastBlockers.forEach((b) => {
    const t = rayBox(origin, dir, b);
    if (t !== null && t < best) best = t;
  });
  return best;
}

function flashCrosshair(color) {
  crosshair.style.background = color;
  crosshair.style.width = crosshair.style.height = '14px';
  setTimeout(() => {
    crosshair.style.background = '';
    crosshair.style.width = crosshair.style.height = '';
  }, 250);
}

function tryCapture() {
  if (state.currentState?.phase !== 'seek' || state.currentState.role !== 'seeker'
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }

  const o = camera.pos;
  const wallT = nearestBlockerT(o, camLook);
  let hit = null;
  let bestT = Infinity;

  // 1) raio exato contra a caixa do personagem (levemente aumentada)
  FAMILY.forEach((member) => {
    const m = state.familyMeshes[member];
    if (state.currentState.family[member].found || !m?.visible) return;
    const t = rayBox(o, camLook, inflateBox(makeBox(m), 0.15));
    if (t !== null && t < wallT && t < bestT) { bestT = t; hit = member; }
  });

  // 2) se errou, aceita o personagem visível mais perto da mira (cone de ~10°)
  if (!hit) {
    let bestCos = 0.985;
    FAMILY.forEach((member) => {
      const m = state.familyMeshes[member];
      if (state.currentState.family[member].found || !m?.visible) return;
      const d = [m.pos[0] - o[0], m.pos[1] - o[1], m.pos[2] - o[2]];
      const dist = Math.hypot(d[0], d[1], d[2]);
      const u = [d[0] / dist, d[1] / dist, d[2] / dist];
      const c = u[0] * camLook[0] + u[1] * camLook[1] + u[2] * camLook[2];
      if (c > bestCos && nearestBlockerT(o, u) >= dist - 0.8) { bestCos = c; hit = member; }
    });
  }

  lastCapture = hit
    ? `enviado ${hit}`
    : `sem alvo (parede a ${wallT === Infinity ? '-' : wallT.toFixed(1)})`;
  flashCrosshair(hit ? '#22c55e' : '#ef4444');

  if (hit) {
    state.socket.send(JSON.stringify({ type: 'capture', payload: { member: hit } }));
  }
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

function drawObject(o, isStatic) {
  if (!o.visible) return;
  let mats = o.cache;
  if (!mats) {
    mats = matsFor(o);
    if (isStatic) o.cache = mats;   // objetos fixos: calcula uma única vez
  }
  gl.uniformMatrix4fv(U.model, false, mats.m);
  gl.uniformMatrix3fv(U.normalMat, false, mats.n);
  gl.uniform3fv(U.solidColor, o.color);
  gl.uniform1f(U.useTex, o.tex ? 1 : 0);
  gl.uniform2fv(U.uvScale, o.uvScale);
  gl.uniform1f(U.unlit, o.unlit ? 1 : 0);
  gl.uniform1f(U.shininess, o.shininess);
  if (o.tex) {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, textures[o.tex]);
  }
  gl.drawArrays(gl.TRIANGLES, 0, cubeMesh.count);
}

function animateObjects() {
  // luz fixa no centro da casa, sem translação nem rotação
  light.pos = [0, 4.0, 0];
  lamp.pos = light.pos.slice();
  lamp.rotY = 0;
  lamp.rotX = 0;
}

function drawScene() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // "up" do professor é um ponto: posição + (0,1,0)
  const view = createCamera(camera.pos, camera.target,
    [camera.pos[0], camera.pos[1] + 1, camera.pos[2]]);
  gl.uniformMatrix4fv(U.view, false, toGL4(view));
  gl.uniformMatrix4fv(U.proj, false, projGL);
  gl.uniform3fv(U.viewPos, camera.pos);
  gl.uniform3fv(U.lightPos, light.pos);
  gl.uniform3fv(U.lightColor, light.color);
  gl.uniform3fv(U.sunDir, [0.45, 0.85, 0.45]);

  staticObjects.forEach((o) => drawObject(o, true));
  state.playerMeshes.forEach((o) => drawObject(o, false));
  FAMILY.forEach((member) => { if (state.familyMeshes[member]) drawObject(state.familyMeshes[member], false); });
  if (state.controlledMesh) drawObject(state.controlledMesh, false);
  drawObject(lamp, false);
}

/* ---------- Eventos ---------- */
document.addEventListener('keydown', (event) => {
  keys.add(event.code);
  if (event.key.length === 1) keys.add(event.key.toLowerCase());
  if (event.code.startsWith('Arrow')) event.preventDefault();

  const characterKey = { Digit1: 'pai', Numpad1: 'pai', Digit2: 'mae',
    Numpad2: 'mae', Digit3: 'filho', Numpad3: 'filho' }[event.code];
  if (characterKey) {
    event.preventDefault();
    selectCharacter(characterKey);
    return;
  }

  if ((event.key === 'e' || event.key === 'E') && state.pendingHideConfirmation) {
    event.preventDefault();
    confirmHide();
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
  if (isObservingSeeker()) state.orbitOffset -= event.movementX * 0.0015;
  else state.yaw -= event.movementX * 0.0015;
  state.pitch = clamp(state.pitch + event.movementY * 0.0012, -MAX_CAMERA_PITCH, MAX_CAMERA_PITCH);
});

canvas.addEventListener('click', (event) => {
  if (event.button !== 0) return;

  const phase = state.currentState?.phase;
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

  // mouse já travado: clique captura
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

confirmBtn.addEventListener('click', confirmHide);
cancelBtn.addEventListener('click', closeConfirmationDialog);

characterPicker.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-character]');
  if (button) selectCharacter(button.dataset.character);
});

/* ---------- Loop principal ---------- */
function animate() {
  const now = performance.now();
  const deltaTime = Math.min((now - lastFrame) / 1000, 0.033);
  lastFrame = now;
  gameTime += deltaTime;

  updateMovement(deltaTime);
  sendPlayerState();
  updateCamera(deltaTime);
  animateObjects();
  updateLobby();
  drawScene();
  requestAnimationFrame(animate);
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

function init() {
  const names = Object.keys(TEXTURE_SRC);
  Promise.all([
    fetch(OBJ_SRC).then((r) => { if (!r.ok) throw new Error(`OBJ não encontrado (${OBJ_SRC})`); return r.text(); }),
    ...names.map((n) => loadImage(TEXTURE_SRC[n])),
  ]).then((res) => {
    const images = {};
    names.forEach((n, i) => { images[n] = res[i + 1]; });
    if (!initGL()) return;
    configScene(res[0], images);
    buildHouse();
    connectSocket();
    requestAnimationFrame(animate);
  }).catch((err) => setBanner(`Erro ao carregar recursos: ${err.message}`));
}

init();