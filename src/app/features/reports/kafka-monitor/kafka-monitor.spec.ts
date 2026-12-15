import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { KafkaMonitorComponent } from './kafka-monitor';
import { KafkaAdminDataService } from '../kafka-admin-data.service';
import { KafkaConsumerGroupDetail, KafkaTopicDetail } from '../models/kafka-admin.model';

describe('KafkaMonitorComponent (EP6 Supervision & Consumer Lag Telemetry)', () => {
  const topicDetail: KafkaTopicDetail = {
    name: 'productions.events',
    partitionsCount: 3,
    replicationFactor: 3,
    partitions: [
      { partition: 0, leader: 1, replicas: [1, 2, 3], isr: [1, 2, 3] },
      { partition: 1, leader: 2, replicas: [2, 3, 1], isr: [2, 3, 1] },
      { partition: 2, leader: 3, replicas: [3, 1, 2], isr: [3, 1, 2] },
    ],
    configs: {
      'cleanup.policy': 'delete',
      'min.insync.replicas': '2',
    },
  };

  const positiveLagGroup: KafkaConsumerGroupDetail = {
    groupId: 'report-group',
    state: 'STABLE',
    partitionAssignor: 'range',
    coordinatorId: 2,
    members: [
      { memberId: 'm1', clientId: 'report-client', host: '/10.0.0.2', assignedPartitions: ['productions.events-0'] },
    ],
    totalLag: 4,
    partitionOffsets: [
      { topic: 'productions.events', partition: 0, currentOffset: 10, endOffset: 14, lag: 4 },
    ],
  };

  const zeroLagGroup: KafkaConsumerGroupDetail = {
    groupId: 'report-group',
    state: 'STABLE',
    partitionAssignor: 'range',
    coordinatorId: 1,
    members: [
      { memberId: 'm1', clientId: 'report-client', host: '/10.0.0.2', assignedPartitions: ['productions.events-0', 'productions.events-1'] },
    ],
    totalLag: 0,
    partitionOffsets: [
      { topic: 'productions.events', partition: 0, currentOffset: 7, endOffset: 7, lag: 0 },
      { topic: 'productions.events', partition: 1, currentOffset: 3, endOffset: 3, lag: 0 },
    ],
  };

  afterEach(() => {
    vi.useRealTimers();
  });

  function createServiceMock(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      isAvailable: true,
      getTopics: vi.fn(() => of([
        { name: 'productions.events', internal: false, partitionsCount: 3 },
        { name: 'audit.timeline', internal: false, partitionsCount: 3 },
        { name: '__consumer_offsets', internal: true, partitionsCount: 50 },
      ])),
      getTopicDetail: vi.fn(() => of(topicDetail)),
      getConsumerGroups: vi.fn(() => of([
        { groupId: 'report-group', state: 'STABLE', simpleConsumerGroup: false },
        { groupId: 'audit-group', state: 'STABLE', simpleConsumerGroup: false },
      ])),
      getConsumerGroupDetail: vi.fn(() => of(positiveLagGroup)),
      ...overrides,
    };
  }

  it('renders confirmed positive lag as Pendiente de consumo without fabricating data', async () => {
    const kafkaAdminMock = createServiceMock();

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('productions.events');
    expect(text).toContain('audit.timeline');
    expect(text).not.toContain('__consumer_offsets');
    expect(text).toContain('min.insync.replicas: 2');
    expect(text).toContain('Lag total: 4');
    expect(text).toContain('Pendiente de consumo');
    expect(text).toContain('Particiones con lag conocido: 1 de 1');
  });

  it('renders confirmed zero lag as Al día across all partitions', async () => {
    const kafkaAdminMock = createServiceMock({
      getConsumerGroupDetail: vi.fn(() => of(zeroLagGroup)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Lag total: 0');
    expect(text).toContain('Al día');
    expect(text).toContain('Particiones con lag conocido: 2 de 2');
  });

  it('Case A & G: shows partial observed lag (1/3 known, 2 idle) without presenting it as confirmed total lag', async () => {
    const partialGroup: KafkaConsumerGroupDetail = {
      groupId: 'report-group',
      state: 'STABLE',
      partitionAssignor: 'range',
      coordinatorId: 1,
      members: [
        { memberId: 'm1', clientId: 'report-1', host: '/172.19.0.19', assignedPartitions: ['productions.events-0', 'productions.events-1', 'productions.events-2'] },
      ],
      totalLag: null,
      partitionOffsets: [
        { topic: 'productions.events', partition: 0, currentOffset: null, endOffset: 0, lag: null },
        { topic: 'productions.events', partition: 1, currentOffset: null, endOffset: 0, lag: null },
        { topic: 'productions.events', partition: 2, currentOffset: 5, endOffset: 5, lag: 0 },
      ],
    };

    const kafkaAdminMock = createServiceMock({
      getConsumerGroupDetail: vi.fn(() => of(partialGroup)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Lag observado del grupo');
    expect(text).toContain('Lag observado: 0 (1/3)');
    expect(text).not.toContain('Lag total:');
    expect(text).toContain('Particiones con lag conocido: 1 de 3');
    expect(text).toContain('Sin actividad: 2');
    expect(text).toContain('Sin offset');
    expect(text).toContain('Sin actividad');
    expect(text).toContain('Al día');
    expect(text).toContain('__consumer_offsets');
  });

  it('Case F: shows Sin actividad when every partition is empty (endOffset=0, currentOffset=null)', async () => {
    const allIdleGroup: KafkaConsumerGroupDetail = {
      groupId: 'audit-group-audit-retry',
      state: 'STABLE',
      partitionAssignor: 'range',
      coordinatorId: 2,
      members: [
        { memberId: 'm1', clientId: 'retry-1', host: '/172.19.0.20', assignedPartitions: ['productions.events-audit-retry-0', 'productions.events-audit-retry-1', 'productions.events-audit-retry-2'] },
      ],
      totalLag: null,
      partitionOffsets: [
        { topic: 'productions.events-audit-retry', partition: 0, currentOffset: null, endOffset: 0, lag: null },
        { topic: 'productions.events-audit-retry', partition: 1, currentOffset: null, endOffset: 0, lag: null },
        { topic: 'productions.events-audit-retry', partition: 2, currentOffset: null, endOffset: 0, lag: null },
      ],
    };

    const kafkaAdminMock = createServiceMock({
      getConsumerGroups: vi.fn(() => of([{ groupId: 'audit-group-audit-retry', state: 'STABLE', simpleConsumerGroup: false }])),
      getConsumerGroupDetail: vi.fn(() => of(allIdleGroup)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Sin actividad');
    expect(text).toContain('3/3 sin actividad');
    expect(text).not.toContain('Al día');
    expect(text).not.toContain('Error de telemetría');
  });

  it('Case D: flags partitions with published messages and uncommitted offset as Indeterminado with warning', async () => {
    const uncommittedMessagesGroup: KafkaConsumerGroupDetail = {
      groupId: 'report-group',
      state: 'STABLE',
      partitionAssignor: 'range',
      coordinatorId: 1,
      members: [
        { memberId: 'm1', clientId: 'report-1', host: '/10.0.0.2', assignedPartitions: ['productions.events-0', 'productions.events-1'] },
      ],
      totalLag: null,
      partitionOffsets: [
        { topic: 'productions.events', partition: 0, currentOffset: null, endOffset: 9, lag: null },
        { topic: 'productions.events', partition: 1, currentOffset: 4, endOffset: 4, lag: 0 },
      ],
    };

    const kafkaAdminMock = createServiceMock({
      getConsumerGroupDetail: vi.fn(() => of(uncommittedMessagesGroup)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Sin offset comprometido');
    expect(text).toContain('Indeterminado');
    expect(text).toContain('Lag parcial · revisar');
    expect(text).toContain('el lag total es indeterminado');
  });

  it('Case E: marks incomplete telemetry (assigned partitions without endOffset) without fabricating zero', async () => {
    const incompleteGroup: KafkaConsumerGroupDetail = {
      groupId: 'audit-group-audit-retry',
      state: 'STABLE',
      partitionAssignor: 'range',
      coordinatorId: 1,
      members: [
        { memberId: 'm2', clientId: 'retry-client', host: '/10.0.0.5', assignedPartitions: ['productions.events-0'] },
      ],
      totalLag: null,
      partitionOffsets: [],
    };

    const kafkaAdminMock = createServiceMock({
      getConsumerGroups: vi.fn(() => of([{ groupId: 'audit-group-audit-retry', state: 'STABLE', simpleConsumerGroup: false }])),
      getConsumerGroupDetail: vi.fn(() => of(incompleteGroup)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Telemetría incompleta');
    expect(text).toContain('Sin lectura');
    expect(text).toContain('Sin telemetría');
    expect(text).not.toContain('Al día');
  });

  it('Case E: handles HTTP 401 without AWS/EC2 legacy references', async () => {
    const kafkaAdminMock = createServiceMock({
      getTopics: vi.fn(() => throwError(() => new HttpErrorResponse({ status: 401 }))),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('HTTP 401');
    expect(text).toContain('ENTRA_AUDIENCE');
    expect(text).not.toContain('AWS');
    expect(text).not.toContain('EC2');
  });

  it('Case E: handles HTTP 403 and connectivity error (status 0) distinctly and drops stale metrics', async () => {
    let call = 0;
    const kafkaAdminMock = createServiceMock({
      getConsumerGroupDetail: vi.fn(() => {
        call++;
        if (call === 1) return of(zeroLagGroup);
        if (call === 2) return throwError(() => new HttpErrorResponse({ status: 403 }));
        return throwError(() => new HttpErrorResponse({ status: 0 }));
      }),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Lag total: 0');

    // Refresh triggers 403 -> must NOT keep stale 0 lag
    fixture.componentInstance.refresh();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    let text = fixture.nativeElement.textContent as string;
    expect(text).toContain('HTTP 403');
    expect(text).toContain('Error de telemetría');
    expect(text).not.toContain('Lag total: 0');

    // Refresh triggers connectivity failure (status 0)
    fixture.componentInstance.refresh();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Sin conexión');
    expect(text).toContain('Error de conectividad');
  });

  it('switches consumer group cleanly without race conditions from slow previous responses', async () => {
    const slowGroupA$ = new Subject<KafkaConsumerGroupDetail>();
    const fastGroupB: KafkaConsumerGroupDetail = {
      groupId: 'audit-group',
      state: 'STABLE',
      partitionAssignor: 'range',
      coordinatorId: 3,
      members: [{ memberId: 'ma', clientId: 'audit-1', host: '/172.19.0.20', assignedPartitions: ['productions.events-2'] }],
      totalLag: 2,
      partitionOffsets: [{ topic: 'productions.events', partition: 2, currentOffset: 3, endOffset: 5, lag: 2 }],
    };

    const kafkaAdminMock = createServiceMock({
      getConsumerGroupDetail: vi.fn((id: string) => (id === 'report-group' ? slowGroupA$ : of(fastGroupB))),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();

    // Switch to audit-group before report-group resolves
    fixture.componentInstance.selectGroup('audit-group');
    fixture.detectChanges();

    // Emit stale response from slow report-group -> must be ignored due to switchMap
    slowGroupA$.next(zeroLagGroup);
    slowGroupA$.complete();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('audit-group');
    expect(text).toContain('Lag total: 2');
    expect(text).not.toContain('Lag total: 0');
  });

  it('polls Kafka telemetry automatically every 30s and refreshes on demand', async () => {
    vi.useFakeTimers();
    const kafkaAdminMock = createServiceMock();

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();

    expect(kafkaAdminMock.getTopics).toHaveBeenCalledTimes(1);
    expect(kafkaAdminMock.getConsumerGroupDetail).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_000);
    fixture.detectChanges();

    expect(kafkaAdminMock.getTopics).toHaveBeenCalledTimes(2);
    expect(kafkaAdminMock.getConsumerGroupDetail).toHaveBeenCalledTimes(2);

    fixture.componentInstance.refresh();
    fixture.detectChanges();

    expect(kafkaAdminMock.getTopics).toHaveBeenCalledTimes(3);
    expect(kafkaAdminMock.getConsumerGroupDetail).toHaveBeenCalledTimes(3);
  });

  it('detects degraded ISR when switching topic via selector', async () => {
    const degradedTopic: KafkaTopicDetail = {
      name: 'productions.events.report.DLT',
      partitionsCount: 1,
      replicationFactor: 3,
      partitions: [{ partition: 0, leader: 1, replicas: [1, 2, 3], isr: [1, 2] }],
      configs: { 'cleanup.policy': 'delete', 'min.insync.replicas': '2' },
    };

    const kafkaAdminMock = createServiceMock({
      getTopics: vi.fn(() => of([
        { name: 'productions.events', internal: false, partitionsCount: 3 },
        { name: 'productions.events.report.DLT', internal: false, partitionsCount: 1 },
      ])),
      getTopicDetail: vi.fn((name: string) => of(name === 'productions.events.report.DLT' ? degradedTopic : topicDetail)),
    });

    await TestBed.configureTestingModule({
      imports: [KafkaMonitorComponent],
      providers: [{ provide: KafkaAdminDataService, useValue: kafkaAdminMock }],
    }).compileComponents();

    const fixture = TestBed.createComponent(KafkaMonitorComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('#kafka-topic-selector')!.click();
    fixture.detectChanges();
    el.querySelector<HTMLButtonElement>('button[data-kafka-option="productions.events.report.DLT"]')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(el.textContent).toContain('Degradado');
    expect(el.textContent).toContain('0/1 particiones sincronizadas');
  });
});
