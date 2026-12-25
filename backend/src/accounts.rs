//! Tenant accounts: HTTP Basic login, self sign-up with a 30 day trial.
use sqlx::PgPool;

/// The pre-existing single store; signed in with POS_USER / POS_PASSWORD.
pub const OWNER: i64 = 1;

pub async fn verify(pool: &PgPool, user: &str, pass: &str) -> sqlx::Result<Option<i64>> {
    sqlx::query_scalar(
        "SELECT id FROM accounts WHERE username = $1 AND password_hash = crypt($2, password_hash)",
    )
    .bind(user.to_lowercase())
    .bind(pass)
    .fetch_optional(pool)
    .await
}

/// `false` when the username is taken.
pub async fn register(pool: &PgPool, user: &str, pass: &str) -> sqlx::Result<bool> {
    let mut tx = pool.begin().await?;
    let id: Option<i64> = sqlx::query_scalar(
        "INSERT INTO accounts (username, password_hash, active_until)
         SELECT $1, crypt($2, gen_salt('bf', 10)), now() + interval '30 days'
         WHERE NOT EXISTS (SELECT 1 FROM cashiers WHERE username = $1)
         ON CONFLICT (username) DO NOTHING RETURNING id",
    )
    .bind(user)
    .bind(pass)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(id) = id else { return Ok(false) };
    sqlx::query("INSERT INTO app_meta (tenant_id) VALUES ($1)")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(true)
}

/// Whether the trial or subscription still allows saving.
pub async fn is_active(pool: &PgPool, tenant: i64) -> sqlx::Result<bool> {
    sqlx::query_scalar("SELECT COALESCE(active_until > now(), true) FROM accounts WHERE id = $1")
        .bind(tenant)
        .fetch_one(pool)
        .await
}

/// The store a cashier login belongs to.
pub async fn verify_cashier(pool: &PgPool, user: &str, pass: &str) -> sqlx::Result<Option<i64>> {
    sqlx::query_scalar(
        "SELECT tenant_id FROM cashiers WHERE username = $1 AND password_hash = crypt($2, password_hash)",
    )
    .bind(user)
    .bind(pass)
    .fetch_optional(pool)
    .await
}

pub async fn cashier_stamp(pool: &PgPool, user: &str) -> sqlx::Result<Option<String>> {
    sqlx::query_scalar("SELECT password_hash FROM cashiers WHERE username = $1")
        .bind(user)
        .fetch_optional(pool)
        .await
}

/// Cashier accounts are part of the paid plans; the original owner store always has them.
pub async fn may_add_cashiers(pool: &PgPool, tenant: i64) -> sqlx::Result<bool> {
    sqlx::query_scalar("SELECT id = $2 OR plan <> 'basic' FROM accounts WHERE id = $1")
        .bind(tenant)
        .bind(OWNER)
        .fetch_one(pool)
        .await
}

pub async fn cashiers(pool: &PgPool, tenant: i64) -> sqlx::Result<Vec<String>> {
    sqlx::query_scalar("SELECT username FROM cashiers WHERE tenant_id = $1 ORDER BY username")
        .bind(tenant)
        .fetch_all(pool)
        .await
}

/// `false` when the username is taken.
pub async fn add_cashier(pool: &PgPool, tenant: i64, user: &str, pass: &str) -> sqlx::Result<bool> {
    let done = sqlx::query(
        "INSERT INTO cashiers (username, tenant_id, password_hash)
         SELECT $1, $2, crypt($3, gen_salt('bf', 10))
         WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE username = $1)
         ON CONFLICT (username) DO NOTHING",
    )
    .bind(user)
    .bind(tenant)
    .bind(pass)
    .execute(pool)
    .await?;
    Ok(done.rows_affected() == 1)
}

pub async fn remove_cashier(pool: &PgPool, tenant: i64, user: &str) -> sqlx::Result<bool> {
    let done = sqlx::query("DELETE FROM cashiers WHERE tenant_id = $1 AND username = $2")
        .bind(tenant)
        .bind(user)
        .execute(pool)
        .await?;
    Ok(done.rows_affected() == 1)
}
