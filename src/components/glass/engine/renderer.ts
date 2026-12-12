import { detectWebGL2, markWebGLContextLost } from "./capability";
import { FULLSCREEN_VS, ISLAND_FS, LENS_FS } from "./shaders";

/**
 * 共享 WebGL2 渲染器（单例）
 * ------------------------------------------------------------
 * 浏览器对同页 WebGL 上下文数量有上限（Chrome 约 16 个），而监控页面上会同时出现
 * 多个玻璃控件。这里只创建 **一个** 离屏 WebGL2 上下文：
 *   组件 → 2D 背景画布（轨道 / 文字 / 图标）→ 上传纹理 → 镜片着色器 → drawImage 回组件自己的 2D 画布
 * 渲染按需触发（组件只在动画未落定时请求帧），静止时零开销。
 */

export type LensParams = {
  /** 画布像素尺寸（设备像素） */
  width: number;
  height: number;
  /** 镜片中心（设备像素，y 向下，与 Canvas 2D 一致） */
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  /** 圆角半径；不传为胶囊（= min(halfW, halfH)） */
  radius?: number;
  /** 第二个形状（融球），用于液滴 / 操作胶囊 */
  second?: { cx: number; cy: number; halfW: number; halfH: number; radius?: number; smoothK: number };
  vel?: number;
  /** 尺度：相对 Dinggao 640px 参考画布的比例 */
  scale: number;
  coreMag?: number;
  rim?: number;
  bezel?: number;
  aura?: number;
  dark?: boolean;
};

export type IslandParams = {
  width: number;
  height: number;
  mainCx: number;
  mainCy: number;
  mainHalfW: number;
  mainHalfH: number;
  satCx: number;
  satCy: number;
  satRadius: number;
  smoothK: number;
  scale: number;
  glow: number;
  accent: [number, number, number];
};

type Uniforms = Record<string, WebGLUniformLocation | null>;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error("[LiquidGlass] shader error:", gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function link(gl: WebGL2RenderingContext, fs: string, names: string[]) {
  const v = compile(gl, gl.VERTEX_SHADER, FULLSCREEN_VS);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs);
  if (!v || !f) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error("[LiquidGlass] link error:", gl.getProgramInfoLog(p));
    return null;
  }
  const u: Uniforms = {};
  for (const n of names) u[n] = gl.getUniformLocation(p, n);
  return { program: p, u };
}

class GlassRenderer {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private lens: { program: WebGLProgram; u: Uniforms };
  private island: { program: WebGLProgram; u: Uniforms };
  private vao: WebGLVertexArrayObject | null;
  private tex: WebGLTexture | null;
  private texW = 0;
  private texH = 0;
  private lost = false;

