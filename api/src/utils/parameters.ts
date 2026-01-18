export interface Parameter {
  name: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  step: number;
}

/**
 * Parse parameters from build123d code
 * Expected format:
 * # PARAMETERS
 * width = 50  # mm, min=10, max=200, step=5
 * height = 30  # mm, min=10, max=150, step=5
 */
export function parseParameters(code: string): Parameter[] {
  const parameters: Parameter[] = [];

  // Find the PARAMETERS section
  const paramSectionMatch = code.match(/# PARAMETERS\n([\s\S]*?)(?=\n#|$)/);
  if (!paramSectionMatch) {
    return parameters;
  }

  const paramSection = paramSectionMatch[1];
  const lines = paramSection.split('\n');

  // Pattern: name = value  # unit, min=X, max=Y, step=Z
  const paramPattern = /^(\w+)\s*=\s*([\d.]+)\s*#\s*(\w+),?\s*min\s*=\s*([\d.]+),?\s*max\s*=\s*([\d.]+),?\s*step\s*=\s*([\d.]+)/;

  for (const line of lines) {
    const match = line.match(paramPattern);
    if (match) {
      parameters.push({
        name: match[1],
        value: parseFloat(match[2]),
        unit: match[3],
        min: parseFloat(match[4]),
        max: parseFloat(match[5]),
        step: parseFloat(match[6])
      });
    }
  }

  return parameters;
}

/**
 * Update parameter values in code
 */
export function updateParameters(code: string, updates: Record<string, number>): string {
  let updatedCode = code;

  for (const [name, value] of Object.entries(updates)) {
    // Match the parameter line and replace just the value
    const pattern = new RegExp(`(${name}\\s*=\\s*)[\\d.]+`);
    updatedCode = updatedCode.replace(pattern, `$1${value}`);
  }

  return updatedCode;
}
