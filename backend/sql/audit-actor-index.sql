CREATE INDEX audit_entries_actor ON audit_entries (payload ->> '$.actor');
