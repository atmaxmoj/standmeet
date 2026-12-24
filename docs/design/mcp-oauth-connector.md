# MCP connector: OAuth on the owner MCP endpoint

Status: implemented, 2026-12-23. Order of work was: this design, then the tests in section 9
(end-to-end first, red on the unchanged code), then the implementation. Section 11 lists where the
code is and what changed from the first draft of this design.

## 1. Goal

The owner uses StandMeet from hosted chat apps: claude.ai (web, desktop, mobile), ChatGPT and the
Gemini app. The owner adds one URL, `https://<instance>/mcp`, signs in on the instance, and the
app can call the owner tools.

Local harnesses keep the path they have. Claude Code, dsh and Muse Code can start a local program
(`standmeet-mcp`), and that program signs each request with the owner's key (Sigv1). A harness that
connects to remote MCP servers with OAuth (Muse Code: `muse mcp login`; Claude Code) gets the new
path as a second option.

Out of scope: the DeepSeek chat app (it has no connector entry), a listing in a vendor's connector
directory, and any change to Sigv1.

## 2. Why the endpoint fails today

Measured on the live instance, 2026-12-23:

| Step a hosted client takes | What the instance returns |
|---|---|
| `POST /mcp` with no credentials | `401`, body `unauthorized: invalid Sigv1`, no `WWW-Authenticate` |
| `GET /.well-known/oauth-protected-resource` | `404` |
| `GET /.well-known/oauth-protected-resource/mcp` | `404` |
| `GET /.well-known/oauth-authorization-server` | `404` |

A hosted client sends requests from the vendor's servers. It holds no owner key and cannot run
`standmeet-mcp`. The MCP authorization specification gives it one way to get a credential: OAuth
2.1 with the discovery documents above. The instance has the remote endpoint and lacks OAuth.

## 3. Roles

The instance is two things, on one origin:

- **Resource server**: `/mcp`. Canonical resource URI: `<public-url>/mcp`.
- **Authorization server**: issuer `<public-url>`. It signs the owner in, shows the consent page
  and issues tokens.

`<public-url>` is the instance's public URL (the value the owner sets with `page.set_public_url`).
Every URL in a discovery document derives from it. One source, no second copy.

## 4. Endpoints

| Method and path | Purpose | Standard |
|---|---|---|
| `GET /.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/mcp` | Says who issues tokens for `/mcp` | RFC 9728 |
| `GET /.well-known/oauth-authorization-server` | Authorization server metadata | RFC 8414 |
| `POST /oauth/register` | Dynamic Client Registration | RFC 7591 |
| `GET /oauth/authorize` | Starts the flow; sends the browser to the consent page | OAuth 2.1 |
| `POST /oauth/token` | Code for tokens; refresh | OAuth 2.1 |
| `POST /mcp` | Accepts `Authorization: Bearer <token>` in addition to Sigv1 | MCP 2025-11-25 |

The owner's half is on the admin API, behind the owner session and CSRF like every admin route:

| Method and path | Purpose |
|---|---|
| `GET /oauth/consent?request=<id>` | The consent page (an app page, not an API) |
| `GET /api/admin/oauth/requests/<id>` | What the consent page shows: client name, redirect host, scopes |
| `POST /api/admin/oauth/requests/<id>/decision` | Allow or Deny; answers with the URL to send the browser to |
| `GET /api/admin/oauth/grants` | The grants list in "API · MCP" |
| `DELETE /api/admin/oauth/grants/<id>` | Revoke |

The app proxies the protocol paths (`/.well-known/oauth-*`, `/oauth/authorize`, `/oauth/token`,
`/oauth/register`) to the backend, as it does `/mcp`, so a client sees one origin.

### 4.1 Protected resource metadata

```json
{
  "resource": "<public-url>/mcp",
  "authorization_servers": ["<public-url>"],
  "scopes_supported": ["read", "write"],
  "bearer_methods_supported": ["header"]
}
```

`resource` equals the MCP URL exactly, with its path (a Claude requirement).

### 4.2 The 401 response

A request to `/mcp` with no valid credential returns `401` with:

```
WWW-Authenticate: Bearer resource_metadata="<public-url>/.well-known/oauth-protected-resource/mcp", scope="read write"
```

