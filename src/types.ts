export type Bindings = {
    DB: D1Database;
    /** Optional: absent where the plan or environment has no rate limiting. */
    LOGIN_LIMITER?: RateLimit;
    CARD_LIMITER?: RateLimit;
    GITHUB_CLIENT_ID: string;
    GITHUB_CLIENT_SECRET: string;
    TOKEN_ENCRYPTION_KEY: string;
    SESSION_SIGNING_KEY: string;
    ENABLE_DEBUG_LOGIN: string;
    ENABLE_DEMO: string;
};
