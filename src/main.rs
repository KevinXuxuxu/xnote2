use actix_files as fs;
use actix_web::middleware::{self, DefaultHeaders, Logger};
use actix_web::{web, App, HttpResponse, HttpServer, Result};
use sqlx::PgPool;
use std::env;

mod auth;
mod config;
mod handlers;
mod models;

async fn health() -> Result<HttpResponse> {
    Ok(HttpResponse::Ok().json(serde_json::json!({
        "status": "healthy",
        "service": "daily-events-service"
    })))
}

async fn index() -> Result<HttpResponse> {
    let html = std::fs::read_to_string("static/index.html").unwrap_or_else(|_| {
        r#"<!DOCTYPE html>
<html>
<head>
    <title>XNote - Daily Events Tracker</title>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
    <h1>XNote - Daily Events Tracker</h1>
    <p>Frontend is being set up...</p>
</body>
</html>"#
            .to_string()
    });

    Ok(HttpResponse::Ok()
        .content_type("text/html; charset=utf-8")
        .body(html))
}

#[actix_web::main]
async fn main() -> std::io::Result<()> {
    dotenv::dotenv().ok();
    env_logger::init();

    let database_url = env::var("DATABASE_URL").expect("DATABASE_URL must be set");

    let pool = PgPool::connect(&database_url)
        .await
        .expect("Failed to connect to database");

    // Empty means the API is open to whoever can reach the port. Warn, because
    // "whoever can reach the port" is a deployment fact this log line cannot check.
    let credential = env::var("XNOTE_AUTH").unwrap_or_default();
    if credential.is_empty() {
        log::warn!("XNOTE_AUTH is not set: /api/v1 has no authentication");
    }

    log::info!("Starting server on http://0.0.0.0:8080");

    HttpServer::new(move || {
        App::new()
            .app_data(web::Data::new(pool.clone()))
            .app_data(web::Data::new(credential.clone()))
            .wrap(Logger::default())
            // Rollout fix: asset URLs are unhashed (no build step), so a browser that
            // never revalidates keeps running the previous version. `no-cache` means
            // "always ask" — unchanged files still come back as an empty 304 because
            // actix-files sends ETag/Last-Modified. Without this header Chrome invents
            // its own freshness window from Last-Modified (10% of the file's age, so
            // days) and serves stale HTML/JS/CSS without ever hitting the server.
            // Guarded by tests/static_cache_test.rs.
            .wrap(DefaultHeaders::new().add(("Cache-Control", "no-cache")))
            .route("/", web::get().to(index))
            .route("/health", web::get().to(health))
            .service(fs::Files::new("/static", "./static"))
            .service(
                web::scope("/api/v1")
                    .wrap(middleware::from_fn(auth::require_auth))
                    .configure(handlers::meals::configure)
                    .configure(handlers::events::configure)
                    .configure(handlers::people::configure)
                    .configure(handlers::locations::configure)
                    .configure(handlers::restaurants::configure)
                    .configure(handlers::drinks::configure)
                    .configure(handlers::drink_options::configure)
                    .configure(handlers::recipes::configure)
                    .configure(handlers::products::configure)
                    .configure(handlers::activities::configure)
                    .configure(handlers::activity_types::configure)
                    .configure(handlers::daily_summary::configure)
                    .configure(handlers::day_notes::configure)
                    .configure(handlers::food_types::configure),
            )
    })
    .bind("0.0.0.0:8080")?
    .run()
    .await
}
