import { currencyOf, parseAmount } from './loans';

const toCents = (amount) => Math.round(parseAmount(String(amount)) * 100);

// The number fields that go with the amounts found in a set of values
const centsOf = (values, fields) =>
    Object.fromEntries(
        fields
            .filter((field) => values[field] !== undefined)
            .map((field) => [`${field}Cents`, toCents(values[field])])
            .filter(([, cents]) => Number.isSafeInteger(cents))
    );

// Stores amounts such as "$1,000.00" as whole cents too, along with their
// currency, so that the database can add up and compare them. The numbers are
// always worked out from the text, so the two can't drift apart.
export const storeCents = (schema, { fields, currencyFrom }) => {
    schema.add({
        currency: String,
        ...Object.fromEntries(fields.map((field) => [`${field}Cents`, Number])),
    });

    const numbersFor = (values) => ({
        ...centsOf(values, fields),
        ...(values[currencyFrom] && {
            currency: currencyOf(values[currencyFrom]),
        }),
    });

    schema.pre('save', function () {
        this.set(numbersFor(this));
    });

    schema.pre('updateOne', function () {
        this.set(numbersFor(this.getUpdate().$set ?? {}));
    });
};
