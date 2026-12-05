import { ApiPropertyOptional } from '@nestjs/swagger';

/** A partial edit of a learning item: any non-empty subset of these. Its document, type, body, points and order are not here. */
export class LessonLearningPatch {
  @ApiPropertyOptional({ description: 'From 3 to 100 characters.' })
  lessonlearningname?: string;
  @ApiPropertyOptional({ description: 'May be empty.' })
  lessonlearningdescription?: string;
}

/** A partial edit of a practice: any non-empty subset of these. Its points, order and lesson are not here. */
export class LessonPracticePatch {
  @ApiPropertyOptional({ description: 'From 3 to 100 characters.' })
  lessonpracticename?: string;
  @ApiPropertyOptional({ description: 'May be empty.' })
  lessonpracticedescription?: string;
}

/** A partial edit of a quiz: any non-empty subset of these. Its points, order and lesson are not here. */
export class LessonQuizPatch {
  @ApiPropertyOptional({ description: 'From 3 to 100 characters.' })
  lessonquizname?: string;
  @ApiPropertyOptional({ description: 'May be empty.' })
  lessonquizdescription?: string;
}

/** A partial edit of a plan: any non-empty subset of these. Its document, order and lesson are not here. */
export class LessonPlanPatch {
  @ApiPropertyOptional({ description: 'From 3 to 100 characters.' })
  lessonplanname?: string;
  @ApiPropertyOptional({ description: 'May be empty.' })
  lessonplandescription?: string;
}
