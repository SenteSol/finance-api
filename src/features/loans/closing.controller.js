import dayjs from 'dayjs';
import { parseAmount } from '../../lib/money/money';
import { updateIfUnchanged } from './queries/loan-updates';
import { findOwnLoan } from './queries/own-loan';
import { presentLoans } from './queries/present-loans';
import { loanChanged, unknownLoan } from './responses';
import { DATE_FORMAT, isClosed } from './rules/loan-rules';

// Why a loan is closed before it is paid back, and the date that records it
const CLOSING_DATES = {
    settled: 'dateCleared',
    'written-off': 'dateWrittenOff',
};
export const CLOSING_REASONS = Object.keys(CLOSING_DATES);

const saveChanges = async (req, res, loan, changes) => {
    if (!(await updateIfUnchanged(loan, changes))) return loanChanged(res);
    const [saved] = await presentLoans(
        [await findOwnLoan(req.user.email, req.params.id)],
        req.user.email
    );
    return res.json({ loan: saved });
};

class ClosingController {
    // Stops interest, and leaves the loan out of what is still expected
    static async closeLoan(req, res) {
        const loan = await findOwnLoan(req.user.email, req.params.id);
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
        const loan = await findOwnLoan(req.user.email, req.params.id);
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
}

export default ClosingController;
