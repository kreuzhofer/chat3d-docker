# Strands Agent SDK - Code Generation Agent Spec

## Overview

Replace the current one-shot LLM call with a Strands Agent SDK-based agent that uses multiple tools to generate higher-quality build123d code. The agent can research, retrieve documentation, find examples, and browse the web to understand user requests better.

**SDK:** `@strands-agents/sdk-typescript` ([docs](https://strandsagents.com/latest/))

**Integration:** Directly in the existing Express API service (no separate Python service).

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     Express API Service                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │              Code Generation Agent (Strands)             │   │
│  │                                                          │   │
│  │  Tools:                                                  │   │
│  │  ┌────────────┐ ┌────────────┐ ┌────────────┐           │   │
│  │  │ search_docs│ │search_examples│ │browse_web │           │   │
│  │  └────────────┘ └────────────┘ └────────────┘           │   │
│  └─────────────────────────────────────────────────────────┘   │
│                              │                                  │
│                              ▼                                  │
│                    ┌─────────────────┐                         │
│                    │  Prisma Client  │                         │
│                    └────────┬────────┘                         │
└─────────────────────────────┼───────────────────────────────────┘
                              ▼
                 ┌─────────────────────────┐
                 │  PostgreSQL + pgvector  │
                 │  - doc_chunks           │
                 │  - approved_examples    │
                 └─────────────────────────┘
```

## Tools

### 1. `search_docs` - Documentation RAG

Retrieves relevant build123d documentation.

```typescript
// Input
{ query: string; limit?: number }

// Output
{ results: Array<{ content: string; source: string; score: number }> }
```

**Indexed content:** Primitives, operations (fillet, chamfer, extrude, revolve, sweep, loft), sketches, booleans, selectors, BuildPart/BuildSketch/BuildLine contexts.

### 2. `search_examples` - Examples RAG

Retrieves similar user-approved examples.

```typescript
// Input
{ query: string; limit?: number; min_rating?: number }

// Output  
{ results: Array<{ code: string; description: string; tags: string[]; rating: number }> }
```

### 3. `browse_web` - Web Research

Fetches URLs or searches the web.

```typescript
// Input
{ action: 'fetch' | 'search'; url?: string; query?: string }

// Output
{ content: string; code_blocks?: string[]; source_url: string }
```

**Use cases:** Reference URLs from user, researching object dimensions/structure, understanding unfamiliar terms.

### 4. `validate_code` - Code Validation

Executes generated code against build123d to check for errors. Uses a validation-only template (no STL/mesh output).

```typescript
// Input
{ code: string }

// Output
{ success: boolean; error?: string }
```

**Implementation:** Calls build123d service with `validate_only=true` flag. Template wraps code and catches exceptions without rendering output files.

## Code Validation Loop

The agent validates generated code and iterates to fix errors, with limits to prevent excessive token usage.

```typescript
// api/src/agent/prompts.ts
export const AGENT_SYSTEM_PROMPT = `You are a build123d code generation agent.

WORKFLOW:
1. Use search_docs to find relevant build123d primitives and operations
2. Use search_examples to find similar approved examples  
3. If user provided a reference URL, use browse_web to fetch it
4. If you need context about what something looks like, use browse_web to search
5. Generate code and use validate_code to check for errors
6. If validation fails, analyze the error and fix the code
7. Repeat validation until success or max attempts reached

VALIDATION RULES:
- Always validate code before returning it
- Max 3 fix attempts per generation
- If validation still fails after 3 attempts, return the best attempt with error details

OUTPUT FORMAT:
...
```

**Configuration:**
```bash
# .env
MAX_VALIDATION_ATTEMPTS=3  # default, prevents runaway iterations
```

```typescript
// Agent tracks attempts internally
// After MAX_VALIDATION_ATTEMPTS failures, agent must return with error status
```

## Data Sources & RAG Strategy

### 1. Build123d Documentation Database

**Initial Population:** Use ScraperAPI to crawl build123d docs recursively.

```typescript
// scripts/crawlDocs.ts
const SCRAPERAPI_KEY = process.env.SCRAPERAPI_KEY;
const SEED_URL = 'https://build123d.readthedocs.io/en/latest/';

// Crawl with ScraperAPI to avoid bot detection
async function crawlWithScraperAPI(url: string): Promise<string> {
  const response = await fetch(
    `http://api.scraperapi.com?api_key=${SCRAPERAPI_KEY}&url=${encodeURIComponent(url)}`
  );
  return response.text();
}

