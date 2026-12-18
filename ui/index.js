import * as React from "react";
import { usePluginData, usePluginAction } from "@paperclipai/plugin-sdk/ui";

const h = React.createElement;
const FIELD_LABELS = [
  ["dailyRequests", "Daily requests"],
  ["monthlyRequests", "Monthly requests"],
  ["dailyTokens", "Daily tokens"],
  ["monthlyTokens", "Monthly tokens"],
  ["openrouterDailyUsd", "OpenRouter daily USD"],
  ["openrouterMonthlyUsd", "OpenRouter monthly USD"],
];

export function GatewayBudgetWidget({ context }) {
  const { data, loading, error, refresh } = usePluginData("gatewayBudget", { companyId: context?.companyId ?? null });
  const save = usePluginAction("saveGatewayBudget");
  const [form, setForm] = React.useState(null);
  const [status, setStatus] = React.useState(null);

  React.useEffect(() => {
    if (data?.limits) setForm({ ...data.limits });
  }, [data]);

  if (loading && !data) return h("div", { style: { padding: 8 } }, "Loading gateway budget…");
  if (error && !data) return h("div", { style: { padding: 8, color: "#b91c1c" } }, "Gateway budget unavailable: " + error.message);
  if (!data) return h("div", { style: { padding: 8 } }, "No gateway budget data");

  const usage = data.usage || {};
  const limits = form || data.limits || {};

  function updateField(key, value) {
    setForm((prev) => ({ ...(prev || data.limits), [key]: Number(value) }));
  }

  async function onSave() {
    setStatus("Saving…");
    try {
      const result = await save({ limits: form || data.limits });
      if (result?.limits) setForm({ ...result.limits });
      if (typeof refresh === "function") refresh();
      setStatus("Saved");
    } catch (err) {
      setStatus(err?.message || "Save failed");
    }
  }

  return h("div", { style: { display: "grid", gap: 10, padding: 4 } },
    h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 } },
      h("strong", null, "Gateway budget"),
      h("span", { style: { fontSize: 12, color: "#666" } }, `${usage.dailyRequests ?? 0}/${limits.dailyRequests} requests today · ${usage.dailyTokens ?? 0}/${limits.dailyTokens} tokens today`)
    ),
    h("div", { style: { fontSize: 12, color: "#666" } },
      `Monthly: ${usage.monthlyRequests ?? 0}/${limits.monthlyRequests} requests · ${usage.monthlyTokens ?? 0}/${limits.monthlyTokens} tokens · OpenRouter $${Number(usage.openrouterMonthlyUsd ?? 0).toFixed(3)}/$${limits.openrouterMonthlyUsd}`
    ),
    h("div", { style: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8 } },
      ...FIELD_LABELS.map(([key, label]) =>
        h("label", { key, style: { display: "grid", gap: 2, fontSize: 12 } },
          label,
          h("input", {
            type: "number",
            min: 0,
            value: limits[key] ?? "",
            onChange: (event) => updateField(key, event.target.value),
            style: { padding: 4, border: "1px solid #ccc", borderRadius: 4 },
          })
        )
      )
    ),
    h("div", { style: { display: "flex", alignItems: "center", gap: 8 } },
      h("button", { type: "button", onClick: onSave, style: { padding: "6px 12px", borderRadius: 4, border: "1px solid #888", cursor: "pointer" } }, "Save limits"),
      status ? h("span", { style: { fontSize: 12, color: "#555" } }, status) : null
    )
  );
}
