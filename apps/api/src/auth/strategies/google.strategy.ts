import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type Profile, type VerifyCallback } from 'passport-google-oauth20';
import { ENV, type Env } from '../../config/env';
import { AuthService } from '../auth.service';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    @Inject(ENV) private env: Env,
    private authService: AuthService,
  ) {
    super({
      clientID: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      callbackURL: '/api/v1/auth/google/callback',
      scope: ['email', 'profile'],
      passReqToCallback: false,
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ) {
    const email = profile.emails?.[0]?.value;
    const hd = (profile._json as Record<string, unknown>)?.hd as string | undefined;
    if (!email) return done(new UnauthorizedException('No email in Google profile'));
    if (this.env.GOOGLE_HD && hd !== this.env.GOOGLE_HD) {
      return done(new UnauthorizedException('Personal Gmail accounts are not permitted'));
    }
    const user = await this.authService.findOrCreateUser({
      googleId: profile.id,
      email,
      name: profile.displayName ?? email,
      picture: profile.photos?.[0]?.value,
    });
    return done(null, user);
  }
}
