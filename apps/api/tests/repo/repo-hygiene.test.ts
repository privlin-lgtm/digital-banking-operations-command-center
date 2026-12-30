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

  it('names no drive or folder on a real machine (this repo is public)', () => {
    expect(read('docs/LOCAL_SECRETS.md')).not.toMatch(/\b[A-Z]:\\/);
  });
});

describe('Commands that delete data', () => {
  it('db:reset checks the database is local, lets Prisma ask before wiping it, then seeds', () => {
    const { scripts } = JSON.parse(read('apps/api/package.json')) as {
      scripts: Record<string, string>;
    };
    expect(scripts['db:reset']).toBe(
      'tsx prisma/check-local-database.ts && prisma migrate reset && prisma db seed',
    );
  });
});

describe('Agent instructions', () => {
  it('CLAUDE.md only imports AGENTS.md, so there is one set of rules', () => {
    expect(read('CLAUDE.md').trim()).toBe('@AGENTS.md');
  });

  it('every `npm run <script>` in AGENTS.md exists', () => {
    const agents = read('AGENTS.md');
    const apiScripts = (
      JSON.parse(read('apps/api/package.json')) as { scripts: Record<string, string> }
    ).scripts;
    const missing = [...agents.matchAll(/npm run ([\w:-]+)( -w @bankops\/api)?/g)]
      .filter((m) => !(m[1]! in (m[2] ? apiScripts : pkg.scripts)))
      .map((m) => m[0]);
    expect(missing).toEqual([]);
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

describe('Clean install (6 Dec 2026 install-warnings cleanup)', () => {
  const rootPkg = JSON.parse(read('package.json')) as {
    allowScripts?: Record<string, boolean>;
  };
  const apiPkg = JSON.parse(read('apps/api/package.json')) as {
    prisma?: unknown;
    dependencies: Record<string, string>;
  };

  it('uses prisma.config.ts, not the deprecated package.json#prisma block', () => {
    expect(apiPkg.prisma).toBeUndefined();
    const config = read('apps/api/prisma.config.ts');
    expect(config).toMatch(/seed:\s*'tsx prisma\/seed\.ts'/);
    // Prisma stops auto-loading .env once a config file exists.
    expect(config).toMatch(/^import 'dotenv\/config';/m);
  });

  it('depends on @prometheus-io/client, not the deprecated prom-client', () => {
    expect(apiPkg.dependencies['prom-client']).toBeUndefined();
    expect(apiPkg.dependencies['@prometheus-io/client']).toBeDefined();
  });

  it('has an npm allowScripts policy for every dependency with an install script', () => {
    expect(rootPkg.allowScripts).toEqual({
      '@prisma/engines': true,
      prisma: true,
      esbuild: true,
      'unrs-resolver': true,
      // Usage telemetry only (via swagger-ui-dist); nothing needs it to run.
      '@scarf/scarf': false,
    });
  });
});

describe('Local database defaults point at the Docker Compose Postgres', () => {
  const dbUrl = (file: string): URL => {
    const line = read(file)
      .split('\n')
      .find((l) => l.startsWith('DATABASE_URL='));
    expect(line, `${file} has DATABASE_URL`).toBeDefined();
    return new URL(line!.slice('DATABASE_URL='.length));
  };

  it('compose publishes Postgres on host port 5433 by default', () => {
    expect(read('docker-compose.yml')).toContain("'${POSTGRES_PORT:-5433}:5432'");
  });

  it('root .env.example uses 5433 and a DATABASE_URL that matches its POSTGRES_PASSWORD', () => {
    const env = read('.env.example');
    expect(env).toMatch(/^POSTGRES_PORT=5433$/m);
    const password = /^POSTGRES_PASSWORD=(.*)$/m.exec(env)?.[1];
    const url = dbUrl('.env.example');
    expect(url.port).toBe('5433');
    expect(url.password).toBe(password);
  });

  it('apps/api/.env.example uses 5433 and the root example password', () => {
    const rootPassword = /^POSTGRES_PASSWORD=(.*)$/m.exec(read('.env.example'))?.[1];
    const url = dbUrl('apps/api/.env.example');
    expect(url.port).toBe('5433');
    expect(url.password).toBe(rootPassword);
  });

  it('README quickstart explains the 5433 port and a native Postgres on 5432', () => {
    const quickstart = readme.slice(readme.indexOf('## Quickstart'), readme.indexOf('## Everyday'));
    expect(quickstart).toContain('5433');
    expect(quickstart).toMatch(/5432/);
    expect(quickstart).toContain('POSTGRES_PASSWORD');
  });
});

describe('CD publishes only what CI passed', () => {
  interface CdWorkflow {
    on: Record<string, { workflows?: string[]; types?: string[] }>;
    jobs: Record<
      string,
      {
        if?: string;
        steps: Array<{
          id?: string;
          uses?: string;
          run?: string;
          env?: Record<string, string>;
          with?: Record<string, unknown>;
        }>;
      }
    >;
  }
  const cd = yaml.load(read('.github/workflows/cd.yml')) as CdWorkflow;
  const job = cd.jobs['build-and-push']!;
  const step = (action: string) => job.steps.find((s) => s.uses?.startsWith(`${action}@`));
  const tagStep = job.steps.find((s) => s.id === 'tags');
  const TESTED_SHA = '${{ github.event.workflow_run.head_sha }}';

  it('is triggered by CI finishing, never directly by a push', () => {
    expect(Object.keys(cd.on)).toEqual(['workflow_run']);
    expect(cd.on.workflow_run).toMatchObject({ workflows: ['CI'], types: ['completed'] });
  });

  // A pull request from a fork whose branch is called `master` also matches the
  // branch filter, so without the event check its code could be published.
  it('requires CI to have succeeded on a push, not on a pull request', () => {
    expect(job.if).toBe(
      "github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.event == 'push'",
    );
  });

  it('checks out and tags the commit CI tested, not whatever master points at now', () => {
    expect(step('actions/checkout')?.with?.ref).toBe(TESTED_SHA);
    expect(tagStep?.env?.TESTED_SHA).toBe(TESTED_SHA);
    expect(step('docker/build-push-action')?.with?.tags).toBe('${{ steps.tags.outputs.list }}');
    expect(read('.github/workflows/cd.yml')).not.toContain('github.sha');
  });

  // Re-running CI on an old commit publishes that commit again.
  it('moves `latest` only when the tested commit is still the newest on the branch', () => {
    expect(tagStep?.run).toMatch(/if \[ "\$\(git ls-remote .+\)" = "\$TESTED_SHA" \]; then/);
    expect(tagStep?.run?.match(/:latest/g)).toHaveLength(1);
  });

  // CD skips a cancelled CI run, so cancelling one would leave a commit with no image.
  it('CI on a push is never cancelled by the next push', () => {
    const ci = yaml.load(read('.github/workflows/ci.yml')) as { concurrency: { group: string } };
    expect(ci.concurrency.group).toBe(
      "ci-${{ github.event_name == 'pull_request' && github.ref || github.sha }}",
    );
  });
});
