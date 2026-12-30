import passport from 'passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import User from './users.model';
import { limitRequests } from '../../lib/request-limit/request-limit';

export const applyPassportStrategy = () => {
    const options = {
        jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
        secretOrKey: process.env.JWT_SECRET,
    };
    passport.use(
        new Strategy(options, async ({ email }, done) => {
            try {
                done(null, (await User.findOne({ email })) ?? false);
            } catch (err) {
                done(err, false);
            }
        })
    );
};

export const authenticate = [
    passport.authenticate('jwt', { session: false }),
    limitRequests,
];
