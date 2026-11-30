# Code Gatekeeper

**If you can't explain it, you can't ship it.** Claude writes the code you ask for, then an ElevenLabs voice agent quizzes you on it out loud. You only ship if you pass.

[![CI](https://github.com/leahweldon/code-gatekeeper/actions/workflows/ci.yml/badge.svg)](https://github.com/leahweldon/code-gatekeeper/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/live%20demo-open-2dd4bf)](https://leahweldon.github.io/code-gatekeeper/)
![React](https://img.shields.io/badge/React-18-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![ElevenLabs](https://img.shields.io/badge/ElevenLabs-Conversational%20AI-000000)
![Claude](https://img.shields.io/badge/Anthropic-Claude-d97757)

**[Try the demo →](https://leahweldon.github.io/code-gatekeeper/)** It runs in your browser with no keys: pick a sample feature, read the code and answer the quiz by typing or speaking.

![Picking a feature, answering the quiz and getting approved to ship](docs/assets/demo.gif)

Built by **Martha Ryan, Faith Olopade and Leah Weldon** for the [ElevenLabs Worldwide Hackathon](https://hackathon.elevenlabs.io/) in December 2025. The original hackathon repository is [faitholopade/codegate](https://github.com/faitholopade/codegate).

## The idea

AI assistants can write a feature in seconds, so it's easy to ship code nobody on the team understands. Code Gatekeeper puts a check in the way: before AI-written code can ship, the developer has to explain it to a voice agent, the way they would to a senior engineer in a code review.

## How it works

```mermaid
flowchart LR
    F[Describe a feature] --> G[Claude writes the code<br/>and splits it into blocks<br/>with a question each]
    G --> Q[ElevenLabs voice agent<br/>asks the questions<br/>and judges the answers]
    Q -->|score ≥ 70| S[Ship: review and<br/>optional n8n workflow]
    Q -->|score < 70| R[Blocked: review the<br/>code and try again]
    G --> T[Voice tutor teaches<br/>the concepts in the code]
```

1. **Generate.** You describe a feature, by typing or dictating. Claude returns the code split into two to four logical blocks, each with an explanation and a question that tests understanding (for example, "What happens if the user input is empty?").
2. **Quiz.** An ElevenLabs Conversational AI agent is given the code, the questions and the expected answers. It asks one question at a time, listens to your spoken answer and tells you whether you're right. Its verdicts move your understanding score.
3. **Ship or block.** At 70 or above, the code is approved. You can ask Claude for a code review, and an optional n8n webhook can open a pull request. Below 70, the code is blocked until you understand it.
4. **Learn.** The voice tutor picks out concepts in the generated code, such as async/await, error handling or TypeScript types, and gives a short spoken lesson using the code as its example.

## Live mode and demo mode

| | Live mode | Demo mode |
|---|---|---|
| Code generation | Claude, for any feature you describe | Four sample features |
| Quiz | ElevenLabs voice agent | Questions read aloud by the browser; answers typed or dictated and marked offline against each block's key ideas |
| Voice tutor | ElevenLabs voice agent | Live mode only |
| Code review | Claude | A written review for each sample |
| Keys needed | Anthropic and ElevenLabs, on the server | None |

The [live demo](https://leahweldon.github.io/code-gatekeeper/) is demo mode, deployed to GitHub Pages by CI.

## Running it yourself

```bash
npm ci
npm run demo                 # demo mode at http://127.0.0.1:8080
```

For live mode, the API keys live in a small server, so they never reach the browser:

```bash
cp .env.example .env         # add ANTHROPIC_API_KEY, ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID
npm run server               # API server on http://127.0.0.1:8787
npm run dev                  # in a second terminal: the app, with /api forwarded to the server
```

The ElevenLabs agent needs **overrides** enabled for its prompt and first message, because each quiz and lesson is built from the generated code. Clerk sign-in is optional: set `VITE_CLERK_PUBLISHABLE_KEY` to require it.

## Architecture

```text
src/
├── pages/Index.tsx            # the generate → quiz → ship flow
├── components/
│   ├── VoiceQuizPanel.tsx     # live quiz with the ElevenLabs agent
│   ├── DemoQuizPanel.tsx      # demo quiz: speech synthesis and offline marking
│   ├── VoiceTutorPanel.tsx    # voice tutor
│   └── ApprovalPanel.tsx      # ship, review and workflow
├── lib/gatekeeper.ts          # prompts, reply parsing, scoring: shared with the server
├── services/api.ts            # the app's only gateway to the server (or the demo samples)
└── demo/samples.ts            # sample features for demo mode
server/
├── api.ts                     # routes: generate, review, signed URL, ship
└── index.ts                   # Node HTTP server; keys are read from .env here only
tests/                         # Vitest suites
```

The server exposes five routes: `GET /api/status`, `POST /api/generate`, `POST /api/review`, `GET /api/signed-url` (a short-lived ElevenLabs session URL) and `POST /api/ship`. It validates input sizes and turns upstream failures into clear errors.

## Tests

```bash
npm test
```

43 Vitest tests:
- **The server** ([`server.test.ts`](tests/server.test.ts)):
  - the key is only sent to Anthropic, in a header, and never appears in a response;
  - bad input is rejected before any API call, and missing keys get a clear 503;
  - upstream failures and unusable replies become 502s;
  - the ElevenLabs agent ID is URL-encoded;
  - code below the pass mark never triggers the workflow.
- **The shared logic** ([`gatekeeper.test.ts`](tests/gatekeeper.test.ts)):
  - Claude replies are found inside prose and code fences, and incomplete ones are rejected;
  - every question and expected answer reaches the voice agent's prompt;
  - tutor topics are detected from the code;
  - agent verdicts move the score the right way, including "Not quite" and "incorrect";
  - the pass mark is exactly 70.
- **The demo** ([`demo.test.ts`](tests/demo.test.ts)). Every quiz block appears in its sample's code; model answers pass and blank ones score nothing.

CI type-checks, tests and builds on every push, and deploys the demo to GitHub Pages from `main`.

## Changes since the hackathon

The hackathon version was built in two days, starting from a [Lovable](https://lovable.dev) scaffold. For this repository:
- API calls moved into a small server, so keys stay out of the browser bundle.
- Dictation now uses the browser's own speech recognition.
- Added the demo mode, the tests and CI, and the GitHub Pages deployment.
- Added Claude-written code reviews, replacing a placeholder review.
- Quiz scoring now handles negative verdicts such as "Not quite" and "incorrect" correctly.

The app's design and flow are the team's original.

## Team

- [Martha Ryan](https://www.linkedin.com/in/martharyantcd/)
- [Faith Olopade](https://www.linkedin.com/in/faitholopade/)
- [Leah Weldon](https://www.linkedin.com/in/leahweldon/)

Built with [ElevenLabs Conversational AI](https://elevenlabs.io/conversational-ai), [Anthropic Claude](https://www.anthropic.com/), React, Vite, Tailwind CSS and shadcn/ui, starting from a Lovable scaffold.
