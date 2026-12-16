// Dependency-free load test for a deployed Rent Hub API.
//
//   BASE_URL=https://your.host DURATION=10 CONCURRENCY=50 node scripts/loadtest.mjs
//   BASE_URL=http://127.0.0.1:3000 node scripts/loadtest.mjs --json
//
// Measures /api/health and /api/listings, reporting requests/second, latency
// percentiles and errors. Use against staging or a local container, not a
// production site during peak traffic.
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");
const DURATION = Math.max(1, Number(process.env.DURATION || 10));
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY || 50));
const jsonOut = process.argv.includes("--json");

const targets = ["/api/health", "/api/listings"];

async function one(path) {
  const start = performance.now();
  try {
    const res = await fetch(BASE + path, { headers: { accept: "application/json" } });
    const body = await res.arrayBuffer();
    return { ms: performance.now() - start, ok: res.ok, status: res.status, bytes: body.byteLength };
  } catch (error) {
    return { ms: performance.now() - start, ok: false, status: 0, error: String(error) };
  }
}

const latencies = [];
const byStatus = {};
let errors = 0;
let bytes = 0;
const deadline = performance.now() + DURATION * 1000;

async function worker() {
  while (performance.now() < deadline) {
    const path = targets[Math.floor(Math.random() * targets.length)];
    const r = await one(path);
    latencies.push(r.ms);
    bytes += r.bytes || 0;
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    if (!r.ok) errors += 1;
  }
}

const started = performance.now();
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const elapsed = (performance.now() - started) / 1000;
latencies.sort((a, b) => a - b);
const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] || 0;

const result = {
  base: BASE,
  durationSeconds: Number(elapsed.toFixed(2)),
  concurrency: CONCURRENCY,
  requests: latencies.length,
  requestsPerSecond: Number((latencies.length / elapsed).toFixed(1)),
  errors,
  statusCounts: byStatus,
  latencyMs: {
    p50: Number(pct(50).toFixed(1)),
    p95: Number(pct(95).toFixed(1)),
    p99: Number(pct(99).toFixed(1)),
    max: Number((latencies[latencies.length - 1] || 0).toFixed(1)),
  },
  throughputMBps: Number((bytes / 1024 / 1024 / elapsed).toFixed(2)),
};

if (jsonOut) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`Load test ${BASE} for ${result.durationSeconds}s at concurrency ${CONCURRENCY}`);
  console.log(`  requests ${result.requests} (${result.requestsPerSecond}/s), errors ${errors}`);
  console.log(`  p50 ${result.latencyMs.p50}ms  p95 ${result.latencyMs.p95}ms  p99 ${result.latencyMs.p99}ms  max ${result.latencyMs.max}ms`);
  console.log(`  status ${JSON.stringify(byStatus)}  throughput ${result.throughputMBps} MB/s`);
}
if (errors > 0) process.exitCode = 1;
