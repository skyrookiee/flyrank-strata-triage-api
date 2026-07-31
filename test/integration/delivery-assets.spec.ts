import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const workspaceRoot = join(__dirname, '..', '..');

function read(relativePath: string): string {
  return readFileSync(join(workspaceRoot, relativePath), 'utf8');
}

const dockerfile = read('Dockerfile');
const entrypoint = read('docker/entrypoint.sh');
const compose = read('docker-compose.yml');
const dockerignore = read('.dockerignore');

function namesUnder(section: string, text: string): string[] {
  const names: string[] = [];
  let inside = false;

  for (const line of text.split(/\r?\n/)) {
    if (line === `${section}:`) {
      inside = true;
      continue;
    }
    if (!inside) {
      continue;
    }
    if (line.trim() !== '' && !line.startsWith(' ')) {
      break;
    }
    const name = /^ {2}([A-Za-z0-9_.-]+):\s*$/.exec(line);
    if (name?.[1] !== undefined) {
      names.push(name[1]);
    }
  }

  return names;
}

function runtimeStage(): string {
  const stages = dockerfile.split(/^FROM\s+/m).slice(1);

  return stages[1] ?? '';
}

describe('the deployment definition', () => {
  it('declares exactly one service, so the whole system is one container', () => {
    expect(namesUnder('services', compose)).toEqual(['app']);
  });

  it('reads its configuration from the .env file of the project', () => {
    expect(compose).toContain('env_file:');
    expect(compose).toContain('- path: .env');
    expect(compose).toContain('required: false');
  });

  it('declares exactly one named volume', () => {
    expect(namesUnder('volumes', compose)).toEqual(['strata-data']);
  });

  it('declares no companion database service', () => {
    expect(compose).not.toMatch(/^\s{2}postgres:/m);
    expect(compose).not.toMatch(/^\s{2}database:/m);
    expect(compose).not.toMatch(/^\s{2}db:/m);
  });

  it('mounts the named volume at the data directory', () => {
    expect(compose).toContain('strata-data:/var/lib/postgresql/data');
  });

  it('publishes only the API port', () => {
    const ports = compose.slice(compose.indexOf('    ports:'), compose.indexOf('    environment:'));

    expect(ports).toContain('${API_PUBLISHED_PORT:-3000}:${APP_PORT:-3000}');
    expect(ports.match(/\$\{/g)).toHaveLength(2);
    expect(compose).not.toContain('5432:5432');
  });

  it('restarts unless stopped and gives the container thirty seconds to stop', () => {
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).toContain('stop_grace_period: 30s');
  });

  it('repeats the image health check', () => {
    expect(compose).toContain('/api/v1/health/ready');
    expect(compose).toContain('interval: 10s');
    expect(compose).toContain('timeout: 3s');
    expect(compose).toContain('retries: 5');
    expect(compose).toContain('start_period: 20s');
  });

  it('passes the runtime variables by name and none of the test-only ones', () => {
    const environment = compose.slice(compose.indexOf('    environment:'), compose.indexOf('    volumes:'));

    expect(environment).toContain('- DATABASE_PASSWORD');
    expect(environment).toContain('- JWT_SECRET');
    expect(environment).toContain('- AI_PROVIDER');
    expect(environment).not.toContain('- TEST_DATABASE_NAME');
    expect(environment).not.toContain('- LIVE_PROVIDER_TESTS');
  });

  it('writes no value into the deployment definition', () => {
    const environment = compose.slice(compose.indexOf('    environment:'), compose.indexOf('    volumes:'));

    for (const line of environment
      .split(/\r?\n/)
      .filter((entry) => entry.trim() !== '' && !entry.includes('environment:'))) {
      expect(line.trim()).toMatch(/^- [A-Z_]+$/);
    }
  });

  it('carries no report path into the container', () => {
    expect(compose).not.toContain('REPORT_STORAGE_PATH');
    expect(compose).not.toContain('strata-reports');
  });
});

