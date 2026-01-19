# Design Document: Iterative Generation Loop

## Overview

This design describes the implementation of an iterative generation loop for the Chat3D agent. The loop enables the AI to use visual feedback for self-correction, allowing it to render its generated 3D models, evaluate them visually using GPT-4o vision, and iteratively improve them until they meet quality standards (score >= 8) or reach the maximum iteration limit (10 attempts).

This is the core innovation of Chat3D—closing the feedback loop so the AI can "see" and fix its own work, dramatically improving generation quality for complex models.

The implementation builds on:
- **Milestone 1**: Image Rendering Endpoint (`/api/render/image`) for PNG generation
- **Milestone 2**: Visual Evaluation Service (`evaluateModel`) for quality assessment

## Architecture

```mermaid
flowchart TB
    subgraph Agent["Strands Agent"]
        Tools[Agent Tools]
        Prompt[System Prompt]
    end
    
    subgraph IterationLoop["Iteration Loop"]
        Generate[Generate Code]
        Validate[validate_code]
        EvalVisual[evaluate_visual]
        Track[Iteration Tracker]
        History[Iteration History]
    end
    
    subgraph ExternalServices["External Services"]
        Build123d[Build123d Service]
        ImageRender[Image Renderer]
        VisualEval[Visual Evaluator]
    end
    
    Client[Client] --> Agent
    Agent --> Generate
    Generate --> Validate
    Validate -->|Success| EvalVisual
    Validate -->|Failure| Track
    EvalVisual --> Track
    Track -->|Continue| Generate
    Track -->|Stop| History
    History --> Client
    
    Validate --> Build123d
    EvalVisual --> ImageRender
    EvalVisual --> VisualEval
```

### Iteration Flow

```mermaid
sequenceDiagram
    participant Client
    participant Agent
    participant ValidateCode as validate_code
    participant EvalVisual as evaluate_visual
    participant ImageRenderer
    participant VisualEval as Visual Evaluator
    
    Client->>Agent: generateWithAgent(prompt, refUrl?)
    
    loop Max 10 iterations
        Agent->>Agent: Generate/modify code
        Agent->>ValidateCode: validate_code(code)
        ValidateCode-->>Agent: { success, error? }
        
        alt Validation failed
            Agent->>Agent: Analyze error, search docs
        else Validation succeeded
            Agent->>EvalVisual: evaluate_visual(code, prompt, refUrl?)
            EvalVisual->>ImageRenderer: renderCodeToImages(code)
            ImageRenderer-->>EvalVisual: { images }
            EvalVisual->>VisualEval: evaluateModel(prompt, images, refImage?)
            VisualEval-->>EvalVisual: { score, issues, suggestions }
            EvalVisual-->>Agent: { score, issues, suggestions, looksCorrect }
            
            alt score >= 8 && looksCorrect
                Agent->>Agent: Stop - quality achieved
            else score < 8 || issues found
                Agent->>Agent: Analyze feedback, modify code
            end
        end
    end
    
    Agent-->>Client: { code, validated, score, iterations, history }
```

## Components and Interfaces

### 1. evaluateVisual Tool (`api/src/agent/tools/evaluateVisual.ts`)

New agent tool that combines image rendering and visual evaluation.

```typescript
import { tool } from '@strands-agents/sdk';
import { z } from 'zod';

interface EvaluateVisualResult {
  success: boolean;
  score: number;
  issues: string[];
  suggestions: string[];
  looksCorrect: boolean;
  images?: string[];  // base64 PNGs for debugging
  error?: string;
}

export const evaluateVisual = tool({
  name: 'evaluate_visual',
  description: `Render the code to images and evaluate visually how well it matches the user's request.
Call this AFTER validate_code succeeds to see if the model looks correct.
If score < 7 or issues are found, analyze the feedback and modify your code.
Stop when score >= 8 and looksCorrect is true, or after 10 total iterations.`,
  inputSchema: z.object({
    code: z.string().describe('The validated build123d code'),
    prompt: z.string().describe('The original user prompt'),
    referenceUrl: z.string().optional().describe('Optional reference URL for comparison')
  }),
  callback: async (input) => Promise<EvaluateVisualResult>
});
```

