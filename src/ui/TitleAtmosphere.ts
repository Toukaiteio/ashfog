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

const CONTEXT_LOST_GRACE_MS = 300;
const MAX_CANVAS_REBUILDS_PER_CYCLE = 4;

export class TitleAtmosphere {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private buffer: WebGLBuffer | null = null;
  private rafId: number | null = null;
  /** 主开关：灰雾层处于已启动状态（区别于循环是否正在跑） */
  private running = false;
  private contextLost = false;
  private pausedByVisibility = false;
  private globalListenersBound = false;
  private rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private graceTimer: ReturnType<typeof setTimeout> | null = null;
  private canvasCleanup: (() => void) | null = null;
  private rebuildAttempts = 0;

  private mode: AtmosphereMode = 'title';
  /** 累计动画时长（秒）：只在实际绘制时推进，切后台/恢复上下文不会导致时间跳变 */
  private elapsedTime = 0;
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

  private readonly onResize = () => {
    if (this.contextLost || this.gl?.isContextLost()) return;
    this.resize();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) this.handleHidden();
    else this.handleVisible();
  };

  private readonly onPageHide = () => this.handleHidden();

  private readonly onPageShow = () => {
    if (!document.hidden) this.handleVisible();
  };

  private get renderScale(): number {
    return window.innerWidth < 768 ? 0.5 : 0.6;
  }

  /** 首页 1.0；游戏内降低到 70%（对比度与流速同步降低 30%） */
  setMode(mode: AtmosphereMode): void {
    this.mode = mode;
  }

  /** 确保全局灰雾层已挂载并运行（幂等，不重建 canvas） */
  ensureStarted(): void {
    if (!this.shouldAnimate()) {
      this.stop();
      return;
    }

    this.bindGlobalListeners();

    if (this.running && this.canvas && this.gl) {
      if (this.contextLost || this.gl.isContextLost()) {
        this.handleContextLostNow();
        this.checkContextAndResume();
        return;
      }
      if (!this.program) {
        if (!this.initGlResources()) {
          this.replaceLostCanvas();
          return;
        }
      }
      this.resize();
      this.showCanvas();
      this.syncLoopState();
      return;
    }

    this.mountFreshCanvas();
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
    if (!this.running || !this.canvas) this.ensureStarted();
    else this.syncLoopState();
  }

  /** 完整停止并销毁 GL 与画布（关闭动效或外部主动停止时调用） */
  stop(): void {
    this.running = false;
    this.contextLost = false;
    this.pausedByVisibility = false;
    this.rebuildAttempts = 0;
    this.clearTimers();
    this.cancelLoop();
    this.unbindGlobalListeners();
    this.teardownCanvas(true);
    this.gl = null;
    this.uniforms = {};
  }

  /* ================= 全局生命周期监听 ================= */

  private bindGlobalListeners(): void {
    if (this.globalListenersBound) return;
    this.globalListenersBound = true;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    window.addEventListener('pageshow', this.onPageShow);
    window.addEventListener('pagehide', this.onPageHide);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private unbindGlobalListeners(): void {
    if (!this.globalListenersBound) return;
    this.globalListenersBound = false;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pageshow', this.onPageShow);
    window.removeEventListener('pagehide', this.onPageHide);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private handleHidden(): void {
    this.pausedByVisibility = true;
    this.cancelLoop();
    this.clearTimers();
  }

  private handleVisible(): void {
    if (!this.running || !this.shouldAnimate()) {
      if (this.shouldAnimate() && !this.running) this.ensureStarted();
      return;
    }
    this.pausedByVisibility = false;
    this.lastFrameTime = performance.now();
    this.rebuildAttempts = 0;
    this.checkContextAndResume();
  }

  /* ================= 上下文丢失与恢复 ================= */

  private bindCanvasListeners(canvas: HTMLCanvasElement): void {
    const onLost = (e: Event) => {
      // 必须 preventDefault，浏览器才允许后续 webglcontextrestored
      e.preventDefault();
      if (this.canvas !== canvas) return;
      this.handleContextLostNow();
    };
    const onRestored = () => {
      if (this.canvas !== canvas) return;
      this.handleContextRestored(canvas);
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
    this.canvasCleanup = () => {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      canvas.removeEventListener('webglcontextrestored', onRestored, false);
    };
  }

  private handleContextLostNow(): void {
    this.contextLost = true;
    this.cancelLoop();
    this.hideCanvas();
  }

  private handleContextRestored(canvas: HTMLCanvasElement): void {
    if (canvas !== this.canvas || !this.gl) return;
    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', this.contextAttrs()) ?? this.gl;
    } catch {
      gl = this.gl;
    }
    this.gl = gl;
    if (!gl || gl.isContextLost()) return;

    // 上下文恢复后所有 GPU 资源失效，完整重建 Shader / Program / Buffer / Uniform / viewport
    this.contextLost = false;
    if (!this.initGlResources()) {
      this.contextLost = true;
      this.hideCanvas();
      this.scheduleRebuildFallback();
      return;
    }

    this.clearGraceTimer();
    this.rebuildAttempts = 0;
    this.lastFrameTime = performance.now();

    if (!this.shouldAnimate()) {
      this.stop();
      return;
    }

    // 若正处于切后台状态，保持循环暂停与画布可见性延后到回前台再启动
    if (!this.isPaused()) {
      this.showCanvasSafely();
      this.syncLoopState();
    }
  }

  /** 回前台检查：上下文正常直接恢复；已丢失则宽限 300ms，仍未恢复则销毁旧 canvas 全新重建 */
  private checkContextAndResume(): void {
    this.clearGraceTimer();
    if (!this.canvas || !this.gl) {
      this.mountFreshCanvas();
      return;
    }

    if (this.contextLost || this.gl.isContextLost()) {
      this.contextLost = true;
      this.handleContextLostNow();
      this.scheduleRebuildFallback();
      return;
    }

    if (!this.program && !this.initGlResources()) {
      this.scheduleRebuildFallback();
      return;
    }

    this.resize();
    this.lastFrameTime = performance.now();
    this.showCanvasSafely();
    this.syncLoopState();
  }

  private scheduleRebuildFallback(): void {
    this.clearGraceTimer();
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null;
      if (!this.canvas || (!this.contextLost && !this.gl?.isContextLost())) return;
      if (document.hidden || !this.shouldAnimate()) return;
      this.replaceLostCanvas();
    }, CONTEXT_LOST_GRACE_MS);
  }

  /** 直接销毁旧 <canvas> DOM 节点，创建新 <canvas> 并完整重新初始化 WebGL 灰雾渲染器 */
  private replaceLostCanvas(): void {
    if (document.hidden || !this.shouldAnimate()) return;
    this.rebuildAttempts += 1;
    if (this.rebuildAttempts > MAX_CANVAS_REBUILDS_PER_CYCLE) {
      // 极少数低端设备彻底无法重建：保持隐藏/移除画布，优雅降级为纯暗雾灰底色，不报错不刷屏
      this.running = false;
      this.teardownCanvas(true);
      return;
    }

    const ok = this.mountFreshCanvas();
    if (!ok && this.rebuildAttempts <= MAX_CANVAS_REBUILDS_PER_CYCLE) {
      this.clearTimers();
      this.rebuildTimer = setTimeout(() => {
        this.rebuildTimer = null;
        this.replaceLostCanvas();
      }, 500);
    }
  }

  /* ================= 画布与 GL 资源初始化 ================= */

  private contextAttrs(): WebGLContextAttributes {
    return {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    };
  }

  private mountFreshCanvas(): boolean {
    this.clearTimers();
    this.cancelLoop();
    this.teardownCanvas(false);

    const canvas = document.createElement('canvas');
    canvas.className = 'title-ash-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    // 初始化完成并首帧绘制前先隐藏，杜绝未绘制画布闪现浅灰占位底
    canvas.style.visibility = 'hidden';

    let gl: WebGLRenderingContext | null = null;
    try {
      gl = canvas.getContext('webgl', this.contextAttrs());
    } catch {
      gl = null;
    }
    if (!gl) {
      canvas.remove();
      this.running = false;
      return false;
    }

    this.canvas = canvas;
    this.gl = gl;
    this.bindCanvasListeners(canvas);

    if (!this.initGlResources()) {
      this.teardownCanvas(false);
      this.gl = null;
      this.running = false;
      return false;
    }

    // 挂在 body 最底层，首页与游戏内共用同一层，转场期间不断流
    document.body.prepend(canvas);
    this.running = true;
    this.contextLost = false;
    this.rebuildAttempts = 0;
    this.lastFrameTime = performance.now();

    this.showCanvasSafely();
    this.syncLoopState();
    return true;
  }

  private initGlResources(): boolean {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return false;

    const program = this.createProgram(gl, VERT_SRC, FRAG_SRC);
    if (!program) return false;

    try {
      gl.useProgram(program);
      const buffer = gl.createBuffer();
      if (!buffer) {
        gl.deleteProgram(program);
        return false;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW,
      );
      const posLoc = gl.getAttribLocation(program, 'aPos');
      if (posLoc < 0) {
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        return false;
      }
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      this.program = program;
      this.buffer = buffer;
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

      this.resize();
      return true;
    } catch {
      gl.deleteProgram(program);
      return false;
    }
  }

  private teardownCanvas(releaseContext: boolean): void {
    this.canvasCleanup?.();
    this.canvasCleanup = null;
    if (this.gl) {
      try {
        if (this.program) this.gl.deleteProgram(this.program);
        if (this.buffer) this.gl.deleteBuffer(this.buffer);
        if (releaseContext && !this.gl.isContextLost()) {
          this.gl.getExtension('WEBGL_lose_context')?.loseContext();
        }
      } catch {
        // 上下文异常时静默清理 DOM
      }
    }
    this.canvas?.remove();
    this.canvas = null;
    this.program = null;
    this.buffer = null;
    this.uniforms = {};
  }

  private shouldAnimate(): boolean {
    return motionAllowed(this.motionSetting());
  }

  private motionSetting(): boolean {
    return document.documentElement.dataset.motion !== 'off';
  }

  private isPaused(): boolean {
    return this.pausedByVisibility || document.hidden;
  }

  private hideCanvas(): void {
    if (!this.canvas) return;
    this.canvas.style.visibility = 'hidden';
    this.canvas.style.opacity = '0';
  }

  private showCanvas(): void {
    if (!this.canvas) return;
    this.canvas.style.visibility = '';
    this.canvas.style.opacity = '';
  }

  private showCanvasSafely(): void {
    if (!this.canvas || !this.gl || this.gl.isContextLost()) return;
    try {
      // 先立即绘制一帧再显示，避免恢复瞬间出现空白或浅灰占位帧
      this.step(0, this.elapsedTime);
      this.showCanvas();
    } catch {
      this.handleContextLostNow();
    }
  }

  private resize(): void {
    if (!this.canvas || !this.gl || this.gl.isContextLost()) return;
    const w = Math.max(1, Math.floor(window.innerWidth * this.renderScale));
    const h = Math.max(1, Math.floor(window.innerHeight * this.renderScale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  private clearGraceTimer(): void {
    if (this.graceTimer !== null) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearGraceTimer();
    if (this.rebuildTimer !== null) {
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = null;
    }
  }

  private cancelLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /** 单一 rAF 循环同步器：全局最多只存在一个 pending 的 requestAnimationFrame */
  private syncLoopState(): void {
    const canRun =
      this.running &&
      !this.contextLost &&
      !this.isPaused() &&
      this.canvas !== null &&
      this.gl !== null &&
      !this.gl.isContextLost() &&
      this.shouldAnimate();

    if (!canRun) {
      this.cancelLoop();
      return;
    }
    if (this.rafId !== null) return;

    this.lastFrameTime = performance.now();
    const tick = (now: number) => {
      this.rafId = null;
      if (
        !this.running ||
        this.contextLost ||
        this.isPaused() ||
        !this.gl ||
        this.gl.isContextLost() ||
        !this.shouldAnimate()
      ) {
        this.syncLoopState();
        return;
      }
      const elapsedSinceFrame = now - this.lastFrameTime;
      if (elapsedSinceFrame >= 30) {
        const dt = Math.min(0.08, Math.max(0, elapsedSinceFrame / 1000));
        this.lastFrameTime = now;
        this.elapsedTime += dt;
        try {
          this.step(dt, this.elapsedTime);
        } catch {
          this.handleContextLostNow();
          this.scheduleRebuildFallback();
          return;
        }
      }
      if (this.running && !this.contextLost && !this.isPaused()) {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private step(dt: number, time: number): void {
    const gl = this.gl;
    if (!gl || !this.program || !this.canvas || gl.isContextLost()) return;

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

    gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height);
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
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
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
