import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import moment from "moment";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { Coins, Layers, LayoutGrid, ExternalLink } from "lucide-react";
import PricePositionBadge from "../components/dashboard/PricePositionBadge";

// ─── Константы категорий ──────────────────────────────────────────────────────
const COIN_CATEGORIES = ["gold_coins", "silver_coins", "platinum_coins"];
const BAR_CATEGORIES  = ["gold_bars",  "silver_bars",  "platinum_bars"];
// ─────────────────────────────────────────────────────────────────────────────

// Форматирование валюты
function fmt(amount: number, currency = "USD") {
  const locale = currency === "RUB" ? "ru-RU" : "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency || "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

// ─── Компонент переключателя типов ───────────────────────────────────────────
const TYPE_TABS = [
  { key: "all",   label: "All",   icon: LayoutGrid },
  { key: "coins", label: "Coins", icon: Coins },
  { key: "bars",  label: "Bars",  icon: Layers },
];

function TypeToggle({ tab, setTab }: { tab: string; setTab: (v: string) => void }) {
  return (
    <div className="flex items-center bg-muted rounded-lg p-0.5 shrink-0">
      {TYPE_TABS.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => setTab(key)}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
            tab === key
              ? "bg-background shadow-sm text-foreground"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Icon className="w-3.5 h-3.5" />
          {label}
        </button>
      ))}
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────

const fetchCompetitors = async () => {
  const res = await fetch("/api/competitors");
  return res.json();
};
const fetchProducts = async () => {
  const res = await fetch("/api/products");
  return res.json();
};
const fetchPriceRecords = async () => {
  const res = await fetch("/api/price-records");
  return res.json();
};

export default function MarketOverview() {
  const navigate = useNavigate();
  const [typeTab, setTypeTab] = useState("all");

  const { data: products = [], isLoading: loadingProducts } = useQuery({
    queryKey: ["products"],
    queryFn: fetchProducts,
    initialData: [],
  });
  const { data: competitors = [] } = useQuery({
    queryKey: ["competitors"],
    queryFn: fetchCompetitors,
    initialData: [],
  });
  const { data: priceRecords = [], isLoading: loadingPrices } = useQuery({
    queryKey: ["price-records"],
    queryFn: fetchPriceRecords,
    initialData: [],
  });

  const isLoading = loadingProducts || loadingPrices;

  const filteredProducts = (products as any[]).filter((p) =>
    typeTab === "all"   ? true :
    typeTab === "coins" ? COIN_CATEGORIES.includes(p.category) :
                          BAR_CATEGORIES.includes(p.category)
  );

  const getProductData = (product: any) => {
    const latestByComp: Record<string, any> = {};
    (priceRecords as any[])
      .filter((r) => r.product_id === product.id)
      .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
      .forEach((r) => {
        if (!latestByComp[r.competitor_id]) latestByComp[r.competitor_id] = r;
      });

    const entries = Object.values(latestByComp);
    if (!entries.length) return null;

    const prices = entries.map((r) => r.price);
    const lowest  = Math.min(...prices);
    const highest = Math.max(...prices);
    const avg     = prices.reduce((a, b) => a + b, 0) / prices.length;
    const spread  = highest - lowest;

    const lastUpdate = [...entries].sort(
      (a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime()
    )[0]?.created_date;

    const lowestEntry = entries.find((e) => e.price === lowest);
    const lowestComp  = (competitors as any[]).find((c) => c.id === lowestEntry?.competitor_id);

    const competitorPrices = entries
      .map((e) => ({
        competitor: (competitors as any[]).find((c) => c.id === e.competitor_id),
        price: e.price,
      }))
      .sort((a, b) => a.price - b.price);

    return { lowest, highest, avg, spread, lastUpdate, lowestComp, competitorPrices };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Market Overview</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Competitor prices at a glance across all monitored products
          </p>
        </div>
        <TypeToggle tab={typeTab} setTab={setTypeTab} />
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-lg" />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead className="text-xs font-semibold">Product</TableHead>
                    <TableHead className="text-xs font-semibold">Lowest Competitor</TableHead>
                    <TableHead className="text-xs font-semibold">Competitor Prices</TableHead>
                    <TableHead className="text-xs font-semibold text-right">Our Price</TableHead>
                    <TableHead className="text-xs font-semibold text-right">Avg Price</TableHead>
                    <TableHead className="text-xs font-semibold text-right">Spread</TableHead>
                    <TableHead className="text-xs font-semibold text-center">Position</TableHead>
                    <TableHead className="text-xs font-semibold">Last Update</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredProducts.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-12 text-muted-foreground">
                        No products found.
                      </TableCell>
                    </TableRow>
                  )}
                  {filteredProducts.map((product) => {
                    const data = getProductData(product);
                    const currency = product.currency || "USD";
                    return (
                      <TableRow
                        key={product.id}
                        className="hover:bg-muted/30 transition-colors cursor-pointer"
                        onClick={() => navigate(`/products/${product.id}`)}
                      >
                        <TableCell className="min-w-[180px]">
                          <p className="font-medium text-sm">{product.name}</p>
                          <p className="text-xs text-muted-foreground capitalize">
                            {product.category?.replace(/_/g, " ")}
                          </p>
                        </TableCell>

                        <TableCell className="min-w-[140px]">
                          {data ? (
                            <div>
                              <p className="text-sm font-semibold text-emerald-600">
                                {fmt(data.lowest, currency)}
                              </p>
                              <p className="text-xs text-muted-foreground truncate max-w-[130px]">
                                {data.lowestComp?.name || "—"}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>

                        <TableCell className="min-w-[200px]">
                          {data ? (
                            <div className="space-y-0.5">
                              {data.competitorPrices.map((cp: any, i: number) => (
                                <div key={i} className="flex items-center gap-2 text-xs">
                                  <span className="text-muted-foreground truncate max-w-[120px]">
                                    {cp.competitor?.name || "?"}
                                  </span>
                                  <span className="font-medium tabular-nums ml-auto">
                                    {fmt(cp.price, currency)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">No data yet</span>
                          )}
                        </TableCell>

                        <TableCell className="text-right font-semibold text-sm min-w-[90px]">
                          {fmt(product.our_price, currency)}
                        </TableCell>

                        <TableCell className="text-right text-sm text-muted-foreground min-w-[90px]">
                          {data ? fmt(data.avg, currency) : "—"}
                        </TableCell>

                        <TableCell className="text-right min-w-[110px]">
                          {data && data.spread > 0 ? (
                            <div>
                              <p className="text-sm font-medium">{fmt(data.spread, currency)}</p>
                              <p className="text-xs text-muted-foreground">
                                {fmt(data.lowest, currency)} – {fmt(data.highest, currency)}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>

                        <TableCell className="text-center min-w-[120px]">
                          <PricePositionBadge
                            ourPrice={product.our_price}
                            lowestPrice={data?.lowest}
                            highestPrice={data?.highest}
                            avgPrice={data?.avg}
                            competitorCount={data?.competitorPrices.length ?? 0}
                          />
                        </TableCell>

                        <TableCell className="text-xs text-muted-foreground min-w-[100px]">
                          {data?.lastUpdate ? moment(data.lastUpdate).fromNow() : "—"}
                        </TableCell>

                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => navigate(`/products/${product.id}`)}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
