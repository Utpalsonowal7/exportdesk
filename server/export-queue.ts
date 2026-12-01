import { randomUUID } from "node:crypto";
import { rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import type { DeliveryFilters, ExportJob } from "../shared/contracts.js";
import type { ExportWork } from "./export-worker.js";

const MAX_ACTIVE_JOBS = 6;
const MAX_FINISHED_JOBS = 15;

export class ExportQueue {
  private readonly jobs = new Map<string, ExportJob>();
  private readonly pending: ExportJob[] = [];
  private active?: Promise<void>;
  private closing = false;

  constructor(private readonly directory: string) {}

  list(): ExportJob[] {
    return [...this.jobs.values()].reverse();
  }

  get(id: string): ExportJob | undefined {
    return this.jobs.get(id);
  }

  outputPath(id: string): string {
    return join(this.directory, id + ".xlsx");
  }

  enqueue(filters: DeliveryFilters, rowCount: number): ExportJob | undefined {
    const activeCount = this.pending.length + Number(this.active !== undefined);
    if (this.closing || activeCount >= MAX_ACTIVE_JOBS) return undefined;

    const job: ExportJob = {
      id: randomUUID(),
      status: "queued",
      filters,
      rowCount,
      progress: 0,
      createdAt: new Date().toISOString(),
    };

    this.jobs.set(job.id, job);
    this.pending.push(job);
    setImmediate(() => this.startNext());
    return job;
  }

  async close(): Promise<void> {
    this.closing = true;
    this.pending.length = 0;
    await this.active;
    await rm(this.directory, { recursive: true, force: true });
  }

  private startNext(): void {
    if (this.closing || this.active) return;

    const job = this.pending.shift();
    if (!job) return;

    this.active = this.run(job).finally(() => {
      this.active = undefined;
      this.startNext();
    });
  }

  private async run(job: ExportJob): Promise<void> {
    const output = this.outputPath(job.id);
    job.startedAt = new Date().toISOString();
    job.status = "running";

    try {
      await this.writeFile(job, output);
      job.size = (await stat(output)).size;
      job.progress = 100;
      job.status = "completed";
    } catch (error) {
      console.error("Export job failed", job.id, error);
      job.status = "failed";
      await this.removeFile(output);
    }

    job.finishedAt = new Date().toISOString();

    const finished = this.list().filter(
      (entry) => entry.status === "completed" || entry.status === "failed",
    );
    for (const expired of finished.slice(MAX_FINISHED_JOBS)) {
      this.jobs.delete(expired.id);
      await this.removeFile(this.outputPath(expired.id));
    }
  }

  private writeFile(job: ExportJob, output: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const workerData: ExportWork = { output, filters: job.filters };
      const worker = new Worker(new URL("./export-worker.js", import.meta.url), {
        workerData,
      });

      let failure: Error | undefined;
      worker.on("message", (progress: number) => {
        job.progress = progress;
      });
      worker.once("error", (error) => {
        failure = error;
      });
      // Wait for the thread to release the file before exposing it or starting the next job.
      worker.once("exit", (code) => {
        if (failure) reject(failure);
        else if (code !== 0) reject(new Error("Export worker exited with code " + code));
        else resolve();
      });
    });
  }

  private async removeFile(path: string): Promise<void> {
    try {
      await rm(path, { force: true });
    } catch (error) {
      console.error("Unable to remove expired export", error);
    }
  }
}
