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
  if (!token) throw new Error("Gateway budget token is not configured");
  return { url, token };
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

const plugin = definePlugin({
  async setup(ctx) {
    ctx.data.register("gatewayBudget", async () => {
      return await gatewayRequest("GET", "/admin/budget");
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
