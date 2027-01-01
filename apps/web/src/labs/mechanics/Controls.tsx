import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';

export function NumberField({ label, value, onChange, min, max, step = 0.1, unit, disabled = false }: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return <div className="mechanics-number-field">
    <div className="mechanics-number-label"><label htmlFor={id}>{label}</label>{unit ? <span>{unit}</span> : null}</div>
    <div className="mechanics-number-input-row">
      <input id={id} type="number" value={Number.isFinite(value) ? value : ''} min={min} max={max} step={step} disabled={disabled} onChange={(event) => {
        if (event.target.value === '') return;
        const next = event.target.valueAsNumber;
        if (Number.isFinite(next)) onChange(next);
      }} />
      <input aria-label={`${label} · curseur`} type="range" value={value} min={min} max={max} step={step} disabled={disabled} onChange={(event) => onChange(event.target.valueAsNumber)} />
    </div>
  </div>;
}

export function SelectField({ label, value, options, onChange }: {
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return <label className="mechanics-select-field" htmlFor={id}><span>{label}</span><select id={id} value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}

export function ResizeHandle({ label, onResize }: { label: string; onResize: (delta: number) => void }) {
  const start = useRef<number | null>(null);
  const down = (event: PointerEvent<HTMLDivElement>) => {
    start.current = event.clientX;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (start.current === null) return;
    onResize(event.clientX - start.current);
    start.current = event.clientX;
  };
  const up = () => { start.current = null; };
  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); onResize(-16); }
    if (event.key === 'ArrowRight') { event.preventDefault(); onResize(16); }
  };
  return <div className="mechanics-resize-handle" role="separator" aria-label={label} aria-orientation="vertical" tabIndex={0} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={keyDown} />;
}
