import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js';

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = { pai: 'Pai', mae: 'Mãe', filho: 'Filho' };
const FAMILY_COLORS = { pai: '#2D6CDF', mae: '#D94D5F', filho: '#2EA76E' };
const ROLE_REVEAL_SPIN_MS = 2000;

const canvas = document.getElementById('gameCanvas');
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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9ec9e8);
scene.fog = new THREE.Fog(0x9ec9e8, 24, 55);

const camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1000);
const clock = new THREE.Clock();
const raycaster = new THREE.Raycaster();
const keys = new Set();
const colliders = [];
const raycastBlockers = [];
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

function addWall(x, z, width, depth, height = HOUSE_WALL_HEIGHT) {
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color: 0x8b5e34, roughness: 0.9 }),
  );
  wall.position.set(x, FLOOR_TOP + height / 2, z);
  scene.add(wall);
  raycastBlockers.push(wall);
  colliders.push({ x, z, halfX: width / 2, halfZ: depth / 2 });
}

function addFurniture(x, z, width, height, depth, color) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85 }),
  );
  mesh.position.set(x, FLOOR_TOP + height / 2, z);
  scene.add(mesh);
  raycastBlockers.push(mesh);
  colliders.push({ x, z, halfX: width / 2, halfZ: depth / 2 });
}

function buildHouse() {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a583e, 1.5));
  const sunlight = new THREE.DirectionalLight(0xffffff, 1.1);
  sunlight.position.set(10, 20, 10);
  scene.add(sunlight);

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(32, 0.6, 32),
    new THREE.MeshStandardMaterial({ color: 0xd9b38c, roughness: 0.9 }),
  );
  floor.position.y = -0.5;
  scene.add(floor);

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

  const rug = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 0.05, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x9f4b4b, roughness: 1 }),
  );
  rug.position.set(0, FLOOR_TOP + 0.025, -3.2);
  scene.add(rug);

  const ceiling = new THREE.Mesh(
    new THREE.BoxGeometry(20, 0.4, 20),
    new THREE.MeshStandardMaterial({ color: 0x5b3a25, roughness: 0.95, side: THREE.DoubleSide }),
  );
  ceiling.position.set(0, FLOOR_TOP + HOUSE_WALL_HEIGHT + 0.2, 0);
  scene.add(ceiling);
}

function createCube(color, member = null) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.1, 1.1, 1.1),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
  );
  mesh.userData.member = member;
  scene.add(mesh);
  return mesh;
}

function getLocalMesh() {
  return state.playerMeshes.get(state.localPlayerId);
}

function ensureActors() {
  const players = state.currentState?.players || [];
  const activeIds = new Set(players.map((player) => player.id));

  players.forEach((player) => {
    if (!state.playerMeshes.has(player.id)) {
      const color = player.role === 'seeker' ? '#f5d142' : '#c084fc';
      const mesh = createCube(color);
      mesh.scale.setScalar(1.1);
      state.playerMeshes.set(player.id, mesh);
    }

    const mesh = state.playerMeshes.get(player.id);
    if (player.id !== state.localPlayerId || state.resetLocalPosition) {
      mesh.position.set(player.position.x, FLOOR_TOP + 1.21 / 2, player.position.z);
    }
    mesh.material.color.set(player.role === 'seeker' ? '#f5d142' : '#c084fc');
    mesh.rotation.y = player.rotationY || 0;
    mesh.visible = player.role === 'seeker' && player.id !== state.localPlayerId;
  });

  state.playerMeshes.forEach((mesh, playerId) => {
    if (!activeIds.has(playerId)) {
      scene.remove(mesh);
      state.playerMeshes.delete(playerId);
    }
  });
  state.resetLocalPosition = false;
}

function ensureFamilyMeshes() {
  FAMILY.forEach((member) => {
    if (!state.familyMeshes[member]) {
      state.familyMeshes[member] = createCube(FAMILY_COLORS[member], member);
    }

    const mesh = state.familyMeshes[member];
    const familyMember = state.currentState?.family?.[member];
    mesh.visible = Boolean(familyMember?.confirmed && !familyMember.found);
    if (mesh.visible) {
      mesh.position.set(familyMember.position.x, FLOOR_TOP + 1.1 / 2, familyMember.position.z);
    }
  });
}

function ensureControlledCharacter() {
  const currentCharacter = state.currentState?.currentCharacter;
  if (!currentCharacter) {
    if (state.controlledMesh) {
      state.controlledMesh.visible = false;
    }
    state.lastCharacter = null;
    return;
  }

  if (!state.controlledMesh) {
    state.controlledMesh = createCube(FAMILY_COLORS[currentCharacter], currentCharacter);
    state.controlledMesh.scale.setScalar(1.1);
  }

  if (state.lastCharacter !== currentCharacter) {
    state.controlledMesh.material.color.set(FAMILY_COLORS[currentCharacter]);
    state.controlledMesh.userData.member = currentCharacter;
    const localMesh = getLocalMesh();
    if (localMesh) {
      state.controlledMesh.position.copy(localMesh.position);
    }
    state.lastCharacter = currentCharacter;
  }

  state.controlledMesh.visible = state.currentState?.phase === 'hide'
    && state.currentState.role === 'hider';
}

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

