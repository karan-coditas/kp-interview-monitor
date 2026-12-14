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
import { adminApi, type Room, type Location } from '@/features/admin/api';

function CreateRoomDialog({ locations }: { locations: Location[] }) {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [capacity, setCapacity] = useState(1);
  const [locationId, setLocationId] = useState('');

  const mutation = useMutation({
    mutationFn: () => adminApi.createRoom({ name, capacity, locationId }, accessToken!),
    onSuccess: () => {
      toast.success('Room created');
      qc.invalidateQueries({ queryKey: ['admin-rooms'] });
      setOpen(false);
      setName('');
    },
    onError: () => toast.error('Failed to create room'),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Add Room</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Room</DialogTitle>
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
            <Label>Capacity</Label>
            <input
              type="number"
              min={1}
              className="w-full rounded border border-border px-3 py-2 text-sm"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
            />
          </div>
          <div className="space-y-1">
            <Label>Location</Label>
            <select
              className="w-full rounded border border-border bg-background px-3 py-2 text-sm"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
            >
              <option value="">Select location</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </div>
          <Button
            className="w-full"
            onClick={() => mutation.mutate()}
            disabled={!name || !locationId || mutation.isPending}
          >
            Create
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AdminRoomsTab() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();

  const { data: rooms, isLoading } = useQuery({
    queryKey: ['admin-rooms'],
    queryFn: () => adminApi.getRooms(accessToken!),
    enabled: !!accessToken,
  });

  const { data: locations } = useQuery({
    queryKey: ['admin-locations'],
    queryFn: () => adminApi.getLocations(accessToken!),
    enabled: !!accessToken,
  });

  const toggleMutation = useMutation({
    mutationFn: (room: Room) =>
      adminApi.updateRoom(room.id, { active: !room.active }, accessToken!),
    onSuccess: () => {
      toast.success('Room updated');
      qc.invalidateQueries({ queryKey: ['admin-rooms'] });
    },
    onError: () => toast.error('Failed to update room'),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CreateRoomDialog locations={locations ?? []} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2 pr-4 font-medium">Name</th>
              <th className="pb-2 pr-4 font-medium">Location</th>
              <th className="pb-2 pr-4 font-medium">Capacity</th>
              <th className="pb-2 pr-4 font-medium">Status</th>
              <th className="pb-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rooms?.map((r) => (
              <tr key={r.id} className="border-b last:border-0">
                <td className="py-2 pr-4">{r.name}</td>
                <td className="py-2 pr-4 text-muted-foreground">{r.location?.name ?? '—'}</td>
                <td className="py-2 pr-4">{r.capacity}</td>
                <td className="py-2 pr-4">
                  <Badge variant={r.active ? 'default' : 'secondary'}>
                    {r.active ? 'Active' : 'Inactive'}
                  </Badge>
                </td>
                <td className="py-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleMutation.mutate(r)}
                    disabled={toggleMutation.isPending}
                  >
                    {r.active ? 'Deactivate' : 'Activate'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
