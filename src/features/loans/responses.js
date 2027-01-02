export const invalidDate = (res) =>
    res.status(400).json({
        message: 'Invalid date, please check the provided date',
    });

export const unknownLoan = (res) =>
    res.status(200).json({
        message: 'There are no loans disbursed with this id',
    });

export const unknownClient = (res) =>
    res.status(400).json({
        message: 'This client does not exist',
    });

export const loanChanged = (res) =>
    res.status(409).json({
        message: 'This loan has just changed, please try again',
    });
