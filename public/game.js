/* Hide & Seek 3D — WebGL puro + Math.js (sem Three.js).
   Depende de webgl-base.js (getGL, createShader, createProgram,
   createPerspective, createCamera, helpers de matriz e parseOBJ). */

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = { pai: 'Pai', mae: 'Mãe', filho: 'Filho' };
const FAMILY_COLORS = { pai: '#2D6CDF', mae: '#D94D5F', filho: '#2EA76E' };
const ROLE_REVEAL_SPIN_MS = 2000;
const MAX_TEXTURE_SIZE = 1024;
const MAX_SEEKER_SHOTS = 5;
const CAPTURE_RANGE = 4;
const FRAME_INTERVAL_MS = 1000 / 60;
const REMOTE_INTERPOLATION_DELAY_MS = 120;
const LOCAL_POSITION_RECONCILIATION_THRESHOLD = 2;
const MAX_RENDER_SCALE = 1.25;
const MIN_RENDER_SCALE = 0.65;

// Arquivos de recurso (relativos a /public)
const OBJ_SRC = 'models/cube.obj';
const HOUSE_GLB_SRC = 'models/casa.glb';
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
const shotsCounter = document.getElementById('shotsCounter');
const shotsRemaining = document.getElementById('shotsRemaining');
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
let cubeMesh = null;
let houseMesh = null;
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
const POINT_LIGHTS = [
  { pos: [0, 4, 0], color: [0.65, 0.46, 0.29] },
  { pos: [-5, 3.5, 0], color: [0.34, 0.24, 0.15] },
  { pos: [5, 3.5, 0], color: [0.34, 0.24, 0.15] },
];
const POINT_LIGHT_POSITIONS = new Float32Array(POINT_LIGHTS.flatMap((light) => light.pos));
const POINT_LIGHT_COLORS = new Float32Array(POINT_LIGHTS.flatMap((light) => light.color));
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
  remoteSnapshots: [],
  controlledMesh: null,
  pendingHideConfirmation: false,
  controllingCharacter: false,
  yaw: 0,
  pitch: 0.25,
  hiderFirstPerson: true,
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
  jumpRequested: false,
  verticalVelocity: 0,
  jumpHeight: 0,
  grounded: true,
};

const worldBounds = { minX: -14, maxX: 14, minZ: -14, maxZ: 14 };
const playerHalfSize = 0.64;
const PLAYER_HEIGHT = 1.21;
const FIRST_PERSON_EYE_HEIGHT = 0.9;
let FLOOR_TOP = -0.2;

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
  gl.getExtension('OES_element_index_uint');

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
    'materialAlpha',
    'unlit', 'shininess', 'viewPos', 'sunDir']
    .forEach((name) => { U[name] = gl.getUniformLocation(prog, name); });
  U.lightPos = gl.getUniformLocation(prog, 'lightPos[0]');
  U.lightColor = gl.getUniformLocation(prog, 'lightColor[0]');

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

    const material = parsed.materials[part.materialIndex];
    return {
      buffer,
      indexBuffer,
      count: part.indices.length,
      color: material?.color?.slice(0, 3) || [1, 1, 1],
      alpha: material?.alphaMode === 'BLEND' ? material.color[3] : 1,
      blend: material?.alphaMode === 'BLEND',
      texture: material?.textureIndex === null || material?.textureIndex === undefined
        ? null : gltfTextures[material.textureIndex],
      bounds: part.bounds,
    };
  }).sort((a, b) => Number(a.blend) - Number(b.blend));
  return { parts };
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

