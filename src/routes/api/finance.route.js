import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import FinanceController from '../../controllers/finance';
import { CURRENCIES } from '../../utils/loans';
import { authenticate } from '../../utils/passport';
import { asyncHandler } from '../../utils/handlers';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(FinanceController.getAllLoans));

router.get('/:id', asyncHandler(FinanceController.getLoan));

router.get('/manager/email', asyncHandler(FinanceController.getLoansByManager));

router.post(
    '/',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            client: Joi.string().required(),
            amount: Joi.number().positive().required(),
            currency: Joi.string()
                .valid(...CURRENCIES)
                .insensitive()
                .required(),
            rate: Joi.number().min(0).required(),
            dateDisbursed: Joi.string().required(),
            comment: Joi.string().allow(''),
        }),
    }),
    asyncHandler(FinanceController.addLoan)
);

router.put(
    '/:id',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            client: Joi.string(),
            amount: Joi.number().positive(),
            currency: Joi.string()
                .valid(...CURRENCIES)
                .insensitive(),
            rate: Joi.number().min(0),
            dateDisbursed: Joi.string(),
            comment: Joi.string().allow(''),
        }),
    }),
    asyncHandler(FinanceController.updateLoan)
);

router.delete('/:id', asyncHandler(FinanceController.deleteLoan));

export default router;
