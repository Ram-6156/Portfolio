/* The page's ground: a WebGL landscape where height is time spent. Slow work stands up as a hot peak;
   each degree is built in its own colour and the word at the end in ice. */
(() => {
  "use strict";

  const canvas = document.querySelector("#terrain");
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!gl) return; // The page reads without it: labels sit in their CSS places.

  const VERTEX = `#version 300 es
    precision highp float;
    in vec2 a;
    uniform mat4 uView;
    uniform vec2 uCentre;
    uniform float uCell;
    uniform vec4 uPeaks[4];
    uniform vec4 uStudy; // x, z, height of the first terrace, height added by the second
    uniform vec4 uWord; // x, z, width, depth
    uniform float uRise;
    uniform sampler2D uLetters;
    out float vHeight;
    out float vIce;
    out vec3 vAt;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * f * (f * (f * 6. - 15.) + 10.);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float rough(vec2 p) { return noise(p) * .6 + noise(p * 2.1 + 7.) * .28 + noise(p * 4.3 + 19.) * .12; }
    void main() {
      vec2 p = a * uCell + uCentre;
      float height = rough(p * .28) * 1.15;
      for (int i = 0; i < 4; i++) {
        vec2 d = p - uPeaks[i].xy;
        d += (vec2(rough(p * .45 + 31.), rough(p * .45 + 57.)) - .5) * 2.6 * smoothstep(.1, 2.2, length(d));
        float near = exp(-pow(length(d) / uPeaks[i].w, 1.35));
        float ridges = 1. + (rough(p * 1.1) - .5) * 1.5 * smoothstep(0., .8, 1. - near);
        height = mix(height, 0., near * .8) + uPeaks[i].z * near * ridges;
      }
      vec2 edge = abs(p - uStudy.xy);
      float square = max(edge.x, edge.y);
      float first = 1. - smoothstep(2.7, 2.85, square);
      float second = 1. - smoothstep(1.35, 1.5, square);
      float built = first * min(1., uStudy.z);
      height = height * (1. - built) + first * uStudy.z + second * uStudy.w;
      vec2 letter = (p - uWord.xy) / uWord.zw + .5;
      float risen = texture(uLetters, letter).a * uRise;
      height = mix(height, uWord.z * .146, risen);
      vIce = max((1. - smoothstep(2.9, 3.05, square)) * min(1., uStudy.z), smoothstep(0., .25, risen));
      vHeight = height;
      vAt = vec3(p.x, height, p.y);
      gl_Position = uView * vec4(vAt, 1.);
    }`;

  const FRAGMENT = `#version 300 es
    precision highp float;
    in float vHeight;
    in float vIce;
    in vec3 vAt;
    uniform vec4 uStudy;
    uniform vec3 uGround, uIce, uBca, uMsc, uCold, uWarm, uHot, uPeak;
    uniform vec3 uEye;
    uniform vec2 uFog;
    uniform float uClear, uVeil, uWidth;
    uniform bool uGhost;
    out vec4 colour;
    vec3 heat(float h) {
      vec3 c = mix(uCold, uWarm, smoothstep(1., 2.4, h));
      c = mix(c, uHot, smoothstep(2.2, 4.2, h));
      return mix(c, uPeak, smoothstep(4.8, 6., h));
    }
    void main() {
      float level = vHeight / .16;
      float line = 1. - smoothstep(.5, 1.5, abs(fract(level - .5) - .5) / fwidth(level));
      bool major = mod(floor(level + .5), 5.) < .5;
      float away = distance(vAt, uEye);
      float seen = smoothstep(uFog.y, uFog.x, away) * smoothstep(uClear, uClear + 5.5, away);
      seen *= mix(1., smoothstep(.42, .6, gl_FragCoord.x / uWidth), uVeil);
      if (uGhost) { colour = vec4(uPeak, line * (major ? .5 : .2) * seen * smoothstep(1.3, 1.9, vHeight)); return; }
      vec3 slope = normalize(cross(dFdx(vAt), dFdy(vAt)));
      float light = .5 + .5 * dot(slope, normalize(vec3(-.6, .5, .6)));
      vec2 edge = abs(vAt.xz - uStudy.xy);
      vec3 built = max(edge.x, edge.y) > 3.1 ? uIce : vAt.y > uStudy.z + .02 ? uMsc : uBca;
      vec3 tone = mix(heat(vHeight), built, vIce);
      vec3 body = mix(uGround, tone, (.06 + .5 * max(smoothstep(1., 6., vHeight), vIce)) * light);
      vec3 drawn = mix(body, tone, line * (major ? 1. : .5));
      colour = vec4(mix(uGround, drawn, seen), 1.);
    }`;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program) || "terrain shader failed");
    return;
  }
  gl.useProgram(program);
  const at = (name) => gl.getUniformLocation(program, name);

  // One grid of cells that follows the camera.
  const COLS = 420;
  const ROWS = 260;
  const CELL = 0.09;
  const points = new Float32Array((COLS + 1) * (ROWS + 1) * 2);
  const cells = new Uint32Array(COLS * ROWS * 6);
  for (let z = 0, p = 0, c = 0; z <= ROWS; z++) {
    for (let x = 0; x <= COLS; x++) {
      points[p++] = (x - COLS / 2) * CELL;
      points[p++] = (z - ROWS / 2) * CELL;
      if (x === COLS || z === ROWS) continue;
      const i = z * (COLS + 1) + x;
      const below = i + COLS + 1;
      cells.set([i, below, i + 1, i + 1, below, below + 1], c);
      c += 6;
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(program, "a"));
  gl.vertexAttribPointer(gl.getAttribLocation(program, "a"), 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cells, gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  // The palette comes from css/tokens.css; a 2D canvas turns its oklch values into rgb.
  const swatch = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const token = (name) => {
    swatch.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name);
    swatch.fillRect(0, 0, 1, 1);
    return [...swatch.getImageData(0, 0, 1, 1).data].slice(0, 3).map((v) => v / 255);
  };
  for (const [name, colour] of [["uGround", "paper"], ["uIce", "ice"], ["uBca", "bca"], ["uMsc", "msc"], ["uCold", "cold"], ["uWarm", "warm"], ["uHot", "hot"], ["uPeak", "peak"]]) {
    gl.uniform3fv(at(name), token(`--color-${colour}`));
  }

  // A small picture of the closing word; its blur between pixels gives the raised letters their slopes.
  const letters = document.createElement("canvas").getContext("2d");
  letters.canvas.width = 200;
  letters.canvas.height = 60;
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  function writeWord() {
    letters.clearRect(0, 0, 200, 60);
    letters.font = `600 62px ${getComputedStyle(document.documentElement).getPropertyValue("--font-display")}`;
    letters.textAlign = "center";
    letters.fillText(".NET", 100, 52, 190);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, letters.canvas);
  }
  writeWord();

  // x, z, height before, height after, width. Two seconds stand one unit tall; the other three are relative.
  const PEAKS = {
    report: { x: 0, z: 0, before: 6, after: 1, width: 2.7 },
    access: { x: -30, z: 0, before: 4.6, after: 4.6 / 1.2, width: 2.3 },
    latency: { x: 40, z: 0.4, before: 4.6, after: 4.6 * 0.6, width: 1.9 },
    incidents: { x: 46.2, z: -1.6, before: 4.6, after: 4.6 * 0.7, width: 1.9 },
  };
  // shift moves the view sideways, as a share of the screen, clear keeps the near ground empty,
  // and veil hides the left half: all three leave room for text.
  const SCENES = {
    report: { eye: [-3.4, 5.2, 12.4], target: [0, 1.3, 0], shift: 0.2, clear: 8, veil: 0 },
    latency: { eye: [41.5, 5.2, 15], target: [43, 1.5, -0.6], shift: 0.36, clear: 8, veil: 1, rises: ["latency", "incidents"] },
    reports: { eye: [4.5, 4.6, 13.5], target: [0, 1.8, 0], shift: 0.3, clear: 8, veil: 1, rises: ["report"] },
    access: { eye: [-26, 4.6, 13], target: [-30, 1.5, 0], shift: 0.3, clear: 8, veil: 1, rises: ["access"] },
    study: { eye: [-66, 7.2, 12.5], target: [-60, 1.5, 0], shift: 0.24, clear: 8, veil: 1, rises: ["bca", "msc"] },
    calm: { eye: [-90, 6.4, 12.5], target: [-90, 2.2, 0], shift: 0, clear: 2, veil: 0 },
  };

  // The same height for each year: three for the B.C.A., then two for the M.Sc. The value keeps the
  // flat tops between two contour lines; landing on one fills them with speckle.
  const YEAR = 0.8267;
  const STUDY = { x: -60, z: 0, bca: 3 * YEAR, msc: 2 * YEAR };
  const WORD = { x: -90, z: 3.4 };
  const SPOTS = {
    bca: [STUDY.x + 2.75, STUDY.bca, STUDY.z],
    msc: [STUDY.x + 0.7, STUDY.bca + STUDY.msc, STUDY.z - 1.5],
  };

  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const stacked = matchMedia("(max-width: 75rem)"); // the hero's label sits in the page, as in css/style.css
  const labels = [...document.querySelectorAll("[data-peak]")];
  const card = document.querySelector(".hero .summit");
  const inHero = () => document.documentElement.dataset.scene === "report";
  const now = { eye: [...SCENES.report.eye], target: [...SCENES.report.target], shift: SCENES.report.shift, clear: SCENES.report.clear, veil: 0, report: 0, access: 0, latency: 0, incidents: 0, bca: 0, msc: 0, word: 0 };
  const tweens = new Map();
  let frame = 0;

  function tween(key, to, ms, delay = 0) {
    tweens.set(key, { from: now[key], to, ms: still.matches ? 0 : ms, start: performance.now() + (still.matches ? 0 : delay) });
    frame ||= requestAnimationFrame(tick);
  }

  const mix = (from, to, t) => (Array.isArray(from) ? from.map((v, i) => v + (to[i] - v) * t) : from + (to - from) * t);
  const ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2);

  function tick(time) {
    frame = 0;
    for (const [key, { from, to, ms, start }] of tweens) {
      const t = ms ? Math.min(1, Math.max(0, (time - start) / ms)) : 1;
      now[key] = mix(from, to, ease(t));
      if (t === 1) tweens.delete(key);
    }
    draw();
    if (tweens.size) frame ||= requestAnimationFrame(tick);
  }

  function view(eye, target, shift, aspect) {
    const minus = (a, b) => a.map((v, i) => v - b[i]);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
    const unit = (a) => a.map((v) => v / Math.hypot(...a));
    const back = unit(minus(eye, target));
    const right = unit(cross([0, 1, 0], back));
    const up = cross(back, right);
    const focal = 1.75;
    const [near, far] = [0.1, 80];
    const rows = [
      [...right.map((v) => (v * focal) / aspect), (-dot(right, eye) * focal) / aspect],
      [...up.map((v) => v * focal), -dot(up, eye) * focal],
      [...back.map((v) => (v * (far + near)) / (near - far)), (-dot(back, eye) * (far + near) + 2 * far * near) / (near - far)],
      [...back.map((v) => -v), dot(back, eye)],
    ];
    rows[0] = rows[0].map((v, i) => v + shift * rows[3][i]);
    return rows;
  }

  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = Math.min(devicePixelRatio, 2);
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const inPage = stacked.matches && inHero();
    const rows = view(now.eye, now.target, inPage ? 0 : now.shift, width / height);
    const project = ([x, y, z]) => {
      const [cx, cy, , cw] = rows.map((row) => row[0] * x + row[1] * y + row[2] * z + row[3]);
      return [((cx / cw + 1) / 2) * width, ((1 - cy / cw) / 2) * height];
    };
    if (inPage) {
      // The peak moves to stand right under its label.
      const { x, before, z } = PEAKS.report;
      const drop = card.offsetTop + card.offsetHeight + 12 - project([x, before, z])[1];
      rows[1] = rows[1].map((v, i) => v - ((2 * drop) / height) * rows[3][i]);
    }
    gl.uniformMatrix4fv(at("uView"), true, rows.flat());
    // Tall screens show the word smaller, so it gets finer cells and a nearer horizon to stay readable.
    const fine = width < height && document.documentElement.dataset.scene === "calm";
    gl.uniform1f(at("uCell"), fine ? 0.5 : 1);
    gl.uniform2f(at("uCentre"), Math.round(now.target[0] / CELL) * CELL, fine ? 3.5 : 0);
    gl.uniform3fv(at("uEye"), now.eye);
    gl.uniform2f(at("uFog"), ...(fine ? [11, 15.5] : [15, 25]));
    gl.uniform1f(at("uClear"), now.clear);
    gl.uniform1f(at("uVeil"), now.veil);
    gl.uniform1f(at("uWidth"), canvas.width);
    gl.uniform4f(at("uStudy"), STUDY.x, STUDY.z, now.bca, now.msc);
    // The word takes most of the screen's width, up to 13 units.
    const wide = Math.min(13, (10.5 * width) / height);
    gl.uniform4f(at("uWord"), WORD.x, WORD.z, wide, wide * (fine ? 0.5 : 0.3));
    gl.uniform1f(at("uRise"), now.word);
    const peaks = (heightOf) => Object.entries(PEAKS).flatMap(([name, { x, z, width: w }]) => [x, z, heightOf(name), w]);

    gl.clearColor(...token("--color-paper"), 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4fv(at("uPeaks"), peaks((name) => now[name]));
    gl.uniform1i(at("uGhost"), 0);
    gl.drawElements(gl.TRIANGLES, cells.length, gl.UNSIGNED_INT, 0);

    // The ghost: the outline of every peak that has been brought down.
    const lowered = Object.keys(PEAKS).some((name) => fixed.has(name));
    if (lowered) {
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.uniform4fv(at("uPeaks"), peaks((name) => (fixed.has(name) ? PEAKS[name].before : now[name])));
      gl.uniform1i(at("uGhost"), 1);
      gl.drawElements(gl.TRIANGLES, cells.length, gl.UNSIGNED_INT, 0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    for (const label of labels) {
      // The job results hang above the old summit; the hero's label rides down with the peak.
      const { x, z, before } = PEAKS[label.dataset.peak] ?? {};
      const [left, top] = project(SPOTS[label.dataset.peak] ?? [x, label === card ? now.report : before, z]);
      label.style.transform = label === card && stacked.matches ? "" : `translate(${left}px, ${top}px)`;
    }
  }

  function follow() {
    canvas.style.transform = inHero() ? `translateY(${-Math.min(scrollY, innerHeight)}px)` : "";
  }
  addEventListener("scroll", follow, { passive: true });

  const fixed = new Set();
  function setFixed(name, isFixed) {
    if (fixed.has(name) === isFixed) return;
    fixed[isFixed ? "add" : "delete"](name);
    tween(name, PEAKS[name][isFixed ? "after" : "before"], 1600);
    if (name === "report") describeReport();
  }

  function go(name) {
    const scene = SCENES[name];
    const last = document.documentElement.dataset.scene;
    if (last === name) return;
    document.documentElement.dataset.scene = name;
    // The hero scrolls its terrain away, so the view cuts to and from it and flies between the rest.
    const cuts = last && (name === "report" || last === "report");
    for (const key of ["eye", "target", "shift", "clear", "veil"]) tween(key, scene[key], cuts ? 0 : 1800);
    if (cuts) canvas.animate({ opacity: [0, 1] }, 600);
    follow();
    for (const label of labels) if (label !== card) label.hidden = label.dataset.in !== name;
    // Each thing rises, its label comes in, and a slow peak is then brought down.
    scene.rises?.forEach((key, i) => {
      const delay = (cuts ? 300 : 1200) + i * 600;
      if (!fixed.has(key)) tween(key, PEAKS[key]?.before ?? STUDY[key], 1200, delay);
      if (PEAKS[key]) setTimeout(() => setFixed(key, true), still.matches ? 0 : delay + 1900);
      if (still.matches) return;
      const label = labels.find((el) => el !== card && el.dataset.peak === key);
      label.firstElementChild.animate(
        [{ opacity: 0, translate: "0 32px" }, { opacity: 1, translate: "0 0" }],
        { duration: 700, delay: delay + 800, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
      );
    });
    if (name === "calm") tween("word", 1, 2000, 500);
  }

  document.documentElement.classList.add("has-terrain");
  const redraw = new ResizeObserver(() => (frame ||= requestAnimationFrame(tick)));
  redraw.observe(canvas);
  redraw.observe(card);
  document.fonts.load('600 62px Panchang').then(() => {
    writeWord();
    frame ||= requestAnimationFrame(tick);
  });

  const button = document.querySelector("#rewrite");
  const result = document.querySelector("#report-time");
  const note = document.querySelector("#report-note");
  button.hidden = false;
  button.addEventListener("click", () => setFixed("report", !fixed.has("report")));
  function describeReport() {
    const done = fixed.has("report");
    button.textContent = done ? "Show it before" : "Rewrite the query";
    result.textContent = done ? "Under 2 seconds" : "12 seconds";
    note.textContent = done ? "The same report, after I rewrote its queries" : "An admin report, before I rewrote its queries";
  }

  const scenes = [...document.querySelectorAll("[data-scene]")].filter((el) => el !== document.documentElement);
  const watch = new IntersectionObserver(
    (entries) => entries.forEach((entry) => entry.isIntersecting && go(entry.target.dataset.scene)),
    { rootMargin: "-45% 0px -45% 0px" },
  );
  scenes.forEach((section) => watch.observe(section));
  tween("report", PEAKS.report.before, 1800, 200);
})();
