import { MechanicalSceneSchema, type MechanicalSceneIR } from '../schema';
import type { MechanicsSample } from './types';
import { analyzeStatics, simulateScene } from './models/index';
import {
  atwoodGeometry,
  firstBody,
  inclinedForces,
  oscillatorParameters,
  pivotConstraint,
  pulleyConstraint,
  springConstraint,
} from './models/shared';

export interface MechanicsReportSection {
  id: string;
  title: string;
  latex: string;
  plainText: string;
}

export interface MechanicsReport {
  scene: MechanicalSceneIR;
  sections: MechanicsReportSection[];
}

function n(value: number, digits = 3): string {
  if (!Number.isFinite(value)) return value > 0 ? '\\infty' : '-\\infty';
  return value.toFixed(digits).replace(/\.?0+$/, '') || '0';
}

function vec(x: number, y: number): string {
  return `\\begin{pmatrix}${n(x)} \\\\ ${n(y)}\\end{pmatrix}`;
}

function section(id: string, title: string, latex: string, plainText: string): MechanicsReportSection {
  return { id, title, latex, plainText };
}

function systemSection(scene: MechanicalSceneIR): MechanicsReportSection {
  const labels = scene.bodies.map((body) => body.label).join(', ');
  const latex = `\\text{Système : }\\{${labels}\\}\\quad \\text{Référentiel : sol}\\quad \\text{Repère : }O\\vec{x},O\\vec{y}`;
  return section('system', 'Système, référentiel et repère', latex, `Système : ${labels}. Référentiel : sol. Repère : Ox, Oy. Unités SI.`);
}

function forcesSection(scene: MechanicalSceneIR): MechanicsReportSection {
  const body = firstBody(scene);
  const g = scene.environment.gravity;
  if (scene.presetType === 'inclined_plane') {
    const model = inclinedForces(scene);
    const alpha = model.angleRad;
    const latex = `\\vec P=m\\vec g=${vec(0, -model.weight)},\\quad \\vec R_N=mg\\cos\\alpha\\,\\vec n=${vec(model.normalVector[0] * model.normal, model.normalVector[1] * model.normal)},\\quad \\vec f=-\\operatorname{sgn}(\\dot x)\\mu_d mg\\cos\\alpha\\,\\vec t-\\gamma|\\dot x|\\dot x\\,\\vec t`;
    return section('forces', 'Bilan des forces', latex, `Poids ${n(model.weight)} N, réaction normale ${n(model.normal)} N, composante tangentielle ${n(model.tangentialGravity)} N. Angle ${n(alpha * 180 / Math.PI)} degrés ; traînée quadratique incluse.`);
  }
  if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const latex = `\\vec P=${vec(0, -body.massKg * g)},\\quad \\vec T_{\\mathrm{ressort}}=kx\\,\\vec e_y,\\quad \\vec f_{\\mathrm{amort}}=-c\\dot y\\,\\vec e_y-\\gamma|\\dot{\\vec r}|\\dot{\\vec r}`;
    return section('forces', 'Bilan des forces', latex, `Poids ${n(body.massKg * g)} N ; raideur ${n(spring?.k ?? 0)} N/m ; amortissement ${n(spring?.dampingC ?? 0)} N·s/m ; traînée quadratique incluse.`);
  }
  if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const length = pivot?.length ?? 1;
    const latex = `\\vec P=m\\vec g,\\quad \\vec T=-T\\,\\vec e_r,\\quad mL^2\\dot\\omega=-mgL\\sin\\theta-c\\dot\\theta`;
    return section('forces', 'Bilan des forces', latex, `Pendule de longueur ${n(length)} m ; poids, tension radiale et couple d’amortissement.`);
  }
  if (scene.presetType === 'atwood_pulley') {
    const pulley = pulleyConstraint(scene);
    const geometry = atwoodGeometry(scene);
    const m1 = geometry.left.massKg;
    const m2 = geometry.right.massKg;
    const latex = `\\vec P_1=m_1\\vec g,\\quad \\vec P_2=m_2\\vec g,\\quad \\vec T_1=T_1\\vec e_y,\\quad \\vec T_2=T_2\\vec e_y`;
    return section('forces', 'Bilan des forces', latex, `Masses ${n(m1)} kg et ${n(m2)} kg ; poulie de rayon ${n(geometry.radius)} m et inertie J=${n(pulley?.inertiaJ ?? 0)} kg·m².`);
  }
  const latex = `m\\ddot{\\vec r}=m\\vec g-\\gamma\\|\\dot{\\vec r}\\|\\dot{\\vec r}+\\vec F_{\\mathrm{ext}},\\quad \\vec P=${vec(0, -body.massKg * g)}`;
  return section('forces', 'Bilan des forces', latex, `Point matériel de masse ${n(body.massKg)} kg ; gravité, traînée quadratique et forces externes.`);
}

