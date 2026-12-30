import { useCallback, useEffect, useRef, useState } from 'react';
import type { PhysicsSnapshot, RobotProject } from './robot-types';
import type { SimulationCommand, SimulationMessage } from './simulation-protocol';

export function useRobotSimulation(initialProject: RobotProject) {
  const workerRef = useRef<Worker | null>(null);
  const projectRef = useRef(initialProject);
  const [snapshot, setSnapshot] = useState<PhysicsSnapshot | null>(null);
  const [status, setStatus] = useState<'idle' | 'starting' | 'running' | 'paused' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [sessionActive, setSessionActive] = useState(false);
  projectRef.current = initialProject;

  useEffect(() => {
    const worker = new Worker(new URL('./robot-simulation.worker.ts', import.meta.url), { type: 'module', name: 'nexus-robot-rapier' });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<SimulationMessage>) => {
      const message = event.data;
      if (message.type === 'ready') setStatus((current) => current === 'starting' ? 'paused' : current);
      if (message.type === 'snapshot') {
        setSnapshot(message.snapshot);
        setStatus(message.snapshot.status === 'running' ? 'running' : 'paused');
        if (message.snapshot.message) setError(message.snapshot.message);
      }
      if (message.type === 'error') {
        setError(message.message);
        setStatus('error');
      }
    };
    worker.onerror = (event) => {
      setError(event.message || 'Le worker Rapier a été interrompu.');
      setStatus('error');
    };
    worker.postMessage({ type: 'init', project: projectRef.current } satisfies SimulationCommand);
    return () => {
      worker.postMessage({ type: 'dispose' } satisfies SimulationCommand);
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    const worker = workerRef.current;
    if (!worker) return;
    setError(null);
    setSessionActive(true);
    setStatus('starting');
    worker.postMessage({ type: 'reset', project: projectRef.current } satisfies SimulationCommand);
    worker.postMessage({ type: 'run' } satisfies SimulationCommand);
  }, []);

  const pause = useCallback(() => {
    workerRef.current?.postMessage({ type: 'pause' } satisfies SimulationCommand);
    setStatus('paused');
  }, []);

  const reset = useCallback((project?: RobotProject) => {
    workerRef.current?.postMessage({ type: 'reset', project: project ?? projectRef.current } satisfies SimulationCommand);
    setSnapshot(null);
    setError(null);
    setSessionActive(false);
    setStatus('paused');
  }, []);
  const step = useCallback((steps = 1) => {
    const worker = workerRef.current;
    if (!worker) return;
    setError(null);
    setSessionActive(true);
    setStatus('paused');
    worker.postMessage({ type: 'step', steps, project: projectRef.current } satisfies SimulationCommand);
  }, []);

  return { snapshot: sessionActive ? snapshot : null, status, error, start, pause, reset, step };
}
