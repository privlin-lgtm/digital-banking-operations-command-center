/**
 * Repository hygiene checks from the 6 Dec 2026 code-health review.
 *
 * These read committed files (config, docs, licence) rather than app code,
 * so a regression — a secret pasted back into a config file, a README
 * command that no longer exists at the repo root — fails CI instead of
 * waiting for the next manual review to notice.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (relPath: string): string => readFileSync(resolve(repoRoot, relPath), 'utf8');

/** Any run of 32+ hex chars: the shape of every `openssl rand -hex N` secret. */
const HEX_SECRET = /\b[0-9a-f]{32,}\b/i;

interface AlertmanagerConfig {
  receivers: Array<{
    name: string;
    webhook_configs?: Array<{
      http_config?: {
        authorization?: { type?: string; credentials?: string; credentials_file?: string };
      };
    }>;
  }>;
}

interface Compose {
  services: Record<
    string,
    { environment?: Record<string, string>; secrets?: Array<string | { source: string }> }
  >;
  secrets?: Record<string, { environment?: string }>;
}

const readme = read('README.md');
const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };

describe('Alertmanager webhook secret', () => {
  const raw = read('infra/alertmanager/alertmanager.yml');
  const config = yaml.load(raw) as AlertmanagerConfig;
  const auths = config.receivers.flatMap((r) =>
    (r.webhook_configs ?? []).map((w) => w.http_config?.authorization),
  );

  it('has no literal secret anywhere in the committed config', () => {
    expect(raw).not.toMatch(HEX_SECRET);
    for (const auth of auths) {
      expect(auth?.credentials).toBeUndefined();
    }
  });

  it('reads the bearer token from the Compose secret file', () => {
    expect(auths.length).toBeGreaterThan(0);
    for (const auth of auths) {
      expect(auth?.type).toBe('Bearer');
      expect(auth?.credentials_file).toBe('/run/secrets/alertmanager_webhook_secret');
    }
  });

  it('compose builds that secret from ALERTMANAGER_WEBHOOK_SECRET and gives the api the same, required value', () => {
    const compose = yaml.load(read('docker-compose.yml')) as Compose;
    expect(compose.secrets?.alertmanager_webhook_secret?.environment).toBe(
      'ALERTMANAGER_WEBHOOK_SECRET',
    );
    expect(
      compose.services.alertmanager?.secrets?.map((x) => (typeof x === 'string' ? x : x.source)),
    ).toContain('alertmanager_webhook_secret');
    expect(compose.services.api?.environment?.ALERTMANAGER_WEBHOOK_SECRET).toMatch(
      /^\$\{ALERTMANAGER_WEBHOOK_SECRET:\?.+\}$/,
    );
  });

  it('root .env.example documents the variable with a placeholder, not a real value', () => {
    const envExample = read('.env.example');
    const line = envExample.split('\n').find((l) => l.startsWith('ALERTMANAGER_WEBHOOK_SECRET='));
    expect(line).toBeDefined();
    expect(line).not.toMatch(HEX_SECRET);
  });
});

describe('README commands', () => {
  it('every `npm run <script>` in the README exists in the root package.json', () => {
    const referenced = new Set([...readme.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]!));
    expect(referenced).toContain('db:seed:history');
    const missing = [...referenced].filter((script) => !(script in pkg.scripts));
    expect(missing).toEqual([]);
  });
});

describe('Security contact', () => {
  const security = read('SECURITY.md');

  it('does not point at an unreachable internal alias', () => {
    expect(security).not.toMatch(/@bankops\.internal/);
  });

  it("points reporters at GitHub's private vulnerability reporting for this repo", () => {
    expect(security).toContain(
      'https://github.com/privlin-lgtm/digital-banking-operations-command-center/security/advisories/new',
    );
  });
});

describe('Licence', () => {
  const licence = read('LICENSE');

  it('is the evaluation licence with an AS-IS disclaimer', () => {
    expect(licence).toContain('Evaluation licence');
    expect(licence).toContain('THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND');
    expect(licence).not.toMatch(/proprietary and confidential/i);
  });

  it('README summarises it and links the file', () => {
    expect(readme).toMatch(/## Licence[\s\S]*\[LICENSE\]\(LICENSE\)/);
  });
});

describe('Local secrets section', () => {
  it('lives in docs/LOCAL_SECRETS.md, linked from the README, not inline', () => {
    expect(readme).not.toMatch(/^## Local secrets/m);
    expect(readme).toContain('docs/LOCAL_SECRETS.md');
    expect(read('docs/LOCAL_SECRETS.md')).toMatch(/^# Local secrets/m);
  });
});

describe('Docs describe the current webhook secret setup', () => {
  it('ADR-0007 and openapi.yaml no longer say the secret lives in alertmanager.yml', () => {
    expect(read('docs/architecture/adr/0007-alertmanager-webhook-receiver.md')).not.toMatch(
      /literal value in `alertmanager\.yml`/,
    );
    expect(read('apps/api/openapi.yaml')).not.toMatch(
      /ALERTMANAGER_WEBHOOK_SECRET and alertmanager\.yml/,
    );
  });
});
