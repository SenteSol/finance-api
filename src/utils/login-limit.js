import { rateLimit } from 'express-rate-limit';

export const MAX_ATTEMPTS = 10;
const WAIT_MINUTES = 15;

// Counts failed logins for each email, so that passwords can't be guessed.
// Express can't see who is calling behind the host's proxy, so there is no
// address to count by.
export const limitLogins = rateLimit({
    windowMs: WAIT_MINUTES * 60 * 1000,
    limit: MAX_ATTEMPTS,
    skipSuccessfulRequests: true,
    keyGenerator: ({ body }) => body.email.trim().toLowerCase(),
    validate: { xForwardedForHeader: false },
    standardHeaders: true,
    legacyHeaders: false,
    message: {
        message: `Too many attempts, please try again in ${WAIT_MINUTES} minutes`,
    },
});
