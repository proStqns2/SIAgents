export type ArduinoValue = number | string | boolean;

export interface ArduinoPinState {
  digital: Record<string, number>;
  pwm: Record<string, number>;
  servo: Record<string, number>;
  serial: string[];
}

type Expr =
  | { kind: 'literal'; value: ArduinoValue }
  | { kind: 'identifier'; name: string }
  | { kind: 'binary'; operator: string; left: Expr; right: Expr }
  | { kind: 'unary'; operator: string; value: Expr }
  | { kind: 'call'; name: string; args: Expr[] };

type Statement =
  | { kind: 'block'; statements: Statement[] }
  | { kind: 'declaration'; name: string; value: Expr }
  | { kind: 'assignment'; name: string; value: Expr }
  | { kind: 'expression'; value: Expr }
  | { kind: 'if'; condition: Expr; then: Statement; otherwise?: Statement }
  | { kind: 'while'; condition: Expr; body: Statement }
  | { kind: 'return' };

interface Token { text: string; string?: boolean }

const TYPES = new Set(['int', 'float', 'double', 'long', 'short', 'char', 'bool', 'byte', 'unsigned', 'signed', 'const', 'volatile']);
const MAX_STEPS = 2000;

function tokenize(source: string): Token[] {
  const withoutComments = source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/[^\n]*/g, ' ')
    .replace(/^\s*#.*$/gm, ' ');
  const tokens: Token[] = [];
  let index = 0;
  while (index < withoutComments.length) {
    const char = withoutComments[index]!;
    if (/\s/.test(char)) { index += 1; continue; }
    if (char === '"') {
      let value = '';
      index += 1;
      while (index < withoutComments.length && withoutComments[index] !== '"') {
        if (withoutComments[index] === '\\' && index + 1 < withoutComments.length) {
          const escaped = withoutComments[index + 1]!;
          value += escaped === 'n' ? '\n' : escaped === 't' ? '\t' : escaped;
          index += 2;
        } else {
          value += withoutComments[index]!;
          index += 1;
        }
      }
      index += 1;
      tokens.push({ text: value, string: true });
      continue;
    }
    const number = withoutComments.slice(index).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
    if (number) {
      tokens.push({ text: number[0] });
      index += number[0].length;
      continue;
    }
    const identifier = withoutComments.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/);
    if (identifier) {
      tokens.push({ text: identifier[0] });
      index += identifier[0].length;
      continue;
    }
    const operator = ['==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-='].find((item) => withoutComments.startsWith(item, index));
    if (operator) {
      tokens.push({ text: operator });
      index += operator.length;
      continue;
    }
    tokens.push({ text: char });
    index += 1;
  }
  return tokens;
}

class Parser {
  private index = 0;
  constructor(private readonly tokens: Token[]) {}

  parseProgram(): { setup: Statement[]; loop: Statement[] } {
    const setup: Statement[] = [];
    const loop: Statement[] = [];
    while (this.index < this.tokens.length) {
      const token = this.peek();
      if (!token) break;
      if (token.text === 'void' && this.tokens[this.index + 1]?.text === 'setup') {
        this.index += 2;
        this.take('('); this.take(')');
        setup.push(...this.parseBlock().statements);
      } else if (token.text === 'void' && this.tokens[this.index + 1]?.text === 'loop') {
        this.index += 2;
        this.take('('); this.take(')');
        loop.push(...this.parseBlock().statements);
      } else if (token.text === 'Servo') {
        // Servo declarations are handled by the runtime, not executed.
        this.skipStatement();
      } else {
        this.index += 1;
      }
    }
    return { setup, loop };
  }

