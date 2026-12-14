import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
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
}
