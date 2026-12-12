import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { AuthProvider } from './contexts/AuthContext.tsx'
import { DataProvider } from './contexts/DataContext.tsx'
import { AnalyticsProvider } from './analytics/index.ts'

/**
 * 옛 앱(/old/...)만 감싸는 장치들.
 *
 * 전에는 이 셋이 앱 전체를 감싸서, 새 앱(/ui)만 쓰는 사람도 들어올 때마다
 * Firestore 실시간 연결이 셋씩 열렸고, 쪽마다 옛 분석 기록이 서버에
 * 쌓였습니다. 아무도 안 쓰는 옛 데이터를 방문자 수만큼 읽고 쓴 것입니다.
 * 이제 /old 주소에서만 켜집니다. 이 파일과 옛 화면들은 따로 받아 오므로,
 * 새 앱을 여는 사람은 옛 앱 코드를 내려받지도 않습니다.
 */
export default function OldShell() {
  return (
    <AuthProvider>
      <DataProvider>
        <AnalyticsProvider>
          <Suspense fallback={null}>
            <Outlet />
          </Suspense>
        </AnalyticsProvider>
      </DataProvider>
    </AuthProvider>
  )
}
