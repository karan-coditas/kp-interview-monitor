import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/lib/auth-context';
import { adminApi, type Location } from '@/features/admin/api';

function LocationSettingsForm({ location }: { location: Location }) {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState({
    timezone: location.timezone,
    checkInWindowMins: location.checkInWindowMins,
    graceMinutes: location.graceMinutes,
    warningMinutes: location.warningMinutes,
    defaultSlotMins: location.defaultSlotMins,
    eodTime: location.eodTime,
  });

  const mutation = useMutation({
    mutationFn: () => adminApi.updateLocationSettings(location.id, form, accessToken!),
    onSuccess: () => {
      toast.success('Location settings saved');
      qc.invalidateQueries({ queryKey: ['admin-locations'] });
    },
    onError: () => toast.error('Failed to save settings'),
  });

  const field = (label: string, key: keyof typeof form, type: 'text' | 'number' = 'text') => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <input
        type={type}
        className="w-full rounded border border-border px-3 py-2 text-sm"
        value={form[key]}
        onChange={(e) =>
          setForm((f) => ({
            ...f,
            [key]: type === 'number' ? Number(e.target.value) : e.target.value,
          }))
        }
      />
    </div>
  );

  return (
    <div className="rounded border p-4 space-y-4">
      <h3 className="font-medium">{location.name}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {field('Timezone (IANA)', 'timezone')}
        {field('EOD Time (HH:MM)', 'eodTime')}
        {field('Check-in Window (min)', 'checkInWindowMins', 'number')}
        {field('Grace Period (min)', 'graceMinutes', 'number')}
        {field('Warning Before End (min)', 'warningMinutes', 'number')}
        {field('Default Slot Length (min)', 'defaultSlotMins', 'number')}
      </div>
      <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
        {mutation.isPending ? 'Saving…' : 'Save Settings'}
      </Button>
    </div>
  );
}

export function AdminSettingsTab() {
  const { accessToken } = useAuth();

  const { data: locations, isLoading } = useQuery({
    queryKey: ['admin-locations'],
    queryFn: () => adminApi.getLocations(accessToken!),
    enabled: !!accessToken,
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!locations?.length) return <p className="text-sm text-muted-foreground">No locations found.</p>;

  return (
    <div className="space-y-6">
      {locations.map((l) => (
        <LocationSettingsForm key={l.id} location={l} />
      ))}
    </div>
  );
}