function configScene(cubeText, parsedHouse, houseImages, images) {
  cubeMesh = createMesh(cubeText, { unitBox: true });
  houseMesh = createGLBMesh(parsedHouse, houseImages);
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

function buildHouse(objects) {
  if (!objects.length) throw new Error('O GLB da casa não contém malhas com vértices.');

  const floor = objects.reduce((largest, object) => {
    const area = (object.max[0] - object.min[0]) * (object.max[2] - object.min[2]);
    const largestArea = (largest.max[0] - largest.min[0]) * (largest.max[2] - largest.min[2]);
    return area > largestArea ? object : largest;
  });
  FLOOR_TOP = floor.max[1];
  worldBounds.minX = floor.min[0] + playerHalfSize;
  worldBounds.maxX = floor.max[0] - playerHalfSize;
  worldBounds.minZ = floor.min[2] + playerHalfSize;
  worldBounds.maxZ = floor.max[2] - playerHalfSize;

  staticObjects.push(createObject([0, 0, 0], [1, 1, 1], 0xc8c4bd, {
    mesh: houseMesh, shininess: 16,
  }));

  objects.forEach((object) => {
    if (object === floor) return;
    const x = (object.min[0] + object.max[0]) / 2;
    const z = (object.min[2] + object.max[2]) / 2;
    const collider = {
      x,
      z,
      halfX: (object.max[0] - object.min[0]) / 2,
      halfZ: (object.max[2] - object.min[2]) / 2,
      bottom: object.min[1] - FLOOR_TOP,
      top: object.max[1] - FLOOR_TOP,
    };
    if (collider.halfX <= 0 || collider.halfZ <= 0 || collider.top <= 0) return;
    colliders.push(collider);
    raycastBlockers.push({
      min: object.min.slice(),
      max: object.max.slice(),
    });
  });

  // marcador da fonte de luz (objeto animado: orbita e gira) — sem iluminação
  lamp = createObject([0, 4, 0], [0.25, 0.25, 0.25], 0xffd49a, { unlit: true });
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
    const isLocal = player.id === state.localPlayerId;
    const jumpHeight = Number.isFinite(player.position.y) ? player.position.y : 0;
    const targetPos = [
      player.position.x,
      FLOOR_TOP + 1.21 / 2 + jumpHeight,
      player.position.z,
    ];
    const resetLocalPosition = state.resetLocalPosition
      || (state.currentState?.phase !== 'seek' && state.currentState?.role === 'seeker');
    if (isLocal && resetLocalPosition) {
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
      if (!mesh.targetPos || state.resetLocalPosition) mesh.pos = targetPos.slice();
      mesh.targetPos = targetPos;
    }
    mesh.color = rgb(player.role === 'seeker' ? '#f5d142' : '#c084fc');
    mesh.rotY = player.rotationY || 0;
    mesh.visible = player.id !== state.localPlayerId
      && (state.currentState?.phase === 'hide' || player.role === 'seeker');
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
    mesh.pos = [position.x, FLOOR_TOP + PLAYER_HEIGHT / 2 + position.y, position.z];

    const start = pair.before.players.get(playerId);
    const end = pair.after.players.get(playerId);
    const from = start || end;
    const to = end || start;
    const yawDelta = Math.atan2(
      Math.sin(to.rotationY - from.rotationY),
      Math.cos(to.rotationY - from.rotationY),
    );
    mesh.rotY = from.rotationY + yawDelta * pair.amount;
  });
  FAMILY.forEach((member) => {
    const mesh = state.familyMeshes[member];
    const locallyControlled = state.controllingCharacter
      && state.currentState?.role === 'hider'
      && state.currentState?.currentCharacter === member;
    if (!mesh?.visible) return;
    if (locallyControlled) {
      const localMesh = getLocalMesh();
      if (localMesh) mesh.pos = localMesh.pos.slice();
      return;
    }
    const position = interpolatePosition(pair, 'family', member);
    if (position) {
      mesh.pos = [position.x, FLOOR_TOP + PLAYER_HEIGHT / 2 + position.y, position.z];
    }
  });
}

