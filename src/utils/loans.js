import Dinero from 'dinero.js';
import dayjs from 'dayjs';

export const CURRENCIES = ['USD', 'UGX', 'EUR'];
export const DATE_FORMAT = 'YYYY-MM-DD';
export const PERIOD_DAYS = 30;

export const getCurrencyPrice = (currency, amount) => {
    const code = currency?.toUpperCase();
    return Dinero({
        amount: Math.round(amount * 100),
        currency: CURRENCIES.includes(code) ? code : 'EUR',
        precision: 2,
    }).toFormat();
};

export const parseAmount = (formatted) =>
    parseFloat(formatted.replace(/[^\d.-]/g, ''));

export const currencyOf = (formatted) => {
    if (formatted.includes('UGX')) return 'UGX';
    if (formatted.includes('$')) return 'USD';
    return 'EUR';
};

export const completedPeriods = (since) => {
    const days = dayjs().startOf('day').diff(dayjs(since), 'day');
    return Math.max(0, Math.floor(days / PERIOD_DAYS));
};

export const addPeriods = (date, periods) =>
    dayjs(date)
        .add(periods * PERIOD_DAYS, 'day')
        .format(DATE_FORMAT);

export const calculateInterest = (periods, principal, rate) =>
    periods * principal * (rate / 100);

// The stored figures for a loan, worked out from the day it was disbursed.
export const buildLoanTerms = ({
    amount,
    rate,
    currency,
    dateDisbursed,
    totalPaid = 0,
}) => {
    const months = completedPeriods(dateDisbursed);
    const interest = calculateInterest(months, amount, rate);
    const totalOwed = Math.max(0, amount + interest - totalPaid);
    return {
        amount: getCurrencyPrice(currency, amount),
        pendingPrinciple: getCurrencyPrice(
            currency,
            Math.min(amount, totalOwed)
        ),
        rate: `${rate}%`,
        dateDisbursed,
        months,
        interestAmount: getCurrencyPrice(currency, interest),
        totalOwed: getCurrencyPrice(currency, totalOwed),
        dateUpdated: addPeriods(dateDisbursed, months),
    };
};
