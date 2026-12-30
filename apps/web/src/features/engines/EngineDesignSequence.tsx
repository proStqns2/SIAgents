import { Box, CheckCircle2, Monitor, Sparkles } from '@nexus-cad/icons';

const designStages = [
  {
    number: '01',
    label: 'CONCEVOIR',
    title: 'Dessiner la géométrie',
    copy: 'Un blueprint texte devient une structure 3D paramétrique.',
    icon: Sparkles,
  },
  {
    number: '02',
    label: 'CONSTRUIRE',
    title: 'Générer le maillage',
    copy: 'Après votre validation, JSCAD produit la géométrie et les exports.',
    icon: Box,
  },
  {
    number: '03',
    label: 'INTÉGRER',
    title: 'Rejoindre les moteurs',
    copy: 'Blender Web, Godot HTML5/WASM ou Unreal Pixel Streaming.',
    icon: Monitor,
  },
] as const;

/**
 * Une visualisation éditoriale du parcours Engines. Elle ne simule pas un
 * runtime : les exports et les moteurs restent ceux des ateliers réels.
 */
export function EngineDesignSequence() {
  return <section className="engine-design-sequence" aria-labelledby="engine-design-title">
    <div className="engine-design-heading">
      <div><p className="eyebrow">PIPELINE / VISUEL 3D</p><h2 id="engine-design-title">De l’esquisse au moteur.</h2></div>
      <span><span className="live-dot" /> ANIMATION CONCEPTUELLE · EXÉCUTION DANS LES ATELIERS</span>
    </div>
    <div className="engine-design-layout">
      <div className="engine-design-viewport">
        <img src="/engines/engine-gear-viewport.webp" width="500" height="412" alt="Viewport 3D filaire avec des engrenages et leurs axes de référence" fetchPriority="high" />
        <div className="engine-design-viewport-grid" aria-hidden="true" />
        <div className="engine-design-orbit" aria-hidden="true"><span /><span /></div>
        <div className="engine-design-scan" aria-hidden="true" />
        <div className="engine-design-viewport-top"><span><span className="live-dot" /> WIREFRAME / ACTIVE ENGINE</span><span>3D · 01</span></div>
        <div className="engine-design-viewport-bottom"><span>GEOMETRY / GEARS</span><span>JSCAD → MESH → EXPORT</span></div>
      </div>
      <div className="engine-design-stages">
        <div className="engine-design-stages-heading"><span>PARCOURS AUTOMATIQUE</span><span>03 ÉTAPES</span></div>
        <ol>{designStages.map(({ number, label, title, copy, icon: Icon }) => <li key={number}>
          <span className="engine-design-stage-number">{number}</span>
          <span className="engine-design-stage-icon"><Icon size={17} aria-hidden="true" /></span>
          <div><small>{label}</small><strong>{title}</strong><p>{copy}</p></div>
        </li>)}</ol>
        <p className="engine-design-note"><CheckCircle2 size={13} aria-hidden="true" /> Le blueprint reste soumis à votre validation avant tout export.</p>
      </div>
    </div>
  </section>;
}
