// Segurança: regras de palavra-passe, verificação em dois passos (TOTP) e cópias de segurança.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

// ---------- palavras-passe ----------
const COMMON = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwertyuiop', '11111111',
  'palavrapasse', 'guitarra123', 'guitaracademy', 'carcavelos', 'benfica123', 'sporting123', 'portugal123', 'iloveyou',
]);
function passwordProblem(pw, { role = 'student', email = '', name = '' } = {}) {
  const min = role === 'admin' ? 12 : 10;
  if (pw.length < min) return `A palavra-passe deve ter pelo menos ${min} caracteres.`;
  if (pw.length > 200) return 'A palavra-passe é demasiado longa.';
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw)) return 'Essa palavra-passe é demasiado comum. Escolha outra.';
  const local = email.toLowerCase().split('@')[0];
  if (local.length >= 4 && low.includes(local)) return 'A palavra-passe não pode conter o seu email.';
  const first = name.toLowerCase().split(/\s+/)[0] || '';
  if (first.length >= 4 && low.includes(first)) return 'A palavra-passe não pode conter o seu nome.';
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (kinds < 2) return 'Misture pelo menos dois tipos: minúsculas, maiúsculas, números ou símbolos.';
  return null;
}
// palavra-passe temporária fácil de ditar (sem caracteres ambíguos)
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(14);
  let s = '';
  for (const b of bytes) s += abc[b % abc.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12) + crypto.randomInt(10);
}

// ---------- TOTP (RFC 6238), compatível com Google Authenticator, Microsoft Authenticator, Authy… ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0, val = 0, out = '';
  for (const byte of buf) {
    val = (val << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}
function base32Decode(str) {
  let bits = 0, val = 0; const out = [];
  for (const c of str.replace(/=+$/, '').toUpperCase()) {
    const i = B32.indexOf(c); if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}
const newTotpSecret = () => base32Encode(crypto.randomBytes(20));
function totpAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1e6).padStart(6, '0');
}
// devolve o passo aceite (para impedir reutilização) ou 0
function verifyTotp(secret, code, lastStep = 0) {
  code = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code) || !secret) return 0;
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now - 1, now + 1]) {
    if (step <= lastStep) continue;
    const a = Buffer.from(totpAt(secret, step)), b = Buffer.from(code);
    if (crypto.timingSafeEqual(a, b)) return step;
  }
  return 0;
}
const totpUri = (secret, email) =>
  `otpauth://totp/${encodeURIComponent('Guitar Academy:' + email)}?secret=${secret}&issuer=${encodeURIComponent('Guitar Academy')}&digits=6&period=30`;

// ---------- cópias de segurança ----------
function backupDb(db, dir, keep = 14) {
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 10);
  const file = path.join(dir, `academy-${stamp}.db`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); // cópia consistente, mesmo com o site a funcionar
  const all = fs.readdirSync(dir).filter((f) => /^academy-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) fs.unlinkSync(path.join(dir, old));
  return file;
}

module.exports = { passwordProblem, tempPassword, newTotpSecret, verifyTotp, totpUri, totpAt, backupDb };
