import { SignJWT, jwtVerify } from 'jose';
import type { UserRole } from '@hfi/shared';
import { env } from '../config/env.js';

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  email: string;
  username: string;
}

export interface RefreshTokenClaims {
  sub: string;
  sid: string;
}

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(env.JWT_SECRET);
}

export async function signAccessToken(claims: AccessTokenClaims): Promise<string> {
  return new SignJWT({
    role: claims.role,
    email: claims.email,
    username: claims.username,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(getSecretKey());
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub) return null;
    return {
      sub: payload.sub,
      role: (payload.role as UserRole) ?? 'user',
      email: String(payload.email ?? ''),
      username: String(payload.username ?? ''),
    };
  } catch {
    return null;
  }
}

export async function signRefreshToken(claims: RefreshTokenClaims): Promise<string> {
  return new SignJWT({ sid: claims.sid })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime('14d')
    .sign(getSecretKey());
}

export async function verifyRefreshToken(token: string): Promise<RefreshTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub || !payload.sid) return null;
    return {
      sub: payload.sub,
      sid: String(payload.sid),
    };
  } catch {
    return null;
  }
}
