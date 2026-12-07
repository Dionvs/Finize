// Package the existing, pure legacy decoder; never duplicate the storage codec.
import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const target = new URL('./shared/', import.meta.url);
await mkdir(target, { recursive: true });
for (const file of ['cloud-chunks.mjs', 'migration-backups.mjs']) {
  await copyFile(new URL('../src/storage/' + file, import.meta.url), new URL(file, target));
}
await copyFile(new URL('../src/import/bank-authorization-url.mjs', import.meta.url), new URL('bank-authorization-url.mjs', target));
await build({stdin:{contents:"export {sharedPersonalMonth} from '../src/core/shared-month.mjs'; export {isUsableProviderBalance,normalizeProviderBalances,providerBalanceTime,providerBankDay} from '../src/import/enable-banking-adapter.mjs'; export {financialForecastForMonth} from '../src/core/transaction-engine.mjs';",resolveDir:fileURLToPath(new URL('.',import.meta.url))},bundle:true,platform:'node',format:'esm',outfile:fileURLToPath(new URL('shared-month.mjs',target))});
console.log('Bestaande opslagdecoder en gedeelde autorisatielinkcontrole verpakt in ' + fileURLToPath(target));
