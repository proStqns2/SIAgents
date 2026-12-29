import { describe, expect, it } from 'vitest';
import { ENGINE_WORKFLOWS, engineWorkflow } from './engine-workflow';

const engines = ['blender', 'godot', 'unreal'] as const;
const expectedSteps = ['project', 'edit', 'run', 'inspect', 'export'];

describe('engine video-guided workflows', () => {
  it.each(engines)('exposes the same five stages for %s', (engine) => {
    const workflow = engineWorkflow(engine);
    expect(workflow.steps.map((step) => step.id)).toEqual(expectedSteps);
    expect(workflow.videoUrl).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
    for (const step of workflow.steps) {
      expect(step.local.length).toBeGreaterThan(0);
      expect(step.runtime.length).toBeGreaterThan(0);
      expect(['project', 'atelier']).toContain(step.target);
    }
  });
  it('keeps the supplied reference videos attached to their engines', () => {
    expect(ENGINE_WORKFLOWS.blender.videoUrl).toContain('A_wKheJ1Dws');
    expect(ENGINE_WORKFLOWS.godot.videoUrl).toContain('TLG2yVpLDT8');
    expect(ENGINE_WORKFLOWS.unreal.videoUrl).toContain('DXDe-2BC4cE');
  });
});
