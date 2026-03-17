import React from "react";
import { formatCurrency } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingDown, TrendingUp, Target, Award } from "lucide-react";


export default function MarketSummary({ product, latestPrices, competitors }) {
  const prices = Object.values(latestPrices).map((r) => r.price);
  if (prices.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Market Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-6">No price data available yet.</p>
        </CardContent>
      </Card>
    );
  }

  const avg = prices.reduce((a, b) => a + b, 0) / prices.length;
  const lowest = Math.min(...prices);
  const highest = Math.max(...prices);
  const allPrices = [...prices, product.our_price].sort((a, b) => a - b);
  const position = allPrices.indexOf(product.our_price) + 1;
  const total = allPrices.length;

  const lowestCompetitorId = Object.entries(latestPrices).find(
    ([, r]) => r.price === lowest
  )?.[0];
  const highestCompetitorId = Object.entries(latestPrices).find(
    ([, r]) => r.price === highest
  )?.[0];

  const lowestComp = competitors.find((c) => c.id === lowestCompetitorId);
  const highestComp = competitors.find((c) => c.id === highestCompetitorId);

  const items = [
    {
      icon: Target,
      bg: "bg-blue-500/10",
      color: "text-blue-600",
      label: "Average Price",
      value: formatCurrency(avg, product.currency),
    },
    {
      icon: TrendingDown,
      bg: "bg-emerald-500/10",
      color: "text-emerald-600",
      label: "Lowest Price",
      value: formatCurrency(lowest, product.currency),
      sub: lowestComp?.name,
    },
    {
      icon: TrendingUp,
      bg: "bg-red-500/10",
      color: "text-red-600",
      label: "Highest Price",
      value: formatCurrency(highest, product.currency),
      sub: highestComp?.name,
    },
    {
      icon: Award,
      bg: position === 1 ? "bg-emerald-500/10" : "bg-amber-500/10",
      color: position === 1 ? "text-emerald-600" : "text-amber-600",
      label: "Your Position",
      value: `${position}${position === 1 ? "st" : position === 2 ? "nd" : position === 3 ? "rd" : "th"} cheapest`,
      sub: `out of ${total} sellers`,
    },
  ];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">Market Summary</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4">
          {items.map((item, idx) => (
            <div key={idx} className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <div className={`w-9 h-9 rounded-lg ${item.bg} flex items-center justify-center shrink-0`}>
                <item.icon className={`w-4 h-4 ${item.color}`} />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className="text-sm font-semibold">{item.value}</p>
                {item.sub && <p className="text-xs text-muted-foreground">{item.sub}</p>}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}