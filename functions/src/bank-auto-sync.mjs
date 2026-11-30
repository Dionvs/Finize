export const DAY = 86400000;
export const BANK_SCHEDULE = '1,55 0,23 * * *';
export const BANK_SCHEDULER_JOB = 'projects/financien-7dd43/locations/europe-west4/jobs/finize-bank-sync';
export const BANK_TIME_ZONE = 'Europe/Amsterdam';
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: BANK_TIME_ZONE, dateStyle:'short', timeStyle:'short', hourCycle:'h23'
});

export function validSlot(slot) {
  return typeof slot === 'string' && /^\d{4}-\d{2}-\d{2}T(?:0001|2355)$/.test(slot);
}

export function automaticBankSlot(scheduled, now) {
  const instant = Date.parse(scheduled);
  if (!Number.isFinite(instant) || instant > now + 60000 || now - instant > 10 * 60000) return null;
  const [day, time] = clock.format(instant).split(' ');
  const closing = time === '23:55' && new Date(Date.parse(day) + DAY).getUTCDate() === 1;
  if (time !== '00:01' && !closing) return null;
  return { date:day, id:day + 'T' + time.replace(':','') };
}

export async function runAutomaticBankSync(service, slot) {
  const result = { eligible: service.automaticAccounts.length, complete:0, partial:0, skipped:0, failed:0 };
  for (const profile of service.automaticAccounts) {
    try {
      const item = await service.syncAutomatically(slot.id, slot.date, profile);
      result[item.state]++;
    } catch (error) {
      if (error.code === 'synchronization-busy') result.skipped++;
      else result.failed++;
    }
  }
  return result;
}
