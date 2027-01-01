import type { MechParameter, MechParameterValue } from '@nexus-cad/unified-kernel';

export interface ScadAssignment {
  name: string;
  start: number;
  valueStart: number;
  valueEnd: number;
  end: number;
  annotation: string;
}

export interface ScadErrorLocation {
  message: string;
  line?: number;
  column?: number;
}

const IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * Replace comments and string contents with spaces while preserving offsets.
 * This lets the parser find real top-level assignments without ever evaluating
 * OpenSCAD source or being fooled by braces in comments/strings.
 */
export function maskScadSource(source: string): string {
  const output = source.split('');
  let index = 0;
  while (index < source.length) {
    const char = source[index]!;
    const next = source[index + 1];
    if (char === '"' || char === "'") {
      const quote = char;
      output[index] = ' ';
      index += 1;
      while (index < source.length) {
        const current = source[index]!;
        if (current === '\\') {
          output[index] = ' ';
          if (index + 1 < source.length && source[index + 1] !== '\n') output[index + 1] = ' ';
          index += 2;
          continue;
        }
        if (current === '\n') {
          index += 1;
          continue;
        }
        output[index] = ' ';
        index += 1;
        if (current === quote) break;
      }
      continue;
    }
    if (char === '/' && next === '/') {
      output[index] = ' ';
      output[index + 1] = ' ';
      index += 2;
      while (index < source.length && source[index] !== '\n') {
        output[index] = ' ';
        index += 1;
      }
      continue;
    }
    if (char === '/' && next === '*') {
      output[index] = ' ';
      output[index + 1] = ' ';
      index += 2;
      while (index < source.length) {
        if (source[index] === '*' && source[index + 1] === '/') {
          output[index] = ' ';
          output[index + 1] = ' ';
          index += 2;
          break;
        }
        if (source[index] !== '\n') output[index] = ' ';
        index += 1;
      }
      continue;
    }
    index += 1;
  }
  return output.join('');
}

function braceDepths(masked: string): number[] {
  const depths = new Array<number>(masked.length + 1);
  let depth = 0;
  for (let index = 0; index < masked.length; index += 1) {
    depths[index] = depth;
    const char = masked[index];
    // Assignments in for(...) headers, function calls and vector literals
    // are not top-level Customizer variables either.
    if (char === '{' || char === '(' || char === '[') depth += 1;
    if (char === '}' || char === ')' || char === ']') depth = Math.max(0, depth - 1);
  }
  depths[masked.length] = depth;
  return depths;
}

function annotationAt(source: string, end: number): string {
  const lineEnd = source.indexOf('\n', end);
  const tail = source.slice(end, lineEnd < 0 ? source.length : lineEnd);
  const match = /\/\/\s*\[([^\]]+)\]/.exec(tail) ?? /\/\*\s*\[([^\]]+)\]\s*\*\//.exec(tail);
  return match?.[1]?.trim() ?? '';
}

/** Find literal top-level assignments, including multi-line right hand sides. */
export function findScadAssignments(source: string): ScadAssignment[] {
  const masked = maskScadSource(source);
  const depths = braceDepths(masked);
  const assignments: ScadAssignment[] = [];
  const expression = /([a-zA-Z_][a-zA-Z0-9_]*)\s*=/g;
  let match: RegExpExecArray | null;
  while ((match = expression.exec(masked)) !== null) {
    const start = match.index;
    const name = match[1]!;
    let valueStart = start + match[0].length;
    // Skip whitespace in the original source, not whitespace produced by
    // maskScadSource for a quoted string (which must remain part of the RHS).
    while (valueStart < source.length && /\s/.test(source[valueStart]!)) valueStart += 1;
    if (depths[start] !== 0 || !IDENTIFIER.test(name) || name.startsWith('_')) continue;
    const previous = masked[start - 1];
    const next = masked[valueStart];
    if (previous === '=' || previous === '!' || previous === '<' || previous === '>' || next === '=') continue;
    const end = masked.indexOf(';', valueStart);
    if (end < 0) continue;
    // A brace at top level before the semicolon means this is not a simple
    // assignment statement (for example a malformed module declaration).
    const between = masked.slice(valueStart, end);
    if (/[{}]/.test(between)) continue;
    assignments.push({
      name,
      start,
      valueStart,
      valueEnd: end,
      end: end + 1,
      annotation: annotationAt(source, end + 1),
    });
    expression.lastIndex = end + 1;
  }
  return assignments;
}

function humanize(name: string): string {
  const words = name.replace(/_/g, ' ').trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : name;
}

