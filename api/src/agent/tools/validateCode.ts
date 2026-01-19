import { tool } from '@strands-agents/sdk';
import { z } from 'zod';

const BUILD123D_URL = process.env.BUILD123D_URL || 'http://build123d:80';

export const validateCode = tool({
  name: 'validate_code',
  description: 'Render build123d code to verify it works. If validation fails, you MUST call search_docs to find the correct syntax before trying again. Do not guess.',
  inputSchema: z.object({
    code: z.string().describe('The build123d Python code to validate')
  }),
  callback: async (input) => {
    console.log(`[Tool:validate_code] Validating via render (${input.code.length} chars)`);
    
    // Use render endpoint with exports appended (same as actual render)
    const wrappedCode = `${input.code}

export_step(root_part, "validate.step")
`;
    
    const response = await fetch(`${BUILD123D_URL}/render/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: wrappedCode, filename: 'validate' })
    });
    
    const result = await response.json() as { success: boolean; message?: string };
    console.log(`[Tool:validate_code] Result: ${result.success ? 'success' : 'error: ' + result.message}`);
    return {
      success: result.success,
      error: result.success ? null : (result.message ?? 'Unknown error')
    };
  }
});
