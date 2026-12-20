import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import Sidebar from './components/Sidebar'
import LivePredict from './pages/LivePredict'
import MatchView from './pages/MatchView'
import OverAccuracy from './pages/OverAccuracy'
import Overview from './pages/Overview'
import VenueView from './pages/VenueView'

export default function App() {
  return (
    <BrowserRouter>
      <div className="flex h-screen overflow-hidden" style={{ background: 'var(--bg)' }}>
        <Sidebar />
        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/"          element={<Overview />} />
            <Route path="/match"     element={<MatchView />} />
            <Route path="/venue"     element={<VenueView />} />
            <Route path="/accuracy"  element={<OverAccuracy />} />
            <Route path="/live"      element={<LivePredict />} />
            <Route path="*"          element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}
