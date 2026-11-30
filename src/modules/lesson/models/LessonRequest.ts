import { ApiProperty } from '@nestjs/swagger';

export class LessonRequest {
  @ApiProperty()
  lessonname: string = '';
  @ApiProperty()
  lessondescription: string = '';
  @ApiProperty()
  lessonstatus: boolean = false;
  @ApiProperty()
  levelid: string = "";
  @ApiProperty()
  lessonorder: number = -1;
  @ApiProperty({
    required: false,
    minimum: 1,
    maximum: 100000,
    description: 'Whole number from 1 to 100000 (a JSON number, not a string). Left out: a create uses 100 and an update keeps the stored value.',
  })
  total_points?: number;
  @ApiProperty({
    required: false,
    minimum: 0,
    maximum: 100000,
    description: "Whole number from 0 to 100000 (a JSON number, not a string), and not more than the lesson's total points (the stored total when none is sent). Left out: a create uses 0 and an update keeps the stored value.",
  })
  passing_points?: number;
}