function staticSection(scene: MechanicalSceneIR): MechanicsReportSection {
  const analysis = analyzeStatics(scene);
  const body = firstBody(scene);
  if (scene.presetType === 'inclined_plane') {
    const alpha = scene.surfaces[0]?.angleDeg ?? 30;
    const mu = scene.surfaces[0]?.muStatic ?? 0;
    const latex = `\\text{Équilibre : }\\tan\\alpha\\leq\\mu_s\\quad\\Longleftrightarrow\\quad ${n(Math.tan(alpha * Math.PI / 180))}\\leq${n(mu)}\\quad\\Rightarrow\\quad \\boxed{${analysis.equilibrium ? '\\text{équilibre}' : '\\text{glissement}'}}`;
    return section('static', 'Étude statique et seuil de glissement', latex, `${analysis.equilibrium ? 'Équilibre statique' : 'Glissement'} : tan(α)=${n(Math.tan(alpha * Math.PI / 180))}, μs=${n(mu)}. Force tangentielle ${n(analysis.tangentialForce)} N, limite ${n(analysis.staticLimit)} N.`);
  }
  if (scene.presetType === 'spring_mass_damper') {
    const latex = `x_{\\mathrm{eq}}=\\frac{mg}{k}=${n(analysis.springEquilibrium ?? 0)}\\ \\mathrm{m}`;
    return section('static', 'Équilibre statique du ressort', latex, `Allongement statique x_eq=${n(analysis.springEquilibrium ?? 0)} m.`);
  }
  if (scene.presetType === 'pendulum') {
    const latex = `\\theta_{\\mathrm{eq}}=0,\\quad T_0=mg\\cos\\theta+mL\\dot\\theta^2`;
    return section('static', 'Équilibre statique du pendule', latex, 'Position d’équilibre stable : θ=0 (verticale descendante). La tension dépend de θ et de la vitesse angulaire.');
  }
  if (scene.presetType === 'atwood_pulley') {
    const geometry = atwoodGeometry(scene);
    const m1 = geometry.left.massKg;
    const m2 = geometry.right.massKg;
    const latex = `a=\\frac{(m_1-m_2)g+F_{\\mathrm{ext}}}{m_1+m_2+J/r^2}=${n(analysis.atwoodAcceleration ?? 0)}\\ \\mathrm{m/s^2}`;
    return section('static', 'Équilibre de la machine d’Atwood', latex, `Accélération ${n(analysis.atwoodAcceleration ?? 0)} m/s² pour ${n(m1)} kg à gauche et ${n(m2)} kg à droite ; les forces externes généralisées sont incluses.`);
  }
  const latex = `\\text{Pas d’équilibre statique : le solide est en mouvement libre sous }\\vec P+\\vec F_{\\mathrm{ext}}`;
  return section('static', 'Étude statique', latex, `Masse ${n(body.massKg)} kg. Le modèle balistique ne possède pas d’équilibre statique en l absence de support.`);
}

