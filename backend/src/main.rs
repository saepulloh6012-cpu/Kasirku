use anyhow::{bail, Context};
use sqlx::postgres::PgPoolOptions;
use std::env;

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
    let url = env::var("DATABASE_URL").context("DATABASE_URL is required")?;
    let bind = env::var("BIND_ADDR").unwrap_or_else(|_| "127.0.0.1:8080".into());
    let user = env::var("POS_USER").ok().filter(|v| !v.is_empty());
    let pass = env::var("POS_PASSWORD").ok().filter(|v| !v.is_empty());
    let credentials = match (&user, &pass) {
        (Some(u), Some(p)) => Some((u.as_str(), p.as_str())),
        _ if env::var("POS_ALLOW_NO_AUTH").as_deref() == Ok("1") => None,
        _ => bail!("set POS_USER and POS_PASSWORD (or POS_ALLOW_NO_AUTH=1 for local testing)"),
    };

    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&url)
        .await
        .context("connect to PostgreSQL")?;
    sqlx::migrate!().run(&pool).await.context("run migrations")?;

    let listener = tokio::net::TcpListener::bind(&bind).await?;
    tracing::info!("listening on http://{bind}");
    axum::serve(listener, kasirku_server::build(
        pool,
        credentials,
        env::var("POS_SIGNUP").as_deref() == Ok("1"),
    ))
        .with_graceful_shutdown(shutdown())
        .await?;
    Ok(())
}

async fn shutdown() {
    use tokio::signal::unix::{signal, SignalKind};
    let mut term = signal(SignalKind::terminate()).expect("signal handler");
    tokio::select! {
        _ = tokio::signal::ctrl_c() => {}
        _ = term.recv() => {}
    }
}
