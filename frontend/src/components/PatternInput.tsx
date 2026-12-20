import { useRef } from 'react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export default function PatternInput({ value, onChange, disabled }: Props) {
  const drawing = useRef(false);

  function addPoint(n: string) {
    if (disabled || value.includes(n)) return;
    onChange(value + n);
  }

  function handleStart(e: React.PointerEvent<HTMLDivElement>) {
    if (disabled) return;

    const dot = (e.target as HTMLElement).closest('[data-pattern-dot]');
    if (!dot) return;

    e.preventDefault();
    drawing.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    onChange(dot.getAttribute('data-pattern-dot') || '');
  }

  function handleMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!drawing.current || disabled) return;

    const element = document.elementFromPoint(e.clientX, e.clientY);
    const dot = element?.closest('[data-pattern-dot]');
    const n = dot?.getAttribute('data-pattern-dot');

    if (n) addPoint(n);
  }

  function handleEnd() {
    drawing.current = false;
  }

  return (
    <div
      onPointerDown={handleStart}
      onPointerMove={handleMove}
      onPointerUp={handleEnd}
      onPointerCancel={handleEnd}
      className="mx-auto w-48 select-none touch-none rounded-2xl bg-slate-100 p-4"
      aria-label="Grafik kalit nuqtalari"
    >
      <div className="grid grid-cols-3 gap-3">
        {Array.from({ length: 9 }, (_, i) => String(i + 1)).map(n => (
          <div
            key={n}
            data-pattern-dot={n}
            aria-label={`${n}-nuqta`}
            className={`flex aspect-square items-center justify-center rounded-full border-[3px] text-sm font-bold transition-colors ${
              value.includes(n)
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-300 bg-white text-slate-500'
            } ${disabled ? 'opacity-60' : ''}`}
          >
            {n}
          </div>
        ))}
      </div>

      <button
        type="button"
        disabled={disabled}
        onPointerDown={e => e.stopPropagation()}
        onClick={() => onChange('')}
        className="mt-5 w-full rounded-lg py-2 text-xs font-semibold text-slate-600"
      >
        Tozalash
      </button>
    </div>
  );
}
