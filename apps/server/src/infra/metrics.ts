import client from "@prometheus-io/client";

export const metricsRegistry = new client.Registry();
client.collectDefaultMetrics({ register: metricsRegistry, prefix: "pdca_" });

export const httpRequestsTotal = new client.Counter({
  name: "pdca_http_requests_total",
  help: "HTTP requests handled by the PDCA server.",
  labelNames: ["method", "route", "status"],
  registers: [metricsRegistry],
});

export const httpRequestDurationSeconds = new client.Histogram({
  name: "pdca_http_request_duration_seconds",
  help: "HTTP request duration in seconds.",
  labelNames: ["method", "route", "status"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

export const recurringTasksCreatedTotal = new client.Counter({
  name: "pdca_recurring_tasks_created_total",
  help: "Recurring work items materialized by the background scheduler.",
  registers: [metricsRegistry],
});

export async function renderMetrics(): Promise<{ body: string; contentType: string }> {
  return {
    body: await metricsRegistry.metrics(),
    contentType: metricsRegistry.contentType,
  };
}
