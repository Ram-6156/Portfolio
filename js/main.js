(() => {
  "use strict";

  const VISIBLE_REQUESTS = 4;
  const LAYERS = 5;

  // Where each stop stands along a lane; css/style.css places their labels.
  const WALL = 0.3;
  const CACHE = 0.6;
  const DATABASE = 0.9;
  // [place, height]: the work a request does at each stop it reaches.
  const WORK = [[WALL, 0.2], [CACHE, 0.34], [DATABASE, 1]];

  // Stops are [share of the time, share of the lane]: a request pauses at each check it passes.
  const TO_DATABASE = [[0, 0], [0.3, WALL], [0.4, WALL], [0.6, CACHE], [0.7, CACHE], [1, 1]];
  const ROUTES = {
    loaded: { ms: 1800, stops: TO_DATABASE, label: "From database" },
    saved: { ms: 1800, stops: TO_DATABASE, label: "Saved" },
    cached: { ms: 1000, stops: [[0, 0], [0.5, WALL], [0.65, WALL], [1, CACHE]], label: "From cache" },
    refused: { ms: 600, stops: [[0, 0], [1, WALL]], label: "401, not logged in" },
  };
  const ACTIONS = { load: "Load the page", save: "Save a change", anonymous: "Skip the login" };

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const form = document.querySelector("#demo-form");
  const list = document.querySelector("#demo-requests");
  const summary = document.querySelector("#demo-summary");
  const queries = document.querySelector("#demo-queries");

  const api = createApi();
  const sentAt = [];

  const element = (tag, className, text = "") => {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  };

  function render() {
    const rows = api.requests.map(({ action, result, arrived }, i) => {
      const row = element("li", `request request--${arrived ? result : "waiting"}`);
      const lane = element("div", "request__lane");
      const canvas = element("canvas", "request__field");
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.request = i;
      lane.append(canvas);
      row.append(
        element("span", "request__action", ACTIONS[action]),
        element("span", "request__meta", `Request ${i + 1}`),
        lane,
        element("span", "request__status", arrived ? ROUTES[result].label : "Sending"),
      );
      return row;
    });
    list.replaceChildren(...rows.slice(-VISIBLE_REQUESTS).reverse());

    const count = api.queries();
    queries.textContent = `${count} database ${count === 1 ? "query" : "queries"}`;
    summary.textContent = `from ${rows.length} ${rows.length === 1 ? "request" : "requests"}`;
    paint();
  }

  function position(stops, time) {
    const next = Math.max(1, stops.findIndex(([at]) => at >= time));
    const [fromTime, from] = stops[next - 1];
    const [toTime, to] = stops[next];
    return from + ((to - from) * (time - fromTime)) / (toTime - fromTime);
  }

  /* One request as a profile of the work it caused, drawn as far as it has travelled. */
  function paintLane(canvas, now) {
    const index = Number(canvas.dataset.request);
    const { result, arrived } = api.requests[index];
    const { ms, stops } = ROUTES[result];
    const elapsed = reducedMotion.matches ? Number(arrived) : (now - sentAt[index]) / ms;
    const time = Math.max(0, Math.min(1, elapsed));

    const { clientWidth: width, clientHeight: height } = canvas;
    const scale = devicePixelRatio;
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext("2d");
    ctx.scale(scale, scale);
    const style = getComputedStyle(canvas);
    const heat = ctx.createLinearGradient(0, height, 0, 0);
    ["cold", "warm", "hot"].forEach((name, i) => heat.addColorStop([0.12, 0.5, 0.85][i], style.getPropertyValue(`--color-${name}`)));
    ctx.strokeStyle = heat;
    ctx.lineWidth = 1.5;

    const front = position(stops, time);
    const work = (x) => WORK.reduce((sum, [at, tall]) => sum + tall * Math.exp(-(((x - at) / 0.035) ** 2)), 0);
    for (let layer = LAYERS; layer > 0; layer--) {
      ctx.beginPath();
      ctx.globalAlpha = layer === LAYERS ? 1 : 0.45;
      for (let x = 0; x <= front * width; x += 2) {
        ctx.lineTo(x, height - 2 - (work(x / width) * (height - 6) * layer) / LAYERS);
      }
      ctx.stroke();
    }
    return time < 1 && !reducedMotion.matches;
  }

  let frame = 0;
  function paint() {
    cancelAnimationFrame(frame);
    const now = performance.now();
    const moving = [...list.querySelectorAll("canvas")].filter((c) => paintLane(c, now));
    if (moving.length) frame = requestAnimationFrame(paint);
  }

  function send(action, then) {
    const request = api.send(action);
    sentAt.push(performance.now());
    render();
    setTimeout(() => {
      api.arrive(request);
      render();
      then?.();
    }, ROUTES[request.result].ms);
  }

  new ResizeObserver(paint).observe(list);

  // Once the demo is in view, three requests in turn show every outcome.
  const intro = ["load", "load", "anonymous"];
  const playIntro = () => intro.length && send(intro.shift(), playIntro);
  render();
  new IntersectionObserver(([entry], observer) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    playIntro();
  }, { threshold: 0.4 }).observe(list);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    intro.length = 0;
    send(e.submitter?.value ?? "load");
  });

  const links = new Map([...document.querySelectorAll(".scale a")].map((a) => [a.hash.slice(1), a]));
  const reading = new IntersectionObserver(
    (entries) => entries.forEach(({ target, isIntersecting }) => links.get(target.id).toggleAttribute("aria-current", isIntersecting)),
    { rootMargin: "-50% 0px -50% 0px" },
  );
  links.forEach((_, id) => reading.observe(document.getElementById(id)));

  document.querySelector("#year").textContent = new Date().getFullYear();
})();
