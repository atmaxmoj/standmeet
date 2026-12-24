// oauth.go —— the two outside things OAuth on the MCP endpoint needs
// (docs/design/mcp-oauth-connector.md): a short-lived store (Redis) for pending authorization
// requests and one-time codes, and the fetch of a Client ID Metadata Document.

package port

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/redis/go-redis/v9"

	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	"github.com/atmaxmoj/standmeet/internal/infra/httpx"
	owner "github.com/atmaxmoj/standmeet/internal/owner/facade"
)

// RedisStash —— Redis implementation of owner.OAuthStash.
type RedisStash struct{ rdb *redis.Client }

// Put stores value under key for ttl.
func (s RedisStash) Put(ctx context.Context, key, value string, ttl time.Duration) error {
	if err := s.rdb.Set(ctx, key, value, ttl).Err(); err != nil {
		return fmt.Errorf("stash set: %w", err)
	}
	return nil
}

// Get returns the value; ErrOAuthRequestGone when the key is absent or expired.
func (s RedisStash) Get(ctx context.Context, key string) (string, error) {
	return stashed(s.rdb.Get(ctx, key).Result())
}

// Take returns the value and deletes it in one step (GETDEL); ErrOAuthRequestGone when absent.
func (s RedisStash) Take(ctx context.Context, key string) (string, error) {
	return stashed(s.rdb.GetDel(ctx, key).Result())
}

func stashed(value string, err error) (string, error) {
	if errors.Is(err, redis.Nil) {
		return "", owner.ErrOAuthRequestGone
	}
	if err != nil {
		return "", fmt.Errorf("stash get: %w", err)
	}
	return value, nil
}

const (
	clientDocTimeout  = 5 * time.Second
	clientDocMaxBytes = 64 << 10
)

// clientDocFetcher —— reads a Client ID Metadata Document. One attempt, no redirect, a size
// limit, a timeout, and the egress guard: the URL comes from an unauthenticated request, so it
// must not reach a private address. HTTPS only, except a host the owner listed as internal (the
// e2e mock is one).
func clientDocFetcher() func(ctx context.Context, rawURL string) ([]byte, error) {
	client := httpx.NewClient(httpx.Options{
		Timeout: clientDocTimeout, NoRetry: true, BlockInternalEgress: true,
	})
	client.CheckRedirect = func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}
	return func(ctx context.Context, rawURL string) ([]byte, error) {
		if err := checkClientDocURL(rawURL); err != nil {
			return nil, err
		}
		return fetchClientDoc(ctx, client, rawURL)
	}
}

func checkClientDocURL(rawURL string) error {
	u, err := url.Parse(rawURL)
	if err != nil {
		return fmt.Errorf("client document url: %w", err)
	}
	if u.Scheme != "https" && !httpx.IsAllowedInternalHost(u.Hostname()) {
		return errors.New("client document url must be https")
	}
	return nil
}

func fetchClientDoc(ctx context.Context, client *http.Client, rawURL string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, http.NoBody)
	if err != nil {
		return nil, fmt.Errorf("client document request: %w", err)
	}
	resp, derr := client.Do(req)
	if derr != nil {
		return nil, fmt.Errorf("client document fetch: %w", derr)
	}
	body, rerr := readClientDoc(resp)
	if cerr := resp.Body.Close(); cerr != nil && rerr == nil {
		rerr = fmt.Errorf("client document close: %w", cerr)
	}
	return body, rerr
}

func readClientDoc(resp *http.Response) ([]byte, error) {
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("client document fetch: status %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, clientDocMaxBytes))
	if err != nil {
		return nil, fmt.Errorf("client document read: %w", err)
	}
	return body, nil
}

// OAuthDeps —— assembles owner.OAuthDeps, shared by the composition sites (the OAuth endpoints,
// the MCP endpoint's bearer check, the dispatcher's consent and grant ops).
func OAuthDeps(d *deps.Runtime) owner.OAuthDeps {
	return owner.OAuthDeps{
		Repo: d.OAuthRepo, Owners: d.OwnerRepo, Stash: RedisStash{rdb: d.RDB},
		Fetch: clientDocFetcher(), Log: d.Log,
	}
}
