# Operations Client Health (Dynatrace app)

A Dynatrace AppEngine app that shows each client's operational health, built from
**OpenTelemetry metrics** in Grail, split by the `client` dimension.

## Screens

| Route | What it shows |
| --- | --- |
| `/` Customer health | Honeycomb: one hexagon per client (logo, traffic light, active-issue badge). Click one to open its details. |
| `/client?client=<client>` | Client details: health and incident tiles, active incidents by service line, issues, HTTP-check application health, availability chart, connected PCs, ping results by destination and site, and the trace route from one PC to one destination with the latency of every hop. |
| `/problems/<client>` | The client's issues from OpenTelemetry metrics, plus its Davis problems (each ID links to the problem card in the Problems app). `general` shows all clients; `?service=network` shows only active network problems. |

`/traceroute` redirects to `/client`.

The client, timeframe and filters are in the URL, so links can be shared.

On the client details page, the line of business, region and site apply to the whole page except the service lines.
The Prime PC and General PC filters apply only to application health, availability, pings and the network path, so a healthy
PC can't hide a client's problems. The page starts on the first connected Prime PC, or on all PCs if the client has
none. A PC is Prime when its line of business ends in `_Prime` (`OTEL.primeLob`); every other PC is General.

A PC's site is the code its name starts with, such as `GDL02` (`OTEL.siteCode`); PCs without one are listed under
"Other". A site's region comes from the names and `Site` tags of the network devices there, such as `APAC-CUB02`
(`OTEL.regions`). Sites without network devices, such as the `WAH` ones, get theirs from `OTEL.siteRegions`. PCs at
any other site are listed under "Unknown".

A PC is connected if it reported in the last 2 hours (`OTEL.connectedHours`), out of the PCs seen in the last 24 hours
(`OTEL.knownPcHours`). This does not change with the selected timeframe. PCs report about once an hour, so one that
goes offline can take up to 2 hours to show.

## Where the data comes from

Metrics from the OpenTelemetry host extension. Names live in `OTEL` in `ui/app/config/clients.ts`.

| Metric | Dimensions used | Used for |
| --- | --- | --- |
| `system.memory.utilization` | `client`, `lob`, `host.name` | Host memory issues, hosts reporting |
| `httpcheck.status` | `client`, `lob`, `host.name`, `http.url`, `http.status_code` | Failing HTTP checks, availability |
| `ping.loss.ratio`, `ping.rtt.avg` | `client`, `lob`, `host.name`, `net.peer.name`, `net.peer.ip` | Ping results of the last 2 hours (`PING.hours`); they do not affect health. Ping loss over the timeframe, and when a site lost a destination (`DROP`). Also the name and IP address of each trace route's destination; names of IPs that no ping names are in `KNOWN_NAMES` |
| `traceroute.hop.latency` | `client`, `host.name`, `server.address`, `traceroute.trigger`, `traceroute.hop.index`, `traceroute.hop.address` | Trace routes |

The region of each site comes from the network device entities (`dt.entity.network:device`).

The DQL is in `ui/app/data/queries.ts`. The ticket tiles are calculated from the OpenTelemetry metrics. Davis
problems (`dt.davis.problems`, matched by the `Client` entity tag) feed the problems screen and the service lines.

### Service lines

Only Network has data. It counts active Davis problems that affect an entity type listed in `NETWORK_ENTITY_TYPES`
in `ui/app/config/clients.ts`. The other six are placeholders
in `SERVICE_LINES`: each needs its own count and problem list before it is marked `active`.

### Health rules

- **Red**: an active critical issue: an HTTP check with status ≥ 500, or a host with memory ≥ 95%
- **Amber**: an active warning: an HTTP check with status ≥ 400, a URL that is checked but gives no PC a response, or a host with memory ≥ 85%
- **Green**: nothing active
- **Grey (No data)**: a configured client with no OpenTelemetry metrics in the timeframe

A failing HTTP check is *active* while at least one PC got that error the last time the URL answered it (within the
last 24 hours). High memory is active if it is in the host's latest data. A URL gives no response while no PC got an
answer in its latest check, within the last 6 hours (`OTEL.checkHours`). Otherwise the issue shows as *recovered* and
does not affect the colour. Thresholds are in `OTEL`; the rules are in `summarise()` in `ui/app/data/otel.ts`.

Clients are discovered from the `client` values in the data, so new clients appear without any change. A client
named in `ui/app/config/clients.ts` also gets its full name (`displayName`), logo and description. It is
matched by the leading words of the value, so `TMO` and `TMO-Care` share a tile. `name` is the data key: leave it as is.
Memory values up to 1.5 are treated as fractions (OpenTelemetry's 0–1) and shown as percentages.

## Logos and clients

- Put a logo in `ui/assets/logos/` and set `logo: "./assets/logos/tmo.svg"` on the client. Without one a monogram is shown.

## Commands

```bash
npm install
npm run start    # dev server against the environment in app.config.json
npm run build
npm run deploy   # installs the app; each deploy needs a new version in app.config.json
```

Pushing to `main` deploys through `.github/workflows/deploy.yml` (secrets `DT_APP_OAUTH_CLIENT_ID` and
`DT_APP_OAUTH_CLIENT_SECRET`).
