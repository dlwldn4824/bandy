/** `node --import ./scripts/venue-days/register.mjs` 로 훅을 켭니다 */
import { register } from 'node:module'
register('./stub-firestore.mjs', import.meta.url)
