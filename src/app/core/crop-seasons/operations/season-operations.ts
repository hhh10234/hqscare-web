import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { OperationInput } from '@api/models/operation-input';
import { OperationOption } from '@api/models/operation-option';
import { OperationRow } from '@api/models/operation-row';
import { SeasonWorkspace } from '@api/models/season-workspace';
import { AuthService } from '@core/auth/auth.service';
import { TranslatePipe } from '@ngx-translate/core';
import { SeasonOperationsService } from './season-operations.service';

const operations = [
  { id: 'handover', coop: true, fields: 'successor confirmHandover' },
  { id: 'receipt', coop: false, fields: '' },
  { id: 'feedback', coop: false, fields: 'incident detail' },
  { id: 'reschedule', coop: false, fields: 'obligation proposedDate interval detail' },
  { id: 'accept', coop: true, fields: '@feedback' },
  { id: 'decline', coop: true, fields: '@feedback' },
  { id: 'sale', coop: false, fields: 'source date amount quantity price grade note' },
  { id: 'propose', coop: false, fields: 'protocol' },
  { id: 'execute', coop: false, fields: '@approve' },
  { id: 'approve', coop: true, fields: '@propose' },
  { id: 'alert', coop: true, fields: 'scope reviewer' },
  { id: 'reconcile', coop: true, fields: '@alert' },
  { id: 'investigate', coop: true, fields: '@alert lot detail' },
  { id: 'release', coop: true, fields: '@alert' },
  { id: 'group', coop: true, fields: 'groupCode code detail date end' },
  { id: 'enroll', coop: true, fields: '@group groupCode date end facility' },
  { id: 'narrow', coop: true, fields: '@certificate date end facility' },
  { id: 'register', coop: true, fields: 'version applicability date until reviewer clauses' },
  { id: 'authorize', coop: true, fields: '@register version' },
  { id: 'certificate', coop: true, fields: 'code detail date end facility' },
  { id: 'suspend', coop: true, fields: '@certificate date end facility' },
  { id: 'confirm', coop: true, fields: '@certificate lot date facility detail' },
  { id: 'assess', coop: true, fields: '@certificate lot facility' },
  { id: 'criterion', coop: true, fields: 'version code detail date until mandatory' },
  { id: 'evidence', coop: true, fields: '@criterion version method detail' },
  { id: 'publish', coop: true, fields: 'version' },
  { id: 'audit', coop: true, fields: '' },
  { id: 'inspect', coop: true, fields: '@audit site' },
  {
    id: 'finding',
    coop: true,
    fields: '@audit site code severity detail until basis blocking handler reviewer',
  },
  { id: 'correct', coop: true, fields: '@finding detail' },
  { id: 'verify', coop: true, fields: '@finding' },
  { id: 'reopen', coop: true, fields: '@finding' },
  { id: 'coverage', coop: true, fields: '@audit' },
  { id: 'move', coop: true, fields: 'origin destination weight' },
  { id: 'recall', coop: true, fields: 'origin reviewer' },
  { id: 'contact', coop: true, fields: '@recall lot' },
  { id: 'receive', coop: true, fields: '@recall lot weight' },
  { id: 'close', coop: true, fields: '@recall' },
];
const classifications = new Map<string, string[]>([
  ['incident', ['rain', 'pest', 'supply', 'advance', 'finish', 'cancel', 'other']],
  ['severity', ['minor', 'major', 'critical']],
  ['applicability', ['variety', 'group']],
  ['scope', ['season', 'orchard', 'variety', 'product', 'lot']],
  ['source', ['CooperativeContract', 'DirectWholesale', 'Retail', 'Other']],
  ['method', ['internal', 'external', 'exempt']],
]);

