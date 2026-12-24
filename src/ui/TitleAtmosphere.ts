/**
 * 全站底层氛围层：WebGL Fragment Shader 灰雾流动（5 阶 FBM + Domain Warping）
 * + 纯色幕布转场。
 *
 * - 全局唯一 canvas（挂在 document.body 底层，position: fixed; z-index: 0）
 * - 首页模式：对比度与流速 100%
 * - 游戏模式：对比度与流速 70%，不干扰阅读
 * - 动效关闭或 WebGL 不可用时销毁 GL 上下文与画布，回退为纯净单色背景
 */

export function motionAllowed(settingsMotion: boolean): boolean {
  const sysReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  return settingsMotion && !sysReduced;
}

const VERT_SRC = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeed;       // 流速倍率（游戏内 0.7）
uniform float uIntensity;   // 雾浓度/对比度倍率（游戏内 0.7）
uniform vec2 uMouse;        // 0..1 归一化平滑后的鼠标位置
uniform vec2 uMouseVel;     // 阻尼后的鼠标速度（产生推开扰动）
uniform vec3 uPaper;        // 底色
uniform vec3 uFogLight;     // 薄雾亮色
uniform vec3 uFogDark;      // 薄雾暗色

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

const mat2 ROT = mat2(0.80, 0.60, -0.60, 0.80);

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    v += amp * valueNoise(p);
    p = ROT * p * 2.02 + vec2(13.7, 9.2);
    amp *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);

  float t = uTime * 0.042 * uSpeed;

  // 鼠标局部扰动：阻尼后的坐标与速度对雾流产生轻微的推开感
  vec2 mPos = vec2(uMouse.x * aspect, uMouse.y);
  vec2 dm = p - mPos;
  float mDist = length(dm);
  float mInfl = exp(-mDist * mDist * 5.5);
  vec2 push = (normalize(dm + vec2(0.0001)) * 0.22 + uMouseVel * 0.35) * mInfl;

  // Domain Warping：两层域扭曲生成真实灰雾丝缕与翻涌团块
  vec2 q = vec2(
    fbm(p * 1.65 + vec2(t * 0.8, -t * 0.55)),
    fbm(p * 1.65 + vec2(5.2, 1.3) - vec2(t * 0.6, t * 0.7))
  );

  vec2 r = vec2(
    fbm(p * 1.65 + 2.8 * q + vec2(1.7, 9.2) + t * 0.35 + push),
    fbm(p * 1.65 + 2.8 * q + vec2(8.3, 2.8) - t * 0.28 - push * 0.8)
  );

  float f = fbm(p * 1.65 + 2.4 * r + push * 0.6);

  // 雾从底部与左侧漫入的纵向浓度梯度（底部略浓，顶部更净）
  float edgeBias = pow(1.0 - uv.y, 1.6) * 0.22;
  float sideBias = smoothstep(0.75, 0.0, uv.x) * 0.045;

  float density = smoothstep(0.28, 0.82, f + (q.x - 0.5) * 0.14);
  float strength = clamp((density * 0.72 + edgeBias + sideBias) * uIntensity, 0.0, 0.85);

  vec3 fogTone = mix(uFogLight, uFogDark, clamp((r.x - 0.25) * 1.6, 0.0, 1.0));
  vec3 col = mix(uPaper, fogTone, strength);

  // 极淡整体呼吸
  col += vec3(sin(t * 1.1) * 0.003);

  gl_FragColor = vec4(col, 1.0);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [0.118, 0.133, 0.149];
  return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
}

export type AtmosphereMode = 'title' | 'game';

export class TitleAtmosphere {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private rafId: number | null = null;
  private running = false;
  private mode: AtmosphereMode = 'title';
  private startTime = 0;
  private lastFrameTime = 0;

  private mouseX = 0.5;
  private mouseY = 0.45;
  private targetMouseX = 0.5;
  private targetMouseY = 0.45;
  private velX = 0;
  private velY = 0;

  private uniforms: Record<string, WebGLUniformLocation | null> = {};

  private readonly onPointerMove = (e: PointerEvent) => {
    this.targetMouseX = e.clientX / Math.max(1, window.innerWidth);
    this.targetMouseY = 1 - e.clientY / Math.max(1, window.innerHeight);
  };

  private readonly onResize = () => this.resize();

  private get renderScale(): number {
    return window.innerWidth < 768 ? 0.5 : 0.6;
  }

  /** 首页 1.0；游戏内降低到 70%（对比度与流速同步降低 30%） */
  setMode(mode: AtmosphereMode): void {
    this.mode = mode;
  }

  /** 确保全局灰雾层已挂载并运行（幂等，不重建 canvas） */
  ensureStarted(): void {
    if (this.running && this.canvas) return;
    if (!this.shouldAnimate()) {
      this.stop();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.className = 'title-ash-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const program = this.createProgram(gl, VERT_SRC, FRAG_SRC);
    if (!program) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return;
    }

    this.canvas = canvas;
    this.gl = gl;
    this.program = program;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const posLoc = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    this.uniforms = {
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uTime: gl.getUniformLocation(program, 'uTime'),
      uSpeed: gl.getUniformLocation(program, 'uSpeed'),
      uIntensity: gl.getUniformLocation(program, 'uIntensity'),
      uMouse: gl.getUniformLocation(program, 'uMouse'),
      uMouseVel: gl.getUniformLocation(program, 'uMouseVel'),
      uPaper: gl.getUniformLocation(program, 'uPaper'),
      uFogLight: gl.getUniformLocation(program, 'uFogLight'),
      uFogDark: gl.getUniformLocation(program, 'uFogDark'),
    };

    // 挂在 body 最底层，首页与游戏内共用同一层，转场期间不断流
    document.body.prepend(canvas);
    this.resize();
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.running = true;
    this.scheduleLoop();
  }

