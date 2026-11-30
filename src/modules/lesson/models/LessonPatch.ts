import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a lesson: any non-empty subset of these. Its level and its order are not here (a move is a `PUT`; the order changes through the reorder). */
export class LessonPatch {
  @ApiPropertyOptional()
  lessonname?: string;
  @ApiPropertyOptional()
  lessondescription?: string | null;
  @ApiPropertyOptional()
  total_points?: number;
  @ApiPropertyOptional()
  passing_points?: number;
}
