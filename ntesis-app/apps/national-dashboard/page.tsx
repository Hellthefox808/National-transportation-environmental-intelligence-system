'use client';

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
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Area,
  AreaChart,
} from 'recharts';
import {
  Map,
  Marker,
  Popup,
  NavigationControl,
  ScaleControl,
} from 'react-map-gl';
import {
  BarChart as BarChartIcon,
  Globe,
  MapPin,
  Activity,
  Clock,
  Shield,
  Leaf,
  Factory,
  Truck,
  Plane,
  Ship,
} from 'lucide-react';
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

const MAP_STYLE =
  'https://demotiles.maplibre.org/style.json';

const CUSTOM_MAP_STYLE = {
  version: 8,
  sources: {
    raster: {
      type: 'raster',
      tiles: ['https://demotiles.maplibre.org/style.json'],
      tileSize: 256,
    },
  },
} as any;

const STATE_DATA = [
  { state: 'California', emissions: 415, change: -3.2, provenance: 'MEASURED' as const },
  { state: 'Texas', emissions: 382, change: 1.8, provenance: 'MEASURED' as const },
  { state: 'Florida', emissions: 231, change: 2.1, provenance: 'MEASURED' as const },
  { state: 'New York', emissions: 164, change: -4.5, provenance: 'MEASURED' as const },
  { state: 'Pennsylvania', emissions: 158, change: -1.2, provenance: 'ESTIMATED' as const },
  { state: 'Illinois', emissions: 147, change: -0.8, provenance: 'MEASURED' as const },
  { state: 'Ohio', emissions: 134, change: -2.3, provenance: 'ESTIMATED' as const },
  { state: 'Georgia', emissions: 128, change: 1.5, provenance: 'MEASURED' as const },
];

const SECTOR_DATA = [
  { name: 'Transportation', value: 34, color: colors.chart[1] },
  { name: 'Electricity', value: 28, color: colors.chart[2] },
  { name: 'Industry', value: 22, color: colors.chart[3] },
  { name: 'Agriculture', value: 10, color: colors.chart[4] },
  { name: 'Commercial', value: 4, color: colors.chart[5] },
  { name: 'Residential', value: 2, color: colors.chart[6] },
];

const MONTHLY_TRENDS = [
  { month: 'Jan', measured: 420, modelled: 415 },
  { month: 'Feb', measured: 410, modelled: 408 },
  { month: 'Mar', measured: 405, modelled: 402 },
  { month: 'Apr', measured: 398, modelled: 400 },
  { month: 'May', measured: 392, modelled: 395 },
  { month: 'Jun', measured: 388, modelled: 391 },
  { month: 'Jul', measured: 385, modelled: 389 },
  { month: 'Aug', measured: 382, modelled: 386 },
  { month: 'Sep', measured: 379, modelled: 383 },
  { month: 'Oct', measured: 375, modelled: 380 },
  { month: 'Nov', measured: 372, modelled: 377 },
  { month: 'Dec', measured: 368, modelled: 373 },
];

const CUSTOM_COLORS = [colors.primary[600], colors.secondary[600]];

const RADAR_DATA = [
  { name: 'CO₂', value: 85 },
  { name: 'CH₄', value: 62 },
  { name: 'N₂O', value: 45 },
  { name: 'HFCs', value: 31 },
  { name: 'PFCs', value: 18 },
  { name: 'SF₆', value: 12 },
];

function ProvenanceChip({ type }: { type: 'MEASURED' | 'ESTIMATED' | 'MODELLED' }) {
  const config: Record<string, { bg: string; text: string; border: string }> = {
    MEASURED: { bg: 'bg-neutral-100', text: 'text-neutral-700', border: 'border-neutral-200' },
    ESTIMATED: { bg: 'bg-amber-100', text: 'text-amber-700', border: 'border-amber-200' },
    MODELLED: { bg: 'bg-blue-100', text: 'text-blue-700', border: 'border-blue-200' },
  };
  const c = config[type];
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[0.7rem] font-medium border ${c.border} ${c.bg} ${c.text}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current opacity-60" aria-hidden="true" />
      {type}
    </span>
  );
}

