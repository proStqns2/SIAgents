import { describe, expect, it } from 'vitest';
import { applyMechanicsPatch, MechanicalSceneSchema } from '../schema';
import { createMechanicsPreset, MECHANICS_PRESETS } from '../presets';
import { rk4Step } from './rk4';
import { derivative, simulateScene } from './models/index';
import { dissipationPower, freeGroundHeight, oscillatorParameters } from './models/shared';
import { runMonteCarlo } from './monteCarlo';
import { buildSymbolicReport, reportToLatex } from './symbolicReport';

describe('moteur de mécanique', () => {
  it('intègre une exponentielle avec RK4', () => {
    const result = rk4Step((_t, state) => state, 0, [1], 0.1);
    expect(result[0]).toBeGreaterThan(1.105);
    expect(result[0]).toBeLessThan(1.106);
  });

  it('les six presets produisent des trajectoires finies', () => {
    for (const preset of MECHANICS_PRESETS) {
      const scene = createMechanicsPreset(preset.type);
      const result = simulateScene(scene);
      expect(result.samples.length).toBeGreaterThan(10);
      for (const sample of result.samples) {
        expect(sample.state.every(Number.isFinite)).toBe(true);
        expect(Number.isFinite(sample.mechanicalEnergy)).toBe(true);
      }
      expect(derivative(0, result.samples[0]?.state ?? [], scene).every(Number.isFinite)).toBe(true);
    }
  });

  it('bascule entre équilibre et glissement sur le plan incliné', () => {
    const stable = applyMechanicsPatch(createMechanicsPreset('inclined_plane'), {
      'surfaces[0].angleDeg': 10,
      'surfaces[0].muStatic': 0.5,
    });
    const stableResult = simulateScene(stable);
    expect(stableResult.samples[0]?.sliding).toBe(false);
    expect(stableResult.samples.at(-1)?.primary.value).toBeCloseTo(0, 6);

    const sliding = applyMechanicsPatch(stable, { 'surfaces[0].angleDeg': 40 });
    const slidingResult = simulateScene(sliding);
    expect(slidingResult.samples[0]?.sliding).toBe(true);
    expect((slidingResult.samples.at(-1)?.primary.value ?? 0)).toBeGreaterThan(0.1);
  });

  it('distingue les régimes de l’oscillateur', () => {
    const scene = createMechanicsPreset('spring_mass_damper');
    const spring = scene.constraints[0];
    if (!spring || spring.type !== 'spring') throw new Error('Ressort absent');
    expect(oscillatorParameters(scene).regime).toBe('pseudo-periodic');
    const critical = MechanicalSceneSchema.parse({
      ...scene,
      constraints: [{ ...spring, dampingC: 2 * Math.sqrt(80) }],
    });
    expect(oscillatorParameters(critical).regime).toBe('critical');
    const overdamped = MechanicalSceneSchema.parse({
      ...scene,
      constraints: [{ ...spring, dampingC: 40 }],
    });
    expect(oscillatorParameters(overdamped).regime).toBe('aperiodic');
  });

  it('inclut la traînée quadratique dans le travail dissipé des modèles contraints', () => {
    const spring = applyMechanicsPatch(createMechanicsPreset('spring_mass_damper'), {
      'environment.airDrag': 0.4,
      'constraints[0].dampingC': 1.2,
    });
    expect(dissipationPower(spring, [0.2, 0.3])).toBeCloseTo(1.2 * 0.3 ** 2 + 0.4 * 0.3 ** 3, 12);

    const inclined = applyMechanicsPatch(createMechanicsPreset('inclined_plane'), {
      'environment.airDrag': 0.4,
      'surfaces[0].muDynamic': 0.25,
    });
    const state = [0, 0.4];
    const normal = inclined.bodies[0]?.massKg ?? 0;
    const gravity = inclined.environment.gravity;
    const angle = (inclined.surfaces[0]?.angleDeg ?? 0) * Math.PI / 180;
    const friction = 0.25 * normal * gravity * Math.cos(angle) * 0.4;
    expect(dissipationPower(inclined, state)).toBeCloseTo(friction + 0.4 * 0.4 ** 3, 12);
  });

  it('Monte Carlo est reproductible avec une seed', () => {
    const scene = createMechanicsPreset('inclined_plane');
    const first = runMonteCarlo(scene, { runs: 20, seed: 42, sampleCount: 30 });
    const second = runMonteCarlo(scene, { runs: 20, seed: 42, sampleCount: 30 });
    expect(first).toEqual(second);
    expect(first.runs).toBe(20);
    expect(first.position.p10.length).toBeGreaterThan(10);
    expect(first.finalSpeed.mean).toBeGreaterThanOrEqual(0);
  });

  it('génère un rapport LaTeX déterministe et refuse les patchs arbitraires', () => {
    const scene = createMechanicsPreset('spring_mass_damper');
    const report = buildSymbolicReport(scene);
    expect(report.sections.map((item) => item.id)).toContain('ode');
    expect(report.sections.map((item) => item.id)).toContain('energy');
    expect(report.sections.some((item) => item.latex.includes('\\omega_0'))).toBe(true);
    const latex = reportToLatex(report);
    expect(latex).toContain('\\documentclass[11pt]{article}');
    expect(latex).toContain('\\section{');
    expect(latex).toContain('\\end{document}');
    expect(() => applyMechanicsPatch(scene, { 'bodies[0].massKg': -1 })).toThrow();
    expect(() => applyMechanicsPatch(scene, { '__proto__.polluted': true })).toThrow();
  });

  it('respecte les conditions initiales de chaque preset et du builder', () => {
    for (const preset of MECHANICS_PRESETS) {
      const scene = createMechanicsPreset(preset.type);
      const initial = simulateScene(scene).samples[0];
      for (const body of scene.bodies) {
        const kinematics = initial?.bodies[body.id];
        expect(kinematics?.position[0]).toBeCloseTo(body.initialPos[0], 6);
        expect(kinematics?.position[1]).toBeCloseTo(body.initialPos[1], 6);
      }
    }
    const scene = applyMechanicsPatch(createMechanicsPreset('projectile'), {
      'bodies[0].initialPos': [2, 3],
      'bodies[0].initialVel': [4, 5],
    });
    const initial = simulateScene(scene).samples[0];
    expect(initial?.bodies.S?.position).toEqual([2, 3]);
    expect(initial?.bodies.S?.velocity).toEqual([4, 5]);
  });

  it('préserve les hauteurs et vitesses compatibles de la machine d’Atwood', () => {
    const scene = applyMechanicsPatch(createMechanicsPreset('atwood_pulley'), {
      'bodies[0].initialPos': [-0.25, 2],
      'bodies[1].initialPos': [0.25, 1],
      'bodies[0].initialVel': [0, 1],
      'bodies[1].initialVel': [0, -1],
    });
    const initial = simulateScene(scene).samples[0];
    expect(initial?.bodies.S1?.position[1]).toBeCloseTo(2, 12);
    expect(initial?.bodies.S2?.position[1]).toBeCloseTo(1, 12);
    expect(initial?.bodies.S1?.velocity[1]).toBeCloseTo(1, 12);
    expect(initial?.bodies.S2?.velocity[1]).toBeCloseTo(-1, 12);
  });

  it('applique un contact au sol avec restitution et travail dissipé', () => {
    const scene = applyMechanicsPatch(createMechanicsPreset('projectile'), {
      'bodies[0].initialPos': [0, 0.2],
      'bodies[0].initialVel': [0, -2],
      'environment.airDrag': 0,
      'simulationConfig.durationS': 1,
    });
    const result = simulateScene(scene);
    const last = result.samples.at(-1);
    expect(last?.bodies.S?.position[1]).toBeGreaterThanOrEqual(freeGroundHeight(scene) - 1e-6);
    expect(last?.dissipatedWork).toBeGreaterThan(0);
    expect(result.warnings.some((warning) => warning.includes('restitution 0,35'))).toBe(true);
  });

  it('calcule 200 trajectoires Monte Carlo avec une grille finie', () => {
    const result = runMonteCarlo(createMechanicsPreset('projectile'), { runs: 200, seed: 7, sampleCount: 40 });
    expect(result.runs).toBe(200);
    expect(result.position.p50.length).toBeGreaterThan(10);
    expect(result.position.p50.every(Number.isFinite)).toBe(true);
    expect(result.histogram.reduce((sum, bin) => sum + bin.count, 0)).toBe(200);
  });
});
