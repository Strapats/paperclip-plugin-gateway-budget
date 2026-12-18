import * as React from "react";
import { usePluginData, usePluginAction } from "@paperclipai/plugin-sdk/ui";

const h = React.createElement;
const { useEffect, useState } = React;

const FIELD_LABELS = [
  ["dailyRequests", "Daily requests", "requests today"],
  ["monthlyRequests", "Monthly requests", "requests this month"],
  ["dailyTokens", "Daily tokens", "tokens today"],
  ["monthlyTokens", "Monthly tokens", "tokens this month"],
  ["openrouterDailyUsd", "OpenRouter daily USD", "estimated USD today"],
  ["openrouterMonthlyUsd", "OpenRouter monthly USD", "estimated USD this month"],
];

const PROVIDER_LABELS = {
  "opencode-go": "OpenCode Go",
  deepseek: "DeepSeek",
  openrouter: "OpenRouter",
};

const EVENT_LABELS = {
  responses_success: "Response succeeded",
  success: "Response succeeded",
  responses_upstream_http_error: "Provider rejected request",
  upstream_http_error: "Provider rejected request",
  responses_upstream_error: "Provider unreachable",
  upstream_error: "Provider unreachable",
  responses_all_failed: "All providers failed",
  all_failed: "All providers failed",
  started: "Gateway started",
  budget_limits_updated: "Budget limits updated",
};

const box = { border: "1px solid var(--border, #d4d4d8)", borderRadius: 8, padding: 12 };
const muted = { color: "var(--muted-foreground, #666)", fontSize: 12 };
const mono = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 12 };
const inputStyle = { padding: 4, border: "1px solid var(--border, #ccc)", borderRadius: 4, width: "100%", boxSizing: "border-box", background: "var(--background, transparent)", color: "var(--foreground, inherit)", colorScheme: "inherit" };
const buttonStyle = { padding: "6px 12px", borderRadius: 4, border: "1px solid var(--border, #888)", cursor: "pointer", background: "var(--secondary, transparent)", color: "var(--foreground, inherit)" };
const smallButton = { ...buttonStyle, padding: "3px 8px", fontSize: 12 };
const badge = { display: "inline-flex", alignItems: "center", padding: "1px 7px", borderRadius: 999, border: "1px solid var(--border, #d4d4d8)", fontSize: 11, fontWeight: 600, color: "var(--foreground, inherit)" };

function fmtTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function fmtNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toLocaleString() : "—";
}

function providerState(provider) {
  if (provider && provider.enabled === false) return { label: "Disabled", color: "var(--muted-foreground, #666)", border: "var(--border, #d4d4d8)" };
  if (!provider || !provider.configured) return { label: "Missing key", color: "var(--destructive, #b91c1c)", border: "var(--destructive, #b91c1c)" };
  if (provider.cooldownUntil && Date.parse(provider.cooldownUntil) > Date.now()) {
    return { label: `Cooldown until ${fmtTime(provider.cooldownUntil)}`, color: "var(--amber-11, #b45309)", border: "var(--amber-11, #b45309)" };
  }
  return { label: "Ready", color: "var(--green-11, #15803d)", border: "var(--border, #d4d4d8)" };
}

function eventLabel(item) {
  return EVENT_LABELS[item?.event] || item?.event || "Event";
}

function eventSummary(item) {
  if (!item) return "—";
  const parts = [eventLabel(item)];
  if (item.provider) parts.push(PROVIDER_LABELS[item.provider] || item.provider);
  if (item.mappedModel) parts.push(item.mappedModel);
  if (item.status !== undefined) parts.push(`HTTP ${item.status}`);
  if (item.attempts?.length) {
    parts.push(item.attempts.map((a) => `${PROVIDER_LABELS[a.provider] || a.provider}: ${a.status || a.skipped || "ok"}`).join(", "));
  }
  return parts.join(" · ");
}

function ProgressRow({ label, used, limit, formatter = fmtNumber }) {
  const safeUsed = Number(used) || 0;
  const safeLimit = Number(limit) || 0;
  const pct = safeLimit > 0 ? Math.min(100, Math.round((safeUsed / safeLimit) * 100)) : 0;
  const color = pct >= 90 ? "var(--destructive, #b91c1c)" : pct >= 75 ? "var(--amber-11, #b45309)" : "var(--foreground, #333)";
  return h("div", { style: { display: "grid", gap: 3 } },
    h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 } },
      h("span", null, label),
      h("span", { style: muted }, `${formatter(safeUsed)} / ${formatter(safeLimit)} (${pct}%)`)
    ),
    h("div", { style: { height: 6, borderRadius: 999, background: "var(--border, #e4e4e7)", overflow: "hidden" } },
      h("div", { style: { width: `${pct}%`, height: "100%", background: color } })
    )
  );
}

