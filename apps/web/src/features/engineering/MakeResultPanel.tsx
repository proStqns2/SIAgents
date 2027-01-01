import { useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  CadBlueprintSchema,
  MakeResultObjectSchema,
  type MakeFlowGraph,
  type MakeGenerationResult,
  type MakeResult,
} from '@nexus-cad/unified-kernel';
import { CadViewport } from './CadViewport';
import { MermaidDiagram } from './MermaidDiagram';
import { Latex } from '../../labs/mechanics/Latex';

function objectResult(result: MakeResult) {
  const parsed = MakeResultObjectSchema.safeParse(result);
  return parsed.success ? parsed.data : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function jsonText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? '';
}

function warningText(value: unknown): string {
  if (typeof value === 'string') return value;
  const record = asRecord(value);
  if (!record) return jsonText(value);
  return [record.code, record.message ?? record.text].filter((part): part is string => typeof part === 'string').join(' · ');
}

function JsonSection({ title, value }: { title: string; value: unknown }) {
  return <section className="make-json-section"><h4>{title}</h4><pre>{jsonText(value)}</pre></section>;
}

function FormulasLatex({ formulas }: { formulas: string[] }) {
  return <section className="make-json-section"><h4>Formules LaTeX</h4><ul className="make-formulas">{formulas.map((formula, index) => <li key={`${formula}-${index}`}><Latex latex={formula} display /><code className="make-formula-source">{formula}</code></li>)}</ul></section>;
}

function Metrics({ metrics }: { metrics: Record<string, unknown> }) {
  const entries = Object.entries(metrics);
  if (!entries.length) return null;
  return <div className="make-metrics" aria-label="Métriques Make">{entries.map(([key, value]) => <span key={key}><small>{key}</small><strong>{jsonText(value)}</strong></span>)}</div>;
}

function RecordsTable({ rows }: { rows: unknown[] }) {
  const records = rows.map(asRecord);
  if (!records.every((row): row is Record<string, unknown> => row !== null) || records.length === 0) {
    return <pre>{jsonText(rows)}</pre>;
  }
  const columns = [...new Set(records.flatMap((row) => Object.keys(row)))];
  return <div className="table-scroll"><table className="make-table"><thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead><tbody>{records.map((row, index) => <tr key={index}>{columns.map((column) => <td key={column}><code>{jsonText(row[column])}</code></td>)}</tr>)}</tbody></table></div>;
}

function FlowCanvas({ graph }: { graph: MakeFlowGraph }) {
  const nodes: Node[] = graph.nodes.map((node, index) => {
    const data = asRecord(node.data);
    const label = node.label ?? node.name ?? (typeof data?.label === 'string' ? data.label : node.id);
    const kind = node.kind ?? node.type ?? (typeof data?.kind === 'string' ? data.kind : 'agent');
    return {
      id: node.id,
      position: node.position ?? { x: 40 + (index % 3) * 240, y: 40 + Math.floor(index / 3) * 140 },
      data: { ...(node.data ?? {}), label, kind },
    };
  });
  const edges: Edge[] = graph.edges.map((edge, index) => ({
    id: edge.id ?? `make-edge-${index}`,
    source: edge.source,
    target: edge.target,
    // Les handles Make ne correspondent pas aux handles par défaut des nœuds
    // non interactifs ; les omettre évite de perdre une arête valide.
    type: edge.type ?? 'smoothstep',
    label: edge.label ?? edge.relation,
  }));
  return <div className="make-flow-canvas" aria-label="Graphe Make React Flow"><ReactFlowProvider><ReactFlow nodes={nodes} edges={edges} fitView nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} deleteKeyCode={null}><Background /><Controls showInteractive={false} /></ReactFlow></ReactFlowProvider></div>;
}

function graphFromResult(result: ReturnType<typeof objectResult>): MakeFlowGraph | null {
  if (!result) return null;
  if (result.graph) return result.graph;
  if (result.nodes && result.edges) return { nodes: result.nodes, edges: result.edges };
  return null;
}

function CadExecution({ code, material, onError }: { code: string; material: unknown; onError: (message: string) => void }) {
  const [execute, setExecute] = useState(false);
  useEffect(() => setExecute(false), [code]);
  const blueprint = useMemo(() => {
    const candidate = asRecord(material);
    const albedo = candidate && typeof candidate.albedo === 'string' ? candidate.albedo : '#9aa4b2';
    const metalness = candidate && typeof candidate.metalness === 'number' ? candidate.metalness : 0.2;
    const roughness = candidate && typeof candidate.roughness === 'number' ? candidate.roughness : 0.5;
    const density = candidate && typeof candidate.density === 'number' ? candidate.density : 2700;
    try {
      return CadBlueprintSchema.parse({
        codeLang: 'jscad', sourceCode: code, parameters: [],
        material: { albedo, metalness, roughness, density },
      });
    } catch {
      return null;
    }
  }, [code, material]);
  if (!blueprint) return <p role="alert" className="inline-error">Le matériau ou le source ne peut pas être exécuté localement.</p>;
  return <div className="make-cad-execution"><p className="settings-muted">Exécution locale JSCAD/OpenJSCAD après validation explicite. Le document actif n’est pas modifié.</p><button type="button" className="button button-secondary" onClick={() => setExecute(true)} disabled={execute}>Valider et exécuter OpenJSCAD</button>{execute && <CadViewport blueprint={blueprint} onError={onError} />}</div>;
}

