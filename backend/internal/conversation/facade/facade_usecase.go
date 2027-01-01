package conversation

import "github.com/atmaxmoj/standmeet/internal/conversation/usecase"

// Types (impl: usecase).
type (
	// DegradedDeps —— what marking a degraded conversation writes.
	DegradedDeps       = usecase.DegradedDeps
	APIKeyDenialReader = usecase.APIKeyDenialReader
	// AgentOp / AgentToolSource -- the port this domain declares for "a supplier the owner opted
	// in as an agent tool". Named here as well as in usecase because the block loader assembles
	// against it from outside the domain, and outside code reaches a domain only through its
	// facade.
	AgentOp                 = usecase.AgentOp
	AgentToolSource         = usecase.AgentToolSource
	AgentToolSupplierSource = usecase.AgentToolSupplierSource
	CodeIntroResult         = usecase.CodeIntroResult
	ConvDialog              = usecase.ConvDialog
	// ConvEvent -- something that happened during this conversation (a cancel on the card,
	// sending a confirmation letter), F-B-9.
	ConvEvent               = usecase.ConvEvent
	Conversation            = usecase.Conversation
	ConversationsDeps       = usecase.ConversationsDeps
	DialogCitation          = usecase.DialogCitation
	DialogCorpusLookup      = usecase.DialogCorpusLookup
	DialogDeps              = usecase.DialogDeps
	DialogGhost             = usecase.DialogGhost
	Getter                  = usecase.Getter
	Host                    = usecase.Host
	GhostCandidate          = usecase.GhostCandidate
	GhostDeps               = usecase.GhostDeps
	IssueCodeSessionInput   = usecase.IssueCodeSessionInput
	IssueCodeSessionResult  = usecase.IssueCodeSessionResult
	IssuePublicSessionInput = usecase.IssuePublicSessionInput
	MCPServerGetter         = usecase.MCPServerGetter
	MarkWaypointsInput      = usecase.MarkWaypointsInput
	OpenConvForDocInput     = usecase.OpenConvForDocInput
	PageNoteQuery           = usecase.PageNoteQuery
	PolicyGhostInput        = usecase.PolicyGhostInput
	RecordDialogInput       = usecase.RecordDialogInput
	RecordGhostShownInput   = usecase.RecordGhostShownInput
	ReportStore             = usecase.ReportStore
	SkillGetter             = usecase.SkillGetter
	SubjectivityRef         = usecase.SubjectivityRef
	TitledRef               = usecase.TitledRef
	TranscriptBundle        = usecase.TranscriptBundle
	GasGauge                = usecase.GasGauge
	GasQuotaInput           = usecase.GasQuotaInput
	TurnQuotaInput          = usecase.TurnQuotaInput
	VisitorSessionDeps      = usecase.VisitorSessionDeps
	VisitorSkillsDeps       = usecase.VisitorSkillsDeps
	VisitorView             = usecase.VisitorView
	WaypointLedger          = usecase.WaypointLedger
	ConvAccess              = usecase.ConvAccess
)

// How a session stands toward a conversation it names (impl: usecase).
const (
	ConvOwned        = usecase.ConvOwned
	ConvForeign      = usecase.ConvForeign
	ConvSessionEnded = usecase.ConvSessionEnded
)

// Constructors/functions (impl: usecase).
var (
	// EventTypes — conversation.*, ghost.accepted.
	EventTypes = usecase.EventTypes
	// MarkDegraded —— a conversation whose turn ran on a fallback provider or was held.
	MarkDegraded     = usecase.MarkDegraded
	ConversationHeld = usecase.ConversationHeld
	// PrunePeriodicJobs — the scheduled cleanup of idle codeless conversations.
	PrunePeriodicJobs         = usecase.PrunePeriodicJobs
	AcceptGhost               = usecase.AcceptGhost
	BuildAPIKeyRoleSnapshot   = usecase.BuildAPIKeyRoleSnapshot
	BuildCrossConvDigest      = usecase.BuildCrossConvDigest
	BuildProfileFacts         = usecase.BuildProfileFacts
	BuildPageNote             = usecase.BuildPageNote
	BuildGhostContext         = usecase.BuildGhostContext
	ChatBelongsToMember       = usecase.ChatBelongsToMember
	SessionOwnsConversation   = usecase.SessionOwnsConversation
	ConversationAccessOf      = usecase.ConversationAccessOf
	CodeIntro                 = usecase.CodeIntro
	ComposeBasePersona        = usecase.ComposeBasePersona
	ComposeDynamicPersona     = usecase.ComposeDynamicPersona
	EnforceGasQuota           = usecase.EnforceGasQuota
	EnforceTurnQuota          = usecase.EnforceTurnQuota
	ForChat                   = usecase.ForChat
	GetConversationTranscript = usecase.GetConversationTranscript
	GhostTelemetry            = usecase.GhostTelemetry
	IsFullReportDocument      = usecase.IsFullReportDocument
	IssueCodeSession          = usecase.IssueCodeSession
	IssuePublicSession        = usecase.IssuePublicSession
	ListConversations         = usecase.ListConversations
	ListGhostsForConversation = usecase.ListGhostsForConversation
	LoadVisitorView           = usecase.LoadVisitorView
	NewWaypointLedger         = usecase.NewWaypointLedger
	OpenConversationForDoc    = usecase.OpenConversationForDoc
	ParseGhost                = usecase.ParseGhost
	RecordDialog              = usecase.RecordDialog
	// RecordCardEvent -- records what the visitor did on the sandboxed card into this
	// conversation (F-B-9).
	RecordCardEvent      = usecase.RecordCardEvent
	RecordGhostShown     = usecase.RecordGhostShown
	RecordPolicyGhost    = usecase.RecordPolicyGhost
	ReportStyledDocument = usecase.ReportStyledDocument
	SanitizeReportHTML   = usecase.SanitizeReportHTML
	SteeringCandidates   = usecase.SteeringCandidates
	UnvisitedWaypoints   = usecase.UnvisitedWaypoints
)

// Constants (impl: usecase).
const GhostPolicyPrompt = usecase.GhostPolicyPrompt
