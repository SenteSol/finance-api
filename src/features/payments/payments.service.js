import dayjs from 'dayjs';
import shortid from 'shortid';
import { currencyOf, parseAmount } from '../../lib/money/money';
import { updateIfUnchanged } from '../loans/queries/loan-updates';
import { findOwnLoan } from '../loans/queries/own-loan';
import {
    applyPayment,
    chargeInterest,
    isClosed,
    reversePayment,
} from '../loans/rules/loan-rules';
import Payments from './payments.model';

const CLOSED_COMMENT = 'Loan closed';

// Payments don't store their manager, so ownership comes from the loan
export const findLoanOfPayment = async (managerEmail, paymentId) => {
    const payment = await Payments.findOne({ paymentId });
    return payment && findOwnLoan(managerEmail, payment.loanId);
};

// Interest is never charged ahead of time, even if a payment is dated ahead
const upToToday = (date) =>
    dayjs(date).isAfter(dayjs()) ? dayjs() : dayjs(date);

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

// Why a payment can't be taken, if there is a reason
const findRefusal = (loan, totalOwed, { amount, currency }) => {
    if (isClosed(loan)) {
        return 'This loan is closed, reopen it to add a payment';
    }
    const loanCurrency = currencyOf(loan.amount);
    if (currency !== loanCurrency) {
        return `This loan is in ${loanCurrency}, please pay in the same currency`;
    }
    const maximum = parseAmount(totalOwed);
    if (amount > maximum) {
        return `You cannot pay more than is owed, maximum payment is ${maximum}`;
    }
};

// Takes a payment off the loan. Resolves to the new payment, or to why it was
// refused, or to neither if the loan changed in the meantime.
export const addPayment = async (loan, payment) => {
    const { amount, comment, datePaid } = payment;
    // Interest that fell due by the day of the payment comes first
    const charge = chargeInterest(loan, upToToday(datePaid));
    const current = { ...loan.toObject(), ...charge };
    const refusal = findRefusal(loan, current.totalOwed, payment);
    if (refusal) return { refusal };

    const { principalPaid, ...balance } = applyPayment(current, amount);
    const isCleared = parseAmount(balance.totalOwed) === 0;
    const newPayment = await Payments.create({
        loanId: loan.loanId,
        paymentId: shortid.generate(),
        amountPaid: amount,
        principalPaid,
        comment,
        datePaid,
        previousPendingAmount: current.totalOwed,
        amountPending: balance.totalOwed,
    });

    const changes = {
        ...charge,
        ...balance,
        ...(isCleared && { comment: CLOSED_COMMENT, dateCleared: datePaid }),
    };
    const isUpdated = await updateLoanOrUndo(loan, changes, () =>
        newPayment.deleteOne()
    );
    return isUpdated ? { newPayment } : {};
};

// Deletes a payment and puts its money back on the loan
export const removePayment = async (loan, paymentId) => {
    // Only one request can remove a payment, so it is given back only once
    const payment = await Payments.findOneAndDelete({ paymentId });
    if (!payment) return { isFound: false };

    const changes = {
        ...reversePayment(loan, payment),
        dateCleared: undefined,
        comment: loan.comment === CLOSED_COMMENT ? undefined : loan.comment,
    };
    const isUpdated = await updateLoanOrUndo(loan, changes, () =>
        Payments.create(payment.toObject())
    );
    return { isFound: true, isUpdated };
};
