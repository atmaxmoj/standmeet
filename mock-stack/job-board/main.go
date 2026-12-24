// external-mock —— test-only HTTP server serving captured job-board fixtures.
//
// Started by docker-compose.dev.yml alongside the backend; backend env vars
// (GREENHOUSE_BASE_URL, LEVER_BASE_URL, ...) point at this server so e2e
// runs don't hit real Greenhouse/Lever/Ashby/etc. Fixtures live in
// e2e/fixtures/job-boards/{kind}/*.day1.{json|rss}, mounted as /fixtures
// inside the container.
//
// Routes (mirror real upstream URL shape so adapter URL-building works):
//
//	GET  /greenhouse/v1/boards/{company}/jobs?content=true
//	GET  /lever/v0/postings/{company}?mode=json
//	GET  /ashby/posting-api/job-board/{slug}
//	GET  /remoteok/api
//	GET  /wwr/categories/{slug}.rss
//	GET  /hn/v0/user/whoishiring.json
//	GET  /hn/v0/item/{id}.json
//
// Admin / test-control routes:
//
//	POST /__mock/set_day?kind=greenhouse&day=2
//	  → switch a kind's served day; tests use day=2 to simulate "next day"
//	    where day1 ids drop off + new ids appear (per day2 derivation rule)
//	POST /__mock/set_delay?prefix=/jsonld/&ms=8000
//	  → answer every request under prefix ms later (ms=0 clears); a slow upstream
//	GET  /__mock/state
//	  → JSON dump of current day per kind (debug)
//	POST /__mock/reset
//	  → reset all days back to 1
//
// day2 isn't a separate fixture on disk in v1 —— it's *derived* from day1
// at serve time by skipping the first 2 entries and appending 2 synthetic
// ones (with predictable ids `mockday2-1`, `mockday2-2`). Specs assert on
// these synthetic ids. Keeping derivation in code means fixtures stay
// single-source-of-truth (just day1 from `make capture-job-fixtures`).
package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	defaultPort    = "9000"
	defaultRoot    = "/fixtures"
	jobBoardSubdir = "job-boards"
	marketSubdir   = "marketplace"
	readHeaderTime = 5 * time.Second
	dayTwo         = 2
	syntheticDay2A = "mockday2-1"
	syntheticDay2B = "mockday2-2"
	dropFromFront  = 2
	jsonExt        = "json"
	rssExt         = "rss"
	jsonMIME       = "application/json"
	// workdayMaxLimit —— 真 Workday CXS 的每页上限。量出来的，不是猜的：
	// `redhat` / `nvidia` 两个真租户上 `limit:20` → 200、`limit:21` → 400。
	workdayMaxLimit = 20
)

func main() {
	port := flag.String("port", envOr("PORT", defaultPort), "listen port")
	root := flag.String("fixtures", envOr("FIXTURES_DIR", defaultRoot), "fixtures dir")
	flag.Parse()
	log := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	srv := newServer(*root, log)
	if err := srv.run(*port); err != nil {
		log.Error("server exit", "err", err)
		os.Exit(1)
	}
}

// state holds per-kind current day and per-path-prefix delays (mutable, guarded by mu).
type state struct {
	day   map[string]int
	delay map[string]time.Duration
	// throttle —— "<path>@<offset>" → how many more times that page answers 429 (job-loop
	// roadmap 4.3.a: a board that asks us to slow down mid-walk).
	throttle map[string]int
	mu       sync.RWMutex
}

func (s *state) setThrottle(key string, times int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.throttle[key] = times
}

// takeThrottle —— whether this page answers 429 now (and one fewer time after).
func (s *state) takeThrottle(key string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.throttle[key] <= 0 {
		return false
	}
	s.throttle[key]--
	return true
}

// goneKey —— the throttle-map key for a path that answers 404 until /__mock/reset.
func goneKey(path string) string { return path + "@gone" }

func (s *state) isGone(path string) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.throttle[goneKey(path)] > 0
}

func (s *state) setDelay(prefix string, d time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if d <= 0 {
		delete(s.delay, prefix)
		return
	}
	s.delay[prefix] = d
}

// delayFor —— the delay armed for the first prefix that path starts with (0 = none).
func (s *state) delayFor(path string) time.Duration {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for p, d := range s.delay {
		if strings.HasPrefix(path, p) {
			return d
		}
	}
	return 0
}

func (s *state) get(kind string) int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if d, ok := s.day[kind]; ok {
		return d
	}
	return 1
}

func (s *state) setDay(kind string, d int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.day[kind] = d
}

func (s *state) reset() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.day = map[string]int{}
	s.delay = map[string]time.Duration{}
	s.throttle = map[string]int{}
}

func (s *state) snapshot() map[string]int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make(map[string]int, len(s.day))
	maps.Copy(out, s.day)
	return out
}

type server struct {
	st        *state
	log       *slog.Logger
	inference inferenceQueue
	root      string
	gcal      gcalState
	sendgrid  sendgridState
	caldav    caldavState
}

func newServer(root string, log *slog.Logger) *server {
	return &server{
		st:   &state{day: map[string]int{}, delay: map[string]time.Duration{}, throttle: map[string]int{}},
		log:  log,
		root: root,
	}
}

