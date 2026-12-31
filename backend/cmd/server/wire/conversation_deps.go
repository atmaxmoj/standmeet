// conversation_deps.go — the conversation domain's deps for the dispatcher.

package wire

import (
	"github.com/atmaxmoj/standmeet/cmd/server/deps"
	conversation "github.com/atmaxmoj/standmeet/internal/conversation/facade"
	corpus "github.com/atmaxmoj/standmeet/internal/corpus/facade"
)

// conversationDepsOf — the transcript needs to read back the body of cited entries, so the
// corpus repo is passed along with it.
func conversationDepsOf(d *deps.Runtime) conversation.OpsConversations {
	return conversation.OpsConversations{
		Chats: conversation.ConversationsDeps{
			Chats: d.ChatRepo, Wiki: d.WikiRepo, Writing: d.WritingRepo,
			Output:       d.OutputRepo,
			Subjectivity: corpus.NewSubjectivityCiteResolver(d.SubjectivityRepo),
		},
		Ghosts: conversation.GhostDeps{Repo: d.GhostRepo, Events: d.Recorder()},
		Corpus: corpusDepsOf(d),
		Log:    d.Log,
		Where:  originOf(d),
	}
}

// originOf — an address's country and network owner, from the bundled databases. Either
// database may be absent (nil): that half is then empty.
func originOf(d *deps.Runtime) func(ip string) (string, string) {
	return func(ip string) (string, string) {
		country, org := "", ""
		if d.Geo != nil {
			country = d.Geo.Lookup(ip).Country
		}
		if d.ASNs != nil {
			_, org = d.ASNs.AS(ip)
		}
		return country, org
	}
}
