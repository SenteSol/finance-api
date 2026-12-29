import express from 'express';
import cors from 'cors';
import { errors } from 'celebrate';
import connectToDatabase from './db/mongoose';
import { applyPassportStrategy } from './utils/passport';
import { errorHandler } from './utils/error-handler';
import { runCron } from './utils/cron-job';
import router from './routes';

const app = express();
const port = process.env.PORT || 8000;

const connected = connectToDatabase();
applyPassportStrategy();

app.use(cors());
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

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
