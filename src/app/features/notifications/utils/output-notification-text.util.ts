/** Translates a key with its parameters; the page passes `TranslateService.instant`. */
export type NotificationTranslator = (key: string, params?: Record<string, string>) => string;

/** One English sentence the backend writes for output contracts, and the key that translates it. */
interface TextTemplate {
  readonly pattern: RegExp;
  readonly key: string;
}

/** Display labels of the output coordination events (FE-02), keyed by wire event type. */
export const OUTPUT_EVENT_LABELS: ReadonlyMap<string, string> = new Map([
  ['SupplyRequestPublished', 'New supply request'],
  ['SupplyRequestChanged', 'Supply request changed'],
  ['OutputContractAmended', 'Output contract amended'],
  ['OutputContractEnded', 'Output contract ended'],
  ['CommitmentChanged', 'Commitment changed'],
  ['CommitmentDeadlineReminder', 'Commitment deadline reminder'],
  ['CommitmentReconfirmationReminder', 'Commitment awaits reconfirmation'],
  ['CommitmentAdjustmentRequested', 'Commitment adjustment requested'],
  ['CommitmentAdjustmentApproved', 'Commitment adjustment approved'],
  ['CommitmentAdjustmentRejected', 'Commitment adjustment rejected'],
  ['AllocationOffered', 'New allocation offered'],
  ['AllocationChanged', 'Allocation changed'],
  ['AllocationAccepted', 'Allocation accepted by orchard'],
  ['AllocationDeclined', 'Allocation declined by orchard'],
  ['AllocationResponseReminder', 'Allocation answer reminder'],
  ['SupplementaryRequested', 'New supplementary request'],
  ['SupplementaryChanged', 'Supplementary request changed'],
  ['SupplementaryClosed', 'Supplementary request closed'],
  ['SupplementaryAccepted', 'Supplementary request accepted'],
  ['SupplementaryDeclined', 'Supplementary request declined'],
  ['SupplementaryResponseReminder', 'Supplementary answer reminder'],
  ['DeliveryRecorded', 'Delivery lot recorded'],
  ['DeliveryChanged', 'Delivery lot changed'],
  ['DeliveryLotReceived', 'Delivery lot weighed'],
  ['DeliveryInspected', 'Delivery lot inspected'],
  ['DeliveryInspectionCorrected', 'Inspection result corrected'],
  ['DeliveryDeadlineReminder', 'Delivery deadline reminder'],
  ['ContractItemDeliveryOverdue', 'Contract item overdue'],
  ['DeliveryTrancheOverdue', 'Delivery to buyer overdue'],
  ['BuyerReturnRecorded', 'Goods returned by buyer'],
  ['SettlementStatementIssued', 'New settlement statement'],
  ['SettlementStatementReminder', 'Settlement answer reminder'],
  ['SettlementStatementCancelled', 'Settlement statement cancelled'],
  ['SettlementStatementConfirmed', 'Settlement confirmed by orchard'],
  ['SettlementStatementDisputed', 'Settlement disputed by orchard'],
  ['SettlementPaymentRecorded', 'Payment recorded'],
]);

