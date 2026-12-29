import Finance from '../models/Finance';
import shortid from 'shortid';
import Payments from '../models/Payments';
import { buildLoanTerms, currencyOf, parseAmount } from '../utils/loans';
import { resolveBorrower, withClientIds } from '../utils/borrowers';
import { filterLoans } from '../utils/filters';
import { findPage } from '../utils/pagination';
import {
    buildPlan,
    buildSchedule,
    canStartOn,
    coversWholeLoan,
    summariseRepayment,
} from '../utils/repayments';
import dayjs from 'dayjs';

const SEARCH_FIELDS = ['client', 'comment', 'amount', 'dateDisbursed'];

const isPastDate = (date) => dayjs(date).isBefore(dayjs());

const invalidDate = (res) =>
    res.status(400).json({
        message: 'Invalid date, please check the provided date',
    });

const unknownClient = (res) =>
    res.status(400).json({
        message: 'This client does not exist',
    });

// Loans as they are sent, with what is worked out rather than stored
const presentLoans = async (loans, managerEmail) =>
    (await withClientIds(loans, managerEmail)).map((loan) => ({
        ...loan.toObject(),
        ...summariseRepayment(loan),
    }));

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

    static async getLoan(req, res) {
        const { id } = req.params;
        const loan = await Finance.findOne({
            loanId: id,
            managerEmail: req.user.email,
        });
        if (!loan) {
            return res.status(200).json({
                message: 'There are no loans disbursed with this id',
            });
        }
        const [presented] = await presentLoans([loan], req.user.email);
        res.json({ ...presented, schedule: buildSchedule(loan) });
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
        } = req.body;
        if (!isPastDate(dateDisbursed)) return invalidDate(res);
        if (!canStartOn(repaymentPlan?.startDate, dateDisbursed)) {
            return invalidDate(res);
        }
        const borrower = await resolveBorrower(managerEmail, req.body);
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
        const loan = await Finance.findOne({
            loanId: id,
            managerEmail: req.user.email,
        });
        if (!loan) {
            return res.status(200).json({
                message: 'There are no loans disbursed with this id',
            });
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

    static async deleteLoan(req, res) {
        const { id } = req.params;
        const loan = await Finance.findOne({
            loanId: id,
            managerEmail: req.user.email,
        });
        if (!loan) {
            return res.status(200).json({
                message: 'There are no loans disbursed with this id',
            });
        }
        await loan.deleteOne();
        return res.status(204).json({});
    }
}

export default FinanceController;
