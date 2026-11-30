import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a lesson: any non-empty subset of these. Its level and its order are not here (a move is a `PUT`; the order changes through the reorder). */
export class LessonPatch {
  @ApiPropertyOptional()
  lessonname?: string;
  @ApiPropertyOptional()
  lessondescription?: string | null;
  @ApiPropertyOptional({ description: "A whole number from 1 to 100000." })
  total_points?: number;
  @ApiPropertyOptional({ description: "A whole number from 0 to 100000, and not more than the total points." })
  passing_points?: number;
}
