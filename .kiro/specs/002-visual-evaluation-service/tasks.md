# Implementation Plan: Visual Evaluation Service

## Overview

This plan implements a Visual Evaluation Service that uses GPT-4o vision to assess rendered 3D model images against user prompts. The implementation follows the existing patterns in `api/src/services/llm.ts` and integrates with the OpenAI client already configured in the project.

## Tasks

- [ ] 1. Create evaluation prompt builder
  - [ ] 1.1 Create `api/src/prompts/visualEval.ts` with `buildEvaluationPrompt` function
    - Accept userPrompt string and hasReferenceImage boolean
    - Include instructions for 1-10 scoring
    - Include instructions for listing shape/proportion/feature issues
    - Include instructions for code-level fix suggestions
    - Request JSON output format
    - Add reference comparison instructions when hasReferenceImage is true
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.2, 3.4_

  - [ ] 1.2 Write unit tests for prompt builder
    - Test prompt contains user request text
    - Test prompt includes scoring instructions
    - Test prompt requests JSON format
    - Test reference comparison instructions presence/absence
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.2, 3.4_

- [ ] 2. Create response parser
  - [ ] 2.1 Create `parseEvaluationResponse` function in `api/src/services/visualEval.ts`
    - Parse valid JSON responses into EvaluationResult
    - Implement text extraction fallback for malformed JSON
    - Return error result for complete parse failures
    - Clamp score to 1-10 range
    - Derive looksCorrect from score (true if >= 7)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 1.3, 1.4_

  - [ ] 2.2 Write property test for JSON parsing
    - **Property 6: Valid JSON Parsing**
    - Generate random valid JSON with score/issues/suggestions
    - Verify correct extraction of all fields
    - **Validates: Requirements 4.1**

  - [ ] 2.3 Write property test for score clamping
    - **Property 7: Score Clamping**
    - Generate random scores outside 1-10 range
    - Verify clamping to valid range
    - **Validates: Requirements 4.4**

  - [ ] 2.4 Write property test for looksCorrect derivation
    - **Property 2: looksCorrect Derivation Logic**
    - Generate random scores 1-10
    - Verify looksCorrect = (score >= 7)
    - **Validates: Requirements 1.3, 1.4**

- [ ] 3. Checkpoint - Ensure parsing tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Create visual evaluator service
  - [ ] 4.1 Create `evaluateModel` function in `api/src/services/visualEval.ts`
    - Accept prompt, images array, and optional referenceImage
    - Build vision API request with images as base64 data URLs
    - Include reference image in request when provided
    - Call OpenAI GPT-4o vision API
    - Parse response and return EvaluationResult
    - _Requirements: 1.1, 1.2, 1.5, 3.1_

  - [ ] 4.2 Implement error handling wrapper
    - Catch all exceptions and return error result
    - Handle API timeout (60 second limit)
    - Log errors for debugging
    - Never throw exceptions to caller
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [ ] 4.3 Write unit tests for evaluateModel with mocked OpenAI
    - Test successful evaluation flow
    - Test API error handling
    - Test timeout handling
    - Test reference image inclusion in request
    - _Requirements: 1.1, 3.1, 5.1, 5.2_

  - [ ] 4.4 Write property test for no exceptions
    - **Property 8: No Exceptions Thrown**
    - Generate random inputs (valid and invalid)
    - Verify function returns result without throwing
    - **Validates: Requirements 5.1, 5.4**

- [ ] 5. Export and integrate
  - [ ] 5.1 Export `evaluateModel` from service module
    - Add export to `api/src/services/visualEval.ts`
    - Ensure types are exported for consumers
    - _Requirements: 1.2_

  - [ ] 5.2 Write integration test for full evaluation flow
    - Mock OpenAI to return valid response
    - Call evaluateModel with sample prompt and images
    - Verify complete EvaluationResult structure
    - _Requirements: 1.2_

- [ ] 6. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tests are required for comprehensive coverage
- This service depends on Milestone 1 (Image Rendering Endpoint) for PNG images
- Uses existing OpenAI client pattern from `api/src/services/llm.ts`
- Property tests use fast-check with 5-10 iterations per workspace guidelines
- All tests should mock OpenAI to avoid API costs
