// Level definitions for Quartz Solenoid
// Each solenoid drives a crystalline pin-lock tumbler toward a shared shear line.
// Pins have spring return (k) and damping (d). Some pins have a crystalline latch
// that catches if aligned while a prerequisite pin is already aligned, or they must
// all cross/hold at the shear line simultaneously.

window.LEVELS = [
  {
    id: 0,
    name: 'Intro: Dual-Node Basics',
    description:
      'Hazard-free introductory chamber with two solenoid nodes. Switch with Tab/Q/E or click S1 then S2 to complete the simple pin-lock sequence with a generous move budget.',
    shearY: 185,
    tolerance: 22,
    bpm: 72,
    moveBudget: 12,
    energyBudget: 12,
    hazardFree: true,
    sequence: [1, 2],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 440.0,
        x: 340,
        pulseDuration: 320,
        pulseForce: 1400,
        springK: 8.5,
        damping: 3.8,
        restY: 315,
        pinHeight: 68,
        latchable: true,
        requiresPin: null,
        defaultDelay: 0
      },
      {
        id: 2,
        label: 'S2',
        color: '#a855f7',
        pitch: 587.33,
        x: 560,
        pulseDuration: 280,
        pulseForce: 1550,
        springK: 11.0,
        damping: 4.2,
        restY: 315,
        pinHeight: 68,
        latchable: true,
        requiresPin: null,
        defaultDelay: 280
      }
    ]
  },
  {
    id: 1,
    name: 'I. Single-Pin Resonance',
    description:
      'Pulse Solenoid 1 to drive the quartz plunger upward. Align the crystalline pin with the glowing cyan Shear Line to retract the bolt.',
    shearY: 185,
    tolerance: 16,
    bpm: 80,
    moveBudget: 4,
    energyBudget: 4,
    sequence: [1],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 523.25,
        x: 450,
        pulseDuration: 260,
        pulseForce: 1550,
        springK: 14,
        damping: 4.8,
        restY: 310,
        pinHeight: 68,
        latchable: false,
        requiresPin: null,
        defaultDelay: 0
      }
    ]
  },
  {
    id: 2,
    name: 'II. Dual-Phase Shear',
    description:
      'Pin 1 has a heavy spring and drops slowly; Pin 2 snaps back quickly. Pulse S1 first, then S2 ~250ms later so both pins cross the Shear Line together.',
    shearY: 185,
    tolerance: 17,
    bpm: 90,
    moveBudget: 6,
    energyBudget: 6,
    sequence: [1, 2],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 440.0,
        x: 340,
        pulseDuration: 320,
        pulseForce: 1350,
        springK: 7.5,
        damping: 3.6,
        restY: 320,
        pinHeight: 68,
        latchable: false,
        requiresPin: null,
        defaultDelay: 0
      },
      {
        id: 2,
        label: 'S2',
        color: '#a855f7',
        pitch: 587.33,
        x: 560,
        pulseDuration: 210,
        pulseForce: 1850,
        springK: 22,
        damping: 5.5,
        restY: 310,
        pinHeight: 68,
        latchable: false,
        requiresPin: null,
        defaultDelay: 250
      }
    ]
  },
  {
    id: 3,
    name: 'III. Harmonic Latch',
    description:
      'Pin 2 has a crystalline detent that latches at the Shear Line ONLY if Pin 1 is already aligned. Stagger your pulses: S1 → S2 → S3.',
    shearY: 180,
    tolerance: 17,
    bpm: 96,
    moveBudget: 8,
    energyBudget: 8,
    sequence: [1, 2, 3],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 440.0,
        x: 270,
        pulseDuration: 340,
        pulseForce: 1380,
        springK: 7.0,
        damping: 3.4,
        restY: 315,
        pinHeight: 66,
        latchable: true,
        requiresPin: null,
        defaultDelay: 0
      },
      {
        id: 2,
        label: 'S2',
        color: '#a855f7',
        pitch: 554.37,
        x: 450,
        pulseDuration: 250,
        pulseForce: 1620,
        springK: 15,
        damping: 4.5,
        restY: 315,
        pinHeight: 66,
        latchable: true,
        requiresPin: 1,
        defaultDelay: 220
      },
      {
        id: 3,
        label: 'S3',
        color: '#fbbf24',
        pitch: 659.25,
        x: 630,
        pulseDuration: 220,
        pulseForce: 1800,
        springK: 21,
        damping: 5.2,
        restY: 315,
        pinHeight: 66,
        latchable: false,
        requiresPin: null,
        defaultDelay: 460
      }
    ]
  },
  {
    id: 4,
    name: 'IV. Quad-Core Vault',
    description:
      'Four alternating-polarity quartz solenoids. Pins 1 & 2 latch in sequence; Pins 3 & 4 must peak together at the Shear Line.',
    shearY: 178,
    tolerance: 16,
    bpm: 104,
    moveBudget: 10,
    energyBudget: 10,
    sequence: [1, 2, 3, 4],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 392.0,
        x: 210,
        pulseDuration: 320,
        pulseForce: 1400,
        springK: 8.0,
        damping: 3.5,
        restY: 318,
        pinHeight: 64,
        latchable: true,
        requiresPin: null,
        defaultDelay: 0
      },
      {
        id: 2,
        label: 'S2',
        color: '#a855f7',
        pitch: 493.88,
        x: 370,
        pulseDuration: 260,
        pulseForce: 1600,
        springK: 14,
        damping: 4.4,
        restY: 318,
        pinHeight: 64,
        latchable: true,
        requiresPin: 1,
        defaultDelay: 200
      },
      {
        id: 3,
        label: 'S3',
        color: '#34d399',
        pitch: 587.33,
        x: 530,
        pulseDuration: 300,
        pulseForce: 1420,
        springK: 9.0,
        damping: 3.8,
        restY: 318,
        pinHeight: 64,
        latchable: false,
        requiresPin: null,
        defaultDelay: 380
      },
      {
        id: 4,
        label: 'S4',
        color: '#fbbf24',
        pitch: 739.99,
        x: 690,
        pulseDuration: 210,
        pulseForce: 1850,
        springK: 22,
        damping: 5.4,
        restY: 318,
        pinHeight: 64,
        latchable: false,
        requiresPin: null,
        defaultDelay: 600
      }
    ]
  },
  {
    id: 5,
    name: 'V. Geode Nexus Chamber',
    description:
      'Advanced four-node interconnected solenoid array with active resonant crystal shards. Execute the exact non-linear sequence (S3 → S1 → S4 → S2) under a strict move and energy budget.',
    shearY: 176,
    tolerance: 13,
    bpm: 112,
    moveBudget: 6,
    energyBudget: 6,
    hazardFree: false,
    sequence: [3, 1, 4, 2],
    solenoids: [
      {
        id: 1,
        label: 'S1',
        color: '#38bdf8',
        pitch: 392.0,
        x: 205,
        pulseDuration: 290,
        pulseForce: 1480,
        springK: 10.5,
        damping: 3.9,
        restY: 320,
        pinHeight: 62,
        latchable: true,
        requiresPin: 3,
        defaultDelay: 220
      },
      {
        id: 2,
        label: 'S2',
        color: '#a855f7',
        pitch: 493.88,
        x: 368,
        pulseDuration: 220,
        pulseForce: 1780,
        springK: 20.0,
        damping: 5.0,
        restY: 320,
        pinHeight: 62,
        latchable: false,
        requiresPin: null,
        defaultDelay: 660
      },
      {
        id: 3,
        label: 'S3',
        color: '#34d399',
        pitch: 587.33,
        x: 532,
        pulseDuration: 330,
        pulseForce: 1390,
        springK: 7.2,
        damping: 3.3,
        restY: 320,
        pinHeight: 62,
        latchable: true,
        requiresPin: null,
        defaultDelay: 0
      },
      {
        id: 4,
        label: 'S4',
        color: '#fbbf24',
        pitch: 739.99,
        x: 695,
        pulseDuration: 240,
        pulseForce: 1700,
        springK: 17.5,
        damping: 4.8,
        restY: 320,
        pinHeight: 62,
        latchable: true,
        requiresPin: 1,
        defaultDelay: 440
      }
    ]
  }
];
