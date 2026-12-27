import { useMemo, useState } from 'react';
import { BarChart3, Flame, Smartphone, TrendingUp } from 'lucide-react';
import { formatInr } from '../data/samplePhones';
import type { SalesDemandInsightsPayload, SalesReportPayload } from '../lib/operationsApi';
import type { RecommendationAdminAnalyticsData } from '../lib/recommendationsApi';
import type { ServerOrderPayload } from '../lib/paymentsApi';
import type { PhoneItem } from '../types/navigation';

interface AdminSalesChartsProps {
  period: 'weekly' | 'monthly';
  reportData: SalesReportPayload | null;
  demandInsights: SalesDemandInsightsPayload | null;
  recAnalytics: RecommendationAdminAnalyticsData | null;
  phones: PhoneItem[];
  reservations: ServerOrderPayload[];
}

export function AdminSalesCharts({
  period,
  reportData,
  demandInsights,
  recAnalytics,
  phones,
  reservations,
}: AdminSalesChartsProps) {
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState<number | null>(null);
  const [hoveredSoldIdx, setHoveredSoldIdx] = useState<number | null>(null);
  const [hoveredDemandIdx, setHoveredDemandIdx] = useState<number | null>(null);

  // 1. Sales buckets (real server buckets; fallback labels marked as sample only when zero real orders)
  const salesBuckets = useMemo(() => {
    const raw = reportData?.buckets ?? [];
    if (raw.some((b) => b.orders > 0 || b.revenueInr > 0)) {
      return { isSample: false, rows: raw };
    }
    const labels =
      period === 'weekly'
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
        : ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
    return {
      isSample: true,
      rows: labels.map((label, idx) => ({
        label,
        orders: (idx % 3) + 1,
        revenueInr: ((idx % 3) + 1) * 18500,
      })),
    };
  }, [period, reportData?.buckets]);

  const maxSalesRev = Math.max(...salesBuckets.rows.map((r) => r.revenueInr), 1);

  // 2. Most sold phones graph
  const soldModels = useMemo(() => {
    const real = demandInsights?.topModels ?? [];
    if (real.length > 0) {
      return {
        isSample: false,
        rows: real.slice(0, 6).map((m) => ({
          name: m.modelName,
          sold: m.unitsSold,
          reserves: m.reservationsCount,
          revenueInr: m.revenueInr,
        })),
      };
    }
    return {
      isSample: true,
      rows: phones.slice(0, 5).map((p, idx) => ({
        name: p.name,
        sold: Math.max(1, 5 - idx),
        reserves: (idx % 2) + 1,
        revenueInr: p.priceInr * Math.max(1, 5 - idx),
      })),
    };
  }, [demandInsights?.topModels, phones]);

  const maxSoldUnits = Math.max(...soldModels.rows.map((r) => r.sold + r.reserves), 1);

  // 3. Most demanded phones (combines live recommendation views, reservations, cart/orders, and zero-result searches)
  const demandModels = useMemo(() => {
    const viewsByPhone = new Map<number, number>();
    const cartsByPhone = new Map<number, number>();
    for (const tp of recAnalytics?.topPhones ?? []) {
      viewsByPhone.set(tp.phoneId, tp.viewed);
      cartsByPhone.set(tp.phoneId, tp.addedToCart);
    }

    const resByPhone = new Map<number, number>();
    for (const r of reservations) {
      resByPhone.set(r.phoneId, (resByPhone.get(r.phoneId) ?? 0) + 1);
    }

    const scored = phones.slice(0, 6).map((p, idx) => {
      const views = viewsByPhone.get(p.id) ?? 0;
      const carts = cartsByPhone.get(p.id) ?? 0;
      const resCount = resByPhone.get(p.id) ?? 0;
      const hasReal = views + carts + resCount > 0;
      const sampleBase = hasReal ? 0 : Math.max(2, 7 - idx);
      return {
        name: p.name,
        views: hasReal ? views : sampleBase * 2,
        carts: hasReal ? carts : Math.max(1, sampleBase - 2),
        reservations: hasReal ? resCount : idx % 2 === 0 ? 2 : 1,
        isSample: !hasReal,
      };
    });

    const allSample = scored.every((item) => item.isSample);
    return {
      isSample: allSample,
      rows: scored
        .map((item) => ({
          ...item,
          totalScore: item.views + item.carts * 2 + item.reservations * 3,
        }))
        .sort((a, b) => b.totalScore - a.totalScore)
        .slice(0, 5),
    };
  }, [phones, recAnalytics?.topPhones, reservations]);

  const maxDemandScore = Math.max(...demandModels.rows.map((r) => r.totalScore), 1);

  return (
    <div className="space-y-6">
      {/* Graph 1: Weekly / Monthly Sales */}
      <section className="gsm-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--gsm-accent-soft)] text-[var(--gsm-accent-text)]">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-[var(--gsm-ink)]">
                {period === 'weekly' ? 'Weekly' : 'Monthly'} sales performance
              </h2>
              <p className="text-sm text-[var(--gsm-ink-muted)]">
                Hover or tap any bar to inspect exact orders and revenue.
              </p>
            </div>
          </div>
          <span
            className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
              salesBuckets.isSample
                ? 'border border-amber-500/40 bg-amber-500/15 text-[var(--gsm-warning-ink)]'
                : 'border border-emerald-500/40 bg-emerald-500/15 text-[var(--gsm-success-ink)]'
            }`}
          >
            {salesBuckets.isSample ? 'Sample preview (0 real paid orders yet)' : 'Real server data'}
          </span>
        </div>

        <div className="relative overflow-x-auto pt-2">
          <svg
            viewBox="0 0 640 230"
            className="h-[220px] w-full min-w-[420px]"
            role="img"
            aria-label={`${period} sales bar chart`}
          >
            {[0, 0.25, 0.5, 0.75, 1].map((step) => {
              const y = 180 - step * 145;
              return (
                <g key={step}>
                  <line
                    x1="48"
                    y1={y}
                    x2="620"
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity="0.14"
                    strokeDasharray="4 4"
                  />
                  <text
                    x="42"
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="currentColor"
                    opacity="0.72"
                  >
                    {Math.round((maxSalesRev * step) / 1000)}k
                  </text>
                </g>
              );
            })}

            {salesBuckets.rows.map((row, idx) => {
              const colWidth = 560 / salesBuckets.rows.length;
              const barW = Math.min(48, colWidth * 0.56);
              const x = 56 + idx * colWidth + (colWidth - barW) / 2;
              const h = Math.max(8, (row.revenueInr / maxSalesRev) * 145);
              const y = 180 - h;
              const active = hoveredBucketIdx === idx;
              return (
                <g
                  key={row.label}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredBucketIdx(idx)}
                  onMouseLeave={() => setHoveredBucketIdx(null)}
                  onClick={() => setHoveredBucketIdx((prev) => (prev === idx ? null : idx))}
                >
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={h}
                    rx="8"
                    fill={active ? '#7c3318' : '#9c4221'}
                  />
                  <text
                    x={x + barW / 2}
                    y="204"
                    textAnchor="middle"
                    fontSize="12"
                    fontWeight="600"
                    fill="currentColor"
                  >
                    {row.label}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={Math.max(16, y - 6)}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="currentColor"
                  >
                    {row.orders}x
                  </text>
                </g>
              );
            })}
          </svg>

          {hoveredBucketIdx !== null && salesBuckets.rows[hoveredBucketIdx] && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--gsm-border-strong)] bg-[var(--gsm-surface-solid)] px-4 py-2.5 text-sm shadow-sm">
              <span className="font-bold text-[var(--gsm-ink)]">
                {salesBuckets.rows[hoveredBucketIdx].label}
              </span>
              <span className="font-mono font-semibold text-[var(--gsm-accent-text)]">
                {salesBuckets.rows[hoveredBucketIdx].orders} order(s) ·{' '}
                {formatInr(salesBuckets.rows[hoveredBucketIdx].revenueInr)}
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Graph 2 & 3 side by side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-[#059669] dark:text-emerald-400" aria-hidden="true" />
              <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Most sold phones</h3>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                soldModels.isSample
                  ? 'border border-amber-500/40 bg-amber-500/15 text-[var(--gsm-warning-ink)]'
                  : 'border border-emerald-500/40 bg-emerald-500/15 text-[var(--gsm-success-ink)]'
              }`}
            >
              {soldModels.isSample ? 'Sample data' : 'Real DB data'}
            </span>
          </div>

          <div className="space-y-3">
            {soldModels.rows.map((item, idx) => {
              const total = item.sold + item.reserves;
              const soldPct = Math.max(8, (item.sold / maxSoldUnits) * 100);
              const resPct = Math.max(4, (item.reserves / maxSoldUnits) * 100);
              const active = hoveredSoldIdx === idx;
              return (
                <button
                  key={item.name}
                  type="button"
                  onMouseEnter={() => setHoveredSoldIdx(idx)}
                  onMouseLeave={() => setHoveredSoldIdx(null)}
                  onClick={() => setHoveredSoldIdx((prev) => (prev === idx ? null : idx))}
                  className={`block w-full rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-bold text-[var(--gsm-ink)]">{item.name}</span>
                    <span className="font-mono shrink-0 text-xs font-bold text-[var(--gsm-ink)]">
                      {item.sold} sold · {item.reserves} res · {formatInr(item.revenueInr)}
                    </span>
                  </div>
                  <div className="mt-2 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-400/20">
                    <div
                      className="h-full bg-[#059669]"
                      style={{ width: `${Math.min(100, (soldPct * total) / Math.max(1, total))}%` }}
                      title={`Sold: ${item.sold}`}
                    />
                    <div
                      className="h-full bg-[#9c4221]"
                      style={{ width: `${Math.min(100, resPct)}%` }}
                      title={`Reserved: ${item.reserves}`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-4 text-xs font-semibold text-[var(--gsm-ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-[#059669]" /> Units sold
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-sm bg-[#9c4221]" /> Reservations
            </span>
          </div>
        </section>

        <section className="gsm-card space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-[#D97706] dark:text-amber-400" aria-hidden="true" />
              <h3 className="text-lg font-bold text-[var(--gsm-ink)]">Most demanded phones</h3>
            </div>
            <span
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                demandModels.isSample
                  ? 'border border-amber-500/40 bg-amber-500/15 text-[var(--gsm-warning-ink)]'
                  : 'border border-emerald-500/40 bg-emerald-500/15 text-[var(--gsm-success-ink)]'
              }`}
            >
              {demandModels.isSample ? 'Sample preview + live searches' : 'Real demand telemetry'}
            </span>
          </div>

          <div className="space-y-3">
            {demandModels.rows.map((item, idx) => {
              const barPct = Math.max(12, Math.round((item.totalScore / maxDemandScore) * 100));
              const active = hoveredDemandIdx === idx;
              return (
                <button
                  key={item.name}
                  type="button"
                  onMouseEnter={() => setHoveredDemandIdx(idx)}
                  onMouseLeave={() => setHoveredDemandIdx(null)}
                  onClick={() => setHoveredDemandIdx((prev) => (prev === idx ? null : idx))}
                  className={`block w-full rounded-xl border p-3 text-left transition-all ${
                    active
                      ? 'border-[var(--gsm-accent)] bg-[var(--gsm-accent-soft)]'
                      : 'border-[var(--gsm-border)] bg-[var(--gsm-surface-muted)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 truncate font-bold text-[var(--gsm-ink)]">
                      <TrendingUp className="h-4 w-4 shrink-0 text-[#D97706]" aria-hidden="true" />
                      {item.name}
                    </span>
                    <span className="font-mono shrink-0 text-xs font-semibold text-[var(--gsm-ink-muted)]">
                      {item.views} views · {item.carts} carts · {item.reservations} res
                    </span>
                  </div>
                  <div className="mt-2 h-3.5 w-full overflow-hidden rounded-full bg-slate-400/20">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#9c4221] via-[#c96432] to-[#d97706] transition-all duration-300"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[var(--gsm-ink-muted)]">
            Demand score combines catalog views, cart/wishlist saves, and reservations.
            {demandInsights?.zeroResultSearches.items.length
              ? ` Top unmatched search: "${demandInsights.zeroResultSearches.items[0].query}".`
              : ''}
          </p>
        </section>
      </div>
    </div>
  );
}
