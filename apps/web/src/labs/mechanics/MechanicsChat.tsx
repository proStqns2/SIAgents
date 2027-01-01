import { useState } from 'react';
import type { MechanicalSceneIR, MechanicsPatch } from './schema';
import type { MechanicsSample } from './engine/types';
import type { MechanicsReport } from './engine/symbolicReport';
import { buildSymbolicReport } from './engine/symbolicReport';
import { springConstraint } from './engine/models/shared';
import { requestMechanicsAsk } from './api';
import { summaryMetrics } from './metrics';
import { RichLatexText } from './Latex';

interface ChatEntry {
  role: 'user' | 'assistant';
  content: string;
  suggestedPatch?: MechanicsPatch;
  local?: boolean;
}

const QUICK_ACTIONS = [
  'Résoudre l’équa. diff. étape par étape',
  'Chercher l’inconnu',
  'Vérifier l’équilibre statique',
  'Faire le bilan énergétique',
  'Générer un QCM / exo corrigé',
] as const;

function reportAnswer(report: MechanicsReport, action: string): string {
  const ids = action.includes('équa') ? ['ode', 'regime', 'numerical']
    : action.includes('inconnu') ? ['static', 'ode', 'numerical']
      : action.includes('statique') ? ['static', 'forces']
        : action.includes('énerg') ? ['energy', 'numerical']
          : ['system', 'static', 'ode'];
  const sections = report.sections.filter((section) => ids.includes(section.id));
  return `Analyse rapide locale déterministe — ${action}. Ce n’est pas une réponse du modèle IA.\n\n${sections.map((section) => `$$${section.latex}$$`).join('\n\n')}`;
}

function exerciseAnswer(report: MechanicsReport): string {
  const scene = report.scene;
  const body = scene.bodies[0];
  if (!body) return 'Aucun solide à exploiter.';
  if (scene.presetType === 'inclined_plane') {
    const surface = scene.surfaces[0];
    const angle = surface?.angleDeg ?? 30;
    const mu = surface?.muStatic ?? 0;
    const conclusion = Math.tan(angle * Math.PI / 180) <= mu ? '\\text{équilibre}' : '\\text{glissement}';
    return `Exercice déterministe — Pour le plan incliné, quelle condition assure l’équilibre ?\n\n$$\\tan\\alpha\\leq\\mu_s$$\n\nAvec α=${angle}° et μs=${mu}, la conclusion est : $$\\tan(${angle}\\cdot\\pi/180)\\leq${mu}\\quad\\Rightarrow\\quad ${conclusion}$$`;
  }
  if (scene.presetType === 'spring_mass_damper') {
    return `Exercice déterministe — Exprimez l’allongement statique du ressort.\n\n$$x_{\\mathrm{eq}}=\\frac{mg}{k}$$\n\nApplication numérique avec les paramètres actuels : $$x_{\\mathrm{eq}}=\\frac{${body.massKg}\\times${scene.environment.gravity}}{${springConstraint(scene)?.k ?? 1}}\\ \\mathrm{m}$$`;
  }
  return `Exercice déterministe — À partir du bilan des forces, identifiez l’accélération du solide ${body.label}.\n\n$$m\\ddot{\\vec r}=\\vec P+\\vec F_{\\mathrm{ext}}+\\vec f$$\n\nLe rapport ci-joint donne les valeurs numériques du moteur RK4 ; aucune réponse inventée n’est ajoutée.`;
}

export function MechanicsChat({ scene, sample, onApplyPatch }: {
  scene: MechanicalSceneIR;
  sample: MechanicsSample;
  onApplyPatch: (patch: MechanicsPatch) => boolean;
}) {
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);

  const quickAction = (action: string) => {
    const report = buildSymbolicReport(scene, sample);
    const content = action.startsWith('Générer') ? exerciseAnswer(report) : reportAnswer(report, action);
    setMessages((current) => [...current.slice(-19), { role: 'user', content: action }, { role: 'assistant', content, local: true }]);
  };

  const send = async () => {
    const question = input.trim();
    if (!question || pending) return;
    const user: ChatEntry = { role: 'user', content: question };
    const next = [...messages, user].slice(-40);
    setMessages(next);
    setInput('');
    setPending(true);
    try {
      const result = await requestMechanicsAsk({
        question,
        sceneIR: scene,
        summaryMetrics: summaryMetrics(scene, sample),
        history: next.slice(0, -1).map((message) => ({ role: message.role, content: message.content })),
      });
      setMessages((current) => [...current.slice(-39), { role: 'assistant', content: result.answer, suggestedPatch: result.suggestedPatch }]);
    } catch (error) {
      setMessages((current) => [...current.slice(-39), { role: 'assistant', content: `IA serveur indisponible : ${error instanceof Error ? error.message : 'erreur inconnue'}. Le rapport déterministe des actions rapides reste disponible.` }]);
    } finally {
      setPending(false);
    }
  };

  return <div className="mechanics-chat-panel">
    <div className="mechanics-chat-explainer"><strong>Actions rapides · calcul local</strong><p>Les boutons ci-dessous utilisent le solveur déterministe. Les questions libres partent vers <code>POST /api/mechanics/ask</code> ; aucune clé n’est exposée au navigateur.</p></div>
    <div className="mechanics-quick-actions">{QUICK_ACTIONS.map((action) => <button type="button" key={action} onClick={() => quickAction(action)}>{action}</button>)}</div>
    <div className="mechanics-chat-log" role="log" aria-live="polite" aria-label="Copilote mécanique">
      {messages.length === 0 ? <p>Aucun message. Choisissez une action locale ou posez une question mécanique libre.</p> : messages.map((message, index) => <article key={index} className={`mechanics-chat-message mechanics-chat-${message.role}`}>
        <header><strong>{message.role === 'user' ? 'Vous' : message.local ? 'Solveur local' : 'Copilote IA'}</strong>{message.local ? <span>deterministe</span> : null}</header>
        <RichLatexText content={message.content} />
        {message.suggestedPatch ? <div className="mechanics-suggested-patch"><pre>{JSON.stringify(message.suggestedPatch, null, 2)}</pre><button type="button" onClick={() => {
          const applied = onApplyPatch(message.suggestedPatch!);
          setMessages((current) => [...current, { role: 'assistant', content: applied ? 'Patch validé et appliqué au montage. La simulation a été réinitialisée.' : 'Le patch a été refusé par le schéma ; la scène est inchangée.' }]);
        }}>Appliquer au montage</button></div> : null}
      </article>)}
    </div>
    <div className="mechanics-chat-composer"><textarea aria-label="Question mécanique libre" value={input} onChange={(event) => setInput(event.target.value)} placeholder="Ex. Pourquoi le solide reste-t-il en équilibre ? Exprime l’accélération…" rows={3} /><button type="button" onClick={() => void send()} disabled={pending || !input.trim()}>{pending ? 'Serveur IA…' : 'Envoyer à l’IA serveur'}</button></div>
  </div>;
}
