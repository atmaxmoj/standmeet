# syntax=docker/dockerfile:1
# The backend imports NO plugin code: the blocks are node MCP servers (infra/plugins/<name>), pure
# runtime artifacts. The host↔plugin contract is the manifest + the runtime MCP protocol, never a
# code dependency — and the blocks are JS precisely so a block cannot import the Go backend at all.
# In dev they are bind-mounted from infra/plugins (deps installed by provision.sh); here in prod the
# `plugins` stage npm-installs each into /srv/plugins, and the production stage bakes that in — they
# are product artifacts and must ship with the image, else the bwrap sandbox can't spawn and visitor
# grounding is dead (F-A-1). The build context is repo-root (docker-compose: context: .) so
# infra/plugins is reachable (re-included in .dockerignore).

# Stage 1: Deps
#
# ── This used to run a full `make lint` ────────────────────────────────────────────
#
# Removed, because what it checks **has already been checked once**: lefthook's
# pre-commit runs the very same `make lint` chain, the same source, the same rules.
# Code that can't get committed can't get into the image, so this pass catches
# nothing the earlier pass didn't.
#
# The cost was real: one release builds five images, and this backend slot would run
# 20-odd checkers plus golangci again; and when `release-push` goes through buildx
# dual-arch, it runs it **once more** on amd64 (emulated execution, even slower).
# The same lint runs three times on one release chain, and each spot looks reasonable
# on its own — the duplication is what they compose into.
#
# The risk this trades for, stated plainly: **the image no longer proves its own code
# is clean**; it trusts the commit gate. The only way around that gate is
# `git commit --no-verify`. If we truly want an independent gate, it belongs in CI
# (which this repo doesn't have yet), not a re-run on every build.
# `--platform=$BUILDPLATFORM` — the toolchain runs on **the build machine's** arch,
# not the target arch.
#
# Why write this: releases are multi-arch (linux/amd64 + linux/arm64). Without it,
# buildx pulls an amd64 golang image for the amd64 path and **runs the whole Go tree's
# compile under QEMU emulation** on an arm64 Mac — measured at over 35 minutes for
# this one slot alone, hours for five images.
#
# But Go cross-compiles natively: let the compiler run native and just set `GOARCH`
# to the target arch (see the builder stage). Emulation emulates **execution**;
# cross-compilation swaps the **output** — the latter has none of that cost.
#
# cgo is on (voice input: internal/infra/stt calls sherpa-onnx, a native library — voice-input.md),
# so the toolchain is Debian (glibc, what the prebuilt libraries are linked against), and the arch
# that is not the build machine's own gets a cross C compiler: still native compilation, no QEMU.
FROM --platform=$BUILDPLATFORM golang:1.26-bookworm AS deps
ARG BUILDARCH
WORKDIR /app

