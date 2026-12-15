# Operations Client Health (Dynatrace app)

A Dynatrace AppEngine app that shows each client's operational health, built from
**OpenTelemetry metrics** in Grail, split by the `client` dimension.

## Screens

| Route | What it shows |
| --- | --- |
| `/` Customer health | Honeycomb: one hexagon per client (logo, traffic light, active-issue badge). Click one to open its issues. Strato's own `HoneycombChart` is shown below for comparison. |
| `/problems/<client>` | The client's issues from OpenTelemetry metrics, plus its Davis problems (each ID links to the problem card in the Problems app). |
| `/client?client=<client>` | Detail dashboard: health, ticket tiles, issues, HTTP-check application health, availability chart, hosts reporting, host memory table. |

The client, timeframe and Live/Demo mode are in the URL, so links can be shared.

## Where the data comes from (Live data)

Metrics from the OpenTelemetry host extension. Names live in `OTEL` in `ui/app/config/clients.ts`.

| Metric | Dimensions used | Used for |
| --- | --- | --- |
| `system.memory.utilization` | `client`, `lob`, `host.name` | Host memory issues, hosts reporting |
| `httpcheck.status` | `client`, `lob`, `host.name`, `http.url`, `http.status_code` | Failing HTTP checks, availability |

The DQL is in `ui/app/data/queries.ts`. Davis problems (`dt.davis.problems`, filtered by the client's entity tag)
feed the ticket tiles and the Davis table; they are separate from the OpenTelemetry health.

### Health rules

- **Red**: an active critical issue: an HTTP check with status ≥ 500, or a host with memory ≥ 95%
- **Amber**: an active warning: an HTTP check with status ≥ 400, or a host with memory ≥ 85%
- **Green**: nothing active
- **Grey (No data)**: a configured client with no OpenTelemetry metrics in the timeframe

An issue is *active* if it is still happening in the latest data bin; otherwise it shows as *recovered* and does not
affect the colour. Thresholds are in `OTEL`; the rules are in `summarise()` in `ui/app/data/otel.ts`.

Clients are discovered from the `client` values in the data, so new clients appear without any change. A client
named in `ui/app/config/clients.ts` also gets its logo, LOB names and description (matched by name).
Memory values up to 1.5 are treated as fractions (OpenTelemetry's 0–1) and shown as percentages.

## Logos and clients

- Put a logo in `ui/assets/logos/` and set `logo: "./assets/logos/tmo.svg"` on the client. Without one a monogram is shown.
- `Customer A`..`Customer L` are demo-only placeholders (`placeholder: true`), hidden in Live mode.

## Demo vs Live

The app opens in **Demo data** (generated, stable per client). Turn on **Live data** to run the DQL.
If a query fails, the error text is shown on the page.

## Commands

```bash
npm install
npm run start    # dev server against the environment in app.config.json
npm run build
npm run deploy   # installs the app; each deploy needs a new version in app.config.json
```

Pushing to `main` deploys through `.github/workflows/deploy.yml` (secrets `DT_APP_OAUTH_CLIENT_ID` and
`DT_APP_OAUTH_CLIENT_SECRET`).
