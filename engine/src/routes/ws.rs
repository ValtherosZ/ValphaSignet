//! WebSocket market-data stream.
//!
//! The Go gateway opens ONE persistent WebSocket per frontend client
//! session. The engine is responsible for fan-in/fan-out: many subscribers
//! are multiplexed onto a single upstream provider connection, keyed by
//! symbol. (The shared broker itself is wired up in a later iteration;
//! this module establishes the per-connection pump.)

use actix_web::{get, web};
use actix_ws::{CloseCode, Message, Session};
use futures_util::StreamExt;

use crate::{domain::WsEvent, error::EngineError, state::SharedState};

#[get("/ws/market-data")]
pub async fn market_data(
    req: actix_web::HttpRequest,
    body: web::Payload,
    _state: web::Data<SharedState>,
) -> Result<actix_web::HttpResponse, EngineError> {
    let (response, mut session, mut msg_stream) =
        actix_ws::handle(&req, body).map_err(|e| {
            log::warn!("ws upgrade failed: {e}");
            EngineError::Internal
        })?;

    // Pump the connection on its own task so the handler returns immediately.
    actix_web::rt::spawn(async move {
        // Acknowledge the new subscriber.
        let _ = send_event(&mut session, WsEvent::Subscribed { symbols: vec![] }).await;

        while let Some(Ok(msg)) = msg_stream.next().await {
            match msg {
                Message::Text(text) => {
                    log::debug!("ws rx: {text}");
                    // TODO: parse WsCommand, register the subscriber's symbol
                    // interest in the shared upstream fan-out broker.
                }
                Message::Ping(p) => {
                    let _ = session.pong(&p).await;
                }
                Message::Close(reason) => {
                    log::debug!("ws close: {:?}", reason);
                    break;
                }
                // Binary unsupported; pong/continuation/nop ignored.
                _ => {}
            }
        }

        let _ = session
            .close(Some(actix_ws::CloseReason {
                code: CloseCode::Normal,
                description: Some("client disconnected".into()),
            }))
            .await;
    });

    Ok(response)
}

async fn send_event(session: &mut Session, event: WsEvent) -> Result<(), actix_ws::Closed> {
    let payload = serde_json::to_string(&event).unwrap_or_else(|_| "{}".into());
    session.text(payload).await
}
