import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import { format, subDays, eachDayOfInterval } from "date-fns";
import { formatCurrency } from "@/utils";

const COLORS = [
  "hsl(230, 70%, 55%)",
  "hsl(35, 90%, 55%)",
  "hsl(280, 60%, 55%)",
  "hsl(0, 72%, 51%)",
  "hsl(200, 70%, 50%)",
  "hsl(320, 60%, 55%)",
];

const RANGE_OPTIONS = [
  { label: "7d",  days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "All", days: 9999 },
];

interface Props {
  product: any;
  priceRecords: any[];
  competitors: any[];
}

export default function PriceHistoryChart({ product, priceRecords, competitors }: Props) {
  const [days, setDays] = useState(30);
  const currency = product.currency || "USD";

  const now = new Date();
  const cutoff = days === 9999 ? new Date(0) : subDays(now, days);

  const productRecords = priceRecords
    .filter((r) => r.product_id === product.id && new Date(r.created_date) >= cutoff)
    .sort((a, b) => new Date(a.created_date).getTime() - new Date(b.created_date).getTime());

  const compIds = [...new Set(productRecords.map((r: any) => r.competitor_id))] as string[];

  // Build per-competitor price maps: date → price
  const compPriceMaps: Record<string, Record<string, number>> = {};
  compIds.forEach((compId) => {
    const dateMap: Record<string, number> = {};
    productRecords
      .filter((r) => r.competitor_id === compId)
      .forEach((r) => {
        const key = format(new Date(r.created_date), "yyyy-MM-dd");
        dateMap[key] = r.price;
      });
    compPriceMaps[compId] = dateMap;
  });

  const earliestRecord = productRecords[0];

  if (!earliestRecord) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Price History</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-12">
            No price history data available.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Берём максимум из даты первой записи и cutoff, чтобы не генерировать
  // тысячи дней при выборе "All" на старых данных
  const startDate = new Date(
    Math.max(new Date(earliestRecord.created_date).getTime(), cutoff.getTime())
  );
  const allDays = eachDayOfInterval({ start: startDate, end: now });

  // Carry-forward: если у конкурента нет записи на дату — берём последнюю известную
  const lastKnown: Record<string, number> = {};
  const chartData = allDays.map((day) => {
    const dateKey = format(day, "yyyy-MM-dd");
    const point: Record<string, any> = {
      date: dateKey,
      "Our Price": product.our_price,
    };
    compIds.forEach((compId) => {
      if (compPriceMaps[compId][dateKey] !== undefined) {
        lastKnown[compId] = compPriceMaps[compId][dateKey];
      }
      const compName = competitors.find((c) => c.id === compId)?.name ?? compId;
      point[compName] = lastKnown[compId] ?? null;
    });
    return point;
  });

  const compNames = compIds.map(
    (id) => competitors.find((c) => c.id === id)?.name ?? id
  );
  const allPriceValues = productRecords.map((r: any) => r.price as number).concat([product.our_price]);
  const minY = Math.min(...allPriceValues) * 0.995;
  const maxY = Math.max(...allPriceValues) * 1.005;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <CardTitle className="text-base font-semibold">Price History</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Our price vs {compNames.length} competitor{compNames.length !== 1 ? "s" : ""}
            </p>
          </div>
          <div className="flex gap-1">
            {RANGE_OPTIONS.map(({ label, days: d }) => (
              <Button
                key={label}
                variant={days === d ? "default" : "ghost"}
                size="sm"
                className="text-xs h-7 px-2.5"
                onClick={() => setDays(d)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-80">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 11 }}
                tickFormatter={(d) => format(new Date(d), "MMM d")}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 11 }}
                domain={[minY, maxY]}
                tickFormatter={(v) => formatCurrency(v, currency)}
                width={90}
              />
              <Tooltip
                contentStyle={{
                  background: "hsl(var(--card))",
                  border: "1px solid hsl(var(--border))",
                  borderRadius: "8px",
                  fontSize: "12px",
                }}
                labelFormatter={(d) => format(new Date(d), "MMM d, yyyy")}
                formatter={(value: any, name: string) => [
                  value != null ? formatCurrency(value, currency) : "—",
                  name,
                ]}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              {/* Наша цена — жирная зелёная линия */}
              <Line
                type="monotone"
                dataKey="Our Price"
                stroke="hsl(160, 60%, 42%)"
                strokeWidth={2.5}
                dot={false}
                connectNulls
              />
              {/* Линии конкурентов */}
              {compNames.map((name, idx) => (
                <Line
                  key={name}
                  type="stepAfter"
                  dataKey={name}
                  stroke={COLORS[idx % COLORS.length]}
                  strokeWidth={1.5}
                  strokeDasharray="5 4"
                  dot={false}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
