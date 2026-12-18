# Paperclip Gateway Budget Plugin

Adds a **Gateway Budget** dashboard widget to Paperclip for an `openai-fallback-gateway` instance.

- Shows daily/monthly request, token and estimated cost usage + limits.
- Lets operators edit limits from the dashboard.
- Talks to the gateway through the plugin worker; the gateway token is never sent to the browser.

## Configuration

The plugin worker reads the gateway URL and token from:

- environment: `GATEWAY_BUDGET_URL` (default `http://127.0.0.1:8787`) and `GATEWAY_TOKEN`
- or config file: `~/.config/paperclip-gateway-budget.json` (or `GATEWAY_BUDGET_CONFIG` path)

```json
{
  "url": "http://127.0.0.1:8787",
  "token": "your-gateway-token"
}
```

The config file should be mode `0600`.

## Install

Install this folder as a local Paperclip plugin and enable it. A **Gateway Budget** widget appears on the company dashboard.

## License

MIT

## LLM / automation configuration

See [LLM_SETUP.md](LLM_SETUP.md) for machine-friendly API endpoints, payload examples, and rules. The plugin settings page also has a “Configure with an LLM” card that copies a ready-made prompt including current configuration.
