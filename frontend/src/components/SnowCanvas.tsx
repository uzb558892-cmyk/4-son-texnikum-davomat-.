import { useEffect, useRef } from 'react';

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
  layer: number;
  tw: number;
}

export default function SnowCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const dpr = 1;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let t = 0;
    let flakes: Flake[] = [];

    const make = (initial: boolean): Flake => {
      const layer = Math.random();
      return {
        x: Math.random() * w,
        y: initial ? Math.random() * h : -12,
        r: 0.8 + layer * layer * 3.6,
        vy: 18 + layer * 55,
        drift: 8 + layer * 18,
        phase: Math.random() * Math.PI * 2,
        layer,
        tw: Math.random() * Math.PI * 2
      };
    };

    const resize = () => {
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = w < 640
        ? Math.min(35, Math.round((w * h) / 12000))
        : Math.min(80, Math.round((w * h) / 12000));
      while (flakes.length < target) flakes.push(make(true));
      if (flakes.length > target) flakes.length = target;
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const alpha = 0.45 + f.layer * 0.5;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${alpha})`;
        ctx.fill();
        ctx.lineWidth = 0.8;
        ctx.strokeStyle = `rgba(90,170,220,${alpha * 0.55})`;
        ctx.stroke();
        if (f.r > 2.6) {
          const s = f.r * (1.6 + Math.sin(t * 0.004 + f.tw) * 0.5);
          ctx.strokeStyle = `rgba(255,255,255,${0.35 + Math.sin(t * 0.004 + f.tw) * 0.25})`;
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          ctx.moveTo(f.x - s, f.y);
          ctx.lineTo(f.x + s, f.y);
          ctx.moveTo(f.x, f.y - s);
          ctx.lineTo(f.x, f.y + s);
          ctx.stroke();
        }
      }
    };

    const step = (now: number) => {
      if (now - last < 33) { raf = requestAnimationFrame(step); return; }
      const dt = Math.min(now - last, 50) / 1000;
      last = now;
      t = now;
      const wind = Math.sin(now * 0.0003) * 20 + Math.sin(now * 0.0011) * 8;
      for (const f of flakes) {
        f.y += f.vy * dt;
        f.x += (wind * (0.3 + f.layer) + Math.sin(f.phase + now * 0.001) * f.drift) * dt;
        if (f.y > h + 12) Object.assign(f, make(false));
        if (f.x > w + 12) f.x = -12;
        if (f.x < -12) f.x = w + 12;
      }
      draw();
      raf = requestAnimationFrame(step);
    };

    const start = () => {
      cancelAnimationFrame(raf);
      if (reduce.matches) {
        draw();
        return;
      }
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
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        zIndex: 20
      }}
    />
  );
}
