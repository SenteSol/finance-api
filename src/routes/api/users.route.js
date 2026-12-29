import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import UserController from '../../controllers/users';
import { authenticate } from '../../utils/passport';
import { asyncHandler } from '../../utils/handlers';

const router = Router();

router.get('/', authenticate, asyncHandler(UserController.getUsers));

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
    asyncHandler(UserController.addUser)
);

router.post(
    '/login',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            email: Joi.string().required(),
            password: Joi.string().required(),
        }),
    }),
    asyncHandler(UserController.loginUser)
);

export default router;
