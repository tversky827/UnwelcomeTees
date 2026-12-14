"use client";
import { useMemo, useRef, useState } from "react";
import { formatMoney } from "@/lib/money";

/**
 * Inline-SVG charts for the admin (dark surface #161616).
 * Palette validated with the dataviz validator (dark mode, surface #161616):
 *   series 1 (revenue) #338ced, series 2 (profit) #e76624 — all checks pass.
 * One y-axis only (both series are dollars), 2px lines, crosshair tooltip,
 * legend for 2 series, recessive grid, table view toggle.
 */
export const SERIES = ["#338ced", "#e76624"] as const;

export interface LineSeries {
  name: string;
  values: number[]; // cents
}

function niceMax(v: number) {
  if (v <= 0) return 100;
  const pow = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / pow;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * pow;
}

function shortMoney(cents: number) {
  const d = cents / 100;
  if (Math.abs(d) >= 1000) return `$${(d / 1000).toFixed(d >= 10000 ? 0 : 1)}k`;
  return `$${Math.round(d)}`;
}

function shortDate(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function MoneyLineChart({ labels, series, height = 240 }: { labels: string[]; series: LineSeries[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const W = 720;
  const H = height;
  const pad = { l: 48, r: 12, t: 12, b: 26 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const { max, min } = useMemo(() => {
    const all = series.flatMap((s) => s.values);
    const mx = niceMax(Math.max(0, ...all));
    const mnRaw = Math.min(0, ...all);
    return { max: mx, min: mnRaw < 0 ? -niceMax(-mnRaw) : 0 };
  }, [series]);

  const n = labels.length;
  const x = (i: number) => pad.l + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => pad.t + innerH - ((v - min) / (max - min || 1)) * innerH;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => min + (max - min) * f);
  const labelEvery = Math.max(1, Math.ceil(n / 7));

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const svg = svgRef.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - pad.l) / innerW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  if (!n) return <div className="py-10 text-center text-sm text-ash">No data in this range yet.</div>;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-fog">
        {series.map((s, i) => (
          <span key={s.name} className="inline-flex items-center gap-2">
            <span className="inline-block h-[2px] w-4" style={{ background: SERIES[i % SERIES.length] }} />
            {s.name}
          </span>
        ))}
        <button onClick={() => setShowTable((v) => !v)} className="label ml-auto text-ash hover:text-bone">
          {showTable ? "Chart view" : "Table view"}
        </button>
      </div>
      {showTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="text-ash"><th className="py-1 pr-4 font-normal">Date</th>{series.map((s) => <th key={s.name} className="py-1 pr-4 text-right font-normal">{s.name}</th>)}</tr></thead>
            <tbody>
              {labels.map((l, i) => (
                <tr key={l} className="border-t border-white/5">
                  <td className="py-1 pr-4 text-fog">{shortDate(l)}</td>
                  {series.map((s) => <td key={s.name} className="py-1 pr-4 text-right tabular-nums">{formatMoney(s.values[i])}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${series.map((s) => s.name).join(" and ")} by day`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="rgba(242,239,232,0.08)" strokeWidth={1} />
                <text x={pad.l - 8} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#8b8a85">{shortMoney(t)}</text>
              </g>
            ))}
            {min < 0 && <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="rgba(242,239,232,0.3)" strokeWidth={1} />}
            {labels.map((l, i) => (i % labelEvery === 0 || i === n - 1) && (
              <text key={l} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="#8b8a85">{shortDate(l)}</text>
            ))}
            {series.map((s, si) => (
              <path key={s.name}
                d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}
                fill="none" stroke={SERIES[si % SERIES.length]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {hover !== null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + innerH} stroke="rgba(242,239,232,0.35)" strokeWidth={1} />
                {series.map((s, si) => (
                  <circle key={s.name} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={SERIES[si % SERIES.length]} stroke="#161616" strokeWidth={2} />
                ))}
              </g>
            )}
            <rect x={pad.l} y={pad.t} width={innerW} height={innerH} fill="transparent"
              onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
          {hover !== null && (
            <div className="pointer-events-none absolute top-2 rounded-sm border border-white/10 bg-ink/95 px-3 py-2 text-xs shadow-xl"
              style={{ left: `${(x(hover) / W) * 100}%`, transform: x(hover) > W * 0.6 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
              <div className="mb-1 text-ash">{shortDate(labels[hover])}</div>
              {series.map((s, si) => (
                <div key={s.name} className="flex items-center gap-2">
                  <span className="inline-block h-[2px] w-3" style={{ background: SERIES[si % SERIES.length] }} />
                  <strong className="tabular-nums text-bone">{formatMoney(s.values[hover])}</strong>
                  <span className="text-ash">{s.name}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Funnel as horizontal bars (single hue, magnitude), values labeled, step conversion shown. */
export function Funnel({ steps }: { steps: { label: string; value: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...steps.map((s) => s.value));
  return (
    <div className="space-y-[2px]">
      {steps.map((s, i) => {
        const prev = i > 0 ? steps[i - 1].value : null;
        const rate = prev ? (s.value / prev) * 100 : null;
        return (
          <div key={s.label} className="grid grid-cols-[120px_1fr_120px] items-center gap-3 py-1.5 text-sm"
            onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} tabIndex={0} onFocus={() => setHover(i)} onBlur={() => setHover(null)}>
            <span className="text-fog">{s.label}</span>
            <div className="h-6">
              <div className="h-full rounded-r-[4px] transition-[filter]"
                style={{ width: `${Math.max((s.value / max) * 100, s.value > 0 ? 1 : 0)}%`, background: SERIES[0], filter: hover === i ? "brightness(1.2)" : undefined }} />
            </div>
            <span className="text-right tabular-nums">
              <strong className="text-bone">{s.value.toLocaleString()}</strong>
              {rate !== null && <span className="ml-2 text-xs text-ash">{rate.toFixed(1)}%</span>}
            </span>
          </div>
        );
      })}
      <p className="pt-2 text-xs text-ash">Unique sessions per step. Percent = conversion from the previous step.</p>
    </div>
  );
}

/** Horizontal bar list for ranked categories (e.g. revenue by collection). */
export function RankBars({ rows, format = formatMoney }: { rows: { label: string; value: number; href?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="py-6 text-center text-sm text-ash">Nothing yet.</div>;
  return (
    <div className="space-y-[2px]">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_80px] items-center gap-3 py-1 text-sm" title={`${r.label}: ${format(r.value)}`}>
          {r.href ? <a href={r.href} className="truncate text-fog hover:text-bone">{r.label}</a> : <span className="truncate text-fog">{r.label}</span>}
          <div className="h-3">
            <div className="h-full rounded-r-[4px]" style={{ width: `${Math.max((r.value / max) * 100, r.value > 0 ? 1 : 0)}%`, background: SERIES[0] }} />
          </div>
          <span className="text-right tabular-nums text-bone">{format(r.value)}</span>
        </div>
      ))}
    </div>
  );
}
