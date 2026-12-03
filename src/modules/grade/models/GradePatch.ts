import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a grade: any non-empty subset of these. Its curriculum and its order are not here (a move is a `PUT`; the order changes through the reorder). */
export class GradePatch {
  @ApiPropertyOptional()
  gradename?: string;
  @ApiPropertyOptional()
  gradedescription?: string | null;
  @ApiPropertyOptional({ description: "A whole number from 0 to 100000." })
  passing_points?: number;
}
