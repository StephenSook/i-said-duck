use crate::DuckError;
use nearby::{Tools, base64url};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Instant;

/// The phone's own system could not do it.
#[derive(Debug, Clone, uniffi::Error)]
pub enum ToolError {
    Failed { why: String },
}
impl std::fmt::Display for ToolError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        let Self::Failed { why } = self;
        f.write_str(why)
    }
}
impl std::error::Error for ToolError {}
impl From<uniffi::UnexpectedUniFFICallbackError> for ToolError {
    fn from(e: uniffi::UnexpectedUniFFICallbackError) -> Self {
        Self::Failed { why: e.reason }
    }
}

/// The phone's own hashing, checking and random bytes. SystemTools.swift and SystemTools.kt are the only two we ship.
/// The core calls these. An app never has to.
#[uniffi::export(foreign)]
pub trait DeviceTools: Send + Sync {
    /// A new P-256 key pair in memory, for the coach's device. The bridge asks once for each room.
    fn new_key(&self) -> Result<Arc<dyn RoomKey>, ToolError>;
    /// A new P-256 key pair in the phone's own key store, for a player's phone. It takes the place of one with the same name, so the bridge
    /// first looks with `kept_key`, and never asks for one that is there.
    fn new_kept_key(&self, name: String) -> Result<Arc<dyn RoomKey>, ToolError>;
    /// The key pair with this name, also after the app was closed. Nothing if there is none.
    fn kept_key(&self, name: String) -> Result<Option<Arc<dyn RoomKey>>, ToolError>;
    /// Not an error if there is none.
    fn forget_key(&self, name: String) -> Result<(), ToolError>;
    fn sha256(&self, bytes: Vec<u8>) -> Result<Vec<u8>, ToolError>;
    /// ECDSA P-256 over SHA-256. `key` is 65 raw bytes and `signature` is 64, r then s.
    /// False for a bad signature and for a key that is not on the curve. Never an error, or a stranger could stop the room.
    fn verify(&self, key: Vec<u8>, bytes: Vec<u8>, signature: Vec<u8>) -> Result<bool, ToolError>;
    fn random(&self, count: i32) -> Result<Vec<u8>, ToolError>;
}

/// One room's key pair. The private half never leaves the phone's own system tools.
#[uniffi::export(foreign)]
pub trait RoomKey: Send + Sync {
    /// 65 raw bytes, and the first is 4.
    fn public_key(&self) -> Result<Vec<u8>, ToolError>;
    /// ECDSA P-256 over SHA-256, as 64 raw bytes, r then s.
    fn sign(&self, bytes: Vec<u8>) -> Result<Vec<u8>, ToolError>;
}

/// Where the app keeps the one text a player's phone needs to come back. The app writes this.
/// The text holds the arrow and its secret, so only this app may read it, and it may not go into a backup.
/// The room waits for each call, so do not call the room from here.
#[uniffi::export(foreign)]
pub trait RoomStore: Send + Sync {
    /// Put this in the place of the last one, whole or not at all. Come back only when it is safely stored: right after this the
    /// phone sends what it signed. If it cannot be stored, fail, and nothing is sent.
    fn save(&self, state: String) -> Result<(), ToolError>;
    /// The room ended. Not an error if there is nothing.
    fn clear(&self) -> Result<(), ToolError>;
}

/// What the core gets: the phone's tools with this room's key, and a clock nobody can set.
/// The core cannot be told that a tool failed, so that is kept here, and `check` stops everything before it is sent.
#[derive(Clone)]
pub struct Bound(Arc<Inner>);
struct Inner {
    tools: Arc<dyn DeviceTools>,
    key: Arc<dyn RoomKey>,
    failed: Mutex<Option<String>>,
}

impl Bound {
    /// Makes the room's key. Also gives its public half, for the core only.
    pub fn new(tools: Arc<dyn DeviceTools>) -> Result<(Self, [u8; 65]), DuckError> {
        let key = tools.new_key().map_err(stop)?;
        Self::with(tools, key)
    }
    pub fn with(tools: Arc<dyn DeviceTools>, key: Arc<dyn RoomKey>) -> Result<(Self, [u8; 65]), DuckError> {
        let public = sized(key.public_key())?;
        Ok((Self(Arc::new(Inner { tools, key, failed: Mutex::new(None) })), public))
    }
    /// 32 new random bytes in base64url, the way the core wants every secret.
    pub fn secret(&self) -> Result<String, DuckError> {
        sized::<32>(self.0.tools.random(32)).map(|bytes| base64url(&bytes))
    }
    /// The room stays closed after one failure: what the core knows may be wrong from there on.
    pub fn check(&self) -> Result<(), DuckError> {
        match &*self.0.failed.lock().unwrap_or_else(PoisonError::into_inner) {
            Some(why) => Err(DuckError::ToolsFailed { why: why.clone() }),
            None => Ok(()),
        }
    }
    fn or_stop<const N: usize>(&self, got: Result<Vec<u8>, ToolError>) -> [u8; N] {
        sized(got).unwrap_or_else(|e| {
            let DuckError::ToolsFailed { why } = e else { unreachable!("sized gives no other") };
            self.0.failed.lock().unwrap_or_else(PoisonError::into_inner).get_or_insert(why);
            [0; N]
        })
    }
}
pub fn stop(e: ToolError) -> DuckError {
    DuckError::ToolsFailed { why: e.to_string() }
}
pub fn sized<const N: usize>(got: Result<Vec<u8>, ToolError>) -> Result<[u8; N], DuckError> {
    let bytes = got.map_err(stop)?;
    let length = bytes.len();
    bytes.try_into().map_err(|_| DuckError::ToolsFailed { why: format!("{length} bytes came back instead of {N}") })
}

impl Tools for Bound {
    fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        self.or_stop(self.0.tools.sha256(bytes.to_vec()))
    }
    fn sign(&self, bytes: &[u8]) -> [u8; 64] {
        self.or_stop(self.0.key.sign(bytes.to_vec()))
    }
    fn verify(&self, key: &[u8; 65], bytes: &[u8], signature: &[u8; 64]) -> bool {
        self.0.tools.verify(key.to_vec(), bytes.to_vec(), signature.to_vec()).unwrap_or(false)
    }
}

/// Milliseconds since the room was made. It only goes forward. It may stand still while the phone sleeps, and then a wait is longer, never shorter.
pub type Clock = Box<dyn Fn() -> u64 + Send>;
pub fn clock() -> Clock {
    let start = Instant::now();
    Box::new(move || u64::try_from(start.elapsed().as_millis()).unwrap_or(u64::MAX))
}
