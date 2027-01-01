import { useMemo, type MouseEvent } from 'react';
import type { MonteCarloResult, PercentileSeries } from './engine/monteCarlo';
import type { MechanicsSample, SimulationResult } from './engine/types';

interface Series {
  values: number[];
  color: string;
  label: string;
  dashed?: boolean;
}

interface ChartFrameProps {
  title: string;
  times: number[];
  series: Series[];
  currentTime: number;
  currentValues: number[];
  envelope?: PercentileSeries;
  onSeek?: (time: number) => void;
  phase?: { x: number[]; y: number[]; currentX: number; currentY: number; xLabel: string; yLabel: string };
}

const WIDTH = 410;
const HEIGHT = 155;
const PAD = { left: 38, right: 10, top: 24, bottom: 25 };

function extent(values: number[]): [number, number] {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return [0, 1];
  let min = Math.min(...finite);
  let max = Math.max(...finite);
  if (min === max) { min -= 1; max += 1; }
  const margin = (max - min) * 0.08;
  return [min - margin, max + margin];
}

function linePath(times: number[], values: number[], x: (time: number) => number, y: (value: number) => number): string {
  return values.map((value, index) => {
    const time = times[index] ?? 0;
    return `${index === 0 ? 'M' : 'L'}${x(time).toFixed(2)},${y(value).toFixed(2)}`;
  }).join(' ');
}

function ChartFrame({ title, times, series, currentTime, currentValues, envelope, onSeek, phase }: ChartFrameProps) {
  const allValues = series.flatMap((item) => item.values);
  if (envelope) allValues.push(...envelope.p10, ...envelope.p90);
  if (phase) allValues.push(...phase.x, ...phase.y);
  const [minX, maxX] = phase ? extent(phase.x) : extent(times);
  const [minY, maxY] = phase ? extent(phase.y) : extent(allValues);
  const x = (value: number) => PAD.left + (value - minX) / (maxX - minX) * (WIDTH - PAD.left - PAD.right);
  const y = (value: number) => HEIGHT - PAD.bottom - (value - minY) / (maxY - minY) * (HEIGHT - PAD.top - PAD.bottom);
  const cursorX = phase ? 0 : x(currentTime);
  const seek = (event: MouseEvent<SVGSVGElement>) => {
    if (!onSeek || phase) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
    onSeek(minX + ratio * (maxX - minX));
  };
  const phasePath = phase ? phase.x.map((value, index) => `${index === 0 ? 'M' : 'L'}${x(value).toFixed(2)},${y(phase.y[index] ?? 0).toFixed(2)}`).join(' ') : '';
  const envelopePath = envelope && !phase ? (() => {
    const upper = envelope.p90.map((value, index) => `${x(times[index] ?? 0).toFixed(2)},${y(value).toFixed(2)}`);
    const lower = envelope.p10.map((value, index) => `${x(times[index] ?? 0).toFixed(2)},${y(value).toFixed(2)}`).reverse();
    return `M${upper.join(' L')} L${lower.join(' L')} Z`;
  })() : '';

  return <section className="mechanics-chart" data-chart={title}>
    <div className="mechanics-chart-heading"><strong>{title}</strong><span>{phase ? `${phase.xLabel} / ${phase.yLabel}` : `${minX.toFixed(2)} … ${maxX.toFixed(2)}`}</span></div>
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} onClick={seek} role="img" aria-label={title}>
      <rect x={PAD.left} y={PAD.top} width={WIDTH - PAD.left - PAD.right} height={HEIGHT - PAD.top - PAD.bottom} fill="var(--surface-input)" stroke="var(--border)" strokeWidth={0.7} />
      {[0.25, 0.5, 0.75].map((ratio) => <line key={ratio} x1={PAD.left} x2={WIDTH - PAD.right} y1={PAD.top + ratio * (HEIGHT - PAD.top - PAD.bottom)} y2={PAD.top + ratio * (HEIGHT - PAD.top - PAD.bottom)} stroke="var(--border)" strokeWidth={0.5} />)}
      {envelopePath ? <path d={envelopePath} fill="var(--accent)" opacity={0.12} /> : null}
      {envelope ? <path d={linePath(times, envelope.p50, x, y)} fill="none" stroke="var(--accent)" strokeWidth={1} strokeDasharray="4 3" opacity={0.8} /> : null}
      {phase ? <path d={phasePath} fill="none" stroke="var(--accent)" strokeWidth={1.7} /> : series.map((item) => <path key={item.label} d={linePath(times, item.values, x, y)} fill="none" stroke={item.color} strokeWidth={1.5} strokeDasharray={item.dashed ? '5 3' : undefined} />)}
      {!phase && currentTime >= minX && currentTime <= maxX ? <line x1={cursorX} x2={cursorX} y1={PAD.top} y2={HEIGHT - PAD.bottom} stroke="var(--warning)" strokeWidth={1.2} /> : null}
      {phase ? <circle cx={x(phase.currentX)} cy={y(phase.currentY)} r={4} fill="var(--warning)" /> : currentValues.map((value, index) => {
        const item = series[index];
        if (!item || value === undefined || !Number.isFinite(value)) return null;
        return <circle key={item.label} cx={cursorX} cy={y(value)} r={3} fill={item.color} />;
      })}
      <text x={4} y={14} fill="var(--text-faint)" fontSize={9}>{phase ? phase.yLabel : 'valeur'}</text>
      <text x={WIDTH - PAD.right} y={HEIGHT - 6} textAnchor="end" fill="var(--text-faint)" fontSize={9}>{phase ? phase.xLabel : 't (s)'}</text>
    </svg>
    <div className="mechanics-chart-legend">{series.map((item) => <span key={item.label}><i style={{ background: item.color }} />{item.label}</span>)}{envelope ? <span><i className="envelope" />P10–P90</span> : null}</div>
  </section>;
}

