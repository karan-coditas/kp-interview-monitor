import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdminUsersTab } from './tabs/AdminUsersTab';
import { AdminRoomsTab } from './tabs/AdminRoomsTab';
import { AdminSettingsTab } from './tabs/AdminSettingsTab';
import { AdminTemplatesTab } from './tabs/AdminTemplatesTab';
import { AdminAuditTab } from './tabs/AdminAuditTab';
import { AdminMetricsTab } from './tabs/AdminMetricsTab';
import { AdminReportsTab } from './tabs/AdminReportsTab';

export function AdminDashboardPage() {
  return (
    <div className="p-6 space-y-4">
      <h1 className="text-xl font-semibold">Admin Dashboard</h1>
      <Tabs defaultValue="dashboard">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="rooms">Rooms</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="audit">Audit Log</TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard" className="pt-4">
          <AdminMetricsTab />
        </TabsContent>
        <TabsContent value="reports" className="pt-4">
          <AdminReportsTab />
        </TabsContent>
        <TabsContent value="users" className="pt-4">
          <AdminUsersTab />
        </TabsContent>
        <TabsContent value="rooms" className="pt-4">
          <AdminRoomsTab />
        </TabsContent>
        <TabsContent value="settings" className="pt-4">
          <AdminSettingsTab />
        </TabsContent>
        <TabsContent value="templates" className="pt-4">
          <AdminTemplatesTab />
        </TabsContent>
        <TabsContent value="audit" className="pt-4">
          <AdminAuditTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
