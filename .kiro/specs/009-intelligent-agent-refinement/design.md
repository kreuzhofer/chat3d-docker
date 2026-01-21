# Design Document: Intelligent Agent Refinement

## Overview

This design describes enhancements to the Chat3D agent to make it smarter and more context-aware. The key changes include:

1. **Context Analyzer** - A new component that analyzes chat history to understand refinement requests
2. **Clarifying Question System** - Logic to detect ambiguity and ask users for clarification
3. **Tavily Search Tool** - A new tool for web research when no explicit URL is provided
4. **Enhanced Evaluation** - Contextual evaluation that considers intended changes

The design integrates with the existing `@strands-agents/sdk` architecture and maintains compatibility with current tools (searchDocs, searchExamples, browseWeb, validateCode, evaluateVisual).

## Architecture

```mermaid
flowchart TB
    subgraph Input
        UM[User Message]
        CH[Chat History]
        RI[Reference Image]
    end
    
    subgraph Context Analysis
        CA[Context Analyzer]
        CA --> |New Request| NR[New Model Flow]
        CA --> |Refinement| RF[Refinement Flow]
        CA --> |Ambiguous| CQ[Clarifying Questions]
    end
    
    subgraph Tools
        SD[search_docs]
        SE[search_examples]
        BW[browse_web - ScraperAPI]
        SW[search_web - Tavily]
        VC[validate_code]
        EV[evaluate_visual]
    end
    
    subgraph Agent Core
        SP[System Prompt]
        AG[Strands Agent]
    end
    
    UM --> CA
    CH --> CA
    CA --> AG
    AG --> SD
    AG --> SE
    AG --> BW
    AG --> SW
    AG --> VC
    AG --> EV
    
    RF --> |Previous Code| AG
    CQ --> |Question| UM
```

## Components and Interfaces

### 1. Context Analyzer

The Context Analyzer is responsible for understanding the conversation context and determining user intent.

```typescript
interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  code?: string;           // Extracted code from assistant messages
  timestamp: Date;
}

interface ContextAnalysis {
  requestType: 'new' | 'refinement' | 'ambiguous';
  previousCode?: string;           // Most recent valid code
  intendedChanges?: string[];      // What should change
  preservedAspects?: string[];     // What should stay the same
  ambiguityReasons?: string[];     // Why the request is ambiguous
  suggestedQuestions?: string[];   // Questions to ask user
  searchSuggestions?: string[];    // Suggested web searches
}

interface ContextAnalyzer {
  analyze(
    currentMessage: string,
    chatHistory: ChatMessage[]
  ): Promise<ContextAnalysis>;
}
```

**Implementation Approach:**
- Use the LLM to analyze chat history with a specialized prompt
- Extract the most recent valid code from assistant messages
- Identify keywords indicating refinement ("make it", "change", "adjust", "instead", "but")
- Detect ambiguity through missing critical dimensions, unclear references, or multiple interpretations

### 2. Clarifying Question System

Integrated into the agent's decision-making flow to handle ambiguous requests.

```typescript
interface ClarifyingQuestion {
  question: string;
  reason: string;
  options?: string[];      // Optional predefined choices
  defaultBehavior?: string; // What happens if user skips
}

interface ClarificationResult {
  shouldAsk: boolean;
  questions: ClarifyingQuestion[];
  canProceedWithDefaults: boolean;
  defaultAssumptions?: string[];
}
```

**Ambiguity Detection Criteria:**
- Missing critical dimensions (size, scale)
- Unclear object references ("the thing", "it")
- Multiple valid interpretations
- Domain-specific terms without context
- Conflicting requirements

### 3. Tavily Search Tool

A new tool for web research when no explicit URL is provided.

```typescript
interface TavilySearchResult {
  title: string;
  url: string;
  content: string;         // Snippet/description
  score: number;           // Relevance score
  imageUrls?: string[];    // Extracted image URLs
}

interface SearchWebInput {
  query: string;
  searchDepth?: 'basic' | 'advanced';
  includeImages?: boolean;
  maxResults?: number;
}

interface SearchWebOutput {
  results: TavilySearchResult[];
  images: string[];        // Aggregated image URLs
  query: string;           // The query used
}
```

**Tool Definition:**
```typescript
const searchWeb = tool({
  name: 'search_web',
  description: `Search the web for reference information about real-world objects, products, or designs.
Use this when the user mentions something specific (like "Tesla Cybertruck" or "Eames chair") 
but hasn't provided a reference URL. Returns descriptions and image URLs that can be used as reference.
Do NOT use this if the user already provided a specific URL - use browse_web instead.`,
  inputSchema: z.object({
    query: z.string().describe('Search query for the object/design'),
    includeImages: z.boolean().optional().describe('Whether to search for images'),
    maxResults: z.number().optional().describe('Maximum results to return (default 5)')
  }),
  callback: async (input) => { /* implementation */ }
});
```

