import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  Table2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { DISTRICTS } from "../shared/contracts";
import type { DeliveryFilters, DeliveryPage, District } from "../shared/contracts";
import { errorMessage, loadDeliveries } from "./api";
import { formatDay, formatNumber } from "./format";

type PreviewResult =
  | { key: string; filterKey: string; data: DeliveryPage; error?: never }
  | { key: string; filterKey: string; data?: never; error: string };

interface ReportPanelProps {
  onExport: (filters: DeliveryFilters) => Promise<void>;
}

export function ReportPanel({ onExport }: ReportPanelProps) {
  const [filters, setFilters] = useState<DeliveryFilters>({});
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<PreviewResult>();
  const [submitting, setSubmitting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportMessage, setExportMessage] = useState("");

  const filterKey = JSON.stringify(filters);
  const key = filterKey + "|" + page + "|" + retry;
  const current = result?.key === key ? result : undefined;
  const rangeError = filters.from && filters.to && filters.from > filters.to
    ? "The start date must be on or before the end date."
    : "";
  const loading = !rangeError && !current;
  const preview = current?.data ?? (loading && result?.filterKey === filterKey ? result.data : undefined);

  useEffect(() => {
    if (rangeError) return;
    const controller = new AbortController();

    void loadDeliveries(filters, page, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ key, filterKey, data });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setResult({ key, filterKey, error: errorMessage(error) });
      },
    );

    return () => controller.abort();
  }, [filterKey, filters, key, page, rangeError]);

  function updateFilter<K extends keyof DeliveryFilters>(field: K, value: DeliveryFilters[K]) {
    const next = { ...filters };
    if (value) next[field] = value;
    else delete next[field];
    setFilters(next);
    setPage(1);
    setExportError("");
    setExportMessage("");
  }

  function clearFilters() {
    setFilters({});
    setPage(1);
    setExportError("");
    setExportMessage("");
  }

  async function startExport() {
    if (!preview?.total || submitting) return;
    setSubmitting(true);
    setExportError("");
    setExportMessage("");

    try {
      await onExport(filters);
      setExportMessage("Export queued. Follow its progress in Export activity.");
    } catch (error) {
      setExportError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  const pageCount = preview ? Math.max(1, Math.ceil(preview.total / preview.pageSize)) : 1;
  const hasMatches = Boolean(preview?.total);
  const previewError = rangeError || current?.error;

  return (
    <section className="panel report-panel" aria-labelledby="report-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="section-icon"><Table2 size={19} aria-hidden="true" /></span>
          <h2 id="report-title">Delivery records</h2>
        </div>
        <button
          type="button"
          className="button primary"
          onClick={() => void startExport()}
          disabled={!hasMatches || submitting}
        >
          <Download size={17} aria-hidden="true" />
          {submitting ? "Queuing…" : "Export to Excel"}
        </button>
      </div>

      <div className="filters">
        <label className="field">
          <span>District</span>
          <span className="select-wrap">
            <select
              value={filters.district ?? ""}
              onChange={(event) => updateFilter("district", (event.target.value || undefined) as District | undefined)}
            >
              <option value="">All districts</option>
              {DISTRICTS.map((district) => <option key={district}>{district}</option>)}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </span>
        </label>
        <label className="field">
          <span>Start date</span>
          <input
            type="date"
            value={filters.from ?? ""}
            aria-invalid={Boolean(rangeError)}
            onChange={(event) => updateFilter("from", event.target.value)}
          />
        </label>
        <label className="field">
          <span>End date</span>
          <input
            type="date"
            value={filters.to ?? ""}
            aria-invalid={Boolean(rangeError)}
            onChange={(event) => updateFilter("to", event.target.value)}
          />
        </label>
        <button
          type="button"
          className="button secondary clear-button"
          disabled={!filters.district && !filters.from && !filters.to}
          onClick={clearFilters}
        >
          <RotateCcw size={16} aria-hidden="true" />
          Clear
        </button>
      </div>

      {exportError && <p className="notice error" role="alert">{exportError}</p>}
      {exportMessage && <p className="notice success" role="status">{exportMessage}</p>}

      <div className="preview-heading">
        <h3>Report preview</h3>
        {preview && (
          <span className="match-count" role="status">
            <strong>{formatNumber(preview.total)}</strong> matching deliveries
          </span>
        )}
      </div>

      {hasMatches ? (
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Delivery report preview" aria-busy={loading}>
          <table>
            <thead>
              <tr>
                <th scope="col">Delivery ID</th>
                <th scope="col">Date</th>
                <th scope="col">District / depot</th>
                <th scope="col">Commodity</th>
                <th scope="col" className="number">Bags</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {preview?.rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row" className="delivery-id">{row.id}</th>
                  <td><time dateTime={row.date}>{formatDay(row.date)}</time></td>
                  <td><span className="district">{row.district}</span><span className="depot">{row.depot}</span></td>
                  <td>{row.commodity}</td>
                  <td className="number">{formatNumber(row.bags)}</td>
                  <td><span className="delivery-status" data-status={row.status}>{row.status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="table-message" aria-busy={loading}>
          {loading && <span role="status">Loading delivery records…</span>}
          {previewError && <span role="alert">{previewError}</span>}
          {current?.error && (
            <button className="button secondary retry-button" type="button" onClick={() => setRetry(retry + 1)}>
              Retry
            </button>
          )}
          {preview && "No deliveries match these filters."}
        </div>
      )}

      {preview && preview.total > 0 && (
        <nav className="pagination" aria-label="Report preview pages">
          <span>
            Showing {formatNumber((preview.page - 1) * preview.pageSize + 1)}–{formatNumber((preview.page - 1) * preview.pageSize + preview.rows.length)}
          </span>
          <div className="page-controls">
            <button
              type="button"
              className="button secondary icon-button"
              aria-label="Previous page"
              disabled={preview.page <= 1}
              onClick={() => setPage(preview.page - 1)}
            >
              <ChevronLeft size={17} aria-hidden="true" />
            </button>
            <span>{formatNumber(preview.page)} / {formatNumber(pageCount)}</span>
            <button
              type="button"
              className="button secondary icon-button"
              aria-label="Next page"
              disabled={preview.page >= pageCount}
              onClick={() => setPage(preview.page + 1)}
            >
              <ChevronRight size={17} aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
