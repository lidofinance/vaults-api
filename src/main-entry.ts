import { spawn } from 'node:child_process';
import { join } from 'node:path';

async function bootstrap(): Promise<void> {
  // Environment variables are loaded before running the entrypoint.
  // Kubernetes: node --env-file=/vault/secrets/app ./dist/main-entry.js.
  // Run the existing migration script (including its PostgreSQL advisory lock)
  // in a separate process. Start the API only after it succeeds.
  const migration = spawn(process.execPath, [join(__dirname, 'db/run-migrations.js')], {
    stdio: 'inherit',
  });

  let stopping = false;
  const forwardSignal = (signal: NodeJS.Signals) => {
    stopping = true;
    migration.kill(signal);
  };

  const onTerm = () => forwardSignal('SIGTERM');
  const onInt = () => forwardSignal('SIGINT');

  process.on('SIGTERM', onTerm);
  process.on('SIGINT', onInt);

  let code: number | null;
  try {
    code = await new Promise<number | null>((resolve, reject) => {
      migration.once('error', reject);
      migration.once('exit', resolve);
    });
  } catch {
    console.error(JSON.stringify({ level: 'error', message: 'Failed to start database migration process' }));
    code = 1;
  } finally {
    process.off('SIGTERM', onTerm);
    process.off('SIGINT', onInt);
  }

  if (stopping || code !== 0) {
    process.exit(typeof code === 'number' && code !== 0 ? code : 1);
  }

  // Run Nest in the original Node.js process (PID 1 in the container).
  await import('./main');
}

bootstrap();
