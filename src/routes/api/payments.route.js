import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import PaymentsController from '../../controllers/payments';
import { CURRENCIES } from '../../utils/loans';
import { authenticate } from '../../utils/passport';
import { asyncHandler } from '../../utils/handlers';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(PaymentsController.getAllPayments));

router.get(
    '/loans/:loanId',
    asyncHandler(PaymentsController.getPaymentByLoanId)
);

router.get('/:paymentId', asyncHandler(PaymentsController.getPayment));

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
    asyncHandler(PaymentsController.makeLoanPayment)
);

router.delete('/:id', asyncHandler(PaymentsController.deletePayment));

export default router;
