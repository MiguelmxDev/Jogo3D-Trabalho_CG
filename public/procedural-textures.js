/* ---------- Texturas procedurais da casa ----------
   Pisos e paredes são desenhados em um <canvas> na inicialização, sem arquivos de imagem.
   Todas as texturas são "tileable" (as bordas se encaixam) porque o ruído usa uma grade
   periódica, e têm lados potência de 2 para o WebGL1 repetir (REPEAT) e gerar mipmap.
   Para trocar por fotos, basta colocar o arquivo em TEXTURE_SRC (game.js) com a mesma chave. */

const PROCEDURAL_TEXTURE_SIZE = 512;

// Gerador pseudoaleatório com semente (mulberry32): mesma textura em todo carregamento.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Ruído de valor periódico: grade period x period de valores aleatórios, interpolada
// com smoothstep. Como a grade "dá a volta", a textura repete sem emenda.
function createPeriodicNoise(period, random) {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i += 1) grid[i] = random();
  const smooth = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = u * period;
    const y = v * period;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const at = (gx, gy) => grid[(((gy % period) + period) % period) * period
      + (((gx % period) + period) % period)];
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

// Soma de oitavas (fBm): detalhes finos sobre manchas grandes. Resultado em 0..1.
function createFractalNoise(seed, basePeriod, octaves) {
  const random = seededRandom(seed);
  const layers = [];
  for (let i = 0; i < octaves; i += 1) layers.push(createPeriodicNoise(basePeriod << i, random));
  return (u, v) => {
    let sum = 0;
    let amplitude = 1;
    let total = 0;
    layers.forEach((noise) => {
      sum += noise(u, v) * amplitude;
      total += amplitude;
      amplitude *= 0.5;
    });
    return sum / total;
  };
}

