/**
 * Streaming module barrel export
 * 
 * This module provides real-time SSE streaming infrastructure for agent generation progress.
 * 
 * @module streaming
 */

// Types
export * from './types';

// Core classes
export { SSEWriter } from './sseWriter';
export { SessionStore } from './sessionStore';
export { StreamingEventEmitter } from './eventEmitter';
export { EventFilter, defaultFilterConfig } from './eventFilter';
export type { EventFilterConfig } from './eventFilter';
