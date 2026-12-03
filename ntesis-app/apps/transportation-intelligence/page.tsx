'use client';

import {
  BarChart as BarChartIcon,
  Globe,
  MapPin,
  Truck,
  Plane,
  Ship,
  Activity,
  Clock,
  Shield,
  User,
  Lock,
  LogOut,
  Menu,
  ChevronRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  AreaChart,
  Area,
} from 'recharts';
import {
  KPICard,
  ChartWrapper,
  DataTable,
  ProvenanceBadge,
  SourceCitation,
  StatusIndicator,
  EmptyState,
  LoadingState,
  ErrorState,
} from '@ntesis/ui';
import { colors } from '@ntesis/design-system';

const ROAD_DATA = [
  { month: 'Jan', passenger: 45, freight: 32, total: 77 },
  { month: 'Feb', passenger: 43, freight: 30, total: 73 },
  { month: 'Mar', passenger: 47, freight: 34, total: 81 },
  { month: 'Apr', passenger: 44, freight: 31, total: 75 },
  { month: 'May', passenger: 46, freight: 33, total: 79 },
  { month: 'Jun', passenger: 48, freight: 35, total: 83 },
];

const AVIATION_DATA = [
  { month: 'Jan', domestic: 18, international: 12, total: 30 },
  { month: 'Feb', domestic: 16, international: 11, total: 27 },
  { month: 'Mar', domestic: 19, international: 13, total: 32 },
  { month: 'Apr', domestic: 17, international: 12, total: 29 },
  { month: 'May', domestic: 20, international: 14, total: 34 },
  { month: 'Jun', domestic: 21, international: 15, total: 36 },
];

const MARITIME_DATA = [
  { month: 'Jan', container: 22, bulk: 18, total: 40 },
  { month: 'Feb', container: 20, bulk: 17, total: 37 },
  { month: 'Mar', container: 23, bulk: 19, total: 42 },
  { month: 'Apr', container: 21, bulk: 18, total: 39 },
  { month: 'May', container: 24, bulk: 20, total: 44 },
  { month: 'Jun', container: 25, bulk: 21, total: 46 },
];

const FLEET_DATA = [
  { mode: 'Light Duty Vehicles', vehicles: 125000, emissions: 412, target: 380 },
  { mode: 'Heavy Duty Trucks', vehicles: 18500, emissions: 298, target: 275 },
  { mode: 'Commercial Aviation', vehicles: 1250, emissions: 156, target: 148 },
  { mode: 'Maritime Shipping', vehicles: 850, emissions: 134, target: 130 },
  { mode: 'Rail Freight', vehicles: 3200, emissions: 89, target: 84 },
  { mode: 'Public Transit', vehicles: 5400, emissions: 45, target: 42 },
];

const MODES = [
  { key: 'road', label: 'Road Transport', icon: Truck, color: colors.primary[600] },
  { key: 'aviation', label: 'Aviation', icon: Plane, color: colors.secondary[600] },
  { key: 'maritime', label: 'Maritime', icon: Ship, color: colors.accent[600] },
];

type TransportMode = 'road' | 'aviation' | 'maritime';

interface RoleGatedProps {
  children: React.ReactNode;
  requiredRole: string;
  userRole: string;
}

function RoleGate({ children, requiredRole, userRole }: RoleGatedProps): JSX.Element {
  const hasAccess = userRole === requiredRole || userRole === 'admin';

  if (!hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <Lock className="w-12 h-12 text-neutral-300 mb-4" aria-hidden="true" />
        <h3 className="text-lg font-semibold text-neutral-800">Access Restricted</h3>
        <p className="text-neutral-500 mt-2">
          This workflow requires {requiredRole} role. Your current role: {userRole}
        </p>
      </div>
    );
  }
  return <>{children}</>;
}

