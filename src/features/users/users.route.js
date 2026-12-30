import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import UserController from './users.controller';
import {
    currency,
    frequency,
    instalments,
    rate,
} from '../loans/rules/loan-terms';
import { limitLogins } from './login-limit/login-limit';
import { authenticate } from './passport';

const router = Router();

router.get('/', authenticate, UserController.getUsers);

router.post(
    '/',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            firstName: Joi.string().required(),
            lastName: Joi.string().required(),
            email: Joi.string().required(),
            password: Joi.string().required(),
            confirmPassword: Joi.string().required(),
        }),
    }),
    UserController.addUser
);

router.put(
    '/loan-defaults',
    authenticate,
    celebrate({
        [Segments.BODY]: Joi.object()
            .keys({
                rate: rate.required(),
                currency: currency.required(),
                frequency,
                instalments,
            })
            .and('frequency', 'instalments'),
    }),
    UserController.setLoanDefaults
);

router.post(
    '/login',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            email: Joi.string().required(),
            password: Joi.string().required(),
        }),
    }),
    limitLogins,
    UserController.loginUser
);

export default router;
