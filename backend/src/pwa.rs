//! Berkas PWA. Tanpa login karena isinya publik dan tidak memuat data toko.
use std::hash::{DefaultHasher, Hash, Hasher};

use axum::{http::header, routing::get, Router};

const SW: &str = include_str!("../static/sw.js");
const MANIFEST: &str = include_str!("../static/manifest.webmanifest");

/// Disisipkan ke `<head>` oleh server.
pub const HEAD: &str = "<link rel=\"manifest\" href=\"/manifest.webmanifest\">\n";

pub fn routes<S: Clone + Send + Sync + 'static>() -> Router<S> {
    // Versi cache berubah otomatis setiap tampilan atau skrip sinkron berubah.
    let mut h = DefaultHasher::new();
    (crate::INDEX, crate::SYNC_JS, crate::INSTALL_JS, SW, MANIFEST).hash(&mut h);
    let sw = SW.replace("__VERSION__", &format!("{:016x}", h.finish()));
    let file = |kind: &'static str, body: &'static [u8]| {
        get(move || async move { ([(header::CONTENT_TYPE, kind), (header::CACHE_CONTROL, "public, max-age=86400")], body) })
    };
    Router::new()
        .route(
            "/sw.js",
            get(move || async move {
                ([(header::CONTENT_TYPE, "text/javascript"), (header::CACHE_CONTROL, "no-cache")], sw)
            }),
        )
        .route("/manifest.webmanifest", file("application/manifest+json", MANIFEST.as_bytes()))
        .route("/icon-192.png", file("image/png", include_bytes!("../static/icons/icon-192.png")))
        .route("/icon-512.png", file("image/png", include_bytes!("../static/icons/icon-512.png")))
        .route("/maskable-512.png", file("image/png", include_bytes!("../static/icons/maskable-512.png")))
}
