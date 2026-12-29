import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import ClientController from '../../controllers/clients';
import { authenticate } from '../../utils/passport';
import { asyncHandler } from '../../utils/handlers';

const router = Router();
router.use(authenticate);

router.get('/', asyncHandler(ClientController.getAllClients));

router.get('/:id', asyncHandler(ClientController.getClient));

router.get('/manager/email', asyncHandler(ClientController.getClientByManager));

router.post(
    '/',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            address: Joi.string().required(),
            clientName: Joi.string().required(),
            city: Joi.string().required(),
            country: Joi.string().required(),
            clientContactEmail: Joi.string().required(),
            clientContactNumber: Joi.string().required(),
        }),
    }),
    asyncHandler(ClientController.addClient)
);

router.put(
    '/:id',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            address: Joi.string(),
            clientName: Joi.string(),
            city: Joi.string(),
            country: Joi.string(),
            clientContactEmail: Joi.string(),
            clientContactNumber: Joi.string(),
        }),
    }),
    asyncHandler(ClientController.updateClient)
);

router.delete('/:id', asyncHandler(ClientController.deleteClient));

export default router;
