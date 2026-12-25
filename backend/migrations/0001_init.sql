-- Each row keeps the frontend's document unchanged in `doc`; typed columns are
-- derived from it for reporting. `seq` preserves list order (highest first).
CREATE TABLE app_meta (
    id          boolean PRIMARY KEY DEFAULT true CHECK (id),
    version     bigint  NOT NULL DEFAULT 0,
    state_extra jsonb,          -- pos_state without its lists; NULL = key absent
    has_purchases boolean NOT NULL DEFAULT false,
    has_drafts  boolean NOT NULL DEFAULT false,
    has_deleted boolean NOT NULL DEFAULT false,
    store       text,
    cashier     text,
    updated_at  timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_meta DEFAULT VALUES;

CREATE TABLE products (
    seq   bigint PRIMARY KEY,
    doc   jsonb NOT NULL,
    id    text    GENERATED ALWAYS AS (doc->>'id') STORED,
    sku   text    GENERATED ALWAYS AS (doc->>'sku') STORED,
    name  text    GENERATED ALWAYS AS (doc->>'name') STORED,
    price numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'price') = 'number' THEN (doc->>'price')::numeric END) STORED,
    cost  numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'cost') = 'number' THEN (doc->>'cost')::numeric END) STORED,
    stock numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'stock') = 'number' THEN (doc->>'stock')::numeric END) STORED
);
CREATE TABLE sales (
    seq       bigint PRIMARY KEY,
    doc       jsonb NOT NULL,
    id        text    GENERATED ALWAYS AS (doc->>'id') STORED,
    sold_at   text    GENERATED ALWAYS AS (doc->>'date') STORED, -- ISO-8601 UTC
    customer  text    GENERATED ALWAYS AS (doc->>'customer') STORED,
    method    text    GENERATED ALWAYS AS (doc->>'method') STORED,
    total     numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'total') = 'number' THEN (doc->>'total')::numeric END) STORED,
    paid      numeric GENERATED ALWAYS AS (CASE WHEN jsonb_typeof(doc->'paid') = 'number' THEN (doc->>'paid')::numeric END) STORED
);
CREATE TABLE purchases (
    seq bigint PRIMARY KEY,
    doc jsonb NOT NULL,
    id  text GENERATED ALWAYS AS (doc->>'id') STORED,
    product_id text GENERATED ALWAYS AS (doc->>'productId') STORED
);
CREATE TABLE cart_drafts   (seq bigint PRIMARY KEY, doc jsonb NOT NULL);
CREATE TABLE deleted_drafts(seq bigint PRIMARY KEY, doc jsonb NOT NULL);
