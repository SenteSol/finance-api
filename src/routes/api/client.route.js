import { Router } from 'express';
import { celebrate, Joi, Segments } from 'celebrate';
import ClientController from '../../controllers/clients';
import { authenticate } from '../../utils/passport';
import { CLIENT_LOANS } from '../../utils/filters';
import { validatePageQuery } from '../../utils/pagination';

const router = Router();
router.use(authenticate);

router.get('/', ClientController.getAllClients);

router.get('/:id', ClientController.getClient);

router.get(
    '/manager/email',
    validatePageQuery({ loans: CLIENT_LOANS }),
    ClientController.getClientByManager
);

router.post(
    '/',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            address: Joi.string().allow(''),
            clientName: Joi.string().required(),
            city: Joi.string().allow(''),
            country: Joi.string().allow(''),
            clientContactEmail: Joi.string().allow(''),
            clientContactNumber: Joi.string().required(),
        }),
    }),
    ClientController.addClient
);

router.put(
    '/:id',
    celebrate({
        [Segments.BODY]: Joi.object().keys({
            address: Joi.string().allow(''),
            clientName: Joi.string(),
            city: Joi.string().allow(''),
            country: Joi.string().allow(''),
            clientContactEmail: Joi.string().allow(''),
            clientContactNumber: Joi.string(),
        }),
    }),
    ClientController.updateClient
);

router.delete('/:id', ClientController.deleteClient);

export default router;
