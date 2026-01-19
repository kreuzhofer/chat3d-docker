const BUILD123D_URL = process.env.BUILD123D_URL || 'http://build123d:80';

export interface RenderResult {
  success: boolean;
  files: Array<{
    filename: string;
    content: string; // base64 encoded
  }>;
  message: string;
}

function wrapCodeWithTemplate(code: string, filename: string): string {
  const baseFilename = filename.replace(/\.[^/.]+$/, '');
  // Note: build123d imports are injected by the Python service
  return `${code}

export_step(root_part, "${baseFilename}.step")
exporter = Mesher()
exporter.add_shape(root_part)
exporter.write("${baseFilename}.3mf")
exporter.write("${baseFilename}.stl")
`;
}

export async function renderCode(code: string, filename: string = 'output'): Promise<RenderResult> {
  const wrappedCode = wrapCodeWithTemplate(code, filename);

  const response = await fetch(`${BUILD123D_URL}/render/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ code: wrappedCode, filename })
  });

  const result = await response.json() as RenderResult;
  return result;
}
