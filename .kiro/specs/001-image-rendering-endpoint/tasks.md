# Implementation Plan: Image Rendering Endpoint

## Overview

This plan implements a PNG image rendering system that converts build123d code into multi-angle PNG images via headless Three.js rendering. The implementation builds on the existing STL generation pipeline and adds Puppeteer-based server-side rendering.

## Tasks

- [x] 1. Set up dependencies and project structure
  - [x] 1.1 Install Puppeteer and required dependencies in the API project
    - Add `puppeteer` package to api/package.json
    - Update Dockerfile to include Chromium dependencies
    - _Requirements: 3.1_
  - [x] 1.2 Create the Three.js HTML rendering template
    - Create `api/src/templates/stlRenderer.html` with Three.js scene setup
    - Include STLLoader, lighting matching ModelViewer, and screenshot capture
    - Support camera positioning for front, top, and isometric angles
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 2. Implement the Image Renderer service
  - [x] 2.1 Create the imageRenderer service module
    - Create `api/src/services/imageRenderer.ts`
    - Implement `renderStlToImages()` function that launches Puppeteer
    - Load HTML template, inject STL data, capture screenshots from 3 angles
    - Return base64-encoded PNG images
    - _Requirements: 1.1, 1.2, 1.3, 3.1_
  - [x] 2.2 Implement error handling and timeout logic
    - Add 30-second render timeout
    - Handle Puppeteer launch failures gracefully
    - Handle invalid STL data with descriptive errors
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 2.3 Write unit tests for imageRenderer service
    - Test successful rendering with valid STL
    - Test error handling for invalid STL
    - Test timeout behavior
    - Mock Puppeteer for fast tests
    - _Requirements: 1.1, 1.4, 4.1, 4.2_

- [x] 3. Implement the Express API route
  - [x] 3.1 Create the renderImage route handler
    - Create `api/src/routes/renderImage.ts`
    - Implement `POST /api/render/image` endpoint
    - Add Zod validation for request body (code, filename, width, height)
    - _Requirements: 2.1_
  - [x] 3.2 Implement the orchestration logic
    - Call build123d service to generate STL from code
    - Extract STL file from response
    - Pass STL to imageRenderer service
    - Return formatted response with images array
    - _Requirements: 2.2, 2.3, 2.4_
  - [x] 3.3 Implement error handling and HTTP status codes
    - Return HTTP 400 for client errors (invalid input, bad code)
    - Return HTTP 500 for server errors (Puppeteer crash, timeout)
    - Include descriptive error messages
    - _Requirements: 2.5, 4.4_
  - [x] 3.4 Register the route in the Express app
    - Add route to `api/src/index.ts`
    - Apply authentication middleware
    - _Requirements: 2.1_
  - [x] 3.5 Write unit tests for renderImage route
    - Test input validation
    - Test successful render response format
    - Test error response format
    - Mock build123d and imageRenderer services
    - _Requirements: 2.1, 2.4, 2.5_

- [x] 4. Checkpoint - Verify core functionality
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Integration and Docker configuration
  - [x] 5.1 Update API Dockerfile for Puppeteer support
    - Add Chromium and required system libraries
    - Configure Puppeteer to use system Chromium
    - _Requirements: 3.1_
  - [x] 5.2 Write integration tests
    - Test full pipeline: code → STL → PNG
    - Test with simple shapes (cube, sphere)
    - Verify PNG output is valid and non-empty
    - _Requirements: 1.1, 2.2, 2.3_

- [x] 6. Final checkpoint - End-to-end verification
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- All tasks including tests are required for comprehensive coverage
- Each task references specific requirements for traceability
- The implementation reuses the existing STL pipeline from build123d service
- Puppeteer requires additional system dependencies in Docker
- Example-based tests are used per workspace guidelines (API response format validation doesn't benefit from random data)
