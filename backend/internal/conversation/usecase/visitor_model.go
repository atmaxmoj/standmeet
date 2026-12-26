// visitor_model.go —— which MODEL a visitor session runs on, when the owner pinned one over the
// provider's own. Frozen into the session next to its provider.

package usecase

import (
	"context"
	"fmt"

	access "github.com/atmaxmoj/standmeet/internal/access/facade"
)

// chatFeature —— visitor chat's name in the owner's feature→model pins (features.set_model).
const chatFeature = "chat"

// featureModels —— the owner's pins: the role's own, else the global one, else "".
type featureModels interface {
	FeatureModelFor(ctx context.Context, ownerID, roleID, feature string) (string, error)
}

// codeChatModel —— the code outranks its role: its own model, else its own provider's model (a pin
// made for another provider may not exist there), else the role's pin.
func codeChatModel(
	ctx context.Context, deps *VisitorSessionDeps, code *access.Code, roleID string,
) (string, error) {
	if code.Model != "" || code.ProviderID != "" {
		return code.Model, nil
	}
	return roleChatModel(ctx, deps, code.OwnerID, roleID)
}

func roleChatModel(
	ctx context.Context, deps *VisitorSessionDeps, ownerID, roleID string,
) (string, error) {
	if deps.FeatureModels == nil {
		return "", nil
	}
	model, err := deps.FeatureModels.FeatureModelFor(ctx, ownerID, roleID, chatFeature)
	if err != nil {
		return "", fmt.Errorf("chat model pin: %w", err)
	}
	return model, nil
}

// runsOn —— the provider a session is frozen onto, and the model pinned over it.
type runsOn struct{ providerID, model string }

// publicRunsOn —— a session without a code follows the public role.
func publicRunsOn(
	ctx context.Context, deps *VisitorSessionDeps, ownerID string, public *access.RoleSnapshot,
) (runsOn, error) {
	providerID, err := resolveSessionProviderID(ctx, deps, ownerID, public.ProviderID())
	if err != nil {
		return runsOn{}, err
	}
	model, err := roleChatModel(ctx, deps, ownerID, public.RoleID())
	return runsOn{providerID: providerID, model: model}, err
}
