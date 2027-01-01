// llm-gateway —— Anthropic-compatible LLM endpoint for dev/e2e.
//
// Replaces backend's in-process MockProvider. Backend's resolver always
// builds AnthropicProvider; in dev/e2e the owner's `endpoint` column
// points at this gateway so /v1/messages traffic lands here. Internal
// behavior:
//
//	POST /v1/messages          — Anthropic Messages API (SSE streaming)
//	POST /v1/chat/completions  — openai-compat API (deepseek/kimi/groq/… share one wire; openai.go)
//	POST /__mock/inference/next_tool   — e2e queues a tool_use to emit
//	POST /__mock/inference/next_reply  — e2e queues final reply text
//
// On each /v1/messages call the mock scans its registered keywords and, for the
// first one the request text CONTAINS:
//   - a scripted tool → emit tool_use
//   - a scripted reply → emit it as the final text
//
// else default behavior: corpus_search → corpus_read → text reply (or env
// INFERENCE_MOCK_REPLY).
//
// State is in-process, keyword KV. A test embeds a unique keyword (testId-yyy)
// in its message; only requests containing that keyword match its registration,
// so scripts can never leak across tests. No per-spec reset needed.
package main

import (
	"flag"
	"log/slog"
	"net/http"
	"os"
	"time"
)

const (
	defaultPort    = "9300"
	readHeaderTime = 5 * time.Second
)

func main() {
	port := flag.String("port", envOr("PORT", defaultPort), "listen port")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	srv := newServer(log)
	if err := srv.run(*port); err != nil {
		log.Error("server exit", "err", err)
		os.Exit(1)
	}
}

func envOr(name, def string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return def
}

type server struct {
	log    *slog.Logger
	queue  *scriptQueue
	rec    *recorder  // one entry per request; e2e looks up by tag which provider this turn used
	reply  string     // INFERENCE_MOCK_REPLY fallback
	credit creditBook // keys whose account has no credit (credit.go)
}

func newServer(log *slog.Logger) *server {
	return &server{
		log:   log,
		queue: newScriptQueue(),
		rec:   newRecorder(),
		reply: envOr("INFERENCE_MOCK_REPLY",
			"Hello, this is alice's AI. I'm running in mock mode for tests."),
	}
}

func (s *server) run(port string) error {
	mux := http.NewServeMux()
	mux.HandleFunc("POST /v1/messages", s.serveMessages)
	// GET /v1/models —— every real provider has this (the owner clicking "LOAD MODELS" is
	// asking it). Without it on the stand-in, the "owner points at their own self-hosted
	// endpoint to pick a model" path can't be played out in e2e — and that's exactly the usage
	// the product card advertises support for (ollama / vllm / lm-studio, F-R-9).
	mux.HandleFunc("GET /v1/models", s.serveModels)
	// openai-compat family (deepseek / kimi / groq / together / openrouter / siliconflow /
	// custom) — one wire, one endpoint. go-openai builds the URL as <base>/chat/completions;
	// with a "…/v1" base that becomes /v1/chat/completions, so both paths are served.
	mux.HandleFunc("POST /v1/chat/completions", s.serveChatCompletions)
	mux.HandleFunc("POST /chat/completions", s.serveChatCompletions)
	mux.HandleFunc("GET /models", s.serveModels)
	mux.HandleFunc("POST /__mock/inference/next_tool", s.serveSetNextTool)
	mux.HandleFunc("POST /__mock/inference/next_reply", s.serveSetNextReply)
	mux.HandleFunc("POST /__mock/inference/next_ghost", s.serveSetNextGhost)
	mux.HandleFunc("POST /__mock/inference/next_error", s.serveSetNextError)
	mux.HandleFunc("POST /__mock/inference/next_rate_limit", s.serveSetNextRateLimit)
	mux.HandleFunc("POST /__mock/inference/next_too_large", s.serveSetNextTooLarge)
	mux.HandleFunc("GET /__mock/inference/state", s.serveState)
	mux.HandleFunc("GET /__mock/inference/last_request", s.serveLastRequest)
	mux.HandleFunc("GET /__mock/inference/any_request", s.serveAnyRequest)
	mux.HandleFunc("POST /__mock/inference/reset_requests", s.serveResetRequests)
	mux.HandleFunc("POST /__mock/inference/credit", s.serveSetCredit)
	mux.HandleFunc("GET /__mock/inference/requests_from", s.serveRequestsFrom)
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           mux,
		ReadHeaderTimeout: readHeaderTime,
	}
	s.log.Info("llm-gateway listen", "port", port)
	return srv.ListenAndServe()
}
