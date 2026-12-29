import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import FinanceController from '../../controllers/finance';
import { CURRENCIES } from '../../utils/loans';
import { authenticate } from '../../utils/passport';
import { validatePageQuery } from '../../utils/pagination';

const router = Router();
router.use(authenticate);

router.get('/', FinanceController.getAllLoans);

router.get('/:id', FinanceController.getLoan);

router.get(
    '/manager/email',
    validatePageQuery,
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
        }),
    }),
    FinanceController.updateLoan
);

router.delete('/:id', FinanceController.deleteLoan);

export default router;
