import type { EngineeringBlueprint } from '@nexus-cad/unified-kernel';

export function EngineeringView({ blueprint }: { blueprint: EngineeringBlueprint }) {
  const sectionCount = [blueprint.cad3d, blueprint.mechanical, blueprint.electronics]
    .filter((section) => section !== undefined).length;
  return <div className="engineering-view">
    <div className="engineering-summary-grid">
      <div className="engineering-stat"><span>Domaine</span><strong>{blueprint.domain}</strong></div>
      <div className="engineering-stat"><span>Unités</span><strong>{blueprint.units}</strong></div>
      <div className="engineering-stat"><span>Sections</span><strong>{sectionCount}</strong></div>
      <div className="engineering-stat"><span>Contrat</span><strong>Zod v4</strong></div>
    </div>
    {blueprint.assumptions.length > 0 && <section><h3>Hypothèses déclarées</h3><ul>{blueprint.assumptions.map((assumption, index) => <li key={index}>{assumption}</li>)}</ul></section>}
    {blueprint.cad3d && <section><h3>Source JSCAD</h3><p>{blueprint.cad3d.parameters.length} paramètre(s) · matériau {blueprint.cad3d.material.albedo}</p><p className="muted">Le blueprint actif est exécuté par le worker JSCAD ; les exports sont calculés depuis son maillage.</p></section>}
    {blueprint.mechanical && <section><h3>Mécanique</h3><p>{blueprint.mechanical.solids.length} solide(s) · {blueprint.mechanical.links.length} liaison(s)</p><p className="muted">QR et SVD/Grübler disponibles ; boucles et validation ISO 3952 complète restent à développer.</p></section>}
    {blueprint.electronics && <section><h3>Électronique</h3><p>{blueprint.electronics.components.length} composant(s) · analyse {blueprint.electronics.analysisType}</p><p className="muted">MNA DC/AC et transitoire trapézoïdal disponibles ; D/OPAMP/SWITCH restent non supportés.</p></section>}
  </div>;
}