@Component({
  selector: 'app-season-operations',
  imports: [TranslatePipe],
  templateUrl: './season-operations.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonOperations {
  readonly seasonId = input.required<string>();
  readonly readOnly = input(false);
  readonly planBusy = input(false);
  readonly transferred = output<string>();
  private readonly api = inject(SeasonOperationsService);
  private readonly auth = inject(AuthService);
  private readonly epoch = this.auth.sessionEpoch();
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly errorAlert = viewChild<ElementRef<HTMLElement>>('errorAlert');
  private readonly loaded = signal<{ id: string; data: SeasonWorkspace } | null>(null);
  readonly workspace = computed(() => {
    const state = this.loaded();
    return state?.id === this.seasonId() && this.owns(state.id) ? state.data : null;
  });
  readonly busy = signal(false);
  readonly message = signal('');
  readonly kind = signal('');
  readonly origin = signal('');
  readonly selectedScope = signal('');
  readonly target = signal('');
  readonly parent = signal('');
  readonly selections = signal<Record<string, string>>({});
  readonly actions = computed(() =>
    this.readOnly()
      ? []
      : operations.filter(
          (item) =>
            item.coop === this.workspace()?.isCooperative &&
            !(item.id === 'execute' && this.planBusy()),
        ),
  );
  readonly labels = classifications;
  readonly copy: Record<string, string> = {
    portion: 'Origin for partial mixed-lot transfer (leave blank for the whole lot)',
    Compliant: 'PHI met',
    Violation: 'PHI violation — movement blocked',
    InsufficientEvidence: 'Unverified PHI — movement blocked',
    Active: 'Certificate in force',
    Expired: 'Certificate expired',
    Restricted: 'Suspended or restricted',
    Pending: 'Certificate not yet effective',
    Unverified: 'Unverified certificate',
    traceConflict: 'Movement refused. Check source PHI, holds and remaining weight.',
    certConflict: 'Check for duplicate or restricted certificate evidence and overlapping dates.',
    denied: 'Access is no longer available.',
    refreshFailed: 'Cannot load current records. Reload before continuing.',
    severity: 'Severity',
    minor: 'Minor',
    major: 'Major',
    critical: 'Critical, block delivery',
    applicability: 'Applies to',
    group: 'Register group certificate',
    groupCode: 'Group code',
    enroll: 'Record orchard and zone membership',
    narrow: 'Restrict coverage for a period',
    register: 'Import a referenced clause catalog',
    authorize: 'Verify catalog source',
    clauses: 'One line per clause, code | 1 for mandatory or 0 for optional | clause text',
    handler: 'Handler (leave blank for self)',
    workProgress: 'Tasks completed',
    verified: 'Verified mandatory obligations',
    assessments: 'Certification checks',
    heldLots: 'Held lots',
    pendingRecalls: 'Open recalls',
    lineage: 'Lot origins and balances',
    pending: 'Pending investigation',
    received: 'Returned',
    remaining: 'Outstanding',
    due: 'Due date for a new obligation',
    current: 'Current obligations',
    source: 'Sales channel',
    date: 'Effective date',
    amount: 'Amount (VND)',
    quantity: 'Quantity (kg)',
    price: 'Unit price (VND)',
    grade: 'Harvest grade',
    note: 'Transaction note',
    protocol: 'New protocol',
    scope: 'Alert scope',
    reviewer: 'Independent reviewer',
    lot: 'Delivery lot',
    detail: 'Details and basis',
    code: 'Record code',
    end: 'Valid through',
    facility: 'Facility ID',
    version: 'Catalog version',
    until: 'Deadline or end date',
    mandatory: 'Mandatory criterion',
    method: 'Evidence type',
    site: 'Assessment site',
    basis: 'Deadline source',
    blocking: 'Block deliveries',
    origin: 'Source lot',
    destination: 'Merge into lot',
    weight: 'Weight (kg)',
    parent: 'Related record',
    product: 'Input product',
    reference: 'Evidence or reason',
    head: 'Season operations',
    load: 'Load latest records',
    fail: 'Unable to confirm. Reload records or retry the same request.',
    conflict:
      'Check the selected record, evidence, permissions and quantities. Reload if the season changed.',
    done: 'Record saved',
    action: 'Choose an action',
    send: 'Save decision',
    choose: 'Select a value',
    history: 'Decision history',
    total: 'Recorded revenue (VND)',
    held: 'Delivery blocked',
    CooperativeContract: 'Cooperative contract',
    DirectWholesale: 'Direct wholesale',
    Retail: 'Retail',
    Other: 'Other',
    season: 'This season',
    orchard: 'Entire orchard',
    variety: 'Across variety versions',
    internal: 'Internal evidence',
    external: 'External evidence',
    exempt: 'Not applicable with reason',
    cancel: 'Cancel with reason',
    mapping: 'Map open tasks',
    reason: 'Cancellation reason',
    status: 'Working…',
    empty: 'No records yet',
    reported: 'Assessment result',
    yes: 'Yes',
    no: 'No',
    CoveredAtHarvest: 'Valid at harvest',
    CoveredAtDelivery: 'Valid at delivery',
    IssuerConfirmed: 'Issuer confirmed',
    MayClaim: 'Claim permitted',
    RequiredSites: 'Required sites',
    InspectedSites: 'Inspected sites',
    OpenFindings: 'Open findings',
    OverdueFindings: 'Overdue findings',
    sale: 'Record a sale',
    successor: 'New orchard owner',
    confirmHandover:
      'Transfer the entire orchard and all unfinished work. The previous owner loses access.',
    handover: 'Transfer orchard ownership',
    feedback: 'Report an incident or request a decision',
    receipt: 'Acknowledge this season plan',
    incident: 'Issue or request',
    reschedule: 'Request a schedule change',
    obligation: 'Care obligation',
    proposedDate: 'New date for one-time work',
    interval: 'New interval in days for recurring work',
    accept: 'Accept a request for technical follow-up',
    decline: 'Decline a request',
    rain: 'Rain',
    pest: 'Pests or disease',
    supply: 'Missing supplies',
    advance: 'Stage transition',
    finish: 'Close season',
    other: 'Other',
    propose: 'Propose a protocol change',
    execute: 'Confirm approved change',
    approve: 'Approve a proposal',
    alert: 'Issue safety alert',
    reconcile: 'Reconcile deliveries for a legacy alert',
    investigate: 'Investigate delivery',
    resolved: 'Resolved',
    activeCase: 'Open case',
    contacted: 'Recipient contacted',
    pendingReturn: 'Cannot close until all portions are returned',
    contactMissing: 'Recipient contact missing',
    release: 'Release alert',
    certificate: 'Register certificate',
    suspend: 'Suspend coverage',
    confirm: 'Confirm with issuer',
    assess: 'Check claim eligibility',
    criterion: 'Add criterion',
    evidence: 'Record evidence',
    publish: 'Publish evidence snapshot',
    audit: 'Start internal assessment',
    inspect: 'Record site inspection',
    finding: 'Report a finding',
    correct: 'Record corrective action',
    verify: 'Verify corrective action',
    reopen: 'Reopen finding',
    coverage: 'Check assessment coverage',
    move: 'Split or merge lots',
    recall: 'Open recall',
    contact: 'Log recipient contact',
    receive: 'Record returned quantity',
    close: 'Verify recall closure',
  };
  readonly numerical = ['interval', 'amount', 'price', 'weight', 'quantity'];
  readonly optional = [
    'proposedDate',
    'interval',
    'portion',
    'handler',
    'price',
    'grade',
    'quantity',
    'note',
    'facility',
    'until',
    'basis',
    'destination',
  ];
  private pending?: OperationInput;
  private pendingSeason = '';
  readonly fields = computed(() => {
    const keys =
      this.actions()
        .find((a) => a.id === this.kind())
        ?.fields.split(' ')
        .filter(Boolean) ?? [];
    if (this.kind() === 'alert' && ['product', 'lot'].includes(this.selectedScope()))
      keys.push(this.selectedScope());
    if (this.kind() === 'register' && this.selectedScope() === 'group') keys.push('groupCode');
    if (this.kind() === 'move' && this.portions().length > 1) keys.push('portion');
    return [...keys, 'reference'];
  });
  readonly currentActions = computed(() => {
    const w = this.workspace();
    return w?.actions.filter((a) => !w.protocols.some((p) => p.id === a.protocolId)) ?? [];
  });
  readonly comparisonTarget = computed(() => {
    const rows = this.workspace()?.history ?? [];
    const choice = rows.find((row) => row.id === this.parent());
    if (choice?.kind === 'approve')
      return rows.find((row) => row.id === choice.parentId)?.subjectId;
    return choice?.subjectId ?? this.target();
  });
  readonly maps = computed(
    () => this.workspace()?.actions.filter((a) => a.protocolId === this.target()) ?? [],
  );

  /** Refresh a season without retaining data from an earlier route. */
  async refresh(saved = false): Promise<void> {
    const id = this.seasonId();
    if (this.busy() || !this.owns(id)) return;
    this.busy.set(true);
    this.message.set('');
    try {
      const data = await this.api.operations(id, () => this.owns(id));
      if (!this.owns(id)) return;
      this.loaded.set({ id, data });
      this.choose('');
      this.message.set(saved ? 'done' : '');
    } catch {
      if (!this.owns(id)) return;
      this.showError('refreshFailed');
      this.loaded.set(null);
    } finally {
      this.busy.set(false);
    }
  }

  /** Reset dependent choices when switching workflows. */
  choose(kind: string): void {
    this.kind.set(kind);
    this.parent.set('');
    this.target.set('');
    this.origin.set('');
    this.selectedScope.set('');
    this.selections.set({});
    this.message.set('');
  }

  /** Track fields that narrow other choices. */
  select(field: string, value: string): void {
    if (field.startsWith('@')) this.parent.set(value);
    if (field === 'scope' || field === 'applicability') this.selectedScope.set(value);
    if (field === 'origin') this.origin.set(value);
    if (field === 'protocol') {
      this.target.set(value);
      this.selections.set({});
    }
  }

  /** Update one mapping, retaining decisions for other tasks. */
  mapTask(id: string, value: string): void {
    this.selections.update((previous) => ({ ...previous, [id]: value }));
  }

  /** Return allowed options for a dependent field. */
  options(key: string, w: SeasonWorkspace): OperationOption[] | null {
    if (key === 'successor') return w.successors ?? [];
    if (key === 'obligation')
      return this.currentActions().map((a) => ({ id: a.id, caption: a.caption }));
    if (key === '@feedback')
      return w.history
        .filter((r) => r.kind === 'feedback' && r.outcome === 'pending')
        .map((r) => ({ id: r.id, caption: r.reference + ' · ' + r.detail }));
    if (key.startsWith('@'))
      return w.history
        .filter(
          (r) =>
            (r.kind === key.slice(1) || (key === '@certificate' && r.kind === 'enroll')) &&
            this.eligible(r, w),
        )
        .map((r) => ({
          id: r.id,
          caption: [r.reference, r.code, r.version, r.groupCode, r.detail]
            .filter(Boolean)
            .join(' · '),
        }));
    const moves = w.trace
      .filter(
        (node) =>
          !node.held &&
          node.phiStatus === 'Compliant' &&
          !w.deliveries.some((d) => d.id === node.id),
      )
      .map((node) => ({ id: node.id, caption: node.caption + ' · ' + node.availableKg + ' kg' }));
    switch (key) {
      case 'handler':
      case 'reviewer':
        return w.reviewers;
      case 'lot':
        if (this.kind() === 'investigate')
          return w.investigations
            .filter((i) => i.alertId === this.parent() && !i.completed)
            .map((i) => ({ id: i.lotId, caption: i.lotCode }));
        if (['receive', 'contact'].includes(this.kind()))
          return this.balances()
            .filter(
              (b) =>
                b.recall === this.parent() &&
                (this.kind() === 'contact' ? !b.contacted : b.remaining > 0),
            )
            .filter(
              (b, i, rows) =>
                this.kind() !== 'contact' || rows.findIndex((other) => other.id === b.id) === i,
            )
            .map((b) =>
              this.kind() === 'contact'
                ? { id: b.id, caption: this.nameOf(b.id, w) }
                : {
                    id: b.node ? b.id + '/' + b.node : b.id,
                    caption: b.name + ' · ' + b.remaining + ' kg',
                  },
            );
        return w.deliveries;
      case 'product':
        return w.products;
      case 'protocol':
        return w.protocols;
      case 'grade':
        return w.grades;
      case 'origin':
        return [
          ...w.trace
            .filter(
              (n) =>
                this.kind() === 'recall' ||
                (!n.held && n.phiStatus === 'Compliant' && n.availableKg > 0),
            )
            .map((n) => ({ id: n.id, caption: n.caption + ' · ' + n.availableKg + ' kg' })),
          ...(this.kind() === 'move' ? w.otherSources : []),
        ];
      case 'portion':
        return this.portions();
      case 'destination':
        return moves.filter((item) => item.id !== this.origin());
      case 'site': {
        const audit = w.history.find((r) => r.id === this.parent());
        if (!audit) return [];
        const sites: unknown = JSON.parse(audit.outcome);
        if (!Array.isArray(sites)) return [];
        return sites.flatMap((site: unknown) =>
          site &&
          typeof site === 'object' &&
          'Site' in site &&
          'Name' in site &&
          typeof site.Site === 'string' &&
          typeof site.Name === 'string'
            ? [{ id: site.Site, caption: site.Name }]
            : [],
        );
      }
      default:
        return null;
    }
  }

  readonly due = computed(
    () =>
      this.workspace()?.dueActions.filter((a) =>
        this.maps().some((option) => option.id === a.id),
      ) ?? [],
  );
  readonly portions = computed(() => {
    const w = this.workspace();
    if (!w) return [];
    const roots = w.trace.find((n) => n.id === this.origin())?.sources ?? [];
    return roots.map((id) => ({ id, caption: this.nameOf(id, w) }));
  });

  /** Display the signed text without exposing a serialized payload.
   * @param row Catalog registration or approval.
   * @returns Clauses for independent inspection.
   */
  clausesOf(row: OperationRow): { code: string; clause: string; mandatory: boolean }[] {
    if (!['register', 'authorize'].includes(row.kind)) return [];
    const snapshot: unknown = JSON.parse(row.outcome);
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      !('Clauses' in snapshot) ||
      !Array.isArray(snapshot.Clauses)
    )
      return [];
    return snapshot.Clauses.flatMap((c: unknown) =>
      c &&
      typeof c === 'object' &&
      'Code' in c &&
      typeof c.Code === 'string' &&
      'Clause' in c &&
      typeof c.Clause === 'string' &&
      'Mandatory' in c &&
      typeof c.Mandatory === 'boolean'
        ? [{ code: c.Code, clause: c.Clause, mandatory: c.Mandatory }]
        : [],
    );
  }

  readonly reports = computed(() => {
    const w = this.workspace();
    if (!w) return [];
    const pending = (kind: string) =>
      w.history.filter((row) => row.kind === kind && this.open(row, w)).length;
    return [
      {
        key: 'workProgress',
        value:
          w.tasks.filter((t) => ['Completed', 'Verified'].includes(t.status)).length +
          ' / ' +
          w.tasks.length,
      },
      { key: 'verified', value: w.verifiedCount + ' / ' + w.mandatoryCount },
      { key: 'OpenFindings', value: pending('finding') },
      { key: 'assessments', value: w.history.filter((r) => r.kind === 'assess').length },
      { key: 'heldLots', value: w.trace.filter((n) => n.held).length },
      { key: 'pendingRecalls', value: pending('recall') },
    ];
  });

  readonly balances = computed(() => {
    const w = this.workspace();
    if (!w) return [];
    return w.history
      .filter((r) => r.kind === 'recall')
      .flatMap((recall) => {
        const snapshot: unknown = JSON.parse(recall.outcome);
        if (!snapshot || typeof snapshot !== 'object') return [];
        const parts: unknown[] =
          'Parts' in snapshot && Array.isArray(snapshot.Parts)
            ? snapshot.Parts
            : Object.entries(snapshot).map(([DeliveryId, Kilograms]) => ({
                DeliveryId,
                Kilograms,
              }));
        return parts.flatMap((part) => {
          if (
            !part ||
            typeof part !== 'object' ||
            !('DeliveryId' in part) ||
            !('Kilograms' in part) ||
            typeof part.DeliveryId !== 'string' ||
            typeof part.Kilograms !== 'number'
          )
            return [];
          const { DeliveryId: id, Kilograms: kg } = part;
          const node = 'NodeId' in part && typeof part.NodeId === 'string' ? part.NodeId : null;
          const returned =
            w.history
              .filter(
                (r) =>
                  r.kind === 'receive' &&
                  r.parentId === recall.id &&
                  r.subjectId === id &&
                  (!node || r.destinationId === node),
              )
              .reduce((sum, r) => sum + Math.round((r.kilograms ?? 0) * 10000), 0) / 10000;
          return [
            {
              id,
              recall: recall.id,
              node,
              name: node ? this.nameOf(id, w) + ' / ' + this.nameOf(node, w) : this.nameOf(id, w),
              reference: recall.reference,
              kg,
              returned,
              contacted: w.history.some(
                (r) => r.kind === 'contact' && r.parentId === recall.id && r.subjectId === id,
              ),
              remaining: Math.round((kg - returned) * 10000) / 10000,
            },
          ];
        });
      });
  });

  /** Resolve a source across season boundaries.
   * @param id Delivery identifier.
   * @param w Current role-specific workspace.
   * @returns Display label.
   */
  nameOf(id: string, w: SeasonWorkspace): string {
    return (
      w.trace.find((n) => n.id === id)?.caption ??
      w.otherSources.find((n) => n.id === id)?.caption ??
      id
    );
  }

  /** Read the last applicable decision from newest-first history.
   * @param row Original case.
   * @param w Current workspace.
   * @returns Whether the case is open.
   */
  open(row: OperationRow, w: SeasonWorkspace): boolean {
    const decision = w.history.find(
      (r) => r.parentId === row.id && ['close', 'verify', 'reopen', 'release'].includes(r.kind),
    );
    return !decision || decision.kind === 'reopen';
  }

  /** Check action-specific permissions and prerequisites.
   * @param row Parent record.
   * @param w Current workspace.
   * @returns Whether the decision is available.
   */
  private eligible(row: OperationRow, w: SeasonWorkspace): boolean {
    const kind = this.kind();
    if (['authorize', 'verify', 'close', 'reopen', 'release'].includes(kind) && !row.canVerify)
      return false;
    if (['correct', 'contact', 'receive'].includes(kind) && !row.canHandle) return false;
    if (
      kind === 'verify' &&
      w.history.find(
        (r) => r.parentId === row.id && ['correct', 'reopen', 'verify'].includes(r.kind),
      )?.kind !== 'correct'
    )
      return false;
    if (kind === 'confirm' && row.canHandle) return false;
    if (row.kind === 'alert') {
      const snapshot: unknown = JSON.parse(row.outcome);
      const legacy =
        !(
          snapshot &&
          typeof snapshot === 'object' &&
          'Delivered' in snapshot &&
          snapshot.Delivered
        ) && !w.history.some((r) => r.parentId === row.id && r.kind === 'reconcile');
      if (kind === 'reconcile') return legacy && !row.canVerify && this.open(row, w);
      if (legacy || (kind === 'investigate' && row.canVerify)) return false;
    }
    if (kind === 'reopen') return !this.open(row, w);
    if (kind === 'release' && w.investigations.some((i) => i.alertId === row.id && !i.completed))
      return false;
    if (
      kind === 'close' &&
      (!this.balances().some((b) => b.recall === row.id) ||
        this.balances().some((b) => b.recall === row.id && (b.remaining !== 0 || !b.contacted)))
    )
      return false;
    if (
      ['authorize', 'execute', 'approve'].includes(kind) &&
      w.history.some((r) => r.parentId === row.id && r.kind === kind)
    )
      return false;
    return this.open(row, w);
  }

  /** Extract structured assessment results without rendering raw JSON. */
  metrics(row: OperationRow): { key: string; value: string }[] {
    if (!['coverage', 'assess'].includes(row.kind)) return [];
    const values: unknown = JSON.parse(row.outcome);
    if (!values || typeof values !== 'object') return [];
    // Earlier assessments stay in the audit log. Only the server's fresh decision may grant a claim.
    if (row.kind === 'assess')
      return [
        {
          key: this.copy['MayClaim'] ?? 'Claim permitted',
          value: row.currentMayClaim === true ? 'Yes' : 'No',
        },
      ];
    return Object.entries(values).map(([key, value]) => ({
      key: this.copy[key] ?? key,
      value: typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value),
    }));
  }

  /** Submit the selected operation with one stable identifier across network retries. */
  async save(form: HTMLFormElement, w: SeasonWorkspace): Promise<void> {
    if (
      this.busy() ||
      !form.reportValidity() ||
      w !== this.workspace() ||
      !this.actions().some((action) => action.id === this.kind())
    )
      return;
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? '').trim() || null;
    const number = (name: string) => (text(name) ? Number(text(name)) : null);
    const id = this.seasonId();
    const [delivery, branch] = this.kind() === 'receive' ? (text('lot') ?? '').split('/') : [];
    const body: OperationInput = {
      kind: this.kind(),
      requestId: '',
      reference: text('reference') ?? '',
      parentId: text('parent'),
      subjectId:
        text('successor') ??
        text('obligation') ??
        text('protocol') ??
        delivery ??
        text('lot') ??
        text('product') ??
        text('origin') ??
        text('site') ??
        text('grade'),
      destinationId: branch ?? text('destination') ?? text('facility'),
      assignedVerifierId: text('reviewer'),
      version: text('version'),
      dates:
        this.kind() === 'propose'
          ? this.due().flatMap((a) => {
              const dueDate = text('due-' + a.id);
              return dueDate ? [{ actionId: a.id, dueDate }] : [];
            })
          : null,
      severity: text('severity'),
      groupCode: text('groupCode'),
      handlerId: text('handler'),
      sourceId: text('portion'),
      clauses:
        text('clauses')
          ?.split(/\r?\n/)
          .filter((line) => line.trim())
          .map((line) => {
            const [code, flag, ...clause] = line.split('|').map((v) => v.trim());
            return {
              code: ['0', '1'].includes(flag ?? '') ? (code ?? '') : '',
              mandatory: flag === '1',
              clause: clause.join('|'),
            };
          }) ?? null,
      scope: text('applicability') ?? text('scope') ?? text('method') ?? text('basis'),
      code: text('incident') ?? text('code') ?? text('source'),
      detail: text('detail') ?? text('note'),
      from: text('proposedDate') ?? text('date'),
      through: text('until') ?? text('end'),
      required: data.has('confirmHandover') || data.has('mandatory') || data.has('blocking'),
      kilograms: number('weight') ?? number('quantity'),
      unitPrice: number('price'),
      amount: number('interval') ?? number('amount'),
      revision: [
        'handover',
        'propose',
        'feedback',
        'receipt',
        'reschedule',
        'accept',
        'decline',
      ].includes(this.kind())
        ? w.revision
        : null,
      choices:
        this.kind() === 'propose'
          ? w.tasks
              .filter((t) => t.needsMapping)
              .map((t) => {
                const next = text(t.id);
                return {
                  taskId: t.id,
                  targetActionId: next === 'cancel' ? null : next,
                  cancellationReason: next === 'cancel' ? text('why' + t.id) : null,
                };
              })
          : null,
    };
    if (
      body.kind === 'move' &&
      (!this.options('origin', w)?.some((o) => o.id === body.subjectId) ||
        (body.destinationId &&
          !this.options('destination', w)?.some((o) => o.id === body.destinationId)))
    ) {
      this.showError('traceConflict');
      return;
    }
    if (!body.reference || body.clauses?.some((c) => !c.code || !c.clause)) {
      this.showError('conflict');
      return;
    }
    if (
      this.pendingSeason === id &&
      this.pending &&
      JSON.stringify({ ...this.pending, requestId: '' }) === JSON.stringify(body)
    ) {
      body.requestId = this.pending.requestId;
    } else {
      body.requestId = crypto.randomUUID();
    }
    this.pendingSeason = id;
    this.pending = body;
    this.message.set('');
    this.busy.set(true);
    try {
      await this.api.recordOperation(id, body, () => this.owns(id));
      if (!this.owns(id)) return;
      this.pending = undefined;
      this.choose('');
      this.busy.set(false);
      await this.refresh(true);
      if (['handover', 'execute', 'reschedule'].includes(body.kind) && this.owns(id))
        this.transferred.emit(id);
    } catch (error: unknown) {
      if (!this.owns(id)) return;
      const status = error instanceof HttpErrorResponse ? error.status : 0;
      if ([401, 403, 404].includes(status)) {
        this.loaded.set(null);
        this.showError('denied');
      } else if (
        status === 409 &&
        [
          'move',
          'recall',
          'receive',
          'contact',
          'close',
          'certificate',
          'group',
          'enroll',
          'assess',
          'suspend',
          'narrow',
          'confirm',
        ].includes(body.kind)
      ) {
        this.loaded.set(null);
        this.busy.set(false);
        await this.refresh();
        if (this.owns(id) && this.workspace())
          this.showError(
            body.kind === 'move'
              ? 'traceConflict'
              : ['recall', 'receive', 'contact', 'close'].includes(body.kind)
                ? 'conflict'
                : 'certConflict',
          );
      } else {
        this.showError([400, 409].includes(status) ? 'conflict' : 'fail');
      }
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Focus the rendered error if the originating session and season still own this view.
   * @param key - Translation key for the operation error.
   */
  private showError(key: string): void {
    const id = this.seasonId();
    this.message.set(key);
    afterNextRender(
      () => {
        if (this.owns(id) && this.message() === key) this.errorAlert()?.nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  /** Ensure an asynchronous response still belongs to the current view. */
  private owns(id: string): boolean {
    return (
      !this.destroy.destroyed && this.epoch === this.auth.sessionEpoch() && id === this.seasonId()
    );
  }
}
