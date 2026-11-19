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