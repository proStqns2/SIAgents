import { Link } from '@tanstack/react-router';
import { ArrowRight, ExternalLink, GitBranch } from '@nexus-cad/icons';
import {
  BLENDER_CLONE_COMMAND,
  BLENDER_SOURCE_BUILD_COMMAND,
  GODOT_BUILD_COMMAND,
  GODOT_CLONE_COMMAND,
  GODOT_DEMOS_CLONE_COMMAND,
  PIXEL_STREAMING_CLONE_COMMAND,
  PIXEL_STREAMING_START_COMMAND,
  type EngineDefinition,
} from './catalog';
import { CommandBlock, EngineSourceMeta } from './EngineChrome';
import { EngineModal } from './EngineModal';

const commands = {
  blender: [
    { label: 'Source officielle · clone shallow', command: BLENDER_CLONE_COMMAND },
    { label: 'Compilation native · externe au navigateur', command: BLENDER_SOURCE_BUILD_COMMAND },
  ],
  godot: [
    { label: 'Moteur Godot 4 · clone shallow', command: GODOT_CLONE_COMMAND },
    { label: 'Projets de démonstration officiels', command: GODOT_DEMOS_CLONE_COMMAND },
    { label: 'Compilation et export Web · Godot requis', command: GODOT_BUILD_COMMAND },
  ],
  unreal: [
    { label: 'Pixel Streaming public · MIT', command: PIXEL_STREAMING_CLONE_COMMAND },
    { label: 'Serveur de signalisation · à lancer ailleurs', command: PIXEL_STREAMING_START_COMMAND },
  ],
} as const;

export function EngineRepositoryModal({ engine, onClose }: { engine: EngineDefinition; onClose: () => void }) {
  return <EngineModal
    title={`${engine.name} · sources et licences`}
    eyebrow="REPOSITORIES OFFICIELS / TRANSPARENCE"
    description="Les liens et commandes ci-dessous ne lancent aucun clone natif. Les exemples NEXUS fournis sont des extraits sourcés, pas des binaires moteur."
    onClose={onClose}
    wide
  >
    <EngineSourceMeta engine={engine} />
    <div className="engine-repository-links">
      <a href={engine.repository} target="_blank" rel="noreferrer"><GitBranch size={15} /><span><strong>Dépôt principal</strong><small>{engine.repository.replace('https://github.com/', '')}</small></span><ExternalLink size={14} /></a>
      {engine.secondaryRepository && <a href={engine.secondaryRepository} target="_blank" rel="noreferrer"><GitBranch size={15} /><span><strong>Sources complémentaires</strong><small>{engine.secondaryRepository.replace('https://github.com/', '')}</small></span><ExternalLink size={14} /></a>}
      <a href={engine.licenseUrl} target="_blank" rel="noreferrer"><span><strong>Licence · {engine.license}</strong><small>Consulter le texte officiel</small></span><ExternalLink size={14} /></a>
    </div>
    <p className="engine-repository-note">{engine.sourceNote}</p>
    <div className="engine-repository-commands">{commands[engine.id].map((item) => <CommandBlock key={item.label} label={item.label} command={item.command} />)}</div>
    <div className="engine-modal-actions">
      <Link to={engine.route} className="engine-button engine-button-primary" onClick={onClose}>Ouvrir le workspace Projet <ArrowRight size={14} /></Link>
      <a className="engine-button engine-button-secondary" href={`/engines/${engine.id}/example.nexus-project.json`} download>Exporter l’exemple NEXUS</a>
    </div>
  </EngineModal>;
}