function DomainResult({ response, compact, onError }: { response: MakeGenerationResult; compact: boolean; onError: (message: string) => void }) {
  const result = response.result;
  const object = objectResult(result);
  const warnings = [
    ...response.warnings,
    ...(object?.warnings ?? []).map(warningText),
  ];
  const metrics = object?.metrics;
  const graph = graphFromResult(object);
  const summary = object?.summaryFr ?? object?.summary;
  const code = typeof result === 'string' ? result : object?.code ?? object?.sourceCode;
  const mermaid = typeof result === 'string' ? result : object?.diagramCode ?? object?.mermaid ?? object?.diagram;
  const openflowkit = object?.openflowkit ?? object?.flowkit;
  const multiSectionDomains = ['cad3d', 'mechanical', 'electronics', 'sysml', 'workflow'] as const;
  const hasMultiSections = multiSectionDomains.some((domain) => object?.[domain] !== undefined);

  return <div className={compact ? 'make-domain-result make-domain-compact' : 'make-domain-result'}>
    {!compact && <div className="make-result-heading"><div><p className="eyebrow">MAKE AGENTS · {response.domain}</p><h3>Résultat {response.engine}</h3></div><span className="status-badge status-success">{response.status ?? 'DONE'}</span></div>}
    {response.agentLogs.length > 0 && <section className="make-agent-logs" aria-label="Journaux de l’agent Make"><h4>Journaux de l’agent</h4><ol>{response.agentLogs.map((entry, index) => <li key={`${entry}-${index}`}><code>{entry}</code></li>)}</ol></section>}
    {metrics && <Metrics metrics={metrics} />}
    {summary && <p className="settings-muted make-summary">{summary}</p>}
    {response.domain === 'cad3d' && <>
      {code ? <><JsonSection title="Source OpenJSCAD" value={code} /><CadExecution code={code} material={object?.material} onError={onError} /></> : <p role="alert" className="inline-error">Le résultat CAO ne contient pas de source OpenJSCAD validée.</p>}
    </>}
    {(response.domain === 'mechanical' || response.domain === 'electronics') && <>
      {object?.bom && <section className="make-json-section"><h4>BOM</h4><RecordsTable rows={object.bom} /></section>}
      {object?.components && <section className="make-json-section"><h4>Composants</h4><RecordsTable rows={object.components} /></section>}
      {object?.connections && <section className="make-json-section"><h4>Connexions</h4><RecordsTable rows={object.connections} /></section>}
      {object?.formulas !== undefined && <JsonSection title="Formules" value={object.formulas} />}
      {object?.formulasLatex && <FormulasLatex formulas={object.formulasLatex} />}
      {!object?.bom && !object?.components && !object?.connections && object?.formulas === undefined && object?.formulasLatex === undefined && <JsonSection title="Résultat mécanique / électronique" value={result} />}
    </>}
    {response.domain === 'sysml' && <>
      {mermaid && <MermaidDiagram code={mermaid} />}
      {openflowkit !== undefined && <JsonSection title="OpenFlowKit" value={openflowkit} />}
      {graph && <FlowCanvas graph={graph} />}
      {!mermaid && openflowkit === undefined && !graph && <JsonSection title="Diagramme SysML" value={result} />}
    </>}
    {response.domain === 'workflow' && <>
      {graph ? <FlowCanvas graph={graph} /> : mermaid ? <MermaidDiagram code={mermaid} /> : <JsonSection title="Graphe Workflow" value={result} />}
      <Link to="/workflow" className="button button-secondary make-workflow-link">Ouvrir dans /workflow</Link>
    </>}
    {response.domain === 'multi' && <div className="make-multi-sections">{multiSectionDomains.map((domain) => {
      const value = object?.[domain];
      if (value === undefined) return null;
      return <MakeResultPanel key={domain} compact onError={onError} response={{ ...response, domain, result: value as MakeResult }} />;
    })}</div>}
    {response.domain === 'multi' && !hasMultiSections && <JsonSection title="Résultat multi-domaines" value={object ?? result} />}
    {warnings.length > 0 && <section className="make-warnings" aria-label="Avertissements Make"><h4>Avertissements</h4><ul>{warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></section>}
    {compact && <details><summary>JSON du résultat</summary><pre>{jsonText(result)}</pre></details>}
  </div>;
}

export function MakeResultPanel({ response, compact = false, onError = () => undefined }: { response: MakeGenerationResult; compact?: boolean; onError?: (message: string) => void }) {
  return <section className={compact ? 'make-result-panel make-result-compact' : 'make-result-panel'} data-testid="make-result">
    {!compact && <div className="make-result-meta"><span>Job <code>{response.jobId}</code></span><span>Durée <strong>{response.durationMs} ms</strong></span><span>Provider <strong>{response.provider}</strong></span>{response.status && <span>Statut <strong>{response.status}</strong></span>}{response.completedAt && <span>Terminé <strong>{response.completedAt}</strong></span>}</div>}
    <DomainResult response={response} compact={compact} onError={onError} />
  </section>;
}

