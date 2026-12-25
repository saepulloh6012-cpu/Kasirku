use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use sqlx::{types::Json, PgConnection, PgPool, Row};

/// Mirror of the five localStorage keys used by the frontend. `None` = key absent.
#[derive(Debug, Default, Serialize, Deserialize)]
pub struct Snapshot {
    pub pos_state: Option<Map<String, Value>>,
    pub pos_cart_drafts: Option<Vec<Value>>,
    pub pos_deleted_drafts: Option<Vec<Value>>,
    pub pos_store: Option<String>,
    pub pos_cashier: Option<String>,
}

#[derive(Serialize)]
pub struct Versioned {
    pub version: i64,
    pub state: Snapshot,
}

/// Structural checks only: business rules stay identical to the frontend.
pub fn validate(s: &Snapshot) -> Result<(), String> {
    fn docs(name: &str, list: &[Value]) -> Result<(), String> {
        match list.iter().position(|v| !v.is_object()) {
            Some(i) => Err(format!("{name}[{i}] must be an object")),
            None => Ok(()),
        }
    }
    if let Some(state) = &s.pos_state {
        for key in ["products", "sales", "purchaseHistory"] {
            match state.get(key) {
                Some(Value::Array(list)) => docs(key, list)?,
                None if key == "purchaseHistory" => {}
                _ => return Err(format!("pos_state.{key} must be an array")),
            }
        }
    }
    docs(
        "pos_cart_drafts",
        s.pos_cart_drafts.as_deref().unwrap_or_default(),
    )?;
    docs(
        "pos_deleted_drafts",
        s.pos_deleted_drafts.as_deref().unwrap_or_default(),
    )
}

pub async fn version(pool: &PgPool, tenant: i64) -> sqlx::Result<i64> {
    sqlx::query_scalar("SELECT version FROM app_meta WHERE tenant_id = $1")
        .bind(tenant)
        .fetch_one(pool)
        .await
}

// `table` is always one of the literals in this module, never user input.
async fn read_list(tx: &mut PgConnection, table: &str, t: i64) -> sqlx::Result<Vec<Value>> {
    let sql = format!("SELECT doc FROM {table} WHERE tenant_id = $1 ORDER BY seq DESC");
    let rows: Vec<Json<Value>> = sqlx::query_scalar(&sql).bind(t).fetch_all(tx).await?;
    Ok(rows.into_iter().map(|j| j.0).collect())
}

async fn write_list(tx: &mut PgConnection, table: &str, list: &[Value], t_id: i64) -> sqlx::Result<()> {
    let n = list.len() as i64;
    // Newest entries are prepended by the app, so numbering from the end keeps
    // old rows untouched and only changed rows are written.
    let upsert = format!(
        "INSERT INTO {table} AS t (tenant_id, seq, doc)
         SELECT $3, $2 - a.ord + 1, a.doc FROM jsonb_array_elements($1) WITH ORDINALITY AS a(doc, ord)
         ON CONFLICT (tenant_id, seq) DO UPDATE SET doc = EXCLUDED.doc WHERE t.doc IS DISTINCT FROM EXCLUDED.doc"
    );
    sqlx::query(&upsert)
        .bind(Json(list))
        .bind(n)
        .bind(t_id)
        .execute(&mut *tx)
        .await?;
    let delete = format!("DELETE FROM {table} WHERE seq > $1 AND tenant_id = $2");
    sqlx::query(&delete).bind(n).bind(t_id).execute(tx).await?;
    Ok(())
}

pub async fn load(pool: &PgPool, tenant: i64) -> sqlx::Result<Versioned> {
    let mut tx = pool.begin().await?;
    // Share lock: a concurrent save cannot interleave with these reads.
    let version = sqlx::query_scalar("SELECT version FROM app_meta WHERE tenant_id = $1 FOR SHARE")
        .bind(tenant)
        .fetch_one(&mut *tx)
        .await?;
    let state = read(&mut tx, tenant).await?;
    tx.commit().await?;
    Ok(Versioned { version, state })
}

async fn read(tx: &mut PgConnection, tenant: i64) -> sqlx::Result<Snapshot> {
    let m = sqlx::query("SELECT * FROM app_meta WHERE tenant_id = $1")
        .bind(tenant)
        .fetch_one(&mut *tx)
        .await?;
    let mut state = Snapshot {
        pos_store: m.get("store"),
        pos_cashier: m.get("cashier"),
        ..Default::default()
    };
    if let Some(Json(mut extra)) = m.get::<Option<Json<Map<String, Value>>>, _>("state_extra") {
        extra.insert("products".into(), read_list(&mut *tx, "products", tenant).await?.into());
        extra.insert("sales".into(), read_list(&mut *tx, "sales", tenant).await?.into());
        if m.get("has_purchases") {
            extra.insert(
                "purchaseHistory".into(),
                read_list(&mut *tx, "purchases", tenant).await?.into(),
            );
        }
        state.pos_state = Some(extra);
    }
    if m.get("has_drafts") {
        state.pos_cart_drafts = Some(read_list(&mut *tx, "cart_drafts", tenant).await?);
    }
    if m.get("has_deleted") {
        state.pos_deleted_drafts = Some(read_list(&mut *tx, "deleted_drafts", tenant).await?);
    }
    Ok(state)
}

pub enum Saved {
    Ok(i64),
    Conflict(i64),
    /// A cashier tried to change something only the owner may change.
    Forbidden,
}

/// Atomically replaces the store state if nobody else saved since `base`.
pub async fn save(
    pool: &PgPool,
    tenant: i64,
    base: i64,
    s: Snapshot,
    cashier: Option<&str>,
) -> sqlx::Result<Saved> {
    let mut tx = pool.begin().await?;
    let current: i64 = sqlx::query_scalar("SELECT version FROM app_meta WHERE tenant_id = $1 FOR UPDATE")
        .bind(tenant)
        .fetch_one(&mut *tx)
        .await?;
    if current != base {
        return Ok(Saved::Conflict(current));
    }
    if let Some(user) = cashier {
        // The row lock above keeps this comparison and the write atomic.
        if !crate::cashier::allowed(&read(&mut tx, tenant).await?, &s, user) {
            return Ok(Saved::Forbidden);
        }
    }
    let mut extra = s.pos_state;
    let mut take = |key: &str| match extra.as_mut().and_then(|m| m.remove(key)) {
        Some(Value::Array(list)) => Some(list),
        _ => None,
    };
    let (products, sales, purchases) = (take("products"), take("sales"), take("purchaseHistory"));
    for (table, list) in [
        ("products", &products),
        ("sales", &sales),
        ("purchases", &purchases),
        ("cart_drafts", &s.pos_cart_drafts),
        ("deleted_drafts", &s.pos_deleted_drafts),
    ] {
        write_list(&mut tx, table, list.as_deref().unwrap_or_default(), tenant).await?;
    }
    sqlx::query(
        "UPDATE app_meta SET version = $1, state_extra = $2, has_purchases = $3, has_drafts = $4,
         has_deleted = $5, store = $6, cashier = $7, updated_at = now() WHERE tenant_id = $8",
    )
    .bind(current + 1)
    .bind(extra.map(Json))
    .bind(purchases.is_some())
    .bind(s.pos_cart_drafts.is_some())
    .bind(s.pos_deleted_drafts.is_some())
    .bind(s.pos_store)
    .bind(s.pos_cashier)
    .bind(tenant)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Saved::Ok(current + 1))
}
