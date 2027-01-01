import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { MechParameter, MechParameterValue, MechProvider, MechRequest } from '@nexus-cad/unified-kernel';
import { MechChatPanel, type MechChatMessage } from './MechChatPanel';
import { MechParametersPanel, type MechMetrics } from './MechParametersPanel';
import { MechProposalPanel } from './MechProposalPanel';
import { MechExportPanel } from './MechExportPanel';
import { MECH_PRESETS, type MechPreset } from './presets';
import { parseScadParameters } from './scad-parser';
import { cancelOpenScadCompiles, compileScad, MechCompileError } from './compiler';
import { exportMechDxf, exportMechScad, exportMechStl } from './exports';
import { requestMechGeneration } from './mech-api';
import { requestCadamGeneration } from './cadam-api';
import { resolveMechMaterial, type MechMaterialId } from './materials';
import type { MechReferenceImage } from './image';
import type { MechGeometry } from './geometry';
import './mech-agent.css';
import './cadam.css';

const MechViewport = lazy(() => import('./MechViewport').then((module) => ({ default: module.MechViewport })));
// Keep account, router and sync modules out of the standalone CADAM entry.
// The historical MechAgent route loads this shell only when it is rendered.
const PlatformShell = lazy(() => import('../../components/PlatformShell').then((module) => ({ default: module.PlatformShell })));

type RightTab = 'parameters' | 'code' | 'export';
type CenterMode = '3d' | 'code';
type CompileQuality = 'preview' | 'export';

function defaultsFor(parameters: MechParameter[]): Record<string, MechParameterValue> {
  return Object.fromEntries(parameters.map((parameter) => [parameter.name, parameter.value]));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Erreur inattendue.';
}

function colorTuple(value: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (!match) return [0.72, 0.76, 0.8];
  const hex = match[1]!;
  return [0, 2, 4].map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255) as [number, number, number];
}

