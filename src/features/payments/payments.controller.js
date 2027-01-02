import dayjs from 'dayjs';
import Loans from '../loans/loans.model';
import { findOwnLoan } from '../loans/queries/own-loan';
import { invalidDate, loanChanged, unknownLoan } from '../loans/responses';
import { findPage } from '../../lib/pagination/pagination';
import Payments from './payments.model';
import {
    addPayment,
    findLoanOfPayment,
    removePayment,
} from './payments.service';

const unknownPayment = (res) =>
    res.status(200).json({ message: 'This payment does not exist' });

class PaymentsController {
    static async getAllPayments(req, res) {
        const loanIds = await Loans.distinct('loanId', {
            managerEmail: req.user.email,
        });
        const payments = await Payments.find({ loanId: { $in: loanIds } }).sort(
            { _id: -1 }
        );
        if (payments.length === 0) {
            return res.status(200).json({
                message: 'There are no payments disbursed',
            });
        }
        res.json(payments);
    }
    static async getPaymentByLoanId(req, res) {
        const { loanId } = req.params;
        const loan = await findOwnLoan(req.user.email, loanId);
        if (req.query.page) {
            return res.json(
                loan
                    ? await findPage(Payments, { loanId }, req.query)
                    : { items: [], total: 0 }
            );
        }
        const loanPayments = loan
            ? await Payments.find({ loanId }).sort({ _id: -1 })
            : [];
        if (loanPayments.length === 0) {
            return res.status(200).json({
                message: 'There are no payments for this loan',
            });
        }
        res.json(loanPayments);
    }
    static async getPayment(req, res) {
        const { paymentId } = req.params;
        const loan = await findLoanOfPayment(req.user.email, paymentId);
        const payment = loan && (await Payments.findOne({ paymentId }));
        if (!payment) {
            return unknownPayment(res);
        }
        res.json(payment);
    }
    static async makeLoanPayment(req, res) {
        if (!dayjs(req.body.datePaid).isValid()) return invalidDate(res);
        const loan = await findOwnLoan(req.user.email, req.params.loanId);
        if (!loan) return unknownLoan(res);

        const { refusal, newPayment } = await addPayment(loan, req.body);
        if (refusal) return res.status(400).json({ message: refusal });
        if (!newPayment) return loanChanged(res);
        res.status(201).json({
            newPayment,
            message: 'You have added a payment',
        });
    }

    static async deletePayment(req, res) {
        const { id } = req.params;
        const loan = await findLoanOfPayment(req.user.email, id);
        if (!loan) return unknownPayment(res);

        const { isFound, isUpdated } = await removePayment(loan, id);
        if (!isFound) return unknownPayment(res);
        if (!isUpdated) return loanChanged(res);
        return res.status(204).json({});
    }
}

export default PaymentsController;
