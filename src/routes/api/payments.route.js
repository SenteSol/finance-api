import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import PaymentsController from '../../controllers/payments';
import { CURRENCIES } from '../../utils/loans';
import { authenticate } from '../../utils/passport';
import { validatePageQuery } from '../../utils/pagination';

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
