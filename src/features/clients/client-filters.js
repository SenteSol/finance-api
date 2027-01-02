import { findOpenBorrowerIds } from '../loans/borrowers';

export const CLIENT_LOANS = ['open', 'none'];

export const filterClients = async (managerEmail, { loans }) => {
    if (!loans) return { managerEmail };
    const borrowers = await findOpenBorrowerIds(managerEmail);
    return {
        managerEmail,
        clientId: loans === 'open' ? { $in: borrowers } : { $nin: borrowers },
    };
};
