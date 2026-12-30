import dayjs from 'dayjs';
import {
    calculateInterest,
    chargeInterest,
    DATE_FORMAT,
    isClosed,
    PERIOD_DAYS,
    principalOf,
} from '../rules/loan-rules';
import {
    currencyOf,
    getCurrencyPrice,
    parseAmount,
} from '../../../lib/money/money';

// A month is as long as an interest period, so that they never drift apart
export const FREQUENCY_DAYS = { weekly: 7, monthly: PERIOD_DAYS };

const roundToCents = (amount) => Math.round(amount * 100) / 100;

const isSameDay = (a, b) => dayjs(a).isSame(dayjs(b), 'day');

const unpaidInterestOf = (loan) =>
    Math.max(0, roundToCents(parseAmount(loan.totalOwed) - principalOf(loan)));

const dueDateOf = ({ startDate, frequency }, number) =>
    dayjs(startDate).add(number * FREQUENCY_DAYS[frequency], 'day');

// What should be left of the principal after a number of repayments
const plannedPrincipalAfter = ({ principal, instalments }, number) =>
    roundToCents(
        (parseAmount(principal) * (instalments - number)) / instalments
    );

// A plan covers the whole loan when it starts the day the loan was given.
// Otherwise it covers what is left, with unpaid interest due first.
export const buildPlan = (loan, { instalments, frequency, startDate }) => {
    const currency = currencyOf(loan.amount);
    const start = startDate ?? loan.dateDisbursed;
    const isWholeLoan = isSameDay(start, loan.dateDisbursed);
    return {
        instalments,
        frequency,
        startDate: start,
        principal: getCurrencyPrice(
            currency,
            isWholeLoan ? parseAmount(loan.amount) : principalOf(loan)
        ),
        interest: getCurrencyPrice(
            currency,
            isWholeLoan ? 0 : unpaidInterestOf(loan)
        ),
    };
};

// A plan that covers the whole loan follows it when the loan is corrected
export const coversWholeLoan = ({ repaymentPlan, dateDisbursed }) =>
    Boolean(repaymentPlan) && isSameDay(repaymentPlan.startDate, dateDisbursed);

// A plan can't start on a past day other than the one the loan was given on,
// because it is unknown what was owed then. Yesterday may still be today for
// someone in another time zone.
export const canStartOn = (startDate, dateDisbursed) =>
    !startDate ||
    isSameDay(startDate, dateDisbursed) ||
    !dayjs(startDate).isBefore(dayjs().subtract(1, 'day'), 'day');

// How many interest charges fall after `from`, up to and including `to`
const chargesBetween = (dateUpdated, from, to) => {
    const chargesUpTo = (date) =>
        Math.floor(date.diff(dayjs(dateUpdated), 'day') / PERIOD_DAYS);
    return chargesUpTo(to) - chargesUpTo(from);
};

// The number of the repayment that something from a given day is due with
const instalmentFor = (plan, date) => {
    const days = dayjs(date).diff(dayjs(plan.startDate), 'day');
    const number = Math.ceil(days / FREQUENCY_DAYS[plan.frequency]);
    return Math.min(Math.max(number, 1), plan.instalments);
};

// Payments cover interest first, so the principal has not changed since the
// oldest unpaid charge, and every unpaid charge is equally large.
const unpaidCharges = (loan) => {
    const { repaymentPlan: plan, dateUpdated, months, rate } = loan;
    const unpaid = unpaidInterestOf(loan);
    if (unpaid === 0) return [];

    const charge = roundToCents(
        calculateInterest(1, principalOf(loan), parseFloat(rate))
    );
    const count = charge
        ? Math.min(Math.ceil(unpaid / charge), Math.max(months, 1))
        : 1;
    return Array.from({ length: count }, (_, age) => ({
        instalment: instalmentFor(
            plan,
            dayjs(dateUpdated).subtract(age * PERIOD_DAYS, 'day')
        ),
        // The oldest charge takes whatever the newer ones don't explain
        amount: age === count - 1 ? unpaid - charge * (count - 1) : charge,
    }));
};