function setFirstPersonCamera(localMesh, fallbackTarget) {
  const eye = localMesh
    ? [localMesh.pos[0], localMesh.pos[1] + FIRST_PERSON_EYE_HEIGHT, localMesh.pos[2]]
    : fallbackTarget.slice();
  const look = [-Math.sin(state.cameraYaw), -Math.tan(state.cameraPitch), -Math.cos(state.cameraYaw)];
  camera.pos = eye;
  camera.target = [eye[0] + look[0], eye[1] + look[1], eye[2] + look[2]];
  const length = Math.hypot(look[0], look[1], look[2]);
  camLook = [look[0] / length, look[1] / length, look[2] / length];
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
      ? `Posicione e esconda o ${FAMILY_LABELS[currentState.currentCharacter]} · Q alterna a câmera.`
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
    objective = `Encontrados: ${currentState.foundCount}/${currentState.assignedCount || 3}`;
  } else if (currentState.phase === 'seek' && currentState.role === 'hider') {
    objective = state.controllingCharacter
      ? 'W/A/S/D move · Q alterna a câmera · E confirma e volta ao procurador.'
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
  crosshair.style.display = currentState.phase === 'seek' && currentState.role === 'seeker'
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
    setBanner(`Sorteio concluído: você será ${roleText.toLowerCase()}!`);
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
  lobbyPlayers.textContent = `Jogadores: ${currentState.playerCount}/4`;

  if (isWaiting) {
    const readyCount = (currentState.players || []).filter((player) => player.ready).length;
    lobbyMessage.textContent = `Todos confirmem com E e depois Enter para sortear o procurador. Prontos: ${readyCount}/${currentState.playerCount}`;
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
  const phase = state.currentState?.phase;
  if (phase === 'lobby') {
    if (state.currentState?.lobbyReady) return;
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
      payload: { x: localMesh.pos[0], z: localMesh.pos[2], y: state.jumpHeight, rotationY: localMesh.rotY },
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
    && ((currentState?.phase === 'hide' && currentState.role === 'hider'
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

function getSupportHeight(x, z, jumpHeight) {
  let supportHeight = 0;
  colliders.forEach((collider) => {
    if (collider.top >= 6) return;
    const overCollider = Math.abs(x - collider.x) < collider.halfX + playerHalfSize
      && Math.abs(z - collider.z) < collider.halfZ + playerHalfSize;
    if (overCollider
      && collider.top <= jumpHeight + 0.12
      && collider.top > supportHeight) {
      supportHeight = collider.top;
    }
  });
  return supportHeight;
}

function getLandingHeight(x, z, previousHeight, nextHeight) {
  let supportHeight = previousHeight >= 0 && nextHeight <= 0 ? 0 : -Infinity;
  colliders.forEach((collider) => {
    if (collider.top >= 6) return;
    const overCollider = Math.abs(x - collider.x) < collider.halfX + playerHalfSize
      && Math.abs(z - collider.z) < collider.halfZ + playerHalfSize;
    if (overCollider
      && collider.top <= previousHeight + 0.12
      && collider.top >= nextHeight - 0.12
      && collider.top > supportHeight) {
      supportHeight = collider.top;
    }
  });
  return supportHeight;
}

function getCeilingHeight(x, z, jumpHeight) {
  let ceilingHeight = Infinity;
  colliders.forEach((collider) => {
    const overCollider = Math.abs(x - collider.x) < collider.halfX + playerHalfSize
      && Math.abs(z - collider.z) < collider.halfZ + playerHalfSize;
    if (overCollider
      && collider.bottom >= jumpHeight + PLAYER_HEIGHT
      && collider.top > jumpHeight + 0.05) {
      ceilingHeight = Math.min(ceilingHeight, collider.bottom - PLAYER_HEIGHT);
    }
  });
  return ceilingHeight;
}

function isBlocked(x, z, jumpHeight = state.jumpHeight) {
  const blockedByScene = colliders.some((collider) =>
    Math.abs(x - collider.x) < collider.halfX + playerHalfSize
      && Math.abs(z - collider.z) < collider.halfZ + playerHalfSize
      && collider.bottom < jumpHeight + PLAYER_HEIGHT
      && collider.top > jumpHeight + 0.05,
  );
  if (blockedByScene) return true;

  const currentState = state.currentState;
  if (currentState?.phase !== 'seek' || currentState.role !== 'seeker') return false;

  const characterHalfSize = playerHalfSize + 1.21 / 2;
  return FAMILY.some((member) => {
    const character = currentState.family[member];
    return character.confirmed && !character.found
      && Math.abs(x - character.position.x) < characterHalfSize
      && Math.abs(z - character.position.z) < characterHalfSize;
  });
}

function updateMovement(deltaTime) {
  const localMesh = getLocalMesh();
  if (!localMesh) return;
  if (!canMove()) {
    state.jumpRequested = false;
    return;
  }

  const playerBaseY = FLOOR_TOP + 1.21 / 2;
  const previousSupportHeight = getSupportHeight(
    localMesh.pos[0],
    localMesh.pos[2],
    state.jumpHeight,
  );
  state.grounded = Math.abs(state.jumpHeight - previousSupportHeight) <= 0.12;

  if (state.jumpRequested && state.grounded) {
    state.verticalVelocity = 7.2;
    state.grounded = false;
  }
  state.jumpRequested = false;

  const previousJumpHeight = state.jumpHeight;
  state.verticalVelocity -= 18 * deltaTime;
  state.jumpHeight += state.verticalVelocity * deltaTime;
  if (state.verticalVelocity > 0) {
    const ceilingHeight = getCeilingHeight(
      localMesh.pos[0],
      localMesh.pos[2],
      previousJumpHeight,
    );
    if (state.jumpHeight > ceilingHeight) {
      state.jumpHeight = ceilingHeight;
      state.verticalVelocity = 0;
    }
  }

  let supportHeight = getLandingHeight(
    localMesh.pos[0],
    localMesh.pos[2],
    previousJumpHeight,
    state.jumpHeight,
  );

  if (state.verticalVelocity <= 0
    && supportHeight >= 0
    && previousJumpHeight >= supportHeight
    && state.jumpHeight <= supportHeight) {
    state.jumpHeight = supportHeight;
    state.verticalVelocity = 0;
  } else if (state.jumpHeight < 0) {
    state.jumpHeight = 0;
    state.verticalVelocity = 0;
  }
  const landedSupportHeight = getSupportHeight(
    localMesh.pos[0],
    localMesh.pos[2],
    state.jumpHeight,
  );
  state.grounded = state.verticalVelocity === 0
    && Math.abs(state.jumpHeight - landedSupportHeight) <= 0.12;
  localMesh.pos[1] = playerBaseY + state.jumpHeight;
  if (state.controlledMesh?.visible) {
    state.controlledMesh.pos = localMesh.pos.slice();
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

  const distance = 5.5 * deltaTime;
  const nextX = clamp(localMesh.pos[0] + dirX * distance, worldBounds.minX, worldBounds.maxX);
  const nextZ = clamp(localMesh.pos[2] + dirZ * distance, worldBounds.minZ, worldBounds.maxZ);

  if (!isBlocked(nextX, localMesh.pos[2], state.jumpHeight)) localMesh.pos[0] = nextX;
  if (!isBlocked(localMesh.pos[0], nextZ, state.jumpHeight)) localMesh.pos[2] = nextZ;

  if (state.verticalVelocity <= 0) {
    const movementSupportHeight = getLandingHeight(
      localMesh.pos[0],
      localMesh.pos[2],
      previousJumpHeight,
      state.jumpHeight,
    );
    if (movementSupportHeight >= 0
      && previousJumpHeight >= movementSupportHeight
      && state.jumpHeight <= movementSupportHeight) {
      state.jumpHeight = movementSupportHeight;
      state.verticalVelocity = 0;
      state.grounded = true;
    }
  }

  if (state.controlledMesh?.visible) {
    state.controlledMesh.pos = localMesh.pos.slice();
  }
}

function updateCamera(deltaTime) {
  const localMesh = getLocalMesh();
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
  const target = [0, 0.55, 0];
  if (followMesh) {
    target[0] += followMesh.pos[0];
    target[1] += followMesh.pos[1];
    target[2] += followMesh.pos[2];
  }

  const smoothing = 1 - Math.exp(-28 * deltaTime);
  if (controllingCharacter) {
    state.cameraYaw = state.yaw;
  } else if (seekerPlayer) {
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

  if (state.currentState?.role === 'seeker'
    || (hiderActive && state.hiderFirstPerson)) {
    setFirstPersonCamera(localMesh, target);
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
      state.jumpHeight = 0;
      state.verticalVelocity = 0;
    }
    recordRemoteSnapshot(nextState);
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

function sendPlayerState() {
  if (state.socket?.readyState !== WebSocket.OPEN || !canMove()) return;
  const localMesh = getLocalMesh();
  if (!localMesh) return;

  const position = {
    x: localMesh.pos[0],
    z: localMesh.pos[2],
    y: state.jumpHeight,
    rotationY: localMesh.rotY,
  };
  const moved = !state.lastSentPosition
    || Math.hypot(position.x - state.lastSentPosition.x, position.z - state.lastSentPosition.z) > 0.02
    || Math.abs(position.y - (state.lastSentPosition.y || 0)) > 0.02
    || Math.abs(position.rotationY - state.lastSentPosition.rotationY) > 0.02;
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
    || state.socket?.readyState !== WebSocket.OPEN
    || state.currentState.shotsRemaining <= 0) {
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
    if (t !== null && t <= CAPTURE_RANGE && t < wallT && t < bestT) {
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
      if (dist <= CAPTURE_RANGE
        && c > bestCos
        && nearestBlockerT(o, u) >= dist - 0.8) {
        bestCos = c;
        hit = member;
      }
    });
  }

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
    mesh.parts.forEach((part) => {
      if (isStatic && !isBoundsVisible(part.bounds, frustumPlanes)) return;
      gl.uniform3fv(U.solidColor, part.color);
      gl.uniform1f(U.useTex, part.texture ? 1 : 0);
      gl.uniform1f(U.materialAlpha, part.alpha);
      gl.bindTexture(gl.TEXTURE_2D, part.texture);
      bindMesh(part);
      if (part.blend) gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_INT, 0);
      if (part.blend) gl.depthMask(true);
    });
    return;
  }

  gl.uniform3fv(U.solidColor, o.color);
  gl.uniform1f(U.useTex, o.tex ? 1 : 0);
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

function animateObjects() {
  // Marcador visual da luz principal; as três fontes são estáticas.
  lamp.pos = POINT_LIGHTS[0].pos.slice();
  lamp.rotY = 0;
  lamp.rotX = 0;
}

function drawScene() {
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  // "up" do professor é um ponto: posição + (0,1,0)
  const view = createCamera(camera.pos, camera.target,
    [camera.pos[0], camera.pos[1] + 1, camera.pos[2]]);
  const viewGL = toGL4(view);
  frustumPlanes = extractFrustumPlanes(multiplyMat4(projGL, viewGL));
  gl.uniformMatrix4fv(U.view, false, viewGL);
  gl.uniformMatrix4fv(U.proj, false, projGL);
  gl.uniform3fv(U.viewPos, camera.pos);
  gl.uniform3fv(U.lightPos, POINT_LIGHT_POSITIONS);
  gl.uniform3fv(U.lightColor, POINT_LIGHT_COLORS);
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
  if (event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) state.jumpRequested = true;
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
    if (!state.pendingHideConfirmation) openConfirmationDialog();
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
  if (isObservingSeeker()) state.orbitOffset -= event.movementX * 0.0015;
  else {
    state.yaw -= event.movementX * 0.0015;
    if (state.controllingCharacter) {
      const localMesh = getLocalMesh();
      if (localMesh) localMesh.rotY = state.yaw;
    }
  }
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
  animateObjects();
  updateLobby();
  drawScene();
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
  Promise.all([
    fetch(OBJ_SRC).then((r) => { if (!r.ok) throw new Error(`OBJ não encontrado (${OBJ_SRC})`); return r.text(); }),
    fetch(HOUSE_GLB_SRC).then((r) => { if (!r.ok) throw new Error(`Modelo não encontrado (${HOUSE_GLB_SRC})`); return r.arrayBuffer(); }),
    ...names.map((n) => loadImage(TEXTURE_SRC[n])),
  ]).then((res) => {
    const parsedHouse = parseGLB(res[1]);
    const usedImageIndices = new Set();
    parsedHouse.parts.forEach((part) => {
      const textureIndex = parsedHouse.materials[part.materialIndex]?.textureIndex;
      if (textureIndex === null || textureIndex === undefined) return;
      const imageIndex = parsedHouse.textures[textureIndex]?.source;
      if (imageIndex !== undefined) usedImageIndices.add(imageIndex);
    });
    return (async () => {
      const houseImages = new Array(parsedHouse.images.length);
      for (const imageIndex of usedImageIndices) {
        const image = parsedHouse.images[imageIndex];
        if (!image) throw new Error(`Imagem glTF ausente: ${imageIndex}`);
        houseImages[imageIndex] = await decodeGLTFImage(image);
      }
      return { resources: res, parsedHouse, houseImages };
    })();
  }).then(({ resources, parsedHouse, houseImages }) => {
    const images = {};
    names.forEach((n, i) => { images[n] = resources[i + 2]; });
    if (!initGL()) return;
    configScene(resources[0], parsedHouse, houseImages, images);
    buildHouse(parsedHouse.bounds);
    connectSocket();
    fpsSampleStartedAt = performance.now();
    requestAnimationFrame(animate);
  }).catch((err) => setBanner(`Erro ao carregar recursos: ${err.message}`));
}

init();