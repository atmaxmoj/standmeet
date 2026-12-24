// oauth_client_doc.go —— Client ID Metadata Documents for the MCP OAuth connector's e2e
// (docs/design/mcp-oauth-connector.md, section 5; e2e/test/mcp-oauth-client-document.spec.ts).
//
// A hosted MCP client may identify itself with a URL as its client_id; the instance fetches that
// URL and reads the client's name and redirect URIs from the document there. The document must
// name the same URL as its own client_id. This host serves one that does and one that does not.

package main

import (
	"encoding/json"
	"net/http"
)

const oauthClientRedirect = "https://documented.example.test/callback"

// serveOAuthClientValid —— a correct document: its client_id is the URL it was fetched from.
func (s *server) serveOAuthClientValid(w http.ResponseWriter, r *http.Request) {
	s.writeOAuthClientDoc(w, "http://"+r.Host+r.URL.Path)
}

// serveOAuthClientWrongID —— a document that claims to be another client. An instance that
// accepted it would let any URL speak for any client.
func (s *server) serveOAuthClientWrongID(w http.ResponseWriter, r *http.Request) {
	s.writeOAuthClientDoc(w, "http://"+r.Host+"/oauth-client/someone-else.json")
}

func (s *server) writeOAuthClientDoc(w http.ResponseWriter, clientID string) {
	w.Header().Set("Content-Type", "application/json")
	if err := json.NewEncoder(w).Encode(map[string]any{
		"client_id":     clientID,
		"client_name":   "Documented Hosted App",
		"redirect_uris": []string{oauthClientRedirect},
	}); err != nil {
		s.log.Warn("write oauth client document", "err", err)
	}
}
