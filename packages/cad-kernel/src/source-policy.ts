import { parse, type Node, type Program } from 'acorn';
import { CadKernelError } from './errors.js';

const SAFE_NODES = new Set([
  'Program', 'FunctionDeclaration', 'BlockStatement', 'VariableDeclaration', 'VariableDeclarator',
  'ReturnStatement', 'ExpressionStatement', 'IfStatement', 'ForStatement', 'WhileStatement',
  'DoWhileStatement', 'BreakStatement', 'ContinueStatement', 'Identifier', 'Literal',
  'ArrayExpression', 'ObjectExpression', 'Property', 'UnaryExpression', 'BinaryExpression',
  'LogicalExpression', 'ConditionalExpression', 'SequenceExpression', 'AssignmentExpression',
  'UpdateExpression', 'CallExpression', 'MemberExpression', 'ObjectPattern',
]);

const JSCAD_NAMESPACE_PROPERTIES = new Set([
  'primitives', 'booleans', 'transforms', 'extrusions', 'expansions', 'measurements',
]);
const SAFE_BINARY = new Set([
  '==', '!=', '===', '!==', '<', '>', '<=', '>=', '+', '-', '*', '/', '%', '**',
  '|', '&', '^', '<<', '>>', '>>>',
]);
const SAFE_UNARY = new Set(['!', '+', '-', '~']);
const SAFE_ASSIGNMENT = new Set(['=', '+=', '-=', '*=', '/=', '%=', '**=']);
export const SAFE_MATH = new Set([
  'abs', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'cos', 'exp', 'floor', 'hypot',
  'log', 'max', 'min', 'pow', 'round', 'sin', 'sqrt', 'tan', 'PI', 'E',
]);
const DANGEROUS_NAMES = new Set([
  'globalThis', 'self', 'window', 'document', 'fetch', 'importScripts', 'XMLHttpRequest',
  'WebSocket', 'EventSource', 'Worker', 'process', 'require', 'eval', 'Function',
  'constructor', 'prototype', 'Date', 'performance', 'Object', 'Array', 'JSON', 'Number',
  'String', 'Boolean', 'RegExp', 'Error', 'Promise', 'Symbol', 'Map', 'Set', 'WeakMap',
  'WeakSet', 'Reflect', 'Proxy', 'ArrayBuffer', 'Uint8Array', 'Int8Array', 'Float32Array',
  'import', 'export', 'this', 'arguments', 'undefined', 'NaN', 'Infinity',
]);
const DANGEROUS_PROPERTIES = new Set(['__proto__', 'constructor', 'prototype']);

type Fields = Record<string, unknown>;

interface PolicyState {
  allowed: Set<string>;
  api: Set<string>;
  functions: Set<string>;
  variables: Set<string>;
  declared: Set<string>;
  parameterNames: Set<string>;
}

function fields(node: Node): Fields {
  return node as unknown as Fields;
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

function eachChild(node: Node, visit: (child: Node) => void): void {
  for (const [key, value] of Object.entries(fields(node))) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
    if (Array.isArray(value)) {
      for (const item of value) if (isNode(item)) visit(item);
    } else if (isNode(value)) {
      visit(value);
    }
  }
}

function unsafe(node: Node, message: string): never {
  const location = node.loc?.start;
  throw new CadKernelError(
    'UNSAFE_SOURCE',
    `Source JSCAD refusée (UNSAFE_SOURCE) : ${message}.`,
    location?.line,
    location ? location.column + 1 : undefined,
  );
}

function identifier(node: Node | undefined, label: string): string {
  if (!node || node.type !== 'Identifier' || typeof fields(node).name !== 'string') {
    unsafe(node ?? ({ type: 'Identifier' } as Node), `${label} doit être un identifiant simple.`);
  }
  return fields(node).name as string;
}

function checkDeclarationName(name: string, state: PolicyState, node: Node, allowMain = false): void {
  if (DANGEROUS_NAMES.has(name) || name === 'Math' || name === 'params' || state.api.has(name)
    || (!allowMain && name === 'main') || state.declared.has(name)) {
    unsafe(node, `identifiant réservé ou dupliqué « ${name} »`);
  }
  state.declared.add(name);
  state.allowed.add(name);
}

