# Design Document: Visual Evaluation Service

## Overview

This design describes the implementation of a Visual Evaluation Service for Chat3D that uses GPT-4o vision to assess rendered 3D model images against user prompts. The service is a critical component of the visual feedback loop, enabling the AI to "see" its own work and determine if refinements are needed.

The service accepts rendered PNG images (from the Image Rendering Endpoint - Milestone 1), sends them to GPT-4o vision with a structured evaluation prompt, and returns actionable feedback including a quality score, identified issues, and code-level fix suggestions.

## Architecture

```mermaid
flowchart LR
    Client[Iterative Loop<br>or API Client] --> VisualEval[Visual Evaluator<br>evaluateModel]
    VisualEval --> OpenAI[OpenAI API<br>GPT-4o Vision]
    OpenAI --> Parser[Response Parser]
    Parser --> Result[Evaluation Result]
    Result --> Client
    
    subgraph Inputs
        Prompt[User Prompt]
        Images[Model Images<br>front, top, isometric]
        RefImage[Reference Image<br>optional]
    end
    
    Inputs --> VisualEval
```

### Integration with Generation Loop

```mermaid
sequenceDiagram
    participant Agent as Generation Agent
    participant Render as Image Renderer
    participant Eval as Visual Evaluator
    participant OpenAI as GPT-4o Vision
    
    Agent->>Render: renderCodeToImages(code)
    Render-->>Agent: { images: [...] }
    Agent->>Eval: evaluateModel(prompt, images, refImage?)
    Eval->>OpenAI: Vision API call with images
    OpenAI-->>Eval: JSON response
    Eval-->>Agent: { score, issues, suggestions, looksCorrect }
    
    alt looksCorrect = false
        Agent->>Agent: Analyze feedback, modify code
        Agent->>Render: renderCodeToImages(newCode)
    end
```

## Components and Interfaces

### 1. Visual Evaluator Service (`api/src/services/visualEval.ts`)

Main service that orchestrates the evaluation process.

```typescript
interface EvaluationResult {
  score: number;           // 1-10 quality score
  issues: string[];        // List of identified problems
  suggestions: string[];   // Code-level fix suggestions
  looksCorrect: boolean;   // true if score >= 7 and no critical issues
}

interface EvaluateModelOptions {
  prompt: string;                    // Original user request
  images: string[];                  // Base64-encoded PNG images
  referenceImage?: string;           // Optional reference image (base64)
}

// Main function
async function evaluateModel(
  prompt: string,
  images: string[],
  referenceImage?: string
): Promise<EvaluationResult>
```

### 2. Evaluation Prompt Builder (`api/src/prompts/visualEval.ts`)

Constructs the structured prompt for GPT-4o vision.

```typescript
function buildEvaluationPrompt(
  userPrompt: string,
  hasReferenceImage: boolean
): string

// Returns a system prompt instructing the vision model to:
// - Evaluate how well the model matches the request
// - Score from 1-10
// - List specific issues (shape, proportions, features)
// - Suggest code-level fixes
// - Output structured JSON
```

### 3. Response Parser (`api/src/services/visualEval.ts`)

Parses GPT-4o vision responses into typed results.

```typescript
function parseEvaluationResponse(
  content: string
): EvaluationResult

// Handles:
// - Valid JSON responses
// - Malformed JSON with text extraction fallback
// - Complete parsing failures with default error result
```

### 4. OpenAI Vision Integration

Extends the existing OpenAI client usage pattern from `llm.ts`.

```typescript
// Message format for vision API
interface VisionMessage {
  role: 'user' | 'system';
  content: string | VisionContent[];
}

interface VisionContent {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: {
    url: string;  // data:image/png;base64,... or https://...
    detail?: 'low' | 'high' | 'auto';
  };
}
```

## Data Models

### Evaluation Result

```typescript
interface EvaluationResult {
  score: number;           // 1-10, clamped to valid range
  issues: string[];        // e.g., ["The handle is too thin", "Missing ventilation holes"]
  suggestions: string[];   // e.g., ["Increase handle_thickness parameter to 8mm"]
  looksCorrect: boolean;   // Derived: score >= 7 && no critical issues
}
```

### Vision API Request Structure

```typescript
interface VisionRequest {
  model: 'gpt-4o';
  messages: VisionMessage[];
  max_tokens: number;
  response_format?: { type: 'json_object' };
}
```

### Expected JSON Response from GPT-4o

```typescript
interface GPT4oEvaluationResponse {
  score: number;
  issues: string[];
  suggestions: string[];
}
```

### Error Result

