import { Download, FileSpreadsheet, History } from "lucide-react";
import type { DeliveryFilters, ExportJob, ExportStatus } from "../shared/contracts";
import { formatDay, formatNumber, formatTimestamp } from "./format";

const LABELS: Record<ExportStatus, string> = {
  queued: "Queued",
  running: "Generating",
  completed: "Ready",
  failed: "Failed",
};

function describeDates({ from, to }: DeliveryFilters): string {
  if (from && to) {
    if (from === to) return formatDay(from);
    return formatDay(from) + " – " + formatDay(to);
  }
  if (from) return "From " + formatDay(from);
  if (to) return "Through " + formatDay(to);
  return "All delivery dates";
}

function ExportCard({ job }: { job: ExportJob }) {
  const district = job.filters.district ?? "All districts";

  return (
    <li className="export-card">
      <div className="export-card-heading">
        <div>
          <h3>{district}</h3>
          <p>{describeDates(job.filters)}</p>
        </div>
        <span className="job-status" data-status={job.status}>{LABELS[job.status]}</span>
      </div>

      {job.status === "running" && (
        <div className="progress-line">
          <progress max={100} value={job.progress} aria-label={"Generating Excel file for " + district} />
          <span>{job.progress}%</span>
        </div>
      )}

      {job.status === "failed" && <p className="job-error">Could not generate the workbook. You can submit the report again.</p>}

      <div className="export-card-footer">
        <span>{formatNumber(job.rowCount)} rows</span>
        <time dateTime={job.createdAt}>{formatTimestamp(job.createdAt)}</time>
      </div>
      {job.status === "completed" && (
        <a
          className="button secondary download-button"
          href={"/api/exports/" + job.id + "/file"}
          download
          aria-label={"Download Excel for " + district}
        >
          <Download size={16} aria-hidden="true" /> Download Excel
        </a>
      )}
    </li>
  );
}

interface ExportActivityProps {
  jobs: ExportJob[];
  connection: "checking" | "online" | "offline";
}

export function ExportActivity({ jobs, connection }: ExportActivityProps) {
  const queued = jobs.filter((job) => job.status === "queued").length;
  const running = jobs.some((job) => job.status === "running");

  return (
    <section className="panel activity-panel" aria-labelledby="activity-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="section-icon"><History size={19} aria-hidden="true" /></span>
          <h2 id="activity-title">Export activity</h2>
        </div>
        {(running || queued > 0) && <span className="queue-count">{queued} queued</span>}
      </div>
      {jobs.length > 0 && <ul className="export-list">{jobs.map((job) => <ExportCard key={job.id} job={job} />)}</ul>}
      {jobs.length === 0 && (
        <div className="activity-empty">
          <span className="empty-icon"><FileSpreadsheet size={26} aria-hidden="true" /></span>
          {connection === "checking" && <p>Loading exports…</p>}
          {connection === "offline" && <p>Export history will refresh when the API is available.</p>}
          {connection === "online" && (
            <>
              <h3>No exports yet</h3>
              <p>Generate an Excel report to track its progress and download it here.</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
