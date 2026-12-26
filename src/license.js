const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/* BEGIN_LICENSE_PUBLIC_KEY */
const LICENSE_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEARTpkjCixqE4BkwahJo8YVI6ifazTwSkDqgbt+xf8a90=
-----END PUBLIC KEY-----`;
/* END_LICENSE_PUBLIC_KEY */

const ROLE_DEFS = {
  OWN: { code: 'OWN', key: 'owner', label: 'Owner / Creator', emoji: '👑' },
  TCH: { code: 'TCH', key: 'teacher', label: 'Teacher / Lecturer', emoji: '🎓' },
  STU: { code: 'STU', key: 'student', label: 'BSMA Student', emoji: '⚓' },
};

const PLAN_DEFS = {
  L: { code: 'L', label: 'Lifetime', durationDays: null },
  '2': { code: '2', label: '2-Year', durationDays: 730 },
  Y: { code: 'Y', label: '1-Year', durationDays: 365 },
  S: { code: 'S', label: 'Semester', durationDays: 150 },
  M: { code: 'M', label: '30-Day', durationDays: 30 },
};

let cachedPubKey = null;
function getPublicKeyObject() {
  if (!cachedPubKey) {
    cachedPubKey = crypto.createPublicKey(LICENSE_PUBLIC_KEY_PEM);
  }
  return cachedPubKey;
}

/** Encode arbitrary bytes into canonical uppercase Base32 (MSB-first). */
function encodeBase32(buf) {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

/** Decode canonical Base32 back to exact expectedBytes, rejecting invalid chars/padding. */
function decodeBase32(str, expectedBytes = 64) {
  const s = String(str || '').toUpperCase();
  const expectedLen = Math.ceil((expectedBytes * 8) / 5);
  if (s.length !== expectedLen) return null;

  let bits = 0;
  let value = 0;
  const out = Buffer.alloc(expectedBytes);
  let idx = 0;
  for (let i = 0; i < s.length; i += 1) {
    const v = ALPHABET.indexOf(s[i]);
    if (v === -1) return null;
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out[idx++] = (value >>> (bits - 8)) & 255;
      bits -= 8;
      value &= (1 << bits) - 1;
    }
  }
  if (idx !== expectedBytes || value !== 0) return null;
  return out;
}

/** Parse BSMA-<ROLE3><PLAN1>-<ID6>-<SIG103> (total 117 alphanumeric chars). */
function normalizeKeyInput(rawKey) {
  const cleaned = String(rawKey || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!cleaned.startsWith('BSMA') || cleaned.length !== 117) {
    return null;
  }
  const role3 = cleaned.slice(4, 7);
  const plan1 = cleaned.slice(7, 8);
  const id6 = cleaned.slice(8, 14);
  const sig103 = cleaned.slice(14, 117);
  return {
    formatted: `BSMA-${role3}${plan1}-${id6}-${sig103}`,
    role3,
    plan1,
    id6,
    sig103,
    payload: `BSMA-LIC-V2:${role3}${plan1}:${id6}`,
  };
}

/** Verify an Ed25519-signed BSMA license key against the embedded public key. */
function verifyLicenseKey(rawKey) {
  const parsed = normalizeKeyInput(rawKey);
  if (!parsed) {
    return {
      valid: false,
      error: 'Invalid license key format. Expected BSMA-<ROLE><PLAN>-<ID6>-<SIGNATURE>.',
    };
  }

  for (const ch of parsed.id6 + parsed.sig103) {
    if (!ALPHABET.includes(ch)) {
      return { valid: false, error: 'License key contains invalid characters.' };
    }
  }

  const roleDef = ROLE_DEFS[parsed.role3];
  if (!roleDef) {
    return { valid: false, error: 'Unknown license role code.' };
  }

  const planDef = PLAN_DEFS[parsed.plan1];
  if (!planDef) {
    return { valid: false, error: 'Unknown license plan code.' };
  }

  const sigBuf = decodeBase32(parsed.sig103, 64);
  if (!sigBuf) {
    return { valid: false, error: 'Malformed license signature block.' };
  }

  let verified = false;
  try {
    verified = crypto.verify(
      null,
      Buffer.from(parsed.payload, 'utf8'),
      getPublicKeyObject(),
      sigBuf
    );
  } catch {
    verified = false;
  }

  if (!verified) {
    return { valid: false, error: 'Invalid license signature. Please check the key and try again.' };
  }

  return {
    valid: true,
    normalizedKey: parsed.formatted,
    role: roleDef.key,
    roleCode: parsed.role3,
    roleLabel: roleDef.label,
    roleEmoji: roleDef.emoji,
    plan: planDef.code,
    planLabel: planDef.label,
    durationDays: planDef.durationDays,
    serial: parsed.id6,
  };
}

function maskLicenseKey(key) {
  const parsed = normalizeKeyInput(key);
  if (!parsed) return null;
  return `BSMA-${parsed.role3}${parsed.plan1}-${parsed.id6}-••••-${parsed.sig103.slice(-6)}`;
}

class LicenseService {
  constructor(userDataDir, safeStorage) {
    this.userDataDir = userDataDir;
    this.safeStorage = safeStorage;
    this.stateFile = path.join(userDataDir, 'license-state.json');
  }

  getDeviceHint() {
    const raw = `${os.hostname()}|${os.platform()}|${this.userDataDir}`;
    const digest = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 6).toUpperCase();
    return `WIN-${digest}`;
  }

  encryptText(text) {
    if (!text || !this.safeStorage?.isEncryptionAvailable()) return null;
    try {
      return this.safeStorage.encryptString(String(text)).toString('base64');
    } catch {
      return null;
    }
  }

  decryptText(b64) {
    if (!b64 || !this.safeStorage?.isEncryptionAvailable()) return null;
    try {
      return this.safeStorage.decryptString(Buffer.from(b64, 'base64'));
    } catch {
      return null;
    }
  }

  loadState() {
    try {
      if (fs.existsSync(this.stateFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read license state:', err);
    }
    return {};
  }

  saveState(next) {
    try {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      const data = JSON.stringify(next || {});
      const tmp = `${this.stateFile}.tmp`;
      try {
        fs.writeFileSync(tmp, data, 'utf8');
        fs.renameSync(tmp, this.stateFile);
      } catch {
        fs.writeFileSync(this.stateFile, data, 'utf8');
      }
    } catch (err) {
      console.error('Failed to write license state:', err);
    }
  }

  getStatus() {
    const st = this.loadState();
    const deviceHint = this.getDeviceHint();
    const nowMs = Date.now();

    const recoveredKey = st.activatedKeyEncrypted
      ? this.decryptText(st.activatedKeyEncrypted)
      : (st.activatedKeyPlain || null);

    if (recoveredKey) {
      const check = verifyLicenseKey(recoveredKey);
      if (check.valid) {
        const activatedMs = st.activatedAt ? new Date(st.activatedAt).getTime() : NaN;
        const bogusFuture = Number.isFinite(activatedMs) && activatedMs > nowMs + 86400000;

        let expiresAt = null;
        let expired = bogusFuture;
        if (check.durationDays !== null) {
          if (!Number.isFinite(activatedMs)) {
            expired = true;
          } else {
            const expMs = activatedMs + check.durationDays * 24 * 60 * 60 * 1000;
            expiresAt = new Date(expMs).toISOString();
            if (nowMs > expMs) expired = true;
          }
        }

        if (!expired) {
          return {
            status: 'licensed',
            allowed: true,
            role: check.role,
            roleCode: check.roleCode,
            roleLabel: check.roleLabel,
            roleEmoji: check.roleEmoji,
            plan: check.plan,
            planLabel: check.planLabel,
            serial: check.serial,
            maskedKey: maskLicenseKey(check.normalizedKey),
            activatedAt: st.activatedAt || null,
            expiresAt,
            deviceHint,
          };
        }
      }
    }

    return {
      status: 'unlicensed',
      allowed: false,
      role: null,
      roleCode: null,
      roleLabel: '',
      roleEmoji: '🔒',
      plan: 'NONE',
      planLabel: 'Activation Required',
      serial: null,
      maskedKey: null,
      activatedAt: null,
      expiresAt: null,
      deviceHint,
    };
  }

  activateKey(rawKey) {
    const check = verifyLicenseKey(rawKey);
    if (!check.valid) {
      return { ok: false, error: check.error, status: this.getStatus() };
    }

    const now = new Date();
    const expiresAt = check.durationDays !== null
      ? new Date(now.getTime() + check.durationDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

    const encrypted = this.encryptText(check.normalizedKey);
    const next = {
      activatedKeyEncrypted: encrypted || null,
      activatedKeyPlain: encrypted ? undefined : check.normalizedKey,
      maskedKey: maskLicenseKey(check.normalizedKey),
      role: check.role,
      roleCode: check.roleCode,
      plan: check.plan,
      serial: check.serial,
      activatedAt: now.toISOString(),
      expiresAt,
    };
    this.saveState(next);

    return {
      ok: true,
      status: this.getStatus(),
    };
  }

  deactivateKey() {
    this.saveState({});
    return { ok: true, status: this.getStatus() };
  }
}

module.exports = {
  ALPHABET,
  ROLE_DEFS,
  PLAN_DEFS,
  encodeBase32,
  decodeBase32,
  normalizeKeyInput,
  verifyLicenseKey,
  maskLicenseKey,
  LicenseService,
};
