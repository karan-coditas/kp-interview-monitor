import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import type { User } from '@ivms/db';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from './strategies/jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    @Inject(ENV) private env: Env,
  ) {}

  async findOrCreateUser(profile: {
    googleId: string;
    email: string;
    name: string;
    picture?: string;
  }): Promise<User> {
    return this.prisma.user.upsert({
      where: { email: profile.email },
      update: {
        name: profile.name,
        picture: profile.picture ?? null,
        googleId: profile.googleId,
      },
      create: {
        email: profile.email,
        name: profile.name,
        picture: profile.picture ?? null,
        googleId: profile.googleId,
      },
    });
  }

  async hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, 12);
  }

  async validateLocalUser(email: string, plain: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const match = await bcrypt.compare(plain, user.passwordHash);
    if (!match) throw new UnauthorizedException('Invalid email or password');
    if (!user.active) throw new UnauthorizedException('Account is deactivated');
    return user;
  }

  async setPassword(userId: string, plain: string): Promise<void> {
    const hash = await this.hashPassword(plain);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hash },
    });
  }

  signAccessToken(user: User): string {
    const payload: JwtPayload = { sub: user.id, email: user.email, role: user.role };
    return this.jwt.sign(payload, {
      secret: this.env.JWT_SECRET,
      expiresIn: this.env.JWT_ACCESS_TTL_SECONDS,
    });
  }

  signRefreshToken(user: User): string {
    return this.jwt.sign(
      { sub: user.id },
      {
        secret: this.env.JWT_REFRESH_SECRET,
        expiresIn: this.env.JWT_REFRESH_TTL_SECONDS,
      },
    );
  }
}
