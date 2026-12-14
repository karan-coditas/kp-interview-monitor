import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { Role } from '@ivms/shared';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { writeAuditLog } from './audit.helper';

const criterionSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  scale: z.number().int().min(2).max(10).default(5),
  description: z.string().optional(),
});

const createTemplateSchema = z.object({
  name: z.string().min(1),
  criteria: z.array(criterionSchema).min(1),
  isDefault: z.boolean().default(false),
});

const updateTemplateSchema = createTemplateSchema.partial();

interface Actor {
  id: string;
  role: Role;
}

@Controller('admin/feedback-templates')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminTemplatesController {
  constructor(private prisma: PrismaService) {}

  @Get()
  listTemplates(@Query('default') defaultOnly?: string) {
    return this.prisma.feedbackTemplate.findMany({
      where: defaultOnly === 'true' ? { isDefault: true, isActive: true } : {},
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  @Post()
  @Roles('ADMIN')
  async createTemplate(@Body() body: unknown, @CurrentUser() actor: Actor) {
    const parsed = createTemplateSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const { isDefault, ...rest } = parsed.data;
    if (isDefault) {
      await this.prisma.feedbackTemplate.updateMany({
        where: { isDefault: true },
        data: { isDefault: false },
      });
    }
    const template = await this.prisma.feedbackTemplate.create({
      data: { ...rest, criteria: rest.criteria as object[], isDefault: isDefault ?? false },
    });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'FeedbackTemplate',
      entityId: template.id,
      action: 'CREATE',
      after: { name: template.name, isDefault: template.isDefault },
    });
    return template;
  }

  @Patch(':id')
  @Roles('ADMIN')
  async updateTemplate(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() actor: Actor,
  ) {
    const parsed = updateTemplateSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    const before = await this.prisma.feedbackTemplate.findUniqueOrThrow({ where: { id } });
    if (parsed.data.isDefault) {
      await this.prisma.feedbackTemplate.updateMany({
        where: { isDefault: true, id: { not: id } },
        data: { isDefault: false },
      });
    }
    const updated = await this.prisma.feedbackTemplate.update({
      where: { id },
      data: {
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.criteria ? { criteria: parsed.data.criteria as object[] } : {}),
        ...(parsed.data.isDefault !== undefined ? { isDefault: parsed.data.isDefault } : {}),
      },
    });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'FeedbackTemplate',
      entityId: id,
      action: 'UPDATE',
      before: { name: before.name, isDefault: before.isDefault },
      after: { name: updated.name, isDefault: updated.isDefault },
    });
    return updated;
  }

  @Delete(':id')
  @Roles('ADMIN')
  async deleteTemplate(@Param('id') id: string, @CurrentUser() actor: Actor) {
    const feedbackCount = await this.prisma.feedback.count({ where: { templateId: id } });
    if (feedbackCount > 0) {
      throw new ConflictException(
        `Template has ${feedbackCount} feedback entries — cannot delete`,
      );
    }
    const before = await this.prisma.feedbackTemplate.findUniqueOrThrow({ where: { id } });
    await this.prisma.feedbackTemplate.delete({ where: { id } });
    await writeAuditLog({
      prisma: this.prisma,
      actorId: actor.id,
      entity: 'FeedbackTemplate',
      entityId: id,
      action: 'DELETE',
      before: { name: before.name },
    });
    return { success: true };
  }
}
