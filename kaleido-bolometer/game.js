(() => {
  "use strict";

  // Logical game dimensions
  const GAME_WIDTH = 960;
  const GAME_HEIGHT = 640;
  const CENTER_X = GAME_WIDTH / 2;
  const CENTER_Y = GAME_HEIGHT / 2;
  const MAX_DELTA = 0.05;
  const SYMMETRY_SEGMENTS = 12;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const energyEl = document.getElementById("energyValue");
  const fpsEl = document.getElementById("fpsValue");
  const hudLevelEl = document.getElementById("hudLevel");
  const hudDetectedEl = document.getElementById("hudDetected");
  const hudRemainingEl = document.getElementById("hudRemaining");
  const hudAngleEl = document.getElementById("hudAngle");
  const hudTimerEl = document.getElementById("hudTimer");
  const hudAlertFillEl = document.getElementById("hudAlertFill");
  const pauseBtn = document.getElementById("pauseBtn");
  const restartBtn = document.getElementById("restartBtn");

  // Menu elements
  const menuOverlay = document.getElementById("menuOverlay");
  const mainMenuPanel = document.getElementById("mainMenuPanel");
  const instructionsPanel = document.getElementById("instructionsPanel");
  const levelSelectPanel = document.getElementById("levelSelectPanel");
  const exitPanel = document.getElementById("exitPanel");
  const resultPanel = document.getElementById("resultPanel");
  const resultEyebrow = document.getElementById("resultEyebrow");
  const resultTitle = document.getElementById("resultTitle");
  const resultSummary = document.getElementById("resultSummary");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const retryLevelBtn = document.getElementById("retryLevelBtn");
  const resultMenuBtn = document.getElementById("resultMenuBtn");
  const selectedLevelLabel = document.getElementById("selectedLevelLabel");
  const levelCard0 = document.getElementById("levelCard0");
  const levelCard1 = document.getElementById("levelCard1");
  const levelStatus0 = document.getElementById("levelStatus0");
  const levelStatus1 = document.getElementById("levelStatus1");
  const levelHint = document.getElementById("levelHint");
  const levelCards = [levelCard0, levelCard1];

  const STORAGE_KEY = "kaleido_bolometer_level1_done";

  const LEVELS = [
    { name: "I. Rose Nave", subtitle: "Guided Starter Stage" },
    { name: "II. Twin Sanctum", subtitle: "Dual-Target Challenge" },
  ];

  const GAME_STATES = {
    MENU: "MENU",
    PLAYING: "PLAYING",
    PAUSED: "PAUSED",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
  };

  // Game state
  const state = {
    gameState: GAME_STATES.MENU,
    mode: "menu", // "menu" | "playing" (kept synced with gameState)
    muted: false,
    levelIndex: 0,
    level1Completed: localStorage.getItem(STORAGE_KEY) === "true",
    running: true,
    time: 0,
    lastTimestamp: 0,
    fpsSmooth: 60,
    energy: 0,
    pointer: {
      x: CENTER_X,
      y: CENTER_Y + 40,
      active: false,
    },
    motes: [],
    shards: [],
    heatSources: [],
    embers: [],
    selectedShardIndex: -1,
    lensAngleOffset: 0,
    symmetryAlignment: 0,
    alertLevel: 0,
    level2Timer: 90,
    shiftCooldown: 15,
    sentries: [
      { x: CENTER_X - 24, y: 455, dir: 1, speed: 52, status: "patrol" },
      { x: CENTER_X + 24, y: 585, dir: -1, speed: 44, status: "patrol" },
    ],
    scanPulses: [],
    keys: new Set(),
  };

  function syncLevelSelectUI() {
    if (state.level1Completed) {
      levelStatus0.textContent = "Completed";
      levelStatus0.classList.add("completed");
      levelCard1.disabled = false;
      levelCard1.setAttribute("aria-disabled", "false");
      levelCard1.classList.remove("locked");
      levelStatus1.textContent = "Unlocked";
      levelStatus1.classList.add("unlocked");
      levelHint.textContent = "Both chambers are unlocked. Choose your challenge.";
    } else {
      levelStatus0.textContent = "Available";
      levelStatus0.classList.remove("completed");
      levelCard1.disabled = true;
      levelCard1.setAttribute("aria-disabled", "true");
      levelCard1.classList.add("locked");
      levelStatus1.textContent = "Locked";
      levelStatus1.classList.remove("unlocked");
      levelHint.textContent = "Complete Level I to unlock the dual-target challenge.";
    }
    selectedLevelLabel.textContent = LEVELS[state.levelIndex].name;
    levelCards.forEach((c, i) => c.classList.toggle("active", i === state.levelIndex));
  }

  // Self-contained Web Audio API ambient music & SFX engine
  const audio = {
    ctx: null,
    musicStarted: false,
    masterGain: null,
    ensure() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = state.muted ? 0 : 0.28;
        this.masterGain.connect(this.ctx.destination);
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (!this.musicStarted) {
        this.musicStarted = true;
        this.startAmbientPad();
      }
      return true;
    },
    toggleMute() {
      state.muted = !state.muted;
      if (this.masterGain) this.masterGain.gain.value = state.muted ? 0 : 0.28;
    },
    startAmbientPad() {
      const notes = [146.83, 174.61, 220.0, 261.63]; // D minor ethereal chord
      for (const freq of notes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.value = 0.04;
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start();
      }
    },
    playTone(freq, duration = 0.18, type = "triangle", vol = 0.16) {
      if (state.muted || !this.ensure()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration);
    },
    playSelect() {
      this.playTone(587.33, 0.16, "sine", 0.14);
    },
    playPulse() {
      this.playTone(329.63, 0.45, "sine", 0.18);
      setTimeout(() => this.playTone(493.88, 0.35, "sine", 0.1), 80);
    },
    playWin() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
        setTimeout(() => this.playTone(f, 0.38, "triangle", 0.14), i * 110)
      );
    },
    playLose() {
      this.playTone(196, 0.55, "sawtooth", 0.1);
      setTimeout(() => this.playTone(146.83, 0.65, "sawtooth", 0.08), 180);
    },
  };

  /**
   * Draw drifting atmospheric fog wisps across the lower stone chamber.
   */
  function drawAtmosphericFog() {
    ctx.save();
    const drift = Math.sin(state.time * 0.25) * 45;
    const fogGrad = ctx.createLinearGradient(0, 420, 0, GAME_HEIGHT);
    fogGrad.addColorStop(0, "rgba(120, 115, 210, 0)");
    fogGrad.addColorStop(0.55, "rgba(105, 115, 200, 0.07)");
    fogGrad.addColorStop(1, "rgba(40, 48, 95, 0.18)");
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 420, GAME_WIDTH, GAME_HEIGHT - 420);

    for (let i = 0; i < 3; i++) {
      const fx = CENTER_X + Math.sin(state.time * 0.18 + i * 2.1) * 240 + drift * 0.4;
      const fy = 520 + i * 32;
      const r = 180 + i * 35;
      const wisp = ctx.createRadialGradient(fx, fy, 10, fx, fy, r);
      wisp.addColorStop(0, "rgba(165, 180, 252, 0.06)");
      wisp.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = wisp;
      ctx.beginPath();
      ctx.ellipse(fx, fy, r * 1.4, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Switch which stained-glass panel is shown inside the menu overlay.
   */
  function showMenuPanel(panelToShow) {
    for (const panel of [mainMenuPanel, instructionsPanel, levelSelectPanel, exitPanel, resultPanel]) {
      panel.classList.toggle("hidden", panel !== panelToShow);
    }
  }

  function showResultScreen(isWin, reasonText) {
    state.running = false;
    state.gameState = isWin ? GAME_STATES.LEVEL_COMPLETE : GAME_STATES.GAME_OVER;
    menuOverlay.classList.remove("hidden");
    showMenuPanel(resultPanel);

    if (isWin) {
      audio.playWin();
      resultEyebrow.textContent = "Chamber Mapped";
      resultTitle.textContent = state.levelIndex === 0 ? "Level I Complete!" : "Sanctum Mastered!";
      resultTitle.style.color = "#6ee7b7";
      resultSummary.textContent =
        reasonText || "All required hidden heat sources have been successfully mapped.";
      nextLevelBtn.classList.toggle("hidden", state.levelIndex !== 0);
      retryLevelBtn.textContent = "Replay Level";
    } else {
      audio.playLose();
      resultEyebrow.textContent = "Detection Failed";
      resultTitle.textContent = "Game Over";
      resultTitle.style.color = "#fb7185";
      resultSummary.textContent =
        reasonText || "The alert system reached its maximum.";
      nextLevelBtn.classList.add("hidden");
      retryLevelBtn.textContent = "Retry Level";
    }
  }

  function openMenu() {
    state.gameState = GAME_STATES.MENU;
    state.mode = "menu";
    menuOverlay.classList.remove("hidden");
    syncLevelSelectUI();
    showMenuPanel(mainMenuPanel);
  }

  function startGame() {
    if (state.levelIndex === 1 && !state.level1Completed) {
      state.levelIndex = 0;
    }
    state.gameState = GAME_STATES.PLAYING;
    state.mode = "playing";
    state.running = true;
    menuOverlay.classList.add("hidden");
    initHeatSourcesForLevel(state.levelIndex);
  }

  function createShardsForLevel(levelIndex) {
    const count = levelIndex === 0 ? 4 : 8;
    const rx = levelIndex === 0 ? 210 : 250;
    const ry = levelIndex === 0 ? 128 : 148;
    const hues = [190, 275, 42, 320, 175, 255, 28, 210];
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + (levelIndex === 0 ? Math.PI / 4 : Math.PI / 8);
      return {
        baseX: CENTER_X + Math.cos(angle) * rx,
        baseY: CENTER_Y + 48 + Math.sin(angle) * ry,
        size: 16 + (i % 2) * 6,
        phase: i * 0.85,
        angle,
        targetAngle: angle,
        hue: hues[i % hues.length],
        aligned: false,
      };
    });
  }

  function initHeatSourcesForLevel(levelIndex) {
    state.shards = createShardsForLevel(levelIndex);
    state.selectedShardIndex = -1;
    state.lensAngleOffset = 0;
    state.scanPulses = [];
    state.embers = [];
    state.alertLevel = 0;
    state.level2Timer = 90;
    state.shiftCooldown = 15;

    if (levelIndex === 0) {
      // Level 1: Calm guided tutorial stage with 1 central heat source
      state.heatSources = [
        { x: CENTER_X, y: 495, radius: 115, reveal: 0, baseIntensity: 1.0, label: "Core Conduit" },
      ];
    } else {
      // Level 2: Complex dual-target challenge
      state.heatSources = [
        { x: 205, y: 470, radius: 92, reveal: 0, baseIntensity: 0.92, label: "West Brazier" },
        { x: 755, y: 470, radius: 92, reveal: 0, baseIntensity: 0.92, label: "East Vent" },
      ];
    }

    // Introduce misaligned symmetry axes (gentler offset on Level 1 tutorial)
    const maxOffset = levelIndex === 0 ? 0.48 : 1.05;
    state.shards.forEach((s, i) => {
      const sign = i % 2 === 0 ? 1 : -1;
      const spread = 0.45 + ((i * 37) % 10) / 18;
      s.angle = s.targetAngle + sign * maxOffset * spread;
    });
  }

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
   * Seed ambient dust motes, glowing symmetry shards, and hidden heat sources.
   */
  function initWorld() {
    // Floating dust motes drifting through the stained-glass beams
    state.motes = Array.from({ length: 65 }, () => ({
      x: Math.random() * GAME_WIDTH,
      y: Math.random() * GAME_HEIGHT,
      r: 0.8 + Math.random() * 2.0,
      vx: -6 + Math.random() * 12,
      vy: -8 - Math.random() * 10,
      alpha: 0.15 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      hue: Math.random() > 0.5 ? 195 : 285,
    }));

    // Floating crystalline symmetry shards arranged around the sanctum
    state.shards = Array.from({ length: 8 }, (_, i) => {
      const angle = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rx = 250;
      const ry = 148;
      return {
        baseX: CENTER_X + Math.cos(angle) * rx,
        baseY: CENTER_Y + 48 + Math.sin(angle) * ry,
        size: 16 + (i % 2) * 6,
        phase: i * 0.85,
        angle,
        hue: [190, 275, 42, 320, 175, 255, 28, 210][i],
      };
    });

    initHeatSourcesForLevel(state.levelIndex);
    state.embers = [];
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

    // Keyboard aiming cursor movement (Arrow keys / WASD)
    if (state.mode === "playing") {
      const moveSpeed = 340;
      let mx = 0;
      let my = 0;
      if (state.keys.has("ArrowLeft") || state.keys.has("KeyA")) mx -= 1;
      if (state.keys.has("ArrowRight") || state.keys.has("KeyD")) mx += 1;
      if (state.keys.has("ArrowUp") || state.keys.has("KeyW")) my -= 1;
      if (state.keys.has("ArrowDown") || state.keys.has("KeyS")) my += 1;

      if (mx !== 0 || my !== 0) {
        const len = Math.hypot(mx, my);
        state.pointer.x = Math.max(20, Math.min(GAME_WIDTH - 20, state.pointer.x + (mx / len) * moveSpeed * dt));
        state.pointer.y = Math.max(20, Math.min(GAME_HEIGHT - 20, state.pointer.y + (my / len) * moveSpeed * dt));
        state.pointer.active = true;
      }

      // Keyboard angle adjustment (Q / E)
      const rotateDir = (state.keys.has("KeyE") ? 1 : 0) - (state.keys.has("KeyQ") ? 1 : 0);
      if (rotateDir !== 0) {
        if (state.selectedShardIndex >= 0 && state.shards[state.selectedShardIndex]) {
          const s = state.shards[state.selectedShardIndex];
          const prevDiff = Math.abs(s.angle - s.targetAngle);
          s.angle += rotateDir * 2.1 * dt;
          const nextDiff = Math.abs(s.angle - s.targetAngle);
          // Excessive/incorrect adjustment raises alert meter on Level 2
          if (state.levelIndex === 1 && nextDiff > prevDiff) {
            state.alertLevel = Math.min(100, state.alertLevel + 32 * dt);
          }
        } else {
          state.lensAngleOffset += rotateDir * 1.8 * dt;
        }
      }

      // Passive alert decay, stage timer, periodic symmetry shift, and sentry patrol
      if (state.gameState === GAME_STATES.PLAYING) {
        state.alertLevel = Math.max(0, state.alertLevel - 11 * dt);
        if (state.levelIndex === 1) {
          const allFound =
            state.heatSources.length > 0 &&
            state.heatSources.every((s) => s.reveal >= 0.85);
          if (!allFound) {
            state.level2Timer = Math.max(0, state.level2Timer - dt);
            state.shiftCooldown -= dt;
            if (state.shiftCooldown <= 0) {
              state.shiftCooldown = 15;
              const idx = Math.floor(Math.random() * state.shards.length);
              if (state.shards[idx]) {
                state.shards[idx].targetAngle += (Math.random() > 0.5 ? 1 : -1) * 0.28;
              }
            }
          }
          for (const sentry of state.sentries) {
            if (state.alertLevel >= 75) sentry.status = "alert";
            else if (state.alertLevel >= 35) sentry.status = "suspicious";
            else sentry.status = "patrol";

            const speedMult =
              sentry.status === "alert" ? 1.85 : sentry.status === "suspicious" ? 1.35 : 1;
            sentry.y += sentry.dir * sentry.speed * speedMult * dt;
            if (sentry.y > GAME_HEIGHT - 44) {
              sentry.y = GAME_HEIGHT - 44;
              sentry.dir = -1;
            } else if (sentry.y < 430) {
              sentry.y = 430;
              sentry.dir = 1;
            }

            // Collision: aiming cursor vs patrolling sentry
            if (
              state.pointer.active &&
              Math.hypot(state.pointer.x - sentry.x, state.pointer.y - sentry.y) < 30
            ) {
              state.alertLevel = Math.min(100, state.alertLevel + 48 * dt);
            }
          }

          // Check GAME_OVER conditions on Level 2
          if (state.level2Timer <= 0) {
            showResultScreen(false, "The stage timer expired before both heat sources were mapped.");
          } else if (state.alertLevel >= 100) {
            showResultScreen(false, "The alert system reached 100% and alerted the sentries.");
          }
        }

        // Check LEVEL_COMPLETE condition on any active level
        const allDetected =
          state.heatSources.length > 0 &&
          state.heatSources.every((s) => s.reveal >= 0.85);
        if (allDetected && state.gameState === GAME_STATES.PLAYING) {
          if (state.levelIndex === 0 && !state.level1Completed) {
            state.level1Completed = true;
            localStorage.setItem(STORAGE_KEY, "true");
            syncLevelSelectUI();
          }
          const summary =
            state.levelIndex === 0
              ? "Core Conduit mapped! Level II: Twin Sanctum is now unlocked."
              : `Both heat targets mapped with ${Math.ceil(state.level2Timer)}s remaining!`;
          showResultScreen(true, summary);
        }
      }
    }

    // Compute live symmetry-axis alignment across all shards
    if (state.shards.length > 0) {
      let alignedScore = 0;
      for (const s of state.shards) {
        const target = typeof s.targetAngle === "number" ? s.targetAngle : s.angle;
        let diff = Math.abs((s.angle - target) % (Math.PI * 2));
        if (diff > Math.PI) diff = Math.PI * 2 - diff;
        s.aligned = diff < 0.18; // Within ~10°
        alignedScore += Math.max(0, 1 - diff / 1.1);
      }
      state.symmetryAlignment = (alignedScore / state.shards.length) * 100;
    }

    // Update expanding bolometer scan pulses
    for (let i = state.scanPulses.length - 1; i >= 0; i--) {
      const p = state.scanPulses[i];
      p.radius += 340 * dt;
      p.alpha -= 0.75 * dt;
      if (p.alpha <= 0) state.scanPulses.splice(i, 1);
    }

    // Check beam-to-heat-source alignment boost
    for (const src of state.heatSources) {
      let beamHit = false;
      const shardsToCheck =
        state.selectedShardIndex >= 0
          ? [state.shards[state.selectedShardIndex]]
          : state.shards;
      for (const s of shardsToCheck) {
        if (!s) continue;
        const bob = Math.sin(state.time * 1.6 + s.phase) * 9;
        const sx = s.baseX;
        const sy = s.baseY + bob;
        const dx = Math.cos(s.angle);
        const dy = Math.sin(s.angle);
        const toX = src.x - sx;
        const toY = src.y - sy;
        const proj = toX * dx + toY * dy;
        if (proj > 0 && proj < 520) {
          const perpDist = Math.abs(toX * dy - toY * dx);
          if (perpDist < src.radius * 0.62) {
            beamHit = true;
            break;
          }
        }
      }
      if (beamHit) {
        src.reveal = Math.min(1, src.reveal + dt * 0.55);
      }
    }

    // Drift dust motes
    for (const m of state.motes) {
      m.x += m.vx * dt + Math.sin(state.time * 0.8 + m.phase) * 5 * dt;
      m.y += m.vy * dt;
      if (m.y < -10) {
        m.y = GAME_HEIGHT + 10;
        m.x = Math.random() * GAME_WIDTH;
      }
      if (m.x < -10) m.x = GAME_WIDTH + 10;
      if (m.x > GAME_WIDTH + 10) m.x = -10;
    }

    // Update hidden heat source reveal & spawn subtle rising embers
    let peakSignal = 0;
    for (const src of state.heatSources) {
      const dist = state.pointer.active
        ? Math.hypot(state.pointer.x - src.x, state.pointer.y - src.y)
        : 9999;

      const proximity = Math.max(0, 1 - dist / (src.radius * 1.65));
      const targetReveal = Math.pow(proximity, 1.35);
      src.reveal += (targetReveal - src.reveal) * Math.min(dt * 6, 1);

      const signal = proximity * src.baseIntensity;
      if (signal > peakSignal) peakSignal = signal;

      // Mark Level 1 complete when its guided heat source is strongly revealed during play
      if (
        state.mode === "playing" &&
        state.levelIndex === 0 &&
        !state.level1Completed &&
        src.reveal > 0.85
      ) {
        state.level1Completed = true;
        localStorage.setItem(STORAGE_KEY, "true");
        syncLevelSelectUI();
      }

      // Occasional ambient ember even when hidden; more when revealed
      const spawnChance = (0.015 + src.reveal * 0.14) * dt * 60;
      if (Math.random() < spawnChance) {
        state.embers.push({
          x: src.x + (Math.random() - 0.5) * 32,
          y: src.y + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 18,
          vy: -24 - Math.random() * 44,
          life: 1,
          decay: 0.45 + Math.random() * 0.55,
          r: 1.2 + Math.random() * (1.8 + src.reveal * 2),
          hue: 22 + Math.random() * 28,
        });
      }
    }

    // Update embers
    for (let i = state.embers.length - 1; i >= 0; i--) {
      const e = state.embers[i];
      e.x += e.vx * dt + Math.sin(state.time * 4 + i) * 10 * dt;
      e.y += e.vy * dt;
      e.life -= e.decay * dt;
      if (e.life <= 0) state.embers.splice(i, 1);
    }

    // Bolometer energy readout blends ambient chamber pulse + nearest hidden heat source
    const ambient = 14 + 6 * Math.sin(state.time * 1.6);
    const targetEnergy = ambient + peakSignal * 80;
    state.energy += (targetEnergy - state.energy) * Math.min(dt * 7, 1);
  }

  /**
   * Draw the dark stone chamber background and vaulted walls.
   */
  function drawChamberBackdrop() {
    const bg = ctx.createRadialGradient(
      CENTER_X,
      195,
      40,
      CENTER_X,
      CENTER_Y,
      GAME_WIDTH * 0.72
    );
    bg.addColorStop(0, "#1c1738");
    bg.addColorStop(0.45, "#0d0d20");
    bg.addColorStop(1, "#04040a");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Recessed rear wall arch
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(140, 420);
    ctx.lineTo(140, 175);
    ctx.quadraticCurveTo(CENTER_X, -25, 820, 175);
    ctx.lineTo(820, 420);
    ctx.closePath();
    const wallGrad = ctx.createLinearGradient(0, 40, 0, 420);
    wallGrad.addColorStop(0, "#191532");
    wallGrad.addColorStop(1, "#0b0a18");
    ctx.fillStyle = wallGrad;
    ctx.fill();
    ctx.strokeStyle = "rgba(138, 128, 195, 0.16)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // Subtle stone masonry courses on the rear wall
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
    ctx.lineWidth = 1;
    for (let y = 90; y < 420; y += 34) {
      ctx.beginPath();
      ctx.moveTo(140, y);
      ctx.lineTo(820, y);
      ctx.stroke();
    }
    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draw a detailed stained-glass rose window divided into symmetrical sections
   * with geometric tracery, jewel-toned glass, and embedded adjustable mirror shards.
   */
  function drawRoseWindow(cx, cy, radius, petals, timeOffset = 0, intensity = 1) {
    const t = state.time * 0.1 + timeOffset;
    const isMain = radius >= 90;
    const palette = ["#38bdf8", "#a855f7", "#f59e0b", "#ec4899", "#2dd4bf", "#6366f1"];

    ctx.save();
    ctx.translate(cx, cy);

    // Outer ambient glow
    const halo = ctx.createRadialGradient(0, 0, radius * 0.25, 0, 0, radius * 1.65);
    halo.addColorStop(0, `rgba(125, 110, 255, ${0.3 * intensity})`);
    halo.addColorStop(0.55, `rgba(72, 165, 255, ${0.13 * intensity})`);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // Deep obsidian window backing
    ctx.fillStyle = "#080716";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // Symmetrical stained-glass sections
    const sectorStep = (Math.PI * 2) / petals;
    for (let i = 0; i < petals; i++) {
      const a0 = i * sectorStep + t * 0.15;
      const a1 = a0 + sectorStep * 0.88;
      const mid = (a0 + a1) * 0.5;
      const color = palette[i % palette.length];
      const altColor = palette[(i + 2) % palette.length];

      // 1. Base wedge glass pane
      ctx.save();
      ctx.globalAlpha = (0.48 + 0.14 * Math.sin(state.time * 1.4 + i)) * intensity;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius * 0.92, a0, a1);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 2. Outer geometric trefoil arch lobe
      ctx.save();
      ctx.rotate(mid);
      ctx.fillStyle = altColor;
      ctx.globalAlpha = 0.72 * intensity;
      ctx.beginPath();
      ctx.arc(radius * 0.8, 0, radius * 0.11, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#141126";
      ctx.lineWidth = Math.max(1.2, radius * 0.018);
      ctx.stroke();

      // 3. Middle geometric lancet diamond
      ctx.fillStyle = palette[(i + 4) % palette.length];
      ctx.globalAlpha = 0.78 * intensity;
      ctx.beginPath();
      ctx.moveTo(radius * 0.24, 0);
      ctx.lineTo(radius * 0.48, -radius * 0.085);
      ctx.lineTo(radius * 0.7, 0);
      ctx.lineTo(radius * 0.48, radius * 0.085);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 4. Embedded adjustable mirror shard inside each section
      const shardRef = state.shards[i % state.shards.length];
      const shardTilt = isMain
        ? (shardRef ? shardRef.angle * 0.5 : 0) + state.lensAngleOffset * 0.6
        : state.lensAngleOffset * 0.4;
      const isHighlighted = isMain && state.selectedShardIndex === (i % state.shards.length);

      ctx.save();
      ctx.translate(radius * 0.5, 0);
      ctx.rotate(shardTilt);
      ctx.globalAlpha = isHighlighted ? 0.98 : 0.78 * intensity;
      ctx.fillStyle = isHighlighted ? "#fef08a" : "rgba(224, 242, 254, 0.85)";
      ctx.strokeStyle = isHighlighted ? "#ffffff" : "rgba(103, 232, 249, 0.9)";
      ctx.lineWidth = isHighlighted ? 1.8 : 1;

      const ms = radius * 0.085;
      ctx.beginPath();
      ctx.moveTo(-ms, 0);
      ctx.lineTo(0, -ms * 0.45);
      ctx.lineTo(ms, 0);
      ctx.lineTo(0, ms * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 5. Radial gothic lead mullion dividing sections
      ctx.strokeStyle = "#161327";
      ctx.lineWidth = Math.max(1.5, radius * 0.024);
      ctx.beginPath();
      ctx.moveTo(radius * 0.14, 0);
      ctx.lineTo(radius * 0.96, 0);
      ctx.stroke();

      ctx.restore();
    }

    // Concentric gothic lead tracery rings
    ctx.strokeStyle = "#161327";
    ctx.lineWidth = Math.max(2, radius * 0.032);
    for (const frac of [0.96, 0.72, 0.36, 0.17]) {
      ctx.beginPath();
      ctx.arc(0, 0, radius * frac, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inner star/polygon lattice
    ctx.save();
    ctx.rotate(-t * 0.2);
    ctx.strokeStyle = `rgba(253, 230, 138, ${0.42 * intensity})`;
    ctx.lineWidth = Math.max(1, radius * 0.015);
    ctx.beginPath();
    for (let i = 0; i <= petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const rr = i % 2 === 0 ? radius * 0.34 : radius * 0.2;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();

    // Stone bezel highlight
    ctx.strokeStyle = "rgba(180, 175, 235, 0.38)";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();

    // Central luminous oculus
    const core = ctx.createRadialGradient(0, 0, 1, 0, 0, radius * 0.18);
    core.addColorStop(0, "rgba(255, 248, 220, 0.96)");
    core.addColorStop(0.5, "rgba(251, 191, 36, 0.58)");
    core.addColorStop(1, "rgba(168, 85, 247, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  /**
   * Draw volumetric light shafts falling from the rose windows.
   */
  function drawLightShafts() {
    ctx.save();
    ctx.globalCompositeOperation = "screen";

    const shafts = [
      { topX: CENTER_X, topW: 115, botX: CENTER_X, botW: 360, topY: 165, color: "rgba(130, 120, 255, 0.10)" },
      { topX: 250, topW: 48, botX: 330, botW: 170, topY: 215, color: "rgba(56, 189, 248, 0.08)" },
      { topX: 710, topW: 48, botX: 630, botW: 170, topY: 215, color: "rgba(244, 114, 182, 0.08)" },
    ];

    for (const s of shafts) {
      const grad = ctx.createLinearGradient(s.topX, s.topY, s.botX, GAME_HEIGHT);
      grad.addColorStop(0, s.color);
      grad.addColorStop(0.75, s.color.replace(/0\.\d+\)$/, "0.02)"));
      grad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(s.topX - s.topW / 2, s.topY);
      ctx.lineTo(s.topX + s.topW / 2, s.topY);
      ctx.lineTo(s.botX + s.botW / 2, GAME_HEIGHT);
      ctx.lineTo(s.botX - s.botW / 2, GAME_HEIGHT);
      ctx.closePath();
      ctx.fill();
    }

    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draw ancient floor perspective and inlaid bolometer rune circle.
   */
  function drawFloor() {
    ctx.save();

    // Stone floor plane
    const floorGrad = ctx.createLinearGradient(0, 395, 0, GAME_HEIGHT);
    floorGrad.addColorStop(0, "#121024");
    floorGrad.addColorStop(0.5, "#0b0a18");
    floorGrad.addColorStop(1, "#05050c");
    ctx.fillStyle = floorGrad;
    ctx.beginPath();
    ctx.moveTo(0, 405);
    ctx.lineTo(GAME_WIDTH, 405);
    ctx.lineTo(GAME_WIDTH, GAME_HEIGHT);
    ctx.lineTo(0, GAME_HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Subtle perspective tile lines
    ctx.strokeStyle = "rgba(150, 145, 220, 0.07)";
    ctx.lineWidth = 1;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(CENTER_X + i * 75, 405);
      ctx.lineTo(CENTER_X + i * 165, GAME_HEIGHT);
      ctx.stroke();
    }

    // Carved ancient elliptical rune circle on the chamber floor
    ctx.translate(CENTER_X, 500);
    ctx.scale(1, 0.36);

    for (const r of [110, 185, 265, 320]) {
      ctx.strokeStyle = r === 185 ? "rgba(103, 232, 249, 0.28)" : "rgba(167, 139, 250, 0.16)";
      ctx.lineWidth = r === 185 ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (let i = 0; i < SYMMETRY_SEGMENTS; i++) {
      const a = (i / SYMMETRY_SEGMENTS) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 110, Math.sin(a) * 110);
      ctx.lineTo(Math.cos(a) * 320, Math.sin(a) * 320);
      ctx.strokeStyle = "rgba(167, 139, 250, 0.12)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draw flanking ancient carved stone pillars framing the chamber.
   */
  function drawPillars() {
    const pillarDefs = [
      { x: 64, w: 66, side: "left" },
      { x: 184, w: 34, side: "left" },
      { x: GAME_WIDTH - 130, w: 66, side: "right" },
      { x: GAME_WIDTH - 218, w: 34, side: "right" },
    ];

    for (const p of pillarDefs) {
      const grad = ctx.createLinearGradient(p.x, 0, p.x + p.w, 0);
      if (p.side === "left") {
        grad.addColorStop(0, "#05040c");
        grad.addColorStop(0.75, "#151226");
        grad.addColorStop(1, "#2f2a52");
      } else {
        grad.addColorStop(0, "#2f2a52");
        grad.addColorStop(0.25, "#151226");
        grad.addColorStop(1, "#05040c");
      }

      ctx.fillStyle = grad;
      ctx.fillRect(p.x, 0, p.w, GAME_HEIGHT);

      // Pillar capital & plinth bands
      ctx.fillStyle = "rgba(190, 180, 255, 0.12)";
      ctx.fillRect(p.x - 4, 86, p.w + 8, 12);
      ctx.fillRect(p.x - 5, 405, p.w + 10, 14);
    }
  }

  /**
   * Draw hidden heat sources (subtle shimmer when concealed, glowing locked indicators when detected).
   */
  function drawHeatSources() {
    for (const src of state.heatSources) {
      const pulse = 0.5 + 0.5 * Math.sin(state.time * 3.1 + src.x * 0.02);
      const isDetected = src.reveal >= 0.85;
      const baseAlpha = 0.035 + 0.025 * pulse; // Faint shimmer while hidden
      const alpha = baseAlpha + src.reveal * 0.72;
      const r = 24 + src.reveal * 64 + pulse * 7;

      ctx.save();
      ctx.globalCompositeOperation = "screen";

      const grad = ctx.createRadialGradient(src.x, src.y, 2, src.x, src.y, r);
      grad.addColorStop(0, `rgba(255, 236, 175, ${Math.min(alpha, 0.95)})`);
      grad.addColorStop(0.38, `rgba(255, 118, 52, ${alpha * 0.6})`);
      grad.addColorStop(1, "rgba(180, 25, 20, 0)");

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(src.x, src.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Thermal ripple rings and progress arc when scanning reveals the source
      if (src.reveal > 0.08) {
        const ringR = 24 + src.reveal * 28 + pulse * 4;

        ctx.strokeStyle = isDetected
          ? "rgba(253, 230, 138, 0.92)"
          : `rgba(255, 175, 95, ${src.reveal * 0.75})`;
        ctx.lineWidth = isDetected ? 2.2 : 1.5;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(src.x, src.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Solid detection progress arc
        ctx.strokeStyle = isDetected
          ? "rgba(110, 231, 183, 0.95)"
          : "rgba(103, 232, 249, 0.85)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(
          src.x,
          src.y,
          ringR + 6,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * Math.min(src.reveal, 1)
        );
        ctx.stroke();
      }
      ctx.restore();

      // Glowing visual badge once detected by the bolometer network
      if (isDetected) {
        const label = `● ${src.label.toUpperCase()} DETECTED`;
        ctx.save();
        ctx.font = "600 10px system-ui, sans-serif";
        const tw = ctx.measureText(label).width;
        const bx = src.x - (tw + 16) / 2;
        const by = src.y - 72;

        ctx.fillStyle = "rgba(8, 12, 26, 0.88)";
        ctx.strokeStyle = "rgba(253, 230, 138, 0.85)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx, by, tw + 16, 20, 999);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#fde68a";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, src.x, by + 10);
        ctx.restore();
      }
    }
  }

  /**
   * Draw glowing floating symmetry shards around the chamber.
   */
  function drawShards() {
    for (let i = 0; i < state.shards.length; i++) {
      const s = state.shards[i];
      const isSelected = i === state.selectedShardIndex;
      const bob = Math.sin(state.time * 1.6 + s.phase) * 9;
      const x = s.baseX;
      const y = s.baseY + bob;
      const tilt = isSelected
        ? s.angle
        : Math.sin(state.time * 0.9 + s.phase) * 0.18 + s.angle * 0.15;

      // Energy tether beam from selected shard to central bolometer lens
      if (isSelected) {
        ctx.save();
        ctx.strokeStyle = `hsla(${s.hue}, 100%, 78%, 0.55)`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(CENTER_X, CENTER_Y + 48);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);

      // Selection ring
      if (isSelected) {
        ctx.strokeStyle = `rgba(253, 230, 138, ${0.7 + 0.3 * Math.sin(state.time * 6)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, s.size * 1.75, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft outer halo
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, s.size * (isSelected ? 2.6 : 2.1));
      glow.addColorStop(0, `hsla(${s.hue}, 95%, 72%, ${isSelected ? 0.65 : 0.42})`);
      glow.addColorStop(1, `hsla(${s.hue}, 95%, 60%, 0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, s.size * (isSelected ? 2.6 : 2.1), 0, Math.PI * 2);
      ctx.fill();

      // Faceted crystal body
      const w = s.size * 0.58;
      const h = s.size * 1.35;
      ctx.fillStyle = `hsla(${s.hue}, 88%, 68%, 0.72)`;
      ctx.strokeStyle = isSelected ? "#fef08a" : `hsla(${s.hue}, 100%, 88%, 0.95)`;
      ctx.lineWidth = isSelected ? 2 : 1.4;

      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w, 0);
      ctx.lineTo(0, h);
      ctx.lineTo(-w, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner bright facet
      ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
      ctx.beginPath();
      ctx.moveTo(0, -h);
      ctx.lineTo(w * 0.35, -h * 0.05);
      ctx.lineTo(0, h * 0.65);
      ctx.lineTo(-w * 0.65, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }
  }

  /**
   * Draw floating dust motes and warm embers.
   */
  function drawMotesAndEmbers() {
    ctx.save();
    for (const m of state.motes) {
      ctx.fillStyle = `hsla(${m.hue}, 90%, 80%, ${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "screen";
    for (const e of state.embers) {
      ctx.fillStyle = `hsla(${e.hue}, 100%, 66%, ${e.life})`;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Draw the central kaleidoscopic bolometer lens hovering above the rune circle.
   */
  function drawBolometerLens() {
    const t = state.time;
    const baseHue = (t * 24) % 360;

    ctx.save();
    ctx.translate(CENTER_X, CENTER_Y + 48);

    for (let i = 0; i < SYMMETRY_SEGMENTS; i++) {
      ctx.save();
      ctx.rotate((i / SYMMETRY_SEGMENTS) * Math.PI * 2 + t * 0.16 + state.lensAngleOffset);

      const pulse = 1 + 0.1 * Math.sin(t * 2.2 + i * 0.5);
      const hue = (baseHue + i * (360 / SYMMETRY_SEGMENTS)) % 360;

      ctx.fillStyle = `hsla(${hue}, 85%, 65%, 0.14)`;
      ctx.strokeStyle = `hsla(${hue}, 95%, 76%, 0.58)`;
      ctx.lineWidth = 1.25;

      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(54 * pulse, -13 * pulse);
      ctx.lineTo(86 * pulse, 0);
      ctx.lineTo(54 * pulse, 13 * pulse);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    // Glowing aperture core
    const coreGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
    coreGrad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    coreGrad.addColorStop(0.45, `hsla(${(baseHue + 180) % 360}, 95%, 72%, 0.65)`);
    coreGrad.addColorStop(1, "rgba(103, 232, 249, 0)");
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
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

    const energyNorm = Math.min(state.energy / 100, 1);
    const ringColor =
      energyNorm > 0.55
        ? "rgba(255, 190, 95, 0.92)"
        : "rgba(103, 232, 249, 0.85)";

    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 18 + energyNorm * 8, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-26, 0);
    ctx.lineTo(-10, 0);
    ctx.moveTo(10, 0);
    ctx.lineTo(26, 0);
    ctx.moveTo(0, -26);
    ctx.lineTo(0, -10);
    ctx.moveTo(0, 10);
    ctx.lineTo(0, 26);
    ctx.stroke();

    // Expanding bolometer scan pulses
    for (const p of state.scanPulses) {
      ctx.strokeStyle = `rgba(103, 232, 249, ${Math.max(p.alpha, 0)})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  /**
   * Reflect a normalized direction vector (dx, dy) across a mirror normal (nx, ny).
   */
  function reflectVector(dx, dy, nx, ny) {
    const dot = dx * nx + dy * ny;
    return {
      dx: dx - 2 * dot * nx,
      dy: dy - 2 * dot * ny,
    };
  }

  /**
   * Draw multi-bounce scanning beams using the law of reflection across mirror shards
   * and heat receivers, plus a live angle readout on the selected shard.
   */
  function drawScanningBeams() {
    if (state.mode !== "playing") return;

    const MAX_BOUNCES = 5;
    const lensX = CENTER_X;
    const lensY = CENTER_Y + 48;
    const startShard =
      state.selectedShardIndex >= 0
        ? state.shards[state.selectedShardIndex]
        : state.shards[0];

    if (!startShard) return;

    const getShardPos = (s) => ({
      x: s.baseX,
      y: s.baseY + Math.sin(state.time * 1.6 + s.phase) * 9,
    });

    // Initial ray from the central bolometer lens toward the active mirror shard
    let ox = lensX;
    let oy = lensY;
    const sp0 = getShardPos(startShard);
    let len0 = Math.hypot(sp0.x - ox, sp0.y - oy) || 1;
    let dx = (sp0.x - ox) / len0;
    let dy = (sp0.y - oy) / len0;
    let lastShard = null;

    const bounceColors = [
      "rgba(103, 232, 249, 0.9)",
      "rgba(192, 132, 252, 0.88)",
      "rgba(244, 114, 182, 0.86)",
      "rgba(253, 230, 138, 0.9)",
      "rgba(110, 231, 183, 0.9)",
    ];

    ctx.save();
    for (let bounce = 0; bounce < MAX_BOUNCES; bounce++) {
      let closestDist = 760;
      let hitType = "none";
      let hitTarget = null;
      let hitX = ox + dx * closestDist;
      let hitY = oy + dy * closestDist;

      // Test against mirror shards (exclude the shard we just reflected off)
      for (const s of state.shards) {
        if (s === lastShard) continue;
        const pos = getShardPos(s);
        const toX = pos.x - ox;
        const toY = pos.y - oy;
        const proj = toX * dx + toY * dy;
        if (proj > 12 && proj < closestDist) {
          const perp = Math.abs(toX * dy - toY * dx);
          if (perp <= s.size * 1.25) {
            closestDist = proj;
            hitType = "shard";
            hitTarget = s;
            hitX = pos.x;
            hitY = pos.y;
          }
        }
      }

      // Test against heat receivers
      for (const src of state.heatSources) {
        const toX = src.x - ox;
        const toY = src.y - oy;
        const proj = toX * dx + toY * dy;
        if (proj > 12 && proj < closestDist) {
          const perp = Math.abs(toX * dy - toY * dx);
          if (perp <= src.radius * 0.62) {
            closestDist = proj;
            hitType = "receiver";
            hitTarget = src;
            hitX = ox + dx * proj;
            hitY = oy + dy * proj;
          }
        }
      }

      // Draw beam segment
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const segGrad = ctx.createLinearGradient(ox, oy, hitX, hitY);
      if (hitType === "receiver") {
        segGrad.addColorStop(0, "rgba(253, 230, 138, 0.95)");
        segGrad.addColorStop(1, "rgba(255, 118, 52, 0.9)");
      } else {
        const c = bounceColors[bounce % bounceColors.length];
        segGrad.addColorStop(0, c);
        segGrad.addColorStop(1, bounceColors[(bounce + 1) % bounceColors.length]);
      }

      ctx.strokeStyle = segGrad;
      ctx.lineWidth = Math.max(1.8, 3.8 - bounce * 0.45);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(hitX, hitY);
      ctx.stroke();

      // Bounce node flare
      const flareR = hitType === "receiver" ? 28 : hitType === "shard" ? 16 : 0;
      if (flareR > 0) {
        const flare = ctx.createRadialGradient(hitX, hitY, 1, hitX, hitY, flareR);
        flare.addColorStop(0, "rgba(255, 250, 220, 0.95)");
        flare.addColorStop(
          1,
          hitType === "receiver" ? "rgba(255, 108, 48, 0)" : "rgba(103, 232, 249, 0)"
        );
        ctx.fillStyle = flare;
        ctx.beginPath();
        ctx.arc(hitX, hitY, flareR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (hitType === "receiver") {
        // Multi-bounce beam charges the heat receiver
        hitTarget.reveal = Math.min(1, hitTarget.reveal + 0.015);
        break;
      }

      if (hitType === "shard") {
        // Law of reflection: R = D - 2(D·N)N using shard angle as mirror normal basis
        const nx = -Math.sin(hitTarget.angle);
        const ny = Math.cos(hitTarget.angle);
        const reflected = reflectVector(dx, dy, nx, ny);
        const rLen = Math.hypot(reflected.dx, reflected.dy) || 1;
        dx = reflected.dx / rLen;
        dy = reflected.dy / rLen;
        ox = hitX;
        oy = hitY;
        lastShard = hitTarget;
      } else {
        break;
      }
    }

    // Visual shard angle readout pill for selected shard
    if (state.selectedShardIndex >= 0 && state.shards[state.selectedShardIndex]) {
      const sel = state.shards[state.selectedShardIndex];
      const pos = getShardPos(sel);
      const deg = (((sel.angle * 180) / Math.PI) % 360 + 360) % 360;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.strokeStyle = "rgba(253, 230, 138, 0.65)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, sel.size * 2.15, 0, sel.angle, sel.angle < 0);
      ctx.stroke();

      ctx.fillStyle = "rgba(10, 12, 28, 0.85)";
      ctx.strokeStyle = "rgba(253, 230, 138, 0.7)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(18, -sel.size * 1.9, 44, 20, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#fde68a";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`${Math.round(deg)}°`, 40, -sel.size * 1.9 + 10);
      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Draw subtle dashed symmetry-axis reference lines and alignment status indicator.
   */
  function drawSymmetryAxes() {
    if (state.mode !== "playing") return;

    ctx.save();
    for (const s of state.shards) {
      const target = typeof s.targetAngle === "number" ? s.targetAngle : s.angle;
      const bob = Math.sin(state.time * 1.6 + s.phase) * 9;
      const sx = s.baseX;
      const sy = s.baseY + bob;

      // Dashed target symmetry axis through the shard
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(target);
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = s.aligned
        ? "rgba(110, 231, 183, 0.72)"
        : "rgba(244, 114, 182, 0.34)";
      ctx.lineWidth = s.aligned ? 2 : 1.2;
      ctx.beginPath();
      ctx.moveTo(-42, 0);
      ctx.lineTo(42, 0);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Compact alignment readout pill in top-left of canvas
    const pct = Math.round(state.symmetryAlignment);
    ctx.fillStyle = "rgba(8, 10, 24, 0.78)";
    ctx.strokeStyle =
      pct >= 90 ? "rgba(110, 231, 183, 0.8)" : "rgba(196, 181, 253, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(18, 16, 162, 26, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = pct >= 90 ? "#6ee7b7" : "#fde68a";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(`AXIS ALIGNMENT: ${pct}%`, 30, 29);

    ctx.restore();
  }

  /**
   * Draw calm, step-by-step visual instructions during Level 1 (no time pressure).
   */
  function drawTutorialGuide() {
    if (state.mode !== "playing" || state.levelIndex !== 0) return;

    const core = state.heatSources[0];
    const detected = core && core.reveal >= 0.85;
    const anySelected = state.selectedShardIndex >= 0;

    let stepText = "Step 1 of 3 — Click a crystal shard (or press Tab) to select it.";
    if (detected) {
      stepText = "Tutorial complete! Core Conduit detected — Level II is now unlocked.";
    } else if (anySelected && state.symmetryAlignment < 80) {
      stepText = "Step 2 of 3 — Rotate the shard (Q / E or Scroll) to align its dashed axis.";
    } else if (anySelected) {
      stepText = "Step 3 of 3 — Sweep the beam or pointer over the Core Conduit below.";
    }

    ctx.save();
    ctx.font = "500 12.5px system-ui, sans-serif";
    const tw = ctx.measureText(stepText).width;
    const bw = tw + 34;
    const bh = 32;
    const bx = CENTER_X - bw / 2;
    const by = GAME_HEIGHT - 50;

    ctx.fillStyle = "rgba(8, 12, 28, 0.82)";
    ctx.strokeStyle = detected
      ? "rgba(110, 231, 183, 0.78)"
      : "rgba(165, 180, 252, 0.48)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = detected ? "#6ee7b7" : "#e0e7ff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(stepText, CENTER_X, by + bh / 2);
    ctx.restore();
  }

  /**
   * Draw Level 2's split lanes, central walkway patrol area, and dual-target HUD.
   */
  function drawLevel2Challenge() {
    if (state.mode !== "playing" || state.levelIndex !== 1) return;

    const laneLeftX = 205;
    const laneRightX = 755;
    const walkwayX = CENTER_X - 72;
    const walkwayW = 144;

    ctx.save();

    // Split lane floor markers (left & right safe channels)
    ctx.strokeStyle = "rgba(103, 232, 249, 0.22)";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(laneLeftX, 405);
    ctx.lineTo(laneLeftX, GAME_HEIGHT);
    ctx.moveTo(laneRightX, 405);
    ctx.lineTo(laneRightX, GAME_HEIGHT);
    ctx.stroke();
    ctx.setLineDash([]);

    // Central forbidden walkway corridor
    ctx.fillStyle = "rgba(244, 63, 94, 0.08)";
    ctx.fillRect(walkwayX, 405, walkwayW, GAME_HEIGHT - 405);
    ctx.strokeStyle = "rgba(251, 113, 133, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(walkwayX, 405, walkwayW, GAME_HEIGHT - 405);

    // Sweeping patrol scanner inside the central walkway
    const patrolY = 425 + (0.5 + 0.5 * Math.sin(state.time * 1.45)) * (GAME_HEIGHT - 460);
    const patrolGrad = ctx.createLinearGradient(walkwayX, patrolY - 18, walkwayX, patrolY + 18);
    patrolGrad.addColorStop(0, "rgba(244, 63, 94, 0)");
    patrolGrad.addColorStop(0.5, "rgba(244, 63, 94, 0.52)");
    patrolGrad.addColorStop(1, "rgba(244, 63, 94, 0)");
    ctx.fillStyle = patrolGrad;
    ctx.fillRect(walkwayX, patrolY - 18, walkwayW, 36);

    ctx.strokeStyle = "rgba(253, 164, 175, 0.9)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(walkwayX, patrolY);
    ctx.lineTo(walkwayX + walkwayW, patrolY);
    ctx.stroke();

    // Check if player's aiming reticle enters the active patrol sweep
    const inWalkway =
      state.pointer.active &&
      state.pointer.x >= walkwayX &&
      state.pointer.x <= walkwayX + walkwayW &&
      Math.abs(state.pointer.y - patrolY) <= 22;

    if (inWalkway) {
      ctx.fillStyle = "rgba(244, 63, 94, 0.25)";
      ctx.fillRect(walkwayX, 405, walkwayW, GAME_HEIGHT - 405);
    }

    // Label for central walkway
    ctx.fillStyle = inWalkway ? "#fecdd3" : "rgba(253, 164, 175, 0.72)";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(inWalkway ? "PATROL ALERT!" : "PATROL WALKWAY — AVOID", CENTER_X, 420);

    // Compact dual-target counter pill in top-right of canvas
    const detectedCount = state.heatSources.filter((s) => s.reveal >= 0.85).length;
    const totalCount = state.heatSources.length;
    const allDone = detectedCount >= totalCount && totalCount > 0;

    ctx.fillStyle = "rgba(8, 10, 24, 0.78)";
    ctx.strokeStyle = allDone ? "rgba(110, 231, 183, 0.85)" : "rgba(251, 191, 36, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(GAME_WIDTH - 178, 16, 160, 26, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = allDone ? "#6ee7b7" : "#fde68a";
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(
      allDone ? `ALL TARGETS FOUND!` : `TARGETS: ${detectedCount} / ${totalCount}`,
      GAME_WIDTH - 30,
      29
    );

    ctx.restore();
  }

  /**
   * Draw sound-sensitive patrolling sentries and the live Alert Meter on Level 2.
   */
  function drawSentriesAndAlert() {
    if (state.mode !== "playing" || state.levelIndex !== 1) return;

    ctx.save();
    for (const sentry of state.sentries) {
      const color =
        sentry.status === "alert"
          ? "#fb7185"
          : sentry.status === "suspicious"
          ? "#fbbf24"
          : "#a5b4fc";
      const glowAlpha =
        sentry.status === "alert" ? 0.52 : sentry.status === "suspicious" ? 0.34 : 0.18;

      // Detection aura ring
      const aura = ctx.createRadialGradient(sentry.x, sentry.y, 4, sentry.x, sentry.y, 38);
      aura.addColorStop(0, `rgba(251, 113, 133, ${glowAlpha})`);
      aura.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(sentry.x, sentry.y, 38, 0, Math.PI * 2);
      ctx.fill();

      // Sentry cloaked silhouette
      ctx.fillStyle = "#141126";
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sentry.x, sentry.y - 6, 9, 0, Math.PI * 2);
      ctx.moveTo(sentry.x - 11, sentry.y + 14);
      ctx.lineTo(sentry.x - 7, sentry.y - 2);
      ctx.lineTo(sentry.x + 7, sentry.y - 2);
      ctx.lineTo(sentry.x + 11, sentry.y + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Glowing optic eye
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(sentry.x, sentry.y - 6, 3, 0, Math.PI * 2);
      ctx.fill();

      // State badge above sentry when suspicious/alert
      if (sentry.status !== "patrol") {
        ctx.fillStyle = color;
        ctx.font = "700 9px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(
          sentry.status === "alert" ? "ALERT!" : "HEARING!",
          sentry.x,
          sentry.y - 22
        );
      }
    }

    // Alert Meter bar (bottom-left of canvas)
    const barX = 18;
    const barY = GAME_HEIGHT - 42;
    const barW = 190;
    const barH = 12;
    const fillRatio = Math.max(0, Math.min(state.alertLevel / 100, 1));
    const barColor =
      state.alertLevel >= 75 ? "#fb7185" : state.alertLevel >= 35 ? "#fbbf24" : "#38bdf8";

    ctx.fillStyle = "rgba(8, 10, 24, 0.82)";
    ctx.strokeStyle = "rgba(196, 181, 253, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    if (fillRatio > 0.01) {
      ctx.fillStyle = barColor;
      ctx.beginPath();
      ctx.roundRect(barX + 1, barY + 1, (barW - 2) * fillRatio, barH - 2, 5);
      ctx.fill();
    }

    ctx.fillStyle = "#e0e7ff";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`ALERT LEVEL: ${Math.round(state.alertLevel)}%`, barX, barY - 6);

    // Stage Timer & Alert Indicator pill (top-center of canvas)
    const secs = Math.ceil(state.level2Timer);
    const mm = String(Math.floor(secs / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");
    const statusLabel =
      state.alertLevel >= 75 ? "ALERT" : state.alertLevel >= 35 ? "CAUTION" : "QUIET";
    const statusColor =
      state.alertLevel >= 75 ? "#fb7185" : state.alertLevel >= 35 ? "#fbbf24" : "#6ee7b7";
    const timerColor = secs <= 15 ? "#fb7185" : "#e0e7ff";

    ctx.fillStyle = "rgba(8, 10, 24, 0.82)";
    ctx.strokeStyle = secs <= 15 ? "rgba(251, 113, 133, 0.8)" : "rgba(196, 181, 253, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(CENTER_X - 108, 16, 216, 26, 8);
    ctx.fill();
    ctx.stroke();

    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = timerColor;
    ctx.fillText(`TIME ${mm}:${ss}`, CENTER_X - 94, 29);

    ctx.textAlign = "right";
    ctx.fillStyle = statusColor;
    ctx.fillText(`● ${statusLabel}`, CENTER_X + 94, 29);

    ctx.restore();
  }

  /**
   * Draw a crisp centered status overlay for PAUSED, LEVEL_COMPLETE, and GAME_OVER.
   */
  function drawStateBanner() {
    if (
      state.gameState === GAME_STATES.MENU ||
      state.gameState === GAME_STATES.PLAYING
    ) {
      return;
    }

    let title = "";
    let subtitle = "";
    let accent = "#67e8f9";

    if (state.gameState === GAME_STATES.PAUSED) {
      title = "PAUSED";
      subtitle = "Press Space or click Resume to continue";
      accent = "#a5b4fc";
    } else if (state.gameState === GAME_STATES.LEVEL_COMPLETE) {
      title = "LEVEL COMPLETE";
      subtitle =
        state.levelIndex === 0
          ? "Level II unlocked! Press Esc for Menu or click Restart."
          : "All hidden heat sources detected! Press Esc for Menu.";
      accent = "#6ee7b7";
    } else if (state.gameState === GAME_STATES.GAME_OVER) {
      title = "GAME OVER";
      subtitle =
        state.level2Timer <= 0
          ? "Time expired. Click Restart to try again."
          : "Sentries alerted! Click Restart to try again.";
      accent = "#fb7185";
    }

    ctx.save();
    ctx.fillStyle = "rgba(4, 5, 14, 0.58)";
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    ctx.fillStyle = "rgba(12, 14, 30, 0.92)";
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(CENTER_X - 210, CENTER_Y - 58, 420, 116, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, CENTER_X, CENTER_Y - 14);

    ctx.fillStyle = "#e0e7ff";
    ctx.font = "500 13px system-ui, sans-serif";
    ctx.fillText(subtitle, CENTER_X, CENTER_Y + 24);
    ctx.restore();
  }

  /**
   * Render a single frame.
   */
  function render() {
    drawChamberBackdrop();
    drawRoseWindow(CENTER_X, 175, 108, 12, 0, 1);
    drawRoseWindow(250, 222, 46, 8, 1.4, 0.78);
    drawRoseWindow(710, 222, 46, 8, 2.8, 0.78);
    drawLightShafts();
    drawFloor();
    drawPillars();
    drawLevel2Challenge();
    drawSentriesAndAlert();
    drawHeatSources();
    drawSymmetryAxes();
    drawScanningBeams();
    drawBolometerLens();
    drawShards();
    drawMotesAndEmbers();
    drawAtmosphericFog();
    drawReticle();
    drawTutorialGuide();
    drawStateBanner();

    // Update HUD readouts
    energyEl.textContent = state.energy.toFixed(2);
    fpsEl.textContent = Math.round(state.fpsSmooth);
    if (hudLevelEl) hudLevelEl.textContent = LEVELS[state.levelIndex]?.name ?? "I. Rose Nave";
    const detectedCount = state.heatSources.filter((s) => s.reveal >= 0.85).length;
    const totalCount = state.heatSources.length;
    if (hudDetectedEl) hudDetectedEl.textContent = `${detectedCount} / ${totalCount}`;
    if (hudRemainingEl) hudRemainingEl.textContent = String(Math.max(0, totalCount - detectedCount));
    if (hudAngleEl) {
      if (state.selectedShardIndex >= 0 && state.shards[state.selectedShardIndex]) {
        const deg = (((state.shards[state.selectedShardIndex].angle * 180) / Math.PI) % 360 + 360) % 360;
        hudAngleEl.textContent = `${Math.round(deg)}°`;
      } else {
        hudAngleEl.textContent = "—";
      }
    }
    if (hudTimerEl) {
      if (state.levelIndex === 1) {
        const secs = Math.ceil(state.level2Timer);
        const mm = String(Math.floor(secs / 60)).padStart(2, "0");
        const ss = String(secs % 60).padStart(2, "0");
        hudTimerEl.textContent = `${mm}:${ss}`;
      } else {
        hudTimerEl.textContent = "∞";
      }
    }
    if (hudAlertFillEl) {
      hudAlertFillEl.style.width = `${Math.round(state.alertLevel)}%`;
      hudAlertFillEl.style.backgroundColor =
        state.alertLevel >= 75 ? "#fb7185" : state.alertLevel >= 35 ? "#fbbf24" : "#38bdf8";
    }
    if (pauseBtn) pauseBtn.textContent = state.running ? "Pause" : "Resume";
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

  function triggerBolometerPulse() {
    audio.playPulse();
    state.scanPulses.push({ radius: 28, alpha: 0.9 });
    // Gently boost reveal of nearby hidden heat sources
    for (const src of state.heatSources) {
      src.reveal = Math.min(1, src.reveal + 0.28);
    }
  }

  function handleCanvasClick(event) {
    if (state.mode !== "playing") return;
    updatePointer(event);
    const { x, y } = state.pointer;

    // 1. Check if clicking a symmetry shard
    let hitIndex = -1;
    for (let i = 0; i < state.shards.length; i++) {
      const s = state.shards[i];
      const bob = Math.sin(state.time * 1.6 + s.phase) * 9;
      if (Math.hypot(x - s.baseX, y - (s.baseY + bob)) <= s.size * 1.9) {
        hitIndex = i;
        break;
      }
    }

    if (hitIndex >= 0) {
      state.selectedShardIndex = hitIndex === state.selectedShardIndex ? -1 : hitIndex;
      audio.playSelect();
      return;
    }

    // 2. Check if clicking the central bolometer lens device
    if (Math.hypot(x - CENTER_X, y - (CENTER_Y + 48)) <= 92) {
      triggerBolometerPulse();
      return;
    }

    // 3. Otherwise trigger a focused scan pulse and deselect shard
    state.selectedShardIndex = -1;
    triggerBolometerPulse();
  }

  // Event listeners
  window.addEventListener("resize", configureCanvas);
  canvas.addEventListener("pointermove", updatePointer);
  canvas.addEventListener("click", handleCanvasClick);
  canvas.addEventListener("wheel", (event) => {
    if (state.mode !== "playing") return;
    event.preventDefault();
    const delta = Math.sign(event.deltaY) * 0.18;
    if (state.selectedShardIndex >= 0 && state.shards[state.selectedShardIndex]) {
      state.shards[state.selectedShardIndex].angle += delta;
    } else {
      state.lensAngleOffset += delta;
    }
  }, { passive: false });
  canvas.addEventListener("pointerleave", () => {
    state.pointer.active = false;
  });
  window.addEventListener("keydown", (event) => {
    state.keys.add(event.code);

    if (event.code === "Space" && state.mode === "playing") {
      event.preventDefault();
      if (state.gameState === GAME_STATES.PLAYING) {
        state.gameState = GAME_STATES.PAUSED;
        state.running = false;
      } else if (state.gameState === GAME_STATES.PAUSED) {
        state.gameState = GAME_STATES.PLAYING;
        state.running = true;
      }
    } else if (event.code === "Tab" && state.mode === "playing") {
      event.preventDefault();
      state.selectedShardIndex = (state.selectedShardIndex + 1) % state.shards.length;
    } else if ((event.code === "Enter" || event.code === "KeyF") && state.mode === "playing") {
      event.preventDefault();
      triggerBolometerPulse();
    } else if (event.key >= "1" && event.key <= "8" && state.mode === "playing") {
      state.selectedShardIndex = Number(event.key) - 1;
    } else if (event.code === "Escape") {
      if (state.mode === "playing") {
        openMenu();
      } else {
        showMenuPanel(mainMenuPanel);
      }
    }
  });
  window.addEventListener("keyup", (event) => {
    state.keys.delete(event.code);
  });

  // Menu button bindings
  document.getElementById("startGameBtn").addEventListener("click", startGame);
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      if (state.gameState === GAME_STATES.PLAYING) {
        state.gameState = GAME_STATES.PAUSED;
        state.running = false;
      } else if (state.gameState === GAME_STATES.PAUSED) {
        state.gameState = GAME_STATES.PLAYING;
        state.running = true;
      }
    });
  }
  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      startGame();
    });
  }
  document.getElementById("instructionsBtn").addEventListener("click", () => {
    showMenuPanel(instructionsPanel);
  });
  document.getElementById("instructionsBackBtn").addEventListener("click", () => {
    showMenuPanel(mainMenuPanel);
  });
  document.getElementById("levelSelectBtn").addEventListener("click", () => {
    showMenuPanel(levelSelectPanel);
  });
  document.getElementById("levelSelectBackBtn").addEventListener("click", () => {
    showMenuPanel(mainMenuPanel);
  });
  document.getElementById("exitBtn").addEventListener("click", () => {
    showMenuPanel(exitPanel);
  });
  document.getElementById("returnToMenuBtn").addEventListener("click", () => {
    showMenuPanel(mainMenuPanel);
  });
  nextLevelBtn.addEventListener("click", () => {
    state.levelIndex = 1;
    syncLevelSelectUI();
    startGame();
  });
  retryLevelBtn.addEventListener("click", () => {
    startGame();
  });
  resultMenuBtn.addEventListener("click", () => {
    openMenu();
  });

  levelCards.forEach((card) => {
    card.addEventListener("click", () => {
      const idx = Number(card.dataset.level);
      if (idx === 1 && !state.level1Completed) return;
      state.levelIndex = idx;
      syncLevelSelectUI();
      initHeatSourcesForLevel(idx);
    });
  });

  // Boot
  configureCanvas();
  initWorld();
  syncLevelSelectUI();
  requestAnimationFrame(loop);
})();
