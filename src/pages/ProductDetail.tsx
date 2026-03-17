import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { ArrowLeft, Plus, RefreshCw } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import MarketSummary from "../components/productDetail/MarketSummary";
import CompetitorPriceTable from "../components/productDetail/CompetitorPriceTable";
import PriceHistoryChart from "../components/productDetail/PriceHistoryChart";
import PricePositionBadge from "../components/dashboard/PricePositionBadge";
import { formatCurrency } from "@/utils";

// ─── API ──────────────────────────────────────────────────────────────────────
const fetchProduct = async (id: string) => {
  const res = await fetch(`/api/products/${id}`);
  return res.json();
};
const fetchCompetitors = async () => {
  const res = await fetch("/api/competitors");
  return res.json();
};
const fetchPriceRecords = async () => {
  const res = await fetch("/api/price-records");
  return res.json();
};
// ─────────────────────────────────────────────────────────────────────────────

interface NewPriceForm {
  competitor_id: string;
  price: string;
  source_url: string;
}

const EMPTY_PRICE_FORM: NewPriceForm = {
  competitor_id: "",
  price: "",
  source_url: "",
};

export default function ProductDetail() {
  const navigate = useNavigate();

  // Поддерживаем useParams (роут /products/:id) и старый query string (?id=...)
  const params = useParams<{ id: string }>();
  const productId =
    params.id ?? new URLSearchParams(window.location.search).get("id") ?? "";

  const queryClient = useQueryClient();
  const [priceDialogOpen, setPriceDialogOpen] = useState(false);
  const [newPrice, setNewPrice] = useState<NewPriceForm>(EMPTY_PRICE_FORM);
  const [scraping, setScraping] = useState(false);

  const { data: product, isLoading } = useQuery({
    queryKey: ["product", productId],
    queryFn: () => fetchProduct(productId),
    enabled: !!productId,
  });

  const { data: competitors = [] } = useQuery<any[]>({
    queryKey: ["competitors"],
    queryFn: fetchCompetitors,
    initialData: [],
  });

  const { data: priceRecords = [] } = useQuery<any[]>({
    queryKey: ["price-records"],
    queryFn: fetchPriceRecords,
    initialData: [],
  });

  const addPriceMutation = useMutation({
    mutationFn: (data: any) =>
      fetch("/api/price-records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["price-records"] });
      setPriceDialogOpen(false);
      setNewPrice(EMPTY_PRICE_FORM);
    },
  });

  // ─── Loading state ──────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="text-center py-20">
        <p className="text-muted-foreground">Product not found.</p>
        <Button variant="link" className="mt-2" onClick={() => navigate("/products")}>
          Back to Products
        </Button>
      </div>
    );
  }

  // ─── Вычисления ─────────────────────────────────────────────────────────────
  const latestPrices: Record<string, any> = {};
  (priceRecords as any[])
    .filter((r) => r.product_id === product.id)
    .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
    .forEach((r) => {
      if (!latestPrices[r.competitor_id]) latestPrices[r.competitor_id] = r;
    });

  const prices = Object.values(latestPrices).map((r: any) => r.price as number);
  const stats =
    prices.length > 0
      ? {
          lowest: Math.min(...prices),
          highest: Math.max(...prices),
          avg: prices.reduce((a, b) => a + b, 0) / prices.length,
          count: prices.length,
        }
      : null;

  // ─── Handlers ───────────────────────────────────────────────────────────────
  const handleScrape = async () => {
    setScraping(true);
    try {
      // Парсим нашу цену для этого продукта
      await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: product.id }),
      });
      // Парсим цены конкурентов для этого продукта
      await fetch("/api/scrape-competitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: product.id }),
      });
      queryClient.invalidateQueries({ queryKey: ["price-records"] });
      queryClient.invalidateQueries({ queryKey: ["product", productId] });
    } finally {
      setScraping(false);
    }
  };

  const handleAddPrice = () => {
    addPriceMutation.mutate({
      product_id: product.id,
      competitor_id: newPrice.competitor_id,
      price: parseFloat(newPrice.price),
      source_url: newPrice.source_url || undefined,
      scraped_at: new Date().toISOString(),
    });
  };

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9"
            onClick={() => navigate("/products")}
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight">{product.name}</h1>
              <PricePositionBadge
                ourPrice={product.our_price}
                lowestPrice={stats?.lowest}
                highestPrice={stats?.highest}
                avgPrice={stats?.avg}
                competitorCount={stats?.count ?? 0}
              />
            </div>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <Badge variant="secondary" className="text-xs capitalize">
                {(product.category || "other").replace(/_/g, " ")}
              </Badge>
              {product.sku && (
                <span className="text-xs text-muted-foreground">SKU: {product.sku}</span>
              )}
              <span className="text-sm font-semibold">
                Our Price: {formatCurrency(product.our_price, product.currency)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(product.our_url || product.competitor_urls?.some((u: any) => u.url)) && (
            <Button variant="outline" onClick={handleScrape} disabled={scraping}>
              <RefreshCw className={`w-4 h-4 mr-2 ${scraping ? "animate-spin" : ""}`} />
              {scraping ? "Updating..." : "Update Prices"}
            </Button>
          )}
          <Button onClick={() => setPriceDialogOpen(true)}>
            <Plus className="w-4 h-4 mr-2" /> Add Price Record
          </Button>
        </div>
      </div>

      {/* Competitor Price Table */}
      <CompetitorPriceTable
        product={product}
        latestPrices={latestPrices}
        competitors={competitors}
      />

      {/* Market Summary */}
      <MarketSummary
        product={product}
        latestPrices={latestPrices}
        competitors={competitors}
      />

      {/* Price History Chart */}
      <PriceHistoryChart
        product={product}
        priceRecords={priceRecords}
        competitors={competitors}
      />

      {/* Add Price Dialog */}
      <Dialog open={priceDialogOpen} onOpenChange={setPriceDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Price Record</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Competitor *</Label>
              <Select
                value={newPrice.competitor_id}
                onValueChange={(v) => setNewPrice({ ...newPrice, competitor_id: v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select competitor" />
                </SelectTrigger>
                <SelectContent>
                  {(competitors as any[]).map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Price *</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={newPrice.price}
                onChange={(e) => setNewPrice({ ...newPrice, price: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label>Source URL (optional)</Label>
              <Input
                placeholder="https://..."
                value={newPrice.source_url}
                onChange={(e) => setNewPrice({ ...newPrice, source_url: e.target.value })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPriceDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddPrice}
              disabled={
                !newPrice.competitor_id ||
                !newPrice.price ||
                addPriceMutation.isPending
              }
            >
              {addPriceMutation.isPending ? "Adding..." : "Add Record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
