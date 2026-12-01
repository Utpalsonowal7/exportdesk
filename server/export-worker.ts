import ExcelJS from "exceljs";
import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { parentPort, workerData } from "node:worker_threads";
import type { DeliveryFilters } from "../shared/contracts.js";
import { selectDeliveries } from "./deliveries.js";

export interface ExportWork {
  filters: DeliveryFilters;
  output: string;
}

const parent = parentPort;
if (!parent) throw new Error("This module must run in a worker thread.");

const { filters, output } = workerData as ExportWork;
const selection = selectDeliveries(filters);
const stream = createWriteStream(output, { flags: "wx" });
const streamFinished = finished(stream);

try {
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream, useStyles: true });
  const sheet = workbook.addWorksheet("Deliveries", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: "Delivery ID", key: "id", width: 17 },
    { header: "Delivery date", key: "date", width: 17, style: { numFmt: "yyyy-mm-dd" } },
    { header: "District", key: "district", width: 26 },
    { header: "Depot", key: "depot", width: 25 },
    { header: "Commodity", key: "commodity", width: 16 },
    { header: "Bags", key: "bags", width: 12 },
    { header: "Status", key: "status", width: 16 },
  ];

  const header = sheet.getRow(1);
  header.height = 22;
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF164B3C" } };
  sheet.autoFilter = "A1:G" + (selection.count + 1);

  let written = 0;
  for (const row of selection.rows()) {
    sheet.addRow({ ...row, date: new Date(row.date + "T00:00:00Z") }).commit();
    written += 1;

    if (written % 2000 === 0 || written === selection.count) {
      const progress = Math.min(99, Math.floor(100 * written / selection.count));
      parent.postMessage(progress);
    }
  }

  await Promise.all([workbook.commit(), streamFinished]);
} catch (error) {
  stream.destroy();
  await streamFinished.catch(() => {});
  throw error;
}
