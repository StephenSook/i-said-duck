const LETTERS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

pub fn base64url(bytes: &[u8]) -> String {
    let mut out = String::new();
    for three in bytes.chunks(3) {
        let n = three.iter().fold(0u32, |n, &b| n << 8 | u32::from(b)) << (8 * (3 - three.len()));
        for i in 0..=three.len() {
            out.push(char::from(LETTERS[(n >> (18 - 6 * i) & 63) as usize]));
        }
    }
    out
}

/// Only the one right spelling is read. With two spellings of the same key, two seats could share it unseen.
pub fn from_base64url(text: &str) -> Option<Vec<u8>> {
    let (mut out, mut n, mut bits) = (vec![], 0u32, 0);
    for letter in text.bytes() {
        n = n << 6 | u32::try_from(LETTERS.iter().position(|&l| l == letter)?).ok()?;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((n >> bits & 255) as u8);
            n &= (1 << bits) - 1;
        }
    }
    (base64url(&out) == text).then_some(out)
}

/// A P-256 public key: 65 bytes, and the first is 4.
pub fn key(text: &str) -> Option<[u8; 65]> {
    from_base64url(text)?.try_into().ok().filter(|k: &[u8; 65]| k[0] == 4)
}
pub fn signature(text: &str) -> Option<[u8; 64]> {
    from_base64url(text)?.try_into().ok()
}
