//! Fungsi Vercel: router yang sama dengan server biasa, database di Supabase.
use sqlx::postgres::PgPoolOptions;
use std::{env, time::Duration};
use tower::ServiceBuilder;
use vercel_runtime::{axum::VercelLayer, Error};

fn required(name: &str) -> Result<String, Error> {
    env::var(name)
        .ok()
        .filter(|v| !v.is_empty())
        .ok_or_else(|| format!("environment variable {name} belum diisi").into())
}

#[tokio::main]
async fn main() -> Result<(), Error> {
    let url = required("DATABASE_URL")?.trim().to_string();
    kasirku_server::check_vercel_database_url(&url)?;
    let (user, pass) = (required("POS_USER")?, required("POS_PASSWORD")?);
    // Sedikit koneksi per instance: pooler Supabase dibagi oleh semua instance.
    let pool = PgPoolOptions::new()
        .max_connections(2)
        .idle_timeout(Duration::from_secs(10))
        .connect(&url)
        .await?;
    sqlx::migrate!("backend/migrations").run(&pool).await?;

    let signup = env::var("POS_SIGNUP").as_deref() == Ok("1");
    let router = kasirku_server::build(pool, Some((user.as_str(), pass.as_str())), signup);
    vercel_runtime::run(ServiceBuilder::new().layer(VercelLayer::new()).service(router)).await
}