// logRequests —— 每个入站请求记 method+path（调试用：看清消费侧到底打哪个端点）。
func (s *server) logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		s.log.Info("mock request", "method", r.Method, "path", r.URL.Path)
		// A slow upstream (set_delay): hold the answer, or give up when the caller does.
		if d := s.st.delayFor(r.URL.Path); d > 0 {
			select {
			case <-time.After(d):
			case <-r.Context().Done():
				return
			}
		}
		// A board taken down after it was registered (/__mock/gone).
		if s.st.isGone(r.URL.Path) {
			http.NotFound(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *server) run(port string) error {
	mux := http.NewServeMux()
	s.routes(mux)
	handler := s.logRequests(mux)
	// https 面(见 tls.go)。素材那条路只认 https —— 那个守卫是对的,所以这个替身得
	// 真的会 https,而不是把守卫放宽。证书在监听前签好写出,healthcheck 一通就能用。
	if tlsPort, tlsDir := os.Getenv("TLS_PORT"), os.Getenv("TLS_DIR"); tlsPort != "" && tlsDir != "" {
		pair, terr := s.prepareTLS(tlsDir)
		if terr != nil {
			return terr
		}
		go func() {
			if err := s.serveTLS(handler, tlsPort, tlsDir, pair); err != nil {
				s.log.Error("tls listener exit", "err", err)
			}
		}()
	}
	addr := ":" + port
	s.log.Info("external-mock listening", "addr", addr, "root", s.root)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: readHeaderTime,
	}
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("listen: %w", err)
	}
	return nil
}

