/**
 * Repository hygiene checks from the 6 Dec 2026 code-health review.
 *
 * These read committed files (config, docs, licence) rather than app code,
 * so a regression — a secret pasted back into a config file, a README
 * command that no longer exists at the repo root — fails CI instead of
 * waiting for the next manual review to notice.
 */
import { existsSync, readFileSync } from 'node:fs';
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

interface ComposeService {
  environment?: Record<string, string>;
  entrypoint?: string[];
  command?: string[];
}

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

  it('does not point at an infra/vault directory that does not exist', () => {
    expect(raw).not.toContain('infra/vault');
  });

  it('reads the bearer token from a file instead', () => {
    expect(auths.length).toBeGreaterThan(0);
    for (const auth of auths) {
      expect(auth?.type).toBe('Bearer');
      expect(auth?.credentials_file).toBe('/tmp/alertmanager/webhook-secret');
    }
  });

  it('docker compose fills that file from the ALERTMANAGER_WEBHOOK_SECRET env var, required', () => {
    const compose = yaml.load(read('docker-compose.yml')) as {
      services: Record<string, ComposeService>;
    };
    const am = compose.services.alertmanager;
    expect(am).toBeDefined();
    expect(am!.environment?.ALERTMANAGER_WEBHOOK_SECRET).toMatch(
      /^\$\{ALERTMANAGER_WEBHOOK_SECRET:\?.+\}$/,
    );
    const startup = [...(am!.entrypoint ?? []), ...(am!.command ?? [])].join(' ');
    expect(startup).toContain('/tmp/alertmanager/webhook-secret');
    expect(startup).toContain('$$ALERTMANAGER_WEBHOOK_SECRET');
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
    const readme = read('README.md');
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    const referenced = new Set([...readme.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]!));
    expect(referenced.size).toBeGreaterThan(0);
    const missing = [...referenced].filter((s) => !(s in pkg.scripts));
    expect(missing).toEqual([]);
  });

  it('root db:seed:history delegates to the api workspace', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
    expect(pkg.scripts['db:seed:history']).toBe('npm run db:seed:history -w @bankops/api');
  });
});

describe('Security contact', () => {
  const security = read('SECURITY.md');

  it('does not point at an unreachable internal alias', () => {
    expect(security).not.toMatch(/@bankops\.internal/);
  });

  it('drops the "interview artifact" wording', () => {
    expect(security).not.toMatch(/interview artifact/i);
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
    expect(read('README.md')).toMatch(/## Licence[\s\S]*\[LICENSE\]\(LICENSE\)/);
  });
});

describe('Local secrets section', () => {
  it('is no longer in the README', () => {
    const readme = read('README.md');
    expect(readme).not.toMatch(/^## Local secrets/m);
    expect(readme).not.toContain('Secrets Vault');
  });

  it('lives in docs/LOCAL_SECRETS.md, linked from the README', () => {
    expect(existsSync(resolve(repoRoot, 'docs/LOCAL_SECRETS.md'))).toBe(true);
    expect(read('docs/LOCAL_SECRETS.md')).toMatch(/^# Local secrets/m);
    expect(read('README.md')).toContain('docs/LOCAL_SECRETS.md');
  });
});