The status must be 401: Claude does not read this header on a 200. An invalid or expired token
gets the same 401. A token in the query string is never accepted.

### 4.3 Authorization server metadata

```json
{
  "issuer": "<public-url>",
  "authorization_endpoint": "<public-url>/oauth/authorize",
  "token_endpoint": "<public-url>/oauth/token",
  "registration_endpoint": "<public-url>/oauth/register",
  "response_types_supported": ["code"],
  "grant_types_supported": ["authorization_code", "refresh_token"],
  "code_challenge_methods_supported": ["S256"],
  "token_endpoint_auth_methods_supported": ["none"],
  "client_id_metadata_document_supported": true,
  "authorization_response_iss_parameter_supported": true,
  "scopes_supported": ["read", "write"]
}
```

Why each of the less usual fields is there:

- `code_challenge_methods_supported`: a client must refuse to proceed when it is absent.
- `token_endpoint_auth_methods_supported: ["none"]` together with
  `client_id_metadata_document_supported: true`: Claude uses a Client ID Metadata Document only when
  it sees both; otherwise it falls back to Dynamic Client Registration.
- `authorization_response_iss_parameter_supported: true`: ChatGPT then uses its one stable redirect
  URI. The instance must return `iss` on every authorization response, errors included.

## 5. Clients

All clients are public clients (no secret). Two ways to become known to the instance:

1. **Client ID Metadata Document (CIMD)**. The `client_id` is an HTTPS URL with a path. The
   instance fetches it, checks that the document's `client_id` equals the URL, that it has
   `client_name` and `redirect_uris`, and that the request's `redirect_uri` is in the list. The
   fetch refuses private and loopback addresses, follows no redirect, has a size limit (64 KiB)
   and a timeout (5 s). It is not cached: it happens once per authorization request, and the
   name and redirect URI then travel with the request, the code and the grant.
2. **Dynamic Client Registration**. `POST /oauth/register` with `application/json`:
   `client_name`, `redirect_uris`. The instance returns a `client_id`. Registration is open (the
   specification requires that), so a registered client has no power until the owner consents.

Redirect URI rules: exact match against the registered list; HTTPS, or loopback (`localhost`,
`127.0.0.1`) with the port ignored.

Known redirect URIs, for the tests and for the real-client check:

| Client | Redirect URI |
|---|---|
| claude.ai, Claude desktop and mobile | `https://claude.ai/api/mcp/auth_callback` |
| Claude Code | `http://localhost/callback`, `http://127.0.0.1/callback`, any port |
| ChatGPT | `https://chatgpt.com/connector_platform_oauth_redirect` |

## 6. The authorization flow

1. The client opens `GET /oauth/authorize` with `response_type=code`, `client_id`, `redirect_uri`,
   `code_challenge`, `code_challenge_method=S256`, `state`, `scope`, `resource`.
2. The instance validates the client and the redirect URI **before** it redirects anywhere. A bad
   client or redirect URI sends the browser to the consent page's error view
   (`/oauth/consent?error=invalid_client`), never to the refused URI.
3. The browser lands on the consent page. If the owner has no session, the login page comes first
   and returns here.
4. The consent page shows: the client's name, the **host of the redirect URI**, and the scopes in
   plain words. Two buttons: Allow and Deny. The owner can lower `write` to `read`.
5. Allow: the instance creates a one-time code (60 seconds) and redirects to `redirect_uri` with
   `code`, `state` and `iss`.
6. Deny: redirect with `error=access_denied`, `state` and `iss`.
7. The client posts to `/oauth/token` (`application/x-www-form-urlencoded`) with the code, the
   `code_verifier`, the `redirect_uri` and the `resource`. The instance checks the PKCE verifier,
   that the code is unused, and that client, redirect URI and resource are the ones the code was
   issued for.
8. The response carries an access token (1 hour) and a refresh token (30 days). A refresh rotates
   the refresh token: the old one dies in the same response that returns the new one. A second use
   of an old refresh token revokes the whole grant and returns `invalid_grant`.

The consent form is posted by the owner's browser with the owner session, so it carries the same
CSRF protection as the admin API.

## 7. Scopes and what a connector may do

