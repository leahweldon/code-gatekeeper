import { useEffect, useState } from 'react';
import { DEMO } from '@/config/mode';
import { getStatus, type ServerStatus } from '@/services/api';
import { AlertTriangle, Check, Info, X } from 'lucide-react';

export function ConfigBanner() {
  const [status, setStatus] = useState<ServerStatus | null | undefined>(undefined);

  useEffect(() => {
    if (!DEMO) getStatus().then(setStatus);
  }, []);

  if (DEMO) {
    return (
      <div className="bg-primary/10 border border-primary/20 rounded-xl p-4 flex gap-3 text-sm">
        <Info className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Demo mode.</span> Pick one of the sample features below.
          Questions are read aloud by your browser and answers are marked offline. With API keys, Claude writes the
          code and an ElevenLabs voice agent runs the quiz.{' '}
          <a className="text-primary hover:underline" href="https://github.com/leahweldon/code-gatekeeper#running-it-yourself">
            Run it with your own keys
          </a>
        </p>
      </div>
    );
  }

  if (status === undefined) return null;
  if (status && status.anthropic && status.elevenlabs && status.agent) return null;

  const items = status
    ? [
        { name: 'ANTHROPIC_API_KEY', ok: status.anthropic },
        { name: 'ELEVENLABS_API_KEY', ok: status.elevenlabs },
        { name: 'ELEVENLABS_AGENT_ID', ok: status.agent },
      ]
    : [];

  return (
    <div className="bg-warning/10 border border-warning/20 rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 text-warning">
        <AlertTriangle className="w-5 h-5" />
        <span className="font-semibold">{status ? 'Server keys missing' : 'API server not running'}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {status
          ? 'Add these to .env and restart npm run server:'
          : 'Start it with npm run server (after copying .env.example to .env and adding your keys).'}
      </p>
      {items.map(item => (
        <div key={item.name} className="flex items-center gap-2 text-sm font-mono">
          {item.ok ? <Check className="w-4 h-4 text-success" /> : <X className="w-4 h-4 text-destructive" />}
          {item.name}
        </div>
      ))}
    </div>
  );
}
