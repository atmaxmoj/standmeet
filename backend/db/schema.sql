-- StandMeet canonical schema —— 唯一权威。
--
-- v1 全新软件、未发布、没有任何 production 数据需要 migrate。所以本仓库
-- 不维护增量 migrations 文件。schema 变化的方式：
--   1. 改本文件
--   2. `make clean && make dev` 重建 db volume —— postgres docker image
--      自动从 /docker-entrypoint-initdb.d/01-schema.sql apply 这份文件
--   3. sqlc 在 codegen 时读本文件生成 Go 代码（sqlc.yaml schema 字段指它）
--
-- 设计稿 C 章节是字段说明的权威；这里写 DDL 简洁不重复 doc。

CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- corpus_searchable —— a note's body with the language switcher taken out, for search only.
--
-- The vault's i18n contract puts a row of radio buttons inside the `> [!i18n]` block, above the
-- language panes. It is Obsidian's presentation — this product renders its own switcher — and the
-- Go parser that reads the contract already drops that line (corpus/i18n/parse.go: a line inside
-- the block but outside any pane). Search never saw that decision: it reads `body` straight, so
-- the switcher's *button text* ("EN", "中文") is indexed as if the owner had written it. Searching
-- 中文 returned every multilingual note, and every snippet opened with EN 中文 before its first
-- real word (UX-78).
--
-- Why the cleaning happens here and not in Go: `ts_headline` strips HTML before the fragment ever
-- reaches us, so by then the tags are gone and only their text is left — indistinguishable from
-- prose. The line has to go before postgres reads it.
--
-- Deliberately narrow: a line is dropped only when it carries one of the switcher's own tags.
-- `<` alone would eat mathematics (`a < b` is prose in this corpus), and dropping tags rather than
-- the whole line is what leaves the orphan button text behind.
--
-- The block's own markers go the same way — `> [!i18n]` and `> > [!lang] zh` are the contract's
-- scaffolding, and a search hit near one used to open with a bare "en" or "zh" (the fragment
-- window can start in the middle of a marker, so cleaning the fragment afterwards never sees
-- enough of it to recognise). Only these two markers: `[!tip] Something` carries a title the
-- owner wrote, and dropping that line would lose content.
CREATE FUNCTION corpus_searchable(body text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    RETURN regexp_replace(
        regexp_replace(body, '(?in)^.*</?(label|input)[ />].*$', '', 'g'),
        '(?in)^[ \t>]*\[!(i18n|lang)\][+-]?[ \t]*[a-z-]*[ \t]*$', '', 'g');

-- Owners —— v1 单 owner（instance_settings.multi_tenant=false 锁定）；
-- 但 schema 已经按 multi-tenant 形状建（每张领域表都会带 owner_id FK）。
-- events: none (its facts are recorded as domain events by the owner use cases: owner.email_changed, owner.login)
CREATE TABLE owners (
    id                   uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    email                citext        UNIQUE NOT NULL,
    password_hash        text          NOT NULL,
    -- recovery_hash —— #100 account recovery phrase 的 hash(只存 hash,明文只进邮件)。
    -- 空 = 没生成过 / 已用掉(单次)。锁在外面时 /recover 拿 email+phrase 对这列。
    recovery_hash        text          NOT NULL DEFAULT '',
    -- pending_email —— 待确认的新邮箱。email 这一列同时是登录身份**和**恢复渠道,
    -- 所以它不再当场搬走:新地址先落这里,寄一封确认信,点开了才换过去。
    -- pending 期间恢复短语仍寄旧地址 —— 新地址还没被证明,把救命通道交给它等于把洞挪个位置。
    -- 不加 UNIQUE:待确认的地址还不是身份,不该占命名空间。
    pending_email            citext,
    -- 只存 hash,跟 recovery_hash / setup_token_hash 一个姿势:明文只进那封邮件。
    -- 一次性靠确认时清空这三列实现 —— 可重放的确认链接 = 把身份挂在一封旧邮件上。
    pending_email_token_hash text          NOT NULL DEFAULT '',
    pending_email_expires_at timestamptz,
    -- pending_email_job_id —— the confirmation mail's job; its state is the pending row's send
    -- state (sending / sent / failed). NULL = no confirmation queued.
    pending_email_job_id     bigint,
    handle              citext        UNIQUE NOT NULL,
    full_name            text          NOT NULL,
    location             text          NOT NULL DEFAULT '',
    -- public_url —— owner 对外的完整 URL (scheme + host + port，如
    -- "https://alice.dev" 或 "http://localhost:38127")。claim 时必填、
    -- admin 可改。SEO canonical / QR 全读这一列。空串视为"未填" —— claim
    -- usecase 强制非空，但 ALTER 加列时为兼容老行设 DEFAULT ''。
    public_url           text          NOT NULL DEFAULT '',
    byoai_enabled        boolean       NOT NULL DEFAULT true,
    byoai_providers      jsonb         NOT NULL DEFAULT '["claude","openai"]'::jsonb,
    byoai_public_blurb   text          NOT NULL DEFAULT '',
    -- monitoring_enabled —— the owner's traffic-collection master switch (monitor.md §8). true = the
    -- always-on default every instance shipped with; false stops the recorder at the gate
    -- (cmd/server monitor_wireup collectionEnabled → monitor shouldRecord), collecting nothing.
    monitoring_enabled   boolean       NOT NULL DEFAULT true,
    -- provider_alerts_enabled —— the owner is told when an inference provider stops working: a
    -- daily one-token probe of each provider with a key, and a mail when one starts failing or
    -- works again. false = no probe request and no mail.
    provider_alerts_enabled boolean    NOT NULL DEFAULT true,
    -- fallback_policy —— what a turn does when its provider cannot answer
    -- (docs/design/provider-fallback.md). '{}' = the next provider in the book that is not
    -- failing, cautiously.
    fallback_policy      jsonb         NOT NULL DEFAULT '{}'::jsonb,
    -- owner 自己的 AI provider 搬去了 owner_providers（一份 → 一本，见那张表）。
    -- byoai_* 那条"访客自带 key"的路跟它完全独立，留在这儿。
    -- password_reset_hash —— 紧急 reset 兜底：CLI 颁发的一次性 token 的
    -- bcrypt-style hash。配合 password_reset_at 做 30min TTL。空 bytea =
    -- 没活跃 reset token；reset 成功后由 ClearPasswordResetToken 清回去。
    password_reset_hash  bytea         NOT NULL DEFAULT ''::bytea,
    password_reset_at    timestamptz,
    -- profile_timezone —— IANA tz name ('America/New_York' / 'Asia/Shanghai').
    -- 用于 owner_booking_policy 解释 working_hours / allowed_weekdays。空串
    -- 视为 'UTC'。owner 在 admin profile 改；claim 时空串。
    profile_timezone     text          NOT NULL DEFAULT '',
    -- custom_css —— owner 自定义 CSS(Obsidian snippets sync / admin / MCP 任一面写)。存的是
    -- **sanitize + scope(.corpus-content)后**的安全版本;公开 reader 注入。user-provided → 攻击面。
    custom_css           text          NOT NULL DEFAULT '',
    -- favicon_asset_id —— the owner's chosen favicon, a reference into the global asset pool (empty =
    -- product default). Served at /favicon.ico from an in-memory cache (loaded on boot, refreshed on
    -- change), so the request path never hits storage. See owner/usecase/favicon.go.
    favicon_asset_id     text          NOT NULL DEFAULT '',
    -- homepage_seo_* —— the site root's SEO (title / meta description / OG image), kept on the OWNER,
    -- not on the `home` microsite. The root (/) always exists as a destination whether or not a
    -- `home` page is materialized / built / deleted, so its SEO is decoupled from that lifecycle and
    -- survives it. Empty = nothing emitted. See owner/usecase homepage SEO + public serveHomepage.
    homepage_seo_title       text          NOT NULL DEFAULT '',
    homepage_seo_description text          NOT NULL DEFAULT '',
    homepage_seo_image       text          NOT NULL DEFAULT '',
    -- last_vault_import_* —— 上一次 vault 导入的回执（UX-62）。
    --
    -- 为什么这几列必须存在：vault 导入是**定义这个产品 ground truth 的那个操作**，而在此之前
    -- 「它有没有发生过」这个事实在库里根本没有落点 —— 导入完屏幕上冒一行计数，刷新就没了，
    -- 于是装着 1028 条笔记的实例和一个空实例，在 /admin/obsidian 上长得一模一样。
    -- 隔壁 /admin/sources 每一行至少说得出 `never fetched`。
    -- NULL = 从没导过（跟「导过但零变更」是两回事，所以不拿 0 当哨兵）。
    last_vault_import_at      timestamptz,
    last_vault_import_new     integer       NOT NULL DEFAULT 0,
    last_vault_import_updated integer       NOT NULL DEFAULT 0,
    last_vault_import_skipped integer       NOT NULL DEFAULT 0,
    -- deleted —— 剪掉了几条（F-L-62）。跟另外三个不是一类：那三个可逆，这个不可逆。
    last_vault_import_deleted integer       NOT NULL DEFAULT 0,
    created_at           timestamptz   NOT NULL DEFAULT now()
);

-- owner_providers —— owner 的 provider 本子（"像收货地址簿"）。一份 → 一本，其中一条是默认。
--
-- code / role 可以各自指一条（access_codes.provider_id / roles.provider_id）；解析顺序是
-- byoai > code > role > 默认。**code 压过 role** —— 码是发出去的那张票，是更具体的声明。
--
-- key_enc 是封着的：只在 cmd/server/unseal.go 那一处开封（内侧只封不解，§1.5）。
--
-- 两条规则直接长在 schema 里，而不是靠代码记得检查：
--   · ON DELETE SET NULL —— 删掉一条被引用的 provider，引用置空、行还在，读时退默认。
--     "地址删了订单还在，退默认地址"，所以**不用**先解绑所有引用它的 code/role。
--   · 部分唯一索引 —— "两个默认"不可能存在，而不是"会被检查出来"。
--     （删默认那条要拦：没有可退的了。那条在服务层，schema 表达不了"至少一条"。）
-- events: none (owner configuration; its budget facts are recorded as gas.exhausted / gas.refilled)
CREATE TABLE owner_providers (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    -- label —— owner 自己给这条起的名（"工作那把 key"）。同一 owner 内唯一。
    label       text          NOT NULL,
    -- provider —— preset 名（presets.go 是真源，所以这里没有 CHECK 白名单：
    -- DB CHECK 跟代码漂移比没有更糟）。
    provider    text          NOT NULL,
    key_enc     bytea         NOT NULL DEFAULT ''::bytea,
    -- endpoint —— 仅 provider='custom' 必填；其它留空走 preset 默认 BaseURL。
    endpoint    text          NOT NULL DEFAULT '',
    -- model —— 留空走 preset 默认；owner 想换模型时填。
    model       text          NOT NULL DEFAULT '',
    is_default  boolean       NOT NULL DEFAULT false,
    -- gas_tokens —— 这箱**加了多少**油。NULL = 不计量（#7 的默认路径，绝大多数 owner
    -- 停在这儿）。挂了表的 role 才会去看它。剩多少不存：跟 turn 配额一样读时派生
    -- （gas_tokens − 自 gas_filled_at 起记在这条 provider 上的计量用量）。
    gas_tokens  bigint,
    -- gas_filled_at —— 上次加油的时刻，也就是"从这儿开始算账"。没有它，加满一箱油会被
    -- 之前花掉的量当场吃掉——没有计数器列可以清零，那个零点必须自己记一处。
    gas_filled_at timestamptz,
    -- gas_refill_cron —— 自动加油的计划（标准 5 段 cron 或 @daily/@hourly/@weekly，按 UTC 解释）。
    -- 空 = 手动油箱（默认，今天的行为不变）。设了之后，周期任务在每个计划刻到点时把 gas_filled_at
    -- 推到 now()，重新开满预算——正是免费层"每天重置"的表达方式。写入前在 Go 里校验过。
    gas_refill_cron text        NOT NULL DEFAULT '',
    created_at  timestamptz   NOT NULL DEFAULT now(),
    -- gas_exhausted_at —— when the gate last found this tank dry. gas.exhausted fires once per
    -- fill: only when this is unset or older than gas_filled_at.
    gas_exhausted_at timestamptz,
    -- health_* —— what is known about whether this provider answers (provider.failing /
    -- provider.recovered fire when health_state moves between 'ok' and 'failing').
    --   health_state       '' never checked | 'ok' | 'failing' (refused for credit or for the key)
    --   health_detail      the provider's own answer at the last check that had one
    --   health_checked_at  when a real turn or a probe last settled the state
    --   health_probed_at   when the daily probe last took this row: the probe claims a row by
    --                      moving this mark, so a provider is asked at most once a day.
    health_state      text        NOT NULL DEFAULT '' CHECK (health_state IN ('', 'ok', 'failing')),
    health_detail     text        NOT NULL DEFAULT '',
    health_checked_at timestamptz,
    health_probed_at  timestamptz,
    -- health_mailed_event —— the id of the last provider.failing / provider.recovered event whose
    -- mail went out: a second run of that event's mail job sends nothing.
    health_mailed_event text      NOT NULL DEFAULT '',
    UNIQUE (owner_id, label)
);
CREATE INDEX owner_providers_owner_idx ON owner_providers(owner_id);
CREATE UNIQUE INDEX owner_providers_one_default ON owner_providers(owner_id) WHERE is_default;

-- sent_notices —— one row per owner notice that went out, by the event it was for. A notice job
-- that runs twice for one event (a crash after the send, a redelivery) finds the row and sends
-- nothing the second time.
-- events: none (a delivery ledger)
CREATE TABLE sent_notices (
    event_id text        PRIMARY KEY,
    owner_id uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    sent_at  timestamptz NOT NULL DEFAULT now()
);

-- owner_feature_models —— a MODEL pinned per FEATURE, with an optional ROLE scope, overriding the
-- resolved provider's own model while reusing its key (one Anthropic key: haiku for visitor chat,
-- sonnet for the interview cue). The durable layer over access_codes.model. Resolution cascade, each
-- overriding the one above: provider.model → feature global (role_id='') → role×feature (role_id=the
-- role) → code.model. role_id='' is the feature's global pin; a role id overrides a given feature for
-- that role. One table, role_id in the PK, so `role_id IN (<role>,'') ORDER BY role_id DESC LIMIT 1`
-- reads the cascade. `feature` matches the usage ledger's Feature string (e.g. 'screen_assistant').
-- events: none (owner configuration)
CREATE TABLE owner_feature_models (
    owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    role_id  text NOT NULL DEFAULT '',
    feature  text NOT NULL,
    model    text NOT NULL,
    PRIMARY KEY (owner_id, role_id, feature)
);

-- Instance settings —— singleton（id=1，CHECK 强制）。
-- fresh volume 初始化时种一行；setup token 跟 claim 状态由 boot 写。
-- events: none (instance configuration)
CREATE TABLE instance_settings (
    id                integer      PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    is_claimed        boolean      NOT NULL DEFAULT false,
    setup_token_hash  text,
    multi_tenant      boolean      NOT NULL DEFAULT false,
    deployed_at       timestamptz  NOT NULL DEFAULT now(),
    allowed_domains   jsonb        NOT NULL DEFAULT '[]'::jsonb,
    -- The owner's instance settings (migrations/2026-10-01-instance-owner-settings.sql): internal
    -- hosts every outbound guard may reach, the Turnstile login check (secret sealed), the skill
    -- catalogue the marketplace reads.
    internal_hosts      jsonb NOT NULL DEFAULT '[]'::jsonb,
    captcha_site_key    text  NOT NULL DEFAULT '',
    captcha_secret_enc  bytea,
    skill_catalogue_url text  NOT NULL DEFAULT '',
    legacy_env_imported boolean NOT NULL DEFAULT false
);

INSERT INTO instance_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

-- Owner keypairs —— Phase C: Ed25519 keypair 替换 API tokens。
-- key_id 是公开 stub (owner 在 admin UI 看 + 写 ~/.standmeet/credentials.json)；
-- public_key_pem 是 PKCS8 PEM 格式的 Ed25519 公钥。私钥永远不入库 (owner
-- 自己保管 PEM)。撤销 = DELETE (硬删，对齐 youteacher 简化)。
-- events: none (owner credentials; no consumer)
CREATE TABLE owner_keypairs (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    key_id          text          UNIQUE NOT NULL,
    public_key_pem  text          NOT NULL,
    label           text          NOT NULL,
    last_used_at    timestamptz,
    last_used_ip    text,
    last_used_user_agent text,
    -- scopes —— the danger classes (facadeparity.Danger) this key may use on the owner MCP face.
    scopes          text[]        NOT NULL
                    DEFAULT '{read,write,destructive,credential,authority,spend,egress}',
    -- tools —— the only tools this key may call (job-loop roadmap 8.5.a); empty = every tool its
    -- scopes cover.
    tools           text[]        NOT NULL DEFAULT '{}',
    created_at      timestamptz   NOT NULL DEFAULT now()
);