### 4. Enhanced System Prompt

The system prompt will be updated to support the new capabilities:

```typescript
const ENHANCED_SYSTEM_PROMPT = `You are a build123d expert that creates sophisticated parametric 3D models.

CONTEXT AWARENESS:
- Analyze the conversation history to understand if this is a new request or a refinement
- For refinements, identify what should change and what should stay the same
- Use the previous code as a starting point for refinements

CLARIFYING QUESTIONS:
- If a request is ambiguous or missing critical details, ask a clarifying question
- Explain what information you need and why
- If the user wants immediate generation, proceed with reasonable defaults and explain your assumptions

WEB RESEARCH:
- If the user mentions a real-world object/product without a reference URL, use search_web to find information
- Use search results to understand the design before generating code
- If you find relevant images, use them as reference for evaluation

REFINEMENT WORKFLOW:
1. Analyze chat history to understand context
2. If ambiguous, ask clarifying questions
3. If web research needed, use search_web
4. Generate/modify code based on context
5. Validate code
6. Evaluate visually with context-aware criteria

[... existing build123d capabilities and rules ...]
`;
```

### 5. Contextual Evaluation Enhancement

The evaluate_visual tool will be enhanced to accept context about intended changes.

```typescript
interface ContextualEvaluationInput {
  code: string;
  prompt: string;
  referenceUrl?: string;
  // New fields for contextual evaluation
  isRefinement?: boolean;
  intendedChanges?: string[];
  preservedAspects?: string[];
  previousImages?: string[];  // Images from previous iteration
}
```

**Evaluation Prompt Enhancement:**
```
For refinement requests, evaluate:
1. Were the intended changes successfully made? [list changes]
2. Were the preserved aspects maintained? [list preserved]
3. Did the refinement break anything that was working before?

Score based on:
- Change success: Were requested modifications implemented?
- Preservation: Are unchanged aspects still correct?
- Overall quality: Does the model still look good?
```

## Data Models

### Chat History Storage

```typescript
interface ConversationContext {
  conversationId: string;
  messages: ChatMessage[];
  currentCode?: string;
  currentImages?: string[];
  modelEvolution: ModelIteration[];
}

interface ModelIteration {
  iterationNumber: number;
  code: string;
  prompt: string;
  visualScore?: number;
  changes?: string[];      // What changed from previous
  timestamp: Date;
}
```

### Tavily API Response

```typescript
interface TavilyAPIResponse {
  query: string;
  results: Array<{
    title: string;
    url: string;
    content: string;
    score: number;
    published_date?: string;
  }>;
  images?: Array<{
    url: string;
    description?: string;
  }>;
}
```



## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Based on the prework analysis, the following properties are testable:

### Property 1: Request Type Classification

*For any* chat history and current message, the Context Analyzer SHALL classify the request as either 'new', 'refinement', or 'ambiguous', and the classification SHALL be consistent when given the same inputs.

**Validates: Requirements 1.1**

### Property 2: Previous Code Inclusion for Refinements

*For any* refinement request (where requestType === 'refinement'), the context passed to the agent SHALL include the previous code from the chat history.

**Validates: Requirements 1.4**

### Property 3: Model Evolution Tracking

*For any* conversation with N iterations, the model evolution tracker SHALL contain exactly N entries, each with code, prompt, and timestamp.

**Validates: Requirements 1.5**

### Property 4: Clarifying Question Structure

*For any* clarifying question generated by the system, it SHALL contain both a question string and a reason string explaining why the information is needed.

**Validates: Requirements 2.2**

### Property 5: Search Query Derivation

*For any* user request that triggers a web search, the search query SHALL contain at least one significant term from the user's original request.

**Validates: Requirements 3.2**

### Property 6: Tavily Response Parsing Round-Trip

*For any* valid Tavily API response, parsing the response SHALL extract all result titles, URLs, content snippets, and image URLs without data loss.

**Validates: Requirements 3.3**

### Property 7: URL Presence Prevents Web Search

*For any* user request that includes a reference URL, the search_web tool SHALL NOT be invoked.

**Validates: Requirements 3.6**

### Property 8: Evaluation Context Completeness

*For any* refinement evaluation (where isRefinement === true), the evaluation input SHALL include intendedChanges, preservedAspects, and reference images when available.

**Validates: Requirements 3.4, 4.1, 4.4**

### Property 9: Search Logging

