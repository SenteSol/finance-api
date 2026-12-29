import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import FinanceController from '../../controllers/finance';
import passport from 'passport';
import { CURRENCIES } from '../../utils/loans';

const router = Router();

router.get('/', FinanceController.getAllLoans);

router.get(
    '/:id',
    passport.authenticate('jwt', { session: false }, null),
    FinanceController.getLoan
);

router.get(
    '/manager/email',
    passport.authenticate('jwt', { session: false }, null),
    FinanceController.getLoansByManager
);

router.post(
    '/',
    passport.authenticate('jwt', { session: false }, null),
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
    FinanceController.addLoan
);

router.put(
    '/:id',
    passport.authenticate('jwt', { session: false }, null),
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
    FinanceController.updateLoan
);

router.delete(
    '/:id',
    passport.authenticate('jwt', { session: false }, null),
    FinanceController.deleteLoan
);

export default router;
