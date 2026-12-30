import { celebrate, Joi, Segments } from 'celebrate';

const MAX_LENGTH = 100;

// Without a page, lists are sent whole. Some lists have filters of their own,
// given as the values each one accepts, or as a rule for them.
export const validatePageQuery = (filters = {}) => {
    const filterKeys = Object.fromEntries(
        Object.entries(filters).map(([name, accepted]) => [
            name,
            Array.isArray(accepted)
                ? Joi.string().valid(...accepted)
                : accepted,
        ])
    );
    return celebrate({
        [Segments.QUERY]: Joi.object()
            .keys({
                ...filterKeys,
                page: Joi.number().integer().min(1),
                limit: Joi.number()
                    .integer()
                    .min(1)
                    .max(MAX_LENGTH)
                    .default(10),
                search: Joi.string().trim().allow('').max(MAX_LENGTH),
            })
            .with('search', 'page'),
    });
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Matches records that contain every word of the search, in any of the fields
const matchWords = (search, fields) => {
    const words = search?.split(/\s+/).filter(Boolean) ?? [];
    if (words.length === 0) return {};
    return {
        $and: words.map((word) => ({
            $or: fields.map((field) => ({
                [field]: { $regex: escapeRegex(word), $options: 'i' },
            })),
        })),
    };
};

// One page of records, newest first, with how many there are in total
export const findPage = async (
    Model,
    filter,
    { page, limit, search },
    searchFields = []
) => {
    const matches = { ...filter, ...matchWords(search, searchFields) };
    const [items, total] = await Promise.all([
        Model.find(matches)
            .sort({ _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        Model.countDocuments(matches),
    ]);
    return { items, total };
};
