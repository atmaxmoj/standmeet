// codes.go — the rules **for** issuing a code / revoking a code / changing quotas,
// themselves.
//
// These three used to be scattered across faces and the composition root:
//
//   - "no role specified → use the owner's public role" only lived on the admin
//     route, so the same operation coming in from MCP had to pass role_id explicitly.
//   - "revoking a code must also clear the visitor sessions it already issued" also
//     only lived on the admin route. Revoking from MCP left the codeholder's token
//     alive, blocked only once the next turn's per-turn check ran.
//   - "a field not mentioned in a quota update keeps its current value" only lived on
//     the MCP side (it read the row back and merged itself), because the SQL
//     underneath blind-writes both columns; the panel always sends the full set so
//     it never hit this, but any caller sending just one field would silently reset
//     the other to "unlimited".
//
// All three are **how the thing is computed**, not how some face presents it, so
// they live in the domain: the same regardless of which entry point they come from.

package usecase

import (
	"context"
	"fmt"
	"log/slog"
	"strings"

	"github.com/atmaxmoj/standmeet/internal/access/entity"
	"github.com/atmaxmoj/standmeet/internal/access/repo"
	"github.com/atmaxmoj/standmeet/internal/infra/events"
	"github.com/atmaxmoj/standmeet/internal/infra/pgstore"
)

// CodesDeps — repos needed by this group of code-issuing use cases. Roles is used to
// fall back to the public role; Sessions is used to clear issued visitor sessions
// when a code is revoked. Log records issuance (owner/code/slug) so a prod code with
// a bad or empty landing slug is diagnosable from the log alone, not by guessing.
type CodesDeps struct {
	Codes    *repo.CodeRepo
	Roles    *repo.RoleRepo
	Sessions *VisitorSessionStore
	Log      *slog.Logger
	Events   events.Recorder // code.issued / code.revoked commit with the row
}

// RecordCodeEvent —— one code.* event on rec (join the write's transaction with With(tx)).
func RecordCodeEvent(ctx context.Context, rec events.Recorder, typ, ownerID, codeID string) error {
	return rec.Record(ctx, ownerID, typ, "code/"+codeID, map[string]string{"code_id": codeID})
}

// IssueCode — issues a code. AssumedRoleID left blank = use the owner's public role
// (the one seeded at the moment of claiming).
func IssueCode(
	ctx context.Context, d CodesDeps, in *repo.CreateCodeInput,
) (entity.Code, error) {
	roleID, err := assumedRoleOrInvited(ctx, d, in.OwnerID, in.AssumedRoleID)
	if err != nil {
		return entity.Code{}, err
	}
	in.AssumedRoleID = roleID
	var code entity.Code
	cerr := pgstore.InTx(ctx, d.Codes.Pool(), func(tx pgstore.Tx) error {
		var werr error
		if code, werr = d.Codes.With(tx).Create(ctx, in); werr != nil {
			return werr
		}
		return RecordCodeEvent(ctx, d.Events.With(tx), CodeIssued, in.OwnerID, code.ID)
	})
	if cerr != nil {
		return entity.Code{}, fmt.Errorf("issue code: %w", cerr)
	}
	// Success shape: the landing slug is the bug-prone field (a null/empty one broke the
	// /c/<slug> path before). Logging it makes a prod regression visible at issue time and
	// lets a scanned /c/<slug> be traced back to this issuance.
	if d.Log != nil {
		d.Log.Info("access code issued",
			"owner_id", in.OwnerID, "code_id", code.ID, "slug", code.Slug,
			"role_id", roleID, "label", code.Label)
	}
	return code, nil
}

// assumedRoleOrInvited — the default role when the owner didn't specify one on this
// code.
//
// The default is `invited`, not public. **Issuing a code is itself an invitation** —
// this is the other half of the owner's own rule: "private content is unreadable
// without a code", which conversely means a codeholder can read the owner's curated
// corpus. public is reserved for the **no-code** path (BYOAI / gate), which reads
// only what's published (F-D-7).
//
// Giving someone only the public-facing slice is still possible: explicitly pick
// `public` on the code. The difference is that becomes a **deliberately chosen**
// decision, not an assumption made on the owner's behalf.
func assumedRoleOrInvited(
	ctx context.Context, d CodesDeps, ownerID, requested string,
) (string, error) {
	if requested != "" {
		return requested, nil
	}
	invited, err := d.Roles.GetByName(ctx, ownerID, entity.InvitedRoleName)
	if err != nil {
		return "", fmt.Errorf("invited role: %w", err)
	}
	return invited.ID(), nil
}

