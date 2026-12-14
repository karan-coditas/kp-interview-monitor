import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useAuth } from '@/lib/auth-context';
import { adminApi, type AdminUser } from '@/features/admin/api';

const ROLES = ['ADMIN', 'TA', 'SECURITY', 'INTERVIEWER'];

export function AdminUsersTab() {
  const { accessToken } = useAuth();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<AdminUser>>({});
  const [settingPasswordFor, setSettingPasswordFor] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const { data: users, isLoading } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => adminApi.getUsers(accessToken!),
    enabled: !!accessToken,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Partial<AdminUser> }) =>
      adminApi.updateUser(id, body, accessToken!),
    onSuccess: () => {
      toast.success('User updated');
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setEditing(null);
    },
    onError: () => toast.error('Failed to update user'),
  });

  const setPasswordMutation = useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) =>
      adminApi.setUserPassword(id, password, accessToken!),
    onSuccess: () => {
      toast.success('Password updated');
      setSettingPasswordFor(null);
      setNewPassword('');
    },
    onError: () => toast.error('Failed to set password'),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="pb-2 pr-4 font-medium">Name</th>
            <th className="pb-2 pr-4 font-medium">Email</th>
            <th className="pb-2 pr-4 font-medium">Role</th>
            <th className="pb-2 pr-4 font-medium">Status</th>
            <th className="pb-2 font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {users?.map((u) => (
            <tr key={u.id} className="border-b last:border-0">
              <td className="py-2 pr-4">{u.name}</td>
              <td className="py-2 pr-4 text-muted-foreground">{u.email}</td>
              <td className="py-2 pr-4">
                {editing === u.id ? (
                  <Select
                    value={draft.role ?? u.role ?? ''}
                    onValueChange={(v) => setDraft((d) => ({ ...d, role: v }))}
                  >
                    <SelectTrigger className="h-7 w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="">No role</SelectItem>
                      {ROLES.map((r) => (
                        <SelectItem key={r} value={r}>{r}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Badge variant="outline">{u.role ?? 'None'}</Badge>
                )}
              </td>
              <td className="py-2 pr-4">
                {editing === u.id ? (
                  <Select
                    value={String(draft.active ?? u.active)}
                    onValueChange={(v) => setDraft((d) => ({ ...d, active: v === 'true' }))}
                  >
                    <SelectTrigger className="h-7 w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="true">Active</SelectItem>
                      <SelectItem value="false">Inactive</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <span className={u.active ? 'text-green-600' : 'text-red-500'}>
                    {u.active ? 'Active' : 'Inactive'}
                  </span>
                )}
              </td>
              <td className="py-2">
                {editing === u.id ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => updateMutation.mutate({ id: u.id, body: draft })}
                      disabled={updateMutation.isPending}
                    >
                      Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : settingPasswordFor === u.id ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Min 8 chars"
                      className="h-7 w-32 rounded border bg-background px-2 text-xs outline-none focus:ring-1 focus:ring-ring"
                    />
                    <Button
                      size="sm"
                      onClick={() => {
                        if (newPassword.length < 8) {
                          toast.error('Password must be at least 8 characters');
                          return;
                        }
                        setPasswordMutation.mutate({ id: u.id, password: newPassword });
                      }}
                      disabled={setPasswordMutation.isPending}
                    >
                      Set
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => { setSettingPasswordFor(null); setNewPassword(''); }}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { setEditing(u.id); setDraft({}); }}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => { setSettingPasswordFor(u.id); setNewPassword(''); }}
                    >
                      Set password
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
