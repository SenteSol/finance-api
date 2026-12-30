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

// Closed loans were paid back, settled for less or written off
export const isClosed = ({ dateCleared, dateWrittenOff }) =>
    Boolean(dateCleared || dateWrittenOff);

export const completedPeriods = (since, until = dayjs()) => {
    const days = dayjs(until).startOf('day').diff(dayjs(since), 'day');
    return Math.max(0, Math.floor(days / PERIOD_DAYS));
};

export const addPeriods = (date, periods) =>
    dayjs(date)
        .add(periods * PERIOD_DAYS, 'day')
        .format(DATE_FORMAT);

export const calculateInterest = (periods, principal, rate) =>
    periods * principal * (rate / 100);

export const principalOf = ({ pendingPrinciple, amount }) =>
    parseAmount(pendingPrinciple || amount);

// The changes that charge an open loan for the periods it completed by `until`,
// or null when nothing is due.
export const chargeInterest = (loan, until) => {
    const { amount, totalOwed, interestAmount, dateUpdated } = loan;
    const periods = completedPeriods(dateUpdated, until);
    if (periods === 0 || parseAmount(totalOwed) === 0) return null;

    const currency = currencyOf(amount);
    const interest = calculateInterest(
        periods,
        principalOf(loan),
        parseFloat(loan.rate)
    );
    return {
        totalOwed: getCurrencyPrice(
            currency,
            parseAmount(totalOwed) + interest
        ),
        interestAmount: getCurrencyPrice(
            currency,
            parseAmount(interestAmount) + interest
        ),
        months: loan.months + periods,
        dateUpdated: addPeriods(dateUpdated, periods),
    };
};

// A payment covers unpaid interest first, then the principal
export const applyPayment = (loan, paid) => {
    const currency = currencyOf(loan.amount);
    const principal = principalOf(loan);
    const totalOwed = getCurrencyPrice(
        currency,
        parseAmount(loan.totalOwed) - paid
    );
    const principalLeft = Math.min(principal, parseAmount(totalOwed));
    return {
        totalOwed,
        pendingPrinciple: getCurrencyPrice(currency, principalLeft),
        principalPaid: getCurrencyPrice(currency, principal - principalLeft),
    };
};

// Payments saved before `principalPaid` existed took everything below the
// amount lent off the principal.
const principalPaidBy = (payment, lent) =>
    payment.principalPaid
        ? parseAmount(payment.principalPaid)
        : Math.min(lent, parseAmount(payment.previousPendingAmount)) -
          Math.min(lent, parseAmount(payment.amountPending));

export const reversePayment = (loan, payment) => {
    const currency = currencyOf(loan.amount);
    const lent = parseAmount(loan.amount);
    const totalOwed =
        parseAmount(loan.totalOwed) + parseAmount(payment.amountPaid);
    const principal = principalOf(loan) + principalPaidBy(payment, lent);
    return {
        totalOwed: getCurrencyPrice(currency, totalOwed),
        pendingPrinciple: getCurrencyPrice(
            currency,
            Math.min(principal, lent, totalOwed)
        ),
    };
};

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
