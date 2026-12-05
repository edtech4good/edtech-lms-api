import { ApiProperty } from '@nestjs/swagger';
import { IResponse } from './IResponse';

/** The answer of a create route that returns the row it made (so the caller has its id without a second read). */
export class CreatedRowResponse extends IResponse<object> {
  @ApiProperty({ type: Object, description: 'The row that was created, with its id.' })
  data?: object;

  constructor() {
    super();
    this.data = undefined;
  }
}
