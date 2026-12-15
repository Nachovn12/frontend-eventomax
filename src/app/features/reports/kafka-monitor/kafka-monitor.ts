import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, combineLatest, forkJoin, of } from 'rxjs';
import { catchError, map, startWith, switchMap, tap } from 'rxjs/operators';
import {
  LucideDatabase,
  LucideGauge,
  LucideLayers,
  LucideRefreshCw,
  LucideServer,
  LucideShieldCheck,
  LucideUsers,
} from '@lucide/angular';
import { KafkaAdminDataService } from '../kafka-admin-data.service';
import { withLivePolling } from '../../../core/utils/live-polling';
import { ButtonDirective } from '../../../shared/ui/button.component';
import {
  KafkaEntitySelectorComponent,
  KafkaSelectorOption,
} from './kafka-entity-selector.component';
import {
  KafkaConsumerGroupDetail,
  KafkaConsumerGroupSummary,
  KafkaTopicDetail,
  KafkaTopicSummary,
} from '../models/kafka-admin.model';

interface KafkaClusterViewState {
  readonly topics: readonly KafkaTopicSummary[];
  readonly groups: readonly KafkaConsumerGroupSummary[];
  readonly loading: boolean;
  readonly error: number | null;
}

interface TopicDetailViewState {
  readonly topicName: string | null;
  readonly detail: KafkaTopicDetail | null;
  readonly loading: boolean;
  readonly error: number | null;
}

interface GroupDetailViewState {
  readonly groupId: string | null;
  readonly detail: KafkaConsumerGroupDetail | null;
  readonly loading: boolean;
  readonly error: number | null;
}

export type PartitionLagStatusKind =
  | 'up-to-date'
  | 'pending'
  | 'idle'
  | 'uncommitted'
  | 'telemetry-missing';

export interface PartitionLagRow {
  readonly topic: string;
  readonly partition: number;
  readonly currentOffset: number | null;
  readonly endOffset: number | null;
  readonly lag: number | null;
  readonly statusKind: PartitionLagStatusKind;
  readonly offsetLabel: string;
  readonly endOffsetLabel: string;
  readonly lagLabel: string;
  readonly statusLabel: string;
}

export type GroupLagSummaryKind =
  | 'confirmed'
  | 'partial'
  | 'idle'
  | 'uncommitted'
  | 'incomplete'
  | 'error'
  | 'loading';

export interface GroupLagSummary {
  readonly kind: GroupLagSummaryKind;
  readonly tone: 'green' | 'amber' | 'neutral' | 'red';
  readonly kpiTitle: string;
  readonly kpiValue: string;
  readonly isNumericKpi: boolean;
  readonly pillText: string;
  readonly breakdownText: string | null;
  readonly warningText: string | null;
  readonly summaryCardLabel: string;
  readonly summaryCardValue: string;
  readonly knownPartitionsCount: number;
  readonly idlePartitionsCount: number;
  readonly uncommittedPartitionsCount: number;
  readonly missingPartitionsCount: number;
  readonly totalPartitionsCount: number;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function extractHttpStatus(err: unknown): number {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as HttpErrorResponse).status;
    if (typeof status === 'number' && Number.isFinite(status)) {
      return status;
    }
  }
  return 0;
}