### 2. Updated Agent System Prompt (`api/src/agent/prompts.ts`)

Extended prompt with visual evaluation workflow.

```typescript
export const AGENT_SYSTEM_PROMPT = `You are a build123d expert...

WORKFLOW:
1. ALWAYS call search_docs first to find EXACT syntax
2. Call search_examples to find similar models
3. If user provided a reference URL, call browse_web to understand the design
4. Generate code using ONLY syntax from docs/examples
5. MANDATORY: Call validate_code before returning ANY code
6. If validation fails, search_docs for the failing operation, fix, and validate again
7. AFTER validation succeeds, call evaluate_visual to see how well the model matches
8. If visual score < 7 or issues found, analyze feedback and modify code
9. Repeat until score >= 8 with no critical issues, or 10 total iterations reached
10. Return your best result

VISUAL FEEDBACK RULES:
- Always call evaluate_visual after validation succeeds
- Read the issues and suggestions carefully
- Modify specific parameters or shapes based on feedback
- If score is low, make significant changes; if score is close, make small adjustments
- Track your iteration count - stop at 10 total attempts
`;
```

### 3. Iteration Tracker (`api/src/agent/iterationTracker.ts`)

Tracks iteration state and determines when to stop.

```typescript
interface IterationAttempt {
  attemptNumber: number;
  timestamp: Date;
  code: string;
  validationResult: { success: boolean; error?: string };
  visualResult?: {
    score: number;
    issues: string[];
    suggestions: string[];
    looksCorrect: boolean;
  };
}

interface IterationState {
  attempts: IterationAttempt[];
  bestAttempt: IterationAttempt | null;
  shouldStop: boolean;
  stopReason: 'quality_achieved' | 'max_iterations' | 'in_progress';
}

class IterationTracker {
  private maxIterations: number = 10;
  private qualityThreshold: number = 8;
  private attempts: IterationAttempt[] = [];
  
  recordAttempt(attempt: Omit<IterationAttempt, 'attemptNumber' | 'timestamp'>): void;
  getState(): IterationState;
  getBestAttempt(): IterationAttempt | null;
  shouldContinue(): boolean;
}
```

### 4. Updated generateWithAgent Function (`api/src/agent/index.ts`)

Modified to support iteration tracking and return enhanced results.

```typescript
export interface GenerateResult {
  code: string;
  validated: boolean;
  error?: string;
  // New fields for iteration support
  visualScore?: number;
  totalIterations: number;
  stopReason: 'quality_achieved' | 'max_iterations' | 'validation_failed';
  iterationHistory: IterationAttempt[];
  finalImages?: string[];  // base64 PNGs of final result
}

export async function generateWithAgent(
  prompt: string, 
  referenceUrl?: string
): Promise<GenerateResult>
```

### 5. Agent Context Manager (`api/src/agent/contextManager.ts`)

Manages iteration context passed to the agent.

```typescript
interface GenerationContext {
  prompt: string;
  referenceUrl?: string;
  iterationTracker: IterationTracker;
}

// Injected into agent tool callbacks
function createToolContext(context: GenerationContext): ToolContext;
```

## Data Models

### Iteration Attempt

```typescript
interface IterationAttempt {
  attemptNumber: number;           // 1-indexed attempt number
  timestamp: Date;                 // When this attempt started
  code: string;                    // The build123d code attempted
  validationResult: {
    success: boolean;
    error?: string;                // Validation error if failed
  };
  visualResult?: {                 // Only present if validation succeeded
    score: number;                 // 1-10 quality score
    issues: string[];              // Identified problems
    suggestions: string[];         // Code-level fix suggestions
    looksCorrect: boolean;         // true if score >= 7
    images?: string[];             // base64 PNGs (optional, for debugging)
  };
}
```

### Generation Result

```typescript
interface GenerateResult {
  // Existing fields
  code: string;                    // Final code (best attempt)
  validated: boolean;              // Whether final code passed validation
  error?: string;                  // Error message if failed
  
  // New iteration fields
  visualScore?: number;            // Final visual score (if evaluated)
  totalIterations: number;         // Total attempts made
  stopReason: StopReason;          // Why generation stopped
  iterationHistory: IterationAttempt[];  // All attempts for debugging
  finalImages?: string[];          // Rendered images of final result
}

type StopReason = 
  | 'quality_achieved'      // score >= 8 && looksCorrect
  | 'max_iterations'        // reached 10 attempts
  | 'validation_failed';    // all attempts failed validation
```

