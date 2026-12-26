// Tiny WebGL2 renderer with a late-90s console look: low resolution,
// jittery vertices, 15-bit colour with ordered dithering, screen-door alpha.
import { TILE, makeTextures } from './textures.js';

export const STRIDE = 10; // pos3 uv2 tile1 rgba4

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in float aTile;
layout(location=3) in vec4 aCol;
uniform mat4 uView, uModel;
uniform vec2 uRes;
out vec2 vUv; out vec4 vCol; out vec3 vPos; flat out float vTile;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vec4 p = uView * w;
  if (p.w > 0.5) {
    vec2 g = uRes * 0.5;
    p.xy = floor(p.xy / p.w * g + 0.5) / g * p.w;
  }
  gl_Position = p;
  vUv = aUv; vCol = aCol; vPos = w.xyz; vTile = aTile;
}`;

const DITHER = `
float bayer(vec2 c) {
  ivec2 p = ivec2(c) & 3;
  int m[16] = int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);
  return (float(m[p.y * 4 + p.x]) + 0.5) / 16.0;
}
vec3 crunch(vec3 c) { return floor(clamp(c, 0.0, 1.0) * 31.0 + bayer(gl_FragCoord.xy)) / 31.0; }`;

const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform vec3 uFog, uLight, uEye;
uniform float uNight, uFar;
uniform vec4 uLamp; // x z of the headlights, forward vector
in vec2 vUv; in vec4 vCol; in vec3 vPos; flat in float vTile;
out vec4 o;
${DITHER}
void main() {
  if (vCol.a < bayer(gl_FragCoord.xy)) discard;
  vec4 t = texture(uTex, vec3(vUv, vTile));
  vec3 light = uLight;
  vec2 d = vPos.xz - uLamp.xy;
  float ahead = dot(d, uLamp.zw), side = abs(d.x * uLamp.w - d.y * uLamp.z);
  float cone = smoothstep(0.0, 3.0, ahead) * (1.0 - smoothstep(12.0, 42.0, ahead)) * (1.0 - smoothstep(0.7, 1.0, side / (1.6 + max(ahead, 0.0) * 0.38)));
  light += vec3(1.0, 0.9, 0.65) * cone * uNight * (1.0 - smoothstep(1.0, 7.0, vPos.y) * 0.7);
  vec3 c = t.rgb * vCol.rgb * light;
  // Texture alpha marks self-lit texels: 0 always glows, half glows at night
  if (t.a < 0.25) c = t.rgb * vCol.rgb;
  else if (t.a < 0.75) c = mix(c, vec3(1.0, 0.82, 0.45) * (0.6 + 0.4 * t.r), uNight);
  float f = clamp((distance(vPos, uEye) - uFar * 0.35) / (uFar * 0.6), 0.0, 1.0);
  o = vec4(crunch(mix(c, uFog, f)), 1.0);
}`;

const SKY_VS = `#version 300 es
void main() { vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); gl_Position = vec4(p, 0.9999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float; precision highp int;
uniform vec3 uFog, uTop; uniform float uHorizon, uH, uNight, uYaw, uW;
out vec4 o;
${DITHER}
void main() {
  float y = (gl_FragCoord.y / uH - uHorizon) * 1.7;
  vec3 c = mix(uFog, uTop, clamp(y, 0.0, 1.0));
  vec2 s = floor(vec2(gl_FragCoord.x + uYaw * uW, gl_FragCoord.y - uHorizon * uH));
  float r = fract(sin(dot(s, vec2(12.9898, 78.233))) * 43758.5453);
  if (y > 0.12 && r > 0.997) c += uNight * 0.6;
  o = vec4(crunch(c), 1.0);
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(p, i);
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.main = program(gl, VS, FS);
    this.sky = program(gl, SKY_VS, SKY_FS);
    this.emptyVao = gl.createVertexArray();

    const tex = makeTextures();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, TILE, TILE, tex.length / (TILE * TILE * 4), 0, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, 1); // deeper levels smear the lane lines
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.dynamic = this.mesh([], gl.DYNAMIC_DRAW);
  }

  mesh(data, usage = this.gl.STATIC_DRAW) {
    const gl = this.gl;
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), usage);
    let off = 0;
    [3, 2, 1, 4].forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off);
      off += n * 4;
    });
    return { vao, vbo, count: data.length / STRIDE };
  }

  begin(view, eye, env, lamp, horizon, yaw) {
    const gl = this.gl, { width: w, height: h } = this.canvas;
    gl.viewport(0, 0, w, h);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.sky.p);
    const s = this.sky.u;
    gl.uniform3fv(s.uFog, env.fog);
    gl.uniform3fv(s.uTop, env.top);
    gl.uniform1f(s.uHorizon, horizon);
    gl.uniform1f(s.uH, h);
    gl.uniform1f(s.uW, w);
    gl.uniform1f(s.uYaw, yaw);
    gl.uniform1f(s.uNight, env.night);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);

    gl.useProgram(this.main.p);
    const u = this.main.u;
    gl.uniformMatrix4fv(u.uView, false, view);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform3fv(u.uEye, eye);
    gl.uniform3fv(u.uFog, env.fog);
    gl.uniform3fv(u.uLight, env.light);
    gl.uniform1f(u.uNight, env.night);
    gl.uniform1f(u.uFar, env.far);
    gl.uniform4fv(u.uLamp, lamp);
  }

  draw(mesh, model, first = 0, count = mesh.count) {
    const gl = this.gl;
    if (model) gl.uniformMatrix4fv(this.main.u.uModel, false, model);
    gl.bindVertexArray(mesh.vao);
    gl.drawArrays(gl.TRIANGLES, first, count);
  }

  drawDynamic(data) {
    if (!data.length) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.dynamic.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
    this.draw(this.dynamic, IDENTITY, 0, data.length / STRIDE);
  }
}

// ---------- Column-major 4x4 matrices ----------

export const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}

export function perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), k = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * k, -1, 0, 0, 2 * far * near * k, 0]);
}

// Camera looking along heading h (0 = -z, clockwise) with pitch (positive looks up)
export function camera(x, y, z, h, pitch) {
  const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const r = [ch, 0, sh], f = [sh * cp, sp, -ch * cp], u = [-sh * sp, cp, ch * sp];
  const dot = v => -(v[0] * x + v[1] * y + v[2] * z);
  return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, dot(r), dot(u), -dot(f), 1]);
}

// Local space: +x right, +y up, -z forward
export function pose(x, y, z, h, pitch = 0, roll = 0) {
  const c = Math.cos(h), s = Math.sin(h);
  const yaw = new Float32Array([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, x, y, z, 1]);
  if (!pitch && !roll) return yaw;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const px = new Float32Array([1, 0, 0, 0, 0, cp, sp, 0, 0, -sp, cp, 0, 0, 0, 0, 1]);
  const rz = new Float32Array([cr, sr, 0, 0, -sr, cr, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return mul(yaw, mul(px, rz));
}
