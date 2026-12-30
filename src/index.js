import express from 'express';
import cors from 'cors';
import { errors } from 'celebrate';
import connectToDatabase from './lib/db/mongoose';
import { applyPassportStrategy } from './features/users/passport';
import { errorHandler } from './lib/errors/error-handler';
import { runCron } from './jobs/interest/interest';
import router from './routes';

const app = express();
const port = process.env.PORT || 8000;

const connected = connectToDatabase();
applyPassportStrategy();

app.use(cors());
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// Express leaves the body undefined when nothing is sent, which would skip
// the checks for missing fields
app.use((req, _res, next) => {
    req.body ??= {};
    next();
});

app.use(router);

app.use((req, res) => {
    return res.status(404).json({
        message: 'Resource not found',
        status: false,
    });
});

app.use(errors());
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
    connected.then(runCron);
    app.listen(port, () => {
        console.log(`Server running on port ${port}`);
    });
}

export default app;
