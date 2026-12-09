import { useEffect, useRef } from 'react';

type Kind = 'spring' | 'autumn';

interface Item {
  x: number;
  y: number;
  s: number;
  vy: number;
  drift: number;
  phase: number;
  rot: number;
  vr: number;
  c: string;
}

const COLORS: Record<Kind, string[]> = {
  spring: ['#F8B8D0', '#F4A0C0', '#FBD3E2', '#FFFFFF'],
  autumn: ['#E8782A', '#F2B134', '#C2441F', '#B5701E']
};

export default function SeasonCanvas({ kind }: { kind: Kind }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const colors = COLORS[kind];
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let items: Item[] = [];

    const make = (initial: boolean): Item => ({
      x: Math.random() * w,
      y: initial ? Math.random() * h : -20,
      s: 4 + Math.random() * 5,
      vy: 25 + Math.random() * 40,
      drift: 10 + Math.random() * 20,
      phase: Math.random() * Math.PI * 2,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 3,
      c: colors[Math.floor(Math.random() * colors.length)]
    });

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
      const target = w < 640 ? 14 : 32;
      while (items.length < target) items.push(make(true));
      if (items.length > target) items.length = target;
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const leaf = kind === 'autumn';
      for (const p of items) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = p.c;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.s * (leaf ? 1.6 : 1.1), p.s * (leaf ? 0.9 : 0.7), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const step = (now: number) => {
      if (now - last < 33) { raf = requestAnimationFrame(step); return; }
      const dt = Math.min(now - last, 50) / 1000;
      last = now;
      const wind = Math.sin(now * 0.0003) * 20;
      for (const p of items) {
        p.y += p.vy * dt;
        p.x += (wind * 0.5 + Math.sin(p.phase + now * 0.0012) * p.drift) * dt;
        p.rot += p.vr * dt;
        if (p.y > h + 20) Object.assign(p, make(false));
        if (p.x > w + 20) p.x = -20;
        if (p.x < -20) p.x = w + 20;
      }
      draw();
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches) { draw(); return; }
      last = performance.now();
      raf = requestAnimationFrame(step);
    };

    const onVisibility = () => {
      if (document.hidden) cancelAnimationFrame(raf);
      else start();
    };

    resize();
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    reduce.addEventListener('change', start);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', start);
    };
  }, [kind]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 20 }}
    />
  );
}
