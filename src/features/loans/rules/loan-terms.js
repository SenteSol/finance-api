import { Joi } from 'celebrate';
import { CURRENCIES } from '../../../lib/money/money';
import { FREQUENCY_DAYS } from '../repayments/repayments';

// Ten years of weekly repayments
const MAX_INSTALMENTS = 520;

// The rules for loan terms, wherever they are sent
export const rate = Joi.number().min(0);
export const currency = Joi.string()
    .valid(...CURRENCIES)
    .insensitive();
export const instalments = Joi.number().integer().min(1).max(MAX_INSTALMENTS);
export const frequency = Joi.string().valid(...Object.keys(FREQUENCY_DAYS));
