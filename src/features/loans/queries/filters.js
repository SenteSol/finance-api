import Loans from '../loans.model';
import { summariseRepayment } from '../repayments/repayments';

export const LOAN_STATUSES = ['open', 'late', 'cleared', 'written-off'];

// Amounts are stored as text, such as "UGX 0.00"
const NOTHING = /^\D*0(\.0+)?$/;

const IS_WRITTEN_OFF = { dateWrittenOff: { $ne: null } };

export const IS_OPEN = {
    dateCleared: null,
    dateWrittenOff: null,
    totalOwed: { $not: NOTHING },
};

const CURRENCY_FILTERS = {
    USD: { amount: /\$/ },
    UGX: { amount: /UGX/ },
    EUR: { amount: { $not: /\$|UGX/ } },
};

// How late a loan is depends on today, so it can't be looked up directly
export const findLateLoans = async (managerEmail) => {
    const loans = await Loans.find({
        managerEmail,
        ...IS_OPEN,
        repaymentPlan: { $ne: null },
    });
    return loans.filter((loan) => summariseRepayment(loan).daysLate > 0);
};

const byStatus = async (managerEmail, status) => {
    if (status === 'open') return IS_OPEN;
    if (status === 'cleared') return { $nor: [IS_OPEN, IS_WRITTEN_OFF] };
    if (status === 'written-off') return IS_WRITTEN_OFF;
    if (status === 'late') {
        const loans = await findLateLoans(managerEmail);
        return { _id: { $in: loans.map(({ _id }) => _id) } };
    }
    return {};
};

export const filterLoans = async (
    managerEmail,
    { status, currency, year }
) => ({
    managerEmail,
    ...(await byStatus(managerEmail, status)),
    ...CURRENCY_FILTERS[currency],
    ...(year && { dateDisbursed: { $regex: `^${year}-` } }),
});
