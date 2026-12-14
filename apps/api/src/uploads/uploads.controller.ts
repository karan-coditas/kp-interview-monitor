import {
  Body,
  Controller,
  Post,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UploadsService, type PhotoType } from './uploads.service';

const presignSchema = z.object({
  type: z.enum(['reference', 'gate']),
  ext: z.string().regex(/^[a-z]{3,4}$/).optional(),
});

@Controller('uploads')
@UseGuards(JwtAuthGuard, RolesGuard)
export class UploadsController {
  constructor(private uploads: UploadsService) {}

  @Post('presign')
  @Roles('TA', 'SECURITY')
  async presign(@Body() body: unknown) {
    const parsed = presignSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.uploads.presign(parsed.data.type as PhotoType, parsed.data.ext);
  }
}
