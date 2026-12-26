# dsh-antigravity-acp

Independent DeepSeek Harness (DSH) plugin that uses Google's official
Antigravity ACP server as a model provider with **DSH-owned tools**.

> [!WARNING]
> **Antigravity Terms of Service notice.** Google's updated
> [Antigravity Terms of Service](https://antigravity.google/terms) allow running
> the **unmodified** Antigravity harness through supported interfaces such as ACP
> and MCP, and explicitly state that violations may suspend **only Antigravity
> access** (with an appeal path) with **no impact on your broader Google Account**.
>
> This plugin runs the unmodified official ACP server, uses only ACP v1 and MCP,
> touches no internal APIs or OAuth tokens, and does no account pooling. However,
> the same terms prohibit *"repurposing the Antigravity harness to act as a raw
> model proxy for an external agent loop or inference backend."* Because this
> plugin registers Antigravity as a DSH model provider driving DSH's external
> agent loop (and has not been formally reviewed by Google), automated flags or
> Antigravity access suspension remain possible. Review the
> [Antigravity Terms of Service](https://antigravity.google/terms) before
> installing or signing in.

The plugin downloads the official server, discovers models, selects Antigravity
for fresh chats and connects DSH's tools automatically. No manual binary
installation, configuration file or MCP setup is required. If sign-in is needed,
the server opens Google's browser login on your first message.

Version **0.3** adds a private MCP bridge. Antigravity requests a tool; DSH applies
its normal permissions, runs the tool and returns the real result. Files,
commands and installed extension tools use this same DSH execution path.

[Português](docs/README.pt-BR.md) · [Architecture](docs/architecture.md) ·
[Real verification](docs/agy-acp-probe.md) · [Research](docs/research.md)

## Install

Requires Node.js **>=22.19** (DSH **0.2.3-alpha.2+** itself requires Node.js
**^24.22.3** or **>=26.13.1**). Supports DSH **0.2.0-rc.2**, **0.2.1-alpha.1**,
**0.2.1-rc.2**, **0.2.1-rc.3**, **0.2.1-rc.5**, **0.2.2-rc.1**, **0.2.2-rc.2**,
**0.2.2-rc.3**, **0.2.2-rc.4**, **0.2.2-rc.5**, **0.2.3-alpha.2**,
**0.2.3-alpha.3**, **0.2.3-alpha.4**, **0.3.0-rc.1** through **0.3.0-rc.5**
and **0.4.0-rc.1**. Plugin **0.3.9** adds the DSH 0.3 and 0.4 release
candidates listed here and support for Cordis 4.3. No version exemption is
needed. The plugin uses the host's LLM and subprocess services.

When the server advertises a `thought_level` / `thinking_level` config option
(server **1.5.2+**), DSH's reasoning-effort selector is forwarded to it (mapping
`max` to `xhigh` when offered). On older servers whose model IDs carry tier
suffixes (such as `-low`), the model ID controls the thinking tier and the
separate selector stays a compatibility no-op.
Tested with Google's
server **1.5.2** on Windows x64; fake-server CI covers Windows, Linux and macOS.
Automatic downloads support all three operating systems on x64 and arm64.

In DSH's plugin manager, install using the repository URL:

https://github.com/dannndouglas/dsh-antigravity-acp

For a terminal installation:

```sh
dsh plugin --profile web add git+https://github.com/dannndouglas/dsh-antigravity-acp.git
```

Open the profile and send a message. After installing or updating in DSH Desktop,
fully quit DSH and reopen it: an open host can retain the previous plugin module
even when the installed package already shows the new version. To update when
there is no update button, remove the plugin and install the same repository URL
again, then fully quit and reopen DSH. No configuration changes are needed.
The package bundle mounts the provider and default model. Explicit saved
profile/session selections retain DSH's normal precedence. You can choose any
announced model in the ordinary model picker.

The built dist is committed so Git installation needs no compiler. The package
uses the host's llm and subprocess services without editing DSH core or a global
installation. Development checkout:

```sh
npm ci
npm run check
npm pack
dsh plugin --profile web add /absolute/path/to/dsh-antigravity-acp-0.3.9.tgz
```

## How tools work

```text
DSH primary provider → ACP v1 / stdio → official agy_acp_server → Google
                               ↑
                private loopback MCP bridge
                               ↓
                DSH permissions and tool execution
```

Tool schemas are exported automatically to the bridge. A validated MCP request
becomes an ordinary DSH tool-call block, using its original name and arguments.
The MCP request stays pending while the DSH agent loop executes it. A subsequent
DSH generation returns the matching tool result and resumes the **same** ACP
prompt. Parallel calls, sequential tool rounds, failures and permission denials
are supported. A denied action stays denied; no bypass is attempted by the plugin.

ACP's native tool notifications are never re-executed in DSH. Bridge calls are
identified by the official server's MCP metadata. Only permission to reach this
bridge is allowed, once per request; actual tool execution still belongs to DSH.
Native Antigravity tools outside the bridge cause cancellation and an explicit
error. YOLO mode, client filesystem and client terminal capabilities stay off.
The official executable is an agent, so these protocol guardrails **are not an
OS sandbox** and cannot undo a native action performed before its notification.

DSH remains the history authority. Independent turns start from DSH context.
Google's server silently cuts one ACP request after about 192 KB, from the end,
whether the prompt is one block, several blocks or embedded resources. The plugin
therefore quotes the current user request first and keeps each prompt under
`maxPromptBytes` (180,000 bytes): DSH tool schemas are not repeated (the MCP
bridge serves them), whole oldest rounds are omitted first, and only then the
largest remaining texts are shortened from the middle. Each model also declares
`contextWindow` (110,000 tokens) so DSH compaction summarizes older history
before that budget is reached; with DSH's default 65,536-token compaction
headroom this happens at about 44K estimated tokens.
Version 0.3.3 also lets requests without tools borrow a ready server process.
The first such request can claim the still-empty model-discovery session once,
avoiding redundant process startup and session creation. Later independent turns
receive fresh ACP sessions; tool turns always receive their own MCP bridge.
At most two completed processes stay ready for five minutes, then shut down.
Cancellation, errors and early stream termination discard the affected process.
This is automatic; no extra setup is required. Two real Flash Low samples per
version measured 18–21 seconds to first text in 0.3.2 versus 8.7–9.2 seconds in
the 0.3.3 candidate for the first request without tools after discovery. These
small samples are not a latency guarantee. Cold startup, fresh sessions, model
selection and Google's generation time can still take longer.
See the [timing record](docs/performance.md).

Only an unfinished tool round trip retains ACP state. Context/model/catalog
changes discard stale exchanges. Tool turns use separate managed processes,
allowing concurrent chats and provider calls from subagent tools. Cancellation
remains active while DSH is running a tool or awaiting approval.

## Automatic server and login

The complete, unmodified server archive is fetched directly from dl.google.com,
using pinned 1.5.2 URLs and SHA-256 checksums from the [official ACP Registry](https://github.com/agentclientprotocol/registry/blob/main/antigravity-acp/agent.json).
All sibling runtime files are preserved. The cache is under
`$DSH_HOME/cache/antigravity-acp`, or `~/.cache/dsh-antigravity-acp` outside DSH.
Complete caches are reused; incomplete/corrupt downloads retry automatically.
Downloads require ordinary HTTPS verification, reject redirects, verify the
pinned SHA-256 archive checksum and validate ZIP paths/types/sizes. Google
binaries are not bundled or redistributed. No postinstall script.

OAuth uses only the official server's advertised oauth-personal method. The
plugin never reads, copies or stores account credentials. Model discovery does
not open a login browser in the background. Model/backend networking belongs to
the official executable; the plugin uses no private Google model endpoints.

## Optional settings

Defaults need no changes. An advanced profile patch targets the existing row:

```yaml
- id: llm-antigravity-acp
  config:
    toolPolicy: bridge
    timeoutMs: 600000
    toolTimeoutMs: 900000
```

| Option                   | Default         | Meaning                                                                       |
| ------------------------ | --------------- | ----------------------------------------------------------------------------- |
| provider                 | antigravity-acp | DSH provider route                                                            |
| command                  | empty           | Existing server discovery, then automatic download                            |
| autoInstall              | true            | Provision Google's server when missing                                        |
| installTimeoutMs         | 180000          | Download/extraction deadline                                                  |
| args                     | []              | Extra argv; never interpreted as shell text                                   |
| auth                     | oauth-personal  | Official authentication method                                                |
| defaultModel             | empty           | Exact announced ID; empty uses server default                                 |
| models                   | []              | Additional IDs, validated before use                                          |
| toolPolicy               | bridge          | Automatic DSH MCP bridge; text-only omits tools; reject refuses tool schemas  |
| timeoutMs                | 600000          | Active model segment deadline, paused during tool execution                   |
| toolTimeoutMs            | 900000          | Deadline waiting for DSH tool results/approval                                |
| maxActiveToolSessions    | 16              | Bounded concurrent unfinished tool turns                                      |
| idleProcessTimeoutMs     | 300000          | Keep up to two completed server processes ready between turns                 |
| requestTimeoutMs         | 30000           | Protocol setup/config deadline                                                |
| authTimeoutMs            | 600000          | Official browser authorization deadline                                       |
| cancelGraceMs            | 1500            | Bound for sending ACP cancel                                                  |
| disposeGraceMs           | 3000            | Managed process EOF grace                                                     |
| maxSessionsPerProcess    | 100             | Recycle retained processes between ACP sessions                               |
| maxPromptBytes           | 180000          | UTF-8 budget for one ACP prompt (server cuts at ~192 KB); minimum 16384       |
| contextWindow            | 110000          | Context window declared to DSH so compaction runs before the budget is hit    |
| contextWindows           | {}              | Per-model contextWindow overrides, keyed by exact model ID                    |
| ignoreUnsupportedOptions | true            | Drop temperature/maxTokens/stop hints (compaction, titles) instead of failing |

Discovery order: command, AGY_ACP_BIN, PATH, known user directories, automatic
installation. Explicit overrides are authoritative; broken paths fail clearly.
Linux uses the Registry's uid launch flag. There is no account-selection UI.

Optional diagnostics: `dsh-antigravity-acp status`, `doctor`, `probe`, `login`,
`logout`. Status/doctor never initiate interactive login. Logout affects the
server's shared account state and is never run automatically. The standalone CLI
needs DSH's optional subprocess-local peer; plugin activation uses ctx.subprocess.

## Remaining protocol limits

- Text and reasoning stream. Binary image/audio input is not implemented. DSH
  must project attachments for this text route; non-text tool-result blocks are
  sent as JSON metadata, not dereferenced file bytes.
- System instructions are serialized into ACP's user prompt. The official
  agent's own system instructions remain; ACP is not a raw model API.
- ACP exposes no temperature, maxTokens or stop controls. DSH's own requests
  (compaction, titles) carry them as hints, so they are ignored by default; set
  `ignoreUnsupportedOptions: false` to fail with UNSUPPORTED_OPTION instead. The
  reasoning-effort selector is forwarded to the ACP `thought_level` option when
  advertised by the server (1.5.2+).
- usage_update measures context occupancy. Billable token counts are not
  invented. The declared context window reflects the request budget, not the
  model's own capacity; raising it delays DSH compaction and lets the budget
  omit older history instead.
- `server-default` is a stable route that follows `defaultModel` or the server's
  current model. Before the first login it is shown as **Sign in to Antigravity**;
  sending a message opens the official login. Other discovery failures are shown
  in DSH's model picker instead of a placeholder.
- No durable ACP resume. Restart/provider change reconstructs from saved DSH
  history. Partially streamed requests are never automatically replayed.
- Limits: 256 active tool definitions, 128 KiB per definition, 1 MiB MCP bodies,
  64 concurrent pending calls per turn. Unsupported schemas fail explicitly.

## Troubleshooting

### DSH Desktop and Windows

- **Compatibility warning.** Check the installed plugin version with
  `dsh plugin --profile desktop list`. After updating, fully quit and reopen
  Desktop. DSH reads `~/.dsh/profiles/desktop/compatibility.json` before
  loading plugins. If it reports invalid JSON after a Windows PowerShell 5.1
  edit, back up the file and save it as **UTF-8 without BOM**. Preserve other
  plugins' entries. This plugin needs no entry on the versions listed above.
- **Native tools.** If you set `command: agy`, remove `command` and `args`
  from the plugin config in `cordis.patch.yml`, clear any `AGY_ACP_BIN` override
  pointing to the CLI, and leave `autoInstall: true`. Restart Desktop and sign
  in on the first message. From a built checkout you can also run
  `node dist/cli.js login`. The standalone ACP server supports the DSH bridge.
  The plugin cancels native tool calls outside it.
- **Model switch fails with “compaction still above threshold”.** With 65,536
  tokens reserved, the default window leaves 44,464 tokens. For a long chat,
  set a larger window for the affected model in the existing
  `~/.dsh/profiles/desktop/cordis.patch.yml` entry. For example, the following
  setting applies only to `gemini-helium`.

```yaml
- id: llm-antigravity-acp
  config:
    contextWindows:
      gemini-helium: 1048576
```

Use `contextWindow: 1048576` directly under `config` to change the fallback
for all models. A larger window delays DSH compaction. The 180,000-byte ACP
prompt cap still applies, so older turns may be omitted before DSH summarizes
them. Restart Desktop after editing the profile.

### Error codes

| Code                           | Action                                                                     |
| ------------------------------ | -------------------------------------------------------------------------- |
| ACP_INSTALL_FAILED             | Check connectivity/free disk space and retry                               |
| ACP_AUTH_REQUIRED              | Complete the official browser authorization on first message               |
| ACP_INVALID_MODEL              | Choose an exact ID announced by doctor/model picker                        |
| ACP_MCP_UNSUPPORTED            | Use the supported official server with HTTP MCP capability                 |
| ACP_NATIVE_TOOLS_UNSUPPORTED   | Retry using only the DSH bridge tools; native agent activity was cancelled |
| ACP_TOOL_RESULTS_MISSING       | Retry from saved DSH history; a tool result was missing/duplicated         |
| ACP_TOOL_TIMEOUT               | Finish approval/execution within the deadline, or increase toolTimeoutMs   |
| ACP_TOOL_CATALOG_INVALID       | Correct the reported tool's JSON schema/name                               |
| ACP_SESSION_LIMIT              | Finish/cancel an existing turn or raise maxActiveToolSessions              |
| ACP_TIMEOUT / ACP_DISCONNECTED | Retry to reconnect; check server connectivity                              |
| ACP_TEARDOWN_FAILED            | Restart the profile; managed cleanup could not be verified                 |
| UNSUPPORTED_OPTION             | Project binary input, or remove sampling settings in strict option mode    |

Remote errors and stderr are drained without logging account/auth data. Local
MCP bearer tokens are ephemeral, never logged and unrelated to OAuth credentials.

## Verification

```sh
npm run check
npm run format:check
npm audit --omit=dev
npm pack --dry-run
node scripts/smoke-real.mjs
node scripts/smoke-tools-real.mjs
```

Real smokes are opt-in and consume account quota; they never run in CI. Fake
servers cover transport, installer, streaming, lifecycle and tool continuations.
The [verification record](docs/agy-acp-probe.md) distinguishes real installed DSH
checks from protocol tests. MIT; [third-party notices](THIRD_PARTY_NOTICES.md).
Independent community plugin, not affiliated with Google or DeepSeek.
