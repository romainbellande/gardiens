# Research: Model hosting and data terms (Neuralwatt)

Ticket: [#31 Model hosting and data terms before public launch](https://github.com/romainbellande/gardiens/issues/31), part of the [#3 MVP spec map](https://github.com/romainbellande/gardiens/issues/3).
Researched 2026-12-13 against Neuralwatt's own public site, legal pages, and developer docs only. No secondary sources. Terms, docs, and the model catalog change — re-check before relying on this for a public launch.

## Question

Gardiens' Game Master and Scribe run on `deepseek-v4.1-flash` via Neuralwatt's OpenAI-compatible API (decided in issue #9). Prompts sent include Written Actions (player-typed, untrusted), Lore markdown excerpts, character secrets (GM-only secrets exist), and completions are Narrations.

What do Neuralwatt's public primary sources say about:

1. hosting/inference region(s) and whether region is selectable/pinned;
2. retention/logging of prompts and completions, and whether retention can be reduced/opted out;
3. training use of customer data;
4. data-processing terms (DPA, sub-processors, certifications, GDPR stance, encryption);
5. provider-mandated safety checks or prohibited-use terms relevant to a fictional RPG Game Master generating violence/magic content;
6. availability of `deepseek-v4.1-flash` on Neuralwatt?

## Short answer

- **No-training and near-zero retention are Neuralwatt's stated baseline, even without any opt-out.** The Privacy Policy says prompts/completions are "not permanently stored" and gives a standalone "No Training on Your Data" section, and the docs describe the core inference path as zero-data-retention (ZDR): prompt/output text is not written to permanent database storage or gateway logs and is never used for training, even when Strict Mode is off ([Privacy Policy](https://neuralwatt.com/privacy); [Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- **Retention can be tightened further, account-wide, for free.** "Strict Mode" (portal: Account settings → Privacy → Strict mode, every plan) forces `store:false`, disables Responses conversation caching and the optional diagnostic capture, and suppresses per-session views. Even Strict Mode does not eliminate in-memory GPU KV/prefix caches ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- **The public API cannot pin a region today.** Regional routing is "currently disabled" — the `X-NW-Target-Region` header and region-filtered model discovery are not available ([Chat Completions docs](https://docs.neuralwatt.com/api/chat-completions#regional-routing); [Models docs](https://docs.neuralwatt.com/api/models#filter-by-region)). Inference servers sit in several US and EU grid regions ([Energy Methodology](https://docs.neuralwatt.com/energy-methodology#grid-zones-and-inference-servers)), and region-pinned ("Sovereign") inference is sold as an enterprise offering ([Cloud](https://neuralwatt.com/cloud)), not as a self-serve header.
- **A DPA exists but its text is not public.** The Strict Mode page cites the ZDR commitment in "DPA §2.3", the Startups page lists a DPA for Launch and an enterprise agreement + DPA for Scale ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode); [Startups](https://neuralwatt.com/startups)), but `neuralwatt.com/dpa` redirects to `portal.neuralwatt.com/dpa`, which returns 404 unauthenticated (checked 2026-12-13). The public footer links only Privacy Policy, Terms of Service, and Subprocessors ([home page](https://neuralwatt.com)).
- **No public claims were found for SOC 2 / ISO 27001, a GDPR/Article 28 stance, or specific encryption in transit/at rest.** The Privacy Policy says only "encryption, access controls, and regular security assessments", in general terms ([Privacy Policy](https://neuralwatt.com/privacy)). Those items need provider contact.
- **No provider content-moderation filter is documented.** The Terms of Service have a broad Acceptable Use clause (no illegal/harmful/malicious content, sole responsibility for submitted content, suspension at Neuralwatt's discretion) but nothing about fictional violence or magic, and the docs describe no moderation step — other than the Responses API shape anticipating a `content_filter` incomplete reason, which the docs never attribute to a Neuralwatt filter ([Terms of Service](https://neuralwatt.com/terms); [Responses](https://docs.neuralwatt.com/api/responses)).
- **`deepseek-v4.1-flash` is confirmed on Neuralwatt**: catalog listing, a detail page, and the live unauthenticated `GET /v1/models` (checked 2026-12-13) ([Models](https://neuralwatt.com/models); [DeepSeek V4.1 Flash](https://neuralwatt.com/models/deepseek-v4.1-flash)).

**Judgement:** nothing found publicly blocks invite-only MVP slicing/development, provided Strict Mode is enabled and the stateless Chat Completions endpoint is used (see below). Public launch is different: do not make player-facing privacy/EU-hosting promises until the DPA, region pinning, certifications, and encryption specifics are confirmed with the provider in writing. Those are "needs provider contact" items, not unknowns we can resolve from public pages.

---

## 1. Hosting / inference region(s)

### What the public sources say

- **Fleet spans US and EU grid regions.** The Energy Methodology page says "Our inference servers are located in multiple regions" and lists grid zones: `US-CAL-CISO` (California), `US-CAR-DUK` (Carolinas), `US-NW-BPAT` (Pacific Northwest), `FI-FI` (Finland), `DE` (Germany), and `FR` (France). Per-request responses can carry a `grid_id` identifying "the grid region the request was served in", when carbon reporting is enabled ([Energy Methodology](https://docs.neuralwatt.com/energy-methodology.md)).
- **Region is not selectable on the standard self-serve API.** "Regional routing is currently disabled. The `X-NW-Target-Region` header and region-filtered model discovery are not available" ([Chat Completions](https://docs.neuralwatt.com/api/chat-completions#regional-routing)). The Models docs say the same: "Region filtering is currently disabled. Use `GET /v1/models` without a `region` query parameter" ([Models](https://docs.neuralwatt.com/api/models#filter-by-region)).
- **Sub-processor locations are a mix of Global, EU, and US** (details in §4). GPU-capacity sub-processors include Nebius B.V. ("EU / Global") and Verda Cloud Oy ("Finland / EU"), alongside global providers ([Subprocessors](https://neuralwatt.com/subprocessors)). This tells us where capacity *can* run, not where any given request will run.
- **Pinned region exists, as an enterprise product.** The Cloud page sells "Sovereign — Inference that runs where your data has to stay: the country, region or facility you choose, under your controls", under "For enterprises", via contact-sales ([Cloud](https://neuralwatt.com/cloud)).
- **Transfers are disclosed only generically.** The Privacy Policy's International Data Transfers section says information "may be transferred to and maintained on computers located outside your state, province, country, or other governmental jurisdiction where the data protection laws may differ" ([Privacy Policy](https://neuralwatt.com/privacy)).

### Not confirmable from public sources — needs provider contact

- Which region(s) serve `deepseek-v4.1-flash` specifically, and whether that model's traffic can land in the EU at all on standard routing.
- Default routing geography for a standard account, and any routing-affinity (session pinning is to a *server* for cache warmth — see §2 — not a customer-chosen region).
- Whether EU-only processing is available without an enterprise/sovereign contract, and at what price/tier.
- Whether mid-request failover can move a request across regions (no public statement found).

**Implication for Gardiens:** on the standard API, assume a prompt may be processed in the US or the EU and cannot be pinned. Any "EU-hosted" promise to players would be false on public evidence today.

## 2. Retention / logging

### What Neuralwatt states

**Baseline (even without Strict Mode):**

- Privacy Policy, Inference Data: prompts and completions are "Processed transiently to deliver inference results but **not permanently stored**. Conversation context may be held in volatile memory for up to 24 hours to support multi-turn interactions and is automatically purged after the session expires." Token counts are kept for billing ([Privacy Policy](https://neuralwatt.com/privacy)).
- Privacy Policy, Data Retention: inference content is "Processed in real-time and not retained beyond short-lived operational caching (up to 24 hours for multi-turn sessions)"; billing/usage records (token counts, request metadata) are retained for the account duration plus any legally required period; analytics data up to 90 days; account info until deletion ([Privacy Policy](https://neuralwatt.com/privacy)).
- Docs, Strict Mode: "Neuralwatt's core inference request path uses zero data retention (ZDR): prompt and output text is not written to permanent database storage or gateway logs and is never used for training, even when Strict Mode is off" ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- Usage/Sessions surfaces are content-free by design: "Prompt text, completion text, tool-call arguments, tool results and system prompts are neither stored for this feature nor returned by it" ([Per-Request Usage API](https://docs.neuralwatt.com/api/usage-requests); [Sessions API](https://docs.neuralwatt.com/api/sessions)).
- Chat Completions and Anthropic Messages are stateless: they "never cache conversation history for chaining (in-memory GPU KV/prefix caches still apply)" ([Responses — Data retention](https://docs.neuralwatt.com/api/responses#data-retention)). This is the endpoint shape an OpenAI-compatible Gardiens client would most naturally use.

**Named exceptions / residual surfaces (all documented, none is permanent content storage):**

- **Responses API conversation cache.** `store` defaults to `true`, caching each turn's message list (prior context + input + output) in Redis with a 24-hour response-ID TTL, solely for `previous_response_id` chaining; shared history chunks persist while a live chain references them. `store:false` disables it per request ([Responses — Data retention](https://docs.neuralwatt.com/api/responses#data-retention)).
- **Optional diagnostic capture.** A separate output-corruption diagnostic flag — "off in production, 24-hour TTL when enabled" — can temporarily record *scrubbed* failure payloads for debugging ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- **GPU KV / prefix caches.** In-memory key-value tensors hold prompt state for serving (including across a conversation's requests); "capacity-evicted, and never used for training". Strict Mode explicitly does **not** remove these ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-strict-mode-does-not-cover)). The Subprocessors page describes the same layer as ephemeral operational caching (e.g. LMCache KV cache), auto-expired, "not retained as customer records" ([Subprocessors](https://neuralwatt.com/subprocessors)).
- **Engine-side cache-block hashes.** On serving recipes with locator plugins, the engine may emit short-lived cache-block hashes: in-memory TTL ≤ 10 hours, on-disk AOF horizon ≤ TTL + one rewrite interval (~20 hours), until per-request suppression ships ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-strict-mode-does-not-cover)).
- **Routing-affinity pins.** A content-derived session fingerprint may be pinned in gateway Redis for up to four hours to keep a conversation on the same backend; it is "not conversation text" and excluded from usage rows and logs ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-strict-mode-does-not-cover)).
- **Fleet runaway-loop detection.** Uses a message-digest session cache with 24-hour TTL; disabled for Strict requests ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-does-not-change)). Note for Gardiens: digests of player text exist in this system unless Strict is on — the digest is not the text, but it is content-derived.
- **Abuse/diagnostic telemetry "that carries no conversation content"** (request counts, token counts, latency, cost, error classes) continues under Strict Mode ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-strict-mode-does-not-cover)). Rate-limit docs also describe detecting abuse patterns (sustained traffic at trial caps, multiple trial accounts, automated loops, key rotation) on trial accounts ([Rate Limits](https://docs.neuralwatt.com/guides/rate-limits#abuse-protection-on-trial-accounts)) — again from counts/patterns, with no statement that prompt content is inspected for this.

### Reducing retention further — Strict Mode

- Account-wide opt-in: portal Account settings → Privacy → Strict mode, "available on every plan", off by default for self-serve accounts; auto-enabled and locked for startup-program accounts; provisioned for enterprise accounts with the ZDR commitment. Only the account owner can change it; effective within five minutes for new requests ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#turning-it-on-and-off)).
- Effects: `store` forced to `false`; `previous_response_id` chaining and cached-response retrieval/cancellation refused; diagnostic capture off; gateway locator publication skipped; per-session views suppressed (session fingerprints, prefix hashes, user agents, caller IDs blanked); hosted image tool `nw_look` refused; hosted web search disabled (it forwards queries outside the ZDR boundary); runaway-loop detection skipped. Requests carry an `x-neuralwatt-strict: 1` response header ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- The setting "backs the Zero Data Retention commitment in DPA §2.3" — i.e. the public docs treat the DPA as the contractual home of this promise, but the DPA text itself is not public (§4) ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).
- What Strict does **not** cover: KV/prefix cache tiers and engine-side locators, routing-affinity pins, content-free abuse/diagnostic telemetry, and the customer's own logs ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode#what-strict-mode-does-not-cover)). For a signed statement of exact caching/retention surfaces, Neuralwatt instructs customers to contact info@neuralwatt.com ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)).

### Not confirmable from public sources — needs provider contact

- Exact KV/prefix-cache eviction behaviour experienced by `deepseek-v4.1-flash` traffic (the documents state the class of cache and general horizons, not model-specific TTLs).
- Whether any other log pipeline (e.g. edge/CDN request logs at Cloudflare) can contain request bodies — the docs claim prompt/output text is not written to gateway logs, but no log schema or retention for edge logs is published.
- Whether the production diagnostic-capture flag state ("off in production") applies account-wide at all times, or can be enabled in ways other than the documented routes.

**Implication for Gardiens:** use Chat Completions (stateless, no server-side history cache), enable Strict Mode on the production account, and never enable hosted web search for GM/Scribe calls. `store:true` Responses chaining is the one baseline path that writes conversation content server-side (Redis, 24h) — avoid it, or enforce Strict so it cannot happen.

## 3. Training use

- Privacy Policy, "No Training on Your Data": "We do not use your API inputs or outputs to train, fine-tune, or improve any machine learning models. Your inference data is yours." ([Privacy Policy](https://neuralwatt.com/privacy))
- Subprocessors page: ephemeral caches are "not used for training, fine-tuning, analytics, profiling, or product improvement", and "Neuralwatt does not use customer prompts, responses, or cached data to train or improve machine learning models" ([Subprocessors](https://neuralwatt.com/subprocessors)).
- Docs: the ZDR path states prompt/output text is "never used for training, even when Strict Mode is off" ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)). So no opt-out mechanism is needed for the baseline claim; Strict Mode is about caching, not training.

**Not confirmable from public sources:** the contractual flow-down to GPU-infrastructure sub-processors (Vultr, Nebius, Parasail, Verda, …) — i.e. whether those sub-processors are barred from training on traffic they serve — is only visible if the (non-public) DPA says so. Neuralwatt's own statement covers Neuralwatt; the DPA would be needed to confirm it binds sub-processors. Needs provider contact for a public-launch privacy promise.

## 4. Data-processing terms

### DPA

- A DPA exists: the docs reference "DPA §2.3" as the home of the ZDR commitment ([Strict Mode](https://docs.neuralwatt.com/guides/strict-mode)), and the Startups page lists "Data processing agreement" as a Launch benefit and "Enterprise agreement and DPA" for Scale ([Startups](https://neuralwatt.com/startups)).
- **Its text is not publicly readable.** `https://neuralwatt.com/dpa` returns 302 to `https://portal.neuralwatt.com/dpa`, which answered 404 `{"detail":"Not Found"}` unauthenticated when checked 2026-12-13; `neuralwatt.com/legal` likewise redirects to a portal path that 404s unauthenticated. `neuralwatt.com/security` and `/trust` redirect to `/privacy`. The site footer lists only Privacy Policy, Terms of Service, and Subprocessors under Legal ([home page](https://neuralwatt.com)).

### Sub-processors (public list, last updated December 2026)

From [Subprocessors](https://neuralwatt.com/subprocessors):

| Subprocessor | Purpose | Location |
| --- | --- | --- |
| Cloudflare, Inc. | CDN, network security, DDoS protection, edge services | Global |
| Vultr (The Constant Company, LLC) | Cloud infrastructure, compute, storage, networking | Global |
| Nebius B.V. | GPU cloud infrastructure and AI compute services | EU / Global |
| Parasail, Inc. | GPU infrastructure, inference deployment, AI compute | Global |
| Verda Cloud Oy (formerly DataCrunch) | GPU cloud infrastructure and AI compute | Finland / EU |
| Better Stack, Inc. | Monitoring, observability, alerting, logging, incident management | United States / EU |
| Stripe, Inc. | Payment processing, billing | United States / Global |
| PostHog, Inc. | Product analytics and usage telemetry | United States |
| Pylon Labs, Inc. | Customer support ticketing | United States |
| Twilio SendGrid, Inc. | Transactional/account email | United States |
| Brave Software, Inc. | Web search for the optional hosted web-search tool; receives queries only when a customer enables the tool | United States |

Data categories sub-processors may process: account info, billing/payment info, service usage info, infrastructure/operational metadata, monitoring/telemetry data. Update commitment: "Where required under applicable agreements, Neuralwatt will provide advance notice of material subprocessor changes" ([Subprocessors](https://neuralwatt.com/subprocessors)). Note: Better Stack's listed purpose includes "logging" — the public docs say gateway logs contain no prompt/output text (§2), but the scope of that logging sub-processor's data is not itemised further publicly. Note also Brave: only relevant if Gardiens enabled hosted web search, which it should not for GM/Scribe traffic (§2).

### Certifications, GDPR, encryption — what is (not) stated

- **SOC 2 / ISO 27001:** no claim found anywhere on the public site or docs pages checked (Privacy Policy, Terms, Subprocessors, FAQ, Features, Cloud, docs search). Absence of a public claim is **not** evidence they lack certification — it is simply not confirmable publicly. Needs provider contact.
- **GDPR stance:** the Privacy Policy lists data-subject-style rights ("access, correct, delete, restrict or object, portability") framed as "Depending on your location", has a California/CCPA section, and an International Transfers section (§1). It contains no explicit GDPR/Appointing-processor (Article 28) language, no SCC/transfer-mechanism statement, and the Terms are governed by Delaware law ([Privacy Policy](https://neuralwatt.com/privacy); [Terms of Service](https://neuralwatt.com/terms#12-governing-law)). EU-located GPU sub-processors exist (§4 table), but the same traffic can be processed in the US (§1). GDPR posture is therefore not confirmable publicly. Needs provider contact (and the DPA text).
- **Children:** services "not intended for individuals under the age of 16", with deletion if under-16 data is discovered ([Privacy Policy](https://neuralwatt.com/privacy)). Relevant to Gardiens' own age gating at public launch, independent of Neuralwatt.
- **Encryption:** Privacy Policy, Data Security: "We implement appropriate technical and organizational measures to protect your information, including encryption, access controls, and regular security assessments." No statement of TLS versions, cipher suites, encryption at rest, key management, or per-tenant isolation was found on the public pages/docs checked. The API is served over HTTPS (`https://api.neuralwatt.com/v1`, per the [Quickstart](https://docs.neuralwatt.com/quickstart)), but that is not a substitute for a stated encryption specification. Needs provider contact.
- **Contractual strength otherwise:** services are provided "as available" with no uptime/performance guarantee "unless explicitly stated in a separate written agreement"; the Terms reserve suspension/termination "at any time, with or without prior notice, for any reason" ([Terms of Service](https://neuralwatt.com/terms)). For public launch, the DPA/enterprise agreement is where enforceable commitments (ZDR, sub-processor notice, security measures) would live — which is precisely the document that is not public.

## 5. Provider-mandated safety checks / prohibited use

### Terms of Service (the only public constraint found)

§5 Acceptable Use: "You are solely responsible for all content submitted through our services." Prohibited: violating applicable laws; infringing others' rights (incl. IP); distributing "harmful, malicious, or illegal content"; harming systems/infrastructure/users; circumventing rate limits/restrictions/billing; abusive patterns (excessive failed requests, deliberate overload, automated scraping beyond normal API usage). Neuralwatt may suspend/terminate for violations, "with or without notice" ([Terms of Service §5](https://neuralwatt.com/terms)). §10 repeats immediate revocation for suspected abuse/violations, with an appeal contact ([Terms of Service §10](https://neuralwatt.com/terms)).

### Moderation / filtering behaviour

- **No provider moderation step is documented.** Searches of the docs for content moderation / safety filtering returned no moderation page, error code, or opt-in/opt-out — the only "content-filtered" mentions are in the OpenAI-shaped Responses API: responses can be `incomplete` with reason `content_filter`, and such responses can be continued ([Responses](https://docs.neuralwatt.com/api/responses.md)). Neither passage states that Neuralwatt itself filters prompts or completions, what categories it would use, or whether `content_filter` is ever produced by Neuralwatt's gateway as opposed to being part of the API shape it mirrors. **This is not confirmable either way from public sources.**
- The model itself may refuse or safe-complete based on its own training — that is model behaviour, not a documented provider-mandated check, and no public Neuralwatt page describes provider-side prompt/completion scanning for the standard path. The one documented content-touching automated system is runaway-loop detection (message digests, §2), which acts on repetition, not content categories.
- Nothing in the Terms mentions fiction, roleplay, violence in content, or magic; the nearest hooks are the general "distribute harmful … content" and "violate any applicable laws" clauses above ([Terms of Service §5](https://neuralwatt.com/terms)).

### Relevance to a fictional RPG Game Master

- Fictional combat violence and magic in Narrations are not named, banned, or carved out anywhere in the public Terms/docs checked. The risk is not a stated prohibition; it is **discretion**: a broad "harmful content" clause plus suspension "for any reason … with or without prior notice" means Neuralwatt could, contractually, act on content it judged harmful, and Gardiens would have no public SLA/notice protection (§4, "as available" clause).
- Untrusted player input (Written Actions) additionally means Gardiens — not Neuralwatt — owns input-side abuse handling under §5's "solely responsible for all content submitted".

**Not confirmable — needs provider contact:** whether Neuralwatt applies any gateway-level content filter to prompts/completions on the standard or Strict path; how `content_filter` incompletes arise in practice; and whether fictional-violence RP traffic has ever triggered enforcement. A pre-launch written clarification ("fictional violence/magic in an RPG context is acceptable use; no provider moderation is applied to inference traffic") would close this.

## 6. `deepseek-v4.1-flash` availability

Confirmed three ways on Neuralwatt's own properties (checked 2026-12-13):

- Catalog: "DeepSeek V4.1 Flash … `deepseek-v4.1-flash` 1M", with `nw-flash` pointing at it ([Models](https://neuralwatt.com/models)).
- Detail page: "DeepSeek V4.1 Flash — MoE with tool calling and adjustable reasoning effort. 1M-token native context", provider DeepSeek, source repository `deepseek-ai/DeepSeek-V4.1-Flash-1017` (Hugging Face), text+image in, text out, tool use and JSON mode yes, reasoning yes; also offered as `-flex` and `-speed` lanes ([DeepSeek V4.1 Flash](https://neuralwatt.com/models/deepseek-v4.1-flash)).
- Live API: unauthenticated `GET https://api.neuralwatt.com/v1/models` returned entries for `deepseek-v4.1-flash`, `deepseek-v4.1-flash-flex`, and `deepseek-v4.1-flash-speed` (checked 2026-12-13). The docs also note legacy `deepseek-v4-flash` names route to DeepSeek V4.1-Flash ([Chat Completions — Legacy model names](https://docs.neuralwatt.com/api/chat-completions.md)).

Caveat carried over from the catalog page itself: model availability/pricing is a live-marketplace surface; IDs and lanes can change, which is a normal vendor risk, not a hosting/terms blocker.

---

## Needs provider contact (summary checklist)

Send to Neuralwatt (info@neuralwatt.com is the contact published on the Terms, Privacy, Subprocessors, and Strict Mode pages) before public launch / before any player-facing data promise:

1. **DPA text** (incl. §2.3 ZDR commitment), processor role, GDPR Article 28 terms, transfer mechanisms (SCCs) for US processing, and sub-processor flow-down of the no-training/no-retention terms.
2. **Region pinning:** is EU-only (or a specific country) processing available for `deepseek-v4.1-flash`, on which plan (sovereign/enterprise pricing), and can standard self-serve routing ever be constrained?
3. **Certifications:** SOC 2 / ISO 27001 status and reports under NDA, if any.
4. **Encryption:** in-transit (TLS versions) and at-rest specifications for any data bearing a request on their systems (caches, usage records).
5. **Retention specifics:** confirmation of diagnostic-capture state for our account, edge/CDN log contents and retention, and model-specific KV-cache horizons for `deepseek-v4.1-flash`.
6. **Content policy:** written confirmation that no provider-side moderation is applied to inference traffic, and that fictional violence/magic in an RPG is acceptable use under Terms §5.
7. **Availability:** SLA options (the public Terms are "as available" absent a separate written agreement).

## Judgement: MVP slicing vs public launch

- **Invite-only MVP / slicing: not blocked.** The public, primary-source posture (ZDR baseline, no training, content-free usage records, stateless Chat Completions, free account-wide Strict Mode, model confirmed live) is sufficient to build and run invite-only play, provided Gardiens: enables Strict Mode on its production account; uses Chat Completions rather than Responses `store:true` chaining; does not enable hosted web search for GM/Scribe calls; treats player text/secrets as transiently exposed to a US/Delaware-law processor (no region pinning, no public DPA yet) — i.e. no real-world sensitive personal data in prompts, and player-facing copy that does not over-promise. The under-16 clause (§4) should be matched by Gardiens' own invite terms.
- **Public launch: blocked on provider confirmation, not on any discovered disqualifier.** The blockers are evidentiary: the DPA is not public, regional routing is disabled on self-serve, certifications/encryption/GDPR specifics are unstated, and enforcement discretion is broad. None of these show Neuralwatt is unsuitable — the documented engineering posture (ZDR, content-free telemetry, Strict Mode) is unusually explicit. But a public launch with EU players and player-facing privacy claims needs the signed DPA and the §"Needs provider contact" answers in hand first. If Neuralwatt will not provide a DPA on Gardiens' tier, that — not anything found here — becomes the launch decision point.
