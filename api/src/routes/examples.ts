import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { authenticate, AuthUser } from '../middleware/auth';
import { generateEmbedding } from '../services/embeddings';

const router = Router();
const prisma = new PrismaClient();

router.use(authenticate);

const approveSchema = z.object({
  modelId: z.string().uuid(),
  description: z.string().min(10).max(500),
  tags: z.array(z.string()).max(10)
});

// POST /api/examples/approve - Mark a model as a good example
router.post('/approve', async (req: Request, res: Response) => {
  try {
    const { modelId, description, tags } = approveSchema.parse(req.body);
    const user = req.user as AuthUser;
    
    const model = await prisma.model.findUnique({ where: { id: modelId } });
    if (!model) {
      return res.status(404).json({ message: 'Model not found' });
    }
    
    // Check if already approved
    const existing = await prisma.approvedExample.findUnique({ where: { modelId } });
    if (existing) {
      return res.status(400).json({ message: 'Model already approved as example' });
    }
    
    const embedding = await generateEmbedding(description);
    const vectorStr = `[${embedding.join(',')}]`;
    
    await prisma.$executeRaw`
      INSERT INTO "ApprovedExample" ("contributedBy", "modelId", description, code, tags, embedding)
      VALUES (${user.id}, ${modelId}, ${description}, ${model.code}, ${tags}, ${vectorStr}::vector)
    `;
    
    res.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    console.error('Approve error:', error);
    res.status(500).json({ message: 'Failed to approve example' });
  }
});

// GET /api/examples/search - Search approved examples
router.get('/search', async (req: Request, res: Response) => {
  try {
    const query = req.query.q as string;
    const limit = parseInt(req.query.limit as string) || 10;
    
    if (!query) {
      return res.status(400).json({ message: 'Query parameter q is required' });
    }
    
    const embedding = await generateEmbedding(query);
    const vectorStr = `[${embedding.join(',')}]`;
    
    const results = await prisma.$queryRaw`
      SELECT id, description, code, tags,
             1 - (embedding <=> ${vectorStr}::vector) as score
      FROM "ApprovedExample"
      WHERE embedding IS NOT NULL
      ORDER BY embedding <=> ${vectorStr}::vector
      LIMIT ${limit}
    `;
    
    res.json({ results });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ message: 'Search failed' });
  }
});

export default router;
