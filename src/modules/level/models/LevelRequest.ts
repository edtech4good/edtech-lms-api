import { ApiProperty } from '@nestjs/swagger';

export class LevelRequest {
  @ApiProperty()
  levelname: string = '';
  @ApiProperty()
  leveldescription: string = '';
  @ApiProperty()
  levelstatus: boolean = false;
  @ApiProperty()
  gradeid: string = "";
  @ApiProperty()
  levelorder: number = -1;
  @ApiProperty({
    required: false,
    minimum: 0,
    maximum: 100000,
    description: 'Whole number from 0 to 100000 (a JSON number, not a string). Left out: a create uses 100 and an update keeps the stored value.',
  })
  quiz_points?: number;
  @ApiProperty({
    required: false,
    minimum: 0,
    maximum: 100000,
    description: 'Whole number from 0 to 100000 (a JSON number, not a string). Left out: a create uses 0 and an update keeps the stored value.',
  })
  passing_points?: number;
}

export class LevelQuizSetLesson {
  @ApiProperty({ nullable: true, description: 'A lesson of the same module, or null to clear the tie' })
  lessonid: string | null = '';
}