-- OAuth on the owner MCP endpoint (docs/design/mcp-oauth-connector.md, section 8). A hosted chat
-- app holds no owner key; it gets a token through OAuth.
--
-- oauth_clients —— clients that registered themselves (Dynamic Client Registration). A registered
-- client has no power until the owner consents.
-- events: none (owner credentials; no consumer)
CREATE TABLE oauth_clients (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    client_id     text        UNIQUE NOT NULL,
    client_name   text        NOT NULL,
    redirect_uris text[]      NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

-- oauth_grants —— one row per consent the owner gave. scopes are danger classes, as on a keypair;
-- a connector's ceiling is read + write. revoked_at set = every token of the grant is dead.
-- events: none (owner credentials; no consumer)
CREATE TABLE oauth_grants (
    id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    client_id    text        NOT NULL,
    client_name  text        NOT NULL,
    scopes       text[]      NOT NULL,
    resource     text        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at   timestamptz
);
CREATE INDEX oauth_grants_owner_idx ON oauth_grants (owner_id, created_at DESC);

-- oauth_tokens —— access and refresh tokens, stored as SHA-256 hashes (the plaintext is shown to
-- the client once). used_at marks a refresh token that was exchanged; a second use revokes the
-- grant.
-- events: none (owner credentials; no consumer)
CREATE TABLE oauth_tokens (
    id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id   uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    grant_id   uuid        NOT NULL REFERENCES oauth_grants(id) ON DELETE CASCADE,
    kind       text        NOT NULL CHECK (kind IN ('access', 'refresh')),
    token_hash text        UNIQUE NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at    timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX oauth_tokens_grant_idx ON oauth_tokens (grant_id);

-- The owner's writing rules (docs/design/writing-guides-and-rules.md, section 4). A rule is data
-- the instance checks on each write to the corpus.
--
-- write_rules —— one row per rule; the current state only.
-- events: none (the rule log is this table's own record; no consumer)
CREATE TABLE write_rules (
    owner_id   uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    id         text        NOT NULL,
    kind       text        NOT NULL,
    surfaces   text[]      NOT NULL,
    scope      text        NOT NULL DEFAULT 'body',
    lang       text        NOT NULL DEFAULT '',
    level      text        NOT NULL,
    message    text        NOT NULL,
    spec       jsonb       NOT NULL DEFAULT '{}',
    enabled    boolean     NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, id)
);

-- write_rule_log —— one row per finding at a write entry: what the owner watches the gate by.
-- events: none (a log; nothing reacts to it)
CREATE TABLE write_rule_log (
    id        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id  uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    at        timestamptz NOT NULL DEFAULT now(),
    rule      text        NOT NULL,
    level     text        NOT NULL,
    operation text        NOT NULL,
    surface   text        NOT NULL,
    client    text        NOT NULL DEFAULT '',
    outcome   text        NOT NULL,
    found     text        NOT NULL DEFAULT '',
    line      integer     NOT NULL DEFAULT 0,
    entry     text        NOT NULL DEFAULT ''
);
CREATE INDEX write_rule_log_owner_at ON write_rule_log (owner_id, at DESC, id DESC);

-- raw_entries 已删除:raw 折进 corpus_notes(genre='raw'，#151)。inbox 语义(inbox_source /
-- inbox_meta / flagged_private / archived / promoted_to)现是 corpus_notes 上的专属列;vault raw
-- 幂等靠 corpus_notes_inbox_source_uniq(见下)。

-- corpus_notes —— 统一的 vault note 基座。一张表容纳所有「笔记类」genre：wiki + output + subjectivity
-- + raw (genre='raw'，未整理摄入 inbox，靠 inbox_* 列区分) + writing (genre='writing'，owner 公开
-- 发表的"作品"，靠 slug / visibility / cover_* / read_minutes / cross_refs / published_at 列区分)。
-- writings 独立表 + writing_refs 已删(#151):作品折进本表,resolved [[X]] 边归一到 note_refs。
--   genre      —— 品类维度（'wiki' | 'output' | …）。ACL / retrieval / 寻址都带上它，加 genre 零建表。
--   parent_id   —— 树。地址（path）仍纯树派生（parent 链 + title slug，见 usecases.TreePaths），
--                  不存列：corpus 是 filesystem，路径来自它在哪个目录下。删父 → 子孙级联删。
--   source_ids  —— 「从哪提升来」的上游 id（wiki←raw ids / output←wiki ids）。归一原 wiki_entries 的
--                  source_raw_ids 与 output_entries 的 source_wiki_ids 为一列。
--   show_as_source —— false 时 AI 可 corpus_read 拿 body，但 readCollector 不收录（meta/persona）。
-- events: emit
CREATE TABLE corpus_notes (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    genre           text          NOT NULL,
    parent_id        uuid          REFERENCES corpus_notes(id) ON DELETE CASCADE,
    title            text          NOT NULL,
    body             text          NOT NULL,
    tags             text[]        NOT NULL DEFAULT '{}',
    -- aliases —— Obsidian frontmatter 的 `aliases:`(扁平并集;多语言笔记里它是各
    -- `aliases-<lang>` 的并集)。**这条笔记的别名池**,`[[别名]]` 靠它解析到本条。
    -- 跟 title 一起进 ListAllOwnerNoteTitles 的候选表,消歧仍走同一套 pickByProximity ——
    -- 别名不带第二套排序规则。
    -- 在此之前它被解析出来就丢了(frontmatter.go 读进结构体,全仓没人用),于是 owner 在
    -- vault 里靠 Obsidian 别名写的链接,同步进来就断成一段字面量。
    aliases          text[]        NOT NULL DEFAULT '{}',
    source_ids       uuid[]        NOT NULL DEFAULT '{}',
    show_as_source   bool          NOT NULL DEFAULT true,
    excerpt          text          NOT NULL DEFAULT '',
    published        bool          NOT NULL DEFAULT false,
    -- css_classes —— Obsidian `cssclasses` frontmatter:渲染时加到 note 容器的 CSS class(per-note
    -- 呈现钩子,配合 owner CSS snippet)。sync/admin/MCP 三面可写。
    css_classes      text[]        NOT NULL DEFAULT '{}',
    -- lang —— Obsidian frontmatter 的 `lang:`:这条笔记的**身份语言**,也是退不下去时的落点
    -- (`?lang=de` 落在一条没有德语的笔记上 → 按它渲染)。空 = 没写,那时落点是第一个语言面。
    -- 语言集本身不存:它由正文里的 `> [!lang]` 面推出来,每一面自己声明自己的码。存一份会
    -- 立刻跟正文漂移,而漂移了信谁是个不该存在的问题。
    lang             text          NOT NULL DEFAULT '',
    -- lang_labels —— frontmatter 的 `lang-labels:`:语言码 → 切换器上显示的字。
    -- 没写就按码生成(zh→中文 / fr→FR)。
    lang_labels      jsonb         NOT NULL DEFAULT '{}'::jsonb,
    -- Obsidian vault sync 元数据(镜像 writings)。source_path = 来自的 vault 内相对路径
    -- (wiki/x.md);imported_at = 那次 sync 的时刻。reconcile 靠 source_path 认同一条,
    -- web-wins 靠 updated_at > imported_at 判断(owner 在 web 改过 → sync 不覆盖)。
    obsidian_source_path  text      NOT NULL DEFAULT '',
    obsidian_imported_at  timestamptz NULL,
    -- obsidian_frontmatter —— 这条笔记在 vault 里那一块 frontmatter 的**原文**（不含 `---` 围栏）。
    --
    -- 为什么要存原文而不是解析后的字段：产品只认识十来个 key，而真 vault 上还写着 `langs`
    -- （596 篇）、`aliases-zh`（595 篇）、`owns`（33 篇）这些它不认识的。以前的做法是解析时
    -- 「未知 key 直接忽略」—— 忽略在导入侧是对的，但导出侧因此**无从写回**，于是同步一次
    -- 就把它们从 owner 的库里删了（F-L-67）。
    --
    -- 存原文还顺带保住了**形态**：`tags: [a, b]` 是内联数组，重新渲染会变成缩进 list；
    -- 键的顺序也会被重排。内容一样而字节不一样，在一个 git 管着的 vault 里就是一场
    -- 每次同步都发生的假 diff。
    --
    -- 导出时它不是原样回吐：产品拥有的那几个 key 如果在网页上被改过，就地补丁掉那几行，
    -- 其余原样带回。没有这一块的笔记（网页/MCP 新建的）照旧按字段渲染。
    obsidian_frontmatter  text      NOT NULL DEFAULT '',
    -- inbox fields —— only meaningful for genre='raw' (the ingest inbox folded into the one corpus
    -- structure, #151). inbox_source = 'mcp' | 'obsidian:<path>'; inbox_meta = arbitrary dump context;
    -- flagged_private / archived = inbox triage; promoted_to = the wiki note this raw was promoted into.
    -- Harmless defaults for every other genre (they never read them).
    inbox_source     text          NOT NULL DEFAULT '',
    inbox_meta       jsonb         NOT NULL DEFAULT '{}'::jsonb,
    flagged_private  boolean       NOT NULL DEFAULT false,
    archived         boolean       NOT NULL DEFAULT false,
    promoted_to      uuid          NULL,
    -- writing fields —— only meaningful for genre='writing' (the public "作品" reader folded into the
    -- one corpus structure, #151). Every other genre keeps the harmless defaults and never reads them.
    --   slug          —— per-owner stable identity; the public reader is /writings/<slug>, cross-links
    --                    resolve by slug, and the retriever URI is writing://writings/<slug>. Unlike the
    --                    tree-derived path of wiki/output, writing addressing is flat + slug-keyed, so the
    --                    slug is stored (path is NOT — it derives as "writings/"+slug in Go, same value as
    --                    before, so ACL / eval fixtures stay byte-identical).
    --   visibility    —— 'public' | 'private'; a bool can't hold the tri-shape (mode + locked_body teaser),
    --                    the public reader renders differently per mode → kept as text. published_at NULL =
    --                    draft; the shared `published` bool mirrors (published_at IS NOT NULL).
    --   cross_refs    —— the owner-authored [[X]] slug list (input side); the RESOLVED edges live in the
    --                    note_refs edge table (writing_refs was folded into it, #151). Kept distinct.
    slug             text          NOT NULL DEFAULT '',
    visibility       text          NOT NULL DEFAULT 'public',
    locked_body      text          NOT NULL DEFAULT '',
    cover_headline   text          NOT NULL DEFAULT '',
    -- cover_hue —— '' means the owner never picked one. The default used to be 'amber', so
    -- "never picked" had no representation at all: every note in the corpus reported a hue the
    -- owner had not chosen, and the panel's "— default —" option could not be stored (F-L-38).
    -- Writings still land on amber, but explicitly — their create path normalises the value.
    cover_hue        text          NOT NULL DEFAULT '',
    -- FK to assets(id) added via ALTER after the assets table (assets is declared later in this file).
    cover_image_asset_id  uuid     NULL,
    read_minutes     int           NOT NULL DEFAULT 0,
    cross_refs       text[]        NOT NULL DEFAULT '{}',
    published_at     timestamptz   NULL,
    created_at       timestamptz   NOT NULL DEFAULT now(),
    updated_at       timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX corpus_notes_owner_genre_idx ON corpus_notes(owner_id, genre);
CREATE INDEX corpus_notes_parent_idx ON corpus_notes(parent_id);
CREATE INDEX corpus_notes_source_path_idx ON corpus_notes(owner_id, obsidian_source_path);
-- raw inbox idempotency: one row per (owner, inbox_source) for vault-sourced raw (re-upload = upsert).
CREATE UNIQUE INDEX corpus_notes_inbox_source_uniq
  ON corpus_notes (owner_id, inbox_source) WHERE genre = 'raw' AND inbox_source LIKE 'obsidian:%';
-- writing slug uniqueness: per-owner unique slug for genre='writing' (mirrors old writings_owner_slug_uniq).
CREATE UNIQUE INDEX corpus_notes_writing_slug_uniq
  ON corpus_notes (owner_id, slug) WHERE genre = 'writing';
-- writing published listing / infinite-scroll cursor (mirrors old writings_owner_published_idx).
CREATE INDEX corpus_notes_writing_published_idx
  ON corpus_notes (owner_id, published_at DESC NULLS LAST) WHERE genre = 'writing';

-- note_refs —— corpus_notes 跨-genre `[[Title]]` 双链边表。src/dst 现指向 corpus_notes（genre='wiki'）。
-- body 里 owner 写 `[[X]]`，PromoteToWiki / UpdateWiki 同事务 resolve X 到目标 note.id（wiki 无
-- slug，只按 title case-insensitive；没中就不入边）。每次写走 "delete all where src → insert new"。
-- 出度 = read-next（引用了哪些）；入度（按 dst）= cited-by backlinks。FK cascade：note 删 → 边消。
-- （note_refs 的跨-genre 归一在后续 refs 统一阶段；本阶段仅把 FK 重指到统一表。）
-- events: none (derived from corpus_notes bodies; corpus.note.changed covers the change)
CREATE TABLE note_refs (
    src_id  uuid          NOT NULL REFERENCES corpus_notes(id) ON DELETE CASCADE,
    dst_id  uuid          NOT NULL REFERENCES corpus_notes(id) ON DELETE CASCADE,
    owner_id     uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (src_id, dst_id)
);
CREATE INDEX note_refs_dst_idx ON note_refs(dst_id);
CREATE INDEX note_refs_owner_dst_idx ON note_refs(owner_id, dst_id);

-- media_assets 已删除：三个 genre 外键、零个写者。它是"每个 genre 都能挂素材"这件事的
-- 一份**没接线的意图**——表建了、FK 指好了，但没有任何代码往里写。真正在用的是 assets
-- （holder_id 无 FK、无 genre 列），素材依附文章、可见性继承文章。

-- Access codes —— owner 发给访客的访问码 (LABEL-XXX 格式)；一码多人共用。
-- corpus_permissions：path-glob ACL，first-match-wins by order ascending，
--                     default deny。空列表 → 全允许 (无 ACL = 允许全部)。
--                     形状：[{"action": "allow"|"deny", "path_pattern": "...", "order": n}]。
-- access_codes —— 访客访问码。A.3-IAM 起所有 ACL / block gating 都从
-- assumed_role_id 指向的 Role 推断（[[role_snapshot]] 在 session issue 时
-- freeze）；不再有 corpus_permissions / granted_skills / code_skills /
-- code_mcp_servers 这些散落字段。#135:per-code 预约配额也不在这——booker 能力
-- 自管(它的隔离 capstore),内核 access_codes 不认。
-- events: none (its facts are recorded as domain events by the access use cases: code.issued, code.revoked, code.redeemed)
CREATE TABLE access_codes (
    id                        uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id                  uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    code                      citext        UNIQUE NOT NULL,
    label                     text          NOT NULL,
    purpose                   text          NOT NULL DEFAULT '',
    ghosts       jsonb         NOT NULL DEFAULT '[]'::jsonb,
    expires_at                timestamptz,
    status                    text          NOT NULL DEFAULT 'active'
                                            CHECK (status IN ('active', 'revoked')),
    -- revoked_reason —— why it was revoked: '' (the owner), 'expired' (its ephemeral bundle ran out,
    -- docs/design/job-loop-retention.md). See migrations/2026-10-13-retention-bundles.sql.
    revoked_reason            text          NOT NULL DEFAULT '',
    max_turns_per_session     integer,
    -- max_members —— 这张码最多容纳几个不同名字(member)。NULL = 不限。满了
    -- 之后新名字被拒(visitor 见 "code 已满");已有名字照常继续。匿名(skip)
    -- 也各占一个名额。
    max_members               integer,
    -- require_ghost_evidence —— F-A-10 的 **per-code 覆盖**(nullable):NULL = 继承 role 的开关;
    -- true/false = 这张码显式覆盖。合并在 session 装配层(code 非 NULL 则用 code,否则用 role),
    -- 冻进 RoleSnapshot。语义同 role 列:开 → 空证据的非终点 waypoint 不当 steering ghost。
    require_ghost_evidence     boolean,
    -- provider_id —— 这张码用哪个 provider。NULL = 继承(role,再默认)。**码压过 role**。
    -- SET NULL:那条 provider 被删 → 这张码退回默认,码本身照常用(见 owner_providers)。
    provider_id               uuid          REFERENCES owner_providers(id) ON DELETE SET NULL,
    -- model —— 这张码钉用哪个模型（id 字符串），压过 provider 自己的 model。'' = 不覆盖，用
    -- provider 的 model（今天的行为）。解析顺序 code.model → provider.model，比 provider_id 再深
    -- 一层:同一把 key 下 visitor chat 走 haiku、某张码的 cue 走 sonnet,不必复制 provider。
    model                     text          NOT NULL DEFAULT '',
    -- microsite_id —— 这张码开哪一页。NULL = 开默认的访客对话（今天的行为）。
    -- 页面是这张码的一个**渲染**：授权、配额、身份、记账全不变，只换读者看到的样子。
    -- **一张码至多一页**，所以它是码上的一列而不是一张关系表：绑定是一个事实，
    -- 两个面板都读它，谁也不存第二份。SET NULL —— 页删了码退回默认落地，而不是跟着消失。
    -- 外键在 microsites 建完之后补（这张表在它前面，内联写就是前向引用，新卷上直接失败）。
    microsite_id            uuid,
    -- page_on_code_gone —— chosen when the code is bound to a page: what happens to the page when
    -- its last code is revoked by the owner. 'trash' = the page goes to the trash with it;
    -- 'keep' = the page stays, closed (migrations/2026-12-30-page-when-code-gone.sql).
    page_on_code_gone       text          NOT NULL DEFAULT 'trash'
                                            CHECK (page_on_code_gone IN ('trash', 'keep')),
    -- bundle_id —— 这张码带的是哪一捆 block。NULL = 照旧走 role ACL + per-code denials，
    -- 所以从没组过 bundle 的实例行为一字不变。装配时**实时读**这一捆的成员：码不拿快照，
    -- owner 从捆里拿掉一块，正在跑的会话立刻就调不到了（block-model.md：不排空、不超时）。
    -- 外键补在 bundles 建完之后（那张表在这张后面）。
    bundle_id               uuid,
    -- limit_per_period —— 可再生的速率闸：{amount, unit:'turns'|'gas', period_seconds}。
    -- NULL = 不限。max_turns_per_session 是**每场**（访客开新会话就重置）、gas 是**总量**
    -- （花完手动续）；这一个是**每周期自动回满**的桶，按码共享（跟哪个访客/会话无关）。
    -- 留在码上：公开 embed 码要它，但它是码级速率闸，任何用法都适用（embed 规划 2026-09-01）。
    limit_per_period          jsonb,
    -- slug — the code's own public landing path (`/<slug>`), NOT the code itself. A visitor arriving
    -- with ?code= is bounced to /<slug>, so the raw code never sits in the URL and the landing gets a
    -- real path instead of bare `/`. Owner-set, or defaulted from a snowflake short id at create.
    -- Unique per owner (like microsite slugs). The slug is a LOCATOR, not a credential.
    slug                      citext        NOT NULL,
    created_at                timestamptz   NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX access_codes_owner_slug_idx ON access_codes (owner_id, slug);

-- events: none (a visitor identity under a code; code.redeemed is recorded by the conversation use case)
CREATE TABLE code_members (
    id            uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id       uuid          NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    display_name  text          NOT NULL,
    email         citext,
    is_anonymous  boolean       NOT NULL DEFAULT false,
    last_seen_at  timestamptz
);
CREATE UNIQUE INDEX code_members_code_name_uniq ON code_members(code_id, display_name);

-- skills —— owner-curated AI persona/能力包。每条 skill 是一段附加 system
-- prompt（"You are an expert code reviewer..."），可选附带 scripts (sandbox
-- 执行的 owner-uploaded code，未来 B4 接) + metadata + version + license。
-- owner 在 admin 里 create/edit/install；每个 InviteCode 选一组 skills，
-- visitor session 拼 base persona + 选中 skill 的 prompt。
--
-- is_builtin：seed 出来的 5 个内置 skill (Code Review / Frontend Design /
--   Resume Portfolio / Technical Interview / Conversation Report) 标 true；
--   owner 自己加的 = false。删除时 builtin 不允许删，re-seed 也以 name 为键。
-- events: none (owner configuration)
CREATE TABLE skills (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name            text          NOT NULL,
    description     text          NOT NULL DEFAULT '',
    prompt          text          NOT NULL DEFAULT '',
    scripts         jsonb         NOT NULL DEFAULT '[]'::jsonb,
    metadata        jsonb         NOT NULL DEFAULT '{}'::jsonb,
    allowed_tools   text[]        NOT NULL DEFAULT '{}',
    is_builtin      bool          NOT NULL DEFAULT false,
    -- enabled —— owner 全局开关。false = agent 永不拿到该 skill(即使挂在 role 上)。
    -- ListRoleSkills 据此过滤;owner 不必从每个 role 解绑就能临时停用一个 skill。
    enabled         bool          NOT NULL DEFAULT true,
    version         text          NOT NULL DEFAULT '',
    license         text          NOT NULL DEFAULT '',
    source          text          NOT NULL DEFAULT 'manual',
    created_at      timestamptz   NOT NULL DEFAULT now(),
    updated_at      timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX skills_owner_name_uniq ON skills(owner_id, name);

-- code_skills / code_mcp_servers 在 A.3-IAM-5 删除。访客 block gating
-- 从 access_codes.assumed_role_id 指向的 Role 推断；role_skills /
-- role_mcp_servers 才是真 source of truth。

-- mcp_servers —— owner-registered external MCP servers (URL + optional
-- auth header)。Role 通过 role_mcp_servers 引一组 server id；visitor chat
-- 把这些 server 的 tool 也加进可用列表 (ext_<server>_<tool>)。
-- auth_header_value 落 cryptobox AES-256-GCM 密文，跟 BYOAI key 同套模式
-- （INSTANCE_SECRET KEK）。
-- events: none (owner configuration)
CREATE TABLE mcp_servers (
    id                      uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id                uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name                    text          NOT NULL,
    url                     text          NOT NULL,
    auth_header_name        text          NOT NULL DEFAULT '',
    auth_header_value_enc   bytea         NOT NULL DEFAULT '\x'::bytea,
    -- granted_deps —— owner 显式授权这个 ext-mcp server 可接的 supplier 依赖名
    -- （"calendar" / "smtp"…）。ext-mcp 是最低信任（别人写的进程，owner 只是注册了
    -- URL），其工具即便声明 Requires:[calendar] 且 calendar 已连，默认也**不**注入句柄
    -- （连接器句柄带 owner 权限，自动给任意注册 server 等于把 owner 账号借出去）。owner
    -- 把某个 dep 加进这里 = 显式同意，工具才解析暴露。空 = 一个都不授权（默认拒）。
    granted_deps            text[]        NOT NULL DEFAULT '{}',
    created_at              timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX mcp_servers_owner_name_uniq ON mcp_servers(owner_id, name);

-- prompts —— owner-scoped persona/instruction 片段库。
-- 设计 [[iam-role-pivot-plan]]：type 通用命名，挂 role 后语义角色叫"role
-- prompt"，但 type 本身不带这个限定（未来 skill / page 也可能复用同张表）。
-- builtin（is_builtin=true）现在只有一行 "public" —— claim 时种，删除被
-- repo 层拒；owner 自己加的 = false。
-- events: none (owner configuration)
CREATE TABLE prompts (
    id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name         text          NOT NULL,
    body         text          NOT NULL DEFAULT '',
    description  text          NOT NULL DEFAULT '',
    is_builtin   boolean       NOT NULL DEFAULT false,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX prompts_owner_name_uniq ON prompts(owner_id, name);

-- roles —— owner-scoped visitor 身份原型。one-stop config：persona (Prompt) +
-- 可见 corpus (URI globs via role_corpus_uris) + 解锁的 block (Skills via
-- role_skills + MCP servers via role_mcp_servers)。每张 access_code 挂一个
-- assumed_role_id；session start 时拍 RoleSnapshot 进 session_data，跟 role
-- 解耦（owner 改 role 不影响 in-flight session）。
--
-- public role：claim 时种，is_builtin=true，公开 corpus URIs / 无 skill /
--   无 mcp / prompt 挂 public prompt；不可删（repo 层拒）。owner 不显式
--   选 role 时 access_code 默认挂这条。
-- events: none (owner configuration)
CREATE TABLE roles (
    id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id     uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name         text          NOT NULL,
    description  text          NOT NULL DEFAULT '',
    -- greeting —— 访客在名字选择器看到的「这是什么」介绍(per-role,owner 可改)。
    -- 空 = picker 用按 owner handle 拼的默认。
    greeting     text          NOT NULL DEFAULT '',
    prompt_id    uuid          REFERENCES prompts(id) ON DELETE SET NULL,
    is_builtin   boolean       NOT NULL DEFAULT false,
    -- dock_buttons —— #109/#110 这个 role 的 ≤2 个 chat dock 按钮：[{block_id, trigger}]。
    -- 访客点按钮 = 发触发词（快捷方式）。冻进 RoleSnapshot；title 解析 + code-deny 过滤在会话装配层。
    dock_buttons jsonb         NOT NULL DEFAULT '[]'::jsonb,
    -- require_ghost_evidence —— F-A-10: 开则「内容型引导 ghost」只提有 evidence_refs 的 waypoint;
    -- 空证据的**非终点** waypoint 不当 steering ghost 提出(prompt 规则6从"写着不强制"变成真强制)。
    -- **终点/工具 waypoint(预约)不受影响,永远可提**(它们本就没语料证据)。per-role,code 可覆盖。
    require_ghost_evidence boolean NOT NULL DEFAULT false,
    -- provider_id —— 这个 role 用哪个 provider。NULL = owner 默认。挂在码上的那个压过它。
    provider_id  uuid          REFERENCES owner_providers(id) ON DELETE SET NULL,
    -- gas_metered —— 这个 role 挂不挂油表。false(默认)= 一次 gas 查询都不发,跟今天完全同一条路;
    -- true = 每轮先看它指向的那箱油(#7)。
    gas_metered  boolean       NOT NULL DEFAULT false,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX roles_owner_name_uniq ON roles(owner_id, name);

-- role_corpus_uris —— Role 持的"可见 corpus URI 白名单"。glob 用现
-- compileGlob 方言（** 跨 /，* 不跨）。raw://** 永远 deny，跟此表配置无关
-- （hardcode in Role.AllowsCorpus）；空表 = 该 role 看不到任何 corpus。
-- events: none (owner configuration, part of a role)
CREATE TABLE role_corpus_uris (
    role_id      uuid          NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    uri_pattern  text          NOT NULL,
    PRIMARY KEY (role_id, uri_pattern)
);

-- role_waypoints —— ghost-steering: owner 在 role 上写的引导目的地(waypoint)。跟 role_corpus_uris
-- 一样是 role 的 join；session freeze 时随 RoleSnapshot 冻结,且 evidence_refs 逐条过 role 授权 glob,
-- 全越界的 waypoint 在冻结那刻整条丢弃(feasibility floor)。waypoint_id 是 owner 写的 slug(heading tag)。
-- code_waypoints —— ghost-steering 目的地的 **per-code 覆盖层**（mirrors role_waypoints）。
-- role 是「这个受众」的目的地；code 是「这一次邀约」的。合并语义（domain.MergeWaypoints）：
-- 同 waypoint_id → code 整条覆盖 role 的，新 id → 追加；code 不配 → 完全继承 role 的。
-- 冻结那刻仍过 FilterWaypointsByCorpus —— code 不能借覆盖引向 role 看不见的证据。
-- events: none (owner configuration, part of a code)
CREATE TABLE code_waypoints (
    code_id       uuid          NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    waypoint_id   text          NOT NULL,
    description   text          NOT NULL,
    weight        integer       NOT NULL DEFAULT 1,
    evidence_refs jsonb         NOT NULL DEFAULT '[]'::jsonb,
    is_terminal   boolean       NOT NULL DEFAULT false,
    PRIMARY KEY (code_id, waypoint_id)
);

-- events: none (owner configuration, part of a role)
CREATE TABLE role_waypoints (
    role_id       uuid          NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    waypoint_id   text          NOT NULL,
    description   text          NOT NULL,
    weight        integer       NOT NULL DEFAULT 1,
    evidence_refs jsonb         NOT NULL DEFAULT '[]'::jsonb,
    is_terminal   boolean       NOT NULL DEFAULT false,
    PRIMARY KEY (role_id, waypoint_id)
);

-- role_skills —— Role ↔ Skill 多对多。code 不再直接挂 skill；走 role 转一层。
-- events: none (owner configuration, part of a role)
CREATE TABLE role_skills (
    role_id   uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    skill_id  uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, skill_id)
);

CREATE INDEX role_skills_skill_idx ON role_skills(skill_id);

-- role_mcp_servers —— Role ↔ MCP server 多对多。同上，code 不再直接挂。
-- events: none (owner configuration, part of a role)
CREATE TABLE role_mcp_servers (
    role_id        uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
    mcp_server_id  uuid NOT NULL REFERENCES mcp_servers(id) ON DELETE CASCADE,
    PRIMARY KEY (role_id, mcp_server_id)
);

CREATE INDEX role_mcp_servers_server_idx ON role_mcp_servers(mcp_server_id);

-- access_codes.assumed_role_id —— A.3-IAM-5 NOT NULL：每张码必挂 role。
-- 不显式选 = 上层 usecase 默认绑 owner 的 public role。
ALTER TABLE access_codes
    ADD COLUMN assumed_role_id uuid NOT NULL REFERENCES roles(id) ON DELETE RESTRICT;

-- access_codes.prompt_id —— #104 per-code prompt：这张码自带一份集中管理的 prompt
-- (引 prompts 库，跟 roles.prompt_id 同款)。session freeze 时把它的 body 冻进
-- RoleSnapshot.code_prompt_body，persona 在 role persona 之后**叠加**它。可选；
-- 删 prompt → SET NULL(码继续用，只是没那段 per-code persona)。
ALTER TABLE access_codes
    ADD COLUMN prompt_id uuid REFERENCES prompts(id) ON DELETE SET NULL;

-- access_codes.inline_prompt —— #104 扩展：per-code prompt 的**内联**形态。跟 prompt_id 二选一：
-- 内联非空 → 冻进 RoleSnapshot.code_prompt_body（优先于 prompt_id 库引用）；空 → 走 prompt_id。
-- 给"发码方随码带一段 persona 上下文、又不想污染 owner 的 prompt 库"用（job-loop 发 app-码时把
-- recruiter 应聘身份写这里 —— core 无脑注入，不知道内容语义、不反查 application）。
ALTER TABLE access_codes
    ADD COLUMN inline_prompt text NOT NULL DEFAULT '';

-- assets —— owner-uploaded 二进制 (图片 / 附件) 的元数据。bytes 落 MinIO
-- (key = '<owner_id>/<asset_id>')；元数据在这里。
--
-- 引用完整性：asset 行只有在归属一个 holder 实体 (post / 未来 wiki /
-- output / ...) 时才存在。upload 不能脱离 holder 单独发生——只走 multipart
-- save (POST /api/admin/writings/ 接 writing fields + 内联 image file)。upload
-- + insert assets 行 + insert/update post 在一个事务里。
--
-- holder_id 是对应实体的 UUID（post.id / wiki.id / ...）。PG 不支持
-- polymorphic FK 所以这列不挂 DB-level 外键；引用完整性靠 app 层在 holder
-- CRUD 事务里维护：
--   - create holder + 它的图：同事务 INSERT post + INSERT assets
--   - delete holder：同事务 DELETE assets WHERE holder_id = post.id；
--     commit 后批删 MinIO blob (best-effort，失败 log；dead blob 对业务
--     不可见，不影响 invariant)
--   - update holder body：diff old / new asset refs 同事务清失效
--
-- 没有 "draft" state：editor 内 owner 粘/拖图存浏览器内存，点 save 才一并
-- multipart 提交。owner 关浏览器 = 图根本没到 server。所以 orphan 不可能
-- 出现，不需要 scan / sweeper / GC。
--
-- 没 owner_id 列：归属链 asset → holder (post / wiki / ...) → 该实体的
-- owner_id；多一层 indirection 但去掉冗余。storage_key = '<holder_id>/<asset_id>'
-- 让 storage 也按 holder 分目录，prefix-list / batch-delete 同时方便。
-- Global asset pool (docs/design/global-assets.md). An asset belongs to an OWNER,
-- not a holder: the owner uploads into the pool, and corpus entries / microsites
-- REFERENCE assets (see asset_references). A referenced asset can't be deleted —
-- the referrer goes first. owner_id is the ownership link; holder_id is kept
-- nullable only as a migration breadcrumb (the note an existing image came from);
-- asset_references is authoritative for "in use", never holder_id.
-- events: none (owner media pool; no consumer)
CREATE TABLE assets (
    id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id           uuid          NOT NULL,
    holder_id          uuid,
    -- kind —— 'image'（正文配图 / hero）| 'attachment'（可下载的附件，如 PDF）。
    -- 收什么类型、多大，按 kind 分：一段视频天生比一张图大，拿同一个数卡它等于禁掉视频。
    kind               text          NOT NULL DEFAULT 'image',
    storage_key        text          NOT NULL,
    content_type       text          NOT NULL DEFAULT 'application/octet-stream',
    size_bytes         bigint        NOT NULL DEFAULT 0,
    sha256             text          NOT NULL DEFAULT '',
    original_filename  text          NOT NULL DEFAULT '',
    created_at         timestamptz   NOT NULL DEFAULT now(),
    -- deleted_at —— in the trash since (NULL = live): not served, not listed; blob and row are
    -- purged 90 days on (migrations/2026-10-08-asset-trash.sql).
    deleted_at         timestamptz   NULL
);

CREATE INDEX assets_owner_idx ON assets(owner_id);
CREATE INDEX assets_trash_idx ON assets(owner_id, deleted_at) WHERE deleted_at IS NOT NULL;

-- asset_references —— every live use of a pool asset. A corpus entry references an
-- asset (cover or body 'standmeet-asset:<id>'), a microsite references one from its
-- source. DeleteAsset refuses while any row here points at the asset, and names the
-- referrers. Each referrer rewrites its own rows inside its own write transaction;
-- ON DELETE CASCADE is belt-and-suspenders (the guard means an asset delete never
-- reaches a referenced row).
-- events: none (derived from each referrer's content, rewritten in its write)
CREATE TABLE asset_references (
    asset_id      uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
    referrer_kind text NOT NULL,
    referrer_id   uuid NOT NULL,
    PRIMARY KEY (asset_id, referrer_kind, referrer_id)
);

CREATE INDEX asset_references_referrer_idx ON asset_references(referrer_kind, referrer_id);

-- writing note 现同住 corpus_notes（genre='writing'）；cover_image_asset_id FK 重指 assets（writings 已删，
-- #151）。assets 在本文件后于 corpus_notes 声明,故 FK 在此 ALTER 补挂(不能在建表处前向引用)。
ALTER TABLE corpus_notes
    ADD CONSTRAINT corpus_notes_cover_asset_fk
    FOREIGN KEY (cover_image_asset_id) REFERENCES assets(id) ON DELETE SET NULL;

-- writings 表已删除:owner 公开发表的"作品"折进 corpus_notes(genre='writing'，#151)。writing 专属语义
-- (slug / visibility / locked_body / cover_* / read_minutes / cross_refs / published_at)现是 corpus_notes
-- 上的专属列;body_md→body, path 不存(派生 "writings/"+slug), obsidian 元数据复用共享列。slug 唯一 +
-- published 列表索引见 corpus_notes 建表处的 partial index。

-- writing_refs —— writing 内 `[[slug]]` / `[[Title]]` 双链的边表。src/dst 现指向 corpus_notes(genre=
-- 'writing')（writings 表已删，#151）。
--
-- body 里 owner 写 `[[X]]`，SaveWriting 同事务 resolve X 到目标 note.id (规则：先按 slug case-
-- insensitive，没中再按 title fallback；都没中就不入边，render 那侧留原字面 [[X]] 当文字)。每次 save
-- 走 "delete all where src=this_writing → insert new" 重建 src 出度，简单不易漂。
--
-- 双向 lookup：(src) 出度跟 SaveWriting 共事务一起更新；(dst) 入度（= backlinks）由 public /writings GET
-- 时按 dst 查（只列 published 的源）。
--
-- FK cascade ON DELETE：src 或 dst note 删了 → 对应边自动消失。
-- events: none (derived from writing bodies; writing.published / writing.unpublished carry the change)
CREATE TABLE writing_refs (
    src_writing_id  uuid          NOT NULL REFERENCES corpus_notes(id) ON DELETE CASCADE,
    dst_writing_id  uuid          NOT NULL REFERENCES corpus_notes(id) ON DELETE CASCADE,
    owner_id        uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    created_at      timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (src_writing_id, dst_writing_id)
);
CREATE INDEX writing_refs_dst_idx ON writing_refs(dst_writing_id);
CREATE INDEX writing_refs_owner_dst_idx ON writing_refs(owner_id, dst_writing_id);

-- handle_aliases —— owner 改 handle 后旧 handle 入这里，旧 URL 仍能 resolve
-- 到同一个 owner。GetByHandle 走 owners.handle 优先，未命中走 alias。
-- events: none (derived: written by the owner's handle change)
CREATE TABLE handle_aliases (
    handle      citext        PRIMARY KEY,
    owner_id    uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    created_at  timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX handle_aliases_owner_idx ON handle_aliases(owner_id);

-- events: none (its facts are recorded as domain events by the conversation use cases: conversation.started, conversation.pruned)
CREATE TABLE conversations (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    mode            text          NOT NULL,
    code_id         uuid          REFERENCES access_codes(id) ON DELETE SET NULL,
    member_id       uuid          REFERENCES code_members(id) ON DELETE SET NULL,
    visitor_name    text          NOT NULL DEFAULT '',
    started_at      timestamptz   NOT NULL DEFAULT now(),
    last_at         timestamptz   NOT NULL DEFAULT now(),
    -- summary / report 是独立的 chat_reports 表(一会话一份),不挂 conversations 行。
    -- client_ip：访客创建会话时的来源 IP（chi.RealIP 解出的 host，去 port）。
    -- 给 owner「IP 感知」用：admin conversations 列表展示，配合 banned_ips 封禁。
    -- 空串 = 未知（老行 / 拿不到）。存 text 而非 inet：对畸形值宽容，不让一条
    -- 怪 header 把会话创建整崩。
    client_ip       text          NOT NULL DEFAULT '',
    -- doc_key：这段对话属于哪个 surface。'' = 主聊天（首页 Hero）；否则 = 访客
    -- 当时所在 doc 的 path（如 'projects/lucerna'）。一个 member 可以有多段对话：
    -- 主聊天一段 + 每篇 doc 的浮窗各一段，transcript 彼此独立。turn 配额仍按 member
    -- 汇总（共享预算），「互通」靠 AI 读该 member 全部对话实现。
    doc_key         text          NOT NULL DEFAULT '',
    -- degraded —— '' | 'fallback' (a turn ran on another provider than meant) | 'held' (the visitor
    -- was told the owner cannot answer now). docs/design/provider-fallback.md.
    degraded        text          NOT NULL DEFAULT '' CHECK (degraded IN ('', 'fallback', 'held'))
);

-- 一个 member 每个 surface（doc_key）唯一一段对话，让 find-or-create 幂等。
-- 对话不会结束（生成 summary 不封口），所以一个 member+surface 永远续同一段。
CREATE UNIQUE INDEX conversations_member_dockey_open_uniq
    ON conversations(member_id, doc_key)
    WHERE member_id IS NOT NULL;

-- public_conversation_policy —— how the owner keeps codeless (public / byoai) conversations,
-- which anyone can create and so can pile up. save=false: their messages are never written.
-- prune_cron: a schedule deleting those idle > retention_days ('' = off, the default).
-- last_run_at is the mark the cron is evaluated from. Coded conversations are never affected.
-- No row = save, no prune.
-- events: none (owner configuration)
CREATE TABLE public_conversation_policy (
    owner_id        uuid          PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE,
    save            boolean       NOT NULL DEFAULT true,
    prune_cron      text          NOT NULL DEFAULT '',
    retention_days  integer       NOT NULL DEFAULT 30,
    last_run_at     timestamptz   NOT NULL DEFAULT now()
);

-- dialogs —— 一轮「人问 + AI 答」= 一个 dialog（中间分组层）。内容留在 messages（每个 dialog
-- 恰好 2 条：role='visitor' 的 Q + role='assistant' 的 A）；dialog 只给这一轮一个身份/时序锚点
-- （曾经 AppendDialog 借 assistant message id 冒充 dialog id，现在有真 id）。未来 backlinks /
-- per-dialog 操作用它的 id。turn count 仍数 visitor message（每 dialog 一条），语义不变。
-- events: none (conversation.message is recorded by the conversation use case)
CREATE TABLE dialogs (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id  uuid          NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    created_at       timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX dialogs_conversation_idx ON dialogs(conversation_id);

-- events: none (conversation.message is recorded by the conversation use case)
CREATE TABLE messages (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id  uuid          NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    -- dialog_id：这条 message 属于哪一轮。级联链 conversation → dialogs → messages（删会话，
    -- dialog 与 message 一起走）。conversation_id 保留（现有 transcript/count 直读，且给一条
    -- 独立的 CASCADE 路径），两条 CASCADE 都指向删除，不冲突。
    dialog_id        uuid          NOT NULL REFERENCES dialogs(id) ON DELETE CASCADE,
    role             text          NOT NULL,
    body             text          NOT NULL,
    tool_calls       jsonb,
    cited_wiki_ids   uuid[]        NOT NULL DEFAULT '{}',
    cited_output_ids uuid[]        NOT NULL DEFAULT '{}',
    -- cited_subjectivity_ids：本轮引用且被 owner opt-in（show_as_source=true）的 subjectivity
    -- 笔记。subjectivity 默认私有（不引用）；仅 opt-in 的进这里，走 subjectivity_refs 展示。
    cited_subjectivity_ids uuid[]  NOT NULL DEFAULT '{}',
    -- cited_writing_ids：本轮引用的 writing（公开发布内容，读了就引，无 show_as_source gate）。
    cited_writing_ids uuid[]       NOT NULL DEFAULT '{}',
    -- grounded_subjectivity_ids：本轮读到、但**没有** opt-in 的 subjectivity 笔记 —— 塑造了
    -- 声音却不进访客 footer 的那些。以前这些 id 在 show_as_source gate 上被直接丢掉
    -- （dialog.go 的 continue），于是 owner 无从知道自己写的 standpoint 笔记有没有起过作用
    -- （F-A-27）。跟 cited_ 分成两列而不是加一个标志位：访客那条路只读 cited_，多一列就
    -- **结构上**不可能漏进 footer，而不是靠每个读者记得过滤。
    --
    -- 只存 id。展示时 admin transcript 只 hydrate 标题和路径，不取正文 —— owner 要判断的是
    -- 「哪几条在起作用」，不需要把私有正文复制进会话表。
    grounded_subjectivity_ids uuid[] NOT NULL DEFAULT '{}',
    created_at       timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX messages_dialog_idx ON messages(dialog_id);

-- retention_bundles —— the one clock of ephemeral things (docs/design/job-loop-retention.md): an
-- assessment (job_seen) or a microsite is ephemeral iff it has a bundle_id. Deleting the row makes
-- every member forever (ON DELETE SET NULL). See migrations/2026-10-13-retention-bundles.sql.
-- events: none (its facts are recorded as domain events by the owner use cases: retention.bundle_cleared, retention.bundle_restored)
CREATE TABLE retention_bundles (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    last_touched_at timestamptz NOT NULL DEFAULT now(),
    keep            boolean     NOT NULL DEFAULT false,
    cleared_at      timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX retention_bundles_due_idx
    ON retention_bundles (last_touched_at) WHERE cleared_at IS NULL AND NOT keep;

-- microsites —— owner 自定义 React 页面。
-- events: none (its facts are recorded as domain events by the owner use cases: page.promoted_live, page.rolled_back, page.unpublished)
CREATE TABLE microsites (
    id                     uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id               uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    slug                   citext        NOT NULL,
    title                  text          NOT NULL DEFAULT '',
    status                 text          NOT NULL DEFAULT 'active',
    live_build_id          uuid,
    staging_build_id       uuid,
    previous_live_build_id uuid,
    -- allow_byoai —— 没有人出示 grant 时，这一页给不给读者用自己的 key。
    -- **来了 code 就作废**：出示的 grant 决定一切，页面自己的设置只在无人出示时生效（I-4）。
    allow_byoai            boolean       NOT NULL DEFAULT false,
    -- store_writable — whether visitors may WRITE this page's microsite_store namespace. Default false:
    -- a page has zero write attack surface until the owner explicitly opens it (security model C).
    -- Reads are not gated by this; writes are (+ per-page quota, doc-size cap, per-IP rate limit).
    store_writable         boolean       NOT NULL DEFAULT false,
    -- seo_title / seo_description — per-page SEO injected into the served page's <head> (SEO follows
    -- each microsite, not a global setting). Null = none injected (the built page keeps its own).
    seo_title              text,
    seo_description        text,
    -- seo_image — the Open Graph / share-card image URL for this page (og:image, twitter:image).
    seo_image              text,
    created_at             timestamptz   NOT NULL DEFAULT now(),
    updated_at             timestamptz   NOT NULL DEFAULT now(),
    -- bundle_id —— ephemeral: the page lives on this bundle's clock; NULL = forever. expired_at ——
    -- set when the clock ran out (the page is then in the trash and its URL says "expired").
    bundle_id              uuid          REFERENCES retention_bundles(id) ON DELETE SET NULL,
    expired_at             timestamptz
);
CREATE INDEX microsites_bundle_idx ON microsites (bundle_id) WHERE bundle_id IS NOT NULL;

-- microsite_access —— "open without an access code", per page (owner decision 2026-09-28). No row =
-- the default: open iff no code was ever bound to the page (a bound page starts closed, and stays
-- closed when its code is revoked); a row =
-- the owner's explicit choice. A closed page is served only to a visitor whose code session is
-- bound to it, or to the signed-in owner — every file under /p/<slug>, since the built JS carries
-- the page's text too.
-- events: none (owner configuration)
CREATE TABLE microsite_access (
    page_id           uuid        PRIMARY KEY REFERENCES microsites(id) ON DELETE CASCADE,
    owner_id          uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    open_without_code boolean     NOT NULL,
    updated_at        timestamptz NOT NULL DEFAULT now()
);

-- microsite_opens_without_code —— the ONE definition of "may this page be opened without a code":
-- the owner's explicit choice, else open iff no code was ever bound (any status: a revoked code must
-- not turn its page public). Every reader (the admin list, the serve check) calls this, so the
-- default rule cannot drift between them.
CREATE FUNCTION microsite_opens_without_code(page uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(
        (SELECT ma.open_without_code FROM microsite_access ma WHERE ma.page_id = page),
        NOT EXISTS (SELECT 1 FROM access_codes ac WHERE ac.microsite_id = page)
    )
$$;

-- microsite_closed_when_code_leaves —— "ever bound" above is read from the codes that point at the
-- page now. A code that is bound to another page, unbound or deleted leaves none, so the page it
-- left is recorded as closed here. An existing row is the owner's choice and is not touched. See
-- migrations/2026-12-31-page-when-code-moved.sql.
CREATE FUNCTION microsite_closed_when_code_leaves() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO microsite_access (page_id, owner_id, open_without_code)
    SELECT m.id, m.owner_id, false FROM microsites m WHERE m.id = OLD.microsite_id
    ON CONFLICT (page_id) DO NOTHING;
    RETURN NULL;
END $$;

CREATE TRIGGER access_codes_page_left_upd AFTER UPDATE OF microsite_id ON access_codes
    FOR EACH ROW WHEN (OLD.microsite_id IS NOT NULL AND OLD.microsite_id IS DISTINCT FROM NEW.microsite_id)
    EXECUTE FUNCTION microsite_closed_when_code_leaves();
CREATE TRIGGER access_codes_page_left_del AFTER DELETE ON access_codes
    FOR EACH ROW WHEN (OLD.microsite_id IS NOT NULL)
    EXECUTE FUNCTION microsite_closed_when_code_leaves();

-- access_code_follows_page —— a code bound to an ephemeral page lives on the page's clock
-- (docs/design/job-loop-retention.md), not its own expires_at. See
-- migrations/2026-10-15-access-code-expiry.sql.
CREATE FUNCTION access_code_follows_page(page uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT EXISTS (SELECT 1 FROM microsites m
                   WHERE m.id = page AND m.status <> 'deleted' AND m.bundle_id IS NOT NULL)
$$;

-- access_code_expired —— the ONE definition of "this code is past its expiry": the door, the
-- session sweep, the list filter and the counts all call it.
CREATE FUNCTION access_code_expired(expires timestamptz, page uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
    SELECT expires IS NOT NULL AND expires <= now() AND NOT access_code_follows_page(page)
$$;

-- Partial: uniqueness holds only among LIVE rows, so a soft-deleted slug (DeletePage sets
-- status='deleted') frees up and can be recreated by a normal microsite.
CREATE UNIQUE INDEX microsites_owner_slug_idx ON microsites(owner_id, slug) WHERE status <> 'deleted';

-- The reserved `home` page is a singleton: at most one row per owner in ANY status (live or dead),
-- so a tombstone can never coexist with a live home. CreatePage(home) get-or-restores instead of
-- inserting a second (EnsureHomepage), and DeletePage refuses `home` outright.
CREATE UNIQUE INDEX microsites_one_home_per_owner ON microsites(owner_id) WHERE slug = 'home';

-- access_codes.microsite_id 的外键：这张表在 access_codes 之后建，所以约束补在这里。
ALTER TABLE access_codes
    ADD CONSTRAINT access_codes_microsite_id_fkey
    FOREIGN KEY (microsite_id) REFERENCES microsites(id) ON DELETE SET NULL;
CREATE INDEX access_codes_microsite_idx ON access_codes(microsite_id);

-- embeds —— owner 的 embed widget 配置。一个 embed = "把某张码作为 <standmeet-chat> 暴露,
-- 只在这些来源站上生效"。**embed 指向 code**（embed 是包着码的配置,它引用它暴露的那张码）,
-- 不是码指向 embed。来源白名单住在这儿而不是码上：码是凭据,"widget 在哪渲染"是 embed 的属性
-- （embed 规划 2026-09-01）。删码 → embed 跟着走（CASCADE）：没有码的 embed 无意义。
-- events: none (owner configuration)
CREATE TABLE embeds (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    -- code_id —— 这个 embed 暴露哪张码。widget 用这张码建会话,embed 在它外面加来源限制。
    code_id          uuid          NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    label            text          NOT NULL DEFAULT '',
    -- allowed_origins —— 允许这个 embed 在哪些来源站上建会话。空 = 不限。非空 = 只有 Origin
    -- 在表里的请求能用这个 embed 暴露的码。embed 是公开 HTML,钉住来源才能让泄露的码不能到处用。
    allowed_origins  jsonb         NOT NULL DEFAULT '[]'::jsonb,
    -- key_id / public_key —— 每-embed 的 Ed25519 凭据。widget 用私钥签 JWT，服务端按 key_id
    -- 反查公钥验签，再反查出 code_id 发会话。**code 明文不进客户端**，只这把可撤销的密钥进。
    -- nullable：没有 key 的 embed 退回明文 code 那条老路（向后兼容）。
    key_id           uuid,
    public_key       text,
    -- sync_mode —— how the site behind this embed keeps up with the corpus: 'copy' = it keeps a
    -- copy and the embed's update hook tells it what changed; 'live' = it reads per request, no hook.
    sync_mode        text          NOT NULL DEFAULT 'live' CHECK (sync_mode IN ('live', 'copy')),
    created_at       timestamptz   NOT NULL DEFAULT now(),
    updated_at       timestamptz   NOT NULL DEFAULT now()
);
CREATE INDEX embeds_owner_idx ON embeds(owner_id);
-- key_id 唯一（NULL 各不相同，多个无 key 的 embed 可共存）：JWT 的 kid 反查必须命中唯一一行。
CREATE UNIQUE INDEX embeds_key_id_uniq ON embeds(key_id);
-- code_id 唯一：一张码最多被一个 embed 暴露，来源白名单才有唯一确定的那一份
-- （两个 embed 挂同一张码时，GetEmbedForCode:one 取哪份白名单是未定义的）。
CREATE UNIQUE INDEX embeds_code_uniq ON embeds(code_id);

-- events: none (microsite.build.settled is recorded by the owner use case)
CREATE TABLE microsite_builds (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id         uuid          NOT NULL REFERENCES microsites(id) ON DELETE CASCADE,
    status          text          NOT NULL DEFAULT 'pending',
    source_files    jsonb         NOT NULL DEFAULT '{}'::jsonb,
    output_path     text          NOT NULL DEFAULT '',
    error_message   text          NOT NULL DEFAULT '',
    created_at      timestamptz   NOT NULL DEFAULT now(),
    built_at        timestamptz,
    -- claimed_at —— the lease of the builder working on this row; refreshed while it builds. A
    -- `building` row whose lease ran out belongs to a builder that is gone and is claimable again.
    claimed_at      timestamptz,
    -- shell —— the page template this row was built into (a hash of it), stamped at claim; '' = before
    -- this column. The SDK is the site's and never in a build. A live build in another shell is
    -- rebuilt by the instance itself.
    shell           text          NOT NULL DEFAULT '',
    -- rebuild_of —— the live build this row builds again, from the same source, into a new shell.
    -- NULL = the owner's own build.
    rebuild_of      uuid          REFERENCES microsite_builds(id) ON DELETE SET NULL
);
CREATE INDEX microsite_builds_rebuild_of_idx ON microsite_builds (rebuild_of) WHERE rebuild_of IS NOT NULL;

-- A microsite's own persistence namespace is NOT a table here. Each page gets its OWN Postgres
-- schema (page_<id>) with a generic records(collection, doc jsonb) table — the capstore pattern
-- (internal/plugin/blockstore, KindMicrosite), same isolation as a plugin: physical schema
-- separation (not a shared table keyed by id), created on page create, DROP SCHEMA CASCADE on page
-- delete. See internal/owner/usecase/microsite_store.go. The only microsite_store traces in core are
-- the microsites.store_writable flag above (whether visitors may write it — security model C) and
-- the policy row below.

-- microsite_store_policy —— the owner's rules for one page's store: how many documents it may hold
-- (max_docs), and whether a new document waits for the owner's approval before visitors see it
-- (review). No row = the defaults (500, no review).
-- events: none (owner configuration)
CREATE TABLE microsite_store_policy (
    page_id     uuid        PRIMARY KEY REFERENCES microsites(id) ON DELETE CASCADE,
    max_docs    integer     NOT NULL DEFAULT 500 CHECK (max_docs > 0),
    review      boolean     NOT NULL DEFAULT false,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

-- access_requests —— visitor 在 /<handle>/gate 留言（无 code 时）。
-- owner 在 /admin/requests 看；open → replied (回邮件后) / closed (无视)。
-- events: none (its facts are recorded as domain events by the access use cases: access_request.created, access_request.status_changed)
CREATE TABLE access_requests (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name        text          NOT NULL DEFAULT '',
    org         text          NOT NULL DEFAULT '',
    email       citext        NOT NULL,
    message     text          NOT NULL DEFAULT '',
    status      text          NOT NULL DEFAULT 'open'
                              CHECK (status IN ('open', 'replied', 'closed')),
    created_at  timestamptz   NOT NULL DEFAULT now(),
    -- mail_job_id —— the approval mail's job; its state is the row's mail state
    -- (sending / sent / failed). The row turns replied only after that mail went out.
    mail_job_id       bigint,
    -- notify_claimed_at —— this request took one of the owner's notification slots (the
    -- email-bomb cap counts these per owner per hour); notified_at —— that mail went out.
    notify_claimed_at timestamptz,
    notified_at       timestamptz
);

CREATE INDEX access_requests_owner_status_idx
    ON access_requests(owner_id, status, created_at DESC);

-- page_content —— owner public page 内容（hero / insights / projects /
-- where / contact）。Singleton-per-owner（PK = owner_id）。各 section 用
-- jsonb 存 schemaless 结构。设计稿 J / page-content.js 是字段语义来源。
-- events: none (owner configuration)
CREATE TABLE page_content (
    owner_id        uuid          PRIMARY KEY REFERENCES owners(id) ON DELETE CASCADE,
    hero_prose      text          NOT NULL DEFAULT '',
    hero_examples   jsonb         NOT NULL DEFAULT '[]'::jsonb,
    insights        jsonb         NOT NULL DEFAULT '[]'::jsonb,
    projects        jsonb         NOT NULL DEFAULT '[]'::jsonb,
    where_section   jsonb         NOT NULL DEFAULT '{}'::jsonb,
    contact         jsonb         NOT NULL DEFAULT '{}'::jsonb,
    updated_at      timestamptz   NOT NULL DEFAULT now()
);

-- job_sources —— owner 注册的 job source（greenhouse / lever / ashby /
-- remoteok / wwr / hn_hiring 等）。MCP `jobs.register_source` 写一行，
-- `jobs.fetch_new` 按这条 row 找 fetcher adapter + 抓真 API。
-- events: none (owner configuration)
CREATE TABLE job_sources (
    id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    kind            text          NOT NULL
                                  CHECK (kind IN (
                                    'greenhouse','lever','ashby',
                                    'remoteok','wwr','hn_hiring',
                                    'smartrecruiters','workable',
                                    'jba','workday','bamboohr',
                                    'jobicy','remotive','himalayas',
                                    'working_nomads','recruitee',
                                    'jobposting_jsonld','rss')),
    -- config 形状跟 kind 走: greenhouse / lever / ashby / smartrecruiters /
    -- workable 需 {"company": "..."}; wwr 需 {"categories": ["..."]};
    -- remoteok / hn_hiring 不需要 (空 object)。
    config          jsonb         NOT NULL DEFAULT '{}'::jsonb,
    label           text          NOT NULL,
    last_fetched_at timestamptz,
    -- last_attempted_at / last_error —— **「取过但每次都失败」跟「从没取过」必须分得开**。
    -- 只有 last_fetched_at 的时候，一个每次 400 的源和一个从没被碰过的源在
    -- /admin/sources 上是同一行字 `never fetched`，而这一页存在的理由就是回答
    -- 「我这个源还活着吗」（F-E-18）。成败都写这两列；成功时 last_error 是空串，
    -- 不是 NULL —— 这一列永远有值，读的人不必分辨「没写」和「没错」。
    last_attempted_at timestamptz,
    last_error      text          NOT NULL DEFAULT '',
    created_at      timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX job_sources_owner_idx ON job_sources(owner_id, created_at DESC);

-- job_fingerprints —— 跨日 dedup 用; (source_id, external_id) 见过的就
-- 不再返回。永不过期 (TTL 用 source 级别 GC); external_id 是各 source
-- 自带的稳定 ID (greenhouse.id / lever.id / hn.comment_id / wwr.guid 等)。
-- events: none (derived dedup cache)
CREATE TABLE job_fingerprints (
    source_id     uuid          NOT NULL REFERENCES job_sources(id) ON DELETE CASCADE,
    external_id   text          NOT NULL,
    first_seen_at timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (source_id, external_id)
);

-- resume_masters —— a named, persistent résumé (docs/design/resume-masters.md): resume_content only,
-- no job, no access code, no expiry. Drafts (below, 1 day) start from one. At most one default per
-- owner (the partial unique index).
-- events: none (owner configuration)
CREATE TABLE resume_masters (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id       uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name           text        NOT NULL,
    resume_content jsonb       NOT NULL,
    is_default     boolean     NOT NULL DEFAULT false,
    -- from_company —— the company of the draft this master was last saved from ('' = written here or
    -- blank). A label, not a reference: the draft expires within a day.
    from_company   text        NOT NULL DEFAULT '',
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    -- deleted_at —— in the trash since (NULL = live); purged 90 days on
    -- (migrations/2026-10-08-resume-master-trash.sql).
    deleted_at     timestamptz NULL
);

CREATE INDEX resume_masters_owner_page_idx ON resume_masters(owner_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX resume_masters_one_default
    ON resume_masters(owner_id) WHERE is_default AND deleted_at IS NULL;
CREATE INDEX resume_masters_trash_idx
    ON resume_masters(owner_id, deleted_at) WHERE deleted_at IS NOT NULL;

-- resume_drafts —— Phase 2 中间态：Claude 给出 resume_content 后 owner
-- 还在 preview 看，没点头 commit。draft 1d TTL（跟 Redis job 池子同周期），
-- 过期归 expires_at < now() 的 background sweeper 清。
--
-- 关键设计：PDF 永远 ephemeral —— 表里只存结构化数据，server 端不落任何
-- PDF 文件。owner 看预览是 admin 浏览器里的 React `ResumePage` 组件（同样
-- 用作 print 路由的源）；终稿 PDF 在 applications.commit 时由 gotenberg
-- sidecar 抓 print 路由现场渲染 bytes 塞 MCP 响应，Claude 拿去经 Playwright
-- MCP 投。
-- events: none (a draft; application.committed is recorded when it is committed)
CREATE TABLE resume_drafts (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    -- job_cache_id 是 Redis key 后半段（job:{owner_id}:{job_cache_id}）。
    -- L.13 决策：draft 创建时已经把 job snapshot 复制到 job_snapshot 列了，
    -- commit 时不必再回查 Redis；保留 job_cache_id 给 admin "未发草稿"
    -- 视图显示 "这个草稿是给哪条 job 的"。
    job_cache_id     text          NOT NULL,
    job_snapshot     jsonb         NOT NULL,
    resume_content   jsonb         NOT NULL,
    -- puck_data —— the Puck editor's own state JSON (nullable). Editor fidelity; the canonical
    -- render source stays resume_content (typst renders from it), and puck_data is always
    -- rederivable from it via toPuckData. NULL = an agent- or pre-Puck-created draft that has never
    -- been opened+Saved in the Puck editor; the editor derives puck_data from resume_content on open.
    puck_data        jsonb,
    -- template —— 这份草稿选的 Typst 排版（'' = 默认 classic）。定制化的选择项。
    template         text          NOT NULL DEFAULT '',
    expires_at       timestamptz   NOT NULL DEFAULT now() + interval '1 day',
    created_at       timestamptz   NOT NULL DEFAULT now(),
    -- based_on_master_id —— the master this draft started from (NULL = blank, agent-written, or the
    -- master was deleted since). Last, where the 2026-09-29 migration's ADD COLUMN puts it.
    based_on_master_id uuid        REFERENCES resume_masters(id) ON DELETE SET NULL
);

CREATE INDEX resume_drafts_owner_idx ON resume_drafts(owner_id);
CREATE INDEX resume_drafts_expires_idx ON resume_drafts(expires_at);

-- applications —— Phase 3 持久化求职申请。一条 application 必须有一个
-- 同步 issue 的 access_code（recruiter 扫 QR 接回 visitor chat）。
-- access_code_id 是 NOT NULL FK + ON DELETE RESTRICT（删 code 前必须先删 application）。
-- 删 application 不级联删 code —— recruiter 即使在 application 删除后仍可用 QR
-- 访问（直到 code 自然过期或 owner 手动 revoke）。
-- events: none (application.committed is recorded by the jobs use case)
CREATE TABLE applications (
    id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id       uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    access_code_id uuid          NOT NULL REFERENCES access_codes(id) ON DELETE RESTRICT,
    job_snapshot   jsonb         NOT NULL,
    resume_content jsonb         NOT NULL,
    status         text          NOT NULL DEFAULT 'pending',
    submitted_at   timestamptz,
    created_at     timestamptz   NOT NULL DEFAULT now(),
    -- outcome —— what came of it, set by the owner (job-loop roadmap E1); status is how the sending
    -- went. engaged_at —— only to make application.engaged fire once (a guarded update).
    outcome        text          NOT NULL DEFAULT 'none',
    engaged_at     timestamptz,
    -- next_followup_at / followup_nudges —— when a follow-up is next due, and how many the owner was
    -- reminded of (roadmap 3.1; migrations/2026-10-11-application-followups.sql). NULL = none due.
    next_followup_at timestamptz DEFAULT now() + interval '7 days',
    followup_nudges  int         NOT NULL DEFAULT 0,
    CONSTRAINT applications_outcome_check CHECK (outcome IN
        ('none', 'responded', 'interview', 'offer', 'rejected', 'hired', 'withdrawn'))
);

-- application_outcomes —— one row per change of an application's outcome: the timeline.
-- events: none (application.outcome_changed is recorded by the jobs use case with the row)
CREATE TABLE application_outcomes (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    from_outcome   text        NOT NULL,
    to_outcome     text        NOT NULL,
    note           text        NOT NULL DEFAULT '',
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX application_outcomes_app_idx ON application_outcomes(application_id, created_at);

-- job_seen —— the owner's seen ledger (job-loop roadmap 4.1, E8): every posting a board or Job Scout
-- showed, keyed on the canonical URL and on company::title::location. Not tied to job_sources:
-- removing a source keeps what was seen. first_run names the fetch (or jobs.record call) that first
-- saw it. See migrations/2026-10-10-job-seen.sql.
-- events: none (the owner's working ledger)
CREATE TABLE job_seen (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id       uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    url_key        text        NOT NULL DEFAULT '',
    composite_key  text        NOT NULL DEFAULT '',
    first_run      text        NOT NULL DEFAULT '',
    source         text        NOT NULL DEFAULT '',
    status         text        NOT NULL DEFAULT 'seen'
                               CHECK (status IN ('seen', 'discarded', 'applied')),
    application_id uuid        NULL REFERENCES applications(id) ON DELETE SET NULL,
    snapshot       jsonb       NOT NULL,
    annotations    jsonb       NOT NULL DEFAULT '{}',
    first_seen_at  timestamptz NOT NULL DEFAULT now(),
    last_seen_at   timestamptz NOT NULL DEFAULT now(),
    -- reposts: the same company::title::location under a new URL, seen more than 7 days after the
    -- ledger last saw it (1.5.b). See migrations/2026-10-11-job-seen-reposts.sql.
    reposts        integer     NOT NULL DEFAULT 0,
    -- bundle_id —— the assessment is ephemeral on this bundle's clock; NULL = forever. cleared_at ——
    -- the clock ran out: annotations moved to job_assessment_trash, the row is a tombstone that
    -- dedup still knows. See migrations/2026-10-13-retention-bundles.sql.
    bundle_id      uuid        REFERENCES retention_bundles(id) ON DELETE SET NULL,
    cleared_at     timestamptz
);
CREATE INDEX job_seen_bundle_idx ON job_seen (bundle_id) WHERE bundle_id IS NOT NULL;
CREATE UNIQUE INDEX job_seen_url_uniq ON job_seen (owner_id, url_key) WHERE url_key <> '';
CREATE UNIQUE INDEX job_seen_key_uniq ON job_seen (owner_id, composite_key) WHERE composite_key <> '';
CREATE INDEX job_seen_owner_time_idx ON job_seen (owner_id, first_seen_at DESC, id DESC);

-- application_answers —— the answers an application form was filled with (roadmap 5.4.b); the next
-- posting asking the same question_key is offered the latest. See
-- migrations/2026-10-10-application-answers.sql.
-- events: none (owner's working data)
CREATE TABLE application_answers (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id       uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    application_id uuid        NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    question_key   text        NOT NULL,
    question       text        NOT NULL,
    answer         text        NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX application_answers_owner_key_idx
    ON application_answers (owner_id, question_key, created_at DESC);

-- job_assessment_trash —— an ephemeral assessment cleared by the retention sweep, restorable for 90
-- days (retention.restore), then purged. See migrations/2026-10-13-retention-bundles.sql.
-- events: none (the clearing is recorded as retention.bundle_cleared)
CREATE TABLE job_assessment_trash (
    job_seen_id uuid        PRIMARY KEY REFERENCES job_seen(id) ON DELETE CASCADE,
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    annotations jsonb       NOT NULL,
    cleared_at  timestamptz NOT NULL DEFAULT now()
);

-- company_marks —— companies the owner will not apply to (roadmap 4.1.e), on the dedup layer's
-- normalized name. A posting's flag is read from here, never stored on the posting.
-- events: none (owner configuration)
CREATE TABLE company_marks (
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    company_key text        NOT NULL,
    mark        text        NOT NULL CHECK (mark IN ('do_not_apply')),
    note        text        NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, company_key)
);

CREATE INDEX applications_owner_idx ON applications(owner_id);
-- 唯一：一张 access code 最多绑一个 application。访客侧简历工具按码反查(:one)"这一份"，
-- 两份绑同一张码则取到哪份未定义 → 招聘官会话可能读到另一份的简历。隔离靠这个不变量。
CREATE UNIQUE INDEX applications_access_code_uniq ON applications(access_code_id);

-- owner_calendar_connectors RETIRED (#155/#190) — the pre-#155 gcal-specific OAuth table was
-- superseded by the generic block_connections table below; its repo (CalendarRepo) is deleted.
-- Kept out of fresh installs; existing volumes keep the empty table (harmless).

-- owner_mail_connectors RETIRED (#190) —— 它是 #155 之前 mail 专属的凭据表,已被下面通用的
-- block_connections 取代。它的 repo (MailRepo) 和那套邮箱 OTP 验证在本轮删除:
-- **发信早就走通用 supplier**(组装根把内核的中性 OutboundSender 接到注册器的
-- Invoke("mail","send",json) 上),这张表和它的 OTP 列**零读写方**,是死存储。
-- 不进新装;既有 volume 里留着空表(无害)。

-- block_connections —— 一个 block 跟外面那一头的**连接状态**：owner 连了哪些 block、
-- 凭据/token 是什么、连没连、哪一个是这条 seam 当前生效的那个。
--
-- block 的**定义**不在这：内置的来自 blocks/<id>/manifest.yaml，owner 装的在
-- installed_blocks。这张表只管「连接」这一件事。
--
-- credentials_enc —— 加密 JSON，按 kind 解：openapi oauth2 {client_id,client_secret} /
--                    openapi apiKey {key} / protocol smtp {host,port,username,password,
--                    from_address,from_name,tls}。凭据只在这一层解密，永不进 usecases。
-- token_enc       —— 加密 JSON {access_token,refresh_token}（仅 openapi oauth2）。
-- token_expires_at—— 服务端据此判断是否 refresh；NULL = 还没拿到 token（存了 creds 未授权）。
-- connected_at    —— 非空 = 已连/已验（oauth 走完 dance / protocol 验证通过）。
-- active          —— 一条 seam 同时只有一个供给者生效；owner 显式 activate。
-- events: none (its facts are recorded as domain events by the block admin: supplier.connected, supplier.disconnected, supplier.activated)
CREATE TABLE block_connections (
    id               uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    -- block_id —— 这一行连的是哪个 block（manifest 声明的 id）。
    block_id         text          NOT NULL,
    -- seam —— 这个 block 供给哪条 seam（manifest 的 `provides`）。消费者只认这个名字，
    -- 永远不认供给者：`calendar.book` 写 `requires: [calendar]`，从不写 Google。
    seam             text          NOT NULL,
    kind             text          NOT NULL,
    credentials_enc  bytea         NOT NULL DEFAULT '\x'::bytea,
    token_enc        bytea         NOT NULL DEFAULT '\x'::bytea,
    token_expires_at timestamptz,
    scopes           jsonb         NOT NULL DEFAULT '[]'::jsonb,
    connected_at     timestamptz,
    active           boolean       NOT NULL DEFAULT false,
    -- an owner-uploaded openapi block carries its own spec + JSONata binding (a built-in leaves
    -- these empty — its manifest comes from go:embed data). auth_scheme = owner-picked
    -- securityScheme.
    spec             bytea         NOT NULL DEFAULT '\x'::bytea,
    binding          bytea         NOT NULL DEFAULT '\x'::bytea,
    auth_scheme      text          NOT NULL DEFAULT '',
    -- protocol (caldav/smtp/…) for kind=protocol blocks the owner created in the UI (no spec).
    protocol         text          NOT NULL DEFAULT '',
    -- expose this openapi block's raw operations as per-session agent tools (§3 agent 路).
    expose_as_agent_tools boolean   NOT NULL DEFAULT false,
    -- title —— the vendor's own name for this API (info.title), taken once at assemble time.
    -- An uploaded block that supplies no seam has an empty `seam`, so the list had nothing to
    -- render and two of them read identically (F-C-56). Derived, not owner-typed: the product
    -- already parsed and displayed this string during ingest. A built-in leaves it empty — its
    -- name IS the seam.
    title            text          NOT NULL DEFAULT '',
    created_at       timestamptz   NOT NULL DEFAULT now(),
    updated_at       timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX block_connections_owner_block_uniq
    ON block_connections(owner_id, block_id);

-- owner_booking_policy —— singleton-per-owner availability constraints
-- the agent must satisfy before placing a calendar.book event. Checked
-- before (and in addition to) Google FreeBusy: policy violations return
-- distinct error reasons so the chat agent can explain "outside hours" vs
-- "calendar busy" rather than a generic "couldn't book"。
--
-- min_lead_days —— 距 now() 至少多少天之后才允许 book (e.g. 2 = 至少提前
--                   2 天)。正整数 (owner UI 强制 ≥1)；恒正保证永远不会 book
--                   到过去 / 太近的时段。
-- allowed_weekdays —— 子集 of {'mon','tue','wed','thu','fri','sat','sun'}。
--                     空 array = 拒一切日期 (兜底，配 onboarding 强制非空 UI)。
-- working_hours_*  —— 'HH:MM' (24h) wall-clock 字符串 + owner timezone
--                     (owners.profile_timezone) 解释成 owner 本地时间。
--                     working_hours_start <= working_hours_end (跨午夜不
--                     支持，第一版假设 9-18 这种)。
-- buffer_min       —— 任何已存在 event 前后这么多分钟也算"占用"——比如
--                     buffer=15 时，10:30-11:00 的 event 让 10:15-11:15
--                     都拒 (freebusy 自然 conflict)。
-- #135: owner_booking_policy + code_bookings tables RETIRED — booking policy + bookings now live
-- in booker's isolated capstore (mcp_calendar_book schema). Kept out of fresh installs; existing
-- volumes keep the empty tables (harmless).

-- block_enabled —— owner 的**总开关**，per (owner, block)。只存「被 owner 显式关掉」
-- 这件事；没有行 = 开着（内置出厂即可见）。
--
-- 这是**跟授权不同的一个问题**，两者必须分得开：不在 bundle 里 = 根本不存在（访客发现
-- 不了）；在 bundle 里但被关掉 = 看得见、`enabled=false`、说得出原因。设计早期把两者并
-- 成一个，结果「装了但关着」这个状态整个丢了。
--
-- 它还是**实时**的：`block-disable-while-attached` 证明这一闸会咬住正在跑的会话，
-- 而 role 快照不会。
-- (owner_id, block_id) 唯一 → upsert 安全（并发 toggle 不串）。
-- events: none (owner configuration)
CREATE TABLE block_enabled (
    owner_id   uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    block_id   text          NOT NULL,
    enabled    boolean       NOT NULL DEFAULT true,
    updated_at timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, block_id)
);

-- code_block_denials / code_skill_denials —— ACL hierarchy 的 code 层
-- (docs/design/block-acl-hierarchy.md)。纯 AND·code-deny：code 从所选 role
-- 授的集合里**再砍**(只减不加)。presence=deny，无 state 列；无行=完全继承 role
-- (向后兼容，老 code 零 deny)。issue 时跟 role grant 相减(ResolveACL)再冻进
-- RoleSnapshot。block_id 是 registry id(非表，无 FK，同 block_enabled)；
-- skill_id 是 skills 行(有 FK)。
-- code_corpus_denials —— corpus 准入的 **per-code 收窄层**（ACL 三层的第三类；block/skill 已有，
-- corpus 之前缺席）。role 授的是「这个受众」能读的正列表；一张码可以再减 ——「这次邀约」不该看的。
--
-- 纯减法，跟 block/skill 的 deny 集同构：readable = role 的 glob 命中 AND 没被本码的 deny 命中。
-- 只减不加（code 开不了 role 没给的），所以是集合交、**无序**，不引入 first-match-wins 的顺序敏感
-- （block-acl-hierarchy A.2 当初 defer 的正是那个；而 A.4 已把整层定成纯 AND）。
--
-- 单位是 glob 而非 note id：跟 role 的正列表同一种语言，owner 写 `subjectivity://cv` 就少一条，
-- 写 `subjectivity://**` 就把整个 genre 从这张码上收回。
-- events: none (owner configuration, part of a code)
CREATE TABLE code_corpus_denials (
    code_id     uuid NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    uri_pattern text NOT NULL,
    PRIMARY KEY (code_id, uri_pattern)
);

-- events: none (owner configuration, part of a code)
CREATE TABLE code_block_denials (
    code_id  uuid NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    block_id text NOT NULL,
    PRIMARY KEY (code_id, block_id)
);

-- events: none (owner configuration, part of a code)
CREATE TABLE code_skill_denials (
    code_id   uuid NOT NULL REFERENCES access_codes(id) ON DELETE CASCADE,
    skill_id  uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    PRIMARY KEY (code_id, skill_id)
);

CREATE INDEX code_skill_denials_skill_idx ON code_skill_denials(skill_id);

-- code_bookings —— append-only ledger of successfully placed calendar.book
-- events. One row per Google event inserted. Used to (a) count bookings per
-- code for quota gating (access_codes.max_bookings)；(b) provide an admin
-- audit view ("see what was booked off this code")；(c) future cancellation
-- path (delete event by id)。
--
-- code_id FK ON DELETE CASCADE —— revoke 一个 code，相关历史 booking 记录
-- 一并消失 (不影响 Google 那侧已经发出去的事件，那是 owner 自己 calendar 行为)。
--
-- google_event_id 是 google 那侧 events.id；google_html_link 持久保留是为
-- admin "open in Google Calendar" 链接，不再去查一次 API。
--
-- visitor_email NULL = visitor 没给 email (我们没把 visitor add 进 attendees)。
-- summary / start_at / end_at 是 audit 用，跟事件同步落盘 (insert 时 known)。
-- code_bookings RETIRED (#135) — see the note at owner_booking_policy above; bookings live in
-- booker's capstore now.

-- conversation_ghosts —— H.13.e: visitor 输入框 ghost text 的展示
-- + accept 日志。owner 在 admin conversation 详情页能看每 turn 推了哪条
-- ghost、visitor 有没有按 Tab 接受。
--
-- 写入路径:
--   - shown: visitor 浏览器渲 ghost (data-ghost 非空) → POST sessions/{id}/
--     suggestions/shown {ghost_text, source, turn_index}；server 落一行
--     accepted_at = NULL，返 row id
--   - accept: visitor 按 Tab → POST sessions/{id}/suggestions/{id}/accept
--     → server 把 accepted_at = now()
--
-- source: 'initial' 来自 code.ghosts (visitor 第一进 chat 时)
--         'followup' 来自 backend SSE `suggestions` 帧 (每轮 AI 答完追加)
--
-- ON DELETE CASCADE: conversation / owner 被删时整盘清掉；suggestion 没
-- 独立读价值。
-- events: none (ghost.accepted is recorded by the conversation use case)
CREATE TABLE conversation_ghosts (
    id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id          uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    conversation_id   uuid          NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    turn_index        integer       NOT NULL DEFAULT 0,
    ghost_text        text          NOT NULL,
    source            text          NOT NULL,
    -- ghost-steering: policy 出的 ghost 带 heading tag(target_waypoint)+ coherence hook(follows_from)。
    -- 静态 initial ghost 这两列为 NULL；source='policy' 才填。
    target_waypoint   text,
    follows_from      text,
    shown_at          timestamptz   NOT NULL DEFAULT now(),
    accepted_at       timestamptz
);

CREATE INDEX conversation_ghosts_conv_idx
    ON conversation_ghosts(conversation_id, shown_at);
CREATE INDEX conversation_ghosts_owner_idx
    ON conversation_ghosts(owner_id, shown_at DESC);

-- chat_reports —— I.3: visitor chat 走完 (或中途) 调 summarize_conversation
-- tool → AI 生成 HTML 报告，落这一行。#129 一会话一份:conversation_id UNIQUE，
-- 第二次 summarize upsert 改写原行 (revise)，report_id 稳定、不 append 出重复报告。
-- session 不 mark ended (新 tool 是 artifact，不是终态)。
--
-- html 是 AI 生成的完整 HTML body (含 <h1>/<ul>/<table>/<strong> 等)。前
-- 端在 sandboxed iframe 里渲，独立 /report/{id} 路由可直接打开。
--
-- ON DELETE CASCADE: conversation / owner 删一并清。
-- events: none (a derived report of a conversation; no consumer)
CREATE TABLE chat_reports (
    id                uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id          uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    conversation_id   uuid          NOT NULL UNIQUE REFERENCES conversations(id) ON DELETE CASCADE,
    html              text          NOT NULL,
    created_at        timestamptz   NOT NULL DEFAULT now()
);

-- conversation_id UNIQUE 自带查询索引，原 (conversation_id, created_at) 复合索引冗余，删掉。
CREATE INDEX chat_reports_owner_idx
    ON chat_reports(owner_id, created_at DESC);

-- inference_usage —— #106 计费:每次 owner-key LLM 调用记一行 {model, input/output tokens}。
-- BYOAI 是访客自付,不记(route handler 传 no-op recorder)。7 天小表:查询窗口固定 7 天,
-- boot 时清 >7 天的老行(见 usecases.CleanupInferenceUsage)。admin /inference-usage 出按天×model 聚合。
-- events: none (high-volume usage metering, off the bus by decision)
CREATE TABLE inference_usage (
    id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id       uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    model          text          NOT NULL,
    input_tokens   integer       NOT NULL,
    output_tokens  integer       NOT NULL,
    -- cached_tokens —— prompt 里命中缓存的那部分(上游单独报的唯一一项细分)。
    -- 上游给不出更细的了:eino 的 claude adapter 在到我们之前就把
    -- input + cache_read + cache_creation 加成了一个数(claude.go:1046),
    -- cache_creation 拿不回来。存我们真拿得到的,不假装有全分辨率。
    cached_tokens  integer       NOT NULL DEFAULT 0,
    -- provider_id —— 这一趟花的是哪箱油。NULL = 那条 provider 已被删(用量记录仍然是历史事实)。
    provider_id    uuid          REFERENCES owner_providers(id) ON DELETE SET NULL,
    -- metered —— 这一行算不算某箱油的账。**它决定这行会不会被 7 天清理带走**:
    -- 看板只看 7 天,但油量是"从加油那次到现在"的累计,清掉旧行等于油自己长回来。
    metered        boolean       NOT NULL DEFAULT false,
    -- feature —— which feature spent it: 'chat:<role>' (a visitor turn, all its calls) or
    -- 'block:<plugin>' (a plugin's host generation). '' = written before the column existed.
    feature        text          NOT NULL DEFAULT '',
    created_at     timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX inference_usage_owner_time_idx
    ON inference_usage(owner_id, created_at DESC);
-- 油量是按 (provider, 自加油以来) 求和的,它跟看板那条 (owner, 时间) 不是一条路。
CREATE INDEX inference_usage_gas_idx
    ON inference_usage(provider_id, created_at) WHERE metered;

-- banned_ips —— owner 封掉的来源 IP。命中的 IP 在公开 /api/v1 面被 403 挡掉
-- (visitor chat / session / access-request 全拒)。ip 存 text 精确匹配
-- chi.RealIP 解出的 host (跟 conversations.client_ip 同口径)。reason 给 owner
-- 自己记备注。expires_at NULL = 永久封；非空 = 到点自动失效 (enforcement
-- 查询带 now() 过滤)。单 owner v1 仍带 owner_id，多租户免费继承。
-- events: none (ip_ban.added is recorded by the security op)
CREATE TABLE banned_ips (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    ip          text          NOT NULL,
    reason      text          NOT NULL DEFAULT '',
    expires_at  timestamptz,
    created_at  timestamptz   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX banned_ips_owner_ip_uniq ON banned_ips(owner_id, ip);

-- mcp_app_state —— MCP App（ui:// 沙箱卡）的跨刷新状态。卡是「能跨刷新存活的小应用」，
-- 经 host 对自己 mcp 那一格做增删改查。挂在 session 背后的耐久身份 member 上，按能力
-- （=mcp，registry block id，如 calendar.book / corpus.retrieval）分格；mcp_id 由后端
-- 从 tool 派生（绝不收客户端值）→ 同 mcp 跨 session 隔离、同 session 跨 mcp 隔离。value
-- 是 app 自定义 jsonb（booked 卡存 {event_id: {cancelled:true}}）。member 删（会员清理）
-- 级联清掉其全部 app state。单 owner v1 仍带 owner_id，多租户免费继承。
-- events: none (per-session app state; high volume, no consumer)
CREATE TABLE mcp_app_state (
    owner_id   uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    member_id  uuid        NOT NULL REFERENCES code_members(id) ON DELETE CASCADE,
    mcp_id     text        NOT NULL,
    state_key  text        NOT NULL,
    value      jsonb       NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (member_id, mcp_id, state_key)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- API-key facade (facade-directions.md) —— the outward, non-agentic, role-scoped
-- programmatic surface. An api_key is "a code minus the brain and the gas": it
-- assumes a role exactly like an access_code, but its holder calls blocks as
-- HTTP endpoints (no LLM, no turn/session quota) — bounded only by rate limiting.
-- Deliberately PARALLEL to access_codes (+ its denial tables), not a refactor of
-- the settled codes infra.
-- ─────────────────────────────────────────────────────────────────────────────

-- api_keys —— one issued programmatic key. secret_hash is sha256 of the full
-- `smk_…` secret (shown once at mint; never stored raw). prefix is the display
-- stub. assumed_role_id NOT NULL (same as codes) scopes corpus + blocks.
-- rate_limit_rpm NULL = instance default. #135: no booking quota lives here —
-- api-key sessions carry no access code, so the booker quota gate (keyed by
-- code) never applied to them; booking config is the booker block’s own.
-- events: none (its facts are recorded as domain events by the access use case: api_key.issued, api_key.revoked)
CREATE TABLE api_keys (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    assumed_role_id uuid        NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
    label           text        NOT NULL,
    prefix          text        NOT NULL,
    secret_hash     bytea       NOT NULL,
    rate_limit_rpm  integer,
    status          text        NOT NULL DEFAULT 'active'
                                CHECK (status IN ('active', 'revoked')),
    expires_at      timestamptz,
    last_used_at    timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX api_keys_secret_hash_idx ON api_keys(secret_hash);
CREATE INDEX api_keys_owner_idx ON api_keys(owner_id);

-- api_key_block_denials / api_key_skill_denials —— per-key deny rows, mirror
-- of code_block_denials / code_skill_denials: pure subtraction from the
-- assumed role's grant.
-- events: none (owner configuration, part of an API key)
CREATE TABLE api_key_block_denials (
    key_id   uuid NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
    block_id text NOT NULL,
    PRIMARY KEY (key_id, block_id)
);

-- events: none (owner configuration, part of an API key)
CREATE TABLE api_key_skill_denials (
    key_id   uuid NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
    skill_id uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
    PRIMARY KEY (key_id, skill_id)
);

CREATE INDEX api_key_skill_denials_skill_idx ON api_key_skill_denials(skill_id);

-- api_open_blocks —— the candidacy ("open") gate. A block is an API
-- candidate only once the owner opens it here; opening exposes nothing by itself
-- (a key whose role grants it must also exist). Runtime owner data, distinct from
-- the dev-time KnownAPIGaps ratchet (which tracks renderer completeness).
-- events: none (owner configuration)
CREATE TABLE api_open_blocks (
    owner_id  uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    block_id  text        NOT NULL,
    opened_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, block_id)
);

-- ─────────────────────────────────────────────────────────────────────────────
-- Blocks and bundles (2026-09-10-blocks-and-bundles.sql)
--
-- `docs/design/plugin/frontend.md` §3: "what can this code do" stops being
-- `global ∧ role ∧ ¬code-deny` evaluated over three screens and becomes a list
-- the owner reads off one. A code with no bundle behaves exactly as before, which
-- is what lets both models stand side by side while the panels are rewritten.
-- ─────────────────────────────────────────────────────────────────────────────

-- installed_blocks —— a block the owner pasted in, as data. The manifest is stored
-- verbatim rather than exploded into columns: it is the block's own declaration,
-- the loader already reads that shape, and a second column-shaped copy is only a
-- place for the two to disagree.
-- events: none (block.installed is recorded by the block install op)
CREATE TABLE installed_blocks (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    block_id    text        NOT NULL,
    title       text        NOT NULL DEFAULT '',
    manifest    text        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    -- origin: owner (pasted) or marketplace (from npm). integrity: the npm package's SRI digest
    -- the owner approved ('' for a pasted block); new contents need the owner's yes again (7.2.a).
    -- See migrations/2026-10-11-installed-blocks-integrity.sql.
    origin      text        NOT NULL DEFAULT 'owner',
    integrity   text        NOT NULL DEFAULT '',
    UNIQUE (owner_id, block_id)
);

-- bundles —— a named set of blocks; the thing a code points at.
-- events: none (owner configuration)
CREATE TABLE bundles (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    name        text        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_id, name)
);

-- bundle_blocks —— membership by block id, not by foreign key: a member may be a
-- built-in (which has no row anywhere — it ships in the image) or an installed one,
-- and a foreign key could only express the second.
-- events: none (owner configuration, part of a bundle)
CREATE TABLE bundle_blocks (
    bundle_id   uuid        NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
    block_id    text        NOT NULL,
    added_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (bundle_id, block_id)
);
-- Both indexes lived only in migrations/2026-09-10-blocks-and-bundles.sql, so a fresh volume
-- never had them (caught by TestMigrationsAddNothingToASchemaSQLDatabase).
CREATE INDEX IF NOT EXISTS idx_bundle_blocks_block ON bundle_blocks (block_id);
CREATE INDEX IF NOT EXISTS idx_access_codes_bundle ON access_codes (bundle_id);

-- block_failures —— the owner's half of "failure has three faces". Persistent by
-- construction: a toast that appears if the owner happens to be looking is not a
-- diagnosis. One row per (bundle, block), overwritten on each new failure, so the
-- panel reads the CURRENT state rather than a log the owner must scroll. `stderr`
-- is what the child said before it died.
-- 按 (owner, block) 而不是 (bundle, block)：**失败是这一块本身的属性**。同一块可以在好几捆
-- 里，按捆存就要写好几行说同一件事，然后它们各自过期。捆的健康是「我的成员里哪些失败了」，
-- 一次 join 就答得出来。
-- events: none (block.failed is recorded when a block starts failing)
CREATE TABLE block_failures (
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    block_id    text        NOT NULL,
    title       text        NOT NULL DEFAULT '',
    stderr      text        NOT NULL DEFAULT '',
    failed_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, block_id)
);

CREATE INDEX bundle_blocks_block_idx ON bundle_blocks (block_id);

-- bundle_includes —— a bundle may include other bundles (access-control.md nesting). The
-- code bound to the outer bundle resolves to the recursive, deduped union. By reference,
-- like every other binding here: editing an included bundle moves everything that reaches
-- it. PK forbids a duplicate edge, CHECK forbids the one-hop self-cycle; a longer cycle is
-- refused at write by a reachability walk in Go (see assembly.SetIncludes).
-- events: none (owner configuration, part of a bundle)
CREATE TABLE bundle_includes (
    bundle_id   uuid        NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
    includes_id uuid        NOT NULL REFERENCES bundles(id) ON DELETE CASCADE,
    position    int         NOT NULL DEFAULT 0,
    added_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (bundle_id, includes_id),
    CHECK (bundle_id <> includes_id)
);
CREATE INDEX idx_bundle_includes_includes ON bundle_includes (includes_id);

-- access_codes.bundle_id 的外键：bundles 在 access_codes 之后建，约束补在这里。
-- SET NULL —— 删掉一捆不该连带删掉已经发出去的码：拿着码的访客退回 role，
-- owner 在面板上看得见这件事发生过。
ALTER TABLE access_codes
    ADD CONSTRAINT access_codes_bundle_id_fkey
    FOREIGN KEY (bundle_id) REFERENCES bundles(id) ON DELETE SET NULL;
CREATE INDEX access_codes_bundle_idx ON access_codes(bundle_id);

-- ── event bus outbox (mirrors migrations/2026-09-26-events-outbox.sql) ──

-- events —— the outbox. A row commits in the same transaction as the change it describes; the
-- relay (internal/infra/events) claims rows with fanned_out_at IS NULL … FOR UPDATE SKIP LOCKED,
-- enqueues one job per matching subscriber and stamps fanned_out_at in that same transaction.
-- No sequence cursor: a cursor skips a row whose transaction took its seq early and committed late.
-- events: none (the outbox itself)
CREATE TABLE IF NOT EXISTS events (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    seq            bigint      GENERATED ALWAYS AS IDENTITY,
    owner_id       uuid        NULL,
    type           text        NOT NULL,
    subject        text        NOT NULL,
    data           jsonb       NOT NULL DEFAULT '{}'::jsonb,
    occurred_at    timestamptz NOT NULL DEFAULT now(),
    fanned_out_at  timestamptz NULL,
    -- fanout —— [{subscriber, job_id}]: which job each subscriber got (the Tasks panel's event detail).
    fanout         jsonb       NOT NULL DEFAULT '[]'::jsonb,
    relay_failures int         NOT NULL DEFAULT 0,
    poisoned_at    timestamptz NULL,
    last_error     text        NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS events_unfanned_idx ON events (seq)
    WHERE fanned_out_at IS NULL AND poisoned_at IS NULL;
CREATE INDEX IF NOT EXISTS events_occurred_idx ON events (occurred_at);
-- High churn (insert, then one update), low volume: vacuum early so dead tuples do not pile up.
ALTER TABLE events SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02);

-- corpus_path_segment —— the SQL copy of Go's usecase.PathSegment (lowercase; runs of anything that
-- is not a letter or digit become one '-'; cut to 80 characters; trimmed; empty → 'untitled').
-- It exists only so the trigger can name an event's subject. The Go function is the rule;
-- TestSQLPathSegmentMatchesGo fails the moment the two disagree.
CREATE OR REPLACE FUNCTION corpus_path_segment(title text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(nullif(btrim(left(btrim(regexp_replace(lower(title), '[^[:alnum:]]+', '-', 'g'), '-'), 80), '-'), ''), 'untitled')
$$;

-- corpus_note_uri —— `<genre>://<path>` for a note, walking the parent chain (at most 32 levels,
-- like Go's SyncNotePath). raw is addressed by id, writing by slug.
CREATE OR REPLACE FUNCTION corpus_note_uri(p_genre text, p_id uuid, p_slug text, p_title text, p_parent uuid)
RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE
    segs  text[] := ARRAY[corpus_path_segment(p_title)];
    cur   uuid   := p_parent;
    t     text;
    par   uuid;
    depth int    := 0;
BEGIN
    IF p_genre = 'raw' THEN RETURN 'raw://' || p_id::text; END IF;
    IF p_genre = 'writing' THEN RETURN 'writing://writings/' || p_slug; END IF;
    WHILE cur IS NOT NULL AND depth < 32 LOOP
        SELECT n.title, n.parent_id INTO t, par FROM corpus_notes n WHERE n.id = cur;
        EXIT WHEN NOT FOUND;
        segs := corpus_path_segment(t) || segs;
        cur := par;
        depth := depth + 1;
    END LOOP;
    RETURN p_genre || '://' || array_to_string(segs, '/');
END $$;

-- corpus_notes_event —— writes corpus.note.changed for every insert, delete, and update of a
-- watched column. The WHEN clauses on the triggers below keep no-op updates (updated_at,
-- import bookkeeping) silent.
CREATE OR REPLACE FUNCTION corpus_notes_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    r   corpus_notes;
    op  text;
BEGIN
    IF TG_OP = 'DELETE' THEN r := OLD; op := 'deleted';
    ELSIF TG_OP = 'INSERT' THEN r := NEW; op := 'created';
    ELSE r := NEW; op := 'updated';
    END IF;
    INSERT INTO events (owner_id, type, subject, data) VALUES (
        r.owner_id, 'corpus.note.changed',
        corpus_note_uri(r.genre, r.id, r.slug, r.title, r.parent_id),
        jsonb_build_object(
            'op', op, 'note_id', r.id, 'genre', r.genre,
            'parent_id', coalesce(r.parent_id::text, ''),
            'published', r.published,
            'was_published', CASE WHEN TG_OP = 'UPDATE' THEN OLD.published ELSE r.published END,
            'path_changed', TG_OP = 'UPDATE' AND (OLD.title, OLD.parent_id) IS DISTINCT FROM (NEW.title, NEW.parent_id)
        ));
    PERFORM pg_notify('standmeet_events', '');
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS corpus_notes_event_ins_del ON corpus_notes;
CREATE TRIGGER corpus_notes_event_ins_del AFTER INSERT OR DELETE ON corpus_notes
    FOR EACH ROW EXECUTE FUNCTION corpus_notes_event();

DROP TRIGGER IF EXISTS corpus_notes_event_upd ON corpus_notes;
CREATE TRIGGER corpus_notes_event_upd AFTER UPDATE ON corpus_notes
    FOR EACH ROW WHEN (
        (OLD.genre, OLD.title, OLD.body, OLD.tags, OLD.parent_id, OLD.published, OLD.show_as_source,
         OLD.aliases, OLD.excerpt, OLD.slug, OLD.archived, OLD.css_classes, OLD.lang)
        IS DISTINCT FROM
        (NEW.genre, NEW.title, NEW.body, NEW.tags, NEW.parent_id, NEW.published, NEW.show_as_source,
         NEW.aliases, NEW.excerpt, NEW.slug, NEW.archived, NEW.css_classes, NEW.lang)
    ) EXECUTE FUNCTION corpus_notes_event();

-- ── webhook endpoints (mirrors migrations/2026-09-26-webhook-endpoints.sql) ──

-- webhook_endpoints —— one receiver of thin, signed events. The secret is sealed at rest
-- (cryptobox, AAD = owner id). failing_since starts the cooldown and the 5-day auto-disable;
-- busy_until is the per-endpoint lease that keeps at most one delivery in flight.
-- events: none (instance configuration)
CREATE TABLE IF NOT EXISTS webhook_endpoints (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    url             text        NOT NULL,
    description     text        NOT NULL DEFAULT '',
    -- event_types —— exact types or dotted globs ("corpus.note.*").
    event_types     text[]      NOT NULL DEFAULT '{}',
    secret_enc      bytea       NOT NULL,
    -- embed_id —— the scope source; NULL = standalone (the published slice).
    embed_id        uuid        NULL REFERENCES embeds(id) ON DELETE CASCADE,
    enabled         boolean     NOT NULL DEFAULT true,
    disabled_reason text        NOT NULL DEFAULT '',
    failing_since   timestamptz NULL,
    busy_until      timestamptz NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS webhook_endpoints_owner_idx ON webhook_endpoints (owner_id);

-- ── notification rules (mirrors migrations/2026-10-02-notify-rules.sql) ──

-- im_links —— the owner's own IM chats the bridge may post to. A row starts with a pairing code
-- only; the owner sends that code to the bot, and the bridge fills in the chat id.
-- events: none (owner configuration)
CREATE TABLE IF NOT EXISTS im_links (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    platform      text        NOT NULL DEFAULT 'telegram',
    pairing_code  text        NOT NULL,
    chat_id       text        NOT NULL DEFAULT '',
    created_at    timestamptz NOT NULL DEFAULT now(),
    paired_at     timestamptz NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS im_links_pairing_code_idx ON im_links (pairing_code);
CREATE INDEX IF NOT EXISTS im_links_owner_idx ON im_links (owner_id);

-- notify_rules —— event type (or glob) + filter + channel + the card's words. filter_key is '' (any),
-- 'subject', or a data key the event type declares filterable. channel is webhook | email | im;
-- channel_ref names the webhook endpoint or the im link.
-- events: none (owner configuration)
CREATE TABLE IF NOT EXISTS notify_rules (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id      uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    event_type    text        NOT NULL,
    filter_key    text        NOT NULL DEFAULT '',
    filter_value  text        NOT NULL DEFAULT '',
    first_only    boolean     NOT NULL DEFAULT false,
    channel       text        NOT NULL,
    channel_ref   text        NOT NULL DEFAULT '',
    template      text        NOT NULL DEFAULT '',
    enabled       boolean     NOT NULL DEFAULT true,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notify_rules_owner_idx ON notify_rules (owner_id);

-- notify_rule_marks —— a first-only rule fired once for this mark (the filter value, else the
-- event's subject). Claimed in the same transaction that queues the delivery, so a retried
-- fan-out never sends twice.
-- events: none (delivery bookkeeping)
CREATE TABLE IF NOT EXISTS notify_rule_marks (
    rule_id       uuid        NOT NULL REFERENCES notify_rules(id) ON DELETE CASCADE,
    mark          text        NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (rule_id, mark)
);

-- ── booking notices (mirrors migrations/2026-09-26-booking-notices.sql) ──

-- booking_notices —— the owner's "new booking" mail, waiting for its owner.notify job. Written in
-- the same transaction as the booking.created event, deleted once sent: a row lives only until its
-- mail goes out, and a second run of the same event finds nothing to send.
-- events: none (a pending notice; its event is booking.created)
CREATE TABLE IF NOT EXISTS booking_notices (
    owner_id      uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    booking_id    text        NOT NULL,
    summary       text        NOT NULL,
    visitor_name  text        NOT NULL DEFAULT '',
    start_at      timestamptz NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (owner_id, booking_id)
);

-- ── visitor traffic (mirrors migrations/2026-09-06-monitor.sql; docs/design/monitor.md) ──
-- events: none (traffic recording stays off the bus: high volume, no consumer — decided 2026-09-26)
CREATE TABLE IF NOT EXISTS visit_viewer (
    -- viewer_id — hash(salt, owner_id, ip, user_agent). The salt rotates monthly, so this
    -- id cannot be linked across months. The IP itself is never stored; visit_event keeps only its /24 or /48 network and AS.
    viewer_id      text        PRIMARY KEY,
    owner_id       uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    first_seen_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS visit_viewer_owner_idx ON visit_viewer(owner_id, first_seen_at);
-- events: none (see visit_viewer)
CREATE TABLE IF NOT EXISTS visit_event (
    event_id        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    -- viewer_id — NULL for a surface with no browser (the IM bridge). Every aggregate must
    -- tolerate it: such a row counts as one visit and zero identified viewers.
    -- Deliberately NOT a foreign key to visit_viewer: the event is the fact, the viewer row
    -- is a derived convenience, and an event must never be lost to a cleanup of the other.
    viewer_id       text,
    visit_id        text        NOT NULL,
    created_at      timestamptz NOT NULL DEFAULT now(),

    surface         text        NOT NULL,
    -- event_name — '' means this event is a view.
    event_name      text        NOT NULL DEFAULT '',
    -- is_bot — bot traffic is STORED, not dropped (umami drops it). Excluded from every
    -- default aggregate. A link-preview fetch of a coded landing URL tells the owner their
    -- link was pasted into a chat app, which is the earliest signal the job loop produces.
    is_bot          boolean     NOT NULL DEFAULT false,

    -- url_path is DISPLAY ONLY. Never group an entity-shaped surface by it: a corpus slug
    -- can be renamed or reparented, and grouping by path splits one entry's history into
    -- two rows that cannot be summed. Group by (entity_kind, entity_id). See traffic.md §6.
    url_path        text        NOT NULL DEFAULT '',
    url_query       text        NOT NULL DEFAULT '',
    page_title      text        NOT NULL DEFAULT '',
    hostname        text        NOT NULL DEFAULT '',

    referrer_domain text        NOT NULL DEFAULT '',
    referrer_path   text        NOT NULL DEFAULT '',
    utm_source      text        NOT NULL DEFAULT '',
    utm_medium      text        NOT NULL DEFAULT '',
    utm_campaign    text        NOT NULL DEFAULT '',
    utm_content     text        NOT NULL DEFAULT '',
    utm_term        text        NOT NULL DEFAULT '',
    -- src — 'qr' when the visitor scanned a printed code, 'link' when they clicked one.
    -- Without it a paper scan and an emailed click are the same row.
    src             text        NOT NULL DEFAULT '',

    -- entity_id — the IMMUTABLE corpus id, never a slug. entity_title is a snapshot used
    -- only when the entity has since been deleted; the live title wins whenever the join
    -- resolves. No foreign key: deleting a corpus entry must not erase who read it.
    entity_kind     text        NOT NULL DEFAULT '',
    entity_id       text        NOT NULL DEFAULT '',
    entity_title    text        NOT NULL DEFAULT '',

    -- code_id / role_id / chat_session_id / embed_id carry no foreign key for the same
    -- reason: revoking a code must not erase the visits it brought in. The label is
    -- snapshotted so a revoked code still reads as itself in the panel.
    code_id         uuid,
    code_label      text        NOT NULL DEFAULT '',
    role_id         uuid,
    chat_session_id uuid,
    embed_id        uuid,
    microsite_slug  text        NOT NULL DEFAULT '',

    browser         text        NOT NULL DEFAULT '',
    os              text        NOT NULL DEFAULT '',
    device          text        NOT NULL DEFAULT '',
    screen          text        NOT NULL DEFAULT '',
    language        text        NOT NULL DEFAULT '',
    country         text        NOT NULL DEFAULT '',
    region          text        NOT NULL DEFAULT '',
    city            text        NOT NULL DEFAULT '',
    -- network —— the /24 (IPv4) or /48 (IPv6) the visitor's address sits in; asn / as_org —— the
    -- autonomous system announcing it. Organisation grain: tells a data centre from a home line,
    -- never one household. The address itself is still never stored.
    -- See migrations/2026-10-11-visit-event-network.sql.
    network         text        NOT NULL DEFAULT '',
    asn             bigint      NOT NULL DEFAULT 0,
    as_org          text        NOT NULL DEFAULT '',

    props           jsonb       NOT NULL DEFAULT '{}'
);

-- Index shape ported from umami (prisma/schema.prisma:152-165): every dimension the panel
-- can group by gets (owner_id, created_at, <dimension>). The partial index carries the
-- default read path, which always excludes bots.
CREATE INDEX IF NOT EXISTS visit_event_owner_time_idx
    ON visit_event(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS visit_event_human_idx
    ON visit_event(owner_id, created_at DESC) WHERE NOT is_bot;
CREATE INDEX IF NOT EXISTS visit_event_path_idx
    ON visit_event(owner_id, created_at, url_path);
CREATE INDEX IF NOT EXISTS visit_event_entity_idx
    ON visit_event(owner_id, created_at, entity_kind, entity_id);
CREATE INDEX IF NOT EXISTS visit_event_referrer_idx
    ON visit_event(owner_id, created_at, referrer_domain);
CREATE INDEX IF NOT EXISTS visit_event_name_idx
    ON visit_event(owner_id, created_at, event_name);
CREATE INDEX IF NOT EXISTS visit_event_surface_idx
    ON visit_event(owner_id, created_at, surface);
CREATE INDEX IF NOT EXISTS visit_event_code_idx
    ON visit_event(owner_id, created_at, code_id);
CREATE INDEX IF NOT EXISTS visit_event_country_idx
    ON visit_event(owner_id, created_at, country);
CREATE INDEX IF NOT EXISTS visit_event_device_idx
    ON visit_event(owner_id, created_at, device);
CREATE INDEX IF NOT EXISTS visit_event_browser_idx
    ON visit_event(owner_id, created_at, browser);
CREATE INDEX IF NOT EXISTS visit_event_viewer_idx
    ON visit_event(owner_id, viewer_id, created_at);
CREATE INDEX IF NOT EXISTS visit_event_visit_idx
    ON visit_event(owner_id, visit_id, created_at);

-- ── corpus trash (mirrors migrations/2026-10-08-corpus-trash.sql — the reasoning lives there) ──
-- events: none (corpus.note.changed fires on the delete and on the restore)
CREATE TABLE IF NOT EXISTS corpus_trash (
    id          bigserial   PRIMARY KEY,
    owner_id    uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    tbl         text        NOT NULL,
    note_id     uuid        NULL,
    batch       bigint      NOT NULL DEFAULT txid_current(),
    row_data    jsonb       NOT NULL,
    deleted_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS corpus_trash_owner_note_idx ON corpus_trash (owner_id, note_id);
CREATE INDEX IF NOT EXISTS corpus_trash_deleted_at_idx ON corpus_trash (deleted_at);

CREATE OR REPLACE FUNCTION corpus_trash_row() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    r   jsonb := to_jsonb(OLD);
    src uuid;
    dst uuid;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM owners WHERE id = OLD.owner_id) THEN
        RETURN NULL;
    END IF;
    IF TG_TABLE_NAME = 'corpus_notes' THEN
        INSERT INTO corpus_trash (owner_id, tbl, note_id, row_data)
        VALUES (OLD.owner_id, TG_TABLE_NAME, OLD.id, r);
        RETURN NULL;
    END IF;
    src := coalesce(r->>'src_id', r->>'src_writing_id')::uuid;
    dst := coalesce(r->>'dst_id', r->>'dst_writing_id')::uuid;
    IF EXISTS (SELECT 1 FROM corpus_notes WHERE id = src)
       AND EXISTS (SELECT 1 FROM corpus_notes WHERE id = dst) THEN
        RETURN NULL;
    END IF;
    INSERT INTO corpus_trash (owner_id, tbl, row_data) VALUES (OLD.owner_id, TG_TABLE_NAME, r);
    RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS corpus_notes_trash ON corpus_notes;
CREATE TRIGGER corpus_notes_trash AFTER DELETE ON corpus_notes
    FOR EACH ROW EXECUTE FUNCTION corpus_trash_row();
DROP TRIGGER IF EXISTS note_refs_trash ON note_refs;
CREATE TRIGGER note_refs_trash AFTER DELETE ON note_refs
    FOR EACH ROW EXECUTE FUNCTION corpus_trash_row();
DROP TRIGGER IF EXISTS writing_refs_trash ON writing_refs;
CREATE TRIGGER writing_refs_trash AFTER DELETE ON writing_refs
    FOR EACH ROW EXECUTE FUNCTION corpus_trash_row();

CREATE OR REPLACE FUNCTION corpus_trash_restore(p_owner uuid, p_note uuid) RETURNS SETOF uuid
LANGUAGE plpgsql AS $$
DECLARE
    root    corpus_trash;
    pid     uuid;
    ptitle  text;
    r       record;
    ids     uuid[] := '{}';
    src     uuid;
    dst     uuid;
BEGIN
    SELECT * INTO root FROM corpus_trash
    WHERE owner_id = p_owner AND tbl = 'corpus_notes' AND note_id = p_note
    ORDER BY id DESC LIMIT 1;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not in the trash' USING ERRCODE = 'SMT01';
    END IF;
    pid := (root.row_data->>'parent_id')::uuid;
    IF pid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM corpus_notes WHERE id = pid) THEN
        SELECT row_data->>'title' INTO ptitle FROM corpus_trash
        WHERE owner_id = p_owner AND tbl = 'corpus_notes' AND note_id = pid
        ORDER BY id DESC LIMIT 1;
        IF FOUND THEN
            RAISE EXCEPTION '%', ptitle USING ERRCODE = 'SMT02';
        END IF;
        root.row_data := jsonb_set(root.row_data, '{parent_id}', 'null');
    END IF;

    FOR r IN
        WITH RECURSIVE t AS (
            SELECT root.id AS id, root.row_data AS row_data, 0 AS depth
            UNION ALL
            SELECT c.id, c.row_data, t.depth + 1
            FROM corpus_trash c JOIN t ON c.row_data->>'parent_id' = t.row_data->>'id'
            WHERE c.owner_id = p_owner AND c.tbl = 'corpus_notes' AND c.batch = root.batch
        )
        SELECT id, row_data FROM t ORDER BY depth
    LOOP
        INSERT INTO corpus_notes SELECT * FROM jsonb_populate_record(NULL::corpus_notes, r.row_data);
        DELETE FROM corpus_trash WHERE id = r.id;
        ids := ids || (r.row_data->>'id')::uuid;
    END LOOP;

    FOR r IN
        SELECT id, tbl, row_data FROM corpus_trash
        WHERE owner_id = p_owner AND tbl IN ('note_refs', 'writing_refs')
    LOOP
        src := coalesce(r.row_data->>'src_id', r.row_data->>'src_writing_id')::uuid;
        dst := coalesce(r.row_data->>'dst_id', r.row_data->>'dst_writing_id')::uuid;
        CONTINUE WHEN NOT (src = ANY(ids) OR dst = ANY(ids));
        CONTINUE WHEN NOT EXISTS (SELECT 1 FROM corpus_notes WHERE id = src)
                   OR NOT EXISTS (SELECT 1 FROM corpus_notes WHERE id = dst);
        IF r.tbl = 'note_refs' THEN
            INSERT INTO note_refs SELECT * FROM jsonb_populate_record(NULL::note_refs, r.row_data)
            ON CONFLICT DO NOTHING;
        ELSE
            INSERT INTO writing_refs SELECT * FROM jsonb_populate_record(NULL::writing_refs, r.row_data)
            ON CONFLICT DO NOTHING;
        END IF;
        DELETE FROM corpus_trash WHERE id = r.id;
    END LOOP;

    RETURN QUERY SELECT unnest(ids);
END $$;

-- posts — short untitled updates, each with its own audience (docs/design/posts.md); the same text
-- as migrations/2026-10-08-posts.sql. post_visible is THE visibility rule for every non-owner
-- reader; posts_forget_role drops a deleted role from every post (an emptied list → private).
-- events: none (its facts are recorded as domain events by the posts use cases: post.created / post.updated / post.deleted)
CREATE TABLE posts (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    body             text        NOT NULL CHECK (btrim(body) <> ''),
    visibility       text        NOT NULL DEFAULT 'private'
                                 CHECK (visibility IN ('private', 'public', 'roles')),
    visible_role_ids uuid[]      NOT NULL DEFAULT '{}',
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    deleted_at       timestamptz NULL,
    CONSTRAINT posts_roles_list CHECK ((visibility = 'roles') = (cardinality(visible_role_ids) > 0))
);
CREATE INDEX posts_timeline_idx ON posts(owner_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX posts_trash_idx ON posts(owner_id, deleted_at) WHERE deleted_at IS NOT NULL;

CREATE OR REPLACE FUNCTION post_visible(p_visibility text, p_roles uuid[], p_viewer_role text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT p_visibility = 'public'
        OR (p_visibility = 'roles' AND p_viewer_role = ANY(p_roles::text[]))
$$;

CREATE OR REPLACE FUNCTION posts_forget_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE posts
       SET visible_role_ids = array_remove(visible_role_ids, OLD.id),
           visibility = CASE WHEN cardinality(array_remove(visible_role_ids, OLD.id)) = 0
                             THEN 'private' ELSE visibility END
     WHERE OLD.id = ANY(visible_role_ids);
    RETURN OLD;
END $$;
CREATE TRIGGER roles_forget_in_posts AFTER DELETE ON roles
    FOR EACH ROW EXECUTE FUNCTION posts_forget_role();

-- An application's reach, read from where the facts already are (visits, conversations, messages)
-- rather than stored on the row (job-loop roadmap 1.1.b). Same text as
-- migrations/2026-10-10-application-outcomes.sql.
-- agent_skills —— the independent Skills subsystem (skill-handover spec): a named, versioned block
-- of text + metadata an agent pulls and follows. Its own tables only — no foreign key into corpus /
-- code / microsite / applications. source = 'bundled' | 'owner' | 'third-party' (metadata, grants
-- nothing). migrations/2026-10-22-agent-skills.sql.
-- events: none (owner-managed config; agents pull the current version live via skills.get, and no
-- subscriber reacts to a skill create/edit/delete)
CREATE TABLE agent_skills (
    id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id        uuid        NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    slug            text        NOT NULL,
    name            text        NOT NULL,
    description     text        NOT NULL DEFAULT '',
    source          text        NOT NULL,
    current_version integer     NOT NULL DEFAULT 1,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (owner_id, slug)
);

-- agent_skill_versions —— every version of a skill's body; the old ones stay readable so a run can
-- replay exactly the body it followed.
-- events: none (written only together with their skill; no separate subscriber)
CREATE TABLE agent_skill_versions (
    skill_id   uuid        NOT NULL REFERENCES agent_skills(id) ON DELETE CASCADE,
    version    integer     NOT NULL,
    body       text        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (skill_id, version)
);

-- application_opened_at —— the first non-bot visit carrying the code, or the first conversation on
-- it, whichever is earlier; NULL when neither happened.
CREATE OR REPLACE FUNCTION application_opened_at(p_code uuid) RETURNS timestamptz
LANGUAGE sql STABLE AS $$
    SELECT LEAST(
        (SELECT min(created_at) FROM visit_event WHERE code_id = p_code AND NOT is_bot),
        (SELECT min(started_at) FROM conversations WHERE code_id = p_code))
$$;
-- application_questions —— the visitor's messages across every conversation on the code.
CREATE OR REPLACE FUNCTION application_questions(p_code uuid) RETURNS int
LANGUAGE sql STABLE AS $$
    SELECT count(*)::int FROM messages m JOIN conversations c ON c.id = m.conversation_id
    WHERE c.code_id = p_code AND m.role = 'visitor'
$$;
