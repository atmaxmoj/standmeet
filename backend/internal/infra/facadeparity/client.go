// client.go —— who sent this call, for a record the owner reads.

package facadeparity

import "context"

// clientKey —— the context key for the caller's name. Package-private: WithClient is the only
// way in.
type clientKey struct{}

// WithClient —— name the caller of this call: a key's label, or a connected app's name. It is a
// label for the owner's records. It grants nothing and no check reads it.
func WithClient(ctx context.Context, name string) context.Context {
	return context.WithValue(ctx, clientKey{}, name)
}

// ClientFrom —— the caller's name; "" when the face did not name one (the admin panel).
func ClientFrom(ctx context.Context) string {
	name, ok := ctx.Value(clientKey{}).(string)
	if !ok {
		return ""
	}
	return name
}
