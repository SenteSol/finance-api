import Finance from '../models/Finance';

// Saves changes only if the balance is still the one that was read, so that
// two updates at the same time can't overwrite each other. Changes that are
// undefined remove the field. Resolves to whether the loan was updated.
export const updateIfUnchanged = async (loan, changes) => {
    const { _id, dateUpdated, totalOwed } = loan;
    const entries = Object.entries(changes);
    const isRemoved = ([, value]) => value === undefined;
    const { matchedCount } = await Finance.updateOne(
        { _id, dateUpdated, totalOwed },
        {
            $set: Object.fromEntries(entries.filter((e) => !isRemoved(e))),
            $unset: Object.fromEntries(
                entries.filter(isRemoved).map(([field]) => [field, 1])
            ),
        }
    );
    return matchedCount === 1;
};

export const loanChanged = (res) =>
    res.status(409).json({
        message: 'This loan has just changed, please try again',
    });
