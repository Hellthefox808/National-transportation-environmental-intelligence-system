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
  AreaChart,
  Area,
  BarChart,
  Bar,
} from 'recharts';
import {
  Activity,
  Clock,
  Shield,
  Leaf,
  TrendingUp,
  TrendingDown,
  RefreshCw,
  Play,
  Pause,
  Stop,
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

const SCENARIOS = [
  { key: 'baseline', label: 'Baseline', color: colors.primary[600] },
  { key: 'moderate', label: 'Moderate', color: colors.secondary[600] },
  { key: 'accelerated', label: 'Accelerated', color: colors.accent[600] },
];

const FORECAST_DATA = [
  { year: 2024, baseline: 368, moderate: 368, accelerated: 368 },
  { year: 2025, baseline: 372, moderate: 358, accelerated: 345 },
  { year: 2026, baseline: 376, moderate: 348, accelerated: 322 },
  { year: 2027, baseline: 380, moderate: 338, accelerated: 298 },
  { year: 2028, baseline: 384, moderate: 328, accelerated: 275 },
  { year: 2029, baseline: 388, moderate: 318, accelerated: 253 },
  { year: 2030, baseline: 392, moderate: 308, accelerated: 232 },
];

const UNCERTAINTY_DATA = [
  { year: 2024, low: 368, high: 368 },
  { year: 2025, low: 352, high: 372 },
  { year: 2026, low: 328, high: 376 },
  { year: 2027, low: 308, high: 380 },
  { year: 2028, low: 288, high: 384 },
  { year: 2029, low: 268, high: 388 },
  { year: 2030, low: 248, high: 392 },
];

const REGIONAL_PROJECTIONS = [
  { region: 'Northeast', baseline: 45, moderate: 40, accelerated: 34 },
  { region: 'Southeast', baseline: 52, moderate: 47, accelerated: 40 },
  { region: 'Midwest', baseline: 68, moderate: 62, accelerated: 53 },
  { region: 'Southwest', baseline: 61, moderate: 55, accelerated: 47 },
  { region: 'West', baseline: 78, moderate: 70, accelerated: 59 },
];

const POLICY_IMPACT = [
  { policy: 'EV Adoption Mandate', reduction: 45, confidence: 'High', provenance: 'MODELLED' as const },
  { policy: 'Carbon Pricing', reduction: 32, confidence: 'Medium', provenance: 'MODELLED' as const },
  { policy: 'Renewable Portfolio Standard', reduction: 28, confidence: 'High', provenance: 'ESTIMATED' as const },
  { policy: 'Building Efficiency Code', reduction: 18, confidence: 'Medium', provenance: 'MODELLED' as const },
  { policy: 'Public Transit Expansion', reduction: 12, confidence: 'Low', provenance: 'ESTIMATED' as const },
];

type ScenarioKey = 'baseline' | 'moderate' | 'accelerated';

interface ScenarioControlProps {
  activeScenario: ScenarioKey;
  onScenarioChange: (scenario: ScenarioKey) => void;
}

function ScenarioControl({
  activeScenario,
  onScenarioChange,
}: ScenarioControlProps): JSX.Element {
  return (
    <div className="flex gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-1">
      {SCENARIOS.map((scenario) => {
        const isActive = activeScenario === scenario.key;
        return (
          <button
            key={scenario.key}
            onClick={() => onScenarioChange(scenario.key)}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
              isActive
                ? `bg-white text-neutral-900 shadow-sm border border-neutral-200`
                : `text-neutral-500 hover:text-neutral-700 hover:bg-neutral-100 border-transparent`
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${scenario.color}`}
              aria-hidden="true"
            />
            {scenario.label}
          </button>
        );
      })}
    </div>
  );
}

export default function EnvironmentalForecastingPage() {
  const [activeScenario, setActiveScenario] = React.useState<ScenarioKey>('baseline');
  const [isRunning, setIsRunning] = React.useState(false);

  const scenario = SCENARIOS.find((s) => s.key === activeScenario)!;
  const scenarioData = FORECAST_DATA.map((d) => ({
    year: d.year,
    value: d[activeScenario as keyof typeof d],
  }));

  const handleRunSimulation = () => {
    setIsRunning(true);
    setTimeout(() => setIsRunning(false), 2000);
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white font-bold">
                F
              </div>
              <div>
                <h1 className="text-sm font-semibold text-neutral-900 leading-tight">
                  Environmental Forecasting
                </h1>
                <p className="text-xs text-neutral-500">Scenario modeling &amp; uncertainty analysis</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <StatusIndicator status="operational" label="Models operational" />
              <button
                onClick={handleRunSimulation}
                disabled={isRunning}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  isRunning
                    ? 'bg-neutral-200 text-neutral-500 border-neutral-300'
                    : 'bg-neutral-900 text-white border-neutral-900 hover:bg-neutral-800'
                }`}
              >
                {isRunning ? (
                  <Pause className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4" aria-hidden="true" />
                )}
                {isRunning ? 'Running Simulation...' : 'Run Forecast'}
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-neutral-900">Scenario Selection</h2>
          <p className="text-sm text-neutral-500 mt-1">
            Choose a projection scenario to view modeled emissions trajectories with uncertainty intervals.
          </p>
          <ScenarioControl activeScenario={activeScenario} onScenarioChange={setActiveScenario} />
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 md:grid-cols-4 mb-8">
          <KPICard
            title="2030 Projection"
            value={scenarioData[scenarioData.length - 1].value}
            unit="Mt CO₂e"
            change={{
              value:
                ((scenarioData[scenarioData.length - 1].value - FORECAST_DATA[0][activeScenario]) /
                  FORECAST_DATA[0][activeScenario]) *
                100,
              label: 'from 2024 baseline',
            }}
            provenance="MODELLED"
            reportingPeriod="2024 - 2030"
          />
          <KPICard
            title="Uncertainty Range"
            value="±8.2"
            unit="%"
            provenance="MODELLED"
            reportingPeriod="2030 projection"
          />
          <KPICard
            title="Model Confidence"
            value="87"
            unit="%"
            change={{ value: 2.1, label: 'vs prior run' }}
            provenance="MODELLED"
            reportingPeriod="Latest run"
          />
          <KPICard
            title="Last Updated"
            value="2024-12-02"
            provenance="MEASURED"
            reportingPeriod="Model run timestamp"
          />
        </div>

        {/* Main Forecast Chart */}
        <div className="mb-8">
          <ChartWrapper
            title="Emissions Projection by Scenario"
            provenance="MODELLED"
            reportingPeriod="2024 - 2030"
            unit="Mt CO₂e"
          >
            <div className="h-[400px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={FORECAST_DATA}>
                  <defs>
                    <linearGradient id="colorBaseline" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors.primary[600]} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={colors.primary[600]} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorModerate" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors.secondary[600]} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={colors.secondary[600]} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorAccelerated" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={colors.accent[600]} stopOpacity={0.3} />
                      <stop offset="95%" stopColor={colors.accent[600]} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" className="text-neutral-200" />
                  <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="baseline"
                    stroke={colors.primary[600]}
                    strokeWidth={2}
                    dot={false}
                    name="Baseline"
                  />
                  <Line
                    type="monotone"
                    dataKey="moderate"
                    stroke={colors.secondary[600]}
                    strokeWidth={2}
                    dot={false}
                    name="Moderate"
                  />
                  <Line
                    type="monotone"
                    dataKey="accelerated"
                    stroke={colors.accent[600]}
                    strokeWidth={2}
                    dot={false}
                    name="Accelerated"
                  />
                  <Line
                    type="monotone"
                    dataKey="low"
                    stroke={colors.neutral[400]}
                    strokeWidth={1}
                    strokeDasharray="2 2"
                    dot={false}
                    name="Lower Bound"
                  />
                  <Line
                    type="monotone"
                    dataKey="high"
                    stroke={colors.neutral[400]}
                    strokeWidth={1}
                    strokeDasharray="2 2"
                    dot={false}
                    name="Upper Bound"
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </ChartWrapper>
        </div>

        {/* Regional Projections */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <ChartWrapper
              title="Regional Projections (2030)"
              provenance="MODELLED"
              reportingPeriod="2030 target year"
              unit="Mt CO₂e"
            >
              <div className="h-[320px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={REGIONAL_PROJECTIONS}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} className="text-neutral-200" />
                    <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="baseline" fill={colors.primary[400]} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="moderate" fill={colors.secondary[400]} radius={[4, 4, 0, 0]} />
                    <Bar dataKey="accelerated" fill={colors.accent[400]} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </ChartWrapper>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-3">
              <Shield className="w-4 h-4 text-neutral-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-neutral-800">Policy Impact Assessment</h3>
            </div>
            <DataTable
              columns={[
                { key: 'policy', label: 'Policy', sortable: true },
                { key: 'reduction', label: 'Reduction (Mt)', sortable: true },
                { key: 'confidence', label: 'Confidence', sortable: false },
                { key: 'provenance', label: 'Provenance', sortable: false },
              ]}
              data={POLICY_IMPACT}
              emptyMessage="No policy data available."
            />
            <SourceCitation
              source="IPCC AR6 Working Group III"
              url="https://www.ipcc.ch/report/ar6/wg3/"
              accessDate="2024-12-02"
            />
          </div>
        </div>

        <div className="mt-8 p-6 rounded-xl border border-neutral-200 bg-neutral-50">
          <h3 className="text-sm font-semibold text-neutral-800 mb-3">Methodology Notes</h3>
          <ul className="text-sm text-neutral-600 space-y-2 list-disc pl-5">
            <li>
              All projections are <strong>modelled</strong> results and should not be interpreted as measured outcomes.
            </li>
            <li>
              Uncertainty intervals represent ±1 standard deviation from ensemble model runs.
            </li>
            <li>
              Baseline scenario assumes current policies remain unchanged.
            </li>
            <li>
              Moderate scenario assumes partial implementation of announced policies.
            </li>
            <li>
              Accelerated scenario assumes full implementation with technology breakthroughs.
            </li>
          </ul>
        </div>
      </main>
    </div>
  );
}
