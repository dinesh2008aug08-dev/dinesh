(() => {
  "use strict";

  // Logical game dimensions
  const GAME_WIDTH = 960;
  const GAME_HEIGHT = 640;
  const CENTER_X = GAME_WIDTH / 2;
  const CENTER_Y = GAME_HEIGHT / 2;
  const MAX_DELTA = 0.05; // Clamp delta time to 50ms for stability
  const SYMMETRY_SEGMENTS = 12;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const energyEl = document.getElementById("energyValue");
  const fpsEl = document.getElementById("fpsValue");

  // Game state
  const state = {
    running: true,
    time: 0,
    lastTimestamp: 0,
    fpsSmooth: 60,
    energy: 0,
    pointer: {
      x: CENTER_X,
      y: CENTER_Y,
      active: false,
    },
    particles: [],
  };

  /**
   * Configure canvas backing store for sharp HiDPI rendering
   * while keeping logical coordinates fixed at GAME_WIDTH x GAME_HEIGHT.
   */
  function configureCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(GAME_WIDTH * dpr);
    canvas.height = Math.round(GAME_HEIGHT * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /**
   * Seed subtle background ambient particles.
   */
  function initParticles(count = 48) {
    state.particles = Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radius = 60 + Math.random() * 340;
      return {
        angle,
        radius,
        speed: 0.08 + Math.random() * 0.18,
        size: 1.2 + Math.random() * 2.2,
        hue: (i * 23) % 360,
      };
    });
  }

  /**
   * Convert client pointer coordinates into logical canvas coordinates.
   */
  function updatePointer(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    state.pointer.x = ((event.clientX - rect.left) / rect.width) * GAME_WIDTH;
    state.pointer.y = ((event.clientY - rect.top) / rect.height) * GAME_HEIGHT;
    state.pointer.active = true;
  }

  /**
   * Update simulation state.
   */
  function update(dt) {
    state.time += dt;

    for (const p of state.particles) {
      p.angle += p.speed * dt;
    }

    // Simulated bolometer energy readout based on pointer distance from center
    const dx = state.pointer.x - CENTER_X;
    const dy = state.pointer.y - CENTER_Y;
    const distNorm = Math.min(Math.hypot(dx, dy) / (GAME_HEIGHT * 0.48), 1);
    const wave = 0.5 + 0.5 * Math.sin(state.time * 2.4);
    const targetEnergy = (1 - distNorm * 0.75) * (0.65 + 0.35 * wave) * 100;
    state.energy += (targetEnergy - state.energy) * Math.min(dt * 8, 1);
  }

  /**
   * Draw the radial bolometer background grid.
   */
  function drawGrid() {
    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);

    // Concentric rings
    ctx.strokeStyle = "rgba(130, 155, 255, 0.1)";
    ctx.lineWidth = 1;
    for (let r = 60; r <= 300; r += 60) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Radial spokes
    for (let i = 0; i < SYMMETRY_SEGMENTS; i++) {
      const a = (i / SYMMETRY_SEGMENTS) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 320, Math.sin(a) * 320);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draw the kaleidoscopic rotating prism core.
   */
  function drawKaleidoscope() {
    const t = state.time;
    const baseHue = (t * 28) % 360;

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);

    for (let i = 0; i < SYMMETRY_SEGMENTS; i++) {
      ctx.save();
      ctx.rotate((i / SYMMETRY_SEGMENTS) * Math.PI * 2 + t * 0.18);

      const pulse = 1 + 0.12 * Math.sin(t * 2.2 + i * 0.5);
      const hue = (baseHue + i * (360 / SYMMETRY_SEGMENTS)) % 360;

      ctx.fillStyle = `hsla(${hue}, 85%, 64%, 0.16)`;
      ctx.strokeStyle = `hsla(${hue}, 95%, 72%, 0.65)`;
      ctx.lineWidth = 1.5;

      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(95 * pulse, -22 * pulse);
      ctx.lineTo(155 * pulse, 0);
      ctx.lineTo(95 * pulse, 22 * pulse);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // Central aperture core
    const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    coreGrad.addColorStop(0.45, `hsla(${(baseHue + 180) % 360}, 95%, 70%, 0.65)`);
    coreGrad.addColorStop(1, "rgba(103, 232, 249, 0)");

    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Draw orbiting ambient particles.
   */
  function drawParticles() {
    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y);
    for (const p of state.particles) {
      const x = Math.cos(p.angle) * p.radius;
      const y = Math.sin(p.angle) * p.radius;
      ctx.fillStyle = `hsla(${(p.hue + state.time * 20) % 360}, 90%, 75%, 0.45)`;
      ctx.beginPath();
      ctx.arc(x, y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Draw the pointer bolometer reticle.
   */
  function drawReticle() {
    if (!state.pointer.active) return;

    const { x, y } = state.pointer;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = "rgba(103, 232, 249, 0.85)";
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.lineTo(-8, 0);
    ctx.moveTo(8, 0);
    ctx.lineTo(22, 0);
    ctx.moveTo(0, -22);
    ctx.lineTo(0, -8);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 22);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Render a single frame.
   */
  function render() {
    // Deep space background with subtle vignette
    const bg = ctx.createRadialGradient(
      CENTER_X,
      CENTER_Y,
      40,
      CENTER_X,
      CENTER_Y,
      GAME_WIDTH * 0.62
    );
    bg.addColorStop(0, "#111633");
    bg.addColorStop(1, "#05060e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    drawGrid();
    drawParticles();
    drawKaleidoscope();
    drawReticle();

    // Update HUD readouts
    energyEl.textContent = state.energy.toFixed(2);
    fpsEl.textContent = Math.round(state.fpsSmooth);
  }

  /**
   * Main requestAnimationFrame rendering loop.
   */
  function loop(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }

    const rawDt = (timestamp - state.lastTimestamp) / 1000;
    state.lastTimestamp = timestamp;
    const dt = Math.min(Math.max(rawDt, 0), MAX_DELTA);

    if (rawDt > 0) {
      const instantFps = 1 / rawDt;
      state.fpsSmooth += (instantFps - state.fpsSmooth) * 0.1;
    }

    if (state.running) {
      update(dt);
    }

    render();
    requestAnimationFrame(loop);
  }

  // Event listeners
  window.addEventListener("resize", configureCanvas);
  canvas.addEventListener("pointermove", updatePointer);
  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space") {
      event.preventDefault();
      state.running = !state.running;
    }
  });

  // Boot
  configureCanvas();
  initParticles();
  requestAnimationFrame(loop);
})();