```typescript
// Returned when evaluation fails
const ERROR_RESULT: EvaluationResult = {
  score: 1,
  issues: ['Evaluation failed: <error details>'],
  suggestions: [],
  looksCorrect: false
};
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the acceptance criteria analysis, the following properties can be verified through testing:

### Property 1: Response Structure Completeness

*For any* valid GPT-4o response that can be parsed, the resulting EvaluationResult SHALL contain all four required fields: score (number), issues (array), suggestions (array), and looksCorrect (boolean).

**Validates: Requirements 1.2**

### Property 2: looksCorrect Derivation Logic

*For any* EvaluationResult, looksCorrect SHALL be true if and only if score >= 7. Conversely, looksCorrect SHALL be false when score < 7.

**Validates: Requirements 1.3, 1.4**

### Property 3: Prompt Contains User Request

*For any* user prompt string passed to buildEvaluationPrompt, the resulting evaluation prompt SHALL contain the original user prompt text verbatim.

**Validates: Requirements 2.1**

### Property 4: Reference Image Inclusion

*For any* call to evaluateModel with a referenceImage provided, the OpenAI API request SHALL include that reference image in the message content array.

**Validates: Requirements 3.1**

### Property 5: Prompt Variation Based on Reference Image

*For any* call to buildEvaluationPrompt, when hasReferenceImage is true, the prompt SHALL contain reference comparison instructions. When hasReferenceImage is false, the prompt SHALL NOT contain reference comparison instructions.

**Validates: Requirements 3.2, 3.4**

### Property 6: Valid JSON Parsing

*For any* valid JSON string containing score, issues, and suggestions fields, parseEvaluationResponse SHALL return an EvaluationResult with those values correctly extracted.

**Validates: Requirements 4.1**

### Property 7: Score Clamping

*For any* parsed score value, the resulting EvaluationResult.score SHALL be clamped to the range [1, 10]. Scores below 1 become 1, scores above 10 become 10.

**Validates: Requirements 4.4**

### Property 8: No Exceptions Thrown

*For any* input to evaluateModel (valid or invalid prompts, images, or API responses), the function SHALL return an EvaluationResult without throwing an exception.

**Validates: Requirements 5.1, 5.4**

## Error Handling

### Error Categories

| Error Type | Result |
|------------|--------|
| OpenAI API failure | `{ score: 1, issues: ["API error: ..."], suggestions: [], looksCorrect: false }` |
| API timeout (>60s) | `{ score: 1, issues: ["Evaluation timeout"], suggestions: [], looksCorrect: false }` |
| Invalid JSON response | Attempt text extraction fallback |
| Complete parse failure | `{ score: 1, issues: ["Failed to parse evaluation"], suggestions: [], looksCorrect: false }` |
| Empty images array | `{ score: 1, issues: ["No images provided"], suggestions: [], looksCorrect: false }` |

### Timeout Configuration

```typescript
const EVALUATION_TIMEOUT_MS = 60000;  // 60 seconds max for vision API call
```

### Error Flow

```mermaid
flowchart TD
    Request[evaluateModel called] --> ValidateInput{Valid inputs?}
    ValidateInput -->|No| ErrorResult[Return error result]
    ValidateInput -->|Yes| CallAPI[Call OpenAI Vision API]
    CallAPI -->|Timeout| ErrorResult
    CallAPI -->|API Error| ErrorResult
    CallAPI -->|Success| ParseResponse[Parse JSON response]
    ParseResponse -->|Valid JSON| BuildResult[Build EvaluationResult]
    ParseResponse -->|Invalid JSON| Fallback[Text extraction fallback]
    Fallback -->|Success| BuildResult
    Fallback -->|Failure| ErrorResult
    BuildResult --> ClampScore[Clamp score to 1-10]
    ClampScore --> DeriveLooksCorrect[Derive looksCorrect]
    DeriveLooksCorrect --> Return[Return result]
    ErrorResult --> Return
```

## Testing Strategy

### Dual Testing Approach

This feature requires both unit tests and property-based tests:

- **Unit tests**: Verify specific examples, edge cases, prompt content, and error conditions
- **Property tests**: Verify parsing logic and score derivation across randomized inputs

### Property-Based Testing Configuration

- **Library**: fast-check (compatible with Jest)
- **Iterations**: 5-10 for parsing tests (benefits from edge cases per workspace guidelines)
- **Tag format**: `Feature: visual-evaluation-service, Property {number}: {property_text}`

### Test Categories

#### Unit Tests

1. **Prompt Builder Tests** (`api/src/prompts/__tests__/visualEval.test.ts`)
   - Prompt contains user request text
   - Prompt includes scoring instructions (1-10)
   - Prompt requests JSON output format
   - Prompt includes reference comparison when reference provided
   - Prompt excludes reference comparison when no reference

2. **Response Parser Tests** (`api/src/services/__tests__/visualEval.test.ts`)
   - Parses valid JSON response correctly
   - Handles malformed JSON with fallback
   - Returns error result for unparseable content
   - Clamps scores outside 1-10 range

3. **Integration Tests** (with mocked OpenAI)
   - Full evaluation flow with valid response
   - Handles API errors gracefully
   - Handles timeout gracefully
   - Includes reference image in request when provided

#### Property Tests

1. **Parsing Property Tests** (`api/src/services/__tests__/visualEval.property.test.ts`)
   - Generate random valid JSON responses, verify structure
   - Generate random scores, verify clamping
   - Generate random inputs, verify no exceptions

### Mocking Strategy

- Mock OpenAI client for all tests (avoid API costs and latency)
- Use dependency injection or module mocking for OpenAI
- Test actual prompt construction without mocking

### Test Data Generators

```typescript
// Generate random valid evaluation JSON
const validEvaluationJson = fc.record({
  score: fc.integer({ min: 1, max: 10 }),
  issues: fc.array(fc.string({ minLength: 1 }), { maxLength: 5 }),
  suggestions: fc.array(fc.string({ minLength: 1 }), { maxLength: 5 })
});

// Generate scores that need clamping
const outOfRangeScore = fc.oneof(
  fc.integer({ min: -100, max: 0 }),
  fc.integer({ min: 11, max: 100 })
);
```