function GatewayCorePanel({ context, compact = false, hideProviderChain = false }) {
  const { data, loading, error, refresh } = usePluginData("gatewayStatus", { companyId: context?.companyId ?? null });
  const save = usePluginAction("saveGatewayBudget");
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (data?.budget?.limits) setForm({ ...data.budget.limits });
  }, [data?.budget?.limits]);

  useEffect(() => {
    const handler = () => { if (typeof refresh === "function") refresh(); };
    window.addEventListener("gateway-budget-refresh", handler);
    return () => window.removeEventListener("gateway-budget-refresh", handler);
  }, [refresh]);

  if (loading && !data) return h("div", { style: { padding: 8 } }, "Loading gateway status…");
  if (error && !data) return h("div", { style: { padding: 8, color: "var(--destructive, #b91c1c)" } }, "Gateway status unavailable: " + (error.message || String(error)));
  if (!data) return h("div", { style: { padding: 8 } }, "No gateway data");

  const usage = data.budget?.usage || data.health?.budget || {};
  const limits = form || data.budget?.limits || data.health?.budgetLimits || {};
  const providers = data.health?.providers || [];
  const recent = data.recent || [];

  function updateField(key, value) {
    setForm((prev) => ({ ...(prev || limits), [key]: Number(value) }));
  }

  async function onSave() {
    setStatus("Saving…");
    try {
      const result = await save({ limits: form || limits });
      if (result?.limits) setForm({ ...result.limits });
      if (typeof refresh === "function") refresh();
      setStatus("Saved");
    } catch (err) {
      setStatus(err?.message || "Save failed");
    }
  }

  return h("div", { style: { display: "grid", gap: 14, colorScheme: "inherit", color: "var(--foreground, inherit)" } },
    h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" } },
      h("div", null,
        h("strong", { style: { fontSize: 14 } }, "Provider failover chain"),
        h("div", { style: muted }, data.url || "")
      ),
      h("button", { type: "button", style: smallButton, onClick: () => refresh?.() }, "Refresh")
    ),
    hideProviderChain ? null : h("div", { style: { display: "flex", flexWrap: "wrap", alignItems: "stretch", gap: 8 } },
      ...providers.flatMap((provider, index) => {
        const state = providerState(provider);
        const nodes = [
          h("div", { key: provider.name, style: { ...box, padding: "10px 12px", minWidth: 170, borderColor: state.border, background: "var(--card, transparent)" } },
            h("div", { style: { display: "flex", gap: 6, alignItems: "center", justifyContent: "space-between" } },
              h("strong", null, PROVIDER_LABELS[provider.name] || provider.name),
              h("span", { style: { ...badge, color: state.color, borderColor: state.border } }, String(index + 1))
            ),
            h("div", { style: { color: state.color, fontSize: 12, marginTop: 4 } }, state.label)
          ),
        ];
        if (index < providers.length - 1) nodes.push(h("span", { key: `arrow-${index}`, style: { ...muted, alignSelf: "center" }, "aria-hidden": "true" }, "→"));
        return nodes;
      })
    ),
    h("div", { style: { display: "grid", gap: 8 } },
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 } },
        h(ProgressRow, { label: "Requests today", used: usage.dailyRequests, limit: limits.dailyRequests }),
        h(ProgressRow, { label: "Tokens today", used: usage.dailyTokens, limit: limits.dailyTokens }),
        h(ProgressRow, { label: "Requests this month", used: usage.monthlyRequests, limit: limits.monthlyRequests }),
        h(ProgressRow, { label: "Tokens this month", used: usage.monthlyTokens, limit: limits.monthlyTokens }),
        h(ProgressRow, { label: "OpenRouter spend this month", used: usage.openrouterMonthlyUsd ?? 0, limit: limits.openrouterMonthlyUsd, formatter: (v) => `$${Number(v).toFixed(3)}` })
      )
    ),
    h("div", { style: { display: "grid", gap: 6 } },
      h("div", { style: { ...box, padding: "8px 10px", borderLeft: "3px solid var(--green-11, #15803d)" } },
        h("div", { style: { ...muted, fontWeight: 600 } }, "Last successful response"),
        h("div", { style: { fontSize: 12 } }, data.lastSuccess ? `${eventSummary(data.lastSuccess)} · ${fmtTime(data.lastSuccess.ts)}` : "No successful response recorded yet.")
      ),
      h("div", { style: { ...box, padding: "8px 10px", borderLeft: `3px solid ${data.lastError ? "var(--destructive, #b91c1c)" : "var(--border, #d4d4d8)"}` } },
        h("div", { style: { ...muted, fontWeight: 600, color: data.lastError ? "var(--destructive, #b91c1c)" : undefined } }, "Last provider error"),
        h("div", { style: { fontSize: 12, color: data.lastError ? "var(--destructive, #b91c1c)" : undefined } }, data.lastError ? `${eventSummary(data.lastError)}${data.lastError.error ? ` · ${String(data.lastError.error).slice(0, 160)}` : ""} · ${fmtTime(data.lastError.ts)}` : "No recent provider errors.")
      )
    ),
    h("details", { open: true, style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, "Edit gateway limits"),
      h("div", { style: { ...muted, marginTop: 6 } }, "Applied before any provider request. OpenRouter caps are estimated from token usage."),
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10, marginTop: 10 } },
        ...FIELD_LABELS.map(([key, label, hint]) =>
          h("label", { key, style: { display: "grid", gap: 3, fontSize: 12 } },
            h("span", null, label),
            h("input", {
              type: "number",
              min: 0,
              value: limits[key] ?? "",
              onChange: (event) => updateField(key, event.target.value),
              style: inputStyle,
            }),
            h("span", { style: muted }, hint)
          )
        )
      ),
      h("div", { style: { display: "flex", alignItems: "center", gap: 8, marginTop: 10 } },
        h("button", { type: "button", onClick: onSave, style: buttonStyle }, "Save gateway limits"),
        status ? h("span", { style: { ...muted, color: /fail|error/i.test(status) ? "var(--destructive, #b91c1c)" : "var(--muted-foreground, #666)" } }, status) : null
      )
    ),
    compact ? null : h("details", { style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, `Recent gateway events (${recent.length})`),
      h("div", { style: { display: "grid", gap: 4, maxHeight: 240, overflow: "auto", marginTop: 8 } },
        recent.length === 0
          ? h("span", { style: muted }, "No events found in gateway log.")
          : recent.slice().reverse().map((item, index) =>
              h("div", { key: `${item.ts}-${index}`, title: item.event, style: { ...mono, color: /error|failed/.test(item.event || "") ? "var(--destructive, #b91c1c)" : "var(--foreground, #333)" } },
                `${fmtTime(item.ts)} · ${eventSummary(item)}`
              )
            )
      )
    )
  );
}