function odeSection(scene: MechanicalSceneIR): MechanicsReportSection {
  if (scene.presetType === 'inclined_plane') {
    const latex = `m\\ddot x=mg\\sin\\alpha+F_{\\mathrm{ext},t}-\\operatorname{sgn}(\\dot x)\\mu_dmg\\cos\\alpha-\\gamma|\\dot x|\\dot x,\\qquad |\\dot x|\\approx0\\ \\wedge\\ |mg\\sin\\alpha+F_{\\mathrm{ext},t}|\\leq\\mu_smg\\cos\\alpha\\Rightarrow\\ddot x=0`;
    return section('ode', 'PFD / RFD et équation différentielle', latex, 'Projection sur la pente : m x¨ = mg sin(α) + Fext,t − signe(x˙) μd mg cos(α) − γ|x˙|x˙. À l’arrêt, la condition statique impose x¨=0.');
  }
  if (scene.presetType === 'spring_mass_damper') {
    const spring = springConstraint(scene);
    const latex = `m\\ddot x+c\\dot x+kx=mg+F_{\\mathrm{ext,down}}-\\gamma|\\dot x|\\dot x\\qquad\\left(k=${n(spring?.k ?? 0)},\\ c=${n(spring?.dampingC ?? 0)},\\ m=${n(firstBody(scene).massKg)}\\right)`;
    return section('ode', 'PFD / RFD et équation différentielle', latex, 'Équation du mouvement vertical : m x¨ + c x˙ + k x = m g + Fext,down − γ|x˙|x˙.');
  }
  if (scene.presetType === 'pendulum') {
    const pivot = pivotConstraint(scene);
    const latex = `\\ddot\\theta+\\frac{c}{mL^2}\\dot\\theta+\\frac{g}{L}\\sin\\theta=0,\\qquad L=${n(pivot?.length ?? 1)}\\ \\mathrm{m}`;
    return section('ode', 'PFD / RFD et équation différentielle', latex, 'Équation non linéaire du pendule : θ¨ + c/(mL²) θ˙ + g/L sin(θ) = 0.');
  }
  if (scene.presetType === 'atwood_pulley') {
    const geometry = atwoodGeometry(scene);
    const m1 = geometry.left.massKg;
    const m2 = geometry.right.massKg;
    const latex = `\\left(m_1+m_2+\\frac{J}{r^2}\\right)\\ddot x=(m_1-m_2)g+F_{\\mathrm{ext}}-\\gamma\\|\\dot x\\|\\dot x,\\qquad m_1=${n(m1)},\\ m_2=${n(m2)}`;
    return section('ode', 'PFD / RFD et équation différentielle', latex, 'Équation généralisée de Atwood avec inertie de poulie J, rayon r, forces externes et traînée quadratique.');
  }
  const latex = `\\ddot{\\vec r}=-g\\vec e_y-\\frac{\\gamma}{m}\\|\\dot{\\vec r}\\|\\dot{\\vec r}+\\frac{\\vec F_{\\mathrm{ext}}}{m}`;
  return section('ode', 'PFD / RFD et équation différentielle', latex, 'Système différentiel 2D intégré par RK4 avec traînée quadratique.');
}

function regimeSection(scene: MechanicalSceneIR): MechanicsReportSection {
  if (scene.presetType !== 'spring_mass_damper') {
    const latex = `\\text{Intégration numérique : RK4 d’ordre 4, pas }\\Delta t=${n(scene.simulationConfig.dt)},\\quad T=${n(scene.simulationConfig.durationS)}\\ \\mathrm{s}`;
    return section('regime', 'Régime et résolution numérique', latex, `RK4, dt=${n(scene.simulationConfig.dt)} s, durée=${n(scene.simulationConfig.durationS)} s. Le régime particulier du ressort n’est pas applicable à ce preset.`);
  }
  const parameters = oscillatorParameters(scene);
  const regimeLabel = parameters.regime === 'undamped' ? 'non amorti' : parameters.regime === 'pseudo-periodic' ? 'pseudo-périodique' : parameters.regime === 'critical' ? 'critique' : 'apériodique';
  const latex = `\\omega_0=\\sqrt{\\frac{k}{m}}=${n(parameters.omega0)},\\quad \\zeta=\\frac{c}{2\\sqrt{km}}=${n(parameters.zeta)},\\quad Q=\\frac{\\sqrt{km}}{c}=${n(parameters.qualityFactor)},\\quad T_0=\\frac{2\\pi}{\\omega_0}=${n(parameters.period)}\\ \\mathrm{s}`;
  return section('regime', `Régime : ${regimeLabel}`, latex, `ω0=${n(parameters.omega0)} rad/s, ζ=${n(parameters.zeta)}, Q=${n(parameters.qualityFactor)}, T0=${n(parameters.period)} s ; régime ${regimeLabel}.`);
}

