import Clients from '../../clients/clients.model';
import { withClientIds } from '../../clients/borrowers';
import { summariseRepayment } from '../repayments/repayments';

const findContacts = async (loans, managerEmail) => {
    const ids = [...new Set(loans.map(({ clientId }) => clientId))].filter(
        Boolean
    );
    const clients =
        ids.length > 0
            ? await Clients.find({ managerEmail, clientId: { $in: ids } })
            : [];
    return new Map(
        clients.map(({ clientId, clientContactNumber, country }) => [
            clientId,
            { clientNumber: clientContactNumber, clientCountry: country },
        ])
    );
};

// Loans as they are sent, with what is worked out rather than stored
export const presentLoans = async (loans, managerEmail) => {
    const linked = await withClientIds(loans, managerEmail);
    const contacts = await findContacts(linked, managerEmail);
    return linked.map((loan) => ({
        ...loan.toObject(),
        ...contacts.get(loan.clientId),
        ...summariseRepayment(loan),
    }));
};
