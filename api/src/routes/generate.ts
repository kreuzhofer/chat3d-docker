import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate } from '../middleware/auth';
import { generateModelCode, refineModelCode } from '../services/llm';
import { parseParameters } from '../utils/parameters';

const router = Router();

router.use(authenticate);

const generateSchema = z.object({
  prompt: z.string().min(1).max(2000)
});

const refineSchema = z.object({
  code: z.string().min(1),
  prompt: z.string().min(1).max(2000)
});

// POST /api/generate - Generate new model from prompt
router.post('/', async (req: Request, res: Response) => {
  try {
    const { prompt } = generateSchema.parse(req.body);

    const code = await generateModelCode(prompt);
    const parameters = parseParameters(code);

    res.json({ code, parameters });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.errors });
    }
    console.error('Generate error:', error);
    res.status(500).json({ message: 'Failed to generate model' });
  }
});

// POST /api/generate/refine - Modify existing code
router.post('/refine', async (req: Request, res: Response) => {
  try {
    const { code, prompt } = refineSchema.parse(req.body);

    const newCode = await refineModelCode(code, prompt);
    const parameters = parseParameters(newCode);

    res.json({ code: newCode, parameters });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ message: 'Invalid input', errors: error.errors });
    }
    console.error('Refine error:', error);
    res.status(500).json({ message: 'Failed to refine model' });
  }
});

export default router;