function cleanSettingsDraft(draft) {
  const modelRules = {};
  const names = new Set([...(draft.providerOrder || []), ...Object.keys(draft.modelRules || {})]);
  for (const name of names) {
    const entry = draft.modelRules?.[name] || { fallback: "", rules: [] };
    modelRules[name] = {
      fallback: String(entry.fallback || "").trim(),
      rules: (entry.rules || [])
        .filter((rule) => rule && String(rule.contains || "").trim() && String(rule.target || "").trim())
        .map((rule) => ({ contains: String(rule.contains).trim(), target: String(rule.target).trim() })),
    };
  }
  return {
    providerOrder: [...(draft.providerOrder || [])],
    disabledProviders: [...(draft.disabledProviders || [])],
    cooldownSeconds: {
      rateLimit: Number(draft.cooldownSeconds?.rateLimit ?? 60),
      authError: Number(draft.cooldownSeconds?.authError ?? 300),
      serverError: Number(draft.cooldownSeconds?.serverError ?? 15),
      networkError: Number(draft.cooldownSeconds?.networkError ?? 15),
    },
    upstreamTimeoutMs: Number(draft.upstreamTimeoutMs ?? 180000),
    logPath: String(draft.logPath || ""),
    modelRules,
    customProviders: (draft.customProviders || []).map((entry) => ({
      name: String(entry.name || ""),
      chatCompletionsUrl: String(entry.chatCompletionsUrl || ""),
      apiKeyEnv: String(entry.apiKeyEnv || ""),
    })),
  };
}

const PROVIDER_PRESETS = {
  openai: { label: "OpenAI", name: "openai", chatCompletionsUrl: "https://api.openai.com/v1/chat/completions", apiKeyEnv: "OPENAI_API_KEY", fallback: "gpt-4.1-mini" },
  groq: { label: "Groq", name: "groq", chatCompletionsUrl: "https://api.groq.com/openai/v1/chat/completions", apiKeyEnv: "GROQ_API_KEY", fallback: "llama-3.3-70b-versatile" },
  xai: { label: "xAI", name: "xai", chatCompletionsUrl: "https://api.x.ai/v1/chat/completions", apiKeyEnv: "XAI_API_KEY", fallback: "grok-4" },
  together: { label: "Together AI", name: "together", chatCompletionsUrl: "https://api.together.xyz/v1/chat/completions", apiKeyEnv: "TOGETHER_API_KEY", fallback: "meta-llama/Llama-3.3-70B-Instruct-Turbo" },
  custom: { label: "Custom OpenAI-compatible", name: "custom", chatCompletionsUrl: "https://api.example.com/v1/chat/completions", apiKeyEnv: "CUSTOM_API_KEY", fallback: "default-model" },
};

const COOLDOWN_FIELDS = [
  ["rateLimit", "Rate limit / quota (429, 402)", "Seconds to skip a provider after a quota/rate-limit response. Retry-After still wins."],
  ["authError", "Authentication error (401, 403)", "Seconds to skip a provider after rejected credentials."],
  ["serverError", "Server error (5xx)", "Seconds to skip a provider after an upstream server error."],
  ["networkError", "Network error / timeout", "Seconds to skip a provider after a connection failure."],
];