// RevokeCode — revokes a code, and clears the visitor sessions it already issued.
//
// Clearing sessions is the other half of revocation: without it, the codeholder's
// token stays alive, blocked only once the next turn's per-turn check runs. If
// clearing fails we still report only the error's back half — the code itself is
// already revoked, and that layer still blocks it.
func RevokeCode(ctx context.Context, d CodesDeps, ownerID, codeID string) error {
	err := pgstore.InTx(ctx, d.Codes.Pool(), func(tx pgstore.Tx) error {
		if werr := d.Codes.With(tx).Revoke(ctx, ownerID, codeID); werr != nil {
			return werr
		}
		return RecordCodeEvent(ctx, d.Events.With(tx), CodeRevoked, ownerID, codeID)
	})
	if err != nil {
		return fmt.Errorf("revoke code: %w", err)
	}
	if serr := d.Sessions.DeleteByCode(ctx, codeID); serr != nil {
		return fmt.Errorf("revoke code: purge visitor sessions: %w", serr)
	}
	return nil
}

// RevokePageCodes —— revokes every active code bound to a page, with a reason (the page's
// ephemeral bundle expired), recording code.revoked for each and clearing their sessions.
// Idempotent: a code already revoked is skipped.
func RevokePageCodes(ctx context.Context, d CodesDeps, ownerID, pageID, reason string) error {
	var ids []string
	err := pgstore.InTx(ctx, d.Codes.Pool(), func(tx pgstore.Tx) error {
		var werr error
		ids, werr = d.Codes.With(tx).RevokeBoundToPage(ctx, ownerID, pageID, reason)
		if werr != nil {
			return werr
		}
		return recordRevoked(ctx, d.Events.With(tx), ownerID, reason, ids)
	})
	if err != nil {
		return fmt.Errorf("revoke page codes: %w", err)
	}
	for _, id := range ids {
		if serr := d.Sessions.DeleteByCode(ctx, id); serr != nil {
			return fmt.Errorf("revoke page codes: purge visitor sessions: %w", serr)
		}
	}
	return nil
}

// recordRevoked —— code.revoked for each code, with why.
func recordRevoked(
	ctx context.Context, rec events.Recorder, ownerID, reason string, ids []string,
) error {
	for _, id := range ids {
		err := rec.Record(ctx, ownerID, CodeRevoked, "code/"+id,
			map[string]string{"code_id": id, "reason": reason})
		if err != nil {
			return err
		}
	}
	return nil
}

// RotateCode — changes a code's STRING (leak recovery), and purges the visitor sessions it already
// issued. Rotation locks out a LEAK: the old string dies at the DB, and live sessions (keyed by
// code_id, which would otherwise outlive the string change) are cleared too, as RevokeCode does.
// Everything keyed on code_id (embeds, application rows) is untouched. A collision → ErrCodeTaken.
func RotateCode(
	ctx context.Context, d CodesDeps, ownerID, codeID, newCode string,
) (entity.Code, error) {
	trimmed := strings.TrimSpace(newCode)
	if !rotationCodeValid(trimmed) {
		return entity.Code{}, entity.ErrCodeInvalid
	}
	code, err := d.Codes.RotateCode(ctx, ownerID, codeID, trimmed)
	if err != nil {
		return entity.Code{}, fmt.Errorf("rotate code: %w", err)
	}
	if serr := d.Sessions.DeleteByCode(ctx, codeID); serr != nil {
		return entity.Code{}, fmt.Errorf("rotate code: purge visitor sessions: %w", serr)
	}
	if d.Log != nil {
		d.Log.Info("access code rotated", "owner_id", ownerID, "code_id", codeID)
	}
	return code, nil
}

// SetCodeSlug — renames the code's landing path. Sessions stay: the path is a locator, not a
// credential, so a visitor mid-conversation keeps talking and lands on the new path next time.
func SetCodeSlug(
	ctx context.Context, d CodesDeps, ownerID, codeID, slug string,
) (entity.Code, error) {
	clean, verr := entity.OwnerSlug(slug)
	if verr != nil {
		return entity.Code{}, verr
	}
	code, err := d.Codes.SetSlug(ctx, ownerID, codeID, clean)
	if err != nil {
		return entity.Code{}, fmt.Errorf("set code slug: %w", err)
	}
	return code, nil
}

