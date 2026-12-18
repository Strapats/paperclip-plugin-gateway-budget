import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { definePlugin, runWorker } from "@paperclipai/plugin-sdk";

let pluginCtx = null;

function connectionScope(companyId) {
  return {
    scopeKind: companyId ? "company" : "instance",
    ...(companyId ? { scopeId: companyId } : {}),
    namespace: "gateway",
    stateKey: "connection",
  };
}

async function storedConnection(companyId) {
  if (!pluginCtx || !companyId) return {};
  try {
    const value = await pluginCtx.state.get(connectionScope(companyId));
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

async function gatewayConfig(companyId) {
  const configPath = process.env.GATEWAY_BUDGET_CONFIG || path.join(os.homedir(), ".config", "paperclip-gateway-budget.json");
  let fileConfig = {};
  try { fileConfig = JSON.parse(fs.readFileSync(configPath, "utf8")); } catch {}
  const stored = await storedConnection(companyId);
  const url = (process.env.GATEWAY_BUDGET_URL || stored.gatewayUrl || fileConfig.url || "http://127.0.0.1:8787").replace(/\/+$/, "");
  const token = process.env.GATEWAY_TOKEN || stored.gatewayToken || fileConfig.token || "";
  const logPath = process.env.GATEWAY_BUDGET_LOG || stored.gatewayLogPath || fileConfig.logPath || null;
  if (!token) throw new Error("Gateway token is not configured. Open the plugin settings page and enter the gateway URL and token, or set GATEWAY_TOKEN in the gateway plugin environment.");
  return { url, token, logPath };
}

async function gatewayRequest(method, route, body, companyId) {
  const { url, token } = await gatewayConfig(companyId);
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
    pluginCtx = ctx;
    ctx.data.register("gatewayConnection", async (params) => {
      const companyId = params?.companyId;
      const stored = await storedConnection(companyId);
      let resolved = { url: "http://127.0.0.1:8787", token: "", logPath: null };
      let error = null;
      try { resolved = await gatewayConfig(companyId); } catch (err) { error = err?.message || String(err); }
      return {
        url: resolved.url,
        tokenConfigured: Boolean(resolved.token),
        storedUrl: stored.gatewayUrl || "",
        storedLogPath: stored.gatewayLogPath || "",
        usingFileConfig: !stored.gatewayUrl && !stored.gatewayToken,
        unavailableReason: error,
      };
    });
    ctx.actions.register("saveGatewayConnection", async (params) => {
      const companyId = params?.companyId;
      if (!companyId) throw new Error("companyId is required");
      const existing = await storedConnection(companyId);
      const next = { ...existing };
      if (typeof params?.gatewayUrl === "string") next.gatewayUrl = params.gatewayUrl.trim().replace(/\/+$/, "");
      if (typeof params?.gatewayToken === "string" && params.gatewayToken.trim()) next.gatewayToken = params.gatewayToken.trim();
      if (params?.gatewayLogPath !== undefined) next.gatewayLogPath = String(params.gatewayLogPath || "").trim();
      await ctx.state.set(connectionScope(companyId), next);
      const stored = await storedConnection(companyId);
      let resolved = { url: next.gatewayUrl || "http://127.0.0.1:8787", token: "" };
      try { resolved = await gatewayConfig(companyId); } catch {}
      return { url: resolved.url, tokenConfigured: Boolean(resolved.token), storedUrl: stored.gatewayUrl || "", usingFileConfig: false };
    });

    ctx.data.register("gatewayBudget", async (params) => {
      return await gatewayRequest("GET", "/admin/budget", undefined, params?.companyId);
    });

    ctx.data.register("gatewayStatus", async (params) => {
      const companyId = params?.companyId;
      const { url, logPath: configuredLogPath } = await gatewayConfig(companyId);
      const [budget, health, gatewaySettings] = await Promise.all([
        gatewayRequest("GET", "/admin/budget", undefined, companyId),
        gatewayRequest("GET", "/healthz", undefined, companyId),
        gatewayRequest("GET", "/admin/settings", undefined, companyId).catch(() => null),
      ]);
      const logPath = gatewaySettings?.settings?.logPath || configuredLogPath || null;
      const events = await readRecentEvents(logPath, 25);
      const recent = events.map(summarizeEvent).filter(Boolean);
      const lastSuccess = [...recent].reverse().find((item) => /success$/.test(item.event || "")) || null;
      const lastError = [...recent].reverse().find((item) => /error|failed/.test(item.event || "")) || null;
      return { url, logPath, budget, health, settings: gatewaySettings?.settings || null, recent, lastSuccess, lastError };
    });

    ctx.data.register("gatewaySettings", async (params) => {
      return await gatewayRequest("GET", "/admin/settings", undefined, params?.companyId);
    });

    ctx.actions.register("saveGatewaySettings", async (params, context) => {
      const companyId = params?.companyId || context?.companyId;
      const settings = params && typeof params === "object" ? params.settings : undefined;
      if (!settings || typeof settings !== "object") throw new Error("settings are required");
      return await gatewayRequest("PUT", "/admin/settings", settings, companyId);
    });

    ctx.actions.register("clearGatewayCooldown", async (params, context) => {
      const companyId = params?.companyId || context?.companyId;
      const provider = params && typeof params.provider === "string" ? params.provider : undefined;
      return await gatewayRequest("POST", "/admin/cooldowns/clear", provider ? { provider } : {}, companyId);
    });

    ctx.actions.register("resetGatewayBudget", async (params, context) => {
      const companyId = params?.companyId || context?.companyId;
      const scope = params && typeof params.scope === "string" ? params.scope : "day";
      return await gatewayRequest("POST", "/admin/budget/reset", { scope }, companyId);
    });

    ctx.data.register("llmGuide", async (params) => {
      const companyId = params?.companyId;
      const [settingsRes, budgetRes] = await Promise.all([
        gatewayRequest("GET", "/admin/settings", undefined, companyId),
        gatewayRequest("GET", "/admin/budget", undefined, companyId),
      ]);
      return {
        pluginKey: "gateway-budget-dashboard",
        purpose: "Configure local AI gateway provider order, budgets, cooldowns, model mappings, custom providers, and agent daily limits.",
        readEndpoints: [
          "POST /api/plugins/gateway-budget-dashboard/data/gatewayStatus { companyId }",
          "POST /api/plugins/gateway-budget-dashboard/data/gatewaySettings { companyId }",
          "GET /api/companies/:companyId/agents",
        ],
        writeEndpoints: [
          "POST /api/plugins/gateway-budget-dashboard/actions/saveGatewaySettings { companyId, params: { settings } }",
          "POST /api/plugins/gateway-budget-dashboard/actions/saveGatewayBudget { companyId, params: { limits } }",
          "POST /api/plugins/gateway-budget-dashboard/actions/clearGatewayCooldown { companyId, params: { provider? } }",
          "POST /api/plugins/gateway-budget-dashboard/actions/resetGatewayBudget { companyId, params: { scope: 'day'|'month'|'all' } }",
          "PATCH /api/agents/:agentId { runtimeConfig: { ...existing, heartbeat: { ...existing.heartbeat, maxDailyRuns, maxDailyCostCents } } }",
        ],
        currentSettings: settingsRes.settings,
        currentBudget: budgetRes,
        warnings: [
          "saveGatewaySettings replaces the full settings object; read gatewaySettings first and send all fields back with your changes.",
          "API keys stay in gateway.env, never in settings. Custom provider apiKeyEnv names the env variable to set.",
          "Preserve agents' runtimeConfig.aiConnection and all other runtimeConfig fields when updating heartbeat limits.",
        ],
      };
    });

    ctx.actions.register("saveGatewayBudget", async (params, context) => {
      const companyId = params?.companyId || context?.companyId;
      const limits = params && typeof params === "object" ? params.limits : undefined;
      if (!limits || typeof limits !== "object") throw new Error("limits are required");
      return await gatewayRequest("PUT", "/admin/budget", { limits }, companyId);
    });
  },
});

export default plugin;
runWorker(plugin, import.meta.url);
