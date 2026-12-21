import { ApiProperty } from '@nestjs/swagger';

// The OpenAPI description of an item, shared by the routes that answer one.
export class MeetingItemOwnerResponse {
  @ApiProperty({ enum: ['user', 'external', 'name'] })
  kind!: 'user' | 'external' | 'name';

  // Present for the kinds user and external.
  @ApiProperty({ type: String, format: 'uuid', required: false })
  id?: string;

  @ApiProperty()
  name!: string;
}

// The owner of an item in a request body: exactly one of its three keys.
export class ItemOwnerBody {
  @ApiProperty({ type: String, format: 'uuid', required: false })
  userId?: string;

  @ApiProperty({ type: String, format: 'uuid', required: false })
  externalParticipantId?: string;

  @ApiProperty({ type: String, minLength: 1, maxLength: 200, required: false })
  name?: string;
}

export class MeetingItemEditorResponse {
  @ApiProperty()
  name!: string;
}

export class MeetingItemResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['action', 'decision'] })
  type!: 'action' | 'decision';

  @ApiProperty()
  text!: string;

  @ApiProperty({ type: MeetingItemOwnerResponse })
  owner!: MeetingItemOwnerResponse;

  @ApiProperty()
  ownerIsDefault!: boolean;

  @ApiProperty({ type: String, nullable: true })
  dueText!: string | null;

  @ApiProperty({ type: String, format: 'date', nullable: true })
  dueDate!: string | null;

  @ApiProperty({
    type: String,
    // OpenAPI 3.0: a nullable enum lists null among its values, or the
    // generated client drops the null.
    enum: ['open', 'done', 'dropped', null],
    nullable: true,
  })
  actionStatus!: 'open' | 'done' | 'dropped' | null;

  @ApiProperty({ enum: ['proposed', 'validated', 'rejected'] })
  reviewState!: 'proposed' | 'validated' | 'rejected';

  @ApiProperty({ enum: ['machine', 'human'] })
  origin!: 'machine' | 'human';

  @ApiProperty()
  newerExtraction!: boolean;

  @ApiProperty({ type: [Number] })
  sourceTurns!: number[];

  @ApiProperty({ type: MeetingItemEditorResponse, nullable: true })
  lastEditedBy!: MeetingItemEditorResponse | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastEditedAt!: string | null;
}