### Tool Input/Output Schemas

```typescript
// evaluate_visual input
const evaluateVisualInput = z.object({
  code: z.string().min(1),
  prompt: z.string().min(1),
  referenceUrl: z.string().url().optional()
});

// evaluate_visual output
interface EvaluateVisualResult {
  success: boolean;
  score: number;           // 1-10
  issues: string[];
  suggestions: string[];
  looksCorrect: boolean;   // score >= 7
  images?: string[];       // base64 PNGs
  error?: string;          // if success=false
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the acceptance criteria analysis, the following properties can be verified through testing:

### Property 1: Tool Service Integration

*For any* valid code and prompt passed to evaluateVisual, the tool SHALL call the image rendering endpoint with the code, and upon successful rendering, SHALL call the visual evaluation service with the rendered images and original prompt. When a reference URL is provided, the reference image SHALL be included in the evaluation call.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: Tool Response Structure

*For any* successful evaluation from the evaluateVisual tool, the result SHALL contain all four required fields: score (number 1-10), issues (array), suggestions (array), and looksCorrect (boolean).

**Validates: Requirements 1.4**

### Property 3: Iteration Counting

*For any* sequence of recorded attempts (validation attempts and visual evaluation iterations), the IterationTracker's total count SHALL equal the number of attempts recorded, counting each attempt exactly once.

**Validates: Requirements 3.1**

### Property 4: Stopping Conditions

*For any* IterationTracker state, shouldContinue() SHALL return false when either: (a) the total iteration count reaches 10, or (b) an attempt has score >= 8 and looksCorrect is true. In all other cases with fewer than 10 iterations and no quality threshold met, shouldContinue() SHALL return true.

**Validates: Requirements 3.2, 3.3**

### Property 5: Best Attempt Tracking

*For any* sequence of attempts recorded in the IterationTracker, getBestAttempt() SHALL return the attempt with the highest visual score among all attempts that passed validation. If no attempts passed validation, it SHALL return null.

**Validates: Requirements 3.4**

### Property 6: Response Structure Completeness

*For any* GenerateResult returned by generateWithAgent, the result SHALL contain: totalIterations (matching the actual attempt count), iterationHistory (array with entries for each attempt), and each history entry SHALL contain attemptNumber, timestamp, code, and validationResult. When visual evaluation occurred, visualScore SHALL be present.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3**

### Property 7: Stop Reason Accuracy

*For any* GenerateResult, the stopReason SHALL accurately reflect why generation stopped: 'quality_achieved' when final score >= 8 and looksCorrect is true, 'max_iterations' when 10 attempts were made without achieving quality, or 'validation_failed' when no attempts passed validation.

**Validates: Requirements 5.4**

### Property 8: Conditional Image Inclusion

*For any* GenerateResult where visual evaluation succeeded (visualScore is present), the finalImages array SHALL be present and contain the rendered PNG images. When no visual evaluation occurred, finalImages SHALL be undefined.

**Validates: Requirements 5.5**

## Error Handling

### Error Categories

| Error Type | Handling | Result |
|------------|----------|--------|
| Image rendering failure | Return error result from evaluateVisual | `{ success: false, score: 1, error: "Render failed: ..." }` |
| Visual evaluation API failure | Return error result from evaluateVisual | `{ success: false, score: 1, error: "Evaluation failed: ..." }` |
| All iterations fail validation | Return last code with validation_failed reason | `{ validated: false, stopReason: 'validation_failed' }` |
| Max iterations reached | Return best attempt found | `{ stopReason: 'max_iterations', code: bestCode }` |
| Reference URL fetch failure | Continue without reference image | Log warning, evaluate without reference |

### Error Flow

```mermaid
flowchart TD
    Start[evaluateVisual called] --> RenderImages[Call Image Renderer]
    RenderImages -->|Success| CallEval[Call Visual Evaluator]
    RenderImages -->|Failure| RenderError[Return error result<br>score=1]
    
    CallEval -->|Success| BuildResult[Build success result]
    CallEval -->|Failure| EvalError[Return error result<br>score=1]
    
    BuildResult --> RecordAttempt[Record in IterationTracker]
    RenderError --> RecordAttempt
    EvalError --> RecordAttempt
    
    RecordAttempt --> CheckStop{Should stop?}
    CheckStop -->|Yes: quality achieved| ReturnSuccess[Return with quality_achieved]
    CheckStop -->|Yes: max iterations| ReturnMax[Return best with max_iterations]
    CheckStop -->|No| ContinueLoop[Agent continues iteration]
