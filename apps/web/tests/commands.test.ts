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

  it('renvoie une erreur explicite au lieu de lever une exception sans calque actif', () => {
    const document = resetDocument();
    useDocumentStore.setState({
      document: { ...document, activeLayerId: 'calque-introuvable' },
    });
    const outcome = executeCommand('L 0,0 10,0');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('Aucun calque actif');
    const interactiveOutcome = executeCommand('L');
    expect(interactiveOutcome.status).toBe('error');
    expect(interactiveOutcome.message).toContain('Aucun calque actif');
    expect(useDocumentStore.getState().document.entities).toHaveLength(0);
  });

  it('permet les commandes de vue même si aucun calque actif n’est résolu', () => {
    const document = resetDocument();
    const renderRequest = useUiStore.getState().renderRequest;
    useDocumentStore.setState({
      document: { ...document, activeLayerId: 'calque-introuvable' },
    });
    const outcome = executeCommand('REGEN');
    expect(outcome.status).toBe('ok');
    expect(useUiStore.getState().renderRequest).toBe(renderRequest + 1);
  });

  it('refuse explicitement un bloc introuvable sans annoncer une insertion', () => {
    resetDocument();
    const outcome = executeCommand('INSERT BLOC_ABSENT');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('introuvable');
    expect(useUiStore.getState().drawerMode).toBe('blocks');
  });

  it('refuse les arguments numériques invalides au lieu d’appliquer une valeur par défaut', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    const entity = useDocumentStore.getState().document.entities[0];
    useDocumentStore.getState().select([entity!.id]);
    const outcome = executeCommand('COPY invalide 0');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('numériques');
    expect(useDocumentStore.getState().document.entities).toHaveLength(1);
  });

  it('exécute OFFSET sur la sélection et crée une géométrie parallèle', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    const source = useDocumentStore.getState().document.entities[0];
    useDocumentStore.getState().select([source!.id]);
    const outcome = executeCommand('OFFSET 2');
    expect(outcome.status).toBe('ok');
    const entities = useDocumentStore.getState().document.entities;
    expect(entities).toHaveLength(2);
    expect(entities[1]).toMatchObject({ start: { x: 0, y: 2 }, end: { x: 10, y: 2 } });
  });

  it('exécute EXTEND entre deux lignes sélectionnées', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    executeCommand('L 15,-5 15,5');
    const [target, boundary] = useDocumentStore.getState().document.entities;
    useDocumentStore.getState().select([target!.id, boundary!.id]);
    const outcome = executeCommand('EXTEND');
    expect(outcome.status).toBe('ok');
    expect(useDocumentStore.getState().document.entities[0]).toMatchObject({ end: { x: 15, y: 0 } });
  });

  it('exécute FILLET et conserve un arc validé dans le document', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    executeCommand('L 0,0 0,10');
    const [first, second] = useDocumentStore.getState().document.entities;
    useDocumentStore.getState().select([first!.id, second!.id]);
    const outcome = executeCommand('FILLET 2');
    expect(outcome.status).toBe('ok');
    expect(useDocumentStore.getState().document.entities.some((entity) => entity.kind === 'arc')).toBe(true);
  });

  it('refuse un facteur d’échelle nul ou négatif avant de modifier la géométrie', () => {
    resetDocument();
    executeCommand('L 0,0 10,0');
    const entity = useDocumentStore.getState().document.entities[0];
    useDocumentStore.getState().select([entity!.id]);
    const outcome = executeCommand('SCALE 0');
    expect(outcome.status).toBe('error');
    expect(outcome.message).toContain('strictement positif');
    expect(useDocumentStore.getState().document.entities[0]).toEqual(entity);
  });
});
