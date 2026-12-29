// Express 4 ignores rejected promises, which leaves the request hanging, so
// every async handler is wrapped to pass its errors on.
export const asyncHandler = (handler) => (req, res, next) =>
    Promise.resolve()
        .then(() => handler(req, res, next))
        .catch(next);

// Express recognises error handlers by their four arguments
// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
    const status = err.status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
        message: status >= 500 ? 'Something went wrong' : err.message,
    });
};
