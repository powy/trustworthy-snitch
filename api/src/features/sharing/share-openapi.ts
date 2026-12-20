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