function inferUnit(name: string): string | undefined {
  if (/(angle|rotation|tilt)/i.test(name)) return 'deg';
  if (/(length|width|height|depth|diameter|radius|thickness|module|pitch|clearance|offset|size|distance|gap|wall|module|tooth|teeth)/i.test(name)) return 'mm';
  return undefined;
}

function parseNumber(value: string): number | null {
  return NUMBER.test(value.trim()) ? Number(value.trim()) : null;
}

function parseQuotedString(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < 2) return null;
  const quote = trimmed[0];
  if ((quote !== '"' && quote !== "'") || trimmed.at(-1) !== quote) return null;
  if (quote === '"') {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return typeof parsed === 'string' ? parsed : null;
    } catch {
      return null;
    }
  }
  return trimmed.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\');
}

function colorFromArray(value: string): string | null {
  const match = /^\[\s*([^\]]+)\s*\]$/.exec(value.trim());
  if (!match) return null;
  const parts = match[1]!.split(',').map((part) => part.trim());
  if (parts.length < 3 || parts.length > 4 || parts.some((part) => parseNumber(part) === null)) return null;
  const channels = parts.slice(0, 3).map(Number);
  const scale = channels.some((channel) => channel > 1) ? 255 : 1;
  const hex = channels.map((channel) => Math.max(0, Math.min(255, Math.round(channel / scale * 255))).toString(16).padStart(2, '0')).join('');
  return `#${hex}`;
}

function normalizeColor(value: string): string | null {
  const stringValue = parseQuotedString(value);
  if (stringValue && /^#[0-9a-fA-F]{6}$/.test(stringValue)) return stringValue.toLowerCase();
  if (/^#[0-9a-fA-F]{6}$/.test(value.trim())) return value.trim().toLowerCase();
  return colorFromArray(value);
}

function groupFromAnnotation(annotation: string): string | undefined {
  const match = /^(?:group|g)\s*:\s*(.+)$/i.exec(annotation);
  return match?.[1]?.trim() || undefined;
}

function numericAnnotation(annotation: string): { min?: number; max?: number; step?: number } | null {
  const parts = annotation.split(':').map((part) => part.trim());
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => parseNumber(part) === null)) return null;
  const values = parts.map(Number);
  if (values.length === 2) {
    const min = values[0]!;
    const max = values[1]!;
    return { min, max, step: min === max ? 1 : Math.abs(max - min) / 100 };
  }
  const min = values[0]!;
  const step = values[1]!;
  const max = values[2]!;
  return { min, max, step: step > 0 ? step : undefined };
}

function selectAnnotation(annotation: string): string[] | null {
  if (!annotation || /color|boolean|group|^g\s*:/i.test(annotation)) return null;
  const parts = annotation.split(':').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2 || parts.some((part) => parseNumber(part) !== null)) return null;
  return parts;
}

function baseParameter(name: string, annotation: string): Pick<MechParameter, 'name' | 'label' | 'unit' | 'group'> {
  return {
    name,
    label: humanize(name),
    ...(inferUnit(name) ? { unit: inferUnit(name) } : {}),
    ...(groupFromAnnotation(annotation) ? { group: groupFromAnnotation(annotation) } : {}),
  };
}

function parameterFromAssignment(assignment: ScadAssignment, source: string): MechParameter | null {
  const rawValue = source.slice(assignment.valueStart, assignment.valueEnd).trim();
  const annotation = assignment.annotation;
  const base = baseParameter(assignment.name, annotation);
  const numeric = parseNumber(rawValue);
  const stringValue = parseQuotedString(rawValue);
  const color = normalizeColor(rawValue);
  const numericBounds = numericAnnotation(annotation);
  const isBoolean = rawValue === 'true' || rawValue === 'false' || /boolean/i.test(annotation);
  const options = selectAnnotation(annotation);

  if (numeric !== null || numericBounds) {
    if (numeric === null) return null;
    return {
      ...base,
      type: 'number',
      value: numeric,
      ...(numericBounds?.min !== undefined ? { min: numericBounds.min } : {}),
      ...(numericBounds?.max !== undefined ? { max: numericBounds.max } : {}),
      ...(numericBounds?.step !== undefined ? { step: numericBounds.step } : {}),
    };
  }
  if (isBoolean && (rawValue === 'true' || rawValue === 'false')) {
    return { ...base, type: 'boolean', value: rawValue === 'true' };
  }
  if (color && (/color/i.test(annotation) || stringValue !== null || rawValue.startsWith('['))) {
    return { ...base, type: 'color', value: color };
  }
  if (options && stringValue !== null && options.includes(stringValue)) {
    return {
      ...base,
      type: 'select',
      value: stringValue,
      options: options.map((option) => ({ value: option, label: option })),
    };
  }
  // Plain strings remain editable as a one-option select. This is preferable
  // to silently dropping a top-level Customizer variable from the panel.
  if (stringValue !== null && !rawValue.startsWith('[')) {
    return {
      ...base,
      type: 'select',
      value: stringValue,
      options: [{ value: stringValue, label: stringValue }],
    };
  }
  return null;
}

