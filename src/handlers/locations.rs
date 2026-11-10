use crate::models::location::Location;
use actix_web::{web, HttpResponse, Result};
use sqlx::PgPool;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(web::resource("/locations").route(web::get().to(get_locations)));
}

async fn get_locations(pool: web::Data<PgPool>) -> Result<HttpResponse> {
    match sqlx::query_as::<_, Location>("SELECT name FROM location ORDER BY name")
        .fetch_all(pool.get_ref())
        .await
    {
        Ok(locations) => Ok(HttpResponse::Ok().json(locations)),
        Err(e) => {
            log::error!("Failed to fetch locations: {}", e);
            Ok(HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to fetch locations"
            })))
        }
    }
}