export function MechAgentPage({ cadam = false }: { cadam?: boolean } = {}) {
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState('');
  const [parameters, setParameters] = useState<MechParameter[]>([]);
  const [values, setValues] = useState<Record<string, MechParameterValue>>({});
  const [title, setTitle] = useState('Nouveau modèle');
  const [summary, setSummary] = useState(cadam
    ? 'Décrivez votre objet en français ou en anglais : Adam.new génère le code OpenSCAD, puis le compile dans votre navigateur.'
    : 'Décrivez une pièce ou choisissez un preset réel.');
  const [materialId, setMaterialId] = useState<MechMaterialId>('aluminium-6061-t6');
  const [messages, setMessages] = useState<MechChatMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [provider, setProvider] = useState<MechProvider>('auto');
  const [image, setImage] = useState<MechReferenceImage | null>(null);
  const [imageName, setImageName] = useState('');
  const [proposal, setProposal] = useState<import('@nexus-cad/unified-kernel').MechGenerationResult | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [rightTab, setRightTab] = useState<RightTab>('parameters');
  const [centerMode, setCenterMode] = useState<CenterMode>('3d');
  const [geometry, setGeometry] = useState<MechGeometry | null>(null);
  const [metrics, setMetrics] = useState<MechMetrics | null>(null);
  const [compileError, setCompileError] = useState<Error | null>(null);
  const [compileLogs, setCompileLogs] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isCompiling, setIsCompiling] = useState(false);
  const [progress, setProgress] = useState('');
  const [requestedQuality, setRequestedQuality] = useState<CompileQuality>('preview');
  const [wireframe, setWireframe] = useState(false);
  const [clipping, setClipping] = useState(false);
  const [grid, setGrid] = useState(true);
  const [shadows, setShadows] = useState(true);
  const [resetCameraKey, setResetCameraKey] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [actionError, setActionError] = useState('');
  const compileSequence = useRef(0);
  const geometryRef = useRef<MechGeometry | null>(null);
  const repairAttempts = useRef(new Set<string>());
  const material = resolveMechMaterial(materialId);

  const loadModel = useCallback((
    nextCode: string,
    nextParameters?: MechParameter[],
    nextValues?: Record<string, MechParameterValue>,
    nextTitle?: string,
    nextSummary?: string,
    nextMaterial?: string,
  ) => {
    const parsed = nextParameters ?? parseScadParameters(nextCode);
    const mergedValues = Object.fromEntries(parsed.map((parameter) => [parameter.name, nextValues?.[parameter.name] ?? parameter.value]));
    setCode(nextCode);
    setDraft(nextCode);
    setParameters(parsed);
    setValues(mergedValues);
    if (nextTitle) setTitle(nextTitle);
    if (nextSummary) setSummary(nextSummary);
    if (nextMaterial) setMaterialId(resolveMechMaterial(nextMaterial).id);
    setProposal(null);
    setInspecting(false);
    setCompileError(null);
    setActionError('');
    setRequestedQuality('preview');
  }, []);

  const selectPreset = useCallback((preset: MechPreset) => {
    loadModel(preset.code, undefined, undefined, preset.title, preset.description, preset.materialDefault);
    setRightTab('parameters');
  }, [loadModel]);

  const performGeneration = useCallback(async (request: MechRequest, isRepair = false) => {
    setGenerating(true);
    setRepairing(isRepair);
    setActionError('');
    try {
      const result = cadam ? await requestCadamGeneration(request) : await requestMechGeneration(request);
      if (cadam) {
        // Adam.new shows the artifact immediately and compiles it in the
        // browser. MechAgent keeps its explicit Accept/Reject step instead.
        loadModel(result.scadCode, result.parameters, undefined, result.title, result.summaryFr);
        setRightTab('parameters');
        setMessages((current) => [...current, { role: 'assistant', content: `${result.title} — ${result.providerUsed}/${result.modelUsed}. Aperçu OpenSCAD local.` }]);
      } else {
        setProposal(result);
        setInspecting(true);
        setDraft(result.scadCode);
        setRightTab('code');
        setMessages((current) => [...current, { role: 'assistant', content: `${result.title} — proposition ${result.providerUsed}/${result.modelUsed}, en attente de validation.` }]);
      }
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setGenerating(false);
      setRepairing(false);
    }
  }, [cadam, loadModel]);

  const sendChat = useCallback(() => {
    if (generating || repairing || !prompt.trim()) return;
    const request: MechRequest = {
      prompt: prompt.trim(),
      provider,
      history: messages,
      ...(code ? { currentScadCode: code } : {}),
      ...(Object.keys(values).length ? { parameterValues: values } : {}),
      ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
    };
    setMessages((current) => [...current, { role: 'user', content: prompt.trim() }]);
    setPrompt('');
    void performGeneration(request);
  }, [code, generating, image, messages, performGeneration, prompt, provider, repairing, values]);

  const autoRepair = useCallback((error: Error) => {
    if (!code) return;
    const compileError = error instanceof MechCompileError ? error : null;
    if (!compileError || !['OPENSCAD_ERROR', 'EMPTY_MESH', 'INVALID_STL'].includes(compileError.code)) return;
    const key = `${code}\n${compileError.code}\n${compileError.message}\n${compileError.line ?? ''}:${compileError.column ?? ''}`;
    if (repairAttempts.current.has(key)) return;
    repairAttempts.current.add(key);
    const location = compileError.line ? ` ligne ${compileError.line}${compileError.column ? `, colonne ${compileError.column}` : ''}` : '';
    const request: MechRequest = {
      prompt: 'Corrige uniquement la proposition OpenSCAD à partir de l’erreur exacte. Conserve les dimensions et les valeurs courantes sauf si la correction l’exige.',
      provider,
      currentScadCode: code,
      parameterValues: values,
      repairError: `${compileError.message}${location}\n${compileError.logs.slice(-8).join('\n')}`,
      repairPreviousCode: code,
      ...(image ? { imageBase64: image.imageBase64, imageMimeType: image.imageMimeType } : {}),
    };
    void performGeneration(request, true);
  }, [code, image, performGeneration, provider, values]);

  const compileActive = useCallback(async (quality: CompileQuality) => {
    if (!code) return;
    const sequence = ++compileSequence.current;
    setIsCompiling(true);
    setCompileError(null);
    setProgress('Compilation OpenSCAD…');
    try {
      const result = await compileScad(code, values, {
        parameters,
        quality,
        onProgress: setProgress,
      });
      const { stlToMechGeometry } = await import('./geometry');
      const nextGeometry = stlToMechGeometry(result.stlBuffer, result.faceColors, colorTuple(material.color));
      if (sequence !== compileSequence.current) {
        nextGeometry.geometry.dispose();
        return;
      }
      const previous = geometryRef.current;
      geometryRef.current = nextGeometry;
      setGeometry(nextGeometry);
      if (previous && previous !== nextGeometry) previous.geometry.dispose();
      setMetrics({
        triangleCount: result.triangleCount,
        boundingBoxMm: result.boundingBoxMm,
        volumeMm3: nextGeometry.mesh.volumeMm3,
        durationMs: result.durationMs,
      });
      setWarnings(result.warnings);
      setCompileLogs(result.logs);
      setProgress('');
    } catch (error) {
      if (sequence !== compileSequence.current) return;
      const compileFailure = error instanceof Error ? error : new Error(errorText(error));
      if (compileFailure instanceof MechCompileError && ['SUPERSEDED', 'ABORTED'].includes(compileFailure.code)) return;
      setCompileError(compileFailure);
      setCompileLogs(compileFailure instanceof MechCompileError ? compileFailure.logs : []);
      setProgress('');
      autoRepair(compileFailure);
    } finally {
      if (sequence === compileSequence.current) setIsCompiling(false);
    }
  }, [autoRepair, code, material.color, parameters, values]);

  useEffect(() => {
    if (!code) {
      compileSequence.current += 1;
      cancelOpenScadCompiles();
      setGeometry(null);
      setMetrics(null);
      setIsCompiling(false);
      return;
    }
    const timer = window.setTimeout(() => { void compileActive(requestedQuality); }, 250);
    return () => window.clearTimeout(timer);
  }, [code, compileActive, requestedQuality]);

  useEffect(() => () => {
    compileSequence.current += 1;
    cancelOpenScadCompiles();
    geometryRef.current?.geometry.dispose();
  }, []);

  const acceptProposal = useCallback(() => {
    if (!proposal) return;
    loadModel(
      proposal.scadCode,
      proposal.parameters,
      defaultsFor(proposal.parameters),
      proposal.title,
      proposal.summaryFr,
      proposal.materialDefault,
    );
    setMessages((current) => [...current, { role: 'assistant', content: `Modèle « ${proposal.title} » accepté et recompilé.` }]);
  }, [loadModel, proposal]);

  const rejectProposal = useCallback(() => {
    setProposal(null);
    setInspecting(false);
    setDraft(code);
  }, [code]);

  const inspectProposal = useCallback(() => {
    if (!proposal) return;
    setInspecting(true);
    setDraft(proposal.scadCode);
    setRightTab('code');
  }, [proposal]);

  const updateParameter = useCallback((name: string, value: MechParameterValue) => {
    setRequestedQuality('preview');
    setValues((current) => ({ ...current, [name]: value }));
  }, []);

  const commitParameter = useCallback(() => setRequestedQuality('export'), []);
  const resetParameters = useCallback(() => {
    setRequestedQuality('preview');
    setValues(defaultsFor(parameters));
  }, [parameters]);

  const applyDraft = useCallback(() => {
    if (!draft.trim()) {
      setActionError('Le code .SCAD est vide.');
      return;
    }
    loadModel(draft);
    setRightTab('parameters');
  }, [draft, loadModel]);

  const runExport = useCallback(async (operation: () => void | Promise<void>) => {
    if (!code || exporting) return;
    setExporting(true);
    setActionError('');
    compileSequence.current += 1;
    setIsCompiling(false);
    setProgress('');
    try {
      await operation();
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setExporting(false);
    }
  }, [code, exporting]);

  const displayCode = inspecting && proposal ? proposal.scadCode : draft;
  const hasModel = Boolean(code);

  const page = (
      <div className="mech-page">
        <header className="mech-page-header">
          <div><span className="mech-eyebrow">{cadam ? 'CADAM / ADAM.NEW · TEXT TO CAD' : 'SI AGENTS / MECHANICAL WORKSPACE'}</span><h1>{cadam ? 'CADAM' : 'MechAgent'} <span>OpenSCAD WASM</span></h1><p>{summary}</p></div>
          <div className="mech-header-status"><span className={hasModel ? 'mech-status-dot is-ready' : 'mech-status-dot'} />{hasModel ? title : 'Modèle vierge'}<small>{isCompiling ? 'Compilation…' : hasModel ? `${metrics?.triangleCount.toLocaleString('fr-FR') ?? '—'} triangles` : 'Prêt'}</small></div>
        </header>
        {actionError ? <div className="mech-action-error" role="alert">{actionError}<button type="button" onClick={() => setActionError('')} aria-label="Fermer l’erreur">×</button></div> : null}
        <div className="mech-workspace">
          <MechChatPanel
            cadam={cadam}
            messages={messages}
            prompt={prompt}
            onPromptChange={setPrompt}
            onSend={sendChat}
            generating={generating || repairing}
            provider={provider}
            onProviderChange={setProvider}
            image={image}
            imageName={imageName}
            onImageChange={(value, name) => { setImage(value); setImageName(name); }}
            presets={MECH_PRESETS}
            onPreset={selectPreset}
          />
          <main className="mech-column mech-center" aria-label="Viewport OpenSCAD">
            <div className="mech-viewport-toolbar" aria-label="Outils du viewport">
              <button type="button" onClick={() => setResetCameraKey((key) => key + 1)}>Reset caméra</button>
              <button type="button" aria-pressed={wireframe} onClick={() => setWireframe((value) => !value)}>Fil de fer</button>
              <button type="button" aria-pressed={clipping} onClick={() => setClipping((value) => !value)}>Coupe</button>
              <button type="button" aria-pressed={grid} onClick={() => setGrid((value) => !value)}>Grille</button>
              <button type="button" aria-pressed={shadows} onClick={() => setShadows((value) => !value)}>Ombres</button>
              <label>Qualité<select value={requestedQuality} onChange={(event) => setRequestedQuality(event.target.value as CompileQuality)}><option value="preview">Aperçu $fn 24</option><option value="export">Fine $fn 128</option></select></label>
              <div className="mech-mode-toggle"><button type="button" aria-pressed={centerMode === '3d'} onClick={() => setCenterMode('3d')}>3D</button><button type="button" aria-pressed={centerMode === 'code'} onClick={() => setCenterMode('code')}>Code</button></div>
            </div>
            <div className="mech-viewport-wrap">
              {centerMode === '3d' ? <Suspense fallback={<div className="mech-viewport-loading">Chargement de MechAgent…</div>}><MechViewport geometry={geometry} material={material} wireframe={wireframe} clipping={clipping} grid={grid} shadows={shadows} resetCameraKey={resetCameraKey} /></Suspense> : <pre className="mech-center-code"><code>{displayCode || 'Aucun code .SCAD appliqué.'}</code></pre>}
              {isCompiling || progress ? <div className="mech-compiling" role="status">{progress || 'Compilation OpenSCAD…'}</div> : null}
              {compileError ? <div className="mech-compile-error" role="alert"><strong>OpenSCAD : {compileError.message}</strong>{compileError instanceof MechCompileError && compileError.line ? <span>Ligne {compileError.line}{compileError.column ? ` · colonne ${compileError.column}` : ''}</span> : null}<button type="button" onClick={() => autoRepair(compileError)} disabled={repairing}>Réparer avec IA</button>{compileLogs.length ? <details><summary>Logs OpenSCAD</summary><pre>{compileLogs.join('\n')}</pre></details> : null}</div> : null}
            </div>
            <div className="mech-center-status"><span>{warnings.length ? `${warnings.length} avertissement(s)` : 'Aucun avertissement OpenSCAD'}</span><span>{requestedQuality === 'export' ? 'Qualité fine' : 'Aperçu pendant les modifications'}</span></div>
          </main>
          <aside className="mech-column mech-right" aria-label="Paramètres, code et exports">
            {proposal ? <MechProposalPanel proposal={proposal} currentCode={code} onAccept={acceptProposal} onReject={rejectProposal} onInspect={inspectProposal} /> : null}
            <div className="mech-right-tabs" role="tablist" aria-label="Panneaux MechAgent">
              {([['parameters', 'Paramètres'], ['code', 'Code .SCAD'], ['export', 'Export']] as const).map(([id, label]) => <button type="button" role="tab" aria-selected={rightTab === id} key={id} onClick={() => setRightTab(id)}>{label}</button>)}
            </div>
            <div className="mech-right-content">
              {rightTab === 'parameters' ? <MechParametersPanel parameters={parameters} values={values} onChange={updateParameter} onCommit={commitParameter} onReset={resetParameters} materialId={materialId} onMaterialChange={setMaterialId} metrics={metrics} /> : null}
              {rightTab === 'code' ? <div className="mech-code-panel"><div className="mech-code-heading"><span>.SCAD</span><button type="button" className="mech-button mech-button-primary" onClick={applyDraft}>Appliquer le code</button></div><textarea aria-label="Code OpenSCAD" value={displayCode} onChange={(event) => { setDraft(event.target.value); setInspecting(false); setProposal(null); }} spellCheck={false} /><p>{draft !== code ? 'Brouillon non appliqué : le viewport conserve le dernier modèle validé.' : 'Le code appliqué est compilé localement.'}</p></div> : null}
              {rightTab === 'export' ? <MechExportPanel onStl={() => void runExport(() => exportMechStl(code, parameters, values, title))} onScad={() => void runExport(() => exportMechScad(code, parameters, values, title))} onDxf={() => void runExport(() => exportMechDxf(code, parameters, values, title))} exporting={exporting} hasModel={hasModel} /> : null}
            </div>
          </aside>
        </div>
        <details className="mech-limitations">
          <summary>Ce qui ne marche pas encore</summary>
          <ul>
            <li>{cadam ? 'Les appels réels aux quatre providers IA restent à valider avec vos clés ; les tests serveur utilisent des mocks.' : 'Les appels Gemini et Arena réels ne sont pas validés dans cet environnement ; les tests serveur utilisent des mocks.'}</li>
            <li>Une compilation OpenSCAD ne certifie ni l’imprimabilité, ni les tolérances, ni la résistance des filets et engrenages.</li>
            <li>Le DXF est une projection 2D et ne remplace pas un plan de fabrication coté.</li>
            <li>Le viewport 3D dépend de WebGL ; une erreur dédiée s’affiche si le navigateur le refuse.</li>
          </ul>
        </details>
      </div>
  );

  if (cadam) {
    return (
      <div className="mech-shell cadam-shell">
        <header className="cadam-shell-header">
          <strong>CADAM</strong><span>Adam.new · génération texte → OpenSCAD → 3D → exports</span>
          <small>Session locale · aucune authentification ni facturation</small>
        </header>
        {page}
      </div>
    );
  }

  return (
    <Suspense fallback={<div className="viewport-loading">Chargement de MechAgent…</div>}>
      <PlatformShell active="mech" className="mech-shell">{page}</PlatformShell>
    </Suspense>
  );
}
