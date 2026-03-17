import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Package, Award, AlertTriangle, Users,
  TrendingDown, TrendingUp, ArrowRight, Clock,
  Coins, Layers, Lightbulb, ShieldCheck, RefreshCw,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import moment from "moment";

// ─── API ──────────────────────────────────────────────────────────────────
const fetchProducts     = async () => (await fetch("/api/products")).json();
const fetchCompetitors  = async () => (await fetch("/api/competitors")).json();
const fetchPriceRecords = async () => (await fetch("/api/price-records")).json();

function fmt(amount: number, currency = "RUB") {
  if (!amount && amount !== 0) return "—";
  return new Intl.NumberFormat(currency === "RUB" ? "ru-RU" : "en-US", {
    style: "currency", currency: currency || "RUB",
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(amount);
}

// Извлекаем вес из названия для сортировки
function extractWeight(name: string): number {
  // "Золотой слиток 1000 г" → 1000
  // "Георгий Победоносец 50 руб. (7,78 г)" → 7.78
  const inParens = name.match(/\((\d+[.,]?\d*)\s*г/);
  if (inParens) return parseFloat(inParens[1].replace(",", "."));
  const plain = name.match(/(\d+[.,]?\d*)\s*г/);
  if (plain) return parseFloat(plain[1].replace(",", "."));
  // "слиток 1000 г" — число перед "г"
  const num = name.match(/(\d+)\s/);
  return num ? parseFloat(num[1]) : 999;
}

const COIN_CATS = ["gold_coins", "silver_coins", "platinum_coins", "collectible_coins"];
const BAR_CATS  = ["gold_bars", "silver_bars", "platinum_bars"];

const TABS = [
  { key: "coins", label: "Coins", icon: Coins },
  { key: "bars",  label: "Bars",  icon: Layers },
] as const;

// ═══════════════════════════════════════════════════════════════════════════
export default function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<string>("coins");

  type StepStatus = "idle" | "loading" | "done" | "error";
  const STEPS = [
    { key: "zic",         label: "ЗИК" },
    { key: "lanta",       label: "Ланта-Банк" },
    { key: "our",         label: "Наши цены" },
    { key: "competitors", label: "РСХБ + УралСиб" },
    { key: "sovcom",      label: "Совкомбанк" },
  ] as const;

  const [syncState, setSyncState] = useState<{
    active: boolean;
    steps: Record<string, StepStatus>;
    lastUpdated: string | null;
  }>({ active: false, steps: {}, lastUpdated: null });
  const syncing = syncState.active;

  const { data: products = [], isLoading: lp } = useQuery<any[]>({ queryKey: ["products"], queryFn: fetchProducts, staleTime: syncing ? 0 : 30_000 });
  const { data: competitors = [], isLoading: lc } = useQuery<any[]>({ queryKey: ["competitors"], queryFn: fetchCompetitors, staleTime: 60_000 });
  const { data: priceRecords = [], isLoading: lr } = useQuery<any[]>({ queryKey: ["price-records"], queryFn: fetchPriceRecords, staleTime: syncing ? 0 : 30_000 });
  const isLoading = lp || lc || lr;

  const handleSyncAll = async () => {
    // Сразу сбрасываем старые цены — таблица покажет "—" пока грузятся новые
    await fetch("/api/price-records/current", { method: "DELETE" }).catch(() => {});
    queryClient.setQueryData(["price-records"], []);
    queryClient.setQueryData(["products"], (old: any[]) =>
      (old || []).map((p: any) => ({ ...p, our_price: 0 }))
    );

    setSyncState({
      active: true,
      steps: { zic: "loading", lanta: "loading", our: "loading", competitors: "loading", sovcom: "loading" },
      lastUpdated: null,
    });

    // Запускаем scrape-all без await — сервер отвечает немедленно, всё работает в фоне
    fetch("/api/scrape-all", { method: "POST" }).catch(() => {});

    // Polling стартует сразу — ЗИК появится через ~1 сек, остальные по мере готовности
    let lastUpdatedAt = 0;
    const poll = setInterval(async () => {
      try {
        const status = await fetch("/api/scrape-status").then(r => r.json());

        // Если сервер записал новые данные — сразу обновляем UI
        if (status.updatedAt && status.updatedAt !== lastUpdatedAt) {
          lastUpdatedAt = status.updatedAt;
          queryClient.refetchQueries({ queryKey: ["products"] });
          queryClient.refetchQueries({ queryKey: ["price-records"] });
        }

        setSyncState(s => ({
          ...s,
          steps: {
            zic:         status.zic         === "done" ? "done" : status.zic         === "error" ? "error" : "loading",
            lanta:       status.lanta       === "done" ? "done" : status.lanta       === "error" ? "error" : "loading",
            our:         status.our         === "done" ? "done" : status.our         === "error" ? "error" : "loading",
            competitors: status.competitors === "done" ? "done" : status.competitors === "error" ? "error" : "loading",
            sovcom:      status.sovcom      === "done" ? "done" : status.sovcom      === "error" ? "error" : "loading",
          },
        }));

        // Всё готово — останавливаем polling
        const allDone = ["zic","lanta","our","competitors","sovcom"].every(
          k => status[k] === "done" || status[k] === "error"
        );
        if (allDone) {
          clearInterval(poll);
          queryClient.refetchQueries({ queryKey: ["products"] });
          queryClient.refetchQueries({ queryKey: ["price-records"] });
          setSyncState({
            active: false,
            steps: {
              zic:         status.zic         === "done" ? "done" : "error",
              lanta:       status.lanta       === "done" ? "done" : "error",
              our:         status.our         === "done" ? "done" : "error",
              competitors: status.competitors === "done" ? "done" : "error",
              sovcom:      status.sovcom      === "done" ? "done" : "error",
            },
            lastUpdated: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
          });
        }
      } catch { /* продолжаем polling */ }
    }, 1000);

    // Страховочный таймаут 3 минуты
    setTimeout(() => {
      clearInterval(poll);
      setSyncState(s => ({
        ...s,
        active: false,
        lastUpdated: new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" }),
      }));
    }, 180000);
  };


  // ── Derived data ──────────────────────────────────────────────────────
  const latestPriceMap = useMemo(() => {
    const map: Record<string, any> = {};
    [...priceRecords].sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
      .forEach((r) => { const k = `${r.product_id}__${r.competitor_id}`; if (!map[k]) map[k] = r; });
    return map;
  }, [priceRecords]);

  const prevPriceMap = useMemo(() => {
    const buckets: Record<string, any[]> = {};
    priceRecords.forEach((r) => { const k = `${r.product_id}__${r.competitor_id}`; if (!buckets[k]) buckets[k] = []; buckets[k].push(r); });
    const map: Record<string, any> = {};
    Object.entries(buckets).forEach(([k, recs]) => {
      recs.sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
      if (recs.length >= 2) map[k] = recs[1];
    });
    return map;
  }, [priceRecords]);

  const stats = useMemo(() => {
    let cheapest = 0, aboveMarket = 0;
    products.forEach((p: any) => {
      const prices = competitors.map((c: any) => latestPriceMap[`${p.id}__${c.id}`]?.price).filter((v): v is number => v != null);
      if (!prices.length) return;
      if (p.our_price && p.our_price <= Math.min(...prices)) cheapest++;
      if (p.our_price && p.our_price > (prices.reduce((a, b) => a + b, 0) / prices.length) * 1.02) aboveMarket++;
    });
    return { cheapest, aboveMarket };
  }, [products, competitors, latestPriceMap]);

  const recentChanges = useMemo(() => {
    const ch: any[] = [];
    Object.entries(latestPriceMap).forEach(([k, latest]) => {
      const prev = prevPriceMap[k]; if (!prev) return;
      const diff = latest.price - prev.price; if (Math.abs(diff) < 0.01) return;
      const [pid, cid] = k.split("__");
      ch.push({ pid, cid, price: latest.price, prev: prev.price, diff, pct: ((diff / prev.price) * 100).toFixed(1), date: latest.created_date, cur: latest.currency || "RUB" });
    });
    ch.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return ch.slice(0, 8);
  }, [latestPriceMap, prevPriceMap]);

  // Фильтрация и сортировка по весу
  const filtered = useMemo(() => {
    const list = products.filter((p: any) =>
      tab === "coins" ? COIN_CATS.includes(p.category) : BAR_CATS.includes(p.category)
    );
    return list.sort((a: any, b: any) => extractWeight(a.name) - extractWeight(b.name));
  }, [products, tab]);

  const pName = (id: string) => products.find((p: any) => p.id === id)?.name ?? "—";
  const cName = (id: string) => competitors.find((c: any) => c.id === id)?.name ?? "—";

  // ── Loading ───────────────────────────────────────────────────────────
  if (isLoading) return (
    <div className="space-y-5">
      <div className="flex items-end justify-between">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40 rounded-lg" />
          <Skeleton className="h-4 w-56 rounded" />
        </div>
      </div>
      <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100">
          <Skeleton className="h-5 w-44 rounded" />
          <Skeleton className="h-8 w-32 rounded-lg" />
        </div>
        <div className="p-4 space-y-3">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-xl" />)}
      </div>
    </div>
  );

  const hasCompetitors = competitors.length > 0;

  return (
    <div className="space-y-5">
      {/* ─── Header ───────────────────────────────────────────────────── */}
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-gray-900">Dashboard</h1>
          <p className="text-gray-400 text-[13px] mt-0.5">
            {products.length} products · {competitors.length} competitors
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-end">

          {/* Прогресс-пилюля — видна во время и после синхронизации */}
          {Object.keys(syncState.steps).length > 0 && (
            <div className="flex items-center gap-1 bg-[#060d1f] border border-white/8 rounded-xl px-3 py-2 shadow-lg">
              {STEPS.map(({ key, label }, idx) => {
                const status = syncState.steps[key] ?? "idle";
                const isLast = idx === STEPS.length - 1;
                return (
                  <React.Fragment key={key}>
                    <div className="flex items-center gap-1.5 px-1">
                      {status === "done" ? (
                        <svg className="w-3 h-3 text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"/></svg>
                      ) : status === "loading" ? (
                        <svg className="w-3 h-3 text-blue-400 animate-spin shrink-0" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z"/></svg>
                      ) : status === "error" ? (
                        <svg className="w-3 h-3 text-red-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>
                      ) : (
                        <svg className="w-3 h-3 text-gray-700 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="12" cy="12" r="9"/></svg>
                      )}
                      <span className={`text-[11px] font-medium whitespace-nowrap ${
                        status === "done"    ? "text-emerald-400"
                        : status === "loading" ? "text-blue-300"
                        : status === "error"   ? "text-red-400"
                        : "text-gray-600"
                      }`}>{label}</span>
                    </div>
                    {!isLast && <span className="text-gray-700 text-[9px]">›</span>}
                  </React.Fragment>
                );
              })}
              {syncState.lastUpdated && !syncState.active && (
                <span className="text-[10px] text-gray-500 ml-2 pl-2 border-l border-white/10 whitespace-nowrap">
                  {syncState.lastUpdated}
                </span>
              )}
            </div>
          )}

          {/* "Последнее обновление" — только если нет активного прогресса */}
          {!syncState.active && Object.keys(syncState.steps).length === 0 && priceRecords.length > 0 && (
            <div className="flex items-center gap-1.5 text-[12px] text-gray-400">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Synced {moment([...priceRecords].sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())[0]?.created_date).fromNow()}
            </div>
          )}

          <button
            onClick={handleSyncAll}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-semibold bg-[#0f1729] text-white hover:bg-[#1a2540] transition-colors disabled:opacity-60 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Обновляю..." : "Обновить цены"}
          </button>
        </div>
      </div>

      {/* ═══ #1 PRIORITY: Product Monitoring ══════════════════════════ */}
      <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm overflow-hidden">
        {/* Tab bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <span className="text-[15px] font-semibold text-gray-900">Product Monitoring</span>
          </div>
          <div className="flex items-center gap-0.5 bg-gray-100 rounded-lg p-0.5">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button key={key} onClick={() => setTab(key)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-md text-[12px] font-semibold transition-all ${
                  tab === key ? "bg-white shadow-sm text-gray-900" : "text-gray-400 hover:text-gray-600"
                }`}>
                <Icon className="w-3.5 h-3.5" />{label}
                <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${
                  tab === key ? "bg-gray-100 text-gray-600" : "bg-transparent text-gray-300"
                }`}>
                  {products.filter((p: any) => key === "coins" ? COIN_CATS.includes(p.category) : BAR_CATS.includes(p.category)).length}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Legend */}
        {hasCompetitors && (
          <div className="flex items-center gap-5 px-5 py-2 bg-gray-50/60 border-b border-gray-100 text-[11px] text-gray-400">
            <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />Cheaper than us</span>
            <span className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-rose-400" />More expensive than us</span>
            <span className="ml-auto opacity-60">Click row for details</span>
          </div>
        )}

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-5 py-2.5 sticky left-0 bg-white z-10">Product</th>
                <th className="text-right text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-4 py-2.5 w-[110px]">Our Price</th>
                {competitors.map((c: any) => (
                  <th key={c.id} className="text-right text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-4 py-2.5 min-w-[110px]">{c.name}</th>
                ))}
                <th className="text-center text-[11px] font-semibold text-gray-400 uppercase tracking-wider px-4 py-2.5 w-[120px]">Position</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={3 + competitors.length} className="text-center py-16">
                    <Package className="w-8 h-8 text-gray-200 mx-auto mb-3" />
                    <p className="text-[13px] text-gray-500">No {tab === "coins" ? "coins" : "bars"} yet</p>
                  </td>
                </tr>
              ) : filtered.map((p: any) => {
                const cur = p.currency || "RUB";
                const cPrices = competitors.map((c: any) => latestPriceMap[`${p.id}__${c.id}`]?.price as number | undefined);
                const valid = cPrices.filter((v): v is number => v != null);
                const lo = valid.length ? Math.min(...valid) : undefined;
                const hi = valid.length ? Math.max(...valid) : undefined;
                const avg = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : undefined;

                return (
                  <tr key={p.id}
                    className="border-b border-gray-50 hover:bg-blue-50/30 transition-colors cursor-pointer group"
                    onClick={() => navigate(`/products/${p.id}`)}>
                    <td className="px-5 py-3 sticky left-0 bg-white group-hover:bg-blue-50/30 transition-colors z-10">
                      <p className="text-[13px] font-medium text-gray-800 group-hover:text-blue-700 transition-colors">{p.name}</p>
                      <p className="text-[11px] text-gray-400 capitalize">{(p.category || "").replace(/_/g, " ")}</p>
                    </td>
                    <td className="text-right px-4 py-3">
                      <span className="text-[13px] font-bold text-gray-900 tabular-nums">
                        {p.our_price ? fmt(p.our_price, cur) : <span className="text-gray-300 font-normal text-[12px]">Not set</span>}
                      </span>
                    </td>
                    {competitors.map((c: any, ci: number) => {
                      const price = cPrices[ci];
                      if (price == null) return <td key={c.id} className="text-right px-4 py-3"><span className="text-gray-200">—</span></td>;
                      const diff = p.our_price ? ((p.our_price - price) / price * 100) : null;
                      let cls = "text-gray-600";
                      if (p.our_price) { cls = price < p.our_price ? "text-emerald-600 font-semibold" : price > p.our_price ? "text-rose-500" : "text-gray-700"; }
                      return (
                        <td key={c.id} className="text-right px-4 py-3">
                          <span className={`text-[13px] tabular-nums ${cls}`}>{fmt(price, cur)}</span>
                          {diff != null && Math.abs(diff) > 0.1 && (
                            <span className={`text-[10px] block mt-0.5 tabular-nums ${diff > 0 ? "text-rose-400" : "text-emerald-500"}`}>
                              {diff > 0 ? "+" : ""}{diff.toFixed(1)}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="text-center px-4 py-3">
                      <PosBadge our={p.our_price} lo={lo} hi={hi} avg={avg} n={valid.length} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ═══ #2 PRIORITY: Recent Price Changes ════════════════════════ */}
      {recentChanges.length > 0 && (
        <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm">
          <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-gray-100">
            <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <span className="text-[14px] font-semibold text-gray-900">Recent Price Changes</span>
            <span className="ml-auto text-[11px] text-gray-400 bg-gray-50 px-2 py-0.5 rounded-full">{recentChanges.length}</span>
          </div>
          <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
            {recentChanges.map((ch, i) => {
              const drop = ch.diff < 0;
              return (
                <div key={i} className="flex items-center gap-3 p-3 rounded-lg border transition-all hover:shadow-sm"
                  style={{ borderColor: drop ? "rgba(16,185,129,0.15)" : "rgba(244,63,94,0.15)", background: drop ? "rgba(16,185,129,0.03)" : "rgba(244,63,94,0.03)" }}>
                  <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ background: drop ? "rgba(16,185,129,0.1)" : "rgba(244,63,94,0.1)" }}>
                    {drop ? <TrendingDown className="w-4 h-4 text-emerald-600" /> : <TrendingUp className="w-4 h-4 text-rose-500" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 text-[13px]">
                      <span className="font-medium text-gray-900 truncate">{cName(ch.cid)}</span>
                      <ArrowRight className="w-3 h-3 text-gray-300 shrink-0" />
                      <span className="text-gray-500 truncate text-[12px]">{pName(ch.pid)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span className="text-[12px] text-gray-400 line-through">{fmt(ch.prev, ch.cur)}</span>
                      <span className="text-[12px] text-gray-300">→</span>
                      <span className={`text-[12px] font-semibold ${drop ? "text-emerald-600" : "text-rose-500"}`}>{fmt(ch.price, ch.cur)}</span>
                      <span className={`text-[10px] font-semibold ml-auto px-1.5 py-0.5 rounded-full ${drop ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600"}`}>
                        {drop ? "" : "+"}{ch.pct}%
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══ #3 PRIORITY: Stats + Insights ════════════════════════════ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Products" value={products.length} sub={`${products.filter((p: any) => p.is_active !== false).length} active`} color="blue" icon={Package} />
        <StatCard label="We're Cheapest" value={stats.cheapest} sub={`out of ${products.length}`} color="emerald" icon={Award} />
        <StatCard label="Above Market" value={stats.aboveMarket} sub="overpriced" color="rose" icon={AlertTriangle} />
        <StatCard label="Competitors" value={competitors.length} sub="tracked" color="violet" icon={Users} />
      </div>

      {/* Insights */}
      <InsightsBlock products={products} competitors={competitors} priceMap={latestPriceMap} />
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────
const SC: Record<string, { bg: string; text: string; accent: string }> = {
  blue: { bg: "#eff6ff", text: "#2563eb", accent: "#3b82f6" },
  emerald: { bg: "#ecfdf5", text: "#059669", accent: "#10b981" },
  rose: { bg: "#fff1f2", text: "#e11d48", accent: "#f43f5e" },
  violet: { bg: "#f5f3ff", text: "#7c3aed", accent: "#8b5cf6" },
};

function StatCard({ label, value, sub, color, icon: Icon }: { label: string; value: number; sub: string; color: string; icon: React.ElementType }) {
  const c = SC[color] || SC.blue;
  return (
    <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm p-4 relative overflow-hidden group hover:shadow-md transition-all">
      <div className="absolute top-0 left-0 right-0 h-[2px]" style={{ background: c.accent }} />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">{label}</p>
          <p className="text-[24px] font-bold mt-0.5 tracking-tight" style={{ color: c.text }}>{value}</p>
          <p className="text-[11px] text-gray-400">{sub}</p>
        </div>
        <div className="w-9 h-9 rounded-lg flex items-center justify-center group-hover:scale-110 transition-transform" style={{ background: c.bg }}>
          <Icon className="w-[18px] h-[18px]" style={{ color: c.text }} />
        </div>
      </div>
    </div>
  );
}

// ─── Position Badge ───────────────────────────────────────────────────────
function PosBadge({ our, lo, hi, avg, n }: { our: number; lo?: number; hi?: number; avg?: number; n: number }) {
  if (!n || lo == null) return <span className="text-[11px] text-gray-300">No data</span>;
  if (!our) return <span className="text-[11px] text-gray-300">No price</span>;
  let label: string, bg: string, text: string;
  if (our <= lo) { label = "Cheapest"; bg = "#ecfdf5"; text = "#059669"; }
  else if (hi != null && our >= hi) { label = "Most Expensive"; bg = "#fff1f2"; text = "#e11d48"; }
  else { const pct = avg ? ((our - avg) / avg) * 100 : 0; if (pct <= 5) { label = "Near Market"; bg = "#fffbeb"; text = "#d97706"; } else { label = "Above Market"; bg = "#fff1f2"; text = "#e11d48"; } }
  return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold" style={{ background: bg, color: text }}>{label}</span>;
}

// ─── Insights ─────────────────────────────────────────────────────────────
function InsightsBlock({ products, competitors, priceMap }: { products: any[]; competitors: any[]; priceMap: Record<string, any> }) {
  const insights = useMemo(() => {
    const r: { icon: React.ElementType; color: string; bg: string; text: string }[] = [];
    products.forEach((p: any) => {
      const prices = competitors.map((c: any) => priceMap[`${p.id}__${c.id}`]?.price).filter((v): v is number => v != null);
      if (!prices.length || !p.our_price) return;
      const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
      const lo = Math.min(...prices);
      const pct = ((p.our_price - avg) / avg) * 100;
      if (p.our_price <= lo) r.push({ icon: Award, color: "#059669", bg: "#ecfdf5", text: `You're cheapest for ${p.name}` });
      else if (pct > 3) r.push({ icon: AlertTriangle, color: "#e11d48", bg: "#fff1f2", text: `${p.name} is ${pct.toFixed(1)}% above market` });
    });
    return r.slice(0, 4);
  }, [products, competitors, priceMap]);
  if (!insights.length) return null;
  return (
    <div className="bg-white rounded-xl border border-gray-200/80 shadow-sm">
      <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-gray-100">
        <div className="w-7 h-7 rounded-lg bg-amber-50 flex items-center justify-center"><Lightbulb className="w-3.5 h-3.5 text-amber-600" /></div>
        <span className="text-[14px] font-semibold text-gray-900">Insights</span>
      </div>
      <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-2">
        {insights.map((ins, i) => (
          <div key={i} className="flex items-center gap-3 p-3 rounded-lg bg-gray-50/80 border border-gray-100/80">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0" style={{ background: ins.bg }}>
              <ins.icon className="w-4 h-4" style={{ color: ins.color }} />
            </div>
            <p className="text-[13px] text-gray-700 leading-snug">{ins.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
