-- Extra logins of a store that may sell but not change the catalogue or past records.
CREATE TABLE cashiers (
    username      text PRIMARY KEY,
    tenant_id     bigint NOT NULL REFERENCES accounts,
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
