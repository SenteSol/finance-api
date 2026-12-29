import Finance from '../models/Finance';
import shortid from 'shortid';
import Payments from '../models/Payments';
import { buildLoanTerms, currencyOf, parseAmount } from '../utils/loans';
import dayjs from 'dayjs';

const isPastDate = (date) => dayjs(date).isBefore(dayjs());

const invalidDate = (res) =>
    res.status(400).json({
        message: 'Invalid date, please check the provided date',
    });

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
        res.json(loans);
    }

    static async getLoansByManager(req, res) {
        const { email: managerEmail } = req.user;
        const loans = await Finance.find({ managerEmail }).sort({
            _id: -1,
        });
        res.json(loans);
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
        res.json(loan);
    }

    static async addLoan(req, res) {
        const { email: managerEmail } = req.user;
        const { client, amount, rate, dateDisbursed, currency, comment } =
            req.body;
        if (!isPastDate(dateDisbursed)) return invalidDate(res);

        const newLoan = new Finance({
            loanId: shortid.generate(),
            client,
            managerEmail,
            comment,
            ...buildLoanTerms({ amount, rate, currency, dateDisbursed }),
        });

        const loan = await newLoan.save();
        res.status(201).json({
            loan,
            message: 'You have  added a new loan',
        });
    }

    static async updateLoan(req, res) {
        const { client, comment, ...terms } = req.body;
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

        loan.client = client ?? loan.client;
        loan.comment = comment ?? loan.comment;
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
