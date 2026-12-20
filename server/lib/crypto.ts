import crypto from 'node:crypto';

function getEncryptionKey(): Buffer {
  const raw = process.env.ENCRYPTION_KEY || '7a3e9c1b5d8f02468ace13579bdf02468ace13579bdf02468ace13579bdf0246';
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) throw new Error('Invalid encrypted secret format');
  const [ivHex, tagHex, encHex] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}

export function maskSecret(secret: string): string {
  if (!secret || secret.length <= 4) return '••••••••••••';
  return '••••••••••••' + secret.slice(-4);
}

export function maskNic(nic: string): string {
  if (!nic) return '';
  if (nic.length <= 4) return '****';
  return nic.slice(0, nic.length - 4) + '****';
}

export function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function computeAuditHash(params: {
  prevHash: string;
  actorName: string;
  action: string;
  module: string;
  description: string;
  createdAtIso: string;
}): string {
  const canonical = `${params.prevHash}|${params.actorName}|${params.action}|${params.module}|${params.description}|${params.createdAtIso}`;
  return sha256(canonical);
}

export function validateSriLankanNic(nic: string): { valid: boolean; normalized: string; reason?: string } {
  const cleaned = nic.trim().toUpperCase();
  if (/^\d{9}[VX]$/.test(cleaned)) {
    return { valid: true, normalized: cleaned };
  }
  if (/^\d{12}$/.test(cleaned)) {
    return { valid: true, normalized: cleaned };
  }
  return {
    valid: false,
    normalized: cleaned,
    reason: 'NIC must be 9 digits followed by V/X (old format) or 12 digits (new format).',
  };
}
