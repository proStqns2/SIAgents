import type { Node, Program } from 'acorn';
import { CadKernelError } from './errors.js';
import { SAFE_MATH } from './source-policy.js';

type Fields = Record<string, unknown>;

export interface JscadExecutionLimits {
  maxSteps: number;
  maxExecutionMs: number;
  maxLoopIterations: number;
  maxCallDepth: number;
  maxGeometryPolygons: number;
}

export interface JscadExecutionOptions {
  limits?: Partial<JscadExecutionLimits>;
}

const DEFAULT_LIMITS: JscadExecutionLimits = {
  maxSteps: 100_000,
  maxExecutionMs: 2_000,
  maxLoopIterations: 10_000,
  maxCallDepth: 32,
  maxGeometryPolygons: 100_000,
};

function fields(node: Node): Fields {
  return node as unknown as Fields;
}

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

function identifier(node: Node | undefined, label: string): string {
  if (!node || node.type !== 'Identifier' || typeof fields(node).name !== 'string') {
    throw new CadKernelError('JSCAD_EXECUTION_ERROR', `${label} doit être un identifiant simple.`);
  }
  return fields(node).name as string;
}

function fail(node: Node, message: string, code = 'JSCAD_EXECUTION_ERROR'): never {
  const location = node.loc?.start;
  throw new CadKernelError(code, message, location?.line, location ? location.column + 1 : undefined);
}

function positiveInteger(value: number | undefined, fallback: number, label: string): number {
  const resolved = value ?? fallback;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new CadKernelError('JSCAD_LIMIT_INVALID', `${label} doit être un entier strictement positif.`);
  }
  return resolved;
}

class Environment {
  private readonly values = new Map<string, unknown>();

  constructor(private readonly parent?: Environment) {}

  define(name: string, value: unknown): void {
    this.values.set(name, value);
  }

  get(name: string): unknown {
    if (this.values.has(name)) return this.values.get(name);
    let current = this.parent;
    while (current) {
      if (current.values.has(name)) return current.values.get(name);
      current = current.parent;
    }
    throw new CadKernelError('JSCAD_EXECUTION_ERROR', `Identifiant « ${name} » indisponible dans ce scope.`);
  }

  set(name: string, value: unknown): void {
    if (this.values.has(name)) {
      this.values.set(name, value);
      return;
    }
    let current = this.parent;
    while (current) {
      if (current.values.has(name)) {
        current.values.set(name, value);
        return;
      }
      current = current.parent;
    }
    throw new CadKernelError('JSCAD_EXECUTION_ERROR', `Variable « ${name} » non déclarée.`);
  }
}

class ReturnSignal {
  constructor(readonly value: unknown) {}
}
class BreakSignal {}
class ContinueSignal {}

interface UserFunction {
  node: Node;
  parameters: string[];
  body: Node;
  home?: Environment;
}

function mathApi(): Record<string, unknown> {
  const math = Math as unknown as Record<string, unknown>;
  return Object.freeze(Object.fromEntries([...SAFE_MATH].map((name) => [name, math[name]])));
}

/**
 * Interpréteur du sous-ensemble validé par source-policy. Il n'utilise ni eval,
 * ni new Function, ni vm : les identifiants et les objets exposés sont limités
 * aux API injectées, à Math restreint et aux paramètres du blueprint.
 */
class JscadInterpreter {
  private readonly limits: JscadExecutionLimits;
  private readonly globals = new Environment();
  private readonly functions = new Map<string, UserFunction>();
  private readonly math = mathApi();
  private readonly startedAt = Date.now();
  private steps = 0;
  private callDepth = 0;

