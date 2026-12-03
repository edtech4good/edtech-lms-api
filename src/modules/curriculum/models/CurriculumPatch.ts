import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a curriculum: any non-empty subset of these (each under the rule the `PUT` gives it). */
export class CurriculumPatch {
  @ApiPropertyOptional()
  curriculumname?: string;
  @ApiPropertyOptional()
  curriculumdescription?: string | null;
  @ApiPropertyOptional()
  subjectid?: string;
  @ApiPropertyOptional({ type: [String] })
  countryid?: string[];
  @ApiPropertyOptional({ enum: ['none', 'award', 'certificate'] })
  levelrecognition?: 'none' | 'award' | 'certificate';
  @ApiPropertyOptional({ enum: ['none', 'certificate'] })
  graderecognition?: 'none' | 'certificate';
  @ApiPropertyOptional({ enum: ['none', 'certificate'] })
  curriculumrecognition?: 'none' | 'certificate';
}
