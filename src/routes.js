import { Router } from 'express';

import userRoute from './features/users/users.route';
import financeRoute from './features/loans/loans.route';
import clientRoute from './features/clients/clients.route';
import paymentRoute from './features/payments/payments.route';
const routes = Router();

routes.use('/auth', userRoute);
routes.use('/client', clientRoute);
routes.use('/finance', financeRoute);
routes.use('/payment', paymentRoute);

export default routes;
