# Requirements Document

## Introduction

This document defines the requirements for implementing a chat-based UI for Chat3D. The chat interface replaces the simple prompt textbox with a conversational interface that shows real-time agent progress during model generation. Users can see agent thinking, tool calls, iteration results, rendered images, and code—all as chat messages.

This feature is the UX that enables collaborative design sessions. Instead of waiting blindly for generation to complete, users see each step unfold and can inject steering messages to guide the AI when it's going in the wrong direction.

## Glossary

- **Chat_Message**: A single message in the chat interface, with a type determining its rendering
- **Chat_Panel**: The scrollable container displaying chat messages with an input field at the bottom
- **Message_Type**: The category of a chat message (user, agent-thinking, agent-image, agent-code, agent-complete)
- **Generation_Stream**: The SSE connection providing real-time events from the streaming API
- **Steering_Input**: A user message sent during active generation to guide the agent
- **Chat_History**: The collection of messages from the current session, stored in component state

## Requirements

### Requirement 1: Chat Message Component

**User Story:** As a user, I want to see different types of messages rendered appropriately, so that I can understand what the agent is doing.

#### Acceptance Criteria

1. THE Chat_Message component SHALL render `user` type messages as right-aligned bubbles with user styling
2. THE Chat_Message component SHALL render `agent-thinking` type messages as left-aligned bubbles showing the agent's reasoning text
3. THE Chat_Message component SHALL render `agent-image` type messages with the image displayed inline at a reasonable size
4. THE Chat_Message component SHALL render `agent-code` type messages with syntax highlighting for the code content
5. THE Chat_Message component SHALL render `agent-complete` type messages showing the final result summary
6. WHEN rendering `agent-iteration` type messages, THE Chat_Message component SHALL display iteration progress (e.g., "Iteration 3/10 - Score: 6/10")
7. THE Chat_Message component SHALL display a timestamp for each message

### Requirement 2: Chat Panel Component

**User Story:** As a user, I want a scrollable chat interface, so that I can see the conversation history and type new messages.

#### Acceptance Criteria

1. THE Chat_Panel component SHALL display messages in a scrollable list container
2. WHEN a new message is added, THE Chat_Panel component SHALL auto-scroll to the bottom to show the latest message
3. THE Chat_Panel component SHALL include an input field at the bottom for typing messages
4. THE Chat_Panel component SHALL include a send button to submit messages
5. WHEN the user presses Enter in the input field, THE Chat_Panel component SHALL submit the message
6. WHILE generation is not active, THE Chat_Panel component SHALL show the input as a prompt field with "Generate" action
7. WHILE generation is active, THE Chat_Panel component SHALL show the input as a steering field with "Send" action

### Requirement 3: Generation Stream Hook

**User Story:** As a developer, I want a React hook to manage SSE connections, so that I can easily consume streaming events in components.

#### Acceptance Criteria

1. THE useGenerationStream hook SHALL connect to the SSE endpoint when generation starts
2. THE useGenerationStream hook SHALL parse incoming SSE events into typed Chat_Message objects
3. THE useGenerationStream hook SHALL expose the current connection status (idle, connecting, streaming, complete, error)
4. THE useGenerationStream hook SHALL handle connection errors and expose error state
5. WHEN the SSE connection drops unexpectedly, THE useGenerationStream hook SHALL attempt reconnection with the session ID
6. THE useGenerationStream hook SHALL provide a function to start a new generation with a prompt
7. THE useGenerationStream hook SHALL provide a function to send steering messages during generation
8. WHEN generation completes, THE useGenerationStream hook SHALL close the SSE connection and update status

### Requirement 4: Studio Page Refactoring

**User Story:** As a user, I want the studio page to use the chat interface, so that I can have a conversational experience while generating models.

#### Acceptance Criteria

1. THE Studio_Page SHALL replace the prompt input box with the Chat_Panel component
2. THE Studio_Page SHALL maintain the 3D viewer component showing the current model
3. THE Studio_Page SHALL maintain the parameter panel for adjusting model parameters
4. WHEN an iteration event contains rendered images, THE Studio_Page SHALL update the 3D viewer with the latest model
5. WHEN generation completes, THE Studio_Page SHALL update the parameter panel with extracted parameters from the final code
6. THE Studio_Page SHALL display the chat panel and 3D viewer in a responsive layout

### Requirement 5: Steering Input

**User Story:** As a user, I want to send comments during generation, so that I can guide the AI if it's going in the wrong direction.

#### Acceptance Criteria

1. WHILE generation is active, THE Chat_Panel component SHALL enable the steering input field
2. WHEN a user submits a steering message, THE System SHALL send it to the `/api/generate/message` endpoint
3. WHEN a steering message is sent, THE Chat_Panel component SHALL display it as a user message in the chat
4. IF the steering message fails to send, THEN THE System SHALL display an error indicator on the message
5. THE steering input field SHALL have placeholder text indicating its purpose (e.g., "Add a comment to guide the AI...")

### Requirement 6: Chat History Management

**User Story:** As a user, I want my chat history preserved during a session, so that I can review the conversation.

#### Acceptance Criteria

1. THE System SHALL store chat messages in React state during the session
2. WHEN the user starts a new generation, THE System SHALL clear the previous chat history
3. THE System SHALL provide a "New Chat" button to manually clear history and start fresh
4. THE System SHOULD persist chat history to localStorage for recovery after page refresh
5. WHEN loading from localStorage, THE System SHALL restore the chat history if a session was in progress

