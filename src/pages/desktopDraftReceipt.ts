import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';

type Args = Record<string, unknown>;
const fields = [
  'baseTextId',
  'baseFormRevision',
  'baseLayerLanguageBasis',
  'baseRole',
  'baseBody',
  'basisNeedsReview',
] as const;
function matches(input: Args, basis: UnitTextBasis) {
  return !basis.basisNeedsReview && fields.every((k) => input[k] === basis[k]);
}

// The editor owns a single text slot. Only the exact dispatched edit can advance
// its draft. Never infer a revision from the text or from a later project read.
export class DraftReceipt {
  private next?: UnitTextBasis;
  private readonly before: UnitTextBasis;
  private readonly payload: Args;
  private readonly operationId: string;
  constructor(
    readonly session: string,
    input: Args,
  ) {
    const { operationId, ...payload } = input;
    this.operationId = operationId as string;
    this.before = input.draftBasis as UnitTextBasis;
    this.payload = payload;
  }
  accept(value: unknown) {
    const basis = (value as { textBasis?: UnitTextBasis } | null)?.textBasis;
    if (basis && basis.baseBody === this.payload.text && !basis.basisNeedsReview) this.next = basis;
  }
  async advance(host: DesktopReadHost, session: string, input: Args) {
    if (
      this.session !== session ||
      !this.before ||
      !this.operationId ||
      input.unitId !== this.payload.unitId ||
      input.textLayerId !== this.payload.textLayerId ||
      !matches(input, this.before)
    )
      return input;
    if (!this.next) {
      const result = (await host.desktopCall(session, 'units.inspectEdit', {
        kind: 'viewText',
        operationId: this.operationId,
        payload: this.payload,
      })) as { status: string; result?: unknown };
      if (result.status === 'committed') this.accept(result.result);
      else if (result.status !== 'not-submitted') throw new Error('text draft conflicts');
    }
    return this.next ? { ...input, ...this.next } : input;
  }
}

// Collapse only requests still waiting to start. After preview starts the
// payload is immutable; an edit or discard between inputs is also a boundary.
export class PendingDraftInputs {
  private waiting = new Map<string, { basis: string; input: Args; result: Promise<unknown> }>();
  replace(slot: string, basis: string, raw: unknown) {
    const pending = this.waiting.get(slot);
    if (!pending || pending.basis !== basis) return;
    pending.input.rawInput = raw;
    return pending.result;
  }
  enqueue(slot: string, basis: string, input: Args, result: Promise<unknown>) {
    this.waiting.set(slot, { basis, input, result });
  }
  start(slot: string, input: Args) {
    if (this.waiting.get(slot)?.input === input) this.waiting.delete(slot);
  }
  boundary() {
    this.waiting.clear();
  }
}
