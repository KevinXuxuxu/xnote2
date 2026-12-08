#[cfg(test)]
mod tests {
    use actix_files as fs;
    use actix_web::http::header::{CACHE_CONTROL, ETAG, IF_NONE_MATCH};
    use actix_web::{middleware, test, App};

    const CSS: &str = "/static/css/main.css";

    /// Same wiring as src/main.rs. Asset URLs never change between releases
    /// (no bundler, no hashes), so the freshness header is the only thing that
    /// makes a rollout visible in an already-open browser profile.
    macro_rules! cached_app {
        () => {{
            test::init_service(
                App::new()
                    .wrap(middleware::DefaultHeaders::new().add(("Cache-Control", "no-cache")))
                    .service(fs::Files::new("/static", "./static")),
            )
            .await
        }};
    }

    #[actix_web::test]
    async fn assets_are_not_fresh_without_asking_the_server() {
        let app = cached_app!();

        let resp = test::call_service(&app, test::TestRequest::get().uri(CSS).to_request()).await;

        assert_eq!(resp.status(), 200);
        assert_eq!(
            resp.headers().get(CACHE_CONTROL).unwrap(),
            "no-cache",
            "with no Cache-Control Chrome invents a freshness window from Last-Modified \
             and can reuse a weeks-old file without a single request"
        );

        // `no-cache` only stays cheap if there is something to revalidate with.
        assert!(
            resp.headers().get(ETAG).is_some(),
            "actix-files must keep sending ETag, or every load re-downloads the body"
        );
    }

    #[actix_web::test]
    async fn an_unchanged_asset_comes_back_as_an_empty_304() {
        let app = cached_app!();

        let first =
            test::call_service(&app, test::TestRequest::get().uri(CSS).to_request()).await;
        let etag = first.headers().get(ETAG).cloned().unwrap();

        let mut revalidate = test::TestRequest::get().uri(CSS).to_request();
        revalidate.headers_mut().insert(IF_NONE_MATCH, etag);
        let resp = test::call_service(&app, revalidate).await;

        assert_eq!(
            resp.status(),
            304,
            "revalidation still works, so the page reloads headers-only for unchanged files"
        );
        assert_eq!(resp.headers().get(CACHE_CONTROL).unwrap(), "no-cache");
    }
}
