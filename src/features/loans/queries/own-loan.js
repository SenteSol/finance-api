import Loans from '../loans.model';

export const findOwnLoan = (managerEmail, loanId) =>
    Loans.findOne({ loanId, managerEmail });
