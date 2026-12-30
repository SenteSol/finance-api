import dayjs from 'dayjs';
import Finance from '../loans.model';
import { IS_OPEN } from '../queries/filters';
import { DATE_FORMAT } from '../rules/loan-rules';
import {
    CURRENCIES,
    currencyOf,
    getCurrencyPrice,
    parseAmount,
} from '../../../lib/money/money';
import { presentLoans } from '../queries/present-loans';

const DAYS_AHEAD = 7;

const isDue = ({ amountDue }) => parseAmount(amountDue) > 0;

// What is due, added up for each currency that has any
const addUp = (loans) =>
    CURRENCIES.map((currency) => {
        const amounts = loans
            .map(({ amountDue }) => amountDue)
            .filter((amount) => currencyOf(amount) === currency)
            .map(parseAmount);
        return { currency, amounts };
    })
        .filter(({ amounts }) => amounts.length > 0)
        .map(({ currency, amounts }) =>
            getCurrencyPrice(
                currency,
                amounts.reduce((total, amount) => total + amount, 0)
            )
        );

// Who should pay today, who is late, and who is next
export const findToday = async (managerEmail) => {
    const open = { managerEmail, ...IS_OPEN };
    const [planned, withoutPlan] = await Promise.all([
        Finance.find({ ...open, repaymentPlan: { $ne: null } }),
        Finance.countDocuments({ ...open, repaymentPlan: null }),
    ]);
    const loans = (await presentLoans(planned, managerEmail)).sort((a, b) =>
        (a.nextDueDate ?? '').localeCompare(b.nextDueDate ?? '')
    );
    const due = loans.filter(isDue);
    const lastDay = dayjs().add(DAYS_AHEAD, 'day').format(DATE_FORMAT);
    return {
        late: due.filter(({ daysLate }) => daysLate > 0),
        dueToday: due.filter(({ daysLate }) => daysLate === 0),
        upcoming: loans.filter(
            (loan) =>
                !isDue(loan) && loan.nextDueDate && loan.nextDueDate <= lastDay
        ),
        toCollect: addUp(due),
        withoutPlan,
    };
};
