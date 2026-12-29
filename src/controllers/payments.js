import Payments from '../models/Payments';
import shortid from 'shortid';
import Finance from '../models/Finance';
import {
    currencyOf,
    DATE_FORMAT,
    getCurrencyPrice,
    parseAmount,
} from '../utils/loans';
import dayjs from 'dayjs';

// Payments don't store their manager, so ownership comes from the loan
const findOwnLoan = (req, loanId) =>
    Finance.findOne({ loanId, managerEmail: req.user.email });

const findOwnPayment = async (req, paymentId) => {
    const payment = await Payments.findOne({ paymentId });
    return payment && (await findOwnLoan(req, payment.loanId)) ? payment : null;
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
        const loanPayments = (await findOwnLoan(req, loanId))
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
        const payment = await findOwnPayment(req, paymentId);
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
        const paymentId = shortid.generate();
        const loan = await findOwnLoan(req, loanId);
        if (!loan) {
            return res.status(200).json({
                message: 'There are no loans disbursed with this id',
            });
        }

        const loanCurrency = currencyOf(loan.amount);
        if (currency !== loanCurrency) {
            return res.status(400).json({
                message: `This loan is in ${loanCurrency}, please pay in the same currency`,
            });
        }

        const totalOwed = parseAmount(loan.totalOwed);
        const loanAmount = parseAmount(loan.amount);
        if (amount > totalOwed) {
            return res.status(400).json({
                message: `You cannot pay more than is owed, maximum payment is ${totalOwed}`,
            });
        }

        const amountPending = totalOwed - amount;
        const convertedAmount = getCurrencyPrice(loanCurrency, amountPending);

        const newPayment = new Payments({
            loanId: loan.loanId,
            paymentId,
            amountPaid: amount,
            comment,
            datePaid,
            previousPendingAmount: loan.totalOwed,
            amountPending: convertedAmount,
        });

        loan.set({
            totalOwed: convertedAmount,
            pendingPrinciple:
                amountPending < loanAmount ? convertedAmount : loan.amount,
            comment: amountPending === 0 ? 'Loan closed' : loan.comment,
            dateCleared: amountPending === 0 ? datePaid : undefined,
            dateUpdated: dayjs().format(DATE_FORMAT),
        });

        await newPayment.save();
        await loan.save();

        res.status(201).json({
            newPayment,
            message: 'You have added a payment',
        });
    }

    static async deletePayment(req, res) {
        const { id } = req.params;
        const payment = await findOwnPayment(req, id);
        if (!payment) {
            return res.status(200).json({
                message: 'This payment does not exist',
            });
        }
        await payment.deleteOne();
        return res.status(204).json({});
    }
}

export default PaymentsController;
