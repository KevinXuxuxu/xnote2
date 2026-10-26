#[cfg(test)]
mod tests {
    use actix_web::{test, web, App};
    use serial_test::serial;
    use sqlx::PgPool;
    use xnote::handlers::daily_summary;
    use xnote::handlers::day_notes;
    use xnote::models::day_note::DayNote;

    struct TestContext {
        pool: PgPool,
    }

    async fn setup_test_context() -> TestContext {
        let database_url = {
            dotenv::dotenv().ok();
            let database_url = std::env::var("DATABASE_URL")
                .expect("DATABASE_URL must be set");
            let last_slash =
                database_url.rfind('/').expect("DATABASE_URL must be a valid connection string");
            format!("{}/xnote_test", &database_url[..last_slash])
        };

        let pool = PgPool::connect(&database_url)
            .await
            .expect("Failed to connect to test database");

        // Drop leftover state from previous runs; init.sql inserts are not idempotent
        cleanup_database(&pool).await;
        create_schema(&pool).await;

        TestContext { pool }
    }

    async fn create_schema(pool: &PgPool) {
        let schema_sql = include_str!("../init.sql");
        sqlx::raw_sql(schema_sql)
            .execute(pool)
            .await
            .expect("Failed to create schema");
    }

    async fn cleanup_database(pool: &PgPool) {
        let tables = vec![
            "day_note",
            "drink_people",
            "drink",
            "drink_option",
            "event_people",
            "event",
            "activity",
            "activity_type",
            "meal_people",
            "meal_restaurant",
            "meal_product",
            "meal_recipe",
            "meal",
            "meal_time",
            "meal_type",
            "people",
            "restaurant",
            "product",
            "recipe",
            "location",
            "food_type",
        ];

        for table in tables {
            let query = format!("DROP TABLE IF EXISTS {} CASCADE", table);
            sqlx::query(&query)
                .execute(pool)
                .await
                .expect(&format!("Failed to drop table {}", table));
        }
    }

    async fn teardown_test_context(ctx: TestContext) {
        cleanup_database(&ctx.pool).await;
        ctx.pool.close().await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_create_and_get_day_note() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-26")
            .set_json(&serde_json::json!({ "note": "Ran 5km, tried a new ramen place" }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let body = test::read_body(resp).await;
        let created: DayNote = serde_json::from_slice(&body).expect("Failed to deserialize day note");
        assert_eq!(created.date, chrono::NaiveDate::from_ymd_opt(2026, 10, 26).unwrap());
        assert_eq!(created.note, "Ran 5km, tried a new ramen place");

        let req = test::TestRequest::get()
            .uri("/day-notes/2026-10-26")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let body = test::read_body(resp).await;
        let fetched: DayNote = serde_json::from_slice(&body).expect("Failed to deserialize day note");
        assert_eq!(fetched.date, chrono::NaiveDate::from_ymd_opt(2026, 10, 26).unwrap());
        assert_eq!(fetched.note, "Ran 5km, tried a new ramen place");

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_update_day_note() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-26")
            .set_json(&serde_json::json!({ "note": "first version" }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-26")
            .set_json(&serde_json::json!({ "note": "  second version  " }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let body = test::read_body(resp).await;
        let updated: DayNote = serde_json::from_slice(&body).expect("Failed to deserialize day note");
        assert_eq!(updated.note, "second version"); // trimmed on save

        let req = test::TestRequest::get()
            .uri("/day-notes/2026-10-26")
            .to_request();
        let resp = test::call_service(&app, req).await;
        let body = test::read_body(resp).await;
        let fetched: DayNote = serde_json::from_slice(&body).expect("Failed to deserialize day note");
        assert_eq!(fetched.note, "second version");

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_get_day_note_not_found() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::get()
            .uri("/day-notes/2026-01-01")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 404);

        let body = test::read_body(resp).await;
        let error_response: serde_json::Value =
            serde_json::from_slice(&body).expect("Failed to deserialize error response");
        assert_eq!(error_response["error"], "Day note not found");

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_empty_note_rejected() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-26")
            .set_json(&serde_json::json!({ "note": "   " }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 400);

        let body = test::read_body(resp).await;
        let error_response: serde_json::Value =
            serde_json::from_slice(&body).expect("Failed to deserialize error response");
        assert_eq!(error_response["error"], "Note must not be empty");

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_delete_day_note() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-26")
            .set_json(&serde_json::json!({ "note": "to be deleted" }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let req = test::TestRequest::delete()
            .uri("/day-notes/2026-10-26")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let body = test::read_body(resp).await;
        let response: serde_json::Value =
            serde_json::from_slice(&body).expect("Failed to deserialize response");
        assert_eq!(response["message"], "Day note deleted successfully");

        // Gone after delete
        let req = test::TestRequest::get()
            .uri("/day-notes/2026-10-26")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 404);

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_delete_day_note_not_found() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::delete()
            .uri("/day-notes/2026-01-01")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 404);

        let body = test::read_body(resp).await;
        let error_response: serde_json::Value =
            serde_json::from_slice(&body).expect("Failed to deserialize error response");
        assert_eq!(error_response["error"], "Day note not found");

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    /// An unparseable date in the path is rejected by actix's `Path<NaiveDate>`
    /// extractor (surfaced as 404, same as a missing note) rather than hitting
    /// the handler.
    async fn test_invalid_date_rejected() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        for method in [
            test::TestRequest::get(),
            test::TestRequest::put(),
            test::TestRequest::delete(),
        ] {
            let req = method
                .uri("/day-notes/not-a-date")
                .set_json(&serde_json::json!({ "note": "x" }))
                .to_request();
            let resp = test::call_service(&app, req).await;
            assert_eq!(resp.status(), 404);
        }

        teardown_test_context(ctx).await;
    }

    #[actix_web::test]
    #[serial]
    async fn test_daily_summary_includes_note() {
        let ctx = setup_test_context().await;

        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(ctx.pool.clone()))
                .configure(day_notes::configure)
                .configure(daily_summary::configure),
        )
        .await;

        let req = test::TestRequest::put()
            .uri("/day-notes/2026-10-20")
            .set_json(&serde_json::json!({ "note": "Summary note" }))
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let req = test::TestRequest::get()
            .uri("/daily-summary?start_date=2026-10-19&end_date=2026-10-21")
            .to_request();
        let resp = test::call_service(&app, req).await;
        assert_eq!(resp.status(), 200);

        let body = test::read_body(resp).await;
        let summaries: Vec<xnote::models::daily_summary::DailySummary> =
            serde_json::from_slice(&body).expect("Failed to deserialize daily summaries");

        assert_eq!(summaries.len(), 3);

        let by_date = |date: chrono::NaiveDate| -> &xnote::models::daily_summary::DailySummary {
            summaries
                .iter()
                .find(|s| s.date == date)
                .unwrap_or_else(|| panic!("missing summary for {}", date))
        };

        assert_eq!(
            by_date(chrono::NaiveDate::from_ymd_opt(2026, 10, 20).unwrap()).note,
            Some("Summary note".to_string())
        );
        assert_eq!(
            by_date(chrono::NaiveDate::from_ymd_opt(2026, 10, 19).unwrap()).note,
            None
        );
        assert_eq!(
            by_date(chrono::NaiveDate::from_ymd_opt(2026, 10, 21).unwrap()).note,
            None
        );

        teardown_test_context(ctx).await;
    }
}