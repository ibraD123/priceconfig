import React from "react";
import { Badge } from "@/components/ui/badge";

export default function PricePositionBadge({
  ourPrice,
  lowestPrice,
  highestPrice,
  avgPrice,
  competitorCount,
}) {
  if (!competitorCount || competitorCount === 0 || lowestPrice == null) {
    return (
      <Badge variant="outline" className="text-xs">
        No data
      </Badge>
    );
  }

  // Cheapest: at or below the lowest competitor price
  if (ourPrice <= lowestPrice) {
    return (
      <Badge className="bg-emerald-500/15 text-emerald-700 border border-emerald-500/20 text-xs font-medium">
        Cheapest
      </Badge>
    );
  }

  // Most Expensive: at or above the highest competitor price
  if (highestPrice != null && ourPrice >= highestPrice) {
    return (
      <Badge className="bg-rose-900/20 text-rose-800 border border-rose-700/20 text-xs font-medium">
        Most Expensive
      </Badge>
    );
  }

  const rangeTop = highestPrice != null ? highestPrice : avgPrice * 1.1;
  const range = rangeTop - lowestPrice;

  // Below Market: within the lowest 25% of the price range
  if (range > 0 && (ourPrice - lowestPrice) / range <= 0.25) {
    return (
      <Badge className="bg-green-500/10 text-green-700 border border-green-500/20 text-xs font-medium">
        Below Market
      </Badge>
    );
  }

  const pctVsAvg = ((ourPrice - avgPrice) / avgPrice) * 100;

  // Near Market: within 5% above the average
  if (pctVsAvg <= 5) {
    return (
      <Badge className="bg-amber-500/10 text-amber-700 border border-amber-500/20 text-xs font-medium">
        Near Market
      </Badge>
    );
  }

  // Above Market
  return (
    <Badge className="bg-red-500/10 text-red-600 border border-red-500/20 text-xs font-medium">
      Above Market
    </Badge>
  );
}