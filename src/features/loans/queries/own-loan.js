import Finance from '../loans.model';

export const findOwnLoan = (req) =>
    Finance.findOne({
        loanId: req.params.id,
        managerEmail: req.user.email,
    });