/** Parse OpenSCAD top-level variables and Customizer annotations. */
export function parseScadParameters(source: string): MechParameter[] {
  return findScadAssignments(source).flatMap((assignment) => {
    const parameter = parameterFromAssignment(assignment, source);
    return parameter ? [parameter] : [];
  });
}

export function hexToRgb(color: string): [number, number, number] {
  const match = /^#([0-9a-fA-F]{6})$/.exec(color);
  if (!match) throw new Error(`Couleur invalide : ${color}`);
  const value = Number.parseInt(match[1]!, 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((channel) => channel / 255) as [number, number, number];
}

/** Serialize a value as an OpenSCAD literal, never as JavaScript code. */
export function scadLiteral(value: MechParameterValue, type?: MechParameter['type']): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Une dimension doit être finie.');
    return String(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (type === 'color' && /^#[0-9a-fA-F]{6}$/.test(value)) {
    return `[${hexToRgb(value).map((channel) => Number(channel.toFixed(6))).join(',')}]`;
  }
  return JSON.stringify(value);
}

export function scadParameterArguments(parameters: MechParameter[], values: Record<string, MechParameterValue> = {}): string[] {
  return parameters.flatMap((parameter) => {
    if (!(parameter.name in values)) return [];
    return [`-D${parameter.name}=${scadLiteral(values[parameter.name]!, parameter.type)}`];
  });
}

/** Replace only the right hand side of known top-level assignments. */
export function withScadParameterValues(source: string, values: Record<string, MechParameterValue>, parameters?: MechParameter[]): string {
  const known = new Map((parameters ?? parseScadParameters(source)).map((parameter) => [parameter.name, parameter]));
  const assignments = findScadAssignments(source).filter((assignment) => known.has(assignment.name) && assignment.name in values);
  let output = source;
  for (const assignment of assignments.reverse()) {
    const parameter = known.get(assignment.name)!;
    const literal = scadLiteral(values[assignment.name]!, parameter.type);
    output = `${output.slice(0, assignment.valueStart)}${literal}${output.slice(assignment.valueEnd)}`;
  }
  return output;
}

export function parseOpenScadError(logs: string | string[]): ScadErrorLocation {
  const text = Array.isArray(logs) ? logs.join('\n') : logs;
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const errorLine = lines.find((line) => /ERROR:|WARNING:|syntax error|parse error|unknown module|not a 3[dD] object|no top level geometry/i.test(line)) ?? lines.at(-1) ?? 'Erreur OpenSCAD inconnue.';
  const location = /line\s+(\d+)(?:\s*,?\s*column\s+(\d+))?/i.exec(errorLine)
    ?? lines.map((line) => /line\s+(\d+)(?:\s*,?\s*column\s+(\d+))?/i.exec(line)).find(Boolean);
  const clean = errorLine.replace(/^ERROR:\s*/i, '').replace(/\s*line\s+\d+.*$/i, '').trim();
  return {
    message: clean || errorLine,
    ...(location?.[1] ? { line: Number(location[1]) } : {}),
    ...(location?.[2] ? { column: Number(location[2]) } : {}),
  };
}

/** Keep global library directives outside the generated projection module. */
export function createDxfProjectionCode(source: string): string {
  const masked = maskScadSource(source);
  const depths = braceDepths(masked);
  const imports: string[] = [];
  const body: string[] = [];
  let cursor = 0;
  const directive = /(?:include|use)\s*<[^>]+>/g;
  let match: RegExpExecArray | null;
  while ((match = directive.exec(masked)) !== null) {
    if (depths[match.index] !== 0) continue;
    const start = match.index;
    const end = directive.lastIndex;
    imports.push(source.slice(start, end));
    body.push(source.slice(cursor, start));
    cursor = end;
  }
  body.push(source.slice(cursor));
  return `${imports.join('\n')}\n\nmodule __mech_dxf_source__() {\n${body.join('').trim()}\n}\n\nprojection(cut = false) __mech_dxf_source__();\n`;
}
