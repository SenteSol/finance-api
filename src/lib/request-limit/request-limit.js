import { rateLimit } from 'express-rate-limit';

export const REQUESTS_PER_MINUTE = 300;

// Far more than anyone needs by hand, for each lender who is logged in
export const limitRequests = rateLimit({
    windowMs: 60 * 1000,
    limit: REQUESTS_PER_MINUTE,
    keyGenerator: ({ user }) => user.email,
    validate: { xForwardedForHeader: false },
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many requests, please try again in a minute' },
});
