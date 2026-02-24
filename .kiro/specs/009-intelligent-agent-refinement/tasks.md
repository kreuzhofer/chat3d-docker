# Implementation Plan: Intelligent Agent Refinement

## Overview

This implementation plan breaks down the intelligent agent refinement feature into discrete coding tasks. The approach is incremental: first building the foundational components (context analyzer, Tavily tool), then integrating them into the agent, and finally enhancing the evaluation system.

## Tasks

- [x] 1. Implement Context Analyzer
  - [x] 1.1 Create contextAnalyzer.ts with ChatMessage and ContextAnalysis interfaces
    - Define TypeScript interfaces for chat messages and analysis results
    - Implement the analyze() function that uses LLM to classify request type
    - Extract previous code from assistant messages in chat history
    - _Requirements: 1.1, 1.2, 1.3_
  
  - [x] 1.2 Write property test for request type classification
    - **Property 1: Request Type Classification**
    - Generate random chat histories, verify classification returns valid type
    - **Validates: Requirements 1.1**
  
  - [x] 1.3 Write unit tests for context analyzer
    - Test new request detection with various phrasings
    - Test refinement detection with keywords ("make it", "change", "adjust")
    - Test code extraction from chat history
    - _Requirements: 1.1, 1.4_

- [x] 2. Implement Model Evolution Tracking
  - [x] 2.1 Update iterationTracker.ts to track model evolution
    - Add ModelIteration interface with code, prompt, changes, timestamp
    - Add ConversationContext interface for full conversation state
    - Implement methods to add iterations and query evolution history
    - _Requirements: 1.5_
  
  - [x] 2.2 Write property test for model evolution tracking
    - **Property 3: Model Evolution Tracking**
    - Generate N iterations, verify tracker contains exactly N entries
    - **Validates: Requirements 1.5**

- [x] 3. Checkpoint - Context Analysis Complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement Tavily Search Tool
  - [x] 4.1 Create searchWeb.ts with Tavily API integration
    - Define TavilySearchResult and SearchWebOutput interfaces
    - Implement Tavily API client with proper error handling
    - Create the search_web tool using @strands-agents/sdk tool() function
    - Add TAVILY_API_KEY environment variable support
    - _Requirements: 3.1, 3.2, 3.3_
  
  - [x] 4.2 Write property test for Tavily response parsing
    - **Property 6: Tavily Response Parsing Round-Trip**
    - Generate valid API response shapes, verify all fields extracted
    - **Validates: Requirements 3.3**
  
  - [x] 4.3 Write property test for search query derivation
    - **Property 5: Search Query Derivation**
    - Generate requests with product names, verify query contains terms
    - **Validates: Requirements 3.2**
  
  - [x] 4.4 Write property test for search logging
    - **Property 9: Search Logging**
    - Mock search calls, verify log output contains query and result count
    - **Validates: Requirements 5.5**
  
  - [x] 4.5 Export searchWeb tool from tools/index.ts
    - Add export for the new search_web tool
    - _Requirements: 5.1_

- [x] 5. Implement Clarifying Questions System
  - [x] 5.1 Create clarifyingQuestions.ts with question generation logic
    - Define ClarifyingQuestion and ClarificationResult interfaces
    - Implement detectAmbiguity() function to identify unclear requests
    - Implement generateQuestions() to create clarifying questions with reasons
    - Add support for default assumptions when user skips questions
    - _Requirements: 2.1, 2.2, 2.4, 2.5_
  
  - [x] 5.2 Write property test for clarifying question structure
    - **Property 4: Clarifying Question Structure**
    - Generate questions, verify each has question and reason strings
    - **Validates: Requirements 2.2**
  
  - [x] 5.3 Write unit tests for clarifying questions
    - Test question generation for missing dimensions
    - Test question generation for unclear references
    - Test default assumption documentation
    - _Requirements: 2.1, 2.2, 2.5_

- [x] 6. Checkpoint - New Components Complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Enhance Evaluation for Contextual Awareness
  - [x] 7.1 Update evaluateVisual.ts to accept refinement context
    - Add optional isRefinement, intendedChanges, preservedAspects to input schema
    - Update evaluation prompt construction to include change/preserve context
    - Pass reference images from search results to evaluation
    - _Requirements: 4.1, 4.4_
  
  - [x] 7.2 Write property test for evaluation context completeness
    - **Property 8: Evaluation Context Completeness**
    - Generate refinement evaluations, verify context fields present
    - **Validates: Requirements 3.4, 4.1, 4.4**
  
  - [x] 7.3 Write unit tests for contextual evaluation
    - Test evaluation prompt includes intended changes when isRefinement=true
    - Test previous images passed when available
    - _Requirements: 4.1, 4.4_

- [x] 8. Update System Prompt
  - [x] 8.1 Update prompts.ts with enhanced system prompt
    - Add context awareness instructions for refinement handling
    - Add clarifying questions guidance (remove "NEVER ask clarifying questions")
    - Add web research instructions for search_web usage
    - Add refinement workflow steps
    - _Requirements: 1.1, 2.1, 3.1_

- [x] 9. Integrate Components into Agent
  - [x] 9.1 Update agent/index.ts to use new components
    - Import and register search_web tool alongside existing tools
    - Add context analyzer call before agent invocation
    - Pass chat history and previous code to agent context
    - Handle clarifying question flow in generation functions
    - _Requirements: 1.4, 5.1, 5.4_
  
  - [x] 9.2 Write property test for previous code inclusion
    - **Property 2: Previous Code Inclusion for Refinements**
    - Generate refinement contexts, verify previous code in agent input
    - **Validates: Requirements 1.4**
  
  - [x] 9.3 Write property test for URL prevents web search
    - **Property 7: URL Presence Prevents Web Search**
    - Generate requests with URLs, verify search_web not called
    - **Validates: Requirements 3.6**

- [x] 10. Checkpoint - Integration Complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Integration Tests
  - [x] 11.1 Write integration test for refinement flow
    - Create model → request change → verify context passed correctly
    - _Requirements: 1.1, 1.4, 4.1_
  
  - [x] 11.2 Write integration test for web search flow
    - Request with product name → verify Tavily called → verify results used
    - _Requirements: 3.1, 3.3, 3.4_
  
  - [x] 11.3 Write integration test for tool coexistence
    - Verify both browse_web and search_web available and callable
    - _Requirements: 5.1, 5.4_

- [x] 12. Final Checkpoint
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks are required for comprehensive coverage
- Each task references specific requirements for traceability
- Property tests use fast-check with numRuns: 5-10 per workspace guidelines
- The existing browse_web tool remains unchanged for backward compatibility
- New TAVILY_API_KEY environment variable required for search_web tool
