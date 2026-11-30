// Sample features for the offline demo. The code, questions and reviews were
// written for the demo so it works without any API keys; in live mode Claude
// writes all of these for whatever feature you describe.

import type { CodeBlock } from '@/types';

export interface DemoBlock extends CodeBlock {
  /** Ideas a good answer mentions; any word in an inner list counts. */
  ideas: string[][];
}

export interface DemoSample {
  feature: string;
  language: string;
  code: string;
  blocks: DemoBlock[];
  review: string;
}

const rateLimiterParts = [
  `import type { Request, Response, NextFunction } from 'express';

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();`,
  `export function rateLimiter(capacity = 10, refillPerSecond = 1) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const bucket = buckets.get(key) ?? { tokens: capacity, updatedAt: now };

    const elapsed = (now - bucket.updatedAt) / 1000;
    bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerSecond);
    bucket.updatedAt = now;`,
  `    if (bucket.tokens < 1) {
      const retryAfter = Math.ceil((1 - bucket.tokens) / refillPerSecond);
      res.setHeader('Retry-After', String(retryAfter));
      buckets.set(key, bucket);
      return res.status(429).json({ error: 'Too many requests' });
    }

    bucket.tokens -= 1;
    buckets.set(key, bucket);
    next();
  };
}`,
];

const jwtParts = [
  `import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';

const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET must be set');

interface User {
  id: string;
  email: string;
  passwordHash: string;
}`,
  `export async function login(user: User | undefined, password: string): Promise<string> {
  // Compare even when the user is missing, so timing doesn't reveal which emails exist.
  const hash = user?.passwordHash ?? '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinv';
  const valid = await bcrypt.compare(password, hash);
  if (!user || !valid) throw new Error('Invalid email or password');

  return jwt.sign({ sub: user.id }, SECRET!, { expiresIn: '15m' });
}`,
  `export function verifyToken(header: string | undefined): string {
  if (!header?.startsWith('Bearer ')) throw new Error('Missing token');
  const token = header.slice('Bearer '.length);
  const payload = jwt.verify(token, SECRET!, { algorithms: ['HS256'] });
  if (typeof payload === 'string' || !payload.sub) throw new Error('Invalid token');
  return payload.sub;
}`,
];

const uploadParts = [
  `import express from 'express';
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

const ALLOWED = new Set(['image/png', 'image/jpeg', 'application/pdf']);`,
  `const upload = multer({
  storage: multer.diskStorage({
    destination: 'uploads/',
    filename: (_req, file, cb) => cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED.has(file.mimetype)),
});`,
  `export const router = express.Router();

router.post('/files', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Send a PNG, JPEG or PDF up to 5 MB' });
  }
  res.status(201).json({ id: req.file.filename, size: req.file.size });
});`,
];

const poolParts = [
  `type Connection = { query: (sql: string, params?: unknown[]) => Promise<unknown>; close: () => Promise<void> };

export class ConnectionPool {
  private idle: Connection[] = [];
  private waiting: ((c: Connection) => void)[] = [];
  private total = 0;

  constructor(private create: () => Promise<Connection>, private max = 10) {}`,
  `  async acquire(): Promise<Connection> {
    const free = this.idle.pop();
    if (free) return free;
    if (this.total < this.max) {
      this.total++;
      try {
        return await this.create();
      } catch (err) {
        this.total--;
        throw err;
      }
    }
    return new Promise(resolve => this.waiting.push(resolve));
  }`,
  `  release(conn: Connection): void {
    const next = this.waiting.shift();
    if (next) next(conn);
    else this.idle.push(conn);
  }

  async withConnection<T>(work: (c: Connection) => Promise<T>): Promise<T> {
    const conn = await this.acquire();
    try {
      return await work(conn);
    } finally {
      this.release(conn);
    }
  }
}`,
];

