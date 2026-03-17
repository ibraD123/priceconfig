import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Card, CardContent, CardHeader,
  CardTitle, CardDescription,
} from "@/components/ui/card";
import { Save, Settings2, Bell, Building2 } from "lucide-react";
import { toast } from "sonner";

interface UserSettings {
  default_currency: string;
  email_alerts: boolean;
  dashboard_alerts: boolean;
  alert_price_drop_pct: string;
  default_update_frequency: string;
  company_name: string;
}

const DEFAULT_SETTINGS: UserSettings = {
  default_currency: "USD", email_alerts: true, dashboard_alerts: true,
  alert_price_drop_pct: "5", default_update_frequency: "daily", company_name: "",
};

const fetchUserSettings = async (): Promise<UserSettings> => {
  try { const res = await fetch("/api/settings"); if (!res.ok) throw new Error("not found"); return res.json(); }
  catch { return DEFAULT_SETTINGS; }
};
const saveUserSettings = async (settings: UserSettings): Promise<void> => {
  await fetch("/api/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
};

export default function Settings() {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => { fetchUserSettings().then((s) => { setSettings(s); setLoaded(true); }); }, []);

  const handleSave = async () => {
    setSaving(true);
    try { await saveUserSettings(settings); toast.success("Settings saved successfully"); }
    catch { toast.error("Failed to save settings"); }
    finally { setSaving(false); }
  };

  const set = (patch: Partial<UserSettings>) => setSettings((prev) => ({ ...prev, ...patch }));

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Configure your price monitoring preferences</p>
      </div>

      {/* General */}
      <Card className="relative overflow-hidden border-border/60">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-blue-500 opacity-60" />
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-100 dark:bg-blue-500/15 flex items-center justify-center">
              <Building2 className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div>
              <CardTitle className="text-base">General</CardTitle>
              <CardDescription>Basic configuration for your account</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Company Name</Label>
            <Input placeholder="Your business name" value={settings.company_name} onChange={(e) => set({ company_name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Default Currency</Label>
              <Select value={settings.default_currency} onValueChange={(v) => set({ default_currency: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["USD", "EUR", "GBP", "CHF", "CAD", "AUD", "RUB"].map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Default Update Frequency</Label>
              <Select value={settings.default_update_frequency} onValueChange={(v) => set({ default_update_frequency: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="hourly">Hourly</SelectItem>
                  <SelectItem value="daily">Daily</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Alert Preferences */}
      <Card className="relative overflow-hidden border-border/60">
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-amber-500 opacity-60" />
        <CardHeader>
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center">
              <Bell className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div>
              <CardTitle className="text-base">Alert Preferences</CardTitle>
              <CardDescription>Configure when and how you receive alerts</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/40">
            <div>
              <p className="text-sm font-medium">Dashboard Alerts</p>
              <p className="text-xs text-muted-foreground">Show alerts in the notification panel</p>
            </div>
            <Switch checked={settings.dashboard_alerts} onCheckedChange={(v) => set({ dashboard_alerts: v })} />
          </div>
          <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/40">
            <div>
              <p className="text-sm font-medium">Email Alerts</p>
              <p className="text-xs text-muted-foreground">Receive alerts via email</p>
            </div>
            <Switch checked={settings.email_alerts} onCheckedChange={(v) => set({ email_alerts: v })} />
          </div>
          <div className="space-y-2">
            <Label>Price Drop Threshold (%)</Label>
            <Input type="number" min="0" max="100" value={settings.alert_price_drop_pct} onChange={(e) => set({ alert_price_drop_pct: e.target.value })} className="w-32" />
            <p className="text-xs text-muted-foreground">Alert when a competitor price drops by more than this percentage</p>
          </div>
        </CardContent>
      </Card>

      <Button onClick={handleSave} disabled={saving || !loaded}>
        <Save className="w-4 h-4 mr-2" />
        {saving ? "Saving..." : "Save Settings"}
      </Button>
    </div>
  );
}
