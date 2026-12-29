import { describe, expect, it } from 'vitest';
import { executeCommand } from '../src/lib/command-handler';
import { useDocumentStore } from '../src/store/document-store';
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

  it('marque les commandes IA non connectées comme Bientôt et rejected', () => {
    resetDocument();
    const outcome = executeCommand('GEN3D');
    expect(outcome.status).toBe('rejected');
    expect(outcome.message).toContain('Bientôt');
    expect(useDocumentStore.getState().document.entities).toHaveLength(0);
  });

  it('propose des suggestions pour une commande inconnue', () => {
    resetDocument();
    const outcome = executeCommand('LIN');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('LINE');
  });
});
