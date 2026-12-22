interface Props { value: string; onChange: (value: string) => void; disabled?: boolean }
export default function PatternInput({ value, onChange, disabled }: Props) {
  function toggle(n: string) {
    if (disabled) return;
    onChange(value.includes(n) ? value.replace(n, '') : (value + n).slice(0, 9));
  }
  return <div className="mx-auto grid w-48 grid-cols-3 gap-3 rounded-2xl bg-slate-100 p-4" aria-label="Grafik kalit nuqtalari">
    {Array.from({ length: 9 }, (_, i) => String(i + 1)).map(n => <button key={n} type="button" disabled={disabled} onClick={() => toggle(n)} aria-label={`${n}-nuqta`} aria-pressed={value.includes(n)} className={`flex aspect-square items-center justify-center rounded-full border-2 text-sm font-bold transition ${value.includes(n) ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-500'} disabled:opacity-60`}>{n}</button>)}
    <button type="button" onClick={() => onChange('')} className="col-span-3 rounded-lg py-1 text-xs font-semibold text-slate-600">Tozalash</button>
  </div>;
}
