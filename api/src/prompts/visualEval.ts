/**
 * Visual Evaluation Prompt Builder
 *
 * Constructs structured prompts for GPT-4o vision to evaluate
 * rendered 3D model images against user requests.
 */

/**
 * Builds the evaluation prompt for GPT-4o vision.
 *
 * @param userPrompt - The original user request describing what they wanted
 * @param hasReferenceImage - Whether a reference image is included for comparison
 * @returns A structured prompt string for the vision model
 */
export function buildEvaluationPrompt(
  userPrompt: string,
  hasReferenceImage: boolean
): string {
  const basePrompt = `You are a 3D model quality evaluator. Your task is to evaluate how well a generated 3D model matches the user's original request.

## User's Original Request
"${userPrompt}"

## Evaluation Instructions

Analyze the provided image(s) of the 3D model and evaluate:

1. **Overall Match (Score 1-10)**: How well does the model match what the user requested?
   - 1-3: Poor match, major elements missing or wrong
   - 4-6: Partial match, some elements correct but significant issues
   - 7-8: Good match, minor issues only
   - 9-10: Excellent match, accurately represents the request

2. **Issues**: List specific problems you observe with:
   - **Shape**: Is the overall shape correct? Are there missing or extra parts?
   - **Proportions**: Are the relative sizes of components correct?
   - **Features**: Are requested details and features present and accurate?

3. **Code-Level Suggestions**: For each issue, suggest specific fixes that could be made in the build123d Python code, such as:
   - Parameter adjustments (e.g., "Increase width parameter from 20mm to 40mm")
   - Missing operations (e.g., "Add fillet to top edges")
   - Structural changes (e.g., "Use Cylinder instead of Box for the handle")

${hasReferenceImage ? getReferenceComparisonInstructions() : ''}
## Output Format

Respond with a JSON object in exactly this format:
\`\`\`json
{
  "score": <number 1-10>,
  "issues": [
    "<specific issue 1>",
    "<specific issue 2>"
  ],
  "suggestions": [
    "<code-level fix suggestion 1>",
    "<code-level fix suggestion 2>"
  ]
}
\`\`\`

If the model looks correct with no issues, return an empty array for issues and suggestions.
Provide your evaluation as valid JSON only, with no additional text outside the JSON block.`;

  return basePrompt;
}

/**
 * Returns additional instructions for reference image comparison.
 */
function getReferenceComparisonInstructions(): string {
  return `## Reference Image Comparison

A reference image has been provided by the user. In addition to evaluating against the text description:

1. **Compare to Reference**: Evaluate how closely the generated model matches the reference image
2. **Reference Similarity**: Consider shape, proportions, and key features from the reference
3. **Weight Reference Heavily**: The reference image should be weighted significantly in your score - if the model doesn't resemble the reference, the score should reflect this even if it matches the text description

Note any specific differences between the generated model and the reference image in your issues list.

`;
}