RUN apt-get update \
    && case "$BUILDARCH" in \
         amd64) cross="gcc-aarch64-linux-gnu libc6-dev-arm64-cross libstdc++6-arm64-cross" ;; \
         arm64) cross="gcc-x86-64-linux-gnu libc6-dev-amd64-cross libstdc++6-amd64-cross" ;; \
       esac \
    && apt-get install -y --no-install-recommends git make $cross \
    && rm -rf /var/lib/apt/lists/*

# Fetch deps first (a separate cache layer). The backend no longer imports any
# mcp-servers module, so only backend's own deps are needed.
COPY backend/go.mod backend/go.sum ./backend/
WORKDIR /app/backend
RUN go mod download

WORKDIR /app
COPY backend ./backend
COPY infra/scripts ./infra/scripts
WORKDIR /app/backend

# Stage 2: Build
FROM deps AS builder
# TARGETARCH is injected by buildx per the path currently being built (amd64 / arm64). The C
# compiler follows it: the native gcc for the build machine's own arch, the cross gcc otherwise.
ARG TARGETARCH
ARG BUILDARCH
# STANDMEET_VERSION — burns the release tag into the binary. `port.appVersion` was a
# `var` precisely for this line, and this line was never written: so the instance
# reported the literal from source, unrelated to the image actually running.
# v0.1.3 running in prod while /api/v1/instance said 0.1.0 came from exactly this.
# If unset it stays that literal — which is why it now reads "dev", so it's obvious
# at a glance that "this build was never stamped".
ARG STANDMEET_VERSION=dev
ENV CGO_ENABLED=1 GOOS=linux
# The microsite builder's template, only to be hashed into the binary (port.micrositeShell): a live
# page built into another template is rebuilt after the upgrade. A hash, so nobody has to remember to
# bump anything when the template changes.
COPY builder /srv/microsite-shell
RUN --mount=type=cache,target=/root/.cache/go-build \
    shell=$(cd /srv/microsite-shell && find . -type f | LC_ALL=C sort | xargs sha256sum | sha256sum | cut -c1-12) \
    && case "$TARGETARCH" in \
      "$BUILDARCH") cc=gcc ;; \
      amd64) cc=x86_64-linux-gnu-gcc ;; \
      arm64) cc=aarch64-linux-gnu-gcc ;; \
    esac \
    && CC=$cc GOARCH=$TARGETARCH go build \
    -trimpath \
    -ldflags="-s -w -X github.com/atmaxmoj/standmeet/cmd/server/port.appVersion=${STANDMEET_VERSION} -X github.com/atmaxmoj/standmeet/cmd/server/port.micrositeShell=${shell}" \
    -o /out/standmeet \
    ./cmd/server
# The two shared libraries the binary links (sherpa-onnx's C API + onnxruntime), for the target arch.
RUN case "$TARGETARCH" in \
      amd64) d=x86_64-unknown-linux-gnu ;; \
      arm64) d=aarch64-unknown-linux-gnu ;; \
    esac \
    && mkdir -p /out/lib \
    && cp "$(go list -m -f '{{.Dir}}' github.com/k2-fsa/sherpa-onnx-go-linux)/lib/$d/libsherpa-onnx-c-api.so" \
          "$(go list -m -f '{{.Dir}}' github.com/k2-fsa/sherpa-onnx-go-linux)/lib/$d/libonnxruntime.so" /out/lib/

# Stage 2a: block plugins (node MCP servers) → /srv/plugins.
# These are PRODUCT artifacts — the visitor-facing blocks (ask_visitor / calendar.book /
# corpus.retrieval / summarize_conversation / mail.send / caldav) plus the fetch server declared by
# prod-plugins.json. Each is our own JS (infra/plugins/<name>/<name>-mcp.js + deps in package.json),
# loaded at runtime by the bwrap sandbox_stdio path (ro-bind /srv/plugins/<name>, exec
# `node /plugin/<name>-mcp.js`). JS not Go: a block runs in a node sandbox and has no import path
# back into the backend — the isolation is structural. Dev bind-mounts infra/plugins; prod bakes
# them here (npm install flat, bwrap-safe), else the sandbox can't spawn and every visitor turn
# binds zero tools (F-A-1). The koishi/everything/fsmcp demos are NOT baked — they're dev-only
# fixtures under infra/dsh-acceptance, excluded from the build context.
FROM node:22-alpine AS plugins
WORKDIR /build
COPY infra/plugins ./infra/plugins
RUN for p in ask-visitor booker retrieval pagestore summarize mail-sender caldav smtp google-calendar openapi fetch; do \
      mkdir -p /srv/plugins/"$p" && \
      cp -R /build/infra/plugins/"$p"/. /srv/plugins/"$p"/ && \
      (cd /srv/plugins/"$p" && npm install --omit=dev --no-audit --no-fund --silent) || exit 1; \
    done

# Stage 2b: geoip database (db-ip City Lite, CC-BY) — resolves a visitor IP to country/city when no
# CDN header sets one (the bare self-hosted case; umami does the same). A separate stage so the
# ~60MB download caches on its own and curl never reaches the production image.
FROM alpine:3.21 AS geoip
RUN apk add --no-cache curl
# The month is COMPUTED at build time, not pinned: db-ip keeps only the current + previous month
# live, so any hard-coded month 404s within weeks — it did, v0.1.192 CI, the pinned 2026-09/08/07
# were all gone (a constant derivable from data must not be hand-filled; it is always eventually
# forgotten). Try the current month, then the previous. Bounded curl so a stalled connection fails
# the attempt and falls through instead of hanging the release for 30 min (v0.1.73 CI).
RUN mkdir -p /srv/geoip && sh -eu -c '\
    y=$(date -u +%Y); m=$(date -u +%m); m=${m#0}; pm=$((m - 1)); py=$y; \
    if [ "$pm" -lt 1 ]; then pm=12; py=$((y - 1)); fi; \
    for mo in "$(printf %04d-%02d "$y" "$m")" "$(printf %04d-%02d "$py" "$pm")"; do \
      if curl -fsSL --connect-timeout 20 --max-time 300 --retry 3 --retry-all-errors \
           "https://download.db-ip.com/free/dbip-city-lite-$mo.mmdb.gz" -o /tmp/geo.gz; then \
        gunzip -c /tmp/geo.gz > /srv/geoip/dbip-city-lite.mmdb; break; \
      fi; \
    done; \
    test -s /srv/geoip/dbip-city-lite.mmdb'
# The ASN database (db-ip ASN Lite, CC-BY): which network an address belongs to ("AS16509 Amazon"),
# so the traffic panel can tell a data centre from a person without storing the address.
RUN sh -eu -c '\
    y=$(date -u +%Y); m=$(date -u +%m); m=${m#0}; pm=$((m - 1)); py=$y; \
    if [ "$pm" -lt 1 ]; then pm=12; py=$((y - 1)); fi; \
    for mo in "$(printf %04d-%02d "$y" "$m")" "$(printf %04d-%02d "$py" "$pm")"; do \
      if curl -fsSL --connect-timeout 20 --max-time 300 --retry 3 --retry-all-errors \
           "https://download.db-ip.com/free/dbip-asn-lite-$mo.mmdb.gz" -o /tmp/asn.gz; then \
        gunzip -c /tmp/asn.gz > /srv/geoip/dbip-asn-lite.mmdb; break; \
      fi; \
    done; \
    test -s /srv/geoip/dbip-asn-lite.mmdb'

# Stage 2b': the speech model for voice input (SenseVoice-Small int8: zh/en/ja/ko/yue, ~240 MB).
# Baked in so the instance transcribes offline and an upgrade brings it with the binary.
FROM alpine:3.21 AS stt
RUN apk add --no-cache curl bzip2
ARG SENSEVOICE_URL=https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2024-07-17.tar.bz2
RUN mkdir -p /srv/stt /tmp/sv \
    && curl -fsSL --connect-timeout 20 --max-time 600 --retry 3 --retry-all-errors "$SENSEVOICE_URL" -o /tmp/sv.tar.bz2 \
    && tar -xjf /tmp/sv.tar.bz2 -C /tmp/sv --strip-components=1 \
    && cp /tmp/sv/model.int8.onnx /tmp/sv/tokens.txt /srv/stt/ \
    && rm -rf /tmp/sv /tmp/sv.tar.bz2

# Stage 2c: the owner MCP client tarball (npm package standmeet-mcp) → /srv/mcp-client.tgz.
# The client is a SEPARATE artifact the owner installs on their own machine; it does NOT ride the
# instance's upgrade. Its update_self tool pulls the pinned tarball from GET /api/mcp-package, which
# serves this baked file. tsup bundles @standmeet/sdk-core into dist/, so the packed tarball has no
# runtime deps and `npm i -g` installs it offline. Stamped with the same STANDMEET_VERSION as the
# server binary, so the version-skew advisory stays meaningful. Same partial-workspace pnpm pattern
# as im-bridge/Dockerfile.
FROM node:22-alpine AS mcpclient
ARG STANDMEET_VERSION=dev
WORKDIR /app
RUN corepack enable
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY sdk/packages/core sdk/packages/core
COPY sdk/packages/mcp-client sdk/packages/mcp-client
RUN pnpm install --filter standmeet-mcp... --frozen-lockfile
# Build sdk-core first — its dist/ is dockerignored, so tsup can't resolve @standmeet/sdk-core to
# bundle it until it exists (same ordering as im-bridge/Dockerfile).
RUN pnpm -F @standmeet/sdk-core build \
    && STANDMEET_VERSION="$STANDMEET_VERSION" pnpm -F standmeet-mcp build \
    && mkdir -p /srv \
    && cd sdk/packages/mcp-client \
    && npm pack --pack-destination /srv \
    && mv /srv/*.tgz /srv/mcp-client.tgz

# Stage 3: Production
# Debian (glibc), not alpine: the speech engine's prebuilt libraries need glibc. node:22-bookworm-slim
# carries the node 22 + npm the plugin sandbox runs.
FROM node:22-bookworm-slim AS production
# ghcr → repo linkage: GitHub reads this to list the pushed image under the repo's Packages.
LABEL org.opencontainers.image.source="https://github.com/atmaxmoj/standmeet"
WORKDIR /app

# ca-certificates + docker-cli (legacy skill sandbox).
# bubblewrap + node + python3: the MCP-plugin sandbox. The main process launches
# third-party MCP servers via `bwrap` (an isolation env, no image) — the server
# code rides a mounted dir, but the interpreters live here in the host image and
# bwrap bind-mounts them read-only into the sandbox.
# wget: the healthcheck every deployed compose already runs against this container (busybox had it
# on alpine) — an upgraded instance keeps its old healthcheck line, so the tool must stay.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates bubblewrap python3 wget \
    && rm -rf /var/lib/apt/lists/*
COPY --from=docker:27-cli /usr/local/bin/docker /usr/local/bin/docker
# The speech engine's shared libraries (voice-input.md), on the loader path.
COPY --from=builder /out/lib/ /usr/local/lib/
RUN ldconfig

# The résumé PDF is rendered by the SAME Puck config as the editor (one renderer, A3): gotenberg's
# Chromium loads the app's print route and prints it — so this image no longer bundles the typst
# binary or CJK fonts (CJK comes from the gotenberg sidecar's Chromium fonts).

RUN groupadd --system --gid 1001 standmeet && \
    useradd --system --uid 1001 --gid standmeet --no-create-home standmeet

COPY --from=builder --chown=standmeet:standmeet /out/standmeet /app/standmeet
COPY --from=builder --chown=standmeet:standmeet /app/backend/entrypoint.sh /app/entrypoint.sh
RUN mkdir -p /srv && chown standmeet:standmeet /srv
# Bake the block plugins (node MCP servers) so the bwrap sandbox finds them at /srv/plugins/<name>.
COPY --from=plugins --chown=standmeet:standmeet /srv/plugins /srv/plugins
# Bundle the geoip database (default path matches monitor_geoip.go's geoDefaultPath), so the monitor
# resolves visitor country/city from the IP even when no CDN header carried one.
COPY --from=geoip --chown=standmeet:standmeet /srv/geoip /srv/geoip
# Bake the speech model (internal/infra/stt reads /srv/stt).
COPY --from=stt --chown=standmeet:standmeet /srv/stt /srv/stt
# Bake the owner MCP client tarball so GET /api/mcp-package (update_self) can serve it.
COPY --from=mcpclient --chown=standmeet:standmeet /srv/mcp-client.tgz /srv/mcp-client.tgz

USER standmeet

EXPOSE 8000
ENV PORT=8000
ENV HOST=0.0.0.0

ENTRYPOINT ["/app/entrypoint.sh"]
