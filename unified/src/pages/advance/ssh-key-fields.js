export const durations = [3600, 86400, 604800, 2592000, 0];

const controls = /[\x00-\x1f\x7f-\x9f\u2028\u2029]/;
export const bytes = value => new TextEncoder().encode(value).length;
const addTypes = ['ssh-rsa', 'ecdsa-sha2-nistp256'];

export function validName(name) {
  return typeof name === 'string' && !!name.trim() && !controls.test(name) && bytes(name.trim()) <= 64;
}

// Match Suite ssh-keys.mjs prepareAdd: this checks SSH wire framing, not cryptographic validity.
function validBlob(type, blob) {
  const view = new DataView(Uint8Array.from(blob, c => c.charCodeAt(0)).buffer);
  let offset = 0;
  function field() {
    const size = view.getUint32(offset);
    offset += 4;
    if (!size || size > blob.length - offset) throw new RangeError();
    const value = blob.slice(offset, offset + size);
    offset += size;
    return value;
  }
  if (field() !== type) return false;
  const first = field(), second = field();
  if (offset !== blob.length) return false;
  if (type === 'ssh-rsa') return mpintBits(first) <= 64 && mpintBits(second) >= 1024;
  return first === 'nistp256' && second.length === 65 && second.charCodeAt(0) === 4;
}

// Positive SSH mpints have a sign byte only when their high bit is set.
function mpintBits(value) {
  const high = value.charCodeAt(0);
  if (high >= 128 || (high === 0 && !(value.charCodeAt(1) >= 128))) return NaN;
  const start = high === 0 ? 1 : 0;
  return 8 * (value.length - start - 1) + 32 - Math.clz32(value.charCodeAt(start));
}

export function publicKeyProblem(raw, name = '', duration = 0, now = 0) {
  if (typeof raw !== 'string') return 'ssh.keyRule';
  if (bytes(raw) > 8192) return 'ssh.keyLength';
  const text = raw.replace(/\r?\n$/, '').replace(/^[ \t]+|[ \t]+$/g, '');
  if (controls.test(text.replace(/\t/g, '')) || /-----BEGIN .*PRIVATE KEY-----/.test(text)) return 'ssh.keyRule';
  const [type, token] = text.split(/[ \t]+/, 2);
  if (!addTypes.includes(type) || !token) return 'ssh.keyRule';
  if (type.length + 1 + token.length >= 4096) return 'ssh.keyLength';
  try {
    const blob = atob(token);
    const canonical = btoa(blob);
    if (token !== canonical && token !== canonical.replace(/=+$/, '')) return 'ssh.keyBody';
    if (!validBlob(type, blob)) return 'ssh.keyBody';
    // The stored line drops the comment and includes the escaped name and expiry.
    const escaped = encodeURIComponent(name.trim()).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16));
    const expires = duration === 0 ? 0 : (now || 0) + duration;
    const line = type + ' ' + canonical + ' mercku:v1;expires=' + expires + ';name=' + escaped;
    return line.length > 4096 ? 'ssh.keyLength' : '';
  } catch {
    // atob rejects malformed text; DataView rejects incomplete SSH fields.
    return 'ssh.keyBody';
  }
}

// Only called for validated rows. Compare without comments or optional Base64 padding.
export function keyIdentity(value) {
  return value.trim().split(/[ \t]+/, 2).join(' ').replace(/=+$/, '');
}

// Suite measures normalized IPC params separately from the raw HTTP envelope.
export function normalizedBytes(input) {
  if (!input.add) return bytes(JSON.stringify(input));
  const add = input.add.map(entry => {
    const [type, body] = keyIdentity(entry.public_key).split(' ');
    return { ...entry, public_key: type + ' ' + body.padEnd(Math.ceil(body.length / 4) * 4, '=') };
  });
  return bytes(JSON.stringify({ ...input, add }));
}

export const fieldErrors = new Map([
  ['invalid-name', ['nameField', 'ssh.nameRule']],
  ['invalid-key', ['publicKeyField', 'ssh.keyRule']],
  ['unsupported-key', ['publicKeyField', 'ssh.keyRule']],
  ['line-limit', ['publicKeyField', 'ssh.keyLength']],
  ['duplicate-key', ['publicKeyField', 'ssh.duplicate']],
  ['conflicting-key', ['publicKeyField', 'ssh.conflictingKey']],
  ['invalid-duration', ['durationField', 'ssh.durationRule']],
]);
