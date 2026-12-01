export const DISTRICTS = [
  "Dibrugarh",
  "Jorhat",
  "Kamrup Metropolitan",
  "Lakhimpur",
  "Majuli",
  "Nagaon",
  "Sivasagar",
  "Sonitpur",
] as const;

export const DELIVERY_COUNT = 100_000;
export const PAGE_SIZE = 10;

export type District = (typeof DISTRICTS)[number];

export interface DeliveryFilters {
  district?: District;
  from?: string;
  to?: string;
}

export type DeliveryStatus = "Delivered" | "In transit" | "Scheduled" | "Delayed";

export interface Delivery {
  id: string;
  date: string;
  district: District;
  depot: string;
  commodity: string;
  bags: number;
  status: DeliveryStatus;
}

export interface DeliveryPage {
  rows: Delivery[];
  total: number;
  page: number;
  pageSize: number;
}

export type ExportStatus = "queued" | "running" | "completed" | "failed";

export interface ExportJob {
  id: string;
  status: ExportStatus;
  filters: DeliveryFilters;
  rowCount: number;
  progress: number;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
  size?: number;
}
