import { Controller, Get, Inject } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProperty } from '@nestjs/swagger';
import { DATABASE } from '../../core/database/database.module.js';
import type { Database } from '../../core/database/database.js';
import { PublicRoute } from '../current-user/public-route.decorator.js';
import type { DataSourceKind } from './data-files.js';
import { readLoadedSource } from './load-data.js';
import { listSampleUsers } from './sample-users.repository.js';

class SampleUserResponse {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  organizationName!: string;
}

class MetaResponse {
  @ApiProperty({
    type: String,
    // OpenAPI 3.0: a nullable enum lists null among its values, or the
    // generated client drops the null.
    enum: ['sample', 'data', null],
    nullable: true,
    description: 'The data source that was loaded, null when nothing was.',
  })
  dataSource!: DataSourceKind | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'When the data was loaded, null when nothing was.',
  })
  loadedAt!: string | null;

  @ApiProperty({
    type: [SampleUserResponse],
    description:
      'The loaded users, only when the sample data was loaded, to sign in as any of them (AUTH-Q2). Empty otherwise.',
  })
  sampleUsers!: SampleUserResponse[];
}

@Controller('meta')
export class MetaController {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  @PublicRoute()
  @Get()
  @ApiOperation({
    operationId: 'getMeta',
    summary: 'The data source that was loaded',
  })
  @ApiOkResponse({ type: MetaResponse })
  async getMeta(): Promise<MetaResponse> {
    const loaded = await readLoadedSource(this.db);
    const sampleUsers =
      loaded?.source === 'sample' ? await listSampleUsers(this.db) : [];
    return {
      dataSource: loaded?.source ?? null,
      loadedAt: loaded?.loadedAt.toISOString() ?? null,
      sampleUsers: [...sampleUsers],
    };
  }
}