// How many repayments fall before a day
const countDue = (plan, day) =>
    Array.from({ length: plan.instalments }, (_, i) =>
        dueDateOf(plan, i + 1)
    ).filter((date) => date.isBefore(day)).length;

// How many repayments are fully covered, and how many should have been
const measureProgress = (loan) => {
    const { repaymentPlan: plan } = loan;
    const principal = principalOf(loan);
    const charges = unpaidCharges(loan);
    const numbers = Array.from({ length: plan.instalments }, (_, i) => i + 1);

    const isMissing = (number) =>
        principal > plannedPrincipalAfter(plan, number) ||
        charges.some(({ instalment }) => instalment <= number);
    const firstMissing = numbers.find(isMissing);
    return {
        charges,
        paid: firstMissing ? firstMissing - 1 : plan.instalments,
        due: countDue(plan, dayjs().startOf('day')),
    };
};

const statusOf = (number, { paid, due }) => {
    if (number <= paid) return 'paid';
    return number <= due ? 'late' : 'upcoming';
};

// Every repayment of a loan's plan, and what it covers
export const buildSchedule = (loan) => {
    const { repaymentPlan: plan, dateUpdated } = loan;
    if (!plan) return [];

    const currency = currencyOf(loan.amount);
    const progress = measureProgress(loan);
    return Array.from({ length: plan.instalments }, (_, i) => {
        const before = plannedPrincipalAfter(plan, i);
        const principal = before - plannedPrincipalAfter(plan, i + 1);
        const dueDate = dueDateOf(plan, i + 1);
        const charges = chargesBetween(
            dateUpdated,
            dueDateOf(plan, i),
            dueDate
        );
        const interest =
            calculateInterest(charges, before, parseFloat(loan.rate)) +
            (i === 0 ? parseAmount(plan.interest) : 0);
        return {
            number: i + 1,
            dueDate: dueDate.format(DATE_FORMAT),
            principal: getCurrencyPrice(currency, principal),
            interest: getCurrencyPrice(currency, interest),
            total: getCurrencyPrice(currency, principal + interest),
            status: statusOf(i + 1, progress),
        };
    });
};

// What has to be paid for a number of repayments to be covered
const amountUpTo = (loan, charges, number) => {
    const principal = Math.max(
        0,
        principalOf(loan) - plannedPrincipalAfter(loan.repaymentPlan, number)
    );
    return charges
        .filter(({ instalment }) => instalment <= number)
        .reduce((total, { amount }) => total + amount, principal);
};

// The next repayment, and what has to be paid today to be up to date. Interest
// is only charged at the end of the day, so today's is added here.
const summariseNext = (loan) => {
    const { repaymentPlan: plan, amount } = loan;
    const current = {
        ...(loan.toObject?.() ?? loan),
        ...chargeInterest(loan),
    };
    const { charges, paid } = measureProgress(current);
    const today = dayjs().startOf('day');
    const due = countDue(plan, today.add(1, 'day'));
    const hasNext = !isClosed(loan) && paid < plan.instalments;
    return {
        nextDueDate: hasNext
            ? dueDateOf(plan, paid + 1).format(DATE_FORMAT)
            : undefined,
        amountDue: getCurrencyPrice(
            currencyOf(amount),
            hasNext && paid < due ? amountUpTo(current, charges, due) : 0
        ),
    };
};

// When a loan should be paid back, and how far behind it is
export const summariseRepayment = (loan) => {
    const { repaymentPlan: plan } = loan;
    if (!plan) return {};

    const { charges, paid, due } = measureProgress(loan);
    const isLate = !isClosed(loan) && paid < due;
    return {
        dueDate: dueDateOf(plan, plan.instalments).format(DATE_FORMAT),
        daysLate: isLate
            ? dayjs()
                  .startOf('day')
                  .diff(dueDateOf(plan, paid + 1), 'day')
            : 0,
        amountLate: getCurrencyPrice(
            currencyOf(loan.amount),
            isLate ? amountUpTo(loan, charges, due) : 0
        ),
        ...summariseNext(loan),
    };
};
