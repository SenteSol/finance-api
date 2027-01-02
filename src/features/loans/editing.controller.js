import { currencyOf, parseAmount } from '../../lib/money/money';
import { resolveBorrower } from './borrowers';
import Payments from '../payments/payments.model';
import { findOwnLoan } from './queries/own-loan';
import {
    buildPlan,
    canStartOn,
    coversWholeLoan,
} from './repayments/repayments';
import { invalidDate, unknownClient, unknownLoan } from './responses';
import { buildLoanTerms, isPastDate } from './rules/loan-rules';

class EditingController {
    static async updateLoan(req, res) {
        const { client, clientId, comment, repaymentPlan, ...terms } = req.body;
        const { id } = req.params;
        const loan = await findOwnLoan(req.user.email, req.params.id);
        if (!loan) {
            return unknownLoan(res);
        }
        if (terms.dateDisbursed && !isPastDate(terms.dateDisbursed)) {
            return invalidDate(res);
        }

        if (client || clientId) {
            const borrower = await resolveBorrower(req.user.email, req.body);
            if (!borrower) return unknownClient(res);
            loan.set(borrower);
        }
        loan.comment = comment ?? loan.comment;
        const planFollowsLoan = coversWholeLoan(loan);
        if (Object.keys(terms).length > 0) {
            const payments = await Payments.find({ loanId: id });
            const currency = currencyOf(loan.amount);
            if (
                payments.length > 0 &&
                terms.currency &&
                terms.currency !== currency
            ) {
                return res.status(400).json({
                    message:
                        'The currency cannot change once payments have been made',
                });
            }
            loan.set(
                buildLoanTerms({
                    amount: parseAmount(loan.amount),
                    rate: parseFloat(loan.rate),
                    dateDisbursed: loan.dateDisbursed,
                    currency,
                    ...terms,
                    totalPaid: payments.reduce(
                        (sum, { amountPaid }) => sum + Number(amountPaid),
                        0
                    ),
                })
            );
            if (parseAmount(loan.totalOwed) > 0) loan.dateCleared = undefined;
        }

        if (!canStartOn(repaymentPlan?.startDate, loan.dateDisbursed)) {
            return invalidDate(res);
        }
        if (repaymentPlan) {
            loan.repaymentPlan = buildPlan(loan, repaymentPlan);
        } else if (planFollowsLoan) {
            const { instalments, frequency } = loan.repaymentPlan;
            loan.repaymentPlan = buildPlan(loan, { instalments, frequency });
        }

        await loan.save();
        return res.status(201).json({ message: loan });
    }
}

export default EditingController;
