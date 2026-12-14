import { ConflictException, Injectable, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@ivms/db';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateCandidateDto {
  name: string;
  email: string;
  phone: string;
  idLast4?: string;
}

@Injectable()
export class CandidatesService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateCandidateDto) {
    try {
      return await this.prisma.candidate.create({ data: dto });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existing = await this.prisma.candidate.findFirst({
          where: { email: dto.email, phone: dto.phone },
          select: { id: true },
        });
        throw new ConflictException(
          `Candidate already exists with id ${existing?.id ?? 'unknown'}`,
        );
      }
      throw err;
    }
  }

  search(query: string) {
    if (!query || query.trim().length === 0) {
      throw new UnprocessableEntityException('search query must not be empty');
    }
    const q = query.trim();
    return this.prisma.candidate.findMany({
      where: {
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { email: { contains: q, mode: 'insensitive' } },
          { phone: { contains: q } },
        ],
      },
      select: { id: true, name: true, email: true, phone: true, idLast4: true },
      take: 20,
      orderBy: { name: 'asc' },
    });
  }
}
