import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Pencil, Trash2, ExternalLink, Users } from "lucide-react";

const fetchCompetitors  = async () => (await fetch("/api/competitors")).json();
const fetchPriceRecords = async () => (await fetch("/api/price-records")).json();

interface Competitor { id: string; name: string; website?: string; }
interface CompetitorFormData { name: string; website: string; }
const EMPTY_FORM: CompetitorFormData = { name: "", website: "" };

export default function Competitors() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Competitor | null>(null);
  const [form, setForm] = useState<CompetitorFormData>(EMPTY_FORM);

  const { data: competitors = [], isLoading } = useQuery<Competitor[]>({
    queryKey: ["competitors"], queryFn: fetchCompetitors, initialData: [],
  });
  const { data: priceRecords = [] } = useQuery<any[]>({
    queryKey: ["price-records"], queryFn: fetchPriceRecords, initialData: [],
  });

  const createMutation = useMutation({
    mutationFn: (data: CompetitorFormData) =>
      fetch("/api/competitors", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["competitors"] }),
  });
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: CompetitorFormData }) =>
      fetch(`/api/competitors/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["competitors"] }),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => fetch(`/api/competitors/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["competitors"] }),
  });

  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setDialogOpen(true); };
  const openEdit = (c: Competitor) => { setEditing(c); setForm({ name: c.name, website: c.website ?? "" }); setDialogOpen(true); };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    if (editing) { await updateMutation.mutateAsync({ id: editing.id, data: form }); }
    else { await createMutation.mutateAsync(form); }
    setDialogOpen(false); setForm(EMPTY_FORM); setEditing(null);
  };

  const getTrackedCount = (competitorId: string) =>
    new Set(priceRecords.filter((r: any) => r.competitor_id === competitorId).map((r: any) => r.product_id)).size;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48" />
        <div className="space-y-3">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Competitors</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {competitors.length} competitor{competitors.length !== 1 ? "s" : ""} being tracked
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4 mr-2" /> Add Competitor
        </Button>
      </div>

      {/* Table */}
      <Card className="border-border/60 overflow-hidden">
        <CardContent className="p-0">
          {competitors.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16">
              <div className="w-16 h-16 rounded-full bg-muted/60 flex items-center justify-center mb-4">
                <Users className="w-7 h-7 text-muted-foreground/40" />
              </div>
              <p className="text-sm font-medium text-foreground/80 mb-1">No competitors yet</p>
              <p className="text-xs text-muted-foreground">Add your first competitor to start tracking prices.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Name</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider">Website</TableHead>
                    <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-center">Products Tracked</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {competitors.map((competitor) => (
                    <TableRow
                      key={competitor.id}
                      className="group hover:bg-muted/30 transition-colors cursor-pointer"
                      onClick={() => navigate(`/competitors/${competitor.id}`)}
                    >
                      <TableCell>
                        <p className="font-medium text-sm group-hover:text-primary transition-colors">{competitor.name}</p>
                      </TableCell>
                      <TableCell>
                        {competitor.website ? (
                          <a href={competitor.website} target="_blank" rel="noopener noreferrer"
                            className="text-sm text-primary hover:underline flex items-center gap-1 w-fit"
                            onClick={(e) => e.stopPropagation()}>
                            {competitor.website}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-sm text-muted-foreground/50">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge variant="secondary" className="text-xs font-normal">
                          {getTrackedCount(competitor.id)} products
                        </Badge>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center gap-1 justify-end opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(competitor)}>
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => deleteMutation.mutate(competitor.id)} disabled={deleteMutation.isPending}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Competitor" : "Add Competitor"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>Name *</Label>
              <Input placeholder="e.g. GoldSilver.com" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Website</Label>
              <Input placeholder="https://example.com" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={!form.name.trim() || createMutation.isPending || updateMutation.isPending}>
              {editing ? "Save Changes" : "Add Competitor"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
