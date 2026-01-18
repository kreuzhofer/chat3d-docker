import { User } from '@prisma/client';

declare global {
  namespace Express {
    interface User {
      id: string;
      email: string;
      passwordHash: string;
      role: 'ADMIN' | 'USER';
      createdAt: Date;
      updatedAt: Date;
    }
  }
}
