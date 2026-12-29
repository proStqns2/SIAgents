import { mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import sharp from 'sharp';

const output = path.resolve('apps/web/public/assets/theme');
const frames = path.resolve('.cache/theme-frames');
await mkdir(output, { recursive: true });
await mkdir(frames, { recursive: true });

const C = {
  black: '#030406', deep: '#06080c', panel: '#0a0d13', line: '#243447',
  muted: '#58738c', text: '#e7edf5', accent: '#9bd3ff', blue: '#72b9f5', white: '#ffffff',
};

function defs() {
  return `<defs>
    <pattern id="grid" width="80" height="80" patternUnits="userSpaceOnUse"><path d="M80 0H0V80" fill="none" stroke="${C.line}" stroke-width="1" opacity=".42"/></pattern>
    <pattern id="micro" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="${C.line}" stroke-width=".6" opacity=".22"/></pattern>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.blue}" stop-opacity=".32"/><stop offset=".45" stop-color="${C.blue}" stop-opacity=".09"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/></radialGradient>
    <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${C.accent}" stop-opacity=".24"/><stop offset=".48" stop-color="${C.panel}" stop-opacity=".88"/><stop offset="1" stop-color="${C.blue}" stop-opacity=".08"/></linearGradient>
    <linearGradient id="edge" x1="0" y1="0" x2="1" y2="0"><stop stop-color="${C.blue}" stop-opacity="0"/><stop offset=".5" stop-color="${C.accent}"/><stop offset="1" stop-color="${C.blue}" stop-opacity="0"/></linearGradient>
    <filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="9" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="24"/></filter>
  </defs>`;
}

function documentSvg(width, height, body, viewBox = `0 0 ${width} ${height}`) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}">${defs()}<rect width="100%" height="100%" fill="${C.black}"/>${body}</svg>`;
}

function base(width, height, extra = '') {
  return `<rect width="${width}" height="${height}" fill="url(#micro)"/><rect width="${width}" height="${height}" fill="url(#grid)" opacity=".48"/><ellipse cx="${width * .72}" cy="${height * .12}" rx="${width * .55}" ry="${height * .7}" fill="url(#halo)"/>${extra}`;
}

function cross(x, y, size = 12, color = C.muted) {
  return `<path d="M${x - size} ${y}H${x + size}M${x} ${y - size}V${y + size}" stroke="${color}" stroke-width="1" opacity=".65"/>`;
}

function heroSvg(width, height, phase = 0) {
  const scale = width / 1920;
  const shift = Math.sin(phase) * 12;
  const body = `${base(width, height)}
    <g transform="translate(${1120 * scale} ${150 * scale + shift}) rotate(-18 ${420 * scale} ${330 * scale})" fill="none" stroke-linejoin="round">
      <path d="M80 510L390 80L760 250L450 680Z" fill="url(#metal)" stroke="${C.accent}" stroke-width="2" opacity=".9"/>
      <path d="M390 80L450 680M80 510L760 250M170 400L650 160M250 540L710 320" stroke="${C.blue}" stroke-width="1.2" opacity=".65"/>
      <path d="M390 80L510 20L760 250L640 330Z" fill="${C.panel}" fill-opacity=".7" stroke="${C.accent}" stroke-width="1.5"/>
      <path d="M450 680L640 330L760 250" stroke="${C.accent}" stroke-width="2" filter="url(#glow)"/>
      <ellipse cx="425" cy="370" rx="230" ry="115" transform="rotate(-18 425 370)" stroke="${C.blue}" stroke-width="1" stroke-dasharray="8 14" opacity=".7"/>
      <ellipse cx="425" cy="370" rx="290" ry="145" transform="rotate(-18 425 370)" stroke="${C.muted}" stroke-width="1" opacity=".45"/>
    </g>
    <g fill="none" stroke="${C.accent}" opacity=".72">
      <path d="M${120 * scale} ${820 * scale}H${700 * scale}" stroke="url(#edge)"/>
      <path d="M${1040 * scale} ${890 * scale}H${1780 * scale}" stroke="url(#edge)"/>
      <circle cx="${1600 * scale}" cy="${230 * scale}" r="${86 * scale}" stroke-dasharray="3 12"/>
      <circle cx="${1600 * scale}" cy="${230 * scale}" r="${58 * scale}" opacity=".45"/>
    </g>
    ${cross(160 * scale, 180 * scale, 18 * scale)}${cross(1760 * scale, 820 * scale, 18 * scale)}${cross(960 * scale, 110 * scale, 12 * scale)}
    <g fill="${C.text}" font-family="Arial, sans-serif" letter-spacing="${4 * scale}">
      <text x="${120 * scale}" y="${110 * scale}" font-size="${15 * scale}" opacity=".72">NEXUS / OBSIDIAN RIM-LIGHT</text>
      <text x="${120 * scale}" y="${140 * scale}" font-size="${10 * scale}" fill="${C.muted}">DETERMINISTIC ENGINEERING ENVIRONMENT</text>
    </g>
    <path d="M${120 * scale} ${970 * scale}H${1800 * scale}" stroke="${C.line}"/>
    <text x="${120 * scale}" y="${1010 * scale}" fill="${C.muted}" font-family="monospace" font-size="${11 * scale}" letter-spacing="${2 * scale}">RIM / COLD HALO / 01</text>`;
  return documentSvg(width, height, body);
}

