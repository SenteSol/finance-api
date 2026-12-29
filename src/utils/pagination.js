import { celebrate, Joi, Segments } from 'celebrate';

const MAX_LENGTH = 100;

// Without a page, lists are sent whole
export const validatePageQuery = celebrate({
    [Segments.QUERY]: Joi.object()
        .keys({
            page: Joi.number().integer().min(1),
            limit: Joi.number().integer().min(1).max(MAX_LENGTH).default(10),
            search: Joi.string().trim().allow('').max(MAX_LENGTH),
        })
        .with('search', 'page'),
});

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
    owner,
    { page, limit, search },
    searchFields = []
) => {
    const filter = { ...owner, ...matchWords(search, searchFields) };
    const [items, total] = await Promise.all([
        Model.find(filter)
            .sort({ _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit),
        Model.countDocuments(filter),
    ]);
    return { items, total };
};
