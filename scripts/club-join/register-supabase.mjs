/** `node --import ./scripts/club-join/register-supabase.mjs` 로 훅을 켭니다 */
import { register } from 'node:module'
register('./supabase-backend.mjs', import.meta.url)
