#[cfg(test)]
mod tests {
    use actix_web::http::header::{AUTHORIZATION, WWW_AUTHENTICATE};
    use actix_web::{middleware, test, web, App, HttpResponse};
    use xnote::auth;

    async fn ping() -> HttpResponse {
        HttpResponse::Ok().body("pong")
    }

    /// Same shape as main.rs: the gate wraps the /api/v1 scope only, so /health
    /// stays reachable without a credential.
    macro_rules! gated_app {
        ($credential:expr) => {{
            test::init_service(
                App::new()
                    .app_data(web::Data::new($credential.to_string()))
                    .route("/health", web::get().to(ping))
                    .service(
                        web::scope("/api/v1")
                            .wrap(middleware::from_fn(auth::require_auth))
                            .route("/ping", web::get().to(ping))
                            .route("/ping", web::delete().to(ping)),
                    ),
            )
            .await
        }};
    }

    const RIGHT: &str = "Basic am9lbDpzZWNyZXQ="; // joel:secret

    #[actix_web::test]
    async fn no_credential_gets_401_plus_a_login_challenge() {
        let app = gated_app!("joel:secret");

        let resp = test::call_service(
            &app,
            test::TestRequest::get().uri("/api/v1/ping").to_request(),
        )
        .await;

        assert_eq!(resp.status(), 401);
        assert_eq!(
            resp.headers().get(WWW_AUTHENTICATE).unwrap(),
            "Basic realm=\"xnote\"",
            "without the challenge a browser cannot show its login dialog"
        );

        // A delete with no credentials used to wipe rows; it must not reach the handler.
        let resp = test::call_service(
            &app,
            test::TestRequest::delete().uri("/api/v1/ping").to_request(),
        )
        .await;
        assert_eq!(resp.status(), 401);
    }

    #[actix_web::test]
    async fn every_non_matching_credential_gets_401() {
        let app = gated_app!("joel:secret");

        // Right secret wrong user; right user wrong secret; right user and a
        // longer secret (so a prefix can never match); not base64; another
        // scheme; base64 without the "Basic " prefix.
        for header in [
            "Basic c29tZW9uZTpzZWNyZXQ=",
            "Basic am9lbDp3cm9uZw==",
            "Basic am9lbDpzZWNyZXQx",
            "Basic not-base64!",
            "Bearer am9lbDpzZWNyZXQ=",
            "am9lbDpzZWNyZXQ=",
            "",
        ] {
            let resp = test::call_service(
                &app,
                test::TestRequest::get()
                    .uri("/api/v1/ping")
                    .insert_header((AUTHORIZATION, header))
                    .to_request(),
            )
            .await;

            assert_eq!(resp.status(), 401, "{header:?} must not be accepted");
        }
    }

    #[actix_web::test]
    async fn the_configured_credential_reaches_the_handler() {
        let app = gated_app!("joel:secret");

        let resp = test::call_service(
            &app,
            test::TestRequest::get()
                .uri("/api/v1/ping")
                .insert_header((AUTHORIZATION, RIGHT))
                .to_request(),
        )
        .await;

        assert_eq!(resp.status(), 200);
        let body = test::read_body(resp).await;
        assert_eq!(&body[..], &b"pong"[..]);

        // And the delete route is reachable too: 200 from the stub handler,
        // not 405/401, so the gate does not shadow real requests.
        let resp = test::call_service(
            &app,
            test::TestRequest::delete()
                .uri("/api/v1/ping")
                .insert_header((AUTHORIZATION, RIGHT))
                .to_request(),
        )
        .await;
        assert_eq!(resp.status(), 200);
    }

    #[actix_web::test]
    async fn health_needs_no_credential() {
        let app = gated_app!("joel:secret");

        let resp = test::call_service(
            &app,
            test::TestRequest::get().uri("/health").to_request(),
        )
        .await;

        assert_eq!(resp.status(), 200);
    }

    #[actix_web::test]
    async fn api_is_open_when_no_credential_is_configured() {
        let app = gated_app!("");

        let resp = test::call_service(
            &app,
            test::TestRequest::get().uri("/api/v1/ping").to_request(),
        )
        .await;

        assert_eq!(resp.status(), 200, "XNOTE_AUTH unset keeps today's behaviour");
    }
}
