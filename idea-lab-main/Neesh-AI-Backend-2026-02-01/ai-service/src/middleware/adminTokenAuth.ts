import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { supabaseAuth } from './supabaseAuth';
import { requireRole } from './requireRole';

export interface AdminTokenPayload {
  adminId: string;
  displayName: string;
  role: 'ADMIN';
}

declare global {
  namespace Express {
    interface Request {
      adminUser?: AdminTokenPayload;
    }
  }
}

function getAdminSecret(): string {
  const secret = process.env.ADMIN_TOKEN_SECRET;
  if (!secret) {
    throw new Error('ADMIN_TOKEN_SECRET environment variable is not set');
  }
  return secret;
}

/**
 * Validates "AdminToken <jwt>" in the Authorization header, verifies role === 'ADMIN',
 * and populates req.user with role 'ADMIN' so requireRole('ADMIN') passes uniformly.
 */
export const adminTokenAuth = (req: Request, res: Response, next: NextFunction): void => {
  if (req.method === 'OPTIONS') {
    next();
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('AdminToken ')) {
    res.status(401).json({ error: 'Missing or invalid admin authorization header' });
    return;
  }

  const token = authHeader.substring('AdminToken '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'No admin token provided' });
    return;
  }

  try {
    const secret = getAdminSecret();
    const payload = jwt.verify(token, secret) as Partial<AdminTokenPayload>;
    if (!payload.adminId || payload.role !== 'ADMIN') {
      res.status(403).json({ error: 'Forbidden', message: 'Admin role claim required.' });
      return;
    }

    const adminPayload: AdminTokenPayload = {
      adminId: payload.adminId,
      displayName: payload.displayName || 'Admin',
      role: 'ADMIN',
    };
    req.adminUser = adminPayload;
    req.user = {
      id: adminPayload.adminId,
      email: 'admin@neesh.ai',
      role: 'ADMIN',
    };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired admin token' });
  }
};

/**
 * Unified admin authentication middleware per SECURITY-TODO-ADMIN-AUTH.md:
 * Supports both Supabase Bearer JWTs (enforcing role === 'ADMIN') and signed AdminToken JWTs
 * (enforcing role === 'ADMIN'), followed by requireRole('ADMIN').
 */
export const requireAdminAuth = (req: Request, res: Response, next: NextFunction): void => {
  if (req.method === 'OPTIONS') {
    next();
    return;
  }

  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('AdminToken ')) {
    adminTokenAuth(req, res, () => {
      requireRole('ADMIN')(req, res, next);
    });
    return;
  }

  supabaseAuth(req, res, () => {
    requireRole('ADMIN')(req, res, next);
  });
};

/**
 * Issues a signed admin JWT carrying explicit role: 'ADMIN'. Called from POST /api/admin/login.
 */
export function signAdminToken(adminId: string, displayName: string): string {
  const secret = getAdminSecret();
  return jwt.sign({ adminId, displayName, role: 'ADMIN' }, secret, { expiresIn: '8h' });
}
