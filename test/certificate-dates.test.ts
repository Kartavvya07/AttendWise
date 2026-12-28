import { expect, it } from 'vitest';
import { certificateDates } from '../lib/certificateDates';

it.each([
  'Society on \n28th October,2026.',
  'Event date: 28 th Oct. 2026',
  'held on October 28, 2026',
  'conducted on 28/10/2026',
  'Held on 2026-10-28. Issued on 30 October 2026',
  'Issued on 30 October 2026. Event date: 28.10.2026',
])('reads %s', text => {
  expect(certificateDates(text)).toEqual({ startDate: '2026-10-28', endDate: null });
});

it.each(['from 12th to 14th Sept 2026', 'held on 12–14 September, 2026', 'from 12/09/2026 to 14/09/2026'])('reads range %s', text => {
  expect(certificateDates(text)).toEqual({ startDate: '2026-09-12', endDate: '2026-09-14' });
});

it.each(['issued on 01/12/2026', 'on 31 February 2026', '2026-10-28', 'held on 01/12/2026 and held on 02/12/2026'])('leaves %s for review', text => {
  expect(certificateDates(text)).toBeUndefined();
});