function collectFunctions(node: Node, state: PolicyState): void {
  if (node.type === 'FunctionDeclaration') {
    const data = fields(node);
    if (data.async === true || data.generator === true || !isNode(data.id) || data.id.type !== 'Identifier') {
      unsafe(node, 'seules des fonctions synchrones non async sont autorisées');
    }
    const name = identifier(data.id, 'nom de fonction');
    checkDeclarationName(name, state, node, name === 'main');
    state.functions.add(name);
    const parameters = Array.isArray(data.params) ? data.params : [];
    for (const parameter of parameters) {
      if (!isNode(parameter) || parameter.type !== 'Identifier') unsafe(node, 'les paramètres doivent être des identifiants simples');
      const parameterName = identifier(parameter, 'paramètre');
      // main(params) est le seul contrat d’injection ; les autres fonctions
      // ont des paramètres locaux ordinaires.
      if (name === 'main' && parameterName === 'params') continue;
      checkDeclarationName(parameterName, state, parameter);
      state.variables.add(parameterName);
    }
  }
  eachChild(node, (child) => collectFunctions(child, state));
}

function collectVariables(node: Node, state: PolicyState): void {
  if (node.type === 'VariableDeclarator') {
    const data = fields(node);
    if (!data.id || !isNode(data.id)) unsafe(node, 'cible de déclaration invalide');
    if (data.id.type === 'Identifier') {
      const name = identifier(data.id, 'variable');
      checkDeclarationName(name, state, node);
      state.variables.add(name);
    } else if (data.id.type === 'ObjectPattern') {
      // Seule la déstructuration simple des namespaces JSCAD est acceptée.
      // Les alias, valeurs par défaut, rest et propriétés calculées restent
      // refusés afin de ne pas élargir la politique à du JavaScript arbitraire.
      const properties = Array.isArray(fields(data.id).properties) ? fields(data.id).properties as Node[] : [];
      if (properties.length === 0) unsafe(data.id, 'déstructuration JSCAD vide');
      for (const property of properties) {
        if (!isNode(property) || property.type !== 'Property') unsafe(property, 'propriété de déstructuration invalide');
        const propertyData = fields(property);
        if (propertyData.kind !== 'init' || propertyData.computed === true
          || !isNode(propertyData.key) || propertyData.key.type !== 'Identifier'
          || !isNode(propertyData.value) || propertyData.value.type !== 'Identifier') {
          unsafe(property, 'seule une déstructuration simple est autorisée');
        }
        const key = identifier(propertyData.key, 'clé de déstructuration');
        const name = identifier(propertyData.value, 'variable déstructurée');
        if (key !== name || DANGEROUS_NAMES.has(name) || DANGEROUS_PROPERTIES.has(key)
          || DANGEROUS_PROPERTIES.has(name) || name === 'Math' || name === 'params'
          || name === 'jscad' || state.parameterNames.has(name) || state.variables.has(name)
          || (state.declared.has(name) && !state.api.has(name))) {
          unsafe(property, `identifiant réservé ou dupliqué « ${name} »`);
        }
        // Les noms comme cuboid/subtract existent déjà dans l’API directe ;
        // leur déstructuration depuis jscad est une initialisation locale légitime.
        state.declared.add(name);
        state.allowed.add(name);
        state.variables.add(name);
      }
    } else {
      unsafe(data.id, 'la déstructuration est refusée');
    }
  }
  eachChild(node, (child) => collectVariables(child, state));
}

