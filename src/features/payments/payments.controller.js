import Payments from './payments.model';
import shortid from 'shortid';
import Finance from '../loans/loans.model';
import {
    applyPayment,
    chargeInterest,
    isClosed,
    reversePayment,
} from '../loans/rules/loan-rules';
import { currencyOf, parseAmount } from '../../lib/money/money';
import { loanChanged, updateIfUnchanged } from '../loans/queries/loan-updates';
import { findPage } from '../../lib/pagination/pagination';
import dayjs from 'dayjs';

// Payments don't store their manager, so ownership comes from the loan
const findOwnLoan = (req, loanId) =>
    Finance.findOne({ loanId, managerEmail: req.user.email });

const findLoanOfPayment = async (req, paymentId) => {
    const payment = await Payments.findOne({ paymentId });
    return payment && findOwnLoan(req, payment.loanId);
};

// Interest is never charged ahead of time, even if a payment is dated ahead
const upToToday = (date) =>
    dayjs(date).isAfter(dayjs()) ? dayjs() : dayjs(date);

const CLOSED_COMMENT = 'Loan closed';

// Updates the loan, undoing the change to its payment if that doesn't work out,
// so that the balance always matches the payments.
const updateLoanOrUndo = async (loan, changes, undo) => {
    let isUpdated = false;
    try {
        isUpdated = await updateIfUnchanged(loan, changes);
    } finally {
        if (!isUpdated) await undo();
    }
    return isUpdated;
};

class PaymentsController {
    static async getAllPayments(req, res) {
        const loanIds = await Finance.distinct('loanId', {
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
        const loan = await findOwnLoan(req, loanId);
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
        const loan = await findLoanOfPayment(req, paymentId);
        const payment = loan && (await Payments.findOne({ paymentId }));
        if (!payment) {
            return res.status(200).json({
                message: 'This payment does not exist',
            });
        }
        res.json(payment);
    }
    static async makeLoanPayment(req, res) {
        const { loanId } = req.params;
        const { amount, comment, datePaid, currency } = req.body;
        if (!dayjs(datePaid).isValid()) {
            return res.status(400).json({
                message: 'Invalid date, please check the provided date',
            });
        }
        const loan = await findOwnLoan(req, loanId);
        if (!loan) {
            return res.status(200).json({
                message: 'There are no loans disbursed with this id',
            });
        }

        if (isClosed(loan)) {
            return res.status(400).json({
                message: 'This loan is closed, reopen it to add a payment',
            });
        }
        const loanCurrency = currencyOf(loan.amount);
        if (currency !== loanCurrency) {
            return res.status(400).json({
                message: `This loan is in ${loanCurrency}, please pay in the same currency`,
            });
        }

        // Interest that fell due by the day of the payment comes first
        const charge = chargeInterest(loan, upToToday(datePaid));
        const current = { ...loan.toObject(), ...charge };
        const maximum = parseAmount(current.totalOwed);
        if (amount > maximum) {
            return res.status(400).json({
                message: `You cannot pay more than is owed, maximum payment is ${maximum}`,
            });
        }

        const { principalPaid, ...balance } = applyPayment(current, amount);
        const isCleared = parseAmount(balance.totalOwed) === 0;
        const newPayment = new Payments({
            loanId,
            paymentId: shortid.generate(),
            amountPaid: amount,
            principalPaid,
            comment,
            datePaid,
            previousPendingAmount: current.totalOwed,
            amountPending: balance.totalOwed,
        });
        await newPayment.save();

        const changes = {
            ...charge,
            ...balance,
            ...(isCleared && {
                comment: CLOSED_COMMENT,
                dateCleared: datePaid,
            }),
        };
        const isUpdated = await updateLoanOrUndo(loan, changes, () =>
            newPayment.deleteOne()
        );
        if (!isUpdated) return loanChanged(res);

        res.status(201).json({
            newPayment,
            message: 'You have added a payment',
        });
    }

    static async deletePayment(req, res) {
        const { id } = req.params;
        const loan = await findLoanOfPayment(req, id);
        // Only one request can remove a payment, so it is given back only once
        const payment =
            loan && (await Payments.findOneAndDelete({ paymentId: id }));
        if (!payment) {
            return res.status(200).json({
                message: 'This payment does not exist',
            });
        }

        const changes = {
            ...reversePayment(loan, payment),
            dateCleared: undefined,
            comment: loan.comment === CLOSED_COMMENT ? undefined : loan.comment,
        };
        const isUpdated = await updateLoanOrUndo(loan, changes, () =>
            Payments.create(payment.toObject())
        );
        if (!isUpdated) return loanChanged(res);
        return res.status(204).json({});
    }
}

export default PaymentsController;