/** Whole sentences, matched from start to end. */
const SENTENCES: readonly TextTemplate[] = [
  {
    pattern: /^A supply request has been published\.$/,
    key: 'The cooperative published a new supply request.',
  },
  {
    pattern:
      /^The output contract of this supply request has ended; no further commitments or lots are accepted\.$/,
    key: 'The contract of this supply request has ended. No more commitments or lots are accepted.',
  },
  {
    pattern: /^A supply allocation awaits your response within 2 days\.$/,
    key: 'You have a new allocation. Answer within 2 days.',
  },
  {
    pattern: /^Your supply allocation has changed\.$/,
    key: 'Your allocation has changed.',
  },
  {
    pattern: /^A supply allocation awaits your response by (?<date>[\d/]+)\.$/,
    key: 'Your allocation awaits an answer until {{date}}.',
  },
  {
    pattern:
      /^Additional supply has been requested from your orchard\. Please respond within 2 days\.$/,
    key: 'The cooperative asks your orchard for more fruit. Answer within 2 days.',
  },
  {
    pattern:
      /^The supplementary request to your orchard has changed: (?<qty>[\d.]+) (?<unit>\S+) to deliver by (?<date>[\d/]+)\. Please respond within 2 days\.$/,
    key: 'The cooperative changed its supplementary request: {{qty}} {{unit}}, deliver by {{date}}. Answer within 2 days.',
  },
  {
    pattern:
      /^The cooperative has closed its supplementary request to your orchard; no more fruit is needed for it\.$/,
    key: 'The cooperative closed its supplementary request. You need not deliver any more for it.',
  },
  {
    pattern: /^A supplementary request awaits your response by (?<date>[\d/]+)\.$/,
    key: 'A supplementary request awaits your answer until {{date}}.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) has accepted its allocation of (?<qty>[\d.]+)\.$/,
    key: 'Orchard {{orchard}} accepted its allocation of {{qty}}.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) has declined its allocation; please reallocate\.$/,
    key: 'Orchard {{orchard}} declined its allocation. Allocate the quantity again.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) has accepted the supplementary request\.$/,
    key: 'Orchard {{orchard}} accepted the supplementary request.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) has declined the supplementary request\.$/,
    key: 'Orchard {{orchard}} declined the supplementary request.',
  },
  {
    pattern:
      /^Orchard (?<orchard>.+) asks to lower its commitment from (?<from>[\d.]+) to (?<to>[\d.]+)\.$/,
    key: 'Orchard {{orchard}} asks to lower its commitment from {{from}} to {{to}}.',
  },
  {
    pattern:
      /^Your commitment adjustment request has been approved; the new quantity is (?<qty>[\d.]+)\.$/,
    key: 'Your adjustment request was approved. The new committed quantity is {{qty}}.',
  },
  {
    pattern: /^Your commitment adjustment request has been rejected\.$/,
    key: 'Your adjustment request was rejected.',
  },
  {
    pattern:
      /^Orchard (?<orchard>.+) has revised its commitment from (?<from>[\d.]+) to (?<to>[\d.]+) while holding an allocation of (?<allocated>[\d.]+)\.(?: Reason: (?<reason>[\s\S]*))?$/,
    key: 'Orchard {{orchard}} changed its commitment from {{from}} to {{to}} while it has an allocation of {{allocated}}.',
  },
  {
    pattern:
      /^Orchard (?<orchard>.+) has withdrawn its commitment of (?<qty>[\d.]+) while holding an allocation of (?<allocated>[\d.]+)\.(?: Reason: (?<reason>[\s\S]*))?$/,
    key: 'Orchard {{orchard}} withdrew its commitment of {{qty}} while it has an allocation of {{allocated}}.',
  },
  {
    pattern:
      /^The terms of supply request (?<code>.+) have changed; your commitment awaits reconfirmation\.$/,
    key: 'The terms of supply request {{code}} changed. Confirm your commitment again.',
  },
  {
    pattern: /^Supply request (?<code>.+) closes for commitments tomorrow\.$/,
    key: 'Tomorrow is the last day to commit to supply request {{code}}.',
  },
  {
    pattern: /^A delivery lot has been recorded\.$/,
    key: 'An orchard recorded a new delivery lot.',
  },
  {
    pattern:
      /^Delivery lot (?<code>.+) was received with (?<received>[\d.]+) \(declared (?<declared>[\d.]+)\)\.$/,
    key: 'Lot {{code}} was weighed: {{received}} (declared {{declared}}).',
  },
  {
    pattern: /^Your delivery lot has been inspected\.$/,
    key: 'Your delivery lot was inspected.',
  },
  {
    pattern:
      /^The inspection result of delivery lot (?<code>.+) has been corrected: accepted (?<accepted>[\d.]+), rejected (?<rejected>[\d.]+)\.$/,
    key: 'The inspection result of lot {{code}} was corrected: {{accepted}} accepted, {{rejected}} rejected.',
  },
  {
    pattern:
      /^Delivery lot (?<code>.+) has been updated by the orchard owner \([^)]*\)\. Reason: (?<reason>[\s\S]*)$/,
    key: 'The orchard owner changed lot {{code}}.',
  },
  {
    pattern:
      /^Delivery lot (?<code>.+) has been cancelled by the orchard owner\. Reason: (?<reason>[\s\S]*)$/,
    key: 'The orchard owner cancelled lot {{code}}.',
  },
  {
    pattern:
      /^The orchard owner disputes the weighing of delivery lot (?<code>[^:]+): (?<reason>[\s\S]*)$/,
    key: 'The orchard owner disputes the weighing of lot {{code}}.',
  },
  {
    pattern:
      /^Your accepted allocation is not fully delivered and the delivery deadline is in 2 days\.$/,
    key: 'The delivery deadline is in 2 days and your allocation is not delivered in full.',
  },
  {
    pattern:
      /^An item of contract (?<code>.+) is past its delivery deadline without enough accepted quantity\.$/,
    key: 'An item of contract {{code}} is past its deadline and still short of accepted fruit.',
  },
  {
    pattern:
      /^Delivery tranche (?<sequence>\d+) of contract (?<code>.+) is past its deadline and not shipped in full\.$/,
    key: 'Delivery {{sequence}} of contract {{code}} is past its deadline and not shipped in full.',
  },
  {
    pattern:
      /^The cooperative has amended an output contract: (?<count>\d+) item\(s\) you supply changed in supply request\(s\) (?<codes>.+?)\. Check the supply request for the current terms\.$/,
    key: 'The cooperative amended a contract: {{count}} items you supply changed in {{codes}}. Check the supply request for the current terms.',
  },
  {
    pattern:
      /^Part of delivery lot (?<code>.+) \((?<qty>[\d.]+) (?<unit>\S+)\) was returned\. Reason: (?<returnReason>[a-z ]+)\.$/,
    key: 'The buyer returned {{qty}} {{unit}} of lot {{code}}. Reason: {{returnReason}}.',
  },
  {
    pattern:
      /^Settlement statement (?<number>\S+) has been issued: (?<amount>\d+) VND to receive\. Please review and answer it\.$/,
    key: 'Statement {{number}} was sent: you receive {{amount}} VND. Check it and answer.',
  },
  {
    pattern: /^Settlement statement (?<number>\S+) has been cancelled; a new one will be sent\.$/,
    key: 'Statement {{number}} was cancelled. The cooperative will send a new one.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) has confirmed settlement statement (?<number>\S+)\.$/,
    key: 'Orchard {{orchard}} confirmed statement {{number}}. You can pay it.',
  },
  {
    pattern: /^Orchard (?<orchard>.+) disputes settlement statement (?<number>\S+)\.$/,
    key: 'Orchard {{orchard}} disputes statement {{number}}.',
  },
  {
    pattern: /^Settlement statement (?<number>\S+) awaits your confirmation\.$/,
    key: 'Statement {{number}} awaits your confirmation.',
  },
  {
    pattern:
      /^The payment of (?<amount>\d+) VND for settlement statement (?<number>\S+) has been recorded\.$/,
    key: 'The cooperative recorded the payment of {{amount}} VND for statement {{number}}.',
  },
];