// Recursive crawl, chunk content, generate embeddings, store in doc_chunks
```

**Chunking Strategy:**
- Split by HTML sections/headings
- ~500 tokens per chunk with 50 token overlap
- Preserve code blocks intact
- Store source URL for attribution

**Refresh:** Run crawl job periodically or on-demand to update docs.

### 2. Examples Database

**Initial State:** Empty. Populated entirely by user-generated content.

**Scope:** Global (not account-specific). All approved examples available to all users.

**Review Process:** Direct approval for now. User marks example → immediately available. Review workflow added later.

### 3. Web Browsing (Runtime)

**Use ScraperAPI for all web fetches** to avoid bot detection on user-provided URLs.

```typescript
// api/src/agent/tools/browseWeb.ts
export const browseWeb = tool({
  name: 'browse_web',
  description: 'Fetch a URL or search the web for information',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['fetch', 'search'] },
      url: { type: 'string', description: 'URL to fetch (for fetch action)' },
      query: { type: 'string', description: 'Search query (for search action)' }
    },
    required: ['action']
  },
  execute: async ({ action, url, query }) => {
    if (action === 'fetch' && url) {
      const html = await fetchWithScraperAPI(url);
      return { content: extractText(html), source_url: url };
    }
    if (action === 'search' && query) {
      // Use ScraperAPI with Google search or similar
      return searchWeb(query);
    }
  }
});
```

## Environment Variables

```bash
# .env additions
SCRAPERAPI_KEY=your_key_here
EMBEDDING_MODEL=text-embedding-3-small  # or text-embedding-3-large
MAX_VALIDATION_ATTEMPTS=3               # max code fix iterations before giving up
```

**Embedding Model Options:**
| Model | Dimensions | Cost | Notes |
|-------|------------|------|-------|
| `text-embedding-3-small` | 1536 | Cheapest | Good default |
| `text-embedding-3-large` | 3072 | 6x more | Better quality |

Schema uses `vector(3072)` to support both models without migration. Switching models only requires re-embedding existing data.

```typescript
// api/src/services/embeddings.ts
import OpenAI from 'openai';

const openai = new OpenAI();
const MODEL = process.env.EMBEDDING_MODEL || 'text-embedding-3-small';

export async function generateEmbedding(text: string): Promise<number[]> {
  const response = await openai.embeddings.create({
    model: MODEL,
    input: text
  });
  return response.data[0].embedding;
}
```

## Database Schema Changes

```sql
CREATE EXTENSION IF NOT EXISTS vector;

