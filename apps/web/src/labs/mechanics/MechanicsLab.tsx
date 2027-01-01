import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link } from '@tanstack/react-router';
import { Activity, Download, FileJson, Play, RotateCcw, Sparkles } from '@nexus-cad/icons';
import { PlatformShell } from '../../components/PlatformShell';
import { useUiStore } from '../../store/ui-store';
import './mechanics.css';
import { applyMechanicsPatch, type MechanicalPresetType, type MechanicsPatch, type MechanicalSceneIR } from './schema';
import { createMechanicsPreset, MECHANICS_PRESETS } from './presets';
import { simulateScene, sampleAtTime } from './engine/models/index';
import { buildSymbolicReport, reportToLatex, reportToMarkdown } from './engine/symbolicReport';
import type { MonteCarloResult } from './engine/monteCarlo';
import type { MonteCarloWorkerResponse } from './engine/monteCarlo.worker';
import { Scene2D, type MechanicsVectorVisibility } from './Scene2D';
import { MechanicsCharts } from './MechanicsCharts';
import { BuilderPanel } from './BuilderPanel';
import { FormalAnalysis } from './FormalAnalysis';
import { ProbabilityPanel } from './ProbabilityPanel';
import { MechanicsChat } from './MechanicsChat';
import { ResizeHandle } from './Controls';

const MechanicsViewport3D = lazy(() => import('./MechanicsViewport3D').then((module) => ({ default: module.MechanicsViewport3D })));

const INITIAL_VISIBILITY: MechanicsVectorVisibility = { P: true, RN: true, f: true, T: true, v: true, a: true, axes: true, external: true };

