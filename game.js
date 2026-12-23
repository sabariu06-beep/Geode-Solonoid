(() => {
  const canvas = document.getElementById('puzzle-canvas');
  const ctx = canvas.getContext('2d');

  // UI elements
  const levelNav = document.getElementById('level-nav');
  const levelDescEl = document.getElementById('level-desc');
  const lockStatusEl = document.getElementById('lock-status');
  const sequencerListEl = document.getElementById('sequencer-list');
  const telePulsesEl = document.getElementById('tele-pulses');
  const teleAlignedEl = document.getElementById('tele-aligned');
  const teleMovesEl = document.getElementById('tele-moves');
  const teleEnergyEl = document.getElementById('tele-energy');
  const teleScoreEl = document.getElementById('tele-score');
  const teleSeqStepEl = document.getElementById('tele-seq-step');
  const sequenceTrackEl = document.getElementById('sequence-track');
  const btnShuffleSeq = document.getElementById('btn-shuffle-seq');
  const bpmLabelEl = document.getElementById('bpm-label');
  const rhythmBadgeEl = document.getElementById('rhythm-badge');
  const btnFireSeq = document.getElementById('btn-fire-seq');
  const btnReset = document.getElementById('btn-reset');
  const btnMute = document.getElementById('btn-mute');
  const unlockModal = document.getElementById('unlock-modal');
  const unlockTitle = document.getElementById('unlock-title');
  const unlockStats = document.getElementById('unlock-stats');
  const btnReplay = document.getElementById('btn-replay');
  const btnNext = document.getElementById('btn-next');
  const failModal = document.getElementById('fail-modal');
  const failStats = document.getElementById('fail-stats');
  const btnRetry = document.getElementById('btn-retry');
  const btnNodeA = document.getElementById('btn-node-a');
  const btnNodeB = document.getElementById('btn-node-b');
  const btnPulseNode = document.getElementById('btn-pulse-node');

  let currentLevelIdx = 0;
  let solvedLevels = new Set();
  let solenoids = [];
  let particles = [];
  let shockwaves = [];
  let energyArcs = [];
  let seqTimers = [];
  let pulsesFired = 0;
  let score = 0;
  let movesLeft = 0;
  let energyLeft = 0;
  let sequenceIndex = 0;
  let activeNode = 0; // 0 = Node A (odd/first), 1 = Node B (even/second)
  let shardTimer = 0;
  let shardNodeIdx = 0;
  let shardState = 'idle'; // 'idle' | 'warn' | 'active'
  let beatPhase = 0; // 0..1 sweeping beat oscillator
  let beatDir = 1;
  let failed = false;
  let unlocked = false;
  let boltOffset = 0; // 0 = locked, 1 = retracted
  let shakeTime = 0;
  let levelFade = 1;
  let lastTime = performance.now();

  const SWEET_SPOT_HALF_WIDTH = 0.16;

  function loadLevel(idx) {
    clearSequencerTimers();
    currentLevelIdx = idx;
    const lvl = window.LEVELS[idx];

    unlocked = false;
    failed = false;
    boltOffset = 0;
    pulsesFired = 0;
    movesLeft = lvl.moveBudget;
    energyLeft = lvl.energyBudget;
    sequenceIndex = 0;
    activeNode = 0;
    shardTimer = 0;
    shardNodeIdx = 0;
    shardState = 'idle';
    shakeTime = 0;
    levelFade = 1;
    updateNodeButtons();
    beatPhase = 0;
    beatDir = 1;
    particles = [];
    shockwaves = [];
    energyArcs = [];
    unlockModal.classList.add('hidden');
    failModal.classList.add('hidden');
    setRhythmBadge('READY', '');

    solenoids = lvl.solenoids.map((cfg) => ({
      ...cfg,
      y: cfg.restY,
      vy: 0,
      pulseRemaining: 0,
      pulsePower: 1,
      latched: false,
      aligned: false,
      trail: [],
      recoil: 0,
      delayMs: cfg.defaultDelay
    }));

    levelDescEl.textContent = lvl.description;
    bpmLabelEl.textContent = `${lvl.bpm} BPM`;
    updateLockStatus();
    renderLevelNav();
    renderSequenceTrack();
    renderSequencer();
    updateTelemetry();
  }

  function setActiveNode(nodeIdx) {
    activeNode = nodeIdx === 1 && solenoids.length > 1 ? 1 : 0;
    window.soundEngine.playEnergyCharge();
    updateNodeButtons();
  }

  function updateNodeButtons() {
    if (!btnNodeA || !btnNodeB) return;
    btnNodeA.classList.toggle('active', activeNode === 0);
    btnNodeB.classList.toggle('active', activeNode === 1);
    btnNodeB.disabled = solenoids.length < 2;
  }

  function pulseActiveNode() {
    pulseSolenoid(activeNode);
  }

  function setRhythmBadge(text, variant) {
    rhythmBadgeEl.textContent = text;
    rhythmBadgeEl.className = 'rhythm-badge';
    if (variant) rhythmBadgeEl.classList.add(variant);
  }

  function renderSequenceTrack() {
    const lvl = window.LEVELS[currentLevelIdx];
    sequenceTrackEl.innerHTML = '';
    lvl.sequence.forEach((pinId, idx) => {
      const chip = document.createElement('span');
      chip.className = 'seq-chip';
      chip.textContent = `S${pinId}`;
      if (idx < sequenceIndex) {
        chip.classList.add('done');
      } else if (idx === sequenceIndex && !unlocked) {
        chip.classList.add('current');
      }
      sequenceTrackEl.appendChild(chip);

      if (idx < lvl.sequence.length - 1) {
        const arrow = document.createElement('span');
        arrow.className = 'seq-arrow';
        arrow.textContent = '→';
        sequenceTrackEl.appendChild(arrow);
      }
    });
  }

  function clearSequencerTimers() {
    seqTimers.forEach((t) => clearTimeout(t));
    seqTimers = [];
  }

  function renderLevelNav() {
    levelNav.innerHTML = '';
    window.LEVELS.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.className = 'level-btn';
      if (idx === currentLevelIdx) btn.classList.add('active');
      if (solvedLevels.has(lvl.id)) btn.classList.add('solved');
      btn.textContent = `Level ${lvl.id}`;
      btn.addEventListener('click', () => loadLevel(idx));
      levelNav.appendChild(btn);
    });
  }

  function renderSequencer() {
    sequencerListEl.innerHTML = '';
    solenoids.forEach((s) => {
      const row = document.createElement('div');
      row.className = 'seq-row';

      const label = document.createElement('div');
      label.className = 'seq-label';
      label.innerHTML = `<span class="seq-dot" style="background:${s.color}"></span>${s.label}`;

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1200';
      slider.step = '20';
      slider.value = String(s.delayMs);

      const val = document.createElement('span');
      val.className = 'seq-val';
      val.textContent = `${s.delayMs}ms`;

      slider.addEventListener('input', (e) => {
        s.delayMs = Number(e.target.value);
        val.textContent = `${s.delayMs}ms`;
      });

      row.appendChild(label);
      row.appendChild(slider);
      row.appendChild(val);
      sequencerListEl.appendChild(row);
    });
  }

  function updateLockStatus() {
    if (unlocked) {
      lockStatusEl.textContent = 'UNLOCKED';
      lockStatusEl.classList.add('unlocked');
    } else {
      lockStatusEl.textContent = 'LOCKED';
      lockStatusEl.classList.remove('unlocked');
    }
  }

  function updateTelemetry() {
    const lvl = window.LEVELS[currentLevelIdx];
    telePulsesEl.textContent = String(pulsesFired);
    const alignedCount = solenoids.filter((s) => s.aligned || s.latched).length;
    teleAlignedEl.textContent = `${alignedCount} / ${solenoids.length}`;
    teleMovesEl.textContent = `${Math.max(0, movesLeft)} / ${lvl.moveBudget}`;
    teleMovesEl.classList.toggle('low', movesLeft <= 2 && !unlocked);
    teleEnergyEl.textContent = `${Math.max(0, energyLeft)} / ${lvl.energyBudget}`;
    teleEnergyEl.classList.toggle('low', energyLeft <= 2 && !unlocked);
    if (teleScoreEl) teleScoreEl.textContent = String(score);
    const stepDisplay = Math.min(sequenceIndex + 1, lvl.sequence.length);
    teleSeqStepEl.textContent = unlocked
      ? `${lvl.sequence.length} / ${lvl.sequence.length}`
      : `${stepDisplay} / ${lvl.sequence.length}`;
  }

  function pulseSolenoid(index) {
    if (unlocked || failed) return;
    const s = solenoids[index];
    if (!s) return;

    const lvl = window.LEVELS[currentLevelIdx];
    const expectedId = lvl.sequence[sequenceIndex];
    const onBeat = Math.abs(beatPhase - 0.5) <= SWEET_SPOT_HALF_WIDTH;
    const moveCost = onBeat ? 1 : 2;

    if (energyLeft <= 0) {
      failed = true;
      clearSequencerTimers();
      window.soundEngine.playError();
      failStats.textContent = 'Your quartz energy cell is depleted.';
      failModal.classList.remove('hidden');
      return;
    }

    // Every magnetic pulse consumes 1 energy point
    energyLeft = Math.max(0, energyLeft - 1);
    movesLeft = Math.max(0, movesLeft - moveCost);
    pulsesFired += 1;

    // Dangerous resonant crystal shard penalty if pulsing an active shard node
    if (shardState === 'active' && index === shardNodeIdx) {
      energyLeft = Math.max(0, energyLeft - 1);
      s.pulseRemaining = (s.pulseDuration / 1000) * 0.45;
      s.pulsePower = 0.5;
      window.soundEngine.playError();
      shakeTime = 0.24;
      setRhythmBadge('SHARD HIT (-1E)', 'bad');
      spawnSparks(s.x, 365, '#f43f5e', 18);
      renderSequenceTrack();
      updateTelemetry();
      if ((movesLeft <= 0 || energyLeft <= 0) && !unlocked) {
        setTimeout(() => {
          if (!unlocked && !failed) {
            failed = true;
            clearSequencerTimers();
            window.soundEngine.playError();
            failStats.textContent = 'A resonant crystal shard drained your energy!';
            failModal.classList.remove('hidden');
          }
        }, 400);
      }
      return;
    }

    if (s.id !== expectedId) {
      // Wrong sequence step
      sequenceIndex = 0;
      s.pulseRemaining = (s.pulseDuration / 1000) * 0.6;
      s.pulsePower = 0.65;
      window.soundEngine.playError();
      shakeTime = 0.16;
      setRhythmBadge('WRONG SEQ (-1E)', 'bad');
      spawnSparks(s.x, 425, '#f87171', 12);
    } else {
      // Exact sequence match: refund spent moves & award resonance score
      movesLeft = Math.min(lvl.moveBudget, movesLeft + moveCost);
      score += onBeat ? 150 : 75;
      sequenceIndex = Math.min(lvl.sequence.length, sequenceIndex + 1);
      s.pulseRemaining = s.pulseDuration / 1000;
      s.pulsePower = onBeat ? 1.0 : 0.72;
      window.soundEngine.playPulse(onBeat ? s.pitch : s.pitch * 0.85);
      setRhythmBadge(
        onBeat ? `MATCH (+${moveCost}M)` : `MATCH (-1E, +${moveCost}M)`,
        onBeat ? 'good' : 'warn'
      );
      s.recoil = 1;
      spawnShockwave(s.x, 425, onBeat ? '#fbbf24' : s.color);
      spawnSparks(s.x, 425, onBeat ? '#fbbf24' : s.color, onBeat ? 14 : 6);
      // Dispatch electrical pulse to adjacent solenoid nodes in the array
      if (index > 0) spawnEnergyArc(index, index - 1, s.color);
      if (index < solenoids.length - 1) spawnEnergyArc(index, index + 1, s.color);
    }

    renderSequenceTrack();
    updateTelemetry();

    if ((movesLeft <= 0 || energyLeft <= 0) && !unlocked) {
      // Brief grace period for the current pulse to finish aligning
      setTimeout(() => {
        if (!unlocked && !failed) {
          failed = true;
          clearSequencerTimers();
          window.soundEngine.playError();
          failStats.textContent =
            energyLeft <= 0
              ? 'Your quartz energy cell is depleted before unlocking the mechanism.'
              : 'You ran out of quartz moves before completing the sequence.';
          failModal.classList.remove('hidden');
        }
      }, 450);
    }
  }

  function fireSequence() {
    if (unlocked) return;
    clearSequencerTimers();
    // Reset pins to rest before running sequence for clean timing
    solenoids.forEach((s) => {
      s.y = s.restY;
      s.vy = 0;
      s.pulseRemaining = 0;
      s.latched = false;
      s.aligned = false;
    });

    solenoids.forEach((s, idx) => {
      const t = setTimeout(() => {
        pulseSolenoid(idx);
      }, s.delayMs);
      seqTimers.push(t);
    });
  }

  function spawnEnergyArc(fromIdx, toIdx, color) {
    const a = solenoids[fromIdx];
    const b = solenoids[toIdx];
    if (!a || !b) return;
    energyArcs.push({
      x1: a.x,
      x2: b.x,
      y: 425,
      progress: 0,
      speed: 2.8,
      color
    });
  }

  function spawnShockwave(x, y, color) {
    shockwaves.push({ x, y, radius: 14, maxRadius: 72, life: 0.42, maxLife: 0.42, color });
  }

  function spawnSparks(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        color,
        size: 2 + Math.random() * 2.5
      });
    }
  }

  function updatePhysics(dt) {
    const lvl = window.LEVELS[currentLevelIdx];
    shakeTime = Math.max(0, shakeTime - dt);
    levelFade = Math.max(0, levelFade - dt * 2.8);

    if (!unlocked && !failed) {
      const beatsPerSec = lvl.bpm / 60;
      beatPhase += beatDir * beatsPerSec * dt;
      if (beatPhase >= 1) {
        beatPhase = 1;
        beatDir = -1;
        window.soundEngine.playBeatTick();
      } else if (beatPhase <= 0) {
        beatPhase = 0;
        beatDir = 1;
        window.soundEngine.playBeatTick();
      }

      // Periodic dangerous resonant crystal shard cycle (disabled on hazard-free intro level)
      // Difficulty scales progressively with level index: faster cycles & shorter warnings
      if (!lvl.hazardFree) {
        const diff = Math.min(currentLevelIdx, 5);
        const idleTime = Math.max(0.95, 2.0 - diff * 0.2);
        const warnTime = Math.max(0.65, 1.2 - diff * 0.11);
        const activeTime = Math.min(2.0, 1.2 + diff * 0.16);
        shardTimer += dt;
        if (shardState === 'idle' && shardTimer >= idleTime) {
          shardState = 'warn';
          shardTimer = 0;
          shardNodeIdx = (shardNodeIdx + 1) % solenoids.length;
        } else if (shardState === 'warn' && shardTimer >= warnTime) {
          shardState = 'active';
          shardTimer = 0;
        } else if (shardState === 'active' && shardTimer >= activeTime) {
          shardState = 'idle';
          shardTimer = 0;
        }
      } else {
        shardState = 'idle';
      }
    }

    if (unlocked) {
      boltOffset = Math.min(1, boltOffset + dt * 2.6);
    }

    solenoids.forEach((s) => {
      if (s.latched) {
        s.y = lvl.shearY;
        s.vy = 0;
        s.aligned = true;
        return;
      }

      let accel = 0;

      // Magnetic pulse force (upward), scaled by rhythm resonance power
      if (s.pulseRemaining > 0) {
        s.pulseRemaining = Math.max(0, s.pulseRemaining - dt);
        accel -= s.pulseForce * (s.pulsePower || 1);
      }

      // Smooth mechanical coil recoil decay
      s.recoil = Math.max(0, (s.recoil || 0) - dt * 6);

      // Update glowing energy trail behind moving pin
      if (!s.trail) s.trail = [];
      if (Math.abs(s.vy) > 12 || s.pulseRemaining > 0) {
        s.trail.push({ y: s.y, life: 0.28 });
        if (s.trail.length > 14) s.trail.shift();
      }
      for (let t = s.trail.length - 1; t >= 0; t--) {
        s.trail[t].life -= dt;
        if (s.trail[t].life <= 0) s.trail.splice(t, 1);
      }

      // Spring return toward restY
      const displacement = s.y - s.restY;
      accel += -s.springK * displacement;

      // Damping
      accel += -s.damping * s.vy;

      s.vy += accel * dt;
      s.y += s.vy * dt;

      // Hard stops
      const minY = lvl.shearY - 55;
      const maxY = s.restY + 18;
      if (s.y < minY) {
        s.y = minY;
        s.vy = Math.max(0, s.vy * -0.2);
      } else if (s.y > maxY) {
        s.y = maxY;
        s.vy = Math.min(0, s.vy * -0.2);
      }

      // Check shear-line alignment (center of pin vs shearY)
      const dist = Math.abs(s.y - lvl.shearY);
      s.aligned = dist <= lvl.tolerance;

      // Check crystalline latch condition
      if (s.latchable && s.aligned && !s.latched) {
        let prereqMet = true;
        if (s.requiresPin !== null) {
          const req = solenoids.find((other) => other.id === s.requiresPin);
          prereqMet = req ? req.aligned || req.latched : true;
        }
        if (prereqMet) {
          s.latched = true;
          s.y = lvl.shearY;
          s.vy = 0;
          window.soundEngine.playLatch();
          spawnSparks(s.x, lvl.shearY, '#34d399', 16);
        }
      }
    });

    // Check unlock condition: all pins aligned or latched simultaneously
    if (!unlocked && solenoids.length > 0 && solenoids.every((s) => s.aligned || s.latched)) {
      unlocked = true;
      solvedLevels.add(lvl.id);
      score += 300;
      updateLockStatus();
      renderLevelNav();
      window.soundEngine.playUnlock();
      solenoids.forEach((s) => {
        spawnShockwave(s.x, lvl.shearY, '#34d399');
        spawnSparks(s.x, lvl.shearY, '#34d399', 24);
      });

      setTimeout(() => {
        unlockTitle.textContent = `${lvl.name} Unlocked`;
        unlockStats.textContent = `Opened in ${pulsesFired} pulse${pulsesFired === 1 ? '' : 's'} • Score: ${score}`;
        btnNext.style.display = currentLevelIdx < window.LEVELS.length - 1 ? 'inline-block' : 'none';
        unlockModal.classList.remove('hidden');
      }, 750);
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }

    // Update activation shockwaves
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.life -= dt;
      sw.radius = 14 + (sw.maxRadius - 14) * (1 - sw.life / sw.maxLife);
      if (sw.life <= 0) {
        shockwaves.splice(i, 1);
      }
    }

    // Update traveling electrical pulses between solenoid nodes
    for (let i = energyArcs.length - 1; i >= 0; i--) {
      const arc = energyArcs[i];
      arc.progress += arc.speed * dt;
      if (arc.progress >= 1) {
        energyArcs.splice(i, 1);
      }
    }

    updateTelemetry();
  }

  function drawGeodeCrystal(x, y, w, h, angle, baseColor, glowColor) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 16;

    const grad = ctx.createLinearGradient(0, -h, 0, 0);
    grad.addColorStop(0, '#f5f3ff');
    grad.addColorStop(0.28, baseColor);
    grad.addColorStop(1, 'rgba(15, 10, 28, 0.92)');

    ctx.fillStyle = grad;
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -h);
    ctx.lineTo(w * 0.55, -h * 0.35);
    ctx.lineTo(w * 0.45, 0);
    ctx.lineTo(-w * 0.45, 0);
    ctx.lineTo(-w * 0.55, -h * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner facet highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, -h + 2);
    ctx.lineTo(w * 0.2, -h * 0.32);
    ctx.lineTo(-w * 0.05, 0);
    ctx.lineTo(-w * 0.28, -h * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawGeodeBackground() {
    // Deep cavern gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bgGrad.addColorStop(0, '#090612');
    bgGrad.addColorStop(0.55, '#0f0c20');
    bgGrad.addColorStop(0.84, '#13162b');
    bgGrad.addColorStop(1, '#090a14');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Ambient amethyst & blue quartz cavern glows
    const purpleGlow = ctx.createRadialGradient(85, 360, 10, 85, 360, 210);
    purpleGlow.addColorStop(0, 'rgba(168, 85, 247, 0.28)');
    purpleGlow.addColorStop(1, 'rgba(168, 85, 247, 0)');
    ctx.fillStyle = purpleGlow;
    ctx.fillRect(0, 140, 320, 380);

    const blueGlow = ctx.createRadialGradient(820, 355, 10, 820, 355, 210);
    blueGlow.addColorStop(0, 'rgba(56, 189, 248, 0.26)');
    blueGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = blueGlow;
    ctx.fillRect(580, 140, 320, 380);

    // Distant dark cavern rock silhouettes (left & right walls + arch)
    ctx.fillStyle = '#07050e';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(135, 0);
    ctx.lineTo(92, 48);
    ctx.lineTo(54, 128);
    ctx.lineTo(68, 260);
    ctx.lineTo(42, 395);
    ctx.lineTo(0, 445);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(canvas.width, 0);
    ctx.lineTo(canvas.width - 140, 0);
    ctx.lineTo(canvas.width - 88, 52);
    ctx.lineTo(canvas.width - 52, 138);
    ctx.lineTo(canvas.width - 70, 270);
    ctx.lineTo(canvas.width - 40, 390);
    ctx.lineTo(canvas.width, 445);
    ctx.closePath();
    ctx.fill();

    // Glowing Purple Amethyst cluster (left geode wall)
    drawGeodeCrystal(38, 435, 28, 128, 0.34, '#9333ea', '#c084fc');
    drawGeodeCrystal(64, 448, 22, 92, 0.56, '#7e22ce', '#a855f7');
    drawGeodeCrystal(18, 405, 20, 84, 0.2, '#a855f7', '#d8b4fe');
    drawGeodeCrystal(48, 165, 18, 66, 2.55, '#9333ea', '#c084fc');

    // Glowing Blue Quartz cluster (right geode wall)
    drawGeodeCrystal(862, 436, 28, 132, -0.34, '#0284c7', '#38bdf8');
    drawGeodeCrystal(836, 450, 22, 94, -0.56, '#0369a1', '#7dd3fc');
    drawGeodeCrystal(880, 404, 20, 82, -0.2, '#38bdf8', '#bae6fd');
    drawGeodeCrystal(854, 165, 18, 68, -2.55, '#0284c7', '#38bdf8');

    // Reflective mineral cavern floor
    const floorGrad = ctx.createLinearGradient(0, 452, 0, canvas.height);
    floorGrad.addColorStop(0, 'rgba(30, 41, 72, 0.72)');
    floorGrad.addColorStop(0.5, 'rgba(18, 19, 38, 0.88)');
    floorGrad.addColorStop(1, 'rgba(8, 9, 18, 0.96)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, 452, canvas.width, canvas.height - 452);

    // Glossy reflection streaks on mineral surface
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 452);
    ctx.lineTo(canvas.width, 452);
    ctx.stroke();

    const leftRefl = ctx.createRadialGradient(95, 480, 8, 95, 480, 120);
    leftRefl.addColorStop(0, 'rgba(192, 132, 252, 0.22)');
    leftRefl.addColorStop(1, 'rgba(192, 132, 252, 0)');
    ctx.fillStyle = leftRefl;
    ctx.fillRect(0, 452, 240, 68);

    const rightRefl = ctx.createRadialGradient(805, 480, 8, 805, 480, 120);
    rightRefl.addColorStop(0, 'rgba(56, 189, 248, 0.2)');
    rightRefl.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = rightRefl;
    ctx.fillRect(660, 452, 240, 68);
  }

  function draw() {
    const lvl = window.LEVELS[currentLevelIdx];
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle screen shake on shard hit / error
    ctx.save();
    if (shakeTime > 0) {
      const mag = shakeTime * 22;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Underground geode cavern environment
    drawGeodeBackground();

    // Upper Lock Housing & Retracting Crystal Bolt
    const boltSlide = boltOffset * 130;
    ctx.fillStyle = '#182030';
    ctx.strokeStyle = '#2c3952';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(110, 56, 680, 74, 10);
    ctx.fill();
    ctx.stroke();

    // Crystal Bolt
    ctx.save();
    ctx.fillStyle = unlocked ? 'rgba(52, 211, 153, 0.28)' : 'rgba(56, 189, 248, 0.16)';
    ctx.strokeStyle = unlocked ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(130 + boltSlide, 72, 640 - boltSlide, 42, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = unlocked ? '#34d399' : '#8b9bb4';
    ctx.font = 'bold 13px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(unlocked ? '◆ BOLT RETRACTED ◆' : 'CRYSTALLINE LOCK BOLT', 450, 98);
    ctx.restore();

    // Shear Line & Tolerance Band
    ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.fillRect(90, lvl.shearY - lvl.tolerance, 720, lvl.tolerance * 2);

    ctx.strokeStyle = unlocked ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(90, lvl.shearY);
    ctx.lineTo(810, lvl.shearY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = unlocked ? '#34d399' : '#38bdf8';
    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SHEAR LINE', 96, lvl.shearY - 8);

    // Draw each solenoid + plunger + crystalline pin
    solenoids.forEach((s, idx) => {
      const energized = s.pulseRemaining > 0;

      // Pin Chamber Track
      ctx.fillStyle = '#0e131d';
      ctx.strokeStyle = '#243047';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(s.x - 24, 130, 48, 225, 6);
      ctx.fill();
      ctx.stroke();

      // Plunger Rod connecting solenoid to pin
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(s.x, 385);
      ctx.lineTo(s.x, s.y + s.pinHeight / 2);
      ctx.stroke();

      // Glowing energy trail behind the crystalline pin
      if (s.trail && s.trail.length > 0) {
        ctx.save();
        s.trail.forEach((pt) => {
          const alpha = Math.max(0, pt.life / 0.28) * 0.35;
          ctx.fillStyle = s.color;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.roundRect(s.x - 10, pt.y - 16, 20, 32, 6);
          ctx.fill();
        });
        ctx.restore();
      }

      // Mechanical compression spring along plunger shaft
      const springTop = s.y + s.pinHeight / 2;
      const springBot = 385;
      if (springBot > springTop + 6) {
        const coils = 7;
        const stepY = (springBot - springTop) / coils;
        ctx.save();
        ctx.strokeStyle = energized ? s.color : '#64748b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x, springTop);
        for (let c = 1; c < coils; c++) {
          const ox = c % 2 === 0 ? -9 : 9;
          ctx.lineTo(s.x + ox, springTop + c * stepY);
        }
        ctx.lineTo(s.x, springBot);
        ctx.stroke();
        ctx.restore();
      }

      // Crystalline Pin (centered at s.y)
      const pinTop = s.y - s.pinHeight / 2;
      const pinBot = s.y + s.pinHeight / 2;
      const isGood = s.aligned || s.latched;

      ctx.save();
      ctx.fillStyle = isGood ? 'rgba(52, 211, 153, 0.32)' : 'rgba(56, 189, 248, 0.22)';
      ctx.strokeStyle = isGood ? '#34d399' : s.color;
      ctx.lineWidth = 2.2;
      if (isGood) {
        ctx.shadowColor = '#34d399';
        ctx.shadowBlur = 14;
      }

      // Faceted crystal shape
      ctx.beginPath();
      ctx.moveTo(s.x, pinTop);
      ctx.lineTo(s.x + 17, pinTop + 12);
      ctx.lineTo(s.x + 17, pinBot - 12);
      ctx.lineTo(s.x, pinBot);
      ctx.lineTo(s.x - 17, pinBot - 12);
      ctx.lineTo(s.x - 17, pinTop + 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Center shear notch on pin
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x - 12, s.y);
      ctx.lineTo(s.x + 12, s.y);
      ctx.stroke();
      ctx.restore();

      // Latch badge if latchable
      if (s.latchable) {
        ctx.fillStyle = s.latched ? '#34d399' : '#8b9bb4';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(s.latched ? 'LATCHED' : 'DETENT', s.x, 124);
      }

      // Magnetic Flux Lines when energized
      if (energized) {
        ctx.save();
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 2;
        for (let r = 1; r <= 3; r++) {
          ctx.beginPath();
          ctx.arc(s.x, 425, 32 + r * 12, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Solenoid Copper Coil Housing
      ctx.save();
      ctx.fillStyle = '#1b2333';
      ctx.strokeStyle = energized ? s.color : '#b45309';
      ctx.lineWidth = energized ? 3 : 2;
      if (energized) {
        ctx.shadowColor = s.color;
        ctx.shadowBlur = 18;
      }
      ctx.beginPath();
      ctx.roundRect(s.x - 36, 388, 72, 74, 10);
      ctx.fill();
      ctx.stroke();

      // Copper winding lines
      ctx.strokeStyle = energized ? s.color : '#d97706';
      ctx.lineWidth = 2;
      for (let wy = 400; wy <= 450; wy += 10) {
        ctx.beginPath();
        ctx.moveTo(s.x - 30, wy);
        ctx.lineTo(s.x + 30, wy);
        ctx.stroke();
      }

      // Glowing Quartz Core inside coil
      ctx.fillStyle = energized ? s.color : 'rgba(56, 189, 248, 0.35)';
      ctx.beginPath();
      ctx.moveTo(s.x, 404);
      ctx.lineTo(s.x + 12, 425);
      ctx.lineTo(s.x, 446);
      ctx.lineTo(s.x - 12, 425);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Solenoid Label & Hotkey
      const isNextTarget = !unlocked && lvl.sequence[sequenceIndex] === s.id;
      ctx.fillStyle = isNextTarget ? '#fbbf24' : '#e6edf7';
      ctx.font = 'bold 13px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(isNextTarget ? `▸ ${s.label} [${idx + 1}]` : `${s.label} [${idx + 1}]`, s.x, 480);

      // Dangerous Resonant Crystal Shard overlay (animated + pulsing warning + energy waves)
      if (!unlocked && shardState !== 'idle' && idx === shardNodeIdx) {
        const isActive = shardState === 'active';
        const t = performance.now() / 1000;
        const pulse = 0.5 + 0.5 * Math.sin(t * (isActive ? 14 : 8));
        const bob = Math.sin(t * 5) * 3;
        const sy = 368 + bob;

        ctx.save();
        // Expanding dangerous energy waves when active
        if (isActive) {
          for (let w = 0; w < 2; w++) {
            const wavePhase = (t * 1.8 + w * 0.5) % 1;
            ctx.strokeStyle = '#f43f5e';
            ctx.globalAlpha = (1 - wavePhase) * 0.55;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(s.x, sy, 18 + wavePhase * 34, 0, Math.PI * 2);
            ctx.stroke();
          }
          // Occasional sparkling hazard particle
          if (Math.random() < 0.25) {
            spawnSparks(s.x + (Math.random() - 0.5) * 18, sy + (Math.random() - 0.5) * 18, '#fb7185', 1);
          }
        }

        // Pulsing red warning halo
        ctx.globalAlpha = isActive ? 0.25 + pulse * 0.3 : 0.14 + pulse * 0.18;
        ctx.fillStyle = isActive ? '#f43f5e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(s.x, sy, 26 + pulse * 6, 0, Math.PI * 2);
        ctx.fill();

        // Crystal shard body
        ctx.globalAlpha = 1;
        ctx.strokeStyle = isActive ? '#f43f5e' : '#fbbf24';
        ctx.fillStyle = isActive ? `rgba(244, 63, 94, ${0.42 + pulse * 0.28})` : 'rgba(251, 191, 36, 0.22)';
        ctx.lineWidth = isActive ? 2.5 : 1.8;
        ctx.shadowColor = isActive ? '#f43f5e' : '#ef4444';
        ctx.shadowBlur = isActive ? 16 + pulse * 10 : 8 + pulse * 6;
        ctx.beginPath();
        ctx.moveTo(s.x, sy - 24);
        ctx.lineTo(s.x + 16, sy);
        ctx.lineTo(s.x, sy + 18);
        ctx.lineTo(s.x - 16, sy);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Inner bright core highlight
        ctx.shadowBlur = 0;
        ctx.fillStyle = isActive ? 'rgba(255, 241, 242, 0.65)' : 'rgba(254, 243, 199, 0.55)';
        ctx.beginPath();
        ctx.moveTo(s.x, sy - 16);
        ctx.lineTo(s.x + 6, sy - 2);
        ctx.lineTo(s.x, sy + 6);
        ctx.lineTo(s.x - 6, sy - 2);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = isActive ? '#fecdd3' : '#fde68a';
        ctx.font = 'bold 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(isActive ? 'SHARD!' : 'WARN', s.x, sy - 30);
        ctx.restore();
      }
    });

    // Rhythm Resonance Bar
    const barX = 180;
    const barW = 540;
    const barY = 496;
    const barH = 12;

    ctx.fillStyle = '#0f141e';
    ctx.strokeStyle = '#263248';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, 6);
    ctx.fill();
    ctx.stroke();

    // Sweet spot zone (centered at 0.5)
    const sweetX = barX + barW * (0.5 - SWEET_SPOT_HALF_WIDTH);
    const sweetW = barW * (SWEET_SPOT_HALF_WIDTH * 2);
    const inSweet = Math.abs(beatPhase - 0.5) <= SWEET_SPOT_HALF_WIDTH;
    ctx.fillStyle = inSweet ? 'rgba(52, 211, 153, 0.42)' : 'rgba(56, 189, 248, 0.25)';
    ctx.beginPath();
    ctx.roundRect(sweetX, barY + 1, sweetW, barH - 2, 5);
    ctx.fill();

    // Center tick
    ctx.strokeStyle = inSweet ? '#34d399' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barX + barW * 0.5, barY - 3);
    ctx.lineTo(barX + barW * 0.5, barY + barH + 3);
    ctx.stroke();

    // Sweeping beat cursor
    const cursorX = barX + barW * beatPhase;
    ctx.fillStyle = inSweet ? '#34d399' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(cursorX, barY + barH / 2, 7, 0, Math.PI * 2);
    ctx.fill();

    // Quartz Solenoid Array Conduits (connecting adjacent nodes)
    if (solenoids.length > 1) {
      ctx.save();
      for (let i = 0; i < solenoids.length - 1; i++) {
        const a = solenoids[i];
        const b = solenoids[i + 1];
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(a.x + 36, 425);
        ctx.lineTo(b.x - 36, 425);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(168, 85, 247, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.x + 36, 425);
        ctx.lineTo(b.x - 36, 425);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Animated electrical pulses traveling along solenoid array conduits
    energyArcs.forEach((arc) => {
      const px = arc.x1 + (arc.x2 - arc.x1) * arc.progress;
      ctx.save();
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 16;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const tailX = arc.x1 + (arc.x2 - arc.x1) * Math.max(0, arc.progress - 0.18);
      ctx.moveTo(tailX, arc.y);
      ctx.lineTo(px, arc.y);
      ctx.stroke();

      ctx.fillStyle = arc.color;
      ctx.beginPath();
      ctx.arc(px, arc.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Activation shockwave rings
    shockwaves.forEach((sw) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.7;
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Particles
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // Atmospheric 2D Lighting Pass: Dynamic underground illumination & neon crystal reflections
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    solenoids.forEach((s, idx) => {
      const energized = s.pulseRemaining > 0;
      const isShard = !unlocked && shardState === 'active' && idx === shardNodeIdx;
      const isGood = s.aligned || s.latched;
      const lightColor = isShard ? '244, 63, 94' : isGood ? '52, 211, 153' : '56, 189, 248';
      const intensity = energized ? 0.28 : isShard ? 0.22 : isGood ? 0.16 : 0.08;
      const radius = energized ? 165 : 115;

      // Dynamic radial glow around solenoid coil & pin
      const pool = ctx.createRadialGradient(s.x, 420, 8, s.x, 420, radius);
      pool.addColorStop(0, `rgba(${lightColor}, ${intensity})`);
      pool.addColorStop(1, `rgba(${lightColor}, 0)`);
      ctx.fillStyle = pool;
      ctx.fillRect(s.x - radius, 420 - radius, radius * 2, radius * 2);

      // Neon crystal reflection streak on reflective mineral floor
      const refl = ctx.createLinearGradient(s.x, 454, s.x, 518);
      refl.addColorStop(0, `rgba(${lightColor}, ${energized ? 0.3 : 0.14})`);
      refl.addColorStop(1, `rgba(${lightColor}, 0)`);
      ctx.fillStyle = refl;
      ctx.fillRect(s.x - 32, 454, 64, 64);
    });
    ctx.restore();

    // Soft cavern shadow vignette for depth
    const vig = ctx.createRadialGradient(
      canvas.width / 2,
      canvas.height / 2,
      canvas.width * 0.28,
      canvas.width / 2,
      canvas.height / 2,
      canvas.width * 0.62
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(4, 3, 10, 0.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Radiant Victory Sequence: Chamber illumination bloom & celebration banner
    if (unlocked) {
      const bloom = ctx.createRadialGradient(
        canvas.width / 2,
        160,
        20,
        canvas.width / 2,
        220,
        520
      );
      const bAlpha = Math.min(0.42, boltOffset * 0.42);
      bloom.addColorStop(0, `rgba(52, 211, 153, ${bAlpha})`);
      bloom.addColorStop(0.5, `rgba(56, 189, 248, ${bAlpha * 0.55})`);
      bloom.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();

      if (Math.random() < 0.25) {
        spawnSparks(180 + Math.random() * 540, 120 + Math.random() * 80, '#34d399', 1);
      }

      ctx.save();
      ctx.shadowColor = '#34d399';
      ctx.shadowBlur = 22;
      ctx.fillStyle = '#ecfdf5';
      ctx.font = 'bold 26px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('◆ CHAMBER ILLUMINATED — UNLOCKED ◆', canvas.width / 2, 156);
      ctx.restore();
    }

    // Futuristic translucent top HUD bar inside canvas
    ctx.save();
    ctx.fillStyle = 'rgba(11, 15, 28, 0.78)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(110, 10, 680, 34, 8);
    ctx.fill();
    ctx.stroke();

    const alignedCount = solenoids.filter((s) => s.aligned || s.latched).length;
    const energyRatio = lvl.energyBudget > 0 ? Math.max(0, energyLeft / lvl.energyBudget) : 0;

    ctx.font = 'bold 11px Segoe UI, sans-serif';
    ctx.textBaseline = 'middle';

    // Moves
    ctx.textAlign = 'left';
    ctx.fillStyle = movesLeft <= 2 && !unlocked ? '#f87171' : '#e6edf7';
    ctx.fillText(`MOVES: ${Math.max(0, movesLeft)}/${lvl.moveBudget}`, 128, 27);

    // Energy + mini bar
    ctx.fillStyle = energyLeft <= 2 && !unlocked ? '#f87171' : '#38bdf8';
    ctx.fillText(`ENERGY: ${Math.max(0, energyLeft)}`, 242, 27);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.roundRect(318, 22, 64, 10, 4);
    ctx.fill();
    ctx.fillStyle = energyLeft <= 2 && !unlocked ? '#f87171' : '#38bdf8';
    ctx.beginPath();
    ctx.roundRect(318, 22, Math.max(0, 64 * energyRatio), 10, 4);
    ctx.fill();

    // Active Solenoid Node
    ctx.fillStyle = '#c084fc';
    ctx.fillText(`NODE: ${activeNode === 0 ? 'A (S1)' : 'B (S2)'}`, 408, 27);

    // Lock Progress
    ctx.fillStyle = unlocked ? '#34d399' : '#fbbf24';
    ctx.fillText(`LOCK: ${alignedCount}/${solenoids.length}`, 516, 27);

    // Crystal Hazard Warning Pill
    const hzText =
      lvl.hazardFree
        ? 'HAZARD: OFF'
        : shardState === 'active'
          ? `SHARD S${shardNodeIdx + 1}!`
          : shardState === 'warn'
            ? `WARN S${shardNodeIdx + 1}`
            : 'SHARD: CLEAR';
    const hzColor =
      lvl.hazardFree
        ? '#64748b'
        : shardState === 'active'
          ? '#f43f5e'
          : shardState === 'warn'
            ? '#fbbf24'
            : '#34d399';
    ctx.fillStyle = hzColor;
    ctx.textAlign = 'right';
    ctx.fillText(hzText, 774, 27);
    ctx.restore();

    // Smooth fade-in overlay on level load / restart
    if (levelFade > 0) {
      ctx.fillStyle = `rgba(9, 6, 18, ${levelFade})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.restore(); // end shake transform
  }

  function loop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    updatePhysics(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // Canvas click to pulse solenoid
  canvas.addEventListener('click', (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const cx = (e.clientX - rect.left) * scaleX;
    const cy = (e.clientY - rect.top) * scaleY;

    solenoids.forEach((s, idx) => {
      if (Math.abs(cx - s.x) <= 44 && cy >= 360 && cy <= 490) {
        pulseSolenoid(idx);
      }
    });
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (failed && (e.key === 'Enter' || e.key.toLowerCase() === 'r')) {
      e.preventDefault();
      loadLevel(currentLevelIdx);
      return;
    }
    if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      if (idx === 0 || idx === 1) setActiveNode(idx);
      pulseSolenoid(idx);
    } else if (e.key === 'Tab' || e.key.toLowerCase() === 'q' || e.key.toLowerCase() === 'e') {
      e.preventDefault();
      setActiveNode(activeNode === 0 ? 1 : 0);
    } else if (e.key.toLowerCase() === 'f' || e.key === 'Enter') {
      e.preventDefault();
      pulseActiveNode();
    } else if (e.code === 'Space') {
      e.preventDefault();
      fireSequence();
    } else if (e.key.toLowerCase() === 'r') {
      loadLevel(currentLevelIdx);
    }
  });

  function shuffleSequence() {
    const lvl = window.LEVELS[currentLevelIdx];
    if (!lvl || lvl.solenoids.length < 2) {
      loadLevel(currentLevelIdx);
      return;
    }
    const ids = lvl.solenoids.map((s) => s.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    lvl.sequence = ids;
    loadLevel(currentLevelIdx);
    window.soundEngine.playCrystalResonance(523.25);
    setRhythmBadge('NEW PATTERN', 'good');
  }

  btnNodeA.addEventListener('click', () => setActiveNode(0));
  btnNodeB.addEventListener('click', () => setActiveNode(1));
  btnPulseNode.addEventListener('click', pulseActiveNode);
  if (btnShuffleSeq) btnShuffleSeq.addEventListener('click', shuffleSequence);

  btnFireSeq.addEventListener('click', fireSequence);
  btnReset.addEventListener('click', () => loadLevel(currentLevelIdx));
  btnReplay.addEventListener('click', () => loadLevel(currentLevelIdx));
  btnRetry.addEventListener('click', () => loadLevel(currentLevelIdx));
  btnNext.addEventListener('click', () => {
    if (currentLevelIdx < window.LEVELS.length - 1) {
      loadLevel(currentLevelIdx + 1);
    }
  });

  btnMute.addEventListener('click', () => {
    const muted = window.soundEngine.toggleMute();
    btnMute.textContent = muted ? '🔇 Muted' : '🔊 Sound';
  });

  // Start
  loadLevel(0);
  requestAnimationFrame(loop);
})();