*For any* invocation of the search_web tool, the system SHALL log both the search query and the number of results returned.

**Validates: Requirements 5.5**

## Error Handling

### Context Analysis Errors

| Error Condition | Handling Strategy |
|-----------------|-------------------|
| Empty chat history | Treat as new request, proceed normally |
| Malformed messages in history | Skip malformed messages, log warning |
| LLM analysis timeout | Fall back to keyword-based classification |
| LLM analysis failure | Treat as new request, log error |

### Tavily API Errors

| Error Condition | Handling Strategy |
|-----------------|-------------------|
| API key missing/invalid | Log error, skip web search, proceed with generation |
| Rate limit exceeded | Log warning, skip web search, proceed with generation |
| Network timeout | Retry once, then skip web search |
| No results found | Inform user, proceed with best-effort generation |
| Invalid response format | Log error, skip web search, proceed with generation |

### Clarifying Question Flow Errors

| Error Condition | Handling Strategy |
|-----------------|-------------------|
| User ignores question | After 2 unanswered questions, proceed with defaults |
| User requests immediate generation | Proceed with defaults, document assumptions |
| Question generation fails | Proceed with generation, log error |

## Testing Strategy

### Unit Tests

Unit tests will cover specific examples and edge cases:

1. **Context Analyzer**
   - New request detection with various phrasings
   - Refinement detection with keywords ("make it", "change", "adjust")
   - Ambiguity detection for vague requests
   - Code extraction from chat history

2. **Tavily Integration**
   - API response parsing with various response shapes
   - Image URL extraction
   - Error handling for API failures
   - Query formulation from different request types

3. **Clarifying Questions**
   - Question generation for missing dimensions
   - Question generation for unclear references
   - Default assumption documentation

4. **Contextual Evaluation**
   - Evaluation prompt construction with refinement context
   - Previous image comparison setup

### Property-Based Tests

Property tests will use `fast-check` with the following configuration:
- Minimum 100 iterations per property (per workspace guidelines, use `numRuns: 3-5` for API tests)
- Each test tagged with: **Feature: intelligent-agent-refinement, Property {N}: {description}**

| Property | Test Approach | numRuns |
|----------|---------------|---------|
| Request Type Classification | Generate random chat histories, verify classification consistency | 10 |
| Previous Code Inclusion | Generate refinement contexts, verify code presence | 5 |
| Model Evolution Tracking | Generate N iterations, verify tracker state | 10 |
| Clarifying Question Structure | Generate questions, verify structure | 10 |
| Search Query Derivation | Generate requests with product names, verify query contains terms | 10 |
| Tavily Response Parsing | Generate valid API responses, verify round-trip | 10 |
| URL Presence Prevents Search | Generate requests with/without URLs, verify tool selection | 5 |
| Evaluation Context Completeness | Generate refinement evaluations, verify context fields | 5 |
| Search Logging | Mock search calls, verify log output | 5 |

### Integration Tests

1. **End-to-end refinement flow**: User creates model → requests change → verify context passed correctly
2. **Web search integration**: Request with product name → verify Tavily called → verify results used
3. **Clarifying question flow**: Ambiguous request → question asked → answer provided → generation proceeds
4. **Tool coexistence**: Verify both browse_web and search_web available and callable

## Implementation Notes

### Environment Variables

```bash
# Existing
SCRAPER_API_KEY=xxx          # For browse_web (ScraperAPI)

# New
TAVILY_API_KEY=xxx           # For search_web (Tavily)
ENABLE_CLARIFYING_QUESTIONS=true  # Feature flag
MAX_CLARIFYING_QUESTIONS=2   # Max questions before proceeding
```

### File Structure

```
api/src/agent/
├── index.ts                 # Updated with new tools and context
├── prompts.ts               # Enhanced system prompt
├── contextAnalyzer.ts       # NEW: Chat history analysis
├── clarifyingQuestions.ts   # NEW: Ambiguity detection and questions
├── iterationTracker.ts      # Updated: Model evolution tracking
├── tools/
│   ├── index.ts             # Export new tool
│   ├── searchWeb.ts         # NEW: Tavily integration
│   ├── browseWeb.ts         # Existing (unchanged)
│   ├── evaluateVisual.ts    # Updated: Contextual evaluation
│   └── ...
└── __tests__/
    ├── contextAnalyzer.test.ts
    ├── clarifyingQuestions.test.ts
    ├── searchWeb.test.ts
    └── contextualEvaluation.test.ts
```

### Backward Compatibility

- Existing `browse_web` tool unchanged
- Existing `evaluate_visual` tool extended with optional parameters
- New features behind feature flags where appropriate
- Chat history analysis only activates when history is present
