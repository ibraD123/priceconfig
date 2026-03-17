import React, { useState, useEffect } from "react";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Plus, Trash2 } from "lucide-react";

// ─── Константы ────────────────────────────────────────────────────────────────
const CATEGORIES = [
  { value: "gold_coins",       label: "Gold Coins" },
  { value: "silver_coins",     label: "Silver Coins" },
  { value: "platinum_coins",   label: "Platinum Coins" },
  { value: "gold_bars",        label: "Gold Bars" },
  { value: "silver_bars",      label: "Silver Bars" },
  { value: "platinum_bars",    label: "Platinum Bars" },
  { value: "collectible_coins", label: "Collectible Coins" },
  { value: "other",            label: "Other" },
];

const CURRENCIES  = ["RUB", "USD", "EUR", "GBP", "CHF", "CAD", "AUD"];
const FREQUENCIES = [
  { value: "hourly", label: "Hourly" },
  { value: "daily",  label: "Daily" },
  { value: "weekly", label: "Weekly" },
];

// ─── Типы ─────────────────────────────────────────────────────────────────────
interface CompetitorUrl {
  competitor_id: string;
  url: string;
  css_selector: string;
  update_frequency: string;
}

interface ProductForm {
  name: string;
  category: string;
  sku: string;
  our_price: string;
  our_url: string;
  our_css_selector: string;
  currency: string;
  competitor_urls: CompetitorUrl[];
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: any | null;
  competitors: any[];
  onSave: (data: any) => Promise<void>;
}
// ─────────────────────────────────────────────────────────────────────────────

const EMPTY_FORM: ProductForm = {
  name: "",
  category: "gold_coins",
  sku: "",
  our_price: "",
  our_url: "",
  our_css_selector: "",
  currency: "RUB",
  competitor_urls: [],
};

