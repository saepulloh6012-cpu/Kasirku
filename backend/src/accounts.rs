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
         VALUES ($1, crypt($2, gen_salt('bf', 10)), now() + interval '30 days')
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