function coverSvg(kind, width = 1600, height = 900) {
  const s = width / 1600;
  let motif = '';
  if (kind === 'cad-2d') {
    motif = `<g transform="translate(360 130)" fill="none" stroke="${C.accent}" stroke-width="2"><rect x="120" y="100" width="650" height="430" opacity=".8"/><circle cx="445" cy="315" r="145"/><path d="M120 100L770 530M770 100L120 530M445 100V530M120 315H770" stroke="${C.muted}" stroke-dasharray="8 12"/><path d="M120 580V650M770 580V650M120 625H770" stroke="${C.blue}"/><path d="M180 160H710M180 470H710" stroke="${C.blue}" opacity=".5"/></g>`;
  } else if (kind === 'cad-3d') {
    motif = `<g transform="translate(380 110)" stroke-linejoin="round"><path d="M160 420L400 100L720 250L480 610Z" fill="url(#metal)" stroke="${C.accent}" stroke-width="3"/><path d="M400 100L480 610M160 420L720 250M250 300L610 170M330 510L690 350" fill="none" stroke="${C.blue}" stroke-width="2"/><path d="M400 100L530 30L720 250L590 340Z" fill="${C.panel}" stroke="${C.accent}" stroke-width="2"/><path d="M480 610L590 340L720 250" fill="none" stroke="${C.accent}" stroke-width="3" filter="url(#glow)"/><ellipse cx="440" cy="360" rx="280" ry="130" transform="rotate(-20 440 360)" fill="none" stroke="${C.muted}" stroke-dasharray="10 16"/></g>`;
  } else if (kind === 'mechanical') {
    motif = `<g transform="translate(800 450)" fill="none" stroke="${C.accent}"><circle r="190" stroke-width="3"/><circle r="120" stroke="${C.blue}" stroke-width="2"/><circle r="42" stroke-width="3"/>${Array.from({ length: 12 }, (_, i) => `<path d="M0 -230V-185" transform="rotate(${i * 30})" stroke-width="14"/>`).join('')}<path d="M-520 170L-170 0L230 160L510 -80" stroke="${C.blue}" stroke-width="12" stroke-linecap="round"/><circle cx="-520" cy="170" r="35" fill="${C.panel}" stroke-width="3"/><circle cx="230" cy="160" r="35" fill="${C.panel}" stroke-width="3"/></g>`;
  } else if (kind === 'electronics') {
    motif = `<g transform="translate(220 130)" fill="none" stroke="${C.accent}" stroke-width="3"><path d="M80 100H420V260H720V420H1050M80 500H300V340H560V620H900V300H1200M420 260V80H800M300 500V700H700" stroke-linejoin="round"/>${[[80,100],[420,260],[720,420],[1050,420],[80,500],[300,340],[560,620],[900,620],[900,300],[1200,300],[800,80],[700,700]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="13" fill="${C.panel}"/><circle cx="${x}" cy="${y}" r="4" fill="${C.accent}" stroke="none"/>`).join('')}<rect x="510" y="230" width="170" height="110" rx="8" stroke="${C.blue}"/><path d="M545 285H645M595 255V315" stroke="${C.blue}"/></g>`;
  } else if (kind === 'aerospace') {
    motif = `<g transform="translate(800 450)" fill="none" stroke="${C.accent}"><ellipse rx="570" ry="220" transform="rotate(-18)" stroke-width="2" stroke-dasharray="12 18"/><ellipse rx="420" ry="150" transform="rotate(28)" stroke="${C.blue}" opacity=".6"/><path d="M-420 90L-80 -30L80 -180L160 -40L430 40L160 90L80 190L-80 50Z" fill="url(#metal)" stroke-width="3"/><path d="M-80 -30L160 90M80 -180L80 190" stroke="${C.blue}" stroke-width="2"/><circle cx="480" cy="-170" r="18" fill="${C.accent}" filter="url(#glow)"/></g>`;
  } else {
    motif = `<g transform="translate(230 150)" fill="none" stroke="${C.accent}" stroke-width="3"><path d="M120 180H420L700 80M420 180L700 300M700 80L1030 180M700 300L1030 180M1030 180L1240 80M1030 180L1240 300" stroke-linecap="round"/>${[[120,180,'trigger'],[420,180,'code'],[700,80,'solver'],[700,300,'viewport'],[1030,180,'condition'],[1240,80,'respond'],[1240,300,'respond']].map(([x,y,label]) => `<rect x="${Number(x)-65}" y="${Number(y)-42}" width="130" height="84" rx="12" fill="${C.panel}"/><circle cx="${Number(x)+45}" cy="${Number(y)-25}" r="6" fill="${C.accent}" stroke="none"/><text x="${x}" y="${Number(y)+7}" text-anchor="middle" fill="${C.text}" stroke="none" font-family="monospace" font-size="14">${label}</text>`).join('')}</g>`;
  }
  const body = `${base(width, height)}${motif}<path d="M${100*s} ${780*s}H${1500*s}" stroke="url(#edge)"/><text x="${100*s}" y="${830*s}" fill="${C.text}" font-family="Arial, sans-serif" font-size="${18*s}" letter-spacing="${4*s}">NEXUS / ${kind.toUpperCase()}</text><text x="${100*s}" y="${860*s}" fill="${C.muted}" font-family="monospace" font-size="${11*s}" letter-spacing="${2*s}">OBSIDIAN RIM-LIGHT / ENGINEERING SYSTEM</text>`;
  return documentSvg(width, height, body);
}

function ogSvg() {
  const body = `${base(1200, 630)}
    <g transform="translate(690 70)" fill="none" stroke="${C.accent}" stroke-linejoin="round">
      <path d="M40 360L250 60L500 190L290 510Z" fill="url(#metal)" stroke-width="3"/>
      <path d="M250 60L290 510M40 360L500 190M120 250L400 140M180 430L460 290" stroke="${C.blue}" stroke-width="2"/>
      <path d="M250 60L340 20L500 190L410 260Z" fill="${C.panel}" stroke-width="2"/>
      <ellipse cx="270" cy="280" rx="240" ry="110" transform="rotate(-18 270 280)" stroke="${C.muted}" stroke-dasharray="9 14"/>
    </g>
    <text x="70" y="190" fill="${C.text}" font-family="Arial, sans-serif" font-size="64" font-weight="700" letter-spacing="8">NEXUS</text>
    <text x="74" y="250" fill="${C.accent}" font-family="monospace" font-size="20" letter-spacing="4">OBSIDIAN RIM-LIGHT</text>
    <text x="74" y="510" fill="${C.muted}" font-family="Arial, sans-serif" font-size="22">Concevoir avec précision.</text>`;
  return documentSvg(1200, 630, body);
}

const logoMark = (glow = false) => `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><defs>${glow ? `<filter id="g"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>` : ''}</defs><rect x="4" y="4" width="120" height="120" rx="26" fill="${C.deep}" stroke="${glow ? C.accent : C.text}" stroke-width="2"/><g fill="none" stroke="${glow ? C.accent : C.text}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" ${glow ? 'filter="url(#g)"' : ''}><path d="M32 91V37L96 91V37"/><path d="M32 64H96" opacity=".45"/><circle cx="64" cy="64" r="45" stroke-width="1" opacity=".35"/></g></svg>`;
await writeFile(path.join(output, 'logo.svg'), logoMark(false));
await writeFile(path.join(output, 'logo-glow.svg'), logoMark(true));
await writeFile(path.join(output, 'logo-mark.svg'), logoMark(true));
await writeFile(path.join(output, 'favicon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${C.black}"/><path d="M16 46V18L48 46V18" fill="none" stroke="${C.accent}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="32" cy="32" r="25" fill="none" stroke="${C.blue}" stroke-width="1" opacity=".45"/></svg>`);

