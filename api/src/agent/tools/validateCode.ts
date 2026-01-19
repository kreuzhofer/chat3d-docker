import { tool } from '@strands-agents/sdk';
import { z } from 'zod';

const BUILD123D_URL = process.env.BUILD123D_URL || 'http://build123d:80';

export const validateCode = tool({
  name: 'validate_code',
  description: 'Execute build123d code to check for errors. Use this to verify generated code works before returning it.',
  inputSchema: z.object({
    code: z.string().describe('The build123d Python code to validate')
  }),
  callback: async (input) => {
    console.log(`[Tool:validate_code] Validating code (${input.code.length} chars)`);
    const response = await fetch(`${BUILD123D_URL}/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: input.code })
    });
    
    const result = await response.json() as { success: boolean; error?: string };
    console.log(`[Tool:validate_code] Result: ${result.success ? 'success' : 'error: ' + result.error}`);
    return {
      success: result.success,
      error: result.error ?? null
    };
  }
});
