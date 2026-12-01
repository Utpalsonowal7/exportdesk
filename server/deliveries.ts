import { DELIVERY_COUNT, DISTRICTS } from "../shared/contracts.js";
import type {
  Delivery,
  DeliveryFilters,
  DeliveryStatus,
  District,
} from "../shared/contracts.js";

const DAY_MS = 86_400_000;
const ROWS_PER_DAY = 300;
const LAST_DELIVERY_DAY = Date.parse("2026-11-30T00:00:00Z");
const DEPOTS = ["Central depot", "Regional depot", "Railhead warehouse", "District warehouse"];
const COMMODITIES = ["Rice", "Wheat", "Pulses", "Sugar"];

export function isDistrict(input: unknown): input is District {
  return DISTRICTS.some((district) => district === input);
}

export function isDeliveryDate(input: unknown): input is string {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return false;
  }

  const date = new Date(input + "T00:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === input;
}

function deliveryStatus(index: number): DeliveryStatus {
  const bucket = (index * 37 + 11) % 100;
  if (bucket < 72) return "Delivered";
  if (bucket < 88) return "In transit";
  if (bucket < 96) return "Scheduled";
  return "Delayed";
}

function makeDelivery(index: number): Delivery {
  const dayOffset = Math.floor(index / ROWS_PER_DAY);
  const day = new Date(LAST_DELIVERY_DAY - dayOffset * DAY_MS);

  return {
    id: "DLV-" + String(DELIVERY_COUNT - index).padStart(6, "0"),
    date: day.toISOString().slice(0, 10),
    district: DISTRICTS[index % DISTRICTS.length],
    depot: DEPOTS[Math.floor(index / DISTRICTS.length) % DEPOTS.length],
    commodity: COMMODITIES[(index + Math.floor(index / 7)) % COMMODITIES.length],
    bags: 24 + (index * 17) % 226,
    status: deliveryStatus(index),
  };
}

function dayOffset(date: string): number {
  return (LAST_DELIVERY_DAY - Date.parse(date + "T00:00:00Z")) / DAY_MS;
}

function clampRowIndex(index: number): number {
  return Math.min(DELIVERY_COUNT, Math.max(0, index));
}

// Each date occupies a consecutive block and districts cycle through that block.
// The API can count matches and locate a page without walking the whole dataset.
export function selectDeliveries(filters: DeliveryFilters) {
  const start = filters.to ? clampRowIndex(dayOffset(filters.to) * ROWS_PER_DAY) : 0;
  const end = filters.from
    ? clampRowIndex((dayOffset(filters.from) + 1) * ROWS_PER_DAY)
    : DELIVERY_COUNT;
  const step = filters.district ? DISTRICTS.length : 1;
  const districtIndex = filters.district ? DISTRICTS.indexOf(filters.district) : 0;
  const first = start + (districtIndex - start % step + step) % step;
  const count = Math.max(0, Math.ceil((end - first) / step));

  return {
    count,
    *rows(offset = 0, limit = count): Generator<Delivery> {
      const stop = Math.min(count, offset + limit);
      for (let index = offset; index < stop; index += 1) {
        yield makeDelivery(first + index * step);
      }
    },
  };
}
