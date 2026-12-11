(() => {
  const app = document.getElementById("compare-app");
  if (!app) return;

  const BASE = app.dataset.base;
  const METHODS = ["streammo", "human3r"];
  const SEQUENCES = [
    {
      tag: "p979", frames: 1020, fps: 30, aspect: "3 / 4", fov: 0.68, ver: "20261211a",
      cams: {
        streammo: { position: [0.2286, -3.0166, -4.1169], lookAt: [-0.0128, -0.4367, 1.6707], up: [-0.04078, -0.9563, -0.28951] },
        human3r: { position: [0.2191, -2.8916, -3.9988], lookAt: [-0.0098, -0.3784, 1.8185], up: [-0.04267, -0.95283, -0.30048] },
      },
    },
    {
      tag: "p009", frames: 600, fps: 30, aspect: "3 / 4", fov: 0.68,
      cams: {
        streammo: { position: [-21.5677, -0.507, -11.8868], lookAt: [-16.3873, 3.1168, -11.3953], up: [-0.10452, -0.95211, -0.28734] },
        human3r: { position: [-23.3715, -0.4198, -9.1809], lookAt: [-18.1757, 3.2069, -8.934], up: [-0.12192, -0.94403, -0.30651] },
      },
    },
    {
      tag: "p648", frames: 600, fps: 30, aspect: "3 / 4", fov: 0.68,
      cams: {
        streammo: { position: [0.4739, -2.5948, -4.5526], lookAt: [0.3448, -0.5369, 1.4439], up: [0.01939, -0.92881, -0.37005] },
        human3r: { position: [0.4405, -2.4139, -4.4119], lookAt: [0.3142, -0.4331, 1.6106], up: [0.01115, -0.92406, -0.38209] },
      },
    },
    {
      tag: "trekking", frames: 151, fps: 30, aspect: "964 / 1080", fov: 0.68,
      cams: {
        streammo: { position: [2.0092, -5.6261, 2.1851], lookAt: [1.2836, -2.3387, -0.7079], up: [0, 0, 1] },
        human3r: { position: [2.3478, -4.7388, 2.2931], lookAt: [1.304, -1.5382, -0.5999], up: [0, 0, 1] },
      },
    },
  ];

  const tabs = app.querySelector(".cmp-tabs");
  const stage = app.querySelector(".cmp-stage");
  const video = app.querySelector(".cmp-video");
  const status = app.querySelector(".cmp-status");
  const playButton = app.querySelector(".cmp-play");
  const slider = app.querySelector(".cmp-slider");
  const frameLabel = app.querySelector(".cmp-frame");
  const speedSelect = app.querySelector(".cmp-speed");
  const followBox = app.querySelector(".cmp-follow");
  const resetButton = app.querySelector(".cmp-reset");
  const frames = {};
  for (const m of METHODS) frames[m] = app.querySelector(`[data-method="${m}"] iframe`);

  const RATE = 1;
  const VERSION = "20261210d";

  let seq = null;
  let session = 0;
  let playing = false;
  let clock = 0;
  let last = null;
  let sent = -1;
  let ready = {};
  let progress = {};
  let videoReady = false;
  let videoUrl = null;
  let cams = {};
  let active = null;
  let offsets = {};
  let following = true;
  let followSent = -1;
  const followData = {};

  const fmt = (v) => v.map((x) => Number(x).toFixed(4)).join(",");
  const add = (a, b) => a.map((x, i) => x + b[i]);
  const sub = (a, b) => a.map((x, i) => x - b[i]);
  const speed = () => (parseFloat(speedSelect.value) || 1) * RATE;
  const allReady = () => METHODS.every((m) => ready[m]);
  const camOf = (d) => ({ position: d.position, target: d.target, up: d.up });

  function playerUrl(s, m) {
    const c = s.cams[m];
    return `${BASE}/player.html?v=${VERSION}&playbackPath=${encodeURIComponent(`${s.tag}_${m}.viser?v=${s.ver || VERSION}`)}` +
      `&syncPlayback=1&syncId=${s.tag}-${m}-${session}` +
      `&initialCameraPosition=${fmt(c.position)}&initialCameraLookAt=${fmt(c.lookAt)}` +
      `&initialCameraUp=${fmt(c.up)}&initialCameraFov=${s.fov}`;
  }

  async function loadFollow(s) {
    if (followData[s.tag]) return;
    try {
      const response = await fetch(`${BASE}/${s.tag}_follow.json?v=${s.ver || VERSION}`);
      if (response.ok) followData[s.tag] = await response.json();
    } catch (e) {
      followData[s.tag] = null;
    }
  }

  function setFollow(on) {
    following = on;
    if (followBox) followBox.checked = on;
    followSent = -1;
    if (on) {
      active = null;
      offsets = {};
    }
  }

  function applyFollow() {
    const fd = seq && followData[seq.tag];
    if (!following || !fd || !allReady()) return;
    const f = Math.max(0, Math.min(fd.frames - 1, clock * fd.fps - 0.5));
    const i = Math.min(fd.frames - 2, Math.floor(f));
    const a = f - i;
    const lerp = (p, q) => p.map((x, k) => x + (q[k] - x) * a);
    for (const m of METHODS) {
      const d = fd[m];
      const position = lerp(d.p[i], d.p[i + 1]);
      const target = lerp(d.t[i], d.t[i + 1]);
      cams[m] = { position, target, up: d.up };
      post(m, { type: "setCamera", position, target, up: d.up });
    }
    followSent = clock;
  }

  function post(m, data) {
    const w = frames[m].contentWindow;
    if (w) w.postMessage({ viserSync: true, ...data }, "*");
  }

  function setPlaying(on) {
    playing = on;
    playButton.textContent = on ? "Pause" : "Play";
    video.playbackRate = speed();
    if (on) video.play().catch(() => {});
    else video.pause();
  }

  function updateLabel() {
    if (!seq) return;
    const k = Math.min(seq.frames - 1, Math.floor(clock * seq.fps + 1e-6));
    slider.value = String(k);
    frameLabel.textContent = `${k + 1} / ${seq.frames}`;
  }

  function showProgress() {
    const p = METHODS.map((m) => progress[m] || 0);
    const mean = p.reduce((a, b) => a + b, 0) / p.length;
    status.textContent = mean < 0.999 ? `Loading ${Math.round(mean * 100)}%` : "Preparing…";
  }

  function checkReady() {
    if (allReady() && videoReady) {
      status.hidden = true;
      sent = -1;
    } else {
      showProgress();
    }
  }

  async function loadVideo(s, id) {
    const url = `${BASE}/${s.tag}_input.mp4?v=${s.ver || VERSION}`;
    let src = url;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      const blob = await response.blob();
      if (id !== session) return;
      src = URL.createObjectURL(blob);
    } catch (e) {
      if (id !== session) return;
    }
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = src.startsWith("blob:") ? src : null;
    video.src = src;
  }

  function select(s) {
    seq = s;
    session += 1;
    for (const b of tabs.children) b.classList.toggle("is-active", b.dataset.tag === s.tag);
    stage.style.setProperty("--cmp-aspect", s.aspect);
    ready = {};
    progress = {};
    videoReady = false;
    cams = {};
    active = null;
    offsets = {};
    clock = 0;
    sent = -1;
    setFollow(true);
    loadFollow(s);
    setPlaying(false);
    status.hidden = false;
    status.textContent = "Loading…";
    video.removeAttribute("src");
    video.load();
    loadVideo(s, session);
    for (const m of METHODS) frames[m].src = playerUrl(s, m);
    slider.max = String(s.frames - 1);
    updateLabel();
  }

  function activate(source) {
    active = source;
    offsets = {};
    for (const m of METHODS) {
      if (m !== source && cams[m] && cams[source]) offsets[m] = sub(cams[m].target, cams[source].target);
    }
  }

  function relay(source, d) {
    for (const m of METHODS) {
      if (m === source || !offsets[m]) continue;
      const target = add(d.target, offsets[m]);
      const position = add(target, sub(d.position, d.target));
      cams[m] = { position, target, up: d.up };
      post(m, { type: "setCamera", position, target, up: d.up });
    }
  }

  video.addEventListener("loadeddata", () => {
    if (!seq || videoReady) return;
    videoReady = true;
    checkReady();
  });
  video.addEventListener("error", () => {
    if (!seq || !video.getAttribute("src")) return;
    videoReady = true;
    checkReady();
  });

  window.addEventListener("message", (event) => {
    const d = event.data;
    if (!d || d.viserSync !== true || !seq) return;
    const m = METHODS.find((k) => frames[k].contentWindow === event.source);
    if (!m || d.syncId !== `${seq.tag}-${m}-${session}`) return;
    if (d.type === "progress") {
      progress[m] = d.total ? d.downloaded / d.total : 0;
      showProgress();
    } else if (d.type === "ready") {
      ready[m] = true;
      progress[m] = 1;
      post(m, { type: "getCamera" });
      checkReady();
    } else if (d.type === "input") {
      if (following) setFollow(false);
      cams[m] = camOf(d);
      activate(m);
    } else if (d.type === "camera" || d.type === "cameraState") {
      cams[m] = camOf(d);
      if (d.type === "camera" && m === active) relay(m, d);
    }
  });

  function syncVideo() {
    if (!videoReady || !video.duration || !Number.isFinite(video.duration)) return;
    const target = Math.min(clock, video.duration - 0.001);
    const diff = target - video.currentTime;
    if (Math.abs(diff) > (playing ? 0.3 : 0.02)) {
      video.currentTime = target;
    } else if (playing && !video.seeking) {
      video.playbackRate = speed() * (1 + Math.max(-0.15, Math.min(0.15, diff * 1.5)));
    }
  }

  function tick(now) {
    requestAnimationFrame(tick);
    if (!seq) return;
    const dt = last === null ? 0 : (now - last) / 1000;
    last = now;
    const duration = seq.frames / seq.fps;
    if (playing && allReady() && videoReady) {
      clock += dt * speed();
      if (clock >= duration) clock %= duration;
      updateLabel();
    }
    if (allReady() && Math.abs(clock - sent) > 1e-4) {
      for (const m of METHODS) post(m, { type: "seek", time: clock });
      sent = clock;
    }
    if (following && (followSent < 0 || Math.abs(clock - followSent) > 1e-4)) applyFollow();
    syncVideo();
  }

  playButton.addEventListener("click", () => setPlaying(!playing));
  slider.addEventListener("input", () => {
    if (!seq) return;
    clock = (Number(slider.value) + 0.5) / seq.fps;
    updateLabel();
  });
  speedSelect.addEventListener("change", () => {
    video.playbackRate = speed();
  });
  resetButton.addEventListener("click", () => {
    active = null;
    offsets = {};
    if (seq && followData[seq.tag]) {
      setFollow(true);
      applyFollow();
    } else {
      for (const m of METHODS) post(m, { type: "resetCamera" });
    }
  });
  if (followBox) {
    followBox.addEventListener("change", () => {
      setFollow(followBox.checked);
      if (followBox.checked) applyFollow();
    });
  }

  SEQUENCES.forEach((s, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "button is-small is-rounded";
    b.dataset.tag = s.tag;
    b.textContent = `Sequence ${i + 1}`;
    b.addEventListener("click", () => {
      if (!seq || seq.tag !== s.tag) select(s);
    });
    tabs.appendChild(b);
  });

  const start = () => {
    if (seq) return;
    select(SEQUENCES[0]);
    requestAnimationFrame(tick);
  };
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        start();
      }
    }, { rootMargin: "200px" });
    io.observe(app);
  } else {
    start();
  }
})();
