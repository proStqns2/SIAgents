import { readFileSync } from 'node:fs';

const css = readFileSync('packages/tokens/src/theme.css', 'utf8');
const darkBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1];
const lightBlock = css.match(/:root\.theme-blueprint,[\s\S]*?\{([\s\S]*?)\}/)?.[1];
const studioBlock = css.match(/:root\.theme-studio,[\s\S]*?\{([\s\S]*?)\}/)?.[1];
const cathedralBlock = css.match(/:root\.theme-cathedral,[\s\S]*?\{([\s\S]*?)\}/)?.[1];
if (!darkBlock || !lightBlock || !studioBlock || !cathedralBlock) throw new Error('Blocs de tokens introuvables');

function colors(block) {
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1], match[2]]));
}
function luminance(hex) {
  const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function ratio(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

const pairs = [
  ['text-primary', 'surface-canvas'], ['text-primary', 'surface-panel'],
  ['text-secondary', 'surface-panel'], ['text-muted', 'surface-panel'],
  ['text-faint', 'surface-panel'], ['accent', 'surface-panel'],
  ['accent-contrast', 'accent'], ['danger', 'surface-panel'],
  ['danger-contrast', 'danger'], ['success', 'surface-panel'], ['warning', 'surface-panel'],
];
let failures = 0;
for (const [name, block] of [['Obsidian', colors(darkBlock)], ['Blueprint', colors(lightBlock)], ['Studio', colors(studioBlock)], ['Cathédrale', colors(cathedralBlock)]]) {
  console.log(name);
  for (const [foreground, background] of pairs) {
    const value = ratio(block[foreground], block[background]);
    const pass = value >= 4.5;
    if (!pass) failures += 1;
    console.log(`  ${foreground} / ${background}: ${value.toFixed(2)}:1 ${pass ? 'AA' : 'ÉCHEC'}`);
  }
}
if (failures) throw new Error(`${failures} couple(s) de contrastes sous AA`);