-- Documentation chunks
CREATE TABLE doc_chunks (
  id SERIAL PRIMARY KEY,
  content TEXT NOT NULL,
  source VARCHAR(255) NOT NULL,
  embedding vector(3072),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX ON doc_chunks USING ivfflat (embedding vector_cosine_ops);

-- User-approved examples (global, not account-specific)
CREATE TABLE approved_examples (
  id SERIAL PRIMARY KEY,
  contributed_by INTEGER REFERENCES users(id),  -- who contributed, for attribution
  model_id INTEGER REFERENCES models(id),
  description TEXT NOT NULL,
  code TEXT NOT NULL,
  tags TEXT[],
  embedding vector(3072),
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX ON approved_examples USING ivfflat (embedding vector_cosine_ops);
```

## File Structure

```
api/src/
├── agent/
│   ├── index.ts          # Agent setup and export
│   ├── tools/
│   │   ├── searchDocs.ts
│   │   ├── searchExamples.ts
│   │   ├── browseWeb.ts
│   │   └── validateCode.ts
│   └── prompts.ts        # Agent system prompt
├── services/
│   ├── llm.ts            # (existing, will be replaced)
│   ├── embeddings.ts     # OpenAI embedding utilities
│   ├── vectorSearch.ts   # pgvector query helpers
│   └── scraper.ts        # ScraperAPI wrapper
scripts/
├── crawlDocs.ts          # One-time/periodic docs crawl
services/build123d/
├── app/main.py           # Add validate_only endpoint
```

## Build123d Validation Endpoint

```python
# services/build123d/app/main.py - new endpoint

@app.post("/validate")
async def validate_code(request: CodeRequest):
    """Execute code to check for errors, no mesh/file output."""
    try:
        exec(request.code, {"__builtins__": __builtins__}, build123d_globals)
        return {"success": True}
    except Exception as e:
        return {"success": False, "error": str(e)}
```

## Agent Implementation

```typescript
// api/src/agent/index.ts
import { Agent, tool } from '@strands-agents/sdk';
import { OpenAIModel } from '@strands-agents/sdk/models/openai';
import { searchDocs } from './tools/searchDocs';
import { searchExamples } from './tools/searchExamples';
import { browseWeb } from './tools/browseWeb';
import { AGENT_SYSTEM_PROMPT } from './prompts';

export const codeGenAgent = new Agent({
  model: new OpenAIModel({ modelId: 'gpt-4o' }),
  tools: [searchDocs, searchExamples, browseWeb],
  systemPrompt: AGENT_SYSTEM_PROMPT
});

export async function generateWithAgent(prompt: string, referenceUrl?: string) {
  const userMessage = referenceUrl 
    ? `${prompt}\n\nReference URL: ${referenceUrl}`
    : prompt;
  
  const result = await codeGenAgent.run(userMessage);
  return extractCode(result.output);
}
```

```typescript
// api/src/agent/tools/searchDocs.ts
import { tool } from '@strands-agents/sdk';
import { searchVectors } from '../../services/vectorSearch';

export const searchDocs = tool({
  name: 'search_docs',
  description: 'Search build123d documentation for primitives, operations, and examples',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What to search for' },
      limit: { type: 'number', default: 5 }
    },
    required: ['query']
  },
  execute: async ({ query, limit = 5 }) => {
    return searchVectors('doc_chunks', query, limit);
  }
});
```

## Agent System Prompt

```typescript
// api/src/agent/prompts.ts
export const AGENT_SYSTEM_PROMPT = `You are a build123d code generation agent.

WORKFLOW:
1. Use search_docs to find relevant build123d primitives and operations
2. Use search_examples to find similar approved examples  
3. If user provided a reference URL, use browse_web to fetch it
4. If you need context about what something looks like, use browse_web to search
5. Generate the final code with all gathered context

OUTPUT FORMAT:
- Start with # PARAMETERS section (name = value  # unit, min=X, max=Y, step=Z)
- End with root_part = part.part or root_part = your_solid
- NO imports, NO exports, NO show() calls

GUIDELINES:
- Always search docs for primitives/operations you plan to use
- Look for examples matching the complexity level
- Use web research for real-world object dimensions/structure
`;
```

## API Changes

```typescript
// api/src/routes/generate.ts (updated)
import { generateWithAgent } from '../agent';

router.post('/', async (req, res) => {
  const { prompt, referenceUrl } = req.body;
  const code = await generateWithAgent(prompt, referenceUrl);
  // ... rest unchanged
});

// NEW: POST /api/examples/approve
router.post('/examples/approve', auth, async (req, res) => {
  const { modelId, description, tags } = req.body;
  const model = await prisma.model.findUnique({ where: { id: modelId } });
  const embedding = await generateEmbedding(description);
  await prisma.$executeRaw`
    INSERT INTO approved_examples (contributed_by, model_id, description, code, tags, embedding)
    VALUES (${req.user.id}, ${modelId}, ${description}, ${model.code}, ${tags}, ${embedding}::vector)
  `;
  res.json({ success: true });
});
```

## Frontend Changes

- Add "Mark as Good Example" button to model viewer
- Add optional "Reference URL" input to generation form
- Add description/tags input dialog for example approval

## Migration Path

1. `npm install @strands-agents/sdk` in api/
2. Add `SCRAPERAPI_KEY` to `.env`
3. Add pgvector extension and tables via Prisma migration
4. Create `api/src/agent/` directory with tools
5. Create `api/src/services/scraper.ts` for ScraperAPI wrapper
6. Run `scripts/crawlDocs.ts` to populate doc_chunks
7. Update generate route to use agent
8. Add example approval UI (examples DB starts empty)

## Dependencies

```json
// api/package.json additions
{
  "@strands-agents/sdk": "^latest",
  "pgvector": "^0.2.0"
}
```
