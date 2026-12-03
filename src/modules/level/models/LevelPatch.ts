import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a level: any non-empty subset of these. Its grade and its order are not here (a move is a `PUT`; the order changes through the reorder). */
export class LevelPatch {
  @ApiPropertyOptional()
  levelname?: string;
  @ApiPropertyOptional()
  leveldescription?: string | null;
  @ApiPropertyOptional({ description: "A whole number from 0 to 100000." })
  quiz_points?: number;
  @ApiPropertyOptional({ description: "A whole number from 0 to 100000." })
  passing_points?: number;
}
