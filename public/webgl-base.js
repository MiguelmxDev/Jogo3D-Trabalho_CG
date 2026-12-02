/* ===== Funções base do professor (mantidas) ===== */
function getGL(canvas)
{
    var gl = canvas.getContext("webgl");
    if(gl) return gl;

    gl = canvas.getContext("experimental-webgl");
    if(gl) return gl;

    alert("Contexto WebGL inexistente! Troque de navegador!");
    return false;
}

function createShader(gl, shaderType, shaderSrc)
{
    var shader = gl.createShader(shaderType);
    gl.shaderSource(shader, shaderSrc);
    gl.compileShader(shader);

    if(gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        return shader;

    alert("Erro de compilação: " + gl.getShaderInfoLog(shader));

    gl.deleteShader(shader);
}

function createProgram(gl, vtxShader, fragShader)
{
    var prog = gl.createProgram();
    gl.attachShader(prog, vtxShader);
    gl.attachShader(prog, fragShader);
    gl.linkProgram(prog);

    if(gl.getProgramParameter(prog, gl.LINK_STATUS))
        return prog;

    alert("Erro de linkagem: " + gl.getProgramInfoLog(prog));

    gl.deleteProgram(prog);
}

function createPerspective(fovy, aspect, near, far)
{
    fovy = fovy*Math.PI/180.0;
    var fy = 1/math.tan(fovy/2.0);
    var fx = fy/aspect;
    var B = -2*far*near/(far-near);
    var A = -(far+near)/(far-near);
    var proj = math.matrix( [[ fx, 0.0, 0.0, 0.0],
                             [0.0, fy, 0.0, 0.0],
                             [0.0, 0.0, A, B],
                             [0.0, 0.0, -1.0, 0.0]] );
    return proj;
}

// OBS (do professor): "up" é um PONTO, não um vetor (yt = up - pos).
function createCamera(pos, target, up)
{
    var zc = math.subtract(pos, target);
    zc = math.divide(zc, math.norm(zc));
    var yt = math.subtract(up, pos);
    yt = math.divide(yt, math.norm(yt));
    var xc = math.cross(yt, zc);
    xc = math.divide(xc, math.norm(xc));
    var yc = math.cross(zc, xc);
    yc = math.divide(yc, math.norm(yc));
    var mt = math.inv(math.transpose(math.matrix([xc,yc,zc])));
    mt = math.resize(mt, [4,4], 0);
    mt._data[3][3] = 1;
    var mov = math.matrix([[1, 0, 0, -pos[0]],
                           [0, 1, 0, -pos[1]],
                           [0, 0, 1, -pos[2]],
                           [0, 0, 0, 1]]);
    var cam = math.multiply(mt, mov);
    return cam;
}

/* ===== Transformações geométricas (Math.js, convenção do professor: M * v) ===== */
function mTranslate(x, y, z)
{
    return math.matrix([[1,0,0,x],[0,1,0,y],[0,0,1,z],[0,0,0,1]]);
}

function mScale(x, y, z)
{
    return math.matrix([[x,0,0,0],[0,y,0,0],[0,0,z,0],[0,0,0,1]]);
}

function mRotY(a)
{
    var c = Math.cos(a), s = Math.sin(a);
    return math.matrix([[c,0,s,0],[0,1,0,0],[-s,0,c,0],[0,0,0,1]]);
}

function mRotX(a)
{
    var c = Math.cos(a), s = Math.sin(a);
    return math.matrix([[1,0,0,0],[0,c,-s,0],[0,s,c,0],[0,0,0,1]]);
}

function mRotZ(a)
{
    var c = Math.cos(a), s = Math.sin(a);
    return math.matrix([[c,-s,0,0],[s,c,0,0],[0,0,1,0],[0,0,0,1]]);
}

// math.js é linha-a-linha; WebGL (transpose=false) quer coluna-a-coluna => transpõe.
function toGL4(m)
{
    return new Float32Array(math.flatten(math.transpose(m)).toArray());
}

// Matriz normal = transposta(inversa(3x3 superior)). Em coluna-a-coluna isso
// equivale a enviar a inversa em ordem de linhas.
function normalMat3(m)
{
    var a = math.subset(m, math.index([0,1,2],[0,1,2]));
    return new Float32Array(math.flatten(math.inv(a)).toArray());
}

/* ===== Leitor OBJ próprio =====
   Suporta v, vt, vn, f (v | v/vt | v//vn | v/vt/vn), índices negativos e
   polígonos (triangulação em leque). Sem normais -> normal plana por face.
   Sem vt -> UV planar pela direção dominante da normal.
   opts.unitBox: centraliza e escala o modelo para um cubo 1x1x1.
   Retorna { data: Float32Array(pos3 + normal3 + uv2 por vértice), count } */
function parseOBJ(text, opts)
{
    opts = opts || {};
    var P = [], T = [], N = [], tris = [];

    function idx(s, len)
    {
        var n = parseInt(s, 10);
        return n < 0 ? len + n : n - 1;
    }

    var lines = text.split(/\r?\n/);
    for(var i = 0; i < lines.length; i++)
    {
        var line = lines[i].trim();
        if(!line || line[0] === '#') continue;
        var p = line.split(/\s+/);

        if(p[0] === 'v')       P.push([+p[1], +p[2], +p[3]]);
        else if(p[0] === 'vt') T.push([+p[1], +p[2]]);
        else if(p[0] === 'vn') N.push([+p[1], +p[2], +p[3]]);
        else if(p[0] === 'f')
        {
            var vs = [];
            for(var k = 1; k < p.length; k++)
            {
                var t = p[k].split('/');
                vs.push({ v: idx(t[0], P.length),
                          t: t[1] ? idx(t[1], T.length) : -1,
                          n: t[2] ? idx(t[2], N.length) : -1 });
            }
            for(var j = 1; j < vs.length - 1; j++)
                tris.push([vs[0], vs[j], vs[j+1]]);
        }
    }

    // bounding box
    var mn = [Infinity,Infinity,Infinity], mx = [-Infinity,-Infinity,-Infinity];
    P.forEach(function(v){
        for(var a = 0; a < 3; a++){ mn[a] = Math.min(mn[a], v[a]); mx[a] = Math.max(mx[a], v[a]); }
    });
    var ctr = [0,0,0], sz = [1,1,1];
    for(var a = 0; a < 3; a++)
    {
        ctr[a] = (mn[a] + mx[a]) / 2;
        sz[a] = (mx[a] - mn[a]) || 1;
    }

    var out = [];
    tris.forEach(function(tri){
        var pos = tri.map(function(vx){
            var v = P[vx.v];
            return opts.unitBox ? [(v[0]-ctr[0])/sz[0], (v[1]-ctr[1])/sz[1], (v[2]-ctr[2])/sz[2]] : v;
        });

        // normal plana (usada se o OBJ não tiver vn)
        var e1 = [pos[1][0]-pos[0][0], pos[1][1]-pos[0][1], pos[1][2]-pos[0][2]];
        var e2 = [pos[2][0]-pos[0][0], pos[2][1]-pos[0][1], pos[2][2]-pos[0][2]];
        var fn = [e1[1]*e2[2]-e1[2]*e2[1], e1[2]*e2[0]-e1[0]*e2[2], e1[0]*e2[1]-e1[1]*e2[0]];
        var l = Math.hypot(fn[0], fn[1], fn[2]) || 1;
        fn = [fn[0]/l, fn[1]/l, fn[2]/l];

        tri.forEach(function(vx, c){
            var nrm = vx.n >= 0 ? N[vx.n] : fn;
            var uv;
            if(vx.t >= 0) uv = T[vx.t];
            else
            {
                // UV planar: eixo dominante da normal; coordenada normalizada pela bbox
                var q = [(P[vx.v][0]-mn[0])/sz[0], (P[vx.v][1]-mn[1])/sz[1], (P[vx.v][2]-mn[2])/sz[2]];
                var ax = Math.abs(nrm[0]), ay = Math.abs(nrm[1]), az = Math.abs(nrm[2]);
                if(ax >= ay && ax >= az) uv = [q[2], q[1]];
                else if(ay >= az)        uv = [q[0], q[2]];
                else                     uv = [q[0], q[1]];
            }
            out.push(pos[c][0], pos[c][1], pos[c][2], nrm[0], nrm[1], nrm[2], uv[0], uv[1]);
        });
    });

    return { data: new Float32Array(out), count: out.length / 8 };
}

/* Leitor GLB para geometria estática, transformações de nós e materiais baseColor. */
function parseGLB(arrayBuffer)
{
    var dv = new DataView(arrayBuffer);
    if(dv.getUint32(0, true) !== 0x46546C67)
        throw new Error("Arquivo GLB invalido");

    var jsonLength = dv.getUint32(12, true);
    var jsonType = dv.getUint32(16, true);
    if(jsonType !== 0x4E4F534A)
        throw new Error("Chunk JSON ausente no GLB");
    var jsonText = new TextDecoder("utf-8").decode(
        new Uint8Array(arrayBuffer, 20, jsonLength)
    );
    var gltf = JSON.parse(jsonText);

    var binOffset = 20 + jsonLength;
    if(dv.getUint32(binOffset + 4, true) !== 0x004E4942)
        throw new Error("Chunk BIN ausente no GLB");
    binOffset += 8;

    function componentSize(componentType)
    {
        if(componentType === 5120 || componentType === 5121) return 1;
        if(componentType === 5122 || componentType === 5123) return 2;
        if(componentType === 5125 || componentType === 5126) return 4;
        throw new Error("Tipo de componente glTF nao suportado: " + componentType);
    }

    function componentCount(type)
    {
        if(type === "SCALAR") return 1;
        if(type === "VEC2") return 2;
        if(type === "VEC3") return 3;
        if(type === "VEC4") return 4;
        throw new Error("Tipo de accessor glTF nao suportado: " + type);
    }

    function accessorInfo(accessorIndex)
    {
        var accessor = gltf.accessors[accessorIndex];
        if(!accessor || accessor.sparse)
            throw new Error("Accessor glTF ausente ou esparso nao suportado");
        var view = gltf.bufferViews[accessor.bufferView];
        var components = componentCount(accessor.type);
        var size = componentSize(accessor.componentType);
        return {
            accessor: accessor,
            offset: binOffset + (view.byteOffset || 0) + (accessor.byteOffset || 0),
            components: components,
            size: size,
            stride: view.byteStride || components * size,
        };
    }

    function readComponent(info, element, component)
    {
        var offset = info.offset + element * info.stride + component * info.size;
        var type = info.accessor.componentType;
        var value = type === 5126 ? dv.getFloat32(offset, true)
            : type === 5125 ? dv.getUint32(offset, true)
                : type === 5123 ? dv.getUint16(offset, true)
                    : type === 5122 ? dv.getInt16(offset, true)
                        : type === 5121 ? dv.getUint8(offset)
                            : dv.getInt8(offset);
        if(!info.accessor.normalized || type === 5126) return value;
        if(type === 5120) return Math.max(value / 127, -1);
        if(type === 5121) return value / 255;
        if(type === 5122) return Math.max(value / 32767, -1);
        if(type === 5123) return value / 65535;
        return value;
    }

    function identityMatrix()
    {
        return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
    }

    function multiplyMatrix(a, b)
    {
        var result = new Array(16);
        for(var column = 0; column < 4; column++)
            for(var row = 0; row < 4; row++)
            {
                var value = 0;
                for(var k = 0; k < 4; k++)
                    value += a[k * 4 + row] * b[column * 4 + k];
                result[column * 4 + row] = value;
            }
        return result;
    }

    function localMatrix(node)
    {
        if(node.matrix) return node.matrix.slice();
        var t = node.translation || [0,0,0];
        var q = node.rotation || [0,0,0,1];
        var s = node.scale || [1,1,1];
        var x = q[0], y = q[1], z = q[2], w = q[3];
        var x2 = x + x, y2 = y + y, z2 = z + z;
        var xx = x * x2, xy = x * y2, xz = x * z2;
        var yy = y * y2, yz = y * z2, zz = z * z2;
        var wx = w * x2, wy = w * y2, wz = w * z2;
        return [
            (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
            (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
            (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
            t[0], t[1], t[2], 1,
        ];
    }

    function transformPosition(matrix, x, y, z)
    {
        var w = matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15];
        var divisor = w && w !== 1 ? w : 1;
        return [
            (matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12]) / divisor,
            (matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13]) / divisor,
            (matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14]) / divisor,
        ];
    }

    function transformNormal(matrix, x, y, z)
    {
        var a00 = matrix[0], a01 = matrix[4], a02 = matrix[8];
        var a10 = matrix[1], a11 = matrix[5], a12 = matrix[9];
        var a20 = matrix[2], a21 = matrix[6], a22 = matrix[10];
        var c00 = a11 * a22 - a12 * a21;
        var c01 = a12 * a20 - a10 * a22;
        var c02 = a10 * a21 - a11 * a20;
        var c10 = a02 * a21 - a01 * a22;
        var c11 = a00 * a22 - a02 * a20;
        var c12 = a01 * a20 - a00 * a21;
        var c20 = a01 * a12 - a02 * a11;
        var c21 = a02 * a10 - a00 * a12;
        var c22 = a00 * a11 - a01 * a10;
        var length = Math.hypot(
            c00 * x + c01 * y + c02 * z,
            c10 * x + c11 * y + c12 * z,
            c20 * x + c21 * y + c22 * z,
        ) || 1;
        return [
            (c00 * x + c01 * y + c02 * z) / length,
            (c10 * x + c11 * y + c12 * z) / length,
            (c20 * x + c21 * y + c22 * z) / length,
        ];
    }

    var images = (gltf.images || []).map(function(image)
    {
        if(image.bufferView !== undefined)
        {
            var view = gltf.bufferViews[image.bufferView];
            var start = binOffset + (view.byteOffset || 0);
            return {
                mimeType: image.mimeType || "image/png",
                data: new Uint8Array(arrayBuffer, start, view.byteLength),
            };
        }
        if(image.uri && image.uri.indexOf("data:") === 0)
        {
            var comma = image.uri.indexOf(",");
            var binary = atob(image.uri.slice(comma + 1));
            var bytes = new Uint8Array(binary.length);
            for(var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            return {
                mimeType: image.uri.slice(5, image.uri.indexOf(";")),
                data: bytes,
            };
        }
        throw new Error("Imagem glTF externa nao esta incorporada no GLB");
    });

    var textures = (gltf.textures || []).map(function(texture)
    {
        var webp = texture.extensions && texture.extensions.EXT_texture_webp;
        return {
            source: texture.source !== undefined ? texture.source : webp && webp.source,
            sampler: texture.sampler === undefined ? null : gltf.samplers[texture.sampler],
        };
    });

    var materials = (gltf.materials || []).map(function(material)
    {
        var pbr = material.pbrMetallicRoughness || {};
        var textureInfo = pbr.baseColorTexture;
        var transform = textureInfo
            && textureInfo.extensions
            && textureInfo.extensions.KHR_texture_transform;
        return {
            color: pbr.baseColorFactor || [1,1,1,1],
            alphaMode: material.alphaMode || "OPAQUE",
            textureIndex: textureInfo ? textureInfo.index : null,
            uvSet: transform && transform.texCoord !== undefined
                ? transform.texCoord : textureInfo && textureInfo.texCoord || 0,
            uvOffset: transform && transform.offset || [0,0],
            uvScale: transform && transform.scale || [1,1],
            uvRotation: transform && transform.rotation || 0,
        };
    });

    var parts = [];
    var bounds = [];

    function addMesh(node, world)
    {
        var mesh = gltf.meshes[node.mesh];
        var meshBounds = {
            name: node.name || mesh.name || "mesh",
            min: [Infinity, Infinity, Infinity],
            max: [-Infinity, -Infinity, -Infinity],
        };
        mesh.primitives.forEach(function(primitive)
        {
            if((primitive.mode === undefined ? 4 : primitive.mode) !== 4)
                throw new Error("Apenas primitivas triangulares sao suportadas no GLB");
            var positionInfo = accessorInfo(primitive.attributes.POSITION);
            var normalInfo = primitive.attributes.NORMAL !== undefined
                ? accessorInfo(primitive.attributes.NORMAL) : null;
            var material = materials[primitive.material] || {
                color: [1,1,1,1], textureIndex: null, uvSet: 0,
                uvOffset: [0,0], uvScale: [1,1], uvRotation: 0,
            };
            var uvInfo = primitive.attributes["TEXCOORD_" + material.uvSet] !== undefined
                ? accessorInfo(primitive.attributes["TEXCOORD_" + material.uvSet]) : null;
            var vertexCount = positionInfo.accessor.count;
            var vertexData = new Float32Array(vertexCount * 8);
            var partBounds = {
                min: [Infinity, Infinity, Infinity],
                max: [-Infinity, -Infinity, -Infinity],
            };
            var cos = Math.cos(material.uvRotation);
            var sin = Math.sin(material.uvRotation);

            for(var i = 0; i < vertexCount; i++)
            {
                var x = readComponent(positionInfo, i, 0);
                var y = readComponent(positionInfo, i, 1);
                var z = readComponent(positionInfo, i, 2);
                var position = transformPosition(world, x, y, z);
                for(var axis = 0; axis < 3; axis++)
                {
                    meshBounds.min[axis] = Math.min(meshBounds.min[axis], position[axis]);
                    meshBounds.max[axis] = Math.max(meshBounds.max[axis], position[axis]);
                    partBounds.min[axis] = Math.min(partBounds.min[axis], position[axis]);
                    partBounds.max[axis] = Math.max(partBounds.max[axis], position[axis]);
                }
                var normal = normalInfo
                    ? transformNormal(world,
                        readComponent(normalInfo, i, 0),
                        readComponent(normalInfo, i, 1),
                        readComponent(normalInfo, i, 2))
                    : [0,1,0];
                var u = uvInfo ? readComponent(uvInfo, i, 0) : 0;
                var v = uvInfo ? readComponent(uvInfo, i, 1) : 0;
                var scaledU = u * material.uvScale[0];
                var scaledV = v * material.uvScale[1];
                var uv = [
                    material.uvOffset[0] + cos * scaledU - sin * scaledV,
                    material.uvOffset[1] + sin * scaledU + cos * scaledV,
                ];
                var offset = i * 8;
                vertexData[offset] = position[0];
                vertexData[offset + 1] = position[1];
                vertexData[offset + 2] = position[2];
                vertexData[offset + 3] = normal[0];
                vertexData[offset + 4] = normal[1];
                vertexData[offset + 5] = normal[2];
                vertexData[offset + 6] = uv[0];
                vertexData[offset + 7] = uv[1];
            }

            var indexData;
            if(primitive.indices !== undefined)
            {
                var indexInfo = accessorInfo(primitive.indices);
                indexData = new Uint32Array(indexInfo.accessor.count);
                for(var k = 0; k < indexData.length; k++)
                    indexData[k] = readComponent(indexInfo, k, 0);
            }
            else
            {
                indexData = new Uint32Array(vertexCount);
                for(var k = 0; k < vertexCount; k++) indexData[k] = k;
            }
            parts.push({
                name: node.name || mesh.name || "mesh",
                data: vertexData,
                indices: indexData,
                materialIndex: primitive.material === undefined ? -1 : primitive.material,
                bounds: partBounds,
            });
        });
        if(meshBounds.min.every(Number.isFinite)) bounds.push(meshBounds);
    }

    function visitNode(nodeIndex, parentWorld)
    {
        var node = gltf.nodes[nodeIndex];
        var world = multiplyMatrix(parentWorld, localMatrix(node));
        if(node.mesh !== undefined) addMesh(node, world);
        (node.children || []).forEach(function(child)
        {
            visitNode(child, world);
        });
    }

    var scene = gltf.scenes && gltf.scenes[gltf.scene || 0];
    if(!scene) throw new Error("Cena principal ausente no GLB");
    scene.nodes.forEach(function(root)
    {
        visitNode(root, identityMatrix());
    });

    return {
        parts: parts,
        materials: materials,
        textures: textures,
        images: images,
        bounds: bounds,
    };
}