OAuth scopes are the danger classes the instance already has (`facadeparity.Danger`): every op
declares one, and a Sigv1 key carries a list of them. A token carries a list in the same way, so
`/mcp` needs no second permission system: the bearer path produces the same `VerifiedKey{OwnerID,
Scopes}` the Sigv1 path produces, and `tools/list` and the call guard work unchanged.

**A connector's ceiling is `read` and `write`.** The classes `destructive`, `credential`,
`authority`, `spend` and `egress` cannot be granted through OAuth. They stay on the Sigv1 path,
where the request comes from a program on the owner's machine that holds the owner's key. Reason:
a hosted chat app reads web pages and files, and text in them can try to steer the model. The
tools it can reach must not include deleting, publishing credentials, upgrading the instance or
spending.

Consequences:

- A token never has every class, so a tool that declares no class is not reachable with a token.
- A call outside the token's scopes gets the refusal the guard already returns; it names the
  scope the tool needs.
- `scope` asked for but not grantable is dropped, not an error; the token response states the
  scopes that were granted.

## 8. Storage and the owner's view

| Table | Rows |
|---|---|
| `oauth_clients` | Clients from Dynamic Client Registration: id, name, redirect URIs, created |
| `oauth_grants` | One per consent: owner, client id, client name, scopes, resource, created, last used, revoked |
| `oauth_tokens` | Access and refresh tokens, stored as SHA-256 hashes, each tied to a grant, with expiry |

Authorization codes live in Redis with a 60-second lifetime, like the other short-lived tokens.

Tokens are opaque random strings. The audience check is: the grant's `resource` equals this
instance's resource URI. A token from another instance does not exist in this table.

Every row has `owner_id`.

The admin section "API · MCP" lists the grants next to the keys: client name, scopes, created,
last used, and a Revoke button. Above the list it says how to connect an app and shows the
address to paste (`<public-url>/mcp`, read from the protected resource metadata). Revoking a grant kills its tokens at once. This is the owner's
answer to "what can reach my instance": keys (local programs) and grants (hosted apps), one list.

The migration adds three tables and changes none. It gets an upgrade test like every schema change.

## 9. Tests

End-to-end first, black box, against the real stack. Each line is one assertion that fails on the
code as it is today.

**Discovery (phase 1)**

1. `POST /mcp` with no credential returns 401 and a `WWW-Authenticate` header that starts with
   `Bearer` and has `resource_metadata` pointing at this instance.
2. The URL in that header returns JSON whose `resource` is `<public-url>/mcp` and whose
   `authorization_servers[0]` is `<public-url>`.
3. Both well-known forms of the protected resource metadata return the same document.
4. The authorization server metadata has `issuer`, the three endpoints, `S256`, `none`,
   `client_id_metadata_document_supported: true` and
   `authorization_response_iss_parameter_supported: true`, and every URL in it is on this instance.

**The flow (phase 2)**

5. Register a client, drive the browser through authorize, sign in as the owner, see the consent
   page with the client's name and the redirect host, click Allow: the browser arrives at the
   redirect URI with `code`, the same `state`, and `iss` equal to the issuer.
6. Exchange the code with the right verifier: the response has an access token, a refresh token,
   `expires_in` and the granted scope.
7. Exchange with a wrong verifier: `invalid_grant`, no token.
8. Exchange the same code twice: the second gets `invalid_grant`.
9. Authorize with a redirect URI the client did not register: an error page, and no request ever
   goes to that URI.
10. Click Deny: the redirect carries `error=access_denied`, `state` and `iss`.
11. Loopback: a client registered with `http://localhost/callback` is accepted on
    `http://localhost:38291/callback`.
12. Refresh: the response has new tokens; the old refresh token then gets `invalid_grant`, and the
    new one also stops working (the grant is revoked).

**The token on `/mcp` (phase 3)**

13. With a `read` token: `initialize` succeeds, `tools/list` contains `corpus.list` and does not
    contain `corpus.delete` or `instance.upgrade`.
14. With a `read` token: calling `corpus.list` returns the owner's entries; calling `corpus.create`
    is refused and the refusal names the `write` scope.
15. With a `read write` token: `corpus.create` creates an entry that the admin UI then shows.
16. Asking for `scope=read write destructive`: the granted scope is `read write`, and
    `corpus.delete` is not in `tools/list`.
17. An expired token and a made-up token both get 401 with the `WWW-Authenticate` header.
18. A token in the query string (`/mcp?access_token=…`) gets 401.
19. Sigv1 still works exactly as before (the existing specs stay green).

