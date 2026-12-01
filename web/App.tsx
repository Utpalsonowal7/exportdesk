import { FileSpreadsheet } from "lucide-react";
import { useEffect, useReducer, useState } from "react";
import type { DeliveryFilters, ExportJob } from "../shared/contracts";
import { loadJobs, submitExport } from "./api";
import { ExportActivity } from "./ExportActivity";
import { ReportPanel } from "./ReportPanel";

type Connection = "checking" | "online" | "offline";

const CONNECTION_LABELS: Record<Connection, string> = {
  checking: "Connecting to API",
  online: "API online",
  offline: "API unavailable",
};

export function App() {
  const [connection, setConnection] = useState<Connection>("checking");
  const [jobs, setJobs] = useState<ExportJob[]>([]);
  const [refresh, refreshJobs] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;

    async function poll() {
      let delay = 2_500;

      try {
        const { jobs: latest } = await loadJobs(controller.signal);
        if (controller.signal.aborted) return;
        setJobs(latest);
        setConnection("online");
        if (latest.some((job) => job.status === "queued" || job.status === "running")) {
          delay = 450;
        }
      } catch {
        if (controller.signal.aborted) return;
        setConnection("offline");
      }

      timer = window.setTimeout(poll, delay);
    }

    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [refresh]);

  async function queueExport(filters: DeliveryFilters) {
    const job = await submitExport(filters);
    setJobs((current) => [job, ...current.filter((item) => item.id !== job.id)]);
    refreshJobs();
  }

  return (
    <>
      <header className="site-header">
        <div className="page-width top-bar">
          <a className="brand" href="/" aria-label="ExportDesk home">
            <span className="brand-mark"><FileSpreadsheet size={21} aria-hidden="true" /></span>
            <span>ExportDesk</span>
          </a>
          <div className="connection" data-state={connection} role="status">
            <span className="signal" aria-hidden="true" />
            {CONNECTION_LABELS[connection]}
          </div>
        </div>
      </header>
      <main className="page-width workspace">
        <div className="workspace-heading">
          <h1>Delivery reports</h1>
          <p>Filter sample deliveries by district and date, then export the results to Excel.</p>
        </div>
        <div className="workspace-grid">
          <ReportPanel onExport={queueExport} />
          <ExportActivity jobs={jobs} connection={connection} />
        </div>
      </main>
    </>
  );
}
