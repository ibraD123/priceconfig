import React, { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";
import { format, subDays, eachDayOfInterval } from "date-fns";
import { formatCurrency } from "@/utils";

const RANGE_OPTIONS = [
  { label: "7d",  days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "All", days: 9999 },
];

interface Props {
  product: any;
  competitor: any;
  priceRecords: any[];
  onClose: () => void;
}

export default function CompetitorProductChart({
  product,
  competitor,
  priceRecords,
  onClose,
}: Props) {
  const [days, setDays] = useState(30);
  const currency = product.currency || "USD";

  const now = new Date();
  const cutoff = days === 9999 ? new Date(0) : subDays(now, days);

  const records = priceRecords
    .filter(
      (r) =>
        r.product_id === product.id &&
        r.competitor_id === competitor.id &&
        new Date(r.created_date) >= cutoff
    )
    .sort((a, b) => new Date(a.created_date).getTime() - new Date(b.created_date).getTime());

  // Если нет записей — показываем заглушку без попытки генерировать интервал
  if (records.length === 0) {
    return (
      <Card className="border-primary/20 bg-primary/5">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <CardTitle className="text-sm font-semibold">{product.name}</CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {competitor.name} — Price History
              </p>
            </div>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground text-center py-8">
            No price history for this period.
          </p>
        </CardContent>
      </Card>
    );
  }

  // Начинаем с даты первой записи, а не с cutoff —
  // чтобы не генерировать тысячи пустых точек при "All"
  const startDate = new Date(
    Math.max(new Date(records[0].created_date).getTime(), cutoff.getTime())
  );
  const allDays = eachDayOfInterval({ start: startDate, end: now });

  let lastKnownPrice: number | null = null;
  const chartData = allDays.map((day) => {
    const dateKey = format(day, "yyyy-MM-dd");
    const record = records.find(
      (r) => format(new Date(r.created_date), "yyyy-MM-dd") === dateKey
    );
    if (record) lastKnownPrice = record.price;
    return {
      date: dateKey,
      [competitor.name]: lastKnownPrice,
      "Our Price": product.our_price,
    };
  });

  const priceValues = records.map((r: any) => r.price as number).concat([product.our_price]);
  const minPrice = Math.min(...priceValues) * 0.995;
  const maxPrice = Math.max(...priceValues) * 1.005;

  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <CardTitle className="text-sm font-semibold">{product.name}</CardTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              {competitor.name} — Price History
            </p>
          </div>
          <div className="flex items-center gap-1.5">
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
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 10 }}
                tickFormatter={(d) => format(new Date(d), "MMM d")}
                interval="preserveStartEnd"
              />
              <YAxis
                tick={{ fontSize: 10 }}
                domain={[minPrice, maxPrice]}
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
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Line
                type="stepAfter"
                dataKey={competitor.name}
                stroke="hsl(230, 70%, 55%)"
                strokeWidth={2}
                dot={{ r: 3 }}
                connectNulls={false}
              />
              <Line
                type="monotone"
                dataKey="Our Price"
                stroke="hsl(160, 60%, 45%)"
                strokeWidth={2}
                strokeDasharray="5 5"
                dot={false}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
