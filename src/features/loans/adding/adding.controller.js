import shortid from 'shortid';
import { createBorrower, resolveBorrower } from '../../clients/borrowers';
import Finance from '../loans.model';
import { buildPlan, canStartOn } from '../repayments/repayments';
import { invalidDate, unknownClient } from '../responses';
import { buildLoanTerms, isPastDate } from '../rules/loan-rules';

class AddingController {
    static async addLoan(req, res) {
        const { email: managerEmail } = req.user;
        const {
            amount,
            rate,
            dateDisbursed,
            currency,
            comment,
            repaymentPlan,
            newClient,
        } = req.body;
        if (!isPastDate(dateDisbursed)) return invalidDate(res);
        if (!canStartOn(repaymentPlan?.startDate, dateDisbursed)) {
            return invalidDate(res);
        }
        const borrower = newClient
            ? await createBorrower(managerEmail, newClient)
            : await resolveBorrower(managerEmail, req.body);
        if (!borrower) return unknownClient(res);

        const newLoan = new Finance({
            loanId: shortid.generate(),
            ...borrower,
            managerEmail,
            comment,
            ...buildLoanTerms({ amount, rate, currency, dateDisbursed }),
        });

        if (repaymentPlan) {
            newLoan.repaymentPlan = buildPlan(newLoan, repaymentPlan);
        }

        const loan = await newLoan.save();
        res.status(201).json({
            loan,
            message: 'You have  added a new loan',
        });
    }
}

export default AddingController;
