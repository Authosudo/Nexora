import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { env } from '../config/env';
import { hasPermission, PermissionKey } from '../lib/permissions';
import { prisma } from '../lib/prisma';

export interface AuthUserPayload {
  id: string;
  email: string;
  role: Role;
  workspaceId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserPayload;
    }
  }
}

export async function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthUserPayload;
    const validRoles = Object.values(Role) as string[];
    if (
      !decoded?.id ||
      !decoded?.email ||
      !decoded?.role ||
      !decoded?.workspaceId ||
      !validRoles.includes(decoded.role)
    ) {
      res.status(401).json({ error: 'Invalid authentication token payload.' });
      return;
    }

    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: decoded.id },
        select: { id: true, email: true, role: true, workspaceId: true, isActive: true },
      });
      if (!dbUser || !dbUser.isActive) {
        res.status(403).json({ error: 'Account is suspended or no longer exists.' });
        return;
      }
      req.user = {
        id: dbUser.id,
        email: dbUser.email,
        role: dbUser.role,
        workspaceId: dbUser.workspaceId,
      };
    } catch {
      if (env.nodeEnv === 'production') {
        res.status(503).json({ error: 'Authentication service temporarily unavailable.' });
        return;
      }
      req.user = {
        id: decoded.id,
        email: decoded.email,
        role: decoded.role,
        workspaceId: decoded.workspaceId,
      };
    }

    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

export function authorizeRoles(...allowedRoles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: requires role ${allowedRoles.join(' or ')}.`,
        requiredRoles: allowedRoles,
        currentRole: req.user.role,
      });
      return;
    }

    next();
  };
}

export function requirePermission(permission: PermissionKey) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    if (!hasPermission(req.user.role, permission)) {
      res.status(403).json({
        error: `Forbidden: missing permission '${permission}'.`,
        currentRole: req.user.role,
      });
      return;
    }

    next();
  };
}
