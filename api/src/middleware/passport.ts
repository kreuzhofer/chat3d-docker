import passport from 'passport';
import { Strategy as JwtStrategy, ExtractJwt } from 'passport-jwt';
import { Request } from 'express';
import { prisma } from '../services/database';

// Custom extractor that checks both Authorization header and query param
// Query param is needed for EventSource which can't set headers
function extractJwtFromHeaderOrQuery(req: Request): string | null {
  // First try Authorization header
  const headerToken = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (headerToken) {
    return headerToken;
  }
  
  // Fall back to query param (for EventSource/SSE)
  if (req.query && req.query.token) {
    return req.query.token as string;
  }
  
  return null;
}

export function configurePassport() {
  const jwtOptions = {
    jwtFromRequest: extractJwtFromHeaderOrQuery,
    secretOrKey: process.env.JWT_SECRET || 'fallback-secret-do-not-use-in-production'
  };

  passport.use(
    new JwtStrategy(jwtOptions, async (payload, done) => {
      try {
        const user = await prisma.user.findUnique({
          where: { id: payload.sub }
        });

        if (user) {
          return done(null, user);
        }

        return done(null, false);
      } catch (error) {
        return done(error, false);
      }
    })
  );
}
