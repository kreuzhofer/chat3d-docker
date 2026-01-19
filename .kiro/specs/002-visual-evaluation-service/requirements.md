# Requirements Document

## Introduction

This feature creates a Visual Evaluation Service that uses GPT-4o vision capabilities to evaluate rendered PNG images of 3D models against the original user prompt. The service determines how well a generated model matches what the user requested, identifies specific issues with shape, proportions, and features, and suggests code-level fixes. This evaluation drives the iterative generation loop that enables the AI to see and correct its own work—the core innovation of Chat3D.

## Glossary

- **Visual_Evaluator**: A service that sends rendered model images to GPT-4o vision for quality assessment
- **Evaluation_Result**: A structured response containing score, issues, suggestions, and correctness determination
- **Reference_Image**: An optional user-provided image to compare the generated model against
- **Model_Images**: Base64-encoded PNG images of the 3D model from multiple viewing angles (front, top, isometric)
- **Evaluation_Prompt**: The structured prompt sent to GPT-4o vision describing the evaluation criteria
- **Quality_Score**: A numeric rating from 1-10 indicating how well the model matches the request

## Requirements

### Requirement 1: Visual Model Evaluation

**User Story:** As an iterative generation loop, I want to evaluate rendered model images against the original prompt, so that I can determine if the model needs further refinement.

#### Acceptance Criteria

1. WHEN the Visual_Evaluator receives a prompt and Model_Images, THE Visual_Evaluator SHALL send them to GPT-4o vision for evaluation
2. WHEN evaluation completes, THE Visual_Evaluator SHALL return an Evaluation_Result containing: score (1-10), issues array, suggestions array, and looksCorrect boolean
3. WHEN the Quality_Score is 7 or higher and no critical issues exist, THE Visual_Evaluator SHALL set looksCorrect to true
4. WHEN the Quality_Score is below 7 or critical issues exist, THE Visual_Evaluator SHALL set looksCorrect to false
5. THE Visual_Evaluator SHALL analyze all provided viewing angles to form a comprehensive assessment

### Requirement 2: Structured Evaluation Prompt

**User Story:** As a system architect, I want a well-designed evaluation prompt, so that GPT-4o vision provides consistent and actionable feedback.

#### Acceptance Criteria

1. THE Evaluation_Prompt SHALL include the original user request for context
2. THE Evaluation_Prompt SHALL instruct the vision model to score from 1-10 how well the model matches the request
3. THE Evaluation_Prompt SHALL instruct the vision model to list specific issues with shape, proportions, and features
4. THE Evaluation_Prompt SHALL instruct the vision model to suggest code-level fixes for identified issues
5. THE Evaluation_Prompt SHALL request output in a structured JSON format for reliable parsing

### Requirement 3: Reference Image Comparison

**User Story:** As a user who uploaded a reference image, I want the evaluation to compare my generated model against my reference, so that I get feedback on how closely it matches.

#### Acceptance Criteria

1. WHEN a Reference_Image is provided, THE Visual_Evaluator SHALL include it in the evaluation request
2. WHEN a Reference_Image is provided, THE Evaluation_Prompt SHALL instruct the vision model to compare the generated model to the reference
3. WHEN comparing to a Reference_Image, THE Visual_Evaluator SHALL weight reference similarity in the Quality_Score
4. IF no Reference_Image is provided, THEN THE Visual_Evaluator SHALL evaluate based solely on the prompt description

### Requirement 4: Evaluation Response Parsing

**User Story:** As a consuming service, I want reliably parsed evaluation responses, so that I can programmatically act on the feedback.

#### Acceptance Criteria

1. THE Visual_Evaluator SHALL parse GPT-4o vision responses into a typed Evaluation_Result structure
2. IF the response cannot be parsed as valid JSON, THEN THE Visual_Evaluator SHALL attempt to extract structured data from the text
3. IF parsing fails completely, THEN THE Visual_Evaluator SHALL return a default result with looksCorrect=false and an error message in issues
4. THE Visual_Evaluator SHALL validate that score is within the 1-10 range, clamping if necessary

### Requirement 5: Error Handling

**User Story:** As a system operator, I want robust error handling, so that evaluation failures don't crash the generation loop and provide useful diagnostics.

#### Acceptance Criteria

1. IF the OpenAI API call fails, THEN THE Visual_Evaluator SHALL return an error result with looksCorrect=false and the error details in issues
2. IF the API call times out (exceeds 60 seconds), THEN THE Visual_Evaluator SHALL return a timeout error result
3. WHEN an error occurs, THE Visual_Evaluator SHALL log the failure details for debugging
4. THE Visual_Evaluator SHALL not throw exceptions that would crash the calling service

