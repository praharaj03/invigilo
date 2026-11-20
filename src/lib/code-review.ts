const keywords = new Set(
  "if else for while return function class def import from let const var int float double void public private static new true false null None print in range try catch throw break continue switch case async await export include using namespace select where join as and or not".split(
    " ",
  ),
);
export function codeFingerprint(code: string) {
  const clean = code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\/\/[^\n]*|#[^\n]*|--[^\n]*/g, " ");
  const tokens = (
    clean.match(/[A-Za-z_$][\w$]*|\d+(?:\.\d+)?|[^\s]/g) || []
  ).map((token) =>
    /^\d/.test(token)
      ? "NUMBER"
      : /^[A-Za-z_$]/.test(token) && !keywords.has(token)
        ? "IDENTIFIER"
        : token,
  );
  const grams = new Set<string>();
  for (let i = 0; i + 5 <= tokens.length; i++)
    grams.add(tokens.slice(i, i + 5).join(" "));
  return { tokens: tokens.length, grams };
}
export function codeSimilarity(
  a: ReturnType<typeof codeFingerprint>,
  b: ReturnType<typeof codeFingerprint>,
) {
  if (a.tokens < 30 || b.tokens < 30) return null;
  let intersection = 0;
  for (const gram of a.grams) if (b.grams.has(gram)) intersection++;
  const union = a.grams.size + b.grams.size - intersection;
  return union ? Math.round((100 * intersection) / union) : null;
}
