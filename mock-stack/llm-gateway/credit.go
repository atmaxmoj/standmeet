// credit.go —— an account that ran out of credit, and a count of what one key sent.
//
// A real provider refuses every request of an account with no balance, whatever the request says,
// until the owner tops the account up. So the trigger here is the key (by its recorded prefix),
// switched on and off by the test, and not a tag in the message text: the product's own probe
// request carries no tag.
//
// The refusals are the providers' own:
//   - Anthropic answers 400 invalid_request_error "Your credit balance is too low to access the
//     Anthropic API. Please go to Plans & Billing to upgrade or purchase credits."
//   - DeepSeek answers 402 "Insufficient Balance".

package main

import (
	"encoding/json"
	"net/http"
	"sync"
)

const anthropicNoCredit = "Your credit balance is too low to access the Anthropic API. " +
	"Please go to Plans & Billing to upgrade or purchase credits."

// creditBook —— the key prefixes whose account has no credit.
type creditBook struct {
	dry map[string]bool
	mu  sync.Mutex
}

func (c *creditBook) set(prefix string, exhausted bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.dry == nil {
		c.dry = map[string]bool{}
	}
	c.dry[prefix] = exhausted
}

func (c *creditBook) exhausted(r *http.Request) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.dry[authPrefix(r)]
}

// serveSetCredit —— POST /__mock/inference/credit {"auth_prefix":"sk-xxxxx","exhausted":true}
func (s *server) serveSetCredit(w http.ResponseWriter, r *http.Request) {
	var in struct {
		AuthPrefix string `json:"auth_prefix"`
		Exhausted  bool   `json:"exhausted"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil || in.AuthPrefix == "" {
		http.Error(w, "auth_prefix required", http.StatusBadRequest)
		return
	}
	s.credit.set(in.AuthPrefix, in.Exhausted)
	writeJSON(s.log, w, map[string]bool{"ok": true})
}

// refuseNoCreditAnthropic / refuseNoCreditOpenAI —— true when the request was refused.
func (s *server) refuseNoCreditAnthropic(w http.ResponseWriter, r *http.Request) bool {
	if !s.credit.exhausted(r) {
		return false
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusBadRequest)
	writeJSON(s.log, w, map[string]any{
		"type":  "error",
		"error": map[string]string{"type": "invalid_request_error", "message": anthropicNoCredit},
	})
	return true
}

func (s *server) refuseNoCreditOpenAI(w http.ResponseWriter, r *http.Request) bool {
	if !s.credit.exhausted(r) {
		return false
	}
	oaiError(s.log, w, http.StatusPaymentRequired, "Insufficient Balance", "unknown_error")
	return true
}

// serveRequestsFrom —— GET /__mock/inference/requests_from?auth_prefix=sk-xxxxx
// Every recorded request of one key, oldest first: how many the product sent, and how large it
// allowed each answer to be. A count is the only way to see a request that should not exist.
func (s *server) serveRequestsFrom(w http.ResponseWriter, r *http.Request) {
	prefix := r.URL.Query().Get("auth_prefix")
	out := []RequestRecord{}
	s.rec.mu.Lock()
	for i := range s.rec.ring {
		if prefix != "" && s.rec.ring[i].AuthPrefix == prefix {
			out = append(out, s.rec.ring[i])
		}
	}
	s.rec.mu.Unlock()
	writeJSON(s.log, w, map[string]any{"requests": out})
}
