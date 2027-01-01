import type { MechParameter } from '@nexus-cad/unified-kernel';
import parseCadamCustomizer, { type Parameter as CadamParameter } from './cadam-customizer';
import { parseScadParameters } from './scad-parser';

const IDENTIFIER = /^[a-z][a-z0-9_]{0,63}$/;

function unitFor(name: string): string | undefined {
  if (/angle|rotation|tilt/i.test(name)) return 'deg';
  if (/length|width|height|depth|diameter|radius|thickness|module|pitch|clearance|offset|size|distance|gap|wall|tooth|teeth/i.test(name)) return 'mm';
  return undefined;
}

function cssColorToHex(value: string): string | null {
  if (/^#[0-9a-fA-F]{6}$/.test(value)) return value.toLowerCase();
  // CADAM accepts CSS named colors. Reuse the browser's own color parser;
  // Node tests and SSR simply keep the string as a one-option select.
  if (typeof document === 'undefined') return null;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return null;
  const sentinel = '#010203';
  context.fillStyle = sentinel;
  const before = context.fillStyle;
  context.fillStyle = value;
  const normalized = context.fillStyle;
  if (normalized === before && value.trim().toLowerCase() !== sentinel) return null;
  const match = /^#([0-9a-f]{6})$/i.exec(normalized);
  return match ? `#${match[1]!.toLowerCase()}` : null;
}

function toMechParameter(parameter: CadamParameter): MechParameter | null {
  if (!IDENTIFIER.test(parameter.name)) return null;
  const base = {
    name: parameter.name,
    label: parameter.displayName,
    ...(parameter.group ? { group: parameter.group } : {}),
    ...(unitFor(parameter.name) ? { unit: unitFor(parameter.name) } : {}),
  };
  if (parameter.type === 'number' && typeof parameter.value === 'number') {
    return {
      ...base,
      type: 'number',
      value: parameter.value,
      ...(parameter.range?.min !== undefined ? { min: parameter.range.min } : {}),
      ...(parameter.range?.max !== undefined ? { max: parameter.range.max } : {}),
      ...(parameter.range?.step !== undefined && parameter.range.step > 0 ? { step: parameter.range.step } : {}),
    };
  }
  if (parameter.type === 'boolean' && typeof parameter.value === 'boolean') {
    return { ...base, type: 'boolean', value: parameter.value };
  }
  if (typeof parameter.value !== 'string') return null;
  const options = parameter.options?.filter((option): option is { value: string; label?: string } => typeof option.value === 'string') ?? [];
  if (options.length > 0 && options.some((option) => option.value === parameter.value)) {
    return {
      ...base,
      type: 'select',
      value: parameter.value,
      options: options.map((option) => ({ value: option.value, label: option.label ?? option.value })),
    };
  }
  const color = cssColorToHex(parameter.value);
  if (color) {
    return { ...base, type: 'color', value: color };
  }
  // The SIAgents schema has no free-text parameter variant. A one-option
  // select preserves the exact OpenSCAD string without dropping the setting.
  return {
    ...base,
    type: 'select',
    value: parameter.value,
    options: [{ value: parameter.value, label: parameter.value }],
  };
}

/**
 * Merge CADAM's Customizer metadata with SIAgents' more defensive parser.
 * CADAM wins on name collisions when its conversion is valid so enum labels,
 * ranges and CSS colors are not hidden by the more limited SIAgents parser.
 * SIAgents entries remain the fallback for names CADAM cannot convert.
 */
export function parseCadamParameters(code: string): MechParameter[] {
  const merged = new Map<string, MechParameter>();
  for (const parameter of parseScadParameters(code)) merged.set(parameter.name, parameter);
  try {
    for (const parameter of parseCadamCustomizer(code)) {
      const converted = toMechParameter(parameter);
      if (converted) merged.set(converted.name, converted);
    }
  } catch {
    // A malformed AI artifact must still be editable in the code panel. The
    // defensive SIAgents parser above remains available in that case.
  }
  return [...merged.values()];
}
