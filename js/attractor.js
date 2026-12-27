// Strange attractors, drawn point by point into a density grid.
// Maps (Clifford, de Jong, Hénon) are iterated directly. Flows (Thomas,
// Lorenz, Rössler and others) are integrated with RK4.
// The picture is 3D: it slowly spins around its vertical axis and can be dragged.
// A map is flat, so its depth is where each point was one step earlier, which
// pulls the overlapping folds apart. The points are kept on the graphics card and
// drawn anew each frame. Without WebGL 2 there is a still picture from the front.
(function () {
  const TOTAL_POINTS = 2_500_000;
  const CHUNK = 20_000;     // points computed between looks at the clock
  const BUDGET = 7;         // ms per frame spent on new points, so the turning stays smooth
  const WARMUP = 20_000;    // iterations dropped while the orbit settles
  const SAMPLE = 60_000;    // iterations used to measure the bounds
  const PAD = 0.06;         // empty margin around the picture
  const SPIN = 2 * Math.PI / 45;   // radians per second: one turn in 45 s
  const KEY_TURN = 0.12;    // radians per arrow key press
  const SLOW_FRAME = 40;    // ms; a device slower than this gets fewer points

  function fmt(v) {
    return (v < 0 ? "−" : "") + String(Math.abs(v));
  }
  function list(names, values) {
    // Non-breaking spaces keep each "a = 1.4" together when the caption wraps
    return names.map((n, i) => `${n} = ${fmt(values[i])}`).join(", ");
  }

  // ── Maps ──
  function clifford(a, b, c, d) {
    return {
      name: "Clifford attractor",
      params: list(["a", "b", "c", "d"], [a, b, c, d]),
      init: () => [0.1, 0.1, 0],
      next(s) {
        const x = s[0], y = s[1];
        s[2] = x;
        s[0] = Math.sin(a * y) + c * Math.cos(a * x);
        s[1] = Math.sin(b * x) + d * Math.cos(b * y);
      },
      project(s, out) { out[0] = s[0]; out[1] = s[1]; out[2] = s[2]; },
    };
  }

  function deJong(a, b, c, d) {
    return {
      name: "Peter de Jong attractor",
      params: list(["a", "b", "c", "d"], [a, b, c, d]),
      init: () => [0.1, 0.1, 0],
      next(s) {
        const x = s[0], y = s[1];
        s[2] = x;
        s[0] = Math.sin(a * y) - Math.cos(b * x);
        s[1] = Math.sin(c * x) - Math.cos(d * y);
      },
      project(s, out) { out[0] = s[0]; out[1] = s[1]; out[2] = s[2]; },
    };
  }

  function henon(a, b) {
    return {
      name: "Hénon map",
      params: list(["a", "b"], [a, b]),
      stretch: 3,   // the attractor is long and flat; let it fill the square
      init: () => [0.1, 0.1, 0],
      next(s) {
        const x = s[0];
        s[2] = s[1];   // not x: the new y is b·x, so that would stay flat
        s[0] = 1 - a * x * x + s[1];
        s[1] = b * x;
      },
      project(s, out) { out[0] = s[0]; out[1] = s[1]; out[2] = s[2]; },
    };
  }

  // ── Flows: dx/dt = f(x), viewed with z up, turned by yaw then tilted by pitch ──
  function flow(name, params, deriv, dt, yaw, pitch) {
    const k1 = [0, 0, 0], k2 = [0, 0, 0], k3 = [0, 0, 0], k4 = [0, 0, 0], t = [0, 0, 0];
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    return {
      name,
      params,
      init: () => [0.1, 0.2, 0.3],   // off the axes, where some flows stand still
      next(s) {
        deriv(s, k1);
        for (let i = 0; i < 3; i++) t[i] = s[i] + k1[i] * dt / 2;
        deriv(t, k2);
        for (let i = 0; i < 3; i++) t[i] = s[i] + k2[i] * dt / 2;
        deriv(t, k3);
        for (let i = 0; i < 3; i++) t[i] = s[i] + k3[i] * dt;
        deriv(t, k4);
        for (let i = 0; i < 3; i++) s[i] += (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) * dt / 6;
      },
      project(s, out) {
        const u = s[0] * cy - s[1] * sy;
        const w = s[0] * sy + s[1] * cy;
        out[0] = u;
        out[1] = s[2] * cp - w * sp;
        out[2] = -s[2] * sp - w * cp;   // towards the viewer
      },
    };
  }

  function lorenz(sigma, rho, beta) {
    return flow("Lorenz attractor", "σ = 10, ρ = 28, β = 8/3", (s, d) => {
      d[0] = sigma * (s[1] - s[0]);
      d[1] = s[0] * (rho - s[2]) - s[1];
      d[2] = s[0] * s[1] - beta * s[2];
    }, 0.002, 0, 0);
  }

  function rossler(a, b, c) {
    return flow("Rössler attractor", list(["a", "b", "c"], [a, b, c]), (s, d) => {
      d[0] = -s[1] - s[2];
      d[1] = s[0] + a * s[1];
      d[2] = b + s[2] * (s[0] - c);
    }, 0.01, 0.4, 1.1);
  }

  function aizawa(a, b, c, dd, e, f) {
    return flow("Aizawa attractor", list(["a", "b", "c", "d", "e", "f"], [a, b, c, dd, e, f]), (s, d) => {
      const x = s[0], y = s[1], z = s[2];
      d[0] = (z - b) * x - dd * y;
      d[1] = dd * x + (z - b) * y;
      d[2] = c + a * z - z * z * z / 3 - (x * x + y * y) * (1 + e * z) + f * z * x * x * x;
    }, 0.01, 0, 0.35);
  }

  // b matters: at 0.19 the orbit settles into a single thin loop
  function thomas(b) {
    return flow("Thomas attractor", list(["b"], [b]), (s, d) => {
      d[0] = Math.sin(s[1]) - b * s[0];
      d[1] = Math.sin(s[2]) - b * s[1];
      d[2] = Math.sin(s[0]) - b * s[2];
    }, 0.05, -Math.PI / 2, 0);
  }

  // Seen along the diagonal, where its threefold symmetry shows
  function halvorsen(a) {
    return flow("Halvorsen attractor", list(["a"], [a]), (s, d) => {
      const x = s[0], y = s[1], z = s[2];
      d[0] = -a * x - 4 * y - 4 * z - y * y;
      d[1] = -a * y - 4 * z - 4 * x - z * z;
      d[2] = -a * z - 4 * x - 4 * y - x * x;
    }, 0.005, Math.PI / 4, Math.atan(Math.SQRT1_2));
  }

  function dadras(p, q, r, c, e) {
    return flow("Dadras attractor", list(["p", "q", "r", "c", "e"], [p, q, r, c, e]), (s, d) => {
      const x = s[0], y = s[1], z = s[2];
      d[0] = y - p * x + q * y * z;
      d[1] = r * y - x * z + z;
      d[2] = c * x * y - e * z;
    }, 0.005, 0, Math.PI / 2);
  }

  function chenLee(a, b, c) {
    return flow("Chen–Lee attractor", list(["a", "b", "c"], [a, b, c]), (s, d) => {
      const x = s[0], y = s[1], z = s[2];
      d[0] = a * x - y * z;
      d[1] = b * y + x * z;
      d[2] = c * z + x * y / 3;
    }, 0.004, 0.6, 0.35);
  }

  // "Draw another" walks through these in order
  const ATTRACTORS = [
    thomas(0.18),
    clifford(-1.4, 1.6, 1.0, 0.7),
    lorenz(10, 28, 8 / 3),
    deJong(1.641, 1.902, 0.316, 1.525),
    halvorsen(1.4),
    rossler(0.2, 0.2, 5.7),
    clifford(1.7, 1.7, 0.6, 1.2),
    dadras(3, 2.7, 1.7, 2, 9),
    aizawa(0.95, 0.7, 0.6, 3.5, 0.25, 0.1),
    deJong(-2.24, 0.43, -0.65, -2.43),
    chenLee(5, -10, -0.38),
    henon(1.4, 0.3),
    clifford(-1.7, 1.3, -0.1, -1.21),
    deJong(2.01, -2.53, 1.61, -0.33),
  ];

  const canvas = document.getElementById("attractor");
  if (!canvas) return;
  const nameEl = document.getElementById("attractor-name");
  const caption = document.getElementById("attractor-params");
  const hint = document.getElementById("attractor-hint");
  const button = document.getElementById("attractor-redraw");
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── Drawing ──
  // Both renderers colour a pixel by how many points fall on it: paper, then
  // bloom (sparse) → leaf (dense) → ink (densest)

  const POINTS_VERT = `#version 300 es
    in vec3 p;
    uniform vec3 right, up;
    uniform vec2 fit;
    void main() {
      gl_Position = vec4(vec2(dot(right, p), dot(up, p)) * fit, 0.0, 1.0);
      gl_PointSize = 1.0;
    }`;
  const POINTS_FRAG = `#version 300 es
    precision highp float;
    out vec4 count;
    void main() { count = vec4(1.0); }`;
  // Each pass keeps the highest count of every 8×8 block, down to a single pixel
  const MAX_FRAG = `#version 300 es
    precision highp float;
    uniform highp sampler2D source;
    out vec4 highest;
    void main() {
      ivec2 size = textureSize(source, 0), corner = ivec2(gl_FragCoord.xy) * 8;
      float m = 0.0;
      for (int y = 0; y < 8; y++) for (int x = 0; x < 8; x++) {
        ivec2 at = corner + ivec2(x, y);
        if (at.x < size.x && at.y < size.y) m = max(m, texelFetch(source, at, 0).r);
      }
      highest = vec4(m);
    }`;
  const FULL_VERT = `#version 300 es
    void main() {
      gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
    }`;
  const COLOR_FRAG = `#version 300 es
    precision highp float;
    uniform highp sampler2D density, highest;
    uniform vec3 paper, bloom, leaf, ink;
    out vec4 color;
    void main() {
      float v = texelFetch(density, ivec2(gl_FragCoord.xy), 0).r;
      float t = min(1.0, log(1.0 + v) / log(1.0 + max(1.0, texelFetch(highest, ivec2(0), 0).r)));
      vec3 col = t < 0.6 ? mix(bloom, leaf, t / 0.6) : mix(leaf, ink, (t - 0.6) / 0.4 * 0.55);
      float alpha = v > 0.0 ? min(1.0, pow(t, 0.55) * 1.1) : 0.0;
      color = vec4(mix(paper, col, alpha), 1.0);
    }`;

  function createGpuRenderer() {
    // Try on a spare canvas: once the real one has a WebGL context it cannot go back to 2D
    const canCount = (gl) => {
      const float = gl.getExtension("EXT_color_buffer_float");
      if (float && gl.getExtension("EXT_float_blend")) return gl.R32F;
      return float || gl.getExtension("EXT_color_buffer_half_float") ? gl.R16F : 0;
    };
    const trial = document.createElement("canvas").getContext("webgl2");
    if (!trial) return null;
    const supported = canCount(trial);
    trial.getExtension("WEBGL_lose_context")?.loseContext();
    if (!supported) return null;
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false });
    if (!gl) return null;

    let points, reduce, color, format, levels = [];

    function program(vert, frag, names) {
      const prog = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(prog, shader);
      }
      gl.bindAttribLocation(prog, 0, "p");
      gl.linkProgram(prog);
      const at = {};
      for (const name of names) at[name] = gl.getUniformLocation(prog, name);
      return { prog, at };
    }

    function setup() {
      format = canCount(gl);
      points = program(POINTS_VERT, POINTS_FRAG, ["right", "up", "fit"]);
      reduce = program(FULL_VERT, MAX_FRAG, []);
      color = program(FULL_VERT, COLOR_FRAG, ["density", "highest", "paper", "bloom", "leaf", "ink"]);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, TOTAL_POINTS * 8, gl.STATIC_DRAW);
      gl.vertexAttribPointer(0, 3, gl.SHORT, true, 8, 0);
      gl.enableVertexAttribArray(0);
      levels = [];
    }
    setup();

    // A grid of counts that can be drawn into and read back by a shader
    function grid(width, height) {
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      const target = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, target, width, height };
    }

    function into(level) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, level ? level.target : null);
      gl.viewport(0, 0, level ? level.width : w, level ? level.height : h);
    }

    return {
      turns: true,
      setup,
      resize() {
        for (const level of levels) {
          gl.deleteTexture(level.texture);
          gl.deleteFramebuffer(level.target);
        }
        levels = [grid(w, h)];
        for (let a = w, b = h; a > 1 || b > 1;) {
          a = Math.ceil(a / 8);
          b = Math.ceil(b / 8);
          levels.push(grid(a, b));
        }
      },
      add(chunk, from) {
        gl.bufferSubData(gl.ARRAY_BUFFER, from * 8, chunk);
      },
      draw() {
        const { right, up, zoom } = look();
        const count = Math.floor(drawn * share);

        into(levels[0]);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(points.prog);
        gl.uniform3fv(points.at.right, right);
        gl.uniform3fv(points.at.up, up);
        gl.uniform2f(points.at.fit, 2 * unit * zoom / w, 2 * unit * zoom / h);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.disable(gl.BLEND);

        gl.useProgram(reduce.prog);
        for (let i = 1; i < levels.length; i++) {
          // The highest count jumps about as folds line up, so ease towards it while spinning
          if (i === levels.length - 1 && spinning() && drawn === TOTAL_POINTS) {
            gl.enable(gl.BLEND);
            gl.blendColor(0.1, 0.1, 0.1, 0.1);
            gl.blendFunc(gl.CONSTANT_COLOR, gl.ONE_MINUS_CONSTANT_COLOR);
          }
          gl.bindTexture(gl.TEXTURE_2D, levels[i - 1].texture);
          into(levels[i]);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.disable(gl.BLEND);

        into(null);
        gl.useProgram(color.prog);
        gl.uniform1i(color.at.density, 0);
        gl.uniform1i(color.at.highest, 1);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, levels[levels.length - 1].texture);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, levels[0].texture);
        for (const name of ["paper", "bloom", "leaf", "ink"]) {
          gl.uniform3fv(color.at[name], colors[name].map((c) => c / 255));
        }
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // The still picture from the front, counted in a plain array
  function createStillRenderer() {
    const ctx = canvas.getContext("2d");
    const mix = (from, to, u) => from.map((c, k) => c + (to[k] - c) * u);
    let density, maxCount;
    return {
      turns: false,
      resize() {
        density = new Uint32Array(w * h);
        maxCount = 1;
      },
      add(chunk) {
        for (let i = 0; i < chunk.length; i += 4) {
          const px = (w / 2 + chunk[i] * unit / 32767) | 0;
          const py = (h / 2 - chunk[i + 1] * unit / 32767) | 0;
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const v = ++density[py * w + px];
            if (v > maxCount) maxCount = v;
          }
        }
      },
      draw() {
        const img = ctx.createImageData(w, h);
        const logMax = Math.log(1 + maxCount);
        for (let i = 0; i < density.length; i++) {
          let c = colors.paper;
          if (density[i] > 0) {
            const t = Math.log(1 + density[i]) / logMax;
            const col = t < 0.6
              ? mix(colors.bloom, colors.leaf, t / 0.6)
              : mix(colors.leaf, colors.ink, ((t - 0.6) / 0.4) * 0.55);
            c = mix(c, col, Math.min(1, Math.pow(t, 0.55) * 1.1));
          }
          img.data[i * 4] = c[0];
          img.data[i * 4 + 1] = c[1];
          img.data[i * 4 + 2] = c[2];
          img.data[i * 4 + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
      },
    };
  }

  // ── State ──
  let index = 0;
  let att, state, w, h, drawn, raf, colors;
  let mid, scale;             // per axis: centre, and canvas pixels per unit
  let unit;                   // canvas pixels that a stored coordinate of 1 stands for
  let extent;                 // half width when spun all the way round, half height; in pixels
  let yaw = 0, pitch = 0;     // turned around its own vertical axis, then tilted
  let grab = null;
  let visible = true;
  let lastTime, share, slowness;
  const chunk = new Int16Array(CHUNK * 4);
  const pt = [0, 0, 0];

  function hexToRgb(hex) {
    hex = hex.trim().replace("#", "");
    const n = parseInt(hex, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function palette() {
    const s = getComputedStyle(document.documentElement);
    return {
      paper: hexToRgb(s.getPropertyValue("--paper")),
      bloom: hexToRgb(s.getPropertyValue("--bloom")),
      leaf: hexToRgb(s.getPropertyValue("--leaf")),
      ink: hexToRgb(s.getPropertyValue("--ink")),
    };
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(rect.width * dpr));
    h = Math.max(1, Math.round(rect.height * dpr));
    canvas.width = w;
    canvas.height = h;
    renderer.resize();
  }

  // Let the orbit settle, then measure where it goes so any attractor fits the canvas
  function fit() {
    for (let i = 0; i < WARMUP; i++) att.next(state);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const seen = new Float32Array(SAMPLE * 3);
    for (let i = 0; i < SAMPLE; i++) {
      att.next(state);
      att.project(state, pt);
      for (let k = 0; k < 3; k++) {
        seen[i * 3 + k] = pt[k];
        if (pt[k] < min[k]) min[k] = pt[k];
        if (pt[k] > max[k]) max[k] = pt[k];
      }
    }
    const room = [w, h, w].map((size, k) => (size * (1 - 2 * PAD)) / (max[k] - min[k] || 1));
    const even = Math.min(room[0], room[1]) * (att.stretch || 1);
    scale = room.map((most) => Math.min(most, even));
    // Without a stretch all axes share one scale, or turning would distort the shape
    if (!att.stretch) scale[2] = even;
    mid = min.map((v, k) => (v + max[k]) / 2);

    extent = [1, 1];
    for (let i = 0; i < seen.length; i += 3) {
      const x = (seen[i] - mid[0]) * scale[0];
      const y = (seen[i + 1] - mid[1]) * scale[1];
      const z = (seen[i + 2] - mid[2]) * scale[2];
      extent[0] = Math.max(extent[0], Math.hypot(x, z));
      extent[1] = Math.max(extent[1], Math.abs(y));
    }
    unit = 1.2 * Math.max(extent[0], extent[1]);   // some slack for points outside the sample
  }

  // The screen's right and up directions as the attractor sees them, and a zoom
  // that depends only on the tilt, so the size stays steady while it spins
  function look() {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const height = extent[1] * cp + extent[0] * Math.abs(sp);
    return {
      right: [cy, 0, sy],
      up: [sy * sp, cp, -cy * sp],
      zoom: Math.min(1, w * (0.5 - PAD / 4) / extent[0], h * (0.5 - PAD / 4) / height),
    };
  }

  function start() {
    resize();
    colors = palette();
    drawn = 0;
    share = 1;
    slowness = 0;
    att = ATTRACTORS[index];
    state = att.init();
    fit();
    if (nameEl) nameEl.textContent = att.name + ",";
    if (caption) caption.textContent = att.params;
    canvas.setAttribute("aria-label",
      `A ${att.name}, drawn from millions of points in green and blueberry tones.` +
      (renderer.turns ? " Drag it or use the arrow keys to turn it." : ""));
    if (reduceMotion) while (drawn < TOTAL_POINTS) step();
    schedule();
  }

  function step() {
    const count = Math.min(CHUNK, TOTAL_POINTS - drawn);
    const toShort = 32767 / unit;
    for (let i = 0; i < count; i++) {
      att.next(state);
      att.project(state, pt);
      for (let k = 0; k < 3; k++) {
        const v = (pt[k] - mid[k]) * scale[k] * toShort;
        chunk[i * 4 + k] = Math.max(-32767, Math.min(32767, v));
      }
    }
    renderer.add(count === CHUNK ? chunk : chunk.subarray(0, count * 4), drawn);
    drawn += count;
  }

  const spinning = () => renderer.turns && !reduceMotion;

  function schedule() {
    cancelAnimationFrame(raf);
    if (visible) raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    const gap = lastTime === undefined ? 0 : now - lastTime;
    lastTime = now;
    if (drawn < TOTAL_POINTS) {
      const began = performance.now();
      do step(); while (drawn < TOTAL_POINTS && performance.now() - began < BUDGET);
    } else if (gap < 250) {
      // After many slow frames in a row, halve the points
      slowness = gap > SLOW_FRAME ? slowness + 1 : 0;
      if (slowness > 30 && share > 0.2) {
        share /= 2;
        slowness = 0;
      }
    }
    // A long gap (another tab, scrolled away) counts as one ordinary frame
    if (spinning() && !grab) yaw += SPIN * Math.min(gap, 50) / 1000;
    renderer.draw();
    if (spinning() || drawn < TOTAL_POINTS) schedule();
    else lastTime = undefined;
  }

  function turn(byYaw, byPitch) {
    yaw += byYaw;
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + byPitch));
    schedule();
  }

  const renderer = createGpuRenderer() || createStillRenderer();

  if (button) {
    button.addEventListener("click", () => {
      index = (index + 1) % ATTRACTORS.length;
      yaw = pitch = 0;
      start();
    });
  }

  if (renderer.turns) {
    canvas.classList.add("turns");
    if (hint) hint.hidden = false;

    // Dragging across the whole picture is half a turn
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      grab = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!grab || !e.isPrimary) return;
      const perPixel = Math.PI / canvas.clientWidth;
      turn((e.clientX - grab.x) * perPixel, (e.clientY - grab.y) * perPixel);
      grab = { x: e.clientX, y: e.clientY };
    });
    const release = () => { grab = null; };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("dblclick", () => {
      yaw = pitch = 0;
      schedule();
    });
    canvas.addEventListener("keydown", (e) => {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!by || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      turn(by[0] * KEY_TURN, by[1] * KEY_TURN);
    });
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    });
    canvas.addEventListener("webglcontextrestored", () => {
      renderer.setup();
      start();
    });
  }

  new IntersectionObserver((entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    lastTime = undefined;
    schedule();
  }).observe(canvas);

  // Phones fire resize when the address bar hides; only a new width matters
  let resizeTimer;
  let width = canvas.clientWidth;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (canvas.clientWidth === width) return;
      width = canvas.clientWidth;
      start();
    }, 200);
  });
  function recolor() {
    colors = palette();
    schedule();
  }
  document.addEventListener("themechange", recolor);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", recolor);

  start();
})();
