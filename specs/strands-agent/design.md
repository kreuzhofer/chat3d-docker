# Strands Agent Code Generation - Design

## Goal

Replace one-shot LLM code generation with a Strands Agent that uses RAG, web research, and code validation to produce higher-quality build123d code.

## Components

```
┌─────────────────────────────────────────────────────────────────┐
│                     Express API Service                         │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │                 Code Generation Agent                      │ │
│  │  Tools: search_docs, search_examples, browse_web,         │ │
│  │         validate_code                                      │ │
│  └───────────────────────────────────────────────────────────┘ │
│                              │                                  │
│              ┌───────────────┼───────────────┐                 │
│              ▼               ▼               ▼                 │
│      ┌─────────────┐ ┌─────────────┐ ┌─────────────┐          │
│      │  pgvector   │ │ ScraperAPI  │ │  build123d  │          │
│      │  (RAG)      │ │ (web)       │ │  /validate  │          │
│      └─────────────┘ └─────────────┘ └─────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```

## Agent Tools

| Tool | Purpose | Data Source |
|------|---------|-------------|
| `search_docs` | Find build123d documentation | pgvector: doc_chunks |
| `search_examples` | Find similar user examples | pgvector: approved_examples |
| `browse_web` | Fetch URLs / web search | ScraperAPI |
| `validate_code` | Check code executes | build123d service |

## Agent Workflow

1. Analyze user request
2. Search docs for relevant primitives/operations
3. Search examples for similar models
4. Browse web if reference URL provided or context needed
5. Generate code
6. Validate code → fix if errors (max 3 attempts)
7. Return validated code or best attempt with error

## Database Tables

**doc_chunks** - Indexed build123d documentation
- content, source, embedding(3072)

**approved_examples** - User-contributed examples (global)
- description, code, tags, embedding(3072), contributed_by

## Key Decisions

- **OpenAI only** - gpt-4o for agent, text-embedding-3-small for embeddings
- **vector(3072)** - Supports both small and large embedding models
- **ScraperAPI** - All web fetches to avoid bot detection
- **Global examples** - No per-user isolation, direct approval (review later)
- **Max 3 validation attempts** - Prevents token runaway