  private peek(offset = 0): Token | undefined { return this.tokens[this.index + offset]; }
  private take(text?: string): Token {
    const token = this.tokens[this.index++];
    if (!token || (text !== undefined && token.text !== text)) throw new Error(`Syntaxe Arduino inattendue près de « ${token?.text ?? 'fin'} ».`);
    return token;
  }
  private accept(text: string): boolean {
    if (this.peek()?.text !== text) return false;
    this.index += 1;
    return true;
  }
  private skipStatement(): void {
    let depth = 0;
    while (this.index < this.tokens.length) {
      const text = this.take().text;
      if (text === '(' || text === '{') depth += 1;
      if (text === ')' || text === '}') depth -= 1;
      if (text === ';' && depth === 0) return;
    }
  }
  private parseBlock(): { kind: 'block'; statements: Statement[] } {
    this.take('{');
    const statements: Statement[] = [];
    while (this.index < this.tokens.length && this.peek()?.text !== '}') statements.push(this.parseStatement());
    this.take('}');
    return { kind: 'block', statements };
  }
  private parseStatement(): Statement {
    if (this.peek()?.text === '{') return this.parseBlock();
    if (this.accept('if')) {
      this.take('(');
      const condition = this.parseExpression();
      this.take(')');
      const then = this.parseStatement();
      const otherwise = this.accept('else') ? this.parseStatement() : undefined;
      return { kind: 'if', condition, then, ...(otherwise ? { otherwise } : {}) };
    }
    if (this.accept('while')) {
      this.take('(');
      const condition = this.parseExpression();
      this.take(')');
      return { kind: 'while', condition, body: this.parseStatement() };
    }
    if (this.accept('return')) { this.accept(';'); return { kind: 'return' }; }

    // Arduino declarations used by the visual blocks and common sketches.
    const first = this.peek()?.text;
    const second = this.peek(1)?.text;
    if (first && second && (TYPES.has(first) || (first === 'unsigned' && TYPES.has(second)))) {
      while (this.peek() && this.peek()?.text !== this.peek(1)?.text && this.index < this.tokens.length) {
        // Consume type words only; the name is the last identifier before =/;/.
        const next = this.peek(1);
        if (next && (next.text === '=' || next.text === ';')) break;
        this.index += 1;
      }
      const name = this.take().text;
      let value: Expr = { kind: 'literal', value: 0 };
      if (this.accept('=')) value = this.parseExpression();
      this.take(';');
      return { kind: 'declaration', name, value };
    }

    const value = this.parseExpression();
    if (this.accept('=')) {
      if (value.kind !== 'identifier') throw new Error('Seules les variables simples peuvent être affectées.');
      const assigned = this.parseExpression();
      this.take(';');
      return { kind: 'assignment', name: value.name, value: assigned };
    }
    this.take(';');
    return { kind: 'expression', value };
  }

  private parseExpression(): Expr { return this.parseOr(); }
  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.peek()?.text === '||') { this.index += 1; left = { kind: 'binary', operator: '||', left, right: this.parseAnd() }; }
    return left;
  }
  private parseAnd(): Expr {
    let left = this.parseEquality();
    while (this.peek()?.text === '&&') { this.index += 1; left = { kind: 'binary', operator: '&&', left, right: this.parseEquality() }; }
    return left;
  }
  private parseEquality(): Expr {
    let left = this.parseComparison();
    while (['==', '!='].includes(this.peek()?.text ?? '')) {
      const operator = this.take().text;
      left = { kind: 'binary', operator, left, right: this.parseComparison() };
    }
    return left;
  }
  private parseComparison(): Expr {
    let left = this.parseAdditive();
    while (['<', '>', '<=', '>='].includes(this.peek()?.text ?? '')) {
      const operator = this.take().text;
      left = { kind: 'binary', operator, left, right: this.parseAdditive() };
    }
    return left;
  }
  private parseAdditive(): Expr {
    let left = this.parseMultiplicative();
    while (['+', '-', '+=', '-='].includes(this.peek()?.text ?? '')) {
      const operator = this.take().text;
      left = { kind: 'binary', operator, left, right: this.parseMultiplicative() };
    }
    return left;
  }
  private parseMultiplicative(): Expr {
    let left = this.parseUnary();
    while (['*', '/', '%'].includes(this.peek()?.text ?? '')) {
      const operator = this.take().text;
      left = { kind: 'binary', operator, left, right: this.parseUnary() };
    }
    return left;
  }
  private parseUnary(): Expr {
    if (['!', '-', '+'].includes(this.peek()?.text ?? '')) {
      const operator = this.take().text;
      return { kind: 'unary', operator, value: this.parseUnary() };
    }
    return this.parsePostfix();
  }
  private parsePostfix(): Expr {
    let expression = this.parsePrimary();
    while (this.accept('.')) {
      const property = this.take().text;
      if (expression.kind !== 'identifier') throw new Error('Appel de méthode Arduino non supporté.');
      expression = { kind: 'identifier', name: `${expression.name}.${property}` };
    }
    if (this.accept('(')) {
      if (expression.kind !== 'identifier') throw new Error('Appel de fonction Arduino non supporté.');
      const args: Expr[] = [];
      if (!this.accept(')')) {
        do { args.push(this.parseExpression()); } while (this.accept(','));
        this.take(')');
      }
      expression = { kind: 'call', name: expression.name, args };
    }
    return expression;
  }
  private parsePrimary(): Expr {
    const token = this.take();
    if (token.string) return { kind: 'literal', value: token.text };
    if (/^(?:\d+\.?\d*|\.\d+)$/.test(token.text)) return { kind: 'literal', value: Number(token.text) };
    if (token.text === '(') {
      const expression = this.parseExpression();
      this.take(')');
      return expression;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(token.text)) return { kind: 'identifier', name: token.text };
    throw new Error(`Expression Arduino non supportée près de « ${token.text} ».`);
  }
}