export default function ProductFormDialog({
  open,
  onOpenChange,
  product,
  competitors,
  onSave,
}: Props) {
  const [form, setForm]     = useState<ProductForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError]   = useState<string | null>(null);

  // Заполняем форму при редактировании
  useEffect(() => {
    if (open) {
      setError(null);
      if (product) {
        setForm({
          name:             product.name             ?? "",
          category:         product.category         ?? "gold_coins",
          sku:              product.sku              ?? "",
          our_price:        product.our_price != null ? String(product.our_price) : "",
          our_url:          product.our_url          ?? "",
          our_css_selector: product.our_css_selector ?? "",
          currency:         product.currency         ?? "RUB",
          competitor_urls:  product.competitor_urls  ?? [],
        });
      } else {
        setForm(EMPTY_FORM);
      }
    }
  }, [product, open]);

  // ─── Competitor URL helpers ────────────────────────────────────────────────
  const addCompetitorUrl = () => {
    setForm((f) => ({
      ...f,
      competitor_urls: [
        ...f.competitor_urls,
        { competitor_id: "", url: "", css_selector: "", update_frequency: "daily" },
      ],
    }));
  };

  const removeCompetitorUrl = (idx: number) => {
    setForm((f) => ({
      ...f,
      competitor_urls: f.competitor_urls.filter((_, i) => i !== idx),
    }));
  };

  const updateCompetitorUrl = (idx: number, field: keyof CompetitorUrl, value: string) => {
    setForm((f) => ({
      ...f,
      competitor_urls: f.competitor_urls.map((cu, i) =>
        i === idx ? { ...cu, [field]: value } : cu
      ),
    }));
  };

  // ─── Save ──────────────────────────────────────────────────────────────────
  const handleSave = async () => {
    setError(null);

    // Валидация
    if (!form.name.trim()) {
      setError("Product name is required.");
      return;
    }

    setSaving(true);
    try {
      const data: any = { ...form };

      // our_price: если указана — парсим, если нет — не передаём
      if (form.our_price.trim() !== "") {
        const parsed = parseFloat(form.our_price);
        if (isNaN(parsed) || parsed < 0) {
          setError("Our price must be a valid positive number.");
          return;
        }
        data.our_price = parsed;
      } else {
        delete data.our_price;
      }

      // Фильтруем конкурентские URL без competitor_id
      data.competitor_urls = form.competitor_urls.filter(
        (cu) => cu.competitor_id && cu.url.trim()
      );

      await onSave(data);
      onOpenChange(false);
    } catch (e: any) {
      setError(e?.message ?? "Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{product ? "Edit Product" : "Add Product"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            {/* Name */}
            <div className="col-span-2 space-y-2">
              <Label>Product Name *</Label>
              <Input
                placeholder="e.g. 1 oz Gold Coin – St. George"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            {/* Category */}
            <div className="space-y-2">
              <Label>Category</Label>
              <Select
                value={form.category}
                onValueChange={(v) => setForm({ ...form, category: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* SKU */}
            <div className="space-y-2">
              <Label>SKU (optional)</Label>
              <Input
                placeholder="e.g. GC-001"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
              />
            </div>

            {/* Our price — теперь редактируемое, обновляется вручную или автопарсером */}
            <div className="space-y-2">
              <Label>Our Price</Label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00 (auto-updated by scraper)"
                value={form.our_price}
                onChange={(e) => setForm({ ...form, our_price: e.target.value })}
              />
            </div>

            {/* Currency */}
            <div className="space-y-2">
              <Label>Currency</Label>
              <Select
                value={form.currency}
                onValueChange={(v) => setForm({ ...form, currency: v })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Our URL */}
            <div className="col-span-2 space-y-2">
              <Label>Our URL (for auto price parsing)</Label>
              <Input
                placeholder="https://oursite.ru/product-page"
                value={form.our_url}
                onChange={(e) => setForm({ ...form, our_url: e.target.value })}
              />
            </div>

            {/* CSS selector */}
            <div className="col-span-2 space-y-2">
              <Label>CSS Selector for our price (optional)</Label>
              <Input
                placeholder=".price-value"
                value={form.our_css_selector}
                onChange={(e) => setForm({ ...form, our_css_selector: e.target.value })}
              />
            </div>
          </div>

          {/* Competitor URLs */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="text-sm font-semibold">Competitor URLs</Label>
              <Button variant="outline" size="sm" onClick={addCompetitorUrl}>
                <Plus className="w-3 h-3 mr-1" /> Add URL
              </Button>
            </div>

            {form.competitor_urls.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                No competitor URLs added yet
              </p>
            ) : (
              form.competitor_urls.map((cu, idx) => (
                <div key={idx} className="p-3 border rounded-lg space-y-3 bg-muted/30">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 space-y-2">
                      <Label className="text-xs">Competitor</Label>
                      <Select
                        value={cu.competitor_id}
                        onValueChange={(v) => updateCompetitorUrl(idx, "competitor_id", v)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select competitor" />
                        </SelectTrigger>
                        <SelectContent>
                          {competitors.map((c) => (
                            <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0 mt-5 text-destructive hover:text-destructive"
                      onClick={() => removeCompetitorUrl(idx)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-xs">Product URL</Label>
                    <Input
                      placeholder="https://competitor.com/product-page"
                      value={cu.url}
                      onChange={(e) => updateCompetitorUrl(idx, "url", e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label className="text-xs">CSS Selector (optional)</Label>
                      <Input
                        placeholder=".price-value"
                        value={cu.css_selector}
                        onChange={(e) => updateCompetitorUrl(idx, "css_selector", e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-xs">Update Frequency</Label>
                      <Select
                        value={cu.update_frequency}
                        onValueChange={(v) => updateCompetitorUrl(idx, "update_frequency", v)}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {FREQUENCIES.map((f) => (
                            <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Error message */}
          {error && (
            <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !form.name.trim()}>
            {saving ? "Saving..." : product ? "Update" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
