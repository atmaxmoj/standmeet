# Provider fallback

Status: first version built 2027-01-01 (backend, MCP and admin API). The admin screens are the
second version.

## Why

On 2026-12-31 the Anthropic account of the live instance ran out of credit. Every visitor turn
failed until the owner moved the instance to another provider by hand, and back by hand. The
provider probe (`provider-health`) tells the owner. Fallback keeps the page answering without the
owner.

## What is fixed in code

1. **Fault classes** (`inference.FaultOf`).
   - `down`: the provider refused for credit or for the key (401, 403, 402, Anthropic's 400 "credit
     balance is too low", OpenAI's 429 `insufficient_quota`). The provider is marked failing at
     once (the same health row the probe writes) and the owner is told once.
   - `overloaded`: 429, 529, 5xx, a timeout, a network failure, after the transport's own retries.
     The turn uses the fallback; the provider is not marked.
   - Anything else (a bad request, a content refusal) is not a fallback case.
2. **One home for health**: `owner_providers.health_*`. A failing provider is probed every 10
   minutes (one token; a refused request is not billed) while the alerts switch is on; the first
   answer marks it ok, and the next turn goes back to it. There is no manual switch back.
3. **In-turn fallback** (`inference/fallback_model.go`): the turn's chat model is wrapped. A call
   that fails with a fault before any output is made again on the fallback provider, and the rest
   of the turn stays there. A fault after output has streamed is not retried.
4. **A pinned model** (a code's or a role's) applies to its own provider only. On a fallback
   provider the turn uses that provider's model unless the rule names one.
5. **The mark**: `conversations.degraded` is `fallback` or `held`; `conversations.list` returns it.
   The visitor sees no technical notice.

## What the owner edits

`owners.fallback_policy`, one jsonb document (`fallback.get`, `fallback.set`):

```json
{
  "order": ["<provider id>", "..."],
  "rules": [
    {"when": "down", "roles": ["hiring", "interview"], "do": "hold"},
    {"when": "budget_below", "below_percent": 20, "roles": ["public"],
     "do": "provider", "provider_id": "<id>", "cautious": true}
  ],
  "default": {"do": "next", "cautious": true}
}
```

- `order`: the fallback order. A provider not listed follows, in book order.
- `rules`: first match wins. `when` is `down`, `overloaded` or `budget_below` (the provider's
  budget, `gas_tokens`, below `below_percent`). `roles` empty = every role.
- `do`: `next` (the next provider in order that is not failing), `provider` (that one, with
  `model` or its own), `hold` (no model: the visitor reads `inference.HeldText`; the question is
  kept in the transcript; `conversation.held` mails the owner once per conversation).
- `cautious` (default on): the turn on a fallback provider gets `cautiousNote` in its
  instructions.
- `default`: the rule used when none matches. It always exists. `{}` is the factory default:
  `next`, cautious.

`fallback.explain` is the dry run: the same `usecase.DecideFallback` the router calls, with a
fault given instead of read. It writes nothing.

## Costs

- A turn on a failing provider is routed before any request: no request to that provider.
- `overloaded`: the transport retries twice before the fallback, as before.
- A failing provider: one probe request every 10 minutes, refused ones not billed.

## Not in this version

- The admin screens (provider order by drag, the rule list editor, "what runs on what", "try it",
  the log). The API they need exists.
- Usage of a fallen-back turn is recorded against the provider the session was meant for.
- The screen assistant and blocks are not routed; only visitor chat is.
- "Several overloads in a row mark the provider failing".
- Anything that reads a provider's real balance; per-role chains beyond what a rule expresses.