func (s *server) routes(mux *http.ServeMux) {
	webhookSinkRoutes(mux)
	telegramRoutes(mux)
	mux.HandleFunc("GET /greenhouse/v1/boards/{company}/jobs", s.serveGreenhouse)
	mux.HandleFunc("GET /greenhouse/v1/boards/{company}/jobs/{id}", s.serveGreenhouseJob)
	mux.HandleFunc("GET /lever/v0/postings/{company}", s.serveLever)
	mux.HandleFunc("GET /ashby/posting-api/job-board/{slug}", s.serveAshby)
	mux.HandleFunc("GET /remoteok/api", s.serveRemoteOK)
	// Remote-job aggregators + Recruitee (2026-09). Fixed fixture slugs; the
	// adapters' query strings (?count=, ?limit=) are ignored by path routing.
	mux.HandleFunc("GET /jobicy/api/v2/remote-jobs", s.serveJobicy)
	mux.HandleFunc("GET /remotive/api/remote-jobs", s.serveRemotive)
	mux.HandleFunc("GET /himalayas/jobs/api", s.serveHimalayas)
	mux.HandleFunc("GET /working_nomads/api/exposed_jobs/{$}", s.serveWorkingNomads)
	mux.HandleFunc("GET /recruitee/api/offers/{$}", s.serveRecruitee)
	// Generic schema.org JobPosting JSON-LD: a sitemap of detail URLs + detail
	// pages that embed a JobPosting ld+json block (the long-tail ingester).
	mux.HandleFunc("GET /jsonld/sitemap.xml", s.serveJSONLDSitemap)
	mux.HandleFunc("GET /jsonld/jobs/{id}", s.serveJSONLDDetail)
	// Go 1.22+ ServeMux wildcards must terminate at end-of-segment, so we
	// can't use `{slug}.rss`. Match the whole filename and strip .rss in
	// the handler.
	mux.HandleFunc("GET /wwr/categories/{filename}", s.serveWWR)
	mux.HandleFunc("GET /hn/v0/user/whoishiring.json", s.serveHNUser)
	// Same wildcard-suffix issue as WWR — match full filename, strip in handler.
	mux.HandleFunc("GET /hn/v0/item/{filename}", s.serveHNItem)
	// JBA (Feashliaa) chunked archive；适配器只 GET 这两条路径。
	mux.HandleFunc("GET /jba/data/chunks/{filename}", s.serveJBA)
	// J.6b: Workday CXS + BambooHR careers/list (跟 ATS 真 endpoint 同 path)。
	mux.HandleFunc("POST /workday/wday/cxs/{tenant}/{site}/jobs", s.serveWorkday)
	mux.HandleFunc("GET /bamboohr/careers/list", s.serveBambooHR)
	// Workable SPI jobs (authed): Bearer token required, wrong/missing → 401.
	mux.HandleFunc("GET /smartrecruiters/v1/companies/{company}/postings", s.serveSmartRecruiters)
	mux.HandleFunc("GET /workable/spi/v3/accounts/{company}/jobs", s.serveWorkable)
	mux.HandleFunc("GET /oops", s.serveOops)

	// 素材托管方的替身:owner 的图在别人家,后端按 https 地址去取。
	// 三条"故意不对"的路径给取回那一步的守卫用 —— 只测 happy path 的守卫等于没有。
	// bulk 单列:它要流式发指定量的字节(?mb=&type=),不能塞进按文件名查表的那条。
	mux.HandleFunc("GET /media/bulk", s.serveMediaBulk)
	mux.HandleFunc("GET /media/{filename}", s.serveMedia)

	// 厂商发布 OpenAPI 文档的替身。**没有它,「从 URL 抓 spec」的 happy path 一条 e2e 都没有** ——
	// 现有两处用到抓取的用例走的都是失败场景(不可达 / 被出站策略挡),于是「抓回来的文档能不能
	// 真的装配成连接器」从来没人走过。F-C-25 就活在那条缝里。
	//
	// 这份文档**故意不声明 servers**:真厂商文档常常如此(Cal.com v2 写的就是 `"servers": []`),
	// 而 owner 只能在面板上补 base URL。一条守卫因此能覆盖整段真实旅程:抓 → 被拒并点名 →
	// 补 base URL → 出候选 → 装配。
	mux.HandleFunc("GET /vendor-openapi/no-servers.json", s.serveVendorSpecNoServers)
	mux.HandleFunc("GET /vendor-openapi/too-big.json", s.serveVendorSpecTooBig)
	// Client ID Metadata Documents for the MCP OAuth connector (oauth_client_doc.go).
	mux.HandleFunc("GET /oauth-client/valid.json", s.serveOAuthClientValid)
	mux.HandleFunc("GET /oauth-client/wrong-id.json", s.serveOAuthClientWrongID)

	mux.HandleFunc("POST /__mock/set_day", s.adminSetDay)
	mux.HandleFunc("POST /__mock/set_delay", s.adminSetDelay)
	mux.HandleFunc("GET /__mock/state", s.adminState)
	mux.HandleFunc("POST /__mock/reset", s.adminReset)
	mux.HandleFunc("POST /__mock/throttle", s.adminThrottle)
	mux.HandleFunc("POST /__mock/gone", s.adminGone)
	mux.HandleFunc("POST /__mock/npm/republish", s.adminNpmRepublish)
	mux.HandleFunc("POST /__mock/npm/corrupt", s.adminNpmCorrupt)

	// skill-marketplace mocks — the backend marketplace package's
	// GitHub + SkillsMP clients point here in dev/e2e.
	mux.HandleFunc("GET /marketplace/github/contents/skills", s.serveMarketplaceGitHub)
	mux.HandleFunc("GET /marketplace/skillsmp/skills/search", s.serveMarketplaceSkillsMP)
	// #48-3 install: SKILL.md fetch endpoints (per-skill detail).
	mux.HandleFunc("GET /marketplace/github/contents/skills/{id}/SKILL.md", s.serveMarketplaceGitHubSkillMD)
	mux.HandleFunc("GET /marketplace/skillsmp/skills/{id}", s.serveMarketplaceSkillsMPSkillMD)
	// dsh block marketplace (npm mock): search, package doc, generated tarball. More-specific
	// paths first so the {id...} package catch-all doesn't shadow them.
	mux.HandleFunc("GET /npm/-/v1/search", s.serveNpmSearch)
	mux.HandleFunc("GET /npm/tarball/{id...}", s.serveNpmTarball)
	mux.HandleFunc("GET /npm/{id...}", s.serveNpmPackage)

	// OCI registry mock —— /admin/system 的「有没有新版」。真实对象是 ghcr.io;
	// STANDMEET_RELEASE_REGISTRY 在 dev/e2e 指到这里。
	mux.HandleFunc("GET /registry/token", s.serveRegistryToken)
	mux.HandleFunc("GET /registry/v2/{owner}/{repo}/tags/list", s.serveRegistryTags)

	// Google Calendar OAuth + API + FreeBusy mocks. Backend's
	// internal/gcal package points GOOGLE_OAUTH_BASE_URL and
	// GOOGLE_CALENDAR_BASE_URL at these in dev/e2e.
	mux.HandleFunc("GET /google-oauth/auth", s.serveOAuthAuth)
	mux.HandleFunc("POST /google-oauth/token", s.serveOAuthToken)
	const insertRoute = "POST /google-calendar/calendars/{calendarId}/events"
	mux.HandleFunc(insertRoute, s.serveCalendarEventsInsert)
	const deleteRoute = "DELETE /google-calendar/calendars/{calendarId}/events/{eventId}"
	mux.HandleFunc(deleteRoute, s.serveCalendarEventsDelete)
	mux.HandleFunc("POST /google-calendar/freeBusy", s.serveCalendarFreeBusy)
	// /__mock/gcal/* — control endpoints e2e specs use to seed busy
	// fixtures and inspect inserted events.
	mux.HandleFunc("POST /__mock/gcal/set_busy", s.serveMockSetBusy)
	mux.HandleFunc("POST /__mock/gcal/set_freebusy_raw", s.serveMockSetFreeBusyRaw)
	mux.HandleFunc("POST /__mock/gcal/set_event_shape", s.serveMockSetEventShape)
	mux.HandleFunc("POST /__mock/gcal/revoke", s.serveMockGCalRevoke)
	mux.HandleFunc("POST /__mock/gcal/reset", s.serveMockGCalReset)
	// happy-matrix 上传的 openapi calendar spec：servers 指 /__mock/gcal，paths /freeBusy /events。
	// 复用同一套 gcal 处理器 + 同一份事件状态（getEvents 控制端点也读它），归一到一个日历 mock。
	mux.HandleFunc("POST /__mock/gcal/freeBusy", s.serveCalendarFreeBusy)
	mux.HandleFunc("POST /__mock/gcal/events", s.serveCalendarEventsInsert)
	// 上传 spec 自带的 oauth2 端点（combo 1）：authorize（浏览器跳）+ token（后端换），复用同一 mock。
	mux.HandleFunc("GET /__mock/gcal/authorize", s.serveOAuthAuth)
	mux.HandleFunc("POST /__mock/gcal/token", s.serveOAuthToken)
	// 上传 spec 的 openapi mail（combo 4）：POST /send，mock 经 SMTP 转投 Mailpit，让消费侧能查到。
	mux.HandleFunc("POST /__mock/mailapi/send", s.serveMailAPISend)
	mux.HandleFunc("POST /__mock/mailapi/send-form", s.serveMailAPISendForm)
	// programmable OAuth control plane (connect-flow §8 区 D): 编程 dance 结局 + 读记录（GET 触发）。
	mux.HandleFunc("GET /__mock/oauth/program", s.serveOAuthProgram)
	mux.HandleFunc("GET /__mock/oauth/reset", s.serveOAuthRecordReset)
	mux.HandleFunc("GET /__mock/oauth/last_authorize", s.serveOAuthLastAuthorize)
	mux.HandleFunc("GET /__mock/oauth/token_call_count", s.serveOAuthTokenCallCount)
	// CRM-ish SaaS mock (#155 §3 agent-tool exposure): binding-less openapi connector 落点
	mux.HandleFunc("GET /crm/contacts", s.serveCRMContacts)
	mux.HandleFunc("POST /crm/contacts/search", s.serveCRMContactSearch)
	mux.HandleFunc("POST /crm/deals", s.serveCRMDealCreate)
	// SendGrid-style mail mock (#155 §8 openapi-mail)
	mux.HandleFunc("POST /__mock/sendgrid/mail/send", s.serveSendGridSend)
	mux.HandleFunc("GET /__mock/sendgrid/sent", s.serveSendGridSent)
	mux.HandleFunc("POST /__mock/sendgrid/fail", s.serveSendGridFail)
	mux.HandleFunc("POST /__mock/sendgrid/reset", s.serveSendGridReset)
	// consume-time SSRF probe: benign base, 302s to cloud-metadata at call time (#155 §8-H)
	mux.HandleFunc("/__mock/ssrf/redirect-internal/", s.serveSSRFRedirectInternal)
	// CalDAV server mock (#155 §8 provider-agnostic): per-connector collection + control plane
	mux.HandleFunc("REPORT /caldav/{coll}", s.serveCalDAVReport)
	mux.HandleFunc("PROPFIND /caldav/{coll}", s.serveCalDAVPropfind)
	mux.HandleFunc("PUT /caldav/{coll}/{file}", s.serveCalDAVPut)
	mux.HandleFunc("DELETE /caldav/{coll}/{file}", s.serveCalDAVDelete)
	mux.HandleFunc("GET /__mock/caldav/{coll}/events", s.serveCalDAVEvents)
	mux.HandleFunc("POST /__mock/caldav/{coll}/fail", s.serveCalDAVFail)
	mux.HandleFunc("POST /__mock/caldav/{coll}/set_busy", s.serveCalDAVSetBusy)
	mux.HandleFunc("POST /__mock/caldav/{coll}/reset", s.serveCalDAVReset)
	mux.HandleFunc("GET /__mock/gcal/events", s.serveMockGCalEvents)
	mux.HandleFunc("GET /__mock/gcal/deleted_events", s.serveMockGCalDeletedEvents)
	mux.HandleFunc("GET /__mock/gcal/token_call_count", s.serveMockGCalTokenCount)
	mux.HandleFunc("POST /__mock/gcal/reset_token_count", s.serveMockResetTokenCount)
	mux.HandleFunc("POST /__mock/gcal/fail", s.serveMockGCalFail)
	mux.HandleFunc("POST /__mock/gcal/token_fault", s.serveMockGCalTokenFault)
	// /__mock/inference/* —— mock LLM scripting bridge for backend's
	// MockProvider. Tests POST {name,args} to /next_tool; backend GETs
	// /take_next_tool before each Stream and clears the queue atomically.
	mux.HandleFunc("POST /__mock/inference/next_tool", s.serveMockSetNextTool)
	mux.HandleFunc("GET /__mock/inference/take_next_tool", s.serveMockTakeNextTool)
	mux.HandleFunc("POST /__mock/inference/next_reply", s.serveMockSetNextReply)
	mux.HandleFunc("GET /__mock/inference/take_next_reply", s.serveMockTakeNextReply)
}

