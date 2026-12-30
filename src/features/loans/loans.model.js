import mongoose from 'mongoose';
import { storeCents } from '../../lib/money/cents';
const Schema = mongoose.Schema;

const RepaymentPlanSchema = new Schema(
    {
        instalments: {
            type: Number,
            required: true,
        },
        frequency: {
            type: String,
            required: true,
        },
        startDate: {
            type: String,
            required: true,
        },
        // What was left to pay back when the plan started
        principal: {
            type: String,
            required: true,
        },
        interest: {
            type: String,
            required: true,
        },
    },
    { _id: false }
);

//Create Schema
const FinanceSchema = new Schema({
    loanId: {
        type: String,
        required: true,
    },
    // Missing on loans saved before they were linked to clients
    clientId: {
        type: String,
        required: false,
    },
    client: {
        type: String,
        required: true,
    },
    managerEmail: {
        type: String,
        required: true,
    },
    amount: {
        type: String,
        required: true,
    },
    pendingPrinciple: {
        type: String,
        required: false,
    },
    rate: {
        type: String,
        required: true,
    },
    dateDisbursed: {
        type: String,
        required: true,
    },
    dateCleared: {
        type: String,
        required: false,
    },
    // Set on loans that will never be paid back
    dateWrittenOff: {
        type: String,
        required: false,
    },
    months: {
        type: Number,
        required: true,
    },
    interestAmount: {
        type: String,
        required: true,
    },
    totalOwed: {
        type: String,
        required: true,
    },
    comment: {
        type: String,
        required: false,
    },
    dateUpdated: {
        type: String,
        required: true,
    },
    repaymentPlan: {
        type: RepaymentPlanSchema,
        required: false,
    },
});

storeCents(FinanceSchema, {
    fields: ['amount', 'pendingPrinciple', 'interestAmount', 'totalOwed'],
    currencyFrom: 'amount',
});

let Finance = mongoose.model('finance', FinanceSchema);

export default Finance;