  constructor(
    private readonly program: Program,
    private readonly parameters: Record<string, number>,
    private readonly api: Record<string, unknown>,
    options: JscadExecutionOptions,
  ) {
    this.limits = {
      maxSteps: positiveInteger(options.limits?.maxSteps, DEFAULT_LIMITS.maxSteps, 'maxSteps'),
      maxExecutionMs: positiveInteger(options.limits?.maxExecutionMs, DEFAULT_LIMITS.maxExecutionMs, 'maxExecutionMs'),
      maxLoopIterations: positiveInteger(options.limits?.maxLoopIterations, DEFAULT_LIMITS.maxLoopIterations, 'maxLoopIterations'),
      maxCallDepth: positiveInteger(options.limits?.maxCallDepth, DEFAULT_LIMITS.maxCallDepth, 'maxCallDepth'),
      maxGeometryPolygons: positiveInteger(options.limits?.maxGeometryPolygons, DEFAULT_LIMITS.maxGeometryPolygons, 'maxGeometryPolygons'),
    };
    this.globals.define('params', parameters);
    this.globals.define('Math', this.math);
    for (const [name, value] of Object.entries(api)) this.globals.define(name, value);
    this.registerFunctions(program, this.globals);
  }

  run(): unknown {
    try {
      for (const statement of this.program.body) this.executeStatement(statement, this.globals);
      const main = this.functions.get('main');
      if (!main) fail(this.program, 'La fonction main est introuvable.');
      return this.invoke(main, [this.parameters]);
    } catch (error) {
      if (error instanceof ReturnSignal || error instanceof BreakSignal || error instanceof ContinueSignal) {
        fail(this.program, 'Un signal de contrôle est sorti de sa fonction ou de sa boucle.');
      }
      throw error;
    }
  }

