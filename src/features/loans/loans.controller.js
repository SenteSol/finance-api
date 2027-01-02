import { findPage } from '../../lib/pagination/pagination';
import Payments from '../payments/payments.model';
import Loans from './loans.model';
import { filterLoans } from './queries/filters';
import { findOwnLoan } from './queries/own-loan';
import { presentLoans } from './queries/present-loans';
import { buildSchedule } from './repayments/repayments';
import { unknownLoan } from './responses';
import { summariseLoans } from './summary/summary';
import { findToday } from './today/today';

const SEARCH_FIELDS = ['client', 'comment', 'amount', 'dateDisbursed'];

class LoansController {
    static async getAllLoans(req, res) {
        const loans = await Loans.find({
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
                Loans,
                await filterLoans(managerEmail, req.query),
                req.query,
                SEARCH_FIELDS
            );
            return res.json({
                items: await presentLoans(items, managerEmail),
                total,
            });
        }
        const loans = await Loans.find({ managerEmail }).sort({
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
        const loan = await findOwnLoan(req.user.email, req.params.id);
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

    static async deleteLoan(req, res) {
        const { id } = req.params;
        const loan = await findOwnLoan(req.user.email, req.params.id);
        if (!loan) {
            return unknownLoan(res);
        }
        await loan.deleteOne();
        await Payments.deleteMany({ loanId: id });
        return res.status(204).json({});
    }
}

export default LoansController;
