import { describe, expect, it } from 'vitest';
import { executeCommand } from '../src/lib/command-handler';
import { useDocumentStore } from '../src/store/document-store';
import { useUiStore } from '../src/store/ui-store';
import { resetDocument } from './test-utils';

describe('registre de commandes CLI', () => {
  it('crée une ligne à partir de coordonnées explicites', () => {
    resetDocument();
    const outcome = executeCommand('L 0,0 10,0');
    expect(outcome.status).toBe('ok');
    const document = useDocumentStore.getState().document;
    expect(document.entities).toHaveLength(1);
    expect(document.entities[0]?.kind).toBe('line');
  });

  it('ouvre l’Atelier IA sans simuler une génération', () => {
    resetDocument();
    useUiStore.getState().clearEngineeringNavigation();
    const outcome = executeCommand('GEN3D');
    expect(outcome.status).toBe('ok');
    expect(outcome.message).toContain('HITL');
    expect(useUiStore.getState().engineeringNavigation?.domain).toBe('cad3d');
    expect(useDocumentStore.getState().document.entities).toHaveLength(0);
  });

  it('copie la sélection avec de nouveaux identifiants', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    const original = useDocumentStore.getState().document.entities[0];
    useDocumentStore.getState().select([original!.id]);
    const outcome = executeCommand('COPY 5 0');
    const document = useDocumentStore.getState().document;
    expect(outcome.status).toBe('ok');
    expect(document.entities).toHaveLength(2);
    expect(document.entities[1]?.id).not.toBe(original!.id);
  });

  it('propose des suggestions pour une commande inconnue', () => {
    resetDocument();
    const outcome = executeCommand('LIN');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('LINE');
  });
});
