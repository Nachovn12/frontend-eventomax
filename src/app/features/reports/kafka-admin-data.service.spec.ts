import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { firstValueFrom } from 'rxjs';
import { ApiClientService } from '../../core/http/api-client.service';
import { KafkaAdminDataService } from './kafka-admin-data.service';

describe('KafkaAdminDataService', () => {
  it('preserves null totalLag and partition offsets without coercing to 0', async () => {
    const apiMock = {
      get: vi.fn(() =>
        of({
          groupId: 'audit-group-audit-retry',
          state: 'STABLE',
          partitionAssignor: 'range',
          coordinatorId: 1,
          members: [],
          totalLag: null,
          partitionOffsets: [
            { topic: 'productions.events', partition: 0, currentOffset: null, endOffset: 15, lag: null },
          ],
        })
      ),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: ApiClientService, useValue: apiMock }],
    });

    const service = TestBed.inject(KafkaAdminDataService);
    const detail = await firstValueFrom(service.getConsumerGroupDetail('audit-group-audit-retry'));

    expect(detail.totalLag).toBeNull();
    expect(detail.partitionOffsets[0].currentOffset).toBeNull();
    expect(detail.partitionOffsets[0].endOffset).toBe(15);
    expect(detail.partitionOffsets[0].lag).toBeNull();
  });

  it('preserves real numeric 0 lag when offsets are committed and caught up', async () => {
    const apiMock = {
      get: vi.fn(() =>
        of({
          groupId: 'report-group',
          state: 'STABLE',
          partitionAssignor: 'range',
          coordinatorId: 1,
          members: [],
          totalLag: 0,
          partitionOffsets: [
            { topic: 'productions.events', partition: 0, currentOffset: 15, endOffset: 15, lag: 0 },
          ],
        })
      ),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: ApiClientService, useValue: apiMock }],
    });

    const service = TestBed.inject(KafkaAdminDataService);
    const detail = await firstValueFrom(service.getConsumerGroupDetail('report-group'));

    expect(detail.totalLag).toBe(0);
    expect(detail.partitionOffsets[0].lag).toBe(0);
  });

  it('returns null totalLag in fallback mode when ApiClientService is unavailable', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: ApiClientService, useValue: null }],
    });
    const service = TestBed.inject(KafkaAdminDataService);
    const detail = await firstValueFrom(service.getConsumerGroupDetail('any-group'));

    expect(detail.totalLag).toBeNull();
  });
});
