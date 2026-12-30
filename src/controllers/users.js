import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import User from '../models/Users';
import shortid from 'shortid';

const createToken = ({ firstName, lastName, email }) =>
    'Bearer ' +
    jwt.sign({ firstName, lastName, email }, process.env.JWT_SECRET, {
        expiresIn: '7d',
    });

class UserController {
    // There is no admin role, so a user can only see their own account
    static getUsers(req, res) {
        res.json([req.user]);
    }

    static async setLoanDefaults(req, res) {
        req.user.loanDefaults = req.body;
        res.json(await req.user.save());
    }

    static async addUser(req, res) {
        const { firstName, lastName, email, password, confirmPassword } =
            req.body;

        if (password !== confirmPassword) {
            return res.status(400).json({
                message: 'Password and Confirm Password should be equal',
            });
        }
        if (await User.findOne({ email })) {
            return res.status(400).json({ email: 'Email already exists' });
        }
        const user = await User.create({
            userId: shortid.generate(),
            firstName,
            lastName,
            email,
            password: await bcrypt.hash(password, 8),
        });
        res.status(201).json({
            user,
            success: true,
            token: createToken(user),
            message: 'You have successfully registered a user',
        });
    }

    static async loginUser(req, res) {
        const { email, password } = req.body;
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(400).json({ message: 'User not found' });
        }
        if (!(await bcrypt.compare(password, user.password))) {
            return res.status(400).json({ error: 'Incorrect Password' });
        }
        res.status(201).json({ success: true, token: createToken(user) });
    }
}

export default UserController;
