# Strands Agent Code Generation - Tasks

## Phase 1: Database Setup

- [x] 1.1 Add pgvector extension to PostgreSQL
- [x] 1.2 Create doc_chunks table with vector(3072)
- [x] 1.3 Create approved_examples table with vector(3072)
- [x] 1.4 Add Prisma schema for new tables
- [x] 1.5 Test: Verify vector extension and tables exist

## Phase 2: Build123d Validation Endpoint

- [x] 2.1 Add `/validate` POST endpoint to build123d service
- [x] 2.2 Execute code without mesh/file output
- [x] 2.3 Return success/error response
- [x] 2.4 Test: Valid code returns success
- [x] 2.5 Test: Invalid code returns error message

## Phase 3: Core Services

- [x] 3.1 Create `api/src/services/embeddings.ts` - OpenAI embeddings
- [x] 3.2 Create `api/src/services/vectorSearch.ts` - pgvector queries
- [x] 3.3 Create `api/src/services/scraper.ts` - ScraperAPI wrapper
- [x] 3.4 Test: embeddings.ts returns correct dimension vector
- [x] 3.5 Test: vectorSearch.ts returns ranked results
- [x] 3.6 Test: scraper.ts fetches URL content

## Phase 4: Agent Tools

- [x] 4.1 Create `api/src/agent/tools/searchDocs.ts`
- [x] 4.2 Create `api/src/agent/tools/searchExamples.ts`
- [x] 4.3 Create `api/src/agent/tools/browseWeb.ts`
- [x] 4.4 Create `api/src/agent/tools/validateCode.ts`
- [x] 4.5 Test: searchDocs returns relevant doc chunks
- [x] 4.6 Test: searchExamples returns matching examples
- [x] 4.7 Test: browseWeb fetches and extracts content
- [x] 4.8 Test: validateCode returns success/error correctly

## Phase 5: Agent Setup

- [x] 5.1 Install `@strands-agents/sdk`
- [x] 5.2 Create `api/src/agent/prompts.ts`
- [x] 5.3 Create `api/src/agent/index.ts` - agent config and export
- [x] 5.4 Update `api/src/routes/generate.ts` to use agent
- [x] 5.5 Test: Agent generates valid code for simple request
- [x] 5.6 Test: Agent retries on validation failure (up to max attempts)
- [x] 5.7 Test: Agent stops after MAX_VALIDATION_ATTEMPTS

## Phase 6: Documentation Crawler

- [x] 6.1 Create `scripts/crawlDocs.ts`
- [x] 6.2 Crawl build123d.readthedocs.io via ScraperAPI
- [x] 6.3 Chunk content and generate embeddings
- [x] 6.4 Populate doc_chunks table
- [x] 6.5 Test: Crawler inserts chunks with embeddings

## Phase 7: Example Approval API

- [x] 7.1 Add `POST /api/examples/approve` endpoint
- [x] 7.2 Generate embedding from description
- [x] 7.3 Store in approved_examples table
- [x] 7.4 Test: Approved example is stored with embedding
- [x] 7.5 Test: Approved example appears in searchExamples results

## Phase 8: Frontend

- [x] 8.1 Add optional "Reference URL" input to generation form
- [x] 8.2 Add "Mark as Good Example" button to model viewer
- [x] 8.3 Add description/tags dialog for example approval
- [x] 8.4 Test: Reference URL passed to API
- [x] 8.5 Test: Example approval flow completes successfully

## Environment Variables

```bash
SCRAPERAPI_KEY=
EMBEDDING_MODEL=text-embedding-3-small
MAX_VALIDATION_ATTEMPTS=3
AGENT_MODEL=gpt-4o
```
