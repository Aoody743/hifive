import crypto from 'node:crypto';
import { env } from '../config/env.js';

const KEY_VERSION = 1;

function deriveKey(): Buffer {
  const raw = env.MASTER_ENCRYPTION_KEY;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

/**
 * Envelope format: [version(1B) | iv(12B) | authTag(16B) | ciphertext]
 */
export function encryptSecret(plaintext: string): string {
  if (!plaintext) return '';
  return encryptBytes(Buffer.from(plaintext, 'utf8')).toString('base64');
}

export function encryptBytes(plaintext: Buffer, context?: string): Buffer {
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  if (context) cipher.setAAD(Buffer.from(context));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([KEY_VERSION]), iv, authTag, encrypted]);
}

export function decryptSecret(encoded: string): string {
  if (!encoded) return '';
  return decryptBytes(Buffer.from(encoded, 'base64')).toString('utf8');
}

export function decryptBytes(packet: Buffer, context?: string): Buffer {
  if (packet.length < 1 + 12 + 16) {
    throw new Error('Invalid encrypted secret envelope');
  }
  const version = packet.readUInt8(0);
  if (version !== KEY_VERSION) {
    throw new Error(`Unsupported encryption key version: ${version}`);
  }
  const iv = packet.subarray(1, 13);
  const authTag = packet.subarray(13, 29);
  const ciphertext = packet.subarray(29);
  const key = deriveKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  if (context) decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
