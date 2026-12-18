# LLM setup guide — Gateway Budget & AI Status

Plugin key: `gateway-budget-dashboard`

All endpoints use the Paperclip base URL (for example `http://127.0.0.1:3101`) and the normal board/API authorization.

## Read current state

```http
POST /api/plugins/gateway-budget-dashboard/data/gatewayStatus
Content-Type: application/json

{ "companyId": "<companyId>" }
```

```http
POST /api/plugins/gateway-budget-dashboard/data/gatewaySettings
Content-Type: application/json

{ "companyId": "<companyId>" }
```

```http
POST /api/plugins/gateway-budget-dashboard/data/llmGuide
Content-Type: application/json

{ "companyId": "<companyId>" }
```

Also useful:

- `GET /api/companies/<companyId>/agents` — current agent runtime configs and heartbeat caps.

## Write gateway connection (no env/config file needed)

```http
POST /api/plugins/gateway-budget-dashboard/actions/saveGatewayConnection
Content-Type: application/json

{
  "companyId": "<companyId>",
  "params": {
    "companyId": "<companyId>",
    "gatewayUrl": "http://127.0.0.1:8787",
    "gatewayToken": "<gateway bearer token>"
  }
}
```

Omitting `gatewayToken` keeps the existing saved token. Read current status with `POST /api/plugins/gateway-budget-dashboard/data/gatewayConnection`.

## Write settings

Actions use the Paperclip bridge envelope: `{ "companyId": "...", "params": { ... } }`.

### Save provider / advanced settings

```http
POST /api/plugins/gateway-budget-dashboard/actions/saveGatewaySettings
Content-Type: application/json

{
  "companyId": "<companyId>",
  "params": {
    "settings": {
      "providerOrder": ["opencode-go", "deepseek", "openrouter"],
      "disabledProviders": [],
      "cooldownSeconds": { "rateLimit": 60, "authError": 300, "serverError": 15, "networkError": 15 },
      "upstreamTimeoutMs": 180000,
      "logPath": "/absolute/path/to/gateway.log",
      "modelRules": {
        "deepseek": {
          "fallback": "deepseek-flash",
          "rules": [{ "contains": "pro", "target": "deepseek-v4-pro" }]
        }
      },
      "customProviders": []
    }
  }
}
```

`saveGatewaySettings` replaces the full settings object. Always read `gatewaySettings` first and send all fields back with only your changes.

Field rules:

- `providerOrder`: every existing provider exactly once; first = tried first.
- `disabledProviders`: provider names to skip.
- `cooldownSeconds`: `rateLimit`, `authError`, `serverError`, `networkError` in seconds (`0..86400`).
- `upstreamTimeoutMs`: `1000..600000`.
- `modelRules`: per provider `fallback` model plus ordered `contains` → `target` substring rules.
- `customProviders`: `[{ name, chatCompletionsUrl, apiKeyEnv }]`. API keys are never stored here; set the named env variable in `gateway.env` and restart the gateway.

### Save budget limits

```http
POST /api/plugins/gateway-budget-dashboard/actions/saveGatewayBudget
Content-Type: application/json

{
  "companyId": "<companyId>",
  "params": {
    "limits": {
      "dailyRequests": 750,
      "monthlyRequests": 10000,
      "dailyTokens": 15000000,
      "monthlyTokens": 150000000,
      "openrouterDailyUsd": 2,
      "openrouterMonthlyUsd": 15
    }
  }
}
```

### Cooldowns and counters

```http
POST /api/plugins/gateway-budget-dashboard/actions/clearGatewayCooldown
{ "companyId": "...", "params": { "provider": "deepseek" } }
```

Omit `provider` to clear all cooldowns.

```http
POST /api/plugins/gateway-budget-dashboard/actions/resetGatewayBudget
{ "companyId": "...", "params": { "scope": "day" } }
```

`scope` is `day`, `month`, or `all`. This resets gateway counters only, not provider billing.

### Agent daily limits

```http
PATCH /api/agents/<agentId>
Content-Type: application/json

{
  "runtimeConfig": {
    "...existing runtimeConfig fields preserved...": "keep them",
    "heartbeat": {
      "...existing heartbeat fields preserved...": "keep them",
      "maxDailyRuns": 120,
      "maxDailyCostCents": 400
    }
  }
}
```

Always preserve `runtimeConfig.aiConnection` and all other runtimeConfig fields.

## Safety checks after writing

Re-read `gatewayStatus` and `gatewaySettings`, confirm provider order/enabled state, budget limits, timeout, and at least one provider reports Ready.
