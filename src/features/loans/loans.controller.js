import Finance from './loans.model';
import shortid from 'shortid';
import Payments from '../payments/payments.model';
import { buildLoanTerms, DATE_FORMAT, isClosed } from './rules/loan-rules';
import { currencyOf, parseAmount } from '../../lib/money/money';
import { loanChanged, updateIfUnchanged } from './queries/loan-updates';
import { createBorrower, resolveBorrower } from '../clients/borrowers';
import { filterLoans } from './queries/filters';
import { summariseLoans } from './summary/summary';
import { findPage } from '../../lib/pagination/pagination';
import { presentLoans } from './queries/present-loans';
import { findToday } from './today/today';
import {
    buildPlan,
    buildSchedule,
    canStartOn,
    coversWholeLoan,
} from './repayments/repayments';
import dayjs from 'dayjs';

const SEARCH_FIELDS = ['client', 'comment', 'amount', 'dateDisbursed'];

const isPastDate = (date) => dayjs(date).isBefore(dayjs());

const invalidDate = (res) =>
    res.status(400).json({
        message: 'Invalid date, please check the provided date',
    });

const unknownLoan = (res) =>
    res.status(200).json({
        message: 'There are no loans disbursed with this id',
    });

const findOwnLoan = (req) =>
    Finance.findOne({
        loanId: req.params.id,
        managerEmail: req.user.email,
    });

const unknownClient = (res) =>
    res.status(400).json({
        message: 'This client does not exist',
    });

// Why a loan is closed before it is paid back, and the date that records it
const CLOSING_DATES = {
    settled: 'dateCleared',
    'written-off': 'dateWrittenOff',
};
export const CLOSING_REASONS = Object.keys(CLOSING_DATES);

const saveChanges = async (req, res, loan, changes) => {
    if (!(await updateIfUnchanged(loan, changes))) return loanChanged(res);
    const [saved] = await presentLoans(
        [await findOwnLoan(req)],
        req.user.email
    );
    return res.json({ loan: saved });
};

class FinanceController {
    static async getAllLoans(req, res) {
        const loans = await Finance.find({
            managerEmail: req.user.email,
        }).sort({ _id: -1 });
        if (loans.length === 0) {
            return res.status(200).json({
                message: 'There are no loans disbursed',
            });
        }
        res.json(await presentLoans(loans, req.user.email));
    }

    static async getLoansByManager(req, res) {
        const { email: managerEmail } = req.user;
        if (req.query.page) {
            const { items, total } = await findPage(
                Finance,
                await filterLoans(managerEmail, req.query),
                req.query,
                SEARCH_FIELDS
            );
            return res.json({
                items: await presentLoans(items, managerEmail),
                total,
            });
        }
        const loans = await Finance.find({ managerEmail }).sort({
            _id: -1,
        });
        res.json(await presentLoans(loans, managerEmail));
    }

    static async getSummary(req, res) {
        res.json(await summariseLoans(req.user.email));
    }

    static async getToday(req, res) {
        res.json(await findToday(req.user.email));
    }

    static async getLoan(req, res) {
        const { id } = req.params;
        const loan = await findOwnLoan(req);
        if (!loan) {
            return unknownLoan(res);
        }
        const [presented] = await presentLoans([loan], req.user.email);
        res.json({
            ...presented,
            schedule: buildSchedule(loan),
            hasPayments: Boolean(await Payments.exists({ loanId: id })),
        });
    }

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

    static async updateLoan(req, res) {
        const { client, clientId, comment, repaymentPlan, ...terms } = req.body;
        const { id } = req.params;
        const loan = await findOwnLoan(req);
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

    // Stops interest, and leaves the loan out of what is still expected
    static async closeLoan(req, res) {
        const loan = await findOwnLoan(req);
        if (!loan) return unknownLoan(res);
        if (isClosed(loan)) {
            return res
                .status(400)
                .json({ message: 'This loan is already closed' });
        }
        const field = CLOSING_DATES[req.body.reason];
        return saveChanges(req, res, loan, {
            [field]: dayjs().format(DATE_FORMAT),
        });
    }

    static async reopenLoan(req, res) {
        const loan = await findOwnLoan(req);
        if (!loan) return unknownLoan(res);
        if (!isClosed(loan) || parseAmount(loan.totalOwed) === 0) {
            return res.status(400).json({
                message: 'Only closed loans with money still owed can reopen',
            });
        }
        return saveChanges(req, res, loan, {
            dateCleared: undefined,
            dateWrittenOff: undefined,
        });
    }

    static async deleteLoan(req, res) {
        const { id } = req.params;
        const loan = await findOwnLoan(req);
        if (!loan) {
            return unknownLoan(res);
        }
        await loan.deleteOne();
        await Payments.deleteMany({ loanId: id });
        return res.status(204).json({});
    }
}

export default FinanceController;