  private constructor(
    canvas: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    lens: { program: WebGLProgram; u: Uniforms },
    island: { program: WebGLProgram; u: Uniforms },
  ) {
    this.canvas = canvas;
    this.gl = gl;
    this.lens = lens;
    this.island = island;
    this.vao = gl.createVertexArray();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ZERO);
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.lost = true;
      instance = null;
      markWebGLContextLost();
    });
  }

  static create(): GlassRenderer | null {
    if (!detectWebGL2()) return null;
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      powerPreference: "low-power",
    });
    if (!gl) return null;
    const lens = link(gl, LENS_FS, [
      "u_tex", "u_res", "u_center", "u_half", "u_radius", "u_second", "u_secondRadius",
      "u_smoothK", "u_hasSecond", "u_vel", "u_scale", "u_coreMag", "u_rim", "u_bezel",
      "u_dark", "u_aura",
    ]);
    const island = link(gl, ISLAND_FS, [
      "u_res", "u_mainCenter", "u_mainHalf", "u_satCenter", "u_satRadius", "u_smoothK",
      "u_scale", "u_glow", "u_accent",
    ]);
    if (!lens || !island) {
      markWebGLContextLost();
      return null;
    }
    return new GlassRenderer(canvas, gl, lens, island);
  }

  private prepare(w: number, h: number) {
    const W = Math.max(this.canvas.width, Math.ceil(w));
    const H = Math.max(this.canvas.height, Math.ceil(h));
    if (W !== this.canvas.width || H !== this.canvas.height) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    this.gl.viewport(0, 0, w, h);
    this.gl.clearColor(0, 0, 0, 0);
    this.gl.clear(this.gl.COLOR_BUFFER_BIT);
  }

  private blit(target: CanvasRenderingContext2D, w: number, h: number) {
    target.clearRect(0, 0, w, h);
    // WebGL 视口原点在左下角：取画布底部 h 行
    target.drawImage(this.canvas, 0, this.canvas.height - h, w, h, 0, 0, w, h);
  }

  renderLens(source: HTMLCanvasElement, p: LensParams, target: CanvasRenderingContext2D) {
    if (this.lost) return false;
    const gl = this.gl;
    const { width: w, height: h } = p;
    this.prepare(w, h);
    gl.useProgram(this.lens.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    if (source.width === this.texW && source.height === this.texH) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      this.texW = source.width;
      this.texH = source.height;
    }
    const u = this.lens.u;
    const r = p.radius ?? Math.min(p.halfW, p.halfH);
    gl.uniform1i(u.u_tex, 0);
    gl.uniform2f(u.u_res, w, h);
    gl.uniform2f(u.u_center, p.cx, h - p.cy);
    gl.uniform2f(u.u_half, p.halfW, p.halfH);
    gl.uniform1f(u.u_radius, r);
    if (p.second) {
      const s = p.second;
      gl.uniform4f(u.u_second, s.cx, h - s.cy, s.halfW, s.halfH);
      gl.uniform1f(u.u_secondRadius, s.radius ?? Math.min(s.halfW, s.halfH));
      gl.uniform1f(u.u_smoothK, s.smoothK);
      gl.uniform1f(u.u_hasSecond, 1);
    } else {
      gl.uniform1f(u.u_hasSecond, 0);
      gl.uniform1f(u.u_smoothK, 1);
    }
    gl.uniform1f(u.u_vel, p.vel ?? 0);
    gl.uniform1f(u.u_scale, p.scale);
    gl.uniform1f(u.u_coreMag, p.coreMag ?? 0.075);
    gl.uniform1f(u.u_rim, p.rim ?? 26);
    gl.uniform1f(u.u_bezel, p.bezel ?? 0.78);
    gl.uniform1f(u.u_dark, p.dark ? 1 : 0);
    gl.uniform1f(u.u_aura, p.aura ?? 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.blit(target, w, h);
    return true;
  }

  renderIsland(p: IslandParams, target: CanvasRenderingContext2D) {
    if (this.lost) return false;
    const gl = this.gl;
    const { width: w, height: h } = p;
    this.prepare(w, h);
    gl.useProgram(this.island.program);
    gl.bindVertexArray(this.vao);
    const u = this.island.u;
    gl.uniform2f(u.u_res, w, h);
    gl.uniform2f(u.u_mainCenter, p.mainCx, h - p.mainCy);
    gl.uniform2f(u.u_mainHalf, p.mainHalfW, p.mainHalfH);
    gl.uniform2f(u.u_satCenter, p.satCx, h - p.satCy);
    gl.uniform1f(u.u_satRadius, p.satRadius);
    gl.uniform1f(u.u_smoothK, p.smoothK);
    gl.uniform1f(u.u_scale, p.scale);
    gl.uniform1f(u.u_glow, p.glow);
    gl.uniform3f(u.u_accent, p.accent[0], p.accent[1], p.accent[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.blit(target, w, h);
    return true;
  }
}

let instance: GlassRenderer | null = null;
let failed = false;

export function getGlassRenderer(): GlassRenderer | null {
  if (instance) return instance;
  if (failed) return null;
  instance = GlassRenderer.create();
  if (!instance) {
    failed = true;
    markWebGLContextLost();
  }
  return instance;
}