function GatewayProviderPanel({ context }) {
  const { data, loading, error, refresh } = usePluginData("gatewaySettings", { companyId: context?.companyId ?? null });
  const saveSettings = usePluginAction("saveGatewaySettings");
  const clearCooldown = usePluginAction("clearGatewayCooldown");
  const resetBudget = usePluginAction("resetGatewayBudget");
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(null);
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [presetKey, setPresetKey] = useState("openai");

  useEffect(() => {
    if (data?.settings) setForm(cleanSettingsDraft(data.settings));
  }, [data?.settings]);

  if (loading && !data) return h("div", { style: { ...box, ...muted } }, "Loading provider settings…");
  if (error && !data) return h("div", { style: { ...box, borderColor: "var(--destructive, #b91c1c)", color: "var(--destructive, #b91c1c)" } }, "Provider settings unavailable: " + (error.message || String(error)));
  if (!data) return h("div", { style: { ...box, ...muted } }, "No provider settings available.");

  const settings = form || cleanSettingsDraft(data.settings);
  const providerByName = new Map((data.providers || []).map((provider) => [provider.name, provider]));
  const dirty = JSON.stringify(cleanSettingsDraft(settings)) !== JSON.stringify(cleanSettingsDraft(data.settings));

  function dispatchRefresh() {
    window.dispatchEvent(new Event("gateway-budget-refresh"));
  }

  function update(next) {
    setStatus(null);
    setForm(next);
  }

  function toggleEnabled(name, enabled) {
    const disabled = new Set(settings.disabledProviders || []);
    if (enabled) disabled.delete(name); else disabled.add(name);
    update({ ...settings, disabledProviders: [...disabled] });
  }

  function reorder(fromIndex, toIndex) {
    const order = [...settings.providerOrder];
    if (!Number.isInteger(fromIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= order.length || toIndex >= order.length || fromIndex === toIndex) return;
    const [item] = order.splice(fromIndex, 1);
    order.splice(toIndex, 0, item);
    update({ ...settings, providerOrder: order });
  }

  function moveProvider(index, direction) {
    reorder(index, index + direction);
  }

  function providerLabel(name) {
    return PROVIDER_LABELS[name] || name;
  }

  function updateRule(providerName, ruleIndex, patch) {
    const current = settings.modelRules?.[providerName] || { fallback: "", rules: [] };
    const rules = (current.rules || []).map((rule, index) => (index === ruleIndex ? { ...rule, ...patch } : rule));
    update({ ...settings, modelRules: { ...settings.modelRules, [providerName]: { ...current, rules } } });
  }

  function addRule(providerName) {
    const current = settings.modelRules?.[providerName] || { fallback: "", rules: [] };
    const rules = [...(current.rules || []), { contains: "", target: "" }];
    update({ ...settings, modelRules: { ...settings.modelRules, [providerName]: { ...current, rules } } });
  }

  function removeRule(providerName, ruleIndex) {
    const current = settings.modelRules?.[providerName] || { fallback: "", rules: [] };
    const rules = (current.rules || []).filter((_, index) => index !== ruleIndex);
    update({ ...settings, modelRules: { ...settings.modelRules, [providerName]: { ...current, rules } } });
  }

  function setFallback(providerName, value) {
    const current = settings.modelRules?.[providerName] || { fallback: "", rules: [] };
    update({ ...settings, modelRules: { ...settings.modelRules, [providerName]: { ...current, fallback: value } } });
  }

  function addCustomProvider() {
    const preset = PROVIDER_PRESETS[presetKey] || PROVIDER_PRESETS.custom;
    const existingNames = new Set([...(settings.providerOrder || []), ...(settings.customProviders || []).map((entry) => entry.name)]);
    let name = preset.name;
    let suffix = 2;
    while (existingNames.has(name)) name = `${preset.name}-${suffix++}`;
    const entry = { name, chatCompletionsUrl: preset.chatCompletionsUrl, apiKeyEnv: preset.apiKeyEnv };
    update({
      ...settings,
      customProviders: [...(settings.customProviders || []), entry],
      providerOrder: [...(settings.providerOrder || []), name],
      modelRules: { ...settings.modelRules, [name]: { fallback: preset.fallback, rules: [] } },
    });
    setStatus(`${preset.label} added — set ${preset.apiKeyEnv} in gateway.env and restart the gateway to use it.`);
  }

  function updateCustomProvider(name, patch) {
    const customProviders = (settings.customProviders || []).map((entry) => (entry.name === name ? { ...entry, ...patch } : entry));
    update({ ...settings, customProviders });
  }

  function removeCustomProvider(name) {
    if (!window.confirm(`Remove custom provider "${name}"? Agents mapped to it will fall through to the next provider.`)) return;
    const customProviders = (settings.customProviders || []).filter((entry) => entry.name !== name);
    const providerOrder = (settings.providerOrder || []).filter((item) => item !== name);
    const disabledProviders = (settings.disabledProviders || []).filter((item) => item !== name);
    const modelRules = { ...(settings.modelRules || {}) };
    delete modelRules[name];
    update({ ...settings, customProviders, providerOrder, disabledProviders, modelRules });
  }

  async function onSave() {
    setBusy("save");
    setStatus("Saving…");
    try {
      const result = await saveSettings({ settings: cleanSettingsDraft(settings) });
      if (result?.settings) setForm(cleanSettingsDraft(result.settings));
      if (typeof refresh === "function") refresh();
      dispatchRefresh();
      setStatus("Saved");
    } catch (err) {
      setStatus(err?.message || "Save failed");
    } finally {
      setBusy(null);
    }
  }

  async function onClearCooldown(providerName) {
    const key = `cooldown:${providerName || "all"}`;
    setBusy(key);
    setStatus("Clearing cooldown…");
    try {
      await clearCooldown(providerName ? { provider: providerName } : {});
      if (typeof refresh === "function") refresh();
      dispatchRefresh();
      setStatus(providerName ? `Cleared cooldown for ${PROVIDER_LABELS[providerName] || providerName}` : "Cleared all cooldowns");
    } catch (err) {
      setStatus(err?.message || "Could not clear cooldown");
    } finally {
      setBusy(null);
    }
  }

  async function onResetBudget(scope) {
    const labels = { day: "today's", month: "this month's", all: "all" };
    if (!window.confirm(`Reset ${labels[scope]} gateway usage counters? This only resets the gateway counters, not provider billing.`)) return;
    setBusy(`reset:${scope}`);
    setStatus(`Resetting ${labels[scope]} counters…`);
    try {
      await resetBudget({ scope });
      dispatchRefresh();
      setStatus(`Reset ${labels[scope]} gateway counters`);
    } catch (err) {
      setStatus(err?.message || "Could not reset counters");
    } finally {
      setBusy(null);
    }
  }

  const activeCooldowns = (data.providers || []).filter((provider) => provider.cooldownUntil);

  return h("div", { style: { ...box, display: "grid", gap: 12, background: "var(--card, transparent)" } },
    h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" } },
      h("div", null,
        h("strong", { style: { fontSize: 14 } }, "Providers & failover order"),
        h("div", { style: muted }, "The gateway tries enabled providers from top to bottom. Drag cards to reorder.")
      ),
      h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
        dirty ? h("span", { style: { ...badge, color: "var(--amber-11, #b45309)", borderColor: "var(--amber-11, #b45309)" } }, "Unsaved changes") : null,
        activeCooldowns.length > 0 ? h("button", { type: "button", style: smallButton, disabled: busy === "cooldown:all", onClick: () => onClearCooldown() }, "Clear all cooldowns") : null,
        h("button", { type: "button", style: smallButton, onClick: () => refresh?.() }, "Refresh")
      )
    ),
    h("div", { style: { display: "grid", gap: 8 } },
      ...(settings.providerOrder || []).map((name, index) => {
        const info = providerByName.get(name) || { name, configured: false, enabled: true, cooldownUntil: null };
        const enabled = !(settings.disabledProviders || []).includes(name);
        const state = providerState({ ...info, enabled });
        const isDragging = dragIndex === index;
        const isDropTarget = dragOverIndex === index && dragIndex !== null && dragIndex !== index;
        return h("div", {
          key: name,
          onDragOver: (event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (dragOverIndex !== index) setDragOverIndex(index);
          },
          onDragLeave: (event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setDragOverIndex((current) => (current === index ? null : current));
          },
          onDrop: (event) => {
            event.preventDefault();
            let from = dragIndex;
            if (from === null) {
              const raw = event.dataTransfer.getData("text/plain");
              from = raw === "" ? null : Number(raw);
            }
            reorder(from, index);
            setDragIndex(null);
            setDragOverIndex(null);
          },
          style: {
            border: `1px solid ${isDropTarget ? "var(--foreground, #333)" : "var(--border, #e4e4e7)"}`,
            borderTopWidth: isDropTarget && dragIndex !== null && dragIndex > index ? 3 : 1,
            borderBottomWidth: isDropTarget && dragIndex !== null && dragIndex < index ? 3 : 1,
            borderRadius: 8,
            padding: 10,
            display: "grid",
            gap: 6,
            opacity: isDragging ? 0.45 : 1,
            background: "var(--background, transparent)",
          },
        },
          h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", flexWrap: "wrap" } },
            h("div", { style: { display: "flex", gap: 8, alignItems: "center", minWidth: 0 } },
              h("span", {
                draggable: true,
                title: "Drag to reorder provider",
                "aria-label": `Drag to reorder ${PROVIDER_LABELS[name] || name}`,
                onDragStart: (event) => {
                  setDragIndex(index);
                  setDragOverIndex(index);
                  event.dataTransfer.effectAllowed = "move";
                  try { event.dataTransfer.setData("text/plain", String(index)); } catch {}
                },
                onDragEnd: () => { setDragIndex(null); setDragOverIndex(null); },
                style: { cursor: "grab", userSelect: "none", padding: "2px 6px", border: "1px solid var(--border, #e4e4e7)", borderRadius: 4, color: "var(--muted-foreground, #666)" },
              }, "☰"),
              h("span", { style: badge }, `Priority ${index + 1}`),
              h("strong", { style: { fontSize: 14 } }, PROVIDER_LABELS[name] || name),
              h("span", { style: { ...badge, color: state.color, borderColor: state.border } }, state.label)
            ),
            h("div", { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } },
              info.cooldownUntil ? h("button", { type: "button", style: smallButton, disabled: busy === `cooldown:${name}`, onClick: () => onClearCooldown(name) }, "Clear cooldown") : null,
              h("button", { type: "button", style: smallButton, disabled: index === 0, onClick: () => moveProvider(index, -1), title: "Move up" }, "↑"),
              h("button", { type: "button", style: smallButton, disabled: index === settings.providerOrder.length - 1, onClick: () => moveProvider(index, 1), title: "Move down" }, "↓"),
              h("label", { style: { display: "inline-flex", gap: 6, alignItems: "center", fontSize: 12, cursor: "pointer" } },
                h("input", { type: "checkbox", checked: enabled, onChange: (event) => toggleEnabled(name, event.target.checked) }),
                "Enabled"
              )
            )
          ),
          h("div", { style: { ...muted, display: "flex", gap: 12, flexWrap: "wrap" } },
            info.custom ? h("span", null, "Custom provider") : null,
            h("span", null, info.configured ? `API key configured${info.apiKeyEnv ? ` (${info.apiKeyEnv})` : ""}` : `Missing API key${info.apiKeyEnv ? ` (${info.apiKeyEnv})` : " in gateway.env"}`),
            h("span", null, index === 0 ? "Tried first" : `Fallback #${index + 1}`),
            info.cooldownUntil ? h("span", { style: { color: "var(--amber-11, #b45309)" } }, `Cooling down until ${fmtTime(info.cooldownUntil)}`) : null
          )
        );
      })
    ),
    h("details", { style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, "Model mapping rules"),
      h("div", { style: { ...muted, marginTop: 6 } }, "When a requested model name contains a phrase, the gateway asks the provider for the target model. Otherwise it uses the fallback model."),
      h("div", { style: { display: "grid", gap: 10, marginTop: 10 } },
        ...(settings.providerOrder || []).map((name) => {
          const mapping = settings.modelRules?.[name] || { fallback: "", rules: [] };
          return h("div", { key: name, style: { ...box, display: "grid", gap: 8, background: "var(--background, transparent)" } },
            h("strong", { style: { fontSize: 13 } }, providerLabel(name)),
            h("label", { style: { display: "grid", gap: 3, fontSize: 12, maxWidth: 320 } },
              "Fallback model",
              h("input", { type: "text", value: mapping.fallback || "", onChange: (event) => setFallback(name, event.target.value), style: inputStyle })
            ),
            (mapping.rules || []).length === 0 ? h("span", { style: muted }, "No match rules — always uses the fallback model.") : null,
            ...(mapping.rules || []).map((rule, ruleIndex) =>
              h("div", { key: ruleIndex, style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } },
                h("span", { style: muted }, "If requested model contains"),
                h("input", { type: "text", value: rule.contains || "", "aria-label": `${name} rule ${ruleIndex + 1} match`, onChange: (event) => updateRule(name, ruleIndex, { contains: event.target.value }), style: { ...inputStyle, flex: 1, minWidth: 140 } }),
                h("span", { style: muted }, "use"),
                h("input", { type: "text", value: rule.target || "", "aria-label": `${name} rule ${ruleIndex + 1} target`, onChange: (event) => updateRule(name, ruleIndex, { target: event.target.value }), style: { ...inputStyle, flex: 1, minWidth: 160 } }),
                h("button", { type: "button", style: smallButton, onClick: () => removeRule(name, ruleIndex) }, "Remove")
              )
            ),
            h("div", null, h("button", { type: "button", style: smallButton, onClick: () => addRule(name) }, "+ Add match rule"))
          );
        })
      )
    ),
    h("details", { style: box, open: (settings.customProviders || []).length > 0 },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, `Custom providers (${(settings.customProviders || []).length})`),
      h("div", { style: { ...muted, marginTop: 6 } }, "Add any OpenAI-compatible chat completions endpoint. Keys are never stored here: set the named env variable in gateway.env and restart the gateway."),
      h("div", { style: { display: "grid", gap: 8, marginTop: 10 } },
        ...(settings.customProviders || []).map((entry) =>
          h("div", { key: entry.name, style: { ...box, display: "grid", gap: 8, background: "var(--background, transparent)" } },
            h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" } },
              h("strong", { style: { fontSize: 13 } }, entry.name),
              h("button", { type: "button", style: { ...smallButton, color: "var(--destructive, #b91c1c)", borderColor: "var(--destructive, #b91c1c)" }, onClick: () => removeCustomProvider(entry.name) }, "Remove")
            ),
            h("label", { style: { display: "grid", gap: 3, fontSize: 12 } },
              "Chat completions URL",
              h("input", { type: "url", value: entry.chatCompletionsUrl || "", onChange: (event) => updateCustomProvider(entry.name, { chatCompletionsUrl: event.target.value }), style: inputStyle })
            ),
            h("label", { style: { display: "grid", gap: 3, fontSize: 12 } },
              "API key env variable",
              h("input", { type: "text", value: entry.apiKeyEnv || "", onChange: (event) => updateCustomProvider(entry.name, { apiKeyEnv: event.target.value.toUpperCase() }), style: { ...inputStyle, maxWidth: 280 } })
            ),
            h("span", { style: muted }, `Set ${entry.apiKeyEnv || "the env variable"} in gateway.env, restart the service, then enable and map models here.`)
          )
        ),
        h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", paddingTop: 4 } },
          h("select", { value: presetKey, onChange: (event) => setPresetKey(event.target.value), "aria-label": "Provider preset", style: { ...inputStyle, maxWidth: 260 } },
            ...Object.entries(PROVIDER_PRESETS).map(([key, preset]) => h("option", { key, value: key }, preset.label))
          ),
          h("button", { type: "button", style: buttonStyle, onClick: addCustomProvider }, "+ Add provider")
        )
      )
    ),
    h("details", { style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, "Runtime & logging"),
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10, marginTop: 10 } },
        h("label", { style: { display: "grid", gap: 3, fontSize: 12 } },
          "Upstream request timeout (seconds)",
          h("input", {
            type: "number", min: 1, max: 600,
            value: Math.max(1, Math.round(Number(settings.upstreamTimeoutMs || 180000) / 1000)),
            onChange: (event) => update({ ...settings, upstreamTimeoutMs: Math.max(1000, Number(event.target.value) * 1000) }),
            style: inputStyle,
          }),
          h("span", { style: muted }, "Abort a provider request after this many seconds and try the next provider.")
        ),
        h("label", { style: { display: "grid", gap: 3, fontSize: 12 } },
          "Gateway log path",
          h("input", {
            type: "text",
            value: settings.logPath || "",
            onChange: (event) => update({ ...settings, logPath: event.target.value }),
            style: inputStyle,
          }),
          h("span", { style: muted }, "Gateway event log written by the server and read by this plugin.")
        )
      )
    ),
    h("details", { style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, "Cooldown durations"),
      h("div", { style: { ...muted, marginTop: 6 } }, "How long a provider is skipped after each kind of failure. Set 0 to disable skipping for that failure type."),
      h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10, marginTop: 10 } },
        ...COOLDOWN_FIELDS.map(([key, label, hint]) =>
          h("label", { key, style: { display: "grid", gap: 3, fontSize: 12 } },
            h("span", null, label),
            h("input", {
              type: "number", min: 0, max: 86400,
              value: settings.cooldownSeconds?.[key] ?? "",
              onChange: (event) => update({ ...settings, cooldownSeconds: { ...settings.cooldownSeconds, [key]: Number(event.target.value) } }),
              style: inputStyle,
            }),
            h("span", { style: muted }, hint)
          )
        )
      )
    ),
    h("details", { style: box },
      h("summary", { style: { cursor: "pointer", fontWeight: 600, fontSize: 13 } }, "Reset gateway usage counters"),
      h("div", { style: { ...muted, marginTop: 6 } }, "Resets the gateway's own request/token/spend counters so traffic can continue. It does not change provider billing or limits."),
      h("div", { style: { display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 } },
        h("button", { type: "button", style: smallButton, disabled: busy === "reset:day", onClick: () => onResetBudget("day") }, "Reset today"),
        h("button", { type: "button", style: smallButton, disabled: busy === "reset:month", onClick: () => onResetBudget("month") }, "Reset this month"),
        h("button", { type: "button", style: { ...smallButton, color: "var(--destructive, #b91c1c)", borderColor: "var(--destructive, #b91c1c)" }, disabled: busy === "reset:all", onClick: () => onResetBudget("all") }, "Reset all counters")
      )
    ),
    h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
      h("button", { type: "button", style: buttonStyle, disabled: busy === "save" || !dirty, onClick: onSave }, busy === "save" ? "Saving…" : "Save provider setup"),
      h("button", { type: "button", style: buttonStyle, disabled: busy === "save" || !dirty, onClick: () => { setStatus(null); setForm(cleanSettingsDraft(data.settings)); } }, "Reset"),
      status ? h("span", { style: { ...muted, color: /fail|error|could not/i.test(status) ? "var(--destructive, #b91c1c)" : "var(--muted-foreground, #666)" } }, status) : null
    )
  );
}

