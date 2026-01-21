# Requirements Document

## Introduction

This document specifies requirements for making the Chat3D 3D model generation agent smarter and more context-aware. The current agent generates code immediately without considering conversation history, cannot ask clarifying questions, and has no ability to search the web for reference information when no explicit URL is provided. These enhancements will enable more intelligent refinement of models across conversation turns, better handling of ambiguous requests, and automatic research capabilities.

## Glossary

- **Agent**: The AI-powered code generation system that creates build123d Python code from natural language descriptions
- **Chat_History**: The sequence of user messages and agent responses within a single conversation session
- **Refinement_Request**: A user message that asks to modify an existing model rather than create a new one
- **Clarifying_Question**: A question the Agent asks the user to resolve ambiguity before generating code
- **Tavily_API**: A web search API service that returns relevant search results including descriptions and images
- **Context_Analyzer**: A component that analyzes chat history to determine user intent and what should change vs stay the same
- **Contextual_Evaluation**: Visual evaluation that considers the intended changes from conversation context, not just the raw prompt
- **ScraperAPI**: The existing web scraping service used by browse_web tool for fetching specific URLs

## Requirements

### Requirement 1: Chat History Analysis

**User Story:** As a user, I want the agent to understand the full conversation context, so that when I ask for refinements, it knows what to change and what to preserve.

#### Acceptance Criteria

1. WHEN a user sends a message in an existing conversation, THE Context_Analyzer SHALL analyze all previous messages to determine if this is a new model request or a refinement request
2. WHEN a refinement request is detected, THE Context_Analyzer SHALL identify which aspects of the current model should change based on the user's message
3. WHEN a refinement request is detected, THE Context_Analyzer SHALL identify which aspects of the current model should remain unchanged
4. WHEN generating code for a refinement, THE Agent SHALL use the previous code as a starting point rather than generating from scratch
5. WHEN the chat history contains multiple iterations, THE Agent SHALL track the evolution of the model to understand cumulative changes

### Requirement 2: Clarifying Questions

**User Story:** As a user, I want the agent to ask me questions when my request is unclear, so that I get a model that matches my intent rather than the agent's assumptions.

#### Acceptance Criteria

1. WHEN a user request is ambiguous or lacks critical details, THE Agent SHALL ask a clarifying question instead of making assumptions
2. WHEN asking a clarifying question, THE Agent SHALL explain what information is needed and why
3. WHEN the user provides an answer to a clarifying question, THE Agent SHALL incorporate that answer and proceed with generation
4. WHEN a request contains multiple possible interpretations, THE Agent SHALL present the options and ask the user to choose
5. IF the user explicitly requests immediate generation despite ambiguity, THEN THE Agent SHALL proceed with reasonable defaults and explain the assumptions made

### Requirement 3: Web Research with Tavily

**User Story:** As a user, I want the agent to automatically search the web for reference information when I mention something it might not know, so that it can generate more accurate models.

#### Acceptance Criteria

1. WHEN a user request references a real-world object, product, or design without providing a URL, THE Agent SHALL use Tavily_API to search for relevant information
2. WHEN searching with Tavily_API, THE Agent SHALL formulate an effective search query based on the user's request
3. WHEN Tavily_API returns results, THE Agent SHALL extract relevant descriptions and image URLs from the results
4. WHEN relevant images are found, THE Agent SHALL use them as reference for visual evaluation
5. WHEN no relevant results are found, THE Agent SHALL inform the user and proceed with best-effort generation
6. THE Agent SHALL NOT use Tavily_API when the user has already provided a specific reference URL

### Requirement 4: Contextual Evaluation

**User Story:** As a user, I want the visual evaluation to understand what I asked to change, so that refinements are judged on whether they achieved the intended modification.

#### Acceptance Criteria

1. WHEN evaluating a refinement request, THE Contextual_Evaluation SHALL compare the new model against the intended changes, not just the raw prompt
2. WHEN evaluating a refinement, THE Contextual_Evaluation SHALL verify that requested changes were made
3. WHEN evaluating a refinement, THE Contextual_Evaluation SHALL verify that aspects not mentioned in the refinement request remain similar to the previous model
4. WHEN the evaluation prompt is constructed, THE Agent SHALL include context about what should change and what should stay the same
5. IF the refinement breaks previously working aspects, THEN THE Contextual_Evaluation SHALL flag this as an issue

### Requirement 5: Integration with Existing Tools

**User Story:** As a developer, I want the new capabilities to integrate cleanly with existing tools, so that the system remains maintainable.

#### Acceptance Criteria

1. THE search_web tool (Tavily) SHALL coexist with the existing browse_web tool (ScraperAPI)
2. WHEN a specific URL is provided, THE Agent SHALL use browse_web to fetch that URL
3. WHEN no URL is provided but web research is needed, THE Agent SHALL use search_web to find relevant information
4. THE Agent SHALL be able to use search_web results to find URLs, then browse_web to fetch detailed content
5. WHEN the Agent uses search_web, THE Agent SHALL log the search query and results for debugging

