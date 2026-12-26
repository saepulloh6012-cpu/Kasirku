pub mod accounts;
pub mod cashier;
pub mod db;
mod pwa;

use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use axum::{
    extract::{DefaultBodyLimit, Path, Request, State},
    http::{header, HeaderMap, StatusCode},
    middleware::{self, Next},
    response::{Html, IntoResponse, Response},
    routing::{delete, get, post},
    Extension, Form, Json, Router,
};
use base64::Engine;
use serde::Deserialize;
use serde_json::json;
use sqlx::PgPool;
use subtle::ConstantTimeEq;
use tower_http::{compression::CompressionLayer, trace::TraceLayer};

/// The built frontend (see `web/`), embedded byte-for-byte.
pub const INDEX: &str = include_str!("../../web/dist/index.html");
const SYNC_JS: &str = include_str!("../static/sync.js");
const INSTALL_JS: &str = include_str!("../static/install.js");
const BODY_LIMIT: usize = 32 * 1024 * 1024;

#[derive(Clone)]
struct App {
    pool: PgPool,
    /// Expected `Authorization` header; `None` disables authentication.
    auth: Option<String>,
    /// Verified headers, so bcrypt runs once per login rather than per request.
    seen: Arc<Mutex<HashMap<Vec<u8>, Login>>>,
}

/// Who is signed in: the store, and the cashier name unless it is the owner.
#[derive(Clone)]
struct Login {
    tenant: i64,
    cashier: Option<String>,
    /// The cashier's stored hash when verified; a cached login dies with it.
    stamp: Option<String>,
}

pub fn router(pool: PgPool, credentials: Option<(&str, &str)>) -> Router {
    build(pool, credentials, false)
}

/// `signup` opens `/daftar` for new tenants.
pub fn build(pool: PgPool, credentials: Option<(&str, &str)>, signup: bool) -> Router {
    let auth = credentials.map(|(user, pass)| {
        let token = base64::engine::general_purpose::STANDARD.encode(format!("{user}:{pass}"));
        format!("Basic {token}")
    });
    let app = App {
        pool,
        auth,
        seen: Arc::default(),
    };
    let protected = Router::new()
        .route("/", get(index))
        .route("/api/version", get(get_version))
        .route("/api/state", get(get_state).put(put_state))
        .route("/api/cashiers", get(list_cashiers).post(add_cashier))
        .route("/api/cashiers/{name}", delete(remove_cashier))
        .layer(middleware::from_fn_with_state(app.clone(), require_auth));
    let public = if signup {
        Router::new()
            .route("/daftar", post(register).get(|| async { Html(SIGNUP) }))
    } else {
        Router::new()
    };
    public
        .route("/healthz", get(health))
        .merge(pwa::routes())
        .merge(protected)
        .layer(DefaultBodyLimit::max(BODY_LIMIT))
        .layer(CompressionLayer::new())
        .layer(TraceLayer::new_for_http())
        .with_state(app)
}

async fn require_auth(State(app): State<App>, mut req: Request, next: Next) -> Response {
    let login = match authenticate(&app, req.headers()).await {
        Ok(Some(login)) => login,
        Ok(None) => {
            let challenge = [(
                header::WWW_AUTHENTICATE,
                "Basic realm=\"Kasirku\", charset=\"UTF-8\"",
            )];
            return (StatusCode::UNAUTHORIZED, challenge, "Unauthorized").into_response();
        }
        Err(e) => return AppError::from(e).into_response(),
    };
    req.extensions_mut().insert(login);
    let mut res = next.run(req).await;
    res.headers_mut().insert(
        header::CACHE_CONTROL,
        header::HeaderValue::from_static("no-store"),
    );
    res
}

async fn authenticate(app: &App, headers: &HeaderMap) -> sqlx::Result<Option<Login>> {
    let owner = Login { tenant: accounts::OWNER, cashier: None, stamp: None };
    let Some(expected) = &app.auth else {
        return Ok(Some(owner));
    };
    let Some(given) = headers.get(header::AUTHORIZATION).map(|v| v.as_bytes()) else {
        return Ok(None);
    };
    if bool::from(given.ct_eq(expected.as_bytes())) {
        return Ok(Some(owner));
    }
    let cached = app.seen.lock().expect("lock").get(given).cloned();
    if let Some(login) = cached {
        // Another instance may have removed this cashier, so ask the database.
        let valid = match &login.cashier {
            Some(name) => accounts::cashier_stamp(&app.pool, name).await? == login.stamp,
            None => true,
        };
        if valid {
            return Ok(Some(login));
        }
    }
    let decoded = given
        .strip_prefix(b"Basic ")
        .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
        .and_then(|b| String::from_utf8(b).ok());
    let Some((user, pass)) = decoded.as_deref().and_then(|s| s.split_once(':')) else {
        return Ok(None);
    };
    let login = match accounts::verify(&app.pool, user, pass).await? {
        Some(tenant) => Some(Login { tenant, cashier: None, stamp: None }),
        None => {
            let name = user.to_lowercase();
            let found = accounts::verify_cashier(&app.pool, &name, pass).await?;
            match found {
                Some(tenant) => {
                    let stamp = accounts::cashier_stamp(&app.pool, &name).await?;
                    Some(Login { tenant, cashier: Some(name), stamp })
                }
                None => None,
            }
        }
    };
    if let Some(login) = &login {
        let mut seen = app.seen.lock().expect("lock");
        if seen.len() >= 50_000 {
            seen.clear();
        }
        seen.insert(given.to_vec(), login.clone());
    }
    Ok(login)
}

