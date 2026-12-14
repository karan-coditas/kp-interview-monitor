import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';
import { z } from 'zod';
import type { User } from '@ivms/db';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { InterviewerService } from './interviewer.service';

const recommendationSchema = z.enum(['STRONG_YES', 'YES', 'MAYBE', 'NO', 'STRONG_NO']);

const criterionSchema = z.object({
  score: z.number().int().min(1).max(10),
  comment: z.string().optional(),
});

const submitFeedbackSchema = z.object({
  recommendation: recommendationSchema,
  rating: z.number().int().min(1).max(5).optional(),
  criteria: z.record(z.string(), criterionSchema),
  notes: z.string().optional(),
  templateId: z.string().optional(),
});

@Controller()
export class InterviewerController {
  constructor(private interviewerService: InterviewerService) {}

  // FBK-01 — my interviews for a date
  @Get('interviewer/slots')
  @Roles('INTERVIEWER')
  getMySlots(@Query('date') date: string | undefined, @CurrentUser() user: User) {
    return this.interviewerService.getMySlots(user.id, date);
  }

  // FBK-02 — submit feedback
  @Post('slots/:id/feedback')
  @Roles('INTERVIEWER')
  submitFeedback(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: User) {
    const parsed = submitFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.interviewerService.submitFeedback(
      id,
      parsed.data as Parameters<typeof this.interviewerService.submitFeedback>[1],
      { id: user.id, role: user.role! },
    );
  }

  // FBK-03 — edit feedback within 24 h
  @Patch('slots/:id/feedback')
  @Roles('INTERVIEWER')
  updateFeedback(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: User) {
    const parsed = submitFeedbackSchema.partial().safeParse(body);
    if (!parsed.success) {
      throw new UnprocessableEntityException(parsed.error.flatten().fieldErrors);
    }
    return this.interviewerService.updateFeedback(
      id,
      parsed.data as Parameters<typeof this.interviewerService.updateFeedback>[1],
      { id: user.id, role: user.role! },
    );
  }

  // FBK-05 — get feedback (role-scoped)
  @Get('slots/:id/feedback')
  @Roles('INTERVIEWER', 'TA', 'ADMIN')
  getFeedback(@Param('id') id: string, @CurrentUser() user: User) {
    return this.interviewerService.getFeedback(id, { id: user.id, role: user.role! });
  }
}
