import cron from 'node-cron';
import Finance from '../../features/loans/loans.model';
import { chargeInterest } from '../../features/loans/rules/loan-rules';
import { updateIfUnchanged } from '../../features/loans/queries/loan-updates';

// A loan already charged by another worker, or paid in the meantime, is left
// for the next run.
const chargeLoan = async (loan) => {
    const charge = chargeInterest(loan);
    return charge !== null && updateIfUnchanged(loan, charge);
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
    const loans = await Finance.find({
        dateCleared: null,
        dateWrittenOff: null,
    });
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