describe('the entrypoint script', () => {
  it('calls the migration runner and the application through their package scripts', () => {
    expect(entrypoint).toContain('npm run migration:run');
    expect(entrypoint).toContain('npm run start:prod');
  });

  it('names no path into the build output', () => {
    expect(entrypoint).not.toContain('dist/');
    expect(entrypoint).not.toContain('node dist');
  });

  it('installs the signal handler before the first long-running process starts', () => {
    expect(entrypoint.indexOf('trap shutdown TERM INT')).toBeLessThan(entrypoint.indexOf("pg_ctl -D '$PGDATA' -l"));
  });

  it('runs the seven stages in the documented order', () => {
    const stages = ['stage 1/7', 'stage 2/7', 'stage 3/7', 'stage 4/7', 'stage 5/7', 'stage 6/7', 'stage 7/7'];
    const positions = stages.map((stage) => entrypoint.indexOf(stage));

    expect(positions.every((position) => position > 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(positions);
  });

  it('seeds the demonstration set between the migration and the API', () => {
    expect(entrypoint).toContain('npm run seed:if-absent');
    expect(entrypoint.indexOf('npm run migration:run')).toBeLessThan(entrypoint.indexOf('npm run seed:if-absent'));
    expect(entrypoint.indexOf('npm run seed:if-absent')).toBeLessThan(entrypoint.indexOf('npm run start:prod'));
  });

  it('stops the database after the API has stopped', () => {
    expect(entrypoint).toContain('kill -TERM -- -"$API_PID"');
    expect(entrypoint.indexOf('the API process has stopped')).toBeLessThan(entrypoint.indexOf('stopping PostgreSQL'));
  });

  it('refuses to start without a database password', () => {
    expect(entrypoint).toContain('if [ -z "$DB_PASSWORD" ]');
  });

  it('creates the role without putting the password on the command line', () => {
    const roleCreation = entrypoint
      .split(/\r?\n/)
      .filter((line) => line.includes('createuser'))
      .join('\n');

    expect(roleCreation).toContain('--pwprompt');
    expect(roleCreation).not.toContain('$DB_PASSWORD');
  });

  it('refuses to initialise over a data directory it does not recognise', () => {
    expect(entrypoint).toContain('refusing to initialise over it');
  });

  it('starts the database on the loopback interface only', () => {
    expect(entrypoint).toContain('listen_addresses=127.0.0.1');
  });

  it('keeps the report files on the data directory', () => {
    expect(entrypoint).toContain('REPORT_STORAGE_PATH="$PGDATA/strata-reports"');
    expect(entrypoint).toContain('export REPORT_STORAGE_PATH="$REPORT_STORAGE_PATH"');
  });
});

describe('the image definition', () => {
  it('builds the runtime from a builder stage and a runtime stage', () => {
    const stages = dockerfile
      .split(/^FROM /m)
      .slice(1)
      .map((stage) => stage.split('\n')[0]?.trim());

    expect(stages[0]).toContain('AS builder');
    expect(stages[1]).toContain('AS runtime');
  });

  it('carries a test stage that is never the target of the deployment', () => {
    expect(dockerfile).toContain('AS test');
    expect(dockerfile.indexOf('AS test')).toBeGreaterThan(dockerfile.indexOf('AS runtime'));
  });

  it('installs the development dependencies in the builder stage only', () => {
    expect(dockerfile.indexOf('npm ci')).toBeLessThan(dockerfile.indexOf('AS runtime'));
    expect(runtimeStage()).not.toContain('npm ci');
    expect(runtimeStage()).not.toContain('npm install');
  });

  it('copies the compiled application, the production dependencies, the migrations and the prompt assets', () => {
    expect(dockerfile).toContain('COPY --from=builder /app/node_modules ./node_modules');
    expect(dockerfile).toContain('COPY --from=builder /app/dist ./dist');
    expect(dockerfile).toContain('persistence/migrations');
    expect(dockerfile).toContain('COPY prompts ./prompts');
  });

  it('declares the port, the volume, the health check and the non-root user', () => {
    expect(dockerfile).toContain('EXPOSE 3000');
    expect(dockerfile).toContain('VOLUME /var/lib/postgresql/data');
    expect(dockerfile).toContain('HEALTHCHECK --interval=10s --timeout=3s --retries=5 --start-period=20s');
    expect(dockerfile).toContain('/api/v1/health/ready');
    expect(dockerfile).toContain('USER postgres');
  });

  it('keeps the PostgreSQL binaries on the path', () => {
    expect(dockerfile).toContain('/usr/lib/postgresql/15/bin');
  });
});

describe('the build context exclusions', () => {
  it('leave out everything the runtime image does not need', () => {
    for (const excluded of ['node_modules', 'dist', 'coverage', '.git', 'tmp', '.env']) {
      expect(dockerignore.split(/\r?\n/)).toContain(excluded);
    }
  });

  it('keep the migrations and the prompt assets', () => {
    const patterns = dockerignore.split(/\r?\n/);

    expect(patterns).not.toContain('prompts');
    expect(patterns).not.toContain('migrations');
    expect(patterns).not.toContain('src');
  });
});