function truth(value: ArduinoValue): boolean { return typeof value === 'number' ? value !== 0 : typeof value === 'boolean' ? value : Boolean(value); }
function number(value: ArduinoValue): number { return typeof value === 'number' ? value : typeof value === 'boolean' ? value ? 1 : 0 : Number(value) || 0; }
function pinName(value: ArduinoValue): string {
  const name = typeof value === 'string' ? value : String(Math.round(number(value)));
  if (/^D\d+$/.test(name)) return name.slice(1);
  if (/^A\d+$/.test(name)) return String(14 + Number(name.slice(1)));
  return name;
}
function pinNumber(value: ArduinoValue): number {
  const name = pinName(value);
  if (/^D\d+$/.test(name)) return Number(name.slice(1));
  if (/^A\d+$/.test(name)) return 14 + Number(name.slice(1));
  return Number(name) || 0;
}

export class ArduinoRuntime {
  private readonly setup: Statement[];
  private readonly loop: Statement[];
  private variables: Record<string, ArduinoValue> = { HIGH: 1, LOW: 0, OUTPUT: 1, INPUT: 0, true: true, false: false };
  private pins: ArduinoPinState = { digital: {}, pwm: {}, servo: {}, serial: [] };
  private started = false;
  private elapsedMs = 0;
  private sensorCm: number | null = null;

  constructor(code: string) {
    const program = new Parser(tokenize(code)).parseProgram();
    this.setup = program.setup;
    this.loop = program.loop;
  }

  get state(): ArduinoPinState {
    return { digital: { ...this.pins.digital }, pwm: { ...this.pins.pwm }, servo: { ...this.pins.servo }, serial: [...this.pins.serial] };
  }

  step(sensorCm: number | null, deltaMs = 16.67): ArduinoPinState {
    this.sensorCm = sensorCm;
    this.variables.distanceCm = sensorCm ?? 400;
    this.variables.duration = this.sensorCm === null ? 0 : this.sensorCm * 2 / 0.0343;
    if (!this.started) {
      this.started = true;
      this.executeBlock(this.setup);
    }
    this.executeBlock(this.loop);
    this.elapsedMs += deltaMs;
    if (this.pins.serial.length > 200) this.pins.serial.splice(0, this.pins.serial.length - 200);
    return this.state;
  }

  private executeBlock(statements: Statement[]): void {
    for (const statement of statements) this.execute(statement);
  }