**The owner's view (phase 4)**

20. After the flow, the admin "API · MCP" section shows the grant with the client's name and its
    scopes.
21. Click Revoke: the next `/mcp` call with that token gets 401, and a refresh gets
    `invalid_grant`.

Added while building:

- The section shows the address to give the app. It is the `resource` of the protected resource
  metadata, read from the instance, not built in the browser.
- On the consent page the owner unticks write: the token's scope is `read`, and the grants list
  shows no write.
- Unit tests (`backend/internal/owner/usecase/oauth_internal_test.go`) for the pure rules:
  redirect URI matching, the scope ceiling, PKCE.

**Client ID Metadata Document (phase 5)**

22. Authorize with a `client_id` that is a URL serving a valid document (served by the e2e mock
    host): the consent page shows that document's `client_name`.
23. The document's `client_id` differs from its URL: an error page, no redirect.
24. The `client_id` URL resolves to a private address: refused without a fetch.

**Upgrade**

25. An instance on the previous release upgrades to this one, and after the upgrade tests 1 and 5
    pass.

**Real clients (phase 6, manual, recorded in `e2e/manual-runs`)**

26. claude.ai: add the instance as a custom connector, sign in, ask it to list recent raw notes.
27. ChatGPT developer mode: the same.
28. Muse Code: `muse mcp login standmeet`, then one read call.
29. The Gemini app, if the owner's account shows the custom-app entry.

## 10. Decisions the designer made, and why

- **One origin for both roles.** A self-hosted instance has one domain. A separate authorization
  host would be one more thing for a self-hoster to configure.
- **Opaque tokens in Postgres, not JWTs.** The owner must be able to revoke a grant and see it die
  on the next request. A database row does that with one read; a signed token does not.
- **Open registration, power only at consent.** The specification wants a client to register
  without a human. The owner's consent, on a page that names the redirect host, is the gate.
- **`read` and `write` only.** See section 7.
- **Sigv1 is untouched.** It is the strong path and local harnesses keep it.

## 11. Where the code is, and what changed from the first draft

| Part | Place |
|---|---|
| Rules (issuer, clients, authorize, consent, token, bearer check) | `backend/internal/owner/usecase/oauth*.go` |
| Storage | `backend/internal/owner/repo/oauth.go`, `backend/db/queries/owner/oauth.sql`, `backend/db/migrations/2026-12-23-oauth-connector.sql` |
| Protocol endpoints | `backend/internal/routes/mcphandle/oauth.go` |
| The two credentials on `/mcp`, and the 401 challenge | `backend/internal/routes/mcphandle/server.go` |
| Consent and grants ops (panel-only) | `backend/internal/owner/ops/oauth.go`, `backend/internal/routes/admin/oauth.go` |
| Redis stash and the document fetch | `backend/cmd/server/port/oauth.go` |
| Consent page, grants panel | `app/src/app/oauth/consent`, `app/src/components/auth/ConsentPanel.tsx`, `app/src/components/admin/sections/api/OAuthGrantsPanel.tsx` |
| Tests | `e2e/test/mcp-oauth-*.spec.ts`, `e2e/test/upgrade-oauth-connector.spec.ts`, `e2e/fixtures/oauth.ts` |

Changes from the first draft:

- The owner's decision is an admin API call from the consent page, not `POST /oauth/consent`: the
  admin API already has the session and CSRF checks, so the flow adds no second copy of them.
- The Client ID Metadata Document is not cached (section 5).
- The refusal text for a call outside the token's scopes is the existing one (section 7).
- A public client may leave `client_id` out of a token request; when it sends one, it must be the
  grant's.

Known ceilings, accepted for now:

- Registration is open and not rate-limited. A registered client has no power, but the table can
  be filled. Add a per-IP limit if that happens.
- The protocol endpoints send no CORS headers. The hosted clients call them from their servers; a
  client that runs in a browser tab would need them.
- A second consent by the same client makes a second grant; the owner sees both and can revoke
  either.

## 12. Open

- The owner's Gemini account may not show the custom-app entry (third-party reports say United
  States accounts only). The design does not depend on it.
- ChatGPT on some plans may treat custom connectors as read-only. The `read` scope covers that.
