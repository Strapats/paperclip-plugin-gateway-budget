# Paperclip Gateway Budget Plugin

Adds a **Gateway Budget** dashboard widget to Paperclip for an `openai-fallback-gateway` instance.

- Shows daily/monthly request, token and estimated cost usage + limits.
- Lets operators edit limits from the dashboard.
- Talks to the gateway through the plugin worker; the gateway token is never sent to the browser.

## Configuration

No file editing is required. Open **Settings → System plugins → Gateway Budget & AI Status** in Paperclip and use the **Guided setup** wizard. The first step has **Gateway URL** and **Gateway token** fields; saving stores the connection in Paperclip plugin state for that company and the token is never exposed back to the browser.

For automation, environment variables still override the UI configuration:

- `GATEWAY_BUDGET_URL` (default `http://127.0.0.1:8787`)
- `GATEWAY_TOKEN`
- `GATEWAY_BUDGET_LOG` (optional)

Legacy config-file fallback: `~/.config/paperclip-gateway-budget.json` (or `GATEWAY_BUDGET_CONFIG` path), mode `0600`.

## Install

Install this folder as a local Paperclip plugin and enable it. A **Gateway Budget** widget appears on the company dashboard.

## License

MIT

## LLM / automation configuration

See [LLM_SETUP.md](LLM_SETUP.md) for machine-friendly API endpoints, payload examples, and rules. The plugin settings page also has a “Configure with an LLM” card that copies a ready-made prompt including current configuration.
