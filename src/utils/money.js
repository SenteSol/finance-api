import { currencyOf, parseAmount } from './loans';

// How many dollars one unit of each currency is worth. These rates are fixed,
// and only used to compare and add up loans in different currencies.
export const DOLLARS_PER = { USD: 1, UGX: 1 / 3500, EUR: 1.2 };

const roundToCents = (amount) => Math.round(amount * 100) / 100;

export const centsToDollars = (cents, currency) =>
    roundToCents((cents / 100) * DOLLARS_PER[currency]);

export const amountToDollars = (formatted) =>
    centsToDollars(parseAmount(formatted) * 100, currencyOf(formatted));

export const sumDollars = (amounts) =>
    roundToCents(amounts.reduce((total, amount) => total + amount, 0));