function createTextureCanvas(paintPixel) {
  const size = PROCEDURAL_TEXTURE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const color = [0, 0, 0];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      paintPixel(x / size, y / size, color, x, y);
      const offset = (y * size + x) * 4;
      image.data[offset] = Math.max(0, Math.min(255, color[0]));
      image.data[offset + 1] = Math.max(0, Math.min(255, color[1]));
      image.data[offset + 2] = Math.max(0, Math.min(255, color[2]));
      image.data[offset + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas;
}

// Assoalho de madeira: 8 réguas por textura, cada uma dividida em tábuas de
// comprimentos diferentes, com tom próprio, veios alongados e frestas escuras.
function paintWoodFloor() {
  const random = seededRandom(1207);
  const grain = createFractalNoise(31, 4, 4);
  const rows = 8;
  const planks = [];
  for (let row = 0; row < rows; row += 1) {
    // Pontos de corte em u (0..1); a última tábua continua na primeira (repetição).
    const cuts = [];
    let u = random() * 0.5;
    while (u < 1) { cuts.push(u); u += 0.35 + random() * 0.4; }
    const tones = cuts.map(() => 0.82 + random() * 0.3);
    planks.push({ cuts, tones });
  }
  return createTextureCanvas((u, v, out) => {
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const inRow = rowF - row;
    const { cuts, tones } = planks[row];
    let index = cuts.length - 1;
    for (let i = 0; i < cuts.length; i += 1) if (u >= cuts[i]) index = i;
    const tone = tones[index];
    // A última tábua atravessa a borda da textura: antes do primeiro corte, u continua
    // de 1 em diante para o veio não "pular" na emenda.
    const plankU = u < cuts[0] ? u + 1 : u;
    // Veio: ruído esticado ao longo da tábua + ondulação senoidal.
    const streak = grain(plankU * 0.25 + index * 0.37, v * 3 + row * 0.13);
    const rings = 0.5 + 0.5 * Math.sin((streak * 9 + inRow * 3) * Math.PI);
    const shade = tone * (0.78 + 0.22 * rings) * (0.9 + 0.2 * streak);
    // Frestas: linhas escuras entre réguas e nas pontas das tábuas.
    const edgeV = Math.min(inRow, 1 - inRow) * PROCEDURAL_TEXTURE_SIZE / rows;
    let gap = edgeV < 1.5 ? 0.45 : 1;
    cuts.forEach((cut) => {
      const du = Math.abs(u - cut) * PROCEDURAL_TEXTURE_SIZE;
      if (du < 1.2) gap = Math.min(gap, 0.5);
    });
    out[0] = 168 * shade * gap;
    out[1] = 112 * shade * gap;
    out[2] = 66 * shade * gap;
  });
}

// Piso cerâmico: 4 x 4 peças claras levemente diferentes entre si, rejunte cinza e
// um pontilhado fino.
function paintCeramicTiles() {
  const random = seededRandom(77);
  const speckle = createFractalNoise(5, 32, 3);
  const cloud = createFractalNoise(9, 4, 3);
  const tiles = 4;
  const tones = Array.from({ length: tiles * tiles }, () => 0.94 + random() * 0.08);
  const groutWidth = 0.012 * tiles;   // em fração de uma peça
  return createTextureCanvas((u, v, out) => {
    const tu = u * tiles;
    const tv = v * tiles;
    const fu = tu - Math.floor(tu);
    const fv = tv - Math.floor(tv);
    const edge = Math.min(fu, 1 - fu, fv, 1 - fv);
    if (edge < groutWidth / 2) {
      const g = 150 + speckle(u, v) * 30;
      out[0] = g; out[1] = g; out[2] = g - 4;
      return;
    }
    const tone = tones[Math.floor(tv) * tiles + Math.floor(tu)];
    const bevel = edge < groutWidth ? 0.93 : 1;   // borda levemente arredondada
    const marble = 0.95 + 0.05 * cloud(u, v) + (speckle(u, v) > 0.72 ? -0.06 : 0);
    const k = tone * bevel * marble;
    out[0] = 238 * k; out[1] = 232 * k; out[2] = 220 * k;
  });
}

// Cimento queimado (garagem): ruído em várias escalas, manchas e uma junta de
// dilatação nas bordas da textura.
function paintConcrete() {
  const fine = createFractalNoise(13, 64, 2);
  const blotch = createFractalNoise(17, 3, 4);
  return createTextureCanvas((u, v, out) => {
    const edge = Math.min(u, 1 - u, v, 1 - v) * PROCEDURAL_TEXTURE_SIZE;
    const joint = edge < 1.5 ? 0.62 : 1;
    const stain = blotch(u, v);
    const k = (0.78 + 0.22 * stain) * (0.92 + 0.12 * fine(u, v)) * joint;
    out[0] = 158 * k; out[1] = 156 * k; out[2] = 150 * k;
  });
}

// Reboco pintado das paredes: quase branco, com variação suave (a cor da tinta vem de
// HOUSE_WALL_COLOR, que multiplica a textura no shader).
function paintPlaster() {
  const grainNoise = createFractalNoise(21, 64, 2);
  const roller = createFractalNoise(23, 4, 3);
  return createTextureCanvas((u, v, out) => {
    const k = 0.9 + 0.06 * roller(u, v) + 0.06 * grainNoise(u, v);
    const value = 255 * Math.min(1, k);
    out[0] = value; out[1] = value; out[2] = value;
  });
}

// Telhas cerâmicas (telhado): 6 fileiras de 6 telhas, cada fileira deslocada meia
// telha. v cresce morro abaixo: a borda de baixo de cada telha é mais clara e faz uma
// sombra no começo da fileira seguinte; o abaulado vem de um cosseno ao longo de u.
function paintRoofTiles() {
  const random = seededRandom(4242);
  const dirt = createFractalNoise(41, 4, 4);
  const fine = createFractalNoise(43, 64, 2);
  const rows = 6;
  const columns = 6;
  const tones = Array.from({ length: rows * columns }, () => [
    0.82 + random() * 0.26,      // brilho da telha
    random() * 0.12 - 0.06,      // puxa para o laranja ou para o marrom
  ]);
  return createTextureCanvas((u, v, out) => {
    const rowF = v * rows;
    const row = Math.floor(rowF);
    const inRow = rowF - row;                         // 0 = topo da fileira, 1 = borda de baixo
    const shifted = u * columns + (row % 2) * 0.5;
    const column = Math.floor(shifted) % columns;
    const inTile = shifted - Math.floor(shifted);
    const [tone, hue] = tones[row * columns + column];
    const barrel = 0.72 + 0.28 * Math.sin(inTile * Math.PI);          // telha abaulada
    const joint = Math.min(inTile, 1 - inTile) * PROCEDURAL_TEXTURE_SIZE / columns < 1.6 ? 0.55 : 1;
    const overlap = inRow < 0.12 ? 0.55 + inRow * 3.5 : 1;             // sombra da fileira de cima
    const lip = inRow > 0.93 ? 1.12 : 1;                               // borda exposta
    const weather = (0.82 + 0.18 * dirt(u, v)) * (0.94 + 0.08 * fine(u, v));
    const k = tone * barrel * joint * overlap * lip * weather;
    out[0] = (176 + hue * 160) * k;
    out[1] = (84 + hue * 60) * k;
    out[2] = 52 * k;
  });
}

// Chamado por configScene() em game.js; devolve canvases prontos para createTexture().
function createProceduralTextureImages() {
  return {
    floorWood: paintWoodFloor(),
    floorTile: paintCeramicTiles(),
    floorConcrete: paintConcrete(),
    wallPlaster: paintPlaster(),
    roofTiles: paintRoofTiles(),
  };
}
