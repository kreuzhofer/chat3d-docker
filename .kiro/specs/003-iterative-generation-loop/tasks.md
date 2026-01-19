# Implementation Plan: Iterative Generation Loop

## Overview

This plan implements the iterative generation loop that enables the Chat3D agent to use visual feedback for self-correction. The implementation adds a new `evaluateVisual` tool, updates the agent system prompt, and tracks iteration state to enforce limits and return the best result.

## Tasks

- [x] 1. Create IterationTracker class
  - [x] 1.1 Create `api/src/agent/iterationTracker.ts` with IterationTracker class
    - Implement `recordAttempt()` to add attempts with auto-incrementing number and timestamp
    - Implement `getState()` to return current iteration state
    - Implement `getBestAttempt()` to return highest-scored validated attempt
    - Implement `shouldContinue()` with logic: false if count >= 10 OR (score >= 8 AND looksCorrect)
    - Implement `getStopReason()` to return 'quality_achieved', 'max_iterations', or 'in_progress'
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 1.2 Write unit tests for IterationTracker
    - Test attempt counting increments correctly
    - Test stops at 10 iterations
    - Test stops when score >= 8 and looksCorrect
    - Test getBestAttempt returns highest score among validated
    - Test handles all-failed-validation case
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

  - [x] 1.3 Write property test for iteration counting
    - **Property 3: Iteration Counting**
    - **Validates: Requirements 3.1**

  - [x] 1.4 Write property test for stopping conditions
    - **Property 4: Stopping Conditions**
    - **Validates: Requirements 3.2, 3.3**

  - [x] 1.5 Write property test for best attempt tracking
    - **Property 5: Best Attempt Tracking**
    - **Validates: Requirements 3.4**

- [x] 2. Create evaluateVisual tool
  - [x] 2.1 Create `api/src/agent/tools/evaluateVisual.ts`
    - Define tool with name 'evaluate_visual' and description for agent
    - Input schema: code (string), prompt (string), referenceUrl (optional string)
    - Call image rendering endpoint (`/api/render/image`) with code
    - On render success, call visual evaluation service with images and prompt
    - Include reference image in evaluation if referenceUrl provided
    - Return EvaluateVisualResult with score, issues, suggestions, looksCorrect
    - Handle errors: return `{ success: false, score: 1, error: message }`
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 2.2 Export evaluateVisual from `api/src/agent/tools/index.ts`
    - Add export for the new tool
    - _Requirements: 1.1_

  - [x] 2.3 Write unit tests for evaluateVisual tool
    - Test calls image renderer with correct code
    - Test calls visual evaluator with images and prompt
    - Test includes reference image when URL provided
    - Test returns correct structure on success
    - Test returns error result when rendering fails
    - Test returns error result when evaluation fails
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

  - [x] 2.4 Write property test for tool response structure
    - **Property 2: Tool Response Structure**
    - **Validates: Requirements 1.4**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Update agent system prompt
  - [x] 4.1 Update `api/src/agent/prompts.ts` with visual evaluation workflow
    - Add step 7: "AFTER validation succeeds, call evaluate_visual to see how well the model matches"
    - Add step 8: "If visual score < 7 or issues found, analyze feedback and modify code"
    - Add step 9: "Repeat until score >= 8 with no critical issues, or 10 total iterations reached"
    - Add VISUAL FEEDBACK RULES section with guidance on using feedback
    - Update MAX_ATTEMPTS reference to clarify it's total iterations
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

  - [x] 4.2 Write unit tests for system prompt content
    - Test prompt contains evaluate_visual workflow instructions
    - Test prompt contains score threshold instructions
    - Test prompt contains max iterations limit (10)
    - Test prompt contains visual feedback analysis instructions
    - _Requirements: 2.1, 2.2, 2.3, 2.4_

- [x] 5. Update generateWithAgent function
  - [x] 5.1 Update `api/src/agent/index.ts` with iteration support
    - Add evaluateVisual to agent tools array
    - Create IterationTracker instance for each generation
    - Update GenerateResult interface with new fields: visualScore, totalIterations, stopReason, iterationHistory, finalImages
    - Pass iteration context to agent (prompt, referenceUrl, tracker)
    - After agent completes, extract results from tracker
    - Set stopReason based on tracker state
    - Include iteration history in response
    - Include final images if visual evaluation succeeded
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 5.2 Write unit tests for generateWithAgent iteration support
    - Test returns correct GenerateResult structure
    - Test includes iteration history
    - Test sets correct stopReason for quality_achieved
    - Test sets correct stopReason for max_iterations
    - Test includes final images when visual evaluation succeeded
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_

  - [x] 5.3 Write property test for response structure completeness
    - **Property 6: Response Structure Completeness**
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3**

  - [x] 5.4 Write property test for stop reason accuracy
    - **Property 7: Stop Reason Accuracy**
    - **Validates: Requirements 5.4**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Integration testing
  - [x] 7.1 Write integration tests for full iteration loop
    - Test agent iterates on visual feedback (mock services)
    - Test iteration stops at quality threshold
    - Test iteration stops at max iterations
    - Test quality improves across iterations (mock improving scores)
    - Test handles complex prompts that need multiple iterations
    - _Requirements: 1.1, 1.2, 2.1, 3.2, 3.3, 5.4_

- [x] 8. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks including tests are required for comprehensive coverage
- This implementation depends on Milestone 1 (Image Rendering Endpoint) and Milestone 2 (Visual Evaluation Service)
- The agent uses Strands SDK which handles the conversation loop - we inject tools and prompts
- Property tests use fast-check with `{ numRuns: 3-5 }` per workspace guidelines
- All tests should mock external services (image renderer, visual evaluator, OpenAI)
