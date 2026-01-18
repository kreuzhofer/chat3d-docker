import { Request, Response, NextFunction } from 'express';
import passport from 'passport';

export const authenticate = passport.authenticate('jwt', { session: false });

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  if (req.user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Admin access required' });
  }

  next();
}
