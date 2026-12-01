import express from "express";
import type { ErrorRequestHandler } from "express";
import { fileURLToPath } from "node:url";
import { PAGE_SIZE } from "../shared/contracts.js";
import type { DeliveryFilters, DeliveryPage } from "../shared/contracts.js";
import { isDeliveryDate, isDistrict, selectDeliveries } from "./deliveries.js";
import type { ExportQueue } from "./export-queue.js";

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function parseFilters(input: unknown): DeliveryFilters {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new RequestError(400, "Send filters as a JSON object.");
  }

  const { district, from, to } = input as Record<string, unknown>;
  const filters: DeliveryFilters = {};

  if (district !== undefined) {
    if (!isDistrict(district)) throw new RequestError(400, "Choose a valid district.");
    filters.district = district;
  }

  if (from !== undefined) {
    if (!isDeliveryDate(from)) throw new RequestError(400, "Enter a valid start date.");
    filters.from = from;
  }

  if (to !== undefined) {
    if (!isDeliveryDate(to)) throw new RequestError(400, "Enter a valid end date.");
    filters.to = to;
  }

  if (filters.from && filters.to && filters.from > filters.to) {
    throw new RequestError(400, "The start date must be on or before the end date.");
  }

  return filters;
}

function parsePage(input: unknown): number {
  if (input === undefined) return 1;

  if (typeof input !== "string" || !/^[1-9]\d*$/.test(input)) {
    throw new RequestError(400, "Page must be a positive integer.");
  }
  const page = Number(input);
  if (!Number.isSafeInteger(page)) throw new RequestError(400, "Page is too large.");
  return page;
}

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) return next(error);

  if (error instanceof RequestError) {
    return response.status(error.status).json({ error: error.message });
  }
  if (error.status === 400) {
    return response.status(400).json({ error: "The request could not be parsed." });
  }
  if (error.status === 413) {
    return response.status(413).json({ error: "The filter request is too large." });
  }
  if (error.status === 415) {
    return response.status(415).json({ error: "Use a supported JSON request encoding." });
  }
  if (error.status === 404) {
    return response.status(404).json({ error: "The export file is no longer available." });
  }

  console.error("Unexpected request error", error);
  return response.status(500).json({ error: "Something went wrong. Try again." });
};

export function createApp(queue: ExportQueue) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/health", (_request, response) => {
    response.set("Cache-Control", "no-store").json({ status: "ok" });
  });

  app.use("/api", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/deliveries", (request, response) => {
    const selection = selectDeliveries(parseFilters(request.query));
    const page = Math.min(
      parsePage(request.query.page),
      Math.max(1, Math.ceil(selection.count / PAGE_SIZE)),
    );

    const payload: DeliveryPage = {
      rows: [...selection.rows((page - 1) * PAGE_SIZE, PAGE_SIZE)],
      total: selection.count,
      page,
      pageSize: PAGE_SIZE,
    };
    response.json(payload);
  });

  app.get("/api/exports", (_request, response) => {
    response.json({ jobs: queue.list() });
  });

  app.post("/api/exports", express.json({ limit: "8kb" }), (request, response) => {
    if (!request.is("application/json")) throw new RequestError(415, "Send an application/json request.");

    const filters = parseFilters(request.body);
    const { count } = selectDeliveries(filters);
    if (count === 0) throw new RequestError(422, "There are no deliveries for these filters.");

    const job = queue.enqueue(filters, count);
    if (!job) throw new RequestError(429, "The queue is full. Try again after a job finishes.");

    response.status(202).location("/api/exports/" + job.id).json(job);
  });

  app.get("/api/exports/:id", (request, response) => {
    const job = queue.get(request.params.id);
    if (!job) throw new RequestError(404, "Export job not found.");
    response.json(job);
  });

  app.get("/api/exports/:id/file", (request, response, next) => {
    const job = queue.get(request.params.id);
    if (!job) throw new RequestError(404, "Export job not found.");
    if (job.status !== "completed") throw new RequestError(409, "This export is not ready to download.");

    response.download(queue.outputPath(job.id), "deliveries-" + job.id.slice(0, 8) + ".xlsx", (error) => {
      if (error && (error as NodeJS.ErrnoException).code !== "ECONNABORTED") next(error);
    });
  });

  app.use("/api", (_request, _response, next) => next(new RequestError(404, "API route not found.")));
  const webDirectory = fileURLToPath(new URL("../web/", import.meta.url));
  app.use(express.static(webDirectory));
  app.use(handleError);

  return app;
}