function classifyPartitionOffset(
  topic: string,
  partition: number,
  currentOffset: number | null,
  endOffset: number | null,
  lag: number | null,
): PartitionLagRow {
  if (currentOffset !== null && endOffset !== null && lag !== null) {
    const safeLag = Math.max(0, lag);
    if (safeLag === 0) {
      return {
        topic,
        partition,
        currentOffset,
        endOffset,
        lag: 0,
        statusKind: 'up-to-date',
        offsetLabel: String(currentOffset),
        endOffsetLabel: String(endOffset),
        lagLabel: '0',
        statusLabel: 'Al día',
      };
    }
    return {
      topic,
      partition,
      currentOffset,
      endOffset,
      lag: safeLag,
      statusKind: 'pending',
      offsetLabel: String(currentOffset),
      endOffsetLabel: String(endOffset),
      lagLabel: String(safeLag),
      statusLabel: 'Pendiente de consumo',
    };
  }

  if (currentOffset === null && endOffset === 0) {
    return {
      topic,
      partition,
      currentOffset: null,
      endOffset: 0,
      lag: null,
      statusKind: 'idle',
      offsetLabel: 'Sin offset',
      endOffsetLabel: '0',
      lagLabel: '—',
      statusLabel: 'Sin actividad',
    };
  }

  if (currentOffset === null && endOffset !== null && endOffset > 0) {
    return {
      topic,
      partition,
      currentOffset: null,
      endOffset,
      lag: null,
      statusKind: 'uncommitted',
      offsetLabel: 'Sin offset comprometido',
      endOffsetLabel: String(endOffset),
      lagLabel: 'Indeterminado',
      statusLabel: 'Sin offset comprometido',
    };
  }

  return {
    topic,
    partition,
    currentOffset,
    endOffset,
    lag: null,
    statusKind: 'telemetry-missing',
    offsetLabel: currentOffset !== null ? String(currentOffset) : 'Sin lectura',
    endOffsetLabel: endOffset !== null ? String(endOffset) : '—',
    lagLabel: 'Sin telemetría',
    statusLabel: 'Telemetría incompleta',
  };
}

