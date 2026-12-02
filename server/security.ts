import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { UserRole } from '../src/types/index.ts';
import { db } from './db.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : EPHEMERAL_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export interface TokenPayload {
  sub: string;
  email: string;
  role: UserRole;
  exp: number;
}

export function signAuthToken(payload: Omit<TokenPayload, 'exp'>, ttlSeconds = 60 * 60 * 12): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAuthToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    if (!encoded || !sig) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSessionSecret())
      .update(encoded)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function sanitizeText(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<[^>]*>?/gm, '')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length <= 180 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function detectMaliciousInput(value: unknown): { flagged: boolean; reason: string } {
  if (value === null || value === undefined) return { flagged: false, reason: '' };
  if (typeof value === 'object') {
    const str = JSON.stringify(value);
    if (/\$gt|\$ne|\$where|\$regex|\$in/i.test(str)) {
      return { flagged: true, reason: 'Blocked NoSQL operator injection payload' };
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        const res = detectMaliciousInput(item);
        if (res.flagged) return res;
      }
    } else {
      for (const v of Object.values(value as Record<string, unknown>)) {
        const res = detectMaliciousInput(v);
        if (res.flagged) return res;
      }
    }
    return { flagged: false, reason: '' };
  }
  if (typeof value !== 'string') return { flagged: false, reason: '' };
  if (/<script\b|javascript:|onerror\s*=|onload\s*=/i.test(value)) {
    return { flagged: true, reason: 'Blocked potential XSS payload' };
  }
  if (/(\bUNION\s+SELECT\b|\bDROP\s+TABLE\b|;\s*DELETE\s+FROM\b|'\s*OR\s*'1'\s*=\s*'1)/i.test(value)) {
    return { flagged: true, reason: 'Blocked potential SQL injection payload' };
  }
  return { flagged: false, reason: '' };
}

export function createSecurityAlert(params: {
  type: string;
  severity: 'warn' | 'critical';
  actorEmail?: string | null;
  ipAddress?: string;
  message: string;
}) {
  try {
    db.prepare(
      `INSERT INTO security_alerts (id, type, severity, actor_email, ip_address, message, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      `alt_${crypto.randomUUID().slice(0, 10)}`,
      sanitizeText(params.type, 60),
      params.severity,
      params.actorEmail ?? null,
      sanitizeText(params.ipAddress ?? '127.0.0.1', 64),
      sanitizeText(params.message, 300),
      new Date().toISOString()
    );
  } catch (err) {
    console.error('Security alert insert failed:', err);
  }
}

export function recordFailedLoginAttempt(email: string, ipAddress?: string): { locked: boolean; attempts: number } {
  const row = db
    .prepare('SELECT id, failed_login_count FROM users WHERE email = ?')
    .get(email) as { id: string; failed_login_count: number } | undefined;
  if (!row) return { locked: false, attempts: 1 };

  const nextCount = Number(row.failed_login_count || 0) + 1;
  if (nextCount >= 5) {
    const lockedUntil = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?').run(nextCount, lockedUntil, row.id);
    createSecurityAlert({
      type: 'BRUTE_FORCE_LOCKOUT',
      severity: 'critical',
      actorEmail: email,
      ipAddress,
      message: `Account temporarily locked for 2 minutes after ${nextCount} consecutive failed sign-in attempts.`,
    });
    return { locked: true, attempts: nextCount };
  }
  db.prepare('UPDATE users SET failed_login_count = ? WHERE id = ?').run(nextCount, row.id);
  if (nextCount >= 3) {
    createSecurityAlert({
      type: 'SUSPICIOUS_LOGIN_PATTERN',
      severity: 'warn',
      actorEmail: email,
      ipAddress,
      message: `${nextCount} consecutive failed sign-in attempts observed.`,
    });
  }
  return { locked: false, attempts: nextCount };
}

export function clearFailedLoginAttempts(userId: string) {
  db.prepare('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?').run(userId);
}

export function logAuditEvent(params: {
  userId?: string | null;
  userEmail?: string | null;
  action: string;
  resource: string;
  severity?: 'info' | 'warn' | 'critical';
  ipAddress?: string;
  details?: string;
}) {
  try {
    const id = `aud_${crypto.randomUUID().slice(0, 12)}`;
    db.prepare(
      `INSERT INTO audit_logs (id, user_id, user_email, action, resource, severity, ip_address, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      params.userId ?? null,
      params.userEmail ?? null,
      sanitizeText(params.action, 80),
      sanitizeText(params.resource, 120),
      params.severity ?? 'info',
      sanitizeText(params.ipAddress ?? '127.0.0.1', 64),
      sanitizeText(params.details ?? '', 400),
      new Date().toISOString()
    );
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

export function attachOptionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const payload = verifyAuthToken(token);
    if (payload) {
      const dbUser = db
        .prepare('SELECT id, email, role FROM users WHERE id = ?')
        .get(payload.sub) as { id: string; email: string; role: UserRole } | undefined;
      if (dbUser) {
        req.user = dbUser;
      }
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    logAuditEvent({
      action: 'UNAUTHORIZED_ACCESS',
      resource: req.originalUrl,
      severity: 'warn',
      ipAddress: req.ip,
      details: 'Missing Bearer token',
    });
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice(7).trim();
  const payload = verifyAuthToken(token);
  if (!payload) {
    logAuditEvent({
      action: 'INVALID_OR_EXPIRED_TOKEN',
      resource: req.originalUrl,
      severity: 'warn',
      ipAddress: req.ip,
      details: 'Session token verification failed',
    });
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const dbUser = db
    .prepare('SELECT id, email, role FROM users WHERE id = ?')
    .get(payload.sub) as { id: string; email: string; role: UserRole } | undefined;
  if (!dbUser) {
    res.status(401).json({ error: 'Account no longer exists.' });
    return;
  }
  req.user = dbUser;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      logAuditEvent({
        userId: req.user.id,
        userEmail: req.user.email,
        action: 'RBAC_FORBIDDEN',
        resource: req.originalUrl,
        severity: 'critical',
        ipAddress: req.ip,
        details: `Role "${req.user.role}" attempted access requiring [${allowedRoles.join(', ')}]`,
      });
      res.status(403).json({
        error: `Forbidden: requires ${allowedRoles.join(' or ')} role.`,
      });
      return;
    }
    next();
  };
}

export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host && !originHost.startsWith('localhost') && !originHost.startsWith('127.0.0.1')) {
        res.status(403).json({ error: 'Cross-origin request blocked by CSRF protection.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Invalid Origin header.' });
      return;
    }
  }
  next();
}
