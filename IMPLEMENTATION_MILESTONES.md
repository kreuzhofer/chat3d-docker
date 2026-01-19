# Chat3D - Implementation Milestones

## Current State Summary

### What's Built ✅

**Backend (api/):**
- Express + TypeScript + Prisma setup
- JWT authentication (login, refresh, me)
- Admin user management (CRUD)
- Strands Agent with tools: `searchDocs`, `searchExamples`, `browseWeb`, `validateCode`
- RAG infrastructure: pgvector, doc_chunks, approved_examples tables
- Generate endpoint using agent (one-shot, no streaming)
- Refine endpoint (simple LLM call)
- Render endpoint (proxies to build123d)
- Example approval endpoint

**Frontend (web/):**
- React + Vite + Tailwind + Three.js
- Login page, Studio page, Admin page
- Simple prompt textbox + "Generate" button
- Reference URL input field
- 3D viewer (STL via Three.js)
- Parameter sliders with live re-render
- Code panel (collapsible)
- Export buttons (downloads rendered files)
- "Mark as Good Example" dialog

**Build123d Service:**
- FastAPI service with `/render/` POST endpoint
- Executes build123d code, returns STEP/STL files (base64)
- `/validate` endpoint for code validation (no file output)

### What's Missing ❌

- Visual feedback loop (render → vision evaluation → iterate)
- Image rendering (PNG output for vision model)
- Chat-based UI with streaming updates
- User interruption/steering during generation
- Image upload for reference
- Public gallery
- Remix functionality

---

## Milestone 1: Image Rendering Endpoint

**Goal:** Enable the build123d service to render PNG images for vision model evaluation.

**Why first:** This is the foundation for the visual feedback loop. Without images, the vision model can't evaluate outputs.

### Tasks

1.1. Add PNG rendering to build123d service
- Install `ocp_vscode` or use `build123d`'s SVG/PNG export capabilities
- Create `POST /render/image` endpoint
- Accept code, return base64 PNG from multiple angles (front, top, isometric)
- Configure image size (e.g., 512x512)

1.2. Add render-to-image API route in Express
- `POST /api/render/image` - proxies to build123d
- Returns `{ success: boolean, images: [{ angle: string, content: string }] }`

1.3. Test image rendering
- Verify PNG output for simple shapes
- Verify multiple angles work
- Handle errors gracefully

**Deliverable:** `POST /api/render/image` returns PNG images of generated models.

---

## Milestone 2: Visual Evaluation Service

**Goal:** Create a service that uses GPT-4o vision to evaluate rendered images against the original prompt.

**Why:** This enables the "does it look right?" check that drives the iteration loop.

### Tasks

2.1. Create `api/src/services/visualEval.ts`
- Function: `evaluateModel(prompt: string, images: string[], referenceImage?: string)`
- Sends images to GPT-4o vision with structured prompt
- Returns: `{ score: 1-10, issues: string[], suggestions: string[], looksCorrect: boolean }`

2.2. Design evaluation prompt
- "You are evaluating a 3D model. The user asked for: {prompt}"
- "Score 1-10 how well this matches the request"
- "List specific issues (shape, proportions, features)"
- "Suggest code-level fixes"

2.3. Handle reference images
- If user provided reference image, include in evaluation
- "Compare to this reference image..."

2.4. Test visual evaluation
- Test with known good/bad models
- Verify structured output parsing
- Test with reference images

**Deliverable:** `evaluateModel()` function returns structured feedback on model quality.

---

## Milestone 3: Iterative Generation Loop

**Goal:** Modify the agent to use visual feedback for self-correction (up to 10 iterations).

**Why:** This is the core innovation—letting the AI see and fix its own work.

### Tasks

3.1. Add `evaluateVisual` tool to agent
- Tool calls render/image endpoint
- Tool calls visual evaluation service
- Returns evaluation results to agent

3.2. Update agent system prompt
- Add visual evaluation to workflow
- "After validation succeeds, render image and evaluate visually"
- "If score < 7 or issues found, analyze feedback and modify code"
- "Max 10 total iterations (validation + visual combined)"

3.3. Track iteration state
- Count validation attempts + visual iterations
- Stop at 10 total or when score >= 8 and no critical issues

3.4. Return iteration history
- Include all attempts in response for debugging
- Track: attempt number, code, validation result, visual score, issues

3.5. Test iterative generation
- Test with complex prompts that need iteration
- Verify iteration stops appropriately
- Verify quality improves across iterations

**Deliverable:** Agent iterates on visual feedback, returning best result after up to 10 attempts.

---

## Milestone 4: Streaming API

**Goal:** Stream agent progress to frontend in real-time.

**Why:** Users need to see what's happening and be able to interrupt/steer.

### Tasks

4.1. Create streaming generate endpoint
- `POST /api/generate/stream` using Server-Sent Events (SSE)
- Events: `thinking`, `tool_call`, `iteration`, `image`, `complete`, `error`

4.2. Define event schema
```typescript
type StreamEvent = 
  | { type: 'thinking', message: string }
  | { type: 'tool_call', tool: string, input: object }
  | { type: 'iteration', number: number, code: string, validation: object, visual?: object }
  | { type: 'image', angle: string, content: string }
  | { type: 'complete', code: string, parameters: Parameter[] }
  | { type: 'error', message: string }
```

