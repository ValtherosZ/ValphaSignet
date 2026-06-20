//! WebSocket market-data stream.
//!
//! The Go gateway opens ONE persistent WebSocket per frontend client
//! session. The engine is responsible for fan-in/fan-out: many subscribers
//! are multiplexed onto a single upstream provider connection, keyed by
//! symbol. (The shared broker itself is wired up in a later iteration;
//! this module establishes the per-connection pump.)

use axum::{
    extract::{
        ws::{CloseFrame, Message, WebSocket, WebSocketUpgrade},
        State,
    },
    response::Response,
};

use crate::{domain::WsEvent, state::SharedState};

/// Upgrade handler: hands the raw socket to `handle_socket`, which runs the
/// per-connection pump on its own task (axum spawns it automatically).
pub async fn market_data(ws: WebSocketUpgrade, _state: State<SharedState>) -> Response {
    ws.on_upgrade(handle_socket)
}

async fn handle_socket(mut socket: WebSocket) {
    // Acknowledge the new subscriber.
    let _ = send_event(&mut socket, WsEvent::Subscribed { symbols: vec![] }).await;

    while let Some(Ok(msg)) = socket.recv().await {
        match msg {
            Message::Text(text) => {
                tracing::debug!("ws rx: {text}");
                // TODO: parse WsCommand, register the subscriber's symbol
                // interest in the shared upstream fan-out broker.
            }
            Message::Ping(_) => {
                // No-op: tungstenite auto-responds to Ping with Pong (axum ws
                // docs). Sending an explicit Pong here would duplicate it.
            }
            Message::Close(reason) => {
                tracing::debug!("ws close: {:?}", reason);
                break;
            }
            // Binary unsupported; Pong/continuation ignored.
            _ => {}
        }
    }

    let _ = socket
        .send(Message::Close(Some(CloseFrame {
            code: 1000,
            reason: "client disconnected".into(),
        })))
        .await;
}

async fn send_event(socket: &mut WebSocket, event: WsEvent) -> Result<(), axum::Error> {
    let payload = serde_json::to_string(&event).unwrap_or_else(|_| "{}".into());
    socket.send(Message::Text(payload)).await
}
