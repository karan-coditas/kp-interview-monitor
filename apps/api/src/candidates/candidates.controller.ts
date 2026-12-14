import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { User } from '@ivms/db';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CandidatesService } from './candidates.service';

const createCandidateSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().min(7),
  idLast4: z.string().length(4).optional(),
});

const updateCandidateSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(7).optional(),
  idLast4: z.string().length(4).optional(),
});

@Controller('candidates')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CandidatesController {
  constructor(private candidates: CandidatesService) {}

  @Post()
  @Roles('TA')
  async create(@Body() body: unknown) {
    const parsed = createCandidateSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.candidates.create(parsed.data);
  }

  @Get()
  @Roles('TA', 'ADMIN')
  search(@Query('search') query: string) {
    return this.candidates.search(query ?? '');
  }

  // CAN-05 — Edit candidate (only before first check-in)
  @Patch(':id')
  @Roles('TA', 'ADMIN')
  async update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: User) {
    const parsed = updateCandidateSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.candidates.update(id, parsed.data, { id: user.id, role: user.role! });
  }
}
