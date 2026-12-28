import { format, parseISO } from 'date-fns';
type EventDetails = {
  eventName: string;
  startDate?: string | null;
  endDate?: string | null;
};

function eventKey(name: string) {
  return name.normalize('NFKC').toLowerCase().trim()
    .replace(/\.(pdf|jpe?g|png|webp)$/, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
    .replace(/^certificate of (participation|achievement|completion) (in |for )?/, '')
    .replace(/ /g, '');
}

export function matchingEvent(saved: EventDetails[], incoming: EventDetails) {
  const key = eventKey(incoming.eventName);
  if (!key) return;
  return saved.find(item => {
    if (eventKey(item.eventName) !== key) return false;
    if (!item.startDate || !incoming.startDate) return true;
    return item.startDate <= (incoming.endDate || incoming.startDate)
      && incoming.startDate <= (item.endDate || item.startDate);
  });
}

export function duplicateMessage(item: EventDetails) {
  return 'You already saved “' + item.eventName + '”' + (item.startDate ? ' (' + format(parseISO(item.startDate), 'd MMM yyyy') + ')' : '') + '.';
}