function ModeSelector({
  activeMode,
  onModeChange,
}: {
  activeMode: TransportMode;
  onModeChange: (mode: TransportMode) => void;
}): JSX.Element {
  return (
    <div className="flex gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
      {MODES.map((mode) => (
        <button
          key={mode.key}
          onClick={() => onModeChange(mode.key)}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
            activeMode === mode.key
              ? `bg-white text-neutral-900 shadow-sm border border-neutral-200`
              : 'text-neutral-500 hover:text-neutral-700 hover:bg-neutral-100'
          }`}
        >
          <mode.icon className="w-4 h-4" aria-hidden="true" />
          {mode.label}
        </button>
      ))}
    </div>
  );
}

export default function TransportationIntelligencePage() {
  const [userRole, setUserRole] = React.useState<string>('analyst');
  const [activeMode, setActiveMode] = React.useState<TransportMode>('road');

  const modeData = {
    road: ROAD_DATA,
    aviation: AVIATION_DATA,
    maritime: MARITIME_DATA,
  };

  const currentData = modeData[activeMode];

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-secondary-600 flex items-center justify-center text-white font-bold">
                T
              </div>
              <div>
                <h1 className="text-sm font-semibold text-neutral-900 leading-tight">
                  Transportation Intelligence
                </h1>
                <p className="text-xs text-neutral-500">Mode-specific emissions analytics &amp; workflows</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="hidden md:flex flex-col items-end gap-1">
                <span className="text-xs font-medium text-neutral-900">User Role</span>
                <select
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value)}
                  className="w-32 text-xs bg-neutral-100 border border-neutral-200 rounded-md px-2 py-1 focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="analyst">Analyst</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <StatusIndicator status="operational" label="System operational" />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Mode Selection & Role Gate Notice */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">Transport Mode Workflows</h2>
              <p className="text-sm text-neutral-500">
                Select a transport mode to view detailed emissions analytics. Access is role-gated.
              </p>
            </div>
            <ModeSelector activeMode={activeMode} onModeChange={setActiveMode} />
          </div>

          <RoleGate requiredRole="analyst" userRole={userRole}>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
              <div className="flex items-start gap-3">
                <Shield className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="text-sm text-blue-800">
                    <strong>Role: {userRole}</strong> - You have access to all transport mode workflows.
                  </p>
                </div>
              </div>
            </div>
          </RoleGate>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4 mb-8">
          <KPICard
            title="Total Emissions"
            value={currentData.reduce((sum, d) => sum + d.total, 0)}
            unit="kt CO₂e"
            change={{ value: -1.5, label: 'vs last period' }}
            provenance="MEASURED"
            reportingPeriod="Q2 2024"
          />
          <KPICard
            title="Active Vehicles"
            value={FLEET_DATA.find((f) => f.mode.includes(activeMode.charAt(0).toUpperCase() + activeMode.slice(1)))?.vehicles || 0}
            unit="units"
            provenance="ESTIMATED"
            reportingPeriod="Q2 2024"
          />
          <KPICard
            title="Emission Intensity"
            value="0.84"
            unit="kg CO₂e/km"
            change={{ value: -3.2, label: 'improvement' }}
            provenance="MODELLED"
            reportingPeriod="Q2 2024"
          />
          <KPICard
            title="Compliance Rate"
            value="91"
            unit="%"
            provenance="MEASURED"
            reportingPeriod="Q2 2024"
          />
        </div>

        <RoleGate requiredRole="analyst" userRole={userRole}>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <ChartWrapper
                title={`${MODES.find((m) => m.key === activeMode)?.label} Emissions Trend`}
                provenance="MEASURED"
                reportingPeriod="Jan - Jun 2024"
                unit="kt CO₂e"
              >
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={currentData}>
                      <CartesianGrid strokeDasharray="3 3" className="text-neutral-200" />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="total"
                        stroke={MODES.find((m) => m.key === activeMode)?.color}
                        strokeWidth={2}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </ChartWrapper>
            </div>

            <div>
              <ChartWrapper
                title="Monthly Breakdown"
                provenance="ESTIMATED"
                reportingPeriod="Q2 2024"
                unit="kt CO₂e"
              >
                <div className="h-[320px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={currentData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} className="text-neutral-200" />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip />
                      <Legend />
                      {Object.keys(currentData[0]).filter((k) => k !== 'month' && k !== 'total').map((key) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          fill={colors.chart[key as keyof typeof colors.chart] || colors.primary[500]}
                          radius={[4, 4, 0, 0]}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </ChartWrapper>
            </div>
          </div>
        </RoleGate>

        <RoleGate requiredRole="manager" userRole={userRole}>
          <div className="mt-6">
            <div className="flex items-center gap-2 mb-3">
              <Activity className="w-4 h-4 text-neutral-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-neutral-800">Fleet Performance by Mode</h3>
            </div>
            <DataTable
              columns={[
                { key: 'mode', label: 'Transport Mode', sortable: true },
                { key: 'vehicles', label: 'Vehicle Count', sortable: true },
                { key: 'emissions', label: 'Emissions (kt)', sortable: true },
                { key: 'target', label: 'Target (kt)', sortable: true },
              ]}
              data={FLEET_DATA}
              emptyMessage="No fleet data available."
            />
            <SourceCitation
              source="Bureau of Transportation Statistics"
              url="https://www.bts.gov/"
              accessDate="2024-12-02"
            />
          </div>
        </RoleGate>

        {userRole !== 'analyst' && userRole !== 'manager' && userRole !== 'admin' && (
          <EmptyState
            title="Insufficient Permissions"
            description="Your current role does not have access to transportation intelligence workflows."
            actionLabel="Request Access"
            onAction={() => {}}
          />
        )}
      </main>
    </div>
  );
}
