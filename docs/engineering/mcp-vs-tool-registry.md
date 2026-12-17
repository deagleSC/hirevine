# MCP vs in-process tool registry for hirevine agents

Last updated Dec 16, 2026. Source of truth: [Claude Doc](https://claude.ai/artifact/ScZGSSNmFmgXrYpUBTbJLh); this file is an exported copy.

## Recommendation

Build an in-process tool registry in `hirevine_ai` for the MVP, not an internal MCP server. Hirevine's agents are about ten mostly fixed-step LangGraph graphs that call three to five tools in total, all owned by one team and all in Python. An internal MCP server would add a thirteenth deployable and a second service-JWT check in front of APIs the tools already call, and it would buy nothing the registry can't do.

Latency is not the reason. Measured MCP overhead is 0.35 to 2 ms per call on one machine, which disappears next to a model turn. The reasons are operations (one more Vercel project with cold starts, when 12 deployables is already the top risk), a beta client library, and the fact that the hard parts of a future MCP server (per-user auth, redaction, scopes) are not what an internal server would build.

Hirevine will most likely need MCP later, but as an **external** server for managers' own AI assistants, not between its own agents. Greenhouse, Ashby and Workday all shipped MCP servers in 2026, and Claude's directory requires OAuth 2.0 for any server that acts on a user's account. So:

1. **Demo and MVP phases:** registry in `hirevine_ai`, with tool definitions written to MCP's shape (JSON Schema input, `title`, `readOnlyHint` or `destructiveHint`) and every call audited in the registry.
2. **Beyond MVP (Phase 12), when pilots ask:** the external `apps/mcp` server with OAuth, as PR 44 designs it, serving a curated, redacted subset of those same tool functions.
3. **Switch internal agents to MCP only if** a trigger in the last section fires, such as agents outside Python or tools owned by several teams.

## What the agents actually call

Hirevine’s AI work is mostly pipelines, not open-ended tool use. Of the ten graphs in the engineering design on `refactor/mvp`, only two reach outside their own service: `builder_agent` applies a patch through the listing service, and `interview_plan` gathers evidence from the screening and assessment internal APIs. The knowledge base (Phase 11, beyond MVP) adds one agentic tool, `search_company_knowledge`, used by five generation graphs.

| Fact from the design | What it means here |
| --- | --- |
| 12 FastAPI services, one Vercel Hobby project each | Every new deployable costs a project, CI and cold starts; the roadmap’s risk table already lists “12 deployables slow a small team” |
| Services talk over internal HTTP with short-lived service JWTs, 2 s timeout, one retry | Tools can already call the owning service’s API safely; that API is the ownership boundary |
| All graphs share `hirevine_ai` (model factory, injection scanner, quote verifier, budget check, Langfuse) | The registry has a natural home where cross-cutting checks already live |
| PR 43 and 44 already plan “one tool registry per graph” so retrieval is a config change | The registry is already the design; this doc tests that choice against an internal MCP server |
| The `interviewer` graph runs live inside LiveKit | Any extra hop on its tool path is felt in conversation turn-taking |

The external MCP server (Phase 12, beyond MVP) is a different thing: a server with OAuth 2.1 so managers can connect Claude, ChatGPT or Cursor. Dropping OAuth means dropping that phase; an internal server would not replace what it does.

## Internal MCP server vs in-process registry

The registry wins on every row that matters for the MVP; MCP wins only on cross-language and cross-team reuse, which Hirevine doesn’t have yet.

| Dimension | In-process registry in `hirevine_ai` | Internal MCP server (service JWT, `langchain.mcp`) |
| --- | --- | --- |
| Call path | Graph → tool function → owning service’s internal API (1 hop) | Graph → MCP server → owning service’s internal API (2 hops, 2 JWT checks) |
| Per-call overhead | Function call | About 0.35 to 2 ms on loopback, plus a network round trip and possible cold start on Vercel |
| Deployables | None added | A 13th Vercel project, its CI, alerts and on-call |
| Auth | Service JWT to the owning service, as today | Service JWT to the MCP server, then a second token or passthrough to the service; MCP’s spec forbids passing tokens through, so this is real design work |
| Type safety and tests | Pydantic in and out; unit tests call the function | JSON Schema over the wire; tests need a server or in-memory transport |
| Client library | Plain LangChain `@tool` / `StructuredTool` | MCP support moved from `langchain-mcp-adapters` into `langchain.mcp` (`MCPAdapter`), marked beta; opens a connection per tool call unless you hold the adapter open |
| Changing a tool | Redeploy the services whose graphs use it | Redeploy one server; graphs pick it up (tool-list TTL) |
| Audit and policy | One wrapper in the registry logs every call with workspace, actor and trace ID | One place in the server, same effect |
| Reuse by other languages or outside clients | None without more work | Any MCP client |
| Context cost of tool definitions | Same: a graph sees only its allowlist | Same, unless the graph loads the whole server’s catalog |

Two rows look like MCP advantages but aren’t decisive here. **Central audit** is just as central in a registry wrapper, because every graph imports `hirevine_ai`. **Change without redeploy** matters when tools change faster than services ship; with one team and path-based Vercel builds, a library change already redeploys only the services that import it.

## Evidence

The earlier answer holds up in direction, but two of its points were overstated: the network hop is cheap, and none of the big companies run internal MCP for the reasons a 12-service startup has.

### Benchmarks

MCP’s per-call cost is about a millisecond; its real costs are throughput, tool-definition tokens and operating another server.

| Measurement | Direct | MCP | Source |
| --- | --- | --- | --- |
| p50 latency per call, Node, localhost, 20,000 calls | 76 µs (REST) | 424 µs direct; 848 µs wrapping REST | [fabwaseem](https://fabwaseem.com/blog/mcp-vs-api) |
| Throughput, one process, 50 connections | 66,486 req/s | 4,595 req/s (about 14× lower) | [fabwaseem](https://fabwaseem.com/blog/mcp-vs-api) |
| p50 latency per call, Python, loopback, 500 calls | 0.89 ms (httpx) | 2.22 ms (Streamable HTTP) | [gyaanstack](https://dev.to/gyaanstack/utcp-vs-mcp-the-same-api-exposed-both-ways-with-measured-latency-48c4) |
| Connect and list tools | none | about 21 ms (HTTP); 400 to 600 ms (stdio subprocess) | [gyaanstack](https://dev.to/gyaanstack/utcp-vs-mcp-the-same-api-exposed-both-ways-with-measured-latency-48c4) |
| Real network, 3 runs, `initialize` + `tools/call` | 93 to 344 ms | 585 to 766 ms, of which `initialize` was 322 to 479 ms | [Quickchat](https://quickchat.ai/post/mcp-vs-http) |
| Tool definitions, 52 tools on 4 servers | n/a | about 9,400 tokens; 600 with Code Mode | [Cloudflare](https://blog.cloudflare.com/enterprise-mcp) |

What this means for Hirevine: if the client opens a fresh connection and handshakes on every call (the `langchain.mcp` default), the real-network numbers apply, not the loopback ones. On Vercel, a cold MCP project adds its own start-up on top. Neither is fatal for batch graphs, but both land on the live interviewer if it ever uses a tool.

### Who runs internal MCP, and why

Every published internal deployment is a company-wide platform where many teams own tools and many different clients consume them.

| Company | Scale | Why they built it | Source |
| --- | --- | --- | --- |
| Uber (Oct 2026) | 800+ MCP servers, 5,000+ tools, thousands of services | Stop teams building their own MCP plumbing; one place for discovery, tool-level authorization and PII redaction; tools auto-generated from Protobuf and Thrift IDLs | [Uber blog](https://www.uber.com/blog/designing-mcp-gateway/) |
| PayPal (Oct 2026) | About 200 servers, 3,318 tools, 3.6M tool calls a month, 12-person team | One route for employees, internal agents, Claude Desktop, ChatGPT and vendors, with caller identity and audit on every call | [PayPal blog](https://developer.paypal.com/community/blog/PayPal_MCP_Gateway) |
| Cloudflare (Apr 2026) | Used across product, sales, marketing and finance | SSO and device checks through Access, central logging and DLP in portals, detection of shadow MCP servers | [Cloudflare blog](https://blog.cloudflare.com/enterprise-mcp) |

The common driver is many clients the platform team doesn’t control (employees’ desktop assistants, vendors, coding agents), not one team’s agents calling one team’s tools. Uber’s post doesn’t describe audit logging, so the earlier answer’s “auth, audit and discovery” fits PayPal and Cloudflare better than Uber.

### Claims from the earlier answer, checked

| Claim | Verdict | Notes |
| --- | --- | --- |
| Writers say MCP isn’t needed when one team owns agents and tools | Holds | [Evil Martians](https://evilmartians.com/chronicles/most-mcp-servers-dont-need-to-exist-your-case-might-be-an-exception): a “single in-app agent under your control” needs direct API or function-calling tools; the main signal for MCP is “AI clients you do not control”. [The New Stack](https://thenewstack.io/when-is-mcp-actually-worth-it/) (Sept 2025) is broader: MCP is overkill for deterministic automation and controlled environments |
| MCP only adds a network hop for your own agents | Partly | The hop is about 1 ms on loopback; the costs that matter are the extra deployable, cold starts, per-call handshakes and a second auth step |
| Uber, PayPal, Cloudflare use internal MCP for auth, audit, discovery across hundreds of tools | Mostly | Scale confirmed; Uber’s post covers auth and discovery but not audit |
| FastMCP can expose the same functions later with little extra work | Holds for transport only | [FastMCP](https://gofastmcp.com/integrations/fastapi.md) can wrap plain functions or a FastAPI app, but recommends curated tools and using auto-conversion “for bootstrapping and prototyping”. The external server also needs OAuth, redaction and scopes, which no wrapper gives you |
| Switch when compliance requires one place to audit every tool call | Weak | No rule found that requires MCP. The EU AI Act’s Article 12 asks for automatic event logging with no protocol named, and Annex III high-risk duties now start 2 Dec 2027 ([IAPP](https://iapp.org/news/a/the-eu-ai-act-deadline-moved-the-record-keeping-obligation-did-not)). A registry wrapper meets it |

## Where Hirevine will need MCP

One need is strong and likely within a year: an external MCP server for managers’ own assistants. The rest are either better served by REST and webhooks or don’t need MCP at all.

| Use | Need MCP? | Direction | Why | Roadmap stage |
| --- | --- | --- | --- | --- |
| Managers use Hirevine from Claude, ChatGPT or Cursor | **Yes, likely** | Hirevine as server | ATS vendors moved here in 2026: Greenhouse’s MCP server (May, beta, read and write, OAuth), Ashby’s (June, in Claude’s directory, can change stages) and Workday’s Agent-Ready Tools (Oct, 275 read and 54 write tools) ([Ruzora](https://www.ruzora.com/blog/greenhouse-mcp-server), [The New Stack](https://thenewstack.io/workday-headless-mcp-agents/)). Claude’s directory requires a remote HTTPS server, OAuth 2.0 for user data, and `title` plus read-only or destructive hints on every tool ([Claude docs](https://claude.com/docs/connectors/building/submission.md)) | Beyond MVP: Phase 12, when pilots ask |
| Customer-built agents (an enterprise’s own HR agent, Workday’s Agent Harness) | Maybe | Hirevine as server | Workday now runs partner and customer LangChain agents on its harness and lets outside agents call its MCP server with the user’s own credentials; enterprises may expect the same from Hirevine | Beyond MVP: scale and expand |
| ATS sync (Greenhouse, Lever, Workday, Naukri, LinkedIn) | No | Hirevine as client | Sync needs webhooks within seconds, write-back of stages and notes, and field mapping per customer ([Ampersand](https://www.ampersand.ai/blog/best-ats-integration-platforms-for-ai-recruiting-tools)). ATS MCP servers are per-user and built for assistants, not vendor-to-vendor sync; use REST or a unified API | Beyond MVP: depth and teams |
| Knowledge base: Hirevine’s own graphs retrieving | No | Internal | `search_company_knowledge` is one registry tool calling the knowledge service’s internal search API | Beyond MVP: depth and teams |
| Knowledge base: managers’ assistants reading company policies | Yes, as one more tool | Hirevine as server | A read tool on the external server, with the same workspace scoping as the app | After the external server ships |
| Knowledge base: importing from a customer’s Drive, Notion or Confluence | No | Hirevine as client | A synced, indexed copy beats live MCP calls for search with access control lists ([The New Stack](https://thenewstack.io/when-is-mcp-actually-worth-it/)); use their sync APIs | Beyond MVP: depth and teams |
| Compliance audit (DPDP, EU AI Act, NYC bias audits) | No | Internal | Rules ask for automatic event logs and retention, not a protocol. Log every tool and model call in `hirevine_ai` with workspace, actor, inputs hash and trace ID | Beyond MVP: monetise (DPDP), scale and expand (EU, from 2 Dec 2027) |
| Live voice interviewer | No | Internal | Turn-taking is latency-bound; keep any tool in-process | Demo phase |
| Agents in another language or framework | Only if it happens | Internal | The one case where an internal MCP server pays for itself in a small team | Not planned |

The external server is also where an internal MCP server would least help. Its tools are a different shape from the internal ones: redacted candidate labels instead of names, per-user scopes, draft-only writes, deep links back to the app. The shared part is the tool functions and their schemas, which the registry already holds.

## Registry design and the path to MCP

Write each tool once, in the shape MCP expects, so the external server later is a thin, curated layer over the same functions.


```
Demo and MVP phases                          Beyond MVP (Phase 12)
LangGraph graphs ─▶ tool registry ─▶ tool functions ◀─ apps/mcp (OAuth, curated, redacted)
                    (audit, schemas)                     ◀─ managers' AI assistants
```

*One set of tool functions serves the graphs now and the MCP server later.*

The graphs call tool functions in process; each function calls the owning service’s internal API, so no service’s data leaves its owner. The dashed path is the external server PR 44 designs, added when pilots ask for it.

**What the registry holds (demo and MVP phases):**

- **Tools as typed async functions** with a Pydantic input and output model, a `title`, a description, and `read_only` or `destructive` flags. These map one to one onto MCP’s JSON Schema and tool annotations.
- **No database access in tools.** Each tool calls its owning service’s internal API through the generated client and a service JWT. The owning service ships the tool’s client wrapper, so a schema change and its tool change land together.
- **One allowlist per graph** in config, as PR 43 already plans, so a graph sees only its two or three tools and a new retrieval tool is a config change.
- **One wrapper around every call:** workspace check against the graph’s state, audit event (tool, inputs hash, workspace, actor, trace ID, outcome), Langfuse span, budget check, timeout and retry, and marking of candidate text as untrusted before it reaches the model.
- **Evals and contract tests** call tools as plain functions, with no server running.

**When the external server comes:** `apps/mcp` registers a curated subset of the same functions with FastMCP, behind OAuth and a redaction layer, as PR 44 designs. The functions don’t change; the server adds auth, scopes, redaction and deep links.

**Switch internal agents to MCP if any of these becomes true:**

- An agent outside Python and LangGraph needs Hirevine’s tools, such as a TypeScript agent in a Vite app or a customer’s agent framework.
- Tools are owned by several teams and the catalog grows past roughly 30 to 50 tools, so discovery and ownership need a registry service.
- Tools must change faster than the services that use them can redeploy.
- The external server exists and running a second, internal copy of the same tools costs more than pointing internal agents at one shared server.

## Sources

- Hirevine: [roadmap and fresh-repo evaluation](../product/hirevine-roadmap.md); engineering design on `refactor/mvp`; [PR 44](https://github.com/deagleSC/hirevine/pull/44) (MCP server and tool registry decision log)
- [Evil Martians: Most MCP servers don’t need to exist](https://evilmartians.com/chronicles/most-mcp-servers-dont-need-to-exist-your-case-might-be-an-exception)
- [The New Stack: When is MCP actually worth it?](https://thenewstack.io/when-is-mcp-actually-worth-it/) (Sept 2025)
- [Uber: Designing MCP Gateway](https://www.uber.com/blog/designing-mcp-gateway/) (Oct 2026)
- [PayPal: MCP Gateway](https://developer.paypal.com/community/blog/PayPal_MCP_Gateway) (Oct 2026)
- [Cloudflare: enterprise MCP reference architecture](https://blog.cloudflare.com/enterprise-mcp) (Apr 2026)
- [MCP vs API, benchmarked](https://fabwaseem.com/blog/mcp-vs-api); [UTCP vs MCP with measured latency](https://dev.to/gyaanstack/utcp-vs-mcp-the-same-api-exposed-both-ways-with-measured-latency-48c4); [Quickchat: MCP vs direct HTTP](https://quickchat.ai/post/mcp-vs-http)
- [LangChain: MCP in LangChain, stateless protocol](https://www.langchain.com/blog/mcp-in-langchain-stateless-protocol-elicitation-and-more); [LangChain MCP connections docs](https://docs.langchain.com/oss/python/langchain/mcp/connections.md)
- [MCP spec 2026-07-28: authorization security considerations](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/security-considerations.md)
- [FastMCP: FastAPI integration](https://gofastmcp.com/integrations/fastapi.md)
- [Claude docs: submit a connector to the directory](https://claude.com/docs/connectors/building/submission.md)
- [Ruzora: Greenhouse and Ashby MCP servers](https://www.ruzora.com/blog/greenhouse-mcp-server); [The New Stack: Workday headless MCP agents](https://thenewstack.io/workday-headless-mcp-agents/) (Oct 2026)
- [Ampersand: ATS integration platforms for AI recruiting tools](https://www.ampersand.ai/blog/best-ats-integration-platforms-for-ai-recruiting-tools) (vendor post)
- [IAPP: the EU AI Act deadline moved, the record-keeping obligation did not](https://iapp.org/news/a/the-eu-ai-act-deadline-moved-the-record-keeping-obligation-did-not) (Dec 2026)