func (s *server) serveGreenhouse(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "greenhouse", r.PathValue("company"), greenhouseDay2)
}

// serveGreenhouseJob —— one posting (job-loop roadmap 4.2.b liveness, 5.4.a form): the posting as
// the board lists it today — a posting the board no longer lists answers 404, as Greenhouse does
// for a closed one — with the board's form ({company}.questions.day1.json, the same for every
// posting on that board) when the board has one.
func (s *server) serveGreenhouseJob(w http.ResponseWriter, r *http.Request) {
	board, err := s.readFixture("greenhouse", r.PathValue("company"), jsonExt)
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	if s.st.get("greenhouse") == dayTwo {
		board = greenhouseDay2(board)
	}
	job, ok := greenhouseJobByID(board, r.PathValue("id"))
	if !ok {
		s.notFound(w, r, fmt.Errorf("greenhouse job %s not on the board", r.PathValue("id")))
		return
	}
	if form, ferr := s.readFixture("greenhouse", r.PathValue("company")+".questions", jsonExt); ferr == nil {
		var q struct {
			Questions json.RawMessage `json:"questions"`
		}
		if json.Unmarshal(form, &q) == nil {
			job["questions"] = q.Questions
		}
	}
	out, _ := json.Marshal(job)
	w.Header().Set("Content-Type", jsonMIME)
	writeBody(s.log, w, out)
}

