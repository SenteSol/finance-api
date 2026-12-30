import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import PaymentsController from './payments.controller';
import { CURRENCIES } from '../../lib/money/money';
import { authenticate } from '../users/passport';
import { validatePageQuery } from '../../lib/pagination/pagination';

const router = Router();
router.use(authenticate);

router.get('/', PaymentsController.getAllPayments);

router.get(
    '/loans/:loanId',
    validatePageQuery(),
    PaymentsController.getPaymentByLoanId
);

router.get('/:paymentId', PaymentsController.getPayment);

router.post(
    '/:loanId',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            amount: Joi.number().positive().required(),
            datePaid: Joi.string().required(),
            currency: Joi.string()
                .valid(...CURRENCIES)
                .insensitive()
                .required(),
            comment: Joi.string().allow(''),
        }),
    }),
    PaymentsController.makeLoanPayment
);

router.delete('/:id', PaymentsController.deletePayment);

export default router;
