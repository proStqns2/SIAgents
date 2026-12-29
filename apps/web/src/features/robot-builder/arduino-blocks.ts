import { createBlock, type RobotBlock } from './robot-types';

function functionBody(code: string, name: 'setup' | 'loop'): string | null {
  const match = new RegExp(`void\\s+${name}\\s*\\([^)]*\\)\\s*\\{`).exec(code);
  if (!match || match.index === undefined) return null;
  const open = match.index + match[0].length - 1;
  let depth = 1;
  let quote = false;
  for (let index = open + 1; index < code.length; index += 1) {
    const char = code[index]!;
    if (char === '"' && code[index - 1] !== '\\') quote = !quote;
    if (quote) continue;
    if (char === '{') depth += 1;
    if (char === '}') {
      depth -= 1;
      if (depth === 0) return code.slice(open + 1, index);
    }
  }
  return null;
}

function blockEnd(lines: string[], openIndex: number): number {
  let depth = 0;
  for (let index = openIndex; index < lines.length; index += 1) {
    for (const char of lines[index]!) {
      if (char === '{') depth += 1;
      if (char === '}') {
        depth -= 1;
        if (depth === 0) return index;
      }
    }
  }
  return -1;
}

function pin(value: string): string {
  const clean = value.trim();
  return /^D\d+$/.test(clean) || /^A\d+$/.test(clean) ? clean : `D${clean}`;
}

function parseStatements(source: string): RobotBlock[] | null {
  const lines = source.replace(/}\s*else\s*\{/g, '}\nelse {').split('\n');
  const result: RobotBlock[] = [];
  let lastTrigger: string | null = null;
  for (let index = 0; index < lines.length;) {
    const line = lines[index]!.trim();
    if (!line || line === '}' || line.startsWith('#')) { index += 1; continue; }
    const ifMatch = line.match(/^if\s*\(\s*distanceCm\s*(<|>)\s*([\d.]+)\s*\)\s*\{/);
    if (ifMatch) {
      const close = blockEnd(lines, index);
      if (close < 0) return null;
      const condition = createBlock('if');
      condition.operator = ifMatch[1] as '<' | '>';
      condition.value = Number(ifMatch[2]);
      const thenBlocks = parseStatements(lines.slice(index + 1, close).join('\n'));
      if (!thenBlocks) return null;
      condition.children = thenBlocks;
      let finalClose = close;
      const closing = lines[close]!.trim();
      if (closing.includes('else')) {
        const elseClose = blockEnd(lines, close);
        if (elseClose < 0) return null;
        const elseBlocks = parseStatements(lines.slice(close + 1, elseClose).join('\n'));
        if (!elseBlocks) return null;
        condition.elseChildren = elseBlocks;
        finalClose = elseClose;
      } else if (lines[close + 1]?.trim() === 'else {') {
        const elseClose = blockEnd(lines, close + 1);
        if (elseClose < 0) return null;
        const elseBlocks = parseStatements(lines.slice(close + 2, elseClose).join('\n'));
        if (!elseBlocks) return null;
        condition.elseChildren = elseBlocks;
        finalClose = elseClose;
      }
      result.push(condition);
      index = finalClose + 1;
      continue;
    }
    if (line.includes('pulseIn')) {
      const echo = line.match(/pulseIn\s*\(\s*([^,]+)/)?.[1]?.trim();
      if (!echo || !lastTrigger) return null;
      const read = createBlock('read-ultrasonic');
      read.pin = pin(lastTrigger);
      read.echoPin = pin(echo);
      result.push(read);
      lastTrigger = null;
      index += 1;
      continue;
    }
    const trigger = line.match(/^digitalWrite\s*\(\s*([^,]+),\s*(LOW|HIGH)\s*\)/);
    if (trigger) {
      if (trigger[2] === 'HIGH') lastTrigger = trigger[1]!.trim();
      index += 1;
      continue;
    }
    const motor = line.match(/^analogWrite\s*\(\s*([^,]+),\s*([^)]+)\)/);
    if (motor) {
      const block = createBlock('motor');
      block.pin = pin(motor[1]!);
      block.directionPins = block.pin === 'D6' ? ['D4', 'D7'] : ['D2', 'D3'];
      block.value = Number(motor[2]);
      result.push(block);
      index += 1;
      continue;
    }
    const servo = line.match(/^(?:robotServo|Servo)\.write\s*\(\s*([^)]+)\)/);
    if (servo) {
      const block = createBlock('servo');
      block.value = Number(servo[1]);
      result.push(block);
      index += 1;
      continue;
    }
    const wait = line.match(/^delay\s*\(\s*([^)]+)\)/);
    if (wait) {
      const block = createBlock('wait');
      block.value = Number(wait[1]);
      result.push(block);
      index += 1;
      continue;
    }
    const serial = line.match(/^Serial\.println\s*\(\s*("(?:[^"\\]|\\.)*"|[^)]+)\)/);
    if (serial) {
      const block = createBlock('serial');
      block.raw = !serial[1]!.startsWith('"');
      try { block.value = serial[1]!.startsWith('"') ? JSON.parse(serial[1]!) as string : serial[1]!; }
      catch { return null; }
      result.push(block);
      index += 1;
      continue;
    }
    // Setup and sensor bookkeeping statements are represented by their owning
    // visual block; they do not need a second visual node.
    if (/^(pinMode|Serial\.begin|unsigned\s+long|float|int|double|digitalWrite|robotServo\.attach|Servo\.attach)/.test(line)) {
      index += 1;
      continue;
    }
    return null;
  }
  return result;
}

/** Parse the supported Arduino subset back into editable visual blocks. */
export function parseArduinoBlocks(code: string): RobotBlock[] | null {
  const setup = functionBody(code, 'setup');
  const loop = functionBody(code, 'loop');
  if (setup === null || loop === null) return null;
  const setupChildren = parseStatements(setup);
  const loopChildren = parseStatements(loop);
  if (!setupChildren || !loopChildren) return null;
  const setupBlock = { ...createBlock('setup'), id: 'setup-root', children: setupChildren };
  const loopBlock = { ...createBlock('loop'), id: 'loop-root', children: loopChildren };
  return [setupBlock, loopBlock];
}
