import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import FinanceController, { CLOSING_REASONS } from '../../controllers/finance';
import { CURRENCIES } from '../../utils/loans';
import { authenticate } from '../../utils/passport';
import { LOAN_STATUSES } from '../../utils/filters';
import { validatePageQuery } from '../../utils/pagination';
import { FREQUENCY_DAYS } from '../../utils/repayments';

// Ten years of weekly repayments
const MAX_INSTALMENTS = 520;

const repaymentPlan = Joi.object().keys({
    instalments: Joi.number().integer().min(1).max(MAX_INSTALMENTS).required(),
    frequency: Joi.string()
        .valid(...Object.keys(FREQUENCY_DAYS))
        .required(),
    startDate: Joi.string().isoDate().raw(),
});

const router = Router();
router.use(authenticate);

router.get('/', FinanceController.getAllLoans);

router.get('/summary', FinanceController.getSummary);

router.get('/today', FinanceController.getToday);

router.get('/:id', FinanceController.getLoan);

router.get(
    '/manager/email',
    validatePageQuery({
        status: LOAN_STATUSES,
        currency: CURRENCIES,
        year: Joi.string().pattern(/^\d{4}$/),
    }),
    FinanceController.getLoansByManager
);

router.post(
    '/',
    celebrate({
        [Segments.BODY]: Joi.object()
            .keys({
                client: Joi.string(),
                clientId: Joi.string(),
                amount: Joi.number().positive().required(),
                currency: Joi.string()
                    .valid(...CURRENCIES)
                    .insensitive()
                    .required(),
                rate: Joi.number().min(0).required(),
                dateDisbursed: Joi.string().required(),
                comment: Joi.string().allow(''),
                repaymentPlan,
            })
            .or('client', 'clientId'),
    }),
    FinanceController.addLoan
);

router.put(
    '/:id',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            client: Joi.string(),
            clientId: Joi.string(),
            amount: Joi.number().positive(),
            currency: Joi.string()
                .valid(...CURRENCIES)
                .insensitive(),
            rate: Joi.number().min(0),
            dateDisbursed: Joi.string(),
            comment: Joi.string().allow(''),
            repaymentPlan,
        }),
    }),
    FinanceController.updateLoan
);

router.post(
    '/:id/close',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            reason: Joi.string()
                .valid(...CLOSING_REASONS)
                .required(),
        }),
    }),
    FinanceController.closeLoan
);

router.post('/:id/reopen', FinanceController.reopenLoan);

router.delete('/:id', FinanceController.deleteLoan);

export default router;
