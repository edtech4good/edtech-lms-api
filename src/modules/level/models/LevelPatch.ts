import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a level: any non-empty subset of these. Its grade and its order are not here (a move is a `PUT`; the order changes through the reorder). */
export class LevelPatch {
  @ApiPropertyOptional()
  levelname?: string;
  @ApiPropertyOptional()
  leveldescription?: string | null;
  @ApiPropertyOptional()
  quiz_points?: number;
  @ApiPropertyOptional()
  passing_points?: number;
}