// SetCodeModel — pins the model this code's cards and chat run on, over its provider's own
// (access_codes.model), or clears it with "". The id is a free string: providers like Anthropic
// expose no model list, so it is validated only by the inference call that uses it.
func SetCodeModel(
	ctx context.Context, d CodesDeps, ownerID, codeID, model string,
) (entity.Code, error) {
	code, err := d.Codes.SetModel(ctx, ownerID, codeID, strings.TrimSpace(model))
	if err != nil {
		return entity.Code{}, fmt.Errorf("set code model: %w", err)
	}
	return code, nil
}

// rotationCodeValid — the new code must be a single non-empty URL-safe token (rides in ?code=).
func rotationCodeValid(s string) bool {
	return s != "" && !strings.ContainsAny(s, " \t\n/?#&")
}

// CodePageBinding — one bind request. OnCodeGone is the choice made with the binding: what happens
// to the page when its last code is revoked. "" = the default, entity.PageGoesToTrash.
type CodePageBinding struct {
	OwnerID    string
	CodeID     string
	Slug       string
	OnCodeGone string
}

// SetCodeMicrosite — which page this code opens. Empty slug = unbind, fall back to
// the default visitor chat.
//
// **Does not revoke the session** (unlike RevokeCode): changing what renders isn't
// revoking authorization, and someone mid-conversation shouldn't get kicked out. The
// new destination only applies the next time this code is brought in.
func SetCodeMicrosite(
	ctx context.Context, d CodesDeps, b *CodePageBinding,
) (entity.Code, error) {
	choice, verr := entity.PageOnCodeGone(b.OnCodeGone)
	if verr != nil {
		return entity.Code{}, verr
	}
	code, err := d.Codes.SetMicrosite(ctx, b.OwnerID, b.CodeID, b.Slug, choice)
	if err != nil {
		return entity.Code{}, fmt.Errorf("set code microsite: %w", err)
	}
	return code, nil
}

// CodeQuotaUpdate — changes quotas. Each field has three states: not mentioned =
// keep current value, explicitly empty = unlimited.
//
// The SQL underneath blind-writes both columns, so "not mentioned" must be filled in
// here by reading back the current value — sending one fewer field would otherwise
// clear it, which no caller would ever expect.
type CodeQuotaUpdate struct {
	MaxTurnsPerSession OptionalQuota
	MaxMembers         OptionalQuota
	OwnerID            string
	CodeID             string
}

// OptionalQuota — a tri-state quota: Set=false means the caller didn't mention this
// field.
type OptionalQuota struct {
	Value *int32
	Set   bool
}

// or — falls back to the current value when not mentioned.
func (o OptionalQuota) or(current *int32) *int32 {
	if o.Set {
		return o.Value
	}
	return current
}

// UpdateCodeQuotas — merges then writes. Skips the read-back if both fields were
// mentioned.
func UpdateCodeQuotas(
	ctx context.Context, d CodesDeps, in *CodeQuotaUpdate,
) (entity.Code, error) {
	merged, err := mergedQuotas(ctx, d, in)
	if err != nil {
		return entity.Code{}, err
	}
	code, uerr := d.Codes.UpdateQuotas(
		ctx, in.OwnerID, in.CodeID, merged.turns, merged.members,
	)
	if uerr != nil {
		return entity.Code{}, fmt.Errorf("update code quotas: %w", uerr)
	}
	return code, nil
}

// quotaPair — the two values to write into that blind-write SQL.
type quotaPair struct {
	turns   *int32
	members *int32
}

func mergedQuotas(
	ctx context.Context, d CodesDeps, in *CodeQuotaUpdate,
) (quotaPair, error) {
	if in.MaxTurnsPerSession.Set && in.MaxMembers.Set {
		return quotaPair{
			turns: in.MaxTurnsPerSession.Value, members: in.MaxMembers.Value,
		}, nil
	}
	cur, gerr := d.Codes.GetByID(ctx, in.CodeID)
	if gerr != nil {
		return quotaPair{}, fmt.Errorf("update code quotas: %w", gerr)
	}
	if cur.OwnerID != in.OwnerID {
		return quotaPair{}, entity.ErrCodeInvalid
	}
	return quotaPair{
		turns:   in.MaxTurnsPerSession.or(cur.MaxTurnsPerSession),
		members: in.MaxMembers.or(cur.MaxMembers),
	}, nil
}
