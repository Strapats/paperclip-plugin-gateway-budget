const manifest = {
  id: "gateway-budget-dashboard",
  apiVersion: 1,
  version: "0.3.0",
  displayName: "Gateway Budget & AI Status",
  description: "Shows local AI gateway health, failover chain, recent events, budget limits, and per-agent daily run/cost caps.",
  author: "Niclas Lindgren",
  categories: ["automation"],
  capabilities: ["ui.dashboardWidget.register", "plugin.state.read", "plugin.state.write"],
  entrypoints: { worker: "./lib/worker.js", ui: "./ui" },
  ui: {
    slots: [
      {
        type: "dashboardWidget",
        id: "gateway-budget",
        displayName: "Gateway Budget",
        exportName: "GatewayBudgetWidget",
        order: 50,
      },
      {
        type: "settingsPage",
        id: "gateway-settings",
        displayName: "Gateway & AI Failover",
        exportName: "GatewaySettingsPage",
      },
    ],
  },
};

export default manifest;
