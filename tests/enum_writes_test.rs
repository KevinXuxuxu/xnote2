#[cfg(test)]
mod tests {
    use actix_web::{test, web, App};
    use serial_test::serial;
    use sqlx::PgPool;
    use xnote::handlers::{food_types, locations};

    /// The scratch `xnote_test` database, rebuilt from init.sql.
    ///
    /// The seed INSERTs in init.sql are not idempotent (no ON CONFLICT), so the
    /// tables are dropped first — same reset as the other test files.
    async fn test_pool() -> PgPool {
        dotenv::dotenv().ok();
        let database_url = std::env::var("DATABASE_URL").expect("DATABASE_URL must be set");
        let last_slash = database_url
            .rfind('/')
            .expect("DATABASE_URL must be a valid connection string");
        let database_url = format!("{}/xnote_test", &database_url[..last_slash]);
        let pool = PgPool::connect(&database_url)
            .await
            .expect("Failed to connect to test database");

        let tables = vec![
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
            sqlx::raw_sql(&query)
                .execute(&pool)
                .await
                .expect(&format!("Failed to drop table {}", table));
        }

        sqlx::raw_sql(include_str!("../init.sql"))
            .execute(&pool)
            .await
            .expect("Failed to create schema");

        pool
    }

    /// `/locations` and `/food-types` used to answer POST/DELETE with a
    /// `200/201 {"message": "... TODO: implement"}` body: the caller was told
    /// the write worked and nothing had been written. Both resources are read-only
    /// now, so a write cannot even reach a handler.
    #[actix_web::test]
    #[serial]
    async fn enum_writes_are_not_faked() {
        let pool = test_pool().await;
        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(pool))
                .configure(locations::configure)
                .configure(food_types::configure),
        )
        .await;

        for (method, uri) in [
            (actix_web::http::Method::POST, "/locations"),
            (actix_web::http::Method::POST, "/food-types"),
            (actix_web::http::Method::DELETE, "/locations/Bellevue"),
            (actix_web::http::Method::DELETE, "/food-types/pizza"),
        ] {
            let resp = test::call_service(
                &app,
                test::TestRequest::default()
                    .method(method.clone())
                    .uri(uri)
                    .to_request(),
            )
            .await;

            assert!(
                resp.status() == 404 || resp.status() == 405,
                "{method} {uri} answered {} — a write route that fakes success is worse than no route",
                resp.status()
            );
        }
    }

    /// The GETs those stubs sat next to are the reason the tables exist: the
    /// restaurant form builds its Location and Food Type dropdowns from them.
    #[actix_web::test]
    #[serial]
    async fn enum_reads_still_work() {
        let pool = test_pool().await;
        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(pool))
                .configure(locations::configure)
                .configure(food_types::configure),
        )
        .await;

        let resp = test::call_service(
            &app,
            test::TestRequest::get().uri("/locations").to_request(),
        )
        .await;
        assert!(resp.status().is_success());
        let body = String::from_utf8(test::read_body(resp).await.to_vec()).unwrap();
        assert!(body.contains("SLU"), "unexpected body: {}", body);
        assert!(body.contains("Bellevue"), "unexpected body: {}", body);

        let resp = test::call_service(
            &app,
            test::TestRequest::get().uri("/food-types").to_request(),
        )
        .await;
        assert!(resp.status().is_success());
        let body = String::from_utf8(test::read_body(resp).await.to_vec()).unwrap();
        assert!(body.contains("pizza"), "unexpected body: {}", body);
    }
}