const SIGNUP: &str = r#"<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daftar Kasirku</title>
<body style="font-family:sans-serif;max-width:320px;margin:40px auto;padding:0 16px"><h2>Daftar Kasirku</h2><p>Gratis 30 hari.</p>
<form method="post"><p><input name="username" placeholder="Nama pengguna" required pattern="[a-z0-9_.\-]{3,32}"></p>
<p><input name="password" type="password" placeholder="Kata sandi (min. 8)" required minlength="8" maxlength="72"></p><button>Daftar</button></form>"#;

#[derive(Deserialize)]
struct Signup {
    username: String,
    password: String,
}

async fn register(State(app): State<App>, Form(f): Form<Signup>) -> Result<Response, AppError> {
    if !valid_login(&f) {
        return Ok((StatusCode::UNPROCESSABLE_ENTITY, "Data tidak valid").into_response());
    }
    if reserved(&app, &f.username) || !accounts::register(&app.pool, &f.username, &f.password).await? {
        return Ok((StatusCode::CONFLICT, "Nama pengguna sudah dipakai").into_response());
    }
    Ok(Html(r#"<meta charset="utf-8">Akun dibuat. <a href="/">Masuk</a>"#).into_response())
}

fn valid_login(f: &Signup) -> bool {
    (3..=32).contains(&f.username.len())
        && f.username
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || b"_.-".contains(&c))
        && (8..=72).contains(&f.password.len())
}

/// The owner's login name stays reserved.
fn reserved(app: &App, username: &str) -> bool {
    app.auth.as_ref().is_some_and(|a| {
        base64::engine::general_purpose::STANDARD
            .decode(&a[6..])
            .is_ok_and(|b| b.to_ascii_lowercase().starts_with(format!("{username}:").as_bytes()))
    })
}

async fn list_cashiers(State(app): State<App>, Extension(me): Extension<Login>) -> Result<Response, AppError> {
    if me.cashier.is_some() {
        return Ok(StatusCode::FORBIDDEN.into_response());
    }
    Ok(Json(json!({
        "cashiers": accounts::cashiers(&app.pool, me.tenant).await?,
        "allowed": accounts::may_add_cashiers(&app.pool, me.tenant).await?,
    }))
    .into_response())
}

async fn add_cashier(
    State(app): State<App>,
    Extension(me): Extension<Login>,
    Json(f): Json<Signup>,
) -> Result<Response, AppError> {
    if me.cashier.is_some() {
        return Ok(StatusCode::FORBIDDEN.into_response());
    }
    if !accounts::may_add_cashiers(&app.pool, me.tenant).await? {
        return Ok(StatusCode::PAYMENT_REQUIRED.into_response());
    }
    if !valid_login(&f) {
        return Ok(StatusCode::UNPROCESSABLE_ENTITY.into_response());
    }
    if reserved(&app, &f.username)
        || !accounts::add_cashier(&app.pool, me.tenant, &f.username, &f.password).await?
    {
        return Ok(StatusCode::CONFLICT.into_response());
    }
    Ok(StatusCode::CREATED.into_response())
}

async fn remove_cashier(
    State(app): State<App>,
    Extension(me): Extension<Login>,
    Path(name): Path<String>,
) -> Result<StatusCode, AppError> {
    if me.cashier.is_some() {
        return Ok(StatusCode::FORBIDDEN);
    }
    if !accounts::remove_cashier(&app.pool, me.tenant, &name).await? {
        return Ok(StatusCode::NOT_FOUND);
    }
    // Forget verified logins so the removed cashier is locked out at once.
    app.seen.lock().expect("lock").clear();
    Ok(StatusCode::NO_CONTENT)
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
    db::version(&app.pool, accounts::OWNER).await?;
    Ok("ok")
}

/// Serves the frontend with the sync adapter and current data placed before the
/// app's own script, so the app starts with server data in localStorage.
async fn index(
    State(app): State<App>,
    Extension(me): Extension<Login>,
) -> Result<Html<String>, AppError> {
    let t = me.tenant;
    let data = db::load(&app.pool, t).await?;
    // `<` is escaped so stored text can never terminate the script element.
    let boot = serde_json::to_string(&data)
        .expect("serializable")
        .replace('<', "\\u003c");
    let script = format!("<script>{}{INSTALL_JS}</script>\n", SYNC_JS
        .replace("__TENANT__", &t.to_string())
        // Cashier names are limited to [a-z0-9_.-], so this is safe inside a script.
        .replace("__CASHIER__", &json!(me.cashier).to_string())
        .replace("__BOOT__", &boot));
    let at = INDEX.find("<script>").expect("frontend has a script tag");
    // Chrome hanya membaca manifest di dalam <head>.
    let head = INDEX.find("</head>").expect("frontend has a head");
    Ok(Html([&INDEX[..head], pwa::HEAD, &INDEX[head..at], &script, &INDEX[at..]].concat()))
}

async fn get_version(
    State(app): State<App>,
    Extension(me): Extension<Login>,
) -> Result<Response, AppError> {
    Ok(Json(json!({"version": db::version(&app.pool, me.tenant).await?})).into_response())
}

async fn get_state(
    State(app): State<App>,
    Extension(me): Extension<Login>,
) -> Result<Json<db::Versioned>, AppError> {
    Ok(Json(db::load(&app.pool, me.tenant).await?))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PutState {
    base_version: i64,
    state: db::Snapshot,
}

// The JSON extractor requires `Content-Type: application/json`, which forces a
// CORS preflight for cross-site requests (no CORS is allowed).
async fn put_state(
    State(app): State<App>,
    Extension(me): Extension<Login>,
    headers: HeaderMap,
    Json(body): Json<PutState>,
) -> Result<Response, AppError> {
    let t = me.tenant;
    // A page opened under another account must never write into this one.
    if headers
        .get("x-tenant")
        .is_some_and(|v| v.as_bytes() != t.to_string().as_bytes())
    {
        return Ok(StatusCode::FORBIDDEN.into_response());
    }
    if !accounts::is_active(&app.pool, t).await? {
        return Ok(StatusCode::PAYMENT_REQUIRED.into_response());
    }
    if let Err(message) = db::validate(&body.state) {
        return Ok((StatusCode::UNPROCESSABLE_ENTITY, Json(json!({"error": message}))).into_response());
    }
    let saved = db::save(&app.pool, t, body.base_version, body.state, me.cashier.as_deref()).await?;
    Ok(match saved {
        db::Saved::Forbidden => {
            (StatusCode::FORBIDDEN, Json(json!({"error": "cashier not allowed"}))).into_response()
        }
        db::Saved::Ok(version) => Json(json!({"version": version})).into_response(),
        db::Saved::Conflict(version) => (
            StatusCode::CONFLICT,
            Json(json!({"error": "version conflict", "version": version})),
        )
            .into_response(),
    })
}

/// Menolak URL Supabase yang pasti gagal di Vercel, dengan pesan yang bisa ditindaklanjuti.
pub fn check_vercel_database_url(url: &str) -> Result<(), &'static str> {
    let host = url.rsplit('@').next().unwrap_or(url);
    let supabase = host.contains(".supabase.co") || host.contains(".pooler.supabase.com");
    if !url.starts_with("postgres://") && !url.starts_with("postgresql://") {
        Err("DATABASE_URL harus diawali postgresql:// (salin dari Supabase > Connect > Session pooler)")
    } else if url.contains("[YOUR-PASSWORD]") {
        Err("DATABASE_URL masih berisi [YOUR-PASSWORD]; ganti dengan password database")
    } else if supabase && host.contains(":6543") {
        Err("DATABASE_URL memakai Transaction pooler (6543); pakai Session pooler (port 5432)")
    } else if host.starts_with("db.") && host.contains(".supabase.co") {
        Err("DATABASE_URL memakai Direct connection; pakai Session pooler (Connect > Session pooler)")
    } else {
        Ok(())
    }
}

#[cfg(test)]
mod url_tests {
    use super::check_vercel_database_url as check;

    #[test]
    fn only_the_session_pooler_shape_of_supabase_passes() {
        let pooler = "postgresql://postgres.abc:pw@aws-0-ap-southeast-1.pooler.supabase.com";
        assert!(check(&format!("{pooler}:5432/postgres?sslmode=require")).is_ok());
        assert!(check(&format!("{pooler}:6543/postgres")).is_err());
        assert!(check("postgresql://postgres:pw@db.abc.supabase.co:5432/postgres").is_err());
        assert!(check("postgresql://postgres:[YOUR-PASSWORD]@x/postgres").is_err());
        assert!(check("https://abc.supabase.co").is_err());
    }
}