for (const [width, height] of [[1920, 1080], [1280, 720]]) {
  const suffix = width === 1920 ? '1920' : '1280';
  await sharp(Buffer.from(heroSvg(width, height, 0))).webp({ quality: 88 }).toFile(path.join(output, `hero-${suffix}.webp`));
}
for (const kind of ['cad-2d', 'cad-3d', 'mechanical', 'electronics', 'aerospace', 'agents']) {
  await sharp(Buffer.from(coverSvg(kind))).webp({ quality: 86 }).toFile(path.join(output, `cover-${kind}.webp`));
}
await sharp(Buffer.from(ogSvg())).png().toFile(path.join(output, 'og-preview.png'));

const ffmpeg = process.env.FFMPEG_BIN;
if (!ffmpeg) throw new Error('FFMPEG_BIN est requis pour générer les MP4 (ou installez ffmpeg dans PATH).');
for (const [width, height] of [[1920, 1080], [1280, 720]]) {
  const suffix = width === 1920 ? '1920' : '1280';
  const frameDir = path.join(frames, suffix);
  await mkdir(frameDir, { recursive: true });
  for (let index = 0; index < 18; index += 1) {
    const filename = path.join(frameDir, `frame-${String(index).padStart(3, '0')}.png`);
    await sharp(Buffer.from(heroSvg(width, height, index / 18 * Math.PI * 2))).png().toFile(filename);
  }
  const result = spawnSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', '30', '-i', path.join(frameDir, 'frame-%03d.png'), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(output, `hero-${suffix}.mp4`)], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error(`FFmpeg a échoué pour hero-${suffix}.mp4`);
}
console.log(`Assets générés dans ${output}`);
