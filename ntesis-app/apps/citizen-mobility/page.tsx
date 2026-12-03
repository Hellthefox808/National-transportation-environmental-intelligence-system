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
} from 'recharts';
import {
  Leaf,
  Car,
  Bus,
  Bike,
  Walking,
  Train,
  Clock,
  Shield,
  Info,
  Home,
  MapPin,
  RefreshCw,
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

const TRAVEL_MODES = [
  { mode: 'Walking', icon: Walking, color: colors.secondary[600], co2PerKm: 0 },
  { mode: 'Cycling', icon: Bike, color: colors.primary[600], co2PerKm: 0 },
  { mode: 'Public Transit', icon: Bus, color: colors.accent[600], co2PerKm: 0.08 },
  { mode: 'Train', icon: Train, color: colors.primary[500], co2PerKm: 0.04 },
  { mode: 'Electric Vehicle', icon: Car, color: colors.secondary[500], co2PerKm: 0.05 },
  { mode: 'Gasoline Car', icon: Car, color: colors.neutral[600], co2PerKm: 0.21 },
  { mode: 'Air Travel', icon: MapPin, color: colors.neutral[700], co2PerKm: 0.25 },
];

const ESTIMATED_TRIPS = [
  { mode: 'Walking', trips: 1240, co2: 0 },
  { mode: 'Cycling', trips: 890, co2: 0 },
  { mode: 'Public Transit', trips: 2100, co2: 168 },
  { mode: 'Train', trips: 450, co2: 18 },
  { mode: 'Electric Vehicle', trips: 1800, co2: 90 },
  { mode: 'Gasoline Car', trips: 3200, co2: 672 },
  { mode: 'Air Travel', trips: 80, co2: 200 },
];

const WEEKLY_TREND = [
  { day: 'Mon', car: 45, transit: 32, active: 28 },
  { day: 'Tue', car: 48, transit: 35, active: 30 },
  { day: 'Wed', car: 52, transit: 38, active: 34 },
  { day: 'Thu', car: 49, transit: 36, active: 31 },
  { day: 'Fri', car: 55, transit: 40, active: 36 },
  { day: 'Sat', car: 62, transit: 28, active: 42 },
  { day: 'Sun', car: 58, transit: 24, active: 38 },
];

interface AwarenessTipProps {
  title: string;
  description: string;
  icon: React.ElementType;
  impact: string;
}

function AwarenessTipCard({ title, description, icon: Icon, impact }: AwarenessTipProps): JSX.Element {
  return (
    <div className="flex gap-3 p-4 rounded-lg border border-neutral-200 bg-white">
      <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-neutral-100 flex items-center justify-center text-neutral-600">
        <Icon className="w-4 h-4" aria-hidden="true" />
      </div>
      <div>
        <h4 className="text-sm font-semibold text-neutral-800">{title}</h4>
        <p className="text-sm text-neutral-600">{description}</p>
        <p className="text-xs text-neutral-400 mt-1">{impact}</p>
      </div>
    </div>
  );
}

const AWARENESS_TIPS: AwarenessTipProps[] = [
  {
    title: 'Choose Active Transport',
    description: 'Walking or cycling for trips under 2km eliminates emissions entirely.',
    icon: Leaf,
    impact: 'Up to 0.21 kg CO₂e per km avoided',
  },
  {
    title: 'Combine Errands',
    description: 'Trip chaining reduces cold starts and total distance traveled.',
    icon: MapPin,
    impact: '10-20% reduction in vehicle emissions',
  },
];

export default function CitizenMobilityPage() {
  const [distance, setDistance] = React.useState<string>('');
  const [selectedMode, setSelectedMode] = React.useState<TRAVEL_MODES[0]>(TRAVEL_MODES[0]);
  const [showResult, setShowResult] = React.useState(false);
  const [estimatedEmissions, setEstimatedEmissions] = React.useState<number>(0);

  const handleCalculate = () => {
    const dist = parseFloat(distance);
    if (isNaN(dist) || dist <= 0) {
      setEstimatedEmissions(0);
      setShowResult(false);
      return;
    }
    const emissions = dist * selectedMode.co2PerKm;
    setEstimatedEmissions(emissions);
    setShowResult(true);
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-green-600 flex items-center justify-center text-white font-bold">
                G
              </div>
              <div>
                <h1 className="text-sm font-semibold text-neutral-900 leading-tight">
                  Citizen Green Mobility
                </h1>
                <p className="text-xs text-neutral-500">Voluntary emissions estimator &amp; sustainable travel guidance</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusIndicator status="operational" label="Estimator active" />
              <span className="w-px h-4 bg-neutral-300 mx-1" />
              <span className="text-xs text-neutral-500">No personal data tracked</span>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-neutral-900">Personal Travel Emissions Estimator</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Estimate your trip emissions. This tool is purely voluntary—no location or personal data is collected or stored.
          </p>
        </div>

        <div className="lg:col-span-1 xl:col-span-2 mb-8">
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-2">
                  Trip Distance (km)
                </label>
                <input
                  type="number"
                  value={distance}
                  onChange={(e) => setDistance(e.target.value)}
                  placeholder="e.g. 15"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-neutral-700 mb-2">
                  Travel Mode
                </label>
                <select
                  value={selectedMode.mode}
                  onChange={(e) =>
                    setSelectedMode(TRAVEL_MODES.find((m) => m.mode === e.target.value) || selectedMode)
                  }
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-neutral-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"
                >
                  {TRAVEL_MODES.map((m) => (
                    <option key={m.mode} value={m.mode}>
                      {m.mode}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2 flex gap-3">
                <button
                  onClick={handleCalculate}
                  className="flex-1 px-4 py-2.5 rounded-lg bg-neutral-900 text-white text-sm font-medium hover:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-neutral-500 focus:ring-offset-1 transition-colors"
                >
                  Calculate Emissions
                </button>
                <button
                  onClick={() => {
                    setDistance('');
                    setShowResult(false);
                    setEstimatedEmissions(0);
                  }}
                  className="px-4 py-2.5 rounded-lg border border-neutral-300 text-neutral-600 text-sm font-medium hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-neutral-500 focus:ring-offset-1 transition-colors"
                >
                  Reset
                </button>
              </div>
            </div>

            {showResult && (
              <div className="mt-6 pt-6 border-t border-neutral-100">
                <div className="flex items-baseline gap-2 mb-2">
                  <span className="text-3xl font-semibold text-neutral-800 tabular-nums">
                    {estimatedEmissions.toFixed(2)}
                  </span>
                  <span className="text-lg font-medium text-neutral-500">kg CO₂e</span>
                </div>
                <div className="flex items-center gap-1">
                  <ProvenanceBadge type="ESTIMATED" />
                  <span className="text-xs text-neutral-500 ml-1">Voluntary estimate - not measured</span>
                </div>
                <p className="text-sm text-neutral-600 mt-3">
                  Based on {distance} km via {selectedMode.mode}. Consider{' '}
                  <span className="font-medium text-green-600">
                    {TRAVEL_MODES.find((m) => m.co2PerKm < selectedMode.co2PerKm && m.co2PerKm > 0)?.mode || 'active transport'}
                  </span>{' '}
                  for lower-emission travel.
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="mb-8">
          <ChartWrapper
            title="Weekly Travel Pattern (Community Aggregate)"
            provenance="ESTIMATED"
            reportingPeriod="Last 7 days"
            unit="kt CO₂e"
          >
            <div className="h-[320px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={WEEKLY_TREND}>
                  <CartesianGrid strokeDasharray="3 3" className="text-neutral-200" />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="car" stroke={colors.neutral[600]} strokeWidth={2} dot={false} name="Private Car" />
                  <Line type="monotone" dataKey="transit" stroke={colors.secondary[600]} strokeWidth={2} dot={false} name="Public Transit" />
                  <Line type="monotone" dataKey="active" stroke={colors.primary[600]} strokeWidth={2} strokeDasharray="5 5" dot={false} name="Walking & Cycling" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartWrapper>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <ChartWrapper
              title="Emissions by Travel Mode"
              provenance="ESTIMATED"
              reportingPeriod="Daily average"
              unit="kg CO₂e"
            >
              <div className="h-[300px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={ESTIMATED_TRIPS}
                      dataKey="co2"
                      nameKey="mode"
                      cx="50%"
                      cy="50%"
                      innerRadius={70}
                      outerRadius={110}
                      labelLine={false}
                      label={{ fill: '#64748b', fontSize: 11, position: 'outside' }}
                    >
                      {ESTIMATED_TRIPS.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={TRAVEL_MODES[index]?.color || colors.neutral[400]} />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </ChartWrapper>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-neutral-800 mb-4">Sustainable Travel Tips</h3>
            <div className="space-y-3">
              {AWARENESS_TIPS.map((tip, idx) => (
                <AwarenessTipCard key={idx} {...tip} />
              ))}
            </div>
          </div>
        </div>

        <div className="mt-8 p-6 rounded-xl border border-neutral-200 bg-neutral-50">
          <h3 className="text-sm font-semibold text-neutral-800 mb-3">Privacy Statement</h3>
          <ul className="text-sm text-neutral-600 space-y-2 list-disc pl-5">
            <li>
              This estimator is entirely voluntary. No personal data, location history, or travel patterns are collected, stored, or shared.
            </li>
            <li>
              Calculations are performed locally in your browser using standard emissions factors.
            </li>
            <li>
              All results are <strong>estimated</strong>, not measured. Use for awareness and planning purposes only.
            </li>
            <li>
              No user accounts, tracking cookies, or surveillance features are present in this application.
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
