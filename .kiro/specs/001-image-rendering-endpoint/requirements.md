# Requirements Document

## Introduction

This feature enables the Chat3D system to render PNG images of 3D models from multiple viewing angles. These images will be used by vision models to evaluate the quality and correctness of AI-generated 3D models, forming the foundation of a visual feedback loop. The system will leverage headless Three.js rendering with Puppeteer to convert existing STL output into PNG images server-side.

## Glossary

- **Image_Renderer**: A server-side service that converts 3D model data (STL) into PNG images using headless browser rendering
- **Build123d_Service**: The existing FastAPI Python service that executes build123d code and generates STEP/STL files
- **Express_API**: The Node.js/Express backend that proxies requests between the frontend and build123d service
- **Viewing_Angle**: A predefined camera position for rendering (front, top, isometric)
- **STL_Data**: Binary mesh data in STL format, base64 encoded for transport
- **Render_Image_Response**: The API response containing rendered PNG images from multiple angles

## Requirements

### Requirement 1: PNG Image Generation from STL

**User Story:** As a vision model integration, I want to receive PNG images of 3D models, so that I can evaluate the visual quality and correctness of generated shapes.

#### Acceptance Criteria

1. WHEN the Image_Renderer receives valid STL data, THE Image_Renderer SHALL generate PNG images from three viewing angles: front, top, and isometric
2. WHEN rendering images, THE Image_Renderer SHALL produce images at a configurable resolution with a default of 512x512 pixels
3. WHEN rendering is complete, THE Image_Renderer SHALL return base64-encoded PNG data for each viewing angle
4. IF the STL data is invalid or empty, THEN THE Image_Renderer SHALL return an error response with a descriptive message

### Requirement 2: Image Rendering API Endpoint

**User Story:** As a client application, I want to call an API endpoint to render images from build123d code, so that I can obtain visual representations of 3D models.

#### Acceptance Criteria

1. THE Express_API SHALL expose a `POST /api/render/image` endpoint that accepts build123d code
2. WHEN the endpoint receives a request, THE Express_API SHALL first render the code to STL using the Build123d_Service
3. WHEN STL generation succeeds, THE Express_API SHALL pass the STL data to the Image_Renderer for PNG generation
4. WHEN image rendering succeeds, THE Express_API SHALL return a response with format: `{ success: boolean, images: [{ angle: string, content: string }] }`
5. IF any step in the pipeline fails, THEN THE Express_API SHALL return an error response with `{ success: false, message: string }`

### Requirement 3: Headless Three.js Rendering Service

**User Story:** As a system architect, I want to use headless Three.js rendering, so that I can reuse the existing STL rendering pipeline and maintain consistency with the frontend viewer.

#### Acceptance Criteria

1. THE Image_Renderer SHALL use Puppeteer to run a headless browser for Three.js rendering
2. THE Image_Renderer SHALL load STL data and render it using the same lighting and material settings as the frontend ModelViewer
3. WHEN rendering from the front angle, THE Image_Renderer SHALL position the camera at (0, 0, distance) looking at the model center
4. WHEN rendering from the top angle, THE Image_Renderer SHALL position the camera at (0, distance, 0) looking down at the model center
5. WHEN rendering from the isometric angle, THE Image_Renderer SHALL position the camera at (distance, distance, distance) looking at the model center
6. THE Image_Renderer SHALL automatically calculate camera distance based on model bounding box to ensure the entire model is visible

### Requirement 4: Error Handling and Graceful Degradation

**User Story:** As a system operator, I want robust error handling, so that failures in image rendering don't crash the service and provide useful diagnostic information.

#### Acceptance Criteria

1. IF Puppeteer fails to launch or crashes, THEN THE Image_Renderer SHALL return an error response and log the failure details
2. IF rendering times out (exceeds 30 seconds), THEN THE Image_Renderer SHALL terminate the render and return a timeout error
3. IF the STL data cannot be parsed, THEN THE Image_Renderer SHALL return an error indicating invalid model data
4. WHEN an error occurs, THE Express_API SHALL return HTTP 400 for client errors and HTTP 500 for server errors
