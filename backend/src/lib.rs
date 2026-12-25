pub mod db;

use axum::{
    extract::{DefaultBodyLimit, Request, State},
    http::{header, StatusCode},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::get,
    Json, Router,
};
use base64::Engine;
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use subtle::ConstantTimeEq;
use tower_http::{compression::CompressionLayer, trace::TraceLayer};

/// The original frontend, embedded byte-for-byte.
pub const INDEX: &str = include_str!("../../pos-mobile-v15-3-qty-first.html");
const SYNC_JS: &str = include_str!("../static/sync.js");
const BODY_LIMIT: usize = 32 * 1024 * 1024;

#[derive(Clone)]
struct App {
    pool: PgPool,
    /// Expected `Authorization` header; `None` disables authentication.
    auth: Option<String>,
}

pub fn router(pool: PgPool, credentials: Option<(&str, &str)>) -> Router {
    let auth = credentials.map(|(user, pass)| {
        let token = base64::engine::general_purpose::STANDARD.encode(format!("{user}:{pass}"));
        format!("Basic {token}")
    });
    let app = App { pool, auth };
    let protected = Router::new()
        .route("/", get(index))
        .route("/api/version", get(get_version))
        .route("/api/state", get(get_state).put(put_state))
        .layer(middleware::from_fn_with_state(app.clone(), require_auth));
    Router::new()
        .route("/healthz", get(health))
        .merge(protected)
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(app)
}

async fn require_auth(State(app): State<App>, req: Request, next: Next) -> Response {
    if let Some(expected) = &app.auth {
        let given = req.headers().get(header::AUTHORIZATION).map(|v| v.as_bytes());
        if !given.is_some_and(|g| bool::from(g.ct_eq(expected.as_bytes()))) {
            let challenge = [(
                header::WWW_AUTHENTICATE,
                "Basic realm=\"Kasirku\", charset=\"UTF-8\"",
            )];
            return (StatusCode::UNAUTHORIZED, challenge, "Unauthorized").into_response();
        }
    }
    let mut res = next.run(req).await;
    res.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    res
}

struct AppError(sqlx::Error);
impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        Self(e)
    }
}
impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        tracing::error!(error = %self.0, "database error");
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "database error"})),
        )
            .into_response()
    }
}

async fn health(State(app): State<App>) -> Result<&'static str, AppError> {
    db::version(&app.pool).await?;
    Ok("ok")
}

/// Serves the frontend with the sync adapter and current data placed before the
/// app's own script, so the app starts with server data in localStorage.
async fn index(State(app): State<App>) -> Result<Html<String>, AppError> {
    let data = db::load(&app.pool).await?;
    // `<` is escaped so stored text can never terminate the script element.
    let boot = serde_json::to_string(&data)
        .expect("serializable")
        .replace('<', "\\u003c");
    let script = format!("<script>{}</script>\n", SYNC_JS.replace("__BOOT__", &boot));
    let at = INDEX.find("<script>").expect("frontend has a script tag");
    Ok(Html([&INDEX[..at], &script, &INDEX[at..]].concat()))
}

async fn get_version(State(app): State<App>) -> Result<Response, AppError> {
    Ok(Json(json!({"version": db::version(&app.pool).await?})).into_response())
}

async fn get_state(State(app): State<App>) -> Result<Json<db::Versioned>, AppError> {
    Ok(Json(db::load(&app.pool).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PutState {
    base_version: i64,
    state: db::Snapshot,
}

// The JSON extractor requires `Content-Type: application/json`, which forces a
// CORS preflight for cross-site requests (no CORS is allowed).
async fn put_state(State(app): State<App>, Json(body): Json<PutState>) -> Result<Response, AppError> {
    if let Err(message) = db::validate(&body.state) {
        return Ok((StatusCode::UNPROCESSABLE_ENTITY, Json(json!({"error": message}))).into_response());
    }
    Ok(match db::save(&app.pool, body.base_version, body.state).await? {
        db::Saved::Ok(version) => Json(json!({"version": version})).into_response(),
        db::Saved::Conflict(version) => (
            StatusCode::CONFLICT,
            Json(json!({"error": "version conflict", "version": version})),
        )
            .into_response(),
    })
}
