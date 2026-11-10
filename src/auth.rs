//! Optional HTTP Basic gate for `/api/v1`.
//!
//! The API has no login of its own: it used to be open to whoever could reach
//! port 8080, including `POST /meals/batch/delete`. Set `XNOTE_AUTH=user:password`
//! in the environment (or `.env`) to require that credential on every
//! `/api/v1` request. It stays off when the variable is unset or empty, so
//! local use and the existing tests are unaffected.
//!
//! A rejected request gets a 401 with `WWW-Authenticate`, so a browser shows its
//! own login dialog and replays the request with the credential — no frontend
//! change is needed.
//!
//! Basic re-sends the credential with every request. If the port is ever
//! reachable from outside your machine or VPN, put TLS in front of this; plain
//! HTTP + Basic can be read by anyone on the path.

use actix_web::body::MessageBody;
use actix_web::dev::{ServiceRequest, ServiceResponse};
use actix_web::http::header::{HeaderValue, AUTHORIZATION, WWW_AUTHENTICATE};
use actix_web::middleware::Next;
use actix_web::{web, Error, HttpResponse};
use base64::Engine as _;

const CHALLENGE: &str = "Basic realm=\"xnote\"";

/** Does an `Authorization: Basic <base64>` value decode to exactly `user:password`? */
pub fn credential_matches(expected: &str, header: Option<&str>) -> bool {
    let Some(given) = header
        .and_then(|value| value.strip_prefix("Basic "))
        .and_then(|encoded| base64::engine::general_purpose::STANDARD.decode(encoded).ok())
    else {
        return false;
    };

    given == expected.as_bytes()
}

/**
 * Middleware for the `/api/v1` scope. The state is `user:password`; empty
 * means the gate is open.
 */
pub async fn require_auth(
    expected: web::Data<String>,
    req: ServiceRequest,
    next: Next<impl MessageBody + 'static>,
) -> Result<ServiceResponse<impl MessageBody>, Error> {
    let given = req
        .headers()
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .map(str::to_owned);

    if expected.is_empty() || credential_matches(&expected, given.as_deref()) {
        return Ok(next.call(req).await?.map_into_left_body());
    }

    Ok(req
        .into_response(
            HttpResponse::Unauthorized()
                .insert_header((WWW_AUTHENTICATE, HeaderValue::from_static(CHALLENGE)))
                .finish(),
        )
        .map_into_right_body())
}
