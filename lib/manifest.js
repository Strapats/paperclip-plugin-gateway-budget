const manifest = {
  id: "gateway-budget-dashboard",
  apiVersion: 1,
  version: "0.1.0",
  displayName: "Gateway Budget",
  description: "Shows OpenAI fallback gateway budget usage on the Paperclip dashboard and lets operators update limits.",
  author: "Niclas Lindgren",
  categories: ["automation"],
  capabilities: ["ui.dashboardWidget.register"],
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
    ],
  },
};

export default manifest;