function PoolPanel({ companyId }) {
  const [pools, setPools] = useState([]);
  const [connections, setConnections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!companyId) return;
    setLoading(true);
    Promise.all([
      fetch(`/api/companies/${companyId}/ai-connection-pools`, { credentials: "same-origin" }).then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error?.message || body?.error || `HTTP ${res.status}`);
        return body;
      }),
      fetch(`/api/companies/${companyId}/ai-connections`, { credentials: "same-origin" }).then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) return { connections: [] };
        return body;
      }).catch(() => ({ connections: [] })),
    ])
      .then(([poolBody, connectionBody]) => {
        if (cancelled) return;
        setPools(Array.isArray(poolBody) ? poolBody : poolBody?.pools || []);
        setConnections(connectionBody?.connections || []);
        setError(null);
      })
      .catch((err) => { if (!cancelled) setError(err?.message || String(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [companyId, reloadKey]);

  function connectionName(member) {
    const found = connections.find((connection) => connection.id === member.binding?.connectionId);
    return found?.name || member.binding?.provider || "Unknown connection";
  }

  return h("div", { style: { ...box, display: "grid", gap: 10, background: "var(--card, transparent)" } },
    h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" } },
      h("div", null,
        h("strong", null, "AI connection pools"),
        h("div", { style: muted }, "Read-only pool status from Paperclip. Edit pools in the installed AI connection router plugin settings.")
      ),
      h("button", { type: "button", style: smallButton, onClick: () => setReloadKey((value) => value + 1), disabled: loading }, loading ? "Loading…" : "Reload")
    ),
    error ? h("span", { style: { color: "var(--destructive, #b91c1c)", fontSize: 12 } }, `Pools unavailable: ${error}`) : null,
    !loading && !error && pools.length === 0 ? h("span", { style: muted }, "No AI connection pools configured.") : null,
    ...pools.map((pool) =>
      h("div", { key: pool.id, style: { display: "grid", gap: 6, paddingTop: 8, borderTop: "1px solid var(--border, #e4e4e7)" } },
        h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
          h("strong", null, pool.name || pool.id),
          h("span", { style: { ...badge, color: pool.enabled === false ? "var(--muted-foreground, #666)" : "var(--green-11, #15803d)" } }, pool.enabled === false ? "Disabled" : "Enabled"),
          h("span", { style: muted }, `${pool.mode === "usage_aware" ? "Usage-aware" : pool.mode === "round_robin" ? "Round robin" : pool.mode || "ordered"}${pool.thresholdPercent ? ` · threshold ${pool.thresholdPercent}%` : ""}`)
        ),
        ...(pool.members || []).map((member, index) =>
          h("div", { key: member.id || index, style: { display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", fontSize: 12 } },
            h("span", { style: badge }, `Priority ${index + 1}`),
            h("strong", null, connectionName(member)),
            h("span", { style: muted }, `${member.binding?.method || "?"} · ${member.binding?.mode || "?"} · ${member.profile?.provider || "?"}${member.profile?.acpxAgent ? `/${member.profile.acpxAgent}` : ""} · ${member.profile?.model || "?"}`)
          )
        )
      )
    )
  );
}

function originalAgentDraft(agent) {
  return {
    maxDailyRuns: agent.runtimeConfig?.heartbeat?.maxDailyRuns ?? 0,
    maxDailyCostCents: agent.runtimeConfig?.heartbeat?.maxDailyCostCents ?? 0,
  };
}

function AgentCapsPanel({ companyId }) {
  const [agents, setAgents] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [messages, setMessages] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [query, setQuery] = useState("");
  const [bulkStatus, setBulkStatus] = useState(null);

  async function loadAgents() {
    if (!companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/companies/${companyId}/agents`, { credentials: "same-origin" });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.error || `HTTP ${res.status}`);
      setAgents(Array.isArray(body) ? body : []);
      setError(null);
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAgents();
  }, [companyId]);

  function getDraft(agent) {
    return drafts[agent.id] || originalAgentDraft(agent);
  }

  function setDraft(agent, key, value) {
    setDrafts((prev) => ({ ...prev, [agent.id]: { ...getDraft(agent), [key]: Number(value) } }));
  }

  function isDirty(agent) {
    if (!drafts[agent.id]) return false;
    const draft = getDraft(agent);
    const original = originalAgentDraft(agent);
    return Number(draft.maxDailyRuns) !== Number(original.maxDailyRuns) || Number(draft.maxDailyCostCents) !== Number(original.maxDailyCostCents);
  }

  async function saveAgent(agent, overrideDraft) {
    const draft = overrideDraft || getDraft(agent);
    setMessages((prev) => ({ ...prev, [agent.id]: "Saving…" }));
    try {
      const runtimeConfig = {
        ...(agent.runtimeConfig || {}),
        heartbeat: {
          ...(agent.runtimeConfig?.heartbeat || {}),
          maxDailyRuns: Number(draft.maxDailyRuns),
          maxDailyCostCents: Number(draft.maxDailyCostCents),
        },
      };
      const res = await fetch(`/api/agents/${agent.id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runtimeConfig }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error?.message || body?.error || `HTTP ${res.status}`);
      setAgents((prev) => prev.map((item) => (item.id === agent.id ? body : item)));
      setDrafts((prev) => { const next = { ...prev }; delete next[agent.id]; return next; });
      setMessages((prev) => ({ ...prev, [agent.id]: "Saved" }));
      return true;
    } catch (err) {
      setMessages((prev) => ({ ...prev, [agent.id]: err?.message || "Save failed" }));
      return false;
    }
  }

  async function saveAll() {
    const dirtyAgents = agents.filter(isDirty);
    if (dirtyAgents.length === 0) return;
    setBulkStatus(`Saving ${dirtyAgents.length}…`);
    let saved = 0;
    for (const agent of dirtyAgents) {
      if (await saveAgent(agent, getDraft(agent))) saved += 1;
    }
    setBulkStatus(saved === dirtyAgents.length ? `Saved ${saved} agent${saved === 1 ? "" : "s"}` : `Saved ${saved}/${dirtyAgents.length}`);
  }

  const sortedAgents = agents.slice().sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  const filteredAgents = sortedAgents.filter((agent) => !query || String(agent.name || "").toLowerCase().includes(query.toLowerCase()));
  const dirtyCount = agents.filter(isDirty).length;

  return h("div", { style: { ...box, display: "grid", gap: 10, background: "var(--card, transparent)" } },
    h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" } },
      h("div", null,
        h("strong", null, "Agent daily limits"),
        h("div", { style: muted }, "Not exposed in the normal agent settings UI. 0 means unlimited.")
      ),
      h("span", { style: muted }, dirtyCount > 0 ? `${dirtyCount} unsaved change${dirtyCount === 1 ? "" : "s"}` : "No unsaved changes")
    ),
    h("div", { style: { display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" } },
      h("input", {
        type: "search",
        value: query,
        onChange: (event) => setQuery(event.target.value),
        placeholder: "Filter agents…",
        "aria-label": "Filter agents",
        style: { ...inputStyle, maxWidth: 240 },
      }),
      h("button", { type: "button", style: smallButton, onClick: () => loadAgents(), disabled: loading }, loading ? "Loading…" : "Reload"),
      h("button", { type: "button", style: buttonStyle, onClick: saveAll, disabled: loading || dirtyCount === 0 }, `Save changed${dirtyCount ? ` (${dirtyCount})` : ""}`),
      bulkStatus ? h("span", { style: { ...muted, color: /fail|error|\//.test(bulkStatus) ? "var(--amber-11, #b45309)" : "var(--muted-foreground, #666)" } }, bulkStatus) : null
    ),
    error ? h("span", { style: { color: "var(--destructive, #b91c1c)", fontSize: 12 } }, `Agents unavailable: ${error}`) : null,
    h("div", { style: { overflowX: "auto" } },
      h("table", { style: { width: "100%", borderCollapse: "collapse", fontSize: 13 } },
        h("thead", null,
          h("tr", { style: { textAlign: "left", color: "var(--muted-foreground, #666)", fontSize: 12 } },
            h("th", { style: { padding: "6px 8px 6px 0", fontWeight: 600 } }, "Agent"),
            h("th", { style: { padding: "6px 8px", fontWeight: 600 } }, "Runs / day"),
            h("th", { style: { padding: "6px 8px", fontWeight: 600 } }, "Cost cap / day"),
            h("th", { style: { padding: "6px 0 6px 8px", fontWeight: 600 } }, "")
          )
        ),
        h("tbody", null,
          ...filteredAgents.map((agent) => {
            const draft = getDraft(agent);
            const ai = agent.runtimeConfig?.aiConnection;
            const aiSummary = ai?.mode === "router" ? `router pool ${String(ai.connectionId || "").slice(0, 8)}…` : ai ? `${ai.mode || ""} ${ai.provider || ""}`.trim() : "no AI binding";
            const provider = agent.adapterConfig?.provider || "—";
            const model = agent.adapterConfig?.model || "—";
            const dirty = isDirty(agent);
            const costHint = Number(draft.maxDailyCostCents) > 0 ? `$${(Number(draft.maxDailyCostCents) / 100).toFixed(2)}` : "unlimited";
            return h("tr", { key: agent.id, style: { borderTop: "1px solid var(--border, #e4e4e7)", verticalAlign: "top" } },
              h("td", { style: { padding: "8px 8px 8px 0" } },
                h("div", { style: { display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" } },
                  h("strong", null, agent.name),
                  dirty ? h("span", { style: { ...badge, color: "var(--amber-11, #b45309)", borderColor: "var(--amber-11, #b45309)" } }, "Unsaved") : null
                ),
                h("div", { style: muted }, `${agent.status} · ${agent.adapterType} · ${provider}/${model} · ${aiSummary}`),
                messages[agent.id] ? h("div", { style: { ...muted, color: /fail|error/i.test(messages[agent.id]) ? "var(--destructive, #b91c1c)" : "var(--muted-foreground, #666)" } }, messages[agent.id]) : null
              ),
              h("td", { style: { padding: "8px 8px", minWidth: 110 } },
                h("input", {
                  type: "number",
                  min: 0,
                  value: draft.maxDailyRuns,
                  "aria-label": `${agent.name} max daily runs`,
                  onChange: (event) => setDraft(agent, "maxDailyRuns", event.target.value),
                  style: { ...inputStyle, maxWidth: 110 },
                }),
                h("div", { style: muted }, Number(draft.maxDailyRuns) === 0 ? "unlimited" : "runs")
              ),
              h("td", { style: { padding: "8px 8px", minWidth: 130 } },
                h("input", {
                  type: "number",
                  min: 0,
                  value: draft.maxDailyCostCents,
                  "aria-label": `${agent.name} max daily cost cents`,
                  onChange: (event) => setDraft(agent, "maxDailyCostCents", event.target.value),
                  style: { ...inputStyle, maxWidth: 120 },
                }),
                h("div", { style: muted }, `cents · ${costHint}`)
              ),
              h("td", { style: { padding: "8px 0 8px 8px", whiteSpace: "nowrap" } },
                h("button", { type: "button", style: smallButton, disabled: !dirty, onClick: () => saveAgent(agent) }, "Save")
              )
            );
          })
        )
      )
    )
  );
}

export function GatewayBudgetWidget({ context }) {
  return h(GatewayCorePanel, { context, compact: true });
}

export function GatewaySettingsPage({ context }) {
  const companyId = context?.companyId ?? null;
  return h("div", { style: { display: "grid", gap: 16, colorScheme: "inherit", color: "var(--foreground, inherit)" } },
    h("div", { style: { display: "grid", gap: 4 } },
      h("h2", { style: { margin: 0, fontSize: 16 } }, "Gateway & AI failover"),
      h("span", { style: muted }, "Provider chain, gateway budgets, connection pools, recent failures, and agent daily caps.")
    ),
    h(GatewayProviderPanel, { context }),
    h("div", { style: box }, h(GatewayCorePanel, { context, compact: false, hideProviderChain: true })),
    h(PoolPanel, { companyId }),
    h(AgentCapsPanel, { companyId })
  );
}