export const DEMO_SAMPLES: DemoSample[] = [
  {
    feature: 'Rate limiter middleware',
    language: 'typescript',
    code: rateLimiterParts.join('\n\n'),
    blocks: [
      {
        id: 'block_1',
        code: rateLimiterParts[0],
        question: 'What is stored for each client, and why is it kept in a Map keyed by IP address?',
        explanation: 'Each client gets a token bucket with its remaining tokens and the time it was last updated. The Map keyed by IP lets each client be limited separately.',
        ideas: [['token', 'bucket', 'tokens'], ['time', 'timestamp', 'updated', 'last'], ['client', 'each', 'separate', 'per', 'ip']],
      },
      {
        id: 'block_2',
        code: rateLimiterParts[1],
        question: 'How does a bucket get its tokens back over time?',
        explanation: 'On each request it works out the seconds since the last update and adds that times the refill rate, capped at the capacity.',
        ideas: [['elapsed', 'seconds', 'time', 'since'], ['refill', 'rate', 'add', 'adds'], ['cap', 'capacity', 'maximum', 'max', 'min']],
      },
      {
        id: 'block_3',
        code: rateLimiterParts[2],
        question: 'What happens when a client has no tokens left?',
        explanation: 'The request is rejected with HTTP 429 and a Retry-After header saying how many seconds until a token is available; the request never reaches the next handler.',
        ideas: [['429', 'reject', 'rejected', 'block', 'blocked', 'too many'], ['retry', 'after', 'wait', 'seconds'], ['next', 'handler', 'never', 'stops']],
      },
    ],
    review: `### Security
- Keying on \`req.ip\` is right only if Express's \`trust proxy\` setting matches your deployment; behind a proxy every client may share one IP.

### Code quality
- The token-bucket maths is clear and the 429 response includes \`Retry-After\`.
- The \`buckets\` Map never shrinks; idle clients should be evicted.

### Suggestions
1. Use a shared store such as Redis when running more than one server.
2. Add tests for refill timing using a fake clock.`,
  },
  {
    feature: 'User authentication with JWT tokens',
    language: 'typescript',
    code: jwtParts.join('\n\n'),
    blocks: [
      {
        id: 'block_1',
        code: jwtParts[0],
        question: 'Why does the module throw at start-up if JWT_SECRET is missing?',
        explanation: 'Without a secret, tokens could not be signed or verified safely; failing fast at start-up stops the server running with an insecure or broken configuration.',
        ideas: [['secret', 'key'], ['sign', 'signed', 'verify', 'verified'], ['start', 'startup', 'fail', 'fast', 'crash', 'immediately']],
      },
      {
        id: 'block_2',
        code: jwtParts[1],
        question: 'Why does login compare a password even when the user does not exist?',
        explanation: 'So the response takes the same time whether or not the email exists, which stops attackers using timing to find valid accounts; the error message is also the same in both cases.',
        ideas: [['timing', 'time', 'same', 'constant'], ['exist', 'exists', 'enumerate', 'enumeration', 'valid accounts', 'email'], ['message', 'same error', 'attacker', 'attack']],
      },
      {
        id: 'block_3',
        code: jwtParts[2],
        question: 'What does pinning the algorithm to HS256 in verifyToken protect against?',
        explanation: 'It prevents algorithm-confusion attacks, such as a token that claims the "none" algorithm or a different signing method, from being accepted.',
        ideas: [['algorithm', 'alg'], ['none', 'confusion', 'downgrade', 'different'], ['attack', 'forged', 'forge', 'accepted', 'fake']],
      },
    ],
    review: `### Security
- bcrypt hashing, a constant-time path for unknown users and a pinned algorithm are all good practice.
- Tokens last 15 minutes with no revocation; pair them with refresh tokens you can revoke.

### Code quality
- Non-null assertions on \`SECRET\` are safe here because of the start-up check, but a typed config object would remove them.

### Suggestions
1. Rate-limit the login route.
2. Add an \`aud\` or \`iss\` claim and check it in \`verifyToken\`.`,
  },
  {
    feature: 'REST API endpoint for file uploads',
    language: 'typescript',
    code: uploadParts.join('\n\n'),
    blocks: [
      {
        id: 'block_1',
        code: uploadParts[0],
        question: 'What is the ALLOWED set for, and why is it a Set?',
        explanation: 'It lists the MIME types the endpoint accepts (PNG, JPEG and PDF). A Set gives fast membership checks and makes the allow-list explicit.',
        ideas: [['mime', 'type', 'types', 'png', 'jpeg', 'pdf'], ['allow', 'allowed', 'accept', 'accepted', 'whitelist'], ['lookup', 'membership', 'fast', 'check']],
      },
      {
        id: 'block_2',
        code: uploadParts[1],
        question: 'Why are uploaded files renamed with a random UUID instead of keeping the original name?',
        explanation: 'User-supplied filenames can contain path traversal or overwrite existing files; a random name avoids collisions and stops attackers choosing where the file is written.',
        ideas: [['traversal', 'path', 'directory'], ['overwrite', 'collision', 'collide', 'clash', 'unique'], ['user', 'attacker', 'untrusted', 'supplied', 'malicious']],
      },
      {
        id: 'block_3',
        code: uploadParts[2],
        question: 'What does the endpoint return when a file is rejected, and why that status?',
        explanation: 'It returns 400 Bad Request with a message describing the allowed types and size, because the client sent an invalid request.',
        ideas: [['400', 'bad request'], ['message', 'error', 'explains', 'allowed'], ['client', 'invalid', 'wrong']],
      },
    ],
    review: `### Security
- The MIME type comes from the client and can be spoofed; check the file's magic bytes too.
- Files go to a local \`uploads/\` folder; make sure it isn't served as executable content.

### Code quality
- Size limit, allow-list and random filenames are a solid baseline.
- A file over the size limit raises a Multer error that should map to 413.

### Suggestions
1. Store uploads in object storage with short-lived signed URLs.
2. Add virus scanning before files are shared.`,
  },
  {
    feature: 'Database connection pool manager',
    language: 'typescript',
    code: poolParts.join('\n\n'),
    blocks: [
      {
        id: 'block_1',
        code: poolParts[0],
        question: 'What do the idle and waiting arrays hold?',
        explanation: 'idle holds open connections that nobody is using; waiting holds the resolve callbacks of callers queued for a connection when the pool is at its maximum.',
        ideas: [['idle', 'unused', 'free', 'available'], ['waiting', 'queue', 'queued', 'callers'], ['resolve', 'callback', 'promise']],
      },
      {
        id: 'block_2',
        code: poolParts[1],
        question: 'What happens in acquire when every connection is in use and the pool is full?',
        explanation: 'It returns a promise that is queued in waiting and only resolves when another caller releases a connection.',
        ideas: [['promise', 'wait', 'waits'], ['queue', 'queued', 'waiting'], ['release', 'released', 'returned', 'freed']],
      },
      {
        id: 'block_3',
        code: poolParts[2],
        question: 'Why does withConnection release the connection in a finally block?',
        explanation: 'So the connection always goes back to the pool even if the work throws; otherwise errors would leak connections until the pool ran dry.',
        ideas: [['always', 'even', 'regardless'], ['throw', 'throws', 'error', 'exception', 'fails'], ['leak', 'leaks', 'exhaust', 'run out', 'dry']],
      },
    ],
    review: `### Security
- No direct issues; make sure query parameters are always passed through \`params\`, not string concatenation.

### Code quality
- \`withConnection\` guarantees release with \`finally\`, which is the right pattern.
- \`acquire\` can wait forever; add a timeout so callers fail cleanly under load.

### Suggestions
1. Health-check idle connections before handing them out.
2. Add a \`drain()\` method for graceful shutdown.`,
  },
];

export function findSample(feature: string): DemoSample | undefined {
  const f = feature.trim().toLowerCase();
  return DEMO_SAMPLES.find(s => s.feature.toLowerCase() === f);
}