  /** 兼容旧调用：忽略传入宿主，直接确保全局灰雾启动 */
  start(_host?: HTMLElement): void {
    this.ensureStarted();
  }

  refreshMotionState(): void {
    if (!this.shouldAnimate()) {
      this.stop();
      return;
    }
    if (!this.running) this.ensureStarted();
    else this.scheduleLoop();
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);

    if (this.gl) {
      if (this.program) this.gl.deleteProgram(this.program);
      this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    this.canvas?.remove();
    this.canvas = null;
    this.gl = null;
    this.program = null;
    this.uniforms = {};
  }

  private shouldAnimate(): boolean {
    return motionAllowed(this.motionSetting());
  }

  private motionSetting(): boolean {
    return document.documentElement.dataset.motion !== 'off';
  }

  private resize(): void {
    if (!this.canvas || !this.gl) return;
    const w = Math.max(1, Math.floor(window.innerWidth * this.renderScale));
    const h = Math.max(1, Math.floor(window.innerHeight * this.renderScale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.gl.viewport(0, 0, w, h);
    }
  }

  private scheduleLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.startTime = performance.now();
    this.lastFrameTime = this.startTime;
    const tick = (now: number) => {
      this.rafId = null;
      if (!this.running || !this.shouldAnimate()) {
        this.stop();
        return;
      }
      const elapsedSinceFrame = now - this.lastFrameTime;
      if (elapsedSinceFrame >= 30) {
        const dt = Math.min(0.08, elapsedSinceFrame / 1000);
        this.lastFrameTime = now;
        this.step(dt, (now - this.startTime) / 1000);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private step(dt: number, time: number): void {
    const gl = this.gl;
    if (!gl || !this.program) return;

    const k = 1 - Math.exp(-dt * 5.5);
    const prevX = this.mouseX;
    const prevY = this.mouseY;
    this.mouseX += (this.targetMouseX - this.mouseX) * k;
    this.mouseY += (this.targetMouseY - this.mouseY) * k;
    const rawVx = (this.mouseX - prevX) / Math.max(dt, 0.001);
    const rawVy = (this.mouseY - prevY) / Math.max(dt, 0.001);
    this.velX += (rawVx - this.velX) * k;
    this.velY += (rawVy - this.velY) * k;

    const cs = getComputedStyle(document.documentElement);
    const paper = hexToRgb01(cs.getPropertyValue('--bg-main') || '#1E2226');
    const fogLight = hexToRgb01('#30363D');
    const fogDark = hexToRgb01('#24292E');
    const scale = this.mode === 'game' ? 0.7 : 1.0;

    gl.uniform2f(this.uniforms.uResolution, this.canvas!.width, this.canvas!.height);
    gl.uniform1f(this.uniforms.uTime, time);
    gl.uniform1f(this.uniforms.uSpeed, scale);
    gl.uniform1f(this.uniforms.uIntensity, scale);
    gl.uniform2f(this.uniforms.uMouse, this.mouseX, this.mouseY);
    gl.uniform2f(
      this.uniforms.uMouseVel,
      Math.max(-2, Math.min(2, this.velX)),
      Math.max(-2, Math.min(2, this.velY)),
    );
    gl.uniform3f(this.uniforms.uPaper, paper[0], paper[1], paper[2]);
    gl.uniform3f(this.uniforms.uFogLight, fogLight[0], fogLight[1], fogLight[2]);
    gl.uniform3f(this.uniforms.uFogDark, fogDark[0], fogDark[1], fogDark[2]);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  private createProgram(gl: WebGLRenderingContext, vsSrc: string, fsSrc: string): WebGLProgram | null {
    const compile = (type: number, src: string): WebGLShader | null => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }
}

/**
 * 全屏墨色幕布转场：自下而上覆盖 (220ms) -> 执行 action 切换 DOM -> 向上拉起揭幕 (260ms)。
 */
export function runTitleTransition(settingsMotion: boolean, action: () => void): void {
  if (!motionAllowed(settingsMotion)) {
    action();
    return;
  }

  const curtain = document.createElement('div');
  curtain.className = 'title-curtain';
  curtain.setAttribute('aria-hidden', 'true');
  document.body.appendChild(curtain);

  const easing = 'cubic-bezier(0.16, 1, 0.3, 1)';
  const enter = curtain.animate(
    [{ transform: 'translate3d(0, 100%, 0)' }, { transform: 'translate3d(0, 0, 0)' }],
    { duration: 220, easing, fill: 'forwards' },
  );

  enter.onfinish = () => {
    try {
      action();
    } finally {
      const leave = curtain.animate(
        [{ transform: 'translate3d(0, 0, 0)' }, { transform: 'translate3d(0, -100%, 0)' }],
        { duration: 260, easing, fill: 'forwards' },
      );
      leave.onfinish = () => curtain.remove();
      setTimeout(() => curtain.remove(), 700);
    }
  };
}
