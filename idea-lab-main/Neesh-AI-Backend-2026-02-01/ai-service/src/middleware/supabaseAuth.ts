import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { supabase } from '../config/supabase';
import { adminTokenAuth } from './adminTokenAuth';

export type UserRole = 'FOUNDER' | 'EXPLORER' | 'ADMIN';

export interface AuthenticatedUser {
    id: string;
    email: string;
    role: UserRole;
    rawMetadata?: Record<string, any>;
}

declare global {
    namespace Express {
        interface Request {
            user?: AuthenticatedUser;
        }
    }
}

/**
 * Resolves effective role strictly enforcing Issue 1:
 * ADMIN may NEVER come from user_metadata — only from app_metadata.role === 'ADMIN'.
 * Safe default is FOUNDER.
 */
function resolveAuthenticatedRole(
    appMetadata?: Record<string, any>,
    userMetadata?: Record<string, any>,
    topLevelRole?: string
): UserRole {
    const appRole = typeof appMetadata?.role === 'string' ? appMetadata.role.toUpperCase().trim() : '';
    if (appRole === 'ADMIN') return 'ADMIN';
    if (appRole === 'EXPLORER') return 'EXPLORER';

    const userRole = typeof userMetadata?.role === 'string' ? userMetadata.role.toUpperCase().trim() : '';
    // Explicitly ignore user_metadata.role === 'ADMIN'
    if (userRole === 'EXPLORER') return 'EXPLORER';

    const fallback = typeof topLevelRole === 'string' ? topLevelRole.toUpperCase().trim() : '';
    if (fallback === 'EXPLORER') return 'EXPLORER';

    return 'FOUNDER';
}

export const supabaseAuth = async (req: Request, res: Response, next: NextFunction) => {
    // OPTIONS preflight requests do not carry Authorization headers
    if (req.method === 'OPTIONS') {
        return next();
    }

    try {
        const authHeader = req.headers.authorization;

        if (authHeader && authHeader.startsWith('AdminToken ')) {
            return adminTokenAuth(req, res, next);
        }

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ error: 'Missing or invalid authorization header' });
        }

        const token = authHeader.substring(7).trim();

        if (!token) {
            return res.status(401).json({ error: 'No token provided' });
        }

        const jwtSecret = process.env.SUPABASE_JWT_SECRET;
        let userId: string | undefined;
        let userEmail: string | undefined;
        let appMetadata: Record<string, any> | undefined;
        let userMetadata: Record<string, any> | undefined;
        let topLevelRole: string | undefined;
        let tokenIatSec: number | undefined;

        if (jwtSecret) {
            try {
                const decoded = jwt.verify(token, jwtSecret) as any;
                userId = decoded.sub;
                userEmail = decoded.email || decoded.user_metadata?.email || '';
                appMetadata = decoded.app_metadata;
                userMetadata = decoded.user_metadata;
                topLevelRole = decoded.role;
                tokenIatSec = typeof decoded.iat === 'number' ? decoded.iat : undefined;
            } catch (jwtErr) {
                // If local HS256 verify fails (e.g. project upgraded to ES256 / JWKS), fallback to Supabase getUser API
                const { data: { user }, error } = await supabase.auth.getUser(token);
                if (error || !user) {
                    return res.status(401).json({ error: 'Invalid or expired token' });
                }
                userId = user.id;
                userEmail = user.email || '';
                appMetadata = user.app_metadata;
                userMetadata = user.user_metadata;
                try {
                    const decodedPayload = jwt.decode(token) as any;
                    tokenIatSec = typeof decodedPayload?.iat === 'number' ? decodedPayload.iat : undefined;
                } catch {}
            }
        } else {
            // Verify token via Supabase Auth API
            const { data: { user }, error } = await supabase.auth.getUser(token);
            if (error || !user) {
                return res.status(401).json({ error: 'Invalid or expired token' });
            }
            userId = user.id;
            userEmail = user.email || '';
            appMetadata = user.app_metadata;
            userMetadata = user.user_metadata;
            try {
                const decodedPayload = jwt.decode(token) as any;
                tokenIatSec = typeof decodedPayload?.iat === 'number' ? decodedPayload.iat : undefined;
            } catch {}
        }

        if (!userId) {
            return res.status(401).json({ error: 'Invalid token payload' });
        }

        // J6 & K2b: Reject disabled/deleted accounts, revoked tokens, or DB errors (fail closed)
        const { data: userStatusRow, error: userStatusErr } = await supabase
            .from('users')
            .select('status, deleted_at, sessions_revoked_at')
            .eq('id', userId)
            .maybeSingle();

        if (userStatusErr) {
            return res.status(503).json({ error: 'Unable to verify account status. Please try again.' });
        }

        if (userStatusRow) {
            if (userStatusRow.deleted_at || String(userStatusRow.status || '').toUpperCase() === 'DISABLED') {
                return res.status(401).json({ error: 'This account has been deleted or disabled.' });
            }
            if (userStatusRow.sessions_revoked_at) {
                const revokedMs = new Date(userStatusRow.sessions_revoked_at).getTime();
                if (tokenIatSec && tokenIatSec * 1000 < revokedMs) {
                    return res.status(401).json({ error: 'Session has been revoked. Please sign in again.' });
                }
            }
        }

        req.user = {
            id: userId,
            email: userEmail || '',
            role: resolveAuthenticatedRole(appMetadata, userMetadata, topLevelRole),
            rawMetadata: appMetadata || userMetadata || {}
        };

        next();
    } catch (error: any) {
        console.error('[Auth] Token verification error:', error.message || error);
        return res.status(401).json({ error: 'Invalid or expired token' });
    }
};
