import type { D1Migration } from '@cloudflare/vitest-pool-workers';

declare global {
    namespace Cloudflare {
        interface Env {
            DB: D1Database;
            TEST_MIGRATIONS: D1Migration[];
            TOKEN_ENCRYPTION_KEY: string;
            SESSION_SIGNING_KEY: string;
        }
    }
}
