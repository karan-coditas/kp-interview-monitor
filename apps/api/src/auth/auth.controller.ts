import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import type { User } from '@ivms/db';
import { ENV, type Env } from '../config/env';
import { AuthService } from './auth.service';
import { Public } from './decorators/public.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private authService: AuthService,
    @Inject(ENV) private env: Env,
  ) {}

  @Get('google')
  @Public()
  @UseGuards(AuthGuard('google'))
  googleLogin() {
    // Passport redirects to Google; this handler is never reached.
  }

  // Rate-limited: 10 auth callbacks per minute per IP (US-01-09).
  @Get('google/callback')
  @Public()
  @UseGuards(AuthGuard('google'))
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  googleCallback(@Req() req: Request & { user: User }, @Res() res: Response) {
    const accessToken = this.authService.signAccessToken(req.user);
    const refreshToken = this.authService.signRefreshToken(req.user);
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: this.env.JWT_REFRESH_TTL_SECONDS * 1000,
      path: '/api/v1/auth/refresh',
    });
    const webUrl = this.env.CORS_ORIGINS[0] ?? 'http://localhost:5173';
    if (!req.user.role) {
      return res.redirect(`${webUrl}/waiting?token=${accessToken}`);
    }
    return res.redirect(`${webUrl}/auth/callback?token=${accessToken}`);
  }

  // Rate-limited: 20 token refreshes per minute per IP.
  @Post('refresh')
  @UseGuards(AuthGuard('jwt-refresh'))
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  refresh(
    @Req() req: Request & { user: User },
    @Res({ passthrough: true }) res: Response,
  ): { accessToken: string } {
    const accessToken = this.authService.signAccessToken(req.user);
    const refreshToken = this.authService.signRefreshToken(req.user);
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: this.env.JWT_REFRESH_TTL_SECONDS * 1000,
      path: '/api/v1/auth/refresh',
    });
    return { accessToken };
  }

  @Post('logout')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie('refresh_token', { path: '/api/v1/auth/refresh' });
  }

  @Post('login')
  @Public()
  @UseGuards(AuthGuard('local'))
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  localLogin(
    @Req() req: Request & { user: User },
    @Res({ passthrough: true }) res: Response,
  ): { accessToken: string } {
    const accessToken = this.authService.signAccessToken(req.user);
    const refreshToken = this.authService.signRefreshToken(req.user);
    res.cookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: this.env.JWT_REFRESH_TTL_SECONDS * 1000,
      path: '/api/v1/auth/refresh',
    });
    return { accessToken };
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Req() req: Request & { user: User },
    @Body() body: unknown,
  ): Promise<void> {
    const schema = z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    await this.authService.validateLocalUser(req.user.email, parsed.data.currentPassword);
    await this.authService.setPassword(req.user.id, parsed.data.newPassword);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: Request & { user: User }) {
    const { id, email, name, picture, role, locationId, active } = req.user;
    return { id, email, name, picture, role, locationId, active };
  }
}
