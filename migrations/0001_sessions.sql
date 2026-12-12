CREATE TABLE sessions (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    version INTEGER NOT NULL,
    state TEXT NOT NULL CHECK (json_valid(state))
);