  private execute(statement: Statement): void {
    switch (statement.kind) {
      case 'block': this.executeBlock(statement.statements); break;
      case 'declaration':
      case 'assignment': this.variables[statement.name] = this.evaluate(statement.value); break;
      case 'expression': this.evaluate(statement.value); break;
      case 'return': return;
      case 'if': this.execute(truth(this.evaluate(statement.condition)) ? statement.then : statement.otherwise ?? { kind: 'block', statements: [] }); break;
      case 'while': {
        let iterations = 0;
        while (truth(this.evaluate(statement.condition)) && iterations < MAX_STEPS) {
          this.execute(statement.body);
          iterations += 1;
        }
        if (iterations >= MAX_STEPS) throw new Error('Boucle Arduino trop longue : exécution interrompue par le sandbox.');
        break;
      }
    }
  }

  private evaluate(expression: Expr): ArduinoValue {
    switch (expression.kind) {
      case 'literal': return expression.value;
      case 'identifier':
        if (expression.name in this.variables) return this.variables[expression.name]!;
        if (/^D\d+$/.test(expression.name) || /^A\d+$/.test(expression.name)) return expression.name;
        return 0;
      case 'unary': {
        const value = this.evaluate(expression.value);
        if (expression.operator === '!') return !truth(value);
        if (expression.operator === '-') return -number(value);
        return number(value);
      }
      case 'binary': {
        if (expression.operator === '&&') return truth(this.evaluate(expression.left)) && truth(this.evaluate(expression.right));
        if (expression.operator === '||') return truth(this.evaluate(expression.left)) || truth(this.evaluate(expression.right));
        const left = this.evaluate(expression.left);
        const right = this.evaluate(expression.right);
        const a = number(left);
        const b = number(right);
        switch (expression.operator) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/': return b === 0 ? 0 : a / b;
          case '%': return b === 0 ? 0 : a % b;
          case '<': return a < b;
          case '>': return a > b;
          case '<=': return a <= b;
          case '>=': return a >= b;
          case '==': return left === right;
          case '!=': return left !== right;
          default: return 0;
        }
      }
      case 'call': return this.call(expression.name, expression.args.map((arg) => this.evaluate(arg)));
    }
  }

  private call(name: string, args: ArduinoValue[]): ArduinoValue {
    switch (name) {
      case 'pinMode': return 0;
      case 'digitalWrite': {
        const pin = pinName(args[0] ?? 0);
        this.pins.digital[pin] = number(args[1] ?? 0) ? 1 : 0;
        return 0;
      }
      case 'analogWrite': {
        const pin = pinName(args[0] ?? 0);
        this.pins.pwm[pin] = Math.max(0, Math.min(255, Math.round(number(args[1] ?? 0))));
        return 0;
      }
      case 'digitalRead': return this.pins.digital[pinName(args[0] ?? 0)] ?? 0;
      case 'analogRead': return Math.round((this.sensorCm ?? 400) * 4);
      case 'pulseIn': {
        // The physics worker supplies the distance from an actual Rapier ray.
        return this.sensorCm === null ? 0 : this.sensorCm * 2 / 0.0343;
      }
      case 'delay': this.elapsedMs += Math.max(0, number(args[0] ?? 0)); return 0;
      case 'Serial.begin': return 0;
      case 'Serial.println':
      case 'Serial.print': {
        const value = args.length ? args.map((arg) => typeof arg === 'string' ? arg : String(number(arg))).join(' ') : '';
        this.pins.serial.push(value);
        return 0;
      }
      case 'Servo.attach':
      case 'robotServo.attach':
      case 'servo.attach': return 0;
      case 'Servo.write':
      case 'robotServo.write':
      case 'servo.write': {
        const angle = Math.max(0, Math.min(180, number(args[0] ?? 90)));
        this.pins.servo[name === 'Servo.write' ? 'Servo' : 'robotServo'] = angle;
        return 0;
      }
      default: return 0;
    }
  }
}

export function validateArduinoCode(code: string): string | null {
  try { new ArduinoRuntime(code); return null; } catch (caught) { return caught instanceof Error ? caught.message : 'Code Arduino invalide.'; }
}
