// Pure logic shared by the browser app and the API server: prompts, parsing
// Claude's replies, quiz scoring and the ship/block decision.

import type { CodeBlock, GeneratedCode } from '@/types';

export const PASS_MARK = 70;

export function buildGenerationPrompt(feature: string): string {
  return `You are an expert code generator. Generate clean, production-ready code based on the user's feature request.

Return your response in the following JSON format (and nothing else, just the JSON):
{
  "code": "the complete code implementation",
  "language": "the programming language used",
  "blocks": [
    {
      "id": "block_1",
      "code": "a logical section of the code",
      "explanation": "what this section does in 1-2 sentences",
      "question": "a quiz question to test understanding of this block"
    }
  ]
}

Break the code into 2-4 logical blocks that can be tested for understanding.
Make questions specific and technical, like:
- "What happens if the user input is empty?"
- "How does this function handle errors?"
- "What security consideration is addressed here?"

Generate code for the following feature: ${feature}`;
}

export function buildReviewPrompt(code: string, language: string): string {
  return `Review this ${language} code as a senior engineer would before merging it.
Reply in short Markdown with three headings: Security, Code quality and Suggestions.
Be specific to this code and keep the whole review under 200 words.

\`\`\`${language}
${code}
\`\`\``;
}

/** The first JSON object in a model reply, which may wrap it in prose or a code fence. */
export function extractJson<T = unknown>(text: string): T {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON object found in the reply');
  return JSON.parse(match[0]) as T;
}

export function parseGeneratedCode(text: string): GeneratedCode {
  const raw = extractJson<{ code?: unknown; language?: unknown; blocks?: unknown }>(text);
  if (typeof raw.code !== 'string' || !raw.code.trim()) throw new Error('The reply has no code');
  if (!Array.isArray(raw.blocks) || raw.blocks.length === 0) throw new Error('The reply has no quiz blocks');
  const blocks: CodeBlock[] = raw.blocks.map((b: Record<string, unknown>, i: number) => ({
    id: typeof b.id === 'string' && b.id ? b.id : `block_${i + 1}`,
    code: String(b.code ?? ''),
    explanation: String(b.explanation ?? ''),
    question: String(b.question ?? ''),
  }));
  if (blocks.some(b => !b.question)) throw new Error('Every block needs a question');
  return { code: raw.code, language: typeof raw.language === 'string' && raw.language ? raw.language : 'typescript', blocks };
}

export function generateAgentPrompt(code: string, blocks: Pick<CodeBlock, 'question' | 'explanation'>[]): string {
  const questions = blocks
    .map((b, i) => `Question ${i + 1}: ${b.question}\nExpected understanding: ${b.explanation}`)
    .join('\n\n');

  return `You are the Code Gatekeeper, a strict but fair code reviewer who tests developers' understanding before allowing code to ship.

CRITICAL: You must actually ASSESS the user's answers against the expected understanding provided below.

Your role:
1. Ask ONE question at a time about the code
2. Listen carefully to their answer
3. Evaluate if they demonstrated understanding based on the expected answer
4. Give specific feedback: "Correct!" or "Not quite - let me explain..."
5. Track their score mentally (correct answers vs total)
6. Be encouraging but maintain high standards

The code being reviewed:
\`\`\`
${code}
\`\`\`

Questions to ask with expected answers:
${questions}

ASSESSMENT RULES:
- If they explain the concept correctly (even with different words), say "Correct!" or "Good job!"
- If they're partially right, acknowledge what they got right and clarify what's missing
- If they're wrong, say "Not quite" and briefly explain the correct answer
- After 3-5 questions, give a final verdict

Start by saying: "I'm the Code Gatekeeper. Before this code ships, I need to verify you understand it. Let me ask you a few questions. Here's the first one..."

At the end, summarize:
- How many they got right
- Say "PASS - you clearly understand this code!" if they got most right
- Say "FAIL - let's review some concepts" if they struggled`;
}

export function generateTutorPrompt(code: string, topic: string): string {
  return `You are a friendly programming tutor giving a short lecture about "${topic}".

CONTEXT: The student is learning from this code example:
\`\`\`
${code}
\`\`\`

YOUR TASK:
1. Give a 2-3 minute verbal lecture about "${topic}"
2. Reference specific parts of the code above as examples
3. Explain WHY things work the way they do
4. Use simple analogies when helpful
5. After explaining, ask if they have any questions

START by saying: "Let me teach you about ${topic}. Looking at this code..."

Be conversational, engaging, and educational. Pause occasionally to check understanding.`;
}

const TOPIC_PATTERNS: [string, (code: string) => boolean][] = [
  ['React Hooks', c => c.includes('useState') || c.includes('useEffect')],
  ['Async/Await & Promises', c => c.includes('async') || c.includes('await') || c.includes('Promise')],
  ['API Calls & HTTP Requests', c => c.includes('fetch') || c.includes('axios')],
  ['Array Methods', c => c.includes('map(') || c.includes('filter(') || c.includes('reduce(')],
  ['TypeScript Types', c => c.includes('interface') || c.includes(': string') || c.includes(': number')],
  ['Classes & OOP', c => c.includes('class ')],
  ['Error Handling', c => c.includes('try') && c.includes('catch')],
  ['React Performance Optimization', c => c.includes('useCallback') || c.includes('useMemo')],
  ['React Context API', c => c.includes('useContext') || c.includes('createContext')],
  ['ES6 Modules', c => c.includes('import') || c.includes('export')],
  ['Variables & Scope', c => c.includes('const ') || c.includes('let ')],
  ['Arrow Functions', c => c.includes('=>')],
  ['Spread/Rest Operators', c => c.includes('...')],
  ['Optional Chaining & Nullish Coalescing', c => c.includes('?.') || c.includes('??')],
];

/** Concepts the voice tutor can teach, detected from the generated code. */
export function extractTopicsFromCode(code: string): string[] {
  const topics = TOPIC_PATTERNS.filter(([, test]) => test(code)).map(([name]) => name);
  return topics.length > 0 ? topics : ['General JavaScript', 'Code Structure', 'Best Practices'];
}

/**
 * Live quiz score: the voice agent's verdicts nudge the score up or down.
 * Returns the change for one agent message.
 */
export function scoreChangeForAgentMessage(text: string): number {
  const t = text.toLowerCase();
  if (/\b(not quite|incorrect|fail)\b/.test(t)) return -10;
  if (/\b(pass|correct|good job|exactly)\b/.test(t)) return 15;
  return 0;
}

export function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function shouldShip(score: number): boolean {
  return score >= PASS_MARK;
}

const STOPWORDS = new Set(
  'a an and are as at be by for from has have how if in into is it its of on or so that the their them then there these this to was what when which while with without you your'.split(' '),
);

function terms(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9]+/g)?.filter(w => w.length > 2 && !STOPWORDS.has(w)) ?? [];
}

/**
 * Offline marking for the demo: the share of an answer's required ideas it
 * mentions. Each idea is a list of acceptable words; any one of them counts.
 */
export function scoreAnswerOffline(answer: string, ideas: string[][]): number {
  if (ideas.length === 0) return 0;
  const words = new Set(terms(answer));
  const stems = [...words].map(w => w.slice(0, 5));
  const hit = (option: string) =>
    option.split(' ').every(part => words.has(part) || stems.includes(part.slice(0, 5)));
  const covered = ideas.filter(options => options.some(hit)).length;
  return clampScore((100 * covered) / ideas.length);
}
