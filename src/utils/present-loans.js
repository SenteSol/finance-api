import { withClientIds } from './borrowers';
import { summariseRepayment } from './repayments';

// Loans as they are sent, with what is worked out rather than stored
export const presentLoans = async (loans, managerEmail) =>
    (await withClientIds(loans, managerEmail)).map((loan) => ({
        ...loan.toObject(),
        ...summariseRepayment(loan),
    }));
