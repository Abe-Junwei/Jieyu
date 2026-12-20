// ADR-0109. Count baselines cannot detect a reassignment from a message to a control.
// Check definitions, fallbacks, inline styles and SVG/canvas color strings alike.
const retired =
  /--(?:state-info-[\w-]+|bg-info-tint|blue-9)\b|#(?:1d4ed8|60a5fa|93c5fd)(?:[\da-f]{2})?\b|\brgba?\(\s*(?:29[\s,]+78[\s,]+216|96[\s,]+165[\s,]+250|147[\s,]+197[\s,]+253)\b/gi;

export function retiredColorViolations(file, content) {
  const violations = [];
  for (const match of content.matchAll(retired)) {
    const line = content.slice(0, match.index).split('\n').length;
    violations.push(`${file}:${line} ADR-0109 retired information color ${match[0]}`);
  }
  return violations;
}
