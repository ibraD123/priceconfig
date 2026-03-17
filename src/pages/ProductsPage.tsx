import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Coins, Layers, LayoutGrid, RefreshCw, Plus, Pencil, Trash2,
  Package, Search, CheckCircle2, Loader2, Circle,
} from "lucide-react";
import PricePositionBadge from "../components/dashboard/PricePositionBadge";
import ProductFormDialog from "../components/products/ProductFormDialog";
import { formatCurrency } from "@/utils";

const COIN_CATEGORIES = ["gold_coins", "silver_coins", "platinum_coins"];
const BAR_CATEGORIES  = ["gold_bars",  "silver_bars",  "platinum_bars"];

const CATEGORIES = [
  { value: "all",             label: "All Categories" },
  { value: "gold_coins",      label: "Gold Coins" },
  { value: "silver_coins",    label: "Silver Coins" },
  { value: "platinum_coins",  label: "Platinum Coins" },
  { value: "gold_bars",       label: "Gold Bars" },
  { value: "silver_bars",     label: "Silver Bars" },
  { value: "platinum_bars",   label: "Platinum Bars" },
];

const TYPE_TABS = [
  { key: "all",   label: "All",   icon: LayoutGrid },
  { key: "coins", label: "Coins", icon: Coins },
  { key: "bars",  label: "Bars",  icon: Layers },
];

const fetchProducts     = async () => (await fetch("/api/products")).json();
const fetchCompetitors  = async () => (await fetch("/api/competitors")).json();
const fetchPriceRecords = async () => (await fetch("/api/price-records")).json();

