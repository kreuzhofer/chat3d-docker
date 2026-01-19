import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { renderCode } from '../services/build123d';

const router = Router();

router.use(authenticate);

const renderSchema = z.object({
  code: z.string().min(1),
  filename: z.string().default('output.step')
});

// POST /api/render - Render code to 3D file
router.post('/', async (req: Request, res: Response) => {
  try {
    const { code, filename } = renderSchema.parse(req.body);

    const result = await renderCode(code, filename);

    if (!result.success) {
      console.error('Render failed:', result.message);
      return res.status(400).json({
        message: result.message,
        success: false
      });
    }

    res.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.issues });
    }
    console.error('Render error:', error);
    res.status(500).json({ message: 'Failed to render model' });
  }
});

export default router;