  private registerFunctions(node: Node, home: Environment): void {
    if (node.type === 'FunctionDeclaration') {
      const data = fields(node);
      const name = identifier(isNode(data.id) ? data.id : undefined, 'nom de fonction');
      const parameters = Array.isArray(data.params) ? data.params : [];
      this.functions.set(name, {
        node,
        parameters: parameters.map((parameter) => identifier(isNode(parameter) ? parameter : undefined, 'paramètre')),
        body: isNode(data.body) ? data.body : fail(node, 'Corps de fonction invalide.'),
        home,
      });
    }
    for (const [key, value] of Object.entries(fields(node))) {
      if (key === 'loc' || key === 'start' || key === 'end' || key === 'range') continue;
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) this.registerFunctions(child, home);
      } else if (isNode(value)) {
        this.registerFunctions(value, home);
      }
    }
  }

  private tick(node: Node): void {
    this.steps += 1;
    if (this.steps > this.limits.maxSteps) {
      fail(node, `Budget JSCAD dépassé (${this.limits.maxSteps} étapes).`, 'JSCAD_EXECUTION_LIMIT');
    }
    if (this.steps % 64 === 0 && Date.now() - this.startedAt > this.limits.maxExecutionMs) {
      fail(node, `Budget temporel JSCAD dépassé (${this.limits.maxExecutionMs} ms).`, 'JSCAD_EXECUTION_LIMIT');
    }
  }

  private invoke(fn: UserFunction, args: unknown[]): unknown {
    if (this.callDepth >= this.limits.maxCallDepth) {
      fail(fn.node, `Profondeur d’appels JSCAD dépassée (${this.limits.maxCallDepth}).`, 'JSCAD_EXECUTION_LIMIT');
    }
    this.callDepth += 1;
    const local = new Environment(fn.home ?? this.globals);
    fn.parameters.forEach((name, index) => local.define(name, args[index]));
    try {
      this.executeStatement(fn.body, local);
    } catch (error) {
      if (error instanceof ReturnSignal) return error.value;
      if (error instanceof BreakSignal || error instanceof ContinueSignal) {
        fail(fn.node, 'Un break ou continue a traversé la fonction.');
      }
      throw error;
    } finally {
      this.callDepth -= 1;
    }
    return undefined;
  }

  private executeStatement(node: Node, environment: Environment): void {
    this.tick(node);
    const data = fields(node);
    switch (node.type) {
      case 'FunctionDeclaration': {
        const name = identifier(isNode(data.id) ? data.id : undefined, 'nom de fonction');
        const fn = this.functions.get(name);
        if (fn) fn.home = environment;
        return;
      }
      case 'VariableDeclaration': {
        const declarations = Array.isArray(data.declarations) ? data.declarations : [];
        for (const declaration of declarations) {
          if (!isNode(declaration)) fail(node, 'Déclaration de variable invalide.');
          const declarationData = fields(declaration);
          const target = declarationData.id;
          const initialValue = declarationData.init;
          const value = isNode(initialValue) ? this.evaluate(initialValue, environment) : undefined;
          if (isNode(target) && target.type === 'Identifier') {
            environment.define(identifier(target, 'variable'), value);
            continue;
          }
          if (!isNode(target) || target.type !== 'ObjectPattern') fail(node, 'Cible de variable invalide.');
          if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            fail(declaration, 'La déstructuration JSCAD exige un objet.');
          }
          const source = value as Record<string, unknown>;
          const properties = Array.isArray(fields(target).properties) ? fields(target).properties as Node[] : [];
          for (const property of properties) {
            if (!isNode(property) || property.type !== 'Property') fail(property, 'Propriété de déstructuration invalide.');
            const propertyData = fields(property);
            if (!isNode(propertyData.key) || propertyData.key.type !== 'Identifier'
              || !isNode(propertyData.value) || propertyData.value.type !== 'Identifier') {
              fail(property, 'Déstructuration JSCAD invalide.');
            }
            const key = identifier(propertyData.key, 'clé de déstructuration');
            const name = identifier(propertyData.value, 'variable déstructurée');
            if (!Object.prototype.hasOwnProperty.call(source, key)) {
              fail(property, `Propriété JSCAD « ${key} » indisponible.`);
            }
            environment.define(name, source[key]);
          }
        }
        return;
      }
      case 'BlockStatement': {
        const block = new Environment(environment);
        const statements = Array.isArray(data.body) ? data.body : [];
        for (const statement of statements) {
          if (!isNode(statement)) fail(node, 'Instruction de bloc invalide.');
          this.executeStatement(statement, block);
        }
        return;
      }
      case 'ExpressionStatement':
        if (!isNode(data.expression)) fail(node, 'Expression invalide.');
        this.evaluate(data.expression, environment);
        return;
      case 'ReturnStatement':
        throw new ReturnSignal(isNode(data.argument) ? this.evaluate(data.argument, environment) : undefined);
      case 'IfStatement': {
        if (!isNode(data.test) || !isNode(data.consequent)) fail(node, 'Instruction if invalide.');
        if (this.truthy(this.evaluate(data.test, environment))) {
          this.executeStatement(data.consequent, environment);
        } else if (isNode(data.alternate)) {
          this.executeStatement(data.alternate, environment);
        }
        return;
      }
      case 'ForStatement':
        this.executeFor(node, environment);
        return;
      case 'WhileStatement':
        this.executeWhile(node, environment, false);
        return;
      case 'DoWhileStatement':
        this.executeWhile(node, environment, true);
        return;
      case 'BreakStatement':
        throw new BreakSignal();
      case 'ContinueStatement':
        throw new ContinueSignal();
      default:
        fail(node, `Instruction ${node.type} non prise en charge par l’interpréteur.`);
    }
  }

  private executeFor(node: Node, environment: Environment): void {
    const data = fields(node);
    const loop = new Environment(environment);
    if (isNode(data.init)) {
      if (data.init.type === 'VariableDeclaration') this.executeStatement(data.init, loop);
      else this.evaluate(data.init, loop);
    }
    let iterations = 0;
    while (!isNode(data.test) || this.truthy(this.evaluate(data.test, loop))) {
      iterations += 1;
      if (iterations > this.limits.maxLoopIterations) {
        fail(node, `Budget de boucle JSCAD dépassé (${this.limits.maxLoopIterations} itérations).`, 'JSCAD_EXECUTION_LIMIT');
      }
      if (!isNode(data.body)) fail(node, 'Corps de boucle invalide.');
      try {
        this.executeStatement(data.body, loop);
      } catch (error) {
        if (error instanceof BreakSignal) break;
        if (!(error instanceof ContinueSignal)) throw error;
      }
      if (isNode(data.update)) this.evaluate(data.update, loop);
    }
  }

  private executeWhile(node: Node, environment: Environment, doWhile: boolean): void {
    const data = fields(node);
    if (!isNode(data.body)) fail(node, 'Corps de boucle invalide.');
    const loop = new Environment(environment);
    let iterations = 0;
    const checkLimit = (): void => {
      iterations += 1;
      if (iterations > this.limits.maxLoopIterations) {
        fail(node, `Budget de boucle JSCAD dépassé (${this.limits.maxLoopIterations} itérations).`, 'JSCAD_EXECUTION_LIMIT');
      }
    };
    const runBody = (): boolean => {
      checkLimit();
      try {
        this.executeStatement(data.body as Node, loop);
        return true;
      } catch (error) {
        if (error instanceof BreakSignal) return false;
        if (!(error instanceof ContinueSignal)) throw error;
        return true;
      }
    };
    if (doWhile) {
      do {
        if (!runBody()) break;
      } while (isNode(data.test) && this.truthy(this.evaluate(data.test, loop)));
      return;
    }
    while (!isNode(data.test) || this.truthy(this.evaluate(data.test, loop))) {
      if (!runBody()) break;
    }
  }

  private evaluate(node: Node, environment: Environment): unknown {
    this.tick(node);
    const data = fields(node);
    switch (node.type) {
      case 'Identifier':
        return environment.get(identifier(node, 'identifiant'));
      case 'Literal':
        return data.value;
      case 'ArrayExpression': {
        const elements = Array.isArray(data.elements) ? data.elements : [];
        return elements.map((element) => {
          if (!isNode(element)) fail(node, 'Élément de tableau invalide.');
          return this.evaluate(element, environment);
        });
      }
      case 'ObjectExpression': {
        const object = Object.create(null) as Record<string, unknown>;
        const properties = Array.isArray(data.properties) ? data.properties : [];
        for (const property of properties) {
          if (!isNode(property) || property.type !== 'Property') fail(node, 'Propriété d’objet invalide.');
          const propertyData = fields(property);
          const keyNode = propertyData.key;
          let key: string;
          if (isNode(keyNode) && keyNode.type === 'Identifier') key = identifier(keyNode, 'clé');
          else if (isNode(keyNode) && keyNode.type === 'Literal') key = String(fields(keyNode).value);
          else fail(node, 'Clé d’objet invalide.');
          if (!isNode(propertyData.value)) fail(node, 'Valeur de propriété invalide.');
          Object.defineProperty(object, key, {
            value: this.evaluate(propertyData.value, environment),
            enumerable: true,
            configurable: true,
            writable: true,
          });
        }
        return object;
      }
      case 'UnaryExpression': {
        if (!isNode(data.argument)) fail(node, 'Opérateur unaire invalide.');
        const value = this.evaluate(data.argument, environment);
        switch (data.operator) {
          case '!': return !this.truthy(value);
          case '+': return Number(value);
          case '-': return -Number(value);
          case '~': return ~Number(value);
          default: return fail(node, `Opérateur unaire ${String(data.operator)} refusé.`);
        }
      }
      case 'BinaryExpression': {
        if (!isNode(data.left) || !isNode(data.right)) fail(node, 'Expression binaire invalide.');
        return this.binary(String(data.operator), this.evaluate(data.left, environment), this.evaluate(data.right, environment));
      }
      case 'LogicalExpression': {
        if (!isNode(data.left) || !isNode(data.right)) fail(node, 'Expression logique invalide.');
        const left = this.evaluate(data.left, environment);
        if (data.operator === '&&') return this.truthy(left) ? this.evaluate(data.right, environment) : left;
        if (data.operator === '||') return this.truthy(left) ? left : this.evaluate(data.right, environment);
        if (data.operator === '??') return left === null || left === undefined ? this.evaluate(data.right, environment) : left;
        return fail(node, `Opérateur logique ${String(data.operator)} refusé.`);
      }
      case 'ConditionalExpression': {
        if (!isNode(data.test) || !isNode(data.consequent) || !isNode(data.alternate)) fail(node, 'Condition invalide.');
        return this.truthy(this.evaluate(data.test, environment))
          ? this.evaluate(data.consequent, environment)
          : this.evaluate(data.alternate, environment);
      }
      case 'SequenceExpression': {
        const expressions = Array.isArray(data.expressions) ? data.expressions : [];
        let result: unknown;
        for (const expression of expressions) {
          if (!isNode(expression)) fail(node, 'Séquence invalide.');
          result = this.evaluate(expression, environment);
        }
        return result;
      }
      case 'AssignmentExpression': {
        if (!isNode(data.left) || data.left.type !== 'Identifier' || !isNode(data.right)) fail(node, 'Affectation invalide.');
        const name = identifier(data.left, 'cible');
        const right = this.evaluate(data.right, environment);
        const operator = String(data.operator);
        const value = operator === '=' ? right : this.binary(operator.slice(0, -1), environment.get(name), right);
        environment.set(name, value);
        return value;
      }
      case 'UpdateExpression': {
        if (!isNode(data.argument) || data.argument.type !== 'Identifier') fail(node, 'Incrémentation invalide.');
        const name = identifier(data.argument, 'cible');
        const previous = Number(environment.get(name));
        const next = previous + (data.operator === '++' ? 1 : -1);
        environment.set(name, next);
        return data.prefix === true ? next : previous;
      }
      case 'MemberExpression': {
        if (!isNode(data.object) || !isNode(data.property)) fail(node, 'Accès à une propriété invalide.');
        const object = this.evaluate(data.object, environment);
        if (typeof object !== 'object' || object === null) fail(node, 'Accès à une propriété sur une valeur invalide.');
        return (object as Record<string, unknown>)[identifier(data.property, 'propriété')];
      }
      case 'CallExpression':
        return this.evaluateCall(node, environment);
      default:
        return fail(node, `Expression ${node.type} non prise en charge par l’interpréteur.`);
    }
  }

  private evaluateCall(node: Node, environment: Environment): unknown {
    const data = fields(node);
    if (!isNode(data.callee)) fail(node, 'Appel invalide.');
    const args = (Array.isArray(data.arguments) ? data.arguments : []).map((argument) => {
      if (!isNode(argument)) fail(node, 'Argument d’appel invalide.');
      return this.evaluate(argument, environment);
    });
    if (data.callee.type === 'Identifier') {
      const name = identifier(data.callee, 'fonction appelée');
      const userFunction = this.functions.get(name);
      if (userFunction) return this.invoke(userFunction, args);
      let fn: unknown;
      try {
        // Une déstructuration comme const { cuboid } = jscad.primitives
        // doit pouvoir shadower l’API directe avec la même fonction locale.
        fn = environment.get(name);
      } catch {
        fn = undefined;
      }
      if (typeof fn === 'function') return this.callTrusted(fn as (...args: unknown[]) => unknown, undefined, args, node);
      return fail(node, `Fonction « ${name} » non disponible.`);
    }
    if (data.callee.type === 'MemberExpression') {
      const callee = fields(data.callee);
      if (!isNode(callee.object) || callee.object.type !== 'Identifier'
        || identifier(callee.object, 'objet') !== 'Math' || !isNode(callee.property)) {
        fail(node, 'Seuls les appels Math restreints sont autorisés.');
      }
      const property = identifier(callee.property, 'méthode Math');
      const fn = this.math[property];
      if (typeof fn !== 'function') fail(node, `Math.${property} n’est pas une fonction.`);
      return this.callTrusted(fn as (...args: unknown[]) => unknown, this.math, args, node);
    }
    return fail(node, 'Cible d’appel non autorisée.');
  }

  private callTrusted(fn: (...args: unknown[]) => unknown, thisArg: unknown, args: unknown[], node: Node): unknown {
    try {
      const result = fn.apply(thisArg, args);
      if (typeof result === 'object' && result !== null && 'polygons' in result) {
        const polygons = (result as { polygons?: unknown }).polygons;
        if (Array.isArray(polygons) && polygons.length > this.limits.maxGeometryPolygons) {
          fail(node, `Budget de polygones JSCAD dépassé (${this.limits.maxGeometryPolygons}).`, 'JSCAD_EXECUTION_LIMIT');
        }
      }
      return result;
    } catch (error) {
      if (error instanceof CadKernelError) throw error;
      fail(node, `Exécution JSCAD impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}.`);
    }
  }

  private truthy(value: unknown): boolean {
    return Boolean(value);
  }

  private binary(operator: string, left: unknown, right: unknown): unknown {
    switch (operator) {
      case '+':
        if (typeof left === 'string' || typeof right === 'string') return String(left) + String(right);
        return Number(left) + Number(right);
      case '-': return Number(left) - Number(right);
      case '*': return Number(left) * Number(right);
      case '/': return Number(left) / Number(right);
      case '%': return Number(left) % Number(right);
      case '**': return Number(left) ** Number(right);
      case '|': return Number(left) | Number(right);
      case '&': return Number(left) & Number(right);
      case '^': return Number(left) ^ Number(right);
      case '<<': return Number(left) << Number(right);
      case '>>': return Number(left) >> Number(right);
      case '>>>': return Number(left) >>> Number(right);
      case '==': return this.looseEquals(left, right);
      case '!=': return !this.looseEquals(left, right);
      case '===': return left === right;
      case '!==': return left !== right;
      case '<': return this.compare(left, right, '<');
      case '>': return this.compare(left, right, '>');
      case '<=': return this.compare(left, right, '<=');
      case '>=': return this.compare(left, right, '>=');
      default: throw new CadKernelError('JSCAD_EXECUTION_ERROR', `Opérateur binaire ${operator} refusé.`);
    }
  }

  private compare(left: unknown, right: unknown, operator: '<' | '>' | '<=' | '>='): boolean {
    if (typeof left === 'string' && typeof right === 'string') {
      if (operator === '<') return left < right;
      if (operator === '>') return left > right;
      if (operator === '<=') return left <= right;
      return left >= right;
    }
    const a = Number(left);
    const b = Number(right);
    if (operator === '<') return a < b;
    if (operator === '>') return a > b;
    if (operator === '<=') return a <= b;
    return a >= b;
  }

  private looseEquals(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    if (left === null || left === undefined || right === null || right === undefined) return false;
    if (typeof left === 'object' || typeof right === 'object') return false;
    if (typeof left === 'boolean') return this.looseEquals(Number(left), right);
    if (typeof right === 'boolean') return this.looseEquals(left, Number(right));
    if (typeof left === 'number' && typeof right === 'string') return left === Number(right);
    if (typeof left === 'string' && typeof right === 'number') return Number(left) === right;
    return false;
  }
}

/** Exécute un programme déjà validé et retourne la valeur de main(params). */
export function executeJscadProgram(
  program: Program,
  parameters: Record<string, number>,
  api: Record<string, unknown>,
  options: JscadExecutionOptions = {},
): unknown {
  return new JscadInterpreter(program, parameters, api, options).run();
}
