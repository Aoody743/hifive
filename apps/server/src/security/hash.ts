import crypto from 'node:crypto';

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hexDigest] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hexDigest, 'hex');
  if (derived.length !== target.length) return false;
  return crypto.timingSafeEqual(derived, target);
}

export function generateApiKey(): { rawKey: string; keyHash: string; keyPrefix: string } {
  const random = crypto.randomBytes(24).toString('hex');
  const rawKey = `sk-hfi-${random}`;
  const keyHash = sha256Hex(rawKey);
  const keyPrefix = `${rawKey.slice(0, 11)}...${rawKey.slice(-4)}`;
  return { rawKey, keyHash, keyPrefix };
}

export function generateOtpCode(): string {
  const num = crypto.randomInt(0, 1000000);
  return num.toString().padStart(6, '0');
}

export function generateTraceId(): string {
  return `trc_${crypto.randomBytes(8).toString('hex')}`;
}

export function generateRedemptionCode(): { rawCode: string; codeHash: string; codePrefix: string } {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  const rawCode = `HFI-${seg()}-${seg()}-${seg()}`;
  return {
    rawCode,
    codeHash: sha256Hex(rawCode),
    codePrefix: `${rawCode.slice(0, 9)}...${rawCode.slice(-4)}`,
  };
}
