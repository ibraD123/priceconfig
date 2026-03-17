import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Bell, CheckCircle, AlertTriangle, Info,
  TrendingDown, TrendingUp, Target,
} from "lucide-react";
import moment from "moment";

const alertIcons: Record<string, React.ElementType> = {
  price_drop: TrendingDown, price_increase: TrendingUp, below_market: TrendingDown,
  above_market: TrendingUp, target_reached: Target, warning: AlertTriangle, info: Info,
};

const severityStyles: Record<string, { bg: string; text: string; border: string; accent: string }> = {
  critical: { bg: "bg-red-100 dark:bg-red-500/15", text: "text-red-600", border: "border-red-200 dark:border-red-500/20", accent: "bg-red-500" },
  warning:  { bg: "bg-amber-100 dark:bg-amber-500/15", text: "text-amber-600", border: "border-amber-200 dark:border-amber-500/20", accent: "bg-amber-500" },
  info:     { bg: "bg-blue-100 dark:bg-blue-500/15", text: "text-blue-600", border: "border-blue-200 dark:border-blue-500/20", accent: "bg-blue-500" },
  success:  { bg: "bg-emerald-100 dark:bg-emerald-500/15", text: "text-emerald-600", border: "border-emerald-200 dark:border-emerald-500/20", accent: "bg-emerald-500" },
};

const fetchAlerts = async () => (await fetch("/api/alerts")).json();

export default function Alerts() {
  const queryClient = useQueryClient();
  const { data: alerts = [] } = useQuery({ queryKey: ["alerts"], queryFn: fetchAlerts, initialData: [] });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => fetch(`/api/alerts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_read: true }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["alerts"] }),
  });
  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      for (const alert of alerts.filter((a: any) => !a.is_read)) {
        await fetch(`/api/alerts/${alert.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_read: true }) });
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["alerts"] }),
  });

  const unreadCount = alerts.filter((a: any) => !a.is_read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Alerts</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount > 1 ? "s" : ""}` : "All caught up!"}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button variant="outline" onClick={() => markAllReadMutation.mutate()} disabled={markAllReadMutation.isPending} className="border-border/60">
            <CheckCircle className="w-4 h-4 mr-2" /> Mark All Read
          </Button>
        )}
      </div>

      <Card className="border-border/60 overflow-hidden">
        <CardContent className="p-0">
          {alerts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="w-16 h-16 rounded-full bg-muted/60 flex items-center justify-center mb-4">
                <Bell className="w-7 h-7 text-muted-foreground/40" />
              </div>
              <p className="text-sm font-medium text-foreground/80 mb-1">No alerts yet</p>
              <p className="text-xs text-muted-foreground">Alerts will appear here when price changes are detected.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {alerts.map((alert: any) => {
                const Icon = alertIcons[alert.alert_type] ?? Info;
                const style = severityStyles[alert.severity] ?? severityStyles.info;
                return (
                  <div
                    key={alert.id}
                    className={`relative flex items-start gap-4 p-4 transition-colors hover:bg-muted/30 ${
                      !alert.is_read ? "bg-primary/[0.02]" : ""
                    }`}
                  >
                    {/* Left accent */}
                    {!alert.is_read && (
                      <div className={`absolute left-0 top-3 bottom-3 w-[3px] rounded-full ${style.accent}`} />
                    )}

                    <div className={`w-9 h-9 rounded-lg ${style.bg} flex items-center justify-center shrink-0 mt-0.5`}>
                      <Icon className={`w-4 h-4 ${style.text}`} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <Badge className={`${style.bg} ${style.text} border ${style.border} text-xs shadow-none`}>
                          {alert.alert_type.replace(/_/g, " ")}
                        </Badge>
                        <Badge variant="outline" className="text-xs capitalize font-normal">{alert.severity}</Badge>
                        {!alert.is_read && <div className="w-2 h-2 rounded-full bg-primary" />}
                      </div>
                      <p className="text-sm">{alert.message}</p>
                      <div className="flex items-center gap-3 mt-2 flex-wrap">
                        <span className="text-xs text-muted-foreground">{moment(alert.created_date).fromNow()}</span>
                        {alert.product_name && <span className="text-xs text-muted-foreground">Product: {alert.product_name}</span>}
                        {alert.competitor_name && <span className="text-xs text-muted-foreground">Competitor: {alert.competitor_name}</span>}
                      </div>
                    </div>

                    {!alert.is_read && (
                      <Button variant="ghost" size="sm" className="shrink-0 text-xs h-7" onClick={() => markReadMutation.mutate(alert.id)} disabled={markReadMutation.isPending}>
                        Mark read
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