// greenhouseJobByID —— the posting with this id on a board fixture.
func greenhouseJobByID(board []byte, id string) (map[string]json.RawMessage, bool) {
	var b struct {
		Jobs []map[string]json.RawMessage `json:"jobs"`
	}
	if json.Unmarshal(board, &b) != nil {
		return nil, false
	}
	for _, j := range b.Jobs {
		if strings.Trim(string(j["id"]), `"`) == id {
			return j, true
		}
	}
	return nil, false
}

func (s *server) serveLever(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "lever", r.PathValue("company"), leverDay2)
}

// workableSPIToken —— the fixed Bearer token the Workable SPI fixture expects (e2e passes it as the
// owner's api_token). A wrong/missing token 401s, exercising the adapter's real authed path.
const workableSPIToken = "wk-spi-secret-token"

// serveWorkable —— 坏 token 时**照真 Workable 的样子**回：**302 → `/oops`**，
// 那是一张 HTML 页，不是 401 JSON（2026-08-16 用一把假 token 直接问过
// `apply.workable.com/spi/v3/accounts/anthropic/jobs`：`HTTP/2 302`、
// `location: /oops`、`content-type: text/plain`）。
//
// 这里原来回的是一个体面的 401 JSON —— 比真实世界客气，于是「错 token 会怎样」
// 这条 check 在 CI 上永远看起来是对的，而真环境里 owner 收到的是
// 「upstream schema mismatch: invalid character '<'」（F-E-17）。
func (s *server) serveWorkable(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer "+workableSPIToken {
		http.Redirect(w, r, "/oops", http.StatusFound)
		return
	}
	s.serveJSONKind(w, r, "workable", r.PathValue("company"), nil)
}

// smartRecruitersMaxLimit —— 真 SmartRecruiters 的每页上限。量出来的，不是猜的：
// 2026-08-16 请求 `?limit=200`，响应体里回的是 `"limit":100` —— **它悄悄压到 100**，
// 既不报错也不说自己压过。所以「一次要 200 条」这种写法拿到的其实是前 100 条。
const smartRecruitersMaxLimit = 100

// pagedCompany —— 合成一家「岗位多到必须翻页」的公司。
//
// 为什么合成而不是再摆一份夹具：要逼出翻页，fixture 得超过 100 条 —— 那是一百多行
// 只为凑数的 JSON，读的人一行也不会看。这里合成的是**形状**（跟 visa.day1.json 同构），
// 数量才是判据。跟这个 mock 早就在做的 day2 派生同一个理由：让磁盘上的夹具保持单一来源。
const (
	pagedCompany  = "pagedco"
	pagedPostings = 137
)

// serveSmartRecruiters —— GET /v1/companies/{company}/postings?limit&offset。
// **照厂商的规矩答**：limit 超过 100 悄悄压到 100（不是报错），offset 真翻页，
// `totalFound` 报全集大小。没有这三条，adapter「只取第一页」的静默截断在 CI 里看不出来（F-E-16）。
func (s *server) serveSmartRecruiters(w http.ResponseWriter, r *http.Request) {
	limit := min(queryInt(r, "limit", smartRecruitersMaxLimit), smartRecruitersMaxLimit)
	offset := queryInt(r, "offset", 0)
	all, err := s.smartRecruitersAll(r.PathValue("company"))
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	start := min(max(offset, 0), len(all))
	end := min(start+limit, len(all))
	body, merr := json.Marshal(struct {
		Content    []json.RawMessage `json:"content"`
		Offset     int               `json:"offset"`
		Limit      int               `json:"limit"`
		TotalFound int               `json:"totalFound"`
	}{Content: all[start:end], Offset: start, Limit: limit, TotalFound: len(all)})
	if merr != nil {
		s.notFound(w, r, merr)
		return
	}
	w.Header().Set("Content-Type", jsonMIME)
	writeBody(s.log, w, body)
}