export default function NationalDashboardPage() {
  const [mapError, setMapError] = React.useState<string | null>(null);
  const [mapLoaded, setMapLoaded] = React.useState(false);

  const handleMapLoad = () => setMapLoaded(true);
  const handleMapError = (e: any) => setMapError(e?.message || 'Map failed to load');

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary-600 flex items-center justify-center text-white font-bold">
                N
              </div>
              <div>
                <h1 className="text-sm font-semibold text-neutral-900 leading-tight">
                  National Environmental Command
                </h1>
                <p className="text-xs text-neutral-500">National Transportation Environmental Intelligence System</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusIndicator status="operational" label="All systems operational" />
              <span className="w-px h-4 bg-neutral-300 mx-1" />
              <span className="text-xs text-neutral-500">Reporting period: Q4 2024</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-2 lg:grid-cols-4 mb-8">
          <KPICard
            title="National Emissions"
            value="368.4"
            unit="Mt CO₂e"
            change={{ value: -2.1, label: 'vs last quarter' }}
            provenance="MEASURED"
            reportingPeriod="Oct - Dec 2024"
          />
          <KPICard
            title="Transport Sector"
            value="125.2"
            unit="Mt CO₂e"
            change={{ value: 0.8, label: 'vs last quarter' }}
            provenance="MEASURED"
            reportingPeriod="Oct - Dec 2024"
          />
          <KPICard
            title="States On Track"
            value="28"
            unit="of 50"
            change={{ value: 12.5, label: 'improvement' }}
            provenance="MEASURED"
            reportingPeriod="Q4 2024"
          />
          <KPICard
            title="Data Confidence"
            value="94"
            unit="%"
            change={{ value: 1.2, label: 'vs baseline' }}
            provenance="MODELLED"
            reportingPeriod="Q4 2024"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column: Map + Trends */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <ChartWrapper
              title="National Emissions by State"
              provenance="MEASURED"
              reportingPeriod="2024"
              unit="Mt CO₂e"
            >
              <div className="h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={STATE_DATA}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="text-neutral-200" />
                    <XAxis dataKey="state" tick={{ fontSize: 11, fill: '#64748b' }} className="text-neutral-600" />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} className="text-neutral-600" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="emissions" fill={colors.primary[600]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartWrapper>

            <ChartWrapper
              title="Historical Emissions Trend"
              provenance="MEASURED"
              reportingPeriod="Jan - Dec 2024"
              unit="Mt CO₂e"
            >
              <div className="h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={MONTHLY_TRENDS}>
                    <defs>
                      <linearGradient id="colorMeasured" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={colors.primary[600]} stopOpacity={0.8} />
                        <stop offset="95%" stopColor={colors.primary[600]} stopOpacity={0.1} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" className="text-neutral-200" />
                    <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="measured"
                      stroke={colors.primary[600]}
                      strokeWidth={2}
                      dot={false}
                      name="Measured"
                    />
                    <Line
                      type="monotone"
                      dataKey="modelled"
                      stroke={colors.secondary[600]}
                      strokeWidth={2}
                      strokeDasharray="5 5"
                      dot={false}
                      name="Modelled"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartWrapper>
          </div>

          {/* Right Column: Map */}
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-2 mb-2">
              <Globe className="w-4 h-4 text-neutral-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-neutral-800">Regional Overview</h3>
            </div>
            <div className="flex-1 relative rounded-xl border border-neutral-200 overflow-hidden shadow-sm bg-neutral-100">
              {mapError ? (
                <ErrorState title={mapError} onRetry={() => setMapError(null)} />
              ) : mapLoaded ? (
                <Map
                  initialViewState={{
                    longitude: -98.5795,
                    latitude: 39.8283,
                    zoom: 3.5,
                  }}
                  style={{ width: '100%', height: '400px' }}
                  mapStyle={MAP_STYLE}
                  onLoad={handleMapLoad}
                  onError={handleMapError}
                  attributionControl={false}
                >
                  <NavigationControl position="top-right" />
                  <ScaleControl position="bottom-right" />
                  {STATE_DATA.map((state) => (
                    <Marker
                      key={state.state}
                      longitude={-95 + Math.random() * 10}
                      latitude={25 + Math.random() * 35}
                    >
                      <Popup anchor="bottom" offset={[0, -10]}>
                        <div className="p-3 rounded-lg shadow-md bg-white border border-neutral-200">
                          <h4 className="font-semibold text-neutral-900">{state.state}</h4>
                          <p className="text-sm text-neutral-600">{state.emissions} Mt CO₂e</p>
                          <ProvenanceChip type={state.provenance} />
                        </div>
                      </Popup>
                      <div className="w-3 h-3 rounded-full bg-primary-600 border-2 border-white shadow-sm" />
                    </Marker>
                  ))}
                </Map>
              ) : (
                <LoadingState message="Loading map..." />
              )}
            </div>
          </div>
        </div>

        {/* Bottom Row: Sector Distribution + Data Table */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-6">
          <ChartWrapper
            title="Sector Distribution"
            provenance="ESTIMATED"
            reportingPeriod="2024"
            unit="% of total"
          >
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={SECTOR_DATA}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={80}
                    outerRadius={100}
                    fill="#8884d8"
                    labelLine={false}
                    label={{ fill: '#64748b', fontSize: 11, position: 'outside' }}
                  >
                    {SECTOR_DATA.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </ChartWrapper>

          <div className="flex flex-col">
            <div className="flex items-center gap-2 mb-2">
              <MapPin className="w-4 h-4 text-neutral-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-neutral-800">State Rankings</h3>
            </div>
            <DataTable
              columns={[
                { key: 'state', label: 'State', sortable: true },
                { key: 'emissions', label: 'Emissions (Mt CO₂e)', sortable: true },
                { key: 'change', label: 'Change (%)', sortable: true },
                { key: 'provenance', label: 'Provenance', sortable: false },
              ]}
              data={STATE_DATA}
              emptyMessage="No state data available."
            />
            <SourceCitation
              source="U.S. EPA Greenhouse Gas Inventory"
              url="https://www.epa.gov/ghgemissions"
              accessDate="2024-12-02"
            />
          </div>
        </div>
      </main>
    </div>
  );
}
