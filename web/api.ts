import type { DeliveryFilters, DeliveryPage, ExportJob } from "../shared/contracts";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new Error("Could not reach the API. Try again.");
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: unknown } | null;
    const message =
      typeof body?.error === "string" ? body.error : "The API returned HTTP " + response.status + ".";
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export function loadDeliveries(filters: DeliveryFilters, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({ page: String(page) });
  if (filters.district) params.set("district", filters.district);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  return request<DeliveryPage>("/api/deliveries?" + params.toString(), { signal });
}

export function loadJobs(signal: AbortSignal) {
  return request<{ jobs: ExportJob[] }>("/api/exports", { signal });
}

export function submitExport(filters: DeliveryFilters) {
  return request<ExportJob>("/api/exports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(filters),
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}
