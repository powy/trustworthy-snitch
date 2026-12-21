import { ApiProperty } from '@nestjs/swagger';

export class ItemShareSharerResponse {
  @ApiProperty()
  name!: string;
}

export class ItemShareResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  userId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ type: ItemShareSharerResponse })
  sharedBy!: ItemShareSharerResponse;

  @ApiProperty({ type: String, format: 'date-time' })
  sharedAt!: string;
}

export class ItemSharesResponse {
  @ApiProperty({ type: [ItemShareResponse] })
  shares!: ItemShareResponse[];
}

export class SharedItemOwnerResponse {
  @ApiProperty({ enum: ['user', 'external', 'name'] })
  kind!: 'user' | 'external' | 'name';

  @ApiProperty()
  name!: string;
}

export class SharedItemMeetingResponse {
  // Null when the user has no access to the meeting.
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  id!: string | null;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  startedAt!: string;
}

export class SharedItemResponse {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: ['action', 'decision'] })
  type!: 'action' | 'decision';

  @ApiProperty()
  text!: string;

  @ApiProperty({ type: SharedItemOwnerResponse })
  owner!: SharedItemOwnerResponse;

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

  @ApiProperty({ type: SharedItemMeetingResponse })
  meeting!: SharedItemMeetingResponse;

  @ApiProperty({ type: ItemShareSharerResponse, nullable: true })
  sharedBy!: ItemShareSharerResponse | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  sharedAt!: string | null;
}

export class SharedItemsResponse {
  @ApiProperty({ type: [SharedItemResponse] })
  items!: SharedItemResponse[];
}

export class MyActionsResponse {
  @ApiProperty({ type: [SharedItemResponse] })
  actions!: SharedItemResponse[];
}