4.3. Modify agent to emit events
- Wrap agent execution to capture tool calls
- Emit events at each step
- Include rendered images inline

4.4. Add user message injection
- Allow sending messages mid-generation
- `POST /api/generate/message` with session ID
- Agent receives as additional context

4.5. Test streaming
- Verify events arrive in order
- Test interruption/steering
- Handle connection drops gracefully

**Deliverable:** Real-time streaming of generation progress with user steering capability.

---

## Milestone 5: Chat-Based UI

**Goal:** Replace simple textbox with chat interface showing agent progress.

**Why:** This is the UX that enables collaborative design sessions.

### Tasks

5.1. Create ChatMessage component
- Support message types: user, agent-thinking, agent-image, agent-code, agent-complete
- Render images inline
- Render code with syntax highlighting
- Show iteration progress (e.g., "Iteration 3/10 - Score: 6/10")

5.2. Create ChatPanel component
- Scrollable message list
- Auto-scroll to bottom on new messages
- Input field at bottom

5.3. Create useGenerationStream hook
- Connect to SSE endpoint
- Parse events into chat messages
- Handle reconnection

5.4. Refactor StudioPage
- Replace prompt box with ChatPanel
- Keep 3D viewer and parameter panel
- Show latest rendered model in viewer
- Parameters update from final code

5.5. Add steering input
- "Add a comment..." input during generation
- Sends to `/api/generate/message`
- Shows as user message in chat

5.6. Preserve chat history
- Store messages in state
- Allow starting new generation (clears chat)
- Consider persisting to localStorage

**Deliverable:** Chat-based UI showing real-time agent progress with steering capability.

---

## Milestone 6: Image Upload

**Goal:** Allow users to upload reference images for generation.

**Why:** Visual references dramatically improve generation quality for complex shapes.

### Tasks

6.1. Add image upload to chat input
- Drag-and-drop or click to upload
- Preview thumbnail before sending
- Support PNG, JPG, WebP

6.2. Create image upload endpoint
- `POST /api/upload/image`
- Store temporarily (or in memory)
- Return image ID/URL

6.3. Pass reference image to agent
- Include in generation request
- Agent uses in visual evaluation comparison
- Show in chat as user message with image

6.4. Update visual evaluation
- Compare generated model to reference image
- "How well does this match the reference?"
- Weight reference similarity in score

**Deliverable:** Users can upload reference images that guide generation and evaluation.

---

## Milestone 7: Public Gallery

**Goal:** Surface top shared models for discovery and remixing.

**Why:** Community examples improve generation quality and inspire users.

### Tasks

7.1. Create gallery API endpoints
- `GET /api/gallery` - returns top 5 most recent approved examples
- Include: thumbnail, description, tags, author, created date

7.2. Generate thumbnails on approval
- When model is approved, render PNG thumbnail
- Store in approved_examples table

7.3. Create GalleryPage component
- Grid of model cards with thumbnails
- Click to view details

7.4. Create ModelDetailModal
- Shows full description, tags, code
- "Remix" button
- 3D preview (render on demand)

7.5. Implement remix flow
- "Remix" loads model into studio
- Pre-fills code and parameters
- User can modify prompt to iterate

7.6. Add gallery link to navigation
- Show in header for all users

**Deliverable:** Public gallery page showing top 5 shared models with remix capability.

---

## Milestone Summary

| # | Milestone | Dependencies | Effort | Impact |
|---|-----------|--------------|--------|--------|
| 1 | Image Rendering | None | Medium | Foundation |
| 2 | Visual Evaluation | M1 | Medium | Foundation |
| 3 | Iterative Loop | M1, M2 | High | Core feature |
| 4 | Streaming API | M3 | High | Enables UI |
| 5 | Chat UI | M4 | High | User-facing |
| 6 | Image Upload | M2, M5 | Medium | Enhancement |
| 7 | Gallery | None (parallel) | Medium | Community |

**Recommended order:** 1 → 2 → 3 → 4 → 5 → 6, with 7 in parallel after M5.

**Critical path:** M1 → M2 → M3 → M4 → M5 (visual iteration + chat UI)

---

## Technical Considerations

### Build123d Image Rendering
Options for PNG generation:
1. **ocp_vscode** - Has screenshot capabilities, may need X server
2. **build123d SVG export** - Native, but 2D only
3. **Headless Three.js** - Render STL server-side with puppeteer
4. **CadQuery/OCP viewer** - May have headless rendering

Recommendation: Start with option 3 (headless Three.js) as it reuses existing STL pipeline.

### Streaming Architecture
- SSE for server → client (simple, works with existing Express)
- Separate endpoint for client → server messages during generation
- Session ID to correlate messages with active generation

### State Management
- Generation sessions need server-side state (current iteration, history)
- Consider Redis or in-memory store with TTL
- Clean up abandoned sessions

### Token Budget
- Visual evaluation: ~1000 tokens per image (GPT-4o vision)
- 10 iterations × 3 images × 1000 tokens = 30k tokens just for vision
- Plus code generation tokens
- Budget ~50-100k tokens per complex generation