/** Changes listed after "Supply request … has been updated". */
const CHANGES: readonly TextTemplate[] = [
  {
    pattern: /^response deadline extended to (?<isoDate>\d{4}-\d{2}-\d{2})$/,
    key: 'response deadline moved to {{isoDate}}',
  },
  {
    pattern:
      /^delivery deadline moved from (?<isoFrom>\d{4}-\d{2}-\d{2}) to (?<isoTo>\d{4}-\d{2}-\d{2})$/,
    key: 'delivery deadline moved from {{isoFrom}} to {{isoTo}}',
  },
  {
    pattern:
      /^quantity (?:increased|reduced) from (?<from>[\d.]+) \S+ to (?<to>[\d.]+) (?<unit>\S+)$/,
    key: 'quantity changed from {{from}} to {{to}} {{unit}}',
  },
  { pattern: /^quality criteria changed$/, key: 'quality criteria changed' },
  {
    pattern: /^member purchase price changed from (?<from>[\d.]+) to (?<to>[\d.]+)$/,
    key: 'member purchase price changed from {{from}} to {{to}}',
  },
  {
    pattern: /^member purchase price set to (?<to>[\d.]+)$/,
    key: 'member purchase price set to {{to}}',
  },
  {
    pattern: /^substandard purchase price changed from (?<from>[\d.]+) to (?<to>[\d.]+)$/,
    key: 'substandard purchase price changed from {{from}} to {{to}}',
  },
  {
    pattern: /^substandard purchase price set to (?<to>[\d.]+)$/,
    key: 'substandard purchase price set to {{to}}',
  },
  {
    pattern: /^service fee changed from (?<from>[\d.]+) to (?<to>[\d.]+)$/,
    key: 'service fee changed from {{from}} to {{to}}',
  },
];

