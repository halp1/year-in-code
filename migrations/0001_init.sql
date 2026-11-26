-- All *_at columns are unix seconds.

CREATE TABLE users (
	id INTEGER PRIMARY KEY,                        -- GitHub user id
	login TEXT NOT NULL,
	name TEXT,
	avatar_url TEXT,
	created_at INTEGER NOT NULL,
	needs_reauth INTEGER NOT NULL DEFAULT 0,
	share_enabled INTEGER NOT NULL DEFAULT 0,
	email TEXT,                                    -- chosen release email, always one of verified_emails
	email_opt_in INTEGER NOT NULL DEFAULT 0,
	unsubscribe_token TEXT NOT NULL,
	extra_identities TEXT NOT NULL DEFAULT '[]',   -- JSON string[]: confirmed lowercase emails
	verified_emails TEXT NOT NULL DEFAULT '[]',    -- JSON string[]: from GET /user/emails
	identity_candidates TEXT NOT NULL DEFAULT '[]',-- JSON IdentityCandidate[] found by the collector
	installation_id INTEGER,                       -- latest installation, for the "choose repos" link
	last_refresh_at INTEGER                        -- last user-requested refresh, for the 6 h limit
) STRICT;
CREATE UNIQUE INDEX users_login ON users (login COLLATE NOCASE);
CREATE UNIQUE INDEX users_unsubscribe ON users (unsubscribe_token);

CREATE TABLE github_tokens (
	user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	access_enc TEXT NOT NULL,
	access_expires_at INTEGER,                     -- null when the token does not expire
	refresh_enc TEXT,
	refresh_expires_at INTEGER
) STRICT;

CREATE TABLE sessions (
	token_hash TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE sync_jobs (
	id INTEGER PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('initial', 'refresh', 'sweep', 'webhook')),
	priority INTEGER NOT NULL,
	status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
	attempts INTEGER NOT NULL DEFAULT 0,
	run_after INTEGER NOT NULL,
	heartbeat_at INTEGER,
	progress TEXT,                                 -- JSON SyncProgress
	rerun INTEGER NOT NULL DEFAULT 0,              -- set when a change arrives mid-run; finishing re-enqueues
	error TEXT,
	created_at INTEGER NOT NULL,
	finished_at INTEGER
) STRICT;
CREATE UNIQUE INDEX sync_jobs_one_active ON sync_jobs (user_id) WHERE status IN ('queued', 'running');
CREATE INDEX sync_jobs_claim ON sync_jobs (status, priority, run_after);
CREATE INDEX sync_jobs_user ON sync_jobs (user_id, id);

CREATE TABLE decks (
	user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	year INTEGER NOT NULL,
	schema_version INTEGER NOT NULL,
	data TEXT NOT NULL,                            -- JSON DeckData
	generated_at INTEGER NOT NULL,
	through_at INTEGER NOT NULL
) STRICT;

CREATE TABLE push_subscriptions (
	endpoint TEXT PRIMARY KEY,
	user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	p256dh TEXT NOT NULL,
	auth TEXT NOT NULL,
	created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX push_subscriptions_user ON push_subscriptions (user_id);

CREATE TABLE release_sends (
	user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	channel TEXT NOT NULL CHECK (channel IN ('email', 'push')),
	state TEXT NOT NULL CHECK (state IN ('sending', 'sent', 'failed')),
	at INTEGER NOT NULL,
	PRIMARY KEY (user_id, channel)
) STRICT;

CREATE TABLE og_cache (
	user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
	generated_at INTEGER NOT NULL,
	png BLOB NOT NULL
) STRICT;
