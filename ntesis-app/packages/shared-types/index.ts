export type ProvenanceType = 'MEASURED' | 'ESTIMATED' | 'MODELLED';

export interface Metric {
  value: number;
  unit: string;
  provenance: ProvenanceType;
  reportingPeriod: string;
  source?: string;
}

export interface KPIMetric {
  title: string;
  value: string | number;
  unit?: string;
  change?: {
    value: number;
    label: string;
  };
  provenance: ProvenanceType;
  reportingPeriod: string;
}

export interface ChartSeries {
  name: string;
  value: number;
  [key: string]: string | number;
}

export interface DashboardLayout {
  section: string;
  widgets: string[];
}
