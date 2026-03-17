import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import moment from "moment";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import { ArrowLeft, ExternalLink, Clock, Package } from "lucide-react";
import PricePositionBadge from "../components/dashboard/PricePositionBadge";
import { formatCurrency } from "@/utils";

const fetchCompetitor  = async (id: string) => (await fetch(`/api/competitors/${id}`)).json();
const fetchProducts    = async () => (await fetch("/api/products")).json();
const fetchPriceRecords = async () => (await fetch("/api/price-records")).json();

export default function CompetitorDetail() {
  const navigate = useNavigate();
  const params = useParams<{ id: string }>();
  const competitorId = params.id ?? new URLSearchParams(window.location.search).get("id") ?? "";

  const { data: competitor, isLoading: loadingComp } = useQuery({
    queryKey: ["competitor", competitorId], queryFn: () => fetchCompetitor(competitorId), enabled: !!competitorId,
  });
  const { data: products = [], isLoading: loadingProducts } = useQuery<any[]>({
    queryKey: ["products"], queryFn: fetchProducts, initialData: [],
  });
  const { data: priceRecords = [], isLoading: loadingPrices } = useQuery<any[]>({
    queryKey: ["price-records"], queryFn: fetchPriceRecords, initialData: [],
  });

  const isLoading = loadingComp || loadingProducts || loadingPrices;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 gap-4"><Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" /></div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (!competitor) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <p className="text-muted-foreground mb-2">Competitor not found.</p>
        <Button variant="link" onClick={() => navigate("/competitors")}>Back to Competitors</Button>
      </div>
    );
  }

  const rows = products.map((product: any) => {
    const records = (priceRecords as any[])
      .filter((r) => r.product_id === product.id && r.competitor_id === competitorId)
      .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime());
    if (!records.length) return null;
    const latest = records[0];
    const latestByComp: Record<string, any> = {};
    (priceRecords as any[]).filter((r) => r.product_id === product.id)
      .sort((a, b) => new Date(b.created_date).getTime() - new Date(a.created_date).getTime())
      .forEach((r) => { if (!latestByComp[r.competitor_id]) latestByComp[r.competitor_id] = r; });
    const allPrices = Object.values(latestByComp).map((r: any) => r.price);
    return {
      product, price: latest.price, source_url: latest.source_url, updated_at: latest.created_date,
      lowest: allPrices.length ? Math.min(...allPrices) : null,
      highest: allPrices.length ? Math.max(...allPrices) : null,
      avg: allPrices.length ? allPrices.reduce((a, b) => a + b, 0) / allPrices.length : null,
      competitorCount: allPrices.length,
    };
  }).filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => navigate("/competitors")}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{competitor.name}</h1>
          {competitor.website && (
            <a href={competitor.website} target="_blank" rel="noopener noreferrer"
              className="text-sm text-primary hover:underline flex items-center gap-1 mt-0.5 w-fit">
              {competitor.website}<ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <Card className="relative overflow-hidden border-border/60">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-blue-500 opacity-60" />
          <div className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-500/15 flex items-center justify-center">
                <Package className="w-3.5 h-3.5 text-blue-600" />
              </div>
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Products Tracked</p>
            </div>
            <p className="text-2xl font-bold">{rows.length}</p>
          </div>
        </Card>
        <Card className="relative overflow-hidden border-border/60">
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-amber-500 opacity-60" />
          <div className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center">
                <Clock className="w-3.5 h-3.5 text-amber-600" />
              </div>
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Last Update</p>
            </div>
            <p className="text-sm font-semibold">
              {rows.length ? moment(Math.max(...rows.map((r) => new Date(r!.updated_at).getTime()))).fromNow() : "—"}
            </p>
          </div>
        </Card>
      </div>

      {/* Price table */}
      <Card className="border-border/60 overflow-hidden">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Product Prices</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="text-center py-16">
              <p className="text-sm text-muted-foreground">No price data recorded for this competitor yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Product</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-right">Their Price</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-right">Our Price</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-center">Position</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Last Updated</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    if (!row) return null;
                    const { product, price, source_url, updated_at, lowest, highest, avg, competitorCount } = row;
                    const currency = product.currency || "USD";
                    const diff = price - product.our_price;
                    return (
                      <TableRow key={product.id} className="group hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => navigate(`/products/${product.id}`)}>
                        <TableCell>
                          <p className="font-medium text-sm group-hover:text-primary transition-colors">{product.name}</p>
                          <Badge variant="secondary" className="text-[10px] capitalize mt-0.5 font-normal">{(product.category || "other").replace(/_/g, " ")}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <p className="font-semibold text-sm tabular-nums">{formatCurrency(price, currency)}</p>
                          <p className={`text-[11px] ${diff < 0 ? "text-emerald-600" : diff > 0 ? "text-red-500" : "text-muted-foreground"}`}>
                            {diff > 0 ? "+" : ""}{formatCurrency(diff, currency)} vs us
                          </p>
                        </TableCell>
                        <TableCell className="text-right font-bold text-sm tabular-nums">{formatCurrency(product.our_price, currency)}</TableCell>
                        <TableCell className="text-center">
                          <PricePositionBadge ourPrice={product.our_price} lowestPrice={lowest ?? undefined} highestPrice={highest ?? undefined} avgPrice={avg ?? undefined} competitorCount={competitorCount} />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{moment(updated_at).fromNow()}</TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {source_url && (
                            <a href={source_url} target="_blank" rel="noopener noreferrer" className="text-primary hover:text-primary/80">
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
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
    </div>
  );
}