function resample(times: number[], values: number[], targetTimes: number[]): number[] {
  if (times.length === 0) return targetTimes.map(() => 0);
  return targetTimes.map((target) => {
    if (target <= (times[0] ?? 0)) return values[0] ?? 0;
    const lastTime = times[times.length - 1] ?? target;
    if (target >= lastTime) return values[values.length - 1] ?? 0;
    let low = 0;
    let high = times.length - 1;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if ((times[middle] ?? 0) < target) low = middle;
      else high = middle;
    }
    const a = times[low] ?? target;
    const b = times[high] ?? a;
    const amount = b === a ? 0 : (target - a) / (b - a);
    return (values[low] ?? 0) + ((values[high] ?? values[low] ?? 0) - (values[low] ?? 0)) * amount;
  });
}

function downsample<T>(values: T[], maximum = 180): T[] {
  if (values.length <= maximum) return values;
  const stride = Math.ceil(values.length / maximum);
  return values.filter((_, index) => index % stride === 0 || index === values.length - 1);
}

export function MechanicsCharts({ result, monteCarlo, currentTime, sample, onSeek }: {
  result: SimulationResult;
  monteCarlo: MonteCarloResult | null;
  currentTime: number;
  sample: MechanicsSample;
  onSeek: (time: number) => void;
}) {
  const samples = useMemo(() => downsample(result.samples), [result]);
  const times = samples.map((item) => item.t);
  const label = result.scene.presetType === 'pendulum' ? 'θ' : result.scene.presetType === 'projectile' || result.scene.presetType === 'custom' ? 'y' : 'x';
  const position = samples.map((item) => item.primary.value);
  const velocity = samples.map((item) => item.primary.velocity);
  const acceleration = samples.map((item) => item.primary.acceleration);
  const kinetic = samples.map((item) => item.kineticEnergy);
  const potential = samples.map((item) => item.potentialEnergy);
  const mechanical = samples.map((item) => item.mechanicalEnergy);
  const dissipated = samples.map((item) => item.dissipatedWork);
  const mcPosition = monteCarlo?.position;
  const positionTimes = monteCarlo ? monteCarlo.times : times;
  const chartPosition = monteCarlo ? resample(times, position, positionTimes) : position;

  return <div className="mechanics-charts" data-testid="mechanics-charts">
    <ChartFrame title={`${label}(t) · position`} times={positionTimes} series={[{ values: chartPosition, color: '#3B82F6', label }] } envelope={mcPosition} currentTime={currentTime} currentValues={[sample.primary.value]} onSeek={onSeek} />
    <ChartFrame title="Vitesse & accélération" times={times} series={[{ values: velocity, color: '#10B981', label: `v(${label})` }, { values: acceleration, color: '#EC4899', label: `a(${label})`, dashed: true }]} currentTime={currentTime} currentValues={[sample.primary.velocity, sample.primary.acceleration]} onSeek={onSeek} />
    <ChartFrame title="Énergies & dissipation" times={times} series={[{ values: kinetic, color: '#3B82F6', label: 'Ec' }, { values: potential, color: '#F59E0B', label: 'Ep' }, { values: mechanical, color: '#10B981', label: 'Em' }, { values: dissipated, color: '#EF4444', label: 'Wfrot' }]} currentTime={currentTime} currentValues={[sample.kineticEnergy, sample.potentialEnergy, sample.mechanicalEnergy, sample.dissipatedWork]} onSeek={onSeek} />
    <ChartFrame title={`Portrait de phase (${label}, ${label}̇)`} times={times} series={[]} currentTime={currentTime} currentValues={[]} phase={{ x: position, y: velocity, currentX: sample.primary.value, currentY: sample.primary.velocity, xLabel: label, yLabel: `d${label}/dt` }} />
  </div>;
}
