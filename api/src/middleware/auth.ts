import { Request, Response, NextFunction } from 'express';
import passport from 'passport';

export interface AuthUser {
  id: string;
  email: string;
  role: 'ADMIN' | 'USER';
}

export const authenticate = passport.authenticate('jwt', { session: false });

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const user = req.user as AuthUser | undefined;
  if (!user) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  if (user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Admin access required' });
  }

  next();
}
