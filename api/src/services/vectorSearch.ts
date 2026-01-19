import { PrismaClient } from '@prisma/client';
import { generateEmbedding } from './embeddings';

const prisma = new PrismaClient();

export interface SearchResult {
  id: number;
  content: string;
  source: string;
  score: number;
}

export interface ExampleResult {
  id: number;
  description: string;
  code: string;
  tags: string[];
  score: number;
}

export async function searchDocChunks(query: string, limit: number = 5): Promise<SearchResult[]> {
  const embedding = await generateEmbedding(query);
  const vectorStr = `[${embedding.join(',')}]`;
  
  const results = await prisma.$queryRaw<SearchResult[]>`
    SELECT id, content, source, 
           1 - (embedding <=> ${vectorStr}::vector) as score
    FROM "DocChunk"
    WHERE embedding IS NOT NULL
    ORDER BY embedding <=> ${vectorStr}::vector
    LIMIT ${limit}
  `;
  
  return results;
}

export async function searchExamples(query: string, limit: number = 3): Promise<ExampleResult[]> {
  const embedding = await generateEmbedding(query);
  const vectorStr = `[${embedding.join(',')}]`;
  
  const results = await prisma.$queryRaw<ExampleResult[]>`
    SELECT id, description, code, tags,
           1 - (embedding <=> ${vectorStr}::vector) as score
    FROM "ApprovedExample"
    WHERE embedding IS NOT NULL
    ORDER BY embedding <=> ${vectorStr}::vector
    LIMIT ${limit}
  `;
  
  return results;
}