export default function Products() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen]         = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [search, setSearch]                 = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeTab, setTypeTab]               = useState("all");

  type StepStatus = "idle" | "loading" | "done" | "error";
  const STEPS_ORDER = ["ЗИК", "Ланта-Банк", "Наши цены", "РСХБ + УралСиб", "Совкомбанк"] as const;
  const [syncState, setSyncState] = useState<{
    active: boolean;
    steps: Record<string, StepStatus>;
  }>({ active: false, steps: {} });
  const refreshing = syncState.active;

  const { data: products = [], isLoading: loadingProducts } = useQuery({
    queryKey: ["products"], queryFn: fetchProducts, initialData: [],
  });
  const { data: competitors = [] } = useQuery({
    queryKey: ["competitors"], queryFn: fetchCompetitors, initialData: [],
  });
  const { data: priceRecords = [] } = useQuery({
    queryKey: ["price-records"], queryFn: fetchPriceRecords, initialData: [],
  });

  const createMutation = useMutation({
    mutationFn: (data: any) =>
      fetch("/api/products", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      fetch(`/api/products/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => fetch(`/api/products/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["products"] }),
  });

  const handleSave = async (data: any) => {
    if (editingProduct) {
      await updateMutation.mutateAsync({ id: editingProduct.id, data });
    } else {
      await createMutation.mutateAsync(data);
    }
    setDialogOpen(false);
    setEditingProduct(null);
  };

  const handleRefreshPrices = async () => {
    // Сбрасываем старые цены — таблица сразу покажет прочерки
    await fetch("/api/price-records/current", { method: "DELETE" }).catch(() => {});
    queryClient.setQueryData(["price-records"], []);
    queryClient.setQueryData(["products"], (old: any[]) =>
      (old || []).map((p: any) => ({ ...p, our_price: 0 }))
    );

    setSyncState({ active: true, steps: {
      "ЗИК": "loading", "Ланта-Банк": "loading",
      "Наши цены": "loading", "РСХБ + УралСиб": "loading", "Совкомбанк": "loading",
    }});

    // Запускаем без await — сервер отвечает немедленно, всё в фоне
    fetch("/api/scrape-all", { method: "POST" }).catch(() => {});

    // Polling стартует сразу
    let lastUpdatedAt = 0;
    const poll = setInterval(async () => {
      try {
        const status = await fetch("/api/scrape-status").then(r => r.json());
        if (status.updatedAt && status.updatedAt !== lastUpdatedAt) {
          lastUpdatedAt = status.updatedAt;
          queryClient.refetchQueries({ queryKey: ["price-records"] });
          queryClient.refetchQueries({ queryKey: ["products"] });
        }
        setSyncState(s => ({ ...s, steps: {
          "ЗИК":          status.zic         === "done" ? "done" : status.zic         === "error" ? "error" : "loading",
          "Ланта-Банк":   status.lanta       === "done" ? "done" : status.lanta       === "error" ? "error" : "loading",
          "Наши цены":    status.our         === "done" ? "done" : status.our         === "error" ? "error" : "loading",
          "РСХБ + УралСиб": status.competitors === "done" ? "done" : status.competitors === "error" ? "error" : "loading",
          "Совкомбанк":   status.sovcom      === "done" ? "done" : status.sovcom      === "error" ? "error" : "loading",
        }}));
        const allDone = ["zic","lanta","our","competitors","sovcom"].every(
          k => status[k] === "done" || status[k] === "error"
        );
        if (allDone) {
          clearInterval(poll);
          queryClient.refetchQueries({ queryKey: ["price-records"] });
          queryClient.refetchQueries({ queryKey: ["products"] });
          setSyncState({
            active: false,
            steps: {
              "ЗИК":          status.zic         === "done" ? "done" : "error",
              "Ланта-Банк":   status.lanta       === "done" ? "done" : "error",
              "Наши цены":    status.our         === "done" ? "done" : "error",
              "РСХБ + УралСиб": status.competitors === "done" ? "done" : "error",
              "Совкомбанк":   status.sovcom      === "done" ? "done" : "error",
            },
          });
        }
      } catch { /* continue */ }
    }, 1000);

    setTimeout(() => { clearInterval(poll); setSyncState(s => ({ ...s, active: false })); }, 180000);
  };

  const getProductStats = (product: any) => {
    const latestPrices: Record<string, any> = {};
    priceRecords
      .filter((r: any) => r.product_id === product.id)
      .sort((a: any, b: any) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
      .forEach((r: any) => { if (!latestPrices[r.competitor_id]) latestPrices[r.competitor_id] = r; });
    const prices = Object.values(latestPrices).map((r: any) => r.price);
    if (prices.length === 0) return null;
    return {
      lowest:  Math.min(...prices),
      highest: Math.max(...prices),
      avg:     prices.reduce((a: number, b: number) => a + b, 0) / prices.length,
      count:   prices.length,
    };
  };

  const filtered = products.filter((p: any) => {
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase()) || (p.sku || "").toLowerCase().includes(search.toLowerCase());
    const matchCategory = categoryFilter === "all" || p.category === categoryFilter;
    const matchType = typeTab === "all" ? true : typeTab === "coins" ? COIN_CATEGORIES.includes(p.category) : BAR_CATEGORIES.includes(p.category);
    return matchSearch && matchCategory && matchType;
  });

  if (loadingProducts) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-3">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Products</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage your product catalog and competitor tracking
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 justify-end">
          {/* Прогресс по конкурентам */}
          {Object.keys(syncState.steps).length > 0 && (
            <div className="flex items-center gap-0.5 bg-muted/80 border border-border/60 rounded-xl px-3 py-2">
              {STEPS_ORDER.map((name, idx) => {
                const status = syncState.steps[name] ?? "idle";
                const isLast = idx === STEPS_ORDER.length - 1;
                return (
                  <React.Fragment key={name}>
                    <div className="flex items-center gap-1 px-1">
                      {status === "done" ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                      ) : status === "loading" ? (
                        <Loader2 className="w-3 h-3 text-blue-500 animate-spin shrink-0" />
                      ) : (
                        <Circle className="w-3 h-3 text-muted-foreground/30 shrink-0" />
                      )}
                      <span className={`text-[11px] font-medium whitespace-nowrap ${
                        status === "done" ? "text-emerald-600"
                        : status === "loading" ? "text-blue-600"
                        : "text-muted-foreground/40"
                      }`}>{name}</span>
                    </div>
                    {!isLast && <span className="text-muted-foreground/30 text-[10px]">›</span>}
                  </React.Fragment>
                );
              })}
            </div>
          )}
          <Button variant="outline" onClick={handleRefreshPrices} disabled={refreshing} className="border-border/60">
            <RefreshCw className={`w-4 h-4 mr-2 ${refreshing ? "animate-spin" : ""}`} />
            {refreshing ? "Обновляю..." : "Refresh Prices"}
          </Button>
          <Button onClick={() => { setEditingProduct(null); setDialogOpen(true); }}>
            <Plus className="w-4 h-4 mr-2" /> Add Product
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/50" />
          <Input
            placeholder="Search by name or SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex items-center bg-muted rounded-lg p-0.5 shrink-0">
          {TYPE_TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setTypeTab(key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all duration-200 ${
                typeTab === key ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />{label}
            </button>
          ))}
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-48 shrink-0"><SelectValue /></SelectTrigger>
          <SelectContent>{CATEGORIES.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card className="border-border/60 overflow-hidden">
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="w-16 h-16 rounded-full bg-muted/60 flex items-center justify-center mb-4">
                <Package className="w-7 h-7 text-muted-foreground/40" />
              </div>
              <p className="text-sm font-medium text-foreground/80 mb-1">No products found</p>
              <p className="text-xs text-muted-foreground">Try adjusting your filters or add a new product.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Product</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Category</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-right">Our Price</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-right">Market Range</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-center">Position</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-center">Competitors</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((product: any) => {
                    const stats = getProductStats(product);
                    return (
                      <TableRow
                        key={product.id}
                        className="group hover:bg-muted/30 transition-colors cursor-pointer"
                        onClick={() => navigate(`/products/${product.id}`)}
                      >
                        <TableCell>
                          <p className="font-medium text-sm group-hover:text-primary transition-colors">{product.name}</p>
                          {product.sku && <p className="text-[11px] text-muted-foreground/70">SKU: {product.sku}</p>}
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-xs capitalize font-normal">
                            {(product.category || "other").replace(/_/g, " ")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-bold text-sm tabular-nums">
                          {formatCurrency(product.our_price, product.currency)}
                        </TableCell>
                        <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                          {stats ? `${formatCurrency(stats.lowest, product.currency)} – ${formatCurrency(stats.highest, product.currency)}` : "—"}
                        </TableCell>
                        <TableCell className="text-center">
                          <PricePositionBadge ourPrice={product.our_price} lowestPrice={stats?.lowest} highestPrice={stats?.highest} avgPrice={stats?.avg} competitorCount={stats?.count ?? 0} />
                        </TableCell>
                        <TableCell className="text-center text-sm text-muted-foreground">
                          {stats?.count ?? 0}
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditingProduct(product); setDialogOpen(true); }}>
                              <Pencil className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(product.id)} disabled={deleteMutation.isPending}>
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ProductFormDialog open={dialogOpen} onOpenChange={setDialogOpen} product={editingProduct} competitors={competitors} onSave={handleSave} />
    </div>
  );
}
