# Requirements Document

## Introduction

This feature enables users to upload reference images directly through the chat interface to guide 3D model generation. Currently, users can only provide a URL to a reference image. This enhancement allows drag-and-drop or click-to-upload functionality, providing a more intuitive way to share visual references that improve generation quality for complex shapes.

## Glossary

- **Reference_Image**: A user-uploaded image (PNG, JPG, or WebP) used as visual guidance for 3D model generation
- **Image_Upload_Service**: The backend service responsible for receiving, validating, and storing uploaded images
- **Chat_Input**: The frontend component where users type messages and can attach images
- **Visual_Evaluation_Service**: The existing service that compares generated models against reference images
- **Image_Preview**: A thumbnail display of the uploaded image before sending
- **Upload_Endpoint**: The API endpoint (`POST /api/upload/image`) that handles image uploads

## Requirements

### Requirement 1: Image Upload Interface

**User Story:** As a user, I want to upload reference images through the chat input, so that I can provide visual guidance for 3D model generation without needing to host images elsewhere.

#### Acceptance Criteria

1. WHEN a user drags an image file over the chat input area, THE Chat_Input SHALL display a visual drop zone indicator
2. WHEN a user drops a valid image file (PNG, JPG, or WebP), THE Chat_Input SHALL accept the file and display a preview thumbnail
3. WHEN a user clicks an upload button in the chat input, THE Chat_Input SHALL open a file picker dialog filtered to image types
4. WHEN a user selects a valid image file from the file picker, THE Chat_Input SHALL accept the file and display a preview thumbnail
5. WHEN a user uploads an invalid file type, THE Chat_Input SHALL display an error message and reject the file
6. WHEN a preview thumbnail is displayed, THE Chat_Input SHALL provide a button to remove the attached image
7. WHEN a user removes an attached image, THE Chat_Input SHALL clear the preview and allow a new image to be attached

### Requirement 2: Image Upload Endpoint

**User Story:** As a system, I want to receive and store uploaded images temporarily, so that they can be used during the generation process.

#### Acceptance Criteria

1. WHEN the Upload_Endpoint receives a valid image file, THE Image_Upload_Service SHALL store the image and return a unique image identifier
2. WHEN the Upload_Endpoint receives a file exceeding the size limit (10MB), THE Image_Upload_Service SHALL reject the upload with an appropriate error
3. WHEN the Upload_Endpoint receives an unsupported file type, THE Image_Upload_Service SHALL reject the upload with an appropriate error
4. WHEN the Upload_Endpoint successfully stores an image, THE Image_Upload_Service SHALL return a URL that can be used to retrieve the image
5. IF the image storage fails, THEN THE Image_Upload_Service SHALL return an error response with details

### Requirement 3: Reference Image in Generation

**User Story:** As a user, I want my uploaded reference image to be used during model generation, so that the AI can create models that match my visual reference.

#### Acceptance Criteria

1. WHEN a user sends a message with an attached image, THE Chat_Input SHALL first upload the image and obtain a reference URL
2. WHEN starting generation with a reference image, THE Chat_Input SHALL include the reference URL in the generation request
3. WHEN a message with an image is sent, THE Chat_Input SHALL display the message in the chat history with the image visible
4. WHEN the generation agent receives a reference URL, THE Agent SHALL use it for visual comparison during evaluation

### Requirement 4: Visual Evaluation with Reference

**User Story:** As a system, I want to compare generated models against user-provided reference images, so that generation quality can be evaluated based on visual similarity.

#### Acceptance Criteria

1. WHEN evaluating a generated model with a reference image, THE Visual_Evaluation_Service SHALL compare the rendered model to the reference image
2. WHEN comparing to a reference image, THE Visual_Evaluation_Service SHALL assess how well the generated model matches the reference
3. WHEN a reference image is provided, THE Visual_Evaluation_Service SHALL weight reference similarity in the overall evaluation score

### Requirement 5: Image Retrieval

**User Story:** As a system, I want to retrieve stored images by their identifier, so that they can be displayed in the chat and used during evaluation.

#### Acceptance Criteria

1. WHEN a valid image identifier is requested, THE Image_Upload_Service SHALL return the image data with appropriate content type
2. WHEN an invalid or expired image identifier is requested, THE Image_Upload_Service SHALL return a 404 error
3. THE Image_Upload_Service SHALL serve images with appropriate caching headers