const UPDATED_REQUEST =
  /^Supply request (?<code>.+?) has been updated(?<reconfirm>; orchards that committed [^:]+)?: (?<changes>[\s\S]+)\.$/;
const REQUEST_CLOSED = 'the request has been closed and no longer accepts commitments';
const REGISTRATION_CLOSED =
  'the request has closed registration and no longer accepts new commitments or quantity changes';

/** Parameters written by the backend as plain decimals; names and codes are never reformatted. */
const NUMBER_PARAMS: ReadonlySet<string> = new Set([
  'qty',
  'from',
  'to',
  'allocated',
  'received',
  'declared',
  'accepted',
  'rejected',
  'amount',
]);
const NUMBERS = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 });

/** Return reasons as written by the backend, with their translation keys. */
const RETURN_REASONS: Readonly<Record<string, string>> = {
  quality: 'Quality below the contract',
  'pesticide residue': 'Pesticide residue',
  'wrong specification': 'Wrong specification',
  other: 'Other',
};

/**
 * Prepares one captured value for display.
 * @param name - Parameter name.
 * @param value - Text captured from the backend sentence.
 * @param translate - Translator of the page.
 * @returns {string} Value in Vietnamese notation.
 */
function display(name: string, value: string, translate: NotificationTranslator): string {
  if (NUMBER_PARAMS.has(name)) {
    const number = Number(value);
    return Number.isFinite(number) ? NUMBERS.format(number) : value;
  }
  if (name.startsWith('iso')) return value.split('-').reverse().join('/');
  if (name === 'returnReason') return translate(RETURN_REASONS[value] ?? 'Other').toLowerCase();
  return value;
}

/**
 * Translates a text with the first matching template.
 * @param text - Backend text.
 * @param templates - Templates to try in order.
 * @param translate - Translator of the page.
 * @returns {string | null} Translated text, or null when no template matches.
 */
function apply(
  text: string,
  templates: readonly TextTemplate[],
  translate: NotificationTranslator,
): string | null {
  for (const { pattern, key } of templates) {
    const match = pattern.exec(text);
    if (!match) continue;
    const params: Record<string, string> = {};
    for (const [name, value] of Object.entries(match.groups ?? {}))
      if (value !== undefined && name !== 'reason') params[name] = display(name, value, translate);
    const reason = match.groups?.['reason']?.trim();
    const translated = translate(key, params);
    return reason ? `${translated} ${translate('Reason')}: ${reason}` : translated;
  }
  return null;
}

/**
 * Translates the change list of a supply request, item by item.
 * @param changes - Text after the colon, items separated by "; ".
 * @param translate - Translator of the page.
 * @returns {string} Translated list; parts without a template keep their text.
 */
function translateChanges(changes: string, translate: NotificationTranslator): string {
  if (changes === REQUEST_CLOSED)
    return translate('the request is closed and accepts no more commitments');
  if (changes === REGISTRATION_CLOSED)
    return translate(
      'registration is closed; commitments can no longer be added, changed or withdrawn',
    );
  return changes
    .split('; ')
    .map((item) => {
      const split = item.lastIndexOf(': ');
      if (split < 0) return item;
      const name = item
        .slice(0, split)
        .replace(' (reconfirm)', ` (${translate('reconfirmation needed')})`);
      const parts = item.slice(split + 2).split(', ');
      return `${name}: ${parts.map((part) => apply(part, CHANGES, translate) ?? part).join(', ')}`;
    })
    .join('; ');
}

/**
 * Translates the English content the backend stores for an output coordination notification.
 * @param eventType - Wire event type.
 * @param content - Stored notification content.
 * @param translate - Translator of the page.
 * @returns {string} Translated content, or the stored content when it is not a known sentence.
 */
export function outputNotificationText(
  eventType: string | null | undefined,
  content: string,
  translate: NotificationTranslator,
): string {
  if (!eventType || !OUTPUT_EVENT_LABELS.has(eventType)) return content;
  const updated = UPDATED_REQUEST.exec(content);
  if (updated?.groups) {
    const lead = translate('Supply request {{code}} changed', {
      code: updated.groups['code'] ?? '',
    });
    const changes = translateChanges(updated.groups['changes'] ?? '', translate);
    const reconfirm = updated.groups['reconfirm']
      ? ` ${translate('Orchards that committed to a marked item must confirm again.')}`
      : '';
    return `${lead}: ${changes}.${reconfirm}`;
  }
  return apply(content, SENTENCES, translate) ?? content;
}
