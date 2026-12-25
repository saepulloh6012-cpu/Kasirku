//! Needs PostgreSQL: DATABASE_URL=postgres://user:pass@host/db cargo test
use axum::{
    body::Body,
    http::{header, Request, StatusCode},
    Router,
};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use sqlx::PgPool;
use tower::ServiceExt;

const AUTH: &str = "Basic a2FzaXI6cmFoYXNpYQ=="; // kasir:rahasia

async fn call(
    app: &Router,
    method: &str,
    uri: &str,
    auth: bool,
    body: Option<Value>,
) -> (StatusCode, String) {
    let mut req = Request::builder().method(method).uri(uri);
    if auth {
        req = req.header(header::AUTHORIZATION, AUTH);
    }
    if body.is_some() {
        req = req.header(header::CONTENT_TYPE, "application/json");
    }
    let body = body.map_or_else(Body::empty, |b| Body::from(b.to_string()));
    let res = app.clone().oneshot(req.body(body).unwrap()).await.unwrap();
    let status = res.status();
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    (status, String::from_utf8_lossy(&bytes).into_owned())
}

#[sqlx::test(migrations = "./migrations")]
async fn api_contract(pool: PgPool) {
    let app = kasirku_server::router(pool.clone(), Some(("kasir", "rahasia")));
    for uri in ["/", "/api/state", "/api/version"] {
        assert_eq!(
            call(&app, "GET", uri, false, None).await.0,
            StatusCode::UNAUTHORIZED,
            "{uri}"
        );
    }
    assert_eq!(call(&app, "GET", "/healthz", false, None).await.0, StatusCode::OK);

    let state = json!({
        "pos_state": {"updatedAt": "x", "extra": 1,
            "products": [{"id": 1, "name": "</script><b>", "price": 0.1, "stock": 3},
                         {"id": "IMP-a", "name": "B", "price": 4000, "barcode": "9"}],
            "sales": [{"id": "T1", "total": 12345.67, "payments": [{"amount": 5}]}],
            "purchaseHistory": []},
        "pos_cart_drafts": [{"id": "D1"}], "pos_deleted_drafts": null,
        "pos_store": "Toko A", "pos_cashier": null
    });
    let put = |base: i64, s: &Value| json!({"baseVersion": base, "state": s});
    let (code, body) = call(&app, "PUT", "/api/state", true, Some(put(0, &state))).await;
    assert_eq!((code, body.as_str()), (StatusCode::OK, r#"{"version":1}"#));

    // Exact round trip: order, id types, decimals, unknown fields, absent keys.
    let (_, body) = call(&app, "GET", "/api/state", true, None).await;
    let got: Value = serde_json::from_str(&body).unwrap();
    assert_eq!(got["state"], state);

    // A stale writer cannot overwrite.
    let (code, _) = call(&app, "PUT", "/api/state", true, Some(put(0, &state))).await;
    assert_eq!(code, StatusCode::CONFLICT);

    let bad = json!({"pos_state": {"products": "x", "sales": []}});
    let (code, _) = call(&app, "PUT", "/api/state", true, Some(put(1, &bad))).await;
    assert_eq!(code, StatusCode::UNPROCESSABLE_ENTITY);

    // Prepending and shrinking keep order; typed columns follow the documents.
    let mut next = state.clone();
    next["pos_state"]["sales"] = json!([{"id": "T2", "total": 7}, {"id": "T1", "total": 12345.67}]);
    next["pos_state"]["products"] = json!([{"id": 9, "name": "C", "price": 5, "stock": 2}]);
    assert_eq!(
        call(&app, "PUT", "/api/state", true, Some(put(1, &next))).await.0,
        StatusCode::OK
    );
    let (_, body) = call(&app, "GET", "/api/state", true, None).await;
    assert_eq!(serde_json::from_str::<Value>(&body).unwrap()["state"], next);
    let total: String = sqlx::query_scalar("SELECT sum(total)::text FROM sales")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(total, "12352.67");

    // Served page: original HTML intact, stored text cannot break out of the script.
    let (_, page) = call(&app, "GET", "/", true, None).await;
    let link = "<link rel=\"manifest\" href=\"/manifest.webmanifest\">\n";
    assert!(page.find(link).unwrap() < page.find("</head>").unwrap());
    let page = page.replacen(link, "", 1);
    let original = kasirku_server::INDEX;
    let at = original.find("<script>").unwrap();
    assert!(page.starts_with(&original[..at]) && page.ends_with(&original[at..]));
    assert_eq!(
        page.matches("</script>").count(),
        original.matches("</script>").count() + 1
    );
}

#[sqlx::test(migrations = "./migrations")]
async fn tenants_are_isolated_and_trial_expires(pool: PgPool) {
    let app = kasirku_server::build(pool.clone(), Some(("kasir", "rahasia")), true);
    for name in ["toko-a", "toko-b"] {
        assert!(kasirku_server::accounts::register(&pool, name, "password1").await.unwrap());
    }
    assert!(!kasirku_server::accounts::register(&pool, "toko-a", "password2").await.unwrap());
    let (a, b) = ("Basic dG9rby1hOnBhc3N3b3JkMQ==", "Basic dG9rby1iOnBhc3N3b3JkMQ==");
    let send = |auth: &'static str, method: &'static str, body: String| {
        let req = Request::builder()
            .method(method)
            .uri("/api/state")
            .header(header::AUTHORIZATION, auth)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(body))
            .unwrap();
        let app = app.clone();
        async move {
            let res = app.oneshot(req).await.unwrap();
            let status = res.status();
            let bytes = res.into_body().collect().await.unwrap().to_bytes();
            (status, String::from_utf8_lossy(&bytes).into_owned())
        }
    };
    let put = json!({"baseVersion": 0, "state": {"pos_store": "Milik A"}}).to_string();
    assert_eq!(send(a, "PUT", put.clone()).await.0, StatusCode::OK);
    assert!(send(a, "GET", String::new()).await.1.contains("Milik A"));
    for other in [b, AUTH] {
        assert!(!send(other, "GET", String::new()).await.1.contains("Milik A"));
    }
    sqlx::query("UPDATE accounts SET active_until = now() - interval '1 day' WHERE username = 'toko-b'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(send(b, "PUT", put).await.0, StatusCode::PAYMENT_REQUIRED);
    assert_eq!(send(b, "GET", String::new()).await.0, StatusCode::OK);
}
