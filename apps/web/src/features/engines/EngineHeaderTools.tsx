import { useState } from 'react';
import { GitBranch, Settings2, Sparkles } from '@nexus-cad/icons';
import type { EngineeringBlueprint } from '@nexus-cad/unified-kernel';
import type { EngineDefinition } from './catalog';
import { EngineRepositoryModal } from './EngineRepositoryModal';
import { EngineRuntimeModal } from './EngineRuntimeModal';
import { HuggingFaceStudioModal } from './HuggingFaceStudioModal';

export function EngineHeaderTools({ engine, onHfValidated }: {
  engine: EngineDefinition;
  onHfValidated?: (blueprint: EngineeringBlueprint) => void;
}) {
  const [repositoryOpen, setRepositoryOpen] = useState(false);
  const [runtimeOpen, setRuntimeOpen] = useState(false);
  const [hfOpen, setHfOpen] = useState(false);

  return <>
    <div className="engine-header-tools" aria-label={`Outils ${engine.name}`}>
      <button type="button" className="engine-button engine-button-ghost" onClick={() => setRepositoryOpen(true)}><GitBranch size={13} />Sources</button>
      <button type="button" className="engine-button engine-button-ghost" onClick={() => setRuntimeOpen(true)}><Settings2 size={13} />Runtime</button>
      {engine.id === 'blender' && <button type="button" className="engine-button engine-button-secondary" onClick={() => setHfOpen(true)}><Sparkles size={13} />Texte → 3D</button>}
    </div>
    {repositoryOpen && <EngineRepositoryModal engine={engine} onClose={() => setRepositoryOpen(false)} />}
    {runtimeOpen && <EngineRuntimeModal engine={engine.id} onClose={() => setRuntimeOpen(false)} />}
    {hfOpen && <HuggingFaceStudioModal onClose={() => setHfOpen(false)} onValidated={onHfValidated} />}
  </>;
}
