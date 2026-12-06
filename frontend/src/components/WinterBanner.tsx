export default function WinterBanner({
  title,
  subtitle
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="winter-banner relative mb-6 overflow-hidden rounded-2xl shadow-lg">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox="0 0 1200 220"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="wbSky" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0B2A3D" />
            <stop offset="55%" stopColor="#104E6F" />
            <stop offset="100%" stopColor="#0B2A3D" />
          </linearGradient>
          <radialGradient id="wbMoon" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFF9E6" />
            <stop offset="70%" stopColor="#F0D98C" />
            <stop offset="100%" stopColor="#F0D98C" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="wbBuilding" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B4A66" />
            <stop offset="100%" stopColor="#0E3850" />
          </linearGradient>
        </defs>

        <rect width="1200" height="220" fill="url(#wbSky)" />

        <g className="wb-stars" fill="#ffffff">
          <circle cx="80" cy="30" r="1.6" />
          <circle cx="160" cy="60" r="1.2" />
          <circle cx="260" cy="25" r="1.8" />
          <circle cx="340" cy="70" r="1.3" />
          <circle cx="430" cy="40" r="1.5" />
          <circle cx="60" cy="90" r="1.1" />
          <circle cx="500" cy="20" r="1.4" />
          <circle cx="600" cy="55" r="1.2" />
        </g>

        <circle cx="1080" cy="45" r="55" fill="url(#wbMoon)" />
        <circle cx="1080" cy="45" r="22" fill="#FFFDF4" />

        <g fill="url(#wbBuilding)">
          <rect x="760" y="70" width="90" height="150" />
          <rect x="860" y="40" width="110" height="180" />
          <rect x="980" y="90" width="80" height="130" />
          <rect x="1070" y="60" width="100" height="160" />
        </g>
        <g fill="#F0D98C" opacity="0.85">
          {Array.from({ length: 24 }).map((_, i) => (
            <rect
              key={i}
              x={775 + (i % 6) * 15}
              y={90 + Math.floor(i / 6) * 25}
              width="7"
              height="10"
            />
          ))}
        </g>

        <g fill="#0B2A3D">
          <polygon points="40,220 10,150 70,150" />
          <polygon points="40,165 15,110 65,110" />
          <polygon points="120,220 90,160 150,160" />
        </g>
        <g fill="#ffffff" opacity="0.5">
          <polygon points="40,150 25,165 55,165" />
          <polygon points="120,160 105,172 135,172" />
        </g>

        <path
          d="M0,190 Q600,140 1200,190"
          fill="none"
          stroke="#D4A94A"
          strokeWidth="3"
          opacity="0.7"
        />
      </svg>

      <div className="relative z-10 flex items-center gap-4 px-5 py-6 sm:px-8 sm:py-8">
        <img
          src="/logo.png"
          alt="4-son texnikum logotipi"
          className="h-14 w-14 shrink-0 rounded-xl object-cover shadow-lg ring-2 ring-amber-300/50 sm:h-16 sm:w-16"
        />
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold leading-tight text-white drop-shadow sm:text-2xl">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-1 text-sm font-medium text-indigo-100/90 sm:text-base">{subtitle}</p>
          )}
        </div>
      </div>
    </div>
  );
}
