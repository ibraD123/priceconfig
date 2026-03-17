import React from "react";
import { formatCurrency } from "@/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { ExternalLink } from "lucide-react";
import moment from "moment";


export default function CompetitorPriceTable({ product, latestPrices, competitors }) {
  const entries = Object.entries(latestPrices)
    .map(([compId, record]) => ({
      competitor: competitors.find((c) => c.id === compId),
      record,
      diff: record.price - product.our_price,
    }))
    .sort((a, b) => a.record.price - b.record.price);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base font-semibold">Price Comparison</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead className="text-xs font-semibold">Competitor</TableHead>
                <TableHead className="text-xs font-semibold text-right">Price</TableHead>
                <TableHead className="text-xs font-semibold text-right">vs Our Price</TableHead>
                <TableHead className="text-xs font-semibold">Last Checked</TableHead>
                <TableHead className="text-xs font-semibold"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                    No competitor prices recorded yet.
                  </TableCell>
                </TableRow>
              )}
              {entries.map(({ competitor, record, diff }) => (
                <TableRow key={record.id} className="hover:bg-muted/30">
                  <TableCell>
                    <div>
                      <p className="font-medium text-sm">{competitor?.name || "Unknown"}</p>
                      {competitor?.website && (
                        <p className="text-xs text-muted-foreground">{competitor.website}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-semibold text-sm">
                    {formatCurrency(record.price, product.currency)}
                  </TableCell>
                  <TableCell className="text-right">
                    <span
                      className={`text-sm font-medium ${
                        diff < 0
                          ? "text-emerald-600"
                          : diff > 0
                          ? "text-red-600"
                          : "text-muted-foreground"
                      }`}
                    >
                      {diff > 0 ? "+" : ""}
                      {formatCurrency(diff, product.currency)}
                    </span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {moment(record.created_date).fromNow()}
                  </TableCell>
                  <TableCell>
                    {record.source_url && (
                      <a
                        href={record.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:text-primary/80"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}