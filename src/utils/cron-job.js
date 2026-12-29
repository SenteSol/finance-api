import cron from 'node-cron';
import Finance from '../models/Finance';
import {
    addPeriods,
    calculateInterest,
    completedPeriods,
    currencyOf,
    getCurrencyPrice,
    parseAmount,
} from './loans';

const chargeLoan = async (loan) => {
    const { amount, pendingPrinciple, totalOwed, dateUpdated } = loan;
    const periods = completedPeriods(dateUpdated);
    if (periods === 0 || parseAmount(totalOwed) === 0) return false;

    const currency = currencyOf(amount);
    const interest = calculateInterest(
        periods,
        parseAmount(pendingPrinciple || amount),
        parseFloat(loan.rate)
    );

    // Matching on the values we read means that a loan already charged by
    // another worker, or paid in the meantime, is left for the next run.
    const { modifiedCount } = await Finance.updateOne(
        { _id: loan._id, dateUpdated, totalOwed },
        {
            totalOwed: getCurrencyPrice(
                currency,
                parseAmount(totalOwed) + interest
            ),
            interestAmount: getCurrencyPrice(
                currency,
                parseAmount(loan.interestAmount) + interest
            ),
            months: loan.months + periods,
            dateUpdated: addPeriods(dateUpdated, periods),
        }
    );
    return modifiedCount === 1;
};

const tryChargeLoan = async (loan) => {
    try {
        return await chargeLoan(loan);
    } catch (err) {
        console.error(
            `Could not charge interest on loan ${loan.loanId}:`,
            err.message
        );
        return false;
    }
};

// Charges every open loan for the periods it has completed and returns how
// many loans were charged.
export const accrueInterest = async () => {
    const loans = await Finance.find({ dateCleared: null });
    const results = await Promise.all(loans.map(tryChargeLoan));
    return results.filter(Boolean).length;
};

const runAccrual = async () => {
    try {
        const charged = await accrueInterest();
        console.log(`Interest charged on ${charged} loan(s)`);
    } catch (err) {
        console.error('Interest run failed:', err.message);
    }
};

// Runs every day at 23:59, and once on startup to catch up on any run missed
// while the server was down.
export const runCron = () => {
    cron.schedule('59 23 * * *', runAccrual);
    return runAccrual();
};
