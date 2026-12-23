import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

export default defineConfig({
    plugins: [
        cloudflareTest(async () => ({
            wrangler: { configPath: './wrangler.toml' },
            miniflare: {
                bindings: {
                    TEST_MIGRATIONS: await readD1Migrations('./migrations'),
                    TOKEN_ENCRYPTION_KEY: 'test-only-token-encryption-key-32chars',
                    SESSION_SIGNING_KEY: 'test-only-session-signing-key-32chars!',
                },
            },
        })),
    ],
    test: {
        include: ['test/**/*.test.ts'],
        setupFiles: ['./test/setup.ts'],
    },
});