function canMove() {
  const currentState = state.currentState;
  return !state.pendingHideConfirmation
    && ((currentState?.phase === 'hide' && currentState.role === 'hider'
      && Boolean(currentState.currentCharacter))
      || (currentState?.phase === 'seek' && currentState.role === 'seeker'));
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

  const forward = Number(keys.has('KeyW') || keys.has('ArrowUp'))
    - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const sideways = Number(keys.has('KeyD') || keys.has('ArrowRight'))
    - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  if (forward === 0 && sideways === 0) return;

  const direction = new THREE.Vector3(sideways, 0, -forward).normalize();
  direction.applyAxisAngle(new THREE.Vector3(0, 1, 0), state.yaw);
  const distance = 5.5 * deltaTime;
  const nextX = clamp(localMesh.position.x + direction.x * distance, worldBounds.minX, worldBounds.maxX);
  const nextZ = clamp(localMesh.position.z + direction.z * distance, worldBounds.minZ, worldBounds.maxZ);

  if (!isBlocked(nextX, localMesh.position.z)) {
    localMesh.position.x = nextX;
  }
  if (!isBlocked(localMesh.position.x, nextZ)) {
    localMesh.position.z = nextZ;
  }
  localMesh.rotation.y = state.yaw + Math.PI;

  if (state.controlledMesh?.visible) {
    state.controlledMesh.position.copy(localMesh.position);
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
  const target = new THREE.Vector3(0, 0.55, 0);
  if (followMesh) {
    target.add(followMesh.position);
  }

  const smoothing = 1 - Math.exp(-14 * deltaTime);
  const desiredYaw = seekerPlayer ? seekerPlayer.rotationY - Math.PI : state.yaw;
  const yawDelta = Math.atan2(
    Math.sin(desiredYaw - state.cameraYaw),
    Math.cos(desiredYaw - state.cameraYaw),
  );
  state.cameraYaw += yawDelta * smoothing;
  const targetPitch = Math.tanh(state.pitch) * MAX_CAMERA_PITCH;
  state.cameraPitch += (targetPitch - state.cameraPitch) * smoothing;

  if (state.currentState?.role === 'seeker') {
    const eyePosition = localMesh
      ? localMesh.position.clone().add(new THREE.Vector3(0, 0.9, 0))
      : target;
    const lookDirection = new THREE.Vector3(
      -Math.sin(state.cameraYaw),
      -Math.tan(state.cameraPitch),
      -Math.cos(state.cameraYaw),
    );
    camera.position.copy(eyePosition);
    camera.lookAt(eyePosition.clone().add(lookDirection));
    return;
  }

  const offset = new THREE.Vector3(
    Math.sin(state.cameraYaw) * state.cameraDistance,
    state.cameraHeight,
    Math.cos(state.cameraYaw) * state.cameraDistance,
  );
  camera.position.copy(target).add(offset);
  const lookTarget = target.clone().add(
    new THREE.Vector3(0, -Math.tan(state.cameraPitch) * state.cameraDistance, 0),
  );
  camera.lookAt(lookTarget);
}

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
    x: localMesh.position.x,
    z: localMesh.position.z,
    rotationY: localMesh.rotation.y,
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

function tryCapture() {
  if (state.currentState?.phase !== 'seek' || state.currentState.role !== 'seeker'
    || state.socket?.readyState !== WebSocket.OPEN) {
    return;
  }

  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const targets = FAMILY
    .filter((member) => !state.currentState.family[member].found)
    .map((member) => state.familyMeshes[member])
    .filter((mesh) => mesh?.visible);
  const hits = raycaster.intersectObjects([...raycastBlockers, ...targets], false);
  if (hits.length && hits[0].object.userData.member) {
    state.socket.send(JSON.stringify({
      type: 'capture',
      payload: { member: hits[0].object.userData.member },
    }));
  }
}

window.addEventListener('keydown', (event) => {
  keys.add(event.code);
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
});

window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === canvas) {
    state.yaw -= event.movementX * 0.0015;
    state.pitch = clamp(state.pitch + event.movementY * 0.0012, -5, 5);
    return;
  }

  if (state.previousMouse) {
    state.yaw -= (event.clientX - state.previousMouse.x) * 0.0015;
    state.pitch = clamp(
      state.pitch + (event.clientY - state.previousMouse.y) * 0.0012,
      -5,
      5,
    );
  }
  state.previousMouse = { x: event.clientX, y: event.clientY };
});

canvas.addEventListener('click', (event) => {
  if (event.button !== 0) return;

  const phase = state.currentState?.phase;
  if (!['hide', 'seek'].includes(phase) || state.pendingHideConfirmation) {
    return;
  }
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock?.();
  }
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

function animate() {
  const deltaTime = Math.min(clock.getDelta(), 0.033);
  updateMovement(deltaTime);
  sendPlayerState();
  updateCamera(deltaTime);
  updateLobby();
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

buildHouse();
connectSocket();
animate();