@Component({
  selector: 'emx-kafka-monitor',
  standalone: true,
  imports: [
    LucideDatabase,
    LucideGauge,
    LucideLayers,
    LucideRefreshCw,
    LucideServer,
    LucideShieldCheck,
    LucideUsers,
    ButtonDirective,
    KafkaEntitySelectorComponent,
  ],
  templateUrl: './kafka-monitor.html',
  styleUrls: ['./kafka-monitor.css', './kafka-monitor-uiux08.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class KafkaMonitorComponent {
  private readonly kafkaAdmin = inject(KafkaAdminDataService);
  readonly isAvailable = this.kafkaAdmin.isAvailable;

  private readonly refreshSubject = new BehaviorSubject<void>(undefined);
  readonly selectedTopicName = signal<string | null>('productions.events');
  readonly selectedGroupId = signal<string | null>('report-group');

  private readonly selectedTopic$ = new BehaviorSubject<string | null>('productions.events');
  private readonly selectedGroup$ = new BehaviorSubject<string | null>('report-group');

  private cachedTopics: readonly KafkaTopicSummary[] = [];
  private cachedGroups: readonly KafkaConsumerGroupSummary[] = [];
  private cachedTopicDetail: KafkaTopicDetail | null = null;
  private cachedGroupDetail: KafkaConsumerGroupDetail | null = null;

  private readonly clusterState = toSignal(
    withLivePolling(this.refreshSubject).pipe(
      switchMap((isBackground) => {
        if (!this.isAvailable) {
          return of<KafkaClusterViewState>({ topics: [], groups: [], loading: false, error: null });
        }
        const hasCache = this.cachedTopics.length > 0 || this.cachedGroups.length > 0;
        return forkJoin({
          topics: this.kafkaAdmin.getTopics(),
          groups: this.kafkaAdmin.getConsumerGroups(),
        }).pipe(
          tap(({ topics, groups }) => {
            this.cachedTopics = topics.filter((t) => !t.internal);
            this.cachedGroups = groups;

            const currentTopic = this.selectedTopicName();
            if (!currentTopic || !this.cachedTopics.some((t) => t.name === currentTopic)) {
              const preferred = this.cachedTopics.find((t) => t.name === 'productions.events') ?? this.cachedTopics[0];
              if (preferred && preferred.name !== currentTopic) {
                this.selectedTopicName.set(preferred.name);
                this.selectedTopic$.next(preferred.name);
              }
            }

            const currentGroup = this.selectedGroupId();
            if (!currentGroup || !groups.some((g) => g.groupId === currentGroup)) {
              const preferred = groups.find((g) => g.groupId === 'report-group') ?? groups[0];
              if (preferred && preferred.groupId !== currentGroup) {
                this.selectedGroupId.set(preferred.groupId);
                this.selectedGroup$.next(preferred.groupId);
              }
            }
          }),
          map(({ topics, groups }): KafkaClusterViewState => ({
            topics: topics.filter((t) => !t.internal),
            groups,
            loading: false,
            error: null,
          })),
          catchError((err: unknown) => {
            // Never present stale telemetry as current when the backend fails
            this.cachedTopics = [];
            this.cachedGroups = [];
            return of<KafkaClusterViewState>({
              topics: [],
              groups: [],
              loading: false,
              error: extractHttpStatus(err),
            });
          }),
          startWith<KafkaClusterViewState>({
            topics: isBackground && hasCache ? this.cachedTopics : [],
            groups: isBackground && hasCache ? this.cachedGroups : [],
            loading: !(isBackground && hasCache),
            error: null,
          }),
        );
      })
    ),
    { initialValue: { topics: [], groups: [], loading: false, error: null } as KafkaClusterViewState }
  );

  private readonly topicDetailState = toSignal(
    combineLatest([this.selectedTopic$, withLivePolling(this.refreshSubject)]).pipe(
      switchMap(([topicName, isBackground]) => {
        if (!this.isAvailable || !topicName) {
          return of<TopicDetailViewState>({ topicName, detail: null, loading: false, error: null });
        }
        const sameTopicCache =
          isBackground && this.cachedTopicDetail && this.cachedTopicDetail.name === topicName
            ? this.cachedTopicDetail
            : null;
        return this.kafkaAdmin.getTopicDetail(topicName).pipe(
          tap((detail) => {
            this.cachedTopicDetail = detail;
          }),
          map((detail): TopicDetailViewState => ({
            topicName,
            detail,
            loading: false,
            error: null,
          })),
          catchError((err: unknown) => {
            if (this.cachedTopicDetail?.name === topicName) {
              this.cachedTopicDetail = null;
            }
            return of<TopicDetailViewState>({
              topicName,
              detail: null,
              loading: false,
              error: extractHttpStatus(err),
            });
          }),
          startWith<TopicDetailViewState>({
            topicName,
            detail: sameTopicCache,
            loading: !sameTopicCache,
            error: null,
          }),
        );
      })
    ),
    { initialValue: { topicName: null, detail: null, loading: false, error: null } as TopicDetailViewState }
  );

  private readonly groupDetailState = toSignal(
    combineLatest([this.selectedGroup$, withLivePolling(this.refreshSubject)]).pipe(
      switchMap(([groupId, isBackground]) => {
        if (!this.isAvailable || !groupId) {
          return of<GroupDetailViewState>({ groupId, detail: null, loading: false, error: null });
        }
        const sameGroupCache =
          isBackground && this.cachedGroupDetail && this.cachedGroupDetail.groupId === groupId
            ? this.cachedGroupDetail
            : null;
        return this.kafkaAdmin.getConsumerGroupDetail(groupId).pipe(
          tap((detail) => {
            this.cachedGroupDetail = detail;
          }),
          map((detail): GroupDetailViewState => ({
            groupId,
            detail,
            loading: false,
            error: null,
          })),
          catchError((err: unknown) => {
            // Never keep stale lag metrics on error
            if (this.cachedGroupDetail?.groupId === groupId) {
              this.cachedGroupDetail = null;
            }
            return of<GroupDetailViewState>({
              groupId,
              detail: null,
              loading: false,
              error: extractHttpStatus(err),
            });
          }),
          startWith<GroupDetailViewState>({
            groupId,
            detail: sameGroupCache,
            loading: !sameGroupCache,
            error: null,
          }),
        );
      })
    ),
    { initialValue: { groupId: null, detail: null, loading: false, error: null } as GroupDetailViewState }
  );

  readonly topics = computed(() => this.clusterState().topics);
  readonly groups = computed(() => this.clusterState().groups);
  readonly isLoading = computed(
    () => this.clusterState().loading || this.topicDetailState().loading || this.groupDetailState().loading
  );
  readonly errorCode = computed(() => this.clusterState().error);
  readonly topicDetailError = computed(() => this.topicDetailState().error);
  readonly groupDetailError = computed(() => this.groupDetailState().error);
  readonly topicDetail = computed(() => this.topicDetailState().detail);
  readonly groupDetail = computed(() => this.groupDetailState().detail);

  readonly totalClusterPartitions = computed(() =>
    this.topics().reduce((sum, t) => sum + (t.partitionsCount || 0), 0)
  );

  readonly stableGroupsCount = computed(() =>
    this.groups().filter((g) => g.state === 'STABLE').length
  );

  readonly topicSelectorOptions = computed<readonly KafkaSelectorOption[]>(() =>
    this.topics().map((t) => ({
      id: t.name,
      label: t.name,
      meta: `${t.partitionsCount}P`,
      stateTone: 'neutral',
    }))
  );

  readonly groupSelectorOptions = computed<readonly KafkaSelectorOption[]>(() =>
    this.groups().map((g) => ({
      id: g.groupId,
      label: g.groupId,
      meta: g.state,
      stateTone: this.resolveGroupStateTone(g.state),
    }))
  );

  readonly healthyPartitionsCount = computed(() => {
    const partitions = this.topicDetail()?.partitions ?? [];
    return partitions.filter((p) => p.replicas.length > 0 && p.isr.length >= p.replicas.length).length;
  });

  readonly effectivePartitionOffsets = computed<readonly PartitionLagRow[]>(() => {
    const g = this.groupDetail();
    if (!g) return [];

    if (g.partitionOffsets && g.partitionOffsets.length > 0) {
      return g.partitionOffsets
        .map((po) => {
          const currentOffset = isFiniteNumber(po.currentOffset) ? po.currentOffset : null;
          const endOffset = isFiniteNumber(po.endOffset) ? po.endOffset : null;
          const lag = isFiniteNumber(po.lag) ? po.lag : null;
          return classifyPartitionOffset(po.topic, po.partition, currentOffset, endOffset, lag);
        })
        .sort((a, b) => a.topic.localeCompare(b.topic) || a.partition - b.partition);
    }

    // Assigned partitions without partitionOffsets telemetry: mark as incomplete telemetry, never fabricate 0
    const members = g.members ?? [];
    const seen = new Set<string>();
    const rows: PartitionLagRow[] = [];
    for (const m of members) {
      for (const raw of m.assignedPartitions ?? []) {
        const dashIdx = raw.lastIndexOf('-');
        if (dashIdx > 0) {
          const topic = raw.slice(0, dashIdx);
          const partNum = Number(raw.slice(dashIdx + 1));
          const key = `${topic}-${partNum}`;
          if (Number.isFinite(partNum) && !seen.has(key)) {
            seen.add(key);
            rows.push(classifyPartitionOffset(topic, partNum, null, null, null));
          }
        }
      }
    }
    return rows.sort((a, b) => a.topic.localeCompare(b.topic) || a.partition - b.partition);
  });

  readonly groupLagSummary = computed<GroupLagSummary>(() => {
    const err = this.groupDetailError();
    if (err !== null) {
      return {
        kind: 'error',
        tone: 'red',
        kpiTitle: 'Lag del grupo seleccionado',
        kpiValue: 'Error de telemetría',
        isNumericKpi: false,
        pillText: this.formatShortErrorBadge(err),
        breakdownText: this.describeHttpError(err),
        warningText: null,
        summaryCardLabel: 'Lag',
        summaryCardValue: 'Error',
        knownPartitionsCount: 0,
        idlePartitionsCount: 0,
        uncommittedPartitionsCount: 0,
        missingPartitionsCount: 0,
        totalPartitionsCount: 0,
      };
    }

    const detail = this.groupDetail();
    if (!detail) {
      if (this.groupDetailState().loading) {
        return {
          kind: 'loading',
          tone: 'neutral',
          kpiTitle: 'Lag del grupo seleccionado',
          kpiValue: 'Consultando…',
          isNumericKpi: false,
          pillText: 'Cargando',
          breakdownText: null,
          warningText: null,
          summaryCardLabel: 'Lag',
          summaryCardValue: '…',
          knownPartitionsCount: 0,
          idlePartitionsCount: 0,
          uncommittedPartitionsCount: 0,
          missingPartitionsCount: 0,
          totalPartitionsCount: 0,
        };
      }
      return {
        kind: 'incomplete',
        tone: 'neutral',
        kpiTitle: 'Lag del grupo seleccionado',
        kpiValue: 'Telemetría incompleta',
        isNumericKpi: false,
        pillText: 'Sin lectura',
        breakdownText: 'No se recibieron métricas de offsets para este grupo.',
        warningText: null,
        summaryCardLabel: 'Lag',
        summaryCardValue: 'Sin lectura',
        knownPartitionsCount: 0,
        idlePartitionsCount: 0,
        uncommittedPartitionsCount: 0,
        missingPartitionsCount: 0,
        totalPartitionsCount: 0,
      };
    }

    const rows = this.effectivePartitionOffsets();
    const totalPartitions = rows.length;
    const knownRows = rows.filter((r) => r.statusKind === 'up-to-date' || r.statusKind === 'pending');
    const idleRows = rows.filter((r) => r.statusKind === 'idle');
    const uncommittedRows = rows.filter((r) => r.statusKind === 'uncommitted');
    const missingRows = rows.filter((r) => r.statusKind === 'telemetry-missing');

    const knownCount = knownRows.length;
    const idleCount = idleRows.length;
    const uncommittedCount = uncommittedRows.length;
    const missingCount = missingRows.length;

    const backendTotalLag = isFiniteNumber(detail.totalLag) ? Math.max(0, detail.totalLag) : null;

    // Confirmed total lag: backend provided totalLag AND every observed partition has known lag
    if (backendTotalLag !== null && totalPartitions > 0 && knownCount === totalPartitions) {
      return {
        kind: 'confirmed',
        tone: backendTotalLag === 0 ? 'green' : 'amber',
        kpiTitle: 'Lag total del grupo',
        kpiValue: String(backendTotalLag),
        isNumericKpi: true,
        pillText: backendTotalLag === 0 ? 'Al día' : 'Pendiente de consumo',
        breakdownText: `Particiones con lag conocido: ${knownCount} de ${totalPartitions}`,
        warningText: null,
        summaryCardLabel: 'Lag total',
        summaryCardValue: String(backendTotalLag),
        knownPartitionsCount: knownCount,
        idlePartitionsCount: idleCount,
        uncommittedPartitionsCount: uncommittedCount,
        missingPartitionsCount: missingCount,
        totalPartitionsCount: totalPartitions,
      };
    }

    // Case F: all observed partitions are empty (currentOffset === null && endOffset === 0)
    if (totalPartitions > 0 && idleCount === totalPartitions) {
      return {
        kind: 'idle',
        tone: 'neutral',
        kpiTitle: 'Lag del grupo seleccionado',
        kpiValue: 'Sin actividad',
        isNumericKpi: false,
        pillText: `${idleCount}/${totalPartitions} sin actividad`,
        breakdownText: `Particiones observadas sin actividad: ${idleCount} de ${totalPartitions}`,
        warningText: null,
        summaryCardLabel: 'Lag del grupo',
        summaryCardValue: 'Sin actividad',
        knownPartitionsCount: 0,
        idlePartitionsCount: idleCount,
        uncommittedPartitionsCount: 0,
        missingPartitionsCount: 0,
        totalPartitionsCount: totalPartitions,
      };
    }

    // Case G: partial known lag (sum only known backend lag values; NEVER present as confirmed totalLag)
    if (knownCount > 0) {
      const observedLag = knownRows.reduce((acc, r) => acc + (r.lag ?? 0), 0);
      const segments: string[] = [`Particiones con lag conocido: ${knownCount} de ${totalPartitions}`];
      if (idleCount > 0) segments.push(`Sin actividad: ${idleCount}`);
      if (uncommittedCount > 0) segments.push(`Sin offset comprometido: ${uncommittedCount}`);
      if (missingCount > 0) segments.push(`Telemetría incompleta: ${missingCount}`);

      const hasIndeterminateActivity = uncommittedCount > 0 || missingCount > 0;
      const warningText = uncommittedCount > 0
        ? `Atención: ${uncommittedCount} partición(es) tienen mensajes publicados sin offset comprometido; el lag total es indeterminado.`
        : missingCount > 0
          ? `Atención: ${missingCount} partición(es) no reportaron end offset completo; el lag mostrado es parcial.`
          : null;

      return {
        kind: 'partial',
        tone: observedLag > 0 || hasIndeterminateActivity ? 'amber' : 'green',
        kpiTitle: 'Lag observado del grupo',
        kpiValue: String(observedLag),
        isNumericKpi: true,
        pillText: observedLag > 0
          ? 'Pendiente de consumo'
          : hasIndeterminateActivity
            ? 'Lag parcial · revisar'
            : 'Al día (parcial)',
        breakdownText: segments.join(' · '),
        warningText,
        summaryCardLabel: 'Lag observado',
        summaryCardValue: `${observedLag} (${knownCount}/${totalPartitions})`,
        knownPartitionsCount: knownCount,
        idlePartitionsCount: idleCount,
        uncommittedPartitionsCount: uncommittedCount,
        missingPartitionsCount: missingCount,
        totalPartitionsCount: totalPartitions,
      };
    }

    // Case D at group level: partitions have messages (endOffset > 0) without any committed offsets
    if (uncommittedCount > 0) {
      const segments: string[] = [`Particiones con mensajes sin offset: ${uncommittedCount} de ${totalPartitions}`];
      if (idleCount > 0) segments.push(`Sin actividad: ${idleCount}`);
      if (missingCount > 0) segments.push(`Telemetría incompleta: ${missingCount}`);

      return {
        kind: 'uncommitted',
        tone: 'amber',
        kpiTitle: 'Lag del grupo seleccionado',
        kpiValue: 'Indeterminado',
        isNumericKpi: false,
        pillText: 'Sin offset comprometido',
        breakdownText: segments.join(' · '),
        warningText: 'Existen particiones con mensajes publicados y sin offset comprometido; no puede asumirse que el consumidor esté al día.',
        summaryCardLabel: 'Lag del grupo',
        summaryCardValue: 'Indeterminado',
        knownPartitionsCount: 0,
        idlePartitionsCount: idleCount,
        uncommittedPartitionsCount: uncommittedCount,
        missingPartitionsCount: missingCount,
        totalPartitionsCount: totalPartitions,
      };
    }

    // Case E: missing/incomplete telemetry (e.g. empty partitionOffsets or missing endOffset)
    return {
      kind: 'incomplete',
      tone: 'neutral',
      kpiTitle: 'Lag del grupo seleccionado',
      kpiValue: 'Telemetría incompleta',
      isNumericKpi: false,
      pillText: 'Sin lectura',
      breakdownText: totalPartitions > 0
        ? `${missingCount} de ${totalPartitions} particiones sin telemetría de end offset`
        : 'El grupo no registra particiones asignadas ni offsets comprometidos.',
      warningText: null,
      summaryCardLabel: 'Lag',
      summaryCardValue: 'Sin lectura',
      knownPartitionsCount: 0,
      idlePartitionsCount: idleCount,
      uncommittedPartitionsCount: 0,
      missingPartitionsCount: missingCount,
      totalPartitionsCount: totalPartitions,
    };
  });

  readonly showUncommittedNote = computed(() => {
    const s = this.groupLagSummary();
    return s.idlePartitionsCount > 0 || s.uncommittedPartitionsCount > 0;
  });

  describeHttpError(status: number): string {
    if (status === 401) {
      return 'No autorizado (HTTP 401): la sesión fue rechazada o existe una discrepancia JWT (ENTRA_AUDIENCE / ENTRA_ISSUER_URI) entre el BFF y kafka-admin.';
    }
    if (status === 403) {
      return 'Acceso denegado (HTTP 403): la cuenta autenticada no dispone del rol Admin requerido para consultar kafka-admin.';
    }
    if (status === 0) {
      return 'Error de conectividad: no se pudo establecer comunicación con /api/kafka-admin a través del BFF.';
    }
    return `No se pudo consultar /api/kafka-admin (HTTP ${status}).`;
  }

  formatShortErrorBadge(status: number): string {
    if (status === 401) return 'HTTP 401';
    if (status === 403) return 'HTTP 403';
    if (status === 0) return 'Sin conexión';
    return `HTTP ${status}`;
  }

  resolveGroupStateTone(state: string | undefined): 'stable' | 'warn' | 'dead' | 'neutral' {
    if (!state) return 'neutral';
    if (state === 'STABLE') return 'stable';
    if (state === 'DEAD' || state === 'EMPTY') return 'dead';
    return 'warn';
  }

  readonly primaryMember = computed(() => {
    const members = this.groupDetail()?.members ?? [];
    return members.length > 0 ? members[0] : null;
  });

  formatHost(host: string | undefined): string {
    if (!host) return '—';
    return host.startsWith('/') ? host.slice(1) : host;
  }

  selectTopic(name: string): void {
    this.selectedTopicName.set(name);
    this.selectedTopic$.next(name);
  }

  selectGroup(groupId: string): void {
    this.selectedGroupId.set(groupId);
    this.selectedGroup$.next(groupId);
  }

  refresh(): void {
    this.refreshSubject.next();
  }
}
