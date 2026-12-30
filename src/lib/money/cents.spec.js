import { expect } from 'chai';
import '../../test/base-test';
import Finance from '../../features/loans/loans.model';
import Payments from '../../features/payments/payments.model';
import { updateIfUnchanged } from '../../features/loans/queries/loan-updates';

const createLoan = (overrides = {}) =>
    Finance.create({
        loanId: 'loan-1',
        client: 'Test Client',
        managerEmail: 'manager@example.com',
        amount: 'UGX 1,234,567.89',
        pendingPrinciple: 'UGX 1,000.10',
        rate: '10%',
        dateDisbursed: '2026-01-01',
        months: 0,
        interestAmount: 'UGX 0.00',
        totalOwed: 'UGX 1,000.10',
        dateUpdated: '2026-01-01',
        ...overrides,
    });
const reload = () => Finance.findOne({ loanId: 'loan-1' }).lean();
const clear = () =>
    Promise.all([Finance.deleteMany({}), Payments.deleteMany({})]);

describe('Amounts as numbers', () => {
    beforeEach(clear);
    after(clear);

    it('stores the cents and currency of a loan next to its text', async () => {
        await createLoan();
        expect(await reload()).to.include({
            currency: 'UGX',
            amount: 'UGX 1,234,567.89',
            amountCents: 123456789,
            pendingPrincipleCents: 100010,
            interestAmountCents: 0,
            totalOwedCents: 100010,
        });
    });

    it('stores the cents and currency of a payment', async () => {
        const payment = await Payments.create({
            loanId: 'loan-1',
            paymentId: 'payment-1',
            amountPaid: 19.99,
            previousPendingAmount: '€100.00',
            amountPending: '€80.01',
            datePaid: '2026-01-02',
        });
        expect(payment.toObject()).to.include({
            currency: 'EUR',
            amountPaidCents: 1999,
            previousPendingAmountCents: 10000,
            amountPendingCents: 8001,
        });
        expect(payment.toObject()).to.not.have.property('principalPaidCents');
    });

    it('keeps the numbers in step when a balance is updated', async () => {
        const loan = await createLoan();
        await updateIfUnchanged(loan, { totalOwed: 'UGX 500.05' });
        const { totalOwed, totalOwedCents, amountCents } = await reload();
        expect(totalOwed).to.equal('UGX 500.05');
        expect(totalOwedCents).to.equal(50005);
        expect(amountCents).to.equal(123456789);
    });

    it('follows a change of currency when a loan is saved', async () => {
        const loan = await createLoan();
        loan.amount = '$20.00';
        await loan.save();
        expect(await reload()).to.include({
            currency: 'USD',
            amountCents: 2000,
        });
    });

    it('leaves out amounts that cannot be read', async () => {
        await createLoan({ totalOwed: 'unknown' });
        expect(await reload()).to.not.have.property('totalOwedCents');
    });
});