function validateLiteral(node: Node): void {
  const value = fields(node).value;
  if (node.type === 'Literal' && (fields(node).regex || typeof value === 'bigint'
    || (typeof value === 'number' && !Number.isFinite(value))
    || (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean'))) {
    unsafe(node, 'seuls les littéraux primitifs finis sont autorisés');
  }
}

function validateNode(node: Node, state: PolicyState): void {
  if (!SAFE_NODES.has(node.type)) unsafe(node, `syntaxe ${node.type} non autorisée`);
  switch (node.type) {
    case 'Identifier': {
      const name = fields(node).name;
      if (typeof name !== 'string' || !state.allowed.has(name)) unsafe(node, `identifiant « ${String(name)} » non autorisé`);
      return;
    }
    case 'Literal':
      validateLiteral(node);
      return;
    case 'ObjectPattern': {
      const properties = Array.isArray(fields(node).properties) ? fields(node).properties as Node[] : [];
      for (const property of properties) {
        if (!isNode(property) || property.type !== 'Property') unsafe(property, 'propriété de déstructuration invalide');
        const propertyData = fields(property);
        if (propertyData.kind !== 'init' || propertyData.computed === true
          || !isNode(propertyData.key) || propertyData.key.type !== 'Identifier'
          || !isNode(propertyData.value) || propertyData.value.type !== 'Identifier') {
          unsafe(property, 'seule une déstructuration simple est autorisée');
        }
        const key = identifier(propertyData.key, 'clé de déstructuration');
        const name = identifier(propertyData.value, 'variable déstructurée');
        if (key !== name) unsafe(property, 'les alias de déstructuration sont refusés');
        if (DANGEROUS_PROPERTIES.has(key) || DANGEROUS_PROPERTIES.has(name)) {
          unsafe(property, `propriété de déstructuration refusée « ${key} »`);
        }
        validateNode(propertyData.value, state);
      }
      return;
    }
    case 'MemberExpression': {
      const data = fields(node);
      if (data.computed === true || data.optional === true || !isNode(data.object) || !isNode(data.property)
        || data.object.type !== 'Identifier' || data.property.type !== 'Identifier') {
        unsafe(node, 'seuls params.<paramètre> et Math.<fonction> sont autorisés');
      }
      const objectName = identifier(data.object, 'objet');
      const propertyName = identifier(data.property, 'propriété');
      if (objectName === 'params') {
        if (!state.parameterNames.has(propertyName) || DANGEROUS_PROPERTIES.has(propertyName)) {
          unsafe(node, `propriété de params non déclarée « ${propertyName} »`);
        }
      } else if (objectName === 'Math') {
        if (!SAFE_MATH.has(propertyName)) unsafe(node, `propriété Math.${propertyName} non autorisée`);
      } else if (objectName === 'jscad') {
        if (!JSCAD_NAMESPACE_PROPERTIES.has(propertyName) || DANGEROUS_PROPERTIES.has(propertyName)) {
          unsafe(node, `namespace jscad.${propertyName} non autorisé`);
        }
      } else {
        unsafe(node, 'accès à une propriété sur un objet autre que params, Math ou jscad');
      }
      validateNode(data.object, state);
      return;
    }
    case 'CallExpression': {
      const data = fields(node);
      if (data.optional === true || !isNode(data.callee)) unsafe(node, 'appel de fonction invalide');
      if (data.callee.type === 'Identifier') {
        const name = identifier(data.callee, 'fonction appelée');
        if (!state.api.has(name) && !state.functions.has(name)) unsafe(node, `fonction « ${name} » non autorisée`);
      } else if (data.callee.type === 'MemberExpression') {
        const callee = fields(data.callee);
        if (!isNode(callee.object) || callee.object.type !== 'Identifier' || fields(callee.object).name !== 'Math'
          || !isNode(callee.property) || callee.property.type !== 'Identifier'
          || !SAFE_MATH.has(identifier(callee.property, 'méthode Math')) || callee.computed === true) {
          unsafe(node, 'seuls les appels directs et les méthodes Math autorisées sont acceptés');
        }
        validateNode(data.callee, state);
      } else {
        unsafe(node, 'seuls les appels directs de fonctions injectées ou déclarées sont autorisés');
      }
      const args = Array.isArray(data.arguments) ? data.arguments : [];
      for (const argument of args) {
        if (!isNode(argument)) unsafe(node, 'argument d’appel invalide');
        validateNode(argument, state);
      }
      return;
    }
    case 'Property': {
      const data = fields(node);
      if (data.kind !== 'init' || data.method === true || data.shorthand === true || data.computed === true
        || !isNode(data.key) || !isNode(data.value)) unsafe(node, 'propriété d’objet non littérale refusée');
      if (data.key.type === 'Identifier') {
        const key = identifier(data.key, 'clé');
        if (DANGEROUS_PROPERTIES.has(key) || key === 'then') unsafe(node, `clé d’objet refusée « ${key} »`);
      } else if (data.key.type === 'Literal') {
        const key = fields(data.key).value;
        if (typeof key === 'string' && (DANGEROUS_PROPERTIES.has(key) || key === 'then')) unsafe(node, `clé d’objet refusée « ${key} »`);
        if (typeof key !== 'string' && typeof key !== 'number') unsafe(node, 'clé d’objet invalide');
      } else unsafe(node, 'clé d’objet invalide');
      validateLiteral(data.key);
      validateNode(data.value, state);
      return;
    }
    case 'ArrayExpression': {
      const elements = Array.isArray(fields(node).elements) ? fields(node).elements as unknown[] : [];
      if (elements.some((element) => element === null)) unsafe(node, 'les trous de tableau sont refusés');
      eachChild(node, (child) => validateNode(child, state));
      return;
    }
    case 'AssignmentExpression': {
      const data = fields(node);
      if (!isNode(data.left) || data.left.type !== 'Identifier' || !state.variables.has(identifier(data.left, 'cible'))
        || typeof data.operator !== 'string' || !SAFE_ASSIGNMENT.has(data.operator) || !isNode(data.right)) {
        unsafe(node, 'seule une affectation arithmétique à une variable locale est autorisée');
      }
      validateNode(data.right, state);
      return;
    }
    case 'UpdateExpression': {
      const data = fields(node);
      if (!isNode(data.argument) || data.argument.type !== 'Identifier'
        || !state.variables.has(identifier(data.argument, 'cible'))) unsafe(node, 'seule une variable locale peut être incrémentée');
      return;
    }
    case 'BinaryExpression': {
      const operator = fields(node).operator;
      if (typeof operator !== 'string' || !SAFE_BINARY.has(operator) || !isNode(fields(node).left) || !isNode(fields(node).right)) {
        unsafe(node, 'opérateur binaire refusé');
      }
      validateNode(fields(node).left as Node, state);
      validateNode(fields(node).right as Node, state);
      return;
    }
    case 'UnaryExpression': {
      const operator = fields(node).operator;
      if (typeof operator !== 'string' || !SAFE_UNARY.has(operator) || !isNode(fields(node).argument)) unsafe(node, 'opérateur unaire refusé');
      validateNode(fields(node).argument as Node, state);
      return;
    }
    case 'LogicalExpression': {
      if (!isNode(fields(node).left) || !isNode(fields(node).right)) unsafe(node, 'expression logique invalide');
      validateNode(fields(node).left as Node, state);
      validateNode(fields(node).right as Node, state);
      return;
    }
    case 'ConditionalExpression': {
      if (!isNode(fields(node).test) || !isNode(fields(node).consequent) || !isNode(fields(node).alternate)) unsafe(node, 'condition invalide');
      validateNode(fields(node).test as Node, state);
      validateNode(fields(node).consequent as Node, state);
      validateNode(fields(node).alternate as Node, state);
      return;
    }
    case 'SequenceExpression': {
      eachChild(node, (child) => validateNode(child, state));
      return;
    }
    default:
      eachChild(node, (child) => validateNode(child, state));
  }
}

function parseProgram(source: string): Program {
  try {
    return parse(source, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: false });
  } catch (error) {
    const location = (error as { loc?: { line?: number; column?: number } }).loc;
    throw new CadKernelError(
      'JSCAD_SYNTAX_ERROR',
      `Syntaxe JSCAD invalide : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      location?.line,
      location?.column === undefined ? undefined : location.column + 1,
    );
  }
}

/**
 * Parse et valide le sous-ensemble JSCAD avant interprétation. Les nodes,
 * identifiants, appels et propriétés sont examinés, y compris les accès
 * calculés et les échappements ; aucun code n’est compilé dynamiquement.
 */
export function parseSafeJscadSource(
  source: string,
  parameterNames: string[],
  apiNames: string[],
): Program {
  const program = parseProgram(source);
  const state: PolicyState = {
    allowed: new Set(['params', 'Math', ...apiNames]),
    api: new Set(apiNames),
    functions: new Set(),
    variables: new Set(),
    declared: new Set(['params', 'Math', ...apiNames]),
    parameterNames: new Set(parameterNames),
  };
  for (const name of parameterNames) {
    if (DANGEROUS_PROPERTIES.has(name)) unsafe(program, `paramètre « ${name} » refusé`);
  }
  collectFunctions(program, state);
  collectVariables(program, state);
  const mains = program.body.filter((node) => {
    if (node.type !== 'FunctionDeclaration') return false;
    const id = fields(node).id;
    return isNode(id) && id.type === 'Identifier' && fields(id).name === 'main';
  });
  if (mains.length !== 1) unsafe(program, 'une seule fonction main est requise');
  const main = mains[0];
  if (!main) unsafe(program, 'une seule fonction main est requise');
  const mainParameters = Array.isArray(fields(main).params) ? fields(main).params as Node[] : [];
  if (mainParameters.length > 1 || (mainParameters.length === 1 && identifier(mainParameters[0], 'paramètre de main') !== 'params')) {
    unsafe(main, 'main doit avoir la signature main(params) ou main()');
  }
  for (const statement of program.body) {
    if (statement.type !== 'FunctionDeclaration' && statement.type !== 'VariableDeclaration') {
      unsafe(statement, 'seules les déclarations de fonctions et de variables sont autorisées au niveau supérieur');
    }
  }
  validateNode(program, state);
  return program;
}

export function assertSafeJscadSource(
  source: string,
  parameterNames: string[],
  apiNames: string[],
): void {
  parseSafeJscadSource(source, parameterNames, apiNames);
}
