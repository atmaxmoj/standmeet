// thinking.go —— a model that thinks before it answers, unless the request turns thinking off.
//
// Claude 5.5 Haiku thinks by default, and its thinking tokens share max_tokens with the answer:
// the screen assistant's 800-token card came back as one thinking block and stop_reason
// max_tokens — no text at all (prod, 2026-10-20). A mock that always answers is politer than
// that ([[stand-in-is-politer-than-reality]]), so a test opts into the real behaviour:
//
//	[[thinks-first]]  —— in the request text: unless the request carries
//	                     "thinking":{"type":"disabled"}, the reply is one thinking block that
//	                     uses the whole budget, then stop_reason max_tokens, and no text. A model
//	                     that always thinks writes text only with budget left over for it.
package main

import (
	"net/http"
	"strings"
)

const thinksFirstMarker = "[[thinks-first]]"

// alwaysThinksTokens —— what a model that cannot turn thinking off spends on it before its text.
const alwaysThinksTokens = 1000

// alwaysThinks —— Sonnet 5.6: thinking cannot be turned off.
func (r *MessagesReq) alwaysThinks() bool { return strings.Contains(r.Model, "sonnet-5-6") }

// rejectThinkingOff —— Sonnet 5.6 answers 400 to any thinking type but "adaptive" (seen live,
// 2026-12-25). Returns true when it wrote that answer.
func rejectThinkingOff(w http.ResponseWriter, req *MessagesReq) bool {
	if !req.alwaysThinks() || req.Thinking == nil || req.Thinking.Type == "adaptive" {
		return false
	}
	http.Error(w, `{"type":"error","error":{"type":"invalid_request_error",`+
		`"message":"thinking cannot be turned off for this model"}}`, http.StatusBadRequest)
	return true
}

// thinkingField —— the request's `thinking` object ({"type":"disabled"|"enabled"|"adaptive"}).
type thinkingField struct {
	Type string `json:"type"`
}

// thinksFirst —— this request gets the thinking-only reply.
func (r *MessagesReq) thinksFirst() bool {
	off := r.Thinking != nil && r.Thinking.Type == "disabled"
	if r.alwaysThinks() {
		off = r.MaxTokens > alwaysThinksTokens
	}
	return !off && strings.Contains(r.markerText(), thinksFirstMarker)
}

// emitThinkingOnly —— one thinking block, then the budget runs out.
func emitThinkingOnly(s *sseWriter) error {
	if err := s.send("content_block_start", map[string]any{
		"type": "content_block_start", "index": 0,
		"content_block": map[string]any{"type": "thinking", "thinking": ""},
	}); err != nil {
		return err
	}
	if err := s.send("content_block_delta", map[string]any{
		"type": "content_block_delta", "index": 0,
		"delta": map[string]any{"type": "thinking_delta", "thinking": "Let me weigh the notes first…"},
	}); err != nil {
		return err
	}
	if err := s.send("content_block_stop", map[string]any{
		"type": "content_block_stop", "index": 0,
	}); err != nil {
		return err
	}
	if err := emitMessageDelta(s, stopMaxTokens); err != nil {
		return err
	}
	return emitMessageStop(s)
}