```

### Timeout Configuration

```typescript
const IMAGE_RENDER_TIMEOUT_MS = 30000;   // 30 seconds for rendering
const VISUAL_EVAL_TIMEOUT_MS = 60000;    // 60 seconds for GPT-4o vision
const TOTAL_GENERATION_TIMEOUT_MS = 300000;  // 5 minutes total
```

### Graceful Degradation

- If visual evaluation fails, the agent can still return validated code (just without visual confirmation)
- If reference URL cannot be fetched, evaluation proceeds without reference comparison
- Best attempt is always tracked, so even partial success can be returned

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, integration points, and error conditions
- **Property tests**: Verify iteration tracking logic and response structure invariants

### Property-Based Testing Configuration

- **Library**: fast-check (compatible with Jest)
- **Iterations**: 3-5 per property test (per workspace guidelines for tests with I/O)
- **Tag format**: `Feature: iterative-generation-loop, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **evaluateVisual Tool Tests** (`api/src/agent/tools/__tests__/evaluateVisual.test.ts`)
   - Calls image renderer with correct code
   - Calls visual evaluator with images and prompt
   - Includes reference image when URL provided
   - Returns correct structure on success
   - Returns error result when rendering fails
   - Returns error result when evaluation fails

2. **IterationTracker Tests** (`api/src/agent/__tests__/iterationTracker.test.ts`)
   - Counts attempts correctly
   - Stops at 10 iterations
   - Stops when quality threshold met (score >= 8, looksCorrect)
   - Tracks best attempt by score
   - Handles all-failed-validation case
   - Records timestamps for each attempt

3. **System Prompt Tests** (`api/src/agent/__tests__/prompts.test.ts`)
   - Contains evaluate_visual workflow instructions
   - Contains score threshold instructions (< 7 modify, >= 8 stop)
   - Contains max iterations limit (10)
   - Contains visual feedback analysis instructions

4. **generateWithAgent Integration Tests** (`api/src/agent/__tests__/index.test.ts`)
   - Returns correct GenerateResult structure
   - Includes iteration history
   - Sets correct stopReason
   - Includes final images when visual evaluation succeeded

#### Property Tests

1. **Iteration Counting Property** (`api/src/agent/__tests__/iterationTracker.property.test.ts`)
   - Generate random sequences of attempts
   - Verify count matches sequence length
   - `{ numRuns: 5 }`

2. **Stopping Conditions Property**
   - Generate random attempt sequences with various scores
   - Verify shouldContinue logic is correct
   - `{ numRuns: 5 }`

3. **Best Attempt Property**
   - Generate random attempts with different scores
   - Verify getBestAttempt returns highest-scored validated attempt
   - `{ numRuns: 5 }`

### Mocking Strategy

- Mock image renderer service for evaluateVisual tests
- Mock visual evaluation service for evaluateVisual tests
- Mock entire agent for generateWithAgent integration tests
- Use real IterationTracker (pure logic, no I/O)

### Test Data Generators

```typescript
// Generate random iteration attempts
const attemptArbitrary = fc.record({
  code: fc.string({ minLength: 10 }),
  validationResult: fc.record({
    success: fc.boolean(),
    error: fc.option(fc.string())
  }),
  visualResult: fc.option(fc.record({
    score: fc.integer({ min: 1, max: 10 }),
    issues: fc.array(fc.string(), { maxLength: 3 }),
    suggestions: fc.array(fc.string(), { maxLength: 3 }),
    looksCorrect: fc.boolean()
  }))
});

// Generate sequences of attempts
const attemptSequenceArbitrary = fc.array(attemptArbitrary, { 
  minLength: 1, 
  maxLength: 15 
});
```
