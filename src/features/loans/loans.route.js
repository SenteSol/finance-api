import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import AddingController from './adding/adding.controller';
import ClosingController, {
    CLOSING_REASONS,
} from './closing/closing.controller';
import EditingController from './editing/editing.controller';
import FinanceController from './loans.controller';
import { CURRENCIES } from '../../lib/money/money';
import { authenticate } from '../users/passport';
import { LOAN_STATUSES } from './queries/filters';
import { validatePageQuery } from '../../lib/pagination/pagination';
import { currency, frequency, instalments, rate } from './rules/loan-terms';

const repaymentPlan = Joi.object().keys({
    instalments: instalments.required(),
    frequency: frequency.required(),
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
                newClient: Joi.object().keys({
                    clientName: Joi.string().trim().required(),
                    clientContactNumber: Joi.string().trim().required(),
                }),
                amount: Joi.number().positive().required(),
                currency: currency.required(),
                rate: rate.required(),
                dateDisbursed: Joi.string().required(),
                comment: Joi.string().allow(''),
                repaymentPlan,
            })
            .or('client', 'clientId', 'newClient')
            .without('newClient', ['client', 'clientId']),
    }),
    AddingController.addLoan
);

router.put(
    '/:id',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            client: Joi.string(),
            clientId: Joi.string(),
            amount: Joi.number().positive(),
            currency,
            rate,
            dateDisbursed: Joi.string(),
            comment: Joi.string().allow(''),
            repaymentPlan,
        }),
    }),
    EditingController.updateLoan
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
    ClosingController.closeLoan
);

router.post('/:id/reopen', ClosingController.reopenLoan);

router.delete('/:id', FinanceController.deleteLoan);

export default router;
