import dayjs from 'dayjs';
import Finance from '../loans.model';
import { withClientIds } from '../../clients/borrowers';
import { centsIn, currencyIn } from '../../../lib/money/cents';
import { findLateLoans, IS_OPEN } from '../queries/filters';
import {
    amountToDollars,
    centsToDollars,
    CURRENCIES,
    sumDollars,
} from '../../../lib/money/money';
import { presentLoans } from '../queries/present-loans';

const MONTHS_SHOWN = 12;
const ROWS_SHOWN = 5;
const LATE_RANGES = [
    { from: 1, to: 30 },
    { from: 31, to: 60 },
    { from: 61, to: 90 },
    { from: 91, to: null },
];
const EARNS_INTEREST = { rate: { $not: /^0+(\.0+)?%?$/ } };

const CURRENCY = currencyIn('amount');
const INTEREST = centsIn('interestAmount');
const PRINCIPAL = {
    $ifNull: [centsIn('pendingPrinciple'), centsIn('amount')],
};

const AMOUNTS = ['lent', 'owed', 'principal', 'interest'];

// The totals of the matching loans, in dollars, for each client and currency
const totalsByBorrower = async (matches) => {
    const groups = await Finance.aggregate([
        { $match: matches },
        {
            $group: {
                _id: {
                    clientId: '$clientId',
                    client: '$client',
                    currency: CURRENCY,
                },
                loans: { $sum: 1 },
                lent: { $sum: centsIn('amount') },
                owed: { $sum: centsIn('totalOwed') },
                principal: { $sum: PRINCIPAL },
                interest: { $sum: INTEREST },
            },
        },
    ]);
    const rows = groups.map(({ _id, loans, ...cents }) => ({
        ..._id,
        loans,
        ...Object.fromEntries(
            AMOUNTS.map((name) => [
                name,
                centsToDollars(cents[name], _id.currency),
            ])
        ),
    }));
    return withClientIds(rows, matches.managerEmail);
};

const total = (rows, name) => sumDollars(rows.map((row) => row[name]));

// What was lent in each currency
const lentByCurrency = (rows) =>
    Object.fromEntries(
        CURRENCIES.map((code) => [
            code,
            total(
                rows.filter(({ currency }) => currency === code),
                'lent'
            ),
        ])
    );

// Every year from the first loan until now, including those without loans
const findLentByYear = async (managerEmail) => {
    const groups = await Finance.aggregate([
        { $match: { managerEmail, dateDisbursed: /^\d{4}-/ } },
        {
            $group: {
                _id: {
                    year: {
                        $toInt: { $substrBytes: ['$dateDisbursed', 0, 4] },
                    },
                    currency: CURRENCY,
                },
                loans: { $sum: 1 },
                lent: { $sum: centsIn('amount') },
            },
        },
    ]);
    if (groups.length === 0) return [];

    const rows = groups.map(({ _id: { year, currency }, loans, lent }) => ({
        year,
        currency,
        loans,
        lent: centsToDollars(lent, currency),
    }));
    const first = Math.min(...rows.map(({ year }) => year));
    return Array.from({ length: dayjs().year() - first + 1 }, (_, i) => {
        const inYear = rows.filter(({ year }) => year === first + i);
        return {
            year: first + i,
            loans: total(inYear, 'loans'),
            lent: lentByCurrency(inYear),
        };
    });
};

// Loans that aren't linked to a client only have a name to go by
const borrowerOf = ({ clientId, client }) => clientId ?? client;

const findTopClients = (rows) => {
    const clients = new Map();
    rows.forEach((row) => {
        const id = borrowerOf(row);
        const amount = clients.get(id)?.amount ?? 0;
        clients.set(id, {
            id,
            client: row.client,
            amount: sumDollars([amount, row.interest]),
        });
    });
    return [...clients.values()]
        .filter(({ amount }) => amount > 0)
        .sort((a, b) => b.amount - a.amount)
        .slice(0, ROWS_SHOWN);
};

// What each currency earned in each of the past months, oldest first. A loan
// earns the same in each of its completed months, counted from the day it was
// given.
const findRevenue = async (managerEmail) => {
    const groups = await Finance.aggregate([
        { $match: { managerEmail, months: { $gt: 0 } } },
        {
            $group: {
                _id: {
                    currency: CURRENCY,
                    dateDisbursed: '$dateDisbursed',
                    months: '$months',
                },
                interest: { $sum: INTEREST },
            },
        },
    ]);
    const revenue = Object.fromEntries(
        CURRENCIES.map((currency) => [currency, Array(MONTHS_SHOWN).fill(0)])
    );
    groups.forEach(({ _id: { currency, dateDisbursed, months }, interest }) => {
        const monthly = Math.round(centsToDollars(interest, currency) / months);
        const start = MONTHS_SHOWN - dayjs().diff(dateDisbursed, 'month');
        const end = Math.min(start + months, MONTHS_SHOWN);
        for (let month = Math.max(start, 0); month < end; month++) {
            revenue[currency][month] += monthly;
        }
    });
    return CURRENCIES.map((currency) => ({
        currency,
        revenue: revenue[currency],
    }));
};

const findNextInterest = async (managerEmail) => {
    const loans = await Finance.find({
        managerEmail,
        ...IS_OPEN,
        ...EARNS_INTEREST,
    })
        .sort({ dateUpdated: 1, _id: -1 })
        .limit(ROWS_SHOWN);
    return presentLoans(loans, managerEmail);
};

const summariseLate = async (managerEmail) => {
    const late = await presentLoans(
        await findLateLoans(managerEmail),
        managerEmail
    );
    return {
        lateLoans: late
            .toSorted((a, b) => b.daysLate - a.daysLate)
            .slice(0, ROWS_SHOWN),
        lateAmounts: LATE_RANGES.map(({ from, to }) => ({
            from,
            to,
            amount: sumDollars(
                late
                    .filter(
                        ({ daysLate }) =>
                            daysLate >= from && daysLate <= (to ?? Infinity)
                    )
                    .map(({ amountLate }) => amountToDollars(amountLate))
            ),
        })),
    };
};

// Everything the dashboard shows about a lender's loans, in dollars
export const summariseLoans = async (managerEmail) => {
    const [all, open, lentByYear, revenue, nextInterest, late] =
        await Promise.all([
            totalsByBorrower({ managerEmail }),
            totalsByBorrower({ managerEmail, ...IS_OPEN }),
            findLentByYear(managerEmail),
            findRevenue(managerEmail),
            findNextInterest(managerEmail),
            summariseLate(managerEmail),
        ]);
    return {
        loans: total(all, 'loans'),
        openLoans: total(open, 'loans'),
        borrowers: new Set(open.map(borrowerOf)).size,
        owed: total(open, 'owed'),
        principal: total(open, 'principal'),
        interest: total(all, 'interest'),
        lent: lentByCurrency(all),
        lentByYear,
        topClients: findTopClients(all),
        revenue,
        nextInterest,
        ...late,
    };
};
