# ExportDesk

ExportDesk turns filtered delivery records into Excel downloads. The demo contains 100,000 deterministic sample deliveries across eight Assam districts. The dashboard previews matching records, tracks export progress, and shows recent downloads.

## Run locally

Requires Node.js 22.12 or newer and npm.

```bash
npm ci
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) for the dashboard. Vite proxies API requests to Express on port 3001.

For the production build, run these commands and open [http://127.0.0.1:3001](http://127.0.0.1:3001).

```bash
npm run build
npm start
```

## Export a report

1. Choose a district and date range, or leave the filters blank to export all 100,000 deliveries. Dates are inclusive.
2. Check the matching row count and the paginated preview.
3. Choose **Export to Excel**. Follow the job in **Export activity** and choose **Download Excel** when it is ready.

The workbook includes every matching row, a frozen header, column filters, and Excel date cells.

## How it works

| Endpoint | Result |
| --- | --- |
| `GET /health` | API liveness |
| `GET /api/deliveries` | One page of matching records and the total count |
| `POST /api/exports` | `202 Accepted` with the queued job and its status URL |
| `GET /api/exports` | Recent export jobs |
| `GET /api/exports/:id` | Current job status and percentage |
| `GET /api/exports/:id/file` | Finished `.xlsx` download |

The deliveries endpoint accepts `district`, `from`, `to`, and `page` query parameters. The export endpoint takes the same filters as a JSON object. Use `YYYY-MM-DD` for dates and `{}` for an unfiltered export.

Express gives the worker thread the filters and an output path. The worker creates matching rows and streams them into the workbook, reporting progress as it goes. A single worker runs at a time, and up to six jobs can be active or queued. The API keeps the latest 15 finished jobs. Job history lives in memory and resets on restart. Workbooks are stored in a temporary directory and removed on normal shutdown.

## Verify the export

```bash
npm test
```

The integration test downloads and reads a filtered workbook and the full 100,000-row workbook. It also reports export duration and the p95 response time of `GET /health` while the full job is running. GitHub Actions runs the build and the integration test.