function download(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function MechanicsLab() {
  const [scene, setScene] = useState<MechanicalSceneIR>(() => createMechanicsPreset('inclined_plane'));
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [mode, setMode] = useState<'deterministic' | 'montecarlo'>('deterministic');
  const globalTheme = useUiStore((state) => state.theme);
  const setGlobalTheme = useUiStore((state) => state.setTheme);
  const mechanicsTheme = globalTheme === 'blueprint' || globalTheme === 'cathedral' ? 'cathedral' : 'studio';
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [analysisTime, setAnalysisTime] = useState(0);
  const [visibility, setVisibility] = useState<MechanicsVectorVisibility>(INITIAL_VISIBILITY);
  const [leftWidth, setLeftWidth] = useState(290);
  const [rightWidth, setRightWidth] = useState(370);
  const [rightTab, setRightTab] = useState<'formal' | 'probability' | 'chat'>('formal');
  const [monteCarlo, setMonteCarlo] = useState<MonteCarloResult | null>(null);
  const [mcPending, setMcPending] = useState(false);
  const [mcError, setMcError] = useState<string | null>(null);
  const [seed, setSeed] = useState(1729);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const currentTimeRef = useRef(0);
  const workerRef = useRef<Worker | null>(null);
  const requestRef = useRef(0);
  const svgRef = useRef<SVGSVGElement>(null);

  const simulation = useMemo(() => simulateScene(scene), [scene]);
  const currentSample = useMemo(() => sampleAtTime(simulation, currentTime), [simulation, currentTime]);
  const reportSample = useMemo(() => sampleAtTime(simulation, analysisTime), [simulation, analysisTime]);
  const report = useMemo(() => buildSymbolicReport(scene, reportSample), [scene, reportSample]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
    const rounded = Math.round(currentTime * 4) / 4;
    setAnalysisTime((previous) => previous === rounded ? previous : rounded);
  }, [currentTime]);

  useEffect(() => {
    requestRef.current += 1;
    currentTimeRef.current = 0;
    setCurrentTime(0);
    setAnalysisTime(0);
    setPlaying(false);
    setMonteCarlo(null);
    setMcPending(false);
    setMcError(null);
    setSceneError(null);
  }, [scene]);

  useEffect(() => {
    const worker = new Worker(new URL('./engine/monteCarlo.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<MonteCarloWorkerResponse>) => {
      const message = event.data;
      if (message.requestId !== requestRef.current) return;
      if (message.type === 'result') {
        setMonteCarlo(message.result);
        setMcError(null);
      } else {
        setMcError(message.message);
      }
      setMcPending(false);
    };
    worker.onerror = (event) => {
      if (event.message) setMcError(event.message);
      setMcPending(false);
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const runMonteCarlo = useCallback(() => {
    const worker = workerRef.current;
    if (!worker) {
      setMcError('Le worker Monte Carlo n’est pas initialisé.');
      return;
    }
    const requestId = ++requestRef.current;
    setMcPending(true);
    setMcError(null);
    worker.postMessage({ type: 'run', scene, runs: scene.simulationConfig.monteCarloRuns, seed, requestId });
  }, [scene, seed]);

  useEffect(() => {
    if (mode !== 'montecarlo' || monteCarlo || mcPending || mcError) return;
    const timer = window.setTimeout(runMonteCarlo, 0);
    return () => window.clearTimeout(timer);
  }, [mode, monteCarlo, mcPending, mcError, runMonteCarlo]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      const delta = Math.min(0.1, (now - previous) / 1000);
      previous = now;
      const next = Math.min(simulation.durationS, currentTimeRef.current + delta * speed);
      currentTimeRef.current = next;
      setCurrentTime(next);
      if (next >= simulation.durationS) {
        setPlaying(false);
        return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed, simulation.durationS]);

  const changeScene = useCallback((next: MechanicalSceneIR) => setScene(next), []);
  const seek = useCallback((time: number) => {
    const next = clamp(time, 0, simulation.durationS);
    currentTimeRef.current = next;
    setCurrentTime(next);
  }, [simulation.durationS]);
  const reset = useCallback(() => {
    setPlaying(false);
    seek(0);
  }, [seek]);
  const applyPatch = useCallback((patch: MechanicsPatch): boolean => {
    try {
      setScene(applyMechanicsPatch(scene, patch));
      setSceneError(null);
      return true;
    } catch (error) {
      setSceneError(error instanceof Error ? error.message : 'Patch refusé.');
      return false;
    }
  }, [scene]);

  const exportSvg = () => {
    const svg = svgRef.current;
    if (!svg) {
      setSceneError('La source SVG 2D n’est pas encore montée. Revenez en vue 2D puis exportez.');
      return;
    }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const computed = getComputedStyle(svg);
    const variables = ['--surface-canvas', '--surface-panel', '--surface-input', '--mechanics-grid', '--mechanics-body', '--text-primary', '--text-secondary', '--text-muted', '--text-faint', '--accent', '--warning', '--danger', '--success'];
    clone.style.cssText = variables.map((name) => `${name}:${computed.getPropertyValue(name).trim()};`).join('');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.mechanics-canvas-bg{fill:var(--surface-canvas)}';
    clone.prepend(style);
    download(new XMLSerializer().serializeToString(clone), 'image/svg+xml;charset=utf-8', 'mechanics-schema.svg');
  };
  const exportReport = () => download(reportToMarkdown(report), 'text/markdown;charset=utf-8', 'mechanics-report.md');
  const exportLatexReport = () => download(reportToLatex(report), 'application/x-latex;charset=utf-8', 'mechanics-report.tex');
  const workspaceStyle = {
    '--mechanics-left-width': `${leftWidth}px`,
    '--mechanics-right-width': `${rightWidth}px`,
  } as CSSProperties;

  return <PlatformShell active="mechanics" className="mechanics-shell"><div className="mechanics-lab" data-mechanics-theme={mechanicsTheme}>
    <header className="mechanics-topbar">
      <div className="mechanics-title"><p className="eyebrow"><Activity size={13} /> STUDIO DE MÉCANIQUE CLASSIQUE</p><h1>Mécanique Lab</h1><span>Oscillateurs · montages · résolution IA</span></div>
      <label className="mechanics-preset-select"><span>Montage</span><select aria-label="Sélecteur de montage" value={scene.presetType} onChange={(event) => changeScene(createMechanicsPreset(event.target.value as MechanicalPresetType))}>{MECHANICS_PRESETS.map((preset) => <option key={preset.type} value={preset.type}>{preset.label}</option>)}</select></label>
      <div className="mechanics-view-toggle" aria-label="Vue du schéma"><button type="button" aria-pressed={view === '2d'} onClick={() => setView('2d')}>Vue 2D</button><button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>Vue 3D</button></div>
      <div className="mechanics-mode-toggle" aria-label="Mode de simulation"><button type="button" aria-pressed={mode === 'deterministic'} onClick={() => setMode('deterministic')}>Déterministe</button><button type="button" aria-pressed={mode === 'montecarlo'} onClick={() => { setMode('montecarlo'); setRightTab('probability'); }}>Probabiliste</button></div>
      <div className="mechanics-theme-toggle" aria-label="Thème du laboratoire"><button type="button" aria-pressed={mechanicsTheme === 'studio'} onClick={() => setGlobalTheme('studio')}>Studio</button><button type="button" aria-pressed={mechanicsTheme === 'cathedral'} onClick={() => setGlobalTheme('cathedral')}>Cathédrale</button></div>
      <Link to="/robotics" className="mechanics-back-link">Doom Solutions</Link>
    </header>

    <section className="mechanics-transport" aria-label="Lecture de la simulation">
      <button type="button" className="mechanics-play" onClick={() => {
        if (!playing && currentTime >= simulation.durationS) seek(0);
        setPlaying((value) => !value);
      }}><Play size={14} />{playing ? 'Pause' : 'Play'}</button>
      <button type="button" onClick={reset}><RotateCcw size={14} />Reset</button>
      <label>Vitesse<select aria-label="Vitesse de lecture" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>{[0.25, 0.5, 1, 2, 4].map((value) => <option key={value} value={value}>{value}×</option>)}</select></label>
      <input aria-label="Curseur de temps" type="range" min={0} max={simulation.durationS} step={0.01} value={currentTime} onChange={(event) => { setPlaying(false); seek(event.target.valueAsNumber); }} />
      <output>{currentTime.toFixed(2)} / {simulation.durationS.toFixed(2)} s</output>
      <details className="mechanics-export"><summary><Download size={14} />Exporter</summary><div><button type="button" onClick={() => download(JSON.stringify(scene, null, 2), 'application/json', 'mechanics-scene.json')}><FileJson size={13} />JSON du montage</button><button type="button" onClick={exportSvg}>Image SVG du schéma</button><button type="button" onClick={exportReport}>Rapport Markdown</button><button type="button" onClick={exportLatexReport}>Rapport LaTeX</button></div></details>
    </section>

    {sceneError ? <div className="mechanics-error mechanics-scene-error" role="alert"><span>{sceneError}</span><button type="button" onClick={() => setSceneError(null)}>Fermer</button></div> : null}

    <div className="mechanics-workspace" style={workspaceStyle}>
      <BuilderPanel scene={scene} onSceneChange={changeScene} onError={setSceneError} visibility={visibility} onVisibilityChange={setVisibility} />
      <ResizeHandle label="Redimensionner le builder" onResize={(delta) => setLeftWidth((width) => clamp(width + delta, 240, 430))} />
      <main className="mechanics-center">
        <div className="mechanics-viewport">
          {view === '2d' ? <Scene2D ref={svgRef} scene={scene} sample={currentSample} simulation={simulation} visibility={visibility} /> : <>
            <Suspense fallback={<div className="mechanics-view-loading">Chargement de la vue 3D…</div>}><MechanicsViewport3D scene={scene} sample={currentSample} simulation={simulation} /></Suspense>
            <div className="mechanics-svg-export-source" aria-hidden="true"><Scene2D ref={svgRef} scene={scene} sample={currentSample} simulation={simulation} visibility={visibility} /></div>
          </>}
          <div className="mechanics-view-status"><span>t = {currentSample.t.toFixed(3)} s</span><span>{currentSample.primary.label} = {currentSample.primary.value.toFixed(3)} {currentSample.primary.unit}</span><span>v = {currentSample.primary.velocity.toFixed(3)}</span><span>a = {currentSample.primary.acceleration.toFixed(3)}</span><strong className={currentSample.sliding ? 'is-warning' : 'is-success'}>{currentSample.sliding ? 'Glissement' : 'Équilibre / repos'}</strong></div>
        </div>
        <MechanicsCharts result={simulation} monteCarlo={mode === 'montecarlo' ? monteCarlo : null} currentTime={currentTime} sample={currentSample} onSeek={seek} />
      </main>
      <ResizeHandle label="Redimensionner l’analyse" onResize={(delta) => setRightWidth((width) => clamp(width - delta, 300, 540))} />
      <aside className="mechanics-analysis" aria-label="Analyse et copilote">
        <div className="mechanics-panel-tabs" role="tablist" aria-label="Analyses du montage"><button role="tab" aria-selected={rightTab === 'formal'} onClick={() => setRightTab('formal')}>Analyse formelle</button><button role="tab" aria-selected={rightTab === 'probability'} onClick={() => setRightTab('probability')}>Probabilités</button><button role="tab" aria-selected={rightTab === 'chat'} onClick={() => setRightTab('chat')}><Sparkles size={12} /> Chat IA</button></div>
        <div className="mechanics-analysis-scroll">
          {rightTab === 'formal' ? <FormalAnalysis scene={scene} sample={currentSample} report={report} simulation={simulation} onExportReport={exportReport} onExportLatex={exportLatexReport} /> : null}
          {rightTab === 'probability' ? <ProbabilityPanel scene={scene} result={monteCarlo} pending={mcPending} error={mcError} seed={seed} onSeedChange={setSeed} onRun={runMonteCarlo} /> : null}
          {rightTab === 'chat' ? <MechanicsChat scene={scene} sample={currentSample} onApplyPatch={applyPatch} /> : null}
        </div>
      </aside>
    </div>
  </div></PlatformShell>;
}