// smartRecruitersAll —— 这家公司的全部 posting：合成的那家按数量造，其余读夹具。
func (s *server) smartRecruitersAll(company string) ([]json.RawMessage, error) {
	if company == pagedCompany {
		out := make([]json.RawMessage, 0, pagedPostings)
		for i := range pagedPostings {
			out = append(out, json.RawMessage(fmt.Sprintf(
				`{"id":"sr-%04d","name":"Engineer %04d","refNumber":"REF-%04d",`+
					`"releasedDate":"2026-08-01T00:00:00.000Z",`+
					`"department":{"label":"Engineering"},"industry":{"label":"Software"},`+
					`"typeOfEmployment":{"label":"Full-time"},"experienceLevel":{"label":"Mid"},`+
					`"location":{"country":"us","region":"CA","city":"San Francisco","remote":false}}`,
				i, i, i)))
		}
		return out, nil
	}
	raw, err := s.readFixture("smartrecruiters", company, jsonExt)
	if err != nil {
		return nil, err
	}
	var doc struct {
		Content []json.RawMessage `json:"content"`
	}
	if uerr := json.Unmarshal(raw, &doc); uerr != nil {
		return nil, fmt.Errorf("smartrecruiters fixture decode: %w", uerr)
	}
	return doc.Content, nil
}

// queryInt —— 取一个整型 query 参数，缺席/不合法时用默认值（跟真 endpoint 一样宽容）。
func queryInt(r *http.Request, key string, fallback int) int {
	v := r.URL.Query().Get(key)
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}

// serveOops —— 重定向的落点：一张 HTML 页。跟着跳的客户端拿到的是 200 + HTML，
// 于是 JSON 解码炸在「<」上 —— 真 vendor 就是这么把认证失败伪装成 schema 问题的。
func (s *server) serveOops(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	writeBody(s.log, w, []byte("<!doctype html><html><body><h1>Oops</h1></body></html>"))
}

func (s *server) serveAshby(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "ashby", r.PathValue("slug"), ashbyDay2)
}

func (s *server) serveRemoteOK(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "remoteok", "api", remoteOKDay2)
}

func (s *server) serveJobicy(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "jobicy", "remote-jobs", nil)
}

func (s *server) serveRemotive(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "remotive", "remote-jobs", nil)
}

func (s *server) serveHimalayas(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "himalayas", "jobs", nil)
}

func (s *server) serveWorkingNomads(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "working_nomads", "exposed", nil)
}

func (s *server) serveRecruitee(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "recruitee", "offers", nil)
}

// serveJSONLDSitemap — a sitemap listing two job detail URLs plus one non-job
// URL (to prove the adapter's url_filter keeps only /jobs/). Locs use the
// requesting host so they resolve back to this mock inside the compose network.
func (s *server) serveJSONLDSitemap(w http.ResponseWriter, r *http.Request) {
	base := "http://" + r.Host
	body := `<?xml version="1.0" encoding="UTF-8"?><urlset>` +
		`<url><loc>` + base + `/jsonld/jobs/1</loc></url>` +
		`<url><loc>` + base + `/jsonld/jobs/2</loc></url>` +
		`<url><loc>` + base + `/jsonld/about</loc></url></urlset>`
	w.Header().Set("Content-Type", "application/xml")
	writeBody(s.log, w, []byte(body))
}

// serveJSONLDDetail — a detail page embedding one JobPosting ld+json block, the
// shape Ashby/Lever/Recruitee emit for Google for Jobs.
func (s *server) serveJSONLDDetail(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	ld := `{"@context":"https://schema.org/","@type":"JobPosting",` +
		`"title":"Platform Engineer ` + id + `","description":"<p>Ship platforms.</p>",` +
		`"identifier":{"@type":"PropertyValue","value":"jsonld-` + id + `"},` +
		`"datePosted":"2026-08-15",` +
		`"hiringOrganization":{"@type":"Organization","name":"JSONLD Corp"},` +
		`"jobLocation":{"@type":"Place","address":{"@type":"PostalAddress",` +
		`"addressLocality":"Berlin","addressCountry":"DE"}},"employmentType":"FULL_TIME"}`
	html := `<html><head><script type="application/ld+json">` + ld +
		`</script></head><body>job</body></html>`
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	writeBody(s.log, w, []byte(html))
}

func (s *server) serveWWR(w http.ResponseWriter, r *http.Request) {
	filename := r.PathValue("filename")
	const rssSuffix = ".rss"
	if !strings.HasSuffix(filename, rssSuffix) {
		s.notFound(w, r, fmt.Errorf("wwr expects .rss suffix: %s", filename))
		return
	}
	slug := strings.TrimSuffix(filename, rssSuffix)
	body, err := s.readFixture("wwr", slug, rssExt)
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	if s.st.get("wwr") == dayTwo {
		body = wwrDay2(body)
	}
	w.Header().Set("Content-Type", "application/rss+xml")
	writeBody(s.log, w, body)
}

func (s *server) serveHNUser(w http.ResponseWriter, r *http.Request) {
	s.serveJSONKind(w, r, "hn", "whoishiring", hnUserDay2)
}

func (s *server) serveHNItem(w http.ResponseWriter, r *http.Request) {
	filename := r.PathValue("filename")
	const jsonSuffix = ".json"
	if !strings.HasSuffix(filename, jsonSuffix) {
		s.notFound(w, r, fmt.Errorf("hn item expects .json suffix: %s", filename))
		return
	}
	id := strings.TrimSuffix(filename, jsonSuffix)
	s.serveJSONKind(w, r, "hn", "item-"+id, hnItemDay2)
}

