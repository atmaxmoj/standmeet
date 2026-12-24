// oauth_internal_test.go —— the pure rules of OAuth on the MCP endpoint
// (docs/design/mcp-oauth-connector.md): which redirect URI a client may use, which scopes a
// connector may get, and the PKCE check. The flow itself is driven end to end by
// e2e/test/mcp-oauth-*.spec.ts.

package usecase

import (
	"crypto/sha256"
	"encoding/base64"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestRedirectAllowed(t *testing.T) {
	t.Parallel()
	hosted := []string{"https://claude.ai/cb"}
	local := []string{"http://localhost/cb"}
	cases := []struct {
		name       string
		got        string
		registered []string
		want       bool
	}{
		{"exact https", "https://claude.ai/cb", hosted, true},
		{"https with another path", "https://claude.ai/other", hosted, false},
		{"https on a look-alike host", "https://claude.ai.evil.test/cb", hosted, false},
		{"https never ignores the port", "https://claude.ai:8443/cb", hosted, false},
		{"loopback on any port", "http://localhost:38291/cb", local, true},
		{"loopback with another path", "http://localhost:38291/steal", local, false},
		{"localhost is not 127.0.0.1", "http://127.0.0.1:38291/cb", local, false},
		{"a public host is not loopback", "http://example.test:38291/cb", local, false},
	}
	for _, c := range cases {
		require.Equal(t, c.want, redirectAllowed(c.registered, c.got), c.name)
	}
}

func TestValidRedirectURI(t *testing.T) {
	t.Parallel()
	require.True(t, validRedirectURI("https://chatgpt.com/connector_platform_oauth_redirect"))
	require.True(t, validRedirectURI("http://127.0.0.1/callback"))
	require.False(t, validRedirectURI("http://example.test/callback"), "plain http off loopback")
	require.False(t, validRedirectURI("https://example.test/cb#frag"), "a fragment")
	require.False(t, validRedirectURI("javascript:alert(1)"), "no host")
	require.False(t, validRedirectList(nil), "a client needs a redirect URI")
}

func TestConnectorScopes(t *testing.T) {
	t.Parallel()
	require.Equal(t, []string{"read"}, grantableScopes(""), "nothing asked means read")
	require.Equal(t, []string{"read", "write"}, grantableScopes("write read"))
	require.Equal(t, []string{"read", "write"},
		grantableScopes("read write destructive credential authority spend egress"),
		"a connector's ceiling is read + write")
	require.Equal(t, []string{"read"}, grantableScopes("destructive"),
		"only ungrantable classes asked: read, never the class asked")

	require.Equal(t, []string{"read"}, narrowScopes([]string{"read", "write"}, []string{"read"}))
	require.Equal(t, []string{"read"}, narrowScopes([]string{"read"}, []string{"read", "write"}),
		"the owner cannot grant more than was asked")
}

func TestPKCE(t *testing.T) {
	t.Parallel()
	const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])

	require.True(t, pkceMatches(verifier, challenge))
	require.False(t, pkceMatches(verifier+"x", challenge))
	require.False(t, pkceMatches("", challenge), "no verifier")
	require.False(t, pkceMatches(challenge, challenge), "the challenge is not its own verifier")
}
