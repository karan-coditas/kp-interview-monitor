import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { useAuth } from '@/lib/auth-context';
import { adminApi, type FeedbackTemplate } from '@/features/admin/api';

function CreateTemplateDialog() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [criteriaRaw, setCriteriaRaw] = useState(
    '[{"key":"technical","label":"Technical Skills","scale":5},{"key":"communication","label":"Communication","scale":5}]',
  );

  const mutation = useMutation({
    mutationFn: () => {
      const criteria = JSON.parse(criteriaRaw) as FeedbackTemplate['criteria'];
      return adminApi.createTemplate({ name, criteria, isDefault }, accessToken!);
    },
    onSuccess: () => {
      toast.success('Template created');
      qc.invalidateQueries({ queryKey: ['admin-templates'] });
      setOpen(false);
    },
    onError: () => toast.error('Failed to create template'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">New Template</Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New Feedback Template</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1">
            <Label>Name</Label>
            <input
              className="w-full rounded border border-border px-3 py-2 text-sm"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Criteria (JSON array)</Label>
            <textarea
              className="w-full rounded border border-border px-3 py-2 text-sm font-mono"
              rows={6}
              value={criteriaRaw}
              onChange={(e) => setCriteriaRaw(e.target.value)}
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            Set as default template
          </label>
          <Button
            className="w-full"
            onClick={() => mutation.mutate()}
            disabled={!name || mutation.isPending}
          >
            Create
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AdminTemplatesTab() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();

  const { data: templates, isLoading } = useQuery({
    queryKey: ['admin-templates'],
    queryFn: () => adminApi.getTemplates(accessToken!),
    enabled: !!accessToken,
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) => adminApi.updateTemplate(id, { isDefault: true }, accessToken!),
    onSuccess: () => {
      toast.success('Default template updated');
      qc.invalidateQueries({ queryKey: ['admin-templates'] });
    },
    onError: () => toast.error('Failed to set default'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => adminApi.deleteTemplate(id, accessToken!),
    onSuccess: () => {
      toast.success('Template deleted');
      qc.invalidateQueries({ queryKey: ['admin-templates'] });
    },
    onError: () => toast.error('Cannot delete — template has feedback entries'),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CreateTemplateDialog />
      </div>
      <div className="space-y-3">
        {templates?.map((t) => (
          <div key={t.id} className="rounded border p-4 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-medium">{t.name}</span>
                {t.isDefault && <Badge>Default</Badge>}
                {!t.isActive && <Badge variant="secondary">Inactive</Badge>}
              </div>
              <div className="flex gap-2">
                {!t.isDefault && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDefaultMutation.mutate(t.id)}
                    disabled={setDefaultMutation.isPending}
                  >
                    Set Default
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={() => deleteMutation.mutate(t.id)}
                  disabled={deleteMutation.isPending}
                >
                  Delete
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {(t.criteria as Array<{ label: string }>).map((c) => c.label).join(', ')}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
