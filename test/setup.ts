import { applyD1Migrations, env } from 'cloudflare:test';
import { beforeEach } from 'vitest';
import { resetMemoryLimits } from '../src/middleware/rateLimit';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);

beforeEach(resetMemoryLimits);
