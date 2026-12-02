import React, { useState } from 'react';

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
}

export function DonutCompositionChart({
  slices,
  centerValue,
  centerLabel,
  onSelectSlice,
}: {
  slices: DonutSlice[];
  centerValue: string | number;
  centerLabel: string;
  onSelectSlice?: (id: string) => void;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const total = slices.reduce((acc, s) => acc + s.value, 0) || 1;
  const radius = 58;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;
  const segments = slices.map((slice) => {
    const pct = slice.value / total;
    const strokeLength = pct * circumference;
    const offset = -cumulative * circumference;
    cumulative += pct;
    return {
      ...slice,
      pct,
      strokeLength,
      offset,
    };
  });

  const activeSlice = segments.find((s) => s.id === hoveredId);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-44 h-44 shrink-0">
        <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="rgba(15, 35, 70, 0.9)" strokeWidth="18" />
          {segments.map((seg) => (
            <circle
              key={seg.id}
              cx="80"
              cy="80"
              r={radius}
              fill="none"
              stroke={seg.color}
              strokeWidth={hoveredId === seg.id ? 22 : 18}
              strokeDasharray={`${Math.max(0, seg.strokeLength - 2)} ${circumference}`}
              strokeDashoffset={seg.offset}
              className="transition-all duration-200 cursor-pointer"
              style={{
                filter: hoveredId === seg.id ? `drop-shadow(0 0 6px ${seg.color})` : undefined,
              }}
              onMouseEnter={() => setHoveredId(seg.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelectSlice?.(seg.id)}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-3">
          <span className="font-mono-num text-2xl font-bold text-white leading-none">
            {activeSlice ? activeSlice.value.toLocaleString('vi-VN') : centerValue}
          </span>
          <span className="text-[11px] text-cyan-300/80 mt-1 truncate max-w-[100px]">
            {activeSlice ? activeSlice.label : centerLabel}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5">
        {segments.map((seg) => (
          <button
            key={seg.id}
            type="button"
            onMouseEnter={() => setHoveredId(seg.id)}
            onMouseLeave={() => setHoveredId(null)}
            onClick={() => onSelectSlice?.(seg.id)}
            className={`w-full flex items-center justify-between text-xs px-2 py-1 rounded transition-colors ${
              hoveredId === seg.id ? 'bg-cyan-500/15 text-white' : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: seg.color }} />
              <span className="truncate">{seg.label}</span>
            </span>
            <span className="font-mono-num text-slate-200 shrink-0 ml-2">
              {(seg.pct * 100).toFixed(1)}% <span className="text-slate-400">({seg.value.toLocaleString('vi-VN')})</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Sparkline({ values, color = '#22d3ee' }: { values: number[]; color?: string }) {
  if (values.length < 2) {
    return <span className="text-xs text-slate-500">—</span>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const w = 72;
  const h = 22;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * (w - 6) + 3;
    const y = h - 3 - ((v - min) / range) * (h - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg width={w} height={h} className="inline-block overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" points={pts.join(' ')} />
      {values.map((v, i) => {
        const x = (i / (values.length - 1)) * (w - 6) + 3;
        const y = h - 3 - ((v - min) / range) * (h - 6);
        return <circle key={i} cx={x} cy={y} r={i === values.length - 1 ? 2.5 : 1.5} fill={color} />;
      })}
    </svg>
  );
}

export interface TrendPoint {
  label: string;
  value: number;
  hired?: number;
  resigned?: number;
}

export function TrendLineChart({ points, height = 160 }: { points: TrendPoint[]; height?: number }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  if (points.length === 0) return null;

  const vals = points.map((p) => p.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const pad = Math.max(10, Math.round((rawMax - rawMin) * 0.25));
  const min = Math.max(0, rawMin - pad);
  const max = rawMax + pad;
  const range = max - min || 1;

  const svgW = 460;
  const svgH = height;
  const padL = 44;
  const padR = 20;
  const padT = 22;
  const padB = 26;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    const y = padT + plotH - ((p.value - min) / range) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x} ${padT + plotH} L ${coords[0].x} ${padT + plotH} Z`
      : '';

  const gridTicks = [0, 0.5, 1].map((t) => ({
    y: padT + plotH - t * plotH,
    val: Math.round(min + t * range),
  }));

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto overflow-visible">
        <defs>
          <linearGradient id="cyanAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {gridTicks.map((g, i) => (
          <g key={i}>
            <line x1={padL} y1={g.y} x2={svgW - padR} y2={g.y} stroke="rgba(56, 189, 248, 0.12)" strokeDasharray="3 3" />
            <text x={padL - 8} y={g.y + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
              {g.val.toLocaleString('vi-VN')}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill="url(#cyanAreaGrad)" />}
        {linePath && <path d={linePath} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />}

        {coords.map((c, idx) => (
          <g
            key={c.label}
            className="cursor-pointer"
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <circle
              cx={c.x}
              cy={c.y}
              r={hoveredIdx === idx ? 5.5 : 4}
              fill={idx === coords.length - 1 ? '#22d3ee' : '#10b981'}
              stroke="#050b1a"
              strokeWidth="2"
            />
            <text
              x={c.x}
              y={c.y - 10}
              textAnchor="middle"
              className={`text-[10px] font-mono font-semibold ${
                hoveredIdx === idx || idx === coords.length - 1 ? 'fill-emerald-300' : 'fill-slate-300'
              }`}
            >
              {c.value.toLocaleString('vi-VN')}
            </text>
            <text x={c.x} y={svgH - 6} textAnchor="middle" className="fill-slate-400 text-[10px] font-medium">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function HireResignComparisonChart({
  points,
  height = 190,
}: {
  points: Array<{ label: string; hired: number; resigned: number; net: number }>;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (points.length === 0) return null;

  const maxAbs = Math.max(
    20,
    ...points.flatMap((p) => [p.hired, p.resigned, Math.abs(p.net)])
  );
  const svgW = 500;
  const svgH = height;
  const padL = 36;
  const padR = 16;
  const padT = 24;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const zeroY = padT + plotH * 0.62;
  const posH = zeroY - padT;
  const negH = padT + plotH - zeroY;
  const groupW = plotW / points.length;

  const netPts = points.map((p, i) => {
    const cx = padL + i * groupW + groupW / 2;
    const cy = zeroY - (p.net / maxAbs) * (p.net >= 0 ? posH : negH);
    return { cx, cy, net: p.net };
  });

  return (
    <div className="w-full">
      <div className="flex items-center justify-end gap-5 text-[11px] text-slate-300 mb-2">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" /> Tuyển mới
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Nghỉ việc
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-0.5 bg-emerald-400" /> Biến động ròng
        </span>
      </div>
      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto overflow-visible">
        <line x1={padL} y1={zeroY} x2={svgW - padR} y2={zeroY} stroke="rgba(148, 163, 184, 0.35)" />
        <line x1={padL} y1={padT} x2={svgW - padR} y2={padT} stroke="rgba(56, 189, 248, 0.1)" strokeDasharray="3 3" />
        <text x={padL - 6} y={zeroY + 3} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
          0
        </text>
        <text x={padL - 6} y={padT + 4} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
          +{maxAbs}
        </text>

        {points.map((p, i) => {
          const cx = padL + i * groupW + groupW / 2;
          const barW = Math.min(18, groupW * 0.28);
          const hireH = (p.hired / maxAbs) * posH;
          const resignH = (p.resigned / maxAbs) * negH;
          return (
            <g
              key={p.label}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={cx - barW - 2}
                y={zeroY - hireH}
                width={barW}
                height={Math.max(2, hireH)}
                rx="2"
                fill={hoverIdx === i ? '#67e8f9' : '#06b6d4'}
              />
              <rect
                x={cx + 2}
                y={zeroY}
                width={barW}
                height={Math.max(2, resignH)}
                rx="2"
                fill={hoverIdx === i ? '#fb7185' : '#e11d48'}
              />
              <text x={cx} y={svgH - 6} textAnchor="middle" className="fill-slate-300 text-[10px]">
                {p.label}
              </text>
              {hoverIdx === i && (
                <text x={cx} y={padT - 6} textAnchor="middle" className="fill-cyan-200 text-[10px] font-mono">
                  +{p.hired} / -{p.resigned} (Ròng {p.net >= 0 ? `+${p.net}` : p.net})
                </text>
              )}
            </g>
          );
        })}

        <polyline
          fill="none"
          stroke="#34d399"
          strokeWidth="2"
          points={netPts.map((pt) => `${pt.cx},${pt.cy}`).join(' ')}
        />
        {netPts.map((pt, idx) => (
          <circle key={idx} cx={pt.cx} cy={pt.cy} r="3.5" fill="#34d399" stroke="#050b1a" strokeWidth="1.5" />
        ))}
      </svg>
    </div>
  );
}
