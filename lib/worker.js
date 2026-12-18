import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";

function gatewayConfig() {
  const configPath = process.env.GATEWAY_BUDGET_CONFIG || path.join(os.homedir(), ".config", "paperclip-gateway-budget.json");
  let fileConfig = {};
  try { fileConfig = JSON.parse(fs.readFileSync(configPath, "utf8")); } catch {}
  const url = (process.env.GATEWAY_BUDGET_URL || fileConfig.url || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const token = process.env.GATEWAY_TOKEN || fileConfig.token || "";
  const logPath = process.env.GATEWAY_BUDGET_LOG || fileConfig.logPath || null;
  if (!token) throw new Error("Gateway budget token is not configured");
  return { url, token, logPath };
}

async function gatewayRequest(method, route, body) {
  const { url, token } = gatewayConfig();
  const res = await fetch(`${url}${route}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { error: { message: text.slice(0, 300) } }; }
  if (!res.ok) throw new Error(data?.error?.message || `Gateway request failed (${res.status})`);
  return data;
}

async function readRecentEvents(logPath, limit = 20) {
  if (!logPath) return [];
  try {
    const stat = await fs.promises.stat(logPath);
    const size = Math.min(stat.size, 128 * 1024);
    if (size <= 0) return [];
    const fd = await fs.promises.open(logPath, "r");
    const buffer = Buffer.alloc(size);
    await fd.read(buffer, 0, size, stat.size - size);
    await fd.close();
    const lines = buffer.toString("utf8").split(/\r?\n/).filter(Boolean);
    const events = [];
    for (const line of lines.slice(-300)) {
      try {
        const value = JSON.parse(line);
        if (value && typeof value === "object" && value.event) events.push(value);
      } catch {}
    }
    return events.slice(-limit);
  } catch {
    return [];
  }
}

function summarizeEvent(event) {
  if (!event) return null;
  const out = { ts: event.ts, event: event.event };
  for (const key of ["provider", "requestedModel", "mappedModel", "status", "ms", "error", "limits"]) {
    if (event[key] !== undefined) out[key] = event[key];
  }
  if (Array.isArray(event.attempts)) {
    out.attempts = event.attempts.map((attempt) => ({
      provider: attempt.provider,
      status: attempt.status,
      skipped: attempt.skipped,
      error: typeof attempt.error === "string" ? attempt.error.slice(0, 180) : attempt.error,
    }));
  }
  if (event.usage && typeof event.usage === "object") {
    out.usage = { total_tokens: event.usage.total_tokens, prompt_tokens: event.usage.prompt_tokens, completion_tokens: event.usage.completion_tokens };
  }
  return out;
}

const plugin = definePlugin({
  async setup(ctx) {
    ctx.data.register("gatewayBudget", async () => {
      return await gatewayRequest("GET", "/admin/budget");
    });

    ctx.data.register("gatewayStatus", async () => {
      const { url, logPath: configuredLogPath } = gatewayConfig();
      const [budget, health, gatewaySettings] = await Promise.all([
        gatewayRequest("GET", "/admin/budget"),
        gatewayRequest("GET", "/healthz"),
        gatewayRequest("GET", "/admin/settings").catch(() => null),
      ]);
      const logPath = gatewaySettings?.settings?.logPath || configuredLogPath || null;
      const events = await readRecentEvents(logPath, 25);
      const recent = events.map(summarizeEvent).filter(Boolean);
      const lastSuccess = [...recent].reverse().find((item) => /success$/.test(item.event || "")) || null;
      const lastError = [...recent].reverse().find((item) => /error|failed/.test(item.event || "")) || null;
      return { url, logPath, budget, health, settings: gatewaySettings?.settings || null, recent, lastSuccess, lastError };
    });

    ctx.data.register("gatewaySettings", async () => {
      return await gatewayRequest("GET", "/admin/settings");
    });

    ctx.actions.register("saveGatewaySettings", async (params) => {
      const settings = params && typeof params === "object" ? params.settings : undefined;
      if (!settings || typeof settings !== "object") throw new Error("settings are required");
      return await gatewayRequest("PUT", "/admin/settings", settings);
    });

    ctx.actions.register("clearGatewayCooldown", async (params) => {
      const provider = params && typeof params.provider === "string" ? params.provider : undefined;
      return await gatewayRequest("POST", "/admin/cooldowns/clear", provider ? { provider } : {});
    });

    ctx.actions.register("resetGatewayBudget", async (params) => {
      const scope = params && typeof params.scope === "string" ? params.scope : "day";
      return await gatewayRequest("POST", "/admin/budget/reset", { scope });
    });

    ctx.actions.register("saveGatewayBudget", async (params) => {
      const limits = params && typeof params === "object" ? params.limits : undefined;
      if (!limits || typeof limits !== "object") throw new Error("limits are required");
      return await gatewayRequest("PUT", "/admin/budget", { limits });
    });
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
