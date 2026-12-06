import type { ReactNode } from 'react';

type Tone = 'slate' | 'blue' | 'green' | 'amber' | 'red' | 'violet';

const TONE: Record<
  Tone,
  {
    cardBg: string;
    border: string;
    iconBox: string;
    valueText: string;
    labelText: string;
    subText: string;
  }
> = {
  slate: {
    cardBg: 'from-slate-100 via-slate-50 to-white',
    border: 'border-slate-200/80 hover:border-slate-300',
    iconBox: 'bg-white/70 text-slate-700 ring-1 ring-slate-300/60',
    valueText: 'text-slate-900',
    labelText: 'text-slate-800',
    subText: 'text-slate-500'
  },
  blue: {
    cardBg: 'from-sky-200 via-blue-100 to-white',
    border: 'border-blue-200/80 hover:border-blue-300',
    iconBox: 'bg-gradient-to-br from-blue-700 to-indigo-800 text-amber-200 ring-1 ring-white/40 shadow-sm',
    valueText: 'text-blue-950',
    labelText: 'text-blue-900',
    subText: 'text-blue-700/80'
  },
  green: {
    cardBg: 'from-emerald-200 via-teal-100 to-white',
    border: 'border-emerald-200/80 hover:border-emerald-300',
    iconBox: 'bg-gradient-to-br from-emerald-700 to-teal-800 text-amber-200 ring-1 ring-white/40 shadow-sm',
    valueText: 'text-emerald-950',
    labelText: 'text-emerald-900',
    subText: 'text-emerald-700/80'
  },
  amber: {
    cardBg: 'from-amber-200 via-orange-100 to-white',
    border: 'border-amber-200/80 hover:border-amber-300',
    iconBox: 'bg-gradient-to-br from-amber-600 to-orange-700 text-white ring-1 ring-white/40 shadow-sm',
    valueText: 'text-amber-950',
    labelText: 'text-amber-900',
    subText: 'text-amber-700/80'
  },
  red: {
    cardBg: 'from-rose-200 via-red-100 to-white',
    border: 'border-rose-200/80 hover:border-rose-300',
    iconBox: 'bg-gradient-to-br from-rose-700 to-red-800 text-white ring-1 ring-white/40 shadow-sm',
    valueText: 'text-rose-950',
    labelText: 'text-rose-900',
    subText: 'text-rose-700/80'
  },
  violet: {
    cardBg: 'from-violet-200 via-purple-100 to-white',
    border: 'border-violet-200/80 hover:border-violet-300',
    iconBox: 'bg-gradient-to-br from-violet-700 to-purple-800 text-amber-200 ring-1 ring-white/40 shadow-sm',
    valueText: 'text-violet-950',
    labelText: 'text-violet-900',
    subText: 'text-violet-700/80'
  }
};

export default function StatCard({
  label,
  value,
  sub,
  icon,
  tone = 'blue'
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: ReactNode;
  tone?: Tone;
}) {
  const t = TONE[tone];
  return (
    <div
      className={`stat-card group relative overflow-hidden rounded-2xl border bg-gradient-to-br ${t.cardBg} p-4 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${t.border}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className={`tabular-nums text-2xl font-extrabold tracking-tight sm:text-[26px] ${t.valueText}`}>{value}</div>
          <div className={`mt-0.5 text-sm font-semibold ${t.labelText}`}>{label}</div>
          {sub && <div className={`mt-1 text-xs font-medium ${t.subText}`}>{sub}</div>}
        </div>
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${t.iconBox}`}
        >
          {icon}
        </div>
      </div>
    </div>
  );
}