// serveJBA —— manifest 跟 chunked gzip 都走这条；fixture 文件保留原扩展名
// (.json / .json.gz) 直接 readFile 透传，不走 .day1. 命名 (JBA 不需要 day2
// 变化测；fixture 一次性铺好就行)。
func (s *server) serveJBA(w http.ResponseWriter, r *http.Request) {
	filename := r.PathValue("filename")
	body, err := s.readJBAFixture(filename)
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	w.Header().Set("Content-Type", jbaContentType(filename))
	writeBody(s.log, w, body)
}

func jbaContentType(filename string) string {
	if strings.HasSuffix(filename, ".json.gz") {
		return "application/gzip"
	}
	return jsonMIME
}

func (s *server) readJBAFixture(filename string) ([]byte, error) {
	path := filepath.Clean(filepath.Join(s.root, jobBoardSubdir, "jba", filename))
	body, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read jba fixture %s: %w", path, err)
	}
	return body, nil
}

// serveWorkday —— POST /workday/wday/cxs/{tenant}/{site}/jobs → fixture
// 名按 {tenant}-{site}.day1.json (site 决定哪个 board 子集；e2e 多数情况
// 一个 tenant 只 fixture 一个 site)。
//
// **它照着真 Workday 的两条规矩答**（2026-08-16 对着两个真租户量过：
// `nvidia` 和 `redhat`，`limit:20` → 200，**`limit:21` → 400**）：
//  1. `limit > 20` 一律 400 —— 这条规矩之前没被模仿，于是 adapter 里写死的
//     `limit:100` 在 CI 上一路绿、对真 Workday 却**每一次都是 400**（F-E-15）；
//  2. `offset` 真的翻页，`total` 报的是**全集**大小 —— 只有这样「每一页都读完」
//     才是可判的（F-E-16）。
func (s *server) serveWorkday(w http.ResponseWriter, r *http.Request) {
	limit, offset := workdayPageArgs(r)
	if limit > workdayMaxLimit {
		s.log.Warn("workday limit above vendor max", "limit", limit)
		w.Header().Set("Content-Type", jsonMIME)
		w.WriteHeader(http.StatusBadRequest)
		writeBody(s.log, w, []byte(`{"errorCode":"HTTP_400","error":"limit above maximum"}`))
		return
	}
	if s.st.takeThrottle(r.URL.Path + "@" + strconv.Itoa(offset)) {
		w.WriteHeader(http.StatusTooManyRequests)
		return
	}
	slug := r.PathValue("tenant") + "-" + r.PathValue("site")
	body, err := s.readFixture("workday", slug, jsonExt)
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	page, perr := workdayPage(body, limit, offset)
	if perr != nil {
		s.notFound(w, r, perr)
		return
	}
	w.Header().Set("Content-Type", jsonMIME)
	writeBody(s.log, w, page)
}

// workdayPageArgs —— 从 POST body 里取 limit/offset。取不到时按 vendor 的默认值
// (limit 20 / offset 0)，因为**真 endpoint 对空 body 也会答**，模仿要模仿到这一层。
func workdayPageArgs(r *http.Request) (limit, offset int) {
	limit, offset = workdayMaxLimit, 0
	var in struct {
		Limit  *int `json:"limit"`
		Offset *int `json:"offset"`
	}
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		return limit, offset
	}
	if in.Limit != nil {
		limit = *in.Limit
	}
	if in.Offset != nil {
		offset = *in.Offset
	}
	return limit, offset
}

// workdayPage —— 把整份 fixture 切成一页：`total` 仍是全集大小，`jobPostings`
// 只给 [offset, offset+limit)。切不动（越界）时给空数组，不是错误 —— 真 endpoint
// 走到集合末尾也是这样答的，而「空的最后一页」正是 adapter 的收敛条件。
func workdayPage(body []byte, limit, offset int) ([]byte, error) {
	var doc struct {
		JobPostings []json.RawMessage `json:"jobPostings"`
	}
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, fmt.Errorf("workday fixture decode: %w", err)
	}
	total := len(doc.JobPostings)
	start := min(max(offset, 0), total)
	end := min(start+limit, total)
	// **`total` 只在第一页报真数，后面的页报 0** —— 这是真 Workday 的行为，不是我们的简化：
	// 2026-08-16 在 nvidia 上量的，`offset=0` → `total:2000`，`offset=20/40/60` → `total:0`，
	// 而每页照样给 20 条。adapter 要是信了后续页那个 0，第二页就会当成「取完了」，
	// 2000 条只拿回 40 条 —— 比一个 400 更难看见的静默截断。
	reported := total
	if start > 0 {
		reported = 0
	}
	out := struct {
		JobPostings []json.RawMessage `json:"jobPostings"`
		Total       int               `json:"total"`
	}{JobPostings: doc.JobPostings[start:end], Total: reported}
	return json.Marshal(out)
}

