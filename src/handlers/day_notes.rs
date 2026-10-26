use crate::models::day_note::{DayNote, UpsertDayNote};
use actix_web::{web, HttpResponse, Result};
use chrono::NaiveDate;
use sqlx::PgPool;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(
        web::resource("/day-notes/{date}")
            .route(web::get().to(get_day_note))
            .route(web::put().to(upsert_day_note))
            .route(web::delete().to(delete_day_note)),
    );
}

async fn get_day_note(
    pool: web::Data<PgPool>,
    path: web::Path<NaiveDate>,
) -> Result<HttpResponse> {
    let date = path.into_inner();
    match sqlx::query_as::<_, DayNote>("SELECT date, note FROM day_note WHERE date = $1")
        .bind(date)
        .fetch_optional(pool.get_ref())
        .await
    {
        Ok(Some(day_note)) => Ok(HttpResponse::Ok().json(day_note)),
        Ok(None) => Ok(HttpResponse::NotFound().json(serde_json::json!({
            "error": "Day note not found"
        }))),
        Err(e) => {
            log::error!("Failed to fetch day note: {}", e);
            Ok(HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to fetch day note"
            })))
        }
    }
}

/// Create or update the note for a date. Returns the stored note.
async fn upsert_day_note(
    pool: web::Data<PgPool>,
    path: web::Path<NaiveDate>,
    body: web::Json<UpsertDayNote>,
) -> Result<HttpResponse> {
    let date = path.into_inner();
    let upsert = body.into_inner();
    let note = upsert.note.trim();
    if note.is_empty() {
        return Ok(HttpResponse::BadRequest().json(serde_json::json!({
            "error": "Note must not be empty"
        })));
    }

    match sqlx::query_as::<_, DayNote>(
        "INSERT INTO day_note (date, note) VALUES ($1, $2)
         ON CONFLICT (date) DO UPDATE SET note = EXCLUDED.note
         RETURNING date, note",
    )
    .bind(date)
    .bind(note)
    .fetch_one(pool.get_ref())
    .await
    {
        Ok(day_note) => Ok(HttpResponse::Ok().json(day_note)),
        Err(e) => {
            log::error!("Failed to save day note: {}", e);
            Ok(HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to save day note"
            })))
        }
    }
}

async fn delete_day_note(
    pool: web::Data<PgPool>,
    path: web::Path<NaiveDate>,
) -> Result<HttpResponse> {
    let date = path.into_inner();
    match sqlx::query("DELETE FROM day_note WHERE date = $1")
        .bind(date)
        .execute(pool.get_ref())
        .await
    {
        Ok(result) if result.rows_affected() > 0 => Ok(HttpResponse::Ok().json(
            serde_json::json!({ "message": "Day note deleted successfully" })
        )),
        Ok(_) => Ok(HttpResponse::NotFound().json(serde_json::json!({
            "error": "Day note not found"
        }))),
        Err(e) => {
            log::error!("Failed to delete day note: {}", e);
            Ok(HttpResponse::InternalServerError().json(serde_json::json!({
                "error": "Failed to delete day note"
            })))
        }
    }
}
