import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import ExcelJS from "exceljs";
import { createApp } from "../dist/server/app.js";
import { ExportQueue } from "../dist/server/export-queue.js";

const HEADERS = ["Delivery ID", "Delivery date", "District", "Depot", "Commodity", "Bags", "Status"];

async function inspectWorkbook(file) {
  const workbook = new ExcelJS.stream.xlsx.WorkbookReader(file, {
    styles: "cache",
    worksheets: "emit",
  });
  let rows = 0;
  let first;
  let lastId;

  for await (const sheet of workbook) {
    assert.equal(sheet.name, "Deliveries");

    for await (const row of sheet) {
      if (row.number === 1) {
        assert.deepEqual(row.values.slice(1), HEADERS);
        continue;
      }

      if (!first) first = row.values.slice(1);
      lastId = row.getCell(1).value;
      rows += 1;
    }
  }
  return { rows, first, lastId };
}

test("filters deliveries, queues workbooks, and serves health requests during a 100,000-row export",
  { timeout: 90_000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "exportdesk-test-"));
    const queue = new ExportQueue(directory);
    const server = createApp(queue).listen(0, "127.0.0.1");
    t.after(async () => {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      await queue.close();
    });
    await once(server, "listening");
    const base = "http://127.0.0.1:" + server.address().port;
    const request = (path, options) => fetch(base + path, options);
    const post = (filters) => request("/api/exports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(filters),
    });

    const previewResponse = await request("/api/deliveries");
    assert.equal(previewResponse.status, 200);
    const preview = await previewResponse.json();
    assert.equal(preview.total, 100_000);
    assert.equal(preview.rows.length, 10);
    assert.equal(preview.rows[0].id, "DLV-100000");

    const filter = { district: "Lakhimpur", from: "2026-11-30", to: "2026-11-30" };
    const filtered = await request("/api/deliveries?" + new URLSearchParams({ ...filter, page: "4" }));
    assert.equal(filtered.status, 200);
    const lastPage = await filtered.json();
    assert.equal(lastPage.total, 38);
    assert.equal(lastPage.page, 4);
    assert.equal(lastPage.rows.length, 8);
    assert.equal(lastPage.rows.at(-1).id, "DLV-099701");
    assert.ok(lastPage.rows.every((row) => row.district === filter.district && row.date === filter.from));

    assert.equal((await request("/api/deliveries?from=2026-02-29")).status, 400);
    assert.equal((await post({ from: "2026-11-30", to: "2026-11-29" })).status, 400);
    assert.equal((await post({ from: "2026-12-01" })).status, 422);

    const fullResponse = await post({});
    assert.equal(fullResponse.status, 202);
    const fullJob = await fullResponse.json();
    assert.equal(fullResponse.headers.get("location"), "/api/exports/" + fullJob.id);
    assert.equal(fullJob.status, "queued");
    assert.equal(fullJob.rowCount, 100_000);

    const smallResponse = await post(filter);
    assert.equal(smallResponse.status, 202);
    const smallJob = await smallResponse.json();
    assert.equal(smallJob.status, "queued");
    assert.equal(smallJob.rowCount, lastPage.total);
    assert.equal((await request("/api/exports/" + fullJob.id + "/file")).status, 409);

    const healthTimes = [];

    async function waitForCompletion(id, sampleHealth = false) {
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        const response = await request("/api/exports/" + id);
        assert.equal(response.status, 200);
        const job = await response.json();

        if (job.status === "completed") {
          assert.equal(job.progress, 100);
          assert.ok(job.size > 0);
          return job;
        }
        assert.notEqual(job.status, "failed");

        if (job.status === "running" && sampleHealth) {
          assert.ok(job.progress >= 0 && job.progress < 100);
          const start = performance.now();
          const health = await request("/health");
          assert.equal(health.status, 200);
          assert.deepEqual(await health.json(), { status: "ok" });
          healthTimes.push(performance.now() - start);
        }
        await delay(50);
      }
      assert.fail("Timed out waiting for export " + id);
    }

    const completed = await waitForCompletion(fullJob.id, true);
    const smallCompleted = await waitForCompletion(smallJob.id);
    assert.ok(Date.parse(smallCompleted.startedAt) >= Date.parse(completed.finishedAt));
    assert.ok(healthTimes.length > 0, "Expected to sample /health while the export was running");

    const ordered = [...healthTimes].sort((left, right) => left - right);
    const p95 = ordered[Math.ceil(ordered.length * 0.95) - 1];
    const duration = Date.parse(completed.finishedAt) - Date.parse(completed.startedAt);
    t.diagnostic("100,000 rows in " + duration + " ms. /health p95 " + p95.toFixed(2) +
      " ms across " + healthTimes.length + " requests during the export.");

    async function download(job) {
      const response = await request("/api/exports/" + job.id + "/file");
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /spreadsheetml\.sheet/);
      const contents = Buffer.from(await response.arrayBuffer());
      const disposition = response.headers.get("content-disposition");
      assert.equal(
        disposition?.replaceAll('"', ""),
        "attachment; filename=deliveries-" + job.id.slice(0, 8) + ".xlsx",
      );
      const path = join(directory, "download-" + job.id + ".xlsx");
      await writeFile(path, contents);
      return inspectWorkbook(path);
    }

    const fullWorkbook = await download(completed);
    assert.equal(fullWorkbook.rows, 100_000);
    assert.equal(fullWorkbook.first[0], "DLV-100000");
    assert.equal(fullWorkbook.lastId, "DLV-000001");

    const filteredWorkbook = await download(smallCompleted);
    assert.equal(filteredWorkbook.rows, lastPage.total);
    assert.deepEqual(filteredWorkbook.first.slice(0, 3), [
      "DLV-099997",
      new Date("2026-11-30T00:00:00Z"),
      "Lakhimpur",
    ]);
    assert.equal(filteredWorkbook.lastId, lastPage.rows.at(-1).id);

    const history = await (await request("/api/exports")).json();
    assert.deepEqual(history.jobs.map((job) => job.id), [smallJob.id, fullJob.id]);
  },
);