function energySection(scene: MechanicalSceneIR, sample?: MechanicsSample): MechanicsReportSection {
  const current = sample?.kineticEnergy ?? 0;
  const potential = sample?.potentialEnergy ?? 0;
  const mechanical = sample?.mechanicalEnergy ?? 0;
  const dissipated = sample?.dissipatedWork ?? 0;
  const latex = `E_c=\\frac12m\\dot x^2,\\quad E_p=U_{\\mathrm{position/resort}},\\quad E_m=E_c+E_p,\\quad W_{\\mathrm{diss}}=\\int P_{\\mathrm{diss}}\\,dt`;
  return section('energy', 'Étude énergétique', `${latex}\\quad\\Rightarrow\\quad E_c=${n(current)},\\ E_p=${n(potential)},\\ E_m=${n(mechanical)},\\ W_{\\mathrm{diss}}=${n(dissipated)}\\ \\mathrm{J}`, `Énergies à t=${n(sample?.t ?? 0)} s : Ec=${n(current)} J, Ep=${n(potential)} J, Em=${n(mechanical)} J, travail dissipé (frottements et traînée)=${n(dissipated)} J.`);
}

function numericalSection(scene: MechanicalSceneIR, sample?: MechanicsSample): MechanicsReportSection {
  const current = sample ?? simulateScene(scene).samples[0];
  if (!current) throw new Error('Aucun état numérique à rapporter.');
  const latex = `t=${n(current.t)}\\ \\mathrm{s},\\quad ${current.primary.label}=${n(current.primary.value)}\\ ${current.primary.unit},\\quad \\dot{${current.primary.label}}=${n(current.primary.velocity)},\\quad \\ddot{${current.primary.label}}=${n(current.primary.acceleration)}`;
  return section('numerical', 'État numérique courant', latex, `t=${n(current.t)} s ; ${current.primary.label}=${n(current.primary.value)} ${current.primary.unit} ; vitesse=${n(current.primary.velocity)} ; accélération=${n(current.primary.acceleration)} ; glissement=${current.sliding ? 'oui' : 'non'}.`);
}

/** Rapport entièrement déterministe, disponible avant tout appel IA. */
export function buildSymbolicReport(input: MechanicalSceneIR, sample?: MechanicsSample): MechanicsReport {
  const scene = MechanicalSceneSchema.parse(input);
  const current = sample ?? simulateScene(scene).samples[0];
  return {
    scene,
    sections: [
      systemSection(scene),
      forcesSection(scene),
      staticSection(scene),
      odeSection(scene),
      regimeSection(scene),
      energySection(scene, current),
      numericalSection(scene, current),
    ],
  };
}

export function reportToMarkdown(report: MechanicsReport): string {
  const title = report.scene.presetType.replaceAll('_', ' ');
  return `# Rapport de mécanique — ${title}\n\n`
    + 'Calcul déterministe local · unités SI · aucune réponse IA.\n\n'
    + report.sections.map((item) => `## ${item.title}\n\n${item.plainText}\n\n$$${item.latex}$$\n`).join('\n');
}

function escapeLatexText(value: string): string {
  const replacements: Record<string, string> = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', '$': '\\$', '#': '\\#',
    '_': '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
  };
  return Array.from(value, (character) => replacements[character] ?? character).join('');
}

/** Document LaTeX autonome ; les formules restent celles du rapport déterministe. */
export function reportToLatex(report: MechanicsReport): string {
  const title = report.scene.presetType.replaceAll('_', ' ');
  const sections = report.sections.map((item) => [
    `\\section{${escapeLatexText(item.title)}}`,
    `\\noindent ${escapeLatexText(item.plainText)}`,
    `\\begin{center}\\[${item.latex}\\]\\end{center}`,
  ].join('\n')).join('\n\n');
  return `% Compilation recommandée : lualatex mechanics-report.tex\n`
    + `\\documentclass[11pt]{article}\n`
    + `\\usepackage{fontspec}\n`
    + `\\usepackage{amsmath,amssymb}\n`
    + `\\usepackage[margin=2cm]{geometry}\n`
    + `\\setlength{\\parindent}{0pt}\n`
    + `\\begin{document}\n`
    + `\\title{Rapport de mécanique — ${escapeLatexText(title)}}\n`
    + `\\date{}\\maketitle\n`
    + `Calcul déterministe local, unités SI. Aucune réponse IA.\n\n`
    + `${sections}\n`
    + `\\end{document}\n`;
}