// serveBambooHR —— GET /bamboohr/careers/list?company={slug} → fixture
// 按 company query param 选；真 prod 是 {slug}.bamboohr.com/careers/list，
// adapter 在 envBase 模式下 query string 替子域。
func (s *server) serveBambooHR(w http.ResponseWriter, r *http.Request) {
	slug := r.URL.Query().Get("company")
	if slug == "" {
		s.notFound(w, r, fmt.Errorf("bamboohr missing company query"))
		return
	}
	s.serveJSONKind(w, r, "bamboohr", slug, nil)
}

// serveJSONKind is the JSON-flavour helper: read {kind}/{slug}.day1.json,
// optionally apply day2 transform, write back. ext is implicit (json).
func (s *server) serveJSONKind(
	w http.ResponseWriter, r *http.Request,
	kind, slug string, day2 func([]byte) []byte,
) {
	body, err := s.readFixture(kind, slug, jsonExt)
	if err != nil {
		s.notFound(w, r, err)
		return
	}
	if s.st.get(kind) == dayTwo && day2 != nil {
		body = day2(body)
	}
	w.Header().Set("Content-Type", jsonMIME)
	writeBody(s.log, w, body)
}

func (s *server) readFixture(kind, slug, ext string) ([]byte, error) {
	path := filepath.Clean(filepath.Join(s.root, jobBoardSubdir, kind, slug+".day1."+ext))
	body, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("read fixture %s: %w", path, err)
	}
	return relativeDates(body, time.Now()), nil
}

// daysAgoRE —— a fixture date written as __DAYS_AGO_<n>__ (job-loop roadmap 4.2.a): a posting's
// age is what a freshness spec asserts, and a fixed date would age past the cutoff as the calendar
// moves on.
var daysAgoRE = regexp.MustCompile(`__DAYS_AGO_(\d+)__`)

func relativeDates(body []byte, now time.Time) []byte {
	return daysAgoRE.ReplaceAllFunc(body, func(m []byte) []byte {
		n, _ := strconv.Atoi(string(daysAgoRE.FindSubmatch(m)[1]))
		return []byte(now.AddDate(0, 0, -n).UTC().Format(time.RFC3339))
	})
}

func writeBody(log *slog.Logger, w http.ResponseWriter, body []byte) {
	if _, err := w.Write(body); err != nil {
		log.Warn("write body", "err", err)
	}
}

func (s *server) notFound(w http.ResponseWriter, r *http.Request, err error) {
	s.log.Warn("fixture miss", "url", r.URL.String(), "err", err)
	http.Error(w, "fixture not found", http.StatusNotFound)
}

// adminSetDay POST /__mock/set_day?kind=greenhouse&day=2.
func (s *server) adminSetDay(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	day := r.URL.Query().Get("day")
	if kind == "" || day == "" {
		http.Error(w, "kind and day required", http.StatusBadRequest)
		return
	}
	d := 1
	if day == "2" {
		d = dayTwo
	}
	s.st.setDay(kind, d)
	w.WriteHeader(http.StatusNoContent)
}

// adminSetDelay POST /__mock/set_delay?prefix=/jsonld/&ms=8000 —— every request whose path starts
// with prefix is answered ms later (ms=0 clears it; /__mock/reset clears all).
func (s *server) adminSetDelay(w http.ResponseWriter, r *http.Request) {
	prefix := r.URL.Query().Get("prefix")
	ms, err := strconv.Atoi(r.URL.Query().Get("ms"))
	if prefix == "" || strings.HasPrefix(prefix, "/__mock") || err != nil {
		http.Error(w, "prefix (not /__mock) and ms required", http.StatusBadRequest)
		return
	}
	s.st.setDelay(prefix, time.Duration(ms)*time.Millisecond)
	w.WriteHeader(http.StatusNoContent)
}

// adminThrottle POST /__mock/throttle?path=/workday/wday/cxs/acme/careers/jobs&offset=40&times=1
// —— that page answers 429 the next `times` requests (/__mock/reset clears it).
func (s *server) adminThrottle(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	times, terr := strconv.Atoi(q.Get("times"))
	offset, oerr := strconv.Atoi(q.Get("offset"))
	if q.Get("path") == "" || terr != nil || oerr != nil {
		http.Error(w, "path, offset and times required", http.StatusBadRequest)
		return
	}
	s.st.setThrottle(q.Get("path")+"@"+strconv.Itoa(offset), times)
	w.WriteHeader(http.StatusNoContent)
}

// adminGone POST /__mock/gone?path=/greenhouse/v1/boards/acme/jobs —— that path answers 404 from
// now on: a board that existed when the owner registered it, then disappeared (4.3.b).
func (s *server) adminGone(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Query().Get("path")
	if path == "" {
		http.Error(w, "path required", http.StatusBadRequest)
		return
	}
	s.st.setThrottle(goneKey(path), 1)
	w.WriteHeader(http.StatusNoContent)
}

// adminState GET /__mock/state.
func (s *server) adminState(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", jsonMIME)
	if err := json.NewEncoder(w).Encode(s.st.snapshot()); err != nil {
		s.log.Warn("encode state", "err", err)
	}
}

// adminReset POST /__mock/reset.
func (s *server) adminReset(w http.ResponseWriter, _ *http.Request) {
	s.st.reset()
	w.WriteHeader(http.StatusNoContent)
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
