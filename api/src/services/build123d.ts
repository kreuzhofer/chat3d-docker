const BUILD123D_URL = process.env.BUILD123D_URL || 'http://build123d:80';

export interface RenderResult {
  success: boolean;
  files: Array<{
    filename: string;
    content: string; // base64 encoded
  }>;
  message: string;
}

export async function renderCode(code: string, filename: string = 'output.stl'): Promise<RenderResult> {
  const response = await fetch(`${BUILD123D_URL}/render/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ code, filename })
  });

  const result = await response.json() as RenderResult;
  return result;
}
