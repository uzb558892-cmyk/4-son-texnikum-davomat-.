import type { SiteTheme } from '../utils/siteTheme';

export type Season = Exclude<SiteTheme, 'winter'>;

interface Look {
  sky: [string, string];
  hill: [string, string];
  sun: string;
  tree: [string, string, string];
  slogan: string;
}

const LOOK: Record<Season, Look> = {
  spring: { sky: ['#BFE6FF', '#EAF8F0'], hill: ['#8FD19E', '#5DB87A'], sun: '#FFF3B0', tree: ['#F8B8D0', '#F4A0C0', '#FBD3E2'], slogan: 'Bahor fasli — yangilanish fasli!' },
  summer: { sky: ['#5CC8F0', '#CFF0FF'], hill: ['#7ED06B', '#4FB45A'], sun: '#FFD36B', tree: ['#3FA356', '#58BC62', '#2F8F4A'], slogan: 'Yoz fasli — bilim olish uchun eng yaxshi vaqt!' },
  autumn: { sky: ['#FFD9A0', '#FFF1DC'], hill: ['#E9A04E', '#C2681C'], sun: '#FFE6B0', tree: ['#E8782A', '#F2B134', '#C2441F'], slogan: 'Kuz fasli — yangi imkoniyatlar fasli!' }
};

const COLS = [0, 1, 2, 3, 4, 5, 6, 7];
const TREES = [420, 500, 880, 960, 1140];
const FLOWERS = [350, 395, 440, 1060, 1110, 1160];
const GROUND = Array.from({ length: 24 }, (_, i) => i);

export default function SeasonBanner({ season, title, subtitle }: { season: Season; title: string; subtitle?: string }) {
  const l = LOOK[season];
  const sky = `sb-sky-${season}`;
  return (
    <div className="relative mb-6 h-36 overflow-hidden rounded-2xl shadow-lg sm:h-44">
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1200 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={l.sky[0]} />
            <stop offset="100%" stopColor={l.sky[1]} />
          </linearGradient>
        </defs>
        <rect width="1200" height="220" fill={`url(#${sky})`} />
        <circle cx="800" cy="45" r="60" fill={l.sun} opacity="0.35" />
        <circle cx="800" cy="45" r="30" fill={l.sun} />
        <g fill="#fff" opacity="0.85">
          <ellipse cx="400" cy="55" rx="55" ry="15" />
          <ellipse cx="435" cy="46" rx="35" ry="12" />
          <ellipse cx="600" cy="35" rx="50" ry="13" />
          <ellipse cx="1000" cy="60" rx="60" ry="15" />
        </g>
        <path d="M0 170 Q300 120 600 165 T1200 150 V220 H0 Z" fill={l.hill[0]} />
        <path d="M0 195 Q400 160 800 190 T1200 180 V220 H0 Z" fill={l.hill[1]} />
        <rect x="560" y="95" width="260" height="85" fill="#F3E2B8" />
        <rect x="545" y="88" width="290" height="10" fill="#C9A66B" />
        <rect x="650" y="72" width="80" height="18" fill="#EBD6A0" />
        <polygon points="645,72 690,50 735,72" fill="#B5412B" />
        {COLS.map((i) => <rect key={`a${i}`} x={575 + i * 30} y={108} width="18" height="18" fill="#7FB8D8" />)}
        {COLS.filter((i) => i !== 3 && i !== 4).map((i) => <rect key={`b${i}`} x={575 + i * 30} y={138} width="18" height="18" fill="#7FB8D8" />)}
        <rect x="675" y="150" width="30" height="30" fill="#8A5A3B" />
        {TREES.map((x, i) => (
          <g key={x}>
            <rect x={x - 5} y={140} width="10" height="40" fill="#7A4A24" />
            <circle cx={x} cy={122} r="34" fill={l.tree[i % 3]} />
            <circle cx={x - 22} cy={140} r="24" fill={l.tree[(i + 1) % 3]} />
            <circle cx={x + 22} cy={140} r="24" fill={l.tree[(i + 2) % 3]} />
          </g>
        ))}
        {season === 'summer' && FLOWERS.map((x) => (
          <g key={x}>
            <rect x={x - 2} y={165} width="4" height="40" fill="#3F8F3A" />
            <circle cx={x} cy={162} r="18" fill="#FFC20E" />
            <circle cx={x} cy={162} r="8" fill="#6B3E1B" />
          </g>
        ))}
        {season === 'spring' && GROUND.map((i) => (
          <circle key={i} cx={30 + i * 50} cy={202 + (i % 3) * 6} r="5" fill={i % 2 ? '#FFFFFF' : '#F4A0C0'} />
        ))}
        {season === 'autumn' && GROUND.map((i) => (
          <ellipse key={i} cx={20 + i * 50} cy={205 + (i % 3) * 5} rx="9" ry="4" fill={l.tree[i % 3]} transform={`rotate(${((i * 37) % 60) - 30} ${20 + i * 50} ${205 + (i % 3) * 5})`} />
        ))}
      </svg>
      <div className="relative z-10 flex h-full items-start p-3 sm:p-5">
        <div className="rounded-xl bg-white/70 px-3 py-2 backdrop-blur-sm">
          <h1 className="text-base font-extrabold leading-tight sm:text-xl" style={{ color: 'var(--w-900)' }}>{title}</h1>
          {subtitle && <p className="text-xs sm:text-sm" style={{ color: 'var(--w-700)' }}>{subtitle}</p>}
        </div>
      </div>
      <p className="absolute right-6 top-4 z-10 hidden max-w-xs rounded-xl bg-white/60 px-3 py-1 text-right text-sm font-semibold italic md:block" style={{ color: 'var(--w-900)' }}>{l.slogan}</p>
    </div>
  );
}
