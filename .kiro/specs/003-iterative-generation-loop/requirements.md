# Requirements Document

## Introduction

This document defines the requirements for implementing an iterative generation loop in the Chat3D agent. The loop enables the AI to use visual feedback for self-correction, allowing it to "see" its generated 3D models and iteratively improve them until they meet quality standards or reach a maximum iteration limit.

This is the core innovation of Chat3D—letting the AI evaluate and fix its own work through visual feedback, dramatically improving the quality of generated 3D models.

## Glossary

- **Agent**: The Strands-based AI agent that generates build123d code for 3D models
- **Iteration**: A single cycle of code generation, validation, rendering, and visual evaluation
- **Visual_Evaluation**: The process of using GPT-4o vision to assess rendered model images against the user prompt
- **Evaluation_Score**: A 1-10 quality rating returned by the Visual_Evaluator
- **Iteration_History**: A record of all attempts made during generation, including code, validation results, and visual scores
- **evaluateVisual_Tool**: An agent tool that renders code to images and evaluates them visually
- **Quality_Threshold**: The minimum score (8) required to consider generation successful
- **Max_Iterations**: The maximum number of total iterations (10) before stopping

## Requirements

### Requirement 1: Visual Evaluation Tool

**User Story:** As the agent, I want a tool to render my code and evaluate it visually, so that I can see how well my generated model matches the user's request.

#### Acceptance Criteria

1. WHEN the agent calls the evaluateVisual tool with valid code, THE evaluateVisual_Tool SHALL call the image rendering endpoint to generate PNG images
2. WHEN images are successfully rendered, THE evaluateVisual_Tool SHALL call the visual evaluation service with the images and original prompt
3. WHEN a reference URL was provided by the user, THE evaluateVisual_Tool SHALL include the reference image in the visual evaluation
4. THE evaluateVisual_Tool SHALL return the evaluation score, issues list, suggestions list, and looksCorrect flag to the agent
5. IF the image rendering fails, THEN THE evaluateVisual_Tool SHALL return an error result with score 1 and the error message

### Requirement 2: Agent Workflow Update

**User Story:** As a developer, I want the agent to automatically evaluate its work visually after validation succeeds, so that it can self-correct based on visual feedback.

#### Acceptance Criteria

1. THE Agent system prompt SHALL instruct the agent to call evaluateVisual after code validation succeeds
2. THE Agent system prompt SHALL instruct the agent to analyze visual feedback and modify code if score < 7 or issues are found
3. THE Agent system prompt SHALL instruct the agent to stop iterating when score >= 8 and no critical issues exist
4. THE Agent system prompt SHALL inform the agent of the maximum 10 total iterations limit
5. WHEN the agent receives visual feedback with suggestions, THE Agent SHALL use those suggestions to guide code modifications

### Requirement 3: Iteration State Tracking

**User Story:** As a developer, I want the system to track iteration state, so that we can enforce limits and debug generation issues.

#### Acceptance Criteria

1. THE Iteration_Tracker SHALL count both validation attempts and visual evaluation iterations toward the total
2. WHEN the total iteration count reaches 10, THE Iteration_Tracker SHALL signal the agent to stop and return the best result
3. WHEN the evaluation score >= 8 and looksCorrect is true, THE Iteration_Tracker SHALL signal the agent to stop with success
4. THE Iteration_Tracker SHALL track the best result seen so far (highest score with valid code)
5. IF all iterations fail validation, THEN THE Iteration_Tracker SHALL return the last attempted code with appropriate error status

### Requirement 4: Iteration History

**User Story:** As a developer, I want to see the full iteration history, so that I can debug and understand how the agent improved the model.

#### Acceptance Criteria

1. THE Iteration_History SHALL record each attempt with: attempt number, code, validation result, visual score, and issues
2. THE Iteration_History SHALL be included in the generation response
3. WHEN generation completes, THE Iteration_History SHALL indicate which attempt produced the final result
4. THE Iteration_History SHALL record timestamps for each attempt for performance analysis

### Requirement 5: Generation Response Update

**User Story:** As a client, I want the generation response to include iteration metadata, so that I can understand how the model was generated.

#### Acceptance Criteria

1. THE GenerateResult SHALL include the total number of iterations attempted
2. THE GenerateResult SHALL include the final visual evaluation score
3. THE GenerateResult SHALL include the complete iteration history
4. THE GenerateResult SHALL indicate whether generation stopped due to quality threshold or iteration limit
5. IF generation used visual feedback, THEN THE GenerateResult SHALL include the final rendered images
