/* ==========================================================================
   Animador dos personagens (Matthew e James)
   --------------------------------------------------------------------------
   1. Lê do GLB o esqueleto (skin), os pesos de cada vértice e as animações.
   2. Calcula a pose do esqueleto a cada quadro (interpolando os keyframes) e
      gera as matrizes dos ossos, que o vertex shader usa para deformar a malha.
   3. Escolhe a animação conforme as teclas:
        W / seta cima ............ correndo para frente
        S / seta baixo ........... correndo para trás
        A / D (setas laterais) ... corrida para a esquerda / direita
        Espaço ................... pulando (se o modelo tiver essa animação)
        Shift (segurar) .......... agachado, só enquanto a tecla estiver pressionada
        B ........................ menu de poses: Em pé, Agachado ou Deitado
      Deitado é um quadro congelado da animação de rastejar; andando deitado,
      o personagem rasteja.
   4. Calcula a caixa de colisão (hitbox) de cada pose a partir da própria malha
      animada, para o corpo agachado/deitado caber onde o corpo em pé não cabe.
   ========================================================================== */

const ANIM_CROSSFADE_SECONDS = 0.18;
const ANIM_TARGET_HEIGHT = 1.21;      // altura do personagem em pé (PLAYER_HEIGHT)
const ANIM_HORIZONTAL_SQUASH = 0.85;  // mesma proporção usada nos modelos estáticos
const ANIM_STAND_HALF_WIDTH = 0.3;    // hitbox em pé = a de antes (PLAYER_COLLISION_HALF_WIDTH)
const ANIM_POSES = ['stand', 'crouch', 'lying'];
const ANIM_POSE_LABELS = { stand: 'Em pé', crouch: 'Agachado', lying: 'Deitado' };
const ANIM_STATES = ['idle', 'run', 'back', 'left', 'right', 'jump', 'crouch', 'crawl', 'lying'];

// Nome do clipe no GLB (sem acento, minúsculo) que serve para cada estado.
const ANIM_CLIP_MATCHERS = {
  idle: (name) => name.includes('idle'),
  run: (name) => name === 'correndo',
  back: (name) => name.includes('tras'),
  left: (name) => name.includes('esquerda'),
  right: (name) => name.includes('direita'),
  jump: (name) => name.includes('pul'),
  crouch: (name) => name.includes('agachado'),
  crawl: (name) => name.includes('rastej'),
};

