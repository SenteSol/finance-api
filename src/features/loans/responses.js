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
