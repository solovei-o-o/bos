//! One WebAssembly instance per request. No shared caches, session resumption,
//! custom roots, early data, dangerous verifier or API-key access on the relay.
use rustls::{pki_types::UnixTime, time_provider::TimeProvider, ClientConfig, ClientConnection, RootCertStore};
use std::cell::RefCell;
use std::io::{Cursor, Read, Write};
use std::sync::Arc;
use std::time::Duration;

#[derive(Debug)]
struct Clock(UnixTime);
impl TimeProvider for Clock {
    fn current_time(&self) -> Option<UnixTime> { Some(self.0) }
}

const CAP: usize = 32768;
struct State {
    conn: Option<ClientConnection>,
    buffer: [u8; CAP],
    sent: bool,
}
thread_local! {
    static SESSION: RefCell<State> = const { RefCell::new(State {
        conn: None, buffer: [0; CAP], sent: false
    }) };
}

#[no_mangle]
pub extern "C" fn area() -> *mut u8 {
    SESSION.with(|s| s.borrow_mut().buffer.as_mut_ptr())
}

fn start(seconds: u32, hostname: &'static str) -> i32 {
    if seconds < 1_700_000_000 { return -1; }
    let clock = Clock(UnixTime::since_unix_epoch(Duration::from_secs(seconds as u64)));
    let roots = RootCertStore::from_iter(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
    let Ok(builder) = ClientConfig::builder_with_details(
        Arc::new(rustls::crypto::ring::default_provider()), Arc::new(clock)
    ).with_safe_default_protocol_versions() else { return -1; };
    let config = builder.with_root_certificates(roots).with_no_client_auth();
    let Ok(conn) = ClientConnection::new(Arc::new(config), hostname.try_into().unwrap()) else { return -1; };
    SESSION.with(|s| {
        let mut state = s.borrow_mut();
        if state.conn.is_some() { return -1; }
        state.conn = Some(conn);
        0
    })
}

#[cfg(feature="affiliate")]
#[no_mangle]
pub extern "C" fn affiliate_begin(seconds: u32) -> i32 {
    let host = env!("BOS_AFFILIATE_TLS_HOST");
    if !host.ends_with(".dataconect.com") { return -1; }
    start(seconds, host)
}

#[cfg(not(feature="affiliate"))]
#[no_mangle]
pub extern "C" fn begin(seconds: u32) -> i32 { start(seconds, "flexcard.cards") }

#[cfg(feature="test-origin")]
#[no_mangle]
pub extern "C" fn invalid_origin(seconds: u32) -> i32 { start(seconds, "wrong.invalid") }

#[no_mangle]
pub extern "C" fn verified() -> i32 {
    SESSION.with(|s| match &s.borrow().conn {
        Some(c) if !c.is_handshaking() && c.peer_certificates().is_some() => 1,
        _ => 0
    })
}

#[no_mangle]
pub extern "C" fn receive(n: usize) -> i32 {
    if n == 0 || n > CAP { return -1; }
    SESSION.with(|s| {
        let State {conn, buffer, ..} = &mut *s.borrow_mut();
        let Some(c) = conn else { return -1; };
        let mut wire = Cursor::new(&buffer[..n]);
        while wire.position() < n as u64 {
            if !matches!(c.read_tls(&mut wire), Ok(x) if x > 0) || c.process_new_packets().is_err() {
                *conn = None;
                return -1;
            }
        }
        0
    })
}

#[no_mangle]
pub extern "C" fn send(n: usize) -> i32 {
    if n == 0 || n > 4096 || verified() != 1 { return -1; }
    SESSION.with(|s| {
        let State {conn, buffer, sent} = &mut *s.borrow_mut();
        let Some(c) = conn else { return -1; };
        if *sent { return -1; }
        *sent = true;
        let result = c.writer().write_all(&buffer[..n]);
        buffer[..n].fill(0);
        if result.is_ok() { 0 } else { -1 }
    })
}

#[no_mangle]
pub extern "C" fn outgoing() -> i32 {
    SESSION.with(|s| {
        let State {conn, buffer, ..} = &mut *s.borrow_mut();
        let Some(c) = conn else { return -1; };
        if !c.wants_write() { return 0; }
        c.write_tls(&mut &mut buffer[..]).map(|n| n as i32).unwrap_or(-1)
    })
}

#[no_mangle]
pub extern "C" fn incoming() -> i32 {
    SESSION.with(|s| {
        let State {conn, buffer, sent} = &mut *s.borrow_mut();
        let Some(c) = conn else { return -1; };
        if !*sent { return -1; }
        match c.reader().read(&mut buffer[..]) {
            Ok(n) => n as i32,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => 0,
            Err(_) => -1,
        }
    })
}