function normalizeAnimName(name) {
  return String(name || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/* ---------- Matrizes 4x4 (coluna-maior, como o WebGL) ---------- */
function animMat4Identity(out = new Float32Array(16)) {
  out.fill(0);
  out[0] = 1; out[5] = 1; out[10] = 1; out[15] = 1;
  return out;
}

// Inversa de uma matriz afim (última linha 0 0 0 1).
function animMat4InvertAffine(m) {
  const a = m[0], b = m[4], c = m[8];
  const d = m[1], e = m[5], f = m[9];
  const g = m[2], h = m[6], i = m[10];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / det;
  const out = new Float32Array(16);
  out[0] = A * k; out[4] = -(b * i - c * h) * k; out[8] = (b * f - c * e) * k;
  out[1] = B * k; out[5] = (a * i - c * g) * k; out[9] = -(a * f - c * d) * k;
  out[2] = C * k; out[6] = -(a * h - b * g) * k; out[10] = (a * e - b * d) * k;
  out[15] = 1;
  const tx = m[12], ty = m[13], tz = m[14];
  out[12] = -(out[0] * tx + out[4] * ty + out[8] * tz);
  out[13] = -(out[1] * tx + out[5] * ty + out[9] * tz);
  out[14] = -(out[2] * tx + out[6] * ty + out[10] * tz);
  return out;
}

function animMat4Multiply(a, b, out = new Float32Array(16)) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
  for (let column = 0; column < 4; column += 1) {
    const b0 = b[column * 4];
    const b1 = b[column * 4 + 1];
    const b2 = b[column * 4 + 2];
    const b3 = b[column * 4 + 3];
    out[column * 4] = a00 * b0 + a10 * b1 + a20 * b2 + a30 * b3;
    out[column * 4 + 1] = a01 * b0 + a11 * b1 + a21 * b2 + a31 * b3;
    out[column * 4 + 2] = a02 * b0 + a12 * b1 + a22 * b2 + a32 * b3;
    out[column * 4 + 3] = a03 * b0 + a13 * b1 + a23 * b2 + a33 * b3;
  }
  return out;
}

// Matriz local de um nó: T * R * S (quatérnio [x, y, z, w]).
function animMat4FromTRS(t, ti, r, ri, s, si, out) {
  const x = r[ri], y = r[ri + 1], z = r[ri + 2], w = r[ri + 3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = s[si], sy = s[si + 1], sz = s[si + 2];
  out[0] = (1 - (yy + zz)) * sx; out[1] = (xy + wz) * sx; out[2] = (xz - wy) * sx; out[3] = 0;
  out[4] = (xy - wz) * sy; out[5] = (1 - (xx + zz)) * sy; out[6] = (yz + wx) * sy; out[7] = 0;
  out[8] = (xz + wy) * sz; out[9] = (yz - wx) * sz; out[10] = (1 - (xx + yy)) * sz; out[11] = 0;
  out[12] = t[ti]; out[13] = t[ti + 1]; out[14] = t[ti + 2]; out[15] = 1;
  return out;
}

/* ---------- Leitura do GLB ---------- */
// Lê esqueleto, pesos e animações. Retorna null se o GLB não tiver skin (ex.: Lisa).
// Os pesos de cada primitiva saem na mesma ordem das "parts" de parseGLB().
function parseSkinnedGLB(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const jsonLength = view.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder('utf-8').decode(new Uint8Array(arrayBuffer, 20, jsonLength)));
  if (!gltf.skins || !gltf.skins.length) return null;
  const binOffset = 20 + jsonLength + 8;

  const COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  function readAccessor(index) {
    const accessor = gltf.accessors[index];
    const bufferView = gltf.bufferViews[accessor.bufferView];
    const components = COUNTS[accessor.type];
    const type = accessor.componentType;
    const size = type === 5126 || type === 5125 ? 4 : type === 5123 || type === 5122 ? 2 : 1;
    const stride = bufferView.byteStride || components * size;
    const start = binOffset + (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const out = new Float32Array(accessor.count * components);
    for (let element = 0; element < accessor.count; element += 1) {
      for (let component = 0; component < components; component += 1) {
        const offset = start + element * stride + component * size;
        let value = type === 5126 ? view.getFloat32(offset, true)
          : type === 5125 ? view.getUint32(offset, true)
            : type === 5123 ? view.getUint16(offset, true)
              : type === 5122 ? view.getInt16(offset, true)
                : type === 5121 ? view.getUint8(offset) : view.getInt8(offset);
        if (accessor.normalized && type !== 5126) {
          value /= type === 5121 ? 255 : type === 5123 ? 65535 : type === 5120 ? 127 : 32767;
        }
        out[element * components + component] = value;
      }
    }
    return out;
  }

  const nodeCount = gltf.nodes.length;
  const parents = new Int32Array(nodeCount).fill(-1);
  gltf.nodes.forEach((node, index) => {
    (node.children || []).forEach((child) => { parents[child] = index; });
  });
  const rest = { t: new Float32Array(nodeCount * 3), r: new Float32Array(nodeCount * 4), s: new Float32Array(nodeCount * 3) };
  gltf.nodes.forEach((node, index) => {
    rest.t.set(node.translation || [0, 0, 0], index * 3);
    rest.r.set(node.rotation || [0, 0, 0, 1], index * 4);
    rest.s.set(node.scale || [1, 1, 1], index * 3);
  });
  // Ordem em que pais vêm antes dos filhos (para acumular as matrizes de mundo).
  const order = [];
  const scene = gltf.scenes[gltf.scene || 0];
  const visit = (index) => { order.push(index); (gltf.nodes[index].children || []).forEach(visit); };
  scene.nodes.forEach(visit);

  const skin = gltf.skins[0];
  const joints = skin.joints.slice();
  const inverseBind = skin.inverseBindMatrices !== undefined
    ? readAccessor(skin.inverseBindMatrices)
    : (() => { const m = new Float32Array(joints.length * 16); for (let i = 0; i < joints.length; i += 1) animMat4Identity(m.subarray(i * 16, i * 16 + 16)); return m; })();

  // Pesos por vértice: os modelos trazem até 8 ossos (JOINTS_0/1); o shader usa os
  // 4 de maior peso, renormalizados. Formato: [j0 j1 j2 j3 w0 w1 w2 w3] por vértice.
  // Malhas sem pesos presas a um osso (ex.: a pistola filha da mão direita) viram
  // "skin rígida": todos os vértices com peso 1 nesse osso, para seguir a animação.
  const primitiveSkins = [];
  const primitiveRigidJoints = [];   // osso da peça rígida (ou -1) por primitiva
  const visitMeshes = (index, jointAncestor = -1) => {
    const node = gltf.nodes[index];
    const jointIndex = joints.indexOf(index);
    const attachedJoint = jointIndex >= 0 ? jointIndex : jointAncestor;
    if (node.mesh !== undefined) {
      gltf.meshes[node.mesh].primitives.forEach((primitive) => {
        const attributes = primitive.attributes;
        if (attributes.JOINTS_0 === undefined) {
          if (attachedJoint < 0 || node.skin !== undefined) {
            primitiveSkins.push(null);
            primitiveRigidJoints.push(-1);
            return;
          }
          const rigidCount = gltf.accessors[attributes.POSITION].count;
          const rigid = new Float32Array(rigidCount * 8);
          for (let vertex = 0; vertex < rigidCount; vertex += 1) {
            rigid[vertex * 8] = attachedJoint;
            rigid[vertex * 8 + 4] = 1;
          }
          primitiveSkins.push(rigid);
          primitiveRigidJoints.push(attachedJoint);
          return;
        }
        const sets = [];
        for (let set = 0; attributes[`JOINTS_${set}`] !== undefined; set += 1) {
          sets.push({ joints: readAccessor(attributes[`JOINTS_${set}`]), weights: readAccessor(attributes[`WEIGHTS_${set}`]) });
        }
        const vertexCount = gltf.accessors[attributes.JOINTS_0].count;
        const skinData = new Float32Array(vertexCount * 8);
        const candidates = [];
        for (let vertex = 0; vertex < vertexCount; vertex += 1) {
          candidates.length = 0;
          sets.forEach((set) => {
            for (let k = 0; k < 4; k += 1) {
              const weight = set.weights[vertex * 4 + k];
              if (weight > 0) candidates.push([set.joints[vertex * 4 + k], weight]);
            }
          });
          candidates.sort((a, b) => b[1] - a[1]);
          let total = 0;
          for (let k = 0; k < 4 && k < candidates.length; k += 1) total += candidates[k][1];
          for (let k = 0; k < 4; k += 1) {
            const candidate = candidates[k];
            skinData[vertex * 8 + k] = candidate ? candidate[0] : 0;
            skinData[vertex * 8 + 4 + k] = candidate && total > 0 ? candidate[1] / total : (k === 0 ? 1 : 0);
          }
        }
        primitiveSkins.push(skinData);
        primitiveRigidJoints.push(-1);
      });
    }
    (node.children || []).forEach((child) => visitMeshes(child, attachedJoint));
  };
  scene.nodes.forEach((root) => visitMeshes(root));

  const clips = {};
  (gltf.animations || []).forEach((animation, animationIndex) => {
    let duration = 0;
    const channels = animation.channels.map((channel) => {
      const sampler = animation.samplers[channel.sampler];
      const times = readAccessor(sampler.input);
      const values = readAccessor(sampler.output);
      duration = Math.max(duration, times[times.length - 1] || 0);
      const path = channel.target.path;
      return {
        node: channel.target.node,
        path,
        size: path === 'rotation' ? 4 : 3,
        interpolation: sampler.interpolation || 'LINEAR',
        times,
        values,
      };
    }).filter((channel) => channel.node !== undefined && channel.path !== 'weights');
    const name = animation.name || `anim${animationIndex}`;
    clips[normalizeAnimName(name)] = { name, duration, channels };
  });

  // Nome do osso sem o prefixo do Mixamo ("mixamorig:LeftArm" -> "leftarm").
  const names = gltf.nodes.map((node) => normalizeAnimName(node.name).replace(/^.*:/, ''));
  return { nodeCount, parents, rest, order, joints, inverseBind, primitiveSkins, primitiveRigidJoints, clips, names };
}

/* ---------- Quatérnios [x, y, z, w] ---------- */
function quatMultiply(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

function quatInverse(q) {
  return [-q[0], -q[1], -q[2], q[3]];
}

function quatAxisAngle(axis, angle) {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
}

/* ---------- Amostragem de pose ---------- */
function createPoseBuffer(skeleton) {
  return {
    t: skeleton.rest.t.slice(),
    r: skeleton.rest.r.slice(),
    s: skeleton.rest.s.slice(),
  };
}

function copyPose(from, to) {
  to.t.set(from.t); to.r.set(from.r); to.s.set(from.s);
}

function sampleClipInto(clip, time, pose) {
  clip.channels.forEach((channel) => {
    const { times, values, size } = channel;
    const target = channel.path === 'translation' ? pose.t : channel.path === 'rotation' ? pose.r : pose.s;
    const base = channel.node * size;
    const cubic = channel.interpolation === 'CUBICSPLINE';
    const stride = cubic ? size * 3 : size;
    const valueOffset = cubic ? size : 0;   // em CUBICSPLINE o valor fica entre as tangentes
    const last = times.length - 1;
    if (time <= times[0] || last === 0) {
      for (let k = 0; k < size; k += 1) target[base + k] = values[valueOffset + k];
      return;
    }
    if (time >= times[last]) {
      for (let k = 0; k < size; k += 1) target[base + k] = values[last * stride + valueOffset + k];
      return;
    }
    let low = 0;
    let high = last;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (times[middle] <= time) low = middle; else high = middle;
    }
    const a = low * stride + valueOffset;
    const b = high * stride + valueOffset;
    if (channel.interpolation === 'STEP') {
      for (let k = 0; k < size; k += 1) target[base + k] = values[a + k];
      return;
    }
    const t = (time - times[low]) / (times[high] - times[low]);
    if (size === 4) {
      slerpInto(values, a, values, b, t, target, base);
    } else {
      for (let k = 0; k < 3; k += 1) target[base + k] = values[a + k] + (values[b + k] - values[a + k]) * t;
    }
  });
}

function slerpInto(qa, ia, qb, ib, t, out, io) {
  let bx = qb[ib], by = qb[ib + 1], bz = qb[ib + 2], bw = qb[ib + 3];
  const ax = qa[ia], ay = qa[ia + 1], az = qa[ia + 2], aw = qa[ia + 3];
  let cos = ax * bx + ay * by + az * bz + aw * bw;
  if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  let wa = 1 - t;
  let wb = t;
  if (cos < 0.9995) {
    const angle = Math.acos(cos);
    const sin = Math.sin(angle);
    wa = Math.sin((1 - t) * angle) / sin;
    wb = Math.sin(t * angle) / sin;
  }
  const x = ax * wa + bx * wb, y = ay * wa + by * wb, z = az * wa + bz * wb, w = aw * wa + bw * wb;
  const length = Math.hypot(x, y, z, w) || 1;
  out[io] = x / length; out[io + 1] = y / length; out[io + 2] = z / length; out[io + 3] = w / length;
}

// out = a misturado com b (peso w de b), usado no crossfade entre animações.
function blendPoses(a, b, w, out) {
  for (let i = 0; i < a.t.length; i += 1) {
    out.t[i] = a.t[i] + (b.t[i] - a.t[i]) * w;
    out.s[i] = a.s[i] + (b.s[i] - a.s[i]) * w;
  }
  for (let i = 0; i < a.r.length; i += 4) slerpInto(a.r, i, b.r, i, w, out.r, i);
}

/* ---------- Modelo animado (um por personagem) ---------- */
class AnimatedCharacterModel {
  // options: { targetHeight (altura em pé), standHalfWidth (hitbox em pé) }
  constructor(skeleton, parts, options = {}) {
    this.targetHeight = options.targetHeight || ANIM_TARGET_HEIGHT;
    this.standHalfWidth = options.standHalfWidth || ANIM_STAND_HALF_WIDTH;
    this.skeleton = skeleton;
    this.parts = parts;                // parts do parseGLB (posições na pose de ligação)
    this.clips = {};
    Object.keys(ANIM_CLIP_MATCHERS).forEach((state) => {
      const key = Object.keys(skeleton.clips).find((name) => ANIM_CLIP_MATCHERS[state](name));
      if (key) this.clips[state] = skeleton.clips[key];
    });
    // Sem corrida lateral (ou para trás) no GLB, usa a corrida para frente.
    ['left', 'right', 'back'].forEach((state) => {
      if (!this.clips[state] && this.clips.run) this.clips[state] = this.clips.run;
    });
    this.hipsNode = skeleton.joints[0];
    this.worldScratch = new Array(skeleton.nodeCount).fill(null).map(() => new Float32Array(16));
    this.localScratch = new Float32Array(16);
    this.tempMatrix = new Float32Array(16);
    this.prepareRigidParts();

    // Normalização: a pose parada (Idle) fica com 1,21 m de altura, centralizada na
    // origem (mesmo critério de normalizeCharacterModel para os modelos estáticos).
    const idlePose = this.samplePose('idle', 0);
    const idleBounds = this.computeSkinnedBounds(idlePose, animMat4Identity());
    const height = idleBounds.max[1] - idleBounds.min[1];
    const scale = this.targetHeight / height;
    const center = idleBounds.min.map((value, axis) => (value + idleBounds.max[axis]) / 2);
    this.normalization = this.makeNormalization(scale, center, [0, 0]);
    this.standHipsY = idlePose.t[this.hipsNode * 3 + 1];

    // Deitado: um quadro da animação de rastejar é congelado e transformado em pose
    // deitada (de bruços): pernas e coluna esticadas, quadril girado 90° para frente e
    // braços apontando para frente, rente ao chão. Andando deitado, os braços seguem a
    // animação de rastejar sobre esse corpo deitado.
    this.lyingTime = 0;
    this.idlePose = idlePose;
    const find = (name) => skeleton.joints.find((node) => skeleton.names[node] === name);
    this.proneStraight = ['spine', 'spine1', 'spine2', 'neck',
      'leftupleg', 'leftleg', 'leftfoot', 'lefttoebase',
      'rightupleg', 'rightleg', 'rightfoot', 'righttoebase'].map(find).filter((node) => node !== undefined);
    this.proneArms = ['leftarm', 'rightarm'].map(find).filter((node) => node !== undefined);
    this.proneOffset = [0, 0, 0];
    if (this.clips.crawl) {
      let best = Infinity;
      const samples = 16;
      for (let i = 0; i < samples; i += 1) {
        const time = this.clips.crawl.duration * i / samples;
        const bounds = this.computeSkinnedBounds(this.samplePose('crawl', time), animMat4Identity());
        if (bounds.max[1] - bounds.min[1] < best) { best = bounds.max[1] - bounds.min[1]; this.lyingTime = time; }
      }
      // Deslocamento do quadril para o corpo deitado ficar centrado na posição do
      // personagem e encostado no chão (mesma altura dos pés da pose em pé).
      const lyingBounds = this.computeSkinnedBounds(this.samplePose('lying', 0), animMat4Identity());
      this.proneOffset = [
        center[0] - (lyingBounds.min[0] + lyingBounds.max[0]) / 2,
        idleBounds.min[1] - lyingBounds.min[1],
        center[2] - (lyingBounds.min[2] + lyingBounds.max[2]) / 2,
      ];
    }

    // Caixas de cada pose no espaço do modelo (antes de girar pelo yaw).
    this.poseBoxes = {
      stand: this.boxFromBounds(idleBounds, this.normalization, 'stand'),
      crouch: this.clips.crouch
        ? this.boxFromBounds(this.computeSkinnedBounds(this.samplePose('crouch', 0), animMat4Identity()), this.normalization, 'crouch')
        : null,
      lying: this.clips.crawl
        ? this.boxFromBounds(this.computeSkinnedBounds(this.samplePose('lying', 0), animMat4Identity()), this.normalization, 'lying')
        : null,
    };
  }

  // As peças rígidas (pistola) vêm do parseGLB na pose de repouso dos nós, que pode não
  // ser a pose de ligação dos ossos. Leva os vértices para o espaço de ligação:
  // v' = (mundo_repouso(osso) · IBM(osso))⁻¹ · v, para o skinning devolvê-los à mão.
  prepareRigidParts() {
    const restMatrices = this.computeJointMatrices(
      createPoseBuffer(this.skeleton), animMat4Identity(),
      new Float32Array(this.skeleton.joints.length * 16),
    );
    this.parts.forEach((part) => {
      if (!(part.rigidJoint >= 0) || part.rigidPrepared) return;
      const rest = restMatrices.subarray(part.rigidJoint * 16, part.rigidJoint * 16 + 16);
      const inv = animMat4InvertAffine(rest);
      const data = part.data;
      for (let v = 0; v < data.length; v += 8) {
        const x = data[v], y = data[v + 1], z = data[v + 2];
        data[v] = inv[0] * x + inv[4] * y + inv[8] * z + inv[12];
        data[v + 1] = inv[1] * x + inv[5] * y + inv[9] * z + inv[13];
        data[v + 2] = inv[2] * x + inv[6] * y + inv[10] * z + inv[14];
        // Normal: inversa-transposta de inv = transposta da parte linear de rest.
        const nx = data[v + 3], ny = data[v + 4], nz = data[v + 5];
        const rx = rest[0] * nx + rest[1] * ny + rest[2] * nz;
        const ry = rest[4] * nx + rest[5] * ny + rest[6] * nz;
        const rz = rest[8] * nx + rest[9] * ny + rest[10] * nz;
        const length = Math.hypot(rx, ry, rz) || 1;
        data[v + 3] = rx / length; data[v + 4] = ry / length; data[v + 5] = rz / length;
      }
      part.rigidPrepared = true;
    });
  }

  makeNormalization(scale, center, shift) {
    // N = T(shift) * S(0,85s, s, 0,85s) * T(-centro): pés da pose Idle em y = -0,605.
    const matrix = animMat4Identity();
    matrix[0] = scale * ANIM_HORIZONTAL_SQUASH;
    matrix[5] = scale;
    matrix[10] = scale * ANIM_HORIZONTAL_SQUASH;
    matrix[12] = -center[0] * scale * ANIM_HORIZONTAL_SQUASH + shift[0];
    matrix[13] = -center[1] * scale;
    matrix[14] = -center[2] * scale * ANIM_HORIZONTAL_SQUASH + shift[1];
    return matrix;
  }

  boxFromBounds(rawBounds, normalization, pose) {
    const transform = (point) => [
      normalization[0] * point[0] + normalization[12],
      normalization[5] * point[1] + normalization[13],
      normalization[10] * point[2] + normalization[14],
    ];
    const min = transform(rawBounds.min);
    const max = transform(rawBounds.max);
    const height = max[1] - (-this.targetHeight / 2);   // do chão (pés) até o topo
    if (pose === 'stand') return { min, max, height: this.targetHeight };
    return { min, max, height: Math.max(0.25, height) };
  }

  hasPoses() {
    return Boolean(this.clips.crouch && this.clips.crawl);
  }

  hasCrawl() {
    return Boolean(this.clips.crawl);
  }

  samplePose(state, time, pose = createPoseBuffer(this.skeleton)) {
    const clip = this.clips[state === 'lying' ? 'crawl' : state] || this.clips.idle;
    if (clip) sampleClipInto(clip, state === 'lying' ? this.lyingTime : time, pose);
    if (state === 'jump') pose.t[this.hipsNode * 3 + 1] = this.standHipsY;   // o pulo físico já sobe o corpo
    if ((state === 'lying' || state === 'crawl') && this.clips.crawl) this.applyProne(pose);
    return pose;
  }

  // Rotação acumulada (mundo do modelo) de um nó, só com os quatérnios da pose.
  worldRotation(pose, node) {
    const chain = [];
    for (let current = node; current >= 0; current = this.skeleton.parents[current]) chain.push(current);
    let rotation = [0, 0, 0, 1];
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      rotation = quatMultiply(rotation, Array.from(pose.r.subarray(chain[i] * 4, chain[i] * 4 + 4)));
    }
    return rotation;
  }

  // Gira um nó por delta (no espaço do modelo) mantendo os filhos presos a ele:
  // local' = pai⁻¹ · delta · pai · local.
  rotateNodeInModelSpace(pose, node, delta) {
    const parentRotation = this.worldRotation(pose, this.skeleton.parents[node]);
    const local = Array.from(pose.r.subarray(node * 4, node * 4 + 4));
    const next = quatMultiply(quatMultiply(quatMultiply(quatInverse(parentRotation), delta), parentRotation), local);
    const length = Math.hypot(...next) || 1;
    pose.r.set(next.map((value) => value / length), node * 4);
  }

  // Transforma o quadro de rastejar (de quatro) em corpo deitado de bruços.
  applyProne(pose) {
    const idle = this.idlePose;
    const hips = this.hipsNode;
    this.proneStraight.forEach((node) => pose.r.set(idle.r.subarray(node * 4, node * 4 + 4), node * 4));
    pose.r.set(idle.r.subarray(hips * 4, hips * 4 + 4), hips * 4);
    // +90° em X: a cabeça (+Y) vai para a frente (+Z) e o peito fica virado para o chão.
    this.rotateNodeInModelSpace(pose, hips, quatAxisAngle([1, 0, 0], Math.PI / 2));
    // Braços: do "apoiado no chão" para "esticados à frente", rente ao chão.
    this.proneArms.forEach((node) => this.rotateNodeInModelSpace(pose, node, quatAxisAngle([1, 0, 0], -Math.PI / 2)));
    for (let k = 0; k < 3; k += 1) pose.t[hips * 3 + k] = idle.t[hips * 3 + k] + this.proneOffset[k];
  }

  // Matrizes dos ossos: pre * mundo(osso) * inversa da pose de ligação.
  computeJointMatrices(pose, pre, out) {
    const { order, parents, joints, inverseBind } = this.skeleton;
    const world = this.worldScratch;
    for (let i = 0; i < order.length; i += 1) {
      const node = order[i];
      animMat4FromTRS(pose.t, node * 3, pose.r, node * 4, pose.s, node * 3, this.localScratch);
      const parent = parents[node];
      if (parent < 0) world[node].set(this.localScratch);
      else animMat4Multiply(world[parent], this.localScratch, world[node]);
    }
    for (let j = 0; j < joints.length; j += 1) {
      animMat4Multiply(world[joints[j]], inverseBind.subarray(j * 16, j * 16 + 16), this.tempMatrix);
      animMat4Multiply(pre, this.tempMatrix, out.subarray(j * 16, j * 16 + 16));
    }
    return out;
  }

  // Caixa da malha deformada (amostra de vértices, na CPU): usada só no carregamento.
  computeSkinnedBounds(pose, pre) {
    const matrices = this.computeJointMatrices(pose, pre, new Float32Array(this.skeleton.joints.length * 16));
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    this.parts.forEach((part) => {
      if (!part.skin) return;
      const { data, skin } = part;
      const vertexCount = data.length / 8;
      for (let v = 0; v < vertexCount; v += 3) {
        const x = data[v * 8], y = data[v * 8 + 1], z = data[v * 8 + 2];
        let px = 0, py = 0, pz = 0;
        for (let k = 0; k < 4; k += 1) {
          const weight = skin[v * 8 + 4 + k];
          if (!weight) continue;
          const m = skin[v * 8 + k] * 16;
          px += weight * (matrices[m] * x + matrices[m + 4] * y + matrices[m + 8] * z + matrices[m + 12]);
          py += weight * (matrices[m + 1] * x + matrices[m + 5] * y + matrices[m + 9] * z + matrices[m + 13]);
          pz += weight * (matrices[m + 2] * x + matrices[m + 6] * y + matrices[m + 10] * z + matrices[m + 14]);
        }
        if (px < min[0]) min[0] = px; if (px > max[0]) max[0] = px;
        if (py < min[1]) min[1] = py; if (py > max[1]) max[1] = py;
        if (pz < min[2]) min[2] = pz; if (pz > max[2]) max[2] = pz;
      }
    });
    return { min, max };
  }

  // Hitbox no mundo para a pose e o giro (rotY do objeto): metades em X/Z alinhadas
  // aos eixos e altura a partir dos pés.
  getHitbox(pose, rotY) {
    if (pose === 'stand' || !this.poseBoxes[pose]) {
      return { height: this.targetHeight, halfX: this.standHalfWidth, halfZ: this.standHalfWidth };
    }
    const box = this.poseBoxes[pose];
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    let halfX = 0;
    let halfZ = 0;
    [[box.min[0], box.min[2]], [box.min[0], box.max[2]], [box.max[0], box.min[2]], [box.max[0], box.max[2]]]
      .forEach(([x, z]) => {
        // Mesma rotação em Y de mRotY: x' = x cos + z sin, z' = -x sin + z cos.
        halfX = Math.max(halfX, Math.abs(x * cos + z * sin));
        halfZ = Math.max(halfZ, Math.abs(-x * sin + z * cos));
      });
    return { height: box.height, halfX: Math.max(0.2, halfX), halfZ: Math.max(0.2, halfZ) };
  }
}

/* ---------- Animador de uma instância (cada boneco na tela tem o seu) ---------- */
class CharacterAnimator {
  constructor(model) {
    this.model = model;
    this.state = 'idle';
    this.time = 0;
    this.current = createPoseBuffer(model.skeleton);
    this.from = createPoseBuffer(model.skeleton);
    this.target = createPoseBuffer(model.skeleton);
    this.fade = 1;
    this.jointMatrices = new Float32Array(model.skeleton.joints.length * 16);
    model.samplePose('idle', 0, this.current);
    this.refreshMatrices();
  }

  setState(state) {
    if (!ANIM_STATES.includes(state)) state = 'idle';
    if (state === this.state) return;
    copyPose(this.current, this.from);   // transição suave a partir da pose atual
    this.fade = 0;
    this.state = state;
    this.time = 0;
  }

  update(deltaTime) {
    const clip = this.model.clips[this.state === 'lying' ? 'crawl' : this.state] || this.model.clips.idle;
    if (clip && clip.duration > 0) this.time = (this.time + deltaTime) % clip.duration;   // loop
    this.model.samplePose(this.state, this.time, this.target);
    if (this.fade < 1) {
      this.fade = Math.min(1, this.fade + deltaTime / ANIM_CROSSFADE_SECONDS);
      blendPoses(this.from, this.target, this.fade, this.current);
    } else {
      copyPose(this.target, this.current);
    }
    this.refreshMatrices();
  }

  refreshMatrices() {
    this.model.computeJointMatrices(this.current, this.model.normalization, this.jointMatrices);
  }
}

/* ---------- Controle pelo teclado + menu de poses ---------- */
const Animador = {
  menuPose: 'stand',      // escolhida no menu (B); só muda pelo menu
  crouchHeld: false,      // Shift pressionado
  activePose: 'stand',    // pose em uso (pode ficar presa se não houver espaço para levantar)
  menuOpen: false,
  hooks: null,
  menu: null,

  // hooks: { canUsePoses(), modelHasPoses(), canFitPose(pose), onChange(), poseMode() }
  // poseMode(): 'hider' (menu B + Shift agacha) ou 'seeker' (sem menu; Shift rasteja).
  // getPosePreview(pose): imagem (dataURL) do personagem do jogador congelado na pose.
  init(hooks) {
    this.hooks = hooks;
    this.buildMenu();
    document.addEventListener('keydown', (event) => this.onKeyDown(event), true);
    document.addEventListener('keyup', (event) => this.onKeyUp(event), true);
    window.addEventListener('blur', () => { this.crouchHeld = false; });
  },

  buildMenu() {
    const menu = document.createElement('div');
    menu.id = 'poseMenu';
    menu.className = 'poseMenu hidden';
    const title = document.createElement('strong');
    title.textContent = 'Pose do personagem';
    menu.appendChild(title);
    // Um cartão por pose, com o personagem do jogador congelado nela (imagem 3D).
    const cards = document.createElement('div');
    cards.className = 'poseCards';
    ANIM_POSES.forEach((pose, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.pose = pose;
      const image = document.createElement('img');
      image.alt = ANIM_POSE_LABELS[pose];
      image.draggable = false;
      const label = document.createElement('span');
      label.textContent = `${index + 1} · ${ANIM_POSE_LABELS[pose]}`;
      button.append(image, label);
      button.addEventListener('click', () => this.choosePose(pose));
      cards.appendChild(button);
    });
    menu.appendChild(cards);
    const hint = document.createElement('small');
    hint.textContent = 'B fecha · a pose fica até você trocar de novo';
    menu.appendChild(hint);
    document.body.appendChild(menu);
    this.menu = menu;
  },

  onKeyDown(event) {
    if (event.target instanceof HTMLInputElement) return;
    const active = this.hooks?.canUsePoses();
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.crouchHeld = true;
    if (!active) {
      if (this.menuOpen) this.setMenuOpen(false);
      return;
    }
    if (event.code === 'KeyB' && !event.repeat && this.hooks?.poseMode() !== 'seeker') {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.setMenuOpen(!this.menuOpen);
      return;
    }
    if (this.menuOpen) {
      const index = { Digit1: 0, Numpad1: 0, Digit2: 1, Numpad2: 1, Digit3: 2, Numpad3: 2 }[event.code];
      if (index !== undefined) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.choosePose(ANIM_POSES[index]);
      } else if (event.key === 'Escape') {
        event.stopImmediatePropagation();
        this.setMenuOpen(false);
      }
    }
  },

  onKeyUp(event) {
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') this.crouchHeld = false;
  },

  setMenuOpen(open) {
    this.menuOpen = open;
    this.menu.classList.toggle('hidden', !open);
    const hasPoses = this.hooks?.modelHasPoses();
    this.menu.querySelectorAll('button').forEach((button) => {
      button.classList.toggle('selected', button.dataset.pose === this.menuPose);
      button.disabled = !hasPoses && button.dataset.pose !== 'stand';
      if (open) {
        const preview = this.hooks?.getPosePreview?.(button.dataset.pose);
        const image = button.querySelector('img');
        if (preview) image.src = preview;
        image.hidden = !preview;
      }
    });
    if (open && document.pointerLockElement) document.exitPointerLock();
  },

  choosePose(pose) {
    if (!ANIM_POSES.includes(pose)) return;
    if (pose !== 'stand' && !this.hooks?.modelHasPoses()) return;
    this.menuPose = pose;
    this.setMenuOpen(false);
    this.hooks?.onChange();
  },

  // Pose desejada: a do menu; segurando Shift, agacha (se a do menu for "em pé").
  desiredPose() {
    // Procurador: só rasteja, e apenas enquanto segura Shift.
    if (this.hooks?.poseMode() === 'seeker') {
      return this.crouchHeld && this.hooks?.modelHasPoses() ? 'lying' : 'stand';
    }
    if (!this.hooks?.modelHasPoses()) return 'stand';
    if (this.menuPose === 'stand' && this.crouchHeld) return 'crouch';
    return this.menuPose;
  },

  // Chamado a cada quadro: troca de pose só se o corpo couber no lugar (não levanta
  // embaixo da mesa, por exemplo). Retorna a pose em uso.
  updatePose() {
    const desired = this.desiredPose();
    if (desired !== this.activePose) {
      if (this.hooks?.canFitPose(desired)) {
        this.activePose = desired;
      } else if (desired === 'stand' && this.activePose === 'lying' && this.hooks?.canFitPose('crouch')) {
        this.activePose = 'crouch';   // sai do deitado agachando se não der para ficar em pé
      }
    }
    return this.activePose;
  },

  reset() {
    this.menuPose = 'stand';
    this.activePose = 'stand';
    this.crouchHeld = false;
    if (this.menu) this.setMenuOpen(false);
  },

  // Estado de animação a partir da pose e do movimento (forward/sideways em -1..1).
  chooseAnimation(pose, forward, sideways, airborne) {
    if (pose === 'lying') return forward || sideways ? 'crawl' : 'lying';
    if (pose === 'crouch') return 'crouch';
    if (airborne) return 'jump';
    if (forward > 0) return 'run';
    if (forward < 0) return 'back';
    if (sideways < 0) return 'left';
    if (sideways > 0) return 'right';
    return 'idle';
  },

  speedFactor(pose) {
    return pose === 'lying' ? 0.35 : pose === 'crouch' ? 0.5 : 1;
  },
};
