import bcrypt from 'bcrypt';
import { prisma } from './database';

export async function seedInitialAdmin() {
  const email = process.env.INITIAL_ADMIN_EMAIL || 'admin@localhost';
  const password = process.env.INITIAL_ADMIN_PASSWORD || 'changeme';

  // Check if any admin exists
  const existingAdmin = await prisma.user.findFirst({
    where: { role: 'ADMIN' }
  });

  if (existingAdmin) {
    console.log('Admin user already exists, skipping seed');
    return;
  }

  // Create initial admin
  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      role: 'ADMIN'
    }
  });

  console.log(`Initial admin created: ${email}`);
}
