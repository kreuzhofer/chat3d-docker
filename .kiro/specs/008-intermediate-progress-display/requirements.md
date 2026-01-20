# Requirements Document

## Introduction

This document defines the requirements for implementing intermediate progress display in Chat3D. This feature enables users to see real-time progress during model generation, including intermediate models that render successfully displayed in the preview pane and agent-generated preview images shown in the chat as they happen.

Additionally, this feature provides the AI agent with an image search capability to find reference images when the user hasn't provided one. This internal tool enriches the agent's understanding of what the result should look like but is not surfaced in the user-facing progress display.

This builds on the existing streaming API (spec 004), chat-based UI (spec 005), visual evaluation service (spec 002), and iterative generation loop (spec 003).

## Glossary

- **Intermediate_Model**: A 3D model generated during an iteration that renders without errors, displayed in the preview pane before generation completes
- **Preview_Image**: An agent-generated image shown in the chat during generation to illustrate progress or concepts
- **Progress_Stream**: The real-time flow of intermediate results from the agent to the UI
- **Image_Search_Tool**: An internal agent tool that searches for images matching a given term to inform the agent's understanding
- **Reference_Image**: A user-provided or agent-discovered image used to guide model generation
- **Renderable_Code**: build123d code that passes validation and produces a valid 3D model without rendering errors

## Requirements

### Requirement 1: Intermediate Model Display

**User Story:** As a user, I want to see intermediate models in the preview pane as they're generated, so that I can observe the agent's progress and provide feedback early.

#### Acceptance Criteria

1. WHEN an iteration produces Renderable_Code, THE System SHALL update the preview pane with the rendered model
2. WHEN a new Intermediate_Model is available, THE System SHALL replace the previous preview with the new model
3. WHILE generation is in progress, THE Preview_Pane SHALL display a visual indicator showing generation is ongoing
4. WHEN the preview is updated with an Intermediate_Model, THE System SHALL display the iteration number and validation status
5. IF an iteration fails validation, THEN THE System SHALL retain the previous Intermediate_Model in the preview pane
6. THE System SHALL only display models that render without errors in the preview pane

### Requirement 2: Chat Preview Images

**User Story:** As a user, I want to see agent-generated preview images in the chat as they happen, so that I can understand the agent's progress visually.

#### Acceptance Criteria

1. WHEN the agent generates a preview image during generation, THE System SHALL display it inline in the chat
2. THE Chat_Panel SHALL render preview images at a reasonable size with click-to-expand functionality
3. WHEN multiple preview images are generated, THE System SHALL display them in chronological order in the chat
4. THE System SHALL display a timestamp with each preview image
5. WHEN a preview image is associated with an iteration, THE System SHALL display the iteration context alongside the image

### Requirement 3: Real-Time Progress Streaming

**User Story:** As a user, I want intermediate results to appear in real-time, so that I don't have to wait until generation completes to see progress.

#### Acceptance Criteria

1. WHEN an Intermediate_Model becomes available, THE System SHALL stream it to the frontend within 500ms
2. WHEN a preview image is generated, THE System SHALL stream it to the chat within 500ms
3. THE Streaming_API SHALL emit a new event type for intermediate model updates
4. THE Streaming_API SHALL emit a new event type for preview images distinct from final iteration images
5. WHILE streaming intermediate results, THE System SHALL maintain the existing event ordering guarantees
6. IF the client disconnects and reconnects, THEN THE System SHALL resume streaming from the current state

### Requirement 4: Image Search Tool

**User Story:** As the AI agent, I want to search for reference images when the user hasn't provided one, so that I can better understand what the result should look like.

#### Acceptance Criteria

1. THE Agent SHALL have access to an Image_Search_Tool that accepts a search query string
2. WHEN the Image_Search_Tool is invoked, THE System SHALL return relevant image URLs matching the search term
3. THE Image_Search_Tool SHALL return image metadata including URL, title, and source
4. WHEN no reference image is provided by the user, THE Agent MAY invoke the Image_Search_Tool to find relevant references
5. THE Image_Search_Tool results SHALL NOT be displayed in the user's progress stream
6. IF the image search fails, THEN THE Agent SHALL continue generation without reference images
7. THE Image_Search_Tool SHALL limit results to a configurable maximum (default 5 images)

### Requirement 5: Progress Indicator UI

**User Story:** As a user, I want clear visual feedback about generation progress, so that I know the system is working and can estimate completion.

#### Acceptance Criteria

1. WHILE generation is active, THE Preview_Pane SHALL display a progress indicator overlay
2. THE Progress_Indicator SHALL show the current iteration number out of maximum iterations
3. WHEN an Intermediate_Model is displayed, THE Progress_Indicator SHALL show the current visual evaluation score if available
4. THE Progress_Indicator SHALL distinguish between validation-in-progress and rendering-in-progress states
5. WHEN generation completes, THE Progress_Indicator SHALL be removed and the final model displayed

### Requirement 6: Intermediate Results Filtering

**User Story:** As a user, I want to only see successful intermediate results, so that I'm not confused by failed attempts.

#### Acceptance Criteria

1. THE System SHALL only stream Intermediate_Models that pass validation to the preview pane
2. THE System SHALL only stream Intermediate_Models that render without errors to the preview pane
3. WHEN an iteration fails, THE System MAY display a brief status message in the chat without showing the failed model
4. THE Agent's internal tool calls (including Image_Search_Tool) SHALL NOT appear in the user's chat stream
5. THE System SHALL filter out internal agent operations from the progress display

