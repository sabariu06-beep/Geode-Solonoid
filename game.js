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
  const btnFireSeq = document.getElementById('btn-fire-seq');
  const btnReset = document.getElementById('btn-reset');
  const btnMute = document.getElementById('btn-mute');
  const unlockModal = document.getElementById('unlock-modal');
  const unlockTitle = document.getElementById('unlock-title');
  const unlockStats = document.getElementById('unlock-stats');
  const btnReplay = document.getElementById('btn-replay');
  const btnNext = document.getElementById('btn-next');

  let currentLevelIdx = 0;
  let solvedLevels = new Set();
  let solenoids = [];
  let particles = [];
  let seqTimers = [];
  let pulsesFired = 0;
  let unlocked = false;
  let boltOffset = 0; // 0 = locked, 1 = retracted
  let lastTime = performance.now();

  function loadLevel(idx) {
    clearSequencerTimers();
    currentLevelIdx = idx;
    const lvl = window.LEVELS[idx];

    unlocked = false;
    boltOffset = 0;
    pulsesFired = 0;
    particles = [];
    unlockModal.classList.add('hidden');

    solenoids = lvl.solenoids.map((cfg) => ({
      ...cfg,
      y: cfg.restY,
      vy: 0,
      pulseRemaining: 0,
      latched: false,
      aligned: false,
      delayMs: cfg.defaultDelay
    }));

    levelDescEl.textContent = lvl.description;
    updateLockStatus();
    renderLevelNav();
    renderSequencer();
    updateTelemetry();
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
    telePulsesEl.textContent = String(pulsesFired);
    const alignedCount = solenoids.filter((s) => s.aligned || s.latched).length;
    teleAlignedEl.textContent = `${alignedCount} / ${solenoids.length}`;
  }

  function pulseSolenoid(index) {
    if (unlocked) return;
    const s = solenoids[index];
    if (!s) return;

    s.pulseRemaining = s.pulseDuration / 1000;
    pulsesFired += 1;
    window.soundEngine.playPulse(s.pitch);
    spawnSparks(s.x, 425, s.color, 8);
    updateTelemetry();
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

      // Magnetic pulse force (upward)
      if (s.pulseRemaining > 0) {
        s.pulseRemaining = Math.max(0, s.pulseRemaining - dt);
        accel -= s.pulseForce;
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
      updateLockStatus();
      renderLevelNav();
      window.soundEngine.playUnlock();
      solenoids.forEach((s) => spawnSparks(s.x, lvl.shearY, '#34d399', 22));

      setTimeout(() => {
        unlockTitle.textContent = `${lvl.name} Unlocked`;
        unlockStats.textContent = `Mechanism opened in ${pulsesFired} pulse${pulsesFired === 1 ? '' : 's'}.`;
        btnNext.style.display = currentLevelIdx < window.LEVELS.length - 1 ? 'inline-block' : 'none';
        unlockModal.classList.remove('hidden');
      }, 650);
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

    updateTelemetry();
  }

  function draw() {
    const lvl = window.LEVELS[currentLevelIdx];
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Subtle background grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.lineWidth = 1;
    for (let x = 0; x < canvas.width; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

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
      ctx.fillStyle = '#e6edf7';
      ctx.font = 'bold 13px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${s.label} [${idx + 1}]`, s.x, 484);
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
    if (e.key >= '1' && e.key <= '4') {
      const idx = Number(e.key) - 1;
      pulseSolenoid(idx);
    } else if (e.code === 'Space') {
      e.preventDefault();
      fireSequence();
    } else if (e.key.toLowerCase() === 'r') {
      loadLevel(currentLevelIdx);
    }
  });

  btnFireSeq.addEventListener('click', fireSequence);
  btnReset.addEventListener('click', () => loadLevel(currentLevelIdx));
  btnReplay.addEventListener('click', () => loadLevel(currentLevelIdx));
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